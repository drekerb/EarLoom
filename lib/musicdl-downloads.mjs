import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,mkdtemp,rm,open,rename} from 'node:fs/promises';
import path from 'node:path';
import {publicUrl} from './online-music.mjs';

const supported=new Set(['kg','wy','tx','mg','qishui']);
export function musicdlSupports(track){return supported.has(track.source)&&track.mediaKind!=='video';}
const messages={unsupported_source:'musicdl暂不支持这类内容，请切换原下载工具',exact_song_not_found:'musicdl未找到同一首歌曲的可用音频，请切换原下载工具重试',protected_or_segmented_audio:'musicdl返回受保护或分段音频，本次未下载，请使用原下载工具',no_audio_url:'musicdl未提供可用下载地址',musicdl_request_failed:'musicdl请求失败，请稍后重试或切换原下载工具'};
export function musicdlResult(value,track){
 if(value.error)throw Error(messages[value.error]||messages.musicdl_request_failed);
 if(value.source!==track.source||String(value.rid).toLowerCase()!==String(track.rid).toLowerCase())throw Error('musicdl歌曲身份不匹配，未下载');
 if(!['mp3','flac','m4a','mp4','aac','ogg','opus','wav'].includes(value.format))throw Error('musicdl返回的音频格式暂不支持');
 const headers={};for(const[k,v]of Object.entries(value.headers||{}))if(['referer','user-agent','origin','accept'].includes(k.toLowerCase())&&typeof v==='string'&&!/[\r\n]/.test(v))headers[k]=v;
 return {url:publicUrl(value.url),format:value.format,headers,catalogDuration:Number(value.duration)||0,lyrics:typeof value.lyrics==='string'&&/\[\d{1,3}:\d{2}/.test(value.lyrics)?value.lyrics.slice(0,150000):'',provider:'musicdl'};
}
function run(binary,args,{signal,input,env,timeout=90000}={}){
 signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const child=spawn(binary,args,{windowsHide:true,env,stdio:['pipe','pipe','pipe']});
  globalThis.minelinkSpawned?.add(child);child.once('close',()=>globalThis.minelinkSpawned?.delete(child));
  let output='',settled=false;
  const finish=(error,value)=>{
   if(settled)return;
   settled=true;
   clearTimeout(timer);
   signal?.removeEventListener('abort',abort);
   if(error)reject(error);else resolve(value);
  };
  const stop=error=>{
   if(child.pid&&child.exitCode===null&&process.platform==='win32'){
    const killer=spawn(path.join(process.env.SystemRoot||'C:/Windows','System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
    killer.once('error',()=>child.kill());
    killer.once('exit',code=>{if(code!==0)child.kill();});
   }else if(child.exitCode===null)child.kill();
   child.stdout.destroy();
   child.stderr.destroy();
   finish(error);
  };
  const abort=()=>stop(signal.reason);
  const timer=setTimeout(()=>stop(Error('musicdl请求超时，请切换下载工具重试')),timeout);
  signal?.addEventListener('abort',abort,{once:true});
  child.once('error',()=>finish(Error('musicdl运行环境无法启动')));
  child.stdin.on('error',()=>{});
  child.stderr.resume();
  child.stdout.on('data',chunk=>{
   output+=chunk.toString('utf8');
   if(Buffer.byteLength(output)>256000)stop(Error('musicdl响应过大'));
  });
  child.once('close',code=>code===0?finish(null,output):finish(Error('musicdl处理失败，请切换下载工具重试')));
  child.stdin.end(input||'');
 });
}
export class MusicdlDownloads {
 constructor({root,dataRoot}){Object.assign(this,{root,dataRoot});this.worker=path.join(root,'vendor','musicdl-runtime','musicdl-worker.exe');this.python=path.join(root,'vendor','musicdl-runtime','Scripts','python.exe');}
 available(){return existsSync(this.worker)||(existsSync(this.python)&&existsSync(path.join(this.root,'vendor','musicdl-runtime','Lib','site-packages','musicdl','__init__.py')));}
 supports(track){return musicdlSupports(track);}
 supportsQuality(track,level){return level==='lossless'&&['kg','tx','wy'].includes(track.source)&&this.supports(track);}
 async resolve(track,{signal,level}={}){
  if(!this.available())throw Error('musicdl运行环境尚未准备好，请使用原下载工具');if(!this.supports(track))throw Error(messages.unsupported_source);
  const base=path.resolve(this.dataRoot,'musicdl-work');await mkdir(base,{recursive:true});const dir=await mkdtemp(path.join(base,'job-'));
  try{const frozen=existsSync(this.worker);const binary=frozen?this.worker:this.python;const workerArgs=frozen?[]:['-I','-B','-X','utf8',path.join(this.root,'desktop','musicdl-worker.py')];const text=await run(binary,workerArgs,{signal,input:JSON.stringify({track:{source:track.source,rid:track.rid,title:track.title,artist:track.artist,album:track.album,albumId:track.albumId,platformSongId:track.platformSongId,duration:track.catalogDuration||track.duration,mediaKind:track.mediaKind},workDir:dir,level}),env:{...process.env,PYTHONUTF8:'1',MINELINK_MUSICDL_LOG_DIR:dir,PATH:path.join(this.root,'runtime')+path.delimiter+(process.env.PATH||'')}});return musicdlResult(JSON.parse(text),track);}
  finally{if(path.dirname(path.resolve(dir))===base&&path.basename(dir).startsWith('job-'))await rm(dir,{recursive:true,force:true}).catch(()=>{});}
 }
 async repairFlac(file,{signal}){
  const header=Buffer.alloc(42);
  const input=await open(file,'r');
  try{if((await input.read(header)).bytesRead!==42)return false;}
  finally{await input.close();}
  if(header.toString('ascii',0,4)!=='fLaC'||(header[4]&127)!==0||header.readUIntBE(5,3)!==34)return false;
  const digest=header.toString('hex',26,42);
  const bits=((header[20]&1)<<4 | header[21]>>4)+1;
  if(/^0+$/.test(digest)||![16,24].includes(bits))return false;
  const ffmpeg=path.join(this.root,'vendor','applemusic-upstream','bin','ffmpeg.exe');
  const options={signal,timeout:30000};
  const dir=await mkdtemp(path.join(path.dirname(file),'flac-repair-'));
  const repaired=path.join(dir,'audio.flac');
  try{
   await run(ffmpeg,['-nostdin','-v','error','-i',file,'-map','0:a:0','-c:a','flac','-f','flac',repaired],options);
   const pcm=bits===16?'pcm_s16le':'pcm_s24le';
   const decoded=await run(ffmpeg,['-nostdin','-v','error','-xerror','-i',repaired,'-map','0:a:0','-c:a',pcm,'-f','md5','-'],options);
   if(decoded.trim()!=='MD5='+digest)return false;
   signal?.throwIfAborted();
   await rename(repaired,file);
   return true;
  }finally{await rm(dir,{recursive:true,force:true}).catch(()=>{});}
 }
 async verify(file,track,resolved,{signal,fullDecode=false}={}){
  const text=await run(path.join(this.root,'vendor','applemusic-upstream','bin','ffprobe.exe'),['-v','error','-show_entries','format=duration,format_name:stream=codec_name,codec_type','-of','json',file],{signal,timeout:20000});
  const data=JSON.parse(text),actual=Number(data.format?.duration),expected=Number(track.catalogDuration||track.duration||resolved.catalogDuration)||0;
  if(!data.streams?.some(s=>s.codec_type==='audio')||!(actual>0))throw Error('musicdl未返回可播放的音频，文件未保存');
  if(expected>0&&actual<expected-Math.max(3,expected*.025))throw Error('musicdl只取得约'+Math.round(actual)+'秒，歌曲约'+Math.round(expected)+'秒；未将试听保存为整曲');
  const audio=data.streams.find(s=>s.codec_type==='audio'),container=String(data.format?.format_name||'');
  if(data.streams.some(s=>s.codec_type==='video'))throw Error('musicdl返回了视频文件，未保存为歌曲');
  const format=/flac/.test(container)?'flac':/mp3/.test(container)?'mp3':/wav/.test(container)?'wav':/ogg/.test(container)?(audio.codec_name==='opus'?'opus':'ogg'):/mov|mp4|m4a/.test(container)?'m4a':/aac/.test(container)?'aac':null;
  if(!format)throw Error('musicdl返回的实际音频格式暂不支持，文件未保存');
  if(fullDecode){
   try{
    await run(path.join(this.root,'vendor','applemusic-upstream','bin','ffmpeg.exe'),
     ['-nostdin','-v','error','-xerror','-i',file,'-map','0:a:0','-f','null','-'],{signal,timeout:30000});
   }catch(error){
    signal?.throwIfAborted();
    if(format==='flac'){
     try{if(await this.repairFlac(file,{signal}))return {actualDuration:actual,actualFormat:format,actualCodec:audio.codec_name,repaired:true};}
     catch{signal?.throwIfAborted();}
    }
    throw new Error('音频未通过完整解码校验，文件未保存',{cause:error});
   }
  }
  return {actualDuration:actual,actualFormat:format,actualCodec:audio.codec_name};
 }
}
