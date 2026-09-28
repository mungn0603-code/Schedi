import { useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { unitLabel } from '../../components/format';
import { colorOf } from '../../components/palette';
import { PeriodChart } from '../../components/PeriodChart';
import { Header, MonthCalendar, SortableList } from '../../components/ui';
import { addDays, periodOf } from '../../domain/date';
import { bestDayStreak, bestStreak, dailyProgress, dayStreak, periods, streak, successRate, todoDoneDays, todoRate } from '../../domain/status';
import { appMinutes, sleepAverage } from '../../domain/events';
import { useStore } from '../../store';
import { DEFAULT_SETTINGS } from '../../db/db';
import { habitInsights, weakestDay, weekdayRates, WINDOW_DAYS, type Tier } from '../../domain/insights';

const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);

export function StatsScreen() {
  const { t } = useTranslation();
  const s = useStore();
  const [sel, setSel] = useState<string[] | null>(null); // null = 전체
  const [reorder, setReorder] = useState(false);
  const [month, setMonth] = useState(`${s.ctx.today.slice(0, 7)}-01`);
  const [chartHabit, setChartHabit] = useState<string>('');
  const [view, setView] = useState<'schedule' | 'habits'>('schedule'); // 일정이 기본 (ADR-0019)

  // 할 일은 1회성이라 습관 통계에서 뺀다
  const active = s.list.filter((hd) => !hd.habit.archived && hd.habit.type !== 'todo');
  const list = sel ? active.filter((hd) => sel.includes(hd.habit.id)) : active;
  const ps = new Map(list.map((hd) => [hd.habit.id, periods(hd, s.vacations, s.ctx)]));
  const ratio = (d: string) => {
    const p = dailyProgress(list, s.vacations, s.ctx, d);
    return p.total ? p.done / p.total : null;
  };

  // 새로 추가된 섹션은 저장된 순서 앞에 둔다
  const order = [
    ...DEFAULT_SETTINGS.statsSectionOrder.filter((x) => !s.settings.statsSectionOrder.includes(x)),
    ...s.settings.statsSectionOrder.filter((x) => DEFAULT_SETTINGS.statsSectionOrder.includes(x)),
  ];

  const thisWeek = periodOf(s.ctx.today, 'week', s.ctx.weekStartsOn).start;
  const lastStart = addDays(thisWeek, -7);
  const lastEnd = addDays(thisWeek, -1);

  const sectionsById: Record<string, () => ReactNode> = {
    // 할 수 있는 것·못한 것 (SPEC 5.4, ADR-0011)
    insights: () => {
      const ins = habitInsights(list, s.vacations, s.ctx);
      const wd = weekdayRates(list, s.vacations, s.ctx);
      const weak = weakestDay(wd);
      const tiers: Tier[] = ['strong', 'shaky', 'hard'];
      return (
        <>
          <p className="muted">{t('insights.window', { n: WINDOW_DAYS })}</p>
          {!ins.length && <p className="muted">{t('insights.noData')}</p>}
          {tiers.map((tier) => {
            const xs = ins.filter((x) => x.tier === tier);
            if (!xs.length) return null;
            return (
              <div key={tier} className={`tier tier-${tier}`}>
                <h3>{t(`insights.tier.${tier}`)} <span className="muted">{xs.length}</span></h3>
                <ul className="stat-list">
                  {xs.map((x) => (
                    <li key={x.hd.habit.id} className="bar-item">
                      <span>{x.hd.habit.icon} {x.hd.habit.name}</span>
                      <b>
                        {pct(x.rate)}
                        {x.missed > 0 && <small className="muted"> · {t('insights.missed', { n: x.missed })}</small>}
                      </b>
                      <i style={{ width: `${x.rate * 100}%`, background: `var(--tier-${tier})` }} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <h3>{t('insights.weekday')}</h3>
          <div className="weekday-bars">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (s.ctx.weekStartsOn + i) % 7).map((d) => (
              <div key={d} className={d === weak ? 'weak' : ''}>
                <span className="bar"><i style={{ height: `${(wd[d] ?? 0) * 100}%` }} /></span>
                <small>{pct(wd[d])}</small>
                <span>{t(`dow.${d}`)}</span>
              </div>
            ))}
          </div>
          {weak !== null && <p className="hint">{t('insights.weakest', { day: t(`dowLong.${weak}`), rate: pct(wd[weak]) })}</p>}
        </>
      );
    },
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

  const schedule = () => {
    const cur = todoRate(s.list, s.vacations, s.ctx, thisWeek, addDays(thisWeek, 6));
    const prev = todoRate(s.list, s.vacations, s.ctx, lastStart, lastEnd);
    const r = (x: typeof cur) => (x.total ? Math.round((x.done / x.total) * 100) : null);
    const diff = r(cur) !== null && r(prev) !== null ? r(cur)! - r(prev)! : null;
    const days = todoDoneDays(s.list, s.ctx.dayStartsAt);
    // SNS·수면 (ADR-0025): 단축어가 보낸 기록, 이번 주
    const weekEnd = addDays(thisWeek, 6);
    const apps = appMinutes(s.events, s.ctx.dayStartsAt, thisWeek, weekEnd);
    const snsTotal = apps.reduce((a, [, m]) => a + m, 0);
    const sleep = sleepAverage(s.events, s.ctx.dayStartsAt, thisWeek, weekEnd);
    const hm = (m: number) => t('stats.life.hm', { h: Math.floor(m / 60), m: m % 60 });
    const last = s.events.at(-1);
    return (
      <>
        <section className="card">
          <h2>{t('stats.schedule.rate')}</h2>
          {cur.total ? (
            <div className="stat-grid">
              <div className="stat">
                <b>{r(cur)}%</b>
                <span>{t('stats.schedule.rateDetail', { done: cur.done, total: cur.total })}</span>
              </div>
              <div className="stat">
                <b>{diff === null ? '–' : `${diff > 0 ? '+' : ''}${diff}%p`}</b>
                <span>{t('stats.schedule.vsLast')}</span>
              </div>
            </div>
          ) : (
            <p className="muted">{t('stats.schedule.noPlan')}</p>
          )}
        </section>
        <section className="card">
          <h2>{t('stats.schedule.streak')}</h2>
          <div className="stat-grid">
            <div className="stat"><b>🔥 {t('todo.streak', { count: dayStreak(days, s.ctx.today) })}</b><span>{t('stats.schedule.current')}</span></div>
            <div className="stat"><b>{t('todo.streak', { count: bestDayStreak(days) })}</b><span>{t('detail.best')}</span></div>
          </div>
        </section>
        <section className="card">
          <h2>{t('stats.life.title')}</h2>
          {s.events.length ? (
            <>
              <div className="stat-grid">
                <div className="stat"><b>{apps.length ? hm(snsTotal) : '–'}</b><span>{t('stats.life.sns')}</span></div>
                <div className="stat"><b>{sleep === null ? '–' : hm(sleep)}</b><span>{t('stats.life.sleep')}</span></div>
              </div>
              {apps.length > 0 && (
                <ul className="stat-list">
                  {apps.map(([app, m]) => <li key={app}><span>{app}</span><b>{hm(m)}</b></li>)}
                </ul>
              )}
              <p className="hint">{t('stats.life.last', { n: s.events.length, at: new Date(last!.ts).toLocaleString() })}</p>
            </>
          ) : (
            <p className="muted">{t('stats.life.empty')}</p>
          )}
        </section>
        <section className="card">
          <h2>{t('stats.schedule.calendar')}</h2>
          <MonthCalendar
            month={month}
            weekStartsOn={s.ctx.weekStartsOn}
            onMonth={setMonth}
            cell={(d) => (
              <span className="cal-day heat" style={{ '--r': days.has(d) ? 1 : 0 } as CSSProperties}>
                {Number(d.slice(8))}
              </span>
            )}
          />
        </section>
      </>
    );
  };

  return (
    <>
      <Header
        title={t('stats.title')}
        right={view === 'habits' && <button className="text-btn" onClick={() => setReorder(!reorder)}>{reorder ? t('common.done') : t('stats.reorder')}</button>}
      />
      <main className="content">
        <div className="segmented">
          {(['schedule', 'habits'] as const).map((v) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{t(`stats.view.${v}`)}</button>
          ))}
        </div>
        {view === 'schedule' ? schedule() : (<>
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
        </>)}
      </main>
    </>
  );
}
