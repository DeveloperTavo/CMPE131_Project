-- LOCK DOWN FUNCTIONS
-- Logged-out visitors can't run any of our functions.
-- Logged-in users can only run the ones the app needs.

-- 1. Nobody who is logged OUT can run these
--    ("public" = everyone, "anon" = logged-out visitors)
revoke execute on function public.accept_invitation(text) from public, anon;
revoke execute on function public.can_edit_task(uuid) from public, anon;
revoke execute on function public.complete_task(uuid) from public, anon;
revoke execute on function public.get_connections() from public, anon;
revoke execute on function public.invitation_preview(text) from public, anon;
revoke execute on function public.is_shared_with_me(uuid) from public, anon;
revoke execute on function public.is_task_owner(uuid) from public, anon;

-- 2. The sign-up trigger runs automatically. NOBODY should call it by hand.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 3. Logged-in users still need these:
--    the app calls them, and the security rules use them
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.can_edit_task(uuid) to authenticated;
grant execute on function public.complete_task(uuid) to authenticated;
grant execute on function public.get_connections() to authenticated;
grant execute on function public.invitation_preview(text) to authenticated;
grant execute on function public.is_shared_with_me(uuid) to authenticated;
grant execute on function public.is_task_owner(uuid) to authenticated;