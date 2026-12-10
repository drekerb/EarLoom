function samplePalette(media){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=24;
 const context=canvas.getContext('2d',{willReadFrequently:true});
 context.drawImage(media,0,0,24,24);
 const {data}=context.getImageData(0,0,24,24);
 let red=0,green=0,blue=0,total=0,brightness=0,count=0;
 for(let i=0;i<data.length;i+=4){
  if(data[i+3]<128)continue;
  const [r,g,b]=[data[i],data[i+1],data[i+2]];
  const weight=1+Math.max(r,g,b)-Math.min(r,g,b);
  red+=r*weight;green+=g*weight;blue+=b*weight;total+=weight;
  brightness+=(r*.2126+g*.7152+b*.0722);count++;
 }
 if(!total)return {};
 const r=red/total,g=green/total,b=blue/total;
 const chroma=Math.max(r,g,b)-Math.min(r,g,b);
 if(chroma<8)return {};
 const hue=((Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b)*180/Math.PI)+360)%360;
 const light=brightness/count>=145;
 const color=(s,l)=>`hsl(${Math.round(hue)} ${s}% ${l}%)`;
 return {
  '--bg':color(20,light?93:11),'--panel':color(22,light?97:16),
  '--surface':color(23,light?97:17),'--surface-2':color(24,light?91:22),
  '--surface-raised':color(25,light?86:28),'--sidebar-bg':color(20,light?91:13),
  '--player-bg':color(22,light?96:15),'--text':color(22,light?19:95),
  '--muted':color(16,light?38:72),'--accent':color(58,light?35:76),
  '--gold':color(46,light?34:74),'--primary-ink':light?'#fff':color(32,16),
  '--line':color(18,light?81:30),'--theme-glow':`hsl(${Math.round(hue)} 60% 55% / .2)`,
 };
}

export function installThemeBackground({api,toast}){
 let owner,selection,media,revision=0,uploading=false;
 let sampledId,palette={};
 let soundEnabled=localStorage.getItem('minelink-wallpaper-sound')==='on';
 let volume=Number(localStorage.getItem('minelink-wallpaper-volume')??100);
 if(!Number.isFinite(volume)||volume<0||volume>100)volume=100;
 let musicPlaying=false;
 function applyAudio(video=media){
  if(video?.tagName!=='VIDEO')return;
  video.volume=volume/100;
  video.muted=!soundEnabled||musicPlaying;
 }
 function setSound(enabled){
  soundEnabled=enabled;
  localStorage.setItem('minelink-wallpaper-sound',enabled?'on':'off');
  applyAudio();
  if(enabled&&media?.tagName==='VIDEO')media.play().catch(()=>{});
  updateControls();
 }
 const root=document.documentElement;
 function unload(reclaim=false){
  if(!media)return;
  const previous=media;media=null;
  root.removeAttribute('data-custom-theme-background');
  for(const key of Object.keys(palette))root.style.removeProperty(key);
  if(previous.tagName==='VIDEO')previous.pause();
  previous.removeAttribute('src');
  if(previous.tagName==='VIDEO')previous.load();
  previous.remove();
  if(reclaim)void window.minelinkBridge?.releaseThemeBackground?.();
 }
 function sync(){
  const inactive=document.hidden||!document.hasFocus()||root.dataset.windowFocused==='false';
  const skipVideo=selection?.kind==='video'&&root.dataset.visualQuality==='lowest';
  if(uploading||!selection||skipVideo){unload(skipVideo);return;}
  if(media){
   if(media.tagName==='VIDEO'&&inactive)media.pause();
   return;
  }
  const video=selection.kind==='video',element=document.createElement(video?'video':'img');
  media=element;
  element.className='theme-background-media';element.setAttribute('aria-hidden','true');
  element.addEventListener(video?'loadeddata':'load',()=>{
   if(media!==element)return;
   if(sampledId!==selection.id){
    try{palette=samplePalette(element);sampledId=selection.id;}catch{palette={};}
   }
   for(const [key,value] of Object.entries(palette))root.style.setProperty(key,value);
   root.setAttribute('data-custom-theme-background','');
  },{once:true});
  element.addEventListener('error',()=>{if(media===element){unload();toast('无法显示自定义背景，请重新选择文件');}},{once:true});
  if(video){element.defaultMuted=!soundEnabled||musicPlaying;applyAudio(element);element.autoplay=element.loop=element.playsInline=true;}
  document.body.prepend(element);
  element.src=selection.url;
 }
 function updateControls(){
  for(const control of document.querySelectorAll('[data-theme-background-sound]')){
   control.checked=soundEnabled;
   control.disabled=selection?.kind!=='video';
  }
  for(const slider of document.querySelectorAll('[data-theme-background-volume]')){
   slider.value=volume;
   slider.disabled=selection?.kind!=='video';
   slider.nextElementSibling.textContent=volume+'%';
  }
  for(const button of document.querySelectorAll('[data-theme-background-pick]')){
   button.disabled=uploading;
   button.textContent=selection?'更换背景':'导入背景';
  }
  for(const button of document.querySelectorAll('[data-theme-background-remove]')){
   button.hidden=!selection;
   button.disabled=uploading;
  }
  for(const status of document.querySelectorAll('[data-theme-background-status]')){
   status.textContent=uploading?'正在更新背景…':selection?.name||'使用主题配色背景';
   status.title=selection?.name||'';
  }
 }
 async function load(uid){
  if(owner===uid)return;
  owner=uid;selection=null;unload();updateControls();
  const ticket=++revision;
  try{const {background}=await api('/theme-background');if(ticket===revision){selection=background;sync();updateControls();}}catch{if(ticket===revision)owner=undefined;}
 }
 async function save(file){
  if(uploading)return;
  uploading=true;unload();updateControls();const ticket=++revision;
  try{
   const {background}=await api('/theme-background',file?{method:'POST',headers:{'X-File-Name':encodeURIComponent(file.name)},body:file}:{method:'DELETE'});
   if(ticket===revision){unload();selection=background;sync();}
  }catch(error){toast(error.message);}
  finally{uploading=false;sync();updateControls();}
 }
 window.addEventListener('blur',()=>{if(media?.tagName==='VIDEO')media.pause();});
 window.addEventListener('focus',()=>{sync();if(media?.tagName==='VIDEO')media.play().catch(()=>{});});
 window.addEventListener('minelink-activity',sync);
 window.addEventListener('minelink-preferences',sync);
 window.addEventListener('pagehide',()=>unload());
 document.addEventListener('visibilitychange',sync);
 document.addEventListener('minelink-selects',updateControls);
 document.addEventListener('input',event=>{
  if(!event.target.matches('[data-theme-background-volume]'))return;
  volume=event.target.valueAsNumber;
  applyAudio();
  updateControls();
 });
 document.addEventListener('change',event=>{
  if(event.target.matches('[data-theme-background-volume]')){localStorage.setItem('minelink-wallpaper-volume',String(volume));return;}
  if(event.target.matches('[data-theme-background-sound]')){setSound(event.target.checked);return;}
  if(!event.target.matches('[data-theme-background-file]'))return;
  const file=event.target.files?.[0];
  if(file)void save(file);
  event.target.value='';
 });
 document.addEventListener('click',event=>{
  const pick=event.target.closest('[data-theme-background-pick]');
  if(pick)pick.parentElement.querySelector('[data-theme-background-file]')?.click();
  else if(event.target.closest('[data-theme-background-remove]'))void save(null);
 });
 return {load,setMusicPlaying(playing){musicPlaying=playing;applyAudio();},hasSelection:()=>Boolean(selection),toggleSound(){
  if(selection?.kind==='video')setSound(!soundEnabled);
 }};
}
