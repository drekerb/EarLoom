import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name);
  if (index < 0 || !args[index + 1]) throw new Error('Missing option ' + name);
  return path.resolve(args[index + 1]);
}
const electronDir = option('--electron-dir');
const vcRuntimeDir = option('--vc-runtime-dir');
if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('The desktop release target is currently Windows x64 only.');
}

const distRoot = path.join(root, 'dist');
const stage = path.join(distRoot, '音乐软件');
const zipFile = path.join(distRoot, 'MineLink-Windows-x64.zip');
if (!path.resolve(stage).startsWith(path.resolve(distRoot) + path.sep)) throw new Error('Unsafe release output path.');
await rm(stage, { recursive: true, force: true });
await rm(zipFile, { force: true });
await rm(zipFile + '.sha256', { force: true });
await mkdir(stage, { recursive: true });

const required = [
  'desktop', 'lib', 'models/whisper-small', 'native', 'node_modules',
  'public', 'resources/app', 'runtime', 'vendor'
];
for (const relative of required) {
  const source = path.join(root, relative);
  if (!(await stat(source).catch(() => null))) throw new Error('Required release resource is missing: ' + relative);
}
for (const relative of [
  'runtime/node.exe',
  'vendor/musicdl-runtime/musicdl-worker.exe',
  'vendor/applemusic-runtime/apple-download-worker.exe',
  'models/whisper-small/onnx/decoder_model_merged_quantized.onnx',
  'models/whisper-small/onnx/encoder_model_quantized.onnx',
  'native/MineLink.UI.exe',
  'native/MineLink.Host.exe',
  'native/MineLink.Taskbar.exe',
  'native/MineLink.Fonts.exe',
  'native/MineLink.Window.exe',
  'native/SystemMediaHost.exe',
  'README.md',
  'NOTICE.md',
  'docs/使用说明.txt'
]) {
  if (!(await stat(path.join(root, relative)).catch(() => null))) {
    throw new Error('Required onedir runtime file is missing: ' + relative);
  }
}
for (const relative of [
  'vendor/musicdl-runtime/pyvenv.cfg',
  'vendor/applemusic-runtime/pyvenv.cfg'
]) {
  if (await stat(path.join(root, relative)).catch(() => null)) {
    throw new Error('A local Python virtual environment exists at a worker output path; build clean PyInstaller onedir workers before packaging.');
  }
}

function safeRelative(relative) {
  const normalized = relative.replaceAll('\\', '/');
  const parts = normalized.split('/');
  if (parts.includes('.git') || parts.includes('data') || parts.includes('work') ||
      parts.includes('诊断数据') || parts.includes('dist') || parts.includes('build') ||
      parts.includes('.cache')) return false;
  if (parts.includes('__pycache__')) return false;
  if (/\.py[cod]$/i.test(normalized) || /\.log$/i.test(normalized) || /(^|\/)error_log\.txt$/i.test(normalized)) return false;
  if (/(^|\/)\.env(?:\.|$)/i.test(normalized)) return false;
  if (/\.(sqlite3?|db|pem|key|p12|pfx)$/i.test(normalized)) return false;
  if (parts.includes('.venv') || parts.includes('venv') || parts.includes('env') || parts.includes('profiles')) return false;
  if (path.basename(normalized).toLowerCase() === 'pyvenv.cfg') return false;
  return true;
}
async function copyTree(source, destination) {
  await cp(source, destination, {
    recursive: true,
    dereference: true,
    filter: async sourcePath => safeRelative(path.relative(root, sourcePath))
  });
}

for (const entry of await readdir(electronDir, { withFileTypes: true })) {
  const source = path.join(electronDir, entry.name);
  if (entry.name.toLowerCase() === 'electron.exe') {
    await cp(source, path.join(stage, 'MineLink.exe'));
  } else if (entry.name.toLowerCase() === 'license') {
    const licenseDir = path.join(stage, 'LICENSES');
    await mkdir(licenseDir, {recursive:true});
    await cp(source, path.join(licenseDir, 'Electron-MIT.txt'));
  } else if (safeRelative(path.relative(electronDir, source))) {
    await cp(source, path.join(stage, entry.name), { recursive: true, dereference: true });
  }
}
if (!(await stat(path.join(stage, 'MineLink.exe')).catch(() => null))) throw new Error('Electron archive did not contain electron.exe.');

for (const relative of required) {
  await copyTree(path.join(root, relative), path.join(stage, relative));
}
for (const relative of [
  'server.mjs', 'package.json', 'online-sources.json', 'MineLink.ico',
  'Earloom.ico', 'LICENSE', 'README.md', 'NOTICE.md'
]) {
  const source = path.join(root, relative);
  if (await stat(source).catch(() => null)) await cp(source, path.join(stage, relative));
}
const licenseSource = path.join(root, 'LICENSES');
if (await stat(licenseSource).catch(() => null)) {
  const licenseStage = path.join(stage, 'LICENSES');
  await mkdir(licenseStage, {recursive:true});
  for (const entry of await readdir(licenseSource, {withFileTypes:true})) {
    if (!entry.isFile() || !safeRelative(entry.name)) continue;
    await cp(path.join(licenseSource, entry.name), path.join(licenseStage, entry.name));
  }
}
for (const entry of await readdir(vcRuntimeDir, { withFileTypes: true })) {
  if (entry.isFile() && /\.dll$/i.test(entry.name)) {
    await cp(path.join(vcRuntimeDir, entry.name), path.join(stage, entry.name));
  }
}

await cp(path.join(root, 'docs', '使用说明.txt'), path.join(stage, '使用说明.txt'));

const manifest = [];
async function walk(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) await walk(full, relative);
    else if (entry.isFile()) {
      const digest = createHash('sha256');
      for await (const chunk of createReadStream(full)) digest.update(chunk);
      manifest.push(digest.digest('hex') + '  ' + relative);
    }
  }
}
await walk(stage);
manifest.sort((a, b) => a.localeCompare(b, 'en'));
await writeFile(path.join(stage, 'SHA256SUMS.txt'), manifest.join('\n') + '\n', 'utf8');

const audit = spawnSync(process.execPath, [path.join(root, 'tools/privacy-audit.mjs'), '--root', stage, '--release'], { stdio: 'inherit' });
if (audit.error) throw audit.error;
if (audit.status !== 0) throw new Error('Privacy audit failed; ZIP creation stopped.');

const quote = value => value.replaceAll("'", "''");
const zipCommand = [
  "$ErrorActionPreference='Stop'",
  'Add-Type -AssemblyName System.IO.Compression.FileSystem',
  "[IO.Compression.ZipFile]::CreateFromDirectory('" + quote(stage) + "','" +
    quote(zipFile) + "',[IO.Compression.CompressionLevel]::Optimal,$true)",
  "$archive=[IO.Compression.ZipFile]::OpenRead('" + quote(zipFile) + "')",
  "try { $names=$archive.Entries.FullName; if ($names -notcontains '音乐软件/使用说明.txt' -or $names -notcontains '音乐软件/MineLink.exe') { throw 'ZIP layout verification failed.' }; $bad=$names | Where-Object { $_ -match '(^|/)(data|work|诊断数据|.git|.cache|__pycache__|venv|.venv)(/|$)|\\.py[cod]$|\\.log$|(^|/)error_log\\.txt$|pyvenv\\.cfg' }; if ($bad) { throw 'ZIP contains excluded personal or generated files.' } } finally { $archive.Dispose() }"
].join('; ');
const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', zipCommand], { stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error('ZIP creation or layout verification failed with exit code ' + result.status);

const hash = createHash('sha256');
for await (const chunk of createReadStream(zipFile)) hash.update(chunk);
const zipHash = hash.digest('hex');
await writeFile(zipFile + '.sha256', zipHash + '  ' + path.basename(zipFile) + '\n', 'utf8');
console.log('Created onedir folder: ' + stage);
console.log('Created ZIP: ' + zipFile);
console.log('SHA-256: ' + zipHash);
