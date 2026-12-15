"use client";

/* eslint-disable @next/next/no-img-element -- 기기 안에서 만든 이미지 미리보기예요. */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FlowScreen } from "@/components/Flow";
import { useApp } from "@/context/AppContext";
import { renderConcernCard, saveCardImage } from "@/lib/image/concernCard";

/** 고민 카드 미리보기와 PNG 저장 (/card?id=…) */
export default function CardPage() {
  const router = useRouter();
  const { hydrated, items } = useApp();
  const [id, setId] = useState<string | null>(null);
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  const [message, setMessage] = useState("");
  const item = items.find((i) => i.id === id);

  useEffect(() => {
    setId(new URLSearchParams(window.location.search).get("id"));
  }, []);

  useEffect(() => {
    if (!item) return;
    let url = "";
    let cancelled = false;
    void renderConcernCard(item).then((blob) => {
      if (cancelled) return;
      if (!blob) {
        setMessage("카드를 만들지 못했어요.");
        return;
      }
      url = URL.createObjectURL(blob);
      setCard({ blob, url });
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [item]);

  return (
    <FlowScreen
      step="archive"
      onBack={() => router.push("/archive")}
      title="고민 카드"
      description="이미지를 저장해도 이메일은 발송되지 않아요."
      footer={
        <>
          {message && (
            <p aria-live="polite" className="text-center text-sm">
              {message}
            </p>
          )}
          <button
            type="button"
            className="flow-primary"
            disabled={!card || !item}
            onClick={async () => {
              setMessage("");
              if (card && item && !(await saveCardImage(card.blob, item.name))) {
                setMessage("이미지를 저장하지 못했어요. 다시 시도해 주세요.");
              }
            }}
          >
            PNG 이미지로 저장
          </button>
          <button type="button" className="flow-outline" onClick={() => router.push("/archive")}>
            보관함으로 가기
          </button>
        </>
      }
    >
      {card && item ? (
        <img
          src={card.url}
          alt={`${item.name} 고민 카드`}
          className="-mt-4 w-full rounded-2xl border border-[#e3e3e3]"
        />
      ) : (
        <p className="py-10 text-center text-sm text-mono-muted">
          {hydrated && id !== null && !item ? "카드를 찾을 수 없어요." : "카드를 만들고 있어요…"}
        </p>
      )}
    </FlowScreen>
  );
}
