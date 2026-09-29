import { describe, expect, it } from 'vitest';
import { parseTodos } from '../../domain/todoParse';
import en from '../../i18n/en.json';
import ko from '../../i18n/ko.json';

// T73 튜토리얼 예시 문장은 키 없이(규칙 정리)도 할 일·반복 일정·루틴으로 나뉘어야 한다 (ADR-0044, ADR-0048). 2026-09-28은 월요일
describe('튜토리얼 예시 문장', () => {
  it('ko', () => {
    const r = parseTodos(ko.tour.sample, '2026-09-28', '2026-09-28');
    expect(r.map((x) => [x.name, x.date, x.days, x.time, x.routine])).toEqual([
      ['스터디 모임', '2026-09-28', [2, 4], '18:00', undefined],
      ['물 마시기', '2026-09-28', [0, 1, 2, 3, 4, 5, 6], undefined, true],
      ['과제 제출', '2026-09-29', undefined, '23:00', undefined],
      ['치과 가기', '2026-10-02', undefined, undefined, undefined],
    ]);
  });
  it('en', () => {
    const r = parseTodos(en.tour.sample, '2026-09-28', '2026-09-28');
    expect(r).toHaveLength(3);
    expect(r.filter((x) => x.routine)).toHaveLength(1);
    expect(r.map((x) => x.date)).toContain('2026-09-29');
    expect(r.map((x) => x.date)).toContain('2026-10-02');
  });
});
