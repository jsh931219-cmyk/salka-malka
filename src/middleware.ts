import { NextResponse, type NextRequest } from "next/server";

/**
 * Preview 배포에서만 동작하는 관리자 API 안전장치.
 * Production과 같은 저장소를 공유하므로, Preview의 관리자 API는 전용 테스트 회차(preview-…)만 읽을 수 있습니다.
 * Production·로컬에서는 즉시 통과하며, 기존 V1 화면·API에는 영향이 없습니다. (matcher: /api/admin/*)
 */
export function middleware(request: NextRequest) {
  if (process.env.VERCEL_ENV !== "preview") return NextResponse.next();
  const round = process.env.SURVEY_TEST_ROUND ?? "";
  if (!round.startsWith("preview-")) return NextResponse.json({ error: "preview_round_not_set" }, { status: 503 });

  const url = request.nextUrl;
  const asked = url.searchParams.get("round");
  if (asked && asked !== round) return NextResponse.json({ error: "preview_round_only" }, { status: 403 });
  const path = url.searchParams.get("path");
  if (url.pathname === "/api/admin/image" && !(path ?? "").startsWith(`data/${round}/`)) {
    return NextResponse.json({ error: "preview_round_only" }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/api/admin/:path*"] };
