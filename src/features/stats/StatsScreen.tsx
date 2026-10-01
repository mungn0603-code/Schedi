import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { RecapSheet } from '../../components/RecapSheet';
import { Header, MonthCalendar, Sheet } from '../../components/ui';
import { dayPart, dayRatio, doneOnDay, hourCounts, rangeRate, shortfalls, type DayPart } from '../../domain/stats';
import { addDays } from '../../domain/date';
import { bestDayStreak, bestStreak, dayStreak, doneDays, periods, streak } from '../../domain/status';
import { useStore } from '../../store';
import { CategoryCard } from './CategoryCard';
import { DoneList } from './DoneList';
import { LifeCard } from './LifeCard';
import { TodoStats } from './TodoStats';

const RANGES = [7, 28, 90];
const PARTS: DayPart[] = ['morning', 'afternoon', 'evening', 'night'];
const PART_COLOR: Record<DayPart, string> = { morning: '#ff9f0a', afternoon: '#0a84ff', evening: '#bf5af2', night: '#5e5ce6' };
const DONE = '#30c85a';
const MISSED = '#ff9f0a';
const MAX_GAP_ROWS = 8; // 한 화면에 들어오게 [가정]

// 통계: 카드뉴스 한 화면 (ADR-0027)
export function StatsScreen() {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const [days, setDays] = useState(7);
  const [sel, setSel] = useState<string | null>(null); // null = 전체, 'todos' = 할 일 (ADR-0035), 그 밖 = 반복 항목 id
  const [month, setMonth] = useState(`${s.ctx.today.slice(0, 7)}-01`);
  const [day, setDay] = useState<string | null>(null); // 달력에서 누른 날 (ADR-0031)
  const [recap, setRecap] = useState(false);

  const today = s.ctx.today;
  const from = addDays(today, -(days - 1));
  const all = s.list.filter((hd) => !hd.habit.archived);
  const repeating = all.filter((hd) => hd.habit.type !== 'todo');
  const todos = sel === 'todos';
  const picked = sel && !todos ? s.byId.get(sel) : undefined;
  const list = picked ? [picked] : all;

  const rate = rangeRate(list, s.vacations, s.ctx, from);
  const pct = rate.total ? Math.round((rate.done / rate.total) * 100) : null;

  // 반복 일정 하나를 고르면 그 일정의 연속, 전체면 하루 1개 이상 기록한 날의 연속 (ADR-0018)
  let cur: number;
  let best: number;
  if (picked) {
    const ps = periods(picked, s.vacations, s.ctx);
    cur = streak(ps);
    best = bestStreak(ps);
  } else {
    const ds = doneDays(all, s.ctx.dayStartsAt);
    cur = dayStreak(ds, today);
    best = bestDayStreak(ds);
  }

  const hours = hourCounts(list, s.ctx.dayStartsAt, from, today);
  const byPart = Object.fromEntries(PARTS.map((p) => [p, 0])) as Record<DayPart, number>;
  hours.forEach((n, h) => (byPart[dayPart(h)] += n));
  const maxHour = Math.max(1, ...hours);
  const gaps = picked ? [] : shortfalls(all, s.vacations, s.ctx, from).slice(0, MAX_GAP_ROWS);

  return (
    <>
      <Header title={t('stats.title')} right={<button className="text-btn" data-tour="recap-open" onClick={() => setRecap(true)}>{t('recap.open')}</button>} />
      <main className="content">
        <div className="segmented">
          {RANGES.map((n) => (
            <button key={n} className={days === n ? 'on' : ''} onClick={() => setDays(n)}>{t('stats.lastDays', { n })}</button>
          ))}
        </div>

        <div className="pick-row">
            <button className={sel === null ? 'pick on' : 'pick'} onClick={() => setSel(null)}>
              <span className="pick-icon">📋</span>
              <span>{t('stats.all')}</span>
            </button>
            <button className={todos ? 'pick on' : 'pick'} onClick={() => setSel('todos')}>
              <span className="pick-icon">📝</span>
              <span>{t('stats.todos.title')}</span>
            </button>
            {repeating.map(({ habit: h }) => (
              <button key={h.id} className={sel === h.id ? 'pick on' : 'pick'} onClick={() => setSel(h.id)}>
                <span className="pick-icon">{h.icon}</span>
                <span>{h.name}</span>
              </button>
            ))}
        </div>

        {todos ? <TodoStats from={from} /> : (<>
        <h2 className="card-label">{t('stats.card.rate')}</h2>
        <section className="card big-card" data-tour="stats-rate">
          <div className="big-head">
            <span className="big-icon">📊</span>
            <div>
              <b>{pct === null ? '–' : `${pct}%`}</b>
              <span className="muted">{t('stats.card.rateDetail', { total: rate.total, done: rate.done })}</span>
            </div>
          </div>
          <div className="split-bar">
            <i style={{ flex: rate.done, background: DONE }} />
            <i style={{ flex: rate.total - rate.done, background: MISSED }} />
          </div>
          <div className="legend">
            <span><i style={{ background: DONE }} />{t('stats.card.done', { n: rate.done })}</span>
            <span><i style={{ background: MISSED }} />{t('stats.card.missed', { n: rate.total - rate.done })}</span>
          </div>
        </section>

        {/* 완료·미완료 분석 (ADR-0060): 어디가 모자랐는지 표 하나로. 줄을 누르면 그 항목 통계 */}
        {!picked && (
          <>
            <h2 className="card-label">{t('stats.gap.title')}</h2>
            <section className="card">
              {!gaps.length ? (
                <p className="muted">{t('stats.gap.none')}</p>
              ) : (
                <table className="gap-table">
                  <thead>
                    <tr>
                      <th>{t('stats.gap.item')}</th>
                      <th>{t('stats.gap.done')}</th>
                      <th>{t('stats.gap.missed')}</th>
                      <th>{t('stats.gap.lack')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gaps.map((g) => (
                      <tr key={g.id ?? 'todos'} onClick={() => setSel(g.id ?? 'todos')}>
                        <td>{g.icon} {g.id ? g.name : t('stats.todos.title')}</td>
                        <td className="num ok">{g.done}</td>
                        <td className={g.missed ? 'num bad' : 'num'}>{g.missed}</td>
                        <td className="lack">
                          {!g.missed
                            ? t('stats.gap.fine')
                            : !g.id
                              ? t('stats.gap.overdue')
                              : g.weakDows.length
                                ? t('stats.gap.dows', { days: g.weakDows.map((d) => t(`dow.${d}`)).join('·') })
                                : t('stats.gap.short')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}

        <h2 className="card-label">{t('stats.card.streak')}</h2>
        <section className="card big-card">
          <div className="big-head">
            <span className="big-icon">🔥</span>
            <div>
              <b>{t('stats.card.days', { n: cur })}</b>
              <span className="muted">
                {cur ? t('stats.card.streakOn', { best }) : t('stats.card.streakOff')}
              </span>
            </div>
          </div>
          <div className="split-bar">
            <i style={{ flex: cur, background: 'var(--accent)' }} />
            <i style={{ flex: Math.max(best - cur, cur ? 0 : 1), background: 'var(--card2)' }} />
          </div>
        </section>

        <h2 className="card-label">{t('stats.card.hours')}</h2>
        <section className="card">
          {/* 시각별 막대 24개. 차트 라이브러리 없이 CSS로 (ADR-0055) */}
          <div className="hour-chart" role="img" aria-label={t('stats.card.hours')}>
            {hours.map((n, h) => (
              <div key={h} className="hour-col">
                <i style={{ height: `${(n / maxHour) * 100}%`, background: PART_COLOR[dayPart(h)] }} />
                {h % 6 === 0 && <span>{t('stats.card.hour', { h })}</span>}
              </div>
            ))}
          </div>
          <div className="legend">
            {PARTS.map((p) => (
              <span key={p}><i style={{ background: PART_COLOR[p] }} />{t(`stats.part.${p}`)} · {byPart[p]}</span>
            ))}
          </div>
        </section>

        <h2 className="card-label">{t('stats.card.calendar')}</h2>
        <section className="card" data-tour="stats-calendar">
          <MonthCalendar
            month={month}
            weekStartsOn={s.ctx.weekStartsOn}
            onMonth={setMonth}
            cell={(d) => {
              const r = d <= today ? dayRatio(list, s.vacations, s.ctx, d) : null;
              return (
                <button className="cal-day heat" style={{ '--r': r ?? 0 } as CSSProperties} disabled={d > today} onClick={() => setDay(d)}>
                  {Number(d.slice(8))}
                </button>
              );
            }}
          />
        </section>

        {!picked && <CategoryCard from={from} />}
        {!picked && <LifeCard />}
        </>)}
      </main>
      {day && (
        <Sheet onClose={() => setDay(null)}>
          <div className="sheet-title">{new Date(`${day}T00:00`).toLocaleDateString(i18n.language, { month: 'long', day: 'numeric', weekday: 'short' })}</div>
          <DoneList items={doneOnDay(list, s.ctx.dayStartsAt, day)} />
        </Sheet>
      )}
      {recap && <RecapSheet onClose={() => setRecap(false)} />}
    </>
  );
}

