import {artworkUrl} from './track-art.mjs';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const group=j=>j.state==='running'?'running':j.state==='done'?'done':'error';
const labels={running:'正在下载',done:'下载完成',error:'下载失败'};
const phases={resolving:'正在获取音频',parsing:'正在解析',downloading:'正在下载',verifying:'正在检查音频',extracting:'正在提取音频'};
const bytes=n=>(Number(n||0)/1048576).toFixed(1)+' MB';
function hasPath(job){return Boolean(job.path||job.localTrackId);}
function downloadedRow(job,index,track,icon){
 const id=escape(track?.id||''),title=escape(track?.title||job.title||'歌曲下载'),artist=escape(track?.artist||job.artist||'未知歌手');
 const album=escape(track?.album||job.album||'—'),length=Number(job.audioDuration);
 const duration=length>0?Math.floor(length/60)+':'+String(Math.floor(length%60)).padStart(2,'0'):'—';
 const play=track?'data-play="'+id+'"':'disabled';
 const image=track?.cover?'<img class="cover-image" src="'+escape(artworkUrl({...track,coverSource:'album'},true))+'" loading="lazy" decoding="async" alt="">':icon('music');
 return '<article class="history-song" data-history-id="'+escape(job.id)+'">'
  +'<span class="history-order">'+String(index+1).padStart(2,'0')+'</span>'
  +'<button type="button" class="history-track" '+play+' aria-label="播放 '+title+'"><span class="art history-song-art">'+image+'</span><span><strong>'+title+'</strong><small>'+artist+'</small></span></button>'
  +'<span class="history-album" title="'+album+'">'+album+'</span><span class="history-duration">'+duration+'</span>'
  +'<div class="history-song-actions"><button type="button" class="icon-btn" '+play+' aria-label="播放 '+title+'">'+icon('play')+'</button>'
  +(track?'<button type="button" class="icon-btn favorite-row '+(track.favorite?'selected':'')+'" data-favorite="'+id+'" aria-label="'+(track.favorite?'取消喜欢 ':'喜欢 ')+title+'">'+icon('heart')+'</button>':'')
  +'<button type="button" class="icon-btn" data-history-menu="'+escape(job.id)+'" aria-label="更多操作 '+title+'">'+icon('more')+'</button></div></article>';
}
export function installDownloadHistory({api,toast,onDeleted,tracks,icon:drawIcon,onMenu}){
 let tab='done',timer,host,generation=0,busy=false,signature='',limit=48,currentJobs=[],clearing=false,managerJobs=[],mode='records',selectedIds=new Set(),single=false,preview=null,promptChoice='always';
 const view=()=>'<div class="intro"><div><h1>下载记录</h1></div></div><section class="panel" id="download-history"><div class="section-heading"><h2>我的下载</h2><div class="history-heading-actions"><button class="secondary" data-history-clear-failed hidden>一键清除失败记录</button><button class="secondary" data-history-clear>全部清除</button><button class="secondary" data-history-refresh>刷新</button></div></div><div class="download-history-tabs" role="tablist"></div><div class="download-history-list" aria-live="polite">正在读取…</div></section>';
 async function update(){if(!host?.isConnected||busy)return;busy=true;const version=generation;try{const {jobs}=await api('/download-history');if(version!==generation||!host?.isConnected)return;currentJobs=jobs;
 const local=new Map(tracks().map(track=>[track.id,track]));
 const rows=jobs.filter(job=>group(job)===tab),page=rows.slice(0,limit);
 const counts={running:0,done:0,error:0};for(const job of jobs)counts[group(job)]++;
 const next=JSON.stringify([tab,counts,page,page.map(job=>{const track=local.get(job.localTrackId);return [track?.favorite,track?.cover];})]);if(signature===next)return;signature=next;
 host.querySelector('.download-history-tabs').innerHTML=Object.entries(labels).map(([key,label])=>`<button class="secondary" data-history-tab="${key}" role="tab" aria-selected="${tab===key}">${label} · ${counts[key]}</button>`).join('');
 const clearFailed=host.querySelector('[data-history-clear-failed]');clearFailed.hidden=tab!=='error';clearFailed.disabled=!rows.length;host.querySelector('.download-history-list').innerHTML=rows.length?(tab==='done'?'<div class="history-column-head" aria-hidden="true"><span></span><span>歌曲</span><span>专辑</span><span>时长</span><span></span></div>'+page.map((item,index)=>downloadedRow(item,index,local.get(item.localTrackId),drawIcon)).join(''):page.map(j=>`<article class="download-history-row"><div class="download-history-meta"><strong>${escape(j.title||'歌曲下载')}${j.artist?' · '+escape(j.artist):''}</strong><p>${j.engineName?escape(j.engineName):j.provider==='apple'?'Apple Music':j.engine==='musicdl'?'musicdl':j.engine==='historical'?'历史下载':'原下载工具'} · ${escape(new Date(j.created||Date.now()).toLocaleString('zh-CN'))}</p><p>${j.state==='running'?(phases[j.phase]||'正在准备')+' · '+(j.provider==='apple'?(j.completed||0)+' / '+(j.total||'?')+' 首':bytes(j.bytes)+(j.total>0?' / '+bytes(j.total):'')):j.state==='done'?'已完成 · '+bytes(j.bytes):escape(j.error||(j.state==='partial'?'部分文件已下载，部分失败':'下载已停止'))}</p>${j.state==='running'?'<progress '+(j.total>0&&j.provider!=='apple'?'max="'+j.total+'" value="'+j.bytes+'"':'')+'></progress>':''}${j.path?'<p>'+escape(j.path)+'</p>':''}</div><button class="secondary danger" data-history-delete="${j.id}">${j.state==='running'?'停止并删除文件':'删除文件'}</button></article>`).join(''))+(rows.length>limit?'<button type="button" class="secondary history-more" data-history-more>显示更多</button>':''):'<p class="download-history-empty">暂无'+labels[tab]+'记录</p>';
 }catch(error){if(version===generation)toast(error.message);}finally{busy=false;}}
 function stop(){clearTimeout(timer);host=null;generation++;signature='';currentJobs=[];}
 async function poll(version){if(version!==generation||!host?.isConnected)return;if(!document.hidden)await update();if(version===generation){const economy=['low','lowest'].includes(document.documentElement.dataset.visualQuality);const active=currentJobs.some(job=>job.state==='running');timer=setTimeout(()=>poll(version),active?(economy?3200:1500):(economy?18000:8000));}}
 function mount(){stop();host=document.querySelector('#download-history');if(host){limit=48;void poll(generation);}}

 const dialog=document.createElement('dialog');dialog.id='download-delete-dialog';dialog.className='download-manager-dialog';dialog.setAttribute('aria-labelledby','history-modal-title');document.body.append(dialog);
 dialog.addEventListener('cancel',e=>{if(clearing)e.preventDefault();});
 dialog.addEventListener('close',()=>{if(!dialog.open){managerJobs=[];selectedIds.clear();preview=null;}});
 const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></svg>';
 function shell(title,subtitle,body,footer,danger=false){dialog.innerHTML='<header class="hd-header"><span class="hd-symbol '+(danger?'is-danger':'')+'">'+icon+'</span><div><p class="hd-eyebrow"'+(danger?'':' data-optional-note')+'>'+ (danger?'再次确认 · 永久删除':'DOWNLOAD HISTORY')+'</p><h2 id="history-modal-title">'+title+'</h2><p class="hd-subtitle">'+subtitle+'</p></div><button type="button" class="hd-close" data-history-cancel aria-label="关闭下载记录管理">×</button></header><div class="hd-body">'+body+'<p class="hd-error" data-history-error role="alert"></p></div><footer class="hd-footer">'+footer+'</footer>';if(!dialog.open)dialog.showModal();requestAnimationFrame(()=>dialog.querySelector('[data-history-cancel]')?.focus());}
 function updateSelection(){const count=selectedIds.size,output=dialog.querySelector('[data-selection-count]');if(output)output.textContent='已选 '+count+' / '+managerJobs.length+' 项';const all=dialog.querySelector('[data-history-all]');if(all){all.checked=count===managerJobs.length&&count>0;all.indeterminate=count>0&&count<managerJobs.length;}const next=dialog.querySelector('[data-history-next]');if(next){next.disabled=mode==='files'?!count:!managerJobs.length;next.textContent=mode==='files'?'继续，检查删除后果':'清除 '+managerJobs.length+' 条记录';}}
 function renderManager(){preview=null;const cards=single?'':'<div class="hd-modes" aria-label="清理模式"><button type="button" class="hd-mode" data-history-mode="records" aria-pressed="'+(mode==='records')+'"><span class="hd-mode-mark">✓</span><strong>仅清除记录</strong><span>保留歌曲和全部文件</span></button><button type="button" class="hd-mode hd-mode-danger" data-history-mode="files" aria-pressed="'+(mode==='files')+'"><span class="hd-mode-mark">!</span><strong>彻底删除</strong><span>删除所选记录及对应文件</span></button></div>';
  let body=cards;if(mode==='records')body+='<div class="hd-note"><strong>让列表归零，音乐照常保留</strong><p>将清空当前 '+managerJobs.length+' 条记录，包含正在下载、已完成和失败记录。歌曲、歌词、封面及其他文件不会删除，正在下载的任务会继续。</p></div><p class="hd-hint">需要删除某些文件时，请先切换“彻底删除”并选择对应项目。</p>';
  else body+='<div class="hd-selection"><label><input type="checkbox" data-history-all> 全选</label><span data-selection-count></span></div><div class="hd-task-list" aria-label="待彻底删除的下载列表">'+managerJobs.map(j=>'<label class="hd-task"><input type="checkbox" data-history-pick="'+escape(j.id)+'" '+(selectedIds.has(j.id)?'checked':'')+'><span class="hd-task-info"><strong>'+escape(j.title||'下载任务')+'</strong><small>'+escape(j.artist||'')+(j.artist?' · ':'')+escape(j.path||((j.files||[]).length+' 个已记录文件'))+'</small></span><span class="hd-status">'+labels[group(j)]+'</span></label>').join('')+'</div><p class="hd-hint">这里只处理选中任务产生的文件，不会清空整个下载文件夹。下一步仍需再次确认。</p>';
  if(single)body+='<fieldset class="hd-prompt-options"><legend>后续单条删除提示</legend>'+[['always','每次询问'],['day','今日不再提示（24 小时）'],['never','以后不再提示']].map(([value,label])=>'<label><input type="radio" name="history-prompt" value="'+value+'" '+(promptChoice===value?'checked':'')+'> '+label+'</label>').join('')+'</fieldset>';
  shell(single?'删除这条下载':'全部清除',single?'先检查项目，下一步说明删除后果。':'选择处理方式。默认仅清除记录，保留本地音乐。',body,'<button type="button" class="secondary" data-history-cancel>取消</button><button type="button" class="'+(mode==='files'?'hd-danger-button':'primary')+'" data-history-next></button>');updateSelection();
 }
 function renderFinal(){const p=preview;shell('确认永久删除这 '+p.count+' 项？','这一步会删除文件，操作后无法通过本软件恢复。','<div class="hd-warning"><strong>继续后会发生什么</strong><ul><li>停止所选项目中仍在下载的任务。</li><li>永久删除这些任务产生的音频、歌词、封面和临时文件。</li><li>移除对应下载记录、音乐库歌曲及歌单关联。</li><li>文件不会进入本软件的回收站；想再听时需要重新下载或从备份恢复。</li></ul></div><div class="hd-final-summary">'+p.count+' 个下载项目 · 当前关联 '+p.fileCount+' 个文件'+(p.running?' · '+p.running+' 个任务将停止':'')+'</div><div class="hd-task-list hd-final-list">'+p.items.map(j=>'<div class="hd-task"><span class="hd-task-info"><strong>'+escape(j.title)+'</strong><small>'+escape(j.files.join('、')||'当前没有已记录文件；会清理该任务记录及产生的临时内容')+'</small></span></div>').join('')+'</div>','<label class="hd-consent"><input type="checkbox" data-history-understand> 我已了解：所选文件将被永久删除</label><button type="button" class="secondary" data-history-back>返回列表</button><button type="button" class="secondary" data-history-cancel>取消</button><button type="button" class="hd-danger-button" data-history-permanent disabled>确认永久删除 '+p.count+' 项</button>',true);}
 function setWorking(value){clearing=value;for(const el of dialog.querySelectorAll('button,input'))el.disabled=value;}
 async function afterResult(result,permanent,failedOnly=false){if(result.deletedTrackIds?.length)await onDeleted(result.deletedTrackIds);signature='';await update();document.dispatchEvent(new Event('minelink-download-history-changed'));if(result.ok){dialog.close();toast(permanent?'所选记录和对应本地文件已删除':failedOnly?'已清除 '+result.removed+' 条失败记录':'下载记录已清空，歌曲和其他文件已保留');}else{managerJobs=(await api('/download-history')).jobs;selectedIds=new Set(result.failed.map(f=>f.id));shell('部分项目未能删除','未删除成功的记录已保留，可以检查原因后重试。','<div class="hd-warning">'+result.failed.map(f=>'<p><strong>'+escape(f.title)+'</strong><br>'+escape(f.error)+'</p>').join('')+'</div>','<button class="secondary" data-history-cancel>关闭</button><button class="primary" data-history-back>返回列表</button>',true);}}
 async function startDelete(id){
  const {jobs,deletePrompt}=await api('/download-history');
  single=Boolean(id);managerJobs=single?jobs.filter(job=>job.id===id):jobs;
  if(single&&!managerJobs.length)throw Error('此记录已变化，请刷新后重试');
  if(single&&['day','never'].includes(deletePrompt)){await afterResult(await api('/download-history/'+encodeURIComponent(id),{method:'DELETE'}),true);return;}
  mode=single?'files':'records';promptChoice='always';selectedIds=new Set(managerJobs.map(job=>job.id));renderManager();
 }
 document.addEventListener('contextmenu',event=>{const row=event.target.closest('.history-song');if(row){event.preventDefault();row.querySelector('[data-history-menu]').click();}});
 document.addEventListener('change',event=>{const e=event.target;if(e.hasAttribute('data-history-pick')){e.checked?selectedIds.add(e.dataset.historyPick):selectedIds.delete(e.dataset.historyPick);updateSelection();}else if(e.hasAttribute('data-history-all')){selectedIds=new Set(e.checked?managerJobs.map(j=>j.id):[]);for(const field of dialog.querySelectorAll('[data-history-pick]'))field.checked=e.checked;updateSelection();}else if(e.hasAttribute('data-history-understand'))dialog.querySelector('[data-history-permanent]').disabled=!e.checked;});
 document.addEventListener('click',async event=>{const button=event.target.closest('[data-history-menu],[data-history-more],[data-history-tab],[data-history-refresh],[data-history-delete],[data-history-cancel],[data-history-clear],[data-history-clear-failed],[data-history-mode],[data-history-next],[data-history-back],[data-history-permanent]');if(!button||clearing)return;
  try{
   if(button.dataset.historyMenu){const job=currentJobs.find(item=>item.id===button.dataset.historyMenu);if(job)onMenu(job,hasPath(job));return;}
   if(button.hasAttribute('data-history-more')){limit+=48;signature='';return update();}
   if(button.dataset.historyTab){tab=button.dataset.historyTab;limit=48;signature='';return update();}if(button.hasAttribute('data-history-refresh')){signature='';return update();}if(button.hasAttribute('data-history-cancel'))return dialog.close();
   if(button.hasAttribute('data-history-clear-failed')){
    if(tab!=='error')return;
    setWorking(true);button.disabled=true;
    try{await afterResult(await api('/download-history/clear',{method:'POST',body:JSON.stringify({confirmRecords:true,scope:'failed'})}),false,true);}
    finally{if(button.isConnected)button.disabled=!host?.querySelector('.download-history-row');}
    return;
   }
   if(button.hasAttribute('data-history-clear')||button.dataset.historyDelete){
    setWorking(true);
    if(button.dataset.historyDelete)document.querySelector('#simple-dialog[open]')?.close();
    await startDelete(button.dataset.historyDelete);
    return;
   }
   if(button.dataset.historyMode){mode=button.dataset.historyMode;renderManager();return;}if(button.hasAttribute('data-history-back'))return renderManager();
   if(button.hasAttribute('data-history-next')){if(mode==='records'){setWorking(true);await afterResult(await api('/download-history/clear',{method:'POST',body:JSON.stringify({confirmRecords:true})}),false);}else{if(single)promptChoice=dialog.querySelector('[name=history-prompt]:checked')?.value||'always';setWorking(true);preview=await api('/download-history/delete-preview',{method:'POST',body:JSON.stringify({ids:[...selectedIds]})});setWorking(false);renderFinal();}return;}
   if(button.hasAttribute('data-history-permanent')){if(!preview||!dialog.querySelector('[data-history-understand]')?.checked)return;setWorking(true);button.textContent='正在停止任务并删除文件…';if(single&&promptChoice!=='always')await api('/online/preferences',{method:'POST',body:JSON.stringify({deletePrompt:promptChoice})});await afterResult(await api('/download-history/delete-files',{method:'POST',body:JSON.stringify({token:preview.token,confirmPermanent:true})}),true);}
  }catch(error){if(dialog.open){const output=dialog.querySelector('[data-history-error]');if(output)output.textContent=error.message;}toast(error.message);}
  finally{if(clearing){setWorking(false);const permanent=dialog.querySelector('[data-history-permanent]');if(permanent){permanent.disabled=!dialog.querySelector('[data-history-understand]')?.checked;permanent.textContent='确认永久删除 '+preview.count+' 项';}updateSelection();}}
 });
 return {view,mount,stop,async deleteForTrack(id){
  const {jobs}=await api('/download-history');const job=jobs.find(item=>item.localTrackId===id&&item.ownsSingleTrack);
  if(!job)return false;
  document.querySelector('#simple-dialog[open]')?.close();
  await startDelete(job.id);return true;
 }};
}
