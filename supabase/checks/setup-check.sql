-- Which migrations is this database missing? Paste into the Supabase SQL editor
-- and run. It only reads. Each row is one migration file and true or false.
-- Anything false: run the migrations again (docs/USER-MIGRATIONS.md), which is
-- safe to repeat. 20261220000400_default_privileges.sql leaves nothing to look
-- for, so it is not listed.
with
  fn as (
    select p.proname as name, p.prosrc as body from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  ),
  col as (
    select table_name as t, column_name as c from information_schema.columns
    where table_schema = 'public'
  )
select migration, ok from (values
  ('20261215000000_sheets', to_regclass('public.sheets') is not null),
  ('20261215000100_profiles', to_regclass('public.profiles') is not null),
  ('20261216000000_attempts', to_regclass('public.attempts') is not null),
  ('20261219000000_numeric_questions', exists (select 1 from col where t = 'test_questions' and c = 'kind')),
  ('20261220000000_close_browser_privileges',
    to_regclass('public.sheets') is not null
    and not coalesce(has_table_privilege('anon', to_regclass('public.sheets'), 'select'), true)),
  ('20261220000100_input_limits', exists (select 1 from pg_constraint where conname = 'sheets_total_cap')),
  ('20261220000200_expire_overdue_attempts', exists (select 1 from fn where name = 'expire_overdue_attempts')),
  ('20261220000300_list_my_attempts', exists (select 1 from fn where name = 'list_my_attempts')),
  ('20261220000500_export_delete_my_data', exists (select 1 from fn where name = 'export_my_data')),
  ('20261220000700_list_published_tests', exists (select 1 from fn where name = 'list_published_tests')),
  ('20261220000800_attempt_section_scores', exists (select 1 from fn where name = 'attempt_section_scores')),
  ('20261220001000_question_reports', to_regclass('public.question_reports') is not null),
  ('20261220001100_consents', to_regclass('public.consents') is not null),
  ('20261220001100_my_activity', exists (select 1 from fn where name = 'my_activity')),
  ('20261220001200_bookmarks', to_regclass('public.bookmarks') is not null),
  ('20261221000000_export_delete_all', exists (select 1 from fn where name = 'delete_my_data' and body like '%bookmarks%')),
  ('20261221000100_my_activity_numeric', exists (select 1 from fn where name = 'my_activity' and body like '%chosen_number%')),
  ('20261223000000_attempt_cap', exists (select 1 from fn where name = 'attempts_cap')),
  ('20261224000000_question_expiry', exists (select 1 from col where t = 'test_questions' and c = 'valid_until')),
  ('20261224000100_editor_role', to_regclass('public.editors') is not null),
  ('20261224000200_exam_settings', to_regclass('public.exam_settings') is not null),
  ('20261224000400_close_account', exists (select 1 from fn where name = 'delete_my_account')),
  ('20261224000300_attempt_view_question_id',
    exists (select 1 from fn where name = 'attempt_view' and body like '%questionId%')),
  ('20261224000500_study_profile', exists (select 1 from col where t = 'profiles' and c = 'study_at')),
  ('20261224000600_my_mistakes', exists (select 1 from fn where name = 'list_my_mistakes')),
  ('20261224000700_section_progress', exists (select 1 from fn where name = 'my_section_progress')),
  ('20261224001100_my_saved_questions', exists (select 1 from fn where name = 'list_my_saved_questions')),
  ('20261224001000_mistake_notebooks', to_regclass('public.mistake_notebooks') is not null),
  ('20261224000800_notices', to_regclass('public.notices') is not null),
  ('20261224000900_question_stats', exists (select 1 from fn where name = 'editor_question_stats')),
  ('20261224001200_attempt_answer_timing', exists (select 1 from col where t = 'attempt_answers' and c = 'seconds_spent')),
  ('20261224001300_editor_delete_test', exists (select 1 from fn where name = 'editor_delete_test')),
  ('20261224001400_my_question_reports', exists (select 1 from fn where name = 'list_my_question_reports')),
  ('20261224001500_export_answer_time',
    exists (select 1 from fn where name = 'export_my_data' and body like '%secondsSpent%'))
) as checks (migration, ok)
order by migration;
