import "server-only";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendSms } from "@/lib/sms";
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
  phone: string | null;
  name: string | null;
  timeZone: string;
  wantsEmail: boolean;
  wantsSms: boolean;
};

type AdminClient = ReturnType<typeof createAdminClient>;

// Finds every task whose reminder time has arrived, then notifies the right people:
// in-app (always), by email and by text (when they've turned those on).
export async function sendDueReminders() {
  const supabase = createAdminClient();
  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = process.env.REMINDER_FROM_EMAIL || "Adulting <onboarding@resend.dev>";
  const appUrl = process.env.APP_URL || "http://localhost:3000";

  // 1. Grab due reminders (and mark them, so they're never sent twice)
  const { data, error } = await supabase.rpc("claim_due_reminders");
  if (error) {
    return {
      tasksChecked: 0,
      notificationsCreated: 0,
      emailsSent: 0,
      smsSent: 0,
      failures: [`Couldn't load reminders: ${error.message}`],
    };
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

  let notificationsCreated = 0;
  let emailsSent = 0;
  let smsSent = 0;
  const failures: string[] = [];

  for (const task of tasks) {
    // 2. Who should hear about it: the owner + everyone it's shared with
    const { data: shares } = await supabase
      .from("task_shares")
      .select("user_id")
      .eq("task_id", task.id);

    const recipientIds = [task.owner_id, ...(shares ?? []).map((s) => String(s.user_id))];
    const owner = await getPerson(task.owner_id);

    // 3. In-app notifications for everyone (shows up under the bell)
    const inAppRows = [];
    for (const userId of recipientIds) {
      const person = await getPerson(userId);
      const sharedBy = userId === task.owner_id ? null : owner.name || "Someone";
      inAppRows.push({
        user_id: userId,
        task_id: task.id,
        kind: "reminder",
        title: `Reminder: ${task.title.slice(0, 80)}`,
        body: `Due ${formatWhen(task.due_at, person.timeZone)}${sharedBy ? ` · shared by ${sharedBy}` : ""}`,
        link: `/${task.category}`,
      });
    }

    const { error: notifyError } = await supabase.from("notifications").insert(inAppRows);
    if (notifyError) {
      failures.push(`In-app "${task.title}": ${notifyError.message}`);
    } else {
      notificationsCreated += inAppRows.length;
    }

    // 4. Email and text, for people who want them
    for (const userId of recipientIds) {
      const person = await getPerson(userId);
      const sharedBy = userId === task.owner_id ? null : owner.name || "Someone";
      const when = formatWhen(task.due_at, person.timeZone);

      // Email: only if the TASK and the PERSON both want email
      if (task.notify_email && person.wantsEmail && person.email) {
        const email = buildReminderEmail({ task, person, sharedBy, when, appUrl });

        const { error: sendError } = await resend.emails.send({
          from,
          to: person.email,
          subject: email.subject,
          html: email.html,
          text: email.text,
        });

        if (sendError) {
          failures.push(`Email "${task.title}" to ${person.email}: ${sendError.message}`);
        } else {
          emailsSent++;
        }

        await wait(600); // Resend's free plan allows about 2 emails per second
      }

      // Text: only if the TASK and the PERSON both want SMS, and they have a phone
      if (task.notify_sms && person.wantsSms && person.phone) {
        const smsError = await sendSms(
          person.phone,
          buildReminderText({ task, sharedBy, when, appUrl })
        );

        if (smsError) {
          failures.push(`SMS "${task.title}" to ${maskPhone(person.phone)}: ${smsError}`);
        } else {
          smsSent++;
        }
      }
    }
  }

  return { tasksChecked: tasks.length, notificationsCreated, emailsSent, smsSent, failures };
}

// Looks up someone's email (from Supabase Auth) and settings (from profiles)
async function loadPerson(supabase: AdminClient, userId: string): Promise<Person> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, phone, timezone, notify_email, notify_sms")
    .eq("id", userId)
    .maybeSingle();

  const { data: userData } = await supabase.auth.admin.getUserById(userId);

  return {
    email: userData?.user?.email ?? null,
    phone: profile?.phone ?? null,
    name: profile?.full_name ?? null,
    timeZone: profile?.timezone ?? "America/Los_Angeles",
    wantsEmail: profile?.notify_email ?? true,
    wantsSms: profile?.notify_sms ?? false,
  };
}

// "Tue, Dec 2, 8:45 AM" in the person's own time zone
function formatWhen(dueAt: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(dueAt));
}

// A short text message (texts should stay short, about 160 characters)
function buildReminderText({
  task,
  sharedBy,
  when,
  appUrl,
}: {
  task: DueTask;
  sharedBy: string | null;
  when: string;
  appUrl: string;
}): string {
  const title = task.title.replace(/\s+/g, " ").slice(0, 60);
  const shared = sharedBy ? ` (shared by ${sharedBy})` : "";
  return `Adulting reminder: ${title} is due ${when}${shared}. ${appUrl}/dashboard`;
}

// Builds the email's subject line, HTML version, and plain-text version
function buildReminderEmail({
  task,
  person,
  sharedBy,
  when,
  appUrl,
}: {
  task: DueTask;
  person: Person;
  sharedBy: string | null;
  when: string;
  appUrl: string;
}) {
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
      <p style="font-size: 12px; color: #999; margin-top: 28px;">You're getting this because this task has email reminders turned on. You can change this in Settings.</p>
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

// Only show the last 4 digits of a phone number in logs: •••1234
function maskPhone(phone: string): string {
  return `•••${phone.slice(-4)}`;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}