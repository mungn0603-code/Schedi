import { describe, expect, it } from 'vitest';
import { hideRows, routineSections, rowChartOf, scheduleSections, type ListPrefs } from './schedule';
import type { Group, HabitData, HabitType } from './types';

// 2026-06-10 수요일, 주 시작 월요일 → 이번 주 6/8~
const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: '2026-06-10' };
const at = (d: string) => new Date(`${d}T12:00`).getTime();

function item(id: string, type: HabitType, startsOn: string, endsOn?: string, doneOn?: string): HabitData {
  return {
    habit: {
      id, name: id, icon: '', color: '', type, startsOn, endsOn, streakEnabled: false,
      excludeFromDailyProgress: false, reminder: { enabled: false, mode: 'auto', times: [] }, order: 0, archived: false, createdAt: 0,
    },
    plans: [{ id: 'p', habitId: id, effectiveFrom: startsOn, rule: { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: doneOn ? [{ id: 'l', habitId: id, timestamp: at(doneOn), value: 1 }] : [],
    marks: [],
  };
}

const ids = (list: HabitData[]) =>
  Object.fromEntries(scheduleSections(list, [], ctx, ctx.today).map(([k, xs]) => [k, xs.map((x) => x.hd.habit.id)]));

const prefs: ListPrefs = { sortMode: 'doneLast', hideCompleted: false, hideFailed: false, hideSkipped: false, collapseDoneGroups: false };
const routineIds = (list: HabitData[], groups: Group[], p: ListPrefs) =>
  routineSections(list, groups, [], ctx, ctx.today, p).map((x) => [x.group?.id ?? null, x.rows.map((r) => r.hd.habit.id)]);

describe('scheduleSections (ADR-0026)', () => {
  it('주기 일정은 반복 일정, 루틴은 루틴 페이지, 한 번짜리는 마감일별, 내일~6일 뒤는 날짜별 (ADR-0030, ADR-0070)', () => {
    const cls = item('class', 'good', '2026-06-01');
    cls.habit.inSchedule = true;
    const water = item('water', 'good', '2026-06-01', undefined, '2026-06-10');
    const walk = item('walk', 'good', '2026-06-01');
    expect(routineIds([water, walk, cls], [], prefs)).toEqual([[null, ['walk', 'water']]]);
    const s = ids([
      cls,
      water,
      item('due', 'todo', '2026-06-10', '2026-06-10'),
      item('soon', 'todo', '2026-06-10', '2026-06-12'),
      item('far', 'todo', '2026-06-10', '2026-07-01'),
    ]);
    expect(s.today).toEqual(['class', 'due']);
    expect(s['2026-06-12']).toEqual(['soon']);
    expect(Object.keys(s)).toEqual(['overdue', 'today', '2026-06-11', '2026-06-12', '2026-06-13', '2026-06-14', '2026-06-15', '2026-06-16', 'later', 'done']);
    expect(s.later).toEqual(['far']);
  });
  it('기한 지남은 이번 주 마감만, 지난 주 것은 숨김', () => {
    const s = ids([item('thisWeek', 'todo', '2026-06-01', '2026-06-08'), item('lastWeek', 'todo', '2026-06-01', '2026-06-07')]);
    expect(s.overdue).toEqual(['thisWeek']);
  });
  it('완료는 이번 주에 끝낸 것만 (마감일이 멀어도)', () => {
    const s = ids([
      item('doneNow', 'todo', '2026-06-01', '2026-07-01', '2026-06-09'),
      item('doneOld', 'todo', '2026-06-01', '2026-06-20', '2026-06-05'),
    ]);
    expect(s.done).toEqual(['doneNow']);
  });
  it('T110 오늘 끝낸 것은 오늘까지 제자리, 어제 끝낸 것은 완료로 (ADR-0074)', () => {
    const s = ids([
      item('today', 'todo', '2026-06-10', '2026-06-10', '2026-06-10'),
      item('early', 'todo', '2026-06-10', '2026-06-12', '2026-06-10'),
      item('yesterday', 'todo', '2026-06-09', '2026-06-10', '2026-06-09'),
    ]);
    expect(s.today).toEqual(['today']);
    expect(s['2026-06-12']).toEqual(['early']);
    expect(s.done).toEqual(['yesterday']);
  });
});

describe('루틴 그룹·정렬·숨기기 (ADR-0037)', () => {
  const g = (id: string, order: number, collapsed = false): Group => ({ id, name: id, order, collapsed });
  // a: order 2, 완료 / b: order 0, 1/3 진행 / c: order 1, 기록 없음 / d: 어제 놓침은 오늘과 무관하므로 오늘 건너뜀으로
  function rows() {
    const a = item('a', 'good', '2026-06-01', undefined, '2026-06-10');
    const b = item('b', 'good', '2026-06-01', undefined, '2026-06-10');
    b.plans[0].goal = { value: 3, unit: 'count', interval: 'day' };
    const c = item('c', 'good', '2026-06-01');
    const d = item('d', 'good', '2026-06-01');
    d.marks = [{ habitId: 'd', date: ctx.today, mark: 'skipped' }];
    [a, b, c, d].forEach((x, i) => (x.habit.order = [2, 0, 1, 3][i]));
    return { a, b, c, d };
  }

  it('정렬 3종', () => {
    const { a, b, c, d } = rows();
    const list = [a, b, c, d];
    expect(routineIds(list, [], { ...prefs, sortMode: 'default' })).toEqual([[null, ['b', 'c', 'a', 'd']]]);
    expect(routineIds(list, [], { ...prefs, sortMode: 'doneLast' })).toEqual([[null, ['b', 'c', 'a', 'd']]]);
    // 진행률: c 0, d 0(건너뜀), b 1/3, a 1
    expect(routineIds(list, [], { ...prefs, sortMode: 'progress' })).toEqual([[null, ['c', 'd', 'b', 'a']]]);
  });

  it('숨기기: 완료·건너뜀', () => {
    const { a, b, c, d } = rows();
    expect(routineIds([a, b, c, d], [], { ...prefs, hideCompleted: true, hideSkipped: true })).toEqual([[null, ['b', 'c']]]);
  });

  it('숨기기: 실패 (어제 놓친 날을 보는 경우)', () => {
    const { c } = rows();
    const past = routineSections([c], [], [], ctx, '2026-06-09', { ...prefs, hideFailed: true });
    expect(past[0].rows).toEqual([]);
  });

  it('주 그룹별 섹션, 그룹 없음 먼저, 없는 그룹 id는 그룹 없음', () => {
    const { a, b, c, d } = rows();
    a.habit.mainGroupId = 'g2';
    b.habit.mainGroupId = 'g1';
    c.habit.mainGroupId = 'gone';
    expect(routineIds([a, b, c, d], [g('g2', 1), g('g1', 0), g('empty', 2)], prefs)).toEqual([
      [null, ['c', 'd']],
      ['g1', ['b']],
      ['g2', ['a']],
    ]);
  });

  it('접기: 수동, 완료 그룹 자동 접기, 남은 수는 숨기기 전 기준', () => {
    const { a, b } = rows();
    a.habit.mainGroupId = 'done';
    b.habit.mainGroupId = 'open';
    const groups = [g('done', 0), g('open', 1, true)];
    const secs = (p: ListPrefs) => routineSections([a, b], groups, [], ctx, ctx.today, p).map((x) => [x.group!.id, x.collapsed, x.left]);
    expect(secs(prefs)).toEqual([['done', false, 0], ['open', true, 1]]);
    expect(secs({ ...prefs, collapseDoneGroups: true, hideCompleted: true })).toEqual([['done', true, 0], ['open', true, 1]]);
  });
});

describe('일정 페이지 숨기기 (ADR-0045, T74)', () => {
  const flat = (secs: ReturnType<typeof scheduleSections>) => Object.fromEntries(secs.map(([k, xs]) => [k, xs.map((x) => x.hd.habit.id)]));
  it('완료 숨기기는 완료 행만 빼고, 섹션 순서는 그대로', () => {
    const list = [item('done', 'todo', '2026-06-09', '2026-06-10', '2026-06-10'), item('open', 'todo', '2026-06-10', '2026-06-10')];
    const secs = hideRows(scheduleSections(list, [], ctx, ctx.today), { hideCompleted: true, hideFailed: false, hideSkipped: false });
    expect(flat(secs)).toMatchObject({ overdue: [], today: ['open'], '2026-06-11': [], later: [], done: [] });
  });
  it('실패 숨기기: 기한 지난 할 일', () => {
    const secs = scheduleSections([item('late', 'todo', '2026-06-08', '2026-06-09')], [], ctx, ctx.today);
    expect(flat(secs).overdue).toEqual(['late']);
    expect(flat(hideRows(secs, { hideCompleted: false, hideFailed: true, hideSkipped: false })).overdue).toEqual([]);
  });
});

it('진행률 보기: 예전 격자 설정은 막대로, 나머지는 그대로 (ADR-0047, T78)', () => {
  expect((['grid', 'bar', 'line', 'none'] as const).map((rowChart) => rowChartOf({ rowChart }))).toEqual(['bar', 'bar', 'line', 'none']);
});
