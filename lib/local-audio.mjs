import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,stat,readdir,unlink,rename} from 'node:fs/promises';

export const audioTypes={'.mp3':'audio/mpeg','.flac':'audio/flac','.m4a':'audio/mp4','.mp4':'audio/mp4','.aac':'audio/aac','.ogg':'audio/ogg','.oga':'audio/ogg','.opus':'audio/ogg','.wav':'audio/wav','.wave':'audio/wav','.ape':'audio/x-ape','.wma':'audio/x-ms-wma','.aif':'audio/aiff','.aiff':'audio/aiff','.aifc':'audio/aiff','.wv':'audio/wavpack','.mka':'audio/x-matroska','.webm':'audio/webm','.tta':'audio/x-tta','.dsf':'audio/x-dsf','.dff':'audio/x-dff','.mpc':'audio/x-musepack','.ac3':'audio/ac3','.eac3':'audio/eac3','.caf':'audio/x-caf','.amr':'audio/amr','.au':'audio/basic'};
export const needsLocalDecode=t=>!t.online&&(!['.mp3','.flac','.wav','.m4a','.mp4','.ogg','.oga','.opus','.webm'].includes(t.ext?.toLowerCase())||t.cue_start!=null);
const aborted=()=>Object.assign(Error('音频准备已取消'),{name:'AbortError'});
const failure=(message,status=415,code)=>Object.assign(Error(message),{status,code});
const inputs=['-protocol_whitelist','file,pipe','-format_whitelist','mp3,flac,wav,w64,aac,loas,mov,mp4,m4a,3gp,3g2,mj2,ogg,ape,asf,aiff,wv,matroska,webm,tta,dsf,iff,mpc,mpc8,ac3,eac3,caf,amr,au'];
const normalize=file=>path.resolve(file).replaceAll('\\','/');
function nativeType(format,codec,ext){
 const names=format.split(',');
 if(names.includes('mp3')&&codec==='mp3'&&ext==='.mp3')return 'audio/mpeg';
 if(names.includes('flac')&&codec==='flac'&&ext==='.flac')return 'audio/flac';
 if(names.includes('wav')&&/^pcm_s(16|24|32)le$/.test(codec)&&ext==='.wav')return 'audio/wav';
 if(names.includes('mov')&&codec==='aac'&&['.m4a','.mp4'].includes(ext))return 'audio/mp4';
 if(names.includes('ogg')&&['vorbis','opus'].includes(codec)&&['.ogg','.oga','.opus'].includes(ext))return 'audio/ogg';
 if(names.includes('webm')&&['vorbis','opus'].includes(codec)&&ext==='.webm')return 'audio/webm';
 return '';
}
async function fileInfo(file){
 try{const info=await stat(file);if(info.isFile()&&info.size>0)return info;}
 catch(err){
  if(err.code==='ENOENT'||err.code==='ENOTDIR')throw failure('原音乐文件已移动或丢失：'+file,404,'AUDIO_MISSING');
  if(err.code==='EACCES'||err.code==='EPERM')throw failure('没有权限读取音频文件：'+file,403,'AUDIO_ACCESS');
  throw err;
 }
 throw failure('音频文件为空或不是普通文件',415,'AUDIO_EMPTY');
}
export class LocalAudio {
 constructor({root,dataRoot,maxBytes=512*1024*1024,downloadFolder}){
  this.bin=path.join(root,'vendor','applemusic-upstream','bin','ffmpeg.exe');
  this.probeBin=path.join(root,'vendor','applemusic-upstream','bin','ffprobe.exe');
  this.dataRoot=dataRoot;this.downloadFolder=downloadFolder;
  this.dir=path.join(dataRoot,'temp','local-audio-v2');this.maxBytes=maxBytes;
  this.tail=Promise.resolve();this.closed=false;this.children=new Set();this.probes=new Map();
 }
 original(track){return track.local_path||path.join(this.dataRoot,'music',track.hash+track.ext);}
 async source(track,original=this.original(track)){
  try{return {file:original,info:await fileInfo(original)};}catch(error){
   if(error.code!=='AUDIO_MISSING'||!/^[a-f0-9]{64}$/.test(track.hash||''))throw error;
   const folder=this.downloadFolder?.(track.user_id),name=path.basename(track.original||'');
   const candidates=new Set([path.join(this.dataRoot,'music',track.hash+track.ext),track.import_path,folder&&name&&path.join(folder,name)]);
   for(const file of candidates){
    if(!file||file===original)continue;
    try{
     const info=await fileInfo(file);
     if(info.size!==track.bytes)continue;
     const hash=createHash('sha256');
     for await(const bytes of createReadStream(file))hash.update(bytes);
     if(hash.digest('hex')===track.hash)return {file,info};
    }catch{}
   }
   throw error;
  }
 }
 command(bin,args,{signal,timeout=30000}={}){
  if(this.closed||signal?.aborted)return Promise.reject(aborted());
  return new Promise((resolve,reject)=>{
   const child=spawn(bin,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});
   this.children.add(child);
   let stdout='',stderr='',problem;
   const cancel=()=>child.kill();
   const timer=setTimeout(()=>{problem=failure('音频探测或解码超时',422,'AUDIO_TIMEOUT');cancel();},timeout);
   timer.unref();
   signal?.addEventListener('abort',cancel,{once:true});
   child.stdout.on('data',bytes=>{
    stdout+=bytes;
    if(stdout.length>1024*1024){problem=failure('音频标签数据过大');cancel();}
   });
   child.stderr.on('data',bytes=>{stderr=(stderr+bytes).slice(-2000);});
   child.on('error',err=>{problem=failure('无法启动本机音频解码组件：'+err.message,503,'AUDIO_TOOL');});
   child.once('close',code=>{
    clearTimeout(timer);signal?.removeEventListener('abort',cancel);this.children.delete(child);
    if(signal?.aborted||this.closed)return reject(aborted());
    if(problem)return reject(problem);
    if(code!==0)return reject(failure('读取音频失败：'+(stderr.trim()||'容器或编码无法解析'),415,'AUDIO_DECODE'));
    resolve(stdout);
   });
   if(signal?.aborted)cancel();
  });
 }
 async probe(file,{signal,info}={}){
  if(signal?.aborted)throw aborted();
  info??=await fileInfo(file);
  const stamp=JSON.stringify([file,info.size,info.mtimeMs,info.ctimeMs]);
  if(this.probes.has(stamp))return this.probes.get(stamp);
  const data=JSON.parse(await this.command(this.probeBin,['-v','error',...inputs,'-select_streams','a','-show_streams','-show_format','-of','json',normalize(file)],{signal}));
  const stream=data.streams?.find(s=>s.disposition?.default)||data.streams?.[0];
  if(!stream)throw failure('文件中没有可读取的音轨',415,'NO_AUDIO_STREAM');
  if(['enca','drms'].includes(stream.codec_tag_string))throw failure('检测到受保护的音轨',415,'AUDIO_PROTECTED');
  if(!stream.codec_name||stream.codec_name==='unknown')throw failure('识别到容器，但音轨编码无法识别',415,'UNKNOWN_CODEC');
  const tags=Object.fromEntries(Object.entries({...data.format?.tags,...stream.tags}).map(([k,v])=>[k.toLowerCase(),v]));
  const duration=[stream.duration,data.format?.duration].map(Number).find(x=>Number.isFinite(x)&&x>0)||0;
  const result={format:data.format?.format_name||'',codec:stream.codec_name,stream:stream.index,duration,
   start:Number(stream.start_time)||0,sampleRate:Number(stream.sample_rate)||0,channels:stream.channels,
   title:tags.title?.slice(0,300),artist:tags.artist?.slice(0,300),album:tags.album?.slice(0,300),
   lyrics:(tags.syncedlyrics||tags.lyrics||tags.unsyncedlyrics)?.slice(0,250000)};
  this.probes.set(stamp,result);
  if(this.probes.size>256)this.probes.delete(this.probes.keys().next().value);
  return result;
 }
 async inspect(track,{signal}={}){
  const {file,info}=await this.source(track);
  const probe=await this.probe(file,{info,signal});
  return {...probe,duration:track.cue_start!=null?Math.max(0,(track.cue_end??probe.duration)-track.cue_start):probe.duration};
 }
 async media(track,original=this.original(track),{signal}={}){
  if(track.online)return {file:original};
  const {file,info}=await this.source(track,original);
  const probe=await this.probe(file,{info,signal});
  const type=track.cue_start==null&&nativeType(probe.format,probe.codec,path.extname(file).toLowerCase());
  if(type)return {file,type,probe};
  if(this.closed||signal?.aborted)throw aborted();
  const work=this.tail.then(()=>this.convert(track,file,info,probe,signal));
  this.tail=work.catch(()=>{});
  return {file:await work,type:'audio/flac',probe};
 }
 async prepare(track,original,options){return (await this.media(track,original,options)).file;}
 async convert(track,file,info,probe,signal){
  if(this.closed||signal?.aborted)throw aborted();
  const key=createHash('sha256').update(JSON.stringify([file,info.size,info.mtimeMs,info.ctimeMs,track.cue_start,track.cue_end,probe.stream])).digest('hex');
  await mkdir(this.dir,{recursive:true});
  const target=path.join(this.dir,key+'.flac');
  if(await stat(target).then(s=>s.size>0,()=>false))return target;
  const existing=await Promise.all((await readdir(this.dir)).filter(n=>/^[a-f0-9]{64}\.(flac|part)$/.test(n)).map(async name=>{
   const file=path.join(this.dir,name);return {file,info:await stat(file).catch(()=>null)};
  }));
  let retained=existing.reduce((sum,x)=>sum+(x.info?.size||0),0);
  const active=existing.filter(x=>x.info).sort((a,b)=>a.info.atimeMs-b.info.atimeMs);
  for(const old of active){
   if(retained<=this.maxBytes*.66&&active.length<24)break;
   if(await unlink(old.file).then(()=>true,()=>false))retained-=old.info.size;
   if(retained<=this.maxBytes*.66)break;
  }
  const allowance=this.maxBytes-retained;
  if(allowance<128)throw failure('音频转换超过磁盘缓存上限',507,'AUDIO_CACHE_LIMIT');
  const temp=path.join(this.dir,key+'.part');
  const args=['-hide_banner','-loglevel','error','-nostdin','-y','-xerror',...inputs,'-i',normalize(file)];
  if(track.cue_start!=null){
   args.push('-ss',String(track.cue_start));
   if(track.cue_end!=null)args.push('-t',String(track.cue_end-track.cue_start));
  }
  args.push('-map','0:'+probe.stream,'-vn','-sn','-dn','-map_metadata','-1','-c:a','flac','-compression_level','0','-threads','1','-fs',String(allowance),'-f','flac',normalize(temp));
  try{
   await this.command(this.bin,args,{signal,timeout:120000});
   const result=await stat(temp);
   if(result.size<=128||result.size>=allowance)throw failure('音频为空或超过解码缓存上限',507,'AUDIO_CACHE_LIMIT');
   if(signal?.aborted||this.closed)throw aborted();
   await rename(temp,target);
   return target;
  }finally{await unlink(temp).catch(()=>{});}
 }
 async decodePCM(file,target,{signal}={}){
  await mkdir(path.dirname(target),{recursive:true});
  const args=['-hide_banner','-loglevel','error','-nostdin','-y','-xerror',...inputs,'-i',normalize(file)];
  const probe=await this.probe(file,{signal});
  if(probe.duration>=3600)throw failure('本地对齐支持时长小于一小时的有效音轨',422,'AUDIO_ANALYSIS_LIMIT');
  args.push('-map','0:'+probe.stream,'-vn','-sn','-dn','-ac','1','-ar','16000','-threads','1','-t','3600','-f','f32le',normalize(target));
  await this.command(this.bin,args,{signal,timeout:120000});
  return (await stat(target)).size/64000;
 }
 close(){this.closed=true;for(const child of this.children)child.kill();}
}

