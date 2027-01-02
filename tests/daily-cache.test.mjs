import test from 'node:test';
import assert from 'node:assert/strict';
import {editionKey,feedSignature,cachedSection} from '../static/daily-cache.mjs';
const prefs={newsSources:null,newsHours:24,headlineLimit:8,editionSelectionVersion:3,location:{lat:33,lon:-112,name:'Phoenix'},units:'imperial',sportsLimit:2,sportsNews:true,favorites:{nhl:['30','2']}};
const item={id:'a',title:'A story',url:'https://example.org/a',source:'A',sourceId:'a'};
const snapshot=(section,data)=>({version:1,[section]:{key:editionKey(prefs,section),savedAt:Date.now()-86400000,data}});
test('saved editions survive overnight and preserve the selected stories, including empty editions',()=>{
 const cache=snapshot('news',{items:[item]});assert.deepEqual(cachedSection(cache,'news',prefs).data.items,[item]);
 assert.deepEqual(cachedSection(snapshot('news',{items:[]}),'news',prefs).data.items,[]);
});
test('news preferences invalidate old editions while appearance changes retain them',()=>{
 const cache=snapshot('news',{items:[item]});
 for(const change of [{newsSources:['a']},{newsHours:72},{headlineLimit:14},{editionSelectionVersion:4}])assert.equal(cachedSection(cache,'news',{...prefs,...change}),null);
 assert.ok(cachedSection(cache,'news',{...prefs,serif:false,readingSize:'compact',newsColumns:1}));
 assert.equal(editionKey({...prefs,newsSources:['b','a']},'news'),editionKey({...prefs,newsSources:['a','b']},'news'));
});
test('feed signature detects disabled, replaced and added feeds, ignoring source order',()=>{
 const sources=[{id:'a',url:'https://a.test',enabled:true},{id:'b',url:'https://b.test',enabled:true}];
 const signature=feedSignature(sources,prefs);assert.equal(signature,feedSignature([...sources].reverse(),prefs));
 for(const updated of [sources.slice(1),[sources[0],{...sources[1],enabled:false}],[sources[0],{...sources[1],url:'https://c.test'}]])assert.notEqual(signature,feedSignature(updated,prefs));
});
test('forecast and scores match location, units, favorite teams and display preferences',()=>{
 const weather=snapshot('weather',{current:{},hourly:{time:[]},daily:{time:[]}}),sports=snapshot('sports',{nhl:{summaries:[]}});
 assert.ok(cachedSection(weather,'weather',prefs));assert.ok(cachedSection(sports,'sports',prefs));
 for(const weatherRefreshMinutes of [0,5,30,60])assert.ok(cachedSection(weather,'weather',{...prefs,weatherRefreshMinutes,alertsRefreshMinutes:15}));
 assert.equal(cachedSection(weather,'weather',{...prefs,units:'metric'}),null);
 assert.equal(cachedSection(weather,'weather',{...prefs,location:{...prefs.location,lat:34}}),null);
 assert.equal(cachedSection(sports,'sports',{...prefs,favorites:{nhl:['1']}}),null);
 assert.equal(cachedSection(sports,'sports',{...prefs,sportsLimit:4}),null);
 assert.equal(editionKey(prefs,'sports'),editionKey({...prefs,favorites:{nhl:['2','30']}},'sports'));
});
test('missing, future, malformed and incompatible records are ignored',()=>{
 for(const cache of [null,{},[],{version:2},snapshot('news',null),snapshot('news',{items:[{}]}),snapshot('news',{items:[{...item,summary:{}}]}),snapshot('news',{items:Array(15).fill(item)})])assert.equal(cachedSection(cache,'news',prefs),null);
 const cache=snapshot('news',{items:[item]});cache.news.savedAt=Date.now()+120000;assert.equal(cachedSection(cache,'news',prefs),null);
 assert.equal(cachedSection(snapshot('weather',{}),'weather',prefs),null);
 assert.equal(cachedSection(snapshot('sports',[]),'sports',prefs),null);
});
test('fourteen-article editions restore with either newspaper column preference',()=>{
 const settings={...prefs,headlineLimit:14},cache={version:1,news:{key:editionKey(settings,'news'),savedAt:Date.now(),data:{items:Array(14).fill(item)}}};
 for(const newsColumns of [1,2])assert.equal(cachedSection(cache,'news',{...settings,newsColumns}).data.items.length,14);
});
