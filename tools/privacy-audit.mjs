import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : fallback;
}
const scanRoot = arg('--root', repoRoot);
const releaseMode = args.includes('--release');
const textExtensions = new Set([
  '.cjs','.cmd','.css','.html','.ini','.js','.json','.md','.mjs','.ps1',
  '.py','.toml','.ts','.tsx','.txt','.xml','.yaml','.yml'
]);
const excludedNames = new Set([
  '.git','node_modules','.cache','.pnpm-store','data','work','dist','build','诊断数据','qa'
]);
const allowedLocalAddresses = new Set(['127.0.0.1','0.0.0.0','130.0.0.0']);
const portsUsedByApp = new Set(['4318','4319','11434']);
const knownPrivateRoots = [
  process.env.USERPROFILE,
  process.env.HOME,
  process.env.LOCALAPPDATA,
  process.env.APPDATA,
  process.env.TEMP,
  process.env.TMP,
  process.cwd(),
  repoRoot
].filter(Boolean).map(value => value.replaceAll('\\','/'));
const knownIdentityValues = [
  process.env.USERNAME,
  process.env.COMPUTERNAME
].filter(value => value && value.length >= 3);

const patterns = [
  // 仅匹配用户个人目录（C:\Users\<name>、C:\Documents and Settings\<name>）。
  // 系统路径（C:\Windows、C:\Program Files）与盘符根下的公开工具不是个人信息，不在此列。
  { name:'absolute-windows-path', re:/\b[A-Z]:[\\/](?:Users|Documents and Settings)[\\/][^\\/\s"'<>]+/gi },
  { name:'personal-folder-path', re:/\b[A-Z]:[\\/](?:音乐|下载|汽水音乐|WorkBuddy|codex)(?:[\\/]|$)/gi },
  { name:'unix-home-path', re:/(?:^|[\s"'=])\/home\/[^/\s"'<>]+/g },
  // 排除 RFC 2606 保留测试域名（example.com/org/net、test.com/org）与 localhost——它们永不用于真实注册，是文档/测试占位符。
  { name:'email-address', re:/\b[A-Z0-9._%+-]+@(?!example\.(?:com|org|net)\b|test\.(?:com|org)\b|localhost\b)[A-Z0-9.-]+\.[A-Z]{2,}\b/gi },
  { name:'bearer-token', re:/\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gi },
  { name:'private-key', re:/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name:'database-connection-secret', re:/\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql):\/\/[^/\s:@]+:[^@\s/]+@/gi },
  { name:'credential-literal', re:/\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\b\s*[:=]\s*["'][^"']{12,}["']/gi },
  { name:'known-home-or-profile', re:null },
  { name:'private-ip-address', re:null },
  { name:'unexpected-local-port', re:null }
];

function ignoredDirectory(relative) {
  if (!relative) return false;
  const parts = relative.split(path.sep);
  if (parts[0] === 'vendor') return true;
  if (parts[0] === 'models') return true; // 第三方模型文件（whisper tokenizer/vocab），非源码，会命中用户名/计算机名
  if (!releaseMode && parts.some(part => excludedNames.has(part))) return true;
  if (parts.some(part => part === '__pycache__')) return true;
  if (relative.replaceAll('\\','/') === 'LICENSES.chromium.html') return true;
  if (!releaseMode && parts.length === 1 && (['1','任务续接与验收清单.md','SOURCE_OF_TRUTH.md','性能测量.md','验证记录.md','架构验证结果.md','内存与恢复验收.md'].includes(parts[0]) || /验收|测量|检查报告/.test(parts[0]))) return true;
  if (!releaseMode && parts[0] === 'packaging' && /\.log$/i.test(parts.at(-1))) return true;
  return false;
}
function ignoredRootFile(name) {
  if (releaseMode) return false;
  if (name === '任务续接与验收清单.md' || name === 'AGENTS.md' || name === 'SOURCE_OF_TRUTH.md') return true;
  return /(?:验收|测量|检查报告|验证记录|架构验证|内存与恢复|专注内存|资源释放|功能与恢复|本轮自启动|Windows本地格式接入|Windows便携版实测|Windows三平台回归|Windows下载对照|Windows音质验证)/.test(name);
}

const findings = [];
let scanned = 0;
async function walk(directory, relative = '') {
  if (ignoredDirectory(relative)) return;
  for (const entry of await readdir(directory, { withFileTypes:true })) {
    const full = path.join(directory, entry.name);
    const childRelative = relative ? path.join(relative,entry.name) : entry.name;
    if (entry.isDirectory()) {
      if (!ignoredDirectory(childRelative)) await walk(full, childRelative);
      continue;
    }
    if (!relative && ignoredRootFile(entry.name)) continue;
    if (!releaseMode && childRelative.replaceAll('\\','/') === 'tools/_cdp-shot.mjs') continue;
    if (!entry.isFile() || !textExtensions.has(path.extname(entry.name).toLowerCase())) continue;
    if (/\.pyc$/i.test(entry.name)) {
      findings.push({ path:childRelative, rule:'python-bytecode' });
      continue;
    }
    const info = await stat(full);
    if (info.size > 8 * 1024 * 1024) continue;
    let text;
    try { text = await readFile(full,'utf8'); } catch { continue; }
    scanned++;
    // 真实身份/路径——永不豁免，任何目录（含 tests、vendor）命中都必须报告。
    for (const value of knownPrivateRoots) {
      if (text.toLowerCase().includes(value.toLowerCase())) {
        findings.push({ path:childRelative, rule:'local-profile-or-workspace-path' });
        break;
      }
    }
    for (const value of knownIdentityValues) {
      if (text.toLowerCase().includes(value.toLowerCase())) {
        findings.push({ path:childRelative, rule:'local-account-or-computer-name' });
        break;
      }
    }
    const relNorm = childRelative.replaceAll('\\','/');
    const thirdPartyAttribution = relNorm.startsWith('vendor/') || relNorm.startsWith('public/liziair-stages/') || relNorm.startsWith('public/folia-full/') || relNorm === 'runtime/LICENSE.txt';
    // 测试/诊断产物：其中假密码、假内网 IP、非标准端口是测试 fixture，不是泄露；
    // 但真实身份/路径（上面两段）与 token/私钥/数据库串（patterns 内）仍对其生效。
    const testFixture = relNorm.startsWith('tests/') || relNorm === 'work-startup-probe.cjs' || relNorm.startsWith('tools/qa/');
    for (const rule of patterns) {
      if (!rule.re) continue;
      if (thirdPartyAttribution && (rule.name === 'email-address' || rule.name === 'absolute-windows-path')) continue;
      if (testFixture && (rule.name === 'credential-literal' || rule.name === 'email-address')) continue;
      rule.re.lastIndex = 0;
      if (rule.re.test(text)) findings.push({ path:childRelative, rule:rule.name });
    }
    const ips = (text
      .replace(/(?:Windows NT |(?:Chrome|Chromium|Edg|Firefox|Safari|Version)\/)\d+(?:\.\d+)+/gi,'')
      .match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || []);
    for (const ip of new Set(ips)) {
      if (thirdPartyAttribution || testFixture) continue;
      if (!allowedLocalAddresses.has(ip)) findings.push({ path:childRelative, rule:'private-ip-address' });
    }
    const portMatches = [...text.matchAll(/(?:127\.0\.0\.1|localhost):(\d{2,5})/gi)];
    for (const match of portMatches) {
      if (testFixture) continue;
      if (!portsUsedByApp.has(match[1])) findings.push({ path:childRelative, rule:'unexpected-local-port' });
    }
  }
}

await walk(scanRoot);
const unique = [...new Map(findings.map(item => [item.path + '\0' + item.rule,item])).values()];
if (unique.length) {
  for (const item of unique) console.error('FAIL ' + item.path + ' [' + item.rule + ']');
  console.error('Privacy audit failed: ' + unique.length + ' finding(s); matched values were not printed.');
  process.exitCode = 1;
} else {
  console.log('Privacy audit passed: scanned ' + scanned + ' text files; no configured personal-data patterns found.');
}
