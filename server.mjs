import {desktopLibrary} from './lib/desktop-library.mjs';
import {CustomSources,isCustomEngine} from './lib/custom-sources.mjs';
import {LyricRecognition} from './lib/lyric-recognition.mjs';
import {LibraryOrder} from './lib/library-order.mjs';
import {localThemeModels,generateFocusTheme} from './lib/focus-theme-ai.mjs';
import {playlistActions} from './lib/playlist-actions.mjs';
import {batchDownloads} from './lib/batch-downloads.mjs';
import {DownloadHistory} from './lib/download-history.mjs';
import {MusicdlDownloads,clearMusicdlSearchCache} from './lib/musicdl-downloads.mjs';
import {OnlineAlbums} from './lib/online-albums.mjs';
import {AppleCatalog} from './lib/apple-catalog.mjs';
import {PublicMusicCatalogs} from './lib/public-music-catalogs.mjs';
import {AppleDownloads} from './lib/apple-downloads.mjs';
import {writeFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {parseLyrics,playbackLyricTimeline} from './lib/lyrics.mjs';
import {PreferenceStore} from './lib/preferences.mjs';
import {focusAsset,embeddedFocusUrl} from './lib/focus-assets.mjs';
import {FocusImages} from './lib/focus-images.mjs';
import {ThemeBackground} from './lib/theme-background.mjs';
import {DOWNLOAD_ENGINES, engineFor} from './lib/engines/index.mjs';
import {OnlinePlaylists,featuredPage,catalogTrack,coverUrl,playlistUpdated} from './lib/online-playlists.mjs';
import roamingManifest from './public/liziair-stages/manifest.json' with {type:'json'};
const roamingFiles=new Set(roamingManifest.files);
import {OnlineCharts} from './lib/online-charts.mjs';
import {deletionFiles,removeFiles} from './lib/song-deletion.mjs';
import {OnlineMusic} from './lib/online-music.mjs';
import {readInterfaceAuth,writeInterfaceAuth} from './lib/download-interface-auth.mjs';
import {onlineNetworkError} from './lib/online-network-error.mjs';
import {coverCache} from './lib/cover-cache.mjs';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, rename, unlink, stat, readFile,writeFile } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { readTags,stopTagWorkers } from './lib/tags.mjs';
import {TrackAnalysis} from './lib/track-analysis.mjs';
import {matchCatalogLyrics} from './lib/online-lyrics.mjs';
import { NativePlayer } from './lib/native-player.mjs';
import {LocalAudio,audioTypes} from './lib/local-audio.mjs';
import {localLibrary} from './lib/local-library.mjs';
import {localArtwork} from './lib/local-artwork.mjs';
import {findSidecar, keepsTimedLines, localLyricResolver, lyricPrecision, sameAudio} from './lib/local-lyrics.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const dataRoot = process.env.MINELINK_DATA || path.join(root, 'data');
const localAudio=new LocalAudio({root,dataRoot,downloadFolder:uid=>online.folder(uid)});
const trackAnalysis=new TrackAnalysis({root,dataRoot,prepareLocal:(track,file,signal)=>localAudio.prepare(track,file,{signal}),run:globalThis.minelinkAnalyseTrack,matchCatalog:globalThis.minelinkAnalyseTrack?(track,duration,signal)=>matchCatalogLyrics(track,duration,online.json.bind(online),signal):undefined});
globalThis.minelinkSetAnalysisMode=value=>trackAnalysis.setEnabled(value);
const port = Number(process.env.PORT || 4318);
const preferenceDefaults=JSON.parse(await readFile(path.join(root,'lib','player-defaults.json'),'utf8'));
const preferences=new PreferenceStore(dataRoot,preferenceDefaults);await preferences.load();
await globalThis.minelinkApplySettings?.(preferences.value);
const scrypt = promisify(scryptCallback);
const day = 86400000;
await mkdir(path.join(dataRoot, 'music'), { recursive: true });
await mkdir(path.join(dataRoot, 'temp'), { recursive: true });
await mkdir(path.join(dataRoot,'covers'),{recursive:true});
const db = new DatabaseSync(path.join(dataRoot, 'library.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,name TEXT NOT NULL,guest INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),label TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tracks(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),hash TEXT NOT NULL,ext TEXT NOT NULL,title TEXT NOT NULL,artist TEXT NOT NULL DEFAULT '',album TEXT NOT NULL DEFAULT '',original TEXT NOT NULL,bytes INTEGER NOT NULL,lyrics TEXT NOT NULL DEFAULT '',favorite INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,UNIQUE(user_id,hash));
CREATE TABLE IF NOT EXISTS playlists(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS playlist_track_order(playlist_id TEXT PRIMARY KEY REFERENCES playlists(id) ON DELETE CASCADE,ids TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS playlist_tracks(playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,PRIMARY KEY(playlist_id,track_id));
CREATE INDEX IF NOT EXISTS tracks_user ON tracks(user_id);
CREATE TABLE IF NOT EXISTS playback_state(user_id TEXT PRIMARY KEY REFERENCES users(id),payload TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);`);
export const localDesktopLibrary=desktopLibrary(db);
db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now()-30*day);
const columns=new Set(db.prepare('PRAGMA table_info(tracks)').all().map(c=>c.name));
db.exec('BEGIN');
try{
  for(const [name,type] of [['cue_start','REAL'],['cue_end','REAL'],['cue_path',"TEXT NOT NULL DEFAULT ''"],...['import_path','lyric_source','lyric_path'].map(name=>[name,"TEXT NOT NULL DEFAULT ''"])])if(!columns.has(name))db.exec(`ALTER TABLE tracks ADD COLUMN ${name} ${type}`);
  if(!columns.has('local_path'))db.exec("ALTER TABLE tracks ADD COLUMN local_path TEXT NOT NULL DEFAULT ''");
  if(!columns.has('cover'))db.exec("ALTER TABLE tracks ADD COLUMN cover TEXT NOT NULL DEFAULT ''");
  if(!columns.has('cover_origin'))db.exec("ALTER TABLE tracks ADD COLUMN cover_origin TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE TABLE IF NOT EXISTS local_artwork(track_id TEXT PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,fingerprint TEXT NOT NULL,source TEXT NOT NULL,detail TEXT NOT NULL)');
  if(!columns.has('artist_key')){db.exec("ALTER TABLE tracks ADD COLUMN artist_key TEXT NOT NULL DEFAULT ''");for(const t of db.prepare('SELECT id,artist FROM tracks').all())db.prepare('UPDATE tracks SET artist_key=? WHERE id=?').run(artistKey(t.artist),t.id);}
  db.exec('CREATE TABLE IF NOT EXISTS artist_pictures(user_id TEXT NOT NULL REFERENCES users(id),artist_key TEXT NOT NULL,cover TEXT NOT NULL,PRIMARY KEY(user_id,artist_key));CREATE TABLE IF NOT EXISTS local_lyric_matches(track_id TEXT PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,lyric_digest TEXT NOT NULL,payload TEXT NOT NULL);COMMIT');
}catch(e){db.exec('ROLLBACK');throw e;}
function artistKey(name){return String(name||'').normalize('NFKC').trim().toLowerCase();}
const covers=coverCache(path.join(dataRoot,'covers'));
const saveCover=covers.save;
function setCover(uid,track,cover,scope){if(scope==='artist'){if(!track.artist_key)throw fail(400,'歌曲没有歌手信息，暂时不能设置歌手照片');db.prepare('INSERT INTO artist_pictures VALUES(?,?,?) ON CONFLICT(user_id,artist_key) DO UPDATE SET cover=excluded.cover').run(uid,track.artist_key,cover);}else db.prepare("UPDATE tracks SET cover=?,cover_origin='manual' WHERE id=?").run(cover,track.id);}

async function trackCover(uid,track,{album=false,small=false}={}){
  const artist=album?null:db.prepare('SELECT cover FROM artist_pictures WHERE user_id=? AND artist_key=?').get(uid,track.artist_key)?.cover;
  const portrait=artist&&await covers.find(artist,{small});
  if(portrait)return {...portrait,hash:artist,source:'artist'};
  const song=track.cover&&await covers.find(track.cover,{small});
  return song?{...song,hash:track.cover,source:'song'}:null;
}
async function saveImportedLyrics(id,embedded,file){
  const current=db.prepare('SELECT * FROM tracks WHERE id=?').get(id);
  if(!current||current.lyrics||current.lyric_source)return;
  const sidecar=await findSidecar(file,current);
  const keepEmbedded=sidecar.text&&!sidecar.wordCount&&parseLyrics(embedded).some(row=>row.words?.length);
  const paired=sidecar.text&&!keepEmbedded;
  const text=paired?sidecar.text:embedded;
  if(text)db.prepare("UPDATE tracks SET lyrics=?,lyric_source=?,lyric_path=? WHERE id=? AND lyrics='' AND lyric_source=''").run(text,paired?'sidecar':'embedded',paired?sidecar.path:'',id);
}
const artwork=localArtwork({db,cache:covers,source:track=>localAudio.source(track),downloadFolder:uid=>online.folder(uid),onlineCover:track=>online.downloadedArtwork(track)});
const localMusic=localLibrary({db,artistKey,saveLyrics:saveImportedLyrics,probe:file=>localAudio.probe(file),resolveArtwork:artwork.resolve});
const focusImages=new FocusImages(db,dataRoot);
const themeBackground=new ThemeBackground(db,root,dataRoot);
const json = (res, status, value) => {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(body);
};
const fail = (status, message) => Object.assign(new Error(message), { status });
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
function userView(row) { return row ? { id: row.id, name: row.name, email: row.email, guest: Boolean(row.guest) } : null; }
function addresses() { return Object.values(os.networkInterfaces()).flat().filter(x => x && x.family === 'IPv4' && !x.internal).map(x => x.address); }
function session(req) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)minelink_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token) return null;
  const record = db.prepare('SELECT s.*,u.email,u.name,u.guest,u.id AS uid FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires>?').get(hashToken(token), Date.now());
  if (!record || !isLocal(req) && localDesktopLibrary.owns(record.id)) return null;
  if (record.seen < Date.now() - 60000) db.prepare('UPDATE sessions SET seen=? WHERE id=?').run(Date.now(), record.id);
  return { user: { id: record.uid, name: record.name, email: record.email, guest: Boolean(record.guest) }, id: record.id };
}
function newSession(req, res, userId) {
  const token = randomBytes(32).toString('hex');
  const ua = req.headers['user-agent'] || '';
  const label = /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Android/.test(ua) ? 'Android 手机' : /Windows/.test(ua) ? 'Windows 电脑' : '其他设备';
  const now = Date.now();
  db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(hashToken(token), userId, label, now, now, now + 7 * day);
  res.appendHeader('Set-Cookie', `minelink_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800`);
  if (db.prepare('SELECT guest FROM users WHERE id=?').get(userId)?.guest) res.appendHeader('Set-Cookie', `minelink_guest=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800`);
}
async function body(req, max = 1024 * 1024) {
  const chunks = []; let count = 0;
  for await (const chunk of req) { count += chunk.length; if (count > max) throw fail(413, '内容太大'); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw fail(400, '请求内容不是有效 JSON'); }
}
const attempts = new Map();
function limit(req, action, maximum) {
  const key = action + req.socket.remoteAddress;
  const now = Date.now();
  if (attempts.size > 1000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  let entry = attempts.get(key);
  if (!entry || entry.until < now) { entry = { count: 0, until: now + 10 * 60000 }; attempts.set(key, entry); }
  if (++entry.count > maximum) throw fail(429, '尝试过于频繁，请十分钟后重试');
}
function ownedTrack(uid, id) {
  const track = db.prepare('SELECT * FROM tracks WHERE user_id=? AND id=?').get(uid, id);
  if (!track) throw fail(404, '找不到这首歌曲');
  return track;
}
function ownedPlaylist(uid, id) {
  if (!db.prepare('SELECT id FROM playlists WHERE user_id=? AND id=?').get(uid, id)) throw fail(404, '找不到这个歌单');
}
function isLocal(req) { return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress); }
function networkView() { return { enabled: Boolean(lanServer), port: port + 1, urls: lanServer ? addresses().map(ip => `http://${ip}:${port + 1}`) : [] }; }
let lanServer;
let uploads = 0;
const uploadOwners = new Set();
const online=new OnlineMusic({db,root,dataRoot,resolveArtwork:artwork.resolve,origin:'http://127.0.0.1:'+port,chooseFolder:()=>{if(!globalThis.minelinkChooseDownloadFolder)throw Error('请在桌面程序中选择下载文件夹');return globalThis.minelinkChooseDownloadFolder();}});
const resolveLocalLyrics=localLyricResolver({db,dataRoot,downloadFolder:uid=>online.folder(uid),json:online.json.bind(online)});
online.requestTimeout=preferences.value.network.timeout*1000;online.retries=preferences.value.network.retries;
globalThis.minelinkChangeSettings=async patch=>{const value=await preferences.update(patch);player.setNoRepeat(value.general.noRepeat);await globalThis.minelinkApplySettings?.(value);};
const onlinePlaylists=new OnlinePlaylists(online);
const onlineCharts=new OnlineCharts(online,onlinePlaylists);
const albums=new OnlineAlbums(online,onlinePlaylists);
online.musicdl=new MusicdlDownloads({root,dataRoot});
online.custom=new CustomSources({db,root,dataRoot});
const appleCatalog=new AppleCatalog();online.apple=appleCatalog;online.publicCatalogs=new PublicMusicCatalogs();
const appleDownloads=new AppleDownloads({root,dataRoot,online,catalog:appleCatalog,localMusic});
await appleDownloads.ready;
const libraryOrder=new LibraryOrder(db);
const downloadHistory=new DownloadHistory({db,online,dataRoot,importExisting:true});
async function appleDownloadRequest(uid,input){try{return await appleDownloads.submit(uid,input);}catch(error){throw fail(400,error.message);}}
db.exec('CREATE TABLE IF NOT EXISTS saved_online_playlists(user_id TEXT NOT NULL,source TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(user_id,source,id))');
const lyricRecognition=new LyricRecognition({root,dataRoot,online,run:globalThis.minelinkAnalyseTrack,onReady:async(uid,track,text)=>{await online.saveRecognisedLyrics(uid,track,text);if(player.ownerId===uid&&(player.state.trackId===track.id||online.db.prepare('SELECT downloaded_id FROM online_tracks WHERE user_id=? AND id=?').get(uid,track.id)?.downloaded_id===player.state.trackId))player.send({type:'lyrics',lyrics:playbackLyricTimeline(parseLyrics(text),{lineOnly:player.state.trackId!==track.id,track})});}});online.recognition=lyricRecognition;
const player = new NativePlayer({root,dataRoot,port,probeLocal:true,readLyrics:async track=>{
  if(track.lyric_source==='manual')return null;
  const result=await trackAnalysis.result(track);
  const base=result?.alignedLines>0?result.lines:parseLyrics(track.lyrics);
  const cached=resolveLocalLyrics.savedMatch(track,base);
  const lines=cached?.match.lines||(result?.alignedLines>0?base:null);
  return lines?playbackLyricTimeline(lines,{lineOnly:true,track}):null;
},prepareLocal:(track,file,signal)=>localAudio.prepare(track,file,{signal}),noRepeat:preferences.value.general.noRepeat,lookupTrack:(uid,id)=>db.prepare('SELECT * FROM tracks WHERE user_id=? AND id=?').get(uid,id)||online.virtual(uid,id,preferences.value.audio.neteaseQuality),onQuit:()=>shutdown(),
  readPlayback:uid=>{try{return JSON.parse(db.prepare('SELECT payload FROM playback_state WHERE user_id=?').get(uid)?.payload||'null');}catch{return null;}},
  writePlayback:(uid,saved)=>db.prepare('INSERT INTO playback_state VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload').run(uid,JSON.stringify(saved))});
const historyDeletionOptions={cancelApple:(u,id)=>appleDownloads.cancel(u,id),beforeDelete:async job=>{for(const id of job.localIds||[])await lyricRecognition.cancelLocal(job.uid,id);if(job.onlineId)await lyricRecognition.cancel(job.uid,job.onlineId);},stopTrack:(u,id)=>{if(player.ownerId===u&&player.state.trackId===id)player.stop();}};
function createPlaylist(uid,name){
  const id=randomUUID();
  db.prepare('INSERT INTO playlists VALUES(?,?,?,?)').run(id,uid,name,Date.now());
  return id;
}
const memberships=playlistActions(db,online,dataRoot);
const batches=batchDownloads({online,apple:appleDownloads,playlists:memberships,ownPlaylist:ownedPlaylist,createPlaylist,
  async loadPage(uid,{kind,source,id,query},page){
    if(kind==='search')return online.search(uid,source,query,page);
    const result=kind==='chart'?await onlineCharts.detail(source,id,page)
      :kind==='album'?await albums.detail(source,id)
      :await onlinePlaylists.detail(source,id,page);
    return {tracks:online.remember(uid,result.tracks),more:kind!=='album'&&result.more,count:(result.chart||result.album||result.playlist).count};
  }
});
const idList=value=>Array.isArray(value)&&value.length>0&&value.length<=30000&&value.every(id=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id));
const validCollection=value=>{
  if(!value||typeof value!=='object')return false;
  const {kind,source,id,query}=value;
  if(typeof source!=='string')return false;
  if(kind==='search')return ['kg','wy','tx','mg','qishui','apple','spotify','ytmusic','kw','fivesing','audius','jiosaavn','jamendo','musicdl','wydl','kgdl'].includes(source)||/^custom-[a-f0-9-]{36}$/.test(source)
    ?typeof query==='string'&&query.trim().length>0&&query.length<=100:false;
  if(kind==='chart'||kind==='album')return (kind==='chart'?['kg','wy','tx']:['kg','wy','tx','qishui','apple']).includes(source)&&/^\d{1,20}$/.test(id);
  return kind==='playlist'&&['kg','wy','tx','apple','spotify','qishui'].includes(source)&&/^(?:\d{1,20}|pl\.[A-Za-z0-9-]{1,100}|[A-Za-z0-9]{22})$/.test(id);
};
// 账号歌单聚合：登录平台账号后，把该平台的歌单同步到侧边栏「我的歌单」（跟随账号，退出即消失）。
// 缓存 30 秒，避免每次刷新都触发平台 API（QQ/酷狗的 read 较慢）。
const accountPlaylistCache=new Map();
async function collectAccountPlaylists(uid){
  const hit=accountPlaylistCache.get(uid);
  if(hit&&Date.now()-hit.time<30000)return hit;
  const playlists=[],likes=[];
  const push=(source,rows)=>{for(const p of (Array.isArray(rows)?rows:[])){if(!p||!p.id)continue;playlists.push({id:'account:'+source+':'+p.id,name:p.title||p.name||'歌单',count:Number(p.count||p.trackCount||0)||0,online:true,account:true,source,onlineId:String(p.id),image:p.image||p.picUrl||p.cover||''});}};
  try{
    if(globalThis.minelinkQishuiAccount){
      const r=await globalThis.minelinkQishuiAccount.read(null);
      if(r?.signedIn){push('qishui',r.playlists);if(Array.isArray(r.tracksPreview))likes.push(...r.tracksPreview.map(t=>({...t,liked:true})));}
    }
  }catch{}
  if(globalThis.minelinkMusicAccountDiscovery){
    for(const source of ['wy','tx','kg']){
      try{
        const d=await globalThis.minelinkMusicAccountDiscovery(uid,source,'read');
        if(d?.signedIn){
          push(source,d.playlists);push(source,d.library);
          if(source==='tx')playlists.push({id:'account:tx:qq-liked',name:'我喜欢的歌曲',count:0,online:true,account:true,source:'tx',onlineId:'qq-liked',image:''});
        }
      }catch{}
    }
  }
  const result={playlists,likes,time:Date.now()};
  accountPlaylistCache.set(uid,result);
  return result;
}
// 账号「喜欢/收藏」歌曲聚合：登录后把平台红心歌曲同步到 Earloom 的收藏视图（跟随账号）。
const accountLikesCache=new Map();
async function collectAccountLikes(uid){
  const hit=accountLikesCache.get(uid);
  if(hit&&Date.now()-hit.time<30000)return hit;
  const likes=[];
  try{
    if(globalThis.minelinkQishuiAccount){
      const liked=await globalThis.minelinkQishuiAccount.listSongs(null,'qishui-liked',1);
      if(Array.isArray(liked?.tracks))likes.push(...liked.tracks);
    }
  }catch{}
  if(globalThis.minelinkMusicAccountDiscovery){
    try{
      const liked=await globalThis.minelinkMusicAccountDiscovery(uid,'wy','playlist',{id:'likes',page:1});
      if(Array.isArray(liked?.tracks))likes.push(...liked.tracks.map(row=>catalogTrack('wy',row)).filter(track=>track.rid));
    }catch{}
  }
  const tracks=online.remember(uid,likes.filter(Boolean));
  const result={tracks,time:Date.now()};
  accountLikesCache.set(uid,result);
  return result;
}
async function handler(req, res) {
  let pathname='';
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const host = req.headers.host;
    const allowed = new Set(['localhost', '127.0.0.1', '[::1]', ...addresses()]);
    if (!host || !allowed.has(host.replace(/:\d+$/, ''))) throw fail(403, '不允许的访问地址');
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin && req.headers.origin !== `http://${host}`) throw fail(403, '不允许的跨站请求');
    const url = new URL(req.url, `http://${host}`);
    pathname = url.pathname;
    if(pathname==='/focus-external-frame'&&req.method==='GET'){
      const embedded=embeddedFocusUrl(url.searchParams.get('url'));
      res.setHeader('X-Frame-Options','SAMEORIGIN');
      res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'; frame-src "+embedded.origin+"; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(embedded.html);
    }
    const roamingFile=pathname.startsWith('/liziair-stages/')?pathname.slice('/liziair-stages/'.length):'';
    if(req.method==='GET'&&(roamingFiles.has(roamingFile)||roamingFile==='manifest.json')){
      const suffix=path.extname(roamingFile);
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
      if(suffix==='.html'){
        res.setHeader('X-Frame-Options','SAMEORIGIN');
        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
      }else if(suffix==='.woff2')res.setHeader('Access-Control-Allow-Origin','*');
      const content=await readFile(path.join(root,'public','liziair-stages',roamingFile));
      res.writeHead(200,{'Content-Type':types[suffix],'Cache-Control':'no-cache'});
      return res.end(content);
    }
    if(pathname==='/focus-renderer.html'){
      res.setHeader('X-Frame-Options','SAMEORIGIN');
      res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'none'; connect-src 'self'; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
    }
    if (pathname === '/api/health') return json(res, 200, { ok: true, version: '1.0.0', native:player.enabled, nativeReady:player.ready });
    const onlineStream=pathname.match(/^\/api\/online-stream\/([\w-]+)\/([\w-]+)$/);
    if(onlineStream){const level=url.searchParams.get('quality')||'standard';if(!isLocal(req)||url.searchParams.get('access')!==online.signature(onlineStream[1],onlineStream[2],level))throw fail(403,'不能访问这首在线歌曲');return await online.stream(req,res,onlineStream[1],onlineStream[2],{neteaseQuality:level});}
    const auth = session(req);
    if (pathname === '/api/session' && req.method === 'GET') return json(res, 200, { user: auth?.user || null, providers: { qq: false, emailVerification: false } });
    if (pathname === '/api/auth/guest' && req.method === 'POST') {
      if (auth) return json(res, 200, { user: auth.user });
      limit(req, 'guest', 30);
      const previous = req.headers.cookie?.match(/(?:^|;\s*)minelink_guest=([a-f0-9]{64})(?:;|$)/)?.[1];
      const guest = previous && db.prepare('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.id=? AND s.expires>? AND u.guest=1').get(hashToken(previous),Date.now());
      if (guest) { newSession(req,res,guest.id); db.prepare('DELETE FROM sessions WHERE id=?').run(hashToken(previous)); return json(res,200,{user:userView(guest)}); }
      const uid = randomUUID();
      db.prepare('INSERT INTO users VALUES(?,NULL,NULL,?,1,?)').run(uid, '本机听众', Date.now());
      newSession(req, res, uid); return json(res, 201, { user: userView(db.prepare('SELECT * FROM users WHERE id=?').get(uid)) });
    }
    if (['/api/auth/register', '/api/auth/login'].includes(pathname) && req.method === 'POST') {
      limit(req, 'auth', 30);
      const input = await body(req, 4096);
      const email = String(input.email || '').trim().toLowerCase();
      const password = String(input.password || '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw fail(400, '请输入有效邮箱');
      if (password.length < 10 || password.length > 128) throw fail(400, '密码需要 10–128 个字符');
      if (pathname.endsWith('register')) {
        if (auth && !auth.user.guest) throw fail(409, '请先退出当前账号再注册');
        if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) throw fail(409, '这个邮箱已经注册，请直接登录');
        const salt = randomBytes(16).toString('hex');
        const derived = await scrypt(password, salt, 64);
        const uid = auth?.user.id || randomUUID();
        const name = String(input.name || email.split('@')[0]).trim().slice(0, 32) || '音乐听众';
        try {
          if (auth?.user.guest) db.prepare('UPDATE users SET email=?,password=?,name=?,guest=0 WHERE id=?').run(email, salt + ':' + derived.toString('hex'), name, uid);
          else db.prepare('INSERT INTO users VALUES(?,?,?,?,0,?)').run(uid, email, salt + ':' + derived.toString('hex'), name, Date.now());
        } catch (e) { if (/UNIQUE/.test(e.message)) throw fail(409, '这个邮箱已经注册，请直接登录'); throw e; }
        newSession(req, res, uid);
        if (auth) db.prepare('DELETE FROM sessions WHERE id=?').run(auth.id);
        return json(res, 201, { user: userView(db.prepare('SELECT * FROM users WHERE id=?').get(uid)) });
      }
      const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
      const [salt, expected] = (user?.password || '00000000000000000000000000000000:' + '00'.repeat(64)).split(':');
      const actual = await scrypt(password, salt, 64);
      if (!user || !timingSafeEqual(actual, Buffer.from(expected, 'hex'))) throw fail(401, '邮箱或密码不正确');
      if (isLocal(req) && auth && player.ownerId === auth.user.id && auth.user.id !== user.id) player.stop();
      newSession(req, res, user.id); return json(res, 200, { user: userView(user) });
    }
    if (pathname.startsWith('/api/')) {
      if (!auth) throw fail(401, '请先选择游客使用或登录账号');
      const uid = auth.user.id;
      if(pathname.startsWith('/api/apple/')){
        if(!isLocal(req))throw fail(403,'Apple Music 授权与下载只允许在本机操作');
        try{
        if(pathname==='/api/apple/status'&&req.method==='GET')return json(res,200,await appleDownloads.status(uid));
        if(pathname==='/api/apple/settings'&&req.method==='POST'){const input=await body(req,1024);return json(res,200,await appleDownloads.configure(input.region));}
        if(pathname==='/api/apple/authorization'&&req.method==='POST'){const input=await body(req,1024);if(!globalThis.minelinkAppleAuthorization)throw fail(400,'请在桌面播放器中授权');return json(res,200,await globalThis.minelinkAppleAuthorization(uid,input.action,appleCatalog.region));}
        if(pathname==='/api/apple/jobs'&&req.method==='GET')return json(res,200,{jobs:appleDownloads.list(uid)});
        if(pathname==='/api/apple/download'&&req.method==='POST'){const input=await body(req,32000);let urls,title;
          if(input.kind==='playlist'||input.kind==='album'){const result=await appleCatalog.detail(input.kind,String(input.id));const collection=result[input.kind];urls=[collection.externalUrl];title=collection.title;}
          else if(Array.isArray(input.ids)&&input.ids.length>0&&input.ids.length<=100){const tracks=input.ids.map(id=>online.get(uid,String(id)));if(tracks.some(t=>!t||t.source!=='apple'))throw fail(400,'请重新加载并选择 Apple Music 歌曲');urls=tracks.map(t=>t.externalUrl);title=tracks.length+' 首 Apple Music 歌曲';}
          else throw fail(400,'请选择歌曲、歌单或专辑');
          return json(res,202,await appleDownloads.submit(uid,{urls,title,format:input.format,level:input.level}));
        }
        const cancelApple=pathname.match(/^\/api\/apple\/jobs\/([a-f0-9-]{36})$/);if(cancelApple&&req.method==='DELETE')return json(res,200,appleDownloads.cancel(uid,cancelApple[1]));
        throw fail(404,'Apple Music 接口不存在');
        }catch(error){if(error.status)throw error;throw fail(400,/授权|订阅|Apple Music|请选择|下载|播放器/.test(error.message)?error.message:'Apple Music 操作失败，请稍后重试');}
      }
      if(pathname==='/api/theme-background'){
        if(!isLocal(req))throw fail(403,'自定义主题仅在本机可用');
        if(req.method==='GET')return json(res,200,{background:themeBackground.view(themeBackground.selected(uid))});
        if(req.method==='DELETE'){await themeBackground.remove(uid);return json(res,200,{background:null});}
        if(req.method==='POST'){
          let name;try{name=decodeURIComponent(req.headers['x-file-name']||'');}catch{throw fail(400,'背景文件名无效');}
          return json(res,201,{background:await themeBackground.save(uid,req,name)});
        }
      }
      const themeAsset=pathname.match(/^\/api\/theme-background\/([a-f0-9-]{36})$/);
      if(themeAsset&&['GET','HEAD'].includes(req.method)){
        if(!isLocal(req))throw fail(403,'自定义主题仅在本机可用');
        return await themeBackground.send(uid,themeAsset[1],req,res);
      }
      if(pathname==='/api/focus/theme-ai'){
        if(!isLocal(req))throw fail(403,'AI 主题仅限本机');
        try{
          if(req.method==='GET')return json(res,200,{models:await localThemeModels()});
          if(req.method==='POST'){
            const input=await body(req,4096);
            const controller=new AbortController();
            const close=()=>controller.abort();
            res.once('close',close);
            try{return json(res,200,await generateFocusTheme(input,controller.signal));}
            finally{res.off('close',close);}
          }
        }catch(error){throw fail(400,error.message);}
      }
      if(pathname==='/api/focus/assets'&&req.method==='GET')return json(res,200,{assets:focusImages.list(uid)});
      if(pathname==='/api/focus/assets'&&req.method==='POST'){
        if(!isLocal(req))throw fail(403,'请在本机选择专注图片');let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>12*1024*1024)throw fail(413,'图片请小于 12 MB');chunks.push(chunk);}
        let name=req.headers['x-file-name']||'自定义图片';try{name=decodeURIComponent(name);}catch{}
        return json(res,201,await focusImages.add(uid,Buffer.concat(chunks),name));
      }
      const focusImageRoute=pathname.match(/^\/api\/focus\/assets\/([a-f0-9-]{36})$/);
      if(focusImageRoute){
        if(req.method==='GET'){const bytes=await focusImages.bytes(uid,focusImageRoute[1],url.searchParams.get('size')==='small');res.writeHead(200,{'Content-Type':'image/webp','Content-Length':bytes.length,'Cache-Control':'private,no-store'});return res.end(bytes);}
        if(req.method==='DELETE'){if(!isLocal(req))throw fail(403,'请在本机移除专注图片');await focusImages.remove(uid,focusImageRoute[1]);return json(res,200,{ok:true});}
      }
      if(pathname==='/api/taskbar/status'&&req.method==='GET'){if(!isLocal(req))throw fail(403,'只能在本机查询');return json(res,200,globalThis.minelinkTaskbarStatus?.()||{status:'off'});}
      if(pathname==='/api/preferences/fonts'&&req.method==='GET'){if(!isLocal(req))throw fail(403,'只能在本机查询');return json(res,200,{fonts:await globalThis.minelinkFontFamilies?.()||[]});}
      if(pathname==='/api/preferences'&&req.method==='GET'){if(!isLocal(req))throw fail(403,'只能在本机查询');return json(res,200,{settings:preferences.value,devices:await globalThis.minelinkAudioDevices?.()||[{deviceId:'default',label:'系统默认输出'}],shortcuts:globalThis.minelinkShortcuts||[],taskbarStatus:globalThis.minelinkTaskbarStatus?.()||{status:'off'}});}
      if(pathname==='/api/preferences'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能在本机修改');const input=await body(req,16000);const settings=await (input.saveDefaults===true?preferences.saveDefaults():input.resetSection?preferences.reset(input.resetSection,{factory:input.factory===true}):preferences.update(input));online.requestTimeout=settings.network.timeout*1000;online.retries=settings.network.retries;player.setNoRepeat(settings.general.noRepeat);await globalThis.minelinkApplySettings?.(settings);return json(res,200,{settings,shortcuts:globalThis.minelinkShortcuts||[],taskbarStatus:globalThis.minelinkTaskbarStatus?.()||{status:'off'}});}
      if(pathname==='/api/preferences/shortcut-capture'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能在本机修改');const input=await body(req,1000);globalThis.minelinkShortcutCapture?.(input.active===true);return json(res,200,{ok:true});}
      if(pathname==='/api/preferences/system-sound'&&req.method==='POST'){if(!isLocal(req)||!globalThis.minelinkOpenSound)throw fail(403,'请在桌面程序中打开');await globalThis.minelinkOpenSound();return json(res,200,{ok:true});}
      if(pathname==='/api/local-libraries'&&req.method==='GET'){
        if(!isLocal(req)||!auth.user.guest)throw fail(403,'只有本机游客可切换本地音乐库');
        return json(res,200,{current:uid,libraries:db.prepare('SELECT u.id,count(t.id) AS songs FROM users u LEFT JOIN tracks t ON t.user_id=u.id WHERE u.guest=1 GROUP BY u.id ORDER BY songs DESC').all()});
      }
      if(pathname==='/api/local-libraries'&&req.method==='POST'){
        if(!isLocal(req)||!auth.user.guest)throw fail(403,'只有本机游客可切换本地音乐库');
        const input=await body(req,1024),target=db.prepare('SELECT id FROM users WHERE id=? AND guest=1').get(String(input.id||''));if(!target)throw fail(404,'找不到游客音乐库');
        player.stop();await writeFile(path.join(dataRoot,'preferred-local-library.json'),JSON.stringify({id:target.id}));newSession(req,res,target.id);return json(res,200,{ok:true});
      }

      if(pathname==='/api/online/saved-playlists'&&req.method==='GET'){const playlists=db.prepare('SELECT payload FROM saved_online_playlists WHERE user_id=? ORDER BY rowid DESC LIMIT 100').all(uid).map(r=>JSON.parse(r.payload)).filter(p=>!['kw','bili','spotify','ytmusic'].includes(p.source));for(const p of playlists)if(p.image)onlinePlaylists.art.set(p.source+':'+p.id,p.image);return json(res,200,{playlists});}
      if(pathname==='/api/online/album-search'&&req.method==='GET')return json(res,200,await albums.search(url.searchParams.get('source'),url.searchParams.get('q'),url.searchParams.get('page')));
      const albumDetail=pathname.match(/^\/api\/online\/albums\/(kg|wy|tx|apple|qishui)\/(\d{1,20})$/);
      if(albumDetail&&req.method==='GET'){const result=await albums.detail(albumDetail[1],albumDetail[2]);return json(res,200,{...result,tracks:online.remember(uid,result.tracks)});}
      const albumImage=pathname.match(/^\/api\/online\/album-image\/(kg|wy|tx|apple|qishui)\/(\d{1,20})$/);
      if(albumImage&&req.method==='GET'){let image=onlinePlaylists.art.get('album:'+albumImage[1]+':'+albumImage[2]);if(!image)image=(await albums.detail(albumImage[1],albumImage[2])).album.image;if(!image)throw fail(404,'暂无专辑封面');const result=await online.imageFrom(image);res.setHeader('Content-Type',result.type);res.setHeader('Cache-Control','private, max-age=300');return res.end(result.bytes);}
      const savePlaylist=pathname.match(/^\/api\/online\/playlists\/(kg|wy|tx|apple|spotify|qishui)\/(\d{1,20}|pl\.[A-Za-z0-9-]{1,100}|[A-Za-z0-9]{22})\/favorite$/);
      if(savePlaylist&&req.method==='POST'){const [,source,id]=savePlaylist;const old=db.prepare('SELECT id FROM saved_online_playlists WHERE user_id=? AND source=? AND id=?').get(uid,source,id);if(old)db.prepare('DELETE FROM saved_online_playlists WHERE user_id=? AND source=? AND id=?').run(uid,source,id);else{let playlist;if(source==='qishui'&&globalThis.minelinkQishuiAccount){const read=await globalThis.minelinkQishuiAccount.read(null);playlist=(read.playlists||[]).find(p=>String(p.id)===String(id));if(!playlist){const d=await globalThis.minelinkQishuiAccount.listSongs(null,id,1);playlist=d.playlist;}if(!playlist)throw fail(404,'未找到此汽水歌单');playlist={id:playlist.id,source:'qishui',title:playlist.title,name:playlist.title,creator:playlist.creator,image:playlist.image,count:playlist.count,trackCount:playlist.count};}else{const data=await onlinePlaylists.detail(source,id);playlist=data.playlist;}db.prepare('INSERT INTO saved_online_playlists VALUES(?,?,?,?)').run(uid,source,id,JSON.stringify(playlist));}return json(res,200,{favorite:!old});}
      const playlistImage=pathname.match(/^\/api\/online\/playlist-image\/(kg|wy|tx|apple|spotify|qishui)\/(\d{1,20}|pl\.[A-Za-z0-9-]{1,100}|[A-Za-z0-9]{22})$/);
      if(playlistImage&&req.method==='GET'){const image=onlinePlaylists.art.get(playlistImage[1]+':'+playlistImage[2]);if(!image)throw fail(404,'歌单封面未加载');const result=await online.imageFrom(image);res.setHeader('Content-Type',result.type);res.setHeader('Cache-Control','private, max-age=300');return res.end(result.bytes);}
      if(pathname==='/api/online/playlist-search'&&req.method==='GET')return json(res,200,await onlinePlaylists.search(url.searchParams.get('source')||'kg',url.searchParams.get('q'),url.searchParams.get('page')));
      if(pathname==='/api/online/playlists'&&req.method==='GET'){const source=url.searchParams.get('source')||'kg',daily=url.searchParams.get('daily')==='1';const data=await onlinePlaylists.list(source,featuredPage(source,url.searchParams.get('page'),daily),url.searchParams.get('refresh')==='1');return json(res,200,{...data,recommendations:undefined});}
      if(pathname==='/api/online/recommendations'&&req.method==='GET'){const source=url.searchParams.get('source')||'kg',daily=url.searchParams.get('daily')==='1'&&source!=='wy';const data=await onlinePlaylists.recommendations(source,featuredPage(source,url.searchParams.get('page'),daily),url.searchParams.get('refresh')==='1');return json(res,200,{...data,tracks:online.remember(uid,data.tracks)});}
      if(pathname==='/api/online/qishui/login/qrcode'&&req.method==='POST'){
        if(!isLocal(req)||!globalThis.minelinkQishuiAccount)throw fail(403,'请在本机使用汽水音乐登录');
        try{
          const result=await globalThis.minelinkQishuiAccount.qr.create();
          const data=result&&result.data||{};
          return json(res,200,{provider:'qishui',token:String(data.token||''),qrcode:String(data.qrcode||''),scanUrl:String(data.scan_url||''),qrcodeIndexUrl:String(data.qrcode_index_url||''),message:'请使用抖音 App 扫码并确认登录'});
        }catch(error){throw fail(502,error.message||'汽水音乐二维码生成失败');}
      }
      if(pathname==='/api/online/qishui/login/check'&&req.method==='POST'){
        if(!isLocal(req)||!globalThis.minelinkQishuiAccount)throw fail(403,'请在本机使用汽水音乐登录');
        const input=await body(req,4096);
        const token=String(input.token||'').trim();
        if(!token)throw fail(400,'二维码登录 token 缺失');
        const result=await globalThis.minelinkQishuiAccount.qr.check(token);
        const data=result&&result.data||{};
        const confirmed=data.confirmed===true;
        const status=confirmed?globalThis.minelinkQishuiAccount.qr.status():null;
        return json(res,200,{provider:'qishui',confirmed,loggedIn:Boolean(confirmed&&status&&status.loggedIn),errorCode:Number(data.error_code||0),status:String(data.status||'')});
      }
      if(pathname==='/api/online/qishui/account/read'&&req.method==='GET'){
        if(!isLocal(req)||!globalThis.minelinkQishuiAccount)throw fail(403,'请在本机使用汽水音乐登录');
        return json(res,200,await globalThis.minelinkQishuiAccount.read(null));
      }
      if(pathname==='/api/online/qishui/account/playlist'&&req.method==='GET'){
        if(!isLocal(req)||!globalThis.minelinkQishuiAccount)throw fail(403,'请在本机使用汽水音乐登录');
        const id=url.searchParams.get('id')||'',page=Math.max(1,Number.parseInt(url.searchParams.get('page'),10)||1);
        const data=await globalThis.minelinkQishuiAccount.listSongs(null,id,page);
        if(!data?.playlist)throw fail(403,'请先扫码登录汽水音乐');
        return json(res,200,{playlist:data.playlist,more:data.more,total:data.total,tracks:online.remember(uid,data.tracks)});
      }
      if(pathname==='/api/online/account-playlists'&&req.method==='GET'){
        if(!isLocal(req))return json(res,200,{playlists:[],likes:[],available:false});
        const data=await collectAccountPlaylists(uid);
        return json(res,200,{playlists:data.playlists,likes:data.likes,available:Boolean(globalThis.minelinkQishuiAccount||globalThis.minelinkMusicAccountDiscovery)});
      }
      if(pathname==='/api/online/account-likes'&&req.method==='GET'){
        if(!isLocal(req))return json(res,200,{tracks:[],available:false});
        const data=await collectAccountLikes(uid);
        return json(res,200,{tracks:data.tracks,available:Boolean(globalThis.minelinkQishuiAccount||globalThis.minelinkMusicAccountDiscovery)});
      }
      // 下载接口（网易云下载接口 / 酷狗下载接口）登录态：仅服务这两个独立音源，不影响 kg/wy。
      if(pathname==='/api/online/download-interfaces/account'&&req.method==='GET'){
        const auth=await readInterfaceAuth(dataRoot);
        return json(res,200,{neteasePresent:Boolean(auth.neteaseCookie),kugouPresent:Boolean(auth.kugouCookie),updatedAt:auth.updatedAt});
      }
      if(pathname==='/api/online/download-interfaces/account'&&req.method==='POST'){
        const input=await body(req,16384);
        const patch={};
        if(input.neteaseCookie!==undefined)patch.neteaseCookie=input.neteaseCookie;
        if(input.kugouCookie!==undefined)patch.kugouCookie=input.kugouCookie;
        const saved=await writeInterfaceAuth(dataRoot,patch);
        return json(res,200,{neteasePresent:Boolean(saved.neteaseCookie),kugouPresent:Boolean(saved.kugouCookie),updatedAt:saved.updatedAt});
      }
      const accountPlaylist=pathname.match(/^\/api\/online\/account-playlists\/(wy|kg|tx)\/(likes|\d{1,20}|qq-liked)$/);
      if(accountPlaylist&&req.method==='GET'){
        if(!isLocal(req)||!globalThis.minelinkMusicAccountDiscovery)throw fail(403,'个人歌单仅可在电脑版使用');
        const source=accountPlaylist[1];
        const page=Math.max(1,Math.min(100,Number.parseInt(url.searchParams.get('page'),10)||1));
        const data=await globalThis.minelinkMusicAccountDiscovery(uid,source,'playlist',{id:accountPlaylist[2],page});
        if(!data?.playlist)throw fail(403,'请先在账号中心登录'+({wy:'网易云音乐',kg:'酷狗音乐',tx:'QQ 音乐'}[source]));
        const playlist={...data.playlist,source,image:coverUrl(data.playlist.image||data.playlist.picUrl||data.playlist.cover||'')};
        const tracks=source==='wy'?(data.tracks.map(row=>catalogTrack('wy',row)).filter(track=>track.rid)):(data.tracks||[]);
        return json(res,200,{playlist,more:data.more,tracks:online.remember(uid,tracks)});
      }
      const accountDiscoveryRoute=pathname.match(/^\/api\/online\/account-discovery\/(wy|tx|kg)$/);
      if(accountDiscoveryRoute){
        if(!isLocal(req)){
          if(req.method==='GET')return json(res,200,{available:false,signedIn:false});
          throw fail(403,'平台账号仅可在本机使用');
        }
        const source=accountDiscoveryRoute[1];
        const discover=globalThis.minelinkMusicAccountDiscovery;
        if(req.method==='POST'){
          if(!discover)throw fail(400,'请在电脑版登录平台账号');
          const {action}=await body(req,1024);
          if(!['open','logout'].includes(action))throw fail(400,'无效的登录操作');
          try{return json(res,200,await discover(uid,source,action));}catch(error){throw fail(502,error.message);}
        }
        if(req.method==='GET'){
          if(!discover)return json(res,200,{available:false,signedIn:false});
          let data;
          try{data=await discover(uid,source,url.searchParams.has('summary')?'summary':'read');}catch(error){throw fail(502,error.message);}
          if(!data.signedIn)return json(res,200,{available:true,signedIn:false});
          const projectLists=rows=>Array.isArray(rows)?rows.filter(row=>/^\d{1,20}$/.test(String(row.id))).map(row=>({
            id:String(row.id),source,title:row.name,creator:row.creator?.nickname||'',image:coverUrl(row.picUrl||row.coverImgUrl),
            count:row.trackCount,plays:row.playcount??row.playCount,updated:playlistUpdated(source,row),
          })):null;
          const playlists=projectLists(data.playlists),library=projectLists(data.library);
          if(playlists)onlinePlaylists.rememberArt(playlists);
          const tracks=Array.isArray(data.songs)?online.remember(uid,data.songs.map(row=>catalogTrack(source,row)).filter(track=>track.rid)):null;
          return json(res,200,{available:true,signedIn:true,verified:data.verified!==false,nickname:data.nickname,member:data.member,playlists,library,moreLibrary:data.moreLibrary,likedCount:Array.isArray(data.likes)?data.likes.length:null,tracks,checkedAt:Date.now()});
        }
      }
      if(pathname==='/api/online/charts'&&req.method==='GET'){
        const source=url.searchParams.get('source');
        if(!['kg','wy','tx'].includes(source))throw fail(400,'此平台的榜单尚未接入');
        return json(res,200,await onlineCharts.list(source));
      }
      const chartMatch=pathname.match(/^\/api\/online\/(charts|chart-image)\/(kg|wy|tx)\/(\d{1,20})$/);
      if(chartMatch&&req.method==='GET'){
        const [,kind,source,id]=chartMatch;
        if(kind==='chart-image'){
          const image=onlineCharts.art.get(source+':'+id);
          if(!image)throw fail(404,'榜单封面未加载');
          const result=await online.imageFrom(image);
          res.writeHead(200,{'Content-Type':result.type,'Cache-Control':'private, no-cache'});
          return res.end(result.bytes);
        }
        const data=await onlineCharts.detail(source,id,url.searchParams.get('page'));
        const tracks=online.remember(uid,data.tracks.map(({rank,...track})=>track));
        return json(res,200,{...data,tracks:tracks.map((track,index)=>({...track,rank:data.tracks[index].rank}))});
      }
      const onlinePlaylistRoute=pathname.match(/^\/api\/online\/playlists\/(kg|wy|tx|apple|spotify|qishui)\/(\d{1,20}|pl\.[A-Za-z0-9-]{1,100}|[A-Za-z0-9]{22})$/);
      if(onlinePlaylistRoute&&req.method==='GET'){const source=onlinePlaylistRoute[1],id=onlinePlaylistRoute[2],page=url.searchParams.get('page');let data;if(source==='qishui'&&globalThis.minelinkQishuiAccount){const d=await globalThis.minelinkQishuiAccount.listSongs(null,id,page);data={playlist:{id,source,title:d.playlist?.title||'',creator:d.playlist?.creator||'',image:d.playlist?.image||'',count:d.playlist?.count||0},tracks:d.tracks||[],more:d.more};}else{data=await onlinePlaylists.detail(source,id,page);}data.playlist={...data.playlist,favorite:!!db.prepare('SELECT id FROM saved_online_playlists WHERE user_id=? AND source=? AND id=?').get(uid,source,id)};return json(res,200,{...data,tracks:online.remember(uid,data.tracks)});}
      if(pathname==='/api/custom-sources'&&req.method==='GET'){if(!isLocal(req))throw fail(403,'音源管理仅限本机');return json(res,200,{items:online.custom.list(uid),activity:online.custom.activity()});}
      if(pathname==='/api/custom-sources/import'&&req.method==='POST'){
        if(!isLocal(req))throw fail(403,'音源导入仅限本机');
        const input=await body(req,12*1024*1024);
        if(url.searchParams.get('wait')==='0'){
          const key=createHash('sha256').update(JSON.stringify([input.filename,input.content])).digest('hex');
          return json(res,202,online.custom.startJob(uid,'import:'+key,()=>online.custom.import(uid,input)));
        }
        return json(res,200,await online.custom.import(uid,input));
      }
      const customJob=pathname.match(/^\/api\/custom-sources\/jobs\/([a-f0-9-]{36})$/);
      if(customJob&&req.method==='GET'){
        if(!isLocal(req))throw fail(403,'音源管理仅限本机');
        return json(res,200,online.custom.job(uid,customJob[1]));
      }
      const customSourceRoute=pathname.match(/^\/api\/custom-sources\/(custom-[a-f0-9-]{36})(?:\/(check))?$/);
      if(customSourceRoute){
        if(!isLocal(req))throw fail(403,'音源管理仅限本机');
        const id=customSourceRoute[1];
        if(req.method==='POST'&&customSourceRoute[2]){
          const work=async()=>{const item=await online.custom.check(uid,id);if(item.status==='ready')await online.healthStore().set(id,{status:'ok',reason:'重新检测通过',failures:0});return {item};};
          return url.searchParams.get('wait')==='0'?json(res,202,online.custom.startJob(uid,'check:'+id,work)):json(res,200,await work());
        }
        if(req.method==='DELETE'){
          if([...online.jobs.values()].some(j=>j.uid===uid&&j.engine===id&&j.state==='running'))throw fail(400,'此音源正在下载，请任务结束后移除');
          online.custom.remove(uid,id);
          return json(res,200,{ok:true});
        }
      }
      if(pathname==='/api/online/status'&&req.method==='GET'){await online.probeSources(uid).catch(()=>null);return json(res,200,{sources:await online.sources(uid),customEngines:await online.enginesWithHealth(uid),health:await online.healthSnapshot(),folder:online.folder(uid),musicdlAvailable:online.musicdl.available(),downloadEngines:Object.keys(DOWNLOAD_ENGINES),...online.preferences(uid)});}
      if(pathname==='/api/online/open-official'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能在本机打开');const input=await body(req),target=new URL(input.url);if(target.protocol!=='https:'||target.username||target.password||!['open.spotify.com','music.youtube.com','music.douyin.com','music.migu.cn','music.apple.com'].includes(target.hostname))throw fail(400,'不支持的官方平台地址');if(!globalThis.minelinkOpenMusicUrl)throw fail(400,'请在桌面端打开官方平台');await globalThis.minelinkOpenMusicUrl(target.href);return json(res,200,{ok:true});}
      if(pathname==='/api/online/qishui/share'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能在本机打开分享');const input=await body(req,8192);try{const track=await online.publicCatalogs.share(input.text);return json(res,200,{track:online.remember(uid,[track])[0]});}catch(error){throw fail(400,error.message);}}
      if(pathname==='/api/online/search'&&req.method==='GET'){
        const source=url.searchParams.get('source')||'wy';
        const query=url.searchParams.get('q'),page=url.searchParams.get('page');
        if(source==='qishui'){
          try{
            const engine=engineFor('qishui-engine');
            if(engine){
              const pageNumber=Math.max(1,Number(page)||1);
              const rows=await engine.search(query,{page:pageNumber,limit:18});
              return json(res,200,{tracks:online.remember(uid,rows),page:pageNumber,more:rows.length>=18});
            }
          }catch{}
        }
        if(source==='qishui'&&globalThis.minelinkQishuiAccount){
          const status=globalThis.minelinkQishuiAccount.qr.status();
          if(status&&status.loggedIn){
            const data=await globalThis.minelinkQishuiAccount.search(null,query,page);
            return json(res,200,{tracks:online.remember(uid,data.tracks),page:data.page,more:data.more});
          }
        }
        return json(res,200,await online.search(uid,source,query,page));
      }
      if(pathname==='/api/online/favorites'&&req.method==='GET')return json(res,200,{tracks:online.favorites(uid)});
      if(pathname==='/api/online/folder'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能在电脑上选择文件夹');const input=await body(req,1024);return json(res,200,await online.selectLocation(uid,['cache','lyrics'].includes(input.kind)?input.kind:'download'));}
      if(pathname==='/api/online/preferences'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能从本机修改');online.setPreferences(uid,await body(req,1024));return json(res,200,online.preferences(uid));}
      const onlineItem=pathname.match(/^\/api\/online\/tracks\/([\w-]+)(?:\/(favorite|download|download-options|audio|lyrics|image|playback))?$/);
      if(onlineItem){const id=onlineItem[1],track=online.get(uid,id);if(!track)throw fail(404,'请重新搜索这首在线歌曲');
        if(onlineItem[2]==='playback'&&req.method==='GET'){if(!isLocal(req))throw fail(403,'只能在本机播放');try{const details=await online.resolve(uid,id);return json(res,200,{track:online.get(uid,id),notice:details.notice||''});}catch(error){throw fail(400,error.message);}}
        if(onlineItem[2]==='download-options'&&req.method==='GET'){const engine=url.searchParams.get('engine')||online.preferences(uid).engine;return json(res,200,track.source==='apple'?(engine!=='legacy'?{choices:[],notice:'Apple Music请切回原下载工具（已配置的AMDL）'}:await appleDownloads.choices(uid)):await online.downloadChoices(uid,id,engine));}
        if(onlineItem[2]==='favorite'&&req.method==='POST')return json(res,200,online.favorite(uid,id));
        if(onlineItem[2]==='download'&&req.method==='POST'){
          if(!isLocal(req))throw fail(403,'只能从本机下载');
          const selection=await body(req,1024),settings=online.preferences(uid);
          const existing=selection.checkDuplicate===true&&await memberships.reusable(uid,id,'standard','auto');
          if(existing&&settings.duplicatePrompt&&selection.confirmDuplicate!==true)return json(res,200,{duplicate:{id,title:track.title,artist:track.artist}});
          if(existing&&selection.confirmDuplicate===true&&selection.neverAskDuplicate===true)online.setPreferences(uid,{duplicatePrompt:false});
          const allowDuplicate=Boolean(existing);
          if(track.source==='apple'&&(selection.engine||settings.engine)!=='legacy')throw fail(400,'Apple Music请使用原下载工具（AMDL）');
          return json(res,202,track.source==='apple'?await appleDownloadRequest(uid,{...selection,url:track.externalUrl,title:track.title,trackId:id,allowDuplicate}):online.download(uid,id,selection,{checkLocal:selection.checkDuplicate!==true,allowDuplicate}));
        }
        if(onlineItem[2]==='image'){const image=await online.image(uid,id);res.writeHead(200,{'Content-Type':image.type,'Content-Length':image.bytes.length,'Cache-Control':'private,max-age=300'});return res.end(image.bytes);}
        if(onlineItem[2]==='audio')return await online.stream(req,res,uid,id,{allowAccount:isLocal(req),neteaseQuality:isLocal(req)?preferences.value.audio.neteaseQuality:'standard'});
        if(onlineItem[2]==='lyrics'){const lyrics=await online.lyrics(uid,id);if(player.ownerId===uid&&player.state.trackId===id)player.send({type:'lyrics',lyrics:playbackLyricTimeline(parseLyrics(lyrics),{track:online.get(uid,id)})});return json(res,200,{lyrics,recognition:lyricRecognition.status(uid,id)});}
        return json(res,200,track);
      }
      const recognitionItem=pathname.match(/^\/api\/lyric-recognition\/([\w-]+)$/);
      if(recognitionItem){if(!isLocal(req))throw fail(403,'请在本机操作');let id=recognitionItem[1],track=online.get(uid,id);if(!track){id=lyricRecognition.localSource(uid,id);track=id?online.get(uid,id):null;}if(!track)throw fail(404,'找不到音频');if(req.method==='DELETE'){await lyricRecognition.cancel(uid,id);return json(res,200,lyricRecognition.status(uid,id));}if(req.method==='POST')return json(res,202,lyricRecognition.start(uid,track,true));}
      if(pathname==='/api/download-history'&&req.method==='GET')return json(res,200,{jobs:downloadHistory.list(uid),deletePrompt:online.preferences(uid).deletePrompt});
      if(pathname==='/api/download-history/clear'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能从本机清除下载记录');const input=await body(req,1024);if(input.confirmRecords!==true)throw fail(400,'请先确认仅清除下载记录');const scope=input.scope??'all';if(!['all','failed'].includes(scope))throw fail(400,'清除范围无效');try{return json(res,200,await downloadHistory.clear(uid,scope));}catch(error){throw fail(409,error.message);}}
      if(pathname==='/api/download-history/delete-preview'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能从本机管理下载文件');try{return json(res,200,downloadHistory.previewDelete(uid,(await body(req,24000)).ids));}catch(e){throw fail(400,e.message);}}
      if(pathname==='/api/download-history/delete-files'&&req.method==='POST'){if(!isLocal(req))throw fail(403,'只能从本机删除下载文件');try{const result=await downloadHistory.deleteSelected(uid,await body(req,1024),historyDeletionOptions);if(result.ok)globalThis.minelinkReleaseVisualCaches?.();return json(res,200,result);}catch(e){throw fail(409,e.message);}}
      const historyItem=pathname.match(/^\/api\/download-history\/([a-f0-9-]{36})$/);
      const historyLocation=pathname.match(/^\/api\/download-history\/([a-f0-9-]{36})\/location$/);
      if(historyLocation&&req.method==='POST'){
        if(!isLocal(req)||!globalThis.minelinkRevealFile)throw fail(403,'请在本机桌面版中打开文件夹');
        const job=downloadHistory.list(uid).find(item=>item.id===historyLocation[1]);
        if(!job?.path||!(await stat(job.path).catch(()=>null))?.isFile())throw fail(404,'下载文件已移动或删除');
        globalThis.minelinkRevealFile(job.path);return json(res,200,{ok:true});
      }
      if(historyItem&&req.method==='DELETE'){if(!isLocal(req))throw fail(403,'只能从本机删除下载文件');try{return json(res,200,await downloadHistory.remove(uid,historyItem[1],historyDeletionOptions));}catch(error){throw fail(409,error.message);}}
      if(pathname==='/api/online/batches/duplicate'&&req.method==='POST'){
        if(!isLocal(req))throw fail(403,'只能从本机下载');
        try{return json(res,200,{batch:batches.decide(uid,await body(req,1024))});}catch(error){throw fail(409,error.message);}
      }
      if(pathname==='/api/online/batches'){
        if(!isLocal(req))throw fail(403,'只能从本机下载');
        if(req.method==='GET')return json(res,200,{batch:batches.get(uid)});
        if(req.method==='POST'){
          const input=await body(req,4*1024*1024);
          if(input.collection?!validCollection(input.collection):!idList(input.ids))throw fail(400,'请选择有效的在线歌曲或列表');
          if(!['auto','mp3','flac'].includes(input.format)||!/^[a-z0-9_]{1,24}$/.test(input.level)
            ||!(['legacy','musicdl'].includes(input.engine)||/^custom-[a-f0-9-]{36}$/.test(input.engine)))throw fail(400,'下载音质、格式或工具无效');
          const selection={engine:input.engine,level:input.level,format:input.format,playlistId:input.playlistId||null,
            playlistName:String(input.playlistName||'').trim().slice(0,50),promptDuplicates:input.promptDuplicates===true,
            ...(input.collection?{collection:input.collection}:{ids:[...new Set(input.ids)]})};
          if(input.playlistName&&!selection.playlistName)throw fail(400,'请给歌单起一个名字');
          try{return json(res,202,{batch:batches.start(uid,selection)});}catch(error){throw fail(error.status||400,error.message);}
        }
      }
      if(pathname.startsWith('/api/online/jobs/')&&req.method==='GET'){const job=online.jobs.get(pathname.split('/').pop());if(!job||job.uid!==uid)throw fail(404,'找不到下载任务');return json(res,200,{...job,uid:undefined});}

      if(pathname==='/api/local-import'&&req.method==='POST'){
        if(!isLocal(req))throw fail(403,'本地文件夹只能在本机导入');
        const input=await body(req,8192);
        return json(res,200,await localMusic.import(uid,String(input.folder||'')));
      }
      if(pathname.startsWith('/api/local-import/')&&req.method==='GET'){
        if(!isLocal(req))throw fail(403,'只能在本机查询');
        const job=localMusic.status(uid,pathname.split('/').pop());if(!job)throw fail(404,'找不到扫描任务');
        return json(res,200,job);
      }
      if (pathname === '/api/player' && req.method === 'GET') {if(isLocal(req))player.restore(uid);return json(res,200,isLocal(req)?player.view(uid):{available:false,ready:false});}
      if (pathname === '/api/player' && req.method === 'POST') {
        if (!isLocal(req)) throw fail(403,'电脑播放器只能从本机控制');
        if (!player.ready) throw fail(503,'独立播放核心尚未启动，请用 Start.cmd 启动');
        const input = await body(req,128*1024);
        if(input.action==='insert'||input.action==='enqueue'||input.action==='append'){
          if(input.action!=='insert'&&player.ownerId&&player.ownerId!==uid)throw fail(403,'不能控制其他账号的播放');
          const id=String(input.trackId||'');if(!online.get(uid,id))ownedTrack(uid,id);else await online.resolve(uid,id);
          if(input.action==='enqueue')player.enqueue(uid,id);else if(input.action==='append')player.append(uid,id);else player.insert(uid,id);
        } else if (input.action === 'load') {
          const id = String(input.trackId||''); if(!online.get(uid,id))ownedTrack(uid,id);else await online.resolve(uid,id);
          if (!Array.isArray(input.queue) || input.queue.length > 2000 || input.queue.some(x=>typeof x!=='string')) throw fail(400,'播放队列无效或超过 2000 首');
          const volume=Number(input.volume??.8),repeat=Number(input.repeat??0);
          if (!Number.isFinite(volume) || volume<0 || volume>1 || ![0,1,2].includes(repeat)) throw fail(400,'播放参数无效');
          player.load(uid,id,input.queue,{volume,repeat,shuffle:Boolean(input.shuffle)});
        } else if (input.action === 'remove') {
          if(player.ownerId&&player.ownerId!==uid)throw fail(403,'不能控制其他账号的播放');
          const id=String(input.trackId||'');
          player.remove(uid,id);
        } else {
          if (player.ownerId && player.ownerId!==uid) throw fail(403,'不能控制其他账号的播放');
          if (['play','pause','stop','next','previous','seek','volume','mode'].includes(input.action)) {
            if (input.action === 'next') player.advance(1);
            else if (input.action === 'previous') player.advance(-1);
            else if (input.action === 'mode') { if (![0,1,2].includes(input.repeat)) throw fail(400,'循环模式无效'); player.repeat=input.repeat;player.shuffle=Boolean(input.shuffle);if(player.shuffle)player.repeat=0;player.save(true); }
            else if (input.action === 'stop') player.stop();
            else if (input.action === 'seek') { const position=Number(input.position);if (!Number.isFinite(position)||position<0) throw fail(400,'播放进度无效');player.send({type:'seek',position});player.state={...player.state,position,updated:Date.now()};player.save(true); }
            else if (input.action === 'volume') { const volume=Number(input.volume);if(!Number.isFinite(volume)||volume<0||volume>1)throw fail(400,'音量无效');player.send({type:'volume',volume}); }
            else {if(input.action==='play')player.resume();else player.send({type:input.action});if(['pause','play'].includes(input.action)){player.state={...player.state,position:player.view(uid).position,paused:input.action==='pause',updated:Date.now()};player.save(true);}}
          } else throw fail(400,'未知的播放操作');
        }
        return json(res,200,player.view(uid));
      }
      if (pathname === '/api/cache' && req.method === 'POST') {
        if(!isLocal(req)||!globalThis.minelinkClearCache)throw fail(403,'请在电脑播放器中清理缓存');
        await body(req,1024);
        const downloads=await online.clearDownloadCache(uid);const released=globalThis.minelinkReleaseVisualCaches?.()||null;return json(res,200,{...await globalThis.minelinkClearCache(),downloads,released});
      }
      if (pathname === '/api/desktop' && req.method === 'POST') {
        if (!isLocal(req) || !player.ready) throw fail(403,'此功能仅在本机独立播放器中可用');
        const input=await body(req,2048);
        if (!['show','hide','quit','desktop-lyrics','intro-entered','minimal'].includes(input.action)) throw fail(400,'未知窗口操作');
        if(input.action==='desktop-lyrics'&&player.ownerId&&player.ownerId!==uid)throw fail(403,'不能控制其他账号的歌词');
        if(input.action==='desktop-lyrics'&&globalThis.minelinkNativeBridge?.stats().minimalMode)throw fail(409,'极简后台不加载桌面歌词，请先打开音乐空间');
        json(res,200,{ok:true});
        if(input.action==='quit') setTimeout(shutdown,100);
        else if(globalThis.minelinkDesktop && ['show','hide','intro-entered','minimal'].includes(input.action)) globalThis.minelinkDesktop(input.action);
        else player.send({type:input.action});
        return;
      }
      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        if (isLocal(req) && player.ownerId===uid) player.stop();
        db.prepare('DELETE FROM sessions WHERE id=?').run(auth.id);
        res.setHeader('Set-Cookie', 'minelink_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
        return json(res, 200, { ok: true });
      }
      if(pathname==='/api/library-order/shuffle'&&req.method==='POST')return json(res,200,{order:libraryOrder.shuffle(uid)});
      if(pathname==='/api/library-order'&&req.method==='PATCH'){
        const {trackId,targetId,after}=await body(req,4096);
        try{return json(res,200,{ids:libraryOrder.move(uid,String(trackId),String(targetId),after)});}
        catch(error){throw fail(409,error.message);}
      }
      if (pathname === '/api/tracks' && req.method === 'GET') {
        const tracks = db.prepare("SELECT t.id,t.title,t.artist,t.album,t.original,t.bytes,t.ext,t.cue_start AS cueStart,t.favorite,t.created,length(t.lyrics)>0 AS hasLyrics,COALESCE(p.cover,NULLIF(t.cover,''),'') AS cover,CASE WHEN p.cover IS NOT NULL THEN 'artist' WHEN t.cover<>'' THEN 'song' ELSE '' END AS coverSource FROM tracks t LEFT JOIN artist_pictures p ON p.user_id=t.user_id AND p.artist_key=t.artist_key WHERE t.user_id=? ORDER BY t.created DESC,t.id").all(uid);
        const playlists = db.prepare('SELECT p.id,p.name,count(pt.track_id) AS count,(SELECT t.id FROM playlist_tracks link JOIN tracks t ON t.id=link.track_id WHERE link.playlist_id=p.id AND t.user_id=p.user_id ORDER BY length(t.cover) DESC,t.created DESC LIMIT 1) AS coverTrack FROM playlists p LEFT JOIN playlist_tracks pt ON p.id=pt.playlist_id WHERE p.user_id=? GROUP BY p.id ORDER BY p.created').all(uid);
        for(const row of db.prepare('SELECT payload FROM saved_online_playlists WHERE user_id=? ORDER BY rowid DESC').all(uid)){
          try{
            const p=JSON.parse(row.payload);if(!p||!p.id||!p.source)continue;
            playlists.push({id:'online:'+p.source+':'+p.id,name:p.title||p.name||'在线歌单',count:Number(p.count||p.trackCount||0)||0,online:true,source:p.source,onlineId:String(p.id),image:p.image||''});
          }catch{}
        }
        const covers=db.prepare(`
          WITH artwork AS (
            SELECT p.id AS playlistId, t.cover, min(t.id) AS trackId
            FROM playlists p JOIN playlist_tracks pt ON pt.playlist_id=p.id
              JOIN tracks t ON t.id=pt.track_id AND t.user_id=p.user_id
            WHERE p.user_id=? AND t.cover<>''
            GROUP BY p.id,t.cover
          ), ranked AS (
            SELECT *, row_number() OVER (PARTITION BY playlistId ORDER BY trackId) AS position FROM artwork
          )
          SELECT playlistId,trackId,cover FROM ranked WHERE position<=16
        `).all(uid);
        const byPlaylist=new Map(playlists.map(p=>[p.id,(p.albumCovers=[])]));
        for(const {playlistId,trackId,cover} of covers)byPlaylist.get(playlistId)?.push({id:trackId,cover});
        return json(res, 200, { tracks, playlists,order:libraryOrder.list(uid) });
      }
      if (pathname === '/api/upload' && req.method === 'POST') {
        if (uploadOwners.has(uid) || uploads >= 3) throw fail(429, '请等待当前传输完成');
        let filename;
        try { filename = decodeURIComponent(req.headers['x-file-name'] || ''); } catch { throw fail(400, '文件名无效'); }
        filename = path.basename(filename.replaceAll('\\', '/')).slice(0, 240);
        const suppliedExt=path.extname(filename).toLowerCase();
        const ext=Object.hasOwn(audioTypes,suppliedExt)?suppliedExt:'.bin';
        if(!filename)throw fail(400,'文件名无效');
        const temp = path.join(dataRoot, 'temp', randomUUID());
        let originalPath='';
        if(isLocal(req)&&req.headers['x-local-audio-path']){
          try{
            const candidate=decodeURIComponent(req.headers['x-local-audio-path']);
            if(path.isAbsolute(candidate)&&path.basename(candidate)===filename)originalPath=candidate;
          }catch{}
        }
        let bytes = 0; const hash = createHash('sha256');
        const meter = new Transform({ transform(chunk, enc, cb) {
          bytes += chunk.length;
          if (bytes > 1024 * 1024 * 1024) return cb(fail(413, '单个文件不能超过 1 GB'));
          hash.update(chunk); cb(null, chunk);
        }});
        uploads++; uploadOwners.add(uid);
        try {
          await pipeline(req, meter, createWriteStream(temp, { flags: 'wx' }));
          const probe=await localAudio.probe(temp);
          const digest = hash.digest('hex');
          if(originalPath&&!(await sameAudio(originalPath,bytes,digest)))originalPath='';
          const metadata = {...probe,...await readTags(temp).catch(() => ({}))};
          const existing = db.prepare('SELECT * FROM tracks WHERE user_id=? AND hash=?').get(uid, digest);
          if(existing){
            await artwork.resolve(db.prepare('SELECT * FROM tracks WHERE id=?').get(existing.id),{metadata,sourcePath:originalPath});
            if(originalPath)db.prepare('UPDATE tracks SET import_path=? WHERE id=?').run(originalPath,existing.id);
            if(!existing.artist&&metadata.artist)db.prepare('UPDATE tracks SET artist=?,artist_key=? WHERE id=?').run(metadata.artist,artistKey(metadata.artist),existing.id);
            await saveImportedLyrics(existing.id,metadata.lyrics,originalPath);
            return json(res,200,{id:existing.id,duplicate:true});
          }
          const target = path.join(dataRoot, 'music', digest + ext);
          try { await stat(target); } catch (e) { if (e.code !== 'ENOENT') throw e; await rename(temp, target); }
          const id = randomUUID();
          const stem=path.basename(filename,path.extname(filename)); const parts = stem.split(' - ');
          db.prepare('INSERT INTO tracks(id,user_id,hash,ext,title,artist,album,original,bytes,created) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id, uid, digest, ext, metadata.title || (parts.length > 1 ? parts.slice(1).join(' - ') : stem), metadata.artist || (parts.length > 1 ? parts[0] : ''), metadata.album || '', filename, bytes, Date.now());
          const artist=metadata.artist||(parts.length>1?parts[0]:'');
          db.prepare('UPDATE tracks SET artist_key=?,import_path=? WHERE id=?').run(artistKey(artist),originalPath,id);
          await artwork.resolve(db.prepare('SELECT * FROM tracks WHERE id=?').get(id),{metadata,sourcePath:originalPath});
          await saveImportedLyrics(id,metadata.lyrics,originalPath);
          return json(res, 201, { id, duplicate: false });
        } finally { uploads--; uploadOwners.delete(uid); await unlink(temp).catch(() => {}); }
      }
      const analysisRoute=pathname.match(/^\/api\/tracks\/([\w-]+)\/analysis$/);
      if(analysisRoute){const track=ownedTrack(uid,analysisRoute[1]);if(req.method==='DELETE'){trackAnalysis.cancel(track);return json(res,200,{ok:true});}if(req.method==='POST'){
        const current=player.view(uid),duration=current.trackId===track.id&&current.opened?current.duration:undefined;
        const settings=await body(req,4096);
        const prior=await trackAnalysis.result(track);
        const matched=await resolveLocalLyrics(track,{duration,calibrated:prior?.alignedLines>0?prior:null});
        return json(res,200,await trackAnalysis.start(matched.track,{duration,catalogOnly:settings.catalogOnly===true,base:matched.match?.lines||prior?.lines}));
      }if(req.method==='GET'){
        const status=await trackAnalysis.status(track,true);
        if(status.result){
          const cached=resolveLocalLyrics.savedMatch(track,parseLyrics(track.lyrics));
          if(track.lyric_source==='manual'||cached&&!keepsTimedLines(cached.match.lines,status.result.lines))delete status.result;
        }
        if(status.result?.alignedLines>0&&player.ownerId===uid&&player.state.trackId===track.id&&!player.preparing&&ownedTrack(uid,track.id).lyrics===track.lyrics)player.send({type:'lyrics',lyrics:playbackLyricTimeline(status.result.lines,{lineOnly:true,track})});
        return json(res,200,status);
      }}
      const trackRoute = pathname.match(/^\/api\/tracks\/([\w-]+)(?:\/(audio|audio-info|lyrics|cover|cover-status|location))?$/);
      if (trackRoute) {
        const track = ownedTrack(uid, trackRoute[1]);
        if(trackRoute[2]==='cover-status'&&req.method==='GET'){
          const resolved=isLocal(req)?await artwork.resolve(track,{retry:url.searchParams.get('retry')==='1'}):{track,status:'stored'};
          if(resolved.track.cover_origin==='manual')await covers.repairThumbnail(resolved.track.cover).catch(()=>{});
          const display=await trackCover(uid,resolved.track,{small:true});
          const revision=display?.revision||'';
          if(player.ownerId===uid&&player.state.trackId===track.id&&url.searchParams.get('revision')!==revision)globalThis.minelinkRefreshTaskbarArtwork?.();
          return json(res,200,{cover:display?.hash||'',coverSource:display?.source||'',revision,status:resolved.status==='manual'&&!display?'manual-cache-damaged':resolved.status,localReason:resolved.localReason});
        }
        if(trackRoute[2]==='location'){if(!isLocal(req))throw fail(403,'仅可在本机查看文件位置');const file=path.resolve(track.local_path||path.join(dataRoot,'music',track.hash+track.ext));if(req.method==='POST'){await stat(file).catch(()=>{throw fail(404,'歌曲文件已移动或删除');});if(!globalThis.minelinkRevealFile)throw fail(400,'请在桌面版中打开文件夹');globalThis.minelinkRevealFile(file);}return json(res,200,{path:file});}
        if(trackRoute[2]==='cover'){
          if(req.method==='GET'){
            const display=await trackCover(uid,track,{
              album:url.searchParams.get('variant')==='album',small:url.searchParams.get('size')==='small'
            });
            if(!display)throw fail(404,'这首歌没有可用的封面');
            const {file,type,revision}=display;
            const version=url.searchParams.get('v');
            const matchesVersion=version&&path.basename(file).replace(/(?:-small)?\.jpg$/,'')===version;
            const etag=matchesVersion?'"'+path.basename(file)+'-'+revision+'"':'';
            const headers=etag?{'Cache-Control':'private, no-cache',ETag:etag}:{'Cache-Control':'private, no-store'};
            if(etag&&req.headers['if-none-match']===etag){res.writeHead(304,headers);return res.end();}
            const content=await readFile(file);
            res.writeHead(200,{...headers,'Content-Type':type,'Content-Length':content.length});return res.end(content);
          }
          if(req.method==='POST'){
            if(uploadOwners.has(uid)||uploads>=3)throw fail(429,'请等待当前导入完成');
            const temp=path.join(dataRoot,'temp',randomUUID());uploads++;uploadOwners.add(uid);
            try{
            const chunks=[];let count=0;
            for await(const chunk of req){count+=chunk.length;if(count>8*1024*1024)throw fail(413,'图片不能超过 8 MB');chunks.push(chunk);}
            const buffer=Buffer.concat(chunks);
              await writeFile(temp,buffer);const metadata=await readTags(temp,'image').catch(()=>{throw fail(415,'图片无法解码，或像素超过 8000 万');});
              const cover=await saveCover(metadata.cover,metadata.thumb);
              setCover(uid,track,cover,url.searchParams.get('scope'));
              if(player.ownerId===uid&&player.state.trackId===track.id)globalThis.minelinkRefreshTaskbarArtwork?.();
              return json(res,200,{cover});
            }finally{uploads--;uploadOwners.delete(uid);await unlink(temp).catch(()=>{});}
          }
          if(req.method==='DELETE'){
            if(url.searchParams.get('scope')==='artist')db.prepare('DELETE FROM artist_pictures WHERE user_id=? AND artist_key=?').run(uid,track.artist_key);
            else{
              db.prepare("UPDATE tracks SET cover='',cover_origin='' WHERE id=?").run(track.id);
              db.prepare('DELETE FROM local_artwork WHERE track_id=?').run(track.id);
            }
            if(player.ownerId===uid&&player.state.trackId===track.id)globalThis.minelinkRefreshTaskbarArtwork?.();
            return json(res,200,{ok:true});
          }
          throw fail(405,'不支持的封面操作');
        }
        if(trackRoute[2]==='lyrics'&&['GET','POST'].includes(req.method)){
          const local=isLocal(req);
          if(req.method==='POST'&&!local)throw fail(403,'请在本机重新匹配歌词');
          const original=track.lyrics;
          const previous=await trackAnalysis.result(track);
          const calibrated=previous?.alignedLines>0?previous:null;
          const active=player.ownerId===uid&&player.state.trackId===track.id;
          const preserve=url.searchParams.get('preserve')==='1';
          const found=local&&!preserve?await resolveLocalLyrics(track,{retry:req.method==='POST',duration:active?player.state.duration:0,calibrated}):{track,status:preserve?'manual':track.lyric_source||'stored'};
          const current=found.track;
          if(!current.lyrics&&current.lyric_source!=='manual')await online.recoverLocalLyrics(uid,current);
          const analysis=current.lyrics===original?previous:await trackAnalysis.result(current);
          const applied=found.match?{...found.match,motion:analysis?.motion}:analysis;
          const lines=applied?.lines||parseLyrics(current.lyrics);
          const pendingAlignment=local&&!preserve&&active&&player.state.opened&&await trackAnalysis.automatic(current,{
            duration:player.state.duration,base:lines,needed:()=>player.ownerId===uid&&player.state.trackId===current.id
          });
          if(current.lyrics!==original)trackAnalysis.cancel(track);
          if((current.lyrics!==original||found.match)&&player.ownerId===uid&&player.state.trackId===current.id&&!player.preparing){
            player.send({type:'lyrics',lyrics:playbackLyricTimeline(lines,{lineOnly:true,track:current})});
          }
          return json(res,200,{lyrics:current.lyrics,recognition:lyricRecognition.localStatus(uid,current.id),...applied,pendingAlignment,matching:{
            status:found.status,precision:lyricPrecision(lines,current),source:applied?.model||current.lyric_source||'stored',
            textSource:current.lyric_source||(current.lyrics?'stored':'missing'),
            ...(local&&{path:found.path||current.lyric_path,textPath:current.lyric_path,sidecar:found.sidecar})
          }});
        }
        if(req.method==='GET'&&trackRoute[2]==='audio-info'){
          const {format,codec,duration,start,sampleRate,channels}=await localAudio.inspect(track);
          return json(res,200,{format,codec,duration,start,sampleRate,channels});
        }
        if (['GET', 'HEAD'].includes(req.method) && trackRoute[2] === 'audio') {
          const original = track.local_path || path.join(dataRoot, 'music', track.hash + track.ext);
          const controller=new AbortController();const cancel=()=>controller.abort();res.once('close',cancel);
          let media;
          try{media=await localAudio.media(track,original,{signal:controller.signal});}finally{res.removeListener('close',cancel);}
          const {file,type}=media;
          if(res.destroyed)return;
          const info = await stat(file).catch(()=>{throw fail(404,'原音乐文件已移动或删除，请重新扫描音乐文件夹');});
          const size = info.size; let start = 0, end = size - 1, status = 200;
          if (req.headers.range) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
            if (!match || (!match[1] && !match[2])) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
            if (!match[1]) start = Math.max(0, size - Number(match[2]));
            else { start = Number(match[1]); if (match[2]) end = Math.min(Number(match[2]), end); }
            if (start >= size || start > end || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
            status = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
          }
          res.writeHead(status, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store' });
          if (req.method === 'HEAD') return res.end();
          const stream = createReadStream(file, { start, end });
          res.on('close', () => stream.destroy()); stream.on('error', () => res.destroy()); stream.pipe(res); return;
        }
        if (req.method === 'PATCH' && !trackRoute[2]) {
          const input = await body(req);
          if('coverReference' in input){
            const reference=String(input.coverReference);
            const own=db.prepare('SELECT 1 FROM tracks WHERE user_id=? AND cover=? UNION SELECT 1 FROM artist_pictures WHERE user_id=? AND cover=?').get(uid,reference,uid,reference);
            if(!own)throw fail(403,'不能使用其他账号的图片');
            setCover(uid,track,reference,input.scope);
          }
          if ('favorite' in input) db.prepare('UPDATE tracks SET favorite=? WHERE id=?').run(input.favorite ? 1 : 0, track.id);
          if ('lyrics' in input) {
            if (typeof input.lyrics !== 'string' || Buffer.byteLength(input.lyrics) > 512000) throw fail(400, '歌词需要是小于 500 KB 的文本');
            const automatic=input.lyricSource==='companion';
            if(automatic&&track.lyrics&&track.lyric_source!=='embedded')return json(res,200,{ok:true,applied:false});
            const source=input.lyrics.trim()?(automatic?'companion':'manual'):'';
            db.prepare("UPDATE tracks SET lyrics=?,lyric_source=?,lyric_path='' WHERE id=?").run(input.lyrics,source,track.id);
            if(track.lyrics!==input.lyrics)trackAnalysis.cancel(track);
            if(player.ownerId===uid&&player.state.trackId===track.id)player.send({type:'lyrics',lyrics:playbackLyricTimeline(parseLyrics(input.lyrics),{lineOnly:true,track})});
          }
          return json(res, 200, { ok: true });
        }
        if (req.method === 'DELETE' && !trackRoute[2]) {
          await lyricRecognition.cancelLocal(uid,track.id);
          if (player.ownerId===uid && player.state.trackId===track.id) player.stop();
          const input=await body(req,2048);
          let removed=[];
          if(input.files===true){
            if(!isLocal(req))throw fail(403,'只能从本机删除文件');
            const plan=await deletionFiles(track,db.prepare('SELECT id,local_path,hash,ext FROM tracks').all(),dataRoot,db.prepare('SELECT path,hash FROM download_sidecars s WHERE user_id=? AND track_id=? AND NOT EXISTS(SELECT 1 FROM download_sidecars other WHERE other.path=s.path AND other.track_id<>s.track_id)').all(uid,track.id));
            if(plan.shared)throw fail(409,'这份音频还被其他音乐库使用，请选择仅从列表移除');
            await removeFiles(plan,globalThis.minelinkTrashFile);removed=plan.files;
          }
          db.exec('BEGIN');try{db.prepare('DELETE FROM playlist_tracks WHERE track_id=?').run(track.id);db.prepare('DELETE FROM tracks WHERE id=?').run(track.id);db.prepare('DELETE FROM download_sidecars WHERE user_id=? AND track_id=?').run(uid,track.id);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
          downloadHistory.forgetRemovedFile(uid,track.id,removed);
          // Retain shared content: other accounts or active streams may still use it.
          return json(res, 200, { ok: true, removed:removed.length });
        }
      }
      if (pathname === '/api/playlists' && req.method === 'POST') {
        const input = await body(req, 4096); const name = String(input.name || '').trim().slice(0, 50);
        if (!name) throw fail(400, '请给歌单起一个名字');
        return json(res, 201, { id:createPlaylist(uid,name), name });
      }
      if(pathname==='/api/playlists/batch'&&req.method==='POST'){
        const input=await body(req,4*1024*1024);
        if(!idList(input.ids)||typeof input.target!=='string'||(input.source!=null&&typeof input.source!=='string'))throw fail(400,'请选择有效的歌曲和目标歌单');
        try{return json(res,200,memberships.place(uid,input.target,[...new Set(input.ids)],input.source));}catch(error){throw fail(400,error.message);}
      }
      const playlistRoute = pathname.match(/^\/api\/playlists\/([\w-]+)(?:\/tracks)?$/);
      if (playlistRoute) {
        const id = playlistRoute[1]; ownedPlaylist(uid, id);
        const ordered=()=>{
          const ids=db.prepare('SELECT track_id FROM playlist_tracks WHERE playlist_id=? ORDER BY rowid').all(id).map(row=>row.track_id);
          const saved=JSON.parse(db.prepare('SELECT ids FROM playlist_track_order WHERE playlist_id=?').get(id)?.ids||'[]');
          const present=new Set(ids),seen=new Set();
          return [...saved,...ids].filter(key=>present.has(key)&&!seen.has(key)&&seen.add(key));
        };
        if (req.method === 'GET') return json(res, 200, {ids:ordered()});
        if (req.method === 'PATCH') {
          const {trackId,targetId,after}=await body(req,4096),ids=ordered();
          if(trackId===targetId||!ids.includes(trackId)||!ids.includes(targetId)||typeof after!=='boolean')throw fail(409,'歌单已更新，请重新排序');
          ids.splice(ids.indexOf(trackId),1);
          ids.splice(ids.indexOf(targetId)+(after?1:0),0,trackId);
          db.prepare('INSERT INTO playlist_track_order VALUES(?,?) ON CONFLICT(playlist_id) DO UPDATE SET ids=excluded.ids').run(id,JSON.stringify(ids));
          return json(res,200,{ids});
        }
        if (req.method === 'DELETE') { db.prepare('DELETE FROM playlists WHERE id=?').run(id); return json(res, 200, { ok: true }); }
        if (req.method === 'POST') {
          const input = await body(req, 4096); ownedTrack(uid, String(input.trackId));
          db.prepare('INSERT OR IGNORE INTO playlist_tracks VALUES(?,?)').run(id, input.trackId); return json(res, 200, { ok: true });
        }
      }
      if (pathname === '/api/devices' && req.method === 'GET') {
        return json(res, 200, { devices: db.prepare('SELECT id,label,seen,created FROM sessions WHERE user_id=? AND expires>? ORDER BY seen DESC').all(uid, Date.now()).map(x => ({ ...x, current: x.id === auth.id })) });
      }
      const deviceRoute = pathname.match(/^\/api\/devices\/([a-f0-9]{64})$/);
      if (deviceRoute && req.method === 'DELETE') { const removed=db.prepare('DELETE FROM sessions WHERE user_id=? AND id=?').run(uid, deviceRoute[1]);if(removed.changes)localDesktopLibrary.forget(deviceRoute[1]); return json(res, 200, { ok: true }); }
      if (pathname === '/api/network' && req.method === 'GET') return json(res, 200, { ...networkView(), local: isLocal(req) });
      if (pathname === '/api/network' && req.method === 'POST') {
        if (!isLocal(req)) throw fail(403, '请在电脑上设置网络连接');
        if (auth.user.guest) throw fail(403, '先注册或登录账号，再连接手机');
        const input = await body(req, 4096);
        if (input.enabled && !lanServer) {
          const pending = http.createServer(handler);
          pending.requestTimeout = 30 * 60000;
          try { await new Promise((resolve, reject) => { pending.once('error', reject); pending.listen(port + 1, '0.0.0.0', resolve); }); lanServer = pending; }
          catch { pending.close(); throw fail(409, '连接端口被占用，请关闭其他实例后重试'); }
        } else if (!input.enabled && lanServer) { lanServer.close(); lanServer.closeAllConnections(); lanServer = null; }
        return json(res, 200, networkView());
      }
      if (pathname === '/api/stats' && req.method === 'GET') return json(res, 200, {...player.stats(),uploads});
      throw fail(404, '接口不存在');
    }
    if (!['GET', 'HEAD'].includes(req.method)) throw fail(405, '不支持的请求方式');
    if(pathname.startsWith('/folia-full/')){
      const asset=focusAsset(path.join(root,'public'),pathname);if(!asset)throw fail(404,'资源不存在');
      let bytes;try{bytes=await readFile(asset.file);}catch(error){if(error.code==='ENOENT')throw fail(404,'资源不存在');throw error;}
      res.writeHead(200,{'Content-Type':asset.type,'Content-Length':bytes.length,'Cache-Control':'no-cache'});return res.end(req.method==='HEAD'?undefined:bytes);
    }
    const assets = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/native-audio.mjs':['native-audio.mjs','text/javascript; charset=utf-8'], '/styles.css': ['styles.css', 'text/css; charset=utf-8'], '/lyrics.mjs': ['../lib/lyrics.mjs', 'text/javascript; charset=utf-8'], '/icon.svg': ['icon.svg', 'image/svg+xml'] };
    assets['/image-budget.mjs']=['image-budget.mjs','text/javascript; charset=utf-8'];
    assets['/motion-profile.mjs']=['motion-profile.mjs','text/javascript; charset=utf-8'];
    assets['/track-analysis.mjs']=['track-analysis.mjs','text/javascript; charset=utf-8'];
    assets['/lyric-translation.mjs']=['lyric-translation.mjs','text/javascript; charset=utf-8'];
    assets['/lyric-progress.mjs']=['lyric-progress.mjs','text/javascript; charset=utf-8'];
    assets['/immersive-lyric-fallback.mjs']=['immersive-lyric-fallback.mjs','text/javascript; charset=utf-8'];
    assets['/scene-lyrics.mjs']=['scene-lyrics.mjs','text/javascript; charset=utf-8'];
    assets['/folia-focus.mjs']=['folia-focus.mjs','text/javascript; charset=utf-8'];
    assets['/folia-loader.mjs']=['folia-loader.mjs','text/javascript; charset=utf-8'];
    assets['/focus-field.mjs']=['focus-field.mjs','text/javascript; charset=utf-8'];
    assets['/focus-stage.css']=['focus-stage.css','text/css; charset=utf-8'];
    assets['/focus-stage.mjs']=['focus-stage.mjs','text/javascript; charset=utf-8'];
    assets['/focus-options.mjs']=['focus-options.mjs','text/javascript; charset=utf-8'];
    assets['/focus-catalog.mjs']=['focus-catalog.mjs','text/javascript; charset=utf-8'];
    assets['/focus-background-catalog.mjs']=['focus-background-catalog.mjs','text/javascript; charset=utf-8'];
    assets['/focus-appearance.mjs']=['focus-appearance.mjs','text/javascript; charset=utf-8'];
    assets['/focus-embedded.css']=['focus-embedded.css','text/css; charset=utf-8'];
    assets['/focus-renderer.html']=['focus-renderer.html','text/html; charset=utf-8'];
    assets['/focus-renderer.mjs']=['focus-renderer.mjs','text/javascript; charset=utf-8'];
    assets['/scene-depth.mjs']=['scene-depth.mjs','text/javascript; charset=utf-8'];
    assets['/depth.css']=['depth.css','text/css; charset=utf-8'];
    assets['/companions.mjs']=['companions.mjs','text/javascript; charset=utf-8'];
    assets['/folder-picker.mjs']=['folder-picker.mjs','text/javascript; charset=utf-8'];
    assets['/shuffle-cycle.mjs']=['shuffle-cycle.mjs','text/javascript; charset=utf-8'];
    assets['/startup-splash.css']=['startup-splash.css','text/css; charset=utf-8'];
    assets['/navigation-history.mjs']=['navigation-history.mjs','text/javascript; charset=utf-8'];
    assets['/history-dialog.css']=['history-dialog.css','text/css; charset=utf-8'];
    assets['/download-history.mjs']=['download-history.mjs','text/javascript; charset=utf-8'];
    assets['/search-assist.mjs']=['search-assist.mjs','text/javascript; charset=utf-8'];
    assets['/window-layout.css']=['window-layout.css','text/css; charset=utf-8'];
    assets['/batch-actions.mjs']=['batch-actions.mjs','text/javascript; charset=utf-8'];
    assets['/discovery.mjs']=['discovery.mjs','text/javascript; charset=utf-8'];
    assets['/apple-music-ui.mjs']=['apple-music-ui.mjs','text/javascript; charset=utf-8'];
    assets['/theme.css']=['theme.css','text/css; charset=utf-8'];
    assets['/preferences-model.mjs']=['preferences-model.mjs','text/javascript; charset=utf-8'];
    assets['/custom-sources-ui.mjs']=['custom-sources-ui.mjs','text/javascript; charset=utf-8'];
    assets['/platform-accounts.mjs']=['platform-accounts.mjs','text/javascript; charset=utf-8'];
    assets['/custom-sources.css']=['custom-sources.css','text/css; charset=utf-8'];
    assets['/settings-dialog.css']=['settings-dialog.css','text/css; charset=utf-8'];
    assets['/preferences-ui.mjs']=['preferences-ui.mjs','text/javascript; charset=utf-8'];
    assets['/track-art.mjs']=['track-art.mjs','text/javascript; charset=utf-8'];
    assets['/theme.mjs']=['theme.mjs','text/javascript; charset=utf-8'];
    assets['/theme-init.js']=['theme-init.js','text/javascript; charset=utf-8'];
    assets['/focus-chrome-host.mjs']=['focus-chrome-host.mjs','text/javascript; charset=utf-8'];
    assets['/focus-chrome-host.css']=['focus-chrome-host.css','text/css; charset=utf-8'];
    assets['/immersive-idle.mjs']=['immersive-idle.mjs','text/javascript; charset=utf-8'];
    assets['/stage-transport.mjs']=['stage-transport.mjs','text/javascript; charset=utf-8'];
    assets['/title-scroll.mjs']=['title-scroll.mjs','text/javascript; charset=utf-8'];
    assets['/record-roaming.mjs']=['record-roaming.mjs','text/javascript; charset=utf-8'];
    assets['/discovery.css']=['discovery.css','text/css; charset=utf-8'];
    assets['/shortcuts.mjs']=['shortcuts.mjs','text/javascript; charset=utf-8'];
    assets['/startup-animation.mjs']=['startup-animation.mjs','text/javascript; charset=utf-8'];
    assets['/startup-splash.mjs']=['startup-splash.mjs','text/javascript; charset=utf-8'];
    assets['/playlist-drag.mjs']=['playlist-drag.mjs','text/javascript; charset=utf-8'];
    assets['/glass-motion.mjs']=['glass-motion.mjs','text/javascript; charset=utf-8'];
    assets['/liquid-glass.css']=['liquid-glass.css','text/css; charset=utf-8'];
    assets['/display-art.mjs']=['display-art.mjs','text/javascript; charset=utf-8'];
    assets['/theme-background.mjs']=['theme-background.mjs','text/javascript; charset=utf-8'];
    assets['/pointer-particles.mjs']=['pointer-particles.mjs','text/javascript; charset=utf-8'];
    const asset = assets[pathname]; if (!asset) throw fail(404, '页面不存在');
    const content = await readFile(path.join(root, 'public', asset[0]));
    res.writeHead(200, { 'Content-Type': asset[1], 'Content-Length': content.length, 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (e) {
    if(pathname.startsWith('/api/online/')||pathname.startsWith('/api/online-stream/'))e=onlineNetworkError(e);
    if (!res.headersSent && !res.destroyed) json(res, e.status || 500, { error: e.status ? e.message : '处理失败，请稍后重试' });
    if (!e.status) console.error(e.code || e.name, e.message);
  }
}
const server = http.createServer(handler);
server.requestTimeout = 30 * 60000;
server.listen(port, '127.0.0.1', () => { console.log(`MineLink 1.0.0 | http://127.0.0.1:${port} | local only`);player.start(); });
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? '启动失败：端口已被使用，请勿重复启动。' : e.message); process.exitCode = 1; });
globalThis.minelinkSpawned??=new Set();
let stopping=false;
function shutdown() {
  if(stopping)return;stopping=true;
  // Schedule the final exit before decoder/database cleanup can throw.
  setTimeout(()=>process.exit(0),1800).unref();
  const cleanups=[()=>localAudio.close(),()=>lyricRecognition.close(),()=>batches.close(),()=>downloadHistory.close(),()=>appleDownloads.close(),()=>online.close(),()=>online.custom.close(),()=>trackAnalysis.close(),()=>player.close(),()=>localMusic.stop(),()=>stopTagWorkers(),()=>lanServer?.close(),()=>lanServer?.closeAllConnections(),()=>server.close(),()=>server.closeAllConnections(),()=>db.close()];
  for(const cleanup of cleanups){try{cleanup();}catch(error){console.error('EarLoom shutdown:',error.message);}}
  for(const child of globalThis.minelinkSpawned||[]){try{if(!child.pid)continue;const killer=spawn(path.join(process.env.SystemRoot||'C:/Windows','System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});killer.on('error',()=>{try{child.kill();}catch{}});}catch{}}
  globalThis.minelinkShutdown?.();
}
globalThis.minelinkRequestShutdown=shutdown;
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);


globalThis.minelinkReleaseVisualCaches=()=>{const before={images:online.images.size,searches:online.searches.size,resolved:online.resolved.size,playlists:onlinePlaylists.cache.size};online.images.clear();online.searches.clear();online.resolved.clear();onlinePlaylists.cache.clear();onlinePlaylists.art.clear();covers.clear();clearMusicdlSearchCache();return before;};


const transitionFile=path.join(dataRoot,'runtime-transition.json');
globalThis.minelinkPrepareTransition=()=>{player.save(true);if(player.ownerId)writeFileSync(transitionFile,JSON.stringify({uid:player.ownerId,paused:player.state.paused}));};
globalThis.minelinkRestoreTransition=async()=>{try{const transition=JSON.parse(await readFile(transitionFile,'utf8'));await unlink(transitionFile);player.restore(transition.uid);if(!transition.paused&&player.state.trackId)player.send({type:'play'});}catch{}};

globalThis.minelinkPlaybackMode=()=>({shuffle:player.shuffle,repeat:player.repeat});

globalThis.minelinkTaskbarMetadata=()=>{if(!player.ownerId||!player.state.trackId)return {};const track=player.lookupTrack(player.ownerId,player.state.trackId);return {title:track?.title||'',artist:track?.artist||'',album:track?.album||''};};
let taskbarArtFile='',artworkRequest;
globalThis.minelinkTaskbarArtwork=async()=>{
 const uid=player.ownerId,id=player.state.trackId;
 if(!uid||!id)return '';
 const track=player.lookupTrack(uid,id);
 if(!track)return '';
 if(!track.online){
  const result=await trackCover(uid,track,{small:true});
  if(player.ownerId!==uid||player.state.trackId!==id)return '';
  return result?.file||'';
 }
 if(artworkRequest?.uid===uid&&artworkRequest.id===id)return artworkRequest.promise;
 const request={uid,id};
 artworkRequest=request;
 request.promise=(async()=>{
  const image=await online.image(uid,id);
  if(artworkRequest!==request||player.ownerId!==uid||player.state.trackId!==id)return '';
  const extension={'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp'}[image.type]||'.img';
  const file=path.join(dataRoot,'temp','taskbar-art-'+id+extension);
  await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file,image.bytes);
  if(artworkRequest!==request){await unlink(file).catch(()=>{});return '';}
  const previous=taskbarArtFile;taskbarArtFile=file;
  if(previous&&previous!==file)await unlink(previous).catch(()=>{});
  return file;
 })().catch(error=>{if(artworkRequest===request)artworkRequest=null;throw error;});
 return request.promise;
};
