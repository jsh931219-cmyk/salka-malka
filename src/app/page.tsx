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
import { giveConsent, hasConsent } from "@/lib/analytics/tracker";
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
  const [consented, setConsented] = useState(true); // 이미 동의한 기기는 다시 묻지 않아요.
  const [agree, setAgree] = useState(false);

  useEffect(() => {
    setConsented(hasConsent());
  }, []);

  function begin() {
    if (!consented) {
      if (!agree) return;
      giveConsent();
      setConsented(true);
    }
    startGuestSession();
    router.push(nextPath);
  }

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
              <>
                {!consented && (
                  <label className="flex items-start gap-2.5 text-left text-[11px] leading-4 text-[#6e6e6e]">
                    <input
                      type="checkbox"
                      checked={agree}
                      onChange={(e) => setAgree(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-[#121212]"
                    />
                    <span>
                      <b className="font-semibold text-[#404040]">[필수] 사용자 테스트 수집 동의</b>
                      <br />
                      서비스 개선을 위해 닉네임, 상품명·가격, 상품 사진, 이용 기록을 수집해요. 사진은 관리자만
                      볼 수 있는 비공개 저장소에 보관하고, 연락처·로그인 정보는 받지 않아요. 수집한 정보는
                      테스트 분석에만 쓰고, 테스트 종료(12/22) 후 1개월 이내(2027-01-22까지)에 파기해요.
                      닉네임·사진에 개인정보가 담기지 않게 해 주세요.
                    </span>
                  </label>
                )}
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!consented && !agree}
                  onClick={begin}
                >
                  시작하기
                </button>
              </>
            )}
          </>
        }
      >
        <div
          className={`flex flex-col text-center ${
            consented ? "pt-[clamp(24px,18.65dvh,163px)]" : "pt-[clamp(0px,4dvh,40px)]"
          }`}
        >
          {/* Figma 01: 303×209 상자에 은색 저울 이미지를 잘라 보여 줘요 */}
          <div
            className={`relative mx-auto aspect-[303/209] w-full ${
              consented ? "max-w-[303px]" : "max-w-[220px]"
            } animate-float-subtle overflow-hidden`}
          >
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
          {/* 서비스 소개: 온보딩 단계를 늘리지 않고 시작 화면에 함께 보여 줘요. */}
          <h2 className="mt-4 text-[17px] font-semibold leading-6 text-[#1f1f1f]">
            사고 싶은 물건,
            <br />
            정말 그만한 가치가 있을까요?
          </h2>
          <p className="mt-2 text-sm leading-5 text-[#6e6e6e]">
            사고 싶은 물건의 가격을 평소 즐기는 소비와 비교해 보고, 나에게 더 가치 있는 선택을 찾아보세요.
          </p>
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
