
const selector='[data-sort-track]';
const interactive='input,a,select,textarea,[data-favorite],[data-menu]';
const wait=360;
function animateRows(rows,before,dragged){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 for(const row of rows){
  if(row===dragged)continue;
  const old=before.get(row);
  if(old===undefined)continue;
  const delta=old-row.getBoundingClientRect().top;
  if(Math.abs(delta)>.5)row.animate([{translate:'0 '+delta+'px'},{translate:'0 0'}],{duration:285,easing:'linear(0,.61 30%,1.065 67%,.985 82%,1)'});
 }
}

export function installPlaylistDrag(container,save){
 let gesture=null;
 const clear=()=>{
  if(!gesture)return;
  clearTimeout(gesture.timer);
  cancelAnimationFrame(gesture.scroll);
  gesture.row.classList.remove('drag-song');
  gesture.row.style.removeProperty('--drag-dy');
  gesture=null;
 };
 function place(clientX,clientY){
  const g=gesture;if(!g?.moving||!g.row.isConnected)return;
  const targets=[...g.parent.querySelectorAll(selector)];
  const over=document.elementFromPoint(clientX,clientY)?.closest(selector);
  if(over&&over!==g.row&&over.parentElement===g.parent){
   const from=targets.indexOf(g.row),to=targets.indexOf(over);
   const range=targets.slice(Math.max(0,Math.min(from,to)-2),Math.max(from,to)+3);
   const before=new Map(range.filter(row=>row.getBoundingClientRect().bottom>=0&&row.getBoundingClientRect().top<=innerHeight).map(row=>[row,row.getBoundingClientRect().top]));
   g.parent.insertBefore(g.row,to>from?over.nextElementSibling:over);
   g.target=over.dataset.sortTrack;g.after=to>from;
   animateRows(range,before,g.row);
  }
  const rect=g.row.getBoundingClientRect(),offset=Number.parseFloat(g.row.style.getPropertyValue('--drag-dy'))||0;
  g.row.style.setProperty('--drag-dy',(clientY-(rect.top-offset)-g.grab)+'px');
 }
 function scroll(){
  const g=gesture;if(!g?.moving)return;
  const bounds=g.scroller.getBoundingClientRect(),top=Math.max(0,bounds.top),bottom=Math.min(bounds.bottom,innerHeight);
  const delta=g.lastY<top+42?-9:g.lastY>bottom-42?9:0;
  if(delta){
   const old=g.scroller.scrollTop;
   g.scroller.scrollTop+=delta;
   if(old!==g.scroller.scrollTop)place(g.lastX,g.lastY);
  }
  g.scroll=requestAnimationFrame(scroll);
 }
 container.addEventListener('pointerdown',event=>{
  if(gesture||event.button!==0||event.target.closest(interactive))return;
  const row=event.target.closest(selector);
  if(!row||event.pointerType!=='mouse'&&!event.target.closest('[data-drag-handle]'))return;
  const parent=row.parentElement,scroller=row.closest('main'),view=parent.dataset.sortPlaylist;
  gesture={row,parent,scroller,view,id:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,scroll:0,originalNext:row.nextElementSibling};
  gesture.timer=setTimeout(()=>{
   const g=gesture;if(!g||!row.isConnected)return clear();
   g.moving=true;g.grab=g.y-row.getBoundingClientRect().top;
   row.classList.add('drag-song');row.setPointerCapture(g.id);g.scroll=requestAnimationFrame(scroll);
  },wait);
 });
 window.addEventListener('pointermove',event=>{
  const g=gesture;if(!g||g.id!==event.pointerId)return;
  if(!g.moving){if(Math.hypot(event.clientX-g.x,event.clientY-g.y)>8)clear();return;}
  event.preventDefault();
  g.lastX=event.clientX;g.lastY=event.clientY;place(g.lastX,g.lastY);
 },{passive:false});
 window.addEventListener('pointerup',event=>{
  const g=gesture;if(!g||g.id!==event.pointerId)return;
  const offset=g.row.style.getPropertyValue('--drag-dy'),changed=g.row.nextElementSibling!==g.originalNext;
  clear();
  if(!g.moving)return;
  const eat=click=>{click.preventDefault();click.stopImmediatePropagation();};
  document.addEventListener('click',eat,{once:true,capture:true});
  setTimeout(()=>document.removeEventListener('click',eat,true),50);
  const settled=g.row.animate([{translate:'0 '+(offset||'0px'),scale:1.03},{translate:'0 0',scale:1}],{duration:240,easing:'cubic-bezier(.18,.85,.22,1)'});
  if(changed&&g.target)settled.finished.catch(()=>{}).then(()=>save(g.view,g.row.dataset.sortTrack,g.target,g.after));
 });
 window.addEventListener('pointercancel',()=>{
  const g=gesture;if(g?.moving&&g.row.isConnected)g.parent.insertBefore(g.row,g.originalNext);
  clear();
 });
 container.addEventListener('keydown',event=>{
  if(!event.altKey||!['ArrowDown','ArrowUp'].includes(event.key))return;
  const row=event.target.closest(selector);
  if(!row)return;
  const after=event.key==='ArrowDown',other=after?row.nextElementSibling:row.previousElementSibling;
  if(!other?.matches(selector))return;
  event.preventDefault();event.stopImmediatePropagation();
  save(row.parentElement.dataset.sortPlaylist,row.dataset.sortTrack,other.dataset.sortTrack,after);
 });
}
