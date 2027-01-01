import test from 'node:test';
import assert from 'node:assert/strict';
import {storyResearchTerms,researchQuery} from '../static/story-research.mjs';
test('person, city, river and organization subjects',()=>{
 const names=storyResearchTerms({title:'President Donald Trump visits Tel Aviv for peace talks'});
 assert.equal(names[0],'Donald Trump');assert.ok(names.includes('Tel Aviv'));assert.ok(names.includes('peace talks'));
 assert.equal(storyResearchTerms({title:'Euphrates River levels fall as drought deepens'})[0],'Euphrates River');
 assert.equal(storyResearchTerms({title:'Paris floods force thousands from homes'})[0],'Paris');
 assert.equal(storyResearchTerms({title:'NASA announces new mission'})[0],'NASA');
 assert.equal(storyResearchTerms({title:'New York mayor outlines housing reforms'})[0],'New York');
});
test('topic fallback and useful excerpt suggestions',()=>{
 assert.equal(storyResearchTerms({title:'City approves new river restoration project after public hearings'})[0],'river restoration');
 assert.equal(storyResearchTerms({title:'Researchers report quantum computing breakthrough'})[0],'quantum computing');
 assert.ok(storyResearchTerms({title:'Latest update',summary:'Talks about the Euphrates River continue.'}).includes('Euphrates River'));
 assert.deepEqual(storyResearchTerms({title:'',summary:''}),[]);
});
test('does not merge names across sentence punctuation and excludes role words',()=>{
 const terms=storyResearchTerms({title:'Donald Trump: Paris talks resume'});
 assert.ok(!terms.some(x=>x.includes('Trump Paris')));
 assert.ok(!storyResearchTerms({title:'US President Donald Trump visits Paris'}).some(x=>x.includes('President')));
});
test('search query preserves phrases and strips operators and markup',()=>{
 assert.equal(researchQuery('Tel Aviv'),'"Tel Aviv"');
 assert.equal(researchQuery('NASA'),'NASA');
 assert.equal(researchQuery('"Paris"'),'Paris');
 assert.ok(storyResearchTerms({title:'Éric Dupont visits São Paulo'}).includes('São Paulo'));
});
