// Offline acoustic profile: each song retains its own onset times, strengths,
// decay lengths and local tempo. Values are sampled from audio, never a timer.
export function analyseMotion(pcm,sampleRate=16000){
 const hop=Math.round(sampleRate*.04),frames=[];let previous=0,lowState=0,highState=0,oldSample=0;const lp=1-Math.exp(-2*Math.PI*145/sampleRate),hp=Math.exp(-2*Math.PI*35/sampleRate);
 for(let start=0;start<pcm.length;start+=hop){let low=0,power=0;for(let i=start;i<Math.min(pcm.length,start+hop);i++){const x=pcm[i];highState=hp*(highState+x-oldSample);oldSample=x;lowState+=lp*(highState-lowState);low+=lowState*lowState;power+=x*x;}const n=Math.min(hop,pcm.length-start),bass=Math.sqrt(low/n),energy=Math.sqrt(power/n);frames.push({time:start/sampleRate,bass,energy,novelty:Math.max(0,bass-previous)});previous=bass;}
 const percentile=(a,q)=>{const sorted=[...a].sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*q)]||.001;};
 const eScale=Math.max(.025,percentile(frames.map(f=>f.energy),.95)),bScale=Math.max(.012,percentile(frames.map(f=>f.bass),.95)),onScale=Math.max(.003,percentile(frames.map(f=>f.novelty),.97));let last=-100;
 const beats=[];
 for(let i=1;i<frames.length-1;i++){const f=frames[i],history=frames.slice(Math.max(0,i-100),i).map(f=>f.novelty),floor=percentile(history,.7),peak=f.novelty>frames[i-1].novelty&&f.novelty>=frames[i+1].novelty;
  if(peak&&f.energy>.009&&f.novelty>Math.max(.002,floor*2.2)&&f.time-last>.18){let end=i+1;while(end<Math.min(frames.length,i+35)&&frames[end].bass>f.bass*.4)end++;beats.push({time:f.time,strength:Math.min(1,f.novelty/onScale),duration:Math.max(.08,(end-i)*.04)});last=f.time;}}
 // A local tempo is descriptive, not a metronome: it never creates extra beats.
 const tempo=[];for(let t=0;t<pcm.length/sampleRate;t+=8){const nearby=beats.filter(b=>b.time>=t&&b.time<t+12),gaps=nearby.slice(1).map((b,i)=>b.time-nearby[i].time).filter(g=>g>.28&&g<1.3);tempo.push({time:t,bpm:gaps.length?60/percentile(gaps,.5):0});}
 return{step:.04,energy:frames.map(f=>+Math.min(1,f.energy/eScale).toFixed(3)),bass:frames.map(f=>+Math.min(1,f.bass/bScale).toFixed(3)),beats,tempo,duration:pcm.length/sampleRate};
}
export function sampleMotion(profile,time){if(!profile)return null;const pos=Math.max(0,time/profile.step),i=Math.floor(pos),mix=pos-i,blend=a=>(a[i]||0)*(1-mix)+(a[i+1]??a[i]??0)*mix;let lo=0,hi=profile.beats.length-1,index=-1;while(lo<=hi){const m=(lo+hi)>>1;if(profile.beats[m].time<=time){index=m;lo=m+1;}else hi=m-1;}const beat=profile.beats[index],age=beat?time-beat.time:Infinity,onset=beat&&age<beat.duration?beat.strength*Math.pow(1-age/beat.duration,2):0;return{energy:blend(profile.energy),bass:blend(profile.bass),onset};}
