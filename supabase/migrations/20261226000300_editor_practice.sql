-- Editors open a published test for section practice from the admin page (T-050).
-- Withdrawing or replacing a test closes practice again, so a new mock saved over
-- an old slug cannot hand out its answers. Safe to run again.

create or replace function public.editor_list_tests()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.editor_require();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'slug', t.slug, 'title', t.title, 'published', t.published, 'inPractice', t.in_practice,
      'durationMinutes', t.duration_minutes,
      'questions', (select count(*) from public.test_questions q where q.test_id = t.id),
      'attempts', (select count(*) from public.attempts a where a.test_id = t.id),
      'validUntil', (select min(q.valid_until) from public.test_questions q where q.test_id = t.id)
    ) order by t.slug), '[]'::jsonb)
    from public.tests t
  );
end $$;

create or replace function public.editor_set_practice(p_slug text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_published boolean;
begin
  perform public.editor_require();
  if p_on is null then raise exception 'bad_input'; end if;
  select published into v_published from public.tests where slug = p_slug for update;
  if not found then raise exception 'not_found'; end if;
  if p_on and not v_published then raise exception 'test_not_published'; end if;
  update public.tests set in_practice = p_on where slug = p_slug;
  return jsonb_build_object('slug', p_slug, 'inPractice', p_on);
end $$;
revoke all on function public.editor_set_practice(text, boolean)
  from public, anon, authenticated;
grant execute on function public.editor_set_practice(text, boolean) to authenticated;

create or replace function public.close_practice_on_withdraw()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.published then new.in_practice := false; end if;
  return new;
end $$;
revoke all on function public.close_practice_on_withdraw()
  from public, anon, authenticated;
drop trigger if exists close_practice_on_withdraw on public.tests;
create trigger close_practice_on_withdraw before update of published on public.tests
  for each row execute function public.close_practice_on_withdraw();
