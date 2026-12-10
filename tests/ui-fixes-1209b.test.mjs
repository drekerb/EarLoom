import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('library header keeps the theme background and both separator lines',async()=>{
 const css=await readFile('public/liquid-glass.css','utf8');
 assert.match(css,/\.track-head\{[^}]*background:var\(--bg\)[^}]*border-top:1px solid var\(--line\)[^}]*border-bottom:1px solid var\(--line\)/);
 assert.match(css,/\.track-table:has\(> \.track-head\)\{border-top:0\}/);
});

test('library songs are sortable and drag starts as soon as the pointer moves',async()=>{
 const app=await readFile('public/app.js','utf8');
 const drag=await readFile('public/playlist-drag.mjs','utf8');
 const css=await readFile('public/liquid-glass.css','utf8');
 assert.match(app,/sortView=playlist\?playlist\.id:\(state\.view==='library'\?'library':null\)/);
 assert.match(app,/data-sort-playlist="'\+sortView\+'"/);
 assert.match(app,/data-sort-track="'\+t\.id\+'"/);
 assert.match(drag,/const activationDistance=6;/);
 assert.match(drag,/if\(Math\.hypot\(event\.clientX-g\.x,event\.clientY-g\.y\)<=activationDistance\)/);
 assert.match(drag,/row\.classList\.add\('row-press'\)/);
 assert.match(css,/\.track-row\[data-sort-track\]\.row-press\{scale:\.984/);
});
test('drag targets use stable row geometry instead of hit-testing the floating row',async()=>{
 const drag=await readFile('public/playlist-drag.mjs','utf8');
 const css=await readFile('public/liquid-glass.css','utf8');
 assert.doesNotMatch(drag,/elementFromPoint/);
 assert.match(drag,/const pointerY=clientY-origin\.getBoundingClientRect\(\)\.top/);
 assert.match(drag,/const key=target\.dataset\.sortTrack\+':'\+\(after\?'after':'before'\)/);
 assert.match(drag,/if\(key!==g\.targetKey\)/);
 assert.match(css,/\.track-row\.drag-song\{[^}]*transition:none/);
});

test('memory percentage uses byte-consistent units',async()=>{
 const main=await readFile('desktop/main.cjs','utf8');
 assert.match(main,/const ramTotalBytes=os\.totalmem\(\)/);
 assert.match(main,/totalBytes\/ramTotalBytes\*1000/);
 assert.match(main,/ramTotalMB:mb\(ramTotalBytes\)/);
 assert.doesNotMatch(main,/mb\(ramMB\)/);
});

test('settings glass stays blurred when the window loses focus',async()=>{
 const css=await readFile('public/settings-dialog.css','utf8');
 const app=await readFile('public/app.js','utf8');
 assert.doesNotMatch(css,/data-window-focused=false|data-activity=covered/);
 assert.match(css,/\.settings-veil\{[^}]*backdrop-filter:var\(--settings-veil-blur\)/);
 assert.match(css,/mask-image:linear-gradient\(to top,transparent 0 calc\(var\(--player\) \+ 14px\)/);
 assert.match(app,/settingsVeil\.hidden=false/);
 assert.match(app,/settingsVeil\.hidden=true/);
});

test('custom theme background keeps its frame while the window is unfocused',async()=>{
 const source=await readFile('public/theme-background.mjs','utf8');
 assert.doesNotMatch(source,/addEventListener\('blur',\(\)=>unload/);
 assert.match(source,/if\(media\.tagName==='VIDEO'&&inactive\)media\.pause\(\)/);
 assert.match(source,/addEventListener\('focus',\(\)=>\{sync\(\);if\(media\?\.tagName==='VIDEO'\)media\.play\(\)/);
});

test('download settings no longer expose the playback-order control',async()=>{
 const accounts=await readFile('public/platform-accounts.mjs','utf8');
 const theme=await readFile('public/theme.css','utf8');
 assert.doesNotMatch(accounts,/platform-playback-order|播放顺序/);
 assert.doesNotMatch(theme,/platform-playback-order/);
});
