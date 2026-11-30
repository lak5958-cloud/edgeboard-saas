import {sb,required,AppError,request,supaHeaders} from './cloud.mjs';
const cookies=req=>Object.fromEntries(String(req.headers.cookie||'').split(';').map(s=>s.trim().split(/=(.*)/s)).filter(x=>x[0]));
export function sessionCookies(res,session){const secure=required('APP_URL').startsWith('https:')?'; Secure':'';res.setHeader('Set-Cookie',[`eb_access=${session?.access_token||''}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${session?session.expires_in||3600:0}${secure}`,`eb_refresh=${session?.refresh_token||''}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${session?2592000:0}${secure}`]);}
export async function userFor(req,res){const c=cookies(req);if(!c.eb_access&&!c.eb_refresh)return null;try{return await sb('/auth/v1/user',{headers:{Authorization:'Bearer '+c.eb_access}},false);}catch{if(!c.eb_refresh)return null;try{const s=await sb('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:c.eb_refresh})},false);sessionCookies(res,s);return s.user;}catch{return null;}}}
export async function accessFor(req,res){const user=await userFor(req,res);if(!user)return {user:null,pro:false,owner:false};const rows=await sb('/rest/v1/entitlements?user_id=eq.'+encodeURIComponent(user.id)+'&select=kind,expires_at,customer_id');const owner=rows.some(e=>e.kind==='owner');return {user:{id:user.id,email:user.email},owner,hasBillingAccount:rows.some(e=>e.kind==='subscription'&&e.customer_id),subscriptionActive:rows.some(e=>e.kind==='subscription'&&e.expires_at&&Date.parse(e.expires_at)>Date.now()),pro:owner||rows.some(e=>e.kind==='grader'||e.kind==='complimentary'&&(!e.expires_at||Date.parse(e.expires_at)>Date.now())||e.kind==='subscription'&&e.expires_at&&Date.parse(e.expires_at)>Date.now())};}
export function requirePro(access){if(!access.user)throw new AppError(401,'Sign in to open research.');if(!access.pro)throw new AppError(402,'Research requires EdgeBoard Pro.');}
export function authRateLimit(response,data,signup=false){
 const seconds=String(data?.msg||data?.message||data?.error_description||'').match(/after\s+(\d{1,4})\s+seconds/i);
 const header=Number(response.headers?.get?.('retry-after'));
 const retryAfter=seconds?Math.min(3600,Math.max(1,Number(seconds[1]))):Number.isInteger(header)&&header>0&&header<=3600?header:null;
 if(data?.code==='over_email_send_rate_limit'){
  const cooldown=!!seconds;
  return Object.assign(new AppError(429,cooldown?`A confirmation email may already be on its way. Check your inbox and spam folder. Wait ${retryAfter} seconds before requesting another, then sign in after confirming your email.`:'The email service has reached its sending limit. Check for an earlier confirmation email in your inbox or spam folder, or try again later.'),{code:cooldown?'email_cooldown':'email_capacity',retryAfter});
 }
 return Object.assign(new AppError(429,signup?'Too many account requests. Wait before trying again; check your inbox for a confirmation email already requested.':'Too many sign-in attempts. Please wait before trying again.'),{code:'auth_throttled',retryAfter:retryAfter||60});
}
export async function login(res,email,password,signup=false){
 if(typeof email!=='string'||typeof password!=='string'||password.length<8||password.length>256)throw new AppError(400,'Enter a valid email and a password of at least eight characters.');
 email=email.trim();
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new AppError(400,'Enter a valid email address.');
 const route=signup?'/auth/v1/signup?redirect_to='+encodeURIComponent(required('APP_URL')+'/login'):'/auth/v1/token?grant_type=password';
 const s=await request(required('SUPABASE_URL')+route,{
  method:'POST',headers:supaHeaders(false),body:JSON.stringify({email,password})
 },(response,data)=>{
  if(response.status===429)return authRateLimit(response,data,signup);
  if(data?.code==='email_not_confirmed')return new AppError(400,'Confirm your email before signing in. Check your inbox and spam folder, or use Resend confirmation email below for a fresh link.');
  if(data?.code==='user_already_exists')return new AppError(400,'An account with this email already exists. Sign in or use Forgot password.');
  if(data?.code==='weak_password')return new AppError(400,'Choose a stronger password with at least eight characters.');
  if(data?.code==='invalid_credentials')return new AppError(400,'The email or password did not match. Try again or use Forgot password.');
  return new AppError(response.status>=500?503:400,signup?'Account creation could not complete. Check your email and password, then try again.':'Sign-in could not complete. Check your email and password, then try again.');
 });
 if(s.access_token)sessionCookies(res,s);
 return {signedIn:!!s.access_token,...(!s.access_token?{confirmationRequired:true,retryAfter:60}:{}),message:s.access_token?'Signed in.':'If this is a new account, check your inbox and spam folder for a confirmation link. Open it, then choose Sign in. You do not need to create the account again. For an earlier signup, use Resend confirmation email; if already confirmed, choose Sign in or Forgot password.'};
}

/** Explicit resend for pending signups; never reveal whether an email has an account. */
export async function resendConfirmation(email){
 if(typeof email!=='string'||email.trim().length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))throw new AppError(400,'Enter your account email address above first.');
 const route='/auth/v1/resend?redirect_to='+encodeURIComponent(required('APP_URL')+'/login');
 try{
  await request(required('SUPABASE_URL')+route,{method:'POST',headers:supaHeaders(false),body:JSON.stringify({type:'signup',email:email.trim()})},(response,data)=>{
   if(response.status===429)return authRateLimit(response,data,true);
   if(['user_not_found','email_already_confirmed'].includes(data?.code))return Object.assign(new AppError(400,'Account state'),{code:'resend-account-state'});
   return new AppError(response.status>=500?503:400,response.status>=500?'The confirmation email service is temporarily unavailable. Please try again later.':'The confirmation request could not complete. Check the email address and try again.');
  });
 }catch(error){if(error.code!=='resend-account-state')throw error;}
 return {confirmationRequired:true,retryAfter:60,message:'If this address has an unconfirmed account, a new confirmation link will be sent. Check your inbox and spam folder. If you already confirmed your account, choose Sign in or Forgot password.'};
}

/** Request a password reset through Supabase Auth; never disclose whether an address exists. */
export async function requestPasswordReset(email){
 if(typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new AppError(400,'Enter a valid email address.');
 const redirect=required('APP_URL')+'/login';
 try{await sb('/auth/v1/recover?redirect_to='+encodeURIComponent(redirect),{method:'POST',body:JSON.stringify({email})},false);}
 catch(error){if(error.status===429)throw new AppError(429,'Too many password-reset requests. Try again later.');if(error.status>=500)throw error;}
 return {message:'If an account exists for that email, a password reset link will be sent. Check your inbox and spam folder.'};
}

/** Complete an emailed recovery token without creating a session until normal sign-in. */
export async function completePasswordReset(token,password){
 if(typeof token!=='string'||token.length<24||token.length>8192||!/^[A-Za-z0-9._-]+$/.test(token))throw new AppError(400,'This recovery link is invalid or expired. Request a new link.');
 if(typeof password!=='string'||password.length<8||password.length>256)throw new AppError(400,'Choose a password of at least eight characters.');
 try{
  await sb('/auth/v1/user',{method:'PUT',headers:{Authorization:'Bearer '+token},body:JSON.stringify({password})},false);
  return {message:'Password updated. You can now sign in with your new password.'};
 }catch(error){if(error.status===401||error.status===403||error.status===422)throw new AppError(400,'This recovery link is expired or invalid. Request a new link.');throw error;}
}
