import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseLyrics} from './lyrics.mjs';
import {alignRecognisedLyrics} from './ai-alignment.mjs';
import {keepsTimedLines,lyricPrecision} from './local-lyrics.mjs';
export class TrackAnalysis {
 constructor({root,dataRoot,run,prepareLocal,matchCatalog}){Object.assign(this,{root,dataRoot,run,prepareLocal,matchCatalog});this.jobs=new Map();this.catalogAttempts=new Set();this.queue=[];this.busy=false;this.closed=false;this.enabled=false;this.active=null;}
 key(track,version='v2'){return createHash('sha256').update(track.user_id+':'+track.hash+':'+track.lyrics+':'+version).digest('hex');}
 file(track,version){return path.join(this.dataRoot,'analysis',this.key(track,version)+'.json');}
 setEnabled(value){this.enabled=Boolean(value);if(!this.enabled){for(const job of [...this.queue,this.active].filter(Boolean))if(!job.automatic)this.cancel(job.track);}}
 cancel(track){const key=this.key(track);this.queue=this.queue.filter(job=>this.key(job.track)!==key);this.jobs.delete(key);if(this.active&&this.key(this.active.track)===key)this.active.controller.abort();}
 cancelAll(){this.queue=[];this.jobs.clear();this.active?.controller.abort();}
 async result(track){
  try{const result=JSON.parse(await fs.readFile(this.file(track),'utf8'));if(result.alignedLines>0||!this.matchCatalog||result.catalogChecked)return result;}catch{}
  try{const legacy=JSON.parse(await fs.readFile(this.file(track,'v1'),'utf8'));return legacy.alignedLines>0?legacy:null;}catch{return null;}
 }
 async status(track,withResult=false){let ready=Boolean(this.matchCatalog);try{await fs.access(path.join(this.root,'models','whisper-small','MODEL.json'));ready=ready||Boolean(this.run);}catch{}const job=this.jobs.get(this.key(track));if(job)return {available:ready,enabled:this.enabled,status:job.status,phase:job.phase,progress:job.progress,error:job.error};const result=await this.result(track);if(result)return{status:lyricPrecision(result.lines,track)==='word'?'ready':'partial',available:ready,enabled:this.enabled,coverage:result.coverage,alignedLines:result.alignedLines,...(withResult?{result}:{})};return{available:ready,enabled:this.enabled,status:'idle',progress:0};}
 async automatic(track,{duration,base,needed}){
  if(this.closed||!this.run||!duration||duration>900||track.lyric_source==='manual'||!track.lyrics||lyricPrecision(base,track)==='word')return false;
  const key=this.key(track),active=this.jobs.get(key);
  if(active&&['queued','running'].includes(active.status))return true;
  const previous=await this.result(track);
  if(previous?.acousticChecked||this.closed||!needed())return false;
  if(!(await fs.stat(path.join(this.root,'models','whisper-small','MODEL.json')).catch(()=>null))||this.closed||!needed())return false;
  if(this.jobs.get(key)?.status==='error')return false;
  if(this.jobs.get(key)?.status==='queued'||this.jobs.get(key)?.status==='running')return true;
  for(const pending of this.queue.filter(job=>job.automatic))this.cancel(pending.track);
  if(this.active?.automatic&&this.key(this.active.track)!==key)this.cancel(this.active.track);
  const job={status:'queued',progress:0,track:{...track},duration,base,needed,automatic:true,controller:new AbortController()};
  this.jobs.set(key,job);this.queue.push(job);this.drain();return true;
 }
 async start(track,{duration,catalogOnly=false,base}={}){if(this.closed||!this.enabled)throw Object.assign(new Error('请在歌词舞台或专注聆听中运行本地歌词校准'),{status:409});const current=await this.status(track);
  if(track.lyric_source==='manual')return current;
  if(catalogOnly&&(!this.matchCatalog||!(duration>0)||this.catalogAttempts.has(this.key(track))))return current;
  if(this.closed||!this.enabled)throw new Error('本地识别已停止');if(!current.available)throw new Error('本地模型尚未就绪');if(['ready','queued','running'].includes(current.status))return current;if(this.active)this.cancelAll();const job={status:'queued',progress:0,track:{...track},duration,catalogOnly,base,controller:new AbortController()};for(const pending of this.queue)this.jobs.delete(this.key(pending.track));this.queue=[job];this.jobs.set(this.key(track),job);this.drain();return this.status(track);}
 async drain(){if(this.busy||this.closed)return;const job=this.queue.shift();if(!job)return;this.busy=true;this.active=job;job.status='running';try{const track=job.track,signal=job.controller.signal;
   if(job.needed&&!job.needed())job.controller.abort();
   signal.throwIfAborted();
   let result;
   if(!job.automatic&&this.matchCatalog&&job.duration>0){
    job.phase='catalog';
    result=await this.matchCatalog(track,job.duration,signal).catch(()=>null);
    if(result){
      const existing=job.base||(await this.result(track))?.lines||parseLyrics(track.lyrics||'');
      if(!keepsTimedLines(existing,result.lines))result=null;
    }
    signal.throwIfAborted();
   }
   if(job.catalogOnly){
    const key=this.key(track);
    this.catalogAttempts.add(key);
    if(this.catalogAttempts.size>80)this.catalogAttempts.delete(this.catalogAttempts.values().next().value);
    if(!result){this.jobs.delete(key);return;}
   }
   if(!result){
    if(!this.run)throw Error('没有匹配到逐字歌词，本地识别模型尚未就绪');
    const original=track.local_path||path.join(this.dataRoot,'music',track.hash+track.ext);
    const file=this.prepareLocal?await this.prepareLocal(track,original,signal):original;
    signal.throwIfAborted();
    const raw=await this.run(file,event=>{job.phase=event.phase;job.progress=event.progress;},signal,{language:'auto'});if(this.closed||signal.aborted)return;
    if(raw.audioSeconds&&job.duration>0&&Math.abs(raw.audioSeconds-job.duration)>.30)throw Error('后台音频时长与播放时钟不一致，保留现有歌词');
    const previous=await this.result(track);
    const base=job.base||previous?.lines||parseLyrics(track.lyrics||'');
    const aligned=alignRecognisedLyrics(base,raw.chunks,{strict:true,track,duration:raw.audioSeconds||job.duration});
    const baseline=previous&&keepsTimedLines(previous.lines,base)?previous.alignedLines||0:0;
    result={...aligned,alignedLines:aligned.alignedLines+baseline,addedAcousticLines:aligned.alignedLines,audioSeconds:raw.audioSeconds,acousticChecked:true,motion:raw.motion,model:aligned.alignedLines?raw.model:previous?.model};
   }
   result.created=Date.now();result.catalogChecked=Boolean(this.matchCatalog&&job.duration>0);await fs.mkdir(path.dirname(this.file(track)),{recursive:true});if(job.controller.signal.aborted)return;await fs.writeFile(this.file(track)+'.part',JSON.stringify(result));if(job.controller.signal.aborted){await fs.rm(this.file(track)+'.part',{force:true});return;}await fs.rename(this.file(track)+'.part',this.file(track));this.jobs.delete(this.key(track));}catch(error){if(job.controller.signal.aborted){if(this.jobs.get(this.key(job.track))===job)this.jobs.delete(this.key(job.track));}else{job.status='error';job.error=error.message;}}finally{this.busy=false;this.active=null;if(!this.closed)setTimeout(()=>this.drain(),0);}}
 close(){this.closed=true;this.cancelAll();}
}
