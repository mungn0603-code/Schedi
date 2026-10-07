import { addDays, eachDay, periodOf } from './date';
import { isDue, lastLogDate, periodAt, progressOf, type Period } from './status';
import type { Ctx, Group, HabitData, Settings, Status, Vacation } from './types';

export type Row = { hd: HabitData; period: Period };
// 'overdue'·'today'·'later'·'done' 또는 날짜(YYYY-MM-DD): 내일부터 6일 뒤까지는 날짜별 섹션 (ADR-0070)
export type SectionKey = string;

const WEEK_DAYS = 6; // 날짜별 섹션 = 오늘 뒤 6일까지 [가정]
const MAX_DONE = 20;

export const isRoutine = (hd: HabitData) => hd.habit.type !== 'todo' && !hd.habit.inSchedule;

// 일정 페이지 (ADR-0026, ADR-0030). 주기 일정(반복이지만 루틴 아님)은 date(선택한 날) 예정분을 '오늘'에 함께, 한 번짜리는 마감일별
// 지난 것(기한 지남·완료)은 이번 주 것만. 주가 바뀌면 목록에서 빠지고 데이터는 남는다
// 행 안 진행률 보기 (ADR-0047): 격자는 없앴다. 예전에 격자를 고른 설정은 막대로 보인다
export const rowChartOf = (s: Pick<Settings, 'rowChart'>) => (s.rowChart === 'grid' ? 'bar' : s.rowChart);

export type HidePrefs = Pick<Settings, 'hideCompleted' | 'hideFailed' | 'hideSkipped'>;
export const isHidden = (st: Status, p: HidePrefs) =>
  (p.hideCompleted && st === 'completed') || (p.hideFailed && (st === 'missed' || st === 'failed')) || (p.hideSkipped && st === 'skipped');

// 일정 페이지 숨기기 (ADR-0045): 섹션 구성은 그대로 두고 행만 뺀다
export const hideRows = (secs: [SectionKey, Row[]][], p: HidePrefs): [SectionKey, Row[]][] =>
  secs.map(([k, xs]) => [k, xs.filter((x) => !isHidden(x.period.status, p))]);

export function scheduleSections(list: HabitData[], vacations: Vacation[], ctx: Ctx, date: string): [SectionKey, Row[]][] {
  const { today } = ctx;
  const weekStart = periodOf(today, 'week', ctx.weekStartsOn).start;
  const recurring = list
    .filter((hd) => hd.habit.type !== 'todo' && hd.habit.inSchedule && isDue(hd, date))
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
  // 오늘 끝낸 것은 오늘까지 제자리에 완료 상태로 남고, 다음 날 '완료'로 내려간다 (ADR-0074)
  const stays = (x: Row) => isDone(x) && doneOn(x) === today && end(x) >= weekStart;
  const open = items.filter((x) => !isDone(x) || stays(x));
  const week = addDays(today, WEEK_DAYS);
  return [
    ['overdue', open.filter((x) => end(x) < today && end(x) >= weekStart)],
    ['today', [...recurring, ...open.filter((x) => end(x) === today)]],
    ...[...eachDay(addDays(today, 1), week)].map((d): [SectionKey, Row[]] => [d, open.filter((x) => end(x) === d)]),
    ['later', open.filter((x) => end(x) > week)],
    ['done', items.filter((x) => isDone(x) && !stays(x) && doneOn(x) >= weekStart).sort((a, b) => doneOn(b).localeCompare(doneOn(a))).slice(0, MAX_DONE)],
  ];
}

export type ListPrefs = Pick<Settings, 'sortMode' | 'hideCompleted' | 'hideFailed' | 'hideSkipped' | 'collapseDoneGroups'>;
export interface RoutineSection {
  group: Group | null; // null = 그룹 없음
  rows: Row[];
  left: number; // 숨기기 전 남은(pending) 수
  collapsed: boolean;
}

// 루틴 페이지 (ADR-0030, ADR-0037): 선택한 날 예정인 루틴을 주 그룹별로. 그룹 없음 먼저, 그룹은 order 순
// 정렬·숨기기는 설정값. 완료 그룹 접기는 남은 게 없는 그룹을 접는다
export function routineSections(
  list: HabitData[],
  groups: Group[],
  vacations: Vacation[],
  ctx: Ctx,
  date: string,
  prefs: ListPrefs,
): RoutineSection[] {
  const done = (r: Row) => r.period.status !== 'pending';
  const byOrder = (a: Row, b: Row) => a.hd.habit.order - b.hd.habit.order;
  const cmp =
    prefs.sortMode === 'progress'
      ? (a: Row, b: Row) => progressOf(a.period) - progressOf(b.period) || byOrder(a, b)
      : prefs.sortMode === 'doneLast'
        ? (a: Row, b: Row) => Number(done(a)) - Number(done(b)) || byOrder(a, b)
        : byOrder;
  const hidden = (r: Row) => isHidden(r.period.status, prefs);
  const rows = list
    .filter((hd) => isRoutine(hd) && isDue(hd, date))
    .map((hd) => ({ hd, period: periodAt(hd, vacations, ctx, date)! }))
    .sort(cmp);
  const ids = new Set(groups.map((g) => g.id));
  const groupOf = (r: Row) => (r.hd.habit.mainGroupId && ids.has(r.hd.habit.mainGroupId) ? r.hd.habit.mainGroupId : null);
  return [null, ...[...groups].sort((a, b) => a.order - b.order)]
    .map((group) => ({ group, mine: rows.filter((r) => groupOf(r) === (group?.id ?? null)) }))
    .filter((x) => x.mine.length)
    .map(({ group, mine }) => {
      const left = mine.filter((r) => !done(r)).length;
      return {
        group,
        rows: mine.filter((r) => !hidden(r)),
        left,
        collapsed: !!group && (group.collapsed || (prefs.collapseDoneGroups && left === 0)),
      };
    });
}
