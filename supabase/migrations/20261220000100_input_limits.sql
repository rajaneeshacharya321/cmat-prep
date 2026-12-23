-- Server-side limits on what a browser may store in sheets and profiles
-- (docs/BACKEND.md box 14, tests in web/src/lib/input-limits-db.test.ts).
--
-- Row level security decides WHOSE rows a student may touch. It says nothing about
-- WHAT they write, and the browser is not trusted: anyone can call the Supabase API
-- with their own session and send any number, any text of any length, or as many
-- rows as they like. These limits are loose enough for everything the app writes
-- today (web/src/lib/desk.ts, sheet-sync.ts, profile-sync-client.ts) and tight
-- enough that one account cannot fill the database.
--
-- The constraints are added NOT VALID: rows already stored are not re-checked, so
-- this cannot fail on old data, but every new or changed row is held to them.
--
-- Safe to run again.

do $$
begin
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.sheets'::regclass and conname = 'sheets_score_within_total') then
    alter table public.sheets add constraint sheets_score_within_total
      check (score <= total) not valid;
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.sheets'::regclass and conname = 'sheets_total_cap') then
    alter table public.sheets add constraint sheets_total_cap
      check (total <= 1000) not valid;
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.sheets'::regclass and conname = 'sheets_answered_within_total') then
    alter table public.sheets add constraint sheets_answered_within_total
      check (answered is null or answered <= total) not valid;
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.sheets'::regclass and conname = 'sheets_text_caps') then
    alter table public.sheets add constraint sheets_text_caps
      check (char_length(name) <= 120 and char_length(weakest) <= 120) not valid;
  end if;
  -- A sheet's parts are one entry per category (a handful today).
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.sheets'::regclass and conname = 'sheets_parts_shape') then
    alter table public.sheets add constraint sheets_parts_shape
      check (parts is null or (jsonb_typeof(parts) = 'array'
        and jsonb_array_length(parts) <= 50
        and octet_length(parts::text) <= 8000)) not valid;
  end if;
  -- Milliseconds since 1970; the upper bound is the year 2100.
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.sheets'::regclass and conname = 'sheets_at_ms_range') then
    alter table public.sheets add constraint sheets_at_ms_range
      check (at_ms between 0 and 4102444800000) not valid;
  end if;

  if not exists (select 1 from pg_constraint
      where conrelid = 'public.profiles'::regclass and conname = 'profiles_exam_date_range') then
    alter table public.profiles add constraint profiles_exam_date_range
      check (exam_date is null or exam_date between date '2020-01-01' and date '2099-12-31') not valid;
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.profiles'::regclass and conname = 'profiles_exam_date_at_range') then
    alter table public.profiles add constraint profiles_exam_date_at_range
      check (exam_date_at between 0 and 4102444800000) not valid;
  end if;
end $$;

-- At most 1000 sheets per student. The browser keeps 100 and the desk reads the
-- newest 100, so this only stops an account that is stuffing the table. A sheet that
-- is already stored does not count again: sending it a second time stays the no-op
-- the sync relies on (insert ... on conflict do nothing).
create or replace function public.sheets_cap()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.sheets s where s.user_id = new.user_id and s.at_ms = new.at_ms) then
    return new;
  end if;
  if (select count(*) from public.sheets s where s.user_id = new.user_id) >= 1000 then
    raise exception 'too_many_sheets' using errcode = '23514';
  end if;
  return new;
end $$;

-- A trigger function needs no one to be allowed to call it: the trigger fires it.
revoke all on function public.sheets_cap() from public, anon, authenticated;

drop trigger if exists sheets_cap on public.sheets;
create trigger sheets_cap before insert on public.sheets
  for each row execute function public.sheets_cap();
