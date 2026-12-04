import React, { useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { motionValue } from 'framer-motion';
import FloatingPlayerControls from '../upstream-src/components/FloatingPlayerControls';
import { PlayerState } from '../upstream-src/types';
import { playerBottomBarLiveOffset } from '../upstream-src/stores/motionSignals';
import { usePlayerBottomBarLayoutStore } from '../upstream-src/stores/usePlayerBottomBarLayoutStore';
import { usePlayerChromeSettingsStore } from './chrome-store';
import { clampPlayerBottomBarOffset } from '../upstream-src/utils/playerBottomBarLayout';
import { Tabs } from '../upstream-src/components/modal/settings/kit/Tabs';
import { PictureGrid } from '../upstream-src/components/modal/settings/kit/PictureGrid';
import { Row } from '../upstream-src/components/modal/settings/kit/Row';
import { Button } from '../upstream-src/components/modal/settings/kit/Button';
import { Slider } from '../upstream-src/components/modal/settings/kit/Slider';
import { Toggle } from '../upstream-src/components/modal/settings/kit/Toggle';
import { settingsTokens } from '../upstream-src/components/modal/settings/kit/kitTheme';
import zh from '../upstream-src/i18n/locales/zh-CN';

const i18n=createInstance();
void i18n.init({lng:'zh-CN',fallbackLng:'zh-CN',resources:{'zh-CN':{translation:zh}},interpolation:{escapeValue:false},initImmediate:false});
const slots={mode:'loop',timeline:'lyrics-timeline',favorite:'like',volume:'volume',queue:'queue'} as const;
const wrap=(element:React.ReactNode)=><I18nextProvider i18n={i18n}>{element}</I18nextProvider>;

type Snapshot={
 id:string; title:string; paused:boolean; duration:number; time:number; lyricOffset:number;
 lyrics:{time:number;text:string}[]; mode:string; favorite:boolean; hidden:boolean;
 primary:keyof typeof slots; secondary:keyof typeof slots;
};
type Actions={play:()=>void; previous:()=>void; next:()=>void; cycle:()=>void; favorite:()=>void;
 queue:()=>void; volume:()=>void; seek:(time:number)=>void; offset:(px:number)=>void; timeline:(open:boolean)=>void;};
export function mountFocusChrome(host:HTMLElement,actions:Actions){
 const root=createRoot(host);
 const current=motionValue(0),lyricClock=motionValue(0);
 let prior:Snapshot|undefined,lines:any=null;
 const trackNav={onPrev:actions.previous,onNext:actions.next,canPrev:true,canNext:true,
  prevTitle:null,nextTitle:null,prevLabel:'上一首',nextLabel:'下一首'};
 const invoke=(id:string)=>{if(id==='queue')actions.queue();if(id==='playback-volume')actions.volume();};
 const layout=usePlayerBottomBarLayoutStore;
 return {
  update(snapshot:Snapshot){
   current.set(snapshot.time);lyricClock.set(snapshot.time+snapshot.lyricOffset);
   if(prior?.lyrics!==snapshot.lyrics||prior.duration!==snapshot.duration){
    lines=snapshot.lyrics.length?{lines:snapshot.lyrics.map((line,index)=>({
     startTime:line.time,endTime:snapshot.lyrics[index+1]?.time||snapshot.duration,fullText:line.text,
    }))}:null;
   }
   const before=prior;prior=snapshot;
   if(before&&Object.keys(snapshot).every(key=>key==='time'||key==='lyricOffset'||before[key]===snapshot[key]))return;
   root.render(wrap(<FloatingPlayerControls currentSong={{name:snapshot.title}} trackNavigation={{...trackNav,currentTrackKey:snapshot.id}}
    playerState={snapshot.paused?PlayerState.PAUSED:PlayerState.PLAYING}
    currentView="player" currentTime={current} lyricCurrentTime={lyricClock} duration={snapshot.duration}
    audioSrc={snapshot.id?'/':null} lyrics={lines} canTogglePlay={!!snapshot.id}
    isDaylight={false} isHidden={snapshot.hidden}
    expandWhenPaused={false} capsuleHoverOnly
    primaryColor="#f4f4f5" secondaryColor="#e4e4e7" onNavigateToPlayer={()=>{}}
    onSeek={actions.seek} onTogglePlay={actions.play} onToggleLoop={actions.cycle}
    onCommitBottomBarOffset={actions.offset} onTimelineVisibilityChange={actions.timeline}
    loopMode={snapshot.mode==='single'?'one':snapshot.mode==='random'?'all':'off'}
    slotPrimary={slots[snapshot.primary]} slotSecondary={slots[snapshot.secondary]}
    slotContext={{onShuffle:actions.cycle,canShuffle:true,onLike:actions.favorite,isLiked:snapshot.favorite,
     likeDisabled:!snapshot.id,invokeCommandById:invoke,canInvokeCommandById:id=>id==='queue'||id==='playback-volume'}}/>));
  },
  updateOffset(offset:number){
   if(layout.getState().isPositioning)return;
   const actual=clampPlayerBottomBarOffset(offset,window.innerHeight);
   usePlayerChromeSettingsStore.setState({playerBottomBarOffset:actual});
   playerBottomBarLiveOffset.set(actual);
   return actual;
  },
  cancelPosition(){layout.getState().cancelPositioning();},
  position(){layout.getState().startPositioning();},
  get positioning(){return layout.getState().isPositioning;},
  destroy(){layout.getState().cancelPositioning();root.unmount();current.destroy();lyricClock.destroy();},
 };
}

type Choice={value:string;label:string};
type Card={id:string;label:string;glyph?:string};
type Setting={key:string;label:string;type:string;value:any;min?:number;max?:number;step?:number;values?:Choice[]};
type StyleModel={
 tab:string; daylight:boolean; tabs:{id:string;label:string}[]; cards:Card[]; value:string; fields:Setting[]; bar:Setting[];
 onTab:(id:string)=>void; onPick:(id:string)=>void; onReset:()=>void;
 onField:(key:string,value:any)=>void; onBar:(key:string,value:any)=>void; onPosition:()=>void;
};
function Field({field,change}:{field:Setting;change:(key:string,value:any)=>void}){
 const {key,label,value,type}=field;
 const commit=next=>change(key,next);
 let control;
 if(type==='boolean'||type==='toggle')control=<Toggle checked={Boolean(value)} onChange={commit}/>;
 else if(type==='select')control=<select aria-label={label} value={String(value)} onChange={event=>commit(event.currentTarget.value)}>
  {field.values?.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
 </select>;
 else if(type==='range')control=<Slider stacked value={Number(value)} min={field.min} max={field.max} step={field.step} onChange={commit}
  format={v=>Number(v.toFixed(2)).toString()}/>;
 else if(type==='color')control=<input aria-label={label} type="color" value={value} onChange={event=>commit(event.currentTarget.value)}/>;
 else control=<input aria-label={label} value={value??''} maxLength={2048} onChange={event=>commit(event.currentTarget.value)}/>;
 return <div data-focus-setting={key}><Row label={label}>{control}</Row></div>;
}
function StyleSettings({model}:{model:StyleModel}){
 const {tab,cards,value,fields,bar}=model;
 const picture=useCallback((id,state)=>{
  const glyph=cards.find(card=>card.id===id)?.glyph;
  return <>
   {state.visible&&id!=='url'&&<img src={'/folia-full/thumbnails/'+tab+'-'+id+'.webp'} alt="" loading="lazy" decoding="async"/>}
   {glyph&&<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" dangerouslySetInnerHTML={{__html:glyph}}/>}
  </>;
 },[cards,tab]);
 return <section className="folia-style-settings" style={{...settingsTokens(model.daylight),'--text-primary':model.daylight?'#1c1917':'#f4f4f5'} as React.CSSProperties}>
  <Tabs tabs={model.tabs} activeId={tab} onSelect={model.onTab} label="专注画面设置"
   action={<Button variant="quiet" onClick={model.onReset}>恢复默认</Button>}/>
  {cards.length>0&&<PictureGrid key={tab} label={tab==='background'?'背景':'歌词动画'} columns={3} maxHeight={284}
    options={cards.map(card=>({value:card.id,label:card.label}))} value={value} onChange={model.onPick} picture={picture}/>}
  <div className="folia-setting-fields">{fields.map(field=><Field key={field.key} field={field} change={model.onField}/>)}</div>
  <details key="playback"><summary>播放条与快捷按钮</summary>
   <div className="folia-setting-fields">{bar.map(field=><Field key={field.key} field={field} change={model.onBar}/>)}</div>
   <Button onClick={model.onPosition}>拖动播放条位置</Button>
  </details>
 </section>;
}
export function mountFocusStyle(host:HTMLElement){
 const root=createRoot(host);
 return {update(model:StyleModel){root.render(wrap(<StyleSettings model={model}/>));},destroy(){root.unmount();}};
}

export {mountFocusPanel} from './focus-panel';
