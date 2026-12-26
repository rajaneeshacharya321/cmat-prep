-- Which migrations is this database missing? Paste into the Supabase SQL editor
-- and run. It only reads. Each row is one migration file and true or false.
-- Anything false: run the migrations again (docs/USER-MIGRATIONS.md), which is
-- safe to repeat. The default-privilege migration is checked for the postgres
-- role that runs this script; Supabase-owned roles keep their own defaults.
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
  ('20261220000400_default_privileges',
    (select count(*) = 3 from pg_default_acl d
      where d.defaclrole = 'postgres'::regrole
        and d.defaclnamespace = 'public'::regnamespace
        and d.defaclobjtype in ('r', 'S', 'f')
        and not exists (
          select 1 from aclexplode(d.defaclacl) a
          where a.grantee in ('anon'::regrole, 'authenticated'::regrole)
        ))),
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
    exists (select 1 from fn where name = 'export_my_data' and body like '%secondsSpent%')),
  ('20261224001600_attempt_answer_revisions',
    exists (select 1 from col where t = 'attempt_answers' and c = 'revision')
    and exists (select 1 from col where t = 'attempt_answers' and c = 'client_id')
    and to_regclass('public.attempt_answer_operations') is not null
    and exists (select 1 from fn where name = 'save_answers'
      and body like '%baseRevision%' and body like '%operationId%')),
  ('20261224001700_section_timing',
    exists (select 1 from fn where name = 'my_section_timing'
      and body like '%seconds_spent%' and body like '%timing_enabled%')),
  ('20261224001800_resume_withdrawn_test',
    exists (select 1 from fn where name = 'start_attempt'
      and body like '%where slug = p_slug%'
      and body like '%where user_id = uid and test_id = t.id and status = ''in_progress''%'
      and body like '%if not t.published then raise exception ''not_found''%')),
  ('20261224001900_attempt_current_position',
    exists (select 1 from col where t = 'attempts' and c = 'current_position')
    and exists (select 1 from col where t = 'attempts' and c = 'position_revision')
    and exists (select 1 from fn where name = 'set_attempt_position'
      and body like '%user_id = auth.uid()%')),
  ('20261224002000_editor_mfa',
    exists (select 1 from fn where name = 'editor_require'
      and body like '%auth.jwt()%'
      and body like '%editor_mfa_required%')),
  ('20261225000000_attempts_test_id_index',
    to_regclass('public.attempts_test_id_idx') is not null),
  ('20261226000000_section_practice',
    exists (select 1 from col where t = 'tests' and c = 'in_practice')
    and exists (select 1 from fn where name = 'check_practice_answer')),
  ('20261226000100_practice_mistakes',
    exists (select 1 from col where t = 'practice_answers' and c = 'answered_at')),
  ('20261226000200_clear_save_records',
    exists (select 1 from fn where name = 'expire_overdue_attempts'
      and body like '%attempt_answer_operations%')),
  ('20261226000300_editor_practice',
    exists (select 1 from fn where name = 'editor_set_practice'))
) as checks (migration, ok)
order by migration;
