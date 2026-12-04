-- NOTIFICATIONS: the messages under the bell icon
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade, -- who sees it
  task_id uuid references public.tasks(id) on delete set null,            -- which task it's about
  kind text not null check (kind in ('reminder', 'shared')),
  title text not null,
  body text,
  link text,                    -- where clicking it goes, e.g. '/auto'
  created_at timestamptz not null default now(),
  read_at timestamptz           -- empty = unread
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

create policy "Users can see their own notifications"
  on public.notifications for select
  using (auth.uid() = user_id);

create policy "Users can mark their own notifications"
  on public.notifications for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own notifications"
  on public.notifications for delete
  using (auth.uid() = user_id);

-- Users may ONLY change read_at (mark as read), never the text or link
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- There's no insert rule on purpose: only the server (with the secret key)
-- can create notifications, so nobody can spam someone else's bell.
-- Every task now gets an in-app reminder, even with email and SMS off,
-- so the reminder job picks up ALL tasks whose reminder time has come.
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
      and last_reminded_at is null
      and due_at - make_interval(mins => remind_before_minutes) <= now()
      and due_at > now() - interval '1 day'
    order by due_at
    limit 100
    for update skip locked
  )
  returning *;
$$;

revoke execute on function public.claim_due_reminders() from public, anon, authenticated;
grant execute on function public.claim_due_reminders() to service_role;