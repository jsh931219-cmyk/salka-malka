import { NextResponse } from "next/server";
import { putImage, safeSegment } from "@/lib/server/store";

export const runtime = "nodejs";

const MAX_BYTES = 1_500_000;

/** 사용자가 크롭한 상품 이미지를 비공개 저장소에 저장합니다. 동의한 기기에서만 보냅니다. */
export async function POST(request: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
  }
  let body: { consent?: boolean; round?: string; productId?: string; dataUrl?: string; anonId?: string };
  try {
    body = JSON.parse(await request.text());
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  if (body.consent !== true) return NextResponse.json({ error: "no_consent" }, { status: 403 });

  const round = safeSegment(body.round);
  const productId = safeSegment(body.productId);
  const anon = safeSegment(body.anonId);
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl ?? "");
  if (!round || !productId || !anon || !match) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length === 0 || bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return NextResponse.json({ error: "bad_image" }, { status: 400 });
  }
  await putImage(`data/${round}/images/${anon}/${productId}.jpg`, bytes);
  return NextResponse.json({ ok: true });
}
