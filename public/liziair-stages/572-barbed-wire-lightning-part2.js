

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '雷霆荆棘',
  items: [
    { key: 'shake', label: '震动', type: 'switch', def: true }
  ]
};
addEventListener('message', function (e) {
  var d = e.data;
  if (!d || d.__c100 !== 1 || d.type !== 'setting' || !d.payload) return;
  if (d.payload.key === 'shake') window.__liziShake = d.payload.value !== false;
});
/* ---------- 自检口：最外层、无条件 ---------- */
var LZ_ST = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var LZ_RM = false;
try { LZ_RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
var LZ_GL = true;
window.__stage = function () {
  var i = LZ_ST.idx, L = LZ_ST.lines;
  return {
    lines: L.length,
    idx: i,
    t: isFinite(LZ_ST.t) ? LZ_ST.t : 0,
    playing: !!LZ_ST.playing,
    frames: LZ_ST.frames,
    js: Math.round((LZ_ST.js || 0) * 100) / 100,
    err: LZ_ST.err == null ? "" : String(LZ_ST.err),
    text: (i >= 0 && L[i] && L[i].text != null) ? String(L[i].text) : "",
    gl: LZ_GL,
    rm: LZ_RM
  };
};

/* ---------- ready：第一个 rAF 无条件发一次 ---------- */
var LZ_READY = false;
function lzSendReady() {
  if (LZ_READY) return;
  LZ_READY = true;
  try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) { console.error(e); }
}
requestAnimationFrame(lzSendReady);
setTimeout(lzSendReady, 800);

(function () {
"use strict";

/* =====================================================================
   572 · 雷霆荆棘 / BARBED WIRE LIGHTNING
   3D 带刺金属荆棘藤蔓 + 管道编成的立体歌词 + 高压紫电
   ===================================================================== */

var DEFAULT_ACC = [158, 110, 255];
var ACC = [158, 110, 255];
var lastLogAt = 0;
function logErr(e) {
  var now = Date.now();
  if (now - lastLogAt > 1000) { lastLogAt = now; try { console.error(e); } catch (_e) {} }
}
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, k) { return a + (b - a) * k; }
function easeOutCubic(p) { return 1 - Math.pow(1 - p, 3); }
function easeOutQuint(p) { return 1 - Math.pow(1 - p, 5); }

/* 确定性随机：荆棘布局每次加载一致 */
var rndSeed = 0x5721a3c7;
function rnd() { rndSeed = (rndSeed * 1664525 + 1013904223) >>> 0; return rndSeed / 4294967296; }
function rr(a, b) { return a + (b - a) * rnd(); }
function hash1(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function noise1(x) {
  var i = Math.floor(x), f = x - i;
  f = f * f * (3 - 2 * f);
  return (hash1(i) * (1 - f) + hash1(i + 1) * f) * 2 - 1;
}

/* ---------- DOM ---------- */
var cv = document.getElementById("cv");
var veilEl = document.getElementById("veil");
var flashEl = document.getElementById("flash");
var tearEl = document.getElementById("tear");
var tcEl = document.getElementById("tc");
var songNameEl = document.getElementById("songName");
var songArtEl = document.getElementById("songArt");
var bpmEl = document.getElementById("bpm");
var barsEl = document.getElementById("bars");
var emptyEl = document.getElementById("empty");
var standbyEl = document.getElementById("standby");
var barList = barsEl ? barsEl.getElementsByTagName("i") : [];

/* ---------- 尺寸 ---------- */
var W = 1440, H = 900, DPR = 1, ASPECT = 16 / 9;
function readDims() {
  W = (typeof window.innerWidth === "number" && isFinite(window.innerWidth) && window.innerWidth > 0) ? window.innerWidth : 1440;
  H = (typeof window.innerHeight === "number" && isFinite(window.innerHeight) && window.innerHeight > 0) ? window.innerHeight : 900;
  DPR = Math.min(2, window.devicePixelRatio || 1);
  ASPECT = W / H;
}
readDims();

/* ---------- 全局状态 ---------- */
var renderer = null, scene = null, camera = null, glReady = false;
var clockNow = 0, lastNowMs = 0;

var curIdx = -2, needLine = true, lineRec = null;
var falling = [];

var live = { level: 0, bass: 0, mid: 0, treble: 0, bpm: 0 };
var liveT = { level: 0, bass: 0, mid: 0, treble: 0, bpm: 0 };
var beatPulse = 0, shake = 0, flash = 0, shotAge = 9;

var skyMat = null, rimLight = null, charLight = null, fillLight = null, cloudKeyLight = null;

/* ===================================================================== */
/*  GL·场景 / 灯光 / 天空 / 荆棘藤蔓 / 尘埃                              */
/* ===================================================================== */

var vines = [];
var ironMat = null, ironDarkMat = null;
var dustPts = null, dustGeo = null, dustPos = null, dustBase = null;
var skyMesh = null;

function accentVec() {
  var ar = clamp(ACC[0], 0, 255) / 255;
  var ag = clamp(ACC[1], 0, 255) / 255;
  var ab = clamp(ACC[2], 0, 255) / 255;
  var vr = 0.62, vg = 0.40, vb = 1.0;
  return [lerp(vr, ar, 0.42), lerp(vg, ag, 0.42), lerp(vb, ab, 0.42)];
}

function applyAccent() {
  var c = accentVec();
  var r = Math.round(c[0] * 255), g = Math.round(c[1] * 255), b = Math.round(c[2] * 255);
  try { document.documentElement.style.setProperty("--acc", "rgb(" + r + "," + g + "," + b + ")"); } catch (e) {}
  if (rimLight && rimLight.color) rimLight.color.setRGB(c[0] * 0.9, c[1] * 0.85, c[2]);
  if (fillLight && fillLight.color) fillLight.color.setRGB(c[0] * 0.55, c[1] * 0.62, c[2]);
  if (charLight && charLight.color) charLight.color.setRGB(c[0], c[1] * 0.92, c[2]);
  if (skyMat && skyMat.uniforms && skyMat.uniforms.uAccent) {
    skyMat.uniforms.uAccent.value.setRGB(c[0], c[1], c[2]);
  }
  if (glowMat && glowMat.color) glowMat.color.setRGB(c[0] * 0.75, c[1] * 0.45, c[2]);
}

function initGL() {
  if (glReady) return;
  try {
    if (typeof THREE === "undefined") throw new Error("THREE unavailable");
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.10;
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x04060b, 0.021);

    camera = new THREE.PerspectiveCamera(55, ASPECT, 0.1, 220);
    camera.position.set(0, 0.22, 8.4);
    camera.lookAt(0, 0.05, 1.0);

    buildLights();
    buildSky();
    buildVines();
    buildDust();
    initTextSystem();
    applyAccent();

    glReady = true;
    try {
      cv.addEventListener("webglcontextlost", function (ev) {
        try { ev.preventDefault(); } catch (e) {}
        LZ_ST.err = "webgl context lost";
      }, false);
    } catch (e) {}
  } catch (e) {
    LZ_ST.err = String((e && e.message) || e);
    logErr(e);
  }
}

function buildLights() {
  scene.add(new THREE.AmbientLight(0x1c2434, 1.05));
  scene.add(new THREE.HemisphereLight(0x584896, 0x04060a, 0.85));

  var key = new THREE.DirectionalLight(0xc2d6ff, 1.9);
  key.position.set(6, 9, 7);
  scene.add(key);

  rimLight = new THREE.DirectionalLight(0x8a48ff, 2.1);
  rimLight.position.set(-7, 4, -4);
  scene.add(rimLight);

  charLight = new THREE.PointLight(0x9a6bff, 34, 14, 2);
  charLight.position.set(0, 0.5, 2.4);
  scene.add(charLight);

  fillLight = new THREE.PointLight(0x3355ff, 26, 26, 2);
  fillLight.position.set(0, -2.4, 6.5);
  scene.add(fillLight);

  var back = new THREE.PointLight(0x6a2ad0, 30, 30, 2);
  back.position.set(0, 3.5, -9);
  scene.add(back);
}

function buildSky() {
  var vs = [
    "varying vec3 vDir;",
    "void main(){",
    "  vDir = position;",
    "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
    "}"
  ].join("\n");

  var fs = [
    "precision highp float;",
    "varying vec3 vDir;",
    "uniform float uTime;",
    "uniform float uFlash;",
    "uniform float uBass;",
    "uniform vec3 uAccent;",
    "float hash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }",
    "float vnoise(vec3 x){",
    "  vec3 i = floor(x); vec3 f = fract(x);",
    "  f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),",
    "                 mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),",
    "             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),",
    "                 mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);",
    "}",
    "float fbm(vec3 p){",
    "  float v = 0.0; float a = 0.5;",
    "  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.05; a *= 0.5; }",
    "  return v;",
    "}",
    "void main(){",
    "  vec3 d = normalize(vDir);",
    "  float n = fbm(d * 2.5 + vec3(0.0, uTime * 0.040, uTime * 0.014));",
    "  float n2 = fbm(d * 5.4 + vec3(uTime * 0.062, uTime * 0.022, -uTime * 0.040));",
    "  vec3 deep = vec3(0.005, 0.008, 0.015);",
    "  vec3 iron = vec3(0.048, 0.058, 0.084);",
    "  vec3 violet = vec3(0.26, 0.10, 0.52);",
    "  vec3 col = mix(deep, iron, smoothstep(0.22, 0.82, n));",
    "  col = mix(col, violet, pow(smoothstep(0.42, 1.0, n2), 3.0) * (0.42 + uBass * 0.95));",
    "  float horizon = pow(clamp(1.0 - abs(d.y) * 1.35, 0.0, 1.0), 6.0);",
    "  col += uAccent * horizon * 0.26;",
    "  float shaft = pow(max(0.0, 1.0 - abs(d.x * 1.5 + sin(d.y * 3.0 + uTime * 0.09) * 0.22)), 9.0) * smoothstep(-0.2, 0.55, d.y);",
    "  col += violet * shaft * 0.16;",
    "  col += vec3(0.72, 0.60, 1.0) * uFlash * (0.34 + 0.36 * n2);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  skyMat = new THREE.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    uniforms: {
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uBass: { value: 0 },
      uAccent: { value: new THREE.Color(0.62, 0.40, 1.0) }
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });
  skyMesh = new THREE.Mesh(new THREE.SphereGeometry(95, 40, 24), skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -1000;
  scene.add(skyMesh);
}

/* ---------- 荆棘藤蔓 ---------- */
var vineBarbData = [];

function barbAt(curve, u, radius, big) {
  var p = curve.getPoint(clamp(u, 0.001, 0.999));
  var tan = curve.getTangent(clamp(u, 0.001, 0.999));
  if (!p || !tan) return null;
  var up = Math.abs(tan.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  var d1 = new THREE.Vector3().crossVectors(tan, up);
  if (d1.lengthSq() < 1e-6) d1.set(1, 0, 0);
  d1.normalize();
  var d2 = new THREE.Vector3().crossVectors(tan, d1).normalize();
  var ang = rnd() * Math.PI * 2;
  var dir = d1.multiplyScalar(Math.cos(ang)).add(d2.multiplyScalar(Math.sin(ang))).normalize();
  var q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  var sc = radius * (big ? 1.45 : 1.15);
  return {
    pos: p,
    quat: q,
    scale: new THREE.Vector3(sc * rr(0.7, 1.3), radius * rr(5.5, 9.5) * (big ? 1.5 : 1), sc * rr(0.7, 1.3))
  };
}

function addVine(curve, radius, mat, barbCount, bigBarbs) {
  var geo = new THREE.TubeGeometry(curve, 64, radius, 5, false);
  var mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = true;
  scene.add(mesh);
  var rec = { curve: curve, mesh: mesh, radius: radius };
  vines.push(rec);
  var n = barbCount | 0;
  for (var i = 0; i < n; i++) {
    var b = barbAt(curve, (i + rr(0.15, 0.85)) / n, radius, bigBarbs);
    if (b) vineBarbData.push(b);
  }
  return rec;
}

function buildVineBarbs() {
  if (!vineBarbData.length) return;
  var cone = new THREE.ConeGeometry(1, 1, 4, 1, false);
  cone.translate(0, 0.5, 0);
  var mat = new THREE.MeshStandardMaterial({ color: 0x7d8496, metalness: 1.0, roughness: 0.30, flatShading: true });
  var im = new THREE.InstancedMesh(cone, mat, vineBarbData.length);
  im.frustumCulled = false;
  var dummy = new THREE.Object3D();
  for (var i = 0; i < vineBarbData.length; i++) {
    var b = vineBarbData[i];
    dummy.position.copy(b.pos);
    dummy.quaternion.copy(b.quat);
    dummy.scale.copy(b.scale);
    dummy.updateMatrix();
    im.setMatrixAt(i, dummy.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  scene.add(im);
}

function buildVines() {
  ironMat = new THREE.MeshStandardMaterial({
    color: 0x343843, metalness: 0.94, roughness: 0.33,
    emissive: 0x080a14, emissiveIntensity: 1.0
  });
  ironDarkMat = new THREE.MeshStandardMaterial({
    color: 0x14161d, metalness: 0.90, roughness: 0.42,
    emissive: 0x05040a, emissiveIntensity: 1.0
  });

  var i, j, pts, u;

  /* 横向铁丝栅栏 */
  for (i = 0; i < 24; i++) {
    var y0 = rr(-5.6, 5.6);
    var z0 = rr(-15.5, 2.6);
    var xa = rr(-17, -9), xb = rr(9, 17);
    pts = [];
    var segs = 6 + (i % 3);
    for (j = 0; j <= segs; j++) {
      u = j / segs;
      pts.push(new THREE.Vector3(
        lerp(xa, xb, u) + (j ? rr(-0.55, 0.55) : 0),
        y0 + Math.sin(u * Math.PI) * rr(-0.9, 0.9) + (j ? rr(-0.34, 0.34) : 0),
        z0 + (j ? rr(-0.55, 0.55) : 0)
      ));
    }
    addVine(new THREE.CatmullRomCurve3(pts), rr(0.011, 0.028), ironMat, 12 + ((i * 5) % 14), false);
  }

  /* 斜向扯紧的荆棘 */
  for (i = 0; i < 14; i++) {
    var sx = rr(-12, 12);
    var sy = rr(-7, -3);
    var ex = sx + rr(-6, 6);
    var ey = rr(2.5, 7);
    var zz = rr(-13, 1.6);
    pts = [];
    for (j = 0; j <= 7; j++) {
      u = j / 7;
      pts.push(new THREE.Vector3(
        lerp(sx, ex, u) + (j ? rr(-0.7, 0.7) : 0),
        lerp(sy, ey, u) + (j ? rr(-0.4, 0.4) : 0),
        zz + (j ? rr(-0.8, 0.8) : 0)
      ));
    }
    addVine(new THREE.CatmullRomCurve3(pts), rr(0.012, 0.03), ironMat, 18, false);
  }

  /* 中景：紧贴歌词前后的细铁丝，制造遮挡 */
  for (i = 0; i < 8; i++) {
    var my = rr(-2.2, 2.6);
    var mz = rr(1.4, 3.4);
    pts = [];
    for (j = 0; j <= 6; j++) {
      u = j / 6;
      pts.push(new THREE.Vector3(
        lerp(-8.5, 8.5, u) + (j ? rr(-0.4, 0.4) : 0),
        my + Math.sin(u * Math.PI * 1.4 + i) * rr(1.0, 2.2) + (j ? rr(-0.2, 0.2) : 0),
        mz + (j ? rr(-0.3, 0.3) : 0)
      ));
    }
    addVine(new THREE.CatmullRomCurve3(pts), rr(0.009, 0.018), ironMat, 9, false);
  }

  /* 前景：贴近镜头的粗荆棘，部分遮住歌词 */
  for (i = 0; i < 7; i++) {
    var fz = rr(5.3, 7.1);
    var fy = (i % 2 === 0) ? rr(-4.6, -1.9) : rr(1.9, 4.6);
    pts = [];
    for (j = 0; j <= 5; j++) {
      u = j / 5;
      pts.push(new THREE.Vector3(
        lerp(-7.5, 7.5, u) + (j ? rr(-0.6, 0.6) : 0),
        fy + Math.sin(u * Math.PI + i * 1.7) * rr(0.5, 1.5) + (j ? rr(-0.3, 0.3) : 0),
        fz + (j ? rr(-0.3, 0.3) : 0)
      ));
    }
    addVine(new THREE.CatmullRomCurve3(pts), rr(0.022, 0.042), ironDarkMat, 18, true);
  }

  /* 远景铁丝环／线圈 */
  for (i = 0; i < 3; i++) {
    var ry = rr(-1.5, 1.5);
    var rz = rr(-8.5, -3.5);
    var rad = rr(3.4, 5.2);
    pts = [];
    for (j = 0; j < 12; j++) {
      var a = j / 12 * Math.PI * 2;
      pts.push(new THREE.Vector3(
        Math.cos(a) * rad * rr(0.9, 1.08),
        ry + Math.sin(a) * rad * rr(0.85, 1.05),
        rz + Math.sin(a * 2 + i) * rr(0.2, 0.8)
      ));
    }
    addVine(new THREE.CatmullRomCurve3(pts, true), rr(0.012, 0.02), ironMat, 22, false);
  }

  buildVineBarbs();
}

/* ---------- 尘埃 ---------- */
function buildDust() {
  var N = 900;
  var pos = new Float32Array(N * 3);
  var base = new Float32Array(N * 3);
  for (var i = 0; i < N; i++) {
    var x = rr(-19, 19), y = rr(-9, 10), z = rr(-17, 7);
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
  }
  dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  var mat = new THREE.PointsMaterial({
    color: 0x8892bb, size: 0.05, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
  });
  dustPts = new THREE.Points(dustGeo, mat);
  dustPts.frustumCulled = false;
  dustPos = pos; dustBase = base;
  scene.add(dustPts);
}
/* ===================================================================== */
/*  3D 文字：字形遮罩 → 横竖丝 → TubeGeometry 管路 → 逐字通电            */
/* ===================================================================== */

var rustMat = null, litMat = null, glowMat = null, tmpColor = null;
var glyphCanvas = null, glyphCtx = null;
var GLYPH_SIZE = 96;

function initTextSystem() {
  rustMat = new THREE.MeshStandardMaterial({
    color: 0x714c37, metalness: 0.90, roughness: 0.44,
    emissive: 0x1d0b05, emissiveIntensity: 1.5
  });
  litMat = new THREE.MeshStandardMaterial({
    color: 0xdccbff, metalness: 0.48, roughness: 0.18,
    emissive: 0x7b2bff, emissiveIntensity: 3.0
  });
  glowMat = new THREE.MeshBasicMaterial({
    color: 0x8a3cff, transparent: true, opacity: 0.17,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  glowMat.fog = false;
  tmpColor = new THREE.Color();

  glyphCanvas = document.createElement("canvas");
  glyphCanvas.width = GLYPH_SIZE;
  glyphCanvas.height = GLYPH_SIZE;
  glyphCtx = glyphCanvas.getContext("2d", { willReadFrequently: true });
}

function glyphAlpha(ch) {
  if (!glyphCtx) return null;
  var g = glyphCtx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, GLYPH_SIZE, GLYPH_SIZE);
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 76px \"Microsoft YaHei\",\"PingFang SC\",\"Noto Sans SC\",\"Heiti SC\",sans-serif";
  try { g.fillText(ch, GLYPH_SIZE / 2, GLYPH_SIZE / 2 + 2); } catch (e) { return null; }
  var img;
  try { img = g.getImageData(0, 0, GLYPH_SIZE, GLYPH_SIZE).data; } catch (e) { return null; }
  var out = new Uint8Array(GLYPH_SIZE * GLYPH_SIZE);
  for (var i = 0; i < out.length; i++) out[i] = img[i * 4 + 3];
  return out;
}

function rowRuns(a, y, x0, x1) {
  var runs = [], s = -1, last = -999;
  for (var x = x0; x <= x1; x++) {
    if (a[y * GLYPH_SIZE + x] > 100) {
      if (s < 0) s = x;
      last = x;
    } else if (s >= 0) {
      if (x - last <= 1) continue;
      runs.push([s, last]);
      s = -1;
    }
  }
  if (s >= 0) runs.push([s, last]);
  var out = [];
  for (var i = 0; i < runs.length; i++) if (runs[i][1] - runs[i][0] >= 1) out.push(runs[i]);
  return out;
}

function colRuns(a, x, y0, y1) {
  var runs = [], s = -1, last = -999;
  for (var y = y0; y <= y1; y++) {
    if (a[y * GLYPH_SIZE + x] > 100) {
      if (s < 0) s = y;
      last = y;
    } else if (s >= 0) {
      if (y - last <= 1) continue;
      runs.push([s, last]);
      s = -1;
    }
  }
  if (s >= 0) runs.push([s, last]);
  var out = [];
  for (var i = 0; i < runs.length; i++) if (runs[i][1] - runs[i][0] >= 1) out.push(runs[i]);
  return out;
}

function mergeGeos(list) {
  if (!list || !list.length) return null;
  var vc = 0, ic = 0, i, g;
  for (i = 0; i < list.length; i++) {
    g = list[i];
    if (!g || !g.attributes || !g.attributes.position || !g.index) continue;
    vc += g.attributes.position.count;
    ic += g.index.count;
  }
  if (!vc || !ic) return null;
  var posArr = new Float32Array(vc * 3);
  var norArr = new Float32Array(vc * 3);
  var idxArr = vc < 65535 ? new Uint16Array(ic) : new Uint32Array(ic);
  var vo = 0, io = 0;
  for (i = 0; i < list.length; i++) {
    g = list[i];
    if (!g || !g.attributes || !g.attributes.position || !g.index) continue;
    posArr.set(g.attributes.position.array, vo * 3);
    if (g.attributes.normal) norArr.set(g.attributes.normal.array, vo * 3);
    var ia = g.index.array, cnt = g.index.count;
    for (var k = 0; k < cnt; k++) idxArr[io + k] = ia[k] + vo;
    vo += g.attributes.position.count;
    io += cnt;
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(norArr, 3));
  geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  for (i = 0; i < list.length; i++) { try { list[i].dispose(); } catch (e) {} }
  return geo;
}

/* 把字形采样成横竖交错的铁丝管路 */
function buildCharGeo(ch, cellH, cellW, radius, ci) {
  var a = glyphAlpha(ch);
  if (!a) return null;
  var minX = GLYPH_SIZE, minY = GLYPH_SIZE, maxX = -1, maxY = -1;
  var x, y, off;
  for (y = 0; y < GLYPH_SIZE; y++) {
    off = y * GLYPH_SIZE;
    for (x = 0; x < GLYPH_SIZE; x++) {
      if (a[off + x] > 60) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  var bw = maxX - minX + 1, bh = maxY - minY + 1;
  var s = Math.min((cellH * 0.92) / bh, (cellW * 0.92) / bw);
  if (!isFinite(s) || s <= 0) return null;
  var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;

  var geos = [], curves = [];
  var r, q, steps, px, py, wx, wy, wz, curve, tseg;
  var zDepth = cellH * 0.055;

  /* 横向铁丝 */
  for (py = minY + 1; py <= maxY; py += 4) {
    var runs = rowRuns(a, py, minX, maxX);
    for (r = 0; r < runs.length; r++) {
      var x0 = runs[r][0], x1 = runs[r][1];
      if (x1 - x0 < 1) continue;
      steps = Math.max(2, Math.min(7, Math.round((x1 - x0) / 14) + 1));
      var pts = [];
      for (q = 0; q <= steps; q++) {
        px = x0 + (x1 - x0) * q / steps;
        wx = (px - cx) * s;
        wy = (cy - py) * s + Math.sin(px * 0.11 + py * 0.07 + ci * 1.3) * cellH * 0.010;
        wz = Math.sin(px * 0.07 + py * 0.05 + ci * 1.7) * zDepth;
        pts.push(new THREE.Vector3(wx, wy, wz));
      }
      curve = new THREE.CatmullRomCurve3(pts);
      tseg = Math.max(3, Math.min(16, Math.round((x1 - x0) * s / (radius * 8))));
      geos.push(new THREE.TubeGeometry(curve, tseg, radius, 5, false));
      curves.push(curve);
    }
  }

  /* 竖向铁丝 */
  for (px = minX + 1; px <= maxX; px += 6) {
    var vruns = colRuns(a, px, minY, maxY);
    for (r = 0; r < vruns.length; r++) {
      var y0 = vruns[r][0], y1 = vruns[r][1];
      if (y1 - y0 < 1) continue;
      steps = Math.max(2, Math.min(7, Math.round((y1 - y0) / 14) + 1));
      var pts2 = [];
      for (q = 0; q <= steps; q++) {
        py = y0 + (y1 - y0) * q / steps;
        wx = (px - cx) * s + Math.sin(py * 0.09 + px * 0.06 + ci) * cellH * 0.012;
        wy = (cy - py) * s;
        wz = Math.cos(px * 0.06 + py * 0.08 + ci * 2.1) * zDepth;
        pts2.push(new THREE.Vector3(wx, wy, wz));
      }
      curve = new THREE.CatmullRomCurve3(pts2);
      tseg = Math.max(3, Math.min(16, Math.round((y1 - y0) * s / (radius * 8))));
      geos.push(new THREE.TubeGeometry(curve, tseg, radius, 5, false));
      curves.push(curve);
    }
  }

  if (!geos.length) return null;
  var geo = mergeGeos(geos);
  if (!geo) return null;
  return { geo: geo, curves: curves };
}

function charTimes(line) {
  var arr = Array.from(String(line.text == null ? "" : line.text));
  var n = arr.length, out = [], i;
  var cs = line.chars;
  var lt = isFinite(line.t) ? line.t : 0;
  if (cs && cs.length) {
    var first = cs[0] ? Number(cs[0].t) : NaN;
    var rel = isFinite(first) && first < lt - 0.08;
    for (i = 0; i < n; i++) {
      var j = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
      var cell = cs[j] || null;
      var ct = cell ? Number(cell.t) : NaN;
      out.push(isFinite(ct) ? (rel ? lt + ct : ct) : null);
    }
  } else {
    var d = (isFinite(line.dur) && line.dur > 0) ? line.dur : 3.4;
    var span = d * 0.9;
    for (i = 0; i < n; i++) out.push(lt + span * i / Math.max(1, n));
  }
  return out;
}

function startLine(idx) {
  if (!scene) return;
  var line = LZ_ST.lines[idx];
  retireLine();
  if (!line) return;
  var text = String(line.text == null ? "" : line.text);
  var chars = Array.from(text);
  var n = chars.length;
  if (!n) return;

  var times = charTimes(line);
  var targetW = Math.min(11.7, Math.max(2.6, n * 1.62));
  var cellW = targetW / n;
  var cellH = Math.min(1.55, cellW * 1.02);
  var radius = clamp(cellH * 0.015, 0.0105, 0.030);

  var group = new THREE.Group();
  group.position.set(0, 0.34, 1.0);
  group.rotation.set(0.05, -0.10, 0);
  var baseScale = 0.92;
  group.scale.setScalar(baseScale);
  scene.add(group);

  var chunks = [];
  for (var c = 0; c < 5; c++) {
    var cg = new THREE.Group();
    group.add(cg);
    chunks.push(cg);
  }

  var recs = [], geos = [], barbData = [];
  var i, ch, x, chunkIdx, built, mesh, glow, rec;

  for (i = 0; i < n; i++) {
    ch = chars[i];
    x = (i - (n - 1) / 2) * cellW;
    chunkIdx = Math.min(4, Math.floor(i / n * 5));
    if (ch === " " || ch === "　" || ch === "\t") {
      recs.push({ i: i, ch: ch, t: times[i], x: x, mesh: null, glow: null, lit: false,
        curves: null, barbStart: 0, barbCount: 0, pulse: 0, chunk: chunkIdx });
      continue;
    }
    built = buildCharGeo(ch, cellH, cellW, radius, i);
    if (!built) {
      recs.push({ i: i, ch: ch, t: times[i], x: x, mesh: null, glow: null, lit: false,
        curves: null, barbStart: 0, barbCount: 0, pulse: 0, chunk: chunkIdx });
      continue;
    }
    mesh = new THREE.Mesh(built.geo, rustMat);
    mesh.position.x = x;
    mesh.renderOrder = 1;
    built.geo.setDrawRange(0, 0);

    glow = new THREE.Mesh(built.geo, glowMat);
    glow.position.x = x;
    glow.scale.setScalar(1.06);
    glow.visible = false;
    glow.renderOrder = 2;

    chunks[chunkIdx].add(mesh);
    chunks[chunkIdx].add(glow);
    geos.push(built.geo);

    rec = {
      i: i, ch: ch, t: times[i], x: x, mesh: mesh, glow: glow, lit: false,
      curves: built.curves, barbStart: barbData.length, barbCount: 0, pulse: 0, chunk: chunkIdx
    };

    if (built.curves && built.curves.length) {
      for (var q = 0; q < built.curves.length; q++) {
        if (rnd() > 0.40) continue;
        var bc = built.curves[q];
        if (!bc) continue;
        var bb = barbAt(bc, rr(0.18, 0.82), radius, false);
        if (!bb) continue;
        bb.pos.x += x;
        barbData.push(bb);
      }
    }
    rec.barbCount = barbData.length - rec.barbStart;
    recs.push(rec);
  }

  /* 每个断块以自己的中心为轴，换句时可断成数截 */
  for (c = 0; c < 5; c++) {
    var cg2 = chunks[c], sum = 0, cnt = 0;
    for (i = 0; i < recs.length; i++) {
      if (recs[i].mesh && recs[i].chunk === c) { sum += recs[i].x; cnt++; }
    }
    if (!cnt) continue;
    var ccx = sum / cnt;
    cg2.position.x = ccx;
    for (i = 0; i < recs.length; i++) {
      if (recs[i].mesh && recs[i].chunk === c) {
        recs[i].mesh.position.x -= ccx;
        recs[i].glow.position.x -= ccx;
      }
    }
  }

  var barbs = null, barbGeo = null;
  if (barbData.length) {
    barbGeo = new THREE.ConeGeometry(1, 1, 4, 1, false);
    barbGeo.translate(0, 0.5, 0);
    var bmat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    barbs = new THREE.InstancedMesh(barbGeo, bmat, barbData.length);
    barbs.frustumCulled = false;
    var dummy = new THREE.Object3D();
    for (i = 0; i < barbData.length; i++) {
      var bd = barbData[i];
      dummy.position.copy(bd.pos);
      dummy.quaternion.copy(bd.quat);
      dummy.scale.copy(bd.scale);
      dummy.updateMatrix();
      barbs.setMatrixAt(i, dummy.matrix);
      var shade = 0.18 + rnd() * 0.14;
      barbs.setColorAt(i, tmpColor.setRGB(shade * 1.25, shade * 0.78, shade * 0.52));
    }
    barbs.instanceMatrix.needsUpdate = true;
    if (barbs.instanceColor) barbs.instanceColor.needsUpdate = true;
    group.add(barbs);
  }

  group.updateMatrixWorld(true);
  var v = new THREE.Vector3();
  for (i = 0; i < recs.length; i++) {
    rec = recs[i];
    v.set(rec.x, 0, 0).applyMatrix4(group.matrixWorld);
    rec.ox = v.x; rec.oy = v.y; rec.oz = v.z;
  }

  lineRec = {
    group: group, chunks: chunks, recs: recs, barbs: barbs, barbGeo: barbGeo,
    age: 0, baseScale: baseScale, geos: geos, n: n, text: text, idx: idx
  };

  shotAge = 0;
  spawnBurst(new THREE.Vector3(0, 0.34, 1.0), 40, 1.2, 2.0);
  if (!LZ_RM) spawnSkyBolt();
}

function setBarbsDark(rec) {
  if (!lineRec || !lineRec.barbs || !rec || rec.barbCount <= 0) return;
  for (var k = rec.barbStart; k < rec.barbStart + rec.barbCount; k++) {
    lineRec.barbs.setColorAt(k, tmpColor.setRGB(0.24, 0.16, 0.11));
  }
  if (lineRec.barbs.instanceColor) lineRec.barbs.instanceColor.needsUpdate = true;
}

function setBarbsLit(rec) {
  if (!lineRec || !lineRec.barbs || !rec || rec.barbCount <= 0) return;
  for (var k = rec.barbStart; k < rec.barbStart + rec.barbCount; k++) {
    lineRec.barbs.setColorAt(k, tmpColor.setRGB(0.74, 0.44, 1.0));
  }
  if (lineRec.barbs.instanceColor) lineRec.barbs.instanceColor.needsUpdate = true;
}

function setCharLit(rec, on) {
  if (!rec || !rec.mesh) return;
  rec.lit = on;
  rec.mesh.material = on ? litMat : rustMat;
  if (rec.glow) rec.glow.visible = on;
  if (on) {
    rec.pulse = 1;
    setBarbsLit(rec);
    spawnCharFx(rec);
  } else {
    setBarbsDark(rec);
  }
}

function updateLineVisual(dt) {
  if (!lineRec) return;
  lineRec.age += dt;
  var age = lineRec.age;
  var i, rec, p, pe, maxI;

  for (i = 0; i < lineRec.recs.length; i++) {
    rec = lineRec.recs[i];
    if (!rec.mesh) continue;
    p = clamp((age - i * 0.030) / 0.42, 0, 1);
    pe = easeOutCubic(p);
    maxI = rec.mesh.geometry.index ? rec.mesh.geometry.index.count : 0;
    rec.mesh.geometry.setDrawRange(0, Math.floor(maxI * pe));
    rec.mesh.visible = pe > 0.002;

    var shouldLit = (rec.t != null) && (LZ_ST.t >= rec.t - 0.015);
    if (shouldLit !== rec.lit) setCharLit(rec, shouldLit);

    if (rec.pulse > 0.001) {
      rec.pulse *= Math.exp(-6 * dt);
      var s = 1 + rec.pulse * 0.13;
      rec.mesh.scale.setScalar(s);
      if (rec.glow) rec.glow.scale.setScalar(1.06 * s);
    } else {
      rec.mesh.scale.setScalar(1);
      if (rec.glow) rec.glow.scale.setScalar(1.06);
    }
    if (rec.glow) rec.glow.visible = rec.lit && pe > 0.15;
  }

  if (lineRec.barbs) {
    lineRec.barbs.rotation.z = Math.sin(clockNow * 7.3) * (0.002 + beatPulse * 0.006);
    lineRec.barbs.scale.setScalar(1 + beatPulse * 0.02);
    lineRec.barbs.visible = age > 0.30;
  }

  var sc = lineRec.baseScale * (1 + beatPulse * 0.028 + live.bass * 0.012);
  lineRec.group.scale.setScalar(sc);
  lineRec.group.position.z = 1.0 + beatPulse * 0.05;
  lineRec.group.rotation.z = Math.sin(clockNow * 0.7) * 0.004 + beatPulse * 0.006;
}

function retireLine() {
  if (!lineRec) return;
  var rec = lineRec;
  lineRec = null;
  if (!rec.group) return;
  if (rec.barbs) rec.barbs.visible = false;
  spawnBreakFx();
  for (var i = 0; i < rec.chunks.length; i++) {
    var cg = rec.chunks[i];
    if (!cg) continue;
    cg.userData.fall = {
      vx: rr(-1.7, 1.7), vy: rr(-0.5, 1.3), vz: rr(-1.4, 1.9),
      sx: rr(-2.4, 2.4), sy: rr(-2.4, 2.4), sz: rr(-2.4, 2.4)
    };
  }
  falling.push({ group: rec.group, chunks: rec.chunks, age: 0, geos: rec.geos, barbs: rec.barbs, barbGeo: rec.barbGeo });
}

function disposeFalling(rec) {
  if (rec.group && scene) scene.remove(rec.group);
  var i;
  if (rec.geos) {
    for (i = 0; i < rec.geos.length; i++) {
      if (rec.geos[i]) { try { rec.geos[i].dispose(); } catch (e) {} }
    }
  }
  if (rec.barbGeo) { try { rec.barbGeo.dispose(); } catch (e) {} }
  if (rec.barbs && rec.barbs.dispose) { try { rec.barbs.dispose(); } catch (e) {} }
}
/* ===================================================================== */
/* ===================================================================== */
/*  电弧 / 电流 / 火花 / 断句爆点                                        */
/* ===================================================================== */

var fx = [];
var MAX_FX = 36;
var sparkGeo = null, sparkPos = null, sparkPts = null, sparkData = null, sparkCursor = 0;
var SPARK_N = 240;
var burstGeo = null, burstPos = null, burstVel = null, burstLife = null, burstPts = null, burstCursor = 0;
var BURST_N = 320;

function initSparks() {
  sparkPos = new Float32Array(SPARK_N * 3);
  for (var i = 0; i < SPARK_N; i++) { sparkPos[i * 3] = 0; sparkPos[i * 3 + 1] = -999; sparkPos[i * 3 + 2] = 0; }
  sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
  var mat = new THREE.PointsMaterial({
    color: 0xd9baff, size: 0.085, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
  });
  sparkPts = new THREE.Points(sparkGeo, mat);
  sparkPts.frustumCulled = false;
  scene.add(sparkPts);
  sparkData = new Array(SPARK_N);
  for (i = 0; i < SPARK_N; i++) sparkData[i] = { alive: false, curve: null, u: 0, spd: 0, ox: 0, oy: 0, oz: 0, w: 0 };
}

function spawnSpark(curve, ox, oy, oz) {
  if (!sparkData || !curve) return;
  var d = sparkData[sparkCursor];
  sparkCursor = (sparkCursor + 1) % SPARK_N;
  d.alive = true;
  d.curve = curve;
  d.u = Math.random() * 0.25;
  d.spd = 0.55 + Math.random() * 1.1;
  d.ox = ox; d.oy = oy; d.oz = oz;
  d.w = Math.random() * 6.283;
}

function updateSparks(dt) {
  if (!sparkGeo || !sparkData) return;
  for (var i = 0; i < SPARK_N; i++) {
    var d = sparkData[i];
    if (!d.alive) { sparkPos[i * 3 + 1] = -999; continue; }
    d.u += dt * d.spd;
    if (d.u >= 1 || !d.curve) { d.alive = false; sparkPos[i * 3 + 1] = -999; continue; }
    var p = d.curve.getPoint(d.u);
    if (!p) { d.alive = false; sparkPos[i * 3 + 1] = -999; continue; }
    sparkPos[i * 3] = p.x + d.ox + Math.sin(clockNow * 3.1 + d.w) * 0.05;
    sparkPos[i * 3 + 1] = p.y + d.oy + Math.cos(clockNow * 2.3 + d.w) * 0.05;
    sparkPos[i * 3 + 2] = p.z + d.oz;
  }
  sparkGeo.attributes.position.needsUpdate = true;
}

function initBurst() {
  burstPos = new Float32Array(BURST_N * 3);
  burstVel = new Float32Array(BURST_N * 3);
  burstLife = new Float32Array(BURST_N);
  for (var i = 0; i < BURST_N; i++) { burstPos[i * 3 + 1] = -999; burstLife[i] = 0; }
  burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute("position", new THREE.BufferAttribute(burstPos, 3).setUsage(THREE.DynamicDrawUsage));
  var mat = new THREE.PointsMaterial({
    color: 0xd8b4ff, size: 0.075, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
  });
  burstPts = new THREE.Points(burstGeo, mat);
  burstPts.frustumCulled = false;
  scene.add(burstPts);
}

function spawnBurst(center, count, spread, speed) {
  if (!burstGeo || !burstPos) return;
  var n = Math.min(count | 0, BURST_N);
  for (var i = 0; i < n; i++) {
    var k = burstCursor;
    burstCursor = (burstCursor + 1) % BURST_N;
    burstPos[k * 3] = center.x + (Math.random() - 0.5) * spread;
    burstPos[k * 3 + 1] = center.y + (Math.random() - 0.5) * spread * 0.7;
    burstPos[k * 3 + 2] = center.z + (Math.random() - 0.5) * spread;
    burstVel[k * 3] = (Math.random() - 0.5) * speed;
    burstVel[k * 3 + 1] = (Math.random() - 0.2) * speed * 0.9;
    burstVel[k * 3 + 2] = (Math.random() - 0.5) * speed;
    burstLife[k] = 0.55 + Math.random() * 1.1;
  }
}

function updateBurst(dt) {
  if (!burstGeo) return;
  for (var i = 0; i < BURST_N; i++) {
    if (burstLife[i] <= 0) { burstPos[i * 3 + 1] = -999; continue; }
    burstLife[i] -= dt;
    burstVel[i * 3 + 1] -= 7.5 * dt;
    burstPos[i * 3] += burstVel[i * 3] * dt;
    burstPos[i * 3 + 1] += burstVel[i * 3 + 1] * dt;
    burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
    if (burstLife[i] <= 0) burstPos[i * 3 + 1] = -999;
  }
  burstGeo.attributes.position.needsUpdate = true;
}

function jaggedPoints(a, b, rough, depth) {
  var pts = [a.clone(), b.clone()];
  for (var d = 0; d < depth; d++) {
    var next = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i], p1 = pts[i + 1];
      next.push(p0);
      var m = p0.clone().add(p1).multiplyScalar(0.5);
      m.x += (Math.random() - 0.5) * rough;
      m.y += (Math.random() - 0.5) * rough * 0.5;
      m.z += (Math.random() - 0.5) * rough;
      next.push(m);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
    rough *= 0.55;
  }
  return pts;
}

function addArc(points, radius, color, life, kind) {
  if (!scene || !points || points.length < 2) return null;
  var curve;
  try { curve = new THREE.CatmullRomCurve3(points); } catch (e) { return null; }
  var seg = Math.max(8, Math.min(52, points.length * 2));
  var geo = new THREE.TubeGeometry(curve, seg, radius, 4, false);
  var mat = new THREE.MeshBasicMaterial({
    color: color, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  mat.fog = false;
  var mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  var item = { mesh: mesh, mat: mat, geo: geo, life: life, max: life, kind: kind, count: geo.index ? geo.index.count : 0 };
  if (kind === "current") geo.setDrawRange(0, 0);
  fx.push(item);
  if (fx.length > MAX_FX) {
    var old = fx.shift();
    if (old) {
      scene.remove(old.mesh);
      try { old.geo.dispose(); } catch (e) {}
      try { old.mat.dispose(); } catch (e) {}
    }
  }
  return item;
}

function updateFx(dt) {
  for (var i = fx.length - 1; i >= 0; i--) {
    var f = fx[i];
    f.life -= dt;
    if (f.life <= 0) {
      if (scene) scene.remove(f.mesh);
      try { f.geo.dispose(); } catch (e) {}
      try { f.mat.dispose(); } catch (e) {}
      fx.splice(i, 1);
      continue;
    }
    var k = f.life / f.max;
    if (f.kind === "current") {
      var p = 1 - k;
      var start = Math.floor(f.count * clamp(p * 1.15 - 0.12, 0, 0.78));
      var len = Math.floor(f.count * 0.22);
      f.geo.setDrawRange(start, Math.max(0, Math.min(len, f.count - start)));
      f.mat.opacity = 0.95 * Math.min(1, k * 4);
    } else {
      f.mat.opacity = 0.95 * k;
      f.mesh.scale.setScalar(1 + (1 - k) * 0.18);
    }
  }
}

function spawnVineCurrent(vine) {
  if (!vine || !vine.curve) return;
  var u0 = Math.random() * 0.66;
  var pts = [];
  for (var k = 0; k <= 10; k++) pts.push(vine.curve.getPoint(u0 + 0.30 * k / 10));
  addArc(pts, Math.max(0.012, vine.radius * 1.7), 0x9a6bff, 0.46, "current");
}

function spawnSkyBolt() {
  if (!scene) return;
  var a = new THREE.Vector3(rr(-15, 15), rr(15, 24), rr(-20, -12));
  var b = new THREE.Vector3(a.x + rr(-7, 7), rr(-3, 2), a.z + rr(-3, 5));
  addArc(jaggedPoints(a, b, 1.7, 5), 0.045, 0xc7a2ff, 0.26, "strike");
  if (Math.random() < 0.6) {
    var m = a.clone().lerp(b, 0.45);
    var c = m.clone().add(new THREE.Vector3(rr(-5, 5), rr(-5, -2), rr(-2, 2)));
    addArc(jaggedPoints(m, c, 1.1, 4), 0.026, 0x9a6bff, 0.22, "strike");
  }
  flash = Math.max(flash, 0.55);
}

function spawnCharFx(rec) {
  if (!scene || !rec || rec.ox == null) return;
  var p = new THREE.Vector3(rec.ox + rr(-0.18, 0.18), rec.oy + rr(-0.12, 0.12), rec.oz + rr(-0.12, 0.12));
  var top = p.clone().add(new THREE.Vector3(rr(-1.1, 1.1), rr(2.0, 3.4), rr(-0.5, 0.5)));
  addArc(jaggedPoints(top, p, 0.55, 4), 0.013, 0xd2b0ff, 0.20, "strike");

  if (rec.curves && rec.curves.length) {
    var count = LZ_RM ? 6 : 14;
    for (var k = 0; k < count; k++) {
      spawnSpark(rec.curves[(Math.random() * rec.curves.length) | 0], rec.ox, rec.oy, rec.oz);
    }
  }
  flash = Math.max(flash, 0.32);
}

function spawnBreakFx() {
  if (!scene) return;
  var a = new THREE.Vector3(-7.2, rr(0.0, 0.7), 1.5);
  var b = new THREE.Vector3(7.2, rr(-0.3, 0.5), 0.6);
  addArc(jaggedPoints(a, b, 1.5, 5), 0.024, 0xd6b4ff, 0.28, "strike");
  spawnBurst(new THREE.Vector3(0, 0.34, 1.0), LZ_RM ? 60 : 150, 3.4, 5.2);
  flash = Math.max(flash, LZ_RM ? 0.35 : 0.85);
  shake = Math.min(1.5, shake + (LZ_RM ? 0.15 : 0.65));
}

function randomLitRec() {
  if (!lineRec || !lineRec.recs) return null;
  var pool = [];
  for (var i = 0; i < lineRec.recs.length; i++) {
    if (lineRec.recs[i].lit && lineRec.recs[i].curves) pool.push(lineRec.recs[i]);
  }
  if (!pool.length) return null;
  return pool[(Math.random() * pool.length) | 0];
}

function onBeat(beatIndex, level) {
  beatPulse = Math.max(beatPulse, level);
  flash = Math.max(flash, (LZ_RM ? 0.12 : 0.38) * (0.35 + level));
  shake = Math.min(1.5, shake + level * (LZ_RM ? 0.10 : 0.50));
  if (!glReady) return;
  var n = (beatIndex === 0) ? 3 : 2;
  if (LZ_RM) n = 1;
  for (var k = 0; k < n && vines.length; k++) {
    spawnVineCurrent(vines[(Math.random() * vines.length) | 0]);
  }
  if (!LZ_RM && level > 0.55 && Math.random() < 0.55) spawnSkyBolt();
  var rr2 = randomLitRec();
  if (rr2 && rr2.curves && rr2.curves.length && Math.random() < (LZ_RM ? 0.15 : 0.5)) {
    for (var s = 0; s < 8; s++) spawnSpark(rr2.curves[(Math.random() * rr2.curves.length) | 0], rr2.ox, rr2.oy, rr2.oz);
  }
}

function updateDust(dt) {
  if (!dustPos || !dustGeo) return;
  var t = clockNow;
  for (var i = 0; i < dustPos.length / 3; i++) {
    var o = i * 3;
    dustPos[o] = dustBase[o] + Math.sin(t * 0.18 + i * 0.7) * 0.38;
    dustPos[o + 1] = dustBase[o + 1] + Math.sin(t * 0.11 + i * 0.31) * 0.55;
    dustPos[o + 2] = dustBase[o + 2] + Math.cos(t * 0.09 + i * 0.23) * 0.25;
  }
  dustGeo.attributes.position.needsUpdate = true;
}

function updateFalling(dt) {
  for (var i = falling.length - 1; i >= 0; i--) {
    var rec = falling[i];
    rec.age += dt;
    for (var c = 0; c < rec.chunks.length; c++) {
      var cg = rec.chunks[c];
      var f = cg.userData.fall;
      if (!f) continue;
      f.vy -= 7.5 * dt;
      cg.position.x += f.vx * dt;
      cg.position.y += f.vy * dt;
      cg.position.z += f.vz * dt;
      cg.rotation.x += f.sx * dt;
      cg.rotation.y += f.sy * dt;
      cg.rotation.z += f.sz * dt;
      if (rec.age > 1.7) {
        var s = Math.max(0.001, 1 - (rec.age - 1.7) / 0.8);
        cg.scale.setScalar(s);
      }
    }
    if (rec.age > 2.7) {
      disposeFalling(rec);
      falling.splice(i, 1);
    }
  }
}
/* ===================================================================== */
/* ===================================================================== */
/*  主循环 / 镜头 / HUD                                                  */
/* ===================================================================== */

function fmtTC(t) {
  if (!isFinite(t) || t < 0) t = 0;
  var m = Math.floor(t / 60);
  var s = Math.floor(t % 60);
  var f = Math.floor((t % 1) * 24);
  var mm = m < 10 ? "0" + m : "" + m;
  var ss = s < 10 ? "0" + s : "" + s;
  var ff = f < 10 ? "0" + f : "" + f;
  return mm + ":" + ss + ":" + ff;
}

function updateHud() {
  if (tcEl) tcEl.textContent = fmtTC(LZ_ST.t);
  if (bpmEl) bpmEl.innerHTML = '<span class="lbl">BPM</span> ' + (live.bpm > 0 ? String(Math.round(live.bpm)) : "--");
  if (barList && barList.length) {
    for (var i = 0; i < barList.length; i++) {
      var h = 4 + Math.abs(Math.sin(clockNow * (1.3 + i * 0.37) + i * 1.7)) * (5 + live.level * 7 + (i === 0 ? beatPulse * 11 : 0));
      barList[i].style.height = Math.min(21, h).toFixed(1) + "px";
    }
  }
}

function updateScene(dt, now) {
  beatPulse *= Math.exp(-4.4 * dt);
  flash *= Math.exp(-5.2 * dt);
  shake *= Math.exp(-6.6 * dt);
  if (window.__liziShake === false) shake = 0;

  live.level += (liveT.level - live.level) * Math.min(1, dt * 6);
  live.bass += (liveT.bass - live.bass) * Math.min(1, dt * 5);
  live.mid += (liveT.mid - live.mid) * Math.min(1, dt * 6);
  live.treble += (liveT.treble - live.treble) * Math.min(1, dt * 8);
  if (liveT.bpm > 0) live.bpm = liveT.bpm;

  var amp = LZ_RM ? 0.28 : 1.0;
  shotAge += dt;
  var st = clamp(shotAge / 1.0, 0, 1);
  var shotEase = easeOutQuint(st);
  var retreat = (LZ_RM ? 0.6 : 3.2) * (1 - shotEase) * Math.exp(-shotAge * 0.8);

  var driftX = Math.sin(now * 0.13) * 0.55 + noise1(now * 0.31) * 0.16;
  var driftY = Math.sin(now * 0.19 + 1.2) * 0.22 + noise1(now * 0.47 + 7) * 0.07;
  var sx = noise1(now * 8.6) * shake * 0.30 * amp;
  var sy = noise1(now * 9.7 + 3.3) * shake * 0.26 * amp;

  camera.position.set(driftX * amp + sx, 0.20 + driftY * amp + sy, 8.4 + retreat + Math.sin(now * 0.17) * 0.12);
  var lx = noise1(now * 2.1) * 0.05 * amp + noise1(now * 6.1) * shake * 0.05;
  var ly = 0.06 + noise1(now * 1.7 + 5) * 0.03 * amp;
  camera.lookAt(lx, ly, 1.0);

  var fov = 55 + (LZ_RM ? 1.2 : 6.0) * (1 - shotEase) * Math.exp(-shotAge * 0.8);
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  if (skyMat) {
    skyMat.uniforms.uTime.value = now;
    skyMat.uniforms.uFlash.value = flash;
    skyMat.uniforms.uBass.value = live.bass;
  }
  renderer.toneMappingExposure = 1.05 + live.bass * 0.22 + flash * 0.20;

  if (charLight) {
    charLight.intensity = 26 + beatPulse * 54 + live.mid * 16;
    charLight.position.set(Math.sin(now * 0.55) * 3.2, 0.50 + Math.cos(now * 0.41) * 0.30, 2.3);
  }
  if (fillLight) fillLight.intensity = 20 + live.bass * 24;
  if (rimLight) rimLight.intensity = 1.9 + beatPulse * 0.9;

  if (flashEl) flashEl.style.opacity = clamp(flash * 0.85, 0, 0.85).toFixed(3);
  if (tearEl) tearEl.style.opacity = clamp(beatPulse * 0.30, 0, 0.42).toFixed(3);
  if (veilEl) veilEl.style.transform = "scale(" + (1 + shake * 0.012).toFixed(4) + ")";
}

function frame(nowMs) {
  var js0 = performance.now();
  try {
    if (!isFinite(nowMs)) nowMs = performance.now();
    if (!lastNowMs) lastNowMs = nowMs;
    var dt = (nowMs - lastNowMs) / 1000;
    lastNowMs = nowMs;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    clockNow += dt;

    if (LZ_ST.playing) LZ_ST.t += dt;
    if (!isFinite(LZ_ST.t)) LZ_ST.t = 0;

    var i = idxAt(LZ_ST.t);
    if (i !== curIdx || needLine) {
      if (glReady) {
        curIdx = i;
        LZ_ST.idx = i;
        needLine = false;
        retireLine();
        if (i >= 0 && LZ_ST.lines[i]) startLine(i);
      } else {
        LZ_ST.idx = i;
      }
    }

    if (glReady && scene && camera) {
      updateLineVisual(dt);
      updateFx(dt);
      updateSparks(dt);
      updateBurst(dt);
      updateFalling(dt);
      updateDust(dt);
      updateScene(dt, clockNow);
      renderer.render(scene, camera);
    } else {
      flash *= Math.exp(-5 * dt);
      beatPulse *= Math.exp(-4 * dt);
    }

    LZ_ST.frames++;
    if ((LZ_ST.frames & 3) === 0) updateHud();
  } catch (e) {
    LZ_ST.err = String((e && e.message) || e);
    logErr(e);
  }
  LZ_ST.js = performance.now() - js0;
  requestAnimationFrame(frame);
}

function onResize() {
  try {
    readDims();
    if (renderer && camera) {
      renderer.setPixelRatio(DPR);
      renderer.setSize(W, H, false);
      camera.aspect = ASPECT;
      camera.updateProjectionMatrix();
    }
  } catch (e) { logErr(e); }
}
addEventListener("resize", onResize);

/* 重活放到 ready 之后 */
setTimeout(function () {
  try { initGL(); } catch (e) { LZ_ST.err = String((e && e.message) || e); logErr(e); }
}, 60);

requestAnimationFrame(frame);
/* ===================================================================== */
/*  协议：init / tick / beat / live                                      */
/* ===================================================================== */

function idxAt(t) {
  var a = LZ_ST.lines;
  var lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi) {
    var m = (lo + hi) >> 1;
    if (a[m].t <= t + 0.02) { best = m; lo = m + 1; }
    else hi = m - 1;
  }
  return best;
}

function applyInit(p) {
  if (!p || typeof p !== "object") p = {};
  var raw = Array.isArray(p.lines) ? p.lines : [];
  var arr = [], i, l;
  for (i = 0; i < raw.length; i++) {
    l = raw[i];
    if (!l || typeof l !== "object") continue;
    var lt = Number(l.t);
    if (!isFinite(lt)) lt = 0;
    var ld = Number(l.dur);
    if (!isFinite(ld) || ld < 0) ld = 0;
    arr.push({
      t: lt,
      dur: ld,
      text: (l.text == null ? "" : String(l.text)),
      chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
    });
  }
  arr.sort(function (a, b) { return a.t - b.t; });

  LZ_ST.lines = arr;
  LZ_ST.idx = -1;
  curIdx = -2;
  needLine = true;
  LZ_ST.playing = (typeof p.playing === "boolean") ? p.playing : true;

  var okAcc = false;
  if (Array.isArray(p.accent) && p.accent.length >= 3) {
    var ar = Number(p.accent[0]), ag = Number(p.accent[1]), ab = Number(p.accent[2]);
    if (isFinite(ar) && isFinite(ag) && isFinite(ab) && (ar + ag + ab) > 8) {
      ACC = [clamp(Math.round(ar), 0, 255), clamp(Math.round(ag), 0, 255), clamp(Math.round(ab), 0, 255)];
      okAcc = true;
    }
  }
  if (!okAcc) ACC = DEFAULT_ACC.slice();
  applyAccent();

  var song = (p.song && typeof p.song === "object") ? p.song : {};
  var nm = (song.name != null && String(song.name) !== "") ? String(song.name) : "未命名";
  var art = song.artists;
  if (Array.isArray(art)) art = art.join(" / ");
  else if (art == null) art = "";
  else art = String(art);
  if (songNameEl) songNameEl.textContent = nm;
  if (songArtEl) songArtEl.textContent = art || "—";
  if (standbyEl) standbyEl.style.display = "none";
  if (emptyEl) emptyEl.style.opacity = arr.length ? "0" : "1";

  if (arr.length === 0) {
    /* 真·无词：清空画面中的字，不编造 */
    if (lineRec) retireLine();
  }
}

addEventListener("message", function (ev) {
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init") {
      applyInit(p);
    } else if (d.type === "tick") {
      var tv = Number(p.time);
      if (isFinite(tv)) LZ_ST.t = tv;
      if (typeof p.playing === "boolean") LZ_ST.playing = p.playing;
    } else if (d.type === "beat") {
      var bi = Number(p.index), lv = Number(p.level);
      if (!isFinite(bi)) bi = 0;
      if (!isFinite(lv)) lv = 0;
      onBeat(Math.round(bi), clamp(lv, 0, 1));
    } else if (d.type === "live") {
      var a1 = Number(p.level), a2 = Number(p.bass), a3 = Number(p.mid), a4 = Number(p.treble), a5 = Number(p.bpm);
      if (isFinite(a1)) liveT.level = clamp(a1, 0, 1);
      if (isFinite(a2)) liveT.bass = clamp(a2, 0, 1);
      if (isFinite(a3)) liveT.mid = clamp(a3, 0, 1);
      if (isFinite(a4)) liveT.treble = clamp(a4, 0, 1);
      if (isFinite(a5) && a5 > 0) liveT.bpm = a5;
      if (typeof p.playing === "boolean") LZ_ST.playing = p.playing;
    }
  } catch (e) {
    LZ_ST.err = String((e && e.message) || e);
    logErr(e);
  }
});

/* 用户活动 / 空格转发 */
var lastActivity = 0;
function forwardActivity() {
  var n = Date.now();
  if (n - lastActivity > 200) {
    lastActivity = n;
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
  }
}
addEventListener("mousemove", forwardActivity, { passive: true });
addEventListener("pointerdown", forwardActivity, { passive: true });
addEventListener("touchstart", forwardActivity, { passive: true });
addEventListener("keydown", function (ev) {
  var k = ev.code || ev.key;
  if (k === "Space" || ev.key === " " || ev.key === "Spacebar") {
    try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch (e) {}
  }
});

})();
