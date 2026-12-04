const {createHash} = require('node:crypto');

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
  const today = chinaDate.format(Date.now()).replaceAll('-', '');
  const {mid, dfid} = credentials;
  const params = {...credentials, appid: 1058, clientver: 1000,
    clienttime: Math.floor(Date.now() / 1000), uuid: '-', platform: 'ios'};
  const canonical = Object.keys(params).sort().map(key => `${key}=${params[key]}`).join('');
  const signature = createHash('md5').update(webSignatureSalt + canonical + webSignatureSalt).digest('hex');
  const query = new URLSearchParams({...params, signature});
  let response;
  try {
    response = await profile.fetch('https://gateway.kugou.com/everyday_song_recommend?' + query, {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: {Referer: origin + '/', 'x-router': 'everydayrec.service.kugou.com', mid, dfid},
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw Error('酷狗账号推荐暂时无法访问');
  }
  if (!response.ok) throw Error('酷狗账号推荐暂时无法访问（HTTP ' + response.status + '）');
  const result = await response.json().catch(() => null);
  if (!result) throw Error('酷狗账号推荐暂时无法读取');
  const feed = result.data;
  if (result.status !== 1 || !Array.isArray(feed?.song_list) || String(feed.creation_date) !== today ||
      Number(feed.is_guarantee_rec) > 0 || chinaDate.format(Date.now()).replaceAll('-', '') !== today) {
    return {signedIn: true, verified: false};
  }
  return {signedIn: true, verified: true, songs: feed.song_list};
}

module.exports = {kugouCredentials, kugouDiscovery};
