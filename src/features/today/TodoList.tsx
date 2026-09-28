import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addTodos } from '../../db/actions';
import { addDays } from '../../domain/date';
import { periodAt, type Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useStore } from '../../store';
import { HabitRow } from './HabitRow';

const MAX_DONE = 20;
const WEEK_DAYS = 6; // 이번 주 = 오늘 뒤 6일까지 [가정]

// 할 일 전용 목록 (SPEC 5.1). 할 일은 날짜 하나짜리 습관 (ADR-0003)
export function TodoList({ date, onMenu }: {
  date: string;
  onMenu: (m: { hd: HabitData; period: Period; date: string }) => void;
}) {
  const { t } = useTranslation();
  const s = useStore();
  const [name, setName] = useState('');
  const [due, setDue] = useState<string | null>(null); // null = 선택한 날짜
  const today = s.ctx.today;

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    setName('');
    const order = s.habits.length ? Math.max(...s.habits.map((h) => h.order)) + 1 : 0;
    await s.run(() => addTodos([{ name: n, date: due ?? date }], order, s.now, today));
  };

  // 마감일별로 묶는다 (ADR-0015). 기간은 한 기간이라 시작일 기준 조회로 상태가 나온다
  const end = (x: { hd: HabitData }) => x.hd.habit.endsOn ?? x.hd.habit.startsOn;
  const items = s.list
    .filter((hd) => hd.habit.type === 'todo' && !hd.habit.archived)
    .map((hd) => ({ hd, period: periodAt(hd, s.vacations, s.ctx, hd.habit.startsOn) }))
    .filter((x): x is { hd: HabitData; period: Period } => x.period !== null)
    .sort((a, b) => end(a).localeCompare(end(b)) || a.hd.habit.startsOn.localeCompare(b.hd.habit.startsOn));
  const done = (x: { period: Period }) => x.period.status === 'completed' || x.period.status === 'skipped';
  const open = items.filter((x) => !done(x));
  const week = addDays(today, WEEK_DAYS);
  const groups: [string, typeof items][] = [
    ['overdue', open.filter((x) => end(x) < today)],
    ['today', open.filter((x) => end(x) === today)],
    ['week', open.filter((x) => today < end(x) && end(x) <= week)],
    ['later', open.filter((x) => end(x) > week)],
    ['done', items.filter(done).reverse().slice(0, MAX_DONE)],
  ];

  return (
    <>
      <form
        className="quick-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input placeholder={t('todo.placeholder')} value={name} onChange={(e) => setName(e.target.value)} />
        <input type="date" value={due ?? date} onChange={(e) => setDue(e.target.value || null)} aria-label={t('editor.deadline')} />
        <button className="btn primary" disabled={!name.trim()}>{t('todo.add')}</button>
      </form>
      {!items.length && <p className="empty">{t('todo.empty')}</p>}
      {groups.map(([key, xs]) =>
        xs.length ? (
          <section key={key} className="group">
            <h2>{t(`todo.section.${key}`)} <span className="muted">{xs.length}</span></h2>
            {xs.map((x) => (
              <HabitRow
                key={x.hd.habit.id}
                hd={x.hd}
                period={x.period}
                date={today}
                onMenu={() => onMenu({ ...x, date: today })}
              />
            ))}
          </section>
        ) : null,
      )}
    </>
  );
}
