import { expect, it } from 'vitest';
import { sections } from './groups';
import type { Group, Habit } from './types';

const g = (id: string, order: number) => ({ id, name: id, order }) as Group;
const h = (id: string, main?: string, secondary: string[] = []) =>
  ({ id, mainGroupId: main, secondaryGroupIds: secondary, order: 0 }) as Habit;

it('T18 보조 그룹 2개 지정 → 두 그룹 섹션 모두에 표시', () => {
  const s = sections([h('x', undefined, ['a', 'b']), h('y', 'a'), h('z')], [g('b', 1), g('a', 0)]);
  expect(s.map((x) => [x.group?.id ?? null, x.habits.map((y) => y.id)])).toEqual([
    [null, ['z']],
    ['a', ['x', 'y']],
    ['b', ['x']],
  ]);
});
