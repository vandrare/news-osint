import {storyResearchTerms,researchQuery} from './story-research.mjs';
'use strict';
import {storyThumbnail} from './story-media.mjs';
import {createDaily} from './daily.mjs';
import {editionDate} from './edition-utils.mjs';
import * as maplibregl from './vendor/maplibre-gl.mjs';
import {groupCoverage,googleResearchQuery,exportOpml,importOpml} from './research-utils.mjs';
import {MAP_STYLE_URL,mapMode,buildMapStyle} from './map-styles.mjs';
maplibregl.setWorkerUrl(new URL('./vendor/maplibre-gl-worker.mjs', import.meta.url).href);
const $ = (id) => document.getElementById(id);
const make = (tag, text, className) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; };
const state = {items: [], selected: null, place: null, pendingStory: null, map: null, markers: [], theme: {}, request: 0, placeRequest: 0, profileRequest: 0, refreshTimer: null};
function readStore(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function writeStore(key, value) { try { localStorage.setItem(key, JSON.stringify(value));return true; } catch { toast('Local storage is unavailable. Changes will last for this session.');return false; } }
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => $('toast').hidden = true, 4500); }
async function get(url) { const response = await fetch(url); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Request failed'); return data; }
function link(label, url) { const el = make('a', label); try { if (!['http:', 'https:'].includes(new URL(url).protocol)) return make('span', label); } catch { return make('span', label); } el.href = url; el.target = '_blank'; el.rel = 'noopener noreferrer'; return el; }
function button(text, onClick) { const el = make('button', text); el.type = 'button'; el.addEventListener('click', onClick); return el; }
async function openInReader(url) {
  const response=await fetch('/api/reader',{method:'POST',headers:{'Content-Type':'application/json','X-News-OSINT':'reader'},body:JSON.stringify({url,width:daily.prefs.readerWidth,height:daily.prefs.readerHeight})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||'The article reader could not start.');
  $('footer-status').textContent='Opened in floating reader';
}
function articleLink(label, url) { return link(label, url); }
// Route generated and static web links through the same app browser.
document.addEventListener('click',async event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const anchor=event.target.closest?.('a[href]');if(!anchor||anchor.hasAttribute('download'))return;
  let url;try{url=new URL(anchor.href);}catch{return;}
  if(!['https:','http:'].includes(url.protocol)||url.origin===location.origin)return;
  event.preventDefault();
  try{await openInReader(url.href);}catch(error){toast(error.message);}
});

function filters() { return {q: $('query').value.trim(), hours: $('hours').value, sources: [...document.querySelectorAll('#source-filters input:checked')].map(x => x.value).join(',')}; }
function restoreFilters(value) { if (!value || typeof value !== 'object') return; $('query').value = value.q || ''; $('hours').value = value.hours || '0'; if (typeof value.sources === 'string') document.querySelectorAll('#source-filters input').forEach(el => el.checked = value.sources.split(',').includes(el.value)); }
function dateLabel(timestamp) { if (!timestamp) return 'Date unavailable'; return new Date(timestamp * 1000).toLocaleString([], {year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}); }
function empty(title, message) { const box = make('div', undefined, 'empty'); box.append(make('span', '◎', 'empty-symbol'), make('h3', title), make('p', message)); return box; }

// Analysis runs only on request; provider choice is explicit and never falls back silently.
const DEFAULT_AI_MODEL='daily';
state.aiModel=readStore('news-osint.ai-model',DEFAULT_AI_MODEL);
state.aiModels=[];state.agyModels=readStore('news-osint.agy-models',[]);state.agyModel=readStore('news-osint.agy-model','');state.aiProvider=readStore('news-osint.ai-provider','antigravity');if(!['ollama','antigravity'].includes(state.aiProvider))state.aiProvider='antigravity';state.agyResearch=readStore('news-osint.agy-research',true);
const politicalContexts={
  auto:'Country-specific; do not assume US politics',
  us:'Assume US politics; assess framing within the US political spectrum.',
  'local-us':'Local US politics (state, county, city and school boards); assess local policy framing, not assumed national party affiliation.',
  israel:'Israeli politics; assess framing within the Israeli political spectrum rather than mapping it to US party alignments.',
  uk:'UK politics; assess framing within the UK political spectrum.',
  eu:'European / EU politics; distinguish EU policy disputes from member-state political alignments.',
  international:'International / geopolitics; assess regional interests and framing without imposing a single national left/right spectrum.',
  nonpolitical:'Nonpolitical reporting; prioritize claims and wording; use not applicable when political framing is absent.'
};
function selectedPoliticalContext(){return politicalContexts[$('analysis-context').value]||$('analysis-context-custom').value.trim();}
function restorePoliticalContext(value){
  const key=Object.keys(politicalContexts).find(key=>politicalContexts[key]===value)||'custom';
  $('analysis-context').value=key;$('analysis-context-custom').value=key==='custom'?value:'';
  $('analysis-custom-context').hidden=key!=='custom';
}
function providerMode(provider){return readStore('news-osint.ai-mode.'+provider,provider==='antigravity'?'detailed':readStore('news-osint.ai-mode','quick'));}
function providerNote(provider){return provider==='antigravity'?'Antigravity receives the article and supplied context through your signed-in account. Optional background research reads public sources.':'Ollama runs locally. Only the article and your supplied context are used; no cloud analysis or automatic background research.';}
function analysisProviderUI(){
  $('analysis-provider').value=state.aiProvider;$('analysis-provider-note').textContent=providerNote(state.aiProvider);$('analysis-research-option').hidden=state.aiProvider!=='antigravity';$('analysis-background-research').checked=state.agyResearch;
  $('analysis-model').textContent=(state.aiProvider==='antigravity'?'Antigravity model: '+(state.agyModel||'Account default'):'Local model: '+state.aiModel);
  $('analysis-mode').value=providerMode(state.aiProvider);
}
function renderAIModels(provider=$('ai-provider').value||state.aiProvider){
  const select=$('ai-model');select.replaceChildren();
  const choices=provider==='antigravity'?[{name:'',displayName:'Account default'},...state.agyModels.filter(m=>m.name)]:state.aiModels;
  const chosen=provider==='antigravity'?state.agyModel:state.aiModel;
  if(chosen&&!choices.some(m=>m.name===chosen))choices.unshift({name:chosen});
  if(!choices.length)choices.push({name:'',displayName:'Check provider to list models'});
  for(const m of choices)select.append(new Option(m.displayName||m.name,m.name));select.value=chosen;
  $('ai-provider-note').textContent=providerNote(provider);$('ai-background-research').parentElement.hidden=provider!=='antigravity';
}
async function checkAI(){
  const provider=$('ai-provider').value,draft=$('ai-model').value;
  $('ai-check').disabled=true;$('ai-connection').textContent=provider==='antigravity'?'Checking Antigravity CLI models…':'Connecting to local Ollama…';
  try{const data=await get('/api/ai/models?provider='+provider);if(provider==='antigravity'){state.agyModels=data.models;writeStore('news-osint.agy-models',data.models);}else state.aiModels=data.models;if($('ai-provider').value!==provider)return;renderAIModels(provider);if(data.models.some(m=>m.name===draft))$('ai-model').value=draft;
    $('ai-connection').textContent=`${data.endpoint} · ${data.models.length} model choices. Save changes to apply.`;
  }catch(error){$('ai-connection').textContent=error.message;}finally{$('ai-check').disabled=false;}
}
async function syncAIModel(){
  if(state.aiProvider!=='ollama'){renderAIModels(state.aiProvider);return;}
  try{const data=await get('/api/ai/models');state.aiModels=data.models;const names=data.models.map(m=>m.name);if(names.length&&!names.includes(state.aiModel)){state.aiModel=names.includes(DEFAULT_AI_MODEL)?DEFAULT_AI_MODEL:names[0];writeStore('news-osint.ai-model',state.aiModel);}renderAIModels('ollama');}catch{}
}
$('ai-provider').addEventListener('change',()=>{renderAIModels();$('daily-ai-detail').value=providerMode($('ai-provider').value);$('ai-connection').textContent='';});
$('analysis-provider').addEventListener('change',async()=>{state.aiProvider=$('analysis-provider').value;writeStore('news-osint.ai-provider',state.aiProvider);invalidateAnalysis();analysisProviderUI();if(state.aiProvider==='ollama'){ $('analysis-run').disabled=true;try{await syncAIModel();analysisProviderUI();}finally{$('analysis-run').disabled=!!state.analysisBusy;}}});
$('analysis-background-research').addEventListener('change',invalidateAnalysis);
async function aiRequest(path,data){
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-News-OSINT':'ai'},body:JSON.stringify(data)});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'AI request failed.');return result;
}
async function streamAnalysis(data,onProgress){
  const response=await fetch('/api/ai/analyze-stream',{method:'POST',headers:{'Content-Type':'application/json','X-News-OSINT':'ai'},body:JSON.stringify(data)});
  if(!response.ok){let message='Analysis could not start. Refresh the app and try again.';try{message=(await response.json()).error||message;}catch{}throw new Error(message);}
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',result=null;
  function consume(line){if(!line.trim())return;const event=JSON.parse(line);if(event.type==='error')throw new Error(event.error);if(event.type==='result')result=event.data;else onProgress(event);}
  try{while(true){const {done,value}=await reader.read();buffer+=done?decoder.decode():decoder.decode(value,{stream:true});let boundary;
    while((boundary=buffer.indexOf('\n'))!==-1){consume(buffer.slice(0,boundary));buffer=buffer.slice(boundary+1);}if(done)break;
  }if(buffer.trim())consume(buffer);if(!result)throw new Error('The analysis connection ended before a result arrived. Try again.');return result;}
  finally{reader.releaseLock();}
}
// The most recent job stays reachable even after another story is opened.
function updateAnalysisIndicator(){
  const job=state.analysisJob,control=$('analysis-indicator');
  const status=state.analysisBusy?'running':!job?'idle':job.error?'error':job.unread?'ready':'viewed';
  const label={idle:'Analysis',running:'Analyzing…',ready:'Analysis ready',viewed:'View analysis',error:'Analysis failed'}[status];
  control.dataset.state=status;control.disabled=!job;$('analysis-indicator-label').textContent=label;
  control.title=job?label+' — '+job.item.title:'Analyze a story to see progress here';
  control.setAttribute('aria-label',control.title);
}
function showAnalysisJob(){
  const job=state.analysisJob;if(!job)return;
  if(!state.analysisBusy){
    state.analysisToken=(state.analysisToken||0)+1;state.extractRequest=(state.extractRequest||0)+1;state.extracting=false;$('analysis-extract').disabled=false;state.analysisItem=job.item;state.aiProvider=job.provider;
    analysisProviderUI();invalidateAnalysis();
    for(const [id,value] of Object.entries(job.inputs)){const el=$(id);if(el.type==='checkbox')el.checked=value;else el.value=value;}
    state.agyResearch=$('analysis-background-research').checked;
    $('analysis-story-title').textContent=job.item.title;
    $('analysis-custom-context').hidden=$('analysis-context').value!=='custom';
    $('analysis-source-note').textContent=job.sourceNote;updateAnalysisSourceLink();analysisTextChanged();
    $('analysis-rss').disabled=!(job.item.summary||'').trim();
    if(job.data)renderAnalysis(job.data);
    $('analysis-status').textContent=job.error||job.message;job.unread=false;
  }
  hideSelectionTools();$('analysis-dialog').showModal();updateAnalysisIndicator();
}
$('analysis-indicator').addEventListener('click',showAnalysisJob);
// Wrapped mobile controls must stay above the desk's fixed side panels.
new ResizeObserver(()=>document.documentElement.style.setProperty('--app-header-height',document.querySelector('.app-header').getBoundingClientRect().height+'px')).observe(document.querySelector('.app-header'));
updateAnalysisIndicator();
function invalidateAnalysis(){ state.analysisReport=null;$('analysis-export').hidden=true;$('analysis-results').replaceChildren();$('analysis-status').textContent=''; }
function analysisTextChanged(){
  $('analysis-count').textContent=`${$('analysis-text').value.length.toLocaleString()} / 20,000 characters · minimum 200`;
}
function useRSS(){
  invalidateAnalysis();
  const item=state.analysisItem,summary=(item.summary||'').trim();
  $('analysis-rss').disabled=!summary;
  $('analysis-text').value=summary?[item.title,summary].filter(Boolean).join('\n\n').slice(0,20000):'';
  $('analysis-kind').value=summary?'rss':'pasted';
  $('analysis-source-note').textContent=summary?'RSS headline and excerpt only. Load the article or paste text for a more complete assessment.':'This feed supplied no article excerpt. Load the publisher’s article or paste its text below. Google News feeds usually contain headlines and links only.';
  analysisTextChanged();
}
function updateAnalysisSourceLink(){
  const url=$('analysis-url').value.trim(),link=$('analysis-open-source');
  try{const parsed=new URL(url);if(!['https:','http:'].includes(parsed.protocol))throw new Error();link.href=parsed.href;link.hidden=false;}catch{link.removeAttribute('href');link.hidden=true;}
}
function openAnalysis(item){
  if(state.analysisBusy){showAnalysisJob();return;}
  if(state.analysisJob?.data&&state.analysisJob.item.id===item.id&&state.analysisJob.item.url===item.url){showAnalysisJob();return;}
  state.analysisItem=item;state.analysisToken=(state.analysisToken||0)+1;
  $('analysis-url').value=item.url;updateAnalysisSourceLink();
  hideSelectionTools();$('analysis-story-title').textContent=item.title;$('analysis-results').replaceChildren();$('analysis-status').textContent='';
  analysisProviderUI();
  restorePoliticalContext(readStore('news-osint.ai-context',politicalContexts.auto));
  const recent=state.recentContexts?.[item.id]||{};for(const key of ['text','source','date'])$('analysis-recent-'+key).value=recent[key]||'';
  invalidateAnalysis();$('analysis-text').value='';$('analysis-kind').value='extracted';
  $('analysis-rss').disabled=!(item.summary||'').trim();analysisTextChanged();
  $('analysis-dialog').showModal();loadAnalysisText();
}
function renderAnalysis(data){
  const out=$('analysis-results');out.replaceChildren();
  out.append(make('p',`${data.provider==='antigravity'?'Antigravity':'Ollama'} · ${data.model} · ${data.mode==='quick'?'Brief':'Detailed'} · ${data.kind==='rss'?'RSS excerpt':data.kind==='extracted'?'Extracted page text':'Pasted / edited text'} · ${data.characters.toLocaleString()} characters · ${new Date(data.analyzedAt*1000).toLocaleString()} · generated in ${data.seconds}s`,'analysis-meta'));
  function list(title,items){out.append(make('h3',title));const ul=make('ul');for(const text of items)ul.append(make('li',text));out.append(ul);}
  if(data.story_explanation)out.append(make('h3','What the story is about'),make('p',data.story_explanation,'analysis-story-explanation'));
  list('Summary',data.summary);list('Claims made by the text — unverified',data.claims);
  out.append(make('h3','Political context'),make('p','Selected context: '+data.context));
  const backdrop=data.political_context;if(backdrop){out.append(make('p','From the article: '+backdrop.article),make('p','From supplied context: '+backdrop.supplied),make('p','Unknowns / conflicts: '+backdrop.unknowns));}
  out.append(make('h3','Policy ideology: '+data.leaning),make('p',data.rationale));
  const partisan=data.partisan_alignment;if(partisan)out.append(make('h3','Partisan alignment: '+partisan.stance),make('p','Target: '+partisan.target),make('p',partisan.rationale));
  const recent=data.recentContext;
  if(recent?.text){const notes=make('section',undefined,'analysis-context-note');notes.append(make('h3','Additional context supplied — unverified'),make('p',recent.text));if(recent.source){const source=make('p','Source: ');source.append(link(recent.source,recent.source));notes.append(source);}if(recent.date)notes.append(make('p','Context date: '+recent.date));out.append(notes);}
  if(data.researched_context){out.append(make('h3','Researched political background'),make('p',data.researched_context,'analysis-story-explanation'));}
  if(data.background_sources?.length){out.append(make('h3','Background references — separate from article evidence'));const references=make('ol');for(const source of data.background_sources){const li=make('li');li.value=source.number||0;li.append(link(source.title||source.url,source.url),make('p',(source.date||'Date unavailable')+' · '+source.relevance));references.append(li);}out.append(references);}
  out.append(make('h3','Supporting article quotations'));
  if(!data.evidence.length)out.append(make('p','No matching supporting quotations were returned.'));
  for(const entry of data.evidence){const quote=make('blockquote');quote.append(make('q',entry.quote),make('p',entry.explanation),make('small','Supports: '+(entry.supports==='both'?'policy ideology and partisan alignment':entry.supports==='partisan'?'partisan alignment':'policy ideology')));out.append(quote);}
  list('Limitations',data.limitations);
  state.analysisReport={title:state.analysisItem.title,source:state.analysisItem.source,url:$('analysis-url').value,data};
  $('analysis-export').hidden=false;
}
$('analysis-pdf').addEventListener('click',()=>{
  if(!state.analysisReport)return;
  const report=state.analysisReport;
  $('analysis-print-report')?.remove();
  const print=make('section',undefined,'analysis-print-report');print.id='analysis-print-report';
  print.append(make('p','News-OSINT · News analysis','print-brand'),make('h1',report.title));
  if(report.source)print.append(make('p','Publisher: '+report.source));
  const sourceLine=make('p','Article URL: ');sourceLine.append(link(report.url,report.url));
  print.append(sourceLine,make('p','Experimental AI assessment of supplied text; not a fact check or publisher rating.'));
  print.append($('analysis-results').cloneNode(true));print.lastChild.removeAttribute('id');
  document.body.append(print);
  const oldTitle=document.title;
  const filename=report.title.replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim().slice(0,120)||'Story';
  document.title='News-OSINT analysis - '+filename;document.body.classList.add('printing-analysis');
  const cleanup=()=>{document.title=oldTitle;document.body.classList.remove('printing-analysis');print.remove();};
  window.addEventListener('afterprint',cleanup,{once:true});
  try{window.print();}catch(error){window.removeEventListener('afterprint',cleanup);cleanup();toast('The print dialog could not open. Try again.');}
});
$('ai-check').addEventListener('click',checkAI);
$('analysis-close').addEventListener('click',()=>{$('analysis-dialog').close();});
$('analysis-settings').addEventListener('click',async()=>{$('analysis-dialog').close();await openSettings();daily.tab('ai');});
$('analysis-rss').addEventListener('click',useRSS);
$('analysis-url').addEventListener('input',updateAnalysisSourceLink);
$('analysis-paste').addEventListener('click',async()=>{
  const token=state.analysisToken;
  try{if(!navigator.clipboard?.readText)throw new Error('Clipboard access is unavailable. Click the text box and press Ctrl+V to paste.');
    const text=await navigator.clipboard.readText();if(token!==state.analysisToken)return;
    if(!text.trim())throw new Error('The clipboard contains no text. Copy the article text first, then paste here.');
    $('analysis-text').value=text.slice(0,20000);$('analysis-text').dispatchEvent(new Event('input'));
    if(text.length>20000)$('analysis-source-note').textContent='Pasted the first 20,000 characters; the remaining text was omitted.';
  }catch(error){if(token===state.analysisToken)$('analysis-source-note').textContent=error.name==='NotAllowedError'?'Clipboard access was blocked. Click the text box and press Ctrl+V to paste.':error.message;}
  $('analysis-text').focus();
});
$('analysis-mode').addEventListener('change',invalidateAnalysis);
$('analysis-kind').addEventListener('change',invalidateAnalysis);
$('analysis-context').addEventListener('change',()=>{$('analysis-custom-context').hidden=$('analysis-context').value!=='custom';invalidateAnalysis();});
$('analysis-context-custom').addEventListener('input',invalidateAnalysis);
for(const key of ['text','source','date'])$('analysis-recent-'+key).addEventListener('input',()=>{invalidateAnalysis();if(state.analysisItem){state.recentContexts??={};state.recentContexts[state.analysisItem.id]=Object.fromEntries(['text','source','date'].map(k=>[k,$('analysis-recent-'+k).value]));}});
$('analysis-text').addEventListener('input',()=>{invalidateAnalysis();$('analysis-kind').value='pasted';$('analysis-source-note').textContent='Edited or pasted text; check that it includes the article material you want assessed.';analysisTextChanged();});
async function loadAnalysisText(){
  const token=state.analysisToken,request=state.extractRequest=(state.extractRequest||0)+1,originalText=$('analysis-text').value;state.extracting=true;const button=$('analysis-extract');button.disabled=true;$('analysis-source-note').textContent='Fetching article text…';
  try{const data=await aiRequest('/api/ai/extract',{url:$('analysis-url').value.trim()});if(token!==state.analysisToken||request!==state.extractRequest)return;
    if(state.analysisBusy)return;
    if($('analysis-text').value!==originalText){$('analysis-source-note').textContent='Text changed while loading; your edits were kept. Load again to replace them.';return;}
    invalidateAnalysis();if(data.url){$('analysis-url').value=data.url;updateAnalysisSourceLink();}$('analysis-text').value=data.text;$('analysis-kind').value='extracted';$('analysis-source-note').textContent=data.notice+(data.truncated?' Truncated to 20,000 characters.':'');analysisTextChanged();
  }catch(error){if(token===state.analysisToken)$('analysis-source-note').textContent=error.message;}finally{if(request===state.extractRequest){state.extracting=false;button.disabled=!!state.analysisBusy;}}
}
$('analysis-extract').addEventListener('click',loadAnalysisText);
$('analysis-run').addEventListener('click',async()=>{
  const text=$('analysis-text').value.trim(),context=selectedPoliticalContext();
  if(text.length<200){$('analysis-status').textContent='Supply at least 200 characters. Load article text or paste a longer excerpt.';return;}
  if(!context){$('analysis-status').textContent='Enter the political context for the assessment.';return;}
  invalidateAnalysis();state.analysisBusy=true;$('analysis-status').textContent='Analyzing with '+(state.aiProvider==='antigravity'?'Antigravity':'Ollama')+'… This can take a few minutes. Closing the panel lets it continue; use Analyzing… in the header to reopen it.';
  state.analysisJob={item:{...state.analysisItem},provider:state.aiProvider,inputs:Object.fromEntries([...document.querySelectorAll('#analysis-dialog input[id],#analysis-dialog select[id],#analysis-dialog textarea[id]')].map(el=>[el.id,el.type==='checkbox'?el.checked:el.value])),sourceNote:$('analysis-source-note').textContent,unread:false};
  updateAnalysisIndicator();$('analysis-announcement').textContent='Analysis started for '+state.analysisJob.item.title;
  const controls=[...document.querySelectorAll('.analysis-inputs button,.analysis-inputs input,.analysis-inputs textarea,.analysis-inputs select')];controls.forEach(el=>el.disabled=true);
  const mode=$('analysis-mode').value;writeStore('news-osint.ai-mode.'+state.aiProvider,mode);state.agyResearch=$('analysis-background-research').checked;writeStore('news-osint.agy-research',state.agyResearch);writeStore('news-osint.ai-context',context);if(state.aiProvider==='ollama')writeStore('news-osint.ai-mode',mode);
  const started=Date.now();let progress={stage:'checking',characters:0};
  function showProgress(){const seconds=Math.floor((Date.now()-started)/1000),labels={antigravity:'Antigravity researching / composing the report',checking:'Checking provider / saved results',loading:'Loading model / reading article',generating:'Generating analysis',retrying:'Retrying with a shorter structured response',validating:'Checking supporting quotations'};
    $('analysis-status').textContent=`${labels[progress.stage]||'Analyzing'} · ${seconds}s elapsed`+(progress.characters?` · ${progress.characters.toLocaleString()} response characters received`:'')+'. You can close this panel; the header indicator will let you know when the analysis is ready.';
  }
  showProgress();const ticker=setInterval(showProgress,1000);
  try{const data=await streamAnalysis({provider:state.aiProvider,model:state.aiProvider==='antigravity'?state.agyModel:state.aiModel,background_research:state.agyResearch,url:$('analysis-url').value,title:state.analysisItem.title,text,kind:$('analysis-kind').value,context,mode,publication:state.analysisItem.source||'',published:state.analysisItem.published||'',recent_context:{text:$('analysis-recent-text').value.trim(),source:$('analysis-recent-source').value.trim(),date:$('analysis-recent-date').value}},event=>{progress=event;showProgress();});clearInterval(ticker);renderAnalysis(data);const job=state.analysisJob;job.data=data;job.unread=!$('analysis-dialog').open||document.hidden;job.message=data.cached?'Loaded saved analysis.':`Analysis ready in ${data.seconds}s. Matching requests reuse saved results for up to ${data.provider==='antigravity'?'24 hours':'30 days'}.`;$('analysis-status').textContent=job.message;$('analysis-announcement').textContent='Analysis ready for '+job.item.title+'. Use the header button to view the report.';}

  catch(error){state.analysisJob.error=error.message;$('analysis-status').textContent=error.message;$('analysis-announcement').textContent='Analysis failed for '+state.analysisJob.item.title+'. Open the header indicator for details.';}finally{clearInterval(ticker);state.analysisBusy=false;updateAnalysisIndicator();controls.forEach(el=>el.disabled=false);$('analysis-extract').disabled=!!state.extracting;$('analysis-rss').disabled=!(state.analysisItem.summary||'').trim();}
});

const workspace=readStore('news-osint.workspace',{});
state.mapMode=mapMode(readStore('news-osint.map-style',null));
const markerOptions=readStore('news-osint.marker-options',{});
state.markerStyle=['auto','dot','pin','crosshair'].includes(markerOptions?.style)?markerOptions.style:'auto';
state.markerSize=['extra-small','small','medium','large'].includes(markerOptions?.size)?markerOptions.size:'medium';
state.activeMarkerId=null;
state.restoringWorkspace=true;
state.bookmarks=readStore('news-osint.bookmarks',{});state.view=workspace.view==='saved'?'saved':'news';
state.reference=workspace.reference||null;
function storyById(id){return daily.items.find(item=>item.id===id)||state.items.find(item=>item.id===id)||state.bookmarks[id]?.item;}
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=make('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function saveBookmarks(){daily?.clippings();writeStore('news-osint.bookmarks',state.bookmarks);$('saved-view').textContent='Saved'+(Object.keys(state.bookmarks).length?' ('+Object.keys(state.bookmarks).length+')':'');}
function bookmarkDetails(item,record) {
  const details=make('details',undefined,'bookmark-notes');details.open=state.view==='saved';details.append(make('summary','Notes & references'));
  const label=make('label','Research notes');const note=make('textarea');note.rows=4;note.maxLength=10000;note.placeholder='What matters about this story?';note.value=record.note||'';note.addEventListener('input',()=>{record.note=note.value;saveBookmarks();});label.append(note);details.append(label);
  const attachments=make('div',undefined,'bookmark-attachments');
  function renderAttachments(){attachments.replaceChildren();
    if(record.location)attachments.append(button('⌖ '+record.location.title,()=>choosePlace(record.location,item)),button('Remove location',()=>{delete record.location;saveBookmarks();renderAttachments();}));
    if(record.reference)attachments.append(button('Wikipedia: '+record.reference.title,()=>{document.body.classList.remove('hide-right');showReference(record.reference.pageid,record.reference.title,record.reference.context,record.reference.topic);}),button('Remove reference',()=>{delete record.reference;saveBookmarks();renderAttachments();}));
  }
  renderAttachments();details.append(attachments);
  const controls=make('div',undefined,'bookmark-attach-actions');controls.append(button('Attach current reference',()=>{if(!state.reference){toast('Select a Wikipedia article first.');return;}record.reference={...state.reference};saveBookmarks();renderAttachments();}),button('Attach current map location',()=>{if(!state.place){toast('Select a location first.');return;}record.location={...state.place};saveBookmarks();renderAttachments();}));details.append(controls);return details;
}

function saveWorkspace(){
  if(state.restoringWorkspace)return;
  const map=state.map?{center:state.map.getCenter().toArray(),zoom:state.map.getZoom(),bearing:state.map.getBearing(),pitch:state.map.getPitch()}:workspace.map;
  writeStore('news-osint.workspace',{map,reference:state.reference,place:state.place,selected:state.selected,view:state.view,
    panels:{left:document.body.classList.contains('hide-left'),right:document.body.classList.contains('hide-right'),expanded:document.body.classList.contains('map-expanded'),mobile:innerWidth<=760}});
}
function setView(view){state.view=view;document.body.classList.remove('map-expanded');$('expand-map').textContent='⤢ Expand';renderStories();saveWorkspace();}

function updateResearchQuery(){
  if($('research-preset').value==='custom')return;
  try{$('research-query').value=googleResearchQuery({subject:$('research-subject').value,preset:$('research-preset').value,site:$('research-sites').value,after:$('research-after').value,before:$('research-before').value,exclude:$('research-exclude').value});state.researchError=null;$('research-status').textContent='';}
  catch(error){state.researchError=error.message;$('research-status').textContent=error.message;}
}
function openResearch(subject='',query=null){hideSelectionTools();$('research-subject').value=subject;$('research-preset').value=query?'custom':'general';for(const id of ['sites','after','before','exclude'])$('research-'+id).value='';$('research-status').textContent='';if(query)$('research-query').value=query;else updateResearchQuery();$('research-dialog').showModal();}
function researchUrl(){if($('research-preset').value!=='custom'){updateResearchQuery();if(state.researchError)throw new Error(state.researchError);}const q=$('research-query').value.trim();if(!q)throw new Error('Enter a search query.');return 'https://www.google.com/search?'+new URLSearchParams({q});}

function renderSourceFilters(sources, selected=null) {
  const fieldset=$('source-filters');fieldset.replaceChildren(make('legend','Sources'));
  for (const source of sources.filter(s=>s.enabled)) {
    const label=make('label');const input=make('input');input.type='checkbox';input.value=source.id;
    input.checked=selected===null||selected.has(source.id);label.append(input,document.createTextNode(source.name));fieldset.append(label);
  }
  if(!sources.some(s=>s.enabled))fieldset.append(make('p','Enable or add feeds in Settings.','muted'));
}

async function loadSources() {
  let data;try{data=await get('/api/sources');writeStore('news-osint.source-cache',data);}catch(error){data=readStore('news-osint.source-cache',null);if(!data)throw error;}
  state.sources=data.sources;
  const saved=readStore('news-osint.filters',null);
  const known=new Set(readStore('news-osint.known-sources',['google','bbc','guardian','aljazeera','npr','france24']));
  const selected=saved&&typeof saved.sources==='string'?new Set(saved.sources.split(',')):null;
  if(selected)for(const source of data.sources)if(!known.has(source.id)&&source.enabled)selected.add(source.id);
  renderSourceFilters(data.sources,selected);
  writeStore('news-osint.known-sources',data.sources.map(s=>s.id));
}

async function settingsRequest(path,data) {
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-News-OSINT':'settings'},body:JSON.stringify(data)});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'Settings request failed.');return result;
}

function renderSettingsSources() {
  daily.sourceChoices();
  const list=$('settings-sources');list.replaceChildren();
  if(!state.sourceDraft.length)list.append(make('p','No sources in the list. Add a feed below.','muted'));
  for(const [index,source] of state.sourceDraft.entries()) {
    const card=make('div',undefined,'source-editor');card.dataset.sourceId=source.id;
    const nameLabel=make('label','Name');const name=make('input');name.value=source.name;name.maxLength=120;name.required=true;name.setAttribute('aria-label','Source name');name.addEventListener('input',()=>source.name=name.value);nameLabel.append(name);
    const urlLabel=make('label','Feed URL');const url=make('input');url.type='url';url.value=source.url;url.maxLength=4000;url.required=true;url.setAttribute('aria-label','Feed URL');url.addEventListener('input',()=>source.url=url.value);urlLabel.append(url);
    const controls=make('div',undefined,'source-editor-actions');const enabledLabel=make('label');const enabled=make('input');enabled.type='checkbox';enabled.checked=source.enabled;enabled.addEventListener('change',()=>source.enabled=enabled.checked);enabledLabel.append(enabled,document.createTextNode('Enabled'));
    const ordering=make('div',undefined,'source-order-controls');ordering.setAttribute('role','group');ordering.setAttribute('aria-label','Reorder '+source.name);
    for(const [arrow,offset] of [['↑',-1],['↓',1]]){
      const move=button(arrow,()=>{
        const next=index+offset;[state.sourceDraft[index],state.sourceDraft[next]]=[state.sourceDraft[next],state.sourceDraft[index]];renderSettingsSources();
        const row=list.querySelector('[data-source-id="'+source.id+'"]');
        const focus=row.querySelector('[data-source-offset="'+offset+'"]:not(:disabled)')||row.querySelector('[data-source-offset]:not(:disabled)');focus?.focus();
      });
      move.dataset.sourceOffset=offset;move.disabled=index+offset<0||index+offset>=state.sourceDraft.length;
      move.setAttribute('aria-label','Move '+source.name+(offset<0?' up':' down'));move.title=move.getAttribute('aria-label');ordering.append(move);
    }
    const status=make('span',undefined,'feed-test-status');status.setAttribute('role','status');
    const check=button('Test feed',async()=>{
      if(!url.reportValidity())return;check.disabled=true;status.textContent='Checking…';
      try{const result=await settingsRequest('/api/sources/test',{id:source.id,url:source.url});status.textContent=`${result.count} ${result.count===1?'story':'stories'} found`;status.title=result.sample||'This feed is valid but currently empty.';}
      catch(error){status.textContent=error.message;}
      finally{check.disabled=false;}
    });
    const remove=button('Remove',()=>{state.sourceDraft=state.sourceDraft.filter(s=>s.id!==source.id);renderSettingsSources();});remove.setAttribute('aria-label','Remove '+source.name);
    controls.append(enabledLabel,ordering,check,remove);card.append(nameLabel,urlLabel,controls,status);
    if(source.id==='google')card.append(make('small','The default Google News URL also supports topic searches. A different URL is treated as a regular feed.','muted'));
    list.append(card);
  }
}

async function openSettings() {
  $('settings-open').disabled=true;
  try {
    const data=await get('/api/sources');state.sourceDraft=data.sources.map(s=>({...s}));renderSettingsSources();
    $('map-style-choice').value=state.mapMode;
    $('marker-style-choice').value=state.markerStyle;
    $('marker-size-choice').value=state.markerSize;
    $('ai-provider').value=state.aiProvider;$('ai-background-research').checked=state.agyResearch;renderAIModels(state.aiProvider);
    daily.prepareSettings();$('settings-status').textContent='';$('add-feed-form').reset();$('settings-dialog').showModal();
  } catch(error){toast(error.message);}
  finally{$('settings-open').disabled=false;}
}

async function saveSettings() {
  for(const id of ['daily-reader-width','daily-reader-height'])if(!$(id).checkValidity()){daily.tab('appearance');$(id).reportValidity();return;}
  for(const input of document.querySelectorAll('.source-editor input:not([type=checkbox])'))if(!input.checkValidity()){daily.tab('news');input.reportValidity();return;}
  const previous=new Set((state.sources||[]).filter(s=>s.enabled).map(s=>s.id));
  const selected=new Set(filters().sources.split(','));$('settings-save').disabled=true;$('settings-status').textContent='Saving…';
  try {
    const data=await settingsRequest('/api/sources',{sources:state.sourceDraft});
    const sourcesChanged=JSON.stringify(state.sources)!==JSON.stringify(data.sources);state.sources=data.sources;writeStore('news-osint.source-cache',data);
    for(const source of data.sources)if(source.enabled&&!previous.has(source.id))selected.add(source.id);
    renderSourceFilters(data.sources,selected);writeStore('news-osint.known-sources',data.sources.map(s=>s.id));
    applyMapMode($('map-style-choice').value);
    state.markerStyle=$('marker-style-choice').value;state.markerSize=$('marker-size-choice').value;
    writeStore('news-osint.marker-options',{style:state.markerStyle,size:state.markerSize});updateMarkerAppearance();
    state.aiProvider=$('ai-provider').value;writeStore('news-osint.ai-provider',state.aiProvider);if(state.aiProvider==='antigravity'){state.agyModel=$('ai-model').value;writeStore('news-osint.agy-model',state.agyModel);}else{state.aiModel=$('ai-model').value;writeStore('news-osint.ai-model',state.aiModel);}state.agyResearch=$('ai-background-research').checked;writeStore('news-osint.agy-research',state.agyResearch);
    const previousMapHome=JSON.stringify(researchMapHome());await daily.saveSettings();const home=researchMapHome();if(home&&JSON.stringify(home)!==previousMapHome)state.map?.flyTo({center:[home.lon,home.lat],zoom:8});writeStore('news-osint.ai-context',politicalContexts[$('daily-ai-context').value]);$('settings-dialog').close();toast('Settings saved.');if(sourcesChanged&&state.appView==='desk')loadNews();
  } catch(error){$('settings-status').textContent=error.message;}
  finally{$('settings-save').disabled=false;}
}

async function loadNews(options={}) {
  if(!options?.background){state.view='news';document.body.classList.remove('map-expanded');$('expand-map').textContent='⤢ Expand';}
  const request = ++state.request;
  const active = filters(); writeStore('news-osint.filters', active);
  $('stories').setAttribute('aria-busy', 'true'); $('refresh-now').disabled = true;
  $('search-news').setAttribute('aria-busy','true');$('search-news-label').textContent='Searching…';
  if(state.view!=='saved'){$('results-title').textContent=active.q?'Search coverage':'Latest coverage';$('result-count').textContent=active.q?'Searching for “'+active.q+'”…':'Checking selected feeds…';}
  $('footer-status').textContent = 'Checking sources…'; $('news-notice').hidden = true;
  try {
    const data = await get('/api/news?' + new URLSearchParams(active));
    if (request !== state.request) return;
    state.coverageQuery=active.q;state.items = data.items;writeStore('news-osint.last-news',{data,filters:active});
    if(state.view!=='saved')renderStories();syncMarkers();
    $('checked-at').textContent = 'Checked ' + new Date(data.checkedAt * 1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
    const health = $('source-health'); health.replaceChildren();
    for (const source of data.sources) {
      const row = make('div', undefined, 'source-row'); row.dataset.state = source.status;
      const name = make('span'); name.append(make('i'), document.createTextNode(source.name));
      const description = source.status === 'error' ? 'NO CACHE' : `${source.count} · ${source.status === 'cached' ? 'OFFLINE CACHE' : 'COLLECTED'}`;
      row.append(name, make('span', description));
      row.title = source.fetchedAt ? 'Last collected ' + dateLabel(source.fetchedAt) : source.error || '';
      health.append(row);
      if(source.fetchedAt)health.append(make('div','Collected '+dateLabel(source.fetchedAt),'source-collected'));
    }
    const unavailable = data.sources.filter(s => s.status !== 'ok');
    if (unavailable.length) { $('news-notice').hidden = false; $('news-notice').textContent = unavailable.map(s => `${s.name}: ${s.status === 'cached' ? 'showing previously collected stories' : 'temporarily unavailable'}`).join(' · '); }
    $('footer-status').textContent = `${data.sources.filter(s => s.status !== 'error').length}/${data.sources.length} sources · RSS refresh cache: 5 min`;
    $('connection-status').textContent=!navigator.onLine?'Offline · showing collected coverage':data.sources.some(s=>s.status==='cached')?'Using cached coverage':unavailable.length?unavailable.length+' sources unavailable':'Coverage current';
    saveWorkspace();
  } catch (error) {
    if (request !== state.request) return;
    const last=readStore('news-osint.last-news',null),matches=last&&JSON.stringify(last.filters)===JSON.stringify(active);state.coverageQuery=active.q;
    if(matches){state.items=last.data.items;if(state.view!=='saved')renderStories();syncMarkers();}
    else if(state.view!=='saved'){state.items=[];renderStories();}
    $('news-notice').hidden = false; $('news-notice').textContent = error.message + (matches?' Showing saved results checked '+dateLabel(last.data.checkedAt)+'.':' No saved results for this search.');
    $('connection-status').textContent='Refresh unavailable · cached data only';
    $('footer-status').textContent = 'News refresh failed';
    if(state.view!=='saved')$('result-count').textContent=(matches?'Saved results':'Search failed')+(active.q?' for “'+active.q+'”':'');
  } finally { if (request === state.request) { $('stories').setAttribute('aria-busy', 'false'); $('refresh-now').disabled = false;$('search-news').setAttribute('aria-busy','false');$('search-news-label').textContent='Search news'; } }
}

function renderStories() {
  hideSelectionTools();
  const saved=state.view==='saved',query=state.coverageQuery??filters().q;
  const items=saved?Object.values(state.bookmarks).sort((a,b)=>b.savedAt-a.savedAt).map(record=>record.item):state.items;
  const groups=!saved&&$('group-coverage').checked?groupCoverage(items):items.map(item=>[item]);
  $('results-title').textContent=saved?'Saved research':query?'Search coverage':'Latest coverage';
  $('result-count').textContent=`${items.length} ${saved?'saved stories':'stories'}`+(!saved&&groups.length<items.length?` · ${groups.length} groups`:'')+(!saved&&query?' for “'+query+'”':'');
  $('view-news').hidden=!saved;$('export-research').hidden=!saved;$('group-coverage').parentElement.hidden=saved;
  $('saved-view').setAttribute('aria-pressed',String(saved));
  $('checked-at').hidden=saved;$('refresh-now').hidden=saved;
  const fragment=document.createDocumentFragment();
  if(!items.length)fragment.append(empty(saved?'No saved stories yet.':'No matching coverage.',saved?'Use Save on a story to keep it with your notes and references.':'Try broader terms, a longer date range, or more sources.'));
  for(const group of groups){
    if(group.length===1){fragment.append(makeStory(group[0]));continue;}
    const container=make('section',undefined,'coverage-group');container.append(make('div',`${group.length} reports · similar headlines`,'coverage-label'),makeStory(group[0]));
    const others=make('details',undefined,'other-coverage');others.append(make('summary',`Other coverage (${group.length-1})`));
    for(const item of group.slice(1))others.append(makeStory(item));container.append(others);fragment.append(container);
  }
  $('stories').replaceChildren(fragment);saveBookmarks();
}
function makeStory(item) {
  const article=make('article',undefined,'story'+(state.selected===item.id?' selected':''));article.dataset.id=item.id;
  const meta=make('div',undefined,'story-meta');meta.append(make('span',item.source,'source-tag'));
  if(item.via)meta.append(make('span','via '+item.via));meta.append(make('span','·'),make('time',dateLabel(item.timestamp)));
  const thumbnail=storyThumbnail(item);if(thumbnail)article.append(thumbnail);
  article.append(meta,make('h3',item.title,'research-text'));if(item.summary)article.append(make('p',item.summary,'research-text'));
  const actions=make('div',undefined,'story-actions');actions.append(button('Analyze',()=>openAnalysis(item)));actions.append(articleLink('Read article ↗',item.url));
  const external=link('Open in browser ↗',item.url);external.className='external-story-link';actions.append(external);
  actions.append(button(state.bookmarks[item.id]?'Saved ✓':'Save',()=>{
    if(state.bookmarks[item.id])delete state.bookmarks[item.id];
    else state.bookmarks[item.id]={item:{...item},savedAt:Date.now(),note:'',location:readStore('news-osint.locations',{})[item.id]||null};
    saveBookmarks();renderStories();
  }),button('Locate',()=>locateStory(item)),button('Copy link',async()=>{try{await navigator.clipboard.writeText(item.url);toast('Story link copied.');}catch{toast('Could not copy. Open the publisher link to copy its address.');}}));
  article.append(actions);
  const location=readStore('news-osint.locations',{})[item.id]||state.bookmarks[item.id]?.location;
  if(location){const chosen=button('⌖ '+location.title+' · manually linked',()=>choosePlace(location,item));chosen.className='story-location';article.append(chosen);}
  if(state.bookmarks[item.id])article.append(bookmarkDetails(item,state.bookmarks[item.id]));return article;
}

let selectingText=false, researchSelection=null;
function hideSelectionTools() { $('selection-tools').hidden=true;researchSelection=null; }
function showSelectionTools() {
  if(selectingText || $('settings-dialog').open || $('research-dialog').open || $('analysis-dialog').open)return;
  const selection=window.getSelection();
  if(!selection || selection.isCollapsed || selection.rangeCount!==1){hideSelectionTools();return;}
  const text=selection.toString().replace(/\s+/g,' ').trim();
  const element=node=>node?.nodeType===Node.ELEMENT_NODE?node:node?.parentElement;
  const start=element(selection.anchorNode)?.closest('.research-text');
  const end=element(selection.focusNode)?.closest('.research-text');
  const story=start?.closest('.story');
  if(!text || text.length>180 || !story || !$('stories').contains(story) || story!==end?.closest('.story')){hideSelectionTools();return;}
  const range=selection.getRangeAt(0),rect=range.getBoundingClientRect();
  const bounds=$('stories').getBoundingClientRect();
  if(rect.bottom<bounds.top || rect.top>bounds.bottom){hideSelectionTools();return;}
  researchSelection={text,storyId:story.dataset.id};
  const tools=$('selection-tools');$('selection-label').textContent=text;tools.hidden=false;
  const width=tools.offsetWidth,height=tools.offsetHeight;
  tools.style.left=Math.max(8,Math.min(rect.left+(rect.width-width)/2,innerWidth-width-8))+'px';
  const above=rect.top-height-10;
  tools.style.top=Math.max(8,Math.min(above>=8?above:rect.bottom+10,innerHeight-height-8))+'px';
}
function researchSelected(action) {
  const chosen=researchSelection;if(!chosen)return;
  hideSelectionTools();window.getSelection()?.removeAllRanges();
  document.body.classList.remove('map-expanded');$('expand-map').textContent='⤢ Expand';
  if(action==='wikipedia') {
    document.body.classList.remove('hide-left');if(innerWidth<=760)document.body.classList.add('hide-right');
    switchSearchTab('wikipedia');$('wiki-query').value=chosen.text;$('left').scrollTo({top:0});$('wiki-query').focus({preventScroll:true});searchWikipedia();
  } else if(action==='map') {
    document.body.classList.remove('hide-right');if(innerWidth<=760)document.body.classList.add('hide-left');
    state.pendingStory=storyById(chosen.storyId)||null;
    $('place-query').value=chosen.text;$('right').scrollTo({top:0});$('place-query').focus({preventScroll:true});findPlaces(chosen.text);
  } else if(action==='research') {
    openResearch(chosen.text);
  } else if(action==='news') {
    document.body.classList.remove('hide-left');if(innerWidth<=760)document.body.classList.add('hide-right');
    switchSearchTab('news');$('query').value='"'+chosen.text.replaceAll('"','')+'"';$('left').scrollTo({top:0});$('query').focus({preventScroll:true});loadNews();
  }
}

document.addEventListener('pointerdown',event=>{
  if($('selection-tools').contains(event.target))return;
  if(!$('stories').contains(event.target)&&!$('selection-tools').hidden)window.getSelection()?.removeAllRanges();
  selectingText=$('stories').contains(event.target);hideSelectionTools();
});
document.addEventListener('pointerup',()=>{const wasSelecting=selectingText;selectingText=false;if(wasSelecting)requestAnimationFrame(showSelectionTools);});
document.addEventListener('pointercancel',()=>{selectingText=false;hideSelectionTools();});
document.addEventListener('selectionchange',()=>{if(!selectingText)requestAnimationFrame(showSelectionTools);});
$('selection-tools').addEventListener('pointerdown',event=>{if(event.pointerType==='mouse')event.preventDefault();});
for(const action of ['wikipedia','map','news','research'])$('selection-'+action).addEventListener('click',()=>researchSelected(action));
$('selection-tools').addEventListener('keydown',event=>{
  if(['ArrowLeft','ArrowRight'].includes(event.key)) {
    event.preventDefault();const buttons=[...$('selection-tools').querySelectorAll('button')];const index=buttons.indexOf(document.activeElement);buttons[(index+(event.key==='ArrowRight'?1:buttons.length-1))%buttons.length].focus();
  }
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('selection-tools').hidden){hideSelectionTools();window.getSelection()?.removeAllRanges();}});
document.addEventListener('scroll',hideSelectionTools,true);
window.addEventListener('resize',hideSelectionTools);

function locateStory(item) {
  state.selected = item.id; state.pendingStory = item; renderStories();
  document.body.classList.remove('hide-right');
  $('place-results').replaceChildren(make('p', 'Enter a place mentioned in this story, then choose a match. The pin records your selection, not a verified event location.'));
  $('place-query').focus();
  $('footer-status').textContent = 'Locate: ' + item.title;
}

async function findPlaces(query) {
  const request = ++state.placeRequest;
  $('place-results').replaceChildren(make('p', 'Finding places…'));
  try {
    const results = await get('/api/places?' + new URLSearchParams({q: query}));
    if (request !== state.placeRequest) return;
    $('place-results').replaceChildren();
    if (!results.length) { $('place-results').append(make('p', 'No geolocated article found. Try the city and country, another spelling, or latitude, longitude.')); return; }
    for (const place of results) {
      const choice = button(place.title, () => choosePlace(place, state.pendingStory)); choice.className = 'place-choice';
      if (place.description) choice.append(make('small', place.description));
      $('place-results').append(choice);
    }
  } catch (error) { if (request === state.placeRequest) $('place-results').replaceChildren(make('p', error.message)); }
}

function switchSearchTab(tab) {
  const wikipedia = tab === 'wikipedia';
  for (const name of ['news','wikipedia']) {
    const selected = name === (wikipedia ? 'wikipedia' : 'news');
    $('tab-'+name).setAttribute('aria-selected', String(selected));
    $('tab-'+name).tabIndex = selected ? 0 : -1;
  }
  $('news-controls').hidden = wikipedia; $('wiki-controls').hidden = !wikipedia;
  writeStore('news-osint.search-tab', wikipedia ? 'wikipedia' : 'news');
}

async function searchWikipedia(options={}) {
  const query = $('wiki-query').value.trim();
  if (!query) { $('wiki-query').focus(); return; }
  const request = state.wikiRequest = (state.wikiRequest || 0) + 1;
  if(!options.linked&&state.linkedSubject&&state.linkedSubject.token===state.subjectRequest){state.subjectRequest++;state.linkedSubject.status.textContent='Wikipedia search: '+query+' · News and map unchanged.';}
  writeStore('news-osint.wiki-query', query);
  const results = $('wiki-results'); results.replaceChildren(make('p','Searching Wikipedia…','muted')); results.setAttribute('aria-busy','true');
  try {
    const data = await get((options.linked?'/api/research-subject?':'/api/wiki-search?') + new URLSearchParams({q:query}));
    if (request !== state.wikiRequest||query!==$('wiki-query').value.trim()) return;
    const entries=options.linked?data.entries:data;
    results.replaceChildren();
    if (!entries.length) results.append(make('p','No matching articles. Try another name or a broader subject.','muted'));
    for (const entry of entries) {
      const item = button(entry.title, () => {
        state.pendingStory = null;
        document.body.classList.remove('hide-right','map-expanded'); $('expand-map').textContent = '⤢ Expand';
        showReference(entry.pageid,entry.title,'WIKIPEDIA REFERENCE',true,true);
        if (innerWidth<=760) document.body.classList.add('hide-left');
      });
      item.className = 'wiki-result';
      if (entry.description) item.append(make('small',entry.description));
      results.append(item);
    }
    if(options.onResolved)options.onResolved(data);
  } catch (error) { if (request===state.wikiRequest){results.replaceChildren(make('p',error.message,'muted'));options.onError?.(error);} }
  finally { if(request===state.wikiRequest) results.setAttribute('aria-busy','false'); }
}

function updateMarkerAppearance() {
  const entries=[...state.markers,...(state.placeMarker?[{id:null,marker:state.placeMarker}]:[])];
  for(const {id,marker} of entries){
    const element=marker.getElement();const active=id===state.activeMarkerId;
    element.dataset.shape=state.markerStyle==='auto'?(active?'pin':'dot'):state.markerStyle;
    element.dataset.size=state.markerSize;element.classList.toggle('is-active',active);
    element.setAttribute('aria-pressed',String(active));
  }
}

function addMarker(place, item = null) {
  if (!state.map) return;
  if (!item && state.placeMarker) state.placeMarker.remove();
  if (item) { const previous = state.markers.find(m => m.id === item.id); if (previous) previous.marker.remove(); state.markers = state.markers.filter(m => m.id !== item.id); }
  const element = make('button', undefined, 'map-pin'); element.type = 'button'; element.setAttribute('aria-label', item ? item.title : place.title);
  element.title=item?`${place.title}: ${item.title}`:place.title;
  const glyph=make('span',undefined,'map-pin-glyph');glyph.setAttribute('aria-hidden','true');element.append(glyph);
  const content = make('div'); content.append(make('strong', place.title));
  if (item) { content.append(make('p', item.title), articleLink('Read story ↗', item.url), make('p', 'Manually linked location')); }
  const marker = new maplibregl.Marker({element}).setLngLat([place.lon, place.lat]).setPopup(new maplibregl.Popup({offset:12}).setDOMContent(content)).addTo(state.map);
  element.addEventListener('click', () => { state.activeMarkerId=item?.id??null;updateMarkerAppearance();if (item) { state.selected = item.id; renderStories(); document.querySelector(`[data-id="${item.id}"]`)?.scrollIntoView({block:'nearest',behavior:'smooth'}); } });
  if (item) state.markers.push({id:item.id, marker}); else state.placeMarker = marker;
  updateMarkerAppearance();
}

function syncMarkers() {
  if (!state.map) return;
  const locations = readStore('news-osint.locations', {});
  const activeIds = new Set(state.items.map(item => item.id));
  for (const old of state.markers) if (!activeIds.has(old.id)) old.marker.remove();
  state.markers = state.markers.filter(old => activeIds.has(old.id));
  for (const item of state.items) if (locations[item.id] && !state.markers.some(old => old.id === item.id)) addMarker(locations[item.id], item);
}

function setMapPlace(place, item = null) {
  ++state.placeRequest;
  state.place = place; state.pendingStory = null; $('place-query').value = place.title; $('place-results').replaceChildren();
  $('coordinates').textContent = `${Number(place.lat).toFixed(3)}°, ${Number(place.lon).toFixed(3)}°`;
  const zoom=Number.isFinite(place.zoom)?place.zoom:place.title.includes(',')&&!place.pageid?10:8;
  state.mapTarget={center:[place.lon,place.lat],zoom};
  if (state.map) { state.map.resize(); state.map.flyTo({...state.mapTarget,essential:false});state.mapTarget=null; }
  state.activeMarkerId=item?.id??null;
  if(item&&state.placeMarker){state.placeMarker.remove();state.placeMarker=null;}
  addMarker(place, item);
  if (item) { const locations = readStore('news-osint.locations', {}); locations[item.id] = place; writeStore('news-osint.locations', locations);if(state.bookmarks[item.id]){state.bookmarks[item.id].location={...place};saveBookmarks();}renderStories(); }
  saveWorkspace();
  $('right').scrollTo({top:0,behavior:'smooth'});
}

async function choosePlace(place, item = null) {
  setMapPlace(place,item);
  if (!place.pageid) { ++state.profileRequest; const info=$('location-info'); info.replaceChildren(make('h2',place.title),make('p', 'Coordinate selected. Search for a nearby city to load its Wikipedia profile.', 'muted')); return; }
  await showReference(place.pageid,place.title,'PLACE CONTEXT');
}

async function showReference(pageid, title, context, topic=false, mapIfPlace=false) {
  const request = ++state.profileRequest, placeRequest=state.placeRequest;
  const info = $('location-info'); info.replaceChildren(make('span',context,'eyebrow'),make('h2',title));
  info.append(make('p', 'Loading Wikipedia and Wikidata…', 'muted'));
  try {
    let data;
    try{data=await get('/api/profile?id='+encodeURIComponent(pageid));const cache=readStore('news-osint.reference-cache',{});cache[pageid]=data;const keys=Object.keys(cache);if(keys.length>12)delete cache[keys.find(key=>key!==String(pageid))];writeStore('news-osint.reference-cache',cache);}
    catch(error){data=readStore('news-osint.reference-cache',{})[pageid];if(!data)throw error;data={...data,cacheStale:true};}
    if (request !== state.profileRequest) return;
    state.reference={pageid:data.pageid,title:data.title,context,topic};
    const centeredPlace=mapIfPlace&&data.place&&placeRequest===state.placeRequest;
    if(centeredPlace)setMapPlace(data.place);
    saveWorkspace();
    info.replaceChildren(make('span', context, 'eyebrow'), make('h2', data.title));
    if(mapIfPlace&&data.placeVerificationUnavailable)info.append(make('p','Place verification unavailable. The map is unchanged; Show on map can select this article’s coordinates.','muted'));
    if(data.cacheStale)info.append(make('p','Cached background · the source could not be refreshed.','cache-notice'));
    const crumbs = make('div', undefined, 'breadcrumbs');
    for (const parent of data.hierarchy) { const control = button(parent.label + ' ↗', () => { state.pendingStory = null; findPlaces(parent.title); }); control.title = 'Find ' + parent.role.toLowerCase(); crumbs.append(control); }
    info.append(crumbs);
    for (const fact of data.facts) { const row = make('div', undefined, 'fact'); row.append(make('span', fact.label), make('strong', fact.value)); info.append(row); }
    const filter = button('Search news about this ↗', () => { $('query').value = '"' + data.title.replace(/\s*\([^)]*\)\s*$/, '').replaceAll('"','') + '"'; switchSearchTab('news'); loadNews(); if (innerWidth <= 760) document.body.classList.add('hide-right'); }); filter.className = 'primary'; info.append(filter);
    const reading = make('div',undefined,'reference-actions'); reading.append(articleLink('Read full article ↗',data.url));
    if (topic && data.coordinates) reading.append(button('Show on map',()=>choosePlace({pageid:data.pageid,title:data.title,lat:data.coordinates.lat,lon:data.coordinates.lon})));
    info.append(reading);
    const excerpt = data.extract || 'No introduction is available for this article.';
    const text = make('p', excerpt.length > 1050 ? excerpt.slice(0, 1050).replace(/\s+\S*$/, '') + '…' : excerpt, 'muted'); info.append(text);
    if (excerpt.length > 1050) info.append(button('Read more background', (event) => { text.textContent = excerpt; event.currentTarget.remove(); }));
    if (data.notice) info.append(make('p', data.notice, 'muted'));
    if (data.infobox?.length) {
      const facts = make('details', undefined, 'wiki-facts'); facts.open = true;
      facts.append(make('summary', 'Wikipedia facts'));
      const table = make('dl');
      for (const fact of data.infobox) table.append(make('dt', fact.label), make('dd', fact.value));
      facts.append(table); info.append(facts);
    } else if (data.infoboxNotice) info.append(make('p', data.infoboxNotice, 'muted'));
    else info.append(make('p', 'This article has no facts table available.', 'attribution'));
    if (data.sections?.length) {
      const sections = make('section',undefined,'wiki-sections'); sections.append(make('h3','Explore this article'));
      for (const section of data.sections) {
        const details = make('details'); details.append(make('summary',section.title));
        const body = make('p',undefined,'section-text muted'); details.append(body);
        let loaded=false, loading=false;
        details.addEventListener('toggle',async()=>{
          if (!details.open || loaded || loading) return;
          loading=true; body.textContent='Loading section…';
          try { const result=await get('/api/wiki-section?'+new URLSearchParams({id:data.pageid,section:section.index})); body.textContent=result.text||'No readable text in this section.';loaded=true; }
          catch(error) { body.textContent=error.message+' Close and reopen this section to retry.'; }
          finally { loading=false; }
        });
        sections.append(details);
      }
      info.append(sections);
    }
    const sources = make('div', undefined, 'profile-links'); sources.append(link('Wikipedia ↗', data.url));
    if (data.wikidata) sources.append(link('Wikidata ↗', 'https://www.wikidata.org/wiki/' + data.wikidata));
    info.append(sources, make('p', 'Wikipedia text: CC BY-SA 4.0 · Wikidata: CC0. Background information may lag current events.', 'attribution'));
    if(topic&&!state.restoringWorkspace&&!centeredPlace) info.scrollIntoView({block:'start',behavior:'smooth'});
  } catch (error) { if (request === state.profileRequest) info.replaceChildren(make('h2', title), make('p', error.message, 'muted')); }
}

function renderSaved() {
  const saved = readStore('news-osint.saved', []); $('saved-count').textContent = saved.length;
  $('saved-list').replaceChildren();
  if (!saved.length) $('saved-list').append(make('p', 'Keep a useful query here to return to it later.'));
  saved.forEach((entry, index) => {
    const row = make('div', undefined, 'saved-item');
    row.append(button(entry.kind==='research'?'Research: '+entry.q:entry.q || 'All coverage', () => { if(entry.kind==='research')openResearch(entry.subject,entry.q);else{restoreFilters(entry);loadNews();} }), button('×', () => { saved.splice(index,1); writeStore('news-osint.saved', saved); renderSaved(); }));
    row.lastChild.setAttribute('aria-label', 'Remove saved search ' + (entry.q || 'All coverage')); $('saved-list').append(row);
  });
}

async function loadBaseMapStyle(){
  try{
    const base=await get(MAP_STYLE_URL);
    if(base.version!==8||!Array.isArray(base.layers))throw new Error('Invalid map style');
    writeStore('news-osint.map-base-style',base);return base;
  }catch(error){
    const cached=readStore('news-osint.map-base-style',null);
    if(cached?.version===8&&Array.isArray(cached.layers))return cached;
    throw error;
  }
}
function applyMapMode(choice){
  const mode=mapMode(choice);
  writeStore('news-osint.map-style',mode);
  if(mode===state.mapMode)return;
  state.mapMode=mode;
  if(state.map&&state.baseMapStyle){
    $('map-status').hidden=false;$('map-status').textContent='Loading '+(mode==='stardock'?'overview':'detailed map')+'…';
    state.map.setStyle(buildMapStyle(state.baseMapStyle,state.theme,mode));
  }
}
function paintMap(){
  if(!state.map?.isStyleLoaded()||!state.baseMapStyle)return;
  const style=buildMapStyle(state.baseMapStyle,state.theme,state.mapMode);
  for(const layer of style.layers){
    if(!state.map.getLayer(layer.id))continue;
    for(const [key,value]of Object.entries(layer.paint||{}))state.map.setPaintProperty(layer.id,key,value);
    for(const [key,value]of Object.entries(layer.layout||{}))state.map.setLayoutProperty(layer.id,key,value);
  }
}

async function loadTheme() {
  try {
    const theme = await get('/api/theme');
    if (JSON.stringify(theme) === JSON.stringify(state.theme)) return;
    state.theme = theme;
    $('theme-name').textContent=theme.name||'Default';
    const keys = {background:'bg',dark_background:'panel',foreground:'fg',muted:'muted',accent:'accent',selection:'line',lighter_background:'raised',blue:'blue',green:'good',red:'bad'};
    for (const [key, css] of Object.entries(keys)) document.documentElement.style.setProperty('--' + css, theme[key]);
    const rgb = theme.background.slice(1).match(/../g).map(x => parseInt(x,16));
    document.documentElement.style.colorScheme = (rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722) > 140 ? 'light' : 'dark';
    state.needsMapPaint = true; paintMap();
  } catch { /* The existing palette remains usable if the local server stops. */ }
}
async function initMap() {
  try {
    state.baseMapStyle=await loadBaseMapStyle();
    const remembered=workspace.map,home=researchMapHome(),target=state.mapTarget;
    const valid=remembered&&Array.isArray(remembered.center)&&remembered.center.length===2&&remembered.center.every(Number.isFinite)&&Math.abs(remembered.center[0])<=180&&Math.abs(remembered.center[1])<=85&&Number.isFinite(remembered.zoom);
    state.map = new maplibregl.Map({container:'map', style:buildMapStyle(state.baseMapStyle,state.theme,state.mapMode),center:target?target.center:home?[home.lon,home.lat]:valid?remembered.center:[15,25],zoom:target?target.zoom:home?8:valid?Math.max(0,Math.min(22,remembered.zoom)):1.4,
      bearing:valid&&Number.isFinite(remembered.bearing)?remembered.bearing:0,pitch:valid&&Number.isFinite(remembered.pitch)?Math.max(0,Math.min(85,remembered.pitch)):0,attributionControl:true});
    state.mapTarget=null;
    state.map.addControl(new maplibregl.NavigationControl({showCompass:false}), 'top-right');
    state.map.on('load', () => { $('map-status').hidden = true; syncMarkers();if(state.place)addMarker(state.place); });
    state.map.on('style.load',()=>{state.needsMapPaint=false;paintMap();});
    state.map.on('moveend',saveWorkspace);
    state.map.on('error', () => { $('map-status').hidden = false; $('map-status').textContent = 'Some map data could not load. Check your connection; place search and news still work.'; });
    state.map.on('idle', () => { if (state.map.areTilesLoaded()) $('map-status').hidden = true; if (state.needsMapPaint) { state.needsMapPaint = false; paintMap(); } });
    new ResizeObserver(() => state.map.resize()).observe($('map-wrap'));
  } catch { $('map-status').hidden=false;$('map-status').textContent = 'Map unavailable. Check your connection and browser WebGL support, then reload. News and place profiles remain available.'; }
}

function applyLayout() {
  const layout = readStore('news-osint.layout', {left:25,right:25});
  document.documentElement.style.setProperty('--left', Math.max(15,Math.min(35,Number(layout.left) || 25)) + '%');
  document.documentElement.style.setProperty('--right', Math.max(18,Math.min(50,Number(layout.right) || 25)) + '%');
}
function resizeDivider(id, side) {
  const divider = $(id);
  function set(value) {
    const layout = readStore('news-osint.layout', {left:25,right:25});
    const other = Number(layout[side === 'left' ? 'right' : 'left']) || 25;
    layout[side] = Math.max(side === 'left' ? 15 : 18, Math.min(side === 'left' ? 35 : 50, 70 - other, value));
    writeStore('news-osint.layout', layout); applyLayout();
  }
  divider.addEventListener('pointerdown', (event) => {
    divider.setPointerCapture(event.pointerId);
    const move = e => { const box = $('workspace').getBoundingClientRect(); set((side === 'left' ? e.clientX - box.left : box.right - e.clientX) / box.width * 100); };
    const stop = () => { divider.removeEventListener('pointermove',move); divider.removeEventListener('pointerup',stop); divider.removeEventListener('pointercancel',stop); };
    divider.addEventListener('pointermove',move); divider.addEventListener('pointerup',stop); divider.addEventListener('pointercancel',stop);
  });
  divider.addEventListener('keydown', event => { if (['ArrowLeft','ArrowRight'].includes(event.key)) { event.preventDefault(); const current = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--'+side)); set(current + ((event.key === 'ArrowRight') === (side === 'left') ? 2 : -2)); } });
}

$('search-form').addEventListener('submit', event => { event.preventDefault(); loadNews(); if (innerWidth <= 760) document.body.classList.add('hide-left'); });
$('query').addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
  event.preventDefault();if(!event.repeat)$('search-form').requestSubmit($('search-news'));
});
$('settings-open').addEventListener('click',openSettings);
for(const id of ['settings-close','settings-cancel'])$(id).addEventListener('click',()=>$('settings-dialog').close());
$('settings-save').addEventListener('click',saveSettings);
$('import-opml').addEventListener('click',()=>$('opml-file').click());
$('opml-file').addEventListener('change',async()=>{const file=$('opml-file').files[0];if(!file)return;
  try{if(file.size>1000000)throw new Error('Choose an OPML file smaller than 1 MB.');const result=importOpml(await file.text(),state.sourceDraft);state.sourceDraft=result.sources;renderSettingsSources();$('settings-status').textContent=`Imported ${result.added} feeds; ${result.duplicates} already present. Save changes to apply.`;}
  catch(error){$('settings-status').textContent=error.message;}finally{$('opml-file').value='';}
});
$('export-opml').addEventListener('click',()=>download('news-osint-feeds.opml',exportOpml(state.sourceDraft),'application/xml'));
$('saved-view').addEventListener('click',()=>{showAppView('desk');setView(state.view==='saved'?'news':'saved');});
$('view-news').addEventListener('click',()=>setView('news'));
$('group-coverage').addEventListener('change',()=>{writeStore('news-osint.group-coverage',$('group-coverage').checked);renderStories();});
$('export-research').addEventListener('click',()=>download('news-osint-research.json',JSON.stringify({version:1,bookmarks:state.bookmarks},null,2),'application/json'));
$('research-open').addEventListener('click',()=>openResearch($('query').value.replace(/^"|"$/g,'')));
$('research-close').addEventListener('click',()=>$('research-dialog').close());
for(const id of ['subject','preset','sites','after','before','exclude'])$('research-'+id).addEventListener('input',updateResearchQuery);
$('research-query').addEventListener('input',()=>{$('research-preset').value='custom';state.researchError=null;$('research-status').textContent='';});
$('research-reader').addEventListener('click',async()=>{const control=$('research-reader');control.disabled=true;try{await openInReader(researchUrl());$('research-dialog').close();}catch(error){$('research-status').textContent=error.message;}finally{control.disabled=false;}});
$('research-save').addEventListener('click',()=>{try{researchUrl();const saved=readStore('news-osint.saved',[]),q=$('research-query').value.trim();if(!saved.some(s=>s.kind==='research'&&s.q===q)){saved.push({kind:'research',q,subject:$('research-subject').value});writeStore('news-osint.saved',saved);renderSaved();}$('research-status').textContent='Saved in your sidebar searches.';}catch(error){$('research-status').textContent=error.message;}});
$('add-feed-form').addEventListener('submit',event=>{
  event.preventDefault();const name=$('new-feed-name').value.trim(),url=$('new-feed-url').value.trim();
  if(!name)return;
  if(state.sourceDraft.some(source=>source.url===url)){$('settings-status').textContent='This feed URL is already in the list.';return;}
  state.sourceDraft.push({id:'feed_'+crypto.randomUUID().replaceAll('-','').slice(0,16),name,url,enabled:true});renderSettingsSources();$('add-feed-form').reset();$('settings-status').textContent='Feed added to the list. Save changes to start using it.';
});
$('wiki-form').addEventListener('submit', event=>{event.preventDefault();searchWikipedia();});
for (const name of ['news','wikipedia']) {
  $('tab-'+name).addEventListener('click',()=>switchSearchTab(name));
  $('tab-'+name).addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();const next=name==='news'?'wikipedia':'news';switchSearchTab(next);$('tab-'+next).focus();}});
}
$('refresh-now').addEventListener('click', loadNews);
$('place-form').addEventListener('submit', event => { event.preventDefault(); if ($('place-query').value.trim()) findPlaces($('place-query').value.trim()); });
$('save-search').addEventListener('click', () => { const saved = readStore('news-osint.saved', []), entry = filters(); if (saved.some(x => JSON.stringify(x) === JSON.stringify(entry))) { toast('This search is already saved.'); return; } saved.push(entry); writeStore('news-osint.saved', saved); renderSaved(); toast('Search saved.'); });
$('google').addEventListener('click',async()=>{let q=$('query').value.trim();if(!q){toast('Enter a topic to research in Google.');return;}const hours=Number($('hours').value);if(hours)q+=' after:'+new Date(Date.now()-hours*3600000).toISOString().slice(0,10);try{await openInReader('https://www.google.com/search?'+new URLSearchParams({q,tbm:'nws'}));}catch(error){toast(error.message);}});
$('refresh').addEventListener('change', () => { clearInterval(state.refreshTimer); const minutes = Number($('refresh').value); writeStore('news-osint.refresh', minutes); if (minutes) state.refreshTimer = setInterval(() => { if (!document.hidden&&state.appView==='desk') loadNews({background:true}); }, minutes*60000); });
$('world').addEventListener('click', () => state.map?.flyTo({center:[15,25],zoom:1.4}));
$('toggle-left').addEventListener('click', () => { document.body.classList.remove('map-expanded'); $('expand-map').textContent = '⤢ Expand'; document.body.classList.toggle('hide-left'); });
$('toggle-right').addEventListener('click', () => { document.body.classList.remove('map-expanded'); $('expand-map').textContent = '⤢ Expand'; document.body.classList.toggle('hide-right'); });
$('expand-map').addEventListener('click', () => { document.body.classList.remove('hide-right'); document.body.classList.toggle('map-expanded'); $('expand-map').textContent = document.body.classList.contains('map-expanded') ? '⤡ Restore' : '⤢ Expand'; });
$('reset-layout').addEventListener('click', () => { writeStore('news-osint.layout',{left:25,right:25}); document.body.classList.remove('hide-left','hide-right','map-expanded'); $('expand-map').textContent = '⤢ Expand'; applyLayout(); });
$('export').addEventListener('click', () => {
  const items=state.view==='saved'?Object.values(state.bookmarks).map(record=>record.item):state.items;
  if (!items.length) { toast('No stories to export.'); return; }
  const safe = value => { let text = String(value ?? ''); if (/^[\s]*[=+@-]/.test(text)) text = "'" + text; return '"' + text.replaceAll('"','""') + '"'; };
  const rows = [['Title','Source','Published','URL','Publisher feed excerpt'],...items.map(i=>[i.title,i.source,i.published,i.url,i.summary])];
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r=>r.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a = make('a'); a.href = url; a.download = 'news-osint-' + new Date().toISOString().slice(0,10) + '.csv'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
});
const daily=createDaily({$,make,button,link,articleLink,get,readStore,writeStore,state,openSettings,openAnalysis,saveBookmarks,research:researchStory,searchTopic});
function searchTopic(query){
  showAppView('desk',{load:false});switchSearchTab('news');$('query').value=query;state.view='news';
  $('story-research-context').hidden=true;$('story-research-context').replaceChildren();
  if(innerWidth<=760)document.body.classList.add('hide-left','hide-right');loadNews();
}
function linkedResearchSubject(term,status){
  const token=state.subjectRequest=(state.subjectRequest||0)+1,placeRequest=++state.placeRequest;
  state.pendingStory=null;state.linkedSubject={token,status};
  $('wiki-query').value=term;$('place-results').replaceChildren();
  status.textContent='Searching news and Wikipedia for “'+term+'”…';
  searchWikipedia({linked:true,onResolved(data){
    if(token!==state.subjectRequest)return;
    const prefix='News and Wikipedia: '+term+' · ';
    if(placeRequest!==state.placeRequest){status.textContent=prefix+'map search left as edited.';return;}
    if(data.place){$('place-query').value=term;status.textContent=prefix+'map: '+data.place.title+'.';choosePlace(data.place);}
    else if(data.places?.length){
      $('place-query').value=term;const results=$('place-results');results.replaceChildren(make('p','Choose the location for “'+term+'”:'));
      for(const place of data.places){const control=button(place.title,()=>choosePlace(place));control.className='place-choice';if(place.description)control.append(make('small',place.description));results.append(control);}
      status.textContent=prefix+'choose a location under Map.';
    }else status.textContent=prefix+(data.locationStatus==='unavailable'?'place verification unavailable; map unchanged.':'map unchanged.');
  },onError(){if(token===state.subjectRequest)status.textContent='News search started for “'+term+'”. Wikipedia unavailable; map unchanged.';}});
}
$('place-query').addEventListener('input',()=>{++state.placeRequest;});
$('wiki-query').addEventListener('input',()=>{
  state.wikiRequest=(state.wikiRequest||0)+1;$('wiki-results').setAttribute('aria-busy','false');
  if(state.linkedSubject&&state.linkedSubject.token===state.subjectRequest){state.subjectRequest++;state.linkedSubject.status.textContent='Wikipedia edited separately; map unchanged.';}
});
function researchStory(item){
  const terms=storyResearchTerms(item);
  const context=$('story-research-context');context.replaceChildren();context.hidden=false;
  context.append(make('span','FROM THE DAILY','eyebrow'),articleLink(item.title,item.url));
  const note=make('p','Select a subject to search news and Wikipedia together. Confirmed places also update the map; ambiguous names offer location choices. Your news source and date filters are kept.','muted');context.append(note);
  const chips=make('div',undefined,'research-term-chips');context.append(chips);
  const status=make('p',undefined,'research-subject-status');status.setAttribute('role','status');context.append(status);
  function search(term){
    $('query').value=researchQuery(term);state.selected=item.id;state.view='news';switchSearchTab('news');
    document.body.classList.remove('map-expanded');document.body.classList.toggle('hide-left',innerWidth<=760);document.body.classList.toggle('hide-right',innerWidth<=760);$('expand-map').textContent='⤢ Expand';
    for(const chip of chips.children)chip.setAttribute('aria-pressed',String(chip.dataset.term===term));
    loadNews();linkedResearchSubject(term,status);
  }
  for(const term of terms){const chip=button(term,()=>search(term));chip.dataset.term=term;chip.setAttribute('aria-pressed','false');chips.append(chip);}
  context.append(button('Dismiss story context',()=>{context.hidden=true;context.replaceChildren();}));
  showAppView('desk',{load:false});
  if(terms.length)search(terms[0]);else{$('query').value='';$('query').focus();toast('No useful search terms found. Enter a subject in Search coverage.');}
}
function researchMapHome(){const p=daily.prefs;return p.researchMapHome==='weather'?p.location:p.researchMapHome==='windy'?(p.mapFollowWeather?p.location:p.mapLocation):null;}
function showAppView(view,options={}){const enteringDesk=view==='desk'&&state.appView!=='desk';state.appView=view;const isDaily=view==='daily';$('daily-view').hidden=!isDaily;$('workspace').hidden=isDaily;document.body.classList.toggle('daily-mode',isDaily);$('daily-view-open').setAttribute('aria-pressed',String(isDaily));$('desk-view-open').setAttribute('aria-pressed',String(!isDaily));writeStore('news-osint.app-view',view);daily.activate(isDaily);if(!isDaily){if(enteringDesk&&innerWidth>760){document.body.classList.remove('hide-left','hide-right','map-expanded');$('expand-map').textContent='⤢ Expand';}if(!state.map&&!state.mapStarting){state.mapStarting=true;loadTheme().then(initMap).finally(()=>state.mapStarting=false);}else if(state.map)requestAnimationFrame(()=>state.map?.resize());if(!state.items.length&&options.load!==false)loadNews({background:true});}}
$('daily-view-open').onclick=()=>showAppView('daily');$('desk-view-open').onclick=() =>showAppView('desk');$('daily-desk-open').onclick=()=>showAppView('desk');$('daily-saved-open').onclick=()=>{showAppView('desk');setView('saved');};
function updateFooterDate(){const date=new Date(),text=editionDate(date);$('footer-date').textContent=text;$('footer-date').dateTime=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');$('daily-footer-date').textContent=text;for(const id of ['copyright-year','about-copyright-year'])$(id).textContent=date.getFullYear();}
updateFooterDate();setInterval(updateFooterDate,60000);document.addEventListener('visibilitychange',updateFooterDate);
$('about-open').onclick=()=>$('about-dialog').showModal();$('about-close').onclick=()=>$('about-dialog').close();
restoreFilters(readStore('news-osint.filters', {})); renderSaved(); applyLayout();
$('group-coverage').checked=readStore('news-osint.group-coverage',true);
saveBookmarks();
if(state.view==='saved')renderStories();
$('wiki-query').value=readStore('news-osint.wiki-query','');
switchSearchTab(readStore('news-osint.search-tab','news'));
if(!$('wiki-controls').hidden && $('wiki-query').value)searchWikipedia();
resizeDivider('divider-left','left'); resizeDivider('divider-right','right');
if (innerWidth <= 760) document.body.classList.add('hide-left','hide-right');
if(workspace.panels&&workspace.panels.mobile===(innerWidth<=760)) {
  document.body.classList.toggle('hide-left',!!workspace.panels.left);document.body.classList.toggle('hide-right',!!workspace.panels.right);document.body.classList.toggle('map-expanded',!!workspace.panels.expanded);
  $('expand-map').textContent=workspace.panels.expanded?'⤡ Restore':'⤢ Expand';
}
if(workspace.place&&Number.isFinite(workspace.place.lat)&&Number.isFinite(workspace.place.lon)){state.place=workspace.place;$('place-query').value=workspace.place.title||'';}
state.selected=workspace.selected||null;
for(const id of ['toggle-left','toggle-right','expand-map','reset-layout'])$(id).addEventListener('click',saveWorkspace);
window.addEventListener('beforeunload',saveWorkspace);
window.addEventListener('offline',()=>{$('connection-status').textContent='Offline · cached coverage available';});
window.addEventListener('online',()=>{$('connection-status').textContent='Connection restored · refresh to check sources';});
$('refresh').value = String(readStore('news-osint.refresh', 0)); $('refresh').dispatchEvent(new Event('change'));
get('/api/health').then(data=>{
  $('app-version').textContent=(data.release||data.version)+(data.build!=null?' · build '+data.build:'')+(data.modified?' *':'');
  $('about-version').textContent=data.version;$('about-build').textContent=data.build??'Unavailable (no complete Git history)';$('about-revision').textContent=data.revision||'Unavailable';
  $('about-revision-date').textContent=data.revisionDate?new Date(data.revisionDate).toLocaleString():'Unavailable';
  $('about-build-notice').hidden=!data.modified;$('about-build-notice').textContent='This build includes local changes beyond the listed revision.';
}).catch(()=>{for(const id of ['app-version','about-version','about-build','about-revision','about-revision-date'])$(id).textContent='Unavailable';});
loadTheme(); setInterval(loadTheme, 3000);
syncAIModel();
loadSources().then(async()=>{await daily.start();showAppView(daily.prefs.startView==='last'?readStore('news-osint.app-view','daily'):daily.prefs.startView);}).catch(error=>{if(state.view==='saved')renderStories();else $('stories').replaceChildren(empty('Could not load source settings.',error.message));$('stories').setAttribute('aria-busy','false');});
(async()=>{try{if(workspace.reference)await showReference(workspace.reference.pageid,workspace.reference.title,workspace.reference.context,workspace.reference.topic);}finally{state.restoringWorkspace=false;saveWorkspace();}})();
