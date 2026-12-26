-- T-050: answers given in section practice count on the Mistakes page. The latest
-- answer to a question wins, whether it came from practice or a finished test.
-- Export and delete cover the new table. Safe to run again.

create table if not exists public.practice_answers (
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id text not null,
  test_id uuid not null,
  position integer not null,
  chosen smallint check (chosen between 0 and 3),
  chosen_number numeric,
  answered_at timestamptz not null default now(),
  primary key (user_id, question_id),
  foreign key (test_id, position)
    references public.test_questions (test_id, position) on delete cascade
);
create index if not exists practice_answers_question_idx
  on public.practice_answers (test_id, position);

-- Only the functions below read or write it.
alter table public.practice_answers enable row level security;
revoke all on public.practice_answers from public, anon, authenticated;

create or replace function public.check_practice_answer(
  p_test_id uuid, p_position integer, p_chosen integer, p_number numeric)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  v_right boolean;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select q.kind, k.correct, k.correct_number, k.tolerance, k.explanation into r
  from public.test_questions q
  join public.tests t on t.id = q.test_id
  join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
  where q.test_id = p_test_id and q.position = p_position
    and t.published and t.in_practice
    and (q.valid_until is null or q.valid_until >= (now() at time zone 'Asia/Kathmandu')::date);
  if not found then raise exception 'not_found'; end if;
  -- No key while the same question sits in this student's open attempt.
  if exists (
    select 1
    from public.attempts a
    join public.test_questions open_q on open_q.test_id = a.test_id
    join public.test_questions asked on asked.question_id = open_q.question_id
    where a.user_id = auth.uid() and a.status = 'in_progress'
      and asked.test_id = p_test_id and asked.position = p_position
  ) then
    raise exception 'not_found';
  end if;
  if (r.kind = 'numeric' and p_number is null) or (r.kind <> 'numeric' and p_chosen is null) then
    raise exception 'no_answer';
  end if;
  v_right := case when r.kind = 'numeric'
    then abs(p_number - r.correct_number) <= r.tolerance
    else p_chosen = r.correct end;
  -- Only the latest answer to a question is kept, for the Mistakes page.
  insert into public.practice_answers as p
    (user_id, question_id, test_id, position, chosen, chosen_number, answered_at)
  select auth.uid(), q.question_id, q.test_id, q.position,
    case when r.kind = 'numeric' then null else p_chosen end,
    case when r.kind = 'numeric' then p_number end, now()
  from public.test_questions q
  where q.test_id = p_test_id and q.position = p_position
  on conflict (user_id, question_id) do update set
    test_id = excluded.test_id, position = excluded.position,
    chosen = excluded.chosen, chosen_number = excluded.chosen_number,
    answered_at = excluded.answered_at;
  return jsonb_build_object(
    'right', v_right,
    'correct', r.correct,
    'correctNumber', r.correct_number,
    'explanation', r.explanation);
end
$$;

create or replace function public.list_my_mistakes(
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50
     or p_offset is null or p_offset < 0 or p_offset > 5000 then
    raise exception 'bad_input';
  end if;

  perform public.attempt_finish(a.id)
  from public.attempts a
  where a.user_id = uid and a.status = 'in_progress' and now() > a.ends_at + interval '5 seconds';

  with seen as (
    select
      q.question_id, q.section, q.stem, q.options, q.kind, q.unit,
      k.correct, k.correct_number, k.tolerance, k.explanation,
      ans.chosen, ans.chosen_number, a.submitted_at, a.id as source,
      case
        when ans.chosen is null and ans.chosen_number is null then 'blank'
        when k.correct is not null and ans.chosen = k.correct then 'right'
        when k.correct_number is not null and ans.chosen_number is not null
          and abs(ans.chosen_number - k.correct_number) <= k.tolerance then 'right'
        else 'wrong'
      end as outcome
    from public.attempts a
    join public.test_questions q on q.test_id = a.test_id
    join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
    left join public.attempt_answers ans on ans.attempt_id = a.id and ans.position = q.position
    where a.user_id = uid and a.status <> 'in_progress'
    union all
    select
      q.question_id, q.section, q.stem, q.options, q.kind, q.unit,
      k.correct, k.correct_number, k.tolerance, k.explanation,
      p.chosen, p.chosen_number, p.answered_at, p.user_id,
      case
        when k.correct is not null and p.chosen = k.correct then 'right'
        when k.correct_number is not null and p.chosen_number is not null
          and abs(p.chosen_number - k.correct_number) <= k.tolerance then 'right'
        else 'wrong'
      end
    from public.practice_answers p
    join public.test_questions q on q.test_id = p.test_id and q.position = p.position
    join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
    where p.user_id = uid
  ),
  latest as (
    select distinct on (s.question_id) s.*
    from seen s
    order by s.question_id, s.submitted_at desc, s.source
  ),
  missed as (
    select l.*, row_number() over (order by l.submitted_at desc, l.question_id) as rn
    from latest l
    where l.outcome <> 'right'
      and not exists (
        select 1
        from public.attempts o
        join public.test_questions oq on oq.test_id = o.test_id
        where o.user_id = uid and o.status = 'in_progress' and oq.question_id = l.question_id
      )
  )
  select jsonb_build_object(
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'questionId', question_id, 'section', section, 'stem', stem, 'options', options,
      'kind', kind, 'unit', unit,
      'chosen', chosen, 'number', chosen_number,
      'correct', correct, 'correctNumber', correct_number, 'explanation', explanation,
      'outcome', outcome, 'missedAt', submitted_at
    ) order by rn) filter (where rn > p_offset and rn <= p_offset + p_limit), '[]'::jsonb),
    'total', count(*)
  )
  into result
  from missed;

  return result;
end $$;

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
    'practice', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'questionId', p.question_id,
        'chosen', p.chosen,
        'number', p.chosen_number,
        'answeredAt', p.answered_at
      ) order by p.answered_at, p.question_id), '[]'::jsonb)
      from public.practice_answers p
      where p.user_id = uid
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
  n_notebooks integer;
  n_practice integer;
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

  with gone as (delete from public.mistake_notebooks where user_id = uid returning 1)
    select count(*) into n_notebooks from gone;

  with gone as (delete from public.practice_answers where user_id = uid returning 1)
    select count(*) into n_practice from gone;

  return jsonb_build_object(
    'deleted', jsonb_build_object(
      'attempts', n_attempts,
      'practice', n_practice,
      'answers', case when n_attempts = 0 then 0 else n_answers end,
      'sheets', n_sheets,
      'profile', n_profiles,
      'consents', n_consents,
      'bookmarks', n_bookmarks,
      'reports', n_reports,
      'notebook', n_notebooks
    )
  );
end $$;
