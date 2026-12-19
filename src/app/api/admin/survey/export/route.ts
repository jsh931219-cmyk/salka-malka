import { NextResponse } from "next/server";
import { adminKeyOk, safeSegment } from "@/lib/server/store";
import { surveyRound } from "@/lib/server/surveyEnv";
import { buildCsv, loadSurvey, type CsvType } from "@/lib/server/surveyAdmin";
import { storageReady } from "@/lib/server/surveyStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = new Set<CsvType>(["users", "products", "choices", "texts", "behavior", "anonymized_quotes"]);

/** 관리자 전용: 후속 설문 CSV 내려받기 (UTF-8 BOM, 수식 실행 방지 처리) */
export async function GET(request: Request) {
  if (!adminKeyOk(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!storageReady()) return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
  const url = new URL(request.url);
  const type = url.searchParams.get("type") as CsvType;
  if (!TYPES.has(type)) return NextResponse.json({ error: "bad_type" }, { status: 400 });
  const round = safeSegment(url.searchParams.get("round") ?? "") ?? surveyRound();
  if (!round) return NextResponse.json({ error: "no_round" }, { status: 400 });

  const d = await loadSurvey(round, safeSegment(url.searchParams.get("env") ?? ""));
  return new Response(buildCsv(type, d), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="survey_${type}_${round}_${d.env}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
