import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {freezeResearchModels,evaluateFrozenModels} from '../public/console/model-lab.mjs';

const [mode,directory,manifestFile]=process.argv.slice(2);
if(!['freeze','evaluate'].includes(mode)||!directory||!manifestFile)throw Error('Usage: node scripts/prospective-evaluation.mjs freeze|evaluate saved-audit-directory manifest.json');
const files=readdirSync(directory).filter(f=>/^audit-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort(),bytes=files.map(f=>readFileSync(path.join(directory,f),'utf8'));
const audits=bytes.map(b=>JSON.parse(b));
if(!audits.length)throw Error('Saved graded audits are required.');
if(mode==='freeze'){
 const manifest=freezeResearchModels(audits,{version:'edgeboard-context-prospective-dec2026-v1',cutoff:'2026-12-01T05:00:00.000Z',evaluationFrom:'2026-12-01',evaluationThrough:'2026-12-14'});
 const sourceHash=createHash('sha256');files.forEach((f,i)=>sourceHash.update(f+'\0'+bytes[i]+'\0'));
 manifest.sourceAuditsSha256=sourceHash.digest('hex');
 // Existing protocols cannot be silently overwritten by rerunning the command.
 writeFileSync(manifestFile,JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({manifestFile,version:manifest.version,training:manifest.training,eligibleFits:manifest.fits.filter(f=>f.trained.eligible).map(f=>({league:f.league,family:f.family,strategy:f.strategy}))},null,2));
}else{
 const manifestBytes=readFileSync(manifestFile),manifest=JSON.parse(manifestBytes);
 console.log(JSON.stringify({...evaluateFrozenModels(audits,manifest),manifestSha256:createHash('sha256').update(manifestBytes).digest('hex')},null,2));
}
