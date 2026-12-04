import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readdir, readFile, stat} from 'node:fs/promises';
import {decodeLyrics, normalize} from '../public/companions.mjs';
import {isLyricCredit, isTrackHeading, playbackLyricTimeline, parseLyrics} from './lyrics.mjs';
import {alignCatalogLyrics, krcToLrc, matchCatalogLyrics, matchExactRecordingLines, matchLocalRecordingLyrics, yrcToLrc} from './online-lyrics.mjs';
import {readTags} from './tags.mjs';

const audioExtension=/\.(mp3|flac|m4a|mp4|aac|ogg|opus|wav|ape|wma)$/i;
const lyricExtension=/\.(lrc|krc|yrc)$/i;
const limit=512000;
const stem=name=>path.basename(name,path.extname(name));
const filenameKey=value=>normalize(value).replace(/^\s*\d{1,3}\s*[.、_ -]+\s*/u,'').replace(/\s/g,'');
const tag=(text,key)=>text.match(new RegExp('^\\['+key+':([^\\]\\r\\n]+)\\]','im'))?.[1]?.trim();
const verses=(text,track)=>parseLyrics(text).filter(line=>line.text&&!isLyricCredit(line.text)&&!isTrackHeading(line,track));

export function decodeLocalLyricFile(file,bytes){
  if(bytes.length>limit)throw Error('歌词文件不能超过 500 KB');
  if(/\.krc$/i.test(file))return krcToLrc(bytes.toString('base64'));
  const text=decodeLyrics(bytes);
  return /\.yrc$/i.test(file)?yrcToLrc(text):text;
}

export async function fileDigest(file,algorithm='sha256'){
  const hash=createHash(algorithm);
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
}

export async function sameAudio(file,bytes,digest){
  const info=await stat(file).catch(()=>null);
  return Boolean(info?.isFile()&&info.size===bytes&&await fileDigest(file).catch(()=>null)===digest);
}

function compatible(text,track){
  return [['ti',track.title],['ar',track.artist],['al',track.album]].every(([key,expected])=>{
    const value=tag(text,key);
    return !value||!expected||filenameKey(value)===filenameKey(expected);
  });
}

export async function findSidecar(file,track){
  if(!file||track.cue_path)return {};
  const folder=path.dirname(file),name=stem(file);
  const entries=await readdir(folder,{withFileTypes:true}).catch(()=>[]);
  const names=entries.filter(entry=>entry.isFile()).map(entry=>entry.name);
  const audio=names.filter(n=>audioExtension.test(n)&&n.toLowerCase()!==path.basename(file).toLowerCase()).map(stem);
  const title=filenameKey(track.title),artist=filenameKey(track.artist),original=filenameKey(name);
  const aliases=new Set([original,...(title&&artist?[artist+'-'+title,title+'-'+artist,title]:[])]);
  const candidates=names.filter(n=>lyricExtension.test(n)).map(n=>{
    const raw=stem(n),key=filenameKey(raw);
    if(raw.toLowerCase()===name.toLowerCase())
      return {name:n,rank:audio.some(a=>a.toLowerCase()===raw.toLowerCase())?0:3};
    if(!aliases.has(key))return {name:n,rank:-1};
    const claimed=audio.some(a=>{
      const other=filenameKey(a);
      return other===key||other===original||aliases.has(other)||(title&&other.includes(title));
    });
    return {name:n,rank:claimed?0:key===original?2:1};
  }).filter(candidate=>candidate.rank>=0);
  const valid=[];
  let invalid=false;
  for(const candidate of candidates){
    if(!candidate.rank)continue;
    const lyricPath=path.join(folder,candidate.name);
    try{
      if((await stat(lyricPath)).size>limit)throw Error('歌词文件过大');
      const text=decodeLocalLyricFile(lyricPath,await readFile(lyricPath));
      if(!compatible(text,track)||!playbackLyricTimeline(parseLyrics(text),{track}).length){invalid=true;continue;}
      const timed=verses(text,track);
      valid.push({text,path:lyricPath,rank:candidate.rank,wordCount:timed.filter(line=>line.words?.length).length});
    }catch{invalid=true;}
  }
  valid.sort((a,b)=>b.rank-a.rank||Number(Boolean(b.wordCount))-Number(Boolean(a.wordCount)));
  const best=valid[0];
  if(best&&valid.some(c=>c!==best&&c.rank===best.rank&&Boolean(c.wordCount)===Boolean(best.wordCount)&&c.text!==best.text))
    return {status:'ambiguous'};
  return best||{status:candidates.some(c=>!c.rank)?'ambiguous':invalid?'unreadable':'missing'};
}

export function lyricPrecision(lines,track){
  const vocal=lines.filter(line=>line.text&&!line.introInfo&&!line.instrumental&&!isLyricCredit(line.text)&&!isTrackHeading(line,track));
  if(!vocal.length)return track.lyrics?'untimed':'missing';
  const words=vocal.filter(line=>line.words?.length).length;
  return words===vocal.length?'word':words?'partial':'line';
}

export function keepsTimedLines(before,after){
 const keys=new Set(after.filter(line=>line.words?.length).map(line=>JSON.stringify([line.time,line.text,line.words])));
 return before.every(line=>!line.words?.length||keys.has(JSON.stringify([line.time,line.text,line.words])));
}

export function localLyricResolver({db,dataRoot,downloadFolder,json}){
  const pending=new Map(),attempts=new Map(),verified=new Map();
  const get=db.prepare('SELECT * FROM tracks WHERE id=? AND user_id=?');
  const save=db.prepare('UPDATE tracks SET lyrics=?,lyric_source=?,lyric_path=? WHERE id=? AND user_id=? AND lyrics=? AND lyric_source=? AND lyric_path=?');
  const cache=db.prepare('SELECT payload FROM local_lyric_matches WHERE track_id=? AND lyric_digest=?');
  const store=db.prepare('INSERT INTO local_lyric_matches VALUES(?,?,?) ON CONFLICT(track_id) DO UPDATE SET lyric_digest=excluded.lyric_digest,payload=excluded.payload');
  function savedMatch(track,base){
    if(track.lyric_source==='manual'||!track.lyrics)return null;
    const digest=createHash('sha256').update(track.hash).update('\0').update(track.lyrics).digest('hex');
    const prior=cache.get(track.id,digest);
    if(!prior)return null;
    try{
      const candidate=JSON.parse(prior.payload);
      return Array.isArray(candidate.match?.lines)&&keepsTimedLines(base,candidate.match.lines)?candidate:null;
    }catch{return null;}
  }
  async function resolve(track,{retry=false,duration=0,calibrated=null}={}){
    if(track.lyric_source==='manual'||track.cue_path)return {track,status:track.lyric_source||'stored'};
    const key=track.id;
    const inFlight=pending.get(key);
    if(inFlight){
      const result=await inFlight.task;
      if((duration>0&&!inFlight.duration||retry&&!inFlight.retry)&&lyricPrecision(result.match?.lines||parseLyrics(result.track.lyrics),result.track)!=='word')
        return resolve(result.track,{retry,duration,calibrated:result.track.lyrics===track.lyrics?calibrated:null});
      return result;
    }
    const task=discover(track,retry,duration,calibrated).finally(()=>pending.delete(key));
    pending.set(key,{task,duration,retry});
    return task;
  }
  async function discover(track,retry,duration,calibrated){
    const key=track.id;
    const stored=track.lyrics;
    const kind=track.lyric_source;
    const legacy=stored&&!kind;
    const originalLines=calibrated?.lines||parseLyrics(stored);
    const cached=savedMatch(track,originalLines);
    const base=cached?.match.lines||originalLines;
    const precision=lyricPrecision(base,track);
    if(precision==='word'&&(cached||calibrated||kind!=='sidecar'))return cached?{track,...cached}:{track,status:kind||'stored'};
    const contentFile=track.local_path||path.join(dataRoot,'music',track.hash+track.ext);
    let original=track.local_path;
    if(!original&&!track.hash.startsWith('local:')){
      const folder=downloadFolder(track.user_id);
      const filename=path.basename(track.original);
      for(const candidate of new Set([track.import_path,folder&&path.join(folder,filename)].filter(Boolean))){
        const info=await stat(candidate).catch(()=>null);
        if(!info?.isFile()||info.size!==track.bytes)continue;
        const stamp=track.hash+':'+info.mtimeMs+':'+info.ctimeMs;
        if(verified.get(candidate)!==stamp){
          if(!await sameAudio(candidate,track.bytes,track.hash))continue;
          verified.set(candidate,stamp);
          if(verified.size>200)verified.delete(verified.keys().next().value);
        }
        original=candidate;
        break;
      }
    }
    const sidecar=await findSidecar(original||contentFile,track);
    const commit=(text,source,location)=>{
      save.run(text,source,location,track.id,track.user_id,stored,kind,track.lyric_path);
      const fresh=get.get(track.id,track.user_id)||track;
      return {track:fresh,status:fresh.lyric_source||'stored'};
    };
    function remember(result,digest){
      const fresh=get.get(track.id,track.user_id);
      if(!fresh||fresh.lyrics!==stored||fresh.lyric_source!==kind)return {track:fresh||track,status:fresh?.lyric_source||'stored'};
      store.run(track.id,digest,JSON.stringify(result));
      return {track,...result,sidecar:sidecar.status};
    }
    const protectTiming=precision==='partial'||calibrated||cached;
    if(sidecar.text&&!legacy&&!protectTiming&&(sidecar.text!==stored||sidecar.path!==track.lyric_path))return commit(sidecar.text,'sidecar',sidecar.path);
    if(sidecar.text&&(legacy||protectTiming)){
      // Rows created before provenance was saved may be manually imported or calibrated.
      // Identify inherited embedded text before accepting a different line split.
      if(!protectTiming&&sidecar.rank>=2&&sidecar.wordCount){
        const metadata=await readTags(contentFile).catch(()=>null);
        if(metadata?.lyrics===stored){
          const lines=parseLyrics(sidecar.text);
          return {track,status:'local-aligned',path:sidecar.path,match:{lines,model:'本地配套逐字歌词'}};
        }
      }
      // A compatible sidecar may add word timing without overwriting that lyric.
      const matched=alignCatalogLyrics(base.filter(line=>!isTrackHeading(line,track)),verses(sidecar.text,track),'本地配套逐字歌词',{maxDelta:.35,checkSections:true});
      if(matched&&lyricPrecision(matched.lines,track)==='word')return {track,status:'local-aligned',match:matched,path:sidecar.path};
      if(matched)sidecar.match=matched;
    }
    const canAugment=stored&&['line','partial'].includes(precision);
    if(stored&&!canAugment)return {track,status:kind||'stored',sidecar:sidecar.status};
    const digest=createHash('sha256').update(track.hash).update('\0').update(stored).digest('hex');
    if(!retry&&cached&&(!sidecar.match||sidecar.match.alignedLines===0))return {track,...cached,sidecar:sidecar.status};
    const before=attempts.get(key);
    if(!retry&&before?.lyrics===stored&&(!duration||before.duration)&&Date.now()-before.at<5*60*1000)
      return sidecar.match?{track,status:'local-aligned',match:sidecar.match,path:sidecar.path}:{track,status:before.status,sidecar:sidecar.status};
    const hash=track.title&&track.artist&&await fileDigest(contentFile,'md5').catch(()=>null);
    const matched=hash&&await matchLocalRecordingLyrics(track,hash,json).catch(()=>null);
    if(matched&&playbackLyricTimeline(parseLyrics(matched.text),{track}).length){
      if(!stored)return commit(matched.text,'online-exact','酷狗 '+matched.id);
      const timed=parseLyrics(matched.text),seed=sidecar.match?.lines||base.filter(line=>!isTrackHeading(line,track));
      const anchored=alignCatalogLyrics(seed,verses(matched.text,track),'酷狗逐字歌词',{maxDelta:.35,checkSections:true})||matchExactRecordingLines(seed,timed,track,duration);
      if(anchored){
        const result={status:'online-exact',match:anchored,path:'酷狗 '+matched.id};
        return remember(result,digest);
      }
    }
    if(canAugment&&duration>0){
      const match=await matchCatalogLyrics(track,duration,json,undefined,{lines:sidecar.match?.lines||base,maxDelta:.65,checkSections:true,allowOffset:true}).catch(()=>null);
      if(match){
        const result={status:'online-aligned',match,path:match.recording?.id};
        return remember(result,digest);
      }
    }
    const status=sidecar.status==='ambiguous'||sidecar.status==='unreadable'?sidecar.status:
      track.title&&track.artist?'unverified':'metadata-missing';
    attempts.set(key,{at:Date.now(),lyrics:stored,status,duration});
    if(attempts.size>200)attempts.delete(attempts.keys().next().value);
    if(sidecar.match)return {track,status:'local-aligned',match:sidecar.match,path:sidecar.path};
    if(cached)return {track,...cached,sidecar:sidecar.status};
    return {track:get.get(track.id,track.user_id)||track,status,sidecar:sidecar.status};
  }
  resolve.savedMatch=savedMatch;
  return resolve;
}
