/**
 * 후속 설문 정의 (브라우저·서버 공용).
 *
 * - 질문·선택지·점수 코드는 모두 여기 한 곳에 있습니다. 서버는 제출된 답을 이 정의로 다시 검증합니다.
 * - 나중에 V2 콘셉트 테스트 같은 단계를 붙이려면 SECTIONS 배열 끝에 섹션을 하나 추가하면 됩니다.
 *   (이번 작업에서는 V2 영상·질문을 넣지 않았습니다.)
 */

export const SURVEY_VERSION = "followup-1.1";
/** 주관식에 쓸 말이 없을 때 안내하는 문구 */
export const NO_OPINION_HINT = "특별한 의견이 없으면 '없어요'라고 적어 주세요.";
export const CONSENT_VERSION = "survey-consent-1";

/* ───────────── 타입 ───────────── */

export interface Option {
  code: string;
  label: string;
  /** 5점 척도 등 순서가 있는 선택지의 점수. 순서가 없으면 null */
  score: number | null;
}

export type Answer = string | string[];
export type Answers = Record<string, Answer>;

/** 설문을 보여 줄 때 서버가 계산해 주는 상황 (질문 분기에 쓰입니다) */
export interface SurveyCtx {
  /** 선택한 상품 이름 (없으면 "") */
  productName: string;
  /** 선택한 상품에 저울질을 마친 기록이 있는지 */
  hasWeighing: boolean;
  /** 선택한 상품에 구매 결정 기록이 있는지 */
  hasDecision: boolean;
  /** 기존 서비스에서 내린 결정 */
  decision: "buy" | "not_buy" | null;
  /** 구매 결정까지 마친 상품이 하나도 없는 사용자인지 (중간 이탈 질문을 보여줘요) */
  isDropout: boolean;
}

export type QuestionKind = "single" | "multi" | "scale" | "text";

export interface Question {
  id: string;
  /** 답변 저장 시 쓰는 짧은 이름 (CSV 열 이름 등) */
  label: string;
  kind: QuestionKind;
  required: (ctx: SurveyCtx) => boolean;
  visible: (ctx: SurveyCtx) => boolean;
  title: (ctx: SurveyCtx) => string;
  hint?: string;
  options?: Option[];
  /** 다른 선택지와 함께 고를 수 없는 선택지 */
  exclusiveCode?: string;
  /** 고르면 직접 입력란이 열리는 선택지. 입력값은 `${id}__other`에 저장됩니다. */
  otherCode?: string;
  /** 객관식 아래에 붙는 선택형 주관식 (중간 이탈 질문용) */
  followUp?: { id: string; hint: string };
  maxLength?: number;
  placeholder?: string;
}

export interface Page {
  id: string;
  questions: string[];
  /** 질문 위에 보여 줄 영상 (V2 콘셉트 단계) */
  media?: { kind: "video"; src: string; poster?: string; mime: string; intro: string };
}

export interface Section {
  id: string;
  title: string;
  pages: Page[];
}

/* ───────────── 선택지 ───────────── */

const scale = (labels: string[]): Option[] =>
  labels.map((label, i) => ({ code: `s${i + 1}`, label, score: i + 1 }));

export const PURCHASE_STATUS: Option[] = [
  { code: "purchased", label: "실제로 구매했어요.", score: null },
  { code: "not_purchased", label: "구매하지 않기로 했어요.", score: null },
  { code: "undecided", label: "아직 고민 중이에요.", score: null },
];

export const INTENT_CHANGE: Option[] = [
  { code: "much_less", label: "많이 줄어들었어요.", score: 1 },
  { code: "little_less", label: "조금 줄어들었어요.", score: 2 },
  { code: "same", label: "달라지지 않았어요.", score: 3 },
  { code: "little_more", label: "조금 커졌어요.", score: 4 },
  { code: "much_more", label: "많이 커졌어요.", score: 5 },
];

export const PRICE_REALISM = scale([
  "전혀 그렇지 않아요.",
  "그렇지 않아요.",
  "보통이에요.",
  "그래요.",
  "매우 그래요.",
]);

export const DECISION_HELP = scale([
  "전혀 도움이 되지 않았어요.",
  "별로 도움이 되지 않았어요.",
  "보통이에요.",
  "조금 도움이 되었어요.",
  "매우 도움이 되었어요.",
]);

export const PAIN_POINTS: Option[] = [
  { code: "understand_service", label: "서비스가 무엇을 하는지 처음에 이해하기 어려웠어요.", score: null },
  { code: "choose_units", label: "비교할 소비 항목을 선택하기 어려웠어요.", score: null },
  { code: "register_product", label: "상품을 등록하는 과정이 번거로웠어요.", score: null },
  { code: "unrealistic_units", label: "비교 항목이나 환산 금액이 와닿지 않았어요.", score: null },
  { code: "weighing_tedious", label: "저울질 과정이 지루하거나 번거로웠어요.", score: null },
  { code: "hard_to_decide", label: "구매 여부를 결정하기 어려웠어요.", score: null },
  { code: "none", label: "특별히 불편한 부분은 없었어요.", score: null },
  { code: "other", label: "기타", score: null },
];

export const WEIGHING_COUNT: Option[] = [
  { code: "too_few", label: "너무 적었어요.", score: null },
  { code: "just_right", label: "적당했어요.", score: null },
  { code: "too_many", label: "너무 많았어요.", score: null },
];

export const REUSE_INTENT = scale([
  "전혀 없어요.",
  "별로 없어요.",
  "잘 모르겠어요.",
  "있어요.",
  "매우 있어요.",
]);

export const DROPOUT_REASONS: Option[] = [
  { code: "hard_to_use", label: "서비스를 어떻게 사용해야 하는지 이해하기 어려웠어요.", score: null },
  { code: "tedious", label: "사용 과정이 번거로웠어요.", score: null },
  { code: "no_product", label: "구매를 고민하는 상품이 없었어요.", score: null },
  { code: "not_interesting", label: "저울질에 흥미를 느끼지 못했어요.", score: null },
  { code: "error", label: "오류가 발생했어요.", score: null },
  { code: "no_time", label: "시간이 부족했어요.", score: null },
  { code: "other", label: "기타", score: null },
];

export const V2_HELP_DECISION = scale([
  "전혀 도움이 되지 않을 것 같아요.",
  "별로 도움이 되지 않을 것 같아요.",
  "보통이에요.",
  "도움이 될 것 같아요.",
  "매우 도움이 될 것 같아요.",
]);

export const V2_TRY_INTENT = scale([
  "전혀 이용하고 싶지 않아요.",
  "별로 이용하고 싶지 않아요.",
  "보통이에요.",
  "이용해 보고 싶어요.",
  "매우 이용해 보고 싶어요.",
]);

/* ───────────── 말투 도우미 ───────────── */

/** 받침 유무에 따라 을/를을 붙입니다. 한글이 아니면 "을(를)" */
export function eulReul(word: string): string {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return `${word}${(code - 0xac00) % 28 === 0 ? "를" : "을"}`;
  return `${word}을(를)`;
}

/* ───────────── 질문 ───────────── */

const always = () => true;
const productAnswerable = (c: SurveyCtx) => c.hasWeighing;
const decided = (c: SurveyCtx) => c.hasDecision;

export const QUESTIONS: Question[] = [
  {
    id: "purchase_status",
    label: "실제 구매 여부",
    kind: "single",
    required: always,
    visible: decided,
    title: (c) =>
      c.decision === "buy"
        ? `당시 ${eulReul(c.productName)} 구매하겠다고 결정하셨는데, 실제로 구매하셨나요?`
        : `당시 ${eulReul(c.productName)} 구매하지 않겠다고 결정하셨는데, 실제로도 구매하지 않으셨나요?`,
    options: PURCHASE_STATUS,
  },
  {
    id: "purchase_reason",
    label: "구매 결정 이유",
    kind: "text",
    required: always,
    visible: decided,
    title: () => "그렇게 결정한 가장 큰 이유는 무엇인가요?",
    hint: "한 문장 정도로 편하게 작성해 주세요.",
    maxLength: 300,
    placeholder: "예) 지금 꼭 필요하지는 않다고 느꼈어요",
  },
  {
    id: "intent_change",
    label: "구매 의향 변화",
    kind: "single",
    required: always,
    visible: productAnswerable,
    title: () => "저울질 이후 상품을 구매하고 싶은 마음이 어떻게 달라졌나요?",
    options: INTENT_CHANGE,
  },
  {
    id: "price_realism",
    label: "가격 체감 점수",
    kind: "scale",
    required: always,
    visible: productAnswerable,
    title: () => "상품 가격을 다른 소비로 비교했을 때, 가격이 더 실감 나게 느껴졌나요?",
    options: PRICE_REALISM,
  },
  {
    id: "decision_help",
    label: "의사결정 도움 점수",
    kind: "scale",
    required: always,
    visible: productAnswerable,
    title: () => "저울질이 구매 여부를 결정하는 데 도움이 되었나요?",
    options: DECISION_HELP,
  },
  {
    id: "weighing_thoughts",
    label: "저울질 당시 생각",
    kind: "text",
    required: always,
    visible: productAnswerable,
    title: () => "저울질하면서 어떤 생각이나 느낌이 들었나요?",
    hint: "기억에 남는 비교 항목이나 그때 들었던 생각을 자유롭게 적어 주세요.",
    maxLength: 500,
  },
  {
    id: "dropout_reasons",
    label: "중간 이탈 이유",
    kind: "multi",
    required: always,
    visible: (c) => c.isDropout,
    title: () => "서비스 이용을 중간에 멈춘 이유가 무엇인가요?",
    hint: "해당하는 것을 모두 골라 주세요.",
    options: DROPOUT_REASONS,
    otherCode: "other",
    followUp: { id: "dropout_story", hint: "중간에 멈추게 된 상황을 자유롭게 적어 주세요." },
    maxLength: 500,
  },
  {
    id: "pain_points",
    label: "사용성 불편 사항",
    kind: "multi",
    required: always,
    visible: always,
    title: () => "서비스를 이용하면서 불편하거나 이해하기 어려웠던 부분이 있었나요?",
    hint: "해당하는 것을 모두 골라 주세요.",
    options: PAIN_POINTS,
    exclusiveCode: "none",
    otherCode: "other",
    maxLength: 300,
  },
  {
    id: "weighing_count",
    label: "저울질 횟수 평가",
    kind: "single",
    required: always,
    visible: (c) => c.hasWeighing,
    title: () => "총 3번의 저울질 횟수는 적절했나요?",
    options: WEIGHING_COUNT,
  },
  {
    id: "extra_needs",
    label: "추가 니즈",
    kind: "text",
    required: always,
    visible: (c) => c.hasDecision,
    title: () => "구매 여부를 결정한 이후에도 추가로 필요했던 정보나 도움이 있었나요?",
    hint: "필요했던 점을 자유롭게 적어 주세요.",
    maxLength: 500,
  },
  {
    id: "reuse_intent",
    label: "재사용 의향",
    kind: "scale",
    required: always,
    visible: always,
    title: () => "앞으로도 구매를 고민하는 물건이 생기면 살까 말까를 다시 이용하실 의향이 있나요?",
    options: REUSE_INTENT,
  },
  {
    id: "free_opinion",
    label: "자유 의견",
    kind: "text",
    required: always,
    visible: always,
    title: () => "그 외에 좋았던 점이나 개선되었으면 하는 부분이 있나요?",
    maxLength: 500,
  },
  // ── V2 콘셉트 테스트 (V1 사용성 질문과 별도로 저장·집계합니다) ──
  {
    id: "v2_help_decision",
    label: "V2 신중한 결정 도움",
    kind: "scale",
    required: always,
    visible: always,
    title: () =>
      "기존처럼 상품 가격과 다른 소비를 비교하는 방식보다, 원하는 상품을 구매하기 위해 특정 소비를 몇 번 줄여야 하는지 확인하는 방식이 더 신중한 구매 결정에 도움이 될 것 같나요?",
    options: V2_HELP_DECISION,
  },
  {
    id: "v2_try_intent",
    label: "V2 이용 의향",
    kind: "scale",
    required: always,
    visible: always,
    title: () => "줄여야 하는 소비의 종류와 횟수를 직접 조절하며 저울질하는 기능을 이용해 보고 싶으신가요?",
    options: V2_TRY_INTENT,
  },
  {
    id: "v2_feedback",
    label: "V2 의견",
    kind: "text",
    required: () => false,
    visible: always,
    title: () => "새로운 저울질 방식이 기존 방식과 비교했을 때 어떤 점에서 좋거나 아쉬웠나요?",
    maxLength: 500,
  },
];

export const QUESTION_BY_ID: Record<string, Question> = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

/**
 * 섹션(단계) 목록. 화면 한 장에 질문을 1~2개씩 보여 줍니다.
 * 새 단계(예: V2 콘셉트 테스트)는 아래 배열에 섹션을 추가하고 QUESTIONS에 질문을 더하면 됩니다.
 */
export const SECTIONS: Section[] = [
  {
    id: "purchase",
    title: "구매 행동",
    pages: [
      { id: "p_purchase", questions: ["purchase_status", "purchase_reason"] },
      { id: "p_effect_1", questions: ["intent_change", "price_realism"] },
      { id: "p_effect_2", questions: ["decision_help", "weighing_thoughts"] },
      { id: "p_dropout", questions: ["dropout_reasons"] },
    ],
  },
  {
    id: "experience",
    title: "서비스 사용 경험",
    pages: [
      { id: "p_pain", questions: ["pain_points"] },
      { id: "p_count", questions: ["weighing_count", "extra_needs"] },
      { id: "p_reuse", questions: ["reuse_intent", "free_opinion"] },
    ],
  },
  {
    id: "v2_concept",
    title: "V2 콘셉트 테스트",
    pages: [
      {
        id: "p_v2",
        questions: ["v2_help_decision", "v2_try_intent", "v2_feedback"],
        media: {
          kind: "video",
          src: "/survey/v2-concept.mp4",
          poster: "/survey/v2-concept-poster.jpg",
          mime: "video/mp4",
          intro: "새로 준비 중인 저울질 방식을 영상으로 소개해요. 영상을 보고 아래 질문에 답해 주세요.",
        },
      },
    ],
  },
];

/** V2 콘셉트 단계에 속한 질문 id (저장·집계 때 V1 질문과 구분합니다) */
export const V2_QUESTION_IDS = new Set(
  SECTIONS.filter((x) => x.id === "v2_concept").flatMap((x) => x.pages.flatMap((p) => p.questions))
);

/** 지금 상황에서 실제로 보이는 페이지 목록 (보이는 질문이 하나도 없는 페이지는 건너뜁니다) */
export function visiblePages(ctx: SurveyCtx): { section: Section; page: Page; questions: Question[] }[] {
  const out: { section: Section; page: Page; questions: Question[] }[] = [];
  for (const section of SECTIONS) {
    for (const page of section.pages) {
      const questions = page.questions.map((id) => QUESTION_BY_ID[id]).filter((q) => q.visible(ctx));
      if (questions.length > 0) out.push({ section, page, questions });
    }
  }
  return out;
}

/* ───────────── 검증 ───────────── */

export const otherKey = (id: string) => `${id}__other`;

export function visibleQuestions(ctx: SurveyCtx): Question[] {
  return QUESTIONS.filter((q) => q.visible(ctx));
}

function textOf(a: Answer | undefined): string {
  return typeof a === "string" ? a.trim() : "";
}

/** 질문 하나가 답변 규칙을 만족하는지. 문제가 있으면 이유를, 없으면 null */
export function questionProblem(q: Question, answers: Answers, ctx: SurveyCtx): string | null {
  const a = answers[q.id];
  const required = q.required(ctx);
  if (q.kind === "text") {
    const t = textOf(a);
    if (required && !t) return "required";
    if (t.length > (q.maxLength ?? 500)) return "too_long";
    return null;
  }
  const codes = q.kind === "multi" ? (Array.isArray(a) ? a : []) : typeof a === "string" && a ? [a] : [];
  if (required && codes.length === 0) return "required";
  const valid = new Set((q.options ?? []).map((o) => o.code));
  if (codes.some((c) => !valid.has(c))) return "invalid";
  if (q.kind === "multi") {
    if (new Set(codes).size !== codes.length) return "invalid";
    if (q.exclusiveCode && codes.includes(q.exclusiveCode) && codes.length > 1) return "exclusive";
  }
  if (q.otherCode && codes.includes(q.otherCode)) {
    const t = textOf(answers[otherKey(q.id)] as Answer | undefined);
    if (!t) return "other_required";
    if (t.length > (q.maxLength ?? 300)) return "too_long";
  }
  if (q.followUp) {
    const t = textOf(answers[q.followUp.id]);
    if (required && !t) return "followup_required";
    if (t.length > (q.maxLength ?? 500)) return "too_long";
  }
  return null;
}

/** 전체 답변 검증: 문제가 있는 질문 id → 이유 */
export function validateAll(answers: Answers, ctx: SurveyCtx): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const q of visibleQuestions(ctx)) {
    const p = questionProblem(q, answers, ctx);
    if (p) problems[q.id] = p;
  }
  return problems;
}

/** 보이는 질문의 답변만 골라, 코드·라벨·점수와 주관식 원문으로 정리합니다. */
export function normalizeAnswers(answers: Answers, ctx: SurveyCtx) {
  const choices: Record<string, { codes: string[]; labels: string[]; scores: (number | null)[] }> = {};
  const texts: Record<string, string> = {};
  for (const q of visibleQuestions(ctx)) {
    if (q.kind === "text") {
      const t = textOf(answers[q.id]);
      if (t) texts[q.id] = textOf(answers[q.id]);
      continue;
    }
    const a = answers[q.id];
    const codes = q.kind === "multi" ? (Array.isArray(a) ? a : []) : typeof a === "string" && a ? [a] : [];
    if (codes.length === 0) continue;
    const opts = q.options ?? [];
    choices[q.id] = {
      codes,
      labels: codes.map((c) => opts.find((o) => o.code === c)?.label ?? c),
      scores: codes.map((c) => opts.find((o) => o.code === c)?.score ?? null),
    };
    if (q.otherCode && codes.includes(q.otherCode)) texts[otherKey(q.id)] = textOf(answers[otherKey(q.id)]);
    if (q.followUp) {
      const t = textOf(answers[q.followUp.id]);
      if (t) texts[q.followUp.id] = t;
    }
  }
  return { choices, texts };
}
