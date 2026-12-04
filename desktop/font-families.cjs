const {execFile}=require('node:child_process');
const path=require('node:path');
module.exports=function(root){let pending;return()=>pending||(pending=new Promise((resolve,reject)=>execFile(path.join(root,'native','MineLink.Fonts.exe'),[],{windowsHide:true,encoding:'utf8',timeout:10000,maxBuffer:1024*1024},(error,stdout)=>{if(error){pending=null;reject(error);return;}try{resolve(JSON.parse(stdout.replace(/^\uFEFF/,'')));}catch(error){pending=null;reject(error);}})));};
