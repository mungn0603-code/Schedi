import { describe, expect, it } from 'vitest';
import { flatten, moveItem } from './reorder';

const cols = [
  { group: null, ids: ['a', 'b'] },
  { group: 'g1', ids: ['c'] },
];

describe('순서 변경 (ADR-0045, T76)', () => {
  it('같은 열 안에서 / 다른 그룹으로 / 범위 밖 index는 끝으로', () => {
    expect(moveItem(cols, 'b', null, 0)[0].ids).toEqual(['b', 'a']);
    expect(moveItem(cols, 'a', 'g1', 0).map((c) => c.ids)).toEqual([['b'], ['a', 'c']]);
    expect(moveItem(cols, 'a', 'g1', 99)[1].ids).toEqual(['c', 'a']);
  });
  it('없는 그룹이면 그대로, 원본은 바뀌지 않음', () => {
    expect(moveItem(cols, 'a', 'nope', 0)).toBe(cols);
    expect(cols[0].ids).toEqual(['a', 'b']);
  });
  it('저장 값: 위에서부터 order, 그룹 없음은 undefined', () => {
    expect(flatten(moveItem(cols, 'a', 'g1', 1))).toEqual([
      { id: 'b', order: 0, mainGroupId: undefined },
      { id: 'c', order: 1, mainGroupId: 'g1' },
      { id: 'a', order: 2, mainGroupId: 'g1' },
    ]);
  });
});
