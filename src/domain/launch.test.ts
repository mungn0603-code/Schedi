import { describe, expect, it } from 'vitest';
import { chatGptUrl, MAX_URL, startPrompt } from './launch';

describe('LLM 착수 프롬프트 (ADR-0024)', () => {
  it('마감·메모가 비면 빈 줄 없이', () => {
    expect(startPrompt([['과제', '보고서'], ['마감', undefined], ['메모', '  ']], '요청: 시작')).toBe('과제: 보고서\n요청: 시작');
  });
  it('모든 항목', () => {
    expect(startPrompt([['과제', '보고서'], ['마감', '2026-10-02'], ['메모', '5쪽']], '요청: 시작')).toBe('과제: 보고서\n마감: 2026-10-02\n메모: 5쪽\n요청: 시작');
  });
  it('한글·특수문자는 인코딩되고 되돌리면 같음', () => {
    const p = '과제: C++ & 자료구조 #3 ?/=%';
    const u = new URL(chatGptUrl(p));
    expect(u.searchParams.get('q')).toBe(p);
  });
  it('너무 길면 미리 채우기 없이', () => expect(chatGptUrl('가'.repeat(MAX_URL))).toBe('https://chatgpt.com/'));
});
