-- Per-question visible time for server-backed attempts (T-264).
-- Time is analytics only: it never changes the deadline or grading.

alter table public.attempt_answers
  add column if not exists seconds_spent integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'attempt_answers_seconds_spent_check'
      and conrelid = 'public.attempt_answers'::regclass
  ) then
    alter table public.attempt_answers
      add constraint attempt_answers_seconds_spent_check
      check (seconds_spent is null or seconds_spent between 0 and 21600);
  end if;
end $$;

alter table public.attempts
  add column if not exists timing_enabled boolean not null default false;

-- Open attempts can start tracking from the moment this migration is applied;
-- submitted/expired history remains explicitly untracked.
update public.attempts set timing_enabled = true where status = 'in_progress';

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
    'questions', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'position', q.position, 'section', q.section, 'stem', q.stem, 'options', q.options,
          'kind', q.kind, 'unit', q.unit,
          'chosen', ans.chosen, 'number', ans.chosen_number,
          'flagged', coalesce(ans.flagged, false),
          'seq', coalesce(ans.client_seq, 0), 'secondsSpent', ans.seconds_spent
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

create or replace function public.start_attempt(p_slug text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t public.tests;
  a public.attempts;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select * into t from public.tests where slug = p_slug and published;
  if not found then raise exception 'not_found'; end if;

  select * into a from public.attempts
    where user_id = uid and test_id = t.id and status = 'in_progress';
  if found then
    if now() <= a.ends_at then return public.attempt_view(a.id); end if;
    perform public.attempt_finish(a.id);
  end if;

  insert into public.attempts (
    user_id, test_id, ends_at, marks_per_correct, marks_lost_per_wrong, timing_enabled
  ) values (
    uid, t.id, now() + make_interval(mins => t.duration_minutes),
    t.marks_per_correct, t.marks_lost_per_wrong, true
  )
  on conflict (user_id, test_id) where status = 'in_progress' do nothing;
  select * into a from public.attempts
    where user_id = uid and test_id = t.id and status = 'in_progress';
  return public.attempt_view(a.id);
end $$;

create or replace function public.save_answers(p_id uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.attempts;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into a from public.attempts where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if a.status <> 'in_progress' then
    return jsonb_build_object('saved', false, 'status', a.status);
  end if;
  -- five seconds of grace for a save that was already on its way at the bell
  if now() > a.ends_at + interval '5 seconds' then
    perform public.attempt_finish(a.id);
    return jsonb_build_object('saved', false, 'status', 'expired');
  end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers) > 500 then
    raise exception 'bad_input';
  end if;
  -- Numeric responses are JSON numbers or null, never strings.
  if exists (
    select 1 from jsonb_array_elements(p_answers) as e
    where jsonb_typeof(e) <> 'object'
      or jsonb_typeof(e -> 'number') not in ('number', 'null')
  ) then
    raise exception 'bad_input';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_answers) as x(position int)
    where not exists (select 1 from public.test_questions q
      where q.test_id = a.test_id and q.position = x.position)
  ) then
    raise exception 'bad_input';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_answers) as x(position int, chosen smallint, number numeric)
    join public.test_questions q on q.test_id = a.test_id and q.position = x.position
    where (q.kind = 'numeric' and x.chosen is not null)
      or (q.kind = 'choice' and x.number is not null)
      or abs(x.number) >= 1e15
  ) then
    raise exception 'bad_input';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_answers) as x("secondsSpent" int)
    where x."secondsSpent" is not null
      and (x."secondsSpent" < 0 or x."secondsSpent" > 21600)
  ) then
    raise exception 'bad_input';
  end if;

  insert into public.attempt_answers as cur (
    attempt_id, position, chosen, chosen_number, flagged, client_seq, seconds_spent
  )
    select distinct on (x.position)
      a.id, x.position, x.chosen, x.number, coalesce(x.flagged, false),
      x.seq, x."secondsSpent"
    from jsonb_to_recordset(p_answers) as x(
      position int, chosen smallint, number numeric, flagged boolean, seq bigint,
      "secondsSpent" int
    )
    order by x.position, x.seq desc
  on conflict (attempt_id, position) do update
    set chosen = excluded.chosen,
        chosen_number = excluded.chosen_number,
        flagged = excluded.flagged,
        client_seq = excluded.client_seq,
        seconds_spent = case
          when excluded.seconds_spent is null then cur.seconds_spent
          else greatest(coalesce(cur.seconds_spent, 0), excluded.seconds_spent)
        end
    where excluded.client_seq > cur.client_seq;
  return jsonb_build_object('saved', true, 'status', 'in_progress');
end $$;

-- Keep the same boundary as the original migration: only authenticated students
-- can save answers; the view remains an internal function used by other RPCs.
revoke all on function public.attempt_view(uuid), public.start_attempt(text),
  public.save_answers(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.start_attempt(text), public.save_answers(uuid, jsonb)
  to authenticated;
