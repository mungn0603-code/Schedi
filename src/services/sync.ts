// 계정과 동기화 (ADR-0065, ADR-0066). 올리기 → 내려받기 순서
import type { Session } from '@supabase/supabase-js';
import { db } from '../db/db';
import { applyRemote, clearLocal, enqueueAll, lastSeq, nextHlc, setLastSeq, setOnChange, setSyncUser, syncUser } from '../db/sync';
import type { RemoteRow } from '../domain/sync';
import { deleteCalendar, forgetCalendar } from './calendar';
import { disablePush } from './push';
import { sb } from './supabase';

export interface SyncStatus {
  email: string | null; // 로그인한 계정
  syncing: boolean;
  lastAt: number | null;
  error: string | null;
  pending: number;
}

let status: SyncStatus = { email: null, syncing: false, lastAt: null, error: null, pending: 0 };
const listeners = new Set<() => void>();
const emit = (p: Partial<SyncStatus>) => {
  status = { ...status, ...p };
  listeners.forEach((f) => f());
};
export const syncStatus = () => status;
export const subscribeSync = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

// 받은 행을 기기에 썼으면 화면을 다시 읽게 한다
export const REMOTE_EVENT = 'schedi-remote';

const PAGE = 1000;
let running = false;
let again = false;

async function pushAll() {
  for (;;) {
    const batch = await db.outbox.orderBy('seq').limit(500).toArray();
    if (!batch.length) return;
    const { error } = await sb.rpc('push_changes', { changes: batch.map(({ seq: _, ...c }) => c) });
    if (error) throw error;
    await db.outbox.bulkDelete(batch.map((c) => c.seq!));
  }
}

async function pullAll() {
  let last = lastSeq();
  let changed = false;
  for (;;) {
    const { data, error } = await sb.from('records').select('tbl,id,data,field_ts,deleted_ts,seq').gt('seq', last).order('seq').limit(PAGE);
    if (error) throw error;
    if (!data.length) break;
    await applyRemote(db, data as RemoteRow[]);
    last = data[data.length - 1].seq;
    setLastSeq(last);
    changed = true;
    if (data.length < PAGE) break;
  }
  if (changed) window.dispatchEvent(new Event(REMOTE_EVENT));
}

export async function syncNow() {
  if (!syncUser() || !navigator.onLine) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  emit({ syncing: true });
  try {
    const { data } = await sb.auth.getSession();
    if (data.session?.user.id !== syncUser()) throw new Error('signed out');
    // 받은 행을 쓰다 새로 올릴 것이 생기면(계정에 없던 키 등) 바로 한 번 더 올린다. 최대 3바퀴
    for (let round = 0; round < 3; round++) {
      again = false;
      await pushAll();
      await pullAll();
      if (!again && !(await db.outbox.count())) break;
    }
    emit({ lastAt: Date.now(), error: null });
  } catch (e) {
    emit({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    running = false;
    emit({ syncing: false, pending: await db.outbox.count() });
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
const later = (ms = 1500) => {
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
};

// 앱 시작 때 한 번. 쓰기 1.5초 뒤, 다시 보일 때, 온라인 복귀, 보이는 동안 1분마다
export function initSync() {
  setOnChange(() => {
    db.outbox.count().then((pending) => emit({ pending }));
    later();
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && later(0));
  window.addEventListener('online', () => later(0));
  setInterval(() => document.visibilityState === 'visible' && syncNow(), 60_000);
  sb.auth.onAuthStateChange((_e, session) => {
    emit({ email: session?.user.email ?? null });
  });
  uploadKeyOnce().catch(() => {});
  later(0);
}

// ADR-0069 이전에 로그인한 기기: 기기에만 있던 Gemini 키를 한 번 계정에 올린다
async function uploadKeyOnce() {
  const flag = 'schedi.sync.keyUploaded';
  try {
    if (!syncUser() || localStorage.getItem(flag)) return;
    localStorage.setItem(flag, '1');
  } catch {
    return;
  }
  const key = (await db.settings.get('app'))?.geminiApiKey;
  if (key) await db.outbox.add({ tbl: 'settings', id: 'app', hlc: nextHlc(), set: { geminiApiKey: key } });
}

const hasLocalData = async () => (await db.habits.count()) + (await db.logs.count()) > 0;

// 로그인 직후. 기기·서버 둘 다 데이터가 있으면 'ask'를 돌려주고, 사용자가 고르면 startSync(choice).
// 로그인 버튼과 계정 구역의 재확인이 동시에 부를 수 있어 한 번만 돌린다
let signingIn: Promise<'ok' | 'ask'> | undefined;
export function afterSignIn(session: Session): Promise<'ok' | 'ask'> {
  return (signingIn ??= firstSync(session).finally(() => {
    signingIn = undefined;
  }));
}

async function firstSync(session: Session): Promise<'ok' | 'ask'> {
  if (syncUser() === session.user.id) return 'ok';
  const { count, error } = await sb.from('records').select('id', { count: 'exact', head: true });
  if (error) throw error;
  const local = await hasLocalData();
  if (local && count) return 'ask';
  await startSync(session.user.id, local ? 'merge' : 'server');
  return 'ok';
}

// merge = 기기 데이터를 올리고 서버 것과 합친다, server = 기기 데이터를 지우고 서버 것만
export async function startSync(userId: string, choice: 'merge' | 'server') {
  setLastSeq(0);
  const key = (await db.settings.get('app'))?.geminiApiKey;
  if (choice === 'server') await clearLocal(db);
  setSyncUser(userId);
  if (choice === 'merge') await enqueueAll(db);
  await syncNow();
  // 계정에 키가 없고 이 기기에 있었으면 그 키를 계정에 남긴다 (ADR-0069)
  if (key && !(await db.settings.get('app'))?.geminiApiKey) {
    const cur = await db.settings.get('app');
    await db.settings.put({ ...(cur ?? { id: 'app' }), geminiApiKey: key } as never);
  }
  window.dispatchEvent(new Event(REMOTE_EVENT));
}

export async function signInWithGoogle(idToken: string, nonce: string) {
  const { data, error } = await sb.auth.signInWithIdToken({ provider: 'google', token: idToken, nonce });
  if (error) throw error;
  return afterSignIn(data.session);
}

// 로그아웃하면 기기 데이터를 지운다 (다음 사람이 보지 못하게)
export async function signOut() {
  // 이 기기의 알림·캘린더 피드도 끈다. 지운 계정의 일정이 계속 오지 않게
  const s = await db.settings.get('app');
  if (s?.pushDeviceId) await disablePush(s.pushDeviceId).catch(() => {});
  if (s?.calendarToken) await deleteCalendar(s.calendarToken).catch(() => {});
  forgetCalendar(); // 다음 사람이 켰을 때 앞사람 캘린더 주소를 이어 쓰지 않게
  setSyncUser(null);
  setLastSeq(null);
  await clearLocal(db);
  await sb.auth.signOut({ scope: 'local' });
  emit({ email: null, pending: 0, lastAt: null, error: null });
  window.dispatchEvent(new Event(REMOTE_EVENT));
}

export async function deleteAccount() {
  const { error } = await sb.rpc('delete_me');
  if (error) throw error;
  await signOut();
}
