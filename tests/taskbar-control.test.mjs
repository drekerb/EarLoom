import test from 'node:test';
import assert from 'node:assert/strict';
import control from '../desktop/taskbar-control.cjs';
import {NativePlayer} from '../lib/native-player.mjs';
import {defaults,mergePreferences,taskbarStatusText} from '../public/preferences-model.mjs';

test('native panel cannot control a different song or send arbitrary commands',()=>{
 const message={type:'control',trackId:'song',action:'next'};
 assert.deepEqual(control(message,'song'),{type:'action',action:'next'});
 assert.equal(control(message,'other'),null);
 assert.equal(control(message,null),null);
 for(const action of ['quit','minimal','download','mode-shuffle'])assert.equal(control({...message,action},'song'),null);
 for(const position of [NaN,Infinity,-1,'12',null])assert.equal(control({...message,action:'seek',position},'song'),null);
 assert.deepEqual(control({...message,action:'seek',position:12.5},'song'),{type:'action',action:'seek',position:12.5});
});

test('taskbar status reflects disabled and idle states without stale enabled text',()=>{
 assert.match(taskbarStatusText(false,{status:'embedded'}),/已关闭/);
 assert.match(taskbarStatusText(true,{status:'off'}),/正在启用/);
 assert.match(taskbarStatusText(true,{status:'idle',painted:false}),/自动隐藏/);
 assert.match(taskbarStatusText(true,{status:'embedded',painted:false}),/无法/);
 assert.match(taskbarStatusText(true,{status:'embedded',painted:true}),/已嵌入/);
 assert.match(taskbarStatusText(true,{status:'taskbar-hidden',shellAutoHide:true}),/唤出后显示歌词/);
});

test('panel seek changes actual player position, clamps to duration and preserves queue modes',()=>{
 const sent=[],saved=[];
 const player=new NativePlayer({root:'.',dataRoot:'.',port:0,lookupTrack:()=>null,onQuit:()=>{},writePlayback:(uid,value)=>saved.push(value)});
 player.bridge={send:command=>sent.push(command)};player.ownerId='owner';player.queue=['song','next'];player.repeat=2;
 player.state={...player.state,trackId:'song',position:10,duration:90,opened:true};
 player.receive({type:'action',action:'seek',position:999});
 assert.deepEqual(sent.at(-1),{type:'seek',position:90});
 assert.equal(player.state.position,90);assert.equal(saved.at(-1).position,90);
 assert.equal(player.repeat,2);assert.deepEqual(player.queue,['song','next']);
 player.receive({type:'action',action:'seek',position:NaN});assert.equal(sent.length,1);
 player.receive({type:'action',action:'seek',position:-5});assert.equal(sent.at(-1).position,0);
});

test('native panel and auto-hide preferences keep lyric windows disabled until explicitly enabled',()=>{
 assert.equal(defaults.taskbarLyrics.enabled,false);assert.equal(defaults.desktopLyrics.taskbar,false);
 const changed=mergePreferences(defaults,{taskbarLyrics:{controlPanel:false,autoHide:false}});
 assert.equal(changed.taskbarLyrics.controlPanel,false);assert.equal(changed.taskbarLyrics.autoHide,false);
 assert.equal(changed.taskbarLyrics.enabled,false);assert.deepEqual(changed.desktopLyrics,defaults.desktopLyrics);
 for(const monitor of ['primary','all','display:0','display:15'])assert.equal(mergePreferences(defaults,{taskbarLyrics:{monitor}}).taskbarLyrics.monitor,monitor);
 for(const monitor of ['display:99','display:-1','file:///x',null])assert.equal(mergePreferences(defaults,{taskbarLyrics:{monitor}}).taskbarLyrics.monitor,'primary');
});
