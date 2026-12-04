const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(items)=>items.map(([value,label])=>'<option value="'+escape(value)+'">'+escape(label)+'</option>').join('');

export function playlistTarget(playlists,{exclude='',optional=false}={}){
  return '<label>目标歌单<select name="target">'+options([
    ['',optional?'只下载到本地音乐库':'请选择歌单'],
    ...playlists.filter(p=>p.id!==exclude).map(p=>[p.id,p.name]),['new','新建歌单']
  ])+'</select></label><label data-new-playlist hidden>歌单名称<input name="playlistName" maxlength="50" disabled></label>';
}
export function bindPlaylistTarget(form,{required=false}={}){
  const {target,playlistName}=form.elements;
  target.required=required;
  target.addEventListener('change',()=>{
    const creating=target.value==='new';
    playlistName.closest('label').hidden=!creating;
    playlistName.disabled=!creating;
    playlistName.required=creating;
    if(creating)playlistName.focus();
  });
}
export function confirmRepeatDownload(track,{batch=false}={}){
  const dialog=document.createElement('dialog');
  dialog.className='dialog download-prompt';
  dialog.innerHTML='<h2>这首歌已经下载过了</h2><p>'+escape(track.title)+(track.artist?' · '+escape(track.artist):'')+'</p>'+
    '<p class="muted">再次下载会另存一份。</p>'+
    '<label><input type="radio" name="duplicate-scope" value="one" checked> 只处理这首</label><br>'+
    (batch?'<label><input type="radio" name="duplicate-scope" value="batch"> 本次不再提示</label><br>':'')+
    '<label><input type="radio" name="duplicate-scope" value="always"> 以后不再询问</label>'+
    '<div class="menu-actions"><button type="button" class="secondary" data-duplicate-skip>'+ (batch?'跳过这首':'取消') +'</button>'+
    '<button type="button" class="primary" data-confirm autofocus>重复下载</button></div>';
  document.body.append(dialog);
  return new Promise(resolve=>{
    const finish=(decision,scope='one')=>{resolve({decision,scope});dialog.close();};
    dialog.addEventListener('close',()=>{resolve({decision:'skip',scope:'one'});dialog.remove();},{once:true});
    dialog.querySelector('[data-duplicate-skip]').onclick=()=>finish('skip');
    dialog.querySelector('[data-confirm]').onclick=()=>finish('download',dialog.querySelector('[name=duplicate-scope]:checked').value);
    dialog.showModal();
  });
}

export function installBatchDownloads({api,approveDownload,refresh,toast}){
  const selections=new Map();
  let configuring=false,pollTimer,batchDialog,polling=false,notifyEnd=false;
  const post=input=>api('/online/batches',{method:'POST',body:JSON.stringify(input)});
  const selection=key=>selections.get(key);
  function actions(key,count,collection){
    const current=selection(key);
    const all=collection?'全部下载':'下载本列表';
    return '<div class="batch-actions">'+
      '<button type="button" class="secondary" data-batch-select aria-pressed="'+Boolean(current)+'">'+(current?'取消多选':'批量下载')+'</button>'+
      '<button type="button" class="secondary" data-batch-select-page '+(current?'':'hidden')+'>全选显示歌曲</button>'+
      '<button type="button" class="primary" data-batch-picked '+(current?'':'hidden')+(current?.size?'':' disabled')+'>下载所选（'+(current?.size||0)+'）</button>'+
      '<button type="button" class="secondary" data-batch-all '+(count?'':'disabled')+'>'+all+'</button>'+
      '<button type="button" class="secondary" data-batch-progress>批次进度</button></div>';
  }
  function list(key,count,collection,grid){
    return '<section data-batch-list="'+escape(key)+'" data-batch-collection="'+escape(collection?JSON.stringify(collection):'')+'"'+(selection(key)?' data-selecting':'')+'>'+
      actions(key,count,collection)+grid+'</section>';
  }
  function checkbox(key,track){
    return '<input class="batch-check" type="checkbox" data-batch-track value="'+escape(track.id)+'" aria-label="选择 '+escape(track.title)+'" '+(selection(key)?.has(track.id)?'checked':'')+'>';
  }
  function syncRow(input,active){
    const row=input.closest('.discovery-card');
    const button=row?.querySelector('[data-online-play]');
    if(!button)return;
    const label=button.getAttribute('aria-label');
    if(active){
      button.dataset.playLabel??=label;
      button.setAttribute('aria-label',input.getAttribute('aria-label'));
      button.setAttribute('aria-pressed',String(input.checked));
    }else if(button.dataset.playLabel){
      button.setAttribute('aria-label',button.dataset.playLabel);
      button.removeAttribute('aria-pressed');
      delete button.dataset.playLabel;
    }
    row.classList.toggle('batch-row-picked',active&&input.checked);
  }
  function update(list){
    const picked=selection(list.dataset.batchList);
    list.toggleAttribute('data-selecting',Boolean(picked));
    const select=list.querySelector('[data-batch-select]');
    select.setAttribute('aria-pressed',Boolean(picked));
    select.textContent=picked?'取消多选':'批量下载';
    list.querySelector('[data-batch-select-page]').hidden=!picked;
    const button=list.querySelector('[data-batch-picked]');
    button.hidden=!picked;
    button.disabled=!picked?.size;
    button.textContent='下载所选（'+(picked?.size||0)+'）';
    for(const input of list.querySelectorAll('[data-batch-track]')){
      input.checked=Boolean(picked?.has(input.value));
      syncRow(input,Boolean(picked));
    }
  }
  function popup(content){
    const node=document.createElement('dialog');
    node.className='dialog download-prompt batch-dialog';
    node.innerHTML=content;
    document.body.append(node);
    node.addEventListener('close',()=>node.remove(),{once:true});
    node.querySelector('[data-batch-close]').onclick=()=>node.close();
    node.showModal();
    return node;
  }
  function show(batch){
    const host=batchDialog?.querySelector('[data-batch-result]');
    if(!host)return;
    if(!batch){host.textContent='当前没有批量下载记录。';return;}
    const counts=batch.results.reduce((n,r)=>(n[r.state]=(n[r.state]||0)+1,n),{});
    const status=batch.pendingDuplicate?'等待确认重复下载':batch.state==='running'?(batch.total?'正在下载':'正在读取歌曲列表'):batch.state==='error'?'批次未完成':'批次已结束';
    host.innerHTML='<p role="status">'+status+' · '+batch.results.length+' / '+(batch.total||'待确定')+'</p>'+
      '<p>已下载 '+(counts.done||0)+' · 复用 '+(counts.reused||0)+' · 跳过 '+(counts.skipped||0)+' · 失败 '+(counts.error||0)+'</p>'+
      (batch.warning?'<p>'+escape(batch.warning)+'</p>':'')+(batch.error?'<p>'+escape(batch.error)+'</p>':'')+
      (counts.error?'<details><summary>查看失败歌曲</summary><ul>'+batch.results.filter(r=>r.state==='error').map(r=>'<li>'+escape(r.title)+' · '+escape(r.error)+'</li>').join('')+'</ul></details>':'');
  }
  async function follow(notify=false){
    notifyEnd||=notify;
    if(polling)return;
    clearTimeout(pollTimer);
    polling=true;
    try{
      const {batch}=await api('/online/batches');
      show(batch);
      if(batch?.state==='running'){
        if(batch.pendingDuplicate){
          const {decision,scope}=await confirmRepeatDownload(batch.pendingDuplicate,{batch:true});
          const result=await api('/online/batches/duplicate',{method:'POST',body:JSON.stringify({batchId:batch.id,id:batch.pendingDuplicate.id,decision,scope})});
          show(result.batch);
        }
        pollTimer=setTimeout(follow,1000);
      }
      else if(notifyEnd&&batch){
        notifyEnd=false;
        toast(batch.state==='error'?batch.error:'批量下载已结束，可查看批次进度和下载记录');
        await refresh();
      }
    }catch(error){
      if(notifyEnd||batchDialog?.open)pollTimer=setTimeout(follow,4000);
    }finally{polling=false;}
  }
  function progress(){
    if(batchDialog?.open)return;
    batchDialog=popup('<h2>批量下载进度</h2><div data-batch-result>正在读取…</div><div class="menu-actions"><button class="secondary" data-batch-close>关闭</button></div>');
    void follow();
  }
  async function configure(input,engine,name){
    if(configuring)return;
    configuring=true;
    try{
      const [{playlists},{batch}]=await Promise.all([api('/tracks'),api('/online/batches')]);
      if(batch?.state==='running'){progress();return;}
      const scope=input.collection?'当前列表全部可用歌曲':input.ids.length+' 首歌曲';
      const dialog=popup('<h2>批量下载</h2><p>'+escape(scope)+' · '+escape(name)+'</p>'+
        '<form data-batch-options><div class="download-fields">'+
        '<label>音质<select name="level">'+options([['highest','最高可用'],['standard','标准音质'],['exhigh','高音质'],['lossless','无损'],['hires','高解析无损']])+'</select></label>'+
        '<label>文件格式<select name="format">'+options([['auto','音源原格式'],['mp3','MP3'],['flac','FLAC']])+'</select></label>'+
        playlistTarget(playlists,{optional:true})+'</div><p class="muted">音质和格式按每首歌可用的音源检查。下载成功或复用现有文件后，会加入所选歌单。</p>'+
        '<div class="menu-actions"><button type="button" class="secondary" data-batch-close>取消</button><button class="primary" type="submit">开始下载</button></div></form>');
      const form=dialog.querySelector('form');
      bindPlaylistTarget(form);
      const choice=await new Promise(resolve=>{
        dialog.addEventListener('close',()=>resolve(null),{once:true});
        form.onsubmit=event=>{
          event.preventDefault();
          const {level,format,target,playlistName}=Object.fromEntries(new FormData(form));
          if(target==='new'&&!playlistName.trim()){form.elements.playlistName.focus();return;}
          resolve({level,format,playlistId:target==='new'?null:target,playlistName});
          dialog.close();
        };
      });
      if(!choice||!await approveDownload(true))return;
      await post({...input,...choice,engine,promptDuplicates:true});
      toast('已启动批量下载');
      progress();
      void follow(true);
    }catch(error){toast(error.message);}
    finally{configuring=false;}
  }
  document.addEventListener('change',event=>{
    const input=event.target.closest('[data-batch-track]');
    const list=input?.closest('[data-batch-list]');
    const picked=list&&selection(list.dataset.batchList);
    if(!picked)return;
    if(input.checked)picked.add(input.value);
    else picked.delete(input.value);
    update(list);
  });
  function selectRow(event){
    const row=event.target.closest('[data-selecting] .discovery-card');
    if(!row||event.target.closest('input,[data-online-like],[data-online-download]'))return false;
    const input=row.querySelector('[data-batch-track]');
    if(!input)return false;
    input.click();
    return true;
  }
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.isComposing||!['Enter',' '].includes(event.key))return;
    if(!event.target.closest('[data-selecting] [data-online-play]'))return;
    event.preventDefault();
    if(!event.repeat)selectRow(event);
  },{capture:true});
  function handle(button,engine,name){
    if(button.matches('[data-batch-progress]')){progress();return;}
    const list=button.closest('[data-batch-list]');
    const key=list.dataset.batchList;
    if(button.matches('[data-batch-select]')){
      if(selection(key))selections.delete(key);
      else{
        if(selections.size>=20)selections.delete(selections.keys().next().value);
        selections.set(key,new Set());
      }
      update(list);
    }else if(button.matches('[data-batch-select-page]')){
      for(const input of list.querySelectorAll('[data-batch-track]'))selection(key).add(input.value);
      update(list);
    }else{
      const collection=button.matches('[data-batch-all]')&&list.dataset.batchCollection?JSON.parse(list.dataset.batchCollection):null;
      const ids=button.matches('[data-batch-picked]')?[...selection(key)]:[...new Set([...list.querySelectorAll('[data-batch-track]')].map(input=>input.value))];
      if(collection||ids.length)void configure(collection?{collection}:{ids},engine,name);
    }
  }
  return {list,checkbox,handle,progress,configure,selectRow,active:key=>Boolean(selection(key)),picked:(key,id)=>Boolean(selection(key)?.has(id))};
}
