/**
 * 앱 아이콘 (선 아이콘, 24×24, currentColor). 장식용이라 기본 aria-hidden — 의미는 옆 글자나 버튼 aria-label이 전한다.
 */
import { useId, type ReactNode, type SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 24, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {children}
    </svg>
  );
}

export const IconHome = (p: IconProps) => (
  <Svg {...p}><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></Svg>
);
export const IconLesson = (p: IconProps) => (
  <Svg {...p}><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" /></Svg>
);
export const IconQuiz = (p: IconProps) => (
  <Svg {...p}><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></Svg>
);
export const IconLibrary = (p: IconProps) => (
  <Svg {...p}><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 9h8M8 13h8M8 17h5" /></Svg>
);
export const IconSettings = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
);
export const IconChevronRight = (p: IconProps) => <Svg {...p}><path d="m9 6 6 6-6 6" /></Svg>;
export const IconBack = (p: IconProps) => <Svg {...p}><path d="M15 5 8 12l7 7" /></Svg>;
export const IconPlus = (p: IconProps) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>;
export const IconTrash = (p: IconProps) => (
  <Svg {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Svg>
);
export const IconStar = ({ filled, ...p }: IconProps & { filled?: boolean }) => (
  <Svg {...p} fill={filled ? 'currentColor' : 'none'}>
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
  </Svg>
);

/** PIALIT 심볼 (건반 세 개, 셋째는 브랜드 파랑 그라데이션). design/brand/symbol_*.svg와 같은 모양 */
export function PialitMark({ size = 28, className }: { size?: number; className?: string }) {
  const gid = `pialit-mark-${useId()}`; // 한 화면에 여러 개여도 그라데이션 참조가 섞이지 않게
  return (
    <svg width={size} height={size} viewBox="0 0 180 180" aria-hidden="true" focusable="false" className={className}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#1764F0" />
          <stop offset="1" stopColor="#7DB0FF" />
        </linearGradient>
      </defs>
      <g transform="translate(24 30)">
        <path fill="currentColor" d="M 31 0 Q 12 0 9 27 L 1 112 Q 0 120 9 120 H 28 Q 38 120 39 110 L 43 75 Q 43 69 37 68 Q 32 67 33 61 L 38 5 Q 39 0 31 0 Z" />
        <path fill="currentColor" d="M 66 0 H 77 Q 82 0 81 6 L 76 62 Q 75 68 80 69 Q 84 70 83 77 L 80 110 Q 79 120 69 120 H 53 Q 44 120 45 111 L 49 76 Q 50 69 55 68 Q 60 67 60 61 L 65 5 Q 65 0 66 0 Z" />
        <path fill={`url(#${gid})`} d="M 103 0 H 110 Q 134 0 132 28 L 127 85 Q 124 120 91 120 Q 87 120 88 113 L 92 76 Q 93 69 98 68 Q 103 67 103 61 L 108 5 Q 108 0 103 0 Z" />
      </g>
    </svg>
  );
}

export const IconPlay = (p: IconProps) => (
  <Svg {...p} fill="currentColor" stroke="none"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></Svg>
);
export const IconPause = (p: IconProps) => (
  <Svg {...p} fill="currentColor" stroke="none"><rect x="6" y="5" width="4" height="14" rx="1.2" /><rect x="14" y="5" width="4" height="14" rx="1.2" /></Svg>
);
export const IconStop = (p: IconProps) => (
  <Svg {...p} fill="currentColor" stroke="none"><rect x="6" y="6" width="12" height="12" rx="2" /></Svg>
);
export const IconPrev = (p: IconProps) => <Svg {...p}><path d="m14 6-6 6 6 6" /></Svg>;
export const IconNext = (p: IconProps) => <Svg {...p}><path d="m10 6 6 6-6 6" /></Svg>;
export const IconCheck = (p: IconProps) => <Svg {...p} strokeWidth={2.4}><path d="m5 12.5 4.5 4.5L19 7.5" /></Svg>;
export const IconClose = (p: IconProps) => <Svg {...p}><path d="M6 6l12 12M18 6 6 18" /></Svg>;

/** 내보내기 (아래 화살표 + 받침) */
export const IconExport = (p: IconProps) => (
  <Svg {...p}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" /></Svg>
);
/** 악보 보기 (오선 + 음표) */
export const IconSheet = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 7h18M3 10.5h18M3 14h18M3 17.5h18" strokeWidth={1.3} />
    <ellipse cx="9" cy="15.75" rx="2.3" ry="1.7" fill="currentColor" stroke="none" transform="rotate(-20 9 15.75)" />
    <path d="M11.1 15.2V5.5" strokeWidth={1.8} />
  </Svg>
);
/** 함께 보기 (위 악보 / 아래 롤) */
export const IconSplit = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
    <path d="M3.5 11h17M7 7.2h10" />
    <path d="M8 14v4M12 13v5M16 15v3" strokeWidth={2.2} />
  </Svg>
);
/** 롤 보기 (떨어지는 막대) */
export const IconRoll = (p: IconProps) => (
  <Svg {...p} strokeWidth={2.6}>
    <path d="M6 4v6M10 9v11M14 3v8M18 12v8" />
  </Svg>
);
