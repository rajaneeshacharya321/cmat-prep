-- Bookmarks: a student's saved questions (queue task t54, plan in docs/BACKEND-BOOKMARKS.md;
-- docs/DATA.md section 3).
--
-- Like the attempt tables, this one is closed to every browser role: row level security
-- is on with no policies and the privileges are revoked. A signed-in student reaches
-- their own rows only through set_bookmark and list_my_bookmarks, which check who is
-- asking, that the question exists in a published test, and the cap of 500 a student.
--
-- Safe to run again. It touches no rows.

create table if not exists public.bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id text not null check (char_length(question_id) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

-- the list reads one student's rows newest first
create index if not exists bookmarks_by_newest
  on public.bookmarks (user_id, created_at desc, question_id desc);

alter table public.bookmarks enable row level security;
revoke all on public.bookmarks from anon, authenticated;

-- Saves (p_on true) or removes (p_on false) one bookmark of the caller. Saving a question
-- that is already saved changes nothing and is not an error, even at the cap, and
-- removing one that is not there is not an error either.
--   not_signed_in   nobody is signed in
--   bad_input       no question id, a bad one, p_on null, or a question that is in no
--                   published test (so an unpublished test's ids are not confirmed)
--   limit_reached   the student already holds 500 and this one would be the 501st
-- Returns {bookmarked, count}: where this question stands now, and how many the student holds.
create or replace function public.set_bookmark(p_question_id text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  held integer;
  now_saved boolean;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_question_id is null or char_length(p_question_id) not between 1 and 80
     or p_on is null then
    raise exception 'bad_input';
  end if;

  -- one call at a time per student, so two racing saves cannot both slip under the cap
  perform pg_advisory_xact_lock(hashtextextended('bookmarks:' || uid::text, 0));

  if p_on then
    if not exists (
      select 1 from public.bookmarks where user_id = uid and question_id = p_question_id
    ) then
      if not exists (
        select 1
        from public.test_questions q
        join public.tests t on t.id = q.test_id
        where q.question_id = p_question_id and t.published
      ) then
        raise exception 'bad_input';
      end if;
      select count(*) into held from public.bookmarks where user_id = uid;
      if held >= 500 then raise exception 'limit_reached'; end if;
      insert into public.bookmarks (user_id, question_id) values (uid, p_question_id);
    end if;
  else
    delete from public.bookmarks where user_id = uid and question_id = p_question_id;
  end if;

  select count(*) into held from public.bookmarks where user_id = uid;
  select exists (
    select 1 from public.bookmarks where user_id = uid and question_id = p_question_id
  ) into now_saved;
  return jsonb_build_object('bookmarked', now_saved, 'count', held);
end $$;

-- A page of the caller's bookmarks, newest first. p_limit is 1 to 100. p_before is the
-- "next" of the previous page (the save time of the last one shown, as UTC text with
-- microseconds), and "next" is null when there is nothing older.
create or replace function public.list_my_bookmarks(
  p_limit integer default 50,
  p_before timestamptz default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  items jsonb;
  more boolean;
  oldest timestamptz;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'bad_input';
  end if;

  with page as (
    select
      b.question_id,
      b.created_at,
      row_number() over (order by b.created_at desc, b.question_id desc) as rn
    from public.bookmarks b
    where b.user_id = uid
      and (p_before is null or b.created_at < p_before)
    order by b.created_at desc, b.question_id desc
    limit p_limit + 1
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'questionId', question_id,
      'createdAt', created_at
    ) order by rn) filter (where rn <= p_limit), '[]'::jsonb),
    count(*) > p_limit,
    min(created_at) filter (where rn <= p_limit)
  into items, more, oldest
  from page;

  return jsonb_build_object(
    'items', items,
    'next', case when more
      then to_char(oldest at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
      else null end
  );
end $$;

-- Postgres lets everyone run a new function by default: close both, then open them to
-- signed-in students only.
revoke all on function public.set_bookmark(text, boolean),
  public.list_my_bookmarks(integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.set_bookmark(text, boolean),
  public.list_my_bookmarks(integer, timestamptz)
  to authenticated;
