import { get, list, put } from "@vercel/blob";

/**
 * 비공개 저장소(Vercel Blob, access: private).
 * 경로 규칙: data/{회차}/events/{사용자}/…json , data/{회차}/images/{사용자}/{상품ID}.jpg
 * 회차(test_round)가 경로의 맨 앞이라 회차별로 완전히 분리되고, 삭제는 사용자가 요청할 때만 합니다.
 */

const SAFE = /^[A-Za-z0-9_.-]{1,64}$/;

export function safeSegment(value: unknown): string | null {
  return typeof value === "string" && SAFE.test(value) ? value : null;
}

export async function putJson(pathname: string, value: unknown): Promise<void> {
  await put(pathname, JSON.stringify(value), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true, // 같은 이벤트 묶음을 다시 보내도 같은 파일을 덮어써 중복이 생기지 않아요.
  });
}

export async function putImage(pathname: string, bytes: Buffer): Promise<void> {
  await put(pathname, bytes, {
    access: "private",
    contentType: "image/jpeg",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

export async function listAll(prefix: string): Promise<string[]> {
  const paths: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    paths.push(...page.blobs.map((b) => b.pathname));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return paths;
}

export async function readText(pathname: string): Promise<string | null> {
  const result = await get(pathname, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200) return null;
  return new Response(result.stream).text();
}

export async function readStream(pathname: string) {
  const result = await get(pathname, { access: "private" });
  if (!result || result.statusCode !== 200) return null;
  return result;
}

export function adminKeyOk(request: Request): boolean {
  const expected = process.env.ADMIN_KEY;
  if (!expected) return false;
  const given =
    request.headers.get("x-admin-key") ?? new URL(request.url).searchParams.get("key") ?? "";
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
