import {randomUUID} from 'node:crypto';
import {highestLevels} from './playlist-actions.mjs';

export function batchDownloads({online, apple, playlists, loadPage, ownPlaylist, createPlaylist}) {
  const batches = new Map();
  let closed = false;
  const decisions=new Map();
  const view = ({uid,...batch}) => batch;

  async function run(batch,input) {
    const {uid}=batch;
    let warning='';
    const ids=new Set(input.ids||[]);
    if(input.collection){
      let seenRows=0;
      for(let page=1;page<=100&&!closed;page++){
        let result;
        try{result=await loadPage(uid,input.collection,page);}
        catch(error){warning='第 '+page+' 页读取失败：'+error.message;break;}
        const previous=ids.size;
        seenRows+=result.tracks.length;
        for(const track of result.tracks)ids.add(track.id);
        if(!result.more){
          if(result.count>seenRows)warning='平台报告 '+result.count+' 首，本次读取 '+seenRows+' 首';
          break;
        }
        if(page===100||previous===ids.size){warning='平台分页未完整返回，已处理读取到的歌曲';break;}
      }
    }
    if(!ids.size)throw Error(warning||'没有可下载的歌曲');
    batch.total=ids.size;
    batch.warning=warning;
    batch.playlistId=input.playlistId||null;
    for(const id of ids){
      if(closed)return;
      const track=online.get(uid,id);
      let result;
      try{
        if(!track)throw Error('歌曲已不可用，请重新加载列表');
        let allowDuplicate=false,existing;
        if(input.promptDuplicates){
          existing=await playlists.reusable(uid,id,'standard','auto');
          if(closed)return;
          if(existing){
            const decision=batch.skipDuplicatePrompts||online.preferences(uid).duplicatePrompt===false?'download':await waitForDecision(batch,track);
            if(closed)return;
            if(decision==='skip'){batch.results.push({id,title:track.title,state:'skipped'});continue;}
            allowDuplicate=true;
          }
        }
        result=await one(uid,track,input,allowDuplicate,existing);
        if(closed)return;
        if(!batch.playlistId&&input.playlistName)batch.playlistId=createPlaylist(uid,input.playlistName);
        if(batch.playlistId)playlists.place(uid,batch.playlistId,[result.trackId]);
      }catch(error){result={state:'error',error:error.message};}
      batch.results.push({id,title:track?.title||id,...result});
    }
    batch.state='done';
  }

  function waitForDecision(batch,track){
    batch.pendingDuplicate={id:track.id,title:track.title,artist:track.artist};
    return new Promise(resolve=>decisions.set(batch.id,resolve));
  }

  async function one(uid,track,{engine,level,format},allowDuplicate=false,previousTrackId){
    const id=track.id, isApple=track.source==='apple';
    if(isApple&&engine!=='legacy')throw Error('Apple Music 请使用原下载工具（账号授权）');
    const pending=[...online.jobs.values()].filter(job=>job.state==='running');
    await Promise.allSettled(pending.map(job=>online.executions.get(job.id)));
    if(closed)throw Error('播放器正在退出');
    const existing=allowDuplicate||level==='highest'?null:await playlists.reusable(uid,id,level,format);
    if(existing)return {state:'reused',trackId:existing};
    const options=isApple?await apple.choices(uid):await online.downloadChoices(uid,id,engine);
    if(!options.choices?.length)throw Error(options.notice||'音源暂无可下载音质');
    if(options.formats&&!options.formats.includes(format))throw Error('此音源不支持所选文件格式');
    const choices=level==='highest'?highestLevels(options.choices):options.choices.filter(choice=>choice.level===level);
    let lastError='此音源不支持所选音质';
    for(const choice of choices){
      const reused=!allowDuplicate&&await playlists.reusable(uid,id,choice.level,format);
      if(reused)return {state:'reused',trackId:reused};
      if(closed)throw Error('播放器正在退出');
      const selection={engine,level:choice.level,format};
      const job=isApple?await apple.submit(uid,{...selection,url:track.externalUrl,title:track.title,trackId:id,allowDuplicate}):online.download(uid,id,selection,{checkLocal:false,allowDuplicate});
      await online.executions.get(job.id);
      const final=online.jobs.get(job.id)||job;
      const trackId=isApple?(final.localIds?.length===1?final.localIds[0]:previousTrackId):final.trackId;
      if(['done','partial'].includes(final.state)&&trackId)return {state:final.reused?'reused':'done',trackId,level:choice.level,jobId:job.id};
      lastError=final.error||'下载结束，但未找到对应的本地音乐';
      if(isApple||final.state==='cancelled')break;
    }
    throw Error(lastError);
  }

  return {
    start(uid,input) {
      const active=[...batches.values()].find(batch=>batch.uid===uid&&batch.state==='running');
      if(active)throw Error('当前批量下载仍在进行，请先查看进度');
      if(input.playlistId)ownPlaylist(uid,input.playlistId);
      for(const [id,batch] of batches)if(batch.uid===uid&&batch.state!=='running')batches.delete(id);
      const batch={id:randomUUID(),uid,state:'running',total:0,results:[]};
      batches.set(batch.id,batch);
      void run(batch,input).catch(error=>{batch.state='error';batch.error=error.message;});
      return view(batch);
    },
    get(uid){
      const batch=[...batches.values()].find(batch=>batch.uid===uid);
      return batch?view(batch):null;
    },
    decide(uid,{batchId,id,decision,scope}){
      const batch=batches.get(batchId),resume=decisions.get(batchId);
      if(batch?.uid!==uid||batch.pendingDuplicate?.id!==id||!resume)throw Error('这首歌曲已处理，请刷新批次进度');
      if(!['download','skip'].includes(decision))throw Error('请选择重复下载或跳过');
      if(decision==='download'&&scope==='always')online.setPreferences(uid,{duplicatePrompt:false});
      if(decision==='download'&&scope==='batch')batch.skipDuplicatePrompts=true;
      delete batch.pendingDuplicate;decisions.delete(batchId);resume(decision);
      return view(batch);
    },
    close(){closed=true;for(const finish of decisions.values())finish('skip');decisions.clear();},
  };
}
