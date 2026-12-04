import {test} from 'node:test';import assert from 'node:assert/strict';
import {cleanFocusOptions,readFocusOptions,focusDefaults} from '../public/focus-options.mjs';
import {LYRIC_STYLES} from '../public/focus-catalog.mjs';import {BACKGROUND_STYLES} from '../public/focus-background-catalog.mjs';
import {BUILTIN_VISUALIZER_MODES} from '../vendor/folia/upstream-0.7.27/types/visualizerModes.ts';
test('all original focus styles normalize and legacy preferences migrate',()=>{
 assert.deepEqual(readFocusOptions({getItem:()=>'{bad'}),focusDefaults);
 assert.deepEqual(LYRIC_STYLES.map(({id})=>id).sort(),[...BUILTIN_VISUALIZER_MODES,'metaphor'].sort());assert.equal(BACKGROUND_STYLES.length,6);
 for(const {id} of LYRIC_STYLES)assert.equal(cleanFocusOptions({lyrics:id}).lyrics,id);
 for(const {id} of BACKGROUND_STYLES)assert.equal(cleanFocusOptions({background:id}).background,id);
 assert.equal(cleanFocusOptions({lyrics:'word',background:'cover'}).lyrics,'still');
 assert.equal(cleanFocusOptions({background:'cover'}).background,'common');
 assert.equal(cleanFocusOptions({background:'mesh'}).backgroundTuning.latent.displayMode,'mesh');
 assert.equal(cleanFocusOptions({fontSize:200}).fontSize,100);assert.equal(cleanFocusOptions({barOffset:-10}).barOffset,16);
 assert.equal(readFocusOptions({getItem:key=>key==='minelink-focus-motion-v2'?'off':null}).motion,false);
});
