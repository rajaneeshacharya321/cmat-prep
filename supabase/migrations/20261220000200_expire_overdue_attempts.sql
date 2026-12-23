-- Close and grade attempts that nobody came back to (queue task t41).
--
-- An open attempt whose time has run out is graded the next time its owner starts,
-- reads, saves to or submits it (attempt_finish, called from those four functions).
-- A student who simply closes the tab and never returns left the row 'in_progress'
-- for ever, so lists and statistics would count it as still running. This function
-- closes those rows: it hands each overdue attempt to attempt_finish, which does the
-- grading, marks it 'expired' and stamps submitted_at with the deadline.
--
-- Only the server may run it (a scheduled job with the service role). No browser
-- role can: a student already gets the same result through the four functions, and
-- running it for everyone is not a student's job. It reads no keys out of the
-- database and returns only how many attempts it closed.
--
-- p_grace is the time after the deadline that save_answers still accepts a save
-- (five seconds), so a save already on its way is never graded away from under it.
-- p_limit keeps one call short; run it again until it returns 0.
--
-- Safe to run again.

create or replace function public.expire_overdue_attempts(
  p_limit integer default 500,
  p_grace interval default interval '5 seconds'
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  n integer := 0;
begin
  if p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception 'bad_input';
  end if;
  if p_grace is null or p_grace < interval '0 seconds' or p_grace > interval '1 hour' then
    raise exception 'bad_input';
  end if;

  for r in
    select id from public.attempts
    where status = 'in_progress' and ends_at + p_grace < now()
    order by ends_at
    limit p_limit
    for update skip locked
  loop
    perform public.attempt_finish(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Postgres lets everyone run a new function by default: close it for all, then open
-- it to the service role where that role exists (it does on Supabase).
revoke all on function public.expire_overdue_attempts(integer, interval)
  from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.expire_overdue_attempts(integer, interval) to service_role;
  end if;
end $$;
