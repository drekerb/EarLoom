import {createFocusResourceScope} from './folia-loader.mjs';
const resources=createFocusResourceScope(window);
let renderer=null,latest=null,palette=null,disposed=false;
const destroy=()=>{if(disposed)return;disposed=true;latest=null;palette=null;const before=resources.counts?.();let released;try{renderer?.destroy();}finally{renderer=null;released=resources.dispose();delete window.minelinkFocusRenderer;}return {before,after:resources.counts?.(),releasedCanvases:released};};
// Publish the bridge before asynchronous module loading; iframe load may arrive first.
window.minelinkFocusRenderer={setPalette:colors=>{palette=colors;renderer?.setPalette(colors);},draw:value=>{if(disposed)return;latest=value;document.body.classList.toggle('focus-no-light',!value.options.light);document.body.classList.toggle('desktop-through',Boolean(value.options.desktopThrough));renderer?.draw(value);},destroy};
window.addEventListener('pagehide',destroy,{once:true});
try{const {createFoliaFocus}=await import('./folia-focus.mjs');if(!disposed){renderer=createFoliaFocus(document.body);if(palette)renderer.setPalette(palette);if(latest)renderer.draw(latest);}}catch(error){destroy();throw error;}
window.addEventListener('keydown',event=>{if(event.target.closest?.('input,textarea,select'))return;event.preventDefault();window.parent.postMessage({type:'minelink-focus-key',key:{key:event.key,code:event.code,ctrlKey:event.ctrlKey,altKey:event.altKey,shiftKey:event.shiftKey,metaKey:event.metaKey}},location.origin);});
