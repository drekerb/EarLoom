import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,mkdtemp,rm,stat,unlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {picture} from '../lib/artwork-decoder.mjs';
import {coverCache} from '../lib/cover-cache.mjs';
import {localArtwork} from '../lib/local-artwork.mjs';

async function fixture(run){
 const root=await mkdtemp(path.join(tmpdir(),'earloom-artwork-recovery-'));
 const folder=path.join(root,'covers'),music=path.join(root,'music'),audio=path.join(music,'recording.mp3');
 const db=new DatabaseSync(':memory:');
 try{
  await Promise.all([mkdir(folder),mkdir(music)]);
  await writeFile(audio,'audio handled by metadata fixture');
  db.exec(`CREATE TABLE tracks (id TEXT PRIMARY KEY,user_id TEXT,cover TEXT,cover_origin TEXT,local_path TEXT,title TEXT,artist TEXT,album TEXT);
   CREATE TABLE local_artwork(track_id TEXT PRIMARY KEY,fingerprint TEXT,source TEXT,detail TEXT)`);
  db.prepare("INSERT INTO tracks VALUES('a','user','','',?,'Recording','Singer','Album')").run(audio);
  let now=10000;
  const cache=coverCache(folder);
  const get=()=>db.prepare('SELECT * FROM tracks').get();
  const resolveWith=onlineCover=>localArtwork({db,cache,downloadFolder:()=>null,source:async()=>({file:audio,info:await stat(audio)}),onlineCover,
   read:async(file,mode)=>mode==='image'?picture(file):{artFailure:'no-embedded'},now:()=>now});
  const image=await sharp({create:{width:140,height:140,channels:3,background:'#30669e'}}).jpeg().toBuffer();
  await run({db,folder,audio,cache,resolveWith,get,image,advance:ms=>{now+=ms;}});
 }finally{db.close();await rm(root,{recursive:true,force:true});}
}

test('late sidecar is found after a miss and when a damaged image is replaced in place',()=>fixture(async({audio,folder,cache,get,image,resolveWith,advance})=>{
 const art=resolveWith(),sidecar=audio.replace(/mp3$/,'jpg');
 assert.equal((await art.resolve(get())).status,'no-embedded');
 await writeFile(sidecar,'not an image');
 advance(2000);
 assert.equal((await art.resolve(get())).status,'sidecar-decode-failed');
 await writeFile(sidecar,image);
 advance(2000);
 assert.equal((await art.resolve(get())).status,'track-sidecar');
 const {cover}=get();
 assert.ok(cover);
 const original=(await cache.find(cover,{small:true})).revision;
 await writeFile(path.join(folder,cover+'-small.jpg'),'damaged thumbnail');
 await unlink(path.join(folder,cover+'.jpg'));
 advance(6000);
 assert.equal((await art.resolve(get())).track.cover,cover);
 assert.notEqual((await cache.find(cover,{small:true})).revision,original);
}));

test('a temporary provider failure is retried, stored, and cannot overwrite a manual cover',()=>fixture(async({db,cache,get,image,resolveWith,advance})=>{
 let available=false,calls=0;
 const remote=async()=>{
  calls++;
  return available?{asset:await picture(image),platform:'kg',platformId:'song-1'}:{status:'online-unavailable'};
 };
 const art=resolveWith(remote);
 assert.equal((await art.resolve(get())).status,'online-unavailable');
 advance(4000);
 await art.resolve(get());
 assert.equal(calls,1);
 available=true;
 advance(12000);
 const recovered=await art.resolve(get());
 assert.equal(recovered.status,'online');
 assert.equal(recovered.platformId,'song-1');
 const {cover}=recovered.track;
 assert.ok(await cache.find(cover));
 available=false;
 const afterRestart=resolveWith(remote);
 assert.equal((await afterRestart.resolve(get())).track.cover,cover);
 assert.equal(calls,2);
 db.prepare("UPDATE tracks SET cover_origin='manual'").run();
 assert.equal((await afterRestart.resolve(get(),{retry:true})).status,'manual');
 assert.equal(calls,2);
}));
