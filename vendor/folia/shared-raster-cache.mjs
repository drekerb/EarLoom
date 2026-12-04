let liveBytes=0;
export const sharedRasterBytes=()=>liveBytes;
// Identical live lyric lines share one full-resolution raster, including shaping.
// No idle cache: the final owner immediately releases both CPU and GPU storage.
export function createSharedRasterCache(){
 const entries=new Map();
 return {acquire(key,build){
  let entry=entries.get(key);
  if(!entry){entry={value:build(),owners:0};entries.set(key,entry);liveBytes+=Number(entry.value.byteSize)||0;}
  entry.owners++;let released=false;
  return {...entry.value,destroy(){if(released)return;released=true;if(--entry.owners===0){entries.delete(key);liveBytes-=Number(entry.value.byteSize)||0;entry.value.destroy();}}};
 }};
}
