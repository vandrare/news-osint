import {groupCoverage} from './research-utils.mjs';
export const PANELS=[['local','Local Briefing'],['world','Around the World'],['perspectives','Different Perspectives'],['developing','Developing Stories'],['history','On This Day'],['agenda','Today’s Agenda']];
export const SECTION_MENU=[['headlines','Headlines','daily-headlines'],['feeds','News feeds',null],['weather','Weather','daily-weather-section'],['extras','More in your edition','daily-edition-extras'],['sports','Sports','daily-sports-section'],['clippings','Saved clippings','daily-clippings-section']];
export function sectionMenuSettings(value){
  const saved=Array.isArray(value)?value:[],known=new Map(SECTION_MENU.map(([id,label])=>[id,label])),seen=new Set(),rows=[];
  for(const row of [...saved,...SECTION_MENU.map(([id,label])=>({id,label}))]){
    if(!row||!known.has(row.id)||seen.has(row.id))continue;
    seen.add(row.id);rows.push({id:row.id,label:typeof row.label==='string'&&row.label.trim()?row.label.trim().slice(0,48):known.get(row.id)});
  }
  return rows;
}
export function editionDate(date=new Date()){
  const day=date.getDate(),suffix=day%100>=11&&day%100<=13?'th':({1:'st',2:'nd',3:'rd'}[day%10]||'th');
  return date.toLocaleDateString('en-US',{month:'long'})+' '+day+suffix+' '+date.getFullYear();
}
export function panelSettings(value={}){
  const known=new Set(PANELS.map(([id])=>id)),order=[...new Set((Array.isArray(value.order)?value.order:[]).filter(id=>known.has(id)))];
  return {order:[...order,...[...known].filter(id=>!order.includes(id))],enabled:Array.isArray(value.enabled)?[...new Set(value.enabled.filter(id=>known.has(id)))]:[...known],limit:[2,3,4,5,6].includes(value.limit)?value.limit:3,localQuery:typeof value.localQuery==='string'?value.localQuery.slice(0,180):''};
}
export function matchesTopic(item,query){
  const tokens=(query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu)||[]),text=(item.title+' '+(item.summary||'')).toLocaleLowerCase();
  const words=new Set(text.match(/[\p{L}\p{N}]+/gu)||[]);return !!tokens.length&&tokens.every(t=>words.has(t));
}
const REGIONS=[['Europe',/\b(?:Europe|European|Ukraine|Ukrainian|Russia|Russian|Britain|British|London|France|French|Germany|German|Poland|NATO|Brussels)\b/i],['Middle East',/\b(?:Middle East|Israel|Israeli|Gaza|Palestinian|Iran|Iranian|Lebanon|Lebanese|Syria|Syrian|Jordan|Saudi|Yemen|Iraq|Qatar|Netanyahu)\b/i],['Asia & Pacific',/\b(?:Asia|Asian|Pacific|China|Chinese|Japan|Japanese|Korea|Korean|India|Indian|Pakistan|Taiwan|Taiwanese|Australia|Australian|Indonesia|Philippines|Myanmar)\b/i],['Africa',/\b(?:Africa|African|Sudan|Sudanese|Kenya|Kenyan|Nigeria|Nigerian|Ethiopia|Congo|Somalia)\b/i],['Americas',/\b(?:Canada|Canadian|Mexico|Mexican|Brazil|Brazilian|Argentina|Colombia|Venezuela|Cuba|Chile|Peru)\b/i]];
export function regionalStories(items){
  const seen=new Set(),rows=[];for(const [region,pattern] of REGIONS){const story=items.find(i=>!seen.has(i.url)&&pattern.test(i.title+' '+(i.summary||'')));if(story){seen.add(story.url);rows.push({region,item:story});}}return rows;
}
export function perspectives(items){
  return groupCoverage(items).map(group=>{const publishers=new Set(),urls=new Set();return group.filter(item=>{const publisher=(item.source||item.sourceId||'').toLowerCase();if(publishers.has(publisher)||urls.has(item.url))return false;publishers.add(publisher);urls.add(item.url);return true;});}).filter(group=>group.length>=2);
}
export function dayKey(zone,date=new Date()){const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);return ['year','month','day'].map(type=>parts.find(p=>p.type===type).value).join('-');}

export function agendaGroups(events,zone,today=dayKey(zone)){
  const groups=new Map();
  for(const event of events){const date=dayKey(zone,new Date(event.start)),key=date<today?today:date;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(event);}
  return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([date,events])=>({date,events:events.sort((a,b)=>Number(!a.allDay)-Number(!b.allDay)||a.start.localeCompare(b.start))}));
}

export function historyDate(date,year){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return String(year||'Date unavailable');
  const day=new Date(date+'T12:00:00');if(Number.isNaN(day.getTime()))return String(year||'Date unavailable');
  const monthDay=day.toLocaleDateString('en-US',{month:'long',day:'numeric'});
  return monthDay+(year?' '+year:'');
}
