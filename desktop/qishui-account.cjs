const {execFile} = require('node:child_process');
const path = require('node:path');
const {promisify} = require('node:util');
const {shell} = require('electron');

const run = promisify(execFile);
const launch = [
  "$ErrorActionPreference = 'Stop'",
  "$apps = (New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder')",
  "$soda = $apps.ParseName('com.soda.music')",
  "if (-not $soda) { Write-Output 'missing'; exit }",
  "$soda.InvokeVerb('open')",
  "Write-Output 'opened'",
].join('\n');

module.exports = async function openQishuiAccount() {
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const command = Buffer.from(launch, 'utf16le').toString('base64');
  const {stdout} = await run(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', command], {
    windowsHide: true, timeout: 10000,
  });
  if (stdout.trim() === 'opened') return {opened: 'app'};
  if (stdout.trim() !== 'missing') throw new Error('Unexpected Windows app launch result');
  await shell.openExternal('https://www.qishui.com/download');
  return {opened: 'download'};
};
