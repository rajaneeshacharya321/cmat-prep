-- Notices: dated news with a link to where it came from (T-038, T-033).
--
-- Editors write them (the editors table, 20261224000100_editor_role.sql); anyone
-- may read the published ones through list_notices(). No browser role can read
-- or write the table itself. A notice without an https source and both dates
-- cannot be stored.
--
-- Safe to run again. Needs 20261224000100_editor_role.sql.
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  source_url text not null check (source_url ~ '^https://[^\s]+$' and length(source_url) <= 500),
  published_on date not null,
  checked_on date not null,
  event_on date,
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.notices enable row level security;
revoke all on public.notices from anon, authenticated;

create or replace function public.notice_json(n public.notices)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', n.id, 'title', n.title, 'sourceUrl', n.source_url,
    'publishedOn', n.published_on, 'checkedOn', n.checked_on, 'eventOn', n.event_on
  ))
$$;

create or replace function public.list_notices()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.notice_json(n) order by n.published_on desc, n.id), '[]'::jsonb)
  from (
    select * from public.notices where published order by published_on desc, id limit 100
  ) n
$$;

create or replace function public.editor_list_notices()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.editor_require();
  return (
    select coalesce(jsonb_agg(
      public.notice_json(n) || jsonb_build_object('published', n.published)
      order by n.published_on desc, n.id), '[]'::jsonb)
    from (select * from public.notices order by published_on desc, id limit 200) n
  );
end $$;

-- A new notice when p_notice has no id, otherwise that notice replaced.
create or replace function public.editor_save_notice(p_notice jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.editor_require();
  if jsonb_typeof(p_notice) is distinct from 'object'
    or jsonb_typeof(p_notice -> 'published') is distinct from 'boolean'
  then
    raise exception 'bad_input';
  end if;
  begin
    v_id := (p_notice ->> 'id')::uuid;
    if v_id is null then
      if (select count(*) from public.notices) >= 200 then raise exception 'too_many_notices'; end if;
      insert into public.notices (title, source_url, published_on, checked_on, event_on, published)
      values (btrim(p_notice ->> 'title'), p_notice ->> 'sourceUrl',
        (p_notice ->> 'publishedOn')::date, (p_notice ->> 'checkedOn')::date,
        (p_notice ->> 'eventOn')::date, (p_notice ->> 'published')::boolean)
      returning id into v_id;
    else
      update public.notices set
        title = btrim(p_notice ->> 'title'), source_url = p_notice ->> 'sourceUrl',
        published_on = (p_notice ->> 'publishedOn')::date,
        checked_on = (p_notice ->> 'checkedOn')::date,
        event_on = (p_notice ->> 'eventOn')::date,
        published = (p_notice ->> 'published')::boolean, updated_at = now()
      where id = v_id;
      if not found then raise exception 'not_found'; end if;
    end if;
  exception
    when check_violation or not_null_violation or invalid_text_representation
      or invalid_datetime_format or datetime_field_overflow then
      raise exception 'bad_input';
  end;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.editor_delete_notice(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.editor_require();
  delete from public.notices where id = p_id;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('id', p_id);
end $$;

revoke all on function public.notice_json(public.notices), public.list_notices(),
  public.editor_list_notices(), public.editor_save_notice(jsonb),
  public.editor_delete_notice(uuid)
  from public, anon, authenticated;
grant execute on function public.list_notices() to anon, authenticated;
grant execute on function public.editor_list_notices(), public.editor_save_notice(jsonb),
  public.editor_delete_notice(uuid)
  to authenticated;
