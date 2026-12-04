import test from 'node:test';import assert from 'node:assert/strict';import sharp from 'sharp';import {randomBytes} from 'node:crypto';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {readTags} from '../lib/tags.mjs';
test('large embedded PNG cover is decoded into bounded full and thumbnail images',async()=>{const dir=await mkdtemp(path.join(tmpdir(),'minelink-cover-'));try{const png=await sharp(randomBytes(1700*1700*3),{raw:{width:1700,height:1700,channels:3}}).png({compressionLevel:0}).toBuffer();assert.ok(png.length>8*1024*1024);const u=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};const mime=Buffer.from('image/png');const picture=Buffer.concat([u(3),u(mime.length),mime,u(0),u(1700),u(1700),u(24),u(0),u(png.length),png]);const header=Buffer.alloc(4);header[0]=0x86;header.writeUIntBE(picture.length,1,3);const file=path.join(dir,'cover.flac');await writeFile(file,Buffer.concat([Buffer.from('fLaC'),Buffer.from([0,0,0,34]),Buffer.alloc(34),header,picture]));const tags=await readTags(file);assert.ok(tags.cover);assert.equal((await sharp(Buffer.from(tags.cover,'base64')).metadata()).width,640);assert.equal((await sharp(Buffer.from(tags.thumb,'base64')).metadata()).width,96);}finally{await rm(dir,{recursive:true,force:true});}});
test('an embedded 8192 by 8192 JPEG uses bounded derivatives',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'earloom-large-jpeg-'));
 try{
  const edge=8192;
  const jpeg=await sharp({create:{width:edge,height:edge,channels:3,background:'#425580'}}).jpeg().toBuffer();
  const int=n=>{const field=Buffer.alloc(4);field.writeUInt32BE(n);return field;};
  const mime=Buffer.from('image/jpeg');
  const picture=Buffer.concat([int(3),int(mime.length),mime,int(0),int(edge),int(edge),int(24),int(0),int(jpeg.length),jpeg]);
  const header=Buffer.alloc(4);header[0]=0x86;header.writeUIntBE(picture.length,1,3);
  const file=path.join(dir,'large.flac');
  await writeFile(file,Buffer.concat([Buffer.from('fLaC'),Buffer.from([0,0,0,34]),Buffer.alloc(34),header,picture]));
  const result=await readTags(file);
  const full=await sharp(Buffer.from(result.cover,'base64')).metadata();
  const small=await sharp(Buffer.from(result.thumb,'base64')).metadata();
  assert.deepEqual([full.width,full.height,small.width,small.height],[640,640,96,96]);
 }finally{await rm(dir,{recursive:true,force:true});}
});
