import path from 'node:path';import {mkdir,writeFile,readFile,unlink} from 'node:fs/promises';import {createHash,randomUUID} from 'node:crypto';
const fail=(status,message)=>Object.assign(new Error(message),{status});
export class FocusImages{
 constructor(db,dataRoot){this.db=db;this.directory=path.join(dataRoot,'focus-assets');db.exec('CREATE TABLE IF NOT EXISTS focus_images(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,hash TEXT NOT NULL,created INTEGER NOT NULL)');}
 view(row){return row?{id:row.id,name:row.name,url:'/api/focus/assets/'+row.id}:null;}
 list(uid){return this.db.prepare('SELECT * FROM focus_images WHERE user_id=? ORDER BY created DESC').all(uid).map(row=>this.view(row));}
 async add(uid,bytes,name){
  if(bytes.length>12*1024*1024)throw fail(413,'图片请小于 12 MB');
  if(this.db.prepare('SELECT count(*) n FROM focus_images WHERE user_id=?').get(uid).n>=64)throw fail(400,'最多保存 64 张专注图片，请先移除不用的图片');
  const {default:sharp}=await import('sharp');let image;
  try{image=await sharp(bytes,{limitInputPixels:16_000_000,animated:false}).rotate().resize(1280,1280,{fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();}catch{throw fail(400,'无法读取这张图片，请选择 PNG、JPEG 或 WebP 图片');}
  const row={id:randomUUID(),user_id:uid,name:String(name||'自定义图片').replace(/[\x00-\x1f]/g,'').slice(0,100),hash:createHash('sha256').update(image).digest('hex'),created:Date.now()};
  await mkdir(this.directory,{recursive:true});await writeFile(path.join(this.directory,row.hash+'.webp'),image);await writeFile(path.join(this.directory,row.hash+'-small.webp'),await sharp(image).resize(128,128,{fit:'inside',withoutEnlargement:true}).webp({quality:75}).toBuffer());
  this.db.prepare('INSERT INTO focus_images VALUES(?,?,?,?,?)').run(row.id,row.user_id,row.name,row.hash,row.created);return this.view(row);
 }
 async bytes(uid,id,small=false){const row=this.db.prepare('SELECT hash FROM focus_images WHERE user_id=? AND id=?').get(uid,id);if(!row)throw fail(404,'找不到这张专注图片');const original=path.join(this.directory,row.hash+'.webp');if(!small)return readFile(original);const thumbnail=path.join(this.directory,row.hash+'-small.webp');try{return await readFile(thumbnail);}catch(e){if(e.code!=='ENOENT')throw e;const {default:sharp}=await import('sharp');const image=await sharp(await readFile(original)).resize(128,128,{fit:'inside',withoutEnlargement:true}).webp({quality:75}).toBuffer();await writeFile(thumbnail,image);return image;}}
 async remove(uid,id){const row=this.db.prepare('SELECT hash FROM focus_images WHERE user_id=? AND id=?').get(uid,id);if(!row)throw fail(404,'找不到这张专注图片');this.db.prepare('DELETE FROM focus_images WHERE user_id=? AND id=?').run(uid,id);if(!this.db.prepare('SELECT 1 FROM focus_images WHERE hash=?').get(row.hash))for(const suffix of ['.webp','-small.webp'])await unlink(path.join(this.directory,row.hash+suffix)).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
