// Cooldowns stay in memory and apply to the submitted email/action, not sign-in.
export function bindAuthForm({root,request,search='',destination=()=>'/account',navigate=url=>{location.href=url;},now=Date.now,repeat=setInterval,cancel=clearInterval}){
 const find=id=>root.querySelector('#'+id),form=find('authForm'),button=find('authSubmit'),status=find('authStatus'),email=find('email'),password=find('password'),signin=find('signInTab'),signupTab=find('signUpTab');
 let signup=false,busy=false,timer=null,disposed=false;const cooldowns=new Map(),confirmations=new Set();
 const emailKey=()=>email.value.trim().toLowerCase(),key=()=>`${signup?'signup':'login'}:${emailKey()}`;
 const seconds=()=>Math.max(0,Math.ceil(((cooldowns.get(key())||0)-now())/1000));
 const paint=()=>{
  if(disposed||root.isConnected===false){if(timer!==null)cancel(timer);timer=null;return;}
  const wait=seconds();button.disabled=busy||wait>0;
  button.textContent=busy?(signup?'Requesting confirmation…':'Signing in…'):wait>0?`Try again in ${wait}s`:signup?(confirmations.has(emailKey())?'Send confirmation email again':'Create account →'):'Sign in →';
  signin.classList.toggle('active',!signup);signupTab.classList.toggle('active',signup);signin.setAttribute('aria-pressed',String(!signup));signupTab.setAttribute('aria-pressed',String(signup));
  signin.disabled=busy;signupTab.disabled=busy;email.disabled=busy;password.disabled=busy;password.autocomplete=signup?'new-password':'current-password';
  if(![...cooldowns.values()].some(until=>until>now())&&timer!==null){cancel(timer);timer=null;}
 };
 const waitFor=(actionKey,seconds)=>{cooldowns.set(actionKey,now()+Math.min(3600,Math.max(1,seconds))*1000);if(timer===null)timer=repeat(paint,1000);};
 const set=value=>{if(busy)return;signup=value;paint();};
 signin.onclick=()=>set(false);signupTab.onclick=()=>set(true);email.addEventListener('input',paint);
 set(new URLSearchParams(search).get('mode')==='signup');
 form.onsubmit=async event=>{
  event.preventDefault();if(disposed||busy||seconds()>0)return;
  const submittedSignup=signup,submittedEmail=emailKey(),actionKey=key();busy=true;status.textContent=submittedSignup?'Requesting your account confirmation…':'Signing in…';paint();
  try{
   const result=await request(submittedSignup?'auth/signup':'auth/login',{email:email.value,password:password.value});
   if(disposed)return;status.textContent=result.message;
   if(result.signedIn){navigate(destination(search));return;}
   if(submittedSignup&&result.confirmationRequired){confirmations.add(submittedEmail);waitFor(actionKey,result.retryAfter||60);}
  }catch(error){
   if(disposed)return;status.textContent=error.message;
   if(error.status===429){waitFor(actionKey,error.retryAfter||60);if(error.code==='email_cooldown')confirmations.add(submittedEmail);}
  }finally{busy=false;paint();}
 };
 return ()=>{disposed=true;if(timer!==null)cancel(timer);email.removeEventListener('input',paint);};
}
