import test from 'node:test';import assert from 'node:assert/strict';import {gzipSync} from 'node:zlib';import {createHash,randomUUID} from 'node:crypto';import {decodeSnapshot,pageRows,manifestEntry} from '../lib/snapshot-pages.mjs';
const data=[{player:'Synthetic Example',value:4}],raw=Buffer.from(JSON.stringify(data)),gzip=gzipSync(raw),info={path:'imports/synthetic/evidence.players.json.gz',bytes:gzip.length,rawBytes:raw.length,sha256:createHash('sha256').update(gzip).digest('hex')};
test('compressed private snapshots round trip without changing values',()=>assert.deepEqual(decodeSnapshot(gzip,info),data));
test('corrupt compressed bytes and mismatched expanded lengths fail closed',()=>{assert.throws(()=>decodeSnapshot(Buffer.concat([gzip,Buffer.from('x')]),info),/checksum/);assert.throws(()=>decodeSnapshot(gzip,{...info,rawBytes:1}),/length/)});
test('pagination respects UTF-8 byte bounds and retains every record exactly once',()=>{const rows=Array.from({length:100},(_,i)=>({i,value:'é'.repeat(i%10+1)})),result=[];let cursor='0';do{const p=pageRows(rows,cursor,{maxRows:17,byteBudget:150});assert.ok(Buffer.byteLength(JSON.stringify(p.items))<=150);result.push(...p.items);cursor=p.next;}while(cursor);assert.deepEqual(result,rows)});
test('invalid cursors and individually oversized records cannot silently truncate data',()=>{for(const c of [-1,'x',.5,2])assert.throws(()=>pageRows([{}],c),/cursor/);assert.throws(()=>pageRows([{x:'a'.repeat(1000)}],0,{byteBudget:20}),/limit/)});
test('manifest paths cannot escape the immutable private import prefix',()=>{assert.deepEqual(manifestEntry({files:{a:info}},'a'),info);assert.equal(manifestEntry({files:{}},'absent'),null);for(const path of ['../config/key','https://foreign.example/x','imports/a/../../secret'])assert.throws(()=>manifestEntry({files:{a:{...info,path}}},'a'),/manifest/)});
test('concurrent snapshot requests share manifest/object reads and verify integrity',async()=>{
 const {snapshot}=await import('../lib/cloud.mjs'),original=globalThis.fetch,env={...process.env};process.env.SUPABASE_URL=`https://synthetic-${randomUUID()}.supabase.co`;process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-service';let calls=0;
 globalThis.fetch=async url=>{calls++;if(new URL(url).pathname.endsWith('manifest.json'))assert(new URL(url).searchParams.has('v'));return new URL(url).pathname.endsWith('manifest.json')?new Response(JSON.stringify({files:{'test.json':info}})):new Response(gzip)};
 try{assert.deepEqual(await Promise.all([snapshot('test.json',null),snapshot('test.json',null)]),[data,data]);assert.equal(calls,2)}finally{globalThis.fetch=original;for(const k of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY']){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k]}}
});
test('missing storage objects fall back, but storage permission failures remain errors',async()=>{
 const {snapshot}=await import('../lib/cloud.mjs'),original=globalThis.fetch,prior={...process.env};process.env.SUPABASE_URL=`https://synthetic-${randomUUID()}.supabase.co`;process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-service';
 try{globalThis.fetch=async()=>new Response(JSON.stringify({statusCode:'404',error:'not_found'}),{status:400});assert.deepEqual(await snapshot('absent-test.json',[]),[]);globalThis.fetch=async()=>new Response('Unauthorized',{status:403});await assert.rejects(()=>snapshot('denied-test.json',[]),/could not be read/)}finally{globalThis.fetch=original;for(const k of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY']){if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k]}}
});

test('large arrays split losslessly; every part retains integrity and exact row counts',async()=>{
 const {snapshotChunks,readSnapshotParts}=await import('../lib/snapshot-pages.mjs');
 const rows=Array.from({length:18},(_,i)=>({i,value:'é'.repeat(20)}));
 const prepared=snapshotChunks(rows,{maxBytes:250,partBytes:150});assert.equal(prepared.parts,true);
 const objects=new Map(),parts=prepared.chunks.map(({raw,rows},i)=>{assert(raw.length<=250);const bytes=gzipSync(raw),path=`imports/test/p-${i}.json.gz`;objects.set(path,bytes);return {path,bytes:bytes.length,rawBytes:raw.length,rows,sha256:createHash('sha256').update(bytes).digest('hex')};});
 const entry={format:'array-parts-v1',rows:rows.length,rawBytes:parts.reduce((n,p)=>n+p.rawBytes,0),parts};
 assert.deepEqual(manifestEntry({files:{a:entry}},'a'),entry);
 assert.deepEqual(await readSnapshotParts(entry,async path=>objects.get(path)),rows);
 await assert.rejects(readSnapshotParts(entry,async path=>path===parts[1].path?null:objects.get(path)),/missing/);
 const corrupt=new Map(objects);corrupt.set(parts[1].path,Buffer.from('bad'));
 await assert.rejects(readSnapshotParts(entry,async path=>corrupt.get(path)),/checksum/);
 for(const changed of [{...entry,rows:0},{...entry,rawBytes:1},{...entry,parts:[{...parts[0],path:'../secret'},...parts.slice(1)]}])assert.throws(()=>manifestEntry({files:{a:changed}},'a'),/manifest/);
 assert.throws(()=>snapshotChunks([{huge:'x'.repeat(300)}],{maxBytes:250}),/row exceeds/);
 assert.throws(()=>snapshotChunks({huge:'x'.repeat(300)},{maxBytes:250}),/size limit/);
});

test('multipart refresh publishes atomically, reloads all rows and reuses identical parts',async t=>{
 const {publishUpdates}=await import('../lib/refresh.mjs');
 const {snapshot,clearSnapshotCache}=await import('../lib/cloud.mjs');
 const previous={SUPABASE_URL:process.env.SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:process.env.SUPABASE_SERVICE_ROLE_KEY};
 Object.assign(process.env,{SUPABASE_URL:'https://multipart-test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture'});
 t.after(()=>{clearSnapshotCache();for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value;});
 const objects=new Map([['manifest.json',JSON.stringify({files:{}})]]),writes=[];let fail=false;
 t.mock.method(globalThis,'fetch',async(url,options={})=>{
  if(url.includes('/rest/v1/refresh_jobs'))return Response.json([{token:'lease'}]);
  const path=new URL(url).pathname.split('/edgeboard/')[1];
  if(options.method==='POST'){
   if(fail&&path.includes('.part-0001.'))return Response.json({error:'fixture'},{status:500});
   writes.push(path);objects.set(path,options.body);return Response.json({ok:true});
  }
  return objects.has(path)?new Response(objects.get(path)):new Response('',{status:404});
 });
 clearSnapshotCache();const rows=Array.from({length:12},(_,i)=>({i,value:'x'.repeat(50)}));
 await publishUpdates({'evidence.auto.json':rows},'lease',{maxBytes:250,partBytes:180});
 assert.deepEqual(await snapshot('evidence.auto.json',[]),rows);
 const oldManifest=objects.get('manifest.json'),old=JSON.parse(oldManifest);
 writes.length=0;await publishUpdates({'evidence.auto.json':rows},'lease',{maxBytes:250,partBytes:180});
 assert.deepEqual(writes,['manifest.json']);
 assert.deepEqual(JSON.parse(objects.get('manifest.json')).files,old.files);
 const stableManifest=objects.get('manifest.json');fail=true;
 await assert.rejects(publishUpdates({'evidence.auto.json':rows.map(r=>({...r,value:'new'+r.value}))},'lease',{maxBytes:250,partBytes:180}));
 assert.equal(objects.get('manifest.json'),stableManifest);
 clearSnapshotCache();assert.deepEqual(await snapshot('evidence.auto.json',[]),rows);
});
