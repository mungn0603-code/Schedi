import { parseISO } from 'date-fns';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays, dayOfWeek } from '../../domain/date';
import { hideRows, scheduleSections, type Row } from '../../domain/schedule';
import { dayStreak, doneDays, type Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useStore } from '../../store';
import { HabitRow } from './HabitRow';
import { MemoSheet } from '../../components/MemoSheet';
import { md } from '../../components/format';

// 일정 페이지 (ADR-0026, ADR-0030). 추가는 상단 ＋와 에이전트 탭
export function TodoList({ date, onMenu }: {
  date: string;
  onMenu: (m: { hd: HabitData; period: Period; date: string }) => void;
}) {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const today = s.ctx.today;
  const [open, setOpen] = useState<Row | null>(null);
  const st = s.settings;
  const secs = hideRows(scheduleSections(s.list, s.vacations, s.ctx, date), {
    hideCompleted: st.todoHideCompleted,
    hideFailed: st.todoHideFailed,
    hideSkipped: st.todoHideSkipped,
  });
  const days = doneDays(s.list, s.ctx.dayStartsAt);
  const streak = dayStreak(days, today);
  // 섹션 제목 (ADR-0070): 날짜 섹션은 "10/07(수)", 오늘은 "10/06(화) · 오늘"
  const dayLabel = (d: string) => `${md(d)}(${t(`dow.${dayOfWeek(d)}`)})`;
  const title = (key: string) => (key === 'today' ? `${dayLabel(today)} · ${t('todo.section.today')}` : /^\d{4}-/.test(key) ? dayLabel(key) : t(`todo.section.${key}`));
  const last7 = [6, 5, 4, 3, 2, 1, 0].map((i) => addDays(today, -i));

  return (
    <>
      <div className="streak-card">
        <div>
          <b>🔥 {t('todo.streak', { count: streak })}</b>
          {!days.has(today) && <span className="muted">{t('todo.streakHint')}</span>}
        </div>
        <div className="streak-week">
          {last7.map((d) => (
            <span key={d} className={days.has(d) ? 'on' : ''}>
              {parseISO(d).toLocaleDateString(i18n.language, { weekday: 'narrow' })}
            </span>
          ))}
        </div>
      </div>
      {secs.every(([, xs]) => !xs.length) && <p className="empty">{t('todo.empty')}</p>}
      {secs.map(([key, xs]) =>
        xs.length ? (
          <section key={key} className="group">
            <h2>{title(key)} <span className="muted">{xs.length}</span></h2>
            {xs.map((x) => {
              // 주기 일정은 선택한 날, 한 번짜리는 오늘 기준으로 기록
              const d = x.hd.habit.type === 'todo' ? today : date;
              return <HabitRow key={x.hd.habit.id} hd={x.hd} period={x.period} date={d} onMenu={() => onMenu({ ...x, date: d })} onOpen={() => setOpen(x)} />;
            })}
          </section>
        ) : null,
      )}
      {open && <MemoSheet hd={s.byId.get(open.hd.habit.id) ?? open.hd} period={open.period} onClose={() => setOpen(null)} />}
    </>
  );
}
