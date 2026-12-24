-- The study profile (T-031, queue t205/t210): the programme a student is aiming
-- for and the minutes a day they mean to study. Both are optional. study_at is
-- when they last changed it, in milliseconds, so the newer copy wins.
-- export_my_data() is replaced so the download holds the two new fields too.
-- Safe to run again. Needs the migrations before it.

alter table public.profiles
  add column if not exists program text,
  add column if not exists daily_minutes integer,
  add column if not exists study_at bigint not null default 0;

alter table public.profiles drop constraint if exists profiles_program_known;
alter table public.profiles add constraint profiles_program_known
  check (program in ('BBA', 'BBM', 'BITM', 'BPA', 'BHM', 'BTTM', 'BBA-F', 'BMS'));
alter table public.profiles drop constraint if exists profiles_daily_minutes_range;
alter table public.profiles add constraint profiles_daily_minutes_range
  check (daily_minutes between 10 and 600);
alter table public.profiles drop constraint if exists profiles_study_at_range;
alter table public.profiles add constraint profiles_study_at_range
  check (study_at between 0 and 9007199254740991);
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
            'flagged', x.flagged
          ) order by x.position), '[]'::jsonb)
          from public.attempt_answers x
          where x.attempt_id = a.id
        )
      ) order by a.started_at, a.id), '[]'::jsonb)
      from public.attempts a
      join public.tests t on t.id = a.test_id
      where a.user_id = uid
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

revoke all on function public.export_my_data() from public, anon, authenticated;
grant execute on function public.export_my_data() to authenticated;
