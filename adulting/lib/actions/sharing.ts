"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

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