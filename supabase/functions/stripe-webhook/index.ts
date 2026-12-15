import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
// ZANG: no direct Stripe operations. Do not deploy the webhook retirement until legacy obligations are reconciled.
serve(() => new Response(JSON.stringify({ error: 'Legacy webhook paused; reconciliation required' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }));
