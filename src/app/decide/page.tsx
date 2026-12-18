"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, FlowScreen, InfoCard, ItemSummary } from "@/components/Flow";
import { RemindStep } from "@/components/RemindStep";
import { ResultStep } from "@/components/ResultSteps";
import {
  CONCERNS,
  findConcern,
  formatConcerns,
  OTHER_CONCERN,
  splitConcerns,
} from "@/lib/constants/concerns";
import { isDeferEnabled } from "@/lib/config";
import { useRequireDraft } from "@/lib/hooks";
import { markRevisitDismissedInSession } from "@/lib/storage/localStore";
import { objectParticle } from "@/lib/utils/format";
import type { DecisionStatus, RevisitIntervalDays, WishItem } from "@/types";

type Step = "result" | "reason" | "response" | "now" | "remind";

export default function DecidePage() {
  const router = useRouter();
  const { draft, profile, saveDecision, setDraftItem, leaving } = useRequireDraft();
  const [step, setStep] = useState<Step>("result");
  const [saved, setSaved] = useState<WishItem | null>(null);
  const [remindBack, setRemindBack] = useState<Step>("response");

  // 로그인하러 나갔다 돌아오면 리마인드 화면에서 이어갑니다.
  useEffect(() => {
    if (window.location.search.includes("step=remind")) setStep("remind");
  }, []);

  if (saved) return <ResultStep item={saved} />;
  if (!draft) return null;

  const concern = draft.concern ?? "";
  const concerns = splitConcerns(concern);
  const pick = draft.concernPick ?? { labels: [], other: false, custom: "" };
  const canContinue =
    (pick.labels.length > 0 || pick.other) && (!pick.other || pick.custom.trim().length > 0);

  function save(status: DecisionStatus, revisitDays: RevisitIntervalDays | null = null) {
    if (!draft || leaving.current) return;
    leaving.current = true;
    // 방금 고민하기로 한 물건을 같은 방문에서 바로 묻지 않습니다.
    if (status === "thinking") markRevisitDismissedInSession();
    const item = saveDecision({ draft, status, scaleRounds: draft.scaleRounds ?? [], revisitDays });
    // 로그인 없이 고민을 저장하면 바로 고민 카드를 보여줍니다.
    if (status === "thinking" && !profile?.isLoggedIn) router.replace(`/card?id=${item.id}`);
    else setSaved(item);
  }

  function updatePick(patch: Partial<typeof pick>) {
    if (draft) setDraftItem({ ...draft, concernPick: { ...pick, ...patch } });
  }

  function confirmConcerns() {
    if (!draft || !canContinue) return;
    const chosen = CONCERNS.map((c) => c.label).filter((label) => pick.labels.includes(label));
    if (pick.other) chosen.push(pick.custom.replace(/\s+/g, " ").trim());
    setDraftItem({ ...draft, concern: chosen.join("\n") });
    setStep("response");
  }

  function openRemind(from: Step) {
    setRemindBack(from);
    setStep("remind");
  }

  if (step === "reason") {
    return (
      <FlowScreen
        step="decide"
        onBack={() => setStep("result")}
        title="어떤 점이 고민되나요?"
        description="구매를 망설이는 이유를 모두 선택해 주세요."
        footer={
          <button type="button" className="flow-primary" disabled={!canContinue} onClick={confirmConcerns}>
            다음
          </button>
        }
      >
        <p className="-mt-[18px] text-xs leading-[17px] text-[#737373]">
          여러 개를 고를 수 있어요
        </p>
        <div className="mt-2.5 flex flex-col gap-2.5" role="group" aria-label="고민 이유">
          {[...CONCERNS.map((c) => c.label), OTHER_CONCERN].map((label) => {
            const other = label === OTHER_CONCERN;
            const on = other ? pick.other : pick.labels.includes(label);
            return (
              <button
                key={label}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() =>
                  updatePick(
                    other
                      ? { other: !on }
                      : { labels: on ? pick.labels.filter((l) => l !== label) : [...pick.labels, label] }
                  )
                }
                className={`flex min-h-[52px] items-center justify-between gap-3 rounded-xl px-3.5 text-left text-[15px] leading-[21px] text-[#1f1f1f] ${
                  on
                    ? "border-[1.5px] border-[#1f1f1f] bg-[#f5f5f5]"
                    : "border border-[#e0e0e0] bg-white"
                }`}
              >
                {label}
                <span
                  aria-hidden
                  className={`flex size-5 shrink-0 items-center justify-center rounded-[5px] border-[1.5px] ${
                    on ? "border-[#1f1f1f] bg-[#1f1f1f] text-white" : "border-[#c4c4c4] bg-white"
                  }`}
                >
                  {on && <Check size={14} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
        {pick.other && (
          <label className="mt-2.5 flex h-[120px] shrink-0 flex-col gap-2 rounded-2xl bg-[#f7f7f7] px-4 py-3.5 text-sm leading-5 focus-within:ring-1 focus-within:ring-[#1f1f1f]">
            <span className="text-[#1f1f1f]">고민하는 이유</span>
            <textarea
              value={pick.custom}
              onChange={(e) => updatePick({ custom: e.target.value })}
              maxLength={100}
              placeholder="어떤 점이 마음에 걸리는지 적어주세요."
              className="flex-1 resize-none bg-transparent text-[#1f1f1f] outline-none focus-visible:outline-none placeholder:text-[#808080]"
            />
          </label>
        )}
      </FlowScreen>
    );
  }

  if (step === "response") {
    const several = concerns.length > 1;
    const { title, advice } = several
      ? { title: "여러 가지 마음이 겹쳐\n고민하고 있군요.", advice: "하나씩 천천히 살펴봐요." }
      : findConcern(concern);
    return (
      <FlowScreen
        step="decide"
        onBack={() => setStep("reason")}
        title={title}
        description={advice}
        footer={
          <>
            <button type="button" className="flow-primary" onClick={() => openRemind("response")}>
              조금 더 고민할래요
            </button>
            <button type="button" className="flow-outline" onClick={() => setStep("now")}>
              지금 결정할래요
            </button>
          </>
        }
      >
        <ItemSummary item={draft} className="mt-[54px]" />
        <InfoCard className="mt-6 min-h-[94px]">
          {several ? (
            <>
              <p className="text-xs leading-[17px] text-[#737373]">나의 고민</p>
              <ul className="flex flex-col gap-3">
                {concerns.map((label) => (
                  <li key={label}>
                    <p className="break-words text-base leading-[23px] text-[#1f1f1f]">{label}</p>
                    <p className="mt-0.5 text-sm leading-5 text-[#6e6e6e]">{findConcern(label).advice}</p>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Field label="나의 고민" value={concern} />
          )}
        </InfoCard>
        <p className="mt-9 text-[17px] leading-6 text-[#2e2e2e]">
          지금 결정하지 않아도 괜찮아요.
          <br />
          시간을 두고 다시 생각해 볼까요?
        </p>
      </FlowScreen>
    );
  }

  if (step === "now") {
    return (
      <FlowScreen
        step="decide"
        onBack={() => setStep("response")}
        title="지금은 어떤 마음인가요?"
        description="방금 정리한 고민을 다시 돌아봐요."
        footer={
          <>
            <button type="button" className="flow-primary" onClick={() => save("bought")}>
              구매할래요
            </button>
            <button type="button" className="flow-outline" onClick={() => openRemind("now")}>
              조금 더 고민할래요
            </button>
            <button type="button" className="flow-link" onClick={() => save("resisted")}>
              구매하지 않을래요
            </button>
          </>
        }
      >
        <ItemSummary item={draft} />
        <InfoCard className="mt-6 min-h-[146px]">
          <Field label="지금 고민하는 이유" value={formatConcerns(concern)} />
          <p className="text-sm leading-5 text-[#6e6e6e]">
            지금도 이 가격을 지불할 만큼 갖고 싶은가요?
          </p>
        </InfoCard>
      </FlowScreen>
    );
  }

  if (step === "remind") {
    return (
      <RemindStep
        loginNext="/decide?step=remind"
        onBack={() => setStep(remindBack)}
        onDone={(days) => save("thinking", days)}
      />
    );
  }

  const rounds = draft.scaleRounds ?? [];
  const wins = rounds.filter((r) => r.winner === "item").length;
  const particle = objectParticle(draft.name);
  const title =
    rounds.length === 0
      ? `${draft.name},\n어떻게 할까요?`
      : wins === 0
        ? `${rounds.length}번 모두,\n다른 쪽을 선택했네요!`
        : `${rounds.length}번 중 ${wins}번,\n${draft.name}${particle} 선택했네요!`;

  return (
    <FlowScreen
      step="decide"
      onBack={() => router.push("/scale")}
      title={title}
      description="다른 선택들과 비교해 본 지금, 어떤 마음이 드나요?"
      footer={
        <>
          {/* V1 테스트: 구매 / 구매하지 않음 두 가지로 결정합니다. "아직 고민돼요"는 DEFER 스위치로 복구 */}
          {isDeferEnabled() ? (
            <>
              <button type="button" className="flow-primary" onClick={() => setStep("reason")}>
                아직 고민돼요
              </button>
              <button type="button" className="flow-outline" onClick={() => save("bought")}>
                구매할래요
              </button>
            </>
          ) : (
            <button type="button" className="flow-primary" onClick={() => save("bought")}>
              구매할래요
            </button>
          )}
          <button type="button" className="flow-link" onClick={() => save("resisted")}>
            구매하지 않을래요
          </button>
        </>
      }
    >
      <ItemSummary item={draft} className="mt-[39px]" />
      <ul className="mt-[25px] flex justify-center gap-2.5" aria-label="저울에서 고른 결과">
        {rounds.map((r) => (
          <li
            key={r.round}
            aria-label={r.winner === "item" ? `${r.round}번째: 이 물건` : `${r.round}번째: 다른 쪽`}
            className={`flex size-[38px] items-center justify-center rounded-full text-lg ${
              r.winner === "item" ? "bg-[#1f1f1f] text-white" : "bg-[#ededed] text-[#808080]"
            }`}
          >
            {r.winner === "item" ? "✓" : "–"}
          </li>
        ))}
      </ul>
    </FlowScreen>
  );
}
