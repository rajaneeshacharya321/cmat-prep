-- T-050: practice by section. Only tests the owner opts in (published AND
-- in_practice) are used, so a mock test's answers are never reachable here.
-- Safe to run twice.
alter table public.tests add column if not exists in_practice boolean not null default false;

create or replace function public.list_practice_sections()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  return (
  select coalesce(jsonb_agg(jsonb_build_object('section', s.section, 'count', s.n) order by s.section), '[]'::jsonb)
  from (
    select q.section, count(*) as n
    from public.test_questions q
    join public.tests t on t.id = q.test_id
    where t.published and t.in_practice
      and (q.valid_until is null or q.valid_until >= (now() at time zone 'Asia/Kathmandu')::date)
    group by q.section
  ) s
  );
end
$$;

-- A random set, without keys or explanations. p_section null means mixed.
create or replace function public.get_practice_questions(p_section text, p_count integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  return (
  select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb)
  from (
    select q.test_id as "testId", q.position, q.section, q.stem, q.options, q.kind, q.unit
    from public.test_questions q
    join public.tests t on t.id = q.test_id
    where t.published and t.in_practice
      and (p_section is null or q.section = p_section)
      and (q.valid_until is null or q.valid_until >= (now() at time zone 'Asia/Kathmandu')::date)
    order by random()
    limit least(greatest(coalesce(p_count, 10), 1), 20)
  ) p
  );
end
$$;

-- The key for one question, only after an answer is given.
create or replace function public.check_practice_answer(
  p_test_id uuid, p_position integer, p_chosen integer, p_number numeric)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r record;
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
  return jsonb_build_object(
    'right', case when r.kind = 'numeric'
      then abs(p_number - r.correct_number) <= r.tolerance
      else p_chosen = r.correct end,
    'correct', r.correct,
    'correctNumber', r.correct_number,
    'explanation', r.explanation);
end
$$;

revoke all on function public.list_practice_sections() from public, anon;
revoke all on function public.get_practice_questions(text, integer) from public, anon;
revoke all on function public.check_practice_answer(uuid, integer, integer, numeric) from public, anon;
grant execute on function public.list_practice_sections() to authenticated;
grant execute on function public.get_practice_questions(text, integer) to authenticated;
grant execute on function public.check_practice_answer(uuid, integer, integer, numeric) to authenticated;
