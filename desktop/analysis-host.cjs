const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto'),{createInterface}=require('node:readline');
module.exports=function installAnalysis({utilityProcess,workers,root,storage}){
 const aborted=()=>Object.assign(new Error('本地识别已停止'),{name:'AbortError'});
 let decoder;
 const analyse=async function(file,onProgress,signal,options={}){
  if(signal?.aborted)throw aborted();
  const id=randomUUID();
  const temp=path.join(storage,'temp','analysis-'+id+'.f32');
  try{
   const {LocalAudio}=await import('../lib/local-audio.mjs');
   decoder??=new LocalAudio({root,dataRoot:storage});
   onProgress({phase:'decode',progress:0});
   const audioSeconds=await decoder.decodePCM(file,temp,{signal});
   if(signal?.aborted)throw aborted();
   if(!(audioSeconds>0&&audioSeconds<3600))throw Error('本地对齐支持时长小于一小时的有效音轨');
   return await new Promise((resolve,reject)=>{
    const child=utilityProcess.fork(path.join(root,'lib','analysis-worker.mjs'),[temp,path.join(root,'models','whisper-small'),JSON.stringify(options)],{stdio:'pipe',serviceName:'本地歌词与律动识别'});workers.add(child);let settled=false,errorText='',reader,timer;
    const cancel=()=>finish(aborted()),finish=(error,result)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);reader?.close();workers.delete(child);child.kill();error?reject(error):resolve(result);};
    timer=setTimeout(()=>finish(new Error('本地识别超时，请稍后重试')),30*60*1000);signal?.addEventListener('abort',cancel,{once:true});
    child.stderr.on('data',chunk=>{errorText=(errorText+chunk).slice(-2000);});reader=createInterface({input:child.stdout});reader.on('line',line=>{let value;try{value=JSON.parse(line);}catch{return;}if(value.type==='progress')onProgress(value);else if(value.type==='done')finish(null,{...value.result,audioSeconds});else if(value.type==='error')finish(new Error(value.message));});child.on('exit',()=>{if(!settled)finish(new Error(errorText||'本地识别进程已结束'));});if(signal?.aborted)cancel();
   });
  }finally{await fs.rm(temp,{force:true});}
 };
 analyse.close=()=>decoder?.close();
 return analyse;
};
