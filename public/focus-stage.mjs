import {LYRIC_STYLES} from './focus-catalog.mjs';
import {BACKGROUND_STYLES} from './focus-background-catalog.mjs';
import {createFocusChromeHost,loadFocusChrome} from './focus-chrome-host.mjs';
import {installImmersiveIdle} from './immersive-idle.mjs';
import {installFocusAppearance} from './focus-appearance.mjs';
import {sampleMotion} from './motion-profile.mjs';
import {lyricProgress,holdFinishedLyric,playbackEnded} from './lyric-progress.mjs';
import {createFocusField} from './folia-loader.mjs';
import {readFocusOptions,cleanFocusOptions} from './focus-options.mjs';
import {hasArtwork,artworkUrl,artworkKey} from './track-art.mjs';
import {createImmersiveLyricFallback} from './immersive-lyric-fallback.mjs';

export function focusMoment(lyrics,time,duration){
 let index=-1;for(let i=0;i<lyrics.length&&lyrics[i].time<=time;i++)index=i;
 const line=lyrics[index],next=lyrics[index+1],gap=next?next.time-(line?.time??0):0;
 const progress=lyricProgress(lyrics,index,time,duration);
 const waiting=Boolean(next&&((!line&&next.time-time>2)||(line&&gap>8&&time>progress.end+1.2&&next.time-time>1))); 
 return {index,waiting,line:line?.text||'',next:next?.text||'',progress};
}

export function focusGlyphs(moment){
 const count=Array.from(moment.line).length;return{count,revealed:moment.waiting?0:moment.progress.revealed||0,current:moment.waiting?-1:moment.progress.current??-1};
}

export {holdFinishedLyric as focusInterludeHold} from './lyric-progress.mjs';

const shapes={settings:'<path d="M3 6h6m6 0h6M3 18h12m4 0h2"/><circle cx="12" cy="6" r="3"/><circle cx="17" cy="18" r="2"/>',back:'<path d="m10 5-7 7 7 7M3 12h18"/>'};
const svg=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shapes[name]+'</svg>';

// The GPU field is created on entry and destroyed on return to normal playback.
export function installFocusStage({getState,onOffset=()=>{},onExit=()=>{},getQueue=()=>[],playFromQueue=()=>{}}){
 const stage=document.createElement('section');stage.className='focus-stage';stage.hidden=true;stage.setAttribute('aria-label','专注聆听');

 const words=document.createElement('div');words.className='focus-words';
 const upcoming=document.createElement('div');upcoming.className='focus-upcoming';
 const next=document.createElement('p'),after=document.createElement('p');upcoming.append(next,after);
 const controls=document.createElement('div');controls.className='focus-controls';
 let chromeRoot;
 const panelHost=document.createElement('aside');panelHost.className='ml-focus-panel-host';panelHost.setAttribute('aria-label','专注设置');
 const back=document.createElement('button');back.className='focus-back';back.setAttribute('aria-label','返回大厅');back.innerHTML=svg('back')+'<span>返回大厅</span>';
 const audioSettings=document.createElement('div');audioSettings.className='ml-focus-audio-settings';
 audioSettings.innerHTML='<div class="ml-focus-sync-heading"><b>歌词同步</b><output>0.0s</output></div><div class="ml-focus-sync">'+
  '<button data-sync="-.2">延后 0.2 秒</button><button data-sync=".2">提前 0.2 秒</button><button data-sync="0">复位</button></div>'+
  '<button data-focus-analyse>校准当前歌曲</button><p role="status" class="focus-analysis-status"></p>';

 const appearance=document.createElement('div');appearance.className='focus-appearance';

 const themeEditor=document.createElement('details');themeEditor.className='ml-focus-theme-editor';themeEditor.hidden=true;
 themeEditor.innerHTML='<summary>快速编辑主题</summary><div class="focus-extra-body">'+

  '<div class="focus-palette-fields">'+['辅助色','背景色','强调色'].map((label,i)=>'<label>'+label+'<input type="color" data-focus-color="'+i+'"></label>').join('')+'</div>'+
  '<button type="button" data-focus-color-reset>恢复封面配色</button>'+
  '<details data-focus-ai><summary>AI 生成主题</summary><label>本地模型<select data-focus-ai-model aria-label="本地模型"></select></label>'+
  '<label>主题氛围<input type="text" maxlength="200" data-focus-ai-mood placeholder="例如 暮蓝、安静、暖光"></label>'+
  '<button type="button" data-focus-ai-refresh>检测本地模型</button><button type="button" data-focus-ai-generate disabled>生成配色</button>'+
  '<p class="focus-appearance-status" role="status" data-focus-ai-status></p></details></div>';

 const queue=document.createElement('div');queue.className='focus-timeline focus-queue';queue.hidden=true;queue.setAttribute('aria-label','播放列表');
 stage.append(words,upcoming,controls,back,panelHost);document.body.append(stage);
 const lyricFallback=createImmersiveLyricFallback(stage);
 let panel=null,panelOpen=false,panelTab='controls',panelRoot;
 let queueKey='',themeRequest=null;
 function renderQueue(){
  const track=getState().track;
  const tracks=getQueue();
  const key=JSON.stringify([track?.id,tracks.map(item=>[item.id,item.title,item.artist])]);
  if(queueKey===key)return;
  queueKey=key;
  const title=document.createElement('h3');title.textContent='播放列表';
  queue.replaceChildren(title);
  for(const item of tracks){
   const row=document.createElement('button');
   row.dataset.focusQueueTrack=item.id;
   row.textContent=item.artist?item.title+' · '+item.artist:item.title;
   row.classList.toggle('current',item.id===track?.id);
   if(item.id===track?.id)row.setAttribute('aria-current','true');
   queue.append(row);
  }
  if(!tracks.length){const empty=document.createElement('p');empty.textContent='播放列表为空';queue.append(empty);}
 }
 document.addEventListener('minelink-focus-queue-change',()=>{if(!queue.hidden)renderQueue();});
 queue.addEventListener('click',event=>{const id=event.target.closest('[data-focus-queue-track]')?.dataset.focusQueueTrack;if(id)playFromQueue(id);});
 let foliaSignal={},active=false,energy=0,bass=0,smoothEnergy=0,smoothBass=0,lastSpectrum=0,mid=0,treble=0,onset=0,trackKey='',lastTick=0,frame=0,artGeneration=0;
 let options=readFocusOptions(localStorage),motion=options.motion,light=options.glow,palette=[[76,87,76],[43,49,57],[85,73,66],[121,123,103]],animationTime=0,renderer=null,px=0,py=0,tx=0,ty=0,smoothHit=0;
 let desktopThrough=false,chrome=null,chromeGeneration=0,idleEvents=null,idleControl=null,idleFrame=null,frameEvents=null,timelineOpen=false;
 const original=id=>document.getElementById(id);
 function seek(time){
  const duration=getState().duration;
  if(!Number.isFinite(time)||!(duration>0))return;
  const input=original('seek');
  input.value=Math.round(Math.max(0,Math.min(1,time/duration))*1000);
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
 }
 function setIdle(idle){
  stage.classList.toggle('focus-chrome-idle',idle);
  document.body.classList.toggle('focus-cursor-idle',idle&&active&&!desktopThrough);
  for(const layer of [back,panelHost]){
   if(layer)layer.inert=idle;
  }
  idleFrame?.contentDocument?.documentElement.classList.toggle('folia-cursor-idle',idle&&!desktopThrough);
  updateChrome(getState());updatePanel();
 }
 function bindFrame(frame){
  frameEvents?.abort();idleFrame=frame;
  const target=frame?.contentWindow;
  if(!target||!idleControl)return;
  frameEvents=new AbortController();
  idleControl.watch(target,frameEvents.signal);
  frame.contentDocument?.documentElement.classList.toggle('folia-cursor-idle',idleControl.hidden&&!desktopThrough);
 }
 const actions={
  play:()=>original('play').click(),
  previous:()=>original('prev').click(),next:()=>original('next').click(),
  favorite:()=>original('now-favorite').click(),cycle:()=>original('playback-mode').click(),
  queue:()=>showPanel(panelOpen&&panelTab==='queue'?null:'queue'),
  volume:()=>showPanel('controls'),
  seek,offset:barOffset=>{options.barOffset=barOffset;applyOptions(true);},
  timeline:open=>{timelineOpen=open;stage.classList.toggle('focus-timeline-open',open);if(active&&open)showPanel(null);idleControl?.reveal();},
 };
 const readStyle=(kind,id)=>(kind==='lyrics'?LYRIC_STYLES:BACKGROUND_STYLES).find(item=>item.id===id)?.label||id;
 function setVolume(value){
  const input=original('volume');
  input.value=String(value/100);
  input.dispatchEvent(new Event('input',{bubbles:true}));
  updatePanel();
 }
 const panelActions={
  toggle:()=>showPanel(panelOpen?null:'controls'),
  tab:id=>showPanel(id),favorite:actions.favorite,volume:setVolume,
  mute:()=>{original('volume-button').click();updatePanel();},
  cycle:()=>{actions.cycle();updatePanel();},
  motion:value=>{options.motion=value;applyOptions(true);},
  glow:value=>{options.glow=value;applyOptions(true);},
  transparent:value=>{options.transparentBackground=value;applyOptions(true);},
  changeStyle:(kind,direction)=>{
   const choices=kind==='lyrics'?LYRIC_STYLES:BACKGROUND_STYLES;
   const index=choices.findIndex(item=>item.id===options[kind]);
   options[kind]=choices[(index+direction+choices.length)%choices.length].id;
   applyOptions(true);
  },
  openStyles:kind=>{appearanceUI.selectTab(kind);showPanel('lyrics');},
  source:value=>{options.themeSource=value;applyOptions(true);},
  daylight:value=>{options.daylight=value;applyOptions(true);},
  generate:()=>{themeEditor.hidden=false;themeEditor.open=true;themeEditor.querySelector('[data-focus-ai]').open=true;},
  editTheme:()=>{themeEditor.hidden=false;themeEditor.open=true;},
  audio:()=>{onExit();document.dispatchEvent(new CustomEvent('minelink-open-preferences',{detail:'open-audio-preferences'}));},
 };
 function updatePanel(state=getState()){
  if(!panel||!active)return;
  const track=state.track,colors=selectedPalette();
  const mode=original('playback-mode').dataset.mode;
  panel.update({
   open:panelOpen,hidden:desktopThrough||Boolean(idleControl?.hidden),tab:panelTab,
   title:track?.title||'未播放',artist:track?.artist||'',cover:panelOpen&&hasArtwork(track)?artworkUrl(track,true):'',
   liked:original('now-favorite').classList.contains('selected'),
   volume:Math.round(Number(original('volume').value)*100),
   muted:original('volume-button').getAttribute('aria-label')==='取消静音'||Number(original('volume').value)===0,
   mode:mode==='single'?'单曲循环':mode==='random'?'随机播放':'顺序播放',
   motion:options.motion,glow:options.glow,transparent:options.transparentBackground,
   lyrics:readStyle('lyrics',options.lyrics),background:readStyle('background',options.background),
   quality:String(track?.format||track?.ext||'随当前音源').toUpperCase(),
   daylight:options.daylight,source:options.themeSource,color:asHex(colors[2]),secondary:asHex(colors[0]),
  });
 }
 function updateChrome(state){
  if(!chrome||!active)return;
  chrome.update({
   id:state.track?.id||'',title:state.track?.title||'',paused:state.paused,duration:state.duration||0,
   time:state.time||0,lyricOffset:state.lyricOffset||0,lyrics:state.lyrics,
   mode:original('playback-mode').dataset.mode,favorite:original('now-favorite').classList.contains('selected'),
   hidden:desktopThrough,
   primary:options.primary,secondary:options.secondary,
  });
 }
 function startChrome(){
  idleEvents=new AbortController();
  idleControl=installImmersiveIdle(setIdle,{signal:idleEvents.signal,
   canHide:()=>options.autoHide&&!desktopThrough&&!chrome?.positioning&&!timelineOpen&&!panelOpen&&!document.querySelector('dialog[open]')});
  const ticket=++chromeGeneration;
  loadFocusChrome().then(({mountFocusChrome,mountFocusPanel})=>{
   if(!active||ticket!==chromeGeneration)return;
   chromeRoot??=createFocusChromeHost(controls);
   chrome=mountFocusChrome(chromeRoot,actions);
   panelRoot??=createFocusChromeHost(panelHost);
   panel=mountFocusPanel(panelRoot,panelActions,{appearance,theme:themeEditor,queue,audio:audioSettings});
   updatePanel();
   syncChromeOffset();
   updateChrome(getState());
  }).catch(error=>{if(ticket===chromeGeneration)console.error('Folia focus chrome',error);});
 }
 function stopChrome(){
  chromeGeneration++;
  idleEvents?.abort();idleEvents=null;idleControl=null;bindFrame(null);
  chrome?.destroy();chrome=null;panel?.destroy();panel=null;timelineOpen=false;stage.classList.remove('focus-timeline-open');
 }
 function syncChromeOffset(){
  chrome?.updateOffset(options.barOffset);
  
 }
 window.addEventListener('resize',syncChromeOffset);

 let visualOptions;
 const paletteControls=Array.from(themeEditor.querySelectorAll('[data-focus-color]'));

 const model=themeEditor.querySelector('[data-focus-ai-model]');
 const generate=themeEditor.querySelector('[data-focus-ai-generate]');
 const aiStatus=themeEditor.querySelector('[data-focus-ai-status]');
 const asHex=channels=>'#'+channels.map(value=>Math.round(value).toString(16).padStart(2,'0')).join('');
 function selectedPalette(){
  const custom=options.themeSource==='ai'?options.aiPalette:options.themeSource==='custom'?options.customPalette:null;
  if(custom){
   const colors=custom.map(color=>color.slice(1).match(/../g).map(component=>parseInt(component,16)));
   return [...colors,colors[2]];
  }
  return options.daylight?[palette[0],palette[1].map(value=>Math.round(value*.22+200)),...palette.slice(2)]:palette;
 }
 function updatePalette(){
  const colors=selectedPalette();
  renderer?.setPalette(colors);
  paletteControls.forEach((input,index)=>{if(input!==document.activeElement)input.value=asHex(colors[index]);});
 }
 const saveColors=()=>{options.themeSource='custom';options.customPalette=paletteControls.map(input=>input.value);applyOptions(true);};
 paletteControls.forEach(input=>{input.onchange=saveColors;});
 themeEditor.querySelector('[data-focus-color-reset]').onclick=()=>{
  options.customPalette=null;options.themeSource='default';applyOptions(true);
 };
 async function queryTheme(method,input){
  themeRequest?.abort();
  const request=new AbortController();
  themeRequest=request;
  generate.disabled=true;
  const track=getState().track;
  aiStatus.textContent=method==='GET'?'正在检测本机 Ollama…':'正在生成配色…';
  try{
   const response=await fetch('/api/focus/theme-ai',{signal:request.signal,method,...(input?{headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{})});
   const data=await response.json();
   if(request.signal.aborted||!active)return;
   if(!response.ok)throw Error(data.error);
   if(method==='GET'){
    model.replaceChildren(...data.models.map(name=>new Option(name,name)));
    aiStatus.textContent=data.models.length?'请选择本地模型生成主题':'Ollama 中没有可用的本地模型';
   }else if(track?.id===getState().track?.id){
    options.aiPalette=data.palette;options.themeSource='ai';applyOptions(true);aiStatus.textContent='已应用 AI 配色';
   }
  }catch(error){
   if(!request.signal.aborted){aiStatus.textContent=error.message;if(method==='GET')model.replaceChildren();}
  }finally{if(themeRequest===request){themeRequest=null;generate.disabled=!model.value;}}
 }
 themeEditor.querySelector('[data-focus-ai-refresh]').onclick=()=>void queryTheme('GET');
 themeEditor.querySelector('[data-focus-ai]').addEventListener('toggle',event=>{
  if(event.target.open&&!model.options.length)void queryTheme('GET');
 });
 generate.onclick=()=>{
  const track=getState().track;
  void queryTheme('POST',{model:model.value,title:track?.title,artist:track?.artist,mood:themeEditor.querySelector('[data-focus-ai-mood]').value});
 };
 const appearanceUI=installFocusAppearance(appearance,{getOptions:()=>options,onChange:value=>{options=value;applyOptions(true);},onPosition:()=>{showPanel(null);idleControl?.reveal();chrome?.position();}});
 function applyOptions(save=false){const quiet=document.documentElement.dataset.visualQuality==='lowest';options=cleanFocusOptions(options);motion=options.motion;light=options.glow;const transparent=active&&options.transparentBackground;document.documentElement.dataset.focusTransparent=String(transparent);visualOptions={...options,motion:motion&&!quiet,light:light&&!quiet,desktopThrough:desktopThrough||transparent,showTitleCard:window.minelinkPreferences?.general?.focusTitleCard!==false};updatePalette();syncChromeOffset();stage.dataset.lyricStyle=visualOptions.lyrics;stage.classList.toggle('focus-no-light',!light);appearanceUI.sync();updatePanel();if(save){localStorage.setItem('minelink-focus-options-v2',JSON.stringify(options));localStorage.setItem('minelink-focus-motion-v2',motion?'on':'off');}idleControl?.reveal();}
 applyOptions();
 window.minelinkBridge?.addEventListener('message',event=>{if(event.data?.type==='focus-through'){document.documentElement.dataset.focusThrough=String(event.data.enabled);setDesktopThrough(Boolean(event.data.enabled));}});
 window.addEventListener('message',event=>{if(!active||event.origin!==location.origin||event.source!==stage.querySelector('.folia-focus-frame')?.contentWindow)return;const data=event.data||{};if(data.type==='minelink-focus-seek'&&Number.isFinite(data.time)){seek(data.time-(getState().lyricOffset||0));}else if(data.type==='minelink-focus-key'){document.dispatchEvent(new KeyboardEvent('keydown',{...data.key,bubbles:true,cancelable:true}));}else if(data.type==='minelink-focus-tuning'&&data.mode==='monet'){options.tuning.monet={...options.tuning.monet,...data.patch};applyOptions(true);}});
 let artworkSample=null;
 function cancelArtworkSample(){
  if(!artworkSample)return;
  artworkSample.onload=artworkSample.onerror=null;
  artworkSample.removeAttribute('src');
  artworkSample=null;
 }

 const releaseHiddenImages=()=>document.dispatchEvent(new Event('minelink-image-visibility'));
 const restoreImages=releaseHiddenImages;
 function stopStageRenderer(){
  if(frame)cancelAnimationFrame(frame);
  frame=0;
  renderer?.destroy();
  renderer=null;
 }
 function startStageRenderer(){
  renderer=createFocusField(stage,{onFrame:bindFrame});
  renderer.setPalette(selectedPalette());
  lastTick=0;
  update();
  if(active)frame=requestAnimationFrame(draw);
 }
 function setDesktopThrough(enabled){
  if(desktopThrough===enabled||!active)return;
  desktopThrough=enabled;
  idleControl?.reveal();
  lastTick=0;
  showPanel(null);
  applyOptions();
 }
 function switchMode(value){
  if(value===active)return;active=value;localStorage.setItem('minelink-focus-open',value?'on':'off');stage.hidden=!value;document.body.classList.toggle('focus-listening',value);
  document.dispatchEvent(new CustomEvent('minelink-focus-mode',{detail:{active:value}}));
  window.minelinkBridge?.postMessage(value?'focus-on':'focus-off');
  if(value){
   trackKey='';releaseHiddenImages();applyOptions();startChrome();
   startStageRenderer();
  }else{
   stopStageRenderer();stopChrome();
   themeRequest?.abort();themeRequest=null;generate.disabled=!model.value;themeEditor.open=false;
   desktopThrough=false;applyOptions();
   document.documentElement.dataset.focusThrough='false';
   artGeneration++;cancelArtworkSample();words.replaceChildren();lyricFallback.hide();
   restoreImages();showPanel(null);
  }
 }
 document.addEventListener('minelink-focus-exit',()=>switchMode(false));
 document.addEventListener('minelink-focus-restore',()=>{if(getState().track)switchMode(true);});
 back.onclick=onExit;
 document.addEventListener('minelink-close-focus-panel',event=>{
  if(!active)return;
  if(chrome?.positioning){event.preventDefault();chrome.cancelPosition();idleControl?.reveal();}
  else if(timelineOpen){event.preventDefault();controls.shadowRoot?.querySelector('[data-folia-dismiss]')?.click();}
  else if(panelOpen){event.preventDefault();showPanel(null);}

 });
 document.addEventListener('change',event=>{if(event.target.id==='focus-preference'){options.motion=event.target.value!=='off';localStorage.setItem('minelink-focus-motion-v2',options.motion?'on':'off');applyOptions(true);}});
 document.addEventListener('keydown',event=>{if(active&&event.key==='Escape'){event.preventDefault();onExit();}});
 function showPanel(kind){
  if(desktopThrough)kind=null;
  if(kind&&timelineOpen)controls.shadowRoot?.querySelector('[data-folia-dismiss]')?.click();
  panelOpen=Boolean(kind);
  panelTab=kind||'controls';
  appearanceUI.setVisible(kind==='lyrics');
  if(kind==='lyrics')appearanceUI.refreshAssets();
  queue.hidden=kind!=='queue';
  if(queue.hidden){queue.replaceChildren();queueKey='';}else renderQueue();
  if(!panelOpen){themeEditor.hidden=true;themeEditor.open=false;themeEditor.querySelector('[data-focus-ai]').open=false;}
  updatePanel();
  idleControl?.reveal();
 }
 audioSettings.querySelector('[data-focus-analyse]').onclick=()=>document.dispatchEvent(new Event('minelink-analyse-current'));
 audioSettings.addEventListener('click',event=>{
  const value=event.target.closest('[data-sync]')?.dataset.sync;
  if(value!==undefined)onOffset(value==='0'?0:Math.round(((getState().lyricOffset||0)+Number(value))*10)/10);
 });
 window.minelinkBridge?.addEventListener('message',event=>{if(event.data?.type==='spectrum'){foliaSignal={power:event.data.foliaPower,bass:event.data.foliaBass,lowMid:event.data.foliaLowMid,mid:event.data.foliaMid,vocal:event.data.foliaVocal,treble:event.data.foliaTreble};energy=Math.max(0,Math.min(1,event.data.energy||0));bass=Math.max(0,Math.min(1,event.data.bass||0));mid=Math.max(0,Math.min(1,event.data.mid||0));treble=Math.max(0,Math.min(1,event.data.treble||0));onset=Math.max(0,Math.min(1,event.data.onset||0));lastSpectrum=performance.now();}});
 function sampleArtwork(track){
  cancelArtworkSample();
  const generation=++artGeneration;
  if(!hasArtwork(track)){palette=[[55,83,69],[25,43,38],[97,104,76],[67,78,88]];updatePalette();return;}
  const image=artworkSample=new Image();image.onload=()=>{if(generation!==artGeneration||!active)return;try{const sample=document.createElement('canvas');sample.width=sample.height=8;const ctx=sample.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,8,8);const pixels=ctx.getImageData(0,0,8,8).data;palette=[9,14,49,54].map(n=>[0,1,2].map(c=>Math.min(215,Math.max(15,pixels[n*4+c]*.82+10))));updatePalette();sample.width=sample.height=1;}catch{}finally{cancelArtworkSample();}};image.onerror=cancelArtworkSample;image.src=artworkUrl(track,true);
 }
 function update(){
  if(!active)return;const state=getState();
  if(document.querySelector('#lyrics-dialog')?.open){switchMode(false);return;}
  // Native track changes briefly have no adopted metadata; retain the selected mode.
  if(!state.track){words.hidden=true;return;}
  const artKey=artworkKey(state.track)||state.track.id;
  if(trackKey!==artKey){trackKey=artKey;sampleArtwork(state.track);releaseHiddenImages();}
  // Folia owns the focus lyrics; legacy nodes remain empty and hidden.
  words.hidden=upcoming.hidden=true;
  if(desktopThrough)return;
  if(panelOpen&&panelTab==='audio'){
   audioSettings.querySelector('.focus-analysis-status').textContent=(/^尚未校准/.test(state.analysisStatus||'')?'':state.analysisStatus||'');
   const offset=state.lyricOffset||0;
   audioSettings.querySelector('output').textContent=(offset>0?'+':'')+offset.toFixed(1)+'s';
  }
  updateChrome(state);
  if(panelOpen)updatePanel(state);
  stage.classList.toggle('focus-reduced',!motion);stage.classList.toggle('focus-paused',state.paused);
 }
 stage.addEventListener('pointermove',event=>{tx=(event.clientX/innerWidth-.5)*2;ty=(event.clientY/innerHeight-.5)*2;});stage.addEventListener('pointerleave',()=>{tx=ty=0;});
 function draw(now){
  frame=0;if(!active)return;
  const {activity,visualQuality}=document.documentElement.dataset;
  // A visible click-through stage is still being presented while another app has focus.
  const interval=activity==='lowest'&&!desktopThrough?200:visualQuality==='lowest'?110:visualQuality==='low'?54:desktopThrough?33:activity==='normal'?33:activity==='covered'?50:visualQuality==='high'?15:24;
  if(lastTick&&now-lastTick<interval){frame=requestAnimationFrame(draw);return;}
  const dt=lastTick?Math.min(100,now-lastTick):16;lastTick=now;const state=getState(),fresh=now-lastSpectrum<350;
  // Folia ends a queue with an outro: the last line is finished, the transport is silent, but the
  // stage is not frozen mid-frame. Treat a natural end as "still on stage" until another track starts.
  const ended=playbackEnded(state);
  const transportPaused=state.paused&&!ended;
  const profile=state.motionProfile?sampleMotion(state.motionProfile,state.time):null;if(profile){energy=profile.energy;bass=profile.bass;onset=profile.onset;}
  const blend=1-Math.exp(-dt/150),playing=(Boolean(profile)||fresh)&&!transportPaused;
  smoothBass+=((playing?bass:0)-smoothBass)*blend;smoothEnergy+=((playing?energy:0)-smoothEnergy)*blend;smoothHit=profile?(playing?onset:0):Math.max(playing?onset:0,smoothHit*Math.exp(-dt/220));
  px+=(tx-px)*(1-Math.exp(-dt/160));py+=(ty-py)*(1-Math.exp(-dt/160));
  const economy=['low','lowest'].includes(visualQuality);
  const animate=motion&&!economy&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!transportPaused&&animate)animationTime+=dt*.001*.4;
  // Only the big centred title card is removable; the opening credit lines keep their prelude timing.
  const lyrics=visualOptions.showTitleCard===false?state.lyrics.filter(line=>!line.titleCard):state.lyrics;
  const lyricTime=state.time+(state.lyricOffset||0);
  const lyricIndex=lyrics.findLastIndex(line=>line.time<=lyricTime);
  const lyricHold=holdFinishedLyric(lyrics,lyricIndex,lyricTime,state.duration);
  const drawState=ended||lyrics!==state.lyrics?{...state,lyrics,paused:ended?false:state.paused}:state;
  renderer?.draw({state:drawState,lyricHold,options:visualOptions,folia:transportPaused||economy?{}:foliaSignal,time:animationTime,bass:animate&&!ended?smoothBass:0,energy:animate&&!ended?smoothEnergy:0,mid:playing&&animate?mid:0,treble:playing&&animate?treble:0,hit:animate?smoothHit:0,x:animate?px:0,y:animate?py:0});
  if(lyricHold)lyricFallback.hide();
  else lyricFallback.update(drawState,lyricIndex,visualOptions.showTitleCard!==false);
  if(!desktopThrough){
   stage.style.setProperty('--audio-energy',smoothEnergy.toFixed(3));stage.style.setProperty('--audio-bass',smoothBass.toFixed(3));stage.style.setProperty('--audio-hit',smoothHit.toFixed(3));stage.style.setProperty('--scene-x',(px*1.8).toFixed(3)+'deg');stage.style.setProperty('--scene-y',(-py*1.3).toFixed(3)+'deg');
  }
  stage.classList.toggle('focus-ending',ended);
  update();if(active)frame=requestAnimationFrame(draw);
 }
 window.addEventListener('minelink-preferences',()=>{if(active)applyOptions();});
 window.addEventListener('pagehide',()=>{stopStageRenderer();stopChrome();cancelArtworkSample();});
}





