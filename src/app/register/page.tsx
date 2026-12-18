"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Screen } from "@/components/Screen";
import { useApp } from "@/context/AppContext";
import { trackEvent, trackOnce } from "@/lib/analytics/tracker";
import { isOcrEnabled } from "@/lib/config";
import RegisterOcrPage from "@/features/register-ocr/RegisterOcrPage";
import { createUuid } from "@/lib/utils/id";
import { formatKrw, parsePriceInput } from "@/lib/utils/format";

const MAX_PRICE = 100_000_000;

/** V1 테스트: 상품명과 가격을 직접 입력합니다. (OCR 등록 화면은 features/register-ocr에 보존) */
export default function RegisterPage() {
  if (isOcrEnabled()) return <RegisterOcrPage />;
  return <ManualRegister />;
}

function ManualRegister() {
  const router = useRouter();
  const { hydrated, draft, setDraftItem } = useApp();
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  const restored = useRef(false);

  useEffect(() => {
    if (!hydrated || restored.current) return;
    restored.current = true;
    if (!draft) return;
    setName(draft.name);
    setPrice(draft.price);
  }, [hydrated, draft]);

  const valid = name.trim().length > 0 && price > 0 && price <= MAX_PRICE;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const trimmed = name.trim();
    // 같은 물건을 다시 제출하면 같은 상품으로 보고, 새 상품일 때만 새 ID를 줍니다.
    const same = draft && draft.name === trimmed && draft.price === price;
    const productId = same && draft.productId ? draft.productId : createUuid();
    setDraftItem({
      name: trimmed,
      price,
      imageUrl: null,
      bgRemoved: false,
      productId,
      ...(same
        ? { scaleRounds: draft.scaleRounds, concern: draft.concern, concernPick: draft.concernPick }
        : {}),
    });
    trackEvent("item_registered", { price, hasImage: false });
    // 이름·이미지는 보내지 않고 가격과 상품 ID(익명)만 보냅니다.
    trackOnce("product_registered", productId, { product_id: productId, price });
    router.push("/scale");
  }

  return (
    <Screen
      step="register"
      title="무엇이 사고 싶어요?"
      description="상품명과 가격을 입력해 주세요."
      back="/"
    >
      <form onSubmit={submit} className="flex h-full flex-col justify-between gap-8">
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[19px] text-[#404040]">상품명</span>
            <input
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="상품명을 입력해 주세요"
              maxLength={60}
              autoComplete="off"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[19px] text-[#404040]">가격</span>
            <span className="flex items-center gap-2">
              <input
                className="field"
                value={price ? formatKrw(price).replace("원", "") : ""}
                onChange={(e) => setPrice(parsePriceInput(e.target.value))}
                placeholder="가격을 입력해 주세요"
                inputMode="numeric"
                autoComplete="off"
              />
              <span className="text-sm text-[#595959]">원</span>
            </span>
          </label>
          {price > MAX_PRICE && <p className="text-xs">1억 원까지 입력할 수 있어요.</p>}
        </div>
        <button type="submit" className="btn-primary" disabled={!valid}>
          다른 선택과 비교하기
        </button>
      </form>
    </Screen>
  );
}
