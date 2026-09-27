import type { Period } from '../../domain/status';
import type { RowChart } from '../../domain/types';

// 행 안 미니 차트 (SPEC 5.1). 최근 기간 기준
export function MiniChart({ ps, kind }: { ps: Period[]; kind: Exclude<RowChart, 'none'> }) {
  if (kind === 'grid') {
    const last = ps.slice(-14);
    return (
      <span className="mini-grid" aria-hidden>
        {last.map((p) => <i key={p.start} className={`s-${p.status}`} />)}
      </span>
    );
  }
  const last = ps.slice(-7);
  const v = last.map((p) => Math.min(1, p.plan.goal.value ? p.sum / p.plan.goal.value : 0));
  const W = 42;
  const H = 20;
  const x = (i: number) => (v.length > 1 ? (i / (v.length - 1)) * W : W / 2);
  return (
    <svg className="mini-chart" width={W} height={H} aria-hidden>
      {kind === 'bar'
        ? v.map((f, i) => <rect key={i} x={i * 6} y={H - Math.max(1, f * H)} width={4} height={Math.max(1, f * H)} rx={1} />)
        : <polyline fill="none" strokeWidth={2} points={v.map((f, i) => `${x(i)},${H - 1 - f * (H - 2)}`).join(' ')} />}
    </svg>
  );
}
