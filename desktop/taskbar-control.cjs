// Only actions from the current song's native panel can reach the shared player.
module.exports=function taskbarControl(message,currentTrack){
 if(!message||message.type!=='control'||!currentTrack||message.trackId!==currentTrack)return null;
 if(['previous','next','toggle'].includes(message.action))return {type:'action',action:message.action};
 if(message.action==='seek'&&typeof message.position==='number'&&Number.isFinite(message.position)&&message.position>=0)return {type:'action',action:'seek',position:message.position};
 return null;
};
