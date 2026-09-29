import { parseISO } from 'date-fns';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Header } from '../../components/ui';
import type { Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { HabitMenu } from './HabitMenu';
import { TodoList } from './TodoList';
import { WeekStrip } from './WeekStrip';

// 일정 탭: 반복 일정과 한 번짜리 일정을 한 목록으로 (ADR-0026)
export function TodayScreen() {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const nav = useNav();
  // null = 논리 날짜 오늘을 따라감 (앱을 켜 둔 채 dayStartsAt이 지나도 갱신)
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? s.ctx.today;
  const setDate = (d: string) => setPicked(d === s.ctx.today ? null : d);
  const [menu, setMenu] = useState<{ hd: HabitData; period: Period; date: string } | null>(null);

  const title =
    date === s.ctx.today
      ? t('today.title')
      : parseISO(date).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric', weekday: 'short' });

  return (
    <>
      <Header
        title={title}
        right={<button className="icon-btn" onClick={() => nav.go({ name: 'edit' })} aria-label={t('editor.new')}>＋</button>}
      />
      <main className="content">
        <WeekStrip date={date} onPick={setDate} />
        {date !== s.ctx.today && (
          <button className="link-btn" onClick={() => setDate(s.ctx.today)}>{t('today.backToToday')}</button>
        )}
        <TodoList date={date} onMenu={setMenu} />
      </main>
      {menu && <HabitMenu {...menu} onClose={() => setMenu(null)} />}
    </>
  );
}
