"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

// Copies the full invite link (like https://yoursite.com/join/abc123) to the clipboard
export default function CopyInviteButton({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const url = `${window.location.origin}/join/${token}`;

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000); // go back to "Copy link" after 2 seconds
    } catch {
      // Some browsers block clipboard access, so show the link to copy by hand
      window.prompt("Copy this invite link:", url);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="flex items-center gap-1 rounded-lg bg-brand-light/30 px-3 py-1 text-sm font-semibold text-brand hover:bg-brand-light/50"
    >
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      {copied ? "Copied!" : "Copy link"}
    </button>
  );
}