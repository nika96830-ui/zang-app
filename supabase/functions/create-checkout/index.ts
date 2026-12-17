import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { centralBillingClient, checkoutHandler } from '../_shared/central-billing.js';

// Intentionally locked until the authenticated wire contract, quota ledger,
// signed event delivery and legal/operational release gates have passed.
// An environment flag alone cannot enable real checkout in this candidate.
const RELEASE_ACCEPTED = false;

serve(checkoutHandler({
  enabled: RELEASE_ACCEPTED && Deno.env.get('SUPABASE_URL') === 'https://pdtsjtzmuxggbxvypcis.supabase.co' && Deno.env.get('HS_BILLING_CHECKOUT_ENABLED') === 'true',
  authenticate: async (authorization: string) => {
    const url = Deno.env.get('SUPABASE_URL');
    const anon = Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || !anon) return null;
    const supabase = createClient(url, anon, { global: { headers: { Authorization: authorization } } });
    const { data, error } = await supabase.auth.getUser();
    return error ? null : data.user?.id ?? null;
  },
  recordCheckout: async ({sessionId, customerId, offerId}: {sessionId:string, customerId:string, offerId:string}) => {
    const url = Deno.env.get('SUPABASE_URL');
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    // Central currently has a LIVE base URL. Never call it from zang-test.
    if (url !== 'https://pdtsjtzmuxggbxvypcis.supabase.co' || !service || !/^cs_live_[A-Za-z0-9_]+$/.test(sessionId)) return false;
    const supabase = createClient(url, service, {auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await supabase.rpc('zang_hs_register_checkout_v12',{
      p_environment:'live',p_session_id:sessionId,p_user_id:customerId,p_offer_id:offerId,
    });
    return !error && data===true;
  },
  getClient: () => centralBillingClient({ appKey: Deno.env.get('HS_BILLING_APP_KEY') }),
}));
