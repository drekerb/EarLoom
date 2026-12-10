import {LYRIC_STYLES,LYRIC_DEFAULTS,LYRIC_CONTROLS,cleanTuning} from './focus-catalog.mjs';
import {BACKGROUND_STYLES,BACKGROUND_DEFAULTS,normalizeBackgroundTuning} from './focus-background-catalog.mjs';
const pick=(value,list,fallback)=>list.includes(value)?value:fallback;
const clamp=(value,min,max,fallback)=>typeof value==='number'&&Number.isFinite(value)?Math.min(max,Math.max(min,value)):fallback;
const boolean=(value,fallback)=>typeof value==='boolean'?value:fallback;
const base={customPalette:null,aiPalette:null,themeSource:'default',daylight:false,transparentBackground:false,assets:[],backgroundImageId:null,portraitImageId:null,lyrics:'classic',background:'latent',colorSource:'cover-theme',glow:true,motion:true,fontSize:64,fontFamily:'system',fontWeight:700,letterSpacing:0,lineHeight:1.5,subtitleContentMode:'both',showUpcoming:true,subtitleSize:20,subtitleOpacity:.65,subtitleBackground:false,subtitleBlur:false,backlight:.55,chromeRevision:1,bar:'compact',autoHide:true,barOffset:32,primary:'mode',secondary:'timeline'};
export const focusDefaults=Object.freeze({...base,tuning:structuredClone(LYRIC_DEFAULTS),backgroundTuning:structuredClone(BACKGROUND_DEFAULTS)});
export function cleanFocusOptions(raw={}){
 if(!raw||typeof raw!=='object')raw={};
 const oldBackground={both:'latent',dithering:'latent',mesh:'latent',cover:'common',solid:'sora'};
 const background=pick(oldBackground[raw.background]||raw.background,BACKGROUND_STYLES.map(item=>item.id),'latent');
 const tuning=Object.fromEntries(LYRIC_STYLES.map(({id})=>[id,cleanTuning(raw.tuning?.[id]||{},LYRIC_DEFAULTS[id],LYRIC_CONTROLS[id])]));
 const backgroundTuning=Object.fromEntries(BACKGROUND_STYLES.map(({id})=>[id,normalizeBackgroundTuning(id,raw.backgroundTuning?.[id]||{})]));
 if(['dithering','mesh','both'].includes(raw.background))backgroundTuning.latent.displayMode=raw.background;
 const assetId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)?id:null;
 const assets=(Array.isArray(raw.assets)?raw.assets:[]).filter(a=>assetId(a?.id)).slice(0,64).map(a=>({id:a.id,name:String(a.name||'图片').slice(0,100),url:'/api/focus/assets/'+a.id}));
 tuning.monet.portraitSource=raw.tuning?.monet?.portraitSource==='custom'?'custom':LYRIC_DEFAULTS.monet.portraitSource;
 tuning.cappella.avatarSource=raw.tuning?.cappella?.avatarSource==='custom'?'custom':tuning.cappella.avatarSource;
 tuning.tempera.layerImages=(Array.isArray(raw.tuning?.tempera?.layerImages)?raw.tuning.tempera.layerImages:[]).filter(x=>assetId(x?.id)).slice(0,16).map(x=>({id:x.id,name:String(x.name||'图片').slice(0,100),align:pick(x.align,['left','center','right'],'center'),verticalAlign:pick(x.verticalAlign,['top','center','bottom'],'center'),scale:clamp(x.scale,.1,1.5,.7),opacity:clamp(x.opacity,0,1,1)}));
 const cleanPalette=value=>Array.isArray(value)&&value.length===3&&value.every(color=>typeof color==='string'&&/^#[\da-f]{6}$/i.test(color))?value.slice():null;
 const customPalette=cleanPalette(raw.customPalette);
 return {
  lyrics:pick(raw.lyrics==='word'?'still':raw.lyrics,LYRIC_STYLES.map(item=>item.id),base.lyrics),background,tuning,backgroundTuning,assets,backgroundImageId:assetId(raw.backgroundImageId),portraitImageId:assetId(raw.portraitImageId),
  customPalette,aiPalette:cleanPalette(raw.aiPalette),themeSource:pick(raw.themeSource,['default','ai','custom'],customPalette?'custom':'default'),daylight:raw.daylight===true,transparentBackground:raw.transparentBackground===true,
  colorSource:pick(raw.colorSource,['cover-theme','cover-only'],base.colorSource),glow:boolean(raw.glow,base.glow),motion:boolean(raw.motion,base.motion),fontSize:clamp(raw.fontSize,32,100,base.fontSize),fontFamily:typeof raw.fontFamily==='string'&&raw.fontFamily.trim()&&raw.fontFamily.length<=160&&!/[\x00-\x1f\x7f]/.test(raw.fontFamily)?raw.fontFamily.trim():base.fontFamily,fontWeight:clamp(raw.fontWeight,300,900,base.fontWeight),letterSpacing:clamp(raw.letterSpacing,-.04,.16,0),lineHeight:clamp(raw.lineHeight,1,2,base.lineHeight),
  subtitleContentMode:pick(raw.subtitleContentMode,['both','translation','romanization','none'],base.subtitleContentMode),showUpcoming:boolean(raw.showUpcoming,true),subtitleSize:clamp(raw.subtitleSize,12,30,base.subtitleSize),subtitleOpacity:clamp(raw.subtitleOpacity,0,1,base.subtitleOpacity),subtitleBackground:boolean(raw.subtitleBackground,false),subtitleBlur:boolean(raw.subtitleBlur,false),
  backlight:clamp(raw.backlight,0,1,base.backlight),chromeRevision:1,bar:raw.chromeRevision===1?pick(raw.bar,['full','compact'],base.bar):base.bar,autoHide:raw.chromeRevision===1?boolean(raw.autoHide,base.autoHide):base.autoHide,barOffset:clamp(raw.barOffset,16,160,32),primary:pick(raw.primary,['mode','timeline','favorite','volume','queue'],'mode'),secondary:pick(raw.secondary,['mode','timeline','favorite','volume','queue'],'timeline')
 };
}
export function readFocusOptions(storage){try{const saved=storage.getItem('minelink-focus-options-v2')||storage.getItem('minelink-focus-options-v1');return saved?cleanFocusOptions(JSON.parse(saved)):cleanFocusOptions({...base,motion:storage.getItem('minelink-focus-motion-v2')!=='off'});}catch{return cleanFocusOptions(base);}}
