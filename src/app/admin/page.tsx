"use client";

/* eslint-disable @next/next/no-img-element -- 관리자 전용 화면의 이미지 미리보기예요. */
import { useCallback, useEffect, useState } from "react";
import { SurveyAdmin } from "./SurveyAdmin";

/** 관리자 전용: 사용자별 등록 상품·이미지·가격·저울질 기록·구매 결정과 퍼널 요약 (/admin) */

interface Product {
  product_id: string;
  name?: string;
  price?: number;
  registered_at?: string;
  has_image?: boolean;
  image_path: string | null;
  edits: { at: string; fields: string[]; name: string; price: number }[];
  rounds: { at: string; attempt: number; round: number; against: string; winner: string; response_ms: number }[];
  weighing_completed_at?: string;
  weighing_duration_ms?: number;
  item_wins?: number;
  decision?: "buy" | "not_buy";
  decided_at?: string;
  time_to_decide_ms?: number;
  weighing_attempts?: number;
  is_repeat_product?: boolean;
}

interface User {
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
  products: Product[];
  timeline: { t: string; name: string; props: Record<string, unknown> }[];
}

interface Data {
  rounds: string[];
  round: string | null;
  total_events: number;
  funnel: { step: string; users: number }[];
  users: User[];
  error?: string;
}

const KEY = "salkka_admin_key";
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("ko-KR") : "-");
const sec = (ms?: number) => (ms == null ? "-" : `${Math.round(ms / 100) / 10}초`);

function PrivateImage({ path, adminKey }: { path: string; adminKey: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked = "";
    void fetch(`/api/admin/image?path=${encodeURIComponent(path)}`, {
      headers: { "x-admin-key": adminKey },
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (b) {
          revoked = URL.createObjectURL(b);
          setUrl(revoked);
        }
      });
    return () => {
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [path, adminKey]);
  return url ? (
    <img src={url} alt="상품 이미지" className="size-24 rounded-2xl border border-[#e3e3e3] object-cover" />
  ) : (
    <span className="flex size-24 items-center justify-center rounded-2xl bg-[#f6f6f6] text-xs text-[#999]">
      불러오는 중
    </span>
  );
}

export default function AdminPage() {
  const [key, setKey] = useState("");
  const [input, setInput] = useState("");
  const [round, setRound] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"data" | "survey">("data");
  const [surveyBrief, setSurveyBrief] = useState<Record<string, { status: string; at: string | null }>>({});

  const load = useCallback(async (k: string, r: string | null) => {
    setError("");
    const res = await fetch(`/api/admin/data${r ? `?round=${encodeURIComponent(r)}` : ""}`, {
      headers: { "x-admin-key": k },
      cache: "no-store",
    });
    const json = (await res.json()) as Data;
    if (!res.ok) {
      setData(null);
      setError(res.status === 401 ? "키가 맞지 않아요." : (json.error ?? "불러오지 못했어요."));
      return;
    }
    setData(json);
    setRound(json.round);
  }, []);

  // 사용자 카드에 보여 줄 "설문 응답 여부" (실패해도 기존 화면에는 영향이 없어요)
  useEffect(() => {
    if (!key || !round) return;
    void fetch(`/api/admin/survey?brief=1&round=${encodeURIComponent(round)}`, { headers: { "x-admin-key": key }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setSurveyBrief(j?.users ?? {}))
      .catch(() => setSurveyBrief({}));
  }, [key, round]);

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) {
      setKey(saved);
      void load(saved, null);
    }
  }, [load]);

  if (!key) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-3 px-6">
        <h1 className="text-xl font-semibold">관리자</h1>
        <input
          className="field"
          type="password"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="관리자 키"
        />
        <button
          className="btn-primary"
          onClick={() => {
            const k = input.trim(); // 복사할 때 딸려 온 공백·줄바꿈 제거
            sessionStorage.setItem(KEY, k);
            setKey(k);
            void load(k, null);
          }}
        >
          열기
        </button>
        {error && <p className="text-sm">{error}</p>}
      </main>
    );
  }

  const top = data?.funnel[0]?.users ?? 0;
  const registered = data?.funnel.find((f) => f.step === "product_registered")?.users ?? 0;
  const completed = data?.funnel.find((f) => f.step === "weighing_completed")?.users ?? 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 text-sm">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">살까 말까 · 테스트 데이터</h1>
        <select
          className="rounded border px-2 py-1"
          value={round ?? ""}
          onChange={(e) => void load(key, e.target.value)}
        >
          {(data?.rounds ?? []).map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <button className="underline" onClick={() => void load(key, round)}>
          새로고침
        </button>
        <button
          className="underline"
          onClick={() => {
            sessionStorage.removeItem(KEY);
            setKey("");
          }}
        >
          잠그기
        </button>
      </header>
      {error && <p className="mt-3">{error}</p>}
      <nav className="mt-3 flex gap-2">
        <button className={`rounded-full border px-3 py-1 ${tab === "data" ? "bg-[#131313] text-white" : ""}`} onClick={() => setTab("data")}>
          테스트 데이터
        </button>
        <button className={`rounded-full border px-3 py-1 ${tab === "survey" ? "bg-[#131313] text-white" : ""}`} onClick={() => setTab("survey")}>
          후속 설문
        </button>
      </nav>
      {tab === "survey" && <SurveyAdmin adminKey={key} round={round} />}
      {tab === "data" && !data?.round && data && <p className="mt-6">아직 저장된 데이터가 없어요.</p>}

      {tab === "data" && data?.round && (
        <>
          <p className="mt-3 text-[#6e6e6e]">
            회차 <b>{data.round}</b> · 사용자 {data.users.length}명 · 이벤트 {data.total_events}건
          </p>

          <section className="mt-5">
            <h2 className="font-semibold">퍼널 (사용자 수)</h2>
            <ul className="mt-2 flex flex-col gap-1">
              {data.funnel.map((f) => (
                <li key={f.step} className="flex items-center gap-2">
                  <span className="w-48 shrink-0">{f.step}</span>
                  <span className="h-3 rounded bg-[#121212]" style={{ width: `${top ? (f.users / top) * 160 : 0}px` }} />
                  <span>{f.users}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2">
              핵심 지표 · 상품 등록 사용자 중 저울질 완료:{" "}
              <b>{registered ? `${Math.round((completed / registered) * 100)}% (${completed}/${registered})` : "-"}</b>
            </p>
          </section>

          <section className="mt-6 flex flex-col gap-3">
            <h2 className="font-semibold">사용자</h2>
            {data.users.map((u) => (
              <div key={u.anon_id} className="rounded-2xl border border-[#e3e3e3] p-3">
                <button className="w-full text-left" onClick={() => setOpen(open === u.anon_id ? null : u.anon_id)}>
                  <p className="font-semibold">
                    {u.nickname ?? "(닉네임 없음)"}{" "}
                    <span className="font-normal text-[#999]">{u.anon_id.slice(0, 8)} · {u.env}</span>{" "}
                    {surveyBrief[u.anon_id] && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-normal ${
                          surveyBrief[u.anon_id].status === "submitted" ? "bg-[#131313] text-white" : "bg-[#f0f0f0] text-[#6e6e6e]"
                        }`}
                      >
                        {surveyBrief[u.anon_id].status === "submitted"
                          ? `설문 응답 완료 · ${fmt(surveyBrief[u.anon_id].at ?? undefined)}`
                          : surveyBrief[u.anon_id].status === "started"
                            ? "설문 시작만 함"
                            : "설문 미응답"}
                      </span>
                    )}
                  </p>
                  <p className="text-[#6e6e6e]">
                    방문 {u.visit_count}회 · 세션 {u.sessions} · 이벤트 {u.event_count} · 상품 {u.products.length}개 ·
                    마지막 {fmt(u.last_seen)}
                  </p>
                </button>
                {open === u.anon_id && (
                  <div className="mt-3 flex flex-col gap-3">
                    <p>
                      처음 {fmt(u.first_seen)} · 고른 비교 항목: {u.units.join(", ") || "-"}
                    </p>
                    {u.products.map((p) => (
                      <div key={p.product_id} className="flex gap-3 rounded-xl bg-[#f7f7f7] p-3">
                        {p.image_path ? (
                          <PrivateImage path={p.image_path} adminKey={key} />
                        ) : (
                          <span className="flex size-24 shrink-0 items-center justify-center rounded-2xl bg-white text-xs text-[#999]">
                            이미지 없음
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">
                            {p.name ?? "(이름 없음)"} · {p.price?.toLocaleString("ko-KR")}원
                          </p>
                          <p className="text-[#6e6e6e]">
                            등록 {fmt(p.registered_at)} · 수정 {p.edits.length}회 · 저울질 {p.weighing_attempts ?? "-"}회
                            {p.is_repeat_product ? " · 재등록 상품" : ""}
                          </p>
                          <p>
                            저울질: {p.weighing_completed_at ? `완료 (${sec(p.weighing_duration_ms)}, 상품 선택 ${p.item_wins}/3)` : "미완료"}
                          </p>
                          <p>
                            결정:{" "}
                            <b>{p.decision === "buy" ? "사야겠어" : p.decision === "not_buy" ? "안 살래" : "미결정"}</b>
                            {p.decided_at ? ` · ${fmt(p.decided_at)} · 저울질 후 ${sec(p.time_to_decide_ms)}` : ""}
                          </p>
                          {p.rounds.length > 0 && (
                            <ul className="mt-1 text-xs text-[#6e6e6e]">
                              {p.rounds.map((r, i) => (
                                <li key={i}>
                                  #{r.attempt}회차 {r.round}라운드 · {r.against} → {r.winner === "item" ? "상품 선택" : "대안 선택"} (
                                  {sec(r.response_ms)})
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    ))}
                    <details>
                      <summary className="cursor-pointer">전체 행동 타임라인 ({u.timeline.length})</summary>
                      <ol className="mt-2 max-h-96 overflow-auto text-xs">
                        {u.timeline.map((t, i) => (
                          <li key={i} className="border-b border-[#eee] py-1">
                            <span className="text-[#999]">{new Date(t.t).toLocaleTimeString("ko-KR")}</span>{" "}
                            <b>{t.name}</b>{" "}
                            <span className="text-[#6e6e6e]">
                              {Object.entries(t.props)
                                .filter(([k]) => !["path", "visit_count"].includes(k))
                                .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                                .join(" · ")}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </details>
                  </div>
                )}
              </div>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
