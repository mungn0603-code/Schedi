import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { todoSummary, type TodoItem } from '../../domain/cards';
import { daysUntil } from '../../domain/date';
import { useStore } from '../../store';
import { MemoSheet } from '../today/MemoSheet';
import { CategoryCard } from './CategoryCard';

const DONE = '#30c85a';
const MISSED = '#ff453a';
const md = (d: string) => d.slice(5).replace('-', '/');

// 통계 '할 일' 보기 (ADR-0035): 완료율, 완료·놓친·마감 남은 할 일. 누르면 메모 시트
export function TodoStats({ from }: { from: string }) {
  const { t } = useTranslation();
  const s = useStore();
  const [open, setOpen] = useState<TodoItem | null>(null);
  const { done, missed, upcoming } = todoSummary(s.list, s.vacations, s.ctx, from);
  const total = done.length + missed.length;
  const pct = total ? Math.round((done.length / total) * 100) : null;

  const dday = (end: string) => {
    const n = daysUntil(s.ctx.today, end);
    return n > 0 ? t('todo.dday', { n }) : n === 0 ? t('todo.dueToday') : t('todo.overdueDays', { n: -n });
  };
  const list = (key: string, xs: TodoItem[], sub: (x: TodoItem) => string) => (
    <>
      <h2 className="card-label">{t(`stats.todos.${key}`)} <span className="muted">{xs.length}</span></h2>
      <section className="card">
        {!xs.length ? (
          <p className="muted">{t('stats.todos.none')}</p>
        ) : (
          <ul className="stat-list">
            {xs.map((x) => (
              <li key={`${x.hd.habit.id}:${x.end}`} className="cat-item" onClick={() => setOpen(x)}>
                <span>{x.hd.habit.icon} {x.hd.habit.name}</span>
                <small className="muted">{sub(x)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );

  return (
    <>
      <h2 className="card-label">{t('stats.card.rate')}</h2>
      <section className="card big-card">
        <div className="big-head">
          <span className="big-icon">📝</span>
          <div>
            <b>{pct === null ? '–' : `${pct}%`}</b>
            <span className="muted">{t('stats.card.rateDetail', { total, done: done.length })}</span>
          </div>
        </div>
        <div className="split-bar">
          <i style={{ flex: done.length, background: DONE }} />
          <i style={{ flex: missed.length, background: MISSED }} />
        </div>
        <div className="legend">
          <span><i style={{ background: DONE }} />{t('stats.card.done', { n: done.length })}</span>
          <span><i style={{ background: MISSED }} />{t('stats.todos.missedN', { n: missed.length })}</span>
          <span>{t('stats.todos.upcomingN', { n: upcoming.length })}</span>
        </div>
      </section>
      {list('upcoming', upcoming, (x) => `${md(x.end)} · ${dday(x.end)}`)}
      {list('missed', missed, (x) => `${md(x.end)} · ${dday(x.end)}`)}
      {list('done', done, (x) => t('stats.todos.doneOn', { d: md(x.doneOn!) }))}
      <CategoryCard from={from} />
      {open && <MemoSheet hd={s.byId.get(open.hd.habit.id) ?? open.hd} period={open.period} onClose={() => setOpen(null)} />}
    </>
  );
}
