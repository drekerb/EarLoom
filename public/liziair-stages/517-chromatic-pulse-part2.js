
"use strict";

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '失焦记忆',
  items: [
    { key: 'shake', label: '震动', type: 'switch', def: true }
  ]
};
addEventListener('message', function (e) {
  var d = e.data;
  if (!d || d.__c100 !== 1 || d.type !== 'setting' || !d.payload) return;
  if (d.payload.key === 'shake') window.__liziShake = d.payload.value !== false;
});

/* =========================================================
   517 · 失焦记忆 / Chromatic Pulse
   3D 纵深穿梭 + RGB 色差景深的情绪独白
   ========================================================= */

/* ---------- 1) 状态 / 自检口（最外层、无条件） ---------- */
var S = {
  lines: [], idx: -1, t: 0, playing: true,
  frames: 0, js: 0, err: "", accent: [150, 165, 255],
  song: { id: "", name: "", artists: "" }, duration: 0,
  bass: 0, mid: 0, treble: 0, level: 0, bpm: 0
};
var RM = false;
try { RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { RM = false; }

window.__stage = function () {
  var i = S.idx;
  var ln = (i >= 0 && S.lines && S.lines[i]) ? S.lines[i] : null;
  return {
    lines: (S.lines && S.lines.length) ? S.lines.length : 0,
    idx: (typeof i === "number" && isFinite(i)) ? i : -1,
    t: (typeof S.t === "number" && isFinite(S.t)) ? S.t : 0,
    playing: !!S.playing,
    frames: S.frames | 0,
    js: Math.round(S.js * 100) / 100,
    err: S.err || "",
    text: (ln && ln.text != null) ? String(ln.text) : "",
    gl: true,
    rm: RM
  };
};

/* ---------- 2) ready：首帧无条件发一次 ---------- */
var readySent = false;
function sendReady() {
  if (readySent) return;
  readySent = true;
  try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) { /* 顶层打开时 parent === self，忽略 */ }
  setTimeout(bootGL, 60);
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- 3) 错误限流 ---------- */
var errAt = 0;
function reportErr(e, tag) {
  var msg = String((e && e.message) || e || "error");
  S.err = msg;
  var now = Date.now();
  if (now - errAt > 1000) {
    errAt = now;
    try { console.error("[517]", tag || "", e); } catch (e2) {}
    try { parent.postMessage({ __c100: 1, type: "error", payload: { msg: msg } }, "*"); } catch (e3) {}
  }
}

/* ---------- 4) DOM ---------- */
var cv = document.getElementById("gl");
var elSong = document.getElementById("songName");
var elArtist = document.getElementById("artist");
var elTc = document.getElementById("tcVal");
var elEmpty = document.getElementById("empty");
var elFallback = document.getElementById("fallback");
var elFbPrev = elFallback ? elFallback.querySelector(".prev") : null;
var elFbCur = elFallback ? elFallback.querySelector(".cur") : null;

var W = 1440, H = 900, DPR = 1;
function readSize() {
  W = window.innerWidth || 1440;
  H = window.innerHeight || 900;
  if (!isFinite(W) || W <= 0) W = 1440;
  if (!isFinite(H) || H <= 0) H = 900;
  DPR = Math.min(2, window.devicePixelRatio || 1);
}
readSize();

/* ---------- 5) 颜色工具 ---------- */
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function rgbCss(c, a) {
  var r = clamp(Math.round(c[0]), 0, 255),
      g = clamp(Math.round(c[1]), 0, 255),
      b = clamp(Math.round(c[2]), 0, 255);
  return "rgba(" + r + "," + g + "," + b + "," + (a == null ? 1 : a) + ")";
}
function accentRGB(a) {
  try {
    if (Array.isArray(a) && a.length >= 3) {
      var r = Number(a[0]), g = Number(a[1]), b = Number(a[2]);
      if (isFinite(r) && isFinite(g) && isFinite(b) && !(r === 0 && g === 0 && b === 0)) {
        return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
      }
    }
  } catch (e) {}
  return [150, 165, 255];
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  var h = 0, s = 0, l = (mx + mn) / 2;
  if (d > 1e-6) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslRgb(h, s, l) {
  h = ((h % 1) + 1) % 1;
  if (s <= 0) { var v0 = Math.round(l * 255); return [v0, v0, v0]; }
  var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  var p = 2 * l - q;
  function hue2(t) {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }
  return [Math.round(hue2(h + 1 / 3) * 255), Math.round(hue2(h) * 255), Math.round(hue2(h - 1 / 3) * 255)];
}
var PAL = { c1: [88, 106, 186], c2: [7, 8, 16], c3: [190, 150, 255] };
function applyAccent(a) {
  S.accent = accentRGB(a);
  var hsl = rgbToHsl(S.accent[0], S.accent[1], S.accent[2]);
  var h = hsl[0], s = clamp(hsl[1] * 1.25, 0.5, 1);
  PAL.c1 = hslRgb(h, clamp(s, 0.5, 1), clamp(hsl[2] * 0.78, 0.34, 0.52));
  PAL.c2 = hslRgb(h - 45 / 360, 0.62, 0.022);
  PAL.c3 = hslRgb(h + 35 / 360, clamp(s * 1.15, 0.55, 1), 0.63);
  try {
    document.documentElement.style.setProperty("--accent", rgbCss(PAL.c3, 1));
    document.documentElement.style.setProperty("--accent-soft", rgbCss(PAL.c3, 0.6));
  } catch (e) {}
  if (GL && GL.ready) syncPaletteUniforms();
}

/* ---------- 6) 歌词解析 ---------- */
function clampFinite(v, dflt) {
  var n = Number(v);
  return isFinite(n) ? n : dflt;
}
function charTimesOf(line) {
  var arr = Array.from(line.text || "");
  var n = arr.length, out = new Array(n), i;
  var cs = line.chars;
  if (cs && cs.length) {
    var first = cs[0];
    var fT = first ? Number(first.t) : NaN;
    var rel = isFinite(fT) && fT < line.t - 0.08;
    for (i = 0; i < n; i++) {
      var j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
      var rec = cs[j];
      var ct = (rec && isFinite(Number(rec.t))) ? Number(rec.t) : NaN;
      out[i] = isFinite(ct) ? (rel ? line.t + ct : ct) : null;
    }
    return out;
  }
  var d = line.dur > 0 ? line.dur : Math.max(1.2, Math.min(6.5, n * 0.24));
  for (i = 0; i < n; i++) out[i] = line.t + d * 0.88 * i / Math.max(1, n);
  return out;
}
function parseLines(raw) {
  var out = [];
  try {
    if (!Array.isArray(raw)) return out;
    for (var i = 0; i < raw.length; i++) {
      var l = raw[i];
      if (!l || typeof l !== "object") continue;
      var text = (l.text == null) ? "" : String(l.text);
      if (!text.trim()) continue;
      var t = clampFinite(l.t, 0);
      var dur = clampFinite(l.dur, 0);
      if (dur < 0) dur = 0;
      var line = {
        t: t, dur: dur, text: text,
        chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null,
        times: null, charsText: null
      };
      line.charsText = Array.from(text);
      line.times = charTimesOf(line);
      out.push(line);
    }
    out.sort(function (a, b) { return a.t - b.t; });
  } catch (e) { reportErr(e, "parseLines"); }
  return out;
}
function idxAt(t) {
  var a = S.lines;
  if (!a || !a.length) return -1;
  var lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi) {
    var m = (lo + hi) >> 1;
    var mt = a[m] && isFinite(a[m].t) ? a[m].t : 0;
    if (mt <= t + 0.02) { best = m; lo = m + 1; } else { hi = m - 1; }
  }
  return best;
}

/* ---------- 7) 空状态 / HUD ---------- */
function showEmpty(on) {
  if (!elEmpty) return;
  if (on) elEmpty.classList.add("on");
  else elEmpty.classList.remove("on");
}
function updateMeta() {
  var nm = (S.song && S.song.name) ? String(S.song.name).trim() : "";
  var ar = (S.song && S.song.artists) ? String(S.song.artists).trim() : "";
  if (elSong) elSong.textContent = nm || "未命名记忆";
  if (elArtist) elArtist.textContent = ar || "unknown";
}
var tcLast = -1;
function updateTC() {
  var key = Math.floor(S.t * 8);
  if (key === tcLast) return;
  tcLast = key;
  var v = Math.max(0, Math.floor(S.t));
  var mm = Math.floor(v / 60), ss = v % 60;
  var ff = Math.floor((S.t - Math.floor(S.t)) * 24);
  if (ff > 23) ff = 23;
  function p2(n) { return n < 10 ? "0" + n : "" + n; }
  if (elTc) elTc.textContent = p2(mm) + ":" + p2(ss) + ":" + p2(ff);
}
var metaLastKey = "";
function refreshHud() {
  var key = (S.song.name || "") + "|" + (S.song.artists || "");
  if (key !== metaLastKey) { metaLastKey = key; updateMeta(); }
}

/* ---------- 8) 消息 ---------- */
function postToParent(msg) {
  try { parent.postMessage(msg, "*"); } catch (e) {}
}
var lastActivity = 0;
function pokeActivity() {
  var now = performance.now();
  if (now - lastActivity < 260) return;
  lastActivity = now;
  postToParent({ __c100: 1, type: "activity" });
}
window.addEventListener("mousemove", function (e) {
  try {
    var sx = (e.clientX / (W || 1) - 0.5) * 2;
    var sy = (e.clientY / (H || 1) - 0.5) * 2;
    PAR.mxT = clamp(sx, -1, 1);
    PAR.myT = clamp(sy, -1, 1);
  } catch (er) {}
  pokeActivity();
}, { passive: true });
window.addEventListener("pointerdown", pokeActivity, { passive: true });
window.addEventListener("keydown", function (e) {
  try {
    if (e.code === "Space" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      postToParent({ __c100: 1, type: "key", payload: { key: "Space" } });
      PAR.spaceAt = performance.now();
    }
  } catch (er) {}
  pokeActivity();
}, false);

/* 鼠标 / 节拍 状态 */
var PAR = {
  mx: 0, my: 0, mxT: 0, myT: 0,
  bass: 0, mid: 0, treble: 0, level: 0,
  pulse: 0, chroma: 0, beatFlash: 0, spaceAt: -1e9,
  liveAt: 0
};

window.addEventListener("message", function (ev) {
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init") {
      var song = p.song || {};
      var oldId = S.song ? String(S.song.id) : "";
      var oldName = S.song ? String(S.song.name) : "";
      S.song = {
        id: (song.id == null ? "" : String(song.id)),
        name: (song.name == null ? "" : String(song.name)),
        artists: (Array.isArray(song.artists) ? song.artists.join(" / ") : (song.artists == null ? "" : String(song.artists)))
      };
      var isNewSong = !S.didInit || oldId !== S.song.id || oldName !== S.song.name;
      if (isNewSong) {
        S.t = 0;
        CAM.snap = true;
      }
      S.didInit = true;
      S.duration = clampFinite(p.duration, 0);
      if (typeof p.playing === "boolean") S.playing = p.playing;
      else S.playing = true;
      S.accent = accentRGB(p.accent);
      applyAccent(p.accent);
      S.lines = parseLines(p.lines);
      S.idx = idxAt(S.t);
      tcLast = -1;
      refreshHud();
      showEmpty(S.lines.length === 0);
      rebuildScene();
      updateFallback();
      if (GL.ready) { syncPaletteUniforms(); }
    } else if (d.type === "tick") {
      var t = Number(p.time);
      if (isFinite(t)) S.t = t;
      if (typeof p.playing === "boolean") S.playing = p.playing;
      if (GL.ready) syncTickToScene();
    } else if (d.type === "beat") {
      var lv = clampFinite(p.level, 0.5);
      PAR.pulse = Math.min(1.7, Math.max(PAR.pulse, 0.42 + lv * 1.05));
      PAR.chroma = Math.min(1.8, Math.max(PAR.chroma, 0.18 + lv * 0.95));
      if (lv > 0.6) PAR.beatFlash = 1;
      PAR.beatIndex = clampFinite(p.index, 0);
      if (GL.ready) syncReactiveUniforms();
    } else if (d.type === "live") {
      PAR.bass = clamp(clampFinite(p.bass, 0), 0, 1);
      PAR.mid = clamp(clampFinite(p.mid, 0), 0, 1);
      PAR.treble = clamp(clampFinite(p.treble, 0), 0, 1);
      PAR.level = clamp(clampFinite(p.level, 0), 0, 1);
      PAR.bpm = clampFinite(p.bpm, 0);
      if (typeof p.playing === "boolean") S.playing = p.playing;
      PAR.liveAt = performance.now();
      if (GL.ready) syncReactiveUniforms();
    } else if (d.type === "setting") {
      /* 本形态不声明设置面板，无需处理 */
    }
  } catch (e) {
    reportErr(e, "message:" + d.type);
  }
}, false);

/* ---------- 9) 主循环（GL 未就绪也持续出帧） ---------- */
var lastFrame = performance.now();
var prevIdx = -2;
var T0 = performance.now();

function setIdx(i) {
  if (i === S.idx) return;
  var old = S.idx;
  S.idx = i;
  onIdxChange(old, i);
}

function mainFrame(now) {
  var js0 = performance.now();
  try {
    var dt = (now - lastFrame) / 1000;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(0.05, dt);
    lastFrame = now;

    if (S.playing) S.t += dt;

    var idx = idxAt(S.t);
    if (idx !== S.idx) setIdx(idx);

    /* 鼠标视差平滑 */
    var k = 1 - Math.exp(-dt * 4.5);
    PAR.mx += (PAR.mxT - PAR.mx) * k;
    PAR.my += (PAR.myT - PAR.my) * k;

    /* 衰减 */
    PAR.pulse *= Math.exp(-dt * 2.6);
    PAR.chroma *= Math.exp(-dt * 4.2);
    PAR.beatFlash *= Math.exp(-dt * 5.0);

    updateTC();
    refreshHud();

    if (GL.ready) renderGL(now, dt);
    else if (!GL.failed) updateFallback();

    S.frames++;
  } catch (e) {
    reportErr(e, "frame");
  }
  S.js = performance.now() - js0;
  requestAnimationFrame(mainFrame);
}
requestAnimationFrame(mainFrame);

/* ---------- 10) 无 WebGL 的文本退路 ---------- */
function updateFallback() {
  if (!elFallback) return;
  if (GL.ready) { elFallback.classList.remove("on"); return; }
  if (!GL.failed) return;
  elFallback.classList.add("on");
  var i = S.idx;
  if (i < 0) {
    if (elFbPrev) elFbPrev.textContent = "";
    if (elFbCur) elFbCur.textContent = S.lines.length ? (S.lines[0].text || "") : "这首歌没有歌词";
    return;
  }
  if (elFbPrev) elFbPrev.textContent = (i > 0 && S.lines[i - 1]) ? String(S.lines[i - 1].text || "") : "";
  if (elFbCur) elFbCur.textContent = (S.lines[i] && S.lines[i].text) ? String(S.lines[i].text) : "";
}

/* =========================================================
   WebGL · 液态流体背景 + 3D 歌词走廊 + 后处理
   ========================================================= */

var SP = 9.0;          // 歌词在 Z 轴的间距
var FOCUS = 7.0;       // 焦平面到摄像机的距离
var MAX_LINES = 7;     // 同时存在的歌词对象窗口

var GL = {
  ready: false, started: false, failed: false,
  renderer: null, rt: null,
  bgScene: null, bgCam: null, bgMat: null,
  scene: null, cam: null,
  postScene: null, postCam: null, postMat: null,
  lineCache: {},
  pixelRatio: 1
};

var CAM = {
  z: FOCUS, vz: 0, targetZ: FOCUS,
  x: 0, y: 0, roll: 0, vroll: 0,
  snap: true, shake: 0, lastIdx: -3,
  smoothBass: 0, smoothMid: 0, smoothTreble: 0, smoothLevel: 0
};

function toLinear(rgb) {
  var c = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  if (c.convertSRGBToLinear) c.convertSRGBToLinear();
  return c;
}

/* ---------- 背景 Shader ---------- */
var BG_VERT = [
  "varying vec2 vUv;",
  "void main(){",
  "  vUv = uv;",
  "  gl_Position = vec4(position.xy, 0.0, 1.0);",
  "}"
].join("\n");

var BG_FRAG = [
  "precision highp float;",
  "varying vec2 vUv;",
  "uniform vec2 uRes;",
  "uniform float uTime, uMid, uBass, uTreble, uLevel, uPulse;",
  "uniform vec3 uC1, uC2, uC3;",
  "",
  "float hash21(vec2 p){",
  "  p = fract(p * vec2(123.34, 456.21));",
  "  p += dot(p, p + 45.32);",
  "  return fract(p.x * p.y);",
  "}",
  "float vnoise(vec2 p){",
  "  vec2 i = floor(p), f = fract(p);",
  "  f = f * f * (3.0 - 2.0 * f);",
  "  float a = hash21(i);",
  "  float b = hash21(i + vec2(1.0, 0.0));",
  "  float c = hash21(i + vec2(0.0, 1.0));",
  "  float d = hash21(i + vec2(1.0, 1.0));",
  "  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);",
  "}",
  "float fbm(vec2 p){",
  "  float f = 0.0, a = 0.5;",
  "  for (int i = 0; i < 5; i++){",
  "    f += a * vnoise(p);",
  "    p = p * 2.03 + vec2(11.7, 5.1);",
  "    a *= 0.5;",
  "  }",
  "  return f;",
  "}",
  "",
  "void main(){",
  "  vec2 uv = vUv;",
  "  float asp = uRes.x / max(uRes.y, 1.0);",
  "  vec2 p = (uv - 0.5) * vec2(asp, 1.0) * 2.4;",
  "  float t = uTime * (0.026 + uMid * 0.105 + uLevel * 0.022);",
  "",
  "  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, -t)));",
  "  vec2 r = vec2(",
  "    fbm(p + 2.4 * q + vec2(1.7, t * 1.2)),",
  "    fbm(p + 2.4 * q + vec2(8.3, -t * 0.8))",
  "  );",
  "  float f = fbm(p + 2.0 * r);",
  "  f = clamp(f * 1.12, 0.0, 1.0);",
  "",
  "  float base = smoothstep(0.30, 0.92, f);",
  "  base = base * base * 0.94 + 0.025;",
  "  vec3 col = mix(uC2 * 0.75, uC1, base);",
  "  col = mix(col, uC3, smoothstep(0.68, 1.0, f) * 0.38);",
  "",
  "  /* 液态高光带 */",
  "  float band = smoothstep(0.34, 0.0, abs(f - 0.62));",
  "  col += uC3 * band * 0.045;",
  "",
  "  /* 丁达尔光柱：从中心向外的体积光束 */",
  "  float ang = atan(uv.y - 0.5, (uv.x - 0.5) * asp + 1e-5);",
  "  float rays = fbm(vec2(ang * 2.1 + 3.1, t * 0.62));",
  "  rays = pow(clamp(rays - 0.30, 0.0, 1.0), 2.0);",
  "  float dd = length((uv - 0.5) * vec2(asp, 1.0));",
  "  float rayMask = smoothstep(0.98, 0.02, dd) * smoothstep(0.02, 0.28, dd);",
  "  col += uC3 * rays * rayMask * (0.06 + uPulse * 0.90 + uBass * 0.20);",
  "",
  "  /* 中心主光 */",
  "  col += uC1 * exp(-dd * 2.8) * (0.045 + uBass * 0.12 + uPulse * 0.05);",
  "",
  "  /* 横向体积雾 */",
  "  float hz = smoothstep(0.55, 0.02, abs(uv.y - 0.52 + 0.13 * sin(uv.x * 3.2 + t * 0.85)));",
  "  col += mix(uC1, uC3, 0.45) * hz * 0.018;",
  "",
  "  /* 高频闪烁尘 */",
  "  float sp = vnoise(uv * uRes / 2.0 + vec2(t * 9.0, -t * 4.0));",
  "  col += uC3 * smoothstep(0.99, 1.0, sp) * (0.12 + uTreble * 0.55);",
  "",
  "  /* 上下压暗，留出电影空间 */",
  "  col *= mix(0.42, 1.0, smoothstep(0.0, 0.52, uv.y));",
  "  col *= mix(0.55, 1.0, smoothstep(1.0, 0.68, uv.y));",
  "  col = max(col, vec3(0.004, 0.004, 0.009));",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

/* ---------- 后处理 Shader：RGB 色差 + 径向模糊 + 颗粒 + 暗角 ---------- */
var POST_VERT = [
  "varying vec2 vUv;",
  "void main(){",
  "  vUv = uv;",
  "  gl_Position = vec4(position.xy, 0.0, 1.0);",
  "}"
].join("\n");

var POST_FRAG = [
  "precision highp float;",
  "varying vec2 vUv;",
  "uniform sampler2D tDiffuse;",
  "uniform vec2 uRes;",
  "uniform float uTime, uChroma, uZoom, uGrain, uVig, uPulse;",
  "",
  "float hash(vec2 p){",
  "  p = fract(p * vec2(443.897, 441.423));",
  "  p += dot(p, p + 19.19);",
  "  return fract(p.x * p.y);",
  "}",
  "",
  "void main(){",
  "  vec2 uv = vUv;",
  "  vec2 c = uv - 0.5;",
  "  float asp = uRes.x / max(uRes.y, 1.0);",
  "  vec2 ca = vec2(c.x * asp, c.y);",
  "  float r = length(ca);",
  "  vec2 dir = ca / max(r, 1e-5);",
  "  dir.x /= asp;",
  "",
  "  /* 径向色差：越靠边缘越强 */",
  "  float shift = (uChroma * 0.00235 + 0.00045) * (0.30 + r * 1.65);",
  "  vec2 uvR = uv + dir * shift;",
  "  vec2 uvB = uv - dir * shift * 1.14;",
  "  vec3 col;",
  "  col.r = texture2D(tDiffuse, clamp(uvR, vec2(0.001), vec2(0.999))).r;",
  "  col.g = texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999))).g;",
  "  col.b = texture2D(tDiffuse, clamp(uvB, vec2(0.001), vec2(0.999))).b;",
  "",
  "  /* 径向冲刺模糊：只在镜头甩动时出现，中心保持清晰 */",
  "  float zb = uZoom * 0.010 * (0.15 + r * 1.2);",
  "  if (zb > 0.0005){",
  "    vec3 blur = vec3(0.0);",
  "    for (int i = 0; i < 8; i++){",
  "      float a = float(i) / 7.0;",
  "      vec2 o = dir * (-zb * a);",
  "      blur += texture2D(tDiffuse, clamp(uv + o, vec2(0.001), vec2(0.999))).rgb;",
  "    }",
  "    blur /= 8.0;",
  "    float w = smoothstep(0.10, 0.62, r) * 0.72;",
  "    col = mix(col, blur, w);",
  "  }",
  "",
  "  /* 电影暗角（四角约 35% 压暗） */",
  "  float vig = smoothstep(0.34, 0.95, r);",
  "  col *= 1.0 - vig * uVig;",
  "  col *= 1.0 - smoothstep(0.88, 1.35, r) * 0.22;",
  "",
  "  /* 线性 → sRGB */",
  "  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));",
  "",
  "  /* 胶片颗粒（4% 左右） */",
  "  float g = hash(uv * uRes + vec2(fract(uTime * 7.13) * 311.0, fract(uTime * 3.71) * 173.0));",
  "  col += (g - 0.5) * (0.030 + uGrain * 0.055);",
  "",
  "  /* 冷调微移 */",
  "  col = mix(col, col * vec3(0.985, 0.995, 1.02), 0.5);",
  "  col = max(col, vec3(0.0));",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

/* ---------- 启动 ---------- */
function bootGL() {
  if (GL.started || GL.ready) return;
  GL.started = true;
  if (!window.THREE) {
    GL.failed = true;
    reportErr(new Error("Three.js unavailable"), "boot");
    updateFallback();
    return;
  }
  try {
    initGL();
  } catch (e) {
    GL.failed = true;
    reportErr(e, "initGL");
    updateFallback();
  }
}

function initGL() {
  var renderer = new THREE.WebGLRenderer({
    canvas: cv, antialias: false, alpha: false,
    powerPreference: "high-performance", stencil: false, depth: true
  });
  if (!renderer || !renderer.getContext()) throw new Error("WebGL context failed");
  GL.renderer = renderer;
  GL.pixelRatio = DPR;
  renderer.setPixelRatio(DPR);
  renderer.setSize(W, H, false);
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 1);
  if (THREE.LinearSRGBColorSpace) renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  /* 渲染目标 */
  GL.rt = new THREE.WebGLRenderTarget(
    Math.max(2, Math.round(W * DPR)),
    Math.max(2, Math.round(H * DPR)),
    { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false }
  );

  /* 背景：全屏 shader */
  GL.bgScene = new THREE.Scene();
  GL.bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  GL.bgMat = new THREE.ShaderMaterial({
    vertexShader: BG_VERT,
    fragmentShader: BG_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uRes: { value: new THREE.Vector2(W, H) },
      uTime: { value: 0 },
      uMid: { value: 0 }, uBass: { value: 0 },
      uTreble: { value: 0 }, uLevel: { value: 0 },
      uPulse: { value: 0 },
      uC1: { value: toLinear(PAL.c1) },
      uC2: { value: toLinear(PAL.c2) },
      uC3: { value: toLinear(PAL.c3) }
    }
  });
  var bgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), GL.bgMat);
  bgQuad.frustumCulled = false;
  GL.bgScene.add(bgQuad);

  /* 3D 走廊 */
  GL.scene = new THREE.Scene();
  GL.cam = new THREE.PerspectiveCamera(46, W / Math.max(1, H), 0.1, 320);
  GL.cam.position.set(0, 0, FOCUS);
  GL.cam.lookAt(0, 0, FOCUS - 20);

  /* 后处理 */
  GL.postScene = new THREE.Scene();
  GL.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  GL.postMat = new THREE.ShaderMaterial({
    vertexShader: POST_VERT,
    fragmentShader: POST_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: GL.rt.texture },
      uRes: { value: new THREE.Vector2(W, H) },
      uTime: { value: 0 },
      uChroma: { value: 0.35 },
      uZoom: { value: 0 },
      uGrain: { value: RM ? 0.25 : 0.6 },
      uVig: { value: 0.64 },
      uPulse: { value: 0 }
    }
  });
  var postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), GL.postMat);
  postQuad.frustumCulled = false;
  GL.postScene.add(postQuad);

  /* 场景就绪后重建歌词窗口 */
  GL.ready = true;
  CAM.snap = true;
  syncPaletteUniforms();
  rebuildScene();
  resizeGL();
  updateFallback();
}

function resizeGL() {
  readSize();
  if (!GL.ready || !GL.renderer) return;
  try {
    GL.pixelRatio = DPR;
    GL.renderer.setPixelRatio(DPR);
    GL.renderer.setSize(W, H, false);
    GL.rt.setSize(Math.max(2, Math.round(W * DPR)), Math.max(2, Math.round(H * DPR)));
    GL.cam.aspect = W / Math.max(1, H);
    GL.cam.updateProjectionMatrix();
    GL.bgMat.uniforms.uRes.value.set(W, H);
    GL.postMat.uniforms.uRes.value.set(W, H);
    /* 画布纹理的屏幕比例只随宽高变化，重算平面尺寸 */
    refreshLineGeometries();
  } catch (e) { reportErr(e, "resizeGL"); }
}
window.addEventListener("resize", function () { resizeGL(); }, false);
window.addEventListener("orientationchange", function () { setTimeout(resizeGL, 120); }, false);

/* ---------- 调色板 / 反应值同步 ---------- */
function syncPaletteUniforms() {
  if (!GL.ready || !GL.bgMat) return;
  try {
    GL.bgMat.uniforms.uC1.value.copy(toLinear(PAL.c1));
    GL.bgMat.uniforms.uC2.value.copy(toLinear(PAL.c2));
    GL.bgMat.uniforms.uC3.value.copy(toLinear(PAL.c3));
  } catch (e) { reportErr(e, "palette"); }
}

function syncReactiveUniforms() {
  if (!GL.ready || !GL.bgMat) return;
  try {
    GL.bgMat.uniforms.uBass.value = PAR.bass;
    GL.bgMat.uniforms.uMid.value = PAR.mid;
    GL.bgMat.uniforms.uTreble.value = PAR.treble;
    GL.bgMat.uniforms.uLevel.value = PAR.level;
  } catch (e) { reportErr(e, "reactive"); }
}

function syncTickToScene() {
  /* tick 只改时间；镜头在下一帧根据 idx 变化驱动 */
}

/* ---------- 镜头：弹簧 + 甩镜 ---------- */
function updateCamera(dt, time) {
  if (!GL.ready || !GL.cam) return;
  var idx = S.idx;
  CAM.targetZ = FOCUS - (idx > 0 ? idx : 0) * SP;

  if (CAM.snap) {
    CAM.z = CAM.targetZ;
    CAM.vz = 0;
    CAM.roll = 0;
    CAM.vroll = 0;
    CAM.snap = false;
  }

  var K = RM ? 900 : 1180;
  var D = RM ? 40 : 31;
  CAM.vz += (CAM.targetZ - CAM.z) * K * dt;
  CAM.vz *= Math.exp(-D * dt);
  CAM.z += CAM.vz * dt;

  /* 侧倾 = 甩镜冲量 + 阻尼回正 */
  CAM.vroll += (0 - CAM.roll) * 230 * dt;
  CAM.vroll *= Math.exp(-9.5 * dt);
  CAM.roll += CAM.vroll * dt;
  var maxRoll = RM ? 0.22 : 1.35;
  if (CAM.roll > maxRoll) { CAM.roll = maxRoll; if (CAM.vroll > 0) CAM.vroll *= -0.3; }
  if (CAM.roll < -maxRoll) { CAM.roll = -maxRoll; if (CAM.vroll < 0) CAM.vroll *= -0.3; }

  CAM.shake *= Math.exp(-dt * 5.2);

  /* 呼吸手持感 */
  var breath = RM ? 0.35 : 1.0;
  var bx = (Math.sin(time * 0.37) * 0.26 + Math.sin(time * 0.83 + 1.7) * 0.11) * breath;
  var by = (Math.sin(time * 0.29 + 0.8) * 0.20 + Math.sin(time * 0.67 + 2.3) * 0.09) * breath;
  var px = PAR.mx * 0.55 + bx;
  var py = -PAR.my * 0.38 + by;

  var sh = (window.__liziShake === false) ? 0 : CAM.shake;
  var sx = (Math.sin(time * 71.3) + Math.sin(time * 43.7 + 2.1)) * sh * 0.12;
  var sy = (Math.cos(time * 63.1) + Math.sin(time * 39.3 + 1.2)) * sh * 0.10;

  CAM.x = px + sx;
  CAM.y = py + sy;

  GL.cam.position.set(CAM.x, CAM.y, CAM.z);
  GL.cam.up.set(0, 1, 0);
  GL.cam.lookAt(CAM.x * 0.55 + Math.sin(time * 0.21) * 0.1, CAM.y * 0.55, CAM.z - 24);
  GL.cam.rotateZ(CAM.roll);
}

function onIdxChange(old, ni) {
  if (!GL.ready || ni < 0) return;
  var target = FOCUS - ni * SP;

  if (CAM.snap || old <= -1) {
    CAM.z = target;
    CAM.vz = 0;
    CAM.roll = 0;
    CAM.vroll = 0;
    CAM.snap = false;
  } else if (ni !== old) {
    var jump = Math.abs(ni - old);
    if (jump <= 6) {
      var dir = ni > old ? 1 : -1;
      CAM.vz += (RM ? 8 : 34) * dir;
      var side = Math.random() < 0.5 ? -1 : 1;
      CAM.roll += (RM ? 0.10 : (0.85 + Math.random() * 0.75)) * side;
      CAM.vroll += (RM ? 0.4 : (4.0 + Math.random() * 4.2)) * side;
      CAM.shake = Math.max(CAM.shake, RM ? 0.12 : 0.62);
      PAR.chroma = Math.min(1.8, Math.max(PAR.chroma, 1.05));
      PAR.pulse = Math.min(1.7, Math.max(PAR.pulse, 0.85));
    } else {
      CAM.z = target;
      CAM.vz = 0;
      CAM.roll = 0;
      CAM.vroll = 0;
    }
  }
  ensureNeighborhood(ni);
}

/* ---------- 每帧渲染 ---------- */
function renderGL(now, dt) {
  if (!GL.ready) return;
  var time = (now - T0) / 1000;
  if (!isFinite(time) || time < 0) time = 0;

  /* 反应值平滑 */
  var kk = 1 - Math.exp(-dt * 6.5);
  CAM.smoothBass += (PAR.bass - CAM.smoothBass) * kk;
  CAM.smoothMid += (PAR.mid - CAM.smoothMid) * kk;
  CAM.smoothTreble += (PAR.treble - CAM.smoothTreble) * kk;
  CAM.smoothLevel += (PAR.level - CAM.smoothLevel) * kk;

  var lastIdx = S.idx;
  updateCamera(dt, time);
  ensureNeighborhood(S.idx);
  updateLineObjects(time, dt);
  if (S.idx !== CAM.lastIdx) {
    CAM.lastIdx = S.idx;
  }

  var bgU = GL.bgMat.uniforms;
  bgU.uTime.value = time;
  bgU.uMid.value = CAM.smoothMid;
  bgU.uBass.value = CAM.smoothBass;
  bgU.uTreble.value = CAM.smoothTreble;
  bgU.uLevel.value = CAM.smoothLevel;
  bgU.uPulse.value = PAR.pulse;

  var postU = GL.postMat.uniforms;
  postU.uTime.value = time;
  postU.uPulse.value = PAR.pulse;
  postU.uChroma.value = clamp(0.30 + PAR.chroma + CAM.smoothBass * 0.30 + Math.abs(CAM.roll) * 0.65, 0, 2.6);
  postU.uZoom.value = clamp((window.__liziShake === false ? 0 : CAM.shake) + Math.abs(CAM.roll) * 0.55 + PAR.pulse * 0.35, 0, 1.6);
  postU.uGrain.value = RM ? 0.25 : 0.62;

  /* 渲染：背景 + 歌词 → RT → 后处理 */
  GL.renderer.setRenderTarget(GL.rt);
  GL.renderer.clear(true, true, true);
  GL.renderer.render(GL.bgScene, GL.bgCam);
  GL.renderer.render(GL.scene, GL.cam);

  GL.renderer.setRenderTarget(null);
  GL.renderer.clear(true, true, true);
  GL.renderer.render(GL.postScene, GL.postCam);

  updateFallback();
}

/* =========================================================
   歌词：Canvas 纹理 → 3D 走廊
   ========================================================= */

var FONT_FAMILY = '"PingFang SC","Microsoft YaHei","Noto Sans SC","Source Han Sans SC",sans-serif';
var MEASURE_CANVAS = document.createElement("canvas");
var MEASURE_CTX = MEASURE_CANVAS.getContext("2d");

/* 计算一句歌词的字形排布（逻辑尺寸 + 纹理缩放） */
function measureLayout(line) {
  var chars = (line && line.charsText) ? line.charsText : Array.from((line && line.text) || "");
  var n = chars.length;
  if (!n) return null;

  var baseFs = 200;
  var fs = baseFs;
  var gap = fs * 0.055;
  var adv = [], total = 0, i;

  try {
    MEASURE_CTX.font = "700 " + baseFs + "px " + FONT_FAMILY;
  } catch (e) { MEASURE_CTX.font = "700 200px sans-serif"; }

  for (i = 0; i < n; i++) {
    var w = 0;
    try { w = MEASURE_CTX.measureText(chars[i]).width; } catch (e) { w = 0; }
    if (!isFinite(w) || w <= 0) w = baseFs * 0.92;
    adv.push(w);
    total += w;
    if (i > 0) total += gap;
  }

  var LOGICAL_MAX = 1760;
  if (total > LOGICAL_MAX) {
    var sc = LOGICAL_MAX / total;
    fs = baseFs * sc;
    gap *= sc;
    for (i = 0; i < n; i++) adv[i] *= sc;
    total = LOGICAL_MAX;
  }

  var pad = fs * 0.38;
  var logicalW = total + pad * 2;
  var logicalH = fs * 1.55;
  var texScale = Math.min(1.9, 2048 / Math.max(1, logicalW));
  var canvasW = Math.max(16, Math.round(logicalW * texScale));
  var canvasH = Math.max(16, Math.round(logicalH * texScale));
  var fontPx = fs * texScale;

  var glyphs = [];
  var x = pad;
  for (i = 0; i < n; i++) {
    glyphs.push({
      ch: chars[i],
      cx: (x + adv[i] * 0.5) * texScale,
      w: adv[i] * texScale
    });
    x += adv[i] + gap;
  }

  return {
    canvasW: canvasW,
    canvasH: canvasH,
    fontPx: fontPx,
    glyphs: glyphs,
    aspect: canvasW / canvasH,
    fs: fs,
    texScale: texScale
  };
}

function rgbaStr(rgb, a) {
  return "rgba(" + Math.round(rgb[0]) + "," + Math.round(rgb[1]) + "," + Math.round(rgb[2]) + "," + a + ")";
}

/* 绘制一句歌词的纹理；当前句逐帧更新逐字状态 */
function drawLineTexture(obj, isCurrent, force) {
  if (!obj || !obj.lay || !obj.ctx) return;
  if (!isCurrent && !force && obj.drawnAt >= 0) return;

  var L = obj.lay, ctx = obj.ctx, canvas = obj.canvas;
  var glyphs = L.glyphs, times = obj.line.times;
  var t = S.t;
  var cy = canvas.height * 0.52;

  /* 逐字动画结束后不再重复重绘，节省纹理上传 */
  var lastC = obj.line.t;
  if (times) {
    for (var z = 0; z < times.length; z++) {
      var tv = times[z];
      if (isFinite(tv) && tv > lastC) lastC = tv;
    }
  }
  var endT = Math.max(lastC + 0.25, obj.line.t + (obj.line.dur > 0 ? obj.line.dur : 0));
  if (isCurrent && !force && t > endT && obj.finalT === obj.line.t) return;

  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 " + L.fontPx.toFixed(2) + "px " + FONT_FAMILY;

    var glowCol = rgbaStr(PAL.c3, 0.9);
    var coreCol = "rgba(255,255,255,0.97)";
    var dimCol = "rgba(232,235,255,0.92)";

    for (var k = 0; k < glyphs.length; k++) {
      var g = glyphs[k];
      if (!g) continue;
      var ct = (times && isFinite(times[k])) ? times[k] : obj.line.t;
      var p, alpha, blur, scale;

      if (isCurrent) {
        p = clamp((t - ct) / 0.085, 0, 1);
        var pe = 1 - Math.pow(1 - p, 5);
        alpha = 0.13 + 0.87 * pe;
        blur = 16 * (1 - pe);
        scale = 1 + 0.42 * (1 - pe);
      } else {
        p = (t >= ct) ? 1 : 0;
        alpha = 0.18 + 0.18 * p;
        blur = 5.5 * (1 - p) + 0.5;
        scale = 1;
      }

      try {
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.filter = blur > 0.4 ? ("blur(" + blur.toFixed(2) + "px)") : "none";
        if (isCurrent && p > 0.22) {
          ctx.shadowColor = glowCol;
          ctx.shadowBlur = 14 + 34 * p;
        } else {
          ctx.shadowBlur = 0;
          ctx.shadowColor = "rgba(0,0,0,0)";
        }
        ctx.translate(g.cx, cy);
        ctx.scale(scale, scale);
        var cdx = Math.max(2, L.fontPx * 0.013);
        if (alpha > 0.20) {
          ctx.globalAlpha = clamp(alpha * 0.30, 0, 1);
          ctx.shadowBlur = 0;
          ctx.fillStyle = "rgba(255,58,92,0.9)";
          ctx.fillText(g.ch, -cdx, 0);
          ctx.fillStyle = "rgba(64,148,255,0.9)";
          ctx.fillText(g.ch, cdx, 0);
        }
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.fillStyle = isCurrent ? coreCol : dimCol;
        ctx.fillText(g.ch, 0, 0);
        ctx.restore();
      } catch (e) {
        try { ctx.restore(); } catch (e2) {}
      }
    }

    /* 当前句底部一根极细的呼吸光线，强化“焦点” */
    if (isCurrent) {
      try {
        var lw = Math.min(canvas.width * 0.44, 880);
        var lx = canvas.width * 0.5;
        var ly = canvas.height * 0.86;
        var grd = ctx.createLinearGradient(lx - lw / 2, ly, lx + lw / 2, ly);
        try { grd.addColorStop(0, "rgba(0,0,0,0)"); } catch (e) {}
        try { grd.addColorStop(0.5, rgbaStr(PAL.c1, 0.34)); } catch (e) {}
        try { grd.addColorStop(1, "rgba(0,0,0,0)"); } catch (e) {}
        ctx.globalAlpha = 1;
        ctx.filter = "none";
        ctx.shadowBlur = 0;
        ctx.fillStyle = grd;
        ctx.fillRect(lx - lw / 2, ly, lw, Math.max(1, canvas.height * 0.005));
      } catch (e) {}
    }
  } catch (e) {
    reportErr(e, "drawLineTexture");
  }

  try { ctx.filter = "none"; } catch (e) {}
  try { ctx.shadowBlur = 0; ctx.globalAlpha = 1; } catch (e) {}
  obj.tex.needsUpdate = true;
  obj.drawnAt = t;
  obj.blurDirty = true;
  obj.finalT = (t > endT) ? obj.line.t : -999;
}

/* 从锐利纹理生成一份高斯模糊纹理（用于景深虚化） */
function refreshBlurTexture(obj) {
  if (!obj || !obj.blurCtx || !obj.canvas) return;
  try {
    var bctx = obj.blurCtx;
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, obj.blurCanvas.width, obj.blurCanvas.height);
    bctx.filter = "blur(14px)";
    bctx.drawImage(obj.canvas, 0, 0);
    bctx.filter = "none";
    obj.blurTex.needsUpdate = true;
    obj.blurDirty = false;
  } catch (e) {
    /* filter 不支持时，退化为轻微放大绘制 */
    try {
      var b2 = obj.blurCtx;
      b2.clearRect(0, 0, obj.blurCanvas.width, obj.blurCanvas.height);
      b2.globalAlpha = 0.8;
      b2.drawImage(obj.canvas, 0, 0);
      b2.globalAlpha = 1;
      obj.blurTex.needsUpdate = true;
      obj.blurDirty = false;
    } catch (e2) { reportErr(e2, "blur"); }
  }
}

function adjustPlaneSize(obj) {
  if (!obj || !obj.lay || !GL.cam) return;
  var aspect = obj.lay.aspect;
  var fov = GL.cam.fov * Math.PI / 180;
  var visibleH = 2 * FOCUS * Math.tan(fov / 2);
  var maxW = visibleH * GL.cam.aspect * (H > W ? 0.80 : 0.88);
  var h = Math.min(2.85, maxW / Math.max(0.1, aspect));
  var w = h * aspect;
  obj.planeW = w;
  obj.planeH = h;
  try {
    obj.sharpMesh.scale.set(w, h, 1);
    obj.blurMesh.scale.set(w * 1.02, h * 1.02, 1);
  } catch (e) {}
}

function refreshLineGeometries() {
  if (!GL.lineCache) return;
  for (var k in GL.lineCache) {
    if (!GL.lineCache.hasOwnProperty(k)) continue;
    adjustPlaneSize(GL.lineCache[k]);
  }
}

function disposeLineObject(obj) {
  if (!obj) return;
  try {
    if (obj.group && GL.scene) GL.scene.remove(obj.group);
    if (obj.sharpMesh) {
      if (obj.sharpMesh.geometry) obj.sharpMesh.geometry.dispose();
      if (obj.matSharp) obj.matSharp.dispose();
    }
    if (obj.blurMesh && obj.blurMesh.material) obj.blurMesh.material.dispose();
    if (obj.tex && obj.tex.dispose) obj.tex.dispose();
    if (obj.blurTex && obj.blurTex.dispose) obj.blurTex.dispose();
  } catch (e) {}
}

function createLineObject(i) {
  var line = S.lines[i];
  if (!line || !window.THREE) return null;
  var lay = measureLayout(line);
  if (!lay) return null;

  var canvas = document.createElement("canvas");
  canvas.width = lay.canvasW;
  canvas.height = lay.canvasH;
  var ctx = canvas.getContext("2d");
  if (!ctx) return null;

  var tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;

  var blurCanvas = document.createElement("canvas");
  blurCanvas.width = lay.canvasW;
  blurCanvas.height = lay.canvasH;
  var blurCtx = blurCanvas.getContext("2d");
  var blurTex = new THREE.CanvasTexture(blurCanvas);
  blurTex.minFilter = THREE.LinearFilter;
  blurTex.magFilter = THREE.LinearFilter;
  blurTex.generateMipmaps = false;
  if (THREE.SRGBColorSpace) blurTex.colorSpace = THREE.SRGBColorSpace;

  var matSharp = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    side: THREE.DoubleSide
  });
  var matBlur = new THREE.MeshBasicMaterial({
    map: blurTex, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    side: THREE.DoubleSide
  });

  var geo = new THREE.PlaneGeometry(1, 1);
  var sharpMesh = new THREE.Mesh(geo, matSharp);
  var blurMesh = new THREE.Mesh(geo, matBlur);
  sharpMesh.frustumCulled = false;
  blurMesh.frustumCulled = false;

  var group = new THREE.Group();
  group.add(blurMesh);
  group.add(sharpMesh);
  group.position.z = -i * SP;

  GL.scene.add(group);

  /* 每句的轻微随机空间姿态；少数句用 ±90° 垂直侧倾 */
  var seed = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  var r1 = seed - Math.floor(seed);
  var seed2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
  var r2 = seed2 - Math.floor(seed2);

  var obj = {
    i: i, line: line, lay: lay,
    canvas: canvas, ctx: ctx, tex: tex,
    blurCanvas: blurCanvas, blurCtx: blurCtx, blurTex: blurTex,
    matSharp: matSharp, matBlur: matBlur,
    sharpMesh: sharpMesh, blurMesh: blurMesh, group: group,
    jx: (r1 - 0.5) * 0.75,
    jy: (r2 - 0.5) * 0.52,
    roll: (r1 > 0.84)
      ? (r2 < 0.5 ? -1 : 1) * (1.18 + 0.22 * r2)
      : (r2 - 0.5) * 0.27,
    drawnAt: -1,
    finalT: -999,
    blurDirty: true,
    wasCurrent: false,
    curRoll: 0
  };

  drawLineTexture(obj, i === S.idx, true);
  refreshBlurTexture(obj);
  adjustPlaneSize(obj);
  return obj;
}

function ensureNeighborhood(ni) {
  if (!GL.ready || !GL.scene) return;
  var n = S.lines.length;
  if (!n) {
    for (var key0 in GL.lineCache) {
      if (GL.lineCache.hasOwnProperty(key0)) {
        disposeLineObject(GL.lineCache[key0]);
        delete GL.lineCache[key0];
      }
    }
    return;
  }

  var lo, hi;
  if (ni < 0) { lo = 0; hi = Math.min(n - 1, 2); }
  else { lo = Math.max(0, ni - 1); hi = Math.min(n - 1, ni + 3); }

  /* 上限保护 */
  if (hi - lo + 1 > MAX_LINES) hi = lo + MAX_LINES - 1;

  /* 清理窗口外 */
  for (var key in GL.lineCache) {
    if (!GL.lineCache.hasOwnProperty(key)) continue;
    var idx = parseInt(key, 10);
    if (!isFinite(idx) || idx < lo || idx > hi || idx >= n) {
      disposeLineObject(GL.lineCache[key]);
      delete GL.lineCache[key];
    }
  }

  /* 补齐窗口内 */
  for (var i = lo; i <= hi; i++) {
    if (i < 0 || i >= n) continue;
    if (!GL.lineCache[i]) {
      try {
        var obj = createLineObject(i);
        if (obj) GL.lineCache[i] = obj;
      } catch (e) {
        reportErr(e, "createLine@" + i);
      }
    }
  }
}

function rebuildScene() {
  if (!GL.ready || !GL.scene) return;
  for (var key in GL.lineCache) {
    if (GL.lineCache.hasOwnProperty(key)) {
      disposeLineObject(GL.lineCache[key]);
      delete GL.lineCache[key];
    }
  }
  ensureNeighborhood(S.idx);
}

/* 每帧更新所有歌词对象的姿态、景深与透明度 */
function updateLineObjects(time, dt) {
  var cur = S.idx;
  var idxNow = (cur >= 0) ? cur : 0;

  for (var key in GL.lineCache) {
    if (!GL.lineCache.hasOwnProperty(key)) continue;
    var obj = GL.lineCache[key];
    if (!obj || !obj.group) continue;

    var i = obj.i;
    var d = i - cur;
    var isCur = (cur >= 0 && i === cur);

    /* 焦点：当前句距离 = FOCUS */
    var dist = CAM.z - obj.group.position.z;
    var dd = (dist - FOCUS) / 5.4;
    var focus = Math.exp(-dd * dd);
    if (isCur) focus = Math.max(focus, 0.82);
    focus = clamp(focus, 0, 1);

    /* 距离越远越淡 */
    var baseA;
    if (isCur) baseA = 1;
    else if (i > cur) {
      var k = i - cur;
      baseA = k === 1 ? 0.55 : (k === 2 ? 0.27 : 0.12);
    } else {
      baseA = 0.42;
    }
    if (cur < 0) baseA = (i === 0) ? 0.62 : (i === 1 ? 0.3 : 0.12);

    var aSharp = baseA * (isCur ? 1 : 0.96);
    var aBlur = baseA * (isCur ? 0 : 0.96);

    if (obj.matSharp) obj.matSharp.opacity = clamp(aSharp * focus, 0, 1);
    if (obj.matBlur) obj.matBlur.opacity = clamp(aBlur * (1 - focus), 0, 1);

    /* 当前句只在逐字动画窗口内重绘，避免静止时反复上传纹理 */
    if (isCur) {
      var need = !obj.wasCurrent || obj.drawnAt < 0;
      var tt = S.t;
      if (!need && isFinite(obj.drawnAt) && Math.abs(tt - obj.drawnAt) > 0.30) need = true;
      if (!need) {
        var tms = obj.line.times;
        if (tms) {
          for (var q = 0; q < tms.length; q++) {
            var cq = tms[q];
            if (isFinite(cq) && tt > cq - 0.05 && tt < cq + 0.24) { need = true; break; }
          }
        }
      }
      if (need) drawLineTexture(obj, true, false);
      obj.wasCurrent = true;
    } else {
      if (obj.wasCurrent) { obj.wasCurrent = false; obj.blurDirty = true; }
      if (obj.drawnAt < 0) drawLineTexture(obj, false, true);
      if (obj.blurDirty) refreshBlurTexture(obj);
    }

    /* 镜头呼吸带来的空间漂移 */
    var bp = RM ? 0.35 : 1;
    var portrait = (H > W);
    var js = portrait ? 0.30 : 0.80;
    var ox = obj.jx * js + Math.sin(time * 0.31 + i * 1.37) * 0.10 * bp * js;
    var oy = obj.jy + Math.cos(time * 0.27 + i * 2.11) * 0.08 * bp;
    if (portrait) oy -= 0.42;

    /* 纵深走廊：未到焦点的句子在画面上错落分布，形成可见的残影通道 */
    var laneX = 0, laneY = 0;
    if (!isCur) {
      var rel = (cur < 0) ? i : (i - cur);
      if (rel > 0) {
        var laneYArr = [2.55, -2.05, 2.95, -2.6, 2.2];
        var laneXArr = [1.05, -1.15, 1.35, -1.55, 1.7];
        var li = Math.min(rel - 1, 4);
        laneX = laneXArr[li] * (portrait ? 0.55 : 1);
        laneY = laneYArr[li];
      }
    }
    var tx = ox + laneX, ty = oy + laneY;
    var lerpK = 1 - Math.exp(-dt * 3.2);
    if (obj.px == null) { obj.px = tx; obj.py = ty; }
    obj.px += (tx - obj.px) * lerpK;
    obj.py += (ty - obj.py) * lerpK;
    obj.group.position.x = obj.px;
    obj.group.position.y = obj.py;
    obj.group.position.z = -i * SP + (isCur ? PAR.pulse * 0.06 : 0);

    /* 当前句扶正，远景保持扭曲 */
    var targetRoll = isCur ? 0 : (obj.roll + Math.sin(time * 0.21 + i) * 0.012 * bp);
    var kk = 1 - Math.exp(-dt * (isCur ? 7.5 : 2.6));
    obj.curRoll += (targetRoll - obj.curRoll) * kk;
    obj.group.rotation.z = obj.curRoll;

    /* 轻微缩放呼吸 */
    var sc = 1 + (isCur ? CAM.smoothBass * 0.045 + PAR.pulse * 0.012 : 0);
    obj.group.scale.x = sc;
    obj.group.scale.y = sc;
  }
}
