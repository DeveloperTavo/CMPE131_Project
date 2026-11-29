import Link from "next/link";

type Params = Promise<{ error?: string; next?: string }>;

// A hidden form field that remembers where to go after logging in
export async function NextField({ searchParams }: { searchParams: Params }) {
  const { next } = await searchParams;
  return next ? <input type="hidden" name="next" value={next} /> : null;
}

// The corner button ("Get Started" / "Sign In") that keeps ?next= when switching pages
export async function SwitchLink({
  searchParams,
  href,
  label,
}: {
  searchParams: Params;
  href: string;
  label: string;
}) {
  const { next } = await searchParams;
  const target = next ? `${href}?next=${encodeURIComponent(next)}` : href;

  return (
    <Link href={target} className="rounded-lg bg-brand px-3 py-1 text-white hover:opacity-90">
      {label}
    </Link>
  );
}

// A friendly note when someone arrived from an invite link
export async function InviteHint({ searchParams }: { searchParams: Params }) {
  const { next } = await searchParams;
  if (!next?.startsWith("/join/")) return null;

  return (
    <p className="mt-4 rounded-lg bg-brand-light/20 p-3 text-sm text-brand">
      🤝 You&apos;ve been invited! Log in or create an account to accept.
    </p>
  );
}