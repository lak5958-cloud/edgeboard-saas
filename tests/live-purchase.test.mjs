import test from 'node:test';
import assert from 'node:assert/strict';
import {livePurchaseReady,purchaseMatches} from '../lib/live-purchase.mjs';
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
