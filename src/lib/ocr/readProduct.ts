"use client";

/**
 * 기기 안에서 도는 OCR(Tesseract.js)로 캡처의 상품명과 가격을 읽습니다.
 * 엔진과 언어 파일은 이 앱(public/tesseract)에서 내려받고, 이미지는 어디에도 보내지 않습니다.
 */
import type { PSM, Worker } from "tesseract.js";
import { parseProduct, type OcrLine, type ProductReading } from "./parseProduct";

const TARGET_WIDTH = 2400;
const MAX_HEIGHT = 4800;
const LINE_CONFIDENCE = 60;

// 읽는 방식 두 가지를 동시에 돌리려고 엔진을 둘 두고 재사용합니다.
let workersPromise: Promise<[Worker, Worker]> | null = null;

function getWorkers(): Promise<[Worker, Worker]> {
  workersPromise ??= import("tesseract.js")
    .then(({ createWorker }) => {
      const create = () =>
        createWorker(["kor", "eng"], 1, {
          workerPath: "/tesseract/worker.min.js",
          corePath: "/tesseract",
          langPath: "/tesseract",
        });
      return Promise.all([create(), create()]);
    })
    .catch((error) => {
      workersPromise = null;
      throw error;
    });
  return workersPromise;
}

/** 업로드 전에 OCR 엔진과 언어 파일을 미리 준비합니다. */
export function preloadOcr(): void {
  void getWorkers().catch((error) => console.warn("[OCR] preload failed:", error));
}

/** 작은 글씨를 키우고 흑백으로 바꿉니다. 어두운 화면은 뒤집어요. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(file);
  const scale = Math.min(3, TARGET_WIDTH / image.width, MAX_HEIGHT / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas context unavailable");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    data[i] = data[i + 1] = data[i + 2] = gray;
    sum += gray;
  }
  if (sum / (data.length / 4) < 110) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = data[i + 1] = data[i + 2] = 255 - data[i];
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

/** 글자 가운데를 가로지르는 끊김 없는 선이 있으면 취소선입니다. */
function isStruck(ctx: CanvasRenderingContext2D, box: { x0: number; y0: number; x1: number; y1: number }) {
  const width = Math.round(box.x1 - box.x0);
  const height = Math.round(box.y1 - box.y0);
  if (width < 20 || height < 8) return false;
  const { data } = ctx.getImageData(box.x0, box.y0, width, height);
  const background = data[0];
  for (let y = Math.floor(height * 0.3); y < height * 0.7; y++) {
    let run = 0;
    let longest = 0;
    for (let x = 0; x < width; x++) {
      run = Math.abs(data[(y * width + x) * 4] - background) > 40 ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    if (longest > width * 0.85) return true;
  }
  return false;
}

async function recognize(
  worker: Worker,
  canvas: HTMLCanvasElement,
  mode: string,
  rectangle?: { left: number; top: number; width: number; height: number }
): Promise<OcrLine[]> {
  // debug_file: 해상도 추정 같은 엔진 안내가 콘솔 오류로 남지 않게 합니다.
  await worker.setParameters({ tessedit_pageseg_mode: mode as PSM, debug_file: "/dev/null" });
  const { data } = await worker.recognize(canvas, rectangle ? { rectangle } : {}, { blocks: true });
  const ctx = canvas.getContext("2d")!;
  return (data.blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((paragraph) =>
      paragraph.lines.map((line) => ({
        ...line.bbox,
        text: line.text.trim(),
        confidence: line.confidence,
        words: line.words.map((word) => ({
          ...word.bbox,
          text: word.text,
          confidence: word.confidence,
          struck: /\d[,.]\d{3}/.test(word.text) && isStruck(ctx, word.bbox),
        })),
      }))
    )
  );
}

export async function readProduct(file: File): Promise<ProductReading> {
  const [[first, second], canvas] = await Promise.all([getWorkers(), prepare(file)]);
  // 문단으로 읽기(3)와 흩어진 글자 찾기(11)는 놓치는 것이 서로 달라 둘 다 씁니다.
  const [page, sparse] = await Promise.all([
    recognize(first, canvas, "3"),
    recognize(second, canvas, "11"),
  ]);

  // 흐리게 읽힌 가격 줄은 그 줄만 잘라 다시 읽습니다.
  const blurry = sparse
    .filter((l) => l.confidence < LINE_CONFIDENCE && /\d{1,3}[,.]\d{3}/.test(l.text))
    .slice(0, 4);
  const again: OcrLine[] = [];
  for (const line of blurry) {
    const pad = Math.round((line.y1 - line.y0) * 0.35);
    const left = Math.max(0, line.x0 - pad);
    const top = Math.max(0, line.y0 - pad);
    again.push(
      ...(await recognize(first, canvas, "7", {
        left,
        top,
        width: Math.min(canvas.width - left, line.x1 - line.x0 + pad * 2),
        height: Math.min(canvas.height - top, line.y1 - line.y0 + pad * 2),
      }))
    );
  }

  return parseProduct([page, sparse, again]);
}
