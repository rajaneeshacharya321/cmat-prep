-- export_my_data() and delete_my_data() also cover bookmarks and question reports
-- (queue task t61). Same rules as before: the caller only, no arguments.
-- Safe to run again. It touches no rows by itself.

-- export_my_data(): the same as before, plus bookmarks and question reports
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
            'flagged', x.flagged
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

-- delete_my_data(): the same as before, plus bookmarks and reports
create or replace function public.delete_my_data()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n_answers integer;
  n_attempts integer;
  n_sheets integer;
  n_profiles integer;
  n_consents integer;
  n_bookmarks integer;
  n_reports integer;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  -- count the answers first: they are removed with their attempt
  select count(*) into n_answers
    from public.attempt_answers x
    join public.attempts a on a.id = x.attempt_id
    where a.user_id = uid;

  -- reports before attempts: deleting an attempt would rewrite its reports first
  with gone as (delete from public.question_reports where user_id = uid returning 1)
    select count(*) into n_reports from gone;
  with gone as (delete from public.bookmarks where user_id = uid returning 1)
    select count(*) into n_bookmarks from gone;
  with gone as (delete from public.attempts where user_id = uid returning 1)
    select count(*) into n_attempts from gone;
  with gone as (delete from public.sheets where user_id = uid returning 1)
    select count(*) into n_sheets from gone;
  with gone as (delete from public.profiles where user_id = uid returning 1)
    select count(*) into n_profiles from gone;
  with gone as (delete from public.consents where user_id = uid returning 1)
    select count(*) into n_consents from gone;

  return jsonb_build_object(
    'deleted', jsonb_build_object(
      'attempts', n_attempts,
      'answers', case when n_attempts = 0 then 0 else n_answers end,
      'sheets', n_sheets,
      'profile', n_profiles,
      'consents', n_consents,
      'bookmarks', n_bookmarks,
      'reports', n_reports
    )
  );
end $$;

revoke all on function public.export_my_data(), public.delete_my_data()
  from public, anon, authenticated;
grant execute on function public.export_my_data(), public.delete_my_data()
  to authenticated;
