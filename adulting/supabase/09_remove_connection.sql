-- remove_connection: disconnects two people (both directions)
-- and stops sharing any tasks between them
create or replace function public.remove_connection(person uuid)
returns void
language plpgsql
security invoker -- runs as the logged-in user, so all the normal security rules apply
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'You must be logged in';
  end if;

  -- 1. Unshare tasks between the two people (in both directions)
  delete from public.task_shares s
  using public.tasks t
  where s.task_id = t.id
    and (
      (t.owner_id = me and s.user_id = person)
      or (t.owner_id = person and s.user_id = me)
    );

  -- 2. Remove the connection (in both directions)
  delete from public.connections
  where (owner_id = me and member_id = person)
     or (owner_id = person and member_id = me);
end;
$$;

-- Only logged-in users can run it (same as Commit 17)
revoke execute on function public.remove_connection(uuid) from public, anon;
grant execute on function public.remove_connection(uuid) to authenticated;