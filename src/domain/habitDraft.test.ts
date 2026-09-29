import { describe, expect, it } from 'vitest';
import { cleanHabitDraft } from './habitDraft';

describe('AI 루틴 초안 검사 (ADR-0038)', () => {
  it('정상 응답', () => {
    expect(cleanHabitDraft({ name: ' 러닝 ', days: [5, 1, 2, 3, 4], time: '07:30', unit: 'minutes', value: 30 })).toEqual({
      name: '러닝', days: [1, 2, 3, 4, 5], time: '07:30', unit: 'minutes', value: 30,
    });
  });
  it('스키마 불일치: 이름 없음·배열·문자열 → null', () => {
    for (const raw of [null, 'x', [], { name: '' }, { name: 3 }, { days: [1] }]) expect(cleanHabitDraft(raw)).toBeNull();
  });
  it('잘못된 값은 버리거나 기본값: 요일 7·"x"·중복, 25:00, 모르는 단위, 0·1.5·9999', () => {
    expect(cleanHabitDraft({ name: 'a', days: [7, 'x', 1, 1], time: '25:00', unit: 'hours', value: 5 })).toEqual({
      name: 'a', days: [1], unit: 'check', value: 1,
    });
    expect(cleanHabitDraft({ name: 'a', unit: 'count', value: 9999 })?.value).toBe(1);
    expect(cleanHabitDraft({ name: 'a', unit: 'count', value: 1.5 })?.value).toBe(1);
    expect(cleanHabitDraft({ name: 'a', days: [] })?.days).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(cleanHabitDraft({ name: 'x'.repeat(40) })?.name).toHaveLength(30);
  });
});
