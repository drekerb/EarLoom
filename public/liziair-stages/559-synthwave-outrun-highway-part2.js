

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '落日合成器公路',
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
   559 · 落日合成器公路
   歌词 = 世界坐标里的镀铬体素字（InstancedMesh 方块字形）
   ============================================================ */

/* ---------- 1) 自检口：最外层无条件赋值 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var RM = false;
try { RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}

var initSeq = 0, initReceived = false;
var songMeta = { id: "", name: "", artists: "" };
var accentCol = [255, 0, 127];
var AUD = { level: 0, bass: 0, mid: 0, treble: 0 };
var TGT = { level: 0, bass: 0, mid: 0, treble: 0 };
var flash = 0, beatPulse = 0;

window.__stage = function(){
  var i = S.idx;
  var ln = (i >= 0 && S.lines && S.lines[i]) ? S.lines[i] : null;
  return {
    lines: S.lines ? S.lines.length : 0,
    idx: (i >= 0 ? i : -1),
    t: S.t,
    playing: !!S.playing,
    frames: S.frames,
    js: Math.round(S.js * 100) / 100,
    err: S.err,
    text: (ln && ln.text != null) ? String(ln.text) : "",
    gl: true,
    rm: RM
  };
};

var lastErrLog = 0;
function fail(msg, e){
  S.err = String(msg || (e && e.message) || e || "error");
  var now = performance.now();
  if (now - lastErrLog > 1000){
    lastErrLog = now;
    try { console.error(e || S.err); } catch(_){}
  }
}
function clamp(v, a, b){ v = Number(v); if (!isFinite(v)) return a; return v < a ? a : (v > b ? b : v); }
function clamp01(v){ return clamp(v, 0, 1); }
function pad2(n){ n = Math.floor(n); return n < 10 ? "0" + n : "" + n; }

/* ---------- 2) ready：第一个 rAF 无条件发，只发一次 ---------- */
var readySent = false;
function sendReady(){
  if (readySent) return;
  readySent = true;
  try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch(e){}
  setTimeout(function(){
    try { buildScene(); }
    catch(e){ fail("init3d", e); }
  }, 60);
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- 3) 尺寸 ---------- */
var W = 1440, H = 900;
function readSize(){
  var iw = window.innerWidth || 0, ih = window.innerHeight || 0;
  if (!isFinite(iw) || iw <= 0) iw = 1440;
  if (!isFinite(ih) || ih <= 0) ih = 900;
  W = iw; H = ih;
}
readSize();

/* ---------- 4) 3D 场景状态 ---------- */
var THREE_OK = (typeof window.THREE !== "undefined");
var sceneReady = false;
var renderer = null, scene = null, camera = null;
var rt = null, postScene = null, postCam = null, postMat = null;
var world = null;
var cameraDrift = { t0: 0, sign: 1, dur: 1300 };
var mouseNX = 0, mouseNY = 0;
var activeEntry = null, dyingEntries = [], activeKey = "";
var driveT = 0;
var fpsLast = 0;

/* ---------- 5) HUD（仅装饰，不承载歌词） ---------- */
var hud = {
  title: document.getElementById("h-title"),
  artist: document.getElementById("h-artist"),
  tc: document.getElementById("h-tc"),
  state: document.getElementById("h-state"),
  speed: document.getElementById("h-speed"),
  hint: document.getElementById("hint")
};
var lastHud = 0;
function updateHud(now){
  if (!(now - lastHud > 90)) return;
  lastHud = now;
  try {
    if (hud.title) hud.title.textContent = songMeta.name || "未知曲目";
    if (hud.artist) hud.artist.textContent = songMeta.artists || "";
    var t = Math.max(0, S.t);
    if (hud.tc) hud.tc.textContent = pad2(t / 60) + ":" + pad2(t % 60) + ":" + pad2((t % 1) * 30);
    if (hud.state) hud.state.textContent = S.playing ? "ON AIR" : "STANDBY";
    if (hud.speed) hud.speed.textContent = String(Math.round(240 + AUD.level * 70 + flash * 40));
    if (hud.hint) hud.hint.style.opacity = (initReceived && S.lines.length === 0) ? "1" : "0";
  } catch(e){}
}

/* ---------- 6) 歌词数据 ---------- */
function fmtArtists(a){
  if (Array.isArray(a)){
    var out = [];
    for (var i = 0; i < a.length; i++){
      if (a[i] != null && String(a[i]).length) out.push(String(a[i]));
    }
    return out.join(" / ");
  }
  return (a == null) ? "" : String(a);
}
function normChars(cs){
  if (!Array.isArray(cs) || !cs.length) return null;
  var a = [];
  for (var i = 0; i < cs.length; i++){
    var c = cs[i];
    if (!c || typeof c !== "object"){ a.push(null); continue; }
    var t = Number(c.t);
    a.push(isFinite(t) ? { t: t } : null);
  }
  for (i = 0; i < a.length; i++){ if (a[i]) return a; }
  return null;
}
function handleInit(p){
  p = p || {};
  var song = (p.song && typeof p.song === "object") ? p.song : {};
  var prevId = songMeta.id;
  var nid = (song.id == null) ? "" : String(song.id);
  songMeta = {
    id: nid,
    name: (song.name == null) ? "" : String(song.name),
    artists: fmtArtists(song.artists)
  };
  var ac = p.accent;
  if (Array.isArray(ac) && ac.length >= 3){
    var r = Number(ac[0]), g = Number(ac[1]), b = Number(ac[2]);
    if (isFinite(r) && isFinite(g) && isFinite(b) && (r + g + b) > 12){
      accentCol = [Math.round(clamp(r, 0, 255)), Math.round(clamp(g, 0, 255)), Math.round(clamp(b, 0, 255))];
    } else accentCol = [255, 0, 127];
  } else accentCol = [255, 0, 127];

  var list = Array.isArray(p.lines) ? p.lines : [];
  var out = [];
  for (var i = 0; i < list.length; i++){
    var l = list[i];
    if (!l || typeof l !== "object") continue;
    var txt = (l.text == null) ? "" : String(l.text);
    if (!txt) continue;
    out.push({
      t: isFinite(Number(l.t)) ? Number(l.t) : 0,
      dur: isFinite(Number(l.dur)) ? Number(l.dur) : 0,
      text: txt,
      chars: normChars(l.chars)
    });
  }
  out.sort(function(a, b){ return a.t - b.t; });
  S.lines = out;
  if (typeof p.playing === "boolean") S.playing = p.playing;
  else S.playing = true;
  if (nid !== prevId) S.t = 0;
  initSeq++;
  initReceived = true;
  activeKey = "";
  if (sceneReady){ try { sceneOnInit(); } catch(e){ fail("sceneInit", e); } }
  updateHud(performance.now());
}

function lineTimes(line){
  if (!line) return null;
  var n = Array.from(line.text || "").length;
  if (!n) return null;
  var out = new Array(n);
  var cs = line.chars;
  var i, j;
  if (Array.isArray(cs) && cs.length){
    var first = cs[0] && cs[0].t;
    var rel = isFinite(Number(first)) && Number(first) < line.t - 0.08;
    for (i = 0; i < n; i++){
      j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
      var rec = cs[j] || null;
      var ct = rec ? Number(rec.t) : NaN;
      out[i] = isFinite(ct) ? (rel ? line.t + ct : ct) : null;
    }
    return out;
  }
  var d = line.dur > 0 ? line.dur : 3.2;
  for (i = 0; i < n; i++) out[i] = line.t + d * 0.9 * i / Math.max(1, n);
  return out;
}
function idxAt(t){
  var a = S.lines;
  if (!a || !a.length) return -1;
  var lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi){
    var m = (lo + hi) >> 1;
    var lt = (a[m] && isFinite(a[m].t)) ? a[m].t : 0;
    if (lt <= t + 0.02){ best = m; lo = m + 1; }
    else hi = m - 1;
  }
  return best;
}

/* ---------- 7) 消息 ---------- */
addEventListener("message", function(ev){
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      handleInit(p);
    } else if (d.type === "tick"){
      var t = Number(p.time);
      if (isFinite(t)) S.t = t;                 // 无条件采纳，只挡 NaN / Infinity
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "beat"){
      var lv = Number(p.level);
      if (isFinite(lv)){
        lv = clamp01(lv);
        beatPulse = Math.max(beatPulse, lv);
        flash = Math.min(1.6, flash + 0.22 + lv * 0.55);
      }
    } else if (d.type === "live"){
      if (isFinite(Number(p.level))) TGT.level = clamp01(p.level);
      if (isFinite(Number(p.bass))) TGT.bass = clamp01(p.bass);
      if (isFinite(Number(p.mid))) TGT.mid = clamp01(p.mid);
      if (isFinite(Number(p.treble))) TGT.treble = clamp01(p.treble);
    }
  } catch(e){ fail("message", e); }
});

/* ---------- 8) 输入转发 ---------- */
var lastAct = 0;
addEventListener("mousemove", function(ev){
  try {
    var iw = window.innerWidth || 1440, ih = window.innerHeight || 900;
    mouseNX = clamp((ev.clientX / iw) * 2 - 1, -1, 1);
    mouseNY = clamp((ev.clientY / ih) * 2 - 1, -1, 1);
  } catch(e){}
  var n = performance.now();
  if (n - lastAct > 160){
    lastAct = n;
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch(e){}
  }
}, { passive: true });
addEventListener("keydown", function(ev){
  if (ev.code === "Space" || ev.key === " "){
    try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch(e){}
  }
});
try {
  var mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (mq && mq.addEventListener) mq.addEventListener("change", function(e){ RM = !!e.matches; });
} catch(e){}

/* ---------- 9) resize ---------- */
addEventListener("resize", function(){
  readSize();
  if (sceneReady){ try { onSceneResize(); } catch(e){ fail("resize", e); } }
});

/* ---------- 10) 主循环（始终出帧） ---------- */
var lastNow = performance.now();
function frame(now){
  var js0 = performance.now();
  try {
    if (!isFinite(now)) now = js0;
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(0.06, dt);

    S.frames++;
    if (S.playing) S.t += dt;

    S.idx = idxAt(S.t);

    if (sceneReady && initReceived) syncText(now);
    if (sceneReady) renderScene(dt, now);
    updateHud(now);
  } catch(e){ fail("frame", e); }
  S.js = performance.now() - js0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------- 11) 3D 场景 ---------- */
var TEXT_VS = [
"attribute vec2 aLocal;",
"attribute vec3 aColor;",
"attribute vec3 aDir;",
"attribute float aRand;",
"uniform float uScan;",
"uniform float uBurst;",
"varying vec3 vN;",
"varying vec3 vW;",
"varying vec3 vColor;",
"varying vec2 vLocal;",
"varying float vRand;",
"void main(){",
"  float reveal = smoothstep(aLocal.y - 0.09, aLocal.y + 0.015, uScan);",
"  vec3 p = position * reveal;",
"  vec4 ip = instanceMatrix * vec4(p, 1.0);",
"  ip.xyz += aDir * uBurst * (0.45 + aRand * 5.5);",
"  vec4 wp = modelMatrix * ip;",
"  vW = wp.xyz;",
"  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);",
"  vColor = aColor;",
"  vLocal = aLocal;",
"  vRand = aRand;",
"  gl_Position = projectionMatrix * viewMatrix * wp;",
"}"
].join("\n");

var TEXT_FS = [
"varying vec3 vN;",
"varying vec3 vW;",
"varying vec3 vColor;",
"varying vec2 vLocal;",
"varying float vRand;",
"uniform float uSungFrac;",
"uniform float uScan;",
"uniform float uFlash;",
"uniform float uDark;",
"void main(){",
"  vec3 N = normalize(vN);",
"  if (uDark > 0.5){",
"    vec3 V0 = normalize(cameraPosition - vW);",
"    float rim0 = pow(1.0 - clamp(abs(dot(N, V0)), 0.0, 1.0), 2.0);",
"    gl_FragColor = vec4(vec3(0.010, 0.0, 0.024) + vec3(0.11, 0.0, 0.10) * rim0, 1.0);",
"    return;",
"  }",
"  vec3 V = normalize(cameraPosition - vW);",
"  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);",
"  vec3 R = reflect(-V, N);",
"  float ry = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);",
"  vec3 sky = mix(vec3(0.32, 0.18, 1.0), vec3(0.55, 0.95, 1.0), smoothstep(0.5, 1.0, ry));",
"  vec3 ground = mix(vec3(1.0, 0.05, 0.45), vec3(1.0, 0.55, 0.10), smoothstep(0.10, 0.42, ry));",
"  vec3 env = mix(ground, sky, smoothstep(0.40, 0.62, ry));",
"  vec3 col = mix(vColor * 0.22, env, 0.80);",
"  float spec = pow(clamp(dot(R, normalize(vec3(0.15, 0.55, 0.62))), 0.0, 1.0), 46.0);",
"  col += vec3(1.0, 0.92, 0.86) * spec * 2.4;",
"  col += vec3(1.0, 0.10, 0.60) * fres * 0.55;",
"  vec3 cold = col * vec3(0.46, 0.72, 1.12) + vec3(0.02, 0.045, 0.11);",
"  vec3 hot = col * vec3(1.30, 0.66, 0.40) + vec3(0.50, 0.12, 0.05) + vec3(1.0, 0.66, 0.18) * spec * 1.1;",
"  float sung = 1.0 - smoothstep(-0.035, 0.035, vLocal.x - uSungFrac);",
"  col = mix(cold, hot, sung);",
"  float band = 1.0 - smoothstep(0.0, 0.06, abs(vLocal.y - uScan));",
"  col += vec3(1.0, 0.35, 0.9) * band * 1.5;",
"  col += vec3(0.7, 0.35, 0.55) * vRand * 0.10;",
"  col *= 1.0 + uFlash * 0.45;",
"  gl_FragColor = vec4(col, 1.0);",
"}"
].join("\n");

function buildScene(){
  if (sceneReady) return;
  if (typeof window.THREE === "undefined"){ fail("three missing"); return; }
  THREE.ColorManagement.enabled = false;

  var cv = document.getElementById("gl");
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x050008, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, W / Math.max(1, H), 0.1, 600);
  camera.position.set(0, 1.32, 0);
  scene.add(camera);

  world = { sun: null, sunGlow: null, stars: null, mountainMats: [], roadMat: null,
            pylons: [], gantries: [], hood: null, skyMat: null };

  buildSky();
  buildStars();
  buildSun();
  buildMountains();
  buildRoad();
  buildSideRails();
  buildPylons();
  buildGantries();
  buildHood();
  buildPost();

  sceneReady = true;
  onSceneResize();
}

function buildSky(){
  var geo = new THREE.SphereGeometry(340, 40, 24);
  var mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "varying vec3 vDir;",
      "uniform float uTime;",
      "uniform float uFlash;",
      "void main(){",
      "  vec3 d = normalize(vDir);",
      "  float h = d.y;",
      "  vec3 top = vec3(0.030, 0.004, 0.095);",
      "  vec3 mid = vec3(0.215, 0.016, 0.245);",
      "  vec3 low = vec3(0.760, 0.075, 0.330);",
      "  vec3 col = mix(mid, top, smoothstep(0.10, 0.78, h));",
      "  col = mix(col, low, 1.0 - smoothstep(0.0, 0.17, h));",
      "  col = mix(col, vec3(1.0, 0.52, 0.14), (1.0 - smoothstep(-0.02, 0.085, h)) * 0.9);",
      "  float bands = 0.5 + 0.5 * sin(h * 64.0 + uTime * 0.22);",
      "  col += vec3(0.35, 0.02, 0.22) * (1.0 - smoothstep(0.0, 0.24, h)) * bands * 0.18;",
      "  col += vec3(0.30, 0.0, 0.26) * pow(max(0.0, 1.0 - abs(h - 0.30) * 3.4), 3.0) * 0.16;",
      "  col += vec3(1.0, 0.2, 0.5) * uFlash * 0.07;",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  var mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -30;
  mesh.frustumCulled = false;
  scene.add(mesh);
  world.skyMat = mat;
}

function buildStars(){
  var N = 560;
  var pos = new Float32Array(N * 3);
  for (var i = 0; i < N; i++){
    var th = Math.random() * Math.PI * 2;
    var y0 = 0.06 + Math.random() * 0.94;
    var rr = Math.sqrt(Math.max(0.0001, 1 - y0 * y0));
    var rad = 240 + Math.random() * 70;
    pos[i * 3] = Math.cos(th) * rr * rad;
    pos[i * 3 + 1] = y0 * rad;
    pos[i * 3 + 2] = Math.sin(th) * rr * rad;
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  var mat = new THREE.PointsMaterial({
    color: 0xbfe5ff, size: 1.5, transparent: true, opacity: 0.78,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
  });
  var pts = new THREE.Points(geo, mat);
  pts.renderOrder = -20;
  pts.frustumCulled = false;
  scene.add(pts);
  world.stars = pts;
}

function buildSun(){
  var geo = new THREE.CircleGeometry(34, 96);
  var mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "varying vec2 vUv;",
      "uniform float uT;",
      "uniform float uFlash;",
      "void main(){",
      "  float y = clamp(vUv.y, 0.0, 1.0);",
      "  vec3 hot = vec3(1.0, 0.74, 0.18);",
      "  vec3 mid = vec3(1.0, 0.27, 0.20);",
      "  vec3 low = vec3(0.90, 0.03, 0.38);",
      "  vec3 col = mix(low, mid, smoothstep(0.04, 0.44, y));",
      "  col = mix(col, hot, smoothstep(0.44, 0.94, y));",
      "  float cell = fract(y * 13.0 - uT * 0.05);",
      "  float gapW = 0.06 + 0.46 * (1.0 - y) * (1.0 - y);",
      "  float cut = 1.0 - smoothstep(0.0, 0.012, cell - gapW);",
      "  float a = 1.0 - cut;",
      "  a *= smoothstep(0.0, 0.018, vUv.x) * (1.0 - smoothstep(0.982, 1.0, vUv.x));",
      "  a *= smoothstep(0.0, 0.018, vUv.y) * (1.0 - smoothstep(0.982, 1.0, vUv.y));",
      "  col += vec3(1.0, 0.42, 0.5) * uFlash * 0.35;",
      "  gl_FragColor = vec4(col, a * 0.98);",
      "}"
    ].join("\n")
  });
  var sun = new THREE.Mesh(geo, mat);
  sun.position.set(0, 30, -236);
  sun.renderOrder = 2;
  sun.frustumCulled = false;
  scene.add(sun);
  world.sun = sun;

  var gmat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uFlash: { value: 0 }, uBass: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "varying vec2 vUv;",
      "uniform float uFlash;",
      "uniform float uBass;",
      "void main(){",
      "  vec2 p = vUv * 2.0 - 1.0;",
      "  float d = length(p);",
      "  float g = pow(max(0.0, 1.0 - d), 3.0);",
      "  vec3 col = mix(vec3(1.0, 0.10, 0.52), vec3(1.0, 0.58, 0.12), smoothstep(0.0, 0.65, g));",
      "  gl_FragColor = vec4(col, g * (0.36 + uFlash * 0.26 + uBass * 0.14));",
      "}"
    ].join("\n")
  });
  var glow = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), gmat);
  glow.position.set(0, 30, -242);
  glow.renderOrder = 1;
  glow.frustumCulled = false;
  scene.add(glow);
  world.sunGlow = glow;
}

function makeGridLines(segX, segZ, w, d, zc){
  var arr = [];
  var stepX = w / segX, stepZ = d / segZ;
  var i, j, x, z;
  for (i = 0; i <= segZ; i++){
    z = zc + d * 0.5 - i * stepZ;
    for (j = 0; j < segX; j++){
      x = -w * 0.5 + j * stepX;
      arr.push(x, 0, z, x + stepX, 0, z);
    }
  }
  for (j = 0; j <= segX; j++){
    x = -w * 0.5 + j * stepX;
    for (i = 0; i < segZ; i++){
      z = zc + d * 0.5 - i * stepZ;
      arr.push(x, 0, z, x, 0, z - stepZ);
    }
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  return g;
}

function buildMountains(){
  var base = new THREE.PlaneGeometry(110, 260, 40, 64);
  base.rotateX(-Math.PI / 2);
  base.translate(0, 0, -90);

  var vs = [
    "uniform float uT;",
    "uniform float uBass;",
    "uniform float uSide;",
    "varying float vH;",
    "varying float vD;",
    "void main(){",
    "  float d = uSide * position.x + 55.0;",
    "  float z = position.z;",
    "  float r1 = sin(d * 0.13 + z * 0.045 + uT * 0.22);",
    "  float r2 = sin(d * 0.29 - z * 0.08 - uT * 0.16);",
    "  float r3 = sin(d * 0.07 + z * 0.15 + uT * 0.10);",
    "  float n = 0.55 + 0.25 * r1 + 0.15 * r2 + 0.05 * r3;",
    "  float rise = smoothstep(3.0, 58.0, d);",
    "  float h = rise * (2.6 + n * (13.0 + 8.0 * uBass) + pow(max(0.0, sin(d * 0.06 + 0.7)), 3.0) * 15.0);",
    "  h += sin(z * 0.05 + d * 0.18 + uT * 0.15) * rise * 2.0;",
    "  vec3 p = vec3(position.x, h, position.z);",
    "  vH = h; vD = d;",
    "  vec4 wp = modelMatrix * vec4(p, 1.0);",
    "  gl_Position = projectionMatrix * viewMatrix * wp;",
    "}"
  ].join("\n");

  var fsFill = [
    "varying float vH;",
    "varying float vD;",
    "uniform float uFlash;",
    "void main(){",
    "  float rim = smoothstep(0.0, 7.0, vH);",
    "  vec3 col = mix(vec3(0.020, 0.0, 0.042), vec3(0.10, 0.008, 0.135), rim);",
    "  col += vec3(0.16, 0.0, 0.16) * smoothstep(32.0, 108.0, vD) * 0.6;",
    "  col += vec3(0.35, 0.05, 0.2) * uFlash * 0.05;",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  var fsWire = [
    "varying float vH;",
    "varying float vD;",
    "uniform float uFlash;",
    "uniform float uBass;",
    "void main(){",
    "  float glow = smoothstep(3.0, 26.0, vH);",
    "  float far = smoothstep(28.0, 105.0, vD);",
    "  vec3 c = mix(vec3(1.0, 0.10, 0.62), vec3(0.35, 0.92, 1.0), clamp(glow * 0.85 + far * 0.55 + 0.12, 0.0, 1.0));",
    "  c *= 0.72 + uBass * 0.55 + uFlash * 0.35;",
    "  gl_FragColor = vec4(c, 0.6);",
    "}"
  ].join("\n");

  var sides = [1, -1];
  var wireGeo = makeGridLines(40, 64, 110, 260, -90);
  for (var s = 0; s < sides.length; s++){
    var side = sides[s];
    var uCommon = { uT: { value: 0 }, uBass: { value: 0 }, uSide: { value: side } };
    var fillMat = new THREE.ShaderMaterial({
      uniforms: { uT: uCommon.uT, uBass: uCommon.uBass, uSide: uCommon.uSide, uFlash: { value: 0 } },
      vertexShader: vs, fragmentShader: fsFill
    });
    var wireMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uT: uCommon.uT, uBass: uCommon.uBass, uSide: uCommon.uSide, uFlash: { value: 0 } },
      vertexShader: vs, fragmentShader: fsWire
    });
    var fill = new THREE.Mesh(base, fillMat);
    fill.position.x = side * 79;
    fill.frustumCulled = false;
    scene.add(fill);
    var wire = new THREE.LineSegments(wireGeo, wireMat);
    wire.position.x = side * 79;
    wire.frustumCulled = false;
    scene.add(wire);
    world.mountainMats.push({ fill: fillMat, wire: wireMat });
  }
}

function buildRoad(){
  var geo = new THREE.PlaneGeometry(44, 300, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -110);
  var mat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uBass: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "varying vec2 vUv;",
      "uniform float uT;",
      "uniform float uBass;",
      "uniform float uFlash;",
      "void main(){",
      "  float x = vUv.x - 0.5;",
      "  float gy = abs(fract(vUv.y * 78.0 - uT) - 0.5) * 2.0;",
      "  float lineY = 1.0 - smoothstep(0.0, 0.115, gy);",
      "  float glowY = 1.0 - smoothstep(0.0, 0.40, gy);",
      "  float gx = abs(fract(vUv.x * 12.0) - 0.5) * 2.0;",
      "  float lineX = 1.0 - smoothstep(0.0, 0.035, gx);",
      "  float lane = 1.0 - smoothstep(0.0, 0.0065, abs(x));",
      "  lane *= step(0.45, fract(vUv.y * 64.0 - uT * 2.0));",
      "  vec3 base = mix(vec3(0.022, 0.003, 0.042), vec3(0.065, 0.006, 0.095), vUv.y);",
      "  vec3 pink = vec3(1.0, 0.09, 0.55);",
      "  vec3 cyan = vec3(0.25, 0.86, 1.0);",
      "  vec3 col = base;",
      "  col += pink * (lineY * 0.55 + glowY * 0.16) * (0.8 + uBass * 0.7);",
      "  col += pink * lineX * 0.18;",
      "  col += vec3(1.0, 0.80, 0.92) * lane * 0.52;",
      "  float edge = smoothstep(0.44, 0.497, abs(x));",
      "  col += mix(pink, cyan, 0.45) * edge * 1.5;",
      "  float refl = pow(max(0.0, 1.0 - abs(x) * 2.0), 4.0) * (0.16 + 0.16 * sin(vUv.y * 160.0 - uT * 6.0));",
      "  col += vec3(1.0, 0.20, 0.55) * max(0.0, refl) * 0.55;",
      "  col *= 1.0 + uFlash * 0.4;",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  var road = new THREE.Mesh(geo, mat);
  road.frustumCulled = false;
  scene.add(road);
  world.roadMat = mat;

  var ground = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 700),
    new THREE.MeshBasicMaterial({ color: 0x050009 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.35, -220);
  ground.frustumCulled = false;
  scene.add(ground);
}

function buildSideRails(){
  var mk = function(color, x, y, h){
    var m = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, h, 300),
      new THREE.MeshBasicMaterial({ color: color, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.92 })
    );
    m.position.set(x, y, -110);
    m.frustumCulled = false;
    scene.add(m);
  };
  mk(0xff2f9a, 21.1, 0.4, 0.18);
  mk(0x37d8ff, 21.5, 0.62, 0.09);
  mk(0xff2f9a, -21.1, 0.4, 0.18);
  mk(0x37d8ff, -21.5, 0.62, 0.09);
}

function buildPylons(){
  var postMat = new THREE.MeshBasicMaterial({ color: 0x160021 });
  var neonPink = new THREE.MeshBasicMaterial({ color: 0xff2f9a, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.95 });
  var neonCyan = new THREE.MeshBasicMaterial({ color: 0x48e4ff, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.95 });
  var sides = [1, -1];
  for (var s = 0; s < sides.length; s++){
    var side = sides[s];
    for (var i = 0; i < 9; i++){
      var g = new THREE.Group();
      var post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 9.0, 0.28), postMat);
      post.position.y = 4.5;
      g.add(post);
      var strip = new THREE.Mesh(new THREE.BoxGeometry(0.075, 8.5, 0.075), neonPink);
      strip.position.set(0, 4.5, 0.17);
      g.add(strip);
      var arm = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 0.14), postMat);
      arm.position.set(-side * 1.8, 8.85, 0);
      g.add(arm);
      var lamp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.34), neonCyan);
      lamp.position.set(-side * 3.5, 8.76, 0);
      g.add(lamp);
      g.position.set(side * 17.6, 0, 20 - i * 28);
      g.frustumCulled = false;
      scene.add(g);
      world.pylons.push(g);
    }
  }
}

function buildGantries(){
  var dark = new THREE.MeshBasicMaterial({ color: 0x130019 });
  var neonPink = new THREE.MeshBasicMaterial({ color: 0xff2f9a, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.9 });
  var neonCyan = new THREE.MeshBasicMaterial({ color: 0x48e4ff, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.9 });
  for (var i = 0; i < 3; i++){
    var g = new THREE.Group();
    var p1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9.6, 0.6), dark);
    p1.position.set(-13, 4.8, 0);
    g.add(p1);
    var p2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9.6, 0.6), dark);
    p2.position.set(13, 4.8, 0);
    g.add(p2);
    var beam = new THREE.Mesh(new THREE.BoxGeometry(26.6, 0.7, 0.7), dark);
    beam.position.set(0, 9.5, 0);
    g.add(beam);
    var cross = new THREE.Mesh(new THREE.BoxGeometry(26.6, 0.5, 0.46), dark);
    cross.position.set(0, 7.1, 0);
    g.add(cross);
    var neonBar = new THREE.Mesh(new THREE.BoxGeometry(26.6, 0.07, 0.06), neonPink);
    neonBar.position.set(0, 7.42, 0.26);
    g.add(neonBar);
    var neonBar2 = new THREE.Mesh(new THREE.BoxGeometry(26.6, 0.05, 0.05), neonCyan);
    neonBar2.position.set(0, 9.12, 0.38);
    g.add(neonBar2);
    var brace1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.2, 0.22), dark);
    brace1.position.set(-6.5, 8.3, 0);
    brace1.rotation.z = 0.65;
    g.add(brace1);
    var brace2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.2, 0.22), dark);
    brace2.position.set(6.5, 8.3, 0);
    brace2.rotation.z = -0.65;
    g.add(brace2);
    g.position.set(0, 0, -40 - i * 95);
    g.frustumCulled = false;
    scene.add(g);
    world.gantries.push(g);
  }
}

function buildHood(){ world.hood = null; }

function buildPost(){
  var size = renderer.getDrawingBufferSize(new THREE.Vector2());
  rt = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
    depthBuffer: true, stencilBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
  });
  postMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: {
      tDiffuse: { value: rt.texture },
      uRes: { value: new THREE.Vector2(size.x, size.y) },
      uTime: { value: 0 },
      uFlash: { value: 0 }
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: [
      "varying vec2 vUv;",
      "uniform sampler2D tDiffuse;",
      "uniform vec2 uRes;",
      "uniform float uTime;",
      "uniform float uFlash;",
      "void main(){",
      "  vec2 c = vUv * 2.0 - 1.0;",
      "  float r2 = dot(c, c);",
      "  c *= 1.0 + 0.045 * r2;",
      "  vec2 uv = c * 0.5 + 0.5;",
      "  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0){",
      "    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);",
      "    return;",
      "  }",
      "  float ca = (0.0009 + uFlash * 0.0017) * (0.3 + r2);",
      "  vec2 px = 1.0 / uRes;",
      "  vec3 col;",
      "  col.r = texture2D(tDiffuse, uv + vec2(ca, 0.0)).r;",
      "  col.g = texture2D(tDiffuse, uv).g;",
      "  col.b = texture2D(tDiffuse, uv - vec2(ca, 0.0)).b;",
      "  vec3 glow = vec3(0.0);",
      "  glow += texture2D(tDiffuse, uv + vec2(px.x * 2.5, 0.0)).rgb;",
      "  glow += texture2D(tDiffuse, uv - vec2(px.x * 2.5, 0.0)).rgb;",
      "  glow += texture2D(tDiffuse, uv + vec2(0.0, px.y * 2.5)).rgb;",
      "  glow += texture2D(tDiffuse, uv - vec2(0.0, px.y * 2.5)).rgb;",
      "  glow += texture2D(tDiffuse, uv + vec2(px.x * 8.0, px.y * 3.0)).rgb;",
      "  glow += texture2D(tDiffuse, uv - vec2(px.x * 8.0, px.y * 3.0)).rgb;",
      "  glow += texture2D(tDiffuse, uv + vec2(px.x * 3.0, px.y * 8.0)).rgb;",
      "  glow += texture2D(tDiffuse, uv - vec2(px.x * 3.0, px.y * 8.0)).rgb;",
      "  glow *= 0.125;",
      "  float lum = max(glow.r, max(glow.g, glow.b));",
      "  col += glow * (0.32 + 0.55 * smoothstep(0.35, 0.95, lum));",
      "  float sl = 0.5 + 0.5 * sin(uv.y * uRes.y * 2.2 + uTime * 5.0);",
      "  col *= 0.93 + 0.07 * sl;",
      "  float grille = 0.955 + 0.045 * step(0.5, fract(gl_FragCoord.x * 0.5));",
      "  col *= grille;",
      "  float vg = 1.0 - smoothstep(0.25, 1.05, r2);",
      "  col *= 0.55 + 0.45 * vg;",
      "  col += vec3(1.0, 0.12, 0.5) * uFlash * 0.10;",
      "  float n = fract(sin(dot(uv * uRes, vec2(12.9898, 78.233))) * 43758.5453);",
      "  col += (n - 0.5) * 0.018;",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  postScene = new THREE.Scene();
  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
  quad.frustumCulled = false;
  postScene.add(quad);
}

function onSceneResize(){
  if (!renderer || !camera) return;
  camera.aspect = W / Math.max(1, H);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(W, H, false);
  var size = renderer.getDrawingBufferSize(new THREE.Vector2());
  if (rt) rt.setSize(Math.max(2, size.x), Math.max(2, size.y));
  if (postMat) postMat.uniforms.uRes.value.set(size.x, size.y);
  applyTextScale();
}

function textScaleForAspect(){
  return clamp((W / Math.max(1, H)) / 1.15, 0.52, 1.0);
}
function applyTextScale(){
  if (typeof THREE === "undefined") return;
  var tsc = textScaleForAspect();
  var list = [];
  if (activeEntry) list.push(activeEntry);
  for (var i = 0; i < dyingEntries.length; i++) list.push(dyingEntries[i]);
  for (i = 0; i < list.length; i++){
    var e = list[i];
    if (!e || !e.root) continue;
    e.tsc = tsc;
    e.root.scale.setScalar(tsc);
    e.baseY = 2.0 + (e.height * tsc) * 0.5;
    if (e.state === "idle") e.root.position.y = e.baseY;
  }
}

/* ---------- 12) 字形 → 体素点云 ---------- */
function wrapRows(text){
  var chars = Array.from(String(text));
  var n = chars.length;
  if (n <= 11) return [String(text)];
  var rowCount = Math.ceil(n / 11);
  var per = Math.ceil(n / rowCount);
  var rows = [];
  for (var i = 0; i < n; i += per) rows.push(chars.slice(i, i + per).join(""));
  return rows;
}

function buildTextGeometry(text, neutral){
  var rows = wrapRows(text || "♪");
  var fs = 96;
  var font = 'italic 700 ' + fs + 'px "PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans SC",sans-serif';
  var meas = document.createElement("canvas").getContext("2d");
  if (!meas) return null;
  meas.font = font;
  var widths = [], maxW = 0, i, w;
  for (i = 0; i < rows.length; i++){
    w = meas.measureText(rows[i]).width;
    if (!isFinite(w) || w < 10) w = 10;
    widths.push(w);
    if (w > maxW) maxW = w;
  }
  var padX = 34;
  var cw = Math.max(180, Math.ceil(maxW + padX * 2));
  var rowH = Math.round(fs * 1.16);
  var gap = 24;
  var ch = Math.ceil(rows.length * rowH + gap * (rows.length - 1) + padX * 2);

  var c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  var g = c.getContext("2d");
  if (!g) return null;
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  for (i = 0; i < rows.length; i++){
    g.fillText(rows[i], cw / 2, padX + rowH * (i + 0.5) + gap * i);
  }
  var img;
  try { img = g.getImageData(0, 0, cw, ch); } catch(e){ return null; }
  var step = (cw * ch > 520000) ? 4 : 3;
  var px = [], py = [];
  var data = img.data;
  var guard = 0;
  for (var yy = 1; yy < ch; yy += step){
    for (var xx = 1; xx < cw; xx += step){
      guard++;
      if (guard > 420000) break;
      if (data[(yy * cw + xx) * 4 + 3] > 120){ px.push(xx); py.push(yy); }
    }
    if (guard > 420000) break;
  }
  var n = px.length;
  if (n < 8) return null;
  var stride = Math.max(1, Math.ceil(n / 9000));
  var count = Math.ceil(n / stride);

  var s = Math.min(40 / cw, 9.4 / ch, 0.095);
  if (!isFinite(s) || s <= 0) s = 0.04;
  var hw = cw * s, hh = ch * s;

  var rowTop = [], rowBot = [];
  for (i = 0; i < rows.length; i++){
    var cy = padX + rowH * (i + 0.5) + gap * i;
    rowTop.push(cy - rowH * 0.5);
    rowBot.push(cy + rowH * 0.5);
  }
  function rowOf(y){
    for (var r = 0; r < rows.length; r++){
      if (y >= rowTop[r] && y <= rowBot[r]) return r;
    }
    return (y < rowTop[0]) ? 0 : rows.length - 1;
  }

  var posX = new Float32Array(count);
  var posY = new Float32Array(count);
  var posZ = new Float32Array(count);
  var cellA = new Float32Array(count);
  var depA = new Float32Array(count);
  var aLocal = new Float32Array(count * 2);
  var aColor = new Float32Array(count * 3);
  var aDir = new Float32Array(count * 3);
  var aRand = new Float32Array(count);
  var cell = Math.max(0.06, step * s * 1.12);
  var topC = [0.62, 0.95, 1.0], midC = [1.0, 0.72, 0.92], botC = [1.0, 0.48, 0.12];
  if (neutral){ topC = [0.82, 0.98, 1.0]; midC = [0.66, 0.80, 1.0]; botC = [0.44, 0.52, 0.95]; }

  var j = 0;
  for (var k = 0; k < n; k += stride){
    if (j >= count) break;
    var sxp = px[k], syp = py[k];
    var r = rowOf(syp);
    var rowW = Math.max(10, widths[r]);
    var rowLeft = (cw - rowW) * 0.5;
    var xnr = clamp((sxp - rowLeft) / rowW, 0, 1);
    var order = (r + xnr) / rows.length;
    var x = (sxp - cw * 0.5) * s;
    var y = (ch * 0.5 - syp) * s;
    var reveal = clamp(syp / ch + (Math.random() - 0.5) * 0.05, 0, 1);
    var ry = 1 - syp / ch;
    var cr, cg, cb, u2;
    if (ry > 0.52){
      u2 = (ry - 0.52) / 0.48;
      cr = midC[0] + (topC[0] - midC[0]) * u2;
      cg = midC[1] + (topC[1] - midC[1]) * u2;
      cb = midC[2] + (topC[2] - midC[2]) * u2;
    } else {
      u2 = ry / 0.52;
      cr = botC[0] + (midC[0] - botC[0]) * u2;
      cg = botC[1] + (midC[1] - botC[1]) * u2;
      cb = botC[2] + (midC[2] - botC[2]) * u2;
    }
    var jit = 0.9 + Math.random() * 0.22;
    posX[j] = x;
    posY[j] = y;
    posZ[j] = (Math.random() - 0.5) * 0.55;
    cellA[j] = cell * (0.86 + Math.random() * 0.26);
    var dep = cell * (2.4 + Math.random() * 4.6);
    if (Math.random() > 0.93) dep *= 2.1;
    depA[j] = dep;
    aLocal[j * 2] = order;
    aLocal[j * 2 + 1] = reveal;
    aColor[j * 3] = Math.min(1.5, cr * jit);
    aColor[j * 3 + 1] = Math.min(1.5, cg * jit);
    aColor[j * 3 + 2] = Math.min(1.5, cb * jit);
    aDir[j * 3] = Math.random() * 2 - 1;
    aDir[j * 3 + 1] = Math.random() * 1.4 - 0.1;
    aDir[j * 3 + 2] = 0.15 + Math.random() * 0.9;
    aRand[j] = Math.random();
    j++;
  }
  if (j < 4) return null;
  return {
    count: j, hw: hw, hh: hh,
    posX: posX, posY: posY, posZ: posZ, cellA: cellA, depA: depA,
    aLocal: aLocal, aColor: aColor, aDir: aDir, aRand: aRand
  };
}

/* ---------- 13) 场景里的歌词实体 ---------- */
function accentColor(mixPink){
  var r = accentCol[0] / 255, g = accentCol[1] / 255, b = accentCol[2] / 255;
  if (mixPink){
    r = r * 0.35 + 0.65;
    g = g * 0.18 + 0.04;
    b = b * 0.40 + 0.36;
  }
  return new THREE.Color(clamp01(r), clamp01(g), clamp01(b));
}

function spawnText(text, line, neutral, now, sign){
  var built = null;
  try { built = buildTextGeometry(text, neutral); } catch(e){ fail("textbuild", e); }
  if (!built){ try { built = buildTextGeometry("♪", true); } catch(e){} }
  if (!built) return;

  var geo = new THREE.BoxGeometry(1, 1, 1);
  geo.setAttribute("aLocal", new THREE.InstancedBufferAttribute(built.aLocal, 2));
  geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(built.aColor, 3));
  geo.setAttribute("aDir", new THREE.InstancedBufferAttribute(built.aDir, 3));
  geo.setAttribute("aRand", new THREE.InstancedBufferAttribute(built.aRand, 1));

  var uni = {
    uScan: { value: -0.25 },
    uBurst: { value: 0 },
    uSungFrac: { value: neutral ? -1 : 0 },
    uFlash: { value: 0 },
    uDark: { value: 0 }
  };
  var uniShadow = {
    uScan: uni.uScan,
    uBurst: uni.uBurst,
    uSungFrac: uni.uSungFrac,
    uFlash: uni.uFlash,
    uDark: { value: 1 }
  };
  var matA = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: TEXT_VS, fragmentShader: TEXT_FS });
  var matB = new THREE.ShaderMaterial({ uniforms: uniShadow, vertexShader: TEXT_VS, fragmentShader: TEXT_FS });

  var mesh = new THREE.InstancedMesh(geo, matA, built.count);
  mesh.frustumCulled = false;
  var shadow = new THREE.InstancedMesh(geo, matB, built.count);
  shadow.frustumCulled = false;
  shadow.position.set(0, -0.18, -1.7);
  shadow.scale.set(1.055, 1.055, 1.0);

  var mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (var i = 0; i < built.count; i++){
    v.set(built.posX[i], built.posY[i], built.posZ[i]);
    sc.set(built.cellA[i], built.cellA[i], built.depA[i]);
    mtx.compose(v, q, sc);
    mesh.setMatrixAt(i, mtx);
  }
  mesh.instanceMatrix.needsUpdate = true;
  shadow.instanceMatrix.array.set(mesh.instanceMatrix.array);
  shadow.instanceMatrix.needsUpdate = true;

  var root = new THREE.Group();
  root.add(shadow);
  root.add(mesh);
  var tsc = textScaleForAspect();
  var baseY = 2.0 + (built.hh * tsc) * 0.5;
  var baseZ = -52;
  var fromX = sign * 15;
  var fromRy = -sign * 0.6;
  var fromRz = sign * 0.09;
  root.scale.setScalar(tsc);
  root.position.set(fromX, baseY - 2.2, baseZ + 9);
  root.rotation.set(0, fromRy, fromRz);
  scene.add(root);

  var laserMat = new THREE.MeshBasicMaterial({
    color: accentColor(true), transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  var laser = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(8, built.hw * 0.8), 0.32), laserMat);
  laser.position.set(0, built.hh * 0.5, 1.5);
  laser.frustumCulled = false;
  root.add(laser);

  var haloMat = new THREE.MeshBasicMaterial({
    color: accentColor(true), transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  var halo = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(9, built.hw * 0.9), 1.2), haloMat);
  halo.position.set(0, built.hh * 0.5, 1.45);
  halo.frustumCulled = false;
  root.add(halo);

  var dn = 150;
  var dpos = new Float32Array(dn * 3);
  for (i = 0; i < dn; i++){
    dpos[i * 3] = (Math.random() - 0.5) * (built.hw * 0.95 + 5);
    dpos[i * 3 + 1] = (Math.random() - 0.5) * (built.hh + 3);
    dpos[i * 3 + 2] = (Math.random() - 0.5) * 4;
  }
  var dgeo = new THREE.BufferGeometry();
  dgeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
  var dmat = new THREE.PointsMaterial({
    color: 0xff6ad5, size: 0.14, transparent: true, opacity: 0.6,
    depthWrite: false, blending: THREE.AdditiveBlending
  });
  var dust = new THREE.Points(dgeo, dmat);
  dust.frustumCulled = false;
  root.add(dust);

  var entry = {
    root: root, mesh: mesh, shadow: shadow, geo: geo, matA: matA, matB: matB,
    uni: uni, laser: laser, laserMat: laserMat, halo: halo, haloMat: haloMat,
    dust: dust, dgeo: dgeo, dmat: dmat,
    width: built.hw, height: built.hh,
    baseY: baseY, baseZ: baseZ,
    born: now, state: "in", burstStart: 0, phase: Math.random() * 6.283,
    neutral: !!neutral, line: line || null,
    charTimes: line ? lineTimes(line) : null,
    fromX: fromX, fromRy: fromRy, fromRz: fromRz
  };
  laser.visible = false;
  halo.visible = false;

  if (activeEntry) retireEntry(activeEntry, now);
  activeEntry = entry;
}

function retireEntry(e, now){
  if (!e || e.state === "out") return;
  e.state = "out";
  e.burstStart = now;
  if (e.laser) e.laser.visible = false;
  if (e.halo) e.halo.visible = false;
  if (e.dust) e.dust.visible = false;
  e.uni.uSungFrac.value = 1;
  dyingEntries.push(e);
  if (activeEntry === e) activeEntry = null;
}

function disposeEntry(e){
  try {
    if (e.root && e.root.parent) e.root.parent.remove(e.root);
    if (e.geo) e.geo.dispose();
    if (e.matA) e.matA.dispose();
    if (e.matB) e.matB.dispose();
    if (e.laser && e.laser.geometry) e.laser.geometry.dispose();
    if (e.laserMat) e.laserMat.dispose();
    if (e.halo && e.halo.geometry) e.halo.geometry.dispose();
    if (e.haloMat) e.haloMat.dispose();
    if (e.dgeo) e.dgeo.dispose();
    if (e.dmat) e.dmat.dispose();
  } catch(err){}
}

function syncText(now){
  if (!initReceived || !sceneReady) return;
  var key = initSeq + "|" + S.idx + "|" + S.lines.length;
  if (key === activeKey) return;
  activeKey = key;
  var line = (S.idx >= 0 && S.lines[S.idx]) ? S.lines[S.idx] : null;
  var text, neutral = false;
  if (S.lines.length === 0){ text = "纯音乐"; neutral = true; }
  else if (!line || !line.text){ text = "♪"; neutral = true; }
  else { text = line.text; }
  cameraDrift.sign = -cameraDrift.sign;
  cameraDrift.t0 = now;
  spawnText(text, line, neutral, now, cameraDrift.sign);
}

function updateEntry(e, now, isOut){
  if (!e) return true;
  e.uni.uFlash.value = flash;
  if (isOut){
    var aOut = (now - e.burstStart) / 1000;
    var pOut = clamp(aOut / 0.78, 0, 1);
    e.uni.uBurst.value = RM ? pOut * 0.22 : pOut * pOut * 1.2;
    e.root.position.y = e.baseY + pOut * 3.8;
    e.root.position.z = e.baseZ - pOut * 7.0;
    e.root.rotation.z = (e.fromRz >= 0 ? 1 : -1) * pOut * 0.55;
    e.root.rotation.x = pOut * 0.28;
    e.uni.uScan.value = 1.2;
    return pOut >= 1;
  }
  var age = (now - e.born) / 1000;
  if (e.state === "in"){
    var pIn = clamp(age / 0.9, 0, 1);
    var en = 1 - Math.pow(1 - pIn, 5);
    e.root.position.x = e.fromX * (1 - en);
    e.root.position.y = e.baseY - 2.2 * (1 - en);
    e.root.position.z = e.baseZ + 9 * (1 - en);
    e.root.rotation.y = e.fromRy * (1 - en) + 0.11 * en;
    e.root.rotation.z = e.fromRz * (1 - en);
    e.root.rotation.x = 0;
    if (pIn >= 1){
      e.state = "idle";
      e.root.position.set(0, e.baseY, e.baseZ);
      e.root.rotation.set(0, 0.11, 0);
    }
  } else {
    e.root.position.x = 0;
    e.root.position.y = e.baseY + Math.sin(now * 0.0011 + e.phase) * 0.18;
    e.root.position.z = e.baseZ + Math.sin(now * 0.0004 + e.phase) * 0.6;
    e.root.rotation.y = 0.11 + Math.sin(now * 0.0006 + e.phase) * 0.035 + mouseNX * 0.055;
    e.root.rotation.z = Math.sin(now * 0.0008 + e.phase * 2) * 0.012;
    e.root.rotation.x = 0;
  }

  var scanP = RM ? 1 : clamp((age - 0.12) / 0.8, 0, 1);
  var ease = 1 - Math.pow(1 - scanP, 3);
  e.uni.uScan.value = -0.25 + 1.45 * ease;
  var ly = (0.5 - e.uni.uScan.value) * e.height;
  e.laser.position.y = ly;
  e.halo.position.y = ly;
  var show = (!RM) && scanP < 0.995;
  e.laser.visible = show;
  e.halo.visible = show;
  var fade = show ? Math.sin(clamp(scanP, 0, 1) * Math.PI) : 0;
  if (e.laserMat) e.laserMat.opacity = 0.62 * fade;
  if (e.haloMat) e.haloMat.opacity = 0.16 * fade;

  var f = -1;
  if (!e.neutral){
    f = 0;
    var ct = e.charTimes;
    if (ct && ct.length){
      var sungN = 0;
      for (var i = 0; i < ct.length; i++){
        var cv = ct[i];
        if (cv != null && S.t >= cv - 0.03) sungN++;
      }
      f = sungN / ct.length;
    } else if (e.line){
      if (e.line.dur > 0) f = clamp((S.t - e.line.t) / e.line.dur, 0, 1);
      else f = clamp((S.t - e.line.t) / 3.2, 0, 1);
    }
  }
  e.uni.uSungFrac.value = f;
  if (e.dust) e.dust.rotation.z = now * 0.00008;
  return false;
}

function sceneOnInit(){
  activeKey = "";
}

/* ---------- 14) 每帧：驾驶、镜头、灯光、渲染 ---------- */
function renderScene(dt, now){
  if (!renderer || !scene || !camera) return;
  var sec = now * 0.001;

  var k = Math.min(1, dt * 4.5);
  AUD.level += (TGT.level - AUD.level) * k;
  AUD.bass += (TGT.bass - AUD.bass) * k;
  AUD.mid += (TGT.mid - AUD.mid) * k;
  AUD.treble += (TGT.treble - AUD.treble) * k;
  flash = Math.max(0, flash - dt * 2.2);
  beatPulse = Math.max(0, beatPulse - dt * 3.4);

  driveT += dt * (7.5 + AUD.level * 4.0 + flash * 9.0) * (RM ? 0.28 : 1);
  var zSpeed = (28 + AUD.level * 14 + flash * 26) * (RM ? 0.28 : 1);

  /* 漂移甩尾运镜 + 手持微呼吸 */
  var dp = clamp((now - cameraDrift.t0) / cameraDrift.dur, 0, 1);
  var env = Math.sin(dp * Math.PI);
  var driftX = cameraDrift.sign * 2.2 * env * (RM ? 0.3 : 1);
  var driftRoll = cameraDrift.sign * 0.035 * env * (RM ? 0.3 : 1);
  var driftY = 0.18 * env * (RM ? 0.3 : 1);
  var shakeAmp = (RM || window.__liziShake === false) ? 0 : (0.012 + flash * 0.055);
  var sx = Math.sin(sec * 12.7) * 0.6 + Math.sin(sec * 7.1 + 1.7) * 0.4;
  var sy = Math.sin(sec * 15.3 + 0.4) * 0.55 + Math.sin(sec * 5.9 + 2.2) * 0.45;

  camera.position.x = driftX + mouseNX * 0.7 + sx * shakeAmp;
  camera.position.y = 1.32 + driftY - mouseNY * 0.12 + sy * shakeAmp * 0.7;
  camera.position.z = 0;
  camera.up.set(0, 1, 0);
  camera.lookAt(driftX * 0.35 + mouseNX * 1.4, 4.1 - mouseNY * 0.5 + flash * 0.15, -42);
  camera.rotateZ(driftRoll - mouseNX * 0.015 + Math.sin(sec * 8.3) * shakeAmp * 0.5);

  /* 场景动画 */
  if (world){
    if (world.skyMat){
      world.skyMat.uniforms.uTime.value = sec;
      world.skyMat.uniforms.uFlash.value = flash;
    }
    if (world.sun){
      world.sun.scale.setScalar(1 + AUD.bass * 0.05 + flash * 0.07);
      world.sun.material.uniforms.uT.value = sec;
      world.sun.material.uniforms.uFlash.value = flash + beatPulse * 0.35;
    }
    if (world.sunGlow){
      world.sunGlow.material.uniforms.uFlash.value = flash;
      world.sunGlow.material.uniforms.uBass.value = AUD.bass;
    }
    if (world.stars){
      world.stars.material.opacity = 0.5 + AUD.treble * 0.4;
    }
    for (var i = 0; i < world.mountainMats.length; i++){
      var mm = world.mountainMats[i];
      if (mm.fill){
        mm.fill.uniforms.uT.value = driveT * 0.08;
        mm.fill.uniforms.uBass.value = AUD.bass;
        mm.fill.uniforms.uFlash.value = flash;
      }
      if (mm.wire){
        mm.wire.uniforms.uT.value = driveT * 0.08;
        mm.wire.uniforms.uBass.value = AUD.bass;
        mm.wire.uniforms.uFlash.value = flash;
      }
    }
    if (world.roadMat){
      world.roadMat.uniforms.uT.value = driveT;
      world.roadMat.uniforms.uBass.value = AUD.bass;
      world.roadMat.uniforms.uFlash.value = flash;
    }
    for (i = 0; i < world.pylons.length; i++){
      var pg = world.pylons[i];
      pg.position.z += zSpeed * dt;
      if (pg.position.z > 26) pg.position.z -= 252;
    }
    for (i = 0; i < world.gantries.length; i++){
      var gg = world.gantries[i];
      gg.position.z += zSpeed * dt;
      if (gg.position.z > 26) gg.position.z -= 285;
    }
  }

  /* 歌词实体 */
  if (activeEntry) updateEntry(activeEntry, now, false);
  for (var di = dyingEntries.length - 1; di >= 0; di--){
    var de = dyingEntries[di];
    if (updateEntry(de, now, true)){
      disposeEntry(de);
      dyingEntries.splice(di, 1);
    }
  }

  if (postMat){
    postMat.uniforms.uTime.value = sec;
    postMat.uniforms.uFlash.value = flash;
  }

  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.render(postScene, postCam);
}

/* ---------- 15) 3D 启动由 sendReady 排程，保证 ready 先发 ---------- */
})();

