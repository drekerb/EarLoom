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
  const playlists = reply.playlists?.code === 0 && Array.isArray(reply.playlists.data?.List) ?
    reply.playlists.data.List.map(row => row.Playlist?.basic).filter(row => row?.tid && row.title).map(row => ({
      id: row.tid, name: row.title, creator: {nickname: row.creator?.nick},
      picUrl: row.cover?.medium_url || row.cover?.default_url, trackCount: row.song_cnt, playCount: row.play_cnt,
    })) : undefined;
  return {signedIn: true, verified: true, songs: data.songlist, playlists};
}

module.exports = {qqCredentials, qqDiscovery};
