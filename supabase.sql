-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 Run 을 누르세요.
-- 누구나 댓글을 읽고 쓸 수 있지만, 수정·삭제는 대시보드(관리자)에서만 가능합니다.

create table if not exists public.comments (
  id          bigint generated always as identity primary key,
  track_id    text        not null check (char_length(track_id) between 1 and 64),
  name        text        not null check (char_length(btrim(name)) between 1 and 30),
  body        text        not null check (char_length(btrim(body)) between 1 and 1000),
  created_at  timestamptz not null default now()
);

create index if not exists comments_track_created_idx
  on public.comments (track_id, created_at desc);

alter table public.comments enable row level security;

drop policy if exists "comments are public" on public.comments;
create policy "comments are public"
  on public.comments for select
  to anon, authenticated
  using (true);

drop policy if exists "anyone can comment" on public.comments;
create policy "anyone can comment"
  on public.comments for insert
  to anon, authenticated
  with check (true);

grant select, insert on public.comments to anon, authenticated;


-- ---------------------------------------------------------------
-- 음악 제작 / 분석 신청서
-- 누구나 제출(insert)만 할 수 있고, 조회는 대시보드(관리자)에서만 가능합니다.
-- 신청자 이메일이 들어 있으므로 select 정책을 만들지 마세요.
-- ---------------------------------------------------------------

create table if not exists public.requests (
  id              bigint generated always as identity primary key,
  type            text        not null check (type in ('production', 'analysis')),
  subject         text        not null check (char_length(btrim(subject)) between 1 and 120),
  requester_name  text        not null check (char_length(btrim(requester_name)) between 1 and 60),
  email           text        not null check (char_length(email) <= 200 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  artist_id       text        check (artist_id is null or char_length(artist_id) <= 64),
  youtube_urls    text[]      not null default '{}' check (cardinality(youtube_urls) <= 5),
  message         text        not null check (char_length(btrim(message)) between 1 and 3000),
  deadline        date,
  status          text        not null default 'new' check (status in ('new', 'in_progress', 'done', 'rejected')),
  admin_note      text,
  created_at      timestamptz not null default now()
);

create index if not exists requests_created_idx on public.requests (created_at desc);

alter table public.requests enable row level security;

drop policy if exists "anyone can submit a request" on public.requests;
create policy "anyone can submit a request"
  on public.requests for insert
  to anon, authenticated
  with check (status = 'new' and admin_note is null);

grant insert on public.requests to anon, authenticated;
