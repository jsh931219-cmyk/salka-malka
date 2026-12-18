"use client";

import { useState } from "react";
import { FlowScreen, InfoCard, IntervalPicker } from "@/components/Flow";
import { useApp } from "@/context/AppContext";
import { isGoogleLoginAvailable, isLoginEnabled } from "@/lib/supabase/client";
import type { RevisitIntervalDays } from "@/types";

/** 언제 다시 물어볼지 고르는 화면. days가 null이면 알림 없이 보관합니다. */
export function RemindStep({
  onBack,
  onDone,
  loginNext,
}: {
  onBack: () => void;
  onDone: (days: RevisitIntervalDays | null) => void;
  loginNext: string;
}) {
  const { profile, signInWithGoogle, updateEmailOptInDefault } = useApp();
  const [days, setDays] = useState<RevisitIntervalDays>(profile?.emailOptInDefault ?? 3);
  const [error, setError] = useState("");
  const loggedIn = Boolean(profile?.isLoggedIn);

  async function login() {
    setError("");
    const { mode } = await signInWithGoogle(loginNext);
    if (mode === "error") setError("로그인에 실패했어요. 다시 시도해 주세요.");
  }

  function finish(chosen: RevisitIntervalDays | null) {
    if (loggedIn) updateEmailOptInDefault(chosen);
    onDone(chosen);
  }

  return (
    <FlowScreen
      step="decide"
      onBack={onBack}
      title="언제 다시 물어볼까요?"
      description="시간이 지나도 같은 마음인지 다시 확인해 봐요."
      footer={
        <>
          {error && <p className="text-center text-sm">{error}</p>}
          {loggedIn ? (
            <button type="button" className="flow-primary" onClick={() => finish(days)}>
              리마인드 설정하기
            </button>
          ) : isLoginEnabled() ? (
            <button
              type="button"
              className="flow-outline disabled:opacity-35"
              onClick={login}
              disabled={!isGoogleLoginAvailable()}
            >
              Google로 계속하기
            </button>
          ) : null}
          <button
            type="button"
            className={!loggedIn && !isLoginEnabled() ? "flow-primary" : "flow-link"}
            onClick={() => finish(loggedIn ? null : days)}
          >
            {loggedIn
              ? "알림 없이 보관할래요"
              : isLoginEnabled()
                ? "로그인 없이 고민 카드 저장하기"
                : "고민 카드 저장하기"}
          </button>
        </>
      }
    >
      <div className="mt-[26px]">
        <IntervalPicker value={days} onChange={setDays} />
      </div>
      <InfoCard className="mt-8 min-h-[150px]">
        <p className="text-lg leading-[26px] text-[#1f1f1f]">
          {loggedIn ? `${days}일 뒤 다시 알려드릴게요.` : "잊지 않도록 알려드릴게요."}
        </p>
        <p className="text-sm leading-5 text-[#6e6e6e]">
          {loggedIn
            ? "오늘 고민했던 이유와 함께 이메일을 보내드려요."
            : !isLoginEnabled()
              ? "이메일 알림은 지원하지 않아요. 고민 카드 이미지로 저장해 두세요."
              : isGoogleLoginAvailable()
              ? `Google 계정으로 로그인하면 ${days}일 뒤 이메일로 다시 물어봐 드려요.`
              : "이메일 리마인드는 곧 열려요. 지금은 고민 카드 이미지로 저장할 수 있어요."}
        </p>
        {!loggedIn && (
          <p className="text-[13px] leading-[19px] text-[#5c5c5c]">
            고민 카드 이미지 저장만 하면 이메일은 발송되지 않아요.
          </p>
        )}
        {loggedIn && (
          <p className="text-[13px] leading-[19px] text-[#5c5c5c]">
            {profile?.authMode === "demo-google"
              ? "데모 로그인이라 메일은 실제로 발송되지 않아요."
              : profile?.email}
          </p>
        )}
      </InfoCard>
    </FlowScreen>
  );
}
