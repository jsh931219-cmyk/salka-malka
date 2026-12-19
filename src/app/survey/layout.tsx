import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "살까 말까 · 후속 설문",
  description: "살까 말까를 사용해 주셔서 감사해요! 몇 가지 질문에 답해 주세요.",
  robots: { index: false, follow: false },
};

export default function SurveyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
