import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {playbackEnded} from '../public/lyric-progress.mjs';

test('a track played to its end is an outro, not a user pause',()=>{
 assert.equal(playbackEnded({duration:240,time:239.8,paused:true}),true);
 assert.equal(playbackEnded({duration:240,time:239.9,paused:false}),false);
 assert.equal(playbackEnded({duration:240,time:120,paused:true}),false);
 assert.equal(playbackEnded({duration:0,time:0,paused:true}),false);
 assert.equal(playbackEnded({duration:NaN,time:NaN,paused:true}),false);
 assert.equal(playbackEnded(null),false);
});

test('the centred title card switch lives in General settings and defaults to on',async()=>{
 const model=await readFile('public/preferences-model.mjs','utf8');
 assert.match(model,/general:\{showInterfaceNotes:true,[^}]*focusTitleCard:true/);
 const ui=await readFile('public/preferences-ui.mjs','utf8');
 assert.match(ui,/input\('general\.focusTitleCard','专注聆听片头显示居中标题'\)/);
 const stage=await readFile('public/focus-stage.mjs','utf8');
 assert.match(stage,/showTitleCard:window\.minelinkPreferences\?\.general\?\.focusTitleCard!==false/);
 assert.match(stage,/visualOptions\.showTitleCard===false\?state\.lyrics\.filter\(line=>!line\.titleCard\)/);
 const fallback=await readFile('public/immersive-lyric-fallback.mjs','utf8');
 assert.match(fallback,/panel\.hidden=!showTitle\|\|!track/);
 assert.match(stage,/lyricFallback\.update\(drawState,lyricIndex,visualOptions\.showTitleCard!==false\)/);
 const lyrics=await readFile('lib/lyrics.mjs','utf8');
 assert.match(lyrics,/text:track\.title,introInfo:true,titleCard:true/);
 const appearance=await readFile('public/focus-appearance.mjs','utf8');
 assert.doesNotMatch(appearance,/showTitleCard|showCredits/);
});

test('the focus stage keeps its own clock at the ending instead of freezing the last frame',async()=>{
 const stage=await readFile('public/focus-stage.mjs','utf8');
 assert.match(stage,/import \{lyricProgress,holdFinishedLyric,playbackEnded\}/);
 assert.match(stage,/const ended=playbackEnded\(state\)/);
 assert.match(stage,/const transportPaused=state\.paused&&!ended/);
 assert.match(stage,/const drawState=ended\|\|lyrics!==state\.lyrics\?\{\.\.\.state,lyrics,paused:ended\?false:state\.paused\}:state/);
 assert.match(stage,/if\(!transportPaused&&animate\)animationTime\+=/);
 assert.match(stage,/stage\.classList\.toggle\('focus-ending',ended\)/);
});
