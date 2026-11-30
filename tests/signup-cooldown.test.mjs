import test from 'node:test';
import assert from 'node:assert/strict';
import {authRateLimit,login,resendConfirmation} from '../lib/auth.mjs';
import {requestJson} from '../public/request.mjs';
import {bindAuthForm} from '../public/auth-form.mjs';

test('confirmation cooldown reports the actual wait without exposing provider bodies',()=>{
 const error=authRateLimit({headers:new Headers()},{code:'over_email_send_rate_limit',msg:'For security purposes, you can only request this after 52 seconds.'},true);
 assert.equal(error.status,429);assert.equal(error.code,'email_cooldown');assert.equal(error.retryAfter,52);
 assert.match(error.message,/inbox and spam/);assert.match(error.message,/52 seconds/);
 const capacity=authRateLimit({headers:new Headers()},{code:'over_email_send_rate_limit',msg:'Email rate limit exceeded'});
 assert.equal(capacity.code,'email_capacity');assert.equal(capacity.retryAfter,null);
 assert.match(capacity.message,/sending limit/);
});
test('request client preserves bounded auth cooldown metadata',async()=>{
 const fetcher=async()=>new Response(JSON.stringify({error:'Wait',code:'email_cooldown',retryAfter:52}),{status:429});
 await assert.rejects(requestJson('/api/auth/signup',{fetcher}),e=>e.status===429&&e.retryAfter===52&&e.code==='email_cooldown');
 const bad=async()=>new Response(JSON.stringify({error:'Wait',code:'private-provider-detail',retryAfter:999999}),{status:429});
 await assert.rejects(requestJson('/api/auth/signup',{fetcher:bad}),e=>e.retryAfter===undefined&&e.code===undefined);
});
function fixture(request){
 const elements=Object.fromEntries(['authForm','authSubmit','authStatus','email','password','signInTab','signUpTab','resendConfirmation'].map(id=>[id,{value:'',disabled:false,textContent:'',classList:{toggle(){}},setAttribute(){},addEventListener(){},removeEventListener(){}}]));
 elements.email.value='tester@example.com';elements.password.value='test-password';
 let time=100000,tick=null,navigation=null;
 const root={isConnected:true,querySelector:selector=>elements[selector.slice(1)]};
 const dispose=bindAuthForm({root,request,search:'?mode=signup',now:()=>time,repeat:fn=>{tick=fn;return 1;},cancel:()=>{tick=null;},navigate:url=>{navigation=url;}});
 return {elements,dispose,submit:()=>elements.authForm.onsubmit({preventDefault(){}}),advance:ms=>{time+=ms;tick?.();},navigate:()=>navigation};
}
test('successful signup prevents repeat emails and permits sign-in during cooldown',async()=>{
 const calls=[],f=fixture(async(route)=>{calls.push(route);return route==='auth/signup'?{message:'Check your inbox',confirmationRequired:true,retryAfter:60}:{signedIn:true};});
 await f.submit();assert.equal(f.elements.authSubmit.disabled,true);assert.match(f.elements.authSubmit.textContent,/60s/);
 await f.submit();assert.equal(calls.length,1);
 f.elements.signInTab.onclick();assert.equal(f.elements.authSubmit.disabled,false);
 await f.submit();assert.deepEqual(calls,['auth/signup','auth/login']);assert.equal(f.navigate(),'/account');f.dispose();
});
test('provider cooldown uses countdown and expires without automatically retrying a mutation',async()=>{
 let calls=0;const f=fixture(async()=>{calls++;throw Object.assign(Error('Check your inbox'),{status:429,code:'email_cooldown',retryAfter:52});});
 await f.submit();assert.match(f.elements.authSubmit.textContent,/52s/);
 f.advance(51000);assert.equal(f.elements.authSubmit.disabled,true);
 f.advance(1000);assert.equal(f.elements.authSubmit.disabled,false);assert.match(f.elements.authSubmit.textContent,/confirmation email again/);
 assert.equal(calls,1);f.dispose();
});
test('pending submissions cannot be submitted twice',async()=>{
 let resolve,calls=0;const f=fixture(()=>{calls++;return new Promise(r=>{resolve=r;});});
 const pending=f.submit();await f.submit();assert.equal(calls,1);assert.equal(f.elements.email.disabled,true);
 resolve({message:'Confirm',confirmationRequired:true,retryAfter:60});await pending;assert.equal(f.elements.email.disabled,false);f.dispose();
});
test('signup success returns confirmation instructions without creating a fake session',async()=>{
 const oldFetch=global.fetch,oldUrl=process.env.SUPABASE_URL,oldAnon=process.env.SUPABASE_ANON_KEY,oldApp=process.env.APP_URL;
 process.env.SUPABASE_URL='https://example.supabase.co';process.env.SUPABASE_ANON_KEY='test';process.env.APP_URL='https://edgeboard-saas.vercel.app';
 global.fetch=async()=>new Response(JSON.stringify({user:{id:'pending'}}),{status:200});
 try{const result=await login({setHeader(){assert.fail('No session should be created');}},'test@example.com','test-password',true);assert.equal(result.signedIn,false);assert.equal(result.confirmationRequired,true);assert.equal(result.retryAfter,60);assert.match(result.message,/do not need to create/);}
 finally{global.fetch=oldFetch;for(const [key,value] of [['SUPABASE_URL',oldUrl],['SUPABASE_ANON_KEY',oldAnon],['APP_URL',oldApp]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
test('explicit confirmation resend requires no password and shares the signup cooldown',async()=>{
 const calls=[],f=fixture(async(route,body)=>{calls.push({route,body});return {message:'If unconfirmed, a link will be sent',confirmationRequired:true,retryAfter:60};});
 f.elements.password.value='';
 await f.elements.resendConfirmation.onclick();
 assert.deepEqual(calls,[{route:'auth/resend',body:{email:'tester@example.com'}}]);
 assert.equal(f.elements.authSubmit.disabled,true);assert.equal(f.elements.resendConfirmation.disabled,true);
 await f.submit();assert.equal(calls.length,1);
 f.advance(60000);f.elements.password.value='test-password';await f.submit();
 assert.equal(calls[1].route,'auth/resend');assert.equal(calls[1].body.password,undefined);f.dispose();
});
test('resend validates the email and keeps provider errors distinct from privacy-safe account states',async()=>{
 await assert.rejects(resendConfirmation('invalid'),/email address/);
 const oldFetch=global.fetch,oldUrl=process.env.SUPABASE_URL,oldAnon=process.env.SUPABASE_ANON_KEY,oldApp=process.env.APP_URL;
 process.env.SUPABASE_URL='https://example.supabase.co';process.env.SUPABASE_ANON_KEY='test-anon';process.env.APP_URL='https://edgeboard-saas.vercel.app';
 try{
  global.fetch=async(url,options)=>{
   assert.equal(new URL(url).pathname,'/auth/v1/resend');
   assert.equal(new URL(url).searchParams.get('redirect_to'),'https://edgeboard-saas.vercel.app/login');
   assert.equal(options.headers.apikey,'test-anon');assert.deepEqual(JSON.parse(options.body),{type:'signup',email:'test@example.com'});
   return new Response('{}',{status:200});
  };
  const success=await resendConfirmation(' test@example.com ');assert.match(success.message,/If this address has an unconfirmed account/);
  global.fetch=async()=>new Response(JSON.stringify({code:'email_already_confirmed'}),{status:400});
  assert.deepEqual(await resendConfirmation('test@example.com'),success);
  global.fetch=async()=>new Response(JSON.stringify({code:'over_email_send_rate_limit',msg:'For security purposes, you can only request this after 48 seconds.'}),{status:429});
  await assert.rejects(resendConfirmation('test@example.com'),e=>e.status===429&&e.retryAfter===48);
  global.fetch=async()=>new Response('{}',{status:500});
  await assert.rejects(resendConfirmation('test@example.com'),e=>e.status===503);
 }finally{global.fetch=oldFetch;for(const [key,value] of [['SUPABASE_URL',oldUrl],['SUPABASE_ANON_KEY',oldAnon],['APP_URL',oldApp]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
