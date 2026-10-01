import { describe, expect, it } from 'vitest';
import { appendSteps, cleanSteps, MAX_MEMO, memoLines, postponeOptions, stepCount, toggleStep } from './steps';

const memo = '요약: 발표 준비\n· 슬라이드 초안\n✓ 대본 쓰기\n장소는 301호';

describe('메모 안의 단계 (ADR-0057)', () => {
  it('T86 "· " "✓ " 줄만 단계로 읽고, 누르면 그 줄만 바뀐다', () => {
    expect(memoLines(memo).map((l) => [l.step, l.done])).toEqual([[false, false], [true, false], [true, true], [false, false]]);
    expect(stepCount(memo)).toEqual({ done: 1, total: 2 });
    expect(stepCount(undefined)).toEqual({ done: 0, total: 0 });
    expect(toggleStep(memo, 1)).toBe('요약: 발표 준비\n✓ 슬라이드 초안\n✓ 대본 쓰기\n장소는 301호');
    expect(toggleStep(toggleStep(memo, 2), 2)).toBe(memo);
    expect(toggleStep(memo, 0)).toBe(memo); // 단계가 아닌 줄은 그대로
  });

  it('T87 AI 단계: 문자열만, 글머리표 제거, 중복·이미 있는 단계 버림, 6개·40자까지', () => {
    expect(cleanSteps(['1. 자료 찾기', '- 자료 찾기', '슬라이드 초안', 3, null, '  ', '3일치 계획', 'x'.repeat(50)], memo)).toEqual(['자료 찾기', '3일치 계획', 'x'.repeat(40)]);
    expect(cleanSteps(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toHaveLength(6);
    expect(cleanSteps('자료 찾기')).toBeNull();
    expect(cleanSteps([1, ''])).toBeNull();
    expect(appendSteps('', ['a', 'b'])).toBe('· a\n· b');
    expect(appendSteps('메모\n', ['a'])).toBe('메모\n· a');
    expect(appendSteps('가'.repeat(MAX_MEMO - 2), ['abc'])).toHaveLength(MAX_MEMO - 2); // 한도를 넘으면 붙이지 않는다
  });
});

describe('일정 미루기 (ADR-0058)', () => {
  it('T88 지금 마감일보다 뒤인 날만 고를 수 있다', () => {
    const keys = (endsOn: string) => postponeOptions(endsOn, '2026-06-10').map((o) => `${o.key} ${o.date}`);
    expect(keys('2026-06-08')).toEqual(['today 2026-06-10', 'tomorrow 2026-06-11', 'nextWeek 2026-06-17']);
    expect(keys('2026-06-10')).toEqual(['tomorrow 2026-06-11', 'nextWeek 2026-06-17']);
    expect(keys('2026-06-12')).toEqual(['nextWeek 2026-06-17']);
    expect(keys('2026-06-30')).toEqual([]);
  });
});
