import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
test('native restart resumes the saved song, seek position, pause state and random round',{skip:process.env.MINELINK_NATIVE_TESTS!=='1',timeout:30000},async()=>{
 const storage=await mkdtemp(path.join(os.tmpdir(),'minelink-resume-'));let proc,cookie='';
 const base='http://127.0.0.1:4478';
 async function request(route,input){const response=await fetch(base+'/api'+route,{method:input?'POST':'GET',headers:{Cookie:cookie,'Content-Type':'application/json'},body:input?JSON.stringify(input):undefined});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const data=await response.json();assert.ok(response.ok,JSON.stringify(data));return data;}
 async function until(check){for(let n=0;n<150;n++){const result=await check();if(result)return result;await new Promise(r=>setTimeout(r,50));}throw Error('timed out waiting for native audio');}
 async function start(){
  proc=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url))],{env:{...process.env,PORT:'4478',MINELINK_DATA:storage,MINELINK_NATIVE:'1',MINELINK_HEADLESS:'1',MINELINK_START_UI:'0'},stdio:['ignore','pipe','pipe']});
  let errors='';proc.stderr.on('data',d=>errors+=d);
  await until(async()=>{if(proc.exitCode!==null)throw Error(errors);try{return (await fetch(base+'/api/health').then(r=>r.json())).nativeReady;}catch{return false;}});
 }
 async function quit(){const exited=new Promise(r=>proc.once('exit',r));await request('/desktop',{action:'quit'});await exited;proc=null;}
 try{
  await start();await request('/auth/guest',{});const ids=[];
  for(let i=0;i<3;i++){
   const wav=Buffer.alloc(44+8000*2*30);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);wav[wav.length-1]=i;
   const response=await fetch(base+'/api/upload',{method:'POST',headers:{Cookie:cookie,'X-File-Name':'test'+i+'.wav'},body:wav});assert.equal(response.status,201);ids.push((await response.json()).id);
  }
  await request('/player',{action:'load',trackId:ids[0],queue:ids,shuffle:true,repeat:0,volume:0});
  await until(async()=>{const s=await request('/player');return s.opened&&s;});
  await request('/player',{action:'next'});
  const second=await until(async()=>{const s=await request('/player');return s.trackId!==ids[0]&&s.opened&&s;});
  await request('/player',{action:'seek',position:5});await request('/player',{action:'pause'});
  await until(async()=>{const s=await request('/player');return s.paused&&s.position>=4.8&&s;});
  await quit();await start();
  const restored=await until(async()=>{const s=await request('/player');return s.opened&&s;});
  assert.equal(restored.trackId,second.trackId);assert.equal(restored.paused,true);assert.ok(Math.abs(restored.position-5)<1);assert.equal(restored.shuffle,true);assert.deepEqual(restored.queue,ids);
  await request('/player',{action:'next'});
  const third=await until(async()=>{const s=await request('/player');return s.opened&&s.trackId!==second.trackId&&s;});
  assert.notEqual(third.trackId,ids[0]);assert.equal(third.paused,false);
  await quit();await start();
  const playing=await until(async()=>{const s=await request('/player');return s.opened&&s;});
  // A fresh launch restores context silently; only explicit mode transitions resume sound.
  assert.equal(playing.trackId,third.trackId);assert.equal(playing.paused,true);await request('/player',{action:'play'});await until(async()=>!(await request('/player')).paused);
 }finally{if(proc){const exited=new Promise(r=>proc.once('exit',r));proc.kill();await exited;}await rm(storage,{recursive:true,force:true,maxRetries:10,retryDelay:200});}
});
