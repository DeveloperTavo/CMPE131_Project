"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Creates a new one-time invite link and returns its secret token
export async function createInvitation(): Promise<{ token: string | null; error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { token: null, error: "Please log in again." };

  const { data, error } = await supabase
    .from("invitations")
    .insert({ inviter_id: user.id })
    .select("token")
    .single();

  if (error || !data) {
    return { token: null, error: "Couldn't create an invite link. Please try again." };
  }

  revalidatePath("/invite");
  return { token: data.token, error: null };
}

// Deletes an invite link that hasn't been used yet
export async function cancelInvitation(invitationId: string) {
  const supabase = await createClient();
  await supabase.from("invitations").delete().eq("id", invitationId);
  revalidatePath("/invite");
}

// Accepts an invite (used by the Join page's form)
export async function acceptInvitation(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const supabase = await createClient();

  // Checks the link and connects the two people (see 07_sharing.sql)
  const { error } = await supabase.rpc("accept_invitation", { invite_token: token });

  if (error) {
    redirect(`/join/${encodeURIComponent(token)}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath("/", "layout");
  redirect("/invite?joined=1");
}

// Disconnects from someone and unshares tasks between you
export async function removeConnection(personId: string) {
  const supabase = await createClient();
  await supabase.rpc("remove_connection", { person: personId });
  revalidatePath("/", "layout");
}

type ShareChoice = { userId: string; access: string }; // access: "none", "view", or "edit"

// Saves who a task is shared with, and whether they can view or edit
export async function updateTaskShares(
  taskId: string,
  choices: ShareChoice[]
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Please log in again." };

  // Make sure this is YOUR task (the database also checks this)
  const { data: task } = await supabase
    .from("tasks")
    .select("id, title")
    .eq("id", taskId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!task) return { error: "You can only share your own tasks." };

  // Who it's shared with right now, so we can spot NEW people
  const { data: currentShares } = await supabase
    .from("task_shares")
    .select("user_id")
    .eq("task_id", taskId);
  const alreadyShared = new Set((currentShares ?? []).map((share) => String(share.user_id)));
  const newlyShared: string[] = [];

  for (const choice of choices) {
    if (choice.access === "none") {
      // Stop sharing with this person
      await supabase
        .from("task_shares")
        .delete()
        .eq("task_id", taskId)
        .eq("user_id", choice.userId);
    } else if (choice.access === "view" || choice.access === "edit") {
      // Share (or change their permission)
      const { error } = await supabase.from("task_shares").upsert({
        task_id: taskId,
        user_id: choice.userId,
        can_edit: choice.access === "edit",
      });

      if (error) {
        return { error: "Couldn't share with one of the people you picked. Are you still connected?" };
      }

      if (!alreadyShared.has(choice.userId)) newlyShared.push(choice.userId);
    }
  }

  // Let NEW people know, under their bell. Only the server can create notifications,
  // so this uses the admin connection, with text WE write (never user-supplied links).
  if (newlyShared.length > 0 && process.env.SUPABASE_SECRET_KEY) {
    const { data: me } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .single();
    const myName = me?.full_name || "Someone";

    await createAdminClient()
      .from("notifications")
      .insert(
        newlyShared.map((userId) => ({
          user_id: userId,
          task_id: taskId,
          kind: "shared",
          title: `${myName} shared a task with you`,
          body: task.title,
          link: "/shared",
        }))
      );
  }

  revalidatePath("/", "layout");
  return { error: null };
}