"use client";

/* eslint-disable @next/next/no-img-element -- 기기 안 data URL 미리보기와 작은 SVG 아이콘이에요. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CropSheet } from "@/components/CropSheet";
import { useApp } from "@/context/AppContext";
import { trackEvent, trackOnce } from "@/lib/analytics/tracker";
import { createUuid } from "@/lib/utils/id";
import {
  fileToResizedDataUrl,
  preloadBackgroundRemoval,
  removeImageBackgroundClient,
} from "@/lib/image/removeBackground";
import type { PriceOption } from "@/lib/ocr/parseProduct";
import { preloadOcr, readProduct } from "@/lib/ocr/readProduct";
import { formatKrw, parsePriceInput } from "@/lib/utils/format";

const MAX_PRICE = 100_000_000;
// 누끼가 끝나지 않으면 원본 이미지로 계속 진행합니다.
const CUTOUT_TIMEOUT_MS = 120_000;
const OCR_TIMEOUT_MS = 60_000;
const MANUAL = "이 캡처는 자동으로 읽기 어려워요. 직접 입력해 주세요.";

/** input: 직접 입력 / reading: 인식 중 / done: 인식 완료(읽기) / editing: 정보 수정 */
type Mode = "input" | "reading" | "done" | "editing";

const COPY: Record<Mode, [string, string]> = {
  input: ["무엇이 사고 싶어요?", "상품 캡처 한 장이면 이름과 가격을 읽어 드려요."],
  reading: ["상품 정보를 읽고 있어요", "이미지에서 상품명과 가격을 찾고 있어요."],
  done: ["상품 정보를 확인해 주세요", "자동으로 입력했어요. 필요하면 수정할 수 있어요."],
  editing: ["상품 정보를 수정해 주세요", "실제 구매하려는 상품명과 가격을 입력해 주세요."],
};

// 사진을 이만큼(밀리초) 누르고 있으면 크롭 화면이 열려요.
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 10; // 이만큼(px) 넘게 움직이면 누르기로 보지 않아요.

const FIELD = "flex h-[50px] items-center justify-between gap-2 rounded-xl px-3.5";
const INPUT =
  "min-w-0 flex-1 bg-transparent text-base text-[#1a1a1a] outline-none focus-visible:outline-none placeholder:text-[#999]";
const SMALL_BUTTON =
  "h-8 w-16 shrink-0 rounded-[9px] border border-[#dbdbdb] text-[13px] text-[#262626]";

function LoadingDots() {
  return (
    <span className="relative h-5 w-9 shrink-0" aria-hidden>
      <img src="/figma/loading-dots-a.svg" alt="" width={36} height={20} className="loading-a absolute" />
      <img src="/figma/loading-dots-b.svg" alt="" width={36} height={20} className="loading-b absolute" />
    </span>
  );
}

export default function RegisterOcrPage() {
  const router = useRouter();
  const { hydrated, draft, setDraftItem } = useApp();
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  const [original, setOriginal] = useState<string | null>(null);
  const [cutout, setCutout] = useState<string | null>(null);
  const [useCutout, setUseCutout] = useState(true);
  const [removing, setRemoving] = useState(false);
  const [mode, setMode] = useState<Mode>("input");
  const [notice, setNotice] = useState("");
  const [backup, setBackup] = useState({ name: "", price: 0 });
  const [recognized, setRecognized] = useState(false);
  const [options, setOptions] = useState<PriceOption[]>([]);
  const uploadId = useRef(0); // 새 이미지를 올리면 이전 작업 결과는 버립니다.
  const cropId = useRef(0); // 크롭하면 그 전에 시작한 누끼 결과는 버립니다.
  const [source, setSource] = useState<string | null>(null); // 누끼 모델에 넣은 큰 이미지(크롭의 바탕)
  const [cropping, setCropping] = useState(false);
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  const pressed = useRef(false); // 꾹 눌러 크롭을 연 직후의 클릭은 파일 선택으로 이어지지 않게 해요.
  const restored = useRef(false);

  // 캡처를 고르는 동안 OCR 엔진과 누끼 모델을 미리 준비해요.
  useEffect(() => {
    preloadOcr();
    preloadBackgroundRemoval();
  }, []);

  useEffect(() => {
    if (!hydrated || restored.current) return;
    restored.current = true;
    if (!draft) return;
    setName(draft.name);
    setPrice(draft.price);
    if (draft.bgRemoved) setCutout(draft.imageUrl);
    else setOriginal(draft.imageUrl);
    if (draft.recognizedByAi) {
      setRecognized(true);
      setMode("done");
    }
  }, [hydrated, draft]);

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const current = ++uploadId.current;
    const cropAt = ++cropId.current;
    setSource(null);
    setNotice("");
    setCutout(null);
    setUseCutout(true);
    setRecognized(false);
    setOptions([]);
    setName("");
    setPrice(0);
    setMode("input");

    let preview: string;
    let forCutout: string;
    try {
      preview = await fileToResizedDataUrl(file, 600);
      forCutout = await fileToResizedDataUrl(file, 1200);
    } catch {
      setNotice("이미지를 열 수 없어요. PNG나 JPG로 올려 주세요.");
      return;
    }
    if (current !== uploadId.current) return;
    setOriginal(preview);
    setSource(forCutout);
    setRemoving(true);
    setMode("reading");

    const timeout = new Promise<null>((resolve) => setTimeout(resolve, CUTOUT_TIMEOUT_MS, null));
    void Promise.race([removeImageBackgroundClient(forCutout), timeout]).then((result) => {
      if (current !== uploadId.current || cropAt !== cropId.current) return;
      setCutout(result);
      setRemoving(false);
      trackEvent("item_image_processed", { bgRemoved: result !== null });
    });

    try {
      // 누끼 처리 전의 원본 캡처에서 읽습니다.
      const reading = await Promise.race([
        readProduct(file),
        new Promise<never>((_, reject) => setTimeout(reject, OCR_TIMEOUT_MS, new Error("timeout"))),
      ]);
      if (current !== uploadId.current) return;
      const found = Boolean(reading.name || reading.price);
      const complete = Boolean(reading.name && reading.price) && !reading.needsCheck;
      setName(reading.name ?? "");
      setPrice(reading.price ?? 0);
      setOptions(reading.options);
      setRecognized(found);
      // 확실할 때만 잠그고, 아니면 바로 고칠 수 있게 둡니다.
      setMode(complete ? "done" : "input");
      if (!complete) {
        setNotice(
          found || reading.options.length > 0
            ? "확인이 필요해요. 틀린 곳은 고치고 빈 곳은 입력해 주세요."
            : MANUAL
        );
      }
      trackEvent("item_ocr_read", { success: found, needsCheck: !complete });
    } catch (error) {
      console.warn("[OCR] failed:", error);
      if (current === uploadId.current) {
        setNotice(MANUAL);
        setMode("input");
      }
    }
  }

  const image = (useCutout && cutout) || original || cutout;

  // 크롭한 부분으로 배경을 다시 지워요. 이름·가격 인식은 그대로 두고, 끝나기 전에는 크롭한 사진을 먼저 보여줘요.
  function applyCrop(cropped: string) {
    setCropping(false);
    const current = uploadId.current;
    const cropAt = ++cropId.current;
    setSource(cropped);
    setOriginal(cropped);
    setCutout(null);
    setUseCutout(true);
    setRemoving(true);
    trackEvent("item_image_cropped");
    const timeout = new Promise<null>((resolve) => setTimeout(resolve, CUTOUT_TIMEOUT_MS, null));
    void Promise.race([removeImageBackgroundClient(cropped), timeout]).then((result) => {
      if (current !== uploadId.current || cropAt !== cropId.current) return;
      setCutout(result);
      setRemoving(false);
      trackEvent("item_image_processed", { bgRemoved: result !== null });
    });
  }

  function startPress(event: React.PointerEvent) {
    if (!image || reading || event.button > 0) return;
    pressed.current = false;
    const { clientX: x, clientY: y } = event;
    window.clearTimeout(press.current?.timer);
    press.current = {
      x,
      y,
      timer: window.setTimeout(() => {
        press.current = null;
        pressed.current = true;
        setCropping(true);
      }, LONG_PRESS_MS),
    };
  }
  function movePress(event: React.PointerEvent) {
    const p = press.current;
    if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > LONG_PRESS_SLOP) cancelPress();
  }
  function cancelPress() {
    window.clearTimeout(press.current?.timer);
    press.current = null;
  }
  const valid = name.trim().length > 0 && price > 0 && price <= MAX_PRICE;
  const reading = mode === "reading";
  const readOnly = mode === "done";
  const [title, description] = COPY[mode];
  const fieldStyle = readOnly ? "bg-[#f6f6f6]" : "border border-[#e3e3e3] bg-white";
  const removingText = "배경을 지우는 중… 처음엔 시간이 걸려요";
  const status = reading
    ? "이미지 분석 중 · 자동 인식"
    : mode === "done"
      ? removing
        ? `자동 인식 완료 · ${removingText}`
        : "자동 인식 완료"
      : mode === "editing"
        ? "수정한 내용을 저장해 주세요."
        : notice
          ? `${notice}${removing ? " (배경 지우는 중…)" : ""}`
          : removing
            ? removingText
            : "이미지 없이 직접 입력할 수도 있어요.";

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || reading || (removing && mode !== "editing")) return;
    if (mode === "editing") {
      setMode("done");
      return;
    }
    uploadId.current++;
    // 같은 물건을 다시 제출하면 같은 상품으로 보고, 새 상품일 때만 새 ID를 줍니다.
    const sameItem = Boolean(draft && draft.name === name.trim() && draft.price === price);
    const productId = (sameItem && draft?.productId) || createUuid();
    setDraftItem({
      name: name.trim(),
      price,
      imageUrl: image,
      bgRemoved: image !== null && image === cutout,
      recognizedByAi: recognized,
      productId,
      // 같은 물건을 다시 올리는 경우에는 골라 둔 고민을 남겨요.
      ...(draft && draft.name === name.trim() && draft.price === price
        ? { concern: draft.concern, concernPick: draft.concernPick }
        : {}),
    });
    trackEvent("item_registered", { price, hasImage: Boolean(image), recognized });
    trackOnce("product_registered", productId, { product_id: productId, price });
    router.push("/scale");
  }

  return (
    <main className="flex min-h-dvh flex-col px-6 pb-7 pt-5">
      <header className="flex h-11 items-center justify-between">
        <Link href="/" className="text-[15px] leading-[21px] text-[#1a1a1a]">
          살까 말까
        </Link>
        <Link href="/archive" className="text-sm leading-5 text-[#6b6b6b]">
          보관함
        </Link>
      </header>

      {hydrated ? (
        <form onSubmit={submit} className="flex flex-1 animate-fade-up flex-col">
          <div className="mt-6 min-h-[68px]">
            <h1 className="text-[25px] leading-[35px] text-[#1a1a1a] font-semibold">{title}</h1>
            <p className="mt-1.5 text-sm leading-5 text-[#6b6b6b]">{description}</p>
          </div>

          <label
            onPointerDown={startPress}
            onPointerMove={movePress}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onContextMenu={(e) => image && e.preventDefault()}
            onClick={(e) => {
              if (pressed.current) {
                pressed.current = false;
                e.preventDefault();
              }
            }}
            className="relative mx-auto mt-[18px] flex aspect-square w-full max-w-[280px] shrink-0 cursor-pointer select-none flex-col items-center justify-center gap-2 overflow-hidden rounded-[22px] bg-[#f6f6f6] [-webkit-touch-callout:none] focus-within:ring-2 focus-within:ring-[#1a1a1a]">
            {image ? (
              <img
                src={image}
                alt="올린 이미지"
                draggable={false}
                // 여백을 잘라낸 누끼 이미지는 긴 변이 상자의 85%(280px 상자에서 238px)가 되게 보여줍니다.
                className={`object-contain ${image === cutout ? "size-[85%]" : "size-[88%]"}`}
              />
            ) : (
              <>
                <img src="/figma/image-plus.svg" alt="" width={30} height={30} />
                <span className="text-[15px] leading-[21px] text-[#1a1a1a]">
                  상품 캡처 올리기
                </span>
                <span className="text-xs leading-[17px] text-[#6e6e6e]">이름 · 가격 자동 입력</span>
              </>
            )}
            {image && !reading && (
              <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/85 px-2.5 py-[3px] text-[11px] leading-4 text-[#6e6e6e]">
                사진이 마음에 들지 않으면 꾹 눌러 크롭하세요
              </span>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="상품 캡처 올리기"
              onChange={handleFile}
            />
          </label>

          <div className="relative mt-3.5 flex min-h-6 items-center justify-between gap-2 text-xs leading-[17px]">
            <p
              aria-live="polite"
              className={mode === "done" ? "text-[#1f6e4a]" : "text-[#6e6e6e]"}
            >
              {status}
            </p>
            {mode === "done" && (
              <button
                type="button"
                className={`${SMALL_BUTTON} absolute -top-0.5 right-0`}
                onClick={() => {
                  setBackup({ name, price });
                  setMode("editing");
                }}
              >
                수정
              </button>
            )}
            {mode === "editing" && (
              <button
                type="button"
                className={`${SMALL_BUTTON} absolute -top-0.5 right-0`}
                onClick={() => {
                  setName(backup.name);
                  setPrice(backup.price);
                  setMode("done");
                }}
              >
                취소
              </button>
            )}
            {/* 배경이 잘못 지워졌을 때를 위해 원본으로 바꿀 수 있게 둡니다. */}
            {mode === "input" && cutout && original && (
              <button type="button" className="text-[#666]" onClick={() => setUseCutout((v) => !v)}>
                {useCutout ? "원본 보기" : "배경 지운 것 보기"}
              </button>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] leading-[19px] text-[#404040]">상품명</span>
              <span
                className={`${FIELD} ${
                  reading
                    ? "bg-[#f5f5f5]"
                    : mode === "editing"
                      ? "border border-[#dbdbdb] focus-within:border-[1.5px] focus-within:border-[#262626]"
                      : `${fieldStyle} focus-within:border-[#262626]`
                }`}
              >
                <input
                  className={INPUT}
                  value={reading ? "" : name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={reading ? "정보 인식 중…" : "상품명을 입력해 주세요"}
                  disabled={reading}
                  readOnly={readOnly}
                  maxLength={60}
                />
                {reading && <LoadingDots />}
              </span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] leading-[19px] text-[#404040]">가격</span>
              <span
                className={`${FIELD} ${
                  reading
                    ? "bg-[#f5f5f5]"
                    : mode === "editing"
                      ? "border border-[#dbdbdb] focus-within:border-[1.5px] focus-within:border-[#262626]"
                      : `${fieldStyle} focus-within:border-[#262626]`
                }`}
              >
                <input
                  className={INPUT}
                  value={reading || !price ? "" : formatKrw(price).replace("원", "")}
                  onChange={(e) => setPrice(parsePriceInput(e.target.value))}
                  placeholder={reading ? "정보 인식 중…" : "가격을 입력해 주세요"}
                  disabled={reading}
                  readOnly={readOnly}
                  inputMode="numeric"
                />
                {reading ? (
                  <LoadingDots />
                ) : (
                  <span className="text-sm text-[#595959]">원</span>
                )}
              </span>
            </label>
          </div>
          {(mode === "input" || mode === "editing") && options.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="캡처에서 읽은 가격">
              {options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={price === option.value}
                  onClick={() => setPrice(option.value)}
                  className={`h-8 rounded-[9px] border px-2.5 text-[13px] ${
                    price === option.value
                      ? "border-[#262626] text-[#1a1a1a]"
                      : "border-[#dbdbdb] text-[#595959]"
                  }`}
                >
                  {option.label} {formatKrw(option.value)}
                </button>
              ))}
            </div>
          )}
          {price > MAX_PRICE && <p className="mt-1 text-xs">1억 원까지 입력할 수 있어요.</p>}

          <p className="mt-4 text-xs leading-[17px] text-[#757575]">
            이미지는 이 기기 안에서만 읽어요. 외부 AI 서버로 보내지 않아요.
          </p>

          <div className="mt-auto pt-6">
            <button
              type="submit"
              disabled={!valid || reading || (removing && mode !== "editing")}
              className="h-14 w-full rounded-2xl bg-[#121212] text-base text-white disabled:cursor-not-allowed disabled:bg-[#d9d9d9] disabled:text-[#6e6e6e]"
            >
              {reading ? "정보 인식 중…" : mode === "editing" ? "수정 완료" : "다른 선택과 비교하기"}
            </button>
          </div>
        </form>
      ) : (
        <p className="m-auto text-sm text-mono-muted">불러오는 중…</p>
      )}
      {cropping && (source ?? original ?? image) && (
        <CropSheet
          src={(source ?? original ?? image) as string}
          onCancel={() => setCropping(false)}
          onDone={applyCrop}
        />
      )}
    </main>
  );
}
