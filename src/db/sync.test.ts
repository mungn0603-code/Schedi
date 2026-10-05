import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import type { Habit } from '../domain/types';
import { deleteHabit, setMark, setMemo } from './actions';
import { db } from './db';
import { applyRemote, clearLocal, enqueueAll, setSyncUser } from './sync';

const habit = (id: string) => ({ id, name: id, order: 0, archived: false }) as unknown as Habit;
const outbox = async () => (await db.outbox.orderBy('seq').toArray()).map(({ tbl, id, set, del }) => ({ tbl, id, set, del }));

beforeEach(async () => {
  setSyncUser(null);
  await clearLocal(db);
});

it('로그인 전에는 기록하지 않는다 (T102)', async () => {
  await db.habits.add(habit('h0'));
  expect(await db.outbox.count()).toBe(0);
});

it('바뀐 필드만, 범위 삭제·복합 키도 레코드 단위로 기록 (T102)', async () => {
  setSyncUser('u1');
  await db.habits.add(habit('h1'));
  await setMemo('h1', '메모');
  await setMark('h1', '2026-06-10', 'skipped');
  await db.logs.add({ id: 'l1', habitId: 'h1', timestamp: 1, value: 1 });
  await deleteHabit('h1'); // habits.delete + logs/dayMarks where().delete()
  expect(await outbox()).toEqual([
    { tbl: 'habits', id: 'h1', set: { id: 'h1', name: 'h1', order: 0, archived: false }, del: undefined },
    { tbl: 'habits', id: 'h1', set: { memo: '메모' }, del: undefined },
    { tbl: 'dayMarks', id: 'h1|2026-06-10', set: { habitId: 'h1', date: '2026-06-10', mark: 'skipped' }, del: undefined },
    { tbl: 'logs', id: 'l1', set: { id: 'l1', habitId: 'h1', timestamp: 1, value: 1 }, del: undefined },
    { tbl: 'habits', id: 'h1', set: undefined, del: true },
    { tbl: 'logs', id: 'l1', set: undefined, del: true },
    { tbl: 'dayMarks', id: 'h1|2026-06-10', set: undefined, del: true },
  ]);
  const hlcs = (await db.outbox.orderBy('seq').toArray()).map((c) => c.hlc);
  expect([...hlcs].sort()).toEqual(hlcs);
});

it('받은 행은 기록하지 않고 쓰며, 못 올린 변경은 지킨다 (T103)', async () => {
  setSyncUser('u1');
  await db.habits.add(habit('h1'));
  await db.outbox.clear();
  await setMemo('h1', '내 메모');
  const row = (id: string, data: Record<string, unknown>, deleted_ts: string | null = null) =>
    ({ tbl: 'habits' as const, id, data, field_ts: { name: '9999999999999-0000-z' }, deleted_ts, seq: 1 });
  await applyRemote(db, [row('h1', { id: 'h1', name: '새 이름', order: 0, archived: false }), row('h2', { id: 'h2', name: 'b' })]);
  expect(await db.habits.get('h1')).toMatchObject({ name: '새 이름', memo: '내 메모' });
  expect(await db.habits.get('h2')).toMatchObject({ name: 'b' });
  expect(await db.outbox.count()).toBe(1);
  await applyRemote(db, [row('h2', {}, '0000000000001-0000-z')]);
  expect(await db.habits.get('h2')).toBeUndefined();
  expect(await db.outbox.count()).toBe(1);
});

it('첫 로그인은 기기 데이터 전체를 적는다 (T104)', async () => {
  await db.habits.bulkAdd([habit('a'), habit('b')]);
  await db.dayMarks.add({ habitId: 'a', date: '2026-06-10', mark: 'skipped' });
  setSyncUser('u1');
  await enqueueAll(db);
  expect((await outbox()).map((c) => `${c.tbl}:${c.id}`).sort()).toEqual(['dayMarks:a|2026-06-10', 'habits:a', 'habits:b']);
});

it('설정의 Gemini 키 저장·삭제는 기록하고, 알림 기기 id는 기록하지 않는다 (T106, ADR-0069)', async () => {
  setSyncUser('u1');
  await db.settings.put({ id: 'app', theme: 'dark' } as never);
  await db.outbox.clear();
  await db.settings.put({ id: 'app', theme: 'dark', geminiApiKey: 'k1', pushDeviceId: 'd1' } as never);
  await db.settings.put({ id: 'app', theme: 'dark', pushDeviceId: 'd1' } as never);
  expect((await outbox()).map((c) => c.set)).toEqual([{ geminiApiKey: 'k1' }, { geminiApiKey: null }]);
});

it('계정이 한 번도 갖지 않은 Gemini 키는 받은 설정이 지우지 않고 올린다, 계정에서 지운 키는 지운다 (T106, ADR-0069)', async () => {
  setSyncUser('u1');
  await db.settings.put({ id: 'app', theme: 'dark', geminiApiKey: 'old' } as never);
  await db.outbox.clear();
  const row = (field_ts: Record<string, string>) => ({ tbl: 'settings' as const, id: 'app', data: { id: 'app', theme: 'light' }, field_ts, deleted_ts: null, seq: 2 });
  await applyRemote(db, [row({ theme: '0000000000002-0000-z' })]);
  expect(await db.settings.get('app')).toMatchObject({ theme: 'light', geminiApiKey: 'old' });
  expect((await outbox()).map((c) => c.set)).toEqual([{ geminiApiKey: 'old' }]);
  await db.outbox.clear();
  await applyRemote(db, [row({ theme: '0000000000003-0000-z', geminiApiKey: '0000000000003-0000-z' })]);
  expect((await db.settings.get('app'))?.geminiApiKey).toBeUndefined();
  expect(await db.outbox.count()).toBe(0);
});
