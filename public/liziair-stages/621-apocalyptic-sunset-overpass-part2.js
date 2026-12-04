

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '末日高架桥',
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
   621 · 末日高架桥 / APOCALYPTIC SUNSET OVERPASS
   血橙色残阳沉入海面，断裂的跨海高架悬在废土之上。
   歌词不是屏幕字幕：每一个字都是横立/矗立在远侧断桥桥面与
   钢梁之间的巨型锈蚀金属块字——由数千块喂过逆光的真实方块
   焊成，有厚度、有体积、会投下长影，会被桥墩、钢筋、藤蔓与
   蒲公英遮挡；换句时旧字风化、被风从字面上剥成金尘塌进桥缝，
   新字从落日深处的桥面被推过来。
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
function easeInOutCubic(t){
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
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

/* ---------- 6) 场景常量 / 全局状态 ---------- */
var DECK_W = 34, DECK_TH = 1.1;
var GAP_A = -18, GAP_B = -34;          /* 断口：近端 z=-18，远端 z=-34 */
var LYR_Z = -46;                        /* 歌词所在的远侧断桥 */
var SUN_X = 0, SUN_Y = 3.0, SUN_Z = -300;
var SUN_R = 44;
var GFONT_STACK = '"PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans SC",sans-serif';
var GSZ = 160, GFONT = 132, GSTEP = 4;

function deckTopY(z){ return 1.6 - z * 0.055; }

var glReady = false, pendingInit = false, gotInit = false;
var renderer = null, scene = null, camera = null, post = null;
var animT = 0, lastNow = nowMs();
var accent = { r: 255, g: 90, b: 40 };
var songName = "", songArtists = "", duration = 0;
var liveBass = 0, liveMid = 0, liveTreble = 0, liveLevel = 0, liveBpm = 0;
var beatPulse = 0, camKick = 0, glareAmt = 0, gustAmt = 0;
var curLine = null, dying = [];
var lineSerial = 0;
var letterRoot = null;
var glyphCache = {};
var relayout = false, lastHudReal = 0;

var tempV = null, tempV2 = null, tempV3 = null;
var camPosCur = null, camLookCur = null;
var camPosTgt = null, camLookTgt = null;
var leapT = 999, leapDur = 2.5, leapActive = false;
var camRoll = 0;

var U_TIME = { value: 0 };
var U_ACCENT = { value: null };
var U_PERSP = { value: 860 };
var U_PR = { value: 1 };
var U_BASS = { value: 0 };
var U_BEAT = { value: 0 };
var U_TREBLE = { value: 0 };
var U_GLARE = { value: 0 };

var LETTER_GEO = null;
var dustGeo = null, dustMat = null, dustPts = null;
var dustPos = null, dustVel = null, dustLife = null, dustMax = null, dustSeed = null, dustSize = null, dustCount = 0, dustCursor = 0;
var dandGeo = null, dandMat = null, dandPts = null;
var dandPos = null, dandVel = null, dandSeed = null, dandCount = 0;
var mistSprites = [];
var skyMat = null, seaMat = null;
var figureGroup = null, coatMesh = null, fireSprite = null;
var sunLight = null, fillLight = null, coolFill = null, hemiLight = null;
var rayGroup = null;

/* ---------- 7) 着色器 ---------- */
var SKY_VS = [
  "varying vec3 vDir;",
  "void main(){",
  "  vDir = normalize(position);",
  "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
  "}"
].join("\n");

var SKY_FS = [
  "precision highp float;",
  "varying vec3 vDir;",
  "uniform float uTime;",
  "uniform vec3 uAccent;",
  "uniform vec3 uSunDir;",
  "uniform float uGlare;",
  "void main(){",
  "  vec3 d = normalize(vDir);",
  "  float h = clamp(d.y, -0.30, 1.0);",
  "  float sunD = max(0.0, dot(d, uSunDir));",
  "  vec3 cHor = vec3(0.94, 0.30, 0.045);",
  "  vec3 cLow = vec3(0.55, 0.12, 0.035);",
  "  vec3 cMid = vec3(0.225, 0.055, 0.030);",
  "  vec3 cTop = vec3(0.048, 0.016, 0.020);",
  "  vec3 col = mix(cHor, cMid, smoothstep(0.015, 0.24, h));",
  "  col = mix(col, cTop, smoothstep(0.24, 0.78, h));",
  "  col = mix(cLow, col, smoothstep(-0.16, 0.02, h));",
  "  float band = exp(-abs(h + 0.004) * 23.0);",
  "  col += vec3(1.0, 0.32, 0.05) * band * 0.58;",
  "  float gl = pow(sunD, 6.0);",
  "  col += vec3(1.0, 0.28, 0.045) * gl * (0.42 + uGlare * 0.65);",
  "  col += vec3(1.0, 0.58, 0.18) * pow(sunD, 34.0) * (0.55 + uGlare * 0.9);",
  "  float discR = 0.9890;",
  "  float disc = smoothstep(discR - 0.0045, discR + 0.0010, sunD);",
  "  float inner = smoothstep(discR, 0.9995, sunD);",
  "  vec3 sunCol = mix(vec3(1.0, 0.21, 0.015), vec3(1.0, 0.70, 0.30), inner);",
  "  sunCol *= 0.90 + 0.10 * sin(d.x * 190.0 + d.y * 130.0 + uTime * 0.10);",
  "  col = mix(col, sunCol, disc * 0.97);",
  "  col += vec3(1.0, 0.34, 0.05) * pow(sunD, 140.0) * 0.85;",
  "  float bandN = sin(h * 44.0 + sin(d.x * 2.4 + uTime * 0.010) * 2.0 + d.z * 1.7);",
  "  float ash = smoothstep(0.52, 1.0, bandN) * smoothstep(-0.02, 0.09, h) * (1.0 - smoothstep(0.16, 0.36, h));",
  "  col = mix(col, vec3(0.055, 0.017, 0.013), ash * 0.56);",
  "  float band2 = sin(h * 17.0 - d.x * 1.4 + sin(d.z * 1.9 + uTime * 0.006) * 1.5);",
  "  float ash2 = smoothstep(0.62, 1.0, band2) * smoothstep(0.05, 0.20, h) * (1.0 - smoothstep(0.25, 0.55, h));",
  "  col = mix(col, vec3(0.09, 0.025, 0.016), ash2 * 0.30);",
  "  col += uAccent * 0.025 * smoothstep(0.15, 0.85, h);",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

var SEA_VS = [
  "varying vec3 vW;",
  "void main(){",
  "  vec4 wp = modelMatrix * vec4(position, 1.0);",
  "  vW = wp.xyz;",
  "  gl_Position = projectionMatrix * viewMatrix * wp;",
  "}"
].join("\n");

var SEA_FS = [
  "precision highp float;",
  "varying vec3 vW;",
  "uniform float uTime;",
  "uniform float uBass;",
  "uniform float uBeat;",
  "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
  "void main(){",
  "  vec2 p = vW.xz;",
  "  float z = -p.y;",
  "  float haze = smoothstep(60.0, 340.0, z);",
  "  float w1 = sin(p.x * 0.55 + uTime * 0.55 + sin(p.y * 0.18) * 1.6);",
  "  float w2 = sin(p.x * 1.7 - uTime * 0.90 + p.y * 0.31);",
  "  float w3 = sin(p.x * 4.3 + uTime * 1.70 + p.y * 0.75);",
  "  float waves = (w1 * 0.5 + w2 * 0.3 + w3 * 0.2) * 0.5 + 0.5;",
  "  float colW = 10.0 + z * 0.055;",
  "  float cx = p.x + sin(p.y * 0.06 + uTime * 0.20) * 2.5;",
  "  float col = exp(-pow(cx / colW, 2.0));",
  "  float spark = pow(max(0.0, w3 * 0.5 + 0.5), 18.0) * (0.35 + 0.65 * hash(floor(p * 1.7)));",
  "  vec3 base = mix(vec3(0.040, 0.016, 0.016), vec3(0.145, 0.042, 0.020), smoothstep(0.0, 0.6, haze));",
  "  vec3 molten = vec3(1.0, 0.32, 0.045) * (0.42 + 1.05 * spark) * (0.66 + 0.62 * col);",
  "  vec3 colr = base + molten * col * (0.55 + 0.35 * uBass) * (1.0 - haze * 0.30);",
  "  colr += vec3(1.0, 0.24, 0.03) * pow(col, 2.0) * 0.24;",
  "  colr += vec3(1.0, 0.45, 0.10) * spark * uBeat * 0.28 * col;",
  "  colr = mix(colr, vec3(0.52, 0.15, 0.045), haze * 0.78);",
  "  gl_FragColor = vec4(colr, 1.0);",
  "}"
].join("\n");

var DUST_VS = [
  "attribute float aSize;",
  "attribute float aSeed;",
  "attribute float aLife;",
  "uniform float uPersp;",
  "uniform float uPR;",
  "uniform float uTime;",
  "varying float vA;",
  "varying float vSeed;",
  "void main(){",
  "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
  "  float tw = 0.62 + 0.38 * sin(uTime * (0.7 + aSeed * 2.1) + aSeed * 31.0);",
  "  vA = aLife * tw;",
  "  vSeed = aSeed;",
  "  gl_PointSize = clamp(aSize * uPR * (uPersp / max(0.5, -mv.z)), 1.0, 28.0);",
  "  gl_Position = projectionMatrix * mv;",
  "}"
].join("\n");

var DUST_FS = [
  "precision highp float;",
  "varying float vA;",
  "varying float vSeed;",
  "void main(){",
  "  vec2 q = gl_PointCoord - 0.5;",
  "  float d = length(q);",
  "  float a = smoothstep(0.5, 0.0, d);",
  "  a = a * a;",
  "  vec3 c = mix(vec3(1.0, 0.40, 0.09), vec3(1.0, 0.80, 0.42), vSeed);",
  "  c += vec3(1.0, 0.60, 0.22) * pow(max(0.0, 1.0 - d * 2.0), 3.0) * 0.65;",
  "  gl_FragColor = vec4(c, a * vA);",
  "}"
].join("\n");

var DAND_VS = [
  "attribute float aSize;",
  "attribute float aSeed;",
  "attribute float aAlpha;",
  "uniform float uPersp;",
  "uniform float uPR;",
  "varying float vSeed;",
  "varying float vAlpha;",
  "void main(){",
  "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
  "  vSeed = aSeed;",
  "  vAlpha = aAlpha;",
  "  gl_PointSize = clamp(aSize * uPR * (uPersp / max(0.5, -mv.z)), 1.0, 64.0);",
  "  gl_Position = projectionMatrix * mv;",
  "}"
].join("\n");

var DAND_FS = [
  "precision highp float;",
  "uniform sampler2D uMap;",
  "uniform float uTime;",
  "varying float vSeed;",
  "varying float vAlpha;",
  "void main(){",
  "  vec2 q = gl_PointCoord - 0.5;",
  "  float ang = vSeed * 6.2831 + uTime * 0.30;",
  "  float ca = cos(ang), sa = sin(ang);",
  "  vec2 rq = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);",
  "  vec4 tex = texture2D(uMap, rq + 0.5);",
  "  float a = tex.a * vAlpha;",
  "  if (a < 0.008) discard;",
  "  gl_FragColor = vec4(vec3(1.0, 0.945, 0.835), a);",
  "}"
].join("\n");

var COMP_VS = [
  "varying vec2 vUv;",
  "void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"
].join("\n");

var COMP_FS = [
  "precision highp float;",
  "varying vec2 vUv;",
  "uniform sampler2D uTex;",
  "uniform vec2 uRes;",
  "uniform vec2 uSun;",
  "uniform float uTime;",
  "uniform float uBass;",
  "uniform float uBeat;",
  "uniform float uTreble;",
  "uniform float uGlare;",
  "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
  "void main(){",
  "  vec2 c = vUv - 0.5;",
  "  float r = length(c);",
  "  vec2 uv = vUv;",
  "  float wob = 0.00055 + uBass * 0.0011 + uBeat * 0.0016;",
  "  uv.x += sin(vUv.y * 15.0 + uTime * 0.60) * wob;",
  "  uv.y += sin(vUv.x * 12.0 - uTime * 0.47) * wob * 0.8;",
  "  vec2 dir = normalize(c + vec2(0.0001));",
  "  float ca = 0.00055 + uBeat * 0.0022 + uTreble * 0.0011;",
  "  vec3 col;",
  "  col.r = texture2D(uTex, uv + dir * ca).r;",
  "  col.g = texture2D(uTex, uv).g;",
  "  col.b = texture2D(uTex, uv - dir * ca).b;",
  "  vec3 bl = vec3(0.0);",
  "  float rad = 2.4 / max(1.0, uRes.y);",
  "  for (int i = 0; i < 10; i++){",
  "    float an = float(i) * 0.628318 + 0.31;",
  "    vec2 o = vec2(cos(an), sin(an)) * rad * (1.0 + uBeat * 0.70);",
  "    vec3 s1 = texture2D(uTex, uv + o).rgb;",
  "    vec3 s2 = texture2D(uTex, uv + o * 3.1).rgb;",
  "    bl += max(vec3(0.0), s1 - vec3(0.34)) + max(vec3(0.0), s2 - vec3(0.52)) * 0.60;",
  "  }",
  "  bl /= 10.0;",
  "  col += bl * (0.42 + uBass * 0.34 + uBeat * 0.28 + uGlare * 0.18);",
  "  vec2 sd = (vUv - uSun) * vec2(uRes.x / max(1.0, uRes.y), 1.0);",
  "  float sdist = length(sd);",
  "  float veil = exp(-sdist * sdist * 1.55);",
  "  col += vec3(1.0, 0.34, 0.06) * veil * (0.20 + uGlare * 0.34 + uBeat * 0.12);",
  "  float streak = exp(-abs(vUv.y - uSun.y) * 96.0) * exp(-abs(vUv.x - uSun.x) * 3.2);",
  "  col += vec3(1.0, 0.28, 0.05) * streak * (0.10 + uGlare * 0.14 + uBeat * 0.10);",
  "  float edge = smoothstep(0.40, 0.98, r);",
  "  col += vec3(1.0, 0.25, 0.045) * edge * (0.075 + uGlare * 0.04);",
  "  col *= 1.0 - smoothstep(0.26, 0.94, r) * 0.58;",
  "  float lum = dot(col, vec3(0.299, 0.587, 0.114));",
  "  col += vec3(0.022, 0.0075, 0.0035) * (1.0 - smoothstep(0.0, 0.55, lum));",
  "  col *= vec3(1.02, 0.985, 0.955);",
  "  col *= 0.985 + 0.015 * sin(vUv.y * uRes.y * 1.30);",
  "  col += (hash(vUv * uRes + fract(uTime) * 57.0) - 0.5) * 0.030;",
  "  col = max(col, vec3(0.0));",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

/* ---------- 8) 程序化纹理（零外部请求） ---------- */
function makeSoftTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    var g = c.getContext("2d");
    if (!g) return null;
    var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, "rgba(255,255,255,1)");
    rg.addColorStop(0.18, "rgba(255,255,255,.88)");
    rg.addColorStop(0.52, "rgba(255,255,255,.26)");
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

function makeGlowTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var g = c.getContext("2d");
    if (!g) return null;
    var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, "rgba(255,244,220,1)");
    rg.addColorStop(0.10, "rgba(255,220,160,.92)");
    rg.addColorStop(0.30, "rgba(255,150,70,.46)");
    rg.addColorStop(0.62, "rgba(210,80,30,.14)");
    rg.addColorStop(1, "rgba(120,30,10,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  } catch(e){ return null; }
}

function makeMistTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 256; c.height = 128;
    var g = c.getContext("2d");
    if (!g) return null;
    g.clearRect(0, 0, 256, 128);
    for (var i = 0; i < 7; i++){
      var cx = 40 + i * 30 + (hash1(i * 4.7) - 0.5) * 22;
      var cy = 60 + (hash1(i * 8.1 + 2) - 0.5) * 26;
      var rr = 32 + hash1(i * 5.9 + 7) * 32;
      var rg = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
      rg.addColorStop(0, "rgba(255,255,255,.20)");
      rg.addColorStop(0.55, "rgba(255,255,255,.075)");
      rg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = rg;
      g.beginPath();
      g.arc(cx, cy, rr, 0, 6.2832);
      g.fill();
    }
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  } catch(e){ return null; }
}

function makeDandelionTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var g = c.getContext("2d");
    if (!g) return null;
    var rg = g.createRadialGradient(64, 60, 0, 64, 64, 62);
    rg.addColorStop(0, "rgba(255,248,235,.42)");
    rg.addColorStop(0.42, "rgba(255,246,228,.07)");
    rg.addColorStop(1, "rgba(255,246,228,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "rgba(255,250,240,.86)";
    g.lineWidth = 1.1;
    for (var i = 0; i < 20; i++){
      var a = i / 20 * 6.2832 + 0.27;
      var len = 34 + hash1(i * 3.7) * 22;
      var ex = 64 + Math.cos(a) * len;
      var ey = 64 + Math.sin(a) * len;
      var mx = 64 + Math.cos(a + 0.62) * len * 0.62;
      var my = 64 + Math.sin(a + 0.62) * len * 0.62;
      g.beginPath();
      g.moveTo(64 + Math.cos(a) * 7, 64 + Math.sin(a) * 7);
      g.quadraticCurveTo(mx, my, ex, ey);
      g.stroke();
      g.fillStyle = "rgba(255,252,246,.94)";
      g.beginPath();
      g.arc(ex, ey, 1.5, 0, 6.2832);
      g.fill();
    }
    g.fillStyle = "rgba(238,228,208,.55)";
    g.beginPath();
    g.arc(63, 63, 3.2, 0, 6.2832);
    g.fill();
    g.fillStyle = "rgba(92,58,36,.70)";
    g.beginPath();
    g.ellipse(64, 76, 2.0, 5.0, 0, 0, 6.2832);
    g.fill();
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  } catch(e){ return null; }
}

function makeAsphaltTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 256; c.height = 512;
    var g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#22201e";
    g.fillRect(0, 0, 256, 512);
    var i, x, y;
    for (i = 0; i < 5200; i++){
      x = Math.floor(hash1(i * 1.7) * 256);
      y = Math.floor(hash1(i * 3.1 + 9) * 512);
      var v = 22 + Math.floor(hash1(i * 5.3 + 2) * 34);
      g.fillStyle = "rgba(" + (v + 8) + "," + v + "," + (v - 2) + ",.32)";
      g.fillRect(x, y, 1 + (i % 2), 1 + (i % 3));
    }
    g.strokeStyle = "rgba(150,110,62,.12)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(26, 0); g.lineTo(22, 512);
    g.moveTo(230, 0); g.lineTo(234, 512);
    g.stroke();
    g.strokeStyle = "rgba(214,182,116,.20)";
    g.lineWidth = 4;
    g.setLineDash([26, 22]);
    g.beginPath();
    g.moveTo(128, 0); g.lineTo(128, 512);
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = "rgba(8,5,4,.55)";
    g.lineWidth = 1.4;
    for (i = 0; i < 18; i++){
      var sx = hash1(i * 7.1) * 256;
      var sy = hash1(i * 9.7 + 3) * 512;
      g.beginPath();
      g.moveTo(sx, sy);
      var px = sx, py = sy;
      for (var k = 0; k < 5; k++){
        px += (hash1(i * 13.1 + k) - 0.5) * 46;
        py += hash1(i * 17.3 + k * 2.1) * 30;
        g.lineTo(px, py);
      }
      g.stroke();
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 3);
    t.anisotropy = 4;
    return t;
  } catch(e){ return null; }
}

/* ---------- 9) 锈蚀金属块字材质（逆光边缘光 + 风化溶解） ---------- */
function makeLetterMaterial(){
  var mat = new THREE.MeshStandardMaterial({
    color: 0x35231a,
    roughness: 0.87,
    metalness: 0.30,
    emissive: 0x000000,
    emissiveIntensity: 1.0
  });
  mat.userData.rimColor = new THREE.Color(0.42, 0.55, 0.68);
  mat.userData.uRimStrength = { value: 0.45 };
  mat.userData.uRimPower = { value: 2.3 };
  mat.userData.uDeath = { value: 0.0 };

  mat.onBeforeCompile = function(shader){
    shader.uniforms.uRimColor = { value: mat.userData.rimColor };
    shader.uniforms.uRimStrength = mat.userData.uRimStrength;
    shader.uniforms.uRimPower = mat.userData.uRimPower;
    shader.uniforms.uDeath = mat.userData.uDeath;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uDeath;\nvarying vec3 vWastelandPos;"
      )
      .replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "#ifdef USE_INSTANCING",
          "  vec3 wip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);",
          "  float wseed = fract(sin(dot(wip.xz + wip.y, vec2(12.9898, 78.233))) * 43758.5453);",
          "  transformed += vec3(0.70 + wseed * 0.95, 0.28 + wseed * 0.72, 0.50 + wseed * 0.60) * (uDeath * uDeath) * 7.5;",
          "#endif"
        ].join("\n")
      )
      .replace(
        "#include <project_vertex>",
        [
          "#include <project_vertex>",
          "vec4 wpos = vec4(transformed, 1.0);",
          "#ifdef USE_INSTANCING",
          "  wpos = instanceMatrix * wpos;",
          "#endif",
          "vWastelandPos = (modelMatrix * wpos).xyz;"
        ].join("\n")
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform vec3 uRimColor;",
          "uniform float uRimStrength;",
          "uniform float uRimPower;",
          "uniform float uDeath;",
          "varying vec3 vWastelandPos;",
          "float wHash(vec3 p){ return fract(sin(dot(floor(p * 4.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }"
        ].join("\n")
      )
      .replace(
        "#include <dithering_fragment>",
        [
          "float wd = wHash(vWastelandPos);",
          "if (wd < uDeath * 1.12 - 0.12) discard;",
          "float wrim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), uRimPower);",
          "float wback = pow(max(0.0, dot(normalize(vNormal), normalize(vec3(0.0, 0.10, -1.0)))), 2.0);",
          "gl_FragColor.rgb += uRimColor * wrim * uRimStrength;",
          "gl_FragColor.rgb += uRimColor * wback * uRimStrength * 0.42;",
          "#include <dithering_fragment>"
        ].join("\n")
      );
  };
  mat.customProgramCacheKey = function(){ return "621-wasteland-letter"; };
  return mat;
}

/* ---------- 10) 场景搭建 ---------- */
var matConcrete = null, matConcreteDark = null, matRust = null, matBlack = null, matOlive = null;
var softTex = null, glowTex = null, mistTex = null, dandTex = null, rayTex = null;
var asphaltTex = null;

function makeRayTexture(){
  try {
    var c = document.createElement("canvas");
    c.width = 64; c.height = 512;
    var g = c.getContext("2d");
    if (!g) return null;
    var lg = g.createLinearGradient(0, 0, 64, 0);
    lg.addColorStop(0, "rgba(255,255,255,0)");
    lg.addColorStop(0.44, "rgba(255,236,200,.16)");
    lg.addColorStop(0.5, "rgba(255,246,224,.82)");
    lg.addColorStop(0.56, "rgba(255,236,200,.16)");
    lg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = lg;
    g.fillRect(0, 0, 64, 512);
    var vg = g.createLinearGradient(0, 0, 0, 512);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(0.10, "rgba(0,0,0,1)");
    vg.addColorStop(0.62, "rgba(0,0,0,.55)");
    vg.addColorStop(1, "rgba(0,0,0,0)");
    g.globalCompositeOperation = "destination-in";
    g.fillStyle = vg;
    g.fillRect(0, 0, 64, 512);
    g.globalCompositeOperation = "source-over";
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  } catch(e){ return null; }
}

function buildMaterials(){
  matConcrete = new THREE.MeshStandardMaterial({ color: 0x3b302a, roughness: 0.96, metalness: 0.04 });
  matConcreteDark = new THREE.MeshStandardMaterial({ color: 0x241b17, roughness: 1.0, metalness: 0.02 });
  matRust = new THREE.MeshStandardMaterial({ color: 0x4a2a1b, roughness: 0.82, metalness: 0.38 });
  matBlack = new THREE.MeshBasicMaterial({ color: 0x060403, fog: true });
  matOlive = new THREE.MeshStandardMaterial({ color: 0x222618, roughness: 0.95, metalness: 0.02 });

  softTex = makeSoftTexture();
  glowTex = makeGlowTexture();
  mistTex = makeMistTexture();
  dandTex = makeDandelionTexture();
  rayTex = makeRayTexture();
  asphaltTex = makeAsphaltTexture();
}

function buildSky(){
  skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U_TIME,
      uAccent: U_ACCENT,
      uSunDir: { value: new THREE.Vector3(SUN_X, SUN_Y, SUN_Z).normalize() },
      uGlare: U_GLARE
    },
    vertexShader: SKY_VS,
    fragmentShader: SKY_FS,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false
  });
  var sky = new THREE.Mesh(new THREE.SphereGeometry(600, 40, 26), skyMat);
  sky.renderOrder = -20;
  sky.frustumCulled = false;
  scene.add(sky);

  if (rayTex){
    rayGroup = new THREE.Group();
    rayGroup.position.set(SUN_X, SUN_Y, SUN_Z + 8);
    for (var i = 0; i < 13; i++){
      var sm = new THREE.SpriteMaterial({
        map: rayTex,
        color: 0xff8a3a,
        transparent: true,
        opacity: 0.032 + hash1(i * 3.1) * 0.030,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        rotation: hash1(i * 7.7) * 6.2832
      });
      var sp = new THREE.Sprite(sm);
      var wd = 16 + hash1(i * 5.3) * 26;
      var ht = 180 + hash1(i * 9.1) * 190;
      sp.scale.set(wd, ht, 1);
      sp.renderOrder = -18;
      rayGroup.add(sp);
    }
    scene.add(rayGroup);
  }
}

function buildSea(){
  seaMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U_TIME, uBass: U_BASS, uBeat: U_BEAT },
    vertexShader: SEA_VS,
    fragmentShader: SEA_FS,
    depthWrite: true,
    depthTest: true
  });
  var sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -22, -300);
  sea.frustumCulled = false;
  scene.add(sea);
}

function buildCity(){
  var mat = new THREE.MeshStandardMaterial({ color: 0x26120d, roughness: 1.0, metalness: 0.0 });
  var dummy = new THREE.Object3D();
  var count = 62;
  var inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, count);
  var col = new THREE.Color();
  var windows = [];
  var idx = 0;
  for (var i = 0; i < count; i++){
    var x = (hash1(i * 2.13 + 1.7) - 0.5) * 520;
    if (Math.abs(x) < 44) x += (x < 0 ? -44 : 44);
    var z = -205 - hash1(i * 3.71 + 4.1) * 135;
    var bw = 5 + hash1(i * 5.9 + 2) * 14;
    var bd = 5 + hash1(i * 7.3 + 8) * 14;
    var bh = 8 + Math.pow(hash1(i * 9.7 + 3.3), 2.0) * 74;
    var base = -22;
    dummy.position.set(x, base + bh * 0.5, z);
    dummy.rotation.set(0, hash1(i * 11.3) * 0.7, (hash1(i * 13.1) - 0.5) * 0.10);
    dummy.scale.set(bw, bh, bd);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
    col.setRGB(0.9 + hash1(i * 3.3) * 0.2, 0.62 + hash1(i * 4.1) * 0.2, 0.55 + hash1(i * 5.1) * 0.2);
    inst.setColorAt(idx, col);
    if (i % 2 === 0 && Math.abs(x) < 260){
      var wy = base + bh * (0.25 + hash1(i * 6.1) * 0.55);
      windows.push(x + (hash1(i * 8.7) - 0.5) * bw * 0.5, wy, z + bd * 0.52 + 0.2);
      windows.push(x + (hash1(i * 9.3) - 0.5) * bw * 0.5, wy + 2.5, z + bd * 0.52 + 0.2);
    }
    idx++;
  }
  inst.count = idx;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.frustumCulled = false;
  scene.add(inst);

  if (windows.length){
    var wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(windows), 3));
    var wm = new THREE.PointsMaterial({
      color: 0xff9a52, size: 1.25, sizeAttenuation: true, transparent: true,
      opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
    });
    var wp = new THREE.Points(wg, wm);
    wp.frustumCulled = false;
    scene.add(wp);
  }

  /* 一座朝落日倾倒的废塔，压在太阳右缘 */
  var lean = new THREE.Mesh(new THREE.BoxGeometry(10, 92, 9), matConcreteDark);
  lean.position.set(31, -22 + 40, -258);
  lean.rotation.z = 0.105;
  lean.rotation.y = 0.2;
  scene.add(lean);
  var crown = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 2.2, 22, 5), matBlack);
  crown.position.set(31 - Math.sin(0.105) * 46, 62, -258);
  crown.rotation.z = 0.105;
  scene.add(crown);
}

function buildTowers(){
  var towerMat = new THREE.MeshStandardMaterial({ color: 0x1c100c, roughness: 1.0, metalness: 0.05 });
  var cablePos = [];
  var towerDefs = [
    [27, -98, 0.10, 62],
    [-30, -132, -0.06, 52]
  ];
  for (var t = 0; t < towerDefs.length; t++){
    var td = towerDefs[t];
    var tx = td[0], tz = td[1], lean = td[2], hgt = td[3];
    var baseY = deckTopY(tz) - 3;
    var g = new THREE.Group();
    var legA = new THREE.Mesh(new THREE.BoxGeometry(2.4, hgt, 2.2), towerMat);
    legA.position.set(-2.6, hgt * 0.5, 0);
    legA.rotation.z = 0.055;
    g.add(legA);
    var legB = new THREE.Mesh(new THREE.BoxGeometry(2.2, hgt * 0.82, 2.0), towerMat);
    legB.position.set(2.4, hgt * 0.41, 0);
    legB.rotation.z = -0.045;
    g.add(legB);
    for (var cb = 0; cb < 3; cb++){
      var beam = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.7, 1.2), towerMat);
      beam.position.set(0, hgt * (0.22 + cb * 0.27), 0);
      g.add(beam);
    }
    var topBeam = new THREE.Mesh(new THREE.BoxGeometry(9.0, 1.0, 1.5), towerMat);
    topBeam.position.set(0, hgt - 1.2, 0);
    g.add(topBeam);
    g.position.set(tx, baseY, tz);
    g.rotation.z = lean;
    scene.add(g);

    var topX = tx + Math.sin(lean) * hgt;
    var topY = baseY + Math.cos(lean) * hgt;
    for (var c = 0; c < 12; c++){
      var side = c < 6 ? -1 : 1;
      var f = (c % 6) / 5;
      var dx = side * (10 + f * 20);
      cablePos.push(topX + (hash1(t * 31 + c) - 0.5) * 5, topY - 3, tz);
      cablePos.push(tx + dx, deckTopY(tz + 6 + f * 46) + 0.9, tz + 6 + f * 46);
    }
  }
  if (cablePos.length){
    var cg = new THREE.BufferGeometry();
    cg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(cablePos), 3));
    var cm = new THREE.LineBasicMaterial({ color: 0x150b08, transparent: true, opacity: 0.72 });
    var cl = new THREE.LineSegments(cg, cm);
    cl.frustumCulled = false;
    scene.add(cl);
  }
}

function addDeckSegment(zA, zB){
  var len = Math.abs(zB - zA);
  var cz = (zA + zB) * 0.5;
  var topMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    color: 0xd9cec2,
    roughness: 0.92,
    metalness: 0.05
  });
  var mats = [matConcrete, matConcrete, topMat, matConcreteDark, matConcrete, matConcrete];
  var deck = new THREE.Mesh(new THREE.BoxGeometry(DECK_W, DECK_TH, len), mats);
  var g = new THREE.Group();
  g.position.set(0, deckTopY(cz) - DECK_TH * 0.5, cz);
  g.rotation.x = 0.055;
  deck.castShadow = false;
  deck.receiveShadow = true;
  g.add(deck);
  scene.add(g);

  var girderGeo = new THREE.BoxGeometry(2.4, 2.3, len * 0.98);
  for (var s = -1; s <= 1; s += 2){
    var girder = new THREE.Mesh(girderGeo, matConcreteDark);
    girder.position.set(s * 13.2, -DECK_TH * 0.5 - 1.15, 0);
    g.add(girder);
  }
  var crossN = Math.max(1, Math.floor(len / 13));
  for (var i = 0; i < crossN; i++){
    var cross = new THREE.Mesh(new THREE.BoxGeometry(27, 0.9, 0.8), matConcreteDark);
    cross.position.set(0, -DECK_TH * 0.5 - 1.9, -len * 0.5 + (i + 0.5) * (len / crossN));
    cross.rotation.x = 0.10;
    g.add(cross);
  }
  return g;
}

function buildPiers(){
  var seaY = -22;
  var pierDefs = [
    /* [z, x, scale, lean, broken] */
    [6, 0, 1.0, 0.0, false],
    [-4, 0, 1.0, 0.0, false],
    [-56, 0, 1.18, 0.0, false],
    [-90, 0, 1.1, 0.02, false],
    [-126, 0, 1.0, -0.03, false],
    [-152, 0, 0.9, 0.02, false]
  ];
  for (var p = 0; p < pierDefs.length; p++){
    var d = pierDefs[p];
    var z = d[0], cx = d[1], sc = d[2], lean = d[3];
    var topY = deckTopY(z) - DECK_TH - 1.5;
    var colH = topY - seaY;
    if (colH <= 2) continue;
    for (var s = -1; s <= 1; s += 2){
      var col = new THREE.Mesh(new THREE.CylinderGeometry(1.45 * sc, 2.35 * sc, colH, 4), matConcrete);
      col.position.set(cx + s * 11.6 * sc, seaY + colH * 0.5, z);
      col.rotation.y = Math.PI * 0.25;
      col.rotation.z = lean;
      col.castShadow = false;
      col.receiveShadow = true;
      scene.add(col);
    }
    var cap = new THREE.Mesh(new THREE.BoxGeometry(27 * sc, 2.0, 4.0), matConcreteDark);
    cap.position.set(cx, topY - 0.5, z);
    cap.rotation.z = lean;
    scene.add(cap);

    /* 藤蔓缠绕桥墩 */
    if (p >= 2 && p <= 4){
      for (var v = 0; v < 3; v++){
        var vx = cx + (v % 2 === 0 ? 11.6 : -11.6) * sc;
        var pts = [];
        for (var k = 0; k <= 6; k++){
          var yy = seaY + colH * (0.18 + k * 0.13);
          var aa = v * 2.1 + k * 0.95;
          pts.push(new THREE.Vector3(
            vx + Math.cos(aa) * (1.6 * sc + k * 0.06),
            yy,
            z + Math.sin(aa) * (1.6 * sc + k * 0.06)
          ));
        }
        try {
          var curve = new THREE.CatmullRomCurve3(pts);
          var tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.085 + v * 0.025, 4, false), matOlive);
          scene.add(tube);
        } catch(e){}
      }
    }
  }

  /* 断口里倾斜的断墩 */
  var broken = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.8, 25, 4), matConcrete);
  broken.position.set(-13.5, -10, -26);
  broken.rotation.set(0.18, 0.4, 0.24);
  scene.add(broken);
  var stump = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.6, 10, 4), matConcreteDark);
  stump.position.set(12.5, -17, -29);
  stump.rotation.set(-0.14, 0.7, -0.20);
  scene.add(stump);
}

function buildGuardRails(){
  var postGeo = new THREE.BoxGeometry(0.14, 1.15, 0.14);
  var posts = [];
  var z, s;
  for (s = -1; s <= 1; s += 2){
    for (z = 34; z > GAP_A + 1; z -= 4.2) posts.push([s * 16.55, z, 0]);
    for (z = GAP_B - 2; z > -100; z -= 4.6) posts.push([s * 16.55, z, 0]);
  }
  var inst = new THREE.InstancedMesh(postGeo, matRust, posts.length);
  var dummy = new THREE.Object3D();
  for (var i = 0; i < posts.length; i++){
    var p = posts[i];
    dummy.position.set(p[0], deckTopY(p[1]) + 0.57, p[1]);
    dummy.rotation.set(0, 0, (hash1(i * 7.7) - 0.5) * 0.10);
    dummy.scale.set(1, 0.9 + hash1(i * 3.3) * 0.2, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.frustumCulled = false;
  scene.add(inst);

  for (s = -1; s <= 1; s += 2){
    var railNear = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 49), matRust);
    railNear.position.set(s * 16.55, deckTopY(10) + 1.08, 10);
    railNear.rotation.x = 0.055;
    scene.add(railNear);
    var railFar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 62), matRust);
    railFar.position.set(s * 16.55, deckTopY(-64) + 1.08, -64);
    railFar.rotation.x = 0.055;
    scene.add(railFar);
    var bent = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 8.5), matRust);
    bent.position.set(s * 16.4, deckTopY(GAP_A - 3) + 0.4, GAP_A - 3.5);
    bent.rotation.set(0.55, 0.2, s * 0.28);
    scene.add(bent);
  }

  /* 几盏歪斜的废灯 */
  for (var l = 0; l < 4; l++){
    var lz = -40 - l * 18;
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 6.2, 5), matBlack);
    pole.position.set(-15.8, deckTopY(lz) + 3.1, lz);
    pole.rotation.z = 0.10 + hash1(l * 5.1) * 0.14;
    scene.add(pole);
    var arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.10, 0.10), matBlack);
    arm.position.set(-14.8, deckTopY(lz) + 6.1, lz);
    arm.rotation.z = -0.10;
    scene.add(arm);
    var lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.30),
      new THREE.MeshStandardMaterial({ color: 0x1a100c, emissive: 0x3a1606, emissiveIntensity: 0.45, roughness: 0.8 }));
    lamp.position.set(-13.75, deckTopY(lz) + 6.0, lz);
    scene.add(lamp);
  }
}

function addBrokenEdge(zEdge, dir){
  var i;
  for (i = 0; i < 13; i++){
    var w = 1.4 + hash1(i * 3.1 + zEdge) * 3.6;
    var h = 0.7 + hash1(i * 5.7 + zEdge) * 1.7;
    var d = 1.0 + hash1(i * 7.3 + zEdge) * 3.0;
    var bx = (hash1(i * 9.1 + zEdge * 0.3) - 0.5) * 32;
    var bz = zEdge + dir * (0.3 + hash1(i * 11.7 + zEdge) * 2.4);
    var chunk = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matConcrete);
    chunk.position.set(bx, deckTopY(zEdge) - 0.35 + (hash1(i * 13.1) - 0.5) * 1.2, bz);
    chunk.rotation.set((hash1(i * 15.3) - 0.5) * 0.6, hash1(i * 17.7) * 1.2, (hash1(i * 19.9) - 0.5) * 0.5);
    scene.add(chunk);
  }
  for (i = 0; i < 15; i++){
    var sx = (hash1(i * 2.7 + zEdge * 0.7) - 0.5) * 30;
    var sy = deckTopY(zEdge) - 0.15 + hash1(i * 4.3) * 0.5;
    var sz = zEdge + dir * 0.4;
    var pts = [new THREE.Vector3(sx, sy, sz)];
    var px = sx, py = sy, pz = sz;
    for (var k = 0; k < 3; k++){
      px += (hash1(i * 7.1 + k * 2.3) - 0.5) * 2.4;
      py -= 0.35 + hash1(i * 9.7 + k) * 1.5;
      pz += dir * (1.0 + hash1(i * 11.9 + k * 3.1) * 2.8);
      pts.push(new THREE.Vector3(px, py, pz));
    }
    try {
      var curve = new THREE.CatmullRomCurve3(pts);
      var tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.028 + hash1(i * 13.3) * 0.035, 3, false), matRust);
      scene.add(tube);
    } catch(e){}
  }
}

function buildBridge(){
  addDeckSegment(40, GAP_A);
  addDeckSegment(GAP_B, -150);

  buildPiers();
  buildGuardRails();
  addBrokenEdge(GAP_A, -1);
  addBrokenEdge(GAP_B, 1);

  /* 半悬在断口里的桥面板 */
  var slab = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.9, 15), matConcrete);
  slab.position.set(-9.5, -4.6, -27);
  slab.rotation.set(0.28, 0.16, -0.52);
  scene.add(slab);
  var slab2 = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.8, 9), matConcreteDark);
  slab2.position.set(8.5, -8.4, -24);
  slab2.rotation.set(-0.35, -0.30, 0.68);
  scene.add(slab2);

  /* 远处桥面继续扎进落日 */
  for (var i = 0; i < 5; i++){
    var pz = -152 - i * 16;
    var seg = new THREE.Mesh(new THREE.BoxGeometry(DECK_W * (0.96 - i * 0.03), 0.8, 15), matConcreteDark);
    seg.position.set(0, deckTopY(pz) - 0.4, pz);
    seg.rotation.x = 0.055;
    scene.add(seg);
  }
}

function buildFigure(){
  figureGroup = new THREE.Group();
  var yBase = deckTopY(-42.5);
  figureGroup.position.set(-14.4, yBase, -42.5);
  figureGroup.rotation.y = 0.30;

  var mat = new THREE.MeshBasicMaterial({ color: 0x060403, fog: true });
  var legGeo = new THREE.CylinderGeometry(0.065, 0.085, 0.82, 5);
  var legL = new THREE.Mesh(legGeo, mat);
  legL.position.set(-0.12, 0.41, 0);
  legL.rotation.z = 0.05;
  figureGroup.add(legL);
  var legR = new THREE.Mesh(legGeo, mat);
  legR.position.set(0.12, 0.41, 0.03);
  legR.rotation.z = -0.04;
  figureGroup.add(legR);

  var torso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.25, 0.66, 6), mat);
  torso.position.set(0, 1.12, 0);
  figureGroup.add(torso);

  coatMesh = new THREE.Mesh(new THREE.ConeGeometry(0.40, 1.05, 8, 1, true), mat);
  coatMesh.position.set(0, 0.86, 0.03);
  coatMesh.rotation.x = -0.07;
  figureGroup.add(coatMesh);

  var coatTail = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.92), new THREE.MeshBasicMaterial({
    color: 0x060403, side: THREE.DoubleSide, fog: true
  }));
  coatTail.position.set(0, 0.92, 0.30);
  coatTail.rotation.x = -0.45;
  coatTail.name = "coatTail";
  figureGroup.add(coatTail);

  var head = new THREE.Mesh(new THREE.SphereGeometry(0.128, 10, 8), mat);
  head.position.set(0, 1.57, 0.01);
  figureGroup.add(head);

  var armGeo = new THREE.CylinderGeometry(0.042, 0.052, 0.62, 5);
  var armL = new THREE.Mesh(armGeo, mat);
  armL.position.set(-0.26, 1.12, 0.02);
  armL.rotation.z = 0.13;
  figureGroup.add(armL);
  var armR = new THREE.Mesh(armGeo, mat);
  armR.position.set(0.26, 1.12, 0.02);
  armR.rotation.z = -0.13;
  figureGroup.add(armR);

  figureGroup.traverse(function(o){
    if (o.isMesh) o.castShadow = true;
  });
  scene.add(figureGroup);

  if (glowTex){
    var fm = new THREE.SpriteMaterial({
      map: glowTex, color: 0xff7a2e, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
    });
    fireSprite = new THREE.Sprite(fm);
    fireSprite.position.set(0.28, 0.22, 0.34);
    fireSprite.scale.set(1.1, 1.1, 1);
    figureGroup.add(fireSprite);
  }
}

function buildMist(){
  if (!mistTex) return;
  var defs = [
    [-18, 0.4, -22, 46, 16, 0.10],
    [14, -0.6, -30, 54, 18, 0.085],
    [-4, 1.0, -44, 64, 20, 0.075],
    [30, 2.0, -68, 84, 24, 0.070],
    [-36, 1.8, -82, 92, 26, 0.062],
    [0, -2.0, -120, 150, 34, 0.055],
    [0, -3.0, -230, 420, 70, 0.10]
  ];
  for (var i = 0; i < defs.length; i++){
    var d = defs[i];
    var sm = new THREE.SpriteMaterial({
      map: mistTex,
      color: i === 6 ? 0xff8a3e : 0xd86a34,
      transparent: true,
      opacity: d[5],
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true
    });
    var sp = new THREE.Sprite(sm);
    sp.position.set(d[0], d[1], d[2]);
    sp.scale.set(d[3], d[4], 1);
    sp.renderOrder = -2;
    scene.add(sp);
    mistSprites.push(sp);
  }
}

function buildLights(){
  hemiLight = new THREE.HemisphereLight(0x7a2a12, 0x140a0a, 0.85);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xff5a1e, 3.4);
  sunLight.position.set(-6, 26, -120);
  sunLight.target.position.set(0, 3, -44);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  var sc = sunLight.shadow.camera;
  sc.left = -62; sc.right = 62; sc.top = 62; sc.bottom = -62;
  sc.near = 20; sc.far = 230;
  sunLight.shadow.bias = -0.0007;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  fillLight = new THREE.DirectionalLight(0x9a6a4a, 0.62);
  fillLight.position.set(10, 22, 46);
  fillLight.target.position.set(0, 3, -46);
  scene.add(fillLight);
  scene.add(fillLight.target);

  coolFill = new THREE.DirectionalLight(0x6f8aa8, 0.34);
  coolFill.position.set(-34, 16, 20);
  coolFill.target.position.set(0, 3, -46);
  scene.add(coolFill);
  scene.add(coolFill.target);

  var bounce = new THREE.DirectionalLight(0xff6a24, 0.42);
  bounce.position.set(0, -30, -30);
  bounce.target.position.set(0, 4, -46);
  scene.add(bounce);
  scene.add(bounce.target);
}

/* ---------- 11) 金尘 / 蒲公英 ---------- */
function ambientDustY(){ return 0.5 + hash1(Math.random() * 999) * 26; }

function resetDustParticle(i, initial){
  var r1 = hash1(i * 1.37 + Math.random() * 0.0001 + (initial ? 0 : animT * 7.7));
  var r2 = hash1(i * 3.11 + 4.7 + (initial ? 0 : animT * 3.3));
  var r3 = hash1(i * 7.91 + 8.1 + (initial ? 0 : animT * 5.1));
  dustPos[i * 3] = (r1 - 0.5) * 110;
  dustPos[i * 3 + 1] = 0.5 + r2 * 28;
  dustPos[i * 3 + 2] = -86 + r3 * 100;
  dustVel[i * 3] = -0.35 - r2 * 0.55;
  dustVel[i * 3 + 1] = 0.08 + r1 * 0.22;
  dustVel[i * 3 + 2] = (r3 - 0.5) * 0.16;
  dustLife[i] = 9 + r1 * 12;
  dustMax[i] = dustLife[i];
  dustSize[i] = 0.055 + r2 * 0.15;
  dustSeed[i] = r3;
}

function buildDustPool(){
  dustCount = RM ? 800 : 2400;
  dustPos = new Float32Array(dustCount * 3);
  dustVel = new Float32Array(dustCount * 3);
  dustLife = new Float32Array(dustCount);
  dustMax = new Float32Array(dustCount);
  dustSeed = new Float32Array(dustCount);
  dustSize = new Float32Array(dustCount);
  var seedAttr = new Float32Array(dustCount);
  var sizeAttr = new Float32Array(dustCount);
  var lifeAttr = new Float32Array(dustCount);
  for (var i = 0; i < dustCount; i++){
    resetDustParticle(i, true);
    seedAttr[i] = dustSeed[i];
    sizeAttr[i] = dustSize[i];
    lifeAttr[i] = 1;
  }
  dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(seedAttr, 1));
  dustGeo.setAttribute("aSize", new THREE.BufferAttribute(sizeAttr, 1));
  dustGeo.setAttribute("aLife", new THREE.BufferAttribute(lifeAttr, 1));
  dustMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U_TIME, uPersp: U_PERSP, uPR: U_PR },
    vertexShader: DUST_VS,
    fragmentShader: DUST_FS,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true
  });
  dustPts = new THREE.Points(dustGeo, dustMat);
  dustPts.frustumCulled = false;
  dustPts.renderOrder = 8;
  scene.add(dustPts);
}

function burstDust(x, y, z, count, power){
  if (!dustGeo) return;
  count = Math.min(count || 10, 260);
  power = power || 1;
  for (var k = 0; k < count; k++){
    var i = dustCursor % dustCount;
    dustCursor++;
    var a = hash1(i * 2.7 + animT * 13.1) * 6.2832;
    var b = hash1(i * 5.3 + animT * 7.7);
    var sp = (0.6 + hash1(i * 7.9 + animT * 3.1) * 2.6) * power;
    dustPos[i * 3] = x + (hash1(i * 11.1) - 0.5) * 2.0;
    dustPos[i * 3 + 1] = y + (hash1(i * 13.3) - 0.5) * 1.6;
    dustPos[i * 3 + 2] = z + (hash1(i * 17.7) - 0.5) * 2.0;
    dustVel[i * 3] = Math.cos(a) * sp * 0.8 - 0.6;
    dustVel[i * 3 + 1] = 0.5 + b * 2.6 * power;
    dustVel[i * 3 + 2] = Math.sin(a) * sp * 0.8 + 1.1;
    dustLife[i] = 0.9 + b * 1.5;
    dustMax[i] = dustLife[i];
    dustSize[i] = 0.10 + b * 0.20;
  }
  dustGeo.attributes.position.needsUpdate = true;
  dustGeo.attributes.aSize.needsUpdate = true;
}

function buildDandelions(){
  dandCount = RM ? 90 : 250;
  dandPos = new Float32Array(dandCount * 3);
  dandVel = new Float32Array(dandCount * 3);
  dandSeed = new Float32Array(dandCount);
  var sizeAttr = new Float32Array(dandCount);
  var alphaAttr = new Float32Array(dandCount);
  for (var i = 0; i < dandCount; i++){
    dandPos[i * 3] = (hash1(i * 2.3) - 0.5) * 96;
    dandPos[i * 3 + 1] = 1.5 + hash1(i * 4.7) * 24;
    dandPos[i * 3 + 2] = -80 + hash1(i * 6.1) * 92;
    dandVel[i * 3] = -0.25 - hash1(i * 8.3) * 0.55;
    dandVel[i * 3 + 1] = -0.02 + (hash1(i * 9.7) - 0.5) * 0.20;
    dandVel[i * 3 + 2] = (hash1(i * 11.1) - 0.5) * 0.22;
    dandSeed[i] = hash1(i * 13.7);
    sizeAttr[i] = 0.55 + hash1(i * 15.3) * 0.95;
    alphaAttr[i] = 0.55 + hash1(i * 17.9) * 0.40;
  }
  dandGeo = new THREE.BufferGeometry();
  dandGeo.setAttribute("position", new THREE.BufferAttribute(dandPos, 3));
  dandGeo.setAttribute("aSeed", new THREE.BufferAttribute(dandSeed, 1));
  dandGeo.setAttribute("aSize", new THREE.BufferAttribute(sizeAttr, 1));
  dandGeo.setAttribute("aAlpha", new THREE.BufferAttribute(alphaAttr, 1));
  dandMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U_TIME, uPersp: U_PERSP, uPR: U_PR, uMap: { value: dandTex } },
    vertexShader: DAND_VS,
    fragmentShader: DAND_FS,
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    depthTest: true
  });
  dandPts = new THREE.Points(dandGeo, dandMat);
  dandPts.frustumCulled = false;
  dandPts.renderOrder = 9;
  scene.add(dandPts);
}

/* ---------- 12) 字形采样：离屏画字 → 实体方块重建 ---------- */
function getGlyphMask(ch){
  if (ch === " " || ch === "　" || ch === "\t" || ch === "\n" || ch === "\r"){
    return { empty: true, adv: 0.34, bottom: 0 };
  }
  if (Object.prototype.hasOwnProperty.call(glyphCache, ch)) return glyphCache[ch];
  var out = null;
  try {
    var c = document.createElement("canvas");
    c.width = GSZ; c.height = GSZ;
    var g = c.getContext("2d", { willReadFrequently: true });
    if (!g){ glyphCache[ch] = null; return null; }
    g.clearRect(0, 0, GSZ, GSZ);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#ffffff";
    g.font = "900 " + GFONT + "px " + GFONT_STACK;
    g.fillText(ch, GSZ * 0.5, GSZ * 0.5 + 4);

    var data = g.getImageData(0, 0, GSZ, GSZ).data;
    var minX = GSZ, minY = GSZ, maxX = -1, maxY = -1;
    var x, y, a;
    for (y = 0; y < GSZ; y++){
      var ro = y * GSZ * 4;
      for (x = 0; x < GSZ; x++){
        a = data[ro + x * 4 + 3];
        if (a > 72){
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    var adv = 0.98;
    try {
      var mm = g.measureText(ch);
      if (mm && isFinite(mm.width) && mm.width > 0) adv = mm.width / GFONT;
    } catch(e){}

    if (maxX < 0 || maxY < 0){
      out = { empty: true, adv: adv, bottom: 0 };
      glyphCache[ch] = out;
      return out;
    }

    var cols = Math.floor((maxX - minX) / GSTEP) + 1;
    var rows = Math.floor((maxY - minY) / GSTEP) + 1;
    var occ = new Uint8Array(cols * rows);
    var cx, cy, sx, sy, al, ix;
    for (cy = 0; cy < rows; cy++){
      for (cx = 0; cx < cols; cx++){
        sx = Math.min(GSZ - 1, minX + cx * GSTEP + (GSTEP >> 1));
        sy = Math.min(GSZ - 1, minY + cy * GSTEP + (GSTEP >> 1));
        al = data[(sy * GSZ + sx) * 4 + 3];
        if (al > 78) occ[cy * cols + cx] = 1;
      }
    }

    var pts = [];
    for (cy = 0; cy < rows; cy++){
      for (cx = 0; cx < cols; cx++){
        ix = cy * cols + cx;
        if (!occ[ix]) continue;
        var edge = 0;
        if (cx === 0 || cx === cols - 1 || cy === 0 || cy === rows - 1) edge = 1;
        else if (!occ[ix - 1] || !occ[ix + 1] || !occ[ix - cols] || !occ[ix + cols]) edge = 1;
        else if (!occ[ix - cols - 1] || !occ[ix - cols + 1] || !occ[ix + cols - 1] || !occ[ix + cols + 1]) edge = 1;
        if (!edge && hash2(cx, cy, 6.2) < 0.06) continue;
        var gx = (minX + (cx + 0.5) * GSTEP - GSZ * 0.5) / GFONT;
        var gy = (GSZ * 0.5 - (minY + (cy + 0.5) * GSTEP)) / GFONT;
        pts.push({ x: gx, y: gy, e: edge });
      }
    }
    var bottom = (GSZ * 0.5 - maxY) / GFONT;
    /* 墨迹高度（em）。正常方块字约 0.95em；「一 / ー / - / —」这类
       只剩一条横线的字只有 0.06~0.14em。纵向排版要靠它区分「扁平字」。 */
    var inkH = (maxY - minY) / GFONT;
    out = { empty: false, adv: adv, bottom: bottom, inkH: inkH, pts: pts };
    glyphCache[ch] = out;
    return out;
  } catch(e){
    reportErr(e);
    glyphCache[ch] = null;
    return null;
  }
}

/* ---------- 13) 断桥上的巨型块字 ---------- */
var glyphDummy = null;
var coolRim = null, warmRim = null;

/* 扁平字的纵向修正。
   本形态所有字都按「墨迹底边贴桥面」对齐（buildGlyph 里的 mask.bottom）。
   正常方块字的墨迹底边≈基线，墨迹高约 0.95em，视觉中心在桥面上方约 0.47em；
   而「一 / ー / - / — / ·」这类字墨迹只有中间一条横线，墨迹高只有
   0.06~0.14em，且墨迹底边本来就悬在字身中部（离字身中线只差 0~0.1em）。
   按底边对齐后整条横线落在桥面高度——也就是整句字的最底边，
   看上去就是沉到画面底部，而不是像其它字那样浮在中间。
   修正：只对「墨迹很扁」且「墨迹底边明显高于正常基线」的字，把墨迹中心
   抬到正常方块字的视觉中心。正常字（含 二/三/，/。/…/_）两个条件不成立，
   位移仍为 0，位置、字号、动效完全不变。 */
var INK_FLAT_H = 0.30;          /* em：墨迹高度小于此值才算扁平字 */
var INK_FLOAT_BOTTOM = -0.22;   /* em：墨迹底边高于此值才算「悬空字」，正常字约 -0.42~-0.55 */
var INK_CENTER_EM = 0.47;       /* em：正常方块字墨迹中心相对桥面的高度 */

function buildLetterRoot(){
  letterRoot = new THREE.Group();
  scene.add(letterRoot);
  LETTER_GEO = new THREE.BoxGeometry(1, 1, 1);
  glyphDummy = new THREE.Object3D();
  coolRim = new THREE.Color(0.40, 0.55, 0.70);
  warmRim = new THREE.Color(1.00, 0.42, 0.13);
}

function buildGlyph(ch, mask, font, cx, yBase, zRow, charT, rotSeed, delay, dustWarm){
  if (!mask || mask.empty || !mask.pts || !mask.pts.length) return null;
  var mat = makeLetterMaterial();
  var count = mask.pts.length;
  if (count > 2600) count = 2600;
  var mesh = new THREE.InstancedMesh(LETTER_GEO, mat, count);
  var cell = GSTEP / GFONT * font * 1.06;
  var depthBase = font * 0.30 + 0.10;
  /* 扁平字（一 / ー / - / — / ·）把墨迹中心抬到正常字视觉中心的高度；
     其它字 flatLift 恒为 0，矩阵与原来逐位相同。只抬实例、不动 group 原点：
     halo、扬尘和入场落点仍按桥面高度算，与正常字一致。 */
  var flatLift = 0;
  if (isFinite(mask.inkH) && mask.inkH < INK_FLAT_H && mask.bottom > INK_FLOAT_BOTTOM){
    flatLift = (INK_CENTER_EM - mask.inkH * 0.5) * font;
  }
  var col = new THREE.Color();
  var j, p;
  for (j = 0; j < count; j++){
    p = mask.pts[j];
    var h1 = hash2(j, 1.3, rotSeed * 17.0 + 2.1);
    var h2 = hash2(j, 2.9, rotSeed * 11.0 + 5.3);
    var h3 = hash2(j, 4.7, rotSeed * 7.0 + 8.9);
    var lx = p.x * font + (h1 - 0.5) * cell * 0.12;
    var ly = (p.y - mask.bottom) * font + flatLift + (h2 - 0.5) * cell * 0.12;
    var lz = (h1 - 0.5) * font * 0.09;
    var depth = depthBase * (0.80 + h3 * 0.42);
    glyphDummy.position.set(lx, ly, lz);
    glyphDummy.rotation.set((h2 - 0.5) * 0.08, (h3 - 0.5) * 0.10, (h1 - 0.5) * 0.08);
    glyphDummy.scale.set(cell * (1.02 + h1 * 0.05), cell * (1.02 + h2 * 0.05), depth);
    glyphDummy.updateMatrix();
    mesh.setMatrixAt(j, glyphDummy.matrix);
    var v = 0.78 + h2 * 0.34;
    if (p.e) v += 0.16;
    var rustMix = hash2(j, 9.1, rotSeed * 3.0 + 4.4);
    if (rustMix > 0.62){
      col.setRGB(v * 1.00, v * 0.60, v * 0.40);
    } else {
      col.setRGB(v * 0.82, v * 0.76, v * 0.70);
    }
    mesh.setColorAt(j, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  var group = new THREE.Group();
  group.position.set(cx, yBase, zRow);
  var rx = (hash1(rotSeed * 3.7) - 0.5) * 0.06;
  var ry = (hash1(rotSeed * 5.3 + 1.1) - 0.5) * 0.18;
  var rz = (hash1(rotSeed * 7.1 + 2.7) - 0.5) * 0.10;
  group.rotation.set(rx, ry, rz);
  group.add(mesh);

  var halo = null;
  if (glowTex){
    var hm = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xff7a32,
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true
    });
    halo = new THREE.Sprite(hm);
    halo.position.set(0, font * 0.52, -font * 0.46);
    halo.scale.set(font * 2.35, font * 2.35, 1);
    halo.renderOrder = 7;
    group.add(halo);
  }

  letterRoot.add(group);
  return {
    group: group,
    mesh: mesh,
    mat: mat,
    halo: halo,
    rim: mat.userData.uRimStrength,
    rimColor: mat.userData.rimColor,
    death: mat.userData.uDeath,
    font: font,
    t: charT,
    sung: false,
    flash: 0,
    litMix: 0,
    em: 0,
    x0: cx,
    y0: yBase,
    z0: zRow,
    ry: ry,
    rz: rz,
    delay: delay,
    wx: cx,
    wy: yBase + font * 0.55,
    wz: zRow,
    dead: false,
    dieStart: 0,
    dieDur: 1.05,
    nextDust: 0,
    dustWarm: dustWarm || 0
  };
}

function buildLine(lineIdx){
  var line = S.lines[lineIdx];
  if (!line) return null;
  var chars = Array.from(line.text || "");
  var n = chars.length;
  if (!n) return null;
  var times = lineCharTimes(line);
  var maxPerRow = IS_PORTRAIT ? 8 : 16;
  var rowCount = Math.max(1, Math.min(2, Math.ceil(n / maxPerRow)));
  var per = Math.ceil(n / rowCount);
  var serialSeed = lineSerial * 1.73 + 0.37;
  var baseY = deckTopY(LYR_Z) + 0.02;
  var rowInfo = [];
  var r, i, m;
  for (r = 0; r < rowCount; r++){
    var start = r * per;
    var end = Math.min(n, start + per);
    if (start >= end) continue;
    m = end - start;
    var fit = IS_PORTRAIT ? 15.2 : 32.6;
    var font = clampN(fit / Math.max(1, m), IS_PORTRAIT ? 1.00 : 1.10, IS_PORTRAIT ? 3.2 : 4.2);
    rowInfo.push({ start: start, end: end, font: font, row: r });
  }
  if (!rowInfo.length) return null;
  var font0 = rowInfo[0].font;
  var rowGap = font0 * 1.12 + 1.05;
  for (r = 0; r < rowInfo.length; r++){
    rowInfo[r].yBase = baseY + (r > 0 ? rowGap : 0);
    rowInfo[r].z = LYR_Z + (r === 0 ? 1.55 : -1.55);
  }

  var glyphs = [];
  var gantry = null;
  var gi = 0;
  for (r = 0; r < rowInfo.length; r++){
    var info = rowInfo[r];
    var font = info.font;
    var advArr = [];
    var totalAdv = 0;
    for (i = info.start; i < info.end; i++){
      var mk = getGlyphMask(chars[i]);
      var ad = (mk && mk.adv) ? mk.adv : 0.98;
      if (ad < 0.34) ad = 0.34;
      var aw = ad * font * 1.03;
      advArr.push(aw);
      totalAdv += aw;
    }
    var pen = -totalAdv * 0.5;
    for (i = info.start; i < info.end; i++){
      var k = i - info.start;
      var aw = advArr[k];
      var cxp = pen + aw * 0.5;
      pen += aw;
      var mask = getGlyphMask(chars[i]);
      var ti = (times && isFinite(times[i])) ? times[i] : null;
      var seed = i * 2.37 + serialSeed;
      var g = buildGlyph(
        chars[i], mask, font, cxp, info.yBase, info.z, ti, seed,
        k * 0.045 + r * 0.24, hash1(seed * 3.1)
      );
      if (g){
        glyphs.push(g);
        gi++;
      }
    }

    if (r > 0){
      gantry = new THREE.Group();
      var beam = new THREE.Mesh(new THREE.BoxGeometry(totalAdv + 2.8, 0.55, 1.5), matRust);
      beam.position.set(0, info.yBase - 0.32, info.z);
      beam.castShadow = true;
      gantry.add(beam);
      var postH = info.yBase - baseY + 0.4;
      for (var s = -1; s <= 1; s += 2){
        var post = new THREE.Mesh(new THREE.BoxGeometry(0.45, postH, 0.95), matRust);
        post.position.set(s * (totalAdv * 0.5 + 1.05), baseY + postH * 0.5, info.z);
        post.castShadow = true;
        gantry.add(post);
        var brace = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.0, 0.28), matRust);
        brace.position.set(s * (totalAdv * 0.5 + 2.4), baseY + postH * 0.55, info.z);
        brace.rotation.z = s * 0.55;
        gantry.add(brace);
      }
      scene.add(gantry);
    }
  }

  lineSerial++;
  var out = {
    idx: lineIdx,
    line: line,
    glyphs: glyphs,
    gantry: gantry,
    born: animT,
    dead: false
  };
  burstDust(0, baseY + 0.6, LYR_Z, RM ? 8 : 30, 1.0);
  return out;
}

function updateLine(l, dt){
  if (!l || l.dead) return;
  var age = animT - l.born;
  var list = l.glyphs;
  for (var i = 0; i < list.length; i++){
    var g = list[i];
    var e = easeOutQuint(clamp01((age - g.delay) / 0.95));
    g.group.position.z = g.z0 - (1 - e) * 38;
    g.group.position.y = g.y0 - (1 - e) * 1.6;
    g.group.position.x = g.x0 + Math.sin(age * 0.9 + g.x0) * 0.02 * e;
    g.group.rotation.y = g.ry + (1 - e) * 0.55;
    g.group.rotation.z = g.rz + (1 - e) * -0.12 + Math.sin(animT * 0.8 + g.x0 * 2.1) * 0.006 * (RM ? 0.2 : 1);
    g.group.rotation.x = (1 - e) * -0.06;
    var scl = 0.74 + 0.26 * e;
    g.group.scale.setScalar(scl);

    var lit = (g.t != null) && (S.t >= g.t - 0.03);
    if (lit && !g.sung){
      g.sung = true;
      g.flash = 1;
      burstDust(g.wx, g.wy, g.wz, RM ? 4 : 12, 1.0);
    } else if (!lit && g.sung && (g.t == null || S.t < g.t - 0.30)){
      g.sung = false;
    }
    if (g.flash > 0){
      g.flash -= dt * 2.4;
      if (g.flash < 0) g.flash = 0;
    }
    var wantLit = lit ? 1 : 0;
    g.litMix += (wantLit - g.litMix) * Math.min(1, dt * 7);

    var rimT = 0.40 + g.litMix * 1.18 + g.flash * 2.2 + beatPulse * 0.14 + liveTreble * 0.10;
    g.rim.value += (rimT - g.rim.value) * Math.min(1, dt * 9);
    if (coolRim && warmRim) g.rimColor.copy(coolRim).lerp(warmRim, g.litMix);

    var emT = g.litMix * 0.30 + g.flash * 0.55;
    g.em += (emT - g.em) * Math.min(1, dt * 7);
    g.mat.emissive.setRGB(0.42 * g.em, 0.115 * g.em, 0.028 * g.em);

    if (g.halo){
      g.halo.material.opacity = 0.035 + g.litMix * 0.070 + g.flash * 0.10;
      g.halo.scale.setScalar(g.font * (2.35 + g.flash * 0.25));
    }

    g.wx = g.x0;
    g.wy = g.y0 + g.font * 0.55;
    g.wz = g.group.position.z;
  }
}

function killLine(l, quick){
  if (!l || l.dead) return;
  l.dead = true;
  if (l.gantry){
    scene.remove(l.gantry);
    disposeGroup(l.gantry);
    l.gantry = null;
  }
  var list = l.glyphs || [];
  for (var i = 0; i < list.length; i++){
    var g = list[i];
    g.dead = true;
    g.dieStart = animT + i * 0.030;
    g.dieDur = quick ? 0.78 : 1.05;
    g.mesh.castShadow = false;
    dying.push(g);
  }
  l.glyphs = [];
  while (dying.length > 72){
    purgeGlyph(dying.shift());
  }
}

function disposeGroup(gr){
  try {
    gr.traverse(function(o){
      if (o && o.isMesh && o.geometry) o.geometry.dispose();
    });
  } catch(e){}
}

function purgeGlyph(g){
  if (!g) return;
  try {
    if (g.group && g.group.parent) g.group.parent.remove(g.group);
  } catch(e){}
  try { if (g.mesh && g.mesh.dispose) g.mesh.dispose(); } catch(e){}
  try { if (g.mat) g.mat.dispose(); } catch(e){}
  try { if (g.halo) g.halo.material.dispose(); } catch(e){}
}

function updateDying(dt){
  for (var i = dying.length - 1; i >= 0; i--){
    var g = dying[i];
    var u = (animT - g.dieStart) / Math.max(0.2, g.dieDur);
    if (u >= 0){
      g.death.value = Math.min(1.2, u * 1.18);
      var c = Math.min(1, u);
      g.group.position.y -= dt * (1.2 + c * 2.6);
      g.group.rotation.z += dt * 0.42 * (g.x0 >= 0 ? 1 : -1);
      g.group.rotation.x += dt * 0.20;
      var sh = 1 - dt * (0.10 + c * 0.20);
      g.group.scale.multiplyScalar(Math.max(0.2, sh));
      g.nextDust -= dt;
      if (g.nextDust <= 0 && c < 0.72){
        g.nextDust = RM ? 0.30 : 0.12;
        burstDust(g.wx, g.wy, g.wz, RM ? 1 : 3, 0.65);
      }
    }
    if (u >= 1.18){
      purgeGlyph(g);
      dying.splice(i, 1);
    }
  }
}

/* ---------- 14) 歌词调度 ---------- */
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
        var rec = l.chars[j];
        if (!rec || typeof rec !== "object"){ chars.push(null); continue; }
        var ct = Number(rec.t);
        if (!isFinite(ct)){ chars.push(null); continue; }
        chars.push({ c: (rec.c == null ? "" : String(rec.c)), t: ct });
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

function triggerLeap(){
  leapT = 0;
  leapActive = !RM;
  if (RM) leapT = 999;
  leapDur = 2.45;
  camKick = Math.max(camKick, RM ? 0.18 : 0.95);
  gustAmt = Math.max(gustAmt, RM ? 0.35 : 1.4);
  glareAmt = Math.max(glareAmt, RM ? 0.35 : 0.9);
}

function flushDying(){
  for (var fi = 0; fi < dying.length; fi++) purgeGlyph(dying[fi]);
  dying.length = 0;
}

function applyInit(){
  if (!glReady){ pendingInit = true; return; }
  if (curLine){ killLine(curLine, true); curLine = null; }
  if (S.lines.length === 0){
    flushDying();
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
  }
  updateHUD(1);
}

function handleWant(want){
  if (!gotInit) return;
  if (S.lines.length === 0){
    if (curLine){ killLine(curLine); curLine = null; }
    flushDying();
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
  if (curLine){
    triggerLeap();
    burstDust(0, deckTopY(LYR_Z) + 0.8, LYR_Z, RM ? 6 : 26, 1.2);
  }
}

/* ---------- 15) 摄像机：沿断桥冲刺 / 跃出断口 / 失重漂移 ---------- */
function initCameraState(){
  var baseZ = IS_PORTRAIT ? -20.5 : -13.0;
  camPosCur = new THREE.Vector3(0.6, deckTopY(baseZ) + 2.5, baseZ);
  camLookCur = new THREE.Vector3(0, 5.45, LYR_Z + 0.5);
  camPosTgt = new THREE.Vector3().copy(camPosCur);
  camLookTgt = new THREE.Vector3().copy(camLookCur);
}

function updateCamera(dt){
  if (!camera || !camPosCur) return;
  var leapF = 0;
  if (leapActive){
    leapT += dt;
    var u = leapT / leapDur;
    if (u >= 1){
      leapActive = false;
      leapT = 999;
    } else if (u < 0.40){
      leapF = easeOutQuint(u / 0.40);
    } else {
      leapF = 1 - easeInOutCubic((u - 0.40) / 0.60);
    }
  }

  var t = animT;
  var rmK = RM ? 0.28 : 1.0;
  var bx = (Math.sin(t * 0.21) * 0.52 + (noise1(t * 0.13 + 3.1) - 0.5) * 0.95) * rmK;
  var by = (Math.sin(t * 0.29 + 1.7) * 0.20 + (noise1(t * 0.19 + 8.3) - 0.5) * 0.28) * rmK;
  var bz = Math.sin(t * 0.17 + 4.2) * 0.30 * rmK;

  var baseZ = IS_PORTRAIT ? -20.5 : -13.0;
  var leapFwd = IS_PORTRAIT ? 3.5 : 12.5;
  var z = baseZ + bz * 0.4 - leapF * (RM ? 4.0 : leapFwd);
  var eyeH = IS_PORTRAIT ? 2.55 : 2.38;
  var y = deckTopY(z) + eyeH + by * 0.55 + leapF * (RM ? 0.25 : 1.0);
  var x = bx + leapF * 0.35;

  var shake = (window.__liziShake === false) ? 0 : camKick * (RM ? 0.015 : 0.070);
  x += Math.sin(t * 17.3) * shake;
  y += Math.sin(t * 21.7 + 1.3) * shake * 0.72;

  camPosTgt.set(x, y, z);
  camPosCur.lerp(camPosTgt, 1 - Math.exp(-dt * (leapActive ? 3.8 : 2.1)));

  var lookX = Math.sin(t * 0.13 + 2.5) * 0.55 * rmK;
  var lookY = 5.45 + by * 0.7 + leapF * 0.15;
  var lookZ = LYR_Z + 0.5;
  camLookTgt.set(lookX, lookY, lookZ);
  camLookCur.lerp(camLookTgt, 1 - Math.exp(-dt * 3.0));

  camera.position.copy(camPosCur);
  camera.lookAt(camLookCur);
  camRoll = Math.sin(t * 0.16 + 1.2) * 0.006 * rmK + leapF * 0.014 + camKick * 0.004;
  camera.rotateZ(camRoll);
}

function updateCameraFov(dt){
  if (!camera) return;
  var base = IS_PORTRAIT ? 62 : 48;
  var want = base + (leapActive ? 1.6 : 0) + camKick * 1.4;
  var nf = camera.fov + (want - camera.fov) * Math.min(1, dt * 4);
  if (Math.abs(nf - camera.fov) > 0.0004){
    camera.fov = nf;
    camera.updateProjectionMatrix();
    updatePerspUniform();
  }
}

function updatePerspUniform(){
  var fov = camera ? camera.fov : (IS_PORTRAIT ? 62 : 48);
  U_PERSP.value = H / (2 * Math.tan(fov * Math.PI / 360));
  U_PR.value = DPR;
}

/* ---------- 16) 粒子更新 ---------- */
function updateDust(dt){
  if (!dustGeo) return;
  var pos = dustPos, vel = dustVel, life = dustLife;
  var wind = 0.55 + liveMid * 0.45 + gustAmt * 1.4;
  var i, i3, a;
  for (i = 0; i < dustCount; i++){
    i3 = i * 3;
    life[i] -= dt;
    if (life[i] <= 0){
      resetDustParticle(i, false);
      continue;
    }
    pos[i3] += (vel[i3] - wind * 0.16) * dt + Math.sin(animT * 0.7 + dustSeed[i] * 6.2832) * 0.10 * dt;
    pos[i3 + 1] += vel[i3 + 1] * dt + Math.cos(animT * 0.5 + dustSeed[i] * 9.4) * 0.06 * dt;
    pos[i3 + 2] += vel[i3 + 2] * dt;
    if (pos[i3 + 1] > 33) pos[i3 + 1] = 0.2;
    if (pos[i3] < -60) pos[i3] = 56;
    else if (pos[i3] > 60) pos[i3] = -56;
    if (pos[i3 + 2] > 18) pos[i3 + 2] = -86;
    else if (pos[i3 + 2] < -88) pos[i3 + 2] = 14;
    a = Math.min(1, life[i] * 1.8) * (0.55 + 0.45 * Math.sin(animT * (0.7 + dustSeed[i] * 2.1) + dustSeed[i] * 31));
    if (a < 0) a = 0;
    dustGeo.attributes.aLife.array[i] = a * (RM ? 0.68 : 1.0);
  }
  dustGeo.attributes.position.needsUpdate = true;
  dustGeo.attributes.aLife.needsUpdate = true;
}

function updateDandelions(dt){
  if (!dandGeo) return;
  var pos = dandPos, vel = dandVel;
  var wind = 0.50 + liveTreble * 0.40 + gustAmt * 0.7;
  for (var i = 0; i < dandCount; i++){
    var i3 = i * 3;
    pos[i3] += (vel[i3] - wind * 0.24) * dt;
    pos[i3 + 1] += (vel[i3 + 1] + Math.sin(animT * 0.6 + dandSeed[i] * 6.2832) * 0.12) * dt;
    pos[i3 + 2] += vel[i3 + 2] * dt + Math.cos(animT * 0.42 + dandSeed[i] * 4.4) * 0.05 * dt;
    if (pos[i3] < -56){ pos[i3] = 54; pos[i3 + 1] = 1.0 + hash1(i * 3.3 + animT) * 26; }
    else if (pos[i3] > 56){ pos[i3] = -54; }
    if (pos[i3 + 1] < 0.4) pos[i3 + 1] = 26;
    else if (pos[i3 + 1] > 30) pos[i3 + 1] = 0.6;
    if (pos[i3 + 2] > 16) pos[i3 + 2] = -82;
    else if (pos[i3 + 2] < -84) pos[i3 + 2] = 14;
    var al = 0.52 + 0.34 * Math.sin(animT * (0.5 + dandSeed[i]) + dandSeed[i] * 20.0);
    al = clampN(al + gustAmt * 0.10, 0.25, 0.95);
    dandGeo.attributes.aAlpha.array[i] = al;
  }
  dandGeo.attributes.position.needsUpdate = true;
  dandGeo.attributes.aAlpha.needsUpdate = true;
}

/* ---------- 17) 音画联动 / 氛围 ---------- */
function updateFX(dt){
  beatPulse *= Math.exp(-dt * 3.6);
  if (beatPulse < 0.001) beatPulse = 0;
  camKick *= Math.exp(-dt * 4.3);
  if (camKick < 0.001) camKick = 0;
  glareAmt *= Math.exp(-dt * 1.85);
  if (glareAmt < 0.002) glareAmt = 0;
  gustAmt *= Math.exp(-dt * 1.5);
  if (gustAmt < 0.002) gustAmt = 0;

  U_BASS.value = liveBass;
  U_BEAT.value = beatPulse;
  U_TREBLE.value = liveTreble;
  U_GLARE.value = glareAmt;

  if (rayGroup){
    for (var i = 0; i < rayGroup.children.length; i++){
      var r = rayGroup.children[i];
      r.material.rotation += dt * (0.006 + i * 0.0009) * (RM ? 0.3 : 1);
      r.material.opacity = (0.030 + (i % 4) * 0.008) * (1 + glareAmt * 0.55 + beatPulse * 0.20);
    }
  }
  for (var m = 0; m < mistSprites.length; m++){
    var sp = mistSprites[m];
    sp.material.opacity = (0.055 + (m % 3) * 0.018) * (1 + liveBass * 0.35 + beatPulse * 0.15);
    sp.position.x += Math.sin(animT * 0.05 + m * 1.7) * 0.006;
  }
  if (coatMesh){
    coatMesh.rotation.x = -0.07 + Math.sin(animT * 1.05 + 0.6) * 0.055 * (RM ? 0.2 : 1);
    coatMesh.rotation.z = Math.sin(animT * 0.83) * 0.04 * (RM ? 0.2 : 1);
    var tail = figureGroup.getObjectByName("coatTail");
    if (tail) tail.rotation.z = Math.sin(animT * 1.35 + 1.7) * 0.18 * (RM ? 0.25 : 1);
  }
  if (fireSprite){
    var fl = 0.78 + Math.sin(animT * 9.3) * 0.08 + Math.sin(animT * 17.1 + 1.2) * 0.06;
    fireSprite.scale.set(1.05 * fl, 1.25 * fl, 1);
    fireSprite.material.opacity = 0.62 + 0.22 * fl;
  }
  if (sunLight){
    sunLight.intensity = 3.2 + liveBass * 0.85 + beatPulse * 0.55;
    sunLight.position.x = -6 + Math.sin(animT * 0.07) * 2;
  }
  if (hemiLight) hemiLight.intensity = 0.82 + liveMid * 0.18;
  if (fillLight) fillLight.intensity = 0.58 + liveMid * 0.16;
}

/* ---------- 18) 后处理 ---------- */
function buildPost(){
  var w = Math.max(1, Math.round(W * DPR));
  var h = Math.max(1, Math.round(H * DPR));
  var rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    samples: 4
  });
  var u = {
    uTex: { value: rt.texture },
    uRes: { value: new THREE.Vector2(w, h) },
    uSun: { value: new THREE.Vector2(0.5, 0.45) },
    uTime: U_TIME,
    uBass: U_BASS,
    uBeat: U_BEAT,
    uTreble: U_TREBLE,
    uGlare: U_GLARE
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

function renderScene(){
  if (!renderer || !scene || !camera || !post) return;
  if (tempV3){
    tempV3.set(SUN_X, SUN_Y, SUN_Z).project(camera);
    post.uniforms.uSun.value.set(tempV3.x * 0.5 + 0.5, tempV3.y * 0.5 + 0.5);
  }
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
  var s = songName ? ("LIZI · " + songName) : "LIZI · 末日高架桥";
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
  if (tcEl) tcEl.innerHTML = "<b>TC</b>" + pad2(mm) + ":" + pad2(ss) + ":" + pad2(ff);
  if (progFillEl){
    if (duration > 0) progFillEl.style.transform = "scaleX(" + clamp01(t / duration).toFixed(4) + ")";
    else progFillEl.style.transform = "scaleX(0)";
  }
  if (blEl){
    blEl.textContent = "621 · APOCALYPTIC OVERPASS · " + (S.playing ? "CROSSING" : "STILL");
  }
  if (acTxtEl){
    acTxtEl.textContent = "ASH · " + (liveBpm > 0 ? Math.round(liveBpm) + " BPM" : "∞ BPM");
  }
  if (acDotEl){
    var r = Math.round(accent.r), g = Math.round(accent.g), b = Math.round(accent.b);
    acDotEl.style.background = "rgb(" + r + "," + g + "," + b + ")";
    acDotEl.style.boxShadow = "0 0 10px rgba(" + r + "," + g + "," + b + ",.9)";
  }
}

function sanitizeAccent(a){
  var fallback = { r: 255, g: 90, b: 40 };
  if (!Array.isArray(a) || a.length < 3) return fallback;
  var r = Number(a[0]), g = Number(a[1]), b = Number(a[2]);
  if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return fallback;
  r = Math.round(clampN(r, 0, 255));
  g = Math.round(clampN(g, 0, 255));
  b = Math.round(clampN(b, 0, 255));
  if (r + g + b < 30) return fallback;
  return { r: r, g: g, b: b };
}

function applyAccentUniform(){
  var ar = accent.r / 255, ag = accent.g / 255, ab = accent.b / 255;
  if (U_ACCENT.value) U_ACCENT.value.setRGB(ar, ag, ab);
  if (warmRim){
    warmRim.setRGB(
      0.82 + 0.18 * ar,
      0.344 + 0.18 * ag,
      0.106 + 0.18 * ab
    );
  }
}

/* ---------- 20) 消息 ---------- */
window.addEventListener("message", function(ev){
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      gotInit = true;
      S.lines = normLines(p.lines);
      accent = sanitizeAccent(p.accent);
      applyAccentUniform();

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
      else {
        pendingInit = true;
        S.idx = S.lines.length ? idxAt(S.t) : -1;
        setEmpty(S.lines.length === 0);
      }
      updateHUD(1);

    } else if (d.type === "tick"){
      var tt = Number(p.time);
      if (isFinite(tt)) S.t = tt;
      if (typeof p.playing === "boolean") S.playing = p.playing;

    } else if (d.type === "beat"){
      var lv = clamp01(p.level);
      var strong = (lv > 0.5) || (p.index === 0 && lv > 0.26);
      beatPulse = Math.max(beatPulse, strong ? (0.45 + lv * 0.85) : (0.14 + lv * 0.22));
      camKick = Math.max(camKick, strong ? (0.12 + lv * 0.42) : 0.05);
      glareAmt = Math.max(glareAmt, strong ? (0.55 + lv * 0.55) : (0.16 + lv * 0.22));
      gustAmt = Math.max(gustAmt, strong ? (0.75 + lv * 0.55) : (0.20 + lv * 0.25));
      if (glReady){
        burstDust(0, deckTopY(GAP_A) + 0.5, GAP_A - 0.5, RM ? 2 : (strong ? 14 : 5), 0.7);
      }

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

/* ---------- 21) 输入转发 ---------- */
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

/* ---------- 22) 适配 ---------- */
function applySize(){
  ASPECT = W / Math.max(1, H);
  IS_PORTRAIT = ASPECT < 0.92;
  if (camera){
    camera.aspect = ASPECT;
    camera.fov = IS_PORTRAIT ? 62 : 48;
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
  updatePerspUniform();
}

window.addEventListener("resize", function(){
  readSize();
  if (glReady) applySize();
  else applySize();
  relayout = glReady;
});

/* ---------- 23) GL 启动（ready 之后） ---------- */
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
    renderer.setClearColor(0x0c0403, 1);
    if (THREE.ColorManagement) THREE.ColorManagement.enabled = false;
    if ("outputColorSpace" in renderer && THREE.LinearSRGBColorSpace){
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    }
    renderer.toneMapping = (THREE.NoToneMapping != null) ? THREE.NoToneMapping : 0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = (THREE.PCFSoftShadowMap != null) ? THREE.PCFSoftShadowMap : 1;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x4a1608, 0.0032);
    camera = new THREE.PerspectiveCamera(IS_PORTRAIT ? 62 : 48, ASPECT, 0.08, 900);

    tempV = new THREE.Vector3();
    tempV2 = new THREE.Vector3();
    tempV3 = new THREE.Vector3();

    U_ACCENT.value = new THREE.Color(accent.r / 255, accent.g / 255, accent.b / 255);

    buildMaterials();
    buildLights();
    buildSky();
    buildSea();
    buildCity();
    buildTowers();
    buildBridge();
    buildFigure();
    buildMist();
    buildDustPool();
    buildDandelions();
    buildLetterRoot();
    applyAccentUniform();
    buildPost();
    initCameraState();
    camera.position.copy(camPosCur);
    camera.lookAt(camLookCur);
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

/* ---------- 24) 主循环 ---------- */
function frame(now){
  var js0 = nowMs();
  try {
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    animT += dt * (S.playing ? 1.0 : 0.28) * (RM ? 0.72 : 1.0);

    U_TIME.value = animT;

    var want = idxAt(S.t);
    if (glReady && camera && scene){
      updateCamera(dt);
      updateCameraFov(dt);
      handleWant(want);
      if (relayout){
        relayout = false;
        if (curLine && curLine.idx === S.idx){
          var ridx = curLine.idx;
          killLine(curLine, true);
          curLine = buildLine(ridx);
        }
      }
      if (curLine) updateLine(curLine, dt);
      updateDying(dt);
      updateDust(dt);
      updateDandelions(dt);
      updateFX(dt);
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

/* ---------- 25) 启动 ---------- */
setTimeout(bootGL, 90);
requestAnimationFrame(frame);

})();
