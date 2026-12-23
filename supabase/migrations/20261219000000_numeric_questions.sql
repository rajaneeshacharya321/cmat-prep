-- Numeric questions in tests (BACKEND.md box 11).
--
-- The first attempts migration (20261216000000) holds only four-option questions.
-- This one lets a question be numeric as well: the student types a number and it
-- is right when it lies within the key's tolerance (absolute, like the question
-- records: answer 7.2, tolerance 0.01 accepts 7.19 to 7.21).
--
-- Nothing a browser can reach changes: row level security stays on with no
-- policies, the grants stay revoked, and keys still leave the database only once
-- an attempt is over. Grading stays in attempt_finish. The answers a student may
-- save are checked against the question kind, so a number can never be saved
-- against a four-option question or the other way round.
--
-- Safe to run again.

alter table public.test_questions
  add column if not exists kind text not null default 'choice' check (kind in ('choice', 'numeric')),
  add column if not exists unit text check (unit is null or char_length(unit) <= 40);

-- four options for a choice question, none for a numeric one
alter table public.test_questions drop constraint if exists test_questions_options_check;
alter table public.test_questions drop constraint if exists test_questions_options_by_kind;
alter table public.test_questions add constraint test_questions_options_by_kind check (
  jsonb_typeof(options) = 'array'
  and jsonb_array_length(options) = case when kind = 'numeric' then 0 else 4 end
);
alter table public.test_questions drop constraint if exists test_questions_unit_only_numeric;
alter table public.test_questions add constraint test_questions_unit_only_numeric
  check (unit is null or kind = 'numeric');

-- a key is either an option index or a number with a tolerance, never both
alter table public.answer_keys alter column correct drop not null;
alter table public.answer_keys
  add column if not exists correct_number numeric check (abs(correct_number) < 1e15),
  add column if not exists tolerance numeric not null default 0 check (tolerance >= 0 and tolerance < 1e15);
alter table public.answer_keys drop constraint if exists answer_keys_one_key;
alter table public.answer_keys add constraint answer_keys_one_key check (
  (correct is null) <> (correct_number is null)
);

alter table public.attempt_answers
  add column if not exists chosen_number numeric check (abs(chosen_number) < 1e15);

-- Grades an attempt that is still open. Does nothing to one that is over.
create or replace function public.attempt_finish(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.attempts;
begin
  select * into a from public.attempts where id = p_id for update;
  if not found or a.status <> 'in_progress' then
    return;
  end if;

  with graded as (
    select q.section,
      case
        when ans.chosen is null and ans.chosen_number is null then 'blank'
        when k.correct is not null and ans.chosen = k.correct then 'right'
        when k.correct_number is not null and ans.chosen_number is not null
          and abs(ans.chosen_number - k.correct_number) <= k.tolerance then 'right'
        else 'wrong'
      end as outcome
    from public.test_questions q
    join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
    left join public.attempt_answers ans on ans.attempt_id = a.id and ans.position = q.position
    where q.test_id = a.test_id
  ),
  marked as (
    select section,
      count(*) as total,
      count(*) filter (where outcome = 'right') as correct,
      count(*) filter (where outcome = 'wrong') as wrong,
      count(*) filter (where outcome = 'blank') as blank
    from graded
    group by section
  )
  update public.attempts set
    status = case when now() > a.ends_at then 'expired' else 'submitted' end,
    submitted_at = least(now(), a.ends_at),
    correct_count = t.correct,
    wrong_count = t.wrong,
    blank_count = t.blank,
    score = t.correct * a.marks_per_correct - t.wrong * a.marks_lost_per_wrong,
    sections = t.sections
  from (
    select coalesce(sum(correct), 0)::int as correct,
      coalesce(sum(wrong), 0)::int as wrong,
      coalesce(sum(blank), 0)::int as blank,
      coalesce(jsonb_object_agg(section, jsonb_build_object(
        'total', total, 'correct', correct, 'wrong', wrong, 'blank', blank)), '{}'::jsonb) as sections
    from marked
  ) t
  where id = a.id;
end $$;

-- What the owner of an attempt may see. Keys and the result only once it is over.
-- New fields: kind, unit and number on every question; correctNumber and tolerance
-- with the key. The fields the browser already reads are unchanged.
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
             else jsonb_build_object('correct', k.correct, 'correctNumber', k.correct_number,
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
  -- every item is an object, and a number is a JSON number or null (never a string)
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
  -- a number belongs to a numeric question and a choice to a four-option one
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

  insert into public.attempt_answers as cur (attempt_id, position, chosen, chosen_number, flagged, client_seq)
    select distinct on (x.position) a.id, x.position, x.chosen, x.number, coalesce(x.flagged, false), x.seq
    from jsonb_to_recordset(p_answers)
      as x(position int, chosen smallint, number numeric, flagged boolean, seq bigint)
    order by x.position, x.seq desc
  on conflict (attempt_id, position) do update
    set chosen = excluded.chosen, chosen_number = excluded.chosen_number,
        flagged = excluded.flagged, client_seq = excluded.client_seq
    where excluded.client_seq > cur.client_seq;
  return jsonb_build_object('saved', true, 'status', 'in_progress');
end $$;

-- create or replace keeps the grants, but say them again so this file stands alone.
revoke all on function public.attempt_finish(uuid), public.attempt_view(uuid),
  public.save_answers(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_answers(uuid, jsonb) to authenticated;
