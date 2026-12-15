export function formatKrw(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return "0원";
  return `${Math.round(amount).toLocaleString("ko-KR")}원`;
}

/** 환산 수량은 0.5 단위로 셉니다. */
export function roundToHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

/** 정수는 소수점 없이 보여줍니다. */
export function formatCount(value: number): string {
  return value.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
}

export function formatRelativeDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return "오늘";
  if (diffDays === 1) return "어제";
  if (diffDays < 7) return `${diffDays}일 전`;

  return date.toLocaleDateString("ko-KR", {
    month: "short",
    day: "numeric",
  });
}

export function parsePriceInput(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 마지막 글자의 받침에 맞춰 '을/를'을 고릅니다. 한글이 아니면 '을(를)'. */
export function objectParticle(word: string): string {
  const code = word.trim().charCodeAt(word.trim().length - 1) - 0xac00;
  if (code < 0 || code > 11171) return "을(를)";
  return code % 28 === 0 ? "를" : "을";
}

export function formatMonthDay(isoDate: string): string {
  const date = new Date(isoDate);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}
