import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { saveHabit } from '../../db/actions';
import { uid } from '../../db/db';
import { periodAt, type Period } from '../../domain/status';
import { parseTodos } from '../../domain/todoParse';
import type { HabitData } from '../../domain/types';
import { useStore } from '../../store';
import { HabitRow } from './HabitRow';

const MAX_DONE = 20;

// 할 일 전용 목록 (SPEC 5.1). 할 일은 날짜 하나짜리 습관 (ADR-0003)
export function TodoList({ date, onMenu }: {
  date: string;
  onMenu: (m: { hd: HabitData; period: Period; date: string }) => void;
}) {
  const { t } = useTranslation();
  const s = useStore();
  const [name, setName] = useState('');
  const [due, setDue] = useState<string | null>(null); // null = 선택한 날짜
  const [bulk, setBulk] = useState<string | null>(null); // null = 일괄 입력 닫힘
  const today = s.ctx.today;
  const parsed = bulk ? parseTodos(bulk, today, due ?? date) : [];

  const create = (list: { name: string; date: string }[]) => {
    const base = s.habits.length ? Math.max(...s.habits.map((h) => h.order)) + 1 : 0;
    return s.run(async () => {
      for (const [i, { name: n, date: d }] of list.entries())
        await saveHabit(
          {
            id: uid(),
            name: n,
            icon: '📝',
            color: 'blue',
            type: 'todo',
            startsOn: d,
            endsOn: d,
            secondaryGroupIds: [],
            streakEnabled: false,
            excludeFromDailyProgress: false,
            reminder: { enabled: false, mode: 'auto', times: [] },
            order: base + i,
            archived: false,
            createdAt: s.now,
          },
          { kind: 'daily' },
          { value: 1, unit: 'check', interval: 'day' },
          today,
        );
    });
  };

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    setName('');
    await create([{ name: n, date: due ?? date }]);
  };

  const items = s.list
    .filter((hd) => hd.habit.type === 'todo' && !hd.habit.archived)
    .map((hd) => ({ hd, period: periodAt(hd, s.vacations, s.ctx, hd.habit.startsOn) }))
    .filter((x): x is { hd: HabitData; period: Period } => x.period !== null)
    .sort((a, b) => a.hd.habit.startsOn.localeCompare(b.hd.habit.startsOn));
  const done = (x: { period: Period }) => x.period.status === 'completed' || x.period.status === 'skipped';
  const groups: [string, typeof items][] = [
    ['overdue', items.filter((x) => x.hd.habit.startsOn < today && !done(x))],
    ['today', items.filter((x) => x.hd.habit.startsOn === today && !done(x))],
    ['upcoming', items.filter((x) => x.hd.habit.startsOn > today && !done(x))],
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
        <input type="date" value={due ?? date} onChange={(e) => setDue(e.target.value || null)} aria-label={t('editor.date')} />
        <button className="btn primary" disabled={!name.trim()}>{t('todo.add')}</button>
      </form>
      <button className="link-btn" onClick={() => setBulk(bulk === null ? '' : null)} aria-expanded={bulk !== null}>
        {t('todo.bulk')}
      </button>
      {bulk !== null && (
        <div className="bulk-add">
          <textarea
            rows={5}
            placeholder={t('todo.bulkPlaceholder')}
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            autoFocus
          />
          {parsed.length > 0 && (
            <ul>
              {parsed.map((x) => (
                <li key={`${x.date}|${x.name}`}><span>{x.name}</span><small>{x.date}</small></li>
              ))}
            </ul>
          )}
          <button
            className="btn primary"
            disabled={!parsed.length}
            onClick={() => create(parsed).then(() => setBulk(null))}
          >
            {t('todo.bulkAdd', { count: parsed.length })}
          </button>
        </div>
      )}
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
                date={x.hd.habit.startsOn}
                onMenu={() => onMenu({ ...x, date: x.hd.habit.startsOn })}
              />
            ))}
          </section>
        ) : null,
      )}
    </>
  );
}
