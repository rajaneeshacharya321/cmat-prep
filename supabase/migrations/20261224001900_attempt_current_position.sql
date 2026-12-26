-- Persist the active question cursor so the same student's tabs/devices
-- follow one shared position. This contains no answer or grading data.
-- Safe to run again.

alter table public.attempts
  add column if not exists current_position integer not null default 0,
  add column if not exists position_revision bigint not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'attempts_current_position_check'
      and conrelid = 'public.attempts'::regclass
  ) then
    alter table public.attempts
      add constraint attempts_current_position_check
      check (current_position between 0 and 9999);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'attempts_position_revision_check'
      and conrelid = 'public.attempts'::regclass
  ) then
    alter table public.attempts
      add constraint attempts_position_revision_check
      check (position_revision >= 0);
  end if;
end $$;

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
    'timingTracked', a.timing_enabled,
    'currentPosition', a.current_position,
    'positionRevision', a.position_revision,
    'questions', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'position', q.position, 'section', q.section, 'stem', q.stem, 'options', q.options,
          'kind', q.kind, 'unit', q.unit,
          'chosen', ans.chosen, 'number', ans.chosen_number,
          'flagged', coalesce(ans.flagged, false),
          'seq', coalesce(ans.client_seq, 0),
          'revision', coalesce(ans.revision, 0),
          'secondsSpent', ans.seconds_spent
        ) || case when a.status = 'in_progress' then '{}'::jsonb
             else jsonb_build_object(
               'questionId', q.question_id, 'correct', k.correct,
               'correctNumber', k.correct_number, 'tolerance', k.tolerance,
               'explanation', k.explanation
             ) end
        order by q.position), '[]'::jsonb)
      from public.test_questions q
      left join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
      left join public.attempt_answers ans on ans.attempt_id = a.id and ans.position = q.position
      where q.test_id = a.test_id
    ),
    'result', case when a.status = 'in_progress' then null else jsonb_build_object(
      'score', a.score, 'correct', a.correct_count, 'wrong', a.wrong_count,
      'blank', a.blank_count, 'sections', a.sections, 'submittedAt', a.submitted_at,
      'marksPerCorrect', a.marks_per_correct,
      'marksLostPerWrong', a.marks_lost_per_wrong) end
  )
  from public.attempts a join public.tests t on t.id = a.test_id
  where a.id = p_id
$$;

create or replace function public.set_attempt_position(p_id uuid, p_position integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.attempts;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if p_position is null or p_position < 0 or p_position > 9999 then
    raise exception 'bad_input';
  end if;

  select * into a from public.attempts
    where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if a.status <> 'in_progress' then
    return public.attempt_view(a.id);
  end if;
  if now() > a.ends_at then
    perform public.attempt_finish(a.id);
    return public.attempt_view(a.id);
  end if;
  if not exists (
    select 1 from public.test_questions q
    where q.test_id = a.test_id and q.position = p_position
  ) then
    raise exception 'bad_input';
  end if;

  update public.attempts
    set current_position = p_position,
        position_revision = position_revision + 1
    where id = a.id;
  return public.attempt_view(a.id);
end $$;

revoke all on function public.set_attempt_position(uuid, integer) from public, anon, authenticated;
grant execute on function public.set_attempt_position(uuid, integer) to authenticated;
