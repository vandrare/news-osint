// Lightweight English headline/excerpt suggestions, without a model or network call.
const STOP=new Set(`a an the and or but for from in into of on to with at by as is are was were be been being this that it its their his her our your over after before amid during says said say new latest live update updates news report reports reporting according more less about how why what when where who which will would could should can may might has have had do does did not no yes than then also up out off all some many most amid via today yesterday tomorrow breaking exclusive opinion analysis watch video photos photo read full story here us u s uk scientists researchers officials people city country government president minister prime governor senator representative mayor mr mrs ms dr professor chief executive former current outlines outlined discusses discussed deepens worsens grows expands declines cuts draws reveals announced announces announce approves approved approve seeks seek backs calls called call warns warned warning considers moves move meets meeting visits visit unveils plans plan tells told urges urged slams faces face hits hit gets get goes go makes make take takes looks look seen set makes against says workers residents experts study studies results finds found reveals revealed increase fall rise years year months month week days day`.split(/\s+/));
const TOPICS=new Set('election elections earthquake earthquakes ceasefire war conflict flooding flood drought hurricane wildfire fires inflation economy tariffs trade immigration climate energy oil gas water river restoration health healthcare vaccine vaccines pandemic technology cybersecurity ransomware ai artificial intelligence quantum computing transit transport housing education schools sports trial lawsuit corruption sanctions peace talks nuclear missile missiles hostages protest protests strike strikes'.split(' '));
const ROLES=new Set('President Minister Prime Governor Senator Representative Mayor Mr Mrs Ms Dr Professor Chief Executive Former'.split(' '));
const words=text=>String(text||'').match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)||[];
export const researchQuery=term=>{const clean=words(term).join(' ');return clean.includes(' ')?'"'+clean+'"':clean;};
export function storyResearchTerms(item){
  const candidates=new Map();
  function add(text,score){text=words(text).join(' ');if(!text||text.length>90)return;const key=text.toLocaleLowerCase();const old=candidates.get(key);if(!old||score>old.score)candidates.set(key,{term:text,score});}
  const title=String(item.title||'').replace(/\s+[|–—]\s+[^|–—]+$/u,'');
  for(const [text,bonus] of [[title,20],[String(item.summary||'').slice(0,1000),0]]){
    const tokens=words(text);
    let run=[];
    function flush(){
      while(run.length&&ROLES.has(run[0]))run.shift();
      if(run.length&&run.length<=4){const term=run.join(' '),useful=run.filter(w=>!STOP.has(w.toLowerCase())||['us','uk'].includes(w.toLowerCase()));if(useful.length&&(!STOP.has(term.toLowerCase())||term.toLowerCase()==='us'))add(term,(run.length===1&&TOPICS.has(term.toLowerCase())?50:60+run.length*5)+bonus);}
      run=[];
    }
    let previousEnd=0;
    for(const match of text.matchAll(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)){
      const token=match[0],lower=token.toLowerCase();
      if(/[.!?:;,\n—|]/u.test(text.slice(previousEnd,match.index)))flush();
      if(ROLES.has(token)||(STOP.has(lower)&&!['new','us','uk','city','river'].includes(lower)))flush();
      else if(/^\p{Lu}/u.test(token))run.push(token);else flush();
      previousEnd=match.index+token.length;
    }flush();
    // Prefer meaningful short topics; never join unrelated words into a phrase.
    for(let i=0;i<tokens.length;i++){
      const token=tokens[i],lower=token.toLowerCase();
      if(STOP.has(lower)||lower.length<3||/^\d+$/.test(lower))continue;
      const next=tokens[i+1];
      if(TOPICS.has(lower))add(token,50+bonus);
      if(next&&!STOP.has(next.toLowerCase())&&!/^\d+$/.test(next))add(token+' '+next,(TOPICS.has(lower)&&TOPICS.has(next.toLowerCase())?56:TOPICS.has(lower)?52:TOPICS.has(next.toLowerCase())?48:32)+bonus-i*.1);
      add(token,20+bonus-i*.1);
    }
  }
  const ranked=[...candidates.values()].sort((a,b)=>b.score-a.score);
  const threshold=ranked[0]?.score>=70?70:0;
  return ranked.filter(x=>x.score>=threshold&&!ranked.some(y=>y!==x&&y.score>=x.score&&(' '+y.term.toLowerCase()+' ').includes(' '+x.term.toLowerCase()+' '))).slice(0,6).map(x=>x.term);
}
