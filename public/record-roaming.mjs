import {installImmersiveIdle} from './immersive-idle.mjs';
import {holdFinishedLyric,lyricProgress,lyricTimings} from './lyric-progress.mjs';
import {createImmersiveLyricFallback} from './immersive-lyric-fallback.mjs';
import {artworkUrl,hasArtwork} from './track-art.mjs';
import manifest from './liziair-stages/manifest.json' with {type:'json'};

const stages=[{id:'classic',name:'传统播放器'},...manifest.stages];
const legacy={particle:'001',starfield:'002',snow:'008',horizon:'020',coderain:'027',fractal:'048',cube:'031',
 candy:'339',arcade:'366',meltdown:'368',vinyl:'396',crystals:'408',silk:'443',impact:'588',
 orbit:'002',wave:'020',rain:'008',spectrum:'408',none:'classic'};
const pref='minelink-roaming-effect';
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const time=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');

export function mountRecordRoaming(scene,getState,seek,transport){
 const events=new AbortController(),{signal}=events;
 const {icon}=transport;
 const listen=(element,type,handler)=>element.addEventListener(type,handler,{signal});
 scene.classList.add('earloom-roaming');
 document.body.classList.add('earloom-roaming-active');
 const toolbar=document.createElement('div');
 toolbar.className='roaming-toolbar';
 toolbar.innerHTML=`
  <button type="button" data-action="scene-home" class="roaming-glass">← 返回</button>
  <div class="roaming-actions">
    <button type="button" data-action="scene-queue" class="roaming-glass" aria-expanded="false" aria-controls="queue-drawer">队列</button>
    <div class="roaming-song roaming-glass">
      <button type="button" class="roaming-song-art" aria-label="展开播放控制" aria-expanded="false" aria-controls="roaming-player"><img alt="" hidden><span aria-hidden="true">♪</span></button>
      <div id="roaming-player" class="roaming-song-player roaming-glass" role="group" aria-label="漫游播放控制" hidden>
        <button type="button" class="roaming-play" data-roaming-key="play" aria-label="播放">${icon('play')}</button>
        <div class="roaming-song-center">
          <button type="button" class="roaming-skip roaming-previous" data-roaming-key="prev" aria-label="上一首">${icon('down')}</button>
          <div class="roaming-song-names"><b data-song-name></b><span data-song-artist></span></div>
          <button type="button" class="roaming-skip roaming-next" data-roaming-key="next" aria-label="下一首">${icon('down')}</button>
          <div class="roaming-song-position"><time>0:00</time><input type="range" min="0" max="1000" value="0" aria-label="播放进度"><time>0:00</time></div>
        </div>
        <div class="roaming-song-tools">
          <div class="roaming-song-keys">
            <button type="button" data-mode-cycle data-mode-icon-only data-action="cycle-mode" aria-label="切换播放模式"></button>
            <button type="button" data-action="scene-queue" aria-label="播放队列" aria-expanded="false" aria-controls="queue-drawer">${icon('queue')}</button>
          </div>
          <div class="roaming-song-volume"><button type="button" data-roaming-key="volume" aria-label="静音" title="静音">${icon('volume')}</button><input type="range" min="0" max="1" step=".01" aria-label="调节音量"></div>
        </div>
      </div>
    </div>
    <button type="button" class="roaming-glass" data-roaming-panel aria-expanded="false">设置</button>
    <button type="button" class="roaming-glass" data-roaming-pick aria-expanded="false">形态</button>
    <div class="roaming-popover roaming-shapes" data-roaming-shapes hidden>
      <label><span>搜索形态</span><input type="search" placeholder="名称或编号"></label><div class="roaming-shape-grid"></div>
    </div>
    <section class="roaming-popover roaming-options" aria-label="形态设置" hidden>
      <header><strong>形态设置</strong><button type="button" data-roaming-reset>恢复默认</button><button type="button" data-roaming-close aria-label="关闭设置">×</button></header>
      <div class="roaming-option-items"></div>
      <button type="button" data-roaming-timeline aria-expanded="false">歌词时间轴</button>
    </section>
    <p class="roaming-status" role="status" hidden></p>
  </div>`;
 const q=selector=>toolbar.querySelector(selector);
 const shapes=q('[data-roaming-shapes]'),options=q('.roaming-options'),grid=q('.roaming-shape-grid');
 const status=q('.roaming-status'),art=q('.roaming-song-art'),cover=art.querySelector('img'),song=q('.roaming-song');
 const position=q('.roaming-song-position input'),clock=q('.roaming-song-position time'),end=q('.roaming-song-position time:last-child');
 const player=q('#roaming-player'),play=q('[data-roaming-key=play]');
 const volume=q('.roaming-song-volume input'),volumeButton=q('[data-roaming-key=volume]');
 const settingsButton=q('[data-roaming-panel]'),shapesButton=q('[data-roaming-pick]');
 let playerPinned=false;
 function setPlayerOpen(open){
  player.hidden=!open;
  art.setAttribute('aria-expanded',String(open));
  if(!open)playerPinned=false;
 }
 listen(song,'pointerenter',event=>{
  if(event.pointerType==='mouse'&&options.hidden&&shapes.hidden)setPlayerOpen(true);
 });
 listen(song,'pointerleave',()=>{
  if(!playerPinned&&!player.contains(document.activeElement))setPlayerOpen(false);
 });
 listen(song,'focusout',event=>{
  if(!playerPinned&&!song.matches(':hover')&&!song.contains(event.relatedTarget))setPlayerOpen(false);
 });
 listen(document,'pointerdown',event=>{
  if(!song.contains(event.target))setPlayerOpen(false);
 });
 const timeline=document.createElement('section');
 timeline.className='roaming-lyric-panel';timeline.hidden=true;timeline.setAttribute('aria-label','歌词时间轴');
 scene.append(toolbar,timeline);
 const lyricFallback=createImmersiveLyricFallback(scene);
 const idle=installImmersiveIdle(hidden=>{
  scene.classList.toggle('roaming-chrome-idle',hidden);document.body.classList.toggle('roaming-chrome-idle',hidden);
  for(const layer of [toolbar,timeline,document.querySelector('#queue-drawer')])layer.inert=hidden;

 },{signal,canHide:()=>player.hidden&&shapes.hidden&&options.hidden&&(document.querySelector('#queue-drawer')?.hidden??true)});
 function syncPanels(){
  settingsButton.setAttribute('aria-expanded',String(!options.hidden));
  shapesButton.setAttribute('aria-expanded',String(!shapes.hidden));
  idle.reveal();
 }
 function message(type,payload){stage?.contentWindow?.postMessage({__c100:1,type,payload},'*');}
 function visibleShapes(query=''){
  const entries=stages.filter(item=>item.name.includes(query)||item.id.includes(query));
  grid.replaceChildren(...entries.map(item=>{
   const button=document.createElement('button');button.type='button';button.dataset.stageId=item.id;
   button.textContent=item.name;button.setAttribute('aria-pressed',String(item.id===current.id));return button;
  }));
 }
 const stored=localStorage.getItem(pref)||'001';
 let current=stages.find(item=>item.id===(legacy[stored]||stored))||stages[3];
 let stage,ready=false,loadTimer,frame=0,prevFrame=0,sentBudget=0,stageLyrics,stageDuration,stageTrack,stageCover,sendMeta=0;
 let pendingSeek=false,lyricRows,lyricIndex=-1,previousLyrics,previousTrackKey,previousCoverSource='',
  energy=0,bass=0,treble=0,lastSignal=0,lastBeat=0,spec=[],values={};
 let accent=[153,183,231];
 const colorProbe=document.createElement('canvas');colorProbe.width=colorProbe.height=6;
 const preferenceKey=()=> 'minelink-roaming-settings-'+current.id;
 const configTypes=new Set(['range','switch','select','segment','gallery']);
 function applySettings(){for(const [key,value] of Object.entries(values))message('setting',{key,value});}
 function specFrom(items){
  spec=Array.isArray(items)?items.filter(item=>typeof item.key==='string'&&configTypes.has(item.type)).slice(0,60):[];
  if(!spec.some(item=>item.key==='shake'))spec.push({key:'shake',label:'震动',type:'switch',def:true});
  const saved=read(preferenceKey(),{});
  values=Object.fromEntries(spec.map(item=>[item.key,Object.hasOwn(saved,item.key)?saved[item.key]:item.def]));
  if(!options.hidden)renderSettings();
  applySettings();
 }
 function renderSettings(){
  const list=q('.roaming-option-items');
  list.replaceChildren(...spec.map(item=>{
   const row=document.createElement('label'),label=document.createElement('span');
   label.textContent=item.label||item.key;row.append(label);
   let input;
   if(item.type==='switch'){
    input=document.createElement('button');input.type='button';input.className='roaming-switch';input.setAttribute('aria-label',label.textContent);
    const reflect=()=>{input.textContent=values[item.key]?'开启':'关闭';input.setAttribute('aria-pressed',String(Boolean(values[item.key])));};
    reflect();input.onclick=()=>{saveSetting(item.key,!values[item.key]);reflect();};
   }else if(item.type==='range'){
    input=document.createElement('input');input.type='range';input.min=item.min;input.max=item.max;input.step=item.step||'any';input.value=values[item.key];
   }else{
    input=document.createElement('select');
    input.replaceChildren(...(item.options||item.items||[]).map(entry=>new Option(entry.t||entry.label||entry.name||entry.v,entry.v??entry.id??entry.value)));
    input.value=values[item.key];
   }
   input.dataset.settingKey=item.key;row.append(input);
   return row;
  }));
 }
 const sceneBudget=()=>{
  const {visualQuality,activity}=document.documentElement.dataset;
  if(visualQuality==="lowest"||activity==="lowest")return {bounds:[640,400],interval:125,beat:false};
  if(visualQuality==="low")return {bounds:[900,540],interval:62,beat:false};
  if(visualQuality==="high")return {bounds:[1760,1080],interval:document.hasFocus()?17:66,beat:true};
  return {bounds:[1400,840],interval:document.hasFocus()?33:66,beat:true};
 };
 function fit(){
  if(!stage)return;
  const {clientWidth:width,clientHeight:height}=scene;
  if(width<1||height<1)return;
  const {bounds}=sceneBudget();
  const scale=Math.min(1,bounds[0]/width,bounds[1]/height);
  stage.style.width=Math.ceil(width*scale)+'px';stage.style.height=Math.ceil(height*scale)+'px';
  stage.style.scale=String(1/scale);
 }
 function unload(){
  clearTimeout(loadTimer);
  if(stage){message('release');stage.remove();stage=null;}
  ready=false;stageLyrics=stageTrack=stageCover=null;sentBudget=0;
  delete scene.dataset.liziairReady;
 }
 function setStatus(text){status.textContent=text;status.hidden=!text;}
 function selectStage(id){
  const selection=stages.find(item=>item.id===(legacy[id]||id));
  if(!selection)return;
  unload();current=selection;
  localStorage.setItem(pref,current.id);
  scene.classList.toggle('roaming-classic',!current.file);
  shapes.hidden=options.hidden=true;syncPanels();
  specFrom([]);setStatus('');
  if(!current.file)return;
  stage=document.createElement('iframe');
  stage.className='roaming-liziair-frame';stage.title=current.name;stage.tabIndex=-1;
  stage.setAttribute('sandbox','allow-scripts');
  stage.src='/liziair-stages/'+current.file;
  scene.prepend(stage);fit();
  loadTimer=setTimeout(()=>{if(!ready)setStatus('形态加载失败，请尝试重新选择。');},8000);
 }
 listen(window,'message',event=>{
  const data=event.data;
  if(!stage||event.source!==stage.contentWindow||event.origin!=='null'||data?.__c100!==1)return;
  if(data.type==='ready'){
   ready=true;scene.dataset.liziairReady='true';clearTimeout(loadTimer);setStatus('');
   message('panel-spec');applySettings();
  }else if(data.type==='panel-spec')specFrom(data.payload?.items);
 });
 listen(toolbar,'click',event=>{
  const result=event.target.closest('button');if(!result)return;
  if(result===shapesButton){
   setPlayerOpen(false);
   shapes.hidden=!shapes.hidden;options.hidden=true;
   if(!shapes.hidden){q('input[type=search]').value='';visibleShapes();q('input[type=search]').focus();}
  }else if(result===settingsButton){
   setPlayerOpen(false);
   options.hidden=!options.hidden;shapes.hidden=true;
   if(!options.hidden){message('panel-spec');renderSettings();}
  }else if(result.hasAttribute('data-roaming-close')){options.hidden=true;settingsButton.focus();}
  else if(result.hasAttribute('data-roaming-reset')){
   localStorage.removeItem(preferenceKey());specFrom(spec);renderSettings();
  }else if(result.hasAttribute('data-roaming-timeline')){
   timeline.hidden=!timeline.hidden;result.setAttribute('aria-expanded',String(!timeline.hidden));if(timeline.hidden){timeline.replaceChildren();lyricRows=null;}
  }else if(result===art){
   const open=!playerPinned;
   shapes.hidden=options.hidden=true;
   setPlayerOpen(open);
   playerPinned=open;
  }
  else if(result.dataset.roamingKey)transport.action(result.dataset.roamingKey);
  else if(result.dataset.stageId)selectStage(result.dataset.stageId);
  syncPanels();
 });
 listen(q('input[type=search]'),'input',event=>visibleShapes(event.target.value.trim()));
 function saveSetting(key,value){values[key]=value;message('setting',{key,value});localStorage.setItem(preferenceKey(),JSON.stringify(values));}
 listen(options,'input',event=>{const input=event.target,key=input.dataset.settingKey;if(key)saveSetting(key,input.type==='range'?Number(input.value):input.value);});
 listen(position,'pointerdown',()=>{pendingSeek=true;});
 listen(window,'pointerup',()=>{pendingSeek=false;});
 listen(position,'pointercancel',()=>{pendingSeek=false;});
 listen(position,'change',()=>{
  const {duration}=getState();
  if(duration)seek(duration*position.value/1000);
  pendingSeek=false;
 });
 listen(volume,'input',()=>transport.volume(Number(volume.value)));
 listen(timeline,'click',event=>{
  const button=event.target.closest('[data-roaming-seek]');if(button)seek(Number(button.dataset.roamingSeek));
 });
 listen(window,'minelink-roaming-spectrum',event=>{
  const data=event.data;
  if(data?.type!=='spectrum')return;
  ({energy=0,bass=0,treble=0}=data);lastSignal=performance.now();
 });
 listen(cover,'load',()=>{
  try{
   const sample=colorProbe.getContext('2d',{willReadFrequently:true});
   sample.drawImage(cover,0,0,6,6);
   const pixels=sample.getImageData(0,0,6,6).data;
   accent=[0,1,2].map(channel=>Math.round(Array.from({length:36},(_,i)=>pixels[i*4+channel]).reduce((a,b)=>a+b,0)/36));
  }catch{}
 });
 function updateLyrics(state){
  const lines=state.lyrics||[];
  if(previousLyrics!==lines){previousLyrics=lines;lyricIndex=-1;}
  if(lyricIndex>=lines.length||lines[lyricIndex]?.time>state.time)lyricIndex=-1;
  while(lyricIndex+1<lines.length&&lines[lyricIndex+1].time<=state.time)lyricIndex++;
  const held=holdFinishedLyric(lines,lyricIndex,state.time,state.duration);
  if(timeline.hidden)return held;
  if(lyricRows!==lines){
   lyricRows=lines;
   const buttons=lines.flatMap((line,index)=>{
    if(line.instrumental)return [];
    const button=document.createElement('button');button.type='button';button.dataset.roamingSeek=line.time;
    button.dataset.roamingLyric=index;
    for(const char of Array.from(line.text)){const glyph=document.createElement('span');glyph.textContent=char;button.append(glyph);}
    if(line.translation){
     const translation=document.createElement('small');
     translation.textContent=line.translation;
     button.append(translation);
    }
    return button;
   });
   timeline.replaceChildren(...buttons);
  }
  const index=held?.index??lyricIndex;
  const active=timeline.querySelector('[aria-current="true"]'),row=timeline.querySelector('[data-roaming-lyric="'+index+'"]');
  if(active!==row){active?.removeAttribute('aria-current');row?.setAttribute('aria-current','true');if(row&&!timeline.matches(':hover,:focus-within'))row.scrollIntoView({block:'nearest'});}
  if(row){
   const progress=lyricProgress(lines,index,held?.time??state.time,state.duration);
   for(const [n,glyph] of [...row.children].entries())glyph.classList.toggle('is-sung',n<progress.revealed);
  }
  return held;
 }
 function draw(now){
  frame=requestAnimationFrame(draw);
  const {interval,beat}=sceneBudget();
  if(now-prevFrame<interval)return;
  prevFrame=now;
  const state=getState(),track=state.track;
  const source=hasArtwork(track)?artworkUrl(track,true):'';
  if(source!==previousCoverSource){
   previousCoverSource=source;accent=[153,183,231];cover.hidden=!source;
   if(source)cover.src=source;else cover.removeAttribute('src');
  }
  if(previousTrackKey!==track?.id){
   previousTrackKey=track?.id;pendingSeek=false;
   q('[data-song-name]').textContent=track?.title||'未播放';q('[data-song-artist]').textContent=track?.artist||'';
  }
  const at=Math.max(0,state.time||0),duration=state.duration||0;
  const muted=transport.isMuted();
  const playLabel=state.paused?'播放':'暂停',muteLabel=muted?'取消静音':'静音';
  if(play.getAttribute('aria-label')!==playLabel){
   play.innerHTML=icon(state.paused?'play':'pause');
   play.setAttribute('aria-label',playLabel);
  }
  if(volumeButton.getAttribute('aria-label')!==muteLabel){
   volumeButton.innerHTML=icon(muted?'mute':'volume');
   volumeButton.setAttribute('aria-label',muteLabel);
   volumeButton.title=muteLabel;
  }
  clock.textContent=time(at);end.textContent=time(duration);
  if(!pendingSeek)position.value=duration?at/duration*1000:0;
  if(volume!==document.activeElement)volume.value=transport.getVolume();
  if(!player.hidden){
   position.style.setProperty('--roaming-range-value',position.value/10+'%');
   volume.style.setProperty('--roaming-range-value',volume.value*100+'%');
  }
  const held=updateLyrics(state);
  lyricFallback.update(state,lyricIndex);
  if(!ready)return;
  if(sentBudget!==interval){sentBudget=interval;message('frame-budget',{interval});}
  const color=accent.join(',');
  if(stageLyrics!==state.lyrics||stageTrack!==track?.id||stageDuration!==duration||stageCover!==source||sendMeta!==color){
   stageLyrics=state.lyrics;stageTrack=track?.id;stageDuration=duration;stageCover=source;sendMeta=color;
   const lyrics=state.lyrics||[];
   const lines=lyrics.flatMap((line,index)=>{
    if(line.instrumental)return [];
    const timing=lyricTimings(lyrics,index,duration);
    const first=holdFinishedLyric(lyrics,index,line.time,duration)?timing.glyphs.find(glyph=>glyph.text.trim()):null;
    return {t:first?.start??line.time,text:line.text,translation:line.translation,dur:Math.max(.12,timing.end-(first?.start??line.time)),
     chars:timing.glyphs.flatMap(glyph=>Array(glyph.text.length).fill({t:glyph.start}))};
   });
   message('init',{lines,accent,duration,song:track?{id:track.id,name:track.title,artists:track.artist,album:track.album,cover:source}:null});
  }
  message('tick',{time:held?.time??at,playing:!state.paused});
  if(window.minelinkBridge?.diagnostics&&stage)stage.dataset.playbackClock=String(at);
  if(beat&&!state.paused&&now-lastSignal<500){
   message('live',{energy,bass,treble});
   if(bass>.5&&now-lastBeat>270){lastBeat=now;message('beat',{level:values.shake===false?0:bass});}
  }
 }
 const resize=new ResizeObserver(fit);
 resize.observe(scene);
 for(const name of ["minelink-activity","minelink-preferences"])window.addEventListener(name,fit,{signal:events.signal});
 selectStage(current.id);frame=requestAnimationFrame(draw);
 function dismissPanel(){
  if(!shapes.hidden){shapes.hidden=true;shapesButton.focus();}
  else if(!options.hidden){options.hidden=true;settingsButton.focus();}
  else if(!player.hidden){setPlayerOpen(false);art.focus();}
  else return false;
  syncPanels();
  return true;
 }
 return {dismissPanel,destroy(){
  lyricFallback.destroy();
  events.abort();cancelAnimationFrame(frame);resize.disconnect();unload();toolbar.remove();timeline.remove();
  scene.classList.remove('earloom-roaming','roaming-classic','roaming-chrome-idle');
  document.body.classList.remove('earloom-roaming-active','roaming-chrome-idle');
  document.querySelector('#queue-drawer').inert=false;
  cover.removeAttribute('src');colorProbe.width=colorProbe.height=1;
 }};
}
