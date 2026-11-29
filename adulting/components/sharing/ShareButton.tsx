"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Share2, X } from "lucide-react";
import { updateTaskShares } from "@/lib/actions/sharing";

type Access = "none" | "view" | "edit";

// A "Share" button that opens a popup to pick who can view or edit a task
export default function ShareButton({
  taskId,
  taskTitle,
  people,
  current,
}: {
  taskId: string;
  taskTitle: string;
  people: { id: string; name: string }[]; // everyone I can share with
  current: { userId: string; canEdit: boolean }[]; // who it's shared with now
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Each person's access right now, e.g. { "ethan-id": "view" }
  const startingChoices = () =>
    Object.fromEntries(
      people.map((person) => {
        const share = current.find((c) => c.userId === person.id);
        const access: Access = share ? (share.canEdit ? "edit" : "view") : "none";
        return [person.id, access];
      })
    ) as Record<string, Access>;

  const [choices, setChoices] = useState<Record<string, Access>>(startingChoices);

  function openPopup() {
    setChoices(startingChoices()); // start from what's saved
    setError(null);
    dialogRef.current?.showModal();
  }

  function closePopup() {
    dialogRef.current?.close();
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await updateTaskShares(
        taskId,
        Object.entries(choices).map(([userId, access]) => ({ userId, access }))
      );
      if (result.error) {
        setError(result.error);
      } else {
        closePopup();
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openPopup}
        className="inline-flex items-center gap-1 rounded-full border border-gray-300 px-2 py-0.5 text-xs font-semibold text-gray-600 hover:border-brand hover:text-brand"
      >
        <Share2 className="h-3 w-3" />
        Share
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-black/40"
      >
        <div className="p-6 text-left text-gray-900">
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-lg font-bold">Share &ldquo;{taskTitle}&rdquo;</h2>
            <button
              type="button"
              onClick={closePopup}
              aria-label="Close"
              className="text-gray-400 hover:text-gray-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {people.length === 0 ? (
            <p className="mt-4 text-sm text-gray-600">
              You haven&apos;t connected with anyone yet.{" "}
              <Link href="/invite" className="font-semibold text-brand underline">
                Invite someone first →
              </Link>
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm text-gray-600">
                <strong>Can view:</strong> they see it and get reminders.{" "}
                <strong>Can edit:</strong> they can also check it off.
              </p>

              <ul className="mt-4 flex flex-col gap-3">
                {people.map((person) => (
                  <li key={person.id} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-light/50 text-sm font-bold text-brand">
                        {person.name.charAt(0).toUpperCase()}
                      </span>
                      {person.name}
                    </span>
                    <select
                      value={choices[person.id] ?? "none"}
                      onChange={(event) =>
                        setChoices({ ...choices, [person.id]: event.target.value as Access })
                      }
                      aria-label={`Access for ${person.name}`}
                      className="rounded-lg border border-gray-300 px-2 py-1 text-sm"
                    >
                      <option value="none">Not shared</option>
                      <option value="view">Can view</option>
                      <option value="edit">Can edit</option>
                    </select>
                  </li>
                ))}
              </ul>
            </>
          )}

          {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={closePopup}
              className="rounded-lg px-4 py-2 font-semibold text-gray-600 hover:bg-gray-100"
            >
              Cancel
            </button>
            {people.length > 0 && (
              <button
                type="button"
                onClick={save}
                disabled={isPending}
                className="rounded-lg bg-brand px-5 py-2 font-semibold text-white hover:opacity-90 disabled:opacity-60"
              >
                {isPending ? "Saving..." : "Save"}
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}