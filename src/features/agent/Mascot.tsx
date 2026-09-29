// 마스코트: 알람시계 얼굴 + 이마의 통계 막대 3개(완료·진행·실패 색). 선 그림만 (ADR-0040)
export function Mascot({ size = 84 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="mascot">
      <g fill="none" stroke="#1c1c1e" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 22a9 9 0 0 1 14-12z" fill="#e9e9ec" />
        <path d="M54 22a9 9 0 0 0-14-12z" fill="#e9e9ec" />
        <circle cx="32" cy="36" r="22" fill="#e9e9ec" />
        <path d="M20 55l-4 5M44 55l4 5" stroke="#e9e9ec" strokeWidth="3" />
      </g>
      <rect x="25" y="21" width="4" height="8" rx="2" fill="var(--st-done)" />
      <rect x="30" y="18" width="4" height="11" rx="2" fill="var(--st-doing)" />
      <rect x="35" y="23" width="4" height="6" rx="2" fill="var(--st-fail)" />
      <circle cx="25" cy="37" r="2" fill="#1c1c1e" />
      <circle cx="39" cy="37" r="2" fill="#1c1c1e" />
      <path d="M27 45q5 4 10 0" fill="none" stroke="#1c1c1e" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
