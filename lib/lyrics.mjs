export function parseLyrics(source = '', options) {
  source=String(source??'');
  const rows = [];
  const offset = Number(source.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  for (const line of source.split(/\r?\n/)) {
    const tags = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const raw=line.replace(/\[[^\]]*\]/g,'');
    const text=raw.replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g,'').trim();
    const markers=[...raw.matchAll(/<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>([^<]*)/g)].filter(m=>Number(m[2])<60).map(m=>({time:Math.max(0,Number(m[1])*60+Number(m[2])+Number('0.'+(m[3]||'0'))+offset),text:m[4]}));
    const words=[];
    for(const marker of markers){
      if(marker.text){words.push(marker);continue;}
      const previous=words.at(-1);
      if(previous&&previous.end===undefined&&marker.time>=previous.time)previous.end=marker.time;
    }

    const leading=words.length?raw.split(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/,1)[0]:'';
    for (const match of tags) {
      const seconds = Number(match[2]);
      if (seconds >= 60) continue;
      const time=Math.max(0, Number(match[1]) * 60 + seconds + Number('0.' + (match[3] || '0')) + offset);
      const timed=leading.trim()?[{time,text:leading.trimStart()},...words]:words;
      rows.push({time,text,...(timed.length?{words:timed}:{})});
    }
  }
  const author=source.match(/^\[au:([^\]\r\n]+)\]$/im)?.[1]?.trim();
  if(author)rows.unshift({time:0,text:'作者：'+author});
  return normalizeLyrics(rows.sort((a, b) => a.time - b.time),options);
}

const translationPrefix=/^(?:译(?:文)?|translation)\s*[:：]\s*/i;
const eastAsian=/\p{Script=Han}/u;
const latin=/\p{Script=Latin}/u;
const kana=/[\p{Script=Hiragana}\p{Script=Katakana}]/u;

// Each original line owns playback timing. Translations only decorate that line.
export function normalizeLyrics(lines,{lineOnly=false}={}){
  if(!Array.isArray(lines))return [];
  const result=[];
  let pending=[];
  const append=(index,text)=>{
    const original=result[index];
    const old=typeof original.translation==='string'?original.translation:'';
    if(text&&text!==old&&text!==original.text)result[index]={...original,translation:old?old+' / '+text:text};
  };
  for(const line of lines){
    const text=String(line?.text||'').trim();
    const prev=result.at(-1);
    const near=prev&&Math.abs(prev.time-line.time)<.035;
    const companion=line.translation===true||line.isTranslation===true||translationPrefix.test(text)||
      Boolean(near&&!isLyricCredit(text)&&eastAsian.test(text)&&!kana.test(text)&&!line.words?.length&&latin.test(prev.text)&&!eastAsian.test(prev.text));
    if(companion){
      const translation=text.replace(translationPrefix,'');
      if(near&&prev.text&&!prev.instrumental&&!isLyricCredit(prev.text))append(result.length-1,translation);
      else if(translation)pending.push({
        time:line.time,translation,fallback:prev?.text&&!prev.instrumental&&!isLyricCredit(prev.text)?result.length-1:-1
      });
      continue;
    }
    result.push(lineOnly&&!line.words?.length&&!line.lineOnly?{...line,lineOnly:true}:line);
    const ownsTranslation=text&&!line.instrumental&&!isLyricCredit(text);
    pending=pending.filter(item=>{
      if(ownsTranslation&&Math.abs(line.time-item.time)<.035){
        append(result.length-1,item.translation);
        return false;
      }
      if(line.time-item.time<.035)return true;
      if(item.fallback>=0)append(item.fallback,item.translation);
      return false;
    });
  }
  for(const item of pending)if(item.fallback>=0)append(item.fallback,item.translation);
  return result;
}

const instrumentalCue=/^(?:[♪♫♬♩\s]+|[（(【\[]?\s*(?:间奏|前奏|尾奏|instrumental(?: break)?|interlude)\s*[）)】\]]?)$/i;

const creditCue=/^(?:词|曲|作词|作曲|作者|编曲|演唱|原唱|翻唱|歌手|(?:配唱)?制作人|制作统筹|制作助理|弦乐(?:编写|编配)?|吉他|贝斯|曼陀林|鼓(?:手)?|和声|录音(?:师|室)?|混音(?:师|室)?|母带(?:工程师|处理|师|室)?|监制|出品(?:方)?|发行(?:方)?|策划|(?:总)?企划|封面(?:设计)?|文案|(?:艺人)?统筹|音乐项目总监|OP|SP)\s*[:：]/iu;
const englishCredit=/^(?:(?:production coordination|arrangement(?:, keyboards & programming)?|drums|bass|guitar|programmed|mastering|strings|recording studio|mixed by|master engineer|engineer)\s*[:：]|(?:strings arranged|vocals recorded|recorded at|engineered by|mixed (?:by|at)|mastered at)\b)/iu;
export const isLyricCredit=text=>creditCue.test(text)||englishCredit.test(text);
export function lyricSongDetails(track,source=''){
 const credits=[...new Set(parseLyrics(source).filter(line=>isLyricCredit(line.text)).map(line=>line.text))];
 return [track?.artist,track?.album,...credits].filter(detail=>detail&&detail!==track?.title);
}
export function isTrackHeading(line,track){
 if(line.time>5||!track?.title||!track.artist)return false;
 const normalize=value=>String(value).normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
 const parts=String(line.text).split(/\s+[-–—·]\s+/u).map(normalize);
 if(parts.length!==2)return false;
 const title=normalize(track.title),artist=normalize(track.artist);
 return parts[0]===artist&&parts[1]===title||parts[0]===title&&parts[1]===artist;
}

// Preserve explicit gaps and stop holding previous lines across long instrumental sections.
export function playbackLyricTimeline(lines,{lineOnly=false,track}={}){
 const source=normalizeLyrics(lines,{lineOnly});
 if(!source.some(line=>line.text&&!instrumentalCue.test(line.text)))return [];
 const result=[];
 const hasOpeningCredits=Boolean(track?.title)&&source.some(line=>line.time<=5&&isLyricCredit(line.text));
 const gap=time=>{
  if(result.at(-1)?.instrumental)return;
  result.push({time,text:'',instrumental:true});
 };
 if(source[0].time>=1.25)gap(0);
 for(const [index,line] of source.entries()){
  const titleCard=hasOpeningCredits&&line.time<=.1&&!line.words?.length&&line.text===track.title;
  if(titleCard||line.instrumental||line.introInfo||!line.text||instrumentalCue.test(line.text)||isLyricCredit(line.text)||isTrackHeading(line,track)){gap(line.time);continue;}
  result.push(line);
  const next=source[index+1];
  const words=line.words||[];
  const last=words.findLast(word=>word.text.trim());
  const explicitEnd=last&&(last.end??words.find(word=>!word.text.trim()&&word.time>last.time)?.time);
  if(Number.isFinite(explicitEnd)&&explicitEnd>line.time&&(!next||next.time-explicitEnd>=1.2)){
   gap(explicitEnd);
  }else if(!words.length&&next&&next.time-line.time>=9){
   const estimatedEnd=line.time+Math.max(3,Math.min(7,Array.from(line.text).length*.23));
   if(next.time-estimatedEnd>=2)gap(estimatedEnd);
  }
 }
 const first=result.findIndex(line=>!line.instrumental),last=result.findLastIndex(line=>!line.instrumental);
 for(const [index,line] of result.entries()){
  if(line.instrumental)line.breakKind=index<first?'intro':index>last?'outro':'interlude';
 }
 if(first<0)return [];
 const vocals=result[first];
 if(track?.title&&vocals?.time>0){
  const isOpeningCredit=line=>line.time<vocals.time&&isLyricCredit(line.text);
  const credits=source.filter(isOpeningCredit);
  if(!credits.length&&track.lyrics)credits.push(...parseLyrics(track.lyrics).filter(isOpeningCredit));
  const unique=[...new Map(credits.map(line=>[line.text,line])).values()].sort((a,b)=>a.time-b.time);
  const singer=track.artist&&!unique.some(line=>/^(?:演唱|歌手)\s*[:：]/u.test(line.text));
  const prelude=[];
  if(!unique.length||unique[0].time>0)prelude.push({time:0,text:track.title,introInfo:true,titleCard:true});
  for(let i=0;i<unique.length;){
   const start=i,time=unique[i].time;
   while(i<unique.length&&unique[i].time===time)i++;
   const room=(unique[i]?.time??vocals.time)-time;
   const slots=i-start+(i===unique.length&&singer?1:0);
   for(let n=start;n<i;n++)prelude.push({time:time+room*(n-start)/slots,text:unique[n].text,introInfo:true});
  }
  if(singer){
   const last=prelude.at(-1)?.time??0;
   prelude.push({time:last+(vocals.time-last)*.6,text:'演唱：'+track.artist,introInfo:true});
  }
  return prelude.concat(result.slice(first));
 }
 return result;
}
