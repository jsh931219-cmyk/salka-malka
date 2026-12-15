"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { trackEvent } from "@/lib/analytics/tracker";
import type { AnalyticsStep } from "@/types";

interface ScreenProps {
  step: AnalyticsStep;
  title?: string;
  description?: string;
  back?: string;
  showArchive?: boolean;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

/** 모든 화면의 공통 틀. 화면 진입(step_viewed)도 여기서 한 번만 기록합니다. */
export function Screen({
  step,
  title,
  description,
  back,
  showArchive = true,
  footer,
  children,
}: ScreenProps) {
  const router = useRouter();
  const { hydrated } = useApp();

  useEffect(() => {
    if (hydrated) trackEvent("step_viewed", { step });
  }, [hydrated, step]);

  return (
    <main className="flex min-h-dvh flex-col px-6 pb-8 pt-3">
      <header className="flex h-11 items-center justify-between">
        {back ? (
          <button
            type="button"
            aria-label="뒤로"
            className="-ml-2 p-2"
            onClick={() => router.push(back)}
          >
            <ChevronLeft size={22} />
          </button>
        ) : (
          <Link href="/" className="text-sm">
            살까 말까
          </Link>
        )}
        {showArchive && (
          <Link href="/archive" className="text-sm text-mono-secondary">
            보관함
          </Link>
        )}
      </header>

      {hydrated ? (
        <div className="flex flex-1 animate-fade-up flex-col">
          {title && (
            <h1 className="mt-6 whitespace-pre-line text-2xl leading-snug font-semibold">
              {title}
            </h1>
          )}
          {description && (
            <p className="mt-2 text-sm text-mono-secondary">{description}</p>
          )}
          <div className="mt-7 flex-1">{children}</div>
          {footer && <div className="mt-8 space-y-3">{footer}</div>}
        </div>
      ) : (
        <p className="m-auto text-sm text-mono-muted">불러오는 중…</p>
      )}
    </main>
  );
}
