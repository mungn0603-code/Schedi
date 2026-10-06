import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import type { Habit, RepeatPlan } from '../domain/types';
import { addGroup, addTodos, applyChange, applyGroupPlan, deleteGroup, editTodo, postponeTodo, saveGroupOrder, saveOrder } from './actions';
import { db } from './db';

it('그룹 삭제 → 소속 습관은 그룹 없음, 끌어 옮긴 그룹 순서는 겹친 order도 0부터 (ADR-0037, ADR-0050)', async () => {
  const id = await addGroup('아침', 0);
  const pm = await addGroup('저녁', 0);
  await db.habits.bulkAdd([{ id: 'a', order: 5, mainGroupId: id }] as never);
  await saveGroupOrder([pm, id]);
  expect((await db.groups.orderBy('order').toArray()).map((g) => [g.name, g.order])).toEqual([['저녁', 0], ['아침', 1]]);
  await deleteGroup(id);
  expect(await db.groups.count()).toBe(1);
  expect((await db.habits.get('a'))?.mainGroupId).toBeUndefined();
});

it('T69 회고 제안 적용: 오늘부터 새 계획, 알림 시각 변경, 과거 계획 유지. 할 일은 마감일만 (ADR-0039, ADR-0059)', async () => {
  const habit: Habit = {
    id: 'x', name: 'x', icon: '', color: '', type: 'good', startsOn: '2026-06-01', streakEnabled: true,
    excludeFromDailyProgress: false, reminder: { enabled: false, mode: 'auto', times: [] }, order: 0, archived: false, createdAt: 0,
  };
  const plan: RepeatPlan = { id: 'px', habitId: 'x', effectiveFrom: '2026-06-01', rule: { kind: 'daily' }, goal: { value: 10, unit: 'count', interval: 'day' } };
  await db.habits.put(habit);
  await db.plans.put(plan);
  await applyChange({ habit, plans: [plan], logs: [], marks: [] }, { days: [1, 3, 5], goal: 5, time: '07:00' }, '2026-06-10');
  const plans = (await db.plans.where('habitId').equals('x').sortBy('effectiveFrom')).map((p) => [p.effectiveFrom, p.rule, p.goal.value]);
  expect(plans).toEqual([['2026-06-01', { kind: 'daily' }, 10], ['2026-06-10', { kind: 'weekdays', days: [1, 3, 5] }, 5]]);
  expect((await db.habits.get('x'))?.reminder).toEqual({ enabled: true, mode: 'custom', times: ['07:00'] });

  const todo: Habit = { ...habit, id: 'td', type: 'todo', startsOn: '2026-06-02', endsOn: '2026-06-08', dueTime: '18:00' };
  await db.habits.put(todo);
  await applyChange({ habit: todo, plans: [], logs: [], marks: [] }, { due: '2026-06-12' }, '2026-06-10');
  expect(await db.habits.get('td')).toMatchObject({ startsOn: '2026-06-02', endsOn: '2026-06-12', dueTime: '18:00' });
  expect(await db.plans.where('habitId').equals('td').count()).toBe(0);
});

it('AI 그룹안 전체 적용: 기존 그룹 교체, 빠진 루틴은 그룹 없음 (ADR-0039)', async () => {
  await db.groups.clear();
  await db.groups.add({ id: 'old', name: '옛', order: 0, collapsed: true });
  await db.habits.bulkPut([{ id: 'p', order: 0, mainGroupId: 'old' }, { id: 'q', order: 1 }, { id: 'r', order: 2, mainGroupId: 'old' }] as never);
  await applyGroupPlan([{ name: '아침', habitIds: ['q'] }, { name: '운동', habitIds: ['p'] }]);
  const groups = await db.groups.orderBy('order').toArray();
  expect(groups.map((g) => g.name)).toEqual(['아침', '운동']);
  const name = Object.fromEntries(groups.map((x) => [x.id, x.name]));
  const of = async (id: string) => name[(await db.habits.get(id))?.mainGroupId ?? ''];
  expect([await of('p'), await of('q'), await of('r')]).toEqual(['운동', '아침', undefined]);
});

it('순서 변경 저장: 목록 순서·주 그룹, 목록 밖 항목은 뒤로 (ADR-0045, T77)', async () => {
  await db.habits.clear();
  await db.habits.bulkAdd([
    { id: 'x', order: 0 },
    { id: 'y', order: 1, mainGroupId: 'g' },
    { id: 't', order: 2 },
  ] as never);
  await saveOrder([{ id: 'y', order: 0 }, { id: 'x', order: 1, mainGroupId: 'g' }]);
  expect((await db.habits.orderBy('order').toArray()).map((h) => [h.id, h.order, h.mainGroupId])).toEqual([
    ['y', 0, undefined], ['x', 1, 'g'], ['t', 2, undefined],
  ]);
});

it('T107 시작일을 말하지 않은 할 일은 하루짜리, 미루기·마감 편집에도 하루짜리. 기간은 시작일 유지 (ADR-0071)', async () => {
  await db.habits.clear();
  await addTodos([{ name: '보고서', date: '2026-06-12' }, { name: '여행 준비', date: '2026-06-12', start: '2026-06-08' }], 0, 0, '2026-06-10');
  const get = async (name: string) => (await db.habits.toArray()).find((h) => h.name === name)!;
  expect(await get('보고서')).toMatchObject({ startsOn: '2026-06-12', endsOn: '2026-06-12' });
  expect(await get('여행 준비')).toMatchObject({ startsOn: '2026-06-08', endsOn: '2026-06-12' });
  await postponeTodo((await get('보고서')).id, '2026-06-15');
  await postponeTodo((await get('여행 준비')).id, '2026-06-15');
  expect(await get('보고서')).toMatchObject({ startsOn: '2026-06-15', endsOn: '2026-06-15' });
  expect(await get('여행 준비')).toMatchObject({ startsOn: '2026-06-08', endsOn: '2026-06-15' });
  await editTodo((await get('보고서')).id, { date: '2026-06-11', time: '18:00', meeting: true });
  expect(await get('보고서')).toMatchObject({ startsOn: '2026-06-11', endsOn: '2026-06-11', dueTime: '18:00', meeting: true });
  await editTodo((await get('보고서')).id, { time: null });
  expect(await get('보고서')).not.toHaveProperty('dueTime');
  expect(await get('보고서')).not.toHaveProperty('meeting');
});
