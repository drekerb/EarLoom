// Recover only this application's renderer; keep the main process and saved library intact.
module.exports=function recovery(contents,{role,record,reload,stopping=()=>false,unavailable=()=>{},restored=()=>{},exhausted=()=>{},delay=200}){
 let timer=null,recovering=false,attempts=[];
 function failed(details){if(stopping()||details.reason==='clean-exit')return;unavailable();const now=Date.now();attempts=attempts.filter(t=>now-t<60000);if(attempts.length>=3){record('recovery-exhausted',{role});exhausted();return;}attempts.push(now);recovering=true;clearTimeout(timer);record('recovery-scheduled',{role,reason:details.reason,attempt:attempts.length});timer=setTimeout(()=>{timer=null;if(stopping()||contents.isDestroyed())return;Promise.resolve().then(reload).catch(()=>record('recovery-load-failed',{role}));},delay);}
 contents.on('render-process-gone',(_event,details)=>failed(details));
 contents.on('did-finish-load',()=>{if(!recovering||stopping())return;recovering=false;record('recovery-restored',{role});restored();});
 contents.on('destroyed',()=>{clearTimeout(timer);timer=null;});
 return {failed};
};
