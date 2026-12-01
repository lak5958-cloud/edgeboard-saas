import test from 'node:test';import assert from 'node:assert/strict';import {subscriptionEntitlement,syncSubscription,handleStripeEvent,riskSubscriptions,stripe,verifyBillingConfig,checkout} from '../lib/billing.mjs';
const user='00000000-0000-4000-8000-000000000001',price='price_synthetic',subscription={id:'sub_synthetic',customer:'cus_synthetic',status:'active',latest_invoice:{status:'paid'},metadata:{user_id:user},items:{data:[{price:{id:price},current_period_end:Math.floor(Date.now()/1000)+86400}]}};
const env=async fn=>{const keys=['STRIPE_SECRET_KEY','STRIPE_PRICE_ID'],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));process.env.STRIPE_SECRET_KEY='rk_test_synthetic';process.env.STRIPE_PRICE_ID=price;try{await fn()}finally{for(const k of keys)if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}};
test('paid, failed and period-end cancellations map to subscription access only',async()=>{const active=subscriptionEntitlement({...subscription,cancel_at_period_end:true},price);assert(Date.parse(active.expires_at)>Date.now());assert.equal(subscriptionEntitlement({...subscription,status:'past_due'},price).expires_at,'1970-01-01T00:00:00.000Z');assert.equal(subscriptionEntitlement(subscription,'wrong_price'),null);await env(async()=>{const calls=[];await syncSubscription(subscription.id,{api:async()=>subscription,db:async(path,options)=>{calls.push({path,options});return []}});const writes=calls.filter(c=>c.options);assert.equal(writes.length,1);assert.equal(JSON.parse(writes[0].options.body).kind,'subscription');assert(calls.every(c=>!c.path.includes('kind=eq.owner')&&!c.path.includes('kind=eq.grader')));});});
test('a delayed cancellation cannot revoke a different active replacement subscription',async()=>env(async()=>{let writes=0;await syncSubscription('sub_old',{api:async()=>({...subscription,id:'sub_old',status:'canceled'}),db:async(path,options)=>{if(options){writes++;return [];}if(path.includes('user_id=eq.'))return [{subscription_id:'sub_new',expires_at:new Date(Date.now()+86400000).toISOString()}];return []}});assert.equal(writes,0);}));
test('wrong-mode webhooks fail before access writes and unpaid checkout cannot grant access',async()=>env(async()=>{const calls=[];const deps={api:async()=>{throw Error('Unexpected Stripe lookup')},db:async(path,options)=>{calls.push({path,options});return []}};await assert.rejects(()=>handleStripeEvent({id:'evt_wrong',type:'invoice.paid',livemode:true},deps),/mode/);assert.equal(calls.length,0);await handleStripeEvent({id:'evt_unpaid',type:'checkout.session.completed',livemode:false,created:1,data:{object:{id:'cs_synthetic',mode:'subscription',payment_status:'unpaid',subscription:'sub_synthetic'}}},deps);assert(calls.every(c=>c.path.includes('billing_events')));assert.equal(calls.filter(c=>c.options).length,1);}));
test('risk events follow all invoice-payment pages and do not issue refunds or cancellations',async()=>env(async()=>{const paths=[],db=[];const api=async path=>{paths.push(path);if(path.startsWith('charges/'))return {payment_intent:'pi_synthetic'};if(path.startsWith('invoice_payments?'))return path.includes('starting_after')?{data:[{id:'inpay_2',invoice:'in_2'}],has_more:false}:{data:[{id:'inpay_1',invoice:'in_1'}],has_more:true};if(path.startsWith('invoices/'))return {parent:{type:'subscription_details',subscription_details:{subscription:path.endsWith('in_1')?'sub_one':'sub_two'}}};if(path.startsWith('subscriptions/'))return {...subscription,id:path.split('/')[1]};throw Error('Unexpected mutation')};assert.deepEqual(await riskSubscriptions({charge:'ch_synthetic'},{api}),['sub_one','sub_two']);await handleStripeEvent({id:'evt_dispute',type:'charge.dispute.created',livemode:false,created:1,data:{object:{id:'dp_synthetic',charge:'ch_synthetic'}}},{api,db:async(path,options)=>{if(options)db.push({path,options});return []}});const audit=db.find(c=>c.path.includes('billing_events'));assert.equal(JSON.parse(audit.options.body).review_required,true);assert(paths.every(p=>!p.includes('/cancel')&&!p.startsWith('refunds')));}));
test('an active subscription without a paid invoice cannot unlock Pro',async()=>env(async()=>{let stored;await syncSubscription(subscription.id,{api:async()=>({...subscription,latest_invoice:{status:'open'}}),db:async(path,options)=>{if(options)stored=JSON.parse(options.body);return []}});assert.equal(stored.expires_at,'1970-01-01T00:00:00.000Z');}));
test('duplicate signed event IDs do not reopen already reviewed risk tasks',async()=>env(async()=>{let writes=0;const r=await handleStripeEvent({id:'evt_duplicate',type:'charge.refunded',livemode:false,created:1,data:{object:{id:'ch_synthetic'}}},{api:async()=>{throw Error('Duplicate must not repeat Stripe lookup')},db:async(path,options)=>{if(options)writes++;return [{id:'evt_duplicate'}]}});assert.equal(r.duplicate,true);assert.equal(writes,0);}));

test('Stripe errors identify the failing permission or price without exposing provider text',async t=>env(async()=>{
 const response=t.mock.method(globalThis,'fetch',async()=>Response.json({error:{message:'Sensitive upstream details'}},{status:403,headers:{'request-id':'req_Test123'}}));
 await assert.rejects(()=>stripe('prices/price_synthetic'),error=>error.status===503&&/Prices Read.*req_Test123/.test(error.message)&&!error.message.includes('Sensitive upstream'));
 await assert.rejects(()=>stripe('checkout/sessions',{}),/Checkout Sessions Write/);
 response.mock.mockImplementation(async()=>Response.json({error:{code:'resource_missing'}},{status:404}));
 await assert.rejects(()=>stripe('prices/price_synthetic'),/price ID and API key belong to the same Stripe account and mode/);
}));

test('configuration verification uses a read-only price lookup and validates the recurring plan',async t=>env(async()=>{
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(url,'https://api.stripe.com/v1/prices/price_synthetic');
  assert.equal(options.method,'GET');
  return Response.json({id:price,active:true,unit_amount:799,currency:'usd',livemode:false,recurring:{interval:'month',interval_count:1}});
 });
 const old={APP_URL:process.env.APP_URL,STRIPE_WEBHOOK_SECRET:process.env.STRIPE_WEBHOOK_SECRET};
 process.env.APP_URL='https://example.org';
 process.env.STRIPE_WEBHOOK_SECRET='whsec_synthetic';
 try{assert.equal((await verifyBillingConfig()).priceVerified,true);}
 finally{for(const key of Object.keys(old))if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}
}));

for(const mode of ['test','live'])test(`${mode} Checkout uses standard payments and stable, mode-specific retry keys`,async t=>env(async()=>{
 const overrides={STRIPE_SECRET_KEY:`rk_${mode}_synthetic`,STRIPE_LIVE_ENABLED:'true',APP_URL:'https://example.org',STRIPE_WEBHOOK_SECRET:'whsec_synthetic',SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic'};
 const old=Object.fromEntries(Object.keys(overrides).map(key=>[key,process.env[key]]));
 Object.assign(process.env,overrides);
 const attempts=[];
 t.mock.method(globalThis,'fetch',async(input,options)=>{
  const url=new URL(input);
  if(url.hostname==='example.supabase.co'){
   assert.equal(url.pathname,'/rest/v1/entitlements');
   return Response.json([]);
  }
  if(url.pathname==='/v1/prices/price_synthetic'){
   return Response.json({id:price,active:true,unit_amount:799,currency:'usd',livemode:mode==='live',recurring:{interval:'month',interval_count:1}});
  }
  assert.equal(url.pathname,'/v1/checkout/sessions');
  assert.equal(options.method,'POST');
  assert.equal(options.body.get('managed_payments[enabled]'),'false');
  assert.equal(options.body.get('mode'),'subscription');
  assert.equal(options.body.get('line_items[0][price]'),price);
  assert.equal(options.body.get('subscription_data[metadata][user_id]'),user);
  const key=options.headers['Idempotency-Key'];
  assert(key.startsWith(`edgeboard-checkout-standard-v2-${mode}-`));
  attempts.push(key);
  return Response.json({id:'cs_test_synthetic'});
 });
 try{
  await checkout({id:user,email:'test@example.org'});
  await checkout({id:user,email:'test@example.org'});
  assert.equal(attempts.length,2);
  assert.equal(attempts[0],attempts[1]);
 }finally{
  for(const key of Object.keys(old))if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];
 }
}));

test('Stripe rejects unsafe error parameters without exposing upstream messages',async t=>env(async()=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:{type:'invalid_request_error',param:'line_items[0][price]',message:'private provider text'}},{status:400}));
 await assert.rejects(()=>stripe('checkout/sessions',{}),e=>e.message.includes('Parameter: line_items[0][price]')&&!e.message.includes('private provider'));
}));
