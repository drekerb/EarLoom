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
  '.git','node_modules','.cache','.pnpm-store','data','work','dist','build','诊断数据'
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
  { name:'absolute-windows-path', re:/\b[A-Z]:[\\/](?:Users[\\/][^\\/\s"'<>]+|[^\s"'<>]+)/gi },
  { name:'unix-home-path', re:/(?:^|[\s"'=])\/home\/[^/\s"'<>]+/g },
  { name:'email-address', re:/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi },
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
  if (!releaseMode && parts.some(part => excludedNames.has(part))) return true;
  if (parts.some(part => part === '__pycache__')) return true;
  if (relative.replaceAll('\\','/') === 'LICENSES.chromium.html') return true;
  if (!releaseMode && parts.length === 1 && (['1','任务续接与验收清单.md','SOURCE_OF_TRUTH.md','性能测量.md','验证记录.md','架构验证结果.md','内存与恢复验收.md'].includes(parts[0]) || /验收|测量|检查报告/.test(parts[0]))) return true;
  if (!releaseMode && parts[0] === 'packaging' && /\.log$/i.test(parts.at(-1))) return true;
  return false;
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
    const thirdPartyAttribution = relNorm.startsWith('vendor/') || relNorm.startsWith('public/liziair-stages/');
    for (const rule of patterns) {
      if (!rule.re || (thirdPartyAttribution && rule.name === 'email-address')) continue;
      rule.re.lastIndex = 0;
      if (rule.re.test(text)) findings.push({ path:childRelative, rule:rule.name });
    }
    const ips = text.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [];
    for (const ip of new Set(ips)) {
      if (thirdPartyAttribution && /^\d{1,3}\.0\.0\.0$/.test(ip)) continue;
      if (!allowedLocalAddresses.has(ip)) findings.push({ path:childRelative, rule:'private-ip-address' });
    }
    const portMatches = [...text.matchAll(/(?:127\.0\.0\.1|localhost):(\d{2,5})/gi)];
    for (const match of portMatches) {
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
