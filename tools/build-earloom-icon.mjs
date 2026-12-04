import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const root=fileURLToPath(new URL('..',import.meta.url));
const symbol=await readFile(path.join(root,'public','icon.svg'));
const sizes=[16,24,32,48,64,128,256];
const bitmaps=await Promise.all(sizes.map(size=>sharp(symbol).resize(size,size).png().toBuffer()));
const directory=Buffer.alloc(6+16*sizes.length);
directory.writeUInt16LE(1,2);
directory.writeUInt16LE(sizes.length,4);
let offset=directory.length;
sizes.forEach((size,index)=>{
 const field=6+index*16,bitmap=bitmaps[index];
 directory[field]=directory[field+1]=size===256?0:size;
 directory.writeUInt16LE(1,field+4);
 directory.writeUInt16LE(32,field+6);
 directory.writeUInt32LE(bitmap.length,field+8);
 directory.writeUInt32LE(offset,field+12);
 offset+=bitmap.length;
});
const ico=Buffer.concat([directory,...bitmaps]);
for(const name of ['Earloom.ico','MineLink.ico'])await writeFile(path.join(root,name),ico);
