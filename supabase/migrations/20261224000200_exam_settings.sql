-- Exam settings: the numbers of the exam as a row instead of only the constant
-- mockFormat in web/src/lib/exam-settings.ts (T-036, T-197 box F; fields as in
-- docs/DATA.md). One row per exam sitting; the newest checked_on is current.
--
-- No browser role can touch the table (row level security on with no policies,
-- privileges revoked): the values are changed here or in the SQL editor. A
-- signed-in visitor reads the current row with get_exam_settings(). Signed out,
-- or with accounts off, the site uses the constant.
--
-- The row below is the format approved in D-020 while TU publishes none. It does
-- not overwrite a row that is already there. Safe to run again.

create table if not exists public.exam_settings (
  exam text primary key check (char_length(exam) between 1 and 60),
  sections jsonb not null check (jsonb_typeof(sections) = 'array'),
  duration_minutes int not null check (duration_minutes between 1 and 600),
  marks_per_correct numeric not null check (marks_per_correct > 0),
  marks_lost_per_wrong numeric not null check (marks_lost_per_wrong >= 0),
  pass_mark numeric check (pass_mark >= 0),
  exam_date_bs text check (char_length(exam_date_bs) <= 20),
  exam_date date,
  status text not null check (status in ('verified', 'reported')),
  label text check (char_length(label) <= 120),
  sources text[] not null check (cardinality(sources) > 0),
  checked_on date not null,
  -- what is not verified carries its label wherever it is shown (D-020)
  check (status = 'verified' or coalesce(btrim(label), '') <> '')
);

alter table public.exam_settings enable row level security;
revoke all on public.exam_settings from anon, authenticated;

insert into public.exam_settings
  (exam, sections, duration_minutes, marks_per_correct, marks_lost_per_wrong,
   status, label, sources, checked_on)
values (
  'cmat',
  '[{"id":"verbal","name":"Verbal Ability","questions":25},
    {"id":"quantitative","name":"Quantitative Ability","questions":25},
    {"id":"logical","name":"Logical Reasoning","questions":25},
    {"id":"general-awareness","name":"General Awareness","questions":25}]',
  90, 1, 0, 'reported', 'Reported, not confirmed by TU',
  '{S1,S2,S3,S4}', '2026-12-12'
)
on conflict (exam) do nothing;

create or replace function public.get_exam_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  return (
    select to_jsonb(s) from public.exam_settings s
    order by s.checked_on desc, s.exam
    limit 1
  );
end $$;

revoke all on function public.get_exam_settings() from public, anon, authenticated;
grant execute on function public.get_exam_settings() to authenticated;
