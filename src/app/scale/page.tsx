"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Screen } from "@/components/Screen";
import { SilverScale } from "@/components/SilverScale";
import {
  bumpCounter,
  setMark,
  trackEvent,
  trackOnce,
} from "@/lib/analytics/tracker";
import { getUnitById } from "@/lib/constants/units";
import { useRequireDraft } from "@/lib/hooks";
import { buildScaleRounds } from "@/lib/utils/convert";
import { formatKrw } from "@/lib/utils/format";
import type { ScaleRoundChoice } from "@/types";

export default function ScalePage() {
  const router = useRouter();
  const { draft, profile, setDraftItem } = useRequireDraft();
  const [choices, setChoices] = useState<ScaleRoundChoice[]>([]);
  const [picked, setPicked] = useState<"item" | "alternative" | null>(null);
  const [stuck, setStuck] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fallback = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(fallback.current);
    },
    []
  );
  useEffect(() => router.prefetch("/decide"), [router]);

  const rounds = useMemo(
    () => (draft ? buildScaleRounds(draft.price, profile?.selectedUnitIds ?? []) : []),
    [draft, profile?.selectedUnitIds]
  );
  const round = rounds[choices.length];
  const productKey = draft ? (draft.productId ?? `${draft.name}:${draft.price}`) : null;

  const attempt = useRef(0);
  const attemptStart = useRef(0);
  const roundStart = useRef(0);

  // 저울질 진행: 화면에 들어올 때마다 한 번 (뒤로 갔다 다시 오면 진행 횟수가 늘어납니다)
  useEffect(() => {
    if (!productKey || !draft || rounds.length === 0 || attempt.current > 0) return;
    attempt.current = bumpCounter("weighing_attempt", productKey);
    attemptStart.current = Date.now();
    trackEvent("weighing_attempt_started", {
      product_id: productKey,
      attempt: attempt.current,
      rounds: rounds.length,
    });
    // 저울질 시작: 상품당 한 번
    trackOnce("weighing_started", productKey, {
      product_id: productKey,
      product_name: draft.name,
      price: draft.price,
      rounds: rounds.length,
      unit_ids: rounds.map((r) => r.alternativeUnitId),
    });
  }, [productKey, draft, rounds]);

  // 라운드가 화면에 보일 때마다
  useEffect(() => {
    if (!productKey || !round || attempt.current === 0) return;
    roundStart.current = Date.now();
    trackEvent("scale_round_viewed", {
      product_id: productKey,
      round: round.round,
      unit_id: round.alternativeUnitId,
      alternative_title: round.alternativeTitle,
      attempt: attempt.current,
    });
  }, [productKey, round]);

  function choose(winner: "item" | "alternative") {
    if (!draft || !round || picked) return;
    setPicked(winner);
    const choice: ScaleRoundChoice = {
      round: round.round,
      alternativeLabel: round.alternativeTitle,
      alternativeUnitId: round.alternativeUnitId,
      winner,
    };
    trackEvent("scale_round_chosen", {
      product_id: productKey,
      round: round.round,
      unit_id: round.alternativeUnitId,
      unit_name: getUnitById(round.alternativeUnitId)?.name ?? (round.alternativeUnitId === "minimum-wage-hours" ? "알바 시간" : round.alternativeUnitId),
      alternative_title: round.alternativeTitle,
      alternative_subtitle: round.alternativeSubtitle,
      item_price: draft.price,
      winner,
      response_ms: Date.now() - roundStart.current,
      attempt: attempt.current,
    });

    // 저울이 기우는 모습을 보여준 뒤 다음으로 넘어갑니다.
    timer.current = setTimeout(() => {
      const next = [...choices, choice];
      if (next.length === rounds.length) {
        setMark("weighing_completed", productKey ?? "unknown");
        trackOnce("weighing_completed", productKey ?? "unknown", {
          product_id: productKey,
          price: draft.price,
          rounds: rounds.length,
          item_wins: next.filter((c) => c.winner === "item").length,
          choices: next.map((c) => c.winner),
          duration_ms: Date.now() - attemptStart.current,
          attempt: attempt.current,
        });
        setDraftItem({ ...draft, scaleRounds: next });
        router.push("/decide");
        // 이동이 늦어지거나 실패해도 3/3에 갇히지 않게 직접 넘어갈 길을 냅니다.
        fallback.current = setTimeout(() => setStuck(true), 4000);
        return;
      }
      setChoices(next);
      setPicked(null);
    }, 800);
  }

  return (
    <Screen step="scale" back="/register">
      {draft && round && (
        <div className="text-center">
          <p className="text-sm text-mono-secondary">
            {choices.length + 1} / {rounds.length}
          </p>
          <h1 className="mt-2 text-2xl font-semibold">어느 쪽이 더 끌려요?</h1>

          <SilverScale
            className="mt-6"
            tilt={picked === "item" ? -1 : picked === "alternative" ? 1 : 0}
            leftImage={draft.imageUrl ?? "/units/item.svg"}
            leftIsCard={Boolean(draft.imageUrl)}
            rightImage={`/units/${round.alternativeUnitId}.svg`}
          />

          <div className="mt-6 grid grid-cols-2 gap-3">
            {(
              [
                ["item", draft.name, formatKrw(draft.price)],
                ["alternative", round.alternativeTitle, round.alternativeSubtitle],
              ] as const
            ).map(([side, title, subtitle]) => (
              <button
                key={`${round.round}-${side}`}
                type="button"
                disabled={picked !== null}
                onClick={() => choose(side)}
                className={`min-h-28 rounded-2xl border p-4 transition ${
                  picked === side ? "border-mono-ink bg-mono-subtle" : "border-mono-border"
                }`}
              >
                <span className="line-clamp-2 block">{title}</span>
                <span className="mt-1 block text-xs text-mono-secondary">{subtitle}</span>
              </button>
            ))}
          </div>
          {stuck && (
            <button
              type="button"
              className="btn-primary mt-4"
              onClick={() => window.location.assign("/decide")}
            >
              결과 화면으로 넘어가기
            </button>
          )}
        </div>
      )}
    </Screen>
  );
}
