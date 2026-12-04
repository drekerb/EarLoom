import test from 'node:test';import assert from 'node:assert/strict';import {musicdlResult,musicdlSupports} from '../lib/musicdl-downloads.mjs';
test('musicdl does not substitute another song or accept a private-network media URL',()=>{
 const track={source:'kg',rid:'ABC'},value={source:'kg',rid:'abc',url:'https://audio.example/song.mp3',format:'mp3',duration:239,headers:{Referer:'https://example.test',Cookie:'secret','x-debug':'secret'}};
 const r=musicdlResult(value,track);assert.equal(r.provider,'musicdl');assert.deepEqual(r.headers,{Referer:'https://example.test'});
 for(const changes of [{rid:'other'},{source:'wy'},{url:'http://127.0.0.1/private'},{format:'exe'}])assert.throws(()=>musicdlResult({...value,...changes},track));
 assert.equal(musicdlSupports({source:'qishui',mediaKind:'video'}),false);assert.equal(musicdlSupports({source:'apple'}),false);assert.equal(musicdlSupports(track),true);
});
