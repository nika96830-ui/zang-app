import { hsWebhookHandler } from '../_shared/hs-webhook.js';

// TEST only until separate commercial/legal/operational owner acceptance.
const LIVE_RELEASE_ACCEPTED = false;
const url = Deno.env.get('SUPABASE_URL');
const environment = url === 'https://ipozahulbphrgvzoikss.supabase.co' ? 'test'
  : LIVE_RELEASE_ACCEPTED && url === 'https://pdtsjtzmuxggbxvypcis.supabase.co' ? 'live' : 'disabled';
Deno.serve(hsWebhookHandler({
  environment,
  getSecret: () => Deno.env.get('HS_BILLING_WEBHOOK_SECRET'),
  receive: async (payload: unknown, mode: string) => {
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceKey || !url) throw new Error('NOT_CONFIGURED');
    const resp = await fetch(url+'/rest/v1/rpc/zang_hs_accept_v12', {
      method:'POST', headers: {apikey:serviceKey, Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'},
      body:JSON.stringify({p_environment:mode,p_payload:payload}),
      redirect:'error', signal:AbortSignal.timeout(6000),
    });
    if (!resp.ok) throw new Error('RETRY');
    return await resp.json();
  },
}));
