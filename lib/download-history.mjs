import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,unlink,rm} from 'node:fs/promises';
const key=file=>path.resolve(file).toLowerCase();
export async function fileDigest(file){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');}
const fields=['id','uid','title','artist','source','trackId','onlineId','state','bytes','total','level','format','engine','engineName','provider','phase','actualFormat','audioDuration','audioCodec','reused','files','ownedFiles','localIds','tempFiles','warnings','error','path','created','finished','completed','imported','importJobId','failed'];
export class DownloadHistory{
 constructor({db,online,dataRoot,importExisting=false}){Object.assign(this,{db,online,dataRoot});this.deleting=new Set();this.deleteConfirmations=new Map();db.exec('CREATE TABLE IF NOT EXISTS download_history(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,payload TEXT NOT NULL);CREATE TABLE IF NOT EXISTS download_history_hidden(user_id TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,PRIMARY KEY(user_id,kind,id))');online.history=this;
  for(const row of db.prepare('SELECT payload FROM download_history').all()){try{const job=JSON.parse(row.payload);if(job.state==='running'){job.state='error';job.error='上次退出时下载未完成，可删除记录清理残留文件后重试';job.finished=Date.now();}online.jobs.set(job.id,job);this.save(job);}catch{}}
  if(importExisting)this.adoptExisting();
 }
 close(){for(const job of this.online.jobs.values())this.save(job);this.closed=true;}
 save(job){if(this.closed)return;if(this.isHidden(job.uid,'job',job.id)){for(const id of [...(job.localIds||[]),job.trackId].filter(Boolean))if(this.db.prepare('SELECT id FROM tracks WHERE user_id=? AND id=?').get(job.uid,id))this.hide(job.uid,'track',id);return;}const value=Object.fromEntries(fields.filter(f=>job[f]!==undefined).map(f=>[f,job[f]]));this.db.prepare('INSERT INTO download_history VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(job.id,job.uid,JSON.stringify(value));}
 adoptExisting(){const known=new Set([...this.online.jobs.values()].flatMap(j=>j.localIds||[]));for(const t of this.db.prepare('SELECT DISTINCT t.* FROM tracks t JOIN online_tracks o ON o.downloaded_id=t.id AND o.user_id=t.user_id WHERE t.local_path IS NOT NULL').all()){if(known.has(t.id)||this.isHidden(t.user_id,'track',t.id))continue;const sidecars=this.db.prepare('SELECT path,hash FROM download_sidecars WHERE user_id=? AND track_id=?').all(t.user_id,t.id);const job={id:randomUUID(),uid:t.user_id,title:t.title,artist:t.artist,state:'done',engine:'historical',created:t.created,finished:t.created,trackId:t.id,localIds:[t.id],path:t.local_path,bytes:t.bytes,files:[t.local_path,...sidecars.map(s=>s.path)],ownedFiles:[{path:t.local_path,...(/^[a-f0-9]{64}$/.test(t.hash)?{hash:t.hash}:{})},...sidecars]};this.online.jobs.set(job.id,job);this.save(job);}}
 list(uid){
  for(const [id,job] of this.online.jobs)if(job.uid===uid&&job.state!=='running'&&this.isHidden(uid,'job',id))this.online.jobs.delete(id);
  const local=this.db.prepare('SELECT id,album FROM tracks WHERE user_id=? AND id=?');
  const online=this.db.prepare('SELECT payload FROM online_tracks WHERE user_id=? AND (id=? OR downloaded_id=?) LIMIT 1');
  return [...this.online.jobs.values()].filter(j=>j.uid===uid&&!this.isHidden(uid,'job',j.id)).sort((a,b)=>(b.created||0)-(a.created||0)).map(j=>{
   const {uid,ownedFiles,localIds,tempFiles,...value}=Object.fromEntries(fields.filter(f=>j[f]!==undefined).map(f=>[f,j[f]]));
   if(j.state!=='done')return value;
   const track=[j.trackId,...(j.localIds||[])].filter(Boolean).map(id=>local.get(uid,id)).find(Boolean);
   let metadata;
   if(!track?.album||!value.audioDuration){try{metadata=JSON.parse(online.get(uid,j.onlineId||'',track?.id||'')?.payload||'null');}catch{}}
   return {...value,localTrackId:track?.id,ownsSingleTrack:Boolean(track&&j.localIds?.length===1&&j.localIds[0]===track.id),album:track?.album||metadata?.album,audioDuration:value.audioDuration||metadata?.catalogDuration||metadata?.duration};
  });
 }
 forgetRemovedFile(uid,track,files){
  if(!files.length)return;
  const removed=new Set(files.map(key));
  const jobs=[...this.online.jobs.values()].filter(job=>job.uid===uid&&job.state==='done'&&job.path&&removed.has(key(job.path))&&(job.trackId===track||job.localIds?.includes(track)));
  for(const job of jobs){this.db.prepare('DELETE FROM download_history WHERE id=? AND user_id=?').run(job.id,uid);this.online.jobs.delete(job.id);}
 }
 isHidden(uid,kind,id){return Boolean(this.db.prepare('SELECT 1 FROM download_history_hidden WHERE user_id=? AND kind=? AND id=?').get(uid,kind,id));}
 hide(uid,kind,id){this.db.prepare('INSERT OR IGNORE INTO download_history_hidden VALUES(?,?,?)').run(uid,kind,id);}
 async clear(uid,scope='all'){
  const jobs=[...this.online.jobs.values()].filter(j=>j.uid===uid&&!this.isHidden(uid,'job',j.id)&&(scope==='all'||(j.state!=='running'&&j.state!=='done')));
  this.db.exec('BEGIN');try{
   const removeRecord=this.db.prepare('DELETE FROM download_history WHERE user_id=? AND id=?');
   for(const job of jobs){removeRecord.run(uid,job.id);this.hide(uid,'job',job.id);for(const id of [...(job.localIds||[]),job.trackId].filter(Boolean))if(this.db.prepare('SELECT id FROM tracks WHERE user_id=? AND id=?').get(uid,id))this.hide(uid,'track',id);}
   this.db.exec('COMMIT');
  }catch(e){this.db.exec('ROLLBACK');throw e;}
  // Completed records are no longer addressable after a record-only clear; keeping
  // their job objects in memory would retain paths and file metadata forever.
  for(const job of jobs)if(job.state!=='running'&&this.online.jobs.get(job.id)===job)this.online.jobs.delete(job.id);
  return{ok:true,removed:jobs.length,remaining:this.list(uid).length,deletedFiles:0,deletedTrackIds:[]};
 }
 previewDelete(uid,ids){
  if(!Array.isArray(ids)||!ids.length||ids.length>500||ids.some(id=>typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id)))throw Error('请选择1至500条要彻底删除的下载记录');
  const selected=[...new Set(ids)],jobs=selected.map(id=>{const j=this.online.jobs.get(id);if(!j||j.uid!==uid||this.isHidden(uid,'job',id))throw Error('所选记录已变化，请刷新后重新选择');return j;});
  for(const [key,value]of this.deleteConfirmations)if(value.expires<Date.now())this.deleteConfirmations.delete(key);
  if(this.deleteConfirmations.size>=100)throw Error('待确认操作较多，请稍后重试');
  const token=randomUUID(),expires=Date.now()+3*60000;this.deleteConfirmations.set(token,{uid,ids:selected,expires});
  const files=[...new Set(jobs.flatMap(j=>[...(j.ownedFiles||[]).map(f=>f.path),...(j.tempFiles||[])]))];
  return{token,expires,count:jobs.length,fileCount:files.length,running:jobs.filter(j=>j.state==='running').length,items:jobs.map(j=>({id:j.id,title:j.title||'下载任务',artist:j.artist||'',state:j.state,files:[...(j.ownedFiles||[]).map(f=>path.basename(f.path)),...(j.tempFiles||[]).map(f=>path.basename(f))]}))};
 }
 async deleteSelected(uid,{token,confirmPermanent},options={}){
  const choice=this.deleteConfirmations.get(token);if(confirmPermanent!==true||!choice||choice.uid!==uid)throw Error('请先选择记录并再次确认永久删除');if(choice.expires<Date.now()){this.deleteConfirmations.delete(token);throw Error('确认已过期，请重新检查列表');}this.deleteConfirmations.delete(token);
  const deletedTrackIds=[],failed=[];let removed=0,deletedFiles=0;
  for(const id of choice.ids){if(!this.online.jobs.has(id)){failed.push({id,error:'此记录已被清除，请返回列表重新选择；文件未删除'});continue;}if(this.isHidden(uid,'job',id)){failed.push({id,title:this.online.jobs.get(id)?.title||'下载任务',error:'此记录已被清除，请返回列表重新选择；文件未删除'});continue;}try{const r=await this.remove(uid,id,options);removed++;deletedFiles+=r.deletedFiles;deletedTrackIds.push(...r.deletedTrackIds);}catch(e){failed.push({id,error:e.message,title:this.online.jobs.get(id)?.title||'下载任务'});}}
  return{ok:failed.length===0,removed,deletedFiles,deletedTrackIds:[...new Set(deletedTrackIds)],remaining:failed.length,totalRemaining:this.list(uid).length,failed};
 }
 async remove(uid,id,{cancelApple,stopTrack,beforeDelete}={}){
  const job=this.online.jobs.get(id);if(!job||job.uid!==uid||this.isHidden(uid,'job',id))throw Error('找不到下载记录');if(this.deleting.has(id))throw Error('正在删除，请稍候');this.deleting.add(id);
  try{
   if(job.state==='running'){if(job.provider==='apple')cancelApple?.(uid,id);else this.online.jobControllers.get(id)?.abort();}
   await this.online.executions.get(id);await beforeDelete?.(job);
   const ids=job.localIds||[],all=this.db.prepare('SELECT id,user_id,local_path FROM tracks WHERE local_path IS NOT NULL').all();
   // Only files this task created are eligible, never a directory or an inferred filename.
   const files=[];for(const owned of job.ownedFiles||[]){const file=path.resolve(owned.path);let info;try{info=await lstat(file);}catch(error){if(error.code==='ENOENT')continue;throw error;}if(!info.isFile()||info.isSymbolicLink())throw Error('文件位置已改变，未删除；请检查下载目录');
    if(all.some(t=>key(t.local_path)===key(file)&&!(t.user_id===uid&&ids.includes(t.id))))throw Error('文件被其他音乐库或歌曲共用，未删除；请先解除共用');
    if(this.db.prepare('SELECT user_id,track_id,path FROM download_sidecars').all().some(s=>key(s.path)===key(file)&&!(s.user_id===uid&&(ids.includes(s.track_id)||job.trackId===s.track_id))))throw Error('配套文件被其他歌曲共用，未删除');
    if(owned.hash&&await fileDigest(file)!==owned.hash)throw Error('文件内容已被修改，未删除；请先检查本地文件');files.push(file);
   }
   for(const trackId of ids)await stopTrack?.(uid,trackId);
   for(const file of files)try{await unlink(file);}catch(error){if(error.code!=='ENOENT')throw Error('本地文件无法删除，记录已保留，请关闭占用文件的程序后重试');}
   for(const file of job.tempFiles||[]){const row=this.db.prepare('SELECT user_id FROM download_temps WHERE path=?').get(file);if(row?.user_id!==uid||!/^[a-f0-9-]{36}\.part$/i.test(path.basename(file)))continue;await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e;});this.db.prepare('DELETE FROM download_temps WHERE path=?').run(file);}
   if(job.provider==='apple'){const base=path.resolve(this.dataRoot,'apple-music','jobs'),dir=path.resolve(base,id);if(path.dirname(dir)!==base||!/^[a-f0-9-]{36}$/i.test(id))throw Error('任务目录无效');await rm(dir,{recursive:true,force:true});}
   this.db.exec('BEGIN');try{for(const trackId of ids){this.db.prepare('DELETE FROM playlist_tracks WHERE track_id=?').run(trackId);this.db.prepare('DELETE FROM download_sidecars WHERE user_id=? AND track_id=?').run(uid,trackId);this.db.prepare('UPDATE online_tracks SET downloaded_id=NULL WHERE user_id=? AND downloaded_id=?').run(uid,trackId);this.db.prepare('DELETE FROM tracks WHERE user_id=? AND id=?').run(uid,trackId);}for(const file of job.ownedFiles||[])this.db.prepare('DELETE FROM download_sidecars WHERE user_id=? AND path=?').run(uid,file.path);this.db.prepare('DELETE FROM download_history WHERE id=? AND user_id=?').run(id,uid);this.db.exec('COMMIT');}catch(error){this.db.exec('ROLLBACK');throw error;}
   this.online.jobs.delete(id);return {ok:true,deletedFiles:files.length,deletedTrackIds:ids};
  }finally{this.deleting.delete(id);}
 }
}
