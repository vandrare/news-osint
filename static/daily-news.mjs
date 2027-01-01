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
