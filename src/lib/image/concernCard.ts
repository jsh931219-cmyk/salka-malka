"use client";

import { formatKrw } from "@/lib/utils/format";
import type { WishItem } from "@/types";
import { splitConcerns } from "@/lib/constants/concerns";

const WIDTH = 1080;
const PAD = 72;
const FONT = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", sans-serif';

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/** 폭에 맞춰 줄을 나눕니다. 띄어쓰기가 없는 긴 글은 글자 단위로 자릅니다. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number) {
  const lines: string[] = [];
  let line = "";
  for (const char of text.replace(/\s+/g, " ").trim()) {
    if (ctx.measureText(line + char).width <= width) {
      line += char;
      continue;
    }
    const space = line.lastIndexOf(" ");
    lines.push(space > 0 && char !== " " ? line.slice(0, space) : line);
    line = (space > 0 && char !== " " ? line.slice(space + 1) : "") + char.trimStart();
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  return [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1].slice(0, -1)}…`];
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/** 고민 카드를 PNG로 그립니다. 미리보기와 저장에 같은 결과를 씁니다. */
export async function renderConcernCard(item: WishItem): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const rounds = item.scaleRounds ?? [];
  const sample = `살까 말까 저울 비교 고민 이유 ${item.name}${item.concern ?? ""}${rounds.map((r) => r.alternativeLabel).join("")}0123456789원년월일`;
  await Promise.all(
    [400, 500, 700].map((weight) => document.fonts.load(`${weight} 40px ${FONT}`, sample))
  ).catch(() => {});
  const image = item.imageUrl ? await loadImage(item.imageUrl) : null;

  // 줄 수에 따라 높이가 달라지므로 먼저 잽니다.
  const inner = WIDTH - PAD * 2;
  ctx.font = `700 52px ${FONT}`;
  const nameLines = wrap(ctx, item.name, inner, 2);
  ctx.font = `700 40px ${FONT}`;
  const concerns = splitConcerns(item.concern);
  const concernLines = concerns.flatMap((c) =>
    wrap(ctx, concerns.length > 1 ? `· ${c}` : c, inner - 80, 3)
  );
  const scaleHeight = rounds.length ? 100 + rounds.length * 64 : 0;
  const concernHeight = concernLines.length ? 100 + concernLines.length * 52 + 16 : 0;
  const height =
    870 + nameLines.length * 66 + 90 +
    (scaleHeight ? scaleHeight + 24 : 0) +
    (concernHeight ? concernHeight + 24 : 0) +
    190;
  canvas.width = WIDTH;
  canvas.height = height;

  const text = (value: string, x: number, y: number, size: number, weight: number, color: string) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  };
  const box = (y: number, h: number) => {
    ctx.fillStyle = "#f6f6f6";
    ctx.beginPath();
    ctx.roundRect(PAD, y, inner, h, 44);
    ctx.fill();
  };

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.textBaseline = "top";
  text("살까 말까", PAD, PAD, 40, 700, "#1a1a1a");
  text("오늘의 고민", PAD, 150, 68, 700, "#141414");

  box(270, 560);
  if (image) {
    const scale = Math.min(480 / image.width, 480 / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    ctx.drawImage(image, (WIDTH - w) / 2, 270 + (560 - h) / 2, w, h);
  } else {
    ctx.textAlign = "center";
    text("이미지 없음", WIDTH / 2, 530, 36, 400, "#8a8a8a");
    ctx.textAlign = "left";
  }

  let y = 870;
  nameLines.forEach((line) => {
    text(line, PAD, y, 52, 700, "#1f1f1f");
    y += 66;
  });
  text(formatKrw(item.price), PAD, y + 8, 44, 400, "#666666");
  y += 90;

  if (scaleHeight) {
    box(y, scaleHeight);
    text("저울 비교 결과", PAD + 40, y + 34, 32, 500, "#737373");
    rounds.forEach((round, i) => {
      const rowY = y + 90 + i * 64;
      const picked = round.winner === "item" ? "이 물건 선택" : "이쪽 선택";
      text(`vs ${round.alternativeLabel}`, PAD + 40, rowY, 36, 500, "#1f1f1f");
      ctx.textAlign = "right";
      text(picked, WIDTH - PAD - 40, rowY + 3, 32, 700, round.winner === "item" ? "#1f1f1f" : "#8a8a8a");
      ctx.textAlign = "left";
    });
    y += scaleHeight + 24;
  }

  if (concernHeight) {
    box(y, concernHeight);
    text("고민하는 이유", PAD + 40, y + 34, 32, 500, "#737373");
    concernLines.forEach((line, i) => text(line, PAD + 40, y + 88 + i * 52, 40, 700, "#1f1f1f"));
    y += concernHeight + 24;
  }

  const dates: [string, string][] = [
    ["등록한 날", formatDate(item.createdAt)],
    ["다시 생각해 볼 날", item.revisitAt ? formatDate(item.revisitAt) : "정하지 않았어요"],
  ];
  dates.forEach(([label, value], i) => {
    const x = PAD + i * (inner / 2);
    text(label, x, y + 16, 30, 500, "#8a8a8a");
    text(value, x, y + 62, 36, 700, "#1f1f1f");
  });

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/**
 * 만든 PNG를 기기에 저장합니다. 휴대폰에서는 공유 시트(사진에 저장)를, 그 밖에는 다운로드를 씁니다.
 */
export async function saveCardImage(blob: Blob, itemName: string): Promise<boolean> {
  try {
    const fileName = `살까말까-${itemName.replace(/[\\/:*?"<>|]/g, "").slice(0, 20) || "고민"}.png`;
    const file = new File([blob], fileName, { type: "image/png" });
    if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (error) {
        // 사용자가 닫은 것은 실패가 아닙니다. 그 밖에는 다운로드로 넘어갑니다.
        if (error instanceof DOMException && error.name === "AbortError") return true;
      }
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch (error) {
    console.warn("[ConcernCard] failed:", error);
    return false;
  }
}
