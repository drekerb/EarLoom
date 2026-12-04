import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';
const run=promisify(execFile);
test('complete exit cancels an active import and leaves no service, audio host or metadata workers',{skip:process.env.MINELINK_NATIVE_TESTS!=='1',timeout:25000},async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'minelink-quit-'));let proc,cookie='';const base='http://127.0.0.1:4488';
 const music=path.join(root,'music');await mkdir(music);
 for(let i=0;i<50;i++)await writeFile(path.join(music,'song'+i+'.wav'),Buffer.alloc(5000));
 async function request(route,input){const r=await fetch(base+'/api'+route,{method:input?'POST':'GET',headers:{Cookie:cookie,'Content-Type':'application/json'},body:input?JSON.stringify(input):undefined});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];assert.ok(r.ok);return r.json();}
 try{
  proc=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url))],{env:{...process.env,PORT:'4488',MINELINK_DATA:path.join(root,'data'),MINELINK_NATIVE:'1',MINELINK_HEADLESS:'1'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  for(let n=0;n<100;n++){try{if((await fetch(base+'/api/health').then(r=>r.json())).nativeReady)break;}catch{}await new Promise(r=>setTimeout(r,50));}
  await request('/auth/guest',{});const job=await request('/local-import',{folder:music});assert.equal(job.added,50);
  const stats=await request('/stats');const ids=[proc.pid,stats.hostPid];
  const {stdout}=await run('powershell.exe',['-NoProfile','-Command',`Get-CimInstance Win32_Process -Filter "ParentProcessId = ${proc.pid}" | Select-Object -ExpandProperty ProcessId`],{windowsHide:true});
  ids.push(...stdout.trim().split(/\s+/).filter(Boolean).map(Number));
  const exited=new Promise(r=>proc.once('exit',r));const began=Date.now();await request('/desktop',{action:'quit'});await exited;assert.ok(Date.now()-began<4000);
  const check=await run('powershell.exe',['-NoProfile','-Command',`Get-Process -Id ${[...new Set(ids)].join(',')} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id`],{windowsHide:true}).catch(e=>e);
  assert.equal(String(check.stdout||'').trim(),'');
 }finally{if(proc&&proc.exitCode===null){const exited=new Promise(r=>proc.once('exit',r));proc.kill();await exited;}await rm(root,{recursive:true,force:true});}
});
