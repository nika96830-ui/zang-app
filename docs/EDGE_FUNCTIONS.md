# ZANG — Supabase Edge Functions

OpenAI key only on Supabase Secrets — never in Vercel or the browser.

## Functions

| Name | Role |
|------|------|
| `process-meeting` | Audio → Whisper → GPT minutes/tasks → DB; also enforces the Team/Freelance hour quota and spends the time top-up bonus |
| `export-tasks` | CSV / Markdown export |
| `billing-webhook` | GERCON HS Simple Billing v1.2 webhook skeleton — inert (501) until a real provider adapter is written |
| `create-checkout` | **Deprecated.** Returns `410` for every request; no longer creates Stripe sessions — see docs/STRIPE.md |
| `stripe-webhook` | **Deprecated, legacy-only.** Still applies Stripe events for pre-GERCON subscribers; never wire a new checkout flow to it — see docs/STRIPE.md |

CORS: every browser-facing function (`process-meeting`, `export-tasks`, `create-checkout`) shares
one allow-list in `supabase/functions/_shared/cors.ts`. The `ALLOWED_ORIGIN` secret below still
takes priority when set; without it, the functions allow `https://zang.phoyenix.com` and
`https://www.zang.phoyenix.com`. Add a new real ZANG origin there, not as a one-off hardcode
inside a single function. `stripe-webhook` and `billing-webhook` are server-to-server (the
provider calls them directly, never a browser) and do not use this module.

## Deploy

```bash
npx supabase login
npx supabase link --project-ref YOUR_REF
npx supabase secrets set OPENAI_API_KEY=sk-...
# Optional: narrows the CORS allow-list to exactly this origin. Without it, process-meeting,
# export-tasks and create-checkout already allow https://zang.phoyenix.com and
# https://www.zang.phoyenix.com (see supabase/functions/_shared/cors.ts).
npx supabase secrets set ALLOWED_ORIGIN=https://zang.phoyenix.com
# Legacy Stripe secrets — only needed to keep stripe-webhook reconciling pre-GERCON subscribers;
# create-checkout no longer uses them (see docs/STRIPE.md).
npx supabase secrets set STRIPE_SECRET_KEY=sk_...
npx supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...
npx supabase db push   # applies supabase/migrations/*, including the Team/top-up migration
npx supabase functions deploy process-meeting
npx supabase functions deploy export-tasks
npx supabase functions deploy billing-webhook
npx supabase functions deploy create-checkout
npx supabase functions deploy stripe-webhook
```
