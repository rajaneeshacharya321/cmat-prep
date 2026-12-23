-- A student's own data: export it, delete it (queue task t43, notes in
-- docs/BACKEND-DATA.md).
--
-- A signed-in student can already read their sheets and profile through row level
-- security and their attempts through get_attempt. Nothing gave them all of it in
-- one piece, and nothing let them erase it. These two functions do both, and only
-- for the caller (auth.uid()): neither takes a user id, so there is no way to name
-- somebody else.
--
-- export_my_data() returns one jsonb document: the profile, every sheet and every
-- attempt with the answers the student gave. It never carries an answer key, an
-- explanation, a tolerance, a question stem or an option: a student who wants the
-- review of a finished attempt opens it with get_attempt, which already holds the
-- keys back until the attempt is over. The data of other students and the tests
-- themselves are not part of it.
--
-- delete_my_data() removes the caller's sheets, profile and attempts (the answers go
-- with their attempt) and says how many rows of each went. Running it again deletes
-- nothing and returns zeros. It does not delete the sign-in account itself
-- (auth.users): that needs the service role and stays a server-side job. The tests,
-- questions and keys are shared and are never touched.
--
-- Safe to run again.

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
    )
  );
end $$;

create or replace function public.delete_my_data()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n_answers integer;
  n_attempts integer;
  n_sheets integer;
  n_profiles integer;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  -- count the answers first: they are removed with their attempt
  select count(*) into n_answers
    from public.attempt_answers x
    join public.attempts a on a.id = x.attempt_id
    where a.user_id = uid;

  with gone as (delete from public.attempts where user_id = uid returning 1)
    select count(*) into n_attempts from gone;
  with gone as (delete from public.sheets where user_id = uid returning 1)
    select count(*) into n_sheets from gone;
  with gone as (delete from public.profiles where user_id = uid returning 1)
    select count(*) into n_profiles from gone;

  return jsonb_build_object(
    'deleted', jsonb_build_object(
      'attempts', n_attempts,
      'answers', case when n_attempts = 0 then 0 else n_answers end,
      'sheets', n_sheets,
      'profile', n_profiles
    )
  );
end $$;

-- Postgres lets everyone run a new function by default: close both, then open them
-- to signed-in students only.
revoke all on function public.export_my_data(), public.delete_my_data()
  from public, anon, authenticated;
grant execute on function public.export_my_data(), public.delete_my_data()
  to authenticated;
