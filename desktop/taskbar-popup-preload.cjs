const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('playbackPopup',{
 listen:callback=>ipcRenderer.on('taskbar-popup-state',(_,state)=>callback(state)),
 action:(name,value,id)=>ipcRenderer.send('taskbar-popup-action',name,value,id)
});
