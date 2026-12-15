"use client";

import { cropCutout } from "./cropCutout";

/** 업로드 이미지를 줄여 Data URL로 만듭니다. */
export function fileToResizedDataUrl(
  file: File,
  maxDimension: number,
  type: "image/png" | "image/jpeg" = "image/png"
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas context unavailable"));
        return;
      }
      if (type === "image/jpeg") {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL(type, 0.85));
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to load image"));
    };

    img.src = objectUrl;
  });
}

// GPU가 있으면 별도 스레드에서, 없으면 라이브러리가 CPU 멀티코어로 처리합니다.
const CONFIG = {
  device: "gpu" as const,
  proxyToWorker: true,
  output: { format: "image/png" as const },
};

/** 업로드 전에 누끼 모델 파일을 미리 받아 둡니다. */
export function preloadBackgroundRemoval(): void {
  void import("@imgly/background-removal")
    .then(({ preload }) => preload(CONFIG))
    .catch((error) => console.warn("[BackgroundRemoval] preload failed:", error));
}

/**
 * @imgly/background-removal로 기기 안에서 배경을 제거합니다.
 * 결과는 투명 여백을 잘라낸 PNG입니다. 배경 제거를 위해 이미지를 서버로 보내지 않으며, 실패하면 null을 반환합니다.
 * 처음 실행할 때는 모델 파일을 내려받아 시간이 걸립니다.
 */
export async function removeImageBackgroundClient(
  dataUrl: string
): Promise<string | null> {
  try {
    const { removeBackground } = await import("@imgly/background-removal");
    const source = await (await fetch(dataUrl)).blob();
    const blob = await removeBackground(source, CONFIG).catch((error) => {
      console.warn("[BackgroundRemoval] GPU failed, using CPU:", error);
      return removeBackground(source, { ...CONFIG, device: "cpu" });
    });
    return await cropCutout(blob);
  } catch (error) {
    console.warn("[BackgroundRemoval] failed:", error);
    return null;
  }
}
