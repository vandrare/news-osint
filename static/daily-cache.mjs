// Store public edition data, never rendered HTML or weather alerts.
export const DAILY_CACHE_KEY='news-osint.daily-edition';
export function editionKey(prefs,section){
  if(section==='news')return JSON.stringify([prefs.newsSources===null?null:[...(prefs.newsSources||[])].sort(),prefs.newsHours,prefs.headlineLimit,prefs.editionSelectionVersion]);
  if(section==='weather')return JSON.stringify([prefs.location?.lat,prefs.location?.lon,prefs.location?.name,prefs.units]);
  return JSON.stringify([prefs.sportsLimit,prefs.sportsNews,Object.entries(prefs.favorites||{}).sort(([a],[b])=>a.localeCompare(b)).map(([league,ids])=>[league,[...ids].sort()])]);
}
export function feedSignature(sources,prefs){return JSON.stringify(sources.filter(s=>s.enabled&&(!prefs.newsSources||prefs.newsSources.includes(s.id))).map(s=>[s.id,s.url]).sort(([a],[b])=>a.localeCompare(b)));}
export function cachedSection(cache,section,prefs){
  const record=cache?.version===1?cache[section]:null;
  if(!record||record.key!==editionKey(prefs,section)||!Number.isFinite(record.savedAt)||record.savedAt<=0||record.savedAt>Date.now()+60000)return null;
  const d=record.data;
  if(section==='news'&&(!Array.isArray(d?.items)||d.items.length>13||!d.items.every(i=>i&&typeof i.id==='string'&&typeof i.title==='string'&&typeof i.url==='string'&&typeof i.source==='string'&&(!i.summary||typeof i.summary==='string'))))return null;
  if(section==='weather'&&(!d?.current||!d.hourly||!d.daily||!Array.isArray(d.daily.time)||!Array.isArray(d.hourly.time)))return null;
  if(section==='sports'&&(!d||typeof d!=='object'||Array.isArray(d)))return null;
  return record;
}
