import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('discovery never overrides the下载工具 the user selected',async()=>{
 const discovery=await readFile('public/discovery.mjs','utf8');
 assert.doesNotMatch(discovery,/effectiveEngine/);
 assert.match(discovery,/const engine=downloadEngine;/);
 assert.match(discovery,/data-batch-select[\s\S]{0,400}batch\.handle\(button,downloadEngine/);
 assert.match(discovery,/localStorage\.setItem\('minelink-online-source',source\)/);
 assert.doesNotMatch(discovery,/minelink-online-source-v2/);
});
test('fallback playback only reaches musicdl after the user selects musicdl',async()=>{
 const online=await readFile('lib/online-music.mjs','utf8');
 assert.doesNotMatch(online,/candidates\.push\('musicdl'\)/);
 assert.match(online,/preferred==='musicdl'\?\[\.\.\.order,'musicdl'\]:order/);
});
test('download dialog shows real declared levels and links format to the selected level',async()=>{
 const discovery=await readFile('public/discovery.mjs','utf8');
 assert.match(discovery,/该音源对当前平台只声明了这一档/);
 assert.match(discovery,/dl-format-note/);
 assert.match(discovery,/quality-option/);
 assert.match(discovery,/classList\.toggle\('selected'/);
 assert.match(discovery,/level:picked/);
 assert.doesNotMatch(discovery,/name="quality" aria-label/);
 assert.match(discovery,/FFprobe/);
 assert.doesNotMatch(discovery,/singleQuality/);
 assert.doesNotMatch(discovery,/音源原格式（推荐）/);
});
test('下载工具下拉包含新增的网易云/酷狗/汽水引擎，且不影响旧引擎',async()=>{
 const ui=await readFile('public/custom-sources-ui.mjs','utf8');
 assert.match(ui,/网易云引擎/);
 assert.match(ui,/酷狗引擎/);
 assert.match(ui,/汽水引擎/);
 assert.match(ui,/value="legacy"/);
 assert.match(ui,/value="musicdl"/);
 assert.match(ui,/value="lx"/);
});

test('custom source choices refuse to fake a 128k fallback',async()=>{
 const custom=await readFile('lib/custom-sources.mjs','utf8');
 assert.doesNotMatch(custom,/qualitys\|\|\[?'128k'/);
 assert.match(custom,/没有声明这个平台的音质档位/);
 assert.match(custom,/levelFormat/);
});
