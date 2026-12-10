
const selector='[data-sort-track]';
const interactive='input,a,select,textarea,[data-favorite],[data-menu]';
const activationDistance=6;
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
  gesture.row.classList.remove('drag-song','row-press');
  gesture.row.style.removeProperty('--drag-dy');
  gesture=null;
 };
 function place(clientX,clientY){
  const g=gesture;if(!g?.moving||!g.row.isConnected)return;
  const rows=[...g.parent.querySelectorAll(selector)].filter(row=>row!==g.row);
  if(rows.length){
   const origin=rows[0].offsetParent||document.body;
   const pointerY=clientY-origin.getBoundingClientRect().top;
   let target=null,after=false;
   for(const row of rows){
    const middle=row.offsetTop+row.offsetHeight/2;
    if(pointerY<middle){target=row;after=false;break;}
   }
   if(!target){target=rows.at(-1);after=true;}
   const key=target.dataset.sortTrack+':'+(after?'after':'before');
   if(key!==g.targetKey){
    const all=[...g.parent.querySelectorAll(selector)];
    const from=all.indexOf(g.row),to=all.indexOf(target);
    const range=all.slice(Math.max(0,Math.min(from,to)-2),Math.max(from,to)+3);
    const before=new Map(range.filter(row=>row.getBoundingClientRect().bottom>=0&&row.getBoundingClientRect().top<=innerHeight).map(row=>[row,row.getBoundingClientRect().top]));
    g.parent.insertBefore(g.row,after?target.nextElementSibling:target);
    g.target=target.dataset.sortTrack;g.after=after;g.targetKey=key;
    animateRows(range,before,g.row);
   }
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
 function startDrag(g){
  if(g.moving)return;
  g.moving=true;g.grab=g.y-g.row.getBoundingClientRect().top;
  g.row.classList.remove('row-press');
  g.row.classList.add('drag-song');g.row.setPointerCapture(g.id);
  g.scroll=requestAnimationFrame(scroll);
 }
 container.addEventListener('pointerdown',event=>{
  if(gesture||event.button!==0||event.target.closest(interactive))return;
  const row=event.target.closest(selector);
  if(!row||event.pointerType!=='mouse'&&!event.target.closest('[data-drag-handle]'))return;
  const parent=row.parentElement,scroller=row.closest('main'),view=parent.dataset.sortPlaylist;
  gesture={row,parent,scroller,view,id:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,scroll:0,moving:false,originalNext:row.nextElementSibling};
  row.classList.add('row-press');
 });
 window.addEventListener('pointermove',event=>{
  const g=gesture;if(!g||g.id!==event.pointerId)return;
  if(!g.moving){
   if(Math.hypot(event.clientX-g.x,event.clientY-g.y)<=activationDistance){g.lastX=event.clientX;g.lastY=event.clientY;return;}
   startDrag(g);
  }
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
