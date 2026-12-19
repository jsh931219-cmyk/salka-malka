"use client";

/* eslint-disable @next/next/no-img-element -- 관리자 전용 화면의 이미지 미리보기예요. */
import { useCallback, useEffect, useState } from "react";

/** 관리자: 후속 설문 결과 (요약 · 사용자별 상세 · 발언 모아보기 · CSV). 기존 테스트 데이터 탭은 그대로 두었어요. */

interface DistItem { code: string; label: string; count: number }
interface Rate { value: number | null; numerator: number; denominator: number }
interface V2Q { n: number; mean: number | null; positive_count: number; positive_rate: number | null; dist: DistItem[] }
interface Summary {
  v2_concept?: { note: string; respondents: number; of_all_respondents: number; help_decision: V2Q; try_intent: V2Q; feedback_count: number };
  unit_note: string;
  user_level: {
    participants: number; started: number; respondents: number; response_rate: Rate; completion_rate: Rate; dropout_path_respondents: number;
    weighing_count: { n: number; dist: DistItem[] };
    pain_points: { n: number; dist: DistItem[] };
    reuse_intent: { n: number; mean: number | null; dist: DistItem[] };
    dropout_reasons: { n: number; dist: DistItem[] };
  };
  product_level: {
    answers: number;
    purchase_status: { n: number; dist: DistItem[] };
    decision_vs_actual: { matched: number; resolved: number; rate: number | null; undecided_excluded: number; note: string };
    intent_change: { n: number; dist: DistItem[] };
    price_realism: { n: number; mean: number | null };
    decision_help: { n: number; mean: number | null; helpful_count: number; helpful_rate: number | null; note: string };
  };
}
interface Choice { codes: string[]; labels: string[]; scores: (number | null)[] }
interface Survey {
  path: string; started_at: string; submitted_at: string; duration_sec: number; survey_version: string;
  product: null | { name: string; price: number | null; v1_decision: string | null; weighing_result: { item_wins: number | null; total_rounds: number }; choices: Record<string, Choice>; texts: Record<string, string> };
  choices: Record<string, Choice>; texts: Record<string, string>;
  v2?: { choices: Record<string, Choice>; texts: Record<string, string> };
}
interface Product {
  product_id: string; name?: string; price?: number; image_path: string | null; weighing_completed_at?: string; item_wins?: number;
  decision?: "buy" | "not_buy"; decided_at?: string; rounds: { attempt: number; round: number; against: string; winner: string }[];
}
interface UserRow {
  anon_id: string; nickname: string | null; env: string; visit_count: number; sessions: number; event_count: number;
  first_seen: string; last_seen: string; furthest_step: string; last_screen: string | null;
  products: Product[]; completed_weighing: boolean; decided: boolean;
  survey_status: "submitted" | "started" | "not_started"; survey_started_at: string | null; survey: Survey | null; nickname_conflict: boolean;
  timeline: { t: string; name: string; props: Record<string, unknown> }[];
}
interface Quote {
  id: string; category: string; text: string; nickname: string | null; submitted_at: string; path: string;
  product: null | { name: string; price: number | null; v1_decision: string | null; actual_purchase: string | null; weighing_item_wins: number | null };
  behavior: { furthest_step: string; last_screen: string | null; visit_count: number | null; event_count: number | null; product_count: number };
}
interface Data {
  round: string | null; env: string; envs: string[]; live_env: string; summary: Summary; users: UserRow[];
  quote_categories: { id: string; label: string }[]; quotes: Quote[];
  conflicts: { nickname: string; candidates: number; attempts: number; last_at: string }[];
  error?: string;
}

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("ko-KR") : "-");
const won = (n?: number | null) => (n == null ? "-" : `${n.toLocaleString("ko-KR")}원`);
const DEC = { buy: "사야겠어", not_buy: "안 살래" } as const;
const STATUS = { submitted: "응답 완료", started: "시작만 함", not_started: "미응답" } as const;
const STEP = {
  app_opened: "접속만 함", onboarding_completed: "온보딩 완료", product_registered: "상품 등록까지", weighing_started: "저울질 시작까지",
  weighing_completed: "저울질 완료까지", decision: "구매 결정까지",
} as Record<string, string>;
const CSVS = [
  ["users", "사용자별 설문 결과"], ["products", "상품별 구매 결과"], ["choices", "객관식 응답"], ["texts", "주관식 응답"], ["behavior", "주요 행동 데이터"], ["anonymized_quotes", "익명화 발언 (파기 후 활용용)"],
] as const;

function PrivateImage({ path, adminKey }: { path: string; adminKey: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let made = "";
    void fetch(`/api/admin/image?path=${encodeURIComponent(path)}`, { headers: { "x-admin-key": adminKey } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b) { made = URL.createObjectURL(b); setUrl(made); } });
    return () => { if (made) URL.revokeObjectURL(made); };
  }, [path, adminKey]);
  return url ? <img src={url} alt="상품 이미지" className="size-20 rounded-2xl border border-[#e3e3e3] object-cover" /> : <span className="flex size-20 items-center justify-center rounded-2xl bg-[#f6f6f6] text-xs text-[#999]">이미지</span>;
}

function Bars({ items, n }: { items: DistItem[]; n: number }) {
  return (
    <ul className="mt-1 flex flex-col gap-1.5">
      {items.map((i) => (
        <li key={i.code} className="text-xs">
          <div className="flex justify-between gap-2">
            <span>{i.label}</span>
            <span className="shrink-0">{i.count}{n ? ` (${Math.round((i.count / n) * 100)}%)` : ""}</span>
          </div>
          <div className="mt-0.5 h-2 rounded bg-[#f0f0f0]">
            <div className="h-2 rounded bg-[#121212]" style={{ width: `${n ? (i.count / n) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const Stat = ({ title, value, sub }: { title: string; value: string; sub?: string }) => (
  <div className="rounded-xl bg-[#f7f7f7] p-3">
    <p className="text-xs text-[#6e6e6e]">{title}</p>
    <p className="mt-0.5 text-lg font-semibold">{value}</p>
    {sub && <p className="text-[11px] text-[#999]">{sub}</p>}
  </div>
);
const pct = (r: Rate) => (r.value == null ? "-" : `${r.value}%`);

export function SurveyAdmin({ adminKey, round }: { adminKey: string; round: string | null }) {
  const [env, setEnv] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [cat, setCat] = useState("all");
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    setError("");
    const q = new URLSearchParams();
    if (round) q.set("round", round);
    if (env) q.set("env", env);
    const res = await fetch(`/api/admin/survey?${q}`, { headers: { "x-admin-key": adminKey }, cache: "no-store" });
    const json = (await res.json()) as Data;
    if (!res.ok) return setError(json.error ?? "불러오지 못했어요.");
    setData(json);
  }, [adminKey, round, env]);
  useEffect(() => { void load(); }, [load]);

  async function download(type: string) {
    const q = new URLSearchParams({ type });
    if (round) q.set("round", round);
    if (data) q.set("env", data.env);
    const res = await fetch(`/api/admin/survey/export?${q}`, { headers: { "x-admin-key": adminKey } });
    if (!res.ok) return setError("CSV를 내려받지 못했어요.");
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `survey_${type}_${round ?? "round"}_${data?.env ?? ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copy(q: Quote) {
    try {
      await navigator.clipboard.writeText(q.text);
      setCopied(q.id);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      setError("복사하지 못했어요. 글을 직접 선택해 복사해 주세요.");
    }
  }

  if (error) return <p className="mt-4">{error}</p>;
  if (!data) return <p className="mt-4 text-[#6e6e6e]">불러오는 중…</p>;
  const u = data.summary.user_level;
  const p = data.summary.product_level;
  const quotes = data.quotes.filter((x) => cat === "all" || x.category === cat);

  return (
    <div className="mt-4 flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <span>응답 환경</span>
        <select className="rounded border px-2 py-1" value={data.env} onChange={(e) => setEnv(e.target.value)}>
          {data.envs.map((e) => <option key={e} value={e}>{e}{e === data.live_env ? " (기본)" : ""}</option>)}
          <option value="all">all (전부)</option>
        </select>
        <span className="text-xs text-[#999]">dev = 로컬·Preview에서 받은 시험 응답 / Production에서는 기본으로 실제 참여자 응답(user_test)만 보여요</span>
      </div>

      <section>
        <h2 className="font-semibold">V1 사용성 검증 결과 요약</h2>
        <p className="mt-1 text-xs text-[#6e6e6e]">{data.summary.unit_note}</p>
        <h3 className="mt-3 text-xs font-semibold text-[#6e6e6e]">사용자 단위</h3>
        <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat title="전체 테스트 참여자" value={`${u.participants}명`} sub="이벤트가 기록된 사용자 수" />
          <Stat title="설문 응답자" value={`${u.respondents}명`} sub={`응답률 ${pct(u.response_rate)} (${u.response_rate.numerator}/${u.response_rate.denominator})`} />
          <Stat title="설문 완료율" value={pct(u.completion_rate)} sub={`제출 ${u.completion_rate.numerator} / 시작(닉네임 확인) ${u.completion_rate.denominator}`} />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-5">
          <div><p className="text-xs font-semibold">저울질 3회 적절성 (n={u.weighing_count.n})</p><Bars items={u.weighing_count.dist} n={u.weighing_count.n} /></div>
          <div><p className="text-xs font-semibold">재사용 의향 (n={u.reuse_intent.n}, 평균 {u.reuse_intent.mean ?? "-"}점)</p><Bars items={u.reuse_intent.dist} n={u.reuse_intent.n} /></div>
          <div><p className="text-xs font-semibold">불편 사항 (복수, 응답자 n={u.pain_points.n})</p><Bars items={u.pain_points.dist} n={u.pain_points.n} /></div>
          <div><p className="text-xs font-semibold">중간 이탈 이유 (복수, 이탈 경로 응답자 n={u.dropout_reasons.n})</p><Bars items={u.dropout_reasons.dist} n={u.dropout_reasons.n} /></div>
        </div>
        <h3 className="mt-5 text-xs font-semibold text-[#6e6e6e]">상품 단위 (답변한 상품 {p.answers}건)</h3>
        <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat title="결정-실제 구매 일치율" value={p.decision_vs_actual.rate == null ? "-" : `${p.decision_vs_actual.rate}%`} sub={`${p.decision_vs_actual.matched}/${p.decision_vs_actual.resolved} · 고민 중 ${p.decision_vs_actual.undecided_excluded}건 제외`} />
          <Stat title="평균 가격 체감" value={p.price_realism.mean == null ? "-" : `${p.price_realism.mean}점`} sub={`n=${p.price_realism.n} / 5점`} />
          <Stat title="평균 의사결정 도움" value={p.decision_help.mean == null ? "-" : `${p.decision_help.mean}점`} sub={`n=${p.decision_help.n} / 5점`} />
          <Stat title="도움이 되었다(4~5점)" value={p.decision_help.helpful_rate == null ? "-" : `${p.decision_help.helpful_rate}%`} sub={`${p.decision_help.helpful_count}/${p.decision_help.n}`} />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-5">
          <div><p className="text-xs font-semibold">실제 구매 여부 (n={p.purchase_status.n})</p><Bars items={p.purchase_status.dist} n={p.purchase_status.n} /></div>
          <div><p className="text-xs font-semibold">구매 의향 변화 (n={p.intent_change.n})</p><Bars items={p.intent_change.dist} n={p.intent_change.n} /></div>
        </div>
      </section>

      {data.summary.v2_concept && (
        <section>
          <h2 className="font-semibold">V2 콘셉트 검증 결과 요약</h2>
          <p className="mt-1 text-xs text-[#6e6e6e]">{data.summary.v2_concept.note}</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat title="V2 응답자" value={`${data.summary.v2_concept.respondents}명`} sub={`전체 설문 응답자 ${data.summary.v2_concept.of_all_respondents}명 중`} />
            <Stat title="평균: 신중한 결정에 도움" value={data.summary.v2_concept.help_decision.mean == null ? "-" : `${data.summary.v2_concept.help_decision.mean}점`} sub={`n=${data.summary.v2_concept.help_decision.n} / 4~5점 ${data.summary.v2_concept.help_decision.positive_rate ?? "-"}% (${data.summary.v2_concept.help_decision.positive_count}/${data.summary.v2_concept.help_decision.n})`} />
            <Stat title="평균: 이용 의향" value={data.summary.v2_concept.try_intent.mean == null ? "-" : `${data.summary.v2_concept.try_intent.mean}점`} sub={`n=${data.summary.v2_concept.try_intent.n} / 4~5점 ${data.summary.v2_concept.try_intent.positive_rate ?? "-"}% (${data.summary.v2_concept.try_intent.positive_count}/${data.summary.v2_concept.try_intent.n})`} />
          </div>
          <div className="mt-3 grid grid-cols-1 gap-5">
            <div><p className="text-xs font-semibold">V2 Q1 · 기존 방식보다 신중한 구매 결정에 도움이 될 것 같은지 (n={data.summary.v2_concept.help_decision.n})</p><Bars items={data.summary.v2_concept.help_decision.dist} n={data.summary.v2_concept.help_decision.n} /></div>
            <div><p className="text-xs font-semibold">V2 Q2 · 직접 조절하는 저울질을 이용해 보고 싶은지 (n={data.summary.v2_concept.try_intent.n})</p><Bars items={data.summary.v2_concept.try_intent.dist} n={data.summary.v2_concept.try_intent.n} /></div>
          </div>
          <p className="mt-2 text-xs text-[#6e6e6e]">V2 Q3 주관식 의견 {data.summary.v2_concept.feedback_count}건 → 아래 「사용자 발언 모아보기」의 「V2 콘셉트 의견」</p>
        </section>
      )}

      {data.conflicts.length > 0 && (
        <section className="rounded-xl border border-[#d92d20] p-3">
          <h2 className="font-semibold">확인이 필요한 닉네임</h2>
          <p className="text-xs text-[#6e6e6e]">같은 닉네임을 쓴 사용자가 여러 명이라 자동으로 연결하지 않았어요.</p>
          <ul className="mt-1 text-xs">
            {data.conflicts.map((c) => <li key={c.nickname}>{c.nickname} · 후보 {c.candidates}명 · 시도 {c.attempts}회 · 마지막 {fmt(c.last_at)}</li>)}
          </ul>
        </section>
      )}

      <section>
        <h2 className="font-semibold">사용자별 상세 결과 ({data.users.length}명)</h2>
        <div className="mt-2 flex flex-col gap-3">
          {data.users.map((r) => (
            <div key={r.anon_id} className="rounded-2xl border border-[#e3e3e3] p-3">
              <button className="w-full text-left" onClick={() => setOpen(open === r.anon_id ? null : r.anon_id)}>
                <p className="font-semibold">
                  {r.nickname ?? "(닉네임 없음)"} <span className="font-normal text-[#999]">{r.anon_id.slice(0, 8)} · {r.env}</span>{" "}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-normal ${r.survey_status === "submitted" ? "bg-[#131313] text-white" : "bg-[#f0f0f0]"}`}>{STATUS[r.survey_status]}</span>
                  {r.nickname_conflict && <span className="ml-1 text-[11px] text-[#d92d20]">닉네임 중복</span>}
                </p>
                <p className="text-xs text-[#6e6e6e]">
                  상품 {r.products.length}개 · 저울질 {r.completed_weighing ? "완료" : "미완료"} · 결정 {r.decided ? "있음" : "없음"} · 마지막 화면 {r.last_screen ?? "-"} · {STEP[r.furthest_step] ?? r.furthest_step}
                </p>
              </button>
              {open === r.anon_id && (
                <div className="mt-3 flex flex-col gap-3 text-xs">
                  <p>설문 시작 {fmt(r.survey_started_at)} · 완료 {fmt(r.survey?.submitted_at)}{r.survey ? ` · 소요 ${r.survey.duration_sec}초 · ${r.survey.survey_version}` : ""} · 방문 {r.visit_count}회 · 세션 {r.sessions} · 이벤트 {r.event_count}</p>
                  {r.products.map((pr) => (
                    <div key={pr.product_id} className="flex gap-3 rounded-xl bg-[#f7f7f7] p-3">
                      {pr.image_path ? <PrivateImage path={pr.image_path} adminKey={adminKey} /> : <span className="flex size-20 shrink-0 items-center justify-center rounded-2xl bg-white text-[#999]">이미지 없음</span>}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{pr.name} · {won(pr.price)}</p>
                        <p>저울질 {pr.weighing_completed_at ? `완료 (상품 선택 ${pr.item_wins ?? "-"}/3)` : "미완료"} · 서비스 내 결정 <b>{pr.decision ? DEC[pr.decision] : "미결정"}</b></p>
                        {pr.rounds.map((x, i) => <p key={i} className="text-[#6e6e6e]">#{x.attempt}회차 {x.round}라운드 · {x.against} → {x.winner === "item" ? "상품" : "대안"}</p>)}
                      </div>
                    </div>
                  ))}
                  {r.survey ? (
                    <div className="rounded-xl border border-[#e3e3e3] p-3">
                      <p className="font-semibold">설문 응답 ({r.survey.path === "dropout" ? "중간 이탈 경로" : "구매 행동 경로"})</p>
                      {r.survey.product && (
                        <div className="mt-1">
                          <p>상품: {r.survey.product.name} (서비스 내 결정 {r.survey.product.v1_decision ? DEC[r.survey.product.v1_decision as "buy"] : "-"})</p>
                          {Object.entries(r.survey.product.choices).map(([k, c]) => <p key={k}>· {k}: {c.labels.join(", ")}{c.scores[0] != null ? ` (${c.scores[0]}점)` : ""}</p>)}
                          {Object.entries(r.survey.product.texts).map(([k, t]) => <p key={k}>· {k}: “{t}”</p>)}
                        </div>
                      )}
                      {r.survey.v2 && (Object.keys(r.survey.v2.choices).length > 0 || Object.keys(r.survey.v2.texts).length > 0) && (
                        <div className="mt-1 rounded-lg bg-[#f7f7f7] p-2">
                          <p className="font-semibold">V2 콘셉트 테스트</p>
                          {Object.entries(r.survey.v2.choices).map(([k, c]) => <p key={k}>· {k}: {c.labels.join(", ")}{c.scores[0] != null ? ` (${c.scores[0]}점)` : ""}</p>)}
                          {Object.entries(r.survey.v2.texts).map(([k, t]) => <p key={k}>· {k}: “{t}”</p>)}
                        </div>
                      )}
                      <div className="mt-1">
                        {Object.entries(r.survey.choices).map(([k, c]) => <p key={k}>· {k}: {c.labels.join(", ")}{c.scores[0] != null ? ` (${c.scores[0]}점)` : ""}</p>)}
                        {Object.entries(r.survey.texts).map(([k, t]) => <p key={k}>· {k}: “{t}”</p>)}
                      </div>
                    </div>
                  ) : <p className="text-[#6e6e6e]">아직 설문 응답이 없어요.</p>}
                  <details>
                    <summary className="cursor-pointer">전체 행동 타임라인 ({r.timeline.length})</summary>
                    <ol className="mt-2 max-h-80 overflow-auto">
                      {r.timeline.map((t, i) => (
                        <li key={i} className="border-b border-[#eee] py-1">
                          <span className="text-[#999]">{new Date(t.t).toLocaleTimeString("ko-KR")}</span> <b>{t.name}</b>{" "}
                          <span className="text-[#6e6e6e]">{Object.entries(t.props).filter(([k]) => !["path", "visit_count"].includes(k)).map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ")}</span>
                        </li>
                      ))}
                    </ol>
                  </details>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-semibold">사용자 발언 모아보기 ({quotes.length})</h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[{ id: "all", label: "전체" }, ...data.quote_categories].map((c) => (
            <button key={c.id} className={`rounded-full border px-3 py-1 text-xs ${cat === c.id ? "bg-[#131313] text-white" : ""}`} onClick={() => setCat(c.id)}>{c.label}</button>
          ))}
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {quotes.length === 0 && <li className="text-[#6e6e6e]">아직 발언이 없어요.</li>}
          {quotes.map((q) => (
            <li key={q.id} className="rounded-xl border border-[#e3e3e3] p-3">
              <p className="whitespace-pre-wrap text-sm">“{q.text}”</p>
              <p className="mt-1 text-xs text-[#6e6e6e]">
                {data.quote_categories.find((c) => c.id === q.category)?.label} · {q.nickname ?? "-"}
                {q.product ? ` · ${q.product.name} ${won(q.product.price)} · 결정 ${q.product.v1_decision ? DEC[q.product.v1_decision as "buy"] : "-"} → 실제 ${q.product.actual_purchase ?? "-"}` : ""}
              </p>
              <p className="text-[11px] text-[#999]">행동: {STEP[q.behavior.furthest_step] ?? q.behavior.furthest_step} · 마지막 화면 {q.behavior.last_screen ?? "-"} · 방문 {q.behavior.visit_count ?? "-"}회 · 이벤트 {q.behavior.event_count ?? "-"}건</p>
              <button className="mt-1 text-xs underline" onClick={() => void copy(q)}>{copied === q.id ? "복사됨" : "원문 복사"}</button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="font-semibold">CSV 내려받기</h2>
        <p className="text-xs text-[#6e6e6e]">현재 선택한 응답 환경({data.env}) 기준 · 엑셀에서 한글이 깨지지 않도록 UTF-8(BOM)로 저장돼요.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {CSVS.map(([t, label]) => <button key={t} className="rounded border px-3 py-1.5" onClick={() => void download(t)}>{label}</button>)}
        </div>
      </section>
    </div>
  );
}
