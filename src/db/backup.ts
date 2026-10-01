import { format } from 'date-fns';
import { db, OPTIONAL_TABLES, TABLES } from './db';

export const SCHEMA_VERSION = 1;
const BACKUP_WARN_MS = 7 * 24 * 3600_000; // SPEC 6 [가정]

// 백업한 적이 없거나 7일이 지났으면 안내한다 (SPEC 6, ADR-0056)
export const backupStale = (lastBackupAt: number | undefined, now: number) => !lastBackupAt || now - lastBackupAt > BACKUP_WARN_MS;

export async function exportData(now: number) {
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  // API 키는 백업 파일에 넣지 않는다 (ADR-0014)
  data.settings = (data.settings as { geminiApiKey?: string }[]).map(({ geminiApiKey: _key, ...x }) => x);
  return { app: 'habit-tracker', schemaVersion: SCHEMA_VERSION, exportedAt: now, data };
}

// 백업 파일을 내려받는다. 설정과 주간 리캡이 함께 쓴다 (ADR-0056)
export async function downloadBackup(now: number) {
  const blob = new Blob([JSON.stringify(await exportData(now))], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `habits-backup-${format(now, 'yyyy-MM-dd')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// SPEC 6: 스키마 검사 실패나 쓰기 오류 시 트랜잭션이 롤백되어 기존 데이터 유지
export async function importData(json: unknown) {
  const o = json as { schemaVersion?: unknown; data?: Record<string, unknown> };
  if (o?.schemaVersion !== SCHEMA_VERSION) throw new Error('schema');
  const rows = (t: string) => o.data![t] ?? (OPTIONAL_TABLES.includes(t) ? [] : undefined);
  if (!o.data || TABLES.some((t) => !Array.isArray(rows(t)))) throw new Error('shape');
  await db.transaction('rw', [...TABLES], async () => {
    const key = (await db.settings.get('app'))?.geminiApiKey;
    for (const t of TABLES) {
      await db.table(t).clear();
      await db.table(t).bulkAdd(rows(t) as object[]);
    }
    if (key) await db.settings.update('app', { geminiApiKey: key });
  });
}
