"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { ItemThumb } from "@/components/ItemThumb";
import { Screen } from "@/components/Screen";
import { useApp } from "@/context/AppContext";
import { trackEvent } from "@/lib/analytics/tracker";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { formatKrw, formatMonthDay, formatRelativeDate } from "@/lib/utils/format";
import type { DecisionStatus, WishItem } from "@/types";
import { formatConcerns } from "@/lib/constants/concerns";

const TABS: [DecisionStatus, string][] = [
  ["thinking", "고민 중"],
  ["bought", "구매 결정"],
  ["resisted", "구매 포기"],
];

export default function ArchivePage() {
  const router = useRouter();
  const { hydrated, profile, boughtItems, resistedItems, pendingRevisitItems, deleteItem, signOut } =
    useApp();
  const [tab, setTab] = useState<DecisionStatus>("thinking");
  const lists = { thinking: pendingRevisitItems, bought: boughtItems, resisted: resistedItems };
  const list = lists[tab];

  // 보관함을 열었을 때 쌓인 기록 수
  useEffect(() => {
    if (!hydrated) return;
    trackEvent("archive_viewed", {
      bought: boughtItems.length,
      resisted: resistedItems.length,
      thinking: pendingRevisitItems.length,
    });
    // 열 때 한 번만 기록합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // 고민 중인 것이 없으면 기록이 있는 탭을 먼저 보여줍니다.
  useEffect(() => {
    if (!hydrated || pendingRevisitItems.length > 0) return;
    if (boughtItems.length > 0) setTab("bought");
    else if (resistedItems.length > 0) setTab("resisted");
    // 처음 한 번만 고릅니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const onServer = profile?.authMode === "google" && isSupabaseConfigured();
  const storageNote = onServer
    ? "계정에 저장돼요. 상품 이미지는 이 기기에만 있어요."
    : profile?.authMode === "demo-google"
      ? "데모 로그인이라 이 기기에만 저장돼요."
      : "로그인하지 않아 이 기기의 브라우저에만 저장돼요. 브라우저 데이터를 지우면 사라져요.";

  const card = (item: WishItem) => (
    <li key={item.id} className="rounded-2xl border border-mono-border p-3">
      <div className="flex items-center gap-3">
        <ItemThumb src={item.imageUrl} alt={item.name} size={72} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2">{item.name}</p>
          <p className="text-sm text-mono-secondary">{formatKrw(item.price)}</p>
          <p className="text-xs text-mono-muted">
            {formatRelativeDate(item.decidedAt ?? item.createdAt)}
            {item.status === "thinking" && item.revisitAt
              ? ` · ${formatMonthDay(item.revisitAt)}에 다시 생각하기`
              : ""}
          </p>
        </div>
        <button
          type="button"
          aria-label={`${item.name} 삭제`}
          className="self-start p-1 text-mono-muted hover:text-mono-ink"
          onClick={() => {
            if (window.confirm(`'${item.name}' 기록을 지울까요?`)) {
              trackEvent("archive_item_deleted", {
                item_id: item.id,
                product_id: item.productId ?? item.id,
                status: item.status,
              });
              deleteItem(item.id);
            }
          }}
        >
          <Trash2 size={18} />
        </button>
      </div>
      {item.status === "thinking" && (
        <>
          {item.concern && (
            <p className="mt-2 whitespace-pre-line rounded-xl bg-mono-subtle px-3 py-2 text-sm">
              {formatConcerns(item.concern)}
            </p>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" className="flow-outline" onClick={() => router.push(`/card?id=${item.id}`)}>
              고민 카드
            </button>
            <button type="button" className="flow-primary" onClick={() => router.push(`/revisit?id=${item.id}`)}>
              고민 이어가기
            </button>
          </div>
        </>
      )}
    </li>
  );

  return (
    <Screen
      step="archive"
      title="보관함"
      showArchive={false}
      footer={
        <>
          <button type="button" className="btn-primary" onClick={() => router.push("/register")}>
            다른 물건 비교하기
          </button>
          {profile?.isLoggedIn && (
            <button
              type="button"
              className="text-link mx-auto block"
              onClick={async () => {
                await signOut();
                router.push("/");
              }}
            >
              로그아웃
            </button>
          )}
        </>
      }
    >
      <p className="mb-3 text-xs text-mono-muted">{storageNote}</p>
      <div className="grid grid-cols-3 border-b border-mono-border" role="tablist">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              if (key !== tab) trackEvent("archive_tab_changed", { from: tab, to: key });
              setTab(key);
            }}
            className={`-mb-px border-b-2 py-3 text-sm ${
              tab === key ? "border-mono-ink" : "border-transparent text-mono-muted"
            }`}
          >
            {label} {lists[key].length}
          </button>
        ))}
      </div>

      {list.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-3">{list.map(card)}</ul>
      ) : (
        <p className="py-12 text-center text-sm text-mono-muted">아직 비어 있어요</p>
      )}
    </Screen>
  );
}
