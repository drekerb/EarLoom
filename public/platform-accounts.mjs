const services=[['wy','网易云音乐'],['kg','酷狗音乐'],['tx','QQ 音乐'],['apple','Apple Music'],['qishui','汽水音乐']];
const endpoint=id=>'/online/account-discovery/'+id;

export function installPlatformAccounts({api,toast,onChange}){
 const dialog=document.querySelector('#account-dialog');
 const pending=new Set();let openedFor=null,followTimer;
 const post=(url,action)=>api(url,{method:'POST',body:JSON.stringify({action})});
 async function update(box){
  if(!box?.isConnected||!dialog.open||box.dataset.refreshing)return;
  box.dataset.refreshing='true';
  try{
   await Promise.allSettled([...box.querySelectorAll('[data-platform-account]')].map(async row=>{
    const id=row.dataset.platformAccount,output=row.querySelector('small'),button=row.querySelector('button');
    if(id==='qishui'){output.textContent='通过官方客户端登录';return;}
    try{
     const result=await api(id==='apple'?'/apple/status':endpoint(id)+'?summary=1');
     if(!row.isConnected)return;
     const signed=Boolean(id==='apple'?result.authorized:result.signedIn);
     const changed=row.dataset.signed!==undefined&&signed!==(row.dataset.signed==='true');
     if(signed)pending.delete(id);
     row.dataset.signed=String(signed);
     output.textContent=signed?[result.nickname||'已登录',result.member===true?'会员':result.member===false?'普通账号':''].filter(Boolean).join(' · '):pending.has(id)?'请完成官方登录':'未登录';
     button.textContent=signed?'退出':id==='apple'?'授权':'登录';
     button.disabled=id==='apple'?!result.installed:result.available===false;
     if(id==='apple')row.querySelector('[data-apple-confirm]').hidden=signed||!pending.has(id);
     if(changed)onChange();
    }catch{output.textContent='暂时无法确认登录状态';}
   }));
  }finally{
   delete box.dataset.refreshing;
   clearTimeout(followTimer);
   if(pending.size&&dialog.open&&box.isConnected)followTimer=setTimeout(()=>void update(box),5000);
  }
 }
 async function mount(){
  const body=dialog.querySelector('#account-body');
  openedFor=document.createElement('section');
  const box=openedFor;
  box.innerHTML='<div class="platform-account-list">'+services.map(([id,label])=>
   '<div class="platform-account-row" data-platform-account="'+id+'"><div><strong>'+label+'</strong><small role="status">正在检查…</small></div>'+
   (id==='apple'?'<button type="button" class="secondary" data-apple-confirm hidden>确认授权</button>':'')+
   '<button type="button" class="secondary" data-platform-login '+(id==='qishui'?'':'disabled')+'>'+(id==='qishui'?'打开客户端':'登录')+'</button></div>').join('')+
   '</div><label class="platform-playback-order">播放顺序 <select aria-label="播放顺序" disabled><option value="account-first">会员账号优先</option><option value="source-first">导入音源优先</option></select></label>'+
   '<div class="platform-account-footer"><button type="button" class="secondary" data-platform-refresh>刷新状态</button><button type="button" class="secondary" data-auth-tab="register">本机账号</button></div>';
  body.replaceChildren(box);
  const order=box.querySelector('select');
  api('/online/status').then(value=>{if(order.isConnected){order.value=value.playbackOrder;order.disabled=false;document.dispatchEvent(new Event('minelink-selects'));}}).catch(error=>toast(error.message));
  order.onchange=async()=>{
   order.disabled=true;
   try{await api('/online/preferences',{method:'POST',body:JSON.stringify({playbackOrder:order.value})});toast('播放顺序已保存');}
   catch(error){toast(error.message);const value=await api('/online/status').catch(()=>null);if(value)order.value=value.playbackOrder;}
   finally{order.disabled=false;document.dispatchEvent(new Event('minelink-selects'));}
  };
  box.addEventListener('click',async event=>{
   const button=event.target.closest('button');
   if(!button)return;
   if(button.matches('[data-platform-refresh]')){await update(box);return;}
   if(!button.matches('[data-platform-login],[data-apple-confirm]'))return;
   const row=button.closest('[data-platform-account]'),id=row.dataset.platformAccount;
   const signed=row.dataset.signed==='true',action=signed?'logout':button.matches('[data-apple-confirm]')?'complete':'open';
   button.disabled=true;
   try{
    if(id==='qishui'){await post('/online/qishui/account/open','open');return;}
    await post(id==='apple'?'/apple/authorization':endpoint(id),action);
    if(action==='open')pending.add(id);else{pending.delete(id);onChange();}
    await update(box);
   }catch(error){toast(error.message);}
   finally{button.disabled=false;}
  });
  await update(box);
 }
 dialog.addEventListener('close',()=>clearTimeout(followTimer));
 window.addEventListener('focus',()=>{if(pending.size)void update(openedFor);});
 return {mount};
}
