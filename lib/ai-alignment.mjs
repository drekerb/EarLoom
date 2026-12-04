import {Converter} from 'opencc-js';
import {isLyricCredit,isTrackHeading} from './lyrics.mjs';
const simplify=Converter({from:'t',to:'cn'});
// Match recognised word boundaries to the supplied lyric, preserving audio gaps.
// No timing is invented for a character that was not recognised confidently.
const units=text=>Array.from(simplify(String(text||'').normalize('NFKC'))).filter(c=>/[\p{L}\p{N}]/u.test(c)).map(c=>c.toLowerCase());
export function alignRecognisedLyrics(lines,chunks,{strict=false,track,duration}={}){
 const recognised=[];for(const [group,chunk]of chunks.entries()){const [start,end]=chunk.timestamp||[];if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)continue;for(const char of units(chunk.text))recognised.push({char,start,end,group});}
 const groupSizes=new Map();for(const entry of recognised)groupSizes.set(entry.group,(groupSizes.get(entry.group)||0)+1);
 const output=[];let cursor=0,total=0,matched=0,added=0;
 const vocals=lines.filter(line=>line.text&&!line.instrumental&&!line.introInfo&&!isLyricCredit(line.text)&&!isTrackHeading(line,track));
 const nextTimes=new Map(vocals.map((line,index)=>[line,vocals[index+1]?.time??duration??Infinity]));
 for(const line of lines){if(line.words?.length){output.push(strict?line:{...line,timingMode:'provided'});continue;}const chars=units(line.text);total+=chars.length;
  if(strict&&(!nextTimes.has(line)||chars.length<4)){output.push(line);continue;}
  if(!chars.length||/作词|作曲|编曲|制作人|录音|混音|出品/.test(line.text)){output.push({...line,timingMode:line.words?.length?'provided':'line'});continue;}
  const candidates=[];const boundary=nextTimes.get(line)??Infinity;
  for(let i=cursor;i<recognised.length;i++){const r=recognised[i];if(r.start>(strict?Math.min(line.time+15,boundary+.18):line.time+14))break;if((strict?r.start>=line.time-.75:r.end>=line.time-10))candidates.push({...r,index:i});}
  // Local sequence alignment anchored by the original line time prevents a
  // repeated chorus from accidentally borrowing timestamps from another verse.
  const n=chars.length,m=candidates.length,dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)dp[i][j]=chars[i-1]===candidates[j-1].char?dp[i-1][j-1]+1:Math.max(dp[i-1][j],dp[i][j-1]);
  const pairs=[];let i=n,j=m;while(i&&j){if(chars[i-1]===candidates[j-1].char){pairs.push([i-1,candidates[j-1]]);i--;j--;}else if(dp[i-1][j]>=dp[i][j-1])i--;else j--;}
  pairs.reverse();const coverage=pairs.length/Math.max(1,n);
  if(coverage<.85||pairs[0]?.[0]!==0||pairs.at(-1)?.[0]!==n-1){output.push({...line,timingMode:line.words?.length?'provided':'line',alignmentCoverage:coverage});continue;}
  if(strict&&(pairs.length!==n||Math.abs(pairs[0][1].start-line.time)>.75||
   pairs.at(-1)[1].end>boundary+.18||pairs.some(([,r],index)=>groupSizes.get(r.group)!==1||r.end-r.start<.035||r.end-r.start>4||
   index>0&&(r.index!==pairs[index-1][1].index+1||r.start<pairs[index-1][1].end-.025)))){
   output.push(line);continue;
  }
  const byChar=new Map(pairs),words=[];let k=0,complete=true;
  for(const character of Array.from(line.text)){if(!/[\p{L}\p{N}]/u.test(character)){words.push({text:character,time:words.at(-1)?.end??pairs[0][1].start,end:words.at(-1)?.end??pairs[0][1].start,source:'ai'});continue;}const r=byChar.get(k++);if(!r){complete=false;break;}words.push({text:character,time:r.start,end:r.end,source:'ai'});}
  // Partial character mappings remain line based; filling missing times by
  // interpolation would reintroduce the fixed-speed behaviour being removed.
  if(!complete){output.push({...line,timingMode:line.words?.length?'provided':'line',alignmentCoverage:coverage});continue;}
  cursor=pairs.at(-1)[1].index+1;matched+=pairs.length;added++;output.push({...line,time:pairs[0][1].start,words,timingMode:'aligned',alignmentCoverage:coverage});
 }
 return{lines:output.sort((a,b)=>a.time-b.time),coverage:total?matched/total:0,alignedLines:added,totalLines:lines.length};
}
