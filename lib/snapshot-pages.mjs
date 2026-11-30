import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
export function decodeSnapshot(bytes,info){
 if(info){if(bytes.length!==info.bytes||createHash('sha256').update(bytes).digest('hex')!==info.sha256)throw Error('Stored snapshot checksum mismatch.');}
 const raw=info?gunzipSync(bytes,{maxOutputLength:100*1024*1024}):bytes;
 if(info&&raw.length!==info.rawBytes)throw Error('Stored snapshot length mismatch.');
 return JSON.parse(raw.toString('utf8'));
}
export function pageRows(rows,cursor=0,{maxRows=150,byteBudget=2000000}={}){
 cursor=Number(cursor);if(!Number.isSafeInteger(cursor)||cursor<0||cursor>rows.length)throw Error('Invalid cursor.');
 const items=[];let bytes=2,i=cursor;for(;i<rows.length&&items.length<maxRows;i++){const size=Buffer.byteLength(JSON.stringify(rows[i]))+1;if(bytes+size>byteBudget){if(!items.length)throw Error('A source record exceeds the page limit.');break;}items.push(rows[i]);bytes+=size;}
 return {items,next:i<rows.length?String(i):null};
}
const objectLimit=100*1024*1024,totalLimit=512*1024*1024;
function validObject(x){return x&&/^imports\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+\.json\.gz$/.test(x.path)&&Number.isSafeInteger(x.bytes)&&Number.isSafeInteger(x.rawBytes)&&x.bytes>0&&x.rawBytes>0&&x.rawBytes<=objectLimit&&/^[a-f0-9]{64}$/.test(x.sha256);}
export function manifestEntry(manifest,file){
 const x=manifest?.files?.[file];if(!x)return null;
 if(x.format==='array-parts-v1'){
  if(!Array.isArray(x.parts)||!x.parts.length||x.parts.length>64||!Number.isSafeInteger(x.rows)||x.rows<0||
   x.parts.some(p=>!validObject(p)||!Number.isSafeInteger(p.rows)||p.rows<0)||
   new Set(x.parts.map(p=>p.path)).size!==x.parts.length||
   x.parts.reduce((n,p)=>n+p.rows,0)!==x.rows||x.parts.reduce((n,p)=>n+p.rawBytes,0)!==x.rawBytes||x.rawBytes>totalLimit)throw Error('Invalid snapshot manifest.');
 }else if(!validObject(x))throw Error('Invalid snapshot manifest.');
 return x;
}
// Keep every row and its order; the manifest switches only after every part is stored.
export function snapshotChunks(value,{maxBytes=objectLimit,partBytes=16*1024*1024,forceParts=false}={}){
 const raw=Buffer.from(JSON.stringify(value));
 if(!forceParts&&raw.length<=maxBytes)return {parts:false,chunks:[{raw}]};
 if(!Array.isArray(value)||raw.length>totalLimit)throw Error('Expanded snapshot exceeds size limit');
 const chunks=[];let rows=[],bytes=2;
 const flush=()=>{chunks.push({raw:Buffer.from('['+rows.join(',')+']'),rows:rows.length});rows=[];bytes=2;};
 for(const row of value){const text=JSON.stringify(row),size=Buffer.byteLength(text);
  if(size+2>maxBytes)throw Error('A snapshot row exceeds size limit');
  if(rows.length&&bytes+1+size>Math.min(maxBytes,partBytes))flush();
  bytes+=size+(rows.length?1:0);rows.push(text);
 }
 if(rows.length||!chunks.length)flush();
 if(chunks.length>64)throw Error('Snapshot exceeds part count limit');
 return {parts:true,chunks};
}
export async function readSnapshotParts(entry,read){
 const rows=[];
 for(const part of entry.parts){const bytes=await read(part.path);if(!bytes)throw Error('Snapshot part is missing');
  const data=decodeSnapshot(bytes,part);if(!Array.isArray(data)||data.length!==part.rows)throw Error('Snapshot part row count mismatch');
  for(const row of data)rows.push(row);
 }
 if(rows.length!==entry.rows)throw Error('Snapshot row count mismatch');
 return rows;
}
