import { lastLogDate, periodAt } from './status';
import type { Ctx, HabitData, Vacation } from './types';

// 한 일 분류 (ADR-0028)
const MAX_NAME = 20;
export const MAX_CLASSIFY = 100; // 한 번에 보내는 개수

// 기간 [from, 오늘]에 끝낸 한 번짜리 일정
export function doneTodos(list: HabitData[], vacations: Vacation[], ctx: Ctx, from: string): HabitData[] {
  return list.filter((hd) => {
    const h = hd.habit;
    if (h.type !== 'todo' || h.archived || periodAt(hd, vacations, ctx, h.startsOn)?.status !== 'completed') return false;
    const d = lastLogDate(hd, ctx.dayStartsAt);
    return !!d && d >= from && d <= ctx.today;
  });
}

// 신뢰 경계: AI 응답에서 번호가 [0, n)이고 이름이 짧은 문자열인 것만 받는다. 결과[i] = 카테고리 또는 undefined
export function cleanCategories(raw: unknown, n: number): (string | undefined)[] {
  const out: (string | undefined)[] = Array(n).fill(undefined);
  if (!Array.isArray(raw)) return out;
  for (const x of raw) {
    const i = x?.i;
    const c = typeof x?.category === 'string' ? x.category.replace(/\s+/g, ' ').trim() : '';
    if (Number.isInteger(i) && i >= 0 && i < n && c && c.length <= MAX_NAME) out[i] = c;
  }
  return out;
}

// 카테고리별로 묶고 많은 순. 분류 안 된 것은 null 묶음으로 맨 뒤
export function byCategory(items: HabitData[]): [string | null, HabitData[]][] {
  const m = new Map<string | null, HabitData[]>();
  for (const hd of items) {
    const k = hd.habit.category ?? null;
    m.set(k, [...(m.get(k) ?? []), hd]);
  }
  return [...m].sort((a, b) => (a[0] === null ? 1 : b[0] === null ? -1 : b[1].length - a[1].length));
}
