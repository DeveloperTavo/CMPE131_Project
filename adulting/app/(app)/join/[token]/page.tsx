import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { acceptInvitation } from "@/lib/actions/sharing";
import SubmitButton from "@/components/SubmitButton";

type Props = {
  params: Promise<{ token: string }>; // the random part of the link
  searchParams: Promise<{ error?: string }>;
};

export default function JoinPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto mt-10 max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm">
      <Suspense fallback={<p className="text-gray-500">Checking your invite...</p>}>
        <JoinContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function JoinContent({ params, searchParams }: Props) {
  await connection();
  const { token } = await params;
  const { error } = await searchParams;
  const supabase = await createClient();

  // Who sent this invite? (Comes back empty if the link can't be used.)
  const { data: inviterName } = await supabase.rpc("invitation_preview", {
    invite_token: token,
  });

  if (!inviterName) {
    return (
      <>
        <p className="text-5xl">😕</p>
        <h1 className="mt-4 text-2xl font-bold">This invite can&apos;t be used</h1>
        <p className="mt-2 text-gray-600">
          It may have expired, already been used, or been canceled. Ask the person who sent it for
          a new link.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-block rounded-lg bg-brand px-5 py-2 font-semibold text-white hover:opacity-90"
        >
          Go to Dashboard
        </Link>
      </>
    );
  }

  return (
    <>
      <p className="text-5xl">🤝</p>
      <h1 className="mt-4 text-2xl font-bold">{inviterName} invited you!</h1>
      <p className="mt-2 text-gray-600">
        When you accept, {inviterName} can share tasks with you. You&apos;ll see them in Adulting and
        get reminders. {inviterName} won&apos;t see any of your own tasks.
      </p>

      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <form action={acceptInvitation} className="mt-6 flex justify-center gap-3">
        <input type="hidden" name="token" value={token} />
        <Link
          href="/dashboard"
          className="rounded-lg px-4 py-2 font-semibold text-gray-600 hover:bg-gray-100"
        >
          No thanks
        </Link>
        <SubmitButton label="Accept Invite" pendingLabel="Joining..." />
      </form>
    </>
  );
}