-- attempts.test_id is a foreign key without an index (Supabase performance
-- advisor, 25 Dec, docs/T-LIVE-readonly-check.md). Without one, every check of
-- a test's attempts (the editor's list, saving or deleting a test) reads the
-- whole table.
--
-- Safe to run again. It does not touch rows.
create index if not exists attempts_test_id_idx on public.attempts (test_id);
