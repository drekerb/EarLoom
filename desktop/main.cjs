const {app,BrowserWindow,ipcMain,dialog,Tray,Menu,utilityProcess,globalShortcut,nativeImage,nativeTheme,shell,clipboard,Notification}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {registerFocusClickThrough,resetFocusClickThrough,isClickThrough,toggleClickThrough}=require('./focus-click-through.cjs');
const {pathToFileURL}=require('node:url');
const {createWindowControls}=require('./window-controls.cjs');
const {presentWindow}=require('./window-presentation.cjs');
const {applyWindowShape,roundWindow}=require('./window-shape.cjs');
const inactiveDepth=require('./inactive-depth.cjs')({focusedWindow:()=>BrowserWindow.getFocusedWindow()});
const root=path.resolve(__dirname,'..'),storage=process.env.MINELINK_DATA||path.join(root,'data');
const port=Number(process.env.PORT||4318),origin=`http://127.0.0.1:${port}`;
globalThis.minelinkFontFamilies=require('./font-families.cjs')(root);
const startup=require('./startup.cjs')(app,{name:process.env.MINELINK_DIAGNOSTICS?'MineLink.QA.Startup.'+port:'MineLink.Desktop.Player'});
// 切换极简后台时窗口会被销毁，渲染进程在退出前发出的 IPC 可能晚到；这类竞态不应弹错误框。
const ipcGone=/Object has been destroyed|Render frame was disposed|WebContents .* deleted|Cannot read properties of null \(reading 'url'\)/i;
const wrapIpc=fn=>function(channel,handler){return fn.call(ipcMain,channel,function(event,...args){try{if(event?.sender?.isDestroyed?.())return undefined;const out=handler.apply(this,[event,...args]);if(out&&typeof out.then==='function')return out.catch(error=>{if(ipcGone.test(String(error?.message||error)))return undefined;throw error;});return out;}catch(error){if(ipcGone.test(String(error?.message||error)))return undefined;throw error;}});};
ipcMain.on=wrapIpc(ipcMain.on);ipcMain.handle=wrapIpc(ipcMain.handle);
let systemAudio=null,minimalMode=process.argv.includes('--minimal'),shortcutCapture=false,playerSettings,devices=[{deviceId:'default',label:'系统默认输出'}];
let sleeping=false,sleepLoading=false,sleepBounds=null;
let window,windowControls,audioWindow,lyricsWindow,tray,entered=process.argv.includes('--focus')||process.argv.includes('--resume-player')||minimalMode,quitting=false,deliver,audioState={paused:true,opened:false,position:0,duration:0,volume:.8},lyricLines=[],songTitle='',audioReady=false;
const pending=[],workers=new Set();
let backgroundNoticed=false;
let lastAudioLoad=null,audioRecoveryState=null;
let lifecycle=()=>{};
let roamingActive=false,focusActive=false,stageActive=false,focusGeneration=0,focusReclaim=Promise.resolve();
const unusedEffects=new Set();
let effectsAutoReclaimed=false;
let windowCommandAfterThrough=null;
let focusThroughPresentation=null,focusThroughRequested=false,focusBeforeSleep=false,focusThroughTransition=false;
const logFolder=()=>{for(const dir of [path.dirname(process.execPath),root,path.join(root,'data')]){try{if(fs.existsSync(path.join(dir,'error_log.txt')))return dir;}catch{}}return root;};
ipcMain.handle('minelink-open-external',(event,url)=>{const text=String(url||'');if(!/^https:\/\/github\.com\/drekerb\/EarLoom(?:[/?#]|$)/i.test(text))throw Error('只允许打开 EarLoom 项目相关页面');return shell.openExternal(text);});
ipcMain.handle('minelink-open-log-folder',()=>shell.openPath(logFolder()));
// Reclaim the renderer only while the mode and document that requested it are still current.
ipcMain.handle('minelink-release-focus',(event,kind)=>{
 const contents=event.sender,frame=event.senderFrame;
 if(quitting||!window||window.isDestroyed()||contents!==window.webContents||!frame||frame!==contents.mainFrame||new URL(frame.url).origin!==origin)return false;
 if(!['idle','style','theme-background','effects','trim'].includes(kind))return false;
 const manual=kind==='effects', idle=manual||kind==='idle', trim=kind==='trim';
 if(manual&&(focusActive||roamingActive||stageActive))return {status:'busy'};
 if(trim&&(focusActive||roamingActive||stageActive))return false;
 const generation=focusGeneration;
 const stale=()=>quitting||contents.isDestroyed()||contents.mainFrame!==frame||sleeping||
  generation!==focusGeneration||(idle&&(focusActive||roamingActive||stageActive))||
  (kind==='theme-background'&&(window?.isFocused()||isClickThrough(window)));
 const reclaim=focusReclaim.then(async()=>{
  if(stale())return manual?{status:'busy'}:false;
  if(idle&&!unusedEffects.size)return manual?{status:effectsAutoReclaimed?'already-clean':'unused'}:false;
  if(contents.debugger.isAttached())return manual?{status:'deferred'}:false;
  let attached=false;
  try{
   contents.debugger.attach('1.3');attached=true;
   if(kind!=='style'){
    await contents.debugger.sendCommand('Memory.simulatePressureNotification',{level:'critical'}).catch(()=>{});
    if(stale())return false;
   }
   await contents.debugger.sendCommand('HeapProfiler.collectGarbage');
   if(process.env.MINELINK_DIAGNOSTICS)fs.appendFileSync(process.env.MINELINK_DIAGNOSTICS,JSON.stringify({time:Date.now(),reclaimed:kind})+'\n');
   if(stale())return manual?{status:'busy'}:false;
   const scopes=[...unusedEffects];
   if(idle){unusedEffects.clear();effectsAutoReclaimed=true;}
   return manual?{status:'released',scopes}:true;
  }catch{return manual?{status:'deferred'}:false;}
  finally{if(attached&&!contents.isDestroyed()&&contents.debugger.isAttached())contents.debugger.detach();}
 });
 focusReclaim=reclaim.catch(()=>{});
 return reclaim;
});
app.commandLine.appendSwitch('disable-renderer-backgrounding');app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
// Let Chromium manage its GPU budget; a forced 64 MB budget evicts visible tiles.
if(minimalMode){app.disableHardwareAcceleration();app.commandLine.appendSwitch('single-process');app.commandLine.appendSwitch('in-process-gpu');}
const appId='MineLink.Desktop.Player';
let mediaTimelineRevision=0;
const systemMedia=require('./system-media.cjs')({app,shell,root,appId,loadArtwork:()=>globalThis.minelinkTaskbarArtwork?.(),onAction:({action,position})=>{
 if(['next','previous','seek'].includes(action))deliver?.({type:'action',action,position});
 else if((action==='play'&&audioState.paused)||(action==='pause'&&!audioState.paused))deliver?.({type:'action',action:'toggle'});
}});
if(systemMedia.supported)app.commandLine.appendSwitch('disable-features','HardwareMediaKeyHandling');
app.setName('Earloom');app.setAppUserModelId(appId);
app.setPath('userData',path.join(storage,'electron-profile'));
process.env.PORT=String(port);process.env.MINELINK_DATA=storage;process.env.MINELINK_NATIVE='1';process.env.MINELINK_START_UI='0';

require('./single-instance.cjs').claimInstance(()=>show()).then(instance=>{
 if(!instance){quitting=true;app.exit(0);return;}
 app.once('will-quit',()=>instance.close());
 if(!app.requestSingleInstanceLock()){instance.close();app.exit(0);return;}
 lifecycle=require('./crash-diagnostics.cjs')(app,storage,contents=>contents===audioWindow?.webContents?'audio':contents===window?.webContents?'main':'other');
 app.on('second-instance',()=>show());
 app.on('window-all-closed',()=>{});
 app.on('before-quit',event=>{if(!quitting){event.preventDefault();quit();}});
 app.whenReady().then(start).catch(error=>{if(globalThis.minelinkFatal)globalThis.minelinkFatal(error);else{dialog.showErrorBox('Earloom 启动失败',error.message);app.exit(1);}});
}).catch(error=>{if(globalThis.minelinkFatal)globalThis.minelinkFatal(error);else{console.error('MineLink single instance:',error.message);app.exit(1);}});
function quit(){if(quitting)return;quitting=true;if(globalThis.minelinkRequestShutdown)globalThis.minelinkRequestShutdown();else app.exit(0);}
globalThis.minelinkOpenMusicUrl=url=>require('electron').shell.openExternal(url);
try{globalThis.minelinkQishuiAccount=require('./qishui-account.cjs');}catch{globalThis.minelinkQishuiAccount=null;}
function secured(win){win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.session.setPermissionRequestHandler((contents,permission,callback)=>callback(false));win.webContents.on('will-navigate',(event,url)=>{if(new URL(url).origin!==origin)event.preventDefault();});}
function show(){
 if(quitting)return;if(minimalMode){restartMode(false);return;}if(window&&!window.isDestroyed()){if(isClickThrough(window))disableWindowClickThrough();if(window.isMinimized())window.restore();wakeInterface();window.show();window.focus();return;}
 const {screen}=require('electron'),area=screen.getPrimaryDisplay().workAreaSize;
 window=new BrowserWindow({title:'Earloom',width:Math.min(1720,area.width-50),height:Math.min(1040,area.height-50),minWidth:750,minHeight:570,show:false,frame:false,thickFrame:false,hasShadow:false,transparent:true,roundedCorners:false,backgroundColor:'#00000000',icon:path.join(root,'Earloom.ico'),webPreferences:{autoplayPolicy:'no-user-gesture-required',additionalArguments:process.env.MINELINK_DIAGNOSTICS?['--minelink-diagnostics']:[],preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 secured(window);roundWindow(window);windowControls=createWindowControls(window,presentWindow);
 const currentWindow=window;
 currentWindow.webContents.on('did-finish-load',()=>{if(!isClickThrough(currentWindow))return;currentWindow.webContents.send('minelink-message',{type:'focus-through',enabled:true});setTimeout(async()=>{if(currentWindow.isDestroyed()||!isClickThrough(currentWindow))return;const focused=await currentWindow.webContents.executeJavaScript('document.body.classList.contains("focus-listening")').catch(()=>false);if(!focused)disableWindowClickThrough();},4000);});
 require('./renderer-recovery.cjs')(window.webContents,{role:'main',record:lifecycle,stopping:()=>quitting||currentWindow.isDestroyed(),reload:()=>sleeping?currentWindow.loadFile(path.join(__dirname,'sleep.html')):currentWindow.loadURL(origin+(entered?'/?resume=1':'/'))});
 window.once('ready-to-show',()=>{if(window){window.show();window.focus();window.webContents.send('minelink-visible');}});
 window.on('close',event=>{if(!quitting){event.preventDefault();requestClose();}});
 window.on('hide',()=>inactiveDepth.clear());
 window.on('resized',()=>{if(window&&!window.isDestroyed())window.webContents.send('minelink-message',{type:'glass-resize-end'});});
 window.on('minimize',()=>{inactiveDepth.clear();if(isClickThrough(window)||focusThroughRequested)disableWindowClickThrough();publish();applyMinimizedPolicy();});window.on('restore',()=>{
  restoreWindowAfterThrough();
  wakeInterface();enableRequestedThrough();publish();
 });
 window.on('blur',()=>{if(shortcutCapture){shortcutCapture=false;registerPlayerShortcuts();}activity('covered');});window.on('focus',()=>activity('active'));window.on('closed',()=>{inactiveDepth.clear();window=null;sleeping=false;publish();});
 const activeWindow=window;
 window.webContents.on('before-input-event',(event,input)=>{
  if(input.type==='keyDown'&&['F11','Escape','Esc'].includes(input.key)&&(isClickThrough(activeWindow)||focusThroughRequested)){
   event.preventDefault();
   if(!input.isAutoRepeat)disableWindowClickThrough();
  }else if(input.type==='keyDown'&&input.key==='F11'){
   event.preventDefault();
   if(!input.isAutoRepeat)handleWindowControl(focusActive?'window-fullscreen':'window-preview');
  }else if(input.type==='keyDown'&&['Escape','Esc'].includes(input.key)&&windowControls.fullscreen){
   event.preventDefault();if(!input.isAutoRepeat)handleWindowControl('window-fullscreen-exit');
  }
 });
 window.loadURL(origin+(entered?'/?resume=1':'')+(process.argv.includes('--focus')?'&focus=1':''));
}
ipcMain.on('minelink-ui-diagnostic',(event,data)=>{if(process.env.MINELINK_DIAGNOSTICS&&window&&!window.isDestroyed()&&event.sender===window.webContents)fs.appendFileSync(process.env.MINELINK_DIAGNOSTICS,JSON.stringify({time:Date.now(),...data})+'\n');});
function applyMinimizedPolicy(){const policy=playerSettings?.visual?.minimized||'auto';if(policy==='high'){activity('active');return;}if(policy==='normal'){activity('normal');return;}setTimeout(()=>{if(window?.isMinimized()&&(playerSettings?.visual?.minimized||'auto')===policy)sleepInterface();},policy==='lowest'?0:900);}
function activity(mode){if(mode==='covered'){const policy=playerSettings?.visual?.inactive||'auto';mode=policy==='high'||policy==='full'?'active':policy==='normal'?'normal':policy==='lowest'?'lowest':'covered';}inactiveDepth.apply(window,{enabled:!sleeping&&!minimalMode&&!isClickThrough(window)&&playerSettings?.general.inactiveDepth===true,staticOnly:mode==='lowest'||playerSettings?.visual.quality==='low'});if(window&&!window.isDestroyed()&&!sleeping)window.webContents.send('minelink-message',{type:'activity',mode,focused:window.isFocused()&&!window.isMinimized()});}
function sleepInterface(){if(!window||window.isDestroyed()||sleeping)return;inactiveDepth.clear();sleeping=true;sleepLoading=true;focusBeforeSleep=focusActive;roamingActive=false;focusActive=false;stageActive=false;focusGeneration++;updateTray();audioWindow?.webContents.send('audio-command',{type:'stage-visualizer',active:false});audioWindow?.webContents.send('analysis-mode',false);globalThis.minelinkSetAnalysisMode?.(false);sleepBounds=window.getNormalBounds();window.loadFile(path.join(__dirname,'sleep.html')).catch(()=>{}).finally(()=>{sleepLoading=false;if(window?.isVisible()&&!window.isMinimized())wakeInterface();});}
function wakeInterface(){if(!sleeping||sleepLoading||!window||window.isDestroyed())return;sleeping=false;window.loadURL(origin+(entered?'/?resume=1':'/?introResume=1')).catch(()=>{});}
function restartMode(minimal){if(quitting)return;globalThis.minelinkPrepareTransition?.();app.relaunch({args:[minimal?'--minimal':'--resume-player']});quit();}
function enterMinimal(){if(!minimalMode)restartMode(true);}
function releaseInterface(){if(!window||window.isDestroyed())return;entered=true;disableWindowClickThrough();window.hide();updateTray();sleepInterface();if(!backgroundNoticed&&Notification.isSupported()){backgroundNoticed=true;new Notification({title:'EarLoom 仍在后台运行',body:'播放与快捷键继续工作。右键托盘图标可选择“完全退出”。',icon:path.join(root,'Earloom.ico')}).show();}}
const closeFile=path.join(storage,'window-preferences.json');
function closePreference(){try{return JSON.parse(fs.readFileSync(closeFile,'utf8')).closeAction||'ask';}catch{return 'ask';}}
function saveClose(action){if(!['ask','background','quit'].includes(action))throw Error('无效的关闭方式');fs.mkdirSync(storage,{recursive:true});fs.writeFileSync(closeFile,JSON.stringify({closeAction:action}));}
function applyClose(action){if(action==='quit')quit();else releaseInterface();}
function requestClose(){const action=closePreference();if(action==='ask')window?.webContents.send('minelink-message',{type:'close-request'});else applyClose(action);}
ipcMain.handle('minelink-preference',(event,input)=>{if(!window||window.isDestroyed()||event.sender!==window.webContents||!event.senderFrame||new URL(event.senderFrame.url).origin!==origin)return;if(input?.action==='startup-state')return startup.read();if(input?.action==='startup-set')return startup.set(input.value);if(input?.action==='set'){saveClose(input.value);return closePreference();}if(input?.action==='close'){if(!['background','quit'].includes(input.value))return;if(input.remember)saveClose(input.value);applyClose(input.value);return;}return closePreference();});
ipcMain.handle('minelink-copy-song',(event,text)=>{
 if(!window||window.isDestroyed()||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||new URL(event.senderFrame.url).origin!==origin||typeof text!=='string'||!text||text.length>2048)throw Error('无法复制歌曲信息');
 clipboard.writeText(text);
});
// 读取剪贴板：粘贴音源地址时先读系统剪贴板，避免前端受焦点或快捷键影响拿不到内容。
ipcMain.handle('minelink-read-clipboard',async event=>{
 if(!window||window.isDestroyed()||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||new URL(event.senderFrame.url).origin!==origin)throw Error('无法读取剪贴板');
 const value=await clipboard.readText();
 return String(value??'').slice(0,24000);
});
function shortcutDispatch(action){if(minimalMode&&!['toggle','previous','next','volume-up','volume-down','seek-back','seek-forward'].includes(action))return;if(playerSettings?.hotkeys.notify)window?.webContents.send('minelink-message',{type:'shortcut-notice',action});if(action==='desktop-lyrics')toggleLyrics();else if(action==='lyrics-lock'){if(playerSettings){globalThis.minelinkChangeSettings?.({desktopLyrics:{locked:!playerSettings.desktopLyrics.locked}});}}else if(['favorite','download'].includes(action)){show();const send=()=>window?.webContents.send('minelink-message',{type:'shortcut',action});if(window?.webContents.isLoading())window.webContents.once('did-finish-load',()=>setTimeout(send,250));else send();}else deliver?.({type:'action',action});}
function registerPlayerShortcuts(){globalShortcut.unregisterAll();if(shortcutCapture)return;globalThis.minelinkShortcuts=require('./shortcuts.cjs').registerShortcuts(globalShortcut,shortcutDispatch,()=>entered&&!quitting&&!shortcutCapture,playerSettings?.hotkeys);registerFocusClickThrough(globalShortcut,toggleWindowClickThrough);}
function applyLyricSettings(){if(!lyricsWindow||!playerSettings)return;const prefs=playerSettings.desktopLyrics;lyricsWindow.setIgnoreMouseEvents(prefs.locked,{forward:true});lyricsWindow.setOpacity(prefs.opacity);lyricsWindow.setSize(720,Math.max(80,Math.ceil(prefs.size*1.4+32+(prefs.lines===2?Math.max(14,Math.round(prefs.size*.6))*1.4+9:0))));lyricsWindow.webContents.send('lyrics-style',prefs);}
const taskbarAction=message=>{const action=require('./taskbar-control.cjs')(message,audioState.trackId);if(action&&!minimalMode)deliver?.(action);};
const taskbarSettings=()=>{show();const send=()=>window?.webContents.send('minelink-message',{type:'open-taskbar-preferences'});if(window?.webContents.isLoading())window.webContents.once('did-finish-load',()=>setTimeout(send,250));else send();};
const taskbarPopup=require('./taskbar-popup.cjs')({onAction:taskbarAction,onSettings:taskbarSettings,onClose:()=>taskbarHost.panelClosed()});
const taskbarHost=minimalMode?{status:()=>({pid:0}),update(){},apply:()=>Promise.resolve(),close(){},refreshArtwork(){},panelClosed(){},spectrum(){},theme(){}}:require('./taskbar-host.cjs')({root,popup:taskbarPopup,onPosition:position=>{Promise.resolve(globalThis.minelinkChangeSettings?.({taskbarLyrics:position})).then(()=>window?.webContents.send('minelink-message',{type:'taskbar-position-changed',position})).catch(()=>{});},onAction:taskbarAction,onSettings:taskbarSettings});
globalThis.minelinkTaskbarStatus=()=>taskbarHost.status();
globalThis.minelinkRefreshTaskbarArtwork=()=>taskbarHost.refreshArtwork();

globalThis.minelinkApplySettings=async settings=>{playerSettings=settings;systemMedia.setEnabled(settings.general.systemMediaControls);systemMedia.update(audioState,globalThis.minelinkTaskbarMetadata?.(),mediaTimelineRevision);if(window&&!window.isDestroyed())activity(window.isFocused()?'active':'covered');if(window?.isMinimized())applyMinimizedPolicy();if(app.isReady())registerPlayerShortcuts();audioWindow?.webContents.send('audio-command',{type:'settings',settings});applyLyricSettings();await taskbarHost.apply({...settings.taskbarLyrics,performance:settings.visual.quality},!minimalMode);updateWindowsProgress();updateTray();};
globalThis.minelinkAudioDevices=async()=>{if(audioReady){audioWindow.webContents.send('audio-command',{type:'devices'});await new Promise(resolve=>setTimeout(resolve,120));}return devices;};globalThis.minelinkCachedAudioDevices=()=>devices;globalThis.minelinkShortcutCapture=value=>{shortcutCapture=Boolean(value);registerPlayerShortcuts();};
globalThis.minelinkOpenSound=()=>require('electron').shell.openExternal('ms-settings:apps-volume');
const trayIcon=require('./tray-icons.cjs')({nativeImage,nativeTheme,root});
let trayState='';
nativeTheme.on('updated',()=>{trayState='';updateTray();});
function handleWindowControl(command){
 if(isClickThrough(window)||focusThroughRequested)return;
 if(focusThroughTransition)windowCommandAfterThrough=command;
 else void windowControls.handle(command);
}
async function restoreWindowAfterThrough(){
 const target=window,presentation=focusThroughPresentation;
 if(!presentation||focusThroughTransition||isClickThrough(target)||!target||target.isDestroyed()||target.isMinimized())return;
 focusThroughTransition=true;
 try{
  await presentWindow(target,'restore',presentation.bounds);
  focusThroughPresentation=null;
  if(target.isDestroyed())return;
  target._mineFullscreen=presentation.fullscreen;
  applyWindowShape(target);
 }catch(error){
  if(error.code!==3&&!target.isDestroyed())console.error('Restore focus window',error);
 }finally{
  focusThroughTransition=false;
  if(!focusThroughPresentation){
   const command=windowCommandAfterThrough;
   windowCommandAfterThrough=null;
   if(command&&target===window&&!target.isMinimized())handleWindowControl(command);
   enableRequestedThrough();
  }
 }
}
function disableWindowClickThrough(){
 focusThroughRequested=false;
 if(!window||window.isDestroyed())return;
 if(isClickThrough(window)){
  resetFocusClickThrough(window);
  window.setFocusable(true);
  window.setAlwaysOnTop(focusThroughPresentation.alwaysOnTop);
  window.webContents.send('minelink-message',{type:'focus-through',enabled:false});
 }
 restoreWindowAfterThrough();
 updateTray();
}
async function enableRequestedThrough(){
 const target=window;
 if(!focusThroughRequested||!(focusActive||roamingActive)||focusThroughTransition||focusThroughPresentation||
  !target||target.isDestroyed()||!target.isVisible()||target.isMinimized()||sleeping||sleepLoading)return;
 if(windowControls.pending){setTimeout(enableRequestedThrough,60);return;}
 focusThroughTransition=true;
 const fullscreen=Boolean(target._mineFullscreen||target.isFullScreen());
 const preview=fullscreen&&target._minePreview===true;
 const alwaysOnTop=target.isAlwaysOnTop();
 try{
  const bounds=await presentWindow(target,'enter');
  if(target.isDestroyed())return;
  focusThroughPresentation={bounds,fullscreen,preview,alwaysOnTop};
  if(!focusThroughRequested||!(focusActive||roamingActive)||target.isMinimized())return;
  target._mineFullscreen=true;
  target.setShape([]);
  target.setAlwaysOnTop(false);
  await presentWindow(target,'desktop');
  if(!focusThroughRequested||target.isDestroyed())return;
  target.setFocusable(false);
  target.webContents.send('minelink-window-state',{maximized:true,fullscreen:true,preview});
  target.webContents.send('minelink-message',{type:'focus-through',enabled:true});
  toggleClickThrough(target);
 }catch(error){
  if(error.code!==3&&!target.isDestroyed())console.error('Enter focus fullscreen',error);
 }finally{
  focusThroughRequested=false;
  focusThroughTransition=false;
  if(!isClickThrough(target))restoreWindowAfterThrough();
  updateTray();
 }
}
function toggleWindowClickThrough(){
 if(!window||window.isDestroyed()||minimalMode)return;
 if(isClickThrough(window)||focusThroughRequested){disableWindowClickThrough();return;}
 if(!focusActive&&!roamingActive&&!focusBeforeSleep)return;
 focusThroughRequested=true;
 if(window.isMinimized())window.restore();
 if(!window.isVisible())window.showInactive();
 wakeInterface();
 enableRequestedThrough();
}
function updateTray(){if(!tray)return;const mode=globalThis.minelinkPlaybackMode?.()||{};const flags=JSON.stringify([mode.shuffle,mode.repeat,Boolean(lyricsWindow),audioState.paused,playerSettings?.desktopLyrics.locked,playerSettings?.desktopLyrics.taskbar,minimalMode,focusActive,roamingActive,focusBeforeSleep,isClickThrough(window)]);if(flags===trayState)return;trayState=flags;const menu=Menu.buildFromTemplate([{label:minimalMode?'退出极简后台 · 打开音乐空间':'打开音乐空间',icon:trayIcon('home'),click:show},{label:audioState.paused?'播放':'暂停',icon:trayIcon(audioState.paused?'play':'pause'),click:()=>shortcutDispatch('toggle')},{label:'上一首',icon:trayIcon('previous'),click:()=>shortcutDispatch('previous')},{label:'下一首',icon:trayIcon('next'),click:()=>shortcutDispatch('next')},{type:'separator'},{label:'增大音量',icon:trayIcon('volume-up'),click:()=>shortcutDispatch('volume-up')},{label:'减小音量',icon:trayIcon('volume-down'),click:()=>shortcutDispatch('volume-down')},{label:'极简后台',type:'checkbox',checked:minimalMode,click:()=>minimalMode?show():enterMinimal()},{label:'顺序播放',type:'radio',checked:!mode.shuffle&&!mode.repeat,click:()=>deliver?.({type:'action',action:'mode-sequence'})},{label:'随机播放',type:'radio',checked:Boolean(mode.shuffle),click:()=>deliver?.({type:'action',action:'mode-shuffle'})},{label:'单曲循环',type:'radio',checked:mode.repeat===2,click:()=>deliver?.({type:'action',action:'mode-single'})},{label:'桌面歌词',enabled:!minimalMode,type:'checkbox',checked:Boolean(lyricsWindow),click:toggleLyrics},{label:'点击穿透',type:'checkbox',enabled:!minimalMode&&(focusActive||roamingActive||focusBeforeSleep),checked:isClickThrough(window),click:toggleWindowClickThrough},{label:'锁定歌词',type:'checkbox',checked:Boolean(playerSettings?.desktopLyrics.locked),click:()=>shortcutDispatch('lyrics-lock')},{type:'separator'},{label:'设置',icon:trayIcon('settings'),click:()=>{show();const send=()=>window?.webContents.send('minelink-message',{type:'open-preferences'});if(window?.webContents.isLoading())window.webContents.once('did-finish-load',()=>setTimeout(send,250));else send();}},{label:'完全退出',icon:trayIcon('exit'),click:quit}]);tray.setContextMenu(menu);if(process.env.MINELINK_DIAGNOSTICS)fs.appendFileSync(process.env.MINELINK_DIAGNOSTICS,JSON.stringify({time:Date.now(),trayMenuIcons:true,items:menu.items.map(item=>({label:item.label,type:item.type,hasIcon:Boolean(item.icon&&!item.icon.isEmpty()),size:item.icon?.getSize(),scales:item.icon?.getScaleFactors()}))})+'\n');}
function publish(){if(quitting)return;systemMedia.update(audioState,globalThis.minelinkTaskbarMetadata?.(),mediaTimelineRevision);updateTray();deliver?.({...audioState,type:'state',desktopLyrics:Boolean(lyricsWindow),uiVisible:Boolean(window),updated:Date.now()});updateLyrics();}
function revealLyrics(target){
 if(!target||target.isDestroyed()||target!==lyricsWindow)return;
 applyLyricSettings();updateLyrics();
 const {screen}=require('electron'),bounds=target.getBounds(),display=screen.getDisplayMatching(bounds).workArea;
 target.setPosition(Math.max(display.x,Math.min(bounds.x,display.x+Math.max(0,display.width-bounds.width))),Math.max(display.y,Math.min(bounds.y,display.y+Math.max(0,display.height-bounds.height))));
 target.setAlwaysOnTop(true,'screen-saver');target.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true});target.showInactive();target.moveTop();publish();
}
function toggleLyrics(){if(minimalMode)return;
 if(lyricsWindow&&!lyricsWindow.isDestroyed()){lyricsWindow.destroy();return;}
 const target=new BrowserWindow({title:'Earloom 桌面歌词',show:false,width:720,height:110,frame:false,transparent:true,alwaysOnTop:true,skipTaskbar:true,resizable:false,webPreferences:{additionalArguments:process.env.MINELINK_DIAGNOSTICS?['--minelink-diagnostics']:[],preload:path.join(__dirname,'lyrics-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
 lyricsWindow=target;
 const area=require('electron').screen.getDisplayNearestPoint(require('electron').screen.getCursorScreenPoint()).workArea;
 target.setPosition(Math.round(area.x+Math.max(0,(area.width-720)/2)),Math.round(area.y+Math.max(0,area.height-210)));
 target.on('closed',()=>{if(lyricsWindow===target)lyricsWindow=null;publish();});
 target.webContents.on('did-finish-load',()=>revealLyrics(target));
 target.webContents.on('render-process-gone',()=>{if(!target.isDestroyed())target.destroy();});
 target.loadFile(path.join(__dirname,'lyrics.html')).catch(()=>{if(!target.isDestroyed())target.destroy();});publish();
}

let progressWindow,taskbarProgressKey;
function updateWindowsProgress(){
 if(!window||window.isDestroyed())return;
 const active=audioState.opened&&audioState.trackId&&audioState.duration>0&&playerSettings?.taskbarLyrics?.progressLine!==false;
 const progress=active?Math.round(Math.min(1,Math.max(0,audioState.position/audioState.duration))*1000)/1000:-1;
 const mode=audioState.paused?'paused':'normal',key=progress+':'+mode;
 if(progressWindow===window&&taskbarProgressKey===key)return;
 progressWindow=window;taskbarProgressKey=key;window.setProgressBar(progress,{mode});
 if(process.env.MINELINK_DIAGNOSTICS)window.webContents.send('minelink-message',{type:'windows-taskbar-progress',progress,mode});
}
function updateLyrics(){updateWindowsProgress();const metadata=globalThis.minelinkTaskbarMetadata?.();taskbarHost.update({...audioState,lines:lyricLines,title:songTitle,...metadata});if(!lyricsWindow||lyricsWindow.isDestroyed())return;let index=-1;for(let i=0;i<lyricLines.length&&lyricLines[i].time<=audioState.position;i++)index=i;lyricsWindow.webContents.send('lyrics-lines',{lines:lyricLines,index,time:audioState.position,duration:audioState.duration,paused:audioState.paused,song:audioState.trackId?{...metadata,title:metadata?.title||songTitle}:null,visual:{stageSpectrum:playerSettings?.visual?.stageSpectrum,stageSpectrumGain:playerSettings?.visual?.stageSpectrumGain},current:lyricLines[index]?.text||songTitle||'Earloom',next:lyricLines[index+1]?.text||''});}
function stats(){
 const metrics=app.getAppMetrics(),audioPid=audioWindow?.webContents.getOSProcessId(),mb=bytes=>Math.round(bytes/1048576*10)/10;
 const bytes=m=>(m.memory.workingSetSize||0)*1024;
 const media=systemMedia.status(),taskbar=taskbarHost.status();
 const hostBytes=minimalMode?Number(audioState.hostBytes||0):0;
 const taskbarBytes=Number(taskbar.workingSet)||0,mediaBytes=Number(media.workingSet)||0;
 const systemBytes=hostBytes+taskbarBytes+mediaBytes;
 const main=metrics.find(m=>m.pid===process.pid),audio=metrics.find(m=>m.pid===audioPid),total=metrics.reduce((n,m)=>n+bytes(m),0),totalBytes=total+systemBytes;
 const ramTotalBytes=os.totalmem(),ramMB=ramTotalBytes/1048576,ramPercent=Math.max(0.1,Math.round(totalBytes/ramTotalBytes*1000)/10);
 return{native:true,nativeReady:audioReady,shortcuts:globalThis.minelinkShortcuts||[],serviceMB:mb(main?bytes(main):process.memoryUsage().rss),audioMB:mb(audio?bytes(audio):hostBytes),interfaceMB:mb(total-(main?bytes(main):0)-(audio?bytes(audio):0)+taskbarBytes+mediaBytes),totalMB:mb(totalBytes),ramTotalMB:mb(ramTotalBytes),ramPercent,taskbarLyrics:taskbar,totalProcesses:metrics.length+(systemAudio?1:0)+(taskbar.pid?1:0)+(media.pid?1:0),uiProcesses:metrics.filter(m=>m.pid!==process.pid&&m.pid!==audioPid).length,servicePid:process.pid,hostPid:systemAudio?.pid||audioPid||0,uiPid:window?.webContents.getOSProcessId()||0,uiVisible:Boolean(window&&window.isVisible()&&!window.isMinimized()),uiMinimized:Boolean(window?.isMinimized()),uiFullscreen:Boolean(window?._mineFullscreen||window?.isFullScreen()),uiSleeping:sleeping,minimalMode,sampledAt:Date.now(),note:'Earloom 主进程、音频、界面和辅助进程的工作集合计；共享页可能重复计算，不包含 Windows 共享音频服务'};
}
function send(command){
 if(systemAudio&&['load','crossfade','play','pause','stop','seek','volume','stats'].includes(command.type)){systemAudio.stdin.write(JSON.stringify(command)+'\n');return true;}
 if(command.type==='minimal'){enterMinimal();return true;}if(command.type==='show'){show();return true;}if(command.type==='hide'){releaseInterface();return true;}if(command.type==='intro-entered'){entered=true;return true;}if(command.type==='desktop-lyrics'){toggleLyrics();return true;}if(command.type==='quit')return true;
 if(command.type==='lyrics'){lyricLines=command.lyrics||[];updateLyrics();return true;}
 if(command.type==='load'||command.type==='crossfade'){lyricLines=command.lyrics||[];songTitle=command.title;command={...command,url:/^https?:\/\//.test(command.path)?command.path:pathToFileURL(command.path).href};delete command.path;}
 if(command.type==='load'||command.type==='crossfade'){lastAudioLoad={...command};audioState={...audioState,trackId:command.trackId,generation:command.generation,position:command.position||0,paused:Boolean(command.paused),volume:command.volume,opened:false};}
 else if(command.type==='pause'||command.type==='play')audioState={...audioState,paused:command.type==='pause'};
 else if(command.type==='stop'){lastAudioLoad=null;audioState={...audioState,trackId:null,paused:true,position:0,opened:false};}
 else if(command.type==='seek'&&Number.isFinite(command.position)){audioState={...audioState,position:command.position};mediaTimelineRevision++;}
 else if(command.type==='volume'&&Number.isFinite(command.volume))audioState={...audioState,volume:command.volume};
 if(!audioReady||!audioWindow||audioWindow.isDestroyed()||audioWindow.webContents.isDestroyed()){pending.push(command);while(pending.length>20)pending.shift();}else audioWindow.webContents.send('audio-command',command);return true;
}
globalThis.minelinkNativeBridge={connect(callback){deliver=callback;if(audioReady)callback({type:'ready'});},send,stats};
globalThis.minelinkDesktop=action=>send({type:action});
globalThis.minelinkTrashFile=file=>require('electron').shell.trashItem(file);
globalThis.minelinkChooseDownloadFolder=async()=>{const result=await dialog.showOpenDialog(window,{title:'选择音乐下载文件夹',properties:['openDirectory','createDirectory']});return result.canceled?null:result.filePaths[0];};
globalThis.minelinkAppleAuthorization=require('./apple-auth.cjs')(storage,()=>window);
globalThis.minelinkMusicAccountDiscovery=require('./music-account-discovery.cjs')(()=>window);
globalThis.minelinkProviderCookie=async platform=>{
 const urls={wy:['https://music.163.com/'],kg:['https://www.kugou.com/','https://m.kugou.com/']}[String(platform||'')];
 if(!urls)return '';
 try{
  const jar=windowSession().cookies,seen=new Map();
  for(const url of urls)for(const cookie of await jar.get({url}))if(cookie.name&&cookie.value&&!seen.has(cookie.name))seen.set(cookie.name,cookie.value);
  return [...seen].map(([name,value])=>name+'='+value).join('; ');
 }catch{return '';}
};
let clearingCache;
globalThis.minelinkClearCache=()=>{if(!clearingCache)clearingCache=require('./cache.cjs').clearApplicationCache(windowSession()).finally(()=>{clearingCache=null;});return clearingCache;};
// Playback is saved and the database is closed by server.shutdown before this final exit.
// Bypass Electron's occasionally stuck window teardown; Chromium's process job closes its children.
function killTree(child){if(!child?.pid)return;try{const killer=require('node:child_process').spawn(path.join(process.env.SystemRoot||'C:/Windows','System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});killer.once('error',()=>{try{child.kill();}catch{}});killer.once('exit',code=>{if(code!==0){try{child.kill();}catch{}}});}catch{try{child.kill();}catch{}}}
globalThis.minelinkShutdown=()=>{quitting=true;lifecycle('shutdown',{reason:'requested'});taskbarHost.close();globalThis.minelinkAnalyseTrack?.close();systemMedia.close();killTree(systemAudio);for(const worker of workers)killTree(worker);tray?.destroy();try{app.exit(0);}catch{process.exit(0);}};
globalThis.minelinkTagWorker=(file,mode)=>new Promise((resolve,reject)=>{
 const child=utilityProcess.fork(path.join(root,'lib','metadata-worker.mjs'),[file,mode],{stdio:'pipe',serviceName:'音乐信息读取'});workers.add(child);let output='',settled=false;
 const finish=(error,value)=>{if(settled)return;settled=true;workers.delete(child);clearTimeout(timeout);child.kill();if(error)reject(error);else resolve(value);};
 const timeout=setTimeout(()=>finish(new Error('音乐信息读取超时')),25000);
 child.stdout.on('data',chunk=>{output+=chunk;if(output.length>2*1024*1024)return finish(new Error('音乐信息过大'));try{const result=JSON.parse(output);finish(null,result);}catch{}});
 child.stderr?.resume();
 child.on('exit',code=>{if(!settled){try{if(code!==0)throw Error('音乐信息读取失败');finish(null,JSON.parse(output));}catch(error){finish(error);}}});
});
ipcMain.on('audio-spectrum',(event,data)=>{if(!audioWindow||audioWindow.isDestroyed()||event.sender!==audioWindow.webContents)return;const sample={type:'spectrum'};for(const name of ['energy','bass','mid','treble','onset','foliaPower','foliaBass','foliaLowMid','foliaMid','foliaVocal','foliaTreble'])sample[name]=Math.max(0,Math.min(1,Number(data[name])||0));taskbarHost.spectrum(sample);if(lyricsWindow&&!lyricsWindow.isDestroyed())lyricsWindow.webContents.send('lyrics-spectrum',[sample.foliaBass,sample.foliaLowMid,sample.foliaMid,sample.foliaVocal,sample.foliaTreble]);if(stageActive&&data.stageSpectrum?.length===25&&data.stageWave?.length===25){sample.stageSpectrum=data.stageSpectrum;sample.stageWave=data.stageWave;}if(window&&!window.isDestroyed())window.webContents.send('minelink-message',sample);});
ipcMain.on('audio-report',(event,state)=>{if(!audioWindow||audioWindow.isDestroyed()||event.sender!==audioWindow.webContents)return;if(state.type==='devices'){devices=state.devices||devices;return;}if(state.type==='ended'){deliver?.(state);return;}if(state.type!=='state'||!Number.isFinite(state.position))return;audioState={...state};publish();});
ipcMain.on('minelink-lyric-diagnostic',(event,data)=>{if(process.env.MINELINK_DIAGNOSTICS&&lyricsWindow&&!lyricsWindow.isDestroyed()&&event.sender===lyricsWindow.webContents)fs.appendFileSync(process.env.MINELINK_DIAGNOSTICS,JSON.stringify({time:Date.now(),desktopLyric:true,...data,bounds:lyricsWindow.getBounds(),workArea:require('electron').screen.getDisplayMatching(lyricsWindow.getBounds()).workArea,opacity:lyricsWindow.getOpacity()})+'\n');});
ipcMain.on('lyrics-ready',event=>{if(lyricsWindow&&!lyricsWindow.isDestroyed()&&event.sender===lyricsWindow.webContents)revealLyrics(lyricsWindow);});
ipcMain.on('lyrics-close',event=>{if(lyricsWindow&&!lyricsWindow.isDestroyed()&&event.sender===lyricsWindow.webContents)lyricsWindow.destroy();});
ipcMain.on('minelink-window',async(event,message)=>{
 if(!window||window.isDestroyed()||event.sender!==window.webContents||!event.senderFrame||new URL(event.senderFrame.url).origin!==origin)return;
 if(message?.type==='startup-failure'){
  lifecycle('startup-local-data-failure',{step:String(message.step||'unknown').slice(0,80),attempt:Number(message.attempt)||0,reason:String(message.reason||'').slice(0,240),dataRoot:storage,port});
  return;
 }
 if(message?.type==='stage-visualizer'){
  audioWindow?.webContents.send('audio-command',{type:'stage-visualizer',active:stageActive&&message.active===true});
  return;
 }
 if(message?.type==='taskbar-theme'){
  const {accent,background}=message;
  if([accent,background].every(value=>typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)))taskbarHost.theme({panelThemeAccent:accent,panelThemeBackground:background});
  return;
 }
 if(message==='shortcut-download'){shortcutDispatch('download');return;}if(message==='shortcut-lyrics-lock'){shortcutDispatch('lyrics-lock');return;}
 if(message==='roaming-on'||message==='roaming-off'){focusGeneration++;if(roamingActive&&message==='roaming-off')unusedEffects.add('唱片漫游');roamingActive=message==='roaming-on';if(!roamingActive&&!focusActive)disableWindowClickThrough();audioWindow?.webContents.send('analysis-mode',roamingActive||focusActive);globalThis.minelinkSetAnalysisMode?.(focusActive||stageActive||roamingActive);updateTray();return;}
 if(message==='stage-on'||message==='stage-off'){focusGeneration++;if(stageActive&&message==='stage-off')unusedEffects.add('歌词舞台');stageActive=message==='stage-on';if(!stageActive)audioWindow?.webContents.send('audio-command',{type:'stage-visualizer',active:false});globalThis.minelinkSetAnalysisMode?.(focusActive||stageActive||roamingActive);return;}
 if(message==='focus-on'||message==='focus-off'){focusGeneration++;if(focusActive&&message==='focus-off')unusedEffects.add('专注聆听');focusActive=message==='focus-on';focusBeforeSleep=false;if(focusActive)enableRequestedThrough();else disableWindowClickThrough();audioWindow?.webContents.send('analysis-mode',focusActive||roamingActive);globalThis.minelinkSetAnalysisMode?.(focusActive||stageActive||roamingActive);updateTray();return;}
 if(message==='view-painted'&&!window.isMinimized()){
  if(!focusActive&&!roamingActive&&focusBeforeSleep){focusBeforeSleep=false;focusThroughRequested=false;restoreWindowAfterThrough();updateTray();}
  window.show();
  if(!isClickThrough(window))window.focus();
  window.webContents.send('minelink-visible');
  enableRequestedThrough();
 }
 else if(message==='window-close')requestClose();
 else if(message==='intro-entered')entered=true;
 else if(message==='window-minimize')window.minimize();
 else if(['window-maximize','window-preview','window-preview-enter'].includes(message))handleWindowControl(message);
 else if(message==='choose-music-folder'){const result=await dialog.showOpenDialog(window,{properties:['openDirectory']});if(!result.canceled&&window)window.webContents.send('minelink-message',{type:'music-folder',path:result.filePaths[0]});}
 else if(message==='choose-watch-folder'){const result=await dialog.showOpenDialog(window,{properties:['openDirectory']});if(!result.canceled&&window)window.webContents.send('minelink-message',{type:'watch-folder',path:result.filePaths[0]});}
 else if(message==='watch-downloads-folder'){try{if(window)window.webContents.send('minelink-message',{type:'watch-folder',path:app.getPath('downloads')});}catch{}}
});
async function restoreDesktopLibrary(service){
 const jar=windowSession().cookies;
 let preferred;
 try{preferred=JSON.parse(fs.readFileSync(path.join(storage,'preferred-local-library.json'),'utf8')).id;}catch{}
 const [cookie]=await jar.get({url:origin,name:'minelink_session'});
 const identity=service.restore(cookie?.value,preferred);
 const setCookie=(name,value)=>jar.set({url:origin,name,value,httpOnly:true,sameSite:'strict'});
 await setCookie('minelink_session',identity.token);
 if(identity.guest)await setCookie('minelink_guest',identity.token);
 jar.on('changed',(_event,value,_cause,removed)=>{
  if(removed||value.name!=='minelink_session'||value.domain!=='127.0.0.1'||value.path!=='/')return;
  if(!service.remember(value.value))return;
  // Native WebContents reads the local session for as long as the current app is open.
  if(!value.session)setCookie(value.name,value.value).catch(error=>console.error('保存桌面会话失败',error.message));
 });
}
function windowSession(){return require('electron').session.defaultSession;}
async function start(){
 systemMedia.installShortcut();
 if(process.env.MINELINK_OFFLINE_TEST==='1'){
  let blocked=0;
  const fetchOnline=globalThis.fetch.bind(globalThis);
  globalThis.fetch=(input,init)=>{
   let target;try{target=new URL(typeof input==='string'||input instanceof URL?input.href||input:String(input.url));}catch{return fetchOnline(input,init);}
   const local=['127.0.0.1','localhost','[::1]','::1'].includes(target.hostname);
   if(!local&&['http:','https:'].includes(target.protocol)){
    if(blocked++<40)lifecycle('offline-test-blocked-request',{host:target.hostname,resourceType:'main-fetch'});
    return Promise.reject(Object.assign(new TypeError('Offline test blocked external request'),{code:'OFFLINE_TEST_BLOCKED'}));
   }
   return fetchOnline(input,init);
  };
  windowSession().webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(details,callback)=>{
   let local=false;try{const host=new URL(details.url).hostname;local=host==='127.0.0.1'||host==='localhost'||host==='[::1]'||host==='::1';}catch{}
   if(local){callback({});return;}
   if(blocked++<40)lifecycle('offline-test-blocked-request',{host:(()=>{try{return new URL(details.url).hostname;}catch{return '';}})(),resourceType:details.resourceType});
   callback({cancel:true});
  });
 }
 const control=require('node:net').createServer(socket=>{socket.setEncoding('utf8');socket.once('data',command=>{socket.end();if(command.trim()==='quit')quit();else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-window-blur'){const current=window;if(current&&!current.isDestroyed())current.blur();}else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-focus-through')toggleWindowClickThrough();else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-v1-audit')window?.webContents.send('minelink-message',{type:'diagnostic-v1-audit'});else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-reported-bugs'){require('./reported-bugs-audit.cjs')(window).then(result=>fs.writeFileSync(process.env.MINELINK_DIAGNOSTICS+'.reported.json',JSON.stringify(result,null,2))).catch(error=>fs.writeFileSync(process.env.MINELINK_DIAGNOSTICS+'.reported.json',JSON.stringify({error:error.stack})));}else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-focus-fixture')window?.webContents.send('minelink-message',{type:'diagnostic-focus-fixture'});else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-all-resets')window?.webContents.send('minelink-message',{type:'diagnostic-all-resets'});else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-lyric-ui-window')window?.webContents.send('minelink-message',{type:'diagnostic-window-lyrics'});else if(process.env.MINELINK_DIAGNOSTICS&&/^probe-ui-screenshot-(lyrics|source)$/.test(command.trim())){const target=process.env.MINELINK_DIAGNOSTICS+'.'+command.trim().slice(20)+'.png';window?.webContents.capturePage().then(image=>fs.writeFileSync(target,image.toPNG())).catch(()=>{});}else if(process.env.MINELINK_DIAGNOSTICS&&/^probe-startup-(state|enable|disable)$/.test(command.trim())){try{const mode=command.trim().slice(14),state=mode==='state'?startup.read():startup.set(mode==='enable');fs.appendFileSync(process.env.MINELINK_DIAGNOSTICS,JSON.stringify({time:Date.now(),startupProbe:true,...state})+'\n');}catch(error){fs.appendFileSync(process.env.MINELINK_DIAGNOSTICS,JSON.stringify({startupProbe:true,error:error.message})+'\n');}}else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-focus-alloc'){void(async()=>{const contents=window?.webContents;if(!contents||contents.debugger.isAttached())return;try{contents.debugger.attach('1.3');await contents.debugger.sendCommand('HeapProfiler.startSampling',{samplingInterval:32768,includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});await new Promise(resolve=>setTimeout(resolve,8000));const result=await contents.debugger.sendCommand('HeapProfiler.stopSampling');fs.writeFileSync(process.env.MINELINK_DIAGNOSTICS+'.alloc.json',JSON.stringify(result));}catch(error){fs.writeFileSync(process.env.MINELINK_DIAGNOSTICS+'.alloc-error.txt',error.message);}finally{if(!contents.isDestroyed()&&contents.debugger.isAttached())contents.debugger.detach();}})();}else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-focus-gc'){const contents=window?.webContents;if(contents&&!contents.debugger.isAttached()){contents.debugger.attach('1.3');contents.debugger.sendCommand('HeapProfiler.collectGarbage').catch(()=>{}).finally(()=>{if(!contents.isDestroyed()&&contents.debugger.isAttached())contents.debugger.detach();});}}else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-minimal')enterMinimal();else if(process.env.MINELINK_DIAGNOSTICS&&['probe-escape','probe-f11'].includes(command.trim())){const keyCode=command.trim()==='probe-f11'?'F11':'Escape';window?.webContents.sendInputEvent({type:'keyDown',keyCode});window?.webContents.sendInputEvent({type:'keyUp',keyCode});}else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-local-next'){window?.webContents.sendInputEvent({type:'keyDown',keyCode:'J',modifiers:['control','shift']});window?.webContents.sendInputEvent({type:'keyUp',keyCode:'J',modifiers:['control','shift']});}else if(command.trim()==='show')show();else if(process.env.MINELINK_DIAGNOSTICS&&command.trim()==='probe-discovery-close-prompt')window?.webContents.send('minelink-message',{type:'close-request'});else if(process.env.MINELINK_DIAGNOSTICS&&['probe-discovery-pref-general','probe-discovery-startup','probe-discovery-lyrics-open','probe-discovery-library','probe-discovery-mode-scene','probe-discovery-mode-focus','probe-discovery-scene','probe-discovery-flip','probe-discovery-pref-window','probe-discovery-pref-audio','probe-discovery-pref-downloads','probe-discovery-pref-hotkeys','probe-discovery-pref-desktop','probe-discovery-light','probe-discovery-source-kg','probe-discovery-playlist','probe-discovery-next-page','probe-discovery-back','probe-discovery-source-menu','probe-discovery-close-prompt','probe-discovery-settings','probe-discovery-menu','probe-discovery-download','probe-discovery-tooltip','probe-discovery-dismiss','probe-discovery-home','probe-discovery-search','probe-discovery-ink','probe-discovery-sand','probe-discovery-forest','probe-discovery-play','probe-discovery-like'].includes(command.trim()))window?.webContents.send('minelink-message',{type:'diagnostic-discovery',command:command.trim()});else if(process.env.MINELINK_DIAGNOSTICS&&/^probe-focus-background-(latent|common|monet|nomand|sora|url)$/.test(command.trim()))window?.webContents.send('minelink-message',{type:'diagnostic-focus-background',mode:command.trim().slice(23)});else if(process.env.MINELINK_DIAGNOSTICS&&/^probe-focus-style-(play|classic|tilt|partita|sonnet|tempera|lumiere|still|cappella|pendolo|diorama|monet|fume|claddagh|cadenza)$/.test(command.trim()))window?.webContents.send('minelink-message',{type:'diagnostic-focus-style',mode:command.trim().slice(18)});else if(process.env.MINELINK_DIAGNOSTICS&&['probe-focus-on','probe-focus-off'].includes(command.trim()))window?.webContents.send('minelink-message',{type:'diagnostic-focus',enabled:command.trim()==='probe-focus-on'});});});
 control.listen('\\\\.\\pipe\\MineLink.Control.'+port);
 app.on('will-quit',()=>control.close());
 if(minimalMode){
  systemAudio=require('node:child_process').spawn(path.join(root,'native','EarLoom.Host.exe'),[root,origin,storage,'--headless'],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  systemAudio.stdin.on('error',()=>{});systemAudio.stderr.on('data',()=>{});
  require('node:readline').createInterface({input:systemAudio.stdout}).on('line',line=>{try{const state=JSON.parse(line);if(state.type==='ready'){audioReady=true;deliver?.({type:'ready'});}else if(state.type==='state'){audioState={...state};publish();}else if(state.type==='ended')deliver?.(state);}catch{}});
  systemAudio.on('exit',()=>{if(!quitting){audioReady=false;audioState={...audioState,paused:true,error:'系统音频已停止，请恢复界面后重试'};publish();}});
 }else{
 audioWindow=new BrowserWindow({width:1,height:1,show:false,webPreferences:{autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'audio-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
 require('./renderer-recovery.cjs')(audioWindow.webContents,{role:'audio',record:lifecycle,stopping:()=>quitting||audioWindow.isDestroyed(),unavailable:()=>{audioReady=false;audioRecoveryState={...audioState};},reload:()=>audioWindow.loadFile(path.join(__dirname,'audio.html')),restored:()=>{audioReady=true;const resume=audioRecoveryState||audioState;audioRecoveryState=null;if(playerSettings)audioWindow.webContents.send('audio-command',{type:'settings',settings:playerSettings});const queued=pending.splice(0);if(lastAudioLoad&&!queued.some(c=>c.type==='load'))audioWindow.webContents.send('audio-command',{...lastAudioLoad,position:Math.max(0,Number(resume.position)||0),paused:Boolean(resume.paused),volume:resume.volume});for(const command of queued)audioWindow.webContents.send('audio-command',command);audioWindow.webContents.send('audio-command',{type:'devices'});},exhausted:()=>{audioState={...audioState,paused:true,error:'音频组件反复异常，请重新打开播放器；诊断记录已保存在本机'};publish();}});
 audioWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 await audioWindow.loadFile(path.join(__dirname,'audio.html'));audioReady=true;
 globalThis.minelinkAnalyseTrack=require('./analysis-host.cjs')({utilityProcess,workers,root,storage});
 }
 globalThis.minelinkResolveSourceProxy=url=>windowSession().resolveProxy(url);
 const serviceDelay=process.env.MINELINK_OFFLINE_TEST==='1'?Math.max(0,Math.min(5000,Number(process.env.MINELINK_DELAY_SERVICE_MS)||0)):0;
 if(serviceDelay){lifecycle('offline-test-service-delay',{milliseconds:serviceDelay});await new Promise(resolve=>setTimeout(resolve,serviceDelay));}
 const server=await import(pathToFileURL(path.join(root,'server.mjs')).href);
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health').then(r=>r.json())).nativeReady)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 for(const command of pending.splice(0))send(command);
 await restoreDesktopLibrary(server.localDesktopLibrary);
 await globalThis.minelinkRestoreTransition?.();
 registerPlayerShortcuts();
 app.once('will-quit',()=>globalShortcut.unregisterAll());
 tray=new Tray(path.join(root,'Earloom.ico'));tray.setToolTip('Earloom');tray.on('double-click',show);updateTray();
 fs.writeFileSync(path.join(storage,'service.pid'),String(process.pid));fs.writeFileSync(path.join(storage,'desktop.pid'),String(process.pid));if(!minimalMode)show();
}

globalThis.minelinkRevealFile=file=>require('electron').shell.showItemInFolder(file);

