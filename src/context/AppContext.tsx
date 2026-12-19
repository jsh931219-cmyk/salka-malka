"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { DEFAULT_UNIT_IDS, sanitizeUnitIds } from "@/lib/constants/units";
import { installGlobalTracking } from "@/lib/analytics/screen";
import {
  countOnce,
  initAnalytics,
  readCounter,
  setAnalyticsNickname,
  sinceMark,
  trackAppOpened,
  trackEvent,
  trackOnce,
} from "@/lib/analytics/tracker";
import {
  clearProfile,
  loadDraft,
  loadItems,
  loadProfile,
  saveDraft,
  saveItems,
  saveProfile,
} from "@/lib/storage/localStore";
import {
  createClient,
  isDemoLoginEnabled,
  isLoginEnabled,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import {
  deleteRemoteItem,
  pullAndMerge,
  pushItem,
  pushProfile,
} from "@/lib/supabase/sync";
import { createUuid } from "@/lib/utils/id";
import type {
  DecisionStatus,
  DraftItem,
  RevisitIntervalDays,
  ScaleRoundChoice,
  UserProfile,
  WishItem,
} from "@/types";

interface AppContextValue {
  hydrated: boolean;
  profile: UserProfile | null;
  items: WishItem[];
  draft: DraftItem | null;
  pendingRevisitItems: WishItem[];
  boughtItems: WishItem[];
  resistedItems: WishItem[];
  startGuestSession: () => UserProfile;
  signInWithGoogle: (
    next?: string
  ) => Promise<{ mode: "supabase" | "demo" | "error" }>;
  signOut: () => Promise<void>;
  updateUserName: (name: string) => void;
  updateSelectedUnits: (unitIds: string[]) => void;
  updateEmailOptInDefault: (days: RevisitIntervalDays | null) => void;
  setDraftItem: (draft: DraftItem | null) => void;
  saveDecision: (params: {
    draft: DraftItem;
    status: DecisionStatus;
    scaleRounds: ScaleRoundChoice[];
    revisitDays?: RevisitIntervalDays | null;
  }) => WishItem;
  resolveThinkingItem: (
    itemId: string,
    outcome: "bought" | "resisted"
  ) => void;
  rescheduleItem: (
    itemId: string,
    days: RevisitIntervalDays | null
  ) => WishItem | null;
  deleteItem: (itemId: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [items, setItems] = useState<WishItem[]>([]);
  const [draft, setDraftState] = useState<DraftItem | null>(null);

  // 화면 이탈·클릭·오류 기록은 앱 전체에 한 번만 설치합니다.
  // 후속 설문(/survey)은 별도 퍼널이라, 설문 화면의 클릭·이탈이 V1 기록에 섞이지 않게 건너뜁니다.
  useEffect(() => {
    if (window.location.pathname.startsWith("/survey")) return;
    return installGlobalTracking();
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      let nextProfile = loadProfile();
      let nextItems = loadItems();
      initAnalytics(nextProfile?.id);
      setAnalyticsNickname(nextProfile?.name);
      // 서비스 접속(탭당 1회). 설문 접속은 V1 app_opened에 반영하지 않습니다.
      if (!window.location.pathname.startsWith("/survey")) trackAppOpened();

      // 이전에 고른 비교 항목 중 지금은 없는 것이 있으면 걸러 냅니다.
      if (nextProfile) {
        const cleaned = sanitizeUnitIds(nextProfile.selectedUnitIds);
        if (cleaned.join() !== nextProfile.selectedUnitIds.join()) {
          nextProfile = { ...nextProfile, selectedUnitIds: cleaned };
          saveProfile(nextProfile);
        }
      }

      // 로그인 기능이 꺼져 있으면(V1 테스트) 예전 로그인 프로필도 익명 프로필로 다룹니다.
      // 기록(items)과 id는 그대로 두어, 로그인을 다시 켜도 복구할 수 있습니다.
      if (!isLoginEnabled() && nextProfile && nextProfile.authMode !== "guest") {
        nextProfile = {
          ...nextProfile,
          isLoggedIn: false,
          authMode: "guest",
          email: null,
        };
        saveProfile(nextProfile);
      }

      // Supabase 세션이 있으면 서버의 프로필/보관함과 합칩니다.
      const supabase =
        isLoginEnabled() && isSupabaseConfigured() ? createClient() : null;
      if (supabase) {
        try {
          const { data } = await supabase.auth.getSession();
          const user = data.session?.user;
          if (user) {
            const merged = await pullAndMerge(user, nextProfile, nextItems);
            nextProfile = merged.profile;
            nextItems = merged.items;
            saveProfile(nextProfile);
            saveItems(nextItems);
          } else if (nextProfile?.authMode === "google") {
            // 세션이 만료된 경우: 비로그인 상태로 전환
            nextProfile = {
              ...nextProfile,
              isLoggedIn: false,
              authMode: "guest",
              email: null,
            };
            saveProfile(nextProfile);
          }
        } catch (error) {
          console.warn("[sync] 서버 동기화 실패, 기기 데이터를 사용합니다.", error);
        }
      }

      if (cancelled) return;
      setProfile(nextProfile);
      setItems(nextItems);
      setDraftState(loadDraft());
      setHydrated(true);
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistProfile = useCallback((next: UserProfile) => {
    setProfile(next);
    saveProfile(next);
    void pushProfile(next);
  }, []);

  const startGuestSession = useCallback((): UserProfile => {
    if (profile) {
      return profile;
    }
    const next: UserProfile = {
      id: createUuid(),
      name: "",
      email: null,
      isLoggedIn: false,
      authMode: "guest",
      selectedUnitIds: DEFAULT_UNIT_IDS,
      emailOptInDefault: null,
      createdAt: new Date().toISOString(),
    };
    persistProfile(next);
    return next;
  }, [persistProfile, profile]);

  const signInWithGoogle = useCallback(async (
    nextPath?: string
  ): Promise<{ mode: "supabase" | "demo" | "error" }> => {
    // 로그인 기능이 꺼져 있으면 아무것도 하지 않습니다.
    if (!isLoginEnabled()) return { mode: "error" };

    trackEvent("auth_started", { mode: "google" });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      const query = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";
      const result = await supabase?.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/api/auth/callback${query}`,
        },
      });
      // 실제 로그인이 실패했을 때 데모 로그인으로 넘어가지 않습니다.
      return { mode: !result || result.error ? "error" : "supabase" };
    }

    // 공개 배포에서는 가짜 로그인을 만들지 않습니다.
    if (!isDemoLoginEnabled()) return { mode: "error" };

    // Supabase 환경변수가 없는 로컬 개발 환경용 Google 데모 로그인
    const next: UserProfile = {
      id: profile?.id ?? createUuid(),
      name: profile?.name ?? "",
      email: profile?.email ?? "hello@salkka.kr",
      isLoggedIn: true,
      authMode: "demo-google",
      selectedUnitIds: profile?.selectedUnitIds ?? DEFAULT_UNIT_IDS,
      emailOptInDefault: profile?.emailOptInDefault ?? 3,
      createdAt: profile?.createdAt ?? new Date().toISOString(),
    };
    persistProfile(next);
    return { mode: "demo" };
  }, [persistProfile, profile]);

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
    }
    // 계정 기록은 서버에 있으므로, 공용 기기에 남지 않게 비웁니다.
    if (profile?.authMode === "google") {
      saveItems([]);
      setItems([]);
    }
    clearProfile();
    setProfile(null);
  }, [profile?.authMode]);

  const updateUserName = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      const base: UserProfile = profile ?? {
        id: createUuid(),
        name: trimmed,
        email: null,
        isLoggedIn: false,
        authMode: "guest",
        selectedUnitIds: DEFAULT_UNIT_IDS,
        emailOptInDefault: null,
        createdAt: new Date().toISOString(),
      };
      const next: UserProfile = { ...base, name: trimmed };
      persistProfile(next);
      // 닉네임을 익명 ID와 연결합니다. 이후 모든 이벤트에 함께 기록돼요.
      setAnalyticsNickname(trimmed);
      trackEvent("nickname_saved", {
        nickname: trimmed,
        nickname_length: trimmed.length,
        is_first: !profile?.name,
        changed: (profile?.name ?? "") !== trimmed,
      });
    },
    [persistProfile, profile]
  );

  const updateSelectedUnits = useCallback(
    (unitIds: string[]) => {
      const normalized = sanitizeUnitIds(unitIds);
      const base: UserProfile = profile ?? {
        id: createUuid(),
        name: "",
        email: null,
        isLoggedIn: false,
        authMode: "guest",
        selectedUnitIds: normalized,
        emailOptInDefault: null,
        createdAt: new Date().toISOString(),
      };
      const next: UserProfile = { ...base, selectedUnitIds: normalized };
      persistProfile(next);
      trackEvent("units_selected", {
        unit_ids: normalized, // 고른 순서 그대로
        count: normalized.length,
      });
    },
    [persistProfile, profile]
  );

  const updateEmailOptInDefault = useCallback(
    (days: RevisitIntervalDays | null) => {
      if (!profile) return;
      const next: UserProfile = { ...profile, emailOptInDefault: days };
      persistProfile(next);
      trackEvent("revisit_email_opt_in", {
        enabled: days !== null,
        days,
      });
    },
    [persistProfile, profile]
  );

  const setDraftItem = useCallback((nextDraft: DraftItem | null) => {
    setDraftState(nextDraft);
    saveDraft(nextDraft);
  }, []);

  const saveDecision = useCallback(
    ({
      draft: currentDraft,
      status,
      scaleRounds,
      revisitDays = null,
    }: {
      draft: DraftItem;
      status: DecisionStatus;
      scaleRounds: ScaleRoundChoice[];
      revisitDays?: RevisitIntervalDays | null;
    }): WishItem => {
      const now = new Date();
      const revisitAt =
        status === "thinking" && revisitDays
          ? new Date(
              now.getTime() + revisitDays * 24 * 60 * 60 * 1000
            ).toISOString()
          : null;

      const newItem: WishItem = {
        id: createUuid(),
        productId: currentDraft.productId,
        name: currentDraft.name,
        price: currentDraft.price,
        imageUrl: currentDraft.imageUrl,
        bgRemoved: currentDraft.bgRemoved,
        status,
        scaleRounds,
        concern: currentDraft.concern ?? null,
        revisitDays: status === "thinking" ? revisitDays : null,
        revisitAt,
        // 로그인 없이 저장한 고민은 나중에 로그인해도 메일을 보내지 않아요.
        revisitEmailSent: status === "thinking" && !profile?.isLoggedIn,
        createdAt: now.toISOString(),
        decidedAt: status !== "thinking" ? now.toISOString() : null,
      };

      const nextItems = [newItem, ...items];
      setItems(nextItems);
      saveItems(nextItems);
      void pushItem(newItem);

      // 퍼널 이벤트: 구매 여부를 정한 순간 한 번만 기록합니다.
      if (status === "bought" || status === "resisted") {
        const productKey = currentDraft.productId ?? newItem.id;
        trackOnce(status === "bought" ? "decision_buy" : "decision_not_buy", productKey, {
          product_id: productKey,
          product_name: newItem.name,
          price: newItem.price,
          item_id: newItem.id,
          scale_wins: scaleRounds.filter((r) => r.winner === "item").length,
          scale_rounds: scaleRounds.length,
          weighing_attempts: readCounter("weighing_attempt", productKey),
          edit_count: readCounter("product_edit", productKey),
          // 저울질을 끝낸 뒤 결정하기까지 / 상품을 등록한 뒤 결정하기까지 걸린 시간
          time_to_decide_ms: sinceMark("weighing_completed", productKey),
          time_from_register_ms: sinceMark("product_registered", productKey),
          product_seq: countOnce("decision_buy") + countOnce("decision_not_buy") + 1,
          decision_changed: false,
        });
      }

      if (status === "thinking" && profile?.isLoggedIn) {
        trackEvent("revisit_email_opt_in", {
          enabled: revisitDays !== null,
          days: revisitDays,
        });
      }

      setDraftItem(null);
      return newItem;
    },
    [items, profile?.isLoggedIn, setDraftItem]
  );

  const resolveThinkingItem = useCallback(
    (itemId: string, outcome: "bought" | "resisted") => {
      const nextItems = items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              status: outcome,
              decidedAt: new Date().toISOString(),
            }
          : item
      );
      setItems(nextItems);
      saveItems(nextItems);
      const changed = nextItems.find((item) => item.id === itemId);
      if (changed) void pushItem(changed);

      trackEvent("revisit_answered", {
        itemId,
        outcome,
      });
    },
    [items]
  );

  const rescheduleItem = useCallback(
    (itemId: string, days: RevisitIntervalDays | null): WishItem | null => {
      const target = items.find((item) => item.id === itemId);
      if (!target) return null;
      const changed: WishItem = {
        ...target,
        revisitDays: days,
        revisitAt: days
          ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
          : null,
        revisitEmailSent: !profile?.isLoggedIn,
      };
      const nextItems = items.map((item) => (item.id === itemId ? changed : item));
      setItems(nextItems);
      saveItems(nextItems);
      void pushItem(changed);
      return changed;
    },
    [items, profile?.isLoggedIn]
  );

  const deleteItem = useCallback(
    (itemId: string) => {
      const nextItems = items.filter((item) => item.id !== itemId);
      setItems(nextItems);
      saveItems(nextItems);
      void deleteRemoteItem(itemId);
    },
    [items]
  );

  const pendingRevisitItems = useMemo(
    () => items.filter((i) => i.status === "thinking"),
    [items]
  );
  const boughtItems = useMemo(
    () => items.filter((i) => i.status === "bought"),
    [items]
  );
  const resistedItems = useMemo(
    () => items.filter((i) => i.status === "resisted"),
    [items]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      hydrated,
      profile,
      items,
      draft,
      pendingRevisitItems,
      boughtItems,
      resistedItems,
      startGuestSession,
      signInWithGoogle,
      signOut,
      updateUserName,
      updateSelectedUnits,
      updateEmailOptInDefault,
      setDraftItem,
      saveDecision,
      resolveThinkingItem,
      rescheduleItem,
      deleteItem,
    }),
    [
      hydrated,
      profile,
      items,
      draft,
      pendingRevisitItems,
      boughtItems,
      resistedItems,
      startGuestSession,
      signInWithGoogle,
      signOut,
      updateUserName,
      updateSelectedUnits,
      updateEmailOptInDefault,
      setDraftItem,
      saveDecision,
      resolveThinkingItem,
      rescheduleItem,
      deleteItem,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used within AppProvider");
  }
  return ctx;
}
