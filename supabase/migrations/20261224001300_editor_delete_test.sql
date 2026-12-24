-- An editor removes a test nobody has taken (T-033, queue task t394): a wrong upload or
-- a practice run. A published test must be withdrawn first, and a test with any attempt
-- stays for ever, because students' results point at its questions.
--
--   not_signed_in, not_editor, not_found, test_published, test_has_attempts
--
-- Its questions and keys go with it (on delete cascade). Safe to run again.

create or replace function public.editor_delete_test(p_slug text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.tests;
begin
  perform public.editor_require();
  -- the lock makes a start that is arriving wait, then find no test
  select * into t from public.tests where slug = p_slug for update;
  if not found then raise exception 'not_found'; end if;
  if t.published then raise exception 'test_published'; end if;
  if exists (select 1 from public.attempts a where a.test_id = t.id) then
    raise exception 'test_has_attempts';
  end if;
  delete from public.tests where id = t.id;
  return jsonb_build_object('slug', t.slug, 'deleted', true);
end $$;

revoke all on function public.editor_delete_test(text) from public, anon, authenticated;
grant execute on function public.editor_delete_test(text) to authenticated;
