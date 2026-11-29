"use client";

import { useTransition } from "react";

// A red text button that asks "Are you sure?" before doing something
export default function DangerButton({
  label,
  pendingLabel = "...",
  confirmMessage,
  action,
}: {
  label: string;
  pendingLabel?: string;
  confirmMessage: string;
  action: () => Promise<unknown>;
}) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    if (!window.confirm(confirmMessage)) return; // they clicked "Cancel"
    startTransition(async () => {
      await action();
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isPending}
      className="rounded-lg px-3 py-1 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
    >
      {isPending ? pendingLabel : label}
    </button>
  );
}