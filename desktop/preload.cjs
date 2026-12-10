const {contextBridge,ipcRenderer,webFrame,webUtils}=require('electron');
if(process.argv.includes('--minelink-diagnostics')){
 let previous='',until=0;
 setInterval(()=>{
  const active=document.querySelector('.lyric-line.active');if(!active)return;
  const key=active.dataset.lyric;
  if(key!==previous){previous=key;until=performance.now()+450;}
  if(performance.now()>until)return;
  ipcRenderer.send('minelink-ui-diagnostic',{lyricFrame:performance.now(),active:key,lines:[...document.querySelectorAll('.lyric-line')].map(n=>({index:Number(n.dataset.lyric),y:n.getBoundingClientRect().y,height:n.getBoundingClientRect().height,transform:getComputedStyle(n).transform,visibility:getComputedStyle(n).visibility}))});
 },40);
}
let focusGeneration=0, focusRunning=false, roamingRunning=false, stageRunning=false;
let autoReleaseTimer;
function isIdle(generation){return !focusRunning&&!roamingRunning&&!stageRunning&&generation===focusGeneration;}
async function releaseIdleFocusResources(){
 const generation=focusGeneration;
 if(!isIdle(generation))return false;
 clearTimeout(autoReleaseTimer);
 webFrame.clearCache();
 return ipcRenderer.invoke('minelink-release-focus','idle');
}
async function releaseFocusResources(){
 const generation=focusGeneration;
 await new Promise(resolve=>setTimeout(resolve,50));
 if(generation!==focusGeneration)return false;
 webFrame.clearCache();
 return ipcRenderer.invoke('minelink-release-focus','style');
}
function postMessage(message){
 const mode=typeof message==='string'&&message.match(/^(focus|roaming|stage)-(on|off)$/);
 if(mode){
  const active=mode[2]==='on';
  if(mode[1]==='focus')focusRunning=active;else if(mode[1]==='roaming')roamingRunning=active;else stageRunning=active;
  focusGeneration++;
  clearTimeout(autoReleaseTimer);
 }
 ipcRenderer.send('minelink-window',message);
 if(mode&&isIdle(focusGeneration)){
  const generation=focusGeneration;
  // Let the hall paint and the old canvas and compositor surfaces detach first.
  autoReleaseTimer=setTimeout(()=>{
   if(isIdle(generation))releaseIdleFocusResources().catch(()=>{});
  },1200);
 }
}
contextBridge.exposeInMainWorld('minelinkBridge',{
 diagnostics:process.argv.includes('--minelink-diagnostics'),
 preference:input=>ipcRenderer.invoke('minelink-preference',input),
 copySong:text=>ipcRenderer.invoke('minelink-copy-song',text),
 openExternal:url=>ipcRenderer.invoke('minelink-open-external',url),
 openLogFolder:()=>ipcRenderer.invoke('minelink-open-log-folder'),
 localAudioPath:file=>webUtils.getPathForFile(file),
 postMessage,
 releaseFocusResources,
 releaseIdleFocusResources,
 releaseEffects:()=>{if(isIdle(focusGeneration)){clearTimeout(autoReleaseTimer);webFrame.clearCache();}return ipcRenderer.invoke('minelink-release-focus','effects');},
 releaseThemeBackground:async()=>{await new Promise(resolve=>setTimeout(resolve,50));if(document.hasFocus())return;webFrame.clearCache();await ipcRenderer.invoke('minelink-release-focus','theme-background').catch(()=>{});},
 addEventListener:(name,callback)=>{if(name==='message')ipcRenderer.on('minelink-message',(_,data)=>callback({data}));}
});
ipcRenderer.on('minelink-visible',()=>window.dispatchEvent(new Event('minelink-window-visible')));

document.addEventListener('DOMContentLoaded',()=>document.documentElement.classList.add('electron-shell'));
ipcRenderer.on('minelink-window-state',(_,state)=>{document.documentElement.classList.toggle('window-maximized',state.maximized);document.documentElement.classList.toggle('window-fullscreen',state.fullscreen);document.documentElement.dataset.nativePreview=String(state.preview===true);window.dispatchEvent(new Event('minelink-window-state'));});

ipcRenderer.on('minelink-message',(_,data)=>{if(data?.type==='activity'){document.documentElement.dataset.activity=data.mode;document.documentElement.dataset.windowFocused=String(data.focused!==false);window.dispatchEvent(new Event('minelink-activity'));}else if(data?.type==='focus-through'){document.documentElement.dataset.focusThrough=String(data.enabled);}});

if(process.argv.includes('--minelink-diagnostics'))setInterval(()=>ipcRenderer.send('minelink-ui-diagnostic',{foliaRoot:Boolean(document.querySelector('.folia-focus-root')),foliaWords:document.querySelectorAll('.folia-classic-line > div').length,foliaPower:document.querySelector('.folia-focus-root')?.dataset.audioPower,foliaText:document.querySelector('.folia-classic-line')?.textContent,focusEnergy:document.querySelector('.focus-stage')?.style.getPropertyValue('--audio-energy'),route:location.pathname+location.search,heap:performance.memory?.usedJSHeapSize,dom:document.querySelectorAll('*').length,body:document.body?.className,mainView:document.body?.dataset.mainView,homeStyle:document.querySelector('main')?.dataset.homeStyle,theme:document.documentElement.dataset.theme,listeningModes:document.querySelectorAll('[data-listen-mode]').length,activeLyricFill:document.querySelector('.lyric-line.active .lyric-glyph')?getComputedStyle(document.querySelector('.lyric-line.active .lyric-glyph')).webkitTextFillColor:null,activeLyricColor:document.querySelector('.lyric-line.active .lyric-glyph')?getComputedStyle(document.querySelector('.lyric-line.active .lyric-glyph')).color:null,lyricsOpen:Boolean(document.querySelector('#lyrics-dialog')?.open),fileLocation:document.querySelector('[data-file-location]')?.textContent,preferencesTabs:document.querySelectorAll('[data-pref-tab]').length,visiblePreference:document.querySelector('[data-pref-tab][aria-selected=true]')?.dataset.prefTab,currentGlyph:document.querySelector('.scene-live-line .is-current')?.textContent,sungGlyphs:document.querySelectorAll('.scene-live-line .is-sung').length,sceneLyricText:document.querySelector('.scene-live-line')?.textContent,nowCover:document.querySelector('#now-art img')?.getAttribute('src'),nowCoverLoaded:!!document.querySelector('#now-art img')?.naturalWidth,sceneCoverLoaded:!!document.querySelector('.scene-continuous-cover')?.naturalWidth,backCoverLoaded:!!document.querySelector('.back-disc img')?.naturalWidth,showBack:document.querySelector('#scene-art')?.classList.contains('show-back'),particleSize:document.querySelector('.cover-particle-field')?.width,settingsFields:document.querySelectorAll('[data-pref]').length,background:getComputedStyle(document.body).backgroundColor,sidebarColor:document.querySelector('.sidebar')?getComputedStyle(document.querySelector('.sidebar')).backgroundColor:null,onlineSource:document.querySelector('#online-source')?.value,playerColor:document.querySelector('.player-bar')?getComputedStyle(document.querySelector('.player-bar')).backgroundColor:null,playlistCards:document.querySelectorAll('.playlist-card').length,playlistTitle:document.querySelector('.online-playlist-hero h2')?.textContent,playlistFirst:document.querySelector('[data-open-playlist]')?.dataset.openPlaylist,firstSong:document.querySelector('.discovery-song')?.dataset.onlinePlay,onlinePage:document.querySelector('.discovery-pagination span')?.textContent,loadedCovers:[...document.querySelectorAll('.playlist-cover img,.discovery-art img')].filter(i=>i.complete&&i.naturalWidth>0).length,roundedSelects:document.querySelectorAll('.rounded-select').length,options:document.querySelector('.rounded-options')?.textContent,dialogBackground:document.querySelector('dialog[open]')?getComputedStyle(document.querySelector('dialog[open]')).backgroundColor:null,dialogText:document.querySelector('dialog[open]')?.textContent,downloadPreference:Boolean(document.querySelector('#ask-download')),downloadCache:Boolean(document.querySelector('.download-cache-folder')),libraryChoices:document.querySelector('#local-library')?.options.length,libraryCount:document.querySelector('#library-count')?.textContent,tooltip:document.querySelector('.minelink-tooltip')?.textContent,onlineCards:document.querySelectorAll('.discovery-card').length,localBadges:document.querySelectorAll('.track-title small').length,onlineLiked:document.querySelectorAll('.discovery-like.selected').length,currentTitle:document.querySelector('#now-title')?.textContent,searchText:document.querySelector('#search')?.value,images:document.images.length,canvases:[...document.querySelectorAll('canvas')].map(c=>({buffer:[c.width,c.height],bounds:[c.getBoundingClientRect().width,c.getBoundingClientRect().height],parent:c.parentElement?.outerHTML.slice(0,450)}))}),5000);

if(process.argv.includes('--minelink-diagnostics')){let samples=[];setInterval(()=>{const lines=[...document.querySelectorAll('.folia-classic-line')];if(lines.length>1){samples.push(lines.map(line=>({text:line.textContent,position:getComputedStyle(line).position,left:line.offsetLeft,width:line.offsetWidth,parent:line.parentElement.clientWidth})));if(samples.length>8)samples.shift();}},40);setInterval(()=>{if(samples.length){ipcRenderer.send('minelink-ui-diagnostic',{foliaTransitions:samples});samples=[];}},1500);}

if(process.argv.includes('--minelink-diagnostics'))ipcRenderer.on('minelink-message',(_,data)=>{if(data?.type==='diagnostic-focus')document.querySelector(data.enabled?'[data-listen-mode=focus]':'.focus-back')?.click();});

if(process.argv.includes('--minelink-diagnostics'))ipcRenderer.on('minelink-message',(_,data)=>{if(data?.type!=='diagnostic-discovery')return;const action=data.command.replace('probe-discovery-','');if(action==='startup'){document.querySelector('[data-startup-toggle]')?.click();return;}if(action==='lyrics-open'){document.querySelector('#now-title')?.click();return;}if(action==='library'){document.querySelector('[data-view=library]')?.click();return;}if(action.startsWith('mode-')){document.querySelector('[data-listen-mode="'+action.slice(5)+'"]')?.click();return;}if(action.startsWith('pref-')){document.querySelector('[data-pref-tab="'+action.slice(5)+'"]')?.click();return;}if(action==='scene'){document.querySelector('#now-art')?.click();setTimeout(()=>document.querySelector('[data-close="lyrics-dialog"]')?.click(),500);return;}if(action==='flip'){const world=document.querySelector('.scene-world');world?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:2,clientX:500,clientY:400,pointerId:1}));world?.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,buttons:2,clientX:920,clientY:400,pointerId:1}));setTimeout(()=>world?.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:2,pointerId:1})),100);return;}if(action==='source-kg'){const select=document.querySelector('#online-source');if(select){select.value='kg';select.dispatchEvent(new Event('change',{bubbles:true}));}return;}if(action==='playlist'){document.querySelector('[data-open-playlist]')?.click();return;}if(action==='next-page'){document.querySelector('[data-online-page="1"]')?.click();return;}if(action==='back'){document.querySelector('[data-playlist-back]')?.click();return;}if(action==='source-menu'){document.querySelector('#online-source + .rounded-select')?.click();setTimeout(()=>ipcRenderer.send('minelink-ui-diagnostic',{sourceMenuUI:true,options:document.querySelector('#online-source')?.options.length,render:[...document.querySelectorAll('.rounded-options,.rounded-options button')].map(n=>({text:n.textContent,bounds:[n.offsetWidth,n.offsetHeight],display:getComputedStyle(n).display,visibility:getComputedStyle(n).visibility,opacity:getComputedStyle(n).opacity,position:getComputedStyle(n).position})),panel:document.querySelector('.rounded-options')?.outerHTML}),100);return;}if(action==='settings')document.querySelector('[data-view="settings"]')?.click();else if(action==='menu'&&document.querySelector('[data-menu]'))document.querySelector('[data-menu]').click();else if(action==='menu')document.querySelector('.album-card[data-play]')?.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));else if(action==='download')document.querySelector('[data-online-download]')?.click();else if(action==='tooltip')document.querySelector('#lyrics-button')?.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));else if(action==='dismiss'){for(const dialog of document.querySelectorAll('dialog[open]')){dialog.dispatchEvent(new Event('cancel',{cancelable:true}));if(dialog.open)dialog.close();}}else if(action==='home')document.querySelector('nav [data-view="home"]')?.click();else if(action==='search'){const input=document.querySelector('#search');if(input){input.value='无名的人';input.dispatchEvent(new Event('input',{bubbles:true}));}}else if(['ink','sand','forest','light'].includes(action))document.querySelector('[data-home-style="'+action+'"]')?.click();else if(action==='play')document.querySelector('[data-online-play]')?.click();else if(action==='like')document.querySelector('[data-online-like]')?.click();});

if(process.argv.includes('--minelink-diagnostics')){for(const type of ['minelink-focus-mode','minelink-return-home'])document.addEventListener(type,event=>ipcRenderer.send('minelink-ui-diagnostic',{navTrace:type,detail:event.detail,body:document.body.className,stack:new Error().stack}));}

if(process.argv.includes('--minelink-diagnostics')){
 async function chooseFocusPicture(tab,mode){
  const panel=document.querySelector('.focus-options');
  if(panel?.hidden)document.querySelector('.focus-settings')?.click();
  for(let attempt=0;attempt<40;attempt++){
   const view=document.querySelector('.focus-appearance > div')?.shadowRoot;
   const tabButton=view?.querySelectorAll('[role=tab]')[tab];
   if(tabButton?.getAttribute('aria-selected')==='false')tabButton.click();
   const choice=tabButton?.getAttribute('aria-selected')==='true'&&view.querySelector('[role=radio][data-value="'+mode+'"]');
   if(choice){choice.click();return;}
   await new Promise(resolve=>setTimeout(resolve,50));
  }
 }
 ipcRenderer.on('minelink-message',(_,data)=>{
  if(data?.type==='diagnostic-focus-style'&&data.mode==='play'){
   const seek=document.querySelector('#seek');
   if(seek){seek.value=0;seek.dispatchEvent(new Event('input',{bubbles:true}));seek.dispatchEvent(new Event('change',{bubbles:true}));}
   if(document.querySelector('#play')?.getAttribute('aria-label')==='播放')document.querySelector('#play').click();
  }else if(data?.type==='diagnostic-focus-style')void chooseFocusPicture(0,data.mode);
  else if(data?.type==='diagnostic-focus-background')void chooseFocusPicture(1,data.mode);
 });
}

if(process.argv.includes('--minelink-diagnostics'))setInterval(()=>{const f=document.querySelector('.folia-focus-frame'),d=f?.contentDocument,r=d?.querySelector('.folia-focus-root');if(!f)return;ipcRenderer.send('minelink-ui-diagnostic',{focusProbe:true,mode:r?.dataset.lyrics,background:r?.dataset.background,glyphBytes:r?.dataset.glyphBytes,canvasMemory:[...(d?.querySelectorAll("canvas")||[])].map(n=>({snapshotBytes:n.dataset.snapshotBytes,liveRasterBytes:n.dataset.liveRasterBytes,poolBytes:n.dataset.poolBytes,poolShapes:n.dataset.poolShapes})),iframeReady:!!r,lineCount:r?.dataset.lineCount,clock:r?.dataset.clock,text:r?.textContent.slice(0,160),iframeHeap:d?.defaultView?.performance?.memory?.usedJSHeapSize,iframeDOM:d?.querySelectorAll('*').length,focusSettings:!document.querySelector('.focus-options')?.hidden,playing:document.querySelector('#play')?.getAttribute('aria-label'),canvases:[...(d?.querySelectorAll('canvas')||[])].map(n=>[n.width,n.height])});},1000);



if(process.argv.includes('--minelink-diagnostics'))setInterval(()=>{const input=document.querySelector('[data-startup-toggle]');if(input)ipcRenderer.send('minelink-ui-diagnostic',{startupUI:true,checked:input.checked,disabled:input.disabled,status:document.querySelector('[data-startup-status]')?.textContent});},1000);

if(process.argv.includes('--minelink-diagnostics'))ipcRenderer.on('minelink-message',async(_,data)=>{if(data?.type!=='diagnostic-window-lyrics')return;const pause=()=>new Promise(resolve=>setTimeout(resolve,60));document.querySelector('[data-view="settings"]')?.click();for(let i=0;i<80&&!document.querySelector('[data-pref="windowLyrics.size"]');i++)await pause();document.querySelector('[data-pref-tab="window"]')?.click();for(const [key,value] of [['size','70'],['sung','#ff00aa'],['effect','jump']]){const input=document.querySelector('[data-pref="windowLyrics.'+key+'"]');if(!input)throw Error('missing field '+key);input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));for(let i=0;i<80&&String(window.minelinkPreferences?.windowLyrics?.[key])!==value;i++)await pause();}const root=document.documentElement,line=document.querySelector('.scene-live-line');ipcRenderer.send('minelink-ui-diagnostic',{windowLyricUI:true,size:root.style.getPropertyValue('--lyric-size'),sung:root.style.getPropertyValue('--lyric-sung'),effect:root.dataset.lyricEffect,followTheme:document.querySelector('[data-pref="windowLyrics.followTheme"]')?.checked,fontSize:line?getComputedStyle(line).fontSize:null,fieldSize:document.querySelector('[data-pref="windowLyrics.size"]')?.value});});
if(process.argv.includes('--minelink-diagnostics'))ipcRenderer.on('minelink-message',async(_,data)=>{
 if(data?.type!=='diagnostic-all-resets')return;
 const delay=ms=>new Promise(r=>setTimeout(r,ms));const request=async(patch)=>{const r=await fetch('/api/preferences',patch?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)}:{});const value=await r.json();if(!r.ok)throw Error(value.error||'request failed');return value;};
 let backup;const rows=[];
 try{backup=(await request()).settings;document.querySelector('[data-view="settings"]')?.click();for(let i=0;i<100&&!document.querySelector('[data-pref="windowLyrics.size"]');i++)await delay(60);
 for(const [section,tab,key,value] of [['windowLyrics','window','size',70],['desktopLyrics','desktop','size',41],['taskbarLyrics','taskbar','width',590],['audio','audio','fadeIn',1750],['localKeys','hotkeys','enabled',false],['hotkeys','hotkeys','enabled',false]]){
 document.querySelector('[data-pref-tab="'+tab+'"]')?.click();const field=document.querySelector('[data-pref="'+section+'.'+key+'"]');if(!field)throw Error('missing field '+section);if(field.type==='checkbox')field.checked=value;else field.value=String(value);field.dispatchEvent(new Event('change',{bubbles:true}));let changed=false;for(let i=0;i<80;i++){await delay(60);if((await request()).settings[section][key]===value){changed=true;break;}}if(!changed)throw Error('change not applied '+section);
 const button=document.querySelector('[data-reset-prefs="'+section+'"]');if(!button)throw Error('missing reset '+section);button.click();await delay(80);for(let i=0;i<100&&button.disabled;i++)await delay(60);if(button.disabled)throw Error('reset timeout '+section);const after=(await request()).settings;const controls=Array.from(document.querySelectorAll('[data-pref]')).filter(el=>el.dataset.pref.startsWith(section+'.')).map(el=>({path:el.dataset.pref,value:el.type==='checkbox'?el.checked:el.value}));rows.push({section,changed,settings:after[section],controls,css:{size:document.documentElement.style.getPropertyValue('--lyric-size'),effect:document.documentElement.dataset.lyricEffect}});
 }
 ipcRenderer.send('minelink-ui-diagnostic',{allResetsUI:true,passed:true,rows});
 }catch(error){ipcRenderer.send('minelink-ui-diagnostic',{allResetsUI:true,passed:false,error:error.message,rows});}finally{if(backup)await request(backup).catch(()=>{});}
});
if(process.argv.includes('--minelink-diagnostics'))ipcRenderer.on('minelink-message',async(_,data)=>{
 if(data?.type!=='diagnostic-focus-fixture')return;
 try{const samples=16000*180,buffer=new ArrayBuffer(44+samples*2),view=new DataView(buffer);const text=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};text(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);text(8,'WAVEfmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,samples*2,true);for(let i=0;i<samples;i++){const t=i/16000,pulse=Math.exp(-12*(t%0.5));view.setInt16(44+i*2,Math.round((Math.sin(t*440*Math.PI)*.2+Math.sin(t*110*Math.PI)*pulse*.6)*16000),true);}const raw=await fetch('/api/upload',{method:'POST',headers:{'X-File-Name':'focus-release-layout-audit.wav'},body:buffer}),track=await raw.json();if(!raw.ok)throw Error(track.error);const lines=['请不要把分手','我们继续往前走，音乐还在这里','We keep the original layout and every animation','短句','这是一段更长的歌词，用来检查换行之后是否突然跳到中间'];let lrc='';for(let n=0;n<36;n++)lrc+='['+String(Math.floor(n*5/60)).padStart(2,'0')+':'+String(n*5%60).padStart(2,'0')+'.00]'+lines[n%lines.length]+'\n';await fetch('/api/tracks/'+track.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({lyrics:lrc})});await fetch('/api/player',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'load',trackId:track.id,queue:[track.id],volume:0,repeat:2})});ipcRenderer.send('minelink-ui-diagnostic',{focusFixture:true,id:track.id});location.reload();}catch(error){ipcRenderer.send('minelink-ui-diagnostic',{focusFixture:false,error:error.message});}
});

if(process.argv.includes('--minelink-diagnostics'))window.addEventListener('minelink-focus-released',event=>ipcRenderer.send('minelink-ui-diagnostic',{focusReleased:true,...event.detail}));
if(process.argv.includes('--minelink-diagnostics')){
 let observedDocument=null,observer=null,seen=new WeakSet();
 setInterval(()=>{const frame=document.querySelector('.folia-focus-frame'),doc=frame?.contentDocument;if(doc===observedDocument)return;observer?.disconnect();observer=null;observedDocument=doc;seen=new WeakSet();if(!doc)return;
 const scan=()=>{for(const node of doc.querySelectorAll('[data-partita-chunk]')){if(seen.has(node))continue;seen.add(node);const style=doc.defaultView.getComputedStyle(node),matrix=new doc.defaultView.DOMMatrixReadOnly(style.transform==='none'?undefined:style.transform);ipcRenderer.send('minelink-ui-diagnostic',{layoutFirstFrame:true,mode:'partita',minHeight:style.minHeight,height:node.getBoundingClientRect().height,text:node.textContent?.slice(0,80),opacity:Number(style.opacity),x:matrix.m41,y:matrix.m42,expectedX:Number(node.dataset.layoutStartX),expectedY:Number(node.dataset.layoutStartY),transform:style.transform,clock:doc.querySelector('.folia-focus-root')?.dataset.clock});}};
 observer=new MutationObserver(scan);observer.observe(doc,{childList:true,subtree:true});scan();},40);
}

if(process.argv.includes('--minelink-diagnostics'))ipcRenderer.on('minelink-message',async(_,message)=>{if(message?.type!=='diagnostic-v1-audit')return;const wait=ms=>new Promise(r=>setTimeout(r,ms));const until=async fn=>{for(let i=0;i<120;i++){if(await fn())return;await wait(80);}throw Error('UI audit timed out');};const result={v1Audit:true};let backup;try{
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
 document.querySelector('nav [data-view="library"]').click();await until(()=>document.querySelector('.track-table'));
 result.localRows=document.querySelectorAll('.track-table .track-row').length;result.libraryHasPaging=!!document.querySelector('[data-action="library-page"]');
 document.querySelector('#queue-button').click();result.queueRows=document.querySelectorAll('#queue-list [data-play]').length;result.queueHasPaging=!!document.querySelector('[data-action="queue-page"]');document.querySelector('#close-queue').click();
 result.labels=[document.querySelector('#desktop-lyrics-bar').textContent.trim(),document.querySelector('#lyrics-button').textContent.trim()];result.labelRadius=getComputedStyle(document.querySelector('#desktop-lyrics-bar')).borderRadius;
 document.querySelector('nav [data-view="home"]').click();await until(()=>document.querySelector('.local-home-panel'));result.localDefaultOpen=document.querySelector('.local-home-panel').open;
 await until(()=>document.querySelector('.online-playlist-grid .playlist-card'));const before=document.querySelectorAll('.online-playlist-grid .playlist-card').length;document.querySelector('.discovery-pagination').scrollIntoView({block:'center'});await until(()=>document.querySelectorAll('.online-playlist-grid .playlist-card').length>before||document.querySelector('[data-retry-list]'));result.onlineBefore=before;result.onlineAfter=document.querySelectorAll('.online-playlist-grid .playlist-card').length;result.onlineHasPaging=!!document.querySelector('[data-online-page]');

 document.querySelector('[data-view="settings"]').click();await until(()=>document.querySelector('[data-pref="visual.minimized"]')&&document.querySelector('[data-pref-tab="general"]'));document.querySelector('[data-pref-tab="general"]').click();backup=(await(await fetch('/api/preferences')).json()).settings;result.performance=[];
 for(const key of ['minimized','inactive'])for(const mode of ['auto','normal','high','lowest']){const field=document.querySelector('[data-pref="visual.'+key+'"]');field.value=mode;field.dispatchEvent(new Event('change',{bubbles:true}));await until(async()=>((await(await fetch('/api/preferences')).json()).settings.visual[key]===mode));const saved=(await(await fetch('/api/preferences')).json()).settings.visual[key];if(saved!==mode)throw Error('performance save failed '+key);result.performance.push({key,mode,saved});}
 if(result.localRows<80||result.libraryHasPaging||result.queueHasPaging||result.labels.join(',')!=='词,舞台'||!result.localDefaultOpen)throw Error('v1 UI acceptance failed');result.passed=true;
}catch(error){result.passed=false;result.error=error.message;}finally{if(backup)await fetch('/api/preferences',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(backup)});ipcRenderer.send('minelink-ui-diagnostic',result);}});


let inactiveDepthLayer;
function clearInactiveDepth(){
 if(!inactiveDepthLayer)return;
 inactiveDepthLayer.remove();inactiveDepthLayer=null;
 if(process.argv.includes('--minelink-diagnostics'))ipcRenderer.send('minelink-ui-diagnostic',{inactiveDepth:'removed'});
}
ipcRenderer.on('minelink-depth',(_,value)=>{
 if(!value||document.hidden){clearInactiveDepth();return;}
 if(!document.body)return;
 if(!inactiveDepthLayer){
  inactiveDepthLayer=document.createElement('div');
  inactiveDepthLayer.className='inactive-depth-layer';
  inactiveDepthLayer.setAttribute('aria-hidden','true');
  document.body.append(inactiveDepthLayer);
 }
 inactiveDepthLayer.dataset.style=value.style==='blur'?'blur':'dim';
 if(process.argv.includes('--minelink-diagnostics'))ipcRenderer.send('minelink-ui-diagnostic',{inactiveDepth:inactiveDepthLayer.dataset.style,focused:document.hasFocus()});
});
window.addEventListener('focus',clearInactiveDepth);
window.addEventListener('pagehide',clearInactiveDepth);
