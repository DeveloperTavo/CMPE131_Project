"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { FREQUENCY_LABELS } from "@/lib/task-helpers";
import { dateKey } from "@/lib/dates";

// The only values we allow. These match the rules in our database.
const CATEGORIES = ["household", "auto", "health", "finances"];
const FREQUENCIES = Object.keys(FREQUENCY_LABELS); // every allowed repeat option
const REMIND_OPTIONS = [0, 60, 1440, 10080, 43200]; // minutes: due time, 1 hour, 1 day, 1 week, ~1 month
const MAX_YEARS_AHEAD = 10; // tasks can be due up to 10 years from today

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

// The columns we save for a task
type TaskFields = {
  title: string;
  category: string;
  frequency: string;
  notes: string | null;
  due_at: string;
  remind_before_minutes: number;
  notify_email: boolean;
  notify_sms: boolean;
};

function goBackWithError(page: string, message: string): never {
  redirect(`${page}?error=${encodeURIComponent(message)}`);
}

// Reads the New Task / Edit Task form and checks every value.
// Returns the cleaned-up fields, or an error message.
function readTaskForm(
  formData: FormData
): { fields: TaskFields; dueAt: Date } | { error: string } {
  const title = String(formData.get("title") ?? "").trim();
  const category = String(formData.get("category") ?? "");
  const frequency = String(formData.get("frequency") ?? "once");
  const notes = String(formData.get("notes") ?? "").trim();
  const dueAtText = String(formData.get("dueAt") ?? "");
  const remindBefore = Number(formData.get("remindBefore") ?? 0);
  const notifyEmail = formData.get("notifyEmail") === "on";
  const notifySms = formData.get("notifySms") === "on";

  // Never trust the browser alone
  if (!title) return { error: "Please give your task a name." };
  if (title.length > 120) return { error: "Task name is too long (120 characters max)." };
  if (notes.length > 1000) return { error: "Notes are too long (1000 characters max)." };
  if (!CATEGORIES.includes(category)) return { error: "Please pick a category." };
  if (!FREQUENCIES.includes(frequency)) return { error: "Please pick how often it repeats." };
  if (!REMIND_OPTIONS.includes(remindBefore)) return { error: "Please pick when to be reminded." };

  const dueAt = new Date(dueAtText);
  if (!dueAtText || Number.isNaN(dueAt.getTime())) {
    return { error: "Please pick a valid due date and time." };
  }

  return {
    dueAt,
    fields: {
      title,
      category,
      frequency,
      notes: notes || null,
      due_at: dueAt.toISOString(),
      remind_before_minutes: remindBefore,
      notify_email: notifyEmail,
      notify_sms: notifySms,
    },
  };
}

// The due date must be today or later (in the user's time zone), and not too far away.
// Returns an error message, or null if the date is fine.
async function checkDueDate(
  supabase: SupabaseClient,
  userId: string,
  dueAt: Date
): Promise<string | null> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", userId)
    .single();

  const timeZone = profile?.timezone ?? "America/Los_Angeles";
  const now = new Date();

  if (dateKey(dueAt, timeZone) < dateKey(now, timeZone)) {
    return "The due date can't be in the past. Pick today or a later date.";
  }

  const latestAllowed = new Date(now);
  latestAllowed.setFullYear(now.getFullYear() + MAX_YEARS_AHEAD);
  if (dueAt > latestAllowed) {
    return `The due date must be within ${MAX_YEARS_AHEAD} years from today.`;
  }

  return null;
}

// ---------- Create ----------
export async function createTask(formData: FormData) {
  const form = readTaskForm(formData);
  if ("error" in form) goBackWithError("/tasks/new", form.error);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const dateError = await checkDueDate(supabase, user.id, form.dueAt);
  if (dateError) goBackWithError("/tasks/new", dateError);

  // owner_id is filled in automatically with the logged-in user
  const { error } = await supabase.from("tasks").insert(form.fields);

  if (error) {
    goBackWithError("/tasks/new", "Something went wrong saving your task. Please try again.");
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

// ---------- Edit ----------
export async function updateTask(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const editPage = `/tasks/${encodeURIComponent(taskId)}/edit`;

  const form = readTaskForm(formData);
  if ("error" in form) goBackWithError(editPage, form.error);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Make sure it's YOUR task, and see what it looked like before
  const { data: existing } = await supabase
    .from("tasks")
    .select("id, due_at, remind_before_minutes")
    .eq("id", taskId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!existing) goBackWithError(editPage, "You can only edit your own tasks.");

  // Only check the date if it changed. Overdue tasks can still be edited
  // (to fix a typo, say) without being forced to pick a new date.
  const dueChanged = new Date(existing.due_at).getTime() !== form.dueAt.getTime();
  if (dueChanged) {
    const dateError = await checkDueDate(supabase, user.id, form.dueAt);
    if (dateError) goBackWithError(editPage, dateError);
  }

  // New date or new reminder timing? Re-arm the reminder so it fires again.
  const reminderChanged =
    dueChanged || existing.remind_before_minutes !== form.fields.remind_before_minutes;

  const { error } = await supabase
    .from("tasks")
    .update({ ...form.fields, ...(reminderChanged ? { last_reminded_at: null } : {}) })
    .eq("id", taskId)
    .eq("owner_id", user.id);

  if (error) goBackWithError(editPage, "Couldn't save your changes. Please try again.");

  revalidatePath("/", "layout");
  redirect(`/${form.fields.category}`); // back to the task's category page
}

// ---------- Complete ----------
// Marks a task done (and schedules the next one if it repeats).
// Returns an error message, or null if it worked.
export async function completeTask(taskId: string): Promise<{ error: string | null }> {
  if (!taskId) return { error: "Missing task." };

  const supabase = await createClient();

  // Calls the complete_task database function
  const { error } = await supabase.rpc("complete_task", { task_id: taskId });

  if (error) {
    console.error("Could not complete task:", error.message);
    return { error: "Couldn't complete this task. Please try again." };
  }

  // Refresh every page so the finished task disappears everywhere
  revalidatePath("/", "layout");
  return { error: null };
}

// ---------- Delete ----------
// Deletes a task. Only the owner can do this.
// For repeating tasks, this also stops future copies.
export async function deleteTask(taskId: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Please log in again." };

  const { error, count } = await supabase
    .from("tasks")
    .delete({ count: "exact" })
    .eq("id", taskId)
    .eq("owner_id", user.id);

  if (error || count === 0) {
    return { error: "Couldn't delete this task." };
  }

  revalidatePath("/", "layout");
  return { error: null };
}