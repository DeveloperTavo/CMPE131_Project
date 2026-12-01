import "server-only";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { CATEGORY_INFO, type Category } from "@/lib/task-helpers";

type DueTask = {
  id: string;
  owner_id: string;
  title: string;
  category: Category;
  notes: string | null;
  due_at: string;
  notify_email: boolean;
  notify_sms: boolean;
};

type Person = {
  email: string | null;
  name: string | null;
  timeZone: string;
  wantsEmail: boolean;
};

type AdminClient = ReturnType<typeof createAdminClient>;

// Finds every task whose reminder time has arrived and emails the right people.
export async function sendDueReminders() {
  const supabase = createAdminClient();
  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = process.env.REMINDER_FROM_EMAIL || "Adulting <onboarding@resend.dev>";
  const appUrl = process.env.APP_URL || "http://localhost:3000";

  // 1. Grab due reminders (and mark them, so they're never sent twice)
  const { data, error } = await supabase.rpc("claim_due_reminders");
  if (error) {
    return { tasksChecked: 0, emailsSent: 0, failures: [`Couldn't load reminders: ${error.message}`] };
  }
  const tasks = (data ?? []) as DueTask[];

  // Remember people we've already looked up during this run
  const people = new Map<string, Person>();
  async function getPerson(userId: string): Promise<Person> {
    const saved = people.get(userId);
    if (saved) return saved;
    const person = await loadPerson(supabase, userId);
    people.set(userId, person);
    return person;
  }

  let emailsSent = 0;
  const failures: string[] = [];

  for (const task of tasks) {
    if (!task.notify_email) continue;

    // 2. Who should hear about it: the owner + everyone it's shared with
    const { data: shares } = await supabase
      .from("task_shares")
      .select("user_id")
      .eq("task_id", task.id);

    const recipientIds = [task.owner_id, ...(shares ?? []).map((s) => String(s.user_id))];
    const owner = await getPerson(task.owner_id);

    // 3. Email each of them
    for (const userId of recipientIds) {
      const person = await getPerson(userId);
      if (!person.email || !person.wantsEmail) continue;

      const email = buildReminderEmail({
        task,
        person,
        sharedBy: userId === task.owner_id ? null : owner.name || "Someone",
        appUrl,
      });

      const { error: sendError } = await resend.emails.send({
        from,
        to: person.email,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });

      if (sendError) {
        failures.push(`"${task.title}" to ${person.email}: ${sendError.message}`);
      } else {
        emailsSent++;
      }

      await wait(600); // Resend's free plan allows about 2 emails per second
    }
  }

  return { tasksChecked: tasks.length, emailsSent, failures };
}

// Looks up someone's email (from Supabase Auth) and settings (from profiles)
async function loadPerson(supabase: AdminClient, userId: string): Promise<Person> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, timezone, notify_email")
    .eq("id", userId)
    .maybeSingle();

  const { data: userData } = await supabase.auth.admin.getUserById(userId);

  return {
    email: userData?.user?.email ?? null,
    name: profile?.full_name ?? null,
    timeZone: profile?.timezone ?? "America/Los_Angeles",
    wantsEmail: profile?.notify_email ?? true,
  };
}

// Builds the email's subject line, HTML version, and plain-text version
function buildReminderEmail({
  task,
  person,
  sharedBy,
  appUrl,
}: {
  task: DueTask;
  person: Person;
  sharedBy: string | null;
  appUrl: string;
}) {
  // Show the due time in THIS person's time zone
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: person.timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(task.due_at));

  const category = CATEGORY_INFO[task.category]?.label ?? "Task";
  const firstName = (person.name ?? "").split(" ")[0] || "there";
  const title = task.title.replace(/[\r\n]+/g, " ");

  const subject = `Reminder: ${title} (due ${when})`;

  const text = [
    `Hi ${firstName},`,
    "",
    `Reminder: ${title}`,
    `Due: ${when}`,
    `Category: ${category}`,
    sharedBy ? `Shared by ${sharedBy}` : null,
    task.notes ? `Notes: ${task.notes}` : null,
    "",
    `Open Adulting: ${appUrl}/dashboard`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  // Anything a user typed gets "escaped", so it shows as plain text and can't add sneaky HTML
  const html = `
  <div style="font-family: Arial, Helvetica, sans-serif; background: #f7f6ee; padding: 24px;">
    <div style="max-width: 480px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 28px;">
      <p style="font-size: 26px; font-weight: 800; color: #1f4d2e; margin: 0;">Adulting<span style="color: #f4c542;">✦</span></p>
      <p style="color: #444; margin: 20px 0 4px;">Hi ${escapeHtml(firstName)},</p>
      <p style="color: #444; margin: 0 0 16px;">Here's your reminder:</p>
      <p style="font-size: 20px; font-weight: 700; color: #111; margin: 0;">${escapeHtml(title)}</p>
      <p style="color: #444; margin: 6px 0 0;"><strong>Due:</strong> ${escapeHtml(when)}</p>
      <p style="color: #444; margin: 4px 0 0;"><strong>Category:</strong> ${escapeHtml(category)}</p>
      ${sharedBy ? `<p style="color: #6d28d9; margin: 4px 0 0;">Shared by ${escapeHtml(sharedBy)}</p>` : ""}
      ${
        task.notes
          ? `<p style="color: #444; background: #f7f6ee; border-radius: 8px; padding: 12px; margin: 16px 0 0; white-space: pre-line;"><strong>Notes:</strong> ${escapeHtml(task.notes)}</p>`
          : ""
      }
      <a href="${appUrl}/dashboard" style="display: inline-block; margin-top: 24px; background: #1f4d2e; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 700;">Open Adulting</a>
      <p style="font-size: 12px; color: #999; margin-top: 28px;">You're getting this because this task has email reminders turned on.</p>
    </div>
  </div>`;

  return { subject, html, text };
}

// Turns characters like < and > into safe text so they can't become HTML
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}