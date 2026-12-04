import {motionValue} from 'framer-motion';
export const currentTime=motionValue(0),lyricCurrentTime=motionValue(0),audioPower=motionValue(0),beatImpact=motionValue(0),downbeatImpact=motionValue(0);
export const bass=motionValue(0),lowMid=motionValue(0),mid=motionValue(0),vocal=motionValue(0),treble=motionValue(0),spectrum=motionValue(new Uint8Array(0));
export const audioBands={bass,lowMid,mid,vocal,treble,spectrum};
export const playerBottomBarLiveOffset=motionValue(0),handoffProgress=motionValue(0),handoffLyricCurrentTime=motionValue(0);
const runtimeDefaults={smartBeat:{enabled:false},lyricRenderQuality:{scale:1,antialias:'auto'},visualizerFrameRate:'auto'};
let settings:any=runtimeDefaults;
export function updateFocusRuntime({state,options,folia}){currentTime.set(state.time);lyricCurrentTime.set(state.time+(state.lyricOffset||0));audioPower.set((folia.power||0)*255);for(const [key,mv] of Object.entries(audioBands))if(key!=='spectrum')(mv as any).set((folia[key]||0)*255);settings={...options,...runtimeDefaults};beatImpact.set(0);downbeatImpact.set(0);}
export function destroyFocusRuntime(){for(const mv of [currentTime,lyricCurrentTime,audioPower,beatImpact,downbeatImpact,bass,lowMid,mid,vocal,treble,spectrum,playerBottomBarLiveOffset,handoffProgress,handoffLyricCurrentTime])mv.destroy();}
export function useVisualizerSettingsStore(selector){return selector(settings);}
useVisualizerSettingsStore.getState=()=>settings;
export const useReducedMotionFor=()=>false;
export const usePlayerSubtitleBottomPx=()=>112;
export const getFocusSettings=()=>settings;
