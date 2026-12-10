import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
import {PreferenceStore} from '../lib/preferences.mjs';import {defaults,mergePreferences} from '../public/preferences-model.mjs';import {hasArtwork,artworkUrl,artworkKey} from '../public/track-art.mjs';import {placeDownload} from '../lib/online-music.mjs';
test('online image metadata is usable on every playback surface without a local cover hash',()=>{const t={id:'online-abc',online:true,image:'https://image.example/cover.jpg',cover:''};assert.equal(hasArtwork(t),true);assert.equal(artworkUrl(t),'/api/online/tracks/online-abc/image');assert.ok(artworkKey(t).includes(t.image));assert.equal(hasArtwork({id:'local',cover:''}),false);assert.match(artworkUrl({id:'local',cover:'hash'},true),/size=small/);});
test('settings persist safely and reject conflicting hotkeys while preserving unrelated sections',async()=>{const folder=await mkdtemp(path.join(os.tmpdir(),'minelink-settings-'));try{const store=new PreferenceStore(folder);await store.load();await store.update({windowLyrics:{size:40},audio:{eq:[1,2,3,4,5]}});const next=new PreferenceStore(folder);await next.load();assert.equal(next.value.windowLyrics.size,40);assert.deepEqual(next.value.audio.eq,[1,2,3,4,5]);await assert.rejects(()=>next.update({hotkeys:{bindings:{next:defaults.hotkeys.bindings.toggle}}}),/同一个/);assert.equal(next.value.hotkeys.bindings.next,defaults.hotkeys.bindings.next);const result=mergePreferences(next.value,{desktopLyrics:{opacity:0},visual:{quality:'low'}});assert.equal(result.desktopLyrics.opacity,.2);assert.equal(result.visual.quality,'low');assert.equal(result.windowLyrics.size,40);}finally{await rm(folder,{recursive:true,force:true});}});
test('same-name downloads never replace an existing music file',async()=>{const folder=await mkdtemp(path.join(os.tmpdir(),'minelink-name-'));try{await writeFile(path.join(folder,'song.mp3'),'original');await writeFile(path.join(folder,'a.part'),'new-a');await writeFile(path.join(folder,'b.part'),'new-b');const results=await Promise.all([placeDownload(path.join(folder,'a.part'),folder,'song','.mp3'),placeDownload(path.join(folder,'b.part'),folder,'song','.mp3')]);assert.notEqual(results[0],results[1]);assert.equal(await readFile(path.join(folder,'song.mp3'),'utf8'),'original');assert.deepEqual(new Set(await Promise.all(results.map(p=>readFile(p,'utf8')))),new Set(['new-a','new-b']));}finally{await rm(folder,{recursive:true,force:true});}});

test('taskbar display controls persist independently from floating lyrics and clamp unsafe sizes',async()=>{const folder=await mkdtemp(path.join(os.tmpdir(),'minelink-taskbar-prefs-'));try{const store=new PreferenceStore(folder);await store.load();await store.update({taskbarLyrics:{enabled:true,showNext:true,showTranslation:true,spectrum:'no-lyrics',scroll:false,shadow:false,coverSize:200,coverGap:13,coverRadius:11,lyricOffset:1.2}});const reopened=new PreferenceStore(folder);await reopened.load();const t=reopened.value.taskbarLyrics;assert.equal(t.showNext,true);assert.equal(t.showTranslation,true);assert.equal(t.spectrum,'no-lyrics');assert.equal(t.scroll,false);assert.equal(t.shadow,false);assert.equal(t.coverSize,80);assert.equal(t.coverGap,13);assert.equal(t.coverRadius,11);assert.equal(t.lyricOffset,1.2);assert.deepEqual(reopened.value.desktopLyrics,defaults.desktopLyrics);await reopened.update({taskbarLyrics:{enabled:false}});assert.equal(reopened.value.taskbarLyrics.showNext,true);}finally{await rm(folder,{recursive:true,force:true});}});

test('custom defaults preserve the initial profile, snapshot queued edits, and restore only the requested section',async()=>{
 const folder=await mkdtemp(path.join(os.tmpdir(),'earloom-default-profile-'));
 try{
  const base=mergePreferences(defaults,{taskbarLyrics:{width:930},desktopLyrics:{opacity:1}});
  const store=new PreferenceStore(folder,base);
  assert.equal((await store.load()).taskbarLyrics.width,930);
  const first=store.update({desktopLyrics:{style:'glass-text',size:37}});
  const save=store.saveDefaults();
  const after=store.update({desktopLyrics:{size:24},taskbarLyrics:{width:500}});
  await Promise.all([first,save,after]);
  const reopened=new PreferenceStore(folder,base);await reopened.load();
  assert.equal(reopened.value.desktopLyrics.size,24);
  await reopened.reset('desktopLyrics');
  assert.equal(reopened.value.desktopLyrics.size,37);
  assert.equal(reopened.value.desktopLyrics.style,'glass-text');
  assert.equal(reopened.value.taskbarLyrics.width,500);
  await reopened.reset('taskbarLyrics');
  assert.equal(reopened.value.taskbarLyrics.width,930);
 }finally{await rm(folder,{recursive:true,force:true});}
});

test('factory hotkeys restore independently of the saved user defaults',async()=>{
 const folder=await mkdtemp(path.join(os.tmpdir(),'earloom-factory-hotkeys-'));
 try{
  const store=new PreferenceStore(folder);
  await store.update({hotkeys:{bindings:{toggle:'Control+Shift+P'}}});
  await store.saveDefaults();
  await store.reset('hotkeys',{factory:true});
  assert.equal(store.value.hotkeys.bindings.toggle,'Control+Alt+P');
  await store.reset('hotkeys');
  assert.equal(store.value.hotkeys.bindings.toggle,'Control+Shift+P');
 }finally{await rm(folder,{recursive:true,force:true});}
});
test('auto play on launch defaults off and accepts an explicit opt-in',()=>{
 assert.equal(defaults.general.autoPlayOnLaunch,false);
 assert.equal(mergePreferences(defaults,{general:{autoPlayOnLaunch:true}}).general.autoPlayOnLaunch,true);
});
