const {applyWindowShape}=require('./window-shape.cjs');

function createWindowControls(window,present){
 let fullscreenBounds=null,pending=false,queued=null;

 async function handle(command){
  if(window.isDestroyed())return;
  if(!['window-minimize','window-maximize','window-fullscreen','window-preview','window-preview-enter','window-fullscreen-exit'].includes(command))return;
  if(pending){queued=command;return;}
  if(command==='window-minimize'){window.minimize();return;}
  pending=true;
  try{
   if(fullscreenBounds){
    if(command==='window-preview-enter'){
     window._minePreview=true;
    }else{
     await present(window,'restore',fullscreenBounds);
     fullscreenBounds=null;
     window._mineFullscreen=window._minePreview=false;
    }
    applyWindowShape(window);
    return;
   }
   if(command==='window-fullscreen-exit')return;
   if(command==='window-maximize'){
    await present(window,'maximize');
    applyWindowShape(window);
    return;
   }
   fullscreenBounds=await present(window,'enter');
   window._mineFullscreen=true;
   window._minePreview=command!=='window-fullscreen';
   applyWindowShape(window);
  }catch(error){
   if(!window.isDestroyed())console.error('Window command',command,error);
  }finally{
   const next=queued;
   queued=null;
   pending=false;
   if(next)await handle(next);
  }
 }

 return {handle,get pending(){return pending;},get fullscreen(){return Boolean(fullscreenBounds);}};
}

module.exports={createWindowControls};