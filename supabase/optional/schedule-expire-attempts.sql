-- OPTIONAL, not a migration: run the sweep for abandoned attempts every 10 minutes
-- (queue task t46, follow-up of t41; see docs/BACKEND-EXPIRY.md).
--
-- It lives outside supabase/migrations on purpose. It needs the pg_cron extension, which
-- is off until you switch it on (Supabase dashboard > Database > Extensions > pg_cron),
-- and every test replays all the files in supabase/migrations.
--
-- Run it by hand in the Supabase SQL editor, after migration 20261220000200_expire_overdue_attempts.sql.
-- No key is involved: the job runs inside the database as the role that scheduled it
-- (postgres), which may run the function. Safe to run again: scheduling a job with the
-- same name replaces it, so there is only ever one.
--
-- To stop it later, run:
--   select cron.unschedule('expire-overdue-attempts');
-- To see its runs:
--   select * from cron.job_run_details order by start_time desc limit 20;

create extension if not exists pg_cron;

select cron.schedule(
  'expire-overdue-attempts',
  '*/10 * * * *',
  $$select public.expire_overdue_attempts()$$
);
