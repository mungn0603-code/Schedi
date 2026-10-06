import { describe, expect, it } from 'vitest';
import { addCards, isFakeCall, recapView, resolveCall, responseOf, scheduleView, snapshot, toCard, type AgentData } from './agent';
import type { DayMark, HabitData, RepeatRule } from './types';

// 2026-06-10 수요일, 주 시작 월요일
const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: '2026-06-10' };
const at = (d: string) => new Date(`${d}T12:00`).getTime();

function r(
  id: string,
  o: { done?: string[]; skip?: [string, string?][]; rule?: RepeatRule; start?: string; end?: string; todo?: boolean; inSchedule?: boolean; archived?: boolean; memo?: string; bad?: boolean } = {},
): HabitData {
  return {
    habit: {
      id, name: id, icon: '', color: '', type: o.todo ? 'todo' : o.bad ? 'bad' : 'good', startsOn: o.start ?? '2026-05-01', streakEnabled: true,
      excludeFromDailyProgress: false, reminder: { enabled: true, mode: 'custom', times: ['07:00'] }, order: 0, archived: !!o.archived, createdAt: 0,
      ...(o.inSchedule ? { inSchedule: true } : {}),
      ...(o.end ? { endsOn: o.end } : {}),
      ...(o.memo ? { memo: o.memo } : {}),
    },
    plans: [{ id: 'p', habitId: id, effectiveFrom: o.start ?? '2026-05-01', rule: o.rule ?? { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: (o.done ?? []).map((d, i) => ({ id: `l${i}`, habitId: id, timestamp: at(d), value: 1 })),
    marks: (o.skip ?? []).map(([date, note]): DayMark => ({ habitId: id, date, mark: 'skipped', ...(note ? { note } : {}) })),
  };
}
const dataOf = (list: HabitData[]): AgentData => ({ list, vacations: [], ctx, byId: new Map(list.map((x) => [x.habit.id, x])) });

describe('대화형 에이전트 (ADR-0062)', () => {
  it('T92 일정 조회: 기간 안 마감·주기 일정 회차·오늘 이전 시작이면 못 끝낸 지난 일, 보관·루틴·범위 밖 제외, 메모는 안 보냄', () => {
    const d = dataOf([
      r('today', { todo: true, start: '2026-06-01', end: '2026-06-10', memo: '비밀 메모' }),
      r('late', { todo: true, start: '2026-06-01', end: '2026-06-08' }),
      r('fri', { todo: true, start: '2026-06-01', end: '2026-06-12', done: ['2026-06-09'] }),
      r('far', { todo: true, start: '2026-06-01', end: '2026-06-30' }),
      r('cls', { inSchedule: true, rule: { kind: 'weekdays', days: [3, 5] } }),
      r('run'),
      r('old', { todo: true, start: '2026-06-01', end: '2026-06-10', archived: true }),
    ]);
    const v = scheduleView(d, '2026-06-10', '2026-06-12');
    expect(v.items.map((x) => `${x.id} ${x.date} ${x.status}`)).toEqual([
      'late 2026-06-08 missed',
      'today 2026-06-10 pending', // 같은 날은 시각 없는 것 먼저
      'cls 2026-06-10 pending',
      'fri 2026-06-12 completed',
      'cls 2026-06-12 pending',
    ]);
    expect(JSON.stringify(v)).not.toContain('비밀 메모');
    // 내일부터 물으면 지난 일은 빠진다. 31일 넘게 물으면 31일로 자른다
    expect(scheduleView(d, '2026-06-11', '2026-06-11').items).toEqual([]);
    expect(scheduleView(d, '2026-06-10', '2026-12-31').end).toBe('2026-07-10');
  });

  it('T93 회고 조회는 건너뛴 사유를 보내지 않는다', () => {
    const v = recapView(dataOf([r('a', { skip: [['2026-06-03', '야근']] })]));
    expect(v.habits[0].done).toBe(0);
    expect(JSON.stringify(v)).not.toContain('야근');
  });

  it('T94 바꾸기 값 검사: 없는 id·나쁜 습관·지난 날짜·형식 오류는 오류, 맞으면 확인 카드', () => {
    const d = dataOf([r('t', { todo: true, start: '2026-06-01', end: '2026-06-10', memo: '· 자료 찾기' }), r('run'), r('smoke', { bad: true })]);
    expect(toCard('complete', { ids: ['t', 'x', 'smoke', 't'] }, d, '')).toEqual({ kind: 'complete', items: [{ id: 't', name: 't' }] });
    expect(toCard('complete', { ids: ['x'] }, d, '')).toHaveProperty('error');
    expect(toCard('postpone', { id: 't', date: '2026-06-12' }, d, '')).toEqual({ kind: 'postpone', id: 't', name: 't', date: '2026-06-12' });
    expect(toCard('postpone', { id: 't', date: '2026-06-09' }, d, '')).toHaveProperty('error');
    expect(toCard('postpone', { id: 't', date: '2026-02-30' }, d, '')).toHaveProperty('error');
    expect(toCard('postpone', { id: 'run', date: '2026-06-12' }, d, '')).toHaveProperty('error');
    expect(toCard('break_down', { id: 't', steps: ['자료 찾기', '1. 목차 잡기'] }, d, '')).toEqual({ kind: 'steps', id: 't', name: 't', steps: ['목차 잡기'] });
    expect(toCard('add_vacation', { start: '2026-06-15', end: '2026-06-12' }, d, '')).toHaveProperty('error');
    expect(toCard('add_todos', { todos: [{ name: '치과', date: '2026-06-11', time: '15:00', meeting: true }] }, d, '')).toEqual({
      kind: 'todos',
      items: [{ name: '치과', date: '2026-06-11', time: '15:00', meeting: true }],
    });
    expect(toCard('delete_all', {}, d, '')).toHaveProperty('error');
  });

  it('T95 조회는 결과를 id·이름 그대로 응답으로 붙이고, 바꾸기는 승인 카드만 만든다', () => {
    const d = dataOf([r('t', { todo: true, start: '2026-06-01', end: '2026-06-10' })]);
    const read = resolveCall({ name: 'get_schedule', id: 'c1', args: { start: '2026-06-10', end: '2026-06-10' } }, d, '');
    const write = resolveCall({ name: 'postpone', id: 'c2', args: { id: 't', date: '2026-06-11' } }, d, '');
    const bad = resolveCall({ name: 'postpone', id: 'c3', args: { id: 'x', date: '2026-06-11' } }, d, '');
    expect(write).toEqual({ name: 'postpone', id: 'c2', card: { kind: 'postpone', id: 't', name: 't', date: '2026-06-11' } });
    expect(responseOf(read)).toMatchObject({ functionResponse: { id: 'c1', name: 'get_schedule', response: { today: '2026-06-10' } } });
    expect(responseOf(bad).functionResponse.response).toHaveProperty('error');
  });

  it('T109 함수 인자를 글로 쓴 답은 가짜 호출, 보통 답은 아니다 (ADR-0073)', () => {
    expect(isFakeCall('```json\n{ "ids": ["a"] }\n```')).toBe(true);
    expect(isFakeCall(' {"ids":["a"]}')).toBe(true);
    expect(isFakeCall('[{"name":"complete"}]')).toBe(true);
    expect(isFakeCall('· 10/7(수) 치과 15:00')).toBe(false);
    expect(isFakeCall('오늘은 일정이 없습니다.')).toBe(false);
  });

  it('T108 작업은 요청을 넘겨 모으고 같은 작업은 한 번만, 모델에는 승인 목록에 넣었다고 답한다 (ADR-0072)', () => {
    const d = dataOf([r('t', { todo: true, start: '2026-06-01', end: '2026-06-10' })]);
    const write = resolveCall({ name: 'postpone', id: 'c1', args: { id: 't', date: '2026-06-11' } }, d, '');
    const read = resolveCall({ name: 'get_schedule', id: 'c2', args: { start: '2026-06-20', end: '2026-06-21' } }, d, '');
    const del = resolveCall({ name: 'delete', id: 'c3', args: { id: 't' } }, d, '');
    const first = addCards([], [write, read]);
    expect(first).toEqual([write.card]);
    expect(addCards(first, [write, del])).toEqual([write.card, del.card]);
    expect(responseOf(write).functionResponse.response).toHaveProperty('queued');
  });

  it('T96 함께 보내는 기록: 오늘~6일 뒤, 할 일 dday, 보관 목록', () => {
    const d = dataOf([
      r('a', { todo: true, start: '2026-06-01', end: '2026-06-12' }),
      r('b', { todo: true, start: '2026-06-01', end: '2026-06-17' }),
      r('old', { archived: true }),
    ]);
    const s = snapshot(d);
    expect(s.schedule.end).toBe('2026-06-16');
    expect(s.schedule.items.map((x) => [x.id, x.dday])).toEqual([['a', 2]]);
    expect(s.routines).toEqual([]);
    expect(scheduleView(d, '2026-06-10', '2026-06-10').items).toEqual([]);
    expect(resolveCall({ name: 'get_routines' }, d, '').result).toMatchObject({ archived: [{ id: 'old', name: 'old' }] });
  });

  it('T97 기록·편집·정리·루틴 값 검사', () => {
    const memo = '요약: x\n· 자료 찾기\n✓ 목차 잡기\n· 자료 정리';
    const water = r('water', {});
    water.plans[0].goal = { value: 8, unit: 'count', interval: 'day' };
    const d = { ...dataOf([r('t', { todo: true, start: '2026-06-01', end: '2026-06-12', memo }), r('run'), water]), vacations: [{ id: 'v', start: '2026-06-20', end: '2026-06-22', habitIds: 'all' as const }] };
    // 기록: 날짜 없으면 오늘, 앞날은 오류. 체크형에 양 기록은 오류
    expect(toCard('skip', { id: 'run', note: ' 아픔 ' }, d, '')).toEqual({ kind: 'skip', id: 'run', name: 'run', date: '2026-06-10', note: '아픔' });
    expect(toCard('undo', { id: 'run', date: '2026-06-11' }, d, '')).toHaveProperty('error');
    expect(toCard('log_value', { id: 'water', value: 3 }, d, '')).toMatchObject({ kind: 'log', value: 3 });
    expect(toCard('log_value', { id: 'run', value: 3 }, d, '')).toHaveProperty('error');
    expect(toCard('log_value', { id: 'water', value: -1 }, d, '')).toHaveProperty('error');
    // 편집: 마감을 시작보다 앞으로 당기면 시작도 당긴다, 빈 시각 = 빼기, 바뀌는 게 없으면 오류, 루틴은 이름만
    expect(toCard('edit', { id: 't', date: '2026-05-30', time: '' }, d, '')).toEqual({ kind: 'edit', id: 't', name: 't', patch: { date: '2026-05-30', start: '2026-05-30', time: null } });
    expect(toCard('edit', { id: 't', name: 't' }, d, '')).toHaveProperty('error');
    expect(toCard('edit', { id: 'run', time: '07:00' }, d, '')).toHaveProperty('error');
    // 단계: 정확히 같은 이름 먼저, 부분 일치가 여럿이면 오류, 없으면 오류
    expect(toCard('check_step', { id: 't', step: '목차' }, d, '')).toMatchObject({ kind: 'step', step: '목차 잡기', index: 2 });
    expect(toCard('check_step', { id: 't', step: '자료' }, d, '')).toHaveProperty('error');
    expect(toCard('check_step', { id: 't', step: '발표' }, d, '')).toHaveProperty('error');
    // 정리
    expect(toCard('archive', { id: 'run' }, d, '')).toMatchObject({ kind: 'archive', archived: true });
    expect(toCard('delete', { id: 'nope' }, d, '')).toHaveProperty('error');
    // 루틴: 할 일은 오류, 체크형 목표는 못 바꿈, 같은 목표는 버림
    expect(toCard('change_routine', { id: 't', days: [1] }, d, '')).toHaveProperty('error');
    expect(toCard('change_routine', { id: 'run', days: [5, 1, 1, 9], goal: 3 }, d, '')).toMatchObject({ change: { days: [1, 5] } });
    expect(toCard('change_routine', { id: 'water', goal: 8 }, d, '')).toHaveProperty('error');
    // 휴가
    expect(toCard('delete_vacation', { id: 'v' }, d, '')).toEqual({ kind: 'deleteVacation', id: 'v', start: '2026-06-20', end: '2026-06-22' });
    expect(toCard('delete_vacation', { id: 'x' }, d, '')).toHaveProperty('error');
  });
});
