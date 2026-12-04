// Static source-derived catalog. No renderer imports or preview canvases.
export const LYRIC_STYLES=[
  {
    "id": "sonnet",
    "label": "商籁",
    "glyph": "<path d=\"M4 7V4.5h2.5M17.5 4.5H20V7M20 17v2.5h-2.5M6.5 19.5H4V17\" />\n            <path d=\"M8.5 12h7\" opacity=\"0.6\" />"
  },
  {
    "id": "tempera",
    "label": "凝彩",
    "glyph": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"6.5\" rx=\"1\" />\n            <rect x=\"4\" y=\"13.5\" width=\"16\" height=\"6.5\" rx=\"1\" opacity=\"0.45\" />\n            <path d=\"M4 12h16\" opacity=\"0.7\" />"
  },
  {
    "id": "lumiere",
    "label": "绘光",
    "glyph": "<path d=\"M10 3.5 6 15M14 3.5 18 15\" opacity=\"0.5\" />\n            <path d=\"M6 19h12\" />"
  },
  {
    "id": "classic",
    "label": "流光",
    "glyph": "<path d=\"M3 12h18\" opacity=\"0.35\" />\n            <path d=\"M3 12h8\" />"
  },
  {
    "id": "cadenza",
    "label": "心象",
    "glyph": "<circle cx=\"9.5\" cy=\"12.5\" r=\"3.5\" />\n            <path d=\"M4 6.5h3.5\" opacity=\"0.45\" />\n            <path d=\"M16 8h4\" opacity=\"0.45\" />\n            <path d=\"M15 17h4.5\" opacity=\"0.45\" />"
  },
  {
    "id": "partita",
    "label": "云阶",
    "glyph": "<path d=\"M4 7h7\" />\n            <path d=\"M8.5 12h7\" opacity=\"0.7\" />\n            <path d=\"M13 17h7\" opacity=\"0.45\" />"
  },
  {
    "id": "fume",
    "label": "浮名",
    "glyph": "<path d=\"M6 7.5h9\" opacity=\"0.3\" />\n            <path d=\"M1 12h22\" />\n            <path d=\"M9 16.5h9\" opacity=\"0.3\" />"
  },
  {
    "id": "tilt",
    "label": "倾诉",
    "glyph": "<path d=\"M4 9h16\" />\n            <path d=\"M5 16.5l14-3\" opacity=\"0.55\" />"
  },
  {
    "id": "claddagh",
    "label": "回环",
    "glyph": "<ellipse cx=\"12\" cy=\"12\" rx=\"9\" ry=\"4.5\" transform=\"rotate(-18 12 12)\" />\n            <circle cx=\"18\" cy=\"9\" r=\"1.5\" fill=\"currentColor\" stroke=\"none\" />"
  },
  {
    "id": "monet",
    "label": "莫奈",
    "glyph": "<path d=\"M3 9.5h7\" />\n            <path d=\"M3 13.5h5\" opacity=\"0.55\" />\n            <rect x=\"14\" y=\"5\" width=\"7\" height=\"14\" rx=\"1.5\" opacity=\"0.55\" />"
  },
  {
    "id": "pendolo",
    "label": "时计",
    "glyph": "<circle cx=\"8\" cy=\"12\" r=\"5\" />\n            <circle cx=\"8\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\" />\n            <path d=\"M16 10h5\" opacity=\"0.55\" />\n            <path d=\"M16 14h4\" opacity=\"0.55\" />"
  },
  {
    "id": "cappella",
    "label": "群唱",
    "glyph": "<rect x=\"3\" y=\"5\" width=\"12\" height=\"6\" rx=\"3\" />\n            <rect x=\"9\" y=\"13.5\" width=\"12\" height=\"6\" rx=\"3\" opacity=\"0.5\" />"
  },
  {
    "id": "diorama",
    "label": "镜台",
    "glyph": "<rect x=\"3.5\" y=\"12\" width=\"5\" height=\"5\" rx=\"1\" opacity=\"0.45\" />\n            <rect x=\"9.5\" y=\"6\" width=\"6.5\" height=\"6.5\" rx=\"1\" />\n            <rect x=\"17\" y=\"13.5\" width=\"4\" height=\"4\" rx=\"1\" opacity=\"0.45\" />"
  },
  {
    "id": "still",
    "label": "静止",
    "glyph": "<path d=\"M5 7.5h14\" opacity=\"0.35\" />\n            <path d=\"M3 12h18\" />\n            <path d=\"M6 16.5h12\" opacity=\"0.35\" />"
  },
  {
    "id": "hanabi",
    "label": "花火",
    "glyph": "<path d=\"M12 21v-8\" opacity=\"0.5\" />\n            <path d=\"M12 9V4M12 9l3.5-3.5M12 9l-3.5-3.5M12 9h5M12 9H7M12 9l3.5 3.5M12 9l-3.5 3.5\" />"
  },
  {
    "id": "machi",
    "label": "町景",
    "glyph": "<path d=\"M4 20V11h11v9\" />\n            <path d=\"M6.5 11V8.5h6V11\" opacity=\"0.6\" />\n            <path d=\"M9 20v-4.5h3V20\" opacity=\"0.6\" />\n            <path d=\"M18 4l-1.2 3M21 6l-1.2 3M18.5 11l-1.2 3\" opacity=\"0.5\" />"
  },
  {
    "id": "nebbia",
    "label": "雾笺",
    "glyph": "<rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"1.5\" />\n            <path d=\"M7 14c2-3.5 4-3.5 5 0s3 3 5-1\" opacity=\"0.6\" />\n            <path d=\"M8 8v1.5M15.5 7.5v2\" opacity=\"0.5\" />"
  },
  {
    "id": "metaphor",
    "label": "隐喻",
    "glyph": "<circle cx=\"8\" cy=\"12\" r=\"4\" /><circle cx=\"15\" cy=\"12\" r=\"5\" opacity=\"0.6\" /><path d=\"M3 19h18\" opacity=\"0.35\" />"
  }
];
export const LYRIC_DEFAULTS={
  metaphor:{cutPace:1,cameraMotion:1,flow:1,blobs:1,halftone:1,grain:1,negative:true,flip:false,keywordColors:false,transitions:true},
  "hanabi": {
    "render": {
      "scale": "global",
      "antialias": "global"
    },
    "colorMode": "mixed",
    "sparkAmount": 1,
    "ornamentAmount": 1,
    "textMotion": 1,
    "blockOpacity": 1,
    "riseSpeed": 1,
    "spin": 1,
    "ambient": 1,
    "glow": 1,
    "bloom": 0.8,
    "chorusBloom": 1.3,
    "launches": true,
    "overlayFrame": true,
    "textOnly": false,
    "sky": 0.85,
    "collage": 1,
    "renderQuality": "full"
  },
  "machi": {
    "scene": "auto",
    "timeOfDay": "auto",
    "weather": "auto",
    "camera": "default",
    "views": {
      "konbini": {
        "azimuth": 0,
        "elevation": 0,
        "zoom": 1,
        "panX": 0,
        "panZ": 0
      },
      "station": {
        "azimuth": 0,
        "elevation": 0,
        "zoom": 1,
        "panX": 0,
        "panZ": 0
      },
      "kowloon": {
        "azimuth": 0,
        "elevation": 0,
        "zoom": 1,
        "panX": 0,
        "panZ": 0
      }
    },
    "motion": false,
    "motionSpeed": 1,
    "aperture": 8,
    "dof": 1,
    "dofRange": 1,
    "tiltShift": 0.3,
    "focus": "center",
    "focusOffset": 0,
    "simulatedBeat": true,
    "quality": {
      "renderScale": "global",
      "antialias": "global",
      "shadows": "high",
      "reflections": "high",
      "glow": true,
      "adaptive": true,
      "revision": 2
    }
  },
  "nebbia": {
    "render": {
      "scale": "global",
      "antialias": "global"
    },
    "appear": [
      "write",
      "fade"
    ],
    "fade": [
      "fog"
    ],
    "layouts": [
      "ribbon",
      "lines2",
      "lines3",
      "cross",
      "pillar",
      "header",
      "badge",
      "columns",
      "orbit"
    ],
    "behind": "night",
    "glass": "rain",
    "scenery": [
      "spot",
      "buildings",
      "lights",
      "cars",
      "road"
    ],
    "rain": "slant",
    "credits": true,
    "jitter": 0.6,
    "warp": 0.6,
    "mist": 0.75,
    "hold": 1.2,
    "refog": 4,
    "strokeWidth": 0.09,
    "writeSpeed": 1,
    "doodle": 0.3,
    "busSpeed": 1,
    "neon": 1,
    "spot": 0.5,
    "spotX": 0.8,
    "rainHit": 1,
    "rainBig": 1,
    "bump": 1,
    "jellies": 16,
    "jellySize": 1,
    "bubbles": 0.6,
    "dew": 1,
    "dewSize": 1,
    "dewGlint": 1,
    "snow": 1,
    "snowSize": 1,
    "snowMelt": 1
  },
  "sonnet": {
    "cameraIntensity": 1,
    "typographyMotion": 1,
    "mgDensity": 1,
    "showOnlyText": false,
    "showGuide": true,
    "showBackgroundMg": true,
    "showFixedGeo": true,
    "showGiantDecorativeText": true,
    "showBackgroundDecor": true,
    "enableTransitions": true,
    "outerFrameMode": "full",
    "textureResolution": 1.5,
    "postProcessEnabled": false,
    "postProcessGrain": 0.2,
    "postProcessContrast": 0,
    "postProcessRgbShift": 0,
    "postProcessHalftone": 0,
    "postProcessVignette": 0.85,
    "postProcessLensDistortion": 0.3,
    "postProcessLensDispersion": 0.6
  },
  "tempera": {
    "cameraIntensity": 1,
    "glyphMotion": 1,
    "wholeLineLyrics": false,
    "glyphSettleStretch": 0.5,
    "colorMode": "duo",
    "showBlocks": true,
    "showDecor": true,
    "showCornerMarks": true,
    "textInversion": true,
    "layerImages": [],
    "layerImageDepth": "back",
    "layerImageFrequency": 0.6,
    "enableTransitions": true,
    "textureResolution": 1.5,
    "postProcessEnabled": true,
    "postProcessTextureCompression": false,
    "postProcessGrain": 0.2,
    "postProcessContrast": 0,
    "postProcessRgbShift": 0,
    "postProcessVignette": 0.85,
    "postProcessLensDistortion": 0.3
  },
  "lumiere": {
    "lightIntensity": 1,
    "audioResponse": 1,
    "fogDensity": 1,
    "darkField": 0.75,
    "moteAmount": 1,
    "bloom": 1,
    "textBloom": 1,
    "unlitOpacity": 0.22,
    "windowNeighbors": 2,
    "decay": 1,
    "echo": 1,
    "fogOctaves": 5,
    "lineArt": true,
    "frontBokeh": true,
    "trails": true,
    "hideTrails": false,
    "seamlessTransitions": true,
    "overlayFrame": true,
    "textOnly": false,
    "keywordColors": true,
    "themeIcons": true,
    "themeColorMix": 0.3,
    "renderQuality": "full"
  },
  "classic": {
    "enableWordRotation": true,
    "breathingFloatMultiplier": 1,
    "useLegacyLayout": false,
    "wordSpacing": 0.7
  },
  "cadenza": {
    "fontScale": 1.12,
    "widthRatio": 0.72,
    "motionAmount": 1,
    "glowIntensity": 1,
    "beamIntensity": 0
  },
  "partita": {
    "showGuideLines": true,
    "useSemanticLayout": true,
    "staggerMin": 20,
    "staggerMax": 100
  },
  "fume": {
    "hidePrintSymbols": false,
    "disableGeometricBackground": true,
    "backgroundObjectOpacity": 0.5,
    "textHoldRatio": 1,
    "cameraTrackingMode": "smooth",
    "cameraSpeed": 1,
    "glowIntensity": 1,
    "heroScale": 1
  },
  "tilt": {
    "splitProbability": 0.75,
    "tiltStyleProbability": 0.35,
    "colorScheme": "default"
  },
  "claddagh": {
    "focusScaleRatio": 0.65,
    "radiusScale": 1,
    "ellipseTiltDeg": 45,
    "showAxisLine": true,
    "letterSpacingOffset": 0
  },
  "monet": {
    "keywordColoringEnabled": true,
    "showDescription": true,
    "showAudioVisualization": true,
    "audioStyle": "bar",
    "fontScale": 1.2,
    "portraitSource": "cover",
    "portraitOffsetX": 0,
    "portraitStyle": "square",
    "showPortraitDragHanger": true
  },
  "pendolo": {
    "arcRadius": 0.42,
    "arcAngleDeg": 100,
    "wheelCenterX": 0,
    "wheelCenterY": 0.5,
    "tickSnappiness": 2,
    "activeScale": 1.25,
    "showGearDecor": "subtle",
    "showCenterGradient": true,
    "showCoverOnWatchFace": false,
    "enableLineGlow": false
  },
  "cappella": {
    "showEmoMessages": true,
    "emojiPackSource": "builtin",
    "avatarSource": "cover"
  },
  "diorama": {
    "cameraSpeed": 1,
    "motionAmount": 1,
    "audioReactivity": 1,
    "geometryVisibility": {
      "enabled": true,
      "mode": "clouds",
      "strands": true,
      "blobs": true,
      "ribbons": true,
      "rings": true
    },
    "particleDensity": 576,
    "particleScale": 1,
    "particleGlowEnabled": true,
    "particleGlowIntensity": 0.65,
    "showParticles": true,
    "backgroundParticleCircumference": 28,
    "backgroundParticleRadial": 2,
    "glowEnabled": true,
    "glowIntensity": 1,
    "soulEnabled": true,
    "soulIntensity": 1,
    "soulActiveEnabled": false,
    "gradientEnabled": false,
    "gradientIntensity": 1,
    "keywordColoringEnabled": true
  },
  "still": {}
};

// Each setting is a field consumed by the upstream renderer, never a decorative-only option.
const toggle=(key,label)=>({key,label,type:'boolean'});
const range=(key,label,min=0,max=2,step=.05)=>({key,label,type:'range',min,max,step});
const choice=(key,label,values)=>({key,label,type:'select',values:values.map(v=>Array.isArray(v)?{value:v[0],label:v[1]}:{value:v,label:v})});
const post=()=>[toggle('postProcessEnabled','后处理效果'),range('postProcessGrain','胶片颗粒',0,1),range('postProcessContrast','对比度',0,1),range('postProcessRgbShift','色彩偏移',0,1),range('postProcessVignette','暗角',0,2),range('postProcessLensDistortion','镜头畸变',0,2)];
export const LYRIC_CONTROLS={
 metaphor:[range('cutPace','切镜速度',.4,2),range('cameraMotion','运镜幅度'),range('flow','墨色流动'),range('blobs','融球密度'),range('halftone','网点大小',.5,2.5),range('grain','颗粒强度'),toggle('negative','反相镜头'),toggle('flip','画面反相'),toggle('keywordColors','关键字着色'),toggle('transitions','句间转场')],
 hanabi:[choice('colorMode','配色',[['mixed','混合'],['vivid','鲜艳'],['theme','主题色']]),range('sparkAmount','火花数量'),range('ornamentAmount','装饰密度'),range('textMotion','文字动感'),range('blockOpacity','色块不透明度',0,1,.01),range('riseSpeed','升空速度'),range('spin','旋转强度'),range('ambient','环境粒子'),range('glow','火花辉光'),range('bloom','全屏辉光'),range('chorusBloom','高潮辉光'),toggle('launches','烟花升空'),toggle('overlayFrame','显示边框'),toggle('textOnly','仅显示歌词'),range('sky','夜空浓度',0,1,.01),range('collage','拼贴强度'),choice('renderQuality','画质',[['full','完整'],['balanced','平衡'],['low','节省']])],
 machi:[choice('scene','场景',[['auto','自动'],['konbini','便利店'],['station','加油站'],['kowloon','城寨酒吧']]),choice('timeOfDay','时间',[['auto','自动'],['day','白天'],['dusk','黄昏'],['night','夜间']]),choice('weather','天气',[['auto','自动'],['clear','晴天'],['rain','下雨'],['snow','下雪'],['fog','起雾']]),toggle('motion','缓慢运镜'),range('motionSpeed','运镜速度',.25,3),choice('focus','对焦位置',[['center','场景中心'],['lyrics','歌词屏'],['manual','手动']]),range('dof','景深强度'),range('dofRange','清晰范围',.1,3),range('tiltShift','移轴强度',0,1),toggle('simulatedBeat','音乐律动')],
 nebbia:[choice('behind','窗外场景',[['night','雨夜街景'],['aquarium','水族箱'],['backdrop','共用背景']]),choice('glass','玻璃',[['rain','雨窗'],['dew','凝露'],['snow','雪窗']]),choice('rain','窗外雨势',[['slant','斜雨'],['straight','直雨'],['off','无雨']]),toggle('credits','显示片尾曲名'),range('jitter','笔画扰动'),range('warp','玻璃扭曲'),range('mist','雾气浓度',0,1),range('writeSpeed','写字速度',.2,3),range('busSpeed','行车速度',0,3),range('spot','聚光灯'),range('neon','霓虹亮度'),range('rainHit','雨滴打窗'),range('rainBig','大水滴'),range('bump','车辆颠簸'),range('jellies','水母数量',0,24,1),range('jellySize','水母大小'),range('bubbles','气泡'),range('dew','凝露'),range('dewSize','凝露大小'),range('dewGlint','凝露高光'),range('snow','雪量'),range('snowSize','雪花大小'),range('snowMelt','融雪速度')],

 classic:[toggle('enableWordRotation','逐字旋转'),toggle('useLegacyLayout','使用原始排版'),range('breathingFloatMultiplier','呼吸浮动范围'),range('wordSpacing','单词间距')],
 sonnet:[range('cameraIntensity','镜头运动强度'),range('typographyMotion','文字运动强度'),range('mgDensity','图形密度'),toggle('showOnlyText','仅显示文字'),toggle('showGuide','参考线'),toggle('showBackgroundMg','背景动态图形'),toggle('showFixedGeo','固定几何图形'),toggle('showGiantDecorativeText','装饰大字'),toggle('showBackgroundDecor','背景装饰'),toggle('enableTransitions','转场动画'),choice('outerFrameMode','外框样式',[['none','无'],['frame','边框'],['full','完整']]),range('textureResolution','绘制分辨率',.5,4,.25),...post(),range('postProcessHalftone','半调网点',0,1),range('postProcessLensDispersion','色散',0,1)],
 tempera:[range('cameraIntensity','镜头运动强度'),range('glyphMotion','逐字入场强度'),toggle('wholeLineLyrics','整行歌词入场'),range('glyphSettleStretch','逐字入场时序',0,1),choice('colorMode','配色方式',[['duo','双色'],['mono','单色'],['gradient','渐变']]),toggle('showBlocks','色块构图'),toggle('showDecor','装饰图形'),toggle('showCornerMarks','边角线框'),toggle('textInversion','文字动态反色'),toggle('enableTransitions','转场动画'),range('textureResolution','绘制分辨率',.5,4,.25),toggle('postProcessTextureCompression','后处理纹理压缩'),...post()],
 lumiere:[range('lightIntensity','光强倍率',.3,2),range('audioResponse','音乐响应强度'),range('fogDensity','烟雾浓度'),range('darkField','暗场强度',0,1),range('moteAmount','浮尘数量'),range('bloom','图形辉光'),range('textBloom','文字辉光'),range('unlitOpacity','未唱字透明度',.05,.6,.01),choice('windowNeighbors','相邻歌词',[[1,'上一行'],[2,'前后两行']]),range('decay','崩解强度'),range('echo','背景歌词亮度'),range('fogOctaves','烟雾细节',2,6,1),toggle('lineArt','线稿'),toggle('frontBokeh','前景散景'),toggle('trails','使用轨迹换位'),toggle('hideTrails','隐藏轨迹线'),toggle('seamlessTransitions','无缝轨迹过渡'),toggle('overlayFrame','画框'),toggle('textOnly','仅显示歌词文字'),toggle('keywordColors','关键字着色'),toggle('themeIcons','主题图标'),range('themeColorMix','主题色占比',0,1),choice('renderQuality','画质',[['full','完整'],['balanced','平衡'],['low','节省']])],
 cadenza:[range('fontScale','字体缩放',.7,1.5),range('widthRatio','歌词宽度',.4,.95),range('motionAmount','运动幅度',0,2),range('glowIntensity','文字光晕',0,2)],
 partita:[toggle('showGuideLines','参考线'),toggle('useSemanticLayout','语义分行'),range('staggerMin','最小行错位',0,180,5),range('staggerMax','最大行错位',0,180,5)],
 fume:[toggle('hidePrintSymbols','隐藏印刷符号'),toggle('disableGeometricBackground','关闭几何背景'),range('backgroundObjectOpacity','背景图形透明度',0,1),range('textHoldRatio','文字停留比例',0,1),choice('cameraTrackingMode','镜头跟随',[['smooth','平滑'],['stepped','阶梯']]),range('cameraSpeed','镜头速度',.55,1.85),range('glowIntensity','辉光强度',0,1.8),range('heroScale','主体缩放',.82,1.32)],
 tilt:[range('splitProbability','分行概率',0,1),range('tiltStyleProbability','倾斜概率',0,1),choice('colorScheme','文字配色',[['default','标准'],['swap','交换'],['accentAll','强调色'],['primaryAll','主色']])],
 claddagh:[range('focusScaleRatio','焦点文字缩放',0,1.5),range('radiusScale','环绕半径',.5,1.5),range('ellipseTiltDeg','椭圆倾角',0,60,1),toggle('showAxisLine','显示轴线'),range('letterSpacingOffset','字间距偏移',-5,20,.5)],
 monet:[toggle('keywordColoringEnabled','关键字着色'),toggle('showDescription','显示描述'),toggle('showAudioVisualization','音频可视化'),choice('audioStyle','音频样式',[['bar','条形'],['line','曲线']]),range('fontScale','字体缩放',.7,1.5),range('portraitOffsetX','封面水平位置',-150,0,2),choice('portraitStyle','封面样式',[['square','方形'],['rectangular','长方形']]),toggle('showPortraitDragHanger','封面拖动挂点')],
 pendolo:[range('arcRadius','轮盘半径',.25,.8,.01),range('arcAngleDeg','弧线角度',40,160,1),range('wheelCenterX','轮心水平位置',-.3,.5,.01),range('wheelCenterY','轮心垂直位置',.2,.8,.01),range('tickSnappiness','轮盘跳动速度',.5,2),range('activeScale','当前行缩放',1,1.6),choice('showGearDecor','齿轮装饰',[['none','无'],['subtle','轻量'],['full','完整']]),toggle('showCenterGradient','中心渐变'),toggle('showCoverOnWatchFace','表盘显示封面'),toggle('enableLineGlow','歌词光晕')],
 cappella:[toggle('showEmoMessages','表情消息'),choice('avatarSource','头像来源',[['cover','歌曲封面'],['builtin','内置头像'],['color','纯色']])],
 diorama:[range('cameraSpeed','镜头速度',.55,1.85),range('motionAmount','运动幅度',.4,1.6),range('audioReactivity','音乐响应',0,1.5),toggle('geometryVisibility.enabled','点云图形'),choice('geometryVisibility.mode','点云模式',[['clouds','图形编排'],['corridor','点云隧道']]),toggle('geometryVisibility.strands','建筑图形'),toggle('geometryVisibility.blobs','圆柱图形'),toggle('geometryVisibility.ribbons','棱晶图形'),toggle('geometryVisibility.rings','环状图形'),range('particleDensity','点云密度',96,1536,24),range('particleScale','点云缩放',.65,1.6),toggle('particleGlowEnabled','点云光晕'),range('particleGlowIntensity','点云光晕强度',.1,1.5),toggle('showParticles','背景粒子'),range('backgroundParticleCircumference','粒子圆周密度',4,48,2),range('backgroundParticleRadial','粒子径向密度',1,4,1),toggle('glowEnabled','辉光跟唱'),range('glowIntensity','跟唱辉光强度',.1,1.5),toggle('soulEnabled','灵魂出窍跟唱'),range('soulIntensity','灵魂出窍强度',.1,1.5),toggle('soulActiveEnabled','当前字漂移'),toggle('gradientEnabled','渐变跟唱'),range('gradientIntensity','渐变强度',.1,1.5),toggle('keywordColoringEnabled','关键字着色')],
 still:[]
};
export const lyricStyle=id=>LYRIC_STYLES.find(style=>style.id===id)||LYRIC_STYLES[3];
export const glyphSvg=glyph=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+glyph+'</svg>';
export const settingValue=(object,key)=>key.split('.').reduce((value,part)=>value?.[part],object);
export function setSetting(object,key,value){const parts=key.split('.');let parent=object;for(const part of parts.slice(0,-1)){parent[part]={...parent[part]};parent=parent[part];}parent[parts.at(-1)]=value;}
export function cleanTuning(raw,defaults,controls){const result=structuredClone(defaults);for(const field of controls){const value=settingValue(raw,field.key),fallback=settingValue(defaults,field.key);let cleaned=fallback;if(field.type==='boolean')cleaned=typeof value==='boolean'?value:fallback;else if(field.type==='select')cleaned=field.values.some(item=>item.value===value)?value:fallback;else if(field.type==='range'){cleaned=typeof value==='number'&&Number.isFinite(value)?Math.min(field.max,Math.max(field.min,value)):fallback;if(field.step>=1)cleaned=Math.round(cleaned);}else if(field.type==='text')cleaned=typeof value==='string'?value.slice(0,2048):fallback;setSetting(result,field.key,cleaned);}return result;}
