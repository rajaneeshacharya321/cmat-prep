-- Sheets a signed-in student has handed in, so they follow the account instead of
-- staying in one browser. A sheet is the same record the desk keeps locally
-- (web/src/lib/desk.ts); at_ms is its Sheet.at, the moment it was handed in.
--
-- Run this in the Supabase SQL editor (or `supabase db push`). Running it again
-- is safe: the table is only made when it is missing, and the policies are put
-- back as written here. Nothing in the site needs it until accounts are switched
-- on.

create table if not exists public.sheets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  at_ms bigint not null,
  score integer not null check (score >= 0),
  total integer not null check (total >= 0),
  weakest text,
  answered integer check (answered >= 0),
  parts jsonb,
  name text,
  created_at timestamptz not null default now(),
  -- one row per sheet, so sending the same sheet twice changes nothing
  unique (user_id, at_ms)
);

alter table public.sheets enable row level security;

-- Each person reads, adds and removes only their own rows. There is no update
-- policy: a handed-in sheet does not change. A policy cannot be created twice, so
-- each one is dropped first. With row level security on, a missing policy refuses
-- access; it never opens it.
drop policy if exists "sheets: read own" on public.sheets;
create policy "sheets: read own"
  on public.sheets for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "sheets: add own" on public.sheets;
create policy "sheets: add own"
  on public.sheets for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "sheets: delete own" on public.sheets;
create policy "sheets: delete own"
  on public.sheets for delete to authenticated
  using ((select auth.uid()) = user_id);
