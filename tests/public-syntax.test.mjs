import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

test('all public app modules parse before boot',()=>{
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
 const result=spawnSync(process.execPath,[path.join(root,'tools','check-source.mjs')],{cwd:root,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr||result.stdout||'source syntax check failed');
});
