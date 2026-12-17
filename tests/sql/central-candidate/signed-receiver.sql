-- REVIEW ONLY: ZANG, exact GERCON v1.2 wire contract 2026-12-17.
-- Requires existing apply_time_topup RPC and bonus balance (verified in zang-test).
-- Execute in a single transaction; production migration/reconciliation NOT authorized.
CREATE TABLE public.zang_hs_checkouts_v12 (
 environment text NOT NULL CHECK (environment IN ('test','live')),
 session_id text NOT NULL CHECK (session_id ~ '^cs_(test|live)_[A-Za-z0-9_]+$'),
 user_id uuid NOT NULL REFERENCES auth.users(id),
 offer_id text NOT NULL CHECK (offer_id IN ('zang-addon-5h','zang-freelance-monthly','zang-freelance-annual','zang-team-monthly','zang-team-annual')),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (session_id ~ ('^cs_'||environment||'_[A-Za-z0-9_]+$')),
 PRIMARY KEY(environment,session_id)
);
CREATE TABLE public.zang_hs_inbox_v12 (
 environment text NOT NULL CHECK (environment IN ('test','live')),
 event_id text NOT NULL CHECK (event_id ~ '^hs_evt_[a-f0-9]{64}$'),
 user_id uuid NOT NULL REFERENCES auth.users(id),
 payload jsonb NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('applied','observed','review','stale','duplicate')),
 reason text NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(environment,event_id)
);
CREATE INDEX zang_hs_inbox_review_v12 ON public.zang_hs_inbox_v12(environment,received_at) WHERE outcome='review';
CREATE INDEX zang_hs_inbox_payment_v12 ON public.zang_hs_inbox_v12(environment,(payload->'data'->>'paymentIntentId'));
CREATE TABLE public.zang_hs_payments_v12 (
 environment text NOT NULL, payment_intent_id text NOT NULL, invoice_id text,
 subscription_id text, subscription_item_id text,
 session_id text NOT NULL, user_id uuid NOT NULL REFERENCES auth.users(id),
 offer_id text NOT NULL, amount_minor integer NOT NULL CHECK(amount_minor>0),
 period_start timestamptz, period_end timestamptz,
 outcome text NOT NULL CHECK(outcome IN ('applied','review','stale')),
 PRIMARY KEY(environment,payment_intent_id), UNIQUE(environment,invoice_id),
 FOREIGN KEY(environment,session_id) REFERENCES public.zang_hs_checkouts_v12(environment,session_id)
);
CREATE TABLE public.zang_hs_subscription_v12 (
 environment text NOT NULL, user_id uuid NOT NULL REFERENCES auth.users(id),
 subscription_id text NOT NULL, subscription_item_id text NOT NULL, offer_id text NOT NULL,
 paid_start timestamptz NOT NULL, paid_end timestamptz NOT NULL,
 state_observed_at timestamptz, cancel_at_period_end boolean NOT NULL DEFAULT false,
 PRIMARY KEY(environment,user_id), UNIQUE(environment,subscription_id)
);
ALTER TABLE public.zang_hs_checkouts_v12 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zang_hs_inbox_v12 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zang_hs_payments_v12 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zang_hs_subscription_v12 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zang_hs_checkouts_v12,public.zang_hs_inbox_v12,public.zang_hs_payments_v12,public.zang_hs_subscription_v12 FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.zang_hs_checkouts_v12,public.zang_hs_inbox_v12,public.zang_hs_payments_v12 TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.zang_hs_subscription_v12 TO service_role;

CREATE FUNCTION public.zang_hs_register_checkout_v12(p_environment text,p_session_id text,p_user_id uuid,p_offer_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE m public.zang_hs_checkouts_v12%ROWTYPE;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'trusted server required' USING ERRCODE='42501'; END IF;
 IF p_environment NOT IN ('test','live') OR p_session_id !~ ('^cs_'||p_environment||'_[A-Za-z0-9_]+$') THEN RAISE EXCEPTION 'invalid checkout'; END IF;
 INSERT INTO public.zang_hs_checkouts_v12(environment,session_id,user_id,offer_id) VALUES(p_environment,p_session_id,p_user_id,p_offer_id) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT m FROM public.zang_hs_checkouts_v12 WHERE environment=p_environment AND session_id=p_session_id;
 IF m.user_id IS DISTINCT FROM p_user_id OR m.offer_id IS DISTINCT FROM p_offer_id THEN RAISE EXCEPTION 'checkout mapping conflict'; END IF;
 RETURN true;
END $$;

CREATE FUNCTION public.zang_hs_accept_v12(p_environment text,p_payload jsonb)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE e text:=p_payload->>'eventId'; typ text:=p_payload->>'type'; u uuid:=(p_payload->>'externalCustomerId')::uuid;
 offer text:=p_payload->>'offerId'; d jsonb:=p_payload->'data'; sess text:=d->>'checkoutSessionId';
 pi text:=d->>'paymentIntentId'; inv text:=d->>'invoiceId'; sid text:=d->>'subscriptionId'; item text:=d->>'subscriptionItemId';
 amount int:=(d->>'amountMinor')::int; start_at timestamptz; end_at timestamptz; observed_at timestamptz;
 expected int; plan_name text; prior_state jsonb; next_cancel boolean; next_observed timestamptz; result text:='observed'; why text:='non_grant_event';
 m public.zang_hs_checkouts_v12%ROWTYPE; old public.zang_hs_inbox_v12%ROWTYPE;
 payment public.zang_hs_payments_v12%ROWTYPE; sub public.zang_hs_subscription_v12%ROWTYPE; prof public.profiles%ROWTYPE;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'trusted server required' USING ERRCODE='42501'; END IF;
 IF p_environment NOT IN ('test','live') OR p_payload->>'environment' IS DISTINCT FROM p_environment OR
    p_payload->>'schemaVersion' IS DISTINCT FROM '1.2' OR p_payload->>'appId' IS DISTINCT FROM 'zang'
    OR e IS NULL OR e !~ '^hs_evt_[a-f0-9]{64}$' OR d->>'currency' IS DISTINCT FROM 'eur'
    OR typ IS NULL OR typ NOT IN ('payment.succeeded','subscription.period.paid','payment.failed','subscription.updated','subscription.ended','refund.succeeded','dispute.updated')
 THEN RAISE EXCEPTION 'invalid signed event'; END IF;
 expected:=CASE offer WHEN 'zang-addon-5h' THEN 500 WHEN 'zang-freelance-monthly' THEN 1000 WHEN 'zang-freelance-annual' THEN 9500 WHEN 'zang-team-monthly' THEN 3200 WHEN 'zang-team-annual' THEN 32000 END;
 IF expected IS NULL THEN RAISE EXCEPTION 'invalid offer'; END IF;
 -- Short global serialisation per environment makes event/PI/invoice ownership and refund-before-paid checks atomic.
 -- Same per-user lock as quota/top-up path; existing legacy callers must be reconciled before LIVE.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('zang-hs-v12:'||p_environment,0));
 SELECT * INTO old FROM public.zang_hs_inbox_v12 WHERE environment=p_environment AND event_id=e;
 IF FOUND THEN
   IF old.payload IS DISTINCT FROM p_payload THEN RAISE EXCEPTION 'event identity conflict'; END IF;
   RETURN 'duplicate';
 END IF;
 SELECT * INTO m FROM public.zang_hs_checkouts_v12 WHERE environment=p_environment AND session_id=sess;
 IF NOT FOUND OR m.user_id IS DISTINCT FROM u OR m.offer_id IS DISTINCT FROM offer THEN RAISE EXCEPTION 'checkout mapping pending or invalid'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,2));
 SELECT * INTO STRICT prof FROM public.profiles WHERE id=u FOR UPDATE;
 SELECT * INTO sub FROM public.zang_hs_subscription_v12 WHERE environment=p_environment AND user_id=u;
 IF typ IN ('payment.succeeded','subscription.period.paid') THEN
   IF pi IS NULL OR pi !~ '^pi_[A-Za-z0-9_]+$' OR amount IS DISTINCT FROM expected OR d->>'paymentStatus' IS DISTINCT FROM 'paid' THEN RAISE EXCEPTION 'invalid paid event'; END IF;
   IF typ='payment.succeeded' AND (offer<>'zang-addon-5h' OR inv IS NOT NULL OR sid IS NOT NULL) THEN RAISE EXCEPTION 'invalid topup'; END IF;
   IF typ='subscription.period.paid' THEN
     start_at:=(d->>'billingPeriodStart')::timestamptz; end_at:=(d->>'billingPeriodEnd')::timestamptz;
     IF offer='zang-addon-5h' OR inv IS NULL OR sid IS NULL OR item IS NULL OR start_at IS NULL OR end_at IS NULL OR end_at<=start_at THEN RAISE EXCEPTION 'invalid period'; END IF;
   END IF;
   SELECT * INTO payment FROM public.zang_hs_payments_v12 WHERE environment=p_environment AND (payment_intent_id=pi OR (inv IS NOT NULL AND invoice_id=inv));
   IF FOUND THEN
     IF payment.payment_intent_id IS DISTINCT FROM pi OR payment.invoice_id IS DISTINCT FROM inv OR payment.user_id IS DISTINCT FROM u OR
        payment.offer_id IS DISTINCT FROM offer OR payment.session_id IS DISTINCT FROM sess OR
        payment.subscription_id IS DISTINCT FROM sid OR payment.subscription_item_id IS DISTINCT FROM item OR payment.period_start IS DISTINCT FROM start_at OR payment.period_end IS DISTINCT FROM end_at
     THEN RAISE EXCEPTION 'payment identity conflict'; END IF;
     result:='duplicate'; why:='payment_already_recorded';
   ELSE
     IF EXISTS(SELECT 1 FROM public.zang_hs_inbox_v12 i WHERE i.environment=p_environment AND i.payload->'data'->>'paymentIntentId'=pi AND i.payload->>'type' IN ('refund.succeeded','dispute.updated')) THEN
       result:='review'; why:='prior_refund_or_dispute';
     ELSIF typ='payment.succeeded' THEN
       IF public.apply_time_topup('hs-simple-central-v12-'||p_environment,pi,u,18000) IS DISTINCT FROM true THEN RAISE EXCEPTION 'historical topup requires reconciliation'; END IF;
       result:='applied'; why:='topup_18000';
     ELSIF offer LIKE '%-annual' THEN
       result:='review'; why:='annual_allocation_pending';
     ELSIF end_at-start_at>interval '35 days' OR end_at-start_at<interval '25 days' OR start_at>now() THEN
       result:='review'; why:='unexpected_monthly_period';
     ELSIF sub.user_id IS NULL AND (coalesce(prof.plan,'free')<>'free' OR prof.stripe_customer_id IS NOT NULL OR prof.stripe_subscription_id IS NOT NULL) THEN
       result:='review'; why:='legacy_mapping_requires_reconciliation';
     ELSIF sub.user_id IS NOT NULL AND end_at<=sub.paid_end THEN
       result:='stale'; why:='paid_period_not_newer';
     ELSIF sub.user_id IS NOT NULL AND (sub.subscription_id<>sid OR sub.subscription_item_id<>item OR sub.offer_id<>offer OR start_at<sub.paid_end) THEN
       result:='review'; why:='changed_or_overlapping_subscription';
     ELSIF end_at<=now() THEN
       result:='stale'; why:='expired_period';
     ELSE
       plan_name:=CASE WHEN offer='zang-team-monthly' THEN 'team' ELSE 'freelance' END;
       SELECT i.payload->'data' INTO prior_state FROM public.zang_hs_inbox_v12 i
       WHERE i.environment=p_environment AND i.user_id=u AND i.payload->>'offerId'=offer
         AND i.payload->'data'->>'subscriptionId'=sid AND i.payload->'data'->>'subscriptionItemId'=item
         AND i.payload->>'type' IN ('subscription.updated','subscription.ended')
       ORDER BY (i.payload->'data'->>'stateObservedAt')::timestamptz DESC LIMIT 1;
       next_observed:=coalesce(sub.state_observed_at,(prior_state->>'stateObservedAt')::timestamptz);
       next_cancel:=coalesce(sub.cancel_at_period_end,(prior_state->>'cancelAtPeriodEnd')::boolean,false);
       INSERT INTO public.zang_hs_subscription_v12(environment,user_id,subscription_id,subscription_item_id,offer_id,paid_start,paid_end,state_observed_at,cancel_at_period_end)
       VALUES(p_environment,u,sid,item,offer,start_at,end_at,next_observed,next_cancel)
       ON CONFLICT(environment,user_id) DO UPDATE SET paid_start=excluded.paid_start,paid_end=excluded.paid_end;
       UPDATE public.profiles SET plan=plan_name,subscription_status='active',current_period_start=start_at,current_period_end=end_at,
         cancel_at_period_end=next_cancel,updated_at=now() WHERE id=u;
       result:='applied'; why:='monthly_paid_period';
     END IF;
     INSERT INTO public.zang_hs_payments_v12(environment,payment_intent_id,invoice_id,subscription_id,subscription_item_id,session_id,user_id,offer_id,amount_minor,period_start,period_end,outcome)
     VALUES(p_environment,pi,inv,sid,item,sess,u,offer,amount,start_at,end_at,result);
   END IF;
 ELSIF typ IN ('subscription.updated','subscription.ended') THEN
   observed_at:=(d->>'stateObservedAt')::timestamptz;
   IF sub.user_id IS NULL OR sub.subscription_id IS DISTINCT FROM sid OR sub.subscription_item_id IS DISTINCT FROM item OR sub.offer_id IS DISTINCT FROM offer THEN
     result:='review'; why:='unmapped_subscription_state';
   ELSIF observed_at IS NULL OR (sub.state_observed_at IS NOT NULL AND observed_at<=sub.state_observed_at) THEN
     result:='stale'; why:='older_subscription_state';
   ELSE
     UPDATE public.zang_hs_subscription_v12 SET state_observed_at=observed_at,cancel_at_period_end=(d->>'cancelAtPeriodEnd')::boolean
     WHERE environment=p_environment AND user_id=u;
     -- No entitlement from status-only events, and do not shorten paid period.
     UPDATE public.profiles SET cancel_at_period_end=(d->>'cancelAtPeriodEnd')::boolean,updated_at=now() WHERE id=u;
     IF typ='subscription.ended' THEN result:='review'; why:='ended_no_automatic_paid_revocation'; ELSE why:='status_observed_no_grant'; END IF;
   END IF;
 ELSIF typ='refund.succeeded' THEN
   SELECT * INTO payment FROM public.zang_hs_payments_v12 WHERE environment=p_environment AND payment_intent_id=pi;
   IF FOUND AND (payment.user_id IS DISTINCT FROM u OR payment.offer_id IS DISTINCT FROM offer OR payment.session_id IS DISTINCT FROM sess OR payment.invoice_id IS DISTINCT FROM inv) THEN RAISE EXCEPTION 'refund identity conflict'; END IF;
   result:='review'; why:='refund_policy_pending';
 ELSIF typ='dispute.updated' THEN
   result:='review'; why:='dispute_manual_review';
 ELSE
   why:='failed_payment_no_grant';
 END IF;
 INSERT INTO public.zang_hs_inbox_v12(environment,event_id,user_id,payload,outcome,reason) VALUES(p_environment,e,u,p_payload,result,why);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.zang_hs_register_checkout_v12(text,text,uuid,text),public.zang_hs_accept_v12(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.zang_hs_register_checkout_v12(text,text,uuid,text),public.zang_hs_accept_v12(text,jsonb) TO service_role;
