const fs=require('node:fs'),path=require('node:path');
module.exports=function diagnostics(app,storage,role){
 const directory=path.join(storage,'diagnostics'),file=path.join(directory,'lifecycle.jsonl');
 function record(event,details={}){try{fs.mkdirSync(directory,{recursive:true});if(fs.existsSync(file)&&fs.statSync(file).size>1024*1024)fs.writeFileSync(file,'');fs.appendFileSync(file,JSON.stringify({time:new Date().toISOString(),pid:process.pid,event,...details})+'\n');}catch{}}
 try{if(fs.existsSync(file)){const last=JSON.parse(fs.readFileSync(file,'utf8').trim().split('\n').at(-1));if(!['shutdown','exit','before-quit'].includes(last.event))record('previous-session-incomplete',{lastEvent:last.event,lastTime:last.time});}}catch{}
 record('start',{version:app.getVersion()});
 app.on('child-process-gone',(_event,d)=>record('child-process-gone',{type:d.type,reason:d.reason,exitCode:d.exitCode}));
 app.on('render-process-gone',(_event,contents,d)=>record('render-process-gone',{role:role(contents),reason:d.reason,exitCode:d.exitCode}));
 process.on('uncaughtExceptionMonitor',error=>record('uncaught-exception',{name:error.name,stack:String(error.stack||'').replace(/https?:\/\/[^\s)]+/g,'<url>').slice(0,2000)}));
 process.on('exit',code=>record('exit',{code}));app.on('before-quit',()=>record('before-quit'));
 return record;
};
