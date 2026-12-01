import "server-only"; // crash the build if this is ever imported into browser code
import { createClient } from "@supabase/supabase-js";

// A Supabase connection with the SECRET key.
// It skips all security rules (RLS), so only use it in trusted server code
// like the reminder job, and never for anything a user can directly control.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}