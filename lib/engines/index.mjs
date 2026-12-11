// 三个平台下载引擎是私有构建的一部分，不进入公开源码。
// 本地/完整安装包存在这些文件时会自动加载；公开仓库缺少文件时保持空集合，
// 搜索、播放与 UI 仍可正常使用，下载入口会明确提示“下载工具无效”。
const engineSpecs = [
  ['wy-engine', './netease-engine.mjs'],
  ['kg-engine', './kugou-engine.mjs'],
  ['qishui-engine', './qishui-engine.mjs'],
];

const loadedEngines = [];
for (const [id, specifier] of engineSpecs) {
  try {
    const module = await import(new URL(specifier, import.meta.url));
    if (module?.default) loadedEngines.push([id, module.default]);
  } catch (error) {
    // 公开仓库不含私有引擎文件；依赖缺失同样视为该引擎未随包提供。
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  }
}

export const DOWNLOAD_ENGINES = Object.fromEntries(loadedEngines);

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
