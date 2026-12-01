-- claim_due_reminders: finds tasks whose reminder time has arrived,
-- marks them as reminded, and returns them, all in one step.
-- Only the server's secret key can run this.
create or replace function public.claim_due_reminders()
returns setof public.tasks
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.tasks
  set last_reminded_at = now()
  where id in (
    select id
    from public.tasks
    where status = 'pending'
      and last_reminded_at is null                -- not reminded yet
      and (notify_email or notify_sms)            -- they want a reminder
      and due_at - make_interval(mins => remind_before_minutes) <= now()  -- reminder time has come
      and due_at > now() - interval '1 day'       -- skip tasks that are long overdue
    order by due_at
    limit 100
    for update skip locked                        -- if two jobs run at once, they never grab the same task
  )
  returning *;
$$;

-- Nobody can call this from the website. Only the server's secret key can.
revoke execute on function public.claim_due_reminders() from public, anon, authenticated;
grant execute on function public.claim_due_reminders() to service_role;