// 오프라인 우선 동기화의 순수 규칙 (ADR-0066). 서버 RPC push_changes도 같은 규칙이다

// 동기화하는 테이블. timers는 기기에만 둔다
export const SYNC_TABLES = ['habits', 'plans', 'logs', 'dayMarks', 'groups', 'vacations', 'settings', 'events'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

// 기기마다 다른 설정 필드. 올리지도, 받은 값으로 덮지도 않는다.
// Gemini 키는 계정에 함께 저장한다 (ADR-0069). 푸시 구독 id는 기기마다 다르다 (ADR-0068)
export const DEVICE_FIELDS: Partial<Record<SyncTable, readonly string[]>> = {
  settings: ['pushDeviceId'],
};

// 기기 → 서버 변경 하나. set의 null = 필드 삭제
export interface Change {
  tbl: SyncTable;
  id: string;
  hlc: string;
  set?: Record<string, unknown>;
  del?: true;
}

// 서버 records 행
export interface RemoteRow {
  tbl: SyncTable;
  id: string;
  data: Record<string, unknown>;
  field_ts: Record<string, string>;
  deleted_ts: string | null;
  seq: number;
}

// HLC(하이브리드 논리 시계). 문자열 그대로 비교하면 순서가 맞도록 고정 폭으로 쓴다
export interface Clock {
  ms: number;
  c: number;
}

export const formatHlc = ({ ms, c }: Clock, node: string) =>
  `${String(ms).padStart(13, '0')}-${c.toString(36).padStart(4, '0')}-${node}`;

export function parseHlc(s: string): Clock {
  const [ms, c] = s.split('-');
  return { ms: Number(ms), c: parseInt(c, 36) };
}

// 기기에서 새 시각을 하나 뗀다. 시계가 뒤로 가도 앞의 값보다 크다
export function tick(clock: Clock, now: number): Clock {
  return now > clock.ms ? { ms: now, c: 0 } : { ms: clock.ms, c: clock.c + 1 };
}

// 다른 기기의 시각을 보면 그보다 앞으로 맞춘다 (내 다음 쓰기가 그것보다 늦게 정렬되도록)
export function observe(clock: Clock, hlc: string): Clock {
  const r = parseHlc(hlc);
  if (r.ms > clock.ms || (r.ms === clock.ms && r.c > clock.c)) return r;
  return clock;
}

// Dexie 키 ↔ 서버 id. dayMarks의 복합 키 [habitId, date]는 'habitId|date'
export const keyToId = (key: unknown) => (Array.isArray(key) ? key.join('|') : String(key));
export const idToKey = (tbl: SyncTable, id: string): string | string[] => (tbl === 'dayMarks' ? id.split('|') : id);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// 쓰기 전후 레코드에서 바뀐 필드만 뽑는다. 없어진 필드는 null. 기기 전용 필드는 뺀다
export function diffFields(
  tbl: SyncTable,
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown>,
): Record<string, unknown> | null {
  const skip = DEVICE_FIELDS[tbl] ?? [];
  const set: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) {
    if (skip.includes(k)) continue;
    const v = after[k] === undefined ? null : after[k];
    const was = before?.[k] === undefined ? null : before[k];
    if (before === undefined ? v !== null : !same(v, was)) set[k] = v;
  }
  return Object.keys(set).length ? set : null;
}

const stripNulls = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

// 서버 병합 규칙 (plpgsql push_changes와 같음): 필드마다 HLC가 큰 쪽이 남는다.
// 삭제보다 늦은 필드 변경이 오면 되살린다
export function mergeChange(row: Omit<RemoteRow, 'seq'> | undefined, c: Change): Omit<RemoteRow, 'seq'> {
  const r = row ?? { tbl: c.tbl, id: c.id, data: {}, field_ts: {}, deleted_ts: null };
  const data = { ...r.data };
  const field_ts = { ...r.field_ts };
  let deleted_ts = r.deleted_ts;
  for (const [k, v] of Object.entries(c.set ?? {})) {
    if (field_ts[k] !== undefined && field_ts[k] >= c.hlc) continue;
    if (v === null) delete data[k];
    else data[k] = v;
    field_ts[k] = c.hlc;
    if (deleted_ts !== null && c.hlc > deleted_ts) deleted_ts = null;
  }
  if (c.del && (deleted_ts === null || c.hlc > deleted_ts)) deleted_ts = c.hlc;
  return { tbl: c.tbl, id: c.id, data, field_ts, deleted_ts };
}

// 받은 행을 기기에 쓸 값으로. 아직 못 올린 내 변경은 그 위에 덮는다(다음 올리기에서 서버가 판정).
// undefined = 기기에서 지운다
export function localValue(
  row: Pick<RemoteRow, 'tbl' | 'data' | 'deleted_ts'>,
  pending: Change[],
  current: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  let v: Record<string, unknown> | undefined = row.deleted_ts === null ? { ...row.data } : undefined;
  for (const c of pending) {
    if (c.del) v = undefined;
    else if (c.set) v = stripNulls({ ...v, ...c.set });
  }
  if (!v) return undefined;
  for (const k of DEVICE_FIELDS[row.tbl] ?? []) {
    if (current?.[k] !== undefined) v[k] = current[k];
    else delete v[k];
  }
  return v;
}

// 계정이 한 번도 가진 적 없는 필드를 기기가 갖고 있으면 지우지 않고 올린다 (ADR-0069).
// ADR-0069 이전에 기기에만 저장한 Gemini 키가, 키 없는 계정 설정을 받을 때 지워지지 않게 한다
const KEEP_IF_NEW: Partial<Record<SyncTable, readonly string[]>> = { settings: ['geminiApiKey'] };
export function unsyncedFields(row: Pick<RemoteRow, 'tbl' | 'field_ts' | 'deleted_ts'>, current: Record<string, unknown> | undefined) {
  if (row.deleted_ts !== null || !current) return null;
  const set: Record<string, unknown> = {};
  for (const k of KEEP_IF_NEW[row.tbl] ?? []) if (row.field_ts[k] === undefined && current[k] !== undefined) set[k] = current[k];
  return Object.keys(set).length ? set : null;
}

// 받은 행들에서 가장 늦은 HLC
export function maxHlc(rows: Pick<RemoteRow, 'field_ts' | 'deleted_ts'>[]): string | null {
  let m: string | null = null;
  for (const r of rows) for (const t of [...Object.values(r.field_ts), r.deleted_ts]) if (t && (m === null || t > m)) m = t;
  return m;
}
