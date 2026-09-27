import { useTranslation } from 'react-i18next';
import { Ring } from '../../components/ui';
import { addDays, dayOfWeek } from '../../domain/date';
import { dailyProgress } from '../../domain/status';
import { useStore } from '../../store';

export function WeekStrip({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const start = addDays(date, -((dayOfWeek(date) - s.ctx.weekStartsOn + 7) % 7));
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(start, i));
  const full = days.map((d) => {
    if (d > s.ctx.today) return false;
    const p = dailyProgress(s.list, s.vacations, s.ctx, d);
    return { ...p, full: p.total > 0 && p.done === p.total };
  });
  return (
    <div className="week-strip">
      <button className="icon-btn" onClick={() => onPick(addDays(date, -7))} aria-label={t('common.prev')}>‹</button>
      {days.map((d, i) => {
        const p = full[i];
        const cls = [
          'day-cell',
          d === date && 'selected',
          d === s.ctx.today && 'today',
          p && p.full && 'full',
          p && p.full && full[i + 1] && (full[i + 1] as { full: boolean }).full && 'link-right',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button key={d} className={cls} onClick={() => onPick(d)}>
            <span className="dow">{t(`dow.${dayOfWeek(d)}`)}</span>
            <Ring value={p ? (p.total ? p.done / p.total : 0) : 0} size={34} color="var(--accent)">
              <span className="num">{Number(d.slice(8))}</span>
            </Ring>
          </button>
        );
      })}
      <button className="icon-btn" onClick={() => onPick(addDays(date, 7))} aria-label={t('common.next')}>›</button>
    </div>
  );
}
