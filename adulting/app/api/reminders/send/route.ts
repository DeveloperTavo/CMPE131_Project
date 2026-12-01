import { NextResponse, type NextRequest } from "next/server";
import { sendDueReminders } from "@/lib/reminders";

// GET /api/reminders/send
// Called by the timer every few minutes. Requires the secret password.
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const expected = `Bearer ${process.env.CRON_SECRET}`;

  if (!process.env.CRON_SECRET || authHeader !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await sendDueReminders();
  return NextResponse.json(result);
}