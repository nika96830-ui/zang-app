-- Based on Ohad Krispin's regression test. Run on disposable local PostgreSQL/Supabase after migrations.
-- psql -v ON_ERROR_STOP=1 -f tests/sql/subscription-handoff.sql
BEGIN;
SET LOCAL statement_timeout = '30s';
DO $$
DECLARE u uuid := gen_random_uuid(); v uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users(id,email,aud,role) VALUES
    (u,u::text||'@example.invalid','authenticated','authenticated'),
    (v,v::text||'@example.invalid','authenticated','authenticated');
  INSERT INTO public.profiles(id,plan) VALUES (u,'free'),(v,'free') ON CONFLICT(id) DO NOTHING;
  PERFORM set_config('zang.handoff_in_order',u::text,true);
  PERFORM set_config('zang.handoff_reversed',v::text,true);
END $$;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $$
DECLARE chronological uuid := current_setting('zang.handoff_in_order')::uuid;
  reversed uuid := current_setting('zang.handoff_reversed')::uuid; u uuid;
BEGIN
  FOREACH u IN ARRAY ARRAY[chronological,reversed] LOOP
    IF NOT public.apply_ordered_subscription_event('local_fixture',u::text||'-old-active',
      'subscription.updated',u,'freelance','active','2026-12-01','2027-01-01',false,
      '2026-12-01T10:00Z','sub_old') THEN RAISE EXCEPTION 'Initial activation rejected'; END IF;
    IF u = chronological THEN
      IF NOT public.apply_ordered_subscription_event('local_fixture',u::text||'-old-cancel',
        'subscription.deleted',u,'free','canceled',NULL,NULL,false,'2026-12-01T13:00Z','sub_old') THEN RAISE EXCEPTION 'Old cancellation rejected'; END IF;
    END IF;
    IF NOT public.apply_ordered_subscription_event('local_fixture',u::text||'-new-active',
      'subscription.updated',u,'freelance','active','2026-12-01','2027-01-01',false,
      '2026-12-01T14:00Z','sub_new') THEN RAISE EXCEPTION 'Replacement activation rejected (reversed: %)',u=reversed; END IF;
    IF u = reversed THEN
      IF public.apply_ordered_subscription_event('local_fixture',u::text||'-old-cancel',
        'subscription.deleted',u,'free','canceled',NULL,NULL,false,'2026-12-01T13:00Z','sub_old') THEN RAISE EXCEPTION 'Old cancellation replaced canonical subscription'; END IF;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p JOIN public.subscription_event_cursor c ON c.user_id=p.id
      WHERE p.id=u AND p.plan='freelance' AND p.subscription_status='active'
        AND p.current_period_end='2027-01-01'::timestamptz
        AND c.subscription_id='sub_new' AND c.event_id=u::text||'-new-active'
    ) THEN RAISE EXCEPTION 'Expected active replacement (reversed: %)',u=reversed; END IF;
    IF public.apply_ordered_subscription_event('local_fixture',u::text||'-new-active',
      'subscription.updated',u,'freelance','active','2026-12-01','2027-01-01',false,
      '2026-12-01T14:00Z','sub_new') THEN RAISE EXCEPTION 'Duplicate replacement applied'; END IF;
  END LOOP;
END $$;
RESET ROLE;
ROLLBACK;
