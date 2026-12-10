const {createHash} = require('node:crypto');
const origin = 'https://y.qq.com';
const chinaDate = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai'});
const authCodes = new Set([301, 401, 1000, 104400]);

function qqRpc(module, method, param) {
  return {module, method, param};
}

async function request(profile, {uin, ticket}, rpc) {
  const response = await profile.fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST', credentials: 'include', redirect: 'error', cache: 'no-store',
    headers: {Referer: origin + '/', 'Content-Type': 'application/json'},
    body: JSON.stringify({comm: {ct: 19, cv: 0, uin, authst: ticket, format: 'json'}, ...rpc}),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error('QQ 音乐暂时无法访问（HTTP ' + response.status + '）');
  return response.json();
}

async function qqCredentials(profile) {
  const cookies = await profile.cookies.get({url: origin});
  const values = new Map(cookies.map(cookie => [cookie.name, cookie.value]));
  const rawId = values.get('login_type') === '2' ? values.get('wxuin') || values.get('uin') : values.get('uin') || values.get('qqmusic_uin');
  const uin = rawId?.match(/^o?0*([1-9]\d{3,19})$/i)?.[1];
  const ticket = values.get('qm_keyst') || values.get('qqmusic_key');
  return uin && ticket ? {uin, ticket} : null;
}

async function qqDiscovery(profile, credentials) {
  const {uin} = credentials;
  // 核心：读用户歌单（创建 + 收藏）。QQ 音乐用 uin + 网页 cookie（g_tk 固定 5381）。
  let playlists = [];
  try {
    const [created, collected] = await Promise.all([
      qqGet(profile, 'https://c.y.qq.com/rsc/fcgi-bin/fcg_user_created_diss', {
        hostUin: 0, hostuin: uin, sin: 0, size: 200, g_tk: 5381, loginUin: uin,
        format: 'json', inCharset: 'utf8', outCharset: 'utf-8', notice: 0, platform: 'yqq.json', needNewCode: 0,
      }).catch(() => null),
      qqGet(profile, 'https://c.y.qq.com/fav/fcgi-bin/fcg_get_profile_order_asset.fcg', {
        ct: 20, cid: 205360956, userid: uin, reqtype: 3, sin: 0, ein: 199,
      }).catch(() => null),
    ]);
    for (const row of (created?.data?.disslist || [])) if (row?.dissid && row?.diss_name) playlists.push({id: row.dissid, name: row.diss_name, creator: {nickname: row.nickname || row.hostname}, picUrl: row.diss_cover || row.logo || row.picurl, trackCount: Number(row.song_cnt) || 0});
    for (const row of (collected?.data?.cdlist || [])) if (row?.dissid && row?.diss_name) playlists.push({id: row.dissid, name: row.diss_name, creator: {nickname: row.nickname || row.hostname}, picUrl: row.diss_cover || row.logo || row.picurl, trackCount: Number(row.song_cnt) || 0});
  } catch {}
  if (playlists.length) return {signedIn: true, verified: true, playlists};

  const today = chinaDate.format(Date.now());
  const reply = await request(profile, credentials, {
    daily: qqRpc('music.recommend.RecommendFeed', 'get_recommend_feed', {direction: 0, page: 1, v_cache: [], v_uniq: [], s_num: 0}),
    playlists: qqRpc('music.playlist.PlaylistSquare', 'GetRecommendFeed', {From: 0, Size: 20}),
  });
  if ([reply.code, reply.daily?.code].some(code => authCodes.has(Number(code)))) return {signedIn: false};
  if (reply.daily?.code !== 0) throw Error('QQ 音乐暂时无法读取账号推荐');
  const shelves = reply.daily.data?.v_shelf || [];
  const cards = shelves.flatMap(shelf => (shelf.v_niche || []).flatMap(niche => niche.v_card || []));
  const dailyIds = new Set(cards.filter(card => Number(card.subtype) === 510 && Number(card.time) > 0 &&
    Number(card.time) <= 8.64e12 && chinaDate.format(Number(card.time) * 1000) === today).map(card => Number(card.id || card.subid)));
  if (dailyIds.size !== 1) return {signedIn: true, verified: false};
  const [disstid] = dailyIds;
  if (!Number.isSafeInteger(disstid) || disstid <= 0) return {signedIn: true, verified: false};

  const detail = await request(profile, credentials, {
    list: qqRpc('music.srfDissInfo.DissInfo', 'CgiGetDiss', {disstid, tag: true, song_begin: 0, song_num: 30, userinfo: true, orderlist: true}),
  });
  if ([detail.code, detail.list?.code, detail.list?.data?.code].some(code => authCodes.has(Number(code)))) return {signedIn: false};
  const data = detail.list?.data;
  if (detail.list?.code !== 0 || data?.code !== 0 || !Array.isArray(data.songlist) || !data.songlist.length || chinaDate.format(Date.now()) !== today) {
    return {signedIn: true, verified: false};
  }
  const square = reply.playlists?.code === 0 && Array.isArray(reply.playlists.data?.List) ?
    reply.playlists.data.List.map(row => row.Playlist?.basic).filter(row => row?.tid && row.title).map(row => ({
      id: row.tid, name: row.title, creator: {nickname: row.creator?.nick},
      picUrl: row.cover?.medium_url || row.cover?.default_url, trackCount: row.song_cnt, playCount: row.play_cnt,
    })) : undefined;
  return {signedIn: true, verified: true, songs: data.songlist, playlists: square};
}

async function qqGet(profile, targetUrl, params) {
  const u = new URL(targetUrl);
  if (params) for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, String(v));
  const response = await profile.fetch(u.href, {
    credentials: 'include', redirect: 'error', cache: 'no-store',
    headers: {Referer: 'https://y.qq.com/', 'User-Agent': 'Mozilla/5.0'},
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error('QQ 音乐暂时无法访问（HTTP ' + response.status + '）');
  return response.json();
}

// QQ 歌单歌曲行（songmid/songname/singer/albummid）→ Earloom 统一在线曲目字段。
function toQQTrack(t) {
  const mid = String(t.songmid || t.mid || '');
  if (!mid) return null;
  return {
    id: 'online-' + createHash('sha256').update('tx:' + mid).digest('hex').slice(0, 24),
    rid: mid,
    source: 'tx',
    platformSongId: t.id || t.songid,
    albumId: t.albummid || (t.album && t.album.mid),
    online: true,
    title: String(t.songname || t.name || t.title || ''),
    artist: (Array.isArray(t.singer) ? t.singer : []).map(a => a && a.name).filter(Boolean).join(' / '),
    album: String(t.albumname || (t.album && t.album.name) || ''),
    image: t.albummid ? 'https://y.gtimg.cn/music/photo_new/T002R300x300M000' + t.albummid + '.jpg' : '',
    duration: Number(t.interval) || 0,
    ext: '.mp3',
    bytes: 0,
    cover: '',
    hasLyrics: false,
  };
}

async function qqListSongs(profile, id, page) {
  const credentials = await qqCredentials(profile);
  if (!credentials) throw Error('请先在账号中心登录 QQ 音乐');
  const pageSize = 30;
  const begin = (Math.max(1, Number(page) || 1) - 1) * pageSize;
  const param = {tag: true, song_begin: begin, song_num: pageSize, userinfo: true, orderlist: true};
  if (id === 'qq-liked' || id === '201') { param.disstid = 0; param.dirid = 201; }
  else { param.disstid = Number(id) || 0; }
  const detail = await request(profile, credentials, {
    list: qqRpc('music.srfDissInfo.DissInfo', 'CgiGetDiss', param),
  });
  if ([detail.code, detail.list?.code, detail.list?.data?.code].some(code => authCodes.has(Number(code)))) throw Error('QQ 音乐登录已过期，请重新登录');
  const data = detail.list?.data;
  if (detail.list?.code !== 0 || data?.code !== 0 || !Array.isArray(data.songlist)) throw Error('QQ 音乐暂时无法读取此歌单');
  const tracks = data.songlist.map(toQQTrack).filter(Boolean);
  return {
    playlist: {id: String(id), title: data.dirinfo?.title || (id === 'qq-liked' || id === '201' ? '我喜欢的歌曲' : 'QQ 歌单'), creator: '', count: Number(data.total_song_num) || tracks.length},
    tracks,
    more: begin + tracks.length < Number(data.total_song_num) || 0,
  };
}

module.exports = {qqCredentials, qqDiscovery, qqListSongs};
