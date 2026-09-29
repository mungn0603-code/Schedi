import { addDays, periodOf } from './date';
import { isDue, lastLogDate, periodAt, type Period } from './status';
import type { Ctx, HabitData, Vacation } from './types';

export type Row = { hd: HabitData; period: Period };
export type SectionKey = 'daily' | 'overdue' | 'today' | 'week' | 'later' | 'done';

const WEEK_DAYS = 6; // 이번 주 = 오늘 뒤 6일까지 [가정]
const MAX_DONE = 20;

// 일정 탭 한 목록 (ADR-0026). 반복 일정은 date(선택한 날) 기준 '매일', 한 번짜리는 마감일별
// 지난 것(기한 지남·완료)은 이번 주 것만. 주가 바뀌면 목록에서 빠지고 데이터는 남는다
export function scheduleSections(list: HabitData[], vacations: Vacation[], ctx: Ctx, date: string): [SectionKey, Row[]][] {
  const { today } = ctx;
  const weekStart = periodOf(today, 'week', ctx.weekStartsOn).start;
  const daily = list
    .filter((hd) => hd.habit.type !== 'todo' && isDue(hd, date))
    .map((hd) => ({ hd, period: periodAt(hd, vacations, ctx, date)! }));

  const end = (x: Row) => x.hd.habit.endsOn ?? x.hd.habit.startsOn;
  const items = list
    .filter((hd) => hd.habit.type === 'todo' && !hd.habit.archived)
    .map((hd) => ({ hd, period: periodAt(hd, vacations, ctx, hd.habit.startsOn) }))
    .filter((x): x is Row => x.period !== null)
    .sort((a, b) => end(a).localeCompare(end(b)) || a.hd.habit.startsOn.localeCompare(b.hd.habit.startsOn));
  const isDone = (x: Row) => x.period.status === 'completed' || x.period.status === 'skipped';
  // 완료한 날 = 마지막 기록의 논리 날짜. 기록 없이 건너뛴 것은 마감일
  const doneOn = (x: Row) => lastLogDate(x.hd, ctx.dayStartsAt) ?? end(x);
  const open = items.filter((x) => !isDone(x));
  const week = addDays(today, WEEK_DAYS);
  return [
    ['daily', daily],
    ['overdue', open.filter((x) => end(x) < today && end(x) >= weekStart)],
    ['today', open.filter((x) => end(x) === today)],
    ['week', open.filter((x) => today < end(x) && end(x) <= week)],
    ['later', open.filter((x) => end(x) > week)],
    ['done', items.filter((x) => isDone(x) && doneOn(x) >= weekStart).sort((a, b) => doneOn(b).localeCompare(doneOn(a))).slice(0, MAX_DONE)],
  ];
}
