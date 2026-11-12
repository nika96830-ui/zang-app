# ZANG

AI meeting assistant: record, transcribe, summarize, tasks.

Languages: AZ | EN | TR | RU. Prices in AZN.

## Setup

1. Copy `.env.example` to `.env` and set Supabase URL + anon key.
2. Run `supabase-schema.sql` in Supabase SQL Editor, then apply the migrations
   in `supabase/migrations/` in order.
3. Deploy Edge Functions `process-meeting`, `export-tasks`, and the billing
   functions described in `docs/LEMON_SQUEEZY.md` to a development Supabase project.
4. Set `OPENAI_API_KEY` and Lemon Squeezy test-mode values in Supabase Secrets (never
   in the client or Git).

Launch limits: Free accounts get 5 AI-processed meetings per UTC calendar
month; Freelance includes up to 10 hours per user per paid billing period.
Team checkout stays hidden until seat management is implemented and tested.

```bash
npm install
npm run dev
```

## Deploy (Vercel)

Import this repo, add env:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Framework: Vite.
