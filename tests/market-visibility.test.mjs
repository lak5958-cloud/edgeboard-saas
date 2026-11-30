import test from 'node:test';
import assert from 'node:assert/strict';
import {isDefensiveMarket,showPlayerMarket,readDefensePreference,saveDefensePreference,defensePreferenceKey} from '../public/market-visibility.mjs';
import {availablePickMarkets} from '../lib/pick-markets.mjs';
import {publicDailyPicks} from '../lib/daily-picks.mjs';
import {picksPage,pageView} from '../public/views.mjs';
const now=new Date('2026-11-02T20:00Z'),game={league:'NFL',eventID:'qa',game:'A @ B',away:'A',home:'B',start:'2026-11-03T01:00Z',status:'Upcoming'};
const quote=(player,stat,patch={})=>({league:'NFL',eventID:'qa',game:game.game,kind:'Player Prop',player,playerID:player,stat,periodID:'game',side:'over',line:1.5,odds:-110,book:'draftkings',asOf:now.toISOString(),available:true,...patch});
test('NFL defense filter preserves QB interceptions, kickers and every NBA market',()=>{
 for(const stat of ['defense_sacks','defense_assistedTackles','defense_combinedTackles','defense_soloTackles','defense_interceptions','forced_fumbles'])assert.equal(isDefensiveMarket(quote('Defender',stat)),true);
 for(const stat of ['passing_interceptions','passing_yards','receiving_yards','touchdowns','fieldGoals_made'])assert.equal(showPlayerMarket(quote('Offense',stat)),true);
 assert.equal(showPlayerMarket(quote('Defender','touchdowns'),{position:'CB'}),false);
 assert.equal(showPlayerMarket(quote('Defender','touchdowns'),{position:'CB'},'false'),false);
 assert.equal(showPlayerMarket(quote('Defender','touchdowns'),{position:'CB'},'true'),true);
 assert.equal(isDefensiveMarket(quote('NBA player','blocks',{league:'NBA'}),{position:'C'}),false);
 assert.equal(isDefensiveMarket(quote('Team','defense_sacks',{kind:'Team Total'})),false);
});
test('opt-in defense restores exact offered lines without changing the source board',()=>{
 const profiles=[{league:'NFL',subject:'Defender',id:'1',position:'CB',team:'A',currentTeamID:'A'}];
 const live={games:[game],quotes:[quote('Quarterback','passing_interceptions'),quote('Receiver','receiving_yards'),quote('Defender','defense_sacks'),quote('Defender','touchdowns'),quote('Kicker','fieldGoals_made')]};
 const before=JSON.stringify(live),off=availablePickMarkets(live,profiles,{league:'NFL'},now),on=availablePickMarkets(live,profiles,{league:'NFL',includeDefensive:'true'},now);
 assert.equal(off.totalPlayers,3);assert.equal(off.defensiveHidden,2);assert.equal(on.totalPlayers,4);assert.equal(on.totalQuotes,5);
 assert(!off.players.some(p=>p.name==='Defender'));
 const defender=on.players.find(p=>p.name==='Defender');
 const selected=availablePickMarkets(live,profiles,{league:'NFL',includeDefensive:true,playerKey:defender.key},now);
 assert.deepEqual(selected.offers.map(q=>[q.stat,q.line,q.odds]),[['defense_sacks',1.5,-110],['touchdowns',1.5,-110]]);
 assert.throws(()=>availablePickMarkets(live,profiles,{league:'NFL',playerKey:defender.key},now),/Choose another player/);
 assert.equal(JSON.stringify(live),before);
});
test('public shortlist visibility does not mutate archived forecasts or promote a Pass',()=>{
 const entries=[quote('Defender','defense_sacks'),quote('Receiver','receiving_yards')].map(q=>({quote:q,game,label:'PASS',experimentalProbability:.8}));
 const report={byBook:{draftkings:{leagues:{NFL:{watchlist:entries,picks:[]}}}}};const frozen=JSON.stringify(report);
 assert.equal(publicDailyPicks(report,'NFL',now).watchlist.length,1);
 const all=publicDailyPicks(report,'NFL',now,'draftkings',{includeDefensive:true});assert.equal(all.watchlist.length,2);assert.equal(all.picks.length,0);assert(all.watchlist.every(p=>p.label==='PASS'));
 assert.equal(publicDailyPicks(report,'NFL',now,'fanduel',{includeDefensive:true}).watchlist.length,0);
 assert.equal(JSON.stringify(report),frozen);
});
test('preference defaults off, persists an explicit choice, and survives blocked browser storage',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 assert.equal(readDefensePreference(storage),false);saveDefensePreference(storage,true);assert.equal(data.get(defensePreferenceKey),'true');assert.equal(readDefensePreference(storage),true);
 saveDefensePreference(storage,false);assert.equal(readDefensePreference(storage),false);
 const blocked=()=>{throw Error('Browser storage disabled');};assert.equal(readDefensePreference(blocked),false);assert.doesNotThrow(()=>saveDefensePreference(blocked,true));
});
test('daily defense control appears on NFL only; corrected home portrait uses ESPN Chase identity',()=>{
 assert.match(picksPage('NFL'),/role="switch" id="includeDefensive"/);assert.doesNotMatch(picksPage('NBA'),/id="includeDefensive"/);
 const home=pageView('/','NFL',{pro:false});assert.match(home,/id=4362628/);assert.doesNotMatch(home,/id=4426354/);
});

test('direct Research link gates guests and free accounts before loading protected data',async()=>{
 const {startResearch}=await import('../public/console/access-gate.mjs');
 for(const access of [{pro:false,user:null},{pro:false,user:{id:'free'}}]){
  let loaded=0,enabled=0,gate='';
  assert.equal(await startResearch({session:async()=>access,showGate:html=>{gate=html;},enable:()=>enabled++,load:async()=>loaded++}),false);
  assert.equal(loaded,0);assert.equal(enabled,0);assert.match(gate,access.user?/Manage access/:/Sign in/);assert.match(gate,/target="_top"/);
 }
 let loaded=0,enabled=0;
 assert.equal(await startResearch({session:async()=>({pro:true,owner:false}),showGate:()=>assert.fail('Pro should open'),enable:access=>{assert.equal(access.owner,false);enabled++;},load:async()=>loaded++}),true);
 assert.equal(loaded,1);assert.equal(enabled,1);
 await assert.rejects(startResearch({session:async()=>{throw Error('Session unavailable');},load:async()=>assert.fail('No protected request on session failure')}),/Session unavailable/);
});
