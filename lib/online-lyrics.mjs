import {parseLyrics,isLyricCredit,isTrackHeading} from './lyrics.mjs';
import {inflateSync} from 'node:zlib';
const stamp=seconds=>{const ms=Math.max(0,Math.round((Number(seconds)||0)*1000));return String(Math.floor(ms/60000)).padStart(2,'0')+':'+(ms%60000/1000).toFixed(3).padStart(6,'0');};
const valid=text=>typeof text==='string'&&/\[\d{1,3}:\d{2}/.test(text);
function markedWord(start,duration,text){
 const begin='<'+stamp(start)+'>';
 return begin+text+(duration>0?'<'+stamp(start+duration)+'>':'');
}
function timedLyric(source,wordPattern,absolute){
 return String(source||'').split(/\r?\n/).flatMap(line=>{
  if(/^\[(ti|ar|al|offset):[^\]]+\]$/i.test(line))return [line];
  const head=line.match(/^\[(\d+),(\d+)\](.*)/);
  if(!head)return [];
  const start=Number(head[1])/1000, words=[...head[3].matchAll(wordPattern)];
  if(!words.length)return ['['+stamp(start)+']'+head[3]];
  return ['['+stamp(start)+']'+words.map(([,time,duration,text])=>markedWord((absolute?0:start)+Number(time)/1000,Number(duration)/1000,text)).join('')];
 }).join('\n');
}
export function krcToLrc(content){
 const bytes=Buffer.from(content,'base64');
 if(bytes.subarray(0,4).toString()!=='krc1')throw Error('歌词格式不符');
 const key=[0x40,0x47,0x61,0x77,0x5e,0x32,0x74,0x47,0x51,0x36,0x31,0x2d,0xce,0xd2,0x6e,0x69],body=bytes.subarray(4);
 for(let i=0;i<body.length;i++)body[i]^=key[i%16];
 const text=inflateSync(body,{maxOutputLength:300000}).toString('utf8');
 return timedLyric(text,/<(\d+),(\d+),\d+>([^<]*)/g,false);
}
export function yrcToLrc(content){return timedLyric(content,/\((\d+),(\d+),\d+\)([^]*?)(?=\(\d+,\d+,\d+\)|$)/g,true);}
export async function fetchOnlineLyrics(track,json,{onPick,checkKrc}={}){
 const source=track.source==='wydl'?'wy':track.source==='kgdl'?'kg':track.source;
 if(source==='wy'){const j=await json('https://music.163.com/api/song/lyric?'+new URLSearchParams({id:track.rid,lv:'-1',kv:'-1',tv:'-1',yv:'-1'}),{headers:{Referer:'https://music.163.com/'}});const karaoke=yrcToLrc(j.yrc?.lyric);return valid(karaoke)?karaoke:valid(j.lrc?.lyric)?j.lrc.lyric:'';}
 if(source==='kw'){let j=await json('https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId='+encodeURIComponent(track.rid));if(!j.data?.lrclist?.length)j=await json('https://www.kuwo.cn/openapi/v1/www/lyric/getlyric?musicId='+encodeURIComponent(track.rid),{headers:{Referer:'https://www.kuwo.cn/'}});return (j.data?.lrclist||[]).filter(l=>Number.isFinite(Number(l.time))).map(l=>'['+stamp(l.time)+']'+String(l.lineLyric||'')).join('\n');}
 if(source==='kg'){
  const query=new URLSearchParams({ver:'1',man:'yes',client:'pc',hash:track.rid,keyword:track.artist+' - '+track.title,duration:String(Math.round((track.duration||0)*1000))});
  const j=await json('https://lyrics.kugou.com/search?'+query),norm=s=>String(s||'').normalize('NFKC').replace(/[\s·•]/g,'').toLowerCase();
  const candidates=(j.candidates||[]).filter(c=>norm(c.song)===norm(track.title)&&(!track.duration||!c.duration||Math.abs(Number(c.duration)/1000-track.duration)<12));
  if(checkKrc){
   for(const c of candidates.filter(row=>comparable(row.singer)===comparable(track.artist)&&Number(row.duration)>0&&Math.abs(Number(row.duration)/1000-track.duration)<=2).slice(0,3)){
    const args={ver:'1',client:'pc',id:c.id,accesskey:c.accesskey,charset:'utf8',fmt:'krc'};
    try{
     const response=await json('https://lyrics.kugou.com/download?'+new URLSearchParams(args));
     const text=response.content?krcToLrc(response.content):'';
     if(valid(text)&&checkKrc(text,String(c.id)))return text;
    }catch{}
   }
   return '';
  }
  for(const c of candidates.slice(0,2)){const args={ver:'1',client:'pc',id:c.id,accesskey:c.accesskey,charset:'utf8'};try{const r=await json('https://lyrics.kugou.com/download?'+new URLSearchParams({...args,fmt:'krc'}));if(r.content){const text=krcToLrc(r.content);if(valid(text)){onPick?.(String(c.id),'krc');return text;}}}catch{}const r=await json('https://lyrics.kugou.com/download?'+new URLSearchParams({...args,fmt:'lrc'}));const text=Buffer.from(r.content||'','base64').toString('utf8');if(valid(text)){onPick?.(String(c.id),'lrc');return text;}}
 }
 return '';
}

const comparable=text=>String(text||"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const catalogAlbum=text=>comparable(String(text||'').normalize('NFKC').replace(/\s*\((?:电影|电视剧|动画|游戏)[^()]*(?:主题曲|片头曲|片尾曲|插曲)\)\s*$/u,''));

export async function matchLocalRecordingLyrics(track,hash,json){
 if(!track.title||!track.artist||!hash)return null;
 const request={timeout:4200,retries:0};
 const keyword=track.title+' '+track.artist;
 const search=await json('https://songsearch.kugou.com/song_search_v2?'+new URLSearchParams({keyword,page:'1',pagesize:'20',platform:'WebFilter'}),{},request);
 const recording=(search.data?.lists||[]).find(row=>[row.FileHash,row.HQFileHash,row.SQFileHash,row.ResFileHash].some(value=>String(value||'').toLowerCase()===hash));
 if(!recording)return null;
 const candidates=await json('https://lyrics.kugou.com/search?'+new URLSearchParams({
  ver:'1',man:'yes',client:'pc',hash,keyword:recording.SingerName+' - '+recording.SongName,duration:String(Math.round(Number(recording.Duration)*1000)||0)
 }),{},request);
 for(const candidate of (candidates.candidates||[]).filter(row=>
  comparable(row.song)===comparable(recording.SongName)&&comparable(row.singer)===comparable(recording.SingerName)&&
  Number(row.duration)>0&&Math.abs(Number(row.duration)/1000-Number(recording.Duration))<=1
 ).slice(0,2)){
  const args={ver:'1',client:'pc',id:candidate.id,accesskey:candidate.accesskey,charset:'utf8'};
  for(const format of ['krc','lrc']){
   try{
    const result=await json('https://lyrics.kugou.com/download?'+new URLSearchParams({...args,fmt:format}),{},request);
    if(!result.content)continue;
    const text=format==='krc'?krcToLrc(result.content):Buffer.from(result.content,'base64').toString('utf8');
    if(valid(text))return {text,id:String(candidate.id)};
   }catch{}
  }
 }
 return null;
}

function constantLyricOffset(local,timed){
 const unique=rows=>{
  const result=new Map();
  for(const line of rows){
   const key=comparable(line.text);
   if(key.length<5||isLyricCredit(line.text))continue;
   result.set(key,result.has(key)?null:line.time);
  }
  return result;
 };
 const left=unique(local),right=unique(timed);
 const pairs=[...left].flatMap(([key,time])=>Number.isFinite(time)&&Number.isFinite(right.get(key))?[[time,time-right.get(key)]]:[]).sort((a,b)=>a[0]-b[0]);
 if(pairs.length<9||pairs.at(-1)[0]-pairs[0][0]<55)return null;
 const ordered=pairs.map(p=>p[1]).sort((a,b)=>a-b),offset=ordered[Math.floor(ordered.length/2)];
 if(Math.abs(offset)<.18||Math.abs(offset)>3)return null;
 for(let i=0;i<3;i++){
  const section=pairs.slice(Math.floor(pairs.length*i/3),Math.floor(pairs.length*(i+1)/3));
  if(section.filter(p=>Math.abs(p[1]-offset)<=.23).length<section.length*.8)return null;
 }
 return offset;
}

export function alignCatalogLyrics(local,timed,model='酷狗逐字歌词',{maxDelta=1.5,checkSections=false,allowOffset=false}={}){
 if(allowOffset){
  const offset=constantLyricOffset(local,timed);
  if(offset!==null){
   const shifted=timed.map(line=>({...line,time:line.time+offset,words:line.words?.map(word=>({...word,time:word.time+offset,...(word.end!==undefined&&{end:word.end+offset})}))}));
   const adjusted=alignCatalogLyrics(local,shifted,model,{maxDelta,checkSections});
   if(adjusted)return {...adjusted,recordingOffset:offset};
  }
 }
 const byText=new Map();
 for(const row of timed){
  const key=comparable(row.text);
  if(!key||isLyricCredit(row.text)||!row.words?.length)continue;
  if(!byText.has(key))byText.set(key,[]);
  byText.get(key).push(row);
 }
 let total=0,matched=0,retained=0,last=-1;
 const anchors=[];
 const lines=local.map(line=>{
  const key=comparable(line.text);
  if(!key||isLyricCredit(line.text))return line;
  total++;
  let best,delta=maxDelta;
  for(const row of byText.get(key)||[]){
   const distance=Math.abs(row.time-line.time);
   if(row.time<=last||distance>delta||row.text.replace(/\s/gu,"")!==line.text.replace(/\s/gu,""))continue;
   best=row;delta=distance;
  }
  anchors.push(Boolean(best));
  if(best)last=best.time;
  if(line.words?.length){retained++;return line;}
  if(!best)return line;
  matched++;
  return {...line,time:best.time,words:best.words,timingMode:"catalog"};
 });
 if(!matched||anchors.filter(Boolean).length<Math.min(4,total)||anchors.filter(Boolean).length/total<.8)return null;
 if(checkSections){
  const half=Math.ceil(anchors.length/2);
  if([anchors.slice(0,half),anchors.slice(half)].some(section=>section.filter(Boolean).length<section.length*.75))return null;
 }
 return {lines:lines.sort((a,b)=>a.time-b.time),coverage:(matched+retained)/total,alignedLines:matched,retainedLines:retained,totalLines:total,model};
}

export function matchExactRecordingLines(local,timed,track,duration){
 const vocal=rows=>rows.filter(line=>line.text&&!isLyricCredit(line.text)&&
  !isTrackHeading(line.time<5?{...line,text:line.text.replace(/\s*\([^()]+\)\s*$/u,'')}:line,track)&&comparable(line.text));
 const base=vocal(local),candidate=vocal(timed);
 if(base.length<12||candidate.length<12||base.some(line=>line.words?.length)||candidate.some(line=>!line.words?.length))return null;
 const tail=candidate.at(-1);
 if(!(duration>0)||tail.time>duration||tail.words.at(-1).end>duration+.1)return null;
 // Recognize different line breaks only for a file-hash verified recording.
 // Use the existing row anchors plus the complete sung text, not song title alone.
 const combined=rows=>rows.map(line=>comparable(line.text)).join('');
 const left=combined(base),right=combined(candidate);
 if(left!==right)return null;
 const boundaries=new Map();
 let index=0;
 for(const line of candidate){
  for(const word of line.words){if(comparable(word.text))boundaries.set(index,word.time);index+=comparable(word.text).length;}
 }
 let at=0;const offsets=[];
 for(const line of base){
  const on=boundaries.get(at);
  if(Number.isFinite(on))offsets.push([line.time,on-line.time]);
  at+=comparable(line.text).length;
 }
 if(offsets.length<base.length*.8||[0,1,2].some(part=>{
  const slice=offsets.slice(Math.floor(offsets.length*part/3),Math.floor(offsets.length*(part+1)/3));
  return slice.filter(([,d])=>Math.abs(d)<.8).length<slice.length*.8;
 }))return null;
 return {lines:[...local.filter(line=>isLyricCredit(line.text)),...candidate].sort((a,b)=>a.time-b.time),model:'同一音频的逐字歌词',coverage:1,alignedLines:candidate.length,totalLines:candidate.length};
}

export async function matchCatalogLyrics(track,duration,json,signal,alignment){
 if(!track.title||!track.artist||!Number.isFinite(duration)||duration<=0)return null;
 const local=(alignment?.lines||parseLyrics(track.lyrics||"")).filter(line=>!isTrackHeading(line,track));
 if(local.length<4||!local.some(line=>!line.words?.length&&!isLyricCredit(line.text)))return null;
 const options={signal},request={timeout:5500,retries:0};
 const identity=row=>comparable(row.title)===comparable(track.title)&&comparable(row.artist)===comparable(track.artist)&&Math.abs(row.duration-duration)<=2&&
  (!alignment?.checkSections||!track.album||!row.album||catalogAlbum(row.album)===catalogAlbum(track.album));
 const nearest=rows=>rows.filter(identity).sort((a,b)=>Math.abs(a.duration-duration)-Math.abs(b.duration-duration)).slice(0,alignment?.checkSections?3:1);
 const query=track.title+" "+track.artist;
 const resolve=async(row,model)=>{
  const metadata={source:row.source,id:row.rid,duration:row.duration,album:row.album};
  const verify=(text,lyricId,format)=>{
   const timed=parseLyrics(text);
   const result=alignCatalogLyrics(local,timed,model,alignment);
   alignment?.onEvidence?.({...metadata,lyricId,word:timed.some(line=>line.words?.length),matched:Boolean(result),offset:result?.recordingOffset});
   return result&&{...result,model,recording:{provider:row.source,id:row.rid,album:row.album,duration:row.duration,lyricId,format}};
  };
  if(row.source==='kg'&&alignment?.checkSections){
   let result;
   await fetchOnlineLyrics(row,(url,opts)=>json(url,{...opts,signal},request),{checkKrc:(text,id)=>{
    const candidate=verify(text,id,'krc');
    if(candidate&&(!result||candidate.alignedLines>result.alignedLines))result=candidate;
    return result?.coverage===1;
   }});
   if(!result)alignment?.onEvidence?.({...metadata,word:false,matched:false});
   return result;
  }
  let lyricId,format;
  const text=await fetchOnlineLyrics(row,(url,opts)=>json(url,{...opts,signal},request),{onPick:(id,type)=>{lyricId=id;format=type;}});
  return verify(text,lyricId,format);
 };
 let best;
 const pick=result=>{
  if(result&&(!best||result.alignedLines>best.alignedLines))best=result;
  return result&&(!alignment?.checkSections||result.coverage===1);
 };
 try{
  const kg=await json("https://songsearch.kugou.com/song_search_v2?"+new URLSearchParams({keyword:query,page:"1",pagesize:"12",platform:"WebFilter"}),options,request);
  const matches=nearest((kg.data?.lists||[]).filter(row=>row.FileHash).map(row=>({source:"kg",rid:row.FileHash,title:row.SongName,artist:row.SingerName,album:row.AlbumName,duration:Number(row.Duration)})));
  for(const match of matches){const result=await resolve(match,"酷狗逐字歌词").catch(()=>null);if(pick(result))return result;}
 }catch{}
 signal?.throwIfAborted();
 try{
  const wy=await json("https://music.163.com/api/search/get/web?"+new URLSearchParams({s:query,type:"1",limit:"12",offset:"0"}),{...options,headers:{Referer:"https://music.163.com/"}},request);
  const matches=nearest((wy.result?.songs||[]).filter(row=>row.id).map(row=>({source:"wy",rid:String(row.id),title:row.name,artist:(row.artists||[]).map(artist=>artist.name).join(" / "),album:row.album?.name,duration:Number(row.duration)/1000})));
  for(const match of matches){const result=await resolve(match,"网易云逐字歌词").catch(()=>null);if(pick(result))return result;}
 }catch(error){if(!best)throw error;}
 signal?.throwIfAborted();
 return best||null;
}
