# ZANG — Supabase Edge Functions

OpenAI key only on Supabase Secrets — never in Vercel or the browser.

## Functions

| Name | Role |
|------|------|
| `process-meeting` | Audio → Whisper → GPT minutes/tasks → DB |
| `export-tasks` | CSV / Markdown export |
| `create-checkout` | Sandbox-only Stripe Checkout preparation (disabled by default) |
| `stripe-webhook` | Inactive pending signed subscription reconciliation |

## Deploy

Verify the target project and migration history first. The processing function requires the
additive atomic-admission migration and the existing reservation and claim RPCs. Test the
migration and both functions with synthetic recordings before updating production.

Set `ALLOWED_ORIGIN` to a comma-separated list of exact web origins when overriding the
defaults. The defaults are `https://zang.phoyenix.com` and `https://seyra-chi.vercel.app`.
Test deployments should configure only their own origin.

Deploy the frontend that sends `meetingId` before enforcing the new export contract.
Coordinate the frontend and function rollout so cached clients can reload the current app.

```bash
npx supabase login
npx supabase link --project-ref YOUR_REF
npx supabase functions deploy process-meeting
npx supabase functions deploy export-tasks
```
