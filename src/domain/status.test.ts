import { describe, expect, it } from 'vitest';
import { logicalDate } from './date';
import { bestDayStreak, bestStreak, dailyProgress, dayStreak, todoDoneDays, todoRate, isDue, periodAt, periods, progressOf, streak, successRate } from './status';
import type { Ctx, DayMark, Goal, HabitData, HabitType, RepeatPlan, RepeatRule, Vacation } from './types';

const ts = (m: number, d: number, h = 12, min = 0) => new Date(2026, m - 1, d, h, min).getTime();
const day = (d: number) => `2026-06-${String(d).padStart(2, '0')}`;
const ctx = (today: string, weekStartsOn = 0): Ctx => ({ dayStartsAt: '04:00', weekStartsOn, today });

let seq = 0;
function habit(
  opts: {
    type?: HabitType;
    rule?: RepeatRule;
    goal?: Partial<Goal>;
    done?: number[]; // 6월 날짜별 1건
    logs?: [number, number][]; // [timestamp, value]
    marks?: DayMark[];
    plans?: RepeatPlan[];
    exclude?: boolean;
    id?: string;
  } = {},
): HabitData {
  const id = opts.id ?? `h${seq++}`;
  const plan: RepeatPlan = {
    id: 'p',
    habitId: id,
    effectiveFrom: day(1),
    rule: opts.rule ?? { kind: 'daily' },
    goal: { value: 1, unit: 'check', interval: 'day', ...opts.goal },
  };
  const logs = [
    ...(opts.done ?? []).map((d) => [ts(6, d), 1] as [number, number]),
    ...(opts.logs ?? []),
  ].map(([timestamp, value], i) => ({ id: `l${i}`, habitId: id, timestamp, value }));
  return {
    habit: {
      id,
      name: id,
      icon: '',
      color: '',
      type: opts.type ?? 'good',
      startsOn: day(1),
      secondaryGroupIds: [],
      streakEnabled: true,
      excludeFromDailyProgress: opts.exclude ?? false,
      reminder: { enabled: false, mode: 'auto', times: [] },
      order: 0,
      archived: false,
      createdAt: 0,
    },
    plans: opts.plans ?? [plan],
    logs,
    marks: opts.marks ?? [],
  };
}

describe('SPEC 8장 Phase 1', () => {
  it('T01 04:00 설정, 6/2 02:00 기록 → 6/1', () => {
    expect(logicalDate(ts(6, 2, 2), '04:00')).toBe(day(1));
  });
  it('T02 6/2 04:00 기록 → 6/2', () => {
    expect(logicalDate(ts(6, 2, 4), '04:00')).toBe(day(2));
  });
  it('T03 00:00으로 변경 → 6/2, timestamp 불변', () => {
    const t = ts(6, 2, 2);
    expect(logicalDate(t, '00:00')).toBe(day(2));
    expect(t).toBe(ts(6, 2, 2));
  });
  it('T04 6/1~6/5 완료 → 스트릭 5', () => {
    expect(streak(periods(habit({ done: [1, 2, 3, 4, 5] }), [], ctx(day(5))))).toBe(5);
  });
  it('T05 6/6 건너뜀 → 6/7 스트릭 6, 성공률 6/6', () => {
    const h = habit({ done: [1, 2, 3, 4, 5, 7], marks: [{ habitId: 'x', date: day(6), mark: 'skipped' }] });
    const ps = periods(h, [], ctx(day(7)));
    expect(streak(ps)).toBe(6);
    expect(successRate(ps)).toBe(1);
    expect(ps.filter((p) => p.status === 'completed').length).toBe(6);
  });
  it('T06 6/6 기록 없음 → 6/7 스트릭 0, 성공률 5/6', () => {
    const ps = periods(habit({ done: [1, 2, 3, 4, 5] }), [], ctx(day(7)));
    expect(streak(ps)).toBe(0);
    expect(successRate(ps)).toBeCloseTo(5 / 6);
    expect(bestStreak(ps)).toBe(5);
  });
  it('T07 오늘 진행 중, 어제까지 3일 → 스트릭 3', () => {
    const h = habit({ done: [1, 2, 3] });
    h.habit.startsOn = day(1);
    expect(streak(periods(h, [], ctx(day(4))))).toBe(3);
  });
  it('T08 월·수·금 습관, 화요일 → 목록에 없음', () => {
    const h = habit({ rule: { kind: 'weekdays', days: [1, 3, 5] } });
    expect(isDue(h, '2026-06-02')).toBe(false); // 화
    expect(isDue(h, '2026-06-03')).toBe(true); // 수
  });
  it('T09 count 목표 3, 탭 2회 → pending 67%', () => {
    const h = habit({ goal: { value: 3, unit: 'count' }, logs: [[ts(6, 3), 1], [ts(6, 3, 13), 1]] });
    const p = periodAt(h, [], ctx(day(3)), day(3))!;
    expect(p.status).toBe('pending');
    expect(Math.round(progressOf(p) * 100)).toBe(67);
  });
  it('T10 예정 4개 중 2 완료, 1 건너뜀 → 2/3', () => {
    const list = [
      habit({ done: [3] }),
      habit({ done: [3] }),
      habit({ id: 's', marks: [{ habitId: 's', date: day(3), mark: 'skipped' }] }),
      habit(),
    ];
    expect(dailyProgress(list, [], ctx(day(3)), day(3))).toEqual({ done: 2, total: 3 });
  });
});

describe('SPEC 8장 Phase 2', () => {
  it('T12 나쁜 습관 3/일, 기록 2, 하루 종료 → completed', () => {
    const h = habit({ type: 'bad', goal: { value: 3, unit: 'count' }, logs: [[ts(6, 3), 2]] });
    expect(periodAt(h, [], ctx(day(3)), day(3))!.status).toBe('pending');
    expect(periodAt(h, [], ctx(day(4)), day(3))!.status).toBe('completed');
  });
  it('T13 나쁜 습관 3/일, 기록 3 → 즉시 missed', () => {
    const h = habit({ type: 'bad', goal: { value: 3, unit: 'count' }, logs: [[ts(6, 3), 3]] });
    expect(periodAt(h, [], ctx(day(3)), day(3))!.status).toBe('missed');
  });
  it('T14 전체 휴가 6/10~6/12, 스트릭 5 → 6/13 완료 후 6', () => {
    const h = habit({ done: [5, 6, 7, 8, 9, 13] });
    h.habit.startsOn = day(5);
    const vac: Vacation[] = [{ id: 'v', start: day(10), end: day(12), habitIds: 'all' }];
    expect(streak(periods(h, vac, ctx(day(12))))).toBe(5);
    expect(streak(periods(h, vac, ctx(day(13))))).toBe(6);
  });
  it('T15 주 시작 월요일, 주간 목표 3회 → 월요일 04:00에 0으로 초기화', () => {
    // 2026-06-08 월요일. 03:59 기록은 전 주, 04:00 기록은 새 주
    const h = habit({
      goal: { value: 3, unit: 'count', interval: 'week' },
      logs: [[ts(6, 7), 2], [ts(6, 8, 3, 59), 1], [ts(6, 8, 4, 0), 1]],
    });
    const c = ctx(day(8), 1);
    expect(periodAt(h, [], c, day(7))!.sum).toBe(3);
    expect(periodAt(h, [], c, day(7))!.status).toBe('completed');
    const now = periodAt(h, [], c, day(8))!;
    expect(now.start).toBe(day(8));
    expect(now.sum).toBe(1);
  });
  it('T16 6/11부터 월·수·금으로 변경 → 6/1~6/10 판정 불변', () => {
    const base = habit({ done: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });
    const before = periods(base, [], ctx(day(15))).filter((p) => p.start <= day(10));
    const changed: HabitData = {
      ...base,
      plans: [
        ...base.plans,
        { ...base.plans[0], id: 'p2', effectiveFrom: day(11), rule: { kind: 'weekdays', days: [1, 3, 5] } },
      ],
    };
    const after = periods(changed, [], ctx(day(15)));
    expect(after.filter((p) => p.start <= day(10))).toEqual(before);
    expect(after.filter((p) => p.start > day(10)).map((p) => p.start)).toEqual([day(12), day(15)]); // 금, 월
  });
  it('T17 excludeFromDailyProgress 습관 완료 → 진행률 불변', () => {
    const a = habit({ done: [3] });
    const b = habit();
    const base = dailyProgress([a, b], [], ctx(day(3)), day(3));
    expect(dailyProgress([a, b, habit({ done: [3], exclude: true })], [], ctx(day(3)), day(3))).toEqual(base);
  });
});

describe('SPEC 8장 Phase 8 (ADR-0015)', () => {
  const todo = (start: number, end: number, done: number[] = []) => {
    const hd = habit({ type: 'todo', done });
    hd.habit.startsOn = day(start);
    hd.habit.endsOn = day(end);
    return hd;
  };

  it('T33 기간 할 일 6/3~6/7은 기간 전체가 한 기간, 매일 예정', () => {
    const hd = todo(3, 7);
    const p = periodAt(hd, [], ctx(day(4)), day(4))!;
    expect([p.start, p.end, p.status]).toEqual([day(3), day(7), 'pending']);
    expect(isDue(hd, day(2))).toBe(false);
    expect(isDue(hd, day(7))).toBe(true);
    expect(periods(hd, [], ctx(day(10)))).toHaveLength(1);
  });

  it('T34 시작 전에 완료해도, 기간 중 다른 날 완료해도 completed', () => {
    expect(periodAt(todo(3, 7, [1]), [], ctx(day(5)), day(5))!.status).toBe('completed');
    expect(periodAt(todo(3, 7, [4]), [], ctx(day(6)), day(6))!.status).toBe('completed');
  });

  it('T35 마감일이 지나도록 기록 없음 → missed, 늦게 완료 → completed', () => {
    expect(periods(todo(3, 7), [], ctx(day(8)))[0].status).toBe('missed');
    expect(periods(todo(3, 7, [9]), [], ctx(day(9)))[0].status).toBe('completed');
  });
});

describe('일정 연속 달성 (ADR-0018)', () => {
  const days = (...ds: number[]) => new Set(ds.map(day));
  it('오늘 포함 연속 일수', () => expect(dayStreak(days(8, 9, 10), day(10))).toBe(3));
  it('오늘 아직 안 했으면 어제까지 유지', () => expect(dayStreak(days(8, 9), day(10))).toBe(2));
  it('어제 빠지면 0', () => expect(dayStreak(days(7, 8), day(10))).toBe(0));
  it('중간에 빠진 날에서 끊김', () => expect(dayStreak(days(6, 8, 9, 10), day(10))).toBe(3));
  it('할 일 기록만, 논리 날짜로 센다', () => {
    const t = habit({ type: 'todo', logs: [[ts(6, 3, 2), 1], [ts(6, 5, 12), 0]] });
    const g = habit({ done: [4] });
    expect([...todoDoneDays([t, g], '04:00')]).toEqual([day(2)]);
  });
  it('루틴으로 바꾼 할 일은 루틴 시작 전 기록만 (ADR-0022)', () => {
    const r = habit({ done: [3, 5] });
    r.habit.startsOn = day(4);
    r.habit.fromTodo = { on: day(3), startsOn: day(1) };
    expect([...todoDoneDays([r], '04:00')]).toEqual([day(3)]);
  });
});

describe('일정 통계 (ADR-0019)', () => {
  const todo = (start: number, end: number, done: number[] = []) => {
    const hd = habit({ type: 'todo', done });
    hd.habit.startsOn = day(start);
    hd.habit.endsOn = day(end);
    return hd;
  };
  it('최장 연속', () => expect(bestDayStreak(new Set([1, 2, 3, 5, 6].map(day)))).toBe(3));
  it('빈 집합 최장 0', () => expect(bestDayStreak(new Set())).toBe(0));
  it('마감일이 범위 안인 할 일 5개 중 4개 완료 → 4/5', () => {
    const list = [todo(8, 8, [8]), todo(9, 9, [9]), todo(7, 10, [8]), todo(11, 11, [10]), todo(12, 12), todo(20, 20, [9])];
    expect(todoRate(list, [], ctx(day(12)), day(8), day(14))).toEqual({ done: 4, total: 5 });
  });
  it('계획 0개 → total 0', () => expect(todoRate([habit()], [], ctx(day(12)), day(8), day(14))).toEqual({ done: 0, total: 0 }));
});
