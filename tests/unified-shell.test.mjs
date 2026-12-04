import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';
const run=promisify(execFile),delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn){for(let i=0;i<120;i++){const value=await fn();if(value)return value;await delay(100);}throw Error('Unified shell timed out');}
function wav(seconds){const b=Buffer.alloc(44+seconds*16000);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);return b;}
test('unified desktop owns playback, service and all executable children',{skip:process.env.MINELINK_UNIFIED_TESTS!=='1',timeout:90000},async t=>{
 const root=process.env.MINELINK_TEST_ROOT||fileURLToPath(new URL('..',import.meta.url)),storage=await mkdtemp(path.join(os.tmpdir(),'minelink-unified-'));
 const env={...process.env,PORT:'4499',MINELINK_DATA:storage};
 const child=spawn(path.join(root,'Earloom.exe'),[],{env,windowsHide:true,stdio:'ignore'});let cookie='',ids=[];
 const closed=new Promise(resolve=>child.once('exit',resolve));
 async function request(route,input,raw){const res=await fetch('http://127.0.0.1:4499/api'+route,{method:input||raw?'POST':'GET',headers:{Cookie:cookie,...(input?{'Content-Type':'application/json'}:{}),...(raw?{'X-File-Name':'shell-test.wav'}:{})},body:raw||(input?JSON.stringify(input):undefined)});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const value=await res.json();assert.ok(res.ok,JSON.stringify(value));return value;}
 try{
  await until(async()=>{try{return(await request('/health')).nativeReady;}catch{return false;}});
  await request('/auth/guest',{});
  await request('/preferences',{general:{noRepeat:false}});
  const first=await request('/upload',null,wav(90)),second=await request('/upload',null,wav(6));
  await request('/player',{action:'load',trackId:first.id,queue:[first.id,second.id],volume:0,repeat:0});
  await until(async()=>{const s=await request('/player');return s.opened&&s.position>1;});
  await t.test('audio plays through the application renderer',async()=>{const s=await request('/player');assert.equal(s.paused,false);assert.equal(s.trackId,first.id);});
  await t.test('temporary playback preserves the native queue and previous return',async()=>{
   await request('/player',{action:'insert',trackId:second.id});assert.equal((await request('/player')).trackId,second.id);
   await request('/player',{action:'previous'});const returned=await request('/player');assert.equal(returned.trackId,first.id);assert.deepEqual(returned.queue,[first.id,second.id]);
   await request('/player',{action:'enqueue',trackId:second.id});await request('/player',{action:'next'});assert.equal((await request('/player')).trackId,second.id);
   await request('/player',{action:'previous'});assert.equal((await request('/player')).trackId,first.id);
  });
  await t.test('a fresh local account can explicitly select music while another account owns playback',async()=>{
   const originalCookie=cookie;cookie='';await request('/auth/guest',{});const own=await request('/upload',null,wav(12));await request('/player',{action:'insert',trackId:own.id});assert.equal((await request('/player')).trackId,own.id);
   const denied=await fetch('http://127.0.0.1:4499/api/player',{method:'POST',headers:{Cookie:originalCookie,'Content-Type':'application/json'},body:JSON.stringify({action:'pause'})});assert.equal(denied.status,403);
   cookie=originalCookie;await request('/player',{action:'insert',trackId:first.id});assert.equal((await request('/player')).trackId,first.id);await request('/player',{action:'load',trackId:first.id,queue:[first.id,second.id],volume:0,repeat:0});
  });
  await t.test('preferences reach disk and conflicting shortcut changes do not replace working bindings',async()=>{
   const before=(await request('/preferences')).settings;const changed=await request('/preferences',{network:{timeout:7,retries:0},audio:{fadeIn:100,fadeOut:100},hotkeys:{bindings:{next:'Control+Alt+F23'}}});
   const saved=JSON.parse(await readFile(path.join(storage,'player-preferences.json'),'utf8'));assert.equal(saved.network.timeout,7);assert.equal(saved.network.retries,0);assert.equal(saved.audio.fadeOut,100);assert.equal(saved.hotkeys.bindings.next,'Control+Alt+F23');assert.ok(changed.shortcuts.some(s=>s.action==='next'&&s.accelerator==='Control+Alt+F23'&&s.registered));
   const bad=await fetch('http://127.0.0.1:4499/api/preferences',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({hotkeys:{bindings:{next:before.hotkeys.bindings.previous}}})});assert.equal(bad.status,400);assert.equal((await request('/preferences')).settings.hotkeys.bindings.next,'Control+Alt+F23');await request('/preferences',before);
  });
  await t.test('rapid pause and resume keeps the player advancing',async()=>{for(let i=0;i<4;i++){await request('/player',{action:'pause'});await request('/player',{action:'play'});}const before=(await request('/player')).position;await delay(900);const after=await request('/player');assert.equal(after.paused,false);assert.ok(after.position>before);});
  await t.test('only the packaged app and Windows media helper run',async()=>{
   const script=`$all=Get-CimInstance Win32_Process;$ids=[Collections.Generic.HashSet[int]]::new();$ids.Add(${child.pid})|Out-Null;do{$added=$false;foreach($p in $all){if($ids.Contains([int]$p.ParentProcessId)-and $ids.Add([int]$p.ProcessId)){$added=$true}}}while($added);@($all|Where-Object {$ids.Contains([int]$_.ProcessId)}|Select-Object ProcessId,Name,ExecutablePath)|ConvertTo-Json -Compress`;
   const result=await run('powershell.exe',['-NoProfile','-Command',script],{windowsHide:true});const rows=JSON.parse(result.stdout);ids=rows.map(row=>row.ProcessId);assert.ok(rows.length>=4);assert.equal(rows.filter(row=>row.Name==='SystemMediaHost.exe').length,1);for(const row of rows){const file=row.Name==='SystemMediaHost.exe'?path.join(root,'native','SystemMediaHost.exe'):path.join(root,'Earloom.exe');assert.equal(row.ExecutablePath.toLowerCase(),file.toLowerCase());}
  });
  await t.test('performance modes change actual minimized resource policy without stopping playback',async()=>{
   const original=(await request('/preferences')).settings;try{for(const mode of ['normal','high','lowest']){
    await request('/preferences',{visual:{minimized:mode}});
    await run('powershell.exe',['-NoProfile','-Command',`Add-Type 'using System;using System.Runtime.InteropServices;public class PolicyMinimize{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);}';$h=(Get-Process -Id ${child.pid}).MainWindowHandle;[PolicyMinimize]::ShowWindow($h,6)|Out-Null`],{windowsHide:true});
    await until(async()=>(await request('/stats')).uiMinimized);await delay(1400);assert.equal((await request('/stats')).uiSleeping,mode==='lowest',mode);assert.equal((await request('/player')).paused,false);
    await request('/desktop',{action:'show'});await until(async()=>{const s=await request('/stats');return !s.uiMinimized&&!s.uiSleeping;});
   }}finally{await request('/preferences',original);}
  });
  await t.test('one-click cache cleaning preserves login, music and active playback',async()=>{const before=await request('/tracks'),position=(await request('/player')).position;const result=await request('/cache',{});assert.equal(result.ok,true);assert.deepEqual(await request('/tracks'),before);await delay(1000);const playing=await request('/player');assert.equal(playing.trackId,first.id);assert.equal(playing.paused,false);assert.ok(playing.position>position);});
  await t.test('minimize keeps its taskbar window, releases heavy content and restores playback',async()=>{
   const before=await request('/stats'),position=(await request('/player')).position;
   await run('powershell.exe',['-NoProfile','-Command',`Add-Type 'using System;using System.Runtime.InteropServices;public class UnifiedMinimize{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);}';$h=(Get-Process -Id ${child.pid}).MainWindowHandle;if($h -eq 0){throw 'No visible window'};[UnifiedMinimize]::ShowWindow($h,6)|Out-Null`],{windowsHide:true});
   await until(async()=>(await request('/stats')).uiMinimized);await delay(2300);assert.ok((await request('/player')).position>position);assert.equal((await request('/stats')).uiSleeping,true);assert.ok((await request('/stats')).uiPid>0);
   await request('/desktop',{action:'show'});await until(async()=>{const s=await request('/stats');return s.uiPid>0&&!s.uiMinimized&&!s.uiSleeping;});assert.notEqual((await request('/stats')).uiPid,before.uiPid);
  });
  await t.test('closing the interface keeps playback and next-track functional',async()=>{const before=(await request('/player')).position;await request('/desktop',{action:'hide'});await delay(1300);assert.ok((await request('/player')).position>before);assert.equal((await request('/stats')).uiVisible,false);await request('/player',{action:'next'});await until(async()=>{const s=await request('/player');return s.trackId===second.id&&s.opened;});});
  await t.test('desktop lyrics toggle without a separate native host',async()=>{await request('/desktop',{action:'desktop-lyrics'});await until(async()=>(await request('/player')).desktopLyrics);await request('/desktop',{action:'desktop-lyrics'});await until(async()=>!(await request('/player')).desktopLyrics);});
  await t.test('reopening and duplicate launch reuse the main process',async()=>{await request('/desktop',{action:'intro-entered'});await request('/desktop',{action:'show'});const duplicate=spawn(path.join(root,'Earloom.exe'),['--focus'],{env:{...env,PORT:'4498',MINELINK_DATA:path.join(storage,'alternate-profile')},windowsHide:true,stdio:'ignore'});await new Promise(resolve=>duplicate.once('exit',resolve));assert.equal((await request('/stats')).servicePid,child.pid);await assert.rejects(fetch('http://127.0.0.1:4498/api/health'));});
  await run('powershell.exe',['-NoProfile','-Command',"$p=[IO.Pipes.NamedPipeClientStream]::new('.','MineLink.Control.4499',[IO.Pipes.PipeDirection]::Out);try{$p.Connect(1500);$w=[IO.StreamWriter]::new($p);$w.AutoFlush=$true;$w.WriteLine('quit')}finally{$p.Dispose()}"],{windowsHide:true});await closed;
  await t.test('complete exit releases every recorded process',async()=>{await until(async()=>{const result=await run('powershell.exe',['-NoProfile','-Command',`@(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue).Count`],{windowsHide:true});return Number(result.stdout.trim())===0;});});
 }finally{if(child.exitCode===null){try{await request('/desktop',{action:'quit'});await closed;}catch{child.kill();}}await delay(500);await rm(storage,{recursive:true,force:true});}
});
