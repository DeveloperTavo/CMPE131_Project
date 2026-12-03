# Adulting ✦

**Adulthood, handled.** A calendar and reminder web app for home, auto, health, and finance
responsibilities, with email and SMS reminders and task sharing.

CMPE 131 – Team 3: Octavio Diaz

## Tech stack

- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS**
- **Supabase**: Postgres database, Auth, Storage, Cron
- **Resend** for email, **Twilio** for SMS
- **Vercel** for hosting

## Running it on your computer

1. Install packages:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in the values (ask Octavio for them).
   Never commit `.env.local`.
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Open http://localhost:3000

## Database setup (new Supabase project only)

Run the files in `supabase/` **in order** in the Supabase SQL Editor, once each:
`schema.sql`, then `02_...` through `11_...`.
Read the comment at the top of `11_reminder_schedule.sql` first. It needs two Vault secrets.

## Reminders

Supabase Cron calls `GET /api/reminders/send` every 5 minutes with
`Authorization: Bearer <CRON_SECRET>`. To trigger it by hand:

```bash
curl -H "Authorization: Bearer YOUR_CRON_SECRET" http://localhost:3000/api/reminders/send
```

## Project structure

- `app/(app)/`: logged-in pages (dashboard, categories, files, shared, invite, settings)
- `app/login`, `app/signup`: auth pages
- `app/api/reminders/send`: reminder endpoint
- `components/`: reusable UI pieces
- `lib/actions/`: server actions (forms and buttons)
- `lib/`: helpers (dates, sharing, reminders, SMS, uploads)
- `supabase/`: database SQL files, run in order