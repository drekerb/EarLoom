import {test} from 'node:test';import assert from 'node:assert/strict';import {deflateSync} from 'node:zlib';import {krcToLrc,yrcToLrc,fetchOnlineLyrics,alignCatalogLyrics} from '../lib/online-lyrics.mjs';import {parseLyrics,playbackLyricTimeline} from '../lib/lyrics.mjs';import {shortcutAction} from '../public/shortcuts.mjs';import {defaults,mergePreferences} from '../public/preferences-model.mjs';
test('KRC real word offsets and pauses survive conversion',()=>{const key=[0x40,0x47,0x61,0x77,0x5e,0x32,0x74,0x47,0x51,0x36,0x31,0x2d,0xce,0xd2,0x6e,0x69],bytes=deflateSync(Buffer.from('[12000,9000]<0,300,0>你<7000,2000,0>好'));for(let i=0;i<bytes.length;i++)bytes[i]^=key[i%16];const rows=parseLyrics(krcToLrc(Buffer.concat([Buffer.from('krc1'),bytes]).toString('base64')));assert.equal(rows[0].text,'你好');assert.equal(rows[0].words[0].end,12.3);assert.equal(rows[0].words[1].time,19);assert.equal(rows[0].words[1].end,21);});
test('provider lyric fetching keeps IDs and converts Kuwo timestamps',async()=>{const rows=parseLyrics(await fetchOnlineLyrics({source:'kw',rid:'123'},async url=>{assert.match(url,/musicId=123/);return {data:{lrclist:[{time:'12.34',lineLyric:'你好'}]}};}));assert.equal(rows[0].time,12.34);assert.equal(rows[0].text,'你好');});
test('local/global bindings are independent, editable and avoid double firing',()=>{const p=mergePreferences(defaults,{localKeys:{bindings:{next:'Control+Shift+J'}},hotkeys:{bindings:{next:'Control+Alt+F8'}}});const event={key:'j',ctrlKey:true,shiftKey:true,target:{closest:()=>null}};assert.equal(shortcutAction(event,p.localKeys),'next');assert.equal(shortcutAction({...event,key:'ArrowRight',ctrlKey:true,shiftKey:false},p.localKeys),null);assert.equal(shortcutAction(event,p.localKeys,[{registered:true,accelerator:'Control+Shift+J'}]),null);assert.equal(p.hotkeys.bindings.next,'Control+Alt+F8');});
import {NativePlayer} from '../lib/native-player.mjs';
test('minimal tray mode actions preserve the player single/shuffle rules',()=>{const player=new NativePlayer({root:'',dataRoot:'',port:0,lookupTrack:(uid,id)=>({id,title:id,hash:id,ext:'.mp3'}),onQuit:()=>{}});player.send=()=>true;player.ownerId='u';player.queue=['a','b'];player.state={trackId:'a',volume:0,paused:false};player.receive({type:'action',action:'mode-single'});assert.equal(player.repeat,2);player.advance(1);assert.equal(player.state.trackId,'a');player.receive({type:'action',action:'mode-shuffle'});player.advance(1);assert.equal(player.shuffle,true);assert.equal(player.state.trackId,'b');player.receive({type:'action',action:'mode-sequence'});assert.equal(player.repeat,0);assert.equal(player.shuffle,false);});
import {eventAccelerator,validateShortcut} from '../public/preferences-model.mjs';
test('hotkey recording and runtime share support for Space, navigation and function keys',()=>{for(const [key,code,expected] of [[' ','Space','Control+Space'],['Enter','Enter','Control+Enter'],['Home','Home','Control+Home'],['F13','F13','Control+F13'],['F24','F24','Control+F24'],['ArrowLeft','ArrowLeft','Control+Left'],['!','Digit1','Control+1']]){const event={key,code,ctrlKey:true,target:{closest:()=>null}};assert.equal(eventAccelerator(event),expected);validateShortcut(expected,'hotkeys');assert.equal(shortcutAction(event,{enabled:true,bindings:{next:expected}}),'next');}validateShortcut('F5','hotkeys');});
test('bad and duplicate hotkeys return actionable client errors and preserve existing preferences',()=>{for(const [scope,value,expected] of [['hotkeys','Space',/Ctrl/],['hotkeys','Alt+F4',/系统保留/],['localKeys','Control+UNKNOWN',/暂不支持/],['hotkeys',defaults.hotkeys.bindings.previous,/上一首/]]){assert.throws(()=>mergePreferences(defaults,{[scope]:{bindings:{next:value}}}),error=>error.status===400&&expected.test(error.message));}assert.equal(defaults.hotkeys.bindings.next,'Control+Alt+Right');});

test('YRC carries the provider start and end times into enhanced lyrics',()=>{
 const [line]=parseLyrics(yrcToLrc('[71500,4200](71640,240,0)星(75100,450,0)落'));
 assert.deepEqual(line.words.map(w=>[w.time,w.end]),[[71.64,71.88],[75.1,75.55]]);
});

test('catalog calibration preserves local translations and tags during repeated choruses',()=>{
 const verse=(time,text)=>({time,text});
 const timed=(time,text)=>({time,text,words:[{time,text,end:time+.5}]});
 const local=[verse(0,'作词：某人'),{...verse(12,'回声'),translation:'Echo'},verse(24,'再次'),verse(36,'回声'),verse(47,'结束'),verse(57,'母带师：某人')];
 const wrong=[timed(3,'回声'),timed(16,'再次'),timed(25,'回声'),timed(28,'结束')];
 assert.equal(alignCatalogLyrics(local,wrong),null);
 const right=[timed(12.1,'回声'),timed(24.1,'再次'),timed(36.1,'回声'),timed(47.1,'结束')];
 const result=alignCatalogLyrics(local,right);
 assert.equal(result.alignedLines,4);
 assert.equal(result.lines[1].translation,'Echo');
 assert.deepEqual(result.lines.filter(l=>l.text==='回声').map(l=>l.words[0].time),[12.1,36.1]);
 const gaps=playbackLyricTimeline(result.lines).filter(l=>l.instrumental);
 assert.equal(gaps[0].time,0);
 assert.equal(gaps.at(-1).time,47.6);
});
