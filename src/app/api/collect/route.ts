import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { putJson, safeSegment } from "@/lib/server/store";

export const runtime = "nodejs";

const MAX_EVENTS = 50;
const MAX_BODY = 200_000;

/** 이벤트 묶음을 비공개 저장소에 저장합니다. 동의한 기기에서만 보냅니다. */
export async function POST(request: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
  }
  const text = await request.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "too_large" }, { status: 413 });

  let body: { consent?: boolean; events?: Record<string, unknown>[] };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  if (body.consent !== true) return NextResponse.json({ error: "no_consent" }, { status: 403 });
  const events = Array.isArray(body.events) ? body.events.slice(0, MAX_EVENTS) : [];
  if (events.length === 0) return NextResponse.json({ ok: true, stored: 0 });

  // 사용자(anon_id)·회차별로 나눠 저장합니다.
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const e of events) {
    const round = safeSegment(e.test_round);
    const anon = safeSegment(e.anon_id);
    if (!round || !anon || typeof e.event_id !== "string" || typeof e.name !== "string") continue;
    const key = `${round}/${anon}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }

  let stored = 0;
  for (const [key, list] of groups) {
    // 같은 이벤트 묶음은 같은 파일 이름이 되어(내용 해시), 재전송해도 중복 저장되지 않습니다.
    const ids = list.map((e) => String(e.event_id)).sort().join(",");
    const hash = createHash("sha1").update(ids).digest("hex").slice(0, 16);
    await putJson(`data/${key.split("/")[0]}/events/${key.split("/")[1]}/${hash}.json`, list);
    stored += list.length;
  }
  return NextResponse.json({ ok: true, stored });
}
