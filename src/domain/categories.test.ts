import { describe, expect, it } from 'vitest';
import { byCategory, cleanCategories } from './categories';
import type { HabitData } from './types';

const hd = (category?: string) => ({ habit: { category } }) as HabitData;

describe('한 일 분류 (ADR-0028)', () => {
  it('번호 범위 밖·빈 이름·긴 이름·잘못된 형식은 버린다', () => {
    const raw = [
      { i: 0, category: ' 과제 ' },
      { i: 1, category: '' },
      { i: 5, category: '구매' },
      { i: 2, category: 'x'.repeat(21) },
      { i: '1', category: '수업' },
    ];
    expect(cleanCategories(raw, 3)).toEqual(['과제', undefined, undefined]);
    expect(cleanCategories('nope', 2)).toEqual([undefined, undefined]);
  });
  it('많은 순, 미분류는 맨 뒤', () => {
    const g = byCategory([hd(), hd('구매'), hd('과제'), hd('과제')]);
    expect(g.map(([k, xs]) => [k, xs.length])).toEqual([['과제', 2], ['구매', 1], [null, 1]]);
  });
});
