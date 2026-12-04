const path=require('node:path');
module.exports=function createStartup(app,{exe=process.execPath,name='MineLink.Desktop.Player',platform=process.platform}={}){
 const args=['--resume-player'];
 const normalize=value=>path.win32.normalize(String(value||'').replace(/^"|"$/g,'')).toLowerCase();
 function read(){
  if(platform!=='win32')return {available:false,enabled:false,registered:false};
  const state=app.getLoginItemSettings({path:exe,args});
  const item=(state.launchItems||[]).find(item=>item.name===name&&item.scope==='user'&&normalize(item.path)===normalize(exe));
  return {available:true,enabled:Boolean(item?.enabled),registered:Boolean(item),blocked:Boolean(item&&!item.enabled)};
 }
 function set(enabled){
  if(typeof enabled!=='boolean')throw Error('自启动选项无效');
  if(platform!=='win32')throw Error('请在 Windows 桌面程序中设置');
  app.setLoginItemSettings({openAtLogin:enabled,enabled,path:exe,args,name});
  const state=read();if(enabled?!state.enabled:state.registered)throw Error('Windows 未应用自启动设置，请检查系统启动应用权限');
  return state;
 }
 return {read,set};
};
