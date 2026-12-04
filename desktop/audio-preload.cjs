const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('audioHost',{onAnalysisMode:callback=>ipcRenderer.on('analysis-mode',(_,value)=>callback(value)),spectrum:data=>ipcRenderer.send('audio-spectrum',data),onCommand:callback=>ipcRenderer.on('audio-command',(_,command)=>callback(command)),report:state=>ipcRenderer.send('audio-report',state)});
