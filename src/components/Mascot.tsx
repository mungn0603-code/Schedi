// 마스코트: 사용자가 준 이미지(흰 알람시계 얼굴, 종 두 개, 점 눈, 웃는 입)를 SVG로 옮김 (ADR-0043)
export function Mascot({ size = 84 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="mascot">
      <path d="M7.6 25.4A10.5 10.5 0 0 1 22.4 10.6z" fill="#fff" />
      <path d="M56.4 25.4A10.5 10.5 0 0 0 41.6 10.6z" fill="#fff" />
      <circle cx="32" cy="37" r="22" fill="#fff" />
      <circle cx="24.5" cy="35" r="2.6" fill="#1c1c1e" />
      <circle cx="39.5" cy="35" r="2.6" fill="#1c1c1e" />
      <path d="M25.5 44q6.5 5 13 0" fill="none" stroke="#1c1c1e" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
