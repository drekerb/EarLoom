const {execFile}=require('node:child_process');
const path=require('node:path');
const executable=path.join(__dirname,'..','native','MineLink.Window.exe');

function presentWindow(window,operation,bounds=[]){
 const handle=window.getNativeWindowHandle();
 const id=handle.length===8?handle.readBigUInt64LE():handle.readUInt32LE();
 return new Promise((resolve,reject)=>{
  execFile(executable,[operation,String(id),String(process.pid),...bounds.map(String)],{windowsHide:true,timeout:4000},(error,stdout)=>{
   if(error){reject(error);return;}
   resolve(stdout);
  });
 }).then(stdout=>stdout.trim()?JSON.parse(stdout):undefined);
}

module.exports={presentWindow};