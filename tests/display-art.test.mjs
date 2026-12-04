import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCoverSession} from '../public/display-art.mjs';
test('decorative art changes on entering, never replaces song data or playback order',()=>{
 const tracks=[{id:'a',cover:'A'},{id:'b',cover:'B'},{id:'c',cover:'C'}];
 const queue=['c','a','b'],before=structuredClone({tracks,queue});const art=createCoverSession(()=>0);
 const first=art.pick('card',tracks,tracks[0]);assert.equal(first.id,'b');assert.equal(art.pick('card',tracks,tracks[0]).id,'b');
 art.begin();assert.equal(art.pick('card',tracks,tracks[0]).id,'c');
 assert.deepEqual({tracks,queue},before);
 art.reset();assert.equal(art.pick('card',tracks,tracks[0]).id,'b');
});
test('matching covers are excluded; a library with no alternate artwork uses the placeholder',()=>{
 const art=createCoverSession();assert.equal(art.pick('card',[{id:'a',cover:'same'},{id:'b',cover:'same'}],{id:'a',cover:'same'}),null);
 assert.equal(art.pick('playlist',[]),null);
});
