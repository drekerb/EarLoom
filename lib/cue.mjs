// CUE describes tracks in existing audio files; it never owns or rewrites them.
export function parseCue(text) {
  const tracks=[];let file='',album='',artist='',current;
  const value=s=>s.trim().replace(/^"(.*)"$/, '$1');
  for(const line of String(text).replace(/^\uFEFF/,'').split(/\r?\n/)){
    let m;
    if(m=/^\s*FILE\s+("[^"]+"|.+?)\s+(?:WAVE|MP3|AIFF|BINARY|MOTOROLA)\s*$/i.exec(line)){
      file=value(m[1]).replaceAll('\\','/');current=null;
      if(!file||/^(?:\/|[a-z]:)/i.test(file)||file.split('/').includes('..'))throw Error('CUE 音频引用必须位于所选文件夹内');
    }else if(m=/^\s*TRACK\s+(\d+)\s+(\S+)/i.exec(line)){
      if(m[2].toUpperCase()!=='AUDIO')throw Error('暂不支持包含数据轨的 CUE');
      if(!file)throw Error('CUE 曲目缺少 FILE');
      current={file,number:Number(m[1]),title:'',artist,album,start:null,end:null};tracks.push(current);
    }else if(m=/^\s*(TITLE|PERFORMER)\s+(.+)$/i.exec(line)){
      const field=m[1].toUpperCase()==='TITLE'?'title':'artist';
      if(current)current[field]=value(m[2]);else if(field==='title')album=value(m[2]);else artist=value(m[2]);
    }else if(m=/^\s*INDEX\s+01\s+(\d+):(\d{2}):(\d{2})\s*$/i.exec(line)){
      if(!current||Number(m[2])>=60||Number(m[3])>=75)throw Error('CUE 时间索引无效');
      if(current.start!==null)throw Error('CUE 曲目重复 INDEX 01');
      current.start=Number(m[1])*60+Number(m[2])+Number(m[3])/75;
    }
  }
  if(!tracks.length||tracks.length>1000)throw Error('CUE 没有音轨或曲目过多');
  const seen=new Set();
  for(let i=0;i<tracks.length;i++){
    const t=tracks[i];if(t.start===null||seen.has(t.number))throw Error('CUE 缺少 INDEX 01 或轨号重复');seen.add(t.number);
    const next=tracks.slice(i+1).find(n=>n.file.toLowerCase()===t.file.toLowerCase());
    if(next){if(next.start===null||next.start<=t.start)throw Error('CUE 同一文件中的时间必须递增');t.end=next.start;}
    t.title||=`音轨 ${String(t.number).padStart(2,'0')}`;
  }
  return tracks;
}
