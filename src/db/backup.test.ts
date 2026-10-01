import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { backupStale, exportData, importData } from './backup';
import { resetAll } from './actions';
import { db } from './db';

describe('SPEC 8장 Phase 1', () => {
  it('T11 내보내기 → 삭제 → 가져오기 → 수 일치', async () => {
    await db.habits.bulkAdd([{ id: 'a' }, { id: 'b' }] as never);
    await db.logs.bulkAdd([
      { id: 'l1', habitId: 'a', timestamp: 1, value: 1 },
      { id: 'l2', habitId: 'b', timestamp: 2, value: 1 },
      { id: 'l3', habitId: 'b', timestamp: 3, value: 2 },
    ]);
    const file = JSON.parse(JSON.stringify(await exportData(0)));
    await db.delete();
    await db.open();
    expect(await db.habits.count()).toBe(0);
    await importData(file);
    expect(await db.habits.count()).toBe(2);
    expect(await db.logs.count()).toBe(3);
  });

  it('가져오기 파일 형식 오류 → 기존 데이터 변경 없음', async () => {
    await expect(importData(JSON.parse('{"app":"x"}'))).rejects.toThrow();
    expect(await db.logs.count()).toBe(3);
    await expect(importData({ schemaVersion: 99, data: {} })).rejects.toThrow();
    await expect(importData({ schemaVersion: 1, data: { habits: [] } })).rejects.toThrow();
    // 중복 id로 쓰기 도중 실패 → 롤백
    const bad = await exportData(0);
    bad.data.logs = [bad.data.logs[0], bad.data.logs[0]];
    await expect(importData(bad)).rejects.toThrow();
    expect(await db.logs.count()).toBe(3);
  });

  it('T32 API 키는 내보내기에서 빠지고, 가져오기 후에도 기기 값 유지', async () => {
    await db.settings.put({ id: 'app', geminiApiKey: 'k1' } as never);
    const file = JSON.parse(JSON.stringify(await exportData(0)));
    expect(JSON.stringify(file)).not.toContain('k1');
    await importData(file);
    expect((await db.settings.get('app'))?.geminiApiKey).toBe('k1');
  });

  it('events가 없는 예전 백업도 가져옴 (ADR-0025)', async () => {
    const file = JSON.parse(JSON.stringify(await exportData(0)));
    delete file.data.events;
    await importData(file);
    expect(await db.events.count()).toBe(0);
  });

  it('전체 초기화: 모든 테이블을 비우고 API 키만 남김 (ADR-0036)', async () => {
    await db.vacations.add({ id: 'v', start: '2026-10-01', end: '2026-10-02', habitIds: 'all' });
    await db.dayMarks.put({ habitId: 'a', date: '2026-10-01', mark: 'skipped', note: '감기' });
    await db.settings.put({ id: 'app', geminiApiKey: 'k1', dayStartsAt: '06:00' } as never);
    await resetAll();
    for (const t of ['habits', 'logs', 'dayMarks', 'vacations', 'events']) expect(await db.table(t).count()).toBe(0);
    expect(await db.settings.get('app')).toEqual({ id: 'app', geminiApiKey: 'k1' });
  });
});

// T85 백업 안내 (ADR-0056): 백업한 적이 없거나 7일이 넘었을 때만
it('T85 백업한 지 7일이 넘으면 안내', () => {
  const day = 24 * 3600_000;
  expect(backupStale(undefined, 100 * day)).toBe(true);
  expect(backupStale(93 * day, 100 * day)).toBe(false);
  expect(backupStale(93 * day - 1, 100 * day)).toBe(true);
});
