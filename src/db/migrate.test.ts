import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';

// T84 v2 → v3 (ADR-0054): 성취 테이블과 안 쓰는 필드만 사라지고 나머지 데이터는 그대로
it('T84 v3 마이그레이션', async () => {
  const old = new Dexie('habits');
  old.version(2).stores({
    habits: 'id, order',
    plans: 'id, habitId',
    logs: 'id, habitId, timestamp',
    dayMarks: '[habitId+date], habitId',
    groups: 'id, order',
    vacations: 'id',
    settings: 'id',
    achievements: 'id, habitId',
    timers: 'habitId',
    events: 'id, ts',
  });
  await old.table('habits').add({ id: 'a', name: '물', order: 0, secondaryGroupIds: [], templateId: 'water', fromTodo: { on: '2026-06-01' } });
  await old.table('groups').add({ id: 'g', name: 'g', order: 0, collapsed: false, notificationsEnabled: true });
  await old.table('settings').add({ id: 'app', language: 'ko', statsSectionOrder: [], progressDisplay: 'fill', recommendPrefs: {} });
  await old.table('achievements').add({ id: 'a:7', habitId: 'a', milestone: 7, achievedAt: 1 });
  old.close();

  const { db } = await import('./db');
  await db.open();
  expect(db.tables.map((t) => t.name)).not.toContain('achievements');
  expect(await db.habits.get('a')).toEqual({ id: 'a', name: '물', order: 0 });
  expect(await db.groups.get('g')).toEqual({ id: 'g', name: 'g', order: 0, collapsed: false });
  expect(await db.settings.get('app')).toEqual({ id: 'app', language: 'ko' });
});
