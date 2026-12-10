import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {companions,decodeLyrics} from '../public/companions.mjs';
const base='http://127.0.0.1:4458';let proc,storage,png,mp3,flac,trackId;
const file=p=>({name:p.split('/').at(-1),webkitRelativePath:p});
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const le=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
function frame(id,data){return Buffer.concat([Buffer.from(id),u32(data.length),Buffer.alloc(2),data]);}
function sampleMp3(picture){
  const tags=Buffer.concat([frame('TIT2',Buffer.from('\x03样本歌')),frame('TPE1',Buffer.from('\x03样本歌手')),frame('TALB',Buffer.from('\x03测试专辑')),frame('USLT',Buffer.from('\x03eng\0[00:01.00]测试第一句\n[00:02.00]测试第二句')),frame('APIC',Buffer.concat([Buffer.from('\x03image/png\0\x03\0'),picture]))]);
  const n=tags.length;const header=Buffer.from([73,68,51,3,0,0,(n>>21)&127,(n>>14)&127,(n>>7)&127,n&127]);const audio=Buffer.alloc(417*10);for(let i=0;i<10;i++)Buffer.from([255,251,144,0]).copy(audio,i*417);return Buffer.concat([header,tags,audio]);
}
function sampleFlac(picture){
  const stream=Buffer.alloc(34);stream.writeUInt16BE(4096);stream.writeUInt16BE(4096,2);stream.writeBigUInt64BE((44100n<<44n)|(1n<<41n)|(15n<<36n)|44100n,10);
  const vendor=Buffer.from('MineLink');const fields=['TITLE=FLAC样本','ARTIST=FLAC歌手','LYRICS=[00:01.00]FLAC歌词'].map(s=>Buffer.from(s));const comment=Buffer.concat([le(vendor.length),vendor,le(fields.length),...fields.flatMap(b=>[le(b.length),b])]);
  const mime=Buffer.from('image/png');const art=Buffer.concat([u32(3),u32(mime.length),mime,u32(0),u32(1200),u32(900),u32(24),u32(0),u32(picture.length),picture]);
  const block=(kind,data,last=false)=>{const h=Buffer.alloc(4);h[0]=kind|(last?128:0);h.writeUIntBE(data.length,1,3);return Buffer.concat([h,data]);};
  return Buffer.concat([Buffer.from('fLaC'),block(0,stream),block(4,comment),block(6,art,true)]);
}
function client(){let cookie='';return async(route,{json,bytes,name,method}={})=>{const res=await fetch(base+'/api'+route,{method:method||(json||bytes?'POST':'GET'),headers:{Cookie:cookie,...(json?{'Content-Type':'application/json'}:{}),...(name?{'X-File-Name':encodeURIComponent(name)}:{})},body:bytes||(json?JSON.stringify(json):undefined)});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];return {status:res.status,data:res.headers.get('content-type')?.includes('application/json')?await res.json():Buffer.from(await res.arrayBuffer()),headers:res.headers};};}
const own=client(),other=client();
before(async()=>{
  png=await sharp({create:{width:1200,height:900,channels:3,background:'#48765c'}}).png().toBuffer();mp3=sampleMp3(png);flac=sampleFlac(png);
  storage=await mkdtemp(path.join(os.tmpdir(),'minelink-import-'));proc=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url))],{env:{...process.env,PORT:'4458',MINELINK_DATA:storage,MINELINK_NATIVE:'0'},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{proc.stdout.once('data',resolve);proc.stderr.on('data',d=>{const text=String(d);if(!/ExperimentalWarning: SQLite|Use `node --trace-warnings`/.test(text))reject(new Error(text));});});
  await own('/auth/guest',{json:{}});await other('/auth/guest',{json:{}});
});
after(async()=>{const exited=new Promise(resolve=>proc.once('exit',resolve));proc.kill();await exited;await rm(storage,{recursive:true,force:true});});
test('folder matching prefers same directory, preserves different versions and rejects ambiguous global lyrics',()=>{
  const song=file('音乐/A/歌名.mp3'),correct=file('音乐/A/歌名.lrc'),wrong=file('音乐/B/歌名.lrc'),cover=file('音乐/A/歌名.jpg');
  assert.equal(companions(song,{title:'歌名'},[song,correct,wrong,cover]).lyrics,correct);assert.equal(companions(song,{title:'歌名'},[song,correct,wrong,cover]).cover,cover);
  assert.equal(companions(song,{title:'歌名'},[file('音乐/A/cover.jpg')]).cover,null);
  const ambiguous=companions(file('音乐/C/歌名.mp3'),{title:'歌名'},[correct,wrong]);assert.equal(ambiguous.lyrics,null);assert.ok(ambiguous.issues.length);
  assert.equal(companions(file('音乐/歌名 Live.mp3'),{title:'歌名 Live'},[correct]).lyrics,null);
});
test('matching supports artist/title tags, punctuation and exact singer photo names',()=>{
  const lyric=file('音乐/样本歌.lrc'),portrait=file('音乐/样本歌手.PNG');
  const p=companions(file('音乐/001.mp3'),{title:'样本歌',artist:'样本歌手'},[lyric,portrait]);assert.equal(p.lyrics,lyric);assert.equal(p.portrait,portrait);
  assert.equal(companions(file('音乐/Artist — Song.mp3'),{},[file('音乐/artist-song.LRC')]).lyrics.name,'artist-song.LRC');
});
test('UTF-8 and BOM-marked UTF-16 lyrics decode without losing Chinese text',()=>{const text='[00:01.00]测试歌词';assert.equal(decodeLyrics(Buffer.from(text)),text);assert.equal(decodeLyrics(Buffer.concat([Buffer.from([255,254]),Buffer.from(text,'utf16le')])),text);});
test('MP3 automatically extracts tags, embedded LRC and cover; stores bounded JPEG thumbnails',async()=>{
  const uploaded=await own('/upload',{bytes:mp3,name:'sample.mp3'});assert.equal(uploaded.status,201);trackId=uploaded.data.id;
  const t=(await own('/tracks')).data.tracks[0];assert.equal(t.title,'样本歌');assert.equal(t.artist,'样本歌手');assert.ok(t.cover);assert.equal(t.hasLyrics,1);
  assert.match((await own('/tracks/'+trackId+'/lyrics')).data.lyrics,/测试第一句/);
  const full=await own('/tracks/'+trackId+'/cover'),small=await own('/tracks/'+trackId+'/cover?size=small');assert.equal(full.headers.get('content-type'),'image/jpeg');assert.equal((await sharp(full.data).metadata()).width,640);assert.equal((await sharp(small.data).metadata()).width,96);
});
test('FLAC automatically extracts Vorbis lyrics and PICTURE cover',async()=>{
  const uploaded=await own('/upload',{bytes:flac,name:'sample.flac'});assert.equal(uploaded.status,201);
  const t=(await own('/tracks')).data.tracks.find(t=>t.id===uploaded.data.id);assert.equal(t.artist,'FLAC歌手');assert.ok(t.cover);assert.match((await own('/tracks/'+t.id+'/lyrics')).data.lyrics,/FLAC歌词/);
});
test('cover images and reusable image references remain account isolated',async()=>{
  assert.equal((await other('/tracks/'+trackId+'/cover')).status,404);
  const otherId=(await other('/upload',{bytes:mp3,name:'other.mp3'})).data.id;
  const custom=await sharp({create:{width:50,height:50,channels:3,background:'#bb5511'}}).png().toBuffer();
  const image=await own('/tracks/'+trackId+'/cover',{bytes:custom});assert.equal(image.status,200);
  assert.equal((await other('/tracks/'+otherId,{method:'PATCH',json:{coverReference:image.data.cover}})).status,403);
  assert.equal((await own('/tracks/'+trackId+'/cover',{bytes:Buffer.from('<svg/>')})).status,415);
});
test('singer photo applies to matching artist tracks and can be removed',async()=>{
  const original=(await own('/tracks')).data.tracks.find(t=>t.id===trackId).cover;
  const custom=await sharp({create:{width:55,height:55,channels:3,background:'#4466bb'}}).png().toBuffer();
  assert.equal((await own('/tracks/'+trackId+'/cover?scope=artist',{bytes:custom})).status,200);
  const t=(await own('/tracks')).data.tracks.find(t=>t.id===trackId);assert.equal(t.coverSource,'artist');assert.notEqual(t.cover,original);
  assert.equal((await own('/tracks/'+trackId+'/cover?scope=artist',{method:'DELETE'})).status,200);assert.equal((await own('/tracks')).data.tracks.find(t=>t.id===trackId).cover,original);
});
test('reimport fills missing embedded art and lyrics without duplicating the song',async()=>{
  await own('/tracks/'+trackId+'/cover',{method:'DELETE'});await own('/tracks/'+trackId,{method:'PATCH',json:{lyrics:''}});
  const before=(await own('/tracks')).data.tracks.length;
  const upload=await own('/upload',{bytes:mp3,name:'renamed.mp3'});assert.equal(upload.data.duplicate,true);assert.equal(upload.data.id,trackId);
  const tracks=(await own('/tracks')).data.tracks;assert.equal(tracks.length,before);assert.ok(tracks.find(t=>t.id===trackId).cover);assert.match((await own('/tracks/'+trackId+'/lyrics')).data.lyrics,/测试第一句/);
});

test('cover reads recover when a thumbnail or preferred artist image is missing',async()=>{
  const song=(await own('/tracks')).data.tracks.find(item=>item.id===trackId);
  const albumThumb=path.join(storage,'covers',song.cover+'-small.jpg');
  await unlink(albumThumb);
  const fallback=await own('/tracks/'+trackId+'/cover?size=small&variant=album');
  assert.equal(fallback.status,200);
  assert.equal((await sharp(fallback.data).metadata()).width,640);

  const portrait=await sharp({create:{width:75,height:75,channels:3,background:'#aabbcc'}}).png().toBuffer();
  const custom=await own('/tracks/'+trackId+'/cover?scope=artist',{bytes:portrait});
  await unlink(path.join(storage,'covers',custom.data.cover+'.jpg'));
  await unlink(path.join(storage,'covers',custom.data.cover+'-small.jpg'));
  const recovered=await own('/tracks/'+trackId+'/cover?size=small');
  assert.equal(recovered.status,200);
  assert.deepEqual(recovered.data,fallback.data);
});
