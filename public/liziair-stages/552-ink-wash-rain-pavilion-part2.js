

(function(){
"use strict";

/* ============================================================
   552 · 烟雨江南  —— 立体像素水乡
   Three.js 体素场景：粉墙黛瓦 / 石桥 / 乌篷船 / 柳丝 / 雨丝
   歌词悬浮在雨空中（逐字点亮 + 水面倒影）
   低分辨率渲染 + 最近邻放大 = 像素颗粒
   ============================================================ */

/* ---------- 设置面板 ---------- */
window.__stagePanel = {
  title: "烟雨江南",
  hint: "按住画面拖动可以自己转头，松手会慢慢回正。轻点画面唤出操作条（拖动不会弹出），点封面展开播放器。",
  items: [
    { key: "view", label: "视角", type: "segment", def: "third",
      options: [{ v: "third", t: "船夫身后" }, { v: "first", t: "船夫第一人称" }] },
    { key: "look", label: "转头灵敏度", type: "range", min: 0.4, max: 2, step: 0.1, def: 1 },
    { key: "recenter", label: "松手回正", type: "switch", def: true },
    { key: "speed", label: "摇橹速度", type: "range", min: 0.6, max: 2, step: 0.05, def: 1 }
  ]
};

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

/* ---------- 0) 基础工具 ---------- */
var PI = Math.PI;
function fin(v, d){ v = Number(v); return isFinite(v) ? v : d; }
function clamp(v, a, b){ return v < a ? a : (v > b ? b : v); }
function rng(seed){
  var s = (seed >>> 0) || 1;
  return function(){ s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function jit(hex, amt){
  var r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  var k = 1 + (Math.random() * 2 - 1) * amt;
  var o = (Math.random() * 2 - 1) * amt * 26;
  r = clamp(Math.round(r * k + o), 0, 255);
  g = clamp(Math.round(g * k + o), 0, 255);
  b = clamp(Math.round(b * k + o), 0, 255);
  return (r << 16) | (g << 8) | b;
}
function dim(hex, k, add){
  var r = clamp(Math.round(((hex >> 16) & 255) * k + add), 0, 255);
  var g = clamp(Math.round(((hex >> 8) & 255) * k + add), 0, 255);
  var b = clamp(Math.round((hex & 255) * k + add), 0, 255);
  return (r << 16) | (g << 8) | b;
}
function mixHex(a, b, t){
  t = clamp(t, 0, 1);
  var ar=(a>>16)&255, ag=(a>>8)&255, ab=a&255;
  var br=(b>>16)&255, bg=(b>>8)&255, bb=b&255;
  return (Math.round(ar+(br-ar)*t) << 16) | (Math.round(ag+(bg-ag)*t) << 8) | Math.round(ab+(bb-ab)*t);
}

/* ---------- 1) 自检口：最外层、无条件、直接算 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, duration: 0, frames: 0, js: 0, err: "" };
var RM = false;
try { RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}
var GL_OK = false;

window.__stage = function(){
  var i = (typeof S.idx === "number" && isFinite(S.idx)) ? S.idx : -1;
  var ln = (i >= 0 && S.lines && S.lines[i]) ? S.lines[i] : null;
  return {
    lines: (S.lines && S.lines.length) ? S.lines.length : 0,
    idx: i,
    t: fin(S.t, 0),
    playing: !!S.playing,
    frames: S.frames | 0,
    js: Math.round(fin(S.js, 0) * 100) / 100,
    err: S.err || "",
    text: (ln && ln.text) ? String(ln.text) : "",
    gl: !!GL_OK,
    rm: RM
  };
};

/* ---------- 2) ready：第一个 rAF 无条件发一次 ---------- */
var readySent = false;
function sendReady(){
  if (readySent) return;
  readySent = true;
  /* camera:true —— 画面本身要拖动转头：宿主不要在这上面盖点击层，
     浮层切成极简版，触屏上只认「点按」唤出。老宿主不认这个字段，行为不变。 */
  try { parent.postMessage({ __c100: 1, type: "ready", payload: { camera: true } }, "*"); } catch(e){}
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- 3) 运行状态 ---------- */
var cvEl = document.getElementById("cv");
var renderer = null, scene = null, camera = null;
var W = 1440, H = 900, LW = 640, LH = 400, aspect = 1.6;
var AT = 0, lastNow = 0;
var beatPulse = 0;
var LIVE = { bpm: 0, level: 0, bass: 0, mid: 0, treble: 0 };
var SONG = { name: "", artists: "" };
var ACCENT = [178, 84, 72];
var lastErrAt = -1;

function errOnce(e){
  var m = String((e && e.message) || e);
  S.err = m;
  var now = (window.performance && performance.now) ? performance.now() : Date.now();
  if (now - lastErrAt > 1000){
    lastErrAt = now;
    try { console.error(e); } catch(_){}
  }
}

/* ---------- 4) three 环境常量 ---------- */
var BANK = 1.16;          // 河岸高度
var EDGE = 6.4;           // 河道边缘 x
var FRONT = 7.55;         // 临河建筑立面 x
var ICEPT = 0;
var BOX = null, PLANE = null;
var _dummy = null, _col = null, _v1 = null, _v2 = null;
var MAT_LIT = null, MAT_GLOW = null;

/* —— 无限河道：分块滚动 —— */
var CHUNK = 26.0, NCHUNK = 5, PERIOD = CHUNK * NCHUNK;
var chunks = [], CTX = null, backdrop = null;
var scrollZ = 0, scrollSpeed = 0, baseSpeed = 1.18, strokePh = 0;
var CAM_Z = 12.0, CAM_X = 0.45, BOAT_X = -1.9, BOAT_Z = 0;
/* 歌词落在河道里：每句出现在船前 LYRIC_AHEAD 处，之后随世界一起流过 */
var LYRIC_AHEAD = 15.0, LYRIC_H = 5.15;
var LYRIC_DIST = CAM_Z - (BOAT_Z - LYRIC_AHEAD);

var water = null, waterTex = null, sparkle = null;
var rain = null, rings = [], wakes = [], wakeT = 0, ringTex = null;
var mists = [];
var birds = [];
var boat = null, rower = null, oarPivot = null;

/* 视角设置 / 拖动转头 */
var P = { view: "third", look: 1, recenter: true, speed: 1 };
var lookY = 0, lookP = 0;
var dragOn = false, dragX = 0, dragY = 0, dragDist = 0;
var LOOK_Y_MAX = 1.02, LOOK_P_MIN = -0.36, LOOK_P_MAX = 0.34;

/* 调色 */
var C = {
  wall:   0xcdcabe,
  wallWet:0xb3b0a4,
  damp:   0x9aa094,
  stone:  0x8a918a,
  stone2: 0x767d76,
  stoneL: 0x9aa098,
  moss:   0x5f7060,
  tile:   0x363e45,
  tileD:  0x2b3137,
  tileL:  0x434c53,
  wood:   0x5c4433,
  woodD:  0x3a2c22,
  woodL:  0x83633f,
  leaf:   0x5f7a5c,
  leaf2:  0x71895f,
  leaf3:  0x4a5f49,
  lantern:0xcf5a4a,
  warm:   0xe9bd82
};

/* ---------- 5) 画布 / 纹理 ---------- */
function mkCanvas(w, h){
  var c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

function glowTexture(){
  var c = mkCanvas(64, 64), g = c.getContext("2d");
  var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.22, "rgba(255,255,255,0.55)");
  gr.addColorStop(0.55, "rgba(255,255,255,0.14)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  var t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  try { t.colorSpace = THREE.SRGBColorSpace; } catch(e){}
  return t;
}

function mistTexture(seed){
  var sz = 256, c = mkCanvas(sz, sz), g = c.getContext("2d");
  var r = rng(seed);
  g.clearRect(0, 0, sz, sz);
  for (var i = 0; i < 30; i++){
    var x = r() * sz, y = r() * sz, rad = 20 + r() * 76;
    var gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, "rgba(255,255,255,0.16)");
    gr.addColorStop(0.45, "rgba(255,255,255,0.07)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, rad, 0, PI * 2); g.fill();
  }
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  try { t.colorSpace = THREE.SRGBColorSpace; } catch(e){}
  return t;
}

function waterTexture(){
  var sz = 128, c = mkCanvas(sz, sz), g = c.getContext("2d");
  g.fillStyle = "#9aa6a1"; g.fillRect(0, 0, sz, sz);
  for (var i = 0; i < 96; i++){
    var x = Math.random() * sz, y = Math.random() * sz, w = 5 + Math.random() * 34;
    g.fillStyle = "rgba(255,255,255," + (0.07 + Math.random() * 0.20).toFixed(3) + ")";
    g.fillRect(x, y, w, 1);
  }
  for (var j = 0; j < 34; j++){
    g.fillStyle = "rgba(30,48,48," + (0.05 + Math.random() * 0.10).toFixed(3) + ")";
    g.fillRect(0, Math.floor(Math.random() * sz), sz, 1);
  }
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 2;
  t.generateMipmaps = true;
  try { t.colorSpace = THREE.SRGBColorSpace; } catch(e){}
  return t;
}

function ringTexture(){
  var sz = 64, c = mkCanvas(sz, sz), g = c.getContext("2d");
  g.clearRect(0, 0, sz, sz);
  g.strokeStyle = "rgba(232,242,240,0.92)";
  g.lineWidth = 3;
  g.beginPath(); g.arc(32, 32, 26, 0, PI * 2); g.stroke();
  g.strokeStyle = "rgba(232,242,240,0.34)";
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(32, 32, 19, 0, PI * 2); g.stroke();
  var t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  try { t.colorSpace = THREE.SRGBColorSpace; } catch(e){}
  return t;
}

function skyTexture(){
  var c = mkCanvas(8, 256), g = c.getContext("2d");
  var gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0.00, "#a9b7bc");
  gr.addColorStop(0.42, "#bcc7c8");
  gr.addColorStop(0.72, "#ced4cf");
  gr.addColorStop(1.00, "#d9d9cf");
  g.fillStyle = gr; g.fillRect(0, 0, 8, 256);
  var t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  try { t.colorSpace = THREE.SRGBColorSpace; } catch(e){}
  return t;
}

/* 逐字像素字形：低分辨率绘制 → 二值化 → 最近邻放大 */
function glyphTexture(ch){
  var SZ = 40;
  var c = mkCanvas(SZ, SZ), g = c.getContext("2d");
  g.clearRect(0, 0, SZ, SZ);
  g.font = '700 37px "SimSun","Songti SC","STSong","Microsoft YaHei",serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  try { g.fillText(ch, SZ / 2, SZ / 2 + 1); } catch(e){}
  var img = g.getImageData(0, 0, SZ, SZ), d = img.data, i;
  for (i = 0; i < d.length; i += 4){
    if (d[i + 3] > 92){ d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = 255; }
    else { d[i + 3] = 0; }
  }
  g.putImageData(img, 0, 0);
  var t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  try { t.colorSpace = THREE.SRGBColorSpace; } catch(e){}
  return t;
}

/* ---------- 6) 体素批处理 ---------- */
function Batch(mesh){ this.mesh = mesh; this.n = 0; this.cap = mesh.instanceMatrix.count; }
Batch.prototype.add = function(x, y, z, sx, sy, sz, hex, ry){
  if (this.n >= this.cap) return;
  var d = _dummy;
  d.position.set(x, y, z);
  d.rotation.set(0, ry || 0, 0);
  d.scale.set(sx, sy, sz);
  d.updateMatrix();
  this.mesh.setMatrixAt(this.n, d.matrix);
  this.mesh.setColorAt(this.n, _col.setHex(hex));
  this.n++;
};
Batch.prototype.done = function(){
  this.mesh.count = this.n;
  this.mesh.instanceMatrix.needsUpdate = true;
  if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
};

function batchIn(parent, mat, cap){
  var m = new THREE.InstancedMesh(BOX, mat, cap);
  m.count = 0;
  m.frustumCulled = false;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  parent.add(m);
  return new Batch(m);
}

/* 一块世界的体素集合 */
function makeBatches(parent, nLit, nGlow){
  return {
    parent: parent,
    lit: batchIn(parent, MAT_LIT, nLit),
    litM: batchIn(parent, MAT_LIT, nLit),
    glow: batchIn(parent, MAT_GLOW, nGlow),
    glowM: batchIn(parent, MAT_GLOW, nGlow),
    fronds: [], frondMesh: null
  };
}
function closeBatches(q){
  q.lit.done(); q.litM.done(); q.glow.done(); q.glowM.done();
}

/* 正常体素（会进入水面倒影） */
function put(x, y, z, sx, sy, sz, hex, ry){
  if (!CTX) return;
  CTX.lit.add(x, y, z, sx, sy, sz, hex, ry);
  CTX.litM.add(x, -y, z, sx, sy, sz, dim(hex, 0.74, -10), ry);
}
/* 不入倒影（地面、水下石壁、远景） */
function putN(x, y, z, sx, sy, sz, hex, ry){
  if (CTX) CTX.lit.add(x, y, z, sx, sy, sz, hex, ry);
}
/* 自发光体素 */
function putG(x, y, z, sx, sy, sz, hex, ry){
  if (!CTX) return;
  CTX.glow.add(x, y, z, sx, sy, sz, hex, ry);
  CTX.glowM.add(x, -y, z, sx, sy, sz, dim(hex, 0.70, -6), ry);
}

/* ---------- 7) 世界构建 ---------- */
function buildCommon(){
  _dummy = new THREE.Object3D();
  _col = new THREE.Color();
  _v1 = new THREE.Vector3();
  _v2 = new THREE.Vector3();
  BOX = new THREE.BoxGeometry(1, 1, 1);
  PLANE = new THREE.PlaneGeometry(1, 1);
  MAT_LIT = new THREE.MeshLambertMaterial({ color: 0xffffff });
  MAT_GLOW = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
}

/* 河岸 / 步道：沿本段全长铺 */
function buildChunkGround(id){
  var s, z, k, y, c, i;
  var hz = CHUNK / 2;
  var r = rng(id * 613 + 29);
  for (s = -1; s <= 1; s += 2){
    /* 河岸石壁（水下部分不进倒影） */
    for (z = -hz + 0.32; z < hz; z += 0.64){
      for (k = 0; k < 5; k++){
        y = 0.12 + k * 0.24;
        c = (k < 2) ? jit(C.moss, 0.16) : jit(C.stone2, 0.12);
        putN(s * EDGE + s * 0.16, y, z, 0.36, 0.25, 0.67, c);
      }
      put(s * (EDGE + 0.18), 1.10, z, 0.86, 0.16, 0.67, jit(C.stoneL, 0.09));
    }
    /* 河沿步道 */
    put(s * (EDGE + 1.0), 1.12, 0, 2.0, 0.1, CHUNK + 0.06, jit(C.stone2, 0.05));
    /* 地面体块（不进倒影） */
    putN(s * 12.4, 0.94, 0, 12.0, 0.52, CHUNK + 0.06, 0x5e665f);
    /* 系船石 */
    for (z = -hz + 2.2 + r() * 3; z < hz; z += 12.6){
      put(s * (EDGE - 0.05), 0.86, z, 0.2, 0.34, 0.2, jit(C.stoneL, 0.1));
    }
    /* 河埠头石阶：每段一侧，交错 */
    if ((id + (s > 0 ? 1 : 0)) % 2 === 0){
      var dir = -s, zc = -hz + 4.2 + r() * (CHUNK - 8.4);
      for (i = 0; i < 5; i++){
        var x = s * (EDGE - 0.2) + dir * (i * 0.34);
        var y2 = 1.06 - i * 0.22;
        put(x, y2, zc, 0.36, 0.22, 2.0, jit(C.stoneL, 0.08));
      }
      put(s * (EDGE - 0.05), 1.18, zc - 1.2, 0.4, 0.26, 0.36, jit(C.stoneL, 0.1));
      put(s * (EDGE - 0.05), 1.18, zc + 1.2, 0.4, 0.26, 0.36, jit(C.stoneL, 0.1));
    }
  }
}

function buildHouse(side, zc, w, dep, floors, seed, gable, balcony){
  var r = rng(seed * 7919 + 13);
  var front = side * FRONT;
  var back = side * (FRONT + dep);
  var xc = side * (FRONT + dep / 2);
  var z0 = zc - w / 2, z1 = zc + w / 2;
  var y0 = BANK;
  var bodyH = floors * 2.32 + 0.28;
  var yTop = y0 + bodyH;
  var out = -side;                        // 朝向河面

  /* —— 立面：细密体素墙 —— */
  var u = 0.30;
  var nz = Math.max(4, Math.round(w / u));
  var ny = Math.max(5, Math.round(bodyH / u));
  var zi, yi, z, y, col;
  for (zi = 0; zi < nz; zi++){
    z = z0 + (zi + 0.5) * w / nz;
    var wet = ((zi * 7 + seed * 5) % 13) < 2;
    for (yi = 0; yi < ny; yi++){
      y = y0 + (yi + 0.5) * bodyH / ny;
      col = wet ? C.wallWet : C.wall;
      if (y < y0 + 0.62) col = C.damp;
      put(front + side * 0.17, y, z, 0.34, bodyH / ny * 1.02, w / nz * 1.02, jit(col, 0.055));
    }
  }
  /* —— 侧墙 —— */
  for (var zs = -1; zs <= 1; zs += 2){
    put(xc, y0 + bodyH / 2, zc + zs * (w / 2 + 0.1), dep + 0.2, bodyH, 0.34, jit(C.wall, 0.04));
    var nPatch = 7;
    for (var p = 0; p < nPatch; p++){
      put(xc + (r() - 0.5) * dep * 0.8, y0 + 0.5 + r() * (bodyH - 1), zc + zs * (w / 2 + 0.07),
        u * (1 + r()), u, 0.06, jit(C.wallWet, 0.06));
    }
  }
  /* 后墙 */
  put(back + side * 0.15, y0 + bodyH / 2, zc, 0.34, bodyH, w, jit(C.wall, 0.04));

  /* —— 石基 —— */
  put(front + out * 0.08, y0 + 0.26, zc, 0.62, 0.52, w + 0.2, jit(C.stone2, 0.09));

  /* —— 门窗 —— */
  var doorZ = zc + (r() < 0.5 ? -1 : 1) * (w * 0.24);
  door(front, out, doorZ, y0);
  var wy0 = y0 + 2.55;
  for (var f = 0; f < floors - 1; f++){
    var wy = wy0 + f * 2.32;
    var nWin = 2 + (w > 6 ? 1 : 0);
    for (var k2 = 0; k2 < nWin; k2++){
      var wz = z0 + w * (0.22 + 0.56 * k2 / Math.max(1, nWin - 1));
      windowAt(front, out, wz, wy, r() < 0.5);
    }
  }
  /* 底层小窗 */
  windowAt(front, out, doorZ > zc ? zc - w * 0.29 : zc + w * 0.29, y0 + 1.58, r() < 0.42);
  if (w > 5.8) windowAt(front, out, doorZ, y0 + 1.58, r() < 0.3);

  /* —— 木挑台 —— */
  if (balcony){
    var bz = zc;
    put(front + out * 0.36, y0 + 2.42, bz, 0.82, 0.14, w * 0.72, jit(C.wood, 0.07));
    for (var bp = 0; bp < 8; bp++){
      var pz = bz - w * 0.32 + bp * (w * 0.64 / 7);
      put(front + out * 0.72, y0 + 2.72, pz, 0.12, 0.5, 0.1, jit(C.wood, 0.07));
    }
    put(front + out * 0.72, y0 + 2.98, bz, 0.14, 0.1, w * 0.68, jit(C.wood, 0.07));
  }

  /* —— 屋顶 —— */
  var eaveY = yTop + 0.08;
  var rise = 1.05 + (w > 6 ? 0.25 : 0) + r() * 0.25;
  var spanX = dep + 1.05;
  var spanZ = w + 0.95;
  buildRoof(xc, zc, spanX, spanZ, eaveY, rise, seed, r, out);

  /* —— 马头墙 —— */
  if (gable){
    for (var gs = -1; gs <= 1; gs += 2){
      var gz = zc + gs * (spanZ / 2 + 0.02);
      var steps = 5;
      var gx0 = xc - spanX / 2;
      var stepW = spanX / steps;
      for (var gi = 0; gi < steps; gi++){
        var gx = gx0 + (gi + 0.5) * stepW;
        var dd = Math.abs(gx - xc) / (spanX / 2);
        var top = eaveY + rise + 0.18 + (1 - dd) * 0.78;
        put(gx, (y0 + top) / 2, gz, stepW * 0.99, top - y0, 0.3, jit(C.wall, 0.035));
        put(gx, top + 0.08, gz, stepW * 1.04, 0.16, 0.4, jit(C.tileD, 0.08));
        put(gx, top + 0.2, gz, stepW * 0.2, 0.12, 0.34, jit(C.tileD, 0.1));
      }
    }
  }

  /* —— 檐下灯笼 —— */
  var lz = zc - w * 0.3;
  var lx = front + out * 0.55;
  var ly = eaveY - 0.62;
  put(lx, ly + 0.42, lz, 0.045, 0.55, 0.045, 0x3a2a22);
  putG(lx, ly, lz, 0.28, 0.34, 0.28, C.lantern);
  put(lx, ly - 0.2, lz, 0.08, 0.1, 0.08, 0x8a3a32);
  if (glowSpritePool.length < 90) addGlowSprite(lx, ly, lz, 1.5, 0.5);

  /* 檐下木枋 */
  for (var bz2 = z0 + 0.4; bz2 < z1; bz2 += 1.1){
    put(front + out * 0.16, eaveY - 0.2, bz2, 0.5, 0.16, 0.14, jit(C.wood, 0.06));
  }
}

function door(front, out, z, y0){
  var x = front + out * 0.05;
  put(x, y0 + 0.98, z, 0.26, 1.96, 1.0, jit(C.woodD, 0.05));
  put(x + out * 0.12, y0 + 0.92, z - 0.24, 0.08, 1.6, 0.34, jit(C.wood, 0.05));
  put(x + out * 0.12, y0 + 0.92, z + 0.24, 0.08, 1.6, 0.34, jit(C.wood, 0.05));
  put(x + out * 0.02, y0 + 2.02, z, 0.34, 0.16, 1.3, jit(C.stoneL, 0.05));
  put(front + out * 0.42, y0 - 0.03, z, 0.8, 0.18, 1.25, jit(C.stoneL, 0.06));
}

function windowAt(front, out, z, y, warm){
  var x = front + out * 0.03;
  put(x, y, z, 0.2, 0.86, 0.78, 0x2c3335);
  var i;
  for (i = -1; i <= 1; i++){
    put(x + out * 0.07, y, z + i * 0.21, 0.1, 0.8, 0.05, jit(C.woodL, 0.05));
  }
  for (i = -1; i <= 1; i++){
    put(x + out * 0.07, y + i * 0.22, z, 0.1, 0.05, 0.74, jit(C.woodL, 0.05));
  }
  if (warm) putG(x + out * 0.1, y, z, 0.07, 0.52, 0.52, C.warm);
  put(x + out * 0.04, y - 0.5, z, 0.26, 0.1, 0.94, jit(C.stoneL, 0.06));
}

function buildRoof(xc, zc, spanX, spanZ, eaveY, rise, seed, r, out){
  var hx = spanX / 2;
  var ux = 0.3, uz = 0.3;
  var nx = Math.max(3, Math.round(spanX / ux));
  var nz = Math.max(3, Math.round(spanZ / uz));
  var ix, iz, lx, z, d, y;
  for (ix = 0; ix < nx; ix++){
    lx = -hx + (ix + 0.5) * spanX / nx;
    d = Math.min(1, Math.abs(lx) / hx);
    y = eaveY + rise * (1 - Math.pow(d, 0.82));
    for (iz = 0; iz < nz; iz++){
      z = zc - spanZ / 2 + (iz + 0.5) * spanZ / nz;
      var tone = (iz % 5 === 0) ? C.tileD : ((iz % 5 === 1) ? C.tileL : C.tile);
      put(xc + lx, y, z, spanX / nx * 1.04, 0.15, spanZ / nz * 1.04, jit(tone, 0.08));
    }
  }
  /* 屋脊 */
  for (iz = 0; iz < nz; iz++){
    z = zc - spanZ / 2 + (iz + 0.5) * spanZ / nz;
    put(xc, eaveY + rise + 0.11, z, 0.34, 0.17, spanZ / nz * 1.02, jit(C.tileD, 0.07));
  }
  put(xc, eaveY + rise + 0.34, zc - spanZ / 2 - 0.04, 0.3, 0.34, 0.24, jit(C.tileD, 0.06));
  put(xc, eaveY + rise + 0.34, zc + spanZ / 2 + 0.04, 0.3, 0.34, 0.24, jit(C.tileD, 0.06));

  /* 临河檐口：瓦当 + 起翘 */
  var ex = xc + out * (hx + 0.03);
  for (iz = 0; iz < nz; iz++){
    z = zc - spanZ / 2 + (iz + 0.5) * spanZ / nz;
    put(ex, eaveY - 0.04, z, 0.18, 0.24, spanZ / nz * 1.02, jit(C.tileD, 0.06));
    if (iz % 2 === 0){
      put(ex + out * 0.09, eaveY + 0.12, z, 0.1, 0.12, 0.11, jit(0x6f777c, 0.08));
    }
  }
  for (var ce = -1; ce <= 1; ce += 2){
    put(ex + out * 0.06, eaveY + 0.18, zc + ce * (spanZ / 2 + 0.06), 0.24, 0.12, 0.2, jit(C.tileD, 0.05));
    put(ex + out * 0.16, eaveY + 0.34, zc + ce * (spanZ / 2 + 0.18), 0.18, 0.12, 0.18, jit(C.tileD, 0.05));
  }
}

function buildBackHouse(side, zc, w, floors, seed){
  var r = rng(seed + 101);
  var front = side * (FRONT + 5.6);
  var dep = 4.4;
  var xc = side * (FRONT + 5.6 + dep / 2);
  var y0 = BANK + 0.4;
  var bodyH = floors * 2.4;
  put(xc, y0 + bodyH / 2, zc, dep, bodyH, w, jit(C.wall, 0.05));
  put(xc, y0 + bodyH / 2, zc, dep * 0.9, bodyH * 0.96, w * 0.9, jit(0x8a887f, 0.06));
  buildRoof(xc, zc, dep + 0.8, w + 0.9, y0 + bodyH + 0.05, 0.95, seed, r, -side);
}

function buildBridge(zcIn){
  var zc = zcIn, WZ = 1.35;
  var half = FRONT + 0.35;
  var N = 40;
  function deck(u){ return BANK + 0.08 + Math.sin(PI * u) * 4.35; }
  var i, u, x, y;

  /* 桥面 */
  for (i = 0; i <= N; i++){
    u = i / N;
    x = -half + 2 * half * u;
    y = deck(u);
    put(x, y, zc, 0.42, 0.3, WZ * 2, jit(C.stoneL, 0.07));
  }
  /* 石阶（桥两端） */
  for (i = 0; i < 3; i++){
    put(-half - 0.12 - i * 0.34, BANK - 0.04 - i * 0.1, zc, 0.4, 0.22, WZ * 2, jit(C.stoneL, 0.06));
    put(half + 0.12 + i * 0.34, BANK - 0.04 - i * 0.1, zc, 0.4, 0.22, WZ * 2, jit(C.stoneL, 0.06));
  }

  /* 两面拱券与拱肩 */
  for (var fs = -1; fs <= 1; fs += 2){
    var fz = zc + fs * (WZ + 0.16);
    var M = 28;
    for (i = 0; i <= M; i++){
      var th = PI * (i / M);
      var ax = -EDGE * 0.97 * Math.cos(th);
      var ay = 0.12 + 4.05 * Math.sin(th);
      put(ax, ay, fz, 0.5, 0.55, 0.34, jit(C.stoneL, 0.06));
    }
    for (x = -EDGE; x <= EDGE; x += 0.56){
      u = (x + half) / (2 * half);
      var top = deck(u) - 0.22;
      var q = Math.max(0, 1 - Math.pow(x / (EDGE * 0.97), 2));
      var bot = 0.12 + 4.05 * Math.sqrt(q) + 0.26;
      for (y = bot; y < top; y += 0.42){
        put(x, y, fz, 0.55, 0.4, 0.3, jit(C.stone2, 0.10));
      }
    }
  }

  /* 栏板 */
  for (var zs = -1; zs <= 1; zs += 2){
    var zz = zc + zs * WZ;
    for (i = 0; i <= 26; i++){
      u = i / 26;
      x = -half + 2 * half * u;
      y = deck(u);
      if (i % 2 === 0) put(x, y + 0.46, zz, 0.16, 0.62, 0.16, jit(C.stoneL, 0.06));
      put(x, y + 0.78, zz, 0.56, 0.13, 0.14, jit(C.stoneL, 0.06));
    }
  }
}

function buildWillow(x, z, seed, scale){
  var r = rng(seed);
  var baseY = BANK + 0.06;
  var hgt = (2.5 + r() * 1.1) * scale;
  var lean = (r() - 0.5) * 0.35;
  var i;

  for (i = 0; i < 7; i++){
    var t = i / 6;
    put(x + lean * t * 1.3, baseY + t * hgt, z + Math.sin(t * 2.2) * 0.12,
      0.24 - t * 0.08, hgt / 6 * 1.06, 0.24 - t * 0.08, jit(0x53433a, 0.12));
  }

  var tips = [];
  var nb = 5;
  for (var b = 0; b < nb; b++){
    var ang = -1.0 + b * 0.5 + (r() - 0.5) * 0.2;
    var bx = x + Math.sin(ang) * (1.05 * scale);
    var bz = z + Math.cos(ang) * (0.95 * scale);
    var by = baseY + hgt + 0.2 + r() * 0.42;
    put((x + bx) / 2, by - 0.16, (z + bz) / 2, 0.8 * scale, 0.12, 0.14, jit(0x51433a, 0.08), ang);
    tips.push([bx, by, bz]);
  }

  /* 静态叶团（进倒影） */
  for (var q = 0; q < tips.length; q++){
    for (var k = 0; k < 4; k++){
      var tx = tips[q][0] + (r() - 0.5) * 1.7;
      var ty = tips[q][1] - r() * 0.6;
      var tz = tips[q][2] + (r() - 0.5) * 1.7;
      put(tx, ty, tz, 0.22, 0.16, 0.22, jit(r() < 0.5 ? C.leaf : C.leaf2, 0.11));
    }
  }

  /* 动态柳丝 */
  for (var q2 = 0; q2 < tips.length; q2++){
    var tip = tips[q2];
    for (var s2 = 0; s2 < 22; s2++){
      if (!CTX) break;
      CTX.fronds.push({
        ax: tip[0] + (r() - 0.5) * 2.0,
        ay: tip[1] + (r() - 0.4) * 0.35,
        az: tip[2] + (r() - 0.5) * 2.0,
        len: (0.8 + r() * 1.5) * scale,
        phase: r() * 6.28,
        lean: (r() - 0.5) * 0.28,
        col: jit(r() < 0.5 ? C.leaf : (r() < 0.5 ? C.leaf2 : C.leaf3), 0.12)
      });
    }
  }
}

function buildChunkFronds(ctx){
  var list = ctx.fronds, n = list.length;
  if (!n) return;
  var m = new THREE.InstancedMesh(BOX, MAT_LIT, n);
  m.count = n;
  m.frustumCulled = false;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (var i = 0; i < n; i++){
    m.setColorAt(i, _col.setHex(list[i].col || C.leaf));
  }
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  ctx.parent.add(m);
  ctx.frondMesh = m;
}

var glowSpritePool = [];
var glowTex = null;
function addGlowSprite(x, y, z, size, op){
  if (!glowTex || !CTX) return;
  var m = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffcaa0, transparent: true, opacity: op,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  var sp = new THREE.Sprite(m);
  sp.position.set(x, y, z);
  sp.scale.set(size, size, 1);
  sp.renderOrder = 4;
  CTX.parent.add(sp);
  glowSpritePool.push({ s: sp, base: op, ph: Math.random() * 6.28 });
}

function buildBoat(){
  boat = new THREE.Group();
  boat.position.set(BOAT_X, 0.0, BOAT_Z);
  boat.rotation.y = PI;                 /* 船头朝 -z，向雾里行进 */
  scene.add(boat);

  var mLit = new THREE.MeshLambertMaterial({ color: 0xffffff });
  var bLit = batchIn(boat, mLit, 900);
  var bGlow = batchIn(boat, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 60);

  var z, i, wdt;
  /* 船身 */
  for (z = -1.55; z <= 1.55; z += 0.26){
    var t = Math.abs(z) / 1.55;
    wdt = 0.92 * (1 - 0.52 * t * t);
    bLit.add(0, 0.16, z, wdt, 0.2, 0.28, jit(0x4c3a2c, 0.08));
    bLit.add(0, 0.34, z, wdt * 0.98, 0.18, 0.28, jit(0x5a4534, 0.08));
    bLit.add(-wdt / 2 + 0.03, 0.48, z, 0.08, 0.2, 0.28, jit(0x6a5138, 0.06));
    bLit.add(wdt / 2 - 0.03, 0.48, z, 0.08, 0.2, 0.28, jit(0x6a5138, 0.06));
  }
  /* 乌篷 */
  for (z = -0.45; z <= 0.95; z += 0.22){
    var u = (z + 0.45) / 1.4;
    var arc = Math.sin(PI * u) * 0.44;
    for (i = -2; i <= 2; i++){
      bLit.add(i * 0.17, 0.6 + arc * (1 - Math.abs(i) * 0.22), z,
        0.2, 0.1, 0.22, jit(0x22282a, 0.09));
    }
    bLit.add(0, 0.6 + arc + 0.08, z, 0.74, 0.06, 0.22, jit(0x1b2022, 0.08));
  }
  /* 船头灯 */
  bGlow.add(0.05, 0.66, 1.28, 0.14, 0.16, 0.14, C.lantern);
  bLit.add(0.05, 0.9, 1.28, 0.03, 0.3, 0.03, 0x2a211a);
  /* 船尾小木台 */
  bLit.add(-0.2, 0.5, -1.42, 0.62, 0.07, 0.36, jit(0x5a4534, 0.06));
  bLit.done();
  bGlow.done();

  /* —— 船夫（可动）：斗笠 + 蓑衣 —— */
  rower = new THREE.Group();
  rower.position.set(-0.16, 0.56, -1.02);
  rower.visible = (P.view !== "first");
  boat.add(rower);
  var mSkin = new THREE.MeshLambertMaterial({ color: 0xb08a6a });
  var mCloth = new THREE.MeshLambertMaterial({ color: 0x39434b });
  var mCape = new THREE.MeshLambertMaterial({ color: 0x7d6a45 });
  var mHat = new THREE.MeshLambertMaterial({ color: 0x9a8055 });

  var torso = new THREE.Mesh(BOX, mCloth);
  torso.scale.set(0.27, 0.52, 0.22);
  torso.position.set(0, 0.24, 0);
  rower.add(torso);

  var cape = new THREE.Mesh(BOX, mCape);
  cape.scale.set(0.36, 0.4, 0.1);
  cape.position.set(0, 0.22, -0.14);
  rower.add(cape);

  var head = new THREE.Mesh(BOX, mSkin);
  head.scale.set(0.19, 0.19, 0.19);
  head.position.set(0, 0.58, 0.01);
  rower.add(head);

  var brim = new THREE.Mesh(BOX, mHat);
  brim.scale.set(0.48, 0.06, 0.48);
  brim.position.set(0, 0.70, 0.01);
  rower.add(brim);

  var hatTop = new THREE.Mesh(BOX, mHat);
  hatTop.scale.set(0.24, 0.1, 0.24);
  hatTop.position.set(0, 0.62, 0.01);
  rower.add(hatTop);

  /* —— 橹：挂在船上而不是船夫身上，第一人称隐藏船夫时橹还在 —— */
  oarPivot = new THREE.Group();
  oarPivot.position.set(-0.16, 0.90, -0.92);
  boat.add(oarPivot);

  var oarMat = new THREE.MeshLambertMaterial({ color: 0x4a3a2a });
  var oar = new THREE.Mesh(BOX, oarMat);
  oar.scale.set(0.055, 0.055, 3.0);
  oar.position.set(0, -0.06, -1.4);
  oarPivot.add(oar);

  var blade = new THREE.Mesh(BOX, new THREE.MeshLambertMaterial({ color: 0x3e3126 }));
  blade.scale.set(0.16, 0.03, 0.55);
  blade.position.set(0, -0.06, -2.72);
  oarPivot.add(blade);

  var grip = new THREE.Mesh(BOX, mSkin);
  grip.scale.set(0.34, 0.07, 0.07);
  grip.position.set(0, 0, 0.02);
  oarPivot.add(grip);

  oarPivot.rotation.x = -0.28;
}

function buildPagoda(zcIn){
  var x = 20.2, z = zcIn, seed = 5;
  var r = rng(seed);
  var baseY = BANK;
  var y = baseY;
  putN(x, y + 0.9, z, 3.4, 1.8, 3.4, jit(0x8f958d, 0.05));
  for (var t = 0; t < 5; t++){
    var sc = 2.6 - t * 0.38;
    var h = 1.15 - t * 0.08;
    putN(x, y + 1.8 + t * 1.55 + h / 2, z, sc * 0.62, h, sc * 0.62, jit(C.wall, 0.05));
    putN(x, y + 2.3 + t * 1.55, z, sc * 1.5, 0.16, sc * 1.5, jit(C.tileD, 0.06));
    for (var cr = -1; cr <= 1; cr += 2){
      putN(x + cr * sc * 0.72, y + 2.46 + t * 1.55, z, 0.2, 0.16, 0.2, jit(C.tileD, 0.06));
      putN(x, y + 2.46 + t * 1.55, z + cr * sc * 0.72, 0.2, 0.16, 0.2, jit(C.tileD, 0.06));
    }
    if (r() < 0.7) putG(x, y + 1.9 + t * 1.55, z, 0.1, 0.2, 0.12, 0xe2bb83);
  }
  putN(x, y + 9.6, z, 0.16, 1.2, 0.16, 0x3a3f42);
}

function buildFarHills(){
  var layers = [
    { z: -78, h: 15, col: 0x8d9d9c, w: 11 },
    { z: -94, h: 19, col: 0x99a8a5, w: 13 },
    { z: -112, h: 24, col: 0xa4b1ac, w: 16 }
  ];
  for (var l = 0; l < layers.length; l++){
    var L = layers[l];
    var r = rng(l * 31 + 7);
    for (var i = 0; i < 15; i++){
      var x = -95 + i * 13.5 + (r() - 0.5) * 4;
      var hh = L.h * (0.55 + r() * 0.6);
      putN(x, hh * 0.5 - 1, L.z, L.w, hh, 7, jit(L.col, 0.045));
      putN(x + (r() - 0.5) * 6, hh * 0.5 - 1 + hh * 0.42, L.z - 2,
        L.w * 0.55, hh * 0.5, 6, jit(L.col, 0.05));
    }
  }
}

function buildChunkVillage(id){
  var r = rng(id * 3571 + 91);
  var side, i, b;
  /* 1 号段中间留空给石桥 */
  var slots = (id === 1) ? [-9.2, 9.2] : [-8.4, 0.1, 8.6];

  for (side = -1; side <= 1; side += 2){
    for (i = 0; i < slots.length; i++){
      var w = 4.9 + r() * 1.4;
      var dep = 4.6 + r() * 0.9;
      var floors = r() < 0.3 ? 3 : 2;
      var zc = slots[i] + (r() - 0.5) * 1.4;
      buildHouse(side, zc, w, dep, floors,
        id * 173 + i * 37 + (side > 0 ? 911 : 0),
        r() < 0.55, r() < 0.5);
    }
    /* 后排屋脊 */
    for (b = 0; b < 2; b++){
      buildBackHouse(side, -6.4 + b * 12.8 + (r() - 0.5) * 2.0,
        6.0 + r() * 1.6, 2 + ((b + id) % 2), id * 59 + b * 13 + (side > 0 ? 401 : 0));
    }
    /* 柳树：一岸一到两株 */
    var nw = (id % 2 === 0) ? 2 : 1;
    for (i = 0; i < nw; i++){
      buildWillow(side * 6.95, -CHUNK / 2 + 4.5 + r() * (CHUNK - 9), id * 71 + i * 23 + (side > 0 ? 131 : 0), 0.92 + r() * 0.22);
    }
  }

  /* 远景屋脊压住天际线 */
  for (i = 0; i < 5; i++){
    var bs = i % 2 ? 1 : -1;
    var bx = bs * (13 + r() * 9);
    var bz = -CHUNK / 2 + r() * CHUNK;
    var bw = 4 + r() * 3;
    var bh = 3 + r() * 2.4;
    putN(bx, BANK + bh / 2, bz, 3.4, bh, bw, jit(0x8d8a80, 0.06));
    putN(bx, BANK + bh + 0.5, bz, 4.4, 1.2, bw + 0.8, jit(C.tileD, 0.06));
  }

  if (id === 1) buildBridge(0.1);
  if (id === 3) buildPagoda(-3.0);
}

/* 建一段世界：局部坐标 z ∈ [-CHUNK/2, CHUNK/2] */
function buildChunk(id){
  var g = new THREE.Group();
  g.position.z = -id * CHUNK;
  scene.add(g);

  var ctx = makeBatches(g, 17000, 1200);
  ctx.id = id;
  chunks.push(ctx);

  CTX = ctx;
  buildChunkGround(id);
  buildChunkVillage(id);
  buildChunkFronds(ctx);
  closeBatches(ctx);
  CTX = null;
}

function buildChunks(){
  for (var i = 0; i < NCHUNK; i++) buildChunk(i);
}

/* ---------- 8) 水面 / 雾 / 雨 ---------- */
function buildWater(){
  waterTex = waterTexture();
  waterTex.repeat.set(2, 30);
  var mat = new THREE.MeshLambertMaterial({
    map: waterTex, color: 0x7d958f, transparent: true, opacity: 0.66,
    depthWrite: false, fog: true
  });
  water = new THREE.Mesh(new THREE.PlaneGeometry(EDGE * 2 + 0.3, 260), mat);
  water.rotation.x = -PI / 2;
  water.position.set(0, 0.02, -50);
  water.renderOrder = 1;
  scene.add(water);

  var st = waterTexture();
  st.repeat.set(2, 30);
  sparkle = new THREE.Mesh(
    new THREE.PlaneGeometry(EDGE * 2, 260),
    new THREE.MeshBasicMaterial({
      map: st, color: 0xdfe9e6, transparent: true, opacity: 0.09,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: true
    })
  );
  sparkle.rotation.x = -PI / 2;
  sparkle.position.set(0, 0.035, -50);
  sparkle.renderOrder = 3;
  scene.add(sparkle);
}

function buildRings(){
  ringTex = ringTexture();
  for (var i = 0; i < 42; i++){
    var m = new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, opacity: 0, depthWrite: false,
      color: 0xdfeae6, side: THREE.DoubleSide
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    mesh.rotation.x = -PI / 2;
    mesh.position.set(0, 0.04, 0);
    mesh.renderOrder = 2;
    scene.add(mesh);
    rings.push({ m: mesh, mat: m, age: Math.random() * 2.2, life: 1.6 + Math.random() * 1.2, x: 0, z: 0, ok: false });
  }
}
function respawnRing(r){
  r.x = (Math.random() * 2 - 1) * (EDGE - 0.3);
  r.z = CAM_Z - 46 + Math.random() * 44;
  r.age = 0;
  r.life = 1.3 + Math.random() * 1.3;
  r.m.position.set(r.x, 0.045, r.z);
  r.ok = true;
}
function updateRings(dt){
  for (var i = 0; i < rings.length; i++){
    var r = rings[i];
    r.age += dt;
    r.z += scrollSpeed * dt;
    r.m.position.z = r.z;
    if (!r.ok || r.age > r.life || r.z > CAM_Z + 2) respawnRing(r);
    var t = clamp(r.age / r.life, 0, 1);
    var sc = 0.16 + t * 1.15;
    r.m.scale.set(sc, sc, 1);
    r.mat.opacity = (1 - t) * 0.5;
  }
}

/* 船尾尾迹 */
function buildWakes(){
  for (var i = 0; i < 12; i++){
    var m = new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, opacity: 0, depthWrite: false,
      color: 0xe6efec, side: THREE.DoubleSide
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    mesh.rotation.x = -PI / 2;
    mesh.position.set(0, 0.05, 0);
    mesh.renderOrder = 2;
    scene.add(mesh);
    wakes.push({ m: mesh, mat: m, age: 9, life: 1.0 });
  }
}
function spawnWake(){
  var w = null;
  for (var i = 0; i < wakes.length; i++){
    if (wakes[i].age >= wakes[i].life){ w = wakes[i]; break; }
  }
  if (!w) return;
  w.age = 0;
  w.life = 1.5 + Math.random() * 0.5;
  w.m.position.set(
    boat.position.x + (Math.random() - 0.5) * 0.30,
    0.05,
    boat.position.z + 1.72 + Math.random() * 0.25
  );
}
function updateWakes(dt){
  wakeT -= dt;
  if (wakeT <= 0 && boat){ wakeT = 0.40; spawnWake(); }
  for (var i = 0; i < wakes.length; i++){
    var w = wakes[i];
    if (w.age >= w.life){ w.mat.opacity = 0; continue; }
    w.age += dt;
    var t = clamp(w.age / w.life, 0, 1);
    var sc = 0.26 + t * 1.15;
    w.m.scale.set(sc, sc, 1);
    w.m.position.z += scrollSpeed * dt;
    w.mat.opacity = 0.34 * (1 - t);
  }
}

function buildMist(){
  var tx1 = mistTexture(11), tx2 = mistTexture(29);
  var defs = [
    { z: -15, y: 5.4, w: 86, h: 20, o: 0.30, t: tx1, sp: 0.10 },
    { z: -26, y: 6.4, w: 96, h: 22, o: 0.26, t: tx2, sp: -0.07 },
    { z: -38, y: 7.0, w: 104, h: 24, o: 0.30, t: tx1, sp: 0.05 },
    { z: -52, y: 8.0, w: 110, h: 26, o: 0.34, t: tx2, sp: -0.04 }
  ];
  for (var i = 0; i < defs.length; i++){
    var d = defs[i];
    var mat = new THREE.MeshBasicMaterial({
      map: d.t, color: 0xd8dfdb, transparent: true, opacity: d.o,
      depthWrite: false, fog: true
    });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), mat);
    m.position.set((i % 2 ? -1 : 1) * 4, d.y, d.z);
    m.renderOrder = 5;
    scene.add(m);
    mists.push({ m: m, mat: mat, base: d.o, sp: d.sp, ph: i * 1.7 });
  }
  /* 水面薄雾 */
  var tx3 = mistTexture(53);
  tx3.repeat.set(2, 6);
  var m2 = new THREE.Mesh(
    new THREE.PlaneGeometry(EDGE * 2 + 1, 100),
    new THREE.MeshBasicMaterial({
      map: tx3, color: 0xdde4de, transparent: true, opacity: 0.16,
      depthWrite: false, fog: true
    })
  );
  m2.rotation.x = -PI / 2;
  m2.position.set(0, 0.42, -22);
  m2.renderOrder = 6;
  scene.add(m2);
  mists.push({ m: m2, mat: m2.material, base: 0.16, sp: 0.02, ph: 2.4 });
}

function buildRain(){
  var N = 1100;
  var pos = new Float32Array(N * 6);
  var seed = new Float32Array(N * 6);
  var side = new Float32Array(N * 2);
  var r = rng(777);
  for (var i = 0; i < N; i++){
    var x = (r() - 0.5) * 36;
    var y = r() * 24;
    var z = 18 - r() * 72;
    for (var v = 0; v < 2; v++){
      var k = (i * 2 + v) * 3;
      seed[k] = x; seed[k + 1] = y; seed[k + 2] = z;
      side[i * 2 + v] = v;
    }
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
  g.setAttribute("aSide", new THREE.BufferAttribute(side, 1));

  var mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uH: { value: 24 }, uOp: { value: 0.52 } },
    vertexShader: [
      "uniform float uTime; uniform float uH;",
      "attribute vec3 aSeed; attribute float aSide;",
      "varying float vA;",
      "void main(){",
      "  float sp = 10.0 + fract(aSeed.x*7.31 + aSeed.z*3.17)*8.0;",
      "  float y = mod(aSeed.y - uTime*sp, uH);",
      "  float len = 0.28 + sp*0.026;",
      "  vec3 p = vec3(aSeed.x + y*0.055, y, aSeed.z);",
      "  p.y -= aSide*len;",
      "  p.x += aSide*0.015;",
      "  vA = 0.5 - aSide*0.22;",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);",
      "}"
    ].join("\n"),
    fragmentShader: [
      "varying float vA; uniform float uOp;",
      "void main(){",
      "  gl_FragColor = vec4(vec3(0.84,0.90,0.92), vA*uOp);",
      "}"
    ].join("\n"),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  rain = new THREE.LineSegments(g, mat);
  rain.frustumCulled = false;
  rain.renderOrder = 7;
  scene.add(rain);
}

function buildBirds(){
  var mat = new THREE.MeshLambertMaterial({ color: 0x39414a });
  for (var i = 0; i < 6; i++){
    var g = new THREE.Group();
    for (var s = -1; s <= 1; s += 2){
      var w = new THREE.Mesh(BOX, mat);
      w.scale.set(0.42, 0.035, 0.07);
      w.position.x = s * 0.2;
      w.rotation.z = s * 0.3;
      g.add(w);
      g.userData["w" + (s > 0 ? "R" : "L")] = w;
    }
    g.position.set(-16 + Math.random() * 34, 12 + Math.random() * 7, -24 - Math.random() * 26);
    g.scale.setScalar(0.8 + Math.random() * 0.6);
    scene.add(g);
    birds.push({ g: g, x0: g.position.x, z: g.position.z, y: g.position.y, ph: Math.random() * 6.28, sp: 0.35 + Math.random() * 0.3 });
  }
}

/* ---------- 9) 歌词（悬浮在空中） ---------- */
var lyricGroup = null, lyricMirror = null, lyricMeta = null;
var ghosts = [];
var INK = 0x232a2c;
var UNSUNG = 0x8a9698;
var lyricPlane = null;

function lyricLayout(n){
  var dist = lyricViewDist();
  var halfW = dist * Math.tan(camera.fov * PI / 360) * aspect;
  var avail = halfW * 2 * 0.78;
  var maxRow = aspect >= 1.25 ? 12 : (aspect >= 0.92 ? 9 : 6);
  var rows = Math.max(1, Math.ceil(n / maxRow));
  var perRow = Math.ceil(n / rows);
  var k = dist / 8.7;                      /* 字号随距离放大，屏幕占比不变 */
  var cs = Math.min(0.88 * k, avail / Math.max(1, Math.min(n, perRow)) / 1.02);
  cs = Math.max(0.30 * k, cs);
  return { rows: rows, perRow: perRow, cs: cs };
}

function clearLyric(){
  if (lyricGroup){
    scene.remove(lyricGroup);
    disposeGroup(lyricGroup);
    lyricGroup = null;
  }
  if (lyricMirror){
    scene.remove(lyricMirror);
    disposeGroup(lyricMirror);
    lyricMirror = null;
  }
  lyricMeta = null;
  for (var i = 0; i < ghosts.length; i++){
    scene.remove(ghosts[i].g); disposeGroup(ghosts[i].g);
    if (ghosts[i].gm){ scene.remove(ghosts[i].gm); disposeGroup(ghosts[i].gm); }
  }
  ghosts.length = 0;
}

function disposeGroup(g){
  if (!g) return;
  g.traverse(function(o){
    if (o.isMesh || o.isSprite){
      var m = o.material;
      if (m){
        if (m.map) { try { m.map.dispose(); } catch(e){} }
        try { m.dispose(); } catch(e){}
      }
    }
  });
}

function snapOpacity(g){
  if (!g) return;
  g.traverse(function(o){
    if ((o.isMesh || o.isSprite) && o.material){
      if (!o.material.userData) o.material.userData = {};
      o.material.userData.op = o.material.opacity;
    }
  });
}

function retireLyric(){
  if (!lyricGroup) return;
  var g = lyricGroup, gm = lyricMirror;
  lyricGroup = null; lyricMirror = null; lyricMeta = null;
  scene.remove(g); if (gm) scene.remove(gm);
  snapOpacity(g);
  snapOpacity(gm);
  ghosts.push({ g: g, gm: gm, t0: AT });
}

function buildLyric(){
  if (!renderer || !scene) return;
  var line = (S.idx >= 0 && S.lines && S.lines[S.idx]) ? S.lines[S.idx] : null;
  if (line && lyricMeta && lyricMeta.line === line) return;

  if (lyricGroup) retireLyric();
  if (!line) return;

  var chars = line.chars || [];
  var n = chars.length;
  if (!n) return;

  var L = lyricLayout(n);
  var rows = L.rows, perRow = L.perRow, cs = L.cs;
  var rowGap = cs * 1.15;

  if (!lyricPlane) lyricPlane = new THREE.PlaneGeometry(1, 1);

  var LZ = BOAT_Z - LYRIC_AHEAD;
  var g = new THREE.Group();
  var gm = new THREE.Group();
  g.position.set(0, LYRIC_H, LZ);
  gm.position.set(0, -LYRIC_H, LZ);
  gm.scale.set(1, -1, 1);
  scene.add(g); scene.add(gm);
  gm.renderOrder = 8;

  var totalW = Math.min(n, perRow) * cs * 1.02;
  var totalH = (rows - 1) * rowGap;
  var items = [];

  for (var i = 0; i < n; i++){
    var ch = chars[i];
    if (ch == null) ch = "";
    var isSpace = (String(ch).trim() === "");
    var row = Math.floor(i / perRow);
    var col = i - row * perRow;
    var rowN = Math.min(perRow, n - row * perRow);
    var x = (col - (rowN - 1) / 2) * cs * 1.02;
    var y = -row * rowGap + totalH * 0.5;

    if (isSpace) { items.push(null); continue; }

    var tex = glyphTexture(String(ch));
    var mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, depthTest: false,
      color: UNSUNG, opacity: 0.44, fog: false, toneMapped: false
    });
    var mesh = new THREE.Mesh(lyricPlane, mat);
    mesh.position.set(x, y, Math.sin(i * 0.7) * 0.05);
    mesh.scale.set(cs, cs, 1);
    mesh.renderOrder = 9;
    g.add(mesh);

    var mMat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, depthTest: true,
      color: 0xd6e0da, opacity: 0.14, fog: false, toneMapped: false
    });
    var mMesh = new THREE.Mesh(lyricPlane, mMat);
    mMesh.position.set(x, y, Math.sin(i * 0.7) * 0.05);
    mMesh.scale.set(cs, cs, 1);
    mMesh.renderOrder = 8;
    gm.add(mMesh);

    var halo = null;
    if (glowTex){
      var hm = new THREE.SpriteMaterial({
        map: glowTex, color: 0xf6e6c6, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false
      });
      halo = new THREE.Sprite(hm);
      halo.scale.set(cs * 2.1, cs * 1.7, 1);
      halo.position.set(x, y, -0.06);
      halo.renderOrder = 8;
      g.add(halo);
    }

    items.push({
      el: mesh, mat: mat, mEl: mMesh, mMat: mMat,
      halo: halo, hMat: halo ? halo.material : null,
      x: x, y: y, z: Math.sin(i * 0.7) * 0.05,
      time: fin(line.times[i], line.t),
      on: false, hitAt: -9
    });
  }

  /* 进度底线 */
  var barW = totalW + cs * 0.6;
  var barY = -(totalH * 0.5 + cs * 0.92);
  var barBaseMat = new THREE.MeshBasicMaterial({ color: 0xe8ece5, transparent: true, opacity: 0.20, depthWrite: false, depthTest: false, toneMapped: false, fog: false });
  var barBase = new THREE.Mesh(lyricPlane, barBaseMat);
  barBase.scale.set(barW, 0.016, 1);
  barBase.position.set(0, barY, 0.02);
  barBase.renderOrder = 9;
  g.add(barBase);

  var barFillMat = new THREE.MeshBasicMaterial({ color: accentHex(), transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, toneMapped: false, fog: false });
  var barFill = new THREE.Mesh(lyricPlane, barFillMat);
  barFill.scale.set(0.0001, 0.024, 1);
  barFill.position.set(-barW / 2, barY, 0.03);
  barFill.renderOrder = 9;
  g.add(barFill);

  var barM = new THREE.Mesh(lyricPlane, new THREE.MeshBasicMaterial({ color: 0xb9c6c1, transparent: true, opacity: 0.10, depthWrite: false, toneMapped: false, fog: false }));
  barM.scale.set(barW, 0.012, 1);
  barM.position.set(0, barY, 0.02);
  gm.add(barM);

  lyricGroup = g;
  lyricMirror = gm;
  lyricMeta = {
    line: line, chars: items, born: AT, cs: cs, barW: barW, barFill: barFill,
    drift: 0,
    dur: Math.max(0.6, fin(line.dur, 0) || 3.2)
  };

  /* 初始状态：已经唱过的字直接点亮，不做弹出 */
  for (var q = 0; q < items.length; q++){
    var it = items[q];
    if (!it) continue;
    if (S.t >= it.time - 0.01){ it.on = true; it.hitAt = AT - 2; }
    applyCharLook(it, 1);
  }
}

function accentHex(){
  var a = ACCENT;
  return (clamp(Math.round(a[0]), 0, 255) << 16) | (clamp(Math.round(a[1]), 0, 255) << 8) | clamp(Math.round(a[2]), 0, 255);
}

function applyCharLook(it, fade){
  if (!it) return;
  var on = it.on;
  var pop = on ? (1 + 0.32 * Math.exp(-Math.max(0, AT - it.hitAt) * 7)) : 1;
  var cs = lyricMeta ? lyricMeta.cs : 0.6;
  if (it.el) it.el.scale.set(cs * pop, cs * pop, 1);
  it.mat.color.setHex(on ? INK : UNSUNG);
  it.mat.opacity = (on ? 1 : 0.44) * fade;
  if (it.mMat){
    it.mMat.opacity = (on ? 0.20 : 0.08) * fade;
  }
  if (it.hMat){
    it.hMat.opacity = on ? (0.16 + 0.22 * Math.exp(-Math.max(0, AT - it.hitAt) * 5)) * fade : 0;
  }
}

function updateLyric(dt){
  if (!lyricGroup || !lyricMeta) return;
  /* 词在河道里不动，是世界从它身边流过去；长句最多漂近 7.5，免得贴到脸上 */
  if ((lyricMeta.drift || 0) < 7.5){
    var dz = (scrollSpeed || 0) * (dt || 0);
    lyricMeta.drift = (lyricMeta.drift || 0) + dz;
    lyricGroup.position.z += dz;
    lyricMirror.position.z = lyricGroup.position.z;
  }
  var fade = clamp((AT - lyricMeta.born) / 0.45, 0, 1);
  var items = lyricMeta.chars;
  var cs = lyricMeta.cs;
  var i;
  for (i = 0; i < items.length; i++){
    var it = items[i];
    if (!it) continue;
    var on = S.t >= it.time - 0.01;
    if (on && !it.on){ it.on = true; it.hitAt = AT; }
    else if (!on && it.on){ it.on = false; }
    var bob = Math.sin(AT * 1.25 + i * 0.83) * 0.024;
    if (it.el){
      it.el.position.y = it.y + bob;
      it.el.position.z = it.z + Math.sin(AT * 0.7 + i) * 0.03;
      it.el.rotation.z = Math.sin(AT * 0.6 + i * 1.7) * 0.012;
    }
    if (it.mEl){
      it.mEl.position.y = it.y + bob;
      it.mEl.position.z = it.z + Math.sin(AT * 0.7 + i) * 0.03;
    }
    if (it.halo) it.halo.position.y = it.y + bob;
    applyCharLook(it, fade);
  }
  lyricGroup.quaternion.copy(camera.quaternion);
  lyricMirror.quaternion.copy(camera.quaternion);
  var lift = Math.sin(AT * 0.7) * 0.05;
  lyricGroup.position.y = LYRIC_H + lift;
  lyricMirror.position.y = -LYRIC_H - lift;

  /* 进度条 */
  var p = clamp((S.t - (lyricMeta.line.t || 0)) / lyricMeta.dur, 0, 1);
  var bw = lyricMeta.barW * p;
  var fill = lyricMeta.barFill;
  if (fill){
    fill.scale.x = Math.max(0.0001, bw);
    fill.position.x = -lyricMeta.barW / 2 + bw / 2;
    fill.material.opacity = 0.55 * fade;
  }
}

/* 旧句：上浮淡出 */
function updateGhosts(dt){
  var dz = (scrollSpeed || 0) * (dt || 0);
  for (var gi = ghosts.length - 1; gi >= 0; gi--){
    var gh = ghosts[gi];
    var age = AT - gh.t0;
    var f = clamp(1 - age / 0.5, 0, 1);
    if (f <= 0){
      scene.remove(gh.g); disposeGroup(gh.g);
      if (gh.gm){ scene.remove(gh.gm); disposeGroup(gh.gm); }
      ghosts.splice(gi, 1);
      continue;
    }
    /* 旧句留在原地，只淡掉 */
    gh.g.position.z += dz;
    gh.g.quaternion.copy(camera.quaternion);
    if (gh.gm){
      gh.gm.position.z = gh.g.position.z;
      gh.gm.quaternion.copy(camera.quaternion);
    }
    gh.g.traverse(function(o){
      if ((o.isMesh || o.isSprite) && o.material && o.material.userData && o.material.userData.op != null){
        o.material.opacity = o.material.userData.op * f * 0.55;
      }
    });
    if (gh.gm) gh.gm.traverse(function(o){
      if (o.isMesh && o.material && o.material.userData && o.material.userData.op != null){
        o.material.opacity = o.material.userData.op * f * 0.4;
      }
    });
  }
}

/* ---------- 10) HUD（相机空间小字 + 进度） ---------- */
var hudGroup = null, hudMesh = null, hudBarBase = null, hudBarFill = null;
var hudBarW = 0;

function hudTexture(name, artists){
  var c = mkCanvas(1024, 190), g = c.getContext("2d");
  g.clearRect(0, 0, 1024, 190);
  g.fillStyle = "#ffffff";
  g.textAlign = "left";
  g.textBaseline = "middle";
  if (name){
    g.font = '700 62px "SimSun","Songti SC","STSong","Microsoft YaHei",serif';
    g.fillText(name, 4, 66);
  }
  if (artists){
    g.font = '400 34px "SimSun","Songti SC","STSong","Microsoft YaHei",serif';
    g.globalAlpha = 0.72;
    g.fillText(artists, 6, 136);
    g.globalAlpha = 1;
  }
  /* 竖线 */
  g.fillStyle = "#ffffff";
  g.globalAlpha = 0.55;
  g.fillRect(0, 26, 3, 130);
  g.globalAlpha = 1;
  var img = g.getImageData(0, 0, 1024, 190), d = img.data;
  for (var i = 0; i < d.length; i += 4){
    if (d[i + 3] > 40) d[i + 3] = Math.min(255, d[i + 3] + 26);
    else d[i + 3] = 0;
  }
  g.putImageData(img, 0, 0);
  var t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  try { t.colorSpace = THREE.SRGBColorSpace; } catch(e){}
  return t;
}

function setHudText(name, artists){
  if (!hudMesh) return;
  var old = hudMesh.material.map;
  hudMesh.material.map = hudTexture(name || "", artists || "");
  hudMesh.material.needsUpdate = true;
  if (old) { try { old.dispose(); } catch(e){} }
}

function buildHud(){
  hudGroup = new THREE.Group();
  hudGroup.position.set(0, 0, -1);
  camera.add(hudGroup);

  hudMesh = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({
    map: hudTexture("", ""), transparent: true, opacity: 0.62,
    depthTest: false, depthWrite: false, toneMapped: false, fog: false,
    color: 0xe9eee7
  }));
  hudMesh.renderOrder = 30;
  hudGroup.add(hudMesh);

  hudBarBase = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({
    color: 0xe8eee7, transparent: true, opacity: 0.18,
    depthTest: false, depthWrite: false, toneMapped: false, fog: false
  }));
  hudBarBase.renderOrder = 30;
  hudGroup.add(hudBarBase);

  hudBarFill = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({
    color: accentHex(), transparent: true, opacity: 0.85,
    depthTest: false, depthWrite: false, toneMapped: false, fog: false
  }));
  hudBarFill.renderOrder = 31;
  hudGroup.add(hudBarFill);

  updateHudLayout();
}

function updateHudLayout(){
  if (!camera || !hudGroup) return;
  var hh = 2 * Math.tan(camera.fov * PI / 360);
  var hw = hh * aspect;
  var tw = hw * 0.36;
  var th = tw * 190 / 1024;
  if (hudMesh){
    hudMesh.scale.set(tw, th, 1);
    hudMesh.position.set(-hw / 2 + 0.035 + tw / 2, hh / 2 - 0.055 - th / 2, 0);
  }
  hudBarW = hw * 0.44;
  if (hudBarBase){
    hudBarBase.scale.set(hudBarW, 0.0032, 1);
    hudBarBase.position.set(0, -hh / 2 + 0.045, 0);
  }
  if (hudBarFill){
    hudBarFill.scale.set(0.0001, 0.0052, 1);
    hudBarFill.position.set(-hudBarW / 2, -hh / 2 + 0.045, 0.001);
  }
}

function updateHud(){
  if (!hudBarFill) return;
  var p = (S.duration > 0) ? clamp(fin(S.t, 0) / S.duration, 0, 1) : 0;
  var w = Math.max(0.0001, hudBarW * p);
  hudBarFill.scale.x = w;
  hudBarFill.position.x = -hudBarW / 2 + w / 2;
}

/* ---------- 11) 场景初始化 ---------- */
function buildEnvironment(){
  /* 光 */
  scene.add(new THREE.HemisphereLight(0xdde9ea, 0x3c4644, 1.75));
  var key = new THREE.DirectionalLight(0xf6f2e6, 2.45);
  key.position.set(-16, 26, 12);
  scene.add(key);
  var fill = new THREE.DirectionalLight(0xaebfc6, 0.62);
  fill.position.set(14, 9, -12);
  scene.add(fill);
  scene.add(new THREE.AmbientLight(0x8f9c9a, 0.46));
}

function initWorld(){
  if (!window.THREE || !THREE.WebGLRenderer) throw new Error("three unavailable");
  renderer = new THREE.WebGLRenderer({
    canvas: cvEl, antialias: false, alpha: false, powerPreference: "high-performance"
  });
  renderer.setPixelRatio(1);
  renderer.autoClear = true;
  try { renderer.outputColorSpace = THREE.SRGBColorSpace; } catch(e){}
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  GL_OK = true;

  scene = new THREE.Scene();
  try { scene.background = skyTexture(); } catch(e){ scene.background = new THREE.Color(0xbfc9c8); }
  scene.fog = new THREE.FogExp2(0xc7cfca, 0.017);

  camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 320);
  camera.rotation.order = "YXZ";
  camera.position.set(CAM_X, 3.02, CAM_Z);
  camera.lookAt(CAM_X * 0.3, 1.58, -18);
  scene.add(camera);

  glowTex = glowTexture();
  buildEnvironment();
  buildCommon();
  buildChunks();
  buildBackdrop();
  buildBoat();
  buildWater();
  buildRings();
  buildWakes();
  buildMist();
  buildRain();
  buildBirds();
  buildHud();

  setHudText(SONG.name, SONG.artists);
  resize();
  buildLyric();

  lastNow = 0;
  S.frames = 0;
  requestAnimationFrame(frame);
}

function buildBackdrop(){
  var g = new THREE.Group();
  scene.add(g);
  var ctx = makeBatches(g, 3000, 40);
  backdrop = ctx;
  CTX = ctx;
  buildFarHills();
  closeBatches(ctx);
  CTX = null;
}

/* ---------- 12) 动画更新 ---------- */
function updateCamera(dt){
  var d = dt || 0.016;
  var k = RM ? 0.35 : 1;
  var t = AT;
  var ph = strokePh * PI * 2;

  /* 松手后慢慢回正 */
  if (!dragOn && P.recenter){
    var ease = 1 - Math.exp(-d * 2.0);
    lookY += (0 - lookY) * ease;
    lookP += (0 - lookP) * ease;
  }
  lookY = clamp(lookY, -LOOK_Y_MAX, LOOK_Y_MAX);
  lookP = clamp(lookP, LOOK_P_MIN, LOOK_P_MAX);

  if (P.view === "first"){
    /* 船夫眼位：船尾、斗笠下，随划桨轻点 */
    var bx = boat ? boat.position.x : BOAT_X;
    var by = boat ? boat.position.y : 0.02;
    camera.position.set(
      bx + 0.16,
      by + 1.51 + Math.sin(ph) * 0.010 * k,
      BOAT_Z + 1.02
    );
    camera.rotation.set(
      0.035 + lookP + Math.sin(ph) * 0.005 * k,
      lookY + Math.sin(t * 0.05) * 0.012 * k,
      -0.010 + Math.sin(ph * 0.5) * 0.004 * k + lookY * 0.02,
      "YXZ"
    );
  } else {
    camera.position.set(
      CAM_X + Math.sin(t * 0.085) * 0.40 * k,
      3.02 + Math.sin(t * 0.062) * 0.11 * k + beatPulse * 0.025,
      CAM_Z + Math.sin(t * 0.045) * 0.30 * k
    );
    camera.rotation.set(
      -0.048 + lookP + Math.sin(t * 0.043) * 0.012 * k,
      0.010 + lookY + Math.sin(t * 0.05) * 0.020 * k,
      Math.sin(t * 0.037) * 0.006 * k + lookY * 0.035,
      "YXZ"
    );
  }
  camera.updateMatrixWorld();
}

/* 歌词到当前镜头的实际距离：第一人称要重排字号 */
function lyricViewDist(){
  var cz, cy;
  if (P.view === "first"){ cz = BOAT_Z + 1.02; cy = 1.51; }
  else { cz = CAM_Z; cy = 3.02; }
  var dz = cz - (BOAT_Z - LYRIC_AHEAD);
  var dy = LYRIC_H - cy;
  return Math.sqrt(dz * dz + dy * dy);
}

/* 分块滚动：船不动，世界往后流 */
function updateChunks(dt){
  strokePh += dt * 0.62;
  if (strokePh > 1) strokePh -= 1;
  var surge = 0.5 + 0.5 * Math.cos(strokePh * PI * 2);
  var target = baseSpeed * P.speed * (1 + beatPulse * 0.30) * (S.playing ? 1 : 0.55) * (0.82 + 0.26 * surge);
  scrollSpeed += (target - scrollSpeed) * Math.min(1, dt * 3.2);
  if (!isFinite(scrollSpeed)) scrollSpeed = baseSpeed;
  var d = scrollSpeed * dt;
  scrollZ += d;
  for (var i = 0; i < chunks.length; i++){
    var c = chunks[i];
    c.parent.position.z += d;
    if (c.parent.position.z > CAM_Z + CHUNK / 2 + 0.6) c.parent.position.z -= PERIOD;
  }
}

function updateWillows(){
  var d = _dummy;
  for (var ci = 0; ci < chunks.length; ci++){
    var c = chunks[ci];
    if (!c.frondMesh) continue;
    var list = c.fronds;
    for (var i = 0; i < list.length; i++){
      var f = list[i];
      var a = f.lean + Math.sin(AT * 1.12 + f.phase) * 0.085;
      var dx = Math.sin(a) * f.len * 0.5;
      var dy = -Math.cos(a) * f.len * 0.5;
      d.position.set(
        f.ax + dx,
        f.ay + dy + Math.sin(AT * 1.6 + f.phase) * 0.006,
        f.az + Math.sin(AT * 0.9 + f.phase) * 0.03
      );
      d.rotation.set(0, 0, a);
      d.scale.set(0.055, f.len, 0.055);
      d.updateMatrix();
      c.frondMesh.setMatrixAt(i, d.matrix);
    }
    c.frondMesh.instanceMatrix.needsUpdate = true;
  }
}

function updateBoat(){
  if (!boat) return;
  boat.position.y = 0.02 + Math.sin(AT * 0.75) * 0.03;
  boat.position.x = BOAT_X + Math.sin(AT * 0.19) * 0.10;
  boat.rotation.z = Math.sin(AT * 0.62) * 0.012;
  boat.rotation.x = Math.sin(AT * 0.5 + 1) * 0.008;

  var ph = strokePh * PI * 2;
  if (rower){
    rower.rotation.x = -0.05 + Math.sin(ph) * 0.10;
    rower.position.y = 0.56 + Math.sin(ph * 2) * 0.012;
  }
  if (oarPivot){
    oarPivot.rotation.y = Math.sin(ph) * 0.30;
    oarPivot.rotation.x = -0.28 + Math.sin(ph + 1.1) * 0.055 + Math.sin(ph) * 0.05;
  }
}

function updateBirds(dt){
  for (var i = 0; i < birds.length; i++){
    var b = birds[i];
    var t = AT * b.sp + b.ph;
    b.z0 += scrollSpeed * dt;
    if (b.z0 > CAM_Z + 8) b.z0 -= 78;
    b.g.position.x = b.x0 + Math.sin(t * 0.6) * 8;
    b.g.position.y = b.y + Math.sin(t * 0.9) * 0.7;
    b.g.position.z = b.z0 + Math.cos(t * 0.5) * 2;
    var flap = Math.sin(AT * 5.5 + b.ph) * 0.5;
    var L = b.g.userData.wL, R = b.g.userData.wR;
    if (L) L.rotation.z = -0.3 + flap;
    if (R) R.rotation.z = 0.3 - flap;
  }
}

function updateMist(dt){
  for (var i = 0; i < mists.length; i++){
    var m = mists[i];
    m.m.position.x += m.sp * dt;
    if (m.m.position.x > 12) m.m.position.x = -12;
    if (m.m.position.x < -12) m.m.position.x = 12;
    m.mat.opacity = m.base * (0.85 + 0.15 * Math.sin(AT * 0.23 + m.ph)) * (1 + beatPulse * 0.12);
  }
}

function updateWater(dt){
  if (waterTex){
    waterTex.offset.y = (scrollZ * 0.115) % 1;
    waterTex.offset.x = Math.sin(AT * 0.07) * 0.03;
  }
  if (sparkle && sparkle.material.map){
    sparkle.material.map.offset.y = (-scrollZ * 0.17) % 1;
    sparkle.material.opacity = 0.07 + 0.03 * Math.sin(AT * 0.5);
  }
  if (rain) rain.material.uniforms.uTime.value = AT;
  for (var i = 0; i < glowSpritePool.length; i++){
    var gs = glowSpritePool[i];
    gs.s.material.opacity = gs.base * (0.86 + 0.14 * Math.sin(AT * 1.7 + gs.ph) + beatPulse * 0.22);
  }
}

/* ---------- 13) 主循环 ---------- */
function frame(now){
  var js0 = performance.now();
  try {
    if (!lastNow) lastNow = now;
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0.016;
    dt = Math.min(0.08, dt);

    AT += dt * (RM ? 0.45 : 1) * (S.playing ? 1 : 0.34);
    if (window.__liziShake === false) beatPulse = 0;
    beatPulse *= Math.exp(-dt * 3.0);
    if (!isFinite(beatPulse) || beatPulse < 0.001) beatPulse = 0;

    var ni = idxAt(S.t);
    if (ni !== S.idx){ S.idx = ni; buildLyric(); }

    updateChunks(dt);
    updateCamera(dt);
    updateBoat();
    updateWillows();
    updateBirds(dt);
    updateMist(dt);
    updateRings(dt);
    updateWakes(dt);
    updateWater(dt);
    updateLyric(dt);
    updateGhosts(dt);
    updateHud();

    renderer.render(scene, camera);
  } catch(e){
    errOnce(e);
  }
  S.frames++;
  S.js = performance.now() - js0;
  requestAnimationFrame(frame);
}

/* ---------- 14) 尺寸 ---------- */
function resize(){
  W = innerWidth || 1440;
  H = innerHeight || 900;
  if (!isFinite(W) || W <= 0) W = 1440;
  if (!isFinite(H) || H <= 0) H = 900;
  aspect = W / H;

  LW = clamp(Math.round(W / 2.35), 340, 860);
  LH = Math.max(2, Math.round(LW / aspect));

  cvEl.style.width = "100vw";
  cvEl.style.height = "100vh";

  if (renderer) renderer.setSize(LW, LH, false);
  if (camera){
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  updateHudLayout();
  if (lyricMeta && renderer){
    clearLyric();
    buildLyric();
  }
}

addEventListener("resize", function(){
  try { resize(); } catch(e){ errOnce(e); }
});

/* ---------- 15) 歌词数据 ---------- */
function charTimes(text, t, dur, cs){
  var arr = Array.from(text || ""), n = arr.length, out = [], i;
  var d = dur > 0 ? dur : 3.4;
  var rel = false;
  if (Array.isArray(cs) && cs.length){
    var first = cs[0];
    if (first && isFinite(Number(first.t))) rel = Number(first.t) < t - 0.08;
  }
  for (i = 0; i < n; i++){
    var ct = null;
    if (Array.isArray(cs) && cs.length){
      var j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
      var rec = cs[j];
      if (rec && isFinite(Number(rec.t))){
        ct = rel ? t + Number(rec.t) : Number(rec.t);
      }
    }
    if (ct == null || !isFinite(ct)) ct = t + d * 0.9 * i / Math.max(1, n);
    out.push(ct);
  }
  return out;
}

function normLines(arr){
  var out = [], i;
  if (!Array.isArray(arr)) return out;
  for (i = 0; i < arr.length; i++){
    var l = arr[i];
    if (!l || typeof l !== "object") continue;
    var txt = (l.text == null) ? "" : String(l.text);
    if (!txt.length) continue;
    var t = fin(l.t, 0);
    var dur = Math.max(0, fin(l.dur, 0));
    var cs = Array.isArray(l.chars) ? l.chars : null;
    var chars = Array.from(txt);
    out.push({
      t: t,
      dur: dur,
      text: txt,
      chars: chars,
      times: charTimes(txt, t, dur, cs)
    });
  }
  out.sort(function(a, b){ return a.t - b.t; });
  if (out.length > 1200) out.length = 1200;
  return out;
}

function idxAt(t){
  var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi){
    var m = (lo + hi) >> 1;
    if (a[m] && a[m].t <= t + 0.02){ best = m; lo = m + 1; }
    else hi = m - 1;
  }
  return best;
}

/* ---------- 16) 消息 ---------- */
function applyAccent(ac){
  var use = [178, 84, 72];
  if (Array.isArray(ac) && ac.length >= 3){
    var r = fin(ac[0], -1), g = fin(ac[1], -1), b = fin(ac[2], -1);
    if (r >= 0 && g >= 0 && b >= 0 && (r + g + b) > 14){
      use = [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
    }
  }
  ACCENT = use;
  var hx = accentHex();
  if (hudBarFill) hudBarFill.material.color.setHex(hx);
}

addEventListener("message", function(ev){
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      applyAccent(p.accent);
      var song = p.song || {};
      SONG = {
        name: (song.name == null ? "" : String(song.name)),
        artists: Array.isArray(song.artists) ? song.artists.join(" / ") : (song.artists == null ? "" : String(song.artists))
      };
      S.lines = normLines(p.lines);
      S.duration = Math.max(0, fin(p.duration, 0));
      S.idx = -1;
      if (typeof p.playing === "boolean") S.playing = p.playing;
      else S.playing = true;
      if (renderer){
        clearLyric();
        setHudText(SONG.name, SONG.artists);
        buildLyric();
      }
    } else if (d.type === "tick"){
      var t = Number(p.time);
      if (isFinite(t)) S.t = t;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "beat"){
      var lv = clamp(fin(p.level, 0.45), 0, 1);
      beatPulse = Math.max(beatPulse, lv);
    } else if (d.type === "live"){
      LIVE.bpm = fin(p.bpm, 0);
      LIVE.level = clamp(fin(p.level, 0), 0, 1);
      LIVE.bass = clamp(fin(p.bass, 0), 0, 1);
      LIVE.mid = clamp(fin(p.mid, 0), 0, 1);
      LIVE.treble = clamp(fin(p.treble, 0), 0, 1);
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "setting"){
      applySetting(p.key, p.value);
    }
  } catch(e){ errOnce(e); }
});

/* ---------- 15.5) 设置项 & 拖动转头 ---------- */
function applySetting(key, val){
  if (key === "view"){
    var v = (val === "first") ? "first" : "third";
    if (v !== P.view){
      P.view = v;
      lookY = 0; lookP = 0;
      if (rower) rower.visible = (P.view !== "first");
      if (renderer && scene){ clearLyric(); buildLyric(); }
    }
  } else if (key === "look"){
    P.look = clamp(fin(val, 1), 0.3, 2.2);
  } else if (key === "recenter"){
    P.recenter = !!val;
  } else if (key === "speed"){
    P.speed = clamp(fin(val, 1), 0.4, 2.2);
  }
}

function onDragDown(e){
  if (!e) return;
  if (e.button != null && e.button !== 0) return;
  dragOn = true;
  dragX = fin(e.clientX, 0);
  dragY = fin(e.clientY, 0);
  dragDist = 0;
  try {
    if (cvEl && cvEl.setPointerCapture && e.pointerId != null) cvEl.setPointerCapture(e.pointerId);
  } catch(_){}
}
function onDragMove(e){
  if (!dragOn || !e) return;
  var x = fin(e.clientX, dragX), y = fin(e.clientY, dragY);
  var dx = x - dragX, dy = y - dragY;
  dragX = x; dragY = y;
  dragDist += Math.abs(dx) + Math.abs(dy);
  lookY = clamp(lookY + dx * 0.0028 * P.look, -LOOK_Y_MAX, LOOK_Y_MAX);
  lookP = clamp(lookP + dy * 0.0022 * P.look, LOOK_P_MIN, LOOK_P_MAX);
  fwdActivity();
}
function onDragUp(){
  dragOn = false;
}
addEventListener("pointerdown", onDragDown, { passive: true });
addEventListener("pointermove", onDragMove, { passive: true });
addEventListener("pointerup", onDragUp, { passive: true });
addEventListener("pointercancel", onDragUp, { passive: true });
addEventListener("blur", onDragUp);

/* 活动转发 */
function fwdActivity(){
  /* 正在拖镜头时不要把鼠标活动转给宿主：宿主收到 activity 会叫醒操作条，
     而用户此刻只想安静地看风景。松开后不拖动的 mousemove 仍会转发，
     桌面端把鼠标移回画面照样能唤出操作条。 */
  if (dragOn) return;
  try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch(e){}
}
addEventListener("mousemove", fwdActivity, { passive: true });
addEventListener("touchmove", fwdActivity, { passive: true });
addEventListener("pointerdown", fwdActivity, { passive: true });
addEventListener("keydown", function(e){
  if (!e) return;
  if (e.code === "Space" || e.key === " " || e.keyCode === 32){
    try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch(_){}
    try { e.preventDefault(); } catch(_){}
  }
});

/* ---------- 17) 启动（重活推迟到 ready 之后） ---------- */
setTimeout(function(){
  try { initWorld(); }
  catch(e){ errOnce(e); }
}, 140);

})();

