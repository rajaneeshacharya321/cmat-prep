-- The review screen needs each question's id to save it (set_bookmark) or report it
-- (report_question). Sent with the keys, so only once the attempt is over. Everything
-- else is as in 20261219000000. create or replace keeps the function's grants.
create or replace function public.attempt_view(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id,
    'test', t.slug,
    'title', t.title,
    'status', a.status,
    'startedAt', a.started_at,
    'endsAt', a.ends_at,
    'serverNow', now(),
    'questions', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'position', q.position, 'section', q.section, 'stem', q.stem, 'options', q.options,
          'kind', q.kind, 'unit', q.unit,
          'chosen', ans.chosen, 'number', ans.chosen_number,
          'flagged', coalesce(ans.flagged, false), 'seq', coalesce(ans.client_seq, 0)
        ) || case when a.status = 'in_progress' then '{}'::jsonb
             else jsonb_build_object('questionId', q.question_id, 'correct', k.correct, 'correctNumber', k.correct_number,
               'tolerance', k.tolerance, 'explanation', k.explanation) end
        order by q.position), '[]'::jsonb)
      from public.test_questions q
      left join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
      left join public.attempt_answers ans on ans.attempt_id = a.id and ans.position = q.position
      where q.test_id = a.test_id
    ),
    'result', case when a.status = 'in_progress' then null else jsonb_build_object(
      'score', a.score, 'correct', a.correct_count, 'wrong', a.wrong_count,
      'blank', a.blank_count, 'sections', a.sections, 'submittedAt', a.submitted_at) end
  )
  from public.attempts a join public.tests t on t.id = a.test_id
  where a.id = p_id
$$;
