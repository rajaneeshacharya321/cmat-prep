-- Tests, attempts and server-side grading (T-030 first part, T-051, T-053).
--
-- No browser role has any access to these tables. Row level security is on with
-- no policies, and the table grants are revoked. A signed-in student can only call
-- the four functions at the bottom, which check who is asking, keep the clock and
-- do the grading. Answer keys leave the database only once an attempt is over.
--
-- Safe to run again.

create table if not exists public.tests (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  duration_minutes integer not null check (duration_minutes > 0),
  marks_per_correct numeric not null check (marks_per_correct > 0),
  marks_lost_per_wrong numeric not null default 0 check (marks_lost_per_wrong >= 0),
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.test_questions (
  test_id uuid not null references public.tests (id) on delete cascade,
  position integer not null check (position >= 0),
  question_id text not null,
  section text not null,
  stem text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  primary key (test_id, position)
);

create table if not exists public.answer_keys (
  test_id uuid not null,
  position integer not null,
  correct smallint not null check (correct between 0 and 3),
  explanation jsonb,
  primary key (test_id, position),
  foreign key (test_id, position) references public.test_questions (test_id, position) on delete cascade
);

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  test_id uuid not null references public.tests (id),
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'expired')),
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  submitted_at timestamptz,
  -- copied from the test at the start, so editing a test never rescores an attempt
  marks_per_correct numeric not null,
  marks_lost_per_wrong numeric not null,
  score numeric,
  correct_count integer,
  wrong_count integer,
  blank_count integer,
  sections jsonb
);

-- one open attempt per student and test, even with two tabs racing
create unique index if not exists attempts_one_open
  on public.attempts (user_id, test_id) where status = 'in_progress';

create table if not exists public.attempt_answers (
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  position integer not null,
  chosen smallint check (chosen between 0 and 3),
  flagged boolean not null default false,
  client_seq bigint not null check (client_seq >= 0),
  primary key (attempt_id, position)
);

alter table public.tests enable row level security;
alter table public.test_questions enable row level security;
alter table public.answer_keys enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;

revoke all on public.tests, public.test_questions, public.answer_keys,
  public.attempts, public.attempt_answers from anon, authenticated;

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

  with marked as (
    select q.section,
      count(*) as total,
      count(*) filter (where ans.chosen = k.correct) as correct,
      count(*) filter (where ans.chosen <> k.correct) as wrong,
      count(*) filter (where ans.chosen is null) as blank
    from public.test_questions q
    join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
    left join public.attempt_answers ans on ans.attempt_id = a.id and ans.position = q.position
    where q.test_id = a.test_id
    group by q.section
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
          'chosen', ans.chosen, 'flagged', coalesce(ans.flagged, false), 'seq', coalesce(ans.client_seq, 0)
        ) || case when a.status = 'in_progress' then '{}'::jsonb
             else jsonb_build_object('correct', k.correct, 'explanation', k.explanation) end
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

  insert into public.attempts (user_id, test_id, ends_at, marks_per_correct, marks_lost_per_wrong)
    values (uid, t.id, now() + make_interval(mins => t.duration_minutes), t.marks_per_correct, t.marks_lost_per_wrong)
    on conflict (user_id, test_id) where status = 'in_progress' do nothing;
  select * into a from public.attempts
    where user_id = uid and test_id = t.id and status = 'in_progress';
  return public.attempt_view(a.id);
end $$;

create or replace function public.get_attempt(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.attempts;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into a from public.attempts where id = p_id and user_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
  if a.status = 'in_progress' and now() > a.ends_at then
    perform public.attempt_finish(a.id);
  end if;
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
  if exists (
    select 1 from jsonb_to_recordset(p_answers) as x(position int)
    where not exists (select 1 from public.test_questions q
      where q.test_id = a.test_id and q.position = x.position)
  ) then
    raise exception 'bad_input';
  end if;

  insert into public.attempt_answers as cur (attempt_id, position, chosen, flagged, client_seq)
    select distinct on (x.position) a.id, x.position, x.chosen, coalesce(x.flagged, false), x.seq
    from jsonb_to_recordset(p_answers) as x(position int, chosen smallint, flagged boolean, seq bigint)
    order by x.position, x.seq desc
  on conflict (attempt_id, position) do update
    set chosen = excluded.chosen, flagged = excluded.flagged, client_seq = excluded.client_seq
    where excluded.client_seq > cur.client_seq;
  return jsonb_build_object('saved', true, 'status', 'in_progress');
end $$;

create or replace function public.submit_attempt(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform 1 from public.attempts where id = p_id and user_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
  perform public.attempt_finish(p_id);
  return public.attempt_view(p_id);
end $$;

-- Postgres lets everyone run a new function by default, so close all six and
-- open only the four a student needs.
revoke all on function public.attempt_finish(uuid), public.attempt_view(uuid),
  public.start_attempt(text), public.get_attempt(uuid),
  public.save_answers(uuid, jsonb), public.submit_attempt(uuid)
  from public, anon, authenticated;
grant execute on function public.start_attempt(text), public.get_attempt(uuid),
  public.save_answers(uuid, jsonb), public.submit_attempt(uuid)
  to authenticated;
