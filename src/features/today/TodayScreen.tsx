import { parseISO } from 'date-fns';
import { useRef, useState, type TouchEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Header, Ring } from '../../components/ui';
import { saveGroup } from '../../db/actions';
import { sections } from '../../domain/groups';
import { dailyProgress, isDue, periodAt, type Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { HabitMenu } from './HabitMenu';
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
  const [filter, setFilter] = useState<Filter>('pending');
  const [menu, setMenu] = useState<{ hd: HabitData; period: Period; date: string } | null>(null);
  const [view, setView] = useState<'habits' | 'todos'>('habits');
  // 습관·할 일을 가로로 붙인 scroll-snap 페이지. 손가락을 따라 넘어가고 위 표시도 함께 움직인다 (ADR-0014)
  // 습관 행은 touch-action: pan-y라 오른쪽 드래그는 진행량이 받고, 왼쪽 밀기는 아래 onTouchEnd가 넘긴다
  const pager = useRef<HTMLDivElement>(null);
  const seg = useRef<HTMLDivElement>(null);
  const goView = (v: 'habits' | 'todos') => {
    const el = pager.current!;
    el.scrollTo({ left: v === 'todos' ? el.clientWidth : 0, behavior: 'smooth' });
  };
  const onPagerScroll = () => {
    const el = pager.current!;
    const p = el.scrollLeft / el.clientWidth;
    seg.current?.style.setProperty('--p', String(Math.min(1, Math.max(0, p))));
    setView(p > 0.5 ? 'todos' : 'habits');
  };
  // 페이지 밖(현황 카드 등)과 습관 행에서 민 가로 스와이프도 전환
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const el = e.target as HTMLElement;
    const inPager = el.closest('.pager') && !el.closest('.habit-row:not(.todo)');
    touch.current = inPager || el.closest('input, textarea') ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const t0 = touch.current;
    touch.current = null;
    if (!t0) return;
    const dx = e.changedTouches[0].clientX - t0.x;
    const dy = e.changedTouches[0].clientY - t0.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2) return;
    goView(dx < 0 ? 'todos' : 'habits');
  };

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
      <main className="content" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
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
        <div className="segmented sliding" ref={seg}>
          <span className="thumb" />
          {(['habits', 'todos'] as const).map((v) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => goView(v)}>{t(`today.view.${v}`)}</button>
          ))}
        </div>
        <div className="pager" ref={pager} onScroll={onPagerScroll}>
        <section className={view === 'habits' ? '' : 'away'} aria-hidden={view !== 'habits'}>
        <div className="search-row">
          <input
            type="search"
            placeholder={t('today.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {(['pending', 'done', 'all'] as Filter[]).map((f) => (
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
        </section>
        <section className={view === 'todos' ? '' : 'away'} aria-hidden={view !== 'todos'}>
          <TodoList date={date} onMenu={setMenu} />
        </section>
        </div>
      </main>
      {menu && <HabitMenu {...menu} onClose={() => setMenu(null)} />}
    </>
  );
}
