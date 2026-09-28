import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { goalText, ruleText } from '../../components/format';
import { colorOf } from '../../components/palette';
import { Ring } from '../../components/ui';
import { addLog, deleteHabit, deleteLogs } from '../../db/actions';
import { daysUntil, logicalDate, timestampFor } from '../../domain/date';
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
    // 할 일은 어느 날 완료했든 다시 탭하면 취소 (ADR-0015)
    const today = hd.habit.type === 'todo' ? hd.logs : hd.logs.filter((l) => logicalDate(l.timestamp, s.ctx.dayStartsAt) === date);
    // 목표 1회/일 check는 다시 탭하면 취소 (ADR-0002)
    if (goal.unit === 'check' && goal.value === 1 && goal.interval === 'day' && period.sum > 0)
      return s.run(() => deleteLogs(today.map((l) => l.id)));
    await s.run(() => addLog(hd.habit.id, ts, 1));
  };
}

const md = (d: string) => d.slice(5).replace('-', '/');
// 할 일: 기간과 마감까지 남은 날 (ADR-0015)
function todoText(t: TFunction, start: string, end: string, today: string, st: string) {
  const range = start === end ? md(end) : `${md(start)}~${md(end)}`;
  if (st === 'completed' || st === 'skipped') return range;
  const n = daysUntil(today, end);
  return `${range} · ${n > 0 ? t('todo.dday', { n }) : n === 0 ? t('todo.dueToday') : t('todo.overdueDays', { n: -n })}`;
}

const DEL_W = 88; // 왼쪽으로 밀면 드러나는 삭제 칸 폭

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
  const [offset, setOffset] = useState(0); // 스와이프 위치 (≤ 0)
  const [open, setOpen] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const g = useRef<{ x: number; y: number; w: number; mode: 'idle' | 'drag' | 'swipe' | 'long' | 'scroll'; timer: number }>(null);

  // 열린 삭제 칸은 바깥을 누르면 닫는다. 그 누름은 닫기에만 쓰고 다른 행 기록 등으로 전달하지 않는다
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (wrap.current?.contains(e.target as Node)) return;
      e.stopPropagation();
      const swallow = (c: MouseEvent) => {
        c.stopPropagation();
        c.preventDefault();
      };
      document.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => document.removeEventListener('click', swallow, true), 500);
      setOpen(false);
      setOffset(0);
    };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [open]);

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
  const display = s.settings.progressDisplay;
  const sub = [
    habit.type === 'todo' ? todoText(t, habit.startsOn, habit.endsOn ?? habit.startsOn, s.ctx.today, st) : ruleText(t, period.plan.rule),
    habit.type !== 'todo' && goalText(t, goal, dragSum),
    display === 'fillPercent' && `${Math.round(Math.min(1, frac) * 100)}%`,
  ].filter(Boolean).join(', ');

  // 오른쪽 드래그로 진행량 올리기 (SPEC 4.8, ADR-0009). 차이만큼 Log 1건
  const commitDrag = async (f: number) => {
    const target = Math.round((f * goal.value) / step) * step;
    const delta = target - period.sum;
    if (delta) await s.run(() => addLog(habit.id, timestampFor(date, s.ctx.dayStartsAt, s.ctx.today, s.now), delta));
  };
  const settle = (o: boolean) => {
    setSwiping(false);
    setOpen(o);
    setOffset(o ? -DEL_W : 0);
  };

  return (
    <div className={`swipe-wrap${offset || swiping ? ' revealed' : ''}`} ref={wrap}>
      <button
        className="swipe-delete"
        tabIndex={open ? 0 : -1}
        onClick={async () => {
          settle(false);
          if (confirm(t('menu.deleteConfirm', { name: habit.name }))) await s.run(() => deleteHabit(habit.id));
        }}
      >
        {t('menu.delete')}
      </button>
      <div
        className={`habit-row status-${st}${future ? ' future' : ''}${swiping ? ' swiping' : ''}`}
        style={{ '--c': color, transform: offset ? `translateX(${offset}px)` : undefined } as CSSProperties}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          g.current = {
            x: e.clientX,
            y: e.clientY,
            w: e.currentTarget.offsetWidth,
            mode: 'idle',
            timer: window.setTimeout(() => {
              if (g.current?.mode === 'idle' && !open) {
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
              return;
            }
            if (Math.abs(dx) <= 10) return;
            clearTimeout(c.timer);
            // 왼쪽(또는 삭제 칸이 열린 상태) = 삭제 스와이프, 오른쪽 = 진행량
            c.mode = dx < 0 || open ? 'swipe' : future ? 'scroll' : 'drag';
            setSwiping(c.mode === 'swipe');
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* 이미 끝난 포인터 */
            }
          }
          if (c.mode === 'swipe') setOffset(Math.max(-DEL_W * 1.3, Math.min(0, (open ? -DEL_W : 0) + dx)));
          if (c.mode === 'drag') setDragFrac(Math.max(progressOf(period), Math.min(1.5, progressOf(period) + dx / c.w)));
        }}
        onPointerUp={() => {
          const c = g.current;
          g.current = null;
          if (!c) return;
          clearTimeout(c.timer);
          if (c.mode === 'swipe') settle(offset < -DEL_W / 2);
          else if (c.mode === 'drag' && dragFrac !== null) commitDrag(dragFrac);
          else if (c.mode === 'idle') {
            if (open) settle(false);
            else primary();
          }
          setDragFrac(null);
        }}
        onPointerCancel={() => {
          if (g.current) clearTimeout(g.current.timer);
          g.current = null;
          setDragFrac(null);
          settle(open);
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {display !== 'off' && <div className="fill" style={{ width: `${Math.min(1, frac) * 100}%` }} />}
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
    </div>
  );
}
