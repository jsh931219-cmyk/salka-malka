"use client";

import { useEffect } from "react";
import { flush, trackEvent } from "./tracker";

/** 화면 진입·이탈·체류 시간, 버튼 클릭, 오류를 한 곳에서 기록합니다. */

interface Current {
  step: string;
  start: number;
}

let current: Current | null = null;
let paused: string | null = null;
let lastStep: string | null = null;
let lastLeftAt = 0;
let lastLeftStep: string | null = null;
let screenIndex = 0;

export function currentStep(): string | null {
  return current?.step ?? null;
}

export function enterScreen(step: string): void {
  // 개발 모드(StrictMode)의 즉시 재마운트는 같은 화면 진입으로 봅니다.
  if (lastLeftStep === step && Date.now() - lastLeftAt < 300) {
    current = { step, start: lastLeftAt };
    return;
  }
  current = { step, start: Date.now() };
  screenIndex += 1;
  trackEvent("screen_viewed", { step, from_step: lastStep, screen_index: screenIndex });
  lastStep = step;
}

export function leaveScreen(reason: "navigate" | "hidden" | "unload"): void {
  if (!current) return;
  const dwell = Date.now() - current.start;
  const { step } = current;
  current = null;
  lastLeftAt = Date.now();
  lastLeftStep = step;
  if (reason === "navigate" && dwell < 150) return; // 즉시 재마운트 등
  trackEvent("screen_left", { step, dwell_ms: dwell, reason });
}

/** 화면마다 한 번 호출합니다. (Screen·FlowScreen 공통 틀이 대신 해 줍니다.) */
export function useScreenTracking(step: string, ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    enterScreen(step);
    return () => leaveScreen("navigate");
  }, [step, ready]);
}

function elementLabel(el: Element): string {
  const explicit = el.getAttribute("data-track") || el.getAttribute("aria-label");
  const text = explicit || (el.textContent ?? "").replace(/\s+/g, " ").trim();
  return text.slice(0, 40);
}

/** 앱 전체에 한 번만 설치합니다. 정리 함수를 돌려줍니다. */
export function installGlobalTracking(): () => void {
  const onClick = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const el = target?.closest?.("button, a, [role='button'], [role='checkbox'], [role='tab']");
    if (!el || el.hasAttribute("data-track-skip")) return;
    trackEvent("button_clicked", {
      label: elementLabel(el),
      kind: el.tagName.toLowerCase() === "a" ? "link" : "button",
      step: currentStep(),
      href: el.tagName.toLowerCase() === "a" ? (el as HTMLAnchorElement).getAttribute("href") : undefined,
      pressed: el.getAttribute("aria-pressed") ?? el.getAttribute("aria-checked") ?? undefined,
    });
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      if (current) {
        paused = current.step;
        leaveScreen("hidden");
      }
      void flush();
    } else if (paused) {
      const step = paused;
      paused = null;
      current = { step, start: Date.now() };
      trackEvent("screen_resumed", { step });
    }
  };

  const onPageHide = () => {
    leaveScreen("unload");
    void flush();
  };

  const onError = (event: ErrorEvent) => {
    trackEvent("app_error", {
      source: "window_error",
      message: String(event.message ?? "").slice(0, 200),
      step: currentStep(),
    });
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason as { message?: string } | string | undefined;
    trackEvent("app_error", {
      source: "unhandled_rejection",
      message: String(typeof reason === "string" ? reason : (reason?.message ?? "")).slice(0, 200),
      step: currentStep(),
    });
  };

  document.addEventListener("click", onClick, true);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
