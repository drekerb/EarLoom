// 网易云引擎（新增下载工具，不替换原下载工具 / musicdl / 洛雪 / 自定义音源）。
// 路径：官方 web 搜索 + interface3 enhance 取真实直链；有登录态时走 v1 接口尝试更高档。
// 只声明实测拿得到的档位：匿名版权曲会被平台返回 404，绝不伪造 320k / 无损。
import {createHash} from 'node:crypto';
import {buildSearchKeyword, matchFailure, pickSameSong} from './match.mjs';

export const meta = {id: 'wy-engine', name: '网易云引擎', platform: 'wy', platformName: '网易云'};

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const ORIGIN = 'https://music.163.com';
const idFor = value => createHash('sha256').update(value).digest('hex').slice(0, 24);
const searchCache = new Map();

function headers(cookie) {
  return {Referer: ORIGIN + '/', 'User-Agent': UA, ...(cookie ? {Cookie: cookie} : {})};
}

async function getJson(url, {cookie, timeout = 9000} = {}) {
  const r = await fetch(url, {headers: headers(cookie), signal: AbortSignal.timeout(timeout)});
  if (!r.ok) throw Object.assign(new Error('网易云暂时无法访问（HTTP ' + r.status + '）'), {status: 502});
  return r.json();
}

async function searchRaw(query, limit = 10, offset = 0, cookie = '') {
  const key = query + '|' + limit + '|' + offset + '|' + (cookie ? 'login' : 'guest');
  const cached = searchCache.get(key);
  if (cached && cached.until > Date.now()) return cached.values;
  const data = await getJson('https://music.163.com/api/search/get/web?' + new URLSearchParams({
    s: query, type: '1', limit: String(limit), offset: String(offset),
  }), {cookie});
  const songs = data?.result?.songs || [];
  const values = songs.map(song => ({
    rid: String(song.id),
    title: String(song.name || ''),
    artist: (song.artists || []).map(a => a.name).filter(Boolean).join(' / '),
    album: String(song.album?.name || ''),
    image: String(song.album?.picUrl || song.album?.artist?.img1v1Url || ''),
    duration: Number(song.duration || 0) / 1000,
  }));
  searchCache.set(key, {until: Date.now() + 60000, values});
  while (searchCache.size > 64) searchCache.delete(searchCache.keys().next().value);
  return values;
}

export async function search(query, {page = 1, limit = 10, cookie = ''} = {}) {
  const rows = await searchRaw(String(query || '').trim().slice(0, 80), limit, (Math.max(1, page) - 1) * limit, cookie);
  return rows.map(row => ({
    id: 'online-' + idFor('wy:' + row.rid),
    rid: row.rid,
    source: 'wy',
    online: true,
    title: row.title,
    artist: row.artist,
    album: row.album,
    image: /^https:\/\//i.test(row.image) ? row.image : '',
    catalogDuration: row.duration,
    duration: 0,
    ext: '.mp3',
    bytes: 0,
    cover: '',
    hasLyrics: false,
    playbackMode: 'full',
  }));
}

async function detail(rid, cookie) {
  const data = await getJson(ORIGIN + '/api/song/detail?' + new URLSearchParams({ids: '[' + rid + ']'}), {cookie});
  const song = data?.songs?.[0];
  if (!song || String(song.id) !== String(rid)) return null;
  return {
    title: String(song.name || ''),
    artist: (song.ar || song.artists || []).map(a => a.name).filter(Boolean).join(' / '),
    album: String(song.al?.name || song.album?.name || ''),
    image: String(song.al?.picUrl || song.album?.picUrl || ''),
    duration: Number(song.dt || song.duration || 0) / 1000,
  };
}

async function lyric(rid, cookie) {
  try {
    const data = await getJson(ORIGIN + '/api/song/lyric?' + new URLSearchParams({id: rid, lv: '1', kv: '1', tv: '-1'}), {cookie, timeout: 7000});
    const text = String(data?.lrc?.lyric || '').trim();
    return /\[\d{1,3}:\d{2}/.test(text) ? text.slice(0, 150000) : '';
  } catch { return ''; }
}

// 取真实直链；返回 null 表示该档位上游没有下发可用音频。
async function streamFor(rid, level, cookie) {
  const br = level === '128k' ? 128000 : 320000;
  const viaEnhance = async () => {
    const data = await getJson('https://interface3.music.163.com/api/song/enhance/player/url?' + new URLSearchParams({
      ids: '[' + rid + ']', br: String(br),
    }), {cookie});
    return data?.data?.[0] || null;
  };
  const viaV1 = async (v1Level, encodeType) => {
    const data = await getJson('https://interface3.music.163.com/api/song/enhance/player/url/v1?' + new URLSearchParams({
      ids: '[' + rid + ']', level: v1Level, encodeType: encodeType,
    }), {cookie});
    return data?.data?.[0] || null;
  };
  let row = null;
  if (level === 'flac') {
    row = await viaV1('lossless', 'flac').catch(() => null);
    if (!row?.url || String(row.type || '').toLowerCase() !== 'flac') return null;
    return {url: String(row.url), format: 'flac', bitrate: Math.round(Number(row.br || 0) / 1000), size: Number(row.size) || 0};
  }
  row = await viaEnhance();
  if (!row?.url) row = await viaV1(level === '320k' ? 'exhigh' : 'standard', level === '320k' ? 'flac' : 'mp3').catch(() => null);
  if (!row?.url) return null;
  const actualBr = Number(row.br || 0);
  if (level === '320k' && actualBr < 319000) return null;
  if (level === '128k' && actualBr < 120000) return null;
  const format = /flac/i.test(String(row.type || '')) ? 'flac' : /m4a|mp4|aac/i.test(String(row.type || '')) ? 'm4a' : 'mp3';
  return {url: String(row.url), format, bitrate: Math.round(actualBr / 1000), size: Number(row.size) || 0};
}

const LEVELS = [
  {level: 'flac', label: '无损 FLAC'},
  {level: '320k', label: '高音质 320k'},
  {level: '128k', label: '标准 128k'},
];

export async function choices(original, {cookie = ''} = {}) {
  let rid = String(original?.rid || '');
  let matched = null;
  if (original?.source !== 'wy' || !/^\d+$/.test(rid)) {
    const rows = await searchRaw(buildSearchKeyword(original), 10, 0, cookie);
    const picked = pickSameSong(original, rows);
    if (!picked) throw matchFailure(original, meta.platformName);
    rid = picked.rid;
    matched = picked;
  }
  const probes = await Promise.allSettled(LEVELS.map(item => streamFor(rid, item.level, cookie)));
  const available = [];
  const missing = [];
  probes.forEach((probe, index) => {
    const item = LEVELS[index];
    if (probe.status === 'fulfilled' && probe.value?.url) {
      available.push({level: item.level, label: item.label, format: probe.value.format, bitrate: probe.value.bitrate, size: probe.value.size});
    } else {
      missing.push(item.label);
    }
  });
  const notice = available.length
    ? '网易云引擎实测可用：' + available.map(item => item.label + (item.bitrate ? '（' + item.bitrate + ' kbps）' : '')).join(' / ')
      + (missing.length ? '；未下发：' + missing.join(' / ') + '（版权曲匿名只给 128k 或 404，需登录网易云账号）' : '')
    : '网易云没有为这首歌下发可用地址：版权曲通常需要登录或会员；不要用翻唱顶替';
  return {choices: available.map(({level, label, format}) => ({level, label, format})), formats: ['auto'], notice, matched};
}

export async function resolve(original, level, {cookie = ''} = {}) {
  let rid = String(original?.rid || '');
  let matched = null;
  if (original?.source !== 'wy' || !/^\d+$/.test(rid)) {
    const rows = await searchRaw(buildSearchKeyword(original), 10, 0, cookie);
    const picked = pickSameSong(original, rows);
    if (!picked) throw matchFailure(original, meta.platformName);
    rid = picked.rid;
    matched = picked;
  }
  const wanted = LEVELS.some(item => item.level === level) ? level : '320k';
  const stream = await streamFor(rid, wanted, cookie);
  if (!stream) {
    if (wanted === 'flac') throw Object.assign(new Error('网易云没有下发无损 FLAC（匿名/未登录账号通常只有 128k/320k MP3）；未下载，不会用 MP3 冒充无损'), {status: 422, kind: 'quality'});
    throw Object.assign(new Error(wanted === '320k'
      ? '网易云只下发了 128k 或没有下发地址（版权曲需登录/会员）；未按 320k 保存'
      : '网易云没有下发这首歌的可用地址（可能需要登录或仅会员可播）'), {status: 422, kind: 'quality'});
  }
  const info = matched || await detail(rid, cookie) || {
    title: original.title, artist: original.artist, album: original.album,
    image: original.image, duration: original.catalogDuration,
  };
  const text = await lyric(rid, cookie);
  return {
    url: stream.url,
    headers: {Referer: ORIGIN + '/', 'User-Agent': UA},
    format: stream.format,
    bitrate: stream.bitrate,
    quality: wanted,
    catalogDuration: Number(info.duration) || Number(original.catalogDuration) || 0,
    duration: Number(info.duration) || 0,
    lyrics: text,
    coverUrl: /^https:\/\//i.test(info.image || '') ? info.image : '',
    matched: {title: info.title || original.title, artist: info.artist || original.artist, album: info.album || original.album, duration: Number(info.duration) || 0, rid},
  };
}

// 供其他引擎做歌词跨源回退：按标题+歌手找到最接近的一条，再取官方歌词。
export async function lyricsFor(title, artist, cookie = '') {
  const rows = await searchRaw((String(title || '') + ' ' + String(artist || '')).trim().slice(0, 80), 5, 0, cookie);
  const picked = pickSameSong({title, artist}, rows) || rows.find(row => row.title && String(row.title).includes(String(title || '')));
  if (!picked) return '';
  return lyric(picked.rid, cookie);
}

export const engine = {meta, search, choices, resolve, lyricsFor};
export default engine;
