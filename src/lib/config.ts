/**
 * V1 사용자 테스트용 기능 스위치.
 * 기본값은 "테스트 모드"(전부 꺼짐)이며, 기존 기능은 코드에 그대로 남아 있습니다.
 * 되살리려면 해당 환경변수를 "true"로 넣고 다시 빌드하면 됩니다.
 *
 *  NEXT_PUBLIC_LOGIN_ENABLED       구글 로그인·리마인드 메일
 *  NEXT_PUBLIC_OCR_ENABLED         상품 캡처 OCR·누끼·크롭 등록 화면
 *  NEXT_PUBLIC_ONBOARDING_ENABLED  이름·단위 고르기 온보딩
 *  NEXT_PUBLIC_DEFER_ENABLED       "아직 고민돼요"(고민 이유·다시 묻기) 경로
 */
export const isOcrEnabled = () => process.env.NEXT_PUBLIC_OCR_ENABLED === "true";
export const isOnboardingEnabled = () =>
  process.env.NEXT_PUBLIC_ONBOARDING_ENABLED === "true";
export const isDeferEnabled = () => process.env.NEXT_PUBLIC_DEFER_ENABLED === "true";
