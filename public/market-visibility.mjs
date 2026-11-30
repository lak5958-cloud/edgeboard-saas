// Presentation preferences never rewrite quotes, forecasts, or outcome grades.
export const defensePreferenceKey='edgeboard.includeDefensivePlayers';
export const includesDefense=value=>value===true||value==='true';
export function isDefensiveMarket(quote,profile){
 if(quote?.league!=='NFL'||quote.kind&&quote.kind!=='Player Prop')return false;
 const stat=String(quote.stat||'').toLowerCase().replace(/[^a-z]/g,'');
 if(/^(defense|defensive)/.test(stat)||/sacks|tackles|passesdefended|passdeflections|forcedfumbles|fumblerecoveries|quarterbackhits/.test(stat))return true;
 const position=String(profile?.position||'').toUpperCase().trim();
 return /^(DT|DE|NT|DL|EDGE|ED|LB|ILB|OLB|MLB|DB|CB|S|SS|FS|SAF)$/.test(position);
}
export function showPlayerMarket(quote,profile,includeDefensive=false){return includesDefense(includeDefensive)||!isDefensiveMarket(quote,profile);}
export function readDefensePreference(storage){try{storage=typeof storage==='function'?storage():storage;return storage.getItem(defensePreferenceKey)==='true';}catch{return false;}}
export function saveDefensePreference(storage,value){try{storage=typeof storage==='function'?storage():storage;storage.setItem(defensePreferenceKey,String(includesDefense(value)));}catch{/* Browsing still works when storage is blocked. */}}
