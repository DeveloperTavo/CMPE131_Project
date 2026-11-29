import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import CompleteButton from "@/components/CompleteButton";
import ShareBadge, { ViewOnlyIcon } from "@/components/sharing/ShareBadge";
import ShareButton from "@/components/sharing/ShareButton";
import { CATEGORY_INFO, type Task } from "@/lib/task-helpers";
import { loadSharing, type ShareInfo } from "@/lib/sharing";
import { dateKey, formatKey, formatTime } from "@/lib/dates";

type Item = { task: Task; info: ShareInfo };

export default function SharedPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">Shared</h1>
        <p className="text-gray-600">Tasks others share with you, and tasks you share with others.</p>
      </div>

      <Suspense fallback={<p className="text-gray-500">Loading shared tasks...</p>}>
        <SharedTasks />
      </Suspense>
    </div>
  );
}

async function SharedTasks() {
  await connection();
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

  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, title, category, due_at, notes, owner_id")
    .eq("status", "pending")
    .order("due_at");

  const allTasks = (tasks ?? []) as Task[];
  const sharing = await loadSharing(user.id, allTasks);
  const items = allTasks.map((task) => ({ task, info: sharing.infoFor(task) }));

  const sharedWithMe = items.filter((item) => !item.info.isOwner);
  const iAmSharing = items.filter(
    (item) => item.info.isOwner && item.info.sharedWith.length > 0
  );
  const timeZone = profile?.timezone ?? "America/Los_Angeles";

  return (
    <>
      <SharedSection
        title="Shared with me"
        empty="Nobody has shared a task with you yet."
        items={sharedWithMe}
        timeZone={timeZone}
        shareable={sharing.shareable}
      />
      <SharedSection
        title="I'm sharing"
        empty="You haven't shared any tasks yet. Open a category page and click Share on a task."
        items={iAmSharing}
        timeZone={timeZone}
        shareable={sharing.shareable}
      />
    </>
  );
}

function SharedSection({
  title,
  empty,
  items,
  timeZone,
  shareable,
}: {
  title: string;
  empty: string;
  items: Item[];
  timeZone: string;
  shareable: { id: string; name: string }[];
}) {
  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm">
      <h2 className="text-lg font-bold">
        {title} <span className="text-base font-normal text-gray-400">({items.length})</span>
      </h2>

      {items.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">{empty}</p>
      ) : (
        <ul className="mt-3 flex flex-col">
          {items.map(({ task, info }) => (
            <li
              key={task.id}
              className="flex flex-wrap items-center gap-3 border-b border-gray-200 py-3 last:border-none"
            >
              {info.canComplete ? (
                <CompleteButton taskId={task.id} taskTitle={task.title} category={task.category} />
              ) : (
                <ViewOnlyIcon />
              )}
              <span
                className={`h-6 w-1 shrink-0 rounded-full ${CATEGORY_INFO[task.category].color}`}
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{task.title}</p>
                <p className="text-sm text-gray-500">
                  {CATEGORY_INFO[task.category].label} · Due{" "}
                  {formatKey(dateKey(new Date(task.due_at), timeZone), {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })}{" "}
                  at {formatTime(task.due_at, timeZone)}
                </p>
              </div>
              <ShareBadge info={info} />
              {info.isOwner && (
                <ShareButton
                  taskId={task.id}
                  taskTitle={task.title}
                  people={shareable}
                  current={info.sharedWith}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}