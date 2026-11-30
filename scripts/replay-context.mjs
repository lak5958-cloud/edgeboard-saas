import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {reconstructContext} from '../lib/historical-context-replay.mjs';
import {modelLab} from '../public/console/model-lab.mjs';
import {reconstructInjuryContext} from '../lib/nba-injury-archive.mjs';

const [auditDirectory,contextFile,evaluationFrom,injuryFile]=process.argv.slice(2);
if(!auditDirectory||!contextFile||!/^\d{4}-\d{2}-\d{2}$/.test(evaluationFrom||''))throw Error('Usage: node scripts/replay-context.mjs audit-directory context.json YYYY-MM-DD');
const read=f=>JSON.parse(readFileSync(f,'utf8'));
const audits=readdirSync(auditDirectory).filter(f=>/^audit-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().map(f=>read(path.join(auditDirectory,f)));
const source=read(contextFile),context=source.context||source;
const teamRows=[...(context.matchupGames||context.games||[]),...(context.defenseGames||[])];
if(!audits.length||!teamRows.length)throw Error('Nonempty saved audits and sourced team history are required.');
const original=modelLab(audits,{holdoutFrom:evaluationFrom});
const summarize=report=>({selections:report.selections,games:report.games,available:report.available,variants:report.variants.filter(v=>['calibration','defense','pace','injury','combined'].includes(v.id)).map(({id,selections,games,candidateBrier,pairedCalibrationBrier,activeBrier,training})=>({id,selections,games,candidateBrier,pairedCalibrationBrier,activeBrier,training}))});
const runs=[true,false].map(observedBefore=>{
 const replay=reconstructContext(audits,teamRows,{observedBefore});
 const injuries=injuryFile?reconstructInjuryContext(replay.audits,read(injuryFile)):null;
 return {mode:observedBefore?'observed-before-forecast':'earlier-game-dates-only',coverage:replay.coverage,injuryCoverage:injuries?.coverage||null,method:replay.method,...summarize(modelLab(injuries?.audits||replay.audits,{holdoutFrom:evaluationFrom}))};
});
console.log(JSON.stringify({status:'reconstructed-research-only',evaluationFrom,evaluationWindowStatus:'A chronological comparison window, not a new untouched holdout if its outcomes were inspected in earlier reviews.',original:summarize(original),runs,limitations:['No live forecasts or model coefficients are changed.','Target final statistics are never used as model inputs.','Date-only inputs may include later corrections and do not prove pregame availability.','Team allowances are not position-specific player defense.','No injury effects or missing historical prices are fabricated.']},null,2));
