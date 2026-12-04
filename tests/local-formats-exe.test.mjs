import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {LocalAudio} from '../lib/local-audio.mjs';
import {DatabaseSync} from 'node:sqlite';
const root=fileURLToPath(new URL('../',import.meta.url)),run=promisify(execFile),delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,attempts=150){for(let i=0;i<attempts;i++){const result=await fn();if(result)return result;await delay(100);}throw Error(label);}

function sampleAlignment(pcm,{at,samples}){
 const origin=Math.round(at*16000);
 let best={offsetMs:0,coefficient:0};
 const referenceEnergy=samples.reduce((sum,value)=>sum+value*value,0);
 for(let shift=-4000;shift<=4000;shift+=4){
  let energy=0,dot=0;
  for(let i=0;i<samples.length;i++){
   const value=pcm[origin+shift+i];
   energy+=value*value;
   dot+=value*samples[i];
  }
  const coefficient=dot/Math.sqrt(energy*referenceEnergy);
  if(coefficient>best.coefficient)best={offsetMs:shift/16,coefficient};
 }
 return {at,...best};
}

test('installed Windows EXE imports, plays, seeks and decodes the same audio',{
 skip:process.platform!=='win32'||process.env.MINELINK_FORMAT_EXE_TESTS!=='1',timeout:240000
},async t=>{
 const running=(await run('powershell.exe',['-NoProfile','-Command',"@(Get-Process -Name Earloom,MineLink -ErrorAction SilentlyContinue).Count"],{windowsHide:true})).stdout.trim();
 assert.equal(running,'0','Close the normal player before this isolated single-instance test');
 const dir=await mkdtemp(path.join(os.tmpdir(),'minelink-formats-exe-')),music=path.join(dir,'music'),data=path.join(dir,'data');await mkdir(music);
 let proc,ws;let id=0;const pending=new Map();
 const report=[];
 const decoder=new LocalAudio({root,dataRoot:data});
 try{
  const ffmpeg=path.join(root,'vendor/applemusic-upstream/bin/ffmpeg.exe'),wav=path.join(music,'album.wav');
  await run(ffmpeg,['-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=44100:duration=12',wav],{windowsHide:true});
  const generated=[['sample.wma','wmav2'],['sample.mp3','libmp3lame'],['sample.flac','flac'],['aac.m4a','aac'],['aac.mp4','aac'],['alac.m4a','alac'],['alac.mp4','alac'],['sample.aac','aac'],['vorbis.ogg','libvorbis'],['opus.ogg','libopus'],['sample.opus','libopus'],['sample.aiff','pcm_s16be'],['sample.wv','wavpack']];
  for(const [name,codec] of generated)await run(ffmpeg,['-v','error','-i',wav,'-c:a',codec,'-metadata','title=Probe '+name,'-metadata','artist=QA',path.join(music,name)],{windowsHide:true});
  await copyFile(path.join(music,'sample.flac'),path.join(music,'misnamed.mp3'));
  const real=process.env.MINELINK_FORMAT_REAL?['林俊杰 - 江南.mp3','周杰伦 - 圣诞星.flac','暴躁默 - 解药.m4a']:[];
  for(const file of real)await copyFile(path.join(process.env.MINELINK_FORMAT_REAL,file),path.join(music,file));
  await copyFile(wav,path.join(music,'standalone.wav'));
  if(process.env.MINELINK_APE_FIXTURE)await copyFile(process.env.MINELINK_APE_FIXTURE,path.join(music,'sample.ape'));
  await writeFile(path.join(music,'album.cue'),'TITLE "CUE 测试专辑"\nPERFORMER "测试歌手"\nFILE "album.wav" WAVE\nTRACK 01 AUDIO\nTITLE "第一曲"\nINDEX 01 00:00:00\nTRACK 02 AUDIO\nTITLE "第二曲"\nINDEX 01 00:06:00');
  const env={...process.env,PORT:'4474',MINELINK_DATA:data};delete env.ELECTRON_RUN_AS_NODE;
  proc=spawn(path.join(root,'Earloom.exe'),['--resume-player','--remote-debugging-port=9464'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let errors='';proc.stderr.on('data',d=>errors=(errors+d).slice(-4000));
  const target=await until(async()=>{if(proc.exitCode!==null)throw Error(errors);try{return (await fetch('http://127.0.0.1:9464/json').then(r=>r.json())).find(p=>p.url.startsWith('http://127.0.0.1:4474/'));}catch{return false;}},'EXE UI unavailable');
  ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const {resolve,reject,timer}=pending.get(m.id);clearTimeout(timer);pending.delete(m.id);m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result);}});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>{pending.delete(key);reject(Error('CDP timed out: '+method));},20000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result?.value;};
  const api=(route,body)=>evaluate(`fetch('/api'+${JSON.stringify(route)},{method:${JSON.stringify(body?'POST':'GET')},headers:{'Content-Type':'application/json'},body:${body?JSON.stringify(JSON.stringify(body)):'undefined'}}).then(async r=>{const v=await r.json();if(!r.ok)throw Error(JSON.stringify(v));return v;})`);
  await until(()=>evaluate("location.origin==='http://127.0.0.1:4474'&&document.title==='Earloom'&&Boolean(document.querySelector('#music-input'))").catch(()=>false),'Earloom UI did not load');
  await api('/auth/guest',{});
  const importJob=await api('/local-import',{folder:music});await until(async()=>{const s=await api('/local-import/'+importJob.id);return s.completed===s.total;},'metadata did not finish',900);await evaluate('location.reload();true');await delay(1200);
  const tracks=await until(async()=>{const list=(await api('/tracks')).tracks;return list.some(t=>t.title==='第二曲')?list:false;},'CUE UI folder import failed');
  assert.equal(tracks.length,generated.length+4+real.length+(process.env.MINELINK_APE_FIXTURE?1:0));
  await until(()=>evaluate("(()=>{const entry=document.querySelector('#splash-enter');if(entry&&!entry.disabled)entry.click();if(!document.querySelector('#startup-splash')&&document.body?.dataset.mainView!=='library')document.querySelector('[data-view=library]')?.click();return document.body?.dataset.mainView==='library'&&Boolean(document.querySelector('.track-title[data-play]'));})()"),'library UI not ready');
  await api('/player',{action:'mode',repeat:2,shuffle:false});
  const baseline=await api('/stats');
  const library=new DatabaseSync(path.join(data,'library.sqlite'),{readOnly:true});
  try{
  for(const track of tracks){
   const clicked=await evaluate(`(()=>{const b=document.querySelector('[data-play="${track.id}"]');if(!b)return false;b.click();return true;})()`);assert.equal(clicked,true,'UI play button missing: '+track.original);
   const state=await until(async()=>{const s=await api('/player');if(s.error)throw Error(track.original+': '+s.error);return s.trackId===track.id&&s.opened&&s.position>.15?s:false;},'play failed: '+track.original);
   if(track.title==='第一曲'||track.title==='第二曲')assert.ok(Math.abs(state.duration-6)<.1);
   const mediaInfo=await api('/tracks/'+track.id+'/audio-info');
   const source=library.prepare('SELECT * FROM tracks WHERE id=?').get(track.id);
   const prepared=await decoder.media(source);
   const pcm=path.join(dir,'analysis-'+track.id+'.f32');
   const analysisSeconds=await decoder.decodePCM(prepared.file,pcm);
   assert.ok(Math.abs(analysisSeconds-state.duration)<.3,track.original+' duration '+analysisSeconds+' '+state.duration);
   let timeline;
   if(process.env.MINELINK_AUDIO_TIMELINES&&real.includes(track.original)){
    const positions=[state.duration*.08,state.duration*.49,state.duration*.93];
    const windows=await evaluate(`(async()=>{
     const bytes=await fetch('/api/tracks/${track.id}/audio').then(r=>r.arrayBuffer());
     const audio=await new OfflineAudioContext(1,1,16000).decodeAudioData(bytes);
     return ${JSON.stringify(positions)}.map(at=>{
      const start=Math.round(at*16000),samples=Array.from(audio.getChannelData(0).slice(start,start+7200));
      if(audio.numberOfChannels>1){const right=audio.getChannelData(1);for(let i=0;i<samples.length;i++)samples[i]=(samples[i]+right[start+i])/2;}
      return {at,samples};
     });
    })()`);
    const bytes=await readFile(pcm);
    const decoded=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
    timeline=windows.map(window=>sampleAlignment(decoded,window));
    assert.ok(timeline.every(point=>point.coefficient>.88),JSON.stringify(timeline));
    assert.ok(Math.max(...timeline.map(point=>point.offsetMs))-Math.min(...timeline.map(point=>point.offsetMs))<18,JSON.stringify(timeline));
   }
   for(const position of [1,state.duration*.8]){
    await api('/player',{action:'seek',position});
    await until(async()=>{const s=await api('/player');return s.position>=position-.13&&s.position<position+1.3;},'seek '+track.original+' '+position);
   }
   await api('/player',{action:'seek',position:state.duration-.48});
   await until(async()=>{const s=await api('/player');return s.position>=state.duration-.26;},'tail '+track.original,22);
   report.push({original:track.original,ext:track.ext,title:track.title,artist:track.artist,format:mediaInfo.format,codec:mediaInfo.codec,probeDuration:mediaInfo.duration,duration:state.duration,analysisSeconds,deltaMs:Math.round((analysisSeconds-state.duration)*1000),decoder:prepared.file===source.local_path?'Chromium':'FFmpeg → FLAC',opened:true,seek:true,tail:true,timeline});
   if(process.env.MINELINK_FORMAT_REPORT)await writeFile(process.env.MINELINK_FORMAT_REPORT,JSON.stringify(report,null,2));
   await api('/player',{action:'pause'});
  }
  }finally{library.close();}
  const stats=await api('/stats');t.diagnostic(JSON.stringify({tracks:report,baselineMB:baseline.totalMB,stats}));
  await api('/player',{action:'stop'});
  const exited=new Promise(r=>proc.once('exit',r));await api('/desktop',{action:'quit'}).catch(()=>{});await exited;proc=null;
 }finally{
  decoder.close();ws?.close();for(const v of pending.values()){clearTimeout(v.timer);v.reject(Error('test finished'));}pending.clear();
  if(proc&&proc.exitCode===null){const exit=new Promise(r=>proc.once('exit',r));proc.kill();await exit;}
  await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:300});
 }
});
