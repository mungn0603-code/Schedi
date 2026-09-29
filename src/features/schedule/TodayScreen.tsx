import { parseISO } from 'date-fns';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Header } from '../../components/ui';
import { routineSections } from '../../domain/schedule';
import type { Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { HabitMenu } from './HabitMenu';
import { ListMenu } from './ListMenu';
import { ReorderSheet } from './ReorderSheet';
import { RoutineList } from './RoutineList';
import { TodoList } from './TodoList';
import { WeekStrip } from './WeekStrip';

type View = 'todos' | 'routines';

// 일정 | 루틴 두 페이지를 가로로 붙인 scroll-snap (ADR-0030). 손가락을 따라 넘어가고 위 전환 표시도 함께 움직인다
export function TodayScreen() {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const nav = useNav();
  // null = 논리 날짜 오늘을 따라감 (앱을 켜 둔 채 dayStartsAt이 지나도 갱신)
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? s.ctx.today;
  const setDate = (d: string) => setPicked(d === s.ctx.today ? null : d);
  const [menu, setMenu] = useState<{ hd: HabitData; period: Period; date: string } | null>(null);
  const [view, setView] = useState<View>('todos');
  const [listMenu, setListMenu] = useState(false);
  const [reorder, setReorder] = useState(false);
  const pager = useRef<HTMLDivElement>(null);
  const seg = useRef<HTMLDivElement>(null);
  const goView = (v: View) => {
    const el = pager.current!;
    el.scrollTo({ left: v === 'routines' ? el.clientWidth : 0, behavior: 'smooth' });
  };
  const onPagerScroll = () => {
    const el = pager.current!;
    const p = el.scrollLeft / el.clientWidth;
    seg.current?.style.setProperty('--p', String(Math.min(1, Math.max(0, p))));
    setView(p > 0.5 ? 'routines' : 'todos');
  };

  const secs = routineSections(s.list, s.groups, s.vacations, s.ctx, date, s.settings);
  const left = secs.reduce((n, x) => n + x.left, 0);

  return (
    <>
      <Header
        title={
          <div className="segmented sliding" ref={seg}>
            <span className="thumb" />
            {(['todos', 'routines'] as const).map((v) => (
              <button key={v} className={view === v ? 'on' : ''} data-tour={v === 'routines' ? 'routine-tab' : undefined} onClick={() => goView(v)}>
                {t(`today.view.${v}`)}
                {v === 'routines' && left > 0 && <span className="badge">{left}</span>}
              </button>
            ))}
          </div>
        }
        left={<button className="icon-btn" onClick={() => setListMenu(true)} aria-label={t('list.title')} aria-expanded={listMenu}>☰</button>}
        right={<button className="icon-btn" onClick={() => nav.go({ name: 'edit', routine: view === 'routines' })} aria-label={t('editor.new')}>＋</button>}
      />
      <main className="content">
        <WeekStrip date={date} onPick={setDate} />
        {date !== s.ctx.today && (
          <button className="link-btn" onClick={() => setDate(s.ctx.today)}>
            {parseISO(date).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric', weekday: 'short' })} · {t('today.backToToday')}
          </button>
        )}
        <div className="pager" ref={pager} onScroll={onPagerScroll}>
          <section data-tour="today-list" className={`todo-page${view === 'todos' ? '' : ' away'}`} aria-hidden={view !== 'todos'}>
            <TodoList date={date} onMenu={setMenu} />
          </section>
          <section data-tour="routine-list" className={view === 'routines' ? '' : 'away'} aria-hidden={view !== 'routines'}>
            <RoutineList secs={secs} date={date} onMenu={(r) => setMenu({ ...r, date })} />
          </section>
        </div>
      </main>
      {menu && <HabitMenu {...menu} onClose={() => setMenu(null)} />}
      {listMenu && <ListMenu view={view} onClose={() => setListMenu(false)} onReorder={() => setReorder(true)} />}
      {reorder && <ReorderSheet onClose={() => setReorder(false)} />}
    </>
  );
}
