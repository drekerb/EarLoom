// 汽水引擎（新增下载工具，不替换原下载工具 / musicdl / 洛雪 / 自定义音源）。
// 取音频严格按 SaKongA/PopDownloader 的三级链路：
//   1) POST https://api.qishui.com/luna/pc/track_v2（客户端签名未通过时上游返回 200 + 空体）
//   2) GET  https://beta-luna.douyin.com/luna/h5/seo_track（免登录免签名，给元数据与同构 video_model）
//   3) GET  https://api.qishui.com/luna/media-player（带 sessionid、device_platform=web，按账号权益下发全曲）
// 只声明上游真实下发的档位；试听片段不会被当成整曲保存。
//
// 说明（无法伪造上游能力）：PopDownloader 仓库只提供单曲解析/分享解析，没有关键词搜索接口，
// 因此汽水平台的“搜索”仍调用汽水官方 luna search（与 PopDownloader 同一个 api.qishui.com 网关、同一个 aid=386088），
// 而“详情 + 音频 + 下载”全部走上面的 PopDownloader 链路。链接导入沿用同一套分享页解析。
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildSearchKeyword, matchFailure, pickSameSong} from './match.mjs';

const require = createRequire(import.meta.url);
const qishui = require('../../vendor/mineradio/qishui-api.js');

export const meta = {id: 'qishui-engine', name: '汽水引擎', platform: 'qishui', platformName: '汽水音乐'};
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const idFor = value => createHash('sha256').update(value).digest('hex').slice(0, 24);
const loginFile = fileURLToPath(new URL('../../data/qishui-login.json', import.meta.url));

function storedLogin() {
  try { return JSON.parse(readFileSync(loginFile, 'utf8')); } catch { return {}; }
}

function qishuiCookie() {
  try {
    const fromApp = globalThis.minelinkQishuiAccount?.qr?.cookie?.();
    if (fromApp) return String(fromApp);
  } catch {}
  return String(storedLogin().cookie || '');
}

function sessionId(cookie) {
  const match = String(cookie || '').match(/(?:^|;\s*)sessionid=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

const fixed = {
  aid: '386088', app_name: 'luna_pc', region: 'cn', geo_region: 'cn', os_region: 'cn', sim_region: '',
  version_name: '3.5.1', version_code: '30050100', channel: 'official', build_mode: 'master',
  ac: 'wifi', tz_name: 'Asia/Shanghai', device_platform: 'windows', device_type: 'Windows',
  passport_jssdk_version: '2.4.13', passport_jssdk_type: 'normal', is_from_ttaccountsdk: '1',
  next: 'https://api.qishui.com', need_logo: 'false', need_short_url: 'false',
  is_frontier: 'true', is_new_login: '1',
};

function pcQuery(extra = {}) {
  const login = storedLogin();
  return {...fixed, iid: String(login.installId || '300000000000000'), ...extra};
}

async function readJson(response) {
  const text = await response.text();
  if (!text.trim()) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function videoModel(info) {
  if (!info) return null;
  const raw = info.video_model ?? info.VideoModel ?? info.videoModel;
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch { return null; }
}

function bitrateOf(url, meta) {
  const metaObj = typeof meta === 'string' ? null : meta;
  const fromMeta = Number(metaObj?.bitrate || metaObj?.br || metaObj?.bit_rate || 0);
  if (fromMeta) return Math.round(fromMeta > 10000 ? fromMeta / 1000 : fromMeta);
  const fromUrl = Number(new RegExp('[?&]br=([0-9]+)').exec(String(url || ''))?.[1] || 0);
  return fromUrl > 10000 ? Math.round(fromUrl / 1000) : fromUrl;
}

function formatOf(url) {
  const media = /mime_type=([^&]+)/.exec(String(url || ''))?.[1] || '';
  if (/mp4|m4a|aac/i.test(media) || /\.(m4a|mp4)(\?|$)/i.test(String(url || ''))) return 'm4a';
  if (/flac/i.test(media) || /\.flac(\?|$)/i.test(String(url || ''))) return 'flac';
  return 'm4a';
}

function variantsOf(vm) {
  const list = Array.isArray(vm?.video_list) ? vm.video_list : [];
  const out = [];
  for (const item of list) {
    const url = String(item.main_url || item.backup_url || item.url || '');
    if (!/^https:\/\//i.test(url)) continue;
    const br = bitrateOf(url, item.video_meta) || 0;
    out.push({
      url,
      backupUrl: /^https:\/\//i.test(String(item.backup_url || '')) ? String(item.backup_url) : '',
      bitrate: br,
      format: formatOf(url),
      size: Number(item.video_meta?.size || item.size) || 0,
      duration: Number(vm?.video_duration) || 0,
    });
  }
  out.sort((a, b) => b.bitrate - a.bitrate);
  return out;
}

function seoIsTrial(seo, trackDuration) {
  const full = Number(trackDuration) || 0;
  const playable = Number(seo?.duration) || 0;
  return full > 0 && playable > 0 && playable + 4 < full;
}

async function seoTrack(trackId) {
  const r = await fetch('https://beta-luna.douyin.com/luna/h5/seo_track?' + new URLSearchParams({track_id: trackId, device_platform: 'web'}), {
    headers: {Referer: 'https://beta-luna.douyin.com/', 'User-Agent': UA, Accept: 'application/json, text/plain, */*'},
    signal: AbortSignal.timeout(12000),
  });
  const payload = await readJson(r);
  if (!payload || (payload.status_code != null && payload.status_code !== 0)) {
    throw Object.assign(new Error('汽水 SEO 接口未返回可用数据' + (payload?.status_info?.status_msg ? '：' + payload.status_info.status_msg : '')), {status: 502, kind: 'seo'});
  }
  const track = payload.seo_track?.track;
  const vm = videoModel(payload.track_player);
  if (!track?.id || !vm) throw Object.assign(new Error('汽水 SEO 接口没有下发可播放音频'), {status: 502, kind: 'seo'});
  return {
    track,
    vm,
    variants: variantsOf(vm),
    duration: Number(vm.video_duration) || Number(track.duration) / 1000,
    source: 'seo_track',
  };
}

async function trackV2(trackId, cookie) {
  const sid = sessionId(cookie);
  if (!sid) return null;
  const r = await fetch('https://api.qishui.com/luna/pc/track_v2?' + new URLSearchParams(pcQuery()), {
    method: 'POST',
    headers: {'Content-Type': 'application/json; charset=utf-8', 'User-Agent': UA, Cookie: 'sessionid=' + sid + ';', Referer: 'https://music.douyin.com/'},
    body: JSON.stringify({track_id: trackId, media_type: 'track', queue_type: 'search_one_track', scene_name: 'search'}),
    signal: AbortSignal.timeout(12000),
  });
  const payload = await readJson(r);
  if (!payload) return null; // 上游签名校验失败：200 + 空体，按 PopDownloader 走 SEO 回退
  const info = (payload.player_infos || [])[0] || payload.player_info;
  const vm = videoModel(info);
  const track = payload.track || payload.seo_track?.track;
  if (!vm) return null;
  return {track, vm, variants: variantsOf(vm), duration: Number(track?.duration || 0) / 1000, source: 'track_v2'};
}

async function mediaPlayer(trackId, cookie) {
  const sid = sessionId(cookie);
  if (!sid) return null;
  const r = await fetch('https://api.qishui.com/luna/media-player?' + new URLSearchParams(pcQuery({device_platform: 'web', media_type: 'track', media_id: trackId, queue_type: 'search_one_track'})), {
    headers: {'User-Agent': UA, Cookie: 'sessionid=' + sid + ';', Accept: 'application/json, text/plain, */*', Referer: 'https://music.douyin.com/'},
    signal: AbortSignal.timeout(12000),
  });
  const payload = await readJson(r);
  if (!payload || (payload.status_code != null && payload.status_code !== 0)) return null;
  const infos = Array.isArray(payload.player_infos) ? payload.player_infos : payload.player_info ? [payload.player_info] : [];
  let best = null;
  for (const info of infos) {
    const vm = videoModel(info);
    if (!vm) continue;
    const variants = variantsOf(vm);
    if (!variants.length) continue;
    if (!best || Number(vm.video_duration) > Number(best.vm.video_duration)) best = {info, vm, variants, duration: Number(vm.video_duration) || 0};
  }
  return best;
}

async function detailFor(trackId, cookie) {
  const v2 = await trackV2(trackId, cookie).catch(() => null);
  const seo = await seoTrack(trackId);
  const fullDuration = Number(seo.track.duration) / 1000;
  if (v2?.variants?.length) {
    return {track: {...seo.track, ...(v2.track || {})}, variants: v2.variants, duration: v2.duration || fullDuration, source: 'track_v2', fullDuration, trial: false};
  }
  let best = seo;
  if (seoIsTrial(seo, fullDuration)) {
    const upgraded = await mediaPlayer(trackId, cookie).catch(() => null);
    if (upgraded?.variants?.length) {
      const playable = upgraded.duration;
      const full = playable > 0 && (fullDuration === 0 || playable >= fullDuration * 0.9);
      if (full) best = {...seo, variants: upgraded.variants, duration: upgraded.duration, source: 'media_player', trial: false};
      else best = {...seo, trial: true, upgradeError: '账号权益不足，上游仍只下发试听片段'};
    } else {
      best = {...seo, trial: true, upgradeError: sessionId(cookie) ? 'media-player 未下发全曲' : '缺少 sessionid，无法升级为全曲'};
    }
  } else {
    best = {...seo, trial: false};
  }
  return {...best, fullDuration};
}

export async function search(query, {page = 1, limit = 18, cookie = qishuiCookie()} = {}) {
  const offset = (Math.max(1, page) - 1) * limit;
  const result = await qishui.handleQishuiSearch(String(query || '').trim().slice(0, 80), limit, cookie, offset).catch(error => {
    throw Object.assign(new Error('汽水搜索暂时不可用：' + error.message), {status: 502});
  });
  return (result.songs || []).map(song => {
    const rid = String(song.id || '');
    if (!/^\d{6,20}$/.test(rid)) return null;
    return {
      id: 'online-' + idFor('qishui:' + rid),
      rid,
      source: 'qishui',
      online: true,
      title: String(song.name || song.title || ''),
      artist: String(song.artist || ''),
      album: String(song.album || ''),
      image: /^https:\/\//i.test(song.cover || '') ? song.cover : '',
      catalogDuration: Number(song.duration) || 0,
      duration: 0,
      ext: '.m4a',
      bytes: 0,
      cover: '',
      hasLyrics: false,
      playbackMode: 'full',
    };
  }).filter(Boolean);
}

async function matchTrack(original, cookie) {
  if (original?.source === 'qishui' && /^\d{6,20}$/.test(String(original.rid || ''))) return {rid: String(original.rid), matched: null};
  const rows = await search(buildSearchKeyword(original), {page: 1, limit: 10, cookie});
  const picked = pickSameSong(original, rows);
  if (!picked) throw matchFailure(original, meta.platformName);
  return {rid: picked.rid, matched: {title: picked.title, artist: picked.artist, album: picked.album, coverUrl: picked.image, duration: picked.catalogDuration, rid: picked.rid}};
}

function pickVariant(variants, level) {
  const sorted = [...variants].sort((a, b) => b.bitrate - a.bitrate);
  if (!sorted.length) return null;
  if (level === 'higher') return sorted[0];
  if (level === 'standard') return sorted.find(item => item.bitrate && item.bitrate < 200) || sorted[sorted.length - 1];
  return sorted[0];
}

function levelsOf(variants) {
  const sorted = [...variants].sort((a, b) => b.bitrate - a.bitrate);
  const levels = [], seen = new Set();
  for (const item of sorted) {
    const level = item.bitrate >= 200 ? 'higher' : 'standard';
    if (seen.has(level)) continue;
    seen.add(level);
    levels.push({level, label: (level === 'higher' ? '高音质 ' : '标准 ') + (item.bitrate || '') + ' kbps', format: item.format || 'm4a'});
  }
  return levels.length ? levels : [{level: 'standard', label: '汽水原音频', format: sorted[0]?.format || 'm4a'}];
}

function coverOf(album, fallback = '') {
  const v = album?.url_cover;
  if (!v) return fallback || '';
  const base = Array.isArray(v.urls) ? (v.urls[0] || '') : (v.url || '');
  if (!base) return fallback || '';
  const prefix = /^tplv-[a-z0-9-]+$/.test(v.template_prefix || '') ? v.template_prefix : 'tplv-b829550vbb';
  return base + String(v.uri || '') + '~' + prefix + '-crop-center:300:300.jpg';
}

async function lyrics(trackId, info, cookie) {
  try {
    const r = await qishui.handleQishuiLyric(trackId, cookie);
    const text = String(r?.lyric || '').trim();
    if (/\[\d{1,3}:\d{2}/.test(text)) return {text: text.slice(0, 150000), source: 'qishui'};
  } catch {}
  try {
    const {lyricsFor} = await import('./netease-engine.mjs');
    const text = await lyricsFor(info?.title || '', info?.artist || '', '');
    if (/\[\d{1,3}:\d{2}/.test(text)) return {text, source: '网易云歌词（同曲跨源回退）'};
  } catch {}
  return {text: '', source: ''};
}

export async function choices(original, {cookie = qishuiCookie()} = {}) {
  const target = await matchTrack(original, cookie);
  const detail = await detailFor(target.rid, cookie);
  if (detail.trial) {
    return {
      choices: [],
      notice: '汽水只下发试听片段（' + (detail.duration ? Math.round(detail.duration) + ' 秒 / 全长 ' + Math.round(detail.fullDuration || detail.duration) + ' 秒' : '') + '）：' + (detail.upgradeError || '需要登录或会员权益') + '；试听不会冒充整曲下载',
      matched: target.matched || undefined,
    };
  }
  const levels = levelsOf(detail.variants);
  return {
    choices: levels.map(item => ({level: item.level, label: item.label, format: item.format})),
    formats: ['auto'],
    notice: '汽水引擎（PopDownloader 链路：' + detail.source + '）实测可用：' + levels.map(item => item.label).join(' / ') + '；只保存上游真实下发的容器，不伪装无损',
    matched: target.matched || undefined,
  };
}

export async function resolve(original, level, {cookie = qishuiCookie()} = {}) {
  const target = await matchTrack(original, cookie);
  const detail = await detailFor(target.rid, cookie);
  if (detail.trial) {
    throw Object.assign(new Error('汽水只下发试听片段，未按整曲保存；需要登录/会员权益后重试'), {status: 422, kind: 'preview'});
  }
  const variant = pickVariant(detail.variants, level);
  if (!variant) throw Object.assign(new Error('汽水没有下发可播放音频地址'), {status: 422, kind: 'empty'});
  const track = detail.track || {};
  const artist = (track.artists || track.ar || []).map(a => a.name).filter(Boolean).join(' / ');
  const cover = coverOf(track.album, target.matched?.coverUrl || original.image || '');
  const info = {
    title: String(track.name || track.title || target.matched?.title || original.title || ''),
    artist: String(artist || target.matched?.artist || original.artist || ''),
    album: String(track.album?.name || target.matched?.album || original.album || ''),
    duration: Number(detail.duration) || Number(target.matched?.duration) || Number(original.catalogDuration) || 0,
  };
  const text = await lyrics(target.rid, info, cookie);
  return {
    url: variant.url,
    headers: {Referer: 'https://music.douyin.com/', 'User-Agent': UA},
    format: variant.format,
    bitrate: variant.bitrate,
    quality: level,
    catalogDuration: info.duration,
    duration: variant.duration || info.duration,
    lyrics: text.text,
    lyricsSource: text.source,
    coverUrl: /^https:\/\//i.test(String(cover)) ? String(cover) : '',
    matched: {title: info.title, artist: info.artist, album: info.album, duration: info.duration, rid: target.rid},
    popChain: detail.source,
  };
}

export const engine = {meta, search, choices, resolve, shareCookie: qishuiCookie};
export default engine;
