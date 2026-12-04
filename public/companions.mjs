export const normalize=name=>String(name||'').normalize('NFKC').toLowerCase().replace(/[–—_]/g,'-').replace(/\s*-\s*/g,'-').replace(/\s+/g,' ').trim();
export function decodeLyrics(buffer){const data=new Uint8Array(buffer);if(data[0]===255&&data[1]===254)return new TextDecoder('utf-16le').decode(data.subarray(2));if(data[0]===254&&data[1]===255)return new TextDecoder('utf-16be').decode(data.subarray(2));const text=new TextDecoder('utf-8').decode(data);return text.includes('\ufffd')?new TextDecoder('gb18030').decode(data):text;}
export function location(file){const path=(file.webkitRelativePath||file.relativePath||file.name).replaceAll('\\','/');const cut=path.lastIndexOf('/');return {dir:path.slice(0,cut+1),stem:path.slice(cut+1).replace(/\.[^.]+$/,''),path};}
export const coverFile=/\.(jpe?g|png|webp|bmp|gif|tiff?|avif|hei[cf])$/i;
export function indexCompanions(files){const index={lyrics:new Map(),images:new Map()};for(const f of files){const kind=/\.lrc$/i.test(f.name)?'lyrics':coverFile.test(f.name)?'images':null;if(!kind)continue;const key=normalize(location(f).stem);const list=index[kind].get(key)||[];list.push(f);index[kind].set(key,list);}return index;}
export function companions(file,track,files){
  const index=Array.isArray(files)?indexCompanions(files):files;
  const here=location(file),issues=[];
  const original=normalize(here.stem),title=normalize(track.title),artist=normalize(track.artist);
  const names=[original,...(artist&&title?[artist+'-'+title,title+'-'+artist]:[]),title].filter(Boolean);
  function choose(kind,keys,folderOnly=false){
    for(const key of [...new Set(keys)]){
      const candidates=index[kind].get(key)||[];
      const local=candidates.filter(f=>location(f).dir===here.dir);
      if(local.length===1)return local[0];
      if(local.length>1){issues.push('同目录有多份匹配文件：'+key);return null;}
      if(!folderOnly&&candidates.length===1)return candidates[0];
      if(!folderOnly&&candidates.length>1){issues.push('跨目录匹配不唯一：'+key);return null;}
    }
    return null;
  }
  return {lyrics:choose('lyrics',names),cover:choose('images',[original],true),portrait:artist?choose('images',[artist],true):null,issues};
}
