import type { UnitDefinition, UnitTier } from "@/types";

/**
 * 연도별 최저시급(원). 시급이나 직업을 묻지 않고 모든 유저에게 같은 기준을 씁니다.
 * 2027년: 고용노동부 2026-08-05 확정 고시. 새해 금액이 고시되면 한 줄 추가하세요.
 */
const MINIMUM_WAGE_BY_YEAR: Record<number, number> = {
  2026: 10320,
  2027: 10700,
};

export function getMinimumWage(date: Date = new Date()): number {
  const year = date.getFullYear();
  const known = Object.keys(MINIMUM_WAGE_BY_YEAR)
    .map(Number)
    .filter((y) => y <= year);
  return MINIMUM_WAGE_BY_YEAR[known.length ? Math.max(...known) : 2026];
}

export const UNIT_TIER_LABELS: Record<UnitTier, string> = {
  snack: "소소한 간식 · 1만 원 미만",
  meal: "든든한 한 끼 · 1~3만 원대",
  experience: "큰 마음 쓰는 것 · 5만 원 이상",
};

export const UNIT_CATALOG: UnitDefinition[] = [
  // 소소한 간식
  {
    id: "americano",
    name: "아메리카노",
    price: 4500,
    counterUnit: "잔",
    tier: "snack",
    tierLabel: UNIT_TIER_LABELS.snack,
    emoji: "☕",
  },
  {
    id: "bungeoppang",
    name: "붕어빵",
    price: 1000,
    counterUnit: "마리",
    tier: "snack",
    tierLabel: UNIT_TIER_LABELS.snack,
    emoji: "🐟",
  },
  {
    id: "lunchbox",
    name: "편의점 도시락",
    price: 5500,
    counterUnit: "개",
    tier: "snack",
    tierLabel: UNIT_TIER_LABELS.snack,
    emoji: "🍱",
  },
  {
    id: "bubbletea",
    name: "버블티",
    price: 6000,
    counterUnit: "잔",
    tier: "snack",
    tierLabel: UNIT_TIER_LABELS.snack,
    emoji: "🧋",
  },

  // 든든한 한 끼
  {
    id: "malatang",
    name: "마라탕",
    price: 12000,
    counterUnit: "그릇",
    tier: "meal",
    tierLabel: UNIT_TIER_LABELS.meal,
    emoji: "🍲",
  },
  {
    id: "gukbap",
    name: "국밥",
    price: 10000,
    counterUnit: "그릇",
    tier: "meal",
    tierLabel: UNIT_TIER_LABELS.meal,
    emoji: "🍚",
  },
  {
    id: "chicken",
    name: "치킨",
    price: 22000,
    counterUnit: "마리",
    tier: "meal",
    tierLabel: UNIT_TIER_LABELS.meal,
    emoji: "🍗",
  },
  {
    id: "movie",
    indivisible: true,
    name: "영화 티켓",
    price: 15000,
    counterUnit: "장",
    tier: "meal",
    tierLabel: UNIT_TIER_LABELS.meal,
    emoji: "🎬",
  },

  // 큰 마음 쓰는 것
  {
    id: "jeju-flight",
    indivisible: true,
    name: "제주 편도 항공권",
    price: 75000,
    counterUnit: "장",
    tier: "experience",
    tierLabel: UNIT_TIER_LABELS.experience,
    emoji: "✈️",
  },
  {
    id: "concert",
    indivisible: true,
    name: "콘서트 티켓",
    price: 130000,
    counterUnit: "장",
    tier: "experience",
    tierLabel: UNIT_TIER_LABELS.experience,
    emoji: "🎫",
  },
  {
    id: "airpods",
    indivisible: true,
    name: "무선 이어폰",
    price: 199000,
    counterUnit: "개",
    tier: "experience",
    tierLabel: UNIT_TIER_LABELS.experience,
    emoji: "🎧",
  },
  {
    id: "jeju-trip",
    indivisible: true,
    name: "제주도 여행",
    price: 1000000,
    counterUnit: "회",
    tier: "experience",
    tierLabel: UNIT_TIER_LABELS.experience,
    emoji: "🏝️",
  },
];

export const DEFAULT_UNIT_IDS = ["malatang", "chicken", "americano"];

export function getUnitById(id: string): UnitDefinition | undefined {
  return UNIT_CATALOG.find((u) => u.id === id);
}
