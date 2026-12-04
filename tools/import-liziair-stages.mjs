import {readFile,writeFile,copyFile,mkdir,readdir,stat} from 'node:fs/promises';
import path from 'node:path';

const [source,metadata,assets]=process.argv.slice(2);
if(!source||!metadata||!assets)throw Error('Usage: node tools/import-liziair-stages.mjs <stages> <app.js> <assets>');
const target=path.resolve('public/liziair-stages');
const upstream=await readFile(metadata,'utf8');
const release=upstream.match(/const STAGE_RELEASE_ORDER = \[([\s\S]*?)\];/)?.[1]||'';
const order=[...release.matchAll(/'(\d{3})'/g)].map(([,id])=>id);
const available=new Set(await readdir(source));
const files=new Set(['runtime.js']);
const entries=[];
const byId=new Map();
for(const [,id,name,file] of upstream.matchAll(/\{\s*id: '(\d{3})', name: '([^']+)',[^\n]*?url: 'stages\/([\w-]+\.html)(?:\?[^']+)?'/g)){
 byId.set(id,{id,name,file});
}
const declared=[...order.slice(0,2),...order.slice(2).reverse()];
for(const id of declared){
 const stage=byId.get(id);
 if(!stage||!available.has(stage.file)){console.log('Missing upstream stage:',id,stage?.file);continue;}
 const {file,name}=stage;
 let html=await readFile(path.join(source,file),'utf8');
 let index=0;
 const chunks=[];
 html=html.replace(/<script(\b[^>]*?)>([\s\S]*?)<\/script\s*>/gi,(full,attr,content)=>{
  if(/\bsrc\s*=/.test(attr))return full;
  const name=file.slice(0,-5)+(++index===1?'':'-part'+index)+'.js';
  chunks.push([name,content]);
  return '<script'+attr+' src="'+name+'"></script>';
 });
 html=html.replace(/(<head\b[^>]*>)/i,'$1\n<script src="runtime.js"></script>');
 // Some stages load assets dynamically after the initial ready message.
 html=html.replace(/@font-face\s*\{[^}]*assets\/fonts\/ZCOOLKuaiLe-Regular\.woff2[^}]*\}/g,'');
 for(const [,asset] of [html,...chunks.map(([,content])=>content)].join('\n').matchAll(/["'](?:\.\.?\/)?assets\/([a-z\d/_.-]+\.(?:woff2|js|png))["']/gi)){
  if(!/^(?:fonts\/)?[a-z\d][\w.-]*\.(?:woff2|js|png)$/i.test(asset))continue;
  const relative='assets/'+asset;
  if(files.has(relative))continue;
  if(!(await stat(path.join(assets,asset)).catch(()=>null))?.isFile())throw Error('Missing stage asset '+asset);
  await mkdir(path.dirname(path.join(target,relative)),{recursive:true});
  await copyFile(path.join(assets,asset),path.join(target,relative));
  files.add(relative);
 }
 await writeFile(path.join(target,file),html);
 files.add(file);
 for(const [name,content] of chunks){await writeFile(path.join(target,name),content);files.add(name);}
 entries.push({id,name,file});
}
const manifest={stages:entries,files:[...files].sort()};
await writeFile(path.join(target,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('Stages:',entries.length,'Files:',files.size);
