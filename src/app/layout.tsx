import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";

export const metadata: Metadata = {
  title: "살까 말까",
  description: "가격을 내가 아끼는 것으로 바꿔 보고, 결제 전에 한 번 더 저울질해요.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body className="font-sans">
        <div className="mx-auto min-h-dvh w-full max-w-[430px] bg-white">
          <AppProvider>{children}</AppProvider>
        </div>
      </body>
    </html>
  );
}
