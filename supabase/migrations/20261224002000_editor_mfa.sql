-- T-090: an editor account must complete a second factor before using any
-- privileged editor RPC. Supabase Auth signs the JWT; auth.jwt() reads its AAL
-- claim, so the browser cannot promote itself by sending a request parameter.
--
-- Editors first enroll a TOTP factor from /account. Once a verified factor is
-- present, Supabase issues aal2 only after the user completes its challenge.
-- This function is called by every editor_* RPC, including the server-only
-- editor_require helper; students and their own data RPCs are unaffected.
create or replace function public.editor_require()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.editors e where e.user_id = auth.uid()) then
    raise exception 'not_editor';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'editor_mfa_required';
  end if;
end $$;
