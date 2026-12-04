module.exports=function({focusedWindow}){
 let owner=null,timer=null,style=null;

 function clear(){
  clearTimeout(timer);timer=null;style=null;
  if(owner&&!owner.isDestroyed()&&!owner.webContents.isDestroyed())owner.webContents.send('minelink-depth',null);
  owner=null;
 }

 function apply(window,{enabled,staticOnly}){
  if(!enabled||!window||window.isDestroyed()||!window.isVisible()||window.isMinimized()||window.isFocused()){
   if(owner)clear();
   return;
  }
  const nextStyle=staticOnly?'dim':'blur';
  if(owner===window&&style===nextStyle)return;
  clear();owner=window;style=nextStyle;
  timer=setTimeout(()=>{
   timer=null;
   if(window.isDestroyed()||window.webContents.isDestroyed()||!window.isVisible()||window.isMinimized()||window.isFocused()||focusedWindow()===window){
    clear();return;
   }
   window.webContents.send('minelink-depth',{style:nextStyle});
  },110);timer.unref?.();
 }

 return {apply,clear};
};
