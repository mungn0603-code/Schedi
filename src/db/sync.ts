// 기기 쪽 동기화 (ADR-0066): 쓰기를 가로채 outbox에 적고, 받은 행을 기기에 쓴다
import type { DBCore, DBCoreMutateRequest, DBCoreTable, Middleware } from 'dexie';
import { diffFields, formatHlc, idToKey, keyToId, localValue, maxHlc, observe, SYNC_TABLES, tick, unsyncedFields, type Change, type Clock, type RemoteRow } from '../domain/sync';

export type Pending = Change & { seq?: number };

// 기기 상태는 localStorage에 둔다. 쓰기 경로에서 동기로 읽어야 해서다. 못 쓰면(테스트·막힌 저장소) 메모리
const LS = { user: 'schedi.sync.user', clock: 'schedi.sync.clock', node: 'schedi.sync.node', seq: 'schedi.sync.seq' };
const mem = new Map<string, string>();
const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return mem.get(k) ?? null;
  }
};
const put = (k: string, v: string | null) => {
  if (v === null) mem.delete(k);
  else mem.set(k, v);
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    // 메모리 값으로 이번 실행은 버틴다
  }
};

// 로그인한 사용자 id. 있을 때만 변경을 기록한다 (로그인 전에는 지금처럼 기기에만)
export const syncUser = () => get(LS.user);
export const setSyncUser = (id: string | null) => put(LS.user, id);
export const lastSeq = () => Number(get(LS.seq) ?? 0);
export const setLastSeq = (n: number | null) => put(LS.seq, n === null ? null : String(n));

function node() {
  let n = get(LS.node);
  if (!n) put(LS.node, (n = crypto.randomUUID().slice(0, 8)));
  return n;
}
let clock: Clock = (() => {
  try {
    return JSON.parse(get(LS.clock) ?? '') as Clock;
  } catch {
    return { ms: 0, c: 0 };
  }
})();
export function nextHlc(now = Date.now()) {
  clock = tick(clock, now);
  put(LS.clock, JSON.stringify(clock));
  return formatHlc(clock, node());
}
function seeHlc(hlc: string | null) {
  if (!hlc) return;
  clock = observe(clock, hlc);
  put(LS.clock, JSON.stringify(clock));
}

// 변경이 기록되면 부른다 (서비스가 올리기를 예약)
let onChange = () => {};
export const setOnChange = (f: () => void) => {
  onChange = f;
};

// 받은 행을 쓰는 트랜잭션 표시. 이 트랜잭션의 쓰기는 기록하지 않는다
const REMOTE = '__schedi_remote';
const synced = new Set<string>(SYNC_TABLES);

async function keysOf(t: DBCoreTable, req: DBCoreMutateRequest): Promise<unknown[]> {
  if (req.type === 'delete') return req.keys;
  if (req.type === 'deleteRange') {
    const r = await t.query({ trans: req.trans, query: { index: t.schema.primaryKey, range: req.range }, values: false });
    return r.result;
  }
  if (req.keys) return req.keys;
  if (req.values?.length) return req.values.map((v) => t.schema.primaryKey.extractKey!(v));
  return req.type === 'put' ? (req.updates?.keys ?? []) : [];
}

// 쓰기 전후 값을 비교해 바뀐 필드만 outbox에 적는다. 저장 함수는 고치지 않는다
export const trackChanges: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'trackChanges',
  // IndexedDB 바로 위. Dexie의 캐시(-1)·관찰(0) 미들웨어 위에 두면 await 뒤 트랜잭션 맥락이 끊긴다
  level: -10,
  create: (down) => ({
    ...down,
    transaction: (stores, mode, opts) =>
      down.transaction(mode === 'readwrite' && stores.some((s) => synced.has(s)) && !stores.includes('outbox') ? [...stores, 'outbox'] : stores, mode, opts),
    table: (name) => {
      const t = down.table(name);
      if (!synced.has(name)) return t;
      const tbl = name as Change['tbl'];
      return {
        ...t,
        mutate: async (req) => {
          if (!syncUser() || (req.trans as unknown as Record<string, unknown>)[REMOTE]) return t.mutate(req);
          const keys = await keysOf(t, req);
          const before = keys.length ? await t.getMany({ trans: req.trans, keys }) : [];
          const res = await t.mutate(req);
          const ks = keys.length ? keys : (res.results ?? []);
          const after = ks.length ? await t.getMany({ trans: req.trans, keys: ks }) : [];
          const changes: Change[] = [];
          ks.forEach((k, i) => {
            const id = keyToId(k);
            const b = keys.length ? before[i] : undefined;
            if (after[i] === undefined) {
              if (b !== undefined) changes.push({ tbl, id, hlc: nextHlc(), del: true });
            } else {
              const set = diffFields(tbl, b, after[i]);
              if (set) changes.push({ tbl, id, hlc: nextHlc(), set });
            }
          });
          if (changes.length) {
            await down.table('outbox').mutate({ type: 'add', trans: req.trans, values: changes });
            queueMicrotask(onChange);
          }
          return res;
        },
      };
    },
  }),
};

// Dexie 인스턴스는 db.ts가 만든다. 순환 import를 피하려고 인자로 받는다
type Db = import('dexie').Dexie & { outbox: import('dexie').Table<Pending, number> };

export async function applyRemote(db: Db, rows: RemoteRow[]) {
  if (!rows.length) return;
  const tables = [...new Set(rows.map((r) => r.tbl))];
  await db.transaction('rw', [...tables, 'outbox'], async (tx) => {
    (tx.idbtrans as unknown as Record<string, unknown>)[REMOTE] = true;
    const pending = await db.outbox.orderBy('seq').toArray();
    for (const r of rows) {
      const key = idToKey(r.tbl, r.id);
      const cur = await db.table(r.tbl).get(key);
      const v = localValue(r, pending.filter((c) => c.tbl === r.tbl && c.id === r.id), cur);
      const keep = v ? unsyncedFields(r, cur) : null;
      if (v && keep) {
        Object.assign(v, keep);
        await db.outbox.add({ tbl: r.tbl, id: r.id, hlc: nextHlc(), set: keep });
      }
      if (v) await db.table(r.tbl).put(v);
      else if (cur) await db.table(r.tbl).delete(key);
    }
  });
  seeHlc(maxHlc(rows));
}

// 첫 로그인: 기기 데이터 전체를 변경으로 적는다
export async function enqueueAll(db: Db) {
  await db.transaction('rw', [...SYNC_TABLES, 'outbox'], async () => {
    await db.outbox.clear();
    for (const tbl of SYNC_TABLES) {
      const pk = db.table(tbl).schema.primKey;
      for (const row of await db.table(tbl).toArray()) {
        const set = diffFields(tbl, undefined, row);
        const key = pk.compound ? (pk.keyPath as string[]).map((p) => row[p]) : row[pk.keyPath as string];
        if (set) await db.outbox.add({ tbl, id: keyToId(key), hlc: nextHlc(), set });
      }
    }
  });
}

// 로그아웃·"서버 것만 쓰기": 기기 데이터를 기록 없이 지운다
export async function clearLocal(db: Db) {
  await db.transaction('rw', [...SYNC_TABLES, 'timers', 'outbox'], async (tx) => {
    (tx.idbtrans as unknown as Record<string, unknown>)[REMOTE] = true;
    for (const t of [...SYNC_TABLES, 'timers', 'outbox']) await db.table(t).clear();
  });
}
