import { addDays as dfAddDays, differenceInCalendarDays, endOfMonth, format, getDay, parseISO, startOfMonth } from 'date-fns';
import type { GoalInterval } from './types';

const FMT = 'yyyy-MM-dd';

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// 로컬 벽시계 기준. dayStartsAt 이전 시각은 전날 소속 (SPEC 4.1)
export function logicalDate(ts: number, dayStartsAt: string): string {
  const d = new Date(ts);
  if (d.getHours() * 60 + d.getMinutes() < toMinutes(dayStartsAt)) d.setDate(d.getDate() - 1);
  return format(d, FMT);
}

// 과거 날짜에 기록할 때 쓰는 timestamp. 논리 하루의 중간(시작+12시간)이라 dayStartsAt을 ±12시간 바꿔도 같은 날에 남는다
export function timestampFor(date: string, dayStartsAt: string, today: string, now: number): number {
  if (date === today) return now;
  const d = parseISO(date);
  d.setMinutes(toMinutes(dayStartsAt) + 12 * 60);
  return d.getTime();
}

export const daysUntil = (from: string, to: string) => differenceInCalendarDays(parseISO(to), parseISO(from));
export const addDays = (date: string, n: number) => format(dfAddDays(parseISO(date), n), FMT);
export const dayOfWeek = (date: string) => getDay(parseISO(date));
export const dayOfMonth = (date: string) => Number(date.slice(8, 10));

export function periodOf(date: string, interval: GoalInterval, weekStartsOn: number) {
  if (interval === 'day') return { start: date, end: date };
  if (interval === 'week') {
    const start = addDays(date, -((dayOfWeek(date) - weekStartsOn + 7) % 7));
    return { start, end: addDays(start, 6) };
  }
  const d = parseISO(date);
  return { start: format(startOfMonth(d), FMT), end: format(endOfMonth(d), FMT) };
}

export function* eachDay(start: string, end: string) {
  for (let d = start; d <= end; d = addDays(d, 1)) yield d;
}
