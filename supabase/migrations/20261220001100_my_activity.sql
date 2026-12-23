-- Daily activity and streaks for the signed-in student (queue task t56, T-073 part,
-- plan in docs/BACKEND-ACTIVITY.md).
--
-- my_activity(p_days, p_utc_offset_minutes) answers "how much did I practise, and
-- how many days in a row?". It needs no new table: everything is derived from the
-- attempts and answers that already exist, so there is nothing to keep in sync, no
-- new rows for export_my_data() / delete_my_data() to cover, and a student can not
-- write their own activity.
--
-- An attempt counts on the day it ENDED (submitted_at), in the student's day: the
-- default offset is +345 minutes, Nepal (UTC+5:45). Open attempts do not count;
-- submitted and expired ones do. For each day with activity it returns
--   minutes    sum of (ended - started) over that day's attempts, rounded per attempt
--   questions  answers actually chosen (a blank does not count)
--   attempts   how many attempts ended
-- p_days (1 to 366) limits the list to the last p_days days including today; days
-- with no activity are not listed. The streaks always use the whole history:
--   currentStreak  consecutive active days ending today, or ending yesterday while
--                  today is still empty (a streak only breaks once a day passes)
--   longestStreak  the longest run of consecutive active days ever
-- Only the caller's own rows are read. No question, answer or key leaves through here.
--
-- Safe to run again.

create or replace function public.my_activity(
  p_days integer default 30,
  p_utc_offset_minutes integer default 345
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date;
  items jsonb;
  cur integer;
  longest integer;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_days is null or p_days < 1 or p_days > 366
     or p_utc_offset_minutes is null
     or p_utc_offset_minutes < -840 or p_utc_offset_minutes > 840 then
    raise exception 'bad_input';
  end if;

  today := ((now() at time zone 'utc') + make_interval(mins => p_utc_offset_minutes))::date;

  with ended as (
    select
      ((a.submitted_at at time zone 'utc') + make_interval(mins => p_utc_offset_minutes))::date as day,
      greatest(0, round(extract(epoch from (a.submitted_at - a.started_at)) / 60.0))::integer as minutes,
      (select count(*) from public.attempt_answers x
        where x.attempt_id = a.id and x.chosen is not null)::integer as questions
    from public.attempts a
    where a.user_id = uid
      and a.status in ('submitted', 'expired')
      and a.submitted_at is not null
  ), per_day as (
    select day,
      sum(minutes)::integer as minutes,
      sum(questions)::integer as questions,
      count(*)::integer as attempts
    from ended
    group by day
  ), islands as (
    select day, day - (row_number() over (order by day))::integer as grp
    from per_day
  ), runs as (
    select count(*)::integer as len, max(day) as last_day
    from islands
    group by grp
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day,
        'minutes', d.minutes,
        'questions', d.questions,
        'attempts', d.attempts
      ) order by d.day), '[]'::jsonb)
     from per_day d
     where d.day > today - p_days and d.day <= today),
    coalesce((select r.len from runs r
      where r.last_day between today - 1 and today
      order by r.last_day desc limit 1), 0),
    coalesce((select max(r.len) from runs r), 0)
  into items, cur, longest;

  return jsonb_build_object(
    'today', today,
    'days', items,
    'currentStreak', cur,
    'longestStreak', longest
  );
end $$;

-- Postgres lets everyone run a new function by default: close it, then open it to
-- signed-in students only.
revoke all on function public.my_activity(integer, integer)
  from public, anon, authenticated;
grant execute on function public.my_activity(integer, integer)
  to authenticated;
