-- Score per section of a finished attempt (queue task t47, notes in
-- docs/BACKEND-SECTIONS.md).
--
-- Grading already counts right, wrong and blank answers per section and keeps the
-- counts in attempts.sections when an attempt is over (attempt_finish). This reads
-- them back for the dashboard's "weakest section": for each section its question
-- total, how many were answered, right, wrong and blank, and the marks the section
-- earned (right * marks_per_correct - wrong * marks_lost_per_wrong, with the marks
-- copied into the attempt when it started, so the sections add up to the attempt's
-- score). Sections come in the order their first question appears in the test.
--
-- Only the owner of an attempt that is over may call it. An attempt still in
-- progress is refused with not_finished, so nothing of the grading is visible while
-- the test can still be changed. Another student's attempt, or an id that does not
-- exist, gives not_found. No answer key, explanation or question leaves through
-- here: only counts and marks.
--
-- Safe to run again.

create or replace function public.attempt_section_scores(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  a public.attempts;
  out jsonb;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select * into a from public.attempts where id = p_id and user_id = uid;
  if not found then raise exception 'not_found'; end if;
  if a.status = 'in_progress' then raise exception 'not_finished'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'section', s.key,
      'total', (s.value ->> 'total')::integer,
      'answered', (s.value ->> 'correct')::integer + (s.value ->> 'wrong')::integer,
      'correct', (s.value ->> 'correct')::integer,
      'wrong', (s.value ->> 'wrong')::integer,
      'blank', (s.value ->> 'blank')::integer,
      'marks', (s.value ->> 'correct')::integer * a.marks_per_correct
             - (s.value ->> 'wrong')::integer * a.marks_lost_per_wrong
    ) order by f.first_position nulls last, s.key), '[]'::jsonb)
  into out
  from jsonb_each(coalesce(a.sections, '{}'::jsonb)) s
  left join (
    select q.section, min(q.position) as first_position
    from public.test_questions q
    where q.test_id = a.test_id
    group by q.section
  ) f on f.section = s.key;

  return out;
end $$;

-- Postgres lets everyone run a new function by default: close it, then open it to
-- signed-in students only.
revoke all on function public.attempt_section_scores(uuid)
  from public, anon, authenticated;
grant execute on function public.attempt_section_scores(uuid) to authenticated;
