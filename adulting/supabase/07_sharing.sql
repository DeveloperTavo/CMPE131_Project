-- SHARING (part 1): tables, helper functions, and security rules

-- 1. CONNECTIONS: "member can receive tasks shared by owner"
--    Only created by accept_invitation() below, never directly.
create table public.connections (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, member_id),
  check (owner_id <> member_id) -- you can't connect with yourself
);

alter table public.connections enable row level security;

create policy "People can see their own connections"
  on public.connections for select
  using (auth.uid() = owner_id or auth.uid() = member_id);

create policy "Either person can remove a connection"
  on public.connections for delete
  using (auth.uid() = owner_id or auth.uid() = member_id);

-- 2. INVITATIONS: one-time invite links that expire after 7 days
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null default auth.uid()
    references public.profiles(id) on delete cascade,
  -- 64 random characters: impossible to guess
  token text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz
);

alter table public.invitations enable row level security;

create policy "Inviters can see their own invites"
  on public.invitations for select
  using (auth.uid() = inviter_id);

create policy "Users can create their own invites"
  on public.invitations for insert
  with check (auth.uid() = inviter_id);

create policy "Inviters can delete their own invites"
  on public.invitations for delete
  using (auth.uid() = inviter_id);

-- 3. TASK_SHARES: which task is shared with which person
create table public.task_shares (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  can_edit boolean not null default false, -- false = view only
  created_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

create index task_shares_user_idx on public.task_shares (user_id);

alter table public.task_shares enable row level security;

-- 4. HELPER FUNCTIONS used by the security rules
--    "security definer" lets them peek at a table without
--    triggering that table's own rules (which would loop forever).
--    Each one only answers yes/no about the logged-in user.
create or replace function public.is_task_owner(check_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tasks
    where id = check_task_id and owner_id = (select auth.uid())
  );
$$;

create or replace function public.is_shared_with_me(check_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.task_shares
    where task_id = check_task_id and user_id = (select auth.uid())
  );
$$;

create or replace function public.can_edit_task(check_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.task_shares
    where task_id = check_task_id and user_id = (select auth.uid()) and can_edit
  );
$$;

-- 5. SECURITY RULES for task_shares
create policy "Owners and recipients can see shares"
  on public.task_shares for select
  using (user_id = auth.uid() or public.is_task_owner(task_id));

-- You can only share YOUR tasks, and only with people connected to you
create policy "Owners can share with their connections"
  on public.task_shares for insert
  with check (
    public.is_task_owner(task_id)
    and exists (
      select 1 from public.connections c
      where c.owner_id = auth.uid() and c.member_id = task_shares.user_id
    )
  );

create policy "Owners can change permissions"
  on public.task_shares for update
  using (public.is_task_owner(task_id));

-- The owner can stop sharing, and the recipient can leave
create policy "Owners or recipients can remove a share"
  on public.task_shares for delete
  using (public.is_task_owner(task_id) or user_id = auth.uid());

-- 6. Let people see tasks that were shared with them
--    (This ADDS to the existing "view your own tasks" rule.)
create policy "Shared users can view shared tasks"
  on public.tasks for select
  using (public.is_shared_with_me(id));

-- 7. ACCEPT AN INVITE: checks the link, then connects the two people
create or replace function public.accept_invitation(invite_token text)
returns uuid -- the inviter's id
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.invitations%rowtype;
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'You must be logged in';
  end if;

  select * into invite
  from public.invitations
  where token = invite_token
  for update; -- lock it so two people can't use it at the same moment

  if not found then
    raise exception 'This invite link is not valid';
  end if;
  if invite.accepted_at is not null then
    raise exception 'This invite link has already been used';
  end if;
  if invite.expires_at < now() then
    raise exception 'This invite link has expired';
  end if;
  if invite.inviter_id = me then
    raise exception 'You can''t accept your own invite';
  end if;

  insert into public.connections (owner_id, member_id)
  values (invite.inviter_id, me)
  on conflict do nothing; -- already connected? that's fine

  update public.invitations
  set accepted_by = me, accepted_at = now()
  where id = invite.id;

  return invite.inviter_id;
end;
$$;

-- 8. INVITE PREVIEW: "Julie invited you!" before accepting.
--    Returns only the inviter's name, or nothing if the link can't be used.
create or replace function public.invitation_preview(invite_token text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p.full_name, 'Someone')
  from public.invitations i
  join public.profiles p on p.id = i.inviter_id
  where i.token = invite_token
    and i.accepted_at is null
    and i.expires_at > now();
$$;

-- 9. MY PEOPLE: names of everyone I'm connected with.
--    Only shares names, never emails or phone numbers.
create or replace function public.get_connections()
returns table (
  person_id uuid,
  full_name text,
  direction text, -- 'i_share_with' or 'shares_with_me'
  connected_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.member_id, p.full_name, 'i_share_with'::text, c.created_at
  from public.connections c
  join public.profiles p on p.id = c.member_id
  where c.owner_id = (select auth.uid())

  union all

  select c.owner_id, p.full_name, 'shares_with_me'::text, c.created_at
  from public.connections c
  join public.profiles p on p.id = c.owner_id
  where c.member_id = (select auth.uid());
$$;

-- 10. UPDATE complete_task so people with EDIT permission can complete
--     shared tasks, and so repeating shared tasks stay shared.
create or replace function public.complete_task(task_id uuid)
returns uuid
language plpgsql
security definer -- now checks permissions itself (see below)
set search_path = ''
as $$
declare
  t public.tasks%rowtype;
  user_tz text;
  step interval;
  local_due timestamp;
  next_due timestamptz;
  n integer := 0;
  next_id uuid;
begin
  select * into t
  from public.tasks
  where id = complete_task.task_id and status = 'pending';

  if not found then
    raise exception 'Task not found or already completed';
  end if;

  -- Only the owner, or someone with EDIT permission, may complete it
  if t.owner_id is distinct from auth.uid() and not public.can_edit_task(t.id) then
    raise exception 'You do not have permission to complete this task';
  end if;

  update public.tasks
  set status = 'completed', completed_at = now()
  where id = t.id;

  if t.frequency = 'once' then
    return null;
  end if;

  -- Next due date is based on the OWNER's time zone
  select timezone into user_tz from public.profiles where id = t.owner_id;
  user_tz := coalesce(user_tz, 'America/Los_Angeles');

  step := case t.frequency
    when 'daily' then interval '1 day'
    when 'weekly' then interval '1 week'
    when 'monthly' then interval '1 month'
    when 'quarterly' then interval '3 months'
    when 'semiannually' then interval '6 months'
    when 'yearly' then interval '1 year'
  end;

  local_due := t.due_at at time zone user_tz;
  loop
    n := n + 1;
    next_due := (local_due + step * n) at time zone user_tz;
    exit when next_due > now();
  end loop;

  insert into public.tasks
    (owner_id, category, title, notes, due_at, frequency,
     remind_before_minutes, notify_email, notify_sms)
  values
    (t.owner_id, t.category, t.title, t.notes, next_due, t.frequency,
     t.remind_before_minutes, t.notify_email, t.notify_sms)
  returning id into next_id;

  -- Keep the same people (and permissions) on the next one
  insert into public.task_shares (task_id, user_id, can_edit)
  select next_id, s.user_id, s.can_edit
  from public.task_shares s
  where s.task_id = t.id;

  return next_id;
end;
$$;