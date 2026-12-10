
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,writeFile,unlink,mkdtemp,rm} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {SourceBrowser} from './custom-source-browser.mjs';
import {request} from './custom-source-http.cjs';
import {MusicdlDownloads} from './musicdl-downloads.mjs';
const catalogs={kg:{rid:'05E710C8C6E71041A4EBB0171F3221D9',title:'暗里着迷',artist:'吉他的天空',duration:239},wy:{rid:'19827042',title:'Call You Tonight',artist:'Whitney Houston',duration:250.066},kw:{rid:'162185090',title:'暗里着迷',artist:'刘德华',duration:370},tx:{rid:'002qXtuA0vLIWr',title:'暗里着迷',artist:'刘德华',duration:230}};
const norm=s=>String(s||'').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'').toLowerCase();
const text=s=>String(s||'').slice(0,250);
export const qualityRank=['128k','192k','320k','flac','flac24bit','hires','ape','wav','standard','exhigh','lossless','sky','jyeffect','master','jymaster','atmos','atmos_plus'];
export const qualityLabel={'128k':'标准 128k','192k':'192k','320k':'高音质 320k',flac:'无损 FLAC',flac24bit:'无损 24bit FLAC',hires:'高解析无损',ape:'APE 无损',wav:'WAV 无损',standard:'标准音质',exhigh:'高音质',lossless:'无损音质',sky:'沉浸声',jyeffect:'音效增强',master:'母带',jymaster:'超清母带',atmos:'全景声',atmos_plus:'全景声增强'};
export function levelFormat(level){if(/^128k$|^192k$|^320k$|^standard$|^exhigh$/.test(level))return 'mp3';if(/^flac$|^flac24bit$|^hires$|^lossless$|^master$|^jymaster$|^sky$|^jyeffect$/.test(level))return 'flac';if(level==='ape')return 'ape';if(level==='wav')return 'wav';return 'auto';}
export const isCustomEngine=s=>/^custom-[a-f0-9-]{36}$/.test(s||'');
export const usableSource=source=>Boolean(source&&(source.usable===true||source.status==='ready'||(source.status==='checking'&&source.registered===true)));
const MAX_SOURCE_BYTES=9_000_000;
const digest=value=>createHash('sha256').update(value).digest('hex');
const elapsed=start=>Math.round(performance.now()-start);
function slots(limit){
 let active=0;
 const waiting=[];
 return async work=>{
  if(active>=limit)await new Promise(resolve=>waiting.push(resolve));
  else active++;
  try{return await work();}
  finally{const next=waiting.shift();if(next)next();else active--;}
 };
}
const stageName={fetch:'获取订阅或脚本',format:'识别配置格式',init:'加载音源',resolve:'获取歌曲地址',media:'检查音频'};
export function sourceFailure(error,stage){
 const message=String(error?.message||error||'音源未提供音频').replace(/musicdl/g,'音源').replace(/https?:\/\/\S+/gi,'[接口地址]').replace(/\b(token|secret|password|api[_-]?key|authorization)\s*[:=]\s*\S+/gi,'$1=[已遮盖]').slice(0,240);
 const at=stageName[stage];
 const result=(status,label,detail=message)=>({status,message:(at?at+'：':'')+label+(detail?'（'+detail+'）':'')});
 if(stage==='format')return result('unsupported','音源格式不兼容',error instanceof SyntaxError?'配置语法有误':message);
 if(/当前版本已停止服务|音源作者已停用此版本|版本停止服务/.test(message))return result('stopped','上游已停用此版本');
 if(/接口未返回音频地址|没有可用于实际验证的歌曲/.test(message))return result('media-unavailable','脚本已导入，音频检查未通过');
  if(stage==='media'&&/^HTTP (404|410)$/.test(message))return result('media-not-found','歌曲音频资源不存在或已移除');
  if(stage==='media'&&/接口返回文本或网页|不是音频|音频格式/.test(message))return result('media-format','音频地址返回内容不兼容');
 if(/加载音源信息失败|脚本未注册 LX/.test(message))return result('initialization','脚本已下载，初始化未完成');
 if(/\b429\b|HTTP_429|RATE_LIMIT|请求次数过多/.test(message))return result('limited','请求受到限流，请稍后重新检测','');
 if(/PROXY_HTTP_407/.test(message))return result('authorization','系统代理需要认证','');
 if(/PROXY_UNSUPPORTED/.test(message))return result('unreachable','此音源请求支持系统 HTTP/HTTPS 代理','');
 if(/\b40[13]\b|卡密|密钥|会员|授权|登录|password|username/.test(message))return result('authorization',stage==='fetch'?'没有访问该地址的权限':'音源需要授权或密钥已失效');
 if(/PRIVATE_(?:OR_UNSUPPORTED_URL|ADDRESS_BLOCKED|DNS_BLOCKED)/i.test(message))return result('unsupported','音源地址需指向公开的 HTTP 或 HTTPS 服务','');
 if(stage==='fetch'&&/^HTTP (404|410)$/.test(message))return result('not-found','远程资源不存在或已移除');
 if(stage==='fetch'&&(/TIMEOUT|超时|\bABORT(?:_ERR|ED)\b|\baborted\b/i.test(message)||['TimeoutError','AbortError'].includes(error?.name)||error?.code==='ABORT_ERR'))return result('timeout','网络请求超时','HTTP_TIMEOUT');
 if(/certificate|TLS|socket|ENOTFOUND|EAI_AGAIN|ECONN|PROXY_HTTP|503|502|504|TIMEOUT|超时|fetch failed/i.test(message))return result('unreachable','音源暂时无法连接');
 if(/UNSUPPORTED_DEPENDENCY|缺少|运行组件|网页|未找到音源|没有有效的 HTTP/.test(message))return result('unsupported','音源运行环境不支持');
 if(stage==='init')return result('initialization','音源初始化失败');
 if(stage==='resolve'||stage==='media')return result('service-failure','音源服务未通过检查');
 return result('invalid','音源无效');
}
export function lxMusicInfo(track){
 const rid=String(track.rid),songId=String(track.platformSongId||rid);
 const hashes={'128k':rid,...(track.source==='kg'?{}:{'320k':rid,flac:rid,flac24bit:rid,hires:rid}),...Object.fromEntries(Object.entries(track.qualityHashes||{}).filter(([,hash])=>hash&&typeof hash==='string'&&!/^0+$/.test(hash)))};
 return {
  ...track,id:songId,songmid:rid,songId,songid:songId,musicId:songId,musicid:songId,musicrid:rid,hash:rid,copyrightId:rid,
  name:track.title,singer:track.artist,interval:Number(track.catalogDuration||track.duration)||0,albumName:track.album||'',albumId:track.albumId||'',
  types:Object.entries(hashes).map(([type,hash])=>({type,hash})),
  _types:Object.fromEntries(Object.entries(hashes).map(([type,hash])=>[type,{hash,id:songId}])),
 };
}
function lookup(obj,key){return String(key||'url').split('.').reduce((v,k)=>v?.[k],obj);}
function replaceTemplate(value,track,quality){if(typeof value==='string')return value.replace(/\{(id|rid|source|title|artist|quality)\}/g,(_,k)=>encodeURIComponent(k==='quality'?quality:k==='id'?track.rid:track[k]||''));if(Array.isArray(value))return value.map(v=>replaceTemplate(v,track,quality));if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,replaceTemplate(v,track,quality)]));return value;}
function subscriptionURLs(entries){
 const sources=entries.map(item=>({url:typeof item==='string'?item:item?.url,name:typeof item?.name==='string'?text(item.name):''}))
  .filter(item=>typeof item.url==='string'&&/^https?:\/\/\S+$/i.test(item.url.trim()))
  .map(item=>({...item,url:item.url.trim()})).filter(item=>{try{const url=new URL(item.url);return Boolean(url.hostname);}catch{return false;}});
 if(!sources.length)throw Error('订阅中没有有效的 HTTP 或 HTTPS 音源地址');
 return {kind:'subscription',urls:sources.map(item=>item.url),entries:sources};
}

function textURLs(content){
 const urls=[];
 for(const line of content.split(/\r\n|\r|\n/)){
  const value=line.trim().replace(/^(?:[-*•]\s+|\d+[.、)]\s*)/,'').replace(/^(?:音源(?:地址|链接)?|订阅(?:地址|链接)?|URL)\s*[:：]\s*/i,'');
  if(!value||/^(?:#|\/\/)/.test(value))continue;
  const markdown=value.match(/^\[[^\]]+\]\((https?:\/\/[^\s)]+)\)$/i);
  if(markdown){urls.push(markdown[1]);continue;}
  const match=value.match(/^https?:\/\/[^\s<>，。；]+$/i)||value.match(/^(?:["'‘“<])?(https?:\/\/[^\s"'’”<>，。；]+)(?:["'’”>])?(?:[ \t]+.*)?$/i);
  if(match)urls.push(match[1]||match[0]);
 }
 return urls;
}

export function parseConfig(content,filename=''){
 const ext=path.extname(filename).toLowerCase();
 const clean=String(content).replace(/^\uFEFF/,'').trim();
 if(!clean)throw Error('文件内容为空');
 if(ext==='.py')throw Error('已识别为 Python 脚本；当前只运行 LX/MusicFree JavaScript 插件，不执行 Python 程序');
 if(/^\s*<(?:!doctype\s+html|html\b|head\b|body\b)/i.test(clean))throw Error('收到的是网页，需使用音源原始文件地址或下载后的配置文件');
 const urls=textURLs(clean);
 const script=ext==='.js'||ext==='.cjs'||/\b(?:module\.exports|globalThis\.lx|lx\.(?:on|send))\b/.test(clean);
 if(urls.length&&(!script||urls[0]===clean))return subscriptionURLs(urls);
 let config;
 if(ext==='.json'||/^[{\[]/.test(clean)){
  try{config=JSON.parse(clean);}catch(error){if(!/\b(?:module\.exports|(?:globalThis\.)?lx\.)/.test(clean))throw error;}
  const plugins=Array.isArray(config)?config:config?.plugins;
  if(Array.isArray(plugins))return subscriptionURLs(plugins);
  if(typeof config==='string'&&/^https?:\/\//i.test(config))return subscriptionURLs([config]);
 }else if(ext==='.xml'||/^</.test(clean)){
  if(/<!DOCTYPE|<!ENTITY/i.test(clean))throw Error('XML 包含不支持的外部实体');
  const tag=name=>clean.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>'))?.[1]?.trim();
  if(!/<minelink-source\b/.test(clean))throw Error('已识别为 XML，但不是受支持的 MineLink 音源配置');
  config={format:'minelink-source-v1',name:tag('name'),platforms:(tag('platforms')||'').split(',').map(item=>item.trim()),resolve:{url:tag('url')?.replace(/&amp;/g,'&'),result:{url:tag('url-path')||'url'}}};
 }
 if(config!==undefined){
  if(!config||config.format!=='minelink-source-v1'||!config.resolve?.url||!Array.isArray(config.platforms)||!config.platforms.length){
   throw Error('接口字段不兼容；支持 LX/MusicFree JS、订阅清单或 MineLink JSON/XML 配置');
  }
  if(config.platforms.some(name=>!['kg','wy','kw','tx','mg','qishui'].includes(name)))throw Error('配置中的歌曲平台无效');
  return {kind:'JSON',config};
 }
 if(script)return {kind:'script',code:clean};
 if(ext==='.txt'||!ext)throw Error('文本中未找到音源地址、配置或 LX/MusicFree 脚本');
 throw Error('此文件类型暂不支持；请选择 JS、JSON、TXT 或 XML 音源配置');
}

function rawSourceURL(value){
 const target=new URL(value);
 if(target.protocol==='https:'&&!target.username&&!target.password&&target.hostname==='github.com'){
  const match=target.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
  if(match)return new URL('/'+match.slice(1).join('/')+target.search,'https://raw.githubusercontent.com').href;
 }
 return target.href;
}
function scriptMetadata(code){
 const header=String(code).slice(0,4096).match(/^\s*\/\*[\s\S]*?\*\//)?.[0]||'';
 const tag=name=>text(header.match(new RegExp('@'+name+'[ \\t]+([^\\r\\n*]+)'))?.[1]);
 return {name:tag('name'),version:tag('version')};
}
function githubMirrorOrigin(url){
 const target=new URL(url);
 if(target.protocol!=='https:'||target.username||target.password||target.hostname!=='ghproxy.net'||!target.pathname.startsWith('/raw.githubusercontent.com/'))return null;
 return new URL(target.pathname.slice('/raw.githubusercontent.com'.length)+target.search,'https://raw.githubusercontent.com').href;
}
function diagnosticURL(value){
 const u=new URL(value);
 const pathname=['github.com','raw.githubusercontent.com'].includes(u.hostname)
  ?u.pathname.split('/').map(part=>part.length>32?'[已遮盖]':part).join('/')
  :u.pathname==='/'?'/':'/…';
 return u.origin+pathname+(u.search?'?[已遮盖]':'')+(u.hash?'#[已遮盖]':'');
}
export class CustomSources {
 constructor({db,root,dataRoot,browser,verifier,download=request}){
  Object.assign(this,{db,root,dataRoot,request:download});
  this.browser=browser||new SourceBrowser({root,dataRoot});
  this.verifier=verifier||new MusicdlDownloads({root,dataRoot});
  this.checking=new Set();
  this.refreshing=new Set();
  this.fetchingSources=new Set();
  this.remoteImports=new Set();
  this.backgroundTasks=new Set();
  this.jobs=new Map();
  this.lifetime=new AbortController();
  this.fetchSlot=slots(4);
  this.verifySlot=slots(4);
  db.exec('CREATE TABLE IF NOT EXISTS custom_sources(user_id TEXT NOT NULL,id TEXT NOT NULL,hash TEXT NOT NULL,payload TEXT NOT NULL,code TEXT NOT NULL,PRIMARY KEY(user_id,id),UNIQUE(user_id,hash)); CREATE TABLE IF NOT EXISTS custom_source_retired(user_id TEXT NOT NULL,id TEXT NOT NULL,hash TEXT NOT NULL,url_hash TEXT NOT NULL,removed INTEGER NOT NULL,PRIMARY KEY(user_id,id));');
  if(!db.prepare('PRAGMA table_info(custom_sources)').all().some(c=>c.name==='source_url'))db.exec("ALTER TABLE custom_sources ADD COLUMN source_url TEXT NOT NULL DEFAULT ''");
  for(const {user_id,id,payload} of db.prepare('SELECT user_id,id,payload FROM custom_sources').all()){
   try{
    const meta=JSON.parse(payload);
    if(meta.kind==='subscription'&&meta.childImporting===true)this.update(user_id,id,{childImporting:false,childImportInterrupted:true,message:'订阅已读取；上次子音源导入被中断，点击“重新检测”继续'});
    else if(meta.status==='checking'&&(meta.registered===true||meta.usable===true))this.update(user_id,id,{status:'ready',registered:true,usable:true,message:'音源已保存并可选择；上次音频检测未完成，可重新检测'});
    else if(meta.status==='checking')this.update(user_id,id,{status:'unreachable',registered:false,usable:false,message:'上次获取或初始化未完成，请重新检测'});
   }catch{}
  }
 }
 close(){this.lifetime.abort();this.browser.close();}
 trackBackground(work){
  const task=Promise.resolve(work);
  this.backgroundTasks.add(task);
  void task.finally(()=>this.backgroundTasks.delete(task)).catch(()=>{});
  return task;
 }
 startJob(uid,key,work){
  for(const [id,job] of this.jobs)if(job.completed&&Date.now()-job.completed>300000)this.jobs.delete(id);
  const pending=[...this.jobs.values()].filter(job=>job.uid===uid&&job.status==='running');
  const duplicate=pending.find(job=>job.key===key);
  if(duplicate)return {id:duplicate.id};
  if(pending.length>=3)throw Error('有音源正在处理，请稍后再试');
  const job={id:randomUUID(),uid,key,status:'running'};
  this.jobs.set(job.id,job);
  void Promise.resolve().then(work).then(result=>Object.assign(job,{status:'done',result}),error=>Object.assign(job,{status:'error',error:sourceFailure(error).message})).finally(()=>{job.completed=Date.now();});
  return {id:job.id};
 }
 job(uid,id){
  const job=this.jobs.get(id);
  if(!job||job.uid!==uid)throw Error('找不到音源任务，请重新操作');
  return {id,status:job.status,result:job.result,error:job.error,items:this.list(uid)};
 }
 list(uid){return this.db.prepare('SELECT payload FROM custom_sources WHERE user_id=? ORDER BY rowid DESC').all(uid).map(r=>JSON.parse(r.payload));}
 activity(){return{backgroundImports:this.backgroundTasks.size,fetches:this.fetchingSources.size,sourceUrls:this.remoteImports.size,checks:this.checking.size,refreshes:this.refreshing.size};}
 row(uid,id){const r=this.db.prepare('SELECT * FROM custom_sources WHERE user_id=? AND id=?').get(uid,id);if(!r)throw Error('找不到此音源，请重新导入');return{...r,meta:JSON.parse(r.payload)};}
 update(uid,id,patch){const row=this.row(uid,id),meta={...row.meta,...patch};this.db.prepare('UPDATE custom_sources SET payload=? WHERE user_id=? AND id=?').run(JSON.stringify(meta),uid,id);return meta;}
 supports(uid,id,track){try{const {meta}=this.row(uid,id);return usableSource(meta)&&(meta.kind==='MusicFree'?track.source===id:meta.platforms.includes(track.source))&&track.mediaKind!=='video';}catch{return false;}}
 engines(uid){return this.list(uid).filter(s=>s.kind!=='subscription').map(s=>({id:s.id,name:s.name,status:s.status,available:usableSource(s),platforms:s.platforms||[],kind:s.kind}));}
 identity(uid,hash,url=''){
  const urlHash=url?digest(url):'';
  const old=this.db.prepare("SELECT id FROM custom_source_retired WHERE user_id=? AND (hash=? OR (url_hash<>'' AND url_hash=?)) AND id NOT IN (SELECT id FROM custom_sources WHERE user_id=?) ORDER BY removed DESC LIMIT 1").get(uid,hash,urlHash,uid);
  return old?.id||'custom-'+randomUUID();
 }

 async import(uid,{filename,content},batch,remote){
  this.lifetime.signal.throwIfAborted();
  const top=!batch;
  batch??={seen:new Set(),notice:''};
  filename=text(filename||'地址导入.txt');
  if(typeof content!=='string'||Buffer.byteLength(content)>MAX_SOURCE_BYTES)throw Error('音源文件超过 9 MB 或没有可读内容');
  let parsed,error;
  try{parsed=parseConfig(content,filename);}catch(failure){error=failure;}
  if(parsed?.kind==='subscription'){
   const entries=parsed.entries||parsed.urls;
   if(entries.length>1){
    const before=new Set(this.list(uid).map(item=>item.id));
    const targetIds=new Set(entries.map(entry=>typeof entry==='string'?entry:entry?.url).filter(Boolean).map(input=>this.remoteRow(uid,input,rawSourceURL(input))?.id).filter(Boolean));
    const work=this.importURLs(uid,entries,batch,0);
    const items=this.list(uid).filter(item=>!before.has(item.id)||targetIds.has(item.id));
    this.trackBackground(work);
    return {items,notice:top?batch.notice:''};
   }
   const items=await this.importURLs(uid,entries,batch,0);
   return {items,notice:top?batch.notice:''};
  }
  const normalized=parsed?.kind==='script'?parsed.code:content;
  const hash=digest(normalized);
  const find=this.db.prepare('SELECT id FROM custom_sources WHERE user_id=? AND hash=?');
  const existing=find.get(uid,hash)||find.get(uid,digest(content));
  const origin=remote?this.remoteRow(uid,remote.input,remote.url):null;
  if(origin&&this.checking.has(origin.id))return {items:[{...this.row(uid,origin.id).meta,duplicate:true}]};
  if(existing){
   const {meta:current,source_url}=this.row(uid,existing.id);
   if(remote&&!source_url)this.db.prepare('UPDATE custom_sources SET source_url=? WHERE user_id=? AND id=?').run(remote.input,uid,existing.id);
   if(!error&&(remote?.refresh||!usableSource(current))&&!this.checking.has(existing.id)){
    this.update(uid,existing.id,{filename,...(remote&&{requestTrace:remote.trace})});
    return {items:[await this.verifyInstalled(uid,existing.id,{returnAfterRegister:!remote?.refresh})]};
   }
   if(remote&&current.status==='checking'&&usableSource(current)&&!remote.refresh){
    const ready=this.update(uid,existing.id,{status:'ready',registered:true,usable:true,message:'订阅条目与已加载音源相同，当前版本仍可选择',checked:Date.now(),requestTrace:remote.trace});
    return {items:[{...ready,duplicate:true}]};
   }
   if(remote&&origin&&origin.id!==existing.id&&this.row(uid,origin.id).meta.kind==='subscription')this.db.prepare('DELETE FROM custom_sources WHERE user_id=? AND id=?').run(uid,origin.id);
   return {items:[{...current,duplicate:true}]};
  }
  if(!origin&&this.list(uid).length>=100)throw Error('已达到100个音源，请先移除不用的音源');
  const id=origin?.id||this.identity(uid,hash,remote?.input);
  const metadata=parsed?.kind==='script'?scriptMetadata(normalized):{};
  const meta={id,name:remote?.name||metadata.name||filename,version:metadata.version,filename,hash,kind:parsed?.kind||'unknown',platforms:[],status:'checking',message:'脚本已保存，正在初始化…',created:Date.now(),...(remote&&{requestTrace:remote.trace})};
  if(origin)this.db.prepare('UPDATE custom_sources SET hash=?,payload=?,code=?,source_url=? WHERE user_id=? AND id=?').run(hash,JSON.stringify(meta),normalized,remote.input,uid,id);
  else this.db.prepare('INSERT INTO custom_sources(user_id,id,hash,payload,code,source_url) VALUES(?,?,?,?,?,?)').run(uid,id,hash,JSON.stringify(meta),normalized,remote?.input||'');
  if(error)return {items:[this.update(uid,id,sourceFailure(error,'format'))]};
  return {items:[await this.verifyInstalled(uid,id,{returnAfterRegister:true})]};
 }

 async importURLs(uid,entries,batch,depth){
  const tasks=[];
  for(const entry of entries){
   const input=typeof entry==='string'?entry:entry?.url;
   const displayName=typeof entry==='object'?text(entry?.name):'';
   if(typeof input!=='string')continue;
   const url=rawSourceURL(input);
   if(batch.seen.has(url))continue;
   if(batch.seen.size>=20||depth>=3){
    batch.notice='本次已达到 20 个地址或 3 层订阅的上限';
    break;
   }
   batch.seen.add(url);
   tasks.push(this.importURL(uid,input,url,batch,depth,displayName));
  }
  return (await Promise.all(tasks)).flat();
 }

 async importURL(uid,input,url,batch,depth,displayName=''){
   const trace={input:diagnosticURL(input),requests:[]};
    const key=uid+'\0'+url,started=performance.now();
    let stage='fetch',pendingId;
    if(this.remoteImports.has(key)){
     const current=this.remoteRow(uid,input,url);
     return current?[{...this.row(uid,current.id).meta,duplicate:true}]:[];
    }
    this.remoteImports.add(key);
   try{
     const current=this.remoteRow(uid,input,url);
     if(current&&!batch.refresh){
      const meta=this.row(uid,current.id).meta;
      if(usableSource(meta)||(meta.kind==='subscription'&&meta.status==='ready'))return [{...meta,duplicate:true}];
     }
     pendingId=this.ensureRemotePending(uid,input,url,trace).id;
     if(displayName)this.update(uid,pendingId,{name:displayName,filename:path.basename(new URL(url).pathname)||displayName});
     this.fetchingSources.add(pendingId);
    const fetchScript=async target=>{
     const attempt={requested:diagnosticURL(target),hops:[]};
     trace.requests.push(attempt);
     const reply=await this.fetchSlot(async()=>{
      this.lifetime.signal.throwIfAborted();
      const started=performance.now();
       const requestTimeout=AbortSignal.timeout(15000);
       try{return await this.request(target,{headers:{'Cache-Control':'no-cache'},onRoute:(next,via)=>attempt.hops.push({url:diagnosticURL(next),via})},AbortSignal.any([this.lifetime.signal,requestTimeout]),0,false,MAX_SOURCE_BYTES);}
       catch(error){
        const wasAborted=error?.name==='AbortError'||error?.code==='ABORT_ERR'||/\bABORT(?:_ERR|ED)\b|\baborted\b/i.test(String(error?.message||error));
        const failure=!this.lifetime.signal.aborted&&(requestTimeout.aborted||wasAborted)?Error('HTTP_TIMEOUT'):error;
        attempt.error=String(failure?.message||failure).match(/(?:HTTP(?:_| )\d{3}|HTTP_TIMEOUT|TIMEOUT|ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN|PROXY_HTTP_\d{3})/)?.[0]||'REQUEST_FAILED';
        throw failure;
       }
      finally{attempt.elapsedMs=elapsed(started);}
     });
     attempt.final=diagnosticURL(reply.url||target);
     attempt.status=reply.statusCode;
     if(reply.statusCode!==200)throw Error('HTTP '+reply.statusCode);
     return reply;
    };
    const canonical=githubMirrorOrigin(url);
    const response=await fetchScript(url).catch(error=>{
     if(!canonical||/429|RATE_LIMIT/.test(error.message))throw error;
     return fetchScript(canonical);
    });
    stage='format';
    const formatStart=performance.now();
    const filename=path.basename(new URL(response.url||url).pathname)||'远程音源';
    let parsed;
    try{parsed=parseConfig(response.text,filename);}finally{trace.formatMs=elapsed(formatStart);}
     trace.format=parsed.kind;
    stage='init';
     let found;
     if(parsed.kind==='subscription'){
      const entries=parsed.entries||parsed.urls;
      trace.childCount=entries.length;
      const root=this.remoteRow(uid,input,url);
      if(root&&this.row(uid,root.id).meta.kind==='subscription'){
       trace.totalMs=elapsed(started);
       const rootName=displayName||path.basename(new URL(response.url||url).pathname)||'在线音源订阅';
       const rootReady=this.update(uid,root.id,{name:rootName,kind:'subscription',registered:false,usable:false,status:'ready',childCount:entries.length,childImporting:true,message:'订阅已读取：子音源正在加载，成功项完成后即可选择',checked:Date.now(),requestTrace:trace});
       let childTask;
       childTask=this.importURLs(uid,entries,batch,depth+1).then(found=>{
        if(this.lifetime.signal.aborted)return;
        const current=this.remoteRow(uid,input,url);
        if(!current)return;
        const usable=found.filter(item=>item.status==='ready'||usableSource(item)).length;
        const pending=found.filter(item=>item.status==='checking'&&!item.registered).length;
        const failed=found.filter(item=>!item.duplicate&&item.status!=='ready'&&item.status!=='checking'&&!usableSource(item)).length;
        this.update(uid,current.id,{childImporting:false,message:'订阅已读取：'+usable+' 个可用，'+pending+' 个处理中，'+failed+' 个需处理；子音源可单独重新检测',checked:Date.now()});
       },error=>{
        if(!this.lifetime.signal.aborted){const current=this.remoteRow(uid,input,url);if(current)this.update(uid,current.id,{childImporting:false,childImportError:sourceFailure(error,'fetch').message,message:'订阅已读取：子音源导入中断，可重新检测'});}
       });
       this.trackBackground(childTask);
       found=[rootReady];
      }else found=[];
     }else{
      found=(await this.import(uid,{filename,content:response.text},batch,{input,url,trace,name:displayName,refresh:batch.refresh===url})).items;
     trace.totalMs=elapsed(started);
     if(found[0]?.id&&this.db.prepare('SELECT 1 FROM custom_sources WHERE user_id=? AND id=?').get(uid,found[0].id)){
      const duplicate=found[0].duplicate===true;
      found[0]=this.update(uid,found[0].id,{requestTrace:trace});
      if(duplicate)found[0].duplicate=true;
     }
     }
     trace.totalMs=elapsed(started);
    return found;
   }catch(error){
    if(this.lifetime.signal.aborted)return [];
     trace.totalMs=elapsed(started);
     trace.failedStage=stage;
     if(!pendingId){
      const host=new URL(url).hostname;
      return [{id:null,name:'音源地址 · '+host,kind:'subscription',requestTrace:trace,...sourceFailure(error,stage)}];
     }
     return [this.storeFailure(uid,input,url,error,stage,trace)];
    }finally{
     if(pendingId)this.fetchingSources.delete(pendingId);
     this.remoteImports.delete(key);
   }
 }

 remoteRow(uid,input,url){
  const lookup=this.db.prepare('SELECT id FROM custom_sources WHERE user_id=? AND hash=? AND code=?');
  return this.db.prepare('SELECT id FROM custom_sources WHERE user_id=? AND source_url=?').get(uid,input)
   ||lookup.get(uid,digest(input),input)||lookup.get(uid,digest(url),url);
 }

 ensureRemotePending(uid,input,url,requestTrace){
  const existing=this.remoteRow(uid,input,url);
  if(existing){
   const row=this.row(uid,existing.id);
   if(!row.source_url)this.db.prepare('UPDATE custom_sources SET source_url=? WHERE user_id=? AND id=?').run(input,uid,existing.id);
   return this.update(uid,existing.id,{status:'checking',registered:usableSource(row.meta),usable:usableSource(row.meta),message:'正在获取订阅或脚本…',requestTrace});
  }
  if(this.list(uid).length>=100)throw Error('已达到100个音源，请先移除不用的音源');
  const hash=digest(input),id=this.identity(uid,hash,input),host=new URL(url).hostname;
  const meta={id,name:'音源地址 · '+host,filename:'音源地址',hash,kind:'subscription',platforms:[],registered:false,usable:false,status:'checking',message:'正在获取订阅或脚本…',created:Date.now(),requestTrace};
  this.db.prepare('INSERT INTO custom_sources(user_id,id,hash,payload,code,source_url) VALUES(?,?,?,?,?,?)').run(uid,id,hash,JSON.stringify(meta),input,input);
  return meta;
 }

 storeFailure(uid,input,url,error,stage,requestTrace){
  const failure={...sourceFailure(error,stage),requestTrace,checked:Date.now()};
  const existing=this.remoteRow(uid,input,url);
  if(existing){
   const row=this.row(uid,existing.id);
   if(row.meta.kind!=='subscription')return this.update(uid,existing.id,failure);
   const hash=digest(input);
   this.db.prepare('UPDATE custom_sources SET code=?,hash=?,source_url=? WHERE user_id=? AND id=?').run(input,hash,input,uid,existing.id);
   return this.update(uid,existing.id,{...failure,hash});
  }
  if(this.list(uid).length>=100)throw Error('已达到100个音源，请先移除不用的音源');
  const hash=digest(input),id=this.identity(uid,hash,input);
  const host=new URL(url).hostname;
  const meta={id,name:'音源地址 · '+host,filename:'音源地址',hash,kind:'subscription',platforms:[],created:Date.now(),...failure};
  this.db.prepare('INSERT INTO custom_sources(user_id,id,hash,payload,code,source_url) VALUES(?,?,?,?,?,?)').run(uid,id,hash,JSON.stringify(meta),input,input);
  return meta;
 }
 async check(uid,id){
  const retry=this.row(uid,id);
  if(this.checking.has(id)||this.refreshing.has(id))return retry.meta;
  const address=retry.source_url||(retry.meta.kind==='subscription'&&/^https?:\/\/\S+$/i.test(retry.code)?retry.code:'');
  if(address){
   this.refreshing.add(id);
   this.update(uid,id,{status:'checking',registered:usableSource(retry.meta),usable:usableSource(retry.meta),message:'正在重新获取订阅或脚本…'});
   try{
    const items=await this.importURLs(uid,[address],{seen:new Set(),notice:'',refresh:rawSourceURL(address)},0);
    this.lifetime.signal.throwIfAborted();
    return items.find(item=>item.status==='ready')||items[0]||this.update(uid,id,sourceFailure(Error('订阅未提供可检测的音源地址'),'format'));
   }
   catch(error){if(this.lifetime.signal.aborted)throw error;return this.update(uid,id,sourceFailure(error,'fetch'));}
   finally{this.refreshing.delete(id);}
  }
  return this.verifyInstalled(uid,id);
 }
 async verifyInstalled(uid,id,{returnAfterRegister=false}={}){
  const row=this.row(uid,id);
  if(this.checking.has(id))return row.meta;
  this.checking.add(id);
  let registered;
  const becameRegistered=new Promise(resolve=>{registered=resolve;});
  const task=this.verifySlot(()=>this.testInstalled(uid,id,row,{onRegistered:registered})).finally(()=>this.checking.delete(id));
  if(!returnAfterRegister)return task;
  const outcome=await Promise.race([
   becameRegistered.then(()=>({registered:true})),
   task.then(value=>({finished:true,value}),error=>({finished:true,error})),
  ]);
  if(outcome.registered)return this.row(uid,id).meta;
  if(outcome.error)throw outcome.error;
  return outcome.value;
 }
 async testInstalled(uid,id,row,{onRegistered}={}){
  this.lifetime.signal.throwIfAborted();
  const signal=AbortSignal.any([this.lifetime.signal,AbortSignal.timeout(120000)]);
  const started=performance.now(),timings={},networkTrace=[];
  const wasUsable=usableSource(row.meta);
  this.update(uid,id,{status:'checking',registered:wasUsable,usable:wasUsable,message:'正在加载音源…',test:null});
  let stage='format',stageStart=started,registered=false;
  const setStage=next=>{
   timings[stage]=(timings[stage]||0)+elapsed(stageStart);
   stage=next;stageStart=performance.now();
  };
  const logNetwork=event=>{
   const safeURL=value=>{try{return diagnosticURL(value);}catch{return '[无效地址]';}};
   networkTrace.push({requested:safeURL(event.requested),...(event.final&&{final:safeURL(event.final)}),route:event.hops?.at(-1)?.via||'',hops:(event.hops||[]).map(hop=>({url:safeURL(hop.url),via:hop.via})),...(Number.isFinite(event.status)&&{status:event.status}),elapsedMs:Math.max(0,Number(event.elapsedMs)||0),...(event.error&&{error:event.error})});
   if(networkTrace.length>40)networkTrace.shift();
  };
  try{
   const parsed=parseConfig(row.code,row.meta.filename);
   if(!['script','JSON'].includes(parsed.kind))throw Error('订阅地址不可直接作为歌曲解析音源，请重新导入清单');
   setStage('init');
   const validate=async(state,call)=>{
    const platforms=state.kind==='MusicFree'?[id]:Object.keys(state.sources||{}).filter(k=>state.sources[k]?.actions?.includes('musicUrl'));
    const name=row.meta.name&&row.meta.name!==row.meta.filename?row.meta.name:text(state.name)||row.meta.filename;
    this.update(uid,id,{kind:state.kind,name,version:text(state.version),platforms,sources:state.sources||{}});
    if(state.kind==='MusicFree'&&!state.hasMedia)throw Error('此插件缺少 MusicFree getMediaSource 方法，只能提供目录或歌词');
    if(state.kind==='MusicFree'&&!state.hasSearch)throw Error('此插件缺少 MusicFree search 方法，无法从在线音乐选歌');
    if(state.variables?.length)throw Error('此插件需要配置自己的服务器或登录授权，当前没有配置');
    if(!platforms.length)throw Error('音源没有注册 musicUrl 接口');
    registered=true;
    setStage('resolve');
    this.update(uid,id,{status:'checking',registered:true,usable:true,registeredMs:elapsed(started),message:'已导入，可选择；正在验证实际音频…'});
    onRegistered?.();
    let tracks;
    if(state.kind==='MusicFree'){
     tracks=[];
     for(const query of ['暗里着迷','Hello']){
      const songs=await this.search(uid,id,query,1,signal,true,call);
      if(songs.length){tracks=songs.slice(0,2);break;}
     }
    }else tracks=platforms.filter(s=>catalogs[s]).map(s=>({...catalogs[s],source:s})).slice(0,3);
    if(parsed.config?.testTrack)tracks=[parsed.config.testTrack];
    if(!tracks.length)throw Error('没有可用于实际验证的歌曲；此接口未通过下载检查');
    let lastError;
    for(const track of tracks){
     try{
      if(stage!=='resolve')setStage('resolve');
      const declared=state.sources?.[track.source]?.qualitys||[];
      const quality=declared.includes('128k')?'128k':declared[0]||'128k';
      const resolved=await this.resolve(uid,id,track,quality,{signal,checking:true,call});
      setStage('media');
      const audio=await this.probe(resolved,track,signal);
      setStage('done');
      return {title:track.title,source:track.source,duration:audio.actualDuration,format:audio.actualFormat,bytes:audio.bytes};
     }catch(error){lastError=error;if(signal.aborted||/429|RATE_LIMIT|卡密|密钥/.test(error.message))break;}
    }
    throw lastError||Error('未获得可用音频');
   };
   let result;
   if(parsed.kind==='JSON')result=await validate({kind:'JSON',name:parsed.config.name||row.meta.filename,sources:Object.fromEntries(parsed.config.platforms.map(s=>[s,{actions:['musicUrl'],qualitys:['128k']}]))});
   else if(this.browser.withPlugin)result=await this.browser.withPlugin(row.code,signal,validate,logNetwork);
   else result=await validate(await this.browser.run(row.code,'init',{},signal));
   if(this.lifetime.signal.aborted)throw this.lifetime.signal.reason;
   return this.update(uid,id,{status:'ready',registered:true,usable:true,message:'可用：已实际获取音频并验证时长，测试文件已删除',checked:Date.now(),timings:{...timings,total:elapsed(started)},networkTrace,test:result});
  }catch(error){
   if(this.lifetime.signal.aborted)throw error;
   const failure=sourceFailure(error,stage);
   setStage('done');
   return this.update(uid,id,{...failure,registered:registered||wasUsable,usable:registered||wasUsable,checked:Date.now(),timings:{...timings,total:elapsed(started)},networkTrace});
  }
 }
 async search(uid,id,query,page=1,signal,checking=false,call){const row=this.row(uid,id);if(!checking&&!usableSource(row.meta))throw Error(row.meta.message);if(row.meta.kind!=='MusicFree')throw Error('请使用该平台的歌曲搜索');const args={query:String(query).slice(0,80),page};const result=await (call?call('search',args):this.browser.run(row.code,'search',args,signal));const songs=Array.isArray(result)?result:result?.data||result?.musicList||[];return songs.slice(0,20).filter(t=>t&&t.id!=null).map(t=>({source:id,rid:String(t.id),title:text(t.title||t.name),artist:text(t.artist||t.singer),album:text(t.album),image:t.artwork||'',duration:Number(t.duration)>10000?Number(t.duration)/1000:Number(t.duration)||0,pluginSong:t}));}
 choices(uid,id,track){const row=this.row(uid,id);if(!this.supports(uid,id,track))return{choices:[],notice:!usableSource(row.meta)?row.meta.message:'此音源不支持当前歌曲平台；请在对应平台搜索歌曲'};const declared=row.meta.kind==='MusicFree'?['standard']:(row.meta.sources?.[track.source]?.qualitys||[]);if(!declared.length)return{choices:[],notice:row.meta.name+' 没有声明这个平台的音质档位；为避免虚假档位不回退到 128k，请换用已验证的下载工具'};const levels=declared.filter(s=>/^[a-z0-9_]{1,24}$/.test(s));levels.sort((a,b)=>(qualityRank.includes(b)?qualityRank.indexOf(b):-1)-(qualityRank.includes(a)?qualityRank.indexOf(a):-1));const choices=levels.map(level=>({level,label:qualityLabel[level]||level,format:levelFormat(level)}));return{choices,formats:['auto'],notice:row.meta.name+'：'+choices.map(c=>c.label).join(' / ')+'；文件格式随档位联动，实际格式以 FFprobe 校验为准。'};}
 async resolve(uid,id,track,quality='128k',{signal,checking=false,call}={}){
  const row=this.row(uid,id);if(!checking&&!this.supports(uid,id,track))throw Error(usableSource(row.meta)?'此音源不支持当前歌曲平台':row.meta.message);
  let result;if(row.meta.kind==='JSON'){const config=parseConfig(row.code,row.meta.filename).config,options=replaceTemplate(config.resolve,track,quality);const r=await request(options.url,{method:options.method||'GET',headers:options.headers,body:options.body},signal);if(r.statusCode!==200)throw Error('HTTP '+r.statusCode);const data=JSON.parse(r.text);result={url:lookup(data,config.resolve.result?.url),format:config.resolve.result?.format?lookup(data,config.resolve.result.format):undefined};}
  else{
   const args=row.meta.kind==='MusicFree'?{song:track.pluginSong,quality:['low','standard','high','super'].includes(quality)?quality:'standard'}:{source:track.source,quality,musicInfo:lxMusicInfo(track)};
   result=await (call?call('resolve',args):this.browser.run(row.code,'resolve',args,signal));
  }
  if(typeof result==='string')result={url:result};if(!result?.url)throw Error('接口未返回音频地址');const url=new URL(result.url);if(!['http:','https:'].includes(url.protocol))throw Error('接口返回了无效音频地址');const format=String(result.format||path.extname(url.pathname).slice(1)||'mp3').toLowerCase();
  return{url:url.href,headers:result.headers||{},format:['mp3','flac','m4a','mp4','aac','ogg','opus','wav'].includes(format)?format:'mp3',catalogDuration:Number(track.catalogDuration||track.duration)||0,provider:'custom',engineName:row.meta.name};
 }
 async fetchMedia(url,options={}){const r=await request(url,options,options.signal,0,true);return new Response(Readable.toWeb(r),{status:r.statusCode,headers:Object.fromEntries(Object.entries(r.headers).filter(([,v])=>typeof v==='string'))});}
 async verify(file,track,resolved,options){try{return await this.verifier.verify(file,track,resolved,options);}catch(e){throw Error(e.message.replace(/musicdl/g,'音源'));}}
 async probe(resolved,track,signal){const base=path.join(this.dataRoot,'custom-source-tests');await mkdir(base,{recursive:true});const dir=await mkdtemp(path.join(base,'test-')),file=path.join(dir,'audio.part');let bytes=0;try{const response=await this.fetchMedia(resolved.url,{headers:resolved.headers,signal});if(!response.ok)throw Error('HTTP '+response.status);if(/html|json|text\//i.test(response.headers.get('content-type')||'')){await response.body.cancel();throw Error('接口返回文本或网页，不是音频');}await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,e,cb){bytes+=chunk.length;bytes>80*1024*1024?cb(Error('测试音频超过80 MB')):cb(null,chunk);}}),createWriteStream(file,{flags:'wx'}),{signal});return{...await this.verify(file,track,resolved,{signal}),bytes};}finally{await unlink(file).catch(()=>{});await rm(dir,{recursive:true,force:true}).catch(()=>{});}}
 remove(uid,id){
  const row=this.row(uid,id);
   if(this.checking.has(id)||this.refreshing.has(id)||this.fetchingSources.has(id))throw Error('此音源正在检测，请检测结束后移除');
  this.db.exec('BEGIN');
  try{
   this.db.prepare('INSERT OR REPLACE INTO custom_source_retired VALUES(?,?,?,?,?)').run(uid,id,row.hash,row.source_url?digest(row.source_url):'',Date.now());
   this.db.prepare('DELETE FROM custom_sources WHERE user_id=? AND id=?').run(uid,id);
   this.db.prepare('DELETE FROM custom_source_retired WHERE user_id=? AND id NOT IN (SELECT id FROM custom_source_retired WHERE user_id=? ORDER BY removed DESC LIMIT 100)').run(uid,uid);
   this.db.exec('COMMIT');
  }catch(error){this.db.exec('ROLLBACK');throw error;}
 }
}
