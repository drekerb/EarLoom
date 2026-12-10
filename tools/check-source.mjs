import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [path.join(root,'server.mjs'),path.join(root,'desktop'),path.join(root,'lib'),path.join(root,'resources','app'),path.join(root,'public'),path.join(root,'tools')];
let checked = 0;
async function walk(target) {
  for (const entry of await readdir(target,{withFileTypes:true})) {
    const full = path.join(target,entry.name);
    if (entry.isDirectory()) {
      if (!['node_modules','.cache','__pycache__','folia-full','liziair-stages'].includes(entry.name)) await walk(full);
      continue;
    }
    if (!entry.isFile() || !/\.(?:cjs|js|mjs)$/.test(entry.name)) continue;
    const result = spawnSync(process.execPath,['--check',full],{encoding:'utf8'});
    if (result.status !== 0) {
      console.error(path.relative(root,full) + '\n' + (result.stderr || result.stdout || 'Syntax check failed.'));
      process.exitCode = 1;
    }
    checked++;
  }
}
for (const item of files) {
  if (item.endsWith('.mjs')) {
    const result = spawnSync(process.execPath,['--check',item],{encoding:'utf8'});
    if (result.status !== 0) {
      console.error(path.relative(root,item) + '\n' + (result.stderr || result.stdout || 'Syntax check failed.'));
      process.exitCode = 1;
    }
    checked++;
  } else {
    await walk(item);
  }
}
if (!process.exitCode) console.log('JavaScript syntax check passed for ' + checked + ' files.');
