const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function installAppleMusic({api,toast,refresh,remount,approveDownload,downloadCollection}){
 let root=null,timer=null,generation=0,busy=false,collection=null;
 const completedSeen=new Set();
 const post=(route,value)=>api(route,{method:'POST',body:JSON.stringify(value)});
 function stop(){generation++;clearTimeout(timer);timer=null;root=null;collection=null;}
 async function jobs(version=generation){if(version!==generation||!root?.isConnected)return;try{const result=await api('/apple/jobs');if(version!==generation||!root?.isConnected)return;const host=root.querySelector('[data-apple-jobs]');if(!host)return;host.innerHTML=result.jobs.length?'<h3>Apple Music 下载任务</h3>'+result.jobs.slice().reverse().map(j=>`<div class="settings-row"><div><strong>${escape(j.title)}</strong><p>${escape(j.state==='running'?(j.phase==='parsing'?'正在解析歌曲…':'已下载 '+j.completed+' / '+(j.total||'待确定')):({done:'下载完成，已加入本地音乐库',partial:'部分完成，成功歌曲已加入本地音乐库',error:'下载失败',cancelled:'已取消'}[j.state]||j.state))}${j.error?' · '+escape(j.error):''}${j.hint&&j.state==='running'?' · '+escape(j.hint):''}</p>${j.path?'<p>'+escape(j.path)+'</p>':''}</div>${j.state==='running'?'<button class="secondary" data-apple-cancel="'+escape(j.id)+'">取消下载</button>':''}</div>`).join(''):'';const completed=result.jobs.filter(j=>['done','partial'].includes(j.state)&&!completedSeen.has(j.id));for(const j of completed)completedSeen.add(j.id);if(completed.length){toast('Apple Music 下载已结束，成功歌曲已加入本地音乐库');await refresh();return;}if(result.jobs.some(j=>j.state==='running'))timer=setTimeout(()=>jobs(version),document.hidden?4000:1000);}catch{if(version===generation)timer=setTimeout(()=>jobs(version),4000);}}
 async function mount(target){stop();root=target;const version=generation;const box=document.createElement('section');box.className='panel apple-music-panel';box.dataset.appleTools='';box.innerHTML='<div class="settings-row"><div><strong>Apple Music</strong><p data-apple-account>正在检查授权…</p></div><label>内容地区 <select data-apple-region aria-label="Apple Music 内容地区"><option value="cn">中国大陆</option><option value="us">美国</option><option value="hk">中国香港</option><option value="tw">中国台湾</option><option value="jp">日本</option><option value="gb">英国</option></select></label></div><div class="apple-account-actions"><button class="secondary" data-action="account">账号中心</button></div><details class="apple-help"><summary>下载说明</summary><p class="muted">登录在 Apple 官方窗口完成。当前下载 AAC 原音质，保存到上方下载目录；ALAC 无损需要额外配置。精选内容来自官方发现页，不是个人推荐。</p></details><div data-apple-jobs aria-live="polite"></div>';target.querySelector('.online-status').after(box);
  try{const s=await api('/apple/status');if(version!==generation||!root?.isConnected)return;box.querySelector('[data-apple-account]').textContent=!s.installed?'下载组件未就绪':s.authorized?'已保存本机授权；下载时检查订阅是否有效':'尚未授权；可浏览内容，下载前请登录';box.querySelector('[data-apple-region]').value=s.region;document.dispatchEvent(new Event('minelink-selects'));void jobs(version);}catch(e){if(version===generation)box.querySelector('[data-apple-account]').textContent=e.message;}
 }
 function includeFullCollection(kind,meta){
  collection={kind,id:meta.id};
  root?.querySelector('.online-playlist-hero>div')?.insertAdjacentHTML('beforeend','<button class="secondary" data-apple-all>用 Apple Music 下载完整列表</button>');
 }
 document.addEventListener('change',async event=>{if(!event.target.matches('[data-apple-region]'))return;try{await post('/apple/settings',{region:event.target.value});await remount();}catch(e){toast(e.message);}});
 document.addEventListener('click',async event=>{const button=event.target.closest('[data-apple-all],[data-apple-cancel]');if(!button||!root?.contains(button)||busy)return;busy=true;button.disabled=true;try{
  if(button.hasAttribute('data-apple-all')&&collection){
   if((await api('/online/status')).duplicatePrompt){await downloadCollection(collection);return;}
   if(!await approveDownload(true))return;
   await post('/apple/download',collection);
   localStorage.setItem('minelink-apple-active','1');
   toast('已创建 Apple Music 下载任务');
   clearTimeout(timer);void jobs();
  }
  else if(button.dataset.appleCancel){await api('/apple/jobs/'+button.dataset.appleCancel,{method:'DELETE'});clearTimeout(timer);void jobs();}
 }catch(e){toast(e.message);}finally{busy=false;button.disabled=false;}});
 return {mount,stop,includeFullCollection,async trackJobStarted(){localStorage.setItem('minelink-apple-active','1');clearTimeout(timer);void jobs();}};
}
