import { useTranslation } from 'react-i18next';
import type { HabitData } from '../../domain/types';

// 한 일 목록 시트 내용 (ADR-0031). 일정·루틴 구분 표시
export function DoneList({ items, sub }: { items: { hd: HabitData }[]; sub?: (hd: HabitData) => string }) {
  const { t } = useTranslation();
  if (!items.length) return <p className="muted">{t('stats.day.none')}</p>;
  return (
    <ul className="stat-list">
      {items.map(({ hd }) => (
        <li key={hd.habit.id}>
          <span>{hd.habit.icon} {hd.habit.name}</span>
          <small className="muted">{sub ? sub(hd) : t(hd.habit.type === 'todo' || hd.habit.inSchedule ? 'today.view.todos' : 'today.view.routines')}</small>
        </li>
      ))}
    </ul>
  );
}
