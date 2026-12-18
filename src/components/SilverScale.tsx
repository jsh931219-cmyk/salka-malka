import { useId } from "react";

interface SilverScaleProps {
  /** -1이면 왼쪽이, 1이면 오른쪽이 내려갑니다. */
  tilt?: -1 | 0 | 1;
  /** 접시에 올릴 투명 배경 이미지 주소 */
  leftImage?: string;
  /** true면 왼쪽 이미지를 모서리가 둥근 정사각형 카드로 올립니다(사용자가 크롭한 상품 사진). */
  leftIsCard?: boolean;
  rightImage?: string;
  className?: string;
}

const ARM = 108;
const ANGLE = 9;
/** 접시 너비는 104. 올리는 이미지는 그 약 87%인 90 안에 비율을 지켜 담습니다. */
const ITEM = 90;
/** 사용자 사진 카드의 한 변. 접시 너비(104)의 약 67% */
const CARD = 70;
const CARD_RADIUS = 12;
/** 이미지 하단이 닿는 접시 표면의 높이 */
const DISH_Y = 76;

/** 실버 톤 양팔 저울. 접시 위 내용은 left / right로 넣습니다. */
export function SilverScale({
  tilt = 0,
  leftImage,
  leftIsCard = false,
  rightImage,
  className = "",
}: SilverScaleProps) {
  const id = useId().replace(/:/g, "");
  const rad = (tilt * ANGLE * Math.PI) / 180;
  const dx = ARM * Math.cos(rad);
  const dy = ARM * Math.sin(rad);
  const metal = `url(#${id}-metal)`;
  const move = { transition: "transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)" };

  const pan = (x: number, y: number, image?: string, card = false) => (
    <g style={{ ...move, transform: `translate(${x}px, ${y}px)` }}>
      <path d="M0 0 L-44 74 M0 0 L44 74" stroke="#a1a1aa" strokeWidth="1.5" />
      <circle r="5" fill={metal} />
      <path d="M-52 74 Q0 104 52 74 Z" fill={metal} />
      <ellipse cx="0" cy="74" rx="52" ry="6" fill={`url(#${id}-dish)`} />
      {image && card && (
        <g>
          <clipPath id={`${id}-card`}>
            <rect x={-CARD / 2} y={DISH_Y - CARD} width={CARD} height={CARD} rx={CARD_RADIUS} />
          </clipPath>
          <rect
            x={-CARD / 2}
            y={DISH_Y - CARD}
            width={CARD}
            height={CARD}
            rx={CARD_RADIUS}
            fill="#fff"
          />
          <image
            href={image}
            x={-CARD / 2}
            y={DISH_Y - CARD}
            width={CARD}
            height={CARD}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${id}-card)`}
          />
          <rect
            x={-CARD / 2}
            y={DISH_Y - CARD}
            width={CARD}
            height={CARD}
            rx={CARD_RADIUS}
            fill="none"
            stroke="#d4d4d8"
            strokeWidth="1"
          />
        </g>
      )}
      {image && !card && (
        <image
          href={image}
          x={-ITEM / 2}
          y={DISH_Y - ITEM}
          width={ITEM}
          height={ITEM}
          preserveAspectRatio="xMidYMax meet"
        />
      )}
    </g>
  );

  return (
    <svg
      viewBox="0 0 340 250"
      className={`w-full ${className}`}
      role="img"
      aria-label="저울"
    >
      <defs>
        <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4f4f5" />
          <stop offset="0.3" stopColor="#a1a1aa" />
          <stop offset="0.52" stopColor="#fafafa" />
          <stop offset="0.75" stopColor="#8b8b94" />
          <stop offset="1" stopColor="#d4d4d8" />
        </linearGradient>
        <linearGradient id={`${id}-dish`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a1a1aa" />
          <stop offset="1" stopColor="#f4f4f5" />
        </linearGradient>
      </defs>

      <ellipse cx="170" cy="236" rx="78" ry="8" fill="#000" opacity="0.07" />
      <path d="M118 234 Q118 214 170 214 Q222 214 222 234 Z" fill={metal} />
      <rect x="164" y="48" width="12" height="170" rx="6" fill={metal} />

      <g
        style={{
          ...move,
          transformOrigin: "170px 56px",
          transform: `rotate(${tilt * ANGLE}deg)`,
        }}
      >
        <rect x="56" y="52" width="228" height="8" rx="4" fill={metal} />
      </g>
      <circle cx="170" cy="56" r="14" fill={metal} />
      <circle cx="170" cy="56" r="4" fill="#71717a" />

      {pan(170 - dx, 56 - dy, leftImage, leftIsCard)}
      {pan(170 + dx, 56 + dy, rightImage)}
    </svg>
  );
}
