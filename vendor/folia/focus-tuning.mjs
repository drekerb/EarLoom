// Master text glow affects text effects, never the layout or unrelated background lighting.
export function focusTuning(base,custom={},light=true){
 const result={...base,...custom};
 if(!light){for(const key of ['textBloom','glowIntensity'])if(key in result)result[key]=0;for(const key of ['enableLineGlow','glowEnabled'])if(key in result)result[key]=false;}
 return result;
}
