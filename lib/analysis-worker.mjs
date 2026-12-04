import fs from'node:fs';import path from'node:path';
import{pipeline,env}from'@huggingface/transformers';import{analyseMotion}from'../public/motion-profile.mjs';
const [input,modelDirectory,optionsJSON]=process.argv.slice(2),options=JSON.parse(optionsJSON||'{}'),send=value=>process.stdout.write(JSON.stringify(value)+'\n');
try{
 env.allowRemoteModels=false;env.allowLocalModels=true;env.localModelPath=path.dirname(modelDirectory)+path.sep;env.useBrowserCache=false;env.useFSCache=false;
 const bytes=fs.readFileSync(input),pcm=new Float32Array(Uint8Array.from(bytes).buffer),motion=options.motion===false?undefined:analyseMotion(pcm,16000);send({type:'progress',phase:'model',progress:0});
 const transcribe=await pipeline('automatic-speech-recognition',path.basename(modelDirectory),{dtype:'q8',device:'cpu',local_files_only:true,session_options:{intraOpNumThreads:2,interOpNumThreads:1}});
 const chunks=[];let text='';const stride=24*16000,window=30*16000;
 for(let offset=0;offset<pcm.length;offset+=stride){const end=Math.min(pcm.length,offset+window),result=await transcribe(pcm.subarray(offset,end),{...(options.language==='auto'?{}:{language:'chinese'}),task:'transcribe',return_timestamps:'word',max_new_tokens:256,num_beams:1,temperature:0});text+=result.text||'';for(const chunk of result.chunks||[]){const timestamp=chunk.timestamp?.map(t=>t===null?null:t+offset/16000);if(!timestamp||!Number.isFinite(timestamp[0])||!Number.isFinite(timestamp[1]))continue;if(offset&&timestamp[0]<offset/16000+2)continue;if(end<pcm.length&&timestamp[0]>offset/16000+26)continue;chunks.push({text:chunk.text,timestamp});}send({type:'progress',phase:'recognition',progress:Math.min(1,end/pcm.length)});if(end===pcm.length)break;}
 chunks.sort((a,b)=>a.timestamp[0]-b.timestamp[0]);send({type:'done',result:{chunks,text,motion,model:'Whisper small q8'}});await transcribe.dispose();
}catch(error){send({type:'error',message:error.message});process.exitCode=1;}
