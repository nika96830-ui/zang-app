import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parsePayProIpn, verifyPayProSignature } from '../supabase/functions/_shared/paypro-global.js';

const userId = '00000000-0000-4000-8000-000000000001';
const fields = {
  ORDER_ID: '12345', ORDER_STATUS: 'Processed', ORDER_TOTAL_AMOUNT: '19.00',
  CUSTOMER_EMAIL: 'buyer@example.com', TEST_MODE: '0', IPN_TYPE_NAME: 'OrderCharged',
  IPN_TYPE_ID: '1', PRODUCT_ID: '1001', ORDER_CUSTOM_FIELDS: 'x-user-id=' + userId,
  SUBSCRIPTION_NEXT_CHARGE_DATE: '2027-01-22T00:00:00Z',
};
function signature(input, key) {
  const raw = input.ORDER_ID + input.ORDER_STATUS + input.ORDER_TOTAL_AMOUNT +
    input.CUSTOMER_EMAIL + key + input.TEST_MODE + input.IPN_TYPE_NAME;
  return createHash('sha256').update(raw).digest('hex');
}

test('PayPro Global signature matches documented SHA-256 concatenation', async () => {
  const key = 'validation-secret';
  const signed = { ...fields, SIGNATURE: signature(fields, key) };
  assert.equal(await verifyPayProSignature(signed, key), true);
  assert.equal(await verifyPayProSignature({ ...signed, ORDER_TOTAL_AMOUNT: '1900' }, key), false);
  assert.equal(await verifyPayProSignature(signed, ''), false);
});

test('maps a known paid product to the subscription RPC contract', () => {
  const args = parsePayProIpn(fields, { freelance: '1001', team: '1002' });
  assert.equal(args.p_provider, 'paypro_global');
  assert.equal(args.p_plan, 'freelance');
  assert.equal(args.p_user_id, userId);
  assert.equal(args.p_status, 'active');
});

test('rejects unknown products, missing user binding and malformed user ids', () => {
  assert.throws(() => parsePayProIpn(fields, { freelance: '2001' }), /UNMAPPED/);
  assert.throws(() => parsePayProIpn({ ...fields, ORDER_CUSTOM_FIELDS: '' }, { freelance: '1001' }), /UNMAPPED/);
  assert.throws(() => parsePayProIpn({ ...fields, ORDER_CUSTOM_FIELDS: 'x-user-id=not-a-uuid' }, { freelance: '1001' }), /INVALID_USER_ID/);
});

test('maps refunds and subscription cancellation to non-active states', () => {
  assert.equal(parsePayProIpn({ ...fields, IPN_TYPE_NAME: 'OrderRefunded' }, { freelance: '1001' }).p_status, 'canceled');
  assert.equal(parsePayProIpn({ ...fields, IPN_TYPE_NAME: 'SubscriptionFinished' }, { freelance: '1001' }).p_status, 'expired');
});
