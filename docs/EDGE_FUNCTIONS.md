# ZANG — Supabase Edge Functions

OpenAI key stays on the server only. Never put it in Vercel or the React app.

## Functions

| Name | Role |
|------|------|
| `process-meeting` | Download audio → Whisper → GPT minutes/tasks → save to DB |
| `export-tasks` | CSV / Markdown export of action items |

MCP (e.g. `create_task` for Trello) is the **next** layer — not required for launch.

## Deploy (once)

From a computer or CI:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase secrets set OPENAI_API_KEY=sk-...
npx supabase functions deploy process-meeting
npx supabase functions deploy export-tasks
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase.

## Client env (Vercel only)

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...   # anon public, not service_role
```

Then Redeploy the Vercel project.

## Test path

1. Register / login in the app
2. Record 10–15 seconds of speech
3. Stop → process
4. Meeting status becomes `completed`, tasks appear
