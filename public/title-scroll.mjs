export function observeTitleScroll(viewport,text){
 let animation,length=-1;
 const update=()=>{
  const overflow=viewport.clientWidth?Math.max(0,text.scrollWidth-viewport.clientWidth):0;
  if(length===overflow)return;
  length=overflow;animation?.cancel();
  viewport.toggleAttribute('data-title-overflow',overflow>0);
  if(!overflow||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const hold=900,travel=overflow/34*1000,duration=2*(hold+travel);
  animation=text.animate([
   {transform:'translateX(0)',offset:0},
   {transform:'translateX(0)',offset:hold/duration},
   {transform:`translateX(-${overflow}px)`,offset:(hold+travel)/duration},
   {transform:`translateX(-${overflow}px)`,offset:(2*hold+travel)/duration},
   {transform:'translateX(0)',offset:1}
  ],{duration,iterations:Infinity});
 };
 const observer=new ResizeObserver(update);
 observer.observe(viewport);observer.observe(text);
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const restart=()=>{length=-1;update();};
 motion.addEventListener('change',restart);
 update();
 return ()=>{observer.disconnect();animation?.cancel();motion.removeEventListener('change',restart);viewport.removeAttribute('data-title-overflow');};
}
