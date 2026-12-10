const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const electron = require('electron');

const root = path.resolve(__dirname, '../..');
const maxLogBytes = 512 * 1024;
let failing = false;

function replaceLiteral(text, candidate, replacement) {
  if (!candidate || candidate.length < 2) return text;
  return text.replace(new RegExp(candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), replacement);
}

function redact(value) {
  let text = String(value ?? '');
  for (const candidate of [
    os.homedir(),
    process.env.USERPROFILE,
    process.env.LOCALAPPDATA,
    process.env.APPDATA,
    process.env.USERNAME,
    process.env.COMPUTERNAME
  ]) {
    text = replaceLiteral(text, candidate, '<local-value>');
  }
  return text
    .replace(/\b[A-Z]:\\Users\\[^\\\s"'<>]+/gi, '<user-home>')
    .replace(/\b[A-Z]:[\\/](?:[^\r\n"'<> ]+[\\/])*[^\r\n"'<> ]+/g, '<local-path>')
    .replace(/\b\/[\w.-]+\/(?:Users|home)\/[^\s"'<>]+/gi, '<local-path>')
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, '<email>')
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi, '$1 <redacted>')
    .replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|client[_-]?secret|password|authorization|cookie|session(?:id)?|media[_-]?user[_-]?token)\s*[:=]\s*)[^\s,;"']+/gi, '$1<redacted>')
    .replace(/([?&](?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|client[_-]?secret|password|session(?:id)?)=)[^&#\s]+/gi, '$1<redacted>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<ip>')
    .replace(/\b(?:computer|machine)(?:name)?\s*[:=]\s*[^\s,;]+/gi, '$1=<redacted>')
    .slice(0, 12000);
}

function friendlyMessage(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || error || '');
  const missing = /MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND|ERR_DLOPEN_FAILED|ENOENT/i.test(code + ' ' + message);
  const explanation = missing
    ? '检测到运行组件或文件缺失。请重新下载并解压完整 ZIP 文件夹，确认没有单独移动 EXE。'
    : '请保留完整解压目录，并检查 error_log.txt 中的脱敏错误信息。';
  return [
    'EarLoom 桌面版启动或运行失败。',
    explanation,
    '程序会在错误提示显示约 6 秒后退出；日志保存在程序 EXE 同级的 error_log.txt。',
    '把该文件最后 20 行发到这里可以获得帮助：',
    'https://github.com/drekerb/EarLoom/issues/new/choose',
    '',
    redact(message).slice(0, 1200)
  ].join('\n');
}

function appendBoundedLog(logPath, content) {
  let previous = '';
  try {
    previous = fs.readFileSync(logPath, 'utf8');
  } catch {
    // A missing log is the normal first-run case.
  }
  const combined = (previous + content).slice(-maxLogBytes);
  fs.writeFileSync(logPath, combined, { encoding: 'utf8', mode: 0o600 });
}

function fatal(error) {
  if (failing) return;
  failing = true;
  const safeError = redact(error?.stack || error);
  const content = [
    new Date().toISOString(),
    'EarLoom desktop runtime error',
    'Node=' + process.version,
    'Electron=' + String(process.versions?.electron || 'unknown'),
    'Platform=' + process.platform + '/' + process.arch,
    safeError,
    ''
  ].join('\n');

  let logPath = path.join(root, 'error_log.txt');
  try {
    appendBoundedLog(logPath, content);
  } catch {
    try {
      const fallback = path.join(os.tmpdir(), 'EarLoom');
      fs.mkdirSync(fallback, { recursive: true });
      logPath = path.join(fallback, 'error_log.txt');
      appendBoundedLog(logPath, content);
    } catch {
      logPath = null;
    }
  }

  // 窗口销毁竞态（切换极简后台/关闭界面）不是致命故障：只记日志，不弹框、不退出。
  if (/Object has been destroyed|Render frame was disposed|WebContents .* deleted/i.test(String(error?.message || error))) return;

  try {
    electron.dialog.showErrorBox('EarLoom 无法继续运行', friendlyMessage(error));
  } catch {
    // The exit timer still keeps the process available for several seconds.
  }

  process.exitCode = 1;
  setTimeout(() => {
    try {
      electron.app.exit(1);
    } catch {
      process.exit(1);
    }
  }, 6000);
}

globalThis.minelinkFatal = fatal;
process.on('uncaughtException', fatal);
process.on('unhandledRejection', reason => fatal(reason instanceof Error ? reason : new Error(String(reason))));

try {
  for (const relative of [
    'server.mjs',
    'desktop/main.cjs',
    'public/index.html',
    'package.json',
    'runtime/node.exe',
    'models/whisper-small/MODEL.json',
    'icudtl.dat',
    'resources.pak',
    'ffmpeg.dll',
    'native/EarLoom.UI.exe',
    'native/EarLoom.Host.exe',
    'native/EarLoom.Taskbar.exe',
    'native/EarLoom.Fonts.exe',
    'native/EarLoom.Window.exe',
    'native/SystemMediaHost.exe'
  ]) {
    if (!fs.existsSync(path.join(root, relative))) {
      const error = new Error('缺少运行文件：' + relative);
      error.code = 'ENOENT';
      throw error;
    }
  }
  const optionalWorkers = [
    ['vendor/musicdl-runtime/musicdl-worker.exe', 'vendor/musicdl-runtime/Scripts/python.exe'],
    ['vendor/applemusic-runtime/apple-download-worker.exe', 'vendor/applemusic-runtime/Scripts/python.exe']
  ];
  for (const choices of optionalWorkers) {
    if (!choices.some(relative => fs.existsSync(path.join(root, relative)))) {
      const error = new Error('缺少下载辅助程序：' + choices[0]);
      error.code = 'ENOENT';
      throw error;
    }
  }
  require('../../desktop/main.cjs');
} catch (error) {
  fatal(error);
}
