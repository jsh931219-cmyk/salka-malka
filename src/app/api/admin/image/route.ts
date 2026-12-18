import { NextResponse } from "next/server";
import { adminKeyOk, readStream } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 관리자 전용: 비공개 저장소의 상품 이미지를 가져옵니다. */
export async function GET(request: Request) {
  if (!adminKeyOk(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!/^data\/[A-Za-z0-9_.-]+\/images\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.jpg$/.test(path)) {
    return NextResponse.json({ error: "bad_path" }, { status: 400 });
  }
  const result = await readStream(path);
  if (!result) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return new Response(result.stream, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
  });
}
