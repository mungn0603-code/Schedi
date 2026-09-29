import { logicalDate } from './date';
import { dailyProgress, lastLogDate, periodAt, periods } from './status';
import type { Ctx, HabitData, Vacation } from './types';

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
