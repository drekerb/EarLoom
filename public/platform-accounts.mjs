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
    if(id==='qishui'){
      try{
        const result=await api('/online/qishui/account/read');
        if(!row.isConnected)return;
        const signed=Boolean(result.signedIn);
        const changed=row.dataset.signed!==undefined&&signed!==(row.dataset.signed==='true');
        if(signed)pending.delete(id);
        row.dataset.signed=String(signed);
        output.textContent=signed?[result.nickname||'已登录',result.member===true?'会员':result.member===false?'普通账号':''].filter(Boolean).join(' · '):'未登录';
        button.textContent=signed?'退出':'扫码登录';
        button.disabled=false;
        if(changed)onChange();
      }catch{output.textContent='暂时无法确认登录状态';}
      return;
    }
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
 async function qishuiQrLogin(box){
  let timer=null;
  const poll=async()=>{
    if(!box.isConnected||!box.querySelector('[data-qr-cancel]'))return;
    try{
      const r=await api('/online/qishui/login/check',{method:'POST',body:JSON.stringify({token:qrToken})});
      if(r.confirmed&&r.loggedIn){toast('汽水音乐登录成功');await mount();return;}
      if(r.confirmed&&!r.loggedIn){const note=box.querySelector('[data-qr-note]');if(note)note.textContent='手机已确认，正在完成登录…';}
    }catch{/* 轮询失败静默，下轮继续 */}
    timer=setTimeout(poll,2000);
  };
  let qrToken='';
  try{
    const qr=await api('/online/qishui/login/qrcode',{method:'POST',body:JSON.stringify({})});
    if(!qr.token)throw Error(qr.message||'汽水二维码生成失败');
    qrToken=qr.token;
    box.innerHTML='<div class="qishui-qr">'+
      '<h3>汽水音乐扫码登录</h3>'+
      (qr.qrcode?'<img src="'+qr.qrcode+'" alt="汽水登录二维码" width="220" height="220">':'<p class="muted">二维码组件未就绪，请用抖音 App 打开此链接后确认：</p><code>'+qr.scanUrl+'</code>')+
      '<p data-qr-note>使用抖音 App 扫码，然后在手机上确认登录</p>'+
      '<button type="button" class="secondary" data-qr-cancel>取消</button></div>';
    timer=setTimeout(poll,1500);
  }catch(error){toast(error.message);}
 }
 async function loadDownloadAuth(box){
  try{
    const state=await api('/online/download-interfaces/account');
    if(!box.isConnected)return;
    const map={netease:Boolean(state.neteasePresent),kugou:Boolean(state.kugouPresent)};
    for(const row of box.querySelectorAll('[data-dl-auth]')){
      const key=row.dataset.dlAuth,status=row.querySelector('[data-dl-status]'),input=row.querySelector('[data-dl-input]');
      status.textContent=map[key]?'已填写 Cookie':'未填写（匿名）';
      if(input)input.placeholder=map[key]?'已填写；输入新值覆盖，留空保留':'粘贴对应平台账号 Cookie';
    }
  }catch{for(const el of box.querySelectorAll('[data-dl-status]'))el.textContent='暂时无法确认';}
 }
 async function mount(){
  const body=dialog.querySelector('#account-body');
  openedFor=document.createElement('section');
  const box=openedFor;
  box.innerHTML='<div class="platform-account-list">'+services.map(([id,label])=>
   '<div class="platform-account-row" data-platform-account="'+id+'"><div><strong>'+label+'</strong><small role="status">正在检查…</small></div>'+
   (id==='apple'?'<button type="button" class="secondary" data-apple-confirm hidden>确认授权</button>':'')+
   '<button type="button" class="secondary" data-platform-login>'+(id==='qishui'?'扫码登录':'登录')+'</button></div>').join('')+
   '</div><div class="download-interface-auth"><h3>下载接口 Cookie（可选）</h3><p class="muted">可选：填入你自己账号的 Cookie 才能下会员/版权曲，仅使用该账号自身权益。留空表示匿名下载；本机已登录对应平台时会优先复用本机登录态，且不会覆盖你手填的值。</p>'+
   '<div class="platform-account-row" data-dl-auth="netease"><div><strong>网易云下载接口</strong><small data-dl-status>正在检查…</small></div><input type="password" data-dl-input="netease" autocomplete="off" placeholder="粘贴网易云账号 Cookie，留空保留"></div>'+
   '<div class="platform-account-row" data-dl-auth="kugou"><div><strong>酷狗下载接口</strong><small data-dl-status>正在检查…</small></div><input type="password" data-dl-input="kugou" autocomplete="off" placeholder="粘贴酷狗账号 Cookie，留空保留"></div>'+
   '<button type="button" class="secondary" data-dl-save>保存下载接口 Cookie</button></div>'+
   '<div class="platform-account-footer"><button type="button" class="secondary" data-platform-refresh>刷新状态</button><button type="button" class="secondary" data-auth-tab="register">本机账号</button></div>';
  body.replaceChildren(box);
  void loadDownloadAuth(box);
  box.addEventListener('click',async event=>{
   const button=event.target.closest('button');
   if(!button)return;
   if(button.matches('[data-platform-refresh]')){await update(box);return;}
  if(button.matches('[data-qr-cancel]')){await mount();return;}
   if(button.matches('[data-dl-save]')){
    const payload={};
    for(const key of ['netease','kugou']){
     const input=box.querySelector('[data-dl-input="'+key+'"]');
     const value=input?.value?.trim()||'';
     if(value)payload[key==='netease'?'neteaseCookie':'kugouCookie']=value;
    }
    button.disabled=true;
    try{await api('/online/download-interfaces/account',{method:'POST',body:JSON.stringify(payload)});toast('下载接口 Cookie 已保存');await loadDownloadAuth(box);onChange();}
    catch(error){toast(error.message);}
    finally{button.disabled=false;}
    return;
   }
   if(!button.matches('[data-platform-login],[data-apple-confirm]'))return;
   const row=button.closest('[data-platform-account]'),id=row.dataset.platformAccount;
   const signed=row.dataset.signed==='true',action=signed?'logout':button.matches('[data-apple-confirm]')?'complete':'open';
   button.disabled=true;
   try{
    if(id==='qishui'){await qishuiQrLogin(box);return;}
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
