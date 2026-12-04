import Link from "next/link";
import Form from "next/form";
import { Suspense } from "react";
import { connection } from "next/server";
import { Bell, Search, LogOut } from "lucide-react";
import NotificationBell, { type NotificationItem } from "@/components/NotificationBell";
import { createClient } from "@/lib/supabase/server";
import { logout } from "@/lib/actions/auth";

const topLinks = [
  { href: "/files", label: "Files" },
  { href: "/shared", label: "Shared" },
  { href: "/invite", label: "Invite" },
];

export default function TopBar() {
  return (
    <header className="flex items-center gap-8 px-6 py-4">
      {/* Logo */}
      <Link href="/dashboard" className="text-3xl font-extrabold tracking-tight text-brand">
        Adulting<span className="text-sunny">✦</span>
      </Link>

      {/* Files / Shared / Invite */}
      <nav className="hidden gap-8 font-semibold md:flex">
        {topLinks.map((link) => (
          <Link key={link.href} href={link.href} className="hover:text-brand">
            {link.label}
          </Link>
        ))}
      </nav>

      {/* Search box: pressing Enter goes to /search?q=what-you-typed */}
      <Form action="/search" role="search" className="relative ml-auto w-full max-w-md">
        <input
          type="search"
          name="q"
          placeholder="Search tasks and files"
          aria-label="Search tasks and files"
          maxLength={100}
          className="w-full rounded-full border border-gray-300 bg-white py-2 pl-4 pr-10 text-sm outline-none focus:border-brand"
        />
        <button
          type="submit"
          aria-label="Search"
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-brand"
        >
          <Search className="h-4 w-4" />
        </button>
      </Form>

      {/* Notifications bell (needs to know who's logged in) */}
      <Suspense fallback={<Bell className="h-6 w-6 text-gray-700" />}>
        <NotificationsLoader />
      </Suspense>

      {/* Avatar + log out (needs to know who's logged in) */}
      <Suspense fallback={<div className="h-10 w-10 rounded-full bg-brand-light/40" />}>
        <UserMenu />
      </Suspense>
    </header>
  );
}

async function UserMenu() {
  await connection();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .single();

  const name = profile?.full_name ?? user.email ?? "?";
  const initial = name.charAt(0).toUpperCase();

  return (
    <div className="flex items-center gap-3">
      <Link
        href="/about-you"
        title={`${name} – About You`}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-light/50 font-bold text-brand hover:ring-2 hover:ring-brand-light"
      >
        {initial}
      </Link>
      <form action={logout}>
        <button aria-label="Log out" title="Log out" className="text-gray-600 hover:text-brand">
          <LogOut className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}

// Loads your latest notifications and your unread count for the bell
async function NotificationsLoader() {
  await connection();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: rows } = await supabase
    .from("notifications")
    .select("id, kind, title, body, link, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(15);

  // head: true = "just count them, don't send the rows"
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);

  const now = new Date();
  const items: NotificationItem[] = (rows ?? []).map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    link: row.link,
    ago: timeAgo(row.created_at, now),
    isRead: row.read_at !== null,
  }));

  return <NotificationBell items={items} unreadCount={count ?? 0} />;
}

// "just now", "5m ago", "3h ago", "2d ago"
function timeAgo(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}