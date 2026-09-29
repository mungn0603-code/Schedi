import type { GridCell } from '../../domain/stats';
import type { RowChart as Kind } from '../../domain/types';

// 행 안 진행률 보기 (ADR-0044): 최근 7일을 격자·막대·선으로. 색은 행 글자색
export function RowChart({ days, kind }: { days: GridCell[]; kind: Exclude<Kind, 'none'> }) {
  const n = days.length;
  const x = (i: number) => (i + 0.5) * (100 / n);
  const y = (f: number) => 26 - f * 24;
  return (
    <div className={`row-chart ${kind}`} aria-hidden>
      {kind === 'grid' ? (
        <div className="rc-grid">
          {days.map((d) => (
            <span key={d.date} className={d.status ? `s-${d.status}` : ''} style={{ opacity: d.status ? 0.25 + d.frac * 0.75 : 0.08 }} />
          ))}
        </div>
      ) : (
        <svg viewBox="0 0 100 28" preserveAspectRatio="none">
          {kind === 'bar'
            ? days.map((d, i) => (
                <rect key={d.date} x={x(i) - 4} width="8" y={y(d.frac)} height={Math.max(1, d.frac * 24)} rx="1.5" fill="currentColor" opacity={d.status ? 0.9 : 0.15} />
              ))
            : (
              <>
                <polygon points={`${x(0)},26 ${days.map((d, i) => `${x(i)},${y(d.frac)}`).join(' ')} ${x(n - 1)},26`} fill="currentColor" opacity="0.18" />
                <polyline points={days.map((d, i) => `${x(i)},${y(d.frac)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              </>
            )}
        </svg>
      )}
      <div className="rc-days">
        {days.map((d) => <span key={d.date}>{Number(d.date.slice(8))}</span>)}
      </div>
    </div>
  );
}
