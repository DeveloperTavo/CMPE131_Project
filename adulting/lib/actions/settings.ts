"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/phone";

function goBackWithError(message: string): never {
  redirect(`/settings?error=${encodeURIComponent(message)}`);
}

// Saves name, phone, notification choices, and time zone
export async function saveSettings(formData: FormData) {
  const fullName = String(formData.get("fullName") ?? "").trim();
  const phoneInput = String(formData.get("phone") ?? "");
  const timezone = String(formData.get("timezone") ?? "");
  const notifyEmail = formData.get("notifyEmail") === "on";
  const notifySms = formData.get("notifySms") === "on";

  // Check everything first
  if (!fullName) goBackWithError("Please enter your name.");
  if (fullName.length > 80) goBackWithError("Your name is too long (80 characters max).");

  const { phone, valid } = normalizePhone(phoneInput);
  if (!valid) {
    goBackWithError("That phone number doesn't look right. Try something like (408) 555-1234.");
  }
  if (notifySms && !phone) {
    goBackWithError("Add a phone number to turn on text reminders.");
  }

  // Only accept real time zone names, like "America/Los_Angeles"
  if (!Intl.supportedValuesOf("timeZone").includes(timezone)) {
    goBackWithError("Please pick a time zone from the list.");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      phone,
      timezone,
      notify_email: notifyEmail,
      notify_sms: notifySms,
    })
    .eq("id", user.id);

  if (error) goBackWithError("Couldn't save your settings. Please try again.");

  revalidatePath("/", "layout"); // your new name shows everywhere right away
  redirect("/settings?saved=profile");
}

// Changes the logged-in user's password
export async function changePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (password.length < 8) goBackWithError("Password must be at least 8 characters.");
  if (password !== confirm) goBackWithError("The two passwords don't match.");

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });

  if (error) goBackWithError(error.message);

  redirect("/settings?saved=password");
}

// Logs out on EVERY device (phone, laptop, a friend's computer...)
export async function logoutEverywhere() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login");
}