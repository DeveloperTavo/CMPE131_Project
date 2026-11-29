import { createClient } from "@/lib/supabase/server";

type Person = { person_id: string; full_name: string | null; direction: string };

export type SharedWithPerson = { userId: string; name: string; canEdit: boolean };

// Everything a page needs to know about one task's sharing
export type ShareInfo = {
  isOwner: boolean; // did I create this task?
  canComplete: boolean; // can I check it off?
  sharedBy: string | null; // if someone shared it with me: their name
  sharedWith: SharedWithPerson[]; // if it's mine: who I shared it with
};

// Loads sharing details for a list of tasks
export async function loadSharing(myId: string, tasks: { id: string; owner_id?: string }[]) {
  const supabase = await createClient();

  // Everyone I'm connected with (names only)
  const { data: people } = await supabase.rpc("get_connections");
  const everyone = (people ?? []) as Person[];
  const nameOf = new Map(everyone.map((p) => [p.person_id, p.full_name || "Someone"]));

  // People I'm allowed to share with (they accepted MY invite)
  const shareable = everyone
    .filter((p) => p.direction === "i_share_with")
    .map((p) => ({ id: p.person_id, name: p.full_name || "Someone" }));

  // Who each task is shared with
  const sharesByTask = new Map<string, { user_id: string; can_edit: boolean }[]>();
  const taskIds = tasks.map((task) => task.id);

  if (taskIds.length > 0) {
    const { data: shares } = await supabase
      .from("task_shares")
      .select("task_id, user_id, can_edit")
      .in("task_id", taskIds);

    for (const share of shares ?? []) {
      const list = sharesByTask.get(share.task_id) ?? [];
      list.push({ user_id: share.user_id, can_edit: share.can_edit });
      sharesByTask.set(share.task_id, list);
    }
  }

  // Answers "what's the sharing situation?" for one task
  function infoFor(task: { id: string; owner_id?: string }): ShareInfo {
    const rows = sharesByTask.get(task.id) ?? [];
    const isOwner = !task.owner_id || task.owner_id === myId;

    if (isOwner) {
      return {
        isOwner: true,
        canComplete: true,
        sharedBy: null,
        sharedWith: rows.map((row) => ({
          userId: row.user_id,
          name: nameOf.get(row.user_id) ?? "Someone",
          canEdit: row.can_edit,
        })),
      };
    }

    // Someone else's task that was shared with me
    const myShare = rows.find((row) => row.user_id === myId);
    return {
      isOwner: false,
      canComplete: myShare?.can_edit ?? false,
      sharedBy: nameOf.get(task.owner_id ?? "") ?? "Someone",
      sharedWith: [],
    };
  }

  return { infoFor, shareable };
}