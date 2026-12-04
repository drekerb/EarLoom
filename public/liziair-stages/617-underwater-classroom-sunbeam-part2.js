

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '水底教室',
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
   617 · 水底教室 / UNDERWATER CLASSROOM
   沉没在清澈深水中的青春教室：课桌椅、黑板、白窗帘、丁达尔光柱。
   歌词不是屏幕字幕——每个字是黑板上凸起的实体粉笔灰字块，
   由离屏字形遮罩重建成有厚度的体素浮雕，随浮力轻摆、被焦散光扫过；
   唱到的字亮起并剥落粉笔灰上浮，换句时旧字整块浮起、翻滚、散成粉笔尘。
   ============================================================ */

/* ---------- 1) 自检口：最外层、无条件、直接算 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var RM = false;
try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}
try {
  if (window.matchMedia){
    var mqRM = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mqRM && mqRM.addEventListener){
      mqRM.addEventListener("change", function(ev){ RM = !!ev.matches; });
    }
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
function nowMs(){
  return (window.performance && performance.now) ? performance.now() : Date.now();
}
function reportErr(e){
  var msg = String((e && e.message) || e || "error");
  S.err = msg;
  var n = nowMs();
  if (n - lastErrAt > 1000){
    lastErrAt = n;
    try { console.error(e); } catch(_){}
    try { parent.postMessage({ __c100: 1, type: "error", payload: { msg: msg } }, "*"); } catch(_){}
  }
}

/* ---------- 4) DOM / 尺寸 ---------- */
var cv = document.getElementById("cv");
var tcEl = document.getElementById("tc");
var wmEl = document.getElementById("wm");
var blEl = document.getElementById("bl");
var brEl = document.getElementById("br");
var acDotEl = document.getElementById("acDot");
var acTxtEl = document.getElementById("acTxt");
var progFillEl = document.getElementById("progFill");
var emptyEl = document.getElementById("empty");

var W = 1440, H = 900, DPR = 1, ASPECT = 1.6, IS_PORTRAIT = false;
function readSize(){
  W = window.innerWidth || 1440;
  H = window.innerHeight || 900;
  if (!isFinite(W) || W <= 0) W = 1440;
  if (!isFinite(H) || H <= 0) H = 900;
  ASPECT = W / Math.max(1, H);
  IS_PORTRAIT = ASPECT < 0.92;
  DPR = Math.min(2, window.devicePixelRatio || 1);
  if (!isFinite(DPR) || DPR <= 0) DPR = 1;
}
readSize();

/* ---------- 5) 工具 ---------- */
function clamp01(v){ v = Number(v); if (!isFinite(v)) return 0; return v < 0 ? 0 : (v > 1 ? 1 : v); }
function clampN(v, a, b){ v = Number(v); if (!isFinite(v)) return a; return v < a ? a : (v > b ? b : v); }
function lerpN(a, b, t){ return a + (b - a) * t; }
function smoothstepJS(a, b, x){
  var t = clamp01((x - a) / ((b - a) || 1e-6));
  return t * t * (3 - 2 * t);
}
function pad2(n){ n = Math.floor(n); return n < 10 ? "0" + n : "" + n; }
function easeOutQuint(t){ t = clamp01(t); return 1 - Math.pow(1 - t, 5); }
function hash1(n){ var s = Math.sin(n * 127.1 + 11.7) * 43758.5453123; return s - Math.floor(s); }
function hash2(x, y, s){
  var v = Math.sin(x * 127.1 + y * 311.7 + (s || 0) * 74.7) * 43758.5453123;
  return v - Math.floor(v);
}
function noise1(x){
  var i = Math.floor(x), f = x - i;
  var a = hash1(i), b = hash1(i + 1);
  var u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}
function noise2(x, y){
  var xi = Math.floor(x), yi = Math.floor(y);
  var xf = x - xi, yf = y - yi;
  var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  var a = hash2(xi, yi, 1), b = hash2(xi + 1, yi, 2);
  var c = hash2(xi, yi + 1, 3), d = hash2(xi + 1, yi + 1, 4);
  return lerpN(lerpN(a, b, u), lerpN(c, d, u), v);
}

/* ---------- 6) 全局状态 ---------- */
var glReady = false, pendingInit = false, gotInit = false;
var renderer = null, scene = null, camera = null, post = null;
var animT = 0, lastNow = nowMs();
var accent = { r: 140, g: 200, b: 215 };
var songName = "", songArtists = "", duration = 0;
var liveBass = 0, liveMid = 0, liveTreble = 0, liveLevel = 0, liveBpm = 0;
var beatPulse = 0, camKick = 0, flashAmt = 0;
var curLine = null, dyingLines = [];
var lineSerial = 0;
var BOARD_Y = 2.52, BOARD_Z = -9.36, BOARD_W = 8.6, BOARD_H = 3.5;
var glyphCache = {};
var BOX = null;
var textRoot = null;
var dustMat = null, bubblePool = [], bubbleHead = 0, dustHead = 0;
var causticMats = [], curtainMats = [], beamMat = null, surfMat = null, winMat = null, bgMat = null;
var sunLight = null, warmLight = null, fillLight = null, hemiLight = null;
var floaters = [];
var droopLights = [];

var SHOTS = [
  { p: [-0.10, 1.72, -1.20], l: [0.00, 2.55, -9.35] },
  { p: [ 1.90, 1.55, -4.30], l: [0.00, 2.55, -9.35] },
  { p: [-2.10, 1.95, -3.10], l: [0.00, 2.62, -9.35] },
  { p: [ 0.35, 1.62, -5.60], l: [0.10, 2.55, -9.35] },
  { p: [ 2.70, 2.15, -6.70], l: [0.10, 2.60, -9.35] }
];
var shotIndex = 0;
var camPos = null, camLook = null, camVel = null, camLookVel = null;
var glanceAmt = 0, glanceHold = 0, glanceMode = 0;
var lastHudReal = 0;

/* ---------- 7) 纹理由本地 canvas 程序化生成（零外部请求） ---------- */
function makeWoodTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    var g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#5e422b";
    g.fillRect(0, 0, 512, 512);
    var planks = 6, ph = 512 / planks, i, j, x, y;
    for (i = 0; i < planks; i++){
      var v = 0.84 + hash1(i * 3.3) * 0.30;
      g.fillStyle = "rgb(" + Math.round(100 * v) + "," + Math.round(68 * v) + "," + Math.round(43 * v) + ")";
      g.fillRect(0, i * ph + 1, 512, ph - 2);
      g.strokeStyle = "rgba(40,24,12,.55)";
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, i * ph + 1); g.lineTo(512, i * ph + 1); g.stroke();
      for (j = 0; j < 24; j++){
        y = i * ph + 4 + hash2(i, j, 1) * (ph - 8);
        g.strokeStyle = "rgba(" + (40 + Math.round(hash2(i, j, 2) * 34)) + "," +
          (26 + Math.round(hash2(i, j, 3) * 22)) + ",12," + (0.05 + hash2(i, j, 4) * 0.11).toFixed(3) + ")";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, y);
        for (x = 0; x <= 512; x += 32){
          g.lineTo(x, y + Math.sin(x * 0.021 + i * 1.7 + j) * 3.5);
        }
        g.stroke();
      }
      for (j = 0; j < 2; j++){
        var kx = hash2(i, j, 7) * 512, ky = i * ph + ph * 0.5;
        g.strokeStyle = "rgba(45,28,14,.32)";
        g.lineWidth = 2;
        g.beginPath(); g.ellipse(kx, ky, 9 + hash2(i, j, 8) * 14, 4 + hash2(i, j, 9) * 6, 0, 0, Math.PI * 2); g.stroke();
      }
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 5);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  } catch(e){ return null; }
}

function makeBoardTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 1024; c.height = 440;
    var g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#0a2321";
    g.fillRect(0, 0, 1024, 440);
    var grd = g.createLinearGradient(0, 0, 0, 440);
    grd.addColorStop(0, "rgba(44,92,84,.20)");
    grd.addColorStop(0.55, "rgba(8,28,27,.05)");
    grd.addColorStop(1, "rgba(2,15,15,.28)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 440);
    /* 旧粉笔擦痕与幽灵公式 */
    var i, x, y, r;
    for (i = 0; i < 34; i++){
      x = hash1(i * 3.1) * 1024;
      y = 30 + hash1(i * 5.7 + 2) * 380;
      r = 18 + hash1(i * 7.3) * 90;
      g.strokeStyle = "rgba(196,224,208," + (0.018 + hash1(i * 9.1) * 0.045).toFixed(3) + ")";
      g.lineWidth = 1 + hash1(i * 2.2) * 2;
      g.beginPath();
      g.arc(x, y, r, hash1(i) * 6.28, hash1(i + 1) * 6.28 + 0.7);
      g.stroke();
    }
    g.strokeStyle = "rgba(200,228,214,.045)";
    g.lineWidth = 1.4;
    for (i = 0; i < 12; i++){
      y = 60 + i * 29 + hash1(i * 4.4) * 12;
      g.beginPath();
      for (x = 30; x < 960; x += 18){
        var yy = y + Math.sin(x * 0.031 + i * 1.4) * 7 + Math.sin(x * 0.09) * 2;
        if (x === 30) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
    g.font = "italic 21px Georgia, serif";
    g.fillStyle = "rgba(206,232,216,.045)";
    var ghosts = ["sin θ + cos φ = 1", "v = √(2gh)", "1908 · 春", "x² + y² = r²"];
    for (i = 0; i < ghosts.length; i++){
      g.fillText(ghosts[i], 90 + hash1(i * 8.8) * 620, 90 + i * 84 + hash1(i * 3.3) * 20);
    }
    for (i = 0; i < 16; i++){
      x = hash1(i * 6.1) * 1024;
      y = 20 + hash1(i * 2.9) * 400;
      var rad = 30 + hash1(i * 9.9) * 90;
      var rg = g.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, "rgba(210,232,220,.030)");
      rg.addColorStop(1, "rgba(210,232,220,0)");
      g.fillStyle = rg;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (i = 0; i < 1400; i++){
      x = hash1(i * 1.7) * 1024;
      y = hash1(i * 3.9 + 4) * 440;
      g.fillStyle = "rgba(220,238,226," + (0.014 + hash1(i * 5.5) * 0.045).toFixed(3) + ")";
      g.fillRect(x, y, 1, 1);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  } catch(e){ return null; }
}

function makeDustTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    var g = c.getContext("2d");
    if (!g) return null;
    var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, "rgba(255,255,255,1)");
    rg.addColorStop(0.25, "rgba(255,255,255,.82)");
    rg.addColorStop(0.6, "rgba(255,255,255,.22)");
    rg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  } catch(e){ return null; }
}

function makeBubbleTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var g = c.getContext("2d");
    if (!g) return null;
    var rg = g.createRadialGradient(58, 56, 8, 64, 64, 56);
    rg.addColorStop(0, "rgba(235,252,255,.04)");
    rg.addColorStop(0.62, "rgba(225,250,255,.05)");
    rg.addColorStop(0.86, "rgba(225,250,255,.21)");
    rg.addColorStop(0.985, "rgba(240,255,255,.68)");
    rg.addColorStop(1, "rgba(240,255,255,0)");
    g.fillStyle = rg;
    g.beginPath(); g.arc(64, 64, 60, 0, 6.2832); g.fill();
    g.strokeStyle = "rgba(235,255,255,.62)";
    g.lineWidth = 2;
    g.beginPath(); g.arc(64, 64, 55, 0.45, 2.1); g.stroke();
    g.fillStyle = "rgba(255,255,255,.92)";
    g.beginPath(); g.arc(45, 44, 8.5, 0, 6.2832); g.fill();
    g.fillStyle = "rgba(255,255,255,.55)";
    g.beginPath(); g.arc(82, 84, 4.5, 0, 6.2832); g.fill();
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  } catch(e){ return null; }
}

function makeGlowTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var g = c.getContext("2d");
    if (!g) return null;
    var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, "rgba(255,255,255,1)");
    rg.addColorStop(0.16, "rgba(255,244,214,.72)");
    rg.addColorStop(0.46, "rgba(255,226,170,.18)");
    rg.addColorStop(1, "rgba(255,220,160,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  } catch(e){ return null; }
}

/* ---------- 8) 灯光 / 天幕 / 水面 / 丁达尔光柱 ---------- */
var woodMat = null, woodMat2 = null, paperMat = null, frameMat = null, wallMat = null, darkMat = null;

function buildLights(){
  hemiLight = new THREE.HemisphereLight(0xa8ecff, 0x052733, 0.78);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xffe6bf, 1.22);
  sunLight.position.set(3.5, 15, 0.5);
  sunLight.target.position.set(0, 0, -5);
  scene.add(sunLight);
  scene.add(sunLight.target);

  fillLight = new THREE.DirectionalLight(0x58c9e6, 0.48);
  fillLight.position.set(-7, 8, 2);
  scene.add(fillLight);

  warmLight = new THREE.PointLight(0xffb877, 0.72, 18, 2);
  warmLight.position.set(0.3, 4.0, -5.6);
  scene.add(warmLight);

  var amb = new THREE.AmbientLight(0x0d3742, 0.62);
  scene.add(amb);
}

var BG_VS = [
  "varying vec3 vW;",
  "void main(){",
  "  vec4 wp = modelMatrix * vec4(position,1.0);",
  "  vW = wp.xyz;",
  "  gl_Position = projectionMatrix * viewMatrix * wp;",
  "}"
].join("\n");

var BG_FS = [
  "precision highp float;",
  "varying vec3 vW;",
  "void main(){",
  "  vec3 d = normalize(vW - cameraPosition);",
  "  float h = d.y;",
  "  vec3 deep = vec3(0.012, 0.085, 0.135);",
  "  vec3 mid  = vec3(0.028, 0.275, 0.390);",
  "  vec3 up   = vec3(0.165, 0.500, 0.560);",
  "  vec3 col = mix(deep, mid, smoothstep(-0.65, 0.10, h));",
  "  col = mix(col, up, smoothstep(0.0, 0.92, h));",
  "  vec3 sd = normalize(vec3(0.22, 0.96, 0.10));",
  "  float sun = pow(max(dot(d, sd), 0.0), 26.0);",
  "  float hal = pow(max(dot(d, sd), 0.0), 4.0);",
  "  col += vec3(1.0, 0.86, 0.58) * sun * 0.55;",
  "  col += vec3(0.26, 0.58, 0.62) * hal * 0.20;",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

var SURF_VS = [
  "varying vec2 vUv;",
  "varying vec3 vW;",
  "void main(){",
  "  vUv = uv;",
  "  vec4 wp = modelMatrix * vec4(position,1.0);",
  "  vW = wp.xyz;",
  "  gl_Position = projectionMatrix * viewMatrix * wp;",
  "}"
].join("\n");

var SURF_FS = [
  "precision highp float;",
  "varying vec2 vUv;",
  "varying vec3 vW;",
  "uniform float uTime;",
  "uniform float uAmp;",
  "void main(){",
  "  vec2 p = vUv * 7.0;",
  "  float t = uTime * 0.50;",
  "  for (int i = 0; i < 3; i++){",
  "    float fi = float(i);",
  "    p += 0.20 * vec2(sin(p.y * 1.9 + t * 0.9 + fi * 2.0), cos(p.x * 1.6 - t * 0.7 + fi * 1.3));",
  "  }",
  "  float a = abs(sin(p.x * 2.6 + t * 0.7) + sin(p.y * 2.2 - t * 0.5));",
  "  float b = abs(sin(p.x * 4.3 - t * 0.8) + sin(p.y * 3.8 + t * 0.6));",
  "  float c1 = pow(max(0.0, 1.0 - a * 0.5), 4.0);",
  "  float c2 = pow(max(0.0, 1.0 - b * 0.5), 6.0);",
  "  float glow = clamp(c1 * 0.75 + c2 * 0.9, 0.0, 1.0);",
  "  vec3 deep = vec3(0.015, 0.20, 0.27);",
  "  vec3 bright = vec3(0.72, 0.965, 1.0);",
  "  vec3 col = mix(deep, bright, glow * 0.85 + 0.16);",
  "  col += vec3(0.35, 0.62, 0.66) * pow(glow, 2.0) * (0.7 + uAmp * 0.3);",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

function buildBackground(){
  var mat = new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: BG_VS,
    fragmentShader: BG_FS,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false
  });
  var mesh = new THREE.Mesh(new THREE.SphereGeometry(62, 32, 24), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  scene.add(mesh);
  bgMat = mat;
}

function buildSurface(){
  surfMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAmp: { value: 1 } },
    vertexShader: SURF_VS,
    fragmentShader: SURF_FS,
    side: THREE.DoubleSide
  });
  var surf = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), surfMat);
  surf.rotation.x = Math.PI / 2;
  surf.position.set(0, 9.42, -2);
  surf.frustumCulled = false;
  scene.add(surf);

  var glowTex = makeGlowTexture();
  if (glowTex){
    var sm = new THREE.SpriteMaterial({
      map: glowTex, color: 0xfff1cf, transparent: true, opacity: 0.52,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false
    });
    var sun = new THREE.Sprite(sm);
    sun.position.set(3.2, 9.05, -2.6);
    sun.scale.setScalar(9.5);
    scene.add(sun);
  }
}

var BEAM_VS = [
  "varying vec2 vUv;",
  "varying vec3 vN;",
  "varying vec3 vW;",
  "void main(){",
  "  vUv = uv;",
  "  vN = normalize(mat3(modelMatrix) * normal);",
  "  vec4 wp = modelMatrix * vec4(position,1.0);",
  "  vW = wp.xyz;",
  "  gl_Position = projectionMatrix * viewMatrix * wp;",
  "}"
].join("\n");

var BEAM_FS = [
  "precision highp float;",
  "varying vec2 vUv;",
  "varying vec3 vN;",
  "varying vec3 vW;",
  "uniform float uTime;",
  "uniform float uAlpha;",
  "uniform vec3 uColor;",
  "void main(){",
  "  vec3 V = normalize(cameraPosition - vW);",
  "  float facing = abs(dot(normalize(vN), V));",
  "  float body = pow(facing, 1.55);",
  "  float vert = smoothstep(0.0, 0.06, vUv.y) * (0.22 + 0.78 * smoothstep(0.32, 1.0, vUv.y));",
  "  float bands = 0.70 + 0.30 * sin(vUv.y * 24.0 - uTime * 1.05 + sin(vUv.x * 13.0 + uTime * 0.5) * 1.5);",
  "  float fine = 0.80 + 0.20 * sin(vUv.x * 34.0 + uTime * 0.4 + vUv.y * 9.0);",
  "  float a = body * vert * bands * fine * uAlpha;",
  "  gl_FragColor = vec4(uColor * a, a);",
  "}"
].join("\n");

function buildBeams(){
  beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 0.17 },
      uColor: { value: new THREE.Color(1.0, 0.935, 0.80) }
    },
    vertexShader: BEAM_VS,
    fragmentShader: BEAM_FS,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  var data = [
    [2.6, -3.6, 0.55, 1.85, 0.10, 0.05],
    [-2.4, -1.2, 0.42, 1.55, -0.08, -0.04],
    [0.9, 1.7, 0.62, 2.10, 0.05, 0.08],
    [-3.4, -6.0, 0.34, 1.25, 0.07, 0.03],
    [4.1, 0.4, 0.46, 1.70, -0.05, -0.09],
    [-0.8, -7.4, 0.30, 1.10, 0.03, 0.06],
    [3.4, 4.6, 0.52, 1.95, -0.10, 0.04]
  ];
  for (var i = 0; i < data.length; i++){
    var d = data[i];
    var geo = new THREE.CylinderGeometry(d[2], d[3], 9.4, 18, 1, true);
    var m = new THREE.Mesh(geo, beamMat);
    m.position.set(d[0], 4.75, d[1]);
    m.rotation.z = d[4];
    m.rotation.x = d[5];
    m.frustumCulled = false;
    m.renderOrder = 3;
    scene.add(m);
  }
}



/* ---------- 9) 焦散材质（黑板 / 地面 / 桌面共用一套动画） ---------- */
var CAUSTIC_VS = [
  "varying vec2 vUv;",
  "void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
].join("\n");

var CAUSTIC_FS = [
  "precision highp float;",
  "varying vec2 vUv;",
  "uniform float uTime;",
  "uniform float uAmp;",
  "uniform float uScale;",
  "uniform float uAlpha;",
  "uniform vec3 uColor;",
  "float caustic(vec2 uvIn, float t){",
  "  vec2 p = uvIn;",
  "  for (int i = 0; i < 3; i++){",
  "    float fi = float(i);",
  "    p += 0.22 * vec2(sin(p.y * 1.8 + t * 0.7 + fi * 2.1), cos(p.x * 1.6 - t * 0.6 + fi * 1.3));",
  "  }",
  "  float a = abs(sin(p.x * 2.4 + t * 0.5) + sin(p.y * 2.1 - t * 0.4));",
  "  float b = abs(sin(p.x * 4.1 - t * 0.7) + sin(p.y * 3.7 + t * 0.6));",
  "  float c1 = pow(max(0.0, 1.0 - a * 0.5), 5.0);",
  "  float c2 = pow(max(0.0, 1.0 - b * 0.5), 7.0);",
  "  return clamp(c1 * 0.85 + c2, 0.0, 1.0);",
  "}",
  "void main(){",
  "  float c = caustic(vUv * uScale, uTime * 0.62);",
  "  float a = c * uAlpha * uAmp;",
  "  gl_FragColor = vec4(uColor * a, a);",
  "}"
].join("\n");

function makeCausticMat(col, scale, alpha){
  var m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAmp: { value: 1 },
      uScale: { value: scale },
      uAlpha: { value: alpha },
      uColor: { value: new THREE.Color(col[0], col[1], col[2]) }
    },
    vertexShader: CAUSTIC_VS,
    fragmentShader: CAUSTIC_FS,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  causticMats.push(m);
  return m;
}

/* ---------- 10) 教室几何 ---------- */
var DG = null, CG = null;
var deskCausticMat = null, floorCausticMat = null, boardCausticMat = null;

function makeDesk(){
  if (!DG){
    DG = {
      top: new THREE.BoxGeometry(1.32, 0.08, 0.74),
      apron: new THREE.BoxGeometry(1.18, 0.14, 0.62),
      leg: new THREE.BoxGeometry(0.07, 0.76, 0.07),
      bar: new THREE.BoxGeometry(1.10, 0.05, 0.05)
    };
  }
  var g = new THREE.Group();
  var top = new THREE.Mesh(DG.top, woodMat);
  top.position.y = 0.78;
  g.add(top);
  var apron = new THREE.Mesh(DG.apron, woodMat2);
  apron.position.y = 0.67;
  g.add(apron);
  var lx = [0.56, -0.56], lz = [0.29, -0.29], i, j;
  for (i = 0; i < 2; i++){
    for (j = 0; j < 2; j++){
      var leg = new THREE.Mesh(DG.leg, woodMat2);
      leg.position.set(lx[i], 0.37, lz[j]);
      g.add(leg);
    }
  }
  var bar = new THREE.Mesh(DG.bar, woodMat2);
  bar.position.set(0, 0.26, 0);
  g.add(bar);
  if (deskCausticMat){
    var cp = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.68), deskCausticMat);
    cp.rotation.x = -Math.PI / 2;
    cp.position.y = 0.824;
    g.add(cp);
  }
  return g;
}

function makeChair(){
  if (!CG){
    CG = {
      seat: new THREE.BoxGeometry(0.52, 0.07, 0.50),
      back: new THREE.BoxGeometry(0.52, 0.48, 0.06),
      leg: new THREE.BoxGeometry(0.05, 0.46, 0.05),
      post: new THREE.BoxGeometry(0.05, 0.36, 0.05)
    };
  }
  var g = new THREE.Group();
  var seat = new THREE.Mesh(CG.seat, woodMat);
  seat.position.y = 0.48;
  g.add(seat);
  var back = new THREE.Mesh(CG.back, woodMat);
  back.position.set(0, 0.80, 0.235);
  g.add(back);
  var lx = [0.21, -0.21], lz = [0.20, -0.20], i, j;
  for (i = 0; i < 2; i++){
    for (j = 0; j < 2; j++){
      var leg = new THREE.Mesh(CG.leg, woodMat2);
      leg.position.set(lx[i], 0.23, lz[j]);
      g.add(leg);
    }
  }
  for (i = 0; i < 2; i++){
    var post = new THREE.Mesh(CG.post, woodMat2);
    post.position.set(lx[i], 0.62, 0.225);
    g.add(post);
  }
  return g;
}

var WIN_VS = [
  "varying vec2 vUv;",
  "void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
].join("\n");

var WIN_FS = [
  "precision highp float;",
  "varying vec2 vUv;",
  "uniform float uTime;",
  "float caustic(vec2 uvIn, float t){",
  "  vec2 p = uvIn;",
  "  for (int i = 0; i < 3; i++){",
  "    float fi = float(i);",
  "    p += 0.20 * vec2(sin(p.y * 1.9 + t * 0.7 + fi * 2.0), cos(p.x * 1.7 - t * 0.6 + fi * 1.4));",
  "  }",
  "  float a = abs(sin(p.x * 2.7 + t * 0.6) + sin(p.y * 2.3 - t * 0.5));",
  "  float b = abs(sin(p.x * 4.4 - t * 0.8) + sin(p.y * 3.9 + t * 0.7));",
  "  return clamp(pow(max(0.0, 1.0 - a * 0.5), 4.0) * 0.7 + pow(max(0.0, 1.0 - b * 0.5), 6.0), 0.0, 1.0);",
  "}",
  "void main(){",
  "  vec3 top = vec3(0.38, 0.94, 1.0);",
  "  vec3 bot = vec3(0.02, 0.26, 0.36);",
  "  vec3 col = mix(bot, top, smoothstep(0.0, 1.0, vUv.y));",
  "  float c = caustic(vUv * vec2(3.2, 4.2), uTime * 0.55);",
  "  col += vec3(0.48, 0.88, 0.90) * c * 0.34;",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

var CURTAIN_VS = [
  "varying vec2 vUv;",
  "uniform float uTime;",
  "uniform float uPhase;",
  "void main(){",
  "  vUv = uv;",
  "  vec3 p = position;",
  "  float amp = 0.10 + uv.y * 0.16;",
  "  p.z += (sin(uv.y * 6.2 + uTime * 1.05 + uPhase) * 0.17 + sin(uv.x * 4.6 - uTime * 0.72 + uPhase * 1.7) * 0.09) * amp;",
  "  p.x += sin(uv.y * 2.7 + uTime * 0.45 + uPhase) * 0.05;",
  "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);",
  "}"
].join("\n");

var CURTAIN_FS = [
  "precision highp float;",
  "varying vec2 vUv;",
  "uniform vec3 uColor;",
  "void main(){",
  "  float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);",
  "  float vert = smoothstep(0.0, 0.10, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y) * 0.45);",
  "  float folds = 0.68 + 0.32 * abs(sin(vUv.x * 15.0 + sin(vUv.y * 3.0) * 1.4));",
  "  float a = 0.30 * edge * vert * folds;",
  "  gl_FragColor = vec4(uColor, a);",
  "}"
].join("\n");

function buildRoom(){
  var woodTex = makeWoodTexture();
  woodMat = new THREE.MeshStandardMaterial({
    map: woodTex || null,
    color: woodTex ? 0xb08a66 : 0x8f6844,
    roughness: 0.82,
    metalness: 0.02
  });
  woodMat2 = new THREE.MeshStandardMaterial({ color: 0x6d4e33, roughness: 0.88, metalness: 0.0 });
  paperMat = new THREE.MeshStandardMaterial({ color: 0xd8e3d8, roughness: 0.96, metalness: 0.0 });
  frameMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.78, metalness: 0.04 });
  wallMat = new THREE.MeshStandardMaterial({ color: 0x2c5158, roughness: 0.97, metalness: 0.0 });
  darkMat = new THREE.MeshStandardMaterial({ color: 0x1b3339, roughness: 0.94, metalness: 0.0 });

  /* 地面 */
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(15.4, 20.8), woodMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -0.6);
  scene.add(floor);

  floorCausticMat = makeCausticMat([0.50, 0.88, 1.0], 7.5, 0.30);
  var fcp = new THREE.Mesh(new THREE.PlaneGeometry(15.3, 20.6), floorCausticMat);
  fcp.rotation.x = -Math.PI / 2;
  fcp.position.set(0, 0.014, -0.6);
  scene.add(fcp);

  /* 四面墙 + 踢脚线 */
  function wall(w, h, x, y, z, ry){
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    scene.add(m);
    return m;
  }
  wall(15.2, 9.4, 0, 4.7, -9.62, 0);
  wall(20.4, 9.4, -7.3, 4.7, -0.5, Math.PI / 2);
  wall(20.4, 9.4, 7.3, 4.7, -0.5, -Math.PI / 2);
  wall(15.2, 9.4, 0, 4.7, 8.5, Math.PI);

  var baseA = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.16, 0.08), darkMat);
  baseA.position.set(0, 0.09, -9.56);
  scene.add(baseA);
  var baseB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 20.4), darkMat);
  baseB.position.set(-7.24, 0.09, -0.5);
  scene.add(baseB);
  var baseC = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 20.4), darkMat);
  baseC.position.set(7.24, 0.09, -0.5);
  scene.add(baseC);

  /* 黑板 */
  var boardTex = makeBoardTexture();
  var boardMat = new THREE.MeshStandardMaterial({
    map: boardTex || null,
    color: boardTex ? 0xffffff : 0x0c2a27,
    roughness: 0.94,
    metalness: 0.02
  });
  var board = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, BOARD_H), boardMat);
  board.position.set(0, BOARD_Y, -9.46);
  scene.add(board);

  var frameTop = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.26, 0.13, 0.16), frameMat);
  frameTop.position.set(0, BOARD_Y + BOARD_H / 2 + 0.065, -9.38);
  scene.add(frameTop);
  var frameBot = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.26, 0.13, 0.16), frameMat);
  frameBot.position.set(0, BOARD_Y - BOARD_H / 2 - 0.065, -9.38);
  scene.add(frameBot);
  var frameL = new THREE.Mesh(new THREE.BoxGeometry(0.13, BOARD_H + 0.26, 0.16), frameMat);
  frameL.position.set(-BOARD_W / 2 - 0.065, BOARD_Y, -9.38);
  scene.add(frameL);
  var frameR = new THREE.Mesh(new THREE.BoxGeometry(0.13, BOARD_H + 0.26, 0.16), frameMat);
  frameR.position.set(BOARD_W / 2 + 0.065, BOARD_Y, -9.38);
  scene.add(frameR);

  var tray = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.36, 0.09, 0.36), woodMat2);
  tray.position.set(0, BOARD_Y - BOARD_H / 2 - 0.20, -9.25);
  scene.add(tray);
  var chalkMat = new THREE.MeshStandardMaterial({ color: 0xe8e4d2, roughness: 1.0, emissive: 0x141310, emissiveIntensity: 0.3 });
  for (var ci = 0; ci < 3; ci++){
    var chk = new THREE.Mesh(new THREE.BoxGeometry(0.20 + hash1(ci) * 0.10, 0.042, 0.048), chalkMat);
    chk.position.set(-2.6 + ci * 1.9 + hash1(ci * 4.1) * 0.6, BOARD_Y - BOARD_H / 2 - 0.14, -9.24);
    chk.rotation.y = hash1(ci * 6.3) * 1.2;
    scene.add(chk);
  }
  var eraser = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.13), frameMat);
  eraser.position.set(2.4, BOARD_Y - BOARD_H / 2 - 0.13, -9.22);
  eraser.rotation.y = 0.22;
  scene.add(eraser);

  boardCausticMat = makeCausticMat([1.0, 0.90, 0.72], 5.0, 0.20);
  var bcp = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W - 0.10, BOARD_H - 0.10), boardCausticMat);
  bcp.position.set(0, BOARD_Y, -9.405);
  scene.add(bcp);

  textRoot = new THREE.Group();
  textRoot.position.set(0, BOARD_Y, BOARD_Z);
  scene.add(textRoot);

  /* 右墙窗户 */
  winMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: WIN_VS,
    fragmentShader: WIN_FS
  });
  var winZ = [-5.6, -1.3, 3.0];
  for (var wi = 0; wi < winZ.length; wi++){
    var wz = winZ[wi];
    var glass = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 3.25), winMat);
    glass.rotation.y = -Math.PI / 2;
    glass.position.set(7.245, 3.15, wz);
    scene.add(glass);

    var vb1 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.5, 0.13), frameMat);
    vb1.position.set(7.17, 3.15, wz - 1.26);
    scene.add(vb1);
    var vb2 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.5, 0.13), frameMat);
    vb2.position.set(7.17, 3.15, wz + 1.26);
    scene.add(vb2);
    var vb3 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.5, 0.08), frameMat);
    vb3.position.set(7.18, 3.15, wz);
    scene.add(vb3);
    var hb1 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.13, 2.62), frameMat);
    hb1.position.set(7.17, 1.42, wz);
    scene.add(hb1);
    var hb2 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.13, 2.62), frameMat);
    hb2.position.set(7.17, 4.88, wz);
    scene.add(hb2);
    var hb3 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.62), frameMat);
    hb3.position.set(7.18, 3.15, wz);
    scene.add(hb3);
    var sill = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 2.8), woodMat2);
    sill.position.set(7.08, 1.33, wz);
    scene.add(sill);
  }

  /* 白窗帘（顶点波动） */
  var curtainPhases = [-1.3, 2.1, 4.7, 0.4];
  var curtainZ = [-6.9, -3.4, 1.7, 4.8];
  for (var cu = 0; cu < curtainZ.length; cu++){
    var cm = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: curtainPhases[cu] },
        uColor: { value: new THREE.Color(0.86, 0.95, 0.95) }
      },
      vertexShader: CURTAIN_VS,
      fragmentShader: CURTAIN_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    curtainMats.push(cm);
    var curtain = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 4.45, 12, 24), cm);
    curtain.rotation.y = -Math.PI / 2;
    curtain.position.set(6.94, 3.1, curtainZ[cu]);
    scene.add(curtain);
  }

  /* 左墙布告板 / 旧钟 / 海报 */
  var bb = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.9),
    new THREE.MeshStandardMaterial({ color: 0x4a3a27, roughness: 0.98 }));
  bb.rotation.y = Math.PI / 2;
  bb.position.set(-7.24, 3.1, -2.3);
  scene.add(bb);
  var paperCols = [0xc9d3c4, 0xd9d2b8, 0xb9c9c7, 0xd6c6ae, 0xc2cfcd, 0xcfc3a8];
  for (var pp = 0; pp < 6; pp++){
    var pm = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.48),
      new THREE.MeshStandardMaterial({ color: paperCols[pp], roughness: 0.95 }));
    pm.rotation.y = Math.PI / 2;
    pm.rotation.z = (hash1(pp * 3.7) - 0.5) * 0.22;
    pm.position.set(-7.225, 2.75 + hash1(pp * 5.1) * 0.9, -3.6 + pp * 0.52);
    scene.add(pm);
  }

  var clockGroup = new THREE.Group();
  clockGroup.position.set(-7.22, 4.15, 1.5);
  clockGroup.rotation.y = Math.PI / 2;
  scene.add(clockGroup);
  var face = new THREE.Mesh(new THREE.CircleGeometry(0.48, 36),
    new THREE.MeshBasicMaterial({ color: 0xd5e4de }));
  clockGroup.add(face);
  var rim = new THREE.Mesh(new THREE.TorusGeometry(0.51, 0.038, 8, 36), frameMat);
  clockGroup.add(rim);
  for (var tk = 0; tk < 12; tk++){
    var tkMesh = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.055, 0.012),
      new THREE.MeshBasicMaterial({ color: 0x27332f }));
    var ta = tk / 12 * Math.PI * 2;
    tkMesh.position.set(Math.sin(ta) * 0.40, Math.cos(ta) * 0.40, 0.012);
    tkMesh.rotation.z = -ta;
    clockGroup.add(tkMesh);
  }
  var hourGeo = new THREE.BoxGeometry(0.032, 0.26, 0.012);
  hourGeo.translate(0, 0.13, 0);
  var hourHand = new THREE.Mesh(hourGeo, new THREE.MeshBasicMaterial({ color: 0x23302c }));
  hourHand.rotation.z = -1.25;
  hourHand.position.z = 0.02;
  clockGroup.add(hourHand);
  var minGeo = new THREE.BoxGeometry(0.022, 0.36, 0.012);
  minGeo.translate(0, 0.18, 0);
  var minHand = new THREE.Mesh(minGeo, new THREE.MeshBasicMaterial({ color: 0x23302c }));
  minHand.rotation.z = 0.72;
  minHand.position.z = 0.025;
  clockGroup.add(minHand);

  /* 天花板横梁（暗示沉没前的屋顶结构） */
  for (var bm = 0; bm < 3; bm++){
    var beam = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.30, 0.46), darkMat);
    beam.position.set(0, 6.55, -6.3 + bm * 5.1);
    scene.add(beam);
  }

  /* 课桌与椅子 */
  deskCausticMat = makeCausticMat([0.62, 0.90, 1.0], 2.2, 0.22);
  var cols = [-4.35, -1.55, 1.55, 4.35];
  var rowsZ = [3.2, 0.4, -2.4, -5.2];
  var ri, ci, dgrp, cgrp;
  for (ri = 0; ri < rowsZ.length; ri++){
    for (ci = 0; ci < cols.length; ci++){
      if ((ri * 4 + ci) % 7 === 3) continue;
      var dx = cols[ci] + (hash2(ri, ci, 1) - 0.5) * 0.18;
      var dz = rowsZ[ri] + (hash2(ri, ci, 2) - 0.5) * 0.22;
      dgrp = makeDesk();
      dgrp.position.set(dx, 0, dz);
      dgrp.rotation.y = (hash2(ri, ci, 3) - 0.5) * 0.10;
      scene.add(dgrp);

      if ((ri + ci) % 3 === 0){
        /* 倒下的椅子 */
        cgrp = makeChair();
        cgrp.position.set(dx + 0.15, 0.24, dz + 0.95);
        cgrp.rotation.set(1.35, 0.5, 0.35);
        scene.add(cgrp);
      } else if ((ri + ci) % 5 !== 0){
        cgrp = makeChair();
        cgrp.position.set(dx, 0, dz + 0.82);
        cgrp.rotation.y = (hash2(ri, ci, 4) - 0.5) * 0.20;
        scene.add(cgrp);
      }

      if (hash2(ri, ci, 5) > 0.58){
        var bookMat = new THREE.MeshStandardMaterial({
          color: [0x3f5b66, 0x6f4a3a, 0x4f5c3d][(ri + ci) % 3],
          roughness: 0.9
        });
        var bk = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.24), bookMat);
        bk.position.set(dx - 0.25, 0.845, dz + 0.05);
        bk.rotation.y = hash2(ri, ci, 6) * 0.9;
        scene.add(bk);
        var pages = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.035, 0.21), paperMat);
        pages.position.set(dx - 0.25, 0.878, dz + 0.05);
        pages.rotation.y = bk.rotation.y;
        scene.add(pages);
      }
    }
  }

  /* 漂浮的椅子 */
  var fc1 = makeChair();
  fc1.position.set(-2.95, 2.35, -1.25);
  fc1.rotation.set(0.42, 0.7, 0.58);
  scene.add(fc1);
  floaters.push({ obj: fc1, seed: 1.7, baseX: -2.95, baseY: 2.35, baseZ: -1.25, amp: 0.17, spd: 0.42, rx: 0.42, ry: 0.7, rz: 0.58, rotAmp: 0.16, spin: 0.09 });

  var fc2 = makeChair();
  fc2.position.set(2.55, 3.42, -4.35);
  fc2.rotation.set(-0.85, -0.4, -0.52);
  scene.add(fc2);
  floaters.push({ obj: fc2, seed: 4.3, baseX: 2.55, baseY: 3.42, baseZ: -4.35, amp: 0.22, spd: 0.34, rx: -0.85, ry: -0.4, rz: -0.52, rotAmp: 0.18, spin: -0.07 });

  var fc3 = makeChair();
  fc3.position.set(4.0, 1.7, -6.9);
  fc3.rotation.set(1.2, 2.1, 0.2);
  scene.add(fc3);
  floaters.push({ obj: fc3, seed: 7.9, baseX: 4.0, baseY: 1.7, baseZ: -6.9, amp: 0.13, spd: 0.5, rx: 1.2, ry: 2.1, rz: 0.2, rotAmp: 0.12, spin: 0.04 });

  /* 漂浮的书页 / 本子 */
  for (var pf = 0; pf < 16; pf++){
    var pm2 = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.006, 0.42), paperMat);
    var px = -4.8 + hash1(pf * 3.1) * 9.6;
    var py = 1.0 + hash1(pf * 5.7) * 3.6;
    var pz = -7.6 + hash1(pf * 7.9) * 10.0;
    pm2.position.set(px, py, pz);
    pm2.rotation.set(hash1(pf * 2.3) * 3.14, hash1(pf * 4.1) * 3.14, hash1(pf * 6.7) * 3.14);
    scene.add(pm2);
    floaters.push({
      obj: pm2, seed: pf * 1.37, baseX: px, baseY: py, baseZ: pz,
      amp: 0.10 + hash1(pf) * 0.12, spd: 0.22 + hash1(pf * 9.1) * 0.3,
      rx: pm2.rotation.x, ry: pm2.rotation.y, rz: pm2.rotation.z,
      rotAmp: 0.12 + hash1(pf * 8.3) * 0.2, spin: (hash1(pf * 2.7) - 0.5) * 0.16
    });
  }

  /* 地面散落纸页 */
  for (var gf = 0; gf < 7; gf++){
    var gm = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.46), paperMat);
    gm.rotation.x = -Math.PI / 2;
    gm.rotation.z = hash1(gf * 4.2) * 3.14;
    gm.position.set(-4 + hash1(gf * 2.4) * 8, 0.018, -7 + hash1(gf * 6.1) * 10);
    scene.add(gm);
  }
}



/* ---------- 11) 字形采样：离屏 canvas alpha → 实体粉笔体素 ---------- */
var GSZ = 128, GFONT = 94, GSTEP = 4;
var GFONT_STACK = "\"PingFang SC\",\"Microsoft YaHei\",\"Heiti SC\",\"Noto Sans SC\",sans-serif";

function getGlyph(ch){
  if (ch === " " || ch === "　" || ch === "\t") return { empty: true, adv: GFONT * 0.5 };
  if (Object.prototype.hasOwnProperty.call(glyphCache, ch)) return glyphCache[ch];
  var out = null;
  try {
    var c = document.createElement("canvas");
    c.width = GSZ; c.height = GSZ;
    var g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.clearRect(0, 0, GSZ, GSZ);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#ffffff";
    g.font = "700 " + GFONT + "px " + GFONT_STACK;
    g.fillText(ch, GSZ / 2, GSZ / 2 + 3);

    var data = g.getImageData(0, 0, GSZ, GSZ).data;
    var minX = GSZ, minY = GSZ, maxX = -1, maxY = -1;
    var x, y, a;
    for (y = 0; y < GSZ; y++){
      var ro = y * GSZ * 4;
      for (x = 0; x < GSZ; x++){
        a = data[ro + x * 4 + 3];
        if (a > 80){
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    var adv = GFONT * 0.62;
    try {
      var mm = g.measureText(ch);
      if (mm && isFinite(mm.width) && mm.width > 0) adv = mm.width;
    } catch(e){}

    if (maxX < 0 || maxY < 0){
      out = { empty: true, adv: adv };
      glyphCache[ch] = out;
      return out;
    }

    var cw = Math.max(1, Math.ceil((maxX - minX + 1) / GSTEP));
    var chh = Math.max(1, Math.ceil((maxY - minY + 1) / GSTEP));
    var occ = new Uint8Array(cw * chh);
    var edge = new Uint8Array(cw * chh);
    var shade = new Float32Array(cw * chh);
    var cx, cy, sx, sy, al, ix;
    for (cy = 0; cy < chh; cy++){
      for (cx = 0; cx < cw; cx++){
        sx = Math.min(GSZ - 1, minX + cx * GSTEP + (GSTEP >> 1));
        sy = Math.min(GSZ - 1, minY + cy * GSTEP + (GSTEP >> 1));
        al = data[(sy * GSZ + sx) * 4 + 3];
        if (al > 82) occ[cy * cw + cx] = 1;
      }
    }
    for (cy = 0; cy < chh; cy++){
      for (cx = 0; cx < cw; cx++){
        ix = cy * cw + cx;
        if (!occ[ix]) continue;
        var e = 0;
        if (cx === 0 || cx === cw - 1 || cy === 0 || cy === chh - 1) e = 1;
        else if (!occ[ix - 1] || !occ[ix + 1] || !occ[ix - cw] || !occ[ix + cw]) e = 1;
        else if (!occ[ix - cw - 1] || !occ[ix - cw + 1] || !occ[ix + cw - 1] || !occ[ix + cw + 1]) e = 1;
        edge[ix] = e;
        /* 粉笔不是实心塑料：内部随机剥落一点点 */
        if (!e && hash2(cx, cy, 7.3) < 0.055){ occ[ix] = 0; continue; }
        shade[ix] = clamp01(0.62 + 0.34 * e + 0.14 * hash2(cx + 11, cy + 5, 3.7));
      }
    }
    out = { empty: false, cw: cw, ch: chh, occ: occ, edge: edge, shade: shade, minX: minX, minY: minY, adv: adv };
    glyphCache[ch] = out;
    return out;
  } catch(e){
    reportErr(e);
    glyphCache[ch] = null;
    return null;
  }
}

function makeCharMesh(ch, cs, seed){
  var gd = getGlyph(ch);
  if (!gd || gd.empty || !gd.occ) return null;
  var count = 0, i;
  for (i = 0; i < gd.occ.length; i++) if (gd.occ[i]) count++;
  if (count < 1) return null;
  if (count > 1000) count = 1000;

  var mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
    emissive: 0x0b2630,
    emissiveIntensity: 0.25
  });
  var im = new THREE.InstancedMesh(BOX, mat, count);
  im.frustumCulled = false;
  var depth = Math.max(0.045, cs * 0.26);
  var cell = (GSTEP / GFONT) * cs;
  var m4 = new THREE.Matrix4();
  var shades = new Float32Array(count);
  var n = 0, cx, cy;
  for (cy = 0; cy < gd.ch && n < count; cy++){
    for (cx = 0; cx < gd.cw && n < count; cx++){
      var idx = cy * gd.cw + cx;
      if (!gd.occ[idx]) continue;
      var gp = gd.minX + (cx + 0.5) * GSTEP;
      var gq = gd.minY + (cy + 0.5) * GSTEP;
      var wx = (gp - GSZ / 2) / GFONT * cs;
      var wy = (GSZ / 2 - gq) / GFONT * cs;
      var s = cell * (0.82 + 0.32 * hash2(cx + 2, cy + 9, seed));
      var d = depth * (0.42 + 0.58 * hash2(cx + 4, cy + 1, seed + 2.2));
      var z = 0.012 + hash2(cx + 3, cy + 7, seed + 5.1) * depth * 0.55;
      m4.makeScale(s, s, d);
      m4.setPosition(wx, wy, z);
      im.setMatrixAt(n, m4);
      shades[n] = Math.max(0.60, gd.shade[idx] || 0.8);
      n++;
    }
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  var grp = new THREE.Group();
  grp.add(im);
  return { group: grp, mesh: im, mat: mat, shades: shades, count: n, depth: depth, cell: cell };
}

function paintChar(c, sung){
  if (!c || !c.mesh) return;
  var col = new THREE.Color();
  var br, bg, bb;
  if (sung){ br = 1.0; bg = 0.965; bb = 0.855; }
  else { br = 0.55; bg = 0.655; bb = 0.675; }
  for (var i = 0; i < c.count; i++){
    var sh = c.shades[i] || 0.8;
    col.setRGB(Math.min(1, br * sh), Math.min(1, bg * sh), Math.min(1, bb * sh));
    c.mesh.setColorAt(i, col);
  }
  if (c.mesh.instanceColor) c.mesh.instanceColor.needsUpdate = true;
  if (c.mat){
    c.mat.emissive.setHex(sung ? 0x7a5f28 : 0x123640);
    c.mat.emissiveIntensity = sung ? 0.65 : 0.30;
  }
}

/* ---------- 12) 歌词解析 ---------- */
function normLines(raw){
  if (!Array.isArray(raw)) return [];
  var out = [], i, j;
  for (i = 0; i < raw.length; i++){
    var l = raw[i];
    if (!l || typeof l !== "object") continue;
    var text = (l.text == null) ? "" : String(l.text);
    if (text === "") continue;
    var t = Number(l.t);
    if (!isFinite(t)) t = 0;
    var dur = Number(l.dur);
    if (!isFinite(dur) || dur < 0) dur = 0;
    var chars = null;
    if (Array.isArray(l.chars) && l.chars.length){
      chars = [];
      for (j = 0; j < l.chars.length; j++){
        var r = l.chars[j];
        if (!r || typeof r !== "object"){ chars.push(null); continue; }
        var ct = Number(r.t);
        if (!isFinite(ct)){ chars.push(null); continue; }
        chars.push({ c: (r.c == null ? "" : String(r.c)), t: ct });
      }
      if (!chars.length) chars = null;
    }
    out.push({ t: t, dur: dur, text: text, chars: chars });
  }
  out.sort(function(a, b){ return a.t - b.t; });
  return out;
}

function idxAt(t){
  var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi){
    var m = (lo + hi) >> 1;
    if (a[m].t <= t + 0.02){ best = m; lo = m + 1; }
    else hi = m - 1;
  }
  return best;
}

function lineCharTimes(line){
  var arr = Array.from(line.text || "");
  var n = arr.length, out = new Array(n), i;
  var cs = line.chars, rec, ct, ft = null, rel = false;
  if (cs && cs.length){
    for (i = 0; i < cs.length; i++){
      if (cs[i] && isFinite(cs[i].t)){ ft = cs[i].t; break; }
    }
    rel = (ft != null && ft < line.t - 0.08);
    for (i = 0; i < n; i++){
      var j = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
      rec = cs[j] || null;
      ct = rec ? Number(rec.t) : NaN;
      out[i] = isFinite(ct) ? (rel ? line.t + ct : ct) : null;
    }
  } else {
    var d = line.dur > 0 ? line.dur : 3.2;
    for (i = 0; i < n; i++) out[i] = line.t + d * 0.88 * i / Math.max(1, n);
  }
  return out;
}

/* ---------- 13) 黑板上长出来的粉笔字 ---------- */
function buildLine(lineIdx){
  var line = S.lines[lineIdx];
  if (!line) return null;
  var chars = Array.from(line.text || "");
  var n = chars.length;
  if (n === 0) return null;
  var times = lineCharTimes(line);
  var perMax = IS_PORTRAIT ? 8 : 13;
  var rowsCount = Math.min(4, Math.max(1, Math.ceil(n / perMax)));
  var per = Math.ceil(n / rowsCount);
  var cs = Math.min(0.80, 7.05 / Math.max(4, per));
  var rowGap = cs * 1.10;
  var group = new THREE.Group();
  textRoot.add(group);

  var out = [], seq = 0, ah, r, ci;
  for (r = 0; r < rowsCount; r++){
    var start = r * per, end = Math.min(n, start + per);
    if (start >= n) break;
    var rowLen = end - start;
    var adv = cs * 1.04;
    var rowW = (rowLen - 1) * adv;
    var yOff = rowsCount === 1 ? 0 : ((rowsCount - 1) / 2 - r) * rowGap;
    for (ci = start; ci < end; ci++){
      var ch = chars[ci];
      if (ch === " " || ch === "　" || ch === "\t"){ seq++; continue; }
      var c = makeCharMesh(ch, cs, ci * 1.37 + lineIdx * 0.71 + 0.3);
      if (!c){ seq++; continue; }
      var x = -rowW / 2 + (ci - start) * adv;
      c.baseX = x;
      c.baseY = yOff;
      c.baseZ = 0;
      c.offX = (hash1(ci * 3.1 + lineIdx * 7.7) - 0.5) * 2.0;
      c.offY = 0.8 + hash1(ci * 5.3 + lineIdx * 2.9) * 1.4;
      c.offZ = 0.5 + hash1(ci * 7.9 + lineIdx * 1.1) * 1.1;
      c.form = -0.04 - seq * 0.035;
      c.seed = hash1(ci * 11.3 + lineIdx * 4.4 + 0.7);
      c.ti = (times && isFinite(times[ci])) ? times[ci] : (line.t + (ci / Math.max(1, n)) * (line.dur > 0 ? line.dur : 3.2));
      c.sung = false;
      c.lastHit = -99;
      c.ch = ch;
      c.group.position.set(c.baseX + c.offX, c.baseY + c.offY, c.baseZ + c.offZ);
      c.group.scale.setScalar(0.72);
      c.group.rotation.z = (hash1(ci * 2.2) - 0.5) * 0.4;
      paintChar(c, false);
      group.add(c.group);
      out.push(c);
      seq++;
    }
  }
  if (!out.length){ textRoot.remove(group); return null; }
  lineSerial++;
  return {
    idx: lineIdx, group: group, chars: out, dead: false,
    t0: line.t, dur: line.dur, born: animT, serial: lineSerial
  };
}

function spawnCharDustWorld(c, count, spread, speed){
  if (!c || !c.group) return;
  var wx = textRoot.position.x + c.group.position.x;
  var wy = textRoot.position.y + c.group.position.y;
  var wz = textRoot.position.z + c.group.position.z + 0.10;
  spawnDust(wx, wy, wz, count, spread, speed, 1.0);
}

function updateLine(l, dt){
  if (!l || l.dead) return;
  var list = l.chars, i, c;
  for (i = 0; i < list.length; i++){
    c = list[i];
    if (c.form < 1) c.form = Math.min(1, c.form + dt / 0.9);
    var e = easeOutQuint(clamp01(c.form));
    var oe = 1 - e;
    var sway = Math.sin(animT * 0.85 + c.seed * 9.0) * 0.018 + (noise1(animT * 0.5 + c.seed * 7.0) - 0.5) * 0.028;
    var bob = Math.sin(animT * 0.65 + c.seed * 5.0) * 0.024;
    var buoy = c.sung ? 0.085 : 0;
    c.group.position.x = c.baseX + c.offX * oe + sway * (0.35 + e * 0.65);
    c.group.position.y = c.baseY + c.offY * oe + bob * (0.35 + e * 0.65);
    c.group.position.z = c.baseZ + c.offZ * oe + buoy;
    c.group.scale.setScalar(0.74 + 0.26 * e);
    var rotAmt = 0.5 + 0.5 * e;
    c.group.rotation.z = (hash1(c.seed * 13.1) - 0.5) * 0.22 * rotAmt + Math.sin(animT * 0.7 + c.seed * 8.0) * 0.018;
    c.group.rotation.x = Math.sin(animT * 0.55 + c.seed * 6.0) * 0.018;

    if (c.ti != null && isFinite(c.ti)){
      if (!c.sung && S.t >= c.ti - 0.03){
        c.sung = true;
        c.lastHit = animT;
        paintChar(c, true);
        spawnCharDustWorld(c, 7, 0.15, 0.45);
      } else if (c.sung && S.t < c.ti - 0.22){
        c.sung = false;
        paintChar(c, false);
      }
    }

    var hitGlow = c.sung ? Math.max(0, 1 - (animT - c.lastHit) * 2.2) : 0;
    var caust = 0.75 + 0.25 * Math.sin(animT * 1.7 + c.baseX * 3.1 + c.baseY * 2.0);
    c.mat.emissiveIntensity = (c.sung ? 0.65 : 0.30) * caust + hitGlow * 0.95;
  }
}

function purgeLine(l){
  if (!l) return;
  for (var i = 0; i < l.chars.length; i++){
    var c = l.chars[i];
    if (c.group && c.group.parent) c.group.parent.remove(c.group);
    try { if (c.mesh) c.mesh.dispose(); } catch(e){}
    try { if (c.mat) c.mat.dispose(); } catch(e){}
  }
  if (l.group && l.group.parent) l.group.parent.remove(l.group);
}

function killLine(l){
  if (!l || l.dead) return;
  l.dead = true;
  var list = l.chars, i, c;
  for (i = 0; i < list.length; i++){
    c = list[i];
    c.group.userData.dy = {
      t: 0,
      life: 1.35 + hash1(c.seed * 3.7 + lineSerial) * 0.9,
      vx: (c.baseX) * 0.16 + (hash1(c.seed * 5.1) - 0.5) * 0.55,
      vy: 0.45 + hash1(c.seed * 7.3) * 0.75,
      vz: 0.22 + hash1(c.seed * 9.9) * 0.55,
      rx: (hash1(c.seed * 2.2) - 0.5) * 1.4,
      ry: (hash1(c.seed * 4.4) - 0.5) * 1.2,
      rz: (hash1(c.seed * 6.6) - 0.5) * 1.6
    };
    c.mat.transparent = true;
    c.mat.opacity = 1;
    c.mat.needsUpdate = true;
    if (i % 3 === 0) spawnCharDustWorld(c, 2, 0.10, 0.35);
  }
  spawnDust(textRoot.position.x, textRoot.position.y, textRoot.position.z + 0.25, 34, 3.6, 0.5, 0.9);
  while (dyingLines.length >= 3) purgeLine(dyingLines.shift());
  dyingLines.push(l);
}

function updateDying(dt){
  for (var li = dyingLines.length - 1; li >= 0; li--){
    var l = dyingLines[li];
    var alive = false, i, c;
    for (i = 0; i < l.chars.length; i++){
      c = l.chars[i];
      var d = c.group.userData.dy;
      if (!d) continue;
      d.t += dt;
      var f = d.t / d.life;
      if (f >= 1){
        if (c.group.parent) c.group.parent.remove(c.group);
        try { if (c.mesh) c.mesh.dispose(); } catch(e){}
        try { if (c.mat) c.mat.dispose(); } catch(e){}
        c.group.userData.dy = null;
        continue;
      }
      alive = true;
      d.vy += 0.10 * dt;
      d.vx += Math.sin(animT * 1.7 + c.seed * 8.0) * 0.20 * dt;
      d.vz += Math.cos(animT * 1.3 + c.seed * 5.0) * 0.12 * dt;
      c.group.position.x += d.vx * dt;
      c.group.position.y += d.vy * dt;
      c.group.position.z += d.vz * dt;
      c.group.rotation.x += d.rx * dt;
      c.group.rotation.y += d.ry * dt;
      c.group.rotation.z += d.rz * dt;
      if (f > 0.45){
        var k = 1 - dt * 0.5;
        c.group.scale.multiplyScalar(k > 0 ? k : 0.9);
      }
      c.mat.opacity = clamp01(1 - Math.max(0, (f - 0.42) / 0.58));
    }
    if (!alive){
      if (l.group && l.group.parent) l.group.parent.remove(l.group);
      dyingLines.splice(li, 1);
    }
  }
}



/* ---------- 14) 粉笔尘 / 水中悬浮微粒 ---------- */
var DUST_N = 900;
var dustPos = null, dustSize = null, dustAlpha = null;
var dustLife = null, dustMax = null, dustVY = null, dustVX = null, dustVZ = null, dustSeed = null;

var DUST_VS = [
  "attribute float aSize;",
  "attribute float aAlpha;",
  "uniform float uScale;",
  "varying float vA;",
  "void main(){",
  "  vA = aAlpha;",
  "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
  "  gl_PointSize = clamp(aSize * uScale / max(0.4, -mv.z), 1.0, 90.0);",
  "  gl_Position = projectionMatrix * mv;",
  "}"
].join("\n");

var DUST_FS = [
  "precision highp float;",
  "uniform sampler2D uTex;",
  "uniform vec3 uColor;",
  "varying float vA;",
  "void main(){",
  "  float a = texture2D(uTex, gl_PointCoord).a * vA;",
  "  if (a < 0.003) discard;",
  "  gl_FragColor = vec4(uColor * a, a);",
  "}"
].join("\n");

function buildDust(){
  dustPos = new Float32Array(DUST_N * 3);
  dustSize = new Float32Array(DUST_N);
  dustAlpha = new Float32Array(DUST_N);
  dustLife = new Float32Array(DUST_N);
  dustMax = new Float32Array(DUST_N);
  dustVY = new Float32Array(DUST_N);
  dustVX = new Float32Array(DUST_N);
  dustVZ = new Float32Array(DUST_N);
  dustSeed = new Float32Array(DUST_N);
  var tex = makeDustTexture();
  dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: tex },
      uScale: { value: 900 },
      uColor: { value: new THREE.Color(0.92, 0.97, 0.94) }
    },
    vertexShader: DUST_VS,
    fragmentShader: DUST_FS,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(dustSize, 1));
  geo.setAttribute("aAlpha", new THREE.BufferAttribute(dustAlpha, 1));
  dustGeoRef = geo;
  var pts = new THREE.Points(geo, dustMat);
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  scene.add(pts);
}

function spawnDust(x, y, z, count, spread, speed, sizeMul){
  if (!dustLife || !isFinite(x) || !isFinite(y) || !isFinite(z)) return;
  var n = Math.min(48, Math.max(1, Math.floor(count)));
  for (var k = 0; k < n; k++){
    var idx = dustHead % DUST_N;
    dustHead++;
    var sp = isFinite(spread) ? spread : 0.2;
    dustPos[idx * 3] = x + (Math.random() - 0.5) * sp;
    dustPos[idx * 3 + 1] = y + (Math.random() - 0.5) * sp * 0.8;
    dustPos[idx * 3 + 2] = z + (Math.random() - 0.5) * sp;
    dustMax[idx] = 1.6 + Math.random() * 2.4;
    dustLife[idx] = dustMax[idx];
    dustVY[idx] = (0.10 + Math.random() * 0.34) * (isFinite(speed) ? speed : 1);
    dustVX[idx] = (Math.random() - 0.5) * 0.12;
    dustVZ[idx] = (Math.random() - 0.5) * 0.10;
    dustSeed[idx] = Math.random() * 10;
    dustSize[idx] = (0.018 + Math.random() * 0.042) * (sizeMul || 1);
    dustAlpha[idx] = 0;
  }
}

function updateDust(dt){
  if (!dustLife || !dustMat) return;
  for (var i = 0; i < DUST_N; i++){
    if (dustLife[i] <= 0){
      if (dustAlpha[i] !== 0) dustAlpha[i] = 0;
      continue;
    }
    dustLife[i] -= dt;
    if (dustLife[i] <= 0){ dustAlpha[i] = 0; continue; }
    var s = dustSeed[i];
    dustVY[i] += 0.018 * dt;
    dustPos[i * 3] += (dustVX[i] + Math.sin(animT * 1.1 + s) * 0.045) * dt;
    dustPos[i * 3 + 1] += dustVY[i] * dt;
    dustPos[i * 3 + 2] += (dustVZ[i] + Math.cos(animT * 0.9 + s * 1.7) * 0.035) * dt;
    var elapsed = dustMax[i] - dustLife[i];
    var a = Math.min(1, elapsed * 2.6) * Math.min(1, dustLife[i] / (dustMax[i] * 0.55)) * 0.8;
    dustAlpha[i] = a;
  }
  var geo = dustGeoRef;
  if (geo){
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }
}

var dustGeoRef = null;

/* ---------- 15) 气泡 ---------- */
function buildBubbles(){
  var tex = makeBubbleTexture();
  for (var i = 0; i < 96; i++){
    var mat = new THREE.SpriteMaterial({
      map: tex,
      color: 0xdcfaff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: false
    });
    var spr = new THREE.Sprite(mat);
    spr.visible = false;
    spr.scale.setScalar(0.06);
    scene.add(spr);
    bubblePool.push({ spr: spr, mat: mat, life: 0, max: 1, vy: 0, seed: 0, base: 0.06 });
  }
}

function spawnBubble(x, y, z, scl, vy){
  if (!bubblePool.length) return;
  var b = bubblePool[bubbleHead % bubblePool.length];
  bubbleHead++;
  b.life = 0.001;
  b.max = 3.2 + Math.random() * 4.4;
  b.vy = (isFinite(vy) ? vy : 0.4) * (0.8 + Math.random() * 0.5);
  b.seed = Math.random() * 10;
  b.base = isFinite(scl) ? scl : 0.06;
  b.spr.position.set(x, y, z);
  b.spr.visible = true;
  b.spr.scale.setScalar(b.base);
  b.mat.opacity = 0.62;
}

function burstBubbles(level){
  var lv = clamp01(level);
  var n = RM ? 3 : (4 + Math.floor(lv * 9));
  for (var i = 0; i < n; i++){
    spawnBubble(
      (Math.random() - 0.5) * 9.0,
      0.35 + Math.random() * 1.7,
      -7.2 + Math.random() * 9.4,
      0.025 + Math.random() * 0.055,
      0.32 + Math.random() * 0.55
    );
  }
  if (camPos && !RM){
    for (var j = 0; j < 4; j++){
      spawnBubble(
        camPos.x + (Math.random() - 0.5) * 2.4,
        0.15 + j * 0.24,
        camPos.z - 1.3 - Math.random() * 1.6,
        0.028 + Math.random() * 0.032,
        0.5 + Math.random() * 0.3
      );
    }
  }
}

function updateBubbles(dt){
  for (var i = 0; i < bubblePool.length; i++){
    var b = bubblePool[i];
    if (b.life <= 0) continue;
    b.life += dt;
    if (b.life >= b.max){
      b.life = 0;
      b.spr.visible = false;
      b.mat.opacity = 0;
      continue;
    }
    var p = b.spr.position;
    p.y += b.vy * dt;
    p.x += Math.sin(animT * 1.6 + b.seed * 7.0) * 0.11 * dt;
    p.z += Math.cos(animT * 1.15 + b.seed * 3.0) * 0.065 * dt;
    var f = b.life / b.max;
    b.mat.opacity = 0.62 * (1 - smoothstepJS(0.68, 1.0, f));
    b.spr.scale.setScalar(b.base * (0.88 + 0.12 * Math.sin(animT * 3.1 + b.seed * 5.0)));
  }
}

/* ---------- 16) 水下后处理：折射抖动 / 色差 / 泛光 / 颗粒 ---------- */
var COMP_VS = [
  "varying vec2 vUv;",
  "void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"
].join("\n");

var COMP_FS = [
  "precision highp float;",
  "varying vec2 vUv;",
  "uniform sampler2D uTex;",
  "uniform vec2 uRes;",
  "uniform float uTime;",
  "uniform float uBass;",
  "uniform float uBeat;",
  "uniform float uTreble;",
  "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
  "void main(){",
  "  vec2 c = vUv - 0.5;",
  "  float r = length(c);",
  "  vec2 uv = vUv;",
  "  float w = 0.0012 + uBass * 0.0022 + uBeat * 0.0014;",
  "  uv.x += sin(vUv.y * 15.0 + uTime * 1.25) * w + sin(vUv.y * 33.0 - uTime * 0.72) * w * 0.55;",
  "  uv.y += sin(vUv.x * 12.0 - uTime * 1.05) * w * 0.9 + sin(vUv.x * 28.0 + uTime * 0.9) * w * 0.45;",
  "  vec2 dir = normalize(c + vec2(0.0001));",
  "  float ca = 0.0007 + uBeat * 0.0024 + uTreble * 0.0011;",
  "  vec3 col;",
  "  col.r = texture2D(uTex, uv + dir * ca).r;",
  "  col.g = texture2D(uTex, uv).g;",
  "  col.b = texture2D(uTex, uv - dir * ca).b;",
  "  vec3 bl = vec3(0.0);",
  "  float rad = 2.2 / max(1.0, uRes.y);",
  "  for (int i = 0; i < 8; i++){",
  "    float an = float(i) * 0.785398;",
  "    vec2 o = vec2(cos(an), sin(an)) * rad * (1.0 + uBeat * 0.5);",
  "    vec3 s1 = texture2D(uTex, uv + o).rgb;",
  "    vec3 s2 = texture2D(uTex, uv + o * 2.5).rgb;",
  "    bl += max(vec3(0.0), s1 - vec3(0.44)) + max(vec3(0.0), s2 - vec3(0.60)) * 0.55;",
  "  }",
  "  bl /= 8.0;",
  "  col += bl * (0.40 + uBass * 0.35);",
  "  col *= vec3(0.93, 1.01, 1.035);",
  "  col += vec3(0.012, 0.045, 0.055) * (1.0 - smoothstep(0.0, 0.75, r));",
  "  col *= 1.0 - smoothstep(0.34, 0.94, r) * 0.56;",
  "  col *= 0.982 + 0.018 * sin(vUv.y * uRes.y * 1.42);",
  "  col += (hash(vUv * uRes + fract(uTime) * 53.0) - 0.5) * 0.020;",
  "  col = max(col, vec3(0.0));",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

function buildPost(){
  var w = Math.max(1, Math.round(W * DPR));
  var h = Math.max(1, Math.round(H * DPR));
  var rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false
  });
  var u = {
    uTex: { value: rt.texture },
    uRes: { value: new THREE.Vector2(w, h) },
    uTime: { value: 0 },
    uBass: { value: 0 },
    uBeat: { value: 0 },
    uTreble: { value: 0 }
  };
  var mat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: COMP_VS,
    fragmentShader: COMP_FS,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  var ps = new THREE.Scene();
  var pc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  ps.add(quad);
  post = { scene: ps, cam: pc, mat: mat, uniforms: u, rt: rt, w: w, h: h };
}

function updatePost(dt){
  if (!post) return;
  post.uniforms.uTime.value = animT;
  post.uniforms.uBass.value = RM ? liveBass * 0.4 : liveBass;
  post.uniforms.uBeat.value = RM ? beatPulse * 0.35 : beatPulse;
  post.uniforms.uTreble.value = RM ? liveTreble * 0.4 : liveTreble;
}

/* ---------- 17) 摄像机：水下阻尼 / 指数缓动 / 微呼吸 ---------- */
function springV(cur, vel, tx, ty, tz, k, dmp, dt){
  vel.x += ((tx - cur.x) * k - vel.x * dmp) * dt;
  vel.y += ((ty - cur.y) * k - vel.y * dmp) * dt;
  vel.z += ((tz - cur.z) * k - vel.z * dmp) * dt;
  cur.x += vel.x * dt;
  cur.y += vel.y * dt;
  cur.z += vel.z * dt;
}

function pickShot(idx){
  var seq = [0, 3, 1, 4, 2];
  var i = Math.abs(Math.floor(idx)) % seq.length;
  return seq[i];
}

function startGlance(idx){
  glanceMode = ((Math.abs(Math.floor(idx)) % 2) + 2) % 2;
  glanceAmt = RM ? 0.30 : 0.92;
  glanceHold = 0.16;
  camKick = Math.max(camKick, RM ? 0.08 : 0.34);
  if (camVel && !RM){
    camVel.y += 0.22;
    camVel.x += (hash1(idx * 3.7) - 0.5) * 0.35;
  }
  if (camLookVel && !RM) camLookVel.y += 0.30;
}

function updateCamera(dt){
  if (!camPos || !camLook || !camera) return;
  var shot = SHOTS[shotIndex % SHOTS.length];
  var prog = 0;
  if (curLine){
    var d = curLine.dur > 0 ? curLine.dur : 3.2;
    prog = clamp01((S.t - curLine.t0) / d);
  }
  var mot = RM ? 0.35 : 1.0;
  var nx = (noise1(animT * 0.23 + 1.7) - 0.5) * 0.16 * mot;
  var ny = (noise1(animT * 0.19 + 5.3) - 0.5) * 0.10 * mot;
  var nz = (noise1(animT * 0.21 + 9.1) - 0.5) * 0.14 * mot;
  var tx = shot.p[0] + nx;
  var ty = shot.p[1] + ny + Math.sin(animT * 0.55) * 0.02 * mot;
  var tz = shot.p[2] + nz - prog * 0.8;

  var ga = glanceAmt * (RM ? 0.45 : 1.0);
  var lx = shot.l[0] + (glanceMode === 1 ? 2.4 * ga : 0);
  var ly = shot.l[1] + (glanceMode === 0 ? 2.0 * ga : 0) + ny * 0.3;
  var lz = shot.l[2];

  springV(camPos, camVel, tx, ty, tz, 26, 10, dt);
  springV(camLook, camLookVel, lx, ly, lz, 20, 9, dt);

  var kick = (window.__liziShake === false) ? 0 : camKick;
  camera.position.set(camPos.x, camPos.y + kick * 0.012, camPos.z + kick * 0.03);
  camera.lookAt(camLook.x, camLook.y + kick * 0.008, camLook.z);
  var roll = Math.sin(animT * 0.31) * 0.006 * mot +
    (glanceMode === 1 ? 0.014 * ga : 0) +
    Math.sin(animT * 0.9 + 2.0) * 0.002 * mot;
  camera.rotation.z += roll;

  var fovT = (IS_PORTRAIT ? 72 : 56) + kick * 1.5;
  if (Math.abs(camera.fov - fovT) > 0.001){
    camera.fov += (fovT - camera.fov) * Math.min(1, dt * 5);
    camera.updateProjectionMatrix();
  }

  if (glanceHold > 0) glanceHold -= dt;
  else glanceAmt *= Math.pow(0.035, dt);
  if (glanceAmt < 0.002) glanceAmt = 0;
}

/* ---------- 18) 场景实况呼吸 ---------- */
var ambDustTimer = 0, ambBubbleTimer = 0, peelTimer = 0;

function updateSceneFX(dt){
  beatPulse *= Math.pow(0.02, dt);
  camKick *= Math.pow(0.015, dt);
  flashAmt *= Math.pow(0.03, dt);
  if (RM){ beatPulse *= 0.55; camKick *= 0.4; }

  var t = animT;
  if (beamMat){
    beamMat.uniforms.uTime.value = t;
    beamMat.uniforms.uAlpha.value = (0.20 + liveBass * 0.16 + beatPulse * 0.10) * (RM ? 0.7 : 1);
  }
  if (surfMat){
    surfMat.uniforms.uTime.value = t;
    surfMat.uniforms.uAmp.value = 0.8 + liveBass * 0.55 + beatPulse * 0.25;
  }
  if (winMat) winMat.uniforms.uTime.value = t;
  for (var i = 0; i < curtainMats.length; i++){
    curtainMats[i].uniforms.uTime.value = t;
  }
  for (var j = 0; j < causticMats.length; j++){
    causticMats[j].uniforms.uTime.value = t;
    causticMats[j].uniforms.uAmp.value = 0.62 + liveBass * 0.55 + beatPulse * 0.35;
  }

  var mot = RM ? 0.35 : 1;
  for (var f = 0; f < floaters.length; f++){
    var fl = floaters[f];
    var o = fl.obj;
    o.position.x = fl.baseX + Math.sin(t * 0.27 + fl.seed * 2.1) * fl.amp * 0.8 * mot;
    o.position.y = fl.baseY + Math.sin(t * fl.spd + fl.seed) * fl.amp * mot;
    o.position.z = fl.baseZ + Math.cos(t * 0.23 + fl.seed * 1.7) * fl.amp * 0.7 * mot;
    o.rotation.x = fl.rx + Math.sin(t * 0.31 + fl.seed) * fl.rotAmp * mot;
    o.rotation.y = fl.ry + t * fl.spin * mot;
    o.rotation.z = fl.rz + Math.cos(t * 0.26 + fl.seed * 1.3) * fl.rotAmp * mot;
  }

  if (warmLight) warmLight.intensity = 0.62 + liveBass * 0.4 + beatPulse * 0.30;
  if (sunLight) sunLight.intensity = 1.06 + liveMid * 0.30 + beatPulse * 0.12;
  if (fillLight) fillLight.intensity = 0.44 + liveTreble * 0.16;

  ambDustTimer -= dt;
  if (ambDustTimer <= 0){
    ambDustTimer = 0.10 + Math.random() * 0.10;
    spawnDust(
      -5 + Math.random() * 10,
      0.8 + Math.random() * 6.4,
      -8.2 + Math.random() * 12.0,
      1, 0.35, 0.28, 0.62
    );
  }
  ambBubbleTimer -= dt;
  if (ambBubbleTimer <= 0){
    ambBubbleTimer = 0.34 + Math.random() * 0.5;
    spawnBubble(
      2.8 + Math.random() * 4.1,
      0.4 + Math.random() * 1.2,
      -7 + Math.random() * 9,
      0.018 + Math.random() * 0.035,
      0.28 + Math.random() * 0.30
    );
  }

  if (curLine && !curLine.dead && curLine.chars.length){
    peelTimer -= dt;
    if (peelTimer <= 0){
      peelTimer = 0.22 + Math.random() * 0.25;
      var list = curLine.chars;
      var pick = list[Math.floor(Math.random() * list.length)];
      if (pick && pick.sung) spawnCharDustWorld(pick, 1, 0.07, 0.35);
    }
  }
}

function renderScene(){
  if (!renderer || !scene || !camera || !post) return;
  renderer.setRenderTarget(post.rt);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.render(post.scene, post.cam);
}

/* ---------- 19) HUD / 空态 ---------- */
function setEmpty(on){
  if (!emptyEl) return;
  emptyEl.className = on ? "on" : "";
}

function setSongText(){
  if (!wmEl) return;
  var s = songName ? ("LIZI · " + songName) : "LIZI · 水底教室";
  if (songArtists) s += " — " + songArtists;
  wmEl.textContent = s;
}

function updateHUD(force){
  var n = nowMs();
  if (!force && n - lastHudReal < 90) return;
  lastHudReal = n;
  var t = Math.max(0, isFinite(S.t) ? S.t : 0);
  var mm = Math.floor(t / 60);
  var ss = Math.floor(t) % 60;
  var ff = Math.floor((t - Math.floor(t)) * 30) % 30;
  if (tcEl) tcEl.textContent = pad2(mm) + ":" + pad2(ss) + ":" + pad2(ff);
  if (progFillEl){
    if (duration > 0) progFillEl.style.transform = "scaleX(" + clamp01(t / duration).toFixed(4) + ")";
    else progFillEl.style.transform = "scaleX(0)";
  }
  if (blEl){
    blEl.textContent = "617 · UNDERWATER CLASSROOM · " + (S.playing ? "SUNBEAM" : "ADRIFT");
  }
  if (acTxtEl){
    acTxtEl.textContent = "CAUSTIC · " + (liveBpm > 0 ? Math.round(liveBpm) + " BPM" : "∞ BPM");
  }
  if (acDotEl){
    var r = Math.round(accent.r), g = Math.round(accent.g), b = Math.round(accent.b);
    acDotEl.style.background = "rgb(" + r + "," + g + "," + b + ")";
    acDotEl.style.boxShadow = "0 0 10px rgba(" + r + "," + g + "," + b + ",.9)";
  }
}

function sanitizeAccent(a){
  var fallback = { r: 140, g: 200, b: 215 };
  if (!Array.isArray(a) || a.length < 3) return fallback;
  var r = Number(a[0]), g = Number(a[1]), b = Number(a[2]);
  if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return fallback;
  r = Math.round(clampN(r, 0, 255));
  g = Math.round(clampN(g, 0, 255));
  b = Math.round(clampN(b, 0, 255));
  if (r + g + b < 30) return fallback;
  return { r: r, g: g, b: b };
}

/* ---------- 20) init / 行调度 ---------- */
function applyInit(){
  if (!glReady){ pendingInit = true; return; }
  if (curLine){ killLine(curLine); curLine = null; }
  if (S.lines.length === 0){
    S.idx = -1;
    setEmpty(true);
    updateHUD(1);
    return;
  }
  setEmpty(false);
  var want = idxAt(S.t);
  S.idx = want;
  if (want >= 0){
    curLine = buildLine(want);
    shotIndex = pickShot(want);
    startGlance(want);
  }
  updateHUD(1);
}

function handleWant(want){
  if (!gotInit) return;
  if (S.lines.length === 0){
    if (curLine){ killLine(curLine); curLine = null; }
    S.idx = -1;
    return;
  }
  if (want === S.idx) return;
  S.idx = want;
  if (want < 0){
    if (curLine){ killLine(curLine); curLine = null; }
    return;
  }
  if (curLine){ killLine(curLine); curLine = null; }
  curLine = buildLine(want);
  shotIndex = pickShot(want);
  startGlance(want);
}

/* ---------- 21) 主循环 ---------- */
function frame(now){
  var js0 = nowMs();
  try {
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    animT += dt * (S.playing ? 1.0 : 0.35) * (RM ? 0.65 : 1.0);

    var want = idxAt(S.t);
    if (glReady && camera && scene){
      handleWant(want);
      updateCamera(dt);
      if (curLine) updateLine(curLine, dt);
      updateDying(dt);
      updateSceneFX(dt);
      updateBubbles(dt);
      updateDust(dt);
      updatePost(dt);
      renderScene();
    } else {
      S.idx = want;
    }
    updateHUD(0);
  } catch(e){
    reportErr(e);
  }
  S.js = nowMs() - js0;
  S.frames++;
  requestAnimationFrame(frame);
}

/* ---------- 22) 消息 ---------- */
window.addEventListener("message", function(ev){
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      gotInit = true;
      S.lines = normLines(p.lines);
      accent = sanitizeAccent(p.accent);

      songName = "";
      songArtists = "";
      if (p.song && typeof p.song === "object"){
        if (typeof p.song.name === "string" && p.song.name) songName = p.song.name;
        var art = p.song.artists;
        if (Array.isArray(art)){
          var parts = [], ai, av;
          for (ai = 0; ai < art.length; ai++){
            av = art[ai];
            if (typeof av === "string" && av) parts.push(av);
            else if (av && typeof av === "object" && typeof av.name === "string" && av.name) parts.push(av.name);
          }
          songArtists = parts.join(" / ");
        } else if (typeof art === "string"){
          songArtists = art;
        }
      }
      var dur = Number(p.duration);
      duration = (isFinite(dur) && dur > 0) ? dur : 0;
      S.playing = (typeof p.playing === "boolean") ? p.playing : true;
      setSongText();

      if (glReady) applyInit();
      else pendingInit = true;
      updateHUD(1);

    } else if (d.type === "tick"){
      var tt = Number(p.time);
      if (isFinite(tt)) S.t = tt;
      if (typeof p.playing === "boolean") S.playing = p.playing;

    } else if (d.type === "beat"){
      var lv = clamp01(p.level);
      var strong = (lv > 0.5) || (p.index === 0 && lv > 0.28);
      beatPulse = Math.max(beatPulse, strong ? (0.42 + lv * 0.85) : (0.14 + lv * 0.24));
      camKick = Math.max(camKick, strong ? (0.12 + lv * 0.42) : 0.05);
      flashAmt = Math.max(flashAmt, 0.10 + lv * 0.30);
      if (glReady) burstBubbles(lv);

    } else if (d.type === "live"){
      liveBass = clamp01(p.bass);
      liveMid = clamp01(p.mid);
      liveTreble = clamp01(p.treble);
      liveLevel = clamp01(p.level);
      var bp = Number(p.bpm);
      if (isFinite(bp) && bp > 0) liveBpm = bp;
      if (typeof p.playing === "boolean") S.playing = p.playing;

    } else if (d.type === "setting"){
      /* 本形态不声明设置面板 */
    }
  } catch(e){
    reportErr(e);
  }
});

/* ---------- 23) 输入转发 ---------- */
var lastAct = 0;
function pingActivity(){
  var n = nowMs();
  if (n - lastAct < 140) return;
  lastAct = n;
  try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch(e){}
}
window.addEventListener("pointermove", pingActivity, { passive: true });
window.addEventListener("pointerdown", pingActivity, { passive: true });
window.addEventListener("touchstart", pingActivity, { passive: true });
window.addEventListener("wheel", pingActivity, { passive: true });
window.addEventListener("keydown", function(ev){
  pingActivity();
  if (ev && (ev.key === " " || ev.code === "Space")){
    try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch(e){}
    try { ev.preventDefault(); } catch(e){}
  }
});

/* ---------- 24) 适配 ---------- */
function applySize(){
  ASPECT = W / Math.max(1, H);
  IS_PORTRAIT = ASPECT < 0.92;
  if (camera){
    camera.aspect = ASPECT;
    camera.fov = IS_PORTRAIT ? 72 : 56;
    camera.updateProjectionMatrix();
  }
  if (renderer){
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
  }
  if (post){
    var pw = Math.max(1, Math.round(W * DPR));
    var ph = Math.max(1, Math.round(H * DPR));
    post.w = pw; post.h = ph;
    post.rt.setSize(pw, ph);
    post.uniforms.uRes.value.set(pw, ph);
  }
  if (dustMat) dustMat.uniforms.uScale.value = H * DPR * 0.9;
}
window.addEventListener("resize", function(){
  readSize();
  applySize();
});

/* ---------- 25) GL 启动（ready 之后） ---------- */
function bootGL(){
  if (glReady) return;
  if (!readySent) sendReady();
  try {
    readSize();
    renderer = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    renderer.setClearColor(0x051c27, 1);
    if (THREE.ColorManagement) THREE.ColorManagement.enabled = false;
    if ("outputColorSpace" in renderer && THREE.LinearSRGBColorSpace){
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    }
    renderer.toneMapping = (THREE.NoToneMapping != null) ? THREE.NoToneMapping : 0;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a4258, 0.026);
    camera = new THREE.PerspectiveCamera(IS_PORTRAIT ? 72 : 56, ASPECT, 0.05, 130);

    BOX = new THREE.BoxGeometry(1, 1, 1);

    buildLights();
    buildBackground();
    buildSurface();
    buildBeams();
    buildRoom();
    buildBubbles();
    buildDust();
    buildPost();

    camPos = new THREE.Vector3(SHOTS[0].p[0], SHOTS[0].p[1], SHOTS[0].p[2]);
    camLook = new THREE.Vector3(SHOTS[0].l[0], SHOTS[0].l[1], SHOTS[0].l[2]);
    camVel = new THREE.Vector3();
    camLookVel = new THREE.Vector3();
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    applySize();
    glReady = true;

    if (pendingInit){
      pendingInit = false;
      applyInit();
    }
  } catch(e){
    reportErr(e);
  }
}

/* ---------- 26) 启动 ---------- */
setTimeout(bootGL, 90);
requestAnimationFrame(frame);


})();
