import { describe, expect, it } from 'vitest';
import { cleanVacation } from './vacationDraft';

describe('AI 휴가 기간 검사 (ADR-0042, T72)', () => {
  it('정상 응답 / 하루짜리', () => {
    expect(cleanVacation({ start: '2026-10-05', end: '2026-10-07' })).toEqual({ start: '2026-10-05', end: '2026-10-07' });
    expect(cleanVacation({ start: '2026-10-05', end: '2026-10-05' })).toEqual({ start: '2026-10-05', end: '2026-10-05' });
  });
  it('형식 오류·없는 날짜·끝이 앞·1년 초과 → null', () => {
    for (const raw of [null, 'x', {}, { start: '2026-10-05' }, { start: '10/5', end: '10/7' }, { start: '2026-02-30', end: '2026-03-01' },
      { start: '2026-10-07', end: '2026-10-05' }, { start: '2026-01-01', end: '2027-01-02' }]) expect(cleanVacation(raw)).toBeNull();
  });
});
