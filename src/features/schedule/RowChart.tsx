import type { GridCell } from '../../domain/stats';

// 행 안 진행률 보기 (ADR-0045, ADR-0047): 최근 7일을 막대·선으로. 색은 행 글자색
export function RowChart({ days, kind }: { days: GridCell[]; kind: 'bar' | 'line' }) {
  const n = days.length;
  const x = (i: number) => (i + 0.5) * (100 / n);
  const y = (f: number) => 26 - f * 24;
  return (
    <div className={`row-chart ${kind}`} aria-hidden>
      <svg viewBox="0 0 100 28" preserveAspectRatio="none">
        {kind === 'bar'
          ? days.map((d, i) => (
              <rect key={d.date} className="rc-bar" style={{ animationDelay: `${i * 25}ms` }} x={x(i) - 4} width="8" y={y(d.frac)} height={Math.max(1, d.frac * 24)} rx="1.5" fill="currentColor" opacity={d.status ? 0.9 : 0.15} />
            ))
          : (
            <>
              <polygon className="rc-area" points={`${x(0)},26 ${days.map((d, i) => `${x(i)},${y(d.frac)}`).join(' ')} ${x(n - 1)},26`} fill="currentColor" opacity="0.18" />
              <polyline className="rc-line" pathLength={1} points={days.map((d, i) => `${x(i)},${y(d.frac)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </>
          )}
      </svg>
      <div className="rc-days">
        {days.map((d) => <span key={d.date}>{Number(d.date.slice(8))}</span>)}
      </div>
    </div>
  );
}
