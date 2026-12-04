import {createHash} from 'node:crypto';
import path from 'node:path';
import {lstat,unlink,readFile} from 'node:fs/promises';
export async function deletionFiles(track,tracks,dataRoot,sidecars=[]){
 // A virtual CUE track does not own the whole album image, even if it is the last imported track.
 if(track.cue_start!=null)return {files:[],shared:true};
 const audio=path.resolve(track.local_path||path.join(dataRoot,'music',track.hash+track.ext));
 const key=p=>path.resolve(p).toLowerCase();
 const referenced=tracks.filter(t=>t.id!==track.id).some(t=>key(t.local_path||path.join(dataRoot,'music',t.hash+t.ext))===key(audio));
 if(referenced)return {files:[],shared:true};
 const stem=audio.slice(0,-path.extname(audio).length);
 const sharedLyrics=tracks.some(t=>t.id!==track.id&&(()=>{const file=path.resolve(t.local_path||path.join(dataRoot,'music',t.hash+t.ext));return key(file.slice(0,-path.extname(file).length))===key(stem);})());
 const candidates=[audio,...(sharedLyrics?[]:['.lrc','.qrc','.krc','.yrc'].map(ext=>stem+ext))],files=[];
 for(const file of candidates){try{const info=await lstat(file);if(info.isFile()&&!info.isSymbolicLink())files.push(file);}catch(error){if(error.code!=='ENOENT')throw error;}}
 for(const sidecar of sidecars){const file=path.resolve(sidecar.path);try{const info=await lstat(file);if(info.isFile()&&!info.isSymbolicLink()&&info.size<=2*1024*1024&&createHash('sha256').update(await readFile(file)).digest('hex')===sidecar.hash&&!files.some(p=>key(p)===key(file)))files.push(file);}catch(error){if(error.code!=='ENOENT')throw error;}}
 return {files,shared:false};
}
export async function removeFiles(plan,remove=unlink){for(const file of plan.files)await remove(file);}
