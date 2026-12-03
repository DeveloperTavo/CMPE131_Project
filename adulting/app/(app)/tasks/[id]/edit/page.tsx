import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import FormError from "@/components/FormError";
import TaskForm from "@/components/TaskForm";
import { dateKey } from "@/lib/dates";

type Props = {
  params: Promise<{ id: string }>; // the task's id from the web address
  searchParams: Promise<{ error?: string }>;
};

export default function EditTaskPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl bg-white p-8 shadow-sm">
      <h1 className="text-2xl font-bold text-brand">Edit Task</h1>
      <p className="mt-1 text-sm text-gray-500">Change anything and save.</p>

      <Suspense fallback={null}>
        <FormError searchParams={searchParams} />
      </Suspense>

      <Suspense fallback={<p className="mt-6 text-gray-500">Loading task...</p>}>
        <EditForm params={params} />
      </Suspense>
    </div>
  );
}

async function EditForm({ params }: { params: Props["params"] }) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .single();

  // Only YOUR tasks can be edited
  const { data: task } = await supabase
    .from("tasks")
    .select(
      "id, title, category, frequency, notes, due_at, remind_before_minutes, notify_email, notify_sms"
    )
    .eq("id", id)
    .eq("owner_id", user.id)
    .eq("status", "pending")
    .maybeSingle();

  if (!task) {
    return (
      <p className="mt-6 text-gray-600">
        This task doesn&apos;t exist, is already done, or isn&apos;t yours to edit.{" "}
        <Link href="/dashboard" className="font-semibold text-brand underline">
          Back to Dashboard
        </Link>
      </p>
    );
  }

  // Show the due date and time in the user's own time zone, e.g. "2026-12-05" and "08:45"
  const timeZone = profile?.timezone ?? "America/Los_Angeles";
  const due = new Date(task.due_at);
  const dueTime = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(due);

  return (
    <TaskForm
      task={{
        id: task.id,
        title: task.title,
        category: task.category,
        frequency: task.frequency,
        notes: task.notes,
        dueDate: dateKey(due, timeZone),
        dueTime,
        remindBefore: task.remind_before_minutes,
        notifyEmail: task.notify_email,
        notifySms: task.notify_sms,
      }}
    />
  );
}