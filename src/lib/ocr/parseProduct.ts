/**
 * OCR로 읽은 줄에서 상품명과 가격을 고릅니다.
 * 원칙: 확실할 때만 채우고, 애매하면 비워 두고 사람에게 맡깁니다.
 */

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWord extends Box {
  text: string;
  confidence: number;
  struck?: boolean; // 취소선
}

export interface OcrLine extends Box {
  text: string;
  confidence: number;
  words: OcrWord[];
}

/** sale: 지금 누구나 내는 값 / coupon·benefit: 조건이 붙는 값 / original: 정가 */
export type PriceKind = "sale" | "coupon" | "benefit" | "original";

export interface PriceOption {
  value: number;
  kind: PriceKind;
  label: string;
}

export interface ProductReading {
  name: string | null;
  price: number | null;
  /** 사람이 확인해야 하는 항목이 있는지 */
  needsCheck: boolean;
  /** 화면에서 읽은 가격들. 둘 이상이면 직접 고를 수 있게 보여줍니다. */
  options: PriceOption[];
}

// 「원」이 숫자나 기호로 잘못 읽히기 쉬워, 쉼표로 끊긴 수이거나 「원」이 붙은 수만 가격으로 봅니다.
const PRICE = /(?<![\d,.])(\d{1,3}(?:[,.]\d{3})+|\d{3,8}(?=\s*원))/g;
const HAS_PRICE = new RegExp(PRICE.source); // test()용: lastIndex가 남지 않게
const MIN_PRICE = 100;
const MAX_PRICE = 100_000_000;

const LABELS: Record<PriceKind, string> = {
  sale: "판매가",
  coupon: "쿠폰 적용가",
  benefit: "조건부 혜택가",
  original: "정가",
};

interface Found {
  value: number;
  kind: PriceKind | null; // null: 가격이 아님(배송비·적립금·할부 등)
  height: number;
  confidence: number;
  box: Box;
  left: number; // 그 줄이 시작하는 위치 (상품명과 줄 맞춤 확인용)
  marked: boolean; // 「원」, %, 판매가 같은 근거가 같은 줄에 있음
}

/** 숫자 앞뒤 글과 윗줄로 이 금액이 무엇인지 가립니다. */
function classify(before: string, after: string, line: string, above: string): PriceKind | null {
  const head = `${above} ${before}`;
  if (/적\s*립|포\s*인\s*트|마일리지|캐\s*시/.test(line) || /^\s*[Pp](?![a-z])/.test(after)) return null;
  if (/개\s*월|무\s*이\s*자|할\s*부/.test(line) || /월\s*$/.test(before)) return null;
  if (/배\s*송\s*비|택\s*배/.test(line) || /배\s*송/.test(before)) return null;
  if (/즉\s*시\s*판\s*매/.test(head)) return null; // 리셀 플랫폼에서 내가 팔 때의 값
  if (/^\S{0,2}\s*(이상|이하)/.test(after)) return null; // 무료배송 조건 등
  // "3,000원 할인", "5,000원 쿠폰 받기"는 깎아주는 금액이에요.
  if (/^\S{0,2}\s*(추가\s*)?(즉시\s*)?(할\s*인(?!\s*가)|쿠\s*폰(?!\s*(적용|할인가|가))|지급|페이백|캐시백)/.test(after)) {
    return null;
  }
  if (/총|합\s*계|결\s*제\s*금\s*액/.test(before)) return null;
  if (/정\s*가|소\s*비\s*자|발\s*매\s*가|출\s*시\s*가/.test(head)) return "original";
  const context = `${head} ${after}`;
  if (/쿠\s*폰\s*(적\s*용|할\s*인\s*가|가)/.test(context)) return "coupon";
  if (/최\s*대|카\s*드|청\s*구|멤\s*버\s*십|회\s*원\s*가|첫\s*구\s*매|나의\s*할인/.test(context)) return "benefit";
  return "sale";
}

function overlap(a: Box, b: Box): number {
  const x = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const y = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (x <= 0 || y <= 0) return 0;
  const smaller = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
  return (x * y) / smaller;
}

function findPrices(lines: OcrLine[]): Found[] {
  const found: Found[] = [];
  for (const line of lines) {
    // 바로 윗줄이 "쿠폰 적용가" 같은 짧은 이름표이면 함께 봅니다.
    const above = lines.find(
      (other) =>
        other !== line &&
        other.y1 <= line.y0 + 4 &&
        line.y0 - other.y1 < (line.y1 - line.y0) * 0.8 &&
        Math.abs(other.x0 - line.x0) < (line.y1 - line.y0) * 3 &&
        other.text.length <= 14 &&
        !/\d{3}/.test(other.text)
    );
    for (const match of line.text.matchAll(PRICE)) {
      const value = Number(match[1].replace(/[,.]/g, ""));
      if (value < MIN_PRICE || value > MAX_PRICE) continue;
      const start = match.index ?? 0;
      const before = line.text.slice(0, start).split(PRICE).at(-1) ?? "";
      const after = line.text.slice(start + match[0].length).split(PRICE)[0] ?? "";
      const word = line.words.find((w) => w.text.includes(match[1].slice(0, 3)));
      const kind = classify(before, after, line.text, above?.text ?? "");
      const box = word ?? line;
      found.push({
        value,
        kind: kind && word?.struck ? "original" : kind,
        height: box.y1 - box.y0,
        confidence: word?.confidence ?? line.confidence,
        box,
        left: line.x0,
        marked: /원|%|판매|할인|구매가/.test(line.text),
      });
    }
  }
  // 두 번 읽은 결과에서 같은 자리의 금액은 하나로 합칩니다.
  const merged: Found[] = [];
  for (const price of found.sort((a, b) => b.confidence - a.confidence)) {
    const same = merged.find((other) => overlap(other.box, price.box) > 0.4);
    if (!same) {
      merged.push(price);
      continue;
    }
    if (same.value !== price.value) continue;
    same.marked ||= price.marked;
    // 한쪽이라도 아니라고 본 근거(적립, 취소선 등)가 있으면 그쪽을 따릅니다.
    if (price.kind === null || same.kind === null) same.kind = null;
    else if (price.kind !== "sale") same.kind = price.kind;
    same.confidence = Math.max(same.confidence, price.confidence);
  }
  return merged;
}

function choosePrice(prices: Found[]): { main: Found | null; options: PriceOption[]; sure: boolean } {
  const real = prices.filter((p): p is Found & { kind: PriceKind } => p.kind !== null);
  const sales = real.filter((p) => p.kind === "sale").sort((a, b) => b.height - a.height);
  const top = sales[0];
  // 판매가 후보가 여럿이면 눈에 띄게 큰 것 하나가 있을 때만 고릅니다.
  const rivals = top ? sales.filter((p) => p.value !== top.value && p.height * 1.2 > top.height) : [];
  const main = top && rivals.length === 0 ? top : null;

  // 화면의 다른 곳(추천 상품 등)에 있는 금액은 선택지에서 뺍니다.
  const anchor = main ?? [...real].sort((a, b) => b.height - a.height)[0];
  const near = anchor
    ? real.filter(
        (p) =>
          Math.abs(p.box.x0 - anchor.box.x0) < anchor.height * 8 &&
          Math.abs(p.box.y0 - anchor.box.y0) < anchor.height * 6
      )
    : [];

  const order: PriceKind[] = ["sale", "coupon", "benefit", "original"];
  const options: PriceOption[] = [];
  for (const price of near.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
    if (!options.some((o) => o.value === price.value)) {
      options.push({ value: price.value, kind: price.kind, label: LABELS[price.kind] });
    }
  }
  const sure =
    main !== null &&
    main.confidence >= 55 &&
    main.marked &&
    !near.some((p) => p.kind === "coupon" || p.kind === "benefit");
  return { main, options: options.slice(0, 4), sure };
}

/** 어디에 있어도 상품명이 아닌 줄 */
const NOT_A_NAME =
  /리\s*뷰|후\s*기|배\s*송|도\s*착|적\s*립|장바구니|바구니|구매하기|로그인|무이자|상품\s*정보|>|\d+\s*위|정품\s*보증|검수|보상|발매가|모델번호|쿠폰.*받|보고\s*있|거래됐/;
/** 상품명에도 흔한 낱말(빅사이즈, 카드지갑)이라, 짧은 줄일 때만 버튼·배지로 봅니다. */
const UI_LABEL = /쿠폰|혜택|멤버십|카드|결제|검색|품절|추천|할인|특가|보기|받기|컬러|사이즈|옵션|단독|상세/;

function isUiText(text: string): boolean {
  return NOT_A_NAME.test(text) || (text.replace(/\s/g, "").length <= 10 && UI_LABEL.test(text));
}

/**
 * 한글은 낱말 상자가 글자 단위로 쪼개지기도 해서 줄의 글을 그대로 씁니다.
 * 낱자모가 섞인 깨진 낱말만 버립니다.
 */
function cleanName(line: OcrLine): { text: string; dropped: boolean } {
  const tokens = line.text.split(/\s+/);
  const kept = tokens.filter((t) => !/[ㄱ-ㅎㅏ-ㅣ]/.test(t));
  return {
    text: kept.join(" ").replace(/^[^\w가-힣[(]+|[\s._|·]+$/g, "").trim(),
    dropped: kept.length < tokens.length,
  };
}

function looksLikeName(line: OcrLine): boolean {
  const text = line.text;
  if (isUiText(text) || HAS_PRICE.test(text)) return false;
  const letters = text.match(/[가-힣A-Za-z]/g)?.length ?? 0;
  // 상품 사진 속 로고 같은 짧은 영문은 이름으로 보지 않아요.
  if (!/[가-힣]/.test(text) && letters < 6) return false;
  return letters >= 4 && letters / text.replace(/\s/g, "").length > 0.5 && line.confidence >= 65;
}

function chooseName(lines: OcrLine[], price: Found): { name: string; sure: boolean } | null {
  const height = (line: Box) => line.y1 - line.y0;
  const priceHeight = price.height;
  const candidates = lines.filter(
    (line) =>
      looksLikeName(line) &&
      // 상품명은 가격과 왼쪽 줄이 맞고, 그리 멀지 않아요.
      Math.abs(line.x0 - price.left) < priceHeight * 2 &&
      Math.abs(line.y0 - price.box.y0) < priceHeight * 14
  );
  const score = (line: OcrLine) => {
    const distance = Math.abs(price.box.y0 - line.y0) / priceHeight;
    const length = Math.min(line.text.length, 30) / 30;
    return (height(line) / priceHeight) * 3 + length * 2 - distance * 0.25 + (line.y0 < price.box.y0 ? 0.5 : 0);
  };
  const best = candidates.sort((a, b) => score(b) - score(a))[0];
  if (!best) return null;

  // 두 줄 이상인 이름을 이어 붙입니다.
  const block = [best];
  const sameStyle = (a: OcrLine, b: OcrLine) =>
    Math.abs(height(a) - height(b)) < height(best) * 0.3 &&
    Math.abs(a.x0 - b.x0) < height(best) &&
    b.y0 - a.y1 > -height(best) * 0.3 &&
    b.y0 - a.y1 < height(best) * 0.9;
  for (const line of [...lines].sort((a, b) => a.y0 - b.y0)) {
    if (block.length >= 3 || block.includes(line) || HAS_PRICE.test(line.text) || isUiText(line.text)) {
      continue;
    }
    // 한글 이름 아래의 영문 표기(번역)는 덧붙이지 않아요.
    const translation = /[가-힣]/.test(best.text) && !/[가-힣]/.test(line.text) && /[a-z]{3}.*\s.*[a-z]{3}/i.test(line.text);
    if (!translation && sameStyle(block[block.length - 1], line)) block.push(line);
  }
  const parts = block.map(cleanName);
  const name = parts.map((p) => p.text).join(" ").trim();
  if (letterKey(name).length < 4) return null;
  return { name: name.slice(0, 60), sure: !parts.some((p) => p.dropped) && best.confidence >= 75 };
}

/** 괄호 짝이 안 맞거나 세로줄이 섞이면 잘못 읽은 글입니다. */
function isGarbled(text: string): boolean {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  return text.includes("|") || count(/\[/g) !== count(/\]/g) || count(/\(/g) !== count(/\)/g);
}

const letterKey = (text: string) => text.replace(/[^0-9A-Za-z가-힣]/g, "").toLowerCase();

/**
 * @param passes 같은 이미지를 다른 방식으로 읽은 결과들
 */
export function parseProduct(passes: OcrLine[][]): ProductReading {
  const lines = passes.flat();
  const prices = findPrices(lines);
  const { main, options, sure } = choosePrice(prices);

  // 가격이 하나도 없으면 상품 화면이라는 근거가 없으니 이름도 채우지 않습니다.
  const anchor = main ?? [...prices].filter((p) => p.kind).sort((a, b) => b.height - a.height)[0];
  if (!anchor) return { name: null, price: null, needsCheck: true, options: [] };

  // 이름은 한 번 읽은 결과 안에서만 이어 붙여야 겹치지 않아요.
  const names = passes.map((pass) => chooseName(pass, anchor));
  const readable = names.filter((n): n is NonNullable<typeof n> => n !== null && !isGarbled(n.name));
  const name = readable.find((n) => n.sure) ?? readable[0] ?? null;
  // 두 번 읽은 이름이 같을 때만 확실하다고 봅니다.
  const agreed =
    name !== null &&
    names.slice(0, 2).every((n) => n !== null && letterKey(n.name) === letterKey(name.name));

  return {
    name: name?.name ?? null,
    price: main?.value ?? null,
    needsCheck: !main || !sure || !name?.sure || !agreed,
    options,
  };
}
