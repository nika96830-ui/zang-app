-- Synthetic identities and records are confined to the disposable test database.
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
INSERT INTO public.profiles (id) SELECT id FROM auth.users;
INSERT INTO public.meetings (id, user_id, audio_path) VALUES
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'one.wav'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002', 'two.wav');
INSERT INTO public.tasks (id, meeting_id, user_id, title) VALUES
  ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'First task'),
  ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002', 'Second task');
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('recordings', '00000000-0000-4000-8000-000000000001/one.wav'),
  ('recordings', '00000000-0000-4000-8000-000000000002/two.wav');

SET LOCAL ROLE anon;
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.meetings) OR EXISTS (SELECT FROM public.tasks) OR EXISTS (SELECT FROM public.profiles) THEN
    RAISE EXCEPTION 'Anonymous role can read private rows';
  END IF;
END;
$$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claim.role = 'authenticated';
DO $$
DECLARE
  owner_id uuid := current_setting('request.jwt.claim.sub')::uuid;
BEGIN
  IF (SELECT array_agg(user_id) FROM public.meetings) IS DISTINCT FROM ARRAY[owner_id]
     OR (SELECT array_agg(user_id) FROM public.tasks) IS DISTINCT FROM ARRAY[owner_id]
     OR (SELECT array_agg(id) FROM public.profiles) IS DISTINCT FROM ARRAY[owner_id] THEN
    RAISE EXCEPTION 'Authenticated role did not get exactly its own rows';
  END IF;
  IF (SELECT array_agg(name) FROM storage.objects) IS DISTINCT FROM ARRAY[owner_id::text || '/one.wav'] THEN
    RAISE EXCEPTION 'Storage policy did not restrict the role to its own folder';
  END IF;
  UPDATE public.meetings SET title = 'Should stay hidden' WHERE user_id <> owner_id;
  IF FOUND THEN RAISE EXCEPTION 'Cross-owner meeting update succeeded'; END IF;

  BEGIN
    UPDATE public.profiles SET plan = 'team' WHERE id = owner_id;
    RAISE EXCEPTION 'Expected the billing trigger to reject the update';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Billing fields can only be changed by trusted server operations' THEN RAISE; END IF;
  END;

  IF has_table_privilege(current_user, 'public.ai_usage_events', 'SELECT')
     OR has_table_privilege(current_user, 'public.subscription_events', 'SELECT')
     OR has_function_privilege(current_user, 'public.reserve_meeting_ai_usage(uuid,uuid,date,integer,integer,integer)', 'EXECUTE')
     OR has_function_privilege(current_user, 'public.claim_meeting_processing(uuid,uuid,text)', 'EXECUTE')
     OR has_function_privilege(current_user, 'public.apply_subscription_event(text,text,text,uuid,text,text,timestamptz,timestamptz,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Client role has access to a service-only table or function';
  END IF;
END;
$$;
RESET ROLE;

SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claim.role = 'service_role';
DO $$
DECLARE
  owner_id uuid := '00000000-0000-4000-8000-000000000001';
  owned_meeting uuid := '00000000-0000-4000-8000-000000000011';
  other_meeting uuid := '00000000-0000-4000-8000-000000000012';
  allowance record;
BEGIN
  SELECT * INTO STRICT allowance
    FROM public.reserve_meeting_ai_usage(owner_id, owned_meeting, date '2026-12-01', 5, 60, 120);
  IF allowance.allowed IS DISTINCT FROM true OR allowance.used_seconds IS DISTINCT FROM 60 THEN
    RAISE EXCEPTION 'Expected the first reservation to use 60 seconds';
  END IF;
  SELECT * INTO STRICT allowance
    FROM public.reserve_meeting_ai_usage(owner_id, owned_meeting, date '2026-12-01', 5, 60, 120);
  IF (SELECT count(*) FROM public.ai_usage_events WHERE user_id = owner_id) <> 1
     OR allowance.used_seconds IS DISTINCT FROM 60 OR allowance.reason IS DISTINCT FROM 'already_processed' THEN
    RAISE EXCEPTION 'Repeat reservation changed usage';
  END IF;

  IF public.claim_meeting_processing(owner_id, other_meeting, 'two.wav') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Processing claim accepted a different owner';
  END IF;
  IF public.claim_meeting_processing(owner_id, owned_meeting, 'one.wav') IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Processing claim denied its first valid request';
  END IF;
  IF public.claim_meeting_processing(owner_id, owned_meeting, 'one.wav') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Processing claim admitted a duplicate';
  END IF;

  IF public.apply_subscription_event(
    'fixture', 'first-event', 'updated', owner_id, 'freelance', 'active', '2026-12-01', '2027-01-01', false
  ) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Subscription event was not applied';
  END IF;
  IF public.apply_subscription_event(
    'fixture', 'first-event', 'updated', owner_id, 'free', 'canceled', NULL, NULL, false
  ) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Subscription event was not applied exactly once';
  END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
  IF (SELECT plan FROM public.profiles WHERE id = '00000000-0000-4000-8000-000000000001') IS DISTINCT FROM 'freelance' THEN
    RAISE EXCEPTION 'Duplicate subscription event modified the customer plan';
  END IF;
END;
$$;

-- An earlier processing claim must not leave a new reservation or modify the meeting status.
DO $$
DECLARE
  owner_id uuid := '00000000-0000-4000-8000-000000000002';
  owned_meeting uuid := '00000000-0000-4000-8000-000000000012';
  distinct_meeting uuid := '00000000-0000-4000-8000-000000000013';
  result record;
  status_before text;
BEGIN
  IF has_function_privilege('authenticated', 'public.admit_meeting_ai_processing(uuid,uuid,text,date,integer,integer,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admit_meeting_ai_processing(uuid,uuid,text,date,integer,integer,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous or authenticated role can invoke admission';
  END IF;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  SELECT status INTO status_before FROM public.meetings WHERE id = owned_meeting;
  IF NOT public.claim_meeting_processing(owner_id, owned_meeting, 'two.wav') THEN
    RAISE EXCEPTION 'Preexisting claim setup failed';
  END IF;
  SELECT * INTO STRICT result FROM public.admit_meeting_ai_processing(owner_id, owned_meeting, 'two.wav', date '2026-12-01', 5, 60, 120);
  IF result.allowed OR result.reason IS DISTINCT FROM 'meeting_already_processed'
     OR EXISTS (SELECT FROM public.ai_usage_events WHERE meeting_id = owned_meeting)
     OR (SELECT status FROM public.meetings WHERE id = owned_meeting) IS DISTINCT FROM status_before THEN
    RAISE EXCEPTION 'Failed claim left accounting or meeting changes behind';
  END IF;
  INSERT INTO public.meetings(id,user_id,audio_path) VALUES(distinct_meeting,owner_id,'third.wav');
  SELECT * INTO STRICT result FROM public.admit_meeting_ai_processing(owner_id, distinct_meeting, 'third.wav', date '2026-12-01', 5, 60, 120);
  IF result.allowed IS DISTINCT FROM true OR result.used_seconds IS DISTINCT FROM 60
     OR NOT EXISTS (SELECT FROM public.meeting_processing_claims WHERE meeting_id = distinct_meeting) THEN
    RAISE EXCEPTION 'Successful admission did not persist exactly one claim and charge';
  END IF;
END;
$$;

DO $$
DECLARE
  owner_id uuid := '00000000-0000-4000-8000-000000000001';
  before_bonus uuid := '00000000-0000-4000-8000-000000000014';
  into_bonus uuid := '00000000-0000-4000-8000-000000000015';
  rest_of_bonus uuid := '00000000-0000-4000-8000-000000000016';
  exhausted uuid := '00000000-0000-4000-8000-000000000017';
  period date := (now() AT TIME ZONE 'UTC')::date;
  row_result record;
BEGIN
  IF has_function_privilege('authenticated', 'public.admit_zang_individual_ai_usage(uuid,uuid,text,date,integer,integer,integer)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.consume_bonus_seconds(uuid,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected split or client debit permission';
  END IF;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  UPDATE public.profiles SET plan='freelance', subscription_status='active',
    current_period_start=now()-interval '10 minutes', current_period_end=now()+interval '30 days'
    WHERE id=owner_id;
  -- The historical tests use 2026-12-01. Remove that synthetic usage only if it is today's fixture window.
  DELETE FROM public.ai_usage_events WHERE user_id=owner_id AND period_start=period;
  INSERT INTO public.meetings (id, user_id, audio_path)
    SELECT m,owner_id,'usage.wav' FROM unnest(ARRAY[before_bonus,into_bonus,rest_of_bonus,exhausted]) AS m;
  IF public.apply_time_topup('test','bonus-fixture',owner_id,18000) IS DISTINCT FROM true
     OR public.apply_time_topup('test','bonus-fixture',owner_id,18000) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Top-up deduplication failed';
  END IF;
  SELECT * INTO STRICT row_result FROM public.admit_zang_individual_ai_usage(owner_id,before_bonus,'usage.wav',period,2147483647,35950,36000);
  IF row_result.allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Base quota unexpectedly denied'; END IF;
  SELECT * INTO STRICT row_result FROM public.admit_zang_individual_ai_usage(owner_id,into_bonus,'usage.wav',period,2147483647,100,36000);
  IF row_result.allowed IS DISTINCT FROM true OR (SELECT bonus_seconds_balance FROM public.profiles WHERE id=owner_id) <> 17950 THEN
    RAISE EXCEPTION 'First overflow must spend exactly 50 bonus seconds';
  END IF;
  SELECT * INTO STRICT row_result FROM public.admit_zang_individual_ai_usage(owner_id,into_bonus,'usage.wav',period,2147483647,100,36000);
  IF row_result.allowed OR (SELECT bonus_seconds_balance FROM public.profiles WHERE id=owner_id) <> 17950 THEN
    RAISE EXCEPTION 'Duplicate admission spent bonus';
  END IF;
  SELECT * INTO STRICT row_result FROM public.admit_zang_individual_ai_usage(owner_id,rest_of_bonus,'usage.wav',period,2147483647,17950,36000);
  IF row_result.allowed IS DISTINCT FROM true OR row_result.used_seconds <> 54000
     OR (SELECT bonus_seconds_balance FROM public.profiles WHERE id=owner_id) <> 0 THEN
    RAISE EXCEPTION 'Remaining balance did not retain its full value';
  END IF;
  SELECT * INTO STRICT row_result FROM public.admit_zang_individual_ai_usage(owner_id,exhausted,'usage.wav',period,2147483647,1,36000);
  IF row_result.allowed OR row_result.reason IS DISTINCT FROM 'monthly_audio_limit_reached'
     OR EXISTS (SELECT FROM public.ai_usage_events WHERE meeting_id=exhausted) THEN
    RAISE EXCEPTION 'Exhausted quota allowed new usage';
  END IF;
END;
$$;
