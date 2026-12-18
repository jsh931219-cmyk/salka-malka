"use client";

/* eslint-disable @next/next/no-img-element -- 기기 안 data URL 미리보기예요. */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CropSheet } from "@/components/CropSheet";
import { Screen } from "@/components/Screen";
import { useApp } from "@/context/AppContext";
import {
  bumpCounter,
  countOnce,
  queueImageUpload,
  setMark,
  trackEvent,
  trackOnce,
} from "@/lib/analytics/tracker";
import { isOcrEnabled } from "@/lib/config";
import RegisterOcrPage from "@/features/register-ocr/RegisterOcrPage";
import { fileToResizedDataUrl } from "@/lib/image/removeBackground";
import { createUuid } from "@/lib/utils/id";
import { formatKrw, parsePriceInput } from "@/lib/utils/format";

const MAX_PRICE = 100_000_000;
const MAX_FILE_MB = 20;

/** V1 테스트: 상품명과 가격을 직접 입력하고, 사진은 정사각형으로 크롭해 올립니다. (OCR 등록 화면은 features/register-ocr에 보존) */
export default function RegisterPage() {
  if (isOcrEnabled()) return <RegisterOcrPage />;
  return <ManualRegister />;
}

function ManualRegister() {
  const router = useRouter();
  const { hydrated, draft, items, setDraftItem } = useApp();
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  const [image, setImage] = useState<string | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const restored = useRef(false);
  const mountedAt = useRef(Date.now());
  const focusValue = useRef("");
  const fieldEdits = useRef(0);

  useEffect(() => {
    if (!hydrated || restored.current) return;
    restored.current = true;
    if (!draft) return;
    setName(draft.name);
    setPrice(draft.price);
    setImage(draft.imageUrl);
  }, [hydrated, draft]);

  const valid = name.trim().length > 0 && price > 0 && price <= MAX_PRICE;

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setNotice("");
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setNotice(`${MAX_FILE_MB}MB 이하 이미지를 올려 주세요.`);
      trackEvent("image_error", { reason: "too_large", size_kb: Math.round(file.size / 1024) });
      return;
    }
    try {
      const url = await fileToResizedDataUrl(file, 1600, "image/jpeg");
      trackEvent("image_attached", {
        size_kb: Math.round(file.size / 1024),
        mime: file.type,
        replacing: Boolean(image),
      });
      setCropSrc(url);
    } catch {
      setNotice("이미지를 열 수 없어요. PNG나 JPG로 올려 주세요.");
      trackEvent("image_error", { reason: "open_failed", mime: file.type });
    }
  }

  function trackFieldBlur(field: "name" | "price", value: string) {
    if (value === focusValue.current) return;
    fieldEdits.current += 1;
    trackEvent("product_field_edited", {
      field,
      edits_in_form: fieldEdits.current,
      length: value.length, // 입력 내용은 등록 시점에 한 번만 기록해요.
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) {
      const reason = !name.trim() ? "empty_name" : price <= 0 ? "empty_price" : "price_too_high";
      trackEvent("input_error", { field: reason.endsWith("name") ? "name" : "price", reason });
      trackEvent("registration_failed", { reason });
      return;
    }
    const trimmed = name.trim();
    // 아직 결정하지 않은 상품(draft)이 있으면 같은 상품을 고치는 것으로 봅니다.
    const productId = draft?.productId ?? createUuid();
    const isNew = !draft?.productId;
    const imageChanged = (draft?.imageUrl ?? null) !== image;

    setDraftItem({
      name: trimmed,
      price,
      imageUrl: image,
      bgRemoved: false,
      productId,
      ...(draft && draft.name === trimmed && draft.price === price
        ? { scaleRounds: draft.scaleRounds, concern: draft.concern, concernPick: draft.concernPick }
        : {}),
    });
    trackEvent("item_registered", { price, hasImage: Boolean(image) });

    if (image && (isNew || imageChanged)) queueImageUpload(productId, image);

    if (isNew) {
      setMark("product_registered", productId);
      const repeat = items.find(
        (i) => i.name.trim().toLowerCase() === trimmed.toLowerCase() && i.price === price
      );
      trackOnce("product_registered", productId, {
        product_id: productId,
        product_name: trimmed,
        price,
        has_image: Boolean(image),
        registration_seq: countOnce("product_registered") + 1,
        time_on_register_ms: Date.now() - mountedAt.current,
        form_edits: fieldEdits.current,
        is_repeat_product: Boolean(repeat), // 이미 결정한 상품과 같은 이름·가격
        repeat_of_item_id: repeat?.id ?? null,
      });
    } else {
      const changed = [
        draft?.name !== trimmed ? "name" : null,
        draft?.price !== price ? "price" : null,
        imageChanged ? "image" : null,
      ].filter(Boolean);
      if (changed.length > 0) {
        trackEvent("product_edited", {
          product_id: productId,
          changed_fields: changed,
          product_name: trimmed,
          price,
          has_image: Boolean(image),
          edit_count: bumpCounter("product_edit", productId),
        });
      }
    }
    router.push("/scale");
  }

  const inputWrap = "field";
  return (
    <>
      <Screen
        step="register"
        title="무엇이 사고 싶어요?"
        description="상품명과 가격을 입력해 주세요."
        back="/"
      >
        <form onSubmit={submit} className="flex h-full flex-col justify-between gap-8">
          <div className="flex flex-col gap-4">
            {/* 기존 등록 화면의 정사각형 이미지 영역. 올린 뒤 직접 크롭하면 둥근 정사각형으로 보여요. */}
            <label
              className="relative mx-auto flex aspect-square w-full max-w-[160px] shrink-0 cursor-pointer select-none flex-col items-center justify-center gap-2 overflow-hidden rounded-[22px] bg-[#f6f6f6] focus-within:ring-2 focus-within:ring-[#1a1a1a]"
              data-track="상품 사진 올리기"
            >
              {image ? (
                <img src={image} alt="크롭한 상품 사진" draggable={false} className="size-full object-cover" />
              ) : (
                <>
                  <img src="/figma/image-plus.svg" alt="" width={30} height={30} />
                  <span className="text-[15px] leading-[21px] text-[#1a1a1a]">상품 사진 올리기</span>
                  <span className="text-xs leading-[17px] text-[#6e6e6e]">선택 사항 · 직접 크롭해요</span>
                </>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                aria-label="상품 사진 올리기"
                onChange={handleFile}
              />
            </label>
            <div className="-mt-2 flex min-h-5 items-center justify-between text-xs leading-[17px] text-[#6e6e6e]">
              <p aria-live="polite">
                {notice || (image ? "저울에 이 사진이 올라가요. 눌러서 바꿀 수 있어요." : "사진 없이 입력해도 돼요.")}
              </p>
              {image && (
                <button
                  type="button"
                  className="shrink-0 underline"
                  onClick={() => {
                    setImage(null);
                    trackEvent("image_removed");
                  }}
                >
                  사진 지우기
                </button>
              )}
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] leading-[19px] text-[#404040]">상품명</span>
              <input
                className={inputWrap}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onFocus={(e) => (focusValue.current = e.target.value)}
                onBlur={(e) => trackFieldBlur("name", e.target.value)}
                placeholder="상품명을 입력해 주세요"
                maxLength={60}
                autoComplete="off"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] leading-[19px] text-[#404040]">가격</span>
              <span className="flex items-center gap-2">
                <input
                  className={inputWrap}
                  value={price ? formatKrw(price).replace("원", "") : ""}
                  onChange={(e) => setPrice(parsePriceInput(e.target.value))}
                  onFocus={(e) => (focusValue.current = e.target.value)}
                  onBlur={(e) => trackFieldBlur("price", e.target.value)}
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
      {cropSrc && (
        <CropSheet
          square
          src={cropSrc}
          onCancel={() => {
            setCropSrc(null);
            trackEvent("image_crop_cancelled");
          }}
          onDone={(cropped) => {
            setImage(cropped);
            setCropSrc(null);
            trackEvent("image_cropped", { out_kb: Math.round((cropped.length * 3) / 4 / 1024) });
          }}
        />
      )}
    </>
  );
}
