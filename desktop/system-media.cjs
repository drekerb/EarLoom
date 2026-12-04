const fs=require('node:fs'), path=require('node:path');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');

module.exports=function({app,shell,root,appId,onAction,loadArtwork}){
 const executable=path.join(root,'native','SystemMediaHost.exe');
 const supported=process.platform==='win32'&&fs.existsSync(executable);
 let child=null,enabled=true,retryAfter=0,track='',artwork='',snapshot,lastMessage='',workingSet=0;

 function installShortcut(){
  if(!supported)return;
  const startMenu=path.join(app.getPath('appData'),'Microsoft','Windows','Start Menu','Programs');
  const filename='Earloom.lnk',location=path.join(startMenu,filename);
  const options={target:process.execPath,cwd:root,icon:path.join(root,'Earloom.ico'),iconIndex:0,appUserModelId:appId,description:'Earloom'};
  try{
   if(fs.existsSync(location)){
    const existing=fs.readdirSync(startMenu).find(name=>name.toLowerCase()===filename.toLowerCase());
    if(existing&&existing!==filename)fs.renameSync(path.join(startMenu,existing),location);
    const shortcut=shell.readShortcutLink(location);
    if(shortcut.appUserModelId===appId&&shortcut.target===options.target)return;
   }
   fs.mkdirSync(path.dirname(location),{recursive:true});
   shell.writeShortcutLink(location,'create',options);
  }catch{}
 }

 function start(){
  if(child||!supported||Date.now()<retryAfter)return;
  const host=child=spawn(executable,[],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  host.stdin.on('error',()=>{});
  host.stderr.on('data',()=>{});
  const messages=createInterface({input:host.stdout});
  messages.on('line',line=>{
   if(child!==host)return;
   let message;try{message=JSON.parse(line);}catch{return;}
   if(message.type==='memory'){workingSet=Number(message.workingSet)||0;return;}
   if(enabled&&message.trackId===track&&track)onAction(message);
  });
  host.on('error',()=>{});
  host.once('close',()=>{
   messages.close();
   if(child!==host)return;
   child=null;lastMessage='';workingSet=0;retryAfter=Date.now()+30000;
  });
 }

 function send(){
  const state=JSON.stringify({...snapshot,artwork});
  if(!child||state===lastMessage)return;
  lastMessage=state;
  child.stdin.write(state+'\n');
 }

 function update(state,metadata={},timelineRevision=0){
  if(!supported||!enabled)return;
  if(!state.opened||!state.trackId){
   if(track){track=artwork='';snapshot={trackId:''};send();}
   return;
  }
  start();
  snapshot={trackId:state.trackId,title:metadata.title||state.title,artist:metadata.artist||'',album:metadata.album||'',paused:state.paused,position:Number.isFinite(state.position)?state.position:0,duration:Number.isFinite(state.duration)?state.duration:0,timelineRevision};
  if(track!==state.trackId){
   const id=track=state.trackId;
   artwork='';
   Promise.resolve().then(loadArtwork).then(result=>{
    if(track!==id||!enabled||!result)return;
    artwork=result;send();
   }).catch(()=>{});
  }
  send();
 }

 function close(){
  if(child){child.stdin.end();child=null;}
  artwork=track=lastMessage='';workingSet=0;
 }

 return {supported,installShortcut,update,close,status:()=>({pid:child?.pid||0,workingSet}),setEnabled(value){enabled=value;if(!enabled)close();}};
};
