const get=id=>document.getElementById(id);
const seek=get('seek');
let state={paused:true,duration:0,position:0},received=performance.now(),dragging=false,coverGeneration=0;
const time=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds)%60).padStart(2,'0');
function renderProgress(){
 const duration=state.duration||0,current=Math.min(duration,(state.position||0)+(state.paused?0:(performance.now()-received)/1000));
 if(!dragging)seek.value=duration?current/duration*1000:0;
 get('elapsed').textContent=time(dragging?Number(seek.value)*duration/1000:current);
 get('total').textContent=time(duration);
}
function action(name,value){playbackPopup.action(name,value,state.trackId);}
playbackPopup.listen(value=>{
 state=value;received=performance.now();
 for(const name of ['tint','accent']){
  const color=value.style?.[name];
  if(color==='transparent'||/^#[0-9a-f]{6}$/i.test(color||''))document.documentElement.style.setProperty('--popup-'+name,color);
 }
 get('song').textContent=value.title||'Earloom';get('artist').textContent=value.artist||'';
 if(value.cover){
  if(get('art').src!==value.cover&&get('art-next').src!==value.cover){
   const token=++coverGeneration,next=get('art-next');next.style.opacity='0';
   next.onload=()=>{if(token!==coverGeneration)return;requestAnimationFrame(()=>{if(token===coverGeneration)next.style.opacity='1';});setTimeout(()=>{if(token!==coverGeneration)return;get('art').src=next.src;next.style.opacity='0';next.removeAttribute('src');},210);};
   next.onerror=()=>{if(token===coverGeneration){next.style.opacity='0';next.removeAttribute('src');}};next.src=value.cover;
  }
 }else{coverGeneration++;get('art').removeAttribute('src');get('art-next').removeAttribute('src');}
 get('toggle').setAttribute('aria-label',value.paused?'播放':'暂停');
 get('toggle-icon').setAttribute('d',value.paused?'M8 5l11 7-11 7z':'M7 5h4v14H7zm6 0h4v14h-4z');
 seek.disabled=!(value.duration>0);renderProgress();
});
for(const name of ['previous','toggle','next','settings','close'])get(name).onclick=()=>action(name);
seek.onpointerdown=()=>{dragging=true;};
seek.onpointercancel=()=>{dragging=false;renderProgress();};
seek.oninput=renderProgress;
seek.onchange=()=>{const position=Number(seek.value)*state.duration/1000;dragging=false;state.position=position;received=performance.now();action('seek',position);};
window.addEventListener('pointerup',()=>{dragging=false;});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape')action('close');
 if(event.code==='Space'&&event.target===document.body){event.preventDefault();action('toggle');}
});
setInterval(renderProgress,250);
