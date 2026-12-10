export function hasArtwork(track){return Boolean(track&&(track.cover||track.online));}
export function artworkUrl(track,small=false){if(!track)return '';if(track.coverSource==='online'&&track.cover)return track.cover;return track.online?`/api/online/tracks/${encodeURIComponent(track.id)}/image`:`/api/tracks/${encodeURIComponent(track.id)}/cover?v=${encodeURIComponent(track.cover||'')}${small?'&size=small':''}${track.coverSource==='album'?'&variant=album':''}${track.coverRevision?'&r='+encodeURIComponent(track.coverRevision):''}`;}
export function artworkKey(track){return hasArtwork(track)?track.id+':'+(track.online?track.image||'online':track.cover+(track.coverRevision?':'+track.coverRevision:'')):'';}

const mounts=new WeakMap();
// A failed/stale request must never remove the next song's artwork or poison its cache key.
export function mountArtwork(element,track,small=false,{className='cover-image',createImage=()=>document.createElement('img'),schedule=setTimeout,cancel=clearTimeout}={}){
 const key=artworkKey(track),previous=mounts.get(element);
 if(previous?.key===key&&previous.image?.parentNode===element){element.classList.add('has-cover');return;}
 if(previous?.timer)cancel(previous.timer);
 previous?.image?.remove();
 const state={key,image:null,timer:null,attempt:0};mounts.set(element,state);
 element.dataset.cover=key;element.classList.toggle('has-cover',Boolean(key));
 if(!key)return;
 const load=()=>{
  if(mounts.get(element)!==state)return;
  const image=createImage();state.image=image;image.className=className;image.alt=(track.title||'歌曲')+'的封面';image.decoding='async';
  image.onload=()=>{if(mounts.get(element)===state)element.classList.add('has-cover');};
  image.onerror=()=>{
   if(mounts.get(element)!==state)return;
   image.remove();element.classList.remove('has-cover');delete element.dataset.cover;
   if(state.attempt<2){state.attempt++;state.timer=schedule(load,state.attempt*1500);}
  };
  image.src=artworkUrl(track,small);element.append(image);
 };
 load();
}
