import { NextResponse } from "next/server";
import { CONSENT_VERSION, SURVEY_VERSION } from "@/lib/survey/schema";
import { allow, clientIp } from "@/lib/server/rateLimit";
import { sendSurveyEvent } from "@/lib/server/surveyAmplitude";
import { ampHeaders, hashShort, sealToken, secretReady, surveyEnv, surveyRound } from "@/lib/server/surveyEnv";
import { isDropoutUser, productCards, v1Users } from "@/lib/server/surveyFlow";
import {
  putJsonOnce,
  putJsonOverwrite,
  readJsonFile,
  storageReady,
  surveyDir,
} from "@/lib/server/surveyStore";
import { normNick } from "@/lib/server/v1data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SID = /^[A-Za-z0-9_-]{8,64}$/;
const TOKEN_TTL = 1000 * 60 * 60 * 6;

/**
 * 닉네임으로 기존 테스트 기록을 찾습니다. 서버에서만 비교하고, 전체 목록은 절대 내려주지 않습니다.
 * 일치하는 사용자가 정확히 1명일 때만 그 사람의 최소 정보(상품명·가격·저울질 결과·결정)를 돌려줍니다.
 */
export async function POST(request: Request) {
  const round = surveyRound();
  if (!round || !storageReady() || !secretReady()) {
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  }
  let body: { nickname?: unknown; consent?: unknown; sid?: unknown };
  try {
    body = JSON.parse(await request.text().then((t) => (t.length > 2000 ? "" : t)));
  } catch {
    return NextResponse.json({ status: "bad_request" }, { status: 400 });
  }
  const sid = typeof body.sid === "string" && SID.test(body.sid) ? body.sid : null;
  const nickname = typeof body.nickname === "string" ? normNick(body.nickname) : "";
  if (!sid || !nickname || nickname.length > 40) {
    return NextResponse.json({ status: "bad_request" }, { status: 400 });
  }
  if (body.consent !== true) return NextResponse.json({ status: "no_consent" }, { status: 403 });

  const env = surveyEnv();
  const ip = clientIp(request);
  // 같은 IP에서 10분에 10번까지만 조회할 수 있어요.
  if (!allow(`lookup:${ip}`, 10, 10 * 60_000)) {
    await sendSurveyEvent({ name: "survey_error", sid, round, env, version: SURVEY_VERSION, props: { stage: "lookup", error_code: "rate_limited" } });
    return NextResponse.json({ status: "rate_limited" }, { status: 429 });
  }

  const users = await v1Users(round);
  const matches = users.filter((u) => u.nickname && normNick(u.nickname) === nickname);

  if (matches.length === 0) {
    await sendSurveyEvent({ name: "survey_error", sid, round, env, version: SURVEY_VERSION, props: { stage: "lookup", error_code: "not_found" } });
    return NextResponse.json({ status: "not_found" });
  }

  const dir = surveyDir(round, env);
  if (matches.length > 1) {
    // 임의로 연결하지 않고, 관리자가 확인할 수 있게 기록만 남깁니다.
    const path = `${dir}/conflicts/${hashShort(nickname)}.json`;
    const prev = await readJsonFile<{ first_at: string; attempts: number }>(path);
    await putJsonOverwrite(path, {
      nickname,
      candidates: matches.length,
      first_at: prev?.first_at ?? new Date().toISOString(),
      last_at: new Date().toISOString(),
      attempts: (prev?.attempts ?? 0) + 1,
      test_round: round,
      env,
    });
    await sendSurveyEvent({ name: "survey_error", sid, round, env, version: SURVEY_VERSION, props: { stage: "lookup", error_code: "duplicate_nickname", candidates: matches.length } });
    return NextResponse.json({ status: "ambiguous" });
  }

  const user = matches[0];
  const answered = await readJsonFile<{ submitted_at: string }>(`${dir}/responses/${user.anon_id}.json`);
  if (answered) {
    return NextResponse.json({ status: "already_submitted", displayName: nickname });
  }

  const now = new Date().toISOString();
  const marker = `${dir}/started/${user.anon_id}.json`;
  await putJsonOnce(marker, {
    anon_id: user.anon_id,
    nickname,
    matched_at: now,
    consent: { version: CONSENT_VERSION, at: now },
    test_round: round,
    env,
  });

  const cards = productCards(user);
  const dropout = isDropoutUser(user);
  const amp = await sendSurveyEvent({
    name: "survey_user_matched",
    anonId: user.anon_id,
    sid,
    round,
    env,
    version: SURVEY_VERSION,
    insertId: `survey_user_matched:${user.anon_id}:${sid}`,
    props: {
      product_count: cards.length,
      answerable_product_count: cards.filter((c) => c.answerable).length,
      is_dropout_path: dropout,
      v1_furthest_step: user.furthest_step,
    },
  });

  return NextResponse.json(
    {
      status: "matched",
      token: sealToken({ anon: user.anon_id, round, env, exp: Date.now() + TOKEN_TTL }),
      displayName: nickname,
      isDropout: dropout,
      products: cards,
    },
    { headers: ampHeaders(amp) }
  );
}
