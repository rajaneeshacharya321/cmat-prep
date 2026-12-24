-- delete_my_account(): removes the caller's data and then the sign-in itself (T-219).
-- The caller only, no arguments, so no one can name another account. Every table
-- that holds a student's rows references auth.users on delete cascade.
-- Safe to run again. It touches no rows by itself.

create or replace function public.delete_my_account()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  -- the ordered delete first (reports before attempts), then the sign-in
  perform public.delete_my_data();
  delete from auth.users where id = uid;

  return jsonb_build_object('closed', true);
end $$;

revoke all on function public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;
