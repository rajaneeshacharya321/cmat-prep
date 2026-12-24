-- "Download my data" also gives the time spent on each question, which
-- 20261224001200 started to keep. Everything else is as in 20261224001000.
-- Safe to run again; create or replace keeps the function's grants.
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  return jsonb_build_object(
    'exportedAt', now(),
    'profile', (
      select jsonb_build_object(
        'examDate', p.exam_date,
        'examDateAt', p.exam_date_at,
        'program', p.program,
        'dailyMinutes', p.daily_minutes,
        'updatedAt', p.updated_at)
      from public.profiles p
      where p.user_id = uid
    ),
    'sheets', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id,
        'atMs', s.at_ms,
        'score', s.score,
        'total', s.total,
        'answered', s.answered,
        'weakest', s.weakest,
        'parts', s.parts,
        'name', s.name,
        'createdAt', s.created_at
      ) order by s.at_ms, s.id), '[]'::jsonb)
      from public.sheets s
      where s.user_id = uid
    ),
    'attempts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id,
        'test', t.slug,
        'title', t.title,
        'status', a.status,
        'startedAt', a.started_at,
        'endsAt', a.ends_at,
        'submittedAt', a.submitted_at,
        'score', a.score,
        'correctCount', a.correct_count,
        'wrongCount', a.wrong_count,
        'blankCount', a.blank_count,
        'sections', a.sections,
        'answers', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'position', x.position,
            'chosen', x.chosen,
            'number', x.chosen_number,
            'flagged', x.flagged,
            'secondsSpent', x.seconds_spent
          ) order by x.position), '[]'::jsonb)
          from public.attempt_answers x
          where x.attempt_id = a.id
        )
      ) order by a.started_at, a.id), '[]'::jsonb)
      from public.attempts a
      join public.tests t on t.id = a.test_id
      where a.user_id = uid
    ),
    'consents', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'kind', c.kind,
        'version', c.version,
        'accepted', c.accepted,
        'at', c.at
      ) order by c.at, c.id), '[]'::jsonb)
      from public.consents c
      where c.user_id = uid
    ),
    'notebook', (
      select n.book from public.mistake_notebooks n where n.user_id = uid
    ),
    'bookmarks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'questionId', b.question_id,
        'createdAt', b.created_at
      ) order by b.created_at, b.question_id), '[]'::jsonb)
      from public.bookmarks b
      where b.user_id = uid
    ),
    'reports', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'questionId', r.question_id,
        'attemptId', r.attempt_id,
        'kind', r.kind,
        'note', r.note,
        'status', r.status,
        'createdAt', r.created_at,
        'handledAt', r.handled_at
      ) order by r.created_at, r.id), '[]'::jsonb)
      from public.question_reports r
      where r.user_id = uid
    )
  );
end $$;
