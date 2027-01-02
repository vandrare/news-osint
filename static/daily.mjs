import {createEdition} from './edition.mjs';
import {SECTION_MENU,sectionMenuSettings} from './edition-utils.mjs';
import {balancedHeadlines,editionHeadlineLimit,feedViewSources,feedViewKey,cachedFeedView} from './daily-news.mjs';
import {storyThumbnail} from './story-media.mjs';
import {DAILY_CACHE_KEY,editionKey,feedSignature,cachedSection} from './daily-cache.mjs';
// The front page has its own feed selection; Research Desk filters stay independent.
export function createDaily({$,make,button,link,articleLink,get,readStore,writeStore,state,openSettings,openAnalysis,research,searchTopic,saveBookmarks}) {
  let prefs={startView:'daily',refreshMinutes:15,weatherRefreshMinutes:10,alertsRefreshMinutes:5,units:'imperial',location:null,newsSources:null,headlineLimit:8,editionSelectionVersion:3,newsColumns:2,newsHours:24,weatherEnabled:true,weatherIcons:'colorful',hourlyEnabled:true,forecastEnabled:true,radarEnabled:true,weatherMapPin:true,alertsEnabled:true,mapFollowWeather:true,mapLocation:null,researchMapHome:'remember',leagues:['nhl','nfl','mlb'],favorites:{},sportsNews:true,sportsNewsLimit:2,sportsLimit:2,readerWidth:1280,readerHeight:1024,readingSize:'comfortable',serif:true,...readStore('news-osint.daily-settings',{})};
  const sportsLeagues=['nhl','nfl','mlb','pga'];
  prefs.sectionMenu=sectionMenuSettings(prefs.sectionMenu);
  const sectionAnchors=new Map(SECTION_MENU.map(([id,,target])=>[id,id==='feeds'?$('daily-feeds-menu'):document.querySelector('.edition-nav a[href="#'+target+'"]')]));
  function applySectionMenu(){
    for(const [index,{id,label}] of prefs.sectionMenu.entries()){
      const anchor=sectionAnchors.get(id);if(id==='feeds')$('daily-feed-label').textContent=label;else anchor.textContent=label;
      anchor.hidden=id==='extras'?$('daily-edition-extras').hidden:id==='weather'?!prefs.weatherEnabled:false;
      // Keep the native feed selector focused during periodic updates.
      const nav=anchor.parentNode;if(nav.children[index]!==anchor)nav.insertBefore(anchor,nav.children[index]||null);
    }
  }
  function menuChoices(){
    const box=$('daily-section-menu-choices');box.replaceChildren();
    for(const [index,item] of draft.sectionMenu.entries()){
      const row=make('div',undefined,'edition-menu-order'),label=make('label'),input=make('input');
      label.append(make('span',SECTION_MENU.find(([id])=>id===item.id)[1]));input.value=item.label;input.maxLength=48;input.dataset.sectionId=item.id;input.oninput=()=>item.label=input.value;label.append(input);row.append(label);
      for(const [arrow,offset] of [['↑',-1],['↓',1]]){const control=button(arrow,()=>{const next=index+offset;[draft.sectionMenu[index],draft.sectionMenu[next]]=[draft.sectionMenu[next],draft.sectionMenu[index]];menuChoices();$('daily-section-menu-choices').querySelector('[data-menu-id="'+item.id+'"][data-offset="'+offset+'"]')?.focus();});control.disabled=index+offset<0||index+offset>=draft.sectionMenu.length;control.dataset.menuId=item.id;control.dataset.offset=offset;control.setAttribute('aria-label','Move '+item.label+(offset<0?' up':' down'));row.append(control);}box.append(row);
    }
  }
  if(prefs.pgaSectionVersion!==1){prefs.leagues=[...new Set([...prefs.leagues,'pga'])];prefs.pgaSectionVersion=1;}
  prefs.headlineLimit=editionHeadlineLimit(prefs.headlineLimit);prefs.editionSelectionVersion=3;
  if(![1,2].includes(prefs.newsColumns))prefs.newsColumns=2;
  for(const [key,fallback] of [['weatherRefreshMinutes',10],['alertsRefreshMinutes',5]])if(![0,5,10,15,30,60].includes(prefs[key]))prefs[key]=fallback;
  if(!Number.isInteger(prefs.sportsNewsLimit)||prefs.sportsNewsLimit<1||prefs.sportsNewsLimit>5)prefs.sportsNewsLimit=2;
  // Preserve the old shared limit/show-hide choice until individual counts are saved.
  const previousNewsCount=prefs.sportsNews===false?0:prefs.sportsNewsLimit,savedNewsCounts=prefs.sportsNewsLimits||{};
  prefs.sportsNewsLimits=Object.fromEntries(sportsLeagues.map(league=>[league,Number.isInteger(savedNewsCounts[league])&&savedNewsCounts[league]>=0&&savedNewsCounts[league]<=5?savedNewsCounts[league]:previousNewsCount]));
  let ready=false,draft,items=[],active=false,generation=0,lastNews=0,lastWeather=0,lastAlerts=0,lastSports=0,busy=false;
  let weatherTimer,weatherRequest=0,weatherLoading=false,alertsLoading=false;
  let cache=readStore(DAILY_CACHE_KEY,null),shownNews=null,shownWeather=null,shownSports=null,started=false;
  let feedView='edition',feedItems=[],feedRecord=null,feedLoading=false,feedError='',feedRequest=0,newsRequest=0,newsLoading=false,newsError='',editionNotice='',feedOptionsKey='',feedSizeFrame;
  let feedCache=readStore('news-osint.daily-feed-cache',null);
  const feedTitle=()=>feedView==='all'?'All enabled feeds':feedViewSources(state.sources,feedView)[0]?.name||'News feed';
  function feedChoices(){
    const sources=(state.sources||[]).filter(source=>source.enabled),key=JSON.stringify(sources.map(source=>[source.id,source.name]));
    if(key!==feedOptionsKey){const select=$('daily-feed-choice');select.replaceChildren(new Option('Your edition','edition'),new Option('All enabled feeds','all'),...sources.map(source=>new Option(source.name,'feed:'+source.id)));feedOptionsKey=key;}
    if(feedView!=='edition'&&feedView!=='all'&&!feedViewSources(state.sources,feedView).length){feedRequest++;feedView='edition';feedItems=[];feedRecord=null;feedLoading=false;feedError='';}
    $('daily-feed-choice').value=feedView;
  }
  function sizeFeedColumn(){
    cancelAnimationFrame(feedSizeFrame);feedSizeFrame=requestAnimationFrame(()=>{
      const height=document.querySelector('.daily-sidebar').getBoundingClientRect().height;
      if(height>0)$('daily-headlines').style.setProperty('--daily-feed-height',Math.floor(height)+'px');
    });
  }
  function renderHeadlineStatus(){
    const browsing=feedView!=='edition';$('daily-headlines').dataset.feedBrowsing=String(browsing);$('daily-feed-return').hidden=!browsing;
    $('daily-news-title').textContent=browsing?feedTitle():'Today’s Headlines';
    const count=browsing?feedItems.length:items.length;$('daily-news-count').textContent=count+' '+(count===1?'article':'articles');
    $('daily-news-body').setAttribute('aria-busy',String(browsing?feedLoading:newsLoading));
    if(!browsing){$('daily-news-notice').textContent=editionNotice;return;}
    const dateRange=prefs.newsHours?'Past '+prefs.newsHours+' hours':'All available feed stories';
    const status=feedLoading?(feedRecord?'Showing saved articles · Refreshing…':'Loading articles…'):feedError?(feedRecord?'Showing saved articles · Refresh unavailable: ':'')+feedError:feedRecord?(feedRecord.saved?'Saved '+savedTime(feedRecord.savedAt):'Updated '+time(feedRecord.savedAt/1000))+(feedRecord.partial?' · Some feeds unavailable or cached':''):'';
    $('daily-news-notice').textContent=feedTitle()+' • '+count+' '+(count===1?'article':'articles')+' • '+dateRange+(status?' • '+status:'');sizeFeedColumn();
  }
  async function feedNews(){
    if(feedView==='edition')return;
    const token=++feedRequest,revision=generation,view=feedView,sources=feedViewSources(state.sources,view),key=feedViewKey(state.sources,view,prefs.newsHours);
    feedLoading=true;feedError='';renderHeadlineStatus();
    try{
      if(!sources.length)throw Error('Enable or add feeds in Settings → News.');
      const data=await get('/api/news?'+new URLSearchParams({sources:sources.map(source=>source.id).join(','),hours:prefs.newsHours,q:''}));
      if(token!==feedRequest||revision!==generation||view!==feedView)return;
      if(!data.items.length&&data.sources.length&&data.sources.every(source=>source.status==='error'))throw Error('The selected feeds are unavailable. Refresh to try again.');
      feedItems=data.items;feedRecord={key,savedAt:Date.now(),items:data.items.slice(0,250).map(item=>({...item,summary:(item.summary||'').slice(0,1200)})),partial:data.sources.some(source=>source.status!=='ok')};
      const previous=feedCache?.version===1&&Array.isArray(feedCache.records)?feedCache.records:[];
      feedCache={version:1,records:[feedRecord,...previous.filter(record=>record?.key!==key)].slice(0,5)};writeStore('news-osint.daily-feed-cache',feedCache);renderNews();
    }catch(error){if(token!==feedRequest||revision!==generation||view!==feedView)return;feedError=error.message;if(feedRecord)feedRecord={...feedRecord,saved:true};if(!feedItems.length)renderNews();}
    finally{if(token===feedRequest&&revision===generation&&view===feedView){feedLoading=false;if(!feedItems.length)renderNews();else renderHeadlineStatus();}}
  }
  function selectFeed(view){
    feedRequest++;feedView=view;feedLoading=false;feedError='';feedChoices();
    feedRecord=feedView==='edition'?null:cachedFeedView(feedCache,feedViewKey(state.sources,feedView,prefs.newsHours));
    if(feedRecord)feedRecord={...feedRecord,saved:true};feedItems=feedRecord?.items||[];
    feedLoading=feedView!=='edition';$('daily-news-scroll').scrollTop=0;renderNews();if(feedView!=='edition')feedNews();
  }
  const savedTime=t=>new Date(t).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  function remember(section,data,extra={}){
    const record={key:editionKey(prefs,section),savedAt:Date.now(),data,...extra};
    cache={...(cache?.version===1?cache:{}),version:1,[section]:record};
    writeStore(DAILY_CACHE_KEY,cache);return record;
  }
  function savedNotice(record){$('daily-updated').textContent='Saved edition · '+savedTime(record.savedAt);$('connection-status').textContent='Coverage saved · checking feeds';}
  const fields={'start-view':'startView','refresh-minutes':'refreshMinutes','weather-refresh-minutes':'weatherRefreshMinutes','alerts-refresh-minutes':'alertsRefreshMinutes',units:'units','headline-limit':'headlineLimit','news-hours':'newsHours','weather-enabled':'weatherEnabled','weather-icons':'weatherIcons','hourly-enabled':'hourlyEnabled','forecast-enabled':'forecastEnabled','radar-enabled':'radarEnabled','weather-map-pin':'weatherMapPin','alerts-enabled':'alertsEnabled','map-follow-weather':'mapFollowWeather','research-map-home':'researchMapHome','sports-limit':'sportsLimit','reader-width':'readerWidth','reader-height':'readerHeight','reading-size':'readingSize','news-columns':'newsColumns',serif:'serif'};
  const time=t=>new Date(t*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  const stamp=d=>`${d.stale?'Cached · ':''}${d.provider} · checked ${time(d.fetchedAt)}`;
  const msg=(el,text)=>$(el).replaceChildren(make('p',text,'muted'));
  const weatherName=c=>c===0?'Clear':c<4?'Partly cloudy':c<50?'Fog':c<60?'Drizzle':c<70?'Rain':c<80?'Snow':c<90?'Showers':'Thunderstorms';
  function weatherIcon(code,isDay=true){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','weather-condition-icon');svg.setAttribute('aria-hidden','true');
    const sun='M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4';
    const cloud='M6 16a4 4 0 1 1 1-7.9A5 5 0 0 1 17 9a3.5 3.5 0 1 1 1 7H6';
    const shapes=!isDay&&code<=1?['M19 15.5A8 8 0 0 1 8.5 5 8 8 0 1 0 19 15.5']:code===0?[sun,'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0']:code<4?[cloud,'M5 3v2M1 7h2m-.5-4.5L4 4']:code<50?[cloud,'M4 19h16M7 22h10']:code<70?[cloud,'M8 19l-1 2m6-2-1 2m6-2-1 2']:code<80?[cloud,'M7 19v3m-1.5-1.5h3m7-1.5v3m-1.5-1.5h3']:code<90?[cloud,'M8 19l-1 2m6-2-1 2m6-2-1 2']:[cloud,'M13 17l-3 4h4l-2 3'];
    const roles=!isDay&&code<=1?['moon']:code===0?['sun-rays','sun']:code<4?['cloud','sun-rays']:code<50?['cloud','fog']:code<70?['cloud','rain']:code<80?['cloud','snow']:code<90?['cloud','rain']:['cloud','lightning'];
    for(const [i,d] of shapes.entries()){const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',d);path.setAttribute('class','weather-icon-'+roles[i]);svg.append(path);}return svg;
  }
  const edition=createEdition({$,make,button,link,articleLink,get,readStore,writeStore,state,dailyPrefs:()=>prefs,openSettings,settingsTab:tab,research,searchTopic});
  function apply(){feedChoices();applySectionMenu();$('daily-view').dataset.newsColumns=String(prefs.newsColumns);$('daily-sports').style.setProperty('--sports-columns',String(Math.max(1,prefs.leagues.length)));$('daily-sports').dataset.leagueCount=String(prefs.leagues.length);document.body.dataset.weatherIcons=prefs.weatherIcons==='theme'?'theme':'colorful';$('daily-alerts').hidden=!prefs.alertsEnabled;document.body.classList.toggle('daily-serif',prefs.serif);$('daily-view').dataset.readingSize=prefs.readingSize;$('daily-edition-location').textContent=prefs.location?.name||'Your personal edition';$('daily-date').textContent=new Date().toLocaleDateString([],{weekday:'long',year:'numeric',month:'long',day:'numeric'});}
  function clippings(){const box=$('daily-clippings');box.replaceChildren();const records=Object.values(state.bookmarks).slice().reverse().slice(0,4);if(!records.length)box.append(make('p','Save a story to keep it here, with your research notes.','muted'));for(const r of records){const p=make('p');p.append(articleLink(r.item.title,r.item.url));box.append(p);}}
  function renderNews(){
    const box=$('daily-news-body'),scroll=$('daily-news-scroll'),top=scroll.scrollTop,records=feedView==='edition'?items:feedItems;
    box.replaceChildren();
    for(const [i,item] of records.entries()){
      const card=make('article',undefined,i===0?'daily-story daily-lead':'daily-story');
      const meta=make('p',`${item.source} · ${item.timestamp?new Date(item.timestamp*1000).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Date unavailable'}`,'daily-byline');
      const h=make(i===0?'h2':'h3');h.append(articleLink(item.title,item.url));const thumbnail=storyThumbnail(item);if(thumbnail)card.append(thumbnail);card.append(meta,h);
      if(item.summary)card.append(make('p',item.summary.slice(0,prefs.newsColumns===1?700:260),'daily-excerpt'));
      const actions=make('div',undefined,'daily-story-actions');actions.append(button('Research this story',()=>research(item)),button('Analyze',()=>openAnalysis(item)),button('Follow story',()=>edition.follow(item)),button(state.bookmarks[item.id]?'Unsave':'Save clipping',()=>{if(state.bookmarks[item.id])delete state.bookmarks[item.id];else state.bookmarks[item.id]={item,note:'',savedAt:Date.now()};saveBookmarks();renderNews();}));card.append(actions);box.append(card);
    }
    if(!records.length)box.append(make('p',feedView==='edition'?(newsError?'Headlines could not be loaded. Refresh to try again.':newsLoading||!ready?'Gathering headlines…':'No stories in this edition. Try a wider date range or choose more feeds in Settings.'):(feedLoading?'Checking the selected feeds…':feedError||'No articles in this date range. Try a wider front-page date range in Settings → News.'),'muted'));
    renderHeadlineStatus();clippings();scroll.scrollTop=top;
  }
  async function news(){
    const token=generation,request=++newsRequest;newsLoading=true;newsError='';
    if(shownNews){savedNotice(shownNews);editionNotice='Showing saved headlines · Refreshing feeds…';}renderHeadlineStatus();
    try{
      const selected=(state.sources||[]).filter(s=>s.enabled&&(!prefs.newsSources||prefs.newsSources.includes(s.id)));
      if(!selected.length){items=[];edition.updateNews([]);shownNews=null;editionNotice='Choose enabled feeds in Settings → News.';if(feedView==='edition')renderNews();$('daily-updated').textContent='No feeds selected';$('connection-status').textContent='Coverage unavailable';return;}
      const data=await get('/api/news?'+new URLSearchParams({sources:selected.map(s=>s.id).join(','),hours:prefs.newsHours,q:''}));
      if(token!==generation||request!==newsRequest)return;
      // A 200 response can still mean every feed failed. Keep the last good edition.
      if(!data.items.length&&data.sources.length&&data.sources.every(s=>s.status==='error'))throw Error('All selected feeds are unavailable');
      items=balancedHeadlines(data.items,selected.map(s=>s.id),prefs.headlineLimit);
      const failures=data.sources.filter(s=>s.status!=='ok');
      shownNews=remember('news',{items,pool:data.items.slice(0,200).map(item=>({...item,summary:(item.summary||'').slice(0,1200)})),partial:!!failures.length},{feeds:feedSignature(state.sources,prefs)});
      editionNotice=(prefs.newsHours?`Past ${prefs.newsHours} hours`:'All available feed stories')+(failures.length?` · ${failures.length} feed(s) unavailable or using cached coverage`:'')+' · Balanced across selected feeds';
      if(feedView==='edition')renderNews();edition.updateNews(shownNews.data.pool);$('connection-status').textContent=failures.length?'Coverage partial · check feeds':'Coverage current';$('daily-updated').textContent='Edition checked '+time(shownNews.savedAt/1000);lastNews=Date.now();
    }catch(e){
      if(token!==generation||request!==newsRequest)return;
      newsError=e.message;editionNotice=e.message+' · '+(shownNews?'Showing saved headlines. ':'')+'Refresh to try again.';
      if(shownNews){savedNotice(shownNews);$('connection-status').textContent='Coverage saved · refresh unavailable';}
      else{$('daily-updated').textContent='Headlines unavailable';$('connection-status').textContent='Coverage unavailable';if(feedView==='edition')renderNews();}
    }finally{if(token===generation&&request===newsRequest){newsLoading=false;if(feedView==='edition'&&!items.length)renderNews();else renderHeadlineStatus();}}
  }
  function renderWeather(d){const box=$('daily-weather');box.replaceChildren(make('p',prefs.location.name,'weather-location'));const c=d.current;const current=make('div',undefined,'weather-current');const icon=weatherIcon(c.weather_code,c.is_day!==0);icon.setAttribute('role','img');icon.removeAttribute('aria-hidden');icon.setAttribute('aria-label',weatherName(c.weather_code));current.append(icon,make('div',Math.round(c.temperature_2m)+'°','weather-temperature'));box.append(current,make('p',weatherName(c.weather_code)),make('p',`Feels ${Math.round(c.apparent_temperature)}° · Wind ${Math.round(c.wind_speed_10m)} ${prefs.units==='imperial'?'mph':'km/h'}`,'muted'));if(prefs.hourlyEnabled){const row=make('div',undefined,'weather-hours');const start=Math.max(0,d.hourly.time?.findIndex(t=>t>=c.time)||0);for(let i=start;i<Math.min(start+6,d.hourly.time?.length||0);i++)row.append(make('span',`${d.hourly.time[i].slice(11,16)}\n${Math.round(d.hourly.temperature_2m[i])}°\n${d.hourly.precipitation_probability[i]}% rain`));box.append(row);}if(prefs.forecastEnabled){for(let i=0;i<(d.daily.time||[]).length;i++){const row=make('div',undefined,'weather-day');row.append(make('span',new Date(d.daily.time[i]+'T12:00:00').toLocaleDateString([],{weekday:'short'})),Object.assign(make('span',undefined,'weather-condition'),{title:weatherName(d.daily.weather_code[i])}),make('strong',`${Math.round(d.daily.temperature_2m_max[i])}° / ${Math.round(d.daily.temperature_2m_min[i])}°`));row.children[1].append(weatherIcon(d.daily.weather_code[i]),make('span',weatherName(d.daily.weather_code[i])));box.append(row);}}if(prefs.radarEnabled)box.append(button('View Windy radar ↗',radar));box.append(make('p',stamp(d),'daily-credit'),link('Weather data · Open-Meteo','https://open-meteo.com/'));}
  function scheduleWeatherRefresh(){
    clearTimeout(weatherTimer);
    if(!ready||!started||!active||document.hidden||!prefs.weatherEnabled||!prefs.location)return;
    const now=Date.now(),delays=[];
    if(prefs.weatherRefreshMinutes&&!weatherLoading)delays.push(lastWeather+prefs.weatherRefreshMinutes*60000-now);
    if(prefs.alertsEnabled&&prefs.alertsRefreshMinutes&&!alertsLoading)delays.push(lastAlerts+prefs.alertsRefreshMinutes*60000-now);
    if(!delays.length)return;
    weatherTimer=setTimeout(()=>{
      if(!active||document.hidden)return;
      const current=Date.now();
      if(prefs.weatherRefreshMinutes&&!weatherLoading&&current-lastWeather>=prefs.weatherRefreshMinutes*60000)weather();
      if(prefs.alertsEnabled&&prefs.alertsRefreshMinutes&&!alertsLoading&&current-lastAlerts>=prefs.alertsRefreshMinutes*60000)alerts();
      scheduleWeatherRefresh();
    },Math.max(0,Math.min(...delays)));
  }
  async function weather(){
    const token=generation,request=++weatherRequest;weatherLoading=false;$('daily-weather-section').hidden=!prefs.weatherEnabled;
    if(!prefs.weatherEnabled)return;
    if(!prefs.location){msg('daily-weather','Choose a weather location in Settings → Weather, or import it from Isobar.');$('daily-weather').setAttribute('aria-busy','false');return;}
    weatherLoading=true;lastWeather=Date.now();$('daily-weather').setAttribute('aria-busy','true');
    try{
      const d=await get('/api/daily/weather?'+new URLSearchParams({...prefs.location,units:prefs.units}));if(token!==generation||request!==weatherRequest)return;
      renderWeather(d);shownWeather=remember('weather',d);
    }catch(e){if(token!==generation||request!==weatherRequest)return;if(shownWeather){renderWeather({...shownWeather.data,stale:true});$('daily-weather').append(make('p','Refresh unavailable · Showing saved forecast from '+savedTime(shownWeather.savedAt),'daily-credit'));}else msg('daily-weather',e.message+' · Refresh to try again.');}
    finally{if(request===weatherRequest){weatherLoading=false;if(token===generation)$('daily-weather').setAttribute('aria-busy','false');scheduleWeatherRefresh();}}
  }
  function mapPlace(){return prefs.mapFollowWeather?prefs.location:prefs.mapLocation;}
  function windyUrl(place){
    return 'https://embed.windy.com/embed.html?'+new URLSearchParams({type:'map',location:'coordinates',lat:place.lat,lon:place.lon,zoom:7,overlay:'radar',product:'radar',level:'surface',message:'true',marker:prefs.weatherMapPin?'true':'false',...(prefs.weatherMapPin?{detailLat:place.lat,detailLon:place.lon}:{}),metricTemp:prefs.units==='imperial'?'°F':'°C',metricWind:prefs.units==='imperial'?'mph':'km/h',metricRain:prefs.units==='imperial'?'in':'mm'});
  }
  function syncWindy(){
    scheduleWeatherRefresh();
    const place=mapPlace(),frame=$('daily-windy-frame');
    const visible=active&&!document.hidden&&prefs.weatherEnabled&&prefs.radarEnabled&&!!place;
    $('daily-weather-section').hidden=!prefs.weatherEnabled;
    $('daily-windy').hidden=!prefs.radarEnabled||!place;
    if(!visible){frame.removeAttribute('src');return;}
    const url=windyUrl(place);if(frame.getAttribute('src')!==url)frame.src=url;
    $('daily-windy-location').textContent=place.name;
    $('daily-windy-external').href=`https://www.windy.com/?radar,${place.lat},${place.lon},7`;
  }
  function radar(){
    const place=mapPlace();if(!place){openSettings().then(()=>tab('weather'));return;}
    const dialog=$('daily-radar-dialog'),frame=$('daily-radar-frame');
    $('daily-radar-status').textContent='Windy · '+place.name;
    $('daily-radar-external').href=`https://www.windy.com/?radar,${place.lat},${place.lon},7`;
    $('daily-radar-caption').textContent='Interactive radar by Windy. Use its playback controls and legend. If the map does not load, open Windy using the link below.';
    frame.src=windyUrl(place);dialog.showModal();
  }
  let alertRequest=0;
  async function alerts(){
    const token=generation,request=++alertRequest,box=$('daily-alerts');alertsLoading=false;
    box.hidden=!prefs.alertsEnabled;
    if(!prefs.alertsEnabled||!prefs.weatherEnabled)return;
    if(!prefs.location){box.replaceChildren();return;}
    alertsLoading=true;lastAlerts=Date.now();
    const locationKey=prefs.location.lat+','+prefs.location.lon;if(box.dataset.location!==locationKey){box.dataset.location=locationKey;box.replaceChildren(make('p','Checking weather alerts…','daily-credit'));}
    try{
      const d=await get('/api/daily/alerts?'+new URLSearchParams(prefs.location));
      if(token!==generation||request!==alertRequest)return;
      box.replaceChildren();
      if(!d.supported){box.append(make('p','NWS alerts are available for U.S. locations. Alert coverage is unavailable here.','daily-credit'));return;}
      if(!d.alerts.length)box.append(make('p',d.stale?'No active alerts in the last successful check.':'No active weather alerts.','daily-credit'));
      for(const alert of d.alerts){
        const details=make('details',undefined,'weather-alert');details.dataset.severity=alert.severity;
        const summary=make('summary','⚠ '+alert.event);details.append(summary,make('p',alert.severity+' · '+alert.headline),make('p',alert.area,'muted'));
        if(alert.ends)details.append(make('p','Until '+new Date(alert.ends).toLocaleString(),'daily-credit'));
        if(alert.description)details.append(make('p',alert.description,'alert-description'));
        if(alert.instruction)details.append(make('p',alert.instruction,'alert-instructions'));
        details.append(link('Official NWS forecast & alerts ↗',d.url));box.append(details);
      }
      box.append(make('p',stamp(d)+(d.stale?' · Live alert check failed':''),'daily-credit'));
    }catch(e){if(token!==generation||request!==alertRequest)return;box.replaceChildren(make('p','Weather alerts unavailable. '+e.message+' Refresh to retry.','daily-credit'));}
    finally{if(request===alertRequest){alertsLoading=false;scheduleWeatherRefresh();}}
  }
  function gameDate(game){
    if(!game?.date)return 'Date to be announced';
    const date=new Date(game.date);
    if(Number.isNaN(date.getTime()))return 'Date to be announced';
    return date.toLocaleString([],game.timeTBD?{weekday:'short',month:'short',day:'numeric'}:{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})+(game.timeTBD?' · Time TBD':'');
  }
  function scoreGame(game,label,league){
    const row=make('div',undefined,'score-result');row.append(make('p',label+' · '+(game.status||game.state),'daily-byline'));
    row.append(make('p',gameDate(game),'daily-byline'));
    const box=game.box,columns=box?.columns||(league==='mlb'?['R','H','E']:league==='nhl'?['1','2','3','T']:['1','2','3','4','T']);
    const table=make('table',undefined,'box-score-table');
    const caption=make('caption',`${label} · ${game.teams.map(t=>t.name).join(' vs ')}`,'sr-only');table.append(caption);
    const header=make('tr');const teamHeader=make('th','Team');teamHeader.scope='col';header.append(teamHeader);
    for(const title of columns){const th=make('th',title);th.scope='col';header.append(th);}
    const head=make('thead');head.append(header);table.append(head);const body=make('tbody');
    for(const team of game.teams){
      const tr=make('tr'),name=make('th',team.name);name.scope='row';tr.append(name);
      const stats=box?.rows.find(r=>r.id===team.id);
      const cells=box?(stats?.cells||columns.map(()=>null)):columns.map(c=>c==='T'||c==='R'?team.score:null);
      for(const [i,value] of cells.entries()){const td=make('td',value===null||value===undefined||value===''?'—':String(value));const totalColumn=columns[i];if(totalColumn==='T'||totalColumn==='R'){td.className='score-total';if(stats?.winner&&game.state==='post')td.classList.add('winning-total');}tr.append(td);}body.append(tr);
    }
    table.append(body);const wrap=make('div',undefined,'box-score-scroll');wrap.append(table);row.append(wrap);
    if(game.boxUnavailable)row.append(make('p','Detailed statistics unavailable. Showing reported totals.','daily-credit'));
    if(box?.stale)row.append(make('p','Cached box score · checked '+time(box.fetchedAt),'daily-credit'));
    row.append(link('Box score ↗',game.url));return row;
  }
  function tournamentDates(event){
    if(!event.startDay)return 'Date to be announced';
    const format=new Intl.DateTimeFormat([],{month:'short',day:'numeric',year:'numeric'}),start=new Date(event.startDay+'T12:00:00');
    if(event.endDay&&event.endDay>event.startDay)return format.formatRange(start,new Date(event.endDay+'T12:00:00'));
    return format.format(start);
  }
  let golfExpandedId=null,golfScrollTop=0;
  function renderGolf(card,d){
    const event=d.current;
    if(event){
      const row=make('div',undefined,'score-game pga-tournament');
      row.append(make('p',event.state==='in'?(d.stale?'Last reported live':'Live tournament'):'Last tournament','daily-byline'),make('h4',event.name),make('p',tournamentDates(event),'daily-byline'));
      if(event.location)row.append(make('p',event.location,'muted'));
      row.append(make('p',(event.state==='post'?'Final standings':event.status||'In progress')+(event.round?' · Round '+event.round:''),'daily-byline'));
      if(event.leaders?.length){
        if(golfExpandedId&&golfExpandedId!==event.id){golfExpandedId=null;golfScrollTop=0;}
        const heading=make('p',undefined,'daily-byline');row.append(heading);
        const table=make('table',undefined,'box-score-table pga-leaderboard'),caption=make('caption',undefined,'sr-only');table.append(caption);
        const head=make('thead'),tr=make('tr');for(const label of ['Pos','Player','Score','Thru']){const th=make('th',label);th.scope='col';tr.append(th);}head.append(tr);table.append(head);
        const body=make('tbody');table.append(body);const wrap=make('div',undefined,'box-score-scroll');wrap.id='pga-leaderboard-rows';wrap.append(table);
        const toggle=button('',()=>{golfExpandedId=golfExpandedId===event.id?null:event.id;golfScrollTop=0;drawRows();toggle.focus({preventScroll:true});});toggle.className='pga-leaderboard-toggle';toggle.setAttribute('aria-controls',wrap.id);
        function drawRows(){
          const expanded=golfExpandedId===event.id;
          heading.textContent=expanded?'Full leaderboard · '+event.leaders.length+' entries':'Top 3';caption.textContent='PGA Tour · '+(expanded?'Full leaderboard':'Top 3')+' · '+event.name;
          body.replaceChildren();for(const player of (expanded?event.leaders:event.leaders.slice(0,3))){const tr=make('tr'),name=make('th',player.name);name.scope='row';tr.append(make('td',player.rank),name,make('td',player.score,'score-total'),make('td',player.thru));body.append(tr);}
          wrap.classList.toggle('pga-expanded',expanded);toggle.textContent=expanded?'Show top 3 ▴':'Full leaderboard ▾';toggle.setAttribute('aria-expanded',String(expanded));
          const savedTop=expanded?golfScrollTop:0;requestAnimationFrame(()=>{if(wrap.isConnected)wrap.scrollTop=savedTop;});
        }
        drawRows();wrap.onscroll=()=>{if(golfExpandedId===event.id)golfScrollTop=wrap.scrollTop;};
        row.append(wrap,make('p','Score relative to par · T = tied · F = finished','daily-credit'));
        if(event.leaders.length>3&&event.leaderboardComplete)row.append(toggle);
        else if(event.leaders.length>3)row.append(make('p','Saved preview · Refresh to load the full leaderboard.','daily-credit'));
      }else row.append(make('p','Leaderboard is not yet available.','muted'));
      card.append(row);
    }else card.append(make('p','Tournament results are not yet available.','muted'));
    const next=make('div',undefined,'score-next pga-next');next.append(make('p','Next tournament','daily-byline'));
    if(d.next){next.append(make('h4',d.next.name),make('p',tournamentDates(d.next)),make('p',d.next.location||(d.next.detailsUnavailable?'Venue details unavailable.':'Venue to be announced.'),'muted'));if(d.next.timeTBD)next.append(make('p','Tee times to be announced.','daily-credit'));next.append(link('Tournament details ↗',d.next.url));}
    else next.append(make('p','Next tournament not yet listed.','muted'));
    card.append(next);if(d.notice)card.append(make('p',d.notice,'daily-credit'));
  }
  function renderLeague(card,d,league){
    card.replaceChildren(make('h3',d.label));
    if(league==='pga')renderGolf(card,d);
    else{
    if(!d.summaries?.length)card.append(make('p','No team schedules available. Choose a favorite in Settings → Sports.','muted'));
    for(const summary of d.summaries||[]){
      const row=make('div',undefined,'score-game');row.append(make('h4',summary.name));
      if(summary.error){row.append(make('p',summary.error,'muted'));card.append(row);continue;}
      if(summary.live)row.append(scoreGame(summary.live,d.stale?'Last reported live':'Live now',league));
      if(summary.last)row.append(scoreGame(summary.last,'Last game',league));else row.append(make('p','Last game result unavailable.','muted'));
      const next=make('div',undefined,'score-next');next.append(make('p','Next game','daily-byline'));
      if(summary.next){next.append(make('p',summary.next.teams.map(t=>t.name).join(' vs ')),make('p',gameDate(summary.next)),make('p',summary.next.location||'Venue to be announced','muted'));}else next.append(make('p','Next game not yet announced.','muted'));
      row.append(next,make('p',stamp({provider:'ESPN schedule',stale:summary.stale,fetchedAt:summary.fetchedAt}),'daily-credit'));card.append(row);
    }
    }
    const newsLimit=prefs.sportsNewsLimits[league];
    if(newsLimit>0){const headlines=make('div',undefined,'sports-headlines');for(const n of (d.headlines||[]).slice(0,newsLimit)){const p=make('p');p.append(articleLink(n.title,n.url));headlines.append(p);}card.append(headlines);if(d.newsStale)card.append(make('p','Sports headlines unavailable or cached.','muted'));}
    card.append(make('p',stamp(d),'daily-credit'));
  }
  async function sports(){
    const token=generation,box=$('daily-sports');
    if(!prefs.leagues.length){box.replaceChildren(make('p','Choose leagues in Settings → Sports.','muted'));return;}
    await Promise.all(prefs.leagues.map(async league=>{
      let card=box.querySelector('[data-league="'+league+'"]');
      if(!card){card=make('section',undefined,'league-board');card.dataset.league=league;card.append(make('h3',league==='pga'?'PGA Tour':league.toUpperCase()),make('p','Loading scores…','muted'));box.append(card);}
      try{
        const favorites=prefs.favorites[league]||[];
        const d=await get('/api/daily/sports?'+new URLSearchParams({league,limit:prefs.sportsLimit,favorites:favorites.join(',')}));if(token!==generation)return;
        if(league==='pga'&&shownSports?.data.pga?.current?.leaders?.length&&!d.current?.leaders?.length)throw Error('PGA leaderboard unavailable');
        if(shownSports?.data[league]?.summaries?.some(s=>!s.error)&&!d.summaries?.some(s=>!s.error))throw Error('Team schedules unavailable');
        renderLeague(card,d,league);
        shownSports=remember('sports',{...(shownSports?.data||{}),[league]:d});
      }catch(e){if(token!==generation)return;const saved=shownSports?.data[league];if(saved){renderLeague(card,{...saved,stale:true,summaries:saved.summaries?.map(s=>({...s,stale:true}))},league);card.append(make('p','Refresh unavailable · Showing saved scores','daily-credit'));}else card.replaceChildren(make('h3',league==='pga'?'PGA Tour':league.toUpperCase()),make('p',e.message+' · Refresh to retry.','muted'));}
    }));if(token===generation)lastSports=Date.now();
  }
  function restore(){
    feedChoices();feedRequest++;feedLoading=false;feedError='';newsError='';
    feedRecord=feedView==='edition'?null:cachedFeedView(feedCache,feedViewKey(state.sources,feedView,prefs.newsHours));if(feedRecord)feedRecord={...feedRecord,saved:true};feedItems=feedRecord?.items||[];
    const sourceData=state.sources?.length?state.sources:readStore('news-osint.source-cache',null)?.sources;
    shownNews=cachedSection(cache,'news',prefs);
    if(shownNews&&sourceData&&shownNews.feeds!==feedSignature(sourceData,prefs))shownNews=null;
    if(shownNews){items=shownNews.data.items;edition.updateNews(shownNews.data.pool||items);savedNotice(shownNews);editionNotice='Showing saved headlines · Feeds will refresh in the background.';}
    else{items=[];edition.updateNews([]);$('daily-updated').textContent='Gathering your edition…';editionNotice='';$('connection-status').textContent='Checking coverage…';}
    renderNews();
    shownWeather=cachedSection(cache,'weather',prefs);
    try{if(shownWeather){renderWeather({...shownWeather.data,stale:true});$('daily-weather').append(make('p','Saved forecast · '+savedTime(shownWeather.savedAt),'daily-credit'));}else msg('daily-weather','Checking weather…');}catch{shownWeather=null;msg('daily-weather','Checking weather…');}
    shownSports=cachedSection(cache,'sports',prefs);$('daily-sports').replaceChildren();
    for(const league of prefs.leagues){const d=shownSports?.data[league];if(!d)continue;const card=make('section',undefined,'league-board');card.dataset.league=league;try{renderLeague(card,{...d,stale:true,summaries:d.summaries?.map(s=>({...s,stale:true}))},league);card.append(make('p','Saved scores · Checking for updates…','daily-credit'));$('daily-sports').append(card);}catch{delete shownSports.data[league];}}
  }
  async function refresh(){if(busy){refresh.pending=true;return;}busy=true;$('daily-refresh').disabled=true;try{await Promise.allSettled([news(),feedNews(),weather(),alerts(),sports(),edition.refresh()]);}finally{busy=false;$('daily-refresh').disabled=false;if(refresh.pending){refresh.pending=false;refresh();}}}
  function tab(name){const tabs=[...document.querySelectorAll('[data-settings-tab]')];for(const t of tabs){const chosen=t.dataset.settingsTab===name;t.setAttribute('aria-selected',String(chosen));t.tabIndex=chosen?0:-1;$('settings-panel-'+t.dataset.settingsTab).hidden=!chosen;}writeStore('news-osint.settings-tab',name);if(name==='sports'&&draft)loadTeams();}
  function sourceChoices(){if(!draft)return;const box=$('daily-source-choices');box.replaceChildren();for(const s of state.sourceDraft||[]){const label=make('label'),input=make('input');input.type='checkbox';input.checked=!draft.newsSources||draft.newsSources.includes(s.id);input.disabled=!s.enabled;input.dataset.feedId=s.id;input.onchange=()=>{draft.newsSources=[...box.querySelectorAll('input:checked')].map(x=>x.dataset.feedId);};label.append(input,document.createTextNode(s.name+(s.enabled?'':' (disabled)')));box.append(label);}}
  let teamsRequest=0;
  async function loadTeams(){const request=++teamsRequest;const box=$('daily-sports-choices');box.replaceChildren();for(const league of sportsLeagues){const section=make('div',undefined,'settings-league'),label=make('label'),check=make('input');check.type='checkbox';check.checked=draft.leagues.includes(league);check.onchange=()=>{draft.leagues=sportsLeagues.filter(l=>l===league?check.checked:draft.leagues.includes(l));};label.append(check,document.createTextNode(league==='pga'?'PGA Tour':league.toUpperCase()));section.append(label);box.append(section);if(league==='pga'){section.append(make('p','Top three from the current or latest tournament; expand Full leaderboard to see the entire field, followed by the next tournament dates and venue. The team-summary limit does not affect golf.','muted'));continue;}const select=make('select');select.multiple=true;select.size=5;select.setAttribute('aria-label',league.toUpperCase()+' favorite teams');const status=make('p','Loading teams…','muted');section.append(status);get('/api/daily/teams?league='+league).then(d=>{if(request!==teamsRequest)return;for(const t of d.teams){const option=new Option(t.name,t.id);option.selected=(draft.favorites[league]||[]).includes(t.id);select.append(option);}select.onchange=()=>draft.favorites[league]=[...select.selectedOptions].map(o=>o.value);status.textContent='Favorites appear first, up to your display limit · Ctrl/Cmd click to select several';section.append(select);}).catch(e=>{status.textContent=e.message;section.append(button('Retry loading teams',loadTeams));});}}
  function locationLabel(){
    $('daily-location-current').textContent=draft.location?.name||'No weather location selected';
    const follow=$('daily-map-follow-weather').checked;
    $('daily-map-location-controls').hidden=follow;
    $('daily-map-location-current').textContent=follow?'Follows weather: '+(draft.location?.name||'Choose a weather location'):draft.mapLocation?.name||'No separate map location selected';
  }
  async function prepareSettings(){draft=structuredClone(prefs);menuChoices();await edition.prepareSettings();for(const [id,key] of Object.entries(fields)){const el=$('daily-'+id);if(el.type==='checkbox')el.checked=!!draft[key];else el.value=String(draft[key]);}for(const league of sportsLeagues)$('daily-sports-news-limit-'+league).value=String(draft.sportsNewsLimits[league]);locationLabel();$('daily-location-results').replaceChildren();$('daily-map-location-results').replaceChildren();sourceChoices();const context=$('daily-ai-context');context.replaceChildren(...[...$('analysis-context').options].filter(o=>o.value!=='custom').map(o=>o.cloneNode(true)));context.value=readStore('news-osint.daily-ai-context','auto');$('daily-ai-detail').value=readStore('news-osint.ai-mode.'+state.aiProvider,state.aiProvider==='antigravity'?'detailed':readStore('news-osint.ai-mode','quick'));tab(readStore('news-osint.settings-tab','general'));}
  async function saveSettings(){await edition.saveSettings();for(const [id,key] of Object.entries(fields)){const el=$('daily-'+id);draft[key]=el.type==='checkbox'?el.checked:typeof prefs[key]==='number'?Number(el.value):el.value;}draft.sportsNewsLimits=Object.fromEntries(sportsLeagues.map(league=>[league,Number($('daily-sports-news-limit-'+league).value)]));draft.sectionMenu=sectionMenuSettings(draft.sectionMenu);prefs=draft;generation++;writeStore('news-osint.daily-settings',prefs);writeStore('news-osint.daily-ai-context',$('daily-ai-context').value);if(state.aiProvider==='ollama')writeStore('news-osint.ai-mode',$('daily-ai-detail').value);writeStore('news-osint.ai-mode.'+state.aiProvider,$('daily-ai-detail').value);const option=$('analysis-context').querySelector(`option[value="${$('daily-ai-context').value}"]`);if(option){$('analysis-context').value=option.value;$('analysis-context').dispatchEvent(new Event('change'));}apply();edition.changed();applySectionMenu();restore();syncWindy();if(active)refresh();}
  for(const t of document.querySelectorAll('[data-settings-tab]')){t.onclick=()=>tab(t.dataset.settingsTab);t.onkeydown=e=>{const tabs=[...document.querySelectorAll('[data-settings-tab]')],i=tabs.indexOf(t);let next;if(e.key==='ArrowDown')next=(i+1)%tabs.length;if(e.key==='ArrowUp')next=(i+tabs.length-1)%tabs.length;if(e.key==='Home')next=0;if(e.key==='End')next=tabs.length-1;if(next!==undefined){e.preventDefault();tabs[next].click();tabs[next].focus();}};}
  for(const prefix of ['location','map-location']){
    $('daily-'+prefix+'-find').onclick=async()=>{
      const target='daily-'+prefix+'-results';msg(target,'Searching…');
      try{const d=await get('/api/daily/places?q='+encodeURIComponent($('daily-'+prefix+'-query').value));$(target).replaceChildren(...d.places.map(p=>button(p.name,()=>{draft[prefix==='location'?'location':'mapLocation']=p;locationLabel();$(target).replaceChildren();})));if(!d.places.length)msg(target,'No matching cities. Try coordinates.');}catch(e){msg(target,e.message);}
    };
    $('daily-'+prefix+'-query').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('daily-'+prefix+'-find').click();}};
  }
  $('daily-feed-choice').onchange=event=>selectFeed(event.target.value);
  $('daily-feed-return').onclick=()=>selectFeed('edition');
  new ResizeObserver(sizeFeedColumn).observe(document.querySelector('.daily-sidebar'));
  window.addEventListener('resize',sizeFeedColumn);
  $('daily-section-menu-reset').onclick=()=>{draft.sectionMenu=sectionMenuSettings();menuChoices();};
  $('daily-map-follow-weather').onchange=locationLabel;
  $('daily-windy-expand').onclick=radar;
  document.addEventListener('visibilitychange',syncWindy);
  $('daily-import-weather').onclick=async()=>{try{const d=await get('/api/daily/defaults');if(!d.location)throw Error('Isobar has no saved location. Search for a city below.');draft.location=d.location;$('daily-units').value=d.units;locationLabel();}catch(e){msg('daily-location-results',e.message);}};
  function scrollContent(top){$('daily-view').scrollTo({top,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
  for(const anchor of document.querySelectorAll('.edition-nav a[href^="#"]'))anchor.addEventListener('click',event=>{
    if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const target=$(anchor.hash.slice(1));if(!target)return;event.preventDefault();
    const main=$('daily-view');scrollContent(Math.max(0,main.scrollTop+target.getBoundingClientRect().top-main.getBoundingClientRect().top-16));
  });
  $('daily-return-top').onclick=()=>{scrollContent(0);$('daily-view').focus({preventScroll:true});};
  $('daily-refresh').onclick=refresh;$('daily-weather-settings').onclick=async()=>{await openSettings();tab('weather');};$('daily-sports-settings').onclick=async()=>{await openSettings();tab('sports');};$('daily-radar-close').onclick=()=>$('daily-radar-dialog').close();$('daily-radar-dialog').onclose=()=>$('daily-radar-frame').removeAttribute('src');
  setInterval(()=>{if(!active||document.hidden||busy)return;apply();if(prefs.refreshMinutes&&Date.now()-lastNews>prefs.refreshMinutes*60000){news();feedNews();}if(Date.now()-lastSports>60000)sports();},60000);
  apply();restore();clippings();
  return {get prefs(){return prefs;},get items(){return items;},clippings,sourceChoices,prepareSettings,saveSettings,tab,async start(){if(!readStore('news-osint.daily-settings',null)){try{const d=await get('/api/daily/defaults');prefs.location=d.location;prefs.units=d.units;writeStore('news-osint.daily-settings',prefs);apply();}catch{}}restore();ready=true;if(active&&!started){started=true;refresh();}},activate(value){active=value;edition.activate(value);syncWindy();if(value)sizeFeedColumn();if(value&&ready&&!started){started=true;refresh();}},refresh};
}
