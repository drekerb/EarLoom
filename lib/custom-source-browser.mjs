
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {request} from './custom-source-http.cjs';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export class SourceBrowser {
 constructor({root,dataRoot,network=request}){
  Object.assign(this,{root,dataRoot,network});
  this.active=new Set();
  this.lanes=Array.from({length:4},()=>({tail:Promise.resolve(),pending:0}));
 }
 run(code,action,args={},signal){
  return this.withPlugin(code,signal,(state,call)=>action==='init'?state:call(action,args));
 }
 withPlugin(code,signal,use,onNetworkRequest){
  signal?.throwIfAborted();
  const lane=this.lanes.reduce((least,next)=>next.pending<least.pending?next:least);
  lane.pending++;
  const task=lane.tail.then(()=>this.execute(code,signal,use,onNetworkRequest)).finally(()=>lane.pending--);
  lane.tail=task.catch(()=>{});
  if(!signal)return task;
  return new Promise((resolve,reject)=>{
   const abort=()=>reject(signal.reason);
   signal.addEventListener('abort',abort,{once:true});
   task.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
  });
 }
 close(){this.closed=true;for(const c of this.active)c.abort();}
 async execute(code,signal,use,onNetworkRequest){
  if(this.closed||signal?.aborted)throw Error('已取消');const controller=new AbortController();this.active.add(controller);const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,65000);
  let child,ws,dir,session,seq=0;const pending=new Map();let calls=0;
  const rpc=(method,params={},sid=session)=>new Promise((resolve,reject)=>{if(controller.signal.aborted)return reject(Error('音源响应超时或已取消'));const id=++seq,t=setTimeout(()=>{pending.delete(id);reject(Error('音源响应超时'));},15000);pending.set(id,{resolve,reject,t});ws.send(JSON.stringify({id,method,params,...(sid?{sessionId:sid}:{})}));});
  const evaluate=expression=>rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,timeout:1800});
  const value=async expr=>{const r=await evaluate(expr);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description?.split('\n')[0]||r.exceptionDetails.text);return r.result?.value;};
  const wait=async(expr,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end){if(controller.signal.aborted)throw Error('音源响应超时或已取消');const v=await value(expr);if(v)return v;await delay(150);}throw Error('音源响应超时');};
  const terminate=()=>{child?.kill();for(const j of pending.values()){clearTimeout(j.t);j.reject(Error('音源响应超时或已取消'));}pending.clear();};controller.signal.addEventListener('abort',terminate,{once:true});
  try{
   const binary=[path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'),path.join(process.env.ProgramFiles||'C:/Program Files','Microsoft/Edge/Application/msedge.exe'),path.join(process.env.LOCALAPPDATA||'','Microsoft/Edge/Application/msedge.exe')].find(existsSync);if(!binary)throw Error('缺少 Microsoft Edge 音源运行组件');
   const base=path.join(this.dataRoot,'custom-source-work');await mkdir(base,{recursive:true});dir=await mkdtemp(path.join(base,'browser-'));
   child=spawn(binary,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--no-default-browser-check','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{windowsHide:true,stdio:'ignore'});child.on('error',abort);
   let port;for(let i=0;i<80;i++){if(controller.signal.aborted)throw Error('音源运行组件无法启动');try{port=Number((await readFile(path.join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break;}catch{}await delay(100);}if(!port)throw Error('音源运行组件启动超时');
   const version=await(await fetch('http://127.0.0.1:'+port+'/json/version',{signal:controller.signal})).json();ws=new WebSocket(version.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
   ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const job=pending.get(m.id);if(job){clearTimeout(job.t);pending.delete(m.id);m.error?job.reject(Error(m.error.message)):job.resolve(m.result);}}else if(m.method==='Runtime.bindingCalled'&&m.params.name==='auditHttp'){void(async()=>{let p;const started=Date.now(),hops=[];try{p=JSON.parse(m.params.payload);if(++calls>40)throw Error('音源请求次数过多');const options={...(p.options||{}),onRoute:(url,via)=>{hops.push({url:url?.href||String(url),via});}};const response=await this.network(p.url,options,controller.signal);onNetworkRequest?.({requested:p.url,final:response.url||p.url,status:response.statusCode,hops,elapsedMs:Date.now()-started});await evaluate('__returnHTTP('+JSON.stringify(p.id)+',null,'+JSON.stringify(response)+')');}catch(e){if(p){const error=String(e?.message||e);const code=error.match(/(?:HTTP(?:_| )\d{3}|PROXY_HTTP_\d{3}|HTTP_TIMEOUT|TIMEOUT|ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN)/)?.[0]||'REQUEST_FAILED';onNetworkRequest?.({requested:p.url,hops,elapsedMs:Date.now()-started,error:code});}if(p&&!controller.signal.aborted)await evaluate('__returnHTTP('+JSON.stringify(p.id)+','+JSON.stringify(e.message)+')').catch(()=>{});}})();}};
   const ctx=(await rpc('Target.createBrowserContext',{},null)).browserContextId;await rpc('Browser.setDownloadBehavior',{behavior:'deny',browserContextId:ctx},null);const target=(await rpc('Target.createTarget',{url:'about:blank',browserContextId:ctx},null)).targetId;session=(await rpc('Target.attachToTarget',{targetId:target,flatten:true},null)).sessionId;
   await rpc('Page.enable');await rpc('Network.enable');await rpc('Network.setBlockedURLs',{urls:['*']});await rpc('Runtime.addBinding',{name:'auditHttp'});
   const {frameTree}=await rpc('Page.getFrameTree');await rpc('Page.setDocumentContent',{frameId:frameTree.frame.id,html:'<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src \'unsafe-eval\';connect-src \'none\';worker-src \'none\';frame-src \'none\';object-src \'none\';form-action \'none\';base-uri \'none\'">'});
   const bundle=await readFile(path.join(this.root,'vendor/custom-source-runtime/bundle.js'),'utf8'),bootstrap=await readFile(path.join(this.root,'vendor/custom-source-runtime/bootstrap.js'),'utf8');
   const field=n=>code.match(new RegExp('@'+n+'[ \\t]+([^\\r\\n]+)'))?.[1]?.trim().replace(/\s*\*\/.*$/,'')||'';await value(bundle+'\nwindow.__scriptInfo='+JSON.stringify({name:field('name'),description:field('description'),version:field('version'),author:field('author'),homepage:field('homepage'),rawScript:code})+';\n'+bootstrap);await value(code.replace(/^\uFEFF/,''));
   const state=await wait('(__audit.inited&&typeof __audit.handlers.request==="function")?{kind:"LX",name:__scriptInfo.name,version:__scriptInfo.version,sources:__audit.inited.sources,status:__audit.inited.status}:module.exports.platform?{kind:"MusicFree",name:module.exports.platform,version:module.exports.version,hasMedia:typeof module.exports.getMediaSource==="function",hasSearch:typeof module.exports.search==="function",variables:module.exports.userVariables||[]}:__audit.errors.length?{error:__audit.errors[0]}:null').catch(e=>{if(e.message==='音源响应超时')throw Error('脚本未注册 LX / MusicFree 音源接口');throw e;});
   if(state.error)throw Error(state.error);if(state.status===false)throw Error('音源作者已停用此版本');
   const call=async(action,args)=>{
   let expr;if(state.kind==='LX'){if(action!=='resolve')throw Error('该音源使用平台搜索，请先搜索歌曲再选择此下载工具');expr='__audit.handlers.request('+JSON.stringify({source:args.source,action:'musicUrl',info:{type:args.quality,musicInfo:args.musicInfo}})+')';}
   else if(action==='search')expr='module.exports.search('+JSON.stringify(args.query)+','+(Number(args.page)||1)+',"music")';
   else expr='module.exports.getMediaSource('+JSON.stringify(args.song)+','+JSON.stringify(args.quality||'standard')+')';
   await value('window.__operation=null;Promise.resolve('+expr+').then(v=>__operation={ok:true,value:v},e=>__operation={ok:false,error:String(e.message||e)});undefined');const result=await wait('__operation',30000);if(!result.ok)throw Error(result.error);return result.value;
   };
   return await use(state,call);
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);if(ws?.readyState===1&&!controller.signal.aborted)await rpc('Browser.close',{},null).catch(()=>{});ws?.close();controller.abort();this.active.delete(controller);if(child&&child.exitCode===null)await Promise.race([new Promise(r=>child.once('exit',r)),delay(2000)]);if(dir)await rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});}
 }
}
