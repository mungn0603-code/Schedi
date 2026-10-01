import { describe, expect, it } from 'vitest';
import { autoTime, computeReminders, dueFireTime, fireTime } from './reminders';
import type { Group, HabitData, Habit } from './types';

const day = (d: number) => `2026-06-${String(d).padStart(2, '0')}`;
const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: day(3) };
const now = new Date(2026, 5, 3, 8, 0).getTime(); // 6/3 08:00

function habit(o: Partial<Habit> = {}, logs: [number, number][] = []): HabitData {
  const id = o.id ?? 'h';
  return {
    habit: {
      id, name: '물', icon: '💧', color: '', type: 'good', startsOn: day(1), secondaryGroupIds: [], streakEnabled: true,
      excludeFromDailyProgress: false, reminder: { enabled: true, mode: 'custom', times: ['09:00'] }, order: 0, archived: false, createdAt: 0, ...o,
    },
    plans: [{ id: 'p', habitId: id, effectiveFrom: day(1), rule: { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: logs.map(([timestamp, value], i) => ({ id: `l${i}`, habitId: id, timestamp, value })),
    marks: [],
  };
}
const run = (list: HabitData[], groups: Group[] = []) => computeReminders(list, groups, [], ctx, now, 'b');

describe('알림 일정 (SPEC 4.11)', () => {
  it('T25 오늘 이미 완료한 습관은 오늘 알림 생략, 내일부터 발송', () => {
    const r = run([habit({}, [[new Date(2026, 5, 3, 7).getTime(), 1]])]);
    expect(r[0].fire_at).toBe(new Date(2026, 5, 4, 9).toISOString());
    expect(r).toHaveLength(14); // 6/4 ~ 6/17
    expect(run([habit()])[0].fire_at).toBe(new Date(2026, 5, 3, 9).toISOString());
  });
  it('T26 하루 시작 04:00일 때 01:00 알림은 다음 달력 날짜', () => {
    expect(fireTime(day(3), '01:00', '04:00')).toBe(new Date(2026, 5, 4, 1).getTime());
    expect(fireTime(day(3), '04:00', '04:00')).toBe(new Date(2026, 5, 3, 4).getTime());
  });
  it('T27 알림을 끈 그룹의 습관·나쁜 습관·꺼진 습관은 제외', () => {
    const g = { id: 'g', name: 'g', order: 0, collapsed: false, notificationsEnabled: false };
    expect(run([habit({ secondaryGroupIds: ['g'] })], [g])).toEqual([]);
    expect(run([habit({ type: 'bad' })])).toEqual([]);
    expect(run([habit({ reminder: { enabled: false, mode: 'custom', times: ['09:00'] } })])).toEqual([]);
  });
  it('T28 auto 모드는 가장 최근 기록 시각', () => {
    const h = habit({ reminder: { enabled: true, mode: 'auto', times: [] } }, [
      [new Date(2026, 5, 1, 21, 30).getTime(), 1],
      [new Date(2026, 5, 2, 20, 15).getTime(), 1],
    ]);
    expect(autoTime(h)).toBe('20:15');
    expect(run([h])[0].fire_at).toBe(new Date(2026, 5, 3, 20, 15).toISOString());
    expect(run([habit({ reminder: { enabled: true, mode: 'auto', times: [] } })])).toEqual([]); // 기록 없음
  });
});

describe('할 일 시각 알림 (ADR-0052)', () => {
  const off = { enabled: false, mode: 'auto' as const, times: [] };
  const todo = (o: Partial<Habit> = {}, logs: [number, number][] = []) =>
    habit({ type: 'todo', startsOn: day(3), endsOn: day(5), reminder: off, ...o }, logs);
  const due = (list: HabitData[]) => computeReminders(list, [], [], ctx, now, 'b', (h) => (h.meeting ? 'm' : 'd'));

  it('T80 미팅 1시간 전, 마감 2시간 전, 시각 없으면 자정 마감 2시간 전', () => {
    expect(dueFireTime(todo({ dueTime: '18:00', meeting: true }).habit, '04:00')).toBe(new Date(2026, 5, 5, 17).getTime());
    expect(dueFireTime(todo({ dueTime: '18:00' }).habit, '04:00')).toBe(new Date(2026, 5, 5, 16).getTime());
    expect(dueFireTime(todo().habit, '04:00')).toBe(new Date(2026, 5, 5, 22).getTime());
    expect(dueFireTime(todo({ dueTime: '01:00' }).habit, '04:00')).toBe(new Date(2026, 5, 5, 23).getTime()); // 하루 시작 전 = 다음 달력 날짜 01:00
    expect(dueFireTime(habit().habit, '04:00')).toBeNull(); // 루틴은 없음
    const r = due([todo({ dueTime: '18:00', meeting: true })]);
    expect(r).toEqual([{ habit_id: 'h', fire_at: new Date(2026, 5, 5, 17).toISOString(), title: '💧 물', body: 'm' }]);
  });
  it('T80 완료했거나 지났거나 14일 밖이면 생략, 리마인더와 따로', () => {
    expect(due([todo({}, [[new Date(2026, 5, 4, 9).getTime(), 1]])])).toEqual([]);
    expect(due([todo({ startsOn: day(1), endsOn: day(3), dueTime: '09:00' })])).toEqual([]); // 07:00 알림은 이미 지남
    expect(due([todo({ endsOn: day(18) })])).toEqual([]);
    expect(due([todo({ reminder: { enabled: true, mode: 'custom', times: ['09:00'] } })]).map((x) => x.body)).toEqual(['b', 'b', 'b', 'd']);
  });
});
