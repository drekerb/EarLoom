import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {AppleCatalog,appleUrl,parseApplePage} from '../lib/apple-catalog.mjs';
import {AppleDownloads} from '../lib/apple-downloads.mjs';
import {OnlinePlaylists} from '../lib/online-playlists.mjs';
import {OnlineAlbums} from '../lib/online-albums.mjs';
const id='pl.abc123';
const item=(kind,id,title='歌名')=>({title,subtitleLinks:[{title:'歌手'}],artwork:{dictionary:{url:'https://is1-ssl.mzstatic.com/image/thumb/x/{w}x{h}{c}.{f}'}},contentDescriptor:{kind,identifiers:{storeAdamID:id},url:`https://music.apple.com/cn/${kind==='song'?'song':kind}/item/${id}`}});
const html=sections=>'<script type="application/json" id="serialized-server-data">'+JSON.stringify({data:[{data:{sections}}]})+'</script>';
test('dedicated Apple song results provide the artist rather than the top-result category label',async()=>{const top={...item('song','1'),subtitle:'歌曲 · 歌手',subtitleLinks:null};const actual=item('song','1');const c=new AppleCatalog({fetcher:async()=>new Response(html([{itemKind:'topSearchLockup',items:[top]},{itemKind:'trackLockup',items:[actual]}]))});const r=await c.search('song','test');assert.equal(r.values.length,1);assert.equal(r.values[0].artist,'歌手');});
test('Apple search separates kinds, deduplicates, paginates available results and never claims full playback',async()=>{let calls=0;const c=new AppleCatalog({fetcher:async()=>{calls++;return new Response(html([{items:[item('playlist',id),item('playlist',id),...Array.from({length:22},(_,i)=>item('song',String(i+1))),item('album','99')]}]));}});const a=await c.search('song','test',1),b=await c.search('song','test',2);assert.equal(a.values.length,20);assert.equal(b.values.length,2);assert.equal(b.more,false);assert.equal(a.values[0].playbackMode,'catalog');assert.equal(a.values[0].downloadProvider,'apple');assert.equal((await c.search('playlist','test')).values.length,1);assert.equal((await c.search('album','test')).values[0].id,'99');assert.equal(calls,1);assert.equal(a.values[0].image.includes('{'),false);});
test('Apple playlist IDs reach the existing services and album details retain all visible tracks',async()=>{const header=item('playlist',id,'歌单');header.trackCount=65;const songs=Array.from({length:65},(_,i)=>item('song',String(i+1)));const c=new AppleCatalog({fetcher:async url=>new Response(html([{itemKind:'containerDetailHeaderLockup',items:[url.includes('/album/')?{...item('album','123','专辑'),trackCount:65}:header]},{itemKind:'trackLockup',items:songs}]))});const playlists=new OnlinePlaylists({apple:c});const a=await playlists.detail('apple',id,1),b=await playlists.detail('apple',id,3);assert.equal(a.tracks.length,30);assert.equal(b.tracks.length,5);assert.equal(b.more,false);assert.equal(a.playlist.count,65);const album=await new OnlineAlbums({apple:c},playlists).detail('apple','123');assert.equal(album.tracks.length,65);await assert.rejects(()=>c.detail('playlist','../data'));});
test('Apple catalog rejects foreign links and changed/missing page payloads',()=>{for(const u of ['http://music.apple.com/cn/song/x/1','https://music.apple.com.evil.test/cn/song/x/1','https://user@music.apple.com/cn/song/x/1','https://music.apple.com/cn/../../private'])assert.throws(()=>appleUrl(u));assert.throws(()=>parseApplePage('<html>error</html>'));});
test('Apple download rejects missing authorization and invalid format before creating jobs',async()=>{const base=await mkdtemp(path.join(tmpdir(),'minelink-apple-auth-'));try{const online={jobs:new Map()};const d=new AppleDownloads({root:base,dataRoot:base,online,catalog:new AppleCatalog(),localMusic:{}});d.status=async()=>({installed:true,authorized:false});await assert.rejects(()=>d.submit('u',{url:'https://music.apple.com/cn/song/item/1'}),/授权/);assert.equal(online.jobs.size,0);d.status=async()=>({installed:true,authorized:true});await assert.rejects(()=>d.submit('u',{url:'https://music.apple.com/cn/song/item/1',format:'flac'}),/原格式/);await assert.rejects(()=>d.submit('u',{url:'https://evil.test/song/1'}),/链接/);assert.equal(online.jobs.size,0);}finally{await rm(base,{recursive:true,force:true});}});
test('Apple worker completion imports successful files and reports partial collections honestly',async()=>{const base=await mkdtemp(path.join(tmpdir(),'minelink-apple-job-'));try{let imported;const online={jobs:new Map(),folder:()=>path.join(base,'saved'),preferences:()=>({saveLyrics:true,saveCoverFile:true})};const d=new AppleDownloads({root:base,dataRoot:base,online,catalog:new AppleCatalog(),localMusic:{import:async(uid,folder)=>{imported={uid,folder};return {added:1,id:'import-id'};}},spawnWorker:()=>spawn(process.execPath,['-e',`let s='';process.stdin.on('data',c=>s+=c);process.stdin.on('end',()=>{const c=JSON.parse(s);require('fs').writeFileSync(require('path').join(c.output,'Artist - Song.m4a'),'fixture');console.log('MINELINK_APPLE '+JSON.stringify({type:'progress',completed:1,total:2}));console.log('MINELINK_APPLE '+JSON.stringify({type:'finished',errors:1}));});`],{stdio:['pipe','pipe','pipe']})});d.status=async()=>({installed:true,authorized:true});const j=await d.submit('u',{url:'https://music.apple.com/cn/song/item/1'});for(let n=0;n<100&&online.jobs.get(j.id).state==='running';n++)await new Promise(r=>setTimeout(r,20));const result=online.jobs.get(j.id);assert.equal(result.state,'partial');assert.equal(result.completed,1);assert.equal(result.imported,1);assert.equal(imported.uid,'u');assert.ok(imported.folder.startsWith(path.join(base,'saved','Apple Music')));assert.equal(d.children.size,0);assert.throws(()=>d.cancel('other',j.id),/找不到/);d.close();}finally{await rm(base,{recursive:true,force:true});}});

test('Apple discovery shares a fetched snapshot and preserves a supplied playlist update date',async()=>{
 let requests=0;
 const catalog=new AppleCatalog({fetcher:async(_url,options)=>{
  assert.equal(options.cache,'no-store');
  requests++;
  return new Response(html([{items:[
   {...item('playlist',id,'歌单'),lastModifiedDate:'2025-03-02T10:00:00Z'},
   item('song',String(requests),'歌曲')
  ]}]));
 }});
 const [first,songs]=await Promise.all([catalog.home(1,true),catalog.recommendations(1,true)]);
 assert.equal(requests,1);
 assert.equal(first.checkedAt,songs.checkedAt);
 assert.equal(first.values[0].updated,'2025-03-02T10:00:00Z');
 const next=await catalog.recommendations(1,true);
 assert.equal(requests,2);
 assert.notEqual(songs.tracks[0].rid,next.tracks[0].rid);
});
