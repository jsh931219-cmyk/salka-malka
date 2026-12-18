"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Screen } from "@/components/Screen";
import { useApp } from "@/context/AppContext";
import { trackEvent, trackOnce } from "@/lib/analytics/tracker";

export default function NamePage() {
  const router = useRouter();
  const { hydrated, profile, updateUserName } = useApp();
  const [name, setName] = useState("");

  useEffect(() => {
    if (hydrated && profile?.name) setName(profile.name);
  }, [hydrated, profile?.name]);

  // 온보딩 시작: 사용자당 한 번
  useEffect(() => {
    if (hydrated) trackOnce("onboarding_started", "user");
  }, [hydrated]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      trackEvent("input_error", { field: "nickname", reason: "empty" });
      return;
    }
    updateUserName(name);
    router.push("/onboarding/units");
  }

  return (
    <Screen step="onboarding_name" title="뭐라고 불러 드릴까요?" back="/">
      <form onSubmit={submit} className="flex h-full flex-col justify-between gap-8">
        <input
          className="field"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="이름 또는 별명"
          aria-label="이름"
          maxLength={20}
          autoComplete="nickname"
        />
        <button type="submit" className="btn-primary" disabled={!name.trim()}>
          다음
        </button>
      </form>
    </Screen>
  );
}
