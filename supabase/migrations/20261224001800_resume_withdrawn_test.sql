-- A student who already started a test can get back into it after the editor
-- withdraws it (t512). save_answers and submit already work on such an attempt;
-- only start_attempt, which a reload calls, answered not_found. Withdrawing still
-- stops every new start. Same function as 20261224001200 otherwise.
--
-- Safe to run again. It creates no tables.

create or replace function public.start_attempt(p_slug text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t public.tests;
  a public.attempts;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select * into t from public.tests where slug = p_slug;
  if not found then raise exception 'not_found'; end if;

  select * into a from public.attempts
    where user_id = uid and test_id = t.id and status = 'in_progress';
  if found then
    if now() <= a.ends_at then return public.attempt_view(a.id); end if;
    perform public.attempt_finish(a.id);
    -- no new start on a withdrawn test: show the one that just ran out
    if not t.published then return public.attempt_view(a.id); end if;
  end if;
  if not t.published then raise exception 'not_found'; end if;

  insert into public.attempts (
    user_id, test_id, ends_at, marks_per_correct, marks_lost_per_wrong, timing_enabled
  ) values (
    uid, t.id, now() + make_interval(mins => t.duration_minutes),
    t.marks_per_correct, t.marks_lost_per_wrong, true
  )
  on conflict (user_id, test_id) where status = 'in_progress' do nothing;
  select * into a from public.attempts
    where user_id = uid and test_id = t.id and status = 'in_progress';
  return public.attempt_view(a.id);
end $$;

revoke all on function public.start_attempt(text) from public, anon, authenticated;
grant execute on function public.start_attempt(text) to authenticated;
