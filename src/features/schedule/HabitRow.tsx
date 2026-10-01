import { useRef, useState, type CSSProperties } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ddayText, dueText, goalText, md, ruleText } from '../../components/format';
import { colorOf } from '../../components/palette';
import { Ring } from '../../components/ui';
import { addLog, deleteLogs } from '../../db/actions';
import { logicalDate, timestampFor } from '../../domain/date';
import { isRoutine, rowChartOf } from '../../domain/schedule';
import { recentDays } from '../../domain/stats';
import { periods, progressOf, streak, type Period } from '../../domain/status';
import { stepCount } from '../../domain/steps';
import type { HabitData } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { RowChart } from './RowChart';

const CHART_DAYS = 7; // 행 안 차트 기간 (ADR-0045) [가정]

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

// 할 일: 기간과 마감까지 남은 날 (ADR-0015)
function todoText(t: TFunction, start: string, end: string, today: string, st: string) {
  const range = start === end ? md(end) : `${md(start)}~${md(end)}`;
  if (st === 'completed' || st === 'skipped') return range;
  return `${range} · ${ddayText(t, today, end)}`;
}

const LONG_MS = 500; // 길게 누르기 판정 시간 [가정]

export function HabitRow({ hd, period, date, onMenu, onOpen }: {
  hd: HabitData;
  period: Period;
  date: string;
  onMenu: () => void;
  onOpen?: () => void; // 있으면 몸통 탭은 상세(메모) 열기, 완료는 오른쪽 버튼만 (ADR-0034)
}) {
  const { t } = useTranslation();
  const s = useStore();
  const primary = usePrimaryAction(hd, period, date);
  const [dragFrac, setDragFrac] = useState<number | null>(null);
  const [pressing, setPressing] = useState(false);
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
  const steps = stepCount(habit.memo);
  const sub = [
    habit.type === 'todo' ? todoText(t, habit.startsOn, habit.endsOn ?? habit.startsOn, s.ctx.today, st) : ruleText(t, period.plan.rule),
    habit.type === 'todo' && dueText(t, habit),
    habit.type !== 'todo' && goalText(t, goal, dragSum),
    // 주기 일정은 시각·종료일 (ADR-0033)
    habit.inSchedule && habit.reminder.mode === 'custom' && habit.reminder.times[0],
    habit.inSchedule && habit.endsOn && `~${md(habit.endsOn)}`,
    steps.total > 0 && t('memo.steps', steps),
  ].filter(Boolean).join(', ');

  // 오른쪽 드래그로 진행량 올리기 (SPEC 4.8, ADR-0009). 차이만큼 Log 1건
  const commitDrag = async (f: number) => {
    const target = Math.round((f * goal.value) / step) * step;
    const delta = target - period.sum;
    if (delta) await s.run(() => addLog(habit.id, timestampFor(date, s.ctx.dayStartsAt, s.ctx.today, s.now), delta));
  };
  const reset = () => {
    if (g.current) clearTimeout(g.current.timer);
    g.current = null;
    setPressing(false);
    setDragFrac(null);
  };
  const isTodo = habit.type === 'todo';
  const chart = rowChartOf(s.settings);

  // 가로 밀기는 습관↔할 일 넘김과 겹치므로 삭제·설정은 길게 누르기 메뉴로 연다 (ADR-0016)
  return (
    <div
      className={`habit-row status-${st}${future ? ' future' : ''}${isTodo ? ' todo' : ''}${pressing ? ' pressing' : ''}`}
      style={{ '--c': color } as CSSProperties}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        setPressing(true);
        g.current = {
          x: e.clientX,
          y: e.clientY,
          w: e.currentTarget.offsetWidth,
          mode: 'idle',
          timer: window.setTimeout(() => {
            if (g.current?.mode !== 'idle') return;
            g.current.mode = 'long';
            setPressing(false);
            navigator.vibrate?.(10);
            onMenu();
          }, LONG_MS),
        };
      }}
      onPointerMove={(e) => {
        const c = g.current;
        if (!c || c.mode === 'long' || c.mode === 'scroll') return;
        const dx = e.clientX - c.x;
        const dy = e.clientY - c.y;
        if (c.mode === 'idle') {
          if (Math.abs(dx) <= 10 && Math.abs(dy) <= 10) return;
          clearTimeout(c.timer);
          setPressing(false);
          // 오른쪽 드래그 = 진행량 (습관만). 나머지는 스크롤·보기 넘김에 맡긴다
          c.mode = dx > 10 && Math.abs(dy) <= 10 && !future && !isTodo ? 'drag' : 'scroll';
          if (c.mode === 'scroll') return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* 이미 끝난 포인터 */
          }
        }
        if (c.mode === 'drag') setDragFrac(Math.max(progressOf(period), Math.min(1.5, progressOf(period) + dx / c.w)));
      }}
      onPointerUp={() => {
        const c = g.current;
        const f = dragFrac;
        reset();
        if (c?.mode === 'drag' && f !== null) commitDrag(f);
        else if (c?.mode === 'idle') (onOpen ?? primary)();
      }}
      onPointerCancel={reset}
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
        {/* 루틴 페이지만. 일정(할 일·주기 일정)에는 쓸 일이 없다 (ADR-0047) */}
        {chart !== 'none' && isRoutine(hd) && <RowChart days={recentDays(hd, s.vacations, s.ctx, date, CHART_DAYS)} kind={chart} />}
      </div>
      {habit.streakEnabled && n > 0 && <span className="streak">🔥{n}</span>}
      <button
        className="row-btn"
        disabled={future}
        onClick={primary}
        aria-label={t('today.record', { name: habit.name })}
      >
        <Ring value={frac} size={40} stroke={3}>
          {st === 'completed' ? '✓' : st === 'missed' || st === 'failed' ? '✕' : st === 'skipped' ? '–' : isTime(period) && period.sum === 0 ? '▶' : '+'}
        </Ring>
      </button>
    </div>
  );
}
