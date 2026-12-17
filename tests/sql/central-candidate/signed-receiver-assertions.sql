-- Invoke only in an isolated test transaction with signed-receiver.sql, then ROLLBACK.
INSERT INTO auth.users(id) VALUES ('ee181218-1111-4111-8111-111111111111'),('ee181218-2222-4222-8222-222222222222');
INSERT INTO public.profiles(id,plan,bonus_seconds_balance) VALUES
('ee181218-1111-4111-8111-111111111111','free',0),('ee181218-2222-4222-8222-222222222222','free',0)
ON CONFLICT(id) DO UPDATE SET plan='free',bonus_seconds_balance=0;
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.zang_hs_inbox_v12','SELECT') OR
 has_table_privilege('anon','public.zang_hs_checkouts_v12','INSERT') OR
 has_function_privilege('authenticated','public.zang_hs_accept_v12(text,jsonb)','EXECUTE') OR
 has_function_privilege('anon','public.zang_hs_register_checkout_v12(text,text,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'client access permitted'; END IF;
END $$;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claim.role='service_role';
DO $$
DECLARE u uuid:='ee181218-1111-4111-8111-111111111111'; v uuid:='ee181218-2222-4222-8222-222222222222';
 e jsonb; topup jsonb; refund jsonb; paid jsonb; status_event jsonb; failed jsonb; old_start timestamptz:=date_trunc('day',now())-interval '1 day'; old_end timestamptz:=old_start+interval '30 days';
BEGIN
 PERFORM public.zang_hs_register_checkout_v12('test','cs_test_fixture_topup',u,'zang-addon-5h');
 PERFORM public.zang_hs_register_checkout_v12('test','cs_test_fixture_topup2',u,'zang-addon-5h');
 PERFORM public.zang_hs_register_checkout_v12('test','cs_test_fixture_sub',u,'zang-freelance-monthly');
 PERFORM public.zang_hs_register_checkout_v12('test','cs_test_fixture_team',v,'zang-team-annual');
 topup:=jsonb_build_object('schemaVersion','1.2','eventId','hs_evt_'||repeat('1',64),'appId','zang','environment','test','type','payment.succeeded','externalCustomerId',u,'offerId','zang-addon-5h','data',jsonb_build_object('checkoutSessionId','cs_test_fixture_topup','currency','eur','paymentIntentId','pi_fixture_1','amountMinor',500,'paymentStatus','paid'));
 IF public.zang_hs_accept_v12('test',topup)<>'applied' OR public.zang_hs_accept_v12('test',topup)<>'duplicate' THEN RAISE EXCEPTION 'topup/replay'; END IF;
 e:=jsonb_set(topup,'{eventId}',to_jsonb('hs_evt_'||repeat('2',64)));
 IF public.zang_hs_accept_v12('test',e)<>'duplicate' OR (SELECT bonus_seconds_balance FROM public.profiles WHERE id=u)<>18000 THEN RAISE EXCEPTION 'duplicate PI'; END IF;
 BEGIN
  PERFORM public.zang_hs_accept_v12('test',jsonb_set(topup,'{externalCustomerId}',to_jsonb(v))); RAISE EXCEPTION 'forged owner accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'event identity conflict' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.zang_hs_accept_v12('test',jsonb_set(e,'{eventId}',to_jsonb('hs_evt_'||repeat('3',64)))||jsonb_build_object('externalCustomerId',v)); RAISE EXCEPTION 'mapping mismatch accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'checkout mapping pending or invalid' THEN RAISE; END IF; END;
 refund:=topup||jsonb_build_object('eventId','hs_evt_'||repeat('4',64),'type','refund.succeeded','data',(topup->'data')||jsonb_build_object('refundId','re_fixture','refundStatus','succeeded','cumulativeRefundedMinor',500));
 IF public.zang_hs_accept_v12('test',refund)<>'review' OR (SELECT bonus_seconds_balance FROM public.profiles WHERE id=u)<>18000 THEN RAISE EXCEPTION 'refund not review or debited'; END IF;
 refund:=refund||jsonb_build_object('eventId','hs_evt_'||repeat('5',64),'data',(refund->'data')||jsonb_build_object('checkoutSessionId','cs_test_fixture_topup2','paymentIntentId','pi_fixture_2','refundId','re_fixture_2'));
 IF public.zang_hs_accept_v12('test',refund)<>'review' THEN RAISE EXCEPTION 'prior refund lost'; END IF;
 e:=topup||jsonb_build_object('eventId','hs_evt_'||repeat('6',64),'data',(topup->'data')||jsonb_build_object('checkoutSessionId','cs_test_fixture_topup2','paymentIntentId','pi_fixture_2'));
 IF public.zang_hs_accept_v12('test',e)<>'review' OR (SELECT bonus_seconds_balance FROM public.profiles WHERE id=u)<>18000 THEN RAISE EXCEPTION 'refund-before-payment granted'; END IF;
 paid:=topup||jsonb_build_object('eventId','hs_evt_'||repeat('7',64),'type','subscription.period.paid','offerId','zang-freelance-monthly','data',jsonb_build_object('checkoutSessionId','cs_test_fixture_sub','currency','eur','paymentIntentId','pi_fixture_invoice','invoiceId','in_fixture','subscriptionId','sub_fixture','subscriptionItemId','si_fixture','amountMinor',1000,'paymentStatus','paid','billingPeriodStart',old_start,'billingPeriodEnd',old_end));
 status_event:=paid||jsonb_build_object('eventId','hs_evt_'||repeat('8',64),'type','subscription.updated','data',(paid->'data')||jsonb_build_object('stateObservedAt',now(),'cancelAtPeriodEnd',true,'subscriptionStatus','active'));
 IF public.zang_hs_accept_v12('test',status_event)<>'review' THEN RAISE EXCEPTION 'state before payment'; END IF;
 IF public.zang_hs_accept_v12('test',paid)<>'applied' THEN RAISE EXCEPTION 'monthly period failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND plan='freelance' AND current_period_end=old_end AND cancel_at_period_end AND bonus_seconds_balance=18000) THEN RAISE EXCEPTION 'paid entitlement/cancel-before-paid lost'; END IF;
 IF public.zang_hs_accept_v12('test',paid)<>'duplicate' OR public.zang_hs_accept_v12('test',jsonb_set(paid,'{eventId}',to_jsonb('hs_evt_'||repeat('9',64))))<>'duplicate' THEN RAISE EXCEPTION 'invoice replay'; END IF;
 failed:=paid||jsonb_build_object('eventId','hs_evt_'||repeat('a',64),'type','payment.failed','data',(paid->'data')||jsonb_build_object('paymentStatus','failed'));
 IF public.zang_hs_accept_v12('test',failed)<>'observed' OR (SELECT plan FROM public.profiles WHERE id=u)<>'freelance' THEN RAISE EXCEPTION 'failed event removed paid access'; END IF;
 e:=status_event||jsonb_build_object('eventId','hs_evt_'||repeat('b',64),'data',(status_event->'data')||jsonb_build_object('stateObservedAt',now()-interval '1 hour','cancelAtPeriodEnd',false));
 IF public.zang_hs_accept_v12('test',e)<>'stale' OR NOT (SELECT cancel_at_period_end FROM public.profiles WHERE id=u) THEN RAISE EXCEPTION 'stale status overrode cancellation'; END IF;
 e:=paid||jsonb_build_object('eventId','hs_evt_'||repeat('c',64),'externalCustomerId',v,'offerId','zang-team-annual','data',(paid->'data')||jsonb_build_object('checkoutSessionId','cs_test_fixture_team','paymentIntentId','pi_fixture_annual','invoiceId','in_fixture_annual','subscriptionId','sub_fixture_annual','subscriptionItemId','si_fixture_annual','amountMinor',32000,'billingPeriodEnd',old_start+interval '1 year'));
 IF public.zang_hs_accept_v12('test',e)<>'review' OR (SELECT plan FROM public.profiles WHERE id=v)<>'free' THEN RAISE EXCEPTION 'annual unapproved grant'; END IF;
 -- Historic, expired paid period fixture for renewal; no real account is touched.
 PERFORM public.zang_hs_register_checkout_v12('test','cs_test_fixture_team_monthly',v,'zang-team-monthly');
 INSERT INTO public.zang_hs_subscription_v12(environment,user_id,subscription_id,subscription_item_id,offer_id,paid_start,paid_end)
 VALUES('test',v,'sub_team','si_team','zang-team-monthly',old_start-interval '30 days',old_start);
 UPDATE public.profiles SET plan='team',subscription_status='active',current_period_start=old_start-interval '30 days',current_period_end=old_start WHERE id=v;
 e:=paid||jsonb_build_object('eventId','hs_evt_'||repeat('d',64),'externalCustomerId',v,'offerId','zang-team-monthly','data',(paid->'data')||jsonb_build_object('checkoutSessionId','cs_test_fixture_team_monthly','paymentIntentId','pi_team_renewal','invoiceId','in_team_renewal','subscriptionId','sub_team','subscriptionItemId','si_team','amountMinor',3200));
 IF public.zang_hs_accept_v12('test',e)<>'applied' THEN RAISE EXCEPTION 'Team renewal rejected'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v AND plan='team' AND current_period_end=old_end) THEN RAISE EXCEPTION 'Team renewal profile failed'; END IF;
 e:=e||jsonb_build_object('eventId','hs_evt_'||repeat('e',64),'type','subscription.ended','data',(e->'data')||jsonb_build_object('stateObservedAt',now(),'cancelAtPeriodEnd',false,'subscriptionStatus','canceled'));
 IF public.zang_hs_accept_v12('test',e)<>'review' OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v AND plan='team' AND current_period_end=old_end) THEN RAISE EXCEPTION 'end event revoked paid period'; END IF;
END $$;
RESET ROLE;
SELECT 'PASS: mapping, topup, replay, PI/invoice uniqueness, tenant isolation, refund ordering, paid monthly period, Team renewal, stale status, cancellation, failure, annual hold, RLS' AS result;
