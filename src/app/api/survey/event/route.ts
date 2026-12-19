import { NextResponse } from "next/server";
import { SURVEY_VERSION } from "@/lib/survey/schema";
import { allow, clientIp } from "@/lib/server/rateLimit";
import { sendSurveyEvent, type SurveyEventName } from "@/lib/server/surveyAmplitude";
import { ampHeaders, openToken, surveyEnv, surveyRound } from "@/lib/server/surveyEnv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SID = /^[A-Za-z0-9_-]{8,64}$/;
/** 브라우저가 보낼 수 있는 이벤트 (연결·제출 이벤트는 서버가 직접 만듭니다) */
const CLIENT_EVENTS = new Set<SurveyEventName>(["survey_opened", "survey_started", "survey_step_completed", "survey_error"]);
const CODE = /^[a-z0-9_]{1,40}$/;
const PATHS = new Set(["product", "dropout"]);
const STAGES = new Set(["lookup", "submit", "load", "navigate"]);

const int = (v: unknown, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null;

/** 설문 화면에서 생기는 이벤트를 받아 Amplitude로 전달합니다. 허용된 항목만 걸러서 보내요. */
export async function POST(request: Request) {
  const round = surveyRound();
  if (!round) return NextResponse.json({ ok: false }, { status: 503 });
  const text = await request.text();
  if (text.length > 2000) return NextResponse.json({ ok: false }, { status: 413 });
  let body: { name?: unknown; sid?: unknown; token?: unknown; consent?: unknown; props?: Record<string, unknown> };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  // 동의하기 전에는 어떤 분석 이벤트도 받지 않습니다.
  if (body.consent !== true) return NextResponse.json({ ok: false, error: "no_consent" }, { status: 403 });
  const name = body.name as SurveyEventName;
  if (!CLIENT_EVENTS.has(name) || typeof body.sid !== "string" || !SID.test(body.sid)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!allow(`event:${clientIp(request)}`, 200, 10 * 60_000)) return NextResponse.json({ ok: false }, { status: 429 });

  const token = body.token ? openToken(body.token) : null;
  const raw = body.props ?? {};
  const props: Record<string, string | number | boolean | null> = {};
  if (typeof raw.step_id === "string" && CODE.test(raw.step_id)) props.step_id = raw.step_id;
  for (const k of ["step_index", "step_total"] as const) {
    const v = int(raw[k], 50);
    if (v !== null) props[k] = v;
  }
  const ms = int(raw.duration_ms, 3_600_000);
  if (ms !== null) props.duration_ms = ms;
  if (typeof raw.path === "string" && PATHS.has(raw.path)) props.path = raw.path;
  if (typeof raw.stage === "string" && STAGES.has(raw.stage)) props.stage = raw.stage;
  if (typeof raw.error_code === "string" && CODE.test(raw.error_code)) props.error_code = raw.error_code;
  if (name === "survey_opened") {
    const ua = request.headers.get("user-agent") ?? "";
    props.device_type = /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop";
  }

  const amp = await sendSurveyEvent({
    name,
    anonId: token?.anon ?? null,
    sid: body.sid,
    round,
    env: surveyEnv(),
    version: SURVEY_VERSION,
    props,
  });
  return NextResponse.json({ ok: true }, { headers: ampHeaders(amp) });
}
