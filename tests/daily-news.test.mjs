import test from 'node:test';
import assert from 'node:assert/strict';
import {balancedHeadlines} from '../static/daily-news.mjs';
const sources=['a','b','c','d','e'];
const stories=(ids=sources,n=10)=>ids.flatMap(sourceId=>Array.from({length:n},(_,i)=>({id:sourceId+i,url:`https://example.org/${sourceId}/${i}`,sourceId,timestamp:100-i})));
const counts=items=>Object.fromEntries(sources.map(id=>[id,items.filter(i=>i.sourceId===id).length]));
test('sixteen across five feeds gives each three and one random extra',()=>{
 const result=balancedHeadlines(stories(),sources,16,()=>.3),values=Object.values(counts(result));
 assert.equal(result.length,16);assert.deepEqual(values.sort(),[3,3,3,3,4]);
 for(const id of sources)for(let i=0;i<3;i++)assert.ok(result.some(x=>x.id===id+i));
 assert.ok(result.every((x,i)=>!i||result[i-1].timestamp>=x.timestamp));
});
test('all display limits fill evenly and redistribute shortages',()=>{
 for(const limit of [8,12,16,20]){
  const result=balancedHeadlines(stories(),sources,limit,()=>.2),values=Object.values(counts(result));
  assert.equal(result.length,limit);assert.ok(Math.max(...values)-Math.min(...values)<=1);
 }
 const input=[...stories(['a'],1),...stories(['b','c','d'],20)];
 const result=balancedHeadlines(input,sources,16,()=>.2);
 assert.equal(result.length,16);assert.equal(counts(result).a,1);assert.equal(counts(result).e,0);
 const remainder=['b','c','d'].map(id=>counts(result)[id]);assert.ok(Math.max(...remainder)-Math.min(...remainder)<=1);
});
test('few stories, duplicate URLs, disabled sources, and more feeds than slots',()=>{
 const input=stories(['a'],2);assert.equal(balancedHeadlines([...input,...input,...stories(['x'])],sources,8).length,2);
 assert.equal(balancedHeadlines(stories(),sources,3).length,3);
 assert.equal(new Set(balancedHeadlines(stories(),sources,3).map(x=>x.sourceId)).size,3);
 assert.deepEqual(balancedHeadlines([],sources,8),[]);assert.deepEqual(balancedHeadlines(stories(),[],8),[]);
});
test('random seed can give different feeds the remainder slot',()=>{
 const a=counts(balancedHeadlines(stories(),sources,16,()=>0)),b=counts(balancedHeadlines(stories(),sources,16,()=>.999));
 assert.notDeepEqual(a,b);
});
