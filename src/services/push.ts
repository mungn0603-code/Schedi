import type { ReminderRow } from '../domain/reminders';

// 공개값. 비공개 키는 Supabase push_config에만 있다 (ADR-0012)
const SYNC_URL = 'https://srxaxmpiwbivtaoybkib.supabase.co/functions/v1/push-sync';
const VAPID_PUBLIC = 'BAj5R6qDAZ0uk--WJGFiLO1E0VxZPnQg0dHTyLJbX-YyArrrMW_HOQEurYOyafxu3rkpmpvV1lJfmWKxo3hHIUE';

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const keyBytes = (b64url: string) => {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function subscription(create: boolean) {
  const reg = await navigator.serviceWorker.ready;
  const cur = await reg.pushManager.getSubscription();
  if (cur || !create) return cur;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) });
}

// 사용자 동작(버튼) 안에서 불러야 iOS가 권한 창을 띄운다
export async function enablePush(): Promise<string> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('denied');
  await subscription(true);
  return crypto.randomUUID();
}

export async function disablePush(deviceId: string) {
  await (await subscription(false))?.unsubscribe();
  await fetch(SYNC_URL, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device_id: deviceId }) });
}

export async function syncPush(deviceId: string, reminders: ReminderRow[]) {
  const sub = await subscription(false);
  if (!sub) return false;
  const res = await fetch(SYNC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ device_id: deviceId, subscription: sub.toJSON(), reminders }),
  });
  return res.ok;
}
