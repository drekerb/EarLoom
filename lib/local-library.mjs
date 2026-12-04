import {readdir,stat,readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {readTags} from './tags.mjs';
import {parseCue} from './cue.mjs';
import {decodeLyrics} from '../public/companions.mjs';
import {audioTypes} from './local-audio.mjs';
export async function scanLocalFolder(folder){
  if(!path.isAbsolute(folder)||!(await stat(folder)).isDirectory())throw new Error('请选择有效的本地文件夹');
  const files=[],cues=[];let count=0;
  async function walk(dir){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      if(++count>100000)throw new Error('文件夹项目过多，请选择较小的子文件夹');
      const file=path.join(dir,entry.name);
      if(entry.isDirectory())await walk(file);
      else if(entry.isFile()&&/\.cue$/i.test(entry.name))cues.push(file);
      else if(entry.isFile()&&Object.hasOwn(audioTypes,path.extname(file).toLowerCase())){const info=await stat(file);files.push({file,bytes:info.size});}
    }
  }
  await walk(path.resolve(folder));
  const warnings=[],segments=[],covered=new Set();
  const key=p=>path.resolve(p).toLowerCase();
  const byPath=new Map(files.map(f=>[key(f.file),f]));
  for(const cue of cues){
    try{
      if((await stat(cue)).size>1024*1024)throw Error('CUE 文件超过 1 MB');
      const parsed=parseCue(decodeLyrics(await readFile(cue)));
      const group=parsed.map(t=>{
        const source=byPath.get(key(path.resolve(path.dirname(cue),t.file)));
        if(!source)throw Error('找不到 CUE 引用的音频：'+t.file);
        return {...source,cue,segment:t};
      });
      if(group.some(t=>covered.has(key(t.file))))throw Error('同一音频被多份 CUE 引用，请保留需要的一份');
      segments.push(...group);for(const t of group)covered.add(key(t.file));
    }catch(error){warnings.push(path.basename(cue)+'：'+error.message);}
  }
  const result=[...files.filter(f=>!covered.has(key(f.file))),...segments];
  result.warnings=warnings;return result;
}
export function localLibrary({db,artistKey,saveLyrics,probe,resolveArtwork}){
  const jobs=new Map();let running=false,stopped=false;const queue=[];
  async function drain(){
    if(running)return;running=true;
    try{while(queue.length&&!stopped){
      const {job,id,file,segment}=queue.shift();
      try{
        const row=db.prepare('SELECT * FROM tracks WHERE id=?').get(id);if(!row)continue;
        const detected=await probe(file);
        const metadata={...detected,...await readTags(file).catch(()=>({}))};
        if(stopped)break;
        const artist=segment?.artist||metadata.artist||row.artist;
        db.prepare('UPDATE tracks SET title=?,artist=?,artist_key=?,album=? WHERE id=?').run(segment?.title||metadata.title||row.title,artist,artistKey(artist),segment?.album||metadata.album||row.album,id);
        if(resolveArtwork)await resolveArtwork(db.prepare('SELECT * FROM tracks WHERE id=?').get(id),{metadata});
        if(!segment)await saveLyrics(id,metadata.lyrics||'',file);
      }catch{job.failed++;}finally{job.completed++;}
    }}finally{running=false;}
  }
  return {
    stop(){stopped=true;queue.length=0;},
    status(uid,id){const job=jobs.get(id);return job?.uid===uid?{...job,uid:undefined}:null;},
    async import(uid,folder){
      const files=await scanLocalFolder(folder);const job={id:randomUUID(),uid,added:0,duplicate:0,total:0,completed:0,failed:0,warnings:files.warnings||[]};
      const pending=[];
      db.exec('BEGIN');
      try{for(const {file,bytes,cue,segment} of files){
        const hash='local:'+createHash('sha256').update((process.platform==='win32'?file.toLowerCase():file)+(segment?'|cue:'+segment.number+':'+segment.start+':'+segment.end:'')).digest('hex');
        if(db.prepare('SELECT id FROM tracks WHERE user_id=? AND hash=?').get(uid,hash)){job.duplicate++;continue;}
        const ext=path.extname(file).toLowerCase(),original=path.basename(file),stem=original.slice(0,-ext.length),parts=stem.split(' - '),artist=parts.length>1?parts[0]:'';
        const id=randomUUID();
        db.prepare('INSERT INTO tracks(id,user_id,hash,ext,title,artist,album,original,bytes,created,local_path,artist_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id,uid,hash,ext,parts.length>1?parts.slice(1).join(' - '):stem,artist,'',original,bytes,Date.now(),file,artistKey(artist));
        if(segment)db.prepare('UPDATE tracks SET title=?,artist=?,artist_key=?,album=?,cue_start=?,cue_end=?,cue_path=? WHERE id=?').run(segment.title,segment.artist,artistKey(segment.artist),segment.album,segment.start,segment.end,cue,id);
        pending.push({job,id,file,segment});job.added++;
      }db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      job.total=pending.length;
      if(jobs.size>100)for(const [id,j] of jobs)if(j.completed===j.total)jobs.delete(id);
      jobs.set(job.id,job);queue.push(...pending);setImmediate(drain);
      return {...job,uid:undefined};
    }
  };
}
