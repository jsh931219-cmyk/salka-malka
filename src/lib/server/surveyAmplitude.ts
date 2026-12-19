/**
 * 설문 전용 Amplitude 이벤트(서버에서 전송).
 * - 주관식 원문은 절대 보내지 않습니다. 객관식 코드·점수·횟수 같은 분석용 값만 보냅니다.
 * - 기존 V1과 같은 익명 ID를 user_id로 써서 같은 사용자로 묶이되, 이벤트 이름과 funnel=survey 로 퍼널을 분리합니다.
 * - app_opened 등 기존 V1 이벤트는 만들지 않습니다.
 */
export const SURVEY_EVENTS = [
  "survey_opened",
  "survey_user_matched",
  "survey_started",
  "survey_step_completed",
  "survey_submitted",
  "survey_error",
] as const;
export type SurveyEventName = (typeof SURVEY_EVENTS)[number];

type Prop = string | number | boolean | null;

/** Amplitude 접수 결과 (검증용). status=0 이면 보내지 못한 것(키 없음·네트워크 오류) */
export interface AmpResult {
  status: number;
  ingested: number;
}

function endpoint(): string {
  return process.env.NEXT_PUBLIC_AMPLITUDE_SERVER_ZONE === "EU"
    ? "https://api.eu.amplitude.com/2/httpapi"
    : "https://api2.amplitude.com/2/httpapi";
}

export async function sendSurveyEvent(input: {
  name: SurveyEventName;
  /** 기존 V1 익명 ID (연결된 뒤에만) */
  anonId?: string | null;
  /** 설문 접속마다 만드는 임의 ID (연결 전 이벤트용) */
  sid: string;
  round: string;
  env: string;
  version: string;
  props?: Record<string, Prop>;
  insertId?: string;
}): Promise<AmpResult> {
  const key = process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY;
  const event = {
    device_id: input.anonId ?? `survey_${input.sid}`,
    ...(input.anonId ? { user_id: input.anonId } : {}),
    event_type: input.name,
    time: Date.now(),
    insert_id: input.insertId ?? `${input.name}:${input.sid}:${Date.now()}`,
    event_properties: {
      ...input.props,
      funnel: "survey",
      survey_version: input.version,
      test_round: input.round,
      env: input.env,
      linked_to_v1_user: Boolean(input.anonId),
      survey_session: input.sid,
    },
    user_properties: { test_round: input.round, env: input.env },
  };
  if (process.env.SURVEY_AMPLITUDE_DEBUG === "1") {
    console.info("[survey-amplitude]", JSON.stringify(event));
  }
  if (!key) return { status: 0, ingested: 0 };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, events: [event] }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const json = (await res.json().catch(() => ({}))) as { events_ingested?: number };
    return { status: res.status, ingested: json.events_ingested ?? 0 };
  } catch {
    // 분석 전송 실패가 설문 응답을 막으면 안 되므로 조용히 넘어갑니다.
    return { status: 0, ingested: 0 };
  }
}
