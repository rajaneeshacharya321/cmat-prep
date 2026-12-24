-- A student sees what happened to the questions they reported (BACKLOG T-034).
--
-- list_my_question_reports() returns the caller's 50 newest reports, newest first:
--   {items: [{id, kind, note, status, createdAt, handledAt, stem}]}
-- status is open, seen, fixed or rejected. stem is the question's text, or null when
-- no test the caller has an attempt on holds the question any more. Only the
-- stem: never options, a key, another student or the editor's queue.
--   not_signed_in   nobody is signed in
--
-- Safe to run again. It creates no tables.

create or replace function public.list_my_question_reports()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  select jsonb_build_object(
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'note', r.note, 'status', r.status,
      'createdAt', r.created_at, 'handledAt', r.handled_at, 'stem', s.stem
    ) order by r.created_at desc, r.id), '[]'::jsonb)
  )
  into result
  from (
    select * from public.question_reports
    where user_id = uid
    order by created_at desc, id
    limit 50
  ) r
  left join lateral (
    select q.stem
    from public.attempts a
    join public.test_questions q on q.test_id = a.test_id
    where a.user_id = uid and q.question_id = r.question_id
    -- the attempt the report was sent from first, then the newest
    order by (a.id = r.attempt_id) desc nulls last, a.started_at desc
    limit 1
  ) s on true;

  return result;
end $$;

revoke all on function public.list_my_question_reports()
  from public, anon, authenticated;
grant execute on function public.list_my_question_reports() to authenticated;
