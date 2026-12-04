import {test} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {parseLyrics} from '../lib/lyrics.mjs';
import {findSidecar,fileDigest,keepsTimedLines,localLyricResolver} from '../lib/local-lyrics.mjs';
import {alignCatalogLyrics,matchCatalogLyrics,matchLocalRecordingLyrics} from '../lib/online-lyrics.mjs';

const createKrc=text=>{
 const key=[0x40,0x47,0x61,0x77,0x5e,0x32,0x74,0x47,0x51,0x36,0x31,0x2d,0xce,0xd2,0x6e,0x69];
 const body=deflateSync(text);
 for(let i=0;i<body.length;i++)body[i]^=key[i%key.length];
 return Buffer.concat([Buffer.from('krc1'),body]);
};
const krc=createKrc('[ti:歌曲]\r\n[ar:歌手]\r\n[offset:50]\r\n[3100,3130]<0,1280,0>唱<2990,140,0>完');

test('a paired KRC preserves the written start, sustain and silent interval',async()=>{
 const folder=await mkdtemp(path.join(tmpdir(),'earloom-krc-'));
 const audio=path.join(folder,'02. 歌手 - 歌曲.mp3');
 await writeFile(audio,'recording');
 await writeFile(path.join(folder,'歌手-歌曲.KRC'),krc);
 const found=await findSidecar(audio,{title:'歌曲',artist:'歌手'});
 const [first,last]=parseLyrics(found.text)[0].words;
 assert.equal(found.wordCount,1);
 assert.ok(Math.abs(first.time-3.15)<1e-8);
 assert.ok(Math.abs(first.end-4.43)<1e-8);
 assert.ok(Math.abs(last.time-6.14)<1e-8);
});

test('a title-only sibling is ambiguous beside another arrangement',async()=>{
 const folder=await mkdtemp(path.join(tmpdir(),'earloom-versions-'));
 const audio=path.join(folder,'歌手 - 歌曲.mp3');
 await writeFile(audio,'studio');
 await writeFile(path.join(folder,'歌手 - 歌曲 (Live).mp3'),'live');
 await writeFile(path.join(folder,'歌曲.lrc'),'[00:06.000]版本待确认');
 assert.equal((await findSidecar(audio,{title:'歌曲',artist:'歌手'})).status,'ambiguous');
 await writeFile(path.join(folder,'歌手 - 歌曲.lrc'),'[00:13.000]录音室版');
 const found=await findSidecar(audio,{title:'歌曲',artist:'歌手'});
 assert.match(found.text,/录音室版/);
});

test('a late sidecar invalidates a miss, refreshes and preserves a later manual choice',async()=>{
 const folder=await mkdtemp(path.join(tmpdir(),'earloom-late-lyric-'));
 const original=path.join(folder,'song.mp3');
 await writeFile(original,'sample recording');
 const hash=await fileDigest(original),db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE tracks(id,user_id,title,artist,album,original,bytes,ext,hash,lyrics,lyric_source,lyric_path,local_path,import_path);
          CREATE TABLE local_lyric_matches(track_id PRIMARY KEY,lyric_digest,payload)`);
 db.prepare('INSERT INTO tracks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
   .run('t','u','歌曲','歌手','','song.mp3',16,'.mp3',hash,'','','',original,'');
 const get=()=>db.prepare('SELECT * FROM tracks').get();
 let queries=0;
 const resolve=localLyricResolver({db,dataRoot:folder,downloadFolder:()=>folder,json:async()=>{queries++;return {};}});
 assert.equal((await resolve(get())).status,'unverified');
 const sibling=path.join(folder,'song.lrc');
 await writeFile(sibling,'[00:12.00]补放');
 assert.equal((await resolve(get())).status,'sidecar');
 await writeFile(sibling,'[00:13.00]更新');
 assert.match((await resolve(get())).track.lyrics,/更新/);
 db.exec("UPDATE tracks SET lyrics='[00:03.000]手动',lyric_source='manual'");
 assert.equal((await resolve(get(),{retry:true})).track.lyrics,'[00:03.000]手动');
 assert.equal(queries,1);
 db.close();
});

test('a matching title and duration do not establish recording identity',async()=>{
 const track={title:'歌曲',artist:'歌手'};
 const rows=[{SongName:'歌曲',SingerName:'歌手',Duration:231,FileHash:'another',SQFileHash:'exact'}];
 const json=async input=>{
   const url=new URL(input);
   if(url.pathname.includes('song_search'))return {data:{lists:rows}};
   if(url.pathname==='/search')return {candidates:[
     {id:'wrong',song:'歌曲',singer:'其他歌手',duration:231000},
     {id:'right',song:'歌曲',singer:'歌手',duration:231000}
   ]};
   assert.equal(url.searchParams.get('id'),'right');
   return {content:krc.toString('base64')};
 };
 assert.equal(await matchLocalRecordingLyrics(track,'absent',json),null);
 assert.equal((await matchLocalRecordingLyrics(track,'exact',json)).id,'right');
});

test('online augmentation preserves the existing word intervals and verifies both halves',()=>{
 const local=parseLyrics('[00:03]<00:03.020>甲<00:03.450>\n[00:08]乙\n[00:13]丙\n[00:30]丁');
 const candidate=parseLyrics('[00:03.100]<00:03.100>甲<00:03.500>\n[00:08.030]<00:08.030>乙<00:08.840>\n[00:13.060]<00:13.060>丙<00:13.420>\n[00:29.950]<00:29.950>丁<00:30.480>');
 const result=alignCatalogLyrics(local,candidate,'配套数据',{maxDelta:.65,checkSections:true});
 assert.equal(result.alignedLines,3);
 assert.equal(result.retainedLines,1);
 assert.ok(keepsTimedLines(local,result.lines));
 assert.deepEqual(result.lines[0].words,local[0].words);
 assert.equal(alignCatalogLyrics(local,[...candidate.slice(0,3),{...candidate[3],time:31.5}],'候选',{maxDelta:.65,checkSections:true}),null);
});

test('fixed offsets must agree across the song before applying them to all words',()=>{
 const local=Array.from({length:12},(_,i)=>({time:10+i*7,text:'核对多个真实录音段落'+i}));
 const candidate=local.map(l=>({...l,time:l.time+.51,words:[{text:l.text,time:l.time+.53,end:l.time+1.9}]}));
 const check={maxDelta:.3,checkSections:true,allowOffset:true};
 const matched=alignCatalogLyrics(local,candidate,'fixture',check);
 assert.ok(Math.abs(matched.recordingOffset+.51)<1e-8);
 assert.ok(Math.abs(matched.lines[8].words[0].end-candidate[8].words[0].end+.51)<1e-8);
 assert.equal(alignCatalogLyrics(local,candidate.map((l,i)=>({...l,time:l.time+i*.13})), 'fixture',check),null);
});

test('catalog matching continues past a different KRC timeline for the same title',async()=>{
 const text=['这是第一行','这是第二行','这是第三行','这是第四行'];
 const local=text.map((line,i)=>({time:2+i*5,text:line}));
 const track={title:'歌曲',artist:'歌手',album:'录音室'};
 const json=async input=>{
  const url=new URL(input);
  if(url.pathname.includes('song_search'))return {data:{lists:[{SongName:track.title,SingerName:track.artist,AlbumName:track.album,Duration:40,FileHash:'audio'}]}};
  if(url.pathname==='/search')return {candidates:['old','right'].map(id=>({id,song:track.title,singer:track.artist,duration:40000}))};
  const shift=url.searchParams.get('id')==='old'?2400:0;
  return {content:createKrc(local.map(l=>'['+(l.time*1000+shift)+',1000]<0,500,0>'+l.text).join('\n')).toString('base64')};
 };
 const evidence=[];
 const result=await matchCatalogLyrics(track,40,json,undefined,{lines:local,maxDelta:.4,checkSections:true,onEvidence:e=>evidence.push(e)});
 assert.equal(result.recording.lyricId,'right');
 assert.deepEqual(evidence.map(e=>[e.lyricId,e.matched]),[['old',false],['right',true]]);
});
