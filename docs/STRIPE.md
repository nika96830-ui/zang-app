# ZANG billing and test-mode setup

ZANG uses Supabase Auth for account identity and Supabase Edge Functions for
server-side Stripe operations. Stripe credentials and price IDs must never be
added to the browser bundle or committed to Git.

## Documented launch pricing

Free includes five AI-processed meetings per UTC calendar month. Freelance is
19 AZN/month and includes up to ten hours of AI-processed audio per user for
each Stripe monthly billing period. The server parses uploaded audio duration
and reserves quota before calling OpenAI. Team checkout and purchase controls
are hidden until invitations, membership, and paid-seat assignment are built
and tested.

Quota is reserved before the first OpenAI request. A submitted recording counts
even if a provider call later fails, so retries cannot bypass the cost limit.

## Development mode

Use Stripe **test-mode** resources only. Configure these as Supabase Edge
Function secrets in the development Supabase project:

- `STRIPE_TEST_SECRET_KEY` — test secret key; must start with `sk_test_`
- `STRIPE_TEST_WEBHOOK_SECRET` — test webhook signing secret
- `STRIPE_TEST_PRICE_FREELANCE` — test-mode monthly Freelance Price ID
- `REVENUE_OWNER_USER_ID` — Supabase Auth user UUID allowed to view revenue
- `APP_BASE_URL` — exact app origin used for Checkout return URLs
- `APP_ALLOWED_ORIGINS` — comma-separated app origins allowed to call functions

Do not configure live keys or live Price IDs for this development branch.

Create or select a test-mode monthly Freelance Price for 19 AZN and configure
its `price_...` ID as `STRIPE_TEST_PRICE_FREELANCE`. The checkout endpoint only
accepts Freelance and always creates a single-user subscription.

## Webhook setup

Configure a **test-mode** webhook endpoint at:

`https://<SUPABASE_PROJECT_REF>.supabase.co/functions/v1/stripe-webhook`

Subscribe to:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_succeeded`
- `invoice.payment_failed`

The endpoint has Supabase JWT verification disabled only so Stripe can reach it;
the handler verifies the raw request body against `stripe-signature` before
processing any event. Event IDs are recorded for idempotent retries.

## Deploying functions to a development Supabase project

Apply the SQL migration in a development Supabase project and configure the
development-only function secrets above. Test checkout, signed webhook
processing, subscription access, quota boundaries, and owner access before any
production rollout.

```sh
npx supabase functions deploy create-checkout
npx supabase functions deploy stripe-webhook
npx supabase functions deploy owner-revenue
```

Do not run these commands against production, configure live Stripe keys, or
activate live payments without the owner's explicit approval after reviewing
the tested result.
