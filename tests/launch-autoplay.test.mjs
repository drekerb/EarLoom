import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('general settings expose launch auto play and boot honors the saved preference',async()=>{
 const ui=await readFile('public/preferences-ui.mjs','utf8');
 const app=await readFile('public/app.js','utf8');
 assert.match(ui,/input\('general\.autoPlayOnLaunch','打开软件时自动播放音乐'\)/);
 assert.match(app,/function autoPlayOnLaunch\(\)\{/);
 assert.match(app,/if\(!window\.minelinkPreferences\?\.general\?\.autoPlayOnLaunch\|\|!audio\.paused\)return;/);
 assert.match(app,/if\(!state\.current&&!visibleTracks\(\)\.length\)return;/);
 assert.match(app,/document\.dispatchEvent\(new Event\('minelink-ready'\)\);\s*void autoPlayOnLaunch\(\);/);
});
