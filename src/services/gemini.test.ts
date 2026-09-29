import { afterEach, describe, expect, it, vi } from 'vitest';
import { draftHabit } from './gemini';

const reply = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
const ai = { key: 'k', model: 'my-model' };

afterEach(() => vi.unstubAllGlobals());

describe('AI A 호출 (ADR-0038)', () => {
  it('설정한 모델로 호출하고 응답을 정제', async () => {
    const fetch = vi.fn(async () => reply(JSON.stringify({ name: '러닝', days: [1, 2, 3, 4, 5], time: '07:30', unit: 'minutes', value: 30 })));
    vi.stubGlobal('fetch', fetch);
    expect(await draftHabit(ai, '평일 아침 7시 반 러닝 30분')).toEqual({ name: '러닝', days: [1, 2, 3, 4, 5], time: '07:30', unit: 'minutes', value: 30 });
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain('/models/my-model:generateContent');
  });

  it('AI 응답이 JSON이 아님 → failed 오류', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply('러닝을 평일에 하세요')));
    await expect(draftHabit(ai, 'x')).rejects.toBe('failed');
  });

  it('스키마 불일치(이름 없음) → failed 오류', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(JSON.stringify({ days: [1] }))));
    await expect(draftHabit(ai, 'x')).rejects.toBe('failed');
  });

  it('잘못된 키 → key 오류', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403 })));
    await expect(draftHabit(ai, 'x')).rejects.toBe('key');
  });
});
