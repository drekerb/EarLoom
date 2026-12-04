const path=require('node:path');
const {readFile}=require('node:fs/promises');
const {execFile}=require('node:child_process');
const {BrowserWindow,ipcMain,screen}=require('electron');

module.exports=function({onAction,onSettings,onClose}){
 let window=null,state=null,lastTrack,artPath='',cover='',generation=0,style={};
 const close=()=>window?.close();
 const send=()=>{
  if(!window||window.isDestroyed()||window.webContents.isLoading())return;
  const {title,artist,position,duration,paused,trackId}=state||{};
  window.webContents.send('taskbar-popup-state',{title,artist,position,duration,paused,trackId,cover,style});
 };
 ipcMain.on('taskbar-popup-action',(event,action,value,trackId)=>{
  if(event.sender!==window?.webContents||event.senderFrame!==window.webContents.mainFrame)return;
  if(action==='close'){close();return;}
  if(action==='settings'){close();onSettings();return;}
  if(trackId===state?.trackId)onAction({type:'control',action,position:value,trackId});
 });
 return {
  appearance(prefs){
   const follow=prefs.panelStyle==='theme';
   const custom=prefs.panelStyle==='custom';
   style={tint:follow?prefs.panelThemeAccent:custom?prefs.panelBackground:'transparent',
    accent:follow?prefs.panelThemeAccent:custom?prefs.panelAccent:'#ffffff'};
   send();
  },
  open({x,y,width,height,hover}){
   if(window||!state?.trackId)return;
   const first=screen.screenToDipPoint({x,y});
   const last=screen.screenToDipPoint({x:x+width,y:y+height});
   const bounds={x:Math.round(first.x),y:Math.round(first.y),width:Math.max(330,Math.round(last.x-first.x)),height:Math.max(122,Math.round(last.y-first.y))};
   const popup=window=new BrowserWindow({...bounds,
    show:false,frame:false,roundedCorners:true,transparent:true,backgroundColor:'#00000000',backgroundMaterial:'acrylic',
    alwaysOnTop:true,skipTaskbar:true,fullscreenable:false,hasShadow:true,
    webPreferences:{preload:path.join(__dirname,'taskbar-popup-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}
   });
   popup.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   popup.webContents.on('will-navigate',event=>event.preventDefault());
   popup.once('ready-to-show',()=>{
    if(window!==popup)return;
    popup.setBounds(bounds);popup.setResizable(false);send();
    if(hover)popup.showInactive();else popup.show();
    const handle=popup.getNativeWindowHandle();
    const id=handle.length===8?String(handle.readBigUInt64LE()):String(handle.readUInt32LE());
    const tool=path.join(__dirname,'..','native','MineLink.Window.exe');
    execFile(tool,['glass',id,String(process.pid)],{windowsHide:true,timeout:1500},error=>{
     if(error&&!popup.isDestroyed())popup.setBackgroundMaterial('acrylic');
    });
   });
   popup.on('blur',()=>{if(!hover)popup.close();});
   popup.on('closed',()=>{if(window===popup){window=null;onClose();}});
   popup.loadFile(path.join(__dirname,'taskbar-popup.html')).catch(close);
  },
  async update(value,file){
   state=value;
   if(value?.trackId!==lastTrack){artPath='';cover='';generation++;lastTrack=value?.trackId;}
   if(!window)return;
   if(!value?.trackId){close();return;}
   if(file!==artPath){
    artPath=file;cover='';
    const token=++generation;
    if(file){
     const bytes=await readFile(file).catch(()=>null);
     if(token!==generation)return;
     cover=bytes?'data:image/jpeg;base64,'+bytes.toString('base64'):'';
    }
   }
   send();
  },
  close
 };
};
