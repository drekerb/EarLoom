import {parseLyrics,isLyricCredit,isTrackHeading} from './lyrics.mjs';
import {inflateSync} from 'node:zlib';
import {Converter} from 'opencc-js';
import {scoreCandidate, calculateTitleScore, calculateArtistScore, textDifference} from './lyric-match.mjs';

const simplify=Converter({from:'t',to:'cn'});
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

const comparable=text=>simplify(String(text||"").normalize("NFKC")).toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const comparableSpacing=text=>simplify(String(text||"").normalize("NFKC")).replace(/\s/gu,"");
// KRC/LRC sometimes carry section labels ("Hook：Aioz", "Verse1：...") as timed rows.
// They are not lyrics and must not dilute alignment coverage.
const sectionHeading=/^(?:intro|verse|chorus|pre[- ]?chorus|hook|bridge|outro|refrain|rap|spoken|主歌|副歌|预副歌|桥段|间奏|尾奏|前奏|导歌|过渡|说唱)\s*\d*\s*(?:[:：].*)?$/i;
const ignorableLyric=text=>!comparable(text)||isLyricCredit(text)||sectionHeading.test(String(text||'').trim());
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
 const byText=new Map(),byMerge=new Map();
 const index=(map,key,row)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(row);};
 for(let at=0;at<timed.length;at++){
  const row=timed[at],key=comparable(row.text);
  if(!key||ignorableLyric(row.text)||!row.words?.length)continue;
  index(byText,key,row);
  // 源歌词常把一句按换气处拆成相邻两行（“背后有告别的路口”+“温暖每个日落”），
  // 本地歌词则是一整句。按拼接后的文本再登记一次，逐字时间保持不变。
  // 长句可能被拆成三段，最多合并三行；只有文本完全一致才会命中。
  let merged=key,words=[...row.words];
  for(let span=1;span<=3&&at+span<timed.length;span++){
   const next=timed[at+span],nextKey=comparable(next.text);
   if(!nextKey||ignorableLyric(next.text)||!next.words?.length)break;
   merged+=nextKey;words=[...words,...next.words];
   index(byMerge,merged,{...row,text:row.text+next.text,words,end:next.words.at(-1)?.end??row.end});
  }
 }
 let total=0,matched=0,retained=0,last=-1;
 const anchors=[];
 const lines=local.map(line=>{
  const key=comparable(line.text);
  if(!key||ignorableLyric(line.text))return line;
  total++;
  let best,delta=maxDelta;
  for(const row of byText.get(key)||[]){
   const distance=Math.abs(row.time-line.time);
   if(row.time<=last||distance>delta||comparableSpacing(row.text)!==comparableSpacing(line.text))continue;
   best=row;delta=distance;
  }
  if(!best)for(const row of byMerge.get(key)||[]){
   const distance=Math.abs(row.time-line.time);
   if(row.time<=last||distance>delta)continue;
   best=row;delta=distance;
  }
  anchors.push(Boolean(best));
  if(best)last=best.time;
  if(line.words?.length){retained++;return line;}
  if(!best)return line;
  matched++;
  return {...line,time:best.time,words:best.words,timingMode:"catalog"};
 });
 const hits=anchors.filter(Boolean).length;
 // 整首歌词里常夹着段落标题、重复的英文译名或没被平台收录的即兴句；
 // 大曲库不能用 80% 的硬门槛把这些歌整首丢掉。短样本仍然要求近乎全中。
 const required=total>=20?.55:.85;
 const minimum=total>=20?Math.max(8,Math.ceil(total*.55)):Math.min(4,total);
 if(!matched||hits<minimum||hits/total<required)return null;
 if(checkSections){
  const half=Math.ceil(anchors.length/2);
  if([anchors.slice(0,half),anchors.slice(half)].some(section=>section.filter(Boolean).length<section.length*.6))return null;
 }
 return {lines:lines.sort((a,b)=>a.time-b.time),coverage:(matched+retained)/total,alignedLines:matched,retainedLines:retained,wordLines:matched+retained,totalLines:total,model};
}

export function matchExactRecordingLines(local,timed,track,duration){
 const heading=line=>line.time<5&&track?.title&&track?.artist&&
  comparable(line.text).includes(comparable(track.title))&&comparable(line.text).includes(comparable(track.artist));
 const instrumental=/^(?:[♪♫♬♩\s]+|[（(【\[]?\s*(?:间奏|前奏|尾奏|instrumental(?: break)?|interlude)\s*[）)】\]]?)$/i;
 const vocal=rows=>rows.filter(line=>line.text&&!instrumental.test(line.text)&&!isLyricCredit(line.text)&&!heading(line)&&
  !isTrackHeading(line.time<5?{...line,text:line.text.replace(/\s*\([^()]+\)\s*$/u,'')}:line,track)&&comparable(line.text));
 const base=vocal(local),candidate=vocal(timed);
 if(base.length<12||candidate.length<12||base.some(line=>line.words?.length)||candidate.some(line=>!line.words?.length))return null;
 const tail=candidate.at(-1);
 if(!(duration>0)||tail.time>duration||tail.words.at(-1).end>duration+.1)return null;
 // Recognize different line breaks only for a file-hash verified recording.
 // Use the existing row anchors plus the complete sung text, not song title alone.
 const combined=rows=>rows.map(line=>comparable(line.text)).join('');
 const left=combined(base),right=combined(candidate);
 if(textDifference(left,right)<0.985)return null;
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
 return {lines:[...local.filter(line=>isLyricCredit(line.text)),...candidate].sort((a,b)=>a.time-b.time),model:'同一音频的逐字歌词',coverage:1,alignedLines:candidate.length,retainedLines:0,wordLines:candidate.length,totalLines:candidate.length};
}

const sourceModel={kg:'酷狗逐字歌词',wy:'网易云逐字歌词',lrclib:'Lrclib 同步歌词'};
const sourcePriority={kg:2,wy:2,lrclib:1};

function candidateRows(rows){
 return rows.map(row=>{
  const duration=Number(row.duration);
  return {...row,duration:Number.isFinite(duration)&&duration>0?duration:0};
 });
}

async function kugouSearch(json,query,options,request){
 const j=await json('https://songsearch.kugou.com/song_search_v2?'+new URLSearchParams({keyword:query,page:'1',pagesize:'12',platform:'WebFilter'}),options,request);
 return candidateRows((j.data?.lists||[]).filter(row=>row.FileHash).map(row=>({
  source:'kg',rid:row.FileHash,title:row.SongName,artist:row.SingerName,album:row.AlbumName,duration:Number(row.Duration)
 })));
}

async function neteaseSearch(json,query,options,request){
 const j=await json('https://music.163.com/api/search/get/web?'+new URLSearchParams({s:query,type:'1',limit:'12',offset:'0'}),{...options,headers:{Referer:'https://music.163.com/'}},request);
 return candidateRows((j.result?.songs||[]).filter(row=>row.id).map(row=>({
  source:'wy',rid:String(row.id),title:row.name,artist:(row.artists||[]).map(artist=>artist.name).join(' / '),album:row.album?.name,duration:Number(row.duration)/1000
 })));
}

async function lrclibSearch(json,track,options,request){
 const params={track_name:track.title};
 if(track.artist)params.artist_name=track.artist;
 if(track.album)params.album_name=track.album;
 try{
  const rows=await json('https://lrclib.net/api/search?'+new URLSearchParams(params),{...options,headers:{'User-Agent':'EarLoom/1.1.1 (https://github.com/drekerb/EarLoom)',...(options?.headers||{})}},request);
  return candidateRows((Array.isArray(rows)?rows:[]).filter(row=>row.syncedLyrics).map(row=>({
   source:'lrclib',rid:String(row.id),title:row.trackName,artist:row.artistName,album:row.albumName,duration:Number(row.duration),syncedLyrics:row.syncedLyrics
  })));
 }catch{return [];}
}

export async function searchLyricCandidates(track,{json,signal,durationTolerance=4,includeLrclib=true}={}){
 if(!track?.title)return [];
 const options={signal},request={timeout:5000,retries:0};
 const run=async query=>{
  const searches=await Promise.allSettled([
   kugouSearch(json,query,options,request),
   neteaseSearch(json,query,options,request),
   ...(includeLrclib?[lrclibSearch(json,track,options,request)]:[]),
  ]);
  return searches.flatMap(result=>result.status==='fulfilled'?result.value:[]);
 };
 let rows=await run((track.title+' '+(track.artist||'')).trim());
 if(rows.length<3&&track.artist)rows=rows.concat(await run(track.title));
 const seen=new Set(),candidates=[];
 for(const row of rows){
  const key=row.source+':'+row.rid;
  if(seen.has(key))continue;
  seen.add(key);
  const scored=scoreCandidate(track,row,{durationTolerance});
  if(scored.rejected||scored.score<45)continue;
  candidates.push({...row,...scored,durationGap:track.duration&&row.duration?Math.abs(track.duration-row.duration):99});
 }
 return candidates.sort((a,b)=>b.score-a.score||sourcePriority[b.source]-sourcePriority[a.source]||a.durationGap-b.durationGap);
}

export function candidateAcceptable(track,candidate,{minScore=70}={}){
 if(!candidate||candidate.rejected||candidate.score<minScore)return false;
 if(candidate.titleScore<40)return false;
 if(candidate.artistScore===null||candidate.artistScore===undefined){
  return candidate.titleScore>=95&&(candidate.albumScore===null||candidate.albumScore>=70);
 }
 if(candidate.artistScore>=60)return true;
 return candidate.titleScore>=98&&candidate.albumScore!==null&&candidate.albumScore>=80;
}

async function kugouLyricVariants(row,json,options,request){
 const search=await json('https://lyrics.kugou.com/search?'+new URLSearchParams({
  ver:'1',man:'yes',client:'pc',hash:row.rid,keyword:(row.artist||'')+' - '+(row.title||''),duration:String(Math.round((row.duration||0)*1000))
 }),options,request);
 const rows=(search.candidates||[]).map(candidate=>({...candidate,duration:Number(candidate.duration)/1000}));
 rows.sort((a,b)=>Math.abs(a.duration-(row.duration||0))-Math.abs(b.duration-(row.duration||0)));
 const variants=[];
 for(const candidate of rows.slice(0,3)){
  if(row.duration>0&&candidate.duration>0&&Math.abs(candidate.duration-row.duration)>4)continue;
  if(calculateTitleScore(row.title||'',candidate.song||'')<45)continue;
  for(const format of ['krc','lrc']){
   try{
    const result=await json('https://lyrics.kugou.com/download?'+new URLSearchParams({ver:'1',client:'pc',id:candidate.id,accesskey:candidate.accesskey,charset:'utf8',fmt:format}),options,request);
    if(!result.content)continue;
    const text=format==='krc'?krcToLrc(result.content):Buffer.from(result.content,'base64').toString('utf8');
    if(valid(text)){variants.push({text,word:format==='krc',lyricId:String(candidate.id)});break;}
   }catch{}
  }
 }
 return variants;
}

async function kugouLyrics(row,json,options,request){
 const variants=await kugouLyricVariants(row,json,options,request);
 return variants[0]||null;
}

async function neteaseLyrics(row,json,options,signal){
 const j=await json('https://music.163.com/api/song/lyric?'+new URLSearchParams({id:row.rid,lv:'-1',kv:'-1',tv:'-1',yv:'-1'}),{...options,headers:{Referer:'https://music.163.com/'}},signal);
 const karaoke=yrcToLrc(j.yrc?.lyric);
 if(valid(karaoke))return {text:karaoke,word:true,lyricId:row.rid};
 return valid(j.lrc?.lyric)?{text:j.lrc.lyric,word:false,lyricId:row.rid}:null;
}

export async function fetchLyricsForCandidate(candidate,{json,signal}={}){
 if(!candidate)return null;
 const options={signal},request={timeout:5500,retries:1};
 try{
  if(candidate.source==='kg')return await kugouLyrics(candidate,json,options,request);
  if(candidate.source==='wy')return await neteaseLyrics(candidate,json,options,request);
  if(candidate.source==='lrclib'&&valid(candidate.syncedLyrics))return {text:candidate.syncedLyrics,word:false,lyricId:candidate.rid};
 }catch{}
 return null;
}

function headerCompatible(track,text){
 const title=String(text||'').match(/^\[ti:([^\]]*)\]/im)?.[1]?.trim();
 const artist=String(text||'').match(/^\[ar:([^\]]*)\]/im)?.[1]?.trim();
 if(artist&&track.artist&&calculateArtistScore(track.artist,artist)<45)return false;
 if(title&&track.title){
  const score=calculateTitleScore(track.title,title);
  const version=/live|现场|演唱会|伴奏|纯音乐|inst|instrumental|remix|混音|翻唱|cover|demo|acoustic|钢琴/i;
  if(version.test(title)&&!version.test(track.title)&&score<85)return false;
  if(score<40)return false;
 }
 return true;
}

export async function fetchLyricsForTrack(track,{duration=0,json,signal,durationTolerance=4}={}){
 if(!track?.title||!track?.artist)return null;
 const probe={...track,duration:Number(duration)||Number(track.duration)||0};
 if(probe.duration<=0)return null;
 const candidates=await searchLyricCandidates(probe,{json,signal,durationTolerance});
 const top=candidates[0]?.score??0;
 const ordered=[...candidates].sort((a,b)=>{
  const wordA=a.source==='kg'||a.source==='wy'?1:0,wordB=b.source==='kg'||b.source==='wy'?1:0;
  const eligibleA=wordA&&a.score>=top-15?1:0,eligibleB=wordB&&b.score>=top-15?1:0;
  return eligibleB-eligibleA||b.score-a.score||a.durationGap-b.durationGap;
 });
 for(const candidate of ordered.slice(0,6)){
  if(!candidateAcceptable(probe,candidate))continue;
  const found=await fetchLyricsForCandidate(candidate,{json,signal});
  if(!found||!valid(found.text))continue;
  if(!headerCompatible(probe,found.text))continue;
  const lines=parseLyrics(found.text).filter(line=>!isLyricCredit(line.text));
  if(lines.length<4)continue;
  const tail=lines.at(-1);
  if(tail.time>probe.duration+90)continue;
  return {text:found.text,source:candidate.source,rid:candidate.rid,score:candidate.score,word:found.word,lyricId:found.lyricId,row:candidate};
 }
 return null;
}

export async function matchCatalogLyrics(track,duration,json,signal,alignment){
 if(!track.title||!track.artist||!Number.isFinite(duration)||duration<=0)return null;
 const local=(alignment?.lines||parseLyrics(track.lyrics||"")).filter(line=>!isTrackHeading(line,track));
 if(local.length<4||!local.some(line=>!line.words?.length&&!isLyricCredit(line.text)))return null;
 const candidates=await searchLyricCandidates({...track,duration},{json,signal,durationTolerance:6,includeLrclib:false});
 const ordered=candidates.filter(candidate=>candidate.source!=='lrclib'&&candidate.score>=55).slice(0,6);
 let best;
 for(const row of ordered){
  const options={signal},request={timeout:5500,retries:1};
  let variants=[];
  if(row.source==='kg')variants=await kugouLyricVariants(row,json,options,request).catch(()=>[]);
  else{
   const found=await fetchLyricsForCandidate(row,{json,signal}).catch(()=>null);
   if(found)variants=[found];
  }
  const model=sourceModel[row.source]||'在线歌词';
  for(const found of variants){
   if(!valid(found.text))continue;
   const timed=parseLyrics(found.text);
   let result=alignCatalogLyrics(local,timed,model,alignment);
   if(!result&&timed.some(line=>line.words?.length))result=matchExactRecordingLines(local,timed,track,duration);
   alignment?.onEvidence?.({source:row.source,id:row.rid,duration:row.duration,album:row.album,score:Math.round(row.score),lyricId:found.lyricId,word:timed.some(line=>line.words?.length),matched:Boolean(result),offset:result?.recordingOffset});
   if(result){
    // 选候选时看“最终可用的逐字行数”，而不是只看这次新补了多少行；
    // 否则本地已有大量逐字的候选会被一个只补了几行、但覆盖更差的候选挤掉。
    const score=r=>(Number(r.wordLines??r.alignedLines)||0)*1000+(Number(r.coverage)||0);
    if(!best||score(result)>score(best))best={...result,model,recording:{provider:row.source,id:row.rid,album:row.album,duration:row.duration,lyricId:found.lyricId,format:found.word?'word':'line',score:Math.round(row.score)}};
   }
  }
  if(best?.coverage===1&&best.recording.format==='word')return best;
 }
 return best||null;
}
