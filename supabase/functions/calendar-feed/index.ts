// 캘린더 구독 피드 (ADR-0053). .ics는 앱이 만들고, 서버는 저장·제공만 한다
// GET    ?token=  iPhone 캘린더가 구독해 읽는다. 없는 토큰은 빈 캘린더 (먼저 구독하고 나중에 채워져도 되게)
// POST   { token, ics }  통째로 교체
// DELETE { token }  끄기
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_ICS = 300_000;
const EMPTY = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Schedi//Schedi//KO\r\nX-WR-CALNAME:Schedi\r\nEND:VCALENDAR\r\n';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method === 'GET') {
    const token = new URL(req.url).searchParams.get('token') ?? '';
    if (!UUID.test(token)) return new Response('not found', { status: 404 });
    const { data } = await sb.from('calendar_feeds').select('ics').eq('token', token).maybeSingle();
    return new Response(data?.ics ?? EMPTY, {
      headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: 'json' }, 400);
  }
  const token = b.token;
  if (typeof token !== 'string' || !UUID.test(token)) return json({ error: 'token' }, 400);

  if (req.method === 'DELETE') {
    await sb.from('calendar_feeds').delete().eq('token', token);
    return json({ ok: true });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  // 신뢰 경계: 형태·크기 검사
  const ics = b.ics;
  if (typeof ics !== 'string' || ics.length > MAX_ICS || !ics.startsWith('BEGIN:VCALENDAR\r\n') || !ics.endsWith('END:VCALENDAR\r\n'))
    return json({ error: 'ics' }, 400);
  const up = await sb.from('calendar_feeds').upsert({ token, ics, updated_at: new Date().toISOString() });
  if (up.error) return json({ error: 'save' }, 500);
  return json({ ok: true });
});
