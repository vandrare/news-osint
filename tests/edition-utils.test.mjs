import test from 'node:test';
import assert from 'node:assert/strict';
import {panelSettings,matchesTopic,regionalStories,perspectives,agendaGroups,historyDate,sectionMenuSettings,editionDate} from '../static/edition-utils.mjs';
const story=(title,source='A',url=source)=>({title,summary:'',source,sourceId:source,url});
test('panel preferences preserve order, deduplicate and ignore unknown panels',()=>{
 const p=panelSettings({order:['agenda','bad','agenda'],enabled:['agenda','agenda','bad'],limit:20});
 assert.equal(p.order[0],'agenda');assert.equal(p.order.length,6);assert.deepEqual(p.enabled,['agenda']);assert.equal(p.limit,3);
 assert.deepEqual(panelSettings({enabled:[]}).enabled,[]);
});
test('followed topics match whole words across headline and excerpt',()=>{
 assert.ok(matchesTopic(story('Regional water policy advances'),'water policy'));
 assert.ok(matchesTopic({...story('Water restoration'),summary:'A policy review'},'Water policy'));
 assert.equal(matchesTopic(story('Indian summer'),'India'),false);
 assert.equal(matchesTopic(story('A story'),''),false);
});
test('world stories give distinct regional headlines and avoid substring false matches',()=>{
 const rows=regionalStories([story('France reviews energy policy'),story('Israel opens regional talks','B'),story('Japan announces new research','C'),story('African countries discuss trade','D')]);
 assert.deepEqual(rows.map(r=>r.region),['Europe','Middle East','Asia & Pacific','Africa']);
 assert.deepEqual(regionalStories([story('Georgian home construction rises')]),[]);
});
test('perspectives requires separate publishers and separate article URLs',()=>{
 const title='Regional water policy enters public review after hearings';
 assert.equal(perspectives([story(title),story(title,'A','a2')]).length,0);
 assert.equal(perspectives([story(title,'A','shared'),story(title,'B','shared')]).length,0);
 assert.equal(perspectives([story(title),story(title,'B')])[0].length,2);
 assert.equal(perspectives([story(title),story('Unrelated sports competition result','B')]).length,0);
});

test('agenda groups events by their selected-zone date and puts today before future all-day entries',()=>{
 const events=[{title:'Later all day',allDay:true,start:'2027-01-03T00:00:00-07:00'},{title:'Tonight',allDay:false,start:'2027-01-02T06:30:00Z'},{title:'Ongoing',allDay:true,start:'2026-12-31T00:00:00-07:00'},{title:'Next day',allDay:false,start:'2027-01-02T17:00:00Z'}];
 const result=agendaGroups(events,'America/Phoenix','2027-01-01');
 assert.deepEqual(result.map(g=>g.date),['2027-01-01','2027-01-02','2027-01-03']);
 assert.deepEqual(result[0].events.map(e=>e.title),['Ongoing','Tonight']);
});

test('historical highlights use the event year with the calendar month and day',()=>{
 assert.equal(historyDate('2027-01-01','2019'),'January 1 2019');
 assert.equal(historyDate('2028-02-29','2000'),'February 29 2000');
 assert.equal(historyDate('bad','2019'),'2019');
});

test('section menu retains custom labels and order and restores missing known sections',()=>{
 const menu=sectionMenuSettings([{id:'sports',label:'  Scores  '},{id:'unknown',label:'Bad'},{id:'sports',label:'Duplicate'},{id:'weather',label:'  '},null]);
 assert.deepEqual(menu.slice(0,2),[{id:'sports',label:'Scores'},{id:'weather',label:'Weather'}]);
 assert.equal(menu.length,5);assert.equal(menu[2].id,'headlines');
 assert.deepEqual(sectionMenuSettings({bad:true}),sectionMenuSettings());
 assert.equal(sectionMenuSettings([{id:'headlines',label:'x'.repeat(60)}])[0].label.length,48);
});

test('edition footer dates use English ordinal days, including the teens',()=>{
 for(const [day,suffix] of [[1,'st'],[2,'nd'],[3,'rd'],[4,'th'],[11,'th'],[12,'th'],[13,'th'],[21,'st'],[22,'nd'],[23,'rd'],[31,'st']]){
  assert.equal(editionDate(new Date(2027,0,day,12)),`January ${day}${suffix} 2027`);
 }
});
