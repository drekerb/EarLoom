import {foliaBands} from '../public/folia-bands.mjs';
import {RhythmMotion} from '../public/rhythm-motion.mjs';
const audio=document.querySelector('#audio');
let minimalMode=false,stageVisualizer=false;
let audioPreferences={fade:true,fadeIn:300,fadeOut:300,device:'default',eq:[0,0,0,0,0]},equalizers=[];
let trackId=null,generation=0,title='',desiredPaused=true,pendingSeek=0,opened=false,desiredVolume=.8,outputGain,pauseTimer=null;
function setOutputVolume(value){desiredVolume=Math.max(0,Math.min(1,Number(value)||0));if(outputGain){outputGain.gain.cancelScheduledValues(analysisContext.currentTime);outputGain.gain.setTargetAtTime(desiredVolume,analysisContext.currentTime,.015);audio.volume=1;}else audio.volume=desiredVolume;}
function report(error){audioHost.report({type:'state',trackId,generation,title,paused:desiredPaused,opened,sampledAt:Date.now(),advancing:!audio.paused&&!audio.seeking&&audio.readyState>=3,position:audio.currentTime||0,duration:Number.isFinite(audio.duration)?audio.duration:0,volume:desiredVolume,error:error||null});}
audioHost.onCommand(async command=>{
 try{
  if(['load','play','pause','stop'].includes(command.type)){clearTimeout(pauseTimer);pauseTimer=null;}
  if(command.type==='minimal'){minimalMode=Boolean(command.active);if(minimalMode&&analyser){analyser.fftSize=32;frequencyData=new Float32Array(16);byteFrequencyData=new Uint8Array(16);timeData=new Uint8Array(32);}else setAnalysisSize();return;}
  if(command.type==='stage-visualizer'){stageVisualizer=command.active===true;return;}
  if(command.type==='devices'){const list=await navigator.mediaDevices.enumerateDevices();audioHost.report({type:'devices',devices:[{deviceId:'default',label:'系统默认输出'},...list.filter(d=>d.kind==='audiooutput'&&d.deviceId!=='default'&&d.deviceId).map((d,i)=>({deviceId:d.deviceId,label:d.label||'音频输出 '+(i+1)}))]});return;}
  if(command.type==='settings'){audioPreferences=command.settings.audio;await applyAudioPreferences();return;}
  if(command.type==='load'){
   audio.pause();audio.removeAttribute('src');audio.load();
   trackId=command.trackId;generation=command.generation;title=command.title;opened=false;desiredPaused=command.paused;pendingSeek=command.position||0;setOutputVolume(command.volume);if(/^http:/.test(command.url))audio.crossOrigin='anonymous';else audio.removeAttribute('crossorigin');audio.src=command.url;audio.load();report();
  }else if(command.type==='play'){desiredPaused=false;if(opened){const alreadyPlaying=!audio.paused;await audio.play();if(alreadyPlaying)setOutputVolume(desiredVolume);}report();}
  else if(command.type==='pause'){desiredPaused=true;if(outputGain&&audioPreferences.fade&&audioPreferences.fadeOut>0&&!audio.paused){const expected=generation,now=analysisContext.currentTime;outputGain.gain.cancelScheduledValues(now);outputGain.gain.setValueAtTime(outputGain.gain.value,now);outputGain.gain.linearRampToValueAtTime(0,now+audioPreferences.fadeOut/1000);pauseTimer=setTimeout(()=>{pauseTimer=null;if(expected===generation&&desiredPaused){audio.pause();report();}},audioPreferences.fadeOut);}else audio.pause();report();}
  else if(command.type==='seek'){if(opened)audio.currentTime=Math.min(command.position,audio.duration);else pendingSeek=command.position;report();}
  else if(command.type==='volume'){setOutputVolume(command.volume);report();}
  else if(command.type==='stop'){desiredPaused=true;audio.pause();audio.removeAttribute('src');audio.load();trackId=null;opened=false;report();}
  else if(command.type==='stats')report();
 }catch(error){desiredPaused=true;report(error.message);}
});
audio.addEventListener('loadedmetadata',async()=>{opened=true;if(pendingSeek)audio.currentTime=Math.min(pendingSeek,audio.duration);pendingSeek=0;try{if(!desiredPaused)await audio.play();report();}catch(error){desiredPaused=true;report(error.message);}});
audio.addEventListener('ended',()=>{desiredPaused=true;report();audioHost.report({type:'ended',trackId,generation});});
audio.addEventListener('error',()=>{if(audio.getAttribute('src')){desiredPaused=true;report(audio.src.includes('/api/online-stream/')&&new URL(audio.src).searchParams.has('quality')?'此曲的所选音质无法播放。请确认账号权限、可用档位和音频格式。':'无法解码这首音频，请尝试其他音频格式。');}});
setInterval(()=>report(),750);

let analysisContext,analyser,frequencyData,byteFrequencyData,timeData,focusAnalysis=false,lastAnalysis=0,motion=new RhythmMotion();
function setAnalysisSize(){if(!analyser)return;motion.reset();analyser.fftSize=focusAnalysis?4096:256;frequencyData=new Float32Array(analyser.frequencyBinCount);byteFrequencyData=new Uint8Array(analyser.frequencyBinCount);timeData=new Uint8Array(analyser.fftSize);}
function enableAnalysis(){try{if(!analysisContext){analysisContext=new AudioContext();analyser=analysisContext.createAnalyser();analyser.smoothingTimeConstant=.1;outputGain=analysisContext.createGain();outputGain.gain.value=desiredVolume;analysisContext.createMediaElementSource(audio).connect(analyser);let node=analyser;equalizers=[60,250,1000,4000,12000].map(frequency=>{const filter=analysisContext.createBiquadFilter();filter.type='peaking';filter.frequency.value=frequency;filter.Q.value=.7;node.connect(filter);node=filter;return filter;});node.connect(outputGain);outputGain.connect(analysisContext.destination);audio.volume=1;setAnalysisSize();applyAudioPreferences().catch(()=>{});}analysisContext.resume().catch(()=>{});}catch{}}
async function applyAudioPreferences(){for(let i=0;i<equalizers.length;i++)equalizers[i].gain.setTargetAtTime(audioPreferences.eq?.[i]||0,analysisContext.currentTime,.02);if(analysisContext?.setSinkId)await analysisContext.setSinkId(audioPreferences.device==='default'?'':audioPreferences.device);}
audio.addEventListener('play',enableAnalysis);
audio.addEventListener('playing',()=>{if(!outputGain)return;const now=analysisContext.currentTime;outputGain.gain.cancelScheduledValues(now);if(audioPreferences.fade&&audioPreferences.fadeIn>0){outputGain.gain.setValueAtTime(0,now);outputGain.gain.linearRampToValueAtTime(desiredVolume,now+audioPreferences.fadeIn/1000);}else outputGain.gain.setValueAtTime(desiredVolume,now);});
for(const name of ['playing','waiting','seeking','seeked','pause'])audio.addEventListener(name,()=>report());
audioHost.onAnalysisMode(value=>{focusAnalysis=Boolean(value);setAnalysisSize();});
setInterval(()=>{
 const now=performance.now();if(minimalMode||!analyser||audio.paused||now-lastAnalysis<(focusAnalysis?25:stageVisualizer?40:140))return;lastAnalysis=now;
 analyser.getFloatFrequencyData(frequencyData);analyser.getByteTimeDomainData(timeData);
 analyser.getByteFrequencyData(byteFrequencyData);
 let square=0;for(const v of timeData){const x=(v-128)/128;square+=x*x;}
 const sample={...foliaBands(byteFrequencyData,analysisContext.sampleRate,analyser.fftSize),...motion.update({spectrum:frequencyData,sampleRate:analysisContext.sampleRate,fftSize:analyser.fftSize,rms:Math.sqrt(square/timeData.length),time:now})};
 if(stageVisualizer){
  sample.stageSpectrum=[];sample.stageWave=[];
  for(let i=0;i<25;i++){
   const bin=Math.max(1,Math.round(120*1.177**i*analyser.fftSize/analysisContext.sampleRate));
   sample.stageSpectrum.push((byteFrequencyData[bin]||0)/255);
   const frame=Math.min(timeData.length-1,Math.round(i*Math.min(288,timeData.length-1)/24));
   sample.stageWave.push((timeData[frame]-128)/128);
  }
 }
 audioHost.spectrum(sample);
},16);

for(const event of ['emptied','seeking','pause'])audio.addEventListener(event,()=>{motion.reset();audioHost.spectrum({energy:0,bass:0,mid:0,treble:0,onset:0});});

