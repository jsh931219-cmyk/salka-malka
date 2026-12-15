"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useApp } from "@/context/AppContext";

/** 등록한 물건 없이 중간 화면에 들어오면 등록 화면으로 보냅니다. */
export function useRequireDraft() {
  const router = useRouter();
  const app = useApp();
  const leaving = useRef(false); // 저장 직후 draft가 비는 것은 무시

  useEffect(() => {
    if (app.hydrated && !app.draft && !leaving.current) {
      router.replace("/register");
    }
  }, [app.hydrated, app.draft, router]);

  return { ...app, leaving };
}
