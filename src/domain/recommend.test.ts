import { describe, expect, it } from 'vitest';
import { cleanSuggestions } from './recommend';

describe('루틴 추천 검증 (ADR-0032)', () => {
  it('이미 있는 이름·중복·빈 이름·긴 이름은 버리고, 틀린 요일·목표는 매일·체크로', () => {
    const raw = [
      { name: '물 마시기', icon: '💧', days: [0, 1, 2, 3, 4, 5, 6], unit: 'count', value: 8 },
      { name: '스트레칭', icon: '🧘', days: [1, 1, 3, 9], unit: 'minutes', value: 10, reason: '앉아 있는 시간이 길어요' },
      { name: '스트레칭 ', icon: '🧘' },
      { name: '', icon: '📖' },
      { name: 'x'.repeat(31) },
      { name: '일기', icon: '아주긴아이콘문자열', days: 'mon', unit: 'hours', value: 3 },
      { name: '팔굽혀펴기', unit: 'count', value: 9999 },
    ];
    expect(cleanSuggestions(raw, [' 물 마시기'])).toEqual([
      { name: '스트레칭', icon: '🧘', days: [1, 3], goal: { value: 10, unit: 'minutes', interval: 'day' }, reason: '앉아 있는 시간이 길어요' },
      { name: '일기', icon: '✨', days: [0, 1, 2, 3, 4, 5, 6], goal: { value: 1, unit: 'check', interval: 'day' } },
      { name: '팔굽혀펴기', icon: '✨', days: [0, 1, 2, 3, 4, 5, 6], goal: { value: 1, unit: 'count', interval: 'day' } },
    ]);
  });
  it('배열이 아니면 빈 목록', () => expect(cleanSuggestions({}, [])).toEqual([]));
});
