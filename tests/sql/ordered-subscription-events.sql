-- Run only on a disposable local Supabase database after applying all candidate migrations.
-- psql -v ON_ERROR_STOP=1 -f tests/sql/ordered-subscription-events.sql
-- Synthetic users, no external network/provider calls; rollback at end.
BEGIN;
SET LOCAL statement_timeout = '30s';
DO $$
DECLARE u uuid := gen_random_uuid(); v uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users(id, email, aud, role) VALUES (u, u::text||'@example.invalid','authenticated','authenticated'), (v,v::text||'@example.invalid','authenticated','authenticated');
  INSERT INTO public.profiles(id,plan) VALUES(u,'free'),(v,'free') ON CONFLICT(id) DO NOTHING;
  PERFORM set_config('zang.test_u',u::text,true);
  PERFORM set_config('zang.test_v',v::text,true);
END $$;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $$
DECLARE u uuid := current_setting('zang.test_u')::uuid; v uuid := current_setting('zang.test_v')::uuid; p text := 'local_fixture';
BEGIN
  IF NOT public.apply_ordered_subscription_event(p,u::text||'cancel','subscription.deleted',u,'free','canceled',NULL,NULL,false,'2026-12-01T11:00Z','s1') THEN RAISE EXCEPTION 'cancel rejected'; END IF;
  IF public.apply_ordered_subscription_event(p,u::text||'active','subscription.updated',u,'freelance','active','2026-12-01','2027-01-01',false,'2026-12-01T10:00Z','s1') THEN RAISE EXCEPTION 'stale activation applied'; END IF;
  IF public.apply_ordered_subscription_event(p,u::text||'cancel','subscription.deleted',u,'free','canceled',NULL,NULL,false,'2026-12-01T11:00Z','s1') THEN RAISE EXCEPTION 'replay applied'; END IF;
  IF (SELECT plan FROM public.profiles WHERE id=u) <> 'free' THEN RAISE EXCEPTION 'stale activation changed plan'; END IF;
  IF NOT public.apply_ordered_subscription_event(p,v::text||'active','subscription.updated',v,'freelance','active','2026-12-01','2027-01-01',false,'2026-12-01T10:00Z','canonical') THEN RAISE EXCEPTION 'activation rejected'; END IF;
  IF public.apply_ordered_subscription_event(p,v::text||'duplicate_cancel','subscription.deleted',v,'free','canceled',NULL,NULL,false,'2026-12-01T12:00Z','duplicate') THEN RAISE EXCEPTION 'duplicate cancellation changed canonical plan'; END IF;
  IF NOT public.apply_ordered_subscription_event(p,v::text||'renew','subscription.updated',v,'freelance','active','2027-01-01','2027-02-01',false,'2026-12-01T11:00Z','canonical') THEN RAISE EXCEPTION 'ignored duplicate poisoned canonical watermark'; END IF;
  IF (SELECT plan FROM public.profiles WHERE id=v) <> 'freelance' THEN RAISE EXCEPTION 'canonical subscription lost'; END IF;
  IF NOT public.apply_ordered_subscription_event(p,v::text||'canonical_cancel','subscription.deleted',v,'free','canceled',NULL,NULL,false,'2026-12-01T12:30Z','canonical') THEN RAISE EXCEPTION 'canonical cancel rejected'; END IF;
  IF public.apply_ordered_subscription_event(p,v::text||'duplicate_stale','subscription.updated',v,'freelance','active','2026-12-01','2027-01-01',false,'2026-12-01T11:30Z','duplicate') THEN RAISE EXCEPTION 'duplicate resurrected'; END IF;
  IF (SELECT plan FROM public.profiles WHERE id=v) <> 'free' THEN RAISE EXCEPTION 'canceled profile changed'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
