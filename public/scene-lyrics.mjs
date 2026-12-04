import {lyricProgress} from './lyric-progress.mjs';

export function sceneLyricState(lines,time,duration){
 let index=-1;for(let i=0;i<lines.length&&lines[i].time<=time;i++)index=i;
 const line=lines[index],progress=lyricProgress(lines,index,time,duration);
 const text=line?.text||'';
 return {index,text,precise:progress.precise,lit:progress.revealed||0,current:progress.current??-1};
}

export function installSceneLyrics({getState}){
 const scene=document.querySelector('#listening-scene');if(!scene)return;
 const glow=document.createElement('div');glow.className='scene-audio-glow';glow.setAttribute('aria-hidden','true');
 const panel=document.createElement('div');panel.className='scene-live-lyrics';
 const line=document.createElement('div');line.className='scene-live-line';
 const hint=document.createElement('small');panel.append(line,hint);scene.prepend(glow);scene.append(panel);
 let energy=0,bass=0,smoothed=0,key='',lastSpectrum=0,entrance=null;
 window.minelinkBridge?.addEventListener('message',event=>{if(event.data?.type==='spectrum'){energy=Math.max(0,Math.min(1,event.data.energy||0));bass=Math.max(0,Math.min(1,event.data.bass||0));lastSpectrum=performance.now();}});
 const update=()=>{
  const visible=document.body.classList.contains('scene-mode')&&!document.body.classList.contains('focus-listening')&&!document.querySelector('#lyrics-dialog')?.open;
  panel.hidden=glow.hidden=!visible;if(!visible){entrance?.cancel();entrance=null;return;}const state=getState();
  const moment=sceneLyricState(state.lyrics||[],state.time,state.duration),nextKey=JSON.stringify([state.track?.id,moment.index,moment.text]);
  if(key!==nextKey){const hadLine=Boolean(line.textContent);key=nextKey;entrance?.cancel();entrance=null;line.replaceChildren();for(const character of Array.from(moment.text)){const span=document.createElement('span');span.textContent=character===' '?'\u00a0':character;line.append(span);}if(hadLine&&moment.text&&!matchMedia('(prefers-reduced-motion: reduce)').matches){entrance=line.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:260,easing:'cubic-bezier(.2,.7,.2,1)'});}}
  for(let i=0;i<line.children.length;i++){const glyph=line.children[i];glyph.classList.toggle('is-sung',i<moment.lit);glyph.classList.toggle('is-current',i===moment.current);}
  const hintText=moment.text?(moment.precise?'':'逐字进度为行时间估算'):(state.lyrics?.length?'前奏 · 音乐在继续':'这首歌暂无同步歌词');
  if(hint.textContent!==hintText){hint.toggleAttribute('data-optional-note',Boolean(moment.text));hint.textContent=hintText;}
  const target=state.paused||performance.now()-lastSpectrum>500?0:bass;
  smoothed+=(target-smoothed)*.25;
  glow.style.transform=`scale(${1+smoothed*.035}) translateY(${-smoothed*3}px)`;
  glow.style.opacity=String(.12+smoothed*.22);
  panel.style.setProperty('--lyric-energy',state.paused?0:energy);
 };
 // A fixed, small DOM and one low-resolution CSS glow; no extra renderer or full-screen canvas.
 setInterval(update,80);update();
}
