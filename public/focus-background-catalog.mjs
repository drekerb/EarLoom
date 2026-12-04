// Original Folia background field names, defaults and slider bounds. No renderer imports here.
export const BACKGROUND_STYLES = [
 {id:'common',label:'通用',description:'封面色彩与几何氛围'},
 {id:'monet',label:'莫奈',description:'封面水洗、纹理与缓慢漂移'},
 {id:'nomand',label:'漫游',description:'像素、玻璃、纸张、网点与镜头效果'},
 {id:'latent',label:'隐现',description:'像素与流体的节拍响应'},
 {id:'url',label:'嵌入',description:'将允许嵌入的网页用作背景'},
 {id:'sora',label:'空',description:'稀疏星空或完全空白'},
];
export const BACKGROUND_DEFAULTS = {
 common:{useCoverColorBg:false,opacity:.75,disableGeometricBackground:false,disableVignette:false},
 monet:{backgroundSource:'cover-derived',backgroundLayout:'full-overlay',backgroundBlurPx:6,backgroundOverlayOpacity:.74,backgroundGrayscale:0,backgroundSaturation:1.05,backgroundWash:.34,backgroundHalfPaneOffsetX:0,backgroundWashColorMode:'theme',backgroundWashCustomColor:'#8fb7ff',backgroundDriftEnabled:true,backgroundDriftStrength:.5,backgroundStreaksEnabled:true},
 nomand:{imageSource:'cover-derived',effect:'dithering',ditheringType:'8x8',size:3,colorSteps:4,originalColors:false,inverted:false,flutedGlassSize:.5,flutedGlassDistortion:.5,flutedGlassBlur:.08,paperTextureContrast:.32,paperTextureRoughness:.42,paperTextureFiber:.3,halftoneDotsSize:.5,halftoneDotsRadius:1.25,halftoneDotsContrast:.4,halftoneDotsOriginalColors:false,halftoneDotsInverted:false,lensDistortionSpread:.45,lensDistortionBulge:.3,lensDistortionDispersion:.65,overlayEnabled:true,overlayOpacity:.35},
 latent:{displayMode:'both',colorSource:'cover-theme',dynamicOnlyInPlayer:true,enhancedBeatResponse:true,ditheringSpeed:.1,ditheringAudioSpeed:1.2,ditheringSize:2.5,ditheringOpacity:.55,meshSpeed:.3,meshAudioSpeed:2,meshDistortion:.8,meshSwirl:.1,overlayEnabled:true,overlayOpacity:.35},
 sora:{blank:false},
 url:{items:[],selectedId:null},
};
const toggle=(key,label,when)=>({key,label,type:'toggle',...(when?{when}:{} )});
const range=(key,label,min,max,step,when)=>({key,label,type:'range',min,max,step,...(when?{when}:{})});
const select=(key,label,options,when)=>({key,label,type:'select',options:options.map(([value,label])=>({value,label})),...(when?{when}:{})});
const effect=value=>({effect:value});
export const BACKGROUND_CONTROLS = {
 common:[toggle('useCoverColorBg','加入封面色彩'),range('opacity','主题背景透明度',0,1,.05,{useCoverColorBg:true}),toggle('disableVignette','关闭边缘暗角'),toggle('disableGeometricBackground','关闭几何氛围')],
 latent:[
  select('displayMode','显示图层',[['dithering','像素'],['mesh','流体'],['both','混合']]),
  select('colorSource','颜色来源',[['cover-theme','封面与主题'],['cover-only','仅封面取色']]),
  // Focus is the only dynamic surface in MineLink; this upstream option is represented by that scope.
  toggle('enhancedBeatResponse','增强节拍响应'),toggle('overlayEnabled','可读性叠色'),range('overlayOpacity','叠色透明度',0,1,.05,{overlayEnabled:true}),
  range('ditheringSpeed','像素 · 基础速度',0,2,.1),range('ditheringAudioSpeed','像素 · 音频响应最大速度',0,2,.1),range('ditheringSize','像素尺寸',.5,8,.25),range('ditheringOpacity','像素层透明度',0,1,.05),
  range('meshSpeed','流体 · 基础速度',0,2,.1),range('meshAudioSpeed','流体 · 音频响应最大速度',0,2,.1),range('meshDistortion','流体扭曲',0,2,.05),range('meshSwirl','流体旋涡',0,1,.05),
 ],
 monet:[
  select('backgroundSource','背景来源',[['cover-derived','封面'],['uploaded-global','自定义图片']]),
  select('backgroundLayout','布局模式',[['full-overlay','全屏叠色'],['half-pane-gradient','半屏渐变']]),
  range('backgroundHalfPaneOffsetX','图片水平偏移',-40,40,2,{backgroundLayout:'half-pane-gradient'}),
  toggle('backgroundDriftEnabled','缓慢漂移'),range('backgroundDriftStrength','漂移幅度',0,1,.05,{backgroundDriftEnabled:true}),
  range('backgroundBlurPx','背景模糊',0,60,2),range('backgroundSaturation','饱和度',0,2,.05),range('backgroundGrayscale','去色',0,1,.02),
  range('backgroundOverlayOpacity','主题叠色强度',0,1,.02),range('backgroundWash','水洗重着色',0,1,.02),toggle('backgroundStreaksEnabled','竖向纹理'),
  select('backgroundWashColorMode','水洗色彩',[['theme','主题色'],['custom','自定义']]),
  {key:'backgroundWashCustomColor',label:'自定义水洗色',type:'color',when:{backgroundWashColorMode:'custom'}},
 ],
 nomand:[
  select('imageSource','图片来源',[['cover-derived','封面'],['uploaded-global','自定义图片']]),
  select('effect','效果',[['dithering','像素画'],['fluted-glass','纹理玻璃'],['paper-texture','纸张纹理'],['halftone-dots','半调网点'],['lens-distortion','镜头畸变']]),
  select('ditheringType','像素画图案',[['2x2','2×2'],['4x4','4×4'],['8x8','8×8']],effect('dithering')),
  range('size','网点尺寸',.5,20,.5,effect('dithering')),range('colorSteps','色阶数量',1,7,1,effect('dithering')),toggle('originalColors','保留图片原色',effect('dithering')),toggle('inverted','反转图片明度',effect('dithering')),
  range('flutedGlassSize','纹理尺寸',.1,1,.05,effect('fluted-glass')),range('flutedGlassDistortion','扭曲',0,1,.05,effect('fluted-glass')),range('flutedGlassBlur','模糊',0,1,.01,effect('fluted-glass')),
  range('paperTextureContrast','对比度',0,1,.01,effect('paper-texture')),range('paperTextureRoughness','粗糙度',0,1,.01,effect('paper-texture')),range('paperTextureFiber','纤维',0,1,.05,effect('paper-texture')),
  range('halftoneDotsSize','网点尺寸',.1,1,.05,effect('halftone-dots')),range('halftoneDotsRadius','网点半径',.1,2,.05,effect('halftone-dots')),range('halftoneDotsContrast','对比度',0,1,.05,effect('halftone-dots')),toggle('halftoneDotsOriginalColors','保留图片原色',effect('halftone-dots')),toggle('halftoneDotsInverted','反转图片明度',effect('halftone-dots')),
  range('lensDistortionSpread','色彩分离',0,1,.05,effect('lens-distortion')),range('lensDistortionBulge','镜头膨胀',-1,1,.05,effect('lens-distortion')),range('lensDistortionDispersion','色彩色散',0,1,.05,effect('lens-distortion')),
  toggle('overlayEnabled','可读性叠色'),range('overlayOpacity','叠色透明度',0,1,.05,{overlayEnabled:true}),
 ],
 sora:[toggle('blank','完全空白')],
 url:[],
};

export function normalizeBackgroundTuning(mode,value={}) {
 const defaults=BACKGROUND_DEFAULTS[mode] || BACKGROUND_DEFAULTS.latent,result={...defaults};
 if (mode==='url') {
  const seen=new Set();
  result.items=(Array.isArray(value.items)?value.items:[]).slice(0,30).flatMap(item=>{
   try {const url=new URL(item.url);if(!['http:','https:'].includes(url.protocol)||!item.id||seen.has(item.id))return [];seen.add(item.id);return [{id:String(item.id).slice(0,100),url:url.href,note:String(item.note||url.hostname).slice(0,180)}];} catch {return [];}
  });
  result.selectedId=result.items.some(item=>item.id===value.selectedId)?value.selectedId:null;
  return result;
 }
 for(const control of BACKGROUND_CONTROLS[mode] || []) {
  const raw=value[control.key];if(raw===undefined)continue;
  if(control.type==='toggle'&&typeof raw==='boolean')result[control.key]=raw;
  if(control.type==='range'&&Number.isFinite(raw))result[control.key]=Math.max(control.min,Math.min(control.max,raw));
  if(control.type==='select'&&control.options.some(option=>option.value===raw))result[control.key]=raw;
  if(control.type==='color'&&typeof raw==='string'&&/^#[0-9a-f]{6}$/i.test(raw))result[control.key]=raw;
 }
 return result;
}
