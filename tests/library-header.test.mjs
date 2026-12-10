import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('library rows get a fixed header aligned with the existing five columns',async()=>{
 const app=await readFile('public/app.js','utf8');
 const css=await readFile('public/liquid-glass.css','utf8');
 assert.match(app,/function trackTableHead\(picked=false\)\{/);
 for(const label of ['排序','封面','歌手与歌名','专辑','格式','收藏','操作']) assert.ok(app.includes(label),label);
 assert.match(app,/trackTableHead\(picked\) \+ tracks\.map/);
 assert.match(css,/\.track-head\{display:grid;grid-template-columns:32px minmax\(0,1fr\) minmax\(80px,\.4fr\) 54px 80px;[\s\S]{0,400}position:sticky;top:0/);
 assert.match(css,/\.track-head-main\{display:flex;align-items:center;gap:13px/);
 assert.match(css,/\.track-head-actions span\{width:31px/);
});
