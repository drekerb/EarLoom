

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '百叶窗黑色电影',
  items: [
    { key: 'shake', label: '震动', type: 'switch', def: true }
  ]
};
addEventListener('message', function (e) {
  var d = e.data;
  if (!d || d.__c100 !== 1 || d.type !== 'setting' || !d.payload) return;
  if (d.payload.key === 'shake') window.__liziShake = d.payload.value !== false;
});
(function(){
"use strict";

/* ============================================================
   604 · 百叶窗黑色电影 / MONOCHROME NOIR RAIN BLIND
   95% 高反差黑白灰 + 5% accent。
   歌词主体 = 房间里悬浮的实体金属/石膏字：
   字形 alpha 掩膜重建成数万块有厚度的金属小方片，
   被真实百叶窗叶片投下的斜条纹光影切开，
   前景流体烟雾与香烟烟柱从字面上方飘过并遮挡。
   ============================================================ */

/* ---------- 1) 自检口：最外层、无条件、直接算 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var RM = false;
try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}
try {
  if (window.matchMedia){
    var mqRM = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mqRM.addEventListener) mqRM.addEventListener("change", function(ev){ RM = !!ev.matches; });
  }
} catch(e){}

window.__stage = function(){
  var i = S.idx;
  return {
    lines: S.lines.length,
    idx: i,
    t: isFinite(S.t) ? S.t : 0,
    playing: !!S.playing,
    frames: S.frames,
    js: Math.round(S.js * 100) / 100,
    err: S.err || "",
    text: (i >= 0 && S.lines[i] && S.lines[i].text) ? String(S.lines[i].text) : "",
    gl: true,
    rm: RM
  };
};

/* ---------- 2) ready：首帧 rAF 无条件，只发一次 ---------- */
var readySent = false;
function sendReady(){
  if (readySent) return;
  readySent = true;
  try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch(e){}
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- 3) 报错（限流） ---------- */
var lastErrAt = 0;
function reportErr(e){
  var msg = String((e && e.message) || e || "error");
  S.err = msg;
  var n = nowMs();
  if (n - lastErrAt > 1000){
    lastErrAt = n;
    try { console.error(e); } catch(_){}
  }
  try { parent.postMessage({ __c100: 1, type: "error", payload: { msg: msg } }, "*"); } catch(_){}
}

/* ---------- 4) DOM / 尺寸 ---------- */
var cv = document.getElementById("cv");
var tcEl = document.getElementById("tc");
var wmEl = document.getElementById("wm");
var emptyEl = document.getElementById("empty");
var flashEl = document.getElementById("flash");
var grainEl = document.getElementById("grain");
var acDotEl = document.getElementById("acDot");
var acTxtEl = document.getElementById("acTxt");

function nowMs(){
  return (window.performance && performance.now) ? performance.now() : Date.now();
}

var W = 1440, H = 900, DPR = 1;
function readSize(){
  W = window.innerWidth || 1440;
  H = window.innerHeight || 900;
  if (!isFinite(W) || W <= 0) W = 1440;
  if (!isFinite(H) || H <= 0) H = 900;
  DPR = Math.min(2, window.devicePixelRatio || 1);
}
readSize();

/* ---------- 5) 工具 ---------- */
function clamp01(v){ v = Number(v); if (!isFinite(v)) return 0; return v < 0 ? 0 : (v > 1 ? 1 : v); }
function clampN(v, a, b){ v = Number(v); if (!isFinite(v)) return a; return v < a ? a : (v > b ? b : v); }
function pad2(n){ n = Math.floor(n); return n < 10 ? "0" + n : "" + n; }
function clampN2(v, a, b){ return v < a ? a : (v > b ? b : v); }
function easeOutQuint(t){ t = clamp01(t); return 1 - Math.pow(1 - t, 5); }
function easeOutCubic(t){ t = clamp01(t); return 1 - Math.pow(1 - t, 3); }
function smooth01(t){ t = clamp01(t); return t * t * (3 - 2 * t); }
function hashStr(s){
  var h = 2166136261, i;
  for (i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function idxAt(t){
  var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi){
    var m = (lo + hi) >> 1;
    var lt = (a[m] && isFinite(a[m].t)) ? a[m].t : 0;
    if (lt <= t + 0.02){ best = m; lo = m + 1; }
    else hi = m - 1;
  }
  return best;
}
function normLines(arr){
  if (!Array.isArray(arr)) return [];
  var out = [], i, l, tt, dd;
  for (i = 0; i < arr.length; i++){
    l = arr[i];
    if (!l || typeof l !== "object") continue;
    tt = Number(l.t); if (!isFinite(tt)) tt = 0;
    dd = Number(l.dur); if (!isFinite(dd) || dd < 0) dd = 0;
    out.push({
      t: tt,
      dur: dd,
      text: (l.text == null ? "" : String(l.text)),
      chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
    });
  }
  out.sort(function(a, b){ return a.t - b.t; });
  return out;
}
function charTimesFor(line, n){
  var out = [], i, j, rec, ct, d = (line && line.dur > 0) ? line.dur : 3.4;
  var cs = line && line.chars;
  if (Array.isArray(cs) && cs.length){
    var c0 = cs[0];
    var rel = !!(c0 && isFinite(Number(c0.t)) && Number(c0.t) < (line.t - 0.08));
    for (i = 0; i < n; i++){
      j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
      rec = cs[j] || null;
      ct = rec ? Number(rec.t) : NaN;
      out.push(isFinite(ct) ? (rel ? line.t + ct : ct) : (line.t + d * 0.86 * i / Math.max(1, n)));
    }
  } else {
    for (i = 0; i < n; i++) out.push(line.t + d * 0.86 * i / Math.max(1, n));
  }
  return out;
}
function sanitizeAccent(a){
  var r = 206, g = 42, b = 32, ok = false;
  if (Array.isArray(a) && a.length >= 3){
    var rr = Number(a[0]), gg = Number(a[1]), bb = Number(a[2]);
    if (isFinite(rr) && isFinite(gg) && isFinite(bb) && (rr + gg + bb) > 24){
      r = rr; g = gg; b = bb; ok = true;
    }
  }
  if (!ok){ r = 206; g = 42; b = 32; }
  return {
    r: Math.round(clampN(r, 0, 255)),
    g: Math.round(clampN(g, 0, 255)),
    b: Math.round(clampN(b, 0, 255))
  };
}
function rgbCss(c){ return "rgb(" + c.r + "," + c.g + "," + c.b + ")"; }

/* ---------- 6) 共享状态 ---------- */
var renderer = null, scene = null, camera = null, glReady = false;
var pendingInit = false;
var accent = { r: 206, g: 42, b: 32 };
var accentColor = null, colUnsung = null, colSung = null, colBlack = null;
var songName = "", songArtists = "";
var lastLineSig = "__none__";
var lineSerial = 0;
var animT = 0;
var lastNow = nowMs();

var beatFlash = 0, beatPulse = 0;
var liveBass = 0, liveMid = 0, liveTreble = 0, liveLevel = 0, liveBpm = 0;

var curLine = null, outgoing = [];

var wallTex = null, floorTex = null, smokeTex = null, dotTex = null, envTex = null;
var keyLight = null, fillLight = null, textFill = null, rimLight = null, lightning = null, windowLight = null;
var accentLight = null, emberLight = null, emberMat = null;
var blinder = null, slats = [], slatMat = null, glowPlane = null;
var slatTilt = 0.60, slatTiltTarget = 0.60, blindShift = 0, blindShiftTarget = 0;
var SLAT_GAP = 0.158;
var smokePlanes = [], smokeBoost = 0;
var rain = null, rainPos = null, rainSpeed = null, RAIN_N = 110;
var dust = null;

var camBaseZ = 7.1, camBaseFov = 43;
var shot = 0, shotT = 1, shotDur = 1.0;
var shotFrom = { x: 0, y: 1, z: 7, lx: 0, ly: 0.55, fov: 43 };
var shotTo   = { x: 0, y: 1, z: 7, lx: 0, ly: 0.55, fov: 43 };
var camKick = 0, camWobble = 0;

var charGlow = null;
var GLYPH_CANVAS = 128;
var GLYPH_FONT = 112;
var GLYPH_STEP = 2;
var FONT_STACK = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Arial Unicode MS","SimHei",sans-serif';
var glyphCache = Object.create(null);
var glyphCacheCount = 0;
var LETTER_GEO = null;
var _m4 = null, _q = null, _v = null, _sc = null;

/* ---------- 7) 程序化贴图 ---------- */
function makeWallTex(){
  var c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  var g = c.getContext("2d");
  if (!g) return null;
  var rnd = mulberry32(60401);
  g.fillStyle = "#9fa0a3";
  g.fillRect(0, 0, 512, 512);
  var i;
  for (i = 0; i < 22000; i++){
    var a = 0.02 + rnd() * 0.07;
    g.fillStyle = rnd() > 0.52 ? "rgba(255,255,255," + a.toFixed(3) + ")" : "rgba(0,0,0," + a.toFixed(3) + ")";
    g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  for (i = 0; i < 18; i++){
    var x = rnd() * 512, y = rnd() * 512, r = 30 + rnd() * 90;
    var gg = g.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, "rgba(0,0,0,0.055)");
    gg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (i = 0; i < 26; i++){
    g.strokeStyle = "rgba(0,0,0,0.045)";
    g.lineWidth = 1;
    g.beginPath();
    var sx = rnd() * 512, sy = rnd() * 512;
    g.moveTo(sx, sy);
    g.lineTo(sx + (rnd() - 0.5) * 26, sy + 30 + rnd() * 120);
    g.stroke();
  }
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3.1, 1.9);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeFloorTex(){
  var c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  var g = c.getContext("2d");
  if (!g) return null;
  var rnd = mulberry32(60402);
  g.fillStyle = "#7d7e82";
  g.fillRect(0, 0, 512, 512);
  var i;
  for (i = 0; i < 9000; i++){
    var a = 0.015 + rnd() * 0.05;
    g.fillStyle = "rgba(0,0,0," + a.toFixed(3) + ")";
    g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 5, 1 + rnd() * 2);
  }
  for (i = 0; i < 60; i++){
    g.strokeStyle = "rgba(255,255,255,0.035)";
    g.lineWidth = 1;
    g.beginPath();
    var x = rnd() * 512, y = rnd() * 512;
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 150, y + (rnd() - 0.5) * 40);
    g.stroke();
  }
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 4);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSmokeTex(){
  var c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  var g = c.getContext("2d");
  if (!g) return null;
  var rnd = mulberry32(60403);
  g.clearRect(0, 0, 256, 256);
  g.globalCompositeOperation = "lighter";
  var i;
  for (i = 0; i < 30; i++){
    var x = 40 + rnd() * 176, y = 40 + rnd() * 176, r = 24 + rnd() * 66;
    var rg = g.createRadialGradient(x, y, 0, x, y, r);
    var a = 0.08 + rnd() * 0.14;
    rg.addColorStop(0, "rgba(255,255,255," + a.toFixed(3) + ")");
    rg.addColorStop(0.55, "rgba(255,255,255," + (a * 0.45).toFixed(3) + ")");
    rg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = "destination-in";
  var mask = g.createRadialGradient(128, 128, 10, 128, 128, 126);
  mask.addColorStop(0, "rgba(255,255,255,1)");
  mask.addColorStop(0.62, "rgba(255,255,255,0.78)");
  mask.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = mask;
  g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = "source-over";
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeDotTex(){
  var c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  var g = c.getContext("2d");
  if (!g) return null;
  var grd = g.createRadialGradient(32, 32, 0, 32, 32, 31);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.26, "rgba(255,255,255,0.66)");
  grd.addColorStop(0.66, "rgba(255,255,255,0.12)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  var t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeEnvTex(){
  var c = document.createElement("canvas");
  c.width = 1024; c.height = 512;
  var g = c.getContext("2d");
  if (!g) return null;
  var grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0.00, "#141518");
  grd.addColorStop(0.34, "#070708");
  grd.addColorStop(0.55, "#040405");
  grd.addColorStop(0.78, "#060607");
  grd.addColorStop(1.00, "#010102");
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 512);
  var i, x, y, w, h;
  for (i = 0; i < 12; i++){
    x = 20 + i * 86;
    y = 54 + (i % 4) * 22;
    w = 120 + (i % 5) * 36;
    h = 3 + (i % 3) * 2;
    var lg = g.createLinearGradient(x, 0, x + w, 0);
    lg.addColorStop(0, "rgba(255,255,255,0)");
    lg.addColorStop(0.24, "rgba(248,250,255,0.88)");
    lg.addColorStop(0.76, "rgba(240,245,255,0.86)");
    lg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = lg;
    g.fillRect(x, y, w, h);
  }
  for (i = 0; i < 8; i++){
    y = 210 + i * 24;
    g.fillStyle = "rgba(255,255,255,0.20)";
    g.fillRect(0, y, 1024, 1);
  }
  for (i = 0; i < 20; i++){
    x = (i * 197) % 1024;
    y = 230 + ((i * 83) % 220);
    var dg = g.createRadialGradient(x, y, 0, x, y, 16);
    dg.addColorStop(0, "rgba(255,255,255,0.34)");
    dg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = dg;
    g.fillRect(x - 16, y - 16, 32, 32);
  }
  var t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildGrain(){
  if (!grainEl) return;
  try {
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var g = c.getContext("2d");
    if (!g) return;
    var img = g.createImageData(128, 128);
    var d = img.data, i;
    for (i = 0; i < 128 * 128; i++){
      var v = Math.floor(Math.random() * 255);
      d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v;
      d[i * 4 + 3] = 22 + Math.floor(Math.random() * 46);
    }
    g.putImageData(img, 0, 0);
    grainEl.style.backgroundImage = "url(" + c.toDataURL("image/png") + ")";
    grainEl.style.backgroundSize = "150px 150px";
  } catch(e){}
}

/* ---------- 8) 房间 / 光 ---------- */
function addBox(parent, w, h, d, x, y, z, mat, cast, rec){
  var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (cast) m.castShadow = true;
  if (rec) m.receiveShadow = true;
  parent.add(m);
  return m;
}

function buildRoom(){
  var wallMat = new THREE.MeshStandardMaterial({
    map: wallTex, color: 0xbfc0c4, roughness: 0.93, metalness: 0.03
  });
  var wall = new THREE.Mesh(new THREE.PlaneGeometry(34, 16), wallMat);
  wall.position.set(0, 3.0, -3.72);
  wall.receiveShadow = true;
  scene.add(wall);

  var floorMat = new THREE.MeshStandardMaterial({
    map: floorTex, color: 0x3a3b40, roughness: 0.30, metalness: 0.30
  });
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 34), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -1.90, 2.4);
  floor.receiveShadow = true;
  scene.add(floor);

  var ceil = new THREE.Mesh(new THREE.PlaneGeometry(34, 24), new THREE.MeshStandardMaterial({
    color: 0x0a0a0c, roughness: 0.96, metalness: 0.02
  }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, 7.0, 0.4);
  scene.add(ceil);

  var trimMat = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.62, metalness: 0.24 });
  addBox(scene, 34, 0.09, 0.12, 0, -0.52, -3.62, trimMat, false, true);
  addBox(scene, 34, 0.16, 0.14, 0, -1.72, -3.62, trimMat, false, true);
  addBox(scene, 34, 0.10, 0.12, 0, 3.62, -3.62, trimMat, false, true);
  var i;
  for (i = -4; i <= 4; i++){
    addBox(scene, 0.09, 5.2, 0.08, i * 3.4, 1.5, -3.63, trimMat, false, true);
  }

  var frameMat = new THREE.MeshStandardMaterial({ color: 0x0d0d10, roughness: 0.55, metalness: 0.35 });
  addBox(scene, 2.7, 1.9, 0.10, -1.0, 2.35, -3.60, frameMat, false, true);
  addBox(scene, 2.3, 1.5, 0.06, -1.0, 2.35, -3.55, new THREE.MeshStandardMaterial({
    color: 0x2a2a2e, roughness: 0.9, metalness: 0.04
  }), false, true);

  var right = new THREE.Mesh(new THREE.PlaneGeometry(24, 16), new THREE.MeshStandardMaterial({
    color: 0x25252a, roughness: 0.95, metalness: 0.02
  }));
  right.rotation.y = -Math.PI / 2;
  right.position.set(8.4, 2.6, 1.0);
  right.receiveShadow = true;
  scene.add(right);

  var wallL = new THREE.MeshStandardMaterial({ color: 0x2c2c31, roughness: 0.94, metalness: 0.03 });
  addBox(scene, 0.26, 2.05, 7.3, -5.02, 6.22, 0.24, wallL, true, true);
  addBox(scene, 0.26, 1.75, 7.3, -5.02, -1.04, 0.24, wallL, true, true);
  addBox(scene, 0.26, 5.3, 0.55, -5.02, 2.55, -3.48, wallL, true, true);
  addBox(scene, 0.26, 5.3, 0.55, -5.02, 2.55, 3.95, wallL, true, true);
}

function buildBlinds(){
  var frameMat = new THREE.MeshStandardMaterial({ color: 0x101013, roughness: 0.50, metalness: 0.40 });
  blinder = new THREE.Group();
  blinder.position.set(-4.96, 0, 0);
  scene.add(blinder);

  glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 5.5), new THREE.MeshBasicMaterial({
    color: 0xc2cfdf, side: THREE.DoubleSide
  }));
  glowPlane.rotation.y = Math.PI / 2;
  glowPlane.position.set(-0.42, 2.52, 0.20);
  blinder.add(glowPlane);

  slatMat = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.44, metalness: 0.62 });
  var geo = new THREE.BoxGeometry(0.060, 0.090, 6.45);
  var i;
  for (i = 0; i < 34; i++){
    var m = new THREE.Mesh(geo, slatMat);
    m.position.set(0, -0.06 + i * SLAT_GAP, 0.20);
    m.rotation.z = slatTilt;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.baseY = m.position.y;
    blinder.add(m);
    slats.push(m);
  }
  addBox(blinder, 0.15, 0.22, 6.8, 0.02, 5.40, 0.20, frameMat, true, true);
  addBox(blinder, 0.15, 0.22, 6.8, 0.02, -0.24, 0.20, frameMat, true, true);
  addBox(blinder, 0.15, 5.8, 0.16, 0.02, 2.58, -3.22, frameMat, true, true);
  addBox(blinder, 0.15, 5.8, 0.16, 0.02, 2.58, 3.62, frameMat, true, true);
  addBox(blinder, 0.10, 5.5, 0.075, 0.03, 2.58, -1.55, frameMat, true, true);
  addBox(blinder, 0.10, 5.5, 0.075, 0.03, 2.58, 1.35, frameMat, true, true);

  var rnd = mulberry32(60405);
  var rainGeo = new THREE.BufferGeometry();
  rainPos = new Float32Array(RAIN_N * 6);
  rainSpeed = new Float32Array(RAIN_N);
  for (i = 0; i < RAIN_N; i++){
    var x = -0.22 - rnd() * 0.14;
    var y = -0.2 + rnd() * 5.5;
    var z = -3.1 + rnd() * 6.6;
    var len = 0.16 + rnd() * 0.34;
    rainPos[i * 6 + 0] = x; rainPos[i * 6 + 1] = y; rainPos[i * 6 + 2] = z;
    rainPos[i * 6 + 3] = x; rainPos[i * 6 + 4] = y - len; rainPos[i * 6 + 5] = z;
    rainSpeed[i] = 2.4 + rnd() * 2.6;
  }
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({
    color: 0xa8bcd6, transparent: true, opacity: 0.23,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  rain.frustumCulled = false;
  blinder.add(rain);
}

function buildLights(){
  scene.add(new THREE.AmbientLight(0xa2a4a8, 0.14));
  scene.add(new THREE.HemisphereLight(0xc6c8cc, 0x050506, 0.25));

  keyLight = new THREE.DirectionalLight(0xfff5e8, 7.2);
  keyLight.position.set(-13.0, 7.6, 4.6);
  keyLight.target.position.set(1.6, 0.15, -2.0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 4096;
  keyLight.shadow.mapSize.height = 4096;
  keyLight.shadow.camera.left = -14;
  keyLight.shadow.camera.right = 14;
  keyLight.shadow.camera.top = 14;
  keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 52;
  keyLight.shadow.bias = -0.00045;
  keyLight.shadow.normalBias = 0.016;
  keyLight.shadow.radius = 1.6;
  scene.add(keyLight);
  scene.add(keyLight.target);

  fillLight = new THREE.DirectionalLight(0xc4ccd8, 0.58);
  fillLight.position.set(5.5, 3.6, 8.0);
  fillLight.target.position.set(0.1, 0.55, -0.5);
  scene.add(fillLight);
  scene.add(fillLight.target);

  textFill = new THREE.PointLight(0xd4dbe4, 12.0, 5.2, 2);
  textFill.position.set(0.2, 1.25, 1.85);
  scene.add(textFill);

  rimLight = new THREE.DirectionalLight(0xe2e9f2, 1.55);
  rimLight.position.set(-1.0, 6.4, -6.0);
  rimLight.target.position.set(0.0, 0.55, -0.5);
  scene.add(rimLight);
  scene.add(rimLight.target);

  lightning = new THREE.DirectionalLight(0xe8f0ff, 0);
  lightning.position.set(-8.0, 6.0, 2.0);
  lightning.target.position.set(0.5, 0.6, -1.0);
  scene.add(lightning);
  scene.add(lightning.target);

  windowLight = new THREE.PointLight(0xc6d3e4, 16, 13, 2);
  windowLight.position.set(-5.5, 2.4, 0.2);
  scene.add(windowLight);

  accentLight = new THREE.PointLight(0xffffff, 0, 6.5, 2);
  accentLight.position.set(0, 0.7, 0.8);
  scene.add(accentLight);

  emberLight = new THREE.PointLight(0xffffff, 1.6, 3.4, 2);
  emberLight.position.set(3.15, -1.28, 1.75);
  scene.add(emberLight);
}

function buildForeground(){
  var ashMat = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.36, metalness: 0.55 });
  var cigMat = new THREE.MeshStandardMaterial({ color: 0xc9c4b6, roughness: 0.82, metalness: 0.02 });
  var tray = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.46, 0.10, 40), ashMat);
  tray.position.set(3.15, -1.84, 1.70);
  tray.receiveShadow = true;
  scene.add(tray);

  var cig = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.25, 18), cigMat);
  cig.position.set(3.15, -1.30, 1.72);
  cig.rotation.z = Math.PI / 2 - 0.10;
  cig.rotation.y = -0.14;
  cig.castShadow = true;
  scene.add(cig);

  emberMat = new THREE.MeshBasicMaterial({ color: 0xce2a20, toneMapped: false });
  var ember = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), emberMat);
  ember.position.set(2.54, -1.23, 1.79);
  scene.add(ember);

  charGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dotTex, color: 0xce2a20, transparent: true, opacity: 0.0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  }));
  charGlow.scale.set(1.4, 1.4, 1);
  charGlow.position.set(0, 0.7, 0.4);
  scene.add(charGlow);

  var deskMat = new THREE.MeshStandardMaterial({ color: 0x0e0e11, roughness: 0.42, metalness: 0.30 });
  addBox(scene, 1.4, 0.10, 1.1, 4.1, -1.78, 2.30, deskMat, false, true);
  addBox(scene, 0.09, 1.6, 0.09, 3.55, -1.00, 2.70, deskMat, true, false);
  addBox(scene, 0.09, 1.6, 0.09, 4.65, -1.00, 2.70, deskMat, true, false);
}

function buildSmoke(){
  var geo = new THREE.PlaneGeometry(1, 1);
  var rnd = mulberry32(60407);
  var i;
  for (i = 0; i < 20; i++){
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: smokeTex },
        uOpacity: { value: 0.042 + rnd() * 0.050 },
        uPhase: { value: rnd() * 6.28 },
        uAccent: { value: new THREE.Color(accent.r / 255, accent.g / 255, accent.b / 255) },
        uAccentMix: { value: 0.032 + rnd() * 0.055 }
      },
      vertexShader: [
        "varying vec2 vUv;",
        "varying vec3 vW;",
        "void main(){",
        "  vUv = uv;",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  vW = wp.xyz;",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D uTex;",
        "uniform float uOpacity;",
        "uniform float uPhase;",
        "uniform vec3 uAccent;",
        "uniform float uAccentMix;",
        "varying vec2 vUv;",
        "varying vec3 vW;",
        "void main(){",
        "  vec4 tx = texture2D(uTex, vUv);",
        "  float s = 0.5 + 0.5 * sin(vW.y * 24.0 + vW.z * 11.0 + uPhase);",
        "  s = pow(s, 3.0);",
        "  vec3 base = mix(vec3(0.13,0.135,0.15), vec3(0.92,0.925,0.91), s);",
        "  base = mix(base, uAccent, uAccentMix * s);",
        "  float a = tx.a * uOpacity * (0.22 + 1.05 * s);",
        "  if (a < 0.003) discard;",
        "  gl_FragColor = vec4(base, a);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending
    });
    var m = new THREE.Mesh(geo, mat);
    var size = 2.4 + rnd() * 2.6;
    m.scale.set(size, size, 1);
    m.position.set(-3.6 + rnd() * 7.4, -1.2 + rnd() * 3.8, 0.35 + rnd() * 2.9);
    m.rotation.z = rnd() * 6.28;
    m.frustumCulled = false;
    m.renderOrder = 6;
    scene.add(m);
    smokePlanes.push({
      m: m, mat: mat, baseOp: mat.uniforms.uOpacity.value,
      vy: 0.045 + rnd() * 0.075, vx: (rnd() - 0.5) * 0.05,
      spin: (rnd() - 0.5) * 0.16, phase0: rnd() * 6.28,
      size: size, x0: m.position.x, y0: m.position.y, z0: m.position.z
    });
  }
}

function buildDust(){
  var n = 520, pos = new Float32Array(n * 3);
  var rnd = mulberry32(60408);
  var i;
  for (i = 0; i < n; i++){
    pos[i * 3] = -4.2 + rnd() * 9.2;
    pos[i * 3 + 1] = -1.2 + rnd() * 4.6;
    pos[i * 3 + 2] = -3.2 + rnd() * 6.2;
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  dust = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xd3dbe6, size: 0.028, map: dotTex, transparent: true, opacity: 0.30,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  }));
  dust.frustumCulled = false;
  scene.add(dust);
}

/* ---------- 9) 字形 → 有厚度的金属方片实体 ---------- */
function getGlyph(ch){
  if (Object.prototype.hasOwnProperty.call(glyphCache, ch)) return glyphCache[ch];
  var out = null;
  try {
    var c = document.createElement("canvas");
    c.width = GLYPH_CANVAS; c.height = GLYPH_CANVAS;
    var g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.clearRect(0, 0, GLYPH_CANVAS, GLYPH_CANVAS);
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "700 " + GLYPH_FONT + "px " + FONT_STACK;
    g.fillText(ch, GLYPH_CANVAS / 2, GLYPH_CANVAS / 2 + 1);
    var data = g.getImageData(0, 0, GLYPH_CANVAS, GLYPH_CANVAS).data;
    var minX = GLYPH_CANVAS, minY = GLYPH_CANVAS, maxX = -1, maxY = -1;
    var x, y, a;
    for (y = 0; y < GLYPH_CANVAS; y++){
      var ro = y * GLYPH_CANVAS * 4;
      for (x = 0; x < GLYPH_CANVAS; x++){
        a = data[ro + x * 4 + 3];
        if (a > 84){
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0 || maxY < 0){ out = null; }
    else {
      var cells = [];
      var sx, sy;
      for (sy = minY; sy <= maxY; sy += GLYPH_STEP){
        for (sx = minX; sx <= maxX; sx += GLYPH_STEP){
          var al = data[(sy * GLYPH_CANVAS + sx) * 4 + 3];
          if (al > 84){
            cells.push((sx - GLYPH_CANVAS / 2) / GLYPH_FONT,
                       (GLYPH_CANVAS / 2 + 1 - sy) / GLYPH_FONT);
          }
        }
      }
      var adv = GLYPH_FONT * 0.62;
      try { var mm = g.measureText(ch); if (mm && isFinite(mm.width) && mm.width > 0) adv = mm.width; } catch(e){}
      out = {
        cells: cells,
        adv: adv / GLYPH_FONT,
        w: (maxX - minX + 1) / GLYPH_FONT,
        h: (maxY - minY + 1) / GLYPH_FONT
      };
    }
  } catch(e){ out = null; }
  if (glyphCacheCount < 420){
    glyphCache[ch] = out;
    glyphCacheCount++;
  }
  return out;
}

function camPlan(){
  var a = W / Math.max(1, H);
  if (a >= 1.25){ camBaseZ = 7.1; camBaseFov = 43; }
  else if (a >= 0.9){ camBaseZ = 8.3; camBaseFov = 44; }
  else { camBaseZ = 10.8; camBaseFov = 50; }
  return { z: camBaseZ, fov: camBaseFov, aspect: a };
}
function maxTextWidth(){
  var p = camPlan();
  var dist = p.z + 0.55;
  var halfH = dist * Math.tan(p.fov * Math.PI / 360);
  var wide = (p.aspect >= 1.25) ? 0.78 : (p.aspect >= 0.9 ? 0.82 : 0.88);
  var w = 2 * halfH * p.aspect * wide;
  return Math.max(2.6, Math.min(8.15, w));
}

/* ---------- 10) 行布局 + 建字 ---------- */
function layoutPlan(n){
  var a = W / Math.max(1, H);
  var rows = 1;
  if (a < 0.9) rows = (n > 24) ? 5 : (n > 13 ? 4 : (n > 7 ? 3 : (n > 4 ? 2 : 1)));
  else if (a < 1.28) rows = (n > 15) ? 3 : (n > 8 ? 2 : 1);
  else rows = (n > 15) ? 2 : 1;
  if (rows > n) rows = n;
  var mw = maxTextWidth();
  var per = Math.ceil(n / rows);
  var size = mw / Math.max(1, per * 1.05);
  if (size > 1.05) size = 1.05;
  if (size < 0.30){
    size = 0.30;
    var maxPer = Math.max(1, Math.floor(mw / (size * 1.05)));
    rows = Math.max(rows, Math.min(9, Math.ceil(n / maxPer)));
    per = Math.ceil(n / rows);
    size = Math.min(1.05, mw / Math.max(1, per * 1.05));
    if (size < 0.16) size = 0.16;
  }
  return { rows: rows, per: per, size: size };
}

function disposeLine(L){
  if (!L) return;
  if (L.mesh){
    L.mesh.visible = false;
    if (L.mesh.parent) L.mesh.parent.remove(L.mesh);
  }
  if (L.hot){
    L.hot.visible = false;
    if (L.hot.parent) L.hot.parent.remove(L.hot);
  }
  if (L.group && L.group.parent) L.group.parent.remove(L.group);
  try {
    if (L.mat) L.mat.dispose();
    if (L.hotMat) L.hotMat.dispose();
  } catch(e){}
}

function buildLine(line, lineIndex){
  if (!glReady) return null;
  var text = (line && line.text) ? String(line.text) : "";
  var chars = Array.from(text);
  if (chars.length > 80) chars = chars.slice(0, 80);
  var n = chars.length;
  if (!n) return null;

  var plan = layoutPlan(n);
  var rows = plan.rows, per = plan.per, S0 = plan.size;
  var gap = S0 * 0.055;
  var glyphs = [], advs = [], i, ci, ch, gl;
  for (ci = 0; ci < n; ci++){
    ch = chars[ci];
    gl = (ch === " " || ch === "　") ? null : getGlyph(ch);
    glyphs.push(gl);
    var adv = gl ? gl.adv * S0 : S0 * (ch === " " ? 0.34 : 0.50);
    advs.push(Math.max(S0 * 0.22, adv));
  }

  var charTimes = charTimesFor(line, n);
  var L = {
    lineIndex: lineIndex, line: line, chars: chars, n: n,
    group: null, mesh: null, hot: null, mat: null, hotMat: null,
    x: [], y: [], z: [], s: [], d: 0, ch: [], seed: [],
    charStart: [], charEnd: [], charCX: [], charCY: [],
    charTimes: charTimes, charState: [], activeChar: -2,
    pop: [], popRanges: [],
    age: 0, settled: false, maxDelay: 0,
    dissolving: false, dissolveAge: 0,
    charGlowSize: S0 * 1.15
  };
  for (ci = 0; ci < n; ci++){ L.charState.push(-1); L.pop.push(0); }

  var group = new THREE.Group();
  group.rotation.y = 0.09;
  group.rotation.x = 0.012;
  group.position.set(0, 0.02, 0);
  scene.add(group);
  L.group = group;

  var rnd = mulberry32(hashStr(text + "|" + lineIndex) ^ 0x9e3779b9);
  var centerY = 0.66;
  var rawPositions = [];

  for (var r = 0; r < rows; r++){
    var i0 = r * per, i1 = Math.min(n, (r + 1) * per);
    if (i0 >= i1) continue;
    var rowW = 0, cc;
    for (cc = i0; cc < i1; cc++) rowW += advs[cc];
    rowW += gap * Math.max(0, (i1 - i0) - 1);
    var rx = -rowW * 0.5;
    var rowY = centerY + ((rows - 1) * 0.5 - r) * (S0 * 1.22);
    for (cc = i0; cc < i1; cc++){
      var cx = rx + advs[cc] * 0.5;
      rawPositions.push({ ci: cc, cx: cx, cy: rowY, adv: advs[cc] });
      rx += advs[cc] + gap;
    }
  }

  var totalCells = 0;
  for (i = 0; i < rawPositions.length; i++){
    var rp = rawPositions[i];
    var gg = glyphs[rp.ci];
    rp.start = totalCells;
    if (gg && gg.cells && gg.cells.length){
      totalCells += gg.cells.length / 2;
    }
    rp.end = totalCells;
  }
  if (totalCells <= 0){ scene.remove(group); L.group = null; return null; }

  var geo = LETTER_GEO;
  L.mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.62, roughness: 0.33,
    emissive: 0x0a0a0c, emissiveIntensity: 0.65
  });
  L.hotMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.24,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  L.mesh = new THREE.InstancedMesh(geo, L.mat, totalCells);
  L.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  L.mesh.castShadow = true;
  L.mesh.receiveShadow = true;
  L.mesh.frustumCulled = false;
  L.hot = new THREE.InstancedMesh(geo, L.hotMat, totalCells);
  L.hot.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  L.hot.castShadow = false;
  L.hot.receiveShadow = false;
  L.hot.frustumCulled = false;
  L.hot.renderOrder = 3;
  group.add(L.mesh);
  group.add(L.hot);

  var cellWorld = (GLYPH_STEP / GLYPH_FONT) * S0 * 0.985;
  var depth = 0.16 * S0 + 0.025;
  L.d = depth;
  var idx = 0, maxDelay = 0;

  for (i = 0; i < rawPositions.length; i++){
    var q = rawPositions[i];
    L.charStart[q.ci] = q.start;
    L.charEnd[q.ci] = q.end;
    var glyph = glyphs[q.ci];
    var sumX = 0, sumY = 0, cnt = 0;
    if (glyph && glyph.cells && glyph.cells.length){
      for (var k = 0; k < glyph.cells.length; k += 2){
        var gx = glyph.cells[k], gy = glyph.cells[k + 1];
        L.x[idx] = q.cx + gx * S0;
        L.y[idx] = q.cy + gy * S0;
        L.z[idx] = -0.55 + (rnd() - 0.5) * 0.012;
        L.s[idx] = cellWorld;
        L.ch[idx] = q.ci;
        L.seed[idx] = rnd();
        sumX += L.x[idx]; sumY += L.y[idx]; cnt++;
        idx++;
      }
    }
    L.charCX[q.ci] = cnt ? sumX / cnt : q.cx;
    L.charCY[q.ci] = cnt ? sumY / cnt : q.cy;
  }

  for (ci = 0; ci < n; ci++){
    var delay = ci * 0.030 + rnd() * 0.13;
    L.popRanges.push(delay);
    if (delay > maxDelay) maxDelay = delay;
  }
  L.maxDelay = maxDelay + 0.72;

  var zero = new THREE.Matrix4();
  zero.makeScale(0.0001, 0.0001, 0.0001);
  for (i = 0; i < totalCells; i++){
    L.mesh.setMatrixAt(i, zero);
    L.hot.setMatrixAt(i, zero);
  }
  L.mesh.instanceMatrix.needsUpdate = true;
  L.hot.instanceMatrix.needsUpdate = true;

  if (!colUnsung){
    colUnsung = new THREE.Color(0x676b72);
    colSung = new THREE.Color(0xd8d1c1);
    colBlack = new THREE.Color(0x000000);
  }
  for (i = 0; i < totalCells; i++){
    L.mesh.setColorAt(i, colUnsung);
    L.hot.setColorAt(i, colBlack);
  }
  if (L.mesh.instanceColor) L.mesh.instanceColor.needsUpdate = true;
  if (L.hot.instanceColor) L.hot.instanceColor.needsUpdate = true;

  recolorLine(L, true);
  return L;
}

function recolorLine(L, force){
  if (!L || !L.mesh) return;
  var t = S.t;
  var active = -1, i;
  for (i = 0; i < L.n; i++){
    var ct = L.charTimes[i];
    if (ct != null && isFinite(ct) && t >= ct - 0.02) active = i;
  }
  var activeChanged = (active !== L.activeChar);
  L.activeChar = active;

  for (i = 0; i < L.n; i++){
    var ct2 = L.charTimes[i];
    var st = (i === active) ? 2 : ((ct2 != null && isFinite(ct2) && t >= ct2 - 0.02) ? 1 : 0);
    if (!force && L.charState[i] === st) continue;
    L.charState[i] = st;
    var c = (st === 2) ? accentColor : (st === 1 ? colSung : colUnsung);
    var hc = (st === 2) ? accentColor : colBlack;
    var a = L.charStart[i], b = L.charEnd[i];
    for (var k = a; k < b; k++){
      L.mesh.setColorAt(k, c);
      L.hot.setColorAt(k, hc);
    }
  }
  if (L.mesh.instanceColor) L.mesh.instanceColor.needsUpdate = true;
  if (L.hot.instanceColor) L.hot.instanceColor.needsUpdate = true;

  if (activeChanged){
    if (active >= 0){
      if (L.pop) L.pop[active] = 1;
      if (charGlow && L.group){
        var wx = L.group.position.x + L.charCX[active] * Math.cos(L.group.rotation.y);
        var wy = L.group.position.y + L.charCY[active];
        charGlow.position.set(wx, wy, 0.12);
        charGlow.scale.set(L.charGlowSize, L.charGlowSize, 1);
        charGlow.material.opacity = 0.22;
        accentLight.position.set(wx, wy, 0.72);
        accentLight.intensity = 3.0;
      }
    } else {
      if (charGlow) charGlow.material.opacity = 0;
      if (accentLight) accentLight.intensity = 0;
    }
  }
}

/* ---------- 11) 字块动画（实体：落下 / 弹色 / 被烟雾打散） ---------- */
var _identQ = null;
function writeCell(L, i, scaleMul, yOff, zOff){
  var sz = L.d * scaleMul;
  _v.set(L.x[i], L.y[i] + yOff, L.z[i] + zOff);
  _sc.set(L.s[i] * scaleMul, L.s[i] * scaleMul, sz);
  _m4.compose(_v, _identQ, _sc);
  L.mesh.setMatrixAt(i, _m4);
  _sc.set(L.s[i] * scaleMul * 1.30, L.s[i] * scaleMul * 1.30, sz * 1.30);
  _m4.compose(_v, _identQ, _sc);
  L.hot.setMatrixAt(i, _m4);
}

function updateLineAnim(L, dt){
  if (!L || !L.mesh) return;
  var i;

  if (L.dissolving){
    L.dissolveAge += dt;
    var dAll = clamp01(L.dissolveAge / 1.10);
    var de = easeOutCubic(dAll);
    for (i = 0; i < L.x.length; i++){
      var dd = clamp01((dAll - L.ch[i] * 0.010) / 0.92);
      var dz = L.z[i] + dd * (0.75 + L.seed[i] * 1.15);
      var dx = L.x[i] + (L.seed[i] - 0.5) * dd * 1.45;
      var dy = L.y[i] + dd * dd * (0.28 + L.seed[i] * 0.72);
      var sm = (1 - dd * 0.94);
      _v.set(dx, dy, dz);
      _sc.set(L.s[i] * sm, L.s[i] * sm, L.d * sm);
      _m4.compose(_v, _identQ, _sc);
      L.mesh.setMatrixAt(i, _m4);
      L.hot.setMatrixAt(i, _m4);
    }
    L.mesh.instanceMatrix.needsUpdate = true;
    L.hot.instanceMatrix.needsUpdate = true;
    L.mat.opacity = 1 - de;
    L.mat.transparent = true;
    L.hotMat.opacity = (1 - de) * 0.24;
    return dAll >= 1;
  }

  if (!L.settled){
    L.age += dt;
    for (i = 0; i < L.x.length; i++){
      var delay = L.popRanges[L.ch[i]] || 0;
      var p = clamp01((L.age - delay) / 0.72);
      var e = easeOutQuint(p);
      var sMul = 0.18 + 0.82 * e;
      writeCell(L, i, sMul, (1 - e) * -0.16, -(1 - e) * 2.35);
    }
    L.mesh.instanceMatrix.needsUpdate = true;
    L.hot.instanceMatrix.needsUpdate = true;
    if (L.age >= L.maxDelay){
      for (i = 0; i < L.x.length; i++) writeCell(L, i, 1, 0, 0);
      L.mesh.instanceMatrix.needsUpdate = true;
      L.hot.instanceMatrix.needsUpdate = true;
      L.settled = true;
    }
  } else {
    for (i = 0; i < L.n; i++){
      if (L.pop[i] > 0.001){
        L.pop[i] *= Math.pow(0.02, dt);
        var pv = L.pop[i];
        if (pv < 0.001) pv = 0;
        var a = L.charStart[i], b = L.charEnd[i];
        for (var k = a; k < b; k++) writeCell(L, k, 1 + 0.10 * pv, 0, 0.05 * pv);
        if (pv === 0){
          for (var k2 = a; k2 < b; k2++) writeCell(L, k2, 1, 0, 0);
        }
        L.mesh.instanceMatrix.needsUpdate = true;
        L.hot.instanceMatrix.needsUpdate = true;
      }
    }
  }
  return false;
}

function retireLine(L){
  if (!L || L.dissolving) return;
  L.dissolving = true;
  L.dissolveAge = 0;
  outgoing.push(L);
  if (charGlow) charGlow.material.opacity = 0;
  if (accentLight) accentLight.intensity = 0;
}

function clearAllLines(){
  if (curLine){ disposeLine(curLine); curLine = null; }
  var i;
  for (i = 0; i < outgoing.length; i++) disposeLine(outgoing[i]);
  outgoing = [];
  if (charGlow) charGlow.material.opacity = 0;
  if (accentLight) accentLight.intensity = 0;
}

function nextShotFor(serial){
  var seq = [0, 1, 2, 3];
  return seq[serial % 4];
}

function applyShot(i, snap){
  var a = W / Math.max(1, H);
  var lift = (a < 0.9) ? 2.4 : 0;
  var presets = [
    { x: 0.55, y: 1.05, z: 0.00, lx: 0.10, ly: 0.55, fov: 0 },
    { x: -0.72, y: 0.66, z: -0.10, lx: 0.15, ly: 0.52, fov: 3 },
    { x: 1.62, y: 1.42, z: 0.25, lx: 0.00, ly: 0.50, fov: -1 },
    { x: 0.10, y: 0.92, z: 1.05, lx: 0.00, ly: 0.56, fov: -2 }
  ];
  if (i < 0 || i >= presets.length) i = 0;
  var p = presets[i];
  var to = {
    x: p.x, y: p.y, z: camBaseZ + p.z + lift,
    lx: p.lx, ly: p.ly, fov: camBaseFov + p.fov
  };
  if (snap){
    shotFrom.x = to.x; shotFrom.y = to.y; shotFrom.z = to.z;
    shotFrom.lx = to.lx; shotFrom.ly = to.ly; shotFrom.fov = to.fov;
    shotTo = to; shotT = 1; shot = i;
    if (camera){
      camera.position.set(to.x, to.y, to.z);
      camera.fov = to.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(to.lx, to.ly, -0.55);
    }
    return;
  }
  shotFrom.x = camera ? camera.position.x : shotTo.x;
  shotFrom.y = camera ? camera.position.y : shotTo.y;
  shotFrom.z = camera ? camera.position.z : shotTo.z;
  shotFrom.lx = shotTo.lx;
  shotFrom.ly = shotTo.ly;
  shotFrom.fov = camera ? camera.fov : shotTo.fov;
  shotTo = to;
  shotT = 0;
  shot = i;
}

function onLineChange(){
  lineSerial++;
  applyShot(nextShotFor(lineSerial), false);
  camKick = 1.0;
  slatTiltTarget = (slatTiltTarget > 0) ? -0.60 : 0.60;
  blindShiftTarget = (blindShiftTarget > 0) ? 0 : SLAT_GAP * 0.5;
  smokeBoost = 1;
  beatFlash = Math.max(beatFlash, 0.30);
}

/* ---------- 12) 场景动态 ---------- */
function updateCamera(dt){
  if (!camera) return;
  var lookX = shotTo.lx, lookY = shotTo.ly;
  if (shotT < 1){
    shotT = Math.min(1, shotT + dt / shotDur);
    var e = easeOutQuint(shotT);
    camera.position.x = shotFrom.x + (shotTo.x - shotFrom.x) * e;
    camera.position.y = shotFrom.y + (shotTo.y - shotFrom.y) * e;
    camera.position.z = shotFrom.z + (shotTo.z - shotFrom.z) * e;
    var fv = shotFrom.fov + (shotTo.fov - shotFrom.fov) * e;
    if (Math.abs(camera.fov - fv) > 0.002){ camera.fov = fv; camera.updateProjectionMatrix(); }
    lookX = shotFrom.lx + (shotTo.lx - shotFrom.lx) * e;
    lookY = shotFrom.ly + (shotTo.ly - shotFrom.ly) * e;
  }
  var m = RM ? 0.28 : 1.0;
  var t = animT;
  var breathX = (Math.sin(t * 0.37) * 0.040 + Math.sin(t * 0.83 + 1.7) * 0.018) * m;
  var breathY = (Math.sin(t * 0.29 + 0.6) * 0.028 + Math.sin(t * 0.71) * 0.012) * m;
  var ck = (window.__liziShake === false) ? 0 : camKick;
  var kick = ck * 0.055;
  camera.position.x = ((shotT < 1) ? camera.position.x : shotTo.x) + breathX + liveMid * Math.sin(t * 1.9) * 0.012 * m;
  camera.position.y = ((shotT < 1) ? camera.position.y : shotTo.y) + breathY + kick;
  camera.position.z = ((shotT < 1) ? camera.position.z : shotTo.z) + ck * 0.10;
  var roll = Math.sin(t * 0.21 + 0.4) * 0.010 * m + ck * 0.012 * Math.sin(t * 6.3);
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  lookX += Math.sin(t * 0.043 + 0.3) * 0.045 * m;
  lookY += Math.sin(t * 0.061 + 1.1) * 0.024 * m;
  camera.lookAt(lookX, lookY, -0.55);
  camKick *= Math.pow(0.02, dt);
  if (camKick < 0.001) camKick = 0;
}

function updateBlinds(dt, t){
  var k = 1 - Math.exp(-dt * 7.5);
  slatTilt += (slatTiltTarget - slatTilt) * k;
  blindShift += (blindShiftTarget - blindShift) * (1 - Math.exp(-dt * 6.0));
  var i;
  for (i = 0; i < slats.length; i++){
    var m = slats[i];
    m.position.y = m.userData.baseY + blindShift + Math.sin(t * 0.6 + i * 0.23) * 0.0015;
    m.rotation.z = slatTilt;
  }
  if (glowPlane){
    var gl = 0.58 + liveBass * 0.16 + beatFlash * 0.30;
    glowPlane.material.color.setRGB(gl * 0.80, gl * 0.86, gl * 1.00);
  }
}

function updateSmoke(dt, t){
  var i;
  smokeBoost *= Math.pow(0.12, dt);
  for (i = 0; i < smokePlanes.length; i++){
    var sp = smokePlanes[i], m = sp.m;
    m.position.y += dt * (sp.vy + liveBass * 0.09) * (RM ? 0.55 : 1);
    m.position.x += dt * (sp.vx + Math.sin(t * 0.21 + i) * 0.018);
    if (m.position.y > 3.3){
      m.position.y = -1.35;
      m.position.x = sp.x0 + (Math.random() - 0.5) * 1.2;
    }
    if (m.position.x > 4.4) m.position.x = -3.6;
    if (m.position.x < -4.0) m.position.x = 4.2;
    var sc = sp.size * (0.92 + Math.sin(t * 0.17 + sp.phase0) * 0.08);
    m.scale.set(sc, sc, 1);
    if (camera){
      m.quaternion.copy(camera.quaternion);
      m.rotateZ(sp.spin * t + sp.phase0);
    }
    var phase = slatTilt * 2.2 + blindShift * 40.0 + t * (0.22 + liveMid * 0.26);
    sp.mat.uniforms.uPhase.value = phase;
    sp.mat.uniforms.uOpacity.value = sp.baseOp * (1 + smokeBoost * 1.35) * (RM ? 0.75 : 1);
    sp.mat.uniforms.uAccent.value.copy(accentColor);
  }
  if (dust){
    dust.rotation.y = t * 0.006;
    dust.rotation.x = Math.sin(t * 0.04) * 0.01;
  }
  if (rain && rainPos){
    var arr = rainPos, j;
    for (j = 0; j < RAIN_N; j++){
      var dy = rainSpeed[j] * dt;
      arr[j * 6 + 1] -= dy;
      arr[j * 6 + 4] -= dy;
      if (arr[j * 6 + 1] < -0.25){
        var ny = 5.2 + Math.random() * 0.3;
        var len = 0.16 + Math.random() * 0.34;
        arr[j * 6 + 1] = ny; arr[j * 6 + 4] = ny - len;
      }
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }
}

function updateLighting(dt, t){
  var flick = 1 + Math.sin(t * 13.1) * 0.012 + Math.sin(t * 27.3 + 1.2) * 0.008;
  keyLight.intensity = (7.2 + liveLevel * 1.1 + beatFlash * 3.4) * flick;
  fillLight.intensity = 0.58 + liveMid * 0.14;
  if (textFill) textFill.intensity = 11.5 + liveMid * 2.6 + beatFlash * 3.2;
  rimLight.intensity = 1.55 + liveTreble * 0.55 + beatFlash * 0.8;
  windowLight.intensity = 16 + liveBass * 5 + beatFlash * 8;
  lightning.intensity = beatFlash * 4.2;
  if (renderer){
    renderer.toneMappingExposure = 1.04 + Math.sin(t * 8.7) * 0.006 * (RM ? 0.3 : 1) + beatFlash * 0.055;
  }
  if (accentLight) accentLight.intensity = (charGlow && charGlow.material.opacity > 0.01) ? (3.0 + liveTreble * 1.2 + beatFlash * 2.4) : 0;
  if (emberLight){
    emberLight.color.copy(accentColor);
    emberLight.intensity = 1.5 + liveTreble * 0.7 + Math.sin(t * 5.3) * 0.14;
  }
  if (emberMat) emberMat.color.copy(accentColor);
  if (charGlow) charGlow.material.color.copy(accentColor);
  var f = beatFlash * 0.22;
  if (flashEl) flashEl.style.opacity = (RM ? f * 0.35 : f).toFixed(3);
}

/* ---------- 13) HUD ---------- */
var hudAcc = 0;
function updateHUD(dt){
  hudAcc += dt;
  if (hudAcc < 0.11) return;
  hudAcc = 0;
  var t = (isFinite(S.t) && S.t > 0) ? S.t : 0;
  var mm = Math.floor(t / 60);
  var ss = Math.floor(t) % 60;
  var ff = Math.floor((t - Math.floor(t)) * 24);
  if (tcEl) tcEl.textContent = pad2(mm) + ":" + pad2(ss) + ":" + pad2(ff);
  if (emptyEl){
    if (S.lines.length === 0) emptyEl.className = "on";
    else emptyEl.className = "";
  }
}

/* ---------- 14) 主循环 ---------- */
var cleanFrames = 0;
function frame(now){
  var js0 = nowMs();
  try {
    var dt = (now - lastNow) / 1000;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.06) dt = 0.06;
    lastNow = now;
    animT += dt * (RM ? 0.62 : 1.0);
    beatFlash *= Math.pow(0.006, dt);
    beatPulse *= Math.pow(0.08, dt);

    var want = idxAt(S.t);
    if (want !== S.idx){
      S.idx = want;
      if (glReady){
        if (curLine){ retireLine(curLine); curLine = null; }
        if (want >= 0 && S.lines[want]){
          curLine = buildLine(S.lines[want], want);
        }
        onLineChange();
      }
    }

    if (glReady && renderer && scene && camera){
      if (curLine){
        recolorLine(curLine, false);
        updateLineAnim(curLine, dt);
        if (curLine.group){
          var gid = lineSerial * 0.73;
          curLine.group.position.y = Math.sin(animT * 0.52 + gid) * 0.016 * (RM ? 0.35 : 1);
          curLine.group.rotation.y = 0.09 + Math.sin(animT * 0.23 + gid) * 0.012 * (RM ? 0.35 : 1);
          curLine.group.rotation.x = 0.012 + Math.sin(animT * 0.34 + gid) * 0.006 * (RM ? 0.35 : 1);
          if (charGlow && curLine.activeChar >= 0){
            var aa = curLine.activeChar;
            var wx = curLine.group.position.x + curLine.charCX[aa] * Math.cos(curLine.group.rotation.y);
            var wy = curLine.group.position.y + curLine.charCY[aa];
            charGlow.position.x = wx;
            charGlow.position.y = wy;
            accentLight.position.x = wx;
            accentLight.position.y = wy;
          }
        }
      }
      var oi;
      for (oi = outgoing.length - 1; oi >= 0; oi--){
        var done = updateLineAnim(outgoing[oi], dt);
        if (done){ disposeLine(outgoing[oi]); outgoing.splice(oi, 1); }
      }
      updateBlinds(dt, animT);
      updateSmoke(dt, animT);
      updateCamera(dt);
      updateLighting(dt, animT);
      try { renderer.render(scene, camera); } catch(e){ reportErr(e); }
    }

    updateHUD(dt);
    S.frames++;
    cleanFrames++;
    if (cleanFrames > 50) S.err = "";
  } catch(e){
    cleanFrames = 0;
    reportErr(e);
  }
  S.js = nowMs() - js0;
  requestAnimationFrame(frame);
}

/* ---------- 15) init：全部重算，不忽略 ---------- */
function lineSignature(){
  var out = [], i;
  for (i = 0; i < S.lines.length; i++){
    var l = S.lines[i];
    var cs = "";
    if (l.chars){
      for (var q = 0; q < l.chars.length; q++){
        var c = l.chars[q];
        cs += (c && isFinite(Number(c.t))) ? (Math.round(Number(c.t) * 100) / 100) : "-";
        cs += (c && c.c != null) ? String(c.c) : "";
        cs += ",";
      }
    }
    out.push((Math.round(l.t * 1000) / 1000) + "|" + (Math.round((l.dur || 0) * 1000) / 1000) + "|" + (l.text || "") + "|" + cs);
  }
  return out.join("~");
}

function applyAccent(){
  accentColor = new THREE.Color(accent.r / 255, accent.g / 255, accent.b / 255);
  if (charGlow) charGlow.material.color.copy(accentColor);
  if (accentLight) accentLight.color.copy(accentColor);
  if (emberLight) emberLight.color.copy(accentColor);
  if (emberMat) emberMat.color.copy(accentColor);
  var i;
  for (i = 0; i < smokePlanes.length; i++){
    if (smokePlanes[i].mat.uniforms.uAccent) smokePlanes[i].mat.uniforms.uAccent.value.copy(accentColor);
  }
  if (acDotEl) acDotEl.style.background = rgbCss(accent);
  if (acDotEl) acDotEl.style.boxShadow = "0 0 9px " + rgbCss(accent);
  if (acTxtEl) acTxtEl.textContent = "MONO / ACCENT";
  if (curLine){
    curLine.charState = curLine.charState.map(function(){ return -1; });
    recolorLine(curLine, true);
  }
}

function applyInit(){
  if (!glReady) return;
  applyAccent();
  var sig = lineSignature();
  if (sig !== lastLineSig){
    lastLineSig = sig;
    clearAllLines();
  }
  S.idx = idxAt(S.t);
  if (S.lines.length === 0){
    if (curLine){ retireLine(curLine); curLine = null; }
    updateHUD(1);
    return;
  }
  if (S.idx >= 0 && S.lines[S.idx]){
    if (!curLine || curLine.lineIndex !== S.idx){
      if (curLine) retireLine(curLine);
      curLine = buildLine(S.lines[S.idx], S.idx);
    } else {
      recolorLine(curLine, true);
    }
  } else if (curLine){
    retireLine(curLine);
    curLine = null;
  }
  updateHUD(1);
}

window.addEventListener("message", function(ev){
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      S.lines = normLines(p.lines);
      accent = sanitizeAccent(p.accent);

      songName = "";
      songArtists = "";
      if (p.song && typeof p.song === "object"){
        if (typeof p.song.name === "string" && p.song.name) songName = p.song.name;
        if (Array.isArray(p.song.artists)){
          var parts = [], ai;
          for (ai = 0; ai < p.song.artists.length; ai++){
            if (typeof p.song.artists[ai] === "string" && p.song.artists[ai]) parts.push(p.song.artists[ai]);
          }
          songArtists = parts.join(" / ");
        } else if (typeof p.song.artists === "string"){
          songArtists = p.song.artists;
        }
      }
      if (wmEl) wmEl.textContent = "LIZI · " + (songName || "百叶窗黑色电影") + (songArtists ? " · " + songArtists : "");
      S.playing = (typeof p.playing === "boolean") ? p.playing : true;
      if (glReady) applyInit();
      else pendingInit = true;
      updateHUD(1);
    } else if (d.type === "tick"){
      var tt = Number(p.time);
      if (isFinite(tt)) S.t = tt;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "beat"){
      var lv = clamp01(p.level);
      var strong = (lv > 0.55) || ((typeof p.index === "number") && p.index === 0);
      beatFlash = Math.max(beatFlash, strong ? (0.42 + lv * 0.82) : (0.10 + lv * 0.21));
      if (RM) beatFlash *= 0.45;
      beatPulse = Math.max(beatPulse, lv);
      camKick = Math.max(camKick, 0.22 + lv * 0.88);
      if (!RM){
        var decay = (typeof p.index === "number") ? p.index : 0;
        slatTiltTarget += (decay % 2 === 0 ? 0.004 : -0.004) * (0.5 + lv);
      }
    } else if (d.type === "live"){
      liveBass = clamp01(p.bass);
      liveMid = clamp01(p.mid);
      liveTreble = clamp01(p.treble);
      liveLevel = clamp01(p.level);
      var bp = Number(p.bpm);
      if (isFinite(bp) && bp > 0) liveBpm = bp;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    }
  } catch(e){ reportErr(e); }
});

/* ---------- 16) 输入转发 ---------- */
var lastAct = 0;
function pingActivity(){
  var n = nowMs();
  if (n - lastAct < 120) return;
  lastAct = n;
  try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch(e){}
}
window.addEventListener("pointermove", pingActivity, { passive: true });
window.addEventListener("pointerdown", pingActivity, { passive: true });
window.addEventListener("touchstart", pingActivity, { passive: true });
window.addEventListener("wheel", pingActivity, { passive: true });
window.addEventListener("keydown", function(ev){
  try { parent.postMessage({ __c100: 1, type: "key", payload: { key: (ev && ev.key) || "Space" } }, "*"); } catch(e){}
  pingActivity();
});

/* ---------- 17) resize ---------- */
window.addEventListener("resize", function(){
  readSize();
  camPlan();
  if (!glReady) return;
  try {
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
  } catch(e){}
  if (camera){
    camera.aspect = W / Math.max(1, H);
    camera.updateProjectionMatrix();
  }
  applyShot(shot, true);
  if (curLine){
    disposeLine(curLine);
    curLine = null;
    if (S.idx >= 0 && S.lines[S.idx]) curLine = buildLine(S.lines[S.idx], S.idx);
  }
});

/* ---------- 18) GL boot（ready 之后才执行） ---------- */
function bootGL(){
  if (glReady) return;
  if (!readySent) sendReady();
  try {
    camPlan();
    DPR = Math.min(2, window.devicePixelRatio || 1);
    renderer = new THREE.WebGLRenderer({
      canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance"
    });
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050506);
    scene.fog = new THREE.FogExp2(0x050506, 0.0135);

    try {
      envTex = makeEnvTex();
      if (envTex) scene.environment = envTex;
    } catch(e){ envTex = null; }
    wallTex = makeWallTex();
    floorTex = makeFloorTex();
    smokeTex = makeSmokeTex();
    dotTex = makeDotTex();

    camPlan();
    camera = new THREE.PerspectiveCamera(camBaseFov, W / Math.max(1, H), 0.05, 160);
    camera.position.set(0.55, 1.05, camBaseZ);
    camera.lookAt(0.10, 0.55, -0.55);

    accentColor = new THREE.Color(accent.r / 255, accent.g / 255, accent.b / 255);
    colUnsung = new THREE.Color(0x676b72);
    colSung = new THREE.Color(0xd8d1c1);
    colBlack = new THREE.Color(0x000000);
    LETTER_GEO = new THREE.BoxGeometry(1, 1, 1);
    _m4 = new THREE.Matrix4();
    _q = new THREE.Quaternion();
    _v = new THREE.Vector3();
    _sc = new THREE.Vector3();
    _identQ = new THREE.Quaternion();

    buildRoom();
    buildBlinds();
    buildLights();
    buildForeground();
    buildSmoke();
    buildDust();
    buildGrain();
    applyAccent();

    glReady = true;
    applyShot(0, true);
    if (pendingInit){ pendingInit = false; applyInit(); }
    else if (S.lines.length && S.idx >= 0) curLine = buildLine(S.lines[S.idx], S.idx);
    updateHUD(1);

    try {
      cv.addEventListener("webglcontextlost", function(e){
        try { e.preventDefault(); } catch(_){}
        glReady = false;
        reportErr("webgl context lost");
      });
      cv.addEventListener("webglcontextrestored", function(){
        try { bootGL(); } catch(e){ reportErr(e); }
      });
    } catch(e){}
  } catch(e){
    reportErr(e);
  }
}

/* ---------- 19) 启动 ---------- */
setTimeout(bootGL, 120);
requestAnimationFrame(frame);

})();
