"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics/tracker";
import { Field, FlowScreen, InfoCard, ItemSummary } from "@/components/Flow";
import { formatMonthDay } from "@/lib/utils/format";
import type { WishItem } from "@/types";
import { formatConcerns } from "@/lib/constants/concerns";

/** 결정 저장 뒤의 안내 화면 (리마인드 설정 완료 / 알림 없이 보관 / 결정 기록) */
export function ResultStep({ item }: { item: WishItem }) {
  const router = useRouter();
  useEffect(() => {
    trackEvent("result_viewed", {
      item_id: item.id,
      product_id: item.productId ?? item.id,
      status: item.status,
    });
  }, [item.id, item.productId, item.status]);

  const thinking = item.status === "thinking";
  const reminded = thinking && Boolean(item.revisitAt) && !item.revisitEmailSent;
  const [title, description] = reminded
    ? [
        `${item.revisitDays}일 뒤 다시 만나요!`,
        "오늘의 고민을 기억해 둘게요. 그때도 여전히 갖고 싶은지 함께 확인해 봐요.",
      ]
    : thinking
      ? ["오늘의 고민을 저장했어요.", "언제든 보관함에서 다시 확인할 수 있어요."]
      : [
          "오늘의 결정을 기록했어요.",
          "충분히 고민한 뒤 내린 선택을 보관함에서 확인할 수 있어요.",
        ];

  return (
    <FlowScreen
      step="decide"
      onBack={() => router.push("/")}
      title={title}
      description={description}
      footer={
        <>
          {thinking && (
            <button type="button" className="flow-outline" onClick={() => router.push(`/card?id=${item.id}`)}>
              고민 카드 이미지로 저장
            </button>
          )}
          <button type="button" className="flow-primary" onClick={() => router.push("/archive")}>
            보관함으로 가기
          </button>
        </>
      }
    >
      <ItemSummary item={item} className={reminded ? "mt-[34px]" : "mt-6"} />
      {thinking && (item.concern || reminded) && (
        <InfoCard className={`mt-6 ${reminded ? "min-h-[160px]" : "min-h-[100px]"}`}>
          {item.concern && <Field label="고민하는 이유" value={formatConcerns(item.concern)} />}
          {reminded && (
            <Field
              label="다시 물어보는 날"
              value={`${formatMonthDay(item.revisitAt!)} · 이메일`}
            />
          )}
        </InfoCard>
      )}
    </FlowScreen>
  );
}
