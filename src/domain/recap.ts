import { addDays, dayOfWeek, periodOf } from './date';
import { isRoutine } from './schedule';
import { todoSummary } from './stats';
import { periods, planAt } from './status';
import type { Ctx, GoalUnit, HabitData, RepeatRule, Vacation } from './types';

// 회고 (ADR-0039 주간 리캡 → ADR-0059): 지난주 시작일부터 오늘까지. 숫자는 전부 여기서 계산해 AI에 넘긴다
export interface RecapHabit {
  id: string;
  name: string;
  rule: RepeatRule;
  time?: string;
  goal: number;
  unit: GoalUnit;
  done: number;
  total: number; // 완료 + 실패 (건너뜀·휴가 제외)
  rate: number | null;
  skipsByDow: number[]; // 0=일 … 6=토
  notes: string[]; // 건너뛰기 사유
}
export interface WeekRecap {
  start: string;
  end: string; // 오늘
  habits: RecapHabit[];
  // 일정(할 일 + 주기 일정 회차): 기간 안에 끝낸 수, 놓친 수, 아직 남은 수
  todos: { done: number; missed: number; upcoming: number };
  overdue: { id: string; name: string; end: string }[]; // 놓친 한 번짜리 할 일. 미루기 제안 대상
}

const MAX_OVERDUE = 10;

// 이번 주 시작일. 리캡을 이 주에 이미 봤는지 비교하는 키
export const weekKey = (ctx: Ctx) => periodOf(ctx.today, 'week', ctx.weekStartsOn).start;

export function weekRecap(list: HabitData[], vacations: Vacation[], ctx: Ctx): WeekRecap {
  const start = addDays(weekKey(ctx), -7);
  const end = ctx.today;
  const inWeek = (d: string) => start <= d && d <= end;
  const habits = list
    .filter((hd) => isRoutine(hd) && !hd.habit.archived && hd.plans.length)
    .flatMap((hd): RecapHabit[] => {
      const ps = periods(hd, vacations, ctx, end).filter((p) => p.dueDays.some(inWeek));
      if (!ps.length) return [];
      const done = ps.filter((p) => p.status === 'completed').length;
      const total = done + ps.filter((p) => p.status === 'missed' || p.status === 'failed').length;
      const skips = hd.marks.filter((m) => m.mark === 'skipped' && inWeek(m.date));
      const skipsByDow = [0, 0, 0, 0, 0, 0, 0];
      for (const m of skips) skipsByDow[dayOfWeek(m.date)]++;
      const plan = planAt(hd.plans, end);
      const r = hd.habit.reminder;
      return [{
        id: hd.habit.id,
        name: hd.habit.name,
        rule: plan.rule,
        ...(r.enabled && r.mode === 'custom' && r.times[0] ? { time: r.times[0] } : {}),
        goal: plan.goal.value,
        unit: plan.goal.unit,
        done,
        total,
        rate: total ? done / total : null,
        skipsByDow,
        notes: skips.flatMap((m) => (m.note ? [m.note] : [])),
      }];
    });
  const td = todoSummary(list, vacations, ctx, start);
  return {
    start,
    end,
    habits,
    todos: { done: td.done.length, missed: td.missed.length, upcoming: td.upcoming.length },
    overdue: td.missed
      .filter((x) => x.hd.habit.type === 'todo')
      .slice(0, MAX_OVERDUE)
      .map((x) => ({ id: x.hd.habit.id, name: x.hd.habit.name, end: x.end })),
  };
}

export interface Change {
  days?: number[];
  time?: string;
  goal?: number;
  due?: string; // 놓친 할 일의 새 마감일 (ADR-0059)
}
export interface Suggestion {
  habitId: string;
  change: Change;
  reason: string;
}
export interface RecapAi {
  summary: string[]; // 분석
  directions: string[]; // 앞으로의 활동 방향
  suggestions: Suggestion[];
}

const MAX_POSTPONE_DAYS = 7;

const MAX_LINES = 3;
const MAX_SUGGESTIONS = 5;
const MAX_TEXT = 200;
const text = (x: unknown) => (typeof x === 'string' ? x.trim().slice(0, MAX_TEXT) : '');

// AI 응답 검사. 요약이 없으면 null(오류). 제안은 번호 h(recap.habits 순서)가 맞고 바꿀 값이 하나 이상 유효한 것만
// 할 일 제안은 번호 t(recap.overdue 순서)와 in(오늘부터 1~7일 뒤)
export function cleanRecap(raw: unknown, recap: WeekRecap): RecapAi | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { summary?: unknown; directions?: unknown; suggestions?: unknown };
  const lines = (x: unknown) => (Array.isArray(x) ? x : [x]).map(text).filter(Boolean).slice(0, MAX_LINES);
  const summary = lines(o.summary);
  if (!summary.length) return null;
  const directions = lines(o.directions);
  const suggestions: Suggestion[] = [];
  for (const x of Array.isArray(o.suggestions) ? o.suggestions : []) {
    if (!x || typeof x !== 'object') continue;
    const s = x as Record<string, unknown>;
    const reason = text(s.reason);
    if (!reason) continue;
    const todo = Number.isInteger(s.t) ? recap.overdue[s.t as number] : undefined;
    if (todo) {
      if (Number.isInteger(s.in) && (s.in as number) >= 1 && (s.in as number) <= MAX_POSTPONE_DAYS)
        suggestions.push({ habitId: todo.id, change: { due: addDays(recap.end, s.in as number) }, reason });
      if (suggestions.length === MAX_SUGGESTIONS) break;
      continue;
    }
    const h = Number.isInteger(s.h) ? recap.habits[s.h as number] : undefined;
    if (!h) continue;
    const change: Change = {};
    if (Array.isArray(s.days)) {
      const days = [...new Set(s.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
      if (days.length) change.days = days;
    }
    if (typeof s.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)) change.time = s.time;
    // 체크 1회 목표는 목표값을 바꿀 의미가 없다
    if (h.unit !== 'check' && Number.isInteger(s.goal) && (s.goal as number) >= 1 && (s.goal as number) <= 1000 && s.goal !== h.goal)
      change.goal = s.goal as number;
    if (!Object.keys(change).length) continue;
    suggestions.push({ habitId: h.id, change, reason });
    if (suggestions.length === MAX_SUGGESTIONS) break;
  }
  return { summary, directions, suggestions };
}
