-- At most 50 new attempts per student in any 24 hours (T-170).
--
-- The site's routes limit starts, but a signed-in student can call start_attempt
-- on Supabase directly with the public key, past every route. Starting and handing
-- in over and over would fill the table (and the free database) without end. Every
-- other table a student can grow already has a cap: sheets, bookmarks, consents,
-- reports. Carrying on with an open attempt is not a new one and is never refused.
--
-- Safe to run again. It does not touch rows.
create or replace function public.attempts_cap()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.attempts a
      where a.user_id = new.user_id and a.started_at > now() - interval '24 hours') >= 50 then
    raise exception 'too_many_attempts' using errcode = '23514';
  end if;
  return new;
end $$;

-- A trigger function needs no one to be allowed to call it: the trigger fires it.
revoke all on function public.attempts_cap() from public, anon, authenticated;

drop trigger if exists attempts_cap on public.attempts;
create trigger attempts_cap before insert on public.attempts
  for each row execute function public.attempts_cap();
