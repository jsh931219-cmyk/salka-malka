"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, FlowScreen, InfoCard, ItemSummary } from "@/components/Flow";
import { RemindStep } from "@/components/RemindStep";
import { ResultStep } from "@/components/ResultSteps";
import { Screen } from "@/components/Screen";
import { useApp } from "@/context/AppContext";
import { markRevisitDismissedInSession } from "@/lib/storage/localStore";
import { isLoginEnabled, isSupabaseConfigured } from "@/lib/supabase/client";
import type { WishItem } from "@/types";
import { formatConcerns } from "@/lib/constants/concerns";

/** 다시 묻기 메일의 링크가 도착하는 화면 (/revisit?id=…) */
export default function RevisitPage() {
  const router = useRouter();
  const {
    hydrated,
    profile,
    pendingRevisitItems,
    resolveThinkingItem,
    rescheduleItem,
    signInWithGoogle,
  } = useApp();
  const [id, setId] = useState<string | null>(null);
  const [reminding, setReminding] = useState(false);
  const [saved, setSaved] = useState<WishItem | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setId(params.get("id"));
    setReminding(params.get("step") === "remind");
  }, []);

  if (saved) return <ResultStep item={saved} />;

  const item = id
    ? pendingRevisitItems.find((i) => i.id === id)
    : pendingRevisitItems[0];

  if (!hydrated || !item) {
    const canLogin = isLoginEnabled() && isSupabaseConfigured() && profile?.authMode !== "google";
    return (
      <Screen
        step="revisit"
        title="지금 물어볼 게 없어요."
        back="/archive"
        footer={
          <>
            {canLogin && (
              <button
                type="button"
                className="btn-outline"
                onClick={() => signInWithGoogle(id ? `/revisit?id=${id}` : "/revisit")}
              >
                로그인해서 내 기록 불러오기
              </button>
            )}
            <button type="button" className="btn-primary" onClick={() => router.push("/register")}>
              새 물건 비교하기
            </button>
          </>
        }
      />
    );
  }

  const current = item;

  function decide(status: "bought" | "resisted") {
    resolveThinkingItem(current.id, status);
    setSaved({ ...current, status });
  }

  if (reminding) {
    return (
      <RemindStep
        loginNext={`/revisit?id=${current.id}&step=remind`}
        onBack={() => setReminding(false)}
        onDone={(days) => {
          markRevisitDismissedInSession();
          const next = rescheduleItem(current.id, days) ?? current;
          if (profile?.isLoggedIn) setSaved(next);
          else router.push(`/card?id=${current.id}`);
        }}
      />
    );
  }

  const elapsed = Math.floor(
    (Date.now() - new Date(current.createdAt).getTime()) / 86_400_000
  );

  return (
    <FlowScreen
      step="revisit"
      onBack={() => router.push("/archive")}
      title="지금은 어떤 마음인가요?"
      description="지난번의 고민을 다시 돌아봐요."
      footer={
        <>
          <button type="button" className="flow-primary" onClick={() => decide("bought")}>
            구매할래요
          </button>
          <button type="button" className="flow-outline" onClick={() => setReminding(true)}>
            조금 더 고민할래요
          </button>
          <button type="button" className="flow-link" onClick={() => decide("resisted")}>
            구매하지 않을래요
          </button>
        </>
      }
    >
      <ItemSummary item={current} className="mt-2.5" />
      <InfoCard className="mt-6 min-h-[146px]">
        {current.concern && (
          <Field
            label={elapsed > 0 ? `${elapsed}일 전 고민했던 이유` : "오늘 고민했던 이유"}
            value={formatConcerns(current.concern)}
          />
        )}
        <p className="text-sm leading-5 text-[#6e6e6e]">
          지금도 이 가격을 지불할 만큼 갖고 싶은가요?
        </p>
      </InfoCard>
    </FlowScreen>
  );
}
