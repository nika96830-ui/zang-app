import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {hsWebhookHandler} from '../supabase/functions/_shared/hs-webhook.js';
// Synthetic keys only; no actual Central secrets or provider calls.
const secret='fixture-HMAC-test-only-0000000000000000';
const millis=Date.parse('2026-12-18T00:00:00Z');
const u='11111111-1111-4111-8111-111111111111';
const key=(t,l)=>'hs_evt_'+createHash('sha256').update('zang:'+t+':'+l).digest('hex');
function payload(type='payment.succeeded',patch={},top={}) {
 const data={checkoutSessionId:'cs_test_mock',stripeEventId:'evt_mock',paymentIntentId:'pi_mock',invoiceId:null,subscriptionId:null,subscriptionItemId:null,refundId:null,currency:'eur',amountMinor:500,paymentStatus:'paid',billingPeriodStart:null,billingPeriodEnd:null,...patch};
 const logicalId=type==='payment.succeeded'?data.paymentIntentId:type==='subscription.period.paid'?data.invoiceId:type==='refund.succeeded'?data.refundId:data.stripeEventId;
 return {schemaVersion:'1.2',eventId:key(type,logicalId),type,occurredAt:new Date(millis).toISOString(),appId:'zang',environment:'test',externalCustomerId:u,offerId:'zang-addon-5h',data,...top};
}
function request(p,{raw=JSON.stringify(p),timestamp=String(millis/1000),sig,headerId=p.eventId,method='POST'}={}){
 const signature=sig??'v1='+createHmac('sha256',secret).update(timestamp+'.').update(raw).digest('hex');
 return new Request('https://example.invalid/hs-billing-webhook',{method,headers:{'content-type':'application/json','x-hs-webhook-id':headerId,'x-hs-webhook-timestamp':timestamp,'x-hs-webhook-signature':signature},...(method==='POST'?{body:raw}:{})});
}
function setup(overrides={}) {
 const received=[];
 const handler=hsWebhookHandler({environment:'test',now:()=>millis,getSecret:()=>secret,receive:async(p,e)=>{received.push({p,e});return 'applied';},...overrides});
 return {received,handler};
}
test('GERCON signature format verifies exact raw bytes and calls transaction only after validation',async()=>{
 const {handler,received}=setup(); const p=payload();
 assert.equal((await handler(request(p,{raw:JSON.stringify(p,null,2)}))).status,200);
 assert.deepEqual(received,[{p,e:'test'}]);
});
test('invalid signature, timestamp and header never touch database',async()=>{
 const {handler,received}=setup(),p=payload();
 for(const req of [request(p,{sig:'v1='+'0'.repeat(64)}),request(p,{timestamp:String(millis/1000-301)}),request(p,{timestamp:String(millis/1000+301)}),request(p,{headerId:'bad'})]) assert.equal((await handler(req)).status,401);
 assert.equal(received.length,0);
});
test('signature is invalid after raw-body tampering',async()=>{
 const {handler,received}=setup(),p=payload(),timestamp=String(millis/1000);
 const s='v1='+createHmac('sha256',secret).update(timestamp+'.').update(JSON.stringify(p)).digest('hex');
 assert.equal((await handler(request(p,{raw:JSON.stringify(p)+' ',sig:s}))).status,401);
 assert.equal(received.length,0);
});
test('cross-app/environment, invalid customer/amount/offer, payment ID and event hash rejected',async()=>{
 const {handler,received}=setup();
 for(const p of [payload(undefined,{}, {appId:'other'}),payload(undefined,{}, {environment:'live'}),payload(undefined,{}, {externalCustomerId:'not-a-uuid'}),payload(undefined,{amountMinor:1}),payload(undefined,{}, {offerId:'starter'}),payload(undefined,{checkoutSessionId:'cs_live_mock'}),payload(undefined,{paymentIntentId:null}),payload(undefined,{}, {eventId:'hs_evt_'+'0'.repeat(64)})]) assert.equal((await handler(request(p))).status,400);
 assert.equal(received.length,0);
});
test('invoice, refund, cancellation, dispute and failure use stable logical IDs and validate types',async()=>{
 const {handler,received}=setup();
 const sub={invoiceId:'in_1',subscriptionId:'sub_1',subscriptionItemId:'si_1',amountMinor:1000,billingPeriodStart:'2026-12-01T00:00:00.000Z',billingPeriodEnd:'2027-01-01T00:00:00.000Z'};
 const monthly={offerId:'zang-freelance-monthly'};
 for(const p of [
 payload('subscription.period.paid',sub,monthly),
 payload('refund.succeeded',{refundId:'re_1',amountMinor:100,refundStatus:'succeeded',cumulativeRefundedMinor:100}),
 payload('subscription.updated',{...sub,stateObservedAt:new Date(millis).toISOString(),subscriptionStatus:'active',cancelAtPeriodEnd:true},monthly),
 payload('subscription.ended',{...sub,stateObservedAt:new Date(millis).toISOString(),subscriptionStatus:'canceled',cancelAtPeriodEnd:false},monthly),
 payload('dispute.updated',{disputeId:'dp_1',disputeStatus:'needs_response',stateObservedAt:new Date(millis).toISOString(),manualReview:true}),
 payload('payment.failed',{paymentStatus:'failed'})
 ]) assert.equal((await handler(request(p))).status,200);
 assert.equal(received.length,6);
 for(const p of [payload('subscription.period.paid',{...sub,amountMinor:999},monthly),payload('refund.succeeded',{refundId:'re_1',refundStatus:'pending',cumulativeRefundedMinor:500}),payload('subscription.updated',{...sub,stateObservedAt:new Date(millis).toISOString(),subscriptionStatus:'canceled',cancelAtPeriodEnd:true},monthly)])assert.equal((await handler(request(p))).status,400);
});
test('success only after committed outcome; retry on missing mapping/RPC failure; replay is 2xx',async()=>{
 const p=payload();
 for(const outcome of ['duplicate','review','stale','observed','applied']){
 const {handler}=setup({receive:async()=>outcome});
 assert.deepEqual(await (await handler(request(p))).json(),{received:true,outcome});
 }
 for(const receive of [async()=>null,async()=>{throw new Error('sensitive details');}]){
 const {handler}=setup({receive});
 const r=await handler(request(p));assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'DELIVERY_RETRY'});
 }
});
test('no secret, method or oversized body cannot reach database',async()=>{
 const {handler,received}=setup();const p=payload();
 assert.equal((await handler(request(p,{method:'GET'}))).status,405);
 assert.equal((await handler(request(p,{raw:JSON.stringify(p)+' '.repeat(33000)}))).status,413);
 const unset=setup({getSecret:()=>undefined});
 assert.equal((await unset.handler(request(p))).status,503);
 assert.equal(received.length+unset.received.length,0);
});
