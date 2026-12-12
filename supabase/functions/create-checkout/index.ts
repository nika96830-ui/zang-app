import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { corsHeaders } from '../_shared/cors.ts';

// DEPRECATED — do not re-enable without a dedicated task.
//
// ZANG's billing target is HS Simple Billing v1.2 via GERCON GmbH (App-ID: zang), not Stripe.
// See docs/BILLING.md and skills/billing-gercon.md. This function is kept in the repository
// (not deleted) only so the old Stripe Price IDs and wiring stay visible for reference, but it
// must never create a new Checkout Session again:
//   - The Team price below (`price_1UKx5p2MY8fbDWVJSdDKzdKh`) was wired for 39 AZN/month. The
//     approved Team price is 59 AZN/month (docs/BILLING.md). Calling Stripe with this old price
//     id would charge a new Team subscriber the wrong amount.
//   - Neither Stripe price id encodes the approved Team seat limit (5 people) or hour quota
//     (35h), and usage-quota.js now enforces those at the application level for the `team`
//     plan — a Stripe-created subscription would not match that contract.
// Re-enabling checkout creation requires: confirming current, correct AZN prices with the
// business owner, creating fresh Stripe Price objects (not reusing the ones below), and a
// signed-off task — it is not safe to do as a side effect of unrelated work.
//
// stripe-webhook/index.ts is left functional (see its own deprecation note) so that any
// customer who already has a live Stripe subscription keeps receiving renewal/cancellation
// updates; this function only blocks *creating new* Stripe subscriptions.

/** Historical Stripe Price IDs — reference only, see the deprecation note above. Freelance was
 * wired at 19 AZN/month (matches the approved price); Team was wired at 39 AZN/month (stale —
 * approved price is 59 AZN/month). Do not use either id to create a live session. */
const PRICE_IDS: Record<string, string> = {
  freelance: 'price_1UKx5m2MY8fbDWVJZkLjrOuw',
  team: 'price_1UKx5p2MY8fbDWVJSdDKzdKh',
};
void PRICE_IDS; // kept for reference only; intentionally unused while this function is deprecated

serve(async (req) => {
  const headers = corsHeaders(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers });

  // Block every other request before touching Stripe or reading a plan from the client.
  // 410 Gone: this endpoint existed and is intentionally retired, not merely not-found.
  return new Response(
    JSON.stringify({
      error: 'DEPRECATED_BILLING_PROVIDER',
      message:
        'Stripe checkout is deprecated. ZANG billing runs through GERCON HS Simple Billing (App-ID: zang). See docs/BILLING.md.',
    }),
    { status: 410, headers: { ...headers, 'Content-Type': 'application/json' } },
  );
});
