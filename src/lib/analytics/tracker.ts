import type { AnalyticsEventName } from "@/types";

export interface TrackedEventPayload {
  name: AnalyticsEventName;
  properties: Record<string, unknown>;
  timestamp: string;
}

const EVENT_BUFFER_KEY = "salkka_malkka_analytics_buffer";
const MAX_BUFFER_SIZE = 100;

declare global {
  interface Window {
    __SALKKA_ANALYTICS_INITIALIZED__?: boolean;
  }
}

/**
 * 단일 분석 이벤트 게이트웨이.
 * PRD 기준: Amplitude 연동 전이라도 모든 이벤트가 한 곳을 거쳐 전송되도록 구조를 유지합니다.
 * NEXT_PUBLIC_AMPLITUDE_API_KEY가 설정되면 Amplitude HTTP API / SDK로 일괄 연결됩니다.
 */
export function initAnalytics(userId?: string): void {
  if (typeof window === "undefined") return;
  if (window.__SALKKA_ANALYTICS_INITIALIZED__) return;

  window.__SALKKA_ANALYTICS_INITIALIZED__ = true;

  // 로그인 없이도 사용자별로 행동을 구분할 수 있도록 익명 기기 ID를 미리 만들어 둡니다.
  // Amplitude 연결 시 이 값이 device_id로 쓰입니다.
  getOrCreateDeviceId();

  if (process.env.NODE_ENV === "development") {
    console.info("[Analytics] initialized", {
      provider: process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY
        ? "amplitude"
        : "local-gateway",
      userId: userId ?? "anonymous",
    });
  }
}

/** Amplitude로 보내는 이벤트. 나머지는 기기의 디버그 버퍼에만 쌓입니다. */
const AMPLITUDE_EVENTS: ReadonlySet<AnalyticsEventName> = new Set([
  "app_opened",
  "product_registered",
  "weighing_started",
  "weighing_completed",
  "decision_buy",
  "decision_not_buy",
]);

/** 개발·검증 데이터와 실제 사용자 테스트 데이터를 구분하는 값 (env 속성) */
function analyticsEnv(): string {
  return (
    process.env.NEXT_PUBLIC_APP_ENV ||
    (process.env.NODE_ENV === "production" ? "user_test" : "dev")
  );
}

const ONCE_KEY = "salkka_malkka_events_once_v1";

function readOnce(): Record<string, true> {
  try {
    return JSON.parse(window.localStorage.getItem(ONCE_KEY) || "{}");
  } catch {
    return {};
  }
}

/**
 * 같은 대상(key)에 대해 이벤트를 딱 한 번만 기록합니다. 새로고침·뒤로가기로 다시 들어와도 중복되지 않습니다.
 * Amplitude에는 insert_id로도 넘겨 서버 쪽에서 한 번 더 중복을 걸러냅니다.
 */
export function trackOnce(
  name: AnalyticsEventName,
  key: string,
  properties: Record<string, unknown> = {}
): void {
  if (typeof window === "undefined") return;
  const id = `${name}:${key}`;
  const done = readOnce();
  if (done[id]) return;
  done[id] = true;
  try {
    window.localStorage.setItem(ONCE_KEY, JSON.stringify(done));
  } catch {
    // 저장이 안 되어도 이벤트는 보냅니다.
  }
  trackEvent(name, properties, id);
}

/** 브라우저 탭(세션)당 한 번만 기록합니다. */
export function trackOncePerSession(
  name: AnalyticsEventName,
  properties: Record<string, unknown> = {}
): void {
  if (typeof window === "undefined") return;
  const key = `salkka_malkka_session_${name}`;
  try {
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // sessionStorage를 못 쓰면 그냥 기록합니다.
  }
  trackEvent(name, properties);
}

export function trackEvent(
  name: AnalyticsEventName,
  properties: Record<string, unknown> = {},
  insertId?: string
): void {
  if (typeof window === "undefined") return;

  const payload: TrackedEventPayload = {
    name,
    properties: {
      ...properties,
      path: window.location.pathname,
    },
    timestamp: new Date().toISOString(),
  };

  // 1. 로컬 디버그 버퍼 저장 (지표 검증용)
  try {
    const raw = window.localStorage.getItem(EVENT_BUFFER_KEY);
    const list: TrackedEventPayload[] = raw ? JSON.parse(raw) : [];
    list.push(payload);
    if (list.length > MAX_BUFFER_SIZE) {
      list.splice(0, list.length - MAX_BUFFER_SIZE);
    }
    window.localStorage.setItem(EVENT_BUFFER_KEY, JSON.stringify(list));
  } catch {
    // localStorage 접근 불가 환경 무시
  }

  // 2. Amplitude HTTP API (키가 있고, 퍼널 이벤트일 때만). 이름·이미지 등 개인정보는 보내지 않습니다.
  const amplitudeKey = process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY;
  if (amplitudeKey && AMPLITUDE_EVENTS.has(name)) {
    const deviceId = getOrCreateDeviceId();
    const endpoint =
      process.env.NEXT_PUBLIC_AMPLITUDE_SERVER_ZONE === "EU"
        ? "https://api.eu.amplitude.com/2/httpapi"
        : "https://api2.amplitude.com/2/httpapi";
    void fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: amplitudeKey,
        events: [
          {
            device_id: deviceId, // 익명 기기 ID. user_id(로그인 정보)는 보내지 않습니다.
            event_type: payload.name,
            event_properties: { ...properties, env: analyticsEnv() },
            user_properties: { env: analyticsEnv(), app_version: "v1" },
            time: Date.now(),
            insert_id: insertId ? `${deviceId}:${insertId}` : undefined,
          },
        ],
      }),
      keepalive: true,
    }).catch(() => {
      // 분석 전송 실패가 유저 플로우를 방해하지 않도록 무음 처리
    });
  } else if (process.env.NODE_ENV === "development") {
    console.debug(`[Analytics] ${payload.name}`, payload.properties);
  }
}

export function getOrCreateDeviceId(): string {
  const key = "salkka_malkka_device_id";
  try {
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(key, generated);
    return generated;
  } catch {
    return "anonymous-device";
  }
}

export function getBufferedEvents(): TrackedEventPayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(EVENT_BUFFER_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
