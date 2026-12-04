

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '棱镜阈限',
  items: [
    { key: 'shake', label: '震动', type: 'switch', def: true }
  ]
};
addEventListener('message', function (e) {
  var d = e.data;
  if (!d || d.__c100 !== 1 || d.type !== 'setting' || !d.payload) return;
  if (d.payload.key === 'shake') window.__liziShake = d.payload.value !== false;
});
(function () {
  "use strict";

  /* ==================================================================
     1) 自检口：最外层、无条件、直接算
     ================================================================== */
  var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
  var RM = false;
  try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}

  var GL_OK = false, TEX_OK = false;

  window.__stage = function () {
    var i = S.idx;
    var txt = "";
    if (i >= 0 && S.lines[i] && S.lines[i].text != null) txt = String(S.lines[i].text);
    return {
      lines: S.lines.length,
      idx: i,
      t: S.t,
      playing: S.playing,
      frames: S.frames,
      js: Math.round(S.js * 100) / 100,
      err: S.err,
      text: txt,
      gl: !!GL_OK,
      rm: RM
    };
  };

  /* ---------- 报错：限流 1 条/秒，并回报宿主 ---------- */
  var errAt = 0;
  function reportErr(e) {
    var m = String((e && e.message) || e || "error");
    if (!S.err) S.err = m;
    var now = Date.now();
    if (now - errAt < 1000) return;
    errAt = now;
    try { console.error(m); } catch (x) {}
    try { parent.postMessage({ __c100: 1, type: "error", payload: { msg: m.slice(0, 160) } }, "*"); } catch (x) {}
  }

  /* ==================================================================
     2) ready：第一个 rAF 无条件发，只发一次
     ================================================================== */
  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) {}
  }
  requestAnimationFrame(sendReady);
  setTimeout(sendReady, 800);

  /* ==================================================================
     3) 元素缓存
     ================================================================== */
  var E = {};
  ("glCanvas metalheartCanvas sourceArtworkTex hudRig hudFrame1 hudFrame2 hudFrame3 hudFrame4 " +
   "hudFrame5 hudFrame7 hudCrosshair hudWindowCoord hudPeakDb hudCellVal1 hudCellVal2 hudCellVal3 " +
   "hudVelReadout hudTopInvertBar statusBadge rightTypographyStage titleSpatialPlane trackHeaderTitle " +
   "titleInvertMask shutterSeg1 shutterSeg2 energyBar microSubtitle lyricContainerBox lyricTimecode " +
   "lyricPrevPlane lyricPrev lyricActivePlane lyricCurrent lyricPositiveEcho lyricInvertBarMain " +
   "lyricInvertBarSub lyricSubPlane lyricSub subInvertBar lyricNextPlane lyricNext freqBarcode " +
   "beatSq1 beatSq2 beatSq3 sensitivitySlider sensitivityVal bassReadout midReadout bpmReadout " +
   "themeBlueBtn themeGreenBtn themeCrimsonBtn morphModeSelect rightAnimSelect topbar"
  ).split(" ").forEach(function (id) { E[id] = document.getElementById(id); });

  var c2 = E.metalheartCanvas;
  var ctx2 = null;
  try { ctx2 = c2 ? c2.getContext("2d", { alpha: true }) : null; } catch (e) { ctx2 = null; }

  /* ---------- 频谱条（预建，之后只改高度） ---------- */
  var BARS = 42, bars = [];
  if (E.freqBarcode) {
    var frag = document.createDocumentFragment();
    for (var bi = 0; bi < BARS; bi++) {
      var b = document.createElement("i");
      frag.appendChild(b);
      bars.push(b);
    }
    E.freqBarcode.appendChild(frag);
  }

  /* ==================================================================
     4) 尺寸
     ================================================================== */
  var W = 1440, H = 900, DPR = 1, VBW = 1440, VBH = 900;

  function resize() {
    var w = window.innerWidth || 1440, h = window.innerHeight || 900;
    if (!isFinite(w) || w <= 0) w = 1440;
    if (!isFinite(h) || h <= 0) h = 900;
    W = w; H = h;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var maxPx = 3.2e6;                          /* 像素预算：护住 165Hz */
    if (w * h * dpr * dpr > maxPx) dpr = Math.max(0.75, Math.sqrt(maxPx / (w * h)));
    DPR = dpr;
    VBW = Math.round(w * dpr);
    VBH = Math.round(h * dpr);
    try {
      if (E.glCanvas) { E.glCanvas.width = VBW; E.glCanvas.height = VBH; }
      if (c2) { c2.width = VBW; c2.height = VBH; }
      if (ctx2) ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
    } catch (e) { reportErr(e); }
    glDraw(0, 0, 0);
  }
  window.addEventListener("resize", resize);

  /* ==================================================================
     5) WebGL：原生实现，替代 three.js
     ================================================================== */
  var gl = null, prog = null, U = {}, tex = null;

  var VERT =
    "attribute vec2 aPos;\n" +
    "varying vec2 vUv;\n" +
    "void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }";

  var FRAG = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "varying vec2 vUv;",
    "uniform sampler2D uTex;",
    "uniform float uTime;",
    "uniform vec2 uResolution;",
    "uniform float uBass;",
    "uniform float uMid;",
    "uniform float uHigh;",
    "uniform float uTheme;",
    "uniform float uMode;",
    "uniform float uShake;",
    "mat2 rot(float a){ float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }",
    "vec3 applyThemeColor(vec3 c, float theme){",
    "  if (theme < 0.5) { return c; }",
    "  if (theme < 1.5) {",
    "    float luma = dot(c, vec3(0.299, 0.587, 0.114));",
    "    vec3 t = vec3(c.r * 0.38, c.b * 1.04 + c.g * 0.15, c.g * 0.68);",
    "    return mix(t, vec3(1.0), smoothstep(0.78, 0.98, luma));",
    "  }",
    "  float l2 = dot(c, vec3(0.299, 0.587, 0.114));",
    "  vec3 t2 = vec3(c.b * 1.06 + c.r * 0.2, c.r * 0.35, c.g * 0.65);",
    "  return mix(t2, vec3(1.0, 0.96, 0.98), smoothstep(0.78, 0.98, l2));",
    "}",
    "void main(){",
    "  vec2 uv = vUv;",
    "  vec2 coreCenter = vec2(0.275, 0.478);",
    "  vec2 delta = uv - coreCenter;",
    "  float aspect = uResolution.x / uResolution.y;",
    "  vec2 deltaAspect = vec2(delta.x * aspect, delta.y);",
    "  float dist = length(deltaAspect);",
    "  float ang = atan(deltaAspect.y, deltaAspect.x);",
    "  float coreZone = smoothstep(0.58, 0.02, dist);",
    "  vec2 sampleUv = uv;",
    "  float facetHighlight = 0.0;",
    "  if (uMode < 0.5) {",
    "    float sectorCount = 12.0;",
    "    float sectorId = floor((ang + 3.14159265) / (6.2831853 / sectorCount));",
    "    float sectorSign = mod(sectorId, 2.0) * 2.0 - 1.0;",
    "    float rigidZoom = 1.0 - (uBass * 0.14 + sectorSign * uMid * 0.045) * coreZone * uShake;",
    "    float rigidStepRot = sectorSign * (uBass * 0.05) * coreZone * uShake;",
    "    sampleUv = clamp(coreCenter + rot(rigidStepRot) * (delta * rigidZoom), 0.002, 0.998);",
    "    float sectorFrac = fract((ang + 3.14159265) / (6.2831853 / sectorCount));",
    "    facetHighlight = smoothstep(0.03, 0.0, abs(sectorFrac - 0.5)) * coreZone * (0.25 + uBass * 0.75);",
    "  } else if (uMode < 1.5) {",
    "    vec2 diagCoord = rot(-0.55) * deltaAspect;",
    "    float bandId = floor(diagCoord.y * 28.0);",
    "    float bandParity = mod(bandId, 2.0) * 2.0 - 1.0;",
    "    float slideShift = bandParity * (uBass * 0.028) * coreZone * uShake;",
    "    sampleUv = clamp(uv + vec2(slideShift, -slideShift * 0.55), 0.002, 0.998);",
    "    facetHighlight = step(0.88, fract(diagCoord.y * 28.0)) * coreZone * uBass * 0.65;",
    "  } else {",
    "    float cameraZoom = 1.0 - (uBass * 0.12) * coreZone * uShake;",
    "    sampleUv = clamp(coreCenter + delta * cameraZoom, 0.002, 0.998);",
    "  }",
    "  float prismSplit = (0.0015 + uBass * 0.0045 * uShake) * coreZone;",
    "  vec3 col;",
    "  col.r = texture2D(uTex, sampleUv + vec2(prismSplit, 0.0)).r;",
    "  col.g = texture2D(uTex, sampleUv).g;",
    "  col.b = texture2D(uTex, sampleUv - vec2(prismSplit, 0.0)).b;",
    "  float steppedRot = (floor(uTime * 2.0) * 0.35 + (uBass > 0.55 ? 0.25 : 0.0)) * uShake;",
    "  vec2 shardUv = clamp(coreCenter + rot(steppedRot) * (delta * (0.86 - uBass * 0.12 * uShake)), 0.002, 0.998);",
    "  vec3 shardTex = texture2D(uTex, shardUv).rgb;",
    "  float shardLuma = dot(shardTex, vec3(0.299, 0.587, 0.114));",
    "  float hardShardMask = smoothstep(0.55, 0.85, shardLuma) * coreZone * (0.35 + uBass * 0.5);",
    "  col += shardTex * hardShardMask * 0.7;",
    "  col += vec3(0.85, 0.96, 1.0) * facetHighlight;",
    "  float coreFlash = exp(-dist * (10.5 - uBass * 4.5)) * (0.32 + uBass * 0.95);",
    "  col += vec3(1.0) * coreFlash;",
    "  vec2 flareP = rot(0.16) * deltaAspect;",
    "  float anamorphic = exp(-abs(flareP.y) * (70.0 - uBass * 28.0)) * exp(-abs(flareP.x) * 1.7);",
    "  col += vec3(0.92, 0.98, 1.0) * anamorphic * (0.38 + uBass * 0.8 + uHigh * 0.45);",
    "  gl_FragColor = vec4(applyThemeColor(col, uTheme), 1.0);",
    "}"
  ].join("\n");

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      reportErr(new Error("shader: " + gl.getShaderInfoLog(sh)));
      return null;
    }
    return sh;
  }

  function glInit() {
    if (GL_OK) return;
    try {
      var cv = E.glCanvas;
      if (!cv) return;
      var opts = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "high-performance" };
      gl = cv.getContext("webgl", opts) || cv.getContext("experimental-webgl", opts);
      if (!gl) return;
      var v = compile(gl.VERTEX_SHADER, VERT), f = compile(gl.FRAGMENT_SHADER, FRAG);
      if (!v || !f) { gl = null; return; }
      prog = gl.createProgram();
      gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        reportErr(new Error("link: " + gl.getProgramInfoLog(prog)));
        gl = null; return;
      }
      gl.useProgram(prog);
      var quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      var aPos = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      var names = ["uTex", "uTime", "uResolution", "uBass", "uMid", "uHigh", "uTheme", "uMode", "uShake"];
      for (var i = 0; i < names.length; i++) U[names[i]] = gl.getUniformLocation(prog, names[i]);
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([4, 10, 20, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.clearColor(0.008, 0.031, 0.063, 1);
      GL_OK = true;
    } catch (e) { GL_OK = false; gl = null; reportErr(e); }
  }

  function glUpload(img) {
    if (!gl || !tex || !img) return;
    if (!img.naturalWidth || !img.naturalHeight) return;
    try {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      TEX_OK = true;
    } catch (e) { TEX_OK = false; reportErr(e); }
  }

  var uBassS = 0.2, uMidS = 0.2, uHighS = 0.2, uResSet = false;

  function glDraw(bass, mid, high) {
    if (!GL_OK || !TEX_OK || !gl) return false;
    try {
      gl.viewport(0, 0, VBW, VBH);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(U.uTex, 0);
      gl.uniform1f(U.uTime, clock);
      gl.uniform2f(U.uResolution, W, H);
      uBassS += (bass - uBassS) * 0.28;
      uMidS += (mid - uMidS) * 0.22;
      uHighS += (high - uHighS) * 0.25;
      gl.uniform1f(U.uBass, uBassS);
      gl.uniform1f(U.uMid, uMidS);
      gl.uniform1f(U.uHigh, uHighS);
      gl.uniform1f(U.uTheme, themeIdx);
      gl.uniform1f(U.uMode, modeIdx);
      gl.uniform1f(U.uShake, window.__liziShake === false ? 0 : 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    } catch (e) { GL_OK = false; reportErr(e); return false; }
  }

  /* ---------- 2D 兜底底图：没有 WebGL 也要有画面 ---------- */
  function fallbackBg(bass, mid, high) {
    if (!ctx2) return;
    var g = ctx2;
    var cx = W * 0.275, cy = H * 0.478;
    g.fillStyle = "#03080f";
    g.fillRect(0, 0, W, H);
    var sectors = 12, baseR = Math.max(W, H) * (0.55 + bass * 0.1);
    for (var i = 0; i < sectors; i++) {
      var a0 = (i / sectors) * Math.PI * 2 + clock * 0.06;
      var a1 = a0 + Math.PI * 2 / sectors * 0.92;
      var odd = i % 2 === 0;
      var r = baseR * (odd ? 1 : 0.62);
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
      g.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
      g.closePath();
      g.fillStyle = odd
        ? "rgba(18,44,68," + (0.18 + bass * 0.16).toFixed(3) + ")"
        : "rgba(8,20,34," + (0.22 + mid * 0.12).toFixed(3) + ")";
      g.fill();
    }
    var rg = g.createRadialGradient(cx, cy, 0, cx, cy, Math.min(W, H) * (0.34 + bass * 0.12));
    rg.addColorStop(0, "rgba(255,255,255," + (0.5 + bass * 0.4).toFixed(3) + ")");
    rg.addColorStop(0.18, "rgba(190,230,255," + (0.22 + bass * 0.2).toFixed(3) + ")");
    rg.addColorStop(1, "rgba(120,200,255,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(235,250,255," + (0.25 + high * 0.4).toFixed(3) + ")";
    g.fillRect(0, cy - 1.2, W, 2.4);
  }

  /* ---------- 2D 前景：阶梯波形（右上窗口内） ---------- */
  function drawWave(bass, mid, high) {
    if (!ctx2) return;
    var g = ctx2;
    var left = W * 0.62, right = W * 0.90, y0 = H * 0.14;
    g.strokeStyle = "rgba(255,255,255,.6)";
    g.lineWidth = 1.2;
    g.beginPath();
    var steps = 36;
    for (var i = 0; i <= steps; i++) {
      var px = left + (i / steps) * (right - left);
      var amp = 4 + bass * 10 + high * 5;
      var sample = ((i % 2 === 0 ? 1 : -1) * amp * Math.sin(clock * 4 + i)) * (0.5 + mid * 0.9);
      var py = y0 + sample;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.stroke();
  }

  /* ==================================================================
     6) 状态
     ================================================================== */
  var clock = 0, lastNow = 0;
  var tickT = 0, tickAt = 0, tickSeen = false;   /* tick 只有 15Hz，播放头自己插值 */
  var sens = 1.4, morphMode = "shards", rightAnimMode = "cyber", themeIdx = 0, modeIdx = 0;
  var spatialTransition = 1, decodeProgress = 1, decodeTarget = "", decodeShown = "";
  var drawnIdx = -99, songName = "", artists = "";

  var EN = { bass: 0.3, mid: 0.3, high: 0.3, level: 0.3, bpm: 0 };
  var liveAt = -1e9, beatPulse = 0;

  var eBass = 0.3, eMid = 0.25, eHigh = 0.2;

  var GLITCH = "\u2593\u2592\u2591\u258801/<>[]{}\u2014=+*#X";

  function pad(n) { return (n < 0 ? "00" : (n < 10 ? "0" + n : "" + n)); }
  function fmtTime(sec) {
    var t = (isFinite(sec) && sec > 0) ? sec : 0;
    var m = Math.floor(t / 60), s = Math.floor(t % 60), cs = Math.floor((t % 1) * 100);
    return pad(m) + ":" + pad(s) + "." + (cs < 10 ? "0" + cs : "" + cs);
  }
  function clamp01(v) { var n = Number(v); if (!isFinite(n)) return 0; return n < 0 ? 0 : (n > 1 ? 1 : n); }

  /* ==================================================================
     7) init / tick / beat / live
     ================================================================== */
  function applyAccent(a) {
    var ok = Array.isArray(a) && a.length >= 3;
    var r = 0, g = 0, b = 0;
    if (ok) {
      r = Math.round(Number(a[0])); g = Math.round(Number(a[1])); b = Math.round(Number(a[2]));
      if (!isFinite(r)) r = 0; if (!isFinite(g)) g = 0; if (!isFinite(b)) b = 0;
      r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    }
    if (!ok || (r + g + b) < 24) { r = 140; g = 224; b = 255; }
    var lr = Math.round(r * 0.58 + 100), lg = Math.round(g * 0.58 + 100), lb = Math.round(b * 0.58 + 100);
    try {
      document.documentElement.style.setProperty("--glow", "rgb(" + lr + "," + lg + "," + lb + ")");
    } catch (e) {}
  }

  function onInit(p) {
    var song = p.song || {};
    var raw = Array.isArray(p.lines) ? p.lines : [];
    var out = [], i, l, txt, t0, d0;

    for (i = 0; i < raw.length; i++) {
      l = raw[i];
      if (!l || typeof l !== "object") continue;
      txt = (l.text == null) ? "" : String(l.text);
      if (!txt.replace(/\s/g, "")) continue;            /* 空句 / 无词句跳过 */
      t0 = Number(l.t); if (!isFinite(t0)) t0 = 0;
      d0 = Number(l.dur); if (!isFinite(d0) || d0 < 0) d0 = 0;
      out.push({
        t: t0, dur: d0, text: txt,
        chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
      });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    S.lines = out;

    songName = (song.name == null) ? "" : String(song.name).trim();
    artists = "";
    if (Array.isArray(song.artists)) {
      artists = song.artists.filter(function (x) { return x != null && String(x).trim(); }).join(" / ");
    } else if (song.artists != null) {
      artists = String(song.artists).trim();
    }

    if (typeof p.playing === "boolean") S.playing = p.playing; else S.playing = true;

    applyAccent(p.accent);
    try {
      if (E.trackHeaderTitle) E.trackHeaderTitle.textContent = songName ? songName.toUpperCase() : "UNTITLED";
      if (E.microSubtitle) {
        E.microSubtitle.textContent = (artists ? artists.toUpperCase() + "  //  " : "") +
          "SPATIAL MASK \u00B7 HARD-EDGE PRISM \u00B7 NO LIQUID";
      }
      if (E.statusBadge) E.statusBadge.textContent = S.playing ? "STREAM // ACTIVE" : "PAUSED";
      if (E.lyricSub) E.lyricSub.textContent = artists || songName || "\u7B49\u5F85\u4FE1\u53F7";
    } catch (e) { reportErr(e); }

    drawnIdx = -99;   /* 强制重画：换歌 / 空词都必须当场生效 */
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
        if (isFinite(t)) {                             /* 无条件采纳，不过滤大跨度 */
          tickT = t;
          tickAt = performance.now();
          tickSeen = true;
          S.t = t;
        }
        if (typeof p.playing === "boolean" && p.playing !== S.playing) {
          S.playing = p.playing;
          if (E.statusBadge) E.statusBadge.textContent = S.playing ? "STREAM // ACTIVE" : "PAUSED";
        }
      } else if (d.type === "beat") {
        var lv = clamp01(p.level);
        beatPulse = Math.min(1, 0.3 + lv * 0.9);
        if (E.beatSq1) E.beatSq1.style.boxShadow = "0 0 18px #fff, 0 0 " + (18 + lv * 26).toFixed(0) + "px rgba(255,255,255,.7)";
      } else if (d.type === "live") {
        EN.bass = clamp01(p.bass);
        EN.mid = clamp01(p.mid);
        EN.high = clamp01(p.treble);
        EN.level = clamp01(p.level);
        EN.bpm = Number(p.bpm) || 0;
        liveAt = performance.now();
        if (typeof p.playing === "boolean") S.playing = p.playing;
      }
    } catch (e) { reportErr(e); }
  });

  /* ---------- 能量：有 live 用 live，没有就用时间合成（验收器只发 init/tick） ---------- */
  function energy(dt) {
    var now = performance.now();
    var hasLive = (now - liveAt) < 3000;
    var bpm = (hasLive && EN.bpm > 0) ? EN.bpm : 120;
    var ph = (S.t * bpm / 60) % 1;
    if (!isFinite(ph) || ph < 0) ph = 0;
    var env = Math.exp(-ph * 4.5);
    var decay = Math.pow(0.0001, dt);
    beatPulse *= decay;

    var tb, tm, th;
    if (hasLive) {
      tb = Math.min(1.2, EN.bass * 0.78 + env * 0.35 * (0.4 + EN.bass) + beatPulse * 0.18);
      tm = Math.min(1.2, EN.mid * 0.9 + env * 0.12 + beatPulse * 0.1);
      th = Math.min(1.2, EN.high * 0.95 + env * 0.08);
    } else {
      tb = 0.30 + 0.44 * env + 0.14 * (Math.sin(S.t * 1.7) * 0.5 + 0.5) + beatPulse * 0.16;
      tm = 0.24 + 0.30 * env + 0.12 * (Math.cos(S.t * 1.1) * 0.5 + 0.5);
      th = 0.20 + 0.26 * env + 0.10 * (Math.sin(S.t * 2.3) * 0.5 + 0.5);
    }
    tb = Math.min(1.25, tb * sens); tm = Math.min(1.25, tm * sens); th = Math.min(1.25, th * sens);

    var k = 1 - Math.pow(0.0009, dt);   /* 帧率无关的平滑 */
    eBass += (tb - eBass) * k;
    eMid += (tm - eMid) * k;
    eHigh += (th - eHigh) * k;
  }

  /* ==================================================================
     8) 歌词
     ================================================================== */
  function idxAt(t) {
    var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (a[m].t <= t + 0.02) { best = m; lo = m + 1; } else hi = m - 1;
    }
    return best;
  }

  function syncLyric(dt) {
    var i = idxAt(S.t);
    if (i !== drawnIdx) {
      drawnIdx = i;
      S.idx = i;
      var cur = (i >= 0) ? S.lines[i] : null;
      var prev = (i > 0) ? S.lines[i - 1] : null;
      var next = S.lines[i + 1] || null;
      var has = S.lines.length > 0;

      try {
        if (E.lyricPrev) {
          E.lyricPrev.textContent = prev ? pad(i - 1) + " // " + prev.text.toUpperCase()
            : (has ? "00 // SIGNAL ACQUIRED" : "00 // NO LYRICS");
        }
        if (E.lyricNext) {
          E.lyricNext.textContent = next ? pad(i + 1) + " // " + next.text.toUpperCase()
            : (has ? "99 // OUTRO" : "");
        }
        if (E.lyricSub) {
          var meta = artists ? "  //  " + artists : "";
          E.lyricSub.textContent = has ? pad(i < 0 ? 0 : i) + " / " + pad(S.lines.length) + meta
            : "\u8FD9\u9996\u6B4C\u6CA1\u6709\u6B4C\u8BCD";
        }
      } catch (e) { reportErr(e); }

      decodeTarget = cur ? cur.text.toUpperCase() : (has ? "" : "NO LYRICS IN THIS SIGNAL");
      decodeProgress = 0;
      decodeShown = "\u0000";
      spatialTransition = 0;
    }

    /* 数码解码：时间驱动，不随帧率漂移 */
    if (decodeProgress < 1) {
      decodeProgress = Math.min(1, decodeProgress + dt / 0.34);
      var shown = decodeTarget;
      if (decodeProgress < 1) {
        var n = decodeTarget.length;
        var lock = Math.floor(decodeProgress * n);
        var out = "";
        for (var k = 0; k < n; k++) {
          var ch = decodeTarget.charAt(k);
          if (ch === " ") out += " ";
          else if (k < lock) out += ch;
          else out += GLITCH.charAt((Math.random() * GLITCH.length) | 0);
        }
        shown = out;
      }
      if (shown !== decodeShown) {
        decodeShown = shown;
        if (E.lyricCurrent) E.lyricCurrent.textContent = shown;
        if (E.lyricPositiveEcho) E.lyricPositiveEcho.textContent = shown;
      }
    }
  }

  /* ==================================================================
     9) 每帧：3D 空间机位 + 正反蒙版
     ================================================================== */
  var ptrX = 0, ptrY = 0;
  var lastTextAt = -1, lastBarAt = -1;

  function renderStage() {
    var t = clock;
    var rm = RM ? 0.22 : 1;
    var ease = 1 - Math.pow(1 - spatialTransition, 3);
    var shakeOn = window.__liziShake !== false;
    var bK = shakeOn ? eBass : 0, mK = shakeOn ? eMid : 0, hK = shakeOn ? eHigh : 0;

    /* --- A. 机位 --- */
    var camY = (-10 + Math.sin(t * 0.9) * 5 - ptrX * 9 - bK * 4) * rm;
    var camX = (4 + Math.cos(t * 0.7) * 3 + ptrY * 7 + (bK > 0.55 ? 3 : 0)) * rm;
    var camZ = Math.sin(t * 0.5) * 1.2 * rm;

    if (E.rightTypographyStage) {
      E.rightTypographyStage.style.transform =
        "rotateY(" + camY.toFixed(2) + "deg) rotateX(" + camX.toFixed(2) + "deg) rotateZ(" + camZ.toFixed(2) + "deg)";
    }
    if (E.hudRig) {
      E.hudRig.style.transform =
        "rotateY(" + (camY * 0.65).toFixed(2) + "deg) rotateX(" + (camX * 0.65).toFixed(2) + "deg)";
    }

    var activeZ = -140 * (1 - ease) + bK * 48 * rm;
    if (E.lyricActivePlane) {
      E.lyricActivePlane.style.transform =
        "translate3d(" + (-bK * 10 * rm).toFixed(1) + "px,0px," + activeZ.toFixed(1) +
        "px) rotateX(" + ((1 - ease) * -35 * rm).toFixed(1) + "deg)";
    }
    if (E.lyricSubPlane) {
      E.lyricSubPlane.style.transform =
        "translate3d(" + ((1 - ease) * 40 * rm).toFixed(1) + "px,0px," +
        (-90 * (1 - ease) + 32 + mK * 28 * rm).toFixed(1) + "px)";
    }
    if (E.lyricPrevPlane) {
      E.lyricPrevPlane.style.transform =
        "translate3d(0px," + (-4 - (1 - ease) * 12).toFixed(1) + "px," +
        (-110 - (1 - ease) * 60).toFixed(1) + "px) rotateX(12deg)";
    }
    if (E.lyricNextPlane) {
      E.lyricNextPlane.style.transform =
        "translate3d(0px," + ((1 - ease) * 14).toFixed(1) + "px," +
        (-210 + ease * 125).toFixed(1) + "px) rotateX(-14deg)";
    }
    if (E.titleSpatialPlane) {
      E.titleSpatialPlane.style.transform = "translate3d(0px,0px," + (25 + bK * 22 * rm).toFixed(1) + "px)";
    }

    /* --- B. 正反蒙版 --- */
    var mainBar = E.lyricInvertBarMain, subSlash = E.lyricInvertBarSub;
    if (rightAnimMode === "cyber") {
      var p1 = (Math.sin(t * 2.2) * 0.5 + 0.5) * 68;
      var w1 = 18 + eBass * 38 + (1 - ease) * 40;
      if (mainBar) {
        mainBar.style.display = "block";
        mainBar.style.left = p1.toFixed(1) + "%";
        mainBar.style.width = Math.min(100 - p1, w1).toFixed(1) + "%";
      }
      if (subSlash) {
        subSlash.style.display = "block";
        var p2 = (Math.cos(t * 3.1) * 0.5 + 0.5) * 78;
        subSlash.style.left = p2.toFixed(1) + "%";
        subSlash.style.width = (10 + eHigh * 22).toFixed(1) + "%";
      }
      var slit = (Math.sin(t * 4) * 0.5 + 0.5) * 55;
      if (E.lyricPositiveEcho) {
        E.lyricPositiveEcho.style.clipPath =
          "inset(" + slit.toFixed(0) + "% 0 " + (100 - slit - 28).toFixed(0) + "% 0)";
        E.lyricPositiveEcho.style.transform = "translateX(" + (bK * 8).toFixed(1) + "px)";
      }
      if (E.lyricActivePlane) E.lyricActivePlane.style.clipPath = "none";
    } else if (rightAnimMode === "glitch") {
      var fullW = eBass > 0.48 ? 92 : (35 + eMid * 45);
      var startL = eBass > 0.48 ? 4 : ((Math.floor(t * 6) % 3) * 24);
      if (mainBar) {
        mainBar.style.display = "block";
        mainBar.style.left = startL + "%";
        mainBar.style.width = Math.min(100 - startL, fullW) + "%";
      }
      if (subSlash) {
        subSlash.style.display = "block";
        subSlash.style.left = (100 - startL - 25) + "%";
        subSlash.style.width = "22%";
      }
      if (E.lyricPositiveEcho) {
        E.lyricPositiveEcho.style.clipPath = "inset(0 " + (100 - ease * 100).toFixed(0) + "% 0 0)";
      }
    } else {
      if (mainBar) {
        mainBar.style.display = "block";
        mainBar.style.left = ((1 - ease) * 85).toFixed(1) + "%";
        mainBar.style.width = (12 + eBass * 20).toFixed(1) + "%";
      }
      if (subSlash) subSlash.style.display = "none";
      var clipL = Math.max(0, (1 - ease) * 65 - eBass * 10);
      if (E.lyricActivePlane) {
        E.lyricActivePlane.style.clipPath = "polygon(" + clipL.toFixed(1) + "% 0%,100% 0%,100% 100%," +
          (clipL * 0.5).toFixed(1) + "% 100%)";
      }
      if (E.lyricPositiveEcho) {
        E.lyricPositiveEcho.style.clipPath = "polygon(0% 0%," + (35 + eMid * 50).toFixed(1) +
          "% 0%," + (20 + eMid * 50).toFixed(1) + "% 100%,0% 100%)";
        E.lyricPositiveEcho.style.transform = "translateX(-4px)";
      }
    }

    var ts = (Math.cos(t * 1.6) * 0.5 + 0.5) * 65;
    if (E.titleInvertMask) {
      E.titleInvertMask.style.left = ts.toFixed(1) + "%";
      E.titleInvertMask.style.width = (16 + eBass * 28).toFixed(1) + "%";
    }
    var ss = (Math.sin(t * 2.5 + 1.2) * 0.5 + 0.5) * 72;
    if (E.subInvertBar) {
      E.subInvertBar.style.left = ss.toFixed(1) + "%";
      E.subInvertBar.style.width = (14 + eMid * 24).toFixed(1) + "%";
    }
    if (E.hudTopInvertBar) {
      E.hudTopInvertBar.style.left = ((t * 28) % 82).toFixed(1) + "%";
      E.hudTopInvertBar.style.width = (12 + eHigh * 18).toFixed(1) + "%";
    }

    /* --- C. 三个方块 / 快门条 --- */
    var rotStep = shakeOn ? Math.floor(t * 4) * 90 : 0;
    if (E.beatSq1) E.beatSq1.style.transform = "scale(" + (1 + bK * 0.5).toFixed(2) + ") rotate(" + rotStep + "deg)";
    if (E.beatSq2) {
      E.beatSq2.style.transform = "scale(" + (1 + mK * 0.5).toFixed(2) + ") rotate(" + (-rotStep) + "deg)";
      E.beatSq2.style.backgroundColor = eBass > 0.52 ? "transparent" : "#ffffff";
      E.beatSq2.style.border = "2px solid #ffffff";
    }
    if (E.beatSq3) E.beatSq3.style.transform = "scale(" + (1 + hK * 0.5).toFixed(2) + ") rotate(" + rotStep + "deg)";
    if (E.energyBar) E.energyBar.style.width = Math.min(76, 38 + eBass * 42 * sens).toFixed(1) + "%";
    if (E.shutterSeg1) E.shutterSeg1.style.width = (8 + eHigh * 34).toFixed(0) + "px";
    if (E.shutterSeg2) E.shutterSeg2.style.width = (16 + eMid * 54).toFixed(0) + "px";

    /* --- D. 右上 HUD 的 Z 深度 --- */
    if (E.hudFrame1) E.hudFrame1.style.transform = "translate3d(" + (-bK * 12).toFixed(1) + "px,0px," + (-30 + bK * 25).toFixed(1) + "px)";
    if (E.hudFrame2) E.hudFrame2.style.transform = "translate3d(" + (mK * 18).toFixed(1) + "px," + (-bK * 14).toFixed(1) + "px," + (45 + hK * 40).toFixed(1) + "px)";
    if (E.hudCrosshair) E.hudCrosshair.style.transform = "rotate(" + (shakeOn ? Math.floor(t * 8) * 45 : 0) + "deg) scale(" + (0.85 + hK * 0.5).toFixed(2) + ")";
    if (E.hudFrame3) E.hudFrame3.style.transform = "translate3d(" + (-bK * 22).toFixed(1) + "px,0px," + (20 + bK * 35).toFixed(1) + "px)";
    if (E.hudFrame4) E.hudFrame4.style.transform = "translate3d(0px," + (-mK * 20).toFixed(1) + "px," + (-25 + mK * 35).toFixed(1) + "px)";
    if (E.hudFrame5) E.hudFrame5.style.transform = "translate3d(" + (hK * 22).toFixed(1) + "px,0px," + (35 + hK * 30).toFixed(1) + "px)";
    if (E.hudFrame7) E.hudFrame7.style.transform = "translate3d(0px," + (bK * 16).toFixed(1) + "px,-45px)";

    /* --- E. 文字类：约 11Hz 更新，省主线程 --- */
    if (t - lastTextAt > 0.09) {
      lastTextAt = t;
      try {
        if (E.lyricTimecode) E.lyricTimecode.textContent = "TC // " + fmtTime(S.t);
        if (E.hudWindowCoord) {
          E.hudWindowCoord.textContent = "CAM.3D // Z:" + Math.round(activeZ) + " RY:" + Math.round(camY) + "\u00B0";
        }
        if (E.hudCellVal1) E.hudCellVal1.textContent = "0x" + Math.floor(16 + eBass * 239).toString(16).toUpperCase();
        if (E.hudCellVal2) E.hudCellVal2.textContent = "0x" + Math.floor(16 + eMid * 239).toString(16).toUpperCase();
        if (E.hudCellVal3) E.hudCellVal3.textContent = "0x" + Math.floor(16 + eHigh * 239).toString(16).toUpperCase();
        if (E.hudPeakDb) E.hudPeakDb.textContent = "-" + (4.5 - eBass * 4.1).toFixed(1) + " dB";
        if (E.hudVelReadout) E.hudVelReadout.textContent = (1 + eBass * 0.85).toFixed(3) + "x";
        if (E.bassReadout) E.bassReadout.textContent = Math.round(38 + eBass * 185) + " Hz";
        if (E.midReadout) E.midReadout.textContent = (eBass * 18).toFixed(1) + " px";
        if (E.bpmReadout) E.bpmReadout.textContent = ((EN.bpm > 0) ? EN.bpm : 128).toFixed(1);
      } catch (e) { reportErr(e); }
    }

    /* --- F. 频谱条：约 18Hz --- */
    if (t - lastBarAt > 0.055) {
      lastBarAt = t;
      for (var i = 0; i < bars.length; i++) {
        var v = clamp01(0.18 + eBass * 0.5 * Math.abs(Math.sin(t * 2.6 + i * 0.35)) + eHigh * 0.5 * Math.abs(Math.cos(t * 3.1 + i * 0.21)));
        bars[i].style.height = Math.max(14, Math.min(100, v * 100)) + "%";
        bars[i].style.opacity = (0.3 + v * 0.7).toFixed(2);
      }
    }
  }

  /* ==================================================================
     10) 主循环
     ================================================================== */
  function frame(now) {
    requestAnimationFrame(frame);
    var js0 = performance.now();
    try {
      var dt = (now - lastNow) / 1000;
      lastNow = now;
      if (!isFinite(dt) || dt <= 0) dt = 1 / 60;
      if (dt > 0.1) dt = 0.1;

      clock += dt;
      spatialTransition = Math.min(1, spatialTransition + dt * 4.2);
      S.frames++;

      /* tick 是 15Hz：两次之间自己外推，断流超过 120ms 就不外推了 */
      if (tickSeen) {
        var extra = (performance.now() - tickAt) / 1000;
        if (!isFinite(extra) || extra < 0) extra = 0;
        if (extra > 0.12) extra = 0.12;
        S.t = tickT + (S.playing ? extra : 0);
      }

      energy(dt);
      syncLyric(dt);
      renderStage();

      var drew = glDraw(eBass, eMid, eHigh);
      if (ctx2) ctx2.clearRect(0, 0, W, H);
      var shk = window.__liziShake === false ? 0 : 1;
      if (!drew) fallbackBg(eBass * shk, eMid * shk, eHigh * shk);
      else drawWave(eBass, eMid, eHigh);
    } catch (e) { reportErr(e); }
    S.js = performance.now() - js0;
  }

  /* ==================================================================
     11) 交互：调参 / 主题 / 视差 / activity / 空格
     ================================================================== */
  var actAt = 0;
  function pushActivity() {
    var now = Date.now();
    if (now - actAt < 150) return;
    actAt = now;
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
  }

  window.addEventListener("pointermove", function (e) {
    ptrX = (e.clientX / (window.innerWidth || 1) - 0.5) * 2;
    ptrY = (e.clientY / (window.innerHeight || 1) - 0.5) * 2;
    if (E.topbar) E.topbar.classList.add("is-hot");
    pushActivity();
  }, { passive: true });

  window.addEventListener("pointerleave", function () {
    if (E.topbar) E.topbar.classList.remove("is-hot");
  }, { passive: true });

  window.addEventListener("keydown", function (e) {
    if (!e) return;
    if (e.key === " " || e.code === "Space") {
      try { e.preventDefault(); } catch (x) {}
      try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch (x) {}
    }
    pushActivity();
  });

  if (E.sensitivitySlider) {
    E.sensitivitySlider.addEventListener("input", function () {
      var v = parseFloat(E.sensitivitySlider.value);
      if (isFinite(v)) {
        sens = v;
        if (E.sensitivityVal) E.sensitivityVal.textContent = v.toFixed(1) + "x";
      }
    });
  }

  if (E.morphModeSelect) {
    E.morphModeSelect.addEventListener("change", function () {
      morphMode = E.morphModeSelect.value;
      modeIdx = morphMode === "orbital" ? 1 : (morphMode === "helix" ? 2 : 0);
    });
  }

  if (E.rightAnimSelect) {
    E.rightAnimSelect.addEventListener("change", function () {
      rightAnimMode = E.rightAnimSelect.value;
    });
  }

  function setTheme(name) {
    themeIdx = name === "green" ? 1 : (name === "crimson" ? 2 : 0);
    try { document.body.setAttribute("data-theme", name); } catch (e) {}
    var map = { blue: E.themeBlueBtn, green: E.themeGreenBtn, crimson: E.themeCrimsonBtn };
    for (var k in map) {
      if (!map[k]) continue;
      if (k === name) map[k].classList.add("on"); else map[k].classList.remove("on");
    }
  }
  if (E.themeBlueBtn) E.themeBlueBtn.addEventListener("click", function () { setTheme("blue"); });
  if (E.themeGreenBtn) E.themeGreenBtn.addEventListener("click", function () { setTheme("green"); });
  if (E.themeCrimsonBtn) E.themeCrimsonBtn.addEventListener("click", function () { setTheme("crimson"); });

  /* ==================================================================
     12) 启动：先 ready，重活全部推迟
     ================================================================== */
  resize();
  requestAnimationFrame(function () {
    try { glInit(); } catch (e) { reportErr(e); }
    try {
      var img = E.sourceArtworkTex;
      if (img) {
        if (img.complete && img.naturalWidth) glUpload(img);
        else {
          img.addEventListener("load", function () { glUpload(img); });
          img.addEventListener("error", function () { /* 素材丢了就用兜底底图 */ });
        }
      }
    } catch (e) { reportErr(e); }
  });
  requestAnimationFrame(frame);
})();
