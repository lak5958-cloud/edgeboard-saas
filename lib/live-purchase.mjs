import {AppError,request,required,sb} from './cloud.mjs';

const purpose='edgeboard-class-purchase-v1';
export function livePurchaseReady(env=process.env){
 return /^[sr]k_live_/.test(env.STRIPE_ASSIGNMENT_SECRET_KEY||'') &&
  !!env.STRIPE_ASSIGNMENT_WEBHOOK_SECRET && !!env.APP_URL;
}
async function liveStripe(path,form){
 if(!livePurchaseReady())throw new AppError(503,'The live $1 checkout needs its live Stripe key and webhook setup.');
 return request('https://api.stripe.com/v1/'+path,{
  method:form?'POST':'GET',
  headers:{Authorization:'Bearer '+required('STRIPE_ASSIGNMENT_SECRET_KEY'),
   'Stripe-Version':'2026-09-30.endive',
   ...(form?{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'edgeboard-class-v2-'+form.client_reference_id+'-'+Math.floor(Date.now()/86400000)}:{})},
  ...(form?{body:new URLSearchParams(form)}:{})
 },(response,data)=>{
  const safe=value=>/^[A-Za-z0-9_\[\]]{1,100}$/.test(value||'')?value:'';
  const code=safe(data?.error?.code)||safe(data?.error?.type)||'request_rejected';
  const param=safe(data?.error?.param),reference=safe(response.headers.get('request-id'));
  let message=`Stripe rejected the live $1 checkout (HTTP ${response.status}, ${code}${param?', parameter '+param:''}).`;
  if(response.status===401)message='Stripe rejected the live assignment API key. Check STRIPE_ASSIGNMENT_SECRET_KEY in Vercel Production.';
  if(response.status===403)message='The live assignment API key needs Account Read and Checkout Sessions Read/Write permissions.';
  return new AppError(response.status===429?429:503,message+(reference?' Stripe request '+reference+'.':''));
 });
}
export async function createLivePurchase(user){
 const account=await liveStripe('account');
 if(account.charges_enabled!==true)throw new AppError(503,'Complete Stripe account activation before opening live checkout.');
 return liveStripe('checkout/sessions',{
  mode:'payment','allowed_payment_method_types[0]':'card','managed_payments[enabled]':'false',
  integration_identifier:'edgeboard_class_purchase_vtwo',
  'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':'100',
  'line_items[0][price_data][product_data][name]':'EdgeBoard Research — one-time class purchase',
  'line_items[0][quantity]':'1',customer_email:user.email,client_reference_id:user.id,
  'metadata[purpose]':purpose,'metadata[user_id]':user.id,
  success_url:required('APP_URL')+'/account?purchase_session={CHECKOUT_SESSION_ID}',
  cancel_url:required('APP_URL')+'/account'
 });
}
export function purchaseMatches(session,userId){
 return session?.livemode===true&&session.mode==='payment'&&session.amount_total===100&&
  session.currency==='usd'&&session.metadata?.purpose===purpose&&
  session.metadata?.user_id===userId&&session.client_reference_id===userId;
}
export async function livePurchaseStatus(id,user){
 if(!/^cs_live_[A-Za-z0-9]+$/.test(id||''))throw new AppError(400,'Invalid live checkout session.');
 const session=await liveStripe('checkout/sessions/'+encodeURIComponent(id));
 if(!purchaseMatches(session,user.id))throw new AppError(403,'This purchase does not match your account and the $1 product.');
 return {paid:session.payment_status==='paid',amount:100,currency:'usd',sessionId:session.id};
}
export async function recordLivePurchase(event){
 if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type))return;
 const session=event.data?.object;
 if(!purchaseMatches(session,session?.metadata?.user_id)||!session.metadata.user_id||session.payment_status!=='paid')return;
 await sb('/rest/v1/billing_events?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},
  body:JSON.stringify({id:event.id,type:event.type,livemode:true,
   created_at:new Date(event.created*1000).toISOString(),object_id:session.id,
   subscription_ids:[],review_required:false,result:'Verified $1 one-time class purchase.'})});
}
