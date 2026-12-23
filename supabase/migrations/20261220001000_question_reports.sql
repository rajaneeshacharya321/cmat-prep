-- Question error reports (queue task t52, BACKLOG T-034, docs/DATA.md section 3 "reports").
--
-- A student who finds a wrong answer, a typo or an unclear question can say so, and an
-- editor can see the queue. Nothing here lets a browser touch the table: row level
-- security is on with no policies and every privilege is revoked (as for attempts).
-- A student has exactly one function, report_question. The queue is read and handled
-- by two functions only the server (service role) may run.
--
-- report_question(question_id, kind, note, attempt_id)
--   - signed in only (not_signed_in);
--   - a student can report only a question they have been given: one that is in a test
--     they have an attempt on (and, when attempt_id is passed, in that attempt's test).
--     Anything else is not_found, so the answer never tells a student which question
--     ids exist in tests they have not taken;
--   - kind is wrong_answer, typo, unclear or other, the note at most 1000 characters
--     after trimming (bad_input);
--   - one open report per student, question and kind: sending it again only replaces
--     the note and does not count against the limit;
--   - at most 20 new reports per student in 24 hours (rate_limited).
--   It returns {id, created}. It never returns a key or any other student's data.
--
-- list_question_reports(status, limit, before)    service role only
--   {items, next}, newest first, status open|seen|fixed|rejected|all, limit 1 to 200,
--   before = the cursor from the last page (a UTC timestamp). Each item carries the
--   report, the reporter's user id and the test slug when the report names an attempt.
--
-- handle_question_report(id, status)              service role only
--   Moves a report to seen, fixed or rejected and stamps handled_at. A report is never
--   reopened (the student sends a new one), so the one-open-report rule cannot clash.
--
-- Deleting a student's account deletes their reports (on delete cascade). Deleting
-- their attempts keeps the report and forgets which attempt it named (set null).
-- delete_my_data() and export_my_data() do not cover this table yet: see
-- docs/BACKEND-REPORTS.md.
--
-- Safe to run again.

create table if not exists public.question_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id text not null check (char_length(question_id) between 1 and 40),
  attempt_id uuid references public.attempts (id) on delete set null,
  kind text not null check (kind in ('wrong_answer', 'typo', 'unclear', 'other')),
  note text check (note is null or char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'seen', 'fixed', 'rejected')),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);

-- one open report per student, question and kind, even with two tabs racing
create unique index if not exists question_reports_one_open
  on public.question_reports (user_id, question_id, kind) where status = 'open';
create index if not exists question_reports_queue
  on public.question_reports (status, created_at desc, id desc);
create index if not exists question_reports_by_user
  on public.question_reports (user_id, created_at);

alter table public.question_reports enable row level security;
revoke all on public.question_reports from anon, authenticated;

create or replace function public.report_question(
  p_question_id text,
  p_kind text,
  p_note text default null,
  p_attempt_id uuid default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q text := btrim(p_question_id);
  n text := nullif(btrim(p_note), '');
  rid uuid;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if q is null or char_length(q) not between 1 and 40 then raise exception 'bad_input'; end if;
  if p_kind is null or p_kind not in ('wrong_answer', 'typo', 'unclear', 'other') then
    raise exception 'bad_input';
  end if;
  if n is not null and char_length(n) > 1000 then raise exception 'bad_input'; end if;

  -- only a question the student has been given
  if not exists (
    select 1
    from public.attempts a
    join public.test_questions tq on tq.test_id = a.test_id
    where a.user_id = uid
      and tq.question_id = q
      and (p_attempt_id is null or a.id = p_attempt_id)
  ) then
    raise exception 'not_found';
  end if;

  -- sending the same report again replaces the note and costs nothing
  update public.question_reports
    set note = n,
        attempt_id = coalesce(p_attempt_id, attempt_id)
    where user_id = uid and question_id = q and kind = p_kind and status = 'open'
    returning id into rid;
  if rid is not null then
    return jsonb_build_object('id', rid, 'created', false);
  end if;

  if (
    select count(*) from public.question_reports
    where user_id = uid and created_at > now() - interval '24 hours'
  ) >= 20 then
    raise exception 'rate_limited';
  end if;

  insert into public.question_reports (user_id, question_id, attempt_id, kind, note)
    values (uid, q, p_attempt_id, p_kind, n)
  on conflict (user_id, question_id, kind) where status = 'open'
    do update set note = excluded.note
  returning id into rid;
  return jsonb_build_object('id', rid, 'created', true);
end $$;

create or replace function public.list_question_reports(
  p_status text default 'open',
  p_limit integer default 50,
  p_before timestamptz default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  out jsonb;
begin
  if p_status is null or p_status not in ('open', 'seen', 'fixed', 'rejected', 'all') then
    raise exception 'bad_input';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then raise exception 'bad_input'; end if;

  with found as (
    select r.*, t.slug as test_slug
    from public.question_reports r
    left join public.attempts a on a.id = r.attempt_id
    left join public.tests t on t.id = a.test_id
    where (p_status = 'all' or r.status = p_status)
      and (p_before is null or r.created_at < p_before)
    order by r.created_at desc, r.id desc
    limit p_limit + 1
  ), shown as (
    select * from found order by created_at desc, id desc limit p_limit
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'userId', s.user_id,
        'questionId', s.question_id,
        'test', s.test_slug,
        'kind', s.kind,
        'note', s.note,
        'status', s.status,
        'createdAt', s.created_at,
        'handledAt', s.handled_at
      ) order by s.created_at desc, s.id desc) from shown s
    ), '[]'::jsonb),
    'next', case
      when (select count(*) from found) > p_limit
        then (select to_char(min(created_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') from shown)
      else null end
  ) into out;
  return out;
end $$;

create or replace function public.handle_question_report(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.question_reports;
begin
  if p_status is null or p_status not in ('seen', 'fixed', 'rejected') then
    raise exception 'bad_input';
  end if;
  update public.question_reports
    set status = p_status, handled_at = now()
    where id = p_id
    returning * into r;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('id', r.id, 'status', r.status, 'handledAt', r.handled_at);
end $$;

-- Postgres lets everyone run a new function by default: close all three, open the
-- student one to signed-in students and the other two to the service role only
-- (where that role exists; it does on Supabase).
revoke all on function public.report_question(text, text, text, uuid),
  public.list_question_reports(text, integer, timestamptz),
  public.handle_question_report(uuid, text)
  from public, anon, authenticated;
grant execute on function public.report_question(text, text, text, uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.list_question_reports(text, integer, timestamptz),
      public.handle_question_report(uuid, text) to service_role;
  end if;
end $$;
