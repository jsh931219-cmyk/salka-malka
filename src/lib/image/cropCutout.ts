"use client";

/** 이 값 이상 불투명한 픽셀만 상품으로 봅니다. 옅게 남은 배경은 제외합니다. */
const SOLID_ALPHA = 96;
/** 가장 큰 덩어리의 이 비율보다 작은 덩어리는 배경 잔여물로 보고 지웁니다. */
const MIN_PART_RATIO = 0.05;
/** 이보다 작은 조각은 가장 큰 덩어리 가까이에 있을 때만 남깁니다(멀리 남은 글자 조각 제거). */
const FAR_PART_RATIO = 0.35;
/** '가까움'의 기준: 가장 큰 덩어리 긴 변의 비율 */
const NEAR_GAP_RATIO = 0.15;
/** 상품 외곽의 부드러운 가장자리는 이만큼 남깁니다. */
const EDGE = 2;
/** 긴 변이 짧은 변의 이 배수 이상이고 이만큼 꽉 찬 사각형은 캡처의 버튼·띠 배너로 봅니다. */
const BAR_ASPECT = 3;
const BAR_FILL = 0.85;
/** 가장 많은 색 3가지가 덩어리의 이 비율 이상이면 배지·스티커·글자 같은 단색 그래픽으로 봅니다. */
const FLAT_RATIO = 0.85;
/** 단색 덩어리도 사진 덩어리의 이 비율보다 크면 무늬 없는 상품일 수 있어 남깁니다. */
const FLAT_MAX_RATIO = 0.5;
/** 가장 큰 덩어리가 이미지의 이 비율보다 작으면 상품을 찾지 못한 것으로 봅니다. */
const MIN_MAIN_RATIO = 0.01;
const MAX_OUTPUT = 600;

/**
 * 누끼 결과의 투명 여백을 잘라냅니다. 작은 잔여물은 지우고 남은 상품 외곽에 맞춰 자릅니다.
 * 상품으로 볼 픽셀이 없으면 null을 반환합니다.
 */
export async function cropCutout(blob: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const ctx = source.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const image = ctx.getImageData(0, 0, width, height);
  const alpha = (i: number) => image.data[i * 4 + 3];

  // 1. 이어진 불투명 픽셀끼리 덩어리로 묶습니다.
  const labels = new Int32Array(width * height);
  const sizes = [0];
  const bars = [false];
  const boxes = [{ minX: 0, maxX: 0, minY: 0, maxY: 0 }];
  const stack = new Int32Array(width * height);
  const flats = [false];
  // 색을 채널당 16단계로 묶어 덩어리마다 색이 얼마나 단순한지 셉니다.
  const colors = new Uint32Array(4096);
  const used: number[] = [];
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] || alpha(start) < SOLID_ALPHA) continue;
    const label = sizes.length;
    let top = 0;
    let size = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    stack[top++] = start;
    labels[start] = label;
    while (top > 0) {
      const i = stack[--top];
      size++;
      const color =
        ((image.data[i * 4] >> 4) << 8) |
        ((image.data[i * 4 + 1] >> 4) << 4) |
        (image.data[i * 4 + 2] >> 4);
      if (!colors[color]++) used.push(color);
      const x = i % width;
      const y = (i - x) / width;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      const near = [
        x > 0 ? i - 1 : -1,
        x < width - 1 ? i + 1 : -1,
        i - width,
        i + width,
      ];
      for (const n of near) {
        if (n < 0 || n >= labels.length || labels[n] || alpha(n) < SOLID_ALPHA) continue;
        labels[n] = label;
        stack[top++] = n;
      }
    }
    const top3 = used.map((c) => colors[c]).sort((a, b) => b - a).slice(0, 3);
    flats.push(top3.reduce((sum, n) => sum + n, 0) >= size * FLAT_RATIO);
    for (const c of used) colors[c] = 0;
    used.length = 0;
    sizes.push(size);
    boxes.push({ minX, maxX, minY, maxY });
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    bars.push(Math.max(w, h) >= Math.min(w, h) * BAR_ASPECT && size >= w * h * BAR_FILL);
  }
  if (sizes.length === 1) return null;
  // 버튼 같은 막대는 빼되, 남는 게 막대뿐이면 그것이 상품입니다.
  const largestOf = (list: number[]) => list.reduce((max, size) => Math.max(max, size), 0);
  const productSizes = sizes.map((size, label) => (bars[label] ? 0 : size));
  // 막대를 뺐을 때 아주 작은 조각만 남으면 막대를 상품으로 둡니다.
  const useBars = largestOf(productSizes) < largestOf(sizes) * MIN_PART_RATIO;
  const shapes = useBars ? sizes : productSizes;
  // 사진 덩어리보다 훨씬 작은 단색 덩어리는 상품과 떨어진 배지·글자로 보고 뺍니다.
  const photo = largestOf(shapes.map((size, label) => (flats[label] ? 0 : size)));
  const candidates = shapes.map((size, label) =>
    flats[label] && size < photo * FLAT_MAX_RATIO ? 0 : size
  );
  const largest = largestOf(candidates);
  if (largest < width * height * MIN_MAIN_RATIO) return null;
  const main = boxes[candidates.indexOf(largest)];
  const nearGap =
    Math.max(main.maxX - main.minX, main.maxY - main.minY) * NEAR_GAP_RATIO;
  const keep = candidates.map((size, label) => {
    if (size === 0) return false;
    if (size >= largest * FAR_PART_RATIO) return true;
    if (size < largest * MIN_PART_RATIO) return false;
    const box = boxes[label];
    const gapX = Math.max(0, box.minX - main.maxX, main.minX - box.maxX);
    const gapY = Math.max(0, box.minY - main.maxY, main.minY - box.maxY);
    return Math.hypot(gapX, gapY) <= nearGap;
  });

  // 2. 남길 덩어리와 그 가장자리를 표시하고, 덩어리 기준으로 외곽을 구합니다.
  const visible = new Uint8Array(width * height);
  let left = width;
  let right = 0;
  let upper = height;
  let lower = 0;
  for (let i = 0; i < labels.length; i++) {
    if (!labels[i] || !keep[labels[i]]) continue;
    const x = i % width;
    const y = (i - x) / width;
    left = Math.min(left, x);
    right = Math.max(right, x);
    upper = Math.min(upper, y);
    lower = Math.max(lower, y);
    for (let dy = -EDGE; dy <= EDGE; dy++) {
      for (let dx = -EDGE; dx <= EDGE; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) visible[ny * width + nx] = 1;
      }
    }
  }
  for (let i = 0; i < visible.length; i++) {
    if (!visible[i]) image.data[i * 4 + 3] = 0;
  }
  ctx.putImageData(image, 0, 0);

  // 3. 외곽에 맞춰 자르고, 저장 용량을 위해 긴 변을 줄입니다.
  left = Math.max(0, left - EDGE);
  upper = Math.max(0, upper - EDGE);
  const cropWidth = Math.min(width - 1, right + EDGE) - left + 1;
  const cropHeight = Math.min(height - 1, lower + EDGE) - upper + 1;
  const scale = Math.min(1, MAX_OUTPUT / Math.max(cropWidth, cropHeight));
  const output = document.createElement("canvas");
  output.width = Math.max(1, Math.round(cropWidth * scale));
  output.height = Math.max(1, Math.round(cropHeight * scale));
  output
    .getContext("2d")
    ?.drawImage(source, left, upper, cropWidth, cropHeight, 0, 0, output.width, output.height);
  return output.toDataURL("image/png");
}
