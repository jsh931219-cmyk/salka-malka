"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SECTIONS,
  SURVEY_VERSION,
  questionProblem,
  visiblePages,
  type Answers,
  type SurveyCtx,
} from "@/lib/survey/schema";
import { formatKrw } from "@/lib/utils/format";
import { QuestionField } from "./fields";
import { VideoBlock } from "./VideoBlock";
import { newSurveySession, sendSurveyEvent } from "./events";

interface ProductCard {
  key: string;
  name: string;
  price: number;
  weighing: { done: boolean; itemWins: number | null; total: number };
  decision: "buy" | "not_buy" | null;
  answerable: boolean;
}
interface Match {
  token: string;
  displayName: string;
  isDropout: boolean;
  products: ProductCard[];
}
type Phase = "intro" | "survey" | "done";

interface Saved {
  phase: Phase;
  sid: string;
  submissionId: string;
  nickname: string;
  consent: boolean;
  match: Match | null;
  productKey: string | null;
  answers: Answers;
  step: number; // 0 = 결과 확인 화면, 1~ = 질문 페이지
  startedAt: string | null;
  stepEnteredAt: number;
}

const STORE = "salkka_survey_state_v1";
const DECISION_LABEL = { buy: "사야겠어", not_buy: "안 살래" } as const;

const CONSENT_TEXT =
  "서비스 개선을 위해 설문 답변을 기존 테스트 이용 기록(닉네임, 상품명·가격, 저울질 결과, 구매 결정, 이용 행동)과 연결해 분석하는 것에 동의해요. 답변은 관리자만 볼 수 있는 비공개 저장소에 보관하고, 연락처·로그인 정보는 받지 않아요. 수집한 정보는 분석에만 쓰고, 기존 테스트 안내와 같이 2027-01-22까지 파기해요. 개인정보는 적지 않도록 주의해 주세요.";

function fresh(): Saved {
  return {
    phase: "intro",
    sid: newSurveySession(),
    submissionId: newSurveySession(),
    nickname: "",
    consent: false,
    match: null,
    productKey: null,
    answers: {},
    step: 0,
    startedAt: null,
    stepEnteredAt: Date.now(),
  };
}

function load(): Saved {
  try {
    const raw = window.sessionStorage.getItem(STORE);
    if (raw) return { ...fresh(), ...(JSON.parse(raw) as Saved) };
  } catch {
    // 저장소를 못 쓰는 환경이면 새로 시작합니다.
  }
  return fresh();
}

export function SurveyApp() {
  const [s, setS] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>("");
  const [blocked, setBlocked] = useState<"" | "ambiguous" | "already">("");
  const [showError, setShowError] = useState(false);
  const submittingRef = useRef(false);
  const openedRef = useRef(false);

  // 새로고침해도 답변이 남도록 이 탭(세션)에만 저장합니다. 제출이 끝나면 지워요.
  useEffect(() => {
    setS(load());
  }, []);
  useEffect(() => {
    if (!s) return;
    try {
      window.sessionStorage.setItem(STORE, JSON.stringify(s));
    } catch {
      // ignore
    }
  }, [s]);
  // 설문 접속 이벤트는 동의 체크 후에 한 번만 보냅니다. (동의 전에는 아무 이벤트도 보내지 않아요)
  useEffect(() => {
    if (!s?.consent || openedRef.current) return;
    openedRef.current = true;
    sendSurveyEvent("survey_opened", s.sid, null, {}, true);
  }, [s]);

  const patch = useCallback((p: Partial<Saved>) => setS((prev) => (prev ? { ...prev, ...p } : prev)), []);

  const products = s?.match?.products ?? [];
  const answerable = products.filter((p) => p.answerable);
  const selected = answerable.find((p) => p.key === s?.productKey) ?? (answerable.length === 1 ? answerable[0] : null);

  const ctx: SurveyCtx = useMemo(
    () => ({
      productName: selected?.name ?? "",
      hasWeighing: Boolean(selected?.answerable),
      hasDecision: Boolean(selected?.decision),
      decision: selected?.decision ?? null,
      isDropout: s?.match?.isDropout ?? false,
    }),
    [selected, s?.match?.isDropout]
  );
  const pages = useMemo(() => visiblePages(ctx), [ctx]);

  if (!s) return <main className="flex min-h-dvh items-center justify-center text-sm text-mono-muted">불러오는 중…</main>;

  const totalSteps = 2 + pages.length; // 닉네임 확인 + 결과 확인 + 질문 페이지들
  const currentIndex = s.phase === "intro" ? 1 : s.phase === "done" ? totalSteps : 2 + s.step; // 1-based 진행 위치

  const stepName = (i: number) => (i === 0 ? "result" : (pages[i - 1]?.page.id ?? "unknown"));

  function reportStepDone(i: number) {
    if (!s) return;
    sendSurveyEvent("survey_step_completed", s.sid, s.match?.token ?? null, {
      step_id: stepName(i),
      step_index: i + 2,
      step_total: totalSteps,
      duration_ms: Math.min(Date.now() - s.stepEnteredAt, 3_600_000),
      path: ctx.isDropout ? "dropout" : "product",
    }, s.consent);
  }

  /* ───────────── STEP 1: 닉네임 확인 ───────────── */
  async function lookup() {
    if (!s || busy) return;
    const nickname = s.nickname.trim();
    setMessage("");
    setBlocked("");
    if (!nickname) return setMessage("닉네임을 입력해 주세요.");
    if (!s.consent) return setMessage("안내에 동의해 주세요.");
    setBusy(true);
    try {
      const res = await fetch("/api/survey/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname, consent: true, sid: s.sid }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<Match> & { status?: string };
      if (res.status === 429 || data.status === "rate_limited") {
        setMessage("조회를 너무 많이 했어요. 잠시 후 다시 시도해 주세요.");
      } else if (data.status === "not_found") {
        setMessage("테스트 기록을 찾을 수 없어요. 사용하셨던 닉네임을 다시 확인해 주세요.");
      } else if (data.status === "ambiguous") {
        setBlocked("ambiguous");
      } else if (data.status === "already_submitted") {
        setBlocked("already");
      } else if (data.status === "matched" && data.token) {
        patch({
          match: data as Match,
          phase: "survey",
          step: 0,
          productKey: null,
          startedAt: new Date().toISOString(),
          stepEnteredAt: Date.now(),
        });
        window.scrollTo({ top: 0 });
      } else {
        setMessage("지금은 불러올 수 없어요. 잠시 후 다시 시도해 주세요.");
        sendSurveyEvent("survey_error", s.sid, null, { stage: "lookup", error_code: "lookup_failed" }, true);
      }
    } catch {
      setMessage("네트워크 연결을 확인하고 다시 시도해 주세요.");
      sendSurveyEvent("survey_error", s.sid, null, { stage: "lookup", error_code: "network" }, true);
    } finally {
      setBusy(false);
    }
  }

  /* ───────────── 이동 · 제출 ───────────── */
  const page = s.step > 0 ? pages[s.step - 1] : null;

  const pageOk = (): boolean => {
    if (s.step === 0) return answerable.length === 0 || Boolean(selected);
    return (page?.questions ?? []).every((q) => questionProblem(q, s.answers, ctx) === null);
  };

  function go(delta: 1 | -1) {
    if (delta === 1) {
      if (!pageOk()) return setShowError(true);
      if (s!.step === 0) sendSurveyEvent("survey_started", s!.sid, s!.match?.token ?? null, { path: ctx.isDropout ? "dropout" : "product" }, s!.consent);
      reportStepDone(s!.step);
    }
    setShowError(false);
    setMessage("");
    patch({ step: s!.step + delta, stepEnteredAt: Date.now() });
    window.scrollTo({ top: 0 });
  }

  async function submit() {
    if (!s?.match || submittingRef.current) return; // 중복 클릭 방지
    if (!pageOk()) return setShowError(true);
    submittingRef.current = true;
    setBusy(true);
    setMessage("");
    reportStepDone(s.step);
    try {
      const res = await fetch("/api/survey/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: s.match.token,
          submissionId: s.submissionId,
          sid: s.sid,
          productKey: selected?.key ?? null,
          answers: s.answers,
          startedAt: s.startedAt,
        }),
      });
      if (res.ok) {
        try {
          window.sessionStorage.removeItem(STORE);
        } catch {
          // ignore
        }
        setS({ ...fresh(), phase: "done", match: { ...s.match, token: "", products: [] } });
        window.scrollTo({ top: 0 });
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 409) setBlocked("already");
      else if (res.status === 401) setMessage("접속 시간이 지났어요. 처음부터 닉네임을 다시 확인해 주세요. (답변은 유지돼요)");
      else if (res.status === 422) setMessage("누락된 필수 답변이 있어요. 이전 단계를 확인해 주세요.");
      else setMessage("제출하지 못했어요. 답변은 그대로 남아 있으니 다시 시도해 주세요.");
      sendSurveyEvent("survey_error", s.sid, s.match.token, { stage: "submit", error_code: data.error?.replace(/[^a-z0-9_]/g, "").slice(0, 30) || `http_${res.status}` }, s.consent);
    } catch {
      setMessage("네트워크 연결이 불안정해요. 답변은 그대로 남아 있으니 다시 시도해 주세요.");
      sendSurveyEvent("survey_error", s.sid, s.match.token, { stage: "submit", error_code: "network" }, s.consent);
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  const onAnswer = (id: string, value: string | string[]) => patch({ answers: { ...s.answers, [id]: value } });

  /* ───────────── 화면 ───────────── */
  const shell = (children: React.ReactNode, footer?: React.ReactNode, showProgress = true) => (
    <main className="flex min-h-dvh flex-col px-6 pb-[30px] pt-5">
      {showProgress && (
        <header className="pt-1">
          <div className="flex items-center justify-between text-xs text-[#8a8a8a]">
            <span>{s.phase === "survey" && page ? sectionLabel(page.section.id, pages) : s.phase === "survey" ? "STEP 2 · 구매 행동" : "STEP 1 · 사용자 확인"}</span>
            <span>{s.phase === "survey" ? `${currentIndex} / ${totalSteps}` : ""}</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#ececec]" role="progressbar" aria-valuemin={1} aria-valuemax={totalSteps} aria-valuenow={currentIndex}>
            <div className="h-full rounded-full bg-[#131313] transition-all" style={{ width: s.phase === "survey" ? `${(currentIndex / totalSteps) * 100}%` : "6%" }} />
          </div>
        </header>
      )}
      <div className="flex flex-1 animate-fade-up flex-col pt-7">{children}</div>
      {footer && <div className="flow-footer mt-auto flex flex-col gap-3 pt-6">{footer}</div>}
    </main>
  );

  if (s.phase === "done") {
    return shell(
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <h1 className="text-[24px] font-semibold leading-[34px] text-[#141414]">소중한 의견을 남겨주셔서 감사해요! 🫶🏻</h1>
        <p className="mt-3 text-[15px] leading-[22px] text-[#6e6e6e]">남겨주신 답변은 살까 말까를 개선하는 데 활용할게요.</p>
      </div>,
      undefined,
      false
    );
  }

  if (s.phase === "intro") {
    if (blocked) {
      return shell(
        <div className="flex flex-1 flex-col justify-center text-center">
          <h1 className="text-[22px] font-semibold leading-[32px] text-[#141414]">
            {blocked === "ambiguous" ? "확인이 필요해요" : "이미 응답해 주셨어요"}
          </h1>
          <p className="mt-3 text-[15px] leading-[22px] text-[#6e6e6e]">
            {blocked === "ambiguous"
              ? "같은 닉네임을 사용한 참여자가 여러 명이라 본인 기록을 바로 연결할 수 없어요. 운영자에게 확인 요청을 남겼어요. 확인이 끝나면 안내드릴게요."
              : "이 닉네임으로는 이미 설문을 제출하셨어요. 참여해 주셔서 감사해요!"}
          </p>
        </div>,
        <button type="button" className="flow-outline" onClick={() => setBlocked("")}>
          닉네임 다시 입력하기
        </button>
      );
    }
    return shell(
      <>
        <h1 className="whitespace-pre-line text-[26px] font-semibold leading-[37px] text-[#141414]">
          {"살까 말까를\n사용해 주셔서 감사해요!"}
        </h1>
        <p className="mt-2 text-sm leading-5 text-[#6e6e6e]">
          더 나은 서비스를 만들기 위해 몇 가지 질문을 준비했어요.
          <br />
          솔직하고 편하게 답변해 주세요! (약 3분)
        </p>
        <label className="mt-8 text-[15px] leading-[22px] text-[#1f1f1f]" htmlFor="nick">
          서비스에서 사용한 닉네임을 입력해 주세요.
        </label>
        <input
          id="nick"
          className="field mt-2"
          value={s.nickname}
          maxLength={40}
          autoComplete="off"
          autoCapitalize="off"
          enterKeyHint="go"
          placeholder="닉네임"
          onChange={(e) => patch({ nickname: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && void lookup()}
        />
        {message && (
          <p role="alert" className="mt-2 text-sm leading-5 text-[#d92d20]">
            {message}
          </p>
        )}
        <label className="mt-6 flex items-start gap-2.5 text-left text-[11px] leading-4 text-[#6e6e6e]">
          <input
            type="checkbox"
            checked={s.consent}
            onChange={(e) => patch({ consent: e.target.checked })}
            className="mt-0.5 size-4 shrink-0 accent-[#121212]"
          />
          <span>
            <b className="font-semibold text-[#404040]">[필수] 이용 기록 연결 동의</b>
            <br />
            {CONSENT_TEXT}
          </span>
        </label>
      </>,
      <button type="button" className="flow-primary" disabled={busy || !s.nickname.trim() || !s.consent} onClick={() => void lookup()}>
        {busy ? "불러오는 중…" : "내 테스트 결과 불러오기"}
      </button>
    );
  }

  /* STEP 2 시작: 불러온 결과 확인 */
  if (s.step === 0) {
    const none = products.length === 0;
    return shell(
      <>
        <h1 className="text-[24px] font-semibold leading-[34px] text-[#141414]">{s.match?.displayName}님의 테스트 결과를 불러왔어요!</h1>
        <p className="mt-2 text-sm leading-5 text-[#6e6e6e]">
          {none
            ? "등록하신 상품이 없어요. 끝까지 이용하지 않으셨어도 괜찮아요. 몇 가지만 여쭤볼게요."
            : s.match?.isDropout
              ? "구매 결정까지 마치지 못하셨어도 괜찮아요. 해당하는 질문만 여쭤볼게요."
              : answerable.length > 1
                ? "어떤 상품에 대해 답변할지 골라 주세요."
                : "이 상품에 대해 여쭤볼게요."}
        </p>
        <div className="mt-5 flex flex-col gap-2" role="radiogroup" aria-label="답변할 상품">
          {products.map((p) => {
            const on = selected?.key === p.key;
            const selectable = p.answerable && answerable.length > 1;
            return (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!p.answerable}
                onClick={() => selectable && patch({ productKey: p.key, answers: s.productKey === p.key ? s.answers : {} })}
                className={`rounded-2xl border px-4 py-3.5 text-left transition ${on ? "border-[#131313] bg-[#f7f7f7]" : "border-[#e3e3e3] bg-white"} ${
                  p.answerable ? "" : "opacity-60"
                } ${selectable ? "" : "cursor-default"}`}
              >
                <p className="text-[17px] leading-6 text-[#1f1f1f]">{p.name}</p>
                <p className="mt-0.5 text-[15px] leading-[21px] text-[#666]">{formatKrw(p.price)}</p>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px] leading-5 text-[#6e6e6e]">
                  <dt>저울질 결과</dt>
                  <dd className="text-[#1f1f1f]">
                    {p.weighing.done
                      ? p.weighing.itemWins !== null
                        ? `${p.weighing.total}번 중 ${p.weighing.itemWins}번 상품을 골랐어요`
                        : "저울질을 마쳤어요"
                      : "저울질을 마치지 않았어요"}
                  </dd>
                  <dt>최종 결정</dt>
                  <dd className="text-[#1f1f1f]">{p.decision ? DECISION_LABEL[p.decision] : "결정하지 않았어요"}</dd>
                </dl>
              </button>
            );
          })}
        </div>
        {showError && !pageOk() && (
          <p role="alert" className="mt-3 text-sm text-[#d92d20]">
            답변할 상품을 골라 주세요.
          </p>
        )}
      </>,
      <>
        <button type="button" className="flow-primary" onClick={() => go(1)}>
          다음
        </button>
        <button type="button" className="flow-link" onClick={() => patch({ phase: "intro", match: null, productKey: null, answers: {} })}>
          다른 닉네임으로 다시 찾기
        </button>
      </>
    );
  }

  /* 질문 페이지 */
  const last = s.step === pages.length;
  return shell(
    <div className="flex flex-col gap-9">
      {page?.page.media && (
        <VideoBlock
          media={page.page.media}
          onUnplayable={() => sendSurveyEvent("survey_error", s.sid, s.match?.token ?? null, { stage: "load", error_code: "video_unplayable" }, s.consent)}
        />
      )}
      {page?.questions.map((q) => (
        <QuestionField key={q.id} q={q} ctx={ctx} answers={s.answers} onChange={onAnswer} showError={showError} />
      ))}
      {message && (
        <p role="alert" className="text-sm leading-5 text-[#d92d20]">
          {message}
        </p>
      )}
    </div>,
    <>
      {last ? (
        <button type="button" className="flow-primary" disabled={busy} onClick={() => void submit()}>
          {busy ? "제출하는 중…" : "답변 제출하기"}
        </button>
      ) : (
        <button type="button" className="flow-primary" onClick={() => go(1)}>
          다음
        </button>
      )}
      <button type="button" className="flow-outline" disabled={busy} onClick={() => go(-1)}>
        이전
      </button>
    </>
  );
}

/** 화면 위쪽에 보이는 단계 이름 (STEP 번호는 실제로 보이는 섹션 순서를 따릅니다) */
function sectionLabel(sectionId: string, pages: ReturnType<typeof visiblePages>): string {
  const order = [...new Set(pages.map((p) => p.section.id))];
  const section = SECTIONS.find((x) => x.id === sectionId);
  return `STEP ${order.indexOf(sectionId) + 2} · ${section?.title ?? ""}`;
}

export const SURVEY_VERSION_LABEL = SURVEY_VERSION;
