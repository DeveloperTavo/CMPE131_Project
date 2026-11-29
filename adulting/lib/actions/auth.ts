"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Only allow "next" to be a page on OUR site (like "/join/abc"), never another website.
// Without this check, a bad link could send people somewhere dangerous after logging in.
function safeNext(value: FormDataEntryValue | null): string | null {
  const next = typeof value === "string" ? value : "";
  if (next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) {
    return next;
  }
  return null;
}

// Sends the user back to a page with an error message (and keeps "next" if there is one)
function goBackWithError(page: string, message: string, next: string | null): never {
  const params = new URLSearchParams({ error: message });
  if (next) params.set("next", next);
  redirect(`${page}?${params.toString()}`);
}

export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  if (!email || !password) {
    goBackWithError("/login", "Please enter your email and password.", next);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    goBackWithError("/login", "Wrong email or password. Please try again.", next);
  }

  redirect(next ?? "/dashboard");
}

export async function signup(formData: FormData) {
  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  if (!fullName || !email || !password) {
    goBackWithError("/signup", "Please fill in every field.", next);
  }
  if (password.length < 8) {
    goBackWithError("/signup", "Password must be at least 8 characters.", next);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    // This is what our database trigger reads to fill in the profile name
    options: { data: { full_name: fullName } },
  });

  if (error) {
    goBackWithError("/signup", error.message, next);
  }

  // Came from an invite link? Go back there. Otherwise, start onboarding.
  redirect(next ?? "/about-you?welcome=1");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}