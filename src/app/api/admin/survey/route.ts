import { NextResponse } from "next/server";
import { adminKeyOk, safeSegment } from "@/lib/server/store";
import { surveyRound } from "@/lib/server/surveyEnv";
import { QUOTE_CATEGORIES, loadSurvey, quotes, summarize, userDetails } from "@/lib/server/surveyAdmin";
import { listPaths, storageReady } from "@/lib/server/surveyStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 관리자 전용: 후속 설문 응답 + 기존 테스트 기록(사용자별 상세·요약·발언) */
export async function GET(request: Request) {
  if (!adminKeyOk(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!storageReady()) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const all = await listPaths("data/");
  const current = surveyRound();
  const rounds = [
    ...new Set([...all.map((p) => p.split("/")[1]).filter(Boolean), ...(current ? [current] : [])]),
  ].sort();
  const round = safeSegment(url.searchParams.get("round") ?? "") ?? current ?? rounds[rounds.length - 1];
  if (!round) return NextResponse.json({ rounds, round: null });

  const d = await loadSurvey(round, safeSegment(url.searchParams.get("env") ?? ""));
  // 기존 "테스트 데이터" 탭의 사용자 카드에 설문 응답 여부만 표시하기 위한 가벼운 응답
  if (url.searchParams.get("brief") === "1") {
    const resp = new Map(d.responses.map((r) => [r.anon_id, r.submitted_at]));
    const started = new Set(d.started.map((s) => s.anon_id));
    return NextResponse.json({
      env: d.env,
      users: Object.fromEntries(
        d.users.map((u) => [
          u.anon_id,
          resp.has(u.anon_id)
            ? { status: "submitted", at: resp.get(u.anon_id) }
            : { status: started.has(u.anon_id) ? "started" : "not_started", at: null },
        ])
      ),
    });
  }
  return NextResponse.json({
    rounds,
    round,
    env: d.env,
    envs: d.envs,
    live_env: d.live,
    summary: summarize(d),
    users: userDetails(d),
    quote_categories: QUOTE_CATEGORIES,
    quotes: quotes(d),
    conflicts: d.conflicts,
  });
}
