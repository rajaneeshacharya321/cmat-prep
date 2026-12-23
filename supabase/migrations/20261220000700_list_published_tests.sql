-- The list of tests a student can start (queue task t45, plan in
-- docs/BACKEND-TESTLIST.md).
--
-- Until now a student could start a test by its slug, but nothing told them which
-- slugs exist: the tests table is closed to every browser role. list_published_tests
-- gives the published ones, oldest first (at most 200): slug, title, length, marking,
-- how many questions, how many attempts this student has made, and whether they have
-- one open with time left. It returns nothing else. No question, option, answer key
-- or explanation leaves through here, and an unpublished test never appears.
--
-- Only the caller's own attempts are counted (user_id = auth.uid()). An attempt that
-- is still marked in_progress but whose time is over does not count as open: the
-- student could start again, and start_attempt settles the old one.
--
-- Safe to run again.

create or replace function public.list_published_tests()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  items jsonb;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', t.slug,
    'title', t.title,
    'durationMinutes', t.duration_minutes,
    'marksPerCorrect', t.marks_per_correct,
    'marksLostPerWrong', t.marks_lost_per_wrong,
    'questionCount', (
      select count(*) from public.test_questions q where q.test_id = t.id
    ),
    'attempts', (
      select count(*) from public.attempts a
      where a.test_id = t.id and a.user_id = uid
    ),
    'inProgress', exists (
      select 1 from public.attempts a
      where a.test_id = t.id and a.user_id = uid
        and a.status = 'in_progress' and a.ends_at > now()
    )
  ) order by t.created_at, t.slug), '[]'::jsonb)
  into items
  from (
    select * from public.tests
    where published
    order by created_at, slug
    limit 200
  ) t;

  return jsonb_build_object('items', items);
end $$;

-- Postgres lets everyone run a new function by default: close it, then open it to
-- signed-in students only.
revoke all on function public.list_published_tests()
  from public, anon, authenticated;
grant execute on function public.list_published_tests()
  to authenticated;
