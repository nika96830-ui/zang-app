-- All fixture identities synthetic; caller must use an isolated database and one transaction.
-- Use distinct IDs checked by inserts (a collision aborts rather than touching existing data).
INSERT INTO auth.users(id) VALUES ('ee151217-1111-4111-8111-111111111111'),('ee151217-2222-4222-8222-222222222222');
INSERT INTO public.profiles(id,plan,subscription_status,current_period_start,current_period_end,bonus_seconds_balance)
VALUES ('ee151217-1111-4111-8111-111111111111','freelance','active',now()-interval '1 day',now()+interval '29 days',0),
       ('ee151217-2222-4222-8222-222222222222','team','active',now()-interval '1 day',now()+interval '29 days',0)
ON CONFLICT(id) DO UPDATE SET plan=excluded.plan,subscription_status=excluded.subscription_status,current_period_start=excluded.current_period_start,current_period_end=excluded.current_period_end,bonus_seconds_balance=excluded.bonus_seconds_balance;
INSERT INTO public.meetings(id,user_id,title,status) VALUES
('ee151217-1111-4111-8111-111111111101','ee151217-1111-4111-8111-111111111111','Synthetic base','processing'),
('ee151217-1111-4111-8111-111111111102','ee151217-1111-4111-8111-111111111111','Synthetic overflow','processing'),
('ee151217-1111-4111-8111-111111111103','ee151217-1111-4111-8111-111111111111','Synthetic bonus','processing'),
('ee151217-1111-4111-8111-111111111104','ee151217-1111-4111-8111-111111111111','Synthetic denied','processing'),
('ee151217-2222-4222-8222-222222222201','ee151217-2222-4222-8222-222222222222','Synthetic other','processing');
DO $$
BEGIN
 IF has_table_privilege('authenticated','public.zang_candidate_central_topups','SELECT') OR
    has_table_privilege('authenticated','public.zang_candidate_central_topup_receipts','SELECT') OR
    has_function_privilege('anon','public.zang_candidate_apply_central_topup(text,text,uuid)','EXECUTE') OR
    has_function_privilege('authenticated','public.zang_candidate_reserve_with_bonus(uuid,uuid,integer)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected client privileges'; END IF;
END $$;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claim.role = 'service_role';
DO $$
DECLARE a uuid:='ee151217-1111-4111-8111-111111111111'; b uuid:='ee151217-2222-4222-8222-222222222222'; r record;
BEGIN
  -- first purchase, replay, and alternate event ID for the same payment.
  IF NOT public.zang_candidate_apply_central_topup('qa-20261217-tx1','qa-20261217-e1',a) THEN RAISE EXCEPTION 'first credit failed'; END IF;
  IF public.zang_candidate_apply_central_topup('qa-20261217-tx1','qa-20261217-e1',a) OR
     public.zang_candidate_apply_central_topup('qa-20261217-tx1','qa-20261217-e2',a) THEN RAISE EXCEPTION 'duplicate credit'; END IF;
  IF (SELECT bonus_seconds_balance FROM public.profiles WHERE id=a)<>18000 THEN RAISE EXCEPTION 'incorrect first balance'; END IF;
  BEGIN
    PERFORM public.zang_candidate_apply_central_topup('qa-20261217-tx1','qa-20261217-evil',b);
    RAISE EXCEPTION 'wrong owner accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'transaction/event identity conflict' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.zang_candidate_apply_central_topup('qa-20261217-tx2','qa-20261217-e1',a);
    RAISE EXCEPTION 'reused event accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'transaction/event identity conflict' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.zang_candidate_apply_central_topup('qa-20261217-tx2','qa-20261217-e2',a);
    RAISE EXCEPTION 'reused alternate delivery ID accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'transaction/event identity conflict' THEN RAISE; END IF; END;
  IF (SELECT count(*) FROM public.zang_candidate_central_topup_receipts WHERE transaction_id='qa-20261217-tx1')<>2 THEN RAISE EXCEPTION 'delivery history missing'; END IF;
  IF NOT public.zang_candidate_apply_central_topup('qa-20261217-tx2','qa-20261217-e3',a) THEN RAISE EXCEPTION 'second payment failed'; END IF;
  IF (SELECT bonus_seconds_balance FROM public.profiles WHERE id=a)<>36000 THEN RAISE EXCEPTION 'two credits wrong'; END IF;

  SELECT * INTO STRICT r FROM public.zang_candidate_reserve_with_bonus(a,'ee151217-1111-4111-8111-111111111101',35000);
  IF NOT r.allowed OR r.bonus_consumed<>0 OR r.bonus_remaining<>36000 THEN RAISE EXCEPTION 'base reservation failed'; END IF;
  SELECT * INTO STRICT r FROM public.zang_candidate_reserve_with_bonus(a,'ee151217-1111-4111-8111-111111111102',2000);
  IF NOT r.allowed OR r.bonus_consumed<>1000 OR r.bonus_remaining<>35000 THEN RAISE EXCEPTION 'overflow reservation failed'; END IF;
  SELECT * INTO STRICT r FROM public.zang_candidate_reserve_with_bonus(a,'ee151217-1111-4111-8111-111111111102',2000);
  IF r.allowed OR r.reason<>'already_processed' OR r.bonus_remaining<>35000 THEN RAISE EXCEPTION 'repeat reservation spent bonus'; END IF;
  -- Prior usage includes spent bonus; old formula base+remaining would wrongly reject this reservation.
  SELECT * INTO STRICT r FROM public.zang_candidate_reserve_with_bonus(a,'ee151217-1111-4111-8111-111111111103',35000);
  IF NOT r.allowed OR r.bonus_consumed<>35000 OR r.bonus_remaining<>0 THEN RAISE EXCEPTION 'remaining purchased time unusable'; END IF;
  SELECT * INTO STRICT r FROM public.zang_candidate_reserve_with_bonus(a,'ee151217-1111-4111-8111-111111111104',1);
  IF r.allowed OR r.reason<>'monthly_audio_limit_reached' OR r.bonus_remaining<>0 THEN RAISE EXCEPTION 'over-limit reservation admitted'; END IF;
  SELECT * INTO STRICT r FROM public.zang_candidate_reserve_with_bonus(a,'ee151217-2222-4222-8222-222222222201',10);
  IF r.allowed OR r.reason<>'meeting_not_found' THEN RAISE EXCEPTION 'cross-owner reservation admitted'; END IF;
  IF (SELECT bonus_seconds_balance FROM public.profiles WHERE id=b)<>0 THEN RAISE EXCEPTION 'isolation failed'; END IF;
  SELECT * INTO STRICT r FROM public.zang_candidate_reserve_with_bonus(b,'ee151217-2222-4222-8222-222222222201',126000);
  IF NOT r.allowed OR r.seconds_limit<>126000 OR r.bonus_consumed<>0 THEN RAISE EXCEPTION 'Team quota failed'; END IF;
  UPDATE public.profiles SET current_period_end=now()+interval '1 year' WHERE id=b;
  BEGIN
    PERFORM public.zang_candidate_reserve_with_bonus(b,'ee151217-2222-4222-8222-222222222201',1);
    RAISE EXCEPTION 'annual treated as monthly';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'annual allowance policy pending' THEN RAISE; END IF; END;
END $$;
RESET ROLE;
SELECT 'PASS: transaction identity replay/conflict, two topups, atomic base/bonus, retry, exhaustion, tenant isolation, Team quota, annual gate, restricted grants' AS result;
