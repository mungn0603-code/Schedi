import { describe, expect, it } from 'vitest';
import { parseTodos } from '../../domain/todoParse';
import en from '../../i18n/en.json';
import ko from '../../i18n/ko.json';

// 튜토리얼 예시 문장은 키 없이(규칙 정리)도 할 일 + 루틴으로 나뉘어야 한다 (ADR-0044). 2026-09-28은 월요일
describe('튜토리얼 예시 문장', () => {
  it.each([['ko', ko.tour.sample], ['en', en.tour.sample]])('%s', (_, text) => {
    const r = parseTodos(text, '2026-09-28', '2026-09-28');
    expect(r).toHaveLength(3);
    expect(r.filter((x) => x.routine)).toHaveLength(1);
    expect(r.some((x) => x.date === '2026-09-29')).toBe(true); // 내일
    expect(r.some((x) => x.date === '2026-10-02')).toBe(true); // 금요일
  });
});
