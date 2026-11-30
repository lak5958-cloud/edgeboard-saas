import {readDefensePreference,saveDefensePreference} from './market-visibility.mjs';
import {bindNavigation,authDestination} from './navigation.mjs';
import {requestJson} from './request.mjs';
import {replaceView,createRefreshTask,isEditing} from './refresh-view.mjs';
import {gameMarketsView} from './game-markets-view.mjs';
import {pickMarketsView,marketPlayerCards} from './pick-markets-view.mjs';
import {picksResults} from './picks-view.mjs';
import {avatar,tradeResult,briefView,forecastHistoryView} from './trade-view.mjs';
import {pageView} from './views.mjs';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let includeDefensive=readDefensePreference(()=>window.localStorage);let sportsbook='draftkings';let league='NFL',players=[],give=[],receive=[],access={user:null,pro:false},currentTrade=null,revision=0;
const sources=urls=>[...new Set(urls||[])].filter(u=>{try{return new URL(u).protocol==='https:'}catch{return false}}).slice(0,8).map((u,i)=>`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Source ${i+1} ↗</a>`).join('');
async function api(route,body){return requestJson('/api/'+route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});}
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',7000)}
function bindLeagues(){document.querySelectorAll('[data-league]').forEach(b=>b.onclick=()=>{if(league===b.dataset.league)return;revision++;league=b.dataset.league;marketFilters={eventID:'',playerKey:'',stat:'',side:'',search:'',limit:25};gameFilters={eventID:'',kind:'Moneyline',cursor:'0'};give=[];receive=[];players=[];currentTrade=null;render()})}
function render(){
 const path=location.pathname;$('#app').innerHTML=pageView(path,league,access);
 document.querySelectorAll('.topbar nav a').forEach(a=>{const active=new URL(a.href).pathname===path;a.classList.toggle('current',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 if($('#livePurchase'))void bindLivePurchase();
 bindLeagues();if($('#resetPassword'))bindResetPassword();if($('#recoveryForm'))bindRecoveryCompletion();if($('#accessCodeForm'))bindAccessCode();if($('#trade')){bindTool();$('#reviewForecasts').onclick=reviewForecasts;}if($('#daily')){if($('#includeDefensive')){$('#includeDefensive').checked=includeDefensive;$('#includeDefensive').onchange=()=>{includeDefensive=$('#includeDefensive').checked;saveDefensePreference(()=>window.localStorage,includeDefensive);marketFilters.playerKey='';marketFilters.stat='';marketFilters.side='';marketFilters.limit=25;void loadDailyView();};}bindPickOrdering();const book=$('#sportsbook');book.value=sportsbook;$('#checkSlate').onclick=()=>void checkSlate();$('#slateReadiness').ontoggle=()=>{if($('#slateReadiness')?.open)void checkSlate();};book.onchange=()=>{sportsbook=book.value;if($('#slateReadiness')?.open)void checkSlate();marketFilters.playerKey='';marketFilters.stat='';marketFilters.side='';marketFilters.limit=25;gameFilters.cursor='0';void loadDailyView();};void feedStatus();$('#shortlistView').onclick=()=>setDailyView('shortlist');$('#marketView').onclick=()=>setDailyView('markets');$('#gameView').onclick=()=>setDailyView('games');setDailyView(dailyView,true);$('#dailyResults').onclick=event=>{const button=event.target.closest('[data-open-pick-view]');if(button){setDailyView(button.dataset.openPickView);$('#marketView').focus();}};}if($('#ownerRefresh')){$('#ownerRefresh').onclick=ownerRefresh;void ownerStatus();void loadBillingReview();}if($('#loadPicks'))$('#loadPicks').onclick=()=>void loadDailyView();if($('#checkout'))$('#checkout').onclick=()=>billing('checkout');if($('#sandboxCheckout'))$('#sandboxCheckout').onclick=()=>billing('checkout');if($('#billingStatus'))void loadBilling();if($('#portal'))$('#portal').onclick=()=>billing('portal');if($('#logout'))$('#logout').onclick=async()=>{try{await api('auth/logout',{});location.href='/'}catch(e){toast(e.message)}};if($('#authForm'))bindAuth();
}
function invalidateTrade(){revision++;currentTrade=null;if($('#tradeResult'))$('#tradeResult').innerHTML='';}
function bindPortraits(){document.querySelectorAll('.playerAvatar img').forEach(img=>img.addEventListener('error',()=>img.remove(),{once:true}));}
function syncTradeButton(){
 const ready=give.length>0&&receive.length>0;
 $('#analyze').disabled=!ready;
 $('#tradeStatus').textContent=ready?'':'Add a player to each side to compare.';
}

function chips(){
 invalidateTrade();
 for(const [side,items] of [['give',give],['receive',receive]]){
  $('#'+side+'Chips').innerHTML=items.length?items.map((player,i)=>
   `<span class="chip selectedPlayer">${avatar(player)}<span><b>${esc(player.name)}</b><small>${esc(player.team||'')} ${esc(player.position||'')}</small></span><button type="button" data-remove="${side}:${i}" aria-label="Remove ${esc(player.choice||player.name)}">×</button></span>`
  ).join(''):'<small>No players selected yet.</small>';
 }
 document.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>{
  const [side,index]=button.dataset.remove.split(':');
  (side==='give'?give:receive).splice(Number(index),1);
  chips();
  $('#'+side+'Input').focus();
 });
 bindPortraits();
 syncTradeButton();
}

const playerKey=player=>player.id?'id:'+player.id:player.choice||player.name;
const searchKey=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'');
const tradeExamples={
 NFL:[['Jahmyr Gibbs','Christian McCaffrey'],['Justin Jefferson','Ja’Marr Chase'],['Josh Allen','Lamar Jackson']],
 NBA:[['Nikola Jokić','Victor Wembanyama'],['Luka Dončić','Shai Gilgeous-Alexander'],['Jayson Tatum','Anthony Edwards']]
};

function bindPlayerSearch(side){
 const input=$('#'+side+'Input'),results=$('#'+side+'Matches'),status=$('#'+side+'MatchStatus');
 const close=()=>{results.hidden=true;status.textContent='';};
 const select=player=>{
  const target=side==='give'?give:receive;
  if([...give,...receive].some(other=>playerKey(other)===playerKey(player)))return toast('That player is already in this trade.');
  if(target.length>=3)return toast('Choose at most three players per side.');
  target.push(player);
  input.value='';
  close();
  chips();
  const next=side==='give'&&!receive.length?$('#receiveInput'):input;
  next.focus();
 };
 const show=()=>{
  const query=searchKey(input.value);
  if(!query){close();return;}
  const matches=players.filter(player=>searchKey(player.name).includes(query)||searchKey(player.choice).includes(query));
  const visible=matches.slice(0,8);
  results.innerHTML=visible.length?visible.map((player,index)=>
   `<button type="button" class="subtle" data-match="${index}"><b>${esc(player.name)}</b><small>${esc([player.team,player.position].filter(Boolean).join(' · '))}</small></button>`
  ).join(''):'<p>No matching players. Try another spelling.</p>';
  results.hidden=false;
  status.textContent=matches.length?`Showing ${visible.length} of ${matches.length} matching players.`:'No matching players.';
  results.querySelectorAll('[data-match]').forEach(button=>{
   button.onpointerdown=event=>event.preventDefault();
   button.onclick=()=>select(visible[Number(button.dataset.match)]);
  });
 };
 input.addEventListener('input',show);
 input.addEventListener('focus',show);
 input.parentElement.addEventListener('focusout',event=>{
  if(!input.parentElement.contains(event.relatedTarget))close();
 });
 input.parentElement.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!results.hidden){
   event.preventDefault();
   input.focus();
   close();
  }else if(event.target===input&&!event.isComposing&&!results.hidden&&['Enter','ArrowDown'].includes(event.key)){
   const buttons=results.querySelectorAll('[data-match]');
   if(!buttons.length)return;
   event.preventDefault();
   if(event.key==='Enter'&&buttons.length===1)buttons[0].click();
   else buttons[0].focus();
  }
 });
}

async function bindTool(){
 const trade=$('#trade'),requestLeague=league;
 for(const id of ['format','passingTD','replacementPoints','rosterNeed','lineupPlan']){
  if($('#'+id))$('#'+id).onchange=()=>{invalidateTrade();syncTradeButton();};
 }
 for(const side of ['give','receive'])bindPlayerSearch(side);
 $('#analyze').onclick=()=>runTrade(false);
 try{
  const data=await api('players?league='+requestLeague);
  if(!trade.isConnected)return;
  players=data.players;
  for(const side of ['give','receive'])$('#'+side+'Input').disabled=!players.length;
  const example=tradeExamples[requestLeague].map(pair=>pair.map(name=>{
   const matches=players.filter(player=>searchKey(player.name)===searchKey(name));
   return matches.length===1?matches[0]:null;
  })).find(pair=>pair.every(Boolean));
  const exampleButton=$('#tradeExample');
  exampleButton.disabled=!example;
  exampleButton.hidden=!example;
  exampleButton.onclick=()=>{
   give=[example[0]];
   receive=[example[1]];
   for(const side of ['give','receive']){
    $('#'+side+'Input').value='';
    $('#'+side+'Matches').hidden=true;
    $('#'+side+'MatchStatus').textContent='';
   }
   chips();
   void runTrade(false);
  };
  $('#dataStatus').textContent=players.length?'':'Player data is temporarily unavailable. Try again later.';
  if(players.length){
   const at=new Date(data.snapshotAt||'');
   const updated=Number.isFinite(at.getTime())?' Player data updated '+at.toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'})+'.':'';
   $('#tradeDataInfo').textContent=players.length+' players available for search.'+updated;
  }
 }catch(error){
  if(trade.isConnected)$('#dataStatus').textContent=error.message;
 }
}

async function runTrade(ai){if(!give.length||!receive.length)return toast('Add at least one player to each side.');const input={league,format:$('#format').value,give:give.map(playerKey),receive:receive.map(playerKey),rosterNeed:$('#rosterNeed').value,lineupPlan:$('#lineupPlan').value,passingTD:Number($('#passingTD')?.value||4),replacementPoints:$('#replacementPoints')?.value?Number($('#replacementPoints').value):null};const requestRevision=revision,requestLeague=league;const button=ai?$('#aiBrief'):$('#analyze');button.disabled=true;if(!ai)$('#tradeStatus').textContent='Comparing players…';try{const r=await api(ai?'ai/brief':'fantasy/analyze',input);if(requestRevision!==revision||requestLeague!==league||!$('#tradeResult'))return;currentTrade=ai?r.trade:r;
 $('#tradeResult').innerHTML=tradeResult(currentTrade);
 bindPortraits();
 const aiBrief=$('#aiBrief');
 if(access.user)aiBrief.onclick=()=>runTrade(true);
 else{
  aiBrief.textContent='Sign in for the AI explanation';
  aiBrief.onclick=()=>{location.href='/login?next=fantasy';};
 }
 if($('#saveForecast'))$('#saveForecast').onclick=()=>saveForecast(input,currentTrade.forecastKey);
 if(ai){const output=$('#aiOutput');output.innerHTML=briefView(r);output.scrollIntoView({block:'nearest'});}else if(document.activeElement===button||document.activeElement===$('#tradeExample')||document.activeElement===document.body){$('#tradeResult').focus();}}catch(e){if(requestRevision===revision){if(ai)toast(e.message);else $('#tradeStatus').textContent=e.message;}}finally{if(requestRevision===revision){button.disabled=false;if(!ai&&$('#tradeStatus').textContent==='Comparing players…')$('#tradeStatus').textContent='';}}}
async function saveForecast(input, expectedKey) {
 const button=$('#saveForecast'),status=$('#forecastSaveStatus');
 button.disabled=true;
 status.textContent='Saving the displayed scoring estimates…';
 try {
  const saved=await api('fantasy/forecasts',{input,expectedKey});
  status.textContent='Forecast saved on '+new Date(saved.capturedAt).toLocaleString()+'.';
  if(status.isConnected)void reviewForecasts();
 } catch(error) {
  status.textContent=error.message;
  button.disabled=false;
 }
}

async function reviewForecasts() {
 const button=$('#reviewForecasts'),status=$('#forecastHistoryStatus'),results=$('#forecastHistory');
 if(!button||button.disabled)return;
 button.disabled=true;
 status.textContent='Checking verified appearances…';
 try {
  const {forecasts}=await api('fantasy/forecasts');
  results.innerHTML=forecastHistoryView(forecasts);
  status.textContent=forecasts.length?'Showing up to 30 recent forecasts.':'';
 } catch(error) {
  status.textContent=error.message;
 } finally {
  button.disabled=false;
 }
}

let dailyReport=null,dailyReportLeague=null,dailyReportBook=null;const dailyOrdering={sort:'research',status:'all',minimum:'0'};
function renderDailyPicks(preserve=false){if(!$('#dailyResults')||!dailyReport||dailyReportLeague!==league||dailyReportBook!==sportsbook)return;$('#dailyResults').className='';replaceView($('#dailyResults'),picksResults(dailyReport,dailyOrdering),{preserve});bindPortraits();}
function bindPickOrdering(){for(const [id,key] of [['pickSort','sort'],['pickStatus','status'],['pickMinimum','minimum']]){const select=$('#'+id);if(!select)continue;select.value=dailyOrdering[key];select.onchange=()=>{dailyOrdering[key]=select.value;renderDailyPicks(true);};}}
let pickRequest=0,marketRequest=0,dailyView='shortlist',marketFilters={eventID:'',playerKey:'',stat:'',side:'',search:'',limit:25},marketData=null,gameRequest=0,gameFilters={eventID:'',kind:'Moneyline',cursor:'0'};
async function loadPicks(force=false,quiet=false){const b=$('#loadPicks');if(!b||b.disabled&&!force)return;const id=++pickRequest;b.disabled=true;const requestLeague=league,requestBook=sportsbook;if(!quiet)$('#dailyResults').textContent='Checking the latest prices and player history…';try{const r=await api('picks?league='+requestLeague+'&book='+requestBook+'&includeDefensive='+includeDefensive);if(id!==pickRequest||requestLeague!==league||requestBook!==sportsbook||!$('#dailyResults'))return;dailyReport=r;dailyReportLeague=requestLeague;dailyReportBook=requestBook;renderDailyPicks(quiet);}catch(e){if(id===pickRequest&&$('#dailyResults')){if(quiet)showUpdateError(e);else $('#dailyResults').textContent=e.message;}}finally{if(id===pickRequest)b.disabled=false}}
function loadDailyView(){
 if(dailyView==='markets')return loadMarketCoverage();
 if(dailyView==='games')return loadGameMarkets();
 return loadPicks(true);
}
function setDailyView(view,reload=false){const changed=dailyView!==view;dailyView=view;if($('#dailyDefenseControl'))$('#dailyDefenseControl').hidden=view==='games';$('#dailyShortlist').hidden=view!=='shortlist';$('#dailyMarketCoverage').hidden=view!=='markets';$('#dailyGameCoverage').hidden=view!=='games';for(const [id,name] of [['shortlistView','shortlist'],['marketView','markets'],['gameView','games']]){$('#'+id).classList.toggle('active',view===name);$('#'+id).setAttribute('aria-pressed',String(view===name));}$('#loadPicks').textContent=view==='shortlist'?`Find ${league} picks`:'Reload lines';if(changed||reload)void loadDailyView();}
function bindMarketCoverage(){
 $('#marketGame').onchange=()=>{marketFilters.eventID=$('#marketGame').value;marketFilters.playerKey='';marketFilters.stat='';marketFilters.side='';marketFilters.limit=25;void loadMarketCoverage();};
 $('#marketPlayerSearch').oninput=()=>{marketFilters.search=$('#marketPlayerSearch').value;$('#marketPlayerGrid').innerHTML=marketPlayerCards(marketData,marketFilters.search);bindPortraits();};
 $('#marketPlayerGrid').onclick=e=>{const b=e.target.closest('[data-market-player]');if(!b)return;marketFilters.playerKey=b.dataset.marketPlayer;marketFilters.stat='';marketFilters.side='';marketFilters.limit=25;void loadMarketCoverage();};
 for(const [id,key] of [['marketStat','stat'],['marketSide','side']])if($('#'+id))$('#'+id).onchange=()=>{marketFilters[key]=$('#'+id).value;marketFilters.limit=25;void loadMarketCoverage();};
 if($('#moreMarketLines'))$('#moreMarketLines').onclick=()=>{marketFilters.limit+=50;$('#dailyMarketCoverage').innerHTML=pickMarketsView(marketData,marketFilters);bindMarketCoverage();bindPortraits();};
}
async function loadMarketCoverage(retry=true,quiet=false){if(!$('#dailyMarketCoverage'))return;const id=++marketRequest,requestLeague=league,requestBook=sportsbook;const loading=$('#marketLoading');if(loading){loading.hidden=false;loading.textContent=`Updating ${requestBook==='fanduel'?'FanDuel':'DraftKings'} player lines…`;}$('#dailyMarketCoverage').setAttribute('aria-busy','true');try{const r=await api('pick-markets?'+new URLSearchParams({league:requestLeague,book:requestBook,eventID:marketFilters.eventID,playerKey:marketFilters.playerKey,stat:marketFilters.stat,side:marketFilters.side,includeDefensive:String(includeDefensive)}));if(id!==marketRequest||league!==requestLeague||sportsbook!==requestBook||!$('#dailyMarketCoverage'))return;marketData=r;marketFilters.playerKey=r.selected?.key||'';$('#marketView').textContent=`All player lines (${r.totalPlayers} players)`;replaceView($('#dailyMarketCoverage'),pickMarketsView(r,marketFilters),{preserve:quiet});bindMarketCoverage();bindPortraits();}catch(e){if(id!==marketRequest)return;if(e.status===409&&retry){marketFilters.playerKey='';return loadMarketCoverage(false,quiet);}if($('#dailyMarketCoverage')){if(quiet)showUpdateError(e);else $('#dailyMarketCoverage').textContent=e.message;}}finally{if(id===marketRequest){if($('#marketLoading'))$('#marketLoading').hidden=true;$('#dailyMarketCoverage')?.setAttribute('aria-busy','false');}}}
async function loadGameMarkets(quiet=false){if(!$('#dailyGameCoverage'))return;const id=++gameRequest,l=league,b=sportsbook;$('#dailyGameCoverage').setAttribute('aria-busy','true');try{const r=await api('game-markets?'+new URLSearchParams({league:l,book:b,...gameFilters}));if(id!==gameRequest||l!==league||b!==sportsbook||!$('#dailyGameCoverage'))return;gameFilters.eventID=r.selected?.eventID||'';replaceView($('#dailyGameCoverage'),gameMarketsView(r),{preserve:quiet});for(const [selector,key] of [['#gameMarketGame','eventID'],['#gameMarketKind','kind']])if($(selector))$(selector).onchange=()=>{gameFilters[key]=$(selector).value;gameFilters.cursor='0';void loadGameMarkets();};if($('#previousGameMarkets'))$('#previousGameMarkets').onclick=()=>{gameFilters.cursor=r.previous;void loadGameMarkets();};if($('#moreGameMarkets'))$('#moreGameMarkets').onclick=()=>{gameFilters.cursor=r.next;void loadGameMarkets();};}catch(e){if(id===gameRequest&&$('#dailyGameCoverage')){if(e.status===400&&gameFilters.cursor!=='0'){gameFilters.cursor='0';return loadGameMarkets(quiet);}if(quiet)showUpdateError(e);else $('#dailyGameCoverage').textContent=e.message;}}finally{if(id===gameRequest)$('#dailyGameCoverage')?.setAttribute('aria-busy','false');}}
async function checkSlate(){
 const target=$('#slateReadinessResults'),l=league,b=sportsbook;
 if(!target)return;
 target.textContent='Checking the latest published slate…';
 try{
  const r=await api('slate-readiness?'+new URLSearchParams({league:l,book:b}));
  if(!target.isConnected||l!==league||b!==sportsbook)return;
  if(!r.checkedAt){target.textContent='Readiness will be available after a scheduled refresh publishes it.';return;}
  const p=document.createElement('p');
  p.textContent='Checked '+new Date(r.checkedAt).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET. '+(r.stale?'This snapshot is aging. Check the sportsbook for current prices. ':'')+'History counts show at least one sourced full-game result for a roster-matched player. Forecast eligibility is checked separately.';
  target.replaceChildren(p);
  for(const day of [r.today,r.tomorrow]){
   const title=document.createElement('h3');title.textContent=day+' Eastern';target.append(title);
   const rows=r.rows.filter(row=>row.day===day);
   if(!rows.length){const empty=document.createElement('p');empty.textContent='No upcoming matchups appeared in the provider board for this date.';target.append(empty);continue;}
   const list=document.createElement('ul');
   for(const row of rows){const item=document.createElement('li');item.textContent=`${row.game} · ${row.props} current prop quotes · ${row.gameLines} current game lines · ${row.rosterMatches}/${row.players} players with a recent roster match · ${row.playersWithHistory} with sourced history`+(row.listed?'':' · no quotes from this book');list.append(item);}
   target.append(list);
  }
 }catch(e){if(target.isConnected&&l===league&&b===sportsbook)target.textContent=e.message;}
}
async function feedStatus(){try{const s=await api('data-status');const text=`Automatic updates every ${s.scheduledIntervalMinutes} minutes. ${s.finishedAt?'Last refresh: '+new Date(s.finishedAt).toLocaleString()+'.':'First refresh pending.'} ${s.oddsConfigured?['error','limited'].includes(s.odds?.status)?s.odds.message||'Odds coverage is limited.':'Odds provider configured.':'Live odds need the owner’s provider key; saved quotes retain their original timestamps.'}`;if($('#feedStatus'))$('#feedStatus').textContent=text;return s;}catch{return null;}}
async function ownerStatus(){try{const s=await api('refresh-status');if($('#ownerDataStatus'))$('#ownerDataStatus').textContent=s.running?'Refresh running on the server. You can leave this page.':s.status==='error'?s.message:`${s.finishedAt?'Last refresh: '+new Date(s.finishedAt).toLocaleString()+'. ':''}${s.processed||0} box scores processed; ${s.pendingGames??'unknown'} games pending. ${s.oddsConfigured?'Odds key configured.':'Add SPORTSGAMEODDS_API_KEY as a Production secret in Vercel to enable live prices.'} ${(s.issues||[]).length} collection issue(s).`;return s;}catch(e){if($('#ownerDataStatus'))$('#ownerDataStatus').textContent=e.message;}}
async function ownerRefresh(){
 const b=$('#ownerRefresh');b.disabled=true;const requestedAt=Date.now();
 try{
  const queued=await api('refresh',{});$('#ownerDataStatus').textContent=queued.message;
  for(let i=0;i<36;i++){
   await new Promise(resolve=>setTimeout(resolve,10000));
   if(!$('#ownerDataStatus'))return;
   const state=await ownerStatus();
   if(!state)continue;
   if(!state.running&&Date.parse(state.startedAt)>=requestedAt-2000)return;
  }
  if($('#ownerDataStatus'))$('#ownerDataStatus').textContent='Refresh is still pending. Check back shortly; your saved data is retained.';
 }catch(e){toast(e.message)}finally{if(b.isConnected)b.disabled=false;}
}
function showUpdateError(error){const status=$('#feedStatus');if(status)status.textContent='Update could not finish. Previously loaded data is still shown; check each price timestamp. '+error.message;}
const refreshVisible=createRefreshTask(async()=>{
 if(document.hidden)return;
 if($('#daily')){
  await feedStatus();
  const editing=region=>region&&(isEditing(region)||region.getAttribute('aria-busy')==='true');
  const jobs=[];
  if(dailyView==='shortlist'&&!$('#loadPicks')?.disabled)jobs.push(loadPicks(false,true));
  if(dailyView==='markets'&&!editing($('#dailyMarketCoverage')))jobs.push(loadMarketCoverage(true,true));
  if(dailyView==='games'&&!editing($('#dailyGameCoverage')))jobs.push(loadGameMarkets(true));
  await Promise.allSettled(jobs);
 }
 if($('#ownerRefresh'))await ownerStatus();
 await loadBillingReview();
});
setInterval(()=>void refreshVisible(),60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshVisible();});
function bindAuth(){let signup=false;const set=value=>{signup=value;$('#authSubmit').textContent=value?'Create account →':'Sign in →';$('#signInTab').classList.toggle('active',!value);$('#signUpTab').classList.toggle('active',value);$('#signInTab').setAttribute('aria-pressed',String(!value));$('#signUpTab').setAttribute('aria-pressed',String(value));$('#password').autocomplete=value?'new-password':'current-password'};set(new URLSearchParams(location.search).get('mode')==='signup');$('#signInTab').onclick=()=>set(false);$('#signUpTab').onclick=()=>set(true);$('#authForm').onsubmit=async e=>{e.preventDefault();$('#authSubmit').disabled=true;try{const r=await api(signup?'auth/signup':'auth/login',{email:$('#email').value,password:$('#password').value});$('#authStatus').textContent=r.message;if(r.signedIn)location.href=authDestination(location.search);}catch(e){$('#authStatus').textContent=e.message}finally{$('#authSubmit').disabled=false}}}
function bindResetPassword(){const button=$('#resetPassword');if(!button)return;button.onclick=async()=>{const email=$('#email')?.value?.trim();if(!email){$('#resetStatus').textContent='Enter your account email address above first.';$('#email')?.focus();return;}button.disabled=true;$('#resetStatus').textContent='Requesting a reset email…';try{const r=await api('auth/reset',{email});$('#resetStatus').textContent=r.message;}catch(error){$('#resetStatus').textContent=error.message;}finally{button.disabled=false;}};}
function bindRecoveryCompletion(){
 const form=$('#recoveryForm');if(!form)return;
 const hash=new URLSearchParams(location.hash.slice(1));const token=hash.get('access_token'),type=hash.get('type');
 if(type!=='recovery'||!token)return;
 history.replaceState(null,'',location.pathname+location.search);
 $('#authForm').hidden=true;
 document.querySelector('.authRecovery').hidden=true;
 form.hidden=false;
 form.onsubmit=async event=>{
  event.preventDefault();
  const password=$('#recoveryPassword').value;
  if(password!==$('#recoveryConfirm').value){$('#recoveryStatus').textContent='Passwords do not match.';return;}
  $('#recoverySubmit').disabled=true;
  try{
   const result=await api('auth/password-update',{token,password});
   $('#recoveryStatus').textContent=result.message;
   form.reset();form.hidden=true;$('#authForm').hidden=false;document.querySelector('.authRecovery').hidden=false;
   $('#password').focus();
  }catch(error){$('#recoveryStatus').textContent=error.message;}
  finally{$('#recoverySubmit').disabled=false;}
 };
}
function bindAccessCode(){const form=$('#accessCodeForm');form.onsubmit=async event=>{event.preventDefault();const button=$('#redeemCode'),input=$('#accessCode'),status=$('#accessCodeStatus');button.disabled=true;status.textContent='Checking your access code…';try{const result=await api('access/redeem',{code:input.value});input.value='';status.textContent=result.message;access=await api('session');if(!access.pro)throw Error('Access was saved. Reload your account to check the latest status.');render();$('#accessCodeStatus').textContent=result.message;$('#codeResearchLink').hidden=false;}catch(error){if($('#accessCodeStatus'))$('#accessCodeStatus').textContent=error.message;}finally{if($('#redeemCode'))$('#redeemCode').disabled=false;}};}
async function loadBillingReview(){if(!$('#billingReview'))return;try{const r=await api('billing/review');if(!$('#billingReview'))return;$('#billingReview').innerHTML=r.events.length?r.events.map(e=>`<article class="billingReviewEvent"><b>${esc(e.type)}</b><p>${esc(e.created_at)} · ${e.livemode?'Live':'Sandbox'}</p><p>${esc(e.result)} ${(e.subscription_ids||[]).map(esc).join(', ')}</p><button class="subtle" data-billing-reviewed="${esc(e.id)}">Mark reviewed</button></article>`).join(''):'No billing events need review.';document.querySelectorAll('[data-billing-reviewed]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api('billing/review',{id:b.dataset.billingReviewed});void loadBillingReview();}catch(e){toast(e.message);b.disabled=false;}});}catch(e){if($('#billingReview'))$('#billingReview').textContent=e.message;}}
async function loadBilling(){try{const r=await api('billing/config?verify=1');if($('#billingStatus'))$('#billingStatus').textContent=r.message;if($('#sandboxCheckout'))$('#sandboxCheckout').hidden=!(r.ready&&r.mode==='test'&&!access.subscriptionActive&&!access.owner);if($('#checkout')){$('#checkout').disabled=!r.ready;$('#checkout').textContent=r.ready?(r.mode==='test'?(access.user?'Open Stripe test checkout':'Sign in for Stripe test checkout'):(access.user?'Continue to Stripe':'Sign in to subscribe')):'Checkout opens soon';}}catch(error){if($('#billingStatus'))$('#billingStatus').textContent=error.message||'Payment availability could not be checked. Please try again later.';if($('#checkout')){$('#checkout').disabled=true;$('#checkout').textContent='Checkout unavailable';}}}
async function billing(action){if(action==='checkout'&&!access.user){location.href='/login?next=pricing';return;}try{const r=await api('billing/'+action,{});const u=new URL(r.url);if(u.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(u.hostname))throw Error('Unexpected checkout destination.');location.href=u.href;}catch(e){toast(e.message)}}
async function checkCheckoutConfirmation(){if(location.pathname!=='/account'||new URLSearchParams(location.search).get('checkout')!=='success')return;for(let attempt=0;attempt<12;attempt++){try{const latest=await api('session');const changed=latest.subscriptionActive&&!access.subscriptionActive;access=latest;if(changed)render();if(!$('#checkoutStatus'))return;$('#checkoutStatus').hidden=false;$('#checkoutStatus').textContent=latest.subscriptionActive?'Subscription confirmed. Your research access is ready.':'Waiting for Stripe’s secure payment confirmation. This page cannot grant access by itself.';if(latest.subscriptionActive)return;}catch{}await new Promise(r=>setTimeout(r,5000));}if($('#checkoutStatus'))$('#checkoutStatus').textContent='Payment confirmation is still pending. Check Account & billing again shortly; do not pay a second time.';}
bindNavigation(document);
render();
try{access=await api('session');if(access.user)$('#accountLink').textContent='My account ↗';$('#accountLink').href=access.user?'/account':'/login';if(['/account','/research'].includes(location.pathname))render();}catch{}void checkCheckoutConfirmation();

async function bindLivePurchase(){
 const button=$('#livePurchase'),status=$('#livePurchaseStatus');
 const id=new URLSearchParams(location.search).get('purchase_session');
 try{
  const config=await api('billing/assignment');
  button.disabled=!config.ready;
  status.textContent=config.ready?'Live payment. Total $1.00 USD.':'Finish live Stripe activation and configure the live key and webhook.';
  if(id){
   button.disabled=true;
   const receipt=await api('billing/assignment?session='+encodeURIComponent(id));
   status.textContent=receipt.paid?'Stripe confirmed your $1 live payment. Save the successful transaction from your Stripe Dashboard for Canvas.':'Stripe has not confirmed this payment yet. Reload Account to check again.';
  }
 }catch(error){status.textContent=error.message;}
 button.onclick=async()=>{
  button.disabled=true;
  try{
   const result=await api('billing/assignment',{});
   const destination=new URL(result.url);
   if(destination.protocol!=='https:'||destination.hostname!=='checkout.stripe.com')throw Error('Unexpected checkout destination.');
   location.href=destination.href;
  }catch(error){status.textContent=error.message;button.disabled=false;}
 };
}
