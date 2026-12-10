// 下载接口登录态配置：data/download-interfaces.json。
// 仅服务于「网易云下载接口 / 酷狗下载接口」两个独立音源，不影响 kg/wy 既有分支与引擎。
// 优先级：用户在账号中心手填的 Cookie > Electron 已登录平台 cookie（globalThis.minelinkProviderCookie）。
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';

const FILE='download-interfaces.json';

export function interfaceAuthPath(dataRoot){return path.join(dataRoot,FILE);}

export async function readInterfaceAuth(dataRoot){
  const empty={neteaseCookie:'',kugouCookie:'',updatedAt:null};
  try{
    const raw=await readFile(interfaceAuthPath(dataRoot),'utf8');
    const parsed=JSON.parse(raw)||{};
    return {
      neteaseCookie:String(parsed.neteaseCookie||''),
      kugouCookie:String(parsed.kugouCookie||''),
      updatedAt:Number(parsed.updatedAt)||null,
    };
  }catch{return empty;}
}

// patch 中 undefined 表示保留旧值；空串表示清除；写入后刷新 updatedAt。
export async function writeInterfaceAuth(dataRoot,patch={}){
  const current=await readInterfaceAuth(dataRoot);
  const next={
    neteaseCookie:patch.neteaseCookie===undefined?current.neteaseCookie:String(patch.neteaseCookie||'').trim(),
    kugouCookie:patch.kugouCookie===undefined?current.kugouCookie:String(patch.kugouCookie||'').trim(),
    updatedAt:Date.now(),
  };
  await mkdir(dataRoot,{recursive:true});
  await writeFile(interfaceAuthPath(dataRoot),JSON.stringify(next,null,2),{flag:'w'});
  return next;
}

// 解析某个平台实际请求要带的 Cookie：手填优先，其次 Electron 已登录 cookie，都没有则匿名（空串）。
export async function resolveInterfaceCookie(platform,stored={}){
  const key=platform==='wy'?'neteaseCookie':platform==='kg'?'kugouCookie':'';
  const manual=String(stored?.[key]||'');
  if(manual)return manual;
  try{
    const electron=await globalThis.minelinkProviderCookie?.(platform);
    return typeof electron==='string'?electron:'';
  }catch{return '';}
}
