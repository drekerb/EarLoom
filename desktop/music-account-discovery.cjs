const {BrowserWindow, session} = require('electron');
const {createHash} = require('node:crypto');
const {qqDiscovery, qqCredentials, qqListSongs} = require('./qq-discovery.cjs');
let kugou = null;
try { kugou = require('./kugou-discovery.cjs'); } catch {}
const netease=require('./netease-account.cjs');

const origin = 'https://music.163.com';
const login = `${origin}/login?targetUrl=${encodeURIComponent(origin + '/discover/recommend/taste')}`;
const cookieName = 'MUSIC_U';
const loginHosts = new Set(['music.163.com', 'reg.163.com', 'dl.reg.163.com']);

const providers = {
  wy: {name: '网易云音乐', login, hosts: loginHosts, read: netease.read, listSongs:netease.listSongs, playback:netease.playback, credentials: async profile => {
    const cookies = await profile.cookies.get({url: origin, name: cookieName});
    return cookies[0]?.value;
  }},
  tx: {name: 'QQ 音乐', login: 'https://y.qq.com/n/ryqq_v2/',
    hosts: new Set(['y.qq.com', 'xui.ptlogin2.qq.com', 'ui.ptlogin2.qq.com', 'ptlogin2.qq.com',
      'ssl.ptlogin2.qq.com', 'graph.qq.com', 'open.weixin.qq.com', 'login.weixin.qq.com']),
    read: qqDiscovery, listSongs: qqListSongs, credentials: qqCredentials},
  ...(kugou ? {kg: {name: '酷狗音乐', login: 'https://m.kugou.com/loginReg.php?act=login',
    hosts: new Set(['m.kugou.com', 'm3ws.kugou.com', 'www.kugou.com', 'h5.kugou.com', 'loginservice.kugou.com',
      'login-user.kugou.com', 'openplat-user.kugou.com', 'reg-user.kugou.com', 'open.weixin.qq.com', 'login.weixin.qq.com',
      'graph.qq.com', 'xui.ptlogin2.qq.com', 'ptlogin2.qq.com', 'ssl.ptlogin2.qq.com']),
    read: kugou.kugouDiscovery, listSongs: kugou.kugouListSongs, playback: kugou.kugouPlayback, search: kugou.kugouSearch, credentials: kugou.kugouCredentials}} : {}),
};

function allowed(url, hosts) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && hosts.has(parsed.hostname);
  } catch {
    return false;
  }
}

module.exports = function musicAccountDiscovery(parent) {
  const windows = new Map();
  const revisions = new Map();
  const signOuts = new Map();
  return async (uid, source, action, input={}) => {
    const provider = providers[source];
    if (!provider) throw Error('此平台账号适配器仅完整安装包提供');
    const key = source + '-' + createHash('sha256').update(uid).digest('hex').slice(0, 24);
    const profile = session.fromPartition('persist:minelink-discovery-' + key);
    if (signOuts.has(key)) await signOuts.get(key);
    if (action === 'open') {
      const current = windows.get(key);
      if (current && !current.isDestroyed()) {
        current.focus();
        return {pending: true};
      }
      const window = new BrowserWindow({width: 920, height: 740, parent: parent() || undefined,
        title: '登录' + provider.name, webPreferences: {session: profile, sandbox: true, contextIsolation: true, nodeIntegration: false}});
      windows.set(key, window);
      window.on('closed', () => windows.delete(key));
      profile.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
      window.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
      const restrict = (event, url) => { if (!allowed(typeof url === 'string' ? url : event.url, provider.hosts)) event.preventDefault(); };
      window.webContents.on('will-navigate', restrict);
      window.webContents.on('will-redirect', restrict);
      try {
        await window.loadURL(provider.login);
      } catch (error) {
        if (!window.isDestroyed() && error.code !== 'ERR_ABORTED') {
          window.close();
          throw Error('无法打开' + provider.name + '登录页，请重试');
        }
      }
      return {pending: true};
    }
    if (action === 'logout') {
      windows.get(key)?.close();
      revisions.set(key, (revisions.get(key) || 0) + 1);
      const clearing = profile.clearStorageData();
      signOuts.set(key, clearing);
      try { await clearing; } finally { signOuts.delete(key); }
      return {signedIn: false};
    }
    if (!['read','summary','playlist','playback'].includes(action)) throw Error('无效的登录操作');
    const revision = revisions.get(key);
    const credentials = await provider.credentials(profile);
    if (!credentials) return {signedIn: false};
    const feed=action==="playlist"?await provider.listSongs?.(profile,input.id,input.page):
      action==="playback"?await provider.playback?.(profile,input.track,input.level,input):
      await provider.read(profile,source==="wy"?{summary:action==="summary"}:credentials);
    const current = await provider.credentials(profile);
    if (revision !== revisions.get(key) || JSON.stringify(credentials) !== JSON.stringify(current)) {
      return {signedIn: false};
    }
    if ((action==="summary"||action==="read")&&feed?.signedIn) {
      windows.get(key)?.close();
      await profile.cookies.flushStore();
    }
    return feed;
  };
};
