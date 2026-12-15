/* eslint-disable @next/next/no-img-element -- 기기 안 data URL이라 next/image가 필요 없어요. */
import { Package } from "lucide-react";

export function ItemThumb({
  src,
  alt,
  size = 56,
}: {
  src?: string | null;
  alt: string;
  size?: number;
}) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-mono-subtle ${
        src ? "p-1" : ""
      }`}
      style={{ width: size, height: size }}
    >
      {src ? (
        <img src={src} alt={alt} className="h-full w-full object-contain" />
      ) : (
        <Package size={size * 0.4} className="text-mono-muted" aria-hidden />
      )}
    </span>
  );
}
