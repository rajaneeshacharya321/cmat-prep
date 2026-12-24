-- A test holding an expired question cannot be started (T-215, owner's choice).
--
-- General-awareness questions have a last day on which they are still right.
-- content:seed writes it into test_questions.valid_until. From the day after, in
-- Nepal time, no new attempt is made for that test: the question has to be
-- replaced first. Carrying on with an attempt that is already open is not a new
-- one and is not refused, and finished attempts stay readable.
--
-- Safe to run again. It does not touch rows. Tests seeded before this file have no
-- dates: seed them again under a new slug to cover them.
alter table public.test_questions add column if not exists valid_until date;

create or replace function public.attempts_not_expired()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.test_questions q
    where q.test_id = new.test_id
      and q.valid_until < (now() at time zone 'Asia/Kathmandu')::date
  ) then
    raise exception 'test_expired' using errcode = '23514';
  end if;
  return new;
end $$;

-- A trigger function needs no one to be allowed to call it: the trigger fires it.
revoke all on function public.attempts_not_expired() from public, anon, authenticated;

drop trigger if exists attempts_not_expired on public.attempts;
create trigger attempts_not_expired before insert on public.attempts
  for each row execute function public.attempts_not_expired();
