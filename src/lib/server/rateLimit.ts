/**
 * 간단한 요청 제한(같은 IP 기준). 서버 인스턴스 메모리에 저장하므로 인스턴스가 여러 개면 느슨해질 수 있어요.
 * 참여자가 10명 안팎인 설문에서 닉네임을 계속 바꿔 보는 시도를 막는 용도입니다.
 */
const buckets = new Map<string, { count: number; reset: number }>();

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? request.headers.get("x-real-ip") ?? "unknown").trim();
}

/** 제한 안이면 true, 넘으면 false. */
export function allow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}
