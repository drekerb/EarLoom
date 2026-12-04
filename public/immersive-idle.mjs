export function installImmersiveIdle(onIdle,{signal,canHide=()=>true}){
 let timer=0,deadline=0,held=false,idle=false;
 function setIdle(value){
  if(idle===value)return;
  idle=value;
  onIdle(value);
 }
 function expire(){
  timer=0;
  if(held||signal.aborted)return;
  const remaining=deadline-performance.now();
  if(remaining>0){timer=setTimeout(expire,remaining);return;}
  if(canHide())setIdle(true);
 }
 function reveal(){
  if(signal.aborted)return;
  setIdle(false);
  deadline=performance.now()+3000;
  if(!held&&!timer)timer=setTimeout(expire,3000);
 }
 function watch(target,listenerSignal=signal){
  const options={signal:listenerSignal,capture:true,passive:true};
  target.addEventListener('pointermove',event=>{if(!event.buttons)held=false;reveal();},options);
  target.addEventListener('pointerdown',()=>{held=true;clearTimeout(timer);timer=0;setIdle(false);},options);
  for(const name of ['pointerup','pointercancel'])target.addEventListener(name,()=>{held=false;reveal();},options);
  for(const name of ['wheel','keydown'])target.addEventListener(name,reveal,options);
 }
 watch(window);
 window.addEventListener('blur',()=>{held=false;reveal();},{signal});
 signal.addEventListener('abort',()=>{clearTimeout(timer);setIdle(false);},{once:true});
 reveal();
 return {watch,reveal,get hidden(){return idle;}};
}
