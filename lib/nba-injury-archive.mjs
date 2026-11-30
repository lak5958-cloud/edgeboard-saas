const teams={'Atlanta Hawks':'ATL','Boston Celtics':'BOS','Brooklyn Nets':'BKN','Charlotte Hornets':'CHA','Chicago Bulls':'CHI','Cleveland Cavaliers':'CLE','Dallas Mavericks':'DAL','Denver Nuggets':'DEN','Detroit Pistons':'DET','Golden State Warriors':'GSW','Houston Rockets':'HOU','Indiana Pacers':'IND','LA Clippers':'LAC','Los Angeles Clippers':'LAC','Los Angeles Lakers':'LAL','Memphis Grizzlies':'MEM','Miami Heat':'MIA','Milwaukee Bucks':'MIL','Minnesota Timberwolves':'MIN','New Orleans Pelicans':'NOP','New York Knicks':'NYK','Oklahoma City Thunder':'OKC','Orlando Magic':'ORL','Philadelphia 76ers':'PHI','Phoenix Suns':'PHX','Portland Trail Blazers':'POR','Sacramento Kings':'SAC','San Antonio Spurs':'SAS','Toronto Raptors':'TOR','Utah Jazz':'UTA','Washington Wizards':'WAS'};
import {sameName} from './insights.mjs';
import {teamCode} from './rosters.mjs';
const parts=date=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
function easternISO(year,month,day,hour,minute){
 for(const offset of [4,5]){
  const date=new Date(Date.UTC(year,month-1,day,hour+offset,minute)),p=parts(date);
  if(+p.year===year&&+p.month===month&&+p.day===day&&+p.hour===hour&&+p.minute===minute)return date.toISOString();
 }
 throw Error('Invalid Eastern report time.');
}
export function injuryReportSlot(cutoff){
 const at=Date.parse(cutoff);if(!Number.isFinite(at))throw Error('Valid cutoff required.');
 const p=parts(new Date(at-60000)),hour=+p.hour,minute=Math.floor(+p.minute/15)*15,day=`${p.year}-${p.month}-${p.day}`;
 const time=`${String(hour%12||12).padStart(2,'0')}_${String(minute).padStart(2,'0')}${hour<12?'AM':'PM'}`;
 return {url:`https://ak-static.cms.nba.com/referee/injury/Injury-Report_${day}_${time}.pdf`,reportedAt:easternISO(+p.year,+p.month,+p.day,hour,minute)};
}
export function parseInjuryReport(text,{url,reportedAt}){
 const expected=injuryReportSlot(new Date(Date.parse(reportedAt)+60000).toISOString());
 if(expected.url!==url)throw Error('Report URL and declared timestamp disagree.');
 const header=text.match(/Injury Report:\s*(\d{2})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2})\s*(AM|PM)/);
 if(!header)throw Error('Official report timestamp missing.');
 const [,month,day,year,hour,minute,ampm]=header;
 const actual=easternISO(2000+Number(year),+month,+day,+hour%12+(ampm==='PM'?12:0),+minute);
 if(actual!==reportedAt)throw Error('PDF header timestamp does not match its URL.');
 const rows=[],unsubmitted=[];let gameDate=null,matchup=null,team=null,last=null,unparsed=0;
 for(const line of text.split(/[\r\n\f]+/)){
  if(/Injury Report:|Game Date|Page \d+ of/.test(line))continue;
  const date=line.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/),game=line.match(/\b([A-Z]{2,3}@[A-Z]{2,3})\b/);
  if(date)gameDate=`${date[3]}-${date[1]}-${date[2]}`;
  if(game){matchup=game[1];team=null;last=null;}
  const columns=line.trim().split(/\s{2,}/),named=columns.find(c=>teams[c]);
  if(named){team=teams[named];last=null;}
  if(/NOT YET SUBMITTED/.test(line)){if(team&&gameDate&&matchup)unsubmitted.push({team,gameDate,matchup});last=null;continue;}
  const status=columns.findIndex(c=>/^(Available|Probable|Questionable|Doubtful|Out)$/.test(c));
  if(status>=0){
   const player=columns[status-1];
   if(!gameDate||!matchup||!team||!matchup.split('@').includes(team)||!player?.includes(',')){unparsed++;last=null;continue;}
   last={league:'NBA',gameDate,matchup,team,player,status:columns[status],reason:columns.slice(status+1).join(' '),reportedAt,source:url};rows.push(last);
  }else if(last&&line.trim()&&!date&&!game&&!named){last.reason+=' '+line.trim();}
 }
 if(unparsed||!rows.length)throw Error(`Unsafe report parse: ${unparsed} unmatched player rows; ${rows.length} parsed.`);
 return {reportedAt,source:url,rows,unsubmitted,method:'Listed statuses only. Missing names do not imply health. G League and other absence reasons are preserved.'};
}

export function reconstructInjuryContext(audits,archive){
 const coverage={joined:0,listedOwnStatus:0,missingOrStale:0};
 const reconstructed=audits.map(audit=>({...audit,results:(audit.results||[]).map(original=>{
  const row=structuredClone(original),roster=row.pregameContext?.roster,opponent=row.researchCandidates?.reconstruction?.opponent;
  if(row.league!=='NBA'||!roster?.team||!opponent)return row;
  const at=Date.parse(row.frozenAt),team=teamCode(roster.team,'NBA'),other=teamCode(opponent,'NBA');
  const matches=r=>r.gameDate===audit.day&&teamCode(r.team,'NBA')===team&&r.matchup?.split('@').some(t=>teamCode(t,'NBA')===other);
  const reports=(archive.reports||[]).filter(report=>{
   const reported=Date.parse(report.reportedAt);
   return /^https:\/\/ak-static\.cms\.nba\.com\/referee\/injury\//.test(report.source||'')&&Number.isFinite(reported)&&reported<=at&&at-reported<=2*60*60*1000&&(report.rows||[]).some(matches)&&!(report.unsubmitted||[]).some(matches);
  }).sort((a,b)=>Date.parse(b.reportedAt)-Date.parse(a.reportedAt));
  if(!reports.length){coverage.missingOrStale++;return row;}
  const report=reports[0],entries=report.rows.filter(matches),subject=r=>{const [last,...first]=r.player.split(',');return [...first,last].join(' ').trim();};
  const own=entries.filter(r=>sameName(subject(r),row.player));
  if(own.length>1){coverage.missingOrStale++;return row;}
  const convert=r=>({subject:subject(r),status:r.status,reason:r.reason,reportedAt:report.reportedAt,url:report.source,fresh:true,reconstructedFromArchive:true});
  const context={...row.pregameContext,reconstruction:{source:report.source,reportedAt:report.reportedAt,retrievedAt:archive.retrievedAt,method:'Retrospective join of listed statuses by frozen team, opponent, Eastern game date and exact normalized player name. Missing own status is not filled.'}};
  if(!context.availability?.fresh&&own.length){context.availability=convert(own[0]);coverage.listedOwnStatus++;}
  // Exclude G League assignments from the injury experiment, retaining the raw archive.
  context.teammateReports=entries.filter(r=>!sameName(subject(r),row.player)&&/^Injury\/Illness/i.test(r.reason)).map(convert);
  row.pregameContext=context;coverage.joined++;return row;
 })}));
 return {audits:reconstructed,coverage};
}
