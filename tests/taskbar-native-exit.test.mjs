import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {cleanFocusOptions} from '../public/focus-options.mjs';
import {cleanPreferences} from '../public/preferences-model.mjs';
const require=createRequire(import.meta.url);
test('installed font name survives saving in all three lyric scopes',()=>{const value=cleanPreferences({windowLyrics:{font:'Aa剑豪体'},desktopLyrics:{font:'Bahnschrift Light'},taskbarLyrics:{font:'Aa剑豪体'}});assert.equal(cleanFocusOptions({fontFamily:'Aa剑豪体'}).fontFamily,'Aa剑豪体');assert.equal(value.windowLyrics.font,'Aa剑豪体');assert.equal(value.desktopLyrics.font,'Bahnschrift Light');assert.equal(value.taskbarLyrics.font,'Aa剑豪体');assert.notEqual(cleanPreferences({taskbarLyrics:{font:'bad\nfont'}}).taskbarLyrics.font,'bad\nfont');});
test('native taskbar process has actually exited when disable resolves',async()=>{if(process.platform!=='win32')return;const host=require('../desktop/taskbar-host.cjs')({root:process.cwd(),onSettings(){}});await host.apply({enabled:true});const pid=host.status().pid;assert.ok(pid>0);for(let i=0;i<60&&host.status().status==='starting';i++)await new Promise(r=>setTimeout(r,50));assert.notEqual(host.status().status,'starting');assert.notEqual(host.status().status,'unavailable');await host.apply({enabled:false});assert.equal(host.status().pid,0);assert.throws(()=>process.kill(pid,0));});
