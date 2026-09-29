import { addDays, dayOfWeek, periodOf } from './date';
import { isRoutine } from './schedule';
import { periods, planAt } from './status';
import type { Ctx, GoalUnit, HabitData, RepeatRule, Vacation } from './types';

// AI C: 주간 리캡 (ADR-0039). 숫자는 전부 여기서 계산해 AI에 넘긴다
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
  end: string;
  habits: RecapHabit[];
}

// 이번 주 시작일. 리캡을 이 주에 이미 봤는지 비교하는 키
export const weekKey = (ctx: Ctx) => periodOf(ctx.today, 'week', ctx.weekStartsOn).start;

export function weekRecap(list: HabitData[], vacations: Vacation[], ctx: Ctx): WeekRecap {
  const start = addDays(weekKey(ctx), -7);
  const end = addDays(start, 6);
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
  return { start, end, habits };
}

export interface Change {
  days?: number[];
  time?: string;
  goal?: number;
}
export interface Suggestion {
  habitId: string;
  change: Change;
  reason: string;
}
export interface RecapAi {
  summary: string[];
  suggestions: Suggestion[];
}

const MAX_LINES = 3;
const MAX_SUGGESTIONS = 5;
const MAX_TEXT = 200;
const text = (x: unknown) => (typeof x === 'string' ? x.trim().slice(0, MAX_TEXT) : '');

// AI 응답 검사. 요약이 없으면 null(오류). 제안은 번호 h(recap.habits 순서)가 맞고 바꿀 값이 하나 이상 유효한 것만
export function cleanRecap(raw: unknown, recap: WeekRecap): RecapAi | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { summary?: unknown; suggestions?: unknown };
  const summary = (Array.isArray(o.summary) ? o.summary : [o.summary]).map(text).filter(Boolean).slice(0, MAX_LINES);
  if (!summary.length) return null;
  const suggestions: Suggestion[] = [];
  for (const x of Array.isArray(o.suggestions) ? o.suggestions : []) {
    if (!x || typeof x !== 'object') continue;
    const s = x as Record<string, unknown>;
    const h = Number.isInteger(s.h) ? recap.habits[s.h as number] : undefined;
    const reason = text(s.reason);
    if (!h || !reason) continue;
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
  return { summary, suggestions };
}
