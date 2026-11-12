# ZANG — Supabase Edge Functions

OpenAI key only on Supabase Secrets — never in Vercel or the browser.

## Functions

| Name | Role |
|------|------|
| `process-meeting` | Audio → Whisper → GPT minutes/tasks → DB |
| `export-tasks` | CSV / Markdown export |
| `create-checkout` | Authenticated, test-mode Lemon Squeezy Checkout |
| `lemon-webhook` | Signature-verified subscription updates |
| `customer-portal` | Authenticated subscription management |
| `owner-revenue` | Owner-only test-mode revenue metrics |

## Deploy

```bash
npx supabase login
npx supabase link --project-ref YOUR_REF
npx supabase functions deploy process-meeting
npx supabase functions deploy export-tasks
npx supabase functions deploy create-checkout
npx supabase functions deploy lemon-webhook
npx supabase functions deploy customer-portal
npx supabase functions deploy owner-revenue
```

Set `OPENAI_API_KEY` and Lemon Squeezy test credentials through the development
Supabase project's protected secret settings. Do not put secret values in
commands, source files, logs, or Git. See [LEMON_SQUEEZY.md](LEMON_SQUEEZY.md) for the
test-mode-only settings and webhook events. Link only a development project;
production deployment and live payments require owner approval.
