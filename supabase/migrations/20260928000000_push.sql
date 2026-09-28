-- 푸시 알림 서버 스키마 (ADR-0012). Supabase 프로젝트 habitty-push에 적용됨
-- 비밀값(VAPID 비공개 키, cron_secret)은 여기 넣지 않는다. push_config에 직접 넣는다

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.push_config (
  key text primary key,
  value text not null
);

create table public.push_devices (
  device_id uuid primary key,
  subscription jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.push_reminders (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.push_devices(device_id) on delete cascade,
  habit_id text not null,
  fire_at timestamptz not null,
  title text not null,
  body text not null,
  sent_at timestamptz,
  error text
);
create index push_reminders_due on public.push_reminders (fire_at) where sent_at is null;
create index push_reminders_device on public.push_reminders (device_id);

-- 정책 없이 RLS만 켠다: Edge Function(서비스 롤)만 접근
alter table public.push_config enable row level security;
alter table public.push_devices enable row level security;
alter table public.push_reminders enable row level security;
revoke all on public.push_config, public.push_devices, public.push_reminders from anon, authenticated;

-- 5분마다 발송 함수 호출
select cron.schedule(
  'push-send-every-5min',
  '*/5 * * * *',
  $$ select net.http_post(
       url := 'https://srxaxmpiwbivtaoybkib.supabase.co/functions/v1/push-send',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select value from public.push_config where key = 'cron_secret')),
       body := '{}'::jsonb,
       timeout_milliseconds := 30000
     ) $$
);
