"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { createTask, updateTask } from "@/lib/actions/tasks";
import { FREQUENCY_LABELS } from "@/lib/task-helpers";

// The values an existing task fills the form with when editing
export type TaskFormValues = {
  id: string;
  title: string;
  category: string;
  frequency: string;
  notes: string | null;
  dueDate: string; // "2026-12-05", in the user's time zone
  dueTime: string; // "08:45", in the user's time zone
  remindBefore: number;
  notifyEmail: boolean;
  notifySms: boolean;
};

const inputStyle =
  "w-full rounded-lg border border-gray-300 px-3 py-2 font-normal text-gray-900 shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-light/40";

// Today and 10 years from today, as "YYYY-MM-DD", in the user's own time zone.
// When editing an overdue task, its current (past) date stays allowed,
// so other changes can still be saved.
function getDateLimits(currentDate?: string) {
  const toKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const today = new Date();
  const latest = new Date();
  latest.setFullYear(today.getFullYear() + 10);

  const todayKey = toKey(today);
  const min = currentDate && currentDate < todayKey ? currentDate : todayKey;

  return { min, max: toKey(latest) };
}

// Used for BOTH "New Task" (no task given) and "Edit Task" (task given)
export default function TaskForm({
  defaultCategory = "household",
  task,
}: {
  defaultCategory?: string;
  task?: TaskFormValues;
}) {
  const isEditing = task !== undefined;

  // Runs in the browser right before the form is sent to the server.
  // The browser knows the user's time zone, so it turns "Nov 20 at 8:45 AM"
  // into one exact moment in time that the server can't get wrong.
  async function handleSubmit(formData: FormData) {
    const date = String(formData.get("dueDate") ?? "");
    const time = String(formData.get("dueTime") || "09:00");
    const dueAt = new Date(`${date}T${time}`);

    formData.set("dueAt", Number.isNaN(dueAt.getTime()) ? "" : dueAt.toISOString());

    if (isEditing) {
      await updateTask(formData);
    } else {
      await createTask(formData);
    }
  }

  return (
    <form action={handleSubmit} className="mt-6 flex flex-col gap-5">
      {/* When editing: tells the server WHICH task to update */}
      {isEditing && <input type="hidden" name="taskId" value={task.id} />}

      <Field label="Task name">
        <input
          name="title"
          required
          maxLength={120}
          defaultValue={task?.title}
          placeholder="e.g. Oil change on the Camry"
          className={inputStyle}
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Category">
          <select
            name="category"
            defaultValue={task?.category ?? defaultCategory}
            className={inputStyle}
          >
            <option value="household">Household</option>
            <option value="auto">Auto</option>
            <option value="health">Health</option>
            <option value="finances">Finances</option>
          </select>
        </Field>

        <Field label="Repeats">
          <select name="frequency" defaultValue={task?.frequency ?? "once"} className={inputStyle}>
            {Object.entries(FREQUENCY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Due date">
          <input
            type="date"
            name="dueDate"
            required
            defaultValue={task?.dueDate}
            onFocus={(event) => {
              // When the user clicks into the box, limit it to today through 10 years from now
              const { min, max } = getDateLimits(task?.dueDate);
              event.currentTarget.min = min;
              event.currentTarget.max = max;
            }}
            className={inputStyle}
          />
        </Field>

        <Field label="Due time">
          <input
            type="time"
            name="dueTime"
            defaultValue={task?.dueTime ?? "09:00"}
            required
            className={inputStyle}
          />
        </Field>
      </div>

      <Field label="Remind me">
        <select
          name="remindBefore"
          defaultValue={String(task?.remindBefore ?? 1440)}
          className={inputStyle}
        >
          <option value="0">At the due time</option>
          <option value="60">1 hour before</option>
          <option value="1440">1 day before</option>
          <option value="10080">1 week before</option>
          <option value="43200">1 month before</option>
        </select>
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-gray-700">Notify me by</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="notifyEmail"
            defaultChecked={task?.notifyEmail ?? true}
            className="h-4 w-4 accent-brand"
          />
          Email
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="notifySms"
            defaultChecked={task?.notifySms ?? false}
            className="h-4 w-4 accent-brand"
          />
          Text message (SMS)
          <span className="text-gray-400">(add your phone number in Settings)</span>
        </label>
      </fieldset>

      <Field label="Notes (optional)">
        <textarea
          name="notes"
          rows={3}
          maxLength={1000}
          defaultValue={task?.notes ?? ""}
          placeholder="e.g. Buy 5W-30 oil and the right filter"
          className={inputStyle}
        />
      </Field>

      <div className="flex justify-end gap-3">
        <Link
          href={isEditing ? `/${task.category}` : "/dashboard"}
          className="rounded-lg px-4 py-2 font-semibold text-gray-600 hover:bg-gray-100"
        >
          Cancel
        </Link>
        <SubmitButton label={isEditing ? "Save Changes" : "Save Task"} />
      </div>
    </form>
  );
}

// A label with an input underneath it
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold text-gray-700">
      {label}
      {children}
    </label>
  );
}

// The Save button shows "Saving..." while the form is being sent
function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-brand px-5 py-2 font-semibold text-white hover:opacity-90 disabled:opacity-60"
    >
      {pending ? "Saving..." : label}
    </button>
  );
}