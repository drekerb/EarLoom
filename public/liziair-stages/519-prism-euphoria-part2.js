
"use strict";

/* ============================================================
   519 · 琉璃幻境 / Prism Euphoria
   极光流体 shader + 水晶棱镜折射 + 逐字光尘消散
   ============================================================ */

/* ---------- 0) 自检口：脚本最外层，无条件 ---------- */
var S = {
  lines: [],
  idx: -1,
  t: 0,
  playing: true,
  frames: 0,
  js: 0,
  err: "",
  gl: true
};

var RM = false;
try {
  RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
} catch (e) { RM = false; }

var LZ = {
  accent: [150, 165, 255],
  coverPalette: false,
  coverColors: null,
  palette: [[150, 220, 255], [180, 150, 255], [255, 246, 230], [30, 46, 92]],
  W: 1440, H: 900, DPR: 1,
  curIdx: -2,
  spans: [],
  lineEl: null,
  ghostPrev: null,
  ghostNext: null,
  metaEl: null,
  booted: false,
  parts: [],
  motes: [],
  perf: { level: 0, bass: 0, mid: 0, treble: 0, bpm: 0, beat: 0, tlevel: 0, tbass: 0, tmid: 0, ttreble: 0 },
  camTheta: 0.7,
  camPitch: 0.1,
  lastTickAt: 0,
  glReady: false,
  now: 0,
  /* 本机壁纸背景状态：on 是面板开关；tex 是已接管的背景纹理（图片或 VideoTexture）；
     video 是唯一复用的隐藏 <video>，关闭时只停播/清 src，不重复创建；
     dummy 常驻 1x1 兜底，保证 uWallOn=0 时采样器也有合法绑定；
     failed 用来区分「没试过」和「试过但失败」，失败后下次开关才允许重试，不做轮询；
     timer 保存本轮 8s 超时句柄，关闭/重建时能及时清掉 */
  wall: { on: true, tex: null, dummy: null, video: null, loading: false, failed: false, token: 0, aspect: 1, timer: 0 }
};

window.__stage = function () {
  var i = S.idx;
  var ln = (i >= 0 && S.lines && S.lines[i]) ? S.lines[i] : null;
  return {
    lines: S.lines.length,
    idx: i,
    t: S.t,
    playing: S.playing,
    frames: S.frames,
    js: Math.round(S.js * 100) / 100,
    err: S.err,
    text: (ln && ln.text != null) ? String(ln.text) : "",
    gl: true,
    rm: RM
  };
};

/* ---------- 形态设置面板：宿主在 ready 后直接读 window.__stagePanel ---------- */
window.__stagePanel = {
  title: "琉璃幻境",
  items: [
    /* 默认开：没装 WE（Android/iOS）时接口 501/失败，加载会静默跳过、不改观感；
       有壁纸时整块背景直接换成当前壁纸（视频/图片），中间的棱镜/文字层保持不动。 */
    { key: "wallBkg", label: "本机壁纸背景", type: "switch", def: true },
    { key: "coverPalette", label: "封面取色背景", type: "switch", def: false }
  ]
};

/* Android 没有 Wallpaper Engine：面板不出现壁纸项，运行时不请求 /api/wallpaper */
if (window.__liziAndroid) {
  window.__stagePanel.items = window.__stagePanel.items.filter(function (it) { return it.key !== "wallBkg"; });
}

/* ---- 统一「震动」开关：宿主在 ready 后同步读取 ---- */
window.__liziShake = true;
if (!window.__stagePanel.items.some(function (it) { return it.key === "shake"; })) {
  window.__stagePanel.items.push({ key: "shake", label: "震动", type: "switch", def: true });
}
addEventListener('message', function (e) {
  var d = e.data;
  if (!d || d.__c100 !== 1 || d.type !== 'setting' || !d.payload) return;
  if (d.payload.key === 'shake') window.__liziShake = d.payload.value !== false;
});

/* ---------- 1) ready：第一个 rAF 无条件发，只发一次 ---------- */
var readySent = false;
function sendReady() {
  if (readySent) return;
  readySent = true;
  try {
    parent.postMessage({ __c100: 1, type: "ready" }, "*");
  } catch (e) { /* 顶层打开时也可能失败，忽略 */ }
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- 2) 小工具 ---------- */
function $(id) { return document.getElementById(id); }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function clamp01(v) { return clamp(v, 0, 1); }
function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }

var lastErrAt = -1e9;
function reportErr(e) {
  var msg = String((e && e.message) || e || "error");
  S.err = msg;
  var now = (window.performance && performance.now) ? performance.now() : Date.now();
  if (now - lastErrAt > 1000) {
    lastErrAt = now;
    try { console.error("[519]", e); } catch (_e) {}
  }
}

function hsl2rgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  var r, g, b;
  if (s === 0) { r = g = b = l; }
  else {
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p = 2 * l - q;
    var hk = function (t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    r = hk(h + 1 / 3); g = hk(h); b = hk(h - 1 / 3);
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function rgb2hue(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  var d = mx - mn;
  if (d < 1e-5) return 220;
  var h;
  if (mx === r) h = ((g - b) / d) % 6;
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return (h + 360) % 360;
}

/* rgb → 色相/饱和度/亮度（0..1），封面取色用 */
function rgb2hsl(r, g, b){
  r /= 255; g /= 255; b /= 255;
  var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  var l = (mx + mn) / 2, h = 0, s = 0;
  if (mx !== mn){
    var d = mx - mn;
    s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: (h + 360) % 360, s: s, l: l };
}

/* ---------- 封面取色：5 档亮度色阶（供封面取色背景使用） ---------- */
function coverSrc(u) {
  if (!u) return '';
  u = String(u);
  if (u.charAt(0) === '/') return u;
  if (/^https?:\/\//i.test(u)) {
    if (u.indexOf(location.origin) === 0) return u;
    return '/api/img?url=' + encodeURIComponent(u.indexOf('?') >= 0 ? u : u + '?param=640y640');
  }
  return '';
}

function extractCoverStops(img) {
  if (!img) return null;
  var w = 48, h = 48;
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  var g = null;
  try { g = c.getContext('2d', { willReadFrequently: true }); } catch (e) { g = null; }
  if (!g) return null;
  try { g.drawImage(img, 0, 0, w, h); } catch (e) { return null; }
  var data;
  try { data = g.getImageData(0, 0, w, h).data; } catch (e) { return null; }
  var px = [];
  for (var i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    var r = data[i], gg = data[i + 1], bb = data[i + 2];
    px.push([r, gg, bb, 0.2126 * r + 0.7152 * gg + 0.0722 * bb]);
  }
  if (!px.length) return null;
  px.sort(function (a, b) { return a[3] - b[3]; });
  var out = [];
  for (var k = 0; k < 5; k++) {
    var start = Math.floor(px.length * k / 5);
    var end = Math.floor(px.length * (k + 1) / 5);
    if (end <= start) end = Math.min(px.length, start + 1);
    var sr = 0, sg = 0, sb = 0, n = 0;
    for (var j = start; j < end; j++) {
      sr += px[j][0]; sg += px[j][1]; sb += px[j][2]; n++;
    }
    var col = n ? [sr / n, sg / n, sb / n] : [128, 128, 128];
    if (k === 0) col = [col[0] * .5, col[1] * .5, col[2] * .5];                 // mix 黑 .5
    if (k === 4) col = [col[0] * .75 + 63.75, col[1] * .75 + 63.75, col[2] * .75 + 63.75]; // mix 白 .25
    out.push([Math.round(col[0]), Math.round(col[1]), Math.round(col[2])]);
  }
  return out;
}

function loadCoverPalette(u) {
  var src = coverSrc(u);
  if (!src) return;
  var img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = function () {
    var stops = null;
    try { stops = extractCoverStops(img); } catch (e) { stops = null; }
    if (!stops || stops.length < 5) return;
    LZ.coverColors = stops;
    if (LZ.coverPalette) buildPalette(LZ.accent);
  };
  img.onerror = function () {};
  img.src = src;
}

function buildPalette(accent) {
  var a = (Array.isArray(accent) && accent.length >= 3) ? accent : [150, 165, 255];
  var r = clamp(Math.round(num(a[0], 150)), 0, 255);
  var g = clamp(Math.round(num(a[1], 165)), 0, 255);
  var b = clamp(Math.round(num(a[2], 255)), 0, 255);
  if (r + g + b < 14) { r = 150; g = 165; b = 255; }
  LZ.accent = [r, g, b];
  var chsl = rgb2hsl(r, g, b);
  if (!LZ.coverPalette) {
    var hue = rgb2hue(r, g, b);
    var shift = clamp((hue - 225) * 0.16, -26, 26);
    LZ.palette = [
      hsl2rgb(187 + shift, 0.72, 0.63),   // 冰川青
      hsl2rgb(272 + shift * 0.8, 0.62, 0.60), // 幻彩紫
      hsl2rgb(42 + shift * 0.3, 0.30, 0.92),  // 珍珠白
      hsl2rgb(224 + shift * 0.5, 0.66, 0.10)  // 深空蓝
    ];
  } else if (LZ.coverColors && LZ.coverColors.length >= 5) {
    /* 封面五档亮度色阶 → 背景四色；灰度封面保持银灰/石墨，绝不回退签名蓝紫 */
    var pickCover = function (stop, lmin, lmax) {
      var c = LZ.coverColors[stop];
      var cs = rgb2hsl(c[0], c[1], c[2]);
      var sat = clamp(cs.s * 1.2 + .03, 0, .9);
      /* s≈0 时色相无意义，用 220 给 ±.03 的极轻冷调，避免偏暖 */
      var chue = cs.s < .02 ? 220 : cs.h;
      return hsl2rgb(chue, sat, clamp(cs.l, lmin, lmax));
    };
    LZ.palette = [
      pickCover(3, .32, .75),   // 亮中（uC1）
      pickCover(2, .26, .68),   // 中（uC2）
      pickCover(4, .80, .97),   // 高光（uC3）
      pickCover(0, .04, .26)    // 深（uC4）
    ];
  } else if (chsl.s >= .08) {
    /* 封面图还没到：先按 accent 色相生成，取到封面后再覆盖 */
    var hue = chsl.h;
    var s0 = clamp(chsl.s, .45, .85);
    var l0 = clamp(chsl.l, .34, .62);
    LZ.palette = [
      hsl2rgb(hue, s0, l0),                          // 封面主色
      hsl2rgb(hue + 34, s0 * .88, clamp(l0 * .96, .3, .6)),  // 邻近色
      hsl2rgb(hue + 6, .24, .93),                    // 珍珠白（带主色相）
      hsl2rgb(hue - 26, Math.min(.7, s0 * .8), .11)  // 深空
    ];
  } else {
    /* 无色相 accent：用明度做中性色板，绝不回退签名蓝紫 */
    var nl = clamp(chsl.l, .18, .78);
    LZ.palette = [
      hsl2rgb(220, .02, clamp(nl + .18, .30, .78)),
      hsl2rgb(220, .03, clamp(nl - .12, .15, .55)),
      hsl2rgb(220, .015, .94),
      hsl2rgb(222, .05, .07)
    ];
  }
  if (LZ.bgUniforms) {
    LZ.bgUniforms.uC1.value.setRGB(LZ.palette[0][0] / 255, LZ.palette[0][1] / 255, LZ.palette[0][2] / 255);
    LZ.bgUniforms.uC2.value.setRGB(LZ.palette[1][0] / 255, LZ.palette[1][1] / 255, LZ.palette[1][2] / 255);
    LZ.bgUniforms.uC3.value.setRGB(LZ.palette[2][0] / 255, LZ.palette[2][1] / 255, LZ.palette[2][2] / 255);
    LZ.bgUniforms.uC4.value.setRGB(LZ.palette[3][0] / 255, LZ.palette[3][1] / 255, LZ.palette[3][2] / 255);
  }
  if (LZ.prismMats) {
    for (var i = 0; i < LZ.prismMats.length; i++) {
      var pc = LZ.palette[i % LZ.palette.length];
      if (LZ.prismMats[i] && LZ.prismMats[i].uniforms && LZ.prismMats[i].uniforms.uTint) {
        LZ.prismMats[i].uniforms.uTint.value.setRGB(pc[0] / 255, pc[1] / 255, pc[2] / 255);
      }
    }
  }
}
buildPalette(LZ.accent);

/* ---------- 2b) 本机壁纸背景（可选） ----------
   目标：整块背景主画面直接换成本机 Wallpaper Engine 当前壁纸（视频或图片），
   不是低比例淡叠。中间棱镜/文字层仍从 rtBg 取背景，折射会自动跟着壁纸走。
   没有 WE（Android/iOS 会 501/失败）或加载超时：静默回退原极光，
   观感与本次修改前完全一致。只在初始化/开关打开时各取一次，不做轮询。 */
function applyWallUniforms() {
  var W = LZ.wall, U = LZ.bgUniforms;
  if (!W || !U) return;
  /* 没有真纹理时继续绑 1x1 兜底，避免部分驱动在 uWallOn=0 时采样器未绑定报错 */
  U.uWallTex.value = W.tex || W.dummy || U.uWallTex.value;
  /* 只有「开关打开 + 纹理就绪」才切到壁纸；否则 shader 走原极光路径 */
  U.uWallOn.value = (W.on && W.tex) ? 1 : 0;
  U.uWallAspect.value = W.aspect || 1;
}

/* 停止唯一那条隐藏视频；releaseSrc=true 时清掉 src 并 load()，
   让解码器和缓冲真正释放（关闭开关/回退极光时用） */
function stopWallVideo(releaseSrc) {
  var W = LZ.wall;
  var v = W.video;
  if (!v) return;
  /* 清掉本轮事件回调：避免复用元素时旧回调再触发一次回退 */
  v.onloadeddata = null;
  v.oncanplay = null;
  v.onerror = null;
  try { v.pause(); } catch (e) {}
  if (releaseSrc) {
    try {
      v.removeAttribute("src");
      v.load();
    } catch (e2) {}
  }
}

/* lazy 创建隐藏 <video>：全程只创建一次，后续换壁纸复用同一个元素。
   不能 display:none（部分浏览器会停更 VideoTexture 的帧），
   所以放到屏幕外 + 2px + 透明：不可见但仍在正常解码。 */
function ensureWallVideo() {
  var W = LZ.wall;
  if (W.video) return W.video;
  if (typeof document === "undefined") return null;
  var v = document.createElement("video");
  v.muted = true;
  v.loop = true;
  v.autoplay = true;
  v.setAttribute("muted", "");
  v.setAttribute("loop", "");
  v.setAttribute("playsinline", "");
  v.setAttribute("autoplay", "");
  v.setAttribute("aria-hidden", "true");
  v.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  try { document.body.appendChild(v); } catch (e) { return null; }
  W.video = v;
  return v;
}

/* 释放当前背景纹理并停掉视频；开关关闭/回退极光时调用 */
function releaseWallMedia() {
  var W = LZ.wall;
  if (W.tex) {
    try { W.tex.dispose(); } catch (e) {}
    W.tex = null;
  }
  W.aspect = 1;
  stopWallVideo(true);
  applyWallUniforms();
}

/* 作废在途请求：token 一变，所有晚到的回调都会自己放弃 */
function cancelWallLoad() {
  var W = LZ.wall;
  W.token++;
  W.loading = false;
  if (W.timer) { clearTimeout(W.timer); W.timer = 0; }
}

/* 静态预览：图片/动图壁纸走这里；视频失败时也作为第一层回退 */
function loadWallImage(d, finish) {
  var T = window.THREE;
  var url = (typeof d.preview === "string" && d.preview) ? d.preview : "/api/wallpaper/preview";
  var pt = String(d.previewType || "").toLowerCase();
  /* mp4/webm 预览不能直接当纹理采样：直接交给极光回退 */
  if (pt === "mp4" || pt === "webm") { finish(null); return; }
  var joiner = url.indexOf("?") >= 0 ? "&" : "?";
  var loader = new T.TextureLoader();
  loader.setCrossOrigin("anonymous");
  /* 时间戳防浏览器复用旧预览；接口忽略未知参数 */
  loader.load(url + joiner + "_t=" + Date.now(),
    function (tex) { finish(tex, d, false); },
    undefined,
    function () { finish(null); });
}

/* 视频：复用隐藏 <video>，metadata/canplay 后建 VideoTexture。
   自动播放失败或 onerror 时先回退图片预览，图片也不成再交给极光。 */
function loadWallVideo(d, token, finish) {
  var W = LZ.wall, T = window.THREE;
  var v = ensureWallVideo();
  var base = (typeof d.media === "string" && d.media) ? d.media : "/api/wallpaper/media";
  if (!v) { loadWallImage(d, finish); return; }
  /* 当前壁纸接口固定是 /api/wallpaper/media：换壁纸后路径不变，
     必须加时间戳，否则浏览器会继续播旧流 */
  var joiner = base.indexOf("?") >= 0 ? "&" : "?";
  var src = base + joiner + "_t=" + Date.now();
  var done = false;

  function fallbackImage() {
    if (token !== W.token) return;
    /* 视频不可用：静默改用静态预览；预览也不行就 finish(null) 回退极光 */
    loadWallImage(d, finish);
  }

  function onFail() {
    if (done || token !== W.token) return;
    done = true;
    fallbackImage();
  }

  function onReady() {
    if (done || token !== W.token) return;
    if (!v.videoWidth || !v.videoHeight) return;
    done = true;
    v.onloadeddata = null;
    v.oncanplay = null;
    v.onerror = null;
    finish(new T.VideoTexture(v), d, true);
  }

  v.onloadeddata = onReady;
  v.oncanplay = onReady;
  v.onerror = onFail;

  /* 复用元素但地址变了才重设 src；src 带时间戳，重读时一定会换流 */
  if (v.getAttribute("src") !== src) {
    v.src = src;
    v.load();
  }
  /* 有些浏览器光靠 autoplay 属性不开播，这里显式 play()；
     被自动播放策略拦下时走图片/极光回退 */
  var pr = null;
  try { pr = v.play(); } catch (e) {}
  if (pr && pr.catch) {
    pr.catch(function () {
      setTimeout(function () {
        if (token !== W.token || !v.paused) return;
        /* 帧已就绪但播放被拦：撤掉视频纹理，不显示冻结帧 */
        if (done && W.tex && W.tex.isVideoTexture) {
          try { W.tex.dispose(); } catch (e) {}
          W.tex = null;
          W.aspect = 1;
          applyWallUniforms();
        }
        done = false;
        onFail();
      }, 900);
    });
  }
  /* 缓存命中时事件可能已经错过，补一次就绪判断 */
  if (v.readyState >= 2) onReady();
}

function loadWallpaper(force) {
  var W = LZ.wall;
  if (!W) return;
  /* Android 没有 Wallpaper Engine：不请求 /api/wallpaper，也不报错 */
  if (window.__liziAndroid) { W.on = false; applyWallUniforms(); return; }
  var T = window.THREE;
  /* GL 没建好就不发请求（initGL 末尾会再调一次）；移动端 GL 失败则永远不请求 */
  if (!T || !LZ.bgUniforms || !W.on) return;
  if (W.loading) return;
  /* 已有纹理就复用：只有明确要求重读（打开开关）时才重新取 */
  if (W.tex && !force) { applyWallUniforms(); return; }
  if (W.failed && !force) return;
  if (typeof fetch !== "function") { W.failed = true; return; }

  cancelWallLoad(); /* 清掉上一轮的 timer/token 残留 */
  W.loading = true;
  W.failed = false;
  var token = ++W.token;
  var settled = false;

  function finish(tex, meta, isVideo) {
    if (settled) return;
    if (token !== W.token) {
      /* 已被超时/关闭/新一轮请求取代：晚到的纹理要销毁，避免显存泄漏。
         视频元素不在这里停：它可能已被更新的一轮加载接管 */
      if (tex) { try { tex.dispose(); } catch (e) {} }
      return;
    }
    settled = true;
    clearTimeout(W.timer);
    W.timer = 0;
    W.loading = false;
    if (!tex) {
      W.failed = true;
      /* 没有可显示纹理：停掉可能还在尝试的半成品视频，释放解码器；
         已有旧壁纸则保留，不因一次重读失败而黑屏 */
      if (!W.tex) stopWallVideo(true);
      applyWallUniforms();
      return;
    }

    var oldTex = W.tex;
    if (oldTex && oldTex !== tex) { try { oldTex.dispose(); } catch (e) {} }
    W.tex = tex;
    var im = tex.image || {};
    var iw = num(im.naturalWidth, 0) || num(im.videoWidth, 0) || num(im.width, 0) || (meta ? num(meta.width, 0) : 0);
    var ih = num(im.naturalHeight, 0) || num(im.videoHeight, 0) || num(im.height, 0) || (meta ? num(meta.height, 0) : 0);
    W.aspect = (iw > 0 && ih > 0) ? iw / ih : (W.aspect || 1);
    /* 非 2 次幂的图片/视频纹理在 WebGL1 不能生成 mipmap：夹边 + 线性过滤最稳 */
    tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
    tex.minFilter = T.LinearFilter;
    tex.magFilter = T.LinearFilter;
    tex.generateMipmaps = false;
    W.failed = false;
    applyWallUniforms();
    /* 换成静态图时旧视频不再需要：暂停并清 src，释放解码器 */
    if (!isVideo) stopWallVideo(true);
  }

  var timer = setTimeout(function () {
    /* 接口/解码挂住时的兜底：只放弃这一轮，已有旧纹理则保持不动 */
    if (token !== W.token) return;
    W.token++;
    W.loading = false;
    W.timer = 0;
    W.failed = true;
    /* 本轮还没接管画面：把半成品视频停掉；已有旧壁纸则继续显示 */
    if (!W.tex) stopWallVideo(true);
    applyWallUniforms();
  }, 8000);
  W.timer = timer;

  fetch("/api/wallpaper", { cache: "no-store", credentials: "same-origin" })
    .then(function (r) { return (r && r.ok) ? r.json() : null; })
    .then(function (d) {
      if (token !== W.token) return;
      if (!d || d.ok === false) { finish(null); return; }
      var kind = String(d.kind || "");
      if (kind === "video") {
        loadWallVideo(d, token, finish);
      } else if (kind === "image" || kind === "gif") {
        /* 图片/动图壁纸用静态预览，cover-fit 在 shader 里完成 */
        loadWallImage(d, finish);
      } else {
        /* 无壁纸/未知类型：回退极光 */
        finish(null);
      }
    })
    .catch(function () { finish(null); });
}

/* 宿主只发 key/value，持久化在宿主那边；这里只把值落到运行状态 */
function applySetting(key, value) {
  if (key === "coverPalette") {
    var cp = !!value;
    if (LZ.coverPalette === cp) return;
    LZ.coverPalette = cp;
    buildPalette(LZ.accent);
    return;
  }
  if (key === "wallBkg") {
    var on = !!value;
    if (LZ.wall.on === on) { applyWallUniforms(); return; }
    LZ.wall.on = on;
    if (!on) {
      /* 关闭：立刻回到极光；作废在途请求，dispose 纹理并停掉视频
         （releaseWallMedia 内部会同步 applyWallUniforms） */
      cancelWallLoad();
      releaseWallMedia();
      return;
    }
    applyWallUniforms(); /* 纹理就绪前保持极光，不黑屏 */
    /* 打开时重新读一次当前壁纸：用户可能刚在 WE 里换过壁纸。切换即时生效，不轮询 */
    loadWallpaper(true);
  }
}

/* ---------- 3) 画布与尺寸 ---------- */
var cv3d = $("cv3d");
var fxc = $("fx");
var fx2d = fxc.getContext("2d");
LZ.lineEl = $("line");
LZ.ghostPrev = $("ghostPrev");
LZ.ghostNext = $("ghostNext");
LZ.metaEl = $("meta");

function resize() {
  var w = window.innerWidth, h = window.innerHeight;
  if (!isFinite(w) || w <= 0) w = 1440;
  if (!isFinite(h) || h <= 0) h = 900;
  LZ.W = w; LZ.H = h;
  LZ.DPR = Math.min(2, window.devicePixelRatio || 1);

  if (LZ.renderer) {
    LZ.renderer.setPixelRatio(LZ.DPR);
    LZ.renderer.setSize(w, h, false);
  }
  if (LZ.prismCam) {
    LZ.prismCam.aspect = w / h;
    LZ.prismCam.updateProjectionMatrix();
  }
  if (LZ.bgUniforms) LZ.bgUniforms.uAspect.value = w / h;
  if (LZ.finalUniforms) LZ.finalUniforms.uAspect.value = w / h;

  fxc.width = Math.max(1, Math.round(w * LZ.DPR));
  fxc.height = Math.max(1, Math.round(h * LZ.DPR));
  fx2d.setTransform(LZ.DPR, 0, 0, LZ.DPR, 0, 0);

  if (LZ.glReady) resizeGL();
  seedMotes();
}
window.addEventListener("resize", resize);

/* ---------- 4) 用户活动转发 ---------- */
var lastMoveAt = 0;
function forwardActivity() {
  var now = Date.now();
  if (now - lastMoveAt < 120) return;
  lastMoveAt = now;
  try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
}
window.addEventListener("mousemove", forwardActivity, { passive: true });
window.addEventListener("pointerdown", forwardActivity, { passive: true });
window.addEventListener("keydown", function (ev) {
  if (ev && (ev.code === "Space" || ev.key === " " || ev.key === "Spacebar")) {
    try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch (e) {}
  }
});

/* ============================================================
   5) 歌词引擎（逐字时间、相对/绝对兼容、消散粒子）
   ============================================================ */

function idxAt(t) {
  var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi) {
    var m = (lo + hi) >> 1;
    var mt = a[m] && isFinite(a[m].t) ? a[m].t : 0;
    if (mt <= t + 0.02) { best = m; lo = m + 1; }
    else hi = m - 1;
  }
  return best;
}

function lineCharTimes(line) {
  var text = (line && line.text != null) ? String(line.text) : "";
  var chars = Array.from(text);
  var n = chars.length;
  var out = [];
  var cs = (line && Array.isArray(line.chars)) ? line.chars : null;
  if (cs && cs.length) {
    var first = cs[0];
    var firstT = (first && first.t != null && isFinite(Number(first.t))) ? Number(first.t) : null;
    var rel = firstT != null && firstT < line.t - 0.08;
    for (var i = 0; i < n; i++) {
      var j = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
      var rec = cs[j];
      var ct = (rec && rec.t != null) ? Number(rec.t) : NaN;
      if (isFinite(ct)) out.push(rel ? line.t + ct : ct);
      else out.push(null);
    }
    return out;
  }
  var d = (line && line.dur > 0) ? line.dur : 3.4;
  for (var k = 0; k < n; k++) out.push(line.t + d * 0.86 * k / Math.max(1, n));
  return out;
}

function renderLine(i) {
  var el = LZ.lineEl;
  if (!el) return;
  el.innerHTML = "";
  LZ.spans = [];
  var line = (i >= 0 && S.lines[i]) ? S.lines[i] : null;
  if (!line || !line.text) return;
  var chars = Array.from(String(line.text));
  var times = lineCharTimes(line);
  for (var k = 0; k < chars.length; k++) {
    var sp = document.createElement("span");
    sp.className = "ch";
    sp.textContent = chars[k] === " " ? " " : chars[k];
    var tt = times[k];
    var rec = { el: sp, t: (tt != null && isFinite(tt)) ? tt : null, on: false };
    if (rec.t != null && S.t >= rec.t - 0.02) {
      sp.classList.add("on");
      rec.on = true;
    }
    el.appendChild(sp);
    LZ.spans.push(rec);
  }
}

function updateGhosts() {
  var prevLine = (LZ.curIdx > 0) ? S.lines[LZ.curIdx - 1] : null;
  var nextIdx = LZ.curIdx + 1;
  var nextLine = (nextIdx >= 0 && nextIdx < S.lines.length) ? S.lines[nextIdx] : null;
  if (LZ.ghostPrev) {
    LZ.ghostPrev.textContent = (prevLine && prevLine.text) ? String(prevLine.text) : "";
    LZ.ghostPrev.classList.toggle("show", !!(prevLine && prevLine.text));
  }
  if (LZ.ghostNext) {
    LZ.ghostNext.textContent = (nextLine && nextLine.text) ? String(nextLine.text) : "";
    LZ.ghostNext.classList.toggle("show", !!(nextLine && nextLine.text));
  }
}

function onLineChange(i) {
  if (LZ.curIdx >= 0 && LZ.curIdx !== i && LZ.spans.length) {
    spawnDissolveFromSpans(LZ.spans, RM ? 150 : 560);
  }
  LZ.curIdx = i;
  S.idx = i;
  renderLine(i);
  updateGhosts();
}

function updateCharStates() {
  var arr = LZ.spans;
  for (var k = 0; k < arr.length; k++) {
    var sp = arr[k];
    if (sp.on || sp.t == null) continue;
    if (S.t >= sp.t - 0.02) {
      sp.on = true;
      sp.el.classList.add("on");
      var r = null;
      try { r = sp.el.getBoundingClientRect(); } catch (e) { r = null; }
      if (r && r.width > 0) spawnSparkle(r.left + r.width * 0.5, r.top + r.height * 0.42, RM ? 3 : 9);
    }
  }
}

function applyEmptyState() {
  var has = S.lines.length > 0;
  document.body.classList.toggle("no-lyrics", !has);
  if (!has) {
    if (LZ.lineEl) LZ.lineEl.innerHTML = "";
    LZ.spans = [];
    if (LZ.ghostPrev) { LZ.ghostPrev.textContent = ""; LZ.ghostPrev.classList.remove("show"); }
    if (LZ.ghostNext) { LZ.ghostNext.textContent = ""; LZ.ghostNext.classList.remove("show"); }
    LZ.curIdx = -1;
    S.idx = -1;
  }
}

function updateMeta(song) {
  if (!LZ.metaEl) return;
  var nm = (song && song.name) ? String(song.name) : "";
  var ar = song ? song.artists : "";
  if (Array.isArray(ar)) ar = ar.filter(Boolean).join(" / ");
  else ar = ar ? String(ar) : "";
  var nmEl = LZ.metaEl.querySelector(".nm");
  var arEl = LZ.metaEl.querySelector(".ar");
  if (nmEl) nmEl.textContent = nm;
  if (arEl) arEl.textContent = ar;
  LZ.metaEl.style.display = (nm || ar) ? "" : "none";
}

/* ============================================================
   6) 2D 光尘层：环境微尘 / 换句消散 / 逐字星芒
   ============================================================ */

function seedMotes() {
  var n = (LZ.W < 720) ? 46 : 86;
  if (RM) n = Math.round(n * 0.5);
  LZ.motes = [];
  for (var i = 0; i < n; i++) {
    LZ.motes.push({
      x: Math.random() * LZ.W,
      y: Math.random() * LZ.H,
      z: 0.2 + Math.random() * 0.8,
      r: 0.4 + Math.random() * 1.7,
      sp: 2 + Math.random() * 9,
      ph: Math.random() * Math.PI * 2,
      tw: 0.35 + Math.random() * 1.3
    });
  }
}

function pushPart(p) {
  var parts = LZ.parts;
  parts.push(p);
  var cap = 2800;
  if (parts.length > cap) parts.splice(0, parts.length - cap);
}

function spawnSparkle(x, y, n) {
  if (!isFinite(x) || !isFinite(y)) return;
  var pal = LZ.palette;
  for (var i = 0; i < n; i++) {
    var col = (i % 3 === 0) ? pal[2] : pal[0];
    var ang = Math.random() * Math.PI * 2;
    var spd = 30 + Math.random() * 110;
    pushPart({
      x: x, y: y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 20,
      life: 0.35 + Math.random() * 0.65,
      max: 1.0,
      size: 0.5 + Math.random() * 1.1,
      col: col,
      star: Math.random() < 0.55,
      seed: Math.random() * 90
    });
  }
}

function spawnDissolveFromSpans(spans, total) {
  if (!spans || !spans.length) return;
  var boxes = [];
  for (var i = 0; i < spans.length; i++) {
    var el = spans[i] && spans[i].el;
    if (!el) continue;
    var r = null;
    try { r = el.getBoundingClientRect(); } catch (e) { r = null; }
    if (r && r.width > 0.4 && r.height > 0.4) {
      boxes.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
  }
  if (!boxes.length) return;
  var n = total || 520;
  var per = Math.max(2, Math.round(n / boxes.length));
  var cx = LZ.W * 0.5, cy = LZ.H * 0.54;
  var pal = LZ.palette;
  for (var b = 0; b < boxes.length; b++) {
    var box = boxes[b];
    for (var k = 0; k < per; k++) {
      var px = box.x + Math.random() * box.w;
      var py = box.y + Math.random() * box.h;
      var dx = (px - cx) / Math.max(1, LZ.W);
      var dy = (py - cy) / Math.max(1, LZ.H);
      var ang = Math.atan2(dy * 1.4, dx);
      var spd = (RM ? 40 : 85) + Math.random() * (RM ? 70 : 260);
      var col = pal[(Math.random() * 3) | 0] || pal[0];
      pushPart({
        x: px, y: py,
        vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 70,
        vy: Math.sin(ang) * spd * 0.75 - 20 - Math.random() * 80,
        life: 1.1 + Math.random() * 1.9,
        max: 3.0,
        size: 0.7 + Math.random() * 2.3,
        col: col,
        star: Math.random() < 0.16,
        seed: Math.random() * 90
      });
    }
  }
}

function drawFx(dt, time) {
  if (!fx2d) return;
  fx2d.clearRect(0, 0, LZ.W, LZ.H);
  fx2d.globalCompositeOperation = "lighter";

  var tre = LZ.perf.treble;
  var motes = LZ.motes;
  var par = Math.sin(LZ.camTheta) * 46;
  for (var m = 0; m < motes.length; m++) {
    var mo = motes[m];
    var spd = mo.sp * mo.z * (RM ? 0.35 : 1);
    mo.y -= spd * dt;
    mo.x += Math.sin(time * 0.42 + mo.ph) * 7 * dt * mo.z;
    if (mo.y < -10) { mo.y = LZ.H + 10; mo.x = Math.random() * LZ.W; }
    if (mo.x < -20) mo.x = LZ.W + 20;
    if (mo.x > LZ.W + 20) mo.x = -20;
    var tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * mo.tw + mo.ph));
    var a = (0.10 + tre * 0.30) * tw * mo.z;
    var mx = mo.x + par * mo.z;
    fx2d.fillStyle = "rgba(196,232,255," + a.toFixed(3) + ")";
    fx2d.beginPath();
    fx2d.arc(mx, mo.y, mo.r, 0, 6.2832);
    fx2d.fill();
  }

  var parts = LZ.parts;
  for (var i = parts.length - 1; i >= 0; i--) {
    var p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    var curl = Math.sin(p.x * 0.0062 + p.seed + time * 1.05) + Math.cos(p.y * 0.0074 - time * 0.8 + p.seed * 1.7);
    p.vx += Math.cos(curl * 3.05) * 30 * dt;
    p.vy += Math.sin(curl * 2.6) * 30 * dt - 9 * dt;
    var damp = Math.pow(0.985, dt * 60);
    p.vx *= damp;
    p.vy *= damp;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < -90 || p.x > LZ.W + 90 || p.y < -140 || p.y > LZ.H + 90) {
      parts.splice(i, 1);
      continue;
    }
    var lf = p.life / (p.max || 1);
    var fade = Math.min(1, (1 - lf) * 7) * lf;
    if (fade <= 0.002) continue;
    var c = p.col || [255, 255, 255];
    var rr = clamp(c[0] | 0, 0, 255), gg = clamp(c[1] | 0, 0, 255), bb = clamp(c[2] | 0, 0, 255);
    if (p.star) {
      var s = p.size * (2.4 + (1 - lf) * 2.0);
      fx2d.strokeStyle = "rgba(" + rr + "," + gg + "," + bb + "," + fade.toFixed(3) + ")";
      fx2d.lineWidth = 1;
      fx2d.beginPath();
      fx2d.moveTo(p.x - s, p.y); fx2d.lineTo(p.x + s, p.y);
      fx2d.moveTo(p.x, p.y - s); fx2d.lineTo(p.x, p.y + s);
      fx2d.stroke();
    } else {
      fx2d.fillStyle = "rgba(" + rr + "," + gg + "," + bb + "," + (fade * 0.30).toFixed(3) + ")";
      fx2d.beginPath();
      fx2d.arc(p.x, p.y, p.size * 2.6, 0, 6.2832);
      fx2d.fill();
      fx2d.fillStyle = "rgba(" + rr + "," + gg + "," + bb + "," + fade.toFixed(3) + ")";
      fx2d.beginPath();
      fx2d.arc(p.x, p.y, p.size, 0, 6.2832);
      fx2d.fill();
    }
  }
  fx2d.globalCompositeOperation = "source-over";
}

/* ============================================================
   7) 宿主消息：init / tick / beat / live
   ============================================================ */

function onInit(p) {
  var song = (p && p.song) ? p.song : null;
  updateMeta(song);
  LZ.coverColors = null;          // 切歌先丢掉上一首的封面色，避免新封面失败时沿用旧色板
  buildPalette(p ? p.accent : null);
  loadCoverPalette(song && song.cover);

  var raw = (p && Array.isArray(p.lines)) ? p.lines : [];
  var lines = [];
  for (var i = 0; i < raw.length; i++) {
    var l = raw[i];
    if (!l || typeof l !== "object") continue;
    var lt = Number(l.t);
    if (!isFinite(lt)) lt = 0;
    var ld = Number(l.dur);
    if (!isFinite(ld) || ld < 0) ld = 0;
    var txt = (l.text == null) ? "" : String(l.text);
    var chars = null;
    if (Array.isArray(l.chars) && l.chars.length) {
      chars = [];
      for (var c = 0; c < l.chars.length; c++) {
        var cr = l.chars[c];
        if (!cr || typeof cr !== "object") { chars.push(null); continue; }
        var ct = Number(cr.t);
        chars.push({ c: (cr.c == null ? "" : String(cr.c)), t: isFinite(ct) ? ct : null });
      }
    }
    lines.push({ t: lt, dur: ld, text: txt, chars: chars });
  }
  lines.sort(function (a, b) { return a.t - b.t; });
  S.lines = lines;

  /* 冷启动时把播放头归零；歌曲中途重发 init 则保留进度 */
  var lastTick = LZ.lastTickAt || 0;
  if (!lastTick || (Date.now() - lastTick) > 1500) S.t = 0;

  LZ.curIdx = -2;
  if (LZ.lineEl) LZ.lineEl.innerHTML = "";
  LZ.spans = [];
  if (LZ.ghostPrev) { LZ.ghostPrev.textContent = ""; LZ.ghostPrev.classList.remove("show"); }
  if (LZ.ghostNext) { LZ.ghostNext.textContent = ""; LZ.ghostNext.classList.remove("show"); }
  applyEmptyState();

  S.playing = (p && typeof p.playing === "boolean") ? p.playing : true;
  document.body.classList.add("live");
  /* 换歌时若上次壁纸加载失败，允许再试一次；成功过的纹理继续复用，不重复请求 */
  if (LZ.wall && LZ.wall.on && !LZ.wall.tex) loadWallpaper(true);
  LZ.booted = true;
}

window.addEventListener("message", function (ev) {
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init") {
      onInit(p);
    } else if (d.type === "tick") {
      var t = Number(p.time);
      if (isFinite(t)) S.t = t;
      LZ.lastTickAt = Date.now();
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "beat") {
      var lv = clamp01(num(p.level, 0.5));
      if (lv > LZ.perf.beat) LZ.perf.beat = lv;
      LZ.perf.beatAt = Date.now();
      if (LZ.glReady && !RM && window.__liziShake !== false && LZ.perf.level >= 0.55 && typeof triggerCameraCut === "function") {
        triggerCameraCut(lv);
      }
    } else if (d.type === "live") {
      LZ.perf.tlevel = clamp01(num(p.level, 0));
      LZ.perf.tbass = clamp01(num(p.bass, 0));
      LZ.perf.tmid = clamp01(num(p.mid, 0));
      LZ.perf.ttreble = clamp01(num(p.treble, 0));
      var bpm = Number(p.bpm);
      if (isFinite(bpm) && bpm > 0) LZ.perf.bpm = bpm;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "setting") {
      applySetting(p.key, p.value);
    }
  } catch (e) {
    reportErr(e);
  }
});
/* ============================================================
   8) WebGL：极光丝绸 shader + 水晶棱镜 + 多级 Bloom
   ============================================================ */

var QUAD_VS = [
  "varying vec2 vUv;",
  "void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"
].join("\n");

var AURORA_FS = [
  "varying vec2 vUv;",
  "uniform float uTime, uAspect, uTreble, uLevel, uBass, uYaw, uPitch;",
  "uniform vec3 uC1, uC2, uC3, uC4;",
  "uniform sampler2D uWallTex;",
  "uniform float uWallOn, uWallAspect;",
  "float hash21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }",
  "float noise2(vec2 p){",
  "  vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);",
  "  float a = hash21(i), b = hash21(i+vec2(1.0,0.0)), c = hash21(i+vec2(0.0,1.0)), d = hash21(i+vec2(1.0,1.0));",
  "  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);",
  "}",
  "float fbm(vec2 p){",
  "  float s = 0.0; float a = 0.5; mat2 m = mat2(0.8,0.6,-0.6,0.8);",
  "  for (int i=0;i<5;i++){ s += a*noise2(p); p = m*p*2.03 + vec2(11.3,7.7); a *= 0.52; }",
  "  return s;",
  "}",
  "void main(){",
  "  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);",
  "  p += vec2(uYaw*0.16, uPitch*0.10);",
  "  float t = uTime;",
  "  vec2 q = p*1.32 + vec2(t*0.032, -t*0.019);",
  "  float w1 = fbm(q + vec2(0.0, t*0.085));",
  "  float w2 = fbm(q*1.9 + vec2(w1*1.7, -t*0.07) + 5.2);",
  "  float w3 = fbm(q*3.4 + vec2(-w2*1.3, w1*0.9) + 9.1);",
  "  float silk = fbm(vec2(p.x*1.12 + w1*1.9, p.y*2.55 + w2*1.45 + t*0.11) + 3.0);",
  "  float band = smoothstep(0.36, 0.80, silk);",
  "  float crest = smoothstep(0.62, 0.96, silk);",
  "  float silk2 = fbm(vec2(p.x*0.82 - w2*1.55, p.y*3.35 + w3*1.2 - t*0.09) + 21.0);",
  "  float band2 = smoothstep(0.50, 0.92, silk2);",
  "  vec3 col = uC4 * (0.50 + 0.55*w1);",
  "  col = mix(col, uC2, smoothstep(0.16, 0.92, w2)*0.88);",
  "  col = mix(col, uC1, band*0.92);",
  "  col += uC3 * crest * (0.28 + 0.62*band);",
  "  col = mix(col, uC1*1.15, band2*0.32);",
  "  float fold = sin((p.y*3.1 + w2*2.8 + t*0.28) * 3.14159);",
  "  float ribbon = smoothstep(0.86, 1.0, abs(fold)) * smoothstep(0.28, 0.9, w3);",
  "  col += mix(uC1, uC3, 0.55) * ribbon * (0.18 + 0.30*uTreble);",
  "  vec2 cp = p*2.55 + vec2(w2*0.85, w1*0.85);",
  "  float ph = t*0.75;",
  "  float caR = abs(sin(cp.x*4.1 + sin(cp.y*3.2 + ph)*1.5));",
  "  float caG = abs(sin((cp.x+0.012)*4.1 + sin((cp.y+0.008)*3.2 + ph)*1.5));",
  "  float caB = abs(sin((cp.x+0.024)*4.1 + sin((cp.y+0.016)*3.2 + ph)*1.5));",
  "  float ca2 = abs(sin(cp.y*4.6 + sin(cp.x*2.8 - ph*0.9)*1.7));",
  "  vec3 caust = pow(vec3(caR, caG, caB)*ca2, vec3(4.0));",
  "  col += caust * (uC3*0.85 + uC1*0.5) * (0.10 + 0.75*uTreble);",
  "  float thr = pow(abs(sin((p.x*6.8 + p.y*3.7 + w3*4.5 + t*0.33)*3.14159)), 34.0);",
  "  col += uC3 * thr * (0.10 + 0.30*uTreble + 0.18*uLevel);",
  "  float d = length(p);",
  "  col += uC3 * 0.09 * smoothstep(0.9, 0.0, d);",
  "  if (uWallOn > 0.001) {",
  "    /* cover-fit：按宽高比裁掉溢出的一边，全屏铺满且绝不拉伸 */",
  "    vec2 wuv = vUv;",
  "    float imgA = max(0.0001, uWallAspect);",
  "    if (imgA > uAspect) wuv.x = (wuv.x - 0.5) * (uAspect / imgA) + 0.5;",
  "    else wuv.y = (wuv.y - 0.5) * (imgA / uAspect) + 0.5;",
  "    /* 整块替换：壁纸直接成为背景主画面，上面的极光颜色/渐变不再参与。",
  "       只轻微压亮，避免高光在 bloom 里糊成一片；暗角、噪点、颗粒仍沿用",
  "       下面的原逻辑，用来把壁纸收进画面边缘、和棱镜/文字自然衔接 */",
  "    vec3 wall = texture2D(uWallTex, wuv).rgb * 0.94;",
  "    col = mix(col, wall, uWallOn);",
  "  }",
  "  col *= mix(0.60, 1.0, smoothstep(1.55, 0.18, d));",
  "  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)) + t*2.7) * 43758.5453);",
  "  col += (g - 0.5) * 0.025;",
  "  gl_FragColor = vec4(max(col, 0.0), 1.0);",
  "}"
].join("\n");

var COPY_FS = [
  "varying vec2 vUv;",
  "uniform sampler2D tBg; uniform float uTime;",
  "void main(){",
  "  vec2 uv = vUv;",
  "  float zoom = 1.0 + 0.018*sin(uTime*0.19);",
  "  uv = (uv - 0.5)/zoom + 0.5;",
  "  vec2 cc = uv - 0.5;",
  "  float ca = 0.0025;",
  "  vec3 c;",
  "  c.r = texture2D(tBg, uv + cc*ca).r;",
  "  c.g = texture2D(tBg, uv).g;",
  "  c.b = texture2D(tBg, uv - cc*ca).b;",
  "  gl_FragColor = vec4(c, 1.0);",
  "}"
].join("\n");

var PRISM_VS = [
  "uniform float uTime, uSeed;",
  "varying vec3 vN, vV;",
  "void main(){",
  "  vec3 p = position;",
  "  p += normal * sin(uTime*0.9 + uSeed*6.283 + dot(position, vec3(2.1,1.7,1.3))) * 0.012;",
  "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
  "  vN = normalize(normalMatrix * normal);",
  "  vV = -mv.xyz;",
  "  gl_Position = projectionMatrix * mv;",
  "}"
].join("\n");

var PRISM_FS = [
  "uniform sampler2D tBg;",
  "uniform vec2 uRes;",
  "uniform float uTime, uBeat, uSeed, uLevel;",
  "uniform vec3 uTint;",
  "varying vec3 vN, vV;",
  "void main(){",
  "  vec3 N = normalize(vN);",
  "  vec3 V = normalize(vV);",
  "  float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.4);",
  "  vec2 suv = gl_FragCoord.xy / uRes;",
  "  vec2 off = N.xy * (0.030 + fres*0.085);",
  "  float disp = 0.010 + fres*0.035;",
  "  vec3 refr;",
  "  refr.r = texture2D(tBg, suv + off*(1.0+disp)).r;",
  "  refr.g = texture2D(tBg, suv + off).g;",
  "  refr.b = texture2D(tBg, suv + off*(1.0-disp)).b;",
  "  float ang = atan(N.y, N.x);",
  "  vec3 rainbow = 0.5 + 0.5*cos(6.28318*(ang*0.6 + uSeed*3.0 + uTime*0.04) + vec3(0.0, 2.094, 4.188));",
  "  vec3 L = normalize(vec3(0.45, 0.80, 0.50));",
  "  float spec = pow(max(dot(reflect(-L, N), V), 0.0), 48.0);",
  "  vec3 col = refr * (1.05 + 0.25*uLevel);",
  "  col += rainbow * fres * (0.26 + 0.28*uBeat);",
  "  col += vec3(1.0, 0.97, 0.92) * spec * (0.45 + 1.6*uBeat);",
  "  col += uTint * (0.05 + 0.10*(0.5 + 0.5*N.y));",
  "  float alpha = clamp(0.20 + fres*0.58 + spec*0.30, 0.0, 0.95);",
  "  gl_FragColor = vec4(col, alpha);",
  "}"
].join("\n");

var BRIGHT_FS = [
  "varying vec2 vUv;",
  "uniform sampler2D tMain;",
  "void main(){",
  "  vec3 c = texture2D(tMain, vUv).rgb;",
  "  float l = dot(c, vec3(0.299,0.587,0.114));",
  "  float k = smoothstep(0.58, 1.12, l);",
  "  gl_FragColor = vec4(c*k, 1.0);",
  "}"
].join("\n");

var BLUR_FS = [
  "varying vec2 vUv;",
  "uniform sampler2D tSrc;",
  "uniform vec2 uDir;",
  "void main(){",
  "  vec3 s = texture2D(tSrc, vUv).rgb * 0.227027;",
  "  s += (texture2D(tSrc, vUv + uDir*1.3846).rgb + texture2D(tSrc, vUv - uDir*1.3846).rgb) * 0.316216;",
  "  s += (texture2D(tSrc, vUv + uDir*3.2308).rgb + texture2D(tSrc, vUv - uDir*3.2308).rgb) * 0.070270;",
  "  s += (texture2D(tSrc, vUv + uDir*5.0769).rgb + texture2D(tSrc, vUv - uDir*5.0769).rgb) * 0.016216;",
  "  gl_FragColor = vec4(s, 1.0);",
  "}"
].join("\n");

var FINAL_FS = [
  "varying vec2 vUv;",
  "uniform sampler2D tMain, tBloom;",
  "uniform float uTime, uBeat, uAspect;",
  "void main(){",
  "  vec2 uv = vUv;",
  "  vec2 cc = uv - 0.5;",
  "  float d = length(cc * vec2(uAspect, 1.0));",
  "  float ca = 0.0012 + 0.0042*smoothstep(0.15, 0.95, d);",
  "  vec3 col;",
  "  col.r = texture2D(tMain, uv + cc*ca).r;",
  "  col.g = texture2D(tMain, uv).g;",
  "  col.b = texture2D(tMain, uv - cc*ca).b;",
  "  vec3 bl = texture2D(tBloom, uv).rgb;",
  "  col += bl * (0.55 + 0.75*uBeat);",
  "  col = 1.0 - exp(-col*1.55);",
  "  col = pow(max(col, 0.0), vec3(0.94));",
  "  col += vec3(0.008, 0.014, 0.030) * (1.0 - smoothstep(0.0, 0.55, d));",
  "  float vig = smoothstep(1.5, 0.3, d);",
  "  col *= mix(0.55, 1.0, vig);",
  "  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime)*137.0, vec2(12.9898,78.233))) * 43758.5453);",
  "  col += (g - 0.5)*0.024;",
  "  gl_FragColor = vec4(max(col, 0.0), 1.0);",
  "}"
].join("\n");

function makeRT(T, w, h, depth, msaa) {
  return new T.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), {
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    format: T.RGBAFormat,
    type: T.UnsignedByteType,
    depthBuffer: !!depth,
    stencilBuffer: false,
    samples: msaa ? 4 : 0
  });
}

function initGL() {
  if (LZ.glReady || LZ.glFailed) return;
  var T = window.THREE;
  if (!T) { LZ.glFailed = true; document.body.classList.add("no-gl"); return; }
  try {
    var renderer = new T.WebGLRenderer({
      canvas: cv3d,
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(LZ.DPR);
    renderer.setSize(LZ.W, LZ.H, false);
    renderer.autoClear = false;
    renderer.setClearColor(0x04060d, 1);
    LZ.renderer = renderer;

    LZ.quadScene = new T.Scene();
    LZ.quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
    LZ.quadCam.position.z = 2;
    LZ.quadMesh = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial());
    LZ.quadMesh.frustumCulled = false;
    LZ.quadScene.add(LZ.quadMesh);

    var bw = Math.max(1, Math.floor(LZ.W * LZ.DPR));
    var bh = Math.max(1, Math.floor(LZ.H * LZ.DPR));
    LZ.rtBg = makeRT(T, bw, bh, false);
    LZ.rtMain = makeRT(T, bw, bh, true, true);
    LZ.rtHalfA = makeRT(T, Math.max(1, bw >> 1), Math.max(1, bh >> 1), false);
    LZ.rtHalfB = makeRT(T, Math.max(1, bw >> 1), Math.max(1, bh >> 1), false);

    LZ.uRes = { value: new T.Vector2(bw, bh) };
    LZ.uTime = { value: 0 };
    LZ.uBeat = { value: 0 };
    LZ.uLevel = { value: 0 };

    var pal = LZ.palette;
    /* sampler2D 即使当前不采样也要有合法绑定：先用 1x1 黑纹理兜底，
       避免部分驱动在 uWallOn=0 时仍因「采样器未绑定」报错/出黑块 */
    var wallDummy = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    wallDummy.needsUpdate = true;
    LZ.wall.dummy = wallDummy;
    LZ.bgUniforms = {
      uTime: LZ.uTime,
      uAspect: { value: LZ.W / LZ.H },
      uTreble: { value: 0 },
      uLevel: LZ.uLevel,
      uBass: { value: 0 },
      uYaw: { value: 0 },
      uPitch: { value: 0 },
      /* 本机壁纸：uWallOn 只在纹理就绪且开关打开时为 1，shader 整块替换背景；
         为 0 时完全走原极光路径 */
      uWallTex: { value: wallDummy },
      uWallOn: { value: 0 },
      uWallAspect: { value: 1 },
      uC1: { value: new T.Color(pal[0][0] / 255, pal[0][1] / 255, pal[0][2] / 255) },
      uC2: { value: new T.Color(pal[1][0] / 255, pal[1][1] / 255, pal[1][2] / 255) },
      uC3: { value: new T.Color(pal[2][0] / 255, pal[2][1] / 255, pal[2][2] / 255) },
      uC4: { value: new T.Color(pal[3][0] / 255, pal[3][1] / 255, pal[3][2] / 255) }
    };
    LZ.bgMat = new T.ShaderMaterial({
      uniforms: LZ.bgUniforms,
      vertexShader: QUAD_VS,
      fragmentShader: AURORA_FS,
      depthTest: false,
      depthWrite: false
    });

    LZ.copyUniforms = {
      tBg: { value: LZ.rtBg.texture },
      uTime: LZ.uTime
    };
    LZ.copyMat = new T.ShaderMaterial({
      uniforms: LZ.copyUniforms,
      vertexShader: QUAD_VS,
      fragmentShader: COPY_FS,
      depthTest: false,
      depthWrite: false
    });

    LZ.brightUniforms = { tMain: { value: LZ.rtMain.texture } };
    LZ.brightMat = new T.ShaderMaterial({
      uniforms: LZ.brightUniforms,
      vertexShader: QUAD_VS,
      fragmentShader: BRIGHT_FS,
      depthTest: false,
      depthWrite: false
    });

    LZ.blurUniforms = {
      tSrc: { value: LZ.rtHalfA.texture },
      uDir: { value: new T.Vector2(1 / Math.max(1, bw >> 1), 0) }
    };
    LZ.blurMat = new T.ShaderMaterial({
      uniforms: LZ.blurUniforms,
      vertexShader: QUAD_VS,
      fragmentShader: BLUR_FS,
      depthTest: false,
      depthWrite: false
    });

    LZ.finalUniforms = {
      tMain: { value: LZ.rtMain.texture },
      tBloom: { value: LZ.rtHalfA.texture },
      uTime: LZ.uTime,
      uBeat: LZ.uBeat,
      uAspect: { value: LZ.W / LZ.H }
    };
    LZ.finalMat = new T.ShaderMaterial({
      uniforms: LZ.finalUniforms,
      vertexShader: QUAD_VS,
      fragmentShader: FINAL_FS,
      depthTest: false,
      depthWrite: false
    });

    /* ---------- 棱镜场 ---------- */
    LZ.prismScene = new T.Scene();
    LZ.prismCam = new T.PerspectiveCamera(42, LZ.W / LZ.H, 0.1, 120);
    LZ.prismCam.position.set(0, 1.1, 7.6);

    var geoDefs = [
      new T.OctahedronGeometry(1, 0),
      new T.IcosahedronGeometry(1, 0),
      new T.TetrahedronGeometry(1.15, 0),
      new T.DodecahedronGeometry(1, 0)
    ];
    var defs = [
      { g: 0, p: [-2.45, 0.75, -0.9], s: [0.95, 1.45, 0.70], rot: [0.5, 0.3, 0.2], spin: [0.18, 0.23, 0.06], k: 1.0 },
      { g: 1, p: [2.05, -0.55, 0.55], s: [0.92, 0.92, 0.92], rot: [0.2, 0.7, 0.1], spin: [0.12, -0.20, 0.15], k: 1.3 },
      { g: 2, p: [0.40, 1.50, -1.60], s: [0.80, 1.20, 0.60], rot: [0.8, 0.1, 0.4], spin: [-0.14, 0.16, 0.10], k: 0.9 },
      { g: 0, p: [1.65, 1.35, -2.20], s: [0.55, 0.80, 0.55], rot: [0.1, 0.9, 0.3], spin: [0.20, 0.12, -0.08], k: 0.8 },
      { g: 1, p: [-1.30, -1.25, 1.10], s: [0.55, 0.55, 0.55], rot: [0.6, 0.2, 0.5], spin: [0.09, -0.11, 0.20], k: 1.1 },
      { g: 2, p: [-3.00, -0.50, 0.40], s: [0.50, 0.85, 0.40], rot: [0.3, 0.4, 0.8], spin: [0.16, 0.10, 0.04], k: 0.7 },
      { g: 0, p: [2.90, 1.60, 1.20], s: [0.42, 0.62, 0.42], rot: [0.7, 0.6, 0.2], spin: [-0.20, 0.18, 0.10], k: 1.2 },
      { g: 3, p: [-0.60, 2.40, 0.20], s: [0.34, 0.34, 0.34], rot: [0.4, 0.3, 0.9], spin: [0.24, -0.16, 0.04], k: 0.6 },
      { g: 3, p: [0.90, -1.90, -1.10], s: [0.46, 0.46, 0.46], rot: [0.9, 0.2, 0.1], spin: [0.11, 0.14, -0.12], k: 0.9 }
    ];

    LZ.prisms = [];
    LZ.prismMats = [];
    for (var i = 0; i < defs.length; i++) {
      var df = defs[i];
      var pc = pal[i % pal.length];
      var mat = new T.ShaderMaterial({
        uniforms: {
          tBg: { value: LZ.rtBg.texture },
          uRes: LZ.uRes,
          uTime: LZ.uTime,
          uBeat: LZ.uBeat,
          uLevel: LZ.uLevel,
          uSeed: { value: i * 0.37 + 0.11 },
          uTint: { value: new T.Color(pc[0] / 255, pc[1] / 255, pc[2] / 255) }
        },
        vertexShader: PRISM_VS,
        fragmentShader: PRISM_FS,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: T.DoubleSide
      });
      var mesh = new T.Mesh(geoDefs[df.g], mat);
      mesh.position.set(df.p[0], df.p[1], df.p[2]);
      mesh.rotation.set(df.rot[0], df.rot[1], df.rot[2]);
      mesh.scale.set(df.s[0], df.s[1], df.s[2]);
      mesh.userData.baseScale = new T.Vector3(df.s[0], df.s[1], df.s[2]);
      mesh.userData.spin = df.spin;
      mesh.userData.k = df.k;
      mesh.userData.phase = i * 1.7;
      /* 漂移原点与速度：只在这里记一次，运行时不再改坐标 */
      mesh.userData.home = { x: df.p[0], y: df.p[1], z: df.p[2] };
      mesh.userData.vel = { x: 0, y: 0, z: 0 };
      LZ.prismScene.add(mesh);
      LZ.prisms.push(mesh);
      LZ.prismMats.push(mat);
    }

    buildPalette(LZ.accent);

    LZ.cutPreset = -1;
    LZ.lastCut = -10;
    LZ.orbitLook = new T.Vector3(0, 0.15, 0);
    LZ.cutLook = new T.Vector3(0, 0.1, 0);
    LZ.cutDrift = new T.Vector3(0, 1.1, 7.6);
    LZ.curLook = new T.Vector3(0, 0.1, 0);
    LZ.orbitTarget = new T.Vector3();
    LZ.cutFov = 42;
    LZ.camMode = "orbit";

    LZ.glReady = true;
    resizeGL();
    if (LZ.bgUniforms) LZ.bgUniforms.uAspect.value = LZ.W / LZ.H;
    /* 第一帧之后才去取壁纸：初始化本身不因网络/接口失败而受影响 */
    loadWallpaper(false);
  } catch (e) {
    LZ.glFailed = true;
    document.body.classList.add("no-gl");
    reportErr(e);
  }
}

/* ---------- 9) 尺寸 / 相机 / 渲染 ---------- */

function resizeGL() {
  if (!LZ.renderer) return;
  var bw = Math.max(1, Math.floor(LZ.W * LZ.DPR));
  var bh = Math.max(1, Math.floor(LZ.H * LZ.DPR));
  var hw = Math.max(1, bw >> 1);
  var hh = Math.max(1, bh >> 1);
  if (LZ.rtBg) LZ.rtBg.setSize(bw, bh);
  if (LZ.rtMain) LZ.rtMain.setSize(bw, bh);
  if (LZ.rtHalfA) LZ.rtHalfA.setSize(hw, hh);
  if (LZ.rtHalfB) LZ.rtHalfB.setSize(hw, hh);
  if (LZ.uRes) LZ.uRes.value.set(bw, bh);
  if (LZ.blurUniforms) LZ.blurUniforms.uDir.value.set(1 / hw, 0);
  if (LZ.finalUniforms) LZ.finalUniforms.uAspect.value = LZ.W / LZ.H;
  if (LZ.bgUniforms) LZ.bgUniforms.uAspect.value = LZ.W / LZ.H;
  if (LZ.prismCam) {
    LZ.prismCam.aspect = LZ.W / LZ.H;
    LZ.prismCam.updateProjectionMatrix();
  }
  LZ.renderer.setPixelRatio(LZ.DPR);
  LZ.renderer.setSize(LZ.W, LZ.H, false);
}

var CAM_PRESETS = [
  { p: [-0.20, 0.45, 4.30], t: [0.0, 0.10, 0.0], fov: 45 },   // 正视
  { p: [3.45, -1.10, 3.75], t: [0.0, 0.62, 0.0], fov: 52 },   // 仰视侧切
  { p: [1.15, 0.05, 1.95], t: [2.05, -0.55, 0.55], fov: 60 }  // 微距特写
];

function triggerCameraCut(level) {
  if (!LZ.glReady || !LZ.prismCam || RM || window.__liziShake === false) return;
  var now = (window.performance && performance.now) ? performance.now() / 1000 : Date.now() / 1000;
  /* 很长的冷却：只在段落里偶尔换一次视角，不再每拍都切 */
  if (now - LZ.lastCut < 10.0) return;
  LZ.lastCut = now;
  LZ.cutPreset = (LZ.cutPreset + 1) % CAM_PRESETS.length;
  var P = CAM_PRESETS[LZ.cutPreset];
  /* 只更新缓动目标，相机位置/朝向/fov 交给 updateCamera 连续过渡，绝不瞬跳 */
  LZ.cutDrift.set(P.p[0], P.p[1], P.p[2]);
  LZ.cutLook.set(P.t[0], P.t[1], P.t[2]);
  LZ.cutFov = P.fov;
  LZ.perf.beat = Math.max(LZ.perf.beat, level);
  LZ.cutFlash = 1;
}

function updateCamera(dt, time) {
  var cam = LZ.prismCam;
  if (!cam) return;
  /* 震动关闭时不做节拍切镜，始终走缓慢环绕（保留环境运动，但画面不会被打断/晃动） */
  var high = window.__liziShake !== false && LZ.perf.level >= 0.55;

  if (high) {
    LZ.camMode = "cut";
    if (LZ.cutPreset < 0) triggerCameraCut(0.6);
    var pull = Math.min(0.5, dt * 0.16);
    LZ.cutDrift.x += (LZ.cutLook.x - LZ.cutDrift.x) * pull;
    LZ.cutDrift.y += (LZ.cutLook.y - LZ.cutDrift.y) * pull;
    LZ.cutDrift.z += (LZ.cutLook.z - LZ.cutDrift.z) * pull;

    var sway = 0.03 + LZ.perf.bass * 0.05;
    var tx = LZ.cutDrift.x + Math.sin(time * 0.63) * sway;
    var ty = LZ.cutDrift.y + Math.cos(time * 0.51) * sway * 0.7;
    var tz = LZ.cutDrift.z + Math.sin(time * 0.43 + 1.2) * sway * 0.6;

    var k = Math.min(1, 1 - Math.pow(0.72, dt));
    cam.position.x += (tx - cam.position.x) * k;
    cam.position.y += (ty - cam.position.y) * k;
    cam.position.z += (tz - cam.position.z) * k;

    LZ.curLook.lerp(LZ.cutLook, Math.min(1, 1 - Math.pow(0.55, dt)));
    cam.lookAt(LZ.curLook);

    if (Math.abs(cam.fov - LZ.cutFov) > 0.05) {
      cam.fov += (LZ.cutFov - cam.fov) * Math.min(1, dt * 0.6);
      cam.updateProjectionMatrix();
    }
  } else {
    LZ.camMode = "orbit";
    LZ.camTheta += dt * (RM ? 0.018 : 0.075) * (window.__liziShake === false ? 0.7 : (0.7 + LZ.perf.level * 0.7));
    var r = 7.6 + Math.sin(time * 0.16) * 1.15;
    LZ.orbitTarget.set(
      Math.sin(LZ.camTheta) * r,
      1.05 + Math.sin(time * 0.21) * 0.85,
      Math.cos(LZ.camTheta) * r
    );
    var k2 = Math.min(1, 1 - Math.pow(0.10, dt));
    cam.position.x += (LZ.orbitTarget.x - cam.position.x) * k2;
    cam.position.y += (LZ.orbitTarget.y - cam.position.y) * k2;
    cam.position.z += (LZ.orbitTarget.z - cam.position.z) * k2;

    LZ.orbitLook.set(0, 0.15, 0);
    LZ.curLook.lerp(LZ.orbitLook, Math.min(1, dt * 1.4));
    cam.lookAt(LZ.curLook);

    if (Math.abs(cam.fov - 42) > 0.05) {
      cam.fov += (42 - cam.fov) * Math.min(1, dt * 1.8);
      cam.updateProjectionMatrix();
    }
  }
  LZ.camPitch = 0.10 + (cam.position.y - 1.0) * 0.02;
}

function updatePrisms(dt, time) {
  var arr = LZ.prisms;
  if (!arr) return;
  var speed = 0.5 + LZ.perf.level * 1.35;
  var beat = LZ.perf.beat;
  for (var i = 0; i < arr.length; i++) {
    var m = arr[i];
    var u = m.userData;
    if (!u.home) {
      u.home = { x: m.position.x, y: m.position.y, z: m.position.z };
      u.vel = { x: 0, y: 0, z: 0 };
    }
    /* 慢速自转：只做增量累加，任何时刻都不重置朝向 */
    var sp = u.spin || [0.1, 0.1, 0.1];
    m.rotation.x += sp[0] * dt * speed;
    m.rotation.y += sp[1] * dt * speed;
    m.rotation.z += sp[2] * dt * speed;

    /* 连续漂移：速度累加 + 极慢正弦微扰 + 柔和回位。无随机、无 position.set */
    var ph = u.phase || 0;
    var r1 = 0.072 + (i % 5) * 0.013;
    var r2 = 0.055 + ((i * 2) % 5) * 0.011;
    var r3 = 0.064 + ((i * 3) % 5) * 0.009;
    var fx = Math.sin(time * r1 + ph) * 0.034 + Math.sin(time * r2 * 2.3 + ph * 1.7) * 0.011;
    var fy = Math.cos(time * r2 + ph * 1.3) * 0.030 + Math.sin(time * r3 * 2.1 + ph * 0.7) * 0.010;
    var fz = Math.sin(time * r3 + ph * 0.6) * 0.024 + Math.cos(time * r1 * 1.7 + ph * 2.1) * 0.008;
    var drag = Math.max(0, 1 - dt * 0.55);
    u.vel.x = (u.vel.x + (fx - (m.position.x - u.home.x) * 0.30) * dt) * drag;
    u.vel.y = (u.vel.y + (fy - (m.position.y - u.home.y) * 0.30) * dt) * drag;
    u.vel.z = (u.vel.z + (fz - (m.position.z - u.home.z) * 0.30) * dt) * drag;
    m.position.x += u.vel.x * dt;
    m.position.y += u.vel.y * dt;
    m.position.z += u.vel.z * dt;

    /* 很软的边界：正常漂移到不了，真到边界时缓速折返而不是跳位 */
    var dx = m.position.x - u.home.x;
    var dy = m.position.y - u.home.y;
    var dz = m.position.z - u.home.z;
    if (dx > 0.85) { m.position.x = u.home.x + 0.85; u.vel.x = -Math.abs(u.vel.x) * 0.4; }
    else if (dx < -0.85) { m.position.x = u.home.x - 0.85; u.vel.x = Math.abs(u.vel.x) * 0.4; }
    if (dy > 0.75) { m.position.y = u.home.y + 0.75; u.vel.y = -Math.abs(u.vel.y) * 0.4; }
    else if (dy < -0.75) { m.position.y = u.home.y - 0.75; u.vel.y = Math.abs(u.vel.y) * 0.4; }
    if (dz > 0.60) { m.position.z = u.home.z + 0.60; u.vel.z = -Math.abs(u.vel.z) * 0.4; }
    else if (dz < -0.60) { m.position.z = u.home.z - 0.60; u.vel.z = Math.abs(u.vel.z) * 0.4; }

    var b = u.baseScale;
    var beatK = (window.__liziShake === false) ? 0 : beat;
    var pulse = 1 + beatK * 0.14 * u.k + Math.sin(time * 0.9 + u.phase) * 0.012;
    m.scale.set(b.x * pulse, b.y * pulse, b.z * pulse);
  }
}

function quadPass(mat, target) {
  var R = LZ.renderer;
  if (!R) return;
  LZ.quadMesh.material = mat;
  R.setRenderTarget(target || null);
  R.clear(true, true, true);
  R.render(LZ.quadScene, LZ.quadCam);
}

function renderGL(dt, time) {
  var R = LZ.renderer;
  if (!R) return;

  var beatU = (window.__liziShake === false) ? 0 : LZ.perf.beat;
  LZ.uTime.value = time;
  LZ.uBeat.value = beatU;
  LZ.uLevel.value = LZ.perf.level;
  LZ.bgUniforms.uTreble.value = LZ.perf.treble;
  LZ.bgUniforms.uBass.value = LZ.perf.bass;
  LZ.bgUniforms.uYaw.value = Math.sin(LZ.camTheta) * 0.85;
  LZ.bgUniforms.uPitch.value = LZ.camPitch;
  LZ.finalUniforms.uBeat.value = beatU;

  updateCamera(dt, time);
  updatePrisms(dt, time);

  quadPass(LZ.bgMat, LZ.rtBg);
  quadPass(LZ.copyMat, LZ.rtMain);

  R.setRenderTarget(LZ.rtMain);
  R.clearDepth();
  R.render(LZ.prismScene, LZ.prismCam);

  quadPass(LZ.brightMat, LZ.rtHalfA);

  var hw = LZ.rtHalfA.width || 1;
  var hh = LZ.rtHalfA.height || 1;

  LZ.blurUniforms.tSrc.value = LZ.rtHalfA.texture;
  LZ.blurUniforms.uDir.value.set(1.6 / hw, 0);
  quadPass(LZ.blurMat, LZ.rtHalfB);

  LZ.blurUniforms.tSrc.value = LZ.rtHalfB.texture;
  LZ.blurUniforms.uDir.value.set(0, 1.6 / hh);
  quadPass(LZ.blurMat, LZ.rtHalfA);

  LZ.blurUniforms.tSrc.value = LZ.rtHalfA.texture;
  LZ.blurUniforms.uDir.value.set(3.6 / hw, 0);
  quadPass(LZ.blurMat, LZ.rtHalfB);

  LZ.blurUniforms.tSrc.value = LZ.rtHalfB.texture;
  LZ.blurUniforms.uDir.value.set(0, 3.6 / hh);
  quadPass(LZ.blurMat, LZ.rtHalfA);

  quadPass(LZ.finalMat, null);
}

function applyLyricTilt(time) {
  var inner = LZ.innerEl;
  if (!inner) return;
  var yaw, pitch;
  if (LZ.glReady) {
    yaw = Math.sin(LZ.camTheta) * (RM ? 1.5 : 5.5);
    pitch = Math.sin(time * 0.23) * 1.0;
  } else {
    yaw = Math.sin(time * 0.13) * 2.0;
    pitch = Math.cos(time * 0.17) * 1.0;
  }
  var sc = 1 + ((window.__liziShake === false) ? 0 : LZ.perf.beat) * (RM ? 0.004 : 0.014);
  inner.style.transform =
    "rotateY(" + yaw.toFixed(2) + "deg) rotateX(" + pitch.toFixed(2) + "deg) scale(" + sc.toFixed(4) + ")";
}

/* ---------- 10) 主循环 ---------- */

var lastNow = 0;

function frame(now) {
  var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
  try {
    if (!lastNow) lastNow = now;
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.06) dt = 0.06;
    var time = now / 1000;
    LZ.now = time;

    if (S.playing) S.t += dt;
    if (!isFinite(S.t)) S.t = 0;

    var pr = LZ.perf;
    var k = Math.min(1, dt * 5.5);
    pr.level += (pr.tlevel - pr.level) * k;
    pr.bass += (pr.tbass - pr.bass) * k;
    pr.mid += (pr.tmid - pr.mid) * k;
    pr.treble += (pr.ttreble - pr.treble) * k;
    pr.beat *= Math.exp(-dt * 4.2);
    if (pr.beat < 0.0015) pr.beat = 0;

    var i = S.lines.length ? idxAt(S.t) : -1;
    if (i !== LZ.curIdx) onLineChange(i);
    S.idx = i;
    updateCharStates();

    drawFx(dt, time);
    applyLyricTilt(time);

    if (LZ.glReady) renderGL(dt, time);
  } catch (e) {
    reportErr(e);
  }
  S.frames++;
  S.js = ((window.performance && performance.now) ? performance.now() : Date.now()) - t0;
  requestAnimationFrame(frame);
}

/* ---------- 11) 启动 ---------- */
LZ.innerEl = $("lyricInner");
LZ.cutFlash = 0;
resize();
seedMotes();
requestAnimationFrame(frame);
setTimeout(initGL, 160);
setTimeout(function () {
  if (!LZ.glReady && !LZ.glFailed) initGL();
}, 1400);
