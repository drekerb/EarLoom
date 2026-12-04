import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,rename,stat,unlink} from 'node:fs/promises';
import path from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {promisify} from 'node:util';

const execute=promisify(execFile);
const fail=(status,message)=>Object.assign(new Error(message),{status});
const mime={png:'image/png',jpeg:'image/jpeg',avif:'image/avif',webp:'image/webp',mp4:'video/mp4',webm:'video/webm'};

export class ThemeBackground {
 constructor(db,root,dataRoot){
  this.db=db;
  this.directory=path.join(dataRoot,'theme-backgrounds');
  this.probe=path.join(root,'vendor','applemusic-upstream','bin','ffprobe.exe');
  db.exec('CREATE TABLE IF NOT EXISTS theme_backgrounds(user_id TEXT PRIMARY KEY,id TEXT NOT NULL,name TEXT NOT NULL,format TEXT NOT NULL)');
 }
 selected(uid){return this.db.prepare('SELECT id,name,format FROM theme_backgrounds WHERE user_id=?').get(uid);}
 file(row){return path.join(this.directory,row.id+'.'+row.format);}
 view(row){return row?{id:row.id,name:row.name,kind:mime[row.format].startsWith('image/')?'image':'video',url:'/api/theme-background/'+row.id}:null;}
 async removeFile(row){if(row)await unlink(this.file(row)).catch(()=>{});}
 async remove(uid){
  const row=this.selected(uid);
  this.db.prepare('DELETE FROM theme_backgrounds WHERE user_id=?').run(uid);
  await this.removeFile(row);
 }
 async save(uid,req,name){
  const extension=path.extname(name).toLowerCase();
  const video=['.mp4','.webm'].includes(extension),max=(video?256:16)*1024*1024;
  if(!video&&!['.png','.jpg','.jpeg','.webp','.avif'].includes(extension))throw fail(400,'请选择图片、MP4 或 WebM 视频');
  if(Number(req.headers['content-length'])>max)throw fail(413,video?'视频请小于 256 MB':'图片请小于 16 MB');
  const row={id:randomUUID(),name:path.win32.basename(name).slice(0,120),format:extension==='.jpg'?'jpeg':extension.slice(1)};
  await mkdir(this.directory,{recursive:true});
  const temporary=path.join(this.directory,row.id+'.part'),target=this.file(row);
  let size=0,committed=false;
  try{
   const limit=new Transform({transform(chunk,encoding,done){size+=chunk.length;done(size>max?fail(413,'背景文件超过大小限制'):null,chunk);}});
   await pipeline(req,limit,createWriteStream(temporary,{flags:'wx'}));
   if(video){
    let info;
    try{
     const {stdout}=await execute(this.probe,['-v','error','-show_entries','stream=codec_name,codec_type:format=format_name','-of','json',temporary],{windowsHide:true,timeout:5000,maxBuffer:65536});
     info=JSON.parse(stdout);
    }catch{throw fail(400,'无法读取视频，请选择 H.264 MP4 或 VP8／VP9 WebM');}
    const codec=info.streams?.find(item=>item.codec_type==='video')?.codec_name;
    const valid=row.format==='mp4'?info.format?.format_name?.split(',').includes('mp4')&&codec==='h264':
     info.format?.format_name?.split(',').includes('webm')&&['vp8','vp9','av1'].includes(codec);
    if(!valid)throw fail(400,'背景视频支持 H.264 MP4 或 VP8／VP9／AV1 WebM');

   }else{
    const {default:sharp}=await import('sharp');
    try{const metadata=await sharp(temporary,{limitInputPixels:64_000_000}).metadata();const format=metadata.format==='heif'&&metadata.compression==='av1'?'avif':metadata.format;if(format!==row.format)throw Error('File type mismatch');}
    catch{throw fail(400,'无法读取图片，或图片尺寸超出限制');}
   }
   await rename(temporary,target);
   const old=this.selected(uid);
   this.db.prepare('INSERT INTO theme_backgrounds VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET id=excluded.id,name=excluded.name,format=excluded.format').run(uid,row.id,row.name,row.format);
   committed=true;
   await this.removeFile(old);
   return this.view(row);
  }finally{
   await unlink(temporary).catch(()=>{});
   if(!committed)await this.removeFile(row);
  }
 }
 async send(uid,id,req,res){
  const row=this.selected(uid);
  if(!row||row.id!==id)throw fail(404,'背景已更换或移除');
  const file=this.file(row),{size}=await stat(file).catch(()=>{throw fail(404,'背景文件找不到了，请重新选择');});
  let start=0,end=size-1,status=200;
  const range=req.headers.range;
  if(range){
   const match=/^bytes=(\d*)-(\d*)$/.exec(range);
   if(match&&(match[1]||match[2])){
    if(match[1]){start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}
    else start=Math.max(0,size-Number(match[2]));
   }else start=size;
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start){
    res.writeHead(416,{'Content-Range':`bytes */${size}`});return res.end();
   }
   status=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
  }
  res.writeHead(status,{'Content-Type':mime[row.format],'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'private,no-store'});
  if(req.method==='HEAD')return res.end();
  const stream=createReadStream(file,{start,end});
  res.once('close',()=>stream.destroy());
  stream.once('error',()=>res.destroy());
  stream.pipe(res);
 }
}
