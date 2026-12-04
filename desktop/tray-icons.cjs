const path=require('node:path');
// Tiny native bitmaps only; loaded once per system palette, no custom menu window.
module.exports=({nativeImage,nativeTheme,root})=>{const cache=new Map();return name=>{const theme=nativeTheme.shouldUseDarkColors?'dark':'light',key=theme+':'+name;if(!cache.has(key)){const icon=nativeImage.createFromPath(path.join(root,'desktop','tray-icons',theme,name+'.png'));if(icon.isEmpty())throw Error('菜单图标缺失：'+name);cache.set(key,icon);}return cache.get(key);};};
