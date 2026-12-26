-- Server-authoritative per-question revisions for concurrent attempt clients (T-438).
-- A client can only replace the answer revision it actually read. Different
-- questions merge independently; stale edits return the canonical row to resolve.
-- No answer key or grading data is added to the open-attempt response.

alter table public.attempt_answers
  add column if not exists revision bigint not null default 0,
  add column if not exists client_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'attempt_answers_revision_check'
      and conrelid = 'public.attempt_answers'::regclass
  ) then
    alter table public.attempt_answers
      add constraint attempt_answers_revision_check check (revision >= 0);
  end if;
end $$;

create table if not exists public.attempt_answer_operations (
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  operation_id uuid not null,
  position integer not null check (position >= 0),
  client_id uuid not null,
  client_seq bigint not null check (client_seq >= 0),
  accepted_revision bigint not null check (accepted_revision > 0),
  chosen smallint,
  chosen_number numeric,
  flagged boolean not null,
  seconds_spent integer,
  created_at timestamptz not null default now(),
  primary key (attempt_id, operation_id)
);

alter table public.attempt_answer_operations enable row level security;
revoke all on public.attempt_answer_operations from public, anon, authenticated;

create or replace function public.attempt_view(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id,
    'test', t.slug,
    'title', t.title,
    'status', a.status,
    'startedAt', a.started_at,
    'endsAt', a.ends_at,
    'serverNow', now(),
    'timingTracked', a.timing_enabled,
    'questions', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'position', q.position, 'section', q.section, 'stem', q.stem, 'options', q.options,
          'kind', q.kind, 'unit', q.unit,
          'chosen', ans.chosen, 'number', ans.chosen_number,
          'flagged', coalesce(ans.flagged, false),
          'seq', coalesce(ans.client_seq, 0),
          'revision', coalesce(ans.revision, 0),
          'secondsSpent', ans.seconds_spent
        ) || case when a.status = 'in_progress' then '{}'::jsonb
             else jsonb_build_object(
               'questionId', q.question_id, 'correct', k.correct,
               'correctNumber', k.correct_number, 'tolerance', k.tolerance,
               'explanation', k.explanation
             ) end
        order by q.position), '[]'::jsonb)
      from public.test_questions q
      left join public.answer_keys k on k.test_id = q.test_id and k.position = q.position
      left join public.attempt_answers ans on ans.attempt_id = a.id and ans.position = q.position
      where q.test_id = a.test_id
    ),
    'result', case when a.status = 'in_progress' then null else jsonb_build_object(
      'score', a.score, 'correct', a.correct_count, 'wrong', a.wrong_count,
      'blank', a.blank_count, 'sections', a.sections, 'submittedAt', a.submitted_at,
      'marksPerCorrect', a.marks_per_correct,
      'marksLostPerWrong', a.marks_lost_per_wrong) end
  )
  from public.attempts a join public.tests t on t.id = a.test_id
  where a.id = p_id
$$;

create or replace function public.save_answers(p_id uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.attempts;
  x record;
  cur public.attempt_answers;
  prior_op public.attempt_answer_operations;
  op_exists boolean;
  accepted jsonb := '[]'::jsonb;
  conflicts jsonb := '[]'::jsonb;
  saved boolean := true;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into a from public.attempts
    where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if a.status <> 'in_progress' then
    return jsonb_build_object(
      'saved', false, 'status', a.status, 'accepted', accepted, 'conflicts', conflicts
    );
  end if;
  -- five seconds of grace for a save that was already on its way at the bell
  if now() > a.ends_at + interval '5 seconds' then
    perform public.attempt_finish(a.id);
    return jsonb_build_object(
      'saved', false, 'status', 'expired', 'accepted', accepted, 'conflicts', conflicts
    );
  end if;
  if jsonb_typeof(p_answers) is distinct from 'array'
    or jsonb_array_length(p_answers) > 500 then
    raise exception 'bad_input';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_answers) as e
    where jsonb_typeof(e) <> 'object'
      or jsonb_typeof(e -> 'number') not in ('number', 'null')
      or jsonb_typeof(e -> 'baseRevision') is distinct from 'number'
      or (e ->> 'baseRevision') !~ '^[0-9]+$'
      or jsonb_typeof(e -> 'clientId') is distinct from 'string'
      or (e ->> 'clientId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(e -> 'operationId') is distinct from 'string'
      or (e ->> 'operationId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) then
    raise exception 'bad_input';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_answers) as item(
      position int, chosen smallint, number numeric, flagged boolean,
      seq bigint, "secondsSpent" int, "baseRevision" bigint, "clientId" uuid,
      "operationId" uuid
    )
    where item.position is null or item.position < 0
      or item.seq is null or item.seq < 0
      or item."baseRevision" is null or item."baseRevision" < 0
      or item."clientId" is null
      or (item.chosen is not null and item.chosen not between 0 and 3)
      or (item.number is not null and abs(item.number) >= 1e15)
      or (item."secondsSpent" is not null and
        (item."secondsSpent" < 0 or item."secondsSpent" > 21600))
  ) then
    raise exception 'bad_input';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_answers) as item(position int, chosen smallint, number numeric)
    join public.test_questions q on q.test_id = a.test_id and q.position = item.position
    where (q.kind = 'numeric' and item.chosen is not null)
      or (q.kind = 'choice' and item.number is not null)
  ) then
    raise exception 'bad_input';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_answers) as item(position int)
    where not exists (
      select 1 from public.test_questions q
      where q.test_id = a.test_id and q.position = item.position
    )
  ) then
    raise exception 'bad_input';
  end if;
  if (select count(*) from jsonb_to_recordset(p_answers) as item(position int))
    <> (select count(distinct item.position)
        from jsonb_to_recordset(p_answers) as item(position int)) then
    raise exception 'bad_input';
  end if;

  -- Locking the parent attempt serializes competing writes to its question rows.
  -- The revision comparison is per question, so edits to different questions merge.
  for x in
    select * from jsonb_to_recordset(p_answers) as item(
      position int, chosen smallint, number numeric, flagged boolean,
      seq bigint, "secondsSpent" int, "baseRevision" bigint, "clientId" uuid,
      "operationId" uuid
    )
    order by position
  loop
    -- Durable operation IDs make a retry idempotent even after a later edit.
    select * into prior_op from public.attempt_answer_operations
      where attempt_id = a.id and operation_id = x."operationId" for update;
    op_exists := found;
    if op_exists then
      select * into cur from public.attempt_answers
        where attempt_id = a.id and position = x.position for update;
      if not found
        or prior_op.position <> x.position
        or prior_op.client_id <> x."clientId"
        or prior_op.client_seq <> x.seq
        or prior_op.chosen is distinct from x.chosen
        or prior_op.chosen_number is distinct from x.number
        or prior_op.flagged is distinct from coalesce(x.flagged, false)
        or prior_op.seconds_spent is distinct from x."secondsSpent" then
        raise exception 'bad_input';
      end if;
      accepted := accepted || jsonb_build_array(jsonb_build_object(
        'position', x.position, 'seq', x.seq, 'operationId', x."operationId",
        'acceptedRevision', prior_op.accepted_revision,
        'revision', cur.revision, 'currentSeq', cur.client_seq,
        'chosen', cur.chosen, 'number', cur.chosen_number, 'flagged', cur.flagged,
        'secondsSpent', cur.seconds_spent
      ));
      continue;
    end if;

    select * into cur from public.attempt_answers
      where attempt_id = a.id and position = x.position for update;

    if found and (
      x."baseRevision" <> cur.revision
      or (cur.client_id = x."clientId" and x.seq <= cur.client_seq)
    ) then
      if x."secondsSpent" is not null
        and not (cur.client_id = x."clientId" and x.seq <= cur.client_seq) then
        update public.attempt_answers
          set seconds_spent = greatest(coalesce(seconds_spent, 0), x."secondsSpent")
          where attempt_id = a.id and position = x.position
          returning * into cur;
      end if;
      conflicts := conflicts || jsonb_build_array(jsonb_build_object(
        'position', x.position, 'seq', x.seq, 'operationId', x."operationId",
        'revision', cur.revision, 'currentSeq', cur.client_seq,
        'chosen', cur.chosen, 'number', cur.chosen_number,
        'flagged', cur.flagged, 'secondsSpent', cur.seconds_spent
      ));
    elsif found then
      update public.attempt_answers set
        chosen = x.chosen,
        chosen_number = x.number,
        flagged = coalesce(x.flagged, false),
        client_seq = x.seq,
        client_id = x."clientId",
        revision = revision + 1,
        seconds_spent = case when x."secondsSpent" is null then seconds_spent
          else greatest(coalesce(seconds_spent, 0), x."secondsSpent") end
      where attempt_id = a.id and position = x.position
      returning * into cur;
      if (select count(*) from public.attempt_answer_operations where attempt_id = a.id) >= 20000 then
        raise exception 'too_many_operations';
      end if;
      insert into public.attempt_answer_operations (
        attempt_id, operation_id, position, client_id, client_seq,
        accepted_revision, chosen, chosen_number, flagged, seconds_spent
      ) values (
        a.id, x."operationId", x.position, x."clientId", x.seq,
        cur.revision, x.chosen, x.number, coalesce(x.flagged, false), x."secondsSpent"
      );
      accepted := accepted || jsonb_build_array(jsonb_build_object(
        'position', x.position, 'seq', x.seq, 'operationId', x."operationId",
        'acceptedRevision', cur.revision, 'revision', cur.revision,
        'currentSeq', cur.client_seq,
        'chosen', cur.chosen, 'number', cur.chosen_number,
        'flagged', cur.flagged, 'secondsSpent', cur.seconds_spent
      ));
    elsif x."baseRevision" = 0 then
      insert into public.attempt_answers (
        attempt_id, position, chosen, chosen_number, flagged, client_seq,
        client_id, revision, seconds_spent
      ) values (
        a.id, x.position, x.chosen, x.number, coalesce(x.flagged, false), x.seq,
        x."clientId", 1, x."secondsSpent"
      )
      returning * into cur;
      if (select count(*) from public.attempt_answer_operations where attempt_id = a.id) >= 20000 then
        raise exception 'too_many_operations';
      end if;
      insert into public.attempt_answer_operations (
        attempt_id, operation_id, position, client_id, client_seq,
        accepted_revision, chosen, chosen_number, flagged, seconds_spent
      ) values (
        a.id, x."operationId", x.position, x."clientId", x.seq,
        cur.revision, x.chosen, x.number, coalesce(x.flagged, false), x."secondsSpent"
      );
      accepted := accepted || jsonb_build_array(jsonb_build_object(
        'position', x.position, 'seq', x.seq, 'operationId', x."operationId",
        'acceptedRevision', cur.revision, 'revision', cur.revision,
        'currentSeq', cur.client_seq,
        'chosen', cur.chosen, 'number', cur.chosen_number,
        'flagged', cur.flagged, 'secondsSpent', cur.seconds_spent
      ));
    else
      conflicts := conflicts || jsonb_build_array(jsonb_build_object(
        'position', x.position, 'seq', x.seq, 'operationId', x."operationId",
        'revision', 0, 'currentSeq', 0, 'chosen', null, 'number', null,
        'flagged', false, 'secondsSpent', null
      ));
    end if;
  end loop;

  saved := jsonb_array_length(conflicts) = 0;
  return jsonb_build_object(
    'saved', saved, 'status', 'in_progress',
    'accepted', accepted, 'conflicts', conflicts
  );
end $$;

revoke all on function public.attempt_view(uuid), public.save_answers(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_answers(uuid, jsonb) to authenticated;
