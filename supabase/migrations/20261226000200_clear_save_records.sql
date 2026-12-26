-- The expiry job also clears the save records of tests finished over three days
-- ago, so they do not fill the database. Safe to run again.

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
  -- Save records only make a retried save safe while a test is open. Three days
  -- after it ends they are dead weight; the answers themselves stay.
  delete from public.attempt_answer_operations o
  using public.attempts a
  where a.id = o.attempt_id and a.status <> 'in_progress'
    and a.submitted_at < now() - interval '3 days';
  return n;
end $$;
