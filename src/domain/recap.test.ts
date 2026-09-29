import { describe, expect, it } from 'vitest';
import { cleanRecap, weekKey, weekRecap } from './recap';
import type { DayMark, HabitData, RepeatRule } from './types';

// 2026-06-10 수요일, 주 시작 월요일 → 지난주 6/1(월)~6/7(일)
const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: '2026-06-10' };
const at = (d: string) => new Date(`${d}T12:00`).getTime();

function r(
  id: string,
  o: { done?: string[]; skip?: [string, string?][]; rule?: RepeatRule; start?: string; todo?: boolean; inSchedule?: boolean; archived?: boolean } = {},
): HabitData {
  return {
    habit: {
      id, name: id, icon: '', color: '', type: o.todo ? 'todo' : 'good', startsOn: o.start ?? '2026-05-01', secondaryGroupIds: [], streakEnabled: true,
      excludeFromDailyProgress: false, reminder: { enabled: true, mode: 'custom', times: ['07:00'] }, order: 0, archived: !!o.archived, createdAt: 0,
      ...(o.inSchedule ? { inSchedule: true } : {}),
    },
    plans: [{ id: 'p', habitId: id, effectiveFrom: o.start ?? '2026-05-01', rule: o.rule ?? { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: (o.done ?? []).map((d, i) => ({ id: `l${i}`, habitId: id, timestamp: at(d), value: 1 })),
    marks: (o.skip ?? []).map(([date, note]): DayMark => ({ habitId: id, date, mark: 'skipped', ...(note ? { note } : {}) })),
  };
}

describe('주간 리캡 계산 (ADR-0039)', () => {
  it('지난주 달성률·요일별 건너뜀·사유, 루틴만', () => {
    const a = r('a', { done: ['2026-06-01', '2026-06-02', '2026-06-04'], skip: [['2026-06-03', '야근'], ['2026-06-05']] });
    const w = r('w', { rule: { kind: 'weekdays', days: [1, 3] }, done: ['2026-06-01'] });
    const list = [a, w, r('todo', { todo: true }), r('new', { start: '2026-06-09' }), r('cls', { inSchedule: true }), r('old', { archived: true })];
    const recap = weekRecap(list, [], ctx);
    expect(weekKey(ctx)).toBe('2026-06-08');
    expect([recap.start, recap.end]).toEqual(['2026-06-01', '2026-06-07']);
    expect(recap.habits.map((h) => h.id)).toEqual(['a', 'w']);
    expect(recap.habits[0]).toMatchObject({ done: 3, total: 5, rate: 0.6, skipsByDow: [0, 0, 0, 1, 0, 1, 0], notes: ['야근'], time: '07:00' });
    expect(recap.habits[1]).toMatchObject({ done: 1, total: 2, rate: 0.5 });
  });

  it('휴가 주는 달성률 없음', () => {
    const recap = weekRecap([r('a')], [{ id: 'v', start: '2026-06-01', end: '2026-06-07', habitIds: 'all' }], ctx);
    expect(recap.habits[0]).toMatchObject({ done: 0, total: 0, rate: null });
  });
});

describe('리캡 AI 응답 검사 (ADR-0039)', () => {
  const n = r('n');
  n.plans[0].goal = { value: 10, unit: 'count', interval: 'day' };
  const recap = weekRecap([r('a'), n], [], ctx);

  it('요약이 없거나 객체가 아니면 null', () => {
    for (const raw of [null, 'text', [], { suggestions: [] }, { summary: ['', '  '] }]) expect(cleanRecap(raw, recap)).toBeNull();
  });

  it('요약 3줄까지, 잘못된 제안은 버림', () => {
    const out = cleanRecap(
      {
        summary: ['1', '2', '3', '4'],
        suggestions: [
          { h: 0, days: [1, 3, 5, 9, 'x', 1], reason: ' 수요일 건너뜀 2회 ' },
          { h: 5, days: [1], reason: '없는 번호' },
          { h: 0, days: [1], reason: '' },
          { h: 0, goal: 3, reason: '체크 목표는 못 바꿈' },
          { h: 1, goal: 5, time: '25:00', reason: '달성 20%' },
          { h: 1, goal: 10, reason: '같은 값' },
        ],
      },
      recap,
    );
    expect(out).toEqual({
      summary: ['1', '2', '3'],
      suggestions: [
        { habitId: 'a', change: { days: [1, 3, 5] }, reason: '수요일 건너뜀 2회' },
        { habitId: 'n', change: { goal: 5 }, reason: '달성 20%' },
      ],
    });
  });

  it('요약이 문자열 하나여도 받는다', () => {
    expect(cleanRecap({ summary: '좋았다' }, recap)).toEqual({ summary: ['좋았다'], suggestions: [] });
  });
});
