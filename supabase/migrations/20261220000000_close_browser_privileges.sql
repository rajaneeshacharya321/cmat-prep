-- Closes a gap found by the RLS audit (docs/BACKEND.md box 12, web/src/lib/rls-audit-db.test.ts).
--
-- Supabase gives the anon and authenticated roles every privilege on every new table
-- in public. For sheets and profiles the migrations relied on row level security
-- alone. That covers select, insert, update and delete, but NOT truncate, references
-- and trigger: a role that holds them is not filtered by any policy. So, as first
-- written, anyone who could send SQL as anon or as a signed-in student could have
-- emptied both tables with one TRUNCATE. The site's own requests go through the
-- Supabase API, which does not send TRUNCATE, so nothing was reachable from the app
-- itself; this closes the door for good and keeps the next table honest.
--
-- After this migration:
--   anon           nothing on sheets or profiles.
--   authenticated  only the commands that have a policy: select, insert and delete on
--                  sheets (a handed-in sheet never changes), and select, insert,
--                  update and delete on profiles. No truncate, references or trigger.
--
-- Safe to run again. It does not touch rows or policies.

revoke all on public.sheets, public.profiles from anon;
revoke all on public.sheets, public.profiles from authenticated;

grant select, insert, delete on public.sheets to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
