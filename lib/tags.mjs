import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const execute=promisify(execFile);
const workers=new Set();let stopped=false;
const waiting=[];
let artworkWorkers=0;
export function stopTagWorkers(){stopped=true;for(const child of workers)child.kill();workers.clear();for(const wake of waiting.splice(0))wake();}
export async function readTags(file,mode='audio') {
  if(mode==='tags')return run(file,mode);
  if(artworkWorkers>=2)await new Promise(resolve=>waiting.push(resolve));
  else artworkWorkers++;
  if(stopped)throw new Error('播放器已退出');
  try{return await run(file,mode);}
  finally{const wake=waiting.shift();if(wake)wake();else artworkWorkers--;}
}
async function run(file,mode){
  if(stopped)throw new Error('播放器已退出');
  if(globalThis.minelinkTagWorker)return globalThis.minelinkTagWorker(file,mode);
  const task=execute(process.execPath,['--max-old-space-size=96',fileURLToPath(new URL('./metadata-worker.mjs',import.meta.url)),file,mode],{windowsHide:true,timeout:25000,maxBuffer:2*1024*1024,...(process.versions.electron?{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}}:{})});
  workers.add(task.child);
  try{const {stdout}=await task;return JSON.parse(stdout);}finally{workers.delete(task.child);}
}
