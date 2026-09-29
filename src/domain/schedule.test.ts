import { describe, expect, it } from 'vitest';
import { routineRows, scheduleSections } from './schedule';
import type { HabitData, HabitType } from './types';

// 2026-06-10 수요일, 주 시작 월요일 → 이번 주 6/8~
const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: '2026-06-10' };
const at = (d: string) => new Date(`${d}T12:00`).getTime();

function item(id: string, type: HabitType, startsOn: string, endsOn?: string, doneOn?: string): HabitData {
  return {
    habit: {
      id, name: id, icon: '', color: '', type, startsOn, endsOn, secondaryGroupIds: [], streakEnabled: false,
      excludeFromDailyProgress: false, reminder: { enabled: false, mode: 'auto', times: [] }, order: 0, archived: false, createdAt: 0,
    },
    plans: [{ id: 'p', habitId: id, effectiveFrom: startsOn, rule: { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: doneOn ? [{ id: 'l', habitId: id, timestamp: at(doneOn), value: 1 }] : [],
    marks: [],
  };
}

const ids = (list: HabitData[]) =>
  Object.fromEntries(scheduleSections(list, [], ctx, ctx.today).map(([k, xs]) => [k, xs.map((x) => x.hd.habit.id)]));

describe('scheduleSections (ADR-0026)', () => {
  it('주기 일정은 반복 일정, 루틴은 루틴 페이지, 한 번짜리는 마감일별 (ADR-0030)', () => {
    const cls = item('class', 'good', '2026-06-01');
    cls.habit.inSchedule = true;
    const water = item('water', 'good', '2026-06-01', undefined, '2026-06-10');
    const walk = item('walk', 'good', '2026-06-01');
    expect(routineRows([water, walk, cls], [], ctx, ctx.today).map((x) => x.hd.habit.id)).toEqual(['walk', 'water']);
    const s = ids([
      cls,
      water,
      item('due', 'todo', '2026-06-10', '2026-06-10'),
      item('soon', 'todo', '2026-06-10', '2026-06-12'),
      item('far', 'todo', '2026-06-10', '2026-07-01'),
    ]);
    expect(s.today).toEqual(['class', 'due']);
    expect(s.week).toEqual(['soon']);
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
});
