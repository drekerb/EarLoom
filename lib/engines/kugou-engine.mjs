// 酷狗引擎（新增下载工具，不替换原下载工具 / musicdl / 洛雪 / 自定义音源）。
// 搜索复用仓库内已有的酷狗接入；取直链走 Gsangu/KugouDownloader 同类的 playInfo 接口：
// 有免费权益的歌曲匿名即可拿到 128k 直链，付费/会员曲会明确返回“需要付费”，绝不伪造 320k/无损。
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {buildSearchKeyword, matchFailure, pickSameSong} from './match.mjs';

const require = createRequire(import.meta.url);
const kugouApi = require('../../vendor/mineradio/kugou-api.js');

export const meta = {id: 'kg-engine', name: '酷狗引擎', platform: 'kg', platformName: '酷狗音乐'};
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const ORIGIN = 'https://m.kugou.com';
const idFor = value => createHash('sha256').update(value).digest('hex').slice(0, 24);

function toRow(item) {
  return {
    rid: String(item.hash || item.fileHash || ''),
    title: String(item.name || ''),
    artist: String(item.artist || ''),
    album: String(item.album || ''),
    image: String(item.cover || ''),
    duration: Number(item.duration || 0) / 1000,
    hqHash: String(item.hqHash || ''),
    sqHash: String(item.sqHash || ''),
    resHash: String(item.resHash || ''),
    albumAudioId: String(item.albumAudioId || ''),
    albumId: String(item.albumId || ''),
    fee: Number(item.fee) || 0,
    privilege: Number(item.privilege) || 0,
  };
}

export async function search(query, {page = 1, limit = 18} = {}) {
  const url = 'https://songsearch.kugou.com/song_search_v2?' + new URLSearchParams({
    keyword: String(query || '').trim().slice(0, 80), page: String(Math.max(1, page)), pagesize: String(limit),
    platform: 'WebFilter', userid: '0', clientver: '2000', iscorrection: '1', privilege_filter: '0',
  });
  const r = await fetch(url, {headers: {Referer: 'https://www.kugou.com/', 'User-Agent': UA}, signal: AbortSignal.timeout(9000)});
  if (!r.ok) throw Object.assign(new Error('酷狗搜索暂时不可用（HTTP ' + r.status + '）'), {status: 502});
  const body = await r.json();
  if (Number(body?.status) !== 1 || !body?.data) throw Object.assign(new Error('酷狗搜索返回异常：' + String(body?.error_msg || body?.status || '')), {status: 502});
  return (body.data.lists || []).map(item => {
    const hash = String(item.FileHash || '');
    if (!hash) return null;
    const cover = String(item.Image || '').replace('{size}', '400');
    return {
      id: 'online-' + idFor('kg:' + hash),
      rid: hash,
      source: 'kg',
      albumId: String(item.AlbumID || ''),
      albumAudioId: String(item.MixSongID || item.EMixSongID || ''),
      qualityHashes: {flac: String(item.SQFileHash || item.ResFileHash || ''), '320k': String(item.HQFileHash || '')},
      online: true,
      title: String(item.SongName || item.FileName || ''),
      artist: String(item.SingerName || ''),
      album: String(item.AlbumName || ''),
      image: /^https?:/i.test(cover) ? cover.replace(/^http:/, 'https:') : '',
      catalogDuration: Number(item.Duration) || 0,
      duration: 0,
      ext: '.mp3',
      bytes: 0,
      cover: '',
      hasLyrics: false,
      playbackMode: Number(item.Privilege) >= 10 ? 'preview' : 'full',
    };
  }).filter(Boolean);
}

async function playInfo(hash, albumId = '') {
  if (!hash) return null;
  const url = 'https://m.kugou.com/app/i/getSongInfo.php?' + new URLSearchParams({cmd: 'playInfo', hash, ...(albumId ? {album_id: albumId} : {})});
  const r = await fetch(url, {headers: {Referer: ORIGIN + '/', 'User-Agent': UA}, signal: AbortSignal.timeout(9000)});
  if (!r.ok) return null;
  const body = await r.json().catch(() => null);
  if (!body) return null;
  const pickUrl = value => Array.isArray(value) ? pickUrl(value[0]) : typeof value === 'string' ? value : (value?.url || '');
  let audio = pickUrl(body.url);
  if (!audio) audio = pickUrl(body.backup_url);
  if (!audio) return {empty: true, error: String(body.error || ''), privilege: Number(body.privilege) || 0, extName: String(body.extName || '')};
  const format = /\.flac($|\?)/i.test(audio) || String(body.extName || '').toLowerCase() === 'flac' ? 'flac' : 'mp3';
  return {
    url: audio,
    format,
    bitrate: Number(body.bitRate) || (format === 'mp3' ? 128 : 0),
    duration: Number(body.timeLength) || 0,
    size: Number(body.fileSize) || 0,
    fileName: String(body.fileName || ''),
    privilege: Number(body.privilege) || 0,
    backupUrl: /^https?:/.test(String(body.backup_url || '')) ? String(body.backup_url) : '',
  };
}

function qualityFailure(level, probe) {
  if (level === '320k') {
    if (probe?.error && /付费|会员/.test(probe.error)) return Object.assign(new Error('酷狗这首歌的 320k 需要付费/会员；未下载，不会用 128k 冒充 320k'), {status: 422, kind: 'paid'});
    return Object.assign(new Error('酷狗没有下发 320k 直链（免费曲通常只有 128k）；未下载'), {status: 422, kind: 'quality'});
  }
  if (level === 'flac') return Object.assign(new Error('酷狗没有下发无损 FLAC（需要账号无损权益）；未下载，不会用 MP3 冒充无损'), {status: 422, kind: 'quality'});
  return Object.assign(new Error(probe?.error ? '酷狗：' + probe.error : '酷狗没有下发 128k 直链（可能已下架或需登录）'), {status: 422, kind: 'empty'});
}

async function matchTrack(original, cookie) {
  if (original?.source === 'kg' && original.rid) {
    return {
      rid: String(original.rid),
      albumId: String(original.albumId || ''),
      albumAudioId: String(original.albumAudioId || ''),
      title: original.title,
      artist: original.artist,
      album: original.album,
      image: original.image,
      duration: Number(original.catalogDuration) || 0,
      hashes: original.qualityHashes || {},
      matched: null,
    };
  }
  const rows = await search(buildSearchKeyword(original), {page: 1, limit: 10, cookie});
  const picked = pickSameSong(original, rows);
  if (!picked) throw matchFailure(original, meta.platformName);
  return {
    rid: picked.rid,
    albumId: picked.albumId,
    albumAudioId: picked.albumAudioId,
    title: picked.title,
    artist: picked.artist,
    album: picked.album,
    image: picked.image,
    duration: picked.catalogDuration,
    hashes: picked.qualityHashes || {},
    matched: {title: picked.title, artist: picked.artist, album: picked.album, coverUrl: picked.image, duration: picked.catalogDuration, rid: picked.rid},
  };
}

function hashFor(target, level) {
  if (level === '320k') return target.hashes?.['320k'] || '';
  if (level === 'flac') return target.hashes?.flac || '';
  return target.rid;
}

async function resolveWith(target, level, cookie) {
  const hash = hashFor(target, level);
  if (!hash) throw qualityFailure(level, {empty: true, error: '该曲没有这个档位的文件哈希'});
  let probe = await playInfo(hash, target.albumId);
  if ((!probe || probe.empty) && cookie) {
    const fallback = await kugouApi.handleKugouSongUrl({hash, albumId: target.albumId, quality: level}, cookie).catch(() => null);
    if (fallback?.playable && fallback.url) {
      probe = {url: fallback.url, format: String(fallback.format || 'mp3').toLowerCase(), bitrate: Number(fallback.bitrate || fallback.br) || 0, duration: Number(fallback.duration) || 0, size: Number(fallback.size) || 0};
    } else if (fallback?.message) {
      probe = {...(probe || {}), empty: true, error: fallback.message};
    }
  }
  if (!probe?.url) throw qualityFailure(level, probe);
  if (level === '320k' && probe.format === 'mp3' && !(probe.bitrate >= 320)) throw qualityFailure(level, {...probe, error: '只返回 ' + (probe.bitrate || 0) + 'k'});
  if (level === 'flac' && probe.format !== 'flac') throw qualityFailure(level, {...probe, error: '只返回 ' + probe.format});
  if (level === '128k' && probe.bitrate && probe.bitrate < 128) throw qualityFailure(level, {...probe, error: '只返回 ' + probe.bitrate + 'k'});
  return probe;
}

export async function choices(original, {cookie = ''} = {}) {
  const target = await matchTrack(original, cookie);
  const probes = await Promise.all([
    playInfo(target.rid, target.albumId).catch(() => null),
    target.hashes?.['320k'] ? playInfo(target.hashes['320k'], target.albumId).catch(() => null) : Promise.resolve(null),
    target.hashes?.flac ? playInfo(target.hashes.flac, target.albumId).catch(() => null) : Promise.resolve(null),
  ]);
  const available = [];
  const missing = [];
  const check = (probe, level, label) => {
    if (probe?.url) {
      if (level === '320k' && probe.format === 'mp3' && !(probe.bitrate >= 320)) missing.push(label + '（上游只给 ' + (probe.bitrate || 0) + 'k）');
      else if (level === 'flac' && probe.format !== 'flac') missing.push(label + '（上游只给 ' + probe.format + '）');
      else available.push({level, label: label + (probe.bitrate ? '（' + probe.bitrate + ' kbps）' : ''), format: probe.format});
    } else missing.push(label + (probe?.error ? '（' + probe.error + '）' : '（未下发）'));
  };
  check(probes[1], '320k', '高音质 320k');
  check(probes[2], 'flac', '无损 FLAC');
  check(probes[0], '128k', '标准 128k');
  const notice = available.length
    ? '酷狗引擎实测可用：' + available.map(item => item.label).join(' / ')
      + (missing.length ? '；未下发：' + missing.join(' / ') + '（付费/会员曲需要登录酷狗账号）' : '')
    : '酷狗没有为这首歌下发可用直链：' + missing.join(' / ') + '；付费曲请先在账号中心登录酷狗';
  return {choices: available.map(({level, label, format}) => ({level, label, format})), formats: ['auto'], notice, matched: target.matched || undefined};
}

export async function resolve(original, level, {cookie = ''} = {}) {
  const target = await matchTrack(original, cookie);
  const probe = await resolveWith(target, level, cookie);
  const lyric = await kugouApi.handleKugouLyric(target.rid, target.albumAudioId, target.duration).catch(() => null);
  return {
    url: probe.url,
    headers: {Referer: ORIGIN + '/', 'User-Agent': UA},
    format: probe.format,
    bitrate: probe.bitrate,
    quality: level,
    catalogDuration: Number(target.duration) || 0,
    duration: Number(probe.duration) || 0,
    lyrics: /\[\d{1,3}:\d{2}/.test(String(lyric?.lyric || '')) ? String(lyric.lyric).slice(0, 150000) : '',
    coverUrl: /^https:\/\//i.test(target.image || '') ? target.image : '',
    matched: {title: target.title, artist: target.artist, album: target.album, duration: Number(target.duration) || 0, rid: target.rid},
  };
}

export const engine = {meta, search, choices, resolve};
export default engine;
