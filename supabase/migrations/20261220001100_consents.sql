-- Consents: what a student accepted and when (queue task t55, notes in
-- docs/BACKEND-CONSENTS.md; plan: docs/DATA.md section 3, D-012).
--
-- One row per decision, never changed afterwards. When a student accepts the terms,
-- later turns analytics off, or a new version of the privacy text comes out, that is
-- a NEW row; the old rows stay as the history. The current state of a kind is its
-- newest row. A trigger refuses every UPDATE, even from the table's owner, so the
-- history cannot be rewritten by a bug in a function.
--
-- No browser role has any access to the table (row level security on with no
-- policies, privileges revoked). A signed-in student gets two functions:
--   record_consent(kind, version, accepted)  adds a row (kind is terms, privacy,
--       analytics or email; version is the text of the version they saw, 1 to 40
--       characters). Sending the state that is already the newest one for that kind
--       and version changes nothing and says recorded = false.
--   my_consents()  the newest row of each kind that has one.
-- At most 200 rows per student, so one account cannot fill the table.
--
-- This migration also replaces export_my_data() and delete_my_data() (made in
-- 20261220000500, docs/BACKEND-DATA.md) so a student's export holds their consent
-- history and "delete my data" removes it too. Nothing else in them changes.
--
-- Safe to run again.

create table if not exists public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('terms', 'privacy', 'analytics', 'email')),
  version text not null check (char_length(version) between 1 and 40),
  accepted boolean not null,
  at timestamptz not null default now()
);

create index if not exists consents_user_kind_at
  on public.consents (user_id, kind, at desc, id desc);

alter table public.consents enable row level security;
revoke all on public.consents from anon, authenticated;
revoke all on sequence public.consents_id_seq from anon, authenticated;

-- append-only: a change is a new row, never an update
create or replace function public.consents_no_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'consents_append_only' using errcode = '55000';
end $$;
revoke all on function public.consents_no_update() from public, anon, authenticated;

drop trigger if exists consents_no_update on public.consents;
create trigger consents_no_update before update on public.consents
  for each row execute function public.consents_no_update();

create or replace function public.record_consent(
  p_kind text,
  p_version text,
  p_accepted boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ver text := btrim(p_version);
  latest public.consents;
  made public.consents;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_kind is null or p_kind not in ('terms', 'privacy', 'analytics', 'email')
     or ver is null or char_length(ver) not between 1 and 40
     or p_accepted is null then
    raise exception 'bad_input';
  end if;

  -- two tabs saving at once: one at a time per student
  perform pg_advisory_xact_lock(hashtextextended('consents:' || uid::text, 0));

  select * into latest from public.consents
    where user_id = uid and kind = p_kind
    order by at desc, id desc limit 1;
  if found and latest.version = ver and latest.accepted = p_accepted then
    return jsonb_build_object(
      'kind', latest.kind, 'version', latest.version,
      'accepted', latest.accepted, 'at', latest.at, 'recorded', false);
  end if;

  if (select count(*) from public.consents where user_id = uid) >= 200 then
    raise exception 'limit_reached';
  end if;

  insert into public.consents (user_id, kind, version, accepted)
    values (uid, p_kind, ver, p_accepted)
    returning * into made;
  return jsonb_build_object(
    'kind', made.kind, 'version', made.version,
    'accepted', made.accepted, 'at', made.at, 'recorded', true);
end $$;

create or replace function public.my_consents()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'kind', c.kind, 'version', c.version, 'accepted', c.accepted, 'at', c.at
    ) order by case c.kind when 'terms' then 1 when 'privacy' then 2
                 when 'analytics' then 3 else 4 end), '[]'::jsonb)
    from (
      select distinct on (kind) kind, version, accepted, at
      from public.consents
      where user_id = uid
      order by kind, at desc, id desc
    ) c
  );
end $$;

-- export_my_data(): the same as before, plus the consent history (oldest first)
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
    )
  );
end $$;

-- delete_my_data(): the same as before, plus the consent rows
create or replace function public.delete_my_data()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n_answers integer;
  n_attempts integer;
  n_sheets integer;
  n_profiles integer;
  n_consents integer;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  -- count the answers first: they are removed with their attempt
  select count(*) into n_answers
    from public.attempt_answers x
    join public.attempts a on a.id = x.attempt_id
    where a.user_id = uid;

  with gone as (delete from public.attempts where user_id = uid returning 1)
    select count(*) into n_attempts from gone;
  with gone as (delete from public.sheets where user_id = uid returning 1)
    select count(*) into n_sheets from gone;
  with gone as (delete from public.profiles where user_id = uid returning 1)
    select count(*) into n_profiles from gone;
  with gone as (delete from public.consents where user_id = uid returning 1)
    select count(*) into n_consents from gone;

  return jsonb_build_object(
    'deleted', jsonb_build_object(
      'attempts', n_attempts,
      'answers', case when n_attempts = 0 then 0 else n_answers end,
      'sheets', n_sheets,
      'profile', n_profiles,
      'consents', n_consents
    )
  );
end $$;

-- Postgres lets everyone run a new function by default: close them, then open to
-- signed-in students only.
revoke all on function public.record_consent(text, text, boolean),
  public.my_consents(), public.export_my_data(), public.delete_my_data()
  from public, anon, authenticated;
grant execute on function public.record_consent(text, text, boolean),
  public.my_consents(), public.export_my_data(), public.delete_my_data()
  to authenticated;
