import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import CreateInvite from "@/components/sharing/CreateInvite";
import CopyInviteButton from "@/components/sharing/CopyInviteButton";
import DangerButton from "@/components/DangerButton";
import { cancelInvitation, removeConnection } from "@/lib/actions/sharing";

type Params = Promise<{ joined?: string }>;

type Person = {
  person_id: string;
  full_name: string | null;
  direction: string; // "i_share_with" or "shares_with_me"
};

export default function InvitePage({ searchParams }: { searchParams: Params }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">Invite</h1>
        <p className="text-gray-600">
          Invite family, roommates, or anyone you share responsibilities with.
        </p>
      </div>

      <Suspense fallback={null}>
        <JoinedMessage searchParams={searchParams} />
      </Suspense>

      <CreateInvite />

      <Suspense fallback={<p className="text-gray-500">Loading...</p>}>
        <InvitesAndMembers />
      </Suspense>
    </div>
  );
}

// Shown right after someone accepts an invite
async function JoinedMessage({ searchParams }: { searchParams: Params }) {
  const { joined } = await searchParams;
  if (joined !== "1") return null;

  return (
    <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
      You&apos;re connected! 🎉 They can now share tasks with you.
    </p>
  );
}

async function InvitesAndMembers() {
  await connection();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .single();

  // Invite links that haven't been used and haven't expired
  const { data: invites } = await supabase
    .from("invitations")
    .select("id, token, expires_at")
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });

  // Everyone I'm connected with (names only)
  const { data: people } = await supabase.rpc("get_connections");
  const everyone = (people ?? []) as Person[];
  const iShareWith = everyone.filter((p) => p.direction === "i_share_with");
  const sharesWithMe = everyone.filter((p) => p.direction === "shares_with_me");

  const timeZone = profile?.timezone ?? "America/Los_Angeles";
  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(
      new Date(iso)
    );

  const pendingInvites = invites ?? [];

  return (
    <>
      {pendingInvites.length > 0 && (
        <section className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold">Waiting to be accepted</h2>
          <ul className="mt-2">
            {pendingInvites.map((invite) => (
              <li
                key={invite.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 py-3 last:border-none"
              >
                <span className="text-sm text-gray-600">
                  Invite link · expires {formatDate(invite.expires_at)}
                </span>
                <div className="flex items-center gap-2">
                  <CopyInviteButton token={invite.token} />
                  <DangerButton
                    label="Cancel"
                    confirmMessage="Cancel this invite link? It will stop working."
                    action={cancelInvitation.bind(null, invite.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold">Members</h2>

        <PeopleList
          title="People you share with"
          empty="No one yet. Create an invite link above!"
          people={iShareWith}
          buttonLabel="Remove"
          confirmFor={(name) => `Remove ${name}? Any tasks you shared with them will be unshared.`}
        />

        <PeopleList
          title="People who share with you"
          empty="No one has invited you yet."
          people={sharesWithMe}
          buttonLabel="Leave"
          confirmFor={(name) => `Leave ${name}? You'll stop seeing the tasks they shared with you.`}
        />

        <p className="mt-6 text-xs text-gray-500">
          Invites go one way: whoever sends the link can share tasks with whoever accepts it. To
          share your tasks with someone who invited you, send them your own invite link too.
        </p>
      </section>
    </>
  );
}

// A list of people with a circle avatar and a Remove/Leave button
function PeopleList({
  title,
  empty,
  people,
  buttonLabel,
  confirmFor,
}: {
  title: string;
  empty: string;
  people: Person[];
  buttonLabel: string;
  confirmFor: (name: string) => string;
}) {
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-gray-700">{title}</h3>

      {people.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">{empty}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {people.map((person) => {
            const name = person.full_name || "Unnamed user";

            return (
              <li key={person.person_id} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-light/50 font-bold text-brand">
                    {name.charAt(0).toUpperCase()}
                  </span>
                  <span className="font-medium">{name}</span>
                </div>
                <DangerButton
                  label={buttonLabel}
                  confirmMessage={confirmFor(name)}
                  action={removeConnection.bind(null, person.person_id)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}