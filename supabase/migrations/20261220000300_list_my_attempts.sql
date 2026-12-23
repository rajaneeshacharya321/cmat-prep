-- A student's own attempt history (queue task t40, plan in docs/BACKEND-HISTORY.md).
--
-- Until now a student could start, save, submit and open one attempt by its id, but
-- nothing listed the attempts they had made. list_my_attempts gives a page of them,
-- newest first: which test, whether it is open, over or expired, when it started and
-- ended, the score and the number of questions. It returns nothing else. No question,
-- no answer and no key leaves through here; the full review of one attempt stays with
-- get_attempt, which already holds back the keys until the attempt is over.
--
-- Only the caller's own rows are read (user_id = auth.uid()). p_limit is 1 to 100.
-- p_before is the "next" value of the previous page: the start time of the last
-- attempt shown, as UTC text. "next" is null when there are no older attempts.
-- An open attempt has score and total null, because nothing has been graded yet.
--
-- Safe to run again.

create or replace function public.list_my_attempts(
  p_limit integer default 20,
  p_before timestamptz default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  items jsonb;
  more boolean;
  oldest timestamptz;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'bad_input';
  end if;

  with page as (
    select
      a.id,
      t.slug,
      t.title,
      a.status,
      a.started_at,
      a.submitted_at,
      a.score,
      case when a.status = 'in_progress' then null
        else coalesce(a.correct_count, 0) + coalesce(a.wrong_count, 0) + coalesce(a.blank_count, 0)
      end as total,
      row_number() over (order by a.started_at desc, a.id desc) as rn
    from public.attempts a
    join public.tests t on t.id = a.test_id
    where a.user_id = uid
      and (p_before is null or a.started_at < p_before)
    order by a.started_at desc, a.id desc
    limit p_limit + 1
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'test', slug,
      'title', title,
      'status', status,
      'startedAt', started_at,
      'submittedAt', submitted_at,
      'score', score,
      'total', total
    ) order by rn) filter (where rn <= p_limit), '[]'::jsonb),
    count(*) > p_limit,
    min(started_at) filter (where rn <= p_limit)
  into items, more, oldest
  from page;

  return jsonb_build_object(
    'items', items,
    'next', case when more
      then to_char(oldest at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
      else null end
  );
end $$;

-- Postgres lets everyone run a new function by default: close it, then open it to
-- signed-in students only.
revoke all on function public.list_my_attempts(integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.list_my_attempts(integer, timestamptz)
  to authenticated;
