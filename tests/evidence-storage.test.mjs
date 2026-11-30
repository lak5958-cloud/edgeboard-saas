import test from 'node:test';
import assert from 'node:assert/strict';
import {verificationStamp} from '../lib/sports-collector.mjs';
test('identical verified outcomes reuse stored observations while corrected workload is retained',()=>{
 const row={gameID:'1',teamID:'2',date:'2026-11-10',seasonType:'regular',value:12,source:'https://example.com/result',observedAt:'2026-11-11T01:00:00Z',minutes:30};
 const first=verificationStamp(null,row);
 assert.equal(verificationStamp(first,{...row,observedAt:'2026-11-11T02:00:00Z'}),first);
 const corrected=verificationStamp(first,{...row,minutes:32,observedAt:'2026-11-11T03:00:00Z'});
 assert.equal(corrected.minutes,32);
 assert.equal(corrected.observedAt,'2026-11-11T03:00:00Z');
 assert.equal(corrected.firstVerifiedAt,first.firstVerifiedAt);
});
