// Timelines are cached per parsed line, never rebuilt on an animation frame.
const timelines=new WeakMap();
const graphemes=text=>Array.from(text||'');
export function lyricTimings(lines,index,duration=0){
 const line=lines[index];if(!line)return{glyphs:[],end:0,precise:false};
 let next=index+1;
 while(next<lines.length&&lines[next].time<=line.time)next++;
 const boundary=lines[next]?.time??(duration>line.time?duration:line.time+6);
 const cached=timelines.get(line);if(cached?.boundary===boundary)return cached.value;
 const chars=graphemes(line.text),glyphs=[];
 if(line.words?.length){
  let offset=0;
  for(let w=0;w<line.words.length;w++){
   const word=line.words[w],pieces=graphemes(word.text);if(!pieces.length)continue;
   const start=Math.max(line.time,word.time),end=Math.max(start+.025,word.end??line.words[w+1]?.time??Math.min(boundary,start+Math.max(.25,Math.min(2,pieces.length*.42))));
   // Keep whitespace preceding a timed word at that word's onset.
   const at=line.text.indexOf(word.text,offset);
   while(at>=0&&offset<at){const char=String.fromCodePoint(line.text.codePointAt(offset));glyphs.push({text:char,start,end:start+.025});offset+=char.length;}
   // Spaces attached to a timed word are layout, while a separate timed space retains its interval.
   const wholeWord=word.source==='ai';
   const visible=wholeWord?0:pieces.filter(piece=>piece.trim()).length;
   const count=visible||pieces.length;
   let consumed=0;
   const boundaryAt=part=>part===count?end:start+(end-start)*part/count;
   for(const text of pieces){
    const layout=visible&&!text.trim();
    const begin=boundaryAt(consumed);
    if(!layout)consumed++;
    glyphs.push({text,start:wholeWord?start:begin,end:wholeWord?end:boundaryAt(consumed)});
   }
   offset=Math.max(offset,at>=0?at+word.text.length:offset+word.text.length);
  }
  if(glyphs.length<chars.length){const start=glyphs.at(-1)?.end??line.time;for(let i=glyphs.length;i<chars.length;i++)glyphs.push({text:chars[i],start,end:start+.05});}
 }else{
  // LRC supplies only line onsets. Do not stretch a short phrase across a long
  // instrumental gap. This is explicitly an estimate, not forced alignment.
  const weights=chars.map(c=>/\s/u.test(c)?0:/[，。！？、,.!?;；:：]/u.test(c)?.25:1),total=weights.reduce((a,b)=>a+b,0)||1;
  const gap=Math.max(.12,boundary-line.time),span=Math.max(.12,Math.min(gap*.9,gap>6&&!line.introInfo?Math.max(1,Math.min(6,total*.42)):gap*.9));
  let units=0;for(let i=0;i<chars.length;i++){const start=line.time+span*units/total;units+=weights[i];glyphs.push({text:chars[i],start,end:Math.max(start+.025,line.time+span*units/total)});}
 }
 const value={glyphs,end:glyphs.at(-1)?.end??line.time,precise:Boolean(line.words?.length)};timelines.set(line,{boundary,value});return value;
}
export function lyricProgress(lines,index,position,duration=0){
 const timeline=lyricTimings(lines,index,duration),count=timeline.glyphs.length;if(!count)return{percent:0,precise:timeline.precise,revealed:0,current:-1,end:timeline.end};
 let units=0,revealed=0,current=-1;
 for(let i=0;i<count;i++){const g=timeline.glyphs[i];if(position>=g.start){revealed=i+1;if(position<g.end)current=i;}units+=g.end===g.start?Number(position>=g.start):Math.max(0,Math.min(1,(position-g.start)/Math.max(.025,g.end-g.start)));}
 return{percent:Math.max(0,Math.min(100,units/count*100)),precise:timeline.precise,revealed,current,end:timeline.end};
}

// Label bilingual companion lines without changing source text or word timings.
export function isTranslationLine(lines,index){
 const line=lines[index],text=String(line?.text||'').trim();
 if(!text||/^译[：:]/.test(text))return false;
 if(line.translation===true||line.isTranslation===true)return true;
 if(!/[\u3400-\u9fff]/u.test(text)||/[\u3040-\u30ff]/u.test(text))return false;
 for(let i=index-1;i>=0&&Math.abs(lines[i].time-line.time)<.02;i--){
  if(/[\u3040-\u30ffA-Za-z]/u.test(String(lines[i].text||'')))return true;
 }
 return false;
}

// Presentation for gaps only. In-line pauses keep the active lyric and its glyph state.
export function lyricFallbackPhase(lines,index){
 if(!lines.length)return 'no-lyrics';
 const line=lines[index];
 if(!line)return 'intro';
 if(line.introInfo)return 'intro';
 return line.instrumental?(line.breakKind||'intro'):'';
}

// Display breaks hold a previous line. Its glyph timings stay on the original clock.
export function holdFinishedLyric(lines,index,time,duration){
 const gap=line=>line?.instrumental&&(line.breakKind==='interlude'||line.breakKind==='outro');
 let held=index;
 if(gap(lines[index]))held--;
 else if(gap(lines[index-1])){
  const first=lyricTimings(lines,index,duration).glyphs.find(glyph=>glyph.text.trim());
  if(first&&time<first.start)held=index-2;
 }
 if(held===index&&!gap(lines[index+1]))return null;
 while(held>=0&&lines[held]?.instrumental)held--;
 const line=lines[held];
 if(!line?.text||line.introInfo)return null;
 const last=lyricTimings(lines,held,duration).glyphs.findLast(glyph=>glyph.text.trim());
 if(!last||held===index&&time<last.end)return null;
 return {index:held,time:Math.min(time,last.end)};
}

// Folia's ending rule: a track that played to its end is an outro, not a user pause. The stage
// keeps its own clock there, so the last frame must not be frozen like a paused player.
export function playbackEnded(state){
 return Boolean(state&&Number.isFinite(state.duration)&&state.duration>2&&state.paused&&Number.isFinite(state.time)&&state.time>=state.duration-.35);
}

export function lyricBreak(lines,index,position,duration,progress){
 const line=lines[index];
 if(!line)return 'intro';
 if(line.introInfo)return 'intro';
 if(line.instrumental)return line.breakKind||'intro';
 const timing=lyricTimings(lines,index,duration);
 if(!timing.precise||!timing.glyphs.length)return '';
 const {revealed}=progress||lyricProgress(lines,index,position,duration);
 const previous=timing.glyphs[revealed-1],next=timing.glyphs[revealed];
 if(previous&&next&&next.start-previous.end>=2.4&&position>=previous.end&&position<next.start)return 'pause';
 return '';
}
