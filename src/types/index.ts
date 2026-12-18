/** 가격대 묶음: 1만 원 미만 / 1만~5만 원 미만 / 5만 원 이상 */
export type UnitTier = "snack" | "meal" | "experience";

export interface UnitDefinition {
  id: string;
  name: string;
  price: number; // KRW
  counterUnit: string; // 예: "그릇", "마리", "잔", "장"
  tier: UnitTier;
  tierLabel: string;
  indivisible?: boolean; // 반으로 나눠 셀 수 없는 것 (티켓, 여행 등)
  emoji: string; // 보조 식별자 (모노톤 UI에서는 작은 텍스트/심볼로 절제하여 사용)
}

export type DecisionStatus = "bought" | "resisted" | "thinking";

export type RevisitIntervalDays = 1 | 3 | 7;

export interface ScaleRoundChoice {
  round: number;
  alternativeLabel: string;
  alternativeUnitId: string;
  winner: "item" | "alternative";
}

export interface WishItem {
  id: string;
  name: string;
  price: number;
  imageUrl?: string | null; // 원본 또는 누끼 처리된 data URL / storage URL
  bgRemoved: boolean;
  productId?: string;
  status: DecisionStatus;
  scaleRounds: ScaleRoundChoice[];
  concern?: string | null; // 구매를 망설인 이유
  revisitDays?: RevisitIntervalDays | null;
  revisitAt?: string | null; // ISO timestamp
  revisitEmailSent?: boolean;
  createdAt: string;
  decidedAt?: string | null;
}

export interface UserProfile {
  id: string;
  name: string;
  email?: string | null;
  isLoggedIn: boolean;
  authMode: "guest" | "google" | "demo-google";
  selectedUnitIds: string[];
  emailOptInDefault: RevisitIntervalDays | null;
  createdAt: string;
}

export interface DraftItem {
  name: string;
  price: number;
  imageUrl: string | null;
  bgRemoved: boolean;
  recognizedByAi?: boolean;
  /** 분석용 익명 상품 ID (같은 상품의 등록·저울질·결정을 이어 줍니다) */
  productId?: string;
  scaleRounds?: ScaleRoundChoice[];
  concern?: string;
  /** 고민 화면에서 고르는 중인 내용. 뒤로 갔다 와도 유지합니다. */
  concernPick?: { labels: string[]; other: boolean; custom: string };
}

export type AnalyticsStep =
  | "start"
  | "onboarding_name"
  | "onboarding_units"
  | "register"
  | "scale"
  | "decide"
  | "archive"
  | "revisit"
  | "settings";

export type AnalyticsEventName =
  | "step_viewed"
  | "step_completed"
  | "auth_started"
  | "unit_preferences_saved"
  | "item_image_processed"
  | "item_image_cropped"
  | "item_ocr_read"
  | "item_registered"
  | "scale_round_chosen"
  | "decision_made"
  | "revisit_email_opt_in"
  | "revisit_answered"
  // V1 사용자 테스트 핵심 퍼널 이벤트 (Amplitude로 전송되는 것은 이 6개뿐)
  | "app_opened"
  | "product_registered"
  | "weighing_started"
  | "weighing_completed"
  | "decision_buy"
  | "decision_not_buy"
  // 공통 행동
  | "consent_given"
  | "screen_viewed"
  | "screen_left"
  | "screen_resumed"
  | "button_clicked"
  | "app_error"
  | "input_error"
  // 온보딩
  | "onboarding_started"
  | "nickname_saved"
  | "unit_toggled"
  | "units_selected"
  | "onboarding_completed"
  // 상품 등록
  | "image_attached"
  | "image_crop_cancelled"
  | "image_cropped"
  | "image_removed"
  | "image_error"
  | "product_field_edited"
  | "product_edited"
  | "registration_failed"
  // 저울질
  | "weighing_attempt_started"
  | "scale_round_viewed"
  // 결정 이후
  | "result_viewed"
  | "archive_viewed"
  | "archive_tab_changed"
  | "archive_item_deleted";
