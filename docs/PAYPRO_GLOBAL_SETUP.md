# PayPro Global setup for ZANG

This integration uses PayPro Global Hosted Checkout and IPN (webhook). Do not enable live sales until all account-specific values are configured and a test order has passed.

## PayPro Global account configuration

1. Create two recurring products in the PayPro Global vendor account: ZANG Freelance and ZANG Team.
2. Enable Dynamic Settings for both products so the checkout can receive `products[1][ID]` and the `x-user-id` custom field.
3. Configure the IPN URL for both products as:
   `https://<SUPABASE_PROJECT_REF>.supabase.co/functions/v1/billing-webhook`
4. Configure the account's Validation Key and set it as a Supabase Edge Function secret.
5. Ensure the IPN payload includes `ORDER_CUSTOM_FIELDS` containing `x-user-id=<Supabase auth user UUID>`.

## Supabase Edge Function secrets

Set these secrets in the target Supabase project (do not commit values):

- `PAYPRO_VALIDATION_KEY`: PayPro Global Integration tab validation key.
- `PAYPRO_VENDOR_ACCOUNT_ID`: numeric vendor account ID from Account settings → Business info.
- `PAYPRO_API_SECRET_KEY`: private API secret key from Store settings → General settings → Integration tab.
- `PAYPRO_CHECKOUT_BASE_URL`: the hosted checkout base URL generated/configured for the vendor account.
- `PAYPRO_PRODUCT_ID_FREELANCE`: numeric PayPro product ID for Freelance.
- `PAYPRO_PRODUCT_ID_TEAM`: numeric PayPro product ID for Team.

The functions also require the normal Supabase runtime secrets:
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

## Security and event behavior

- Checkout requires a valid Supabase user JWT. The plan is allow-listed server-side; the client cannot supply a price.
- The webhook has JWT verification disabled because PayPro calls it directly. It verifies PayPro's documented SHA-256 signature over the exact concatenated fields before any database call.
- Production webhook processing accepts only `TEST_MODE=0`.
- Product IDs map to the only paid plans accepted by the webhook.
- The Supabase `apply_subscription_event` RPC runs with service role and deduplicates by provider/event ID.
- Refund, chargeback, failed payment, suspension, termination, and finished subscription events do not grant active paid access.

## Required pre-live validation

1. Configure the real product IDs, hosted checkout URL, and validation key in Supabase.
2. Run PayPro's IPN simulator and verify invalid signatures are rejected.
3. Place a test order and verify that it is ignored by the production endpoint (TEST_MODE must not grant access).
4. Verify a real-mode low-value order in an approved controlled test, plus renewal, failed charge, refund, chargeback, and cancellation events.
5. Verify a duplicate/resend IPN is idempotent.
6. Confirm PayPro's actual IPN field encoding and the `ORDER_CUSTOM_FIELDS` format in the vendor account before enabling sales.

Do not deploy this branch to production or enable live checkout until the test plan passes and the migration/RPC exists in the target database.
