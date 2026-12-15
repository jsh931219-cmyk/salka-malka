import type { DraftItem, UserProfile, WishItem } from "@/types";

const PROFILE_KEY = "salkka_malkka_profile_v1";
const ITEMS_KEY = "salkka_malkka_items_v1";
const DRAFT_KEY = "salkka_malkka_draft_v1";
const REVISIT_DISMISSED_KEY = "salkka_malkka_revisit_session_dismissed";

export function loadProfile(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function saveProfile(profile: UserProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export function clearProfile(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PROFILE_KEY);
  } catch {
    // ignore
  }
}

export function loadItems(): WishItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ITEMS_KEY);
    return raw ? (JSON.parse(raw) as WishItem[]) : [];
  } catch {
    return [];
  }
}

export function saveItems(items: WishItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch {
    // 저장 공간이 부족하면 이미지를 빼고라도 결정 기록은 남깁니다.
    try {
      const slim = items.map((item) => ({ ...item, imageUrl: null }));
      window.localStorage.setItem(ITEMS_KEY, JSON.stringify(slim));
    } catch {
      // ignore
    }
  }
}

export function loadDraft(): DraftItem | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as DraftItem) : null;
  } catch {
    return null;
  }
}

export function saveDraft(draft: DraftItem | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!draft) {
      window.sessionStorage.removeItem(DRAFT_KEY);
    } else {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    }
  } catch {
    // 저장 공간이 부족하면 이미지를 빼고라도 다음 화면으로 이어지게 합니다.
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, imageUrl: null }));
    } catch {
      // ignore
    }
  }
}

export function isRevisitDismissedInSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(REVISIT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markRevisitDismissedInSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(REVISIT_DISMISSED_KEY, "1");
  } catch {
    // ignore
  }
}
