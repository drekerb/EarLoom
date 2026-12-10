import {confirmRepeatDownload,installBatchDownloads} from '/batch-actions.mjs';
import {engineOptions} from '/custom-sources-ui.mjs';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import {applyTheme,themeChoices,animateFavorite} from '/theme.mjs';
import {installAppleMusic} from '/apple-music-ui.mjs';
const chartSources=new Set(['wy','kg','tx']);
const accountSources={wy:'网易云',tx:'QQ 音乐',kg:'酷狗'};
const chartImage=(source,id)=>`/api/online/chart-image/${escape(source)}/${escape(id)}`;
const updateDate=value=>value?.includes('T')?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date(value)):value?.slice(0,10)||'';
const chartDate=chart=>[updateDate(chart.updated),chart.frequency].filter(Boolean).join(' · ');
const refreshButton='<button class="secondary" data-refresh-discovery>刷新</button>';
const rendered=new WeakMap();

const chinaDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'});
const chinaTime=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const lastChecked=new WeakMap();
function freshness(part,feed){
 if(feed?.checkedAt)lastChecked.set(part,feed.checkedAt);
 const time=lastChecked.get(part);
 return time?`<span class="feed-time">${feed?'获取于 ':'刷新失败 · 上次获取于 '}<time datetime="${new Date(time).toISOString()}">${chinaTime.format(time)}</time></span>`:'';
}
function playlistUpdate(value){
 if(!value)return '平台未公布更新';
 const date=new Date(value);
 return Number.isFinite(date.getTime())?'更新于 '+chinaDay.format(date):'平台未公布更新';
}

function replaceContent(node,markup){
 if(rendered.get(node)===markup)return;
 node.innerHTML=markup;
 rendered.set(node,markup);
}

export function installDiscovery({api,play,remember,refresh,toast,onResults=()=>{}}){
 let searchKind='songs',continuation,controller,source=localStorage.getItem('minelink-online-source')||'kg',page=1,currentQuery='',sources=[],folder='',generation=0,selected=null,listPage=1;
 let reloadDiscovery;
 const batch=installBatchDownloads({api,approveDownload,refresh,toast});
 function songList(tracks,kind,id='',collection=null,grid='compact-songs'){
  if(!tracks.length)return '';
  const key=JSON.stringify([source,kind,id]);
  return batch.list(key,tracks.length,collection,'<div class="discovery-grid '+grid+'">'+rows(tracks,key)+'</div>');
 }
 const appleUI=installAppleMusic({api,toast,refresh,approveDownload,downloadCollection:collection=>batch.configure({collection:{...collection,source:'apple'}},'legacy','Apple Music 账号授权'),remount:()=>{selected=null;page=1;return mount(currentQuery);}});
 let sharedTrack=null,downloadEngine='legacy',customEngines=[],musicdlAvailable=false;const customSupports=t=>{const e=customEngines.find(e=>e.id===downloadEngine);return (e?.available??e?.status==='ready')&&t.mediaKind!=='video'&&(e.kind==='MusicFree'?t.source===e.id:e.platforms.includes(t.source));};const engineName=()=>customEngines.find(e=>e.id===downloadEngine)?.name||(downloadEngine==='musicdl'?'musicdl':downloadEngine==='qingting'?'青听聚合源':downloadEngine==='lx'?'洛雪引擎':downloadEngine==='wy-engine'?'网易云引擎':downloadEngine==='kg-engine'?'酷狗引擎':downloadEngine==='qishui-engine'?'汽水引擎':'原下载工具');
 const musicdlSupports=t=>['kg','wy','tx','mg','qishui','kw','fivesing','audius','jiosaavn','jamendo'].includes(t.source)&&t.mediaKind!=='video';
 const publicPlayback=new Set();let past=[];const currentStep=()=>({source,page,currentQuery,selected,listPage,searchKind,scroll:document.querySelector('main')?.scrollTop||0,windowScroll:window.scrollY});const rememberStep=()=>{past.push(currentStep());if(past.length>50)past.shift();};const restoreStep=s=>{({source,page,currentQuery,selected,listPage,searchKind}=s);};function goBack(){let previous=past.pop();if(!previous){if(!selected&&!currentQuery)return false;previous={...currentStep(),selected:null,currentQuery:'',page:1,scroll:0};}restoreStep(previous);const search=document.querySelector('#search');if(search)search.value=currentQuery;const task=mount(currentQuery),version=generation;Promise.resolve(task).then(()=>{if(version===generation&&document.querySelector('#online-discovery')){document.querySelector('main')?.scrollTo({top:previous.scroll||0,behavior:'instant'});window.scrollTo({top:previous.windowScroll||0,behavior:'instant'});}}).catch(e=>toast(e.message));return true;}
 const main=document.querySelector('main');applyTheme();
 const styleControls=()=>themeChoices();
 document.addEventListener('error',event=>{const image=event.target;if(image?.tagName==='IMG'&&image.closest('.discovery-art,.playlist-cover')){const fallback=document.createElement('span');fallback.className='cover-fallback';fallback.textContent='♪';image.replaceWith(fallback);}},{capture:true});
 function rows(tracks,key){for(const t of tracks)if(['catalog','preview','public'].includes(t.playbackMode))publicPlayback.add(t.id);while(publicPlayback.size>500)publicPlayback.delete(publicPlayback.values().next().value);return tracks.map(t=>`<article class="discovery-card${key&&batch.active(key)&&batch.picked(key,t.id)?' batch-row-picked':''}">${key?batch.checkbox(key,t):''}${t.rank?`<span class="chart-rank" aria-label="第 ${escape(t.rank)} 名">${escape(t.rank)}</span>`:''}<button class="discovery-song" data-online-play="${escape(t.id)}" aria-label="${key&&batch.active(key)?'选择':'播放'} ${escape(t.title)}" ${key&&batch.active(key)?'data-play-label="播放 '+escape(t.title)+'" aria-pressed="'+batch.picked(key,t.id)+'"':''}><span class="discovery-art"><img src="/api/online/tracks/${escape(t.id)}/image" loading="lazy" decoding="async" alt=""></span><span class="discovery-meta"><strong>${escape(t.title)}</strong><span>${escape(t.artist||'未知歌手')}</span></span></button><div class="discovery-card-actions"><span class="song-origin">${t.playbackMode==='preview'?'试听片段':t.playbackMode==='catalog'?'暂无可用音频':t.playbackMode==='public'?'平台音频':t.downloadedId?'本地歌曲':'在线歌曲'}</span><button class="icon-btn discovery-like ${t.favorite?'selected':''}" data-online-like="${escape(t.id)}" aria-label="${t.favorite?'取消收藏':'收藏'} ${escape(t.title)}" aria-pressed="${!!t.favorite}">♥</button><button class="${t.mediaKind==='video'?'secondary video-audio-download':'icon-btn'}" data-online-download="${escape(t.id)}" aria-label="${t.mediaKind==='video'?'下载音频':'下载'} ${escape(t.title)}" title="${t.mediaKind==='video'?'下载这条视频的音频':'下载歌曲'}" ${(downloadEngine==='wy-engine'||downloadEngine==='kg-engine'||downloadEngine==='qishui-engine')?false:(t.source.startsWith('custom-')&&downloadEngine!==t.source)||(downloadEngine.startsWith('custom-')?!customSupports(t):downloadEngine==='musicdl'?!musicdlSupports(t):downloadEngine==='qingting'?(!['wy','kg','tx','kw','mg','qishui'].includes(t.source)||['preview','public'].includes(t.playbackMode)||t.mediaKind==='video'):downloadEngine==='lx'?!musicdlSupports(t):(['preview','catalog','public'].includes(t.playbackMode)&&!['apple','qishui-video'].includes(t.downloadProvider)))?'disabled':''}>${t.mediaKind==='video'?'下载音频':'↓'}</button></div></article>`).join('');}
 const playlistImage=t=>`/api/online/playlist-image/${t.source}/${t.id}`;
 const count=n=>n>=1e8?(n/1e8).toFixed(1)+'亿':n>=1e4?(n/1e4).toFixed(1)+'万':String(n||0);
 function cards(values,personal=false){return values.map(t=>`<button class="playlist-card" data-open-playlist="${escape((personal?"account:":"")+t.id)}" data-source="${escape(t.source)}" aria-label="打开歌单 ${escape(t.title)}"><span class="playlist-cover"><img src="${personal?escape(t.image||"/icon.svg"):playlistImage(t)}" loading="lazy" decoding="async" alt=""><span class="playlist-play">▶</span>${t.plays==null?'':'<small>'+count(t.plays)+' 次播放</small>'}</span><strong>${escape(t.title)}</strong><span class="playlist-updated">${playlistUpdate(t.updated)}</span><span>${escape([t.creator,t.count!=null?t.count+' 首':(t.source==='apple'?'Apple Music 精选':t.source==='spotify'?'公开曲目':'')].filter(Boolean).join(' · '))}</span></button>`).join('');}


 function followLive(signal,load){
  let active,day,activeForce;
  const run=(force=false)=>{
   if(signal.aborted)return;
   const today=chinaDay.format(Date.now());
   if(!active){
    activeForce=force||day!==today;
    if(!activeForce)return Promise.resolve();
    active=load(activeForce).then(success=>{if(success!==false)day=today;}).finally(()=>{active=null;});
   }else if(force&&!activeForce){
    return active.then(()=>run(true));
   }
   return active;
  };
  const foreground=()=>{if(!document.hidden&&document.hasFocus())void run();};
  const timer=setInterval(foreground,60000);
  signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
  document.addEventListener('visibilitychange',foreground,{signal});
  window.addEventListener('focus',foreground,{signal});
  window.addEventListener('online',()=>{if(!document.hidden&&document.hasFocus())void run(true);},{signal});
  reloadDiscovery=()=>run(true);
  return run();
 }

 async function liveCharts(panel,signal,chartView){
  const body=panel.querySelector('[data-chart-body]');
  const status=panel.querySelector('[data-chart-status]');
  const isDetail=chartView?.startsWith('chart:');
  const endpoint=isDetail?`/online/charts/${source}/${chartView.slice(6)}?page=${page}`:`/online/charts?source=${source}`;
  try{
   const data=await api(endpoint,{signal});
   if(signal.aborted)return;
   const timestamp=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'}).format(new Date(data.checkedAt));
   status.textContent=`已获取平台榜单 · ${timestamp}`;
   if(isDetail){
    const chart=data.chart;
    remember(data.tracks);
    const prev=`<button class="secondary" data-online-page="-1" ${page<=1?'disabled':''}>上一页</button>`;
    const next=`<button class="secondary" data-online-page="1" ${!data.more?'disabled':''}>下一页</button>`;
    const cover=chart.image?`<img src="${chartImage(source,chart.id)}" alt="" decoding="async">`:'';
    replaceContent(body,`<header class="online-playlist-hero"><span class="playlist-cover">${cover}</span><div><h2>${escape(chart.title)}</h2><p>${escape(chartDate(chart))}</p><p class="playlist-description">${escape(String(chart.description||'').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,''))}</p></div></header>${songList(data.tracks,'chart',chart.id,{kind:'chart',source,id:chart.id},'playlist-songs')}${data.tracks.length?'':'<p class="muted">本页暂无可显示的歌曲。</p>'}<div class="discovery-pagination">${prev}<span>第 ${page} 页</span>${next}</div>`);
   }else{
    const charts=chartView==='charts'?data.charts:data.charts.slice(0,6);
    const grid=charts.map(chart=>`<button class="playlist-card" data-open-chart="${escape(chart.id)}" aria-label="打开榜单 ${escape(chart.title)}"><span class="playlist-cover">${chart.image?`<img src="${chartImage(source,chart.id)}" loading="lazy" decoding="async" alt="">`:''}<span class="playlist-play">▶</span></span><strong>${escape(chart.title)}</strong><span>${escape(chartDate(chart))}</span></button>`).join('');
    replaceContent(body,grid?'<div class="online-playlist-grid">'+grid+'</div>':'<p class="muted">平台暂未返回榜单。</p>');
   }
  }catch(error){
   if(signal.aborted)return;
   status.textContent='暂时无法更新榜单 · '+error.message;
   if(!rendered.has(body))body.textContent='点击「刷新」重试。';
   return false;
  }
 }

 async function liveHome(content,status,signal,force){
  const library=content.querySelector('[data-account-library]');
  const lists=content.querySelector('[data-discovery-lists]');
  const songs=content.querySelector('[data-discovery-songs]');
  const params=new URLSearchParams({source,page,daily:'1'});if(force)params.set('refresh','1');
  const accountName=accountSources[source];
  let account;
  if(accountName){
   try{account=await api('/online/account-discovery/'+source,{signal});}catch{}
   if(signal.aborted)return;
  }
  const personal=Boolean(account?.signedIn);
  const publicLists=!account?.playlists?.length;
  const privateLists=source==='wy'&&personal&&Array.isArray(account.library)?account.library:[];
  const likes=source==='wy'&&personal&&account.likedCount!=null?[{id:'likes',title:'我喜欢的歌曲',source,count:account.likedCount}]:[];
  const personalCards=[...likes,...privateLists];
  if(library){
   library.hidden=!personalCards.length;
   replaceContent(library,personalCards.length?'<div class="section-heading"><h3>账号歌单</h3></div><div class="online-playlist-grid">'+cards(personalCards,true)+'</div>':'');
  }
  const [listResult,songsResult]=await Promise.allSettled([
   publicLists?api('/online/playlists?'+params,{signal}):{playlists:account.playlists,checkedAt:account.checkedAt},
   account?.tracks?{tracks:account.tracks,checkedAt:account.checkedAt}:api('/online/recommendations?'+params,{signal}),
  ]);
  if(signal.aborted)return;
  const playlists=listResult.value?.playlists;
  const tracks=songsResult.value?.tracks;
  const listTitle=publicLists?'精选歌单':'推荐歌单';
  const songsTitle=account?.tracks?'每日推荐':source==='wy'?'网易云公开推荐':source==='apple'?'推荐歌曲':'歌单选曲';
  const feed=(part,title,result,markup)=>{
   let content=part.querySelector('.online-feed-content');
   if(!content){
    part.innerHTML=`<div class="section-heading"><h3>${title}</h3><div class="discovery-live-actions"><span data-feed-time aria-live="polite"></span>${part===lists?refreshButton:''}</div></div><div class="online-feed-content"></div>`;
    content=part.querySelector('.online-feed-content');
   }
   part.querySelector('h3').textContent=title;
   part.querySelector('[data-feed-time]').innerHTML=freshness(part,result);
   if(result||!rendered.has(content))replaceContent(content,markup);
  };
  const listMarkup=playlists?.length?'<div class="online-playlist-grid">'+cards(playlists)+'</div>':`<p class="muted">${playlists?'平台暂未返回歌单。':'歌单暂时无法获取。'}</p>`;
  feed(lists,listTitle,playlists?listResult.value:null,listMarkup);
  if(tracks)remember(tracks);
  feed(songs,songsTitle,tracks?songsResult.value:null,tracks?.length?songList(tracks,'recommendations',page):`<p class="muted">${tracks?'平台暂未返回歌曲。':'歌曲暂时无法获取。'}</p>`);
  status.textContent=personal?(accountName+' · '+(account.nickname||'已登录')):'平台公开内容';
  const tail=content.parentElement.querySelector('.discovery-pagination');
  if(playlists||!rendered.has(tail))replaceContent(tail,publicLists?'<button class="secondary" data-online-page="-1" '+(page<=1?'disabled':'')+'>← 上一页</button><span>第 '+page+' 页</span><button class="secondary" data-online-page="1" '+(listResult.value?.more?'':'disabled')+'>下一页 →</button>':'');
  return listResult.status==='fulfilled'&&songsResult.status==='fulfilled';
 }

 async function mount(query=''){
  appleUI.stop();continuation?.disconnect();controller?.abort();reloadDiscovery=null;const root=document.querySelector('#online-discovery');if(!root)return;const version=++generation;controller=new AbortController();const signal=controller.signal;if(query!==currentQuery){page=1;selected=null;currentQuery=query;}
  root.innerHTML=`<div class="section-heading"><div><h2>${query?'搜索音乐':selected?'歌单详情':'发现音乐'}</h2></div></div>${!query&&!selected?styleControls():''}<div class="listening-modes" aria-label="聆听方式"><button class="secondary" data-listen-mode="scene">唱片漫游</button><button class="secondary" data-listen-mode="focus">专注聆听</button>${window.minelinkBridge?.releaseEffects?'<button class="secondary" data-action="clear-effects-memory">清理特效内存</button>':''}<button class="secondary" data-listen-mode="minimal" aria-label="极简后台，关闭画面仅保留基本播放；从托盘恢复">极简后台</button></div><div class="discovery-toolbar"><div class="discovery-source-field"><label for="online-source">在线音乐</label><select id="online-source" aria-label="在线音源"></select></div>${selected?'<button class="secondary" data-playlist-back>← 返回歌单</button>':''}<div class="discovery-source-field"><label for="download-engine">下载工具</label><select id="download-engine" aria-label="下载工具"><option value="legacy">原下载工具</option><option value="musicdl">musicdl</option></select></div>${source==='qishui'?'<button class="secondary" data-qishui-import>粘贴汽水链接</button>':''}<div class="discovery-download-field"><button class="secondary" data-online-folder>下载目录</button><span class="online-folder" aria-label="当前下载目录"></span></div></div>${query&&source!=='musicdl'?'<div class="search-kind-tabs" aria-label="搜索类型"><button class="secondary" data-search-kind="songs" aria-pressed="'+(searchKind==='songs')+'">歌曲</button><button class="secondary" data-search-kind="playlists" aria-pressed="'+(searchKind==='playlists')+'">歌单</button><button class="secondary" data-search-kind="albums" aria-pressed="'+(searchKind==='albums')+'">专辑</button></div>':''}<p class="online-status" role="status">正在加载…</p><div class="online-playlist-content"></div><div class="discovery-pagination"></div><div class="online-favorites"></div>`;
  applyTheme();
  const alive=()=>version===generation&&root.isConnected;
  try{
   const status=await api('/online/status',{signal});if(!alive())return;sources=status.sources;folder=status.folder;downloadEngine=status.engine||'legacy';customEngines=status.customEngines||[];musicdlAvailable=status.musicdlAvailable;root.querySelector('#download-engine').innerHTML=engineOptions(status);root.querySelector('#download-engine').value=downloadEngine;root.querySelector('#download-engine [value=musicdl]').disabled=!status.musicdlAvailable;const available=sources.filter(s=>s.available);if(!available.some(s=>s.id===source))source=available[0]?.id||'kg';root.querySelector('#online-source').innerHTML=sources.map(s=>`<option value="${escape(s.id)}" ${s.id===source?'selected':''} ${!s.available?'disabled':''}>${escape(s.name)}${s.available?'':' · 尚未适配'}</option>`).join('');root.querySelector('.online-folder').textContent=folder;document.dispatchEvent(new Event('minelink-selects'));
   if(source==='apple'){await appleUI.mount(root);if(!alive())return;}
   if(source==='qishui'){const block=document.createElement('section');block.className='panel qishui-share-panel';block.innerHTML='<form data-qishui-share><label>听视频 · 汽水分享链接<input name="share" type="text" placeholder="粘贴汽水歌曲或视频的分享链接" required></label><button class="secondary" type="submit">在播放器内听</button></form><p class="muted">支持平台公开提供的歌曲和视频音频，试听按实际时长标记；暂不提供视频、小说的全站搜索与推荐。</p><div data-qishui-shared-result></div>';if(sharedTrack)block.querySelector('[data-qishui-shared-result]').innerHTML=songList([sharedTrack],'shared',sharedTrack.id);root.querySelector('.online-status').after(block);}
   const content=root.querySelector('.online-playlist-content');let more=false;
   const provider=sources.find(s=>s.id===source);if((source==='musicdl'||source.startsWith('custom-'))&&searchKind!=='songs')searchKind='songs';if(provider?.mode==='external'){root.querySelector('.online-status').textContent=provider.notice||'此平台内置搜索尚未接通';content.innerHTML='<p class="muted">'+escape(provider.notice||'当前无法在软件内获取此平台歌曲、歌单和推荐。此项尚未完成接入。')+'</p>';return;}
   const chartView=selected==='charts'||selected?.startsWith('chart:')?selected:null;
   if(chartSources.has(source)&&!query&&(!selected||chartView)){
    const status=root.querySelector('.online-status');
    if(chartView){
     root.querySelector('h2').textContent=chartView==='charts'?'榜单精选':'榜单详情';
     root.querySelector('[data-playlist-back]').textContent='← 返回';
    }else status.textContent='正在加载平台内容…';
    const chartControls=chartView?'':'<button class="secondary" data-open-charts>全部榜单</button>';
    content.innerHTML=`<section class="online-charts" aria-label="榜单精选"><div class="section-heading"><h3>${chartView?(chartView==='charts'?escape(provider?.name||'平台')+'榜单':'榜单歌曲'):'榜单精选'}</h3><div class="discovery-live-actions">${refreshButton}${chartControls}</div></div><p class="muted chart-status" data-chart-status role="status">正在获取平台榜单…</p><div data-chart-body></div></section>`;
    const panel=content.querySelector('.online-charts');
    if(!chartView){
     content.insertAdjacentHTML('beforeend',`<section class="online-feed" data-account-library hidden></section><section class="online-feed" data-discovery-lists></section><section class="online-feed" data-discovery-songs></section>`);
    }else status.textContent=provider?.name||'';
    await followLive(signal,async force=>(await Promise.all([liveCharts(panel,signal,chartView),chartView?null:liveHome(content,status,signal,force)])).every(entry=>entry!==false));
    if(!alive()||chartView)return;
    await renderFavorites(root,signal,alive);
    return;
   }
   if(query&&searchKind!=='songs'&&!selected){void api('/online/search?'+new URLSearchParams({source,q:query,page:1}),{signal}).then(result=>{if(alive())onResults({query,source,tracks:result.tracks});}).catch(error=>{if(error.name!=='AbortError'&&alive())onResults({query,source,tracks:[],error:true});});}
   if(selected?.startsWith('album:')){const id=selected.slice(6);const result=await api('/online/albums/'+source+'/'+id,{signal});if(!alive())return;remember(result.tracks);const t=result.album;root.querySelector('h2').textContent='专辑详情';root.querySelector('[data-playlist-back]').textContent='← 返回专辑搜索';content.innerHTML=`<header class="online-playlist-hero"><span class="playlist-cover"><img src="/api/online/album-image/${source}/${escape(t.id)}" alt="专辑封面"></span><div><h2>${escape(t.title)}</h2><p>${escape(t.creator)} · ${t.count} 首</p><p class="playlist-description">${escape(t.description)}</p></div></header>${songList(result.tracks,'album',id,{kind:'album',source,id})}`;if(source==='apple'&&t.count>result.tracks.length)appleUI.includeFullCollection('album',t);root.querySelector('.online-status').textContent=result.notice||provider?.notice||'点击歌曲播放';return;}
   if(query&&searchKind==='albums'){const result=await api('/online/album-search?'+new URLSearchParams({source,q:query,page}),{signal});if(!alive())return;content.innerHTML='<div class="online-playlist-grid">'+result.albums.map(t=>`<button class="playlist-card" data-open-album="${escape(t.id)}"><span class="playlist-cover"><img src="/api/online/album-image/${source}/${escape(t.id)}" alt="" loading="lazy" decoding="async"><span class="playlist-play">▶</span></span><strong>${escape(t.title)}</strong><span>${escape(t.creator)}${t.count?' · '+t.count+' 首':''}</span></button>`).join('')+'</div>';root.querySelector('.online-status').textContent=result.notice||('找到 '+result.albums.length+' 张专辑');root.querySelector('.discovery-pagination').innerHTML='<button class="secondary" data-online-page="-1" '+(page<=1?'disabled':'')+'>上一页</button><span>第 '+page+' 页</span><button class="secondary" data-online-page="1" '+(result.more?'':'disabled')+'>下一页</button>';return;}
   if(query&&searchKind==='playlists'&&!provider?.playlists){root.querySelector('.online-status').textContent='此平台当前提供歌曲搜索，请切换到歌曲。';return;}
   if(!query&&!selected&&!provider?.playlists){const result=await api('/online/search?'+new URLSearchParams({source,q:'热门',page}),{signal});if(!alive())return;remember(result.tracks);content.innerHTML='<div class="section-heading"><h3>热门歌曲</h3></div>'+songList(result.tracks,'popular',page);root.querySelector('.online-status').textContent=(provider?.notice||'')+' · 热门关键词歌曲，非个性化推荐';return;}
   if(query&&searchKind==='playlists'){const result=await api('/online/playlist-search?'+new URLSearchParams({source,q:query,page}),{signal});if(!alive())return;content.innerHTML='<div class="online-playlist-grid">'+cards(result.playlists)+'</div>';more=result.more;root.querySelector('.online-status').textContent=result.notice|| (result.playlists.length?'找到歌单，点击封面查看歌曲':'没有找到相关歌单，可换个关键词或音源');}
   else if(query){const result=await api('/online/search?'+new URLSearchParams({source,q:query,page}),{signal});if(!alive())return;remember(result.tracks);onResults({query,source,tracks:result.tracks});content.innerHTML=songList(result.tracks,'search',query,{kind:'search',source,query});more=result.more;root.querySelector('.online-status').textContent=result.notice||(result.tracks.length+' 首搜索结果 · '+(provider?.notice||'播放后保留当前页面'));}
   else if(selected?.startsWith('account:')){
    const id=selected.slice('account:'.length);
    const result=await api('/online/account-playlists/'+source+'/'+id+'?page='+page,{signal});
    if(!alive())return;
    remember(result.tracks);
    const list=result.playlist;
    root.querySelector('h2').textContent=list.title;
    content.innerHTML='<div class="section-heading"><h3>'+escape(list.title)+'</h3><span>'+escape(list.count)+' 首</span></div>'+songList(result.tracks,'account-playlist',id,null,'playlist-songs');
    more=result.more;root.querySelector('.online-status').textContent=list.creator||'账号歌单';
   }
   else if(selected){const result=await api('/online/playlists/'+source+'/'+selected+'?page='+page,{signal});if(!alive())return;remember(result.tracks);const t=result.playlist;content.innerHTML=`<header class="online-playlist-hero"><span class="playlist-cover"><img src="${playlistImage(t)}" alt="歌单封面" decoding="async"></span><div><span class="eyebrow" data-essential-note>${escape(sources.find(s=>s.id===source)?.name)} · 歌单</span><h2>${escape(t.title)}</h2><p>${escape(t.creator)} · ${t.count} 首歌曲</p><p class="playlist-description">${escape(t.description)}</p><button class="secondary" data-playlist-favorite="${t.id}" aria-pressed="${!!t.favorite}">${t.favorite?'✓ 已添加到 Earloom':'＋ 添加到 Earloom'}</button></div></header><div class="section-heading"><h3>歌曲</h3><span>${result.playlist.count || result.tracks.length} 首 · 连续浏览</span></div>${songList(result.tracks,'playlist',selected,{kind:'playlist',source,id:selected},'playlist-songs')}`;if(source==='apple'&&result.notice)appleUI.includeFullCollection('playlist',t);more=result.more;root.querySelector('.online-status').textContent=result.notice||(source==='apple'?'歌曲播放前往 Apple Music；支持勾选下载或下载全部':'点歌曲即可播放，收藏与下载仍可直接使用');}
   else{
    const status=root.querySelector('.online-status');
    content.innerHTML='<section class="online-feed" data-discovery-lists></section><section class="online-feed" data-discovery-songs></section>';
    await followLive(signal,force=>liveHome(content,status,signal,force));
    if(alive())await renderFavorites(root,signal,alive);
    return;
   }
   if(!alive())return;const tail=root.querySelector('.discovery-pagination');tail.innerHTML='<p class="muted" role="status">'+(more?'继续下滚自动加载':'已显示全部可用内容')+'</p>';let loading=false,finished=!more,nextPage=page+1;
   const seen=new Set([...content.querySelectorAll('[data-online-play]')].map(el=>el.dataset.onlinePlay));
   const playlistsSeen=new Set([...content.querySelectorAll('[data-open-playlist]')].map(el=>el.dataset.openPlaylist));
   const appendNext=async()=>{if(loading||finished||!alive())return;loading=true;tail.firstElementChild.textContent='正在加载更多…';try{
    const endpoint=selected?.startsWith('account:')?'/online/account-playlists/'+source+'/'+selected.slice('account:'.length)+'?page='+nextPage:query&&searchKind==='playlists'?'/online/playlist-search?'+new URLSearchParams({source,q:query,page:nextPage}):query?'/online/search?'+new URLSearchParams({source,q:query,page:nextPage}):selected?'/online/playlists/'+source+'/'+selected+'?page='+nextPage:'/online/playlists?'+new URLSearchParams({source,page:nextPage});
    const result=await api(endpoint,{signal});if(!alive())return;
    if((query&&searchKind==='songs')||selected){const fresh=result.tracks.filter(t=>!seen.has(t.id));for(const t of fresh)seen.add(t.id);remember(result.tracks);const list=content.querySelector('[data-batch-list]');if(list)list.querySelector('.discovery-grid').insertAdjacentHTML('beforeend',rows(fresh,list.dataset.batchList));finished=!result.more||fresh.length===0;}
    else{const fresh=result.playlists.filter(t=>!playlistsSeen.has(t.id));for(const t of fresh)playlistsSeen.add(t.id);content.querySelector('.online-playlist-grid')?.insertAdjacentHTML('beforeend',cards(fresh));finished=!result.more||fresh.length===0;}
    nextPage++;tail.firstElementChild.textContent=finished?'已显示全部可用内容':'继续下滚自动加载';if(finished)continuation?.disconnect();
   }catch(error){if(error.name!=='AbortError'&&alive()){tail.innerHTML='<button class="secondary" data-retry-list>加载失败，点击重试</button>';tail.querySelector('button').onclick=()=>{tail.innerHTML='<p class="muted" role="status"></p>';appendNext();};}}
   finally{loading=false;}};
   if(more){continuation=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))appendNext();},{root:main,rootMargin:'500px'});continuation.observe(tail);}

   await renderFavorites(root,signal,alive);
  }catch(error){if(error.name!=='AbortError'&&alive()&&query&&searchKind==='songs')onResults({query,source,tracks:[],error:true});if(error.name!=='AbortError'&&alive())root.querySelector('.online-status').textContent='音源暂时不可用：'+error.message+'。本地音乐仍可正常播放。';}
 }
 async function renderFavorites(root,signal,alive){
  const favorites=await api('/online/favorites',{signal});if(!alive())return;remember(favorites.tracks);root.querySelector('.online-favorites').innerHTML=favorites.tracks.length?'<div class="section-heading"><h3>收藏的在线歌曲</h3></div>'+songList(favorites.tracks,'favorites'):'';
  const saved=await api('/online/saved-playlists',{signal});if(!alive())return;if(saved.playlists.length)root.querySelector('.online-favorites').innerHTML+='<div class="section-heading"><h3>收藏的歌单</h3></div><div class="online-playlist-grid">'+cards(saved.playlists)+'</div>';
 }
 async function openQishuiImport(){
  const dialog=document.createElement('dialog');dialog.className='dialog download-prompt';
  dialog.innerHTML='<h2>导入汽水分享链接</h2><p>粘贴汽水音乐的分享文案或链接，解析出 track_id 后即可播放或下载。</p><textarea class="qishui-import-text" rows="4" placeholder="例如：https://music.douyin.com/qishui/share/track?track_id=… 或 App 分享文案"></textarea><p class="muted qishui-import-note"></p><div class="menu-actions"><button class="secondary" data-cancel>取消</button><button class="primary" data-confirm>解析</button></div>';
  document.body.append(dialog);dialog.showModal();
  const note=dialog.querySelector('.qishui-import-note');
  return new Promise(resolve=>{let done=false;const finish=value=>{if(done)return;done=true;dialog.close();dialog.remove();resolve(value);};
   dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});
   dialog.querySelector('[data-cancel]').onclick=()=>finish(false);
   dialog.querySelector('[data-confirm]').onclick=async()=>{
    const text=String(dialog.querySelector('textarea').value||'').trim();
    if(!text){note.textContent='没有粘贴内容';return;}
    const button=dialog.querySelector('[data-confirm]');button.disabled=true;note.textContent='正在解析汽水链接…';
    try{
     const imported=await api('/online/qishui/share',{method:'POST',body:JSON.stringify({text})});
     if(!imported?.track?.id)throw Error('没有解析出汽水歌曲');
     sharedTrack=imported.track;
     const root=document.querySelector('#online-discovery');
     const content=root?.querySelector('.online-playlist-content');
     if(content)content.innerHTML=rows([imported.track],'qishui-import');
     const pagination=root?.querySelector('.discovery-pagination');if(pagination)pagination.innerHTML='';
     const status=root?.querySelector('.online-status');if(status)status.textContent='已从汽水分享链接导入：'+imported.track.title+(imported.track.artist?' · '+imported.track.artist:'')+'，可直接播放或下载';
     toast('已解析汽水分享链接');
     finish(true);
    }catch(error){note.textContent=error.message||'解析失败';button.disabled=false;}
   };
  });
 }
 async function chooseDownload(id){const engine=downloadEngine;const result=await api('/online/tracks/'+id+'/download-options?engine='+engine);if(!result.choices?.length)throw Error(result.notice||'此歌曲不能下载');const formatFor=level=>/^(flac|flac24bit|hires|lossless|master|jymaster|sky|jyeffect)$/.test(level)?'FLAC':level==='ape'?'APE':level==='wav'?'WAV':/^(128k|192k|320k|standard|exhigh)$/.test(level)?'MP3':'音源原格式';const q=result.choices,top=q[0];const qualityField='<div class="download-quality"><span>音质</span><div class="quality-options" role="radiogroup" aria-label="音质">'+q.map((c,i)=>'<button type="button" class="quality-option'+(i===0?' selected':'')+'" role="radio" aria-checked="'+(i===0?'true':'false')+'" data-quality="'+escape(c.level)+'"><strong>'+escape(c.label)+'</strong><small>'+escape(c.format?String(c.format).toUpperCase():formatFor(c.level))+'</small></button>').join('')+'</div>'+(q.length===1?'<p class="download-fixed-note">该音源对当前平台只声明了这一档</p>':'')+'</div>';const formatField='<div class="download-quality"><span>文件格式</span><p class="download-fixed" id="dl-format-note"><strong>'+escape(formatFor(top.level))+'</strong>随所选音质联动；实际格式由 FFprobe 校验，不符即拦下</p></div>';const dialog=document.createElement('dialog');dialog.className='dialog download-prompt';dialog.innerHTML='<h2>选择下载音质与格式</h2><p>下载工具：'+escape(engineName())+'</p><div class="download-fields">'+qualityField+formatField+'</div><p class="muted">'+escape(result.notice||'')+'</p><div class="menu-actions"><button class="secondary" data-cancel>取消</button><button class="primary" data-confirm>继续下载</button></div>';document.body.append(dialog);let picked=top.level;const note=dialog.querySelector('#dl-format-note'),options=[...dialog.querySelectorAll('.quality-option')];const paintFormat=()=>{const choice=q.find(c=>c.level===picked)||top;note.innerHTML='<strong>'+escape(formatFor(choice.level))+'</strong>随所选音质联动；实际格式由 FFprobe 校验，不符即拦下';};for(const button of options)button.onclick=()=>{picked=button.dataset.quality;for(const other of options){const active=other===button;other.classList.toggle('selected',active);other.setAttribute('aria-checked',String(active));}paintFormat();};return new Promise(resolve=>{let done=false;const finish=value=>{if(done)return;done=true;dialog.close();dialog.remove();resolve(value);};dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null);});dialog.querySelector('[data-cancel]').onclick=()=>finish(null);dialog.querySelector('[data-confirm]').onclick=()=>finish({engine,level:picked,format:'auto'});dialog.showModal();});} 
 async function approveDownload(batch=false){
  const settings=await api('/online/status');if(!settings.askDownload)return true;
  const dialog=document.createElement('dialog');dialog.className='dialog download-prompt';dialog.innerHTML=`<h2>${batch?'保存所选音乐':'保存这首音乐'}</h2><p class="muted">选择下载文件夹，完成后会加入本地音乐库。</p><p>${escape(settings.folder)}</p><label><input type="checkbox" name="remember"> 不再提示，之后使用此文件夹</label><div class="menu-actions"><button class="secondary" data-cancel>取消</button><button class="secondary" data-choose>更改文件夹</button><button class="primary" data-use-folder>下载到此文件夹</button></div>`;document.body.append(dialog);
  return new Promise(resolve=>{let done=false;const finish=value=>{if(done)return;done=true;dialog.close();dialog.remove();resolve(value);};dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});dialog.querySelector('[data-cancel]').onclick=()=>finish(false);dialog.querySelector('[data-choose]').onclick=async event=>{event.target.disabled=true;try{const result=await api('/online/folder',{method:'POST',body:'{}'});if(!result.cancelled){folder=result.folder;dialog.querySelectorAll('p')[1].textContent=folder;document.querySelectorAll('.online-folder').forEach(n=>n.textContent=folder);}}catch(error){toast(error.message);}finally{event.target.disabled=false;}};dialog.querySelector('[data-use-folder]').onclick=async event=>{event.target.disabled=true;try{if(dialog.querySelector('[name=remember]').checked){await api('/online/preferences',{method:'POST',body:JSON.stringify({askDownload:false})});const input=document.querySelector('#ask-download');if(input)input.checked=false;}finish(true);}catch(error){toast(error.message);event.target.disabled=false;}};dialog.showModal();});
 }
 document.addEventListener('submit',async event=>{if(!event.target.matches('[data-qishui-share]'))return;event.preventDefault();const form=event.target,button=form.querySelector('button');button.disabled=true;try{const result=await api('/online/qishui/share',{method:'POST',body:JSON.stringify({text:form.elements.share.value})});if(!form.isConnected)return;sharedTrack=result.track;remember([result.track]);form.parentElement.querySelector('[data-qishui-shared-result]').innerHTML=songList([result.track],'shared',result.track.id);const playback=await api('/online/tracks/'+result.track.id+'/playback');sharedTrack=playback.track;remember([sharedTrack]);if(form.isConnected)form.parentElement.querySelector('[data-qishui-shared-result]').innerHTML=songList([sharedTrack],'shared',sharedTrack.id);await play(sharedTrack.id);toast(playback.notice||'正在播放器内播放');}catch(error){toast(error.message);}finally{button.disabled=false;}});
 document.addEventListener('minelink-sources-changed',event=>{downloadEngine=event.detail.engine;customEngines=event.detail.customEngines||[];if(document.querySelector('#online-discovery'))void mount(currentQuery);});
 document.addEventListener('change',async event=>{if(event.target.id==='ask-download')try{await api('/online/preferences',{method:'POST',body:JSON.stringify({askDownload:event.target.checked})});}catch(error){toast(error.message);}});
 document.addEventListener('change',async event=>{if(event.target.id!=='download-engine')return;const previous=downloadEngine;event.target.disabled=true;try{await api('/online/preferences',{method:'POST',body:JSON.stringify({engine:event.target.value})});downloadEngine=event.target.value;await mount(currentQuery);toast('已切换到'+engineName()+'；仅影响接下来创建的下载任务');}catch(error){event.target.value=previous;toast(error.message);}finally{event.target.disabled=false;}});
 document.addEventListener('change',event=>{if(event.target.id==='online-source'){rememberStep();source=event.target.value;selected=null;localStorage.setItem('minelink-online-source',source);page=1;mount(currentQuery);}});
 document.addEventListener('click',async event=>{if(batch.selectRow(event))return;const button=event.target.closest('[data-open-album],[data-official-url],[data-online-page],[data-search-kind],[data-online-play],[data-online-like],[data-online-download],[data-online-folder],[data-online-cache-folder],[data-open-playlist],[data-playlist-back],[data-playlist-favorite],[data-open-chart],[data-open-charts],[data-refresh-discovery],[data-batch-select],[data-batch-select-page],[data-batch-picked],[data-batch-all],[data-batch-progress],[data-qishui-import]');if(!button)return;try{
  if(button.hasAttribute('data-qishui-import')){await openQishuiImport();return;}
  if(button.matches('[data-batch-select],[data-batch-select-page],[data-batch-picked],[data-batch-all],[data-batch-progress]')){batch.handle(button,downloadEngine,source==='apple'&&downloadEngine==='legacy'?'Apple Music 账号授权':engineName());return;}
  if(button.hasAttribute('data-refresh-discovery')){button.disabled=true;try{await reloadDiscovery?.();}finally{button.disabled=false;}return;}
  if(button.dataset.openChart||button.hasAttribute('data-open-charts')){
   rememberStep();selected=button.dataset.openChart?'chart:'+button.dataset.openChart:'charts';page=1;
   await mount('');document.querySelector('#online-discovery')?.scrollIntoView({block:'start'});return;
  }
  if(button.dataset.openAlbum){rememberStep();listPage=page;selected='album:'+button.dataset.openAlbum;page=1;await mount(currentQuery);return;}
  if(button.dataset.officialUrl){toast('请使用播放器内播放入口；当前不会自动打开外部窗口');return;}
  if(button.dataset.onlinePage){rememberStep();page=Math.max(1,page+Number(button.dataset.onlinePage));await mount(currentQuery);document.querySelector('#online-discovery')?.scrollIntoView({block:'start'});return;}
  if(button.dataset.searchKind){rememberStep();selected=null;searchKind=button.dataset.searchKind;page=1;await mount(currentQuery);return;}
  if(button.dataset.openPlaylist){rememberStep();const fromSearch=Boolean(currentQuery);listPage=fromSearch?1:page;currentQuery='';const search=document.querySelector('#search');if(search)search.value='';selected=button.dataset.openPlaylist;source=button.dataset.source;page=1;if(fromSearch)await refresh();else await mount('');document.querySelector('#online-discovery')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
  if(button.hasAttribute('data-playlist-back')){goBack();return;}
  if(button.dataset.playlistFavorite){const result=await api('/online/playlists/'+source+'/'+button.dataset.playlistFavorite+'/favorite',{method:'POST',body:'{}'});button.textContent=result.favorite?'♥ 已收藏歌单':'♡ 收藏歌单';button.setAttribute('aria-pressed',String(result.favorite));return;}
  if(button.dataset.onlinePlay){button.disabled=true;try{if(publicPlayback.has(button.dataset.onlinePlay)){const result=await api('/online/tracks/'+button.dataset.onlinePlay+'/playback');remember([result.track]);const label=button.closest('.discovery-card')?.querySelector('.song-origin');if(label)label.textContent=result.notice||'平台音频';if(result.notice)toast(result.notice);}await play(button.dataset.onlinePlay);}finally{button.disabled=false;}return;}
  if(button.dataset.onlineLike){const track=await api('/online/tracks/'+button.dataset.onlineLike+'/favorite',{method:'POST',body:'{}'});remember([track]);document.querySelectorAll('[data-online-like="'+track.id+'"]').forEach(b=>{b.classList.toggle('selected',track.favorite);b.setAttribute('aria-pressed',track.favorite);b.setAttribute('aria-label',(track.favorite?'取消收藏':'收藏')+' '+track.title);animateFavorite(b,track.favorite);});return;}
  if(button.hasAttribute('data-online-folder')||button.hasAttribute('data-online-cache-folder')){button.disabled=true;try{const result=await api('/online/folder',{method:'POST',body:JSON.stringify({kind:button.hasAttribute('data-online-cache-folder')?'cache':'download'})});document.querySelectorAll('.download-cache-folder').forEach(n=>n.textContent=result.cacheFolder);document.querySelectorAll('#lyrics-folder').forEach(n=>n.textContent=result.lyricsFolder);folder=result.folder;const prompt=document.querySelector('#ask-download');if(prompt)prompt.checked=result.askDownload;document.querySelectorAll('.online-folder').forEach(n=>n.textContent=folder);}finally{button.disabled=false;}return;}
  if(button.dataset.onlineDownload){document.querySelector('#simple-dialog[open]')?.close();button.disabled=true;try{const selection=await chooseDownload(button.dataset.onlineDownload);if(!selection||!await approveDownload())return;const endpoint='/online/tracks/'+button.dataset.onlineDownload+'/download';
 const submit=(decision={})=>api(endpoint,{method:'POST',body:JSON.stringify({...selection,checkDuplicate:true,...decision})});
 let job=await submit();
 if(job.duplicate){const answer=await confirmRepeatDownload(job.duplicate);if(answer.decision!=='download')return;job=await submit({confirmDuplicate:true,neverAskDuplicate:answer.scope==='always'});}if(job.provider==='apple'){await appleUI.trackJobStarted();toast('已创建 Apple Music 下载任务');return;}let status=job;while(status.state==='running'){button.textContent=status.phase==='extracting'?'提取音频…':status.total?Math.min(99,Math.round(status.bytes/status.total*100))+'%':'…';await new Promise(r=>setTimeout(r,800));status=await api('/online/jobs/'+job.id);}if(status.state==='error')throw Error((status.engineName||(status.engine==='musicdl'?'musicdl':'原下载工具'))+'下载失败：'+status.error+'。可切换下载工具后重试');if(sharedTrack?.id===button.dataset.onlineDownload)sharedTrack=await api('/online/tracks/'+sharedTrack.id);toast((status.engine==='musicdl'?'musicdl：':'')+'下载完成：'+(status.path||'已加入本地音乐')+(status.warnings?.length?'；'+status.warnings.join('；'):''));await refresh();}finally{button.disabled=false;button.textContent=button.classList.contains('video-audio-download')?'下载音频':'↓';}}
 }catch(error){toast(error.message);}});
 return {mount,batchProgress:batch.progress,snapshot(){return{...currentStep(),past:structuredClone(past)};},restore(saved){restoreStep(saved);past=structuredClone(saved.past||[]);},historyDepth(){return past.length;},hasDetail(){return Boolean(selected||past.length);},reset(){selected=null;currentQuery='';page=1;past=[];},back:goBack,styles:styleControls,stop(){appleUI.stop();continuation?.disconnect();controller?.abort();generation++;}};
}
