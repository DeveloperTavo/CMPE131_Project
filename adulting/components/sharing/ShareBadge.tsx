import { Eye, Share2, Users } from "lucide-react";
import type { ShareInfo } from "@/lib/sharing";

// A small label: "Shared by Octavio · view only" or "Shared with Ethan, Mom"
export default function ShareBadge({ info }: { info: ShareInfo }) {
  if (info.sharedBy) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700">
        <Users className="h-3 w-3" />
        Shared by {info.sharedBy} · {info.canComplete ? "can edit" : "view only"}
      </span>
    );
  }

  if (info.sharedWith.length > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-brand-light/20 px-2 py-0.5 text-xs font-medium text-brand">
        <Share2 className="h-3 w-3" />
        Shared with {info.sharedWith.map((person) => person.name).join(", ")}
      </span>
    );
  }

  return null;
}

// Shown instead of the check circle when you can only VIEW a task
export function ViewOnlyIcon() {
  return (
    <span
      title="View only: you can't check this off"
      className="flex h-6 w-6 shrink-0 items-center justify-center text-gray-300"
    >
      <Eye className="h-4 w-4" />
    </span>
  );
}