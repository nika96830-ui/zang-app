# ZANG — Supabase Edge Functions

OpenAI key only on Supabase Secrets — never in Vercel or the browser.

## Functions

| Name | Role |
|------|------|
| `process-meeting` | Audio → Whisper → GPT minutes/tasks → DB |
| `export-tasks` | CSV / Markdown export |
| `create-checkout` | GERCON Central v1.2 candidate; hard-disabled until acceptance |
| `stripe-webhook` | Legacy Stripe handler retained for reconciliation; not GERCON |
| `billing-webhook` | Provider-neutral skeleton: no GERCON callback contract verified |

## Configuration and deployment boundaries

On the protected ZANG backend only, the central adapter expects the dedicated `HS_BILLING_APP_KEY`. The candidate never enables live checkout, even if `HS_BILLING_CHECKOUT_ENABLED` is set. Do not expose this key through frontend environment variables or logs.

Do not deploy functions or change existing Stripe secrets without the owner-approved release and rollback plan. See [billing requirements](BILLING.md).
