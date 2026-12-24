-- My missed questions (T-072, queue task t226): what a student got wrong or left blank
-- in tests they have finished, with the answer and explanation, newest first.
--
-- A question counts by the LATEST finished attempt that held it: answer it right later
-- and it leaves the list. A question that also sits in an attempt the student has open
-- is left out, so this never hands out the key of a test being taken. Nothing is stored:
-- the list is worked out from the attempts, so export and delete need no change.
--
-- An open attempt whose time has run out is graded first, as every other read does.
--   not_signed_in   nobody is signed in
--   bad_input       p_limit not 1..50 or p_offset not 0..5000
-- Returns {items, total}: total is the whole list, not only this page.
--
-- Safe to run again. It creates no tables.

create or replace function public.list_my_mistakes(
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50
     or p_offset is null or p_offset < 0 or p_offset > 5000 then
    raise exception 'bad_input';
  end if;

  perform public.attempt_finish(a.id)
  from public.attempts a
  where a.user_id = uid and a.status = 'in_progress' and now() > a.ends_at + interval '5 seconds';

  with latest as (
    select distinct on (q.question_id)
      q.question_id, q.section, q.stem, q.options, q.kind, q.unit,
      k.correct, k.correct_number, k.tolerance, k.explanation,
      ans.chosen, ans.chosen_number, a.submitted_at,
      case
        when ans.chosen is null and ans.chosen_number is null then 'blank'
        when k.correct is not null and ans.chosen = k.correct then 'right'
        when k.correct_number is not null and ans.chosen_number is not null
          and abs(ans.chosen_number - k.correct_number) <= k.tolerance then 'right'
        else 'wrong'
      end as outcome
    from public.attempts a
    join public.test_questions q on q.test_id = a.test_id
    join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
    left join public.attempt_answers ans on ans.attempt_id = a.id and ans.position = q.position
    where a.user_id = uid and a.status <> 'in_progress'
    order by q.question_id, a.submitted_at desc, a.id
  ),
  missed as (
    select l.*, row_number() over (order by l.submitted_at desc, l.question_id) as rn
    from latest l
    where l.outcome <> 'right'
      and not exists (
        select 1
        from public.attempts o
        join public.test_questions oq on oq.test_id = o.test_id
        where o.user_id = uid and o.status = 'in_progress' and oq.question_id = l.question_id
      )
  )
  select jsonb_build_object(
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'questionId', question_id, 'section', section, 'stem', stem, 'options', options,
      'kind', kind, 'unit', unit,
      'chosen', chosen, 'number', chosen_number,
      'correct', correct, 'correctNumber', correct_number, 'explanation', explanation,
      'outcome', outcome, 'missedAt', submitted_at
    ) order by rn) filter (where rn > p_offset and rn <= p_offset + p_limit), '[]'::jsonb),
    'total', count(*)
  )
  into result
  from missed;

  return result;
end $$;

-- Postgres lets everyone run a new function by default: close it, then open it to
-- signed-in students only.
revoke all on function public.list_my_mistakes(integer, integer)
  from public, anon, authenticated;
grant execute on function public.list_my_mistakes(integer, integer) to authenticated;
