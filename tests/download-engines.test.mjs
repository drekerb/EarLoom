import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';

import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const hasEngine = name => existsSync(new URL(`../lib/engines/${name}`, import.meta.url));

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
}

async function withFetch(handler, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => handler(String(url), options);
  try { return await fn(); } finally { globalThis.fetch = original; }
}

test('同一首歌匹配要求标题一致且歌手一致，拒绝同名翻唱', async () => {
  const {sameSong, pickSameSong} = await import('../lib/engines/match.mjs');
  assert.equal(sameSong({title: '晴天', artist: '周杰伦'}, {title: '晴天 (Live)', artist: '周杰伦'}), true);
  assert.equal(sameSong({title: '晴天', artist: '周杰伦'}, {title: '晴天', artist: 'RyaVocal'}), false);
  assert.equal(pickSameSong({title: '晴天', artist: '周杰伦'}, [{title: '晴天', artist: '翻唱歌手'}]), null);
});

test('网易云引擎只声明上游真实下发的档位，320k 拿不到就拒绝', {skip: !hasEngine('netease-engine.mjs')}, async () => {
  const wy = await import('../lib/engines/netease-engine.mjs');
  const track = {source: 'wy', rid: '2668397359', title: '晴天', artist: 'RyaVocal', album: '晴天', catalogDuration: 270};
  const choices = await withFetch(url => {
    if (url.includes('/url/v1') && url.includes('lossless')) return json({code: 200, data: [{url: '', type: ''}]});
    if (url.includes('br=320000')) return json({code: 200, data: [{url: 'https://m801.music.126.net/a.mp3', br: 320000, type: 'mp3', size: 10}]});
    return json({code: 200, data: [{url: 'https://m801.music.126.net/b.mp3', br: 128000, type: 'mp3', size: 5}]});
  }, () => wy.choices(track));
  assert.deepEqual(choices.choices.map(item => item.level), ['320k', '128k']);
  assert.match(choices.notice, /未下发：无损 FLAC/);

  await withFetch(() => json({code: 200, data: [{url: 'https://m801.music.126.net/c.mp3', br: 128000, type: 'mp3', size: 5}]}), async () => {
    await assert.rejects(() => wy.resolve(track, '320k'), /只下发了 128k/);
  });
});

test('酷狗引擎免费曲只给 128k 时如实降级，不冒充 320k', {skip: !hasEngine('kugou-engine.mjs')}, async () => {
  const kg = await import('../lib/engines/kugou-engine.mjs');
  const track = {source: 'kg', rid: '10E80D97AE5DBF6F13108C3C7FDFDA9B', albumId: '966846', title: '起风了 (Live)', artist: '林俊杰', album: '起风了(初版)', catalogDuration: 309, qualityHashes: {'320k': '79B313A70ED45DED8C11D9FEEC38FF88', flac: ''}};
  const choices = await withFetch(url => {
    if (url.includes('79B313A70ED45DED8C11D9FEEC38FF88')) return json({error: '需要付费'});
    return json({url: 'https://sharefs.kugou.com/a.mp3', bitRate: 128, timeLength: 309, fileName: 'a.mp3'});
  }, () => kg.choices(track));
  assert.deepEqual(choices.choices.map(item => item.level), ['128k']);
  assert.match(choices.notice, /付费|未下发/);

  await withFetch(url => {
    if (url.includes('79B313A70ED45DED8C11D9FEEC38FF88')) return json({error: '需要付费'});
    return json({url: 'https://sharefs.kugou.com/a.mp3', bitRate: 128, timeLength: 309});
  }, async () => {
    await assert.rejects(() => kg.resolve(track, '320k'), /需要付费|没有下发 320k/);
  });
});

test('汽水引擎按 PopDownloader 的 SEO 回退解析，档位去重且试听不算整曲', {skip: !hasEngine('qishui-engine.mjs')}, async () => {
  const qs = await import('../lib/engines/qishui-engine.mjs');
  const vm = {video_duration: 239.8, video_list: [
    {main_url: 'https://v5-se.test/video/tos/a?br=260801', video_meta: {bitrate: 260801}},
    {main_url: 'https://v5-se.test/video/tos/b?br=132754', video_meta: {bitrate: 132754}},
    {main_url: 'https://v5-se.test/video/tos/c?br=68718', video_meta: {bitrate: 68718}},
  ]};
  const seo = {status_code: 0, seo_track: {track: {id: '7459967836317698085', name: '晴天', duration: 239832, artists: [{name: '晴天'}], album: {name: '晴天', url_cover: {uri: 'tos/cover', urls: ['https://p3-luna.douyinpic.com/img/'], template_prefix: 'tplv-b829550vbb'}}}}, track_player: {video_model: JSON.stringify(vm)}};
  const choices = await withFetch(url => url.includes('track_v2') ? new Response('', {status: 200}) : json(seo), () => qs.choices({source: 'qishui', rid: '7459967836317698085', title: '晴天', artist: '晴天', catalogDuration: 239}, {cookie: 'sessionid=x'}));
  assert.deepEqual(choices.choices.map(item => item.level), ['higher', 'standard']);
  assert.match(choices.notice, /seo_track/);

  const trial = {...seo, track_player: {video_model: JSON.stringify({...vm, video_duration: 30})}};
  const timed = await withFetch(url => url.includes('track_v2') ? new Response('', {status: 200}) : json(trial), () => qs.choices({source: 'qishui', rid: '7459967836317698085', title: '晴天', artist: '晴天', catalogDuration: 239}, {cookie: ''}));
  assert.equal(timed.choices.length, 0);
  assert.match(timed.notice, /试听片段/);
});

test('下载工具下拉按服务端提供的私有引擎列表渲染，且汽水链接导入入口存在', async () => {
  const {readFile} = await import('node:fs/promises');
  const {engineOptions} = await import('../public/custom-sources-ui.mjs');
  const html = engineOptions({musicdlAvailable: true, downloadEngines: ['wy-engine', 'kg-engine', 'qishui-engine'], customEngines: []});
  assert.match(html, /<option value="wy-engine">网易云引擎<\/option>/);
  assert.match(html, /<option value="kg-engine">酷狗引擎<\/option>/);
  assert.match(html, /<option value="qishui-engine">汽水引擎<\/option>/);
  assert.doesNotMatch(html, /<option value="legacy">|<option value="musicdl"|<option value="lx">/);
  const publicHtml = engineOptions({musicdlAvailable: false, downloadEngines: [], customEngines: []});
  assert.doesNotMatch(publicHtml, /wy-engine|kg-engine|qishui-engine/);
  assert.match(publicHtml, /下载引擎仅完整安装包提供/);
  const discovery = await readFile(new URL('../public/discovery.mjs', import.meta.url), 'utf8');
  assert.match(discovery, /data-qishui-import/);
  assert.match(discovery, /openQishuiImport/);
  const online = await readFile(new URL('../lib/online-music.mjs', import.meta.url), 'utf8');
  assert.match(online, /isDownloadEngine\(engine\)/);
  assert.match(online, /downloadEngineResolve/);
  assert.match(online, /embedTags\(temp/);
});

test('新增的下载接口音源不进入下载工具引擎下拉', async () => {
  const {readFile} = await import('node:fs/promises');
  const {engineOptions} = await import('../public/custom-sources-ui.mjs');
  const html = engineOptions({musicdlAvailable: true, downloadEngines: ['wy-engine', 'kg-engine', 'qishui-engine'], customEngines: []});
  assert.match(html, /<option value="wy-engine">网易云引擎<\/option>/);
  assert.doesNotMatch(html, /<option value="legacy"|<option value="musicdl"|<option value="lx">/);
  assert.doesNotMatch(html, /<option value="wydl"/);
  assert.doesNotMatch(html, /<option value="kgdl"/);
  const online = await readFile(new URL('../lib/online-music.mjs', import.meta.url), 'utf8');
  assert.match(online, /id:'wydl',name:'网易云下载接口'/);
  assert.match(online, /id:'kgdl',name:'酷狗下载接口'/);
});

test('服务端在线接口异常分支引用的 onlineNetworkError 已正确导入，封面读取带重试', async () => {
  const {readFile} = await import('node:fs/promises');
  const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(server, /import [{]onlineNetworkError[}] from '\.\/lib\/online-network-error\.mjs';/);
  assert.match(server, /onlineNetworkError\(e\)/);
  const online = await readFile(new URL('../lib/online-music.mjs', import.meta.url), 'utf8');
  assert.match(online, /async fetchCover\(url\)/);
  assert.match(online, /if\(attempt>=1\)throw error;await new Promise\(resolve=>setTimeout\(resolve,400\)\)/);
});
