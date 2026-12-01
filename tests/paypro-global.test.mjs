import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parsePayProIpn, verifyPayProSignature } from '../supabase/functions/_shared/paypro-global.js';
import { isValidPayProId } from '../supabase/functions/_shared/paypro-ids.js';

const userId = '00000000-0000-4000-8000-000000000001';
const fields = {
  ORDER_ID: '12345', ORDER_STATUS: 'Processed', ORDER_TOTAL_AMOUNT: '19.00',
  CUSTOMER_EMAIL: 'buyer@example.com', TEST_MODE: '0', IPN_TYPE_NAME: 'OrderCharged',
  IPN_TYPE_ID: '1', SUBSCRIPTION_NEXT_CHARGE_DATE: '2027-01-22T00:00:00Z',
};
const order = {
  orderId: 12345, orderStatusId: 5, isTestMode: false, mainProductId: 1001,
  customer: { email: 'buyer@example.com' },
  customFields: [{ customFieldKey: 'x-user-id', customFieldValue: userId }],
  orderItems: [{ productId: 1001 }],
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

test('maps verified paid order to subscription RPC contract', () => {
  const args = parsePayProIpn(fields, { freelance: '1001', team: '1002' }, order);
  assert.equal(args.p_provider, 'paypro_global');
  assert.equal(args.p_plan, 'freelance');
  assert.equal(args.p_user_id, userId);
  assert.equal(args.p_status, 'active');
});

test('rejects unverified orders and ignores unsigned product/user fields', () => {
  assert.throws(() => parsePayProIpn(fields, { freelance: '1001', team: '1002' }), /ORDER_NOT_VERIFIED/);
  assert.throws(() => parsePayProIpn(fields, { freelance: '9999' }, order), /UNMAPPED/);
  assert.throws(() => parsePayProIpn(fields, { freelance: '1001' }, {
    ...order, customFields: [{ customFieldKey: 'x-user-id', customFieldValue: 'attacker' }],
  }), /INVALID_USER_ID/);
});

test('rejects test orders and non-processed paid order states', () => {
  assert.throws(() => parsePayProIpn(fields, { freelance: '1001' }, { ...order, isTestMode: true }), /TEST_ORDER/);
  assert.throws(() => parsePayProIpn(fields, { freelance: '1001' }, { ...order, orderStatusId: 1 }), /ORDER_NOT_PROCESSED/);
});

test('maps refunds and subscription cancellation to non-active states', () => {
  assert.equal(parsePayProIpn({ ...fields, IPN_TYPE_NAME: 'OrderRefunded' }, { freelance: '1001' }, order).p_status, 'canceled');
  assert.equal(parsePayProIpn({ ...fields, IPN_TYPE_NAME: 'SubscriptionFinished' }, { freelance: '1001' }, order).p_status, 'expired');
});

test('accepts real positive decimal order/product identifiers and rejects malformed ones', () => {
  for (const id of ['1', '12345', '1000001', '9007199254740991']) assert.equal(isValidPayProId(id), true, id);
  for (const id of ['', '0', '-1', '12abc', '1.5', ' 12', '12 ', '9007199254740992', null, 12345]) {
    assert.equal(isValidPayProId(id), false, String(id));
  }
});

test('PayPro IPN retries keep a stable event ID while new renewal orders are distinct', () => {
  const productIds = { freelance: '1001', team: '1002' };
  const first = parsePayProIpn(fields, productIds, order);
  const retried = parsePayProIpn({ ...fields }, productIds, { ...order });
  assert.equal(first.p_event_id, retried.p_event_id);
  const renewal = parsePayProIpn(
    { ...fields, ORDER_ID: '12346', IPN_TYPE_ID: '6', IPN_TYPE_NAME: 'SubscriptionChargeSucceed' },
    productIds,
    { ...order, orderId: 12346 },
  );
  assert.notEqual(first.p_event_id, renewal.p_event_id);
  assert.equal(renewal.p_status, 'active');
});
