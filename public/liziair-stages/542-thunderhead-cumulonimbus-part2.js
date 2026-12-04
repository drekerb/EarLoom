
'use strict';

/* =====================================================================
   542 · 雷暴云砧  /  thunderhead-cumulonimbus
   万米高空积雨云峡谷 · 云内紫电闪击
   ===================================================================== */

/* ---------- 1. 自检口：最外层、无条件 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: '' };
var RM = false;
try {
  RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
} catch (e) {}

var gfx = {
  ok: false, fallback: false, ready: false,
  renderer: null, sceneA: null, sceneB: null, cam: null,
  rt: null, marchMat: null, compMat: null, quad: null, noiseTex: null,
  rtW: 0, rtH: 0
};

window.__stage = function () {
  var n = S.lines.length;
  var i = S.idx;
  var txt = '';
  if (i >= 0 && i < n) {
    var ln = S.lines[i];
    if (ln && ln.text != null) txt = String(ln.text);
  }
  return {
    lines: n,
    idx: (i >= 0 && i < n) ? i : -1,
    t: isFinite(S.t) ? S.t : 0,
    playing: !!S.playing,
    frames: S.frames,
    js: Math.round(S.js * 100) / 100,
    err: S.err,
    text: txt,
    gl: !!(gfx && gfx.ok),
    rm: RM
  };
};

/* ---------- 2. ready：第一个 rAF 无条件发，只发一次 ---------- */
var readySent = false;
var bootQueued = false;
function sendReady() {
  if (readySent) return;
  readySent = true;
  try { parent.postMessage({ __c100: 1, type: 'ready' }, '*'); } catch (e) {}
  if (!bootQueued) {
    bootQueued = true;
    setTimeout(function () { boot(); }, 0);
  }
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- 3. 工具 ---------- */
var errStamp = 0;
function reportErr(e) {
  var msg = String((e && e.message) || e || 'error');
  S.err = msg;
  var now = Date.now();
  if (now - errStamp > 1000) {
    errStamp = now;
    try { console.error('[542]', e); } catch (x) {}
  }
  try { parent.postMessage({ __c100: 1, type: 'error', payload: { msg: msg } }, '*'); } catch (x) {}
}
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function num(v, d) { v = Number(v); return isFinite(v) ? v : d; }

/* ---------- 4. DOM ---------- */
var glCanvas = document.getElementById('gl');
var boltCanvas = document.getElementById('bolt');
var bctx = boltCanvas.getContext('2d');
var emptyEl = document.getElementById('empty');
var songNameEl = document.getElementById('songName');
var songArtistEl = document.getElementById('songArtist');
var tcodeEl = document.getElementById('tcode');
var progEl = document.getElementById('prog');
var vflashEl = document.getElementById('vflash');
var coordEl = document.getElementById('coord');

var W = 1440, H = 900, DPR = 1;
var accent = [158, 136, 255];
var accentV = [0.62, 0.53, 1.0];

function setAccent(arr) {
  var r = 158, g = 136, b = 255;
  var ok = Array.isArray(arr) && arr.length >= 3;
  if (ok) {
    var rr = Number(arr[0]), gg = Number(arr[1]), bb = Number(arr[2]);
    if (isFinite(rr) && isFinite(gg) && isFinite(bb) && (rr + gg + bb) > 14) {
      r = rr; g = gg; b = bb;
    }
  }
  r = clamp(Math.round(r), 0, 255);
  g = clamp(Math.round(g), 0, 255);
  b = clamp(Math.round(b), 0, 255);
  accent = [r, g, b];
  accentV = [r / 255, g / 255, b / 255];
  try {
    document.documentElement.style.setProperty('--ac', 'rgb(' + r + ',' + g + ',' + b + ')');
    document.documentElement.style.setProperty('--ac-soft', 'rgba(' + r + ',' + g + ',' + b + ',.55)');
  } catch (e) {}
  if (gfx.marchMat && gfx.compMat) {
    gfx.marchMat.uniforms.uAccent.value.set(accentV[0], accentV[1], accentV[2]);
    gfx.compMat.uniforms.uAccent.value.set(accentV[0], accentV[1], accentV[2]);
  }
}
setAccent([158, 136, 255]);

/* ---------- 5. 歌词状态 ---------- */
var curIdx = -2;
var hasInit = false;
var duration = 0;
var songMeta = { name: '', artist: '' };

/* ---------- 4c. 画质档位 ----------
   高档数值必须与改造前完全一致；低/中只降分辨率、步数与采样次数。
   CFG 在本函数之后才赋值，启动时 resize2D 先跑，所以读档一律带 autoQuality 兜底。 */
var QCFG = {
  low:  { march: 0.60, steps: 56, pr: 1.0, rain: 60,  bloom: 4, textGlow: 4, shadow: 0, puffs: 28 },
  mid:  { march: 0.80, steps: 70, pr: 1.5, rain: 110, bloom: 6, textGlow: 6, shadow: 1, puffs: 40 },
  high: { march: 1.00, steps: 84, pr: 2.0, rain: 150, bloom: 8, textGlow: 8, shadow: 1, puffs: 54 }
};
function autoQuality() {
  try {
    var ua = (navigator && navigator.userAgent) ? navigator.userAgent : '';
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return 'low';
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return 'low';
  } catch (e) {}
  return 'high';
}
function qualityLevel() {
  var q = (CFG && CFG.quality) ? CFG.quality : autoQuality();
  return QCFG[q] ? q : 'high';
}
function qualityCfg() { return QCFG[qualityLevel()]; }
function qualityPR() {
  var dpr = window.devicePixelRatio || 1;
  return Math.min(qualityCfg().pr, dpr);
}

function resize2D() {
  var iw = window.innerWidth || 1440;
  var ih = window.innerHeight || 900;
  if (!isFinite(iw) || iw <= 0) iw = 1440;
  if (!isFinite(ih) || ih <= 0) ih = 900;

  /* 镜像模式：把画面按电脑端的宽高比等比放进来，上下/左右留黑边。
     这样手机上的透视、文字位置和电脑帧完全一致，而不是被手机竖屏拉伸。 */
  var m = (typeof AR === 'object' && AR && AR.mirror && AR.mirrorAspect > 0.2) ? AR : null;
  var ox = 0, oy = 0;
  if (m) {
    var a = m.mirrorAspect;
    var bw = iw, bh = bw / a;
    if (bh > ih) { bh = ih; bw = bh * a; }
    W = Math.max(2, Math.round(bw));
    H = Math.max(2, Math.round(bh));
    ox = Math.round((iw - W) / 2);
    oy = Math.round((ih - H) / 2);
  } else {
    W = iw;
    H = ih;
  }
  if (!isFinite(W) || W <= 0) W = 1440;
  if (!isFinite(H) || H <= 0) H = 900;
  if (m) { m.mirrorOx = ox; m.mirrorOy = oy; }
  DPR = qualityPR();
  boltCanvas.width = Math.round(W * DPR);
  boltCanvas.height = Math.round(H * DPR);
  boltCanvas.style.width = W + 'px';
  boltCanvas.style.height = H + 'px';
  arPlaceCanvas(boltCanvas, m, ox, oy);
  arPlaceCanvas(glCanvas, m, ox, oy);
  try { bctx.setTransform(DPR, 0, 0, DPR, 0, 0); } catch (e) {}
  bctx.lineCap = 'round';
  bctx.lineJoin = 'round';
}

/* 镜像时把画布移到黑边区中央；退出镜像时还原成铺满（inset:0）。 */
function arPlaceCanvas(el, m, ox, oy) {
  if (!el || !el.style) return;
  if (m) {
    el.style.left = ox + 'px';
    el.style.top = oy + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  } else {
    el.style.left = '';
    el.style.top = '';
    el.style.right = '';
    el.style.bottom = '';
  }
}
var relayoutTimer = 0;
function relayoutText() {
  if (!TXT.ready || curIdx < 0 || !S.lines[curIdx]) return;
  var oldX = TXT.cur ? TXT.cur.anchorX : null;
  var oldY = TXT.cur ? TXT.cur.anchorY : null;
  clearTextAll();
  var line = S.lines[curIdx];
  var g = null;
  try { g = buildLineText(line, curIdx, oldX, oldY); } catch (e) { reportErr(e); }
  if (!g) { TXT.cur = null; TXT.chamberTargetW = 0; return; }
  TXT.scene.add(g.mesh);
  TXT.groups.push(g);
  TXT.cur = g;
  TXT.chamberTargetZ = g.anchorZ;
  TXT.chamberTargetX = g.anchorX;
  TXT.chamberTargetY = g.anchorY;
  TXT.chamberTargetW = (W / Math.max(1, H) < 0.92) ? 3.2 : 6.0;
  TXT.chamberZ = g.anchorZ;
  TXT.chamberX = g.anchorX;
  TXT.chamberY = g.anchorY;
  TXT.chamberW = TXT.chamberTargetW;
  TXT.chamberSet = true;
}
window.addEventListener('resize', function () {
  resize2D();
  resizeText3D();
  if (gfx.ok) resizeGL();
  if (relayoutTimer) clearTimeout(relayoutTimer);
  relayoutTimer = setTimeout(function () { relayoutTimer = 0; relayoutText(); }, 220);
});
resize2D();

function idxAt(t) {
  var a = S.lines, n = a.length;
  if (!n) return -1;
  var lo = 0, hi = n - 1, best = -1;
  while (lo <= hi) {
    var m = (lo + hi) >> 1;
    if (a[m].t <= t + 0.02) { best = m; lo = m + 1; } else { hi = m - 1; }
  }
  return best;
}

function lineTimes(line) {
  var text = (line && line.text) ? String(line.text) : '';
  var chars = Array.from(text);
  var n = chars.length;
  var out = [];
  if (!n) return out;
  var i, j;
  var cs = line.chars;
  var d = (line.dur > 0) ? line.dur : 3.4;
  if (cs && cs.length) {
    var rel = false;
    var t0 = cs[0] && cs[0].t;
    if (isFinite(Number(t0)) && Number(t0) < line.t - 0.08) rel = true;
    for (i = 0; i < n; i++) {
      j = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
      var rec = cs[j] || null;
      var ct = rec ? Number(rec.t) : NaN;
      if (isFinite(ct)) out.push(rel ? line.t + ct : ct);
      else out.push(null);
    }
    return out;
  }
  for (i = 0; i < n; i++) out.push(line.t + d * 0.9 * i / Math.max(1, n));
  return out;
}

/* =====================================================================
   5b. 3D 粒子歌词：离屏字形 → alpha 采样 → 世界坐标实体
   文字由 7–9 层冰晶/雷光碎片构成，和云在同一世界坐标里，
   随透视近大远小，并被云体真实遮挡。
   ===================================================================== */
var TXT = {
  ready: false, scene: null, cam: null, rt: null, depthTex: null,
  rtW: 0, rtH: 0, groups: [], cur: null, seq: 0,
  chamberZ: 0, chamberX: 0, chamberY: 0, chamberW: 0,
  chamberTargetZ: 0, chamberTargetX: 0, chamberTargetY: 0, chamberTargetW: 0, chamberSet: false,
  lastSide: 0, lastY: -1, pendingLine: null
};

var glyphCanvas = document.createElement('canvas');
var glyphCtx = glyphCanvas.getContext('2d', { willReadFrequently: true });
var glyphCache = {};
var GLYPH_BOX = 112;
var GLYPH_FONT = 96;
var GLYPH_FAMILY = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';

function glyphData(ch) {
  var hit = glyphCache[ch];
  if (hit) return hit;
  var S0 = GLYPH_BOX;
  if (glyphCanvas.width !== S0) { glyphCanvas.width = S0; glyphCanvas.height = S0; }
  var ctx = glyphCtx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, S0, S0);
  ctx.fillStyle = '#fff';
  ctx.font = '400 ' + GLYPH_FONT + 'px ' + GLYPH_FAMILY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  try { ctx.fillText(ch, S0 * 0.5, S0 * 0.5); } catch (e) {}
  var data = null;
  try { data = ctx.getImageData(0, 0, S0, S0).data; } catch (e) {}
  var pts = [];
  if (data) {
    var stride = 2;
    for (var iy = 0; iy < S0; iy += stride) {
      for (var ix = 0; ix < S0; ix += stride) {
        var a = data[(iy * S0 + ix) * 4 + 3];
        if (a > 80) pts.push((ix + 0.5 - S0 * 0.5) / S0, (S0 * 0.5 - iy - 0.5) / S0);
      }
    }
  }
  var g = { pts: pts, n: pts.length >> 1 };
  glyphCache[ch] = g;
  return g;
}

function glyphAdvance(ch) {
  var key = ch + '\u0000adv';
  var hit = glyphCache[key];
  if (hit) return hit;
  var ctx = glyphCtx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.font = '400 ' + GLYPH_FONT + 'px ' + GLYPH_FAMILY;
  var w = 0;
  try { w = ctx.measureText(ch).width || 0; } catch (e) {}
  if (!(w > 0)) w = GLYPH_FONT * 0.62;
  var v = w / GLYPH_BOX;
  glyphCache[key] = v;
  return v;
}

/* 纯白实体字：整句字形画进一张图集，一个字一块薄板（3 层给厚度）。
   板在世界坐标里，随透视、进深度缓冲，被云真正遮挡。 */
var TEXT_VS = [
  'varying vec2 vUv;',
  'void main(){',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}'
].join('\n');

var TEXT_FS = [
  'precision highp float;',
  'uniform sampler2D map;',
  'uniform float uLit;',
  'uniform float uExit;',
  'uniform float uOpacity;',
  'varying vec2 vUv;',
  'void main(){',
  '  float a = texture2D(map, vUv).a;',
  '  if (a < 0.035) discard;',
  '  vec3 c = mix(vec3(0.58, 0.62, 0.76), vec3(1.0), uLit);',
  '  gl_FragColor = vec4(c, a * uOpacity * (1.0 - uExit * 0.85));',
  '}'
].join('\n');

function initText3D() {
  if (TXT.ready || !window.THREE) return;
  TXT.scene = new THREE.Scene();
  TXT.cam = new THREE.PerspectiveCamera(61.9275, W / Math.max(1, H), 0.1, 300);
  TXT.cam.rotation.order = 'ZXY';
  TXT.ready = true;
  resizeText3D();
}

function resizeText3D() {
  if (!TXT.ready || !gfx.renderer) return;
  try {
    var pr = qualityPR();
    var rw = Math.max(2, Math.round(W * pr));
    var rh = Math.max(2, Math.round(H * pr));
    if (TXT.rt && TXT.rtW === rw && TXT.rtH === rh) return;
    var dt = new THREE.DepthTexture(rw, rh);
    dt.minFilter = THREE.NearestFilter;
    dt.magFilter = THREE.NearestFilter;
    dt.type = THREE.UnsignedIntType;
    /* 先建新 RT，成功后再释放旧的：创建失败时旧尺寸继续用，不会黑屏。 */
    var nextRt = new THREE.WebGLRenderTarget(rw, rh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
      depthTexture: dt
    });
    nextRt.texture.generateMipmaps = false;
    var oldRt = TXT.rt, oldDt = TXT.depthTex;
    TXT.depthTex = dt;
    TXT.rt = nextRt;
    TXT.rtW = rw; TXT.rtH = rh;
    if (gfx.compMat) {
      gfx.compMat.uniforms.uText.value = nextRt.texture;
      gfx.compMat.uniforms.uTextDepth.value = dt;
      gfx.compMat.uniforms.uTextNear.value = TXT.cam.near;
      gfx.compMat.uniforms.uTextFar.value = TXT.cam.far;
    }
    if (oldRt) { try { oldRt.dispose(); } catch (e) {} }
    if (oldDt) { try { oldDt.dispose(); } catch (e) {} }
  } catch (e) { reportErr(e); }
}

/* 由句序号派生的确定性伪随机 [0,1)：同一句在电脑和手机上得到同一个值。 */
function lineRand(idx, salt) {
  var h = Math.imul((idx | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x27d4eb2f);
  h = (h ^ (h >>> 15)) >>> 0;
  return h / 4294967296;
}

function buildLineText(line, idx, forceX, forceY) {
  if (!TXT.ready || !line || !window.THREE) return null;
  var text = (line.text == null) ? '' : String(line.text);
  var chars = Array.from(text);
  var n = chars.length;
  if (!n) return null;

  var aspect = W / Math.max(1, H);
  var portrait = aspect < 0.92;
  var tScale = textScale();
  var charH = (portrait ? 1.32 : 3.00) * tScale;
  var maxW = (portrait ? 5.0 : 12.0) * tScale;
  var dist = portrait ? 18.0 : 23.0;
  var spaceW = charH * 0.34;
  var times = lineTimes(line);

  /* 排版：最多 3 行 */
  var rows = [], row = [], rowW = 0, i, ch, w, isSpace;
  for (i = 0; i < n; i++) {
    ch = chars[i];
    isSpace = (ch === ' ' || ch === '　' || ch === '\t');
    w = isSpace ? spaceW : glyphAdvance(ch) * charH;
    if (row.length && rowW + w > maxW) { rows.push(row); row = []; rowW = 0; }
    row.push(i); rowW += w;
  }
  if (row.length) rows.push(row);
  while (rows.length > 3) {
    var last = rows.pop();
    for (var q = 0; q < last.length; q++) rows[rows.length - 1].push(last[q]);
  }

  var rowH = charH * 1.30;
  var blockH = rows.length * rowH;
  var centerY = portrait ? 1.60 : 0.80;
  var topY = centerY + blockH * 0.5 - rowH * 0.5;

  var depth = charH * 0.12;
  var charAnchors = [];

  /* 排版：先算出每个字的世界坐标 */
  var place = [], r, k;
  for (r = 0; r < rows.length; r++) {
    var ids = rows[r], rw = 0;
    for (k = 0; k < ids.length; k++) {
      var cc0 = chars[ids[k]];
      rw += (cc0 === ' ' || cc0 === '　' || cc0 === '\t') ? spaceW : glyphAdvance(cc0) * charH;
    }
    var penX = -rw * 0.5;
    var baseY = topY - r * rowH;
    for (k = 0; k < ids.length; k++) {
      var ci = ids[k];
      var cc = chars[ci];
      var sp = (cc === ' ' || cc === '　' || cc === '\t');
      var adv = sp ? spaceW : glyphAdvance(cc) * charH;
      var cx = penX + adv * 0.5;
      penX += adv;
      if (sp) continue;
      place.push({ index: ci, ch: cc, x: cx, y: baseY });
    }
  }
  if (!place.length) return null;

  /* 整句字形画进一张图集：每字一块 α 字形，纯白实心，不是粒子 */
  var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (var pi = 0; pi < place.length; pi++) {
    minX = Math.min(minX, place[pi].x - charH * 0.5);
    maxX = Math.max(maxX, place[pi].x + charH * 0.5);
    minY = Math.min(minY, place[pi].y - charH * 0.5);
    maxY = Math.max(maxY, place[pi].y + charH * 0.5);
  }
  var padW = charH * 0.12;
  var worldW = (maxX - minX) + padW * 2;
  var worldH = (maxY - minY) + padW * 2;
  var pxPerW = 192 / charH;
  var atlW = Math.max(16, Math.min(2048, Math.round(worldW * pxPerW)));
  var atlH = Math.max(16, Math.min(1024, Math.round(worldH * pxPerW)));
  pxPerW = Math.min(atlW / worldW, atlH / worldH);

  var atlas = document.createElement('canvas');
  atlas.width = atlW;
  atlas.height = atlH;
  var actx = atlas.getContext('2d');
  actx.clearRect(0, 0, atlW, atlH);
  actx.fillStyle = '#fff';
  actx.textAlign = 'center';
  actx.textBaseline = 'middle';
  actx.font = '400 ' + (GLYPH_FONT * charH * pxPerW / GLYPH_BOX) + 'px ' + GLYPH_FAMILY;
  var uvMap = [];
  for (var pj = 0; pj < place.length; pj++) {
    var plc = place[pj];
    var gx = (plc.x - minX + padW) * pxPerW;
    var gy = (maxY + padW - plc.y) * pxPerW;
    try { actx.fillText(plc.ch, gx, gy); } catch (e) {}
    uvMap.push({
      u0: (plc.x - charH * 0.5 - minX + padW) * pxPerW / atlW,
      u1: (plc.x + charH * 0.5 - minX + padW) * pxPerW / atlW,
      v0: (maxY + padW - (plc.y + charH * 0.5)) * pxPerW / atlH,
      v1: (maxY + padW - (plc.y - charH * 0.5)) * pxPerW / atlH
    });
  }

  var tex = new THREE.CanvasTexture(atlas);
  tex.flipY = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  try {
    var maxAn = (gfx.renderer && gfx.renderer.capabilities) ? gfx.renderer.capabilities.getMaxAnisotropy() : 1;
    tex.anisotropy = Math.min(8, maxAn || 1);
  } catch (e) { tex.anisotropy = 1; }

  var shared = {
    uNow: { value: S.t },
    uTime: { value: ambT },
    uExit: { value: 0 },
    uOpacity: { value: 0 }
  };
  var group = new THREE.Group();
  var mats = [], geos = [];

  for (var pk = 0; pk < place.length; pk++) {
    var pl = place[pk], uvm = uvMap[pk];
    var ct = times[pl.index];
    if (ct == null) ct = line.t + (line.dur > 0 ? line.dur : 3.4) * 0.9 * pl.index / Math.max(1, n);
    ct = num(ct, line.t);
    var isLit = S.t >= ct;

    var mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: tex },
        uLit: { value: isLit ? 1 : 0 },
        uExit: shared.uExit,
        uOpacity: shared.uOpacity,
        uNow: shared.uNow,
        uTime: shared.uTime
      },
      vertexShader: TEXT_VS,
      fragmentShader: TEXT_FS,
      transparent: true,
      depthTest: true,
      depthWrite: true,
      side: THREE.DoubleSide
    });
    var hh = charH * 0.5;
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      -hh, -hh, 0, hh, -hh, 0, hh, hh, 0, -hh, hh, 0
    ], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([
      uvm.u0, uvm.v1, uvm.u1, uvm.v1, uvm.u1, uvm.v0, uvm.u0, uvm.v0
    ], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    mats.push(mat);
    geos.push(geo);
    charAnchors.push({ t: ct, x: pl.x, y: pl.y, z: 0, lit: isLit, index: pl.index, mat: mat });
    for (var L = 0; L < 3; L++) {
      var slab = new THREE.Mesh(geo, mat);
      slab.position.set(pl.x, pl.y, (L - 1) * depth * 0.5);
      slab.frustumCulled = false;
      group.add(slab);
    }
  }

  var anchorZ = cam.z - dist;
  // 每句落在镜头左前方或右前方、上/中/下三个高度之一；相邻两句换边换高，不叠字
  var yLevels = portrait ? [-2.5, 0.6, 3.6] : [-4.6, 1.2, 6.4];
  var anchorX, anchorY;
  if (forceX != null) {
    anchorX = forceX;
    anchorY = (forceY != null) ? forceY : yLevels[1];
  } else {
    /* 落点只由「句序号」决定（不用随机数）：电脑和手机算出的是同一个位置，
       镜像时字才会出现在同一处。相邻句仍然换边、换高度，不叠字。 */
    var li = (idx | 0);
    var side = (li & 1) ? 1 : -1;
    var yi = ((li % 3) + 3) % 3;
    TXT.lastSide = side;
    TXT.lastY = yi;
    var r1 = lineRand(li, 1);
    var offX = portrait ? (1.0 + r1 * 0.4) : (8.8 + r1 * 2.0);
    anchorX = cam.x + side * offX;
    anchorY = yLevels[yi];
  }
  group.position.set(anchorX, anchorY, anchorZ);
  group.rotation.y = (lineRand(idx | 0, 2) - 0.5) * 0.02;

  return {
    mesh: group, shared: shared, mats: mats, geos: geos, atlas: tex,
    chars: charAnchors, out: false, exit: 0, age: 0, lineIdx: idx,
    anchorZ: anchorZ, anchorX: anchorX, anchorY: anchorY, dist: dist,
    seq: ++TXT.seq
  };
}

function lineChanged(i) {
  if (!TXT.ready) { TXT.pendingLine = i; return; }
  var line = (i >= 0 && S.lines[i]) ? S.lines[i] : null;
  for (var k = 0; k < TXT.groups.length; k++) TXT.groups[k].out = true;
  if (!line) {
    TXT.cur = null;
    showEmpty(hasInit && S.lines.length === 0);
    TXT.chamberTargetW = 0.0;
    return;
  }
  showEmpty(false);
  var g = null;
  try { g = buildLineText(line, i); } catch (e) { reportErr(e); }
  if (!g) { TXT.cur = null; TXT.chamberTargetW = 0.0; return; }
  TXT.scene.add(g.mesh);
  TXT.groups.push(g);
  TXT.cur = g;
  TXT.chamberTargetZ = g.anchorZ;
  TXT.chamberTargetX = g.anchorX;
  TXT.chamberTargetY = g.anchorY;
  TXT.chamberTargetW = (W / Math.max(1, H) < 0.92) ? 3.2 : 6.0;
  if (!TXT.chamberSet) {
    TXT.chamberZ = g.anchorZ;
    TXT.chamberX = g.anchorX;
    TXT.chamberY = g.anchorY;
    TXT.chamberW = TXT.chamberTargetW;
    TXT.chamberSet = true;
  }
  if (CFG.dive) cam.dive = Math.max(cam.dive, 0.55);
  strike(0.8 + Math.random() * 0.4, false);
  if (CFG.shake) shake += RM ? 0.05 : 0.26;
}

function charStrike(c) {
  var now = performance.now();
  if (now - lastCharBolt < 90) return;
  lastCharBolt = now;
  if (!TXT.cur || !TXT.cam) return;
  try {
    var v = new THREE.Vector3(c.x, c.y, 0);
    TXT.cur.mesh.updateMatrixWorld();
    v.applyMatrix4(TXT.cur.mesh.matrixWorld);
    v.project(TXT.cam);
    if (v.z > 1 || v.z < -1) return;
    var sx = (v.x * 0.5 + 0.5) * W;
    var sy = (-v.y * 0.5 + 0.5) * H;
    if (sx < -40 || sx > W + 40) return;
    flashA = Math.min(2.4, flashA + 0.05);
  } catch (e) {}
}

function updateLyrics() {
  var i = idxAt(S.t);
  if (i !== curIdx) {
    curIdx = i;
    S.idx = i;
    lineChanged(i);
  }
}

function disposeGroup(g) {
  if (!g) return;
  try { if (TXT.scene) TXT.scene.remove(g.mesh); } catch (e) {}
  try { if (g.geos) for (var i = 0; i < g.geos.length; i++) g.geos[i].dispose(); } catch (e) {}
  try { if (g.mats) for (var j = 0; j < g.mats.length; j++) g.mats[j].dispose(); } catch (e) {}
  try { if (g.atlas) g.atlas.dispose(); } catch (e) {}
}

function clearTextAll() {
  if (!TXT.scene) { TXT.groups = []; TXT.cur = null; return; }
  for (var i = 0; i < TXT.groups.length; i++) disposeGroup(TXT.groups[i]);
  TXT.groups = [];
  TXT.cur = null;
}

function syncTextUniforms() {
  for (var i = 0; i < TXT.groups.length; i++) {
    var u = TXT.groups[i].shared;
    if (!u) continue;
    u.uNow.value = S.t;
    u.uTime.value = ambT;
  }
}

function updateTextGroups(dt) {
  var i;
  syncTextUniforms();
  if (TXT.pendingLine !== null && TXT.ready) {
    var pl = TXT.pendingLine;
    TXT.pendingLine = null;
    lineChanged(pl);
  }
  for (i = TXT.groups.length - 1; i >= 0; i--) {
    var g = TXT.groups[i];
    g.age += dt;
    var be = clamp(g.age / 1.15, 0, 1);
    var bease = 1 - Math.pow(1 - be, 3);
    g.shared.uOpacity.value = bease;
    if (g.out) {
      g.exit = Math.min(1, g.exit + dt / (RM ? 2.8 : 1.8));
      g.shared.uExit.value = g.exit;
      g.mesh.position.y = g.anchorY - g.exit * g.exit * 1.9;
      g.mesh.position.z = g.anchorZ - g.exit * 2.4;
    } else {
      // 慢：从下方轻轻浮到位，不弹
      g.mesh.position.y = g.anchorY - (1 - bease) * 0.50;
      g.mesh.position.z = g.anchorZ + (1 - bease) * 0.80;
    }
    g.mesh.visible = CFG.showLyrics;
    if (g.exit >= 1) {
      disposeGroup(g);
      TXT.groups.splice(i, 1);
      if (TXT.cur === g) TXT.cur = null;
    }
  }
  var e1 = 1 - Math.exp(-dt * 2.2);
  TXT.chamberZ += (TXT.chamberTargetZ - TXT.chamberZ) * e1;
  TXT.chamberX += (TXT.chamberTargetX - TXT.chamberX) * (1 - Math.exp(-dt * 1.7));
  TXT.chamberY += (TXT.chamberTargetY - TXT.chamberY) * (1 - Math.exp(-dt * 1.7));
  TXT.chamberW += (TXT.chamberTargetW - TXT.chamberW) * (1 - Math.exp(-dt * 1.9));
  if (TXT.cur) {
    var chs = TXT.cur.chars;
    for (i = 0; i < chs.length; i++) {
      var c = chs[i];
      if (!c.lit && S.t >= c.t) {
        c.lit = true;
        if (c.mat && c.mat.uniforms.uLit) c.mat.uniforms.uLit.value = 1;
        charStrike(c);
      }
    }
  }
}

function showEmpty(on) {
  if (!emptyEl) return;
  if (on) emptyEl.classList.add('show');
  else emptyEl.classList.remove('show');
}

/* ---------- 5c. 形态设置 ----------
   宿主读 window.__stagePanel，变化时发 {type:'setting',payload:{key,value}}。
   值还会在 ready 后被整体重推一次，所以这里不需要自己存 localStorage。 */
var CFG = { showLyrics: true, track: true, camSpeed: 2.2, textSize: 'm', flashPower: 0.2, dive: false, shake: true, quality: autoQuality() };
window.__stagePanel = {
  title: '雷暴云砧',
  hint: '镜头会自动转向当前这句词；歌词是纯白的实体字。',
  items: [
    { key: 'showLyrics', label: '显示歌词', type: 'switch', def: true },
    { key: 'track', label: '镜头追踪歌词', type: 'switch', def: true },
    { key: 'camSpeed', label: '前进速度', type: 'range', min: 0.4, max: 3.0, step: 0.1, def: 2.2 },
    { key: 'dive', label: '换句俯冲', type: 'switch', def: false },
    { key: 'shake', label: '震动', type: 'switch', def: true },
    { key: 'textSize', label: '字号', type: 'segment', def: 'm',
      options: [{ v: 's', t: '小' }, { v: 'm', t: '中' }, { v: 'l', t: '大' }] },
    { key: 'flashPower', label: '闪电强度', type: 'range', min: 0, max: 1.5, step: 0.1, def: 0.2 },
    { key: 'quality', label: '画质', type: 'segment', def: autoQuality(),
      options: [{ v: 'low', t: '低' }, { v: 'mid', t: '中' }, { v: 'high', t: '高' }] }
  ]
};
function textScale() {
  return CFG.textSize === 's' ? 0.82 : (CFG.textSize === 'l' ? 1.18 : 1.0);
}
function applySetting(key, value) {
  if (key === 'showLyrics') {
    CFG.showLyrics = !!value;
    TXT.chamberTargetW = CFG.showLyrics ? ((W / Math.max(1, H) < 0.92) ? 3.2 : 6.0) : 0;
  } else if (key === 'track') {
    CFG.track = !!value;
  } else if (key === 'dive') {
    CFG.dive = !!value;
    if (!CFG.dive) cam.dive = 0;
  } else if (key === 'shake') {
    CFG.shake = !!value;
    if (!CFG.shake) { shake = 0; shakeX = 0; shakeY = 0; }
  } else if (key === 'camSpeed') {
    var v = Number(value);
    CFG.camSpeed = clamp(isFinite(v) ? v : 2.2, 0.4, 3.0);
  } else if (key === 'flashPower') {
    var f = Number(value);
    CFG.flashPower = clamp(isFinite(f) ? f : 0.2, 0, 1.5);
  } else if (key === 'quality') {
    var oldQ = CFG.quality;
    CFG.quality = (value === 'low' || value === 'mid' || value === 'high') ? value : autoQuality();
    if (CFG.quality !== oldQ) {
      rainDrops = null;   // 下一帧 ensureRain 按新档重建
      if (gfx.fallback) { try { buildFallbackPuffs(); } catch (e) {} }
      /* 只重分配 RT / 改像素比，不重建 renderer、不重排文字、不动相机。 */
      if (gfx.ok) {
        try { resize2D(); } catch (e) { reportErr(e); }
        try { resizeGL(); } catch (e) { reportErr(e); }
        try { resizeText3D(); } catch (e) { reportErr(e); }
        var qc = qualityCfg();
        try {
          if (gfx.marchMat) {
            gfx.marchMat.uniforms.uSteps.value = qc.steps;
            gfx.marchMat.uniforms.uShadow.value = qc.shadow;
          }
          if (gfx.compMat) {
            gfx.compMat.uniforms.uBloomN.value = qc.bloom;
            gfx.compMat.uniforms.uTextN.value = qc.textGlow;
          }
        } catch (e) { reportErr(e); }
      }
    }
  } else if (key === 'textSize') {
    CFG.textSize = (value === 's' || value === 'l') ? value : 'm';
    if (TXT.ready && curIdx >= 0 && S.lines[curIdx]) {
      try { relayoutText(); } catch (e) { reportErr(e); }
    }
  }
  for (var i = 0; i < TXT.groups.length; i++) {
    try { TXT.groups[i].mesh.visible = CFG.showLyrics; } catch (e) {}
  }
}


/* ---------- 6. 消息 ---------- */
window.addEventListener('message', function (ev) {
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === 'init') {
      var raw = Array.isArray(p.lines) ? p.lines : [];
      var lines = [];
      for (var i = 0; i < raw.length; i++) {
        var l = raw[i];
        if (!l || typeof l !== 'object') continue;
        var txt = (l.text == null) ? '' : String(l.text);
        if (!txt.length) continue;
        var t = Number(l.t);
        if (!isFinite(t)) t = 0;
        var dur = Number(l.dur);
        if (!isFinite(dur) || dur < 0) dur = 0;
        lines.push({
          t: t,
          dur: dur,
          text: txt,
          chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
        });
      }
      lines.sort(function (a, b) { return a.t - b.t; });
      S.lines = lines;
      duration = Math.max(0, num(p.duration, 0));
      hasInit = true;
      setAccent(p.accent);

      if (p.song && typeof p.song === 'object') {
        songMeta.name = p.song.name ? String(p.song.name) : '';
        var ar = p.song.artists;
        if (Array.isArray(ar)) songMeta.artist = ar.filter(function (x) { return x != null && x !== ''; }).join(' / ');
        else songMeta.artist = ar ? String(ar) : '';
      } else {
        songMeta.name = ''; songMeta.artist = '';
      }
      try {
        songNameEl.textContent = songMeta.name || '— — —';
        songArtistEl.textContent = songMeta.artist || '';
      } catch (e) {}

      if (typeof p.playing === 'boolean') S.playing = p.playing;
      else S.playing = true;

      curIdx = -2;
      S.idx = -1;
      clearTextAll();
      TXT.chamberW = 0;
      TXT.chamberTargetW = 0;
      TXT.chamberSet = false;
      showEmpty(false);
      if (CFG.dive) cam.dive = Math.max(cam.dive, 0.5);
      strike(1.0 + Math.random() * 0.5, true);
      updateLyrics();

    } else if (d.type === 'tick') {
      var tt = Number(p.time);
      if (isFinite(tt)) S.t = tt;                 /* 无条件采纳 */
      if (typeof p.playing === 'boolean') S.playing = p.playing;
      updateLyrics();

    } else if (d.type === 'beat') {
      var lv = num(p.level, 0.4);
      beatLevel = Math.max(beatLevel * 0.6, clamp(lv, 0, 1));
      beatIdx = num(p.index, 0);
      if (lv > 0.12) {
        if (CFG.shake) shake += (RM ? 0.02 : 0.12) * lv;
        if (lv > 0.35) {
          strike(0.45 + lv * 1.05, lv > 0.72);
        }
      }

    } else if (d.type === 'setting') {
      applySetting(p.key, p.value);

    } else if (d.type === 'live') {
      live.bpm = num(p.bpm, live.bpm);
      live.level = clamp(num(p.level, live.level), 0, 1);
      live.bass = clamp(num(p.bass, live.bass), 0, 1);
      live.mid = clamp(num(p.mid, live.mid), 0, 1);
      live.treble = clamp(num(p.treble, live.treble), 0, 1);
      if (typeof p.playing === 'boolean') S.playing = p.playing;
      if (live.bass > 0.62) {
        var now = performance.now();
        if (now - lastLiveStrike > 320) {
          lastLiveStrike = now;
          strike(0.55 + live.bass * 0.9, false);
        }
      }
    }
  } catch (e) { reportErr(e); }
});

/* ---------- 7. 交互 ---------- */
var mx = 0, my = 0, mxT = 0, myT = 0;
var lastActivity = 0;
function postActivity() {
  var now = performance.now();
  if (now - lastActivity < 140) return;
  lastActivity = now;
  try { parent.postMessage({ __c100: 1, type: 'activity' }, '*'); } catch (e) {}
}
window.addEventListener('mousemove', function (e) {
  mxT = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
  myT = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  postActivity();
}, { passive: true });
window.addEventListener('touchmove', function (e) {
  if (e.touches && e.touches[0]) {
    mxT = (e.touches[0].clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    myT = (e.touches[0].clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  }
  postActivity();
}, { passive: true });
window.addEventListener('keydown', function (e) {
  postActivity();
  if (e.code === 'Space' || e.key === ' ') {
    try { parent.postMessage({ __c100: 1, type: 'key', payload: { key: 'Space' } }, '*'); } catch (x) {}
  }
});

/* ---------- 8. 闪电 & 震屏状态 ---------- */
var cam = { z: 0, x: 0, y: 0, dive: 0, cut: 0, cutV: 0, lookYaw: 0, lookPitch: 0 };
var live = { bpm: 0, level: 0, bass: 0, mid: 0, treble: 0 };
var flashA = 0, flashB = 0;
var flashPosA = { x: 0, y: 0, z: -30 };
var flashPosB = { x: 0, y: 0, z: -20 };
var shake = 0, shakeX = 0, shakeY = 0;
var beatLevel = 0, beatIdx = 0;
var lastStrike = 0, lastLiveStrike = 0, lastCharBolt = 0;
var autoNext = 2.6;
var ambT = 0;
var flashScreen = 0;

function strike(power, big) {
  if (CFG.flashPower <= 0.001) return;
  /* 镜像模式：闪电完全由电脑端那帧决定，本机不再随机触发（否则会双闪/错位） */
  if (typeof AR === 'object' && AR && AR.mirror) return;
  var now = performance.now();
  if (now - lastStrike < 90) return;
  lastStrike = now;
  power = clamp(power, 0.2, 2.2) * CFG.flashPower;
  var side = Math.random() < 0.5 ? -1 : 1;
  var dz = 14 + Math.random() * 34;
  flashPosA.x = cam.x + side * (5.5 + Math.random() * 10);
  flashPosA.y = -3 + Math.random() * 18;
  flashPosA.z = cam.z - dz;
  flashPosB.x = cam.x - side * (2 + Math.random() * 8);
  flashPosB.y = 2 + Math.random() * 15;
  flashPosB.z = cam.z - dz * 0.55 - 6;

  flashA = Math.max(flashA, power * 1.75);
  flashB = Math.max(flashB, power * 0.85);
  if (CFG.shake) shake += RM ? 0.03 : (0.10 + power * 0.28);
  if (!RM && big && Math.random() < 0.35) {
    cam.cutV += (Math.random() < 0.5 ? -1 : 1) * (0.015 + Math.random() * 0.025);
  }

  // 闪电落在云里：把落点投到屏幕，画一条没入云层的短闪，落点再白一下
  var tipX = W * (side < 0 ? (0.18 + Math.random() * 0.16) : (0.66 + Math.random() * 0.16));
  var tipY = H * (0.40 + Math.random() * 0.18);
  if (TXT.cam && window.THREE) {
    try {
      var pv = new THREE.Vector3(flashPosA.x, flashPosA.y, flashPosA.z);
      pv.project(TXT.cam);
      if (pv.z > -1 && pv.z < 1) {
        tipX = (pv.x * 0.5 + 0.5) * W;
        tipY = (1 - (pv.y * 0.5 + 0.5)) * H;
      }
    } catch (e) {}
  }
  tipX = clamp(tipX, W * 0.06, W * 0.94);
  tipY = clamp(tipY, H * 0.24, H * 0.72);
  spawnBolt(tipX + (Math.random() - 0.5) * W * 0.04, -H * 0.06, tipY, 0.55 + power * 0.45, !big);
  flashScreen = Math.max(flashScreen, power * 0.35);
}

/* ---------- 9. 2D 闪电层 ---------- */
var bolts = [];

function spawnBolt(x0, y0, y1, power, small) {
  if (bolts.length > 26) bolts.shift();
  var len = y1 - y0;
  if (!isFinite(len) || len < 10) return;
  var segs = small ? (4 + (Math.random() * 2 | 0)) : (6 + (Math.random() * 5 | 0));
  var pts = [{ x: x0, y: y0 }];
  var drift = (Math.random() - 0.5) * 0.4;
  for (var i = 1; i <= segs; i++) {
    var f = i / segs;
    var px = x0 + drift * len * f + (Math.random() - 0.5) * (small ? 12 : 28);
    var py = y0 + len * f + (Math.random() - 0.5) * 8;
    pts.push({ x: px, y: py });
  }
  var branches = [];
  if (!small) {
    var bn = 1 + (Math.random() * 3 | 0);
    for (var b = 0; b < bn; b++) {
      var si = 1 + (Math.random() * (segs - 2) | 0);
      var src = pts[si] || pts[1];
      var blen = 18 + Math.random() * 72;
      var dir = Math.random() < 0.5 ? -1 : 1;
      var bp = [{ x: src.x, y: src.y }];
      var curx = src.x, cury = src.y;
      var steps = 2 + (Math.random() * 2 | 0);
      for (var s = 0; s < steps; s++) {
        curx += dir * (3 + Math.random() * 14);
        cury += blen / steps * (0.6 + Math.random() * 0.5);
        bp.push({ x: curx, y: cury });
      }
      branches.push(bp);
    }
  }
  var life = small ? 0.12 : 0.20 + Math.random() * 0.12;
  var last = pts[pts.length - 1];
  bolts.push({ pts: pts, br: branches, life: life, max: life, power: power, small: !!small,
    tipX: last.x, tipY: last.y });
}

var rainDrops = null;
function ensureRain() {
  if (rainDrops) return;
  rainDrops = [];
  var n = RM ? 55 : qualityCfg().rain;
  for (var i = 0; i < n; i++) {
    rainDrops.push({
      x: Math.random(), y: Math.random(), z: Math.random(),
      len: 0.03 + Math.random() * 0.16,
      sp: 0.5 + Math.random() * 1.4,
      w: 0.5 + Math.random() * 1.4
    });
  }
}
function drawRain(dt) {
  ensureRain();
  var ctx = bctx;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (var i = 0; i < rainDrops.length; i++) {
    var r = rainDrops[i];
    var spd = (0.35 + r.sp * 0.9) * (RM ? 0.35 : 1);
    r.y += dt * spd * (0.55 + r.z * 0.8);
    if (r.y > 1.12) { r.y = -0.12; r.x = Math.random(); }
    var x = r.x * W;
    var y = r.y * H;
    var len = r.len * H * (0.45 + r.z);
    var a = (0.03 + r.z * 0.09) * (RM ? 0.7 : 1);
    ctx.strokeStyle = 'rgba(176,188,228,' + a.toFixed(3) + ')';
    ctx.lineWidth = r.w * (0.6 + r.z);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.18, y + len);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBolts(dt) {
  var ctx = bctx;
  if (!ctx) return;
  if (!gfx.fallback) {
    ctx.clearRect(0, 0, W, H);
  }
  drawRain(dt);
  ctx.globalCompositeOperation = 'lighter';
  for (var i = bolts.length - 1; i >= 0; i--) {
    var bo = bolts[i];
    bo.life -= dt;
    if (bo.life <= 0) { bolts.splice(i, 1); continue; }
    var k = bo.life / bo.max;
    var a = Math.pow(k, 1.6) * bo.power;
    if (a <= 0.003) continue;
    drawBoltPath(ctx, bo, a);
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawBoltPath(ctx, bo, a) {
  var j, path = bo.pts;
  var yTop = path[0].y, yTip = bo.tipY;
  var passes = bo.small
    ? [[6, 150, 120, 255, 0.10, 0.04], [2.0, 238, 232, 255, 0.42, 0.16]]
    : [[18, 110, 76, 255, 0.06, 0.02], [7, 150, 118, 255, 0.16, 0.06], [2.6, 210, 195, 255, 0.42, 0.18], [1.6, 248, 246, 255, 0.62, 0.30]];
  for (var p = 0; p < passes.length; p++) {
    var ps = passes[p];
    var grad = ctx.createLinearGradient(0, yTop, 0, yTip);
    grad.addColorStop(0, 'rgba(' + ps[1] + ',' + ps[2] + ',' + ps[3] + ',' + (a * ps[4]).toFixed(3) + ')');
    grad.addColorStop(0.72, 'rgba(' + ps[1] + ',' + ps[2] + ',' + ps[3] + ',' + (a * ps[5]).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(' + ps[1] + ',' + ps[2] + ',' + ps[3] + ',0)');
    ctx.lineWidth = ps[0];
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.moveTo(path[0].x, path[0].y);
    for (j = 1; j < path.length; j++) ctx.lineTo(path[j].x, path[j].y);
    ctx.stroke();
    for (var b = 0; b < bo.br.length; b++) {
      var bp = bo.br[b];
      ctx.beginPath();
      ctx.moveTo(bp[0].x, bp[0].y);
      for (j = 1; j < bp.length; j++) ctx.lineTo(bp[j].x, bp[j].y);
      ctx.stroke();
    }
  }
  // 落点白光：云层从内部亮一下
  var R = Math.max(40, H * (0.14 + bo.power * 0.10));
  var rg = ctx.createRadialGradient(bo.tipX, bo.tipY, 0, bo.tipX, bo.tipY, R);
  rg.addColorStop(0, 'rgba(246,248,255,' + (a * 0.62).toFixed(3) + ')');
  rg.addColorStop(0.35, 'rgba(205,210,255,' + (a * 0.20).toFixed(3) + ')');
  rg.addColorStop(1, 'rgba(170,160,255,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(bo.tipX - R, bo.tipY - R, R * 2, R * 2);
}

/* ---------- 10. HUD ---------- */
var tcStr = '';
function fmtTC(t) {
  if (!isFinite(t) || t < 0) t = 0;
  var m = Math.floor(t / 60);
  var s = Math.floor(t % 60);
  var f = Math.floor((t % 1) * 30);
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + ':' + (f < 10 ? '0' : '') + f;
}
function updateHUD() {
  var s = fmtTC(S.t);
  if (s !== tcStr) {
    tcStr = s;
    try { tcodeEl.textContent = s; } catch (e) {}
  }
  try {
    if (progEl && duration > 0) {
      var pr = clamp(S.t / duration, 0, 1);
      progEl.style.width = (pr * 100).toFixed(2) + '%';
    }
  } catch (e) {}
  if (vflashEl) {
    var vf = clamp(flashScreen * 0.38 + flashA * 0.035, 0, 0.32);
    vflashEl.style.opacity = vf.toFixed(3);
  }
}

/* ---------- 11. FX 更新 ---------- */
function updateFX(dt) {
  ambT += dt;
  var ease = Math.min(1, dt * 3.2);
  mx += (mxT - mx) * ease;
  my += (myT - my) * ease;

  // 镜头一直明显地向前飞：字钉在世界里，从镜头左前/右前方掠过；暂停时停住
  var moving = S.playing ? 1 : 0;
  var spd = (TXT.cur ? (1.45 + live.bass * 0.35) : 2.6) * CFG.camSpeed;
  if (TXT.cur) {
    // 快到这句词时收速，避免飞过头把字顶出画面
    var dd = cam.z - TXT.cur.anchorZ;
    spd *= 0.15 + 0.85 * clamp((dd - 9.0) / 7.0, 0, 1);
  }
  var speed = moving * spd;
  cam.z -= speed * dt;

  cam.dive += (0 - cam.dive) * Math.min(1, dt * 2.3);
  cam.cut += (0 - cam.cut) * Math.min(1, dt * 3.5);
  cam.cutV += (0 - cam.cutV) * Math.min(1, dt * 8.0);
  cam.cut += cam.cutV * dt;

  // 主要运动交给前进；横摆收小，竖屏再收，字才不会甩出画面
  var narrowCam = (W / Math.max(1, H)) < 0.92;
  cam.x = (Math.sin(cam.z * 0.045 + 0.7) * 1.8 + Math.sin(ambT * 0.23) * 0.5) * (narrowCam ? 0.14 : 1);

  // 镜头自动追踪当前这句词：朝它转过去，慢慢转，转完保持
  var tYaw = 0, tPitch = 0;
  if (CFG.track && CFG.showLyrics && TXT.cur) {
    var tdx = TXT.cur.anchorX - cam.x;
    var tdy = TXT.cur.anchorY - 1.15;
    var tdz = Math.max(2, cam.z - TXT.cur.anchorZ);
    var thr = 2.0 - Math.min(1.2, Math.max(0, (tdz - 8) / 10));
    tYaw = clamp(Math.atan2(-tdx, tdz) * 0.92, -0.52, 0.52);
    tPitch = clamp(Math.atan2(tdy, tdz) * 0.92, -0.34, 0.34);
    var tl = 1 - Math.exp(-dt * thr);
    cam.lookYaw += (tYaw - cam.lookYaw) * tl;
    cam.lookPitch += (tPitch - cam.lookPitch) * tl;
  } else {
    var tl2 = 1 - Math.exp(-dt * 1.6);
    cam.lookYaw += (0 - cam.lookYaw) * tl2;
    cam.lookPitch += (0 - cam.lookPitch) * tl2;
  }

  flashA *= Math.exp(-dt * 9.5);
  flashB *= Math.exp(-dt * 12.0);
  if (flashA < 0.002) flashA = 0;
  if (flashB < 0.002) flashB = 0;
  shake *= Math.exp(-dt * 6.5);
  if (shake < 0.003) shake = 0;
  shakeX = (Math.random() * 2 - 1) * shake;
  shakeY = (Math.random() * 2 - 1) * shake;
  flashScreen *= Math.exp(-dt * 10.0);
  beatLevel *= Math.exp(-dt * 3.0);

  if (!RM) {
    autoNext -= dt;
    if (autoNext <= 0) {
      autoNext = 2.8 + Math.random() * 4.4;
      strike(0.5 + Math.random() * 0.9, Math.random() < 0.4);
    }
  }
}

/* ---------- 12. 降级：2D 风暴背景 ---------- */
var fbPuffs = [];
function buildFallbackPuffs() {
  fbPuffs = [];
  var n = qualityCfg().puffs;
  for (var i = 0; i < n; i++) {
    fbPuffs.push({
      x: Math.random(), y: Math.random() * 0.85,
      r: 0.1 + Math.random() * 0.3,
      s: 0.01 + Math.random() * 0.045,
      a: 0.05 + Math.random() * 0.14,
      ph: Math.random() * 6.28
    });
  }
}
function initFallback() {
  gfx.fallback = true;
  gfx.ok = false;
  try { glCanvas.style.display = 'none'; } catch (e) {}
  buildFallbackPuffs();
}
function drawFallback(dt) {
  var ctx = bctx;
  if (!ctx) return;
  var g = ctx.createLinearGradient(0, 0, 0, H);
  try {
    g.addColorStop(0, 'rgb(12,10,28)');
    g.addColorStop(0.42, 'rgb(28,24,56)');
    g.addColorStop(0.72, 'rgb(16,15,32)');
    g.addColorStop(1, 'rgb(6,6,14)');
  } catch (e) { g = '#0a0a16'; }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.globalCompositeOperation = 'source-over';
  for (var i = 0; i < fbPuffs.length; i++) {
    var p = fbPuffs[i];
    var px = ((p.x + ambT * p.s * 0.02) % 1) * W;
    var py = p.y * H + Math.sin(ambT * 0.25 + p.ph) * 12;
    var rr = p.r * Math.min(W, H);
    var gr = ctx.createRadialGradient(px, py, 0, px, py, rr);
    var ac = 'rgba(' + Math.round(accent[0] * 0.25 + 40) + ',' + Math.round(accent[1] * 0.22 + 38) + ',' + Math.round(accent[2] * 0.3 + 70) + ',';
    try {
      gr.addColorStop(0, ac + (p.a * 0.9).toFixed(3) + ')');
      gr.addColorStop(0.55, ac + (p.a * 0.35).toFixed(3) + ')');
      gr.addColorStop(1, ac + '0)');
    } catch (e) { continue; }
    ctx.fillStyle = gr;
    ctx.fillRect(px - rr, py - rr, rr * 2, rr * 2);
  }
  ctx.globalCompositeOperation = 'lighter';
  if (flashA > 0.01) {
    var fa = clamp(flashA * 0.18, 0, 0.5);
    var fg = ctx.createRadialGradient(W * 0.5, H * 0.35, 0, W * 0.5, H * 0.35, Math.max(W, H) * 0.7);
    try {
      fg.addColorStop(0, 'rgba(190,170,255,' + fa.toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(90,60,200,0)');
    } catch (e) { fg = null; }
    if (fg) { ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H); }
  }
  ctx.globalCompositeOperation = 'source-over';
  drawFallbackLyric();
}

/* WebGL 不可用时的 2D 降级歌词（正常路径永远是 3D 实体字） */
function drawFallbackLyric() {
  var line = (S.idx >= 0 && S.lines[S.idx]) ? S.lines[S.idx] : null;
  if (!line || !line.text) return;
  var text = String(line.text);
  var chars = Array.from(text);
  var n = chars.length;
  if (!n) return;
  var ctx = bctx;
  var size = Math.min(W * 0.075, H * 0.075, 54);
  var times = lineTimes(line);
  ctx.save();
  ctx.font = '900 ' + Math.round(size) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  var full = ctx.measureText(text).width;
  var k = Math.min(1, (W * 0.86) / Math.max(1, full));
  var x = W * 0.5 - full * k * 0.5;
  var y = H * 0.62;
  ctx.shadowBlur = 24;
  for (var i = 0; i < n; i++) {
    var w = ctx.measureText(chars[i]).width * k;
    var on = times[i] != null && S.t >= times[i];
    ctx.fillStyle = on ? 'rgba(244,246,255,0.95)' : 'rgba(122,134,180,0.32)';
    ctx.shadowColor = on ? 'rgba(150,120,255,0.9)' : 'rgba(0,0,0,0)';
    ctx.fillText(chars[i], x + w * 0.5, y);
    x += w;
  }
  ctx.restore();
}


/* =====================================================================
   3D：体积云峡谷 + 云内闪电
   ===================================================================== */

/* ---------- 13. 噪声体数据 ---------- */
function hash01(n, seed) {
  n = (n * 374761393 + seed * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177 | 0;
  n = (n ^ (n >>> 16)) >>> 0;
  return n / 4294967296;
}

function tileNoise(size, cells, seed) {
  var out = new Float32Array(size * size * size);
  var lat = new Float32Array(cells * cells * cells);
  var cc = cells * cells;
  for (var i = 0; i < lat.length; i++) lat[i] = hash01(i * 7 + seed * 131, seed);
  var scale = cells / size;
  var z, y, x;
  var yi, zi;
  for (z = 0; z < size; z++) {
    var fz = z * scale, z0 = fz | 0, tz = fz - z0, sz = tz * tz * (3 - 2 * tz);
    var z1 = (z0 + 1) % cells;
    z0 = z0 % cells;
    for (y = 0; y < size; y++) {
      var fy = y * scale, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      var y1 = (y0 + 1) % cells;
      y0 = y0 % cells;
      yi = y * size;
      for (x = 0; x < size; x++) {
        var fx = x * scale, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        var x1 = (x0 + 1) % cells;
        x0 = x0 % cells;
        var c000 = lat[x0 + y0 * cells + z0 * cc];
        var c100 = lat[x1 + y0 * cells + z0 * cc];
        var c010 = lat[x0 + y1 * cells + z0 * cc];
        var c110 = lat[x1 + y1 * cells + z0 * cc];
        var c001 = lat[x0 + y0 * cells + z1 * cc];
        var c101 = lat[x1 + y0 * cells + z1 * cc];
        var c011 = lat[x0 + y1 * cells + z1 * cc];
        var c111 = lat[x1 + y1 * cells + z1 * cc];
        var a = c000 + (c100 - c000) * sx;
        var b = c010 + (c110 - c010) * sx;
        var c = c001 + (c101 - c001) * sx;
        var d = c011 + (c111 - c011) * sx;
        var e = a + (b - a) * sy;
        var f = c + (d - c) * sy;
        out[x + yi + z * size * size] = e + (f - e) * sz;
      }
    }
  }
  return out;
}

function buildNoiseTexture() {
  var N = 64;
  var data = new Uint8Array(N * N * N * 4);
  var chans = [
    tileNoise(N, 8, 7),
    tileNoise(N, 16, 23),
    tileNoise(N, 32, 41),
    tileNoise(N, 6, 59)
  ];
  var idx = 0;
  var total = N * N * N;
  for (var i = 0; i < total; i++) {
    data[idx++] = (chans[0][i] * 255) | 0;
    data[idx++] = (chans[1][i] * 255) | 0;
    data[idx++] = (chans[2][i] * 255) | 0;
    data[idx++] = (chans[3][i] * 255) | 0;
  }
  var tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/* ---------- 14. 着色器 ---------- */
var MARCH_VS = `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

var MARCH_FS = `
precision highp float;
precision highp sampler3D;

varying vec2 vUv;

uniform sampler3D uNoise;
uniform vec2  uRes;
uniform vec3  uCam;
uniform vec3  uRot;
uniform float uTime;
uniform vec3  uAccent;
uniform float uFlashA;
uniform float uFlashB;
uniform vec3  uFlashPosA;
uniform vec3  uFlashPosB;
uniform float uBass;
uniform float uGlow;
uniform float uChamberZ;
uniform float uChamberX;
uniform float uChamberY;
uniform float uChamberW;
uniform float uTextGlow;
uniform float uSteps;    /* 低/中档提前退出，高档 84 = 原样走满 */
uniform float uShadow;   /* 0 = 关云自阴影（低档），1 = 开 */

out highp vec4 outColor;

#define STEPS 84
const float STEP_LEN = 1.10;
const vec3 SUN_DIR = normalize(vec3(0.30, 0.90, 0.22));

float fbm3(vec3 p){
  vec4 a = texture(uNoise, p);
  vec4 b = texture(uNoise, p * vec3(2.07, 1.93, 2.13) + 0.317);
  return a.r * 0.54 + a.g * 0.24 + a.b * 0.09 + b.r * 0.13;
}

float cloudDensity(vec3 p){
  float center = sin(p.z * 0.045 + 0.7) * 3.2;
  float dx = abs(p.x - center);

  // 歌词腔体：在文字高度把峡谷向两侧让开，形成左右两片云壁
  float chz = exp(-pow((p.z - uChamberZ) / 16.0, 2.0));
  float chy = smoothstep(-10.0, -4.0, p.y) * smoothstep(17.0, 10.0, p.y);
  float inner = 2.6 + uChamberW * chz * chy;
  // 腔体跟着这句词的位置走：词在左前/右前，云就地为它让开一块
  float chamX = mix(center, uChamberX, chz * chy);
  float dxC = abs(p.x - chamX);
  float wall = smoothstep(inner, inner + 5.0, dxC);

  vec3 q = p;
  q.y -= uTime * 0.30;
  q.x += sin(p.z * 0.068 + uTime * 0.11) * 1.8;

  vec3 wv = texture(uNoise, q * 0.019 + vec3(0.0, uTime * 0.0035, 0.0)).rgb - 0.5;
  q += wv * (7.5 + uBass * 5.0);

  float f  = fbm3(q * 0.050);
  float fd = fbm3(q * 0.090 + 4.31);

  float up   = smoothstep(-2.5, 2.5, p.y);
  float top  = smoothstep(29.0, 13.0, p.y);
  float tower = up * top;
  float sea  = smoothstep(-3.0, -9.5, p.y);

  // 积雨云顶部铁砧：高空向两侧铺开，承接紫电的内部散射
  float anvY = smoothstep(22.5, 28.5, p.y) * smoothstep(42.0, 33.5, p.y);
  float anv = anvY * smoothstep(19.0, 4.0, dx);

  float mask = max(wall * tower, sea * 0.92);
  mask = max(mask, anv * 0.96);
  mask += 0.005 * tower;

  float cover = mix(0.640, 0.405, wall);
  cover -= 0.10 * sea;
  cover = mix(cover, 0.445, anv * 0.85);

  float d = smoothstep(cover, cover + 0.200, f + (fd - 0.5) * 0.075);
  d *= clamp(mask, 0.0, 1.0);
  // 腔体里保留一层薄雾，只放在文字背后：前面保持通透，字不会被雾吃掉
  float behind = smoothstep(uChamberZ + 1.5, uChamberZ - 6.0, p.z);
  d += 0.012 * chz * chy * behind * (1.0 - clamp(d, 0.0, 1.0));
  return d * 1.10;
}

vec3 skyCol(vec3 rd){
  float h = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 deep  = vec3(0.006, 0.007, 0.018);
  vec3 horiz = mix(vec3(0.026, 0.022, 0.052), uAccent * 0.12, 0.55);
  vec3 c = mix(horiz, deep, smoothstep(0.30, 0.95, h));
  c += uAccent * 0.026 * exp(-abs(rd.y) * 5.5);
  // 地平线云隙里的暖光，和上方的冷蓝云体对冲
  c += vec3(0.38, 0.26, 0.15) * exp(-abs(rd.y) * 9.0) * 0.11;
  c += mix(uAccent, vec3(1.0), 0.35) * (uFlashA + uFlashB) * 0.010;
  c += uAccent * uGlow * 0.010;
  return c;
}

vec3 marchRay(vec3 ro, vec3 rd, out float hitDist){
  float jitter = fract(sin(dot(vUv * uRes, vec2(12.9898, 78.233))) * 43758.5453 + uTime * 0.371);
  vec3 acc = vec3(0.0);
  float trans = 1.0;
  hitDist = 200.0;
  vec3 sunCol = mix(vec3(0.96, 0.96, 1.0), vec3(0.34, 0.50, 0.92), 0.62);

  for (int i = 0; i < STEPS; i++){
    if (float(i) >= uSteps) break;
    float dist = 0.7 + (float(i) + jitter) * STEP_LEN;
    vec3 p = ro + rd * dist;
    float d = cloudDensity(p);
    if (d > 0.0035){
      if (hitDist > 199.0) hitDist = dist;
      float hgt = clamp((p.y + 8.0) * 0.032, 0.0, 1.0);

      float sh = 1.0;
      if (uShadow > 0.5 && d > 0.035){
        float sd = fbm3((p + SUN_DIR * 5.5) * 0.050);
        sh = exp(-max(0.0, sd - 0.44) * 7.5);
      }

      vec3 amb = mix(vec3(0.004, 0.006, 0.015), vec3(0.020, 0.026, 0.052), hgt);
      vec3 lit = amb + sunCol * sh * (0.028 + 0.48 * hgt);
      // 背光面沉到冷蓝黑，和受光面拉开硬对比
      lit += vec3(0.008, 0.016, 0.038) * (1.0 - sh) * hgt;

      if (uFlashA > 0.003){
        float da = length(p - uFlashPosA);
        lit += vec3(0.96, 0.97, 1.0) * (uFlashA * 3.0) * exp(-da * 0.180);
      }
      if (uFlashB > 0.003){
        float db = length(p - uFlashPosB);
        lit += vec3(0.80, 0.70, 1.0) * (uFlashB * 1.6) * exp(-db * 0.340);
      }

      lit += mix(vec3(0.30, 0.18, 0.26), uAccent, 0.55) * smoothstep(8.0, 26.0, p.y) * 0.30;
      // 砧顶受光的暖边：冷蓝云体里的一点赭色对冲
      lit += vec3(0.52, 0.26, 0.10) * sh * smoothstep(17.0, 26.0, p.y) * 0.20;

      // 腔体四周的云压暗：字浮在暗云之间，亮底上也有硬边
      float cdz = exp(-pow((p.z - uChamberZ) / 16.0, 2.0));
      float cdy = smoothstep(-10.0, -4.0, p.y) * smoothstep(17.0, 10.0, p.y);
      float cdx = abs(p.x - uChamberX);
      lit *= 1.0 - 0.42 * cdz * cdy * smoothstep(18.0, 6.0, cdx);

      // 歌词本身就是腔体里的光源：紫电把左右云壁从内部染亮
      if (uTextGlow > 0.002){
        float dt2 = length(p - vec3(uChamberX, uChamberY, uChamberZ));
        lit += mix(uAccent, vec3(0.88, 0.86, 1.0), 0.15) * uTextGlow * 0.40 * exp(-dt2 * 0.16);
      }

      acc += trans * lit * d * STEP_LEN * 0.95;
      trans *= exp(-d * STEP_LEN * 2.35);
      if (trans < 0.012) break;
    }
  }

  acc += skyCol(rd) * trans;
  return acc;
}

void main(){
  vec2 uv = vUv * 2.0 - 1.0;
  uv.x *= uRes.x / uRes.y;

  float tanH = 0.60;
  vec3 rd = normalize(vec3(uv * tanH, -1.0));

  float cy = cos(uRot.y), sy = sin(uRot.y);
  rd = vec3(cy * rd.x + sy * rd.z, rd.y, -sy * rd.x + cy * rd.z);

  float cp = cos(uRot.x), sp = sin(uRot.x);
  rd = vec3(rd.x, cp * rd.y - sp * rd.z, sp * rd.y + cp * rd.z);

  float cr = cos(uRot.z), sr = sin(uRot.z);
  rd.xy = vec2(cr * rd.x - sr * rd.y, sr * rd.x + cr * rd.y);
  rd = normalize(rd);

  float hitD = 200.0;
  vec3 col = marchRay(uCam, rd, hitD);
  // alpha 通道存第一个云体命中距离，供 3D 文字做真实遮挡
  outColor = vec4(col, clamp(hitD / 200.0, 0.0, 1.0));
}
`;

var COMP_FS = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uTex;
uniform vec2  uRes;
uniform float uTime;
uniform float uFlash;
uniform vec3  uAccent;
uniform float uGlow;
uniform sampler2D uText;
uniform sampler2D uTextDepth;
uniform float uTextNear;
uniform float uTextFar;
uniform float uTextGlow;
uniform float uArAlpha;   /* 1.0 = 正常；AR 实景叠加时 < 1，让摄像头画面透出 */
uniform float uBloomN;    /* 云泛光迭代数，高档 8 */
uniform float uTextN;     /* 文字辉光迭代数，高档 8 */

out highp vec4 outColor;

float h21(vec2 p){
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

vec3 aces(vec3 x){
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main(){
  vec2 uv = vUv;
  vec2 dir = uv - vec2(0.5);
  float r2 = dot(dir, dir);
  float aspect = uRes.x / uRes.y;
  vec2 d2 = vec2(dir.x / aspect, dir.y);

  float ca = (0.0009 + uFlash * 0.0038) * (0.25 + r2 * 2.4);
  vec3 col;
  col.r = texture(uTex, uv + d2 * ca * 1.7).r;
  col.g = texture(uTex, uv).g;
  col.b = texture(uTex, uv - d2 * ca * 1.7).b;

  vec3 bl = vec3(0.0);
  for (int i = 0; i < 8; i++){
    if (float(i) >= uBloomN) break;
    float a = float(i) * 0.785398;
    vec2 o = vec2(cos(a), sin(a)) * 0.0062;
    bl += texture(uTex, uv + o).rgb;
    bl += texture(uTex, uv + o * 2.6).rgb * 0.55;
  }
  bl /= (uBloomN * 1.5);   /* 高档 8*1.5=12，与原来完全一致；低档同亮度减半采样 */
  col += max(bl - 0.32, 0.0) * 0.34 + bl * 0.05;

  col += vec3(0.97, 0.98, 1.0) * uFlash * 0.13 * (1.0 - r2 * 0.55);
  col += uAccent * uGlow * 0.012;

  // ---- 3D 歌词：真实深度合成（被云体挡住时只透出紫电微光） ----
  vec4 tx = texture(uText, uv);
  float tg = 0.0;
  for (int i = 0; i < 8; i++){
    if (float(i) >= uTextN) break;
    float a = float(i) * 0.785398;
    vec2 o = vec2(cos(a), sin(a));
    tg += texture(uText, uv + o * 0.0030).a;
    tg += texture(uText, uv + o * 0.0075).a * 0.45;
    tg += texture(uText, uv + o * 0.0140).a * 0.14;
    tg += texture(uText, uv + o * 0.0240).a * 0.06;
  }
  tg /= (uTextN * 1.5);    /* 高档 8*1.5=12，与原来完全一致 */
  // 字周围的云先压暗，任何闪电亮度下字都有暗底衬着
  float backing = clamp(tg * 1.75, 0.0, 1.0);
  col *= 1.0 - 0.50 * backing;
  float textMask = 0.0;
  if (tx.a > 0.002){
    float dz = texture(uTextDepth, uv).r;
    float ndc = dz * 2.0 - 1.0;
    float tdist = (2.0 * uTextNear * uTextFar) / (uTextFar + uTextNear - ndc * (uTextFar - uTextNear));
    float cloudD = texture(uTex, uv).a * 200.0;
    // 云在字前面时仍然压一层，但保底 45%，白字不会整块被吃掉
    float vis = mix(0.45, 1.0, exp(-max(0.0, tdist - cloudD) * 0.24));
    vec3 tcol = tx.rgb + uAccent * uTextGlow * 0.035;
    textMask = clamp(tx.a * vis, 0.0, 1.0);
    col = mix(col, tcol, textMask);
  }

  // 文字辉光：只描边、不糊字心，未唱的字保持暗、已唱的字保持白亮
  col += mix(uAccent, vec3(0.92, 0.95, 1.0), 0.35) * tg * (0.055 + uTextGlow * 0.06)
         * (1.0 - 0.72 * clamp(tx.a, 0.0, 1.0));

  float vig = smoothstep(0.98, 0.16, r2 * 2.0);
  col *= mix(0.44, 1.0, vig);

  col = aces(col * 1.02);
  col = pow(col, vec3(1.0 / 2.2));
  col += vec3(0.008, 0.005, 0.018) * (1.0 - col);

  float g = h21(uv * uRes + fract(uTime * 0.7) * 73.0);
  col += (g - 0.5) * 0.026;

  /* 正常模式 textMask=0、uArAlpha=1，输出与原来完全一致。
     AR 实景叠加：云/天空半透明，歌词仍接近不透明（预乘 alpha）。 */
  float outA = mix(uArAlpha, 1.0, textMask);
  outColor = vec4(col * outA, outA);
}
`;

/* ---------- 15. Three 初始化 ---------- */
function initThree() {
  if (!window.THREE) throw new Error('THREE not found');
  var renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    antialias: false,
    alpha: true,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance'
  });
  if (!renderer.capabilities || !renderer.capabilities.isWebGL2) {
    try { renderer.dispose(); } catch (e) {}
    throw new Error('WebGL2 unavailable');
  }
  renderer.setClearColor(0x05060b, 1);
  renderer.setPixelRatio(qualityPR());
  renderer.setSize(W, H, true);
  gfx.renderer = renderer;

  var cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  gfx.cam = cam;

  gfx.noiseTex = buildNoiseTexture();
  initText3D();

  var rt = new THREE.WebGLRenderTarget(2, 2, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false
  });
  rt.texture.generateMipmaps = false;
  gfx.rt = rt;

  gfx.marchMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uNoise: { value: gfx.noiseTex },
      uRes: { value: new THREE.Vector2(W, H) },
      uCam: { value: new THREE.Vector3(0, 1, 0) },
      uRot: { value: new THREE.Vector3(0, 0, 0) },
      uTime: { value: 0 },
      uAccent: { value: new THREE.Vector3(accentV[0], accentV[1], accentV[2]) },
      uFlashA: { value: 0 },
      uFlashB: { value: 0 },
      uFlashPosA: { value: new THREE.Vector3(0, 0, -30) },
      uFlashPosB: { value: new THREE.Vector3(0, 0, -20) },
      uBass: { value: 0 },
      uGlow: { value: 0.5 },
      uChamberZ: { value: 0 },
      uChamberX: { value: 0 },
      uChamberY: { value: 0 },
      uChamberW: { value: 0 },
      uTextGlow: { value: 0 },
      uSteps: { value: qualityCfg().steps },
      uShadow: { value: qualityCfg().shadow }
    },
    vertexShader: MARCH_VS,
    fragmentShader: MARCH_FS,
    depthTest: false,
    depthWrite: false
  });

  gfx.compMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uTex: { value: rt.texture },
      uRes: { value: new THREE.Vector2(W, H) },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uAccent: { value: new THREE.Vector3(accentV[0], accentV[1], accentV[2]) },
      uGlow: { value: 0.5 },
      uText: { value: TXT.rt ? TXT.rt.texture : null },
      uTextDepth: { value: TXT.depthTex || null },
      uTextNear: { value: 0.1 },
      uTextFar: { value: 300 },
      uTextGlow: { value: 0 },
      uArAlpha: { value: 1.0 },
      uBloomN: { value: qualityCfg().bloom },
      uTextN: { value: qualityCfg().textGlow }
    },
    vertexShader: MARCH_VS,
    fragmentShader: COMP_FS,
    depthTest: false,
    depthWrite: false
  });

  var quadA = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gfx.marchMat);
  quadA.frustumCulled = false;
  var quadB = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gfx.compMat);
  quadB.frustumCulled = false;
  gfx.sceneA = new THREE.Scene();
  gfx.sceneA.add(quadA);
  gfx.sceneB = new THREE.Scene();
  gfx.sceneB.add(quadB);

  gfx.ok = true;
  gfx.ready = true;
  gfx.fallback = false;
  resizeGL();

  /* 预热一帧，把 shader 编译放在 ready 之后 */
  renderGL(0.016);
}

function resizeGL() {
  if (!gfx.renderer || !gfx.rt) return;
  try {
    var r = gfx.renderer;
    r.setPixelRatio(qualityPR());
    r.setSize(W, H, true);
    var scale = Math.min(1, 1200 / Math.max(1, Math.max(W, H))) * qualityCfg().march;
    var rw = Math.max(240, Math.round(W * scale));
    var rh = Math.max(150, Math.round(H * scale));
    gfx.rtW = rw;
    gfx.rtH = rh;
    gfx.rt.setSize(rw, rh);
    gfx.marchMat.uniforms.uRes.value.set(W, H);
    gfx.compMat.uniforms.uRes.value.set(W, H);
    resizeText3D();
  } catch (e) { reportErr(e); }
}

/* 投屏视角增量：window.__stageViewQuat = {x,y,z,w}（相对回正的四元数）。
   用舞台自己的 THREE 做 ZXY 欧拉分解，和 AR 模式同一套约定。 */
var _svq = null, _sve = null;
/* 偏航折回 (-π, π]：转一整圈也不会越滚越大，更不会被夹在一个角度上 */
function baseWrap(a) {
  if (!isFinite(a)) return 0;
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}
function stageViewEuler() {
  var q = window.__stageViewQuat;
  if (!q) return null;
  if (!isFinite(q.x) || !isFinite(q.y) || !isFinite(q.z) || !isFinite(q.w)) return null;
  var n = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  if (!(n > 1e-6)) return null;
  try {
    if (!_svq) {
      _svq = new THREE.Quaternion();
      _sve = new THREE.Euler(0, 0, 0, 'ZXY');
    }
    _svq.set(q.x / n, q.y / n, q.z / n, q.w / n);
    _sve.setFromQuaternion(_svq, 'ZXY');
    return _sve;
  } catch (e) {
    return null;
  }
}

function renderGL(dt) {
  if (!gfx.ok || !gfx.renderer) return;
  var t = ambT;
  var dive = cam.dive;

  var pitch = my * 0.075 + Math.sin(t * 0.37) * 0.018 - dive * 0.155 + cam.lookPitch;
  var yaw = -mx * 0.15 + Math.sin(t * 0.21) * 0.02 + cam.cut + cam.lookYaw;
  var roll = -mx * 0.030 + Math.sin(t * 0.27) * 0.012 + dive * 0.040;
  var camY = 1.15 + Math.sin(t * 0.50) * 0.32 + Math.sin(t * 0.17) * 0.18 - dive * 1.25 + shakeY * 0.16;
  var camX = cam.x + shakeX * 0.20 + Math.sin(t * 0.43) * 0.22;

  /* AR（仅 ?ar=1）：朝向完全交给陀螺仪四元数；机位只保留「一直往前飞」的 z，
     x/y 固定（不摆手、不上浮、不俯冲），手机端晃动少，也不和陀螺仪打架。
     正常播放时 AR.on 为 false，一行都不改变上面的运镜。 */
  if (typeof AR !== 'undefined' && AR && AR.on) {
    pitch = AR.pitch;
    yaw = AR.yaw;
    roll = AR.roll;
    if (AR.mirror) {
      /* 镜像：位置也是电脑端那一份（含它的横摆、俯冲、震屏） */
      camX = cam.x;
      camY = cam.y;
    } else {
      camX = AR.px;
      camY = AR.py;
    }
  }

  /* 投屏时手机陀螺仪：播放器把「相对回正」的增量四元数写到 __stageViewQuat，
     这里换算成和 AR 同一套 ZXY 欧拉角叠加到机位上。没有这个全局时零影响，
     正常播放/镜像模式都不会走到。 */
  var sve = stageViewEuler();
  if (sve) {
    /* 偏航放开到一整圈：手机转过头不该被「卡」在一个角度上。
       俯仰/翻滚仍收在翻转之前，避免镜头翻过去。 */
    pitch = clamp(pitch + sve.x, -1.45, 1.45);
    yaw = baseWrap(yaw + sve.y);
    roll = clamp(roll + sve.z, -1.1, 1.1);
  }

  var u = gfx.marchMat.uniforms;
  u.uCam.value.set(camX, camY, cam.z);
  u.uRot.value.set(pitch, yaw, roll);
  u.uTime.value = t;
  u.uFlashA.value = flashA;
  u.uFlashB.value = flashB;
  u.uFlashPosA.value.set(flashPosA.x, flashPosA.y, flashPosA.z);
  u.uFlashPosB.value.set(flashPosB.x, flashPosB.y, flashPosB.z);
  u.uBass.value = live.bass;
  u.uGlow.value = 0.35 + live.level * 0.8 + beatLevel * 0.6;
  u.uChamberZ.value = TXT.chamberZ;
  u.uChamberX.value = TXT.chamberX;
  u.uChamberY.value = TXT.chamberY;
  u.uChamberW.value = TXT.chamberW;
  u.uTextGlow.value = TXT.cur ? (0.30 + live.level * 0.5 + beatLevel * 0.55) : 0.0;
  var qc = qualityCfg();
  u.uSteps.value = qc.steps;
  u.uShadow.value = qc.shadow;

  var cu = gfx.compMat.uniforms;
  cu.uTime.value = t;
  cu.uFlash.value = clamp(flashScreen + flashA * 0.22 + beatLevel * 0.05, 0, 1.3);
  cu.uGlow.value = 0.35 + live.level * 0.8 + beatLevel * 0.6;
  cu.uBloomN.value = qc.bloom;
  cu.uTextN.value = qc.textGlow;
  cu.uTextGlow.value = u.uTextGlow.value;

  // 3D 歌词：和 raymarch 完全相同的透视与旋转；文字在世界里，镜头动字不动
  if (TXT.ready && TXT.rt && TXT.cam) {
    var tc = TXT.cam;
    tc.fov = 2 * Math.atan(0.60) * 180 / Math.PI;
    tc.aspect = W / Math.max(1, H);
    tc.updateProjectionMatrix();
    tc.position.set(camX, camY, cam.z);
    tc.rotation.set(pitch, yaw, roll, 'ZXY');
    tc.updateMatrixWorld();
    TXT.scene.updateMatrixWorld();
    gfx.renderer.setRenderTarget(TXT.rt);
    gfx.renderer.setClearColor(0x000000, 0);
    gfx.renderer.clear(true, true, false);
    gfx.renderer.render(TXT.scene, TXT.cam);
    gfx.renderer.setRenderTarget(null);
    gfx.renderer.setClearColor(
      (typeof AR !== 'undefined' && AR && AR.on && AR.mode === 'ar') ? 0x000000 : 0x05060b,
      (typeof AR !== 'undefined' && AR && AR.on && AR.mode === 'ar') ? 0 : 1
    );
  }

  try {
    gfx.renderer.setRenderTarget(gfx.rt);
    gfx.renderer.render(gfx.sceneA, gfx.cam);
    gfx.renderer.setRenderTarget(null);
    gfx.renderer.render(gfx.sceneB, gfx.cam);
  } catch (e) { reportErr(e); gfx.ok = false; initFallback(); }
}

/* ---------- 16. 启动 ---------- */
function boot() {
  if (gfx.ready || gfx.fallback) return;
  try {
    initThree();
  } catch (e) {
    try { console.warn('[542] WebGL init failed, falling back to 2D', e); } catch (x) {}
    try { gfx.ok = false; } catch (x) {}
    initFallback();
  }
}

/* ---------- 17. 主循环 ---------- */
var lastNow = performance.now();
function frame(now) {
  var t0 = performance.now();
  try {
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.1) dt = 0.1;

    if (S.playing) S.t += dt;

    updateLyrics();
    updateTextGroups(dt);
    updateFX(dt);

    if (typeof AR !== 'undefined' && AR && AR.on) AR.tick(dt);
    if (gfx.ok) renderGL(dt);
    else if (gfx.fallback) drawFallback(dt);

    drawBolts(dt);
    updateHUD();

    S.frames++;
  } catch (e) {
    reportErr(e);
  }
  S.js = Math.round((performance.now() - t0) * 100) / 100;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* =====================================================================
   18. AR · 摄像头背景 + 陀螺仪视角（仅 ?ar=1 时启用）
   ---------------------------------------------------------------------
   · 加性、惰性：没有 ar 参数时，下面所有函数只定义不执行。
   · ready 已发之后才初始化；不改 window.__stage / postMessage 契约。
   · 视角算法：DeviceOrientation → 四元数 → recenter → slerp(0.4)
     → 以 ZXY 欧拉角喂给 542 自己的着色器相机（与 3D 歌词相机同参）。
   · 无位置追踪：手机只接管朝向。机位 z 沿用舞台的自动前进（一直往前飞），
     x/y 固定；不跟随手机的实际平移，也不做横摆/上下浮/俯冲/震屏。
     实景叠加模式下会出现「世界在前进、房间没动」，这是预期的取舍。
   · 1:1 镜像（收到电脑端 cam 帧后自动进入，?mirror=0 可关）：
     电脑把最终机位、云相位、闪电、文字开凿球每 66ms 推一次，手机按同一份
     数据本地重渲染，画面按电脑端宽高比加黑边；陀螺仪/拖动/本机随机全部停用。
     代价是约 0.12 秒延迟（为了抹平 15Hz 到达抖动），以及 2D 闪电枝是电脑端独有的。
   ===================================================================== */
var AR = {
  on: false,
  initiated: false,
  mode: 'ar',                 /* 'ar' = 实景叠加（半透明）；'vr' = 全场景不透明 */
  alpha: 0.58,                /* 实景叠加时的云/天空不透明度 0.5–0.65 */
  pitch: 0, yaw: 0, roll: 0,
  px: 0, py: 1.15, pz: 0,
  gyro: false,                /* 监听已挂上 */
  gyroSeen: false,            /* 收到过有效姿态 */
  gyroTried: false,
  target: null, camQ: null, ref: null, quatInit: false,
  dragYaw: 0, dragPitch: 0,
  video: null, stream: null, cameraRetried: false, cameraSettled: false,
  ui: null, modeBtn: null, gyroBtn: null, mirrorBtn: null, hintEl: null, toastEl: null,
  uniformReady: false,
  loopEnd: 23.4,
  /* 1:1 镜像：完全跟随电脑端的最终画面状态（机位/云相位/闪电/文字开凿），
     手机不再用自己的陀螺仪或随机数，只做本地重渲染。 */
  mirror: false,
  mirrorAspect: 0,            /* 电脑端舞台的视口宽高比 */
  mirrorOptOut: false,        /* 用户手动退出后不再自动进入 */
  mirrorBuf: [],              /* 姿态缓冲（按到达时间排序） */
  mirrorDelay: 0.12,          /* 回放延迟（秒），用来抹平 15Hz 的抖动 */
  mirrorOx: 0, mirrorOy: 0,
  tick: function () {}
};

/* 4 句中文演示歌词：每句 5 秒上下，循环播放，保证一打开就有字。 */
var AR_DEMO = [
  { t: 0.0,  dur: 5.2, text: '云层在头顶压低呼吸' },
  { t: 5.6,  dur: 5.2, text: '闪电把山谷切成两半' },
  { t: 11.2, dur: 5.2, text: '雨水落向没有名字的站台' },
  { t: 16.8, dur: 5.4, text: '我们在雷声里重新出发' }
];
AR.loopEnd = AR_DEMO[AR_DEMO.length - 1].t + AR_DEMO[AR_DEMO.length - 1].dur + 1.0;

var arAbs = null, arTarget = null, arRefInv = null, arCamQ = null;
var arEulerIn = null, arEulerOut = null;
var arQ1 = null, arZAxis = null, arQScreen = null;
var arToastTimer = 0;

function arRequested() {
  try {
    var q = new URLSearchParams(location.search);
    if (!q.has('ar')) return false;
    var v = q.get('ar');
    return !(v === '0' || v === 'false' || v === 'off');
  } catch (e) {
    return /[?&]ar(?:=|&|$)/.test(location.search);
  }
}

function arInUi(e) {
  try {
    return !!(e.target && e.target.closest && e.target.closest('#ar-ui'));
  } catch (x) {
    return false;
  }
}

function arToast(msg) {
  if (!AR.toastEl) return;
  AR.toastEl.textContent = msg;
  AR.toastEl.classList.add('show');
  if (arToastTimer) clearTimeout(arToastTimer);
  arToastTimer = setTimeout(function () {
    if (AR.toastEl) AR.toastEl.classList.remove('show');
  }, 2800);
}

function arInjectStyle() {
  if (document.getElementById('ar-style')) return;
  var style = document.createElement('style');
  style.id = 'ar-style';
  style.textContent = [
    'body.ar-mode{',
    '  background:radial-gradient(120% 100% at 50% 28%, #0d1030 0%, #070812 46%, #04050a 100%);',
    '  touch-action:none;',
    '}',
    'body.ar-mode #gl{background:transparent !important; z-index:1;}',
    'body.ar-mode #bolt{z-index:2;}',
    'body.ar-mode #veil{z-index:3;}',
    'body.ar-mirror{background:#05060b;}',
    'body.ar-mirror #ar-video{display:none;}',
    'body.ar-mirror #hud, body.ar-mirror #empty{display:none;}',
    'body.ar-mirror #ar-gyro{display:none;}',
    '#ar-video{position:fixed; inset:0; width:100%; height:100%; object-fit:cover;',
    '  z-index:0; background:#07070f; transform:translateZ(0);}',
    'body.ar-no-camera #ar-video{display:none;}',
    '#ar-ui{position:fixed; left:50%; bottom:calc(18px + env(safe-area-inset-bottom, 0px));',
    '  transform:translateX(-50%); z-index:20; display:flex; flex-direction:column;',
    '  align-items:center; gap:9px; pointer-events:none;',
    '  font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;}',
    '#ar-ui .ar-row{display:flex; gap:8px; pointer-events:auto;}',
    '#ar-ui button{appearance:none; -webkit-appearance:none; cursor:pointer;',
    '  border:1px solid rgba(190,180,255,.26); background:rgba(12,10,24,.55);',
    '  color:rgba(234,232,255,.88); font:600 12px/1 "PingFang SC","Microsoft YaHei",sans-serif;',
    '  letter-spacing:.14em; padding:11px 16px; border-radius:999px;',
    '  -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px);',
    '  box-shadow:0 6px 22px rgba(0,0,0,.35);}',
    '#ar-ui button:active{transform:scale(.97);}',
    '#ar-ui .ar-hint{font:400 9.5px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace;',
    '  letter-spacing:.16em; color:rgba(208,208,240,.34); text-align:center;',
    '  text-shadow:0 1px 8px rgba(0,0,0,.65); pointer-events:none;}',
    '#ar-toast{position:fixed; left:50%; bottom:calc(96px + env(safe-area-inset-bottom, 0px));',
    '  transform:translate(-50%, 10px); z-index:21; max-width:86vw; padding:9px 15px;',
    '  border-radius:999px; background:rgba(10,9,20,.72);',
    '  border:1px solid rgba(180,170,255,.22);',
    '  -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px);',
    '  color:rgba(232,230,255,.88); font:500 11px/1.5 "PingFang SC","Microsoft YaHei",sans-serif;',
    '  letter-spacing:.10em; opacity:0; pointer-events:none; text-align:center;',
    '  transition:opacity .35s ease, transform .35s ease;}',
    '#ar-toast.show{opacity:1; transform:translate(-50%, 0);}'
  ].join('\n');
  document.head.appendChild(style);
}

function arBuildDom() {
  arInjectStyle();

  var video = document.createElement('video');
  video.id = 'ar-video';
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('muted', '');
  video.setAttribute('autoplay', '');
  video.muted = true;
  video.autoplay = true;
  video.loop = false;
  document.body.insertBefore(video, document.body.firstChild);
  AR.video = video;

  var ui = document.createElement('div');
  ui.id = 'ar-ui';
  ui.innerHTML = [
    '<div class="ar-row">',
    '  <button type="button" id="ar-mode">实景叠加</button>',
    '  <button type="button" id="ar-mirror">镜像 1:1</button>',
    '  <button type="button" id="ar-gyro">开启陀螺仪</button>',
    '</div>',
    '<div class="ar-hint">F8 在电脑上出示二维码 · 电脑播放时自动进入 1:1 镜像</div>'
  ].join('');
  document.body.appendChild(ui);
  AR.ui = ui;
  AR.modeBtn = document.getElementById('ar-mode');
  AR.gyroBtn = document.getElementById('ar-gyro');
  AR.mirrorBtn = document.getElementById('ar-mirror');
  AR.hintEl = ui.querySelector('.ar-hint');

  var toast = document.createElement('div');
  toast.id = 'ar-toast';
  document.body.appendChild(toast);
  AR.toastEl = toast;

  AR.modeBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    arToggleMode();
  });
  if (AR.mirrorBtn) AR.mirrorBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    arMirrorToggle();
  });
  AR.gyroBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (!AR.gyro) arRequestGyro();
    else arRecenter();
  });
}

function arUpdateGyroBtn() {
  if (!AR.gyroBtn) return;
  AR.gyroBtn.textContent = AR.gyroSeen ? '视角回正' : (AR.gyro ? '拖动环顾' : '开启陀螺仪');
}

function arApplyDemo() {
  S.lines = AR_DEMO.map(function (l) {
    return { t: l.t, dur: l.dur, text: l.text, chars: null };
  });
  S.t = 0;
  S.idx = -1;
  S.playing = true;
  curIdx = -2;
  hasInit = true;
  duration = AR.loopEnd;
  try { clearTextAll(); } catch (e) {}
  TXT.pendingLine = null;
  songMeta.name = '雷暴云砧 · AR 演示';
  songMeta.artist = '542 / DEMO LOOP';
  try {
    songNameEl.textContent = songMeta.name;
    songArtistEl.textContent = songMeta.artist;
  } catch (e) {}
  showEmpty(false);
  updateLyrics();
}

function arNoCamera(msg) {
  document.body.classList.add('ar-no-camera');
  if (msg) arToast(msg + ' · 使用深色渐变背景');
}

function arStartCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    AR.cameraSettled = true;
    arNoCamera('浏览器不支持摄像头');
    return;
  }
  navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1280 },
      height: { ideal: 720 }
    }
  }).then(function (stream) {
    AR.stream = stream;
    if (!AR.video) return;
    AR.video.srcObject = stream;
    AR.cameraSettled = true;
    var p = AR.video.play();
    if (p && p.catch) p.catch(function () {});
    document.body.classList.remove('ar-no-camera');
  }).catch(function (err) {
    AR.cameraSettled = true;
    var denied = !!(err && err.name === 'NotAllowedError');
    arNoCamera(denied ? '摄像头权限被拒绝' : '没有拿到摄像头画面');
  });
}

/* ---------- 陀螺仪 → 相机四元数 ---------- */
function arOnOrientation(e) {
  if (!AR.on) return;
  if (e.alpha == null && e.beta == null && e.gamma == null) return;

  var D = Math.PI / 180;
  var alpha = (e.alpha || 0) * D;
  var beta = (e.beta || 0) * D;
  var gamma = (e.gamma || 0) * D;
  var orient = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D;

  arEulerIn.set(beta, alpha, -gamma, 'YXZ');
  arAbs.setFromEuler(arEulerIn);
  arAbs.multiply(arQ1);
  arQScreen.setFromAxisAngle(arZAxis, -orient);
  arAbs.multiply(arQScreen);

  if (!AR.ref) {
    AR.ref = arAbs.clone();
    AR.camQ.identity();
    AR.quatInit = true;
  }

  /* 相对首帧：q_cam = q_now * q_ref^-1，首帧正对场景 -Z */
  arRefInv.copy(AR.ref).invert();
  AR.target.copy(arAbs).multiply(arRefInv);

  if (!AR.gyroSeen) {
    AR.gyroSeen = true;
    arUpdateGyroBtn();
    arToast('陀螺仪已开启 · 原地转头环顾');
  }
}

function arStartGyro() {
  if (AR.gyro) return;
  AR.gyro = true;
  window.addEventListener('deviceorientation', arOnOrientation, { passive: true });
  arUpdateGyroBtn();
  setTimeout(function () {
    if (AR.on && !AR.gyroSeen) arToast('没有收到陀螺仪数据 · 拖动画面环顾');
  }, 1800);
}

function arRequestGyro() {
  if (AR.gyro) {
    arRecenter();
    return;
  }
  if (AR.gyroTried) return;
  AR.gyroTried = true;

  if (typeof DeviceOrientationEvent === 'undefined') {
    arToast('浏览器没有方向传感器 · 拖动画面环顾');
    return;
  }

  if (typeof DeviceOrientationEvent.requestPermission !== 'function') {
    arStartGyro();
    return;
  }

  var settled = false;
  var timer = setTimeout(function () {
    if (!settled) {
      settled = true;
      arToast('权限请求没有响应 · 拖动画面环顾');
    }
  }, 2600);

  try {
    DeviceOrientationEvent.requestPermission().then(function (result) {
      clearTimeout(timer);
      settled = true;
      if (result === 'granted') arStartGyro();
      else arToast('未获得方向权限 · 拖动画面环顾');
    }).catch(function () {
      clearTimeout(timer);
      settled = true;
      arToast('方向权限不可用 · 拖动画面环顾');
    });
  } catch (e) {
    clearTimeout(timer);
    settled = true;
    arToast('方向权限不可用 · 拖动画面环顾');
  }
}

function arTryGyroAuto() {
  if (typeof DeviceOrientationEvent === 'undefined') {
    arToast('浏览器没有方向传感器 · 拖动画面环顾');
    return;
  }
  /* iOS 13+ 必须在用户手势里 requestPermission，等第一次轻触。安卓直接开。 */
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    arUpdateGyroBtn();
    return;
  }
  arStartGyro();
}

function arRecenter() {
  AR.dragYaw = 0;
  AR.dragPitch = 0;
  if (arAbs && AR.gyroSeen) {
    AR.ref = arAbs.clone();
  }
  if (arCamQ) arCamQ.identity();
  if (arTarget) arTarget.identity();
  AR.quatInit = true;
  AR.pitch = 0;
  AR.yaw = 0;
  AR.roll = 0;
  arToast('视角已回正');
}

/* ---------- 每帧：相机姿态 + 演示歌词循环 ---------- */
AR.tick = function (dt) {
  if (!AR.on) return;

  /* 不再把机位钉在原点：z 沿用舞台自己的自动前进（updateFX 里 cam.z 一直减少），
     x/y 在 renderGL 里固定；手机只接管镜头朝向。 */
  if (!AR.uniformReady) arApplyAlpha();

  /* 镜像模式：机位、云相位、闪电全部用电脑端推过来的那一份，陀螺仪/拖动不参与。 */
  if (AR.mirror) {
    arMirrorApply(dt);
    /* 还没拿到真歌词时，演示歌词仍要循环，不然镜像里会停在最后一句 */
    if ((typeof ARLS === 'undefined' || !ARLS.active) && S.t > AR.loopEnd) S.t = 0;
    return;
  }

  if (AR.gyroSeen && AR.target && AR.camQ) {
    if (!AR.quatInit) {
      AR.camQ.copy(AR.target);
      AR.quatInit = true;
    } else {
      AR.camQ.slerp(AR.target, 0.4);
    }
    arEulerOut.setFromQuaternion(AR.camQ, 'ZXY');
    AR.pitch = arEulerOut.x;
    AR.yaw = arEulerOut.y;
    AR.roll = arEulerOut.z;
  } else {
    AR.pitch = AR.dragPitch;
    AR.yaw = AR.dragYaw;
    AR.roll = 0;
  }

  /* 演示歌词循环只在没有真实同步时生效；真实歌曲可能远超 23 秒。 */
  if ((typeof ARLS === 'undefined' || !ARLS.active) && S.t > AR.loopEnd) S.t = 0;
};

function arApplyAlpha() {
  var a = (AR.mode === 'ar') ? AR.alpha : 1.0;
  if (gfx.compMat && gfx.compMat.uniforms && gfx.compMat.uniforms.uArAlpha) {
    gfx.compMat.uniforms.uArAlpha.value = a;
    AR.uniformReady = true;
  }
  if (gfx.renderer) {
    try {
      if (AR.mode === 'ar') gfx.renderer.setClearColor(0x000000, 0);
      else gfx.renderer.setClearColor(0x05060b, 1);
    } catch (e) {}
  }
  try {
    glCanvas.style.background = (AR.mode === 'ar') ? 'transparent' : '#05060b';
  } catch (e) {}
}

function arSetMode(mode) {
  AR.mode = (mode === 'vr') ? 'vr' : 'ar';
  if (AR.modeBtn) AR.modeBtn.textContent = (AR.mode === 'ar') ? '实景叠加' : '全场景 VR';
  if (AR.video) AR.video.style.visibility = (AR.mode === 'ar') ? 'visible' : 'hidden';
  document.body.classList.toggle('ar-vr', AR.mode === 'vr');
  arApplyAlpha();
}

function arToggleMode() {
  /* 镜像里点模式键 = 退出镜像，回到实景叠加 */
  if (AR.mirror) { arSetMirror(false); return; }
  arSetMode(AR.mode === 'ar' ? 'vr' : 'ar');
  arToast(AR.mode === 'ar' ? '实景叠加 · 云层半透明，房间透出' : '全场景 VR · 场景不透明');
}

/* ---------- 1:1 镜像 ----------
   电脑端把「最终渲染相机」的位姿、云相位、闪电强度、文字开凿位置推过来，
   手机按同一份数据本地重渲染。不依赖手机朝向，也不用手机自己的随机数。 */
function arSetMirror(on) {
  on = !!on;
  if (on && !AR.mirrorBuf.length) on = false;   /* 还没收到电脑端帧，先不切 */
  if (AR.mirror === on) return;
  AR.mirror = on;
  AR.mirrorOptOut = !on;
  document.body.classList.toggle('ar-mirror', on);
  if (AR.mirrorBtn) AR.mirrorBtn.textContent = on ? '退出镜像' : '镜像 1:1';
  if (AR.video) AR.video.style.visibility = on ? 'hidden' : 'visible';
  if (on) {
    arSetMode('vr');
    if (AR.modeBtn) AR.modeBtn.textContent = '退出镜像';
    if (AR.hintEl) AR.hintEl.textContent = '1:1 镜像 · 与电脑同机位（约 0.12 秒延迟）';
    arToast('1:1 镜像 · 与电脑同机位同云层'
      + ((window.innerWidth < window.innerHeight) ? ' · 横屏更接近电脑画面' : ''));
  } else {
    if (AR.mirrorBtn) AR.mirrorBtn.textContent = '镜像 1:1';
    if (AR.hintEl) AR.hintEl.textContent = 'F8 在电脑上出示二维码 · 轻触画面开启陀螺仪';
    arSetMode('ar');
    arToast('已退出镜像 · 回到实景叠加');
  }
  document.body.classList.toggle('ar-vr', on ? true : AR.mode === 'vr');
  resize2D();
  resizeText3D();
  if (gfx.ok) resizeGL();
  if (relayoutTimer) clearTimeout(relayoutTimer);
  relayoutTimer = setTimeout(function () { relayoutTimer = 0; relayoutText(); }, 120);
}

function arMirrorToggle() {
  arSetMirror(!AR.mirror);
}

/* 收到一帧电脑端姿态：塞进缓冲，15Hz 的到达节奏在回放时被线性插值抹平。 */
function arMirrorPush(msg) {
  if (!msg) return;
  var p = {
    at: performance.now(),
    x: +msg.x, y: +msg.y, z: +msg.z,
    pitch: +msg.pitch, yaw: +msg.yaw, roll: +msg.roll,
    t: +msg.t, aspect: +msg.aspect,
    chx: +msg.chx, chy: +msg.chy, chz: +msg.chz, chw: +msg.chw,
    fa: +msg.fa, fb: +msg.fb,
    ax: +msg.ax, ay: +msg.ay, az: +msg.az,
    bx: +msg.bx, by: +msg.by, bz: +msg.bz,
    fs: +msg.fs
  };
  for (var k in p) {
    if (k !== 'at' && !isFinite(p[k])) return;
  }
  if (!(p.aspect > 0.2 && p.aspect < 5)) return;

  var aspectChanged = Math.abs(p.aspect - AR.mirrorAspect) > 0.01;
  AR.mirrorAspect = p.aspect;

  var buf = AR.mirrorBuf;
  buf.push(p);
  /* 只留最近 1.2 秒的样本 */
  while (buf.length > 2 && p.at - buf[0].at > 1200) buf.shift();

  /* 第一次收到电脑端画面：自动切镜像（用户手动退出过就不再自动切）。 */
  if (!AR.mirror && !AR.mirrorOptOut) {
    try { arSetMirror(true); } catch (e) { reportErr(e); }
  } else if (AR.mirror && aspectChanged) {
    /* 电脑端改了窗口/布局：按新的宽高比重排黑边 */
    resize2D();
    resizeText3D();
    if (gfx.ok) resizeGL();
    if (relayoutTimer) clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(function () { relayoutTimer = 0; relayoutText(); }, 120);
  }
}

/* 取回放时刻的插值样本。回放时刻 = 现在 - 延迟。 */
function arMirrorSample(now) {
  var buf = AR.mirrorBuf;
  var n = buf.length;
  if (!n) return null;
  var rt = now - AR.mirrorDelay * 1000;
  if (rt <= buf[0].at) return buf[0];
  if (rt >= buf[n - 1].at) {
    /* 超出最新样本：机位保持最后值（最多再外推 0.35 秒），云相位继续走 */
    var last = buf[n - 1];
    var out = {};
    for (var k in last) out[k] = last[k];
    out.at = rt;
    out.t = last.t + Math.min(rt - last.at, 350) / 1000;
    return out;
  }
  var i = n - 1;
  while (i > 0 && buf[i].at > rt) i--;
  var a = buf[i], b = buf[i + 1] || buf[i];
  var span = b.at - a.at;
  var u = span > 0 ? (rt - a.at) / span : 0;
  var o = { at: rt };
  for (var key in a) {
    if (key === 'at') continue;
    o[key] = a[key] + ((b[key] == null ? a[key] : b[key]) - a[key]) * u;
  }
  return o;
}

function arMirrorApply(dt) {
  var now = performance.now();
  var p = arMirrorSample(now);
  if (!p) return;

  cam.x = p.x;
  cam.y = p.y;
  cam.z = p.z;
  AR.pitch = p.pitch;
  AR.yaw = p.yaw;
  AR.roll = p.roll;

  /* 云/雨/雾的相位也跟电脑走，画面里每一片云的形态才会一致。 */
  ambT = p.t;

  /* 文字开凿：直接用电脑端的开凿球位置，跳过手机自己的缓动。 */
  TXT.chamberX = p.chx;
  TXT.chamberY = p.chy;
  TXT.chamberZ = p.chz;
  TXT.chamberW = p.chw;

  /* 闪电：本机不再随机触发，完全跟随电脑端。 */
  flashA = p.fa;
  flashB = p.fb;
  flashPosA.x = p.ax; flashPosA.y = p.ay; flashPosA.z = p.az;
  flashPosB.x = p.bx; flashPosB.y = p.by; flashPosB.z = p.bz;
  flashScreen = p.fs;
}

/* ---------- 触摸拖动兜底（没有陀螺仪权限时） ---------- */
function arBindInput() {
  document.addEventListener('pointerdown', function (e) {
    if (!AR.on || arInUi(e) || AR.mirror) return;
    if (!AR.gyro && !AR.gyroTried) arRequestGyro();
    /* 有些内置浏览器不允许无手势调摄像头：第一次轻触补一次。 */
    if (!AR.stream && AR.cameraSettled && !AR.cameraRetried) {
      AR.cameraRetried = true;
      arStartCamera();
    }
  }, { passive: true });

  var drag = null;
  document.addEventListener('pointerdown', function (e) {
    if (!AR.on || arInUi(e)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }, { passive: true });

  document.addEventListener('pointermove', function (e) {
    if (!AR.on || AR.mirror || !drag || e.pointerId !== drag.id) return;
    if (AR.gyroSeen) { drag = null; return; }
    var dx = e.clientX - drag.x;
    var dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    AR.dragYaw -= dx * 0.0045;
    AR.dragPitch = clamp(AR.dragPitch - dy * 0.0045, -1.15, 1.15);
  }, { passive: true });

  function endDrag(e) {
    if (drag && (!e || e.pointerId === drag.id)) drag = null;
  }
  document.addEventListener('pointerup', endDrag, { passive: true });
  document.addEventListener('pointercancel', endDrag, { passive: true });
}

function arWake() {
  function lock() {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request('screen').catch(function () {});
      }
    } catch (e) {}
  }
  lock();
  document.addEventListener('visibilitychange', function () {
    if (AR.on && document.visibilityState === 'visible') lock();
  });
}

AR.init = function () {
  if (AR.initiated) return;
  AR.initiated = true;
  AR.on = true;

  /* ?mirror=0：不自动进镜像，保持原来的实景叠加 */
  try {
    var mq = new URLSearchParams(location.search).get('mirror');
    if (mq === '0' || mq === 'false' || mq === 'off') AR.mirrorOptOut = true;
  } catch (e) {}

  document.body.classList.add('ar-mode');
  arBuildDom();

  arAbs = new THREE.Quaternion();
  arTarget = new THREE.Quaternion();
  arRefInv = new THREE.Quaternion();
  arCamQ = new THREE.Quaternion();
  arEulerIn = new THREE.Euler(0, 0, 0, 'YXZ');
  arEulerOut = new THREE.Euler(0, 0, 0, 'ZXY');
  arQ1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
  arZAxis = new THREE.Vector3(0, 0, 1);
  arQScreen = new THREE.Quaternion();
  AR.target = arTarget;
  AR.camQ = arCamQ;

  AR.px = 0;
  AR.py = 1.15;
  AR.pz = 0;
  cam.x = AR.px;
  cam.y = AR.py;
  cam.z = AR.pz;

  arApplyDemo();
  try { arlsStart(); } catch (e) { reportErr(e); }
  arSetMode('ar');
  arApplyAlpha();
  arBindInput();
  arStartCamera();
  arTryGyroAuto();
  arUpdateGyroBtn();
  arWake();

  /* 着色器可能还在编译，补几次 alpha 直到 compMat 就绪 */
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    arApplyAlpha();
    if (AR.uniformReady || tries > 40) clearInterval(timer);
  }, 150);
};

/* =====================================================================
   19. 歌词实时同步（仅在 ?ar=1 且独立打开时启用）
   ---------------------------------------------------------------------
   · 手机订阅 GET /events（同源 HTTPS / SSE），服务端持有权威状态。
   · 先用 /api/ping 采 3 次估时钟偏移，再用 tAt + (now + offset - serverAt)
     外推当前时间，以 15Hz 合成 tick 喂给舞台原有的消息管线。
   · 从没拿到过真歌词：用 AR_DEMO 的 4 句演示歌词兜底。
     拿到过真歌词后，任何断流都保留真实歌词，只在右下角亮红点。
   · 正常模式（无 ?ar）不执行这里的任何逻辑。
   ===================================================================== */
var ARLS = {
  started: false,
  active: false,          /* 已接管为真实歌词 */
  es: null,
  offset: 0,              /* serverNow - localNow */
  offsetReady: false,
  calibrating: false,
  state: null,            /* { tAt, serverAt, playing, idx } */
  lines: null,
  linesSig: '',
  gotLines: false,        /* 拿到过真歌词后，任何断流都不再退回演示歌词 */
  lastRecvAt: 0,
  lost: false,
  retry: 0,
  retryTimer: 0,
  tickTimer: 0,
  watchTimer: 0,
  pingTimer: 0,
  dot: null
};

function arlsNow() { return Date.now() + ARLS.offset; }

function arlsPingOnce() {
  return new Promise(function (resolve) {
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var t0 = Date.now();
    var timer = setTimeout(function () {
      if (ctrl) { try { ctrl.abort(); } catch (e) {} }
      resolve(null);
    }, 1500);
    var url;
    try { url = location.origin + '/api/ping'; }
    catch (e) { clearTimeout(timer); resolve(null); return; }
    fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        var now = Date.now();
        clearTimeout(timer);
        if (!body || !isFinite(Number(body.serverNow))) { resolve(null); return; }
        var rtt = Math.max(0, now - t0);
        resolve({ offset: Number(body.serverNow) + rtt / 2 - now, rtt: rtt });
      })
      .catch(function () { clearTimeout(timer); resolve(null); });
  });
}

function arlsCalibrate(done) {
  if (ARLS.calibrating) { if (done) done(); return; }
  ARLS.calibrating = true;
  Promise.all([arlsPingOnce(), arlsPingOnce(), arlsPingOnce()]).then(function (list) {
    var arr = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && isFinite(list[i].offset)) arr.push(list[i].offset);
    }
    if (arr.length) {
      arr.sort(function (a, b) { return a - b; });
      ARLS.offset = arr[Math.floor(arr.length / 2)];   /* 中位数 */
      ARLS.offsetReady = true;
    }
    ARLS.calibrating = false;
    if (done) done();
  }).catch(function () {
    ARLS.calibrating = false;
    if (done) done();
  });
}

function arlsBuildDot() {
  try {
    var n = document.createElement('div');
    n.id = 'ar-lyric-dot';
    n.title = '歌词同步未连接';
    n.style.cssText = 'position:fixed;right:calc(14px + env(safe-area-inset-right,0px));'
      + 'bottom:calc(14px + env(safe-area-inset-bottom,0px));width:6px;height:6px;'
      + 'border-radius:50%;background:rgba(255,120,120,.42);'
      + 'box-shadow:0 0 8px rgba(255,120,120,.25);opacity:0;'
      + 'transition:opacity .35s;pointer-events:none;z-index:30;';
    document.body.appendChild(n);
    return n;
  } catch (e) {
    return null;
  }
}

function arlsShowDot() {
  ARLS.lost = true;
  if (ARLS.dot) ARLS.dot.style.opacity = '1';
}

function arlsHideDot() {
  ARLS.lost = false;
  if (ARLS.dot) ARLS.dot.style.opacity = '0';
}

function arlsLinesSig(lines) {
  if (!Array.isArray(lines) || !lines.length) return 'empty';
  var first = lines[0] || {};
  var last = lines[lines.length - 1] || {};
  var chars = (first.chars && first.chars.length) ? first.chars.length : 0;
  var total = 0;
  for (var i = 0; i < lines.length; i++) {
    total += (lines[i] && lines[i].text) ? String(lines[i].text).length : 0;
  }
  return lines.length + '|' + first.t + '|' + last.t + '|' + chars + '|' + total
    + '|' + (first.text || '');
}

/* 用舞台自己的消息管线接管歌词：init 替换时间轴，tick 驱动换句/逐字。 */
function arlsPostInit(lines, state) {
  try {
    window.postMessage({
      __c100: 1,
      type: 'init',
      payload: {
        song: (state && state.song) ? state.song : null,
        lines: lines,
        duration: (state && isFinite(Number(state.duration))) ? Number(state.duration) : 0,
        playing: !!(state && state.playing)
      }
    }, '*');
  } catch (e) {}
}

function arlsTick() {
  if (!ARLS.active || !ARLS.state) return;
  var st = ARLS.state;
  var t;
  if (st.playing) {
    t = st.tAt + (Date.now() + ARLS.offset - st.serverAt) / 1000;
  } else {
    t = st.tAt;   /* 暂停时冻结在权威时间点 */
  }
  if (!isFinite(t) || t < 0) t = 0;
  try {
    window.postMessage({
      __c100: 1,
      type: 'tick',
      payload: { time: t, playing: st.playing }
    }, '*');
  } catch (e) {}
}

function arlsApplyState(state, tag, serverNow) {
  if (!state || typeof state !== 'object') return false;

  var lines = Array.isArray(state.lines) ? state.lines : null;
  var tAt = Number(state.tAt);
  if (!isFinite(tAt)) return false;

  var version = Number(state.version);
  var serverAt = Number(state.serverAt);
  if (!isFinite(serverAt)) serverAt = arlsNow();

  /* 首发 init 可能是几分钟前的（播放器暂停 / 离开了形态页），但它依然有效：
     tAt 是权威暂停点，serverAt 是它的发生时刻。以前这里用 5 秒时效把它丢掉，
     结果手机一进来就停在演示歌词上，直到播放器再推一次状态。 */
  if (tag === 'init') {
    if (!lines || !(version > 0)) return false;
  }

  var sig = lines ? arlsLinesSig(lines) : ARLS.linesSig;
  /* 回退到演示歌词后（active=false），即使同一条 state 也要重新接管。 */
  var needInit = !!lines && (!ARLS.active || sig !== ARLS.linesSig);

  if (needInit) {
    ARLS.linesSig = sig;
    ARLS.lines = lines;
    ARLS.gotLines = true;
    arlsPostInit(lines, state);
  }

  /* 播放时间没跟上服务器时钟：音频缓冲卡住时 currentTime 不动，而 serverAt
     一直在刷新。若直接接受，手机每收到一条状态就倒退一次（表现为歌词反复
     往回跳）。这里按上一个锚点外推，保证时间只前进；真正的 seek 仍是跳变，
     按下面的 ±0.35 秒条件放行。 */
  var prev = ARLS.state;
  var playing = !!state.playing;
  if (prev && prev.playing && playing) {
    var dServer = (serverAt - prev.serverAt) / 1000;
    var dT = tAt - prev.tAt;
    if (dServer > 0.05 && dT < dServer - 0.35 && dT > -0.35) {
      tAt = prev.tAt + dServer;
    }
  }

  ARLS.active = true;
  ARLS.state = {
    tAt: tAt,
    serverAt: serverAt,
    playing: playing,
    idx: isFinite(Number(state.idx)) ? Number(state.idx) : -1
  };
  ARLS.lastRecvAt = Date.now();
  arlsHideDot();
  arlsTick();
  return true;
}

function arlsScheduleReconnect() {
  if (ARLS.retryTimer) return;
  var delay = Math.min(8000, 600 * Math.pow(2, ARLS.retry));
  ARLS.retry = Math.min(ARLS.retry + 1, 5);
  ARLS.retryTimer = setTimeout(function () {
    ARLS.retryTimer = 0;
    arlsConnect();
  }, delay);
}

function arlsConnect() {
  if (ARLS.es) return;
  var url;
  try { url = location.origin + '/events?role=phone'; }
  catch (e) { arlsScheduleReconnect(); return; }

  var es;
  try { es = new EventSource(url); }
  catch (e) { arlsScheduleReconnect(); return; }
  ARLS.es = es;

  es.addEventListener('lyric', function (e) {
    var msg;
    try { msg = JSON.parse(e.data); } catch (x) { return; }
    if (!msg || !msg.state) return;
    /* ping 全部失败时，用服务器首帧的 serverNow 粗校一次（误差≤单程延迟）。 */
    if (!ARLS.offsetReady && isFinite(Number(msg.serverNow))) {
      ARLS.offset = Number(msg.serverNow) - Date.now();
      ARLS.offsetReady = true;
    }
    arlsApplyState(msg.state, msg.type === 'init' ? 'init' : 'state', msg.serverNow);
  });

  es.addEventListener('beat', function (e) {
    var msg;
    try { msg = JSON.parse(e.data); } catch (x) { return; }
    try {
      window.postMessage({
        __c100: 1, type: 'beat',
        payload: { index: Number(msg.index) || 0, level: Number(msg.level) || 0 }
      }, '*');
    } catch (x) {}
  });

  es.addEventListener('live', function (e) {
    var msg;
    try { msg = JSON.parse(e.data); } catch (x) { return; }
    try {
      window.postMessage({
        __c100: 1, type: 'live',
        payload: {
          bass: Number(msg.bass) || 0,
          mid: Number(msg.mid) || 0,
          treble: Number(msg.treble) || 0,
          bpm: Number(msg.bpm) || 0
        }
      }, '*');
    } catch (x) {}
  });

  /* 电脑端每帧推来的最终画面状态 → 镜像缓冲 */
  es.addEventListener('cam', function (e) {
    var msg;
    try { msg = JSON.parse(e.data); } catch (x) { return; }
    try { arMirrorPush(msg); } catch (x) {}
  });

  es.onopen = function () {
    ARLS.retry = 0;
    arlsHideDot();
  };

  es.onerror = function () {
    try { es.close(); } catch (x) {}
    if (ARLS.es === es) ARLS.es = null;
    arlsShowDot();
    arlsScheduleReconnect();
  };
}

function arlsWatch() {
  if (!ARLS.active) return;
  var idle = Date.now() - ARLS.lastRecvAt;
  if (idle <= 5000) { arlsHideDot(); return; }

  arlsShowDot();

  /* 从没拿到过真歌词：演示歌词继续兜底。 */
  if (!ARLS.gotLines) {
    ARLS.active = false;
    ARLS.state = null;
    try { arApplyDemo(); } catch (e) { reportErr(e); }
    return;
  }

  /* 拿到过真歌词就不再倒退成占位：断流期间保留真实歌词继续外推，
     超过 20 秒还没恢复才冻结在当前位置，避免无限飘。 */
  var st = ARLS.state;
  if (st && st.playing && idle > 20000) {
    var held = st.tAt + (arlsNow() - st.serverAt) / 1000;
    ARLS.state = { tAt: held, serverAt: arlsNow(), playing: false, idx: st.idx };
  }
  arlsTick();
}

function arlsStart() {
  if (ARLS.started) return;
  /* 只在手机独立页里接管；播放器 iframe 里继续沿用父页的 init/tick。 */
  if (window.parent !== window) return;
  ARLS.started = true;

  ARLS.dot = arlsBuildDot();
  ARLS.lastRecvAt = Date.now();
  ARLS.watchTimer = setInterval(arlsWatch, 500);
  ARLS.tickTimer = setInterval(arlsTick, 66);

  /* 长时间播放时慢慢校一次时钟，避免手机与电脑的钟漂累积。 */
  ARLS.pingTimer = setInterval(function () {
    if (!ARLS.lost || !ARLS.es) arlsCalibrate(null);
  }, 30000);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    /* iOS 后台挂起后，EventSource 常常保留对象但连接已死；超过 6 秒没状态就重连。 */
    if (ARLS.es && Date.now() - ARLS.lastRecvAt > 6000) {
      try { ARLS.es.close(); } catch (e) {}
      ARLS.es = null;
      arlsShowDot();
    }
    if (!ARLS.es && !ARLS.retryTimer) arlsConnect();
    arlsCalibrate(null);
  });

  arlsCalibrate(function () { arlsConnect(); });
}

try { window.__arLyricSync = ARLS; } catch (e) {}

/* ---------- 启动：等 ready 已发出，绝不阻塞 ready ---------- */
if (arRequested()) {
  (function () {
    var tries = 0;
    function waitReady() {
      if (readySent) {
        setTimeout(function () {
          try { AR.init(); } catch (e) { reportErr(e); }
        }, 0);
        return;
      }
      tries++;
      if (tries > 60) {
        try { AR.init(); } catch (e) { reportErr(e); }
        return;
      }
      setTimeout(waitReady, 40);
    }
    setTimeout(waitReady, 0);
  })();
}

