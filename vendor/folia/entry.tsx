import React, { Suspense, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { motionValue } from 'framer-motion';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as defaults from './upstream-src/types';
import { DEFAULT_HANABI_TUNING } from './upstream-0.7.27/components/visualizer/hanabi/types';
import { DEFAULT_MACHI_TUNING } from './upstream-0.7.27/components/visualizer/machi/types';
import { DEFAULT_NEBBIA_TUNING } from './upstream-0.7.27/components/visualizer/nebbia/types';
import { DEFAULT_METAPHOR_TUNING } from './upstream-0.7.27/components/visualizer/metaphor/types';
import { toFoliaLines } from './timing';
import {focusTuning} from './focus-tuning.mjs';
import {sharedRasterBytes} from './shared-raster-cache.mjs';
import { hasArtwork, artworkUrl } from '../../public/track-art.mjs';
import FocusBackground from './focus-backgrounds';
const StableFocusBackground=React.memo(FocusBackground);
const EMPTY_TUNING=Object.freeze({});
import { setGlowBlurQuantized } from './upstream-src/utils/glowBlurQuantize';
import { updateFocusRuntime, destroyFocusRuntime } from './host/runtime';

// Only the selected Folia renderer's chunk is loaded.
const pixiMode=async(loader)=>{await import('pixi.js/unsafe-eval');return loader();};
const modes = {
 cadenza: React.lazy(() => import('./upstream-src/components/visualizer/cadenza/VisualizerCadenza')),
 cappella: React.lazy(() => import('./upstream-src/components/visualizer/cappella/VisualizerCappella')),
 claddagh: React.lazy(() => import('./upstream-src/components/visualizer/claddagh/VisualizerCladdagh')),
 classic: React.lazy(() => import('./upstream-src/components/visualizer/classic/Visualizer')),
 diorama: React.lazy(() => import('./upstream-src/components/visualizer/diorama/VisualizerDiorama')),
 fume: React.lazy(() => import('./upstream-src/components/visualizer/fume/VisualizerFume')),
 hanabi: React.lazy(() => pixiMode(()=>import('./upstream-0.7.27/components/visualizer/hanabi/VisualizerHanabi'))),
 lumiere: React.lazy(() => pixiMode(()=>import('./upstream-src/components/visualizer/lumiere/VisualizerLumiere'))),
 machi: React.lazy(() => import('./upstream-0.7.27/components/visualizer/machi/VisualizerMachi')),
 metaphor: React.lazy(() => import('./upstream-0.7.27/components/visualizer/metaphor/VisualizerMetaphor')),
 monet: React.lazy(() => import('./upstream-src/components/visualizer/monet/VisualizerMonet')),
 nebbia: React.lazy(() => import('./upstream-0.7.27/components/visualizer/nebbia/VisualizerNebbia')),
 partita: React.lazy(() => import('./upstream-src/components/visualizer/partita/VisualizerPartita')),
 pendolo: React.lazy(() => import('./upstream-src/components/visualizer/pendolo/VisualizerPendolo')),
 sonnet: React.lazy(() => pixiMode(()=>import('./upstream-src/components/visualizer/sonnet/VisualizerSonnet'))),
 still: React.lazy(() => import('./upstream-src/components/visualizer/still/VisualizerStill')),
 tempera: React.lazy(() => pixiMode(()=>import('./upstream-src/components/visualizer/tempera/VisualizerTempera'))),
 tilt: React.lazy(() => import('./upstream-src/components/visualizer/tilt/VisualizerTilt')),
};
const families = {system:'Segoe UI',yahei:'Microsoft YaHei',serif:'SimSun',mono:'Consolas'};
const legacyModes={word:'cadenza'};
const legacyBackgrounds={both:'latent',mesh:'latent',dithering:'latent',solid:'sora',cover:'url'};
const fontThemes={system:'sans',yahei:'sans',serif:'serif',mono:'mono'};
const newDefaults={hanabi:DEFAULT_HANABI_TUNING,machi:DEFAULT_MACHI_TUNING,nebbia:DEFAULT_NEBBIA_TUNING,metaphor:DEFAULT_METAPHOR_TUNING};
const resources = {zh:{translation:{ui:{keepPlaying:'旋律在继续',backToHome:'返回大厅',instrumental:'间奏',waitingForMusic:'等待音乐'},errors:{noLyrics:'暂无歌词'}}}};
i18next.use(initReactI18next).init({lng:'zh',fallbackLng:'zh',resources,interpolation:{escapeValue:false},initImmediate:false});

class RenderBoundary extends React.Component<any,{error:string}> {
 state={error:''};
 static getDerivedStateFromError(error){return {error:error?.message||String(error)};}
 componentDidCatch(error){console.error('Focus renderer failed',error);}
 render(){return this.state.error?<div className="focus-render-error" role="alert">此样式暂时无法绘制，请切换其他样式。<small>{this.state.error}</small></div>:this.props.children;}
}

export function createFoliaFocus(host){
 setGlowBlurQuantized(true);
 const mount=document.createElement('div');mount.className='folia-focus-root';host.prepend(mount);host.classList.add('folia-source');
 const root=createRoot(mount),clock=motionValue(0),power=motionValue(0),bands:any=Object.fromEntries(['bass','lowMid','mid','vocal','treble'].map(k=>[k,motionValue(0)]));
 bands.spectrum=motionValue(new Uint8Array(0));
 let lastKey='',disposed=false,paletteVersion=0,lastDiagnostic=0,lastOptions=null,optionsKey='',lyricsVersion=0;
 const cache=new WeakMap();
 let theme:any={backgroundColor:'#182427',primaryColor:'#f6f3ee',secondaryColor:'#a5c9b7',accentColor:'#f7dce3',wordColors:[],animationIntensity:'normal',fontStyle:'sans',lyricsIcons:['Sparkles','Music2','Star','Moon','Heart'],geometricStyle:'mixed'};
 function converted(state){const cached=cache.get(state.lyrics);if(cached?.duration===state.duration)return cached.lines;const lines=toFoliaLines(state.lyrics,state.duration);cache.set(state.lyrics,{duration:state.duration,lines});lyricsVersion++;return lines;}
 function Frame({state,index,lines,options}){
  const mode=legacyModes[options.lyrics]||options.lyrics||'classic',Renderer=modes[mode]||modes.classic;
  const background=legacyBackgrounds[options.background]||options.background||'latent',cover=hasArtwork(state.track)?artworkUrl(state.track):null;
  const daylight=options.daylight===true&&options.desktopThrough!==true;
  const tunedTheme=useMemo(()=>({...theme,...(daylight?{primaryColor:'#1c1917'}:{}),fontFamily:families[options.fontFamily]||options.fontFamily||'Segoe UI',fontStyle:fontThemes[options.fontFamily]||'sans',fontWeight:options.fontWeight||700}),[theme,daylight,options.fontFamily,options.fontWeight]);
  const backgroundKey=JSON.stringify(options.backgroundTuning?.[background]||EMPTY_TUNING);
  const backgroundTuning=useMemo(()=>JSON.parse(backgroundKey),[backgroundKey]);
  const tuningKey=JSON.stringify(options.tuning||EMPTY_TUNING);
  const tuningProps=useMemo(()=>{const result:any={};for(const key of Object.keys(modes)){const base=newDefaults[key]||defaults['DEFAULT_'+key.toUpperCase()+'_TUNING'];if(base)result[key+'Tuning']=focusTuning(base,options.tuning?.[key],options.light!==false);}return result;},[tuningKey,options.light]);
  const transparent=options.desktopThrough===true;
  const showsBackground=!transparent&&mode!=='still'&&mode!=='machi'&&mode!=='metaphor'&&(mode!=='nebbia'||tuningProps.nebbiaTuning.behind==='backdrop');
  const subtitleMode=options.subtitleContentMode||'both';
  const shared:any={currentTime:clock,currentLineIndex:index,lines,theme:tunedTheme,subtitleTheme:tunedTheme,audioPower:power,audioBands:bands,showText:!lines[index]?.instrumental,seed:String(state.track?.id||'focus'),songTitle:state.track?.title||'',songArtist:state.track?.artist||'',songAlbum:state.track?.album||'',coverUrl:cover,duration:state.duration,paused:state.paused,staticMode:!options.motion,backgroundStaticMode:!options.motion,lyricsFontScale:(options.fontSize||64)/64,subtitleFontScale:(options.subtitleSize||20)/20,subtitleOverlayOpacity:options.subtitleOpacity??.7,subtitleOverlayBackground:options.subtitleBackground??true,subtitleUpcomingLyricsBlur:options.subtitleBlur??false,showSubtitleTranslation:subtitleMode!=='none',subtitleContentMode:subtitleMode,hideTranslationSubtitle:subtitleMode==='none'&&!options.showUpcoming,isPlayerChromeHidden:true,isPreviewMode:false,onLyricLineSeek:time=>window.parent.postMessage({type:'minelink-focus-seek',time},location.origin)};
  Object.assign(shared,tuningProps);
  if(transparent){
   shared.background={mode:background,transparent:true};
   if(mode==='hanabi')shared.hanabiTuning={...shared.hanabiTuning,sky:0};
  }
  shared.temperaLayerImageAssets=options.assets||[];shared.monetPortraitImage=options.assets?.find(a=>a.id===options.portraitImageId);shared.cappellaCustomAvatarImages=options.assets||[];shared.onMonetTuningChange=patch=>window.parent.postMessage({type:'minelink-focus-tuning',mode:'monet',patch},location.origin);
  return <>
   <RenderBoundary key={'background:'+background}><Suspense fallback={null}>
   {showsBackground?<StableFocusBackground mode={background} theme={tunedTheme} coverUrl={cover} audioPower={power} audioBands={bands} seed={shared.seed} staticMode={!options.motion} paused={state.paused} isDaylight={daylight} tuning={backgroundTuning} customImage={options.assets?.find(a=>a.id===options.backgroundImageId)} urlItems={options.urlItems} urlSelectedId={options.urlSelectedId}/>:null}
   </Suspense></RenderBoundary>
   <RenderBoundary key={mode}><Suspense fallback={<div className="focus-render-loading" aria-label="正在加载歌词样式"/>}>
   <div className={'folia-original-mode '+(!options.light?'folia-no-glow':'')} data-mode={mode} data-instrumental={lines[index]?.instrumental?'true':undefined} style={{letterSpacing:(options.letterSpacing||0)+'em',lineHeight:options.lineHeight||1.3,visibility:lines[index]?.instrumental?'hidden':undefined}}><Renderer {...shared}/></div>
  </Suspense></RenderBoundary></>;
 }
 return {
  setPalette(colors){if(!colors?.length)return;const color=c=>'#'+c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');theme={...theme,backgroundColor:color(colors[1]),secondaryColor:color(colors[0]),accentColor:color(colors[2])};paletteVersion++;},
  draw({state,options={motion:true,light:true},folia={},lyricHold=null}){
   if(disposed||!state)return;
   const playbackTime=state.time+(state.lyricOffset||0);
   const lyricTime=lyricHold&&playbackTime>lyricHold.time?lyricHold.time+.00001:lyricHold?.time??playbackTime;
   clock.set(lyricTime);
   power.set((folia.power||0)*255);
   for(const key of ['bass','lowMid','mid','vocal','treble'])bands[key].set((folia[key]||0)*255);
   updateFocusRuntime({state,options,folia});
   const lines=converted(state);
   const index=lyricHold?.index??lines.findLastIndex(line=>line.startTime<=lyricTime);
   if(performance.now()-lastDiagnostic>500){lastDiagnostic=performance.now();mount.dataset.audioPower=String(folia.power||0);mount.dataset.lineCount=String(lines.length);mount.dataset.clock=String(lyricTime);mount.dataset.audioBass=String(folia.bass||0);mount.dataset.glyphBytes=String(sharedRasterBytes());}
   if(options!==lastOptions){lastOptions=options;optionsKey=JSON.stringify(options);mount.classList.toggle('folia-hide-upcoming',!options.showUpcoming);}
   const key=[state.track?.id,index,state.paused,optionsKey,lyricsVersion,lines.length,paletteVersion].join(':');
   if(key!==lastKey){lastKey=key;mount.dataset.lyrics=legacyModes[options.lyrics]||options.lyrics||'classic';mount.dataset.background=options.background||'latent';root.render(<Frame key={String(state.track?.id||'empty')} state={state} index={index} lines={lines} options={options}/>);}
  },
  destroy(){if(disposed)return;disposed=true;root.unmount();clock.destroy();power.destroy();Object.values(bands).forEach((v:any)=>v.destroy());destroyFocusRuntime();mount.remove();host.classList.remove('folia-source');}
 };
}
