import { useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { goalText, ruleText } from '../../components/format';
import { colorOf } from '../../components/palette';
import { Ring } from '../../components/ui';
import { addLog, deleteLogs } from '../../db/actions';
import { logicalDate, timestampFor } from '../../domain/date';
import { periods, progressOf, streak, type Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { MiniChart } from './MiniChart';

const isTime = (p: Period) => p.plan.goal.unit === 'minutes' || p.plan.goal.unit === 'hours';

// SPEC 4.8 탭 동작
function usePrimaryAction(hd: HabitData, period: Period, date: string) {
  const s = useStore();
  const nav = useNav();
  const { t } = useTranslation();
  return async () => {
    if (date > s.ctx.today) return;
    const goal = period.plan.goal;
    const ts = timestampFor(date, s.ctx.dayStartsAt, s.ctx.today, s.now);
    if (isTime(period)) {
      if (date === s.ctx.today) return nav.go({ name: 'timer', habitId: hd.habit.id });
      const v = Number(prompt(t('menu.enterValue')));
      if (v > 0) await s.run(() => addLog(hd.habit.id, ts, v));
      return;
    }
    const today = hd.logs.filter((l) => logicalDate(l.timestamp, s.ctx.dayStartsAt) === date);
    // 목표 1회/일 check는 다시 탭하면 취소 (ADR-0002)
    if (goal.unit === 'check' && goal.value === 1 && goal.interval === 'day' && period.sum > 0)
      return s.run(() => deleteLogs(today.map((l) => l.id)));
    await s.run(() => addLog(hd.habit.id, ts, 1));
  };
}

export function HabitRow({ hd, period, date, onMenu }: {
  hd: HabitData;
  period: Period;
  date: string;
  onMenu: () => void;
}) {
  const { t } = useTranslation();
  const s = useStore();
  const primary = usePrimaryAction(hd, period, date);
  const [dragFrac, setDragFrac] = useState<number | null>(null);
  const g = useRef<{ x: number; y: number; w: number; mode: 'idle' | 'drag' | 'long' | 'scroll'; timer: number }>(null);

  const { habit } = hd;
  const goal = period.plan.goal;
  const color = colorOf(habit.color);
  const st = period.status;
  const ps = habit.streakEnabled ? periods(hd, s.vacations, s.ctx) : [];
  const n = streak(ps);
  const running = s.timers.some((x) => x.habitId === habit.id);
  const frac = dragFrac ?? progressOf(period);
  const future = date > s.ctx.today;
  const step = goal.unit === 'hours' ? 0.25 : 1;
  const dragSum = dragFrac === null ? period.sum : Math.round((dragFrac * goal.value) / step) * step;
  const sub = [ruleText(t, period.plan.rule), goalText(t, goal, dragSum)].filter(Boolean).join(', ');

  // 좌우 드래그로 진행량 조절 (SPEC 4.8). 차이만큼 Log 1건
  const commitDrag = async (f: number) => {
    const target = Math.round((f * goal.value) / step) * step;
    const delta = target - period.sum;
    if (delta) await s.run(() => addLog(habit.id, timestampFor(date, s.ctx.dayStartsAt, s.ctx.today, s.now), delta));
  };

  return (
    <div
      className={`habit-row status-${st}${future ? ' future' : ''}`}
      style={{ '--c': color } as CSSProperties}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        const w = e.currentTarget.offsetWidth;
        g.current = {
          x: e.clientX,
          y: e.clientY,
          w,
          mode: 'idle',
          timer: window.setTimeout(() => {
            if (g.current?.mode === 'idle') {
              g.current.mode = 'long';
              navigator.vibrate?.(10);
              onMenu();
            }
          }, 500),
        };
      }}
      onPointerMove={(e) => {
        const c = g.current;
        if (!c || c.mode === 'long' || c.mode === 'scroll') return;
        const dx = e.clientX - c.x;
        const dy = e.clientY - c.y;
        if (c.mode === 'idle') {
          if (Math.abs(dy) > 10) {
            c.mode = 'scroll';
            clearTimeout(c.timer);
          } else if (Math.abs(dx) > 10 && !future) {
            c.mode = 'drag';
            clearTimeout(c.timer);
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }
        if (c.mode === 'drag') setDragFrac(Math.max(0, Math.min(1.5, progressOf(period) + dx / c.w)));
      }}
      onPointerUp={() => {
        const c = g.current;
        g.current = null;
        if (!c) return;
        clearTimeout(c.timer);
        if (c.mode === 'drag' && dragFrac !== null) commitDrag(dragFrac);
        else if (c.mode === 'idle') primary();
        setDragFrac(null);
      }}
      onPointerCancel={() => {
        if (g.current) clearTimeout(g.current.timer);
        g.current = null;
        setDragFrac(null);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="fill" style={{ width: `${Math.min(1, frac) * 100}%` }} />
      <span className="habit-icon">{habit.icon}</span>
      <div className="habit-text">
        <div className="habit-name">{habit.name}</div>
        <div className="habit-sub">
          {sub}
          {running && ' ⏱'}
        </div>
      </div>
      {s.settings.rowChart !== 'none' && <MiniChart ps={ps.length ? ps : periods(hd, s.vacations, s.ctx)} kind={s.settings.rowChart} />}
      {habit.streakEnabled && n > 0 && <span className="streak">🔥{n}</span>}
      <button
        className="row-btn"
        disabled={future}
        onClick={primary}
        aria-label={t('today.record', { name: habit.name })}
      >
        <Ring value={frac} size={40} stroke={3} color="#fff">
          {st === 'completed' ? '✓' : st === 'missed' || st === 'failed' ? '✕' : st === 'skipped' ? '–' : isTime(period) && period.sum === 0 ? '▶' : '+'}
        </Ring>
      </button>
    </div>
  );
}
