"use client";

import { useState } from "react";
import type { Page } from "@/lib/survey/schema";

/** 설문 중간에 보여 주는 안내 영상. 자동 재생 없이 재생 버튼을 눌러야 시작돼요. */
export function VideoBlock({
  media,
  onUnplayable,
}: {
  media: NonNullable<Page["media"]>;
  onUnplayable: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="mb-8">
      <p className="text-[15px] leading-[22px] text-[#1f1f1f]">{media.intro}</p>
      <video
        className="mx-auto mt-4 block max-h-[62dvh] w-auto max-w-full rounded-2xl border border-[#e3e3e3] bg-[#f7f7f7]"
        style={{ aspectRatio: "828 / 1800" }}
        controls
        playsInline
        preload="metadata"
        poster={media.poster}
        aria-label="V2 새로운 저울질 방식 소개 영상"
        onError={() => {
          setFailed(true);
          onUnplayable();
        }}
      >
        <source src={media.src} type={media.mime} />
      </video>
      {failed && (
        <p role="alert" className="mt-3 text-sm leading-5 text-[#d92d20]">
          이 기기에서는 영상을 재생하지 못했어요. 다른 브라우저로 열어 보시거나, 질문만 먼저 답해 주셔도 돼요.
        </p>
      )}
    </div>
  );
}
