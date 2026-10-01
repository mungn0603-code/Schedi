import { addDays, dayOfWeek, logicalDate, periodOf } from './date';
import { dailyProgress, isDue, lastLogDate, periodAt, periods, progressOf, type Period } from './status';
import type { Ctx, HabitData, Status, Vacation } from './types';

// 통계 카드 (ADR-0027)

// 기간 완료율: 끝난 날(진행 중이면 오늘)이 [from, 오늘]인 기간. 진행 중·건너뜀은 뺀다
// ponytail: 마감일이 먼 할 일을 일찍 끝내면 끝낸 날과 무관하게 오늘 기준으로 잡힌다
export function rangeRate(list: HabitData[], vacations: Vacation[], ctx: Ctx, from: string) {
  let done = 0;
  let total = 0;
  for (const hd of list) {
    if (hd.habit.archived) continue;
    for (const p of periods(hd, vacations, ctx)) {
      if (p.status === 'skipped' || p.status === 'pending') continue;
      if ((p.end < ctx.today ? p.end : ctx.today) < from) continue;
      total++;
      if (p.status === 'completed') done++;
    }
  }
  return { done, total };
}

// 날짜별 완료도: 반복 일정은 그날 예정분, 한 번짜리는 끝낸 날(못 끝냈으면 마감일)에 센다. 없으면 null
export function dayRatio(list: HabitData[], vacations: Vacation[], ctx: Ctx, d: string): number | null {
  let { done, total } = dailyProgress(list.filter((hd) => hd.habit.type !== 'todo'), vacations, ctx, d);
  for (const hd of list) {
    const h = hd.habit;
    if (h.type !== 'todo' || h.archived) continue;
    const st = periodAt(hd, vacations, ctx, h.startsOn)?.status;
    if (!st || st === 'skipped') continue;
    const doneOn = st === 'completed' ? lastLogDate(hd, ctx.dayStartsAt) : null;
    if ((doneOn ?? h.endsOn ?? h.startsOn) !== d) continue;
    total++;
    if (doneOn) done++;
  }
  return total ? done / total : null;
}

// 완료·미완료 분석 표 (ADR-0060): 항목별 완료·미완료 수와 놓친 요일. 미완료가 많은 순
// 반복 항목은 끝난 기간(진행 중·건너뜀 제외), 한 번짜리 할 일은 한 줄로 합친다
export interface Shortfall {
  id: string | null; // null = 한 번짜리 할 일 전체
  name: string;
  icon: string;
  done: number;
  missed: number;
  weakDows: number[]; // 놓친 횟수가 많은 요일 최대 2개 (하루 단위 목표만)
}
const MAX_WEAK_DOWS = 2;

export function shortfalls(list: HabitData[], vacations: Vacation[], ctx: Ctx, from: string): Shortfall[] {
  const out: Shortfall[] = [];
  const todos: Shortfall = { id: null, name: '', icon: '📝', done: 0, missed: 0, weakDows: [] };
  for (const hd of list) {
    const h = hd.habit;
    if (h.archived) continue;
    if (h.type === 'todo') {
      const p = periodAt(hd, vacations, ctx, h.startsOn);
      const end = h.endsOn ?? h.startsOn;
      if (p?.status === 'completed') {
        const d = lastLogDate(hd, ctx.dayStartsAt) ?? end;
        if (d >= from && d <= ctx.today) todos.done++;
      } else if ((p?.status === 'missed' || p?.status === 'failed') && end >= from) todos.missed++;
      continue;
    }
    const row: Shortfall = { id: h.id, name: h.name, icon: h.icon, done: 0, missed: 0, weakDows: [] };
    const byDow = [0, 0, 0, 0, 0, 0, 0];
    for (const p of periods(hd, vacations, ctx)) {
      if (p.end < from || p.end > ctx.today) continue;
      if (p.status === 'completed') row.done++;
      else if (p.status === 'missed' || p.status === 'failed') {
        row.missed++;
        if (p.start === p.end) byDow[dayOfWeek(p.end)]++;
      }
    }
    row.weakDows = byDow
      .map((n, d) => ({ n, d }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n || a.d - b.d)
      .slice(0, MAX_WEAK_DOWS)
      .map((x) => x.d)
      .sort((a, b) => a - b);
    if (row.done + row.missed) out.push(row);
  }
  if (todos.done + todos.missed) out.push(todos);
  const rate = (x: Shortfall) => x.done / (x.done + x.missed);
  return out.sort((a, b) => b.missed - a.missed || rate(a) - rate(b));
}

// 완료 시간대: [from, to] 논리 날짜의 기록(값 > 0)을 시각(0~23)별로 센다. 나쁜 습관 제외
export function hourCounts(list: HabitData[], dayStartsAt: string, from: string, to: string): number[] {
  const out = Array<number>(24).fill(0);
  for (const hd of list) {
    if (hd.habit.type === 'bad') continue;
    for (const l of hd.logs) {
      if (l.value <= 0) continue;
      const d = logicalDate(l.timestamp, dayStartsAt);
      if (d >= from && d <= to) out[new Date(l.timestamp).getHours()]++;
    }
  }
  return out;
}

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';
// 아침 5~11시, 오후 12~16시, 저녁 17~20시, 밤 21~4시 [가정]
export const dayPart = (h: number): DayPart => (h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 21 ? 'evening' : 'night');

// 달력에서 고른 날 한 일 (ADR-0031): 그날 기록(값 > 0)이 있는 항목과 그날 합계. 나쁜 습관 제외
export function doneOnDay(list: HabitData[], dayStartsAt: string, d: string): { hd: HabitData; sum: number }[] {
  const out: { hd: HabitData; sum: number }[] = [];
  for (const hd of list) {
    if (hd.habit.type === 'bad') continue;
    const sum = hd.logs.filter((l) => l.value > 0 && logicalDate(l.timestamp, dayStartsAt) === d).reduce((a, l) => a + l.value, 0);
    if (sum > 0) out.push({ hd, sum });
  }
  return out;
}

// 할 일 통계 (ADR-0035): 한 번짜리 + 주기 일정 회차. 기간 [from, 오늘]
export type TodoItem = { hd: HabitData; period: Period; end: string; doneOn?: string };
const UPCOMING_DAYS = 14; // 주기 일정은 앞으로 2주 안의 다음 회차 하나만 [가정]

export function todoSummary(list: HabitData[], vacations: Vacation[], ctx: Ctx, from: string) {
  const { today } = ctx;
  const done: TodoItem[] = [];
  const missed: TodoItem[] = [];
  const upcoming: TodoItem[] = [];
  const sort = (st: Period['status'], x: TodoItem) =>
    st === 'completed' ? done.push(x) : st === 'missed' || st === 'failed' ? missed.push(x) : undefined;
  for (const hd of list) {
    const h = hd.habit;
    if (h.archived) continue;
    if (h.type === 'todo') {
      const p = periodAt(hd, vacations, ctx, h.startsOn);
      if (!p || p.status === 'skipped') continue;
      const end = h.endsOn ?? h.startsOn;
      if (p.status === 'pending') upcoming.push({ hd, period: p, end });
      else if (p.status === 'completed') {
        const d = lastLogDate(hd, ctx.dayStartsAt) ?? end;
        if (d >= from && d <= today) done.push({ hd, period: p, end, doneOn: d });
      } else if (end >= from) missed.push({ hd, period: p, end });
    } else if (h.inSchedule) {
      for (const p of periods(hd, vacations, ctx)) if (p.end >= from && p.end <= today) sort(p.status, { hd, period: p, end: p.end, doneOn: p.end });
      for (let i = 0, d = today; i < UPCOMING_DAYS; i++, d = addDays(d, 1)) {
        const p = isDue(hd, d) ? periodAt(hd, vacations, ctx, d) : null;
        if (p?.status === 'pending') {
          upcoming.push({ hd, period: p, end: d });
          break;
        }
      }
    }
  }
  done.sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  missed.sort((a, b) => b.end.localeCompare(a.end));
  upcoming.sort((a, b) => a.end.localeCompare(b.end));
  return { done, missed, upcoming };
}

// 행 안 진행률 차트 (ADR-0045): date까지 최근 n일. 미래·예정 아닌 날은 status null
export function recentDays(hd: HabitData, vacations: Vacation[], ctx: Ctx, date: string, n: number): GridCell[] {
  return Array.from({ length: n }, (_, i) => {
    const d = addDays(date, i - n + 1);
    const p = d <= ctx.today ? periodAt(hd, vacations, ctx, d) : null;
    return { date: d, status: p?.status ?? null, frac: p ? progressOf(p) : 0 };
  });
}

// 격자 (ADR-0037): 열 = 주(weekStartsOn부터), 행 = 요일. 마지막 열이 이번 주. 미래·예정 아닌 날은 status null
export interface GridCell {
  date: string;
  status: Status | null;
  frac: number;
}
export function gridCells(hd: HabitData, vacations: Vacation[], ctx: Ctx, weeks: number): GridCell[][] {
  const start = addDays(periodOf(ctx.today, 'week', ctx.weekStartsOn).start, -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, w * 7 + i);
      const p = date <= ctx.today ? periodAt(hd, vacations, ctx, date) : null;
      return { date, status: p?.status ?? null, frac: p ? progressOf(p) : 0 };
    }),
  );
}
