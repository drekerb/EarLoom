import {fileDigest} from './download-history.mjs';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {access,readFile,mkdir,writeFile,readdir,rename,stat,copyFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {appleUrl,appleRegion} from './apple-catalog.mjs';

export class AppleDownloads{
 constructor({root,dataRoot,online,catalog,localMusic,spawnWorker=spawn}){Object.assign(this,{root,dataRoot,online,catalog,localMusic,spawnWorker});this.online.executions??=new Map();this.children=new Map();this.closed=false;this.ready=this.load();}
 get worker(){return path.join(this.root,'vendor','applemusic-runtime','apple-download-worker.exe');}
 get python(){return path.join(this.root,'vendor','applemusic-runtime','Scripts','python.exe');}
 get source(){return path.join(this.root,'vendor','applemusic-upstream');}
 get ffmpeg(){return path.join(this.source,'bin','ffmpeg.exe');}
 cookieFile(uid){return path.join(this.dataRoot,'apple-music',createHash('sha256').update(uid).digest('hex'),'cookies.txt');}
 async load(){try{const s=JSON.parse(await readFile(path.join(this.dataRoot,'apple-music','settings.json'),'utf8'));this.catalog.region=appleRegion(s.region);}catch{} }
 async status(uid){await this.ready;let installed=true,authorized=false;try{await Promise.all([access(this.worker).catch(()=>access(this.python)),access(this.ffmpeg),access(path.join(this.source,'amdl','core_downloader.py'))]);}catch{installed=false;}try{const cookies=await readFile(this.cookieFile(uid),'utf8');authorized=cookies.split(/\r?\n/).some(line=>{const c=line.split('\t');return c.length===7&&c[5]==='media-user-token'&&Boolean(c[6])&&(!Number(c[4])||Number(c[4])>Date.now()/1000);});}catch{}return {installed,authorized,region:this.catalog.region,quality:'aac',losslessAvailable:false,notice:'浏览无需登录；下载需要有效订阅和本机授权。当前接入 AAC 原音质，ALAC 需要额外的本机 Wrapper 环境。'};}
 async configure(region){await this.ready;appleRegion(region);this.catalog.region=region;this.catalog.cache.clear();await mkdir(path.join(this.dataRoot,'apple-music'),{recursive:true});await writeFile(path.join(this.dataRoot,'apple-music','settings.json'),JSON.stringify({region}));return {region};}
 async choices(uid){const s=await this.status(uid);return {choices:s.installed&&s.authorized?[{level:'standard',label:'AAC 原音质（Apple Music）'}]:[],formats:['auto'],notice:!s.installed?'Apple Music 下载组件未就绪':!s.authorized?'请先点击 Apple Music 授权并完成登录':s.notice};}
 view(job){const {uid,child,...value}=job;return value;}
 list(uid){return [...this.online.jobs.values()].filter(j=>j.uid===uid&&j.provider==='apple').map(j=>this.view(j));}
 async submit(uid,input){
  const state=await this.status(uid);if(this.closed)throw Error('播放器正在退出');if(!state.installed)throw Error('Apple Music 下载组件尚未就绪');if(!state.authorized)throw Error('请先完成 Apple Music 授权');
  if(input.level&&input.level!=='standard'||input.format&&input.format!=='auto')throw Error('当前 Apple Music 下载支持 AAC 原格式，请选择音源原格式');
  const urls=Array.isArray(input.urls)?input.urls:[input.url];if(!urls.length||urls.length>100)throw Error('每批请选择 1–100 首歌曲或一个歌单、专辑');const targets=[...new Set(urls.map(appleUrl))];
  if([...this.online.jobs.values()].some(j=>j.state==='running'))throw Error('请等待当前下载任务完成后再下载 Apple Music');
  const job={id:randomUUID(),uid,provider:'apple',state:'running',phase:'parsing',title:String(input.title||'Apple Music 下载').slice(0,200),completed:0,total:0,bytes:0,created:Date.now(),trackId:input.trackId};
  this.online.jobs.set(job.id,job);this.online.history?.save(job);
  const task=this.run(job,targets).catch(error=>{if(!this.closed){job.state='error';job.error=error.message;}}).finally(()=>{job.finished=Date.now();this.online.history?.save(job);this.online.executions.delete(job.id);});this.online.executions.set(job.id,task);return this.view(job);
 }
 async run(job,urls){
  const base=path.join(this.dataRoot,'apple-music','jobs',job.id),output=path.join(base,'output');await mkdir(output,{recursive:true});const preferences=this.online.preferences(job.uid);
  if(this.closed||job.state!=='running')return;let child;const timeout=setTimeout(()=>this.cancel(job.uid,job.id,'下载超过两小时，已停止；已下载文件保留'),2*60*60*1000);timeout.unref();
  try{
   const env={...process.env,PYTHONIOENCODING:'utf-8',PYTHONUNBUFFERED:'1',PATH:path.dirname(this.ffmpeg)+path.delimiter+(process.env.PATH||'')};delete env.PYTHONPATH;delete env.ELECTRON_RUN_AS_NODE;
   const exit=await new Promise(async (resolve,reject)=>{
    const frozen=await access(this.worker).then(()=>true,()=>false);const binary=frozen?this.worker:this.python;const workerArgs=frozen?[]:[path.join(this.root,'desktop','apple-download-worker.py')];child=this.spawnWorker(binary,workerArgs,{cwd:this.source,env,windowsHide:true,stdio:['pipe','pipe','pipe']});this.children.set(job.id,child);globalThis.minelinkSpawned?.add(child);child.once('close',()=>globalThis.minelinkSpawned?.delete(child));let buffer='';
    child.stdout.setEncoding('utf8');child.stdout.on('data',text=>{buffer+=text;if(buffer.length>65536)buffer=buffer.slice(-65536);let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!line.startsWith('MINELINK_APPLE '))continue;try{const e=JSON.parse(line.slice(15));if(e.type==='progress'){job.completed=Number(e.completed)||0;job.total=Number(e.total)||0;job.phase='downloading';}if(e.type==='phase')job.phase='parsing';if(e.type==='hint')job.hint=String(e.message).slice(0,200);if(e.type==='error')job.error=e.error;if(e.type==='finished')job.failed=Number(e.errors)||0;}catch{}}});
    // Never persist upstream stderr: it can contain account credentials or signed media URLs.
    child.stderr.resume();child.once('error',()=>reject(Error('Apple Music 下载组件无法启动')));child.once('close',code=>resolve(code));
    child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({urls,source:this.source,cookies:this.cookieFile(job.uid),output,temp:path.join(base,'temp'),ffmpeg:this.ffmpeg,saveCover:preferences.saveCoverFile,saveLyrics:preferences.saveLyrics}));
   });
   if(this.closed||job.state!=='running')return;
   const files=[];async function walk(dir){for(const e of await readdir(dir,{withFileTypes:true})){if(e.isSymbolicLink())continue;const file=path.join(dir,e.name);if(e.isDirectory())await walk(file);else if(e.isFile())files.push(file);}}await walk(output);
   const audio=files.filter(f=>/\.(m4a|mp3|flac|aac|ogg|opus|wav)$/i.test(f));if(!audio.length){job.state='error';job.error=job.error||job.hint||'没有下载成功的音频；请检查订阅、授权和歌曲地区后重试';return;}
   const destination=path.join(this.online.folder(job.uid),'Apple Music',new Date().toISOString().replace(/[:.]/g,'-')+'-'+job.id.slice(0,8));
   job.files=[];job.ownedFiles=[];job.localIds=[];for(const file of files){const dest=path.join(destination,path.relative(output,file));await mkdir(path.dirname(dest),{recursive:true});try{await rename(file,dest);}catch(error){if(error.code!=='EXDEV')throw error;await copyFile(file,dest,1);await unlink(file);}job.files.push(dest);job.ownedFiles.push({path:dest,hash:await fileDigest(dest)});this.online.history?.save(job); }
   const imported=await this.localMusic.import(job.uid,destination);job.localIds=this.online.db?this.online.db.prepare('SELECT id,local_path FROM tracks WHERE user_id=?').all(job.uid).filter(t=>job.files.includes(t.local_path)).map(t=>t.id):[];this.online.history?.save(job);job.path=destination;job.imported=imported.added;job.importJobId=imported.id;job.completed=audio.length;job.state=exit===0&&!job.failed?'done':'partial';job.warnings=job.state==='partial'?['部分歌曲未完成，已成功的歌曲已加入本地音乐库']:[];delete job.error;
  }finally{clearTimeout(timeout);this.children.delete(job.id);}
 }
 cancel(uid,id,reason='已取消；暂存文件保留'){const job=this.online.jobs.get(id);if(!job||job.uid!==uid||job.provider!=='apple')throw Error('找不到 Apple Music 下载任务');if(job.state!=='running')return this.view(job);job.state='cancelled';job.error=reason;const child=this.children.get(id);if(child?.pid){if(process.platform==='win32')spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).on('error',()=>child.kill());else child.kill();}return this.view(job);}
 close(){this.closed=true;for(const [id]of this.children){const job=this.online.jobs.get(id);if(job)this.cancel(job.uid,id,'播放器退出，下载已停止；暂存文件保留');}}
}
