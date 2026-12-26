-- Account-scoped average time per question for the T-071 desk.
-- Only submitted attempts that actually tracked time are included.

create or replace function public.my_section_timing()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_signed_in';
  end if;

  return (
    with timed as (
      select q.section, aa.seconds_spent
      from public.attempts a
      join public.attempt_answers aa on aa.attempt_id = a.id
      join public.test_questions q
        on q.test_id = a.test_id and q.position = aa.position
      where a.user_id = uid
        and a.status = 'submitted'
        and a.timing_enabled = true
        and aa.seconds_spent is not null
    ),
    overall as (
      select
        count(*)::integer as timed_questions,
        coalesce(sum(seconds_spent), 0)::integer as total_seconds,
        round(avg(seconds_spent))::integer as average_seconds
      from timed
    ),
    per_section as (
      select
        section,
        count(*)::integer as timed_questions,
        coalesce(sum(seconds_spent), 0)::integer as total_seconds,
        round(avg(seconds_spent))::integer as average_seconds
      from timed
      group by section
    )
    select jsonb_build_object(
      'timedQuestions', overall.timed_questions,
      'totalSeconds', overall.total_seconds,
      'averageSeconds', overall.average_seconds,
      'sections', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'section', section,
              'timedQuestions', timed_questions,
              'totalSeconds', total_seconds,
              'averageSeconds', average_seconds
            ) order by section
          )
          from per_section
        ),
        '[]'::jsonb
      )
    )
    from overall
  );
end;
$$;

revoke all on function public.my_section_timing() from public, anon, authenticated;
grant execute on function public.my_section_timing() to authenticated;
