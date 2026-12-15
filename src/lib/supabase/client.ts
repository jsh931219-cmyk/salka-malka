import { createBrowserClient } from "@supabase/ssr";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * 가짜(데모) 구글 로그인은 개발 환경에서만 씁니다.
 * 공개 배포(production)에서는 Supabase가 연결되기 전까지 구글 로그인을 막습니다.
 */
export function isDemoLoginEnabled(): boolean {
  return process.env.NODE_ENV !== "production";
}

/** 구글 로그인 버튼을 쓸 수 있는지: 진짜 로그인(Supabase)이거나, 개발 환경의 데모 로그인 */
export function isGoogleLoginAvailable(): boolean {
  return isSupabaseConfigured() || isDemoLoginEnabled();
}

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return null;
  }

  return createBrowserClient(url, anonKey);
}
