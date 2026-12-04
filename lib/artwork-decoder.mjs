import sharp from 'sharp';
import {parseFile} from 'music-metadata';
import {readFile,stat,mkdtemp,writeFile,unlink,rmdir} from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';

const maxBytes=32*1024*1024,defaultMaxPixels=80_000_000;
const ffmpeg=fileURLToPath(new URL('../vendor/applemusic-upstream/bin/ffmpeg.exe',import.meta.url));
const ffprobe=fileURLToPath(new URL('../vendor/applemusic-upstream/bin/ffprobe.exe',import.meta.url));
const exec=promisify(execFile);

function pictureFormat(bytes){
 const head=bytes.subarray(0,16);
 const brand=head.toString('ascii',4,12);
 if(head[0]===255&&head[1]===216&&head[2]===255)return 'jpeg';
 if(head.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
 if(head.toString('ascii',0,4)==='RIFF'&&head.toString('ascii',8,12)==='WEBP')return 'webp';
 if(/^GIF8[79]a$/.test(head.toString('ascii',0,6)))return 'gif';
 if(['49492a00','4d4d002a','49492b00','4d4d002b'].includes(head.subarray(0,4).toString('hex')))return 'tiff';
 if(head.toString('ascii',0,2)==='BM')return 'bmp_pipe';
 if(/^ftyp(?:heic|heix|hevc|hevx|mif1|msf1|avif|avis)$/.test(brand))return 'mov';
 return '';
}

export async function picture(input,{maxPixels=defaultMaxPixels}={}){
 if(typeof input==='string'&&(await stat(input)).size>maxBytes)throw Error('图片超过 32 MB');
 const data=Buffer.from(typeof input==='string'?await readFile(input):input);
 if(!data.length||data.length>maxBytes)throw Error('图片大小无效');
 const kind=pictureFormat(data);
 if(!kind)throw Error('图片格式无法识别');
 const make=bytes=>sharp(bytes,{limitInputPixels:maxPixels,failOn:'error'}).rotate()
  .resize(640,640,{fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:84}).toBuffer();
 let full;
 try{full=await make(data);}catch(error){
  if(!['bmp_pipe','mov'].includes(kind)||/pixel limit/i.test(error.message))throw error;
  // Use the installed decoder only for recognized image containers. Limit decoded frames.
  let folder,source;
  try{
   if(kind==='mov'){
    folder=await mkdtemp(path.join(tmpdir(),'earloom-cover-'));
    source=path.join(folder,'image.heic');
    await writeFile(source,data);
   }
   const args=['-v','error','-nostdin','-protocol_whitelist','pipe,file','-f',kind,'-max_pixels',String(maxPixels),'-i',source||'pipe:0','-map','0:v:0','-frames:v','1','-vf','scale=640:640:force_original_aspect_ratio=decrease','-f','image2pipe','-c:v','mjpeg','pipe:1'];
   const task=exec(ffmpeg,args,{encoding:'buffer',windowsHide:true,maxBuffer:2*1024*1024,timeout:12000});
   task.child.stdin.on('error',()=>{});task.child.stdin.end(source?undefined:data);
   full=await make((await task).stdout);
  }catch{throw error;}finally{
   if(source)await unlink(source).catch(()=>{});
   if(folder)await rmdir(folder).catch(()=>{});
  }
 }
 const thumb=await sharp(full).resize(96,96,{fit:'inside',withoutEnlargement:true}).jpeg({quality:80}).toBuffer();
 return {cover:full.toString('base64'),thumb:thumb.toString('base64')};
}

const pictureRank=type=>/front/i.test(type||'')?0:!type||/^other$/i.test(type)?1:2;
export async function extractArtwork(pictures=[]){
 const candidates=pictures.filter(item=>pictureRank(item.type)<2).sort((a,b)=>pictureRank(a.type)-pictureRank(b.type));
 for(const item of candidates){
  try{
   const data=await picture(item.data);
   return {...data,pictureType:item.type||'untyped',pictureFormat:await sharp(item.data).metadata().then(x=>x.format).catch(()=>pictureFormat(Buffer.from(item.data))||'unknown')};
  }catch{}
 }
 return {artFailure:candidates.length?'decode-failed':pictures.length?'non-front-only':'no-embedded'};
}

async function attachedArtwork(file){
 const format='mp3,flac,mov,mp4,m4a,3gp,3g2,mj2,ogg,ape,asf,wv,wav,matroska,webm,aiff';
 const inputs=['-protocol_whitelist','file,pipe','-format_whitelist',format];
 const options={windowsHide:true,timeout:12000};
 const {stdout}=await exec(ffprobe,['-v','error',...inputs,'-select_streams','v','-show_entries','stream=index:stream_disposition=attached_pic:stream_tags=comment','-of','json',file],{...options,maxBuffer:256*1024});
 const streams=JSON.parse(stdout).streams.filter(s=>s.disposition?.attached_pic&&pictureRank(s.tags?.comment)<2)
  .sort((a,b)=>pictureRank(a.tags?.comment)-pictureRank(b.tags?.comment));
 for(const stream of streams.slice(0,4)){
  try{
   const {stdout:data}=await exec(ffmpeg,['-v','error','-nostdin',...inputs,'-i',file,'-map','0:'+stream.index,'-frames:v','1','-c:v','copy','-f','image2pipe','pipe:1'],{...options,encoding:'buffer',maxBuffer:maxBytes});
   const asset=await picture(data);
   return {...asset,pictureFormat:pictureFormat(data),pictureType:stream.tags?.comment||'untyped',decoder:'ffmpeg'};
  }catch{}
 }
 return null;
}

export async function metadata(file,{art=true}={}){
 let parsed;
 try{parsed=await parseFile(file,{duration:false,skipCovers:!art});}
 catch(error){
  if(!art)throw error;
  const asset=await attachedArtwork(file).catch(()=>null);
  if(asset)return {...asset,pictureCount:1};
  throw error;
 }
 const {common,format}=parsed;
 const result={title:common.title?.slice(0,300),artist:common.artist?.slice(0,300),album:common.album?.slice(0,300),tagTypes:format.tagTypes};
 const lyrics=common.lyrics?.find(l=>l.syncText?.length&&l.timeStampFormat===2)||common.lyrics?.[0];
 if(lyrics?.syncText?.length&&lyrics.timeStampFormat===2)result.lyrics=lyrics.syncText.map(l=>{const ms=l.timestamp||0;return `[${String(Math.floor(ms/60000)).padStart(2,'0')}:${((ms%60000)/1000).toFixed(3).padStart(6,'0')}]${l.text}`;}).join('\n').slice(0,250000);
 else if(lyrics?.text)result.lyrics=lyrics.text.slice(0,250000);
 if(art){
  let asset=await extractArtwork(common.picture);
  if(!asset.cover&&(format.tagTypes?.includes('asf')||asset.artFailure==='decode-failed'))
   asset=await attachedArtwork(file).catch(()=>null)||asset;
  Object.assign(result,{pictureCount:common.picture?.length||Number(Boolean(asset.cover))},asset);
 }
 return result;
}
