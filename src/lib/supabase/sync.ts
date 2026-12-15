/**
 * 로그인 유저의 프로필/보관함을 Supabase에 동기화합니다.
 * 다시 묻기 메일(cron)은 이 테이블을 읽습니다. 이미지는 올리지 않고 기기에만 둡니다.
 */
import type { User } from "@supabase/supabase-js";
import { DEFAULT_UNIT_IDS } from "@/lib/constants/units";
import { createClient } from "@/lib/supabase/client";
import type { UserProfile, WishItem } from "@/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getSession() {
  const supabase = createClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session ? { supabase, userId: data.session.user.id } : null;
}

function toRow(item: WishItem, userId: string) {
  return {
    id: item.id,
    user_id: userId,
    name: item.name,
    price: item.price,
    bg_removed: item.bgRemoved,
    status: item.status,
    scale_rounds: item.scaleRounds,
    concern: item.concern ?? null,
    revisit_days: item.revisitDays ?? null,
    revisit_at: item.revisitAt ?? null,
    revisit_email_sent: item.revisitEmailSent ?? false,
    created_at: item.createdAt,
    decided_at: item.decidedAt ?? null,
  };
}

function fromRow(row: ReturnType<typeof toRow>): WishItem {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    imageUrl: null,
    bgRemoved: row.bg_removed,
    status: row.status,
    scaleRounds: row.scale_rounds ?? [],
    concern: row.concern,
    revisitDays: row.revisit_days,
    revisitAt: row.revisit_at,
    revisitEmailSent: row.revisit_email_sent,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  };
}

export async function pushProfile(profile: UserProfile): Promise<void> {
  if (profile.authMode !== "google") return;
  const session = await getSession();
  if (!session) return;
  const { error } = await session.supabase.from("profiles").upsert({
    id: session.userId,
    name: profile.name,
    email: profile.email,
    selected_unit_ids: profile.selectedUnitIds,
    email_opt_in_default: profile.emailOptInDefault,
    updated_at: new Date().toISOString(),
  });
  if (error) console.warn("[sync] profile:", error.message);
}

export async function pushItem(item: WishItem): Promise<void> {
  const session = await getSession();
  if (!session || !UUID.test(item.id)) return;
  const { error } = await session.supabase
    .from("wish_items")
    .upsert(toRow(item, session.userId));
  if (error) console.warn("[sync] item:", error.message);
}

export async function deleteRemoteItem(itemId: string): Promise<void> {
  const session = await getSession();
  if (!session || !UUID.test(itemId)) return;
  const { error } = await session.supabase
    .from("wish_items")
    .delete()
    .eq("id", itemId);
  if (error) console.warn("[sync] delete:", error.message);
}

export async function pullAndMerge(
  user: User,
  local: UserProfile | null,
  localItems: WishItem[]
): Promise<{ profile: UserProfile; items: WishItem[] }> {
  const supabase = createClient()!;
  const [remoteProfile, remoteItems] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("wish_items").select("*").order("created_at", { ascending: false }),
  ]);
  if (remoteProfile.error) throw remoteProfile.error;
  if (remoteItems.error) throw remoteItems.error;

  const saved = remoteProfile.data;
  const profile: UserProfile = {
    id: user.id,
    name:
      saved?.name ||
      local?.name ||
      (user.user_metadata?.full_name as string | undefined) ||
      "",
    email: user.email ?? null,
    isLoggedIn: true,
    authMode: "google",
    selectedUnitIds:
      saved?.selected_unit_ids ?? local?.selectedUnitIds ?? DEFAULT_UNIT_IDS,
    emailOptInDefault: saved ? saved.email_opt_in_default : 3,
    createdAt: local?.createdAt ?? new Date().toISOString(),
  };

  const byId = new Map(localItems.map((item) => [item.id, item]));
  for (const row of remoteItems.data ?? []) {
    const remote = fromRow(row);
    const mine = byId.get(remote.id);
    // 서버 기록 우선. 단, 기기에서만 결정이 끝난 경우는 그 결정을 살립니다.
    const keepLocal = mine && mine.status !== "thinking" && remote.status === "thinking";
    byId.set(
      remote.id,
      keepLocal ? mine : { ...remote, imageUrl: mine?.imageUrl ?? null }
    );
  }
  const items = [...byId.values()].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  // 비로그인 때 만든 기록을 계정으로 옮깁니다.
  const remoteStatus = new Map(
    (remoteItems.data ?? []).map((row) => [row.id as string, row.status as string])
  );
  const toUpload = items.filter(
    (item) => UUID.test(item.id) && remoteStatus.get(item.id) !== item.status
  );
  if (!saved) await pushProfile(profile);
  if (toUpload.length > 0) {
    const { error } = await supabase
      .from("wish_items")
      .upsert(toUpload.map((item) => toRow(item, user.id)));
    if (error) console.warn("[sync] upload:", error.message);
  }

  return { profile, items };
}
