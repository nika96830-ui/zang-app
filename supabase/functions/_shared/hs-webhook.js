// ZANG receiver for GERCON's 2026-12-17 signed wire contract, schemaVersion 1.2.
// Never accept browser credentials, parsed-body signatures, or cross-environment events.
import { OFFERS } from './central-billing.js';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {fatal:true});
const eventPattern = /^hs_evt_[a-f0-9]{64}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxBytes = 32768;
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isId = (x,prefix) => typeof x === 'string' && x.length <= 200 && x.startsWith(prefix)
  && x.length > prefix.length && /^[A-Za-z0-9_]+$/.test(x);
const isTime = x => typeof x === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(x)
  && Number.isFinite(Date.parse(x));
const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2,'0')).join('');
const period = d => isTime(d.billingPeriodStart) && isTime(d.billingPeriodEnd) &&
  Date.parse(d.billingPeriodEnd)>Date.parse(d.billingPeriodStart);
async function validate(p, environment, headerId) {
  if (!isObject(p) || p.schemaVersion !== '1.2' || p.appId !== 'zang' ||
      p.environment !== environment || p.eventId !== headerId || !eventPattern.test(p.eventId) ||
      !uuidPattern.test(p.externalCustomerId ?? '') || !Object.hasOwn(OFFERS,p.offerId) ||
      !isTime(p.occurredAt) || !isObject(p.data)) return false;
  const d = p.data, offer = OFFERS[p.offerId];
  if (d.currency !== 'eur' || !isId(d.checkoutSessionId,'cs_'+environment+'_') ||
      !isId(d.stripeEventId,'evt_')) return false;
  for (const [key,prefix] of Object.entries({paymentIntentId:'pi_',invoiceId:'in_',subscriptionId:'sub_',subscriptionItemId:'si_',refundId:'re_',disputeId:'dp_'})) {
    if (d[key] != null && !isId(d[key],prefix)) return false;
  }
  let logicalId;
  switch (p.type) {
    case 'payment.succeeded':
      if (offer.kind !== 'one_time' || d.amountMinor !== offer.amountMinor || d.paymentStatus !== 'paid' ||
          !d.paymentIntentId || d.invoiceId != null || d.subscriptionId != null || d.refundId != null) return false;
      logicalId=d.paymentIntentId; break;
    case 'subscription.period.paid':
      if (offer.kind === 'one_time' || d.amountMinor !== offer.amountMinor || d.paymentStatus !== 'paid' ||
          !d.invoiceId || !d.paymentIntentId || !d.subscriptionId || !d.subscriptionItemId ||
          !period(d) || d.refundId != null) return false;
      logicalId=d.invoiceId; break;
    case 'payment.failed':
      if (d.paymentStatus !== 'failed' || !Number.isSafeInteger(d.amountMinor) || d.amountMinor<0) return false;
      logicalId=d.stripeEventId; break;
    case 'subscription.updated':
    case 'subscription.ended':
      if (offer.kind === 'one_time' || !d.subscriptionId || !d.subscriptionItemId || !isTime(d.stateObservedAt) ||
          typeof d.cancelAtPeriodEnd !== 'boolean' ||
          !['active','trialing','past_due','unpaid','canceled','incomplete','incomplete_expired','paused'].includes(d.subscriptionStatus) ||
          (p.type==='subscription.ended')!==['canceled','incomplete_expired'].includes(d.subscriptionStatus) ||
          (d.effectiveAt != null && !isTime(d.effectiveAt))) return false;
      logicalId=d.stripeEventId; break;
    case 'refund.succeeded':
      if (!d.refundId || !d.paymentIntentId || d.refundStatus !== 'succeeded' ||
          !Number.isSafeInteger(d.amountMinor) || d.amountMinor<=0 ||
          !Number.isSafeInteger(d.cumulativeRefundedMinor) || d.cumulativeRefundedMinor<d.amountMinor ||
          d.cumulativeRefundedMinor>offer.amountMinor ||
          (offer.kind === 'one_time' ? d.invoiceId != null || d.subscriptionId != null : !d.invoiceId || !d.subscriptionId || !d.subscriptionItemId)) return false;
      logicalId=d.refundId; break;
    case 'dispute.updated':
      if (!d.disputeId || !d.paymentIntentId || d.manualReview!==true || !isTime(d.stateObservedAt) ||
          typeof d.disputeStatus !== 'string' || d.disputeStatus.length>70 ||
          !Number.isSafeInteger(d.amountMinor) || d.amountMinor<=0) return false;
      logicalId=d.stripeEventId; break;
    default: return false;
  }
  const expected='hs_evt_'+hex(await crypto.subtle.digest('SHA-256',encoder.encode('zang:'+p.type+':'+logicalId)));
  return p.eventId===expected;
}
async function readBounded(req) {
  const len=req.headers.get('content-length');
  if (len!==null && (!/^\d+$/.test(len) || Number(len)>maxBytes)) throw new Error('size');
  if (!req.body) throw new Error('body');
  const reader=req.body.getReader(), chunks=[]; let size=0;
  try {
    while(true){
      const {done,value}=await reader.read(); if(done) break;
      size+=value.byteLength;
      if(size>maxBytes){await reader.cancel();throw new Error('size');}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return bytes;
}
export function hsWebhookHandler({environment, getSecret, receive, now=()=>Date.now()}) {
  const json=(body,status)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  return async req=>{
    if(req.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
    if(!['test','live'].includes(environment))return json({error:'WEBHOOK_DISABLED'},503);
    const id=req.headers.get('x-hs-webhook-id')??'';
    const timestamp=req.headers.get('x-hs-webhook-timestamp')??'';
    const signature=req.headers.get('x-hs-webhook-signature')??'';
    if(!eventPattern.test(id)||!/^\d{10}$/.test(timestamp)||!/^v1=[a-f0-9]{64}$/.test(signature)||
       Math.abs(Math.floor(now()/1000)-Number(timestamp))>300)return json({error:'INVALID_SIGNATURE'},401);
    if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers.get('content-type')??''))return json({error:'INVALID_CONTENT_TYPE'},415);
    const secret=await getSecret();
    if(typeof secret!=='string'||secret.length<32)return json({error:'WEBHOOK_NOT_CONFIGURED'},503);
    let bytes;try{bytes=await readBounded(req);}catch{return json({error:'INVALID_BODY_SIZE'},413);}
    try{
      const prefix=encoder.encode(timestamp+'.'), signed=new Uint8Array(prefix.length+bytes.length);
      signed.set(prefix);signed.set(bytes,prefix.length);
      const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
      const sig=Uint8Array.from(signature.slice(3).match(/../g),h=>parseInt(h,16));
      if(!await crypto.subtle.verify('HMAC',key,sig,signed))return json({error:'INVALID_SIGNATURE'},401);
      let payload;try{payload=JSON.parse(decoder.decode(bytes));}catch{return json({error:'INVALID_PAYLOAD'},400);}
      if(!await validate(payload,environment,id))return json({error:'INVALID_EVENT'},400);
      // receive must resolve only after a single committed DB transaction; never acknowledge on error.
      const outcome=await receive(payload,environment);
      if(!['applied','duplicate','observed','review','stale'].includes(outcome))throw new Error('not committed');
      return json({received:true,outcome},200);
    }catch{return json({error:'DELIVERY_RETRY'},503);}
  };
}
