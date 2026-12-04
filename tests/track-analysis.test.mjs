import {test} from 'node:test';import assert from 'node:assert/strict';import {alignRecognisedLyrics} from '../lib/ai-alignment.mjs';import {lyricProgress} from '../public/lyric-progress.mjs';import {analyseMotion,sampleMotion} from '../public/motion-profile.mjs';
test('recognised timestamps preserve a held word and silence before the next word',()=>{const r=alignRecognisedLyrics([{time:1,text:'爱你'}],[{text:'愛',timestamp:[1,4]},{text:'你',timestamp:[7,8]}]);assert.equal(r.alignedLines,1);assert.equal(lyricProgress(r.lines,0,5,10).revealed,1);assert.equal(lyricProgress(r.lines,0,5,10).current,-1);assert.equal(lyricProgress(r.lines,0,7.1,10).revealed,2);assert.equal(lyricProgress(r.lines,0,.5,10).revealed,0);});
test('unmatched line lyrics use visibly estimated progress and supplied word timings survive',()=>{const r=alignRecognisedLyrics([{time:2,text:'春天来了'},{time:8,text:'好',words:[{text:'好',time:8}]}],[]);assert.equal(r.lines[0].timingMode,'line');assert.equal(r.lines[1].timingMode,'provided');assert.equal(lyricProgress(r.lines,0,2.1,12).revealed,1);assert.equal(lyricProgress(r.lines,0,2.1,12).precise,false);});
test('automatic alignment only adds individually timed syllables and preserves prior times',()=>{
 const verified={time:8,text:'唱完',timingMode:'aligned',words:[{text:'唱',time:8,end:8.6},{text:'完',time:9,end:10}]};
 const base=[{time:1,text:'春天来了'},verified];
 const combined=alignRecognisedLyrics(base,[{text:'春天来了',timestamp:[1,5]}],{strict:true,duration:12});
 assert.equal(combined.alignedLines,0);
 assert.deepEqual(combined.lines,base);
 const result=alignRecognisedLyrics(base,[{text:'春',timestamp:[1,3]},{text:'天',timestamp:[3,3.5]},{text:'来',timestamp:[5,5.4]},{text:'了',timestamp:[5.5,6]}],{strict:true,duration:12});
 assert.equal(result.alignedLines,1);
 assert.deepEqual(result.lines[0].words.map(w=>[w.time,w.end]),[[1,3],[3,3.5],[5,5.4],[5.5,6]]);
 assert.deepEqual(result.lines[1],verified);
});
test('matching a later chorus cannot steal timestamps from the first chorus',()=>{const r=alignRecognisedLyrics([{time:1,text:'爱你'},{time:40,text:'爱你'}],[{text:'爱你',timestamp:[1,2]},{text:'爱你',timestamp:[40,42]}]);assert.deepEqual(r.lines.map(l=>l.time),[1,40]);});
test('motion comes from actual transients with song-specific strength and duration',()=>{const rate=16000,p=new Float32Array(rate*4);for(const [start,length,gain]of [[.5,.1,.8],[2,.6,.35]])for(let i=Math.floor(start*rate);i<(start+length)*rate;i++)p[i]=gain*Math.sin(i/rate*2*Math.PI*70);const profile=analyseMotion(p,rate);assert.ok(profile.beats.length>=2);assert.ok(new Set(profile.beats.map(b=>b.duration)).size>1);assert.ok(new Set(profile.beats.map(b=>b.strength)).size>1);assert.equal(sampleMotion(profile,3.9).onset,0);assert.equal(analyseMotion(new Float32Array(rate),rate).beats.length,0);});
import {watchTrackAnalysis} from '../public/track-analysis.mjs';
test('a late analysis response cannot replace the newly selected song',async()=>{let release;const pending=new Promise(r=>release=r);let active='old',applied=[];const old=watchTrackAnalysis('old',{api:()=>pending,current:()=>active,apply:r=>applied.push(r)});active='new';await watchTrackAnalysis('new',{api:async()=>({available:true,status:'ready',result:{alignedLines:1,totalLines:1,lines:[{text:'new'}]}}),current:()=>active,apply:r=>applied.push(r)});release({available:true,status:'ready',result:{lines:[{text:'old'}]}});await old;assert.deepEqual(applied.map(r=>r.lines[0].text),['new']);});
