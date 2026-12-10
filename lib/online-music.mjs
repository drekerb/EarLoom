import {onlineNetworkError} from './online-network-error.mjs';
import {isCustomEngine,usableSource,levelFormat,qualityLabel} from './custom-sources.mjs';
import {SourceHealth} from './source-health.mjs';
import {nativeResolve,nativeSupports,nativeLevels} from './native-resolve.mjs';
import {extractVideoAudio} from './video-audio-extract.mjs';
import {fetchOnlineLyrics} from './online-lyrics.mjs';
import {coverUrl,sourceIdentity} from './online-playlists.mjs';
import {randomUUID,createHash,createHmac} from 'node:crypto';
import {readFile,mkdir,rename,unlink,copyFile,stat,writeFile,link} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {readTags} from './tags.mjs';
import * as neteaseInterface from './interfaces/netease-interface.mjs';
import * as kugouInterface from './interfaces/kugou-interface.mjs';
import {readInterfaceAuth,resolveInterfaceCookie} from './download-interface-auth.mjs';
import {engineFor,isDownloadEngine,ENGINE_NAMES,engineCookie} from './engines/index.mjs';
import {embedTags,probeAudio} from './engines/audio-tags.mjs';
import path from 'node:path';
import os from 'node:os';

const LX_LEVELS={
 '128k':{label:'128k 标准音质',codec:'mp3',worker:'standard'},
 '320k':{label:'320k 高音质',codec:'mp3',worker:'exhigh'},
 'flac':{label:'FLAC 无损',codec:'flac',worker:'lossless'},
 'flac24bit':{label:'24bit 高解析无损',codec:'flac',worker:'hires'}};
const names={wy:'网易云',kg:'酷狗',kw:'酷我',tx:'QQ 音乐',bili:'哔哩哔哩',mg:'咪咕音乐',apple:'Apple Music',spotify:'Spotify',ytmusic:'YouTube Music',qishui:'汽水音乐',fivesing:'5sing',audius:'Audius',jiosaavn:'JioSaavn',jamendo:'Jamendo',wydl:'网易云下载接口',kgdl:'酷狗下载接口'};
const clean=value=>String(value||'').replace(/<[^>]*>/g,'').slice(0,300);
export function safeFilename(title,artist){const name=(clean(artist)+' - '+clean(title)).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,110);return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)?'_'+name:name||'歌曲';}
export function publicUrl(value){const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||/^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[|.*\.local$)/i.test(u.hostname))throw Error('音源返回了不受支持的地址');return u.href;}
export async function placeDownload(temp,folder,base,ext){for(let n=0;n<100;n++){const final=path.join(folder,base+(n?' ('+(n+1)+')':'')+ext);try{try{await link(temp,final);}catch(error){if(!['EXDEV','EPERM','ENOTSUP','EACCES'].includes(error.code))throw error;await copyFile(temp,final,1);}await unlink(temp);return final;}catch(error){if(error.code!=='EEXIST')throw error;}}throw Error('同名文件过多，请更改下载目录');}
export const SOURCE_HOSTS={'星海音乐源':'yy.zddyr.top','青听聚合源':'qt.haitangw.net','原下载工具':'musicserver.haitangw.cc'};
export class OnlineMusic{
 constructor({db,root,dataRoot,origin,fetcher=fetch,chooseFolder,resolveArtwork}){Object.assign(this,{db,root,dataRoot,origin,fetcher,chooseFolder,resolveArtwork});this.secret=randomUUID();this.searches=new Map();this.images=new Map();this.resolved=new Map();this.jobs=new Map();this.executions=new Map();this.jobControllers=new Map();this.controllers=new Set();this.pendingResolve=new Map();this.pendingFallback=new Map();this.legacyNetworkCooldown=new Map();
  db.exec('CREATE TABLE IF NOT EXISTS online_tracks(user_id TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,favorite INTEGER NOT NULL DEFAULT 0,downloaded_id TEXT,PRIMARY KEY(user_id,id));CREATE TABLE IF NOT EXISTS online_preferences(user_id TEXT PRIMARY KEY,folder TEXT NOT NULL);');
  db.exec('CREATE TABLE IF NOT EXISTS download_temps(path TEXT PRIMARY KEY,user_id TEXT,created INTEGER)');this.activeTemps=new Set();
  db.exec('CREATE TABLE IF NOT EXISTS download_sidecars(user_id TEXT,track_id TEXT,path TEXT,hash TEXT,PRIMARY KEY(user_id,track_id,path))');
  db.exec('CREATE TABLE IF NOT EXISTS download_layout(user_id TEXT PRIMARY KEY,payload TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS download_options(user_id TEXT PRIMARY KEY,ask INTEGER NOT NULL DEFAULT 1,cache TEXT)');
  if(!db.prepare('PRAGMA table_info(download_options)').all().some(c=>c.name==='prompt_explicit'))db.exec('ALTER TABLE download_options ADD COLUMN prompt_explicit INTEGER NOT NULL DEFAULT 0');
 }
 async sources(uid){let v;try{v=JSON.parse(await readFile(path.join(this.root,'online-sources.json'),'utf8'));}catch{v={lines:[{id:'wy',enabled:true},{id:'kg',enabled:true}]};}const ids=[...new Set([...(v.lines||[]).map(s=>s.id),'tx','mg','apple','spotify','ytmusic','qishui','kw','fivesing','audius','jiosaavn','jamendo'])].filter(id=>!['bili','spotify','ytmusic'].includes(id));const musicdlAgg=this.musicdl?.available()?{id:'musicdl',name:'musicdl 聚合搜索',available:true,playlists:false,mode:'catalog',notice:'musicdl 聚合搜索（咪咕/酷我/5sing/Audius/JioSaavn/Jamendo）；酷狗、网易云已由更快的独立音源提供，不再走这条慢链路；这是可选音源，下载前请把「下载工具」切到 musicdl。QQ、汽水因 musicdl 上游较慢或异常，请在各自音源搜索'}:null;
  const customs=[];
  return [...customs,...ids.map(id=>({id,name:names[id]||id,available:['wy','kg','kw','tx','mg','apple','spotify','ytmusic','qishui','fivesing','audius','jiosaavn','jamendo','wydl','kgdl'].includes(id),playlists:['wy','kg','tx',...(this.apple?['apple']:[]),...(this.publicCatalogs?['spotify','qishui']:[])].includes(id),mode:this.publicCatalogs?.supports(id)?'catalog':['spotify','ytmusic','qishui'].includes(id)?'external':['mg','kw','fivesing','audius','jiosaavn','jamendo'].includes(id)?'catalog':id==='apple'?'preview':'full',notice:this.publicCatalogs?.supports(id)?(id==='spotify'?'Spotify 公开歌单；有试听的歌曲直接在播放器内播放，全库搜索和整曲播放未接入。':'支持汽水歌曲、歌单与专辑搜索及公开音频播放；会员歌曲可能仅提供试听，公开发布视频可听并下载音频。'):id==='ytmusic'?'当前网络访问 YouTube Music 返回“所在地区不可用”；热门歌曲、歌单与搜索尚未接入。':id==='apple'?(this.apple?'Apple Music 官方目录；可用试听在播放器内播放，下载需订阅与本机授权。':'Apple/iTunes 美国商店公开目录；仅提供可用试听，不能下载。'):id==='mg'?'咪咕歌曲目录；播放器内音频尚未接入，不会自动打开网页。':['kw','fivesing','audius','jiosaavn','jamendo'].includes(id)?'歌曲目录；用 musicdl 下载入库，播放器内在线播放尚未接入。':['spotify','ytmusic','qishui'].includes(id)?'在官方平台搜索与播放，可能需要登录、会员或地区支持。':''})),{id:'wydl',name:'网易云下载接口',available:true,playlists:false,mode:'full',notice:'独立网易云下载接口：详情走公开 api，取地址走 weapi 加密。匿名可取免费曲；会员/版权曲需在账号中心填入你自己账号的 Cookie，仅使用该账号自身权益。'},{id:'kgdl',name:'酷狗下载接口',available:true,playlists:false,mode:'full',notice:'独立酷狗下载接口：mobilecdn 搜索 + trackercdn 取地址。匿名可取免费曲；付费/会员曲需在账号中心填入你自己账号的 Cookie，仅使用该账号自身权益。'},...(musicdlAgg?[{id:'lx',name:'洛雪引擎',available:true,playlists:false,mode:'catalog',notice:'洛雪式聚合搜索（酷狗/酷我/网易云/QQ/咪咕）+ 多档音质（128k/320k/flac/flac24bit）。平台解析后端复用 musicdl 的平台实现（洛雪 SDK 的私有签名常量未复制），下载前请把「下载工具」切到洛雪引擎'}]:[]),...(musicdlAgg?[musicdlAgg]:[])];}
 async json(url,options={},{timeout=this.requestTimeout||15000,retries=this.retries??1}={}){const limit=retries;for(let attempt=0;;attempt++){try{const response=await this.fetcher(url,{...options,signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout),headers:{'User-Agent':'Mozilla/5.0',...options.headers}});if(!response.ok){await response.body?.cancel().catch(()=>{});throw Object.assign(new Error('音源服务器返回 HTTP '+response.status),{status:response.status>=500?502:422,httpStatus:response.status});}const bytes=await response.text();if(bytes.length>3*1024*1024)throw Error('音源响应过大');return JSON.parse(bytes);}catch(error){if(attempt>=limit||error instanceof SyntaxError||error.message==='音源响应过大')throw onlineNetworkError(error);await new Promise(resolve=>setTimeout(resolve,250));}}}

 view(uid,row){const v=JSON.parse(row.payload);const norm=s=>String(s||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();let local=row.downloaded_id?this.db.prepare('SELECT id FROM tracks WHERE user_id=? AND id=?').get(uid,row.downloaded_id):null;if(!local&&v.artist)local=this.db.prepare('SELECT id,title,artist FROM tracks WHERE user_id=?').all(uid).find(t=>norm(t.title)===norm(v.title)&&norm(t.artist)===norm(v.artist));return {...v,favorite:Boolean(row.favorite),downloadedId:local?.id||null};}
 get(uid,id){const row=this.db.prepare('SELECT * FROM online_tracks WHERE user_id=? AND id=?').get(uid,id);return row?this.view(uid,row):null;}
 remember(uid,values){values=values.map(v=>{const old=this.get(uid,v.id);return {...v,...(old?.lyrics&&!v.lyrics?{lyrics:old.lyrics,hasLyrics:true,lyricSource:old.lyricSource,lyricOffset:old.lyricOffset}:{}),image:v.image||old?.image||''};});for(const v of values)this.db.prepare('INSERT INTO online_tracks(user_id,id,payload) VALUES(?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET payload=excluded.payload').run(uid,v.id,JSON.stringify(v));
  this.db.prepare('DELETE FROM online_tracks WHERE user_id=? AND favorite=0 AND downloaded_id IS NULL AND rowid NOT IN (SELECT rowid FROM online_tracks WHERE user_id=? ORDER BY rowid DESC LIMIT 500)').run(uid,uid);
  return values.map(v=>this.get(uid,v.id));
 }
 async search(uid,source,query,page=1){if(source==='wydl')return this.neteaseDownloadSearch(uid,query,page);if(source==='kgdl')return this.kugouDownloadSearch(uid,query,page);if(source==='musicdl')return this.musicdlSearch(uid,query,page);if(source==='qingting')return this.qingtingSearch(uid,query,page);if(source==='lx')return this.lxSearch(uid,query,page);if(isCustomEngine(source)){if(this.custom.row(uid,source).meta.kind!=='MusicFree')return this.customSourceSearch(uid,source,query,page);const rows=await this.custom.search(uid,source,query||'热门',page);return{tracks:this.remember(uid,rows.map(t=>({...t,id:'online-'+createHash('sha256').update(source+':'+t.rid).digest('hex').slice(0,24),online:true,ext:'.mp3',bytes:0,cover:'',hasLyrics:false}))),page,more:rows.length===20};}if(this.publicCatalogs?.supports(source)){const r=await this.publicCatalogs.search(source,'tracks',query,page);return {...r,tracks:this.remember(uid,r.tracks)};};if(source==='apple'&&this.apple){const r=await this.apple.search('song',query,page);return {...r,tracks:this.remember(uid,r.values),values:undefined};}if(!(await this.sources(uid)).some(s=>s.id===source&&s.available))throw Error('这条音源尚未接入');query=String(query||'热歌').trim().slice(0,80);page=Math.min(30,Math.max(1,Number(page)||1));const key=source+':'+query+':'+page;const cached=this.searches.get(key);let values=cached?.until>Date.now()?cached.values:null;
  if(!values){let rows=[];
   if(source==='wy'){const j=await this.json('https://music.163.com/api/search/get/web?'+new URLSearchParams({s:query,type:'1',limit:'20',offset:String((page-1)*20)}),{headers:{Referer:'https://music.163.com/'}});rows=(j.result?.songs||[]).map(t=>({rid:String(t.id),...sourceIdentity(source,t),title:t.name,artist:(t.artists||[]).map(a=>a.name).join(' / '),album:t.album?.name,image:t.album?.picUrl||'',duration:t.duration/1000}));}
   if(source==='kg'){const j=await this.json('https://songsearch.kugou.com/song_search_v2?'+new URLSearchParams({keyword:query,page:String(page),pagesize:'20',platform:'WebFilter'}));if(j.status!==1)throw Error(j.error_msg||'酷狗搜索暂不可用');rows=(j.data?.lists||[]).map(t=>({rid:t.FileHash,...sourceIdentity(source,t),title:t.SongName,artist:t.SingerName,album:t.AlbumName,image:coverUrl(t.trans_param?.union_cover||t.Image||''),duration:Number(t.Duration)}));}
   if(source==='kw'){const j=await this.json('http://search.kuwo.cn/r.s?'+new URLSearchParams({all:query,pn:String(page-1),rn:'20',ft:'music',rformat:'json',encoding:'utf8',client:'kt',mobi:'1'}));rows=(j.abslist||[]).map(t=>({rid:String(t.MUSICRID||'').replace('MUSIC_',''),title:t.NAME,artist:t.ARTIST,album:t.ALBUM,image:'',duration:Number(t.DURATION)}));}
   if(source==='tx'){let official=null;try{const j=await this.json('https://c.y.qq.com/soso/fcgi-bin/client_search_cp?'+new URLSearchParams({w:query,p:String(page),n:'20',format:'json',new_json:'1'}),{headers:{Referer:'https://y.qq.com/'}});if(j.code===0&&j.data?.song?.list?.length)official=(j.data.song.list||[]).map(t=>({rid:t.mid,...sourceIdentity(source,t),title:t.name,artist:(t.singer||[]).map(a=>a.name).join(' / '),album:t.album?.name,image:t.album?.mid?'https://y.gtimg.cn/music/photo_new/T002R300x300M000'+t.album.mid+'.jpg':'',duration:t.interval}));}catch{}if(official&&official.length)rows=official;else{const j=await this.json('https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?'+new URLSearchParams({key:query,format:'json'}),{headers:{Referer:'https://y.qq.com/'}});if(j.code!==0)throw Error('QQ 音乐搜索暂不可用');rows=((j.data?.song?.itemlist)||[]).map(t=>({rid:t.mid,...sourceIdentity(source,{mid:t.mid}),title:t.name,artist:String(t.singer||''),album:'',image:'',duration:0}));}}
   if(source==='mg'){const j=await this.json('https://app.c.nf.migu.cn/MIGUM2.0/v1.0/content/search_all.do?'+new URLSearchParams({text:query,pageNo:String(page),pageSize:'20',searchSwitch:JSON.stringify({song:1})}));if(j.code!=='000000')throw Error('咪咕搜索暂不可用');rows=(j.songResultData?.result||[]).map(t=>({rid:String(t.copyrightId||t.id),title:t.name,artist:(t.singers||[]).map(a=>a.name).join(' / '),album:t.albums?.[0]?.name,image:t.imgItems?.[0]?.img||'',duration:0,playbackMode:'catalog',externalUrl:'https://music.migu.cn/v3/music/song/'+encodeURIComponent(t.copyrightId||t.id)}));}
   if(source==='apple'){const j=await this.json('https://itunes.apple.com/search?'+new URLSearchParams({term:query,entity:'song',limit:'20',offset:String((page-1)*20),country:'US'}));rows=(j.results||[]).map(t=>({rid:String(t.trackId),title:t.trackName,artist:t.artistName,album:t.collectionName,image:t.artworkUrl100,duration:0,ext:'.m4a',playbackMode:t.previewUrl?'preview':'catalog',previewUrl:t.previewUrl,externalUrl:t.trackViewUrl}));}
   if(source==='fivesing'){const j=await this.json('http://search.5sing.kugou.com/home/json?'+new URLSearchParams({keyword:query,sort:'1',page:String(page),filter:'0',type:'0'}));rows=(j.list||[]).map(t=>({rid:String(t.songId),title:t.songName,artist:t.singer,album:'',image:'',duration:0,playbackMode:'catalog'}));}
   if(source==='audius'){const j=await this.json('https://api.audius.co/v1/tracks/search?'+new URLSearchParams({query,limit:'20',offset:String((page-1)*20),app_name:'musicdl'}),{headers:{Accept:'application/json',Referer:'https://audius.co/'}});rows=(j.data||[]).map(t=>({rid:String(t.id),title:t.title,artist:t.user?.name||t.user?.handle||'',album:t.album_name||'',image:(t.artwork||{})['1000x1000']||(t.artwork||{})['480x480']||(t.artwork||{})['150x150']||'',duration:Number(t.duration)||0,playbackMode:'catalog'}));}
   if(source==='jiosaavn'){const j=await this.json('https://www.jiosaavn.com/api.php?'+new URLSearchParams({p:String(page),q:query,_format:'json',_marker:'0',api_version:'4',ctx:'web6dot0',n:'20',__call:'search.getResults'}));rows=(j.results||[]).map(t=>({rid:String(t.id),title:t.title||t.more_info?.song,artist:t.more_info?.singers||t.more_info?.primary_artists||String(t.subtitle||'').split(' - ')[0].trim(),album:t.more_info?.album||'',image:t.image||'',duration:Number(t.more_info?.duration||t.duration)||0,playbackMode:'catalog'}));}
   if(source==='jamendo'){const jamCall=path=>{const rand=String(Math.random());return '$'+createHash('sha1').update(path+rand).digest('hex')+'*'+rand+'~';};const jamHeaders={Referer:'https://www.jamendo.com/search?q='+encodeURIComponent(query),'x-jam-version':'4rkl5f','x-requested-with':'XMLHttpRequest',Accept:'application/json'};const list=await this.json('https://www.jamendo.com/api/search?'+new URLSearchParams({query,type:'track',limit:'20',identities:'www',offset:String((page-1)*20)}),{headers:{...jamHeaders,'x-jam-call':jamCall('/api/search')}});const artistName={};const artistIds=[...new Set((list||[]).map(t=>t.artistId).filter(Boolean))];if(artistIds.length){try{const artists=await this.json('https://www.jamendo.com/api/artists?'+artistIds.map(id=>'id[]='+id).join('&'),{headers:{...jamHeaders,'x-jam-call':jamCall('/api/artists')}});for(const a of (artists||[]))if(a&&a.id!=null)artistName[a.id]=a.name;}catch{}}rows=(list||[]).map(t=>({rid:String(t.id),title:t.name,artist:artistName[t.artistId]||'',album:'',image:(t.cover?.big?.size300)||(t.cover?.small?.size100)||'',duration:Number(t.duration)||0,playbackMode:'catalog'}));}
   if(source==='wy'&&rows.length){try{const detail=await this.json('https://music.163.com/api/song/detail/?ids='+encodeURIComponent(JSON.stringify(rows.map(t=>Number(t.rid)))));for(const row of rows)row.image=detail.songs?.find(t=>String(t.id)===row.rid)?.album?.picUrl||row.image;}catch{}}
   values=rows.filter(t=>t.rid).map(t=>({...t,id:'online-'+createHash('sha256').update(source+':'+t.rid).digest('hex').slice(0,24),source,online:true,title:clean(t.title),artist:clean(t.artist),album:clean(t.album),ext:t.ext||'.mp3',bytes:0,cover:'',hasLyrics:false}));this.searches.set(key,{values,until:Date.now()+60000});while(this.searches.size>20)this.searches.delete(this.searches.keys().next().value);
  }return {tracks:this.remember(uid,values),page,more:page<30&&values.length===20};
 }
 async musicdlSearch(uid,query,page=1){
  query=String(query||'热门').trim().slice(0,80);
  if(!this.musicdl?.available())throw Error('musicdl运行环境尚未准备好');
  const {results}=await this.musicdl.search(query,{sources:['mg','kw','fivesing','audius','jiosaavn','jamendo']});
  const values=results.map(r=>({id:'online-'+createHash('sha256').update(r.source+':'+r.rid).digest('hex').slice(0,24),source:r.source,rid:r.rid,online:true,title:clean(r.title),artist:clean(r.artist),album:clean(r.album),image:r.image||'',duration:r.duration,ext:'.'+(r.format||'mp3'),bytes:r.bytes||0,cover:'',hasLyrics:false,playbackMode:'catalog'}));
  const platformCount=new Set(values.map(v=>v.source)).size;
  return {tracks:this.remember(uid,values),page:1,more:false,notice:'musicdl 聚合搜索 · '+values.length+' 首 / '+platformCount+' 个平台'};
 }
 async customSourceSearch(uid,id,query,page=1){
  const row=this.custom.row(uid,id),meta=row.meta;
  const platforms=(meta.platforms||[]).filter(p=>['wy','kg','kw','tx','mg'].includes(p));
  if(!platforms.length)throw Error('这个导入音源没有可用于搜索的平台；它只提供音频解析，请在其他音源搜索后把「下载工具」切到它');
  const settled=await Promise.allSettled(platforms.map(p=>this.search(uid,p,query||'热门',page)));
  const tracks=[],failed=platforms.filter((p,i)=>settled[i].status!=='fulfilled').map(p=>names[p]||p);
  for(const result of settled)if(result.status==='fulfilled')tracks.push(...result.value.tracks);
  const unique=[...new Map(tracks.map(t=>[t.id,t])).values()];
  if(!unique.length)throw Error(failed.length===platforms.length?'所选音源支持的平台都没能取得搜索结果（'+failed.join('、')+'）：'+(settled.find(r=>r.status==='rejected')?.reason?.message||'请稍后重试'):'没有找到相关歌曲');
  return {tracks:unique,page,more:false,notice:meta.name+' · 已通过它支持的平台搜索（'+platforms.map(p=>names[p]||p).join('/')+'）'+(failed.length?'；'+failed.join('、')+' 失败':'')+'；播放与下载请把「下载工具」切到这个音源',searchSources:platforms};
 }
 async qingtingSearch(uid,query,page=1){
  const platforms=['kg','kw','wy','tx','mg'];
  const settled=await Promise.allSettled(platforms.map(p=>this.search(uid,p,query||'热门',page)));
  const tracks=[],failed=platforms.filter((p,i)=>settled[i].status!=='fulfilled').map(p=>names[p]||p);
  for(const result of settled)if(result.status==='fulfilled')tracks.push(...result.value.tracks);
  const unique=[...new Map(tracks.map(t=>[t.id,t])).values()];
  if(!unique.length)throw Error(failed.length===platforms.length?'青听聚合源的五个平台都没有返回结果（'+failed.join('、')+'）':'没有找到相关歌曲');
  return {tracks:unique,page,more:false,notice:'青听聚合源 · '+unique.length+' 首 / '+new Set(unique.map(t=>t.source)).size+' 个平台（酷狗/酷我/网易云/QQ/咪咕）'+(failed.length?'；'+failed.join('、')+' 失败':''),searchSources:platforms};
 }
 async qingtingResolve(uid,track,force=false,level='standard'){
  if(!track)throw Error('请重新搜索这首歌');
  if(['preview','public'].includes(track.playbackMode))throw Object.assign(new Error('青听聚合源只解析完整歌曲：这条内容只有试听'),{status:422});
  const key='qingting:'+track.source+':'+track.rid+':'+level,cached=this.resolved.get(key);
  if(force)this.resolved.delete(key);
  if(!force&&cached?.until>Date.now())return cached.value;
  let payload;
  try{payload=await this.json('https://musicserver.haitangw.cc/v1/music/resolve-url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source:track.source,rid:track.rid,level})},{timeout:Math.min(this.requestTimeout||15000,4000),retries:1});}
  catch(error){throw Object.assign(new Error('青听解析网关暂时不可用：'+(clean(error.message)||'请求失败')),{status:502});}
  if(payload?.code==='APP_UPGRADE_REQUIRED'||/当前版本已停止服务/.test(payload?.message||''))throw Object.assign(new Error('青听解析网关已停止支持当前接口，请改用原下载工具或 musicdl'),{status:502});
  if(payload?.code!==0||!payload?.data?.url)throw Object.assign(new Error((clean(payload?.message)||'此音源没有提供这首歌可播放的音频')+'（所选音质 '+level+' 未取得，不会降级保存）'),{status:422});
  const headers={};for(const [k,v]of Object.entries(payload.data.playbackHeaders||payload.data.headers||{}))if(['referer','user-agent'].includes(k.toLowerCase()))headers[k]=String(v);
  const value={url:publicUrl(payload.data.url),headers,format:payload.data.format||'mp3',quality:payload.data.quality||null};
  this.resolved.set(key,{value,until:Date.now()+35000});
  while(this.resolved.size>30)this.resolved.delete(this.resolved.keys().next().value);
  return value;
 }
 async lxSearch(uid,query,page=1){
  const platforms=['kg','kw','wy','tx','mg'];
  const settled=await Promise.allSettled(platforms.map(p=>this.search(uid,p,query||'热门',page)));
  const tracks=[],failed=platforms.filter((p,i)=>settled[i].status!=='fulfilled').map(p=>names[p]||p);
  for(const result of settled)if(result.status==='fulfilled')tracks.push(...result.value.tracks);
  const unique=[...new Map(tracks.map(t=>[t.id,t])).values()];
  if(!unique.length)throw Error(failed.length===platforms.length?'洛雪引擎的五个平台都没有返回结果（'+failed.join('、')+'）':'没有找到相关歌曲');
  return {tracks:unique,page,more:false,notice:'洛雪引擎 · '+unique.length+' 首 / '+new Set(unique.map(t=>t.source)).size+' 个平台（酷狗/酷我/网易云/QQ/咪咕）'+(failed.length?'；'+failed.join('、')+' 失败':''),searchSources:platforms};
 }
 async lxResolve(uid,track,force=false,level='128k'){
  if(isCustomEngine(track?.source))throw Object.assign(new Error('自建解析不处理导入音源歌曲，请把下载工具切到该音源'),{status:422});
  const details=await nativeResolve(track,level);
  return {...details,fallbackEngine:'lx',engineName:'洛雪引擎（自建解析）',quality:level};
 }
 // —— 网易云 / 酷狗 下载接口（wydl / kgdl）：独立分支，不复用 wy/kg 与引擎 ——
 async interfaceCookie(platform){
  const stored=await readInterfaceAuth(this.dataRoot);
  return resolveInterfaceCookie(platform,stored);
 }
 async neteaseDownloadSearch(uid,query,page=1){
  const cookie=await this.interfaceCookie('wy');
  const rows=await neteaseInterface.searchSongs(query,{page,cookie,json:(u,o)=>this.json(u,o)});
  const values=rows.map(t=>({...t,id:'online-'+createHash('sha256').update('wydl:'+t.rid).digest('hex').slice(0,24),source:'wydl',online:true,ext:'.mp3',bytes:0,cover:'',hasLyrics:false,playbackMode:'full'}));
  return {tracks:this.remember(uid,values),page,more:false};
 }
 async kugouDownloadSearch(uid,query,page=1){
  const rows=await kugouInterface.searchSongs(query,{page,json:(u,o)=>this.json(u,o)});
  const values=rows.map(t=>({...t,id:'online-'+createHash('sha256').update('kgdl:'+t.rid).digest('hex').slice(0,24),source:'kgdl',online:true,ext:'.mp3',bytes:0,cover:'',hasLyrics:false,playbackMode:'full'}));
  return {tracks:this.remember(uid,values),page,more:false};
 }
 async resolvePlainInterface(track,force=false,level='standard'){
  const isNetease=track.source==='wydl';
  const platform=isNetease?'wy':'kg';
  const key=track.source+':'+track.rid+':'+level;
  const cached=this.resolved.get(key);
  if(force)this.resolved.delete(key);
  if(!force&&cached?.until>Date.now())return cached.value;
  const cookie=await this.interfaceCookie(platform);
  let result;
  if(isNetease){
   result=await neteaseInterface.resolveSongUrl(track.rid,{cookie,level,json:(u,o)=>this.json(u,o)});
  }else{
   result=await kugouInterface.resolveSongUrl(track.rid,{json:(u,o)=>this.json(u,o)});
  }
  if(result?.unavailable)throw Object.assign(new Error(result.reason),{status:422,kind:'empty'});
  const detail=isNetease?await neteaseInterface.songDetail(track.rid,{cookie,json:(u,o)=>this.json(u,o)}).catch(()=>null):null;
  const lyrics=isNetease?await neteaseInterface.songLyrics(track.rid,{cookie,json:(u,o)=>this.json(u,o)}).catch(()=>''):
   await fetchOnlineLyrics({...track,duration:Number(result.catalogDuration||track.duration)||0},(u,o)=>this.json(u,o)).catch(()=>'')||
   await fetchOnlineLyrics({...track,title:track.title.replace(/\s*[（(][^）)]*[）)]\s*$/,''),duration:Number(result.catalogDuration||track.duration)||0},(u,o)=>this.json(u,o)).catch(()=>'');
  const value={
   url:publicUrl(result.url),
   headers:isNetease?{Referer:'http://music.163.com/','User-Agent':'Mozilla/5.0'}:{},
   format:result.format,
   bitrate:result.bitrate,
   quality:result.quality,
   catalogDuration:Number(detail?.duration||result.catalogDuration||track.catalogDuration)||0,
   duration:Number(detail?.duration||track.duration)||0,
   lyrics:lyrics||'',
   coverUrl:detail?.image||track.image||'',
   matched:{title:detail?.title||track.title,artist:detail?.artist||track.artist,album:detail?.album||track.album,duration:Number(detail?.duration)||0,rid:track.rid},
  };
  this.resolved.set(key,{value,until:Date.now()+35000});
  while(this.resolved.size>30)this.resolved.delete(this.resolved.keys().next().value);
  return value;
 }
 async enginesWithHealth(uid){
  const health=this.healthStore(),list=this.custom?.engines(uid)||[],out=[];
  for(const engine of list){const row=await health.get(engine.id);const state=row?.status||'unknown';const stale=state==='disabled'&&/未通过实测/.test(row?.reason||'');const effective=stale?'unknown':state;out.push({...engine,status:effective==='unknown'?engine.status:effective,healthReason:row?.reason||'',available:Boolean(engine.available)&&(effective!=='disabled'),healthStatus:effective,staleHealth:stale});}
  return out;
 }
 async healthSnapshot(){return this.healthStore().load();}
 async noteEngineResult(engine,error){const health=this.healthStore();if(error){await health.noteFailure(engine,error);}else await health.noteSuccess(engine);}
 healthStore(){if(!this.dataRoot)return this._noHealth||(this._noHealth={peek:()=>null,get:async()=>null,load:async()=>({}),noteFresh:async()=>{},noteSuccess:async()=>{},noteFailure:async()=>{},probeHost:async()=>null});return this._health||(this._health=new SourceHealth({dataRoot:this.dataRoot}));}
 async probeSources(uid){const store=this.healthStore(),list=this.custom?.engines(uid)||[];await Promise.all(list.map(engine=>{const host=SOURCE_HOSTS[engine.name]||(engine.hosts||[])[0];return host?store.probeHost(engine.id,host).catch(()=>null):null;}));return this.healthSnapshot();}
 async resolve(uid,id,force=false,level='standard',{allowAccount=true}={}){
  const track=this.get(uid,id);
  const account=allowAccount?globalThis.minelinkMusicAccountDiscovery:undefined;
  if(!track||!['wy','tx','kg','qishui'].includes(track.source)||!account)return this.resolveCatalog(uid,id,force,level);
  const sourceFirst=this.preferences(uid).playbackOrder==='source-first';
  const readAccount=async memberOnly=>{
   if(track.source!=='wy')return null;
   return (await account(uid,track.source,'playback',{track,level,memberOnly}).catch(()=>null))||null;
  };
  let session=sourceFirst?null:await readAccount(true);
  if(session?.details)return session.details;
  if(this.custom?.engines(uid).some(engine=>isCustomEngine(engine.id)&&this.custom.supports(uid,engine.id,track))){
   const custom=await this.resolveFallback(uid,track,level,force,undefined,{customOnly:true}).catch(()=>null);
   if(custom)return custom;
  }
  if(track.source==='wy'&&(!session||session.member===false)){
   session=await readAccount(false);
   if(session?.details)return session.details;
  }
  try{return await this.resolveCatalog(uid,id,force,level);}
  catch(error){
   if(session?.restricted)throw Object.assign(new Error('此歌曲需要平台播放权限（例如有效会员），且没有可用的匹配音源'),{status:422});
   throw error;
  }
 }
 async resolveCatalog(uid,id,force=false,level='standard'){const track=this.get(uid,id);if(track&&isCustomEngine(track.source)){try{return await this.custom.resolve(uid,track.source,track,'standard');}catch(error){const failure=onlineNetworkError(error,'导入音源');if(failure.status)throw failure;throw Object.assign(new Error(clean(error.message).replace(/https?:\/\/\S+/gi,'[音源地址]')||'导入音源未能取得音频，请重新检测'),{status:502});}}if(!track)throw Error('请重新搜索这首歌');if(['bili','spotify','ytmusic'].includes(track.source))throw Error('此音源已移除');if(this.publicCatalogs?.supports(track.source)){const details=await this.publicCatalogs.playback(track,force);this.updatePublicPlayback(uid,track,details);return details;}if(track.source==='apple'&&track.playbackMode==='catalog'){const result=await this.json('https://itunes.apple.com/lookup?'+new URLSearchParams({id:track.rid,country:this.apple?.region||'cn'}));const row=result.results?.find(t=>String(t.trackId)===String(track.rid)&&t.previewUrl);if(!row)throw Error('Apple Music 未提供此歌曲的试听；当前账号不能在播放器内播放整首');const details={url:publicUrl(row.previewUrl),headers:{},format:'m4a',duration:0,isPreview:true,notice:'Apple 官方试听片段，并非完整歌曲'};this.updatePublicPlayback(uid,track,details);return details;}if(['wydl','kgdl'].includes(track.source))return this.resolvePlainInterface(track,force,level);if(track.playbackMode==='catalog')throw Error('此平台尚未提供播放器内可用音频，未打开外部窗口');if(track.playbackMode==='preview')return {url:publicUrl(track.previewUrl),headers:{},format:'m4a',duration:0,isPreview:true,notice:track.playbackNotice||'平台官方试听片段，并非完整歌曲'};const key=track.source+':'+track.rid+':'+level,cached=this.resolved.get(key);if(force)this.resolved.delete(key);if(!force&&cached?.until>Date.now())return cached.value;if(this.pendingResolve.has(key))return this.resolveLegacyTask(this.pendingResolve.get(key),uid,track,level,key,force);
  if(nativeSupports(track)&&!(typeof this.fetcher==='function'&&this.fetcher!==globalThis.fetch)){try{const value=await nativeResolve(track,level);this.resolved.set(key,{value,until:Date.now()+35000});while(this.resolved.size>30)this.resolved.delete(this.resolved.keys().next().value);return value;}catch(nativeError){this.nativeFailure=nativeError;}}
  if(this.legacyUnavailableUntil>Date.now())return this.resolveFallback(uid,track,level,force,this.legacyFailure?.legacyUnavailable?this.legacyFailure:undefined);
  if(this.legacyNetworkCooldown.get(track.source)>Date.now())return this.resolveFallback(uid,track,level,force);
  const task=(async()=>{const j=await this.json('https://musicserver.haitangw.cc/v1/music/resolve-url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source:track.source,rid:track.rid,level})},{timeout:Math.min(this.requestTimeout||15000,2500),retries:0});if(j.code==='APP_UPGRADE_REQUIRED'||/当前版本已停止服务/.test(j.message||'')){throw Object.assign(new Error('原解析服务已停止支持当前接口'),{status:502,legacyUnavailable:true});}if(j.code!==0||!j.data?.url)throw Object.assign(new Error(clean(j.message)||'此音源没有提供这首歌的可播放音频'),{status:422});const headers={};for(const [k,v]of Object.entries(j.data.playbackHeaders||j.data.headers||{}))if(['referer','user-agent'].includes(k.toLowerCase()))headers[k]=String(v);const value={url:publicUrl(j.data.url),headers,format:j.data.format||'mp3'};this.resolved.set(key,{value,until:Date.now()+35000});while(this.resolved.size>30)this.resolved.delete(this.resolved.keys().next().value);return value;})();this.pendingResolve.set(key,task);return this.resolveLegacyTask(task,uid,track,level,key,force);
 }
 async resolveLegacyTask(task,uid,track,level,key,force){
  try{return await task;}catch(error){
   const connectionFailure=error.status===502||[403,429,451].includes(error.httpStatus);
   if(error.legacyUnavailable){
    this.legacyFailure=error;
    this.legacyUnavailableUntil=Date.now()+300000;
   }
   else if(connectionFailure)this.legacyNetworkCooldown.set(track.source,Date.now()+30000);
   return this.resolveFallback(uid,track,level,force,error);
  }
  finally{if(this.pendingResolve.get(key)===task)this.pendingResolve.delete(key);}
 }
 async resolveFallback(uid,track,level,force,cause,{customOnly=false}={}){
  const key=JSON.stringify([uid,track.source,track.rid,level,this.preferences(uid).engine,customOnly]);
  if(force)this.resolved.delete(key);
  const cached=this.resolved.get(key);
  if(cached?.until>Date.now())return cached.value;
  let task=this.pendingFallback.get(key);
  if(!task){
   task=this.findFallback(uid,track,level,cause,customOnly);
   this.pendingFallback.set(key,task);
  }
  try{
   const value=await task;
   this.resolved.set(key,{value,until:Date.now()+35000});
   while(this.resolved.size>30)this.resolved.delete(this.resolved.keys().next().value);
   return value;
  }finally{
   if(this.pendingFallback.get(key)===task)this.pendingFallback.delete(key);
  }
 }
 async findFallback(uid,track,level,cause,customOnly){
  const eligible={standard:['standard','128k','low'],exhigh:['320k','high'],lossless:['flac','lossless']}[level]||[];
  const engines=this.custom?.engines(uid)||[],preferred=this.preferences(uid).engine;
  const order=[...new Set([preferred,...engines.map(item=>item.id)])].filter(id=>id!=='legacy'&&id!=='musicdl');
  const candidates=preferred==='musicdl'?[...order,'musicdl']:order;
  const attempts=[];
  const controller=new AbortController();
  const attempt=(id,timeout,resolve,fetchMedia)=>{
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(timeout)]);
   attempts.push(Promise.resolve().then(async()=>{
    const result=await resolve(signal);
    if(level==='lossless'&&!['flac','m4a','mp4'].includes(result.format))throw Error('此音源未返回无损音频');
    await this.checkFallbackMedia(result,fetchMedia,signal);
    return {...result,fallbackEngine:id,notice:'已使用 '+(result.engineName||'musicdl')+' 获取同平台歌曲'};
   }));
  };
  const timeout=this.requestTimeout||15000;
  let customAttempts=0;
  let nativeError=null;
  if(!customOnly&&nativeSupports(track))attempt('native',timeout,async()=>{try{return await nativeResolve(track,level);}catch(error){nativeError=error;throw error;}},this.fetcher);
  for(const id of candidates){
   if(id==='musicdl'){
    if(!customOnly&&this.musicdl?.available()&&(level==='standard'?this.musicdl.supports(track):this.musicdl.supportsQuality?.(track,level)))
     attempt(id,Math.max(timeout,22000),signal=>this.musicdl.resolve(track,{signal,level}),this.fetcher);
    continue;
   }
   if(customAttempts>=3||!isCustomEngine(id)||!this.custom?.supports(uid,id,track))continue;
   const choices=this.custom.choices(uid,id,track).choices;
   const quality=eligible.find(value=>choices.some(choice=>choice.level===value));
   if(!quality)continue;
   customAttempts++;
   attempt(id,Math.min(timeout,9000),signal=>this.custom.resolve(uid,id,track,quality,{signal}),(...args)=>this.custom.fetchMedia(...args));
  }
  this.controllers.add(controller);
  try{return await Promise.any(attempts);}
  catch{
   const specific=nativeError?.message?clean(nativeError.message):'';
   const message=attempts.length?(specific?specific+'；':'')+'同平台音源未能在当前网络取得这首歌的所选音质。':'没有可用于这首歌和所选音质的同平台备用音源。';
   throw Object.assign(new Error((cause?.message&&!/原解析服务已停止支持/.test(cause.message)?cause.message+'。':'')+message),{status:502});
  }finally{
   controller.abort();
   this.controllers.delete(controller);
  }
 }
 async checkFallbackMedia(result,fetchMedia,signal){
  let response=await fetchMedia(result.url,{headers:{...result.headers,Range:'bytes=0-1023'},signal});
  if([400,405,416].includes(response.status)){
   await response.body?.cancel().catch(()=>{});
   response=await fetchMedia(result.url,{headers:result.headers,signal});
  }
  try{
   const type=response.headers.get('content-type')||'';
   if(!response.ok||!response.body||/html|json|text\//i.test(type))throw Error('备用音频不可用');
   const reader=response.body.getReader();
   try{const {value}=await reader.read();if(!value?.length)throw Error('备用音频为空');}
   finally{await reader.cancel().catch(()=>{});}
  }finally{if(response.body&&!response.body.locked)await response.body.cancel().catch(()=>{});}
 }
 updatePublicPlayback(uid,track,details){const row=this.db.prepare('SELECT payload FROM online_tracks WHERE user_id=? AND id=?').get(uid,track.id);if(!row)return;const current=JSON.parse(row.payload);delete current.playbackProvider;this.db.prepare('UPDATE online_tracks SET payload=? WHERE user_id=? AND id=?').run(JSON.stringify({...current,catalogDuration:current.catalogDuration||current.duration||0,duration:0,playbackMode:details.isPreview?'preview':'public',playbackNotice:details.notice,...(track.source==='apple'?{previewUrl:details.url}:{})}),uid,track.id);}
 signature(uid,id,level='standard'){return createHmac('sha256',this.secret).update(uid+'/'+id+'/'+level).digest('hex');}
 virtual(uid,id,neteaseQuality='standard'){const t=this.get(uid,id);if(!t)return null;const level=t.source==='wy'?neteaseQuality:'standard';const url=new URL(this.origin+'/api/online-stream/'+uid+'/'+id);url.searchParams.set('access',this.signature(uid,id,level));if(level!=='standard')url.searchParams.set('quality',level);return {...t,hash:id,lyrics:this.playbackLyrics(t,t.lyrics||''),local_path:url.href};}
 playbackLyrics(t,text){return t?.playbackMode==='preview'&&t.lyricOffset>0?'[offset:-'+Math.round(t.lyricOffset*1000)+']\n'+text:text;}
 async lyrics(uid,id,{full=false}={}){
  const t=this.get(uid,id);if(!t||(['preview','catalog','public'].includes(t.playbackMode)&&t.source!=='qishui'))return '';if(t.lyrics)return full?t.lyrics:this.playbackLyrics(t,t.lyrics);
  const key=uid+':'+id;this.pendingLyrics??=new Map();let task=this.pendingLyrics.get(key);
  if(!task){task=(async()=>{try{const fromPublic=t.source==='qishui'?await this.publicCatalogs?.lyrics(t):null;const text=String(fromPublic?.lyrics||await fetchOnlineLyrics(t,this.json.bind(this))).slice(0,150000);const lyricOffset=fromPublic?.lyricOffset||0;if(text){const current=this.get(uid,id);if(current)this.db.prepare('UPDATE online_tracks SET payload=? WHERE user_id=? AND id=?').run(JSON.stringify({...current,lyrics:text,hasLyrics:true,lyricOffset}),uid,id);}if(!text&&t.source==='qishui')this.recognition?.start(uid,t);return {text,lyricOffset};}catch{if(t.source==='qishui')this.recognition?.start(uid,t);return {text:'',lyricOffset:0};}})();this.pendingLyrics.set(key,task);}
  try{const {text,lyricOffset}=await task;return full?text:this.playbackLyrics({...t,lyricOffset},text);}finally{if(this.pendingLyrics.get(key)===task)this.pendingLyrics.delete(key);}
 }
 async saveRecognisedLyrics(uid,track,text){const current=this.get(uid,track.id);if(!current||(current.lyrics&&current.lyricSource!=='recognition'))return;const previous=current.lyrics||'';this.db.prepare('UPDATE online_tracks SET payload=? WHERE user_id=? AND id=?').run(JSON.stringify({...current,lyrics:text,hasLyrics:true,lyricSource:'recognition',lyricOffset:0}),uid,track.id);for(const local of this.db.prepare('SELECT t.* FROM tracks t JOIN online_tracks o ON o.downloaded_id=t.id AND o.user_id=t.user_id WHERE o.user_id=? AND o.id=?').all(uid,track.id)){if(local.lyrics&&local.lyrics!==previous)continue;if(local.lyrics===previous&&previous){this.db.prepare('UPDATE tracks SET lyrics=? WHERE user_id=? AND id=?').run(text,uid,local.id);for(const sidecar of this.db.prepare('SELECT path,hash FROM download_sidecars WHERE user_id=? AND track_id=?').all(uid,local.id)){if(path.extname(sidecar.path).toLowerCase()!=='.lrc')continue;try{const before=await readFile(sidecar.path);if(createHash('sha256').update(before).digest('hex')!==sidecar.hash||before.toString('utf8')!==previous)continue;await writeFile(sidecar.path,text);const hash=createHash('sha256').update(text).digest('hex');this.db.prepare('UPDATE download_sidecars SET hash=? WHERE user_id=? AND track_id=? AND path=?').run(hash,uid,local.id,sidecar.path);for(const job of this.jobs.values())if(job.uid===uid)for(const owned of job.ownedFiles||[])if(owned.path===sidecar.path){owned.hash=hash;this.history?.save(job);}}catch{}}}else await this.recoverLocalLyrics(uid,local);}}
 async recoverLocalLyrics(uid,track){
  if(track.lyrics)return track.lyrics;const row=this.db.prepare('SELECT id FROM online_tracks WHERE user_id=? AND downloaded_id=?').get(uid,track.id);if(!row)return '';const source=this.get(uid,row.id);if(source?.source!=='qishui')return '';
  const text=await this.lyrics(uid,row.id,{full:true});if(!text)return '';this.db.prepare('UPDATE tracks SET lyrics=? WHERE user_id=? AND id=?').run(text,uid,track.id);track.lyrics=text;
  if(this.preferences(uid).saveLyrics&&track.local_path){const options=this.preferences(uid),file=path.join(options.lyricsFolder,path.basename(track.local_path,path.extname(track.local_path))+'.lrc');try{await mkdir(options.lyricsFolder,{recursive:true});await writeFile(file,text,{flag:'wx'});const hash=createHash('sha256').update(text).digest('hex');this.db.prepare('INSERT OR REPLACE INTO download_sidecars VALUES(?,?,?,?)').run(uid,track.id,file,hash);for(const job of this.jobs.values())if(job.uid===uid&&(job.localIds||[]).includes(track.id)){job.files??=[];job.ownedFiles??=[];if(!job.files.includes(file))job.files.push(file);if(!job.ownedFiles.some(f=>f.path===file))job.ownedFiles.push({path:file,hash});job.warnings=job.warnings?.filter(w=>!['文字正在本机识别，完成后自动补齐歌词','音源未提供可保存的歌词'].includes(w));this.history?.save(job);}}catch{}
  }return text;
 }
 async image(uid,id){let track=this.get(uid,id);if(track&&!track.image&&track.source==='kg'){try{const j=await this.json('https://www.kugou.com/root/getSongCover?hash='+encodeURIComponent(track.rid));const image=coverUrl(j.data?.[0]?.sizable_cover);if(image){track={...track,image};this.db.prepare('UPDATE online_tracks SET payload=? WHERE user_id=? AND id=?').run(JSON.stringify(track),uid,id);}}catch{}}if(!track?.image)throw Error('歌曲暂无封面');const url=publicUrl(track.image)+(track.source==='wy'?'?param=240y240':'');return this.imageFrom(url,{custom:isCustomEngine(track.source)});}
 async imageFrom(input,{custom=false}={}){const url=publicUrl(input);const cached=this.images.get(url);if(cached)return cached;const r=await (custom?this.custom.fetchMedia.bind(this.custom):this.fetcher)(url,{signal:AbortSignal.timeout(8000)});const type=r.headers.get('content-type')||'';if(!r.ok||type&&!/^(image\/|application\/octet-stream)/i.test(type)){await r.body?.cancel().catch(()=>{});throw Error('封面暂不可用');}const chunks=[];let size=0;for await(const chunk of r.body){size+=chunk.length;if(size>32*1024*1024)throw Error('封面过大');chunks.push(chunk);}const result={bytes:Buffer.concat(chunks),type};if(size<=512*1024){this.images.set(url,result);while(this.images.size>24)this.images.delete(this.images.keys().next().value);}return result;}
 async downloadedArtwork(track){
  const rows=this.db.prepare('SELECT id,payload FROM online_tracks WHERE user_id=? AND downloaded_id=?').all(track.user_id,track.id);
  if(!rows.length)return null;
  if(rows.length!==1)return {status:'online-ambiguous'};
  const linked=JSON.parse(rows[0].payload);
  let image;
  try{image=await this.image(track.user_id,rows[0].id);}
  catch(error){return {status:error.message==='歌曲暂无封面'?'online-no-image':'online-unavailable'};}
  const temp=path.join(this.dataRoot,'temp',randomUUID());
  try{
   await writeFile(temp,image.bytes,{flag:'wx'});
   const asset=await readTags(temp,'image');
   return {asset,platform:linked.source,platformId:rows[0].id};
  }catch{
   const refreshed=this.get(track.user_id,rows[0].id);
   if(refreshed?.image)this.images.delete(publicUrl(refreshed.image)+(refreshed.source==='wy'?'?param=240y240':''));
   return {status:'online-decode-failed'};
  }finally{await unlink(temp).catch(()=>{});}
 }
 async refreshDownloadedArtwork(uid,id){
  if(!this.resolveArtwork)return null;
  const track=this.db.prepare('SELECT * FROM tracks WHERE user_id=? AND id=?').get(uid,id);
  return track&&this.resolveArtwork(track,{retry:true});
 }
 async downloadEngineResolve(job,track,force=false){
  const e=engineFor(job.engine);if(!e)throw Error('下载工具无效');
  const cookie=await engineCookie(e.meta.platform);
  return e.resolve(track,job.level,{cookie,force});
 }
 async fetchCover(url){
  const u=new URL(String(url));
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('封面地址不受支持');
  for(let attempt=0;;attempt++){
   try{
    const r=await fetch(u.href,{headers:{'User-Agent':'Mozilla/5.0',Referer:u.origin+'/'},signal:AbortSignal.timeout(10000),redirect:'follow'});
    if(!r.ok)throw Error('封面读取失败');
    if(!/image\//i.test(r.headers.get('content-type')||''))throw Error('封面不是图片');
    const bytes=Buffer.from(await r.arrayBuffer());
    if(!bytes.length||bytes.length>3*1024*1024)throw Error('封面大小异常');
    return bytes;
   }catch(error){if(attempt>=1)throw error;await new Promise(resolve=>setTimeout(resolve,400));}
  }
 }
 async openAudio(resolve,fetchMedia,options,accept=()=>true){
  for(let attempt=0;attempt<2;attempt++){
   options.signal?.throwIfAborted();
   const details=await resolve(attempt>0);
   options.signal?.throwIfAborted();
   if(!accept(details))throw Error('此内容当前只提供试听，无法下载完整音频');
   let response;
   const deadline=new AbortController();
   const timer=setTimeout(()=>deadline.abort(new DOMException('音频连接超时','TimeoutError')),this.requestTimeout||15000);
   const signal=options.signal?AbortSignal.any([options.signal,deadline.signal]):deadline.signal;
   try{
    response=await fetchMedia(details)(details.url,{...options,signal,headers:{...details.headers,...options.headers}});
   }catch(error){
    if(attempt||options.signal?.aborted)throw error;
    continue;
   }finally{clearTimeout(timer);}
   const type=response.headers.get('content-type')||'';
   if(response.ok&&response.body&&!/html|json|text\//i.test(type))return {details,response};
   await response.body?.cancel().catch(()=>{});
   if(!attempt&&(response.ok||[401,403,404,410,429,500,502,503,504].includes(response.status)))continue;
   throw Object.assign(new Error(response.ok?'音源没有返回音频文件':'音频服务器返回 HTTP '+response.status+'，请重试或切换音源'),{status:502});
  }
 }
 async stream(req,res,uid,id,{allowAccount=true,neteaseQuality='standard'}={}){
  const controller=new AbortController();this.controllers.add(controller);res.once('close',()=>controller.abort());
  try{
   const track=this.get(uid,id);
   const level=allowAccount&&track?.source==='wy'?neteaseQuality:'standard';
   const resolve=async force=>{
    if(level==='standard')return this.resolve(uid,id,force,level,{allowAccount});
    const account=await globalThis.minelinkMusicAccountDiscovery?.(uid,'wy','playback',{track,level,memberOnly:false});
    if(!account?.details||account.details.quality!==level)throw Object.assign(new Error('网易云未提供此曲的所选音质，请在账号中心确认授权，或在音频设置切换档位。'),{status:422});
    return account.details;
   };
   const {response:upstream}=await this.openAudio(
    resolve,
    details=>(isCustomEngine(this.get(uid,id)?.source)||isCustomEngine(details.fallbackEngine))?this.custom.fetchMedia.bind(this.custom):this.fetcher,
    {headers:req.headers.range?{Range:req.headers.range}:{},signal:controller.signal},
   );
   res.statusCode=upstream.status;for(const name of ['content-type','content-length','content-range','accept-ranges'])if(upstream.headers.get(name))res.setHeader(name,upstream.headers.get(name));res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');
   if(req.method==='HEAD'){await upstream.body?.cancel();res.end();return;}
   await pipeline(Readable.fromWeb(upstream.body),res,{signal:controller.signal});
  }catch(error){throw onlineNetworkError(error,'读取歌曲音频');}finally{this.controllers.delete(controller);}
 }

 preferences(uid){const row=this.db.prepare('SELECT ask,cache,prompt_explicit FROM download_options WHERE user_id=?').get(uid);let layout={};try{layout=JSON.parse(this.db.prepare('SELECT payload FROM download_layout WHERE user_id=?').get(uid)?.payload||'{}');}catch{}delete layout.askDownload;delete layout.cacheFolder;if(layout.engine==='qingting')delete layout.engine;if(isCustomEngine(layout.engine)&&!this.custom?.list(uid).some(s=>s.id===layout.engine&&usableSource(s)))delete layout.engine;return {askDownload:row?.prompt_explicit?!!row.ask:!this.db.prepare('SELECT folder FROM online_preferences WHERE user_id=?').get(uid)?.folder,cacheFolder:row?.cache||path.join(this.dataRoot,'download-cache'),group:'none',naming:'artist-title',concurrency:1,lyricsFolder:this.folder(uid),saveLyrics:true,saveCoverFile:true,engine:'legacy',...layout,duplicatePrompt:layout.duplicatePrompt!==false,playbackOrder:layout.playbackOrder==='source-first'?'source-first':'account-first',deletePrompt:layout.deletePrompt==='never'?'never':layout.deletePrompt==='day'&&layout.deletePromptUntil>Date.now()?'day':'always'};}
 setPreferences(uid,input){const before=this.preferences(uid);let stored={};try{stored=JSON.parse(this.db.prepare('SELECT payload FROM download_layout WHERE user_id=?').get(uid)?.payload||'{}');}catch{}if(input.deletePrompt!==undefined&&!['always','day','never'].includes(input.deletePrompt))throw Error('单条删除提示设置无效');if(input.playbackOrder!==undefined&&!["account-first","source-first"].includes(input.playbackOrder))throw Error("播放顺序无效");if(input.duplicatePrompt!==undefined&&typeof input.duplicatePrompt!=='boolean')throw Error('重复下载提示设置无效');const layout={duplicatePrompt:input.duplicatePrompt??before.duplicatePrompt,playbackOrder:input.playbackOrder??before.playbackOrder,deletePrompt:input.deletePrompt??before.deletePrompt,deletePromptUntil:input.deletePrompt==='day'?Date.now()+86400000:input.deletePrompt===undefined?stored.deletePromptUntil:undefined,engine:input.engine??stored.engine??before.engine,group:input.group??before.group,naming:input.naming??before.naming,concurrency:input.concurrency??before.concurrency,...(stored.lyricsFolder?{lyricsFolder:stored.lyricsFolder,lyricsFolderExplicit:stored.lyricsFolderExplicit===true}:{}),saveLyrics:input.saveLyrics??before.saveLyrics,saveCoverFile:input.saveCoverFile??before.saveCoverFile};if((input.engine!==undefined&&!(['legacy','musicdl','lx'].includes(layout.engine)||isDownloadEngine(layout.engine)||this.custom?.list(uid).some(s=>s.id===layout.engine&&usableSource(s))))||!['none','artist','album'].includes(layout.group)||!['title','artist-title','title-artist'].includes(layout.naming)||![1,2,3].includes(Number(layout.concurrency))||typeof layout.saveLyrics!=='boolean'||typeof layout.saveCoverFile!=='boolean')throw Error('下载设置无效');layout.concurrency=Number(layout.concurrency);if(input.askDownload!==undefined){if(typeof input.askDownload!=='boolean')throw Error('下载提示设置无效');this.db.prepare('INSERT INTO download_options(user_id,ask,prompt_explicit) VALUES(?,?,1) ON CONFLICT(user_id) DO UPDATE SET ask=excluded.ask,prompt_explicit=1').run(uid,input.askDownload?1:0);}this.db.prepare('INSERT INTO download_layout VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload').run(uid,JSON.stringify(layout));}
 async selectLocation(uid,kind='download'){const selected=await this.chooseFolder?.();if(!selected)return {cancelled:true,folder:this.folder(uid),...this.preferences(uid)};if(kind==='lyrics'){const current=this.preferences(uid);this.db.prepare('INSERT INTO download_layout VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload').run(uid,JSON.stringify({...current,lyricsFolder:selected,lyricsFolderExplicit:true}));}else if(kind==='cache')this.db.prepare('INSERT INTO download_options(user_id,cache) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET cache=excluded.cache').run(uid,selected);else this.setDownloadFolder(uid,selected);return {cancelled:false,folder:this.folder(uid),...this.preferences(uid)};}
 folder(uid){return this.db.prepare('SELECT folder FROM online_preferences WHERE user_id=?').get(uid)?.folder||process.env.MINELINK_DOWNLOAD_DIR||path.join(os.homedir(),'Downloads','MineLink');}
 setDownloadFolder(uid,folder){const previous=this.folder(uid);let stored={};try{stored=JSON.parse(this.db.prepare('SELECT payload FROM download_layout WHERE user_id=?').get(uid)?.payload||'{}');}catch{}if(stored.lyricsFolder&&!stored.lyricsFolderExplicit&&path.resolve(stored.lyricsFolder).toLowerCase()===path.resolve(previous).toLowerCase()){delete stored.lyricsFolder;delete stored.lyricsFolderExplicit;this.db.prepare('INSERT INTO download_layout VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload').run(uid,JSON.stringify(stored));}this.db.prepare('INSERT INTO online_preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET folder=excluded.folder').run(uid,folder);}
 async selectFolder(uid){if(!this.chooseFolder)throw Error('请在桌面版中选择下载文件夹');const folder=await this.chooseFolder();if(folder)this.setDownloadFolder(uid,folder);return this.folder(uid);}
 favorites(uid){return this.db.prepare('SELECT * FROM online_tracks WHERE user_id=? AND favorite=1 ORDER BY rowid DESC LIMIT 100').all(uid).map(row=>this.view(uid,row)).filter(t=>!['bili','spotify','ytmusic'].includes(t.source));}
 favorite(uid,id){const t=this.get(uid,id);if(!t)throw Error('找不到在线歌曲');this.db.prepare('UPDATE online_tracks SET favorite=? WHERE user_id=? AND id=?').run(t.favorite?0:1,uid,id);return this.get(uid,id);}
 async downloadChoices(uid,id,engine=this.preferences?.(uid)?.engine||'legacy'){if(isDownloadEngine(engine)){const t=this.get(uid,id);if(!t)throw Error('找不到在线歌曲');const e=engineFor(engine);return e.choices(t,{cookie:await engineCookie(e.meta.platform)});}if(isCustomEngine(engine)){const t=this.get(uid,id);if(!t)throw Error('找不到在线歌曲');return this.custom.choices(uid,engine,t);}if(engine==='qingting')throw Error('青听聚合源已下线：网关已停止支持当前接口，无法取得所选音质；请改用洛雪引擎、原下载工具或已验证的自定义音源');if(!(['legacy','musicdl','lx'].includes(engine)||isCustomEngine(engine)||isDownloadEngine(engine)))throw Error('下载工具无效');const track=this.get(uid,id);if(!track)throw Error('找不到在线歌曲');if(isCustomEngine(track.source)&&engine!==track.source)return{choices:[],notice:'请在下载工具中选择此歌曲的同名导入音源'};if(['wydl','kgdl'].includes(track.source))return {choices:[{level:'standard',label:'标准音质',format:'mp3'}],formats:['auto'],notice:'本接口匿名可取免费曲；会员/版权曲需在账号中心填入你自己账号的 Cookie，仅使用该账号自身权益。'};if(engine==='musicdl')return this.musicdl?.available()&&this.musicdl.supports(track)?{choices:[{level:'standard',label:'musicdl实际可用音质'}],formats:['auto'],notice:'使用musicdl获取同一平台同一歌曲，按实际格式保存；不替换翻唱，也不把试听保存为整曲。'}:{choices:[],notice:track.mediaKind==='video'?'发布视频音频请切回原下载工具':'musicdl暂不支持此来源或运行环境未就绪，请切换原下载工具'};if(engine==='lx'){const levels=nativeLevels(track.source);return levels.length?{choices:levels.map(l=>({level:l,label:qualityLabel[l]||l,format:levelFormat(l)})),formats:['auto'],notice:'洛雪引擎（自建解析）'+names[track.source]+' · 实测可用档位：'+levels.map(l=>qualityLabel[l]||l).join(' / ')+'；酷狗/QQ/咪咕暂需签名，未列入'} : {choices:[],notice:'洛雪引擎（自建解析）暂不支持'+names[track.source]+'：酷狗/QQ/咪咕需平台签名，请改用 musicdl 兜底或原下载工具'};}if(track.source==='qishui'&&track.mediaKind==='video'){const details=await this.resolve(uid,id);if(details.isPreview)return {choices:[],notice:'这条视频只提供试听，不能当作完整视频音频下载'};return {choices:[{level:'standard',label:'发布视频的原音频'}],formats:['auto','mp3'],notice:'只保存这条发布视频中的音频，不含画面。原格式直接提取音轨；MP3 会转换，不伪装无损。'};}if(['preview','catalog','public'].includes(track.playbackMode))return {choices:[],notice:'此平台仅提供试听或目录，不能下载'};let config;try{config=JSON.parse(await readFile(path.join(this.root,'online-sources.json'),'utf8'));}catch{}const levels=config?.lines?.find(s=>s.id===track.source)?.levels||['standard'];
const labels={standard:'标准音质','128k':'标准 128k','192k':'192k','320k':'高音质 320k',flac:'无损 FLAC',flac24bit:'无损 24bit FLAC',exhigh:'高音质',lossless:'无损音质',hires:'高解析无损',atmos:'全景声',atmos_plus:'全景声增强',master:'母带',jymaster:'超清母带',clear:'臻清',sky:'沉浸声',jyeffect:'音效增强'};return {choices:levels.filter(level=>Object.hasOwn(labels,level)).map(level=>({level,label:labels[level],format:levelFormat(level)})),notice:'可选音质按平台列出。能否下载取决于当前歌曲和音源；所选音质不可用时会提示，文件按真实格式保存。'};}
 download(uid,id,selection={}, {checkLocal=true,allowDuplicate=false}={}){const engine=selection.engine||this.preferences(uid).engine;if(engine==='qingting')throw Error('青听聚合源已下线：网关已停止支持当前接口；请改用洛雪引擎、原下载工具或已验证的自定义音源');if(!(['legacy','musicdl','lx'].includes(engine)||isCustomEngine(engine)||isDownloadEngine(engine)))throw Error('下载工具无效');const level=selection.level||'standard',format=selection.format||'auto';if(!/^[a-z0-9_]{1,24}$/.test(level)||!['auto','mp3','flac'].includes(format))throw Error('下载格式或音质选项无效');if([...this.jobs.values()].some(j=>j.uid===uid&&j.trackId===id&&j.state==='running'))throw Error('这首歌曲正在下载，请等待完成');const existing=[...this.jobs.values()].find(j=>j.uid===uid&&j.state==='running');if(existing&&[...this.jobs.values()].filter(j=>j.uid===uid&&j.state==='running').length>=this.preferences(uid).concurrency)throw Error('请等待当前歌曲下载完成');if([...this.jobs.values()].filter(j=>j.state==='running').length>=3)throw Error('当前下载任务较多，请稍后再试');const track=this.get(uid,id);if(!track)throw Error('找不到在线歌曲');if(isCustomEngine(track.source)&&engine!==track.source)throw Error('请在下载工具中选择此歌曲的同名导入音源');const blocked=this.healthStore().peek(engine);if(blocked?.status==='disabled'&&!/未通过实测/.test(blocked.reason||'')&&!['legacy','musicdl','lx'].includes(engine)&&!isDownloadEngine(engine))throw Error('「'+(this.custom?.engines?.(uid)||[]).find(e=>e.id===engine)?.name||engine+'」已停用：'+(blocked.reason||'多次失败后自动停用')+'。请改用「原下载工具」「musicdl」或已验证的自定义音源');if(isCustomEngine(engine)&&!this.custom?.supports(uid,engine,track))throw Error('导入音源当前不可用或不支持此歌曲平台，请在下载设置中查看原因');if(engine==='musicdl'&&(!this.musicdl?.available()||!this.musicdl.supports(track)))throw Error('此内容暂不支持musicdl，请切回原下载工具');if(engine==='legacy'&&['preview','catalog','public'].includes(track.playbackMode)&&!(track.source==='qishui'&&track.mediaKind==='video'&&track.playbackMode==='public'))throw Error('此平台仅提供目录或试听，不支持下载');if(engine==='qingting'&&['preview','public'].includes(track.playbackMode))throw Error('青听聚合源只能下载完整歌曲，这条内容只有试听');if(engine==='lx'){if(['preview','public'].includes(track.playbackMode))throw Error('洛雪引擎只能下载完整歌曲，这条内容只有试听');}if(checkLocal&&!allowDuplicate&&track.downloadedId)return {state:'done',trackId:track.downloadedId};const job={id:randomUUID(),uid,trackId:id,state:'running',bytes:0,total:0,level,format,engine,checkLocal,allowDuplicate,engineName:isCustomEngine(engine)?this.custom.row(uid,engine).meta.name:isDownloadEngine(engine)?ENGINE_NAMES[engine]:engine==='qingting'?'青听聚合源':engine==='musicdl'?'musicdl':undefined,title:track.title,artist:track.artist,source:track.source,onlineId:id,created:Date.now()};this.jobs.set(job.id,job);this.history?.save(job);const task=this.runDownload(job,track).then(()=>{if(job.engine==='lx'||isCustomEngine(job.engine))this.healthStore().noteFresh(job.engine,true).catch(()=>{});},()=>{if(job.engine==='lx'||isCustomEngine(job.engine))this.healthStore().noteFresh(job.engine,false,job.error||job.healthReason).catch(()=>{});}).finally(()=>{job.finished=Date.now();this.history?.save(job);this.executions.delete(job.id);});this.executions.set(job.id,task);return {...job,uid:undefined};}
 async clearDownloadCache(uid){let files=0,bytes=0;for(const row of this.db.prepare('SELECT path FROM download_temps WHERE user_id=?').all(uid)){if(this.activeTemps.has(row.path))continue;if(!/^[a-f0-9-]{36}\.part$/i.test(path.basename(row.path)))continue;try{const info=await stat(row.path);await unlink(row.path);files++;bytes+=info.size;}catch(error){if(error.code!=='ENOENT')throw error;}this.db.prepare('DELETE FROM download_temps WHERE path=?').run(row.path);}return {files,bytes};}
 async runDownload(job,track){let temp,extracted;const controller=new AbortController();this.controllers.add(controller);this.jobControllers.set(job.id,controller);const timer=setTimeout(()=>controller.abort(),180000);try{const choices=await this.downloadChoices(job.uid,track.id,job.engine);if(!choices.choices.some(c=>c.level===job.level)&&!(nativeSupports(track)&&job.level==='standard'))throw Error('此音源配置不支持所选音质');const videoAudio=track.source==='qishui'&&track.mediaKind==='video';if(videoAudio&&!['auto','mp3'].includes(job.format))throw Error('发布视频音频只支持原格式或 MP3');job.phase='resolving';
 const {details:resolved,response:r}=await this.openAudio(
  force=>isDownloadEngine(job.engine)?this.downloadEngineResolve(job,track,force):isCustomEngine(job.engine)?this.custom.resolve(job.uid,job.engine,track,job.level,{signal:controller.signal}):job.engine==='musicdl'?(async()=>{try{return await this.musicdl.resolve(track,{signal:controller.signal});}catch(error){if(!nativeSupports(track))throw error;return this.resolve(job.uid,track.id,force,job.level,{allowAccount:false});}})():job.engine==='qingting'?this.qingtingResolve(job.uid,track,force,job.level):job.engine==='lx'?this.lxResolve(job.uid,track,force,job.level):this.resolve(job.uid,track.id,force,job.level,{allowAccount:false}),
  details=>isCustomEngine(details.fallbackEngine||job.engine)?this.custom.fetchMedia.bind(this.custom):this.fetcher,
  {signal:controller.signal},
  details=>!details.isPreview,
 );
 const actualEngine=resolved.fallbackEngine||job.engine;
 if(resolved.fallbackEngine)job.engineName=resolved.engineName||'musicdl';
 job.phase='downloading';
 const mime=r.headers.get('content-type')||'';
 let ext=/flac/i.test(mime+resolved.format)?'.flac':/m4a|mp4|aac/i.test(mime+resolved.format)?'.m4a':'.mp3';if(actualEngine==='musicdl'||isCustomEngine(actualEngine))ext='.'+({mp4:'m4a'}[resolved.format]||resolved.format);if(!videoAudio&&job.format!=='auto'&&ext!=='.'+job.format){await r.body.cancel();throw Error('音源实际返回 '+ext.slice(1).toUpperCase()+'，与所选 '+job.format.toUpperCase()+' 不符；未下载，请更换选项');}job.actualFormat=ext.slice(1);const options=this.preferences(job.uid),part=value=>{const clean=safeFilename(value,'').replace(/^ - /,'')||'歌曲';return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(clean)?'_'+clean:clean;};const meta={title:(resolved.matched&&resolved.matched.title)||track.title,artist:(resolved.matched&&resolved.matched.artist)||track.artist,album:(resolved.matched&&resolved.matched.album)||track.album};let folder=this.folder(job.uid);if(options.group!=='none')folder=path.join(folder,part(options.group==='artist'?meta.artist||'未知歌手':meta.album||'未知专辑'));await mkdir(folder,{recursive:true});const base=options.naming==='title'?part(meta.title):options.naming==='title-artist'?part(meta.title+' - '+meta.artist):safeFilename(meta.title,meta.artist);let final;const cache=this.preferences(job.uid).cacheFolder;await mkdir(cache,{recursive:true});temp=path.join(cache,randomUUID()+'.part');this.db.prepare('INSERT INTO download_temps VALUES(?,?,?)').run(temp,job.uid,Date.now());this.activeTemps.add(temp);job.tempFiles=[temp];this.history?.save(job);job.total=Number(r.headers.get('content-length'))||0;let hash=createHash('sha256');const meter=new Transform({transform(chunk,enc,cb){job.bytes+=chunk.length;if(job.bytes>150*1024*1024)return cb(Error('歌曲超过 150 MB 下载限制'));hash.update(chunk);cb(null,chunk);}});await pipeline(Readable.fromWeb(r.body),meter,createWriteStream(temp,{flags:'wx'}),{signal:controller.signal});if(!job.bytes)throw Error('音源返回了空文件');if(isDownloadEngine(actualEngine)){job.phase='verifying';const probe=await probeAudio(temp);const expected=Number(resolved.catalogDuration||track.catalogDuration||0);if(!probe.audio||!(probe.duration>0))throw Error('音源返回的音频无法解析，文件未保存');if(expected>0&&probe.duration+3<expected)throw Error('只取得约 '+Math.round(probe.duration)+' 秒，歌曲约 '+Math.round(expected)+' 秒；未将试听片段保存为整曲');if(/^(flac|flac24bit)$/.test(job.level)&&probe.audio.codec_name!=='flac')throw Error('实际编码是 '+probe.audio.codec_name+'，与所选无损不符，文件未保存');job.audioDuration=probe.duration;job.audioCodec=probe.audio.codec_name;job.verifiedFormat=probe.formatName;}
if(actualEngine==='musicdl'||isCustomEngine(actualEngine)||actualEngine==='lx'||['lossless','hires'].includes(job.level)){job.phase='verifying';const verified=await (isCustomEngine(actualEngine)?this.custom:this.musicdl).verify(temp,track,resolved,{signal:controller.signal,fullDecode:['lossless','hires'].includes(job.level)||(track.source==='kg'&&actualEngine==='musicdl'&&ext==='.flac')});if(verified.repaired){
 const info=await stat(temp);
 job.savedBytes=info.size;
 hash=createHash('sha256');
 for await(const chunk of (await import('node:fs')).createReadStream(temp,{signal:controller.signal}))hash.update(chunk);
}job.audioDuration=verified.actualDuration;job.audioCodec=verified.actualCodec;if((['lossless','hires'].includes(job.level)||(actualEngine==='lx'&&['flac','flac24bit'].includes(job.level)))&&!['flac','alac'].includes(verified.actualCodec))throw Error('实际音频编码不符合所选无损档，文件未保存');if(verified.actualFormat){if(!videoAudio&&job.format!=='auto'&&job.format!==verified.actualFormat)throw Error('实际音频格式与所选格式不符，文件未保存');ext='.'+verified.actualFormat;job.actualFormat=verified.actualFormat;}}if(videoAudio){job.phase='extracting';extracted=path.join(cache,randomUUID()+'.part');this.db.prepare('INSERT INTO download_temps VALUES(?,?,?)').run(extracted,job.uid,Date.now());this.activeTemps.add(extracted);job.tempFiles.push(extracted);this.history?.save(job);const audio=await extractVideoAudio({root:this.root,input:temp,output:extracted,selection:job.format,title:track.title,artist:track.artist,signal:controller.signal});ext=audio.ext;job.actualFormat=ext.slice(1);job.audioDuration=audio.duration;job.audioCodec=audio.codec;job.savedBytes=(await stat(extracted)).size;hash=createHash('sha256');for await(const chunk of (await import('node:fs')).createReadStream(extracted))hash.update(chunk);await unlink(temp);this.activeTemps.delete(temp);this.db.prepare('DELETE FROM download_temps WHERE path=?').run(temp);temp=extracted;extracted=null;}if(isDownloadEngine(actualEngine)||track.source==='wydl'||track.source==='kgdl'){const display=resolved.matched||{};const tagMeta={title:display.title||track.title,artist:display.artist||track.artist,album:display.album||track.album};const tagged=await embedTags(temp,{...tagMeta,format:ext.slice(1)}).catch(error=>{throw Error('标签写入失败：'+error.message);});job.phase='tagging';job.audioDuration=tagged.duration||job.audioDuration;job.tagsWritten=tagged.tags;job.savedBytes=(await stat(temp)).size;hash=createHash('sha256');for await(const chunk of (await import('node:fs')).createReadStream(temp,{signal:controller.signal}))hash.update(chunk);}
const digest=hash.digest('hex');
if(job.checkLocal===false&&!job.allowDuplicate){
 const match=this.db.prepare('SELECT id,ext,hash,local_path FROM tracks WHERE user_id=? AND hash=?').get(job.uid,digest);
 const original=match&&(match.local_path||path.join(this.dataRoot,'music',match.hash+match.ext));
 if(match&&match.ext===ext&&(await stat(original).catch(()=>null))?.isFile()){
  this.db.prepare('UPDATE online_tracks SET downloaded_id=? WHERE user_id=? AND id=?').run(match.id,job.uid,track.id);
  await this.refreshDownloadedArtwork(job.uid,match.id).catch(()=>{});
  Object.assign(job,{state:'done',trackId:match.id,reused:true});
  return;
 }
}
final=await placeDownload(temp,folder,base,ext);this.activeTemps.delete(temp);this.db.prepare('DELETE FROM download_temps WHERE path=?').run(temp);temp=null;const old=this.db.prepare('SELECT id FROM tracks WHERE user_id=? AND hash=?').get(job.uid,digest);const localId=old?.id||randomUUID();if(!old)this.db.prepare('INSERT INTO tracks(id,user_id,hash,ext,title,artist,album,original,bytes,created,local_path,artist_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(localId,job.uid,digest,ext,meta.title,meta.artist,meta.album,path.basename(final),job.savedBytes||job.bytes,Date.now(),final,meta.artist.toLowerCase());job.files=[final];job.ownedFiles=[{path:final,hash:digest}];job.localIds=old?[]:[localId];this.history?.save(job);job.warnings=[];
if(resolved.lyricsSource&&resolved.lyricsSource!=='qishui')job.warnings.push('汽水匿名接口未提供歌词，已用'+resolved.lyricsSource+'补齐同曲歌词');
this.db.prepare('UPDATE online_tracks SET downloaded_id=? WHERE user_id=? AND id=?').run(localId,job.uid,track.id);
const saveSidecar=async(file,bytes)=>{try{await writeFile(file,bytes,{flag:'wx'});const hash=createHash('sha256').update(bytes).digest('hex');this.db.prepare('INSERT OR REPLACE INTO download_sidecars VALUES(?,?,?,?)').run(job.uid,localId,file,hash);job.files.push(file);job.ownedFiles.push({path:file,hash});this.history?.save(job);}catch(error){if(error.code==='EEXIST')job.warnings.push('同名附属文件已存在，已保留：'+path.basename(file));else throw error;}};
const artwork=await this.refreshDownloadedArtwork(job.uid,localId).catch(()=>null);
const coverBytes=resolved.coverBytes||((isDownloadEngine(actualEngine)||track.source==='wydl'||track.source==='kgdl')&&resolved.coverUrl?await this.fetchCover(resolved.coverUrl).catch(()=>null):null);
if(options.saveCoverFile){
 try{
  if(coverBytes){await saveSidecar(path.join(folder,path.basename(final,ext)+'.jpg'),coverBytes);}
  else if(this.resolveArtwork){
   if(!artwork?.track.cover)throw Error('没有可保存的歌曲封面');
   if(artwork.track.cover_origin!=='manual')await saveSidecar(path.join(folder,path.basename(final,ext)+'.jpg'),await readFile(path.join(this.dataRoot,'covers',artwork.track.cover+'.jpg')));
  }else{
   const image=await this.image(job.uid,track.id);
   const suffix=/png/i.test(image.type||'')?'.png':/webp/i.test(image.type||'')?'.webp':'.jpg';
   await saveSidecar(path.join(folder,path.basename(final,ext)+suffix),image.bytes);
  }
 }catch{job.warnings.push('未导出歌曲封面，可在歌曲菜单重新读取');}
}
try{const lyrics=resolved.lyrics||await this.lyrics(job.uid,track.id,{full:true});if(lyrics){this.db.prepare('UPDATE tracks SET lyrics=? WHERE id=? AND user_id=?').run(lyrics,localId,job.uid);if(options.saveLyrics){await mkdir(options.lyricsFolder,{recursive:true});await saveSidecar(path.join(options.lyricsFolder,path.basename(final,ext)+'.lrc'),Buffer.from(lyrics));}}else if(options.saveLyrics)job.warnings.push(['running','queued'].includes(this.recognition?.status(job.uid,track.id).state)?'文字正在本机识别，完成后自动补齐歌词':'音源未提供可保存的歌词');}catch{if(options.saveLyrics)job.warnings.push('歌词保存失败，请检查歌词目录');}
Object.assign(job,{state:'done',trackId:localId,path:final});}catch(error){Object.assign(job,{state:'error',error:onlineNetworkError(error,'下载音频').message});}finally{clearTimeout(timer);this.controllers.delete(controller);this.jobControllers.delete(job.id);for(const file of [temp,extracted].filter(Boolean)){await unlink(file).catch(()=>{});this.activeTemps.delete(file);if(this.db.isOpen)this.db.prepare('DELETE FROM download_temps WHERE path=?').run(file);}}}
 close(){for(const c of this.controllers)c.abort();this.controllers.clear();}
}
