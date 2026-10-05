-- 오프라인 우선 동기화 (ADR-0066). 사용자 데이터를 레코드 단위 jsonb로 한 테이블에 둔다
-- 병합 규칙은 src/domain/sync.ts mergeChange와 같다: 필드마다 HLC가 큰 쪽, 삭제보다 늦은 필드 변경은 되살림

create table public.records (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tbl text not null check (tbl in ('habits', 'plans', 'logs', 'dayMarks', 'groups', 'vacations', 'settings', 'events')),
  id text not null check (length(id) between 1 and 200),
  data jsonb not null default '{}',
  field_ts jsonb not null default '{}',
  deleted_ts text,
  seq bigint not null,
  primary key (user_id, tbl, id)
);
create sequence public.records_seq;
create index records_pull on public.records (user_id, seq);

-- 읽기만 RLS 정책으로 열고, 쓰기는 push_changes로만
alter table public.records enable row level security;
create policy "read own records" on public.records for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.records from anon, authenticated;
grant select on public.records to authenticated;

create function public.push_changes(changes jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  c jsonb;
  r public.records%rowtype;
  k text;
  v jsonb;
  h text;
  n integer := 0;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(changes) <> 'array' or jsonb_array_length(changes) > 500 then raise exception 'bad changes'; end if;
  -- 한 사용자의 쓰기를 줄 세운다: seq 순서 = 커밋 순서라야 내려받기가 행을 건너뛰지 않는다
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  for c in select * from jsonb_array_elements(changes) loop
    h := c->>'hlc';
    if h is null or length(h) > 80 or c->>'tbl' is null or c->>'id' is null then raise exception 'bad change'; end if;
    select * into r from public.records where user_id = uid and tbl = c->>'tbl' and id = c->>'id' for update;
    if not found then
      r := row(uid, c->>'tbl', c->>'id', '{}'::jsonb, '{}'::jsonb, null, 0);
    end if;
    if jsonb_typeof(c->'set') = 'object' then
      for k, v in select * from jsonb_each(c->'set') loop
        if r.field_ts ? k and (r.field_ts->>k) collate "C" >= h collate "C" then continue; end if;
        if jsonb_typeof(v) = 'null' then r.data := r.data - k; else r.data := jsonb_set(r.data, array[k], v); end if;
        r.field_ts := jsonb_set(r.field_ts, array[k], to_jsonb(h));
        if r.deleted_ts is not null and h collate "C" > r.deleted_ts collate "C" then r.deleted_ts := null; end if;
      end loop;
    end if;
    if c->'del' = 'true'::jsonb and (r.deleted_ts is null or h collate "C" > r.deleted_ts collate "C") then r.deleted_ts := h; end if;
    -- ponytail: 레코드 크기만 막는다. 사용자별 총량 한도는 남용이 보이면 추가
    if pg_column_size(r.data) > 200000 then raise exception 'record too large'; end if;
    r.seq := nextval('public.records_seq');
    insert into public.records values (r.*)
      on conflict (user_id, tbl, id) do update
      set data = excluded.data, field_ts = excluded.field_ts, deleted_ts = excluded.deleted_ts, seq = excluded.seq;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.push_changes(jsonb) from public, anon;
grant execute on function public.push_changes(jsonb) to authenticated;

-- 계정 삭제 (ADR-0065): auth.users를 지우면 records는 cascade로 함께 지워진다
create function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.delete_me() from public, anon;
grant execute on function public.delete_me() to authenticated;
