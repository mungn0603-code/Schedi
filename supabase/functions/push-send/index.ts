// pg_cron이 5분마다 호출. 발송 시각이 지난 알림을 Web Push로 보낸다 (ADR-0012)
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const LATE_LIMIT_MS = 30 * 60_000; // 이보다 늦은 알림은 버린다 (서버 중단 후 몰아서 보내지 않음)
const KEEP_MS = 24 * 3600_000;

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  const { data: cfg } = await sb.from('push_config').select('key, value');
  const c = Object.fromEntries((cfg ?? []).map((r) => [r.key, r.value]));
  if (!c.cron_secret || req.headers.get('x-cron-secret') !== c.cron_secret) return new Response('forbidden', { status: 403 });
  webpush.setVapidDetails(c.vapid_subject, c.vapid_public, c.vapid_private);

  const now = Date.now();
  const { data: due, error } = await sb
    .from('push_reminders')
    .select('id, habit_id, title, body, device_id, push_devices(subscription)')
    .is('sent_at', null)
    .lte('fire_at', new Date(now).toISOString())
    .gte('fire_at', new Date(now - LATE_LIMIT_MS).toISOString())
    .limit(200);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  let sent = 0;
  let failed = 0;
  for (const r of due ?? []) {
    const sub = (r.push_devices as unknown as { subscription: webpush.PushSubscription } | null)?.subscription;
    let err: string | null = null;
    try {
      if (!sub) throw new Error('no device');
      await webpush.sendNotification(sub, JSON.stringify({ title: r.title, body: r.body, tag: r.habit_id }), { TTL: 3600 });
      sent++;
    } catch (e) {
      failed++;
      const code = (e as { statusCode?: number }).statusCode;
      err = `${code ?? ''} ${(e as Error).message}`.slice(0, 300);
      // 구독이 만료·해지되면 기기를 지운다 (알림 목록도 함께 삭제)
      if (code === 404 || code === 410) {
        await sb.from('push_devices').delete().eq('device_id', r.device_id);
        continue;
      }
    }
    await sb.from('push_reminders').update({ sent_at: new Date().toISOString(), error: err }).eq('id', r.id);
  }
  // 오래된 행 정리 (보낸 것, 제때 못 보낸 것)
  await sb.from('push_reminders').delete().lt('fire_at', new Date(now - KEEP_MS).toISOString());

  return new Response(JSON.stringify({ sent, failed }), { headers: { 'Content-Type': 'application/json' } });
});
