import {installPlatformAccounts} from '/platform-accounts.mjs';
import {createNavigationHistory} from '/navigation-history.mjs';
import {installSearchAssist} from '/search-assist.mjs';
import {installDownloadHistory} from '/download-history.mjs';
import {installPreferences} from '/preferences-ui.mjs';
import {installThemeBackground} from '/theme-background.mjs';
import {animateFavorite} from '/theme.mjs';
import {hasArtwork,artworkUrl,artworkKey,mountArtwork} from '/track-art.mjs';
import {playlistTarget,bindPlaylistTarget} from '/batch-actions.mjs';
import {installDiscovery} from '/discovery.mjs';
import {installShortcuts} from '/shortcuts.mjs';
import {installImageVisibilityBudget} from '/image-budget.mjs';
import {watchTrackAnalysis,stopTrackAnalysisWatch} from '/track-analysis.mjs';
import {installFocusStage} from '/focus-stage.mjs';
import {installStageTransport} from '/stage-transport.mjs';
const nativeWindowBridge=typeof window!=='undefined'?(window.minelinkBridge||window.chrome?.webview):null;
import { holdFinishedLyric, lyricFallbackPhase, lyricProgress } from '/lyric-progress.mjs';
import { lyricSongDetails, playbackLyricTimeline, parseLyrics } from '/lyrics.mjs';
import { NativeAudio } from '/native-audio.mjs';
import {companions,indexCompanions,normalize,location as companionLocation,decodeLyrics} from '/companions.mjs';
import {checkRoundSelection,nextQueueTrack,planPlayAll} from '/shuffle-cycle.mjs';
import {createCoverSession} from '/display-art.mjs';
import {installGlassMotion,glassTransition,nowCover,coverSnapshot,pushNavigation} from '/glass-motion.mjs';
import {installPlaylistDrag} from '/playlist-drag.mjs';

const $ = (selector) => document.querySelector(selector);
if(nativeWindowBridge){
  const controls=$('.window-chrome'),drag=$('.window-drag-zone');
  if(controls){
    const stageControls=controls.cloneNode(true);
    stageControls.querySelector('.caption-settings').remove();
    $('#lyrics-dialog').prepend(stageControls);
  }
  if(drag)$('#lyrics-dialog').prepend(drag.cloneNode(true));
}

const previewRoot=document.documentElement;
function setBackgroundPreview(enabled){
 previewRoot.toggleAttribute('data-background-preview',enabled);
 for(const button of document.querySelectorAll('[data-background-preview-toggle]')){
  button.textContent=enabled?'退出预览':'全屏预览';
  button.setAttribute('aria-pressed',String(enabled));
 }
}
async function toggleBackgroundPreview(){
 const enabled=previewRoot.hasAttribute('data-background-preview');
 if(nativeWindowBridge){
  nativeWindowBridge.postMessage(enabled?'window-preview':'window-preview-enter');
 }else if(enabled){if(document.fullscreenElement)await document.exitFullscreen();setBackgroundPreview(false);}
 else{await previewRoot.requestFullscreen();setBackgroundPreview(true);}
}
{
 const host=$('.sidebar-bottom');
 const button=document.createElement('button');
 button.type='button';button.className='secondary background-preview-toggle';button.dataset.backgroundPreviewToggle='';
 button.textContent='全屏预览';button.setAttribute('aria-pressed','false');
 button.addEventListener('click',()=>guarded(toggleBackgroundPreview));host.append(button);
}
window.addEventListener('minelink-window-state',()=>setBackgroundPreview(previewRoot.dataset.nativePreview==='true'&&!document.body.classList.contains('focus-listening')));
function openStartupPreview(){if(nativeWindowBridge&&window.minelinkPreferences?.general?.startupFullscreenPreview&&!document.body.classList.contains('focus-listening')&&localStorage.getItem('minelink-focus-open')!=='on')nativeWindowBridge.postMessage('window-preview-enter');}
document.addEventListener('minelink-ready',openStartupPreview,{once:true});
document.addEventListener('minelink-focus-mode',event=>{if(event.detail?.active&&previewRoot.hasAttribute('data-background-preview'))guarded(toggleBackgroundPreview);});
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)setBackgroundPreview(false);});
let audio = $('#audio');
const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
document.body.classList.toggle('mobile-client',mobile);
const settingsDialog=$('#settings-dialog'),settingsContent=$('#settings-content'),settingsNavigation=$('#settings-navigation');
const settingsVeil=document.createElement('div');settingsVeil.className='settings-veil';settingsVeil.hidden=true;settingsVeil.setAttribute('aria-hidden','true');document.body.append(settingsVeil);
const paths = {
  home:'M3 10 12 3l9 7M5 9v12h14V9M9 21v-8h6v8',
  music:'M9 18V5l12-2v13M9 8l12-2M9 18c0 2-6 4-6 1s6-4 6-1M21 16c0 2-6 4-6 1s6-4 6-1',
  heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8',
  devices:'M3 4h13v11H3zM1 19h12M7 15v4M17 9h5v12h-5z',
  settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z',
  plus:'M12 5v14M5 12h14',search:'M21 21l-5-5M18 10a8 8 0 1 0-16 0 8 8 0 0 0 16 0',
  upload:'M12 16V3M7 8l5-5 5 5M3 15v6h18v-6',
  user:'M16 7a4 4 0 1 0-8 0 4 4 0 0 0 8 0M4 21v-2a8 8 0 0 1 16 0v2',
  play:'m8 5 11 7-11 7z',pause:'M8 5v14M16 5v14',prev:'M5 5v14M19 5 8 12l11 7z',next:'M19 5v14M5 5l11 7-11 7z',
  shuffle:'M3 5h3l12 14h3M18 16l3 3-3 3M3 19h3l4-5M14 10l4-5h3M18 2l3 3-3 3',
  order:'M3 6h14M3 12h14M3 18h8M19 15l3 3-3 3M14 18h8',
  single:'M20 7H7a4 4 0 0 0-4 4v2M17 4l3 3-3 3M4 17h13a4 4 0 0 0 4-4v-2M7 14l-3 3 3 3M11 9l2-1v7M11 15h4',
  repeat:'M20 7H7a4 4 0 0 0-4 4v2M17 4l3 3-3 3M4 17h13a4 4 0 0 0 4-4v-2M7 14l-3 3 3 3',
  lyrics:'M4 3h16v18H4zM8 8h8M8 12h8M8 16h5',
  volume:'M11 4 5 9H2v6h3l6 5zM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14',
  mute:'M11 4 5 9H2v6h3l6 5zM16 9l6 6M16 15l6-6',
  queue:'M3 6h18M3 12h18M3 18h11',close:'M6 6l12 12M6 18 18 6',down:'m5 9 7 7 7-7',
  image:'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M8 8h.01',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',more:'M5 12h.01M12 12h.01M19 12h.01',folder:'M3 6h7l2 3h9v12H3zM3 6V3h6l3 3',arrow:'M5 12h14m-5-5 5 5-5 5',check:'m5 12 4 4L19 6',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',refresh:'M20 11a8 8 0 1 0-2 6M20 3v6h-6',cloud:'M7 18a5 5 0 0 1-1-10 6 6 0 0 1 12 0 5 5 0 0 1-1 10M9 13l3-3 3 3M12 10v11',logout:'M9 4H3v16h6M12 12h10m-4-4 4 4-4 4'
};
function icon(name) { return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.music}"/></svg>`; }
function icons() { document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); el.removeAttribute('data-icon'); }); }
const esc = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const color = (track) => Array.from(track?.id || '0').reduce((n,c) => n + c.charCodeAt(0), 0) % 5;
const time = (value) => Number.isFinite(value) ? Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0') : '0:00';
const size = (bytes) => (bytes / 1048576).toFixed(1) + ' MB';
const coverUrl=artworkUrl;
function artContent(t,small=false){return hasArtwork(t)?`<img class="cover-image" src="${coverUrl(t,small)}" loading="lazy" decoding="async" alt="${esc(t.playlistCover?'歌单封面':t.coverSource==='artist'?t.artist+'的照片':t.title+'的封面')}">`:icon('music');}
document.addEventListener('error',e=>{
  const img=e.target;
  if(!img||img.tagName!=='IMG'||!img.classList?.contains('cover-image'))return;
  const parent=img.closest('.art');
  img.remove();
  if(parent&&!parent.querySelector('.cover-fallback-letter')){
    const span=document.createElement('span');
    span.className='cover-fallback-letter';
    span.textContent=(img.alt||'').replace(/的封面|的照片/g,'').trim().charAt(0)||'♪';
    parent.appendChild(span);
  }
},{capture:true});
function setArt(element,t,small){mountArtwork(element,t,small);}
let lyricDetailsCache;
function currentLyricDetails(){
 const {current,lyricText}=state;
 if(lyricDetailsCache&&lyricDetailsCache.track===current&&lyricDetailsCache.text===lyricText)return lyricDetailsCache.details;
 const details=lyricSongDetails(current,lyricText);
 lyricDetailsCache={track:current,text:lyricText,details};
 return details;
}
function playbackLyrics(data,online){const track=state.current&&{...state.current,lyrics:data.lyrics};return playbackLyricTimeline(data.lines||parseLyrics(data.lyrics),{lineOnly:!online,track});}
const state = { user:null, tracks:[], playlists:[], accountPlaylists:[], accountLikedIds:[], view:'home', playlistIds:[], current:null, queue:[], shuffle:false, repeat:0, lyrics:[], lyricText:'', lyricIndex:-1, effects:!mobile && localStorage.getItem('minelink-effects') !== 'off', uploading:false };
const platformLabel={qishui:'汽水',wy:'网易云',tx:'QQ',kg:'酷狗',apple:'Apple',spotify:'Spotify',ytmusic:'YT'};
const findPlaylist=id=>state.playlists.find(p=>p.id===id)||state.accountPlaylists.find(p=>p.id===id);
const remoteTracks=new Map();
function rememberOnline(tracks){for(const t of tracks){remoteTracks.set(t.id,t);if(state.current?.id===t.id){state.current=t;updateNow();}}while(remoteTracks.size>120){const id=[...remoteTracks.keys()].find(id=>id!==state.current?.id);if(!id)break;remoteTracks.delete(id);}}
const searchAssist=installSearchAssist({input:$('#search'),userKey:()=>state.user?.id,tracks:()=>state.tracks,source:()=>localStorage.getItem('minelink-online-source')||'kg'});
const discovery=installDiscovery({api,toast,onResults:result=>searchAssist.update(result),remember:rememberOnline,refresh:()=>refresh(),play:async id=>{if(!remoteTracks.has(id))rememberOnline([await api('/online/tracks/'+id)]);if(audio.native){const fresh=await audio.command({action:'insert',trackId:id});audio.needLoad=false;audio.consume(fresh);await adoptNativeTrack();}else{const queue=state.queue.filter(key=>key!==id),index=queue.indexOf(state.current?.id);queue.splice(index+1,0,id);await playId(id,queue,{showScene:false});}}});
const preferences=installPreferences({api,toast});
const themeBackground=installThemeBackground({api,toast});
const wallpaperButton=$('#wallpaper-view');
let wallpaperWasFullscreen=false;
function closeWallpaper(){
 if(!previewRoot.hasAttribute('data-wallpaper-view'))return;
 previewRoot.removeAttribute('data-wallpaper-view');
 wallpaperButton.focus({preventScroll:true});
}
wallpaperButton.addEventListener('click',()=>{
 if(!themeBackground.hasSelection()){
  toast('请先在「设置 → 常规 → 主题和背景」导入背景');
  return;
 }
 wallpaperButton.blur();
 wallpaperWasFullscreen=previewRoot.classList.contains('window-fullscreen');
 previewRoot.setAttribute('data-wallpaper-view','');
});
window.addEventListener('keydown',event=>{
 if(!previewRoot.hasAttribute('data-wallpaper-view'))return;
 if(event.key.toLowerCase()==='m'&&!event.ctrlKey&&!event.altKey&&!event.metaKey){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)themeBackground.toggleSound();return;}
 if(event.key!=='Escape')return;
 event.preventDefault();
 event.stopImmediatePropagation();
 closeWallpaper();
},true);
window.addEventListener('dblclick',closeWallpaper);
window.addEventListener('minelink-window-state',()=>{
 const fullscreen=previewRoot.classList.contains('window-fullscreen');
 if(wallpaperWasFullscreen&&!fullscreen)closeWallpaper();
 wallpaperWasFullscreen=fullscreen;
});
const downloads=installDownloadHistory({api,toast,tracks:()=>state.tracks,icon,onMenu:downloadMenu,onDeleted:async ids=>{if(ids.includes(state.current?.id)){audio.pause();audio.removeAttribute('src');audio.load();state.current=null;state.lyrics=[];state.lyricText='';renderLyrics();updateNow();}state.queue=state.queue.filter(id=>!ids.includes(id));await refresh(state.view!=='downloads');renderQueue();}});
let toastTimer;
const displayCovers=createCoverSession();let artOwner;
function decorativeCover(key,small=false,exclude){
  const image=displayCovers.pick(key,state.tracks,exclude);
  return image?`<img class="cover-image" src="${coverUrl(image,small)}" loading="lazy" decoding="async" alt="" aria-hidden="true">`:icon('music');
}
const playlistArtwork=new Map();
let playlistArtworkOwner,lastPlaylistArtwork={};
function albumCover(playlist){
 if(!playlist?.online&&!playlist?.account&&playlist?.cover)return {id:playlist.id,cover:playlist.cover,coverSource:'playlist',playlistCover:true,video:playlist.coverVideo||''};
 if(playlist?.account){
  if(!(playlist.albumCovers?.length))return playlist.image?{cover:playlist.image,coverSource:'online'}:null;
 }else if(playlist?.online&&playlist.image){
  return {cover:playlist.image,coverSource:'online'};
 }
 if(playlistArtworkOwner!==state.user?.id){
  playlistArtwork.clear();
  playlistArtworkOwner=state.user?.id;
  try{lastPlaylistArtwork=Object.assign(Object.create(null),JSON.parse(localStorage.getItem('minelink-playlist-art-'+playlistArtworkOwner)||'{}'));}
  catch{lastPlaylistArtwork=Object.create(null);}
 }
 const candidates=playlist.albumCovers||[],previous=playlistArtwork.get(playlist.id);
 if(!candidates.length)return null;
 let cover=candidates.find(item=>item.cover===(previous?.cover||lastPlaylistArtwork[playlist.id]));
 if(!cover){
  const alternatives=candidates.filter(item=>item.cover!==(previous?.cover||lastPlaylistArtwork[playlist.id]));
  const pool=alternatives.length?alternatives:candidates;
  cover=pool[Math.floor(Math.random()*pool.length)];
  playlistArtwork.set(playlist.id,cover);
 }
 if(lastPlaylistArtwork[playlist.id]!==cover.cover){
  lastPlaylistArtwork[playlist.id]=cover.cover;
  try{localStorage.setItem('minelink-playlist-art-'+playlistArtworkOwner,JSON.stringify(lastPlaylistArtwork));}catch{}
 }
 return {...state.tracks.find(t=>t.id===cover.id),...cover,coverSource:playlist.account?'online':'album'};
}
const collapsedGroups=new Set();
function navItemHtml(p){
  return `<button class="nav-item ${state.view===p.id?'active':''}" data-view="${p.id}"><span class="playlist-preview art" data-cover-gesture>${artContent(albumCover(p),true)}</span><span class="playlist-nav-name" data-tooltip="${esc(p.name)}">${esc(p.name)}</span>${p.account?`<em class="platform-badge platform-${esc(p.source)}">${esc(platformLabel[p.source]||p.source)}</em>`:`<small>${p.count}</small>`}</button>`;
}
function renderPlaylistNav(){
  const local=state.playlists.map(navItemHtml).join('');
  const groups={};
  for(const p of state.accountPlaylists){(groups[p.source]||=[]).push(p);}
  const accountGroups=Object.entries(groups).map(([source,list])=>{
    const collapsed=collapsedGroups.has(source);
    return `<div class="nav-group ${collapsed?'collapsed':''}" data-source="${esc(source)}"><button type="button" class="nav-group-head" data-group-toggle="${esc(source)}" aria-expanded="${!collapsed}"><span class="group-arrow" aria-hidden="true"></span><span class="group-title">${esc(platformLabel[source]||source)}</span><span class="group-count">${list.length}</span></button><div class="nav-group-body">${list.map(navItemHtml).join('')}</div></div>`;
  }).join('');
  $('#playlist-nav').innerHTML=local+accountGroups;
}
function playlistCards(){return state.playlists.length?'<div class="section-heading"><h2>我的歌单</h2><span>本地收藏 · 你的音乐选择</span></div><div class="album-grid">'+state.playlists.map(p=>`<button class="album-card" data-view="${p.id}"><div class="art">${artContent(albumCover(p))}</div><h3>${esc(p.name)}</h3><p>${p.count} 首音乐</p></button>`).join('')+'</div>':'';}
async function syncAccountPlaylists(){
  try{
    const acc=await api('/online/account-playlists');
    state.accountPlaylists=(acc&&Array.isArray(acc.playlists)?acc.playlists:[]).filter(p=>p&&p.id);
  }catch{
    state.accountPlaylists=[];
  }
  renderPlaylistNav();
}
async function syncAccountLikes(){
  try{
    const acc=await api('/online/account-likes');
    const tracks=(acc&&Array.isArray(acc.tracks)?acc.tracks:[]).filter(t=>t&&t.id);
    if(tracks.length)rememberOnline(tracks);
    state.accountLikedIds=tracks.map(t=>t.id);
  }catch{
    state.accountLikedIds=[];
  }
}
let browserSeen=new Set(),lastBrowserSave=0,noRepeat=false;
const strictRound=()=>noRepeat&&state.repeat!==2;
function modeName(){return state.shuffle?'随机播放':state.repeat===2?'单曲循环':'顺序播放';}
function updateModeUI(){
  const mode=state.shuffle?'random':state.repeat===2?'single':'order';
  const modes=['order','random','single'],names=['顺序播放','随机播放','单曲循环'];
  const next=names[(modes.indexOf(mode)+1)%3];
  for(const button of document.querySelectorAll('#playback-mode,#stage-mode,[data-mode-cycle]')){
    button.innerHTML=icon(mode==='random'?'shuffle':mode)+(button.hasAttribute('data-mode-icon-only')?'':'<span>'+modeName()+'</span>');
    button.dataset.mode=mode;button.title=modeName()+' · 点击切换为'+next;
    button.setAttribute('aria-label',button.title);
  }
  $('#shuffle').classList.toggle('selected',state.shuffle);$('#repeat').classList.toggle('selected',state.repeat===2);
}
function setMode(mode){state.shuffle=mode==='random';state.repeat=mode==='single'?2:0;updateModeUI();syncPlaybackMode();syncRoundStatus();saveBrowserPlayback(true);toast('已切换为'+modeName());}
function saveBrowserPlayback(force=false){
  if(audio.native||!state.user||!state.current||(!force&&Date.now()-lastBrowserSave<3000))return;
  localStorage.setItem('minelink-playback-'+state.user.id,JSON.stringify({trackId:state.current.id,queue:state.queue,position:audio.currentTime,paused:audio.paused,volume:audio.volume,shuffle:state.shuffle,repeat:state.repeat,noRepeat,seen:[...browserSeen]}));lastBrowserSave=Date.now();
}
function toast(message) {
 const notice=$('#toast'),currentDialog=document.activeElement?.closest('dialog[open]');
 const parent=currentDialog===settingsDialog?settingsDialog:document.body;
 if(notice.parentElement!==parent)parent.append(notice);
 notice.textContent=message;notice.hidden=false;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>notice.hidden=true,4300);
}
async function api(endpoint, options = {}) {
  const response = await fetch('/api' + endpoint, { ...options, headers: { ...(options.body ? { 'Content-Type':'application/json' } : {}), ...options.headers } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '请求失败');
  return data;
}
const post = (endpoint, data = {}) => api(endpoint, { method:'POST', body:JSON.stringify(data) });
async function guarded(fn) { try { await fn(); } catch (e) { toast(e.message); } }
function titleForView() {
  return { home:'首页',library:'全部音乐',favorites:'收藏',devices:'设备同步',downloads:'下载记录',settings:'设置' }[state.view] || findPlaylist(state.view)?.name || '歌单';
}
function visibleTracks() {
  const search = $('#search').value.trim().toLowerCase();
  let tracks = state.tracks;
  if (state.view === 'favorites') {
    tracks = tracks.filter(t => t.favorite);
    const liked = state.accountLikedIds.map(id=>remoteTracks.get(id)).filter(Boolean);
    if(liked.length)tracks=[...tracks,...liked];
  }
  else if (!['home','library','devices','settings','downloads'].includes(state.view)) {
   const byId=new Map(tracks.map(track=>[track.id,track]));
   for(const [id,t] of remoteTracks)byId.set(id,t);
   tracks=state.playlistIds.map(id=>byId.get(id)).filter(Boolean);
  }
  if (search) tracks = tracks.filter(t => `${t.title} ${t.artist} ${t.album} ${t.original}`.toLowerCase().includes(search));
  if(state.view==='library'&&state.libraryOrder?.length){const rank=new Map(state.libraryOrder.map((id,n)=>[id,n]));tracks=[...tracks].sort((a,b)=>(rank.get(a.id)??-1)-(rank.get(b.id)??-1));}
  return tracks;
}
async function refresh(renderView = true) {
  if(artOwner!==state.user?.id){displayCovers.reset();artOwner=state.user?.id;}
  await preferences.load();
  void themeBackground.load(state.user?.id);
  const oldTracks=new Map(state.tracks.filter(t=>t.coverRevision).map(t=>[t.id,t]));
  const data = await api('/tracks'); state.tracks = data.tracks;state.libraryOrder=data.order||[]; state.playlists = data.playlists;
  for(const track of state.tracks){
   const previous=oldTracks.get(track.id);
   if(previous?.cover===track.cover&&previous?.coverSource===track.coverSource)track.coverRevision=previous?.coverRevision;
  }
  if (state.playlists.some(p => p.id === state.view)) state.playlistIds = (await api('/playlists/'+state.view)).ids;
  if (state.current) state.current = state.tracks.find(t => t.id === state.current.id) || state.current;
  $('#library-count').textContent = state.tracks.length;
  renderPlaylistNav();
  void syncAccountPlaylists();
  void syncAccountLikes();
  updateAccount(); updateNow();
  renderQueue();
  if (renderView) await render();
}
let artworkTimer,artworkWatchKey='';
async function refreshCurrentArtwork(track,{retry=false,announce=false}={}){
 if(!track||track.online||!window.minelinkBridge)return;
 const owner=state.user?.id;
 const query=new URLSearchParams({revision:track.coverRevision||''});
 if(retry)query.set('retry','1');
 const next=await api('/tracks/'+track.id+'/cover-status?'+query).catch(error=>{if(announce)toast(error.message);return null;});
 if(!next||state.user?.id!==owner)return;
 if(announce)toast(artworkResult(next));
 const row=state.tracks.find(t=>t.id===track.id);
 if(!row||row.cover===next.cover&&row.coverSource===next.coverSource&&row.coverRevision===next.revision)return;
 Object.assign(row,{cover:next.cover,coverSource:next.coverSource,coverRevision:next.revision});
 if(state.current?.id===track.id){state.current=row;updateNow();renderLyrics();}
 renderQueue();
 if(['library','favorites'].includes(state.view)||findPlaylist(state.view))await render();
}
function artworkResult(result){
 const messages={
  embedded:'已读取音频内嵌封面','track-sidecar':'已读取同名配图','album-sidecar':'已读取已核对的专辑配图',
  manual:'已保留手动指定的封面','manual-cache-damaged':'手动指定的封面缓存已损坏，请重新选择原图',
  online:'已读取下载来源提供的歌曲封面','online-unavailable':'在线封面暂时获取失败，下次播放会重试',
  'online-no-image':'下载来源没有提供这首歌的封面','online-decode-failed':'在线封面无法解码，下次播放会重试',
  'online-ambiguous':'有多个下载来源，尚未找到可信封面','no-embedded':'音频没有内嵌图，尚未找到可信配图',
  'non-front-only':'音频只有封底或其他图片，尚未找到可信封面','decode-failed':'内嵌图片损坏或无法解码',
  'sidecar-decode-failed':'同目录配图损坏或无法解码','ambiguous-sidecar':'有多张不同的同名图片，尚未找到可信配图',
  'ambiguous-folder':'目录中没有可确认属于这首歌的图片','source-missing':'音频文件无法访问，请检查所在位置',
  'metadata-failed':'暂时无法读取音频中的图片，下次播放会重试','cache-write-failed':'暂时无法写入封面缓存'
 };
 if(result.status==='last-known'||result.status==='legacy')return (messages[result.localReason]||'未取得新封面')+'，已保留缓存封面';
 return messages[result.status]||(result.cover?'已检查歌曲封面':'尚未找到可信配图');
}
function watchCurrentArtwork(){
 const track=state.current,key=track&&!track.online&&state.user?.id?state.user.id+':'+track.id:'';
 if(!window.minelinkBridge||key===artworkWatchKey)return;
 artworkWatchKey=key;clearTimeout(artworkTimer);
 if(!key)return;
 async function check(){
  try{await refreshCurrentArtwork(state.current);}
  finally{
   if(key===artworkWatchKey){
    const quality=window.minelinkPreferences?.visual?.quality;
    artworkTimer=setTimeout(check,quality==='lowest'?15000:quality==='low'?10000:state.current?.cover?12000:2500);
   }
  }
 }
 void check();
}
window.addEventListener('online',()=>void refreshCurrentArtwork(state.current,{retry:true}));
function updateAccount() { $('#account-name').textContent=state.user?.guest?'账号中心':state.user?.name||'账号中心'; }
function intro(title, subtitle, eyebrow = 'YOUR PERSONAL SOUNDTRACK') {
  return `<div class="intro"><div><div class="eyebrow">${eyebrow}</div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="date">${new Date().toLocaleDateString('zh-CN',{ month:'2-digit',day:'2-digit' }).replace('/',' / ')}<small>MAKE ROOM FOR MUSIC</small></div></div>`;
}
function empty(title = '把喜欢的声音，留在这里。', subtitle = '导入本地音乐，或从手机传过来。原文件、原音质。', action = true) {
  return `<div class="empty-library"><div class="empty-icon">${icon('music')}</div><div><h3>${esc(title)}</h3><p>${esc(subtitle)}</p></div>${action ? '<button class="secondary" data-action="import">'+icon('plus')+'导入文件夹</button><button class="secondary" data-action="import-files">选择音乐文件</button>' : ''}</div>`;
}
function albumCard(track) { return `<button class="album-card" data-play="${track.id}" aria-label="播放 ${esc(track.title)}"><div class="art art-${color(track)}">${artContent(track)}</div><h3>${esc(track.title)}</h3><p>${esc(track.artist || '本地音乐')} · ${esc(track.ext.slice(1).toUpperCase())}</p></button>`; }
function homeHeroTrack() {
  const hasAlbum=track=>hasArtwork(track)&&track.coverSource!=='artist';
  const coverTrack=hasAlbum(state.current)?state.current:state.tracks.find(hasAlbum);
  return coverTrack?{...coverTrack,coverSource:coverTrack.online?'online':'album'}:null;
}
function homeView() {
  const art=homeHeroTrack();
  const albumTitle=art?.album||art?.title||'专辑封面';
  const cover=art?'<figure class="home-hero-art"><button type="button" class="home-album-cover art" data-cover-gesture data-play="'+esc(art.id)+'" aria-label="播放 '+esc(art.title)+'">'+artContent(art,true)+'</button><figcaption>'+esc(albumTitle)+'</figcaption></figure>':'';
  const count = state.tracks.length, likes = state.tracks.filter(t=>t.favorite).length;
  return intro('此刻，只管听。','把散落在设备里的喜欢，放回同一个音乐空间。') + `<div class="home-grid"><section class="hero home-hero"><div class="home-hero-copy"><div class="eyebrow">Earloom</div><h2>音乐在这里，<br>世界慢下来。</h2><p>收藏的每一首歌，随时都能听。</p><button class="primary hero-action" data-action="${count ? 'play-all' : 'import'}">${icon(count ? 'play' : 'plus')}${count ? '播放我的音乐' : '导入音乐文件夹'}</button></div>${cover}</section><div class="feature-grid"><button class="feature" data-view="library"><div class="eyebrow">YOUR COLLECTION</div>${icon('music')}<h3>全部音乐</h3><p${count?'':' data-optional-note'}>${count ? count+' 首本地音乐' : '好音乐，值得随身携带'}</p><div class="card-sculpture">${icon('music')}</div></button><button class="feature gold" data-view="favorites"><div class="eyebrow">CLOSE TO HEART</div>${icon('heart')}<h3>偏爱这一首</h3><p${likes?'':' data-optional-note'}>${likes ? likes+' 首心动收藏' : '把心动的旋律，慢慢收藏'}</p><div class="card-sculpture">${icon('heart')}</div></button><button class="feature" data-view="downloads">${icon('down')}<h3>下载记录</h3></button><button class="feature" data-action="lyrics"><div class="eyebrow">WORDS & MELODIES</div>${icon('lyrics')}<h3>沉浸此刻</h3><p data-optional-note>让每一句歌词，都被看见</p><div class="card-sculpture">${icon('lyrics')}</div></button></div></div><div class="section-heading"><h2>${count ? '最近加入' : '你的音乐，从这里开始'}</h2><span data-optional-note>${count ? '本地保存 · 随时播放' : 'MP3 / FLAC / M4A / MORE'}</span></div>${count ? '<div class="album-grid">'+state.tracks.slice(0,5).map(albumCard).join('')+'</div>' : empty()}`;
}
function updateHomeHero(){
  const figure=document.querySelector('.home-hero .home-hero-art');
  if(!figure)return;
  const art=homeHeroTrack();
  if(!art){figure.remove();return;}
  const button=figure.querySelector('.home-album-cover');
  if(!button)return;
  const albumTitle=art.album||art.title||'专辑封面';
  button.dataset.play=art.id;
  button.setAttribute('aria-label','播放 '+art.title);
  button.className=`home-album-cover art art-${color(art)}`;
  button.innerHTML=artContent(art,true);
  const caption=figure.querySelector('figcaption');
  if(caption)caption.textContent=albumTitle;
}
function syncTrackRowHighlight(){
  const id=state.current?.id;
  for(const row of document.querySelectorAll('.track-row.current')){
    row.classList.remove('current');
    const number=row.querySelector('.track-number > button[data-play]');
    if(number)number.innerHTML=String(row.dataset.index||'').padStart(2,'0');
  }
  if(!id)return;
  const row=document.querySelector(`.track-row[data-track-row="${CSS.escape(id)}"]`);
  if(!row)return;
  row.classList.add('current');
  const number=row.querySelector('.track-number > button[data-play]');
  if(number)number.innerHTML=icon('music');
}
let memoryTrimTimer=0,lastTrimmedView='';
function scheduleMemoryTrim(delay=1400){
  if(!window.minelinkBridge?.trimMemory)return;
  clearTimeout(memoryTrimTimer);
  memoryTrimTimer=setTimeout(()=>{
    const key=`${state.view}|${state.user?.id||''}`,scene=$('#listening-scene');
    if(key===lastTrimmedView||document.hidden||document.body.classList.contains('focus-listening')||$('#lyrics-dialog').open||(scene&&!scene.hidden))return;
    window.minelinkBridge.trimMemory().then(released=>{if(released)lastTrimmedView=key;}).catch(()=>{});
  },delay);
}
function roundSeen(){return audio.native?new Set(audio.snapshot.seen||[]):browserSeen;}
function showRoundStatus(id,seen){return strictRound()&&id!==state.current?.id&&seen.has(id);}
function roundStatus(id,seen){return showRoundStatus(id,seen)?'<span data-round-status> · 已播完（本轮）</span>':'';}
function syncRoundStatus(){
 const seen=roundSeen();
 for(const label of document.querySelectorAll('.track-title .meta > small, #queue-list .queue-item small')){
  const badge=label.querySelector('[data-round-status]');
  if(showRoundStatus(label.closest('[data-play]').dataset.play,seen)){
   if(!badge)label.insertAdjacentHTML('beforeend','<span data-round-status> · 已播完（本轮）</span>');
  }else badge?.remove();
 }
}
window.addEventListener('minelink-preferences',()=>{
 const nextPolicy=window.minelinkPreferences?.general?.noRepeat===true;
 if(nextPolicy===noRepeat)return;
 noRepeat=nextPolicy;
 browserSeen=new Set(noRepeat&&state.current?[state.current.id]:[]);
 if(audio.native){audio.snapshot.seen=[];void audio.refresh().then(syncRoundStatus).catch(()=>{});}
 else saveBrowserPlayback(true);
 syncRoundStatus();
});
let localBatch=null;
// 曲库可能上千首，一次把全部行塞进 DOM 会明显吃内存、拖慢滚动。先渲染一部分，
// 需要时再追加；数据本身仍在 state.tracks 里，播放、全选、排序不受影响。
let listLimit=200,listKey='';
function selectedLocal(){
  return localBatch?.view===state.view&&localBatch.query===$('#search').value?localBatch.ids:null;
}
function localBatchControls(tracks,playlist){
  if(!tracks.length)return '';
  const picked=selectedLocal();
  if(!picked)return '<button class="secondary" data-action="local-select">批量管理</button>';
  const disabled=picked.size?'':'disabled';
  return '<button class="secondary" data-action="local-select-all">全选歌曲</button>'+
    '<button class="secondary" data-action="local-add" '+disabled+'>批量加入（'+picked.size+'）</button>'+
    '<button class="secondary danger" data-action="local-delete" '+disabled+'>删除（'+picked.size+'）</button>'+
    (playlist?'<button class="secondary" data-action="local-move" '+disabled+'>批量移动（'+picked.size+'）</button>':'')+
    '<button class="secondary" data-action="local-select">取消多选</button>';
}
function syncLocalBatch(){
  const picked=selectedLocal();
  if(!picked)return;
  for(const input of $('#view-content').querySelectorAll('[data-local-track]'))input.checked=picked.has(input.value);
  for(const button of $('#view-content').querySelectorAll('[data-action=local-add],[data-action=local-move],[data-action=local-delete]')){
    button.disabled=!picked.size;
    const label=button.dataset.action==='local-add'?'批量加入':button.dataset.action==='local-move'?'批量移动':'删除';
    button.textContent=label+'（'+picked.size+'）';
  }
}
function localTarget(move){
  const ids=[...(selectedLocal()||[])];
  if(!ids.length)return;
  const current=findPlaylist(state.view)?.id;
  const source=move?current:null;
  if(move&&!source)return;
  const verb=move?'移动':'加入';
  simple('批量'+verb+' '+ids.length+' 首歌曲',
    '<form data-local-target><div class="download-fields">'+playlistTarget(state.playlists,{exclude:current})+
    '</div><p class="muted">'+(move?'移动后从原歌单移除所选歌曲。':'歌曲会保留在当前列表。')+
    '所有歌单共用本地音频文件。</p><p role="alert" data-local-error></p>'+
    '<div class="menu-actions"><button type="button" class="secondary" data-close="simple-dialog">取消</button><button class="primary" type="submit">确认'+verb+'</button></div></form>');
  const form=$('[data-local-target]');
  bindPlaylistTarget(form,{required:true});
  let created;
  form.onsubmit=async event=>{
    event.preventDefault();
    const submit=form.querySelector('[type=submit]');
    if(submit.disabled)return;
    submit.disabled=true;
    try{
      let {target,playlistName}=Object.fromEntries(new FormData(form));
      if(target==='new'){
        if(!playlistName.trim())throw Error('请给歌单起一个名字');
        if(created?.name!==playlistName)created={name:playlistName,id:(await post('/playlists',{name:playlistName})).id};
        target=created.id;
      }
      const result=await post('/playlists/batch',{ids,target,source});
      localBatch=null;
      $('#simple-dialog').close();
      await refresh();
      toast((move?'已移动 '+result.moved+' 首':'已加入 '+result.added+' 首')+
        (result.replaced?'，更新 '+result.replaced+' 首更高音质':'')+
        (result.skipped?'，'+result.skipped+' 首已在目标歌单或已处理':''));
    }catch(error){form.querySelector('[data-local-error]').textContent=error.message;}
    finally{submit.disabled=false;}
  };
}
document.addEventListener('change',event=>{
  if(!event.target.matches('[data-local-track]'))return;
  const picked=selectedLocal();
  if(!picked)return;
  if(event.target.checked)picked.add(event.target.value);
  else picked.delete(event.target.value);
  syncLocalBatch();
});
// 批量模式下按住左键往下拖：经过的行连续勾选，拖到列表上下边缘时自动滚动。
let batchDrag=null,batchRows=[],batchFrame=0,batchPoint=null,suppressBatchClick=false,batchAutoTimer=0;
function refreshBatchRows(){batchRows=[...document.querySelectorAll('#view-content [data-local-batch-row]')];}
function batchRowState(row,on){
  const picked=selectedLocal(),box=row?.querySelector('[data-local-track]');
  if(!picked||!box)return false;
  const has=picked.has(box.value);
  if(has===on)return false;
  if(on)picked.add(box.value);else picked.delete(box.value);
  box.checked=on;
  return true;
}
// 以按下那一行为锚点，按当前指针位置重新划出整段选中区间；
// 往回拖时区间外的行会恢复成拖动前的状态，和资源管理器的行为一致。
function batchPaintRow(row){
  if(!batchDrag||!row)return false;
  const picked=selectedLocal();
  const target=batchRows.indexOf(row),anchor=batchRows.indexOf(batchDrag.anchor);
  if(!picked||target<0||anchor<0)return false;
  const lo=Math.min(anchor,target),hi=Math.max(anchor,target);
  let changed=false;
  for(let i=0;i<batchRows.length;i++){
    const box=batchRows[i].querySelector('[data-local-track]');
    if(!box)continue;
    const want=i>=lo&&i<=hi?batchDrag.on:batchDrag.origin.has(box.value);
    if(want)picked.add(box.value);else picked.delete(box.value);
    if(box.checked!==want){box.checked=want;changed=true;}
  }
  return changed;
}
function batchDragFrame(){
  batchFrame=0;
  if(!batchDrag||!batchPoint)return;
  const row=document.elementFromPoint(batchPoint.x,batchPoint.y)?.closest?.('[data-local-batch-row]');
  if(row&&batchPaintRow(row))syncLocalBatch();
}
function stopBatchDrag(){
  if(!batchDrag)return;
  batchDrag=null;batchPoint=null;clearTimeout(batchAutoTimer);batchAutoTimer=0;
  if(batchFrame){cancelAnimationFrame(batchFrame);batchFrame=0;}
  document.body.classList.remove('batch-dragging');
  suppressBatchClick=true;setTimeout(()=>{suppressBatchClick=false;},250);
}
document.addEventListener('pointerdown',event=>{
  if(event.pointerType==='touch'||event.button!==0||!selectedLocal())return;
  const row=event.target.closest('[data-local-batch-row]');
  if(!row||event.target.closest('input,[data-favorite],[data-menu]'))return;
  const box=row.querySelector('[data-local-track]');
  if(!box)return;
  refreshBatchRows();
  batchDrag={anchor:row,anchorId:box.value,on:!selectedLocal().has(box.value),origin:new Set(selectedLocal())};
  document.body.classList.add('batch-dragging');
  if(batchRowState(row,batchDrag.on))syncLocalBatch();
},{capture:true});
document.addEventListener('pointermove',event=>{
  if(!batchDrag)return;
  batchPoint={x:event.clientX,y:event.clientY};
  if(!batchFrame)batchFrame=requestAnimationFrame(batchDragFrame);
  if(batchAutoTimer)return;
  const step=()=>{
    batchAutoTimer=0;
    if(!batchDrag||!batchPoint)return;
    const edge=72,reach=Math.max(0,edge-batchPoint.y),down=Math.max(0,batchPoint.y-(window.innerHeight-edge));
    if(!reach&&!down)return;
    const speed=Math.min(26,Math.ceil(Math.max(reach,down)/edge*26));
    // Electron 的外壳里真正滚动的是 main，window 本身不滚动；必须移动 main，
    // 否则拖选到列表上下边缘时只会停在视口里，永远选不到下一批。
    const scroller=document.querySelector('main'),useMain=Boolean(scroller&&scroller.scrollHeight>scroller.clientHeight);
    const sy=useMain?scroller.scrollTop:window.scrollY;
    if(useMain)scroller.scrollTop+=reach?-speed:speed;
    else window.scrollBy(0,reach?-speed:speed);
    const after=useMain?scroller.scrollTop:window.scrollY;
    if(after!==sy){batchFrame=requestAnimationFrame(batchDragFrame);batchAutoTimer=setTimeout(step,16);return;}
    // 向下拖到已渲染列表的尽头时，自动展开下一批歌曲，接着选。
    const more=down?document.querySelector('#view-content [data-list-more]'):null;
    if(!more)return;
    more.click();
    setTimeout(()=>{
      if(!batchDrag)return;
      refreshBatchRows();
      const fresh=batchDrag.anchorId?document.querySelector('#view-content [data-local-track][value="'+batchDrag.anchorId+'"]')?.closest('[data-local-batch-row]'):null;
      if(fresh)batchDrag.anchor=fresh;
      batchFrame=requestAnimationFrame(batchDragFrame);
      batchAutoTimer=setTimeout(step,24);
    },120);
  };
  batchAutoTimer=setTimeout(step,16);
},{passive:true});
document.addEventListener('pointerup',stopBatchDrag,{capture:true});
document.addEventListener('pointercancel',stopBatchDrag,{capture:true});
window.addEventListener('blur',stopBatchDrag);
document.addEventListener('click',event=>{
  if(!suppressBatchClick)return;
  suppressBatchClick=false;
  if(event.target.closest('[data-local-batch-row]')){event.preventDefault();event.stopPropagation();}
},true);
function trackTableHead(picked=false){
 return `<div class="track-head" aria-hidden="true"><span class="track-head-number">${picked?'选择':'排序'}</span><span class="track-head-main"><span class="track-head-cover">封面</span><span class="track-head-meta">歌手与歌名</span></span><span class="track-head-album">专辑</span><span class="track-head-format">格式</span><span class="track-head-actions"><span>收藏</span><span>操作</span></span></div>`;
}
function libraryView() {
  const tracks = visibleTracks();
  const subtitle = state.view === 'favorites' ? '每一次喜欢，都值得再听一遍。' : state.view === 'library' ? '属于你的收藏，保留每一份原声。' : '把同一种心情，放进同一张歌单。';
  const playlist=findPlaylist(state.view);
  // 在线/账号歌单是只读视图：不能在这里删除、批量移动或调整本地排序。
  const localPlaylist=Boolean(playlist&&!playlist.online&&!playlist.account);
  // 全部音乐/收藏：标题、操作栏和列头作为一块整体吸附，滚回去时自然回到原位。
  const stickyHeader=!playlist&&(state.view==='library'||state.view==='favorites');
  let html = stickyHeader ? '<div class="library-sticky">' : '';
  html += intro(state.view==='home'&&$('#search').value.trim()?'本地搜索结果':titleForView(),subtitle,'MADE OF YOUR FAVORITES');
  if(playlist){const cover=albumCover(playlist);const motion=document.documentElement.dataset.visualQuality!=='lowest'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;const videoCover=playlist.coverVideo&&motion?`<video class="cover-video" src="/api/playlists/${encodeURIComponent(playlist.id)}/cover?video=1&v=${encodeURIComponent(playlist.coverVideo)}"${cover?` poster="${coverUrl(cover)}"`:''} autoplay muted loop playsinline disablepictureinpicture aria-hidden="true"></video>`:'';const coverAction=localPlaylist?`<button type="button" class="secondary playlist-cover-action" data-playlist-cover="${esc(playlist.id)}">${icon('image')}${playlist.cover?(playlist.coverVideo?'更换视频封面':'更换封面'):'自定义封面'}</button>`:'';const eyebrow=playlist.online?'在线歌单':playlist.account?'账号歌单':'我的歌单',kind=playlist.online||playlist.account?'在线':'本地';html+=`<header class="online-playlist-hero local-playlist-hero"><span class="playlist-cover art">${videoCover||artContent(cover)}</span><div><span class="eyebrow">${eyebrow}</span><h2>${esc(playlist.name)}</h2><p>${tracks.length} 首${kind}音乐</p></div>${coverAction}</header>`;}
  html += `<div class="toolbar"><button class="primary" data-action="play-all">${icon('play')}播放全部</button><button class="secondary" data-action="import">${icon('folder')}导入文件夹</button><button class="secondary" data-action="import-files">选择音乐文件</button>${state.view==='library'?'<button class="secondary" data-action="shuffle-library">一键打乱</button>':''}${localPlaylist ? '<button class="icon-btn" data-action="delete-playlist" aria-label="删除歌单">'+icon('trash')+'</button>' : ''}${['library','favorites'].includes(state.view)||localPlaylist?localBatchControls(tracks,playlist):''}<span class="count">${tracks.length} 首 · ${size(tracks.reduce((n,t)=>n+t.bytes,0))}</span></div>`;
  if (!tracks.length) return html + (stickyHeader?'</div>':'') + empty($('#search').value ? '没有找到匹配的歌曲' : state.view === 'favorites' ? '心动的歌，按一下爱心。' : '这里还没有音乐。', $('#search').value ? '试试其他歌名、歌手或专辑。' : '导入音乐后，可以收藏歌曲或将它们加入歌单。', state.view === 'library');
  const seen=roundSeen(), picked=selectedLocal(),sortView=localPlaylist?playlist.id:(state.view==='library'?'library':null),sortable=sortView&&!picked&&!$('#search').value.trim();
  const key=state.view+'|'+$('#search').value.trim()+'|'+tracks.length;
  if(key!==listKey){listKey=key;listLimit=200;}
  const shown=tracks.slice(0,listLimit);
  const more=tracks.length>shown.length?'<div class="list-more"><button class="secondary" data-list-more>显示更多（'+shown.length+' / '+tracks.length+'）</button></div>':'';
  const rows=shown.map((t,i) => `<div ${sortable?'data-sort-track="'+t.id+'"':''} ${picked?'data-local-batch-row':''} data-track-row="${t.id}" data-index="${i+1}" class="track-row ${state.current?.id === t.id ? 'current' : ''}"><div class="track-number">${picked?`<input class="batch-check" type="checkbox" data-local-track value="${t.id}" aria-label="选择 ${esc(t.title)}" ${picked.has(t.id)?'checked':''}>`:`<button class="icon-btn" ${sortable?'data-drag-handle title="按住拖动排序，也可按 Alt + ↑/↓"':''} data-play="${t.id}" aria-label="播放 ${esc(t.title)}">${state.current?.id===t.id?icon('music'):String(i+1).padStart(2,'0')}</button>`}</div><button class="track-title" ${picked?'aria-label="选择 '+esc(t.title)+'"':'data-play="'+t.id+'"'}><span class="art art-${color(t)}">${artContent(t,true)}</span><span class="meta"><strong>${esc(t.title)}</strong><small>${esc(t.artist || '未知歌手')}${t.hasLyrics ? ' · LRC' : ''} · ${t.online?(platformLabel[t.source]||'在线歌曲'):'本地歌曲'}${roundStatus(t.id,seen)}</small></span></button><span class="track-album">${esc(t.album || (t.online?'在线音乐':'本地音乐'))}</span><span class="format">${t.cueStart!=null?'CUE · ':''}${esc(t.ext.slice(1))}</span><div class="track-actions"><button class="icon-btn favorite-row ${t.favorite ? 'selected' : ''}" data-favorite="${t.id}" aria-label="${t.favorite ? '取消喜欢' : '喜欢'} ${esc(t.title)}">${icon('heart')}</button><button class="icon-btn" data-menu="${t.id}" aria-label="更多操作 ${esc(t.title)}">${icon('more')}</button></div></div>`).join('');
  if(stickyHeader){
    return html + trackTableHead(picked) + '</div>' + '<div class="track-table after-sticky-head"'+(sortable?' data-sort-playlist="'+sortView+'"':'')+'>' + rows + '</div>' + more;
  }
  return html + '<div class="track-table"'+(sortable?' data-sort-playlist="'+sortView+'"':'')+'>'+trackTableHead(picked) + rows + '</div>' + more;
}
async function devicesView() {
  const [network, data] = await Promise.all([api('/network'),api('/devices')]);
  let html = intro('音乐没有距离。','同一个账号，把手机里的原文件带到电脑。','CONNECTED TO YOU');
  html += `<section class="panel"><div class="eyebrow">LOCAL NETWORK TRANSFER</div><h2>${network.enabled ? '已开启手机连接' : '让手机和电脑，听同一份喜欢。'}</h2><p>${state.user.guest ? '请先绑定邮箱账号，再在手机上登录同一个账号。' : '手机与电脑连接同一个 Wi-Fi。在电脑上开启连接后，用手机浏览器访问下方地址，登录同一个邮箱账号，然后选择已有音乐文件上传。'}</p>${network.urls.map(url=>`<code>${esc(url)}</code>`).join('')}${network.enabled && !network.urls.length ? '<p>未找到局域网地址，请检查 Wi-Fi 连接。</p>' : ''}<div class="network-actions">${state.user.guest ? '<button class="primary" data-action="account">绑定邮箱账号</button>' : network.local ? `<button class="primary" data-action="network" data-enabled="${!network.enabled}">${icon('devices')}${network.enabled ? '关闭手机连接' : '开启同 Wi-Fi 连接'}</button>` : '<button class="primary" data-action="import">'+icon('upload')+'从手机选择音乐</button>'}<button class="secondary" data-action="refresh">${icon('refresh')}刷新音乐库</button></div><p class="auth-note">这是局域网原型：连接只在本次运行期间生效。使用 HTTP，请仅在可信网络使用，勿将端口开放到互联网。当前手机通过浏览器传输，尚不是安卓或 iPhone 独立安装版。</p></section>`;
  html += `<section class="panel"><h2>已登录的设备</h2><p>移除设备后，它需要重新登录才能访问音乐。</p>${data.devices.map(d=>`<div class="device-row">${icon('devices')}<div><strong>${esc(d.label)}</strong><small>最近使用 ${new Date(d.seen).toLocaleString('zh-CN')}</small></div>${d.current ? '<span class="badge">当前设备</span>' : `<button class="icon-btn" data-revoke="${d.id}" aria-label="移除设备">${icon('logout')}</button>`}</div>`).join('')}</section>`;
  return html;
}
async function settingsView() {
  const [stats,libraries,onlineStatus]=await Promise.all([
    api('/stats'),
    api('/local-libraries').catch(()=>({libraries:[]})),
    api('/online/status').catch(()=>({folder:''}))
  ]);
  const librarySettings=libraries.libraries.length>1?`<section class="panel"><h2>本机游客音乐库</h2><p>各音乐库独立保存，切换不会合并或删除歌曲。</p><select id="local-library">${libraries.libraries.map((library,index)=>`<option value="${esc(library.id)}" ${library.id===libraries.current?'selected':''}>音乐库 ${index+1} · ${library.songs} 首</option>`).join('')}</select></section>`:'';
  const onlineSettings=`<section class="panel"><h2>在线音乐</h2><p>在线歌曲在首页展示。搜索会发送关键词至所选平台，歌曲能否播放取决于音源与音频服务器的返回结果。</p><p>下载完成后加入本地音乐库，可在搜索结果中区分。</p><button class="secondary" data-online-folder>选择下载文件夹</button><p class="online-folder">${esc(onlineStatus.folder)}</p><label><input id="ask-download" type="checkbox" ${onlineStatus.askDownload?'checked':''}> 每次下载前选择文件夹</label><p>未完成的下载文件暂存在下方目录，任务完成或失败后自动清理。</p><button class="secondary" data-online-cache-folder>选择下载缓存文件夹</button><p class="download-cache-folder">${esc(onlineStatus.cacheFolder)}</p></section>`;
  return onlineSettings + librarySettings + `<section class="panel"><div class="eyebrow">FOREGROUND / BACKGROUND</div><h2>立体交互与后台播放</h2><div class="settings-row"><div><strong>${mobile?'手机轻量界面':'立体交互'}</strong><p>${mobile?'手机不启用立体效果，保留播放、歌词与音乐库。':'卡片随鼠标轻倾、封面透视、立体按钮和滚动歌词舞台。偏好自动记住。'}</p></div><button class="switch" id="effects-toggle" role="switch" aria-label="立体交互" aria-checked="${state.effects}" ${mobile?'disabled':''}></button></div><div class="settings-row"><div><strong>最小化 / 关闭窗口</strong><p>${stats.native?'收起到托盘后释放视觉界面、保留音频；返回时恢复当前画面。关闭时按你的选择询问、后台播放或完全退出。双击托盘图标或再次启动即可恢复。':'当前通过普通浏览器播放；完全关闭页面会停止声音。请用 Windows 版 Earloom.exe 启动，启用独立后台播放。'}</p></div><select data-pref="visual.minimized" aria-label="最小化后性能模式"><option value="auto">自动节能（默认）</option><option value="normal">正常模式</option><option value="high">高性能模式</option><option value="lowest">最低占用模式</option></select></div><div class="settings-row"><div><strong>窗口仍开着，但切到其他软件</strong><p>切到其他应用时轻度降低动画刷新，保留画面和音乐；切回恢复完整效果。点最小化后深度释放视觉内容，任务栏窗口保留，音乐继续。</p></div><select data-pref="visual.inactive" aria-label="切到其他软件的性能模式"><option value="auto">自动节能（默认）</option><option value="normal">正常模式</option><option value="high">高性能模式</option><option value="lowest">最低占用模式</option></select></div></section>${settingsMemory(stats)}<section class="panel"><h2>本地歌词校准</h2><p>本地校准可从歌词舞台或专注聆听手动运行。返回普通播放会停止未完成任务，已完成的校准结果会保留；音乐不会上传。</p><button class="secondary" data-action="analyse-current">重新检查当前歌曲</button><button class="secondary" data-action="stop-analysis">停止当前校准</button><output id="analysis-status">${esc(state.analysisStatus||'等待播放歌曲')}</output></section><section class="panel"><h2>专注聆听</h2><p>点击播放页「专注聆听」进入柔光点阵与逐字歌词，Esc 返回封面。普通播放页会直接显示歌词，不会自动切换模式。</p><select id="focus-preference"><option value="on">音乐律动与文字光晕</option><option value="off">轻量静态背景</option></select></section><section class="panel"><h2>关闭窗口时</h2><p>后台播放会继续，完全退出会停止音乐。</p><select id="close-preference"><option value="ask">每次询问</option><option value="background">收起到托盘，继续播放</option><option value="quit">完全退出程序</option></select></section><section class="panel"><h2>缓存管理</h2><p>清理界面图片、脚本和绘图缓存。保留账号登录、歌曲文件、歌词、封面、歌单、收藏与播放记录。</p><button class="secondary" data-action="clear-cache" ${!nativeWindowBridge?'disabled':''}>一键清除缓存</button></section><section class="panel"><h2>退出与恢复</h2><p>最小化后释放视觉界面，音乐继续；右上角 × 默认询问关闭方式，可以记住选择，也可在上方重新修改。正在导入文件时请先等待完成再收起。</p>${audio.native?'<button class="secondary" id="background-settings">'+icon('down')+'收起界面，继续播放</button>':''}</section><section class="panel"><h2>关于当前版本</h2><p>Earloom 1.1.1 · Windows 统一桌面程序，服务、音频和界面由 Earloom.exe 管理。手机仍为轻量浏览器传输页，独立安装包和自动双向同步尚未完成。</p><p>QQ 授权、邮箱验证与找回、更多平台的歌词、在线歌手照片与完整 3D 场景仍待开发。本版立体感主要通过轻量透视与变换实现，并不包含 Mineradio 的全部视觉功能。</p><div class="settings-row"><div><strong>反馈与更新</strong><p>报错时请附上 error_log.txt 最后 20 行；程序目录下可直接打开该文件夹。</p></div><div class="about-actions"><button class="secondary" data-action="about-update">检查更新</button><button class="secondary" data-action="about-issue">问题反馈</button><button class="secondary" data-action="about-repo">开源仓库</button><button class="secondary" data-action="about-log">打开日志目录</button></div></div></section>`;
}
function settingsMemory(stats){
  return `<section class="panel" data-settings-memory data-pref-section="visual"><div class="section-heading"><h2>本应用内存</h2><button class="icon-btn" data-action="refresh-settings-memory" aria-label="刷新内存统计">${icon('refresh')}</button></div><div class="performance-cards"><div class="performance-card"><strong>${stats.serviceMB} MB</strong><span>主程序与音乐库</span></div><div class="performance-card"><strong>${stats.audioMB} MB</strong><span>应用内音频播放</span></div><div class="performance-card"><strong>${stats.interfaceMB} MB</strong><span>界面与辅助 · ${stats.uiProcesses} 个进程</span></div></div><p>当前全部进程工作集合计约 <b>${stats.totalMB} MB</b>，占物理内存 <b>${stats.ramPercent}%</b>（本机共 ${stats.ramTotalMB} MB）。${esc(stats.note)}。统计为按需采样，界面进程数据最多延迟数秒。</p><p class="performance-note">这是当前机器、当前内容的测量，不是固定上限。尚未在大型游戏负载下验收，也未与酷狗或网易云进行同条件比较。</p></section>`;
}
async function mountSettings(host,html,navigation){
  host.innerHTML=`${navigation?'':intro('设置','','')}<section class="panel"><h2>启动与进入</h2><div class="settings-row"><div><strong>开场结束后</strong><p>手动进入会停留在标志页，等你点击后再逐步展开主界面。更改后下次打开生效。</p></div><select id="intro-mode" class="intro-mode-select" aria-label="启动进入方式"><option value="manual">由我点击进入</option><option value="auto">自动进入主界面</option></select></div></section>${html}`;
  host.querySelector('#intro-mode').value=localStorage.getItem('minelink-intro-mode')||'manual';
  host.querySelector('#focus-preference').value=localStorage.getItem('minelink-focus-motion-v2')||'on';
  const closePreference=host.querySelector('#close-preference');
  const syncClose=nativeWindowBridge?.preference({action:'get'}).then(value=>{
    if(!closePreference.isConnected)return;
    closePreference.value=value;
    document.dispatchEvent(new Event('minelink-selects'));
  }).catch(error=>{if(closePreference.isConnected)toast(error.message);});
  await Promise.all([preferences.enhance(host,navigation),syncClose]);
}

let settingsRequest=0;
async function openSettings(tab){
  if(tab)preferences.showTab(tab);
  if(settingsDialog.open){
    if(!settingsContent.querySelector('[data-settings-retry]'))return;
  }else{
    clearSettings();
    searchAssist.close();
    settingsDialog.showModal();
    settingsVeil.hidden=false;
  }
  const request=++settingsRequest;
  settingsContent.setAttribute('aria-busy','true');
  settingsContent.innerHTML='<p class="settings-loading" role="status">正在加载设置…</p>';
  try{
    const html=await settingsView();
    if(!settingsDialog.open||request!==settingsRequest)return;
    await mountSettings(settingsContent,html,settingsNavigation);
  }catch(error){
    if(!settingsDialog.open||request!==settingsRequest)return;
    preferences.unmount(settingsContent);
    settingsNavigation.replaceChildren();
    settingsContent.innerHTML=`<div class="settings-loading"><p role="alert">${esc(error.message)}</p><button class="secondary" type="button" data-settings-retry>重试</button></div>`;
  }finally{
    if(request===settingsRequest)settingsContent.setAttribute('aria-busy','false');
  }
}
let pressOnSettingsBackdrop=false;
settingsDialog.addEventListener('pointerdown',event=>{
  pressOnSettingsBackdrop=event.target===settingsDialog;
});
settingsDialog.addEventListener('click',event=>{
  if(event.target.closest('[data-settings-retry]'))return void openSettings();
  if(event.target===settingsDialog&&pressOnSettingsBackdrop)settingsDialog.close();
});
function clearSettings(){
  ++settingsRequest;
  pressOnSettingsBackdrop=false;
  settingsVeil.hidden=true;
  preferences.unmount(settingsContent);
  settingsNavigation.replaceChildren();
  settingsContent.replaceChildren();
  settingsContent.scrollTop=0;
  settingsContent.setAttribute('aria-busy','false');
  if(settingsDialog.contains($('#toast'))){
    $('#toast').hidden=true;
    document.body.append($('#toast'));
  }
}
settingsDialog.addEventListener('close',()=>{if(!settingsDialog.open)clearSettings();});

const navigationHistory=createNavigationHistory();let navigatingBack=false,navigationVersion=0,discoveryBoundary=0,searchOrigin=null,searchJourney=false;
function navigationSnapshot(){return{view:state.view,discoveryBoundary,query:$('#search').value,scroll:document.querySelector('main').scrollTop,windowScroll:window.scrollY,settingsTab:mobile?document.querySelector('[data-pref-tab][aria-selected="true"]')?.dataset.prefTab:undefined,discovery:discovery.snapshot()};}
let renderVersion = 0;
let libraryStickyFrame = 0;
function syncLibrarySticky(){
  const header=document.querySelector('.library-sticky');
  if(!header)return;
  const main=document.querySelector('main');
  const pinned=main&&header.getBoundingClientRect().top<=main.getBoundingClientRect().top+1;
  header.classList.toggle('is-stuck',pinned);
  // 吸附时歌曲行的顶部先做一段渐变消失，再用列头下方的背景模糊带衔接；
  // 不再用一条硬裁切线把行内容直接切掉，也不会铺新底色。
  const table=header.nextElementSibling;
  if(table?.classList.contains('track-table')){
    const head=header.querySelector('.track-head');
    const headHeight=head?Math.round(head.getBoundingClientRect().height):0;
    const hidden=pinned?Math.max(0,Math.round(header.getBoundingClientRect().bottom-headHeight-table.getBoundingClientRect().top)):0;
    if(hidden>1){
      const fadeEnd=hidden+Math.max(18,headHeight);
      const fade=`linear-gradient(to bottom,transparent ${hidden}px,rgba(0,0,0,.28) ${hidden+Math.max(6,Math.round(headHeight*.34))}px,rgba(0,0,0,.72) ${hidden+Math.max(12,Math.round(headHeight*.7))}px,#000 ${fadeEnd}px)`;
      table.style.clipPath=`inset(${hidden}px 0 0 0)`;
      table.style.maskImage=fade;table.style.webkitMaskImage=fade;
    }else{
      table.style.clipPath='';table.style.maskImage='';table.style.webkitMaskImage='';
    }
  }
}
const appScroller=document.querySelector('main');
appScroller?.addEventListener('scroll',()=>{
  if(libraryStickyFrame)return;
  libraryStickyFrame=requestAnimationFrame(()=>{libraryStickyFrame=0;syncLibrarySticky();});
},{passive:true});
function stopCoverVideos(){
  for(const video of document.querySelectorAll('video.cover-video')){
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}
document.addEventListener('visibilitychange',()=>{
  for(const video of document.querySelectorAll('video.cover-video')){
    if(document.hidden)video.pause();
    else video.play().catch(()=>{});
  }
});
async function render({waitDiscovery=false}={}) {
  const version = ++renderVersion;downloads.stop();
  $('#breadcrumb').textContent = titleForView();
  document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('active',el.dataset.view === state.view));
  let html;
  if (state.view === 'downloads') html=downloads.view();
  else if (state.view === 'devices') html = await devicesView();
  else if (state.view === 'settings') html=await settingsView();
  else if (state.view === 'home') html = $('#search').value.trim()?libraryView()+'<section id="online-discovery" aria-label="在线音乐"></section>':'<section id="online-discovery" aria-label="在线音乐"></section>'+playlistCards()+'<details class="local-home-panel" open><summary>我的本地音乐空间</summary>'+homeView()+'</details>';
  else html = libraryView();
  if (version !== renderVersion) return;
  discovery.stop();document.body.dataset.mainView=state.view;
  const viewContent=$('#view-content');
  if(state.view==='settings'){stopCoverVideos();await mountSettings(viewContent,html);}
  else{
    preferences.unmount(viewContent);
    stopCoverVideos();
    viewContent.innerHTML=html;
  }
  if(version!==renderVersion)return;
  if(state.view==='downloads'){
    downloads.mount();
    const button=document.createElement('button');
    button.className='secondary';button.textContent='批次进度';button.onclick=discovery.batchProgress;
    $('#download-history .section-heading')?.append(button);
  }
  const toolbar=$('#view-content .toolbar');
  if(toolbar){
    const mode=document.createElement('button');mode.type='button';mode.className='mode-button';
    mode.dataset.modeCycle='';mode.dataset.action='cycle-mode';toolbar.firstElementChild.after(mode);
  }
  updateModeUI();if(state.view==='home'){const task=discovery.mount($('#search').value.trim());if(waitDiscovery)await task;}
  refreshBatchRows();
  requestAnimationFrame(syncLibrarySticky);
  scheduleMemoryTrim();
}
async function navigate(view,{record=true,restore,source}={}) {
  if(view==='settings'&&!mobile)return openSettings();
  const previous=source?.closest('.sidebar')&&document.querySelector('.sidebar .nav-item.active')?.getBoundingClientRect();
  const navigationToken=++navigationVersion;navigationHistory.scope(state.user?.id);if(record&&(view!==state.view||$('#search').value))navigationHistory.push(navigationSnapshot());searchOrigin=null;searchJourney=false;
  if(localStorage.getItem('minelink-apple-active')==='1'){const result=await api('/apple/jobs');await refresh(false);if(!result.jobs.some(j=>j.state==='running'))localStorage.removeItem('minelink-apple-active');}
  searchAssist.close();closeListeningScene();
  displayCovers.begin();
  if (!['home','library','favorites','devices','settings','downloads'].includes(view)) {
    if(view.startsWith('online:')){
      const parts=view.split(':');
      const source=parts[1],onlineId=parts.slice(2).join(':');
      const data=await api('/online/playlists/'+source+'/'+onlineId+'?page=1');
      rememberOnline(data.tracks);
      state.playlistIds=data.tracks.map(t=>t.id);
    } else if(view.startsWith('account:')){
      const parts=view.split(':');
      const source=parts[1],onlineId=parts.slice(2).join(':');
      let data;
      if(source==='qishui')data=await api('/online/qishui/account/playlist?id='+onlineId+'&page=1');
      else if(source==='wy'||source==='kg'||source==='tx')data=await api('/online/account-playlists/'+source+'/'+onlineId+'?page=1');
      else throw new Error('此平台歌单正在补全，请稍后再试');
      rememberOnline(data.tracks);
      state.playlistIds=data.tracks.map(t=>t.id);
      const ap=state.accountPlaylists.find(p=>p.id===view);
      if(ap){
        const covers=(data.tracks||[]).filter(t=>t&&t.image).slice(0,16).map(t=>({id:t.id,cover:t.image}));
        if(covers.length){ap.albumCovers=covers;renderPlaylistNav();}
      }
    } else {
      state.playlistIds = (await api('/playlists/'+view)).ids;
    }
  }
  if(navigationToken!==navigationVersion)return;
  const changed=view!==state.view;
  state.view = view;discoveryBoundary=restore?(restore.discoveryBoundary||0):discovery.historyDepth(); $('#search').value = restore?.query||'';if(restore?.discovery)discovery.restore(restore.discovery);if(restore?.settingsTab)localStorage.setItem('minelink-settings-tab',restore.settingsTab);await render({waitDiscovery:Boolean(restore)});if(navigationToken!==navigationVersion)return;if(restore?.settingsTab)document.querySelector('[data-pref-tab="'+restore.settingsTab+'"]')?.click();document.querySelector('main').scrollTo({top:restore?.scroll||0,behavior:'instant'});window.scrollTo({top:restore?.windowScroll||0,behavior:'instant'});
  renderPlaylistNav();
  if(changed){if(source)pushNavigation($('#view-content'),source.isConnected?source:document.querySelector('.sidebar .nav-item.active'),previous);else glassTransition($('#view-content'));}
  localStorage.setItem('minelink-view-'+state.user.id,view);
}
function updateNow() {
  const t = state.current;
  $('#now-title').textContent = t?.title || '让音乐开始'; $('#now-artist').textContent = t ? t.artist || '本地音乐' : '导入你的第一首歌';
  $('#now-art').className = `now-art art art-${color(t)}`;
  $('#now-favorite').classList.toggle('selected',Boolean(t?.favorite));
  $('#stage-art').className = `stage-art art art-${color(t)}`;
  stageTransport.title(t?.title||'\u8ba9\u97f3\u4e50\u5f00\u59cb'); $('#stage-title').textContent = t?.title || '让音乐开始'; $('#stage-artist').textContent = t?.artist || '属于你的音乐空间';
  watchCurrentArtwork();
  setArt($('#now-art'),t,true);
  if($('#lyrics-dialog').open){
    const stageArt=$('#stage-art');
    if(stageArt.dataset.cover!==artworkKey(t))clearStageArtwork();
    setArt(stageArt,t,false);
  }
  updateStageAnalysis();
  updateListeningScene();
  updateHomeHero();
  syncTrackRowHighlight();
}
function updateListeningScene(){
  if($('#listening-scene').hidden)return;
  const track=state.current,image=$('#scene-art-image');
  $('#scene-title').textContent=track?.title||'让音乐开始';$('#scene-artist').textContent=track?.artist||'本地音乐';
  const key=artworkKey(track)||track?.id||'';
  if(image.dataset.track!==key){
    image.dataset.track=key;image.replaceChildren();
    if(!hasArtwork(track))image.innerHTML=icon('music');
  }
  mountArtwork(image,track,false,{className:'scene-continuous-cover'});
  const ids=state.queue.length?state.queue:state.tracks.map(t=>t.id);
  const selected=Math.max(0,ids.indexOf(track?.id));
  const cards=ids.slice(Math.max(0,selected-1),Math.min(ids.length,selected+3)).map(id=>state.tracks.find(t=>t.id===id)||remoteTracks.get(id)).filter(Boolean);
  $('#scene-shelves').innerHTML='<div class="shelf-heading">正在播放 · 滚轮切歌</div>'+cards.map((t,i)=>`<button class="scene-shelf ${t.id===track?.id?'shelf-current':''}" style="--shelf:${i}" data-play="${t.id}" aria-label="播放 ${esc(t.title)}"><span class="scene-shelf-art art">${artContent(t,true)}</span><span><small>${t.id===track?.id?'正在播放':'点击播放'}</small><strong>${esc(t.title)}</strong><em>${esc(t.artist||'本地音乐')}</em></span><span class="shelf-play">▶</span></button>`).join('');
  $('#scene-art').dataset.title=track?.title||'';

}
let roamingGeneration=0,roamingStage=null,roamingOpen=false;
nativeWindowBridge?.addEventListener('message',event=>{if(roamingStage&&event.data?.type==='spectrum')window.dispatchEvent(new MessageEvent('minelink-roaming-spectrum',{data:event.data}));});
window.addEventListener('pagehide',stopRoaming);
function stopRoaming(){
  if(!roamingOpen)return;
  roamingOpen=false;
  roamingGeneration++;
  if(roamingStage){roamingStage.destroy();roamingStage=null;}
  nativeWindowBridge?.postMessage('roaming-off');
}
function openListeningScene(transitionFrom){
  if(!state.current)return;
  document.dispatchEvent(new Event('minelink-focus-exit'));
  $('#listening-scene').hidden=false;document.body.classList.add('scene-mode');updateListeningScene();
  setQueueOpen(false);
  if(!roamingOpen){
    roamingOpen=true;
    const ticket=++roamingGeneration;
    nativeWindowBridge?.postMessage('roaming-on');
    import('/record-roaming.mjs').then(({mountRecordRoaming})=>{
      if(ticket!==roamingGeneration||$('#listening-scene').hidden)return;
      roamingStage=mountRecordRoaming($('#listening-scene'),()=>({track:state.current,lyrics:state.lyrics,lyricDetails:currentLyricDetails,time:lyricClock(),duration:audio.duration,paused:audio.paused}),time=>{audio.currentTime=Math.max(0,time-lyricOffset());},{
        action:key=>document.getElementById(key==='volume'?'volume-button':key)?.click(),
        volume:value=>{const slider=$('#volume');slider.value=value;slider.dispatchEvent(new Event('input',{bubbles:true}));},
        icon,
        getVolume:()=>Number($('#volume').value),
        isMuted:()=>audio.muted||audio.volume===0,
      });
      updateModeUI();
      if(transitionFrom)glassTransition($('#listening-scene'),transitionFrom,$('.roaming-song-art'));
    }).catch(error=>{if(ticket===roamingGeneration)toast(error.message);});
  }
  
  if(state.user)localStorage.setItem('minelink-surface-'+state.user.id,'scene');
}
function closeListeningScene(){
  stopRoaming();
  $('#listening-scene').hidden=true;document.body.classList.remove('scene-mode');setQueueOpen(false);
  document.dispatchEvent(new Event('minelink-focus-exit'));
  if(state.user)localStorage.setItem('minelink-surface-'+state.user.id,'home');
}
function updatePlay() {
  const playing = !audio.paused;
  themeBackground.setMusicPlaying(playing);
  for (const button of [$('#play'), $('#stage-toggle')]) {
    const label = playing ? '暂停' : '播放';
    if (button.getAttribute('aria-label') === label) continue;
    button.innerHTML = icon(playing ? 'pause' : 'play');
    button.setAttribute('aria-label',label);
  }
  document.body.classList.toggle('playing',playing);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}
async function playId(id, queue, {showScene=false,restart=false,fromQueue=false,skipRound=false,resetRound=false}={}) {
  const track = state.tracks.find(t=>t.id === id)||remoteTracks.get(id); if (!track) return;
  let selection=queue?.length?queue:state.queue.includes(id)?state.queue:visibleTracks().map(t=>t.id);
  if(!selection.includes(id))selection=state.tracks.map(t=>t.id);
  if(!fromQueue&&!audio.native&&strictRound()&&(id!==state.current?.id||restart)&&browserSeen.has(id))
    checkRoundSelection([...state.queue,...selection].filter(key=>state.tracks.some(t=>t.id===key)||remoteTracks.has(key)),browserSeen,id);
  if (state.current?.id === id&&!restart) return togglePlay();
  if(audio.native){
    const fresh=await audio.command({action:'load',trackId:id,queue:selection.slice(0,2000),shuffle:state.shuffle,repeat:state.repeat,volume:audio.muted?0:audio.volume,skipRoundCheck:skipRound,resetRound});
    audio.consume(fresh);
    if(showScene&&!$('#lyrics-dialog').open)openListeningScene();
    return;
  }
  state.queue=selection;
  state.current = track; state.motionProfile=null; state.lyricIndex = -1; state.lyrics = []; state.lyricText = ''; updateNow(); renderLyrics();
  if(showScene&&!$('#lyrics-dialog').open)openListeningScene();
  if(!audio.native&&noRepeat)browserSeen.add(id);
  localStorage.setItem('minelink-current-'+state.user.id,id);
  audio.src = (track.online?'/api/online/tracks/':'/api/tracks/')+id+'/audio';
  const promise = audio.play().catch(e=>{ if (e.name !== 'AbortError') toast('无法播放这首歌：文件编码可能不受当前系统支持'); });
  if ('mediaSession' in navigator && 'MediaMetadata' in window) navigator.mediaSession.metadata = new MediaMetadata({title:track.title,artist:track.artist || '本地音乐',album:track.album || 'Earloom'});
  const lyrics = await api(track.online?'/online/tracks/'+id+'/lyrics':localLyricEndpoint(id)).catch(()=>({lyrics:''}));
  if (state.current?.id === id) { watchRecognition(id,track.online,lyrics.recognition);applyTrackLyrics(lyrics,track.online); renderLyrics(); }
  await promise; renderQueue();
  syncTrackRowHighlight();updateHomeHero();
}
function localLyricEndpoint(id){
  const preserve=Number(localStorage.getItem('minelink-lyric-offset-'+id)||0)!==0;
  return '/tracks/'+id+'/lyrics'+(preserve?'?preserve=1':'');
}
function applyTrackLyrics(data,online){
 state.lyricText=data.lyrics;
 state.lyrics=playbackLyrics(data,online);
 state.motionProfile=data.motion;
 if(online)return;
 const precision=data.matching?.precision;
 const label={line:'行级歌词 · 逐字进度为估算',partial:'部分句子已有逐字时间',word:'逐字歌词',missing:'暂无可确认的本地歌词'}[precision]||'';
 state.analysisStatus=label;
 $('#stage-analysis-status').textContent=label;
 if(data.pendingAlignment&&state.current)watchAnalysis(state.current.id);
}
async function refreshLocalLyrics(id,retry=false){
  const version=adoptVersion;
  const data=await api(localLyricEndpoint(id),retry?{method:'POST'}:undefined);
  if(state.current?.id===id&&version===adoptVersion){
    if(state.lyricText!==data.lyrics||data.lines||data.pendingAlignment){
      applyTrackLyrics(data,false);renderLyrics();
    }
  }
  if(retry){
    const {status,precision}=data.matching;
    const label={word:'逐字时间',partial:'部分逐字时间',line:'行级时间',untimed:'无时间的歌词',missing:'无可用歌词'}[precision];
    const source={manual:'手动选择',sidecar:'本地配套文件','local-aligned':'本地配套逐字歌词','online-aligned':'已核对录音信息与整曲行时间',embedded:'音频内嵌',companion:'已导入的配套歌词','online-exact':'按音频文件匹配',stored:'已有歌词',ambiguous:'本地歌词版本存在歧义',unreadable:'本地歌词无法读取',unverified:'在线录音版本尚未确认','metadata-missing':'缺少录音识别信息'}[status];
    toast([source,label].filter(Boolean).join(' · '));
  }
}
async function togglePlay() {
  if (!state.current) { const tracks = visibleTracks(); if (tracks.length) return playId(tracks[0].id,tracks.map(t=>t.id)); return toast('先导入一首音乐，再开始播放'); }
  if (audio.paused) { try {
    if(!audio.native&&audio.ended&&strictRound()){
      checkRoundSelection(state.queue.filter(key=>state.tracks.some(t=>t.id===key)||remoteTracks.has(key)),browserSeen,state.current.id);
      browserSeen.add(state.current.id);
      syncRoundStatus();
    }
    await audio.play();
  } catch(error) { toast(error.status===409?error.message:'无法播放，请检查音频文件格式'); } } else await audio.pause();
}
async function next(direction = 1, auto = false) {
  if(audio.native){audio.consume(await audio.command({action:direction<0?'previous':'next'}));return;}
  const queue = state.queue.filter(id=>state.tracks.some(t=>t.id === id)||remoteTracks.has(id));
  if (!queue.length) return;
  const id=nextQueueTrack(queue,browserSeen,state.current?.id,{shuffle:state.shuffle,repeat:state.repeat,direction,auto,noRepeat});
  if(id===null){updatePlay();return;}
  if (id === state.current?.id) { if(noRepeat)browserSeen.add(id);audio.currentTime = 0; await audio.play();syncRoundStatus(); } else await playId(id,queue,{showScene:false,fromQueue:true});
}
async function removeFromQueue(id){
  if(audio.native){
    const fresh=await audio.command({action:'remove',trackId:id});
    audio.consume(fresh);
    state.queue=fresh.queue||state.queue;
    renderQueue();
    toast('已从队列移除');
    return;
  }
  if(!state.queue.length)state.queue=state.tracks.map(t=>t.id);
  const wasCurrent=state.current?.id===id;
  state.queue=state.queue.filter(x=>x!==id);
  if(wasCurrent){
    const queue=state.queue.filter(x=>state.tracks.some(t=>t.id===x)||remoteTracks.has(x));
    if(queue.length){
      const nid=nextQueueTrack(queue,browserSeen,id,{shuffle:state.shuffle,repeat:state.repeat,direction:1,auto:false,noRepeat});
      if(nid===null){updatePlay();renderQueue();toast('已从队列移除');return;}
      await playId(nid,queue,{showScene:false,fromQueue:true});
      toast('已从队列移除');
      return;
    }
    audio.pause();audio.removeAttribute('src');audio.load();state.current=null;state.lyrics=[];state.lyricText='';renderLyrics();updateNow();
  }
  renderQueue();
  toast('已从队列移除');
}
async function favorite(id) {
  const t = state.tracks.find(t=>t.id === id)||remoteTracks.get(id); if (!t) return;
  if(t.online){const fresh=await post('/online/tracks/'+id+'/favorite');rememberOnline([fresh]);await discovery.mount($('#search').value.trim());if(state.current?.id===id){state.current=fresh;updateNow();animateFavorite($('#now-favorite'),fresh.favorite);}for(const button of document.querySelectorAll('[data-online-like="'+CSS.escape(id)+'"]')){button.classList.toggle('selected',fresh.favorite);button.setAttribute('aria-pressed',String(fresh.favorite));animateFavorite(button,fresh.favorite);}return;}
  const selected=!t.favorite;
  await api('/tracks/'+id,{method:'PATCH',body:JSON.stringify({favorite:selected})});
  t.favorite=selected;
  if(state.current?.id===id){state.current.favorite=selected;updateNow();animateFavorite($('#now-favorite'),selected);}
  for(const button of document.querySelectorAll('[data-favorite="'+CSS.escape(id)+'"]')){
   button.classList.toggle('selected',selected);
   button.setAttribute('aria-label',(selected?'取消喜欢 ':'喜欢 ')+t.title);
   animateFavorite(button,selected);
  }
  if(state.view==='favorites'||state.view==='home'){
   const view=state.view;
   setTimeout(()=>{if(state.view===view)guarded(()=>render());},180);
  }
}
function showDialog(id) { const d = $('#'+id); if (!d.open) d.showModal(); }
function accountDialog(mode = 'platforms') {
  if(mode==='platforms'){showDialog('account-dialog');void platformAccounts.mount();return;}
  if (state.user && !state.user.guest) {
    $('#account-body').innerHTML = `<div class="account-detail"><strong>${esc(state.user.name)}</strong><small>${esc(state.user.email)}</small><small>独立账号 · 音乐资料仅当前账号可见</small></div><p class="auth-note">邮箱是这台电脑本地服务的账号标识，尚未提供验证码和密码找回。请记好密码。</p><button class="secondary full-width" id="logout">${icon('logout')}退出当前账号</button>`;
  } else {
    $('#account-body').innerHTML = `<div class="auth-tabs"><button data-auth-tab="register" class="${mode === 'register' ? 'active' : ''}">注册账号</button><button data-auth-tab="login" class="${mode === 'login' ? 'active' : ''}">已有账号</button></div><form id="auth-form" data-mode="${mode}">${mode === 'register' ? '<label class="form-field"><span>你的称呼</span><input name="name" type="text" autocomplete="nickname" maxlength="32" placeholder="怎么称呼你"></label>' : ''}<label class="form-field"><span>邮箱</span><input name="email" type="email" required autocomplete="email" maxlength="254" placeholder="you@example.com"></label><label class="form-field"><span>密码 · 至少 10 个字符</span><input name="password" type="password" required minlength="10" maxlength="128" autocomplete="${mode === 'register' ? 'new-password' : 'current-password'}" placeholder="输入你的密码"></label><div class="form-error" id="auth-error" role="alert"></div><button class="primary full-width" type="submit">${mode === 'register' ? '创建独立账号，保留我的音乐' : '登录我的音乐空间'}${icon('arrow')}</button></form><p class="auth-note">${mode === 'register' ? '同一邮箱只能注册一次。当前游客资料会保留在新账号中。' : '登录后显示该账号的音乐库；当前游客资料保留在原游客账号中。'} 本地原型暂不验证邮箱或提供密码找回。</p><div class="divider">其他方式</div><button class="secondary full-width" id="qq-info">QQ 登录接入说明</button><button class="text-button full-width" data-close="account-dialog">继续游客使用</button>`;
  }
  $('#account-body').insertAdjacentHTML('afterbegin','<button type="button" class="secondary" data-auth-tab="platforms">← 平台账号</button>');
  showDialog('account-dialog');
}
function simple(title, content) { $('#simple-body').innerHTML = `<div class="eyebrow">YOUR MUSIC SPACE</div><h2>${esc(title)}</h2>${content}`; showDialog('simple-dialog'); }
function createPlaylistDialog() { simple('为心情，起个名字。','<form id="playlist-form"><label class="form-field"><span>歌单名称</span><input name="name" type="text" maxlength="50" required placeholder="例如：夜晚的慢镜头"></label><div class="form-error" id="playlist-error"></div><button class="primary full-width">创建歌单</button></form>'); }
function downloadMenu(job,hasPath){
 const id=esc(job.localTrackId||''),record=esc(job.id);
 const library=id?'<button class="secondary" data-menu-play="'+id+'">立即播放</button><button class="secondary" data-menu-next="'+id+'">下一首播放</button><button class="secondary" data-add-playlist="'+id+'">添加到歌单</button>':'';
 const reveal=hasPath?'<button class="secondary" '+(id?'data-reveal-track="'+id+'"':'data-reveal-download="'+record+'"')+'>打开文件所在目录</button>':'';
 simple(job.title||'下载记录','<p class="muted">'+esc([job.artist,job.album,job.audioDuration>0?time(job.audioDuration):''].filter(Boolean).join(' · '))+'</p><div class="menu-actions history-menu">'+library+'<button class="secondary" data-history-share="'+esc([job.title,job.artist,job.album].filter(Boolean).join(' · '))+'">分享歌曲</button>'+reveal+'<button class="secondary danger" data-history-delete="'+record+'">从列表删除…</button></div>');
}
function trackMenu(id) {
  const t = state.tracks.find(t=>t.id === id)||remoteTracks.get(id); if (!t) return;
  if(!state.tracks.some(track=>track.id===id)){simple(t.title,`<p class="muted">${esc(t.artist||'在线歌曲')}</p><div class="menu-actions"><button class="secondary" data-online-play="${id}">立即播放</button><button class="secondary" data-menu-next="${id}">下一首播放</button><button class="secondary" data-online-like="${id}">${t.favorite?'取消收藏':'收藏歌曲'}</button><button class="secondary" data-online-download="${id}">下载歌曲</button></div>`);return;}
  simple(t.title,`<p class="muted">${esc(t.artist || '本地音乐')} · ${esc(t.ext.slice(1).toUpperCase())} · ${size(t.bytes)}</p><div class="menu-actions"><button class="secondary" data-menu-play="${id}">立即播放</button><button class="secondary" data-menu-next="${id}">下一首播放</button><button class="secondary" data-menu-queue="${id}">${icon('queue')}添加到正在播放列表</button><button class="secondary" data-menu-lyrics="${id}">${icon('lyrics')}导入 LRC 歌词</button><button class="secondary" data-rematch-lyrics="${id}">检查并重新匹配歌词</button><button class="secondary" data-cover-track="${id}">${icon('music')}设置歌曲封面</button><button class="secondary" data-reread-cover="${id}">重新读取封面</button>${t.artist?`<button class="secondary" data-portrait-track="${id}">${icon('user')}设置歌手照片（应用于同一歌手）</button>`:''}${t.coverSource==='artist'?`<button class="secondary" data-clear-portrait="${id}">取消歌手照片，恢复歌曲封面</button>`:''}<button class="secondary" data-add-playlist="${id}">${icon('folder')}加入歌单</button><div class="file-location" data-file-location="${id}">正在读取文件位置…</div><button class="secondary" data-reveal-track="${id}">${icon('folder')}打开所在文件夹</button><button class="secondary danger" data-delete-track="${id}">${icon('trash')}删除歌曲…</button></div>`);
  api('/tracks/'+id+'/location').then(result=>{const target=document.querySelector('[data-file-location="'+id+'"]');if(target)target.textContent=result.path;}).catch(error=>{const target=document.querySelector('[data-file-location="'+id+'"]');if(target)target.textContent=error.message;});
}
const queueDrawer=$('#queue-drawer');
const roamingQueueScroll=queueDrawer.querySelector('.queue-scroll');
const queueScrollElements=[queueDrawer,roamingQueueScroll];
const queueScroller=()=>roamingQueueScroll||queueDrawer;
let queueScroll=0;
let queueLocatePending=false;
let queueLocating=false;
let queueCurrentId=null;
// 播放队列可能上千首，DOM 里始终只保留可视位置附近的一百首。
// 上下用等高占位撑住总高度，滚动时窗口跟着可视行逐段滑动，列表不会整段跳走。
let queueWindowStart=0;
const queueWindowSize=100;
const queueRowHeight=64;
const queueVirtualStep=1;
let queueWindowKey='';
let queueVirtualFrame=0;
for(const scroller of queueScrollElements)scroller.addEventListener('scroll',()=>{
  if(!queueDrawer.hidden&&scroller===queueScroller()&&!document.body.classList.contains('focus-listening')&&!queueLocating)queueScroll=scroller.scrollTop;
},{passive:true});
function setQueueOpen(open){
  const wasHidden=queueDrawer.hidden;
  queueDrawer.hidden=!open;
  if(open&&wasHidden)queueLocatePending=true;
  for(const button of document.querySelectorAll('#queue-button,[data-action="scene-queue"]')){
    button.setAttribute('aria-expanded',String(open));
  }
  renderQueue();
}
$('#queue-locate').onclick=()=>{queueLocatePending=true;renderQueue();};
document.addEventListener('minelink-focus-mode',event=>{
  if(event.detail.active)renderQueue();
  else requestAnimationFrame(renderQueue);
});
function queueTracks(){
  const ids = state.queue.length ? state.queue : state.tracks.map(t=>t.id);
  const localTracks=new Map(state.tracks.map(track=>[track.id,track]));
  return ids.map(id=>localTracks.get(id)||remoteTracks.get(id)).filter(Boolean);
}
function renderQueue() {
  updateModeUI();
  if(document.body.classList.contains('focus-listening'))document.dispatchEvent(new Event('minelink-focus-queue-change'));
  const list=$('#queue-list');
  if(queueDrawer.hidden||document.body.classList.contains('focus-listening')){
    if(list.firstChild)list.replaceChildren();
    const pager=$('#queue-pager');if(pager)pager.hidden=true;
    return;
  }
  const scroller=queueScroller();
  const keepTop=scroller?scroller.scrollTop:0;
  const tracks = queueTracks();
  $('#queue-count').textContent = tracks.length;
  const seen=roundSeen();
  const currentId=state.current?.id||null;
  const missing=Boolean(currentId&&!tracks.some(t=>t.id===currentId));
  const currentChanged=currentId!==queueCurrentId;
  queueCurrentId=currentId;
  const key=state.queue.length?state.queue.length+'|'+state.queue[0]+'|'+state.queue[state.queue.length-1]:'local|'+state.tracks.length;
  if(key!==queueWindowKey){queueWindowKey=key;queueWindowStart=0;}
  const total=tracks.length;
  const maxStart=Math.max(0,total-queueWindowSize);
  const currentIndex=currentId?tracks.findIndex(t=>t.id===currentId):-1;
  let locateTop=null;
  const centerCurrent=()=>{
    const viewport=Math.max(queueRowHeight,scroller?.clientHeight||queueDrawer.clientHeight||600);
    const maxTop=Math.max(0,total*queueRowHeight-viewport);
    locateTop=Math.min(maxTop,Math.max(0,currentIndex*queueRowHeight-(viewport-queueRowHeight)/2));
    queueWindowStart=Math.min(maxStart,Math.max(0,Math.floor(locateTop/queueRowHeight)));
  };
  if(queueLocatePending&&currentIndex>=0){
    centerCurrent();
    queueLocatePending=false;
  }
  // 无论队列怎么变，先保证窗口覆盖当前滚动位置，避免视口落在占位空白里。
  if(locateTop===null){
    const topIndex=Math.floor(keepTop/queueRowHeight);
    if(topIndex<queueWindowStart||topIndex>=queueWindowStart+queueWindowSize){
      queueWindowStart=Math.min(maxStart,Math.max(0,topIndex));
    }
  }
  // 顺序播到窗口下一条时只滑一行；随机跳到远处时才把当前歌带回视野。
  let followScroll=0;
  if(locateTop===null&&currentChanged&&currentIndex>=0&&!missing){
    const end=queueWindowStart+queueWindowSize-1;
    if(currentIndex===end+1&&queueWindowStart<maxStart){
      queueWindowStart+=1;followScroll=queueRowHeight;
    }else if(currentIndex===queueWindowStart-1&&queueWindowStart>0){
      queueWindowStart-=1;followScroll=-queueRowHeight;
    }else if(currentIndex<queueWindowStart||currentIndex>end){
      centerCurrent();
    }
  }
  queueWindowStart=Math.min(Math.max(0,queueWindowStart),maxStart);
  const start=queueWindowStart,pageTracks=tracks.slice(start,start+queueWindowSize);
  const indicator=total>queueWindowSize?`<span>第 ${start+1}–${start+pageTracks.length} 首 · 共 ${total} 首</span>`:'';
  const pagerHost=$('#queue-pager');pagerHost.hidden=!indicator;pagerHost.innerHTML=indicator;
  const topSpace=start*queueRowHeight;
  const bottomSpace=Math.max(0,(total-start-pageTracks.length)*queueRowHeight);
  list.innerHTML = (missing?'<p class="queue-current-missing" role="status">当前播放的「'+esc(state.current.title)+'」不在这份播放列表里，未能定位到队列中的位置</p>':'')
    +'<div class="queue-spacer" aria-hidden="true"></div>'
    +(pageTracks.length ? pageTracks.map((t,i)=>`<div class="queue-item ${currentId === t.id ? 'current' : ''}" data-queue-item="${t.id}" ${currentId===t.id?'aria-current="true"':''}><span class="queue-index">${String(start+i+1).padStart(2,'0')}</span><button type="button" class="queue-main" data-play="${t.id}" aria-label="播放 ${esc(t.title)}"><span class="queue-art art art-${color(t)}">${artContent(t,true)}</span><span class="queue-meta"><strong>${esc(t.title)}</strong><small>${esc(t.artist || '本地音乐')}${roundStatus(t.id,seen)}${currentId===t.id?'<span class="queue-now">正在播放</span>':''}</small><em class="queue-album">${esc(t.album || (t.online?'在线音乐':'本地音乐'))}</em></span></button><button type="button" class="queue-favorite ${t.favorite ? 'selected' : ''}" ${t.online?`data-online-like="${t.id}" aria-pressed="${Boolean(t.favorite)}"`:`data-favorite="${t.id}"`} aria-label="${t.favorite ? '取消喜欢' : '喜欢'} ${esc(t.title)}">${icon('heart')}</button><span class="queue-remove" data-queue-remove="${t.id}" role="button" tabindex="0" aria-label="从队列移除 ${esc(t.title)}">${icon('close')}</span></div>`).join('') : '<p class="plain-note">还没有音乐，导入后就可以开始播放。</p>')
    +'<div class="queue-spacer" aria-hidden="true"></div>';
  // CSP 禁止内联 style 属性，占位高度改用 CSSOM 写入。
  const spacers=list.querySelectorAll('.queue-spacer');
  if(spacers[0])spacers[0].style.height=topSpace+'px';
  if(spacers[1])spacers[1].style.height=bottomSpace+'px';
  if(locateTop!=null&&scroller){
    queueLocating=true;
    scroller.scrollTop=locateTop;
    queueScroll=scroller.scrollTop;
    requestAnimationFrame(()=>{scroller.scrollTop=locateTop;queueScroll=scroller.scrollTop;queueLocating=false;});
  }else if(scroller){
    scroller.scrollTop=keepTop+followScroll;
    queueScroll=scroller.scrollTop;
  }
}
for(const scroller of queueScrollElements)scroller.addEventListener('scroll',()=>{
  if(queueDrawer.hidden||document.body.classList.contains('focus-listening')||queueLocating||queueVirtualFrame)return;
  const active=queueScroller();if(scroller!==active)return;
  queueVirtualFrame=requestAnimationFrame(()=>{
    queueVirtualFrame=0;
    if(queueDrawer.hidden||document.body.classList.contains('focus-listening'))return;
    const activeScroller=queueScroller();if(!activeScroller)return;
    const total=queueTracks().length;
    if(total<=queueWindowSize)return;
    const maxStart=Math.max(0,total-queueWindowSize);
    const first=Math.floor(activeScroller.scrollTop/queueRowHeight);
    const visibleRows=Math.ceil(activeScroller.clientHeight/queueRowHeight)||9;
    let next=Math.min(maxStart,Math.floor(first/queueVirtualStep)*queueVirtualStep);
    if(first+visibleRows>=total)next=maxStart;
    if(next!==queueWindowStart){queueWindowStart=next;renderQueue();}
  });
},{passive:true});
let recognitionWatch=0;
function recognitionMessage(value){return value?.state==='queued'?'等待本机识别文字…':value?.state==='running'?(value.phase==='fetching'?'正在准备音频…':'正在本机识别文字 '+Math.round((value.progress||0)*100)+'%'):(value?.state==='error'?value.error:value?.state==='cancelled'?'文字识别已停止':value?.source||'');}
function updateRecognition(value){state.recognition=value;const message=recognitionMessage(value)+(value?.source&&value.state!=='ready'?' · '+value.source:''),active=['queued','running'].includes(value?.state);$('#recognition-controls').hidden=!message;$('#recognition-note').textContent=message;$('#stop-recognition').hidden=!active;$('#retry-recognition').hidden=!(['error','cancelled'].includes(value?.state)||(value?.state==='ready'&&value.source));}
async function watchRecognition(id,online,initial){const version=++recognitionWatch;updateRecognition(initial);let data={recognition:initial};while(['queued','running'].includes(data.recognition?.state)&&state.current?.id===id&&version===recognitionWatch){await new Promise(r=>setTimeout(r,2000));if(state.current?.id!==id||version!==recognitionWatch)return;try{data=await api((online?'/online/tracks/':'/tracks/')+id+'/lyrics');if(state.current?.id!==id||version!==recognitionWatch)return;updateRecognition(data.recognition);if(data.lyrics){state.lyricText=data.lyrics;state.lyrics=playbackLyrics(data,online);renderLyrics();if(!online)refresh(false).catch(()=>{});}}catch(error){if(version===recognitionWatch)updateRecognition({state:'error',error:error.message});return;}}}
$('#stop-recognition').onclick=()=>guarded(async()=>{const id=state.current?.id;if(!id)return;await api('/lyric-recognition/'+id,{method:'DELETE'});recognitionWatch++;updateRecognition({state:'cancelled'});renderLyrics();});
$('#retry-recognition').onclick=()=>guarded(async()=>{const id=state.current?.id;if(!id)return;const value=await api('/lyric-recognition/'+id,{method:'POST'});watchRecognition(id,state.current.online,value);renderLyrics();});
function renderLyrics() {
  if (!$('#lyrics-dialog').open) return;
  const lines=$('#lyrics-lines');
  const showPlainText=!state.lyrics.length&&state.lyricText?.trim()&&!/^\s*\[[^\]]*\]/m.test(state.lyricText);
  lines.classList.toggle('lyrics-ring',Boolean(state.lyrics.length));
  lines.classList.remove('stage-instrumental');
  lines.replaceChildren();
  if(showPlainText){
   const text=document.createElement('p');
   text.className='no-lyrics';
   text.textContent=state.lyricText;
   lines.append(text);
  }
  stageDetails=currentLyricDetails();
  updateStageAnalysis();
  syncLyrics(true);
}
function lyricWindow(index) {
  const container=$('#lyrics-lines'), center=Math.max(0,index);
  const pool=new Map([...container.querySelectorAll('[data-lyric]')].map(el=>[Number(el.dataset.lyric),el]));
  const previous=Number(container.querySelector('.lyric-line.active')?.dataset.lyric??index);
  const entering=[];const keep=new Set();
  for(let n=Math.max(0,center-4);n<Math.min(state.lyrics.length,center+5);n++) {
    if(state.lyrics[n].instrumental)continue;
    let line=pool.get(n);
    if(!line){line=document.createElement('button');line.className='lyric-line lyric-enter';entering.push(line);line.dataset.lyric=n;line.dataset.text=state.lyrics[n].text;for(const character of Array.from(line.dataset.text)){const glyph=document.createElement('span');glyph.className='lyric-glyph';glyph.textContent=character;line.append(glyph);}
      const translation=state.lyrics[n].translation;
      if(translation){const note=document.createElement('span');note.className='stage-lyric-translation';note.textContent=translation;line.append(note);}
    }
    line.style.setProperty('--distance',n-center);line.style.setProperty('--depth',Math.abs(n-center));
    line.classList.toggle('active',n===index);line.setAttribute('aria-current',n===index?'true':'false');
    if(!line.parentNode)container.append(line);keep.add(n);
  }
  for(const [n,line] of pool)if(!keep.has(n))line.remove();
  const nodes=[...container.querySelectorAll('[data-lyric]')].sort((a,b)=>Number(a.dataset.lyric)-Number(b.dataset.lyric));
  const heights=nodes.map(node=>Math.max(65,node.scrollHeight+20));let origin=0;const centers=[];
  for(let i=0;i<nodes.length;i++){centers.push(origin+heights[i]/2);origin+=heights[i];}
  const middle=nodes.findIndex(node=>Number(node.dataset.lyric)===center),anchor=centers[Math.max(0,middle)]||0;
  nodes.forEach((node,i)=>node.style.setProperty('--lyric-y',(centers[i]-anchor)+'px'));
  if(entering.length){
    const previousAt=nodes.findIndex(node=>Number(node.dataset.lyric)===previous);
    const shift=previousAt>=0&&Math.abs(previous-center)===1?anchor-centers[previousAt]:0;
    for(const node of entering){
      const finalY=node.style.getPropertyValue('--lyric-y');
      node.style.setProperty('--lyric-y',(parseFloat(finalY)+shift)+'px');
      getComputedStyle(node).transform;
      node.classList.remove('lyric-enter');
      node.style.setProperty('--lyric-y',finalY);
    }
  }
}
function lyricOffset(){return Number(localStorage.getItem('minelink-lyric-offset-'+state.current?.id)||0)||0;}
function lyricClock(){return audio.currentTime+lyricOffset();}
function setLyricOffset(seconds){if(state.current)localStorage.setItem('minelink-lyric-offset-'+state.current.id,String(Math.max(-15,Math.min(15,seconds))));syncLyrics(true);}
function syncLyrics(force = false) {
  if (document.body.classList.contains('background-mode') || !$('#lyrics-dialog').open) return;
  const position=lyricClock();
  let low=0,high=state.lyrics.length-1,index=-1;
  while(low<=high){const mid=(low+high)>>1;if(state.lyrics[mid].time<=position){index=mid;low=mid+1;}else high=mid-1;}
  const rawIndex=index;
  const held=holdFinishedLyric(state.lyrics,index,position,audio.duration);
  index=held?.index??index;
  const changed=force||index!==state.lyricIndex;
  if(changed&&state.lyrics.length)lyricWindow(index);
  const active=$('#lyrics-lines [aria-current="true"]');
  const progress=lyricProgress(state.lyrics,index,held?.time??position,audio.duration);
  const phase=lyricFallbackPhase(state.lyrics,rawIndex);
  const phaseChanged=phase!==state.lyricPhase;
  state.lyricPhase=phase;$('#lyrics-lines').dataset.lyricPhase=phase;
  if(active&&!state.lyrics[index]?.instrumental){active.style.setProperty('--sung',progress.percent+'%');let i=0;for(const glyph of active.children){if(!glyph.classList.contains('lyric-glyph'))continue;glyph.classList.toggle('is-sung',i<progress.revealed);glyph.classList.toggle('is-current',i++===progress.current);}active.title=progress.precise?'逐字时间歌词':'按行时间估算逐字高亮';}
  state.lyricIndex = index;
  if(changed||phaseChanged)updateStageFallback(phase,active);
}
let stageNavigationVersion;
const stageTransport=installStageTransport($('#lyrics-dialog'));
function openLyrics(event) { const opening=!$('#lyrics-dialog').open,source=event?.currentTarget,from=opening?(source?.id==='scene-art'?coverSnapshot(source):nowCover()):null;closeListeningScene();if(opening){stageNavigationVersion=navigationVersion;$('#stage-analysis-status').textContent='';showDialog('lyrics-dialog');stageTransport.reset();nativeWindowBridge?.postMessage('stage-on');}updateNow(); updatePlay(); renderLyrics(); updateProgress(); if(opening){glassTransition($('#lyrics-dialog'),from,$('#stage-art'));} if(state.user){localStorage.setItem('minelink-stage-'+state.user.id,'open');localStorage.setItem('minelink-surface-'+state.user.id,'lyrics');} }
let stageArtworkURL='',stageArtworkVersion=0;
const stageFallback=$('#stage-lyric-fallback'),stageSpectrum=$('#stage-spectrum');
let stageDetails=[],stageBands=[],stageWave=[],stageSpectrumActive=false;
function updateStageFallback(phase,row){
 const open=$('#lyrics-dialog').open;
 const info=phase==='no-lyrics'||(phase==='intro'&&!row);
 const style=window.minelinkPreferences?.visual?.stageSpectrum||'bars';
 const plainText=$('#lyrics-lines .no-lyrics');
 const showMeter=open&&Boolean(state.current)&&style!=='off'&&phase!=='intro';
 stageFallback.hidden=!open||!info||Boolean(plainText);
 stageFallback.dataset.phase=phase;
 const title=stageFallback.querySelector('strong'),details=stageFallback.querySelector('p');
 title.textContent=info?(state.current?.title||'让音乐开始'):'';
 details.textContent=phase==='no-lyrics'?(state.current?.artist||''):info?stageDetails.join('\n'):'';
 stageSpectrum.hidden=!showMeter;
 stageSpectrum.dataset.style=style;
 if(showMeter!==stageSpectrumActive){
  stageSpectrumActive=showMeter;
  stageBands=[];stageWave=[];
  nativeWindowBridge?.postMessage({type:'stage-visualizer',active:showMeter});
 }
 paintStageSpectrum();
}
function paintStageSpectrum(){
 if(!stageSpectrumActive)return;
 const surface=stageSpectrum,gain=window.minelinkPreferences?.visual?.stageSpectrumGain??1;
 const wave=[];
 for(let i=0;i<surface.children.length;i++){
  const sample=stageBands[i]||0;
  const level=.06+Math.min(.94,sample*gain);
  surface.children[i].style.setProperty('--level',String(level));
  if(surface.dataset.style==='wave'){
   const amplitude=Math.max(-1,Math.min(1,(stageWave[i]||0)*gain));
   wave.push([i*100/(surface.children.length-1),50-amplitude*46]);
  }
 }
 if(wave.length){
  const top=wave.map(([x,y])=>x.toFixed(1)+'% '+(y-2).toFixed(1)+'%');
  const bottom=wave.reverse().map(([x,y])=>x.toFixed(1)+'% '+(y+2).toFixed(1)+'%');
  surface.style.setProperty('--wave','polygon('+top.concat(bottom).join(',')+')');
 }
}
function receiveStageSpectrum(data){
 if(!stageSpectrumActive)return;
 stageBands=data.stageSpectrum||[];stageWave=data.stageWave||[];paintStageSpectrum();
}
nativeWindowBridge?.addEventListener('message',event=>{if(event.data?.type==='spectrum')receiveStageSpectrum(event.data);});
window.addEventListener('minelink-preferences',()=>updateStageFallback(state.lyricPhase,$('#lyrics-lines [aria-current="true"]')));
function clearStageArtwork(){
  stageArtworkVersion++;
  $('#lyrics-dialog').style.removeProperty('--stage-cover-background');
  if(stageArtworkURL)URL.revokeObjectURL(stageArtworkURL);
  stageArtworkURL='';
}
$('#stage-art').addEventListener('load',event=>{
  const image=event.target,stage=$('#lyrics-dialog');
  if(!stage.open||!image.matches('.cover-image')||!image.naturalWidth||!image.naturalHeight)return;
  clearStageArtwork();
  const version=stageArtworkVersion,sample=document.createElement('canvas');
  const scale=Math.min(1,336/Math.max(image.naturalWidth,image.naturalHeight));
  sample.width=Math.max(1,Math.round(image.naturalWidth*scale));
  sample.height=Math.max(1,Math.round(image.naturalHeight*scale));
  sample.getContext('2d').drawImage(image,0,0,sample.width,sample.height);
  sample.toBlob(blob=>{
    sample.width=sample.height=0;
    if(!blob||!stage.open||version!==stageArtworkVersion||!image.isConnected)return;
    stageArtworkURL=URL.createObjectURL(blob);
    stage.style.setProperty('--stage-cover-background','url('+JSON.stringify(stageArtworkURL)+')');
  },'image/jpeg',.8);
},true);
$('#lyrics-dialog').addEventListener('close',()=>{
  if($('#lyrics-dialog').open)return;
  clearStageArtwork();
  setArt($('#stage-art'),null,false);
  $('#lyrics-lines').replaceChildren();
  stageDetails=[];stageSpectrum.style.removeProperty('--wave');updateStageFallback('');
  nativeWindowBridge?.postMessage('stage-off');
  stopTrackAnalysisWatch();
  if(state.user)localStorage.setItem('minelink-stage-'+state.user.id,'closed');
  if(stageNavigationVersion===navigationVersion&&!document.body.classList.contains('focus-listening')&&$('#listening-scene').hidden)guarded(returnToHall);
});
let lyricTarget;
function chooseLyrics(id) { if (!id) return toast('请先选择一首歌曲'); lyricTarget = id; $('#lyrics-input').value = ''; $('#lyrics-input').click(); }
async function importLyrics(file,id,{companion=false}={}) {
  if (file.size > 512000) throw new Error('歌词文件不能超过 500 KB');
  const text=decodeLyrics(await file.arrayBuffer());
  const result=await api('/tracks/'+id,{method:'PATCH',body:JSON.stringify({lyrics:text,lyricSource:companion?'companion':'manual'})});
  if(result.applied===false)return false;
  if (state.current?.id === id) { state.lyricText = text; state.lyrics = playbackLyrics({lyrics:text});state.motionProfile=null;watchAnalysis(id);renderLyrics(); }
  return true;
}
function uploadOne(file,onProgress) {
  return new Promise((resolve,reject)=>{
    const xhr = new XMLHttpRequest(); xhr.open('POST','/api/upload'); xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));
    if(nativeWindowBridge?.localAudioPath){try{const source=nativeWindowBridge.localAudioPath(file);if(source)xhr.setRequestHeader('X-Local-Audio-Path',encodeURIComponent(source));}catch{}}
    xhr.upload.onprogress = e=>onProgress(e.lengthComputable ? Math.round(e.loaded/e.total*100) : 0);
    xhr.onload = ()=>{ let response; try { response = JSON.parse(xhr.responseText); } catch { return reject(new Error('服务器响应异常')); } if (xhr.status >= 200 && xhr.status < 300) resolve(response); else reject(new Error(response.error || '导入失败')); };
    xhr.onerror = ()=>reject(new Error('连接中断，请检查网络后重新选择文件')); xhr.onabort = ()=>reject(new Error('传输已取消'));
    xhr.timeout = 30*60000; xhr.ontimeout = ()=>reject(new Error('传输超时，请重新选择文件')); xhr.send(file);
  });
}
async function uploadFiles(files) {
  if (state.uploading) return toast('正在传输，请稍候再导入');
  const all = Array.from(files); const lyrics = all.filter(f=>/\.lrc$/i.test(f.name));
  const music = all.filter(f=>/\.(mp3|flac|m4a|mp4|aac|ogg|oga|opus|wav|wave|ape|wma|aif|aiff|aifc|wv|mka|webm|tta|dsf|dff|mpc|ac3|eac3|caf|amr|au|bin)$/i.test(f.name));
  if(all.some(f=>/\.cue$/i.test(f.name)))return toast('CUE 分轨请使用“本地音乐文件夹”导入，并将 CUE 与引用的音频一起放入该文件夹');
  if(all.length>10000||music.length>2000)return toast('请分批导入，每次最多 2000 首歌曲、10000 个文件');
  if (!music.length && !lyrics.length) return toast('请选择支持的音频文件或 LRC 歌词');
  state.uploading = true; $('#transfer').hidden = false;
  let imported=0,duplicate=0,failed=0,lyricCount=0,coverCount=0,portraitCount=0;
  const similarGroups=[],similarKeys=new Set();
  const uploaded=[],issues=[],usedLyrics=new Set(),imageCache=new Map(),artistsDone=new Set();
  try {
    for (let i=0;i<music.length;i++) {
      const file = music[i]; $('#transfer-name').textContent = file.name; $('#transfer-progress').value = 0;
      $('#transfer-detail').textContent = `正在传输 ${i+1} / ${music.length} · ${size(file.size)}`;
      try { const result = await uploadOne(file,p=>$('#transfer-progress').value=p); result.duplicate ? duplicate++ : imported++;uploaded.push({file,id:result.id});for(const group of result.similar||[])if(!similarKeys.has(group.key)){similarKeys.add(group.key);similarGroups.push(group);} }
      catch(e) { failed++;issues.push(file.name+'：'+e.message); }
    }
    await refresh();
    const index=indexCompanions(all);
    const targets=music.length?uploaded:state.tracks.map(t=>({id:t.id,file:{name:t.original}}));
    const plans=targets.map(entry=>({entry,track:state.tracks.find(t=>t.id===entry.id)})).filter(x=>x.track).map(x=>({...x,plan:companions(x.entry.file,x.track,index)}));
    const usage=new Map(),perTrack=new Map();for(const p of plans)if(p.plan.lyrics){const ids=usage.get(p.plan.lyrics)||new Set();ids.add(p.track.id);usage.set(p.plan.lyrics,ids);const sources=perTrack.get(p.track.id)||new Set();sources.add(p.plan.lyrics);perTrack.set(p.track.id,sources);}
    for(let i=0;i<plans.length;i++){
      const {entry,track,plan}=plans[i];$('#transfer-name').textContent='匹配歌词与封面 · '+track.title;$('#transfer-detail').textContent=`正在整理 ${i+1} / ${plans.length}`;$('#transfer-progress').value=(i+1)/plans.length*100;
      issues.push(...plan.issues.map(text=>entry.file.name+'：'+text));
      if(plan.lyrics&&usage.get(plan.lyrics).size===1&&perTrack.get(track.id).size===1&&!usedLyrics.has(plan.lyrics)){
        try{if(await importLyrics(plan.lyrics,track.id,{companion:true}))lyricCount++;usedLyrics.add(plan.lyrics);}catch(e){failed++;issues.push(plan.lyrics.name+'：'+e.message);}
      }
      if(plan.cover&&!track.cover){try{await uploadCover(track.id,plan.cover,'song',imageCache);coverCount++;}catch(e){failed++;issues.push(plan.cover.name+'：'+e.message);}}
      if(plan.portrait&&!artistsDone.has(normalize(track.artist))){try{await uploadCover(track.id,plan.portrait,'artist',imageCache);artistsDone.add(normalize(track.artist));portraitCount++;}catch(e){failed++;issues.push(plan.portrait.name+'：'+e.message);}}
    }
    for(const file of lyrics)if(!usedLyrics.has(file))issues.push(companionLocation(file).path+'：未找到唯一对应的歌曲，请通过歌曲菜单手动选择');
    await refresh();
    renderQueue();
    pendingDuplicates=similarGroups;
    simple('音乐已经整理好了。',`<p class="muted">新加入 ${imported} 首 · 已有 ${duplicate} 首<br>配对歌词 ${lyricCount} 份 · 文件夹封面 ${coverCount} 首 · 歌手照片 ${portraitCount} 位</p><p class="plain-note">内嵌歌词和封面会自动读取，不计入文件夹配对数量。没有图片的歌曲可以通过歌曲菜单设置封面或歌手照片。</p>${similarGroups.length?'<p class="plain-note">其中有 '+similarGroups.length+' 组与库里已有歌曲是同一首歌的不同版本或格式，可以逐组决定保留哪一份。</p><button class="secondary full-width" data-review-duplicates>'+icon('music')+'整理 '+similarGroups.length+' 组疑似重复的歌曲</button>':''}${issues.length?'<details class="import-issues"><summary>查看 '+issues.length+' 项待处理信息'+(failed?'（含 '+failed+' 项失败）':'')+'</summary><ul>'+issues.slice(0,80).map(text=>'<li>'+esc(text)+'</li>').join('')+'</ul></details>':''}<button class="primary full-width" data-close="simple-dialog">完成</button>`);
  } finally { state.uploading = false; $('#transfer').hidden = true; $('#music-input').value = '';$('#folder-input').value=''; }
}
async function uploadCover(id,file,scope='song',cache=new Map()){
  if(cache.has(file)&&scope!=='playlist'){const cover=cache.get(file);await api('/tracks/'+id,{method:'PATCH',body:JSON.stringify({coverReference:cover,scope})});return cover;}
  const video=file.type?file.type.startsWith('video/'):/\.(mp4|webm|mov|m4v)$/i.test(file.name||'');
  if(scope!=='playlist'&&video)throw new Error('歌曲封面只支持图片，视频封面仅用于歌单');
  if(file.size>(video?64:32)*1024*1024)throw new Error(video?'视频不能超过 64 MB':'图片不能超过 32 MB');
  const endpoint=scope==='playlist'?'/playlists/'+id+'/cover':'/tracks/'+id+'/cover?scope='+scope;
  const response=await fetch('/api'+endpoint,{method:'POST',body:file});const data=await response.json();if(!response.ok)throw new Error(data.error||'封面导入失败');cache.set(file,data.cover);return data.cover;
}
let pendingDuplicates=[];
const durationLabel=seconds=>{const total=Math.round(Number(seconds)||0);return Math.floor(total/60)+':'+String(total%60).padStart(2,'0');};
async function importSettings(){
  if(window.minelinkPreferences)return window.minelinkPreferences;
  try{const data=await api('/preferences');window.minelinkPreferences=data.settings;return data.settings;}catch{return null;}
}
function duplicateMarkup(groups){
  return groups.map((group,index)=>{
    const rows=group.tracks.map((track,position)=>`<label class="dup-choice"><input type="radio" name="dup-${index}" value="${esc(track.id)}" ${position===0?'checked':''}><span class="dup-copy"><b>${esc(track.original||track.title)}</b><small>${esc((track.ext||'').replace('.','').toUpperCase()||'音频')}${track.lossless?' · 无损':track.bitRate?' · '+Math.round(track.bitRate/1000)+' kbps':''} · ${size(track.bytes)} · ${durationLabel(track.duration)}</small><small class="dup-path">${esc(track.path||'')}</small></span>${position===0?'<em class="dup-badge">音质最好</em>':''}</label>`).join('');
    return `<section class="dup-group"><header><strong>${esc(group.title)}</strong><small>${group.tracks.length} 个版本</small></header>${rows}<label class="dup-choice"><input type="radio" name="dup-${index}" value="__keep"><span class="dup-copy"><b>都保留</b><small>这一组先不处理</small></span></label></section>`;
  }).join('');
}
async function openDuplicates(groups){
  if(!groups?.length)return;
  pendingDuplicates=groups;
  const settings=await importSettings();
  const hard=settings?.general?.duplicateCleanup!=='trash';
  const total=groups.reduce((count,group)=>count+Math.max(0,group.tracks.length-1),0);
  simple(`发现 ${groups.length} 组可能是同一首歌`,
    `<p class="muted">按歌名、歌手和时长判定。默认选中音质最好的一份，其余 ${total} 个文件会${hard?'永久删除':'移到回收站'}，同名的歌词和封面一起处理；被其他歌曲共用的文件会保留。</p>
     ${settings?.general?.duplicateAction==='best'?'<p class="plain-note">当前设置为「自动只保留最高音质」，已为你预选。仍可逐组修改后再确认。</p>':''}
     <div class="dup-groups">${duplicateMarkup(groups)}</div>
     <label class="pref-field dup-delete"><span>删除多余的文件</span><input type="checkbox" id="dup-delete-files" checked></label>
     <div class="menu-actions"><button class="primary full-width" data-confirm-duplicates>${icon('trash')}确认整理</button><button class="secondary full-width" data-close="simple-dialog">稍后处理</button></div>`);
}
async function applyDuplicates(){
  const groups=pendingDuplicates;pendingDuplicates=[];
  const settings=await importSettings();
  const hard=settings?.general?.duplicateCleanup!=='trash';
  const deleteFiles=document.querySelector('#dup-delete-files')?.checked!==false;
  const decisions=[];
  for(const [index,group] of groups.entries()){
    const keep=document.querySelector(`input[name="dup-${index}"]:checked`)?.value;
    if(!keep||keep==='__keep')continue;
    const remove=group.tracks.filter(track=>track.id!==keep).map(track=>track.id);
    if(remove.length)decisions.push({keep,remove,deleteFiles});
  }
  if(!decisions.length){$('#simple-dialog').close();return toast('没有需要整理的重复歌曲');}
  const result=await api('/library/duplicates/resolve',{method:'POST',body:JSON.stringify({decisions,hard})});
  $('#simple-dialog').close();await refresh();renderQueue();
  toast(`已整理 ${result.removedTracks} 首重复歌曲${result.removedFiles?'，删除 '+result.removedFiles+' 个文件':''}`);
  if(result.failures?.length)simple('部分重复歌曲未能删除','<ul>'+result.failures.map(item=>'<li>'+esc(item.message)+'</li>').join('')+'</ul><button data-close="simple-dialog">关闭</button>');
}
function importDialog(){simple('把整个音乐文件夹带进来。','<p class="muted">可包含子文件夹。自动配对同目录的 LRC、KRC、YRC 歌词，读取音频内嵌歌词和封面；识别同目录的 cover.jpg、folder.jpg、歌名图片，以及以歌手姓名命名的照片。</p><div class="menu-actions"><button class="primary" data-action="import-folder">'+icon('folder')+'选择文件夹</button><button class="secondary" data-action="import-files">'+icon('music')+'选择音乐及配套文件</button></div><label class="pref-field"><span>以后自动识别这个文件夹</span><input type="checkbox" id="import-watch" checked></label><p class="plain-note">开启后，这个文件夹里新下载的歌曲会自动入库并判重。文件名不完全一致时，也会尝试歌曲标签中的歌名和歌手；匹配不唯一的歌词不会自动套用。不读取文件夹以外的内容。</p>');}
let watchAfterImport=true;
function importFolder(){
  if(state.uploading)return toast('正在导入，请稍候');
  watchAfterImport=document.querySelector('#import-watch')?.checked!==false;
  if($('#simple-dialog').open)$('#simple-dialog').close();
  if(nativeWindowBridge){nativeWindowBridge.postMessage('choose-music-folder');return;}
  const input=$('#folder-input');input.value='';input.click();
}
async function rememberWatchFolder(folder){
  const settings=await importSettings();
  const folders=settings?.general?.watchFolders||[];
  if(!watchAfterImport||!settings||folders.includes(folder)||folders.length>=8)return false;
  try{
    const result=await api('/preferences',{method:'POST',body:JSON.stringify({general:{watchFolders:[...folders,folder]}})});
    window.minelinkPreferences=result.settings;return true;
  }catch{return false;}
}
let localImportBusy=false;
nativeWindowBridge?.addEventListener('message',event=>{
  if(event.data?.type!=='music-folder'||localImportBusy)return;
  guarded(async()=>{
    localImportBusy=true;
    try{
      toast('正在扫描本地文件夹，无需复制或上传音乐…');
      const job=await api('/local-import',{method:'POST',body:JSON.stringify({folder:event.data.path})});
      const watching=await rememberWatchFolder(event.data.path);
      await refresh();renderQueue();
      const listed=(job.duplicates||[]).slice(0,3).map(item=>item.title||item.original).filter(Boolean);
      const sameFile=listed.length?`（${listed.join('、')}${job.duplicates.length>3?' 等':''} 已在曲库中）`:'';
      toast(`已加入 ${job.added} 首，跳过已有 ${job.duplicate} 首${sameFile}。${watching?'已开启这个文件夹的自动识别，':''}歌词和封面正在后台整理。`);
      if(job.warnings?.length)simple('部分 CUE 未能导入', '<ul>'+job.warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul><button data-close="simple-dialog">关闭</button>');
      if(job.total){
        const timer=setInterval(async()=>{
          if(document.hidden)return;
          try{
            const status=await api('/local-import/'+job.id);await refresh();
            if(status.groups?.length){clearInterval(timer);return openDuplicates(status.groups);}
            if(status.completed>=status.total&&status.grouped){clearInterval(timer);toast('本地歌曲的歌词与封面已整理完成'+(status.failed?'，部分文件读取失败':''));}
          }
          catch{clearInterval(timer);}
        },4000);
      }
    }finally{localImportBusy=false;}
  });
});
const platformAccounts=installPlatformAccounts({api,toast,onChange:()=>{
  void syncAccountPlaylists();
  void syncAccountLikes();
  if(state.view==='home')void discovery.mount($('#search').value.trim());
}});
let coverTarget,coverScope;
function chooseCover(id,scope){coverTarget=id;coverScope=scope;$('#cover-input').value='';$('#cover-input').click();}
function openProjectLink(url){
  const bridge=globalThis.minelinkBridge;
  if(bridge?.openExternal){try{Promise.resolve(bridge.openExternal(url)).catch(()=>toast('打开链接失败'));}catch{toast('打开链接失败');}return;}
  window.open(url,'_blank','noopener');
}
const actions = {
  'clear-effects-memory':async()=>{
    if(!nativeWindowBridge?.releaseEffects)return;
    const buttons=document.querySelectorAll('[data-action=clear-effects-memory]');
    buttons.forEach(control=>control.disabled=true);
    try{
      const released=await nativeWindowBridge.releaseEffects();
      const messages={unused:'本次还没有使用特效模式',busy:'请先退出特效模式',deferred:'渲染器暂时忙，请稍后重试','already-clean':'退出特效模式时已自动清理'};
      toast(released?.status==='released'?'已清理 '+released.scopes.join('、'):messages[released?.status]||messages.deferred);
      await refreshAppMemory();
    }finally{buttons.forEach(control=>control.disabled=false);}
  },
  'scene-home':()=>{
    if(state.view!=='home'||$('#search').value.trim()||discovery.hasDetail())return navigate('home');
    closeListeningScene();
  },
  'scene-queue':()=>setQueueOpen($('#queue-drawer').hidden),
  'stop-analysis':async()=>{if(state.current){await api('/tracks/'+state.current.id+'/analysis',{method:'DELETE'});stopTrackAnalysisWatch();state.analysisStatus='本地识别已停止';toast(state.analysisStatus);}},
  'analyse-current':()=>{if(!state.current)return toast('请先播放一首歌');if(state.current.online)return toast('本地校准仅用于导入的歌曲');if(!$('#lyrics-dialog').open&&!document.body.classList.contains('focus-listening'))return toast('请在歌词舞台或专注聆听中运行歌词校准');watchAnalysis(state.current.id,true);},
  'clear-cache':async(button)=>{button.disabled=true;button.textContent='正在清理…';try{await post('/cache',{});toast('缓存已清理，歌曲与播放记录已保留');}finally{button.disabled=false;button.textContent='一键清除缓存';}},
  'quit-app':()=>post('/desktop',{action:'quit'}),
  'shuffle-library':async button=>{button.disabled=true;try{await post('/library-order/shuffle');await refresh();toast('列表已打乱，同一歌手的歌曲已尽量错开');}finally{button.disabled=false;}},
  'local-select':()=>{localBatch=selectedLocal()?null:{view:state.view,query:$('#search').value,ids:new Set()};return render();},
  'local-select-all':()=>{const picked=selectedLocal();if(picked)for(const track of visibleTracks())picked.add(track.id);syncLocalBatch();},
  'local-add':()=>localTarget(false),
  'local-move':()=>localTarget(true),
  'local-delete':()=>{
    const ids=[...(selectedLocal()||[])];
    if(!ids.length)return toast('先勾选要删除的歌曲');
    simple(`删除 ${ids.length} 首歌曲？`,`<p class="muted">仅移除会保留磁盘文件；同时删除会把音频与同名歌词移到回收站。被其他歌曲共用的音频不会删除，文件夹共用的封面会保留。</p><div class="menu-actions"><button class="secondary full-width" data-batch-remove>仅从音乐库移除</button><button class="secondary danger full-width" data-batch-remove data-remove-files="true">同时删除本地文件</button></div><button class="text-button full-width" data-close="simple-dialog">取消</button>`);
  },
  'cycle-mode':cycleMode,
  import:()=>mobile?$('#music-input').click():importFolder(),
  'import-folder':importFolder,
  'import-files':()=>{$('#simple-dialog').close();$('#music-input').click();},
  account:()=>accountDialog(),
  lyrics:openLyrics,
  'play-all':async()=>{
    const tracks = visibleTracks(); if (!tracks.length) return toast('先导入音乐，再开始播放');
    const plan=planPlayAll({
      ids:tracks.map(t=>t.id),existing:state.queue,seen:roundSeen(),shuffle:state.shuffle,
      strict:strictRound(),current:state.current?.id||'',
      mode:window.minelinkPreferences?.general?.playAllMode==='append'?'append':'replace'
    });
    if(plan.reset&&!audio.native)browserSeen.clear();
    if(!plan.start)return toast('这个列表里还没有歌');
    await playId(plan.start,plan.queue,{restart:true,fromQueue:true,skipRound:true,resetRound:plan.reset});
  },
  refresh:async()=>{ await refresh(); toast('音乐库已刷新'); },
  'refresh-settings-memory':async button=>{
    const panel=button.closest('[data-settings-memory]');
    const stats=await api('/stats');
    if(!panel.isConnected)return;
    const restoreFocus=document.activeElement===button,parent=panel.parentElement;
    panel.outerHTML=settingsMemory(stats);
    if(restoreFocus)parent.querySelector('[data-action="refresh-settings-memory"]')?.focus();
    toast('已刷新工作集');
  },
  network:async(el)=>{ await post('/network',{enabled:el.dataset.enabled === 'true'}); await render(); toast(el.dataset.enabled === 'true' ? '已开启：请在手机上访问显示的地址' : '已关闭手机连接'); },
  'delete-playlist':()=>simple('移除这个歌单？','<p class="muted">只移除歌单，音乐文件仍保留在全部音乐中。</p><button id="confirm-delete-playlist" class="secondary full-width">确认移除歌单</button>'),
  'about-update':()=>openProjectLink('https://github.com/drekerb/EarLoom/releases/latest'),
  'about-issue':()=>openProjectLink('https://github.com/drekerb/EarLoom/issues/new/choose'),
  'about-repo':()=>openProjectLink('https://github.com/drekerb/EarLoom'),
  'about-log':async()=>{const bridge=globalThis.minelinkBridge;if(!bridge?.openLogFolder)return toast('请在 Windows 桌面版中使用');try{const error=await bridge.openLogFolder();if(error)toast('打开目录失败：'+error);}catch{toast('打开目录失败');}}
};
document.addEventListener('click',e=>guarded(async()=>{
  const close = e.target.closest('[data-close]'); if (close) return $('#'+close.dataset.close).close();
  const settingsEntry=e.target.closest('[data-settings-tab]');
  if(settingsEntry){
    const tab=settingsEntry.dataset.settingsTab;
    if(!mobile)return openSettings(tab);
    await navigate('settings');
    if(tab)preferences.showTab(tab);
    return;
  }
  const groupToggle=e.target.closest('[data-group-toggle]');
  if(groupToggle){
    const source=groupToggle.dataset.groupToggle;
    const group=groupToggle.closest('.nav-group');
    if(group){
      const collapsed=group.classList.toggle('collapsed');
      if(collapsed)collapsedGroups.add(source);else collapsedGroups.delete(source);
    }
    return;
  }
  const nav = e.target.closest('[data-view]'); if (nav) return navigate(nav.dataset.view,{source:nav});
  const action = e.target.closest('[data-action]'); if (action) return actions[action.dataset.action]?.(action);
  const localRow=e.target.closest('[data-local-batch-row]');
  if(localRow&&selectedLocal()&&!e.target.closest('input,[data-favorite],[data-menu]')){
    const selection=localRow.querySelector('[data-local-track]');
    if(selection){selection.click();return;}
  }
  const qremove = e.target.closest('[data-queue-remove]'); if (qremove) return removeFromQueue(qremove.dataset.queueRemove);
  const play = e.target.closest('[data-play]'); if (play) return playId(play.dataset.play);
  const fav = e.target.closest('[data-favorite]'); if (fav) return favorite(fav.dataset.favorite);
  const menu = e.target.closest('[data-menu]'); if (menu) return trackMenu(menu.dataset.menu);
  const tab = e.target.closest('[data-auth-tab]'); if (tab) return accountDialog(tab.dataset.authTab);
  const lyric = e.target.closest('[data-lyric]'); if (lyric) { audio.currentTime = state.lyrics[Number(lyric.dataset.lyric)].time; return syncLyrics(true); }
  const reread=e.target.closest('[data-reread-cover]');if(reread)return guarded(()=>refreshCurrentArtwork(state.tracks.find(t=>t.id===reread.dataset.rereadCover),{retry:true,announce:true}));
  const rematch=e.target.closest('[data-rematch-lyrics]');if(rematch)return guarded(()=>refreshLocalLyrics(rematch.dataset.rematchLyrics,true));
  const menuLyrics = e.target.closest('[data-menu-lyrics]'); if (menuLyrics) return chooseLyrics(menuLyrics.dataset.menuLyrics);
  const playlistCover=e.target.closest('[data-playlist-cover]');if(playlistCover)return chooseCover(playlistCover.dataset.playlistCover,'playlist');
  const cover=e.target.closest('[data-cover-track]');if(cover)return chooseCover(cover.dataset.coverTrack,'song');
  const portrait=e.target.closest('[data-portrait-track]');if(portrait)return chooseCover(portrait.dataset.portraitTrack,'artist');
  const clearPortrait=e.target.closest('[data-clear-portrait]');if(clearPortrait){await api('/tracks/'+clearPortrait.dataset.clearPortrait+'/cover?scope=artist',{method:'DELETE'});$('#simple-dialog').close();await refresh();return toast('已恢复歌曲封面');}
  const add = e.target.closest('[data-add-playlist]'); if (add) return simple('加入歌单',state.playlists.length ? '<div class="playlist-choices">'+state.playlists.map(p=>`<button class="secondary" data-add-to="${p.id}" data-track="${add.dataset.addPlaylist}">${icon('folder')}${esc(p.name)}</button>`).join('')+'</div>' : '<p class="muted">还没有歌单。先创建一张，再来加入喜欢的歌。</p><button class="primary full-width" id="new-playlist-inline">创建歌单</button>');
  const addTo = e.target.closest('[data-add-to]'); if (addTo) { await post('/playlists/'+addTo.dataset.addTo+'/tracks',{trackId:addTo.dataset.track}); $('#simple-dialog').close(); await refresh(); return toast('已加入歌单'); }
  const remove = e.target.closest('[data-delete-track]'); if(remove)return simple('从音乐库移除？',`<p class="muted">仅移除会保留原文件；同时删除会将音频及同名歌词文件移到回收站。共用音频不会删除，文件夹共用的封面会保留。</p><button class="secondary full-width" data-confirm-remove="${remove.dataset.deleteTrack}">仅从音乐库移除</button><button class="secondary danger full-width" data-confirm-remove="${remove.dataset.deleteTrack}" data-remove-files="true">同时删除本地音频与同名歌词</button>`);
  const confirm = e.target.closest('[data-confirm-remove]'); if (confirm) { const id = confirm.dataset.confirmRemove,withFiles=confirm.dataset.removeFiles==='true';const result=await api('/tracks/'+id,{method:'DELETE',body:JSON.stringify({files:withFiles})}); if (state.current?.id === id) { audio.pause(); audio.removeAttribute('src'); audio.load(); state.current = null; state.lyrics = []; state.lyricText = ''; renderLyrics(); } state.queue = state.queue.filter(x=>x!==id); $('#simple-dialog').close(); await refresh(); renderQueue(); if(withFiles)return toast(result.removed?`已从音乐库移除，并删除 ${result.removed} 个本地文件`:'已从音乐库移除，但没有找到可删除的本地文件'); return toast('已从音乐库移除'); }
  const batchRemove = e.target.closest('[data-batch-remove]');
  if(batchRemove){
    const ids=[...(selectedLocal()||[])];
    if(!ids.length)return;
    const withFiles=batchRemove.dataset.removeFiles==='true';
    batchRemove.disabled=true;
    let done=0,files=0,failed=0;
    for(const id of ids){
      try{
        const result=await api('/tracks/'+id,{method:'DELETE',body:JSON.stringify({files:withFiles})});
        done++;files+=result.removed||0;
        if(state.current?.id===id){audio.pause();audio.removeAttribute('src');audio.load();state.current=null;state.lyrics=[];state.lyricText='';}
        state.queue=state.queue.filter(x=>x!==id);
      }catch{failed++;}
    }
    localBatch=null;$('#simple-dialog').close();
    await refresh();renderQueue();
    return toast(`已删除 ${done} 首${withFiles&&files?'，移除 '+files+' 个本地文件':''}${failed?'，'+failed+' 首未能删除':''}`);
  }
  if(e.target.closest('[data-list-more]')){listLimit+=200;return render();}
  const reviewDuplicates=e.target.closest('[data-review-duplicates]'); if(reviewDuplicates)return openDuplicates(pendingDuplicates);
  const confirmDuplicates=e.target.closest('[data-confirm-duplicates]'); if(confirmDuplicates)return applyDuplicates();
  const revoke = e.target.closest('[data-revoke]'); if (revoke) { await api('/devices/'+revoke.dataset.revoke,{method:'DELETE'}); await render(); return toast('已移除设备'); }
  if (e.target.closest('#new-playlist-inline')) return createPlaylistDialog();
  if (e.target.closest('#confirm-delete-playlist')) { await api('/playlists/'+state.view,{method:'DELETE'}); $('#simple-dialog').close(); await refresh(false); return navigate('library'); }
  if(e.target.closest('#qq-info')){ $('#account-body').innerHTML='<h3>QQ 登录需要先申请应用</h3><p>当前没有已通过审核的 QQ 互联应用，因此尚不能发起真实授权。</p><ol><li>在 QQ 互联注册开发者，完成资质审核。</li><li>创建应用，填写名称、域名和实际部署的回调地址，按平台要求提交审核。</li><li>审核通过后，在服务端配置 App ID、App Key 和回调地址，再联调登录。请勿把密钥发到聊天或放入分享包。</li></ol><p>QQ 登录用于识别 Earloom 账号，不会同时获得网易云或酷狗的私人歌单权限。这些平台需要分别接入。</p><p><a href="https://wiki.connect.qq.com/准备工作_oauth2-0/" target="_blank" rel="noopener noreferrer">QQ 互联官方申请说明</a></p><button class="secondary" id="qq-back">返回账号登录</button>';return;}
  if(e.target.closest('#qq-back'))return accountDialog();
  if (e.target.closest('#effects-toggle')) return toggleEffects();
  if (e.target.closest('#background-settings')) { if(state.uploading)return toast('请等待文件传输完成');return post('/desktop',{action:'hide'}); }
  if (e.target.closest('#logout')) { audio.pause(); await post('/auth/logout'); location.reload(); }
}));
document.addEventListener('submit',e=>{
  if (e.target.id === 'auth-form') {
    e.preventDefault(); const form = e.target, submit = form.querySelector('[type=submit]'); submit.disabled = true;
    const input = Object.fromEntries(new FormData(form));
    post('/auth/'+form.dataset.mode,input).then(async data=>{ audio.pause(); audio.removeAttribute('src'); audio.load(); state.current = null; state.queue = []; state.lyrics = []; state.lyricText = ''; state.user = data.user; $('#account-dialog').close(); state.view = 'home'; await refresh(); renderQueue(); renderLyrics(); toast('欢迎，'+data.user.name); }).catch(err=>{ $('#auth-error').textContent = err.message; }).finally(()=>{submit.disabled=false;});
  }
  if (e.target.id === 'playlist-form') {
    e.preventDefault(); const input = Object.fromEntries(new FormData(e.target)); const button = e.target.querySelector('button'); button.disabled = true;
    post('/playlists',input).then(async data=>{ $('#simple-dialog').close(); await refresh(false); await navigate(data.id); toast('歌单已创建'); }).catch(e=>{ $('#playlist-error').textContent = e.message; }).finally(()=>button.disabled=false);
  }
});
$('#account-button').onclick = ()=>accountDialog(); $('#import-top').onclick = ()=>guarded(importDialog); $('#new-playlist').onclick = createPlaylistDialog;
$('#mobile-home').onclick = ()=>guarded(()=>navigate('home'));
$('#play').onclick = ()=>guarded(togglePlay); $('#prev').onclick = ()=>guarded(()=>next(-1)); $('#next').onclick = ()=>guarded(()=>next());
$('#scene-art').onclick=openLyrics;
let shelfWheel=0,shelfPending=0;
$('#scene-shelves').addEventListener('wheel',event=>{event.preventDefault();if(Math.abs(event.deltaY)<8||Date.now()-shelfWheel<350)return;shelfWheel=Date.now();const ids=state.queue.length?state.queue:state.tracks.map(t=>t.id);const index=ids.indexOf(state.current?.id),target=Math.max(0,Math.min(ids.length-1,index+(event.deltaY>0?1:-1)));if(target===index)return;clearTimeout(shelfPending);shelfPending=setTimeout(()=>guarded(()=>playId(ids[target],ids,{showScene:false})),100);},{passive:false});
$('#shuffle').onclick=()=>setMode(state.shuffle?'order':'random');
$('#repeat').onclick=()=>setMode(state.repeat===2?'order':'single');
function cycleMode(){setMode(state.shuffle?'single':state.repeat===2?'order':'random');}
$('#playback-mode').onclick=cycleMode;
$('#stage-mode').onclick=cycleMode;
document.addEventListener('change',event=>{if(event.target.id==='intro-mode'){localStorage.setItem('minelink-intro-mode',event.target.value);toast('已保存，下次打开时生效');}});
function syncPlaybackMode(){if(audio.native)audio.command({action:'mode',repeat:state.repeat,shuffle:state.shuffle}).catch(e=>toast(e.message));}
$('#now-favorite').onclick = ()=>state.current ? guarded(()=>favorite(state.current.id)) : toast('请先选择歌曲');
$('#lyrics-button').onclick = openLyrics; $('#now-art').onclick = openLyrics; $('#now-title').onclick = openLyrics; $('#import-lyrics').onclick = ()=>chooseLyrics(state.current?.id);
$('#queue-button').onclick=()=>setQueueOpen($('#queue-drawer').hidden);
$('#close-queue').onclick=()=>setQueueOpen(false);
$('#seek').oninput = ()=>{ if (Number.isFinite(audio.duration)) audio.currentTime = Number($('#seek').value)/1000*audio.duration; };
$('#stage-seek').oninput=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number($('#stage-seek').value)/1000*audio.duration;updateProgress();};
$('#stage-toggle').onclick=()=>guarded(togglePlay);
$('#stage-prev').onclick=()=>guarded(()=>next(-1));
$('#stage-next').onclick=()=>guarded(()=>next());
$('#desktop-lyrics-bar').onclick=$('#desktop-lyrics').onclick=()=>guarded(async()=>{
  await api('/desktop',{method:'POST',body:JSON.stringify({action:'desktop-lyrics'})});
  toast('已切换桌面歌词，可拖动歌词窗口调整位置');
});
const initialVolume = Number(localStorage.getItem('minelink-volume') ?? .8); audio.volume = Number.isFinite(initialVolume) ? Math.min(1,Math.max(0,initialVolume)) : .8; $('#volume').value = audio.volume;
function updateVolume() { $('#volume').style.setProperty('--value',audio.volume*100+'%'); $('#volume-button').innerHTML = icon(audio.muted || audio.volume === 0 ? 'mute' : 'volume'); }
$('#volume').oninput = ()=>{ audio.volume = Number($('#volume').value); audio.muted = false; localStorage.setItem('minelink-volume',audio.volume); updateVolume(); }; $('#volume-button').onclick = ()=>{ audio.muted = !audio.muted; updateVolume(); };
$('#music-input').onchange = e=>guarded(()=>uploadFiles(e.target.files)); $('#lyrics-input').onchange = e=>guarded(async()=>{ const file = e.target.files[0]; if (file && lyricTarget) { await importLyrics(file,lyricTarget); await refresh(); toast('歌词已导入'); } });
$('#folder-input').onchange=e=>guarded(async()=>{
  const files=Array.from(e.target.files||[]);
  if(!files.length)return simple('没有读取到文件','<p class="muted">所选文件夹为空或无法读取，请选择实际存放音乐的文件夹。</p><button class="primary full-width" data-close="simple-dialog">知道了</button>');
  if(!files.some(f=>/\.(mp3|flac|m4a|mp4|aac|ogg|oga|opus|wav|wave|ape|wma|aif|aiff|aifc|wv|mka|webm|tta|dsf|dff|mpc|ac3|eac3|caf|amr|au|bin|lrc|cue)$/i.test(f.name))){
    simple('没有找到支持的音乐','<p class="muted">已读取 '+files.length+' 个文件，但没有找到 MP3、FLAC、M4A、AAC、OGG、OPUS、WAV、APE、WMA、CUE 或 LRC。请检查音乐文件的扩展名。</p><button class="primary full-width" data-close="simple-dialog">知道了</button>');
    e.target.value='';return;
  }
  toast('已读取 '+files.length+' 个文件，正在导入音乐…');await uploadFiles(files);
});
$('#cover-input').onchange=e=>guarded(async()=>{const file=e.target.files[0];if(!file||!coverTarget)return;const video=file.type?file.type.startsWith('video/'):/\.(mp4|webm|mov|m4v)$/i.test(file.name||'');toast(video?'正在处理视频封面，需要几秒…':'正在生成照片缩略图…');await uploadCover(coverTarget,file,coverScope);$('#simple-dialog').close();await refresh();renderQueue();toast(coverScope==='playlist'?(video?'视频封面已更新':'歌单封面已更新'):coverScope==='artist'?'已应用到同一歌手的歌曲':'歌曲封面已更新');});
$('#search').addEventListener('focus',()=>{if(!searchJourney)searchOrigin=navigationSnapshot();});
let searchTimer; $('#search').oninput = ()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>guarded(async()=>{if($('#search').value.trim()){if(!searchJourney){navigationHistory.scope(state.user?.id);navigationHistory.push(searchOrigin||{...navigationSnapshot(),query:''});searchJourney=true;discoveryBoundary=discovery.historyDepth();}closeListeningScene();state.view='home';}await render();}),350);};
document.querySelector('.brand').onclick = e=>{ e.preventDefault(); guarded(()=>navigate('home')); };
function bindAudio(target){
  for(const event of ['play','pause','seeked'])target.addEventListener(event,()=>saveBrowserPlayback(true));
  target.addEventListener('play',updatePlay);target.addEventListener('pause',updatePlay);
  target.addEventListener('play',()=>{const track=state.current;if(track&&!track.online){void refreshLocalLyrics(track.id).catch(()=>{});void refreshCurrentArtwork(track);}});
  target.addEventListener('ended',()=>{if(!target.native)guarded(()=>next(1,true));});
  target.addEventListener('error',()=>{if(target.currentSrc)toast('音频无法解码，请检查文件是否完整或尝试其他格式');updatePlay();});
  target.addEventListener('timeupdate',updateProgress);target.addEventListener('loadedmetadata',()=>{updateProgress();const id=state.current?.id;if(id&&!state.current.online&&target.duration>0)void refreshLocalLyrics(id).catch(()=>{});});
  if(target.native){
    target.addEventListener('trackchange',()=>guarded(adoptNativeTrack));
    target.addEventListener('modechange',()=>{state.repeat=target.snapshot.repeat||0;state.shuffle=Boolean(target.snapshot.shuffle);updateModeUI();syncRoundStatus();});
    target.addEventListener('roundchange',syncRoundStatus);
  }
}
let adoptVersion=0;
async function adoptNativeTrack(){
 const version=++adoptVersion;recognitionWatch++;updateRecognition(undefined);state.lyrics=[];state.lyricText='';
  const fresh=audio.snapshot;state.queue=fresh.queue||state.queue;state.repeat=fresh.repeat||0;state.shuffle=Boolean(fresh.shuffle);
  updateModeUI();
  $('#shuffle').classList.toggle('selected',state.shuffle);$('#repeat').classList.toggle('selected',state.repeat>0);
  const id=fresh.trackId;state.motionProfile=null;state.current=state.tracks.find(t=>t.id===id)||remoteTracks.get(id)||null;if(!state.current&&id?.startsWith('online-')){const remote=await api('/online/tracks/'+id).catch(()=>null);if(version!==adoptVersion)return;if(remote){rememberOnline([remote]);state.current=remote;}}updateNow();updatePlay();renderQueue();
  renderLyrics();
  if(id){const data=await api(state.current?.online?'/online/tracks/'+id+'/lyrics':localLyricEndpoint(id)).catch(error=>{if(version===adoptVersion)toast(error.message);return {lyrics:''};});if(version===adoptVersion&&state.current?.id===id){watchRecognition(id,state.current?.online,data.recognition);applyTrackLyrics(data,state.current?.online);}}
  if(version!==adoptVersion)return;
  if(state.current&&!state.current.online&&audio.duration>0&&(!state.lyrics.length||state.lyrics.some(line=>line.lineOnly)))void refreshLocalLyrics(id).catch(()=>{});
  renderLyrics();syncTrackRowHighlight();updateHomeHero();
}
function updateProgress() {
  saveBrowserPlayback();
  if(document.body.classList.contains('background-mode'))return;
  const position=audio.currentTime,duration=audio.duration;
  const value=duration?Math.max(0,Math.min(1000,position/duration*1000)):0;
  for(const prefix of ($('#lyrics-dialog').open ? ['', 'stage-'] : [''])){
    $('#'+prefix+'elapsed').textContent=time(position);$('#'+prefix+'duration').textContent=time(duration);
    const seek=$('#'+prefix+'seek');seek.value=Number.isFinite(value)?value:0;seek.style.setProperty('--value',value/10+'%');
  }
  $('#desktop-lyrics').setAttribute('aria-pressed',String(Boolean(audio.snapshot?.desktopLyrics)));
  const desktopOn=Boolean(audio.snapshot?.desktopLyrics);$('#desktop-lyrics-bar').setAttribute('aria-pressed',String(desktopOn));$('#desktop-lyrics-bar').setAttribute('aria-label',desktopOn?'关闭桌面歌词':'显示桌面歌词');document.querySelectorAll('[data-toggle-desktop]').forEach(button=>{button.textContent=desktopOn?'关闭桌面歌词':'显示桌面歌词';button.setAttribute('aria-pressed',String(desktopOn));});
  syncLyrics();
}
bindAudio(audio);
function performanceMode() { const background = !nativeWindowBridge && (document.hidden || !document.hasFocus()); document.body.classList.toggle('background-mode',background); if (!background) { updateProgress(); syncLyrics(true); } }
document.addEventListener('visibilitychange',performanceMode); window.addEventListener('blur',performanceMode); window.addEventListener('focus',performanceMode);
installShortcuts({
 favorite:()=>state.current&&guarded(()=>favorite(state.current.id)),download:()=>nativeWindowBridge?.postMessage('shortcut-download'), 'lyrics-lock':()=>nativeWindowBridge?.postMessage('shortcut-lyrics-lock'),
  toggle:()=>guarded(togglePlay),previous:()=>guarded(()=>next(-1)),next:()=>guarded(()=>next()),
  'seek-back':()=>{audio.currentTime=Math.max(0,audio.currentTime-5);},
  'seek-forward':()=>{if(Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,audio.currentTime+5);},
  'volume-up':()=>{audio.volume=Math.min(1,audio.volume+.05);$('#volume').value=audio.volume;updateVolume();},
  'volume-down':()=>{audio.volume=Math.max(0,audio.volume-.05);$('#volume').value=audio.volume;updateVolume();},
  search:()=>{closeListeningScene();guarded(async()=>{if(state.view!=='home'){navigationHistory.scope(state.user?.id);navigationHistory.push(navigationSnapshot());searchJourney=true;discoveryBoundary=discovery.historyDepth();state.view='home';await render();}$('#search').focus();});},dismiss:()=>setQueueOpen(false),
  'desktop-lyrics':()=>{if(audio.native)guarded(()=>post('/desktop',{action:'desktop-lyrics'}));}
});
let dragDepth = 0, dropOverlay;
document.addEventListener('dragenter',e=>{ if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); dragDepth++; if (!dropOverlay) { dropOverlay = document.createElement('div'); dropOverlay.className = 'drop-overlay'; dropOverlay.textContent = '松开，把音乐带进来。'; document.body.append(dropOverlay); } });
document.addEventListener('dragover',e=>{ if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
document.addEventListener('dragleave',()=>{ if (--dragDepth <= 0) { dropOverlay?.remove(); dropOverlay = null; dragDepth = 0; } });
async function droppedFiles(entries,fallback){
  if(!entries.some(Boolean))return fallback;
  const files=[];
  async function walk(entry,parent=''){
    if(!entry)return;
    const name=parent+entry.name;
    if(entry.isFile){const file=await new Promise((resolve,reject)=>entry.file(resolve,reject));Object.defineProperty(file,'relativePath',{value:name});files.push(file);if(files.length>10000)throw new Error('文件夹超过 10000 个文件，请分批导入');}
    else if(entry.isDirectory){const reader=entry.createReader();while(true){const children=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));if(!children.length)break;for(const child of children)await walk(child,name+'/');}}
  }
  for(const entry of entries)await walk(entry);return files;
}
document.addEventListener('drop',e=>{e.preventDefault();dropOverlay?.remove();dropOverlay=null;dragDepth=0;const entries=Array.from(e.dataTransfer.items||[],item=>item.webkitGetAsEntry?.());const fallback=Array.from(e.dataTransfer.files);guarded(async()=>{toast('正在识别文件夹中的音乐…');await uploadFiles(await droppedFiles(entries,fallback));});});
if ('mediaSession' in navigator) {
  for (const [name,handler] of Object.entries({play:()=>audio.play().catch(()=>{}),pause:()=>audio.pause(),previoustrack:()=>guarded(()=>next(-1)),nexttrack:()=>guarded(()=>next()),seekbackward:()=>audio.currentTime=Math.max(0,audio.currentTime-5),seekforward:()=>{if(Number.isFinite(audio.duration)) audio.currentTime=Math.min(audio.duration,audio.currentTime+5);}})) { try { navigator.mediaSession.setActionHandler(name,handler); } catch {} }
}
let bootRunning=false,guestBootstrapAttempted=false;
async function autoPlayOnLaunch(){
 if(!window.minelinkPreferences?.general?.autoPlayOnLaunch||!audio.paused)return;
 if(!state.current&&!visibleTracks().length)return;
 await togglePlay();
}
async function boot() {
  if(bootRunning)return;bootRunning=true;
  icons(); updateVolume(); applyEffects();
  try {
    let lastLocalError=null,ready=false;
    for(let attempt=0;attempt<6&&!ready;attempt++){
      try{
        const session=await api('/session');
        if(session.user)state.user=session.user;
        else if(!guestBootstrapAttempted){guestBootstrapAttempted=true;state.user=(await post('/auth/guest')).user;}
        if(!state.user)throw new Error('本地听众会话尚未准备好');
        await refresh();ready=true;
      }catch(error){
        lastLocalError=error;
        nativeWindowBridge?.postMessage({type:'startup-failure',step:'local-library',attempt:attempt+1,reason:String(error.message||error).slice(0,240)});
        if(attempt<5)await new Promise(resolve=>setTimeout(resolve,Math.min(1600,250*Math.pow(2,attempt))));
      }
    }
    if(!ready)throw lastLocalError||new Error('本地曲库暂时未就绪');
    let engine={available:false,ready:false};try{engine=await api('/player');}catch(error){nativeWindowBridge?.postMessage({type:'startup-failure',step:'native-player',reason:String(error.message||error).slice(0,240)});}
    if(engine.available&&engine.ready){
      const savedVolume=audio.volume;
      audio=new NativeAudio({request:api,getMode:()=>({queue:state.queue,repeat:state.repeat,shuffle:state.shuffle}),onError:e=>toast(e.message)});
      bindAudio(audio);audio.start(engine);if(!engine.trackId&&!engine.occupied)audio.volume=savedVolume;
      document.body.classList.add('native-mode');$('#background-button').hidden=true;$('#quit-button').hidden=true;
      if(engine.trackId)await adoptNativeTrack();updatePlay();updateVolume();$('#volume').value=audio.volume;
    }else{
      let saved;try{saved=JSON.parse(localStorage.getItem('minelink-playback-'+state.user.id)||'null');}catch{}
      if(saved){
        state.shuffle=Boolean(saved.shuffle);state.repeat=saved.repeat===2?2:0;browserSeen=new Set(noRepeat?(saved.noRepeat===true?saved.seen||[]:[saved.trackId]):[]);
        state.queue=(saved.queue||[]).filter(id=>state.tracks.some(t=>t.id===id));
        const track=state.tracks.find(t=>t.id===saved.trackId);
        if(track){
          state.current=track;audio.src='/api/tracks/'+track.id+'/audio';audio.volume=saved.volume??.8;
          audio.addEventListener('loadedmetadata',()=>{audio.currentTime=Math.min(saved.position||0,audio.duration||Infinity);/* Restored sessions wait for explicit play. */},{once:true});
          const lyrics=await api(localLyricEndpoint(track.id));applyTrackLyrics(lyrics,false);updateNow();renderLyrics();
        }
      }
    }
    updateModeUI();
    const savedSurface=localStorage.getItem('minelink-surface-'+state.user.id)||(localStorage.getItem('minelink-stage-'+state.user.id)==='open'?'lyrics':'home');
    const view=localStorage.getItem('minelink-view-'+state.user.id);
    if(view==='settings'&&!mobile)localStorage.setItem('minelink-view-'+state.user.id,'home');
    else if(view&&(['home','library','favorites','devices','settings','downloads'].includes(view)||findPlaylist(view)))await navigate(view,{record:false});
    if(nativeWindowBridge)requestAnimationFrame(()=>requestAnimationFrame(()=>nativeWindowBridge.postMessage('view-painted')));
    const restoreFocus=new URLSearchParams(location.search).get('focus')==='1'||localStorage.getItem('minelink-focus-open')==='on';
    if(state.current&&(['scene','lyrics'].includes(savedSurface)||restoreFocus)){
      if(restoreFocus)startFocusListening();else if(savedSurface==='lyrics')openLyrics();else openListeningScene();
    }
    renderQueue();
    document.dispatchEvent(new Event('minelink-ready'));
    void autoPlayOnLaunch();
  }
  catch(e) {
    document.dispatchEvent(new Event('minelink-ready'));
    $('#library-count').textContent=state.tracks.length?String(state.tracks.length):'—';
    const view=$('#view-content'),notice=document.createElement('p'),retry=document.createElement('button');
    notice.className='muted';notice.setAttribute('role','status');notice.textContent='本地曲库暂时未就绪，Earloom 正在保留已有资料。';
    retry.className='secondary';retry.textContent='重新连接本地曲库';retry.onclick=()=>void boot();
    view.replaceChildren(notice,retry);
    nativeWindowBridge?.postMessage({type:'startup-failure',step:'local-library-final',reason:String(e.message||e).slice(0,240)});
  }finally{bootRunning=false;}
}
function applyEffects(){document.body.classList.toggle('effects-off',!state.effects);document.body.classList.toggle('depth-on',state.effects);$('#effects-quick').hidden=mobile;$('#effects-quick').setAttribute('aria-pressed',state.effects);$('#effects-quick span').textContent=state.effects?'已开启':'已关闭';$('#effects-toggle')?.setAttribute('aria-checked',state.effects);}
function toggleEffects(){if(mobile)return;state.effects=!state.effects;localStorage.setItem('minelink-effects',state.effects?'on':'off');resetTilt();applyEffects();toast(state.effects?'立体交互已开启，后台仍自动节能':'已关闭立体交互');}
$('#effects-quick').onclick=toggleEffects;
$('#background-button').onclick=()=>guarded(async()=>{if(state.uploading)return toast('请等待传输完成后再收起界面');await post('/desktop',{action:'hide'});});
let tiltCard,tiltFrame,lastTilt=0,pointer,tiltBounds;
function resetTilt(){if(tiltFrame)cancelAnimationFrame(tiltFrame);tiltFrame=0;if(tiltCard){tiltCard.classList.remove('is-tilting');for(const key of ['--tilt-x','--tilt-y','--shine-x','--shine-y','--shift-x','--shift-y'])tiltCard.style.removeProperty(key);}tiltCard=null;}
document.addEventListener('pointermove',e=>{
  const quality=document.documentElement.dataset.visualQuality;
  if(!state.effects||quality==='lowest'||mobile||document.body.classList.contains('background-mode')||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  if(e.target.closest('[data-cover-gesture]')){if(tiltCard)resetTilt();return;}
  // Keep the untransformed hit area stable while its painted surface tilts.
  const inside=tiltCard?.isConnected&&tiltBounds&&e.clientX>=tiltBounds.left&&e.clientX<=tiltBounds.right&&e.clientY>=tiltBounds.top&&e.clientY<=tiltBounds.bottom;
  const card=inside?tiltCard:e.target.closest('.feature,.hero,.brand');
  if(card!==tiltCard){resetTilt();tiltCard=card;if(card){tiltBounds=card.getBoundingClientRect();card.classList.add('is-tilting');}}if(!card)return;
  pointer={x:e.clientX,y:e.clientY};if(tiltFrame||quality==='low'&&performance.now()-lastTilt<38)return;
  tiltFrame=requestAnimationFrame(()=>{tiltFrame=0;lastTilt=performance.now();if(!tiltCard||!tiltBounds)return;const r=tiltBounds;const x=Math.max(-.5,Math.min(.5,(pointer.x-r.left)/r.width-.5)),y=Math.max(-.5,Math.min(.5,(pointer.y-r.top)/r.height-.5));tiltCard.style.setProperty('--tilt-x',(-y*8).toFixed(2)+'deg');tiltCard.style.setProperty('--tilt-y',(x*10).toFixed(2)+'deg');});
});
window.addEventListener('minelink-preferences',resetTilt);
window.addEventListener('blur',resetTilt);document.addEventListener('pointerleave',resetTilt);
window.addEventListener('pagehide',()=>saveBrowserPlayback(true));
async function refreshAppMemory(){
 const button=$('.app-memory');
 if(!audio.native||!state.user||document.hidden||!document.hasFocus()||!button.checkVisibility())return;
 try{const stats=await api('/stats');button.textContent='内存 '+stats.ramPercent+'% · '+stats.totalMB+' MB';button.title='本应用 '+stats.totalProcesses+' 个进程的工作集合计约 '+stats.totalMB+' MB，占物理内存 '+stats.ramPercent+'%（共 '+stats.ramTotalMB+' MB）；最多延迟约 10 秒，共享页可能重复计数。点击查看详情';}catch{}
}
let watchVersion=null;
async function pollAutoImport(){
 if(!state.user||state.uploading||document.hidden)return;
 try{
  const data=await api('/library/watch');
  const groups=data.groups?.length?data.groups:null;
  if(watchVersion===null){
   watchVersion=data.version;
   if(groups){await api('/library/watch',{method:'POST',body:JSON.stringify({action:'ack'})});await openDuplicates(groups);}
   return;
  }
  if(data.version>watchVersion){
   const last=data.recent?.[0];
   watchVersion=data.version;
   await refresh();
   if(last?.added)toast(`自动识别到 ${last.added} 首新歌，已加入音乐库`);
   if(groups){await api('/library/watch',{method:'POST',body:JSON.stringify({action:'ack'})});await openDuplicates(groups);}
  }
 }catch{}
}
setInterval(refreshAppMemory,10000);window.addEventListener('focus',refreshAppMemory);
document.addEventListener('minelink-library-changed',()=>guarded(()=>refresh()));
boot().then(refreshAppMemory).then(()=>{pollAutoImport();setInterval(pollAutoImport,12000);});






if(nativeWindowBridge){

 document.addEventListener('change',event=>{if(event.target.id==='close-preference')nativeWindowBridge.preference({action:'set',value:event.target.value});});
}

installImageVisibilityBudget();
installGlassMotion(nativeWindowBridge);
installPlaylistDrag($('#view-content'),async (target,trackId,targetId,after)=>{
 const library=target==='library';
 try{
  const result=await api(library?'/library-order':'/playlists/'+target,{method:'PATCH',body:JSON.stringify({trackId,targetId,after})});
  if(library)state.libraryOrder=result.ids;
  else if(state.view===target)state.playlistIds=result.ids;
 }catch(error){if(library||state.view===target)await refresh(false);toast(error.message);}
 if(library||state.view===target)await render();
});
installFocusStage({getState:()=>({track:state.current,lyrics:state.lyrics,lyricDetails:currentLyricDetails,time:audio.currentTime,duration:audio.duration,paused:audio.paused,lyricOffset:lyricOffset(),motionProfile:state.motionProfile,analysisStatus:state.analysisStatus}),onOffset:setLyricOffset,onExit:()=>guarded(returnToHall),getQueue:()=>{const tracks=new Map(state.tracks.map(t=>[t.id,t]));return state.queue.map(id=>tracks.get(id)||remoteTracks.get(id)).filter(Boolean);},playFromQueue:id=>guarded(()=>playId(id,undefined,{fromQueue:true}))});

document.addEventListener('change',event=>{if(event.target.id==='focus-preference')localStorage.setItem('minelink-focus-auto',event.target.value);});


function updateStageAnalysis(){
 const controls=$('#stage-analysis');
 controls.hidden=!nativeWindowBridge||!state.current||Boolean(state.current.online)||!state.lyrics.some(line=>line.lineOnly&&line.text);
}
function watchAnalysis(id,start=false){
 if(start===true){$('#stage-analysis-status').textContent='准备校准';}
 watchTrackAnalysis(id,{api,start:Boolean(start),catalogOnly:start==='catalog',current:()=>state.current?.id,status:value=>{state.analysisStatus=value;const output=document.querySelector('#analysis-status');if(output)output.textContent=value;if($('#lyrics-dialog').open)$('#stage-analysis-status').textContent=/^尚未校准/.test(value)?'':value;},apply:result=>{state.lyrics=playbackLyrics(result);state.motionProfile=result.motion;renderLyrics();}});}

document.addEventListener('minelink-focus-mode',event=>{if(!event.detail.active){stopTrackAnalysisWatch();state.analysisStatus='本地识别已停止 · 已完成结果保留';}});
document.addEventListener('minelink-analyse-current',()=>{if(state.current&&document.body.classList.contains('focus-listening'))watchAnalysis(state.current.id,true);});
// Shared themed hints follow the same labels used by keyboard and screen readers.
{
 let timer,hint,owner;
 const hide=()=>{clearTimeout(timer);hint?.remove();hint=null;owner=null;};
 const selector='button[aria-label],button[title],[data-tooltip]';
 const label=button=>(button.dataset.tooltip||button.title||button.getAttribute('aria-label')||'').trim();
 document.addEventListener('pointerover',event=>{
  const button=event.target.closest(selector);
  if(button===owner)return;
  hide();
  if(!button||!label(button))return;
  if(button.title){if(!button.dataset.tooltip)button.dataset.tooltip=button.title;button.removeAttribute('title');}
  owner=button;
  timer=setTimeout(()=>{
   const text=label(button);
   if(owner!==button||!button.isConnected||!text||!button.matches(':hover'))return;
   hint=document.createElement('div');hint.className='minelink-tooltip';hint.setAttribute('role','tooltip');hint.textContent=text;
   (button.closest('dialog[open]')||document.body).append(hint);
   const r=button.getBoundingClientRect(),w=hint.offsetWidth,h=hint.offsetHeight;
   hint.style.left=Math.max(10,Math.min(innerWidth-w-10,r.left+r.width/2-w/2))+'px';
   hint.style.top=(r.top>=h+18?r.top-h-10:Math.min(innerHeight-h-8,r.bottom+10))+'px';
  },350);
 });
 document.addEventListener('pointerout',event=>{if(owner&&!owner.contains(event.relatedTarget))hide();});
 document.addEventListener('scroll',hide,true);document.addEventListener('pointerdown',hide,true);window.addEventListener('blur',hide);
}

document.addEventListener('contextmenu',event=>{
 const online=event.target.closest('.discovery-card');if(online){if(online.closest('[data-selecting]')){event.preventDefault();return;}const id=online.querySelector('[data-online-play]')?.dataset.onlinePlay;if(id){event.preventDefault();trackMenu(id);}return;}
 const row=event.target.closest('.track-row,.queue-item,.album-card');if(!row)return;
 const target=row.matches('[data-play]')?row:row.querySelector('[data-play]');const id=target?.dataset.play;
 if(id&&(state.tracks.some(t=>t.id===id)||remoteTracks.has(id))){event.preventDefault();trackMenu(id);}
});
document.addEventListener('click',event=>{
 const play=event.target.closest('[data-menu-play]'),next=event.target.closest('[data-menu-next]'),queueAdd=event.target.closest('[data-menu-queue]');
 if(play)guarded(async()=>{document.querySelector('#simple-dialog').close();await playId(play.dataset.menuPlay);});
 if(next)guarded(async()=>{const id=next.dataset.menuNext;if(audio.native){const fresh=await audio.command({action:'enqueue',trackId:id});audio.consume(fresh);}else{state.queue=state.queue.filter(x=>x!==id);state.queue.splice(state.queue.indexOf(state.current?.id)+1,0,id);}document.querySelector('#simple-dialog').close();renderQueue();toast('已设为下一首播放，播放模式保持不变');});
 if(queueAdd)guarded(async()=>{
  const id=queueAdd.dataset.menuQueue,title=document.querySelector('#simple-dialog h2')?.textContent||'这首歌';
  const empty=!state.queue.length;
  if(audio.native){const fresh=await audio.command({action:'append',trackId:id});audio.consume(fresh);state.queue=fresh.queue||state.queue;}
  else if(empty)state.queue=[id];
  else state.queue=state.queue.filter(key=>key!==id).concat(id);
  document.querySelector('#simple-dialog').close();
  renderQueue();
  toast(empty?'当前没有播放队列，已新建队列并加入「'+title+'」':'已添加到正在播放列表末尾：'+title);
 });
});

document.addEventListener('change',event=>{if(event.target.id==='local-library')guarded(async()=>{await api('/local-libraries',{method:'POST',body:JSON.stringify({id:event.target.value})});location.reload();});});

nativeWindowBridge?.addEventListener('message',event=>{if(event.data?.type==='shortcut-notice')toast({'toggle':'播放 / 暂停','next':'下一首','previous':'上一首','volume-up':'增大音量','volume-down':'减小音量'}[event.data.action]||'快捷键操作');if(event.data?.type==='shortcut'){if(event.data.action==='favorite'&&state.current)guarded(()=>favorite(state.current.id));if(event.data.action==='download'){if(state.current?.online){const button=document.createElement('button');button.dataset.onlineDownload=state.current.id;button.hidden=true;document.body.append(button);button.click();setTimeout(()=>button.remove(),1000);}else toast('当前歌曲已是本地文件');}}});

document.addEventListener('minelink-open-preferences',event=>guarded(async()=>{
 const tab={'open-taskbar-preferences':'taskbar','open-audio-preferences':'audio'}[event.detail];
 if(!mobile)return openSettings(tab);
 await navigate('settings');
 if(tab)preferences.showTab(tab);
}));

// Explicit listening surfaces are reachable without leaving discovery through a song click.
document.addEventListener('click',event=>{const mode=event.target.closest('[data-listen-mode]')?.dataset.listenMode;if(!mode)return;if(mode==='minimal'){guarded(()=>post('/desktop',{action:'minimal'}));return;}if(!state.current){toast('先选择一首歌曲，再进入聆听模式');return;}if(mode==='focus')startFocusListening();else openListeningScene(nowCover());});

function startFocusListening(){
 closeListeningScene();
 document.dispatchEvent(new Event('minelink-focus-restore'));
}
async function returnToHall(){
 if($('#lyrics-dialog').open){$('#lyrics-dialog').close();return;}
 closeListeningScene();
 if(state.view==='home'&&!$('#search').value.trim()&&!discovery.hasDetail())return;
 discovery.reset();await navigate('home');
}
document.addEventListener('minelink-return-home',()=>guarded(returnToHall));
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||event.defaultPrevented||
    document.body.classList.contains('intro-active')||event.target.closest?.('[data-hotkey]'))return;

 const dialogs=[...document.querySelectorAll('dialog[open]')];
 const top=document.activeElement?.closest('dialog[open]')||dialogs.at(-1);
 event.preventDefault();
 event.stopImmediatePropagation();
 if(previewRoot.hasAttribute('data-background-preview')){guarded(toggleBackgroundPreview);return;}
 if(top===settingsDialog){
  const trigger=settingsDialog.querySelector('.rounded-select[aria-expanded=true]');
  if(trigger){trigger.click();trigger.focus();return;}
 }
 if(top&&top.id!=='lyrics-dialog'){
  if(top.dispatchEvent(new Event('cancel',{cancelable:true})))top.close();
  return;
 }
 if(document.body.classList.contains('focus-listening')){
  if(document.dispatchEvent(new Event('minelink-close-focus-panel',{cancelable:true})))guarded(returnToHall);
  return;
 }
 if(top){top.close();return;}
 if(!$('#queue-drawer').hidden){setQueueOpen(false);return;}
 if(document.body.classList.contains('scene-mode')){if(!roamingStage?.dismissPanel())closeListeningScene();return;}
 if(navigatingBack)return;
 navigationHistory.scope(state.user?.id);
 if(state.view==='home'&&discovery.historyDepth()>discoveryBoundary&&discovery.back())return;
 const previous=navigationHistory.pop();
 if(previous){
  navigatingBack=true;
  clearTimeout(searchTimer);
  guarded(async()=>{try{await navigate(previous.view,{record:false,restore:previous});}finally{navigatingBack=false;}});
  return;
 }
 if(state.view==='home')discovery.back();
},true);

document.addEventListener('click',event=>{const id=event.target.closest('[data-reveal-track]')?.dataset.revealTrack;if(id)guarded(()=>post('/tracks/'+id+'/location',{}));const job=event.target.closest('[data-reveal-download]')?.dataset.revealDownload;if(job)guarded(()=>post('/download-history/'+job+'/location',{}));const share=event.target.closest('[data-history-share]');if(share)guarded(async()=>{const text=share.dataset.historyShare;if(window.minelinkBridge?.copySong)await window.minelinkBridge.copySong(text);else await navigator.clipboard.writeText(text);toast('歌曲信息已复制');});});



