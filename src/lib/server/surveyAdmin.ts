import { QUESTION_BY_ID, QUESTIONS, SURVEY_VERSION } from "@/lib/survey/schema";
import { liveEnvFor } from "@/lib/server/surveyEnv";
import { listPaths, readJsonFile, surveyDir } from "@/lib/server/surveyStore";
import { loadV1Users, type V1User } from "@/lib/server/v1data";

/** 관리자용: 후속 설문 응답을 기존 테스트 기록과 합치고, 요약·발언·CSV를 만듭니다. (읽기 전용) */

export interface Choice {
  codes: string[];
  labels: string[];
  scores: (number | null)[];
}
export interface SurveyRecord {
  response_id: string;
  submission_id: string;
  survey_version: string;
  test_round: string;
  env: string;
  anon_id: string;
  nickname: string | null;
  path: "product" | "dropout";
  started_at: string;
  submitted_at: string;
  duration_sec: number;
  v1_progress: { furthest_step: string; last_screen: string | null; reached: Record<string, string>; product_count: number };
  product: null | {
    product_id: string;
    name: string;
    price: number | null;
    weighing_result: { item_wins: number | null; total_rounds: number; attempts: number | null };
    v1_decision: "buy" | "not_buy" | null;
    choices: Record<string, Choice>;
    texts: Record<string, string>;
  };
  choices: Record<string, Choice>;
  texts: Record<string, string>;
  /** V2 콘셉트 테스트 답변 (followup-1.1 이후 응답에만 있어요) */
  v2?: { choices: Record<string, Choice>; texts: Record<string, string> };
}
interface Started {
  anon_id: string;
  matched_at: string;
}
interface Conflict {
  nickname: string;
  candidates: number;
  first_at: string;
  last_at: string;
  attempts: number;
}

export async function loadSurvey(round: string, envParam: string | null) {
  const root = `data/${round}/survey/`;
  const all = await listPaths(root);
  const envs = [...new Set(all.map((p) => p.slice(root.length).split("/")[0]).filter(Boolean))].sort();
  const live = liveEnvFor(round);
  const env = envParam === "all" ? "all" : envParam && envs.includes(envParam) ? envParam : live;
  const inEnv = (p: string) => env === "all" || p.startsWith(`${surveyDir(round, env)}/`);

  const read = async <T,>(kind: string) => {
    const paths = all.filter((p) => inEnv(p) && p.includes(`/${kind}/`));
    const out: T[] = [];
    for (let i = 0; i < paths.length; i += 10) {
      const part = await Promise.all(paths.slice(i, i + 10).map((p) => readJsonFile<T>(p)));
      out.push(...(part.filter(Boolean) as T[]));
    }
    return out;
  };
  const [responses, started, conflicts] = await Promise.all([
    read<SurveyRecord>("responses"),
    read<Started>("started"),
    read<Conflict>("conflicts"),
  ]);
  const users = await loadV1Users(round);
  return { round, envs: [...new Set([...envs, live])].sort(), env, live, responses, started, conflicts, users };
}

type Loaded = Awaited<ReturnType<typeof loadSurvey>>;

/* ───────────── 요약 ───────────── */

const dist = (qid: string, items: { codes: string[] }[]) => {
  const q = QUESTION_BY_ID[qid];
  const counts = new Map<string, number>();
  for (const it of items) for (const c of it.codes) counts.set(c, (counts.get(c) ?? 0) + 1);
  return (q.options ?? []).map((o) => ({ code: o.code, label: o.label, count: counts.get(o.code) ?? 0 }));
};
const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);

export function summarize(d: Loaded) {
  const { responses, started, users } = d;
  const productAns = responses.filter((r) => r.product);
  const pc = (r: SurveyRecord, q: string) => r.product?.choices[q];
  const uc = (r: SurveyRecord, q: string) => r.choices[q];

  const purchase = productAns.map((r) => pc(r, "purchase_status")).filter(Boolean) as Choice[];
  const decidedAns = productAns.filter((r) => pc(r, "purchase_status") && r.product?.v1_decision);
  const resolved = decidedAns.filter((r) => pc(r, "purchase_status")!.codes[0] !== "undecided");
  const matched = resolved.filter((r) => {
    const actual = pc(r, "purchase_status")!.codes[0];
    return (r.product!.v1_decision === "buy" && actual === "purchased") || (r.product!.v1_decision === "not_buy" && actual === "not_purchased");
  });
  const scores = (q: string) =>
    productAns.map((r) => pc(r, q)?.scores[0]).filter((x): x is number => typeof x === "number");
  const price = scores("price_realism");
  const help = scores("decision_help");
  const reuse = responses.map((r) => uc(r, "reuse_intent")?.scores[0]).filter((x): x is number => typeof x === "number");
  const pain = responses.map((r) => uc(r, "pain_points")).filter(Boolean) as Choice[];
  const dropouts = responses.map((r) => uc(r, "dropout_reasons")).filter(Boolean) as Choice[];
  const rate = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

  const v2r = responses.filter((r) => r.v2 && Object.keys(r.v2.choices).length > 0);
  const v2c = (r: SurveyRecord, q: string) => r.v2?.choices[q];
  const v2scores = (q: string) => v2r.map((r) => v2c(r, q)?.scores[0]).filter((x): x is number => typeof x === "number");
  const v2help = v2scores("v2_help_decision");
  const v2try = v2scores("v2_try_intent");
  const v2block = {
    note: "V2 콘셉트 검증 결과예요. V1 사용성 검증과 분모가 달라요. (V2 단계를 거친 응답만 집계, 사용자 단위)",
    respondents: v2r.length,
    of_all_respondents: responses.length,
    help_decision: {
      n: v2help.length, mean: mean(v2help),
      positive_count: v2help.filter((x) => x >= 4).length,
      positive_rate: rate(v2help.filter((x) => x >= 4).length, v2help.length),
      dist: dist("v2_help_decision", v2r.map((r) => v2c(r, "v2_help_decision")).filter(Boolean) as Choice[]),
    },
    try_intent: {
      n: v2try.length, mean: mean(v2try),
      positive_count: v2try.filter((x) => x >= 4).length,
      positive_rate: rate(v2try.filter((x) => x >= 4).length, v2try.length),
      dist: dist("v2_try_intent", v2r.map((r) => v2c(r, "v2_try_intent")).filter(Boolean) as Choice[]),
    },
    feedback_count: v2r.filter((r) => r.v2?.texts.v2_feedback).length,
  };

  return {
    v2_concept: v2block,
    unit_note: "사용자 단위 = 참여자 1명당 1건 / 상품 단위 = 설문에서 선택한 상품 1건당 1건 (현재 설문은 사용자당 1개 상품을 선택해 답변해요)",
    user_level: {
      participants: users.length,
      started: started.length,
      respondents: responses.length,
      response_rate: { value: rate(responses.length, users.length), numerator: responses.length, denominator: users.length },
      completion_rate: { value: rate(responses.length, started.length), numerator: responses.length, denominator: started.length },
      dropout_path_respondents: responses.filter((r) => r.path === "dropout").length,
      weighing_count: { n: responses.filter((r) => uc(r, "weighing_count")).length, dist: dist("weighing_count", responses.map((r) => uc(r, "weighing_count")).filter(Boolean) as Choice[]) },
      pain_points: { n: pain.length, dist: dist("pain_points", pain) },
      reuse_intent: { n: reuse.length, mean: mean(reuse), dist: dist("reuse_intent", responses.map((r) => uc(r, "reuse_intent")).filter(Boolean) as Choice[]) },
      dropout_reasons: { n: dropouts.length, dist: dist("dropout_reasons", dropouts) },
    },
    product_level: {
      answers: productAns.length,
      purchase_status: { n: purchase.length, dist: dist("purchase_status", purchase) },
      decision_vs_actual: {
        matched: matched.length,
        resolved: resolved.length,
        rate: rate(matched.length, resolved.length),
        undecided_excluded: decidedAns.length - resolved.length,
        note: "아직 고민 중인 답변은 일치율 계산에서 제외했어요.",
      },
      intent_change: { n: productAns.filter((r) => pc(r, "intent_change")).length, dist: dist("intent_change", productAns.map((r) => pc(r, "intent_change")).filter(Boolean) as Choice[]) },
      price_realism: { n: price.length, mean: mean(price) },
      decision_help: {
        n: help.length,
        mean: mean(help),
        helpful_count: help.filter((x) => x >= 4).length,
        helpful_rate: rate(help.filter((x) => x >= 4).length, help.length),
        note: "도움이 되었다 = 4점 또는 5점으로 답변한 비율",
      },
    },
  };
}

/* ───────────── 발언 모아보기 ───────────── */

export const QUOTE_CATEGORIES = [
  { id: "purchase_reason", label: "구매 결정 이유" },
  { id: "weighing_thoughts", label: "저울질 당시 생각" },
  { id: "pain_points", label: "서비스 불편 사항" },
  { id: "extra_needs", label: "추가로 필요했던 도움" },
  { id: "free_opinion", label: "자유 의견" },
  { id: "dropout", label: "중간 이탈 이유" },
  { id: "v2_feedback", label: "V2 콘셉트 의견" },
] as const;

export function quotes(d: Loaded) {
  const byAnon = new Map(d.users.map((u) => [u.anon_id, u]));
  const out: Record<string, unknown>[] = [];
  for (const r of d.responses) {
    const u = byAnon.get(r.anon_id);
    const actual = r.product?.choices.purchase_status?.labels[0] ?? null;
    const context = {
      nickname: r.nickname,
      submitted_at: r.submitted_at,
      path: r.path,
      product: r.product
        ? { name: r.product.name, price: r.product.price, v1_decision: r.product.v1_decision, actual_purchase: actual, weighing_item_wins: r.product.weighing_result.item_wins }
        : null,
      behavior: {
        furthest_step: r.v1_progress.furthest_step,
        last_screen: r.v1_progress.last_screen,
        visit_count: u?.visit_count ?? null,
        event_count: u?.event_count ?? null,
        product_count: r.v1_progress.product_count,
      },
    };
    const push = (category: string, field: string, text: string | undefined) => {
      if (text && text.trim()) out.push({ id: `${r.response_id}:${field}`, category, field, text, ...context });
    };
    push("purchase_reason", "purchase_reason", r.product?.texts.purchase_reason);
    push("weighing_thoughts", "weighing_thoughts", r.product?.texts.weighing_thoughts);
    push("pain_points", "pain_points__other", r.texts.pain_points__other);
    push("extra_needs", "extra_needs", r.texts.extra_needs);
    push("free_opinion", "free_opinion", r.texts.free_opinion);
    push("v2_feedback", "v2_feedback", r.v2?.texts.v2_feedback);
    push("dropout", "dropout_reasons__other", r.texts.dropout_reasons__other);
    push("dropout", "dropout_story", r.texts.dropout_story);
  }
  return out;
}

/* ───────────── 사용자별 상세 ───────────── */

export function userDetails(d: Loaded) {
  const resp = new Map(d.responses.map((r) => [r.anon_id, r]));
  const start = new Map(d.started.map((s) => [s.anon_id, s]));
  const conflictNicks = new Set(d.conflicts.map((c) => c.nickname));
  return d.users.map((u: V1User) => {
    const r = resp.get(u.anon_id) ?? null;
    return {
      ...u,
      completed_weighing: u.products.some((p) => p.weighing_completed_at),
      decided: u.products.some((p) => p.decision),
      survey_status: r ? "submitted" : start.has(u.anon_id) ? "started" : "not_started",
      survey_started_at: start.get(u.anon_id)?.matched_at ?? null,
      survey: r,
      nickname_conflict: Boolean(u.nickname && conflictNicks.has(u.nickname.normalize("NFC").trim())),
    };
  });
}

/* ───────────── CSV ───────────── */

export type CsvType = "users" | "products" | "choices" | "texts" | "behavior" | "anonymized_quotes";

/** 엑셀에서 열 때 =, +, -, @ 로 시작하는 글이 수식으로 실행되지 않도록 앞에 ' 를 붙입니다. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = Array.isArray(v) ? v.join("|") : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (typeof v === "string" && /^[\s]*[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(header: string[], rows: unknown[][]): string {
  // UTF-8 BOM: 엑셀에서 한글이 깨지지 않게 합니다.
  return "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const first = (c?: Choice) => c?.codes[0] ?? "";
const score = (c?: Choice) => c?.scores[0] ?? "";

export function buildCsv(type: CsvType, d: Loaded): string {
  const resp = new Map(d.responses.map((r) => [r.anon_id, r]));

  if (type === "users") {
    const header = [
      "round", "env", "nickname", "anon_id", "survey_status", "survey_version", "path", "started_at", "submitted_at", "duration_sec",
      "v1_furthest_step", "v1_last_screen", "v1_product_count",
      "pain_points_codes", "pain_points_other", "weighing_count_code", "extra_needs", "reuse_intent_code", "reuse_intent_score", "free_opinion",
      "dropout_reasons_codes", "dropout_reasons_other", "dropout_story",
      "v2_help_decision_code", "v2_help_decision_score", "v2_try_intent_code", "v2_try_intent_score", "v2_feedback",
    ];
    const rows = d.users.map((u) => {
      const r = resp.get(u.anon_id);
      return [
        d.round, r?.env ?? u.env, u.nickname, u.anon_id,
        r ? "submitted" : d.started.some((s) => s.anon_id === u.anon_id) ? "started" : "not_started",
        r?.survey_version, r?.path, r?.started_at, r?.submitted_at, r?.duration_sec,
        u.furthest_step, u.last_screen, u.products.length,
        r?.choices.pain_points?.codes, r?.texts.pain_points__other, first(r?.choices.weighing_count), r?.texts.extra_needs,
        first(r?.choices.reuse_intent), score(r?.choices.reuse_intent), r?.texts.free_opinion,
        r?.choices.dropout_reasons?.codes, r?.texts.dropout_reasons__other, r?.texts.dropout_story,
        first(r?.v2?.choices.v2_help_decision), score(r?.v2?.choices.v2_help_decision), first(r?.v2?.choices.v2_try_intent), score(r?.v2?.choices.v2_try_intent), r?.v2?.texts.v2_feedback,
      ];
    });
    return toCsv(header, rows);
  }

  if (type === "products") {
    const header = [
      "round", "env", "nickname", "anon_id", "product_id", "product_name", "price", "weighing_item_wins", "weighing_total_rounds", "v1_decision",
      "actual_purchase_code", "decision_matches_actual", "purchase_reason", "intent_change_code", "intent_change_score",
      "price_realism_score", "decision_help_score", "weighing_thoughts", "submitted_at",
    ];
    const rows = d.responses.filter((r) => r.product).map((r) => {
      const p = r.product!;
      const actual = first(p.choices.purchase_status);
      const match =
        !actual || actual === "undecided" || !p.v1_decision
          ? ""
          : (p.v1_decision === "buy") === (actual === "purchased");
      return [
        d.round, r.env, r.nickname, r.anon_id, p.product_id, p.name, p.price, p.weighing_result.item_wins, p.weighing_result.total_rounds, p.v1_decision,
        actual, match, p.texts.purchase_reason, first(p.choices.intent_change), score(p.choices.intent_change),
        score(p.choices.price_realism), score(p.choices.decision_help), p.texts.weighing_thoughts, r.submitted_at,
      ];
    });
    return toCsv(header, rows);
  }

  if (type === "choices") {
    const header = ["round", "env", "nickname", "anon_id", "product_id", "level", "question_id", "question", "codes", "labels", "scores"];
    const rows: unknown[][] = [];
    for (const r of d.responses) {
      const push = (level: string, pid: string | null, ch: Record<string, Choice>) => {
        for (const q of QUESTIONS) {
          const c = ch[q.id];
          if (c) rows.push([d.round, r.env, r.nickname, r.anon_id, pid, level, q.id, q.label, c.codes, c.labels, c.scores]);
        }
      };
      push("user", null, r.choices);
      if (r.product) push("product", r.product.product_id, r.product.choices);
      if (r.v2) push("v2", null, r.v2.choices);
    }
    return toCsv(header, rows);
  }

  if (type === "texts") {
    const header = ["round", "env", "nickname", "anon_id", "product_id", "product_name", "level", "field", "text"];
    const rows: unknown[][] = [];
    for (const r of d.responses) {
      for (const [k, t] of Object.entries(r.texts)) rows.push([d.round, r.env, r.nickname, r.anon_id, null, null, "user", k, t]);
      if (r.v2) for (const [k, t] of Object.entries(r.v2.texts)) rows.push([d.round, r.env, r.nickname, r.anon_id, null, null, "v2", k, t]);
      if (r.product) for (const [k, t] of Object.entries(r.product.texts)) rows.push([d.round, r.env, r.nickname, r.anon_id, r.product.product_id, r.product.name, "product", k, t]);
    }
    return toCsv(header, rows);
  }

  if (type === "anonymized_quotes") {
    // 파기 이후 포트폴리오에 쓸 수 있는 형태: 닉네임·사용자 ID·상품 ID·상품명을 빼고 발언과 큰 맥락만 남깁니다.
    const header = ["category", "text", "v1_decision", "actual_purchase_code", "price_band", "furthest_step"];
    const band = (n: number | null | undefined) => (n == null ? "" : n < 10000 ? "1만원 미만" : n < 50000 ? "1만~5만원" : n < 200000 ? "5만~20만원" : "20만원 이상");
    const rows = quotes(d).map((q) => {
      const pr = q.product as { price: number | null; v1_decision: string | null; actual_purchase: string | null } | null;
      return [q.category, q.text, pr?.v1_decision ?? "", pr?.actual_purchase ?? "", band(pr?.price), (q.behavior as { furthest_step: string }).furthest_step];
    });
    return toCsv(header, rows);
  }

  // behavior: 설문 응답과 무관하게 모든 테스트 참여자의 상품별 주요 행동
  const header = [
    "round", "nickname", "anon_id", "env", "visit_count", "sessions", "event_count", "first_seen", "last_seen", "furthest_step", "last_screen",
    "survey_submitted", "product_id", "product_name", "price", "registered_at", "weighing_completed_at", "weighing_item_wins", "round_choices",
    "v1_decision", "decided_at", "time_to_decide_ms", "weighing_attempts",
  ];
  const rows: unknown[][] = [];
  for (const u of d.users) {
    const common = [d.round, u.nickname, u.anon_id, u.env, u.visit_count, u.sessions, u.event_count, u.first_seen, u.last_seen, u.furthest_step, u.last_screen, resp.has(u.anon_id)];
    if (u.products.length === 0) rows.push([...common, ...Array(11).fill(null)]);
    for (const p of u.products) {
      rows.push([
        ...common, p.product_id, p.name, p.price, p.registered_at, p.weighing_completed_at, p.item_wins,
        p.rounds.map((x) => `${x.attempt}-${x.round}:${x.winner}`), p.decision, p.decided_at, p.time_to_decide_ms, p.weighing_attempts,
      ]);
    }
  }
  return toCsv(header, rows);
}
export { SURVEY_VERSION };
