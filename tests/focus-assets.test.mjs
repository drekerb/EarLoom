import {test} from 'node:test';import assert from 'node:assert/strict';import {focusAsset,embeddedFocusUrl} from '../lib/focus-assets.mjs';
test('focus chunks are restricted to generated public assets',()=>{
 assert.match(focusAsset('C:/MineLink/public','/folia-full/chunks/mode-ABC.mjs').file,/mode-ABC\.mjs$/);
 assert.equal(focusAsset('C:/MineLink/public','/folia-full/nebbia-strokes.json').type,'application/json; charset=utf-8');
 assert.equal(focusAsset('C:/MineLink/public','/folia-full/other.json'),null);
 for(const unsafe of ['/folia-full/../data/preferences.json','/folia-full/%2e%2e/server.mjs','/folia-full/.hidden.js','/folia-full/chunk.exe','/folia-full/C:/x.js'])assert.equal(focusAsset('C:/MineLink/public',unsafe),null);
});
test('embedded focus background rejects local services and escapes HTML without fetching',()=>{
 for(const unsafe of ['file:///C:/test','javascript:alert(1)','https://localhost/test','http://127.0.0.1:4318/','https://192.168.1.1','https://user:pass@example.com'])assert.throws(()=>embeddedFocusUrl(unsafe));
 const result=embeddedFocusUrl('https://example.com/?label=%22hello%22&mode=1');assert.equal(result.origin,'https://example.com');assert.ok(result.html.includes('&amp;mode=1'));assert.ok(result.html.includes('sandbox="allow-scripts"'));assert.ok(!result.html.includes('allow-same-origin'));
});
