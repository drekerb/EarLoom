import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {lookup} from 'node:dns/promises';

const STATUS=['ok','degraded','disabled'];
export const healthLabel={ok:'可用 · 已验证',degraded:'降级（最近失败）',disabled:'已停用（服务器下线或接口变更）'};

export class SourceHealth{
 constructor({dataRoot}){this.file=path.join(dataRoot,'source-health.json');this.cache=null;this.probing=new Map();}
 async load(){
  if(this.cache)return this.cache;
  try{this.cache=JSON.parse(await readFile(this.file,'utf8'));}catch{this.cache={};}
  return this.cache;
 }
 async save(){await mkdir(path.dirname(this.file),{recursive:true});await writeFile(this.file,JSON.stringify(this.cache,null,2),'utf8');}
 async get(id){return (await this.load())[id]||null;}
 peek(id){return (this.cache||{})[id]||null;}
 async set(id,patch){const all=await this.load();all[id]={...(all[id]||{}),...patch,checked:Date.now()};await this.save();return all[id];}
 async noteFresh(id,ok,reason){return ok?this.noteSuccess(id):this.noteFailure(id,reason||'未知失败');}
 async noteSuccess(id){const row=await this.get(id);if(!row||row.status!=='ok'||row.failures)return this.set(id,{status:'ok',reason:'最近一次下载成功',failures:0});}
 async noteFailure(id,reason){
  const row=await this.get(id)||{failures:0};
  const failures=(row.failures||0)+1;
  const permanent=/ENOTFOUND|getaddrinfo|DNS/i.test(reason||'');
  const disabled=permanent||failures>=2;
  return this.set(id,{status:disabled?'disabled':'degraded',reason:classify(reason),failures,lastFailure:Date.now()});
 }
 async probeHost(id,hostname){
  if(!hostname)return null;
  const running=this.probing.get(id);if(running)return running;
  const task=(async()=>{
   try{await lookup(hostname,{all:false});const row=await this.get(id);
    if(row?.status==='disabled'&&/DNS|ENOTFOUND|getaddrinfo/i.test(row.reason||''))return this.set(id,{status:'ok',reason:'域名已恢复解析',failures:0});
    return row;
   }catch(error){return this.set(id,{status:'disabled',reason:'域名无法解析（DNS 失效）：'+hostname,failures:99});}
   finally{this.probing.delete(id);}
  })();
  this.probing.set(id,task);
  return task;
 }
}
export function classify(message){
 const text=String(message||'');
 if(/ENOTFOUND|getaddrinfo|EAI_AGAIN|DNS/i.test(text))return '域名无法解析（服务器已下线）';
 if(/ECONNREFUSED|ETIMEDOUT|ECONNRESET|socket|network|超时/i.test(text))return '网络不可达或超时';
 if(/已停止支持|APP_UPGRADE_REQUIRED|接口变更/i.test(text))return '接口已变更/停服';
 if(/未返回|空地址|no_audio_url|没有提供|没有取得/i.test(text))return '音源返回空地址';
 if(/登录|授权|凭证|会员/i.test(text))return '需要登录/凭证';
 if(/试听|preview/i.test(text))return '平台仅提供试听';
 return '未知失败';
}
export const suggest={disabled:'改用「原下载工具」「musicdl」或已验证的自定义音源',degraded:'可再试一次；继续失败会自动停用',ok:''};
