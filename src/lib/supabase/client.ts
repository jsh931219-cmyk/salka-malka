import { createBrowserClient } from "@supabase/ssr";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * 로그인 기능 스위치. 사용자 테스트(V1) 동안은 꺼 두어 누구나 로그인 없이 씁니다.
 * 로그인을 되살리려면 환경변수 NEXT_PUBLIC_LOGIN_ENABLED=true 만 넣으면 됩니다.
 */
export function isLoginEnabled(): boolean {
  return process.env.NEXT_PUBLIC_LOGIN_ENABLED === "true";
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
  return isLoginEnabled() && (isSupabaseConfigured() || isDemoLoginEnabled());
}

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return null;
  }

  return createBrowserClient(url, anonKey);
}
