const {createHash} = require('node:crypto');
// 复用 Mineradio 的酷狗接入（GPL-3.0，来源见 vendor/mineradio/NOTICE.md）。
const kugouApi = require('../vendor/mineradio/kugou-api.js');

const origin = 'https://m.kugou.com';
const chinaDate = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai'});
const webSignatureSalt = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt';

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

async function kugouCredentials(profile) {
  const cookies = await profile.cookies.get({url: origin});
  const values = new Map(cookies.map(cookie => [cookie.name, cookie.value]));
  // KuGoo is a single cookie whose value contains several ampersand-separated fields.
  const cookie = values.get('KuGoo') || '';
  const fields = new URLSearchParams(cookie.includes('&') ? cookie : decode(cookie));
  const userid = fields.get('KugooID');
  const token = fields.get('t');
  if (!/^[1-9]\d{1,19}$/.test(userid || '') || !token) return null;
  const device = values.get('kg_mid') || '';
  const mid = /^\d{1,24}$/.test(device) ? device : BigInt('0x' + createHash('md5')
    .update('minelink:' + (device || profile.storagePath)).digest('hex').slice(0, 15)).toString();
  return {userid, token, mid, dfid: values.get('dfid') || '-'};
}

async function kugouDiscovery(profile, credentials) {
  const cookie = await kugouCookieString(profile);
  // 核心：读用户歌单（判断登录 + 拿歌单/收藏）。酷狗登录态以 KuGoo cookie 为准。
  const lib = await kugouApi.handleKugouUserPlaylists(cookie);
  const playlists = (Array.isArray(lib.playlists) ? lib.playlists : []).map(p => ({
    id: String(p.id), name: p.name, creator: p.creator, picUrl: p.cover, trackCount: Number(p.trackCount) || 0,
  }));
  if (!lib.playbackReady) return {signedIn: false};
  if (playlists.length) {
    return {signedIn: true, verified: true, nickname: lib.nickname, playlists};
  }
  // 降级：无歌单时仍尝试每日推荐，验证登录是否有效。
  try {
    const today = chinaDate.format(Date.now()).replaceAll('-', '');
    const {mid, dfid} = credentials;
    const params = {...credentials, appid: 1058, clientver: 1000,
      clienttime: Math.floor(Date.now() / 1000), uuid: '-', platform: 'ios'};
    const canonical = Object.keys(params).sort().map(key => `${key}=${params[key]}`).join('');
    const signature = createHash('md5').update(webSignatureSalt + canonical + webSignatureSalt).digest('hex');
    const query = new URLSearchParams({...params, signature});
    const response = await profile.fetch('https://gateway.kugou.com/everyday_song_recommend?' + query, {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: {Referer: origin + '/', 'x-router': 'everydayrec.service.kugou.com', mid, dfid},
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return {signedIn: true, verified: false, playlists: []};
    const result = await response.json().catch(() => null);
    const feed = result?.data;
    if (result?.status === 1 && Array.isArray(feed?.song_list) && String(feed.creation_date) === today && Number(feed.is_guarantee_rec) <= 0) {
      return {signedIn: true, verified: true, nickname: lib.nickname, songs: feed.song_list, playlists: []};
    }
    return {signedIn: true, verified: false};
  } catch {
    return {signedIn: true, verified: false};
  }
}

module.exports = {kugouCredentials, kugouDiscovery, kugouListSongs, kugouPlayback, kugouSearch};

// 从 Electron session 读取完整 cookie 字符串（酷狗 API 需要）。
async function kugouCookieString(profile) {
  const cookies = await profile.cookies.get({url: origin});
  return cookies.map(c => `${c.name}=${c.value}`).join('; ');
}

// kugou-api.js 返回的 track（name/artist/cover）→ Earloom 统一在线曲目字段。
function toKgTrack(t) {
  if (!t) return null;
  const hash = String(t.hash || t.fileHash || '');
  if (!hash) return null;
  return {
    id: 'online-' + createHash('sha256').update('kg:' + hash).digest('hex').slice(0, 24),
    rid: hash,
    source: 'kg',
    albumId: String(t.albumId || ''),
    qualityHashes: {'320k': String(t.hqHash || ''), flac: String(t.sqHash || ''), flac24bit: String(t.resHash || '')},
    online: true,
    title: String(t.name || t.title || ''),
    artist: String(t.artist || ''),
    album: String(t.album || ''),
    image: String(t.cover || ''),
    duration: Math.round(Number(t.duration || 0) / 1000),
    ext: '.mp3',
    bytes: 0,
    cover: '',
    hasLyrics: false,
  };
}

async function kugouListSongs(profile, id, page) {
  const cookie = await kugouCookieString(profile);
  const auth = kugouApi.extractKugouAuth(cookie);
  if (!auth.playbackReady) throw Error('请先在账号中心登录酷狗音乐');
  const limit = 50;
  const offset = (Math.max(1, Number(page) || 1) - 1) * limit;
  const result = await kugouApi.handleKugouPlaylistTracks(String(id), cookie, {paged: true, limit, offset});
  if (!Array.isArray(result.tracks)) throw Error(result.message || '酷狗暂时无法读取此歌单');
  return {
    playlist: {id: String(id), title: result.title || '酷狗歌单', creator: '', count: Number(result.total) || 0},
    tracks: result.tracks.map(toKgTrack).filter(Boolean),
    more: !!result.hasMore,
    total: Number(result.total) || 0,
  };
}

async function kugouPlayback(profile, track, level, input = {}) {
  const cookie = await kugouCookieString(profile);
  const result = await kugouApi.handleKugouSongUrl({
    hash: String(track.rid || track.hash || ''),
    albumId: String(track.albumId || ''),
    quality: level,
  }, cookie);
  if (result.playable && result.url) {
    return {
      signedIn: true,
      member: !!result.isVip,
      restricted: !!result.trial,
      details: {
        url: result.url,
        headers: {},
        format: String(result.format || 'mp3').toLowerCase(),
        quality: result.requestedQuality || 'standard',
        notice: '使用酷狗账号播放',
      },
    };
  }
  return {
    signedIn: true,
    member: !!result.isVip,
    restricted: true,
    message: result.message || '酷狗当前账号无法播放此音质',
  };
}

async function kugouSearch(profile, query, page) {
  const cookie = await kugouCookieString(profile);
  const limit = 18;
  const offset = (Math.max(1, Number(page) || 1) - 1) * limit;
  const tracks = await kugouApi.handleKugouSearch(String(query || ''), limit, cookie, offset);
  const rows = (Array.isArray(tracks) ? tracks : []).map(toKgTrack).filter(Boolean);
  return {tracks: rows, more: rows.length >= limit, page: Math.max(1, Number(page) || 1)};
}
