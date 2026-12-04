

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '体素街机厅',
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
   563 · 体素街机厅
   歌词 = 世界坐标里的 3D 发光体素方块矩阵（InstancedMesh）
   逐字重力掉落拼合；换句时旧字块按积木方式坍塌散落进场景。
   ============================================================ */

/* ---------- 1) 自检口：最外层无条件赋值 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var RM = false;
try { RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}

var initSeq = 0, initReceived = false;
var songMeta = { id: "", name: "", artists: "" };
var accentCol = [60, 230, 255];
var AUD = { level: 0, bass: 0, mid: 0, treble: 0 };
var TGT = { level: 0, bass: 0, mid: 0, treble: 0 };
var flash = 0, beatPulse = 0, cityShock = 0;
var mouseNX = 0, mouseNY = 0;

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

/* ---------- 2) 工具 ---------- */
var lastErrLog = 0;
function fail(msg, e){
  S.err = String(msg || (e && e.message) || e || "error");
  var n = performance.now();
  if (n - lastErrLog > 1000){
    lastErrLog = n;
    try { console.error(e || S.err); } catch(_){}
  }
}
function clamp(v, a, b){ v = Number(v); if (!isFinite(v)) return a; return v < a ? a : (v > b ? b : v); }
function clamp01(v){ return clamp(v, 0, 1); }
function pad2(n){ n = Math.floor(n); return n < 10 ? "0" + n : "" + n; }
function pad6(n){ n = Math.floor(n) % 1000000; if (n < 0) n = 0; var s = String(n); while (s.length < 6) s = "0" + s; return s; }

/* ---------- 3) ready：第一个 rAF 无条件发，只发一次 ---------- */
var readySent = false;
function sendReady(){
  if (readySent) return;
  readySent = true;
  try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch(e){}
  setTimeout(function(){
    try { buildAll(); }
    catch(e){ fail("buildAll", e); }
  }, 60);
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- 4) 尺寸 ---------- */
var W = 1440, H = 900;
function readSize(){
  var iw = window.innerWidth || 0, ih = window.innerHeight || 0;
  if (!isFinite(iw) || iw <= 0) iw = 1440;
  if (!isFinite(ih) || ih <= 0) ih = 900;
  W = iw; H = ih;
}
readSize();

/* ---------- 5) HUD（纯装饰，不承载歌词） ---------- */
var hud = {
  score: document.getElementById("h-score"),
  tc: document.getElementById("h-tc"),
  title: document.getElementById("h-title"),
  artist: document.getElementById("h-artist"),
  state: document.getElementById("h-state"),
  empty: document.getElementById("empty")
};
var lastHud = 0;
function updateHud(now){
  if (!(now - lastHud > 100)) return;
  lastHud = now;
  try {
    if (hud.title) hud.title.textContent = songMeta.name || "未知曲目";
    if (hud.artist) hud.artist.textContent = songMeta.artists || "";
    var t = Math.max(0, S.t);
    if (hud.tc) hud.tc.textContent = pad2(t / 60) + ":" + pad2(t % 60) + ":" + pad2((t % 1) * 30);
    if (hud.score) hud.score.textContent = pad6(Math.floor(t * 137));
    if (hud.state) hud.state.textContent = (S.playing ? "PLAY" : "PAUSE") + " · " + (S.lines.length ? (S.idx >= 0 ? "SYNC" : "STANDBY") : "NO DATA");
    if (hud.empty) hud.empty.className = (initReceived && S.lines.length === 0) ? "on" : "";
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
  var a = [], i;
  for (i = 0; i < cs.length; i++){
    var c = cs[i];
    if (!c || typeof c !== "object"){ a.push(null); continue; }
    var t = Number(c.t);
    a.push(isFinite(t) ? { t: t } : null);
  }
  for (i = 0; i < a.length; i++){ if (a[i]) return a; }
  return null;
}
function lineTimes(line){
  if (!line) return null;
  var n = Array.from(String(line.text || "")).length;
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
  for (i = 0; i < n; i++) out[i] = line.t + d * 0.7 * i / Math.max(1, n);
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
function applyAccent(){
  try {
    var rgb = "rgb(" + accentCol[0] + "," + accentCol[1] + "," + accentCol[2] + ")";
    document.documentElement.style.setProperty("--acc", rgb);
    if (groundMat && groundMat.uniforms && groundMat.uniforms.uAccent){
      groundMat.uniforms.uAccent.value.set(accentCol[0] / 255, accentCol[1] / 255, accentCol[2] / 255);
    }
    if (screenMat && screenMat.uniforms && screenMat.uniforms.uAccent){
      screenMat.uniforms.uAccent.value.set(accentCol[0] / 255, accentCol[1] / 255, accentCol[2] / 255);
    }
  } catch(e){}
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
    } else {
      accentCol = [60, 230, 255];
    }
  } else {
    accentCol = [60, 230, 255];
  }
  applyAccent();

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
  lastWhipIdx = -999;
  if (sceneReady){ try { sceneOnInit(); } catch(e){ fail("sceneInit", e); } }
  updateHud(performance.now());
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
      if (isFinite(t)) S.t = t;                 /* 无条件采纳，只挡 NaN / Infinity */
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "beat"){
      var lv = Number(p.level);
      if (isFinite(lv) && sceneReady){
        lv = clamp01(lv);
        beatPulse = Math.max(beatPulse, lv);
        flash = Math.min(1.15, flash + 0.08 + lv * 0.30);
        cityShock = Math.max(cityShock, 0.35 + lv * 0.65);
        try { burstFromCity((RM ? 0.28 : 1) * (70 + lv * 520), lv); } catch(e){}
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
  if (mq && mq.addEventListener){
    mq.addEventListener("change", function(e){ RM = !!e.matches; });
  }
} catch(e){}

/* ---------- 9) resize ---------- */
var resizeTimer = 0;
addEventListener("resize", function(){
  readSize();
  if (sceneReady){
    try { onSceneResize(); } catch(e){ fail("resize", e); }
  }
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function(){
    if (sceneReady){ layoutStamp++; activeKey = ""; }
  }, 280);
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
    if (dt > 0.06) dt = 0.06;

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

/* ============================================================
   以下为 3D 部分（ready 之后才构建）
   ============================================================ */

/* ---------- 11) 常量：街机 16 色色板 ---------- */
var PAL = [
  [0.20, 0.98, 1.00], [1.00, 0.16, 0.62], [1.00, 0.85, 0.22], [0.38, 1.00, 0.46],
  [0.72, 0.34, 1.00], [1.00, 0.48, 0.12], [0.28, 0.56, 1.00], [1.00, 0.27, 0.24],
  [0.10, 0.90, 0.72], [1.00, 0.62, 0.86], [0.92, 0.95, 1.00], [0.55, 1.00, 0.20],
  [1.00, 0.75, 0.10], [0.30, 0.42, 1.00], [1.00, 0.36, 0.75], [0.65, 0.95, 0.95]
];

/* ---------- 12) 着色器 ---------- */
var TEXT_VS = [
"attribute vec3 aPos;",
"attribute vec3 aSize;",
"attribute vec3 aColor;",
"attribute float aCharTime;",
"attribute float aSeed;",
"attribute float aSpin;",
"attribute vec3 aDir;",
"uniform float uTime;",
"uniform float uAnim;",
"uniform float uOut;",
"uniform float uForce;",
"varying vec3 vNormalW;",
"varying vec3 vWorld;",
"varying vec3 vColor;",
"varying vec3 vLocal;",
"varying float vSeed;",
"varying float vLit;",
"mat3 axisRot(vec3 ax, float a){",
"  vec3 u = normalize(ax);",
"  float s = sin(a), c = cos(a), oc = 1.0 - c;",
"  return mat3(",
"    c + u.x*u.x*oc, u.y*u.x*oc + u.z*s, u.z*u.x*oc - u.y*s,",
"    u.x*u.y*oc - u.z*s, c + u.y*u.y*oc, u.z*u.y*oc + u.x*s,",
"    u.x*u.z*oc + u.y*s, u.y*u.z*oc - u.x*s, c + u.z*u.z*oc);",
"}",
"void main(){",
"  float dt = uTime - aCharTime;",
"  if (uForce < 0.5 && dt < 0.0){ gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }",
"  if (uForce > 0.5 && dt < 0.30) dt = 0.30;",
"  float h0 = 4.4 + aSeed * 5.2;",
"  float g = 27.0;",
"  float tf = sqrt(2.0 * h0 / g);",
"  vec3 off = vec3(0.0);",
"  float angTf = (aSeed - 0.5) * 9.0 + aSpin * tf * 1.6;",
"  float ang;",
"  if (dt < tf){",
"    float p = clamp(dt / tf, 0.0, 1.0);",
"    off.y = max(0.0, h0 - 0.5 * g * dt * dt);",
"    off.x = (1.0 - p) * sin(aSeed * 31.0) * 0.85;",
"    off.z = (1.0 - p) * cos(aSeed * 17.0) * 0.55;",
"    ang = (aSeed - 0.5) * 9.0 + aSpin * dt * 1.6;",
"  } else {",
"    float t2 = dt - tf;",
"    float decay = exp(-4.8 * t2);",
"    off.y = (0.02 + aSeed * 0.10) * decay * abs(sin(11.0 * t2 + aSeed * 4.0));",
"    off.x = sin(aSeed * 31.0) * 0.45 * decay;",
"    off.z = cos(aSeed * 17.0) * 0.30 * decay;",
"    ang = angTf * exp(-6.5 * t2);",
"  }",
"  vec3 pos = aPos + off;",
"  if (uOut > 0.0){",
"    float o = uOut;",
"    pos += aDir * (o * 2.4 + o * o * 2.2);",
"    pos.y += o * 4.2 - 15.0 * o * o;",
"    ang += aSeed * 6.2831853 * o * 1.6 + o * o * 6.0;",
"  }",
"  mat3 R = axisRot(vec3(sin(aSeed * 12.7) + 0.2, cos(aSeed * 7.3) + 0.4, sin(aSeed * 5.1) + 0.3), ang);",
"  vec3 local = position * aSize;",
"  vec3 wp = pos + R * local;",
"  vNormalW = normalize(R * normal);",
"  vWorld = wp;",
"  vColor = aColor;",
"  vLocal = position;",
"  vSeed = aSeed;",
"  vLit = clamp((uTime - aCharTime) / 0.22, 0.0, 1.0);",
"  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);",
"}"
].join("\n");

var TEXT_FS = [
"varying vec3 vNormalW;",
"varying vec3 vWorld;",
"varying vec3 vColor;",
"varying vec3 vLocal;",
"varying float vSeed;",
"varying float vLit;",
"uniform float uAnim;",
"uniform float uFlash;",
"uniform float uOut;",
"uniform float uOpacity;",
"void main(){",
"  vec3 N = normalize(vNormalW);",
"  vec3 V = normalize(cameraPosition - vWorld);",
"  vec3 L1 = normalize(vec3(-0.45, 0.90, 0.65));",
"  vec3 L2 = normalize(vec3(0.70, -0.35, 0.50));",
"  float d1 = max(dot(N, L1), 0.0);",
"  float d2 = max(dot(N, L2), 0.0);",
"  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);",
"  vec3 base = vColor;",
"  vec3 col = base * (0.24 + d1 * 0.88 + d2 * 0.22);",
"  col += base * fres * 0.95;",
"  col += vec3(1.0) * pow(fres, 6.0) * 0.16;",
"  float flick = 0.92 + 0.08 * sin(uAnim * 7.0 + vSeed * 43.0);",
"  col *= flick * (1.0 + vLit * 0.22 + uFlash * 0.55);",
"  float top = smoothstep(0.15, 0.5, vLocal.y);",
"  col += base * top * 0.10;",
"  col = mix(col, col * 0.30 + vec3(0.03, 0.01, 0.09), clamp(uOut * 0.5, 0.0, 0.85));",
"  gl_FragColor = vec4(col, uOpacity);",
"}"
].join("\n");

var SHADOW_FS = [
"uniform float uOpacity;",
"void main(){",
"  gl_FragColor = vec4(0.006, 0.002, 0.016, 0.50 * uOpacity);",
"}"
].join("\n");

var GHOST_VS = [
"attribute vec3 aPos;",
"attribute vec3 aSize;",
"attribute float aCharTime;",
"attribute float aSeed;",
"uniform float uTime;",
"uniform float uOut;",
"uniform float uShow;",
"varying vec3 vLocal;",
"varying float vA;",
"void main(){",
"  float dt = aCharTime - uTime;",
"  float vis = step(0.0, dt) * (1.0 - step(0.95, dt)) * (1.0 - step(0.001, uOut)) * uShow;",
"  if (vis < 0.5){ gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }",
"  float pulse = 1.0 + 0.035 * sin(uTime * 4.0 + aSeed * 20.0);",
"  vec3 wp = aPos + position * aSize * 1.03 * pulse;",
"  vLocal = position;",
"  vA = clamp(dt / 0.35, 0.0, 1.0);",
"  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);",
"}"
].join("\n");

var GHOST_FS = [
"varying vec3 vLocal;",
"varying float vA;",
"uniform float uOpacity;",
"void main(){",
"  vec3 e = abs(vLocal);",
"  float ax = smoothstep(0.36, 0.50, e.x);",
"  float ay = smoothstep(0.36, 0.50, e.y);",
"  float az = smoothstep(0.36, 0.50, e.z);",
"  float edge = clamp(ax * ay + ay * az + az * ax, 0.0, 1.0);",
"  vec3 col = mix(vec3(0.10, 0.55, 0.75), vec3(0.35, 0.98, 1.00), edge);",
"  gl_FragColor = vec4(col * (0.14 + edge), (0.10 + edge * 0.62) * vA * uOpacity);",
"}"
].join("\n");

var GROUND_VS = [
"varying vec3 vW;",
"void main(){",
"  vec4 wp = modelMatrix * vec4(position, 1.0);",
"  vW = wp.xyz;",
"  gl_Position = projectionMatrix * viewMatrix * wp;",
"}"
].join("\n");

var GROUND_FS = [
"uniform vec3 uAccent;",
"uniform float uTime;",
"uniform float uFlash;",
"varying vec3 vW;",
"void main(){",
"  vec2 p = vW.xz;",
"  vec2 q1 = p * 0.5 + vec2(0.0, uTime * 0.16);",
"  vec2 g1 = abs(fract(q1) - 0.5) / max(fwidth(q1), vec2(0.0001));",
"  float l1 = 1.0 - min(min(g1.x, g1.y), 1.0);",
"  vec2 q2 = p * 0.125 + vec2(0.0, uTime * 0.04);",
"  vec2 g2 = abs(fract(q2) - 0.5) / max(fwidth(q2), vec2(0.0001));",
"  float l2 = 1.0 - min(min(g2.x, g2.y), 1.0);",
"  float dist = length(p - vec2(0.0, -2.0));",
"  float fade = exp(-dist * 0.038);",
"  vec3 col = vec3(0.012, 0.005, 0.028);",
"  col += mix(vec3(0.15, 0.85, 1.00), uAccent, 0.45) * l1 * 0.40 * fade;",
"  col += uAccent * l2 * 0.30 * fade;",
"  col += uAccent * 0.12 * exp(-abs(p.x + 2.0) * 0.28) * fade;",
"  col *= 1.0 + uFlash * 0.8;",
"  gl_FragColor = vec4(col, 1.0);",
"}"
].join("\n");

var SCREEN_VS = [
"varying vec2 vUv;",
"void main(){",
"  vUv = uv;",
"  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
"}"
].join("\n");

var SCREEN_FS = [
"varying vec2 vUv;",
"uniform float uTime;",
"uniform vec3 uAccent;",
"float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
"void main(){",
"  vec2 g = floor(vUv * vec2(22.0, 16.0));",
"  float t = floor(uTime * 2.2);",
"  float n = hash(g + t * 37.0);",
"  vec3 c = vec3(0.02, 0.01, 0.05);",
"  if (n > 0.72) c = uAccent;",
"  else if (n > 0.55) c = vec3(0.15, 0.90, 1.00);",
"  else if (n > 0.47) c = vec3(0.90, 0.35, 0.90);",
"  float bar = smoothstep(0.85, 1.0, sin((vUv.y * 2.0 - uTime * 0.35) * 6.2831853));",
"  c += bar * 0.22;",
"  c *= (0.85 + 0.15 * sin(vUv.y * 260.0)) * 0.62;",
"  gl_FragColor = vec4(c, 1.0);",
"}"
].join("\n");

var QUAD_VS = [
"varying vec2 vUv;",
"void main(){",
"  vUv = uv;",
"  gl_Position = vec4(position.xy, 0.0, 1.0);",
"}"
].join("\n");

var BRIGHT_FS = [
"uniform sampler2D tDiffuse;",
"uniform float uThreshold;",
"varying vec2 vUv;",
"void main(){",
"  vec3 c = texture2D(tDiffuse, vUv).rgb;",
"  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));",
"  float k = smoothstep(uThreshold, uThreshold + 0.25, l);",
"  gl_FragColor = vec4(c * k, 1.0);",
"}"
].join("\n");

var BLUR_FS = [
"uniform sampler2D tDiffuse;",
"uniform vec2 uDir;",
"varying vec2 vUv;",
"void main(){",
"  vec3 s = texture2D(tDiffuse, vUv).rgb * 0.2270270270;",
"  s += texture2D(tDiffuse, vUv + uDir * 1.3846153846).rgb * 0.3162162162;",
"  s += texture2D(tDiffuse, vUv - uDir * 1.3846153846).rgb * 0.3162162162;",
"  s += texture2D(tDiffuse, vUv + uDir * 3.2307692308).rgb * 0.0702702703;",
"  s += texture2D(tDiffuse, vUv - uDir * 3.2307692308).rgb * 0.0702702703;",
"  gl_FragColor = vec4(s, 1.0);",
"}"
].join("\n");

var FINAL_FS = [
"uniform sampler2D tScene;",
"uniform sampler2D tBloom;",
"uniform vec2 uRes;",
"uniform float uTime;",
"uniform float uFlash;",
"uniform float uRM;",
"varying vec2 vUv;",
"float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }",
"vec2 curve(vec2 uv){",
"  uv = uv * 2.0 - 1.0;",
"  vec2 off = abs(uv.yx) / vec2(14.0, 9.0);",
"  uv += uv * off * off;",
"  return uv * 0.5 + 0.5;",
"}",
"void main(){",
"  vec2 uv = curve(vUv);",
"  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0){ gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }",
"  vec2 d = uv - 0.5;",
"  float ca = (0.0012 + uFlash * 0.0042) * dot(d, d) * 4.0;",
"  vec3 col;",
"  col.r = texture2D(tScene, uv + d * ca).r;",
"  col.g = texture2D(tScene, uv).g;",
"  col.b = texture2D(tScene, uv - d * ca).b;",
"  vec3 bl = texture2D(tBloom, uv).rgb;",
"  col += bl * (0.62 + uFlash * 0.30);",
"  float scan = 0.94 + 0.06 * sin(uv.y * uRes.y * 1.6 + uTime * 8.0);",
"  float mask = 0.97 + 0.03 * sin(uv.x * uRes.x * 3.14159265);",
"  col *= scan * mask;",
"  float n = hash(uv * uRes + fract(uTime) * 100.0);",
"  col += (n - 0.5) * 0.028 * (1.0 - uRM * 0.7);",
"  float vig = smoothstep(0.95, 0.35, length(d) * 1.25);",
"  col *= 0.54 + 0.46 * vig;",
"  col = mix(col, vec3(1.00, 0.92, 0.95), clamp(uFlash * 0.20, 0.0, 0.45));",
"  col = mix(col, vec3(1.00, 0.15, 0.42), clamp(uFlash * 0.08, 0.0, 0.24));",
"  col = col / (col + vec3(0.90)) * 1.55;",
"  col = pow(max(col, vec3(0.0)), vec3(0.86));",
"  gl_FragColor = vec4(col, 1.0);",
"}"
].join("\n");

/* ---------- 13) 3D 全局状态 ---------- */
var scene = null, camera = null, renderer = null, sceneReady = false;
var cityGroup = null, groundMat = null, screenMat = null;
var eqBanks = [], rooftops = [], glowSprites = [], fgCubes = [], starField = null;
var activeEntry = null, dyingEntries = [], activeKey = "", layoutStamp = 0;
var lastWhipIdx = -999;
var whip = { t0: -1e9, dur: 1500, dir: 1 };
var postOK = false;
var rtScene = null, rtBright = null, rtBlur = null;
var postScene = null, postCam = null, postQuad = null;
var brightMat = null, blurMat = null, finalMat = null;
var postW = 2, postH = 2;

/* ---------- 14) 构建总入口 ---------- */
function buildAll(){
  if (sceneReady) return;
  if (typeof THREE === "undefined"){ fail("no-three", null); return; }
  try { THREE.ColorManagement.enabled = false; } catch(e){}
  try { initRenderer(); } catch(e){ fail("renderer", e); return; }
  try { buildWorld(); } catch(e){ fail("world", e); }
  try { initPost(); } catch(e){ postOK = false; fail("post", e); }
  sceneReady = true;
  activeKey = "";
  applyAccent();
}

function initRenderer(){
  var canvas = document.getElementById("gl");
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x05010c, 1);
  try { renderer.outputColorSpace = THREE.LinearSRGBColorSpace; } catch(e){}
}

function onSceneResize(){
  if (renderer){
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(W, H, false);
  }
  if (camera){
    camera.aspect = W / Math.max(1, H);
    camera.updateProjectionMatrix();
  }
  resizePost();
}

/* ---------- 15) 世界 ---------- */
function makeInstanced(geo, mat, list){
  if (!list || !list.length) return null;
  var mesh = new THREE.InstancedMesh(geo, mat, list.length);
  mesh.frustumCulled = false;
  var d = new THREE.Object3D();
  var c = new THREE.Color();
  for (var i = 0; i < list.length; i++){
    var it = list[i];
    d.position.set(it.x, it.y, it.z);
    d.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
    d.scale.set(it.sx, it.sy, it.sz);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
    c.setRGB(it.c[0], it.c[1], it.c[2]);
    mesh.setColorAt(i, c);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function rand(a, b){ return a + Math.random() * (b - a); }
function neonColor(){
  var p = PAL[(Math.random() * PAL.length) | 0];
  return [Math.min(1.6, p[0] * 1.1), Math.min(1.6, p[1] * 1.1), Math.min(1.6, p[2] * 1.1)];
}

function buildWorld(){
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05010c);
  scene.fog = new THREE.FogExp2(0x07020f, 0.013);

  camera = new THREE.PerspectiveCamera(42, W / Math.max(1, H), 0.1, 320);
  camera.position.set(6.4, 7.4, 15.6);

  var amb = new THREE.AmbientLight(0x6a5aff, 0.9);
  scene.add(amb);
  var dl = new THREE.DirectionalLight(0x7fdcff, 1.5);
  dl.position.set(9, 16, 8);
  scene.add(dl);
  var dl2 = new THREE.DirectionalLight(0xff3fa0, 0.7);
  dl2.position.set(-10, 7, -8);
  scene.add(dl2);

  cityGroup = new THREE.Group();
  scene.add(cityGroup);

  buildCity();
  buildEq();
  buildGround();
  buildStars();
  buildGlows();
  buildCabinets();
  buildFgCubes();
  buildParticles();
  buildAisle();
  buildHaze();
}

function buildCity(){
  var segs = [], wins = [], neons = [];
  rooftops = [];

  function tower(x, z, w, dep, h){
    var n = 2 + ((Math.random() * 4) | 0);
    var y = 0;
    for (var s = 0; s < n; s++){
      var sh = (h / n) * rand(0.72, 1.3);
      var sw = w * (1 - s * 0.07);
      var sd = dep * (1 - s * 0.05);
      segs.push({
        x: x + rand(-0.15, 0.15),
        y: y + sh * 0.5,
        z: z + rand(-0.15, 0.15),
        sx: sw, sy: sh, sz: sd,
        c: [rand(0.035, 0.12), rand(0.015, 0.065), rand(0.09, 0.26)]
      });
      y += sh;
    }
    rooftops.push({ x: x, y: y + 0.2, z: z });
    var nc = neonColor();
    neons.push({ x: x, y: y + 0.06, z: z + dep * 0.5, sx: w * 0.92, sy: 0.09, sz: 0.10, c: nc });
    if (Math.random() < 0.6){
      neons.push({ x: x, y: y + rand(0.4, 1.2), z: z, sx: 0.05, sy: rand(0.8, 2.2), sz: 0.05, c: [0.35, 1.0, 1.0] });
    }
    var wc = 4 + ((Math.random() * 12) | 0);
    for (var wi = 0; wi < wc; wi++){
      var wy = rand(0.3, Math.max(0.5, y - 0.4));
      var wx = x + rand(-w * 0.36, w * 0.36);
      wins.push({
        x: wx, y: wy, z: z + dep * 0.5 + 0.03,
        sx: rand(0.07, 0.17), sy: rand(0.07, 0.17), sz: 0.05,
        c: (Math.random() < 0.22) ? [1.10, 0.75, 0.22] : neonColor()
      });
    }
  }

  var side, i;
  for (side = -1; side <= 1; side += 2){
    for (i = 0; i < 24; i++){
      tower(side * rand(8.6, 26), rand(-52, -13), rand(1.4, 4.4), rand(1.4, 4.4), rand(3, 14));
    }
  }
  for (i = 0; i < 24; i++){
    tower(rand(-34, 34), rand(-62, -40), rand(2, 5), rand(2, 5), rand(8, 24));
  }

  var geo = new THREE.BoxGeometry(1, 1, 1);
  var bMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x050010 });
  var bMesh = makeInstanced(geo, bMat, segs);
  if (bMesh) cityGroup.add(bMesh);

  var wMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  var wMesh = makeInstanced(geo, wMat, wins);
  if (wMesh) cityGroup.add(wMesh);

  var nMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  var nMesh = makeInstanced(geo, nMat, neons);
  if (nMesh) cityGroup.add(nMesh);
}

function buildEq(){
  eqBanks = [];
  for (var side = -1; side <= 1; side += 2){
    var cols = 14, rows = 16;
    var geo = new THREE.BoxGeometry(1, 1, 1);
    var mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    var mesh = new THREE.InstancedMesh(geo, mat, cols * rows);
    mesh.frustumCulled = false;
    var c = new THREE.Color();
    for (var ci = 0; ci < cols; ci++){
      for (var ri = 0; ri < rows; ri++){
        var f = ci / (cols - 1);
        var p = PAL[(ci + (side > 0 ? 3 : 0)) % PAL.length];
        var mixv = ri / (rows - 1);
        var ar = accentCol[0] / 255, ag = accentCol[1] / 255, ab = accentCol[2] / 255;
        var rr = p[0] * (0.55 + mixv * 0.75) + ar * 0.16;
        var gg = p[1] * (0.55 + mixv * 0.75) + ag * 0.16;
        var bb = p[2] * (0.55 + mixv * 0.75) + ab * 0.16;
        c.setRGB(Math.min(1.3, rr), Math.min(1.3, gg), Math.min(1.3, bb));
        mesh.setColorAt(ci * rows + ri, c);
      }
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    cityGroup.add(mesh);
    eqBanks.push({
      mesh: mesh,
      cols: cols,
      rows: rows,
      x: side * 10.5,
      z: -7.0,
      gap: 0.52,
      step: 0.50,
      size: 0.44,
      baseY: 1.15,
      side: side
    });
  }
}

function buildGround(){
  var geo = new THREE.PlaneGeometry(180, 180, 1, 1);
  groundMat = new THREE.ShaderMaterial({
    uniforms: {
      uAccent: { value: new THREE.Vector3(accentCol[0] / 255, accentCol[1] / 255, accentCol[2] / 255) },
      uTime: { value: 0 },
      uFlash: { value: 0 }
    },
    vertexShader: GROUND_VS,
    fragmentShader: GROUND_FS
  });
  var mesh = new THREE.Mesh(geo, groundMat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0;
  mesh.frustumCulled = false;
  cityGroup.add(mesh);
}

function buildStars(){
  var n = 1400;
  var pos = new Float32Array(n * 3);
  var col = new Float32Array(n * 3);
  for (var i = 0; i < n; i++){
    pos[i * 3] = rand(-60, 60);
    pos[i * 3 + 1] = rand(4, 60);
    pos[i * 3 + 2] = rand(-85, -20);
    var p = PAL[(Math.random() * PAL.length) | 0];
    col[i * 3] = p[0] * 0.9;
    col[i * 3 + 1] = p[1] * 0.9;
    col[i * 3 + 2] = p[2] * 0.9;
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  var m = new THREE.PointsMaterial({
    size: 0.16, vertexColors: true, transparent: true, opacity: 0.85,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  });
  starField = new THREE.Points(g, m);
  starField.frustumCulled = false;
  scene.add(starField);
}

function makeRadialTex(){
  var c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  var g = c.getContext("2d");
  if (g){
    var gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    try {
      gr.addColorStop(0, "rgba(255,255,255,0.95)");
      gr.addColorStop(0.35, "rgba(255,255,255,0.55)");
      gr.addColorStop(0.72, "rgba(255,255,255,0.12)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
    } catch(e){}
    try { g.fillStyle = gr; g.fillRect(0, 0, 128, 128); } catch(e){}
  }
  var t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

function buildGlows(){
  var tex = makeRadialTex();
  var specs = [
    { x: -9.5, y: 7.0, z: -14.0, s: 17, c: [0.30, 0.95, 1.00], o: 0.50 },
    { x: 10.0, y: 6.0, z: -16.0, s: 15, c: [1.00, 0.22, 0.68], o: 0.46 },
    { x: 0.0, y: 10.0, z: -34.0, s: 36, c: [0.50, 0.30, 1.00], o: 0.30 }
  ];
  for (var i = 0; i < specs.length; i++){
    var sp = specs[i];
    var mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, opacity: sp.o,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
    });
    mat.color.setRGB(sp.c[0], sp.c[1], sp.c[2]);
    var spr = new THREE.Sprite(mat);
    spr.position.set(sp.x, sp.y, sp.z);
    spr.scale.set(sp.s, sp.s, 1);
    spr.userData.base = sp.s;
    scene.add(spr);
    glowSprites.push(spr);
  }
}

function buildCabinets(){
  screenMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAccent: { value: new THREE.Vector3(accentCol[0] / 255, accentCol[1] / 255, accentCol[2] / 255) }
    },
    vertexShader: SCREEN_VS,
    fragmentShader: SCREEN_FS
  });
  var bodyMat = new THREE.MeshLambertMaterial({ color: 0x120a26, emissive: 0x070113 });
  var trimMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  var geo = new THREE.BoxGeometry(1, 1, 1);
  var planeGeo = new THREE.PlaneGeometry(1.9, 1.15);

  for (var s = -1; s <= 1; s += 2){
    var g = new THREE.Group();
    g.position.set(s * (W < H ? 6.8 : 7.7), 0, 3.8);
    g.rotation.y = -s * 0.34;

    var body = new THREE.Mesh(geo, bodyMat);
    body.position.y = 1.85;
    body.scale.set(2.35, 3.7, 1.55);
    g.add(body);

    var panel = new THREE.Mesh(geo, bodyMat);
    panel.position.set(0, 1.05, 0.95);
    panel.scale.set(2.25, 0.22, 1.15);
    g.add(panel);

    var marqueeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    marqueeMat.color.setRGB(s < 0 ? 0.35 : 1.0, s < 0 ? 0.95 : 0.35, s < 0 ? 1.0 : 0.85);
    var marquee = new THREE.Mesh(geo, marqueeMat);
    marquee.position.set(0, 3.86, 0.62);
    marquee.scale.set(2.16, 0.34, 0.22);
    g.add(marquee);

    var screen = new THREE.Mesh(planeGeo, screenMat);
    screen.position.set(0, 2.68, 0.80);
    g.add(screen);

    var stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    stripMat.color.setRGB(0.2, 0.95, 1.0);
    for (var k = 0; k < 2; k++){
      var strip = new THREE.Mesh(geo, stripMat);
      strip.position.set((k ? 1 : -1) * 1.15, 1.9, 0.78);
      strip.scale.set(0.06, 3.5, 0.06);
      g.add(strip);
    }

    var coin = new THREE.Mesh(geo, trimMat);
    coin.position.set(0, 0.85, 1.44);
    coin.scale.set(0.18, 0.10, 0.04);
    coin.material = new THREE.MeshBasicMaterial({ color: 0xffcf4a });
    g.add(coin);

    scene.add(g);
  }
}

function buildFgCubes(){
  fgCubes = [];
  var geo = new THREE.BoxGeometry(1, 1, 1);
  for (var i = 0; i < 20; i++){
    var side = (Math.random() < 0.5) ? -1 : 1;
    var baseX = side * rand(4.8, 8.2);
    var baseY = rand(1.8, 7.6);
    var baseZ = rand(1.8, 6.2);
    var size = rand(0.07, 0.18);
    var mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x0a0716 });
    var p = PAL[(Math.random() * PAL.length) | 0];
    mat.color.setRGB(p[0] * 0.85, p[1] * 0.85, p[2] * 0.85);
    mat.emissive.setRGB(p[0] * 0.38, p[1] * 0.38, p[2] * 0.38);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(baseX, baseY, baseZ);
    mesh.scale.setScalar(size);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    scene.add(mesh);
    fgCubes.push({
      mesh: mesh, x: baseX, y: baseY, z: baseZ,
      phase: Math.random() * 6.28, spin: rand(0.15, 0.7), size: size
    });
  }
}

function buildAisle(){
  var items = [];
  for (var z = 7; z > -18; z -= 1.5){
    for (var side = -1; side <= 1; side += 2){
      var p = PAL[(Math.abs(Math.floor(z * 2)) + (side > 0 ? 4 : 0)) % PAL.length];
      items.push({
        x: side * 5.95, y: 0.09, z: z,
        sx: 0.13, sy: 0.16, sz: 0.86,
        c: [Math.min(1.5, p[0] * 0.95), Math.min(1.5, p[1] * 0.95), Math.min(1.5, p[2] * 0.95)]
      });
    }
  }
  var geo = new THREE.BoxGeometry(1, 1, 1);
  var mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  var mesh = makeInstanced(geo, mat, items);
  if (mesh) cityGroup.add(mesh);
}

function buildHaze(){
  var tex = makeRadialTex();
  var mat = new THREE.MeshBasicMaterial({
    map: tex, color: 0x030008, transparent: true, opacity: 0.92,
    depthWrite: false, depthTest: true
  });
  var mesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), mat);
  mesh.position.set(0.4, 4.1, -2.6);
  mesh.rotation.y = 0.30;
  mesh.renderOrder = -1;
  scene.add(mesh);
}

/* ---------- 16) 字形 → 体素矩阵 ---------- */
var glyphCanvas = null, glyphCtx = null;
function sampleGlyph(ch, charHv){
  var SZ = 96;
  if (!glyphCanvas){
    glyphCanvas = document.createElement("canvas");
    glyphCanvas.width = SZ;
    glyphCanvas.height = SZ;
    glyphCtx = glyphCanvas.getContext("2d");
  }
  var g = glyphCtx;
  if (!g) return null;
  g.clearRect(0, 0, SZ, SZ);
  g.font = '700 80px "PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans SC","WenQuanYi Micro Hei",sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  try { g.fillText(ch, SZ / 2, SZ / 2 + 3); } catch(e){ return null; }
  var img;
  try { img = g.getImageData(0, 0, SZ, SZ); } catch(e){ return null; }
  var data = img.data, out = [];
  var STEP = 6;
  for (var y = 3; y < SZ; y += STEP){
    for (var x = 3; x < SZ; x += STEP){
      var a = data[((y | 0) * SZ + (x | 0)) * 4 + 3];
      if (a > 90){
        out.push((x - SZ / 2) / SZ * charHv, (SZ / 2 - y) / SZ * charHv);
      }
    }
  }
  return out;
}

function charColor(idx, neutral){
  if (neutral) return [0.42, 0.80, 0.96];
  var p = PAL[idx % 8];
  var ar = accentCol[0] / 255, ag = accentCol[1] / 255, ab = accentCol[2] / 255;
  return [
    Math.min(1.10, p[0] * 0.78 + ar * 0.20),
    Math.min(1.10, p[1] * 0.78 + ag * 0.20),
    Math.min(1.10, p[2] * 0.78 + ab * 0.20)
  ];
}

function buildGlyphData(text, line, neutral){
  var chars = Array.from(String(text || "♪"));
  if (chars.length > 48) chars = chars.slice(0, 48);
  var n = chars.length;
  if (!n) return null;

  var portrait = W < H;
  var perRowMax = portrait ? 5 : 8;
  var charH = portrait ? 1.12 : 1.55;
  var rows = [], i, j;
  if (n <= perRowMax){
    rows.push(chars);
  } else {
    var rc = Math.ceil(n / perRowMax);
    var per = Math.ceil(n / rc);
    for (i = 0; i < n; i += per) rows.push(chars.slice(i, i + per));
  }
  var rowCount = rows.length;
  var pitch = charH * 1.02;
  var widest = 0;
  for (i = 0; i < rowCount; i++) widest = Math.max(widest, rows[i].length);
  var maxW = portrait ? 7.2 : 11.2;
  if (widest * pitch > maxW){
    var sc = maxW / (widest * pitch);
    charH *= sc;
    pitch *= sc;
  }
  var rowGap = charH * 1.14;
  var baseY = portrait ? 3.85 : 4.12;
  var yaw = 0.17, ca = Math.cos(yaw), sa = Math.sin(yaw);
  var times = line ? lineTimes(line) : null;

  var pos = [], size = [], col = [], ctime = [], seed = [], spin = [], dir = [];
  var charInfo = [];
  var gi = 0;
  var cell = charH / 16 * 0.98;

  for (var r = 0; r < rowCount; r++){
    var rowChars = rows[r];
    var startX = -(rowChars.length - 1) * pitch * 0.5;
    var rowY = baseY + (rowCount - 1) * 0.5 * rowGap - r * rowGap;
    for (var c = 0; c < rowChars.length; c++){
      var ch = rowChars[c];
      var ct;
      if (neutral) ct = -1000;
      else if (times && times[gi] != null) ct = times[gi];
      else ct = line ? line.t + (line.dur > 0 ? line.dur : 3.2) * 0.7 * gi / Math.max(1, n) : -1000;

      var cx = startX + c * pitch;
      charInfo.push({
        x: cx * ca,
        y: rowY,
        z: -cx * sa,
        t: ct,
        c: charColor(gi, neutral)
      });

      var pts = sampleGlyph(ch, charH);
      if (pts && pts.length >= 4){
        var baseCol = charColor(gi, neutral);
        for (var p = 0; p < pts.length; p += 2){
          var lx = pts[p], ly = pts[p + 1];
          for (var layer = 0; layer < 2; layer++){
            var dz = (layer === 0 ? 1 : -1) * charH * 0.085;
            var px = cx + lx;
            var py = rowY + ly;
            var rx = px * ca + dz * sa;
            var rz = -px * sa + dz * ca;
            var sd = Math.random();
            pos.push(
              rx + (Math.random() - 0.5) * cell * 0.10,
              py + (Math.random() - 0.5) * cell * 0.10,
              rz + (Math.random() - 0.5) * cell * 0.08
            );
            var bs = cell * (0.86 + Math.random() * 0.16) * (layer === 0 ? 1 : 0.94);
            size.push(bs, bs, cell * 1.55);
            var mult = layer === 0 ? 1.0 : 0.40;
            var jt = 0.86 + Math.random() * 0.22;
            col.push(
              Math.min(1.6, baseCol[0] * mult * jt),
              Math.min(1.6, baseCol[1] * mult * jt),
              Math.min(1.6, baseCol[2] * mult * jt)
            );
            ctime.push(ct + Math.random() * 0.06);
            seed.push(sd);
            spin.push((Math.random() - 0.5) * 4.5);
            var dx = Math.random() - 0.5;
            var dy = Math.random() * 0.8 + 0.1;
            var dz2 = Math.random() - 0.5;
            var dl = Math.sqrt(dx * dx + dy * dy + dz2 * dz2) || 1;
            dir.push(dx / dl, dy / dl, dz2 / dl);
          }
        }
      }
      gi++;
    }
  }

  var count = ctime.length;
  if (count < 1) return null;
  var stride = Math.max(1, Math.ceil(count / 14000));
  if (stride > 1){
    var pick = [];
    for (i = 0; i < count; i += stride) pick.push(i);
    var np = [], ns = [], nc = [], nct = [], nse = [], nsp = [], nd = [];
    for (i = 0; i < pick.length; i++){
      j = pick[i];
      np.push(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]);
      ns.push(size[j * 3], size[j * 3 + 1], size[j * 3 + 2]);
      nc.push(col[j * 3], col[j * 3 + 1], col[j * 3 + 2]);
      nct.push(ctime[j]);
      nse.push(seed[j]);
      nsp.push(spin[j]);
      nd.push(dir[j * 3], dir[j * 3 + 1], dir[j * 3 + 2]);
    }
    pos = np; size = ns; col = nc; ctime = nct; seed = nse; spin = nsp; dir = nd;
    count = pick.length;
  }

  return {
    count: count,
    pos: new Float32Array(pos),
    size: new Float32Array(size),
    color: new Float32Array(col),
    ctime: new Float32Array(ctime),
    seed: new Float32Array(seed),
    spin: new Float32Array(spin),
    dir: new Float32Array(dir),
    chars: charInfo
  };
}

function spawnEntry(text, line, neutral, now){
  var data = null;
  try { data = buildGlyphData(text, line, neutral); } catch(e){ fail("glyph", e); }
  if (!data){
    if (!neutral){
      try { data = buildGlyphData("♪", null, true); neutral = true; } catch(e){}
    }
  }
  if (!data || data.count < 1) return;

  var geo = new THREE.BoxGeometry(1, 1, 1);
  geo.setAttribute("aPos", new THREE.InstancedBufferAttribute(data.pos, 3));
  geo.setAttribute("aSize", new THREE.InstancedBufferAttribute(data.size, 3));
  geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(data.color, 3));
  geo.setAttribute("aCharTime", new THREE.InstancedBufferAttribute(data.ctime, 1));
  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(data.seed, 1));
  geo.setAttribute("aSpin", new THREE.InstancedBufferAttribute(data.spin, 1));
  geo.setAttribute("aDir", new THREE.InstancedBufferAttribute(data.dir, 3));

  var uni = {
    uTime: { value: S.t },
    uAnim: { value: now * 0.001 },
    uOut: { value: 0 },
    uForce: { value: 0 },
    uFlash: { value: 0 },
    uOpacity: { value: 1 }
  };
  var mat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: TEXT_VS,
    fragmentShader: TEXT_FS,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide
  });
  var mesh = new THREE.InstancedMesh(geo, mat, data.count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);

  var smat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: TEXT_VS,
    fragmentShader: SHADOW_FS,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide
  });
  var shadowMesh = new THREE.InstancedMesh(geo, smat, data.count);
  shadowMesh.frustumCulled = false;
  shadowMesh.renderOrder = 4;
  shadowMesh.position.set(0.24, -0.28, -0.9);
  shadowMesh.scale.set(1.02, 1.02, 1.0);
  scene.add(shadowMesh);

  var guni = {
    uTime: { value: S.t },
    uOut: { value: 0 },
    uShow: { value: neutral ? 0 : 1 },
    uOpacity: { value: 0.80 }
  };
  var gmat = new THREE.ShaderMaterial({
    uniforms: guni,
    vertexShader: GHOST_VS,
    fragmentShader: GHOST_FS,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide
  });
  var ghost = new THREE.InstancedMesh(geo, gmat, data.count);
  ghost.frustumCulled = false;
  ghost.renderOrder = 6;
  scene.add(ghost);

  var lastLit = [];
  for (var i = 0; i < data.chars.length; i++){
    lastLit.push(neutral || (S.t >= data.chars[i].t - 0.02));
  }

  var entry = {
    mesh: mesh,
    ghost: ghost,
    shadow: shadowMesh,
    geo: geo,
    mat: mat,
    gmat: gmat,
    smat: smat,
    uni: uni,
    guni: guni,
    data: data,
    charsInfo: data.chars,
    lastLit: lastLit,
    line: line || null,
    neutral: !!neutral,
    state: "in",
    born: now,
    outStart: 0,
    phase: Math.random() * 6.28
  };

  if (activeEntry) retireEntry(activeEntry, now);
  activeEntry = entry;
  try { spawnLineFlash(entry); } catch(e){}
}

function spawnLineFlash(e){
  if (!e || !e.charsInfo || !e.charsInfo.length) return;
  var mid = e.charsInfo[Math.floor(e.charsInfo.length / 2)];
  if (!mid) return;
  var col = mid.c || [0.4, 0.95, 1.0];
  spawnBurstAt(
    mid.x, mid.y, mid.z + 0.6,
    RM ? 14 : 34, 1.0, col,
    0.06, 1.6
  );
  for (var i = 0; i < e.charsInfo.length; i += 3){
    var ci = e.charsInfo[i];
    if (!ci) continue;
    spawnBurstAt(ci.x, ci.y, ci.z + 0.5, RM ? 2 : 5, 0.55, ci.c, 0.05, 0.9);
  }
}

function retireEntry(e, now){
  if (!e || e.state === "out") return;
  e.state = "out";
  e.outStart = now;
  e.uni.uForce.value = 1;
  e.guni.uShow.value = 0;
  if (activeEntry === e) activeEntry = null;
  dyingEntries.push(e);
  if (e.data && e.data.chars && e.data.chars.length){
    var mid = e.data.chars[Math.floor(e.data.chars.length / 2)];
    if (mid){
      var col = mid.c || [1.0, 0.3, 0.6];
      try { spawnBurstAt(mid.x, mid.y, mid.z, RM ? 16 : 60, 1.3, col, 0.055, 1.3); } catch(err){}
    }
  }
}

function disposeEntry(e){
  if (!e) return;
  try {
    if (e.mesh && e.mesh.parent) e.mesh.parent.remove(e.mesh);
    if (e.ghost && e.ghost.parent) e.ghost.parent.remove(e.ghost);
    if (e.shadow && e.shadow.parent) e.shadow.parent.remove(e.shadow);
    if (e.geo) e.geo.dispose();
    if (e.mat) e.mat.dispose();
    if (e.gmat) e.gmat.dispose();
    if (e.smat) e.smat.dispose();
  } catch(err){}
}

function sceneOnInit(){
  lastWhipIdx = -999;
}

/* ---------- 17) 每句切换 ---------- */
function syncText(now){
  if (!sceneReady || !initReceived) return;
  var key = initSeq + "|" + S.idx + "|" + S.lines.length + "|" + layoutStamp;
  if (key === activeKey) return;
  activeKey = key;

  var line = (S.idx >= 0 && S.lines[S.idx]) ? S.lines[S.idx] : null;
  var text = "", neutral = false;

  if (S.lines.length === 0){
    text = "♪";
    neutral = true;
  } else if (line && line.text){
    text = line.text;
  }

  if (activeEntry) retireEntry(activeEntry, now);

  if (text){
    spawnEntry(text, line, neutral, now);
  }

  if (S.lines.length > 0 && S.idx !== lastWhipIdx && S.idx >= 0){
    lastWhipIdx = S.idx;
    if (!RM){
      whip.t0 = now;
      whip.dir *= -1;
      flash = Math.max(flash, 0.7);
      cityShock = Math.max(cityShock, 0.9);
    }
  }
  if (S.lines.length === 0) lastWhipIdx = -999;
}

/* ---------- 18) 粒子池（16-Bit 方块爆炸） ---------- */
var PMAX = 2600;
var pMesh = null, pDummy = null;
var pPX = null, pPY = null, pPZ = null, pVX = null, pVY = null, pVZ = null;
var pRX = null, pRY = null, pRZ = null, pSX = null, pSY = null, pSZ = null;
var pLife = null, pSize = null, pActive = null;
var pCursor = 0, pColorDirty = false;
var pColorTmp = null;
var ambientTimer = 0;

function buildParticles(){
  var geo = new THREE.BoxGeometry(1, 1, 1);
  var mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  pMesh = new THREE.InstancedMesh(geo, mat, PMAX);
  pMesh.frustumCulled = false;
  pMesh.renderOrder = 2;
  pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pDummy = new THREE.Object3D();
  pColorTmp = new THREE.Color();

  pPX = new Float32Array(PMAX); pPY = new Float32Array(PMAX); pPZ = new Float32Array(PMAX);
  pVX = new Float32Array(PMAX); pVY = new Float32Array(PMAX); pVZ = new Float32Array(PMAX);
  pRX = new Float32Array(PMAX); pRY = new Float32Array(PMAX); pRZ = new Float32Array(PMAX);
  pSX = new Float32Array(PMAX); pSY = new Float32Array(PMAX); pSZ = new Float32Array(PMAX);
  pLife = new Float32Array(PMAX); pSize = new Float32Array(PMAX);
  pActive = new Uint8Array(PMAX);

  pDummy.position.set(0, -999, 0);
  pDummy.rotation.set(0, 0, 0);
  pDummy.scale.set(0.0001, 0.0001, 0.0001);
  pDummy.updateMatrix();
  for (var i = 0; i < PMAX; i++){
    pMesh.setMatrixAt(i, pDummy.matrix);
    pColorTmp.setRGB(0.1, 0.1, 0.2);
    pMesh.setColorAt(i, pColorTmp);
  }
  pMesh.instanceMatrix.needsUpdate = true;
  if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
  scene.add(pMesh);
}

function spawnParticle(x, y, z, vx, vy, vz, sz, life, col){
  var i = pCursor;
  pCursor = (pCursor + 1) % PMAX;
  pPX[i] = x; pPY[i] = y; pPZ[i] = z;
  pVX[i] = vx; pVY[i] = vy; pVZ[i] = vz;
  pRX[i] = Math.random() * 6.28;
  pRY[i] = Math.random() * 6.28;
  pRZ[i] = Math.random() * 6.28;
  pSX[i] = (Math.random() - 0.5) * 12;
  pSY[i] = (Math.random() - 0.5) * 12;
  pSZ[i] = (Math.random() - 0.5) * 12;
  pLife[i] = life;
  pSize[i] = sz;
  pActive[i] = 1;
  pColorTmp.setRGB(col[0], col[1], col[2]);
  pMesh.setColorAt(i, pColorTmp);
  pColorDirty = true;
}

function burstFromCity(n, power){
  if (!rooftops.length) return;
  n = Math.min(900, Math.round(n));
  for (var i = 0; i < n; i++){
    var r = rooftops[(Math.random() * rooftops.length) | 0];
    if (!r) continue;
    var col = neonColor();
    spawnParticle(
      r.x + (Math.random() - 0.5) * 2.0,
      r.y + Math.random() * 0.8,
      r.z + (Math.random() - 0.5) * 2.0,
      (Math.random() - 0.5) * 6.0,
      4.0 + Math.random() * 12.0 * (0.4 + power),
      (Math.random() - 0.5) * 6.0,
      0.05 + Math.random() * 0.13,
      0.9 + Math.random() * 1.9,
      col
    );
  }
}

function spawnBurstAt(x, y, z, n, spread, col, sz, life){
  n = Math.min(260, Math.round(n));
  for (var i = 0; i < n; i++){
    var a = Math.random() * 6.2831853;
    var r = Math.random() * spread;
    spawnParticle(
      x + (Math.random() - 0.5) * 0.4,
      y + (Math.random() - 0.5) * 0.4,
      z + (Math.random() - 0.5) * 0.3,
      Math.cos(a) * r * 3.2,
      Math.random() * 3.5 * spread + 0.5,
      Math.sin(a) * r * 3.2,
      sz * (0.6 + Math.random() * 0.9),
      life * (0.5 + Math.random() * 0.9),
      col
    );
  }
}

function spawnSparks(x, y, z, n, col){
  n = Math.min(16, n);
  for (var i = 0; i < n; i++){
    var a = Math.random() * 6.2831853;
    spawnParticle(
      x + (Math.random() - 0.5) * 0.35,
      y + (Math.random() - 0.5) * 0.35,
      z + 0.15,
      Math.cos(a) * (0.8 + Math.random() * 2.2),
      0.6 + Math.random() * 3.0,
      Math.sin(a) * (0.8 + Math.random() * 2.2),
      0.05 + Math.random() * 0.09,
      0.5 + Math.random() * 0.8,
      col
    );
  }
}

function updateParticles(dt){
  if (!pMesh) return;
  var any = false;
  for (var i = 0; i < PMAX; i++){
    if (!pActive[i]) continue;
    any = true;
    pLife[i] -= dt;
    if (pLife[i] <= 0){
      pActive[i] = 0;
      pDummy.position.set(0, -999, 0);
      pDummy.scale.set(0.0001, 0.0001, 0.0001);
      pDummy.rotation.set(0, 0, 0);
      pDummy.updateMatrix();
      pMesh.setMatrixAt(i, pDummy.matrix);
      continue;
    }
    pVY[i] -= 26.0 * dt;
    pPX[i] += pVX[i] * dt;
    pPY[i] += pVY[i] * dt;
    pPZ[i] += pVZ[i] * dt;
    pRX[i] += pSX[i] * dt;
    pRY[i] += pSY[i] * dt;
    pRZ[i] += pSZ[i] * dt;
    if (pPY[i] < 0.07){
      pPY[i] = 0.07;
      pVY[i] = Math.abs(pVY[i]) * 0.30;
      pVX[i] *= 0.72;
      pVZ[i] *= 0.72;
      pSX[i] *= 0.7;
      pSY[i] *= 0.7;
      pSZ[i] *= 0.7;
    }
    var sc = pSize[i] * Math.min(1, pLife[i] * 2.2);
    pDummy.position.set(pPX[i], pPY[i], pPZ[i]);
    pDummy.rotation.set(pRX[i], pRY[i], pRZ[i]);
    pDummy.scale.set(sc, sc, sc);
    pDummy.updateMatrix();
    pMesh.setMatrixAt(i, pDummy.matrix);
  }
  if (any) pMesh.instanceMatrix.needsUpdate = true;
  if (pColorDirty && pMesh.instanceColor){
    pMesh.instanceColor.needsUpdate = true;
    pColorDirty = false;
  }

  ambientTimer -= dt;
  if (ambientTimer <= 0){
    ambientTimer = 0.18 + Math.random() * 0.35;
    var col = neonColor();
    spawnParticle(
      (Math.random() < 0.5 ? -1 : 1) * rand(5.0, 13.0),
      rand(1.0, 9.0),
      rand(-8.0, 6.0),
      rand(-0.3, 0.3), rand(0.2, 0.9), rand(-0.2, 0.3),
      rand(0.03, 0.09), rand(1.2, 2.8), col
    );
  }
}

/* ---------- 19) 后处理（CRT + 泛光） ---------- */
function initPost(){
  var dpr = renderer.getPixelRatio();
  var w = Math.max(2, Math.round(W * dpr));
  var h = Math.max(2, Math.round(H * dpr));
  postW = Math.max(2, Math.round(w * 0.30));
  postH = Math.max(2, Math.round(h * 0.30));

  rtScene = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false
  });
  rtBright = new THREE.WebGLRenderTarget(postW, postH, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false
  });
  rtBlur = new THREE.WebGLRenderTarget(postW, postH, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false
  });

  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  postScene = new THREE.Scene();
  postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  postQuad.frustumCulled = false;
  postScene.add(postQuad);

  brightMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uThreshold: { value: 0.62 } },
    vertexShader: QUAD_VS, fragmentShader: BRIGHT_FS,
    depthTest: false, depthWrite: false
  });
  blurMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1 / postW, 0) } },
    vertexShader: QUAD_VS, fragmentShader: BLUR_FS,
    depthTest: false, depthWrite: false
  });
  finalMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: null },
      tBloom: { value: null },
      uRes: { value: new THREE.Vector2(w, h) },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uRM: { value: RM ? 1 : 0 }
    },
    vertexShader: QUAD_VS, fragmentShader: FINAL_FS,
    depthTest: false, depthWrite: false
  });
  postOK = true;
}

function resizePost(){
  if (!postOK || !renderer || !rtScene) return;
  var dpr = renderer.getPixelRatio();
  var w = Math.max(2, Math.round(W * dpr));
  var h = Math.max(2, Math.round(H * dpr));
  postW = Math.max(2, Math.round(w * 0.30));
  postH = Math.max(2, Math.round(h * 0.30));
  rtScene.setSize(w, h);
  rtBright.setSize(postW, postH);
  rtBlur.setSize(postW, postH);
  if (finalMat){
    finalMat.uniforms.uRes.value.set(w, h);
  }
}

function renderPost(sec){
  var dpr = renderer.getPixelRatio();
  postQuad.material = brightMat;
  brightMat.uniforms.tDiffuse.value = rtScene.texture;
  renderer.setRenderTarget(rtBright);
  renderer.render(postScene, postCam);

  postQuad.material = blurMat;
  blurMat.uniforms.tDiffuse.value = rtBright.texture;
  blurMat.uniforms.uDir.value.set(1 / postW, 0);
  renderer.setRenderTarget(rtBlur);
  renderer.render(postScene, postCam);

  blurMat.uniforms.tDiffuse.value = rtBlur.texture;
  blurMat.uniforms.uDir.value.set(0, 1 / postH);
  renderer.setRenderTarget(rtBright);
  renderer.render(postScene, postCam);

  postQuad.material = finalMat;
  finalMat.uniforms.tScene.value = rtScene.texture;
  finalMat.uniforms.tBloom.value = rtBright.texture;
  finalMat.uniforms.uTime.value = sec;
  finalMat.uniforms.uFlash.value = flash;
  finalMat.uniforms.uRM.value = RM ? 1 : 0;
  renderer.setRenderTarget(null);
  renderer.render(postScene, postCam);
}

/* ---------- 20) 每帧 ---------- */
function updateEq(sec){
  var d = pDummy || new THREE.Object3D();
  for (var b = 0; b < eqBanks.length; b++){
    var bank = eqBanks[b];
    var cols = bank.cols, rows = bank.rows, mesh = bank.mesh;
    for (var c = 0; c < cols; c++){
      var f = c / (cols - 1);
      var src = f < 0.34 ? AUD.bass : (f < 0.67 ? AUD.mid : AUD.treble);
      var wave = 0.5 + 0.5 * Math.sin(sec * 3.0 + c * 0.64 + b * 1.7);
      var lv = 0.16 + src * 0.92 + wave * 0.14 * (0.3 + src) +
               beatPulse * 0.30 * Math.exp(-Math.abs(f - 0.5) * 2.2);
      var activeRows = Math.max(2, Math.round(clamp01(lv) * rows));
      for (var r = 0; r < rows; r++){
        var idx = c * rows + r;
        var vis = (r < activeRows) ? 1 : 0.0001;
        var wob = 1 + 0.06 * Math.sin(sec * 7.0 + c * 1.3 + r * 0.7);
        d.position.set(bank.x + (c - (cols - 1) / 2) * bank.gap, bank.baseY + r * bank.step, bank.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(bank.size * 0.94, bank.step * 0.86 * vis * wob, bank.size * 0.94);
        d.updateMatrix();
        mesh.setMatrixAt(idx, d.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

function updateEntries(now, sec){
  if (activeEntry){
    var e = activeEntry;
    e.uni.uTime.value = S.t;
    e.uni.uAnim.value = sec;
    e.uni.uFlash.value = flash;
    e.guni.uTime.value = S.t;
    if (e.guni.uOut) e.guni.uOut.value = 0;
    if (!e.neutral) checkSparks(e);
  }
  for (var i = dyingEntries.length - 1; i >= 0; i--){
    var de = dyingEntries[i];
    if (!de) { dyingEntries.splice(i, 1); continue; }
    var age = (now - de.outStart) / 1000;
    de.uni.uTime.value = S.t;
    de.uni.uAnim.value = sec;
    de.uni.uFlash.value = flash;
    de.uni.uOut.value = Math.min(2.0, age);
    de.uni.uOpacity.value = age > 1.15 ? Math.max(0, 1 - (age - 1.15) / 0.7) : 1;
    de.guni.uOut.value = age;
    if (age > 2.0){
      disposeEntry(de);
      dyingEntries.splice(i, 1);
    }
  }
}

function checkSparks(e){
  var ci = e.charsInfo;
  if (!ci) return;
  for (var i = 0; i < ci.length; i++){
    var c = ci[i];
    if (!c) continue;
    var t = c.t;
    if (!e.lastLit[i]){
      if (S.t >= t - 0.02){
        e.lastLit[i] = true;
        if (S.t - t < 0.9){
          try { spawnSparks(c.x, c.y, c.z, RM ? 2 : 7, c.c || [0.4, 0.95, 1.0]); } catch(err){}
        }
      }
    }
  }
}

function renderScene(dt, now){
  if (!sceneReady || !renderer || !scene || !camera) return;
  var sec = now * 0.001;

  var k = Math.min(1, dt * 5.0);
  AUD.level += (TGT.level - AUD.level) * k;
  AUD.bass += (TGT.bass - AUD.bass) * k;
  AUD.mid += (TGT.mid - AUD.mid) * k;
  AUD.treble += (TGT.treble - AUD.treble) * k;
  flash = Math.max(0, flash - dt * 2.6);
  beatPulse = Math.max(0, beatPulse - dt * 3.6);
  cityShock = Math.max(0, cityShock - dt * 2.0);

  /* 相机：45° 斜俯视 + 逐句广角俯冲 + 手持微呼吸 */
  var portrait = (W / Math.max(1, H)) < 0.95;
  var whipP = clamp((now - whip.t0) / whip.dur, 0, 1);
  var env = RM ? 0 : Math.sin(Math.pow(whipP, 0.72) * Math.PI);
  var breath = (RM ? 0.35 : 1) * (Math.sin(sec * 1.7) * 0.05 + Math.sin(sec * 4.3 + 1.2) * 0.024);
  var shake = (window.__liziShake === false) ? 0 : (beatPulse * 0.055 + flash * 0.04) * (RM ? 0.25 : 1);

  var cx = (portrait ? 3.0 : 7.1) + mouseNX * (portrait ? 0.4 : 0.9) + breath - env * 3.4 * whip.dir;
  var cy = (portrait ? 8.8 : 7.4) + Math.sin(sec * 0.6) * 0.12 - mouseNY * 0.3 + breath * 0.5 - env * 1.9;
  var cz = (portrait ? 19.5 : 15.6) + mouseNY * 0.4 - env * 7.4 - beatPulse * 0.25;

  camera.position.set(
    cx + Math.sin(sec * 31.0) * shake,
    cy + Math.sin(sec * 37.0 + 1.1) * shake * 0.8,
    cz
  );
  camera.up.set(0, 1, 0);
  camera.lookAt(
    (portrait ? 0.2 : 0.3) + mouseNX * (portrait ? 0.5 : 1.0),
    (portrait ? 4.1 : 4.0) + mouseNY * 0.24 - env * 0.35,
    -1.4
  );
  var roll = env * 0.075 * whip.dir + Math.sin(sec * 0.9) * 0.006;
  camera.rotateZ(roll + mouseNX * 0.012);
  camera.fov = (portrait ? 46 : 42) + env * 17;
  camera.updateProjectionMatrix();

  /* 场景动态 */
  if (cityGroup){
    cityGroup.position.y = cityShock * 0.16;
    cityGroup.rotation.y = Math.sin(sec * 0.08) * 0.004;
  }
  if (groundMat){
    groundMat.uniforms.uTime.value = sec;
    groundMat.uniforms.uFlash.value = flash;
  }
  if (screenMat){
    screenMat.uniforms.uTime.value = sec;
  }
  if (starField){
    starField.rotation.y = sec * 0.01;
    starField.material.opacity = 0.62 + AUD.treble * 0.3;
  }
  for (var gi = 0; gi < glowSprites.length; gi++){
    var spr = glowSprites[gi];
    var bs = spr.userData.base || 10;
    spr.scale.set(bs * (1 + AUD.bass * 0.10 + flash * 0.08), bs * (1 + AUD.bass * 0.10 + flash * 0.08), 1);
    spr.material.opacity = (0.28 + AUD.level * 0.35) * (1 - RM * 0.2);
  }
  for (var fi = 0; fi < fgCubes.length; fi++){
    var fc = fgCubes[fi];
    var m = fc.mesh;
    m.position.set(
      fc.x + Math.sin(sec * 0.32 + fc.phase * 1.7) * 0.45,
      fc.y + Math.sin(sec * 0.54 + fc.phase) * 0.42,
      fc.z
    );
    m.rotation.x = sec * fc.spin + fc.phase;
    m.rotation.y = sec * fc.spin * 0.8 + fc.phase * 2.0;
    m.rotation.z = sec * fc.spin * 0.6;
  }

  updateEq(sec);
  updateEntries(now, sec);
  updateParticles(dt);

  if (postOK && rtScene){
    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderPost(sec);
  } else {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }
}

})();
