import {holdFinishedLyric,lyricFallbackPhase,lyricProgress} from '../public/lyric-progress.mjs';
let snapshot={lines:[],index:-1,time:0,paused:true},received=performance.now();
let prefs={lines:2,jump:false},lastLine;
const current=document.querySelector('#current'),following=document.querySelector('#next');
const viewport=document.querySelector('#line-viewport');
lyricsHost.onStyle(value=>{
 prefs=value;
 document.body.classList.toggle('transparent-style',value.style==='transparent');
 document.body.classList.toggle('glass-text-style',value.style==='glass-text');
 document.body.style.fontFamily=value.font;
 Object.assign(current.style,{fontSize:value.size+'px',fontWeight:value.weight});
 document.body.style.setProperty('--sung',value.sung);
 document.body.style.setProperty('--unsung',value.unsung);
 following.hidden=value.lines===1;
 following.style.fontSize=Math.max(14,Math.round(value.size*.6))+'px';
 document.body.classList.toggle('jump',value.jump);
 paint();
});
lyricsHost.onLines(value=>{snapshot=value;received=performance.now();paint();});
function paint(){
 const time=snapshot.time+(snapshot.paused?0:(performance.now()-received)/1000);
 const lines=snapshot.lines||[];
 let index=-1;for(let i=0;i<lines.length&&lines[i].time<=time;i++)index=i;
 const phase=lyricFallbackPhase(lines,index);
 const held=holdFinishedLyric(lines,index,time,snapshot.duration);
 index=held?.index??index;
 const line=lines[index],progress=lyricProgress(lines,index,held?.time??time,snapshot.duration);
 const info=phase==='no-lyrics'&&snapshot.song;
 const text=line?.text||(info?[info.title,prefs.lines===1?info.artist:''].filter(Boolean).join(' · '):'')||(!lines.length&&prefs.style!=='glass-text'?snapshot.current||'Earloom':'');
 if(text!==lastLine){
  lastLine=text;current.replaceChildren();
  for(const char of Array.from(text)){const glyph=document.createElement('span');glyph.textContent=char;current.append(glyph);}
 }
 const upcoming=lines.slice(index+1).find(item=>!item.instrumental&&item.text)?.text;
 const next=info?info.artist||'':held?upcoming||'':line?.translation||upcoming||'';
 if(following.textContent!==next)following.textContent=next;
 const glyphs=current.children;
 for(let i=0;i<glyphs.length;i++){
  glyphs[i].classList.toggle('sung',!lines.length||i<progress.revealed);
  glyphs[i].classList.toggle('current',i===progress.current);
 }
 const head=glyphs[Math.max(0,progress.current>=0?progress.current:progress.revealed-1)];
 const max=Math.max(0,current.scrollWidth-viewport.clientWidth),offset=Math.min(max,Math.max(0,(head?.offsetLeft||0)-viewport.clientWidth*.55));
 const transform='translateX('+(-offset)+'px)';
 if(current.style.transform!==transform)current.style.transform=transform;
}
setInterval(()=>{if(!snapshot.paused)paint();},60);
document.querySelector('#close').onclick=()=>lyricsHost.close();
lyricsHost.ready();
