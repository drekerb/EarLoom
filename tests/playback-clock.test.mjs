import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NativeAudio} from '../public/native-audio.mjs';
test('stale playback snapshots cannot rewind lyrics; explicit backward seeks still work',()=>{
 globalThis.document=new EventTarget();globalThis.window=new EventTarget();
 const audio=new NativeAudio({request:async()=>({}),getMode:()=>({}),onError:()=>{}});
 try{
  audio.consume({trackId:'a',position:10,duration:100,opened:true,paused:false});
  audio.received-=700;
  audio.consume({trackId:'a',position:10.2,duration:100,opened:true,paused:false});
  assert.ok(audio.currentTime>=10.7);
  audio.currentTime=3;
  audio.consume({trackId:'a',position:11,duration:100,opened:true,paused:false});
  assert.ok(audio.currentTime<4);
  audio.consume({trackId:'a',position:3.1,duration:100,opened:true,paused:false});
  assert.ok(audio.currentTime<4);
  audio.consume({trackId:'b',position:0,duration:200,opened:true,paused:false});
  assert.ok(audio.currentTime<1);
  audio.consume({trackId:'b',generation:1,position:199,duration:200,opened:true,paused:false});
  audio.consume({trackId:'b',generation:2,position:0,duration:200,opened:true,paused:false});
  assert.ok(audio.currentTime<1,'single-song repeat must restart its clock');
 }finally{delete globalThis.document;delete globalThis.window;}
});

test('timestamped samples correct a drifted clock and buffering does not advance lyrics',()=>{globalThis.document=new EventTarget();globalThis.window=new EventTarget();const audio=new NativeAudio({request:async()=>({}),getMode:()=>({}),onError:()=>{}});try{const sample={trackId:'a',generation:1,position:20,duration:100,opened:true,paused:false,advancing:true,sampledAt:Date.now()-200};audio.consume(sample);assert.ok(audio.currentTime>=20.19&&audio.currentTime<20.4);audio.received-=3000;audio.consume({...sample,position:20.5,sampledAt:Date.now()});assert.ok(audio.currentTime<20.6,'authoritative audio clock must correct excessive UI extrapolation');audio.consume({...sample,position:21,advancing:false,sampledAt:Date.now()});audio.received-=2000;assert.equal(audio.currentTime,21);}finally{delete globalThis.document;delete globalThis.window;}});
