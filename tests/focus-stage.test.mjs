import {test} from 'node:test';import assert from 'node:assert/strict';import {focusMoment} from '../public/focus-stage.mjs';
test('focus scene follows lyric timestamps rather than inventing song sections',()=>{const lines=[{time:10,text:'第一句'},{time:14,text:'第二句'},{time:32,text:'第三句'}];assert.equal(focusMoment(lines,3,60).waiting,true);assert.equal(focusMoment(lines,11,60).line,'第一句');assert.equal(focusMoment(lines,16,60).waiting,false);assert.equal(focusMoment(lines,23,60).waiting,true);assert.equal(focusMoment(lines,32,60).line,'第三句');assert.equal(focusMoment(lines,32,60).waiting,false);});
test('seeking backward and changing to tracks without lyrics resets the focus scene',()=>{const lines=[{time:2,text:'前面'},{time:20,text:'后面'}];assert.equal(focusMoment(lines,21,30).index,1);assert.equal(focusMoment(lines,3,30).index,0);const noLyrics=focusMoment([],4,30);assert.equal(noLyrics.index,-1);assert.equal(noLyrics.line,'');assert.equal(noLyrics.waiting,false);});

import {focusGlyphs,focusInterludeHold} from '../public/focus-stage.mjs';
import {lyricProgress,lyricTimings} from '../public/lyric-progress.mjs';
test('focus glyph reveal rewinds and handles a precise word boundary',()=>{
 const lyrics=[{time:2,text:'音乐在这里',words:[{time:2,text:'音'},{time:2.7,text:'乐'},{time:3.4,text:'在'},{time:4.1,text:'这'},{time:4.8,text:'里'}]},{time:7,text:'下一句'}];
 assert.deepEqual(focusGlyphs(focusMoment(lyrics,2,10)),{count:5,revealed:1,current:0});
 assert.equal(focusGlyphs(focusMoment(lyrics,3,10)).revealed,2);
 assert.equal(focusGlyphs(focusMoment(lyrics,2.1,10)).revealed,1);
 assert.equal(focusGlyphs(focusMoment(lyrics,7.2,10)).count,3);
 assert.deepEqual(focusGlyphs(focusMoment([],4,10)),{count:0,revealed:0,current:-1});
});

test('focus keeps a completed lyric through an interlude and switches at the next first glyph',()=>{
 const lines=[
  {time:0,text:'标题',introInfo:true},
  {time:4,text:'风起',words:[{time:4,end:4.4,text:'风'},{time:7,end:7.6,text:'起'}]},
  {time:7.5,text:'',instrumental:true,breakKind:'interlude'},
  {time:14,text:'雨落下',words:[{time:14.2,end:14.5,text:'雨'},{time:14.8,end:15,text:'落'},{time:15.5,end:16,text:'下'}]},
  {time:16,text:'',instrumental:true,breakKind:'interlude'},
  {time:19,text:'天晴'},
  {time:20,text:'',instrumental:true,breakKind:'outro'},
 ];
 const initial=structuredClone(lines);
 const hold=time=>focusInterludeHold(lines,lines.findLastIndex(line=>line.time<=time),time,22);
 assert.equal(hold(2),null);
 assert.equal(hold(5.5),null);
 assert.deepEqual(hold(7.55),{index:1,time:7.55});
 assert.deepEqual(hold(12),{index:1,time:7.6});
 assert.deepEqual(hold(14.19),{index:1,time:7.6});
 assert.deepEqual(lyricProgress(lines,1,hold(12).time,22),{percent:100,precise:true,revealed:2,current:-1,end:7.6});
 for(const [time,revealed] of [[14.2,1],[14.8,2],[15.5,3]]){
  assert.equal(hold(time),null);
  assert.equal(lyricProgress(lines,3,time,22).revealed,revealed);
 }
 assert.deepEqual(hold(17),{index:3,time:16});
 const outro=hold(21);
 assert.equal(outro.index,5);
 assert.equal(lyricProgress(lines,5,outro.time,22).percent,100);
 assert.deepEqual(hold(22),outro);
 assert.equal(hold(15.5),null);
 assert.equal(focusInterludeHold([],-1,10,22),null);
 assert.deepEqual(lines,initial);
});

test('focus holds the existing estimate for line-only lyrics',()=>{
 const lines=[
  {time:5,text:'雨下起来'},
  {time:9,text:'',instrumental:true,breakKind:'interlude'},
  {time:20,text:'雨停了'},
 ];
 const timeline=lyricTimings(lines,0,30);
 const held=focusInterludeHold(lines,1,17,30);
 assert.deepEqual(held,{index:0,time:timeline.end});
 assert.deepEqual(focusInterludeHold(lines,0,8.9,30),held);
 assert.equal(lyricProgress(lines,held.index,held.time,30).percent,100);
 assert.equal(focusInterludeHold(lines,2,20,30),null);
});

test('focus holds the last visible word when a timed blank spans the interlude',()=>{
 const words=[{time:5,end:7,text:'听'},{time:7,end:15,text:' '}];
 const lines=[
  {time:5,text:'听',words},
  {time:7,text:'',instrumental:true,breakKind:'interlude'},
  {time:15,text:'下一句'},
 ];
 assert.equal(lyricTimings(lines,0,20).end,15);
 assert.deepEqual(focusInterludeHold(lines,1,11,20),{index:0,time:7});
 assert.deepEqual(words,[{time:5,end:7,text:'听'},{time:7,end:15,text:' '}]);
});
