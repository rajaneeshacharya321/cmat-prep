-- How students answered each question of a test (T-032, queue task t237), so an editor
-- can spot a wrong key or a misleading option. Counts over finished attempts only: no
-- student, attempt or time leaves through here.
--
-- Editors only (editor_require, 20261224000100).
--   not_signed_in, not_editor, not_found (no test with that slug)
-- Returns {slug, title, attempts, questions: [{position, section, stem, options, kind,
-- correct, correctNumber, right, wrong, blank, picks}]}. picks counts the answers per
-- option (four numbers); it is empty for a numeric question.
--
-- Safe to run again. It creates no tables.

create or replace function public.editor_question_stats(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tests;
  result jsonb;
begin
  perform public.editor_require();
  select * into t from public.tests where slug = p_slug;
  if not found then raise exception 'not_found'; end if;

  with done as (
    select id from public.attempts where test_id = t.id and status <> 'in_progress'
  ),
  graded as (
    select q.position, ans.chosen,
      case
        when d.id is null then null
        when ans.chosen is null and ans.chosen_number is null then 'blank'
        when k.correct is not null and ans.chosen = k.correct then 'right'
        when k.correct_number is not null and ans.chosen_number is not null
          and abs(ans.chosen_number - k.correct_number) <= k.tolerance then 'right'
        else 'wrong'
      end as outcome
    from public.test_questions q
    join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
    left join done d on true
    left join public.attempt_answers ans on ans.attempt_id = d.id and ans.position = q.position
    where q.test_id = t.id
  ),
  counted as (
    select position,
      count(*) filter (where outcome = 'right') as n_right,
      count(*) filter (where outcome = 'wrong') as n_wrong,
      count(*) filter (where outcome = 'blank') as n_blank,
      count(*) filter (where chosen = 0) as a,
      count(*) filter (where chosen = 1) as b,
      count(*) filter (where chosen = 2) as c,
      count(*) filter (where chosen = 3) as d
    from graded
    group by position
  )
  select jsonb_build_object(
    'slug', t.slug,
    'title', t.title,
    'attempts', (select count(*) from done),
    'questions', coalesce(jsonb_agg(jsonb_build_object(
      'position', q.position, 'section', q.section, 'stem', q.stem, 'options', q.options,
      'kind', q.kind, 'correct', k.correct, 'correctNumber', k.correct_number,
      'right', s.n_right, 'wrong', s.n_wrong, 'blank', s.n_blank,
      'picks', case when q.kind = 'numeric' then '[]'::jsonb
                    else jsonb_build_array(s.a, s.b, s.c, s.d) end
    ) order by q.position), '[]'::jsonb)
  )
  into result
  from public.test_questions q
  join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
  join counted s on s.position = q.position
  where q.test_id = t.id;

  return result;
end $$;

-- Postgres lets everyone run a new function by default: close it, then open it to
-- signed-in people; the function itself asks whether the caller is an editor.
revoke all on function public.editor_question_stats(text) from public, anon, authenticated;
grant execute on function public.editor_question_stats(text) to authenticated;
