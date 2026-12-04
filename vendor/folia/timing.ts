import {lyricTimings} from '../../public/lyric-progress.mjs';

// Convert the same per-glyph timeline used by the window and taskbar.
export function toFoliaLines(lines,duration){
 return (lines||[]).map((line,index)=>{
  const timing=lyricTimings(lines,index,duration);
  const words=timing.glyphs.map(glyph=>({text:glyph.text,startTime:glyph.start,endTime:glyph.end}));
  return {instrumental:line.instrumental,translation:line.translation,romanization:line.romanization,alternateTexts:line.alternateTexts,fullText:line.text,startTime:line.time,endTime:timing.end,words,estimated:!timing.precise};
 });
}
