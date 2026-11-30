export function researchAccessView(access){
 if(access?.pro)return null;
 return `<main class="accessGate card"><a href="/" target="_top">EdgeBoard home</a><h1>Research Pro</h1><p>Explore player history, exact sportsbook lines and the evidence behind each selection.</p><p>${access?.user?'Your account does not currently include Pro access.':'Sign in to an account with Pro access to open this workspace.'}</p><nav aria-label="Research access">${access?.user?'<a class="btn" href="/account" target="_top">Manage access</a>':'<a class="btn" href="/login?next=research" target="_top">Sign in</a>'}<a class="btn subtle" href="/pricing" target="_top">View plans</a></nav><p>Try the <a href="/fantasy" target="_top">free trade analyzer</a> or <a href="/picks" target="_top">daily picks</a> before subscribing.</p></main>`;
}
export async function startResearch({session,showGate,enable,load}){
 const access=await session(),gate=researchAccessView(access);
 if(gate){showGate(gate);return false;}
 enable(access);await load();return true;
}
