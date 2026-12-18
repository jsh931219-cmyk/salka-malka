"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, FlowScreen, InfoCard, ItemSummary } from "@/components/Flow";
import { Screen } from "@/components/Screen";
import { useApp } from "@/context/AppContext";
import { formatConcerns } from "@/lib/constants/concerns";
import {
  isRevisitDismissedInSession,
  markRevisitDismissedInSession,
} from "@/lib/storage/localStore";
import { isOnboardingEnabled } from "@/lib/config";
import { isGoogleLoginAvailable, isLoginEnabled } from "@/lib/supabase/client";

const SOURCE_URL = "https://github.com/jsh931219-cmyk/salka-malka";

export default function StartPage() {
  const router = useRouter();
  const {
    hydrated,
    profile,
    pendingRevisitItems,
    startGuestSession,
    signInWithGoogle,
  } = useApp();
  const [dismissed, setDismissed] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setDismissed(isRevisitDismissedInSession());
  }, []);

  // 메일을 받는 로그인 유저가 아니면, 재방문 첫 화면에서 다시 물어봅니다.
  const askItem =
    hydrated && !dismissed && profile?.authMode !== "google"
      ? pendingRevisitItems[0]
      : undefined;

  // MVP: 구글 로그인이든 로그인 없이 둘러보기든 이름 고르기부터 시작해요.
  // V1 테스트: 온보딩 없이 바로 상품 등록으로 갑니다.
  const nextPath = isOnboardingEnabled() ? "/onboarding/name" : "/register";

  async function handleGoogle() {
    setError("");
    const { mode } = await signInWithGoogle();
    if (mode === "demo") router.push(nextPath);
    if (mode === "error") setError("로그인에 실패했어요. 다시 시도해 주세요.");
  }

  if (askItem) {
    const dismiss = () => {
      markRevisitDismissedInSession();
      setDismissed(true);
    };
    return (
      <FlowScreen
        step="revisit"
        onBack={dismiss}
        title={`그때 고민했던 ${askItem.name},\n기억나요?`}
        description="살까 말까 · 구매 리마인드"
        footer={
          <>
            <button type="button" className="flow-link" onClick={dismiss}>
              나중에 답할게요
            </button>
            <button
              type="button"
              className="flow-primary"
              onClick={() => router.push(`/revisit?id=${askItem.id}`)}
            >
              다시 생각해 보기
            </button>
          </>
        }
      >
        <ItemSummary item={askItem} className="mt-[34px]" />
        <InfoCard className="mt-6 min-h-[138px]">
          {askItem.concern && (
            <Field
              label="그때 고민했던 이유"
              value={formatConcerns(askItem.concern)}
            />
          )}
          <p className="text-sm leading-5 text-[#6e6e6e]">
            지금도 이 가격을 지불할 만큼 갖고 싶은가요?
          </p>
        </InfoCard>
      </FlowScreen>
    );
  }

  return (
    <>
      <Screen
        step="start"
        showArchive={Boolean(profile)}
        footer={
          <>
            {/* 로그인 기능이 꺼져 있으면(V1 테스트) 구글 버튼 없이 바로 시작합니다. */}
            {isLoginEnabled() ? (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleGoogle}
                  disabled={!isGoogleLoginAvailable()}
                >
                  <span aria-hidden className="text-base">
                    G
                  </span>
                  {isGoogleLoginAvailable()
                    ? "구글 로그인으로 시작하기"
                    : "구글 로그인은 준비 중이에요"}
                </button>
                {error && <p className="text-center text-sm">{error}</p>}
                <button
                  type="button"
                  className="text-link mx-auto block py-2"
                  onClick={() => {
                    startGuestSession();
                    router.push(nextPath);
                  }}
                >
                  로그인없이 둘러보기
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  startGuestSession();
                  router.push(nextPath);
                }}
              >
                시작하기
              </button>
            )}
          </>
        }
      >
        <div className="flex flex-col pt-[clamp(24px,18.65dvh,163px)] text-center">
          {/* Figma 01: 303×209 상자에 은색 저울 이미지를 잘라 보여 줘요 */}
          <div className="relative mx-auto aspect-[303/209] w-full max-w-[303px] animate-float-subtle overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/figma/start-scale.png"
              alt="은색 저울"
              className="pointer-events-none absolute left-0 top-[-23.92%] h-[144.98%] w-full max-w-none"
            />
          </div>
          <h1 className="mt-[27px] text-4xl font-extrabold tracking-tight">
            살까 말까
          </h1>
        </div>
      </Screen>
      <a
        href={SOURCE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-2 left-1/2 -translate-x-1/2 text-[11px] text-[#a1a1aa] underline"
      >
        소스 코드 (GitHub · AGPL-3.0)
      </a>
    </>
  );
}
