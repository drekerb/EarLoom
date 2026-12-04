import {Converter} from 'opencc-js';
const simplify=Converter({from:'t',to:'cn'});
import path from 'node:path';
import {existsSync,createWriteStream} from 'node:fs';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {Transform,Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
export function recognisedLrc(chunks){
 const stamp=s=>{const n=Math.max(0,Math.round(s*1000));return String(Math.floor(n/60000)).padStart(2,'0')+':'+String(Math.floor(n%60000/1000)).padStart(2,'0')+'.'+String(n%1000).padStart(3,'0');};
 const lines=[];let sentence='',start=0,lastEnd=0,previous='';const flush=()=>{const text=sentence.trim();if(text&&text!==previous){lines.push('['+stamp(start)+']'+text);previous=text;}sentence='';};
 for(const c of chunks||[]){const [s,e]=c.timestamp||[],text=String(c.text||'').replace(/[<>\[\]\r\n]/g,'').trim();if(!text||!Number.isFinite(s)||!Number.isFinite(e)||e<s||s<0)continue;if(sentence&&(s-lastEnd>1.2||sentence.length+text.length>24||s-start>7))flush();if(!sentence)start=s;sentence+=(sentence&&/^[a-z]/i.test(text)&&/[a-z]$/i.test(sentence)?' ':'')+text;lastEnd=e;if(/[。！？!?]$/.test(text))flush();}flush();return simplify(lines.join('\n')).slice(0,150000);
}
export class LyricRecognition{
 constructor({root,dataRoot,online,run,fetcher=fetch,onReady}){Object.assign(this,{root,dataRoot,online,run,fetcher,onReady});this.jobs=new Map();this.queue=[];this.closed=false;this.active=null;}
 key(uid,id){return uid+':'+id;}
 available(){return Boolean(this.run)&&existsSync(path.join(this.root,'models','whisper-small','MODEL.json'));}
 status(uid,id){const j=this.jobs.get(this.key(uid,id)),t=this.online.get(uid,id);return j?{state:j.state,phase:j.phase,progress:j.progress||0,error:j.error,source:t?.lyricSource==='recognition'?'本机识别文字，可能有误':''}:t?.lyricSource==='recognition'&&t.lyrics?{state:'ready',source:'本机识别文字，可能有误'}:{state:'idle'};}
 localSource(uid,id){return this.online.db.prepare('SELECT id FROM online_tracks WHERE user_id=? AND downloaded_id=?').get(uid,id)?.id;}
 localStatus(uid,id){const source=this.localSource(uid,id);return source?this.status(uid,source):{state:'idle'};}
 start(uid,track,force=false){const key=this.key(uid,track.id),old=this.jobs.get(key);if(this.closed)return {state:'cancelled'};if(old&&(!force||['queued','running'].includes(old.state)))return this.status(uid,track.id);if(!this.available()){this.jobs.set(key,{uid,track,state:'error',error:'本机文字识别组件未就绪',controller:new AbortController()});return this.status(uid,track.id);}
 const job={uid,track:{...track},state:'queued',progress:0,controller:new AbortController()};this.jobs.set(key,job);if(this.queue.length>=3){job.state='error';job.error='识别任务较多，请稍后点击重试';return this.status(uid,track.id);}this.queue.push(job);void this.drain();return this.status(uid,track.id);}
 async cancel(uid,id){const job=this.jobs.get(this.key(uid,id));if(!job)return;job.controller.abort();this.queue=this.queue.filter(j=>j!==job);job.state='cancelled';await job.task?.catch(()=>{});}
 async cancelLocal(uid,id){const source=this.localSource(uid,id);if(source)await this.cancel(uid,source);}
 async drain(){if(this.active||this.closed)return;const job=this.queue.shift();if(!job)return;this.active=job;job.state='running';job.task=this.process(job);try{await job.task?.catch(()=>{});}catch(error){job.state=job.controller.signal.aborted?'cancelled':'error';job.error=job.state==='error'?error.message:undefined;}finally{this.active=null;if(!this.closed)void this.drain();}}
 async process(job){let dir;const signal=job.controller.signal,timeout=setTimeout(()=>job.controller.abort(),30*60*1000);try{
 const local=this.online.db.prepare('SELECT t.local_path FROM tracks t JOIN online_tracks o ON o.downloaded_id=t.id AND o.user_id=t.user_id WHERE o.user_id=? AND o.id=?').get(job.uid,job.track.id);let file=local?.local_path;
 if(!file){job.phase='fetching';const details=await this.online.resolve(job.uid,job.track.id);if(details.isPreview)throw Error('当前只有试听且无现成歌词，暂不能识别完整文字');if(Number(job.track.catalogDuration)>3600)throw Error('超过一小时的内容暂不自动识别文字');if(signal.aborted)throw Error('识别已停止');const r=await this.fetcher(details.url,{headers:details.headers,signal});if(!r.ok||!r.body)throw Error('暂时无法读取此音频用于识别');const base=path.resolve(this.dataRoot,'lyric-recognition-temp');await mkdir(base,{recursive:true});dir=await mkdtemp(path.join(base,'job-'));file=path.join(dir,'audio.'+(/mp4|m4a|aac/.test(details.format)?'mp4':'mp3'));let size=0;await pipeline(Readable.fromWeb(r.body),new Transform({transform(chunk,enc,cb){size+=chunk.length;size>150*1024*1024?cb(Error('音频超过识别大小限制')):cb(null,chunk);}}),createWriteStream(file,{flags:'wx'}),{signal});}
 job.phase='recognition';const result=await this.run(file,event=>{job.phase=event.phase;job.progress=event.progress||0;},signal,{language:'chinese'});if(signal.aborted||this.closed)return;const lyrics=recognisedLrc(result.chunks);if(!lyrics)throw Error('本机暂未识别到清晰文字，可稍后重试');await this.onReady(job.uid,job.track,lyrics);job.state='ready';job.progress=1;
 }finally{clearTimeout(timeout);if(dir&&path.dirname(dir)===path.resolve(this.dataRoot,'lyric-recognition-temp')&&path.basename(dir).startsWith('job-'))await rm(dir,{recursive:true,force:true});}}
 close(){this.closed=true;this.queue=[];for(const j of this.jobs.values())j.controller.abort();}
}
