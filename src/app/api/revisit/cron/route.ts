import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { formatKrw } from "@/lib/utils/format";
import { formatConcerns } from "@/lib/constants/concerns";

export const runtime = "nodejs";

interface DueWishItem {
  id: string;
  user_id: string;
  name: string;
  price: number;
  revisit_days: number | null;
  concern: string | null;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  );
}

/**
 * Vercel Cron (매일 1회)으로 실행되어
 * 구글 로그인 후 1일 / 3일 / 7일 뒤 다시 묻기를 신청한 유저에게 Resend 메일을 발송합니다.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  // 시크릿이 없으면 누구나 메일 발송을 트리거할 수 있으므로 항상 요구합니다.
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resendApiKey = process.env.RESEND_API_KEY;

  if (!supabaseUrl || !serviceRoleKey || !resendApiKey) {
    return NextResponse.json({
      ok: false,
      skipped: true,
      reason: "Supabase Service Role 또는 Resend 환경변수가 설정되지 않았습니다.",
    });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const resend = new Resend(resendApiKey);
  const fromEmail =
    process.env.RESEND_FROM_EMAIL || "살까 말까 <noreply@salkka.kr>";
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL || "https://salkka-malkka.vercel.app";

  const nowIso = new Date().toISOString();

  const { data: dueItems, error } = await supabase
    .from("wish_items")
    .select("id, user_id, name, price, revisit_days, concern")
    .eq("status", "thinking")
    .eq("revisit_email_sent", false)
    .lte("revisit_at", nowIso)
    .limit(50);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const items = (dueItems ?? []) as DueWishItem[];
  let sentCount = 0;

  for (const item of items) {
    // profiles.email은 유저가 바꿀 수 있으므로, 수신 주소는 인증 계정에서 가져옵니다.
    const { data: auth } = await supabase.auth.admin.getUserById(item.user_id);
    const email = auth.user?.email;
    if (!email) continue;

    const reason = item.concern
      ? `<p style="font-size:12px;color:#737373;margin:0 0 6px;">그때 고민했던 이유</p>
         <p style="font-size:16px;font-weight:700;margin:0 0 8px;">${escapeHtml(formatConcerns(item.concern)).replace(/\n/g, "<br>")}</p>`
      : "";

    try {
      const { error: sendFailed } = await resend.emails.send({
        from: fromEmail,
        to: email,
        subject: `[살까 말까] 그때 고민했던 '${item.name}', 기억나요?`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', sans-serif; max-width: 402px; margin: 0 auto; padding: 32px 24px; color: #141414;">
            <h1 style="font-size: 26px; line-height: 37px; margin: 0 0 8px;">그때 고민했던 ${escapeHtml(item.name)},<br>기억나요?</h1>
            <p style="font-size: 14px; color: #6e6e6e; margin: 0 0 28px;">살까 말까 · 구매 리마인드</p>
            <div style="background: #f7f7f7; border-radius: 16px; padding: 20px; margin-bottom: 16px;">
              <p style="font-size: 17px; font-weight: 700; margin: 0 0 4px;">${escapeHtml(item.name)}</p>
              <p style="font-size: 15px; color: #666666; margin: 0;">${formatKrw(item.price)}</p>
            </div>
            <div style="background: #f6f6f6; border-radius: 16px; padding: 14px 16px; margin-bottom: 28px;">
              ${reason}
              <p style="font-size: 14px; color: #6e6e6e; margin: 0;">지금도 이 가격을 지불할 만큼 갖고 싶은가요?</p>
            </div>
            <a href="${siteUrl}/revisit?id=${item.id}" style="display: block; text-align: center; background: #131313; color: #ffffff; text-decoration: none; padding: 16px; border-radius: 14px; font-size: 16px; font-weight: 500;">
              다시 생각해 보기
            </a>
          </div>
        `,
      });

      if (sendFailed) throw new Error(sendFailed.message);

      await supabase
        .from("wish_items")
        .update({ revisit_email_sent: true })
        .eq("id", item.id);

      sentCount += 1;
    } catch (sendError) {
      console.error("[/api/revisit/cron] send failed:", item.id, sendError);
    }
  }

  return NextResponse.json({
    ok: true,
    checked: items.length,
    sent: sentCount,
  });
}
