
const spring='linear(0, .3 18%, .78 42%, 1.045 66%, .985 83%, 1)';
const move=(element,frames,duration=380)=>element.animate(frames,{duration,easing:spring});
const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches&&document.documentElement.dataset.visualQuality!=='lowest'&&document.documentElement.dataset.activity!=='lowest';
const $=selector=>document.querySelector(selector);
let flight;

export function coverSnapshot(element){
 const image=element?.matches('img')?element:element?.querySelector('img');
 const rect=element?.getBoundingClientRect();
 if(!image||!rect?.width||!rect.height)return null;
 return {src:image.currentSrc||image.src,rect,radius:getComputedStyle(element).borderRadius};
}
export function glassTransition(container,from,to){
 if(!motion()||!container?.isConnected)return;
 flight?.cancel();
 const area=container.getBoundingClientRect(),cx=from?.rect.left+from?.rect.width/2,cy=from?.rect.top+from?.rect.height/2;
 const origin=from?Math.max(0,Math.min(area.width,cx-area.left))+'px '+Math.max(0,Math.min(area.height,cy-area.top))+'px':'50% 65%';
 const animating=container.matches('dialog')?container.querySelector('.lyrics-stage'):container;
 if(!animating)return;
 move(animating,[{opacity:.43,scale:.974,transformOrigin:origin},{opacity:1,scale:1,transformOrigin:origin}]);
 if(!from)return;
 const size=Math.min(260,area.width*.23,area.height*.32);
 const rect=to?.isConnected?to.getBoundingClientRect():{left:area.left+(area.width-size)/2,top:area.top+(area.height-size)/2,width:size,height:size};
 if(!rect.height||!rect.width)return;
 const image=new Image();
 image.className='glass-cover-flight';image.alt='';image.src=from.src;
 Object.assign(image.style,{left:from.rect.left+'px',top:from.rect.top+'px',width:from.rect.width+'px',height:from.rect.height+'px',borderRadius:from.radius});
 const parent=container.closest('dialog[open]')||document.body;parent.append(image);
 const imageMotion=move(image,[
  {transform:'none',opacity:1},
  {transform:'translate('+(rect.left-from.rect.left)+'px,'+(rect.top-from.rect.top)+'px) scale('+rect.width/from.rect.width+','+rect.height/from.rect.height+')',opacity:0,borderRadius:to?.isConnected?getComputedStyle(to).borderRadius:'28px'}
 ],430);
 flight=imageMotion;
 imageMotion.finished.catch(()=>{}).finally(()=>{image.remove();if(flight===imageMotion)flight=null;});
}
let navigationFlow;
export function pushNavigation(content,source,previous){
 if(!motion()||!source?.isConnected||!content)return;
 const box=content.getBoundingClientRect(),button=source.getBoundingClientRect();
 const x=button.right<box.left?14:button.left>box.left+box.width/2?-14:8;
 const y=button.top>box.top+box.height/2?-6:6;
 if(previous){
  const dx=button.left-previous.left,dy=button.top-previous.top;
  if(Math.hypot(dx,dy)>2){
   navigationFlow?.remove();
   const fluid=navigationFlow=document.createElement('div');fluid.className='navigation-flow';
   Object.assign(fluid.style,{left:previous.left+'px',top:previous.top+'px',width:previous.width+'px',height:previous.height+'px',transformOrigin:dy>0?'center bottom':'center top'});
   document.body.append(fluid);
   move(fluid,[{translate:'0px 0px',scale:'1 1',opacity:.65},{translate:dx*.55+'px '+dy*.64+'px',scale:'.92 1.32',opacity:.8,offset:.47},{translate:dx+'px '+dy+'px',scale:'1 1',opacity:0}],370).finished.catch(()=>{}).finally(()=>{fluid.remove();if(navigationFlow===fluid)navigationFlow=null;});
  }
 }
 move(content,[{translate:x+'px '+y+'px',opacity:.68},{translate:'0px 0px',opacity:1}],330);
 for(const child of source.querySelectorAll(':scope > span')){
  if(child.matches('[data-icon],.playlist-preview'))move(child,[{scale:.79},{scale:1}],295);
  else child.animate([{opacity:.5},{opacity:1}],{duration:180});
 }
}
export const nowCover=()=>coverSnapshot($('#now-art'));

export function installGlassMotion(bridge){
 const covers='[data-cover-gesture],#stage-art,#now-art,.local-playlist-hero .playlist-cover,.roaming-song-art,#scene-art';
 const buttons='main button,.sidebar button,.player-bar button,.window-chrome button,.lyrics-header button,.stage-controls button,.stage-lyric-tools button,.roaming-toolbar button';
 let pressed,springCover,resizeTimer,coverClick,coverClickTimer;
 let resizePrevious={width:innerWidth,height:innerHeight};
 const state=new Map(),tilt='perspective(780px) rotateX(var(--cover-x,0deg)) rotateY(var(--cover-y,0deg)) scale(var(--cover-scale,1))';
 function reflect(item,x,y){
  const px=Math.max(0,Math.min(1,(x-item.rect.left)/item.rect.width));
  const py=Math.max(0,Math.min(1,(y-item.rect.top)/item.rect.height));
  Object.assign(item,{x:(.5-py)*15,y:(px-.5)*15});
  if(Math.hypot(x-item.startX,y-item.startY)>7)item.moved=true;
  const style=item.el.style;
  style.setProperty('--cover-x',item.x+'deg');
  style.setProperty('--cover-y',item.y+'deg');
  style.setProperty('--cover-scale','1.025');
  style.setProperty('--reflection-x',px*100+'%');
  style.setProperty('--reflection-y',py*100+'%');
  style.setProperty('--reflection-opacity','.48');
  style.transform=tilt;
 }
 let dockSpring;
 const dock=$('.player-bar');
 function resetDock(){
  if(!motion()){dock.style.removeProperty('--dock-pull');dock.style.removeProperty('--dock-size');return;}
  const style=getComputedStyle(dock),current={translate:style.translate,scale:style.scale};
  dock.style.removeProperty('--dock-pull');dock.style.removeProperty('--dock-size');
  dockSpring?.cancel();
  dockSpring=move(dock,[current,{translate:'0 0px',scale:1}],360);
 }
 function resize(width,height){
  if(!motion()||!width||!height)return;
  const previous=resizePrevious;resizePrevious={width,height};
  const delta=(height-previous.height)*.33+(width-previous.width)*.11;
  if(Math.abs(delta)<.25)return;
  dock.style.setProperty('--dock-pull',Math.max(-24,Math.min(24,delta))+'px');
  dock.style.setProperty('--dock-size',String(1-Math.min(24,Math.abs(delta))/500));
  clearTimeout(resizeTimer);resizeTimer=setTimeout(resetDock,120);
 }
 window.addEventListener('resize',()=>resize(innerWidth,innerHeight),{passive:true});
 bridge?.addEventListener('message',event=>{if(event.data?.type==='glass-resize-end'){clearTimeout(resizeTimer);resetDock();}});
 function down(event){
  if(event.button!==0||!motion())return;
  const button=event.target.closest(buttons);
  if(button&&!button.disabled){
   pressed?.classList.remove('glass-pressed');
   pressed=button;pressed.classList.remove('glass-spring');pressed.classList.add('glass-pressed');
  }
  const el=event.target.closest(covers);
  if(!el||!el.querySelector('img'))return;
  springCover?.cancel();
  el.classList.add('glass-cover-gesture');
  const item={el,rect:el.getBoundingClientRect(),startX:event.clientX,startY:event.clientY,x:0,y:0,moved:false};
  state.set(event.pointerId,item);reflect(item,event.clientX,event.clientY);
 }
 function release(event){
  if(pressed){
   const button=pressed;pressed=null;
   button.classList.remove('glass-pressed');
   if(button.isConnected&&event.type==='pointerup'){
    button.classList.add('glass-spring');
    button.addEventListener('animationend',()=>button.classList.remove('glass-spring'),{once:true});
   }
  }
  const item=state.get(event.pointerId);
  if(!item)return;
  state.delete(event.pointerId);
  const el=item.el,start=getComputedStyle(el).transform;
  if(event.type==='pointerup'&&item.moved&&el.hasAttribute('data-cover-gesture')){
   coverClick=el;clearTimeout(coverClickTimer);coverClickTimer=setTimeout(()=>{coverClick=null;},400);
  }
  el.style.transform='';el.style.setProperty('--reflection-opacity','0');
  if(el.isConnected&&motion())springCover=move(el,[{transform:start},{transform:'perspective(780px) rotateX(0deg) rotateY(0deg) scale(1)'}],400);
 }
 document.addEventListener('click',event=>{if(coverClick&&event.detail&&coverClick.contains(event.target)){coverClick=null;event.preventDefault();event.stopImmediatePropagation();}},true);
 document.addEventListener('pointerdown',down,true);
 document.addEventListener('pointermove',event=>{const item=state.get(event.pointerId);if(item&&event.isPrimary)reflect(item,event.clientX,event.clientY);},{passive:true});
 for(const name of ['pointerup','pointercancel'])document.addEventListener(name,release,true);
}
