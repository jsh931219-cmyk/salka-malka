import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { safeSegment } from "@/lib/server/store";

/** Preview 배포에서만 쓸 수 있는 전용 테스트 회차 이름 규칙 (실제 참여자 회차와 절대 겹치지 않게 prefix를 강제합니다) */
export const PREVIEW_ROUND_PREFIX = "preview-";

export function isPreview(): boolean {
  return process.env.VERCEL_ENV === "preview";
}

/**
 * 설문이 연결되는 테스트 회차.
 * - Production/로컬: SURVEY_TEST_ROUND, 없으면 기존 서비스의 현재 회차(NEXT_PUBLIC_TEST_ROUND)
 * - Preview: SURVEY_TEST_ROUND가 "preview-"로 시작할 때만 동작합니다. (실제 회차를 읽지 못하도록 막는 안전장치)
 */
export function surveyRound(): string | null {
  const explicit = safeSegment(process.env.SURVEY_TEST_ROUND ?? "");
  if (isPreview()) return explicit && explicit.startsWith(PREVIEW_ROUND_PREFIX) ? explicit : null;
  return explicit ?? safeSegment(process.env.NEXT_PUBLIC_TEST_ROUND || "");
}

/**
 * 설문 응답의 환경 표식. 실제 배포(Production)에서만 user_test/qa 이고,
 * 로컬·Preview에서 받은 응답은 항상 "dev"로 따로 저장되어 실제 참여자 응답과 섞이지 않습니다.
 */
export function surveyEnv(): string {
  if (process.env.VERCEL_ENV !== "production") return "dev";
  const explicit = safeSegment(process.env.NEXT_PUBLIC_APP_ENV ?? "");
  if (explicit) return explicit;
  return (surveyRound() ?? "").startsWith("qa") ? "qa" : "user_test";
}

/** 관리자 화면에서 기본으로 보여 줄 환경. Preview 전용 회차(preview-…)는 항상 dev, 그 외는 실제 응답 환경입니다. */
export function liveEnvFor(round: string): string {
  if (round.startsWith(PREVIEW_ROUND_PREFIX)) return "dev";
  return safeSegment(process.env.NEXT_PUBLIC_APP_ENV ?? "") || (round.startsWith("qa") ? "qa" : "user_test");
}

/** 설문 토큰 암호화 키. ADMIN_KEY와 분리된 SURVEY_SECRET만 씁니다. (없으면 설문이 열리지 않아요) */
function secret(): Buffer | null {
  const s = process.env.SURVEY_SECRET;
  if (!s || s.length < 16) return null;
  return createHash("sha256").update(`survey:${s}`).digest();
}

export function secretReady(): boolean {
  return secret() !== null;
}

/** 브라우저에 줄 설문 이용권(토큰). 내용을 암호화해서 사용자 ID가 보이지 않아요. */
export interface TokenPayload {
  anon: string;
  round: string;
  env: string;
  exp: number; // epoch ms
}

export function sealToken(p: TokenPayload): string {
  const key = secret();
  if (!key) throw new Error("no_secret");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(JSON.stringify(p), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64url");
}

export function openToken(token: unknown): TokenPayload | null {
  const key = secret();
  if (!key || typeof token !== "string" || token.length > 600) return null;
  try {
    const raw = Buffer.from(token, "base64url");
    const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const json = Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
    const p = JSON.parse(json) as TokenPayload;
    if (!p.anon || !p.round || p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

/** 상품 ID를 그대로 보내지 않고, 사용자별로 달라지는 짧은 키로 바꿔 줍니다. */
export function productKey(anon: string, productId: string): string {
  const key = secret();
  if (!key) throw new Error("no_secret");
  return createHmac("sha256", key).update(`${anon}:${productId}`).digest("base64url").slice(0, 16);
}

export function hashShort(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

/** Production이 아닐 때만, Amplitude 접수 결과를 응답 헤더로 알려 줍니다. (Preview 검증용) */
export function ampHeaders(r: { status: number; ingested: number } | null): Record<string, string> {
  if (!r || process.env.VERCEL_ENV === "production") return {};
  return { "x-survey-amp-status": String(r.status), "x-survey-amp-ingested": String(r.ingested) };
}
