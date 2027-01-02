// Keep complete pairs in two-column editions; round older odd choices up.
export function editionHeadlineLimit(value){
  return Number.isInteger(value)&&value>0?Math.min(14,Math.max(6,Math.ceil(value/2)*2)):8;
}
export function feedViewSources(sources,view){
  const enabled=(sources||[]).filter(source=>source.enabled);
  return view==='all'?enabled:enabled.filter(source=>'feed:'+source.id===view);
}
export function feedViewKey(sources,view,hours){
  return JSON.stringify([view,hours,feedViewSources(sources,view).map(source=>[source.id,source.url]).sort(([a],[b])=>a.localeCompare(b))]);
}
export function cachedFeedView(cache,key){
  const record=cache?.version===1&&Array.isArray(cache.records)?cache.records.find(row=>row?.key===key):null;
  if(!record||!Number.isFinite(record.savedAt)||record.savedAt<=0||record.savedAt>Date.now()+60000||!Array.isArray(record.items)||record.items.length>250)return null;
  return record.items.every(item=>item&&typeof item.id==='string'&&typeof item.title==='string'&&typeof item.url==='string'&&typeof item.source==='string'&&(!item.summary||typeof item.summary==='string'))?record:null;
}
// Share slots by feed, then distribute spare capacity across available feeds.
export function balancedHeadlines(items, sourceIds, limit, random=Math.random) {
  const ids=[...new Set(sourceIds)],queues=new Map(ids.map(id=>[id,[]]));
  if(!ids.length||!Number.isInteger(limit)||limit<1)return [];
  const seen=new Set();
  const newest=(a,b)=>(Number(b.timestamp)||0)-(Number(a.timestamp)||0);
  for(const item of [...items].sort(newest)){
    if(!queues.has(item.sourceId))continue;
    const key=item.url||item.id;if(key&&seen.has(key))continue;
    if(key)seen.add(key);queues.get(item.sourceId).push(item);
  }
  const selected=[],base=Math.floor(limit/ids.length);
  for(const queue of queues.values())selected.push(...queue.splice(0,base));
  while(selected.length<limit){
    const available=ids.filter(id=>queues.get(id).length);
    if(!available.length)break;
    // Shuffle feeds so the same source does not always receive the extra slot.
    for(let i=available.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[available[i],available[j]]=[available[j],available[i]];}
    for(const id of available){
      if(selected.length===limit)break;
      const queue=queues.get(id),index=Math.floor(random()*queue.length);
      selected.push(queue.splice(index,1)[0]);
    }
  }
  return selected.sort(newest);
}
