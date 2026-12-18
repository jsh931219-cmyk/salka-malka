"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Screen } from "@/components/Screen";
import { useApp } from "@/context/AppContext";
import { trackEvent, trackOnce } from "@/lib/analytics/tracker";
import { getUnitById } from "@/lib/constants/units";
import {
  DEFAULT_UNIT_IDS,
  sanitizeUnitIds,
  UNIT_CATALOG,
  UNIT_TIER_LABELS,
} from "@/lib/constants/units";
import type { UnitTier } from "@/types";

export default function UnitsPage() {
  const router = useRouter();
  const { hydrated, profile, updateSelectedUnits } = useApp();
  const [selected, setSelected] = useState<string[]>(DEFAULT_UNIT_IDS);

  useEffect(() => {
    if (hydrated && profile) setSelected(sanitizeUnitIds(profile.selectedUnitIds));
  }, [hydrated, profile]);

  function toggle(id: string) {
    const on = !selected.includes(id);
    trackEvent("unit_toggled", {
      unit_id: id,
      unit_name: getUnitById(id)?.name,
      selected: on,
      selected_count: selected.length + (on ? 1 : -1),
    });
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  return (
    <Screen
      step="onboarding_units"
      title="어떤 소비와 비교해 볼까요?"
      description="평소 자주 하거나 좋아하는 소비를 골라주세요. 사고 싶은 물건의 가격을 선택한 항목으로 환산해 드려요."
      back="/onboarding/name"
      footer={
        <button
          type="button"
          className="btn-primary"
          disabled={selected.length === 0}
          onClick={() => {
            updateSelectedUnits(selected);
            trackOnce("onboarding_completed", "user", { unit_count: selected.length });
            router.push("/register");
          }}
        >
          {selected.length}개 골랐어요
        </button>
      }
    >
      <div className="space-y-6">
        {(Object.keys(UNIT_TIER_LABELS) as UnitTier[]).map((tier) => (
          <section key={tier}>
            <h2 className="mb-2.5 text-xs text-mono-secondary font-semibold">
              {UNIT_TIER_LABELS[tier]}
            </h2>
            <div className="flex flex-wrap gap-2">
              {UNIT_CATALOG.filter((u) => u.tier === tier).map((unit) => {
                const on = selected.includes(unit.id);
                return (
                  <button
                    key={unit.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(unit.id)}
                    className={`rounded-full border px-4 py-2.5 text-sm transition ${
                      on
                        ? "border-mono-ink bg-mono-ink text-white"
                        : "border-mono-border bg-white"
                    }`}
                  >
                    {unit.name}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Screen>
  );
}
