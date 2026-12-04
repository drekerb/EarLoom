(() => {
  try{Object.defineProperty(window,'devicePixelRatio',{get:()=>1,configurable:true});}catch{}
  const originalRequest=requestAnimationFrame.bind(window);
  const originalCancel=cancelAnimationFrame.bind(window);
 const contexts=[];
 const getContext=HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext=function(...args){
  const context=getContext.apply(this,args);
  if(context&&typeof context.isContextLost==='function'&&!contexts.some(ref=>ref.deref()===context))contexts.push(new WeakRef(context));
  return context;
 };
  const pending=new Map();
  let interval=33,sequence=0,lastFrame=0,tick=0;
  function schedule(){if(!tick&&pending.size)tick=originalRequest(run);}
  function run(time){
    tick=0;
    if(time-lastFrame>=interval){
      lastFrame=time;
      for(const [id,callback] of [...pending]){
        if(!pending.delete(id))continue;
        try{callback(time);}catch(error){reportError(error);}
      }
    }
    schedule();
  }
  window.requestAnimationFrame=callback=>{const id=++sequence;pending.set(id,callback);schedule();return id;};
  window.cancelAnimationFrame=id=>{pending.delete(id);if(!pending.size&&tick){originalCancel(tick);tick=0;}};
  window.addEventListener('message',event=>{
    if(event.source!==parent||event.data?.__c100!==1)return;
    if(event.data.type==='frame-budget')interval=event.data.payload?.interval===200?200:event.data.payload?.interval===65?65:33;
    if(event.data.type==='release')release();
    if(event.data.type==='panel-spec'){
      const spec=window.__stagePanel;
      if(spec)parent.postMessage({__c100:1,type:'panel-spec',payload:{title:spec.title,items:spec.items}},'*');
    }
  });
  function release(){
    if(tick)originalCancel(tick);
    pending.clear();
    for(const ref of contexts){const gl=ref.deref();if(gl&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();}
    contexts.length=0;
    for(const canvas of document.querySelectorAll('canvas')){try{canvas.width=canvas.height=1;}catch{}}
  }
  window.addEventListener('pagehide',release,{once:true});
})();
