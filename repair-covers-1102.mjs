import {DatabaseSync} from 'node:sqlite';
import {readTags} from './lib/tags.mjs';
import {writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const db=new DatabaseSync('data/library.sqlite');
const rows=db.prepare("SELECT id,title,local_path,hash,ext FROM tracks WHERE cover='' ").all();
let restored=0,missing=0,failed=0;const details=[];
for(const t of rows){try{const result=await readTags(t.local_path||path.join('data/music',t.hash+t.ext));if(!result.cover){missing++;continue;}const bytes=Buffer.from(result.cover,'base64'),hash=createHash('sha256').update(bytes).digest('hex');await writeFile('data/covers/'+hash+'.jpg',bytes);await writeFile('data/covers/'+hash+'-small.jpg',Buffer.from(result.thumb,'base64'));db.prepare("UPDATE tracks SET cover=? WHERE id=? AND cover='' ").run(hash,t.id);restored++;details.push({title:t.title,bytes:bytes.length});}catch{failed++;}}
db.close();const report={checked:rows.length,restored,missing,failed,details};await writeFile('诊断数据/cover-repair-1102.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
