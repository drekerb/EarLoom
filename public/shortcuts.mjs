import {eventAccelerator} from './preferences-model.mjs';
export function shortcutAction(event,preferences,globalStatus=[]){
 const target=event.composedPath?.()[0]||event.target;
 if(target?.closest?.('[role="tablist"],[role="radiogroup"]'))return null;
 if(preferences){if(preferences.enabled===false)return null;if(event.defaultPrevented||event.isComposing||event.metaKey||target?.isContentEditable||target?.closest?.('input,textarea,select,[contenteditable="true"]'))return null;let chord;try{chord=eventAccelerator(event);}catch{return null;}if(globalStatus.some(s=>s.registered&&s.accelerator===chord))return null;return Object.entries(preferences.bindings||{}).find(([,v])=>v===chord)?.[0]||null;}
  if(event.defaultPrevented||event.isComposing||event.metaKey||event.shiftKey)return null;
  if(target?.isContentEditable||target?.closest?.('input,textarea,select,[contenteditable="true"]'))return null;
  if(event.altKey)return null; // Desktop global combinations belong to the main process.
  const key=event.key.toLowerCase();
  if(event.ctrlKey)return ({p:'toggle',arrowleft:'previous',arrowright:'next',arrowup:'volume-up',arrowdown:'volume-down',f:'search',d:'desktop-lyrics'})[key]||null;
  if(key===' ')return 'toggle';
  return ({arrowleft:'seek-back',arrowright:'seek-forward',arrowup:'volume-up',arrowdown:'volume-down','/':'search',escape:'dismiss'})[key]||null;
}

export function installShortcuts(actions){
  document.addEventListener('keydown',event=>{
    if(document.body.classList.contains('intro-active')||document.querySelector('dialog[open]:not(#lyrics-dialog)'))return;
    const action=shortcutAction(event,window.minelinkPreferences?.localKeys,window.minelinkShortcutStatus||[]);if(!action||!actions[action])return;
    event.preventDefault();if(event.repeat&&['toggle','previous','next','desktop-lyrics'].includes(action))return;
    actions[action]();
  },{capture:true});
}
