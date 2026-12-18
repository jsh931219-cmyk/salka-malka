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

/** 카테고리 이름 없이 가격대만 보여 줍니다. */
export const UNIT_TIER_LABELS: Record<UnitTier, string> = {
  snack: "1만 원 미만",
  meal: "1만 원 이상 ~ 5만 원 미만",
  experience: "5만 원 이상",
};

/**
 * 소비 비교 항목. 제외한 항목(편의점 도시락·영화 티켓·제주도 여행)은 이전에 저장된 선택값에
 * 남아 있어도 getUnitById가 undefined를 돌려줘 안전하게 건너뜁니다. (복구하려면 여기에 다시 추가)
 */
export const UNIT_CATALOG: UnitDefinition[] = [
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
    id: "salt-bread",
    name: "소금빵",
    price: 3000,
    counterUnit: "개",
    tier: "snack",
    tierLabel: UNIT_TIER_LABELS.snack,
    emoji: "🥐",
  },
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
    id: "bubbletea",
    name: "버블티",
    price: 5500,
    counterUnit: "잔",
    tier: "snack",
    tierLabel: UNIT_TIER_LABELS.snack,
    emoji: "🧋",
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
    id: "malatang",
    name: "마라탕",
    price: 12000,
    counterUnit: "그릇",
    tier: "meal",
    tierLabel: UNIT_TIER_LABELS.meal,
    emoji: "🍲",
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
    id: "theme-park",
    indivisible: true,
    name: "놀이공원 자유이용권",
    price: 55000,
    counterUnit: "장",
    tier: "experience",
    tierLabel: UNIT_TIER_LABELS.experience,
    emoji: "🎡",
  },
  {
    id: "jeju-flight",
    indivisible: true,
    name: "제주도 편도 항공권",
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
    price: 170000,
    counterUnit: "장",
    tier: "experience",
    tierLabel: UNIT_TIER_LABELS.experience,
    emoji: "🎫",
  },
  {
    id: "airpods",
    indivisible: true,
    name: "에어팟",
    price: 199000,
    counterUnit: "개",
    tier: "experience",
    tierLabel: UNIT_TIER_LABELS.experience,
    emoji: "🎧",
  },
  {
    id: "nintendo-switch",
    indivisible: true,
    name: "닌텐도 스위치",
    price: 360000,
    counterUnit: "대",
    tier: "experience",
    tierLabel: UNIT_TIER_LABELS.experience,
    emoji: "🎮",
  },
];

export const DEFAULT_UNIT_IDS = ["malatang", "chicken", "americano"];

/** 저장된 선택값에서 더 이상 없는 항목을 걸러 냅니다. 모두 사라졌으면 기본값을 돌려줍니다. */
export function sanitizeUnitIds(ids: readonly string[] | null | undefined): string[] {
  const valid = (ids ?? []).filter((id, i, all) => getUnitById(id) && all.indexOf(id) === i);
  return valid.length > 0 ? valid : DEFAULT_UNIT_IDS;
}

export function getUnitById(id: string): UnitDefinition | undefined {
  return UNIT_CATALOG.find((u) => u.id === id);
}
