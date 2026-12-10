import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {NativePlayer} from '../lib/native-player.mjs';

function player(){
 return new NativePlayer({root:process.cwd(),dataRoot:process.cwd(),port:4491,lookupTrack:(uid,id)=>id==='missing'?null:{id},onQuit(){},prepareLocal:async()=>{},readLyrics:()=>'',readPlayback:()=>null,writePlayback(){},probeLocal:false});
}
test('append puts a track at the end of the playing queue',()=>{
 const p=player();Object.assign(p,{ownerId:'alice',state:{trackId:'a',paused:true},queue:['a','b']});
 p.append('alice','c');
 assert.deepEqual(p.queue,['a','b','c']);
 p.append('alice','b');
 assert.deepEqual(p.queue,['a','c','b']);
 assert.equal(p.ownerId,'alice');
 assert.equal(p.state.trackId,'a');
});
test('append rejects other accounts and unknown tracks',()=>{
 const p=player();Object.assign(p,{ownerId:'alice',state:{trackId:'a',paused:true},queue:['a']});
 assert.throws(()=>p.append('bob','b'),/不能控制其他账号/);
 assert.throws(()=>p.append('alice','missing'),error=>error.status===404);
});
test('append into an empty player starts a new queue without pretending to play',()=>{
 const p=player();Object.assign(p,{ownerId:null,state:{trackId:null},queue:[]});
 let loaded=null;p.load=(uid,id,queue,options)=>{loaded={uid,id,queue,options};};
 p.append('alice','a');
 assert.deepEqual(loaded,{uid:'alice',id:'a',queue:['a'],options:{paused:true}});
});
test('queue drawer and song menu are wired to the append action',async()=>{
 const [app,server,player_]=await Promise.all(['public/app.js','server.mjs','lib/native-player.mjs'].map(file=>readFile(file,'utf8')));
 assert.match(app,/data-menu-queue=/);
 assert.match(app,/\{action:'append',trackId:id\}/);
 assert.match(app,/state\.queue=fresh\.queue\|\|state\.queue/);
 assert.match(server,/input\.action==='append'/);
 assert.match(player_,/append\(uid,id\)/);
 assert.match(app,/queue-now/);
 assert.match(app,/aria-current="true"/);
 assert.match(app,/queue-current-missing/);
 assert.match(app,/if\(open&&wasHidden\)queueLocatePending=true/);
});
