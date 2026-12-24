-- Editors: who may write tests and handle question reports (T-197 box G).
--
-- There is no way to become an editor from the site. The owner adds one in the
-- SQL editor:
--   insert into public.editors (user_id)
--   select id from auth.users where email = 'person@example.com'
--   on conflict do nothing;
--
-- No browser role can read or write the table. A signed-in person calls the
-- editor_* functions, and each one first asks whether the caller is an editor.
-- A test saved here is never published by saving it: publishing is its own step,
-- taken after a person has read the questions (D-018).
--
-- Safe to run again. Needs 20261224000000_question_expiry.sql.
create table if not exists public.editors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.editors enable row level security;
revoke all on public.editors from anon, authenticated;

create or replace function public.editor_require()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.editors e where e.user_id = auth.uid()) then
    raise exception 'not_editor';
  end if;
end $$;

create or replace function public.editor_list_tests()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.editor_require();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'slug', t.slug, 'title', t.title, 'published', t.published,
      'durationMinutes', t.duration_minutes,
      'questions', (select count(*) from public.test_questions q where q.test_id = t.id),
      'attempts', (select count(*) from public.attempts a where a.test_id = t.id),
      'validUntil', (select min(q.valid_until) from public.test_questions q where q.test_id = t.id)
    ) order by t.slug), '[]'::jsonb)
    from public.tests t
  );
end $$;

-- The whole test with its answers, as editor_save_test takes it.
create or replace function public.editor_get_test(p_slug text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.tests;
begin
  perform public.editor_require();
  select * into t from public.tests where slug = p_slug;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object(
    'slug', t.slug, 'title', t.title, 'published', t.published,
    'durationMinutes', t.duration_minutes,
    'marksPerCorrect', t.marks_per_correct,
    'marksLostPerWrong', t.marks_lost_per_wrong,
    'questions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'questionId', q.question_id, 'section', q.section, 'stem', q.stem,
        'options', q.options, 'kind', q.kind, 'unit', q.unit, 'validUntil', q.valid_until,
        'correct', k.correct, 'correctNumber', k.correct_number,
        'tolerance', k.tolerance, 'explanation', k.explanation
      ) order by q.position), '[]'::jsonb)
      from public.test_questions q
      join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
      where q.test_id = t.id
    )
  );
end $$;

-- Creates a test, or replaces one that nobody has started. Always unpublished.
create or replace function public.editor_save_test(p_test jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_slug text := p_test ->> 'slug';
  v_id uuid;
  v_count integer;
begin
  perform public.editor_require();
  if v_slug is null or length(v_slug) > 60 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or coalesce(length(btrim(p_test ->> 'title')), 0) not between 1 and 120
    or jsonb_typeof(p_test -> 'questions') is distinct from 'array'
  then
    raise exception 'bad_input';
  end if;
  v_count := jsonb_array_length(p_test -> 'questions');
  if v_count not between 1 and 500 or exists (
    select 1 from jsonb_array_elements(p_test -> 'questions') e
    where jsonb_typeof(e) <> 'object'
      or coalesce(length(btrim(e ->> 'questionId')), 0) not between 1 and 40
      or coalesce(length(btrim(e ->> 'section')), 0) not between 1 and 60
      or coalesce(length(btrim(e ->> 'stem')), 0) not between 1 and 20000
  ) or v_count <> (
    select count(distinct e ->> 'questionId') from jsonb_array_elements(p_test -> 'questions') e
  ) then
    raise exception 'bad_input';
  end if;

  select id into v_id from public.tests where slug = v_slug for update;
  if found and exists (select 1 from public.attempts a where a.test_id = v_id) then
    raise exception 'test_has_attempts';
  end if;

  -- The tables' own checks judge numbers, options and keys.
  begin
    insert into public.tests (slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
    values (v_slug, btrim(p_test ->> 'title'), (p_test ->> 'durationMinutes')::integer,
      (p_test ->> 'marksPerCorrect')::numeric,
      coalesce((p_test ->> 'marksLostPerWrong')::numeric, 0), false)
    on conflict (slug) do update set
      title = excluded.title, duration_minutes = excluded.duration_minutes,
      marks_per_correct = excluded.marks_per_correct,
      marks_lost_per_wrong = excluded.marks_lost_per_wrong, published = false
    returning id into v_id;

    delete from public.test_questions where test_id = v_id;

    insert into public.test_questions
      (test_id, position, question_id, section, stem, options, kind, unit, valid_until)
    select v_id, (n - 1)::integer, e ->> 'questionId', e ->> 'section', e ->> 'stem',
      coalesce(e -> 'options', '[]'::jsonb), coalesce(e ->> 'kind', 'choice'),
      e ->> 'unit', (e ->> 'validUntil')::date
    from jsonb_array_elements(p_test -> 'questions') with ordinality as x(e, n);

    insert into public.answer_keys
      (test_id, position, correct, correct_number, tolerance, explanation)
    select v_id, (n - 1)::integer, (e ->> 'correct')::smallint,
      (e ->> 'correctNumber')::numeric, coalesce((e ->> 'tolerance')::numeric, 0),
      e -> 'explanation'
    from jsonb_array_elements(p_test -> 'questions') with ordinality as x(e, n);
  exception
    when check_violation or not_null_violation or invalid_text_representation
      or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
      raise exception 'bad_input';
  end;

  return jsonb_build_object('slug', v_slug, 'questions', v_count, 'published', false);
end $$;

create or replace function public.editor_set_published(p_slug text, p_published boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.editor_require();
  if p_published is null then raise exception 'bad_input'; end if;
  select id into v_id from public.tests where slug = p_slug for update;
  if not found then raise exception 'not_found'; end if;
  if p_published and exists (
    select 1 from public.test_questions q
    where q.test_id = v_id and q.valid_until < (now() at time zone 'Asia/Kathmandu')::date
  ) then
    raise exception 'test_expired';
  end if;
  update public.tests set published = p_published where id = v_id;
  return jsonb_build_object('slug', p_slug, 'published', p_published);
end $$;

-- The report queue, for editors (the two functions behind it are server only).
create or replace function public.editor_list_reports(p_status text default 'open')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.editor_require();
  return public.list_question_reports(p_status);
end $$;

create or replace function public.editor_handle_report(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.editor_require();
  return public.handle_question_report(p_id, p_status);
end $$;

revoke all on function public.editor_require(), public.editor_list_tests(),
  public.editor_get_test(text), public.editor_save_test(jsonb),
  public.editor_set_published(text, boolean), public.editor_list_reports(text),
  public.editor_handle_report(uuid, text)
  from public, anon, authenticated;
grant execute on function public.editor_list_tests(), public.editor_get_test(text),
  public.editor_save_test(jsonb), public.editor_set_published(text, boolean),
  public.editor_list_reports(text), public.editor_handle_report(uuid, text)
  to authenticated;
