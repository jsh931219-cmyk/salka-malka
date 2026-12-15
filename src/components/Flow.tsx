"use client";

/* eslint-disable @next/next/no-img-element -- 기기 안 data URL이라 next/image가 필요 없어요. */
import Link from "next/link";
import { useEffect } from "react";
import { Package } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { trackEvent } from "@/lib/analytics/tracker";
import { formatKrw } from "@/lib/utils/format";
import type { AnalyticsStep, RevisitIntervalDays } from "@/types";

/** 리디자인된 결정·리마인드 화면의 공통 틀 */
export function FlowScreen({
  step,
  onBack,
  title,
  description,
  footer,
  children,
}: {
  step: AnalyticsStep;
  onBack: () => void;
  title: string;
  description: string;
  footer: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { hydrated } = useApp();

  useEffect(() => {
    if (hydrated) trackEvent("step_viewed", { step });
  }, [hydrated, step]);

  return (
    <main className="flex min-h-dvh flex-col px-6 pb-[30px] pt-5">
      <header className="flex h-11 items-center justify-between">
        <button
          type="button"
          aria-label="뒤로"
          onClick={onBack}
          className="-ml-2 px-2 text-[25px] leading-[35px] text-[#1f1f1f]"
        >
          ‹
        </button>
        <Link href="/archive" className="text-sm leading-5 text-[#6b6b6b]">
          보관함
        </Link>
      </header>
      {hydrated ? (
        <div className="flex flex-1 animate-fade-up flex-col">
          <div className="mt-6 min-h-[108px]">
            <h1 className="whitespace-pre-line text-[26px] leading-[37px] text-[#141414] font-semibold">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-5 text-[#6e6e6e]">{description}</p>
          </div>
          {children}
          <div className="flow-footer mt-auto flex flex-col gap-3 pt-6">{footer}</div>
        </div>
      ) : (
        <p className="m-auto text-sm text-mono-muted">불러오는 중…</p>
      )}
    </main>
  );
}

export function ItemSummary({
  item,
  className = "",
}: {
  item: { name: string; price: number; imageUrl?: string | null };
  className?: string;
}) {
  return (
    <div
      className={`flex min-h-[100px] items-center gap-3.5 rounded-2xl bg-[#f7f7f7] px-3 ${className}`}
    >
      <span className="flex size-[76px] shrink-0 items-center justify-center">
        {item.imageUrl ? (
          <img src={item.imageUrl} alt={item.name} className="size-full object-contain" />
        ) : (
          <Package size={30} className="text-mono-muted" aria-hidden />
        )}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[17px] leading-6 text-[#1f1f1f]">{item.name}</p>
        <p className="mt-1 text-[15px] leading-[21px] text-[#666]">{formatKrw(item.price)}</p>
      </div>
    </div>
  );
}

export function InfoCard({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex flex-col gap-2 rounded-2xl bg-[#f6f6f6] px-4 py-3.5 ${className}`}>
      {children}
    </div>
  );
}

export function Field({ label, value }: { label: string; value: string }) {
  return (
    <>
      <p className="text-xs leading-[17px] text-[#737373]">{label}</p>
      <p className="whitespace-pre-line break-words text-base leading-[23px] text-[#1f1f1f]">{value}</p>
    </>
  );
}

const INTERVALS: RevisitIntervalDays[] = [1, 3, 7];

export function IntervalPicker({
  value,
  onChange,
}: {
  value: RevisitIntervalDays;
  onChange: (days: RevisitIntervalDays) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-[9px]" role="radiogroup" aria-label="다시 물어볼 때">
      {INTERVALS.map((days) => (
        <button
          key={days}
          type="button"
          role="radio"
          aria-checked={value === days}
          onClick={() => onChange(days)}
          className={`flex h-[82px] flex-col items-center justify-center gap-1 rounded-[14px] ${
            value === days ? "bg-[#141414] text-white" : "bg-[#f5f5f5]"
          }`}
        >
          <span className="text-[26px] leading-[37px]">{days}</span>
          <span
            className={`text-[13px] leading-[19px] ${value === days ? "" : "text-[#737373]"}`}
          >
            일 뒤
          </span>
        </button>
      ))}
    </div>
  );
}
