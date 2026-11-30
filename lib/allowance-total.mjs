import {normalizeStat} from './insights.mjs';

// These are opposing TEAM totals, not allowances to a position or one player.
// A combined prop requires every measured component; missing is never zero.
export function allowanceTotal(allowed,stat){
 const key=normalizeStat(stat),valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
 if(valid(allowed))return key==='points'?allowed:null;
 if(!allowed||typeof allowed!=='object')return null;
 if(valid(allowed[key]))return allowed[key];
 const components={pointsassists:['points','assists'],pointsrebounds:['points','rebounds'],reboundsassists:['rebounds','assists'],pointsreboundsassists:['points','rebounds','assists'],stealsblocks:['steals','blocks'],rushingreceivingyards:['rushingyards','receivingyards']}[key];
 return components?.every(k=>valid(allowed[k]))?components.reduce((sum,k)=>sum+allowed[k],0):null;
}
