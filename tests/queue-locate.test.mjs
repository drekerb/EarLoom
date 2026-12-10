import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('queue follows the current track when playback changes songs',async()=>{
 const app=await readFile('public/app.js','utf8');
 assert.match(app,/if\(open&&wasHidden\)queueLocatePending=true;/);
 assert.match(app,/const currentChanged=currentId!==queueCurrentId;/);
 assert.match(app,/if\(currentChanged&&currentId&&!missing\)queueLocatePending=true;/);
 assert.match(app,/queueCurrentId=currentId;/);
 assert.match(app,/else if\(currentItem&&queueLocatePending\)\{/);
 assert.match(app,/else if\(currentItem&&queueLocatePending\)\{[\s\S]{0,200}locateQueueItem\(scroller,currentItem\)/);
});
test('locate runs two passes and keeps manual scrolling untouched afterwards',async()=>{
 const app=await readFile('public/app.js','utf8');
 assert.match(app,/function locateQueueItem\(scroller,item\)\{/);
 assert.match(app,/requestAnimationFrame\(refine\);/);
 assert.match(app,/setTimeout\(\(\)=>\{refine\(\);queueLocating=false;\},160\);/);
 // 定位窗口期内忽略滚动回写，定位结束后才记录用户手动位置
 assert.match(app,/&&!queueLocating\)queueScroll=scroller\.scrollTop;/);
});
test('queue drawer exposes an explicit locate control',async()=>{
 const html=await readFile('public/index.html','utf8');
 assert.match(html,/id="queue-locate"[^>]*aria-label="定位到正在播放"/);
 const app=await readFile('public/app.js','utf8');
 assert.match(app,/\$\('#queue-locate'\)\.onclick=\(\)=>\{queueLocatePending=true;renderQueue\(\);\}/);
});
test('missing current track keeps the explicit notice instead of faking a scroll',async()=>{
 const app=await readFile('public/app.js','utf8');
 assert.match(app,/queue-current-missing/);
 assert.match(app,/if\(queueLocatePending\)\{scroller\.scrollTop=0;queueScroll=0;\}/);
});
