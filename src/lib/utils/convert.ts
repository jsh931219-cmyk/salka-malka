import { UNIT_CATALOG, getMinimumWage, getUnitById } from "@/lib/constants/units";
import { formatCount, roundToHalf } from "@/lib/utils/format";
import type { UnitDefinition } from "@/types";

export interface ScaleComparisonRound {
  round: number;
  alternativeUnitId: string;
  alternativeTitle: string; // 예: "치킨 약 1마리"
  alternativeSubtitle: string; // 예: "1마리에 22,000원"
}

const ROUNDS = 3;
/** 이보다 많으면 양이 잘 그려지지 않아요. */
const MAX_COUNT = 20;
/** 관심 항목이 아닌 것은 이 정도 수량에 가까운 순서로 고릅니다. */
const COMFORT_COUNT = 3;

interface Candidate {
  unit: UnitDefinition;
  count: number;
}

export function calculateMinimumWageHours(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  return roundToHalf(price / getMinimumWage());
}

/** 나눌 수 없는 것은 정수 개일 때만 비교 대상이 됩니다. */
function isCountable({ unit, count }: Candidate): boolean {
  return !unit.indivisible || Number.isInteger(count);
}

/** 반올림한 수량이 실제 가격과 다르면 '약'을 붙입니다. */
function formatQuantity(count: number, unitPrice: number, price: number): string {
  return `${count * unitPrice === price ? "" : "약 "}${formatCount(count)}`;
}

/** 소수(0.5)보다 정수로 떨어지는 대상을 먼저 올립니다. */
function integerFirst(a: Candidate, b: Candidate): number {
  return Number(!Number.isInteger(a.count)) - Number(!Number.isInteger(b.count));
}

function byComfort(a: Candidate, b: Candidate): number {
  const distance = (c: Candidate) => Math.abs(Math.log(c.count / COMFORT_COUNT));
  return distance(a) - distance(b);
}

/**
 * 가격대에 맞는 비교 대상 unit을 고릅니다.
 * 관심 항목 → 가격에 잘 맞는 다른 항목 순서이고, 각각 정수로 떨어지는 것이 먼저예요.
 */
function pickUnits(price: number, selectedUnitIds: string[], needed: number): Candidate[] {
  const toCandidate = (unit: UnitDefinition): Candidate => ({
    unit,
    count: roundToHalf(price / unit.price),
  });
  const intuitive = (c: Candidate) => c.count >= 1 && c.count <= MAX_COUNT && isCountable(c);

  const selected = selectedUnitIds
    .map((id) => getUnitById(id))
    .filter((u): u is UnitDefinition => Boolean(u))
    .map(toCandidate)
    .filter(intuitive)
    .sort(integerFirst);
  const others = UNIT_CATALOG.map(toCandidate)
    .filter(intuitive)
    .sort((a, b) => integerFirst(a, b) || byComfort(a, b));
  // 아주 싸거나 비싼 물건은 범위를 넓히고, 그래도 모자라면 0.5개부터 보여줍니다.
  const wider = UNIT_CATALOG.map(toCandidate)
    .filter((c) => c.count >= 1 && isCountable(c))
    .sort(byComfort);
  const smallest = UNIT_CATALOG.filter((u) => !u.indivisible)
    .sort((a, b) => a.price - b.price)
    .map((unit) => ({ unit, count: Math.max(0.5, roundToHalf(price / unit.price)) }));

  const picked = new Map<string, Candidate>();
  for (const candidate of [...selected, ...others, ...wider, ...smallest]) {
    if (picked.size === needed) break;
    if (!picked.has(candidate.unit.id)) picked.set(candidate.unit.id, candidate);
  }
  return [...picked.values()];
}

/**
 * 물건과 비슷한 값의 다른 것을 저울에 올리는 3라운드 대결 목록을 만듭니다.
 * 마지막 라운드는 알바 시간이며, 1시간이 안 되는 가격이면 다른 항목으로 채웁니다.
 */
export function buildScaleRounds(
  price: number,
  selectedUnitIds: string[]
): ScaleComparisonRound[] {
  const hours = calculateMinimumWageHours(price);
  const withHours = hours >= 1;

  const rounds = pickUnits(price, selectedUnitIds, withHours ? ROUNDS - 1 : ROUNDS).map(
    ({ unit, count }, index) => ({
      round: index + 1,
      alternativeUnitId: unit.id,
      alternativeTitle: `${unit.name} ${formatQuantity(count, unit.price, price)}${unit.counterUnit}`,
      alternativeSubtitle: `1${unit.counterUnit}에 ${unit.price.toLocaleString("ko-KR")}원`,
    })
  );

  if (withHours) {
    rounds.push({
      round: rounds.length + 1,
      alternativeUnitId: "minimum-wage-hours",
      alternativeTitle: `알바 ${formatQuantity(hours, getMinimumWage(), price)}시간`,
      alternativeSubtitle: `최저시급(${getMinimumWage().toLocaleString("ko-KR")}원) 기준`,
    });
  }

  return rounds;
}
