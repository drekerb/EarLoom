// Folia AppShell uses the Windows system's 8 DIP radius for its windowed surface.
function roundedRegion(width,height,radius=8){
 const r=Math.min(radius,Math.floor(width/2),Math.floor(height/2)),rects=[];
 if(!r)return [{x:0,y:0,width,height}];
 for(let y=0;y<r;y++){
  const inset=Math.ceil(r-Math.sqrt(r*r-(r-y-.5)**2));
  rects.push({x:inset,y,width:width-inset*2,height:1},{x:inset,y:height-y-1,width:width-inset*2,height:1});
 }
 if(height>r*2)rects.push({x:0,y:r,width,height:height-r*2});
 return rects;
}
function applyWindowShape(win){
 if(win.isDestroyed())return;
 const fullscreen=win._mineFullscreen??win.isFullScreen();
 const maximized=fullscreen||win.isMaximized();
 if(process.platform==='win32'){
  const [width,height]=win.getSize();
  win.setShape(maximized?[]:roundedRegion(width,height));
 }
 win.webContents.send('minelink-window-state',{maximized,fullscreen,preview:fullscreen&&win._minePreview===true});
}
function roundWindow(win){
 let timer;
 const apply=()=>applyWindowShape(win);
 win.on('resize',()=>{clearTimeout(timer);timer=setTimeout(apply,40);});
 for(const event of ['maximize','unmaximize','enter-full-screen','leave-full-screen'])win.on(event,apply);
 win.on('closed',()=>clearTimeout(timer));win.webContents.on('did-finish-load',apply);
 apply();
}
module.exports={roundedRegion,roundWindow,applyWindowShape};