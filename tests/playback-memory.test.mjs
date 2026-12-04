import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawUnplayed,nextQueueTrack} from '../public/shuffle-cycle.mjs';
import {NativePlayer} from '../lib/native-player.mjs';
test('random rounds visit every song once, including skips, and never repeat across the boundary',()=>{
 for(let run=0;run<100;run++){
  const queue=['a','b','c','d','e'];let current='a';const seen=new Set(['a']);
  for(let round=0;round<10;round++){
   const played=round===0?[current]:[];
   while(played.length<queue.length){const previous=current;current=drawUnplayed(queue,seen,current);assert.notEqual(current,previous);played.push(current);}
   assert.equal(new Set(played).size,queue.length);
  }
 }
});
test('added songs join the remaining round and removed songs cannot be drawn',()=>{
 const seen=new Set(['a','b']);assert.equal(drawUnplayed(['a','b','new'],seen,'b',()=>0),'new');
 assert.equal(drawUnplayed(['a'],new Set(['removed']),'removed',()=>0),'a');
 assert.equal(drawUnplayed([],new Set(),null),null);
 assert.equal(drawUnplayed(['a'],new Set(['a']),'a'),'a');
});
function setup(saved=new Map(),noRepeat=true){
 const tracks=['a','b','c','d'].map(id=>({id,title:id,hash:id,ext:'.wav',lyrics:''}));
 const player=new NativePlayer({root:'',dataRoot:'',port:0,noRepeat,lookupTrack:(uid,id)=>uid==='alice'?tracks.find(t=>t.id===id):null,onQuit:()=>{},readPlayback:uid=>saved.get(uid),writePlayback:(uid,value)=>saved.set(uid,structuredClone(value))});
 player.ready=true;player.send=command=>{player.lastCommand=command;return true;};return player;
}

test('cold launch restores a previously playing song silently; UI reattachment leaves active playback alone',()=>{
 const saved=new Map([['alice',{trackId:'b',position:42,paused:false,queue:['a','b'],volume:.6}]]);
 const player=setup(saved);player.restore('alice');assert.equal(player.state.trackId,'b');assert.equal(player.lastCommand.paused,true);assert.equal(player.lastCommand.position,42);
 player.state.paused=false;player.lastCommand=null;player.restore('alice');assert.equal(player.state.paused,false);assert.equal(player.lastCommand,null);
});
test('restarting restores position, pause, queue, mode and unplayed random round',()=>{
 const saved=new Map(),first=setup(saved);first.load('alice','a',['a','b','c','d'],{shuffle:true});
 first.advance();const skipped=first.state.trackId;
 first.state={...first.state,position:37.5,paused:true};first.save(true);
 const second=setup(saved);second.restore('alice');
 assert.equal(second.state.trackId,skipped);assert.equal(second.state.position,37.5);assert.equal(second.state.paused,true);assert.equal(second.shuffle,true);
 assert.deepEqual(second.queue,['a','b','c','d']);assert.equal(second.lastCommand.position,37.5);assert.equal(second.lastCommand.paused,true);
 const remaining=[];for(let n=0;n<2;n++){second.advance();remaining.push(second.state.trackId);}
 assert.equal(new Set(['a',skipped,...remaining]).size,4);
 const last=second.state.trackId;second.advance();assert.notEqual(second.state.trackId,last);
 const bob=setup(saved);bob.restore('bob');assert.equal(bob.ownerId,null);
});
test('random completes round even at last queue index; single repeats and sequential stops',()=>{
 const player=setup();player.load('alice','d',['a','b','c','d'],{shuffle:true});player.advance(1,true);assert.notEqual(player.state.trackId,'d');
 player.shuffle=false;player.repeat=2;const id=player.state.trackId;player.advance(1,true);assert.equal(player.state.trackId,id);
 player.repeat=0;player.setNoRepeat(false);player.load('alice','d',['a','b','c','d']);player.advance(1,true);assert.equal(player.lastCommand.type,'pause');
});

test('manual previous and next keep single mode, random mode and queue order unchanged',()=>{const p=setup();p.load('alice','b',['a','b','c','d'],{repeat:2});for(const direction of [1,-1]){p.advance(direction);assert.equal(p.state.trackId,'b');assert.equal(p.repeat,2);assert.equal(p.lastCommand.position,0);}p.repeat=0;p.setNoRepeat(false);p.state.position=40;p.advance(-1);assert.equal(p.state.trackId,'a','previous selects the preceding track even after three seconds');p.advance(1);assert.equal(p.state.trackId,'b');p.shuffle=true;p.setNoRepeat(true);const seen=new Set(['b']);for(let i=0;i<3;i++){p.advance(i%2?-1:1);assert.ok(!seen.has(p.state.trackId));seen.add(p.state.trackId);assert.equal(p.shuffle,true);assert.equal(p.repeat,0);}assert.equal(seen.size,4);});

test('shuffle skips already visited play-next entries and never returns insertion anchor',()=>{const p=setup();p.load('alice','a',['a','b','c','d'],{shuffle:true});p.enqueue('alice','a');p.advance();assert.notEqual(p.state.trackId,'a');const visited=new Set(p.seen);p.insert('alice',[...['a','b','c','d']].find(id=>!visited.has(id)));visited.add(p.state.trackId);p.advance(-1);assert.ok(!visited.has(p.state.trackId));});
test('manual replay of a visited song is rejected until the round is exhausted',()=>{const p=setup();p.load('alice','a',['a','b','c','d'],{shuffle:true});p.advance();assert.throws(()=>p.load('alice','a',p.queue,{shuffle:true}),/本轮/);assert.throws(()=>p.insert('alice','a'),/本轮/);assert.ok(p.view('alice').seen.includes('a'));});

test('normal sequential playback can return to a visited track and normal shuffle can draw it',()=>{
 const queue=['a','b','c'],p=setup(new Map(),false);
 p.load('alice','a',queue);p.advance(1,true);p.advance(-1);
 assert.equal(p.state.trackId,'a');
 p.load('alice','b',queue);p.load('alice','a',queue);
 assert.deepEqual(p.view('alice').seen,[]);
 assert.equal(nextQueueTrack(queue,new Set(['a','b']),'b',{shuffle:true,repeat:0},()=>0),'a');
});

test('strict sequential checks narrowed selections, queued skips and switches into single loop',()=>{
 const p=setup(),queue=['a','b','c','d'];
 p.load('alice','a',queue);p.advance();
 assert.throws(()=>p.load('alice','a',['a']),/本轮/);
 p.enqueue('alice','a');p.advance();
 assert.equal(p.state.trackId,'c');
 p.advance(-1);
 assert.equal(p.state.trackId,'d');
 p.advance(1,true);assert.equal(p.lastCommand.type,'pause');
 p.repeat=2;p.advance(1,true);
 assert.equal(p.state.trackId,'d');
 p.repeat=0;p.advance();assert.equal(p.state.trackId,'a');
 assert.deepEqual(p.view('alice').seen,['a']);
});

test('switching the rule starts a fresh round without changing playback',()=>{
 const p=setup(new Map(),false),queue=['a','b','c'];
 p.load('alice','a',queue);p.advance();p.state.position=23;
 p.setNoRepeat(true);assert.deepEqual(p.view('alice').seen,['b']);
 assert.equal(p.state.position,23);
 p.advance();assert.throws(()=>p.insert('alice','b'),/本轮/);
 p.setNoRepeat(false);p.insert('alice','b');
 assert.equal(p.state.trackId,'b');assert.deepEqual(p.view('alice').seen,[]);
});
