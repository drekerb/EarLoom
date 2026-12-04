import {test} from 'node:test';import assert from 'node:assert/strict';import {lyricSongDetails,normalizeLyrics,parseLyrics,playbackLyricTimeline} from '../lib/lyrics.mjs';import {lyricBreak,lyricFallbackPhase,lyricProgress,lyricTimings} from '../public/lyric-progress.mjs';
test('ordinary LRC progressively highlights and identifies estimated timing',()=>{const lines=parseLyrics('[00:10]你好世界\n[00:14]下一句');assert.ok(lyricProgress(lines,0,12,30).percent>50);assert.equal(lyricProgress(lines,0,12,30).precise,false);assert.equal(lyricProgress(lines,0,9,30).percent,0);assert.equal(lyricProgress(lines,0,15,30).percent,100);});
test('enhanced LRC preserves actual word timestamps and removes markup',()=>{const lines=parseLyrics('[offset:500]\n[00:10]<00:10>你<00:11>好<00:13>世界\n[00:15]下一句');assert.equal(lines[0].text,'你好世界');assert.equal(lines[0].words[0].time,10.5);const progress=lyricProgress(lines,0,11.5,30);assert.equal(progress.precise,true);assert.equal(progress.percent,25);assert.equal(lyricProgress(lines,0,15.5,30).percent,100);});

test('a line starts on its timestamp and a short phrase never stretches through a long interlude',()=>{const lines=[{time:10,text:'你好世界'},{time:40,text:'下一句'}];const onset=lyricProgress(lines,0,10,60);assert.equal(onset.revealed,1);assert.equal(onset.current,0);assert.equal(onset.precise,false);assert.equal(lyricProgress(lines,0,13,60).percent,100);assert.equal(lyricProgress(lines,0,13,60).current,-1);assert.equal(lyricProgress(lines,0,9,60).revealed,0);});

test('bilingual lyrics keep the original on the clock and associate unsung translations',()=>{
 const lines=parseLyrics('[00:03.000]<00:03.00>Rain <00:04.00>is coming\n[00:03.010]雨将落下\n[00:07]The sky turns gray\n[00:08]译：天空渐暗\n[00:12]\n[00:18]真的在唱中文');
 assert.deepEqual(lines.map(line=>[line.time,line.text,line.translation]),[
  [3,'Rain is coming','雨将落下'],[7,'The sky turns gray','天空渐暗'],[12,'',undefined],[18,'真的在唱中文',undefined]
 ]);
 assert.ok(lyricProgress(lines,1,8,22).percent>0);
 assert.equal(lines[0].words[1].time,4);
 assert.deepEqual(normalizeLyrics(lines),lines);
});

test('structured translation flags stay auxiliary and Japanese lyrics remain primary',()=>{
 const original={time:1,text:'君を待つ'};
 const lines=normalizeLyrics([{time:1,text:'等你',isTranslation:true},original,{time:4,text:'心が揺れる'},{time:8,text:'我在唱中文'}]);
 assert.deepEqual(lines,[{...original,translation:'等你'},{time:4,text:'心が揺れる'},{time:8,text:'我在唱中文'}]);
});

test('imported line-only lyrics reveal one glyph at a time with estimated timing',()=>{
 const raw='[00:10]The clouds drift home\n[00:10.01]云朵归家\n[00:20]Another line';
 const local=parseLyrics(raw,{lineOnly:true});
 const online=parseLyrics(raw);
 assert.equal(local[0].translation,'云朵归家');
 assert.equal(lyricProgress(local,0,10.2,30).precise,false);
 assert.equal(lyricProgress(local,0,10.2,30).revealed,1);
 assert.ok(lyricProgress(online,0,10.2,30).percent<25);
});
test('enhanced local LRC keeps a pause between sung words',()=>{
 const local=parseLyrics('[00:00]<00:00>Rain <00:01><00:03.80>is <00:04.20>coming<00:05>',{lineOnly:true});
 const duringPause=lyricProgress(local,0,2.4,10);
 assert.equal(duringPause.precise,true);
 assert.equal(duringPause.revealed,5);
 assert.equal(duringPause.current,-1);
 assert.equal(lyricBreak(local,0,2.4,10,duringPause),'pause');
 assert.equal(lyricFallbackPhase(local,0),'');
 assert.equal(lyricProgress(local,0,3.2,10).percent,duringPause.percent);
 assert.ok(lyricProgress(local,0,4.0,10).percent>duringPause.percent);
});

test('a layout space cannot shorten the sung duration of a calibrated character',()=>{
 const words=[
  {time:165.931,end:166.334,text:'多'},
  {time:166.334,end:167.499,text:'远 '},
  {time:176.608,end:177.064,text:'多'},
  {time:177.064,end:178.783,text:'远'},
 ];
 const lines=[{time:165.931,text:'多远  多远',words}];
 const original=structuredClone(words);
 const {glyphs,end}=lyricTimings(lines,0,183);
 assert.deepEqual(glyphs[1],{text:'远',start:166.334,end:167.499});
 assert.deepEqual(glyphs[2],{text:' ',start:167.499,end:167.499});
 assert.equal(lyricProgress(lines,0,167.2,183).current,1);
 const pause=lyricProgress(lines,0,172,183);
 assert.equal(pause.current,-1);
 assert.equal(lyricBreak(lines,0,172,183,pause),'pause');
 assert.equal(glyphs[lyricProgress(lines,0,176.608,183).current].text,'多');
 assert.equal(lyricProgress(lines,0,end,183).percent,100);
 assert.deepEqual(words,original);
});

test('instrumental cues are consolidated and trusted word ends create actual blank sections',()=>{
 const lines=playbackLyricTimeline(parseLyrics('[00:03.000]<00:03.000>Rain<00:03.250><00:05.000> falls<00:06.000>\n[00:09]♪\n[00:11]（间奏）\n[00:14]Begin again'));
 assert.deepEqual(lines.map(l=>[l.time,l.instrumental||false]),[[0,true],[3,false],[6,true],[14,false]]);
 assert.equal(lyricProgress(lines,1,4,18).current,-1);
 assert.equal(lines[2].text,'');
 assert.equal(lyricBreak(lines,0,1,18),'intro');
 assert.equal(lyricBreak(lines,2,8,18),'interlude');
 assert.equal(lyricFallbackPhase(lines,2),'interlude');
 assert.equal(lyricFallbackPhase(lines,3),'');
 const onset=lyricProgress(lines,3,14,18);
 assert.equal(onset.revealed,1);
 assert.equal(onset.current,0);
});

test('an imported title and credits are part of the intro while sung title words stay playable',()=>{
 const track={title:'微光',artist:'歌者'};
 const parsed=parseLyrics('[00:00]歌者 - 微光\n[00:04]作曲：某曲\n[00:06]作词：某词\n[00:18]微光\n[00:28]又一行');
 const result=playbackLyricTimeline(parsed,{track,lineOnly:true});
 assert.deepEqual(result.slice(0,4).map(line=>line.text),['微光','作曲：某曲','作词：某词','演唱：歌者']);
 assert.deepEqual(result.slice(0,3).map(line=>line.time),[0,4,6]);
 assert.equal(lyricFallbackPhase(result,1),'intro');
 assert.equal(lyricBreak(result,1,5,30),'intro');
 assert.equal(lyricProgress(result,1,4,30).revealed,1);
 assert.equal(result[4].time,18);
 assert.equal(result[4].text,'微光');
 assert.equal(lyricFallbackPhase(result,4),'');
 assert.equal(lyricProgress(result,4,18,30).revealed,1);
});

test('a timed translation preceding its original does not attach to the previous verse',()=>{
 const source='[00:03]Rain is coming\n[00:08]译文：天空渐暗\n[00:08]<00:08>Sky <00:09>turns gray\n[00:12]译文收藏于此';
 const lines=parseLyrics(source);
 assert.deepEqual(lines.map(({time,text,translation})=>[time,text,translation]),[
  [3,'Rain is coming',undefined],[8,'Sky turns gray','天空渐暗'],[12,'译文收藏于此',undefined]
 ]);
 assert.equal(lines[1].words[1].time,9);
});

test('credits without a sung line remain available as song information',()=>{
 const track={title:'微光',artist:'歌者',album:'夜曲'};
 const source='[00:00]作词：某词\n[00:01]作曲：某曲\n[00:03]♪';
 const lines=playbackLyricTimeline(parseLyrics(source),{track});
 assert.deepEqual(lines,[]);
 assert.equal(lyricFallbackPhase(lines,-1),'no-lyrics');
 assert.deepEqual(lyricSongDetails(track,source),['歌者','夜曲','作词：某词','作曲：某曲']);
});
