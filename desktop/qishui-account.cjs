'use strict';
// 汽水音乐账号适配器：复用 vendor/mineradio 的 Mineradio 汽水接入（GPL-3.0，来源见 vendor/mineradio/NOTICE.md）。
// 对齐 Earloom 的 provider 签名（read / listSongs / playback），登录态用汽水官方扫码（抖音 App）。
const path = require('node:path');
const {createHash} = require('node:crypto');

// 会话文件写到 Earloom 的 data 目录（.gitignore 已忽略，不上传、不写入 vendor 代码目录）。
process.env.QISHUI_QR_CONFIG_FILE = path.join(__dirname, '..', 'data', 'qishui-login.json');

// qishui-api.js 是纯 Node，可立即加载；qishui-qr-login.js 会连锁 require electron 与 qrcode，
// 延迟到真正扫码时再加载，避免 qrcode 未安装时拖垮整个应用启动。
const qishui = require('../vendor/mineradio/qishui-api.js');
let qishuiQrLogin = null;
function qr() {
  if (!qishuiQrLogin) qishuiQrLogin = require('../vendor/mineradio/qishui-qr-login.js');
  return qishuiQrLogin;
}

const idFor = rid => 'online-' + createHash('sha256').update('qishui:' + rid).digest('hex').slice(0, 24);
const cookie = () => qr().getCookie();

// Mineradio 的曲目字段（name/artist/cover）→ Earloom 的统一在线曲目字段（title/artist/image）。
function toTrack(t) {
  if (!t) return null;
  const rid = String(t.id || t.providerSongId || '');
  if (!/^\d{6,20}$/.test(rid)) return null;
  return {
    id: idFor(rid),
    rid,
    source: 'qishui',
    online: true,
    title: String(t.name || t.title || ''),
    artist: String(t.artist || ''),
    album: String(t.album || ''),
    image: String(t.cover || ''),
    catalogDuration: Number(t.duration) || 0,
    duration: 0,
    ext: '.m4a',
    bytes: 0,
    cover: '',
    hasLyrics: false,
    playbackMode: 'account',
  };
}

function toPlaylist(p) {
  if (!p) return null;
  return {
    id: String(p.id || ''),
    source: 'qishui',
    title: String(p.name || p.title || ''),
    creator: String(p.creator || '汽水音乐'),
    image: String(p.cover || ''),
    count: Number(p.trackCount) || 0,
    description: p.description ? String(p.description) : undefined,
  };
}

async function read(profile, options = {}) {
  const c = cookie();
  const status = qishui.getQishuiStatus(c);
  if (!status.loggedIn) return { signedIn: false, message: status.message };
  if (options.summary === true) {
    return { signedIn: true, nickname: status.nickname || '汽水音乐账号', member: status.isVip };
  }
  try {
    const library = await qishui.handleQishuiUserPlaylists(c);
    return {
      signedIn: true,
      nickname: library.nickname || status.nickname || '汽水音乐账号',
      member: !!(library.profile && library.profile.isVip),
      avatar: library.avatar || '',
      playlists: (library.playlists || []).map(toPlaylist).filter(Boolean),
      tracksPreview: (library.tracksPreview || []).map(toTrack).filter(Boolean),
    };
  } catch (error) {
    return { signedIn: false, message: error.message };
  }
}

async function listSongs(profile, id, page) {
  const c = cookie();
  const status = qishui.getQishuiStatus(c);
  if (!status.loggedIn) throw Error('请先扫码登录汽水音乐');
  const limit = 50;
  const offset = (Math.max(1, Number(page) || 1) - 1) * limit;
  const result = await qishui.handleQishuiPlaylistTracks(String(id), { offset, limit }, c);
  if (!result.playlist) throw Error(result.message || '汽水暂时无法读取此歌单');
  return {
    playlist: toPlaylist(result.playlist),
    tracks: (result.tracks || []).map(toTrack).filter(Boolean),
    more: !!result.hasMore,
    total: Number(result.total) || 0,
  };
}

async function search(profile, query, page) {
  const c = cookie();
  const limit = 18;
  const offset = (Math.max(1, Number(page) || 1) - 1) * limit;
  const result = await qishui.handleQishuiSearch(String(query || ''), limit, c, offset);
  return {
    tracks: (result.songs || []).map(toTrack).filter(Boolean),
    more: !!result.hasMore,
    page: Math.max(1, Number(page) || 1),
  };
}

async function playback(profile, track, level) {
  const c = cookie();
  const result = await qishui.handleQishuiSongUrl({ id: track.rid, quality: level }, c);
  if (result.playable && result.url) {
    return {
      signedIn: true,
      member: !!result.isVip,
      restricted: !!result.trial,
      details: {
        url: result.url,
        headers: {},
        format: String(result.quality || 'm4a').toLowerCase(),
        quality: result.level || result.quality || 'standard',
        notice: result.encrypted ? '汽水加密音频，需解密后播放' : '使用汽水账号播放',
        encrypted: !!result.encrypted,
      },
    };
  }
  return {
    signedIn: true,
    member: !!result.isVip,
    restricted: true,
    message: result.message || '汽水当前账号无法播放此音质',
  };
}

module.exports = {
  read,
  listSongs,
  search,
  playback,
  qr: {
    create: () => qr().createQrCode(),
    check: token => qr().checkQrConnect(token),
    cookie,
    status: () => qr().getStatus(),
    clear: () => qr().clear(),
  },
};
