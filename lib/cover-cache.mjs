import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,rename,stat,unlink,writeFile} from 'node:fs/promises';
import sharp from 'sharp';

const digest=data=>createHash('sha256').update(data).digest('hex');
async function replace(file,data){
 const temp=file+'.'+randomUUID()+'.tmp';
 try{await writeFile(temp,data,{flag:'wx'});await rename(temp,file);}
 finally{await unlink(temp).catch(()=>{});}
}

export function coverCache(folder){
 const results=new Map();
 async function checked(hash,small){
  if(!/^[a-f\d]{64}$/.test(hash||''))return null;
  const file=path.join(folder,hash+(small?'-small.jpg':'.jpg'));
  const info=await stat(file).catch(()=>null);
  if(!info?.isFile()||info.size===0||info.size>32*1024*1024)return null;
  const revision=digest(`${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`).slice(0,12);
  const cached=results.get(file);
  if(cached?.revision===revision)return cached.result;
  const result=await readFile(file).then(async bytes=>{
   if(small){
    await sharp(bytes,{limitInputPixels:80_000_000,failOn:'warning'}).resize(1,1).toBuffer();
   }else if(digest(bytes)!==hash)return null;
   const format=(await sharp(bytes).metadata()).format;
   const type={jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif'}[format];
   return type?{file,revision,type}:null;
  }).catch(()=>null);
  results.set(file,{revision,result});
  if(results.size>2048)results.delete(results.keys().next().value);
  return result;
 }
 async function find(hash,{small=false}={}){
  return await checked(hash,small)||await checked(hash,!small);
 }
 async function save(base64,thumb){
  const data=Buffer.from(base64,'base64'),hash=digest(data);
  const file=path.join(folder,hash+'.jpg');
  if(!await checked(hash,false))await replace(file,data);
  if(!await checked(hash,true))await replace(path.join(folder,hash+'-small.jpg'),Buffer.from(thumb||base64,'base64'));
  return hash;
 }
 async function repairThumbnail(hash){
  const full=await checked(hash,false);
  if(full&&!await checked(hash,true)){
   const thumb=await sharp(full.file,{limitInputPixels:80_000_000}).resize(96,96,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:80}).toBuffer();
   await replace(path.join(folder,hash+'-small.jpg'),thumb);
  }
  return Boolean(full);
 }
 return {find,save,repairThumbnail,clear(){results.clear();}};
}
