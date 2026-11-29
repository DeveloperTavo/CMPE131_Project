"use client";

import { useState, useTransition } from "react";
import { Link2 } from "lucide-react";
import { createInvitation } from "@/lib/actions/sharing";
import CopyInviteButton from "@/components/sharing/CopyInviteButton";

export default function CreateInvite() {
  const [isPending, startTransition] = useTransition();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleCreate() {
    setError(null);
    startTransition(async () => {
      const result = await createInvitation();
      if (result.error) {
        setError(result.error);
      } else {
        setToken(result.token);
      }
    });
  }

  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm">
      <h2 className="text-lg font-bold">Create an invite link</h2>
      <p className="mt-1 text-sm text-gray-600">
        Send it by text or email. Each link works <strong>once</strong> and expires in{" "}
        <strong>7 days</strong>. Once they join, you can share tasks with them.
      </p>

      <button
        type="button"
        onClick={handleCreate}
        disabled={isPending}
        className="mt-4 flex items-center gap-2 rounded-lg bg-brand px-5 py-2 font-semibold text-white hover:opacity-90 disabled:opacity-60"
      >
        <Link2 className="h-4 w-4" />
        {isPending ? "Creating..." : "Create Invite Link"}
      </button>

      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {token && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-green-50 p-3">
          <span className="text-sm text-green-800">Your new invite link is ready!</span>
          <CopyInviteButton token={token} />
        </div>
      )}
    </section>
  );
}