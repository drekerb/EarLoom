import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectFolder,chooseFolder} from '../public/folder-picker.mjs';
const item=name=>({name,kind:'file',async getFile(){return {name};}});
const dir=(name,children)=>({name,kind:'directory',async *values(){yield* children;}});
test('directory picker requests read-only folder access and imports nested companion files',async()=>{
  const root=dir('音乐下载',[item('歌.mp3'),item('歌.lrc'),item('cover.jpg'),item('说明.txt'),dir('专辑',[item('另一首.flac')])]);
  let fallback=false,selection;
  await chooseFolder({picker:async options=>{assert.equal(options.mode,'read');assert.equal(options.startIn,'music');return root;},fallback:()=>fallback=true,onSelected:files=>selection=files});
  assert.equal(fallback,false);
  assert.deepEqual(selection.map(f=>f.relativePath),['音乐下载/歌.mp3','音乐下载/歌.lrc','音乐下载/cover.jpg','音乐下载/专辑/另一首.flac']);
});
test('cancelling directory selection does not open a file dialog or start import',async()=>{
  let calls=0;
  await chooseFolder({picker:async()=>{throw Object.assign(new Error('cancelled'),{name:'AbortError'});},fallback:()=>calls++,onSelected:()=>calls++});
  assert.equal(calls,0);
});
test('folder scan limits do not silently return a partial import',async()=>{
  await assert.rejects(collectFolder(dir('大文件夹',[item('a.mp3'),item('b.mp3')]),{limit:1}),/10000/);
});
