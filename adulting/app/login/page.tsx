import { Suspense } from "react";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import FormError from "@/components/FormError";
import { InviteHint, NextField, SwitchLink } from "@/components/AuthExtras";
import { login } from "@/lib/actions/auth";

type Params = Promise<{ error?: string; next?: string }>;

const inputStyle =
  "w-full rounded-lg border border-gray-300 px-3 py-2 shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-light/40";

export default function LoginPage({ searchParams }: { searchParams: Params }) {
  return (
    <AuthShell
      topRight={
        <>
          <span>New User?</span>
          <Suspense
            fallback={
              <Link href="/signup" className="rounded-lg bg-brand px-3 py-1 text-white">
                Get Started
              </Link>
            }
          >
            <SwitchLink searchParams={searchParams} href="/signup" label="Get Started" />
          </Suspense>
        </>
      }
    >
      <h2 className="text-2xl font-bold text-brand">Sign In</h2>
      <p className="mt-1 text-sm text-gray-500">Let&apos;s get back on track...</p>

      <Suspense fallback={null}>
        <InviteHint searchParams={searchParams} />
      </Suspense>

      <Suspense fallback={null}>
        <FormError searchParams={searchParams} />
      </Suspense>

      <form action={login} className="mt-6 flex flex-col gap-4">
        <Suspense fallback={null}>
          <NextField searchParams={searchParams} />
        </Suspense>
        <input
          name="email"
          type="email"
          placeholder="Email Address"
          autoComplete="email"
          required
          className={inputStyle}
        />
        <input
          name="password"
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          required
          className={inputStyle}
        />
        <button
          type="submit"
          className="mt-2 rounded-lg bg-brand py-2 font-semibold text-white hover:opacity-90"
        >
          Log In
        </button>
      </form>
    </AuthShell>
  );
}