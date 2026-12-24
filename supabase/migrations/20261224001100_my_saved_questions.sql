-- The text of a student's saved questions (queue task t242). list_my_bookmarks gives
-- ids only; this gives the question, answer and explanation for those ids.
--
-- A question is shown only when it is one of the caller's bookmarks AND sat in an
-- attempt the caller has finished, and it is left out while it sits in an attempt
-- still open, so this never hands out the key of a test being taken. The newest
-- finished attempt's version is used.
--   not_signed_in   nobody is signed in
--   bad_input       p_ids null, empty, or more than 100
-- Returns {items}. An id that does not qualify is simply not in the list.
--
-- Safe to run again. It creates no tables.

create or replace function public.list_my_saved_questions(p_ids text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) not between 1 and 100 then
    raise exception 'bad_input';
  end if;

  with latest as (
    select distinct on (q.question_id)
      q.question_id, q.stem, q.options, q.kind, q.unit,
      k.correct, k.correct_number, k.explanation
    from public.attempts a
    join public.test_questions q on q.test_id = a.test_id
    join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
    join public.bookmarks b on b.user_id = a.user_id and b.question_id = q.question_id
    where a.user_id = uid and a.status <> 'in_progress' and q.question_id = any (p_ids)
      and not exists (
        select 1
        from public.attempts o
        join public.test_questions oq on oq.test_id = o.test_id
        where o.user_id = uid and o.status = 'in_progress' and oq.question_id = q.question_id
      )
    order by q.question_id, a.submitted_at desc, a.id
  )
  select jsonb_build_object('items', coalesce(jsonb_agg(jsonb_build_object(
    'questionId', question_id, 'stem', stem, 'options', options, 'kind', kind, 'unit', unit,
    'correct', correct, 'correctNumber', correct_number, 'explanation', explanation
  ) order by question_id), '[]'::jsonb))
  into result
  from latest;

  return result;
end $$;

-- Postgres lets everyone run a new function by default: close it, then open it to
-- signed-in students only.
revoke all on function public.list_my_saved_questions(text[])
  from public, anon, authenticated;
grant execute on function public.list_my_saved_questions(text[]) to authenticated;
