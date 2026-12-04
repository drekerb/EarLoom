import {observeTitleScroll} from './title-scroll.mjs';

export function installStageTransport(dialog){
 const controls=dialog.querySelector('.stage-controls');
 const title=controls.querySelector('#stage-control-title');
 const text=title.firstElementChild;
 let hovering=false,drag=null,expanded=false,stopTitle;
 function update(){
  expanded=dialog.open&&(drag?.expanded??hovering);
  controls.dataset.compact=String(!expanded);
  for(const button of controls.querySelectorAll('.stage-buttons button'))button.inert=!expanded;
  stopTitle?.();stopTitle=expanded?observeTitleScroll(title,text):undefined;
 }
 controls.addEventListener('pointerenter',event=>{if(event.pointerType!=='mouse')return;hovering=true;update();});
 controls.addEventListener('pointerleave',()=>{hovering=false;update();});
 controls.querySelector('#stage-seek').addEventListener('pointerdown',event=>{
  drag={id:event.pointerId,expanded};
 });
 for(const name of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(name,event=>{
  if(event.pointerId!==drag?.id)return;
  drag=null;
  hovering=event.pointerType==='mouse'&&controls.contains(document.elementFromPoint(event.clientX,event.clientY));
  update();
 },true);
 function reset(){drag=null;hovering=false;update();}
 window.addEventListener('blur',reset);
 dialog.addEventListener('close',reset);
 update();
 return {reset,title(value){
  if(text.textContent===value)return;
  text.textContent=value;
  update();
 }};
}
