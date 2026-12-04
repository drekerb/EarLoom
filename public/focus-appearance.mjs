import {LYRIC_STYLES,LYRIC_DEFAULTS,LYRIC_CONTROLS,settingValue,setSetting} from './focus-catalog.mjs';
import {BACKGROUND_STYLES,BACKGROUND_DEFAULTS,BACKGROUND_CONTROLS} from './focus-background-catalog.mjs';
import {createFocusChromeHost,loadFocusChrome} from './focus-chrome-host.mjs';
import {focusDefaults} from './focus-options.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const choices=field=>field.values||field.options||[];
const tabs=[{id:'lyrics',label:'歌词动画'},{id:'background',label:'背景'},{id:'font',label:'字体'},{id:'subtitles',label:'字幕'}];
const fontFields=[{key:'fontFamily',label:'字体',type:'select',values:[['system','系统字体'],['yahei','微软雅黑'],['serif','宋体 / 衬线'],['mono','等宽字体']].map(([value,label])=>({value,label}))},{key:'fontSize',label:'字号缩放基准',type:'range',min:32,max:100,step:2},{key:'fontWeight',label:'字重',type:'range',min:300,max:900,step:100},{key:'letterSpacing',label:'字间距',type:'range',min:-.04,max:.16,step:.01},{key:'lineHeight',label:'行高',type:'range',min:1,max:2,step:.05}];
const subtitleFields=[{key:'subtitleContentMode',label:'字幕内容',type:'select',values:[['both','译文与音译'],['translation','译文'],['romanization','音译'],['none','不显示']].map(([value,label])=>({value,label}))},{key:'showUpcoming',label:'显示后续歌词',type:'boolean'},{key:'subtitleSize',label:'字幕字号',type:'range',min:12,max:30,step:1},{key:'subtitleOpacity',label:'字幕透明度',type:'range',min:0,max:1,step:.05},{key:'subtitleBackground',label:'字幕底色',type:'boolean'},{key:'subtitleBlur',label:'后续歌词柔化',type:'boolean'}];
const barFields=[{key:'autoHide',label:'空闲时隐藏周边按钮和鼠标',type:'boolean'},{key:'barOffset',label:'底部距离',type:'range',min:32,max:160,step:4},...['primary','secondary'].map((key,i)=>({key,label:'快捷按钮'+(i+1),type:'select',values:[['mode','播放模式'],['timeline','歌词时间轴'],['favorite','喜欢'],['volume','音量'],['queue','播放列表']].map(([value,label])=>({value,label}))}))];

export function focusAppearanceModel(tab,o,{commit,onTab,onPosition}){
 const values=tab==='lyrics'?o.tuning[o.lyrics]:tab==='background'?o.backgroundTuning[o.background]:o;
 const fields=tab==='lyrics'?LYRIC_CONTROLS[o.lyrics]||[]:tab==='background'?BACKGROUND_CONTROLS[o.background]||[]:tab==='font'?fontFields:subtitleFields;
 const cards=tab==='lyrics'?LYRIC_STYLES:tab==='background'?BACKGROUND_STYLES:[];
 const fieldModel=(list,data)=>list.filter(f=>!f.when||Object.entries(f.when).every(([key,val])=>data[key]===val))
  .map(f=>({...f,value:settingValue(data,f.key),values:choices(f).map(item=>({...item,value:String(item.value)}))}));
 function writeField(target,definitions,key,value){
  const field=definitions.find(item=>item.key===key);
  if(!field)return;
  setSetting(target,key,field.type==='select'?choices(field).find(item=>String(item.value)===value)?.value:value);
 }
 return {
  tab,tabs,cards,daylight:o.daylight,value:tab==='background'?o.background:o.lyrics,
  fields:fieldModel(fields,values),bar:fieldModel(barFields,o),onPosition,onTab,
  onPick:id=>commit(updated=>{updated[tab==='background'?'background':'lyrics']=id;}),
  onReset:()=>commit(updated=>{
   if(tab==='lyrics')updated.tuning[o.lyrics]=structuredClone(LYRIC_DEFAULTS[o.lyrics]);
   else if(tab==='background')updated.backgroundTuning[o.background]=structuredClone(BACKGROUND_DEFAULTS[o.background]);
   else for(const field of fields)updated[field.key]=focusDefaults[field.key];
  }),
  onField:(key,value)=>commit(updated=>writeField(tab==='lyrics'?updated.tuning[o.lyrics]:tab==='background'?updated.backgroundTuning[o.background]:updated,fields,key,value)),
  onBar:(key,value)=>commit(updated=>writeField(updated,barFields,key,value)),
 };
}

export function installFocusAppearance(host,{getOptions,onChange,onPosition}){
 let tab='lyrics',signature='',assetsPromise=null,status='',fontsPromise=null,visible=false,view=null,loadTicket=0;
 const styleHost=document.createElement('div'),extras=document.createElement('div');
 let styleRoot;
 host.append(styleHost,extras);
 async function loadFonts(){if(fontsPromise)return fontsPromise;fontsPromise=(async()=>{try{const r=await fetch('/api/preferences/fonts');if(!r.ok)throw Error();const {fonts=[]}=await r.json(),base=fontFields[0].values;for(const value of new Set([getOptions().fontFamily,...fonts]))if(value&&!base.some(f=>f.value===value))base.push({value,label:value});if(host.isConnected&&tab==='font')render(true);}catch{fontsPromise=null;}})();return fontsPromise;}
 const commit=update=>{const o=structuredClone(getOptions());update(o);onChange(o);};
 function setVisible(value){
  if(visible===Boolean(value))return;
  visible=Boolean(value);
  const ticket=++loadTicket;
  if(!visible){view?.destroy();view=null;extras.replaceChildren();signature='';return;}
  loadFocusChrome().then(({mountFocusStyle})=>{
   if(ticket!==loadTicket||!visible)return;
   styleRoot??=createFocusChromeHost(styleHost);
   view=mountFocusStyle(styleRoot);render(true);
  }).catch(()=>{if(ticket===loadTicket)extras.textContent='图案设置加载失败，请重新打开设置。';});
 }
 function assetControls(o){if(!['lyrics','background'].includes(tab))return '';const role=tab==='background'?'background':o.lyrics==='monet'?'portrait':o.lyrics==='tempera'?'layer':o.lyrics==='cappella'?'avatar':null;if(!role||tab==='background'&&!['monet','nomand'].includes(o.background))return '';
  return `<section class="focus-asset-pool"><h4>${role==='background'?'自定义背景图片':role==='portrait'?'自定义封面':role==='layer'?'立绘图片池':'自定义头像池'}</h4><label class="focus-asset-upload">导入图片<input type="file" data-focus-upload accept="image/png,image/jpeg,image/webp"></label><div class="focus-asset-grid">${(o.assets||[]).map(a=>`<div class="focus-asset-item"><button type="button" data-focus-asset="${esc(a.id)}" data-asset-role="${role}" title="${esc(a.name)}"><img loading="lazy" src="${esc(a.url)}?size=small" alt=""><span>${esc(a.name)}</span></button><button type="button" data-focus-asset-remove="${esc(a.id)}" aria-label="移除图片 ${esc(a.name)}">移除</button></div>`).join('')||'<p>导入后点击图片应用。</p>'}</div></section>`;
 }
 function render(force=false){
  if(!visible||!view)return;
  const o=getOptions();
  view.update(focusAppearanceModel(tab,o,{
   commit,onPosition,onTab:id=>{tab=id;render(true);if(tab==='font')loadFonts();},
  }));
  const key=[tab,o.lyrics,o.background,o.backgroundTuning.url.selectedId,o.backgroundTuning.url.items.length,...o.assets.map(a=>a.id),status].join(':');
  if(!force&&signature===key)return;
  signature=key;
  extras.innerHTML=(tab==='background'&&o.background==='url'
   ?`<div class="focus-url-editor"><label>公开网页地址<input type="url" data-focus-url placeholder="https://" maxlength="2048"></label><button data-focus-url-add type="button">添加并应用</button>${(o.backgroundTuning.url.items||[]).map(item=>`<button data-focus-url-pick="${esc(item.id)}" type="button" aria-pressed="${item.id===o.backgroundTuning.url.selectedId}">${esc(item.note||item.url)}</button>`).join('')}</div>`:'')
   +assetControls(o)+`<p class="focus-appearance-status" role="status">${esc(status)}</p>`;
 }
 host.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.focusAssetRemove){const id=button.dataset.focusAssetRemove;try{const r=await fetch('/api/focus/assets/'+id,{method:'DELETE'});if(!r.ok)throw Error('移除失败，请稍后重试');commit(o=>{o.assets=o.assets.filter(a=>a.id!==id);o.tuning.tempera.layerImages=o.tuning.tempera.layerImages.filter(a=>a.id!==id);if(o.backgroundImageId===id)o.backgroundImageId=null;if(o.portraitImageId===id)o.portraitImageId=null;});status='图片已移除';}catch(e){status=e.message;}render(true);}else if(button.hasAttribute('data-focus-url-add')){try{const u=new URL(host.querySelector('[data-focus-url]').value);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||/^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[|.*\.local$)/i.test(u.hostname))throw Error();commit(o=>{const id=crypto.randomUUID();o.backgroundTuning.url.items=[{id,url:u.href,note:u.hostname},...o.backgroundTuning.url.items].slice(0,8);o.backgroundTuning.url.selectedId=id;});status='已应用嵌入背景';render(true);}catch{status='请输入有效的公开 HTTP 或 HTTPS 地址';render(true);}}else if(button.dataset.focusUrlPick){commit(o=>o.backgroundTuning.url.selectedId=button.dataset.focusUrlPick);render(true);}else if(button.dataset.focusAsset){const role=button.dataset.assetRole,id=button.dataset.focusAsset;commit(o=>{if(role==='background'){o.backgroundImageId=id;if(o.background==='monet')o.backgroundTuning.monet.backgroundSource='uploaded-global';else o.backgroundTuning.nomand.imageSource='uploaded-global';}else if(role==='portrait'){o.portraitImageId=id;o.tuning.monet.portraitSource='custom';}else if(role==='avatar')o.tuning.cappella.avatarSource='custom';else if(!o.tuning.tempera.layerImages.some(x=>x.id===id)){const asset=o.assets.find(x=>x.id===id);o.tuning.tempera.layerImages.push({id,name:asset.name,align:'center',verticalAlign:'center',scale:.7,opacity:1});}});status='图片已应用';render(true);}});
 host.addEventListener('change',async event=>{if(!event.target.matches('[data-focus-upload]'))return;const file=event.target.files?.[0];if(!file)return;status='正在处理图片…';try{const r=await fetch('/api/focus/assets',{method:'POST',headers:{'X-File-Name':encodeURIComponent(file.name)},body:file}),a=await r.json();if(!r.ok)throw Error(a.error||a.message||'导入失败');commit(o=>o.assets=[a,...o.assets.filter(x=>x.id!==a.id)]);status='已导入，点击图片即可应用';}catch(e){status=e.message;}render(true);});
 async function refreshAssets(){if(assetsPromise)return assetsPromise;assetsPromise=(async()=>{try{const r=await fetch('/api/focus/assets');if(!r.ok)return;const data=await r.json();commit(o=>o.assets=data.assets||[]);render(true);}catch{}finally{assetsPromise=null;}})();return assetsPromise;}
 render();return {sync:()=>render(),refreshAssets,setVisible,selectTab:id=>{tab=id;render(true);}};
}
