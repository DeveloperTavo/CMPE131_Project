"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellRing, Share2 } from "lucide-react";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/actions/notifications";

export type NotificationItem = {
  id: string;
  kind: string; // "reminder" or "shared"
  title: string;
  body: string | null;
  link: string | null;
  ago: string; // "5m ago"
  isRead: boolean;
};

// The bell icon with a red unread count, and a dropdown list when clicked
export default function NotificationBell({
  items,
  unreadCount,
}: {
  items: NotificationItem[];
  unreadCount: number;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Clicking a notification: mark it read, then go to its page
  function openItem(item: NotificationItem) {
    setIsOpen(false);
    startTransition(async () => {
      if (!item.isRead) await markNotificationRead(item.id);
      if (item.link) router.push(item.link);
    });
  }

  function markAllRead() {
    startTransition(async () => {
      await markAllNotificationsRead();
    });
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={isOpen}
        className="relative text-gray-700 hover:text-brand"
      >
        <Bell className="h-6 w-6" />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          {/* An invisible layer behind the dropdown: clicking anywhere else closes it */}
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />

          <div className="absolute right-0 z-50 mt-3 w-80 overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-black/5">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <p className="font-bold">Notifications</p>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  disabled={isPending}
                  className="text-xs font-semibold text-brand hover:underline disabled:opacity-60"
                >
                  Mark all as read
                </button>
              )}
            </div>

            {items.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-gray-500">
                You&apos;re all caught up! 🎉
              </p>
            ) : (
              <ul className="max-h-96 overflow-y-auto">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openItem(item)}
                      className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-gray-50 ${
                        item.isRead ? "" : "bg-brand-light/10"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          item.kind === "shared"
                            ? "bg-violet-100 text-violet-700"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {item.kind === "shared" ? (
                          <Share2 className="h-4 w-4" />
                        ) : (
                          <BellRing className="h-4 w-4" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{item.title}</span>
                        {item.body && (
                          <span className="block truncate text-sm text-gray-600">{item.body}</span>
                        )}
                        <span className="block text-xs text-gray-400">{item.ago}</span>
                      </span>
                      {!item.isRead && (
                        <span
                          className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand-light"
                          aria-label="Unread"
                        />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}