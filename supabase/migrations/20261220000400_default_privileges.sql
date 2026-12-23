-- Safe by default: a table, sequence or function made in public from now on is closed
-- to the browser roles until a migration opens it (BACKEND.md box 12d "later step",
-- queue task t42).
--
-- Supabase gives anon and authenticated every privilege on every new table and
-- sequence in public, and execute on every new function (default privileges). The
-- migrations so far close each object by hand (revoke all ... then grant what is
-- needed), and the RLS audit (web/src/lib/rls-audit-db.test.ts) proves they did. One
-- forgotten revoke on a later table would have left it open, because row level
-- security does not cover truncate, references or trigger (see
-- 20261220000000_close_browser_privileges.sql). This removes the default so the safe
-- state needs no remembering.
--
-- What it does, for objects made from now on by the role that runs this file (the
-- postgres role in the Supabase SQL editor):
--   tables      anon and authenticated get nothing; grant what a policy needs.
--   sequences   the same.
--   functions   Supabase's own default grant to anon and authenticated is removed.
--
-- What it does NOT do:
--   - It does not touch any object that exists. Every table and function made so far
--     keeps exactly the privileges it has (the audit test covers them).
--   - It does not touch service_role, which bypasses row level security anyway, or
--     any role Supabase owns.
--   - Postgres itself grants execute on every new function to PUBLIC, which a
--     schema-level default cannot take back (only a default for every schema could,
--     and that would also change extension functions). So a new function still needs
--     `revoke all on function ... from public, anon, authenticated;` followed by the
--     grant it needs, as every migration here already does.
--   - Objects made by a different role (supabase_admin, for example) follow that
--     role's own defaults, which this file does not change.
--
-- Safe to run again. It does not touch rows.

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
