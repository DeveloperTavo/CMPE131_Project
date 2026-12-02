import "server-only";

// Sends one text message through Twilio.
// Returns an error message, or null if Twilio accepted it.
export async function sendSms(to: string, body: string): Promise<string | null> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;

  if (!sid || !token || !from) {
    return "Twilio isn't set up yet (missing environment variables).";
  }

  // Twilio TRIAL accounts can't send custom text. They must send one of Twilio's
  // pre-written messages, chosen by a template name like "sms_appointment_reminders".
  // If TWILIO_TRIAL_TEMPLATE is set, send that instead of our own message.
  const messageBody = process.env.TWILIO_TRIAL_TEMPLATE || body;

  // Twilio wants our Account SID and Auth Token as a username and password
  const credentials = Buffer.from(`${sid}:${token}`).toString("base64");

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: from, Body: messageBody }),
      }
  );

  if (!response.ok) {
    // Twilio explains what went wrong in the response
    const details = (await response.json().catch(() => null)) as { message?: string } | null;
    return details?.message ?? `Twilio error ${response.status}`;
  }

  return null;
}