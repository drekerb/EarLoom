import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setImmediate} from 'node:timers/promises';
import {playlistActions} from '../lib/playlist-actions.mjs';
import {batchDownloads} from '../lib/batch-downloads.mjs';

test('batch playlist operations share files, preserve distinct recordings and keep the best known version',async()=>{
  const folder=await mkdtemp(path.join(tmpdir(),'minelink-playlist-test-'));
  const db=new DatabaseSync(':memory:');
  try{
    db.exec(`CREATE TABLE playlists(id TEXT PRIMARY KEY,user_id TEXT);
      CREATE TABLE tracks(id TEXT PRIMARY KEY,user_id TEXT,hash TEXT,ext TEXT,local_path TEXT);
      CREATE TABLE playlist_tracks(playlist_id TEXT,track_id TEXT,PRIMARY KEY(playlist_id,track_id));
      CREATE TABLE online_tracks(user_id TEXT,id TEXT,downloaded_id TEXT);
      INSERT INTO playlists VALUES ('mine','me'),('friends','me'),('other','someone');
      INSERT INTO playlist_tracks VALUES ('mine','lower'),('mine','live'),('friends','higher'),('friends','lower');
      INSERT INTO online_tracks VALUES ('me','recording','higher');`);
    for(const [id,uid,ext] of [['lower','me','.mp3'],['higher','me','.flac'],['live','me','.flac'],['private','someone','.flac']]){
      const file=path.join(folder,id+ext);
      await writeFile(file,id);
      db.prepare('INSERT INTO tracks VALUES(?,?,?,?,?)').run(id,uid,id,ext,file);
    }
    const online={jobs:new Map([['mp3',{uid:'me',onlineId:'recording',state:'done',trackId:'lower',level:'standard'}]])};
    const service=playlistActions(db,online,folder);
    assert.throws(()=>service.place('me','other',['higher']),/自建歌单/);
    assert.throws(()=>service.place('me','mine',['higher','private'],'friends'),/刷新/);
    assert.equal(await service.reusable('me','recording','lossless','flac'),'higher');
    assert.equal(await service.reusable('me','recording','lossless','mp3'),undefined);
    const moved=service.place('me','mine',['higher','lower'],'friends');
    assert.equal(moved.moved,2);
    assert.equal(moved.replaced,1);
    const contents=id=>db.prepare('SELECT track_id FROM playlist_tracks WHERE playlist_id=? ORDER BY track_id').all(id).map(t=>t.track_id);
    assert.deepEqual(contents('mine'),['higher','live']);
    assert.deepEqual(contents('friends'),[]);
    assert.equal(service.place('me','mine',['higher'],'friends').moved,0);
    assert.equal(service.place('me','friends',['higher']).added,1);
    assert.deepEqual(contents('friends'),['higher']);
    assert.equal(await readFile(path.join(folder,'lower.mp3'),'utf8'),'lower');
    assert.equal(await readFile(path.join(folder,'higher.flac'),'utf8'),'higher');
  }finally{db.close();await rm(folder,{recursive:true,force:true});}
});

test('all-download walks beyond displayed pages and reports collected songs and per-track failures',async()=>{
  const tracks=new Map();
  const pages=[],placed=[];
  const online={
    get:(uid,id)=>tracks.get(id),
    jobs:new Map(),
    executions:new Map(),
    downloadChoices:async()=>({choices:[{level:'hires'},{level:'standard'}]}),
    download(uid,id,selection,options){
      assert.equal(options.checkLocal,false);
      assert.equal(selection.format,'mp3');
      const job=id+selection.level;
      const result=selection.level==='standard'&&id!=='t417'?{state:'done',trackId:'local-'+id}:{state:'error',error:'Unavailable'};
      this.jobs.set(job,result);
      return {id:job};
    }
  };
  const service=batchDownloads({online,playlists:{reusable:async(uid,id,level)=>id==='t1'&&level==='hires'?'local-t1':null,place:(uid,target,ids)=>placed.push(...ids)},
    ownPlaylist(){},createPlaylist:()=> 'target',
    loadPage:async(uid,collection,page)=>{
      pages.push(page);
      const count=417,rows=[];
      for(let i=(page-1)*30+1;i<=Math.min(page*30,count);i++){
        const track={id:'t'+i,title:'Track '+i,source:'kg'};
        tracks.set(track.id,track);rows.push(track);
      }
      return {tracks:rows,more:page*30<count,count};
    }
  });
  const input={collection:{kind:'playlist',source:'kg',id:'1'},level:'highest',engine:'legacy',format:'mp3',playlistName:'New'};
  service.start('me',input);
  assert.throws(()=>service.start('me',input),/仍在进行/);
  assert.equal(service.get('other'),null);
  for(let i=0;i<100&&service.get('me').state==='running';i++)await setImmediate();
  const result=service.get('me');
  assert.equal(result.state,'done');
  assert.equal(pages.length,14);
  assert.equal(result.total,417);
  assert.equal(result.results[0].state,'reused');
  assert.equal(result.results[416].state,'error');
  assert.equal(placed.length,416);
});

test('repeated downloads wait for each song unless the user opts out within the batch or across batches',async()=>{
  let duplicatePrompt=true;
  const requested=[];
  const online={
    jobs:new Map(),executions:new Map(),
    get:(uid,id)=>({id,title:id,source:'kg'}),
    preferences:()=>({duplicatePrompt}),
    setPreferences(uid,patch){duplicatePrompt=patch.duplicatePrompt;},
    downloadChoices:async()=>({choices:[{level:'standard'}]}),
    download(uid,id,selection,options){
      assert.equal(options.allowDuplicate,true);
      requested.push(id);
      const job={id:id+'-copy',state:'done',trackId:id+'-local'};
      this.jobs.set(job.id,job);return job;
    },
  };
  const service=batchDownloads({online,playlists:{reusable:async()=> 'existing'}});
  const input={ids:['a','b','c','d'],engine:'legacy',level:'standard',format:'auto',promptDuplicates:true};
  async function next(){await setImmediate();return service.get('me');}
  const choice=(batch,decision,scope='one')=>service.decide('me',{batchId:batch.id,id:batch.pendingDuplicate.id,decision,scope});
  service.start('me',input);
  const batch=await next();
  assert.equal(batch.pendingDuplicate.id,'a');
  assert.throws(()=>service.decide('other',{batchId:batch.id,id:'a',decision:'download'}),/已处理/);
  assert.deepEqual(requested,[]);
  choice(batch,'download');
  const second=await next();
  assert.equal(second.pendingDuplicate.id,'b');
  choice(second,'skip');
  const third=await next();
  assert.equal(third.pendingDuplicate.id,'c');
  choice(third,'download','batch');
  assert.deepEqual((await next()).results.map(item=>item.state),['done','skipped','done','done']);
  service.start('me',input);
  assert.equal((await next()).pendingDuplicate.id,'a');
  choice(service.get('me'),'download','always');
  assert.equal((await next()).state,'done');
  assert.equal(duplicatePrompt,false);
  service.start('me',input);
  assert.equal((await next()).state,'done');
  assert.deepEqual(requested,['a','c','d','a','b','c','d','a','b','c','d']);
  service.close();
});
