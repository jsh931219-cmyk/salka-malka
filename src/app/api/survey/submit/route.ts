import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  CONSENT_VERSION,
  SURVEY_VERSION,
  V2_QUESTION_IDS,
  normalizeAnswers,
  validateAll,
  type Answers,
} from "@/lib/survey/schema";
import { allow, clientIp } from "@/lib/server/rateLimit";
import { sendSurveyEvent } from "@/lib/server/surveyAmplitude";
import { ampHeaders, openToken, secretReady, surveyEnv } from "@/lib/server/surveyEnv";
import { ctxFor, findProduct, isWeighed, v1Users } from "@/lib/server/surveyFlow";
import { putJsonOnce, readJsonFile, storageReady, surveyDir } from "@/lib/server/surveyStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SID = /^[A-Za-z0-9_-]{8,64}$/;
const SUB = /^[A-Za-z0-9_-]{8,64}$/;
/** 제품 단위로 저장하는 질문 (나머지는 사용자 단위) */
const PRODUCT_QUESTIONS = new Set([
  "purchase_status",
  "purchase_reason",
  "intent_change",
  "price_realism",
  "decision_help",
  "weighing_thoughts",
]);

function validDate(value: unknown, now: number): number | null {
  if (typeof value !== "string") return null;
  const t = Date.parse(value);
  if (Number.isNaN(t) || t > now + 5 * 60_000 || t < now - 12 * 3_600_000) return null;
  return t;
}

/** 설문 제출. 사용자당 1건만 저장되고, 같은 제출을 다시 보내도 같은 성공 응답을 돌려줍니다. */
export async function POST(request: Request) {
  if (!storageReady() || !secretReady()) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const text = await request.text();
  if (text.length > 40_000) return NextResponse.json({ error: "too_large" }, { status: 413 });
  let body: {
    token?: unknown;
    submissionId?: unknown;
    sid?: unknown;
    productKey?: unknown;
    answers?: unknown;
    startedAt?: unknown;
  };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const token = openToken(body.token);
  if (!token) return NextResponse.json({ error: "session_expired" }, { status: 401 });
  const sid = typeof body.sid === "string" && SID.test(body.sid) ? body.sid : "unknown_sid";
  const submissionId = typeof body.submissionId === "string" && SUB.test(body.submissionId) ? body.submissionId : null;
  if (!submissionId) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  if (!allow(`submit:${clientIp(request)}`, 20, 10 * 60_000)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const env = surveyEnv();
  const round = token.round;
  const users = await v1Users(round, true);
  const user = users.find((u) => u.anon_id === token.anon);
  if (!user) return NextResponse.json({ error: "user_not_found" }, { status: 404 });

  // 화면에 보였던 선택지가 아니라, 서버가 기록에서 다시 계산한 분기로 검증합니다.
  const answerable = user.products.filter(isWeighed);
  const selected = findProduct(user, body.productKey);
  if (answerable.length > 0 && !(selected && isWeighed(selected))) {
    return NextResponse.json({ error: "product_required" }, { status: 422 });
  }
  const ctx = ctxFor(user, answerable.length > 0 ? selected : null);

  const answers: Answers =
    body.answers && typeof body.answers === "object" && !Array.isArray(body.answers)
      ? (body.answers as Answers)
      : {};
  const problems = validateAll(answers, ctx);
  if (Object.keys(problems).length > 0) {
    await sendSurveyEvent({
      name: "survey_error", anonId: user.anon_id, sid, round, env, version: SURVEY_VERSION,
      props: { stage: "submit", error_code: "validation", question_count: Object.keys(problems).length },
    });
    return NextResponse.json({ error: "validation", problems }, { status: 422 });
  }

  const now = Date.now();
  const dir = surveyDir(round, env);
  const path = `${dir}/responses/${user.anon_id}.json`;
  const marker = await readJsonFile<{ matched_at: string }>(`${dir}/started/${user.anon_id}.json`);
  const startedMs = validDate(body.startedAt, now) ?? (marker ? Date.parse(marker.matched_at) : now);
  const durationSec = Math.max(0, Math.round((now - startedMs) / 1000));

  const { choices, texts } = normalizeAnswers(answers, ctx);
  // 질문을 상품 단위 / V2 콘셉트 / 사용자 단위로 나눠 저장합니다.
  const bucketOf = (key: string) => {
    const q = key.replace(/__other$/, "");
    return PRODUCT_QUESTIONS.has(q) ? "product" : V2_QUESTION_IDS.has(q) ? "v2" : "user";
  };
  const pick = <T,>(src: Record<string, T>, bucket: "product" | "v2" | "user") =>
    Object.fromEntries(Object.entries(src).filter(([k]) => bucketOf(k) === bucket)) as Record<string, T>;

  const record = {
    response_id: randomUUID(),
    submission_id: submissionId,
    survey_version: SURVEY_VERSION,
    consent: { version: CONSENT_VERSION, matched_at: marker?.matched_at ?? null },
    test_round: round,
    env,
    anon_id: user.anon_id,
    nickname: user.nickname,
    path: ctx.isDropout ? "dropout" : "product",
    started_at: new Date(startedMs).toISOString(),
    submitted_at: new Date(now).toISOString(),
    duration_sec: durationSec,
    // 기존 테스트에서 어디까지 이용했는지 (이탈 지점 확인용)
    v1_progress: {
      furthest_step: user.furthest_step,
      last_screen: user.last_screen,
      reached: user.reached,
      product_count: user.products.length,
    },
    // 상품 단위 답변은 상품 ID에 연결해 저장합니다.
    product: selected && ctx.hasWeighing
      ? {
          product_id: selected.product_id,
          name: selected.name ?? "",
          price: selected.price ?? null,
          weighing_result: { item_wins: selected.item_wins ?? null, total_rounds: 3, attempts: selected.weighing_attempts ?? null },
          v1_decision: selected.decision ?? null, // 서비스 안에서 내린 결정 (실제 구매와 별개)
          choices: pick(choices, "product"),
          texts: pick(texts, "product"),
        }
      : null,
    // V2 콘셉트 테스트 답변 (V1 사용성 질문과 따로 보관·집계)
    v2: { choices: pick(choices, "v2"), texts: pick(texts, "v2") },
    // 사용자 단위 답변 (V1 사용성)
    choices: pick(choices, "user"),
    texts: pick(texts, "user"),
  };

  const created = await putJsonOnce(path, record);
  if (!created) {
    const existing = await readJsonFile<{ submission_id?: string }>(path);
    if (existing?.submission_id === submissionId) return NextResponse.json({ ok: true, duplicate: true });
    return NextResponse.json({ error: "already_submitted" }, { status: 409 });
  }

  // Amplitude에는 코드·점수만 보냅니다. 주관식 원문은 보내지 않아요.
  const props: Record<string, string | number | boolean | null> = {
    path: record.path,
    duration_sec: durationSec,
    v1_decision: selected?.decision ?? null,
    has_product_answers: Boolean(record.product),
  };
  const allChoices = { ...record.choices, ...record.v2.choices, ...(record.product?.choices ?? {}) };
  for (const [qid, c] of Object.entries(allChoices)) {
    props[`${qid}_code`] = c.codes.join("|");
    if (c.scores.length === 1 && c.scores[0] !== null) props[`${qid}_score`] = c.scores[0];
  }
  const textFilled = Object.keys({ ...record.texts, ...record.v2.texts, ...(record.product?.texts ?? {}) }).length;
  props.text_answer_count = textFilled;
  const amp = await sendSurveyEvent({
    name: "survey_submitted", anonId: user.anon_id, sid, round, env, version: SURVEY_VERSION,
    insertId: `survey_submitted:${record.response_id}`, props,
  });
  return NextResponse.json({ ok: true }, { headers: ampHeaders(amp) });
}
