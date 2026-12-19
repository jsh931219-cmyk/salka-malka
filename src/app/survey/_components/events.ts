"use client";

/**
 * 설문 이벤트를 서버(/api/survey/event)로 보냅니다. 서버가 Amplitude로 전달해요.
 * 기존 V1의 분석 모듈(tracker)은 쓰지 않아서 app_opened 등 V1 이벤트와 섞이지 않습니다.
 * 주관식 원문은 보내지 않으며, 단계 이름·번호·소요 시간 같은 값만 보냅니다.
 */
export function newSurveySession(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, "")
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export function sendSurveyEvent(
  name: "survey_opened" | "survey_started" | "survey_step_completed" | "survey_error",
  sid: string,
  token: string | null,
  props: Record<string, string | number> = {},
  consent = false
): void {
  // 동의 전에는 어떤 이벤트도 보내지 않습니다. (서버도 동의 없는 이벤트는 거절해요)
  if (!consent) return;
  try {
    void fetch("/api/survey/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, sid, token, props, consent: true }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // 분석 전송 실패는 설문 진행에 영향을 주지 않아요.
  }
}
