import { parseISO } from 'date-fns';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Header, Ring, Sheet } from '../../components/ui';
import { addLog, deleteHabit, duplicateHabit, saveGroup, setMark } from '../../db/actions';
import { timestampFor } from '../../domain/date';
import { sections } from '../../domain/groups';
import { dailyProgress, isDue, periodAt, type Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { HabitRow } from './HabitRow';
import { TodoList } from './TodoList';
import { WeekStrip } from './WeekStrip';

type Filter = 'all' | 'pending' | 'done';

export function TodayScreen() {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const nav = useNav();
  // null = 논리 날짜 오늘을 따라감 (앱을 켜 둔 채 dayStartsAt이 지나도 갱신)
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? s.ctx.today;
  const setDate = (d: string) => setPicked(d === s.ctx.today ? null : d);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [menu, setMenu] = useState<{ hd: HabitData; period: Period; date: string } | null>(null);
  const [view, setView] = useState<'habits' | 'todos'>('habits');

  const { hideCompleted, hideFailed, hideSkipped } = s.settings;
  const rows = new Map<string, { hd: HabitData; period: Period }>();
  // 오늘 현황 (숨김·검색과 무관하게 전체 기준)
  const count = { completed: 0, pending: 0, failed: 0, skipped: 0, todoDone: 0, todoTotal: 0 };
  for (const hd of s.list) {
    if (!isDue(hd, date)) continue;
    const period = periodAt(hd, s.vacations, s.ctx, date)!;
    const st = period.status;
    if (hd.habit.type === 'todo') {
      count.todoTotal++;
      if (st === 'completed') count.todoDone++;
      continue;
    }
    count[st === 'missed' ? 'failed' : st]++;
    if (hideCompleted && st === 'completed') continue;
    if (hideFailed && (st === 'missed' || st === 'failed')) continue;
    if (hideSkipped && st === 'skipped') continue;
    if (query && !hd.habit.name.toLowerCase().includes(query.toLowerCase())) continue;
    if (filter === 'pending' && st !== 'pending') continue;
    if (filter === 'done' && st === 'pending') continue;
    rows.set(hd.habit.id, { hd, period });
  }
  const secs = sections(
    [...rows.values()].map((r) => r.hd.habit).filter((h) => h.type !== 'todo'),
    s.groups,
  ).filter((x) => x.habits.length);

  const title =
    date === s.ctx.today
      ? t('today.title')
      : parseISO(date).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric', weekday: 'short' });

  return (
    <>
      <Header
        title={title}
        left={<button className="icon-btn" onClick={() => nav.go({ name: 'sort' })} aria-label={t('sort.title')}>☰</button>}
        right={<button className="icon-btn" onClick={() => nav.go({ name: 'edit' })} aria-label={t('editor.new')}>＋</button>}
      />
      <main className="content">
        <WeekStrip date={date} onPick={setDate} />
        {date !== s.ctx.today && (
          <button className="link-btn" onClick={() => setDate(s.ctx.today)}>{t('today.backToToday')}</button>
        )}
        <div className="summary">
          {(['completed', 'pending', 'failed', 'skipped'] as const).map((k) => (
            <div key={k} className={`sum-${k}`}>
              <b>{count[k]}</b>
              <span>{t(`today.summary.${k}`)}</span>
            </div>
          ))}
          <div className="sum-todo">
            <b>{count.todoDone}/{count.todoTotal}</b>
            <span>{t('today.summary.todo')}</span>
          </div>
        </div>
        <div className="segmented">
          {(['habits', 'todos'] as const).map((v) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{t(`today.view.${v}`)}</button>
          ))}
        </div>
        {view === 'todos' ? (
          <TodoList date={date} onMenu={setMenu} />
        ) : (
        <>
        <div className="search-row">
          <input
            type="search"
            placeholder={t('today.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {(['all', 'pending', 'done'] as Filter[]).map((f) => (
            <button key={f} className={`chip${filter === f ? ' on' : ''}`} onClick={() => setFilter(f)}>
              {t(`today.filter.${f}`)}
            </button>
          ))}
        </div>
        {!s.list.length && <p className="empty">{t('today.empty')}</p>}
        {secs.map(({ group, habits }) => {
          const hds = habits.map((h) => rows.get(h.id)!.hd);
          const gp = dailyProgress(hds, s.vacations, s.ctx, date);
          return (
            <section key={group?.id ?? 'none'} className="group">
              {group && (
                <button
                  className="group-head"
                  onClick={() => s.run(() => saveGroup({ ...group, collapsed: !group.collapsed }))}
                  aria-expanded={!group.collapsed}
                >
                  <span className="chev">{group.collapsed ? '▸' : '▾'}</span>
                  <span className="group-name">{group.name}</span>
                  <Ring value={gp.total ? gp.done / gp.total : 0} size={22} color="var(--accent)" />
                </button>
              )}
              {!group?.collapsed &&
                habits.map((h) => {
                  const r = rows.get(h.id)!;
                  return (
                    <HabitRow
                      key={h.id}
                      hd={r.hd}
                      period={r.period}
                      date={date}
                      onMenu={() => setMenu({ ...r, date })}
                    />
                  );
                })}
            </section>
          );
        })}
        </>
        )}
      </main>
      {menu && <HabitMenu {...menu} onClose={() => setMenu(null)} />}
    </>
  );
}

// 길게 누르기 메뉴 (SPEC 5.1)
function HabitMenu({ hd, period, date, onClose }: { hd: HabitData; period: Period; date: string; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const id = hd.habit.id;
  const mark = hd.marks.find((m) => m.date === date)?.mark;
  const ts = timestampFor(date, s.ctx.dayStartsAt, s.ctx.today, s.now);
  const future = date > s.ctx.today;
  const act = (fn: () => Promise<unknown>) => async () => {
    onClose();
    await s.run(fn);
  };
  const items: [string, () => void, boolean?][] = [
    [t('menu.note'), act(async () => {
      const note = prompt(t('menu.note'))?.trim();
      if (note) await addLog(id, ts, 0, note);
    }), future],
    [t('menu.enterValue'), act(async () => {
      const v = Number(prompt(t('menu.enterValue'), ''));
      if (v) await addLog(id, ts, v);
    }), future],
    [t('menu.history'), () => { onClose(); nav.go({ name: 'detail', habitId: id }); }],
    [t('menu.duplicate'), act(() => duplicateHabit(id, t('menu.copySuffix')))],
    [mark === 'skipped' ? t('menu.unskip') : t('menu.skip'), act(() => setMark(id, date, mark === 'skipped' ? null : 'skipped'))],
    [mark === 'failed' ? t('menu.unfail') : t('menu.fail'), act(() => setMark(id, date, mark === 'failed' ? null : 'failed'))],
    [t('menu.edit'), () => { onClose(); nav.go({ name: 'edit', habitId: id }); }],
  ];
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-title">{hd.habit.icon} {hd.habit.name}</div>
      {period.status === 'pending' && !mark && <p className="hint">{t('menu.skipHint')}</p>}
      {items.map(([label, fn, disabled]) => (
        <button key={label} className="sheet-item" onClick={fn} disabled={disabled}>{label}</button>
      ))}
      <button
        className="sheet-item danger"
        onClick={act(async () => {
          if (confirm(t('menu.deleteConfirm', { name: hd.habit.name }))) await deleteHabit(id);
        })}
      >
        {t('menu.delete')}
      </button>
    </Sheet>
  );
}
