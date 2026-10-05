import { describe, expect, it } from 'vitest';
import { diffFields, formatHlc, idToKey, keyToId, localValue, maxHlc, mergeChange, observe, parseHlc, tick, type Change } from './sync';

const h = (ms: number, c = 0, node = 'a') => formatHlc({ ms, c }, node);

describe('HLC (T98)', () => {
  it('문자열 비교 순서 = 시각 순서, 시계가 뒤로 가도 커진다', () => {
    expect(h(999) < h(1000)).toBe(true);
    expect(h(1000, 1) < h(1000, 36)).toBe(true);
    let c = tick({ ms: 0, c: 0 }, 1000);
    expect(c).toEqual({ ms: 1000, c: 0 });
    c = tick(c, 900); // 시계가 뒤로
    expect(c).toEqual({ ms: 1000, c: 1 });
    expect(parseHlc(h(1000, 40))).toEqual({ ms: 1000, c: 40 });
  });
  it('다른 기기 시각을 보면 앞으로 맞춘다', () => {
    expect(observe({ ms: 1000, c: 0 }, h(2000, 3, 'b'))).toEqual({ ms: 2000, c: 3 });
    expect(observe({ ms: 3000, c: 0 }, h(2000, 3, 'b'))).toEqual({ ms: 3000, c: 0 });
  });
  it('dayMarks 복합 키', () => {
    expect(keyToId(['h1', '2026-06-10'])).toBe('h1|2026-06-10');
    expect(idToKey('dayMarks', 'h1|2026-06-10')).toEqual(['h1', '2026-06-10']);
    expect(idToKey('habits', 'h1')).toBe('h1');
  });
});

describe('바뀐 필드 (T99)', () => {
  it('새 레코드는 전체, 수정은 바뀐 필드만, 없어진 필드는 null, 기기 전용 필드(알림 id) 제외', () => {
    expect(diffFields('habits', undefined, { id: 'h1', name: 'a' })).toEqual({ id: 'h1', name: 'a' });
    expect(diffFields('habits', { id: 'h1', name: 'a', memo: 'm' }, { id: 'h1', name: 'b' })).toEqual({ name: 'b', memo: null });
    expect(diffFields('habits', { id: 'h1', r: { t: [1] } }, { id: 'h1', r: { t: [1] } })).toBeNull();
    // 알림 기기 id는 빼고, Gemini 키는 계정에 올린다 (ADR-0069)
    expect(diffFields('settings', { id: 'app', theme: 'dark' }, { id: 'app', theme: 'dark', geminiApiKey: 'k', pushDeviceId: 'd' })).toEqual({ geminiApiKey: 'k' });
  });
});

describe('서버 병합 (T100)', () => {
  const c = (o: Partial<Change>): Change => ({ tbl: 'habits', id: 'h1', hlc: h(1000), ...o });
  it('필드마다 늦은 쪽이 남는다', () => {
    let r = mergeChange(undefined, c({ set: { name: 'a', memo: 'm' }, hlc: h(1000) }));
    r = mergeChange(r, c({ set: { name: 'b' }, hlc: h(3000, 0, 'b') })); // 기기 b가 이름
    r = mergeChange(r, c({ set: { memo: 'x', name: 'old' }, hlc: h(2000) })); // 늦게 도착한 기기 a의 예전 변경
    expect(r.data).toEqual({ name: 'b', memo: 'x' });
  });
  it('삭제와 되살리기, null은 필드 삭제', () => {
    let r = mergeChange(undefined, c({ set: { name: 'a', memo: 'm' }, hlc: h(1000) }));
    r = mergeChange(r, c({ del: true, hlc: h(2000) }));
    expect(r.deleted_ts).toBe(h(2000));
    r = mergeChange(r, c({ set: { name: 'z' }, hlc: h(1500) })); // 삭제보다 이른 변경
    expect(r.deleted_ts).toBe(h(2000));
    r = mergeChange(r, c({ set: { memo: null }, hlc: h(3000) }));
    expect(r.deleted_ts).toBeNull();
    expect(r.data).toEqual({ name: 'z' });
  });
});

describe('받은 행을 기기에 (T101)', () => {
  const row = { tbl: 'settings' as const, data: { id: 'app', theme: 'light', lang: 'ko' }, deleted_ts: null };
  it('못 올린 변경을 덮고, 기기 전용 필드는 지킨다', () => {
    const pending: Change[] = [{ tbl: 'settings', id: 'app', hlc: h(1), set: { theme: 'dark', lang: null } }];
    expect(localValue(row, pending, { id: 'app', pushDeviceId: 'd' })).toEqual({ id: 'app', theme: 'dark', pushDeviceId: 'd' });
    expect(localValue({ ...row, data: { ...row.data, pushDeviceId: 'x' } }, [], undefined)).toEqual({ id: 'app', theme: 'light', lang: 'ko' });
    // 계정의 Gemini 키는 받아 쓴다 (ADR-0069)
    expect(localValue({ ...row, data: { ...row.data, geminiApiKey: 'k' } }, [], undefined)).toMatchObject({ geminiApiKey: 'k' });
  });
  it('서버 삭제 = 기기 삭제, 못 올린 삭제도 삭제', () => {
    expect(localValue({ ...row, deleted_ts: h(5) }, [], { id: 'app' })).toBeUndefined();
    expect(localValue(row, [{ tbl: 'settings', id: 'app', hlc: h(1), del: true }], undefined)).toBeUndefined();
  });
  it('가장 늦은 시각', () => {
    expect(maxHlc([{ field_ts: { a: h(1), b: h(3) }, deleted_ts: null }, { field_ts: {}, deleted_ts: h(2) }])).toBe(h(3));
    expect(maxHlc([])).toBeNull();
  });
});
