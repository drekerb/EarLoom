export function createFocusChromeHost(element){
 const shadow=element.attachShadow({mode:'open'});
 for(const href of ['/folia-full/focus-chrome-utilities.css','/folia-full/focus-chrome.css','/focus-chrome-host.css']){
  const link=document.createElement('link');link.rel='stylesheet';link.href=href;shadow.append(link);
 }
 const root=document.createElement('div');
 root.className='folia-host-root';
 shadow.append(root);
 return root;
}
export const loadFocusChrome=()=>import('/folia-full/focus-chrome.mjs');
