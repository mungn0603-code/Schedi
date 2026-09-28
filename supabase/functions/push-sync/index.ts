// 앱이 계산한 향후 알림 목록을 통째로 교체한다 (ADR-0012)
// POST   { device_id, subscription, reminders: [{ habit_id, fire_at, title, body }] }
// DELETE { device_id }  알림 끄기
// GET    상태 확인 (DB 조회 1회. 무료 프로젝트 일시중지 방지용 핑)
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_REMINDERS = 1000;
const HORIZON_MS = 15 * 24 * 3600_000;
const str = (x: unknown, max: number) => typeof x === 'string' && x.length > 0 && x.length <= max;

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method === 'GET') {
    const { error } = await sb.from('push_devices').select('device_id', { count: 'exact', head: true });
    return json({ ok: !error });
  }

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: 'json' }, 400);
  }
  const deviceId = b.device_id;
  if (typeof deviceId !== 'string' || !UUID.test(deviceId)) return json({ error: 'device_id' }, 400);

  if (req.method === 'DELETE') {
    await sb.from('push_devices').delete().eq('device_id', deviceId);
    return json({ ok: true });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  // 신뢰 경계: 형태·크기·시각 범위 검사
  const sub = b.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
  if (!sub || !str(sub.endpoint, 1000) || !(sub.endpoint as string).startsWith('https://') || !str(sub.keys?.p256dh, 200) || !str(sub.keys?.auth, 100))
    return json({ error: 'subscription' }, 400);
  const list = b.reminders;
  if (!Array.isArray(list) || list.length > MAX_REMINDERS) return json({ error: 'reminders' }, 400);
  const now = Date.now();
  const rows = [];
  for (const r of list) {
    const t = Date.parse(r?.fire_at);
    if (!str(r?.habit_id, 64) || !str(r?.title, 120) || !str(r?.body, 200) || !(t > now - 60_000 && t < now + HORIZON_MS))
      return json({ error: 'reminder' }, 400);
    rows.push({ device_id: deviceId, habit_id: r.habit_id, fire_at: new Date(t).toISOString(), title: r.title, body: r.body });
  }

  const up = await sb.from('push_devices').upsert({
    device_id: deviceId,
    subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys!.p256dh, auth: sub.keys!.auth } },
    updated_at: new Date().toISOString(),
  });
  if (up.error) return json({ error: 'device' }, 500);
  // ponytail: 삭제 후 삽입이 트랜잭션이 아니다. 중간 실패 시 다음 동기화가 다시 채운다
  await sb.from('push_reminders').delete().eq('device_id', deviceId).is('sent_at', null);
  if (rows.length) {
    const ins = await sb.from('push_reminders').insert(rows);
    if (ins.error) return json({ error: 'insert' }, 500);
  }
  return json({ ok: true, count: rows.length });
});
