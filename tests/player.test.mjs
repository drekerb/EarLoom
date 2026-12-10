import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseLyrics } from '../lib/lyrics.mjs';

let proc, temporary;
const base = 'http://127.0.0.1:4428';
function client() {
  let cookie = '';
  return async (route, options = {}) => {
    const res = await fetch(base + '/api' + route, { ...options, headers: { Cookie:cookie, ...(options.body && typeof options.body === 'string' ? {'Content-Type':'application/json'} : {}), ...options.headers } });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    const content = Buffer.from(await res.arrayBuffer());
    let data; try { data = JSON.parse(content); } catch { data = content; }
    return { status:res.status, data, headers:res.headers };
  };
}
const send = (value) => ({method:'POST',body:JSON.stringify(value)});
const alice = client(), bob = client();
let trackId, playlistId;
const wav = Buffer.alloc(44 + 16000);
wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22); wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(16000,40);
before(async()=>{
  temporary = await mkdtemp(path.join(os.tmpdir(),'minelink-test-'));
  proc = spawn(process.execPath,[fileURLToPath(new URL('../server.mjs', import.meta.url))],{cwd:process.cwd(),env:{...process.env,PORT:'4428',MINELINK_DATA:temporary},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{ proc.stdout.once('data',resolve); proc.once('exit',c=>reject(new Error('server exit '+c))); proc.stderr.on('data',d=>{const text=String(d);if(!/ExperimentalWarning: SQLite|Use `node --trace-warnings`/.test(text))reject(new Error(text));}); });
});
after(async()=>{ proc?.kill(); await new Promise(resolve=>proc?.once('exit',resolve)); await rm(temporary,{recursive:true,force:true}); });
test('LRC multi timestamps, fractions, offsets, malformed seconds',()=>{
  assert.deepEqual(parseLyrics('[offset:-500]\n[00:01.50][01:02.125] hello\n[00:99]invalid'),[{time:1,text:'hello'},{time:61.625,text:'hello'}]);
});
test('unauthenticated access is denied',async()=>{ assert.equal((await alice('/tracks')).status,401); });
test('guest imports original bytes and registration retains guest library',async()=>{
  assert.equal((await alice('/auth/guest',send({}))).status,201);
  const upload = await alice('/upload',{method:'POST',headers:{'X-File-Name':encodeURIComponent('Test Artist - Original.wav')},body:wav});
  assert.equal(upload.status,201); trackId = upload.data.id;
  assert.equal((await alice('/upload',{method:'POST',headers:{'X-File-Name':encodeURIComponent('Copy.wav')},body:wav})).data.duplicate,true);
  const account = await alice('/auth/register',send({email:'Alice@Example.com',password:'StrongPassword123',name:'Alice'}));
  assert.equal(account.status,201); assert.equal(account.data.user.guest,false); assert.equal(account.data.user.email,'alice@example.com');
  assert.equal((await alice('/tracks')).data.tracks.length,1);
});
test('same normalized email cannot be registered twice',async()=>{
  const duplicate = await bob('/auth/register',send({email:'ALICE@example.com',password:'DifferentPassword123'})); assert.equal(duplicate.status,409);
});
test('accounts cannot view, play, modify or delete another user music',async()=>{
  assert.equal((await bob('/auth/register',send({email:'bob@example.com',password:'StrongPassword123'}))).status,201);
  assert.deepEqual((await bob('/tracks')).data.tracks,[]);
  assert.equal((await bob('/tracks/'+trackId+'/audio')).status,404);
  assert.equal((await bob('/tracks/'+trackId,{method:'PATCH',body:JSON.stringify({favorite:true})})).status,404);
  assert.equal((await bob('/tracks/'+trackId,{method:'DELETE'})).status,404);
});
test('audio full, range, suffix and unsatisfiable ranges are correct',async()=>{
  const full = await alice('/tracks/'+trackId+'/audio'); assert.deepEqual(full.data,wav);
  const part = await alice('/tracks/'+trackId+'/audio',{headers:{Range:'bytes=0-43'}}); assert.equal(part.status,206); assert.deepEqual(part.data,wav.subarray(0,44));
  assert.equal(part.headers.get('content-range'),`bytes 0-43/${wav.length}`);
  assert.deepEqual((await alice('/tracks/'+trackId+'/audio',{headers:{Range:'bytes=-13'}})).data,wav.subarray(-13));
  assert.equal((await alice('/tracks/'+trackId+'/audio',{headers:{Range:'bytes=999999-'}})).status,416);
});
test('lyrics and favorites persist; playlist validates ownership',async()=>{
  assert.equal((await alice('/tracks/'+trackId,{method:'PATCH',body:JSON.stringify({favorite:true,lyrics:'[00:01.00]第一句\n[00:02]第二句'})})).status,200);
  assert.match((await alice('/tracks/'+trackId+'/lyrics')).data.lyrics,/第一句/);
  assert.equal((await alice('/tracks')).data.tracks[0].favorite,1);
  playlistId = (await alice('/playlists',send({name:'测试歌单'}))).data.id;
  assert.equal((await alice('/playlists/'+playlistId+'/tracks',send({trackId}))).status,200);
  assert.deepEqual((await alice('/playlists/'+playlistId)).data.ids,[trackId]);
  assert.equal((await bob('/playlists/'+playlistId)).status,404);
});
test('device session revoked after logout and login recovers library',async()=>{
  await alice('/auth/logout',send({})); assert.equal((await alice('/tracks')).status,401);
  assert.equal((await alice('/auth/login',send({email:'alice@example.com',password:'WrongPassword123'}))).status,401);
  assert.equal((await alice('/auth/login',send({email:'alice@example.com',password:'StrongPassword123'}))).status,200);
  assert.equal((await alice('/tracks')).data.tracks[0].id,trackId);
});
test('untrusted origin and host are rejected; bogus audio is rejected',async()=>{
  assert.equal((await alice('/auth/logout',{...send({}),headers:{Origin:'http://evil.invalid'}})).status,403);
  const badHost = await new Promise((resolve,reject)=>{ const request = http.get(base+'/api/health',{headers:{Host:'evil.invalid'}},res=>{res.resume(); resolve(res.statusCode);}); request.on('error',reject); });
  assert.equal(badHost,403);
  assert.equal((await alice('/upload',{method:'POST',headers:{'X-File-Name':'bad.mp3'},body:Buffer.from('not an audio file')})).status,415);
});
test('LAN listener is opt-in and can be closed',async()=>{
  assert.equal((await alice('/network')).data.enabled,false);
  assert.equal((await alice('/network',send({enabled:true}))).data.enabled,true);
  const health = await fetch('http://127.0.0.1:4429/api/health'); assert.equal(health.status,200);
  assert.equal((await alice('/network',send({enabled:false}))).data.enabled,false);
});

