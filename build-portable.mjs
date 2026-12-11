import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const target=path.resolve(process.argv[2]||path.resolve(root,'../Earloom-Windows-x64'));
await fs.mkdir(target,{recursive:false});
let count=0;
const skipDirs=new Set(['vendor/musicdl-runtime','vendor/applemusic-runtime']);
async function copy(src,dst,ancestors=new Set()){
 const rel=path.relative(root,src).replaceAll('\\','/');
 if(skipDirs.has(rel))return;
 const real=await fs.realpath(src),st=await fs.stat(src);
 if(st.isDirectory()){
  if(ancestors.has(real.toLowerCase()))throw Error('Dependency directory cycle: '+src);
  const next=new Set(ancestors);next.add(real.toLowerCase());await fs.mkdir(dst,{recursive:true});
  for(const name of await fs.readdir(src)){
   if(['.git','.ignored','.bin'].includes(name))continue;
   await copy(path.join(src,name),path.join(dst,name),next);
  }
 }else{await fs.copyFile(src,dst);count++;}
}
const dirs=['desktop','lib','locales','models','native','node_modules','public','resources','runtime','vendor'];
for(const dir of dirs){await copy(path.join(root,dir),path.join(target,dir));console.log('Copied',dir);}
for(const rel of ['vendor/musicdl-runtime','vendor/applemusic-runtime'])await fs.rm(path.join(target,rel),{recursive:true,force:true});
for(const name of await fs.readdir(root))if(/\.(dll|pak|bin|dat)$/.test(name)||['Earloom.exe','Earloom.ico','LICENSE','LICENSES.chromium.html','package.json','server.mjs','online-sources.json','vk_swiftshader_icd.json','version'].includes(name))await copy(path.join(root,name),path.join(target,name));
await fs.writeFile(path.join(target,'.minelink-portable.json'),JSON.stringify({product:'Earloom',edition:'portable-full',build:'20261211',version:'1.1.1',architecture:'x64'}));
await copy(path.join(root,'packaging','Remove-Portable.ps1'),path.join(target,'Remove-Portable.ps1'));
await fs.writeFile(path.join(target,'卸载并清理.cmd'),'@echo off\r\nset "MINELINK_REMOVER=%~dp0Remove-Portable.ps1"\r\ncd /d "%TEMP%"\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%MINELINK_REMOVER%"\r\n','utf8');
await fs.writeFile(path.join(target,'使用说明.txt'),"Earloom 便携版（Windows 10 22H2 / Windows 11 x64 · 1.1.1）\r\n\r\n先完整解压到可写文件夹，再双击 Earloom.exe。不要在压缩包内运行。无需安装 Node、npm 或下载模型。\r\n首次使用为空白音乐库，未携带任何原用户账号、本地歌曲、或缓存。桌面歌词与任务栏歌词默认关闭。\r\n功能与主程序一致；在线内容需要网络，第三方音源可用性由服务方决定。请使用有权播放、下载的内容。\r\n设置中的下载、歌词、缓存路径以实际选择为准。删除便携版不会删除外部导入或下载目录中的音乐。\r\n卸载：双击“卸载并清理.cmd”，确认后关闭本副本并删除整个本副本目录及其内部 data 数据。外部目录保留。请先备份本目录内需要保留的下载文件。\r\n请勿同时运行多份 Earloom。切换副本前先从原程序托盘退出。\r\n系统组件：Windows 10 22H2 / Windows 11 x64，系统自带 .NET Framework 4.8。没有数字签名，系统可能显示发布者未知。\r\n资源占用随界面、显卡驱动和音乐库变化；完整界面与极简后台模式的占用不同，无法承诺任意机器固定内存。\r\n\r\n必须完整解压整个文件夹后双击 Earloom.exe，不要只把 EXE 单独拖出来。\r\n出错时将尽量在 EXE 同级生成 error_log.txt 并弹窗；目录不可写时回退至 %TEMP%\\MineLink\\error_log.txt。\r\n系统加载器在程序入口之前失败时，日志可能无法生成，请保留系统提示并核对是否完整解压或有文件被隔离。\r\n当前包已通过本机启动验证，仍需接收方电脑实测。\r\n",'utf8');
const manifest=[];
async function hash(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())await hash(p);else {const {createHash}=await import('node:crypto');manifest.push({path:path.relative(target,p).replaceAll('\\','/'),sha256:createHash('sha256').update(await fs.readFile(p)).digest('hex')});}}}
await hash(target);await fs.writeFile(path.join(target,'文件校验.json'),JSON.stringify(manifest));
console.log(JSON.stringify({target,files:count,manifest:manifest.length}));
