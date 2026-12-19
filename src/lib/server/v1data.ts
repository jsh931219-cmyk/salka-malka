import { listPaths, readFileText } from "@/lib/server/surveyStore";

/**
 * 기존 V1 이벤트 기록(비공개 저장소)을 사용자별로 정리합니다. (읽기 전용)
 * 기존 /api/admin/data 와 같은 규칙으로 집계하며, 후속 설문의 사용자 확인·관리자 연결에 씁니다.
 */

interface Ev {
  event_id: string;
  name: string;
  ts: string;
  time: number;
  anon_id: string;
  nickname: string | null;
  test_round: string;
  env: string;
  session_id: string;
  props: Record<string, unknown>;
}

export interface V1Round {
  rounds: { at: string; attempt: number; round: number; against: string; winner: string; response_ms: number }[];
}

export interface V1Product {
  product_id: string;
  name?: string;
  price?: number;
  registered_at?: string;
  weighing_started_at?: string;
  weighing_completed_at?: string;
  item_wins?: number;
  weighing_attempts?: number;
  decision?: "buy" | "not_buy";
  decided_at?: string;
  time_to_decide_ms?: number;
  rounds: V1Round["rounds"];
  image_path: string | null;
}

export interface V1User {
  anon_id: string;
  nickname: string | null;
  env: string;
  first_seen: string;
  last_seen: string;
  visit_count: number;
  sessions: number;
  event_count: number;
  units: string[];
  reached: Record<string, string>;
  products: V1Product[];
  timeline: { t: string; name: string; props: Record<string, unknown> }[];
  /** 마지막으로 본 화면(이탈 지점) */
  last_screen: string | null;
  /** 퍼널에서 가장 멀리 간 단계 */
  furthest_step: string;
}

const FUNNEL_ORDER = [
  "app_opened",
  "onboarding_completed",
  "product_registered",
  "weighing_started",
  "weighing_completed",
  "decision",
];

export async function loadV1Users(round: string): Promise<V1User[]> {
  const eventPaths = await listPaths(`data/${round}/events/`);
  const imagePaths = new Set(await listPaths(`data/${round}/images/`));

  const byId = new Map<string, Ev>();
  for (let i = 0; i < eventPaths.length; i += 10) {
    const texts = await Promise.all(eventPaths.slice(i, i + 10).map(readFileText));
    for (const t of texts) {
      if (!t) continue;
      try {
        for (const e of JSON.parse(t) as Ev[]) byId.set(e.event_id, e);
      } catch {
        // 깨진 파일은 건너뜁니다.
      }
    }
  }
  const events = [...byId.values()].sort((a, b) => a.time - b.time);

  type Draft = Omit<V1User, "sessions" | "products" | "last_screen" | "furthest_step"> & {
    sessions: Set<string>;
    products: Map<string, V1Product>;
    last_screen: string | null;
  };
  const users = new Map<string, Draft>();

  for (const e of events) {
    let u = users.get(e.anon_id);
    if (!u) {
      u = {
        anon_id: e.anon_id,
        nickname: null,
        env: "",
        first_seen: "",
        last_seen: "",
        visit_count: 0,
        sessions: new Set(),
        event_count: 0,
        units: [],
        reached: {},
        products: new Map(),
        timeline: [],
        last_screen: null,
      };
      users.set(e.anon_id, u);
    }
    u.event_count += 1;
    u.env = e.env;
    if (e.nickname) u.nickname = e.nickname;
    u.first_seen ||= e.ts;
    u.last_seen = e.ts;
    u.sessions.add(e.session_id);
    u.visit_count = Math.max(u.visit_count, Number(e.props.visit_count ?? 0));
    if (!u.reached[e.name]) u.reached[e.name] = e.ts;
    if (e.name === "units_selected") u.units = (e.props.unit_ids as string[]) ?? [];
    if (e.name === "screen_viewed" && typeof e.props.step === "string") u.last_screen = e.props.step;

    const pid = typeof e.props.product_id === "string" ? e.props.product_id : null;
    if (pid) {
      let p = u.products.get(pid);
      if (!p) {
        p = { product_id: pid, rounds: [], image_path: null };
        u.products.set(pid, p);
      }
      switch (e.name) {
        case "product_registered":
          p.name = e.props.product_name as string;
          p.price = e.props.price as number;
          p.registered_at = e.ts;
          break;
        case "product_edited":
          p.name = e.props.product_name as string;
          p.price = e.props.price as number;
          break;
        case "weighing_started":
          p.weighing_started_at = e.ts;
          break;
        case "scale_round_chosen":
          p.rounds.push({
            at: e.ts,
            attempt: e.props.attempt as number,
            round: e.props.round as number,
            against: e.props.alternative_title as string,
            winner: e.props.winner as string,
            response_ms: e.props.response_ms as number,
          });
          break;
        case "weighing_completed":
          p.weighing_completed_at = e.ts;
          p.item_wins = e.props.item_wins as number;
          break;
        case "decision_buy":
        case "decision_not_buy":
          p.decision = e.name === "decision_buy" ? "buy" : "not_buy";
          p.decided_at = e.ts;
          p.time_to_decide_ms = e.props.time_to_decide_ms as number;
          p.weighing_attempts = e.props.weighing_attempts as number;
          break;
      }
    }
    u.timeline.push({ t: e.ts, name: e.name, props: e.props });
  }

  return [...users.values()].map((u) => {
    const hasDecision = Boolean(u.reached.decision_buy || u.reached.decision_not_buy);
    const reached = (s: string) => (s === "decision" ? hasDecision : Boolean(u.reached[s]));
    const furthest = [...FUNNEL_ORDER].reverse().find(reached) ?? "app_opened";
    return {
      ...u,
      sessions: u.sessions.size,
      products: [...u.products.values()]
        .filter((p) => p.name !== undefined)
        .map((p) => {
          const img = `data/${round}/images/${u.anon_id}/${p.product_id}.jpg`;
          return { ...p, image_path: imagePaths.has(img) ? img : null };
        }),
      furthest_step: furthest,
    };
  });
}

/** 비교할 때 쓰는 닉네임 형태: 앞뒤 공백 제거 + 유니코드 정규화 */
export function normNick(value: string): string {
  return value.normalize("NFC").trim();
}
