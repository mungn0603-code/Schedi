import { expect, it } from 'vitest';
import { cleanGroupPlan } from './groupPlan';

it('AI 그룹안 검사 (ADR-0039): 번호 → id, 중복 배정·이름·빈 그룹 버림', () => {
  const ids = ['a', 'b', 'c', 'd'];
  expect(
    cleanGroupPlan(
      {
        groups: [
          { name: ' 아침 ', items: [0, 1, 9, 'x'] },
          { name: '아침', items: [2] },
          { name: '운동', items: [1, 2] },
          { name: '', items: [3] },
          { name: '빈', items: [] },
        ],
      },
      ids,
    ),
  ).toEqual([
    { name: '아침', habitIds: ['a', 'b'] },
    { name: '운동', habitIds: ['c'] },
  ]);
  for (const raw of [null, 'x', { groups: 'x' }, { groups: [{ name: 'a', items: [7] }] }]) expect(cleanGroupPlan(raw, ids)).toBeNull();
});
