-- 캘린더 구독 피드 (ADR-0053). 앱이 만든 .ics를 토큰별로 한 행에 통째로 저장
create table public.calendar_feeds (
  token uuid primary key,
  ics text not null,
  updated_at timestamptz not null default now()
);

-- 정책 없이 RLS만 켠다: Edge Function(서비스 롤)만 접근
alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from anon, authenticated;
