import {lyricProgress} from '../public/lyric-progress.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';import {foliaBands} from '../public/folia-bands.mjs';import {toFoliaLines} from '../public/folia-timing.mjs';
test('Folia band response is silence at zero, bounded at full signal and distinguishes frequencies',()=>{const silence=foliaBands(new Uint8Array(2048),48000,4096);assert.ok(Object.values(silence).every(v=>v===0));const full=foliaBands(new Uint8Array(2048).fill(255),48000,4096);assert.ok(Object.values(full).every(v=>v===1));const bass=new Uint8Array(2048);bass.fill(220,2,12);const low=foliaBands(bass,48000,4096);assert.ok(low.foliaBass>low.foliaVocal);assert.ok(low.foliaPower>0);assert.equal(low.foliaTreble,0);});
test('Folia adapter preserves real word ends and long gaps rather than stretching into silence',()=>{const lines=toFoliaLines([{time:1,text:'爱你',words:[{text:'爱',time:1,end:2},{text:'你',time:7,end:9}]}],12);assert.equal(lines[0].estimated,false);assert.deepEqual(lines[0].words.map(w=>[w.startTime,w.endTime]),[[1,2],[7,9]]);});
test('ordinary LRC has visible upstream weighted word entries marked estimated; durations vary by line',()=>{const lines=toFoliaLines([{time:1,text:'春天来了'},{time:5,text:'hello world'}],14);assert.equal(lines[0].estimated,true);assert.equal(lines[0].words.length,4);assert.ok(lines[0].words[1].startTime>lines[0].words[0].startTime);assert.notEqual(lines[0].words[0].endTime-lines[0].words[0].startTime,lines[1].words[0].endTime-lines[1].words[0].startTime);});

test('Folia gets the full timed duration of a word followed by layout space',()=>{
 const [line]=toFoliaLines([{time:4,text:'远 多',words:[{time:4,end:6,text:'远 '},{time:9,end:9.4,text:'多'}]}],12);
 assert.deepEqual(line.words,[{text:'远',startTime:4,endTime:6},{text:' ',startTime:6,endTime:6},{text:'多',startTime:9,endTime:9.4}]);
});

test('stage and Folia finish the same LRC line before a long gap or outro',()=>{
 const lines=[{time:88.14,text:'这句歌词结束后还有一段器乐'},{time:112.85,text:'下一句开始'}],duration=150;
 const focus=toFoliaLines(lines,duration);
 for(const [index,position] of [[0,107],[1,138]]){
  const stage=lyricProgress(lines,index,position,duration);
  assert.equal(stage.end,focus[index].endTime);
  assert.equal(stage.percent,100);
  assert.ok(focus[index].words.every(word=>word.endTime<position));
 }
});

test('Folia retains explicit word ends and bounds only the missing final end before an interlude',()=>{
 const lines=[{time:10,text:'你好',words:[{time:10,end:10.3,text:'你'},{time:10.6,text:'好'}]},{time:40,text:'下一句'}];
 const [first]=toFoliaLines(lines,60);
 assert.equal(first.words[0].endTime,10.3);
 assert.equal(first.endTime,lyricProgress(lines,0,12,60).end);
 assert.ok(first.endTime<12);
});
