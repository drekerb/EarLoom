const clamp=value=>Math.max(0,Math.min(1,value));
const quantile=(values,q)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*q)]||0;};
// Conservative low-band transient detection. Loudness alone is never a beat.
// State is local to one playback stream and is reset on seek/load/FFT changes.
export class RhythmMotion{
 constructor(){this.reset();}
 reset(){this.previous=null;this.history=[];this.threshold=.001;this.lastTime=null;this.started=0;this.lastBeat=-Infinity;this.previousLow=0;this.energy=0;this.bass=0;this.lowPeak=.04;this.rmsPeak=.08;this.frames=0;}
 update({spectrum,sampleRate,fftSize,rms,time}){
  if(!this.previous||this.previous.length!==spectrum.length){this.reset();this.previous=new Float32Array(spectrum.length);this.started=time;}
  const dt=this.lastTime===null?32:Math.max(1,Math.min(200,time-this.lastTime));this.lastTime=time;
  const binHz=sampleRate/fftSize;let low=0,mid=0,high=0,flux=0,nlow=0,nmid=0,nhigh=0;
  for(let i=1;i<spectrum.length;i++){
   const hz=i*binHz,magnitude=Number.isFinite(spectrum[i])?Math.pow(10,spectrum[i]/20):0;
   if(hz>=35&&hz<=145){low+=magnitude;flux+=Math.max(0,magnitude-this.previous[i]);nlow++;}
   else if(hz>=180&&hz<=2200){mid+=magnitude;nmid++;}
   else if(hz>=2400&&hz<=10000){high+=magnitude;nhigh++;}
   this.previous[i]=magnitude;
  }
  low/=nlow||1;mid/=nmid||1;high/=nhigh||1;flux=(flux/(nlow||1))*Math.min(2,32/dt);
  const rise=(low-this.previousLow)/Math.max(.008,this.previousLow),share=low/Math.max(.001,low+mid*.9+high*.35);this.previousLow=low;
  if(this.frames++%8===0&&this.history.length>=12){const median=quantile(this.history,.5),mad=quantile(this.history.map(x=>Math.abs(x-median)),.5);this.threshold=Math.max(.001,median+mad*3.5);}
  const audible=rms>.009&&low>.0025,warm=time-this.started>450;
  let onset=0;
  if(warm&&audible&&share>.38&&rise>.12&&flux>this.threshold&&time-this.lastBeat>=230){
   // Strength varies with evidence above the local noise floor, rather than
   // normalising every detected sound into an equally large movement.
   onset=clamp(Math.sqrt(Math.max(0,flux-this.threshold)/Math.max(.06,this.lowPeak*.6)))*.85;this.lastBeat=time;
  }
  this.history.push(flux);if(this.history.length>72)this.history.shift();
  this.rmsPeak=Math.max(.08,rms,this.rmsPeak*Math.exp(-dt/9000));this.lowPeak=Math.max(.04,low,this.lowPeak*Math.exp(-dt/9000));
  const energyTarget=audible?clamp(rms/this.rmsPeak)*.65:0,bassTarget=audible?clamp(low/this.lowPeak)*.6:0;
  this.energy+=(energyTarget-this.energy)*(1-Math.exp(-dt/(energyTarget>this.energy?150:420)));
  this.bass+=(bassTarget-this.bass)*(1-Math.exp(-dt/(bassTarget>this.bass?240:650)));
  return{energy:this.energy,bass:this.bass,mid:clamp(mid*4),treble:clamp(high*6),onset};
 }
}
