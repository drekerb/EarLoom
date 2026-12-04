import path from 'node:path';
const mime={mjs:'text/javascript; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',woff2:'font/woff2',png:'image/png',svg:'image/svg+xml',jpg:'image/jpeg',webp:'image/webp'};
export function focusAsset(publicRoot,requestPath){
 if(!requestPath.startsWith('/folia-full/'))return null;
 const relative=requestPath.slice('/folia-full/'.length);
 if(relative.length>220||!/^[a-zA-Z0-9_./-]+$/.test(relative)||relative.split('/').some(x=>!x||x==='.'||x==='..'||x.startsWith('.')))return null;
 const ext=relative.split('.').pop();
 const type=relative==='nebbia-strokes.json'?'application/json; charset=utf-8':mime[ext];
 if(!type)return null;
 const base=path.resolve(publicRoot,'folia-full'),file=path.resolve(base,relative);
 if(!file.startsWith(base+path.sep))return null;return {file,type};
}
export function embeddedFocusUrl(value){
 let url;try{url=new URL(value);}catch{throw Object.assign(new Error('请输入完整的 HTTPS 网页地址'),{status:400});}
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password||/^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[|.*\.local$)/i.test(url.hostname))throw Object.assign(new Error('嵌入背景只支持公开 HTTP 或 HTTPS 网页'),{status:400});
 const escaped=url.href.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 return {origin:url.origin,html:'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/focus-embedded.css"></head><body><iframe title="嵌入背景" sandbox="allow-scripts" referrerpolicy="no-referrer" src="'+escaped+'"></iframe></body></html>'};
}
