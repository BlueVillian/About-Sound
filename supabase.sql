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
