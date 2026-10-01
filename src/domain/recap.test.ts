import { describe, expect, it } from 'vitest';
import { cleanRecap, weekKey, weekRecap } from './recap';
import type { DayMark, HabitData, RepeatRule } from './types';

// 2026-06-10 수요일, 주 시작 월요일 → 회고 범위 = 지난주 월요일 6/1 ~ 오늘 6/10 (ADR-0059)
const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: '2026-06-10' };
const at = (d: string) => new Date(`${d}T12:00`).getTime();

function r(
  id: string,
  o: { done?: string[]; skip?: [string, string?][]; rule?: RepeatRule; start?: string; end?: string; todo?: boolean; inSchedule?: boolean; archived?: boolean } = {},
): HabitData {
  return {
    habit: {
      id, name: id, icon: '', color: '', type: o.todo ? 'todo' : 'good', startsOn: o.start ?? '2026-05-01', streakEnabled: true,
      excludeFromDailyProgress: false, reminder: { enabled: true, mode: 'custom', times: ['07:00'] }, order: 0, archived: !!o.archived, createdAt: 0,
      ...(o.inSchedule ? { inSchedule: true } : {}),
      ...(o.end ? { endsOn: o.end } : {}),
    },
    plans: [{ id: 'p', habitId: id, effectiveFrom: o.start ?? '2026-05-01', rule: o.rule ?? { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: (o.done ?? []).map((d, i) => ({ id: `l${i}`, habitId: id, timestamp: at(d), value: 1 })),
    marks: (o.skip ?? []).map(([date, note]): DayMark => ({ habitId: id, date, mark: 'skipped', ...(note ? { note } : {}) })),
  };
}

describe('회고 계산 (ADR-0039, ADR-0059)', () => {
  it('T67 지난주~오늘 달성률·요일별 건너뜀·사유, 루틴만', () => {
    const a = r('a', { done: ['2026-06-01', '2026-06-02', '2026-06-04'], skip: [['2026-06-03', '야근'], ['2026-06-05']] });
    const w = r('w', { rule: { kind: 'weekdays', days: [1, 3] }, done: ['2026-06-01'] });
    const list = [a, w, r('todo', { todo: true }), r('new', { start: '2026-06-09' }), r('cls', { inSchedule: true }), r('old', { archived: true })];
    const recap = weekRecap(list, [], ctx);
    expect(weekKey(ctx)).toBe('2026-06-08');
    expect([recap.start, recap.end]).toEqual(['2026-06-01', '2026-06-10']);
    expect(recap.habits.map((h) => h.id)).toEqual(['a', 'w', 'new']);
    // a: 완료 6/1·2·4, 놓침 6/6·7·8·9, 건너뜀 6/3·5, 오늘 6/10은 진행 중이라 제외
    expect(recap.habits[0]).toMatchObject({ done: 3, total: 7, skipsByDow: [0, 0, 0, 1, 0, 1, 0], notes: ['야근'], time: '07:00' });
    expect(recap.habits[1]).toMatchObject({ done: 1, total: 3 }); // 월·수: 6/1 완료, 6/3·6/8 놓침
    expect(recap.habits[2]).toMatchObject({ done: 0, total: 1, rate: 0 }); // 6/9 시작
  });

  it('T89 일정: 기간 안에 끝낸 수·놓친 수·남은 수, 놓친 한 번짜리 할 일 목록', () => {
    const list = [
      r('done', { todo: true, start: '2026-06-02', end: '2026-06-05', done: ['2026-06-04'] }),
      r('late', { todo: true, start: '2026-06-02', end: '2026-06-08' }),
      r('old', { todo: true, start: '2026-05-01', end: '2026-05-20' }), // 범위 밖
      r('next', { todo: true, start: '2026-06-09', end: '2026-06-12' }),
      r('cls', { inSchedule: true, rule: { kind: 'weekdays', days: [2] }, done: ['2026-06-02'] }), // 화: 6/2 완료, 6/9 놓침
    ];
    const recap = weekRecap(list, [], ctx);
    expect(recap.todos).toEqual({ done: 2, missed: 2, upcoming: 2 });
    expect(recap.overdue).toEqual([{ id: 'late', name: 'late', end: '2026-06-08' }]);
    expect(recap.habits).toEqual([]);
  });

  it('휴가 기간은 달성률 없음', () => {
    const recap = weekRecap([r('a')], [{ id: 'v', start: '2026-06-01', end: '2026-06-10', habitIds: 'all' }], ctx);
    expect(recap.habits[0]).toMatchObject({ done: 0, total: 0, rate: null });
  });
});

describe('회고 AI 응답 검사 (ADR-0039, ADR-0059)', () => {
  const n = r('n');
  n.plans[0].goal = { value: 10, unit: 'count', interval: 'day' };
  const recap = weekRecap([r('a'), n, r('late', { todo: true, start: '2026-06-02', end: '2026-06-08' })], [], ctx);

  it('요약이 없거나 객체가 아니면 null', () => {
    for (const raw of [null, 'text', [], { suggestions: [] }, { summary: ['', '  '] }]) expect(cleanRecap(raw, recap)).toBeNull();
  });

  it('T68 요약 3줄까지, 잘못된 제안은 버림', () => {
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
      directions: [],
      suggestions: [
        { habitId: 'a', change: { days: [1, 3, 5] }, reason: '수요일 건너뜀 2회' },
        { habitId: 'n', change: { goal: 5 }, reason: '달성 20%' },
      ],
    });
  });

  it('요약이 문자열 하나여도 받는다', () => {
    expect(cleanRecap({ summary: '좋았다' }, recap)).toEqual({ summary: ['좋았다'], directions: [], suggestions: [] });
  });

  it('T90 활동 방향 3줄까지, 할 일 미루기 제안은 놓친 할 일 번호와 1~7일만', () => {
    const out = cleanRecap(
      {
        summary: ['분석'],
        directions: ['a', ' b ', '', 'c', 'd'],
        suggestions: [
          { t: 0, in: 2, reason: '마감을 넘김' },
          { t: 0, in: 0, reason: '0일은 안 됨' },
          { t: 0, in: 8, reason: '8일은 안 됨' },
          { t: 3, in: 1, reason: '없는 번호' },
          { t: 0, in: 1, reason: '' },
        ],
      },
      recap,
    );
    expect(out).toEqual({
      summary: ['분석'],
      directions: ['a', 'b', 'c'],
      suggestions: [{ habitId: 'late', change: { due: '2026-06-12' }, reason: '마감을 넘김' }],
    });
  });
});
