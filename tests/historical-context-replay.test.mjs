import test from 'node:test';
import assert from 'node:assert/strict';
import {allowanceTotal} from '../lib/allowance-total.mjs';
import {candidateForecasts} from '../lib/research-candidates.mjs';
import {reconstructContext} from '../lib/historical-context-replay.mjs';
import {injuryReportSlot,parseInjuryReport,reconstructInjuryContext} from '../lib/nba-injury-archive.mjs';

const history=Array.from({length:12},(_,i)=>({league:'NBA',seasonType:'regular',seasonYear:2026,gameID:'prior'+i,teamID:i<4?'NY':'other',team:i<4?'NY':'BKN',opponent:'BOS',date:'2026-11-10',allowed:{points:110,assists:25},pace:100,source:'https://example.com/'+i,firstVerifiedAt:'2026-11-11T12:00:00Z'}));
const fixture={league:'NBA',seasonType:'regular',seasonYear:2026,gameID:'target',teamID:'2',team:'BOS',opponent:'NY',date:'2026-11-21',start:'2026-11-21T00:30:00Z',source:'https://example.com/target',allowed:{points:999,assists:999}};
const row={league:'NBA',athleteID:'a',eventID:'event',gameID:'target',frozenAt:'2026-11-20T22:00:00Z',periodID:'game',stat:'points+assists',side:'over',line:20.5,pregameContext:{roster:{team:'BOS',teamID:'2',asOf:'2026-11-20T21:00:00Z'}},researchCandidates:{features:{usage:{ratio:1.1}}}};
const audits=[{day:'2026-11-20',results:[row]}];
test('combined defense totals require all components and preserve genuine zero',()=>{
 assert.equal(allowanceTotal({points:110,assists:25},'points+assists'),135);
 assert.equal(allowanceTotal({points:110},'points+assists'),null);
 assert.equal(allowanceTotal({steals:0,blocks:0},'steals+blocks'),0);
 assert.equal(allowanceTotal({points:110,assists:'25'},'points+assists'),null);
 assert.equal(allowanceTotal(110,'points'),110);
 assert.equal(allowanceTotal(110,'assists'),null);
});
test('live research candidates calculate combined team allowances from prior dates',()=>{
 const forecast=candidateForecasts({...row,playerID:'a'},{profile:{id:'a',currentTeamID:'2',team:'BOS'},currentYear:2026,rows:[]},{eventID:'event',home:'BOS',away:'NY',start:fixture.start},{matchupGames:history},new Date(row.frozenAt));
 assert.equal(forecast.features.defenseAllowed.mean,135);
 assert.equal(forecast.features.defenseAllowed.ratio,1);
});
test('reconstruction preserves frozen inputs and excludes target and later game totals',()=>{
 const before=structuredClone(audits),all=[...history,fixture],options={createdAt:'2026-11-30T19:00:00Z'},replay=reconstructContext(audits,all,options);
 assert.deepEqual(audits,before);
 assert.equal(replay.coverage.joined,1);
 assert.equal(replay.audits[0].results[0].researchCandidates.features.defenseAllowed.mean,135);
 assert.deepEqual(replay.audits[0].results[0].researchCandidates.features.usage,{ratio:1.1});
 assert.deepEqual(reconstructContext(audits,[...all,{...history[0],gameID:'future',date:'2026-11-22',allowed:{points:999}}],options).audits,replay.audits);
});
test('strict reconstruction rejects late input observations and date-only mode declares its limitation',()=>{
 const late=[...history.map(g=>({...g,firstVerifiedAt:'2026-11-30T12:00Z'})),fixture];
 assert.equal(reconstructContext(audits,late).coverage.addedDefense,0);
 assert.equal(reconstructContext(audits,[...history.map(g=>({...g,observedAt:'2026-11-30T12:00Z'})),fixture]).coverage.addedDefense,0);
 const exploratory=reconstructContext(audits,late,{observedBefore:false});
 assert.equal(exploratory.coverage.addedDefense,1);
 assert.equal(exploratory.audits[0].results[0].researchCandidates.reconstruction.mode,'earlier-game-dates-only');
});
test('conflicting opponent identities and late roster identities block reconstruction',()=>{
 assert.equal(reconstructContext(audits,[...history,fixture,{...fixture,opponent:'LAL'}]).coverage.joined,0);
 const late=structuredClone(audits);late[0].results[0].pregameContext.roster.asOf='2026-12-01T00:00Z';
 assert.equal(reconstructContext(late,[...history,fixture]).coverage.joined,0);
});
test('archive slots precede capture and handle daylight saving time',()=>{
 assert.equal(injuryReportSlot('2026-11-25T22:00:51Z').reportedAt,'2026-11-25T21:45:00.000Z');
 assert.equal(injuryReportSlot('2026-10-25T21:17:00Z').reportedAt,'2026-10-25T21:15:00.000Z');
 assert.match(injuryReportSlot('2026-10-25T21:17:00Z').url,/_05_15PM.pdf$/);
});
test('official injury parser verifies header time, preserves reasons and never calls missing players healthy',()=>{
 const slot={url:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-11-25_05_00PM.pdf',reportedAt:'2026-11-25T22:00:00.000Z'};
 const text='Injury Report: 11/25/26 05:00 PM\nGame Date  Game Time  Matchup  Team  Player Name  Current Status  Reason\n11/25/2026  07:00 (ET)  BOS@NYK  Boston Celtics  Brown, Jaylen  Out  Injury/Illness - Ankle\n  Smith, Test  Out  G League - Two-Way\n  New York Knicks  NOT YET SUBMITTED';
 const parsed=parseInjuryReport(text,slot);
 assert.equal(parsed.rows.length,2);
 assert.equal(parsed.rows[1].reason,'G League - Two-Way');
 assert.equal(parsed.unsubmitted[0].team,'NYK');
 assert.throws(()=>parseInjuryReport(text.replace('05:00 PM','06:00 PM'),slot),/timestamp/);
});
test('historical injury joins reject future reports, exclude G League from injury counts and preserve missing own status',()=>{
 const input=reconstructContext(audits,[...history,fixture]).audits;
 input[0].results[0].player='Jaylen Brown';
 const report={reportedAt:'2026-11-20T21:45:00Z',source:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-11-20_04_45PM.pdf',unsubmitted:[],rows:[
  {gameDate:'2026-11-20',team:'BOS',matchup:'BOS@NYK',player:'Tatum, Jayson',status:'Out',reason:'Injury/Illness - Achilles'},
  {gameDate:'2026-11-20',team:'BOS',matchup:'BOS@NYK',player:'Smith, Test',status:'Out',reason:'G League - Two-Way'}
 ]};
 const result=reconstructInjuryContext(input,{reports:[report]});
 assert.equal(result.coverage.joined,1);
 assert.equal(result.audits[0].results[0].pregameContext.availability,undefined);
 assert.equal(result.audits[0].results[0].pregameContext.teammateReports.length,1);
 assert.equal(input[0].results[0].pregameContext.teammateReports,undefined);
 assert.equal(reconstructInjuryContext(input,{reports:[{...report,reportedAt:'2026-11-20T23:00:00Z'}]}).coverage.joined,0);
 assert.equal(reconstructInjuryContext(input,{reports:[{...report,unsubmitted:[report.rows[0]]}]}).coverage.joined,0);
});
