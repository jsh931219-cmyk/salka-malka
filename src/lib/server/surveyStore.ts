import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { get, list, put } from "@vercel/blob";
import { safeSegment } from "@/lib/server/store";

/**
 * 후속 설문 전용 저장소 도우미.
 * 기존과 같은 비공개 저장소(Vercel Blob, private)를 쓰되 기존 store.ts는 건드리지 않습니다.
 *
 * 로컬 개발에서만 SURVEY_STORE=local 로 켜면 실제 저장소 대신 ./.survey-dev-data 폴더를 씁니다.
 * (실제 참여자 데이터와 개발용 데이터가 섞이지 않도록 하는 안전장치입니다. 배포 환경에서는 켜지지 않아요.)
 */

const LOCAL_ROOT = path.join(process.cwd(), ".survey-dev-data");

export function isLocalStore(): boolean {
  return process.env.SURVEY_STORE === "local" && process.env.NODE_ENV !== "production";
}

export function storageReady(): boolean {
  return isLocalStore() || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function localPath(pathname: string): string {
  const resolved = path.join(LOCAL_ROOT, pathname);
  if (!resolved.startsWith(LOCAL_ROOT + path.sep)) throw new Error("bad_path");
  return resolved;
}

async function walk(dir: string, base: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const rel = `${base}${e.name}`;
    if (e.isDirectory()) await walk(path.join(dir, e.name), `${rel}/`, out);
    else out.push(rel);
  }
}

export async function listPaths(prefix: string): Promise<string[]> {
  if (isLocalStore()) {
    const all: string[] = [];
    await walk(LOCAL_ROOT, "", all);
    return all.filter((p) => p.startsWith(prefix));
  }
  const paths: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    paths.push(...page.blobs.map((b) => b.pathname));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return paths;
}

export async function readFileText(pathname: string): Promise<string | null> {
  if (isLocalStore()) {
    try {
      return await readFile(localPath(pathname), "utf8");
    } catch {
      return null;
    }
  }
  try {
    const result = await get(pathname, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return await new Response(result.stream).text();
  } catch {
    return null;
  }
}

export async function readJsonFile<T>(pathname: string): Promise<T | null> {
  const text = await readFileText(pathname);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * 같은 경로가 이미 있으면 덮어쓰지 않고 false를 돌려줍니다. (중복 제출·중복 기록 방지)
 */
export async function putJsonOnce(pathname: string, value: unknown): Promise<boolean> {
  const body = JSON.stringify(value);
  if (isLocalStore()) {
    const file = localPath(pathname);
    await mkdir(path.dirname(file), { recursive: true });
    try {
      await writeFile(file, body, { encoding: "utf8", flag: "wx" });
      return true;
    } catch {
      return false;
    }
  }
  try {
    await put(pathname, body, {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: false,
    });
    return true;
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/already exists|exists/i.test(msg)) return false;
    throw e;
  }
}

/** 덮어쓰기 허용 (충돌 기록처럼 갱신되는 파일용) */
export async function putJsonOverwrite(pathname: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value);
  if (isLocalStore()) {
    const file = localPath(pathname);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body, "utf8");
    return;
  }
  await put(pathname, body, {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

/* ───────────── 경로 규칙 ─────────────
 * data/{회차}/survey/{환경}/responses/{익명ID}.json   설문 응답(사용자당 1개)
 * data/{회차}/survey/{환경}/started/{익명ID}.json     닉네임 확인 후 설문을 시작한 기록
 * data/{회차}/survey/{환경}/conflicts/{해시}.json     같은 닉네임 사용자가 여러 명이라 확인이 필요한 기록
 */
export const surveyDir = (round: string, env: string) => `data/${round}/survey/${env}`;

export function seg(value: string): string | null {
  return safeSegment(value);
}
