import {DownloadHistory} from '../lib/download-history.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,readdir,mkdir,writeFile,readFile,stat} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {OnlineMusic,safeFilename,publicUrl} from '../lib/online-music.mjs';
import sharp from 'sharp';
import {batchDownloads} from '../lib/batch-downloads.mjs';
import {coverCache} from '../lib/cover-cache.mjs';
import {localArtwork} from '../lib/local-artwork.mjs';
async function fixture(run,{bad=false}={}){const folder=await mkdtemp(path.join(os.tmpdir(),'minelink-online-')),db=new DatabaseSync(':memory:');db.exec("CREATE TABLE tracks(id TEXT,user_id TEXT,hash TEXT,ext TEXT,title TEXT,artist TEXT,album TEXT,original TEXT,bytes INTEGER,created INTEGER,local_path TEXT,artist_key TEXT)");let calls=0;
 const service=new OnlineMusic({db,root:process.cwd(),dataRoot:folder,origin:'http://127.0.0.1:4491',chooseFolder:async()=>folder,fetcher:async(url,options)=>{calls++;if(url.includes('/api/search/'))return Response.json({result:{songs:[{id:123,name:'测试歌曲',artists:[{name:'歌手'}],album:{name:'专辑'},duration:6000}]}});if(url.includes('/api/song/detail'))return Response.json({songs:[]});if(url.includes('resolve-url'))return Response.json({code:0,data:{url:'https://audio.example/song.mp3',format:'mp3'}});if(url.includes('audio.example'))return new Response(bad?'not audio':Buffer.from('ID3\x00sample-audio'),{headers:{'content-type':bad?'text/html':'audio/mpeg','content-length':bad?'9':'16'}});throw Error('Unexpected request');}});
 const previousDownloadFolder=process.env.MINELINK_DOWNLOAD_DIR;
 process.env.MINELINK_DOWNLOAD_DIR=folder;
 try{await run({service,db,folder,calls:()=>calls});}finally{
  if(previousDownloadFolder===undefined)delete process.env.MINELINK_DOWNLOAD_DIR;
  else process.env.MINELINK_DOWNLOAD_DIR=previousDownloadFolder;
  service.close();db.close();await rm(folder,{recursive:true,force:true});
 }}
test('a playlist download stores distinct song covers and retries a late image by its song ID',()=>fixture(async({service,db,folder})=>{
 db.exec(`ALTER TABLE tracks ADD COLUMN cover TEXT NOT NULL DEFAULT '';
  ALTER TABLE tracks ADD COLUMN cover_origin TEXT NOT NULL DEFAULT '';
  ALTER TABLE tracks ADD COLUMN lyrics TEXT NOT NULL DEFAULT '';
  CREATE TABLE local_artwork(track_id TEXT PRIMARY KEY,fingerprint TEXT,source TEXT,detail TEXT);`);
 await Promise.all(['covers','temp'].map(name=>mkdir(path.join(folder,name),{recursive:true})));
 const cache=coverCache(path.join(folder,'covers'));
 const find=db.prepare('SELECT * FROM tracks WHERE id=?');
 const image=colour=>sharp({create:{width:120,height:120,channels:3,background:colour}}).png().toBuffer();
 const files={one:await image('#006633'),two:await image('#995511'),playlist:await image('#9819c2')};
 const urls=[];
 let online=true,secondAvailable=false,now=10000;
 const requested=async url=>{
  if(url.includes('audio.example')){
   const id=new URL(url).pathname.slice(1);
   return new Response(Buffer.from('ID3 audio recording '+id),{headers:{'content-type':'audio/mpeg'}});
  }
  const id=new URL(url).pathname.slice(1);
  urls.push(id);
  if(!online||id==='two'&&!secondAvailable)return new Response(null,{status:503});
  return new Response(files[id],{headers:{'content-type':'image/png'}});
 };
 const source=async track=>({file:track.local_path,info:await stat(track.local_path)});
 const artwork=localArtwork({db,cache,source,downloadFolder:()=>folder,read:async()=>({artFailure:'no-embedded'}),onlineCover:track=>service.downloadedArtwork(track),now:()=>now});
 service.resolveArtwork=artwork.resolve;
 service.fetcher=requested;
 service.resolve=async(uid,id)=>({url:'https://audio.example/'+id,format:'mp3',lyrics:'[00:00]a'});
 service.setPreferences('alice',{saveLyrics:false,saveCoverFile:false});
 service.remember('alice',['one','two'].map(id=>({id,rid:id,source:'kg',title:id,artist:'Performer '+id,album:'Album '+id,image:'https://images.example/'+id})));
 const batch=batchDownloads({online:service,loadPage:async()=>({tracks:['one','two'].map(id=>service.get('alice',id)),more:false}),playlists:{reusable:async()=>null,place(){}},createPlaylist:()=> 'target'});
 batch.start('alice',{collection:{kind:'playlist',source:'kg',id:'list'},engine:'legacy',format:'auto',level:'standard',playlistName:'Playlist'});
 for(let i=0;i<150&&batch.get('alice').state==='running';i++)await new Promise(r=>setTimeout(r,20));
 const status=batch.get('alice');
 assert.deepEqual(status.results.map(row=>row.state),['done','done']);
 const [one,two]=status.results.map(row=>find.get(row.trackId));
 assert.ok(one.cover);
 assert.equal(two.cover,'');
 assert.deepEqual(urls,['one','two']);
 secondAvailable=true;now+=16000;
 const recovered=await artwork.resolve(two);
 assert.equal(recovered.status,'online');
 assert.ok(recovered.track.cover&&recovered.track.cover!==one.cover);
 assert.deepEqual(urls,['one','two','two']);
 online=false;
 const fresh=localArtwork({db,cache,source,downloadFolder:()=>folder,onlineCover:track=>service.downloadedArtwork(track),now:()=>now});
 for(const track of [one,recovered.track])assert.equal((await fresh.resolve(track)).track.cover,track.cover);
 assert.deepEqual(urls,['one','two','two']);
}));

test('retired legacy resolution only falls back to musicdl after the user selects musicdl',()=>fixture(async({service,folder})=>{
 const original=service.fetcher;
 let retired=0,verified=0,resolved=0,customAttempts=0;
 service.fetcher=async(url,options)=>{
  if(url.includes('resolve-url')){retired++;return Response.json({code:'APP_UPGRADE_REQUIRED'});}
  return original(url,options);
 };
 service.custom={
  list:()=>[],
  engines:()=>Array.from({length:4},(_,i)=>({id:'custom-'+String(i).padStart(36,'a')})),
  supports:()=>true,
  choices:()=>({choices:[{level:'128k'}]}),
  resolve:async()=>{customAttempts++;throw Error('source offline');}
 };
 service.musicdl={available:()=>true,supports:track=>track.source==='wy',
  resolve:async()=>{resolved++;return {url:'https://audio.example/song.mp3',format:'mp3'};},
  verify:async()=>{verified++;return {actualDuration:6,actualFormat:'mp3'};}
 };
 await service.selectFolder('alice');
 const track=(await service.search('alice','wy','测试')).tracks[0];
 await assert.rejects(service.resolve('alice',track.id),/所选音质/);
 assert.equal(resolved,0);assert.equal(customAttempts,3);
 const failed=await settle(service,service.download('alice',track.id).id);
 assert.equal(failed.state,'error');assert.equal(resolved,0);
 service.setPreferences('alice',{engine:'musicdl'});
 const results=await Promise.all([service.resolve('alice',track.id),service.resolve('alice',track.id,true)]);
 assert.ok(results.every(result=>result.fallbackEngine==='musicdl'));
 assert.equal(resolved,1);
 const done=await settle(service,service.download('alice',track.id,{engine:'musicdl'}).id);
 assert.equal(done.state,'done',done.error);
 assert.equal(verified,1);assert.equal(retired,1);
 assert.equal(path.dirname(done.path),folder);
}));
test('one imported source serves multiple tracks per catalog despite a blocked resolver and another slow source',()=>fixture(async({service})=>{
 const original=service.fetcher;
 let legacyRequests=0,aborted=0;
 service.fetcher=(url,options)=>{
  if(url.includes('resolve-url')){legacyRequests++;return Response.json({}, {status:451});}
  return original(url,options);
 };
 const slow='custom-10000000-0000-0000-0000-000000000000';
 const working='custom-20000000-0000-0000-0000-000000000000';
 const seen=[];
 service.custom={
  list:()=>[],engines:()=>[{id:slow},{id:working}],supports:()=>true,
  choices:()=>({choices:[{level:'128k'}]}),
  resolve:async(uid,id,track,quality,{signal})=>{
   if(id===slow)return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted++;reject(signal.reason);},{once:true}));
   seen.push([track.source,track.rid]);
   return {url:'https://audio.example/song.mp3',format:'mp3',engineName:'Multi-platform'};
  },
  fetchMedia:original,
  verify:async()=>({actualDuration:6,actualFormat:'mp3'}),
 };
 await service.selectFolder('alice');
 for(const source of ['wy','kg','tx']){
  for(const rid of ['first','second']){
   const id=source+'-'+rid;
   service.remember('alice',[{id,source,rid,title:id,artist:'Artist',album:'',duration:6}]);
   assert.equal((await service.resolve('alice',id)).fallbackEngine,working);
   const job=await settle(service,service.download('alice',id).id);
   assert.equal(job.state,'done',job.error);
  }
 }
 assert.equal(legacyRequests,3);
 assert.deepEqual(seen,['wy','kg','tx'].flatMap(source=>['first','second'].map(rid=>[source,rid])));
 assert.equal(aborted,6);
}));
test('a failed musicdl download can be retried with the original engine without changing the first job',()=>fixture(async({service,db})=>{
 await service.selectFolder('alice');const track=(await service.search('alice','wy','测试')).tracks[0];
 service.musicdl={available:()=>true,supports:()=>true,resolve:async()=>{throw Error('musicdl unavailable');}};
 service.setPreferences('alice',{engine:'musicdl'});assert.equal(service.preferences('bob').engine,'legacy');
 const failed=service.download('alice',track.id);for(let n=0;n<100&&service.jobs.get(failed.id).state==='running';n++)await new Promise(r=>setTimeout(r,10));
 assert.equal(service.jobs.get(failed.id).state,'error');assert.equal(service.jobs.get(failed.id).engine,'musicdl');
 service.setPreferences('alice',{engine:'legacy'});const retry=service.download('alice',track.id);for(let n=0;n<100&&service.jobs.get(retry.id).state==='running';n++)await new Promise(r=>setTimeout(r,10));
 assert.equal(service.jobs.get(retry.id).state,'done');assert.equal(service.jobs.get(retry.id).engine,'legacy');assert.equal(service.jobs.get(failed.id).state,'error');assert.equal(db.prepare('SELECT count(*) AS n FROM tracks').get().n,1);
}));
test('online catalog stays separate, preserves favorite state, detects local matches and isolates accounts',()=>fixture(async({service,db})=>{const a=(await service.search('alice','wy','测试')).tracks[0];assert.equal(db.prepare('SELECT count(*) AS n FROM tracks').get().n,0);assert.equal(service.get('bob',a.id),null);service.favorite('alice',a.id);assert.equal((await service.search('alice','wy','测试')).tracks[0].favorite,true);assert.equal(service.favorites('bob').length,0);db.prepare('INSERT INTO tracks(id,user_id,title,artist) VALUES(?,?,?,?)').run('local','alice','测试歌曲','歌手');assert.equal((await service.search('alice','wy','测试')).tracks[0].downloadedId,'local');assert.notEqual(service.signature('alice',a.id),service.signature('bob',a.id));}));
test('download streams into the selected folder and then becomes a local song',()=>fixture(async({service,folder,db})=>{await service.selectFolder('alice');const track=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',track.id);await assert.rejects(async()=>service.download('alice',track.id),/等待/);for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));const result=service.jobs.get(job.id);assert.equal(result.state,'done',result.error);assert.equal(path.dirname(result.path),folder);assert.equal(db.prepare('SELECT count(*) AS n FROM tracks').get().n,1);assert.equal(service.get('alice',track.id).downloadedId,result.trackId);assert.ok((await readdir(folder)).every(n=>!n.endsWith('.part')));}));
test('a failed download never enters the local library',()=>fixture(async({service,db,folder})=>{await service.selectFolder('alice');const track=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',track.id);for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));assert.equal(service.jobs.get(job.id).state,'error');assert.equal(db.prepare('SELECT count(*) AS n FROM tracks').get().n,0);assert.deepEqual(await readdir(folder),[]);},{bad:true}));
test('media URLs and download filenames cannot select local services or escape the folder',()=>{for(const url of ['file:///C:/Windows/test','http://127.0.0.1/private','http://192.168.1.1','http://[::1]/','https://user:pass@example.com'])assert.throws(()=>publicUrl(url));assert.equal(publicUrl('https://audio.example/song.mp3'),'https://audio.example/song.mp3');assert.ok(!/[\\/<>:?*]/.test(safeFilename('../../song','artist')));});
test('download prompt preferences and cache paths are account isolated, cancellation preserves paths',()=>fixture(async({service,folder})=>{assert.equal(service.preferences('alice').askDownload,true);service.setPreferences('alice',{askDownload:false});assert.equal(service.preferences('alice').askDownload,false);assert.equal(service.preferences('bob').askDownload,true);await service.selectLocation('alice','cache');assert.equal(service.preferences('alice').cacheFolder,folder);service.chooseFolder=async()=>null;assert.equal((await service.selectLocation('alice')).cancelled,true);assert.equal(service.preferences('alice').cacheFolder,folder);}));
test('download grouping and naming settings affect the real destination',()=>fixture(async({service,folder})=>{await service.selectFolder('alice');service.setPreferences('alice',{group:'album',naming:'title',saveLyrics:false,concurrency:2});const track=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',track.id);for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));const result=service.jobs.get(job.id);assert.equal(result.state,'done',result.error);assert.equal(path.basename(result.path),'测试歌曲.mp3');assert.equal(path.dirname(result.path),path.join(folder,'专辑'));assert.equal(service.preferences('alice').concurrency,2);assert.equal(service.preferences('bob').concurrency,1);}));

test('catalog refresh preserves fetched lyrics and artwork enrichment',()=>fixture(async({service})=>{const t=(await service.search('alice','wy','测试')).tracks[0];service.remember('alice',[{...t,lyrics:'[00:01.00]已获取歌词',image:'https://cover.example/art.jpg'}]);service.remember('alice',[{...t,hasLyrics:false,image:''}]);assert.equal(service.get('alice',t.id).lyrics,'[00:01.00]已获取歌词');assert.equal(service.get('alice',t.id).image,'https://cover.example/art.jpg');}));
test('choosing a download directory is shared across entry points, explicit always-ask still wins',()=>fixture(async({service,folder})=>{assert.equal(service.preferences('alice').askDownload,true);await service.selectLocation('alice');assert.equal(service.preferences('alice').askDownload,false);assert.equal(service.folder('alice'),folder);service.setPreferences('alice',{askDownload:true});assert.equal(service.preferences('alice').askDownload,true);assert.equal(service.preferences('bob').askDownload,true);}));
test('download records its own exported lyric sidecar in the chosen directory',()=>fixture(async({service,db,folder})=>{db.exec("ALTER TABLE tracks ADD COLUMN cover TEXT;ALTER TABLE tracks ADD COLUMN lyrics TEXT");service.saveCover=async()=>'';service.image=async()=>({bytes:Buffer.from('image')});service.lyrics=async()=>'[00:01.00]测试歌词';await service.selectFolder('alice');const t=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',t.id);for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));const result=service.jobs.get(job.id);assert.equal(result.state,'done',result.error);const sidecar=db.prepare('SELECT * FROM download_sidecars WHERE user_id=? AND track_id=?').get('alice',result.trackId);assert.ok(sidecar);assert.equal(path.dirname(sidecar.path),folder);assert.match(sidecar.hash,/^[a-f0-9]{64}$/);}));

test('real audio, lyric, artwork and temporary writes follow distinct configured directories',()=>fixture(async({service,db,folder})=>{db.exec("ALTER TABLE tracks ADD COLUMN cover TEXT;ALTER TABLE tracks ADD COLUMN lyrics TEXT");for(const name of ['music','lyrics','cache'])await mkdir(path.join(folder,name));for(const [kind,name]of [['download','music'],['lyrics','lyrics'],['cache','cache']]){service.chooseFolder=async()=>path.join(folder,name);await service.selectLocation('alice',kind);}service.saveCover=async()=>'';service.image=async()=>({bytes:Buffer.from('cover-image'),type:'image/png'});service.lyrics=async()=>'[00:01.00]测试歌词';const original=service.fetcher;service.fetcher=async(url,options)=>url.includes('audio.example')?new Response(new ReadableStream({async start(c){c.enqueue(Buffer.from('ID3'));await new Promise(r=>setTimeout(r,100));c.enqueue(Buffer.from('audio'));c.close();}}),{headers:{'content-type':'audio/mpeg'}}):original(url,options);const t=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',t.id);await new Promise(r=>setTimeout(r,30));assert.ok((await readdir(path.join(folder,'cache'))).some(n=>n.endsWith('.part')));for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));const result=service.jobs.get(job.id);assert.equal(result.state,'done',result.error);assert.equal(path.dirname(result.path),path.join(folder,'music'));assert.equal(await readFile(path.join(folder,'lyrics','歌手 - 测试歌曲.lrc'),'utf8'),'[00:01.00]测试歌词');assert.equal(await readFile(path.join(folder,'music','歌手 - 测试歌曲.png'),'utf8'),'cover-image');assert.deepEqual(await readdir(path.join(folder,'cache')),[]);assert.equal(result.files.length,3);assert.equal(db.prepare('SELECT count(*) n FROM download_sidecars').get().n,2);}));
test('cache cleanup only removes recorded inactive temporary files',()=>fixture(async({service,db,folder})=>{const stale=path.join(folder,'00000000-0000-0000-0000-000000000001.part'),active=path.join(folder,'00000000-0000-0000-0000-000000000002.part'),unrelated=path.join(folder,'song.mp3');for(const file of [stale,active,unrelated])await writeFile(file,'safe');for(const file of [stale,active])db.prepare('INSERT INTO download_temps VALUES(?,?,?)').run(file,'alice',Date.now());service.activeTemps.add(active);assert.equal((await service.clearDownloadCache('alice')).files,1);assert.equal(await readFile(active,'utf8'),'safe');assert.equal(await readFile(unrelated,'utf8'),'safe');assert.ok(!(await readdir(folder)).includes(path.basename(stale)));}));

test('disabling companion exports writes only the music file',()=>fixture(async({service,folder})=>{
 await service.selectFolder('alice');service.setPreferences('alice',{saveLyrics:false,saveCoverFile:false});
 service.image=async()=>({bytes:Buffer.from('cover'),type:'image/png'});service.lyrics=async()=>'[00:01]lyric';
 const track=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',track.id);
 for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));
 const result=service.jobs.get(job.id);assert.equal(result.state,'done',result.error);
 assert.deepEqual((await readdir(folder,{withFileTypes:true})).filter(e=>e.isFile()).map(e=>e.name),[path.basename(result.path)]);assert.equal(result.files.length,1);
}));

test('implicit lyric directory follows download folder after unrelated option edits; explicit lyric directory stays independent',()=>fixture(async({service,folder})=>{service.setPreferences('alice',{saveLyrics:true,naming:'title'});const destination=path.join(folder,'new-downloads');service.chooseFolder=async()=>destination;await service.selectLocation('alice');assert.equal(service.preferences('alice').lyricsFolder,destination);const custom=path.join(folder,'my-lyrics');service.chooseFolder=async()=>custom;await service.selectLocation('alice','lyrics');service.setPreferences('alice',{concurrency:2});service.chooseFolder=async()=>path.join(folder,'third-downloads');await service.selectLocation('alice');assert.equal(service.preferences('alice').lyricsFolder,custom);}));

test('after options are edited, changing music folder changes the actual implicit lyric export path',()=>fixture(async({service,db,folder})=>{db.exec("ALTER TABLE tracks ADD COLUMN lyrics TEXT");service.setPreferences('alice',{naming:'title',saveCoverFile:false});const destination=path.join(folder,'changed-after-settings');service.chooseFolder=async()=>destination;await service.selectLocation('alice');service.lyrics=async()=>'[00:01.00]directory verification';const track=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',track.id);for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));const result=service.jobs.get(job.id);assert.equal(result.state,'done',result.error);assert.equal(path.dirname(result.path),destination);assert.equal(await readFile(path.join(destination,'测试歌曲.lrc'),'utf8'),'[00:01.00]directory verification');}));

test('legacy implicit lyric directory is released on download-folder change, but an explicit identical directory is preserved',()=>fixture(async({service,db,folder})=>{const old=service.folder('alice');db.prepare('INSERT INTO download_layout VALUES(?,?)').run('alice',JSON.stringify({lyricsFolder:old,naming:'title'}));service.chooseFolder=async()=>folder;await service.selectLocation('alice');assert.equal(service.preferences('alice').lyricsFolder,folder);await service.selectLocation('alice','lyrics');service.setPreferences('alice',{concurrency:2});service.chooseFolder=async()=>path.join(folder,'another');await service.selectLocation('alice');assert.equal(service.preferences('alice').lyricsFolder,folder);}));
import {PassThrough} from 'node:stream';
test('expired online stream address is renewed once before response headers are committed',()=>fixture(async({service})=>{
 const resolved=[],ranges=[];service.resolve=async(u,id,force)=>{resolved.push(Boolean(force));return{url:force?'https://audio.example/fresh':'https://audio.example/expired',headers:{referer:'https://example.com'}};};
 service.fetcher=async(url,o)=>{ranges.push(o.headers.Range);return url.endsWith('expired')?new Response('',{status:403}):new Response('audio',{status:206,headers:{'content-type':'audio/mpeg','content-range':'bytes 1-5/6'}});};
 const res=new PassThrough(),headers={},chunks=[];res.setHeader=(k,v)=>headers[k]=v;res.on('data',c=>chunks.push(c));
 await service.stream({method:'GET',headers:{range:'bytes=1-'}},res,'alice','track');
 assert.deepEqual(resolved,[false,true]);assert.deepEqual(ranges,['bytes=1-','bytes=1-']);assert.equal(res.statusCode,206);assert.equal(Buffer.concat(chunks).toString(),'audio');assert.equal(headers['content-range'],'bytes 1-5/6');
}));
test('unavailable online stream does not retry indefinitely',()=>fixture(async({service})=>{
 let calls=0;service.resolve=async()=>({url:'https://audio.example/no',headers:{}});service.fetcher=async()=>{calls++;return new Response('',{status:403});};const res=new PassThrough();res.setHeader=()=>{};
 await assert.rejects(()=>service.stream({method:'GET',headers:{}},res,'a','b'),/HTTP 403/);assert.equal(calls,2);assert.equal(service.controllers.size,0);
}));

test('lossless requests verify the decoded codec before saving and never fall back to musicdl',()=>fixture(async({service})=>{
 const original=service.fetcher;
 service.fetcher=(url,options)=>url.includes('resolve-url')?Response.json({code:'APP_UPGRADE_REQUIRED'}):original(url,options);
 let levels=[],codec='aac',musicdlCalls=0;
 service.musicdl={
  available:()=>true,supportsQuality:()=>true,
  resolve:async(track,{level})=>{musicdlCalls++;levels.push(level);return {url:'https://audio.example/song.mp3',format:'flac'};},
  verify:async()=>({actualDuration:6,actualFormat:codec==='flac'?'flac':'m4a',actualCodec:codec}),
 };
 const engine='custom-'+'a'.repeat(36);
 const verify=async()=>({actualDuration:6,actualFormat:codec==='flac'?'flac':'m4a',actualCodec:codec});
 service.custom={list:()=>[],row:()=>({meta:{}}),engines:()=>[{id:engine}],supports:()=>true,
  choices:()=>({choices:[{level:'lossless'}]}),
  resolve:async(uid,id,track,quality)=>{levels.push(quality);return {url:'https://audio.example/song.mp3',format:'flac'};},
  fetchMedia:original,verify};
 await service.selectFolder('alice');
 const t=(await service.search('alice','wy','test')).tracks[0];
 const failed=await settle(service,service.download('alice',t.id,{engine,level:'lossless'}).id);
 assert.equal(failed.state,'error');
 assert.match(failed.error,/不符合所选无损档/);
 assert.equal(service.get('alice',t.id).downloadedId,null);
 codec='flac';
 const done=await settle(service,service.download('alice',t.id,{engine,level:'lossless'}).id);
 assert.equal(done.state,'done',done.error);
 assert.equal(done.audioCodec,'flac');
 assert.equal(path.extname(done.path),'.flac');
 assert.deepEqual(levels,['lossless','lossless']);
 assert.equal(musicdlCalls,0,'原下载工具失败时不得自动改用 musicdl');
}));
test('retired resolver does not remove configured download qualities on any catalog',()=>fixture(async({service})=>{
 service.legacyFailure={legacyUnavailable:true};
 service.legacyUnavailableUntil=Date.now()+60000;
 service.musicdl={available:()=>true,supports:()=>true};
 for(const source of ['kg','tx','wy']){
  service.remember('alice',[{id:source,source,rid:'123',title:source,artist:'Artist'}]);
  const {choices}=await service.downloadChoices('alice',source,'legacy');
  assert.deepEqual(choices.slice(0,3).map(choice=>choice.level),['standard','exhigh','lossless']);
  assert.equal(choices.some(choice=>choice.level==='hires'),source!=='tx');
 }
}));
test('a stale download URL is renewed at the requested quality before saving',()=>fixture(async({service})=>{
 const track=(await service.search('alice','wy','test')).tracks[0];
 await service.selectFolder('alice');
 const calls=[];
 service.resolve=async(uid,id,force,level)=>{
  calls.push({force,level});
  return {url:force?'https://audio.example/fresh':'https://audio.example/stale',format:'mp3'};
 };
 service.fetcher=async url=>{
  if(url.endsWith('/stale'))return new Response('temporarily unavailable',{headers:{'content-type':'text/html'}});
  if(url.endsWith('/fresh'))return new Response('ID3audio',{headers:{'content-type':'audio/mpeg'}});
  return Response.json({});
 };
 const job=await settle(service,service.download('alice',track.id,{level:'exhigh'}).id);
 assert.equal(job.state,'done',job.error);
 assert.deepEqual(calls,[{force:false,level:'exhigh'},{force:true,level:'exhigh'}]);
 assert.equal(await readFile(job.path,'utf8'),'ID3audio');
}));
test('new providers distinguish previews, catalog and official search; previews cannot download',()=>fixture(async({service})=>{
 const sources=await service.sources();for(const id of ['tx','mg','apple','qishui'])assert.ok(sources.some(s=>s.id===id&&s.available));
 service.fetcher=async url=>url.includes('itunes.apple.com')?Response.json({results:[{trackId:9,trackName:'Preview',artistName:'Artist',previewUrl:'https://audio.example/preview.m4a',trackTimeMillis:240000}]}):url.includes('c.y.qq.com')?Response.json({code:0,data:{song:{list:[{mid:'qq1',name:'QQ song',singer:[{name:'Singer'}],album:{mid:'album'},interval:200}]}}}):Response.json({code:'000000',songResultData:{result:[{copyrightId:'mg1',name:'Catalog',singers:[{name:'Singer'}]}]}});
 const preview=(await service.search('a','apple','test')).tracks[0];assert.equal(preview.duration,0);assert.equal(preview.playbackMode,'preview');assert.equal((await service.resolve('a',preview.id)).format,'m4a');assert.throws(()=>service.download('a',preview.id),/不支持下载/);
 const catalog=(await service.search('a','mg','test')).tracks[0];assert.equal(catalog.playbackMode,'catalog');await assert.rejects(()=>service.resolve('a',catalog.id),/播放器内可用音频/);assert.throws(()=>service.download('a',catalog.id),/不支持下载/);
 const qq=(await service.search('a','tx','test')).tracks[0];assert.equal(qq.artist,'Singer');assert.ok(qq.image.includes('album'));
}));

test('selected quality reaches resolver and does not reuse the standard playback URL',()=>fixture(async({service})=>{
 const levels=[];const original=service.fetcher;service.fetcher=async(url,options)=>{if(url.includes('resolve-url')){levels.push(JSON.parse(options.body).level);return Response.json({code:0,data:{url:'https://audio.example/'+levels.at(-1),format:levels.at(-1)==='lossless'?'flac':'mp3'}});}return original(url,options);};
 const t=(await service.search('alice','wy','test')).tracks[0];await service.resolve('alice',t.id);const high=await service.resolve('alice',t.id,false,'lossless');assert.equal(high.format,'flac');await service.resolve('alice',t.id);assert.deepEqual(levels,['standard','lossless']);const choices=await service.downloadChoices('alice',t.id);assert.ok(choices.choices.some(c=>c.level==='lossless'));
}));
test('format mismatch leaves no downloaded file or library record',()=>fixture(async({service,folder,db})=>{
 await service.selectFolder('alice');const t=(await service.search('alice','wy','test')).tracks[0];const job=service.download('alice',t.id,{level:'lossless',format:'flac'});for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));const result=service.jobs.get(job.id);assert.equal(result.state,'error');assert.match(result.error,/不符/);assert.equal(db.prepare('SELECT count(*) n FROM tracks').get().n,0);assert.deepEqual(await readdir(folder),[]);
}));
test('invalid download quality is rejected before audio transfer',()=>fixture(async({service,db})=>{
 const t=(await service.search('alice','wy','test')).tracks[0];const job=service.download('alice',t.id,{level:'unsupported',format:'auto'});for(let i=0;i<100&&service.jobs.get(job.id).state==='running';i++)await new Promise(r=>setTimeout(r,10));assert.match(service.jobs.get(job.id).error,/不支持所选音质/);assert.equal(db.prepare('SELECT count(*) n FROM tracks').get().n,0);
}));

function historyFixture(service,db,folder){db.exec('CREATE TABLE playlist_tracks(playlist_id TEXT,track_id TEXT)');return new DownloadHistory({online:service,db,dataRoot:folder});}
async function settle(service,id){await service.executions.get(id);return service.jobs.get(id);}
test('download history survives reload and deletes actual audio, separate lyrics, cover and library references',()=>fixture(async({service,db,folder})=>{
 db.exec('ALTER TABLE tracks ADD COLUMN lyrics TEXT');const history=historyFixture(service,db,folder);await mkdir(path.join(folder,'lyrics'));service.chooseFolder=async()=>path.join(folder,'lyrics');await service.selectLocation('alice','lyrics');service.setPreferences('alice',{saveCoverFile:true});service.image=async()=>({bytes:Buffer.from('cover'),type:'image/png'});service.lyrics=async()=>'[00:01]words';
 const t=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',t.id),done=await settle(service,job.id);assert.equal(done.state,'done');assert.equal(done.files.length,3);await writeFile(path.join(folder,'unrelated.mp3'),'keep');db.prepare('INSERT INTO playlist_tracks VALUES(?,?)').run('playlist',done.trackId);
 service.jobs.clear();const restored=new DownloadHistory({online:service,db,dataRoot:folder});assert.equal(restored.list('alice')[0].state,'done');assert.deepEqual(restored.list('bob'),[]);await assert.rejects(restored.remove('bob',job.id),/找不到/);
 assert.equal((await restored.remove('alice',job.id)).deletedFiles,3);for(const file of done.files)await assert.rejects(readFile(file),{code:'ENOENT'});assert.equal(await readFile(path.join(folder,'unrelated.mp3'),'utf8'),'keep');assert.equal(db.prepare('SELECT count(*) n FROM tracks').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM playlist_tracks').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM download_sidecars').get().n,0);assert.equal(service.get('alice',t.id).downloadedId,null);assert.deepEqual(restored.list('alice'),[]);
}));
test('deleting an active download aborts it and waits for temporary file cleanup',()=>fixture(async({service,db,folder})=>{
 const history=historyFixture(service,db,folder);const original=service.fetcher;let streaming=false;service.fetcher=async(url,options)=>url.includes('audio.example')?new Response(new ReadableStream({start(c){streaming=true;c.enqueue(Buffer.from('ID3'));options.signal.addEventListener('abort',()=>c.error(Error('aborted')),{once:true});}}),{headers:{'content-type':'audio/mpeg'}}):original(url,options);
 const t=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',t.id);for(let n=0;n<100&&(!streaming||!service.jobs.get(job.id).tempFiles);n++)await new Promise(r=>setTimeout(r,5));const temps=[...service.jobs.get(job.id).tempFiles];await history.remove('alice',job.id);assert.equal(service.executions.size,0);assert.equal(db.prepare('SELECT count(*) n FROM download_temps').get().n,0);for(const file of temps)await assert.rejects(readFile(file),{code:'ENOENT'});assert.equal(db.prepare('SELECT count(*) n FROM tracks').get().n,0);assert.deepEqual(history.list('alice'),[]);
}));
test('failed and interrupted history can be removed, while shared or modified files retain their records',()=>fixture(async({service,db,folder})=>{
 const history=historyFixture(service,db,folder);const t=(await service.search('alice','wy','测试')).tracks[0];const job=service.download('alice',t.id),done=await settle(service,job.id);const original=await readFile(done.path);await writeFile(done.path,'changed');await assert.rejects(history.remove('alice',job.id),/修改/);assert.equal(history.list('alice').length,1);await writeFile(done.path,original);
 db.prepare('INSERT INTO tracks(id,user_id,local_path) VALUES(?,?,?)').run('shared','bob',done.path);await assert.rejects(history.remove('alice',job.id),/共用/);assert.equal(await readFile(done.path,'utf8'),original.toString());db.prepare('DELETE FROM tracks WHERE id=?').run('shared');await history.remove('alice',job.id);
 const stale={id:'10000000-0000-0000-0000-000000000000',uid:'alice',state:'running',created:1,title:'interrupted'};history.save(stale);service.jobs.clear();const restored=new DownloadHistory({online:service,db,dataRoot:folder});assert.equal(restored.list('alice')[0].state,'error');await restored.remove('alice',stale.id);assert.deepEqual(restored.list('alice'),[]);
}));

test('Qishui public songs fetch lyrics and downloaded audio keeps full timing, including concurrent preview requests',()=>fixture(async({service,db,folder})=>{db.exec('ALTER TABLE tracks ADD COLUMN lyrics TEXT');const track={id:'online-qishui-lyrics',rid:'123456',source:'qishui',title:'歌词测试',artist:'歌手',album:'专辑',playbackMode:'preview'};service.remember('alice',[track]);service.publicCatalogs={lyrics:async()=>{await new Promise(r=>setTimeout(r,5));return {lyrics:'[00:32.000]真实歌词',lyricOffset:30};}};const [play,full]=await Promise.all([service.lyrics('alice',track.id),service.lyrics('alice',track.id,{full:true})]);assert.match(play,/offset:-30000/);assert.equal(full,'[00:32.000]真实歌词');service.musicdl={available:()=>true,supports:()=>true,resolve:async()=>({url:'https://audio.example/song.mp3',format:'mp3'}),verify:async()=>({actualDuration:60,actualFormat:'mp3'})};const job=service.download('alice',track.id,{engine:'musicdl'}),done=await settle(service,job.id);assert.equal(done.state,'done',done.error);assert.equal(db.prepare('SELECT lyrics FROM tracks WHERE id=?').get(done.trackId).lyrics,full);assert.equal(await readFile(done.files.find(f=>f.endsWith('.lrc')),'utf8'),full);await db.prepare('UPDATE tracks SET lyrics=? WHERE id=?').run('',done.trackId);const local=db.prepare('SELECT * FROM tracks WHERE id=?').get(done.trackId);assert.equal(await service.recoverLocalLyrics('alice',local),full);}));

test('later recognition fills a completed local download, exports owned lyrics and preserves manual replacements',()=>fixture(async({service,db,folder})=>{db.exec('ALTER TABLE tracks ADD COLUMN lyrics TEXT');const history=historyFixture(service,db,folder);const t=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',t.id),done=await settle(service,job.id);assert.equal(done.state,'done');service.remember('alice',[{...t,source:'qishui',mediaKind:'video',playbackMode:'public'}]);const text='[00:01.000]这是识别文字';await service.saveRecognisedLyrics('alice',{id:t.id},text);assert.equal(db.prepare('SELECT lyrics FROM tracks WHERE id=?').get(done.trackId).lyrics,text);const file=done.files.find(f=>f.endsWith('.lrc'));assert.equal(await readFile(file,'utf8'),text);assert.ok(done.ownedFiles.some(f=>f.path===file));assert.equal(service.get('alice',t.id).lyricSource,'recognition');await writeFile(file,'manual');await service.saveRecognisedLyrics('alice',{id:t.id},'[00:02.000]新识别结果');assert.equal(await readFile(file,'utf8'),'manual');assert.equal(history.list('alice').length,1);}));


test('bulk clear only removes history and preserves audio, lyrics, cover, library and other accounts across restart',()=>fixture(async({service,db,folder})=>{
 db.exec('ALTER TABLE tracks ADD COLUMN lyrics TEXT');const history=historyFixture(service,db,folder);service.image=async()=>({bytes:Buffer.from('cover'),type:'image/png'});service.lyrics=async()=>'[00:01]words';service.setPreferences('alice',{saveCoverFile:true});const t=(await service.search('alice','wy','测试')).tracks[0],done=await settle(service,service.download('alice',t.id).id);assert.equal(done.files.length,3);const before=await Promise.all(done.files.map(f=>readFile(f)));await writeFile(done.path,'manual edit stays');const failed={id:'20000000-0000-0000-0000-000000000000',uid:'alice',state:'error',title:'failed',localIds:[],ownedFiles:[],created:2};service.jobs.set(failed.id,failed);history.save(failed);const other={...failed,id:'30000000-0000-0000-0000-000000000000',uid:'bob'};service.jobs.set(other.id,other);history.save(other);
 const result=await history.clear('alice');assert.equal(result.ok,true);assert.equal(result.removed,2);assert.equal(result.deletedFiles,0);assert.deepEqual(result.deletedTrackIds,[]);assert.equal(service.jobs.has(done.id),false);assert.equal(service.jobs.has(failed.id),false);assert.equal(service.jobs.has(other.id),true);assert.equal(await readFile(done.path,'utf8'),'manual edit stays');for(let i=1;i<done.files.length;i++)assert.deepEqual(await readFile(done.files[i]),before[i]);assert.equal(db.prepare('SELECT count(*) n FROM tracks').get().n,1);assert.equal(service.get('alice',t.id).downloadedId,done.trackId);history.save(done);assert.deepEqual(history.list('alice'),[]);assert.equal(history.list('bob').length,1);assert.equal(db.prepare('SELECT count(*) n FROM download_history WHERE user_id=?').get('alice').n,0);
 service.jobs.clear();const restored=new DownloadHistory({online:service,db,dataRoot:folder,importExisting:true});assert.deepEqual(restored.list('alice'),[]);assert.equal(restored.list('bob').length,1);assert.equal(await readFile(done.path,'utf8'),'manual edit stays');
}));
test('clearing an active download does not cancel it and late progress or startup adoption cannot resurrect its record',()=>fixture(async({service,db,folder})=>{
 const history=historyFixture(service,db,folder);const original=service.fetcher;let streaming=false,finish,aborted=false;service.fetcher=async(url,options)=>url.includes('audio.example')?new Response(new ReadableStream({start(c){streaming=true;c.enqueue(Buffer.from('ID3 live audio'));finish=()=>c.close();options.signal.addEventListener('abort',()=>{aborted=true;c.error(Error('aborted'));},{once:true});}}),{headers:{'content-type':'audio/mpeg'}}):original(url,options);
 const t=(await service.search('alice','wy','测试')).tracks[0],job=service.download('alice',t.id);for(let n=0;n<100&&(!streaming||!service.jobs.get(job.id).tempFiles);n++)await new Promise(r=>setTimeout(r,5));const active=service.jobs.get(job.id);await history.clear('alice');assert.equal(aborted,false);assert.equal(active.state,'running');assert.equal(service.jobs.has(job.id),true);assert.deepEqual(history.list('alice'),[]);history.save(active);assert.deepEqual(history.list('alice'),[]);finish();const done=await settle(service,job.id);assert.equal(done.state,'done');assert.equal(aborted,false);assert.equal((await readFile(done.path)).toString(),'ID3 live audio');assert.deepEqual(history.list('alice'),[]);service.jobs.clear();const restored=new DownloadHistory({online:service,db,dataRoot:folder,importExisting:true});assert.deepEqual(restored.list('alice'),[]);assert.equal(db.prepare('SELECT count(*) n FROM tracks').get().n,1);
}));
test('individual delete still removes the actual owned files and local track',()=>fixture(async({service,db,folder})=>{
 const history=historyFixture(service,db,folder),t=(await service.search('alice','wy','测试')).tracks[0],done=await settle(service,service.download('alice',t.id).id);assert.equal((await history.remove('alice',done.id)).ok,true);await assert.rejects(readFile(done.path),{code:'ENOENT'});assert.equal(db.prepare('SELECT count(*) n FROM tracks').get().n,0);
}));

test('permanent deletion requires a preview and explicit second confirmation bound to the same account',()=>fixture(async({service,db,folder})=>{
 const h=historyFixture(service,db,folder),t=(await service.search('alice','wy','测试')).tracks[0],done=await settle(service,service.download('alice',t.id).id);const bytes=await readFile(done.path);await assert.rejects(h.deleteSelected('alice',{confirmPermanent:true}),/确认/);const p=h.previewDelete('alice',[done.id]);assert.equal(p.count,1);assert.ok(p.fileCount>=1);assert.deepEqual(await readFile(done.path),bytes);await assert.rejects(h.deleteSelected('alice',{token:p.token}),/确认/);await assert.rejects(h.deleteSelected('bob',{token:p.token,confirmPermanent:true}),/确认/);const r=await h.deleteSelected('alice',{token:p.token,confirmPermanent:true});assert.equal(r.ok,true);assert.equal(r.removed,1);await assert.rejects(readFile(done.path),{code:'ENOENT'});await assert.rejects(h.deleteSelected('alice',{token:p.token,confirmPermanent:true}),/确认/);
}));
test('permanent deletion only touches selected entries, and failed/shared/changed targets keep records',()=>fixture(async({service,db,folder})=>{
 const h=historyFixture(service,db,folder),t=(await service.search('alice','wy','测试')).tracks[0],done=await settle(service,service.download('alice',t.id).id);await assert.rejects(async()=>h.previewDelete('bob',[done.id]),/变化/);const original=await readFile(done.path);await writeFile(done.path,'edited');const p=h.previewDelete('alice',[done.id]);const r=await h.deleteSelected('alice',{token:p.token,confirmPermanent:true});assert.equal(r.ok,false);assert.equal(r.remaining,1);assert.match(r.failed[0].error,/修改/);assert.equal(h.list('alice').length,1);assert.equal(await readFile(done.path,'utf8'),'edited');await writeFile(done.path,original);const p2=h.previewDelete('alice',[done.id]);await h.clear('alice');const r2=await h.deleteSelected('alice',{token:p2.token,confirmPermanent:true});assert.equal(r2.ok,false);assert.deepEqual(await readFile(done.path),original);
}));
test('expired permanent-delete confirmation has no file side effects',()=>fixture(async({service,db,folder})=>{const h=historyFixture(service,db,folder),t=(await service.search('alice','wy','测试')).tracks[0],done=await settle(service,service.download('alice',t.id).id),p=h.previewDelete('alice',[done.id]);h.deleteConfirmations.get(p.token).expires=Date.now()-1;await assert.rejects(h.deleteSelected('alice',{token:p.token,confirmPermanent:true}),/过期/);assert.ok((await readFile(done.path)).length);assert.equal(h.list('alice').length,1);}));

test('clear failed history preserves completed and active downloads and every file',()=>fixture(async({service,db,folder})=>{
 const history=new DownloadHistory({db,online:service,dataRoot:folder});
 const keep=path.join(folder,'partial.mp3');await writeFile(keep,'audio');
 const jobs=[['failed','alice','error'],['partial','alice','partial'],['finished','alice','done'],['active','alice','running'],['other','bob','error']];
 for(const [id,uid,state] of jobs){const job={id,uid,state,files:[keep]};service.jobs.set(id,job);history.save(job);}
 const result=await history.clear('alice','failed');
 assert.equal(result.removed,2);
 assert.deepEqual(history.list('alice').map(j=>j.id),['finished','active']);
 assert.deepEqual(history.list('bob').map(j=>j.id),['other']);
 assert.equal(await readFile(keep,'utf8'),'audio');
 history.close();service.jobs.clear();
 const restarted=new DownloadHistory({db,online:service,dataRoot:folder});
 assert.deepEqual(restarted.list('alice').map(j=>j.id),['finished','active']);
}));

test('single download deletion prompt defaults to asking and 24-hour mode expires per account',()=>fixture(async({service,db})=>{
 assert.equal(service.preferences('alice').deletePrompt,'always');
 service.setPreferences('alice',{deletePrompt:'day'});
 const read=()=>JSON.parse(db.prepare('SELECT payload FROM download_layout WHERE user_id=?').get('alice').payload);
 const until=read().deletePromptUntil;
 assert.ok(Math.abs(until-Date.now()-86400000)<1000);
 service.setPreferences('alice',{concurrency:2});
 assert.equal(read().deletePromptUntil,until);
 const stored={...read(),deletePromptUntil:Date.now()-1000};
 db.prepare('UPDATE download_layout SET payload=? WHERE user_id=?').run(JSON.stringify(stored),'alice');
 assert.equal(service.preferences('alice').deletePrompt,'always');
 service.setPreferences('alice',{deletePrompt:'never'});
 assert.equal(service.preferences('alice').deletePrompt,'never');
 assert.equal(service.preferences('bob').deletePrompt,'always');
 service.setPreferences('alice',{deletePrompt:'always'});
 assert.equal(service.preferences('alice').deletePrompt,'always');
}));

test('playback honors the saved account or source order without changing download selection',()=>fixture(async({service})=>{
 const [track]=(await service.search('listener','wy','测试歌曲')).tracks;
 const custom='custom-1557a8ca-b4bb-4d7a-8be2-68a89f20a1a3';
 const calls=[];
 service.custom={engines:()=>[{id:custom}],supports:()=>true,choices:()=>({choices:[{level:'128k'}]}),
  resolve:async()=>{calls.push('source');return {url:'https://audio.example/source.mp3',format:'mp3'};},fetchMedia:service.fetcher};
 const old=globalThis.minelinkMusicAccountDiscovery;
 let member=true;
 globalThis.minelinkMusicAccountDiscovery=async(uid,source,action,{memberOnly})=>{
  assert.equal(uid,'listener');assert.equal(source,'wy');assert.equal(action,'playback');calls.push('account');
  return {member,signedIn:true,details:member||!memberOnly?{url:'https://audio.example/account.mp3',format:'mp3'}:undefined};
 };
 try{
  assert.match((await service.resolve('listener',track.id)).url,/account/);
  assert.deepEqual(calls.splice(0),['account']);
  member=false;
  assert.equal((await service.resolve('listener',track.id,true)).fallbackEngine,custom);
  assert.deepEqual(calls.splice(0),['account','source']);
  member=true;service.setPreferences('listener',{playbackOrder:'source-first'});
  assert.equal((await service.resolve('listener',track.id,true)).fallbackEngine,custom);
  assert.deepEqual(calls.splice(0),['source']);
  assert.equal(service.preferences('listener').engine,'legacy');
  assert.equal((await service.resolve('listener',track.id,true,'standard',{allowAccount:false})).url,'https://audio.example/song.mp3');
  assert.deepEqual(calls,[]);
 }finally{globalThis.minelinkMusicAccountDiscovery=old;}
}));

test('a batch-marked stale source is selectable again while a DNS-failed source stays blocked',()=>fixture(async({service})=>{
 const stale='custom-'+'a'.repeat(36),dead='custom-'+'b'.repeat(36);
 service.custom={engines:()=>[
  {id:stale,name:'K×H测试',status:'ready',available:true,platforms:['wy'],kind:'LX'},
  {id:dead,name:'星海音乐源',status:'ready',available:true,platforms:['wy'],kind:'LX'},
 ]};
 service.healthStore=()=>({get:async id=>id===dead?{status:'disabled',reason:'域名无法解析（DNS 失效）：yy.zddyr.top',failures:99}:{status:'disabled',reason:'未通过实测（脚本接口失效或只返回试听片段），已停用',failures:99}});
 const rows=await service.enginesWithHealth('alice');
 const staleRow=rows.find(row=>row.id===stale),deadRow=rows.find(row=>row.id===dead);
 assert.equal(staleRow.available,true);assert.equal(staleRow.healthStatus,'unknown');assert.equal(staleRow.staleHealth,true);
 assert.equal(deadRow.available,false);assert.equal(deadRow.healthStatus,'disabled');
}));

test('discovery sources only list self-searching sources, never imported LX scripts',()=>fixture(async({service})=>{
 const lx='custom-'+'1'.repeat(36),plugin='custom-'+'2'.repeat(36);
 service.custom={
  list:()=>[
   {id:lx,name:'墨澜聚合音源',kind:'LX',platforms:['wy','kw'],status:'ready',usable:true},
   {id:plugin,name:'bilibili',kind:'MusicFree',platforms:['bilibili'],status:'ready',usable:true},
  ],
  engines:()=>[],
 };
 service.musicdl={available:()=>true};
 const list=await service.sources('alice');
 const custom=list.filter(s=>s.id.startsWith('custom-'));
 assert.deepEqual(custom.map(s=>s.name),[]);
 assert.equal(list.some(s=>s.id==='qingting'),false);
 assert.equal(list.some(s=>s.id==='lx'),true);
 assert.equal(list[list.length-1].id,'musicdl');
 assert.equal(list[0].id,'kg');
}));
test('an imported LX source searches through the platforms it supports',()=>fixture(async({service})=>{
 const lx='custom-'+'5'.repeat(36);
 const original=service.fetcher;
 service.fetcher=(url,options)=>url.includes('search.kuwo.cn')?Response.json({abslist:[{MUSICRID:'MUSIC_456',NAME:'测试歌曲',ARTIST:'歌手',ALBUM:'专辑',DURATION:'100'}]}):original(url,options);
 service.custom={
  list:()=>[{id:lx,name:'墨澜聚合音源',kind:'LX',platforms:['wy','kw'],status:'ready',usable:true}],
  row:(uid,id)=>({id,name:'墨澜聚合音源',meta:{kind:'LX',name:'墨澜聚合音源',platforms:['wy','kw']}}),
  engines:()=>[],
 };
 const result=await service.search('alice',lx,'晴天');
 assert.equal(result.tracks.length,2);
 assert.deepEqual([...new Set(result.tracks.map(t=>t.source))].sort(),['kw','wy']);
 assert.deepEqual(result.searchSources,['wy','kw']);
 assert.match(result.notice,/通过它支持的平台搜索/);
}));
