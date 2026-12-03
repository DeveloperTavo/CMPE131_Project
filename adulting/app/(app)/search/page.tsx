import Link from "next/link";
import Form from "next/form";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { FileText } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import ShareBadge from "@/components/sharing/ShareBadge";
import { CATEGORY_INFO, type Category, type Task } from "@/lib/task-helpers";
import { loadSharing } from "@/lib/sharing";
import { dateKey, formatKey, formatTime } from "@/lib/dates";

type Params = Promise<{ q?: string }>;

type SearchTask = Task & { status: string; completed_at: string | null };

type SearchFile = {
  id: string;
  title: string;
  file_name: string;
  storage_path: string;
  category: Category;
  created_at: string;
};

export default function SearchPage({ searchParams }: { searchParams: Params }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Suspense fallback={<p className="text-gray-500">Searching...</p>}>
        <SearchResults searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SearchResults({ searchParams }: { searchParams: Params }) {
  await connection();
  const { q = "" } = await searchParams;
  const query = q.trim().slice(0, 100); // ignore extra spaces, and cap the length

  const header = (
    <div>
      <h1 className="text-3xl font-bold">Search</h1>
      <Form action="/search" role="search" className="mt-3 flex gap-2">
        <input
          key={query} // refills the box when the search changes
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search tasks and files"
          aria-label="Search tasks and files"
          maxLength={100}
          autoFocus
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-light/40"
        />
        <button
          type="submit"
          className="rounded-lg bg-brand px-5 py-2 font-semibold text-white hover:opacity-90"
        >
          Search
        </button>
      </Form>
    </div>
  );

  // Nothing typed yet
  if (!query) {
    return (
      <>
        {header}
        <p className="text-gray-500">
          Type a word, like <strong>oil</strong> or <strong>dentist</strong>, to search your tasks
          and files.
        </p>
      </>
    );
  }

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
  const timeZone = profile?.timezone ?? "America/Los_Angeles";

  // "%oil%" means "anything containing oil". ilike = ignore upper/lower case.
  const pattern = `%${escapeLike(query)}%`;
  const taskColumns = "id, title, category, due_at, notes, owner_id, status, completed_at";
  const fileColumns = "id, title, file_name, storage_path, category, created_at";

  // Run all four searches at the same time (faster than one after another)
  const [tasksByTitle, tasksByNotes, filesByTitle, filesByName] = await Promise.all([
    supabase.from("tasks").select(taskColumns).ilike("title", pattern).limit(50),
    supabase.from("tasks").select(taskColumns).ilike("notes", pattern).limit(50),
    supabase.from("documents").select(fileColumns).ilike("title", pattern).limit(50),
    supabase.from("documents").select(fileColumns).ilike("file_name", pattern).limit(50),
  ]);

  // Combine matches, keeping each task/file only once
  const tasks = uniqueById([
    ...((tasksByTitle.data ?? []) as SearchTask[]),
    ...((tasksByNotes.data ?? []) as SearchTask[]),
  ]);
  const files = uniqueById([
    ...((filesByTitle.data ?? []) as SearchFile[]),
    ...((filesByName.data ?? []) as SearchFile[]),
  ]);

  // To-do tasks first (soonest first), then finished ones (most recent first)
  tasks.sort((a, b) => {
    if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
    return a.status === "pending"
      ? a.due_at.localeCompare(b.due_at)
      : (b.completed_at ?? "").localeCompare(a.completed_at ?? "");
  });

  // Sharing labels for the tasks, and temporary links for the files
  const sharing = await loadSharing(user.id, tasks);

  const { data: signedLinks } =
    files.length > 0
      ? await supabase.storage.from("documents").createSignedUrls(
          files.map((file) => file.storage_path),
          60 * 60
        )
      : { data: [] };
  const linkFor = new Map((signedLinks ?? []).map((link) => [link.path, link.signedUrl]));

  const showDate = (iso: string) =>
    formatKey(dateKey(new Date(iso), timeZone), { month: "short", day: "numeric", year: "numeric" });

  return (
    <>
      {header}

      {tasks.length === 0 && files.length === 0 && (
        <p className="rounded-2xl bg-white p-6 text-gray-500 shadow-sm">
          No tasks or files match &ldquo;{query}&rdquo;. Try a shorter or different word.
        </p>
      )}

      {/* ---------- Tasks ---------- */}
      {tasks.length > 0 && (
        <section className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold">
            Tasks <span className="text-base font-normal text-gray-400">({tasks.length})</span>
          </h2>
          <ul className="mt-2">
            {tasks.map((task) => {
              const info = sharing.infoFor(task);
              const isDone = task.status === "completed";

              return (
                <li
                  key={task.id}
                  className="flex flex-wrap items-start gap-3 border-b border-gray-200 py-3 last:border-none"
                >
                  <span
                    className={`mt-1 h-5 w-1 shrink-0 rounded-full ${CATEGORY_INFO[task.category].color}`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className={`font-semibold ${isDone ? "text-gray-500" : ""}`}>
                      <Highlight text={task.title} query={query} />
                    </p>
                    <p className="text-sm text-gray-500">
                      {CATEGORY_INFO[task.category].label} ·{" "}
                      {isDone
                        ? `Done ${task.completed_at ? showDate(task.completed_at) : ""}`
                        : `Due ${showDate(task.due_at)} at ${formatTime(task.due_at, timeZone)}`}
                    </p>
                    {task.notes && (
                      <p className="mt-1 line-clamp-2 text-sm text-gray-600">
                        <Highlight text={task.notes} query={query} />
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isDone ? (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-500">
                        ✓ Done
                      </span>
                    ) : (
                      <>
                        <ShareBadge info={info} />
                        {info.isOwner && (
                          <Link
                            href={`/tasks/${task.id}/edit`}
                            className="rounded-full border border-gray-300 px-2 py-0.5 text-xs font-semibold text-gray-600 hover:border-brand hover:text-brand"
                          >
                            Edit
                          </Link>
                        )}
                        <Link
                          href={`/${task.category}`}
                          className="rounded-full border border-gray-300 px-2 py-0.5 text-xs font-semibold text-gray-600 hover:border-brand hover:text-brand"
                        >
                          View
                        </Link>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* ---------- Files ---------- */}
      {files.length > 0 && (
        <section className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold">
            Files <span className="text-base font-normal text-gray-400">({files.length})</span>
          </h2>
          <ul className="mt-2">
            {files.map((file) => (
              <li
                key={file.id}
                className="flex items-center gap-3 border-b border-gray-200 py-3 last:border-none"
              >
                <FileText className="h-5 w-5 shrink-0 text-gray-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    <Highlight text={file.file_name} query={query} />
                  </p>
                  <p className="text-sm text-gray-500">
                    <Highlight text={file.title} query={query} /> ·{" "}
                    {CATEGORY_INFO[file.category].label} · {showDate(file.created_at)}
                  </p>
                </div>
                {linkFor.get(file.storage_path) && (
                  <a
                    href={linkFor.get(file.storage_path) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full border border-gray-300 px-2 py-0.5 text-xs font-semibold text-gray-600 hover:border-brand hover:text-brand"
                  >
                    Open
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// In a search pattern, % and _ are wildcards ("anything").
// Escape them so typing "50%" searches for exactly "50%".
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}

// Keeps only the first item with each id
function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    if (!seen.has(item.id)) seen.set(item.id, item);
  }
  return [...seen.values()];
}

// Shows text with every match of the search word highlighted in yellow
function Highlight({ text, query }: { text: string; query: string }) {
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const parts: ReactNode[] = [];

  let start = 0;
  let index = lowerText.indexOf(lowerQuery);

  while (index !== -1) {
    if (index > start) parts.push(text.slice(start, index));
    parts.push(
      <mark key={index} className="rounded bg-sunny/50 px-0.5 text-inherit">
        {text.slice(index, index + query.length)}
      </mark>
    );
    start = index + query.length;
    index = lowerText.indexOf(lowerQuery, start);
  }

  parts.push(text.slice(start));
  return <>{parts}</>;
}