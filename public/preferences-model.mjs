export const defaultBindings={'toggle':'Control+Alt+P','previous':'Control+Alt+Left','next':'Control+Alt+Right','volume-up':'Control+Alt+Up','volume-down':'Control+Alt+Down','desktop-lyrics':'Control+Alt+D','lyrics-lock':'Control+Alt+E','download':'Control+Alt+X','favorite':'Control+Alt+L','seek-back':'Control+Shift+Left','seek-forward':'Control+Shift+Right'};
export const defaultLocalBindings={toggle:'Space',previous:'Control+Left',next:'Control+Right','volume-up':'Up','volume-down':'Down','seek-back':'Left','seek-forward':'Right','desktop-lyrics':'Control+D','lyrics-lock':'','download':'','favorite':'Control+L',search:'Control+F'};
export const defaults={general:{showInterfaceNotes:true,startupFullscreenPreview:false,autoPlayOnLaunch:false,noRepeat:false,systemMediaControls:true,inactiveDepth:false,focusTitleCard:true},taskbarLyrics:{panelStyle:'custom',panelAccent:'#f2e0a6',panelBackground:'#282116',enabled:false,controlPanel:true,panelTrigger:'click',panelCover:true,panelLyrics:false,autoHide:true,hidePaused:false,presentation:'embedded',floatingTop:false,floatingLayer:'window',floatingClickThrough:false,gameClickThrough:true,verticalOffset:16,embeddedOffset:0,embeddedY:0,progressLine:true,autoFit:true,monitor:'primary',theme:'transparent',position:'left',align:'left',coverPosition:'left',tint:.65,radius:6,width:320,offset:0,opacity:1,showCover:true,showTitle:false,showNext:false,showTranslation:false,singleLine:false,wordScanning:true,noLyricText:'track',transition:true,spectrum:'off',scroll:true,shadow:true,coverSize:32,coverGap:8,coverRadius:6,lyricOffset:0,font:'Microsoft YaHei UI',size:16,weight:400,sung:'#3478c8',unsung:'#788599'},windowLyrics:{enabled:true,effect:'word',font:'Microsoft YaHei UI',size:32,weight:600,followTheme:true,sung:'#3478c8',unsung:'#788599'},desktopLyrics:{style:'panel',lines:2,font:'Microsoft YaHei UI',size:24,weight:600,sung:'#58b7ff',unsung:'#cbd7e3',opacity:.95,jump:false,locked:false,taskbar:false},hotkeys:{enabled:true,media:false,notify:false,bindings:defaultBindings},localKeys:{enabled:true,bindings:defaultLocalBindings},audio:{device:'default',neteaseQuality:'standard',fade:true,fadeIn:300,fadeOut:300,eq:[0,0,0,0,0]},visual:{quality:'balanced',roamingGlass:'white',back:'sleeve',inactive:'auto',minimized:'auto',stageSpectrum:'bars',stageSpectrumGain:1},network:{timeout:15,retries:1}};
// Factory values never inherit an account's saved customizations.
function freezeFactory(value){for(const child of Object.values(value))if(child&&typeof child==='object')freezeFactory(child);return Object.freeze(value);}
freezeFactory(defaults);
const actionNames={toggle:'播放 / 暂停',previous:'上一首',next:'下一首','volume-up':'增大音量','volume-down':'减小音量','desktop-lyrics':'桌面歌词','lyrics-lock':'锁定歌词',download:'下载当前歌曲',favorite:'收藏当前歌曲','seek-back':'快退','seek-forward':'快进',search:'搜索歌曲'};
function invalidShortcut(message){throw Object.assign(new Error(message),{status:400});}
export function eventAccelerator(event){
 if(event.metaKey)invalidShortcut('暂不支持 Windows 键组合，请使用 Ctrl、Alt 或 Shift');
 if(['Control','Alt','Shift','Meta'].includes(event.key)||event.isComposing)return null;
 const aliases={ArrowLeft:'Left',ArrowRight:'Right',ArrowUp:'Up',ArrowDown:'Down',' ':'Space',Spacebar:'Space',Enter:'Enter',Home:'Home',End:'End',PageUp:'PageUp',PageDown:'PageDown',Insert:'Insert',Tab:'Tab','+':'Plus','-':'Minus',',':',','.':'.','/':'/',';':';',"'":"'",'[':'[',']':']','\\':'\\','`':'`','=':'='};
 const physical=/^Key[A-Z]$/.test(event.code||'')?event.code.slice(3):/^Digit[0-9]$/.test(event.code||'')?event.code.slice(5):null;
 const key=aliases[event.key]||physical||String(event.key||'').toUpperCase();
 return [event.ctrlKey?'Control':null,event.altKey?'Alt':null,event.shiftKey?'Shift':null,key].filter(Boolean).join('+');
}
export function validateShortcut(value,section){
 if(value==='')return;
 if(typeof value!=='string')invalidShortcut('快捷键格式无效');
 const parts=value.split('+'),key=parts.pop();
 const keys=/^(?:[A-Z0-9]|Space|Left|Right|Up|Down|Home|End|PageUp|PageDown|Insert|Enter|Tab|Plus|Minus|F(?:[1-9]|1[0-9]|2[0-4])|[,./;'\[\]\\`=])$/;
 if(!keys.test(key)||parts.some(v=>!['Control','Alt','Shift'].includes(v))||new Set(parts).size!==parts.length)invalidShortcut('暂不支持这个按键，请使用字母、数字、方向键或 F1–F24 等常用按键');
 if(section==='hotkeys'&&!parts.length&&!/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key))invalidShortcut('全局快捷键请加上 Ctrl、Alt 或 Shift；功能键 F1–F24 可以单独使用');
 if(value==='Alt+F4'||value==='Control+Alt+Delete')invalidShortcut('这个组合由系统保留，请选择其他快捷键');
}
const enumValue=(v,values,fallback)=>values.includes(v)?v:fallback;
const number=(v,min,max,fallback)=>Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):fallback;
const color=(v,fallback)=>/^#[\da-f]{6}$/i.test(v||'')?v:fallback;
export function cleanPreferences(input={}){const result=structuredClone(defaults);for(const section of Object.keys(result)){const source=input[section]||{},target=result[section];for(const key of Object.keys(target))if(typeof target[key]==='boolean'&&typeof source[key]==='boolean')target[key]=source[key];}
 for(const section of ['windowLyrics','desktopLyrics','taskbarLyrics']){const s=input[section]||{},t=result[section];t.font=typeof s.font==='string'&&s.font.trim()&&s.font.length<=160&&!/[\x00-\x1f\x7f]/.test(s.font)?s.font.trim():t.font;t.size=number(s.size,section==='taskbarLyrics'?10:16,section==='windowLyrics'?96:64,t.size);t.weight=number(s.weight,400,800,t.weight);t.sung=color(s.sung,t.sung);t.unsung=color(s.unsung,t.unsung);}
 result.desktopLyrics.style=enumValue(input.desktopLyrics?.style,['panel','transparent','glass-text'],'panel');
 result.windowLyrics.effect=enumValue(input.windowLyrics?.effect,['word','jump','particles','line'],'word');result.desktopLyrics.lines=number(input.desktopLyrics?.lines,1,2,2);result.desktopLyrics.opacity=number(input.desktopLyrics?.opacity,.2,1,.95);
 const task=result.taskbarLyrics,raw=input.taskbarLyrics||{};task.panelStyle=enumValue(raw.panelStyle,['custom','apple','theme'],'custom');task.panelAccent=color(input.taskbarLyrics?.panelAccent,defaults.taskbarLyrics.panelAccent);task.panelBackground=color(input.taskbarLyrics?.panelBackground,defaults.taskbarLyrics.panelBackground);task.monitor=['primary','all'].includes(raw.monitor)||/^display:(?:[0-9]|1[0-5])$/.test(raw.monitor||'')?raw.monitor:'primary';task.theme=enumValue(raw.theme,['transparent','dark','light','system'],'transparent');task.position=enumValue(raw.position,['left','center','right'],'left');task.align=enumValue(raw.align,['left','center','right'],'left');task.coverPosition=enumValue(raw.coverPosition,['left','right'],'left');task.tint=number(raw.tint,.1,1,.65);task.radius=number(raw.radius,0,24,6);task.width=number(raw.width,120,1400,320);task.offset=number(raw.offset,-8192,8192,0);task.embeddedOffset=number(raw.embeddedOffset??raw.offset,-8192,8192,0);task.embeddedY=number(raw.embeddedY,-40,40,0);task.opacity=number(raw.opacity,.25,1,1);task.coverSize=number(raw.coverSize,12,80,32);task.coverGap=number(raw.coverGap,0,24,8);task.coverRadius=number(raw.coverRadius,0,40,6);task.lyricOffset=number(raw.lyricOffset,-5,5,0);task.spectrum=raw.spectrum==='always'?'no-lyrics':enumValue(raw.spectrum,['off','no-lyrics'],'off');
 task.presentation=enumValue(raw.presentation,['embedded','floating'],'embedded');
 task.floatingLayer=enumValue(raw.floatingLayer,['desktop','window','fullscreen'],raw.floatingTop===true?'fullscreen':'window');
 task.panelTrigger=enumValue(raw.panelTrigger,['click','hover'],'click');
 if(task.controlPanel&&!task.panelLyrics&&(!task.showCover||!task.panelCover))task.showCover?task.panelCover=true:task.panelLyrics=true;
 task.verticalOffset=number(raw.verticalOffset,0,8192,16);
 task.noLyricText=enumValue(raw.noLyricText,['track','status','hide'],'track');
 result.visual.inactive=enumValue(input.visual?.inactive==='full'?'high':input.visual?.inactive,['auto','normal','high','lowest'],'auto');result.visual.minimized=enumValue(input.visual?.minimized,['auto','normal','high','lowest'],'auto');
 result.visual.quality=enumValue(input.visual?.quality,['lowest','low','balanced','high'],'balanced');result.visual.back=enumValue(input.visual?.back,['sleeve','grooves','minimal'],'sleeve');
 result.visual.stageSpectrum=enumValue(input.visual?.stageSpectrum,['bars','wave','mirror','off'],'bars');
 result.visual.stageSpectrumGain=number(input.visual?.stageSpectrumGain,.5,2,1);
 result.visual.roamingGlass=enumValue(input.visual?.roamingGlass,['white','theme'],'white');
 result.audio.neteaseQuality=enumValue(input.audio?.neteaseQuality,['standard','exhigh','lossless','hires','jyeffect','sky','jymaster','dolby'],'standard');
 result.audio.device=String(input.audio?.device||'default').slice(0,250);result.audio.fadeIn=number(input.audio?.fadeIn,0,3000,300);result.audio.fadeOut=number(input.audio?.fadeOut,0,3000,300);result.audio.eq=Array.from({length:5},(_,i)=>number(input.audio?.eq?.[i],-12,12,0));
 result.network.timeout=number(input.network?.timeout,5,45,15);result.network.retries=number(input.network?.retries,0,2,1);
 for(const [section,base] of [['hotkeys',defaultBindings],['localKeys',defaultLocalBindings]]){const seen=new Map();for(const action of Object.keys(base)){const v=input[section]?.bindings?.[action]??base[action];validateShortcut(v,section);if(v&&seen.has(v))invalidShortcut('多个动作不能使用同一个快捷键：'+v+' 已用于「'+actionNames[seen.get(v)]+'」');if(v)seen.set(v,action);result[section].bindings[action]=v;}}


 return result;}
export function mergePreferences(current,patch){if(patch.resetSection){if(!Object.hasOwn(defaults,patch.resetSection))throw Object.assign(new Error('无效的默认设置范围'),{status:400});patch={[patch.resetSection]:structuredClone(defaults[patch.resetSection])};}const next=structuredClone(current);for(const key of Object.keys(defaults))if(patch[key]&&typeof patch[key]==='object'){next[key]={...next[key],...patch[key]};if(key==='windowLyrics'&&(Object.hasOwn(patch[key],'sung')||Object.hasOwn(patch[key],'unsung'))&&!Object.hasOwn(patch[key],'followTheme'))next[key].followTheme=false;if(['hotkeys','localKeys'].includes(key))next[key].bindings={...current[key].bindings,...patch[key].bindings};}return cleanPreferences(next);}

// An async settings enhancement owns exactly the content it started with.
export function createViewLease(){const generations=new WeakMap();return host=>{const content=host.firstElementChild,token={};generations.set(host,token);return ()=>host.isConnected&&host.firstElementChild===content&&generations.get(host)===token;};}

export function taskbarStatusText(enabled,value={}){
 if(value.status==='stopping')return '正在关闭任务栏歌词…';
 if(value.status==='stop-failed')return '任务栏歌词未能退出，请重试关闭';
 if(!enabled)return '已关闭，不占用歌词窗口资源';
 if(value.status==='idle')return '尚未载入歌曲，任务栏歌词已自动隐藏';
 if(value.status==='unavailable'||['embedded','floating'].includes(value.status)&&value.painted===false)return '所选显示器无法绘制歌词，请检查显示位置';
 if(value.status==='taskbar-hidden')return 'Windows 任务栏已隐藏 · 唤出后显示歌词';
 if(value.status==='floating'&&value.painted!==false)return value.layer==='fullscreen'?'悬浮歌词已显示 · 全屏置顶':'悬浮歌词已显示';
 if(value.status==='embedded')return '已嵌入 Windows 任务栏';
 return '正在启用任务栏歌词…';
}
