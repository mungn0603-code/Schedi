import { addDays, dayOfWeek } from './date';
import { dailyProgress, periods, successRate } from './status';
import type { Ctx, HabitData, Vacation } from './types';

// 강점·약점 기준 (SPEC 5.4, [가정] ADR-0011)
export const WINDOW_DAYS = 28;
export const STRONG = 0.8;
export const SHAKY = 0.5;

export type Tier = 'strong' | 'shaky' | 'hard';

export interface HabitInsight {
  hd: HabitData;
  rate: number;
  completed: number;
  missed: number; // missed + failed
  tier: Tier;
}

export const tierOf = (rate: number): Tier => (rate >= STRONG ? 'strong' : rate >= SHAKY ? 'shaky' : 'hard');

// 최근 WINDOW_DAYS에 걸친 기간만 본다. 판정할 기간이 없으면 제외
export function habitInsights(list: HabitData[], vacations: Vacation[], ctx: Ctx): HabitInsight[] {
  const from = addDays(ctx.today, -(WINDOW_DAYS - 1));
  const out: HabitInsight[] = [];
  for (const hd of list) {
    const ps = periods(hd, vacations, ctx).filter((p) => p.end >= from);
    const rate = successRate(ps);
    if (rate === null) continue;
    out.push({
      hd,
      rate,
      completed: ps.filter((p) => p.status === 'completed').length,
      missed: ps.filter((p) => p.status === 'missed' || p.status === 'failed').length,
      tier: tierOf(rate),
    });
  }
  return out.sort((a, b) => b.rate - a.rate);
}

// 요일별 완료율 (0=일). 진행 중인 오늘은 빼고 어제부터 WINDOW_DAYS일. 예정 습관이 없던 요일은 null
export function weekdayRates(list: HabitData[], vacations: Vacation[], ctx: Ctx): (number | null)[] {
  const done = Array(7).fill(0);
  const total = Array(7).fill(0);
  for (let i = 1; i <= WINDOW_DAYS; i++) {
    const d = addDays(ctx.today, -i);
    const p = dailyProgress(list, vacations, ctx, d);
    done[dayOfWeek(d)] += p.done;
    total[dayOfWeek(d)] += p.total;
  }
  return total.map((t, i) => (t ? done[i] / t : null));
}

export function weakestDay(rates: (number | null)[]): number | null {
  let best: number | null = null;
  rates.forEach((r, i) => {
    if (r !== null && (best === null || r < rates[best]!)) best = i;
  });
  return best;
}
