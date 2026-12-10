import {engineOptions,sourceManagerMarkup,installSourceManager} from '/custom-sources-ui.mjs';
import {defaults,eventAccelerator,validateShortcut,createViewLease,taskbarStatusText} from '/preferences-model.mjs';import {applyTheme,themeChoices,themeEditor} from '/theme.mjs';
function themeBackgroundControls(){
 return `<div class="theme-background-settings" role="group" aria-label="主界面背景">
  <span class="theme-background-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="8.5" cy="9.5" r="1.4"/><path d="m4 16 4-3 3 2 4.5-4.5L21 16"/></svg></span>
  <div class="theme-background-copy"><strong>主界面背景</strong><output data-theme-background-status role="status">使用主题配色背景</output><small>支持图片和循环视频，切屏时暂停视频并保留画面</small></div>
  <div class="theme-background-actions">
   <input hidden data-theme-background-file type="file" accept=".png,.jpg,.jpeg,.webp,.avif,.mp4,.webm">
   <button type="button" class="secondary theme-background-pick" data-theme-background-pick>导入背景</button>
   <button type="button" class="text-button" data-theme-background-remove hidden>移除</button>
  </div>
  <div class="theme-background-audio">
   <label class="theme-background-sound"><span>壁纸声音</span><input type="checkbox" role="switch" data-theme-background-sound disabled></label>
   <label class="theme-background-volume"><span>音量</span><input type="range" min="0" max="100" value="100" data-theme-background-volume disabled><output>100%</output></label>
  </div>
 </div>`;
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const titles={'toggle':'播放 / 暂停','previous':'上一首','next':'下一首','volume-up':'增大音量','volume-down':'减小音量','desktop-lyrics':'显示 / 关闭桌面歌词','lyrics-lock':'锁定 / 解锁歌词','download':'下载当前歌曲','favorite':'收藏当前歌曲','seek-back':'快退 5 秒','seek-forward':'快进 5 秒',search:'搜索歌曲'};
const preferenceTabs=[
 ['general','常规'],['hotkeys','热键'],['window','封面歌词'],['desktop','桌面歌词'],
 ['taskbar','任务栏歌词'],['audio','音频'],['visual','画面与资源'],['network','网络'],
 ['download','下载与缓存'],['about','版本与信息']
];
const tabKeys=new Set(preferenceTabs.map(([key])=>key));
function tabKey(value){
 if(value==='downloads')return 'download';
 return tabKeys.has(value)?value:'general';
}

export function installPreferences({api,toast}){
 const sourceManager=installSourceManager({api,toast});
 let onlineDownloadValues={};const lease=createViewLease();let fonts=[];let fontsLoaded=false;let pendingWrite=Promise.resolve(),editRevision=0;
 const writePreferences=patch=>{const job=pendingWrite.then(()=>api('/preferences',{method:'POST',body:JSON.stringify(typeof patch==='function'?patch():patch)}));pendingWrite=job.catch(()=>{});return job;};
 function syncFields(){for(const field of document.querySelectorAll('[data-pref]')){const value=get(field.dataset.pref);if(field.type==='checkbox')field.checked=Boolean(value);else field.value=String(value);}for(const field of document.querySelectorAll('[data-hotkey]'))field.value=settings[field.dataset.keyScope||'hotkeys'].bindings[field.dataset.hotkey];document.dispatchEvent(new Event('minelink-selects'));}
 let capturingShortcut=false,loaded=false,settings=structuredClone(defaults),devices=[],status=[],active=tabKey(localStorage.getItem('minelink-settings-tab'));
 function updateShortcutStatus(){const output=document.querySelector('#shortcut-status');if(output)output.textContent=capturingShortcut?'正在录入快捷键，完成后点击空白处生效':status.filter(s=>!s.registered).map(s=>s.accelerator+' 无法注册，可能被系统保留或其他程序占用').join('；')||'快捷键已就绪';}
 function syncPlacement(){const floating=settings.taskbarLyrics.presentation==='floating';for(const group of document.querySelectorAll('[data-taskbar-placement]')){const active=(group.dataset.taskbarPlacement==='floating')===floating;group.toggleAttribute('data-active',active);group.inert=!active;}}
 function syncTaskbarAppearance(){
  const line=document.querySelector('[data-pref="taskbarLyrics.progressLine"]');
  if(line)line.disabled=settings.taskbarLyrics.theme==='transparent';
 }
 function apply(){syncPlacement();syncTaskbarAppearance();updateShortcutStatus();const taskbar=document.querySelector("#taskbar-status");if(taskbar)taskbar.textContent=taskbarStatusText(settings.taskbarLyrics.enabled,window.minelinkTaskbarStatus);window.minelinkPreferences=settings;window.minelinkShortcutStatus=status;const root=document.documentElement,w=settings.windowLyrics;const showNotes=settings.general?.showInterfaceNotes!==false;root.dataset.hideInterfaceNotes=String(!showNotes);try{localStorage.setItem('minelink-show-interface-notes',String(showNotes));localStorage.setItem('minelink-visual-quality',settings.visual.quality);}catch{}root.dataset.visualQuality=settings.visual.quality;root.dataset.roamingGlass=settings.visual.roamingGlass;root.dataset.lyricEffect=w.enabled?w.effect:'off';root.dataset.lyricFollowTheme=String(w.followTheme);for(const [name,value] of Object.entries({'--lyric-font':w.font,'--lyric-size':w.size+'px','--lyric-weight':String(w.weight),'--lyric-sung':w.followTheme?'var(--accent)':w.sung,'--lyric-unsung':w.followTheme?'var(--muted)':w.unsung}))root.style.setProperty(name,value);window.dispatchEvent(new Event('minelink-preferences'));}
 async function load(){if(loaded)return;const data=await api('/preferences');settings=data.settings;devices=data.devices;status=data.shortcuts;window.minelinkTaskbarStatus=data.taskbarStatus;loaded=true;apply();}
 const get=path=>path.split('.').reduce((o,k)=>o?.[k],settings);
 function input(path,label,type='checkbox',attributes=''){const value=get(path);return `<label class="pref-field"><span>${label}</span><input data-pref="${path}" type="${type}" ${type==='checkbox'?(value?'checked':''):`value="${escape(value)}"`} ${attributes}></label>`;}
 function select(path,label,choices){return `<label class="pref-field"><span>${label}</span><select data-pref="${path}" aria-label="${label}">${choices.map(([v,name])=>`<option value="${escape(v)}" ${String(get(path))===String(v)?'selected':''}>${escape(name)}</option>`).join('')}</select></label>`;}
 function monitorChoices(){const choices=[['primary','主显示器'],['all','所有有任务栏的显示器'],...(window.minelinkTaskbarStatus?.displays||[]).map(d=>[d.id,d.label])];const selected=settings.taskbarLyrics.monitor;if(selected&&!choices.some(([id])=>id===selected))choices.push([selected,'已选显示器（启用后检测）']);return choices;}
 const section=(tab,title,body)=>`<section class="panel pref-panel" data-pref-section="${tab}"><h2>${title}</h2>${body}</section>`;
 function lyricFields(key){return select(key+'.font','字体',[...new Set([get(key+'.font'),'Microsoft YaHei UI','SimHei','SimSun','Segoe UI',...fonts])].map(name=>[name,name]))+input(key+'.size','字号','number','min="'+(key==='taskbarLyrics'?10:16)+'" max="'+(key==='windowLyrics'?96:64)+'"')+select(key+'.weight','字重',[[400,'常规'],[600,'加粗'],[800,'特粗']])+input(key+'.sung','已唱颜色','color')+input(key+'.unsung','未唱颜色','color');}
 let view,indicatorMotion;
 let resizeTabs;
 function unmount(host){
  if(view?.host!==host)return;
  resizeTabs?.disconnect();
  indicatorMotion?.cancel();
  indicatorMotion=null;
  view=null;
 }
 function positionIndicator(animate){
  const indicator=view?.indicator,selected=view?.nav.querySelector('[aria-selected="true"]');
  if(!indicator||!selected?.offsetWidth)return;
  const x=selected.offsetLeft,width=selected.offsetWidth;
  if(indicator.style.translate===x+'px'&&indicator.style.width===width+'px')return;
  const fromWidth=parseFloat(getComputedStyle(indicator).width);
  const fromX=parseFloat(getComputedStyle(indicator).translate)||0;
  indicatorMotion?.cancel();
  indicator.style.width=width+'px';
  indicator.style.translate=x+'px';
  const root=document.documentElement;
  if(!animate||!fromWidth||matchMedia('(prefers-reduced-motion: reduce)').matches||
    root.matches('[data-visual-quality="lowest"],[data-activity="lowest"]'))return;

  const start=fromX+fromWidth/2,end=x+width/2,travel=end-start;
  const stretch=width+Math.min(width*.42,Math.abs(travel)*.44);
  const frame=(center,size,offset,easing)=>({translate:center-size/2+'px',width:size+'px',offset,easing});
  indicatorMotion=indicator.animate([
   frame(start,fromWidth,0,'cubic-bezier(.2,.65,.32,1)'),
   frame(start+travel*.56,stretch,.38,'ease-out'),
   frame(end+Math.sign(travel)*4,width*.96,.7,'ease-in-out'),
   frame(end-Math.sign(travel)*1.5,width*1.02,.87,'ease-out'),
   frame(end,width,1)
  ],{duration:root.dataset.visualQuality==='low'?290:420});
 }
 async function enhance(host,navigation){
  if(!host)return;
  const initialRevision=editRevision,current=lease(host);
  await load();
  if(!current())return;
  if(!fontsLoaded){try{fonts=(await api('/preferences/fonts')).fonts||[];fontsLoaded=true;}catch{}}
  await pendingWrite;
  if(!current())return;
  const [fresh,online]=await Promise.all([api('/preferences'),api('/online/status')]);
  if(!current())return;
  onlineDownloadValues={...online};
  if(initialRevision===editRevision)settings=fresh.settings;
  devices=fresh.devices;status=fresh.shortcuts;window.minelinkTaskbarStatus=fresh.taskbarStatus;apply();
  for(const panel of host.querySelectorAll('section.panel')){
   const title=panel.querySelector('h2')?.textContent||'';
   panel.dataset.prefSection=/缓存/.test(title)?'download':/歌词校准|专注聆听/.test(title)?'window':/内存/.test(title)?'visual':/关于/.test(title)?'about':'general';
  }
  const nav=document.createElement('div');
  nav.className='preferences-tabs';
  nav.setAttribute('role','tablist');
  nav.setAttribute('aria-label','设置分类');
  nav.innerHTML=preferenceTabs.map(([key,label])=>`<button type="button" data-pref-tab="${key}" role="tab">${label}</button>`).join('');
 const block=document.createElement('div');block.className='preferences-added';block.innerHTML=
 section('general','启动与运行','<label class="pref-field"><span>开机自启动</span><input type="checkbox" data-startup-toggle disabled></label><p data-startup-status>正在读取 Windows 启动状态…</p>')+
 section('general','界面与播放',input('general.showInterfaceNotes','显示界面小字')+input('general.startupFullscreenPreview','启动时打开全屏预览')+input('general.autoPlayOnLaunch','打开软件时自动播放音乐')+input('general.focusTitleCard','专注聆听片头显示居中标题')+input('general.noRepeat','本轮不重复')+input('general.systemMediaControls','在 Windows 系统媒体面板显示播放器')+'<p>开启后，随机和顺序播放都会跳过本轮已播或已跳过的歌曲。单曲循环照常。</p>')+
 section('general','设置默认值','<p>保存当前播放器设置。各设置页的「恢复默认」会用这份设置。</p><button type="button" class="secondary" data-save-pref-defaults>将当前设置设为默认</button> <button type="button" class="secondary" data-reset-prefs="general">恢复常规默认设置</button>')+
 section('general','主题和背景',input('general.inactiveDepth','切到其他软件时模糊背景')+'<div class="theme-preference-layout"><div class="theme-palette-settings"><span>界面配色</span><button type="button" class="secondary" data-dark-toggle>切换深色 / 纯白</button>'+themeChoices()+themeEditor()+'</div>'+themeBackgroundControls()+'</div>')+
 section('download','下载设置',`<div class="download-engine-row"><label class="pref-field"><span>下载工具</span><select data-download-pref="engine" aria-label="下载工具">${engineOptions(online)}</select></label><button type="button" class="secondary" data-import-source>导入文件</button><button type="button" class="secondary" data-source-paste>粘贴地址</button></div><p class="muted">如果你有酷狗、网易云等平台的会员，请先在“平台账号”登录自己的账号，再把下载工具切换到“酷狗引擎”或对应引擎；这样只会使用该账号自身的会员权益，不会共用他人的账号。</p>${sourceManagerMarkup()}<p>随时切换，选择自动保存。仅影响新建任务；下载失败时可换另一个工具重试。Apple Music 和汽水发布视频音频请使用原下载工具。</p><div class="directory-row"><div><strong>下载记录</strong><p>仅清空下载记录，保留歌曲、歌词、封面及其他文件；正在下载的任务会继续。需要删除文件时，可在弹窗切换“彻底删除”，检查列表并再次确认。</p></div><button class="secondary danger" data-history-clear>全部清除</button></div><label class="pref-field"><span>单条删除文件提示</span><select data-download-pref="deletePrompt" aria-label="单条删除文件提示"><option value="always">每次询问（默认）</option><option value="day">今日不再提示（24 小时）</option><option value="never">以后不再提示</option></select></label><p>免提示期间，点击单条“删除文件”会直接删除对应文件。</p><label class="pref-field"><span>每次下载前确认目录</span><input data-download-pref="askDownload" type="checkbox" ${online.askDownload?'checked':''}></label><label class="pref-field"><span>重复下载时询问</span><input type="checkbox" data-download-pref="duplicatePrompt" ${online.duplicatePrompt!==false?"checked":""}></label><div class="directory-row"><span>音乐目录</span><output class="online-folder">${escape(online.folder)}</output><button class="secondary" data-online-folder>更改目录</button></div><div class="directory-row"><span>歌词目录</span><output id="lyrics-folder">${escape(online.lyricsFolder)}</output><button class="secondary" data-pick-lyrics>更改目录</button></div><div class="directory-row"><span>下载缓存</span><output class="download-cache-folder">${escape(online.cacheFolder)}</output><button class="secondary" data-online-cache-folder>更改目录</button></div><label class="pref-field"><span>文件分类</span><select data-download-pref="group"><option value="none">不分文件夹</option><option value="artist">按歌手分文件夹</option><option value="album">按专辑分文件夹</option></select></label><label class="pref-field"><span>文件命名</span><select data-download-pref="naming"><option value="title">歌曲名</option><option value="artist-title">歌手 - 歌曲名</option><option value="title-artist">歌曲名 - 歌手</option></select></label><label class="pref-field"><span>同时下载文件数</span><select data-download-pref="concurrency"><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label><label class="pref-field"><span>同时保存 LRC 歌词</span><input data-download-pref="saveLyrics" type="checkbox" ${online.saveLyrics?'checked':''}></label><label class="pref-field"><span>同时保存同名封面文件</span><input data-download-pref="saveCoverFile" type="checkbox" ${online.saveCoverFile?'checked':''}></label><p>音频始终保存到音乐目录；歌词使用歌词目录，封面与音频同名保存在音乐目录。已有同名文件不会覆盖。</p>`)+
 section('hotkeys','快捷键设置',input('localKeys.enabled','启用窗口内快捷键')+input('hotkeys.enabled','启用全局快捷键')+input('hotkeys.media','启用媒体按键')+input('hotkeys.notify','界面内显示快捷键提示')+'<p>窗口快捷键仅在播放器内生效；全局快捷键在其他应用和极简后台也有效。点击按键后直接输入，删除键清除。</p>'+['localKeys','hotkeys'].map(scope=>'<h3>'+(scope==='localKeys'?'窗口内快捷键':'全局快捷键')+'</h3><div class="shortcut-grid">'+Object.entries(settings[scope].bindings).map(([key,value])=>`<label class="pref-field"><span>${titles[key]}</span><input class="shortcut-capture" data-hotkey="${key}" data-key-scope="${scope}" value="${escape(value)}" placeholder="点击设置" readonly></label>`).join('')+'</div><button class="secondary" data-reset-prefs="'+scope+'">恢复'+(scope==='localKeys'?'窗口':'全局')+'默认键位</button>'+(scope==='hotkeys'?'<button class="secondary" data-reset-prefs="hotkeys" data-factory-hotkeys>恢复出厂键位</button>':'')).join('')+'<p id="shortcut-status">'+escape(status.filter(s=>!s.registered).map(s=>s.accelerator+' 无法注册，可能被系统保留或其他程序占用').join('；')||'快捷键已就绪')+'</p>')+
 section('window','封面歌词','<div class="window-lyric-preview" aria-label="封面歌词实时预览"><div class="scene-live-line"><span class="is-sung">窗</span><span class="is-sung">口</span><span class="is-current">歌</span><span>词</span><span>预</span><span>览</span></div><small>此处实时预览；实际效果用于唱片漫游与歌词舞台。</small></div><p>作用于唱片漫游及歌词舞台；专注画面请在专注模式右侧调整。修改颜色会自动关闭跟随主题。</p><button class="secondary" data-pref-jump="desktop">调整桌面悬浮歌词</button> <button class="secondary" data-pref-jump="taskbar">调整任务栏歌词</button>'+input('windowLyrics.enabled','显示歌词动效')+select('windowLyrics.effect','播放效果',[['word','逐字高亮'],['jump','当前字轻跳'],['particles','当前字微粒光晕'],['line','整行高亮']])+input('windowLyrics.followTheme','歌词颜色跟随主题')+lyricFields('windowLyrics')+'<p>逐字时间优先使用歌词自带时间戳。只有行时间的歌曲按句同步，可在舞台中校准。</p><button class="secondary" data-reset-prefs="windowLyrics">恢复默认</button>')+
 section('desktop','桌面歌词','<p>只作用于独立的桌面悬浮歌词，打开后可即时查看变化。</p><button class="secondary" data-toggle-desktop>显示 / 关闭桌面歌词</button>'+select('desktopLyrics.style','桌面外观',[['panel','圆角面板'],['transparent','透明悬浮'],['glass-text','透明玻璃字']])+input('desktopLyrics.locked','锁定歌词，鼠标穿透')+input('desktopLyrics.jump','当前字轻跳')+select('desktopLyrics.lines','显示行数',[[2,'双行'],[1,'单行']])+lyricFields('desktopLyrics')+input('desktopLyrics.opacity','窗口不透明度','range','min="0.2" max="1" step="0.05"')+'<button class="secondary" data-reset-prefs="desktopLyrics">恢复默认</button>')+
 section('taskbar','任务栏歌词',
 '<p id="taskbar-status" role="status"></p>'+
 '<fieldset class="taskbar-pref-group"><legend>显示位置</legend>'+
 input('taskbarLyrics.enabled','启用任务栏歌词')+
 select('taskbarLyrics.presentation','显示方式',[["embedded","嵌入任务栏"],["floating","悬浮在任务栏上方"]])+
 select('taskbarLyrics.monitor','显示器',monitorChoices())+
 select('taskbarLyrics.position','水平位置',[["left","左侧"],["center","居中"],["right","右侧"]])+
 input('taskbarLyrics.width','宽度','range','min="120" max="1400" step="10"')+
 '<section class="taskbar-placement" data-taskbar-placement="floating" inert><div><h3>悬浮歌词位置</h3><p>关闭鼠标穿透后，可以按住歌词拖动。打开穿透时可在这里输入坐标。</p>'+
 input('taskbarLyrics.offset','X · 水平偏移','number','min="-8192" max="8192" step="1"')+
 input('taskbarLyrics.verticalOffset','Y · 距屏幕底部','number','min="0" max="8192" step="1"')+'</div></section>'+
 '<section class="taskbar-placement" data-taskbar-placement="embedded" inert><div><h3>任务栏内位置</h3>'+
 input('taskbarLyrics.embeddedOffset','X · 水平偏移','number','min="-8192" max="8192" step="1"')+
 input('taskbarLyrics.embeddedY','Y · 垂直偏移','number','min="-40" max="40" step="1"')+'</div></section>'+
 input('taskbarLyrics.progressLine','显示一行播放进度（有背景时）')+
 input('taskbarLyrics.autoFit','限制在任务栏空白区')+
 select('taskbarLyrics.floatingLayer','悬浮层级',[["desktop","桌面"],["window","普通窗口"],["fullscreen","全屏置顶（游戏）"]])+
 input('taskbarLyrics.floatingClickThrough','悬浮歌词鼠标穿透')+
 input('taskbarLyrics.gameClickThrough','全屏游戏中让鼠标穿过歌词')+
 '<p>先选择悬浮模式。游戏中可使用全屏置顶，支持窗口化和无边框全屏。</p>'+
 input('taskbarLyrics.autoHide','未载入歌曲时隐藏')+
 input('taskbarLyrics.hidePaused','暂停时隐藏')+
 '</fieldset>'+
 '<fieldset class="taskbar-pref-group"><legend>歌词与频谱</legend>'+
 input('taskbarLyrics.singleLine','只显示一行')+
 input('taskbarLyrics.showTitle','第二行显示歌曲与歌手')+
 input('taskbarLyrics.showNext','第二行显示下一句歌词')+
 input('taskbarLyrics.showTranslation','副行显示译文')+
 input('taskbarLyrics.wordScanning','逐字高亮')+
 input('taskbarLyrics.transition','切换动效')+
 input('taskbarLyrics.scroll','长歌词滚动')+
 input('taskbarLyrics.shadow','文字阴影')+
 select('taskbarLyrics.noLyricText','没有歌词时',[["track","显示歌曲名"],["status","显示暂无歌词"],["hide","隐藏文字"]])+
 select('taskbarLyrics.spectrum','间奏与长停顿频谱',[["off","关闭"],["no-lyrics","开启"]])+
 input('taskbarLyrics.lyricOffset','提前或延后（秒）','range','min="-5" max="5" step="0.1"')+
 select('taskbarLyrics.align','文字对齐',[["left","左对齐"],["center","居中"],["right","右对齐"]])+
 lyricFields('taskbarLyrics')+
 '</fieldset>'+
 '<fieldset class="taskbar-pref-group"><legend>外观与封面</legend>'+
 select('taskbarLyrics.theme','背景',[["transparent","透明"],["dark","深色"],["light","浅色"],["system","跟随系统"]])+
 input('taskbarLyrics.opacity','不透明度','range','min="0.25" max="1" step="0.05"')+
 input('taskbarLyrics.tint','背景浓度','range','min="0.1" max="1" step="0.05"')+
 input('taskbarLyrics.radius','背景圆角','range','min="0" max="24" step="1"')+
 input('taskbarLyrics.showCover','显示封面')+
 select('taskbarLyrics.coverPosition','封面位置',[["left","左侧"],["right","右侧"]])+
 input('taskbarLyrics.coverSize','封面大小','range','min="12" max="80" step="1"')+
 input('taskbarLyrics.coverGap','封面间距','range','min="0" max="24" step="1"')+
 input('taskbarLyrics.coverRadius','封面圆角','range','min="0" max="40" step="1"')+
 '</fieldset>'+
 '<fieldset class="taskbar-pref-group"><legend>播放浮窗</legend>'+
 input('taskbarLyrics.controlPanel','启用播放浮窗')+
 select('taskbarLyrics.panelTrigger','打开方式',[["click","单击"],["hover","悬停"]])+
 input('taskbarLyrics.panelCover','通过封面打开')+
 input('taskbarLyrics.panelLyrics','通过歌词打开')+
 select('taskbarLyrics.panelStyle','玻璃风格',[['custom','自定义磨砂'],['apple','透明圆角玻璃'],['theme','跟随软件主题']])+
 input('taskbarLyrics.panelAccent','控件颜色','color')+
 input('taskbarLyrics.panelBackground','背景颜色','color')+
 "<p>右键封面或歌词可打开本页。</p>"+
 '</fieldset>'+
 '<button class="secondary" data-reset-prefs="taskbarLyrics">恢复任务栏歌词默认设置</button>')+
 section('audio','音频输出',select('audio.neteaseQuality','网易云在线播放音质',[['standard','标准（默认）'],['exhigh','极高'],['lossless','无损'],['hires','高解析无损'],['jyeffect','高清臻音'],['sky','沉浸环绕声'],['jymaster','超清母带'],['dolby','杜比音源']])+'<p>新载入歌曲时应用。所选档位需要网易云账号具备当前歌曲的权限。实际输出声道和设备由 Windows 音频链路决定。</p>'+select('audio.device','输出设备',(devices.length?devices:[{deviceId:'default',label:'系统默认输出'}]).map(d=>[d.deviceId,d.label]))+'<button class="secondary" data-open-sound>系统音量与应用混音器</button>'+input('audio.fade','播放 / 暂停淡入淡出')+input('audio.fadeIn','淡入毫秒','number','min="0" max="3000" step="50"')+input('audio.fadeOut','淡出毫秒','number','min="0" max="3000" step="50"')+'<h3>均衡器</h3><div class="equalizer">'+[60,250,1000,4000,12000].map((hz,i)=>input('audio.eq.'+i,hz<1000?hz+' Hz':hz/1000+' kHz','range','min="-12" max="12" step="1"')).join('')+'</div><button class="secondary" data-reset-prefs="audio">恢复默认</button>')+
 section('visual','画面与显存',select('visual.roamingGlass','漫游面板玻璃颜色',[['white','透明白色'],['theme','跟随软件主题']])+select('visual.inactive','切换到其他软件时',[['auto','自动节能（默认）'],['normal','正常模式'],['high','高性能模式'],['lowest','最低占用模式']])+select('visual.quality','前台性能档位',[['lowest','超节省模式'],['low','节省模式'],['balanced','正常模式（默认）'],['high','高性能模式']])+select('visual.back','封面背面',[['sleeve','封面唱片套'],['grooves','唱片纹理'],['minimal','简洁文字']])+select('visual.stageSpectrum','舞台间奏频谱',[['bars','律动柱'],['wave','声波'],['mirror','镜像频谱'],['off','关闭频谱']])+input('visual.stageSpectrumGain','舞台频谱灵敏度','range','min="0.5" max="2" step="0.1"')+'<p>普通模式只绘制封面范围内的粒子。最小化后释放视觉界面；专注模式退出后释放专用绘图资源。</p><button class="secondary" data-reset-prefs="visual">恢复画面默认设置</button>')+
 section('network','音源连接',input('network.timeout','请求超时秒数','number','min="5" max="45"')+input('network.retries','失败重试次数','number','min="0" max="2"')+'<p>连接设置作用于在线歌单、搜索和歌词请求；本地播放不受影响。</p><button class="secondary" data-reset-prefs="network">恢复连接默认设置</button>');
 if(view)unmount(view.host);
 let indicator;
 if(navigation){
  indicator=document.createElement('span');
  indicator.className='preferences-indicator';
  indicator.setAttribute('aria-hidden','true');
  nav.prepend(indicator);
  const strip=document.createElement('div');
  strip.className='settings-tab-strip';
  strip.append(nav);
  navigation.replaceChildren(strip);
  const sections=[...block.children,...host.children];
  host.replaceChildren(...preferenceTabs.map(([key])=>{
   const pane=document.createElement('div');
   const button=nav.querySelector('[data-pref-tab="'+key+'"]');
   pane.id='settings-pane-'+key;
   pane.className='settings-pane';
   pane.dataset.prefSection=key;
   pane.setAttribute('role','tabpanel');
   pane.setAttribute('aria-labelledby',button.id='settings-tab-'+key);
   button.setAttribute('aria-controls',pane.id);
   pane.append(...sections.filter(section=>section.dataset.prefSection===key));
   return pane;
  }));
  resizeTabs??=new ResizeObserver(()=>positionIndicator(false));
  resizeTabs.observe(nav);
 }else host.querySelector('.intro').after(nav,block);
 view={host,nav,indicator};
 const mounted=lease(host);
 const startupToggle=host.querySelector('[data-startup-toggle]'),startupStatus=host.querySelector('[data-startup-status]');
 const displayStartup=value=>{startupToggle.checked=value.enabled===true;startupToggle.disabled=!value.available;startupStatus.textContent=value.blocked?'已被 Windows 启动应用设置禁用':value.available?'登录 Windows 后打开音乐空间；默认关闭。':'请在 Windows 桌面程序中设置';};
 if(window.minelinkBridge?.preference){window.minelinkBridge.preference({action:'startup-state'}).then(value=>{if(mounted())displayStartup(value);}).catch(error=>{if(mounted())startupStatus.textContent=error.message;});
 startupToggle.addEventListener('change',async()=>{const requested=startupToggle.checked;startupToggle.disabled=true;try{displayStartup(await window.minelinkBridge.preference({action:'startup-set',value:requested}));}catch(error){toast(error.message);try{displayStartup(await window.minelinkBridge.preference({action:'startup-state'}));}catch{startupToggle.checked=!requested;startupStatus.textContent='无法确认 Windows 启动状态，请重新打开设置';}}});
 }else displayStartup({available:false,enabled:false});
 for(const select of host.querySelectorAll('[data-download-pref]')){const value=online[select.dataset.downloadPref];if(select.type!=='checkbox')select.value=String(value);}
 const taskbarStatus=document.querySelector('#taskbar-status');if(taskbarStatus)taskbarStatus.textContent=taskbarStatusText(settings.taskbarLyrics.enabled,window.minelinkTaskbarStatus);showTab(active,false);applyTheme();syncPlacement();syncTaskbarAppearance();syncFields();void sourceManager.mount();document.dispatchEvent(new Event('minelink-selects'));
 }
 function showTab(tab,animate=true){
  tab=tabKey(tab);
  const changed=tab!==active;
  active=tab;
  localStorage.setItem('minelink-settings-tab',tab);
  if(!view?.nav.isConnected)return;
  const {host,nav,indicator}=view;
  const sections=indicator?host.children:host.querySelectorAll('[data-pref-section]');
  for(const section of sections){
   if(section.dataset.prefSection)section.hidden=section.dataset.prefSection!==tab;
  }
  let selected;
  for(const button of nav.querySelectorAll('[data-pref-tab]')){
   const isSelected=button.dataset.prefTab===tab;
   button.setAttribute('aria-selected',String(isSelected));
   button.tabIndex=isSelected?0:-1;
   if(isSelected)selected=button;
  }
  if(indicator){
   if(changed)host.scrollTop=0;
   positionIndicator(animate&&changed);
   selected?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  }
 }
 async function save(path,value){const revision=++editRevision;const parts=path.split('.'),patch={},section=parts.shift();let cursor=patch[section]={};for(let i=0;i<parts.length-1;i++)cursor=cursor[parts[i]]={};cursor[parts.at(-1)]=value;const result=await writePreferences(()=>{if(section==='audio'&&path.startsWith('audio.eq.')){patch.audio.eq=[...settings.audio.eq];patch.audio.eq[Number(parts.at(-1))]=value;}return patch;});settings=result.settings;status=result.shortcuts;if(revision!==editRevision)return;window.minelinkTaskbarStatus=result.taskbarStatus;apply();for(const field of document.querySelectorAll('[data-pref]')){if(field.matches('[data-hotkey]'))continue;const actual=get(field.dataset.pref);if(field.type==='checkbox')field.checked=Boolean(actual);else if(document.activeElement===field&&field.type!=='range')field.value=String(actual);}updateShortcutStatus();}
 window.minelinkBridge?.addEventListener('message',event=>{if(event.data?.type!=='taskbar-position-changed')return;Object.assign(settings.taskbarLyrics,event.data.position);for(const name of ['offset','verticalOffset']){const field=document.querySelector('[data-pref="taskbarLyrics.'+name+'"]');if(field&&field!==document.activeElement)field.value=settings.taskbarLyrics[name];}});
 document.addEventListener('minelink-sources-changed',event=>{onlineDownloadValues={...event.detail};});
 document.addEventListener('change',event=>{const target=event.target;if(target.dataset.pref){const value=target.type==='checkbox'?target.checked:['number','range'].includes(target.type)?Number(target.value):target.value;save(target.dataset.pref,value).catch(error=>toast(error.message));}if(target.dataset.downloadPref){const value=target.type==='checkbox'?target.checked:target.dataset.downloadPref==='concurrency'?Number(target.value):target.value;const previous=onlineDownloadValues[target.dataset.downloadPref];target.disabled=true;api('/online/preferences',{method:'POST',body:JSON.stringify({[target.dataset.downloadPref]:value})}).then(()=>{onlineDownloadValues[target.dataset.downloadPref]=value;toast('下载设置已保存');}).catch(error=>{if(target.type==='checkbox')target.checked=Boolean(previous);else target.value=String(previous);toast(error.message);}).finally(()=>{target.disabled=false;document.dispatchEvent(new Event('minelink-selects'));});}});
 document.addEventListener('focusin',event=>{if(event.target.matches?.('[data-hotkey]')){capturingShortcut=true;updateShortcutStatus();api('/preferences/shortcut-capture',{method:'POST',body:JSON.stringify({active:true})}).catch(()=>{});}});
 document.addEventListener('focusout',event=>{if(event.target.matches?.('[data-hotkey]'))api('/preferences/shortcut-capture',{method:'POST',body:JSON.stringify({active:false})}).then(()=>api('/preferences')).then(data=>{capturingShortcut=Boolean(document.activeElement?.matches?.('[data-hotkey]'));status=data.shortcuts;apply();}).catch(()=>{});});
 document.addEventListener('keydown',async event=>{const target=event.target;if(target.matches?.('[data-pref-tab]')&&['ArrowRight','ArrowLeft','Home','End'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();const tabs=[...document.querySelectorAll('[data-pref-tab]')],i=tabs.indexOf(target),next=tabs[event.key==='Home'?0:event.key==='End'?tabs.length-1:(i+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];showTab(next.dataset.prefTab);next.focus({preventScroll:true});return;}if(!target.matches?.('[data-hotkey]'))return;event.preventDefault();event.stopImmediatePropagation();if(event.repeat||event.isComposing||target.dataset.saving==='1'||['Control','Alt','Shift','Meta'].includes(event.key))return;if(event.key==='Escape'){target.blur();return;}try{const scope=target.dataset.keyScope||'hotkeys',value=['Backspace','Delete'].includes(event.key)?'':eventAccelerator(event);validateShortcut(value,scope);target.dataset.saving='1';await save(scope+'.bindings.'+target.dataset.hotkey,value);target.value=value;target.removeAttribute('aria-invalid');}catch(error){toast(error.message);target.setAttribute('aria-invalid','true');target.value=settings[target.dataset.keyScope||'hotkeys'].bindings[target.dataset.hotkey];}finally{delete target.dataset.saving;}},true);
 document.addEventListener('click',async event=>{const button=event.target.closest('[data-pref-jump],[data-pref-tab],[data-reset-prefs],[data-save-pref-defaults],[data-pick-lyrics],[data-toggle-desktop],[data-open-sound]');if(!button)return;try{if(button.dataset.prefJump){showTab(button.dataset.prefJump);if(!view?.indicator)view?.host.querySelector('[data-pref-section="'+button.dataset.prefJump+'"]')?.scrollIntoView({block:'start'});else view.nav.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});return;}if(button.dataset.prefTab)return showTab(button.dataset.prefTab);if(Object.hasOwn(button.dataset,'savePrefDefaults')){if(button.disabled)return;button.disabled=true;try{await writePreferences({saveDefaults:true});toast('当前播放器设置已保存为默认');}finally{button.disabled=false;}return;}if(button.dataset.resetPrefs){const key=button.dataset.resetPrefs;if(button.disabled)return;const revision=++editRevision;button.disabled=true;try{const result=await writePreferences(Object.hasOwn(button.dataset,'factoryHotkeys')?{resetSection:key,factory:true}:{resetSection:key});if(revision!==editRevision)return;settings=result.settings;status=result.shortcuts;window.minelinkTaskbarStatus=result.taskbarStatus;apply();syncFields();button.textContent='已恢复默认';toast('已恢复默认设置');}finally{button.disabled=false;}}else if(button.hasAttribute('data-pick-lyrics')){const result=await api('/online/folder',{method:'POST',body:JSON.stringify({kind:'lyrics'})});document.querySelector('#lyrics-folder').textContent=result.lyricsFolder;}else if(button.hasAttribute('data-toggle-desktop')){if(button.disabled)return;button.disabled=true;try{await api('/desktop',{method:'POST',body:JSON.stringify({action:'desktop-lyrics'})});const player=await api('/player');button.textContent=player.desktopLyrics?'关闭桌面歌词':'显示桌面歌词';button.setAttribute('aria-pressed',String(Boolean(player.desktopLyrics)));toast(player.desktopLyrics?'桌面歌词已显示，可拖动位置':'桌面歌词已关闭');}finally{button.disabled=false;}}else if(button.hasAttribute('data-open-sound'))await api('/preferences/system-sound',{method:'POST',body:'{}'});}catch(error){toast(error.message);}});
 setInterval(async()=>{if(active!=='taskbar'||document.hidden||!document.hasFocus()||!document.querySelector('#taskbar-status'))return;try{const value=await api('/taskbar/status');window.minelinkTaskbarStatus=value;const monitor=document.querySelector('[data-pref="taskbarLyrics.monitor"]');if(monitor){const choices=monitorChoices(),signature=JSON.stringify(choices);if(monitor.dataset.choices!==signature){monitor.dataset.choices=signature;monitor.replaceChildren(...choices.map(([id,label])=>{const option=document.createElement('option');option.value=id;option.textContent=label;option.selected=id===settings.taskbarLyrics.monitor;return option;}));document.dispatchEvent(new Event('minelink-selects'));}}const output=document.querySelector('#taskbar-status');if(output)output.textContent=taskbarStatusText(settings.taskbarLyrics.enabled,value);}catch{}},2000);
 return {load,enhance,showTab,unmount};
}

