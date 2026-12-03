-- REMINDER TIMER
-- Every 5 minutes, the database asks the website to send due reminders.
-- Before running this, once per project:
--   1. Turn on the pg_cron and pg_net extensions (Database → Extensions)
--   2. Save two secrets in Supabase Vault from the SQL Editor (never commit them!):
--        select vault.create_secret('https://YOUR-SITE.vercel.app/api/reminders/send', 'reminders_url');
--        select vault.create_secret('YOUR_CRON_SECRET', 'cron_secret');
select cron.schedule(
  'send-due-reminders',  -- the timer's name
  '*/5 * * * *',         -- every 5 minutes
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_url'),
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 30000
  );
  $$
);