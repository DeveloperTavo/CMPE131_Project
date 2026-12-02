import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SubmitButton from "@/components/SubmitButton";
import DangerButton from "@/components/DangerButton";
import { changePassword, logoutEverywhere, saveSettings } from "@/lib/actions/settings";

type Params = Promise<{ saved?: string; error?: string }>;

const inputStyle =
  "w-full rounded-lg border border-gray-300 px-3 py-2 font-normal text-gray-900 shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-light/40";

export default function SettingsPage({ searchParams }: { searchParams: Params }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">Settings</h1>
        <p className="text-gray-600">Manage your account, notifications, and preferences.</p>
      </div>

      <Suspense fallback={<p className="text-gray-500">Loading your settings...</p>}>
        <SettingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SettingsContent({ searchParams }: { searchParams: Params }) {
  await connection();
  const { saved, error } = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, phone, timezone, notify_email, notify_sms")
    .eq("id", user.id)
    .single();

  // Every time zone name the computer knows, like "America/New_York"
  const timeZones = Intl.supportedValuesOf("timeZone");

  return (
    <>
      {saved === "profile" && <Banner type="success">Your settings were saved.</Banner>}
      {saved === "password" && <Banner type="success">Your password was changed.</Banner>}
      {error && <Banner type="error">{error}</Banner>}

      {/* ---------- Main settings form ---------- */}
      <form action={saveSettings} className="flex flex-col gap-6">
        <Card title="Profile & Account">
          <div className="flex flex-col gap-4">
            <Field label="Name">
              <input
                name="fullName"
                defaultValue={profile?.full_name ?? ""}
                required
                maxLength={80}
                autoComplete="name"
                className={inputStyle}
              />
            </Field>

            <Field label="Email">
              <p className="py-2 font-normal text-gray-600">{user.email}</p>
            </Field>

            <Field label="Phone number (for text reminders)">
              <input
                name="phone"
                type="tel"
                defaultValue={profile?.phone ?? ""}
                placeholder="(408) 555-1234"
                autoComplete="tel"
                className={inputStyle}
              />
              <span className="text-xs font-normal text-gray-500">
                US numbers can be typed any way. For other countries, start with + and the
                country code.
              </span>
            </Field>
          </div>
        </Card>

        <Card title="Notifications">
          <div className="flex flex-col gap-3">
            <Toggle
              name="notifyEmail"
              label="Email reminders"
              checked={profile?.notify_email ?? true}
            />
            <Toggle
              name="notifySms"
              label="Text message (SMS) reminders"
              hint="Needs a phone number. Standard message rates may apply."
              checked={profile?.notify_sms ?? false}
            />
            <p className="text-xs text-gray-500">
              Each task also has its own Email / SMS choice. You get a reminder only when it&apos;s
              turned on in <strong>both</strong> places.
            </p>
          </div>
        </Card>

        <Card title="Time Zone">
          <Field label="Your time zone">
            <select
              name="timezone"
              defaultValue={profile?.timezone ?? "America/Los_Angeles"}
              className={inputStyle}
            >
              {timeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replace(/_/g, " ")}
                </option>
              ))}
            </select>
            <span className="text-xs font-normal text-gray-500">
              Due times and reminders use this time zone.
            </span>
          </Field>
        </Card>

        <div className="flex justify-end">
          <SubmitButton label="Save Settings" />
        </div>
      </form>

      {/* ---------- Change password ---------- */}
      <Card title="Change Password">
        <form action={changePassword} className="flex flex-col gap-4">
          <Field label="New password">
            <input
              name="password"
              type="password"
              minLength={8}
              required
              autoComplete="new-password"
              className={inputStyle}
            />
          </Field>
          <Field label="Type it again">
            <input
              name="confirm"
              type="password"
              minLength={8}
              required
              autoComplete="new-password"
              className={inputStyle}
            />
          </Field>
          <div className="flex justify-end">
            <SubmitButton label="Change Password" />
          </div>
        </form>
      </Card>

      {/* ---------- About You ---------- */}
      <Card title="About You">
        <p className="text-sm text-gray-600">
          Your answers about your home, vehicles, health, and finances power your suggested
          reminders.{" "}
          <Link href="/about-you" className="font-semibold text-brand underline">
            Edit your answers →
          </Link>
        </p>
      </Card>

      {/* ---------- Log out everywhere ---------- */}
      <Card title="Log Out of All Devices">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-600">
            Signs you out on every phone and computer, including this one.
          </p>
          <DangerButton
            label="Log Out Everywhere"
            pendingLabel="Logging out..."
            confirmMessage="Log out on every device, including this one?"
            action={logoutEverywhere}
          />
        </div>
      </Card>
    </>
  );
}

// ---------- Small building blocks for this page ----------

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold text-gray-700">
      {label}
      {children}
    </label>
  );
}

function Toggle({
  name,
  label,
  hint,
  checked,
}: {
  name: string;
  label: string;
  hint?: string;
  checked: boolean;
}) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        type="checkbox"
        name={name}
        defaultChecked={checked}
        className="mt-0.5 h-4 w-4 accent-brand"
      />
      <span>
        <span className="font-semibold">{label}</span>
        {hint && <span className="block text-xs text-gray-500">{hint}</span>}
      </span>
    </label>
  );
}

function Banner({ type, children }: { type: "success" | "error"; children: ReactNode }) {
  return (
    <p
      className={`rounded-lg p-3 text-sm ${
        type === "success" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
      }`}
    >
      {children}
    </p>
  );
}