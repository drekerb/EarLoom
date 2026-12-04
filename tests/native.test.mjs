import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn,execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';

const run=promisify(execFile);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(fn,message,timeout=12000){const end=Date.now()+timeout;while(Date.now()<end){const result=await fn();if(result)return result;await delay(150);}throw new Error(message);}
function wav(seconds,rate=8000){
  const data=Buffer.alloc(44+seconds*rate*2);data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*2,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(data.length-44,40);return data;
}

test('Windows native audio survives minimize, close and reopen; background next-track works', {skip:process.platform!=='win32'||process.env.MINELINK_NATIVE_TESTS!=='1',timeout:90000},async t=>{
  const storage=await mkdtemp(path.join(os.tmpdir(),'minelink-native-'));
  const proc=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url))],{env:{...process.env,PORT:'4438',MINELINK_DATA:storage,MINELINK_NATIVE:'1',MINELINK_START_UI:'0',MINELINK_HEADLESS:'0'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  let cookie='';let hostPid=0,lastUiPid=0;
  const errors=[];proc.stderr.on('data',d=>errors.push(String(d)));
  async function request(route,input,raw){
    const res=await fetch('http://127.0.0.1:4438/api'+route,{method:input||raw?'POST':'GET',headers:{Cookie:cookie,...(raw?{'X-File-Name':encodeURIComponent(raw.name)}:{}),...(input?{'Content-Type':'application/json'}:{})},body:raw?.bytes|| (input?JSON.stringify(input):undefined)});
    if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
    return {status:res.status,...await res.json()};
  }
  try{
    await waitFor(async()=>{try{return(await request('/health')).nativeReady;}catch{return false;}},'native host never became ready');
    await request('/auth/guest',{});
    const first=await request('/upload',null,{name:'Native long silence.wav',bytes:wav(90)});
    const second=await request('/upload',null,{name:'Native short silence.wav',bytes:wav(6)});
    assert.equal(first.status,201);assert.equal(second.status,201);
    const queue=[first.id,second.id];
    await request('/player',{action:'load',trackId:first.id,queue,volume:0,repeat:0});
    await waitFor(async()=>{const s=await request('/player');if(s.error)throw new Error(s.error);return s.opened&&s.position>1&&s.duration>89;},'native WAV did not advance');
    await t.test('native engine decodes a local WAV with muted output',async()=>{const s=await request('/player');assert.equal(s.paused,false);assert.equal(s.trackId,first.id);});
    await request('/desktop',{action:'show'});
    let stats=await waitFor(async()=>{const s=await request('/stats');return s.uiPid&&s.uiProcesses?s:false;},'dedicated UI did not appear');hostPid=stats.hostPid;
    await t.test('whole-application accounting includes service, audio and WebView descendants',async()=>{const all=await waitFor(async()=>{const value=await request('/stats');return value.totalProcesses>=value.uiProcesses+2?value:false;},'whole application sample missing');assert.ok(all.totalMB>all.serviceMB);assert.ok(all.totalSampledAt);});
    // Native window state only: no browser page scripting or browser profile access.
    const script=String.raw`Add-Type 'using System;using System.Runtime.InteropServices;public class TestWindow{[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int c);[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);}';$window=(Get-Process -Id ${stats.uiPid}).MainWindowHandle;if($window -eq 0){throw 'window not ready'};[TestWindow]::ShowWindow($window,6)|Out-Null`;
    await waitFor(async()=>{try{await run('powershell.exe',['-NoProfile','-Command',script]);return true;}catch{return false;}},'could not minimize app window');
    const before=(await request('/player')).position;
    await waitFor(async()=>{const s=await request('/stats');return !s.uiVisible&&s.uiProcesses===0;},'minimize did not release UI');
    await delay(2300);
    await t.test('minimizing removes the entire owned UI group and audio advances',async()=>{const s=await request('/player');assert.equal(s.paused,false);assert.ok(s.position>before+1);assert.equal((await request('/stats')).uiProcesses,0);});
    await request('/desktop',{action:'show'});
    stats=await waitFor(async()=>{const s=await request('/stats');return s.uiPid&&s.uiProcesses?s:false;},'UI did not reopen');
    const closeScript=String.raw`Add-Type 'using System;using System.Runtime.InteropServices;public class CloseWindow{[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);}';$window=(Get-Process -Id ${stats.uiPid}).MainWindowHandle;if($window -eq 0){throw 'window not ready'};[CloseWindow]::PostMessage($window,16,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null`;
    await waitFor(async()=>{try{await run('powershell.exe',['-NoProfile','-Command',closeScript]);return true;}catch{return false;}},'could not close app window');
    await waitFor(async()=>!(await request('/stats')).uiVisible,'close did not release UI');
    await t.test('closing window leaves native playback active',async()=>{const s=await request('/player');assert.equal(s.trackId,first.id);assert.equal(s.paused,false);});
    await request('/player',{action:'seek',position:88.8});
    await waitFor(async()=>{const s=await request('/player');return s.trackId===second.id&&s.opened&&!s.paused;},'background queue did not advance');
    await t.test('queue advances to the next track with no interface process',async()=>{assert.equal((await request('/stats')).uiProcesses,0);});
    await request('/player',{action:'pause'});await waitFor(async()=>(await request('/player')).paused,'pause failed');
    await request('/player',{action:'seek',position:1});await request('/player',{action:'play'});
    await waitFor(async()=>{const s=await request('/player');return !s.paused&&s.position>=1;},'resume failed');
    const alien=await fetch('http://127.0.0.1:4438/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'native-other@example.com',password:'AnotherSecret123'})});
    const alienCookie=alien.headers.get('set-cookie').split(';')[0];
    const hidden=await (await fetch('http://127.0.0.1:4438/api/player',{headers:{Cookie:alienCookie}})).json();
    const forbidden=await fetch('http://127.0.0.1:4438/api/player',{method:'POST',headers:{Cookie:alienCookie,'Content-Type':'application/json'},body:JSON.stringify({action:'pause'})});
    await t.test('another account cannot read or control current playback',()=>{assert.equal(hidden.trackId,null);assert.equal(forbidden.status,403);});
    await request('/player',{action:'stop'});
    await request('/desktop',{action:'intro-entered'});
    await request('/desktop',{action:'show'});
    lastUiPid=(await waitFor(async()=>{const s=await request('/stats');return s.uiPid?s:false;},'final UI failed to reopen')).uiPid;
    await t.test('reopening an entered background session skips the welcome screen',async()=>{
      const result=await run('powershell.exe',['-NoProfile','-Command',`(Get-CimInstance Win32_Process -Filter "ProcessId = ${lastUiPid}").CommandLine`],{windowsHide:true});
      assert.match(result.stdout,/resume=1/);
    });
    await writeFile(path.join(storage,'test-result.json'),JSON.stringify({errors}));
    assert.deepEqual(errors,[]);
  }finally{
    const exited=new Promise(resolve=>proc.once('exit',resolve));proc.kill();await exited;
    if(hostPid)await waitFor(async()=>{try{process.kill(hostPid,0);return false;}catch{return true;}},'host survived service termination');
    if(lastUiPid){await waitFor(async()=>{try{process.kill(lastUiPid,0);return false;}catch{return true;}},'UI survived service termination');await t.test('terminating service also releases an open UI and audio host',()=>assert.ok(true));}
    await delay(300);await rm(storage,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  }
});
