"use client";

/* eslint-disable @next/next/no-img-element -- 기기 안 data URL이라 next/image가 필요 없어요. */
import { useRef, useState } from "react";

/** 이미지 안의 영역. 이미지 크기에 대한 비율(0~1)이라 화면 크기가 바뀌어도 그대로예요. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Drag = "move" | "nw" | "ne" | "sw" | "se";

const MIN = 0.1; // 한 변의 최소 크기(이미지의 10%)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 업로드한 사진에서 쓸 부분만 고르는 전체 화면 시트. 자른 이미지는 원본 해상도 그대로 돌려줘요. */
export function CropSheet({
  src,
  onCancel,
  onDone,
  square = false,
}: {
  src: string;
  onCancel: () => void;
  onDone: (cropped: string) => void;
  /** true면 크롭 영역이 늘 정사각형이고, 결과는 640px 이하 JPEG로 돌려줘요(V1 테스트용). */
  square?: boolean;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [box, setBox] = useState<Box>({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
  const drag = useRef<{ mode: Drag; start: Box; px: number; py: number } | null>(null);

  function begin(event: React.PointerEvent, mode: Drag) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode, start: box, px: event.clientX, py: event.clientY };
  }

  function move(event: React.PointerEvent) {
    const d = drag.current;
    const rect = imgRef.current?.getBoundingClientRect();
    if (!d || !rect) return;
    const dx = (event.clientX - d.px) / rect.width;
    const dy = (event.clientY - d.py) / rect.height;
    const s = d.start;
    if (square && d.mode !== "move") {
      // 정사각형 유지: 반대쪽 모서리를 고정하고, 포인터가 가리키는 방향으로 한 변을 정해요.
      const W = rect.width;
      const H = rect.height;
      const goW = d.mode.includes("w");
      const goN = d.mode.includes("n");
      const ax = (goW ? s.x + s.w : s.x) * W; // 고정 모서리(px)
      const ay = (goN ? s.y + s.h : s.y) * H;
      const px = (goW ? s.x : s.x + s.w) * W + dx * W; // 포인터가 가리키는 모서리(px)
      const py = (goN ? s.y : s.y + s.h) * H + dy * H;
      const maxSide = Math.min(goW ? ax : W - ax, goN ? ay : H - ay);
      const side = clamp(Math.max(Math.abs(px - ax), Math.abs(py - ay)), MIN * Math.min(W, H), maxSide);
      const left = goW ? ax - side : ax;
      const top = goN ? ay - side : ay;
      setBox({ x: left / W, y: top / H, w: side / W, h: side / H });
      return;
    }
    if (d.mode === "move") {
      setBox({ ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) });
      return;
    }
    // 모서리를 잡으면 반대쪽 모서리는 고정하고 크기를 바꿔요.
    let x1 = s.x;
    let y1 = s.y;
    let x2 = s.x + s.w;
    let y2 = s.y + s.h;
    if (d.mode.includes("w")) x1 = clamp(x1 + dx, 0, x2 - MIN);
    else x2 = clamp(x2 + dx, x1 + MIN, 1);
    if (d.mode.includes("n")) y1 = clamp(y1 + dy, 0, y2 - MIN);
    else y2 = clamp(y2 + dy, y1 + MIN, 1);
    setBox({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
  }

  function end() {
    drag.current = null;
  }

  function confirm() {
    const img = imgRef.current;
    if (!img) return;
    const sx = Math.round(box.x * img.naturalWidth);
    const sy = Math.round(box.y * img.naturalHeight);
    let sw = Math.max(1, Math.round(box.w * img.naturalWidth));
    let sh = Math.max(1, Math.round(box.h * img.naturalHeight));
    if (square) {
      // 반올림 오차로 비율이 틀어지지 않게 한 변으로 맞춰요.
      const side = Math.min(sw, sh, img.naturalWidth - sx, img.naturalHeight - sy);
      sw = sh = Math.max(1, side);
    }
    const canvas = document.createElement("canvas");
    const out = square ? Math.min(640, sw) : sw;
    canvas.width = out;
    canvas.height = square ? out : sh;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (square) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    onDone(square ? canvas.toDataURL("image/jpeg", 0.85) : canvas.toDataURL("image/png"));
  }

  const handle = "absolute size-7 touch-none";
  const corner = (mode: Drag, pos: string) => (
    <span
      key={mode}
      data-crop-handle={mode}
      onPointerDown={(e) => begin(e, mode)}
      className={`${handle} ${pos}`}
    >
      <span className="absolute inset-2 rounded-[3px] border-2 border-white bg-[#131313]" />
    </span>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="사진 크롭"
      className="fixed inset-0 z-50 mx-auto flex max-w-[430px] flex-col bg-white px-6 pb-[30px] pt-5"
    >
      <header className="flex h-11 items-center">
        <h2 className="text-[15px] leading-[21px] text-[#1a1a1a] font-semibold">사진 크롭</h2>
      </header>
      <p className="mt-2 text-sm leading-5 text-[#6b6b6b]">
        {square
          ? "남기고 싶은 부분만 정사각형으로 맞춰 주세요."
          : "남기고 싶은 부분만 네모로 맞춰 주세요. 그 부분으로 배경을 다시 지워요."}
      </p>

      <div className="flex min-h-0 flex-1 items-center justify-center py-4">
        <div
          className="inline-block max-h-full max-w-full select-none overflow-hidden p-3.5"
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        >
          <div className="relative">
          <img
            ref={imgRef}
            src={src}
            alt="크롭할 사진"
            onLoad={(e) => {
              if (!square) return;
              // 사진 한가운데에 정사각형을 먼저 잡아 줘요.
              const { width, height } = e.currentTarget;
              const side = Math.min(width, height) * 0.84;
              setBox({
                x: (width - side) / 2 / width,
                y: (height - side) / 2 / height,
                w: side / width,
                h: side / height,
              });
            }}
            draggable={false}
            className="block max-h-[calc(100dvh-250px)] max-w-full select-none object-contain [-webkit-touch-callout:none]"
          />
          <div
            data-crop-box
            onPointerDown={(e) => begin(e, "move")}
            className="absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]"
            style={{
              left: `${box.x * 100}%`,
              top: `${box.y * 100}%`,
              width: `${box.w * 100}%`,
              height: `${box.h * 100}%`,
            }}
          >
            {corner("nw", "-left-3.5 -top-3.5")}
            {corner("ne", "-right-3.5 -top-3.5")}
            {corner("sw", "-bottom-3.5 -left-3.5")}
            {corner("se", "-bottom-3.5 -right-3.5")}
          </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <button type="button" className="flow-primary" onClick={confirm}>
          이 부분만 사용하기
        </button>
        <button type="button" className="flow-outline" onClick={onCancel}>
          취소
        </button>
      </div>
    </div>
  );
}
