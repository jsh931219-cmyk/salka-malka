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

  if (process.env.NODE_ENV === "development") {
    console.info("[Analytics] initialized", {
      provider: process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY
        ? "amplitude"
        : "local-gateway",
      userId: userId ?? "anonymous",
    });
  }
}

export function trackEvent(
  name: AnalyticsEventName,
  properties: Record<string, unknown> = {}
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

  // 2. Amplitude HTTP API 연동 (API Key가 있을 때 비동기 전송)
  const amplitudeKey = process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY;
  if (amplitudeKey) {
    const deviceId = getOrCreateDeviceId();
    void fetch("https://api2.amplitude.com/2/httpapi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: amplitudeKey,
        events: [
          {
            device_id: deviceId,
            event_type: payload.name,
            event_properties: payload.properties,
            time: Date.now(),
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

function getOrCreateDeviceId(): string {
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
