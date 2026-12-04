import React, { useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ChevronLeft, ChevronRight, Disc, FileAudio, FileText, Heart, ListMusic, Moon, Music2, Repeat, SlidersHorizontal, Sparkles, Sun, Volume2, VolumeX } from 'lucide-react';
import PanelShell from '../upstream-src/components/panelTab/shell/PanelShell';
import PanelHandle from '../upstream-src/components/panelTab/shell/PanelHandle';
import TabDock from '../upstream-src/components/panelTab/shell/TabDock';
import { Segments } from '../upstream-src/components/panelTab/shell/Segments';
import QuickTile from '../upstream-src/components/panelTab/controls/QuickTile';
import { Row } from '../upstream-src/components/modal/settings/kit/Row';
import { Button } from '../upstream-src/components/modal/settings/kit/Button';
import { Slider } from '../upstream-src/components/modal/settings/kit/Slider';
import { Toggle } from '../upstream-src/components/modal/settings/kit/Toggle';
import { DAYLIGHT_THEME, DEFAULT_THEME } from '../upstream-src/services/baseThemes';

const tabs=[
 {id:'cover',label:'封面',icon:Disc},
 {id:'lyrics',label:'歌词',icon:FileText},
 {id:'controls',label:'控制',icon:SlidersHorizontal},
 {id:'queue',label:'播放列表',icon:ListMusic},
 {id:'audio',label:'音质',icon:FileAudio},
] as const;

type Tab=(typeof tabs)[number]['id'];
type ThemeSource='default'|'ai'|'custom';
type PanelModel={
 open:boolean; hidden:boolean; tab:Tab; title:string; artist:string; cover:string; liked:boolean;
 volume:number; muted:boolean; mode:string; motion:boolean; glow:boolean; transparent:boolean;
 lyrics:string; background:string; quality:string; daylight:boolean; source:ThemeSource; color:string; secondary:string;
};
type PanelActions={
 toggle:()=>void; tab:(tab:Tab)=>void; favorite:()=>void; volume:(value:number)=>void; mute:()=>void;
 cycle:()=>void; motion:(value:boolean)=>void; glow:(value:boolean)=>void; transparent:(value:boolean)=>void;
 changeStyle:(kind:'lyrics'|'background',direction:number)=>void; openStyles:(kind:'lyrics'|'background')=>void;
 source:(source:ThemeSource)=>void; daylight:(value:boolean)=>void; generate:()=>void; editTheme:()=>void; audio:()=>void;
};
type Slots={appearance:HTMLElement; theme:HTMLElement; queue:HTMLElement; audio:HTMLElement};

function DomSlot({node}:{node:HTMLElement}){
 const slot=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const parent=slot.current;
  parent?.append(node);
  return()=>{if(node.parentElement===parent)node.remove();};
 },[node]);
 return <div ref={slot}/>;
}

function StyleRow({kind,label,value,actions}:{kind:'lyrics'|'background';label:string;value:string;actions:PanelActions}){
 return <div className="ml-focus-style-row">
  <button type="button" aria-label={'上一种'+label} onClick={()=>actions.changeStyle(kind,-1)}><ChevronLeft size={16}/></button>
  <button type="button" className="ml-focus-style-choice" onClick={()=>actions.openStyles(kind)}>
   {kind==='lyrics'?<FileText size={18}/>:<Activity size={18}/>}
   <span><small>{label}</small><strong>{value}</strong></span>
  </button>
  <button type="button" aria-label={'下一种'+label} onClick={()=>actions.changeStyle(kind,1)}><ChevronRight size={16}/></button>
 </div>;
}

function FocusPanel({model:m,actions:a,slots}:{model:PanelModel;actions:PanelActions;slots:Slots}){
 if(m.hidden)return null;
 const theme={...(m.daylight?DAYLIGHT_THEME:DEFAULT_THEME),accentColor:m.color,secondaryColor:m.secondary};
 const header=<div className="ml-focus-song">
  <div className="ml-focus-song-row">
   <div className="ml-focus-cover">{m.cover?<img src={m.cover} alt=""/>:<Music2 size={19}/>}</div>
   <div className="ml-focus-song-copy"><strong>{m.title}</strong><small>{m.artist}</small></div>
   <button type="button" className="ml-focus-heart" aria-label="喜欢当前歌曲" aria-pressed={m.liked} onClick={a.favorite}>
    <Heart size={17} fill={m.liked?'currentColor':'none'}/>
   </button>
  </div>
  {m.tab==='cover'&&m.cover&&<img className="ml-focus-cover-expanded" src={m.cover} alt="当前歌曲封面"/>}
 </div>;
 return <PanelShell isOpen={m.open} hasHandle isCover={m.tab==='cover'} tabKey={m.tab} theme={theme} isDaylight={m.daylight}
  header={header} dock={<TabDock tabs={tabs} currentTab={m.tab} onTabChange={a.tab}/>}
  handle={<PanelHandle isOpen={m.open} onToggle={a.toggle} theme={theme} isDaylight={m.daylight}
   showOpenPanelCloseButton isPanelGuideHotspotActive={false} hideToggleButton={false} isCommandPaletteOpen={false}/>}>
  <div className="ml-focus-panel-content">
   {m.tab==='controls'&&<>
    <div className="ml-focus-volume">
     <button type="button" aria-label={m.muted?'取消静音':'静音'} onClick={a.mute}>{m.muted?<VolumeX size={17}/>:<Volume2 size={17}/>}</button>
     <Row label="音量"><Slider min={0} max={100} value={m.volume} format={v=>v+'%'} onChange={a.volume}/></Row>
    </div>
    <div className="ml-focus-quick">
     <QuickTile kind="open" icon={<Repeat size={16}/>} label={m.mode} lit={false} onClick={a.cycle}/>
     <QuickTile kind="toggle" icon={<Activity size={16}/>} label="音乐律动" lit={m.motion} onClick={()=>a.motion(!m.motion)}/>
     <QuickTile kind="open" icon={<SlidersHorizontal size={16}/>} label="音频设置" lit={false} onClick={()=>a.tab('audio')}/>
    </div>
    <div className="ml-focus-appearance-quick">
     <StyleRow kind="lyrics" label="歌词样式" value={m.lyrics} actions={a}/>
     <StyleRow kind="background" label="背景类型" value={m.background} actions={a}/>
     <Row label="播放页透明背景"><Toggle checked={m.transparent} onChange={a.transparent}/></Row>
    </div>
    <Segments value={m.source} fill options={[{value:'default',label:'默认'},{value:'ai',label:'AI 主题'},{value:'custom',label:'自定义'}]} onChange={a.source}/>
    <div className="ml-focus-theme-tools">
     <Segments value={m.daylight?'light':'dark'} options={[{value:'light',label:'浅色',icon:<Sun size={14}/>,iconOnly:true},{value:'dark',label:'深色',icon:<Moon size={14}/>,iconOnly:true}]} onChange={value=>a.daylight(value==='light')}/>
     <Button onClick={a.generate}><Sparkles size={14}/>生成 AI 主题</Button>
     <Button onClick={a.editTheme}>快速编辑</Button>
    </div>
    <DomSlot node={slots.theme}/>
   </>}
   {m.tab==='lyrics'&&<>
    <Row label="文字光晕"><Toggle checked={m.glow} onChange={a.glow}/></Row>
    <DomSlot node={slots.appearance}/>
   </>}
   {m.tab==='queue'&&<DomSlot node={slots.queue}/>}
   {m.tab==='audio'&&<>
    <Row label="当前音源"><strong>{m.quality}</strong></Row>
    <Button onClick={a.audio}>打开音频偏好设置</Button>
    <DomSlot node={slots.audio}/>
   </>}
  </div>
 </PanelShell>;
}

export function mountFocusPanel(host:HTMLElement,actions:PanelActions,slots:Slots){
 const root=createRoot(host);
 let previous:PanelModel|undefined;
 return {
  update(model:PanelModel){
   if(previous&&Object.keys(model).every(key=>previous[key]===model[key]))return;
   previous=model;
   root.render(<FocusPanel model={model} actions={actions} slots={slots}/>);
  },
  destroy(){root.unmount();},
 };
}