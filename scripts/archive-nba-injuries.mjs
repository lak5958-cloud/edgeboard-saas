// Offline archive: no odds API, credentials, live-model writes or Supabase uploads.
// Requires Poppler's pdftotext on PATH. Existing reports are reused without a network call.
import {readFileSync,readdirSync,mkdirSync,existsSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {injuryReportSlot,parseInjuryReport} from '../lib/nba-injury-archive.mjs';

const [directory,output]=process.argv.slice(2);
if(!directory||!output)throw Error('Usage: node scripts/archive-nba-injuries.mjs saved-audit-directory output-directory');
mkdirSync(output,{recursive:true});
const requests=new Map();
for(const f of readdirSync(directory).filter(f=>/^audit-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()){
 const audit=JSON.parse(readFileSync(path.join(directory,f),'utf8'));
 const captures=(audit.results||[]).filter(r=>r.league==='NBA').map(r=>Date.parse(r.frozenAt)).filter(Number.isFinite);
 if(!captures.length)continue;
 const slot=injuryReportSlot(new Date(Math.min(...captures)).toISOString());requests.set(slot.url,slot);
}
const manifest={version:1,status:'reconstructed-source-archive',retrievedAt:new Date().toISOString(),reports:[],gaps:[]};
for(const slot of requests.values()){
 try{
  const file=path.join(output,new URL(slot.url).pathname.split('/').at(-1));
  if(!existsSync(file)){
   const response=await fetch(slot.url,{signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw Error(`HTTP ${response.status}`);
   const bytes=Buffer.from(await response.arrayBuffer());
   if(!bytes.subarray(0,5).equals(Buffer.from('%PDF-'))||bytes.length>5*1024*1024)throw Error('Invalid PDF response.');
   writeFileSync(file,bytes,{flag:'wx'});
  }
  const bytes=readFileSync(file),text=execFileSync('pdftotext',['-layout',file,'-'],{encoding:'utf8',maxBuffer:5*1024*1024});
  const report=parseInjuryReport(text,slot);
  manifest.reports.push({...report,sha256:createHash('sha256').update(bytes).digest('hex')});
 }catch(error){manifest.gaps.push({...slot,reason:error.message});}
 // Preserve progress after each public-source request.
 writeFileSync(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2));
}
console.log(JSON.stringify({reports:manifest.reports.length,listedRows:manifest.reports.reduce((n,r)=>n+r.rows.length,0),gaps:manifest.gaps,output:path.join(output,'manifest.json')},null,2));
