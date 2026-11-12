import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { paymentDb } from './helpers/payment-db.mjs';
import { lemonConfig, lemonList, lemonRequest, lemonSnapshot, verifyLemonSignature } from '../supabase/functions/_shared/lemon.js';
import { getUsagePeriod } from '../supabase/functions/_shared/usage-quota.js';

// Runs the actual webhook handler and SQL transaction, with a local provider double.
// This is NOT a Lemon Squeezy Sandbox purchase or a hosted Supabase runtime test.
test('signed local webhook flow activates, retains on cancellation, expires, and rejects forgery', async () => {
  const db = await paymentDb();
  try {
    const user = '00000000-0000-4000-8000-000000000011';
    const intent = '00000000-0000-4000-8000-000000000012';
    await db.exec(`RESET ROLE; INSERT INTO auth.users VALUES('${user}');
      INSERT INTO public.profiles(id) VALUES('${user}');
      INSERT INTO public.lemon_checkout_intents(id,user_id,expires_at) VALUES('${intent}','${user}',now()+interval '30 minutes');
      SET ROLE service_role;`);
    const created = new Date().toISOString();
    const renewal = new Date(Date.now()+30*86400000).toISOString();
    let subscription = { id:'3', type:'subscriptions', attributes: {
      store_id:1, variant_id:2, customer_id:4, test_mode:true, status:'active',
      first_subscription_item:{quantity:1}, created_at:created, updated_at:created,
      renews_at:renewal, ends_at:null,
    } };
    const invoices = [{id:'5',attributes:{store_id:1,subscription_id:3,customer_id:4,
      test_mode:true,status:'paid',refunded:false,refunded_amount:0,created_at:created,updated_at:created}}];
    const providerFetch = async (url) => {
      const parsed = new URL(url);
      assert.equal(parsed.origin,'https://api.lemonsqueezy.com');
      if (parsed.pathname==='/v1/subscriptions/3') return Response.json({data:subscription});
      if (parsed.pathname==='/v1/subscription-invoices') return Response.json({data:invoices,meta:{page:{currentPage:1,lastPage:1}}});
      throw new Error('Unexpected external request');
    };
    const client = {
      from(table) {
        return { select() { return { eq(column,value) {
          assert.ok(['profiles','lemon_checkout_intents'].includes(table));
          assert.ok(['id','lemon_subscription_id'].includes(column));
          const read = async () => {
            const result = await db.query(`SELECT * FROM public.${table} WHERE ${column}=$1`,[value]);
            return {data:result.rows[0]||null,error:null};
          };
          return {maybeSingle:read,single:read};
        } }; } };
      },
      async rpc(name,params) {
        assert.equal(name,'apply_lemon_subscription');
        try {
          await db.query('SELECT public.apply_lemon_subscription($1,$2,$3,$4,$5)',
            [params.p_user_id,params.p_event_id,params.p_event_type,params.p_intent_id,JSON.stringify(params.p_state)]);
          return {error:null};
        } catch { return {error:{message:'Database rejected event'}}; }
      },
    };
    const env = {LEMONSQUEEZY_API_KEY:'fake-test-key',LEMONSQUEEZY_STORE_ID:'1',LEMONSQUEEZY_VARIANT_FREELANCE:'2',
      LEMONSQUEEZY_TEST_MODE:'true',LEMONSQUEEZY_WEBHOOK_SECRET:'local-signing-fixture',
      SUPABASE_URL:'http://localhost.invalid',SUPABASE_SERVICE_ROLE_KEY:'local-fixture'};
    let handler;
    const source=readFileSync(new URL('../supabase/functions/lemon-webhook/index.ts',import.meta.url),'utf8');
    const noImports=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},
      transformers:{before:[()=>(node)=>ts.factory.updateSourceFile(node,node.statements.filter(s=>!ts.isImportDeclaration(s)))]}}).outputText;
    const context=vm.createContext({ exports:{},
      serve:(callback)=>{handler=callback;},createClient:()=>client,
      serverClient:()=>client,
      loadLemonRuntime:async()=>({config:lemonConfig((name)=>env[name]),webhookSecret:env.LEMONSQUEEZY_WEBHOOK_SECRET}),
      Deno:{env:{get:(name)=>env[name]}},crypto,TextEncoder,TextDecoder,Uint8Array,Response,Date,URL,
      jsonResponse:(body,status=200)=>Response.json(body,{status}),lemonConfig,lemonSnapshot,verifyLemonSignature,
      lemonRequest:(config,path,options)=>lemonRequest(config,path,options,providerFetch),
      lemonList:(config,path)=>lemonList(config,path,providerFetch),console:{error:()=>{}},
    });
    vm.runInContext(noImports.replace(/^export \{\};?$/gm, ''),context);
    const send=async(name,{tamper=false,mode=true}={})=>{
      const body=JSON.stringify({meta:{event_name:name,test_mode:mode,custom_data:{checkout_intent:intent,user_id:user}},data:subscription});
      const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.LEMONSQUEEZY_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
      const signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(body))).toString('hex');
      return handler(new Request('http://localhost/webhook',{method:'POST',headers:{'X-Signature':signature},body:tamper?body+' ':body}));
    };
    assert.equal((await send('subscription_created',{tamper:true})).status,400);
    assert.equal((await db.query('SELECT plan FROM profiles WHERE id=$1',[user])).rows[0].plan,'free');
    assert.equal((await send('subscription_created')).status,200);
    const profile=async()=> (await db.query('SELECT * FROM profiles WHERE id=$1',[user])).rows[0];
    assert.equal(getUsagePeriod(await profile()).monthlySecondsLimit,36000);
    assert.equal((await profile()).monthly_audio_limit_seconds,36000);
    assert.equal((await send('subscription_created')).status,200);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM lemon_webhook_events')).rows[0].n,1);
    const meeting='00000000-0000-4000-8000-000000000013';
    const second='00000000-0000-4000-8000-000000000014';
    await db.query('INSERT INTO meetings(id,user_id) VALUES($1,$3),($2,$3)',[meeting,second,user]);
    const reserve=async(id,seconds)=> (await db.query('SELECT * FROM reserve_meeting_ai_usage($1,$2,$3,$4,$5,$6)',
      [user,id,created.slice(0,10),2147483647,seconds,36000])).rows[0];
    assert.equal((await reserve(meeting,36000)).allowed,true);
    assert.equal((await reserve(second,1)).reason,'monthly_audio_limit_reached');
    subscription.attributes={...subscription.attributes,status:'cancelled',ends_at:renewal,updated_at:new Date(Date.now()+1000).toISOString()};
    assert.equal((await send('subscription_cancelled')).status,200);
    assert.equal((await profile()).cancel_at_period_end,true);
    assert.equal(getUsagePeriod(await profile()).plan,'freelance');
    subscription.attributes={...subscription.attributes,status:'expired',ends_at:new Date().toISOString(),updated_at:new Date(Date.now()+2000).toISOString()};
    assert.equal((await send('subscription_expired')).status,200);
    assert.equal(getUsagePeriod(await profile()).monthlyMeetingLimit,5);
    assert.equal((await profile()).monthly_audio_limit_seconds,0);
    assert.equal((await send('subscription_updated',{mode:false})).status,400);
  } finally { await db.close(); }
});

test('upgrading the production-shaped schema preserves the current Free month allowance', async () => {
  const db=await paymentDb();
  try {
    const user='00000000-0000-4000-8000-000000000021';
    const meeting='00000000-0000-4000-8000-000000000022';
    const period=new Date().toISOString().slice(0,7)+'-01';
    await db.exec(`RESET ROLE; CREATE TABLE public.usage(user_id uuid,meeting_id uuid,period_start date);
      INSERT INTO auth.users VALUES('${user}'); INSERT INTO public.profiles(id) VALUES('${user}');
      INSERT INTO public.usage SELECT '${user}'::uuid,gen_random_uuid(),'${period}'::date FROM generate_series(1,5);
      SET ROLE service_role;`);
    await db.query('INSERT INTO public.meetings(id,user_id) VALUES($1,$2)',[meeting,user]);
    const result=await db.query('SELECT * FROM public.reserve_meeting_ai_usage($1,$2,$3,5,60,NULL)',[user,meeting,period]);
    assert.equal(result.rows[0].allowed,false);
    assert.equal(result.rows[0].used_count,5);
    assert.equal(result.rows[0].reason,'monthly_limit_reached');
  } finally {await db.close();}
});
