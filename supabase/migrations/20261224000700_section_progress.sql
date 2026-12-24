-- How a student does in each section, over finished tests (T-071, queue task t234).
--
-- Adds up the counts attempt_finish already keeps in attempts.sections: over every
-- finished attempt, and over the latest five, so a change shows. Counts only: no
-- question, answer or key, and nothing is stored.
--
-- An open attempt whose time has run out is graded first, as every other read does.
--   not_signed_in   nobody is signed in
-- Returns {attempts, sections: [{section, total, correct, wrong, blank,
-- recentTotal, recentCorrect}]}, sections by name. A section in none of the latest
-- five has recentTotal 0.
--
-- Safe to run again. It creates no tables.

create or replace function public.my_section_progress()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  perform public.attempt_finish(a.id)
  from public.attempts a
  where a.user_id = uid and a.status = 'in_progress' and now() > a.ends_at + interval '5 seconds';

  with done as (
    select a.sections, row_number() over (order by a.submitted_at desc, a.id) as rn
    from public.attempts a
    where a.user_id = uid and a.status <> 'in_progress' and a.sections is not null
  ),
  parts as (
    select s.key as section, d.rn,
      (s.value ->> 'total')::int as total,
      (s.value ->> 'correct')::int as correct,
      (s.value ->> 'wrong')::int as wrong,
      (s.value ->> 'blank')::int as blank
    from done d, jsonb_each(d.sections) s
  ),
  summed as (
    select section,
      sum(total) as total, sum(correct) as correct, sum(wrong) as wrong, sum(blank) as blank,
      coalesce(sum(total) filter (where rn <= 5), 0) as recent_total,
      coalesce(sum(correct) filter (where rn <= 5), 0) as recent_correct
    from parts
    group by section
  )
  select jsonb_build_object(
    'attempts', (select count(*) from done),
    'sections', coalesce(jsonb_agg(jsonb_build_object(
      'section', section, 'total', total, 'correct', correct, 'wrong', wrong, 'blank', blank,
      'recentTotal', recent_total, 'recentCorrect', recent_correct
    ) order by section), '[]'::jsonb)
  )
  into result
  from summed;

  return result;
end $$;

-- Postgres lets everyone run a new function by default: close it, then open it to
-- signed-in students only.
revoke all on function public.my_section_progress() from public, anon, authenticated;
grant execute on function public.my_section_progress() to authenticated;
