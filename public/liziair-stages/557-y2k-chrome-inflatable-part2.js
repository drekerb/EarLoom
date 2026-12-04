

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '千禧液态气球',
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

  /* =====================================================================
     557 · 千禧液态气球 / y2k-chrome-inflatable
     Y2K inflatable chrome bubble letters + acid laser sticker space
     ===================================================================== */

  var RM = false;
  try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { }

  var DEFAULT_ACCENT = [255, 92, 210];
  var S = {
    lines: [], idx: -1, t: 0, playing: true,
    frames: 0, js: 0, err: "",
    accent: DEFAULT_ACCENT.slice(),
    song: { name: "", artists: "" }
  };

  /* ---------- 1) self-check port: top level, unconditional ---------- */
  window.__stage = function () {
    var i = S.idx;
    return {
      lines: S.lines.length,
      idx: i,
      t: S.t,
      playing: !!S.playing,
      frames: S.frames,
      js: Math.round(S.js * 100) / 100,
      err: S.err,
      text: (i >= 0 && S.lines[i] && S.lines[i].text) ? String(S.lines[i].text) : "",
      gl: true,
      rm: RM
    };
  };

  /* ---------- 2) ready: first rAF, once only ---------- */
  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) { }
    setTimeout(boot, 30);
  }
  requestAnimationFrame(sendReady);
  setTimeout(sendReady, 800);

  /* ---------- error reporting (throttled) ---------- */
  var lastErrAt = 0;
  function reportErr(e) {
    var msg = String((e && e.message) || e || "error");
    S.err = msg;
    var n = Date.now();
    if (n - lastErrAt > 1000) {
      lastErrAt = n;
      try { console.error("[557]", e); } catch (_) { }
    }
  }

  /* ---------- helpers ---------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function pad2(n) { n = Math.floor(n); return n < 10 ? "0" + n : "" + n; }
  function easeOutBack(x) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rnd = mulberry32(5572000);

  function linGrad(ctx, x0, y0, x1, y1, stops) {
    var g;
    try { g = ctx.createLinearGradient(x0, y0, x1, y1); } catch (e) { return "#ffffff"; }
    if (!g) return "#ffffff";
    for (var i = 0; i < stops.length; i++) {
      try { g.addColorStop(stops[i][0], stops[i][1]); } catch (e) { }
    }
    return g;
  }
  function radGrad(ctx, x, y, r0, r1, stops) {
    var g;
    try { g = ctx.createRadialGradient(x, y, r0, x, y, r1); } catch (e) { return "#ffffff"; }
    if (!g) return "#ffffff";
    for (var i = 0; i < stops.length; i++) {
      try { g.addColorStop(stops[i][0], stops[i][1]); } catch (e) { }
    }
    return g;
  }
  function cv2d(w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  /* ---------- 3) DOM ---------- */
  var cv = document.getElementById("gl");
  var lyr = document.getElementById("lyr");
  var lyrWrap = document.getElementById("lyrWrap");
  var emptyEl = document.getElementById("empty");
  var emptyBig = document.getElementById("emptyBig");
  var emptySub = document.getElementById("emptySub");
  var tcEl = document.getElementById("tc");
  var songEl = document.getElementById("songName");
  var bpmEl = document.getElementById("bpmTxt");
  var energyEl = document.getElementById("energyTxt");

  var W = 1440, H = 900, DPR = 1;
  function resizeAll() {
    W = window.innerWidth || 1440;
    H = window.innerHeight || 900;
    if (!isFinite(W) || W <= 0) W = 1440;
    if (!isFinite(H) || H <= 0) H = 900;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    if (renderer && camera) {
      try {
        renderer.setPixelRatio(DPR);
        renderer.setSize(W, H, false);
        camera.aspect = W / H;
        camera.updateProjectionMatrix();
        resizeTargets();
      } catch (e) { reportErr(e); }
    }
  }
  window.addEventListener("resize", resizeAll, { passive: true });
  resizeAll();

  /* ---------- 4) lyrics data ---------- */
  var charsInfo = [];
  var curIdx = -2;
  var hasTick = false;

  function normLines(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var l = raw[i];
      if (!l || typeof l !== "object") continue;
      var tt = Number(l.t); if (!isFinite(tt)) tt = 0;
      var dd = Number(l.dur); if (!isFinite(dd) || dd < 0) dd = 0;
      var tx = (l.text == null) ? "" : String(l.text);
      var cs = (Array.isArray(l.chars) && l.chars.length) ? l.chars : null;
      out.push({ t: tt, dur: dd, text: tx, chars: cs });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  function idxAt(t) {
    var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (a[m] && a[m].t <= t + 0.02) { best = m; lo = m + 1; } else hi = m - 1;
    }
    return best;
  }

  function lineTimes(line) {
    var text = (line && line.text) ? line.text : "";
    var arr;
    try { arr = Array.from(text); } catch (e) { arr = text.split(""); }
    var n = arr.length, out = new Array(n), i;
    var cs = line ? line.chars : null;
    if (cs && cs.length) {
      var c0 = cs[0] ? Number(cs[0].t) : NaN;
      var rel = isFinite(c0) && c0 < line.t - 0.08;
      for (i = 0; i < n; i++) {
        var j = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
        var rec = cs[j] || null;
        var ct = rec ? Number(rec.t) : NaN;
        out[i] = isFinite(ct) ? (rel ? line.t + ct : ct) : null;
      }
      return out;
    }
    var d = (line && line.dur > 0) ? line.dur : 3.4;
    for (i = 0; i < n; i++) out[i] = line.t + d * 0.9 * (i / Math.max(1, n));
    return out;
  }

  function renderLine(i) {
    lyr.innerHTML = "";
    charsInfo = [];
    var line = S.lines[i];
    if (!line) return;
    var arr;
    try { arr = Array.from(line.text || ""); } catch (e) { arr = String(line.text || "").split(""); }
    var times = lineTimes(line);
    var frag = document.createDocumentFragment();
    for (var k = 0; k < arr.length; k++) {
      var c = arr[k];
      if (c === "\n" || c === "\r") continue;
      var sp = document.createElement("span");
      sp.className = "ch";
      var ch = (c === " " || c === "\t") ? " " : c;
      sp.textContent = ch;
      sp.setAttribute("data-c", ch);
      frag.appendChild(sp);
      charsInfo.push({ el: sp, t: times[k], on: false });
    }
    lyr.appendChild(frag);
  }

  function syncLine() {
    var i = idxAt(S.t);
    if (i !== curIdx) {
      curIdx = i;
      S.idx = i;
      renderLine(i);
      onLineChange();
    } else {
      S.idx = i;
    }
    return i;
  }

  function updateChars(nowSec) {
    var line = S.lines[S.idx];
    if (!line || !charsInfo.length) {
      lyr.style.transform = "";
      return;
    }
    var tp = S.t;
    var pulse = beatPulse;
    var wob = RM ? 0.25 : 1;
    for (var i = 0; i < charsInfo.length; i++) {
      var o = charsInfo[i];
      if (!o || !o.el) continue;
      var ct = (o.t == null) ? line.t : o.t;
      var p = (tp - ct) / 0.42;
      if (!isFinite(p) || p < 0) p = 0; else if (p > 1.6) p = 1.6;
      var reveal = p <= 0 ? 0.44 : easeOutBack(Math.min(1, p));
      var on = tp >= ct - 0.001;
      var wobble = Math.sin(nowSec * 2.9 + i * 0.9) * 0.036 * wob;
      var bob = Math.sin(nowSec * 2.2 + i * 0.62) * 2.4 * wob;
      var sq = pulse * (0.15 + 0.055 * Math.sin(i * 1.7));
      var sx = reveal * (1 + wobble + sq);
      var sy = reveal * (1 - wobble - sq * 0.72);
      var op = on ? 1 : 0.15;
      var rot = on ? Math.sin(nowSec * 1.6 + i * 0.8) * 1.5 * wob : -5;
      var ty = on ? bob : bob + 8;
      o.el.style.opacity = op.toFixed(3);
      o.el.style.transform = "translateY(" + ty.toFixed(2) + "px) rotate(" + rot.toFixed(2) + "deg) scale(" + sx.toFixed(3) + "," + sy.toFixed(3) + ")";
    }
    var syL = 1 - pulse * 0.06 * wob;
    var sxL = 1 + pulse * 0.05 * wob;
    lyr.style.transform = "scale(" + sxL.toFixed(3) + "," + syL.toFixed(3) + ")";
  }

  function setEmpty(on, big, sub) {
    if (big) emptyBig.textContent = big;
    if (sub) emptySub.textContent = sub;
    if (on) emptyEl.classList.add("on"); else emptyEl.classList.remove("on");
    lyrWrap.style.opacity = on ? "0" : "1";
  }

  /* ---------- 5) HUD ---------- */
  var lastTc = "";
  var shownBpm = 0;
  function updateHud() {
    var tt = Math.max(0, num(S.t, 0));
    var mm = Math.floor(tt / 60), ss = Math.floor(tt % 60), ff = Math.floor((tt * 24) % 24);
    var s = pad2(mm) + ":" + pad2(ss) + ":" + pad2(ff);
    if (s !== lastTc) { lastTc = s; if (tcEl) tcEl.textContent = s; }
    if (energyEl) energyEl.textContent = Math.min(1, liveLevel).toFixed(2);
  }

  /* ---------- 6) accent ---------- */
  function parseAccent(a) {
    if (!Array.isArray(a) || a.length < 3) return DEFAULT_ACCENT.slice();
    var r = Math.round(num(a[0], NaN)), g = Math.round(num(a[1], NaN)), b = Math.round(num(a[2], NaN));
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return DEFAULT_ACCENT.slice();
    r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
    if (r + g + b <= 8) return DEFAULT_ACCENT.slice();
    return [r, g, b];
  }
  function applyAccent() {
    var a = S.accent;
    try {
      var root = document.documentElement.style;
      root.setProperty("--accent", "rgb(" + a[0] + "," + a[1] + "," + a[2] + ")");
      root.setProperty("--accent-soft", "rgba(" + a[0] + "," + a[1] + "," + a[2] + ",0.55)");
    } catch (e) { }
    if (bgMat && bgMat.uniforms && bgMat.uniforms.uAccent) {
      try { bgMat.uniforms.uAccent.value.setRGB(a[0] / 255, a[1] / 255, a[2] / 255); } catch (e) { }
    }
  }

  /* ---------- 7) live state ---------- */
  var beatPulse = 0;
  var liveLevel = 0, liveBass = 0, liveMid = 0, liveTreble = 0;
  var lineFlash = 0, pixelT = 0;

  /* ---------- 8) messages ---------- */
  var lastActivity = 0;
  function sendActivity() {
    var n = Date.now();
    if (n - lastActivity < 130) return;
    lastActivity = n;
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) { }
  }
  window.addEventListener("mousemove", sendActivity, { passive: true });
  window.addEventListener("touchmove", sendActivity, { passive: true });
  window.addEventListener("pointerdown", sendActivity, { passive: true });

  window.addEventListener("keydown", function (ev) {
    if (!ev) return;
    if (ev.code === "Space" || ev.key === " " || ev.keyCode === 32) {
      try { ev.preventDefault(); } catch (e) { }
      try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch (e) { }
      sendActivity();
    }
  }, { passive: false });

  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || d.__c100 !== 1) return;
    var p = d.payload || {};
    try {
      if (d.type === "init") {
        S.err = "";
        var song = (p.song && typeof p.song === "object") ? p.song : {};
        var artists = song.artists;
        if (Array.isArray(artists)) artists = artists.join(" / ");
        else artists = (artists == null) ? "" : String(artists);
        S.song = {
          name: song.name ? String(song.name) : "",
          artists: artists || ""
        };

        S.accent = parseAccent(p.accent);
        applyAccent();

        S.lines = normLines(p.lines);
        S.idx = -1;
        curIdx = -2;
        charsInfo = [];
        lyr.innerHTML = "";
        S.playing = (typeof p.playing === "boolean") ? p.playing : true;

        if (songEl) {
          var nm = S.song.name || "UNTITLED";
          if (nm.length > 26) nm = nm.slice(0, 26) + "…";
          songEl.textContent = S.song.artists ? (nm + " / " + S.song.artists) : nm;
        }

        if (S.lines.length === 0) {
          setEmpty(true, "NO LYRICS", "这首歌没有歌词 · 让镀铬泡泡替它发声");
        } else {
          setEmpty(false);
        }

        if (typeof song.duration === "number" && song.duration > 0) { /* duration kept for HUD-free use */ }
        lineFlash = Math.max(lineFlash, 0.45);
        syncLine();

      } else if (d.type === "tick") {
        var t = Number(p.time);
        if (isFinite(t)) {
          S.t = t;
          hasTick = true;
          syncLine();
        }
        if (typeof p.playing === "boolean") S.playing = p.playing;

      } else if (d.type === "beat") {
        var lv = clamp(num(p.level, 0.6), 0, 1);
        beatPulse = Math.max(beatPulse, lv);
        liveLevel = Math.max(liveLevel, lv);
        if (typeof p.index !== "number" || p.index >= 0) onBeat(lv);

      } else if (d.type === "live") {
        liveLevel = clamp(num(p.level, liveLevel), 0, 1);
        liveBass = clamp(num(p.bass, liveBass), 0, 1);
        liveMid = clamp(num(p.mid, liveMid), 0, 1);
        liveTreble = clamp(num(p.treble, liveTreble), 0, 1);
        var bpm = Math.round(num(p.bpm, 0));
        if (bpm > 0 && bpm !== shownBpm) {
          shownBpm = bpm;
          if (bpmEl) bpmEl.textContent = String(bpm);
        }
        if (typeof p.playing === "boolean") S.playing = p.playing;
      }
    } catch (e) {
      reportErr(e);
    }
  });

  /* =====================================================================
     3D world: chrome inflatables, laser stickers, fisheye post stack
     ===================================================================== */

  var renderer = null, scene = null, camera = null;
  var world = null;
  var envTex = null;
  var booted = false, bootFailed = false;

  var wobbleMats = [];
  var floaters = [];
  var stickerSprites = [];
  var laserMeshes = [];
  var flarePool = [];
  var flareAnchors = [];
  var glitter = null;
  var bgMat = null;
  var floorMesh = null;
  var bigWord = null;

  var postScene = null, postCam = null, postQuad = null;
  var rtScene = null, rtA = null, rtB = null;
  var postMat = null, brightMat = null, blurMat = null;

  var camT = 0, camKick = 0, camKickV = 0, orbitA = 0, orbitTarget = 0;

  var VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }";

  var BG_FRAG = [
    "varying vec2 vUv;",
    "uniform float uTime;",
    "uniform vec3 uAccent;",
    "float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }",
    "void main(){",
    "  vec2 uv = vUv;",
    "  vec3 col = mix(vec3(0.004,0.002,0.018), vec3(0.045,0.005,0.100), smoothstep(0.0,1.0,uv.y));",
    "  float band = sin(uv.y*21.0 + sin(uv.x*8.0 + uTime*0.33)*1.7 + uTime*0.14);",
    "  col += vec3(0.014,0.002,0.032) * smoothstep(0.5,1.0,band);",
    "  float g1 = exp(-9.0*length((uv-vec2(0.16,0.21))*vec2(1.3,1.0)));",
    "  col += uAccent * 0.45 * g1;",
    "  float g2 = exp(-9.5*length((uv-vec2(0.87,0.77))*vec2(1.2,1.0)));",
    "  col += vec3(0.04,0.70,1.0) * 0.45 * g2;",
    "  float g3 = exp(-11.0*length(uv-vec2(0.62,0.06)));",
    "  col += vec3(0.62,1.0,0.12) * 0.32 * g3;",
    "  float g4 = exp(-12.0*length(uv-vec2(0.44,0.93)));",
    "  col += vec3(0.72,0.18,0.95) * 0.16 * g4;",
    "  vec2 gd = abs(fract(uv*vec2(26.0,15.0))-0.5);",
    "  float grid = smoothstep(0.487,0.5,max(gd.x,gd.y));",
    "  col += vec3(0.20,0.45,0.65) * grid * 0.036;",
    "  col += (hash21(uv*vec2(1000.0,600.0)+uTime*3.0)-0.5)*0.012;",
    "  gl_FragColor = vec4(col,1.0);",
    "}"
  ].join("\n");

  var POST_FRAG = [
    "precision highp float;",
    "uniform sampler2D tDiffuse;",
    "uniform sampler2D tBloom;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform float uPixel;",
    "uniform float uFlash;",
    "uniform float uBass;",
    "uniform float uRM;",
    "varying vec2 vUv;",
    "float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }",
    "void main(){",
    "  vec2 uv = vUv;",
    "  vec2 c = uv - 0.5;",
    "  vec2 ca = vec2(c.x*(uRes.x/uRes.y), c.y);",
    "  float r2 = dot(ca,ca);",
    "  float fisheye = 0.17 + 0.21*(1.0-uRM*0.65);",
    "  vec2 duv = uv + c*(fisheye*r2*2.2);",
    "  if (uPixel > 1.5){",
    "    vec2 bs = vec2(uPixel)/uRes;",
    "    duv = (floor(duv/bs)+0.5)*bs;",
    "  }",
    "  vec2 dir = duv - 0.5;",
    "  float dl = length(dir)+0.0001;",
    "  vec2 nd = dir/dl;",
    "  float ab = (0.0009 + 0.0042*r2)*(1.0 + uBass*0.7);",
    "  vec3 col;",
    "  col.r = texture2D(tDiffuse, duv + nd*ab).r;",
    "  col.g = texture2D(tDiffuse, duv).g;",
    "  col.b = texture2D(tDiffuse, duv - nd*ab).b;",
    "  vec3 bloom = texture2D(tBloom, duv).rgb;",
    "  col += bloom*(0.46 + uFlash*0.5);",
    "  col += uFlash*vec3(0.05,0.012,0.06);",
    "  float scan = 0.972 + 0.028*sin(uv.y*uRes.y*1.35 + uTime*6.0);",
    "  col *= scan;",
    "  float grain = hash21(uv*uRes + vec2(uTime*61.0,uTime*37.0))-0.5;",
    "  col += grain*0.042;",
    "  float vig = smoothstep(1.06,0.18,length(c*vec2(1.0,0.92)));",
    "  col *= mix(1.0,vig,0.62);",
    "  float lum = dot(col, vec3(0.2126,0.7152,0.0722));",
    "  col = mix(vec3(lum), col, 1.16);",
    "  col = pow(max(col,vec3(0.0)), vec3(0.4545));",
    "  gl_FragColor = vec4(col,1.0);",
    "}"
  ].join("\n");

  var BRIGHT_FRAG = [
    "precision highp float;",
    "uniform sampler2D tDiffuse;",
    "varying vec2 vUv;",
    "void main(){",
    "  vec3 c = texture2D(tDiffuse,vUv).rgb;",
    "  float l = dot(c,vec3(0.2126,0.7152,0.0722));",
    "  float t = smoothstep(0.48,1.15,l);",
    "  gl_FragColor = vec4(c*t,1.0);",
    "}"
  ].join("\n");

  var BLUR_FRAG = [
    "precision highp float;",
    "uniform sampler2D tDiffuse;",
    "uniform vec2 uDir;",
    "varying vec2 vUv;",
    "void main(){",
    "  vec3 s = vec3(0.0);",
    "  s += texture2D(tDiffuse, vUv + uDir*4.0).rgb*0.028;",
    "  s += texture2D(tDiffuse, vUv + uDir*3.0).rgb*0.065;",
    "  s += texture2D(tDiffuse, vUv + uDir*2.0).rgb*0.121;",
    "  s += texture2D(tDiffuse, vUv + uDir*1.0).rgb*0.176;",
    "  s += texture2D(tDiffuse, vUv).rgb*0.220;",
    "  s += texture2D(tDiffuse, vUv - uDir*1.0).rgb*0.176;",
    "  s += texture2D(tDiffuse, vUv - uDir*2.0).rgb*0.121;",
    "  s += texture2D(tDiffuse, vUv - uDir*3.0).rgb*0.065;",
    "  s += texture2D(tDiffuse, vUv - uDir*4.0).rgb*0.028;",
    "  gl_FragColor = vec4(s,1.0);",
    "}"
  ].join("\n");

  /* ---------------- canvas textures ---------------- */

  function makeGridTex() {
    var c = cv2d(512, 512), g = c.getContext("2d");
    g.fillStyle = "#0d0316";
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = "rgba(255,79,208,0.60)";
    g.lineWidth = 2;
    var i;
    for (i = 0; i <= 512; i += 64) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
    }
    g.strokeStyle = "rgba(70,235,255,0.42)";
    g.lineWidth = 4;
    for (i = 0; i <= 512; i += 256) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
    }
    g.fillStyle = "rgba(255,255,255,0.9)";
    for (i = 0; i < 90; i++) {
      g.globalAlpha = 0.15 + rnd() * 0.6;
      g.fillRect(Math.floor(rnd() * 512), Math.floor(rnd() * 512), 2, 2);
    }
    g.globalAlpha = 1;
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(18, 18);
    try { tex.colorSpace = THREE.SRGBColorSpace; } catch (e) { }
    try { tex.anisotropy = 8; } catch (e) { }
    return tex;
  }

  function makeDotTex() {
    var c = cv2d(64, 64), g = c.getContext("2d");
    g.clearRect(0, 0, 64, 64);
    var rg = radGrad(g, 32, 32, 0, 31, [[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,240,255,0.95)"], [0.6, "rgba(255,120,240,0.35)"], [1, "rgba(255,120,240,0)"]]);
    g.fillStyle = rg;
    g.beginPath(); g.arc(32, 32, 31, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(32, 4); g.lineTo(32, 60); g.moveTo(4, 32); g.lineTo(60, 32); g.stroke();
    var tex = new THREE.CanvasTexture(c);
    try { tex.colorSpace = THREE.SRGBColorSpace; } catch (e) { }
    return tex;
  }

  function makeLaserTex() {
    var c = cv2d(512, 32), g = c.getContext("2d");
    g.clearRect(0, 0, 512, 32);
    var gr = linGrad(g, 0, 16, 512, 16, [
      [0, "rgba(255,255,255,0)"],
      [0.18, "rgba(220,255,140,0.85)"],
      [0.42, "rgba(255,255,255,1)"],
      [0.5, "rgba(255,255,255,1)"],
      [0.58, "rgba(255,255,255,1)"],
      [0.82, "rgba(220,255,140,0.85)"],
      [1, "rgba(255,255,255,0)"]
    ]);
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 32);
    g.globalCompositeOperation = "destination-in";
    var vg = linGrad(g, 0, 0, 0, 32, [
      [0, "rgba(0,0,0,0)"],
      [0.5, "rgba(0,0,0,1)"],
      [1, "rgba(0,0,0,0)"]
    ]);
    g.fillStyle = vg;
    g.fillRect(0, 0, 512, 32);
    g.globalCompositeOperation = "source-over";
    var tex = new THREE.CanvasTexture(c);
    try { tex.colorSpace = THREE.SRGBColorSpace; } catch (e) { }
    return tex;
  }

  function makeFlareTex() {
    var c = cv2d(512, 512), g = c.getContext("2d");
    g.clearRect(0, 0, 512, 512);
    g.save();
    g.translate(256, 256);
    var rg = radGrad(g, 0, 0, 0, 252, [
      [0, "rgba(255,255,255,1)"],
      [0.08, "rgba(255,250,255,1)"],
      [0.22, "rgba(255,190,250,0.75)"],
      [0.5, "rgba(255,90,225,0.25)"],
      [1, "rgba(140,60,255,0)"]
    ]);
    g.fillStyle = rg;
    g.beginPath(); g.arc(0, 0, 252, 0, Math.PI * 2); g.fill();

    var lg = linGrad(g, -256, 0, 256, 0, [
      [0, "rgba(255,255,255,0)"],
      [0.32, "rgba(255,220,255,0.55)"],
      [0.5, "rgba(255,255,255,1)"],
      [0.68, "rgba(255,220,255,0.55)"],
      [1, "rgba(255,255,255,0)"]
    ]);
    g.fillStyle = lg;
    g.fillRect(-256, -6, 512, 12);
    g.save();
    g.rotate(Math.PI * 0.5);
    var lg2 = linGrad(g, -256, 0, 256, 0, [
      [0, "rgba(255,255,255,0)"],
      [0.32, "rgba(190,240,255,0.5)"],
      [0.5, "rgba(255,255,255,1)"],
      [0.68, "rgba(190,240,255,0.5)"],
      [1, "rgba(255,255,255,0)"]
    ]);
    g.fillStyle = lg2;
    g.fillRect(-256, -5, 512, 10);
    g.restore();
    g.restore();
    var tex = new THREE.CanvasTexture(c);
    try { tex.colorSpace = THREE.SRGBColorSpace; } catch (e) { }
    return tex;
  }

  function makeStickerTex(kind) {
    var c = cv2d(256, 256), g = c.getContext("2d");
    g.clearRect(0, 0, 256, 256);

    if (kind === 0) {
      g.save();
      g.translate(128, 128);
      var gr = radGrad(g, 0, 0, 8, 122, [
        [0, "rgba(255,255,255,1)"],
        [0.25, "rgba(255,190,60,1)"],
        [0.62, "rgba(255,70,190,1)"],
        [1, "rgba(140,60,255,0.9)"]
      ]);
      g.beginPath();
      for (var i = 0; i < 28; i++) {
        var a = i / 28 * Math.PI * 2;
        var r = (i % 2 === 0) ? 118 : 47;
        var x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.fillStyle = gr;
      g.fill();
      g.lineWidth = 7;
      g.strokeStyle = "rgba(255,255,255,0.92)";
      g.stroke();
      g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2);
      g.fillStyle = "#ffffff"; g.fill();
      g.restore();

    } else if (kind === 1) {
      var face = radGrad(g, 96, 76, 20, 190, [
        [0, "rgba(255,255,210,1)"],
        [0.45, "rgba(255,224,60,1)"],
        [0.8, "rgba(255,120,200,1)"],
        [1, "rgba(190,60,255,1)"]
      ]);
      g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2);
      g.fillStyle = face; g.fill();
      g.lineWidth = 8; g.strokeStyle = "rgba(255,255,255,0.92)"; g.stroke();
      g.strokeStyle = "rgba(30,8,50,0.92)";
      g.lineWidth = 11;
      g.beginPath(); g.moveTo(82, 96); g.lineTo(106, 120); g.moveTo(106, 96); g.lineTo(82, 120); g.stroke();
      g.beginPath(); g.moveTo(150, 96); g.lineTo(174, 120); g.moveTo(174, 96); g.lineTo(150, 120); g.stroke();
      g.beginPath(); g.arc(128, 132, 56, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.9)";
      g.lineWidth = 5;
      g.beginPath(); g.arc(128, 128, 104, 3.55, 4.35); g.stroke();

    } else if (kind === 2) {
      g.save();
      g.translate(128, 128);
      var gr2 = linGrad(g, -120, -120, 120, 120, [
        [0, "rgba(90,245,255,1)"],
        [0.4, "rgba(255,255,255,1)"],
        [0.7, "rgba(255,120,240,1)"],
        [1, "rgba(200,255,70,1)"]
      ]);
      g.beginPath();
      g.moveTo(0, -122);
      g.quadraticCurveTo(20, -20, 122, 0);
      g.quadraticCurveTo(20, 20, 0, 122);
      g.quadraticCurveTo(-20, 20, -122, 0);
      g.quadraticCurveTo(-20, -20, 0, -122);
      g.closePath();
      g.fillStyle = gr2; g.fill();
      g.lineWidth = 7; g.strokeStyle = "rgba(255,255,255,0.9)"; g.stroke();
      g.fillStyle = "rgba(255,255,255,0.95)";
      g.beginPath(); g.arc(0, 0, 20, 0, Math.PI * 2); g.fill();
      g.restore();

    } else if (kind === 3) {
      g.fillStyle = "rgba(250,248,255,0.96)";
      g.fillRect(18, 58, 220, 140);
      g.fillStyle = "rgba(20,8,36,0.95)";
      var seed = 1, k;
      for (k = 0; k < 26; k++) {
        seed = (seed * 73 + 41) % 101;
        var bw = 2 + (seed % 7);
        var bx = 30 + k * 7.4;
        if (bx + bw > 226) break;
        g.fillRect(bx, 72, bw, 92);
      }
      g.fillStyle = "rgba(20,8,36,0.95)";
      g.font = "700 22px Arial, sans-serif";
      g.textAlign = "center";
      g.fillText("Y2K / 2000", 128, 190);
      g.strokeStyle = "rgba(255,70,200,0.9)";
      g.lineWidth = 5;
      g.strokeRect(18, 58, 220, 140);

    } else {
      g.save();
      g.translate(128, 128);
      g.rotate(-0.14);
      var gr3 = linGrad(g, 0, -80, 0, 80, [
        [0, "#ffffff"],
        [0.22, "#dff6ff"],
        [0.44, "#7d8aa6"],
        [0.5, "#151226"],
        [0.62, "#c8d6ea"],
        [0.8, "#ffffff"],
        [1, "#ffd6f8"]
      ]);
      g.font = "900 118px Arial Black, Arial, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 12;
      g.strokeStyle = "rgba(36,12,58,0.9)";
      g.strokeText("Y2K", 0, 6);
      g.fillStyle = gr3;
      g.fillText("Y2K", 0, 6);
      g.globalAlpha = 0.55;
      g.fillStyle = linGrad(g, -120, -60, 120, 60, [
        [0, "rgba(255,62,201,0.8)"],
        [0.4, "rgba(123,233,255,0.8)"],
        [0.7, "rgba(214,255,69,0.8)"],
        [1, "rgba(176,107,255,0.8)"]
      ]);
      g.fillText("Y2K", 0, 6);
      g.globalAlpha = 1;
      g.restore();
    }

    var tex = new THREE.CanvasTexture(c);
    try { tex.colorSpace = THREE.SRGBColorSpace; } catch (e) { }
    try { tex.anisotropy = 4; } catch (e) { }
    return tex;
  }

  function makeMillenniumTex() {
    var c = cv2d(1024, 256), g = c.getContext("2d");
    g.clearRect(0, 0, 1024, 256);
    g.font = "900 132px Arial Black, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 10;
    g.strokeStyle = "rgba(255,120,230,0.55)";
    g.strokeText("MILLENNIUM", 512, 132);
    var grad = linGrad(g, 0, 20, 0, 236, [
      [0, "rgba(255,255,255,0.95)"],
      [0.18, "rgba(215,245,255,0.95)"],
      [0.4, "rgba(120,140,170,0.9)"],
      [0.5, "rgba(20,16,36,0.92)"],
      [0.62, "rgba(150,175,210,0.9)"],
      [0.8, "rgba(255,255,255,0.95)"],
      [1, "rgba(255,200,248,0.9)"]
    ]);
    g.fillStyle = grad;
    g.fillText("MILLENNIUM", 512, 132);
    g.font = "700 26px Courier New, monospace";
    g.fillStyle = "rgba(255,140,235,0.75)";
    g.fillText("2 0 0 0   /   C H R O M E   D R E A M", 512, 220);
    var tex = new THREE.CanvasTexture(c);
    try { tex.colorSpace = THREE.SRGBColorSpace; } catch (e) { }
    return tex;
  }

  /* ---------------- chrome material ---------------- */

  function chromeMat(tint, rough) {
    var m = new THREE.MeshPhysicalMaterial({
      color: (tint == null ? 0xffffff : tint),
      metalness: 1.0,
      roughness: (rough == null ? 0.10 : rough),
      envMap: envTex,
      envMapIntensity: 2.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      iridescence: 1.0,
      iridescenceIOR: 1.45,
      iridescenceThicknessRange: [110, 560]
    });
    m.userData.shader = null;
    return m;
  }

  function addWobble(mat, amp, speed) {
    mat.userData.wobAmp = amp;
    mat.userData.wobSpeed = speed || 1;
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = { value: 0 };
      sh.uniforms.uWob = { value: amp };
      sh.uniforms.uSpd = { value: speed || 1 };
      sh.vertexShader = "uniform float uTime;\nuniform float uWob;\nuniform float uSpd;\n" +
        sh.vertexShader.replace(
          "#include <begin_vertex>",
          "vec3 transformed = vec3(position);\n" +
          "float w = sin(position.x*2.3 + uTime*uSpd)*cos(position.y*2.9 - uTime*uSpd*1.2)*sin(position.z*2.1 + uTime*uSpd*0.8);\n" +
          "transformed += normal * w * uWob;\n"
        );
      mat.userData.shader = sh;
    };
    mat.customProgramCacheKey = function () {
      return "wob_" + amp.toFixed(3) + "_" + (speed || 1).toFixed(2) + "_" + mat.type;
    };
    wobbleMats.push(mat);
    return mat;
  }

  /* ---------------- geometry helpers ---------------- */

  function heartGeo() {
    var s = new THREE.Shape();
    s.moveTo(0, 0.55);
    s.bezierCurveTo(0.0, 0.95, -0.64, 0.95, -0.64, 0.32);
    s.bezierCurveTo(-0.64, -0.14, -0.18, -0.46, 0, -0.74);
    s.bezierCurveTo(0.18, -0.46, 0.64, -0.14, 0.64, 0.32);
    s.bezierCurveTo(0.64, 0.95, 0.0, 0.95, 0, 0.55);
    var g = new THREE.ExtrudeGeometry(s, {
      depth: 0.52, bevelEnabled: true, bevelThickness: 0.22,
      bevelSize: 0.22, bevelSegments: 8, curveSegments: 28, steps: 1
    });
    g.center();
    return g;
  }

  function sparkleGeo(points, outer, inner, depth, bevel) {
    var s = new THREE.Shape();
    var n = points * 2;
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2 + Math.PI / 2;
      var rr = (i % 2 === 0) ? outer : inner;
      var x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    s.closePath();
    var g = new THREE.ExtrudeGeometry(s, {
      depth: depth, bevelEnabled: true, bevelThickness: bevel,
      bevelSize: bevel, bevelSegments: 6, curveSegments: 10, steps: 1
    });
    g.center();
    return g;
  }

  function addFloater(mesh, x, y, z, scale, phase, spd, isAnchor) {
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    mesh.rotation.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28);
    world.add(mesh);
    var f = {
      mesh: mesh, x: x, y: y, z: z, s: scale,
      phase: phase, spd: spd,
      spin: (rnd() - 0.5) * 0.36,
      amp: 0.16 + rnd() * 0.24
    };
    floaters.push(f);
    if (isAnchor) flareAnchors.push(mesh);
    return f;
  }

  /* ---------------- environment ---------------- */

  function buildEnv() {
    var es = new THREE.Scene();
    es.background = new THREE.Color(0x0b0318);
    var cols = [0xff4fc8, 0x4fe6ff, 0xc8ff3d, 0x8a5cff, 0xffa14f, 0xffffff, 0xff7ae0, 0x2fe8c8, 0xffffff, 0xff3d8b];
    for (var i = 0; i < 12; i++) {
      var a = i / 12 * Math.PI * 2;
      var pg = new THREE.PlaneGeometry((i % 3 === 0) ? 9 : 4.5, (i % 2 === 0) ? 8 : 3.5);
      var pm = new THREE.MeshBasicMaterial({ color: cols[i % cols.length] });
      var mesh = new THREE.Mesh(pg, pm);
      mesh.position.set(Math.cos(a) * 14, Math.sin(a * 1.7) * 6.5, Math.sin(a) * 14);
      mesh.lookAt(0, 0, 0);
      es.add(mesh);
    }
    /* white softboxes: they make the chrome read as polished silver */
    var whiteCols = [0xffffff, 0xeaf6ff, 0xfff2fc, 0xffffff, 0xd8ecff, 0xffffff];
    for (var w = 0; w < 7; w++) {
      var wa = w / 7 * Math.PI * 2 + 0.35;
      var wp = new THREE.PlaneGeometry(6.5, 4.0);
      var wm = new THREE.MeshBasicMaterial({ color: whiteCols[w % whiteCols.length] });
      var wmesh = new THREE.Mesh(wp, wm);
      wmesh.position.set(Math.cos(wa) * 9.5, (w % 3 - 1) * 5.2 + 2.0, Math.sin(wa) * 9.5);
      wmesh.lookAt(0, 0, 0);
      es.add(wmesh);
    }

    var hot = new THREE.MeshBasicMaterial({ color: 0xffffff });
    var h1 = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 16), hot);
    h1.position.set(0, 11, 0); es.add(h1);
    var h2 = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 16), hot);
    h2.position.set(-9, -6, 6); es.add(h2);
    var h3 = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 16), hot);
    h3.position.set(8, 4, -7); es.add(h3);

    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();
    var rt = pmrem.fromScene(es, 0.06);
    pmrem.dispose();
    return rt.texture;
  }

  /* ---------------- scene build ---------------- */

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06030f);
    scene.fog = new THREE.Fog(0x0a0416, 26, 62);

    camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 160);
    camera.position.set(0, 0.25, 9.6);

    world = new THREE.Group();
    scene.add(world);

    envTex = buildEnv();
    scene.environment = envTex;

    scene.add(new THREE.AmbientLight(0x553366, 0.75));
    var l1 = new THREE.PointLight(0xff4fd0, 60, 40);
    l1.position.set(-6, 5, 5); scene.add(l1);
    var l2 = new THREE.PointLight(0x44e8ff, 55, 40);
    l2.position.set(7, -3, 4); scene.add(l2);
    var l3 = new THREE.DirectionalLight(0xffffff, 1.4);
    l3.position.set(3, 8, 6); scene.add(l3);

    /* backdrop plane */
    bgMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAccent: { value: new THREE.Vector3(S.accent[0] / 255, S.accent[1] / 255, S.accent[2] / 255) }
      },
      vertexShader: VERT,
      fragmentShader: BG_FRAG,
      depthWrite: false,
      depthTest: true
    });
    var bg = new THREE.Mesh(new THREE.PlaneGeometry(76, 50), bgMat);
    bg.position.set(0, 0, -17);
    world.add(bg);

    /* chrome floor */
    var gridTex = makeGridTex();
    var floorMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      color: 0x2c1f3e,
      metalness: 0.92,
      roughness: 0.48,
      envMap: envTex,
      envMapIntensity: 0.85,
      emissive: 0x2a0a3a,
      emissiveMap: gridTex,
      emissiveIntensity: 0.55
    });
    floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -4.15;
    world.add(floorMesh);

    /* giant chrome word in back */
    var millTex = makeMillenniumTex();
    var millMat = new THREE.MeshBasicMaterial({
      map: millTex, transparent: true, opacity: 0.62,
      depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });
    bigWord = new THREE.Mesh(new THREE.PlaneGeometry(17, 4.25), millMat);
    bigWord.position.set(-0.6, 3.5, -9.5);
    bigWord.rotation.set(-0.05, 0.2, -0.035);
    world.add(bigWord);

    /* chrome blob / heart / star / ring / drop */
    var wobMat = chromeMat(0xffffff, 0.07);
    addWobble(wobMat, 0.11, 1.1);
    var blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 5), wobMat);
    addFloater(blob, -3.15, 1.35, -1.2, 1.28, 0.2, 0.55, true);

    var matHeart = chromeMat(0xffffff, 0.09);
    var heart = new THREE.Mesh(heartGeo(), matHeart);
    addFloater(heart, 3.15, 1.6, -0.6, 1.24, 1.8, 0.62, true);

    var matStar = chromeMat(0xffffff, 0.12);
    var star = new THREE.Mesh(sparkleGeo(4, 1.0, 0.26, 0.46, 0.15), matStar);
    addFloater(star, -2.55, -1.85, -2.5, 0.95, 3.1, 0.48, true);

    var matRing = chromeMat(0xffffff, 0.1);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.37, 40, 120), matRing);
    addFloater(ring, 2.72, -1.95, -2.2, 1.22, 4.4, 0.5, true);
    ring.rotation.x = 1.05;

    var matDrop = chromeMat(0xffffff, 0.08);
    addWobble(matDrop, 0.07, 0.8);
    var drop = new THREE.Mesh(new THREE.SphereGeometry(0.78, 48, 64), matDrop);
    drop.scale.set(1, 1.35, 1);
    addFloater(drop, 0.55, 2.85, -4.4, 0.95, 5.2, 0.42, false);

    /* floating chrome bubbles */
    var bubbleGeo = new THREE.SphereGeometry(1, 28, 22);
    var bubbleMats = [
      chromeMat(0xffffff, 0.08),
      chromeMat(0xffd6f2, 0.13),
      chromeMat(0xd6f6ff, 0.1)
    ];
    for (var i = 0; i < 24; i++) {
      var mats = bubbleMats[i % bubbleMats.length];
      var bm = new THREE.Mesh(bubbleGeo, mats);
      var ang = rnd() * Math.PI * 2;
      var rad = 2.6 + rnd() * 4.2;
      var bx = Math.cos(ang) * rad;
      var by = (rnd() - 0.5) * 5.4;
      if (Math.abs(bx) < 1.6) bx += (bx >= 0 ? 1 : -1) * 2.0;
      if (by > -0.6 && by < 1.0) by += (by >= 0 ? 1.1 : -1.1);
      addFloater(bm, bx, by, -6.5 + rnd() * 8.5, 0.07 + rnd() * 0.24, rnd() * 6.28, 0.5 + rnd() * 0.9, false);
    }

    /* acid laser stickers */
    for (var s = 0; s < 11; s++) {
      var kind = s % 5;
      var stMat = new THREE.SpriteMaterial({
        map: makeStickerTex(kind),
        transparent: true,
        depthWrite: false,
        opacity: 0.92,
        blending: THREE.NormalBlending
      });
      var sp = new THREE.Sprite(stMat);
      var sa = rnd() * Math.PI * 2;
      var sr = 3.4 + rnd() * 3.6;
      var sx = Math.cos(sa) * sr;
      var sy = (rnd() - 0.5) * 5.2;
      if (Math.abs(sx) < 2.2) sx += (sx >= 0 ? 1 : -1) * 2.0;
      sp.position.set(sx, sy, -5.5 + rnd() * 6.0);
      var size = 0.75 + rnd() * 1.25;
      sp.scale.set(size, size, 1);
      sp.material.rotation = (rnd() - 0.5) * 0.9;
      world.add(sp);
      sp.userData.spin = (rnd() - 0.5) * 0.7;
      sp.userData.phase = rnd() * 6.28;
      sp.userData.baseY = sp.position.y;
      sp.userData.baseScale = size;
      stickerSprites.push(sp);
    }

    /* acid laser beams */
    var laserTex = makeLaserTex();
    var laserCols = [0xc8ff4a, 0x5ff5ff, 0xff5cd2, 0xffffff, 0xc8ff4a];
    for (var L = 0; L < 5; L++) {
      var lm = new THREE.MeshBasicMaterial({
        map: laserTex,
        color: laserCols[L],
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      var lp = new THREE.Mesh(new THREE.PlaneGeometry(34 + rnd() * 10, 0.34 + rnd() * 0.30), lm);
      lp.position.set((rnd() - 0.5) * 10, (rnd() - 0.5) * 8, -8 - rnd() * 6);
      lp.rotation.z = (rnd() - 0.5) * 1.4;
      world.add(lp);
      laserMeshes.push({
        mesh: lp, baseY: lp.position.y, baseX: lp.position.x,
        phase: rnd() * 6.28, spd: 0.4 + rnd() * 1.2,
        baseOp: 0.13 + rnd() * 0.16, sway: 0.4 + rnd() * 1.2
      });
    }

    /* glitter field */
    var N = 460;
    var pos = new Float32Array(N * 3);
    for (var p = 0; p < N; p++) {
      pos[p * 3] = (rnd() - 0.5) * 26;
      pos[p * 3 + 1] = (rnd() - 0.5) * 16;
      pos[p * 3 + 2] = -12 + rnd() * 15;
    }
    var pgGeo = new THREE.BufferGeometry();
    pgGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    var pmMat = new THREE.PointsMaterial({
      map: makeDotTex(), color: 0xffffff, size: 0.11,
      sizeAttenuation: true, transparent: true, opacity: 0.72,
      depthWrite: false, blending: THREE.AdditiveBlending
    });
    glitter = new THREE.Points(pgGeo, pmMat);
    world.add(glitter);

    /* star-flare pool */
    var flareTex = makeFlareTex();
    for (var f = 0; f < 14; f++) {
      var fm = new THREE.SpriteMaterial({
        map: flareTex, transparent: true, opacity: 0,
        depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending
      });
      var fs = new THREE.Sprite(fm);
      fs.visible = false;
      fs.userData.life = 0;
      fs.userData.max = 1;
      world.add(fs);
      flarePool.push(fs);
    }
  }

  /* ---------------- post stack ---------------- */

  function buildPost() {
    rtScene = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false });
    rtA = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false });
    rtB = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false });

    postScene = new THREE.Scene();
    postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    postMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: rtScene.texture },
        tBloom: { value: rtA.texture },
        uRes: { value: new THREE.Vector2(1440, 900) },
        uTime: { value: 0 },
        uPixel: { value: 1 },
        uFlash: { value: 0 },
        uBass: { value: 0 },
        uRM: { value: RM ? 1 : 0 }
      },
      vertexShader: VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false
    });

    brightMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: rtScene.texture } },
      vertexShader: VERT,
      fragmentShader: BRIGHT_FRAG,
      depthTest: false,
      depthWrite: false
    });

    blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: rtA.texture }, uDir: { value: new THREE.Vector2(0, 0) } },
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false
    });

    postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
    postScene.add(postQuad);
  }

  function resizeTargets() {
    if (!renderer || !postMat || !rtScene) return;
    var pr = renderer.getPixelRatio ? renderer.getPixelRatio() : DPR;
    var rw = Math.max(2, Math.floor(W * pr));
    var rh = Math.max(2, Math.floor(H * pr));
    rtScene.setSize(rw, rh);
    var bw = Math.max(2, Math.floor(rw * 0.5));
    var bh = Math.max(2, Math.floor(rh * 0.5));
    rtA.setSize(bw, bh);
    rtB.setSize(bw, bh);
    postMat.uniforms.uRes.value.set(rw, rh);
  }

  /* ---------------- boot (heavy, after ready) ---------------- */

  function boot() {
    if (booted || bootFailed) return;
    if (!window.THREE) { bootFailed = true; return; }
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: cv,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance"
      });
      renderer.setPixelRatio(DPR);
      renderer.setSize(W, H, false);
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.16;
      renderer.setClearColor(0x06030f, 1);

      buildScene();
      buildPost();
      resizeTargets();
      applyAccent();
      booted = true;
    } catch (e) {
      bootFailed = true;
      reportErr(e);
    }
  }

  /* safety net: if ready somehow never fired, still boot the scene */
  setTimeout(boot, 1200);

  /* =====================================================================
     live motion + render loop
     ===================================================================== */

  function spawnFlare(pos, size) {
    if (!booted || !flarePool.length) return;
    var sp = null, i;
    for (i = 0; i < flarePool.length; i++) {
      if (!flarePool[i].visible) { sp = flarePool[i]; break; }
    }
    if (!sp) sp = flarePool[Math.floor(rnd() * flarePool.length) % flarePool.length];
    if (!sp) return;
    sp.visible = true;
    sp.position.copy(pos);
    sp.userData.life = 1;
    sp.userData.max = Math.max(0.4, size);
    sp.scale.set(size * 0.3, size * 0.3, 1);
    sp.material.opacity = 0;
    sp.material.rotation = rnd() * 6.28;
  }

  function spawnAnchorFlare(scale) {
    if (!booted || !flareAnchors.length) return;
    var a = flareAnchors[Math.floor(rnd() * flareAnchors.length) % flareAnchors.length];
    if (!a) return;
    var v = new THREE.Vector3();
    a.getWorldPosition(v);
    v.x += (rnd() - 0.5) * 1.6;
    v.y += (rnd() - 0.5) * 1.6;
    v.z += 1.1;
    spawnFlare(v, (1.3 + rnd() * 2.2) * (scale == null ? 1 : scale));
  }

  function onBeat(level) {
    var lv = clamp(num(level, 0.5), 0, 1);
    beatPulse = Math.max(beatPulse, lv);
    if (!booted) return;
    camKickV += lv * 0.55;
    if (RM) return;
    lineFlash = Math.min(0.6, lineFlash + lv * 0.14);
    spawnAnchorFlare(0.7 + lv * 1.1);
    if (lv > 0.72 && rnd() > 0.45) spawnAnchorFlare(0.5 + lv * 0.7);
  }

  function onLineChange() {
    if (S.idx >= 0) lineFlash = Math.max(lineFlash, 0.42);
    if (!booted) return;
    camKickV += 1.9;
    orbitTarget = (rnd() * 2 - 1) * 0.44;
    if (RM) return;
    pixelT = 0.12;
    spawnAnchorFlare(1.1);
    spawnAnchorFlare(0.8);
  }

  function updateFloaters(time, dt) {
    for (var i = 0; i < floaters.length; i++) {
      var f = floaters[i];
      if (!f || !f.mesh) continue;
      var m = f.mesh;
      m.position.y = f.y + Math.sin(time * f.spd + f.phase) * f.amp;
      m.position.x = f.x + Math.sin(time * 0.55 + f.phase) * 0.12;
      m.rotation.y += f.spin * dt;
      m.rotation.z += f.spin * 0.55 * dt;
      var sq = beatPulse * 0.16 * Math.sin(f.phase * 2.3 + time * 1.15);
      m.scale.set(
        f.s * (1 + sq * 0.75),
        f.s * (1 - sq * 0.62),
        f.s * (1 + sq * 0.75)
      );
    }
  }

  function updateFlares(dt) {
    for (var i = 0; i < flarePool.length; i++) {
      var sp = flarePool[i];
      if (!sp || !sp.visible) continue;
      var life = sp.userData.life - dt * 1.9;
      if (life <= 0) {
        sp.userData.life = 0;
        sp.visible = false;
        if (sp.material) sp.material.opacity = 0;
        continue;
      }
      sp.userData.life = life;
      var k = Math.max(0, Math.min(1, life));
      sp.material.opacity = k * k;
      var sc = sp.userData.max * (1 + (1 - k) * 1.45);
      sp.scale.set(sc, sc, 1);
      sp.material.rotation += dt * 0.9;
    }
  }

  function render3D(nowSec, dt) {
    if (!booted || !renderer || !scene || !camera) return;
    var time = nowSec;
    var i;

    camT += dt;

    if (bgMat && bgMat.uniforms && bgMat.uniforms.uTime) {
      bgMat.uniforms.uTime.value = time;
    }

    for (i = 0; i < wobbleMats.length; i++) {
      var wm = wobbleMats[i];
      var sh = wm && wm.userData ? wm.userData.shader : null;
      if (sh && sh.uniforms) {
        if (sh.uniforms.uTime) sh.uniforms.uTime.value = time;
        if (sh.uniforms.uWob) sh.uniforms.uWob.value = (wm.userData.wobAmp || 0.06) * (1 + liveBass * 1.4);
      }
    }

    updateFloaters(time, dt);

    for (i = 0; i < stickerSprites.length; i++) {
      var st = stickerSprites[i];
      if (!st) continue;
      if (st.material) st.material.rotation += st.userData.spin * dt;
      st.position.y = st.userData.baseY + Math.sin(time * 0.75 + st.userData.phase) * 0.20;
      var sPulse = 1 + beatPulse * 0.10 * Math.sin(st.userData.phase + time * 2.0);
      var bs = st.userData.baseScale;
      st.scale.set(bs * sPulse, bs * sPulse, 1);
    }

    for (i = 0; i < laserMeshes.length; i++) {
      var LZ = laserMeshes[i];
      if (!LZ || !LZ.mesh) continue;
      LZ.mesh.position.y = LZ.baseY + Math.sin(time * 0.55 + LZ.phase) * LZ.sway;
      LZ.mesh.position.x = LZ.baseX + Math.sin(time * 0.31 + LZ.phase) * 0.6;
      LZ.mesh.rotation.z += dt * 0.014;
      if (LZ.mesh.material) {
        LZ.mesh.material.opacity = LZ.baseOp + liveTreble * 0.30 + beatPulse * 0.22;
      }
    }

    if (glitter) {
      glitter.rotation.y += dt * 0.028;
      glitter.rotation.z += dt * 0.006;
      if (glitter.material) glitter.material.opacity = 0.42 + liveTreble * 0.5 + beatPulse * 0.15;
    }

    if (bigWord) {
      bigWord.material.opacity = 0.42 + liveMid * 0.25;
      bigWord.position.x = -0.6 + Math.sin(time * 0.21) * 0.5;
      bigWord.position.y = 3.5 + Math.sin(time * 0.33) * 0.14;
    }

    if (floorMesh && floorMesh.material && floorMesh.material.map) {
      floorMesh.material.map.offset.y = -time * 0.012;
      floorMesh.material.map.offset.x = Math.sin(time * 0.05) * 0.04;
    }

    updateFlares(dt);

    /* camera: spring bounce + fisheye hand-held noise */
    camKickV += (-camKick * 55 - camKickV * 9.5) * dt;
    camKick += camKickV * dt;
    orbitA += (orbitTarget - orbitA) * Math.min(1, dt * 2.6);
    var shake = (window.__liziShake === false) ? 0 : (RM ? 0.012 : (beatPulse * 0.13 + liveLevel * 0.035));
    var aspect = Math.max(0.2, W / Math.max(1, H));
    var fovBase = 42 + ((aspect < 1) ? Math.min(24, (1 / aspect - 1) * 22) : 0);
    var zBase = 9.6 + ((aspect < 1) ? Math.min(4.2, (1 / aspect - 1) * 4) : 0);
    camera.position.x = Math.sin(camT * 0.17) * 0.82 + orbitA * 2.6 + Math.sin(camT * 31.0) * shake;
    camera.position.y = 0.25 + Math.sin(camT * 0.23) * 0.32 + Math.cos(camT * 27.0) * shake * 0.6;
    camera.position.z = zBase + camKick * 0.85 + liveBass * 0.8;
    camera.lookAt(orbitA * 2.2, 0.12, 0);
    var fov = fovBase + beatPulse * 3.4 + liveBass * 1.2;
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    /* transition pixelation */
    var pix = 1;
    if (pixelT > 0) {
      var prog = clamp(1 - pixelT / 0.12, 0, 1);
      pix = 1 + 190 * Math.sin(Math.PI * prog);
      pixelT -= dt;
      if (pixelT < 0) pixelT = 0;
    }
    if (RM) pix = 1;

    if (postMat && postMat.uniforms) {
      postMat.uniforms.uTime.value = time;
      postMat.uniforms.uPixel.value = pix;
      postMat.uniforms.uFlash.value = clamp(beatPulse * 0.22 + lineFlash * 0.8, 0, 0.85);
      postMat.uniforms.uBass.value = liveBass;
      postMat.uniforms.uRM.value = RM ? 1 : 0;
    }

    /* scene pass */
    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(scene, camera);

    /* bright pass */
    postQuad.material = brightMat;
    brightMat.uniforms.tDiffuse.value = rtScene.texture;
    renderer.setRenderTarget(rtA);
    renderer.clear();
    renderer.render(postScene, postCam);

    /* blur H */
    var bw = rtA.width, bh = rtA.height;
    postQuad.material = blurMat;
    blurMat.uniforms.tDiffuse.value = rtA.texture;
    blurMat.uniforms.uDir.value.set(1 / Math.max(1, bw), 0);
    renderer.setRenderTarget(rtB);
    renderer.clear();
    renderer.render(postScene, postCam);

    /* blur V */
    blurMat.uniforms.tDiffuse.value = rtB.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / Math.max(1, bh));
    renderer.setRenderTarget(rtA);
    renderer.clear();
    renderer.render(postScene, postCam);

    /* final composite */
    postQuad.material = postMat;
    postMat.uniforms.tDiffuse.value = rtScene.texture;
    postMat.uniforms.tBloom.value = rtA.texture;
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(postScene, postCam);
  }

  /* =====================================================================
     main loop
     ===================================================================== */

  var lastNow = performance.now();
  var loopRunning = false;

  function loop(now) {
    var js0 = performance.now();
    try {
      if (!isFinite(now)) now = lastNow;
      var dt = (now - lastNow) / 1000;
      lastNow = now;
      if (!isFinite(dt) || dt < 0) dt = 0;
      if (dt > 0.08) dt = 0.08;
      var nowSec = now / 1000;

      if (S.playing && !hasTick) S.t += dt;

      beatPulse *= Math.exp(-dt * 5.6);
      lineFlash *= Math.exp(-dt * 5.2);

      syncLine();

      updateChars(nowSec);
      updateHud();

      if (booted) render3D(nowSec, dt);
    } catch (e) {
      reportErr(e);
    }
    S.js = performance.now() - js0;
    S.frames++;
    if (!loopRunning) loopRunning = true;
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);

})();

