function decodeFile(data){
 const bytes=new Uint8Array(data);
 if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(bytes);
 if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be').decode(bytes);
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
 catch{return new TextDecoder('gb18030').decode(bytes);}
}

const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={ready:'上次检测可用',checking:'检测中',invalid:'音源无效',stopped:'版本服务已停用','media-unavailable':'音频检查未通过','media-not-found':'歌曲音频资源不存在','media-format':'音频地址格式不兼容','service-failure':'音源服务失败','not-found':'远程资源不存在',timeout:'连接超时',initialization:'脚本初始化失败',unreachable:'暂时无法连接',authorization:'需要授权',unsupported:'格式或功能不支持',limited:'受到限流',disabled:'已停用（服务器下线或接口变更）',degraded:'降级（最近失败）',unknown:'未验证'};
const available=s=>s.kind==='subscription'?false:(s.available??(s.usable===true||s.status==='ready'||(s.status==='checking'&&s.registered===true)));
const badge=s=>s.kind==='subscription'&&s.status==='ready'?'订阅已读取':available(s)?(s.status==='checking'?'已导入 · 验证音频中':s.status==='ready'?labels.ready:'已导入 · '+(labels[s.status]||'音频检测未通过')):labels[s.status]||'未验证';
const engineNames={ 'wy-engine':'网易云引擎','kg-engine':'酷狗引擎','qishui-engine':'汽水引擎' };
export function engineOptions(status){const platform=(status.downloadEngines||[]).filter(id=>engineNames[id]);const base=platform.length?platform.map(id=>`<option value="${escape(id)}">${engineNames[id]}</option>`).join(''):'<option value="legacy" disabled>下载引擎仅完整安装包提供</option>';return base+(status.customEngines||[]).map(s=>{const off=s.healthStatus==='disabled',degraded=s.healthStatus==='degraded';return '<option value="'+escape(s.id)+'" '+((available(s)&&!off)?'':'disabled')+'>'+escape(s.name)+(off?' · 已停用':degraded?' · 降级':s.status==='ready'?'':' · '+(available(s)?'可尝试':escape(badge(s))))+'</option>';}).join('');}
export function sourceManagerMarkup(){return '<input type="file" hidden id="custom-source-file" accept=".js,.cjs,.json,.txt,.xml,.py" multiple><div class="custom-source-manager"><div class="custom-source-heading"><strong>已导入音源</strong><button type="button" class="secondary" data-source-refresh>刷新状态</button></div><p>初始化成功后即可选择音源，音频检测会继续运行。更换网络后可点“重新检测”。LX 音源配合对应平台搜索，MusicFree 音源也会出现在在线音乐列表。</p><p class="custom-import-progress" role="status" aria-live="polite"></p><div data-source-list></div><details><summary>支持哪些配置？</summary><p>支持 LX / MusicFree 的 JS 音源、MusicFree JSON 订阅和 TXT 地址清单，以及 MineLink JSON / XML 接口配置。文件扩展名相同也可能采用不同协议，不兼容的文件会保留识别结果与原因。Python 程序不会执行。</p></details></div>';}
export function installSourceManager({api,toast}){
 let busy=false,lastHost,lastRows,engineKey,backgroundRefresh=false;
 const kinds={subscription:'订阅清单',script:'脚本',unknown:'未识别格式'};
 const list=async supplied=>{
  const host=document.querySelector('[data-source-list]');
  if(!host)return;
  const items=supplied||(await api('/custom-sources')).items;
  if(!host.isConnected)return;
  const fingerprint=JSON.stringify(items.map(({id,name,status,message,registered,checked})=>[id,name,status,message,registered,checked]));
  if(host===lastHost&&fingerprint===lastRows)return;
  lastHost=host;lastRows=fingerprint;
  host.innerHTML=items.length?items.map(s=>{
   const disabled=busy||s.status==='checking'?'disabled':'';
   const details=[kinds[s.kind]||s.kind,s.kind==='subscription'&&s.childCount!=null?'包含 '+s.childCount+' 个子项':'',s.version,s.test?'已验证 '+Math.round(s.test.duration)+' 秒音频':available(s)&&s.status!=='ready'?(s.status==='checking'?'可选择 · 正在验证音频':'可选择 · 音频检测未通过'):'' ].filter(Boolean).join(' · ');
   return '<article class="custom-source-item"><div><strong>'+escape(s.name)+'</strong><span class="custom-source-state" data-status="'+escape(s.status)+'">'+escape(badge(s))+'</span><p>'+escape(s.message)+'</p><small>'+escape(details)+'</small></div><div class="custom-source-actions"><button class="secondary" data-source-check="'+escape(s.id)+'" '+disabled+'>重新检测</button><button class="secondary" data-source-remove="'+escape(s.id)+'" '+disabled+'>移除</button></div></article>';
  }).join(''):'<p class="muted">还没有导入音源。可导入文件或粘贴音源地址。</p>';
 };
 async function updateEngines(){
  const status=await api('/online/status');
  for(const select of document.querySelectorAll('[data-download-pref="engine"],#download-engine')){select.innerHTML=engineOptions(status);select.value=status.engine;}
  document.dispatchEvent(new CustomEvent('minelink-sources-changed',{detail:status}));
  document.dispatchEvent(new Event('minelink-selects'));
 }
 async function sync(){await list();await updateEngines();}
 async function refreshInBackground(){
  if(backgroundRefresh)return;
  backgroundRefresh=true;
  try{
   let items=(await api('/custom-sources')).items;
   const syncEngines=async()=>{
    const key=JSON.stringify(items.filter(available).map(s=>[s.id,s.name,s.kind,s.status]));
    if(key!==engineKey){engineKey=key;await updateEngines();}
   };
   while(items.some(item=>item.status==='checking')){
    await new Promise(resolve=>setTimeout(resolve,document.hidden?1600:900));
    items=(await api('/custom-sources')).items;
    await list(items);
    await syncEngines();
   }
   await list(items);
   await syncEngines();
  }catch{}finally{backgroundRefresh=false;}
 }
 async function follow({id}){
  for(;;){
   const state=await api('/custom-sources/jobs/'+id);
   await list(state.items);
   const key=JSON.stringify(state.items.filter(available).map(s=>[s.id,s.name,s.kind,s.status]));
   if(key!==engineKey){engineKey=key;await updateEngines();}
   if(state.status==='done')return state.result;
   if(state.status==='error')throw Error(state.error);
   const economy=['low','lowest'].includes(document.documentElement.dataset.visualQuality);
   await new Promise(resolve=>setTimeout(resolve,document.hidden?1200:economy?500:230));
  }
 }
 function progress(message){const e=document.querySelector('.custom-import-progress');if(e)e.textContent=message;}
 function lock(value){busy=value;for(const e of document.querySelectorAll('[data-import-source],[data-source-paste],[data-source-check],[data-source-remove],[data-source-refresh]'))e.disabled=value;}
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{if(b.hasAttribute('data-import-source')){if(!busy)document.querySelector('#custom-source-file')?.click();}else if(b.hasAttribute('data-source-paste')){if(!busy)pasteLinks();}else if(b.hasAttribute('data-source-refresh'))await sync();else if(b.dataset.sourceCheck){if(busy)return;lock(true);progress('正在重新检测音源与实际音频…');try{const r=await follow(await api('/custom-sources/'+b.dataset.sourceCheck+'/check?wait=0',{method:'POST',body:'{}'}));progress(r.item.message);await sync();}finally{lock(false);}}else if(b.dataset.sourceRemove){if(busy)return;await api('/custom-sources/'+b.dataset.sourceRemove,{method:'DELETE'});await sync();toast('音源已移除');}}catch(error){progress(error.message);toast(error.message);}});

 async function submit(sources){
  lock(true);
  let ready=0,other=0,duplicates=0,subscriptions=0;
  const notes=new Set();
  try{
   for(const [i,source] of sources.entries()){
    progress('正在导入 '+(i+1)+' / '+sources.length+'：'+source.name);
    try{
     if(source.size>9*1024*1024)throw Error('文件超过 9 MB');
     const content=await source.read();
     const result=await follow(await api('/custom-sources/import?wait=0',{method:'POST',body:JSON.stringify({filename:source.name,content})}));
     for(const item of result.items||[]){
      if(item.duplicate)duplicates++;
      else if(item.kind==='subscription'&&item.status==='ready')subscriptions++;
      else if(item.status==='ready'||available(item))ready++;
      else other++;
     }
     if(result.notice)notes.add(result.notice);
     if(!result.items?.length&&!result.notice)notes.add('没有找到新的音源，请核对地址或文件内容');
     await list();
    }catch(error){other++;notes.add(error.message);}
   }
   await sync();
   void refreshInBackground();
   const report=['新增可用 '+ready+' 个','需要处理 '+other+' 个'];
   if(subscriptions)report.push('已读取订阅 '+subscriptions+' 个，子音源继续加载');
   if(duplicates)report.push('已导入 '+duplicates+' 个');
   progress(report.join(' · ')+(notes.size?'。'+[...notes].join('。'):''));
  }catch(error){progress(error.message);toast(error.message);}
  finally{lock(false);}
 }

 async function pasteLinks(){
  let clipboard='';
  try{clipboard=(await window.minelinkBridge?.readClipboard?.())||(await navigator.clipboard.readText())||'';}catch{}
  clipboard=String(clipboard).trim().slice(0,24000);
  const dialog=document.createElement('dialog');
  dialog.className='dialog source-paste-dialog';
  dialog.setAttribute('aria-labelledby','source-paste-title');
  dialog.innerHTML='<form method="dialog"><h2 id="source-paste-title">粘贴音源地址</h2><label class="source-paste-field"><span>音源链接（每行一个）</span><textarea name="links" rows="6" maxlength="24000" required placeholder="https://…/music.json 或 https://…/latest.js"></textarea></label><p class="muted">支持洛雪 LX / MusicFree 的 JS 脚本、MusicFree 订阅清单、青听 music.json 线路配置和 TXT 地址清单。</p><div class="menu-actions"><button type="button" class="secondary" data-paste-clipboard>再读一次剪贴板</button><button type="button" class="secondary" data-close-source-paste>取消</button><button class="primary" type="submit" value="import">导入</button></div></form>';
  const area=dialog.querySelector('textarea');
  area.value=clipboard;
  dialog.querySelector('[data-paste-clipboard]').onclick=async()=>{
   try{area.value=((await window.minelinkBridge?.readClipboard?.())||(await navigator.clipboard.readText())||'').trim().slice(0,24000);area.focus();area.select();}
   catch{area.focus();}
  };
  dialog.querySelector('[data-close-source-paste]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
   const source=dialog.querySelector('textarea').value.trim();
   if(dialog.returnValue==='import'&&source&&!busy)void submit([{name:'粘贴的音源地址.txt',read:()=>source}]);
   dialog.remove();
  },{once:true});
  document.body.append(dialog);
  dialog.showModal();
  requestAnimationFrame(()=>{area.focus();area.setSelectionRange(area.value.length,area.value.length);});
 }

 document.addEventListener('change',event=>{
  if(event.target.id!=='custom-source-file'||busy)return;
  const files=[...event.target.files].slice(0,10);
  event.target.value='';
  if(files.length)void submit(files.map(file=>({name:file.name,size:file.size,read:async()=>decodeFile(await file.arrayBuffer())})));
 });
 return {mount:()=>list().catch(e=>{const h=document.querySelector('[data-source-list]');if(h)h.textContent='无法读取音源列表：'+e.message;})};
}
