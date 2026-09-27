import { useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { unitLabel } from '../../components/format';
import { colorOf } from '../../components/palette';
import { PeriodChart } from '../../components/PeriodChart';
import { Header, MonthCalendar, SortableList } from '../../components/ui';
import { addDays, periodOf } from '../../domain/date';
import { bestStreak, dailyProgress, periods, streak, successRate } from '../../domain/status';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { DEFAULT_SETTINGS } from '../../db/db';

const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);

export function StatsScreen() {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const [sel, setSel] = useState<string[] | null>(null); // null = 전체
  const [reorder, setReorder] = useState(false);
  const [month, setMonth] = useState(`${s.ctx.today.slice(0, 7)}-01`);
  const [chartHabit, setChartHabit] = useState<string>('');

  const active = s.list.filter((hd) => !hd.habit.archived);
  const list = sel ? active.filter((hd) => sel.includes(hd.habit.id)) : active;
  const ps = new Map(list.map((hd) => [hd.habit.id, periods(hd, s.vacations, s.ctx)]));
  const ratio = (d: string) => {
    const p = dailyProgress(list, s.vacations, s.ctx, d);
    return p.total ? p.done / p.total : null;
  };

  const order = [
    ...s.settings.statsSectionOrder.filter((x) => DEFAULT_SETTINGS.statsSectionOrder.includes(x)),
    ...DEFAULT_SETTINGS.statsSectionOrder.filter((x) => !s.settings.statsSectionOrder.includes(x)),
  ];

  const thisWeek = periodOf(s.ctx.today, 'week', s.ctx.weekStartsOn).start;
  const lastStart = addDays(thisWeek, -7);
  const lastEnd = addDays(thisWeek, -1);

  const sectionsById: Record<string, () => ReactNode> = {
    // 주간 요약 (SPEC 5.4, 항목은 [가정])
    recap: () => {
      let done = 0;
      let total = 0;
      for (let d = lastStart; d <= lastEnd; d = addDays(d, 1)) {
        const p = dailyProgress(list, s.vacations, s.ctx, d);
        done += p.done;
        total += p.total;
      }
      const per = list.map((hd) => ({
        hd,
        n: periods(hd, s.vacations, s.ctx, lastEnd).filter((p) => p.start >= lastStart && p.status === 'completed').length,
        st: streak(periods(hd, s.vacations, s.ctx, lastEnd)),
      }));
      const longest = per.reduce((a, b) => (b.st > a.st ? b : a), { st: 0 } as { st: number; hd?: (typeof per)[0]['hd'] });
      return (
        <>
          <p className="muted">{lastStart} ~ {lastEnd}</p>
          <div className="stat-grid">
            <div className="stat"><b>{pct(total ? done / total : null)}</b><span>{t('stats.recapRate')}</span></div>
            <div className="stat"><b>{longest.st ? `🔥${longest.st}` : '–'}</b><span>{longest.hd ? `${longest.hd.habit.icon} ${longest.hd.habit.name}` : t('stats.recapLongest')}</span></div>
          </div>
          <ul className="stat-list">
            {per.map(({ hd, n }) => (
              <li key={hd.habit.id}><span>{hd.habit.icon} {hd.habit.name}</span><b>{t('stats.times', { n })}</b></li>
            ))}
          </ul>
        </>
      );
    },
    calendar: () => (
      <MonthCalendar
        month={month}
        weekStartsOn={s.ctx.weekStartsOn}
        onMonth={setMonth}
        cell={(d) => {
          const r = d <= s.ctx.today ? ratio(d) : null;
          return (
            <span className="cal-day heat" style={{ '--r': r ?? 0 } as CSSProperties}>
              {Number(d.slice(8))}
            </span>
          );
        }}
      />
    ),
    streaks: () => (
      <ul className="stat-list">
        {list.filter((hd) => hd.habit.streakEnabled).map((hd) => {
          const p = ps.get(hd.habit.id)!;
          return (
            <li key={hd.habit.id}>
              <span>{hd.habit.icon} {hd.habit.name}</span>
              <b>🔥{streak(p)} <small className="muted">/ {t('detail.best')} {bestStreak(p)}</small></b>
            </li>
          );
        })}
      </ul>
    ),
    success: () => (
      <ul className="stat-list">
        {list.map((hd) => {
          const r = successRate(ps.get(hd.habit.id)!);
          return (
            <li key={hd.habit.id} className="bar-item">
              <span>{hd.habit.icon} {hd.habit.name}</span>
              <b>{pct(r)}</b>
              <i style={{ width: `${(r ?? 0) * 100}%`, background: colorOf(hd.habit.color) }} />
            </li>
          );
        })}
      </ul>
    ),
    habitChart: () => {
      const hd = list.find((x) => x.habit.id === chartHabit) ?? list[0];
      if (!hd) return null;
      const p = ps.get(hd.habit.id)!;
      const goal = p.at(-1)?.plan.goal ?? hd.plans[0].goal;
      return (
        <>
          <select value={hd.habit.id} onChange={(e) => setChartHabit(e.target.value)}>
            {list.map((x) => <option key={x.habit.id} value={x.habit.id}>{x.habit.icon} {x.habit.name}</option>)}
          </select>
          <PeriodChart
            data={p.slice(-12).map((x) => ({ label: x.start.slice(5).replace('-', '/'), value: Math.round(x.sum * 10) / 10 }))}
            color={colorOf(hd.habit.color)}
            unit={unitLabel(t, goal)}
          />
        </>
      );
    },
    overview: () => {
      const weeks = Array.from({ length: 12 }, (_, i) => addDays(thisWeek, -7 * (11 - i)));
      const data = weeks.map((w) => {
        let done = 0;
        let total = 0;
        for (let i = 0; i < 7; i++) {
          const d = addDays(w, i);
          if (d > s.ctx.today) break;
          const p = dailyProgress(list, s.vacations, s.ctx, d);
          done += p.done;
          total += p.total;
        }
        return { label: w.slice(5).replace('-', '/'), value: total ? Math.round((done / total) * 100) : 0 };
      });
      // 연간: 최근 53주 × 7일
      const yearStart = addDays(thisWeek, -52 * 7);
      const cells = Array.from({ length: 53 * 7 }, (_, i) => addDays(yearStart, i));
      return (
        <>
          <h3>{t('stats.weekly')}</h3>
          <div className="chart">
            <ResponsiveContainer width="100%" height={140}>
              <BarChart data={data}>
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
                <YAxis hide domain={[0, 100]} />
                <Tooltip cursor={{ fill: 'var(--ring-track)' }} contentStyle={{ background: 'var(--card)', border: 'none', borderRadius: 8, color: 'var(--text)' }} formatter={(v) => [`${v}%`, '']} />
                <Bar dataKey="value" fill="var(--accent)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <h3>{t('stats.yearly')}</h3>
          <div className="year-grid" ref={(el) => { if (el) el.scrollLeft = el.scrollWidth; }}>
            {cells.map((d) => (
              <i key={d} title={d} style={{ '--r': d <= s.ctx.today ? (ratio(d) ?? 0) : 0 } as CSSProperties} className={d > s.ctx.today ? 'none' : ''} />
            ))}
          </div>
        </>
      );
    },
  };

  return (
    <>
      <Header
        title={t('stats.title')}
        onBack={nav.back}
        right={<button className="text-btn" onClick={() => setReorder(!reorder)}>{reorder ? t('common.done') : t('stats.reorder')}</button>}
      />
      <main className="content">
        <div className="day-chips">
          <button className={sel === null ? 'chip on' : 'chip'} onClick={() => setSel(null)}>{t('stats.all')}</button>
          {active.map((hd) => {
            const on = sel?.includes(hd.habit.id) ?? false;
            return (
              <button
                key={hd.habit.id}
                className={on ? 'chip on' : 'chip'}
                onClick={() => {
                  const next = on ? sel!.filter((x) => x !== hd.habit.id) : [...(sel ?? []), hd.habit.id];
                  setSel(next.length ? next : null);
                }}
              >
                {hd.habit.icon} {hd.habit.name}
              </button>
            );
          })}
        </div>
        {reorder ? (
          <SortableList
            items={order}
            keyOf={(x) => x}
            render={(x) => <span>{t(`stats.section.${x}`)}</span>}
            onReorder={(next) => s.setSettings({ statsSectionOrder: next })}
          />
        ) : !list.length ? (
          <p className="empty">{t('today.empty')}</p>
        ) : (
          order.map((id) => (
            <section key={id} className="card">
              <h2>{t(`stats.section.${id}`)}</h2>
              {sectionsById[id]()}
            </section>
          ))
        )}
      </main>
    </>
  );
}
