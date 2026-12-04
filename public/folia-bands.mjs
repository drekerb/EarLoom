// Adapted from Folia usePlaybackVisualizerBridge.ts, AGPL-3.0.
// Original: chthollyphile/folia-major @ a8199f85c0e812e76b7f51d5b0d64dfce6eca242.
// Use actual sample rate/bin width instead of assuming 21.5 Hz; reuse the analyser buffer.
export function foliaBands(data,sampleRate,fftSize){const hz=sampleRate/fftSize;const energy=(low,high)=>{const from=Math.max(0,Math.floor(low/hz)),to=Math.min(data.length-1,Math.floor(high/hz));let sum=0;for(let i=from;i<=to;i++)sum+=data[i];return to>=from?sum/(to-from+1)/255:0;};const bass=energy(20,150),lowMid=energy(150,400),mid=energy(400,1200),vocal=energy(1000,3500),treble=energy(3500,12000);return {foliaPower:((bass+lowMid)/2)**3,foliaBass:bass**1.8,foliaLowMid:lowMid**2,foliaMid:mid**2,foliaVocal:vocal**1.5,foliaTreble:treble**2};}
