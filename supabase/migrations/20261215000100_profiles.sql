-- One row per signed-in student for the few settings that should follow them
-- between devices. Today that is the exam date they typed (web/src/lib/exam-date.ts).
-- exam_date_at is when they last changed it, in milliseconds, so the newer of
-- this browser's copy and the account's copy wins.
--
-- Run once in the Supabase SQL editor after the sheets migration.

create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  exam_date date,
  exam_date_at bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: read own"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "profiles: add own"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "profiles: change own"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "profiles: delete own"
  on public.profiles for delete to authenticated
  using ((select auth.uid()) = user_id);
