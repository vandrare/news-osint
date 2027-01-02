import test from 'node:test';
import assert from 'node:assert/strict';
import {balancedHeadlines,editionHeadlineLimit,feedViewSources,feedViewKey,cachedFeedView} from '../static/daily-news.mjs';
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
 for(const limit of [6,8,10,12,14]){
  const result=balancedHeadlines(stories(),sources,limit,()=>.2),values=Object.values(counts(result));
  assert.equal(result.length,limit);assert.ok(Math.max(...values)-Math.min(...values)<=1);
 }
 const input=[...stories(['a'],1),...stories(['b','c','d'],20)];
 const result=balancedHeadlines(input,sources,16,()=>.2);
 assert.equal(result.length,16);assert.equal(counts(result).a,1);assert.equal(counts(result).e,0);
 const remainder=['b','c','d'].map(id=>counts(result)[id]);assert.ok(Math.max(...remainder)-Math.min(...remainder)<=1);
});
test('edition counts retain valid choices and migrate odd counts to the next complete pair',()=>{
 for(const value of [6,8,10,12,14])assert.equal(editionHeadlineLimit(value),value);
 for(const [old,value] of [[7,8],[9,10],[11,12],[13,14],[16,14],[4,6]])assert.equal(editionHeadlineLimit(old),value);
 for(const invalid of [undefined,null,'8',NaN,0,-1,8.5])assert.equal(editionHeadlineLimit(invalid),8);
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

const registry=[{id:'a',name:'A',url:'https://a.test/rss',enabled:true},{id:'b',name:'B',url:'https://b.test/rss',enabled:true},{id:'hidden',name:'Hidden',url:'https://hidden.test/rss',enabled:false}];
test('feed browsing selects enabled sources independently of edition source choices',()=>{
 assert.deepEqual(feedViewSources(registry,'all').map(source=>source.id),['a','b']);
 assert.deepEqual(feedViewSources(registry,'feed:b').map(source=>source.id),['b']);
 for(const view of ['edition','feed:hidden','feed:missing','b'])assert.deepEqual(feedViewSources(registry,view),[]);
 assert.deepEqual(feedViewSources(undefined,'all'),[]);
});

test('saved feed views are separated by mode, date range, feed URL and enabled status',()=>{
 const key=feedViewKey(registry,'all',24);
 assert.equal(key,feedViewKey([...registry].reverse(),'all',24));
 assert.equal(key,feedViewKey(registry.map(source=>({...source,name:'Renamed'})),'all',24));
 assert.notEqual(key,feedViewKey(registry,'all',72));
 assert.notEqual(key,feedViewKey(registry,'feed:a',24));
 assert.notEqual(key,feedViewKey(registry.map(source=>source.id==='b'?{...source,url:'https://new.test/rss'}:source),'all',24));
 assert.notEqual(key,feedViewKey(registry.map(source=>({...source,enabled:false})),'all',24));
 // An unrelated feed edit keeps a single feed's saved view usable.
 assert.equal(feedViewKey(registry,'feed:a',24),feedViewKey(registry.slice(0,1),'feed:a',24));
});

test('feed snapshots accept more than the edition limit, retain empty results and reject corrupt records',()=>{
 const key=feedViewKey(registry,'feed:a',24),item={id:'one',title:'One',source:'A',url:'https://a.test/one'},record={key,savedAt:Date.now(),items:Array(20).fill(item)};
 const cache={version:1,records:[record]};assert.equal(cachedFeedView(cache,key),record);
 assert.ok(cachedFeedView({version:1,records:[{...record,items:[]}]},key));
 for(const invalid of [null,{version:2,records:[record]},{version:1,records:{}},{version:1,records:[null,{...record,key:'different'}]},...[
  {savedAt:Date.now()+120000},{items:Array(251).fill(item)},{items:[{...item,summary:{}}]},{items:[null]}
 ].map(change=>({version:1,records:[{...record,...change}]}))])assert.equal(cachedFeedView(invalid,key),null);
});
