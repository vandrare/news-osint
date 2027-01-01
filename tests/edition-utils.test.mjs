import test from 'node:test';
import assert from 'node:assert/strict';
import {panelSettings,matchesTopic,regionalStories,perspectives} from '../static/edition-utils.mjs';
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
