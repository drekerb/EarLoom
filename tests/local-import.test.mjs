import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
test('local folder indexes original files, serves ranges, deduplicates and isolates accounts',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'minelink-local-')),data=path.join(root,'data'),music=path.join(root,'music');
 await mkdir(path.join(music,'nested'),{recursive:true});
 const wav=Buffer.alloc(44+16000);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(16000,40);
 await writeFile(path.join(music,'nested','歌手 - 歌曲.wav'),wav);await writeFile(path.join(music,'nested','歌手 - 歌曲.lrc'),'[00:01.00]歌词内容');
 const proc=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url))],{env:{...process.env,PORT:'4468',MINELINK_DATA:data,MINELINK_NATIVE:'0'},stdio:['ignore','pipe','pipe']});
 try{
 await new Promise((resolve,reject)=>{proc.stdout.once('data',resolve);proc.once('exit',c=>reject(Error('server exit '+c)));});
 const client=()=>{let cookie='';return async(route,body)=>{const r=await fetch('http://127.0.0.1:4468/api'+route,{method:body?'POST':'GET',headers:{Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,body:await r.json(),cookie};};};
 const own=client(),other=client();assert.equal((await own('/local-import',{folder:music})).status,401);
 await own('/auth/guest',{});await other('/auth/guest',{});
 const result=await own('/local-import',{folder:music});assert.equal(result.status,200);assert.equal(result.body.added,1);
 const library=await own('/tracks'),track=library.body.tracks[0];assert.equal(track.title,'歌曲');assert.equal(library.body.tracks.length,1);
 assert.deepEqual(await readdir(path.join(data,'music')),[]);
 const audio=await fetch('http://127.0.0.1:4468/api/tracks/'+track.id+'/audio',{headers:{Cookie:library.cookie,Range:'bytes=0-43'}});assert.equal(audio.status,206);assert.deepEqual(Buffer.from(await audio.arrayBuffer()),wav.subarray(0,44));
 assert.equal((await own('/local-import',{folder:music})).body.duplicate,1);
 assert.equal((await other('/local-import/'+result.body.id)).status,404);assert.equal((await other('/tracks')).body.tracks.length,0);
 for(let i=0;i<100;i++){const s=await own('/local-import/'+result.body.id);if(s.body.completed===s.body.total)break;await new Promise(r=>setTimeout(r,50));}
 assert.match((await own('/tracks/'+track.id+'/lyrics')).body.lyrics,/歌词内容/);
 }finally{const exit=new Promise(r=>proc.once('exit',r));proc.kill();await exit;await rm(root,{recursive:true,force:true});}
});
