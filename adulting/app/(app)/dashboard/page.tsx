import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MiniCalendar from "@/components/dashboard/MiniCalendar";
import CompleteButton from "@/components/CompleteButton";
import SuggestionList from "@/components/suggestions/SuggestionList";
import ShareBadge, { ViewOnlyIcon } from "@/components/sharing/ShareBadge";
import { CATEGORY_INFO, type Task } from "@/lib/task-helpers";
import { loadSharing, type ShareInfo } from "@/lib/sharing";
import {
  addDays,
  dateKey,
  formatKey,
  formatTime,
  greetingFor,
  nextMondayKey,
  weekdayIndex,
} from "@/lib/dates";

type Params = Promise<{ range?: string }>;

// The time ranges you can switch between on the dashboard
const RANGES = [
  { id: "this", label: "This Week" },
  { id: "next", label: "Next Week" },
  { id: "2w", label: "Next 2 Weeks" },
  { id: "4w", label: "Next 4 Weeks" },
] as const;

type RangeId = (typeof RANGES)[number]["id"];

// Which days (as day keys like "2026-12-05") each range covers
function daysInRange(range: RangeId, todayKey: string): string[] {
  // A list of `count` days in a row, starting on `start`
  const daysFrom = (start: string, count: number) =>
    Array.from({ length: count }, (_, i) => addDays(start, i));

  switch (range) {
    case "next":
      return daysFrom(nextMondayKey(todayKey), 7); // next Monday through next Sunday
    case "2w":
      return daysFrom(todayKey, 14); // today plus the next 13 days
    case "4w":
      return daysFrom(todayKey, 28); // today plus the next 27 days
    default: {
      // "this": today through this Sunday
      const weekday = weekdayIndex(todayKey); // 0 = Sunday ... 6 = Saturday
      const daysLeft = weekday === 0 ? 1 : 8 - weekday;
      return daysFrom(todayKey, daysLeft);
    }
  }
}

export default function DashboardPage({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<p className="p-8 text-gray-500">Loading your tasks...</p>}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: Params }) {
  await connection();
  const supabase = await createClient();

  // Which range did the user pick? (Anything unexpected falls back to "This Week".)
  const { range: requestedRange } = await searchParams;
  const range: RangeId = RANGES.some((r) => r.id === requestedRange)
    ? (requestedRange as RangeId)
    : "this";

  // 1. Who's logged in?
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // 2. Their name and time zone
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, timezone")
    .eq("id", user.id)
    .single();

  // 3. Unfinished tasks: their own AND ones shared with them, soonest first
  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, title, category, due_at, notes, owner_id")
    .eq("status", "pending")
    .order("due_at");

  const timeZone = profile?.timezone ?? "America/Los_Angeles";
  const firstName = (profile?.full_name ?? "").split(" ")[0] || "there";
  const now = new Date();
  const todayKey = dateKey(now, timeZone);
  const tomorrowKey = addDays(todayKey, 1);

  // 4. Label each task with the day it's due
  const tasksWithDay = ((tasks ?? []) as Task[]).map((task) => ({
    ...task,
    dayKey: dateKey(new Date(task.due_at), timeZone),
  }));

  // 5. Who owns each task, who it's shared with, and whether I can check it off
  const sharing = await loadSharing(user.id, tasksWithDay);

  // 6. Today, overdue, and the chosen range
  const todaysTasks = tasksWithDay.filter((task) => task.dayKey === todayKey);
  const overdueTasks = tasksWithDay.filter((task) => task.dayKey < todayKey);

  const rangeDays = daysInRange(range, todayKey);
  const rangeLabel = RANGES.find((r) => r.id === range)?.label ?? "This Week";
  const showEmptyDays = rangeDays.length <= 7; // one-week views list every day
  const rangeHasTasks = tasksWithDay.some((task) => rangeDays.includes(task.dayKey));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      {/* ---------- LEFT COLUMN ---------- */}
      <div className="flex flex-col gap-6">
        {/* Today */}
        <section className="rounded-2xl bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold">
            {greetingFor(now, timeZone)}, {firstName}!
          </h1>
          <p className="text-gray-600">Here are your tasks for the day</p>

          <div className="mt-6 flex flex-col gap-8 sm:flex-row">
            <p className="text-4xl font-bold leading-tight">
              {formatKey(todayKey, { weekday: "long" })}
              <br />
              {formatKey(todayKey, { month: "long" })}
              <br />
              {formatKey(todayKey, { day: "numeric" })}, {formatKey(todayKey, { year: "numeric" })}
            </p>

            <ul className="flex flex-1 flex-col justify-center gap-3">
              {todaysTasks.length === 0 && (
                <li className="text-gray-500">Nothing due today. Enjoy! 🎉</li>
              )}
              {todaysTasks.map((task) => (
                <TaskLine
                  key={task.id}
                  task={task}
                  time={formatTime(task.due_at, timeZone)}
                  info={sharing.infoFor(task)}
                />
              ))}
            </ul>
          </div>
        </section>

        {/* This Week / Next Week / Next 2 Weeks / Next 4 Weeks */}
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{rangeLabel}</h2>

            {/* The switcher: each button is a link that changes ?range= in the address */}
            <nav
              aria-label="Choose a time range"
              className="flex flex-wrap gap-1 rounded-full bg-black/5 p-1 text-sm font-semibold"
            >
              {RANGES.map((option) => (
                <Link
                  key={option.id}
                  href={option.id === "this" ? "/dashboard" : `/dashboard?range=${option.id}`}
                  scroll={false}
                  className={`rounded-full px-3 py-1 transition ${
                    option.id === range
                      ? "bg-white text-brand shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {option.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="rounded-2xl bg-white px-6 py-2 shadow-sm">
            {!showEmptyDays && !rangeHasTasks && (
              <p className="py-4 text-gray-500">Nothing scheduled. Enjoy the quiet! 🌿</p>
            )}
            {!showEmptyDays && rangeHasTasks && (
              <p className="pt-3 text-xs text-gray-400">Showing only days that have tasks.</p>
            )}

            {rangeDays.map((dayKey) => {
              const dayTasks = tasksWithDay.filter((task) => task.dayKey === dayKey);

              // In the 2- and 4-week views, skip days with nothing on them
              if (!showEmptyDays && dayTasks.length === 0) return null;

              const dayName =
                dayKey === todayKey
                  ? "Today"
                  : dayKey === tomorrowKey
                    ? "Tomorrow"
                    : formatKey(dayKey, { weekday: "long" });

              return (
                <div key={dayKey} className="border-b border-gray-200 py-3 last:border-none">
                  <p className="font-semibold">
                    <span className="underline underline-offset-4">{dayName}</span>{" "}
                    <span className="text-sm font-normal text-gray-400">
                      {formatKey(dayKey, { month: "numeric", day: "numeric" })}
                    </span>
                  </p>

                  {dayTasks.length > 0 && (
                    <ul className="mt-2 flex flex-col gap-2 pl-2">
                      {dayTasks.map((task) => (
                        <TaskLine
                          key={task.id}
                          task={task}
                          time={formatTime(task.due_at, timeZone)}
                          info={sharing.infoFor(task)}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* ---------- RIGHT COLUMN ---------- */}
      <div className="flex flex-col gap-6">
        <MiniCalendar todayKey={todayKey} taskDays={tasksWithDay.map((task) => task.dayKey)} />

        <section>
          <h2 className="mb-3 text-xl font-bold">Overdue</h2>
          <div className="min-h-40 rounded-2xl bg-amber-100 p-5">
            {overdueTasks.length === 0 ? (
              <p className="text-sm text-gray-600">Nothing overdue. Great job! 🙌</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {overdueTasks.map((task) => {
                  const info = sharing.infoFor(task);

                  return (
                    <li key={task.id} className="flex items-center gap-3 text-sm">
                      {info.canComplete ? (
                        <CompleteButton
                          taskId={task.id}
                          taskTitle={task.title}
                          category={task.category}
                        />
                      ) : (
                        <ViewOnlyIcon />
                      )}
                      <span className="font-semibold text-gray-600">
                        {formatKey(task.dayKey, { month: "numeric", day: "2-digit" })}
                      </span>
                      <span className="font-semibold">{task.title}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-xl font-bold">Suggested for You</h2>
          <Suspense fallback={<p className="text-sm text-gray-500">Loading suggestions...</p>}>
            <SuggestionList limit={3} />
          </Suspense>
        </section>
      </div>
    </div>
  );
}

// One task: check button (or eye if view-only), category bar, title, time, and sharing label
function TaskLine({ task, time, info }: { task: Task; time: string; info: ShareInfo }) {
  return (
    <li className="flex flex-wrap items-center gap-3">
      {info.canComplete ? (
        <CompleteButton taskId={task.id} taskTitle={task.title} category={task.category} />
      ) : (
        <ViewOnlyIcon />
      )}
      <span className={`h-6 w-1 shrink-0 rounded-full ${CATEGORY_INFO[task.category].color}`} />
      <span className="font-semibold">{task.title}</span>
      <span className="text-sm text-gray-500">{time}</span>
      <ShareBadge info={info} />
    </li>
  );
}