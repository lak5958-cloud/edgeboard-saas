import {candidateForecasts} from './research-candidates.mjs';
import {teamCode} from './rosters.mjs';

// Offline only. Neither the input audits nor the immutable forecast ledger is mutated.
export function reconstructContext(audits,teamRows,{observedBefore=true,createdAt=new Date().toISOString()}={}){
 const coverage={rows:0,joined:0,missingIdentity:0,missingFixture:0,addedDefense:0,addedPace:0,lateOrUndatedInputs:0};
 const results=audits.map(audit=>({...audit,results:(audit.results||[]).map(original=>{
  const row=structuredClone(original);coverage.rows++;
  const roster=row.pregameContext?.roster,at=Date.parse(row.frozenAt),rosterAt=Date.parse(roster?.asOf);
  if(!row.athleteID||!roster?.teamID||!roster?.team||!Number.isFinite(at)||!Number.isFinite(rosterAt)||rosterAt>at||(row.periodID||'game')!=='game'){
   coverage.missingIdentity++;return row;
  }
  const cutoffDay=new Date(at).toISOString().slice(0,10),nextDay=new Date(Date.parse(cutoffDay)+86400000).toISOString().slice(0,10);
  const matches=teamRows.filter(g=>g.league===row.league&&String(g.gameID)===String(row.gameID)&&[cutoffDay,nextDay].includes(g.date)&&(!g.start||Date.parse(g.start)>at)&&String(g.teamID)===String(roster.teamID)&&teamCode(g.team,g.league)===teamCode(roster.team,g.league)&&g.opponent&&/^https:\/\//.test(g.source||'')&&g.seasonType==='regular');
  const signatures=new Set(matches.map(g=>JSON.stringify([teamCode(g.opponent,g.league),g.seasonYear])));
  if(signatures.size!==1){coverage.missingFixture++;return row;}
  coverage.joined++;
  const target=matches[0],prior=teamRows.filter(g=>{
   if(g.league!==row.league||g.seasonYear!==target.seasonYear||g.date>=cutoffDay)return false;
   const known=Date.parse(g.firstVerifiedAt||g.observedAt),latest=Date.parse(g.observedAt||g.firstVerifiedAt);
   // A first-seen timestamp alone does not certify a value revised after capture.
   if(!Number.isFinite(known)||!Number.isFinite(latest)||known>at||latest>at){coverage.lateOrUndatedInputs++;return !observedBefore;}
   return true;
  });
  const quote={...row,playerID:row.athleteID};
  // This synthetic start is only an adapter to calculate earlier-date features.
  // Actual pregame eligibility comes from the source audit, not this timestamp.
  const candidate=candidateForecasts(quote,{profile:{id:row.athleteID,currentTeamID:roster.teamID,team:roster.team},currentYear:target.seasonYear,rows:[]},
   {eventID:row.eventID,start:new Date(at+1).toISOString(),home:roster.team,away:target.opponent},{matchupGames:prior},new Date(at));
  const existing=row.researchCandidates?.features||{},added={};
  for(const key of ['defenseAllowed','defensiveRating','pace'])if(!existing[key]&&candidate.features[key])added[key]=candidate.features[key];
  coverage.addedDefense+=Number(!!added.defenseAllowed);coverage.addedPace+=Number(!!added.pace);
  row.researchCandidates={...row.researchCandidates,features:{...existing,...added},reconstruction:{createdAt,opponent:target.opponent,mode:observedBefore?'observed-before-forecast':'earlier-game-dates-only',addedFeatures:Object.keys(added),sources:candidate.sources}};
  return row;
 })}));
 return {audits:results,coverage,status:'reconstructed-research-only',pointInTimeInputsRequired:observedBefore,
  method:'Uses frozen player/team identity and the verified target fixture to identify the opponent. Only earlier regular-season games enter numerical features. Frozen features are retained; missing defense and pace can be reconstructed. Date-only mode does not certify publication or observation before the forecast. No historical injury status is inferred.'};
}
