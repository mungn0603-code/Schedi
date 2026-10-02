import { describe, expect, it } from 'vitest';
import { recapView, resolveCall, scheduleView, snapshot, toCard, toContents, type AgentData, type ChatMsg } from './agent';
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

  it('T95 기능 호출마다 응답을 1:1로 붙이고(id 유지), 같은 역할은 합치고, 기기 답은 보내지 않는다', () => {
    const d = dataOf([r('t', { todo: true, start: '2026-06-01', end: '2026-06-10' })]);
    const read = resolveCall({ name: 'get_schedule', id: 'c1', args: { start: '2026-06-10', end: '2026-06-10' } }, d, '');
    const write = resolveCall({ name: 'postpone', id: 'c2', args: { id: 't', date: '2026-06-11' } }, d, '');
    expect(write).toMatchObject({ card: { kind: 'postpone' }, state: 'pending' });
    const sig = { functionCall: { name: 'postpone', id: 'c2' }, thoughtSignature: 'abc' };
    const msgs: ChatMsg[] = [
      { id: '0', ts: 0, role: 'model', parts: [{ text: '이전 대화 끝' }] }, // 사용자 말이 아닌 것으로 시작하면 버린다
      { id: '1', ts: 1, role: 'user', parts: [{ text: '오늘 뭐 있어?' }] },
      { id: '2', ts: 2, role: 'model', parts: [{ functionCall: { name: 'get_schedule', id: 'c1' } }], calls: [read] },
      { id: '3', ts: 3, role: 'model', parts: [sig], calls: [{ ...write, state: 'done' }] },
      { id: '4', ts: 4, role: 'model', parts: [{ text: '키 없음' }], local: true },
      { id: '5', ts: 5, role: 'user', parts: [{ text: '고마워' }] },
    ];
    const c = toContents(msgs);
    expect(c.map((x) => x.role)).toEqual(['user', 'model', 'user', 'model', 'user']);
    expect(c[2].parts[0]).toMatchObject({ functionResponse: { id: 'c1', name: 'get_schedule', response: { today: '2026-06-10' } } });
    expect(c[3].parts[0]).toBe(sig); // 생각 서명 그대로
    expect(c[4].parts).toEqual([
      { functionResponse: { id: 'c2', name: 'postpone', response: { status: 'confirmed and applied by user' } } },
      { text: '고마워' },
    ]);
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
