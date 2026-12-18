import type { AnalyticsEventName } from "@/types";

/**
 * V1 사용자 테스트용 분석 게이트웨이.
 *
 * - 모든 이벤트는 trackEvent() 하나를 거칩니다.
 * - 이벤트는 먼저 기기의 전송 대기열(outbox)에 쌓이고, 동의가 있을 때만 서버로 나갑니다.
 *   전송에 성공할 때까지 남아 있어서 새로고침·오프라인에도 누락되지 않습니다.
 * - 나가는 곳은 두 군데: ① Amplitude HTTP API(퍼널 분석) ② /api/collect(비공개 저장소, 상세 기록).
 * - 모든 이벤트는 event_id를 가지며, Amplitude(insert_id)와 저장소 양쪽에서 같은 id로 중복을 걸러냅니다.
 * - 개발·검증 데이터와 실제 테스트 데이터는 test_round(회차)와 env 값으로 구분합니다.
 */

export interface TrackedEventPayload {
  name: AnalyticsEventName;
  properties: Record<string, unknown>;
  timestamp: string;
}

/** 기기에 저장되는 한 건의 이벤트 */
export interface EventRecord {
  event_id: string;
  name: AnalyticsEventName;
  ts: string; // ISO
  time: number; // epoch ms
  anon_id: string;
  nickname: string | null;
  test_round: string;
  env: string;
  session_id: string;
  props: Record<string, unknown>;
}

interface OutboxItem {
  id: string;
  /** 이벤트 */
  e?: EventRecord;
  /** 상품 이미지 업로드 */
  img?: { productId: string; dataUrl: string; round: string };
  /** Amplitude 전송 완료 */
  a: 0 | 1;
  /** 저장소 전송 완료 */
  c: 0 | 1;
}

const EVENT_BUFFER_KEY = "salkka_malkka_analytics_buffer";
const MAX_BUFFER_SIZE = 100;
const OUTBOX_KEY = "salkka_malkka_outbox_v1";
const MAX_OUTBOX = 600;
const ONCE_KEY = "salkka_malkka_events_once_v1";
const MARKS_KEY = "salkka_malkka_marks_v1";
const VISITS_KEY = "salkka_malkka_visits_v1";
const CONSENT_KEY = "salkka_malkka_consent_v1";
const SESSION_KEY = "salkka_malkka_session_v1";

declare global {
  interface Window {
    __SALKKA_ANALYTICS_INITIALIZED__?: boolean;
  }
}

/* ───────────── 환경 / 회차 구분 ───────────── */

/** 테스트 회차. 실제 사용자 테스트를 시작할 때 이 값을 바꿔 배포하면 0명부터 다시 집계됩니다. */
export function testRound(): string {
  return process.env.NEXT_PUBLIC_TEST_ROUND || "qa-1";
}

/** 개발(로컬)과 배포 데이터를 구분하는 값 */
function analyticsEnv(): string {
  if (process.env.NEXT_PUBLIC_APP_ENV) return process.env.NEXT_PUBLIC_APP_ENV;
  if (process.env.NODE_ENV !== "production") return "dev";
  // qa로 시작하는 회차는 사전 검증, 그 외 회차는 실제 사용자 테스트입니다.
  return testRound().startsWith("qa") ? "qa" : "user_test";
}

/* ───────────── 동의 ───────────── */

export function hasConsent(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(window.localStorage.getItem(CONSENT_KEY));
  } catch {
    return false;
  }
}

/** 수집 동의를 기록하고, 그동안 쌓아 둔 이벤트를 보냅니다. */
export function giveConsent(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CONSENT_KEY,
      JSON.stringify({ v: 1, at: new Date().toISOString() })
    );
  } catch {
    // ignore
  }
  trackEvent("consent_given", { consent_version: 1 });
  void flush();
}

/* ───────────── 사용자 식별 ───────────── */

let nickname: string | null = null;

/** 닉네임을 익명 ID와 연결합니다. 이후 모든 이벤트에 함께 기록됩니다. */
export function setAnalyticsNickname(name: string | null | undefined): void {
  nickname = name && name.trim() ? name.trim() : null;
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

function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ───────────── 세션 / 방문 ───────────── */

interface SessionInfo {
  id: string;
  start: number;
}
let session: SessionInfo | null = null;

function getSession(): SessionInfo {
  if (session) return session;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      session = JSON.parse(raw) as SessionInfo;
      return session;
    }
  } catch {
    // ignore
  }
  session = { id: newId(), start: Date.now() };
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
  return session;
}

interface Visits {
  first: string;
  last: string;
  count: number;
}

function readVisits(): Visits | null {
  try {
    const raw = window.localStorage.getItem(VISITS_KEY);
    return raw ? (JSON.parse(raw) as Visits) : null;
  } catch {
    return null;
  }
}

/** 브라우저 탭(세션)당 한 번, 서비스 접속을 기록합니다. 방문 횟수·재방문 간격도 함께 남깁니다. */
export function trackAppOpened(): void {
  if (typeof window === "undefined") return;
  const key = "salkka_malkka_session_app_opened";
  try {
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // sessionStorage를 못 쓰면 그냥 기록합니다.
  }
  const prev = readVisits();
  const now = new Date();
  const next: Visits = {
    first: prev?.first ?? now.toISOString(),
    last: now.toISOString(),
    count: (prev?.count ?? 0) + 1,
  };
  try {
    window.localStorage.setItem(VISITS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  const ua = navigator.userAgent;
  trackEvent("app_opened", {
    is_first_visit: !prev,
    visit_count: next.count,
    first_visit_at: next.first,
    hours_since_last_visit: prev
      ? Math.round(((now.getTime() - new Date(prev.last).getTime()) / 36e5) * 10) / 10
      : null,
    days_since_first_visit: prev
      ? Math.floor((now.getTime() - new Date(prev.first).getTime()) / 864e5)
      : 0,
    device_type: /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop",
    os: /iPhone|iPad/i.test(ua) ? "ios" : /Android/i.test(ua) ? "android" : /Mac/i.test(ua) ? "mac" : /Win/i.test(ua) ? "windows" : "other",
    viewport_w: window.innerWidth,
    viewport_h: window.innerHeight,
    language: navigator.language,
    standalone: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
  });
}

/* ───────────── 한 번만 / 표식 ───────────── */

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

/**
 * 같은 대상(key)에 대해 이벤트를 딱 한 번만 기록합니다. 새로고침·뒤로가기로 다시 들어와도 중복되지 않습니다.
 * 회차(test_round)가 바뀌면 다시 기록됩니다.
 */
export function trackOnce(
  name: AnalyticsEventName,
  key: string,
  properties: Record<string, unknown> = {}
): boolean {
  if (typeof window === "undefined") return false;
  const id = `${testRound()}:${name}:${key}`;
  const done = readJson<Record<string, true>>(ONCE_KEY, {});
  if (done[id]) return false;
  done[id] = true;
  writeJson(ONCE_KEY, done);
  trackEvent(name, properties, id);
  return true;
}

/** 이벤트를 이미 기록한 횟수(고유 대상 수) */
export function countOnce(name: AnalyticsEventName): number {
  if (typeof window === "undefined") return 0;
  const prefix = `${testRound()}:${name}:`;
  return Object.keys(readJson<Record<string, true>>(ONCE_KEY, {})).filter((k) =>
    k.startsWith(prefix)
  ).length;
}

/** 시각 표식(구매 결정까지 걸린 시간 같은 것을 계산하려고 씁니다.) */
export function setMark(name: string, key: string): void {
  if (typeof window === "undefined") return;
  const marks = readJson<Record<string, number>>(MARKS_KEY, {});
  marks[`${testRound()}:${name}:${key}`] = Date.now();
  writeJson(MARKS_KEY, marks);
}

/** 표식 이후 지난 시간(ms). 표식이 없으면 null */
export function sinceMark(name: string, key: string): number | null {
  if (typeof window === "undefined") return null;
  const at = readJson<Record<string, number>>(MARKS_KEY, {})[`${testRound()}:${name}:${key}`];
  return at ? Date.now() - at : null;
}

/** 이름 붙인 횟수 카운터 (등록 수정 횟수, 저울질 진행 횟수 등) */
export function bumpCounter(name: string, key: string): number {
  if (typeof window === "undefined") return 0;
  const counters = readJson<Record<string, number>>(MARKS_KEY + "_counters", {});
  const k = `${testRound()}:${name}:${key}`;
  counters[k] = (counters[k] ?? 0) + 1;
  writeJson(MARKS_KEY + "_counters", counters);
  return counters[k];
}

export function readCounter(name: string, key: string): number {
  if (typeof window === "undefined") return 0;
  return readJson<Record<string, number>>(MARKS_KEY + "_counters", {})[`${testRound()}:${name}:${key}`] ?? 0;
}

/* ───────────── 이벤트 기록 ───────────── */

export function initAnalytics(userId?: string): void {
  if (typeof window === "undefined") return;
  if (window.__SALKKA_ANALYTICS_INITIALIZED__) return;
  window.__SALKKA_ANALYTICS_INITIALIZED__ = true;

  // 로그인 없이도 사용자별로 행동을 구분할 수 있도록 익명 기기 ID를 미리 만들어 둡니다.
  getOrCreateDeviceId();
  getSession();
  void flush();

  if (process.env.NODE_ENV === "development") {
    console.info("[Analytics] initialized", {
      provider: process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY ? "amplitude" : "local-gateway",
      round: testRound(),
      userId: userId ?? "anonymous",
    });
  }
}

export function trackEvent(
  name: AnalyticsEventName,
  properties: Record<string, unknown> = {},
  insertId?: string
): void {
  if (typeof window === "undefined") return;

  const s = getSession();
  const now = Date.now();
  const record: EventRecord = {
    event_id: insertId ?? newId(),
    name,
    ts: new Date(now).toISOString(),
    time: now,
    anon_id: getOrCreateDeviceId(),
    nickname,
    test_round: testRound(),
    env: analyticsEnv(),
    session_id: s.id,
    props: {
      ...properties,
      path: window.location.pathname,
      session_elapsed_ms: now - s.start,
      visit_count: readVisits()?.count ?? 1,
    },
  };

  // 1. 로컬 디버그 버퍼 (지표 검증용)
  try {
    const raw = window.localStorage.getItem(EVENT_BUFFER_KEY);
    const list: TrackedEventPayload[] = raw ? JSON.parse(raw) : [];
    list.push({ name, properties: record.props, timestamp: record.ts });
    if (list.length > MAX_BUFFER_SIZE) list.splice(0, list.length - MAX_BUFFER_SIZE);
    window.localStorage.setItem(EVENT_BUFFER_KEY, JSON.stringify(list));
  } catch {
    // localStorage 접근 불가 환경 무시
  }

  // 2. 전송 대기열에 넣고 보냅니다.
  enqueue({
    id: record.event_id,
    e: record,
    a: process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY ? 0 : 1,
    c: 0,
  });
  scheduleFlush();

  if (process.env.NODE_ENV === "development") {
    console.debug(`[Analytics] ${name}`, record.props);
  }
}

/** 상품 이미지(크롭한 것)를 비공개 저장소로 올립니다. 성공할 때까지 기기에 남습니다. */
export function queueImageUpload(productId: string, dataUrl: string): void {
  if (typeof window === "undefined") return;
  enqueue({
    id: `img:${testRound()}:${productId}:${dataUrl.length}:${dataUrl.slice(-24)}`,
    img: { productId, dataUrl, round: testRound() },
    a: 1,
    c: 0,
  });
  scheduleFlush();
}

/* ───────────── 전송 대기열 ───────────── */

function loadOutbox(): OutboxItem[] {
  return readJson<OutboxItem[]>(OUTBOX_KEY, []);
}

function saveOutbox(list: OutboxItem[]): void {
  try {
    window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(list));
  } catch {
    // 저장 공간이 부족하면 이미지부터 포기하지 않고 오래된 이벤트를 덜어냅니다.
    try {
      window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(-Math.floor(list.length / 2))));
    } catch {
      // ignore
    }
  }
}

function enqueue(item: OutboxItem): void {
  const list = loadOutbox();
  if (list.some((x) => x.id === item.id)) return;
  list.push(item);
  if (list.length > MAX_OUTBOX) list.splice(0, list.length - MAX_OUTBOX);
  saveOutbox(list);
}

let timer: ReturnType<typeof setTimeout> | undefined;
let flushing = false;
let again = false;

function scheduleFlush(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = undefined;
    void flush();
  }, 800);
}

function amplitudeEndpoint(): string {
  return process.env.NEXT_PUBLIC_AMPLITUDE_SERVER_ZONE === "EU"
    ? "https://api.eu.amplitude.com/2/httpapi"
    : "https://api2.amplitude.com/2/httpapi";
}

function toAmplitude(e: EventRecord) {
  return {
    device_id: e.anon_id, // 익명 기기 ID
    user_id: e.anon_id, // 같은 값을 user_id로도 써서 닉네임과 한 사용자로 묶습니다.
    event_type: e.name,
    time: e.time,
    insert_id: e.event_id,
    session_id: Number(getSession().start),
    event_properties: { ...e.props, test_round: e.test_round, env: e.env },
    user_properties: {
      nickname: e.nickname,
      test_round: e.test_round,
      env: e.env,
      app_version: "v1",
    },
  };
}

export async function flush(): Promise<void> {
  if (typeof window === "undefined" || !hasConsent()) return;
  if (flushing) {
    again = true;
    return;
  }
  flushing = true;
  try {
    const list = loadOutbox();
    if (list.length === 0) return;
    const key = process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY;

    // ① Amplitude
    const pendingA = list.filter((x) => x.e && !x.a);
    for (let i = 0; key && i < pendingA.length; i += 50) {
      const chunk = pendingA.slice(i, i + 50);
      try {
        const res = await fetch(amplitudeEndpoint(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ api_key: key, events: chunk.map((x) => toAmplitude(x.e!)) }),
          keepalive: true,
        });
        if (res.ok) chunk.forEach((x) => (x.a = 1));
      } catch {
        // 다음 기회에 다시 보냅니다.
      }
    }

    // ② 비공개 저장소: 이벤트
    const pendingC = list.filter((x) => x.e && !x.c);
    for (let i = 0; i < pendingC.length; i += 25) {
      const chunk = pendingC.slice(i, i + 25);
      try {
        const res = await fetch("/api/collect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent: true, events: chunk.map((x) => x.e) }),
          keepalive: true,
        });
        if (res.ok) chunk.forEach((x) => (x.c = 1));
      } catch {
        // 다음 기회에 다시 보냅니다.
      }
    }

    // ③ 비공개 저장소: 이미지
    for (const x of list.filter((x) => x.img && !x.c)) {
      try {
        const res = await fetch("/api/collect/image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent: true, anonId: getOrCreateDeviceId(), ...x.img }),
        });
        if (res.ok) x.c = 1;
      } catch {
        // 다음 기회에 다시 보냅니다.
      }
    }

    // 지금 시점의 대기열에서 완료된 것만 지웁니다(그 사이 새로 쌓인 이벤트는 유지).
    const done = new Map(list.map((x) => [x.id, x]));
    const latest = loadOutbox().filter((x) => {
      const d = done.get(x.id);
      return !(d && d.a && d.c);
    });
    // 전송 중 상태 갱신 반영
    for (const x of latest) {
      const d = done.get(x.id);
      if (d) {
        x.a = d.a;
        x.c = d.c;
      }
    }
    saveOutbox(latest);
  } finally {
    flushing = false;
    if (again) {
      again = false;
      scheduleFlush();
    }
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

/** 아직 전송되지 않고 남아 있는 건수 (검증용) */
export function pendingOutboxCount(): number {
  if (typeof window === "undefined") return 0;
  return loadOutbox().length;
}
