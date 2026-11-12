import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

// Synthetic schema matches the inspected production columns, never production data.
export async function paymentDb() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users, email text, full_name text,
      avatar_url text, push_token text, updated_at timestamptz DEFAULT now(), created_at timestamptz DEFAULT now(), plan text DEFAULT 'free');
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own_profile ON public.profiles USING(auth.uid()=id) WITH CHECK(auth.uid()=id);
    CREATE TABLE public.meetings(id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users,
      status text DEFAULT 'processing', updated_at timestamptz DEFAULT now());
  `);
  await db.exec(readFileSync(new URL('../../supabase/migrations/20261106193058_lemon_squeezy_subscriptions_and_usage.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../../supabase/migrations/20261106221035_explicit_lemon_audio_allowance.sql', import.meta.url), 'utf8'));
  await db.exec(`GRANT USAGE ON SCHEMA public,auth TO authenticated,service_role;
    GRANT SELECT,INSERT,UPDATE ON public.profiles TO authenticated;
    GRANT ALL ON public.profiles,public.meetings TO service_role;
    SET ROLE service_role;
    SELECT set_config('request.jwt.claim.role','service_role',false);`);
  return db;
}
