import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';

// 기간별 막대. 막대를 탭하면 값 표시 (SPEC 5.3)
export function PeriodChart({ data, color, unit }: { data: { label: string; value: number }[]; color: string; unit: string }) {
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height={160}>
        <BarChart data={data}>
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: 'var(--ring-track)' }}
            contentStyle={{ background: 'var(--card)', border: 'none', borderRadius: 8, color: 'var(--text)' }}
            formatter={(v) => [`${v}${unit}`, '']}
          />
          <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
