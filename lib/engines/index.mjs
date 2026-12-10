import wyEngine from './netease-engine.mjs';
import kgEngine from './kugou-engine.mjs';
import qishuiEngine from './qishui-engine.mjs';

export const DOWNLOAD_ENGINES = {
  'wy-engine': wyEngine,
  'kg-engine': kgEngine,
  'qishui-engine': qishuiEngine,
};

export const ENGINE_NAMES = {
  'wy-engine': '网易云引擎',
  'kg-engine': '酷狗引擎',
  'qishui-engine': '汽水引擎',
};

export function isDownloadEngine(id) {
  return Object.hasOwn(DOWNLOAD_ENGINES, String(id || ''));
}

export function engineFor(id) {
  return DOWNLOAD_ENGINES[String(id || '')] || null;
}

// 桌面端会通过 globalThis.minelinkProviderCookie(platform) 提供已登录账号的 Cookie；
// 命令行/服务端单独运行时没有该全局，返回空串，引擎按匿名能力工作并如实说明限制。
export async function engineCookie(platform) {
  try {
    const value = await globalThis.minelinkProviderCookie?.(platform);
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}
