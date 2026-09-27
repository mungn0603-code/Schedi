import { db, TABLES } from './db';

export const SCHEMA_VERSION = 1;

export async function exportData(now: number) {
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  return { app: 'habit-tracker', schemaVersion: SCHEMA_VERSION, exportedAt: now, data };
}

// SPEC 6: 스키마 검사 실패나 쓰기 오류 시 트랜잭션이 롤백되어 기존 데이터 유지
export async function importData(json: unknown) {
  const o = json as { schemaVersion?: unknown; data?: Record<string, unknown> };
  if (o?.schemaVersion !== SCHEMA_VERSION) throw new Error('schema');
  if (!o.data || TABLES.some((t) => !Array.isArray(o.data![t]))) throw new Error('shape');
  await db.transaction('rw', [...TABLES], async () => {
    for (const t of TABLES) {
      await db.table(t).clear();
      await db.table(t).bulkAdd(o.data![t] as object[]);
    }
  });
}
