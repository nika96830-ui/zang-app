import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

// The old handler wrote paid plans directly from Checkout metadata.
// Keep the endpoint inactive until signed state reconciliation is implemented.
serve(() => Response.json({ error: 'STRIPE_WEBHOOK_NOT_ENABLED' }, { status: 503 }));
