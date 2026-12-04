import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {defaults,cleanPreferences,mergePreferences} from '../public/preferences-model.mjs';

export class PreferenceStore{
 constructor(root,base=defaults){
  this.file=path.join(root,'player-preferences.json');
  this.defaultsFile=path.join(root,'player-defaults.json');
  this.factory=cleanPreferences(base);
  this.defaults=structuredClone(this.factory);
  this.value=structuredClone(this.defaults);
  this.pending=Promise.resolve();
 }
 async load(){
  try{this.defaults=mergePreferences(this.defaults,JSON.parse(await readFile(this.defaultsFile,'utf8')));}catch{}
  this.value=structuredClone(this.defaults);
  try{
   const saved=JSON.parse(await readFile(this.file,'utf8'));
   if(!saved.localKeys)saved.hotkeys={...this.defaults.hotkeys};
   if(saved.taskbarLyrics?.offset!==undefined&&saved.taskbarLyrics.embeddedOffset===undefined)saved.taskbarLyrics.embeddedOffset=saved.taskbarLyrics.offset;
   if(saved.taskbarLyrics?.floatingTop===true&&saved.taskbarLyrics.floatingLayer===undefined)saved.taskbarLyrics.floatingLayer='fullscreen';
   this.value=mergePreferences(this.value,saved);
  }catch{}
  return this.value;
 }
 async write(file,value){
  await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file+'.tmp',JSON.stringify(value,null,2));
  await rename(file+'.tmp',file);
 }
 enqueue(fn){
  const task=this.pending.then(fn);
  this.pending=task.catch(()=>{});
  return task;
 }
 async reset(section,{factory=false}={}){
  if(!Object.hasOwn(defaults,section))throw Object.assign(new Error('无效的默认设置范围'),{status:400});
  return this.updateCurrent(()=>({[section]:(factory?this.factory:this.defaults)[section]}));
 }
 async saveDefaults(){
  return this.enqueue(async()=>{
   const snapshot=structuredClone(this.value);
   await this.write(this.defaultsFile,snapshot);
   this.defaults=snapshot;
   return this.value;
  });
 }
 update(patch){return this.updateCurrent(()=>patch);}
 updateCurrent(patch){
  return this.enqueue(async()=>{
   const value=mergePreferences(this.value,patch());
   await this.write(this.file,value);
   this.value=value;
   return value;
  });
 }
}
