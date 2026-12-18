import { NextResponse } from "next/server";
import { adminKeyOk, listAll, readText, safeSegment } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

const FUNNEL = [
  "app_opened",
  "onboarding_completed",
  "product_registered",
  "weighing_started",
  "weighing_completed",
] as const;

/** 관리자 전용: 회차별 사용자·상품·저울질·결정 기록과 퍼널 요약 */
export async function GET(request: Request) {
  if (!adminKeyOk(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
  }

  const all = await listAll("data/");
  // 지금 진행 중인 회차(NEXT_PUBLIC_TEST_ROUND)가 기본이며, 데이터가 없어도 목록에 보입니다.
  const current = safeSegment(process.env.NEXT_PUBLIC_TEST_ROUND ?? "");
  const rounds = [
    ...new Set([...all.map((p) => p.split("/")[1]).filter(Boolean), ...(current ? [current] : [])]),
  ].sort();
  const roundParam = new URL(request.url).searchParams.get("round");
  const round = safeSegment(roundParam) ?? current ?? rounds[rounds.length - 1] ?? null;
  if (!round) return NextResponse.json({ rounds, round: null, users: [], funnel: [] });

  const eventPaths = all.filter((p) => p.startsWith(`data/${round}/events/`));
  const imagePaths = new Set(all.filter((p) => p.startsWith(`data/${round}/images/`)));

  const byId = new Map<string, Ev>();
  for (let i = 0; i < eventPaths.length; i += 10) {
    const texts = await Promise.all(eventPaths.slice(i, i + 10).map(readText));
    for (const t of texts) {
      if (!t) continue;
      try {
        for (const e of JSON.parse(t) as Ev[]) byId.set(e.event_id, e); // event_id로 중복 제거
      } catch {
        // 깨진 파일은 건너뜁니다.
      }
    }
  }
  const events = [...byId.values()].sort((a, b) => a.time - b.time);

  const users = new Map<string, ReturnType<typeof newUser>>();
  function newUser(anon: string) {
    return {
      anon_id: anon,
      nickname: null as string | null,
      env: "",
      first_seen: "",
      last_seen: "",
      visit_count: 0,
      sessions: new Set<string>(),
      event_count: 0,
      units: [] as string[],
      reached: {} as Record<string, string>,
      products: new Map<string, Record<string, unknown>>(),
      timeline: [] as unknown[],
    };
  }

  for (const e of events) {
    const u = users.get(e.anon_id) ?? newUser(e.anon_id);
    users.set(e.anon_id, u);
    u.event_count += 1;
    u.env = e.env;
    if (e.nickname) u.nickname = e.nickname;
    u.first_seen ||= e.ts;
    u.last_seen = e.ts;
    u.sessions.add(e.session_id);
    u.visit_count = Math.max(u.visit_count, Number(e.props.visit_count ?? 0));
    if (!u.reached[e.name]) u.reached[e.name] = e.ts;
    if (e.name === "units_selected") u.units = (e.props.unit_ids as string[]) ?? [];

    const pid = typeof e.props.product_id === "string" ? e.props.product_id : null;
    if (pid) {
      const p = u.products.get(pid) ?? { product_id: pid, rounds: [] as unknown[], edits: [] as unknown[] };
      u.products.set(pid, p);
      const rounds = p.rounds as unknown[];
      switch (e.name) {
        case "product_registered":
          Object.assign(p, {
            name: e.props.product_name,
            price: e.props.price,
            registered_at: e.ts,
            has_image: e.props.has_image,
            registration_seq: e.props.registration_seq,
            time_on_register_ms: e.props.time_on_register_ms,
            is_repeat_product: e.props.is_repeat_product,
          });
          break;
        case "product_edited":
          (p.edits as unknown[]).push({ at: e.ts, fields: e.props.changed_fields, name: e.props.product_name, price: e.props.price });
          p.name = e.props.product_name;
          p.price = e.props.price;
          p.edit_count = e.props.edit_count;
          break;
        case "weighing_started":
          p.weighing_started_at = e.ts;
          break;
        case "scale_round_chosen":
          rounds.push({
            at: e.ts,
            attempt: e.props.attempt,
            round: e.props.round,
            against: e.props.alternative_title,
            winner: e.props.winner,
            response_ms: e.props.response_ms,
          });
          break;
        case "weighing_completed":
          Object.assign(p, {
            weighing_completed_at: e.ts,
            weighing_duration_ms: e.props.duration_ms,
            item_wins: e.props.item_wins,
          });
          break;
        case "decision_buy":
        case "decision_not_buy":
          Object.assign(p, {
            decision: e.name === "decision_buy" ? "buy" : "not_buy",
            decided_at: e.ts,
            time_to_decide_ms: e.props.time_to_decide_ms,
            weighing_attempts: e.props.weighing_attempts,
          });
          break;
      }
    }
    // 화면 이동·클릭 같은 잔 이벤트까지 포함한 전체 타임라인
    u.timeline.push({ t: e.ts, name: e.name, props: e.props });
  }

  const userList = [...users.values()].map((u) => ({
    ...u,
    sessions: u.sessions.size,
    products: [...u.products.values()].map((p) => ({
      ...p,
      image_path: imagePaths.has(`data/${round}/images/${u.anon_id}/${p.product_id}.jpg`)
        ? `data/${round}/images/${u.anon_id}/${p.product_id}.jpg`
        : null,
    })),
  }));

  const funnel: { step: string; users: number }[] = FUNNEL.map((step) => ({
    step,
    users: userList.filter((u) => u.reached[step]).length,
  }));
  const decided = userList.filter((u) => u.reached.decision_buy || u.reached.decision_not_buy).length;
  funnel.push({ step: "decision (buy/not_buy)", users: decided });

  return NextResponse.json({
    rounds,
    round,
    total_events: events.length,
    funnel,
    users: userList,
  });
}
