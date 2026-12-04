const {BrowserWindow,session}=require('electron');
const {createHash}=require('node:crypto');
const fs=require('node:fs/promises'),path=require('node:path');
module.exports=function appleAuthorization(storage,parent){
 const windows=new Map();
 function profile(uid){return session.fromPartition('persist:minelink-apple-'+createHash('sha256').update(uid).digest('hex').slice(0,24));}
 async function file(uid){const dir=path.join(storage,'apple-music',createHash('sha256').update(uid).digest('hex'));await fs.mkdir(dir,{recursive:true});return path.join(dir,'cookies.txt');}
 return async(uid,action,region='cn')=>{
  if(action==='open'){
   const old=windows.get(uid);if(old&&!old.isDestroyed()){old.show();old.focus();return {pending:true};}
   const win=new BrowserWindow({title:'Apple Music 登录 · 完成后返回播放器确认授权',width:1040,height:800,parent:parent()||undefined,webPreferences:{session:profile(uid),sandbox:true,contextIsolation:true,nodeIntegration:false}});
   const allowed=value=>{try{const u=new URL(value);return u.protocol==='https:'&&(u.hostname==='apple.com'||u.hostname.endsWith('.apple.com'));}catch{return false;}};
   win.webContents.setWindowOpenHandler(({url})=>{if(allowed(url))void win.loadURL(url);return {action:'deny'};});
   win.webContents.on('will-navigate',(e,url)=>{if(!allowed(url))e.preventDefault();});
   win.webContents.session.setPermissionRequestHandler((c,p,cb)=>cb(false));
   windows.set(uid,win);win.on('closed',()=>windows.delete(uid));await win.loadURL('https://music.apple.com/'+region+'/new');return {pending:true};
  }
  if(action==='complete'){
   const cookies=(await profile(uid).cookies.get({})).filter(c=>/(^|\.)apple\.com$/.test(c.domain.replace(/^\./,'')));
   if(!cookies.some(c=>c.name==='media-user-token'&&c.value&&(!c.expirationDate||c.expirationDate>Date.now()/1000)))throw Error('尚未检测到 Apple Music 登录，请在授权窗口完成登录后再确认');
   const lines=['# Netscape HTTP Cookie File',...cookies.map(c=>[c.domain,c.domain.startsWith('.')?'TRUE':'FALSE',c.path||'/',c.secure?'TRUE':'FALSE',Math.floor(c.expirationDate||0),c.name,c.value].join('\t'))];
   await fs.writeFile(await file(uid),lines.join('\n')+'\n',{mode:0o600});windows.get(uid)?.close();return {authorized:true};
  }
  if(action==='logout'){windows.get(uid)?.close();await profile(uid).clearStorageData();await fs.unlink(await file(uid)).catch(e=>{if(e.code!=='ENOENT')throw e;});return {authorized:false};}
  throw Error('授权操作无效');
 };
};
