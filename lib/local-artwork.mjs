import path from 'node:path';
import {readdir,stat} from 'node:fs/promises';
import {readTags} from './tags.mjs';
import {audioTypes} from './local-audio.mjs';
import {sameAudio} from './local-lyrics.mjs';
import {picture} from './artwork-decoder.mjs';

import {coverFile} from '../public/companions.mjs';
const generic=/^(cover|folder|front|封面)$/i;
const normalize=value=>String(value||'').normalize('NFKC').trim().toLowerCase();
const stem=file=>path.basename(file,path.extname(file));
const fileInfo=file=>stat(file).then(s=>s.isFile()?s:null).catch(()=>null);
const stamp=value=>value&&[value.size,value.mtimeMs,value.ctimeMs].join(':');

export function localArtwork({db,cache,source,downloadFolder,onlineCover=async()=>null,read=readTags,now=Date.now}){
 const get=db.prepare('SELECT * FROM tracks WHERE id=? AND user_id=?');
 const find=db.prepare('SELECT * FROM local_artwork WHERE track_id=?');
 const put=db.prepare('INSERT INTO local_artwork VALUES(?,?,?,?) ON CONFLICT(track_id) DO UPDATE SET fingerprint=excluded.fingerprint,source=excluded.source,detail=excluded.detail');
 const update=db.prepare("UPDATE tracks SET cover=? WHERE id=? AND cover=? AND cover_origin<>'manual'");
 const pending=new Map(),checks=new Map(),validated=new Map();
 const saved=track=>find.get(track.id);
 function resolve(track,options={}){
  if(track.online||track.cover_origin==='manual')return Promise.resolve({track,status:'manual'});
  if(pending.has(track.id)){
   const current=pending.get(track.id);
   return options.retry?current.then(()=>resolve(get.get(track.id,track.user_id)||track,options)):current;
  }
  if(!options.retry&&!options.metadata&&now()-(checks.get(track.id)||0)<1500)
   return Promise.resolve({track:get.get(track.id,track.user_id)||track,status:saved(track)?.source||'pending'});
  const job=inspect(track,options).finally(()=>{
   pending.delete(track.id);checks.set(track.id,now());
   if(checks.size>1000)checks.delete(checks.keys().next().value);
  });
  pending.set(track.id,job);
  return job;
 }
 async function nearby(folder){
  const info=await stat(folder).catch(()=>null);
  if(!info?.isDirectory())return [];
  // Directory timestamps are not reliable on every Windows file system. Re-list
  // on each scheduled artwork check so a sidecar added after import is discovered.
  return (await readdir(folder,{withFileTypes:true}).catch(()=>[])).filter(e=>e.isFile()).map(e=>e.name);
 }
 async function paired(track,file){
  const folder=path.dirname(file),names=await nearby(folder);
  const images=names.filter(n=>coverFile.test(n));
  const exact=images.filter(n=>normalize(stem(n))===normalize(stem(file)));
  if(exact.length)return {files:exact.map(n=>path.join(folder,n)),status:'track-sidecar'};
  const fronts=images.filter(n=>generic.test(stem(n)));
  if(!fronts.length)return {files:[],status:'no-sidecar'};
  const audio=names.filter(n=>Object.hasOwn(audioTypes,path.extname(n).toLowerCase()));
  const title=normalize(track.album),artist=normalize(track.artist);
  if(!title||!artist||audio.length>24||!audio.length)return {files:[],status:'ambiguous-folder'};
  for(const item of audio){
   const tagged=await read(path.join(folder,item),'tags').catch(()=>null);
   if(!tagged||normalize(tagged.album)!==title||normalize(tagged.artist)!==artist)return {files:[],status:'ambiguous-folder'};
  }
  return {files:fronts.map(n=>path.join(folder,n)),status:'album-sidecar'};
 }
 async function inspect(track,{retry=false,metadata:provided,sourcePath}={}){
  const previous=saved(track);
  const actual=await source(track).catch(()=>null);
  const file=actual?.file;
  const roots=[sourcePath,track.import_path];
  const location=downloadFolder(track.user_id);
  if(location)roots.push(path.join(location,path.basename(track.original)));
  let original=file;
  if(file&&!track.local_path){
   for(const candidate of new Set(roots.filter(Boolean))){
    const info=await fileInfo(candidate);
    if(!info||info.size!==track.bytes)continue;
    const key=JSON.stringify([candidate,track.hash,stamp(info)]);
    if(!validated.has(key)){
     validated.set(key,await sameAudio(candidate,track.bytes,track.hash));
     if(validated.size>1000)validated.delete(validated.keys().next().value);
    }
    if(validated.get(key)){original=candidate;break;}
   }
  }
  const folderInfo=original&&await stat(path.dirname(original)).catch(()=>null);
  const prefix=JSON.stringify([3,file,stamp(actual?.info),original,stamp(folderInfo)]);
  let old={};try{old=JSON.parse(previous?.detail||'{}');}catch{}
  const existing=Boolean(track.cover&&await cache.repairThumbnail(track.cover).catch(()=>false));
  const unchanged=previous?.fingerprint===prefix;
  if(!retry&&!provided&&unchanged){
   if(existing&&previous.source==='embedded')return {track,status:'embedded',...old};
   const files=await sidecarStamps(Object.keys(old.files||{}));
   const sameImages=JSON.stringify(files)===JSON.stringify(old.files||{});
   const waiting=old.onlineRetryAt>now();
   const dataOK=old.embedded!=='metadata-failed';
   if(sameImages&&dataOK&&((existing&&!old.onlineRetryAt)||(!existing&&waiting)))
    return {track,status:previous.source,...old};
  }
  const sameAudioFile=unchanged||previous&&audioFingerprint(previous.fingerprint)===audioFingerprint(prefix);
  const meta=provided||(file?(sameAudioFile&&old.embedded&&old.embedded!=='metadata-failed'&&!retry
   ?{artFailure:old.embedded,tagTypes:old.tagTypes,pictureCount:old.pictureCount}
   :await read(file).catch(()=>({artFailure:'metadata-failed'}))):{artFailure:'source-missing'});
  if(meta.cover)return commit(track,prefix,'embedded',{format:meta.pictureFormat,type:meta.pictureType,tagTypes:meta.tagTypes,pictureCount:meta.pictureCount},meta);
  const pair=original?await paired(track,original):{files:[],status:'no-sidecar'};
  const files=await sidecarStamps(pair.files);
  const detail={files,embedded:meta.artFailure,tagTypes:meta.tagTypes,pictureCount:meta.pictureCount};
  const candidates=[];
  for(const photo of pair.files){
   if(!files[photo])continue;
   const [size]=files[photo].split(':');
   // New, small sidecars can be picked up without waiting for an audio metadata worker.
   let content;
   if(Number(size)<=256*1024){
    content=await picture(photo,{maxPixels:2_000_000}).catch(error=>
     /pixel limit/i.test(error.message)?read(photo,'image').catch(()=>null):null);
   }else content=await read(photo,'image').catch(()=>null);
   if(content?.cover)candidates.push({photo,content});
  }
  const first=candidates[0];
  if(first&&candidates.every(x=>x.content.cover===first.content.cover))
   return commit(track,prefix,pair.status,{...detail,path:first.photo},first.content);
  const reason=candidates.length?'ambiguous-sidecar':pair.files.length?'sidecar-decode-failed':
   pair.status==='ambiguous-folder'?pair.status:meta.artFailure||'no-embedded';
  if(existing)return commit(track,prefix,
   ['online','legacy','last-known'].includes(previous?.source)?previous.source:previous?'last-known':'legacy',
   {...detail,platform:old.platform,platformId:old.platformId,localReason:reason});
  const online=await onlineCover(track).catch(()=>({status:'online-unavailable'}));
  if(online?.asset)return commit(track,prefix,'online',{...detail,platform:online.platform,platformId:online.platformId},online.asset);
  return commit(track,prefix,online?.status||reason,{...detail,localReason:reason,onlineRetryAt:now()+(online?15000:5000)});
 }
 async function commit(track,fingerprint,status,detail,asset){
  let cover='';
  if(asset){
   try{cover=await cache.save(asset.cover,asset.thumb);}
   catch{return {track,status:'cache-write-failed',...detail};}
  }
  const current=get.get(track.id,track.user_id);
  if(!current||current.cover_origin==='manual'||current.cover!==track.cover)return {track:current||track,status:'unchanged'};
  if(cover)update.run(cover,track.id,track.cover);
  put.run(track.id,fingerprint,status,JSON.stringify(detail||{}));
  return {track:get.get(track.id,track.user_id)||track,status,...detail};
 }
 return {resolve,saved};
}

async function sidecarStamps(files){
 return Object.fromEntries(await Promise.all(files.map(async file=>[file,stamp(await fileInfo(file))])));
}
function audioFingerprint(fingerprint){
 try{return JSON.stringify(JSON.parse(fingerprint).slice(0,3));}
 catch{return '';}
}
