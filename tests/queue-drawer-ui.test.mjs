import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('the queue keeps its header outside the scrolling song list',async()=>{
 const html=await readFile('public/index.html','utf8');
 assert.match(html,/class="queue-head"/);
 assert.match(html,/class="queue-head-actions"/);
 assert.match(html,/class="queue-scroll"><div id="queue-list">/);
 const css=await readFile('public/liquid-glass.css','utf8');
 assert.match(css,/\.queue-drawer\{display:flex;flex-direction:column;overflow:hidden\}/);
 assert.match(css,/\.queue-scroll\{flex:1;min-height:0;overflow:auto\}/);
});

test('queue rows show album names and a real favourite control',async()=>{
 const app=await readFile('public/app.js','utf8');
 assert.match(app,/class="queue-album"/);
 assert.match(app,/class="queue-favorite/);
 assert.doesNotMatch(app,/class="icon-btn queue-favorite/);
 assert.match(app,/data-favorite="\$\{t\.id\}"/);
 assert.match(app,/data-online-like="\$\{t\.id\}"/);
 const css=await readFile('public/liquid-glass.css','utf8');
 assert.match(css,/\.queue-main \.queue-art\{width:38px;height:38px/);
 assert.match(css,/\.queue-favorite\{[^}]*opacity:0;pointer-events:none/);
 assert.match(css,/\.queue-item:hover \.queue-favorite/);
});

test('hovering a track row does not move it under the pointer',async()=>{
 const css=await readFile('public/depth.css','utf8');
 assert.match(css,/\.depth-on \.track-row:hover,\.depth-on \.track-row:focus-within\{background:#b4d5bf0e;transform:none;/);
});

test('glass blur survives an unfocused window',async()=>{
 const css=await readFile('public/liquid-glass.css','utf8');
 const rule=css.match(/:root:is\(\[data-visual-quality=low\][^{]*\{[^}]*--glass-backdrop:none/);
 assert.ok(rule);
 assert.doesNotMatch(rule[0],/data-activity=covered/);
 assert.doesNotMatch(rule[0],/data-window-focused=false/);
});
