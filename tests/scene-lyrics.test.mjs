import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneLyricState} from '../public/scene-lyrics.mjs';
test('cover lyrics follow playback, rewind and next line without stale characters',()=>{
 const lines=[{time:2,text:'音乐在这里'},{time:7,text:'下一句'}];
 assert.equal(sceneLyricState(lines,0,12).text,'');
 assert.equal(sceneLyricState(lines,4,12).lit,3);
 assert.equal(sceneLyricState(lines,2,12).lit,1);
 assert.equal(sceneLyricState(lines,7,12).text,'下一句');
 assert.equal(sceneLyricState([],8,12).lit,0);
});
test('enhanced lyrics use supplied word timestamps',()=>{
 const lines=[{time:1,text:'你好',words:[{time:1,text:'你'},{time:3,text:'好'}]},{time:5,text:'再见'}];
 const result=sceneLyricState(lines,2,10);assert.equal(result.precise,true);assert.equal(result.lit,1);
});
