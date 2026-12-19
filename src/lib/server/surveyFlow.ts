import type { SurveyCtx } from "@/lib/survey/schema";
import { productKey } from "@/lib/server/surveyEnv";
import type { V1Product, V1User } from "@/lib/server/v1data";
import { loadV1Users } from "@/lib/server/v1data";

/** 사용자의 기존 테스트 기록에서 설문 분기에 필요한 정보를 계산합니다. */

export interface ProductCard {
  key: string;
  name: string;
  price: number;
  /** 저울질 결과: 상품을 고른 횟수 / 총 라운드 */
  weighing: { done: boolean; itemWins: number | null; total: number };
  decision: "buy" | "not_buy" | null;
  answerable: boolean;
}

export const isWeighed = (p: V1Product) => Boolean(p.weighing_completed_at || p.decision);

export function productCards(user: V1User): ProductCard[] {
  return user.products.map((p) => ({
    key: productKey(user.anon_id, p.product_id),
    name: p.name ?? "",
    price: p.price ?? 0,
    weighing: { done: isWeighed(p), itemWins: p.item_wins ?? null, total: 3 },
    decision: p.decision ?? null,
    answerable: isWeighed(p),
  }));
}

/** 구매 결정까지 마친 상품이 하나도 없으면 중간 이탈 사용자로 봅니다. */
export const isDropoutUser = (user: V1User) => !user.products.some((p) => p.decision);

export function ctxFor(user: V1User, selected: V1Product | null): SurveyCtx {
  return {
    productName: selected?.name ?? "",
    hasWeighing: selected ? isWeighed(selected) : false,
    hasDecision: Boolean(selected?.decision),
    decision: selected?.decision ?? null,
    isDropout: isDropoutUser(user),
  };
}

/** 상품 키로 사용자의 상품을 찾습니다. 못 찾으면 null */
export function findProduct(user: V1User, key: unknown): V1Product | null {
  if (typeof key !== "string") return null;
  return user.products.find((p) => productKey(user.anon_id, p.product_id) === key) ?? null;
}

let cache: { round: string; at: number; users: V1User[] } | null = null;

/** 짧게(15초) 캐시해서 같은 사용자가 연달아 요청해도 저장소를 매번 훑지 않게 합니다. */
export async function v1Users(round: string, fresh = false): Promise<V1User[]> {
  if (!fresh && cache && cache.round === round && Date.now() - cache.at < 15_000) return cache.users;
  const users = await loadV1Users(round);
  cache = { round, at: Date.now(), users };
  return users;
}
