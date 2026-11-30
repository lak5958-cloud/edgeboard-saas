import test from 'node:test';
import assert from 'node:assert/strict';
import {livePurchaseReady,purchaseMatches,createLivePurchase} from '../lib/live-purchase.mjs';
test('assignment checkout requires live credentials and exact account, amount and purpose',()=>{
 const env={STRIPE_ASSIGNMENT_SECRET_KEY:'sk_live_example',STRIPE_ASSIGNMENT_WEBHOOK_SECRET:'whsec_example',APP_URL:'https://example.com'};
 assert.equal(livePurchaseReady(env),true);
 assert.equal(livePurchaseReady({...env,STRIPE_ASSIGNMENT_SECRET_KEY:'sk_test_example'}),false);
 assert.equal(livePurchaseReady({...env,STRIPE_ASSIGNMENT_WEBHOOK_SECRET:''}),false);
 const session={livemode:true,mode:'payment',amount_total:100,currency:'usd',client_reference_id:'owner',metadata:{purpose:'edgeboard-class-purchase-v1',user_id:'owner'}};
 assert.equal(purchaseMatches(session,'owner'),true);
 for(const delta of [{livemode:false},{amount_total:799},{currency:'eur'},{mode:'subscription'},{client_reference_id:'someone'}]){
  assert.equal(purchaseMatches({...session,...delta},'owner'),false);
 }
 assert.equal(purchaseMatches(session,'someone'),false);
});
test('live checkout uses supported card filter and preserves exact one-time purchase',async t=>{
 for(const [key,value] of Object.entries({STRIPE_ASSIGNMENT_SECRET_KEY:'sk_live_fixture',STRIPE_ASSIGNMENT_WEBHOOK_SECRET:'whsec_fixture',APP_URL:'https://example.com'})){
  const previous=process.env[key];process.env[key]=value;t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous;});
 }
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls.push({url,options});
  return Response.json(url.endsWith('/account')?{charges_enabled:true}:{id:'cs_live_fixture',url:'https://checkout.stripe.com/fixture'});
 });
 const result=await createLivePurchase({id:'owner',email:'owner@example.com'});
 assert.equal(result.id,'cs_live_fixture');
 const form=calls[1].options.body;
 assert.equal(form.get('allowed_payment_method_types[0]'),'card');
 assert.equal(form.has('payment_method_types[0]'),false);
 assert.equal(form.get('mode'),'payment');
 assert.equal(form.get('line_items[0][price_data][unit_amount]'),'100');
 assert.equal(form.get('managed_payments[enabled]'),'false');
 assert.equal(form.get('metadata[user_id]'),'owner');
 assert.match(calls[1].options.headers['Idempotency-Key'],/^edgeboard-class-v2-/);
 t.mock.restoreAll();
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:{type:'invalid_request_error',param:'allowed_payment_method_types',message:'secret upstream content'}},{status:400,headers:{'request-id':'req_Fixture'}}));
 await assert.rejects(createLivePurchase({id:'owner'}),error=>{
  assert.match(error.message,/HTTP 400, invalid_request_error, parameter allowed_payment_method_types/);
  assert.match(error.message,/req_Fixture/);assert.doesNotMatch(error.message,/secret upstream content/);return true;
 });
});
