const {spawn}=require('node:child_process'),{createInterface}=require('node:readline'),path=require('node:path');
const {existsSync,renameSync}=require('node:fs');
let lyricTimings;
module.exports=function({root,onSettings,onAction=()=>{},onPosition=()=>{},onStatus=()=>{},popup,spawnProcess=spawn}){
 let child=null,closed=true,prefs=null,lastTrack='',artGeneration=0,art='',lastState=null,stopping=null,revision=0;
 let theme={};
 let sentLines=null,sentDuration=0;
 let info={status:'off',pid:0,workingSet:0,privateBytes:0};
 const publish=value=>{info=value;onStatus({...info});};
 const send=value=>{if(child&&!closed&&!child.killed)try{child.stdin.write(JSON.stringify(value)+'\n');}catch{}};
 function stop(){
  closed=true;popup?.close();artGeneration++;lastTrack='';art='';sentLines=null;
  if(stopping)return stopping;
  if(!child){publish({status:'off',pid:0,workingSet:0,privateBytes:0});return Promise.resolve();}
  const current=child;
  publish({...info,status:'stopping',pid:current.pid});
  stopping=new Promise((resolve,reject)=>{
   let timer;
   const done=()=>{clearTimeout(timer);if(child===current)child=null;stopping=null;publish({status:'off',pid:0,workingSet:0,privateBytes:0});resolve();};
   current.once('close',done);
   timer=setTimeout(()=>{current.removeListener('close',done);stopping=null;publish({...info,status:'stop-failed'});reject(new Error('任务栏歌词进程尚未退出'));},5000);
   try{current.stdin.end();const pid=current.pid;if(pid){const killer=spawn(path.join(process.env.SystemRoot||'C:/Windows','System32','taskkill.exe'),['/PID',String(pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});killer.once('error',()=>{try{current.kill();}catch{}});killer.once('exit',code=>{if(code!==0){try{current.kill();}catch{}}});}else{current.kill();}}catch{}
  });
  return stopping;
 }
 function close(){revision++;return stop();}
 async function apply(value,allowed=true){
  const request=++revision;prefs=value;
  if(!allowed||!value?.enabled){await stop();return;}
  if(stopping)await stopping;
  if(request!==revision)return;
  if(!lyricTimings)({lyricTimings}=await import('../public/lyric-progress.mjs'));
  if(request!==revision)return;
  closed=false;
  popup?.appearance?.({...value,...theme});
  if(!child){
   sentLines=null;
   let executable=path.join(root,'native','EarLoom.Taskbar.exe');
   const pending=path.join(root,'native','taskbar-update','EarLoom.Taskbar.exe');
   if(existsSync(pending)){try{renameSync(pending,executable);}catch{executable=pending;}}
   const current=child=spawnProcess(executable,[],{windowsHide:true,stdio:['pipe','pipe','pipe']});
   publish({status:'starting',pid:current.pid,workingSet:0,privateBytes:0});
   current.stdin.on('error',()=>{});current.stderr.on('data',()=>{});
   const reader=createInterface({input:current.stdout});
   reader.on('line',line=>{if(child!==current||closed)return;try{const data=JSON.parse(line);if(data.type==='popup'&&popup){if(data.open){popup.open(data);popup.update(lastState,art);}else popup.close();}else if(data.type==='settings')onSettings();else if(data.type==='control')onAction(data);else if(data.type==='position'&&[data.offset,data.verticalOffset].every(Number.isFinite))onPosition({offset:data.offset,verticalOffset:data.verticalOffset});else if(data.type==='status'&&data.status!==info.status)publish({...info,painted:undefined,...data});else publish({...info,...data});}catch{}});
   current.on('error',()=>{if(child===current&&!closed)publish({...info,status:'unavailable'});});
   current.on('close',()=>{reader.close();if(child===current&&!closed){child=null;publish({...info,status:'unavailable',pid:0});}});
  }
  send({...value,...theme,...(popup&&{desktopPopup:true}),type:'style'});if(lastState)update(lastState);
 }
 function sendState(state){
  const {lines=[],...snapshot}=state;
  if(lines!==sentLines||state.duration!==sentDuration){
   snapshot.lines=lines.map((line,index)=>{
    const timing=lyricTimings(lines,index,state.duration);
    const first=timing.precise&&timing.glyphs.find(glyph=>glyph.text.trim());
    return {time:line.time,displayTime:first?Math.max(line.time,first.start):line.time,text:line.text,introInfo:line.introInfo,instrumental:line.instrumental,breakKind:line.breakKind,translation:line.translation,glyphTiming:timing.glyphs.flatMap(glyph=>[glyph.start,glyph.end])};
   });
   sentLines=lines;sentDuration=state.duration;
  }
  send({...snapshot,type:'state',cover:art});
 }
 function update(state){lastState=state;if(!child||closed)return;if(state.trackId!==lastTrack){lastTrack=state.trackId;art='';const generation=++artGeneration;Promise.resolve(globalThis.minelinkTaskbarArtwork?.()).then(value=>{if(generation!==artGeneration||closed)return;art=value||'';if(lastState){sendState(lastState);popup?.update(lastState,art);}}).catch(()=>{});}sendState(state);popup?.update(state,art);}
 return {apply,update,close,refreshArtwork(){if(lastState&&child&&!closed){lastTrack='';update(lastState);}},panelClosed:()=>send({type:"panel-closed"}),theme(value){if(value.panelThemeAccent===theme.panelThemeAccent&&value.panelThemeBackground===theme.panelThemeBackground)return;theme=value;if(prefs?.panelStyle==='theme'){popup?.appearance?.({...prefs,...theme});send({...prefs,...theme,...(popup&&{desktopPopup:true}),type:'style'});}},spectrum(value){if(child&&!closed&&prefs?.spectrum&&prefs.spectrum!=='off')send({type:'spectrum',bands:['bass','lowMid','mid','vocal','treble'].map(k=>Math.max(0,Math.min(1,Number(value['folia'+k[0].toUpperCase()+k.slice(1)]||value[k])||0)))});},status:()=>({...info})};
};
