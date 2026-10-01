import { describe, expect, it } from 'vitest';
import { dayPart, dayRatio, doneOnDay, gridCells, hourCounts, rangeRate, recentDays, shortfalls, todoSummary } from './stats';
import type { HabitData, HabitType } from './types';

const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: '2026-06-10' };
const at = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00`).getTime();

function item(type: HabitType, startsOn: string, endsOn: string | undefined, logs: number[]): HabitData {
  return {
    habit: {
      id: 'x', name: 'x', icon: '', color: '', type, startsOn, endsOn, streakEnabled: true,
      excludeFromDailyProgress: false, reminder: { enabled: false, mode: 'auto', times: [] }, order: 0, archived: false, createdAt: 0,
    },
    plans: [{ id: 'p', habitId: 'x', effectiveFrom: startsOn, rule: { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: logs.map((ts, i) => ({ id: `l${i}`, habitId: 'x', timestamp: ts, value: 1 })),
    marks: [],
  };
}

describe('통계 카드 (ADR-0027)', () => {
  it('완료율: 6/8~6/9 매일 일정 중 1개 완료, 오늘 미완료는 제외', () => {
    const daily = item('good', '2026-06-01', undefined, [at('2026-06-08')]);
    expect(rangeRate([daily], [], ctx, '2026-06-08')).toEqual({ done: 1, total: 2 });
  });
  it('완료율: 할 일 — 기한 지남은 미완료, 마감 전 완료는 포함, 마감 전 미완료는 제외', () => {
    const list = [
      item('todo', '2026-06-01', '2026-06-09', []),
      item('todo', '2026-06-01', '2026-06-30', [at('2026-06-09')]),
      item('todo', '2026-06-01', '2026-06-30', []),
    ];
    expect(rangeRate(list, [], ctx, '2026-06-08')).toEqual({ done: 1, total: 2 });
  });
  it('날짜별 완료도: 할 일은 끝낸 날에', () => {
    const t = item('todo', '2026-06-01', '2026-06-30', [at('2026-06-09')]);
    expect(dayRatio([t], [], ctx, '2026-06-09')).toBe(1);
    expect(dayRatio([t], [], ctx, '2026-06-30')).toBeNull();
  });
  it('시간대: 기간 안 기록만 시각별, 나쁜 습관 제외', () => {
    const g = item('good', '2026-06-01', undefined, [at('2026-06-09', 7), at('2026-06-09', 23), at('2026-06-01', 7)]);
    const b = item('bad', '2026-06-01', undefined, [at('2026-06-09', 7)]);
    const h = hourCounts([g, b], '04:00', '2026-06-08', '2026-06-10');
    expect(h[7]).toBe(1);
    expect(h[23]).toBe(1);
    expect(h.reduce((a, x) => a + x, 0)).toBe(2);
  });
  it('그날 한 일: 논리 날짜 기준, 나쁜 습관 제외', () => {
    const g = item('good', '2026-06-01', undefined, [at('2026-06-09', 2), at('2026-06-09', 9)]);
    const b = item('bad', '2026-06-01', undefined, [at('2026-06-09', 9)]);
    expect(doneOnDay([g, b], '04:00', '2026-06-09').map((x) => x.sum)).toEqual([1]);
    expect(doneOnDay([g, b], '04:00', '2026-06-08').map((x) => x.sum)).toEqual([1]);
  });
  it('할 일 통계: 완료·놓침·남음, 주기 일정 회차 포함 (ADR-0035)', () => {
    const doneT = item('todo', '2026-06-01', '2026-06-30', [at('2026-06-09')]);
    const missT = item('todo', '2026-06-01', '2026-06-08', []);
    const openT = item('todo', '2026-06-01', '2026-06-12', []);
    const oldMiss = item('todo', '2026-05-01', '2026-05-02', []);
    const cls = item('good', '2026-06-08', undefined, [at('2026-06-08')]); // 6/8 완료, 6/9 놓침, 오늘 6/10 남음
    cls.habit.inSchedule = true;
    const r = todoSummary([doneT, missT, openT, oldMiss, cls], [], ctx, '2026-06-08');
    expect(r.done.map((x) => [x.hd === cls ? 'cls' : 'todo', x.doneOn])).toEqual([['todo', '2026-06-09'], ['cls', '2026-06-08']]);
    expect(r.missed.map((x) => x.end)).toEqual(['2026-06-09', '2026-06-08']);
    expect(r.upcoming.map((x) => x.end)).toEqual(['2026-06-10', '2026-06-12']);
  });
  it.each([[4, 'night'], [5, 'morning'], [12, 'afternoon'], [17, 'evening'], [21, 'night']] as const)('%i시 → %s', (h, p) =>
    expect(dayPart(h)).toBe(p));
});

describe('격자 (ADR-0037)', () => {
  it('열 = 주(월요일 시작), 마지막 열이 이번 주, 시작 전·미래는 빈 칸', () => {
    const cols = gridCells(item('good', '2026-06-02', undefined, [at('2026-06-03')]), [], ctx, 2);
    expect(cols.map((w) => w[0].date)).toEqual(['2026-06-01', '2026-06-08']);
    expect(cols[0].slice(0, 3).map((c) => c.status)).toEqual([null, 'missed', 'completed']);
    expect(cols[0][2].frac).toBe(1);
    expect(cols[1][2]).toEqual({ date: '2026-06-10', status: 'pending', frac: 0 });
    expect(cols[1][3].status).toBeNull();
  });
});

describe('행 안 진행률 차트 (ADR-0045, T75)', () => {
  it('선택한 날까지 최근 n일, 시작 전·미래는 null', () => {
    const days = recentDays(item('good', '2026-06-08', undefined, [at('2026-06-09')]), [], ctx, '2026-06-11', 5);
    expect(days.map((d) => [d.date.slice(8), d.status, d.frac])).toEqual([
      ['07', null, 0], ['08', 'missed', 0], ['09', 'completed', 1], ['10', 'pending', 0], ['11', null, 0],
    ]);
  });
});

describe('완료·미완료 분석 표 (ADR-0060)', () => {
  const named = (id: string, hd: HabitData): HabitData => ({ ...hd, habit: { ...hd.habit, id, name: id } });
  it('T91 항목별 완료·미완료와 놓친 요일, 미완료 많은 순. 한 번짜리 할 일은 한 줄', () => {
    // 6/1(월)~6/9(화), 오늘 6/10(수)은 진행 중이라 제외
    const a = named('a', item('good', '2026-06-01', undefined, [at('2026-06-01'), at('2026-06-02'), at('2026-06-04'), at('2026-06-05'), at('2026-06-08')]));
    const b = named('b', item('good', '2026-06-08', undefined, [at('2026-06-08'), at('2026-06-09')]));
    const list = [
      b,
      a, // 놓침: 6/3(수), 6/6(토), 6/7(일), 6/9(화)
      named('t1', item('todo', '2026-06-01', '2026-06-05', [at('2026-06-04')])),
      named('t2', item('todo', '2026-06-01', '2026-06-08', [])),
      named('t3', item('todo', '2026-06-01', '2026-06-30', [])), // 아직 진행 중
      named('old', item('todo', '2026-05-01', '2026-05-20', [])), // 범위 밖
    ];
    expect(shortfalls(list, [], ctx, '2026-06-01')).toEqual([
      { id: 'a', name: 'a', icon: '', done: 5, missed: 4, weakDows: [0, 2] },
      { id: null, name: '', icon: '📝', done: 1, missed: 1, weakDows: [] },
      { id: 'b', name: 'b', icon: '', done: 2, missed: 0, weakDows: [] },
    ]);
    expect(shortfalls([named('t3', item('todo', '2026-06-01', '2026-06-30', []))], [], ctx, '2026-06-01')).toEqual([]);
  });
});
