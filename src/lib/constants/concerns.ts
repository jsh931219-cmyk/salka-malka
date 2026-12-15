/** 구매를 망설이는 이유와, 이유별 응답 문구 */
export interface Concern {
  label: string;
  title: string;
  advice: string;
}

export const CONCERNS: Concern[] = [
  {
    label: "가격이 조금 부담돼요",
    title: "갖고 싶은 마음과 가격\n사이에서 고민하고 있군요.",
    advice: "이 물건을 사기 위해 줄여야 하는 다른 지출이 있는지 생각해 봐요.",
  },
  {
    label: "정말 필요한 물건인지 모르겠어요",
    title: "갖고 싶은 마음과 필요\n사이에서 고민하고 있군요.",
    advice: "이 물건이 없어서 불편했던 순간이 있었는지 떠올려 봐요.",
  },
  {
    label: "충동구매인 것 같아요",
    title: "지금의 끌림이 오래갈지\n고민하고 있군요.",
    advice: "하루가 지나도 같은 마음인지 확인해 봐요.",
  },
  {
    label: "비슷한 물건이 이미 있어요",
    title: "이미 가진 것과 새것\n사이에서 고민하고 있군요.",
    advice: "지금 있는 물건으로 부족한 점이 무엇인지 생각해 봐요.",
  },
  {
    label: "더 좋은 선택이 있을 것 같아요",
    title: "더 나은 선택이 있을지\n고민하고 있군요.",
    advice: "비교해 보고 싶은 것이 무엇인지 하나만 정해 봐요.",
  },
];

const CUSTOM_CONCERN: Omit<Concern, "label"> = {
  title: "마음에 걸리는 점이 있어\n고민하고 있군요.",
  advice: "적어 둔 이유가 시간이 지나도 그대로인지 확인해 봐요.",
};

export function findConcern(label: string): Concern {
  return CONCERNS.find((c) => c.label === label) ?? { label, ...CUSTOM_CONCERN };
}

export const OTHER_CONCERN = "다른 이유가 있어요";

/** 고른 고민이 여러 개면 줄바꿈으로 이어 한 문자열에 저장합니다. */
export function splitConcerns(concern?: string | null): string[] {
  return concern ? concern.split("\n").filter(Boolean) : [];
}

/** 화면·메일에 보여줄 때, 여러 개면 앞에 점을 붙입니다. */
export function formatConcerns(concern?: string | null): string {
  const list = splitConcerns(concern);
  return list.length > 1 ? list.map((c) => `· ${c}`).join("\n") : (list[0] ?? "");
}
