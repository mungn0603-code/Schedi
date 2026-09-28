import { addDays, dayOfMonth, dayOfWeek, eachDay, logicalDate, periodOf } from './date';
import type { Ctx, Habit, HabitData, RepeatPlan, RepeatRule, Status, Vacation } from './types';

export interface Period {
  start: string;
  end: string;
  plan: RepeatPlan;
  dueDays: string[];
  sum: number;
  status: Status;
}

export function planAt(plans: RepeatPlan[], date: string): RepeatPlan {
  const sorted = [...plans].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  let p = sorted[0];
  for (const q of sorted) if (q.effectiveFrom <= date) p = q;
  return p;
}

export function ruleIncludes(rule: RepeatRule, date: string): boolean {
  if (rule.kind === 'daily') return true;
  if (rule.kind === 'weekdays') return rule.days.includes(dayOfWeek(date));
  return rule.days.includes(dayOfMonth(date));
}

// 보관 여부와 무관한 일정 (통계 이력용)
export function scheduled(habit: Habit, plans: RepeatPlan[], date: string): boolean {
  if (date < habit.startsOn || (habit.endsOn && date > habit.endsOn)) return false;
  return ruleIncludes(planAt(plans, date).rule, date);
}

// SPEC 4.3
export const isDue = (hd: HabitData, date: string) => !hd.habit.archived && scheduled(hd.habit, hd.plans, date);

export const onVacation = (vacations: Vacation[], habitId: string, date: string) =>
  vacations.some(
    (v) => v.start <= date && date <= v.end && (v.habitIds === 'all' || v.habitIds.includes(habitId)),
  );

// 같은 logs 배열이면 재사용 (저장소는 쓰기마다 새 배열을 만든다)
const sumsCache = new WeakMap<object, { dayStartsAt: string; m: Map<string, number> }>();

export function sumsByDate(hd: HabitData, dayStartsAt: string): Map<string, number> {
  const c = sumsCache.get(hd.logs);
  if (c?.dayStartsAt === dayStartsAt) return c.m;
  const m = new Map<string, number>();
  sumsCache.set(hd.logs, { dayStartsAt, m });
  for (const l of hd.logs) {
    const d = logicalDate(l.timestamp, dayStartsAt);
    m.set(d, (m.get(d) ?? 0) + l.value);
  }
  return m;
}

// 할 일은 시작일~마감일 전체가 한 기간 (ADR-0015)
function spanOf(hd: HabitData, date: string, plan: RepeatPlan, weekStartsOn: number) {
  const h = hd.habit;
  return h.type === 'todo' ? { start: h.startsOn, end: h.endsOn ?? h.startsOn } : periodOf(date, plan.goal.interval, weekStartsOn);
}

// SPEC 4.4. 주·월 기간: 예정일이 모두 휴가면 skipped, 기간 내 DayMark 하나라도 있으면 그 표시 적용 (ADR-0006)
function statusOf(
  hd: HabitData,
  vacations: Vacation[],
  ctx: Ctx,
  p: Omit<Period, 'status' | 'sum'>,
  sums: Map<string, number>,
): Period {
  // 할 일은 기간 밖(시작 전·마감 후)에 한 기록·표시도 인정 (ADR-0015)
  const todo = hd.habit.type === 'todo';
  let sum = 0;
  if (todo) for (const v of sums.values()) sum += v;
  else for (const d of eachDay(p.start, p.end)) sum += sums.get(d) ?? 0;
  const mk = (status: Status): Period => ({ ...p, sum, status });
  if (p.dueDays.every((d) => onVacation(vacations, hd.habit.id, d))) return mk('skipped');
  const marks = todo ? hd.marks : hd.marks.filter((m) => p.start <= m.date && m.date <= p.end);
  if (marks.some((m) => m.mark === 'skipped')) return mk('skipped');
  if (marks.some((m) => m.mark === 'failed')) return mk('failed');
  const goal = p.plan.goal.value;
  const ended = p.end < ctx.today;
  if (hd.habit.type === 'bad') return mk(sum >= goal ? 'missed' : ended ? 'completed' : 'pending');
  return mk(sum >= goal ? 'completed' : ended ? 'missed' : 'pending');
}

// startsOn부터 until까지의 기간 목록 (예정일이 하나 이상인 기간만)
// ponytail: 매 호출마다 전체 일자를 순회. 수년치 × 습관 수백 개면 캐시 필요
export function periods(hd: HabitData, vacations: Vacation[], ctx: Ctx, until = ctx.today): Period[] {
  if (!hd.plans.length) return [];
  const map = new Map<string, Omit<Period, 'status' | 'sum'>>();
  const last = hd.habit.endsOn && hd.habit.endsOn < until ? hd.habit.endsOn : until;
  for (const d of eachDay(hd.habit.startsOn, last)) {
    if (!scheduled(hd.habit, hd.plans, d)) continue;
    const plan = planAt(hd.plans, d);
    const { start, end } = spanOf(hd, d, plan, ctx.weekStartsOn);
    const p = map.get(start);
    if (p) p.dueDays.push(d);
    else map.set(start, { start, end, plan, dueDays: [d] });
  }
  const sums = sumsByDate(hd, ctx.dayStartsAt);
  return [...map.values()].map((p) => statusOf(hd, vacations, ctx, p, sums));
}

// date가 속한 기간 하나. 예정일이 아니면 null
export function periodAt(hd: HabitData, vacations: Vacation[], ctx: Ctx, date: string): Period | null {
  if (!hd.plans.length || !scheduled(hd.habit, hd.plans, date)) return null;
  const plan = planAt(hd.plans, date);
  const { start, end } = spanOf(hd, date, plan, ctx.weekStartsOn);
  const dueDays = [...eachDay(start, end)].filter((d) => scheduled(hd.habit, hd.plans, d));
  return statusOf(hd, vacations, ctx, { start, end, plan, dueDays }, sumsByDate(hd, ctx.dayStartsAt));
}

// SPEC 4.5
export function streak(ps: Period[]): number {
  let n = 0;
  for (let i = ps.length - 1; i >= 0; i--) {
    const s = ps[i].status;
    if (s === 'skipped' || s === 'pending') continue;
    if (s !== 'completed') break;
    n++;
  }
  return n;
}

export function bestStreak(ps: Period[]): number {
  let cur = 0;
  let best = 0;
  for (const { status } of ps) {
    if (status === 'completed') best = Math.max(best, ++cur);
    else if (status === 'missed' || status === 'failed') cur = 0;
  }
  return best;
}

// SPEC 4.6. pending·skipped 제외 (T05: 진행 중 기간이 이미 completed면 포함, ADR-0007)
export function successRate(ps: Period[]): number | null {
  const c = ps.filter((p) => p.status === 'completed').length;
  const m = ps.filter((p) => p.status === 'missed' || p.status === 'failed').length;
  return c + m ? c / (c + m) : null;
}

// SPEC 4.7
export function dailyProgress(list: HabitData[], vacations: Vacation[], ctx: Ctx, date: string) {
  let done = 0;
  let total = 0;
  for (const hd of list) {
    if (hd.habit.excludeFromDailyProgress || !isDue(hd, date)) continue;
    const p = periodAt(hd, vacations, ctx, date);
    if (!p || p.status === 'skipped') continue;
    total++;
    if (p.status === 'completed') done++;
  }
  return { done, total };
}

export const progressOf = (p: Period) => Math.min(1, p.plan.goal.value ? p.sum / p.plan.goal.value : 0);

// 일정 연속 달성 (ADR-0018): 할 일을 1개 이상 완료한 논리 날짜들
export function todoDoneDays(list: HabitData[], dayStartsAt: string): Set<string> {
  const days = new Set<string>();
  for (const hd of list) {
    const { type, fromTodo, startsOn } = hd.habit;
    if (type !== 'todo' && !fromTodo) continue;
    for (const l of hd.logs) {
      if (l.value <= 0) continue;
      const d = logicalDate(l.timestamp, dayStartsAt);
      // 매일 루틴으로 바꾼 할 일은 할 일이던 때(루틴 시작 전) 기록만 (ADR-0022)
      if (type === 'todo' || d < startsOn) days.add(d);
    }
  }
  return days;
}

// 오늘 아직 못 했으면 어제까지 이어진 일수를 센다 (오늘 안에 하면 끊기지 않음)
export function dayStreak(days: Set<string>, today: string): number {
  let n = 0;
  for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) n++;
  return n;
}

export function bestDayStreak(days: Set<string>): number {
  let best = 0;
  for (const d of days) {
    if (days.has(addDays(d, -1))) continue; // 연속 구간의 첫날에서만 센다
    let n = 0;
    for (let x = d; days.has(x); x = addDays(x, 1)) n++;
    best = Math.max(best, n);
  }
  return best;
}

// 일정 실행률 (ADR-0019): 마감일이 [start, end]인 할 일 중 완료 수. 건너뛴 할 일·보관한 할 일은 뺀다
export function todoRate(list: HabitData[], vacations: Vacation[], ctx: Ctx, start: string, end: string) {
  let done = 0;
  let total = 0;
  for (const hd of list) {
    const h = hd.habit;
    const due = h.endsOn ?? h.startsOn;
    if (h.type !== 'todo' || h.archived || due < start || due > end) continue;
    const st = periodAt(hd, vacations, ctx, h.startsOn)?.status;
    if (!st || st === 'skipped') continue;
    total++;
    if (st === 'completed') done++;
  }
  return { done, total };
}
