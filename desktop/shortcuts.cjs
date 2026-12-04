const bindings=[['Control+Alt+P','toggle'],['Control+Alt+Left','previous'],['Control+Alt+Right','next'],['Control+Alt+Up','volume-up'],['Control+Alt+Down','volume-down'],['Control+Alt+D','desktop-lyrics']];
function registerShortcuts(globalShortcut,dispatch,canControl,preferences){
 const selected=preferences?Object.entries(preferences.bindings||{}).filter(([,key])=>key).map(([action,key])=>[key,action]):bindings;
 if(preferences?.enabled===false)return [];
 if(preferences?.media)selected.push(['MediaPlayPause','toggle'],['MediaPreviousTrack','previous'],['MediaNextTrack','next']);
 return selected.map(([accelerator,action])=>{
  let registered=false;try{registered=globalShortcut.register(accelerator,()=>{if(canControl())dispatch(action);});}catch{}
  return {accelerator,action,registered};
 });
}
module.exports={bindings,registerShortcuts};
