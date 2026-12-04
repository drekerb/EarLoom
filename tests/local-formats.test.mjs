import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,stat,rm} from 'node:fs/promises';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {parseCue} from '../lib/cue.mjs';
import {scanLocalFolder} from '../lib/local-library.mjs';
import {LocalAudio} from '../lib/local-audio.mjs';
import {NativePlayer} from '../lib/native-player.mjs';
import {deletionFiles} from '../lib/song-deletion.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),run=promisify(execFile);
const bin=path.join(root,'vendor/applemusic-upstream/bin');
const cue='PERFORMER "测试歌手"\nTITLE "测试专辑"\nFILE "album.wav" WAVE\n TRACK 01 AUDIO\n TITLE "第一曲"\n INDEX 01 00:00:00\n TRACK 02 AUDIO\n TITLE "第二曲"\n INDEX 00 00:01:50\n INDEX 01 00:02:00';
const probe=async file=>JSON.parse((await run(path.join(bin,'ffprobe.exe'),['-v','error','-show_format','-show_streams','-of','json',file],{windowsHide:true})).stdout);

test('CUE parses frame times, multi-file tracks and rejects unsafe/invalid input',()=>{
 const tracks=parseCue(cue);assert.equal(tracks[0].end,2);assert.equal(tracks[1].start,2);assert.equal(tracks[0].artist,'测试歌手');
 const multi=parseCue(cue+'\nFILE "second.flac" WAVE\nTRACK 03 AUDIO\nINDEX 01 00:00:00');assert.equal(multi[1].end,null);
 assert.throws(()=>parseCue(cue.replace('album.wav','../album.wav')),/文件夹/);
 assert.throws(()=>parseCue(cue.replace('00:02:00','00:00:00')),/递增/);
 assert.throws(()=>parseCue(cue.replace('00:02:00','00:02:75')),/索引/);
 assert.throws(()=>parseCue(cue.replace('TRACK 02','TRACK 01')),/重复/);
});

test('local formats decode on demand; CUE imports independent playable tracks without replacing originals',{timeout:40000},async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'minelink-formats-')),music=path.join(dir,'music'),dataRoot=path.join(dir,'data');
 await mkdir(music);const decoder=new LocalAudio({root,dataRoot});let proc;
 try{
  const wav=path.join(music,'album.wav'),wma=path.join(music,'sample.wma');
  await run(path.join(bin,'ffmpeg.exe'),['-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=44100:duration=6','-c:a','pcm_s16le',wav],{windowsHide:true});
  await run(path.join(bin,'ffmpeg.exe'),['-v','error','-i',wav,'-c:a','wmav2',wma],{windowsHide:true});
  await writeFile(path.join(music,'album.cue'),cue);
  const original=await readFile(wav),files=await scanLocalFolder(music);
  assert.equal(files.length,3);assert.equal(files.filter(f=>f.segment).length,2);assert.equal(files.warnings.length,0);
  const result=await decoder.prepare({ext:'.wma'},wma),metadata=await probe(result);
  assert.equal(metadata.streams[0].codec_name,'flac');assert.ok(Number(metadata.format.duration)>5.9);assert.equal(decoder.children.size,0);
  assert.equal(await decoder.prepare({ext:'.wav'},wav),wav);
  const clip=await decoder.prepare({ext:'.wav',cue_start:2,cue_end:4},wav);
  assert.ok(Math.abs(Number((await probe(clip)).format.duration)-2)<.01);
  await run(path.join(bin,'ffmpeg.exe'),['-v','error','-xerror','-i',clip,'-f','null','-'],{windowsHide:true});
  const controller=new AbortController();controller.abort();await assert.rejects(decoder.prepare({ext:'.wma'},wma,{signal:controller.signal}),{name:'AbortError'});
  const limited=new LocalAudio({root,dataRoot:path.join(dir,'limited'),maxBytes:200});try{await assert.rejects(limited.prepare({ext:'.wma'},wma),/上限/);}finally{limited.close();}
  await writeFile(path.join(music,'bad.cue'),cue.replace('album.wav','missing.wav'));
  assert.equal((await scanLocalFolder(music)).warnings.length,1);
  await rm(path.join(music,'bad.cue'));
  proc=spawn(process.execPath,[path.join(root,'server.mjs')],{env:{...process.env,PORT:'4473',MINELINK_DATA:dataRoot,MINELINK_NATIVE:'0'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  let errors='';proc.stderr.on('data',d=>errors+=d);let cookie='';
  async function api(route,body){const r=await fetch('http://127.0.0.1:4473/api'+route,{method:body?'POST':'GET',headers:{Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const value=await r.json();assert.ok(r.ok,JSON.stringify(value));return value;}
  for(let i=0;i<100;i++){try{await api('/health');break;}catch{if(proc.exitCode!==null)throw Error(errors);await new Promise(r=>setTimeout(r,50));}}
  await api('/auth/guest',{});const job=await api('/local-import',{folder:music});assert.equal(job.added,3);
  for(let i=0;i<100;i++){const status=await api('/local-import/'+job.id);if(status.completed===status.total)break;await new Promise(r=>setTimeout(r,50));}
  const tracks=(await api('/tracks')).tracks;assert.equal(tracks.length,3);
  const first=tracks.find(t=>t.title==='第一曲'),second=tracks.find(t=>t.title==='第二曲');assert.ok(first&&second);assert.equal(first.artist,'测试歌手');
  assert.equal((await api('/local-import',{folder:music})).duplicate,3);
  for(const [track,duration] of [[first,2],[second,4],[tracks.find(t=>t.ext==='.wma'),6]]){
   const response=await fetch('http://127.0.0.1:4473/api/tracks/'+track.id+'/audio',{headers:{Cookie:cookie}});assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'audio/flac');
   const output=path.join(dir,'check.flac');await writeFile(output,Buffer.from(await response.arrayBuffer()));assert.ok(Math.abs(Number((await probe(output)).format.duration)-duration)<.1);
   const range=await fetch('http://127.0.0.1:4473/api/tracks/'+track.id+'/audio',{headers:{Cookie:cookie,Range:'bytes=0-3'}});assert.equal(range.status,206);assert.equal(await range.text(),'fLaC');
  }
  const plan=await deletionFiles({id:'one',local_path:wav},[{id:'two',local_path:wav}],dataRoot);assert.equal(plan.shared,true);assert.deepEqual(plan.files,[]);
  assert.deepEqual(await deletionFiles({id:'last',local_path:wav,cue_start:2},[],dataRoot),{files:[],shared:true});
  const upload=await fetch('http://127.0.0.1:4473/api/upload',{method:'POST',headers:{Cookie:cookie,'X-File-Name':'uploaded.wma'},body:await readFile(wma)});
  assert.equal(upload.status,201);const uploaded=await upload.json();
  const uploadedAudio=await fetch('http://127.0.0.1:4473/api/tracks/'+uploaded.id+'/audio',{headers:{Cookie:cookie,Range:'bytes=0-3'}});
  assert.equal(uploadedAudio.status,206);assert.equal(await uploadedAudio.text(),'fLaC');
  assert.deepEqual(await readFile(wav),original);
 }finally{
  decoder.close();if(proc&&proc.exitCode===null){const exit=new Promise(r=>proc.once('exit',r));proc.kill();await exit;}
  await rm(dir,{recursive:true,force:true});
 }
});

test('rapid switching cancels stale decode and preserves controls during preparation',async()=>{
 let resolvePrepared,signal;const commands=[];
 const player=new NativePlayer({root,dataRoot:root,port:0,lookupTrack:(uid,id)=>({id,title:id,ext:id==='old'?'.wma':'.mp3',hash:id}),prepareLocal:(track,file,s)=>{signal=s;return new Promise(r=>resolvePrepared=r);}});
 player.bridge={send:c=>commands.push(c)};
 player.load('u','old',['old','new']);player.send({type:'pause'});player.send({type:'seek',position:1});
 resolvePrepared('prepared.flac');await new Promise(r=>setImmediate(r));
 assert.equal(commands.at(-1).path,'prepared.flac');assert.equal(commands.at(-1).paused,true);assert.equal(commands.at(-1).position,1);
 player.load('u','old',['old','new']);player.load('u','new',['old','new']);assert.equal(signal.aborted,true);
 resolvePrepared('stale.flac');await new Promise(r=>setImmediate(r));assert.ok(!commands.some(c=>c.path==='stale.flac'));assert.ok(commands.at(-1).path.endsWith('new.mp3'));
 player.stop();
});
