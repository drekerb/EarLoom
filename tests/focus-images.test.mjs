import {test} from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {mkdtemp,readdir,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import sharp from 'sharp';import {FocusImages} from '../lib/focus-images.mjs';
test('focus custom images decode for real, persist, isolate accounts and preserve shared files',async()=>{
 const folder=await mkdtemp(path.join(os.tmpdir(),'minelink-focus-images-')),db=new DatabaseSync(':memory:');
 try{const images=new FocusImages(db,folder),png=await sharp({create:{width:20,height:20,channels:3,background:'#34aabe'}}).png().toBuffer(),a=await images.add('alice',png,'封面.png'),b=await images.add('bob',png,'same.png');
 assert.equal(images.list('alice').length,1);assert.ok(a.url.endsWith(a.id));assert.equal((await sharp(await images.bytes('alice',a.id)).metadata()).format,'webp');await assert.rejects(()=>images.bytes('bob',a.id),/找不到/);
 await images.remove('alice',a.id);assert.ok((await images.bytes('bob',b.id)).length);assert.equal((await readdir(path.join(folder,'focus-assets'))).length,2);await images.remove('bob',b.id);assert.equal((await readdir(path.join(folder,'focus-assets'))).length,0);await assert.rejects(()=>images.add('alice',Buffer.from('<script>bad</script>'),'bad.svg'),/无法读取/);
 }finally{db.close();await rm(folder,{recursive:true,force:true});}
});
