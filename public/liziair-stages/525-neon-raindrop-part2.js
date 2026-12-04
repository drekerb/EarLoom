

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '雨夜霓虹',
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

  /* ============================================================
     0) 自检口 —— 脚本最外层、无条件赋值
     ============================================================ */
  var DEF_ACCENT = [92, 205, 255];
  var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
  var RM = false;
  try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
  var GL_OK = false;

  window.__stage = function () {
    var i = S.idx;
    var line = (i >= 0 && S.lines[i]) ? S.lines[i] : null;
    return {
      lines: S.lines.length,
      idx: (isFinite(i) && i >= 0) ? i : -1,
      t: isFinite(S.t) ? S.t : 0,
      playing: !!S.playing,
      frames: S.frames,
      js: Math.round(S.js * 100) / 100,
      err: (typeof S.err === "string") ? S.err : String(S.err || ""),
      text: (line && line.text != null) ? String(line.text) : "",
      gl: !!GL_OK,
      rm: !!RM
    };
  };

  /* ============================================================
     1) ready —— 第一个 rAF 无条件发，一次；重活之后再做
     ============================================================ */
  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) {}
    setTimeout(bootGL, 40);
  }
  requestAnimationFrame(sendReady);
  setTimeout(sendReady, 800);

  /* ============================================================
     2) 工具
     ============================================================ */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function pad2(n) { n = Math.round(n); return n < 10 ? "0" + n : "" + n; }

  var lastErrLog = 0;
  function reportErr(e) {
    S.err = String((e && e.message) || e || "error");
    try {
      var now = performance.now();
      if (now - lastErrLog > 1000) {
        lastErrLog = now;
        console.error(e);
      }
    } catch (_) {}
  }

  /* ============================================================
     3) 画布与尺寸
     ============================================================ */
  var cv = document.getElementById("cv");
  var ctx2d = null;
  try { ctx2d = cv.getContext("2d", { alpha: false }); } catch (e) { ctx2d = null; }

  var W = 1440, H = 900, DPR = 1;
  var oldW = 1440, oldH = 900;

  var lyrCv = document.createElement("canvas");
  lyrCv.width = 1600;
  lyrCv.height = 900;
  var lctx = lyrCv.getContext("2d");
  var lyricTex = null;
  function lyricTexUpdate() { if (lyricTex) lyricTex.needsUpdate = true; }

  var glDpr = 1;
  var renderer = null, cam = null;
  var sceneRT = null, glassRT = null;
  var sceneScene = null, glassScene = null, finalScene = null;
  var sceneMat = null, glassMat = null, finalMat = null;
  var sceneU = null, glassU = null, finalU = null;
  var quadGeo = null, quadMeshS = null, quadMeshG = null, quadMeshF = null;

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    W = (isFinite(w) && w > 0) ? w : 1440;
    H = (isFinite(h) && h > 0) ? h : 900;
    if (!isFinite(W) || W <= 0) W = 1440;
    if (!isFinite(H) || H <= 0) H = 900;
    DPR = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    cv.width = Math.max(2, Math.round(W * DPR));
    cv.height = Math.max(2, Math.round(H * DPR));
    cv.style.width = W + "px";
    cv.style.height = H + "px";

    var ls = Math.min(1.6, DPR);
    var lw = Math.max(640, Math.round(W * ls));
    var lh = Math.max(360, Math.round(lw * H / Math.max(1, W)));
    if (lyrCv.width !== lw || lyrCv.height !== lh) {
      lyrCv.width = lw;
      lyrCv.height = lh;
      lyricTexUpdate();
    }

    if (renderer) {
      glDpr = Math.min(2, DPR);
      renderer.setPixelRatio(glDpr);
      renderer.setSize(W, H, false);
      if (sceneRT) sceneRT.setSize(Math.max(4, Math.round(W * glDpr)), Math.max(4, Math.round(H * glDpr)));
      if (glassRT) glassRT.setSize(Math.max(4, Math.round(W * glDpr * 0.5)), Math.max(4, Math.round(H * glDpr * 0.5)));
      if (sceneU) sceneU.uRes.value.set(W, H);
      if (finalU) finalU.uRes.value.set(W, H);
      if (glassU) glassU.uRes.value.set(W, H);
    }

    var sx = W / Math.max(1, oldW), sy = H / Math.max(1, oldH);
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i];
      if (!d) continue;
      d.x *= sx;
      d.y *= sy;
      d.r *= Math.min(sx, sy);
      d.trail *= Math.min(sx, sy);
    }
    oldW = W;
    oldH = H;

    if (layout) buildLayout(layout.idx);
    drawLyricCanvas(true);
  }

  /* ============================================================
     4) 主色
     ============================================================ */
  var accent = DEF_ACCENT.slice();
  var accentCss = "rgb(92,205,255)";
  var accentSoftCss = "rgba(92,205,255,0.85)";

  function normAccent(a) {
    if (!Array.isArray(a) || a.length < 3) return DEF_ACCENT.slice();
    var r = Math.round(num(a[0], 0)), g = Math.round(num(a[1], 0)), b = Math.round(num(a[2], 0));
    r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
    if (r + g + b < 24) return DEF_ACCENT.slice();
    return [r, g, b];
  }

  function setAccent(a) {
    accent = normAccent(a);
    accentCss = "rgb(" + accent[0] + "," + accent[1] + "," + accent[2] + ")";
    accentSoftCss = "rgba(" + accent[0] + "," + accent[1] + "," + accent[2] + ",0.85)";
    if (sceneU) sceneU.uAccent.value.set(accent[0] / 255, accent[1] / 255, accent[2] / 255);
    if (finalU) finalU.uAccent.value.set(accent[0] / 255, accent[1] / 255, accent[2] / 255);
    drawLyricCanvas(true);
  }
  setAccent(DEF_ACCENT);

  /* ============================================================
     5) 时间轴 / 歌词数据
     ============================================================ */
  var songName = "";
  var duration = 0;
  var inited = false;
  var lineVersion = 0;
  var lastTickAt = 0;
  var lastBeatAt = -100;
  var lastBeatLevel = 0;
  var lastLineChange = -100;

  function idxAt(t) {
    var a = S.lines;
    if (!a.length || !isFinite(t)) return -1;
    var lo = 0, hi = a.length - 1, best = -1;
    for (var guard = 0; guard < 64 && lo <= hi; guard++) {
      var m = (lo + hi) >> 1;
      if (a[m] && a[m].t <= t + 0.02) { best = m; lo = m + 1; }
      else hi = m - 1;
    }
    return best;
  }

  /* ============================================================
     6) 消息
     ============================================================ */
  var activityAt = 0;
  addEventListener("mousemove", function () {
    var now = performance.now();
    if (now - activityAt < 120) return;
    activityAt = now;
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
  }, { passive: true });

  addEventListener("pointerdown", function () {
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
  }, { passive: true });

  addEventListener("keydown", function (ev) {
    var k = ev && (ev.code || ev.key);
    if (k === "Space" || k === " " || k === "Spacebar") {
      try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch (e) {}
    }
  });

  addEventListener("message", function (ev) {
    var d = ev && ev.data;
    if (!d || d.__c100 !== 1) return;
    var p = d.payload || {};
    try {
      if (d.type === "init") {
        inited = true;
        var rawLines = Array.isArray(p.lines) ? p.lines : [];
        var out = [];
        for (var i = 0; i < rawLines.length; i++) {
          var l = rawLines[i];
          if (!l || typeof l !== "object") continue;
          var lt = num(l.t, NaN);
          if (!isFinite(lt)) lt = 0;
          out.push({
            t: lt,
            dur: Math.max(0, num(l.dur, 0)),
            text: (l.text == null ? "" : String(l.text)),
            chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
          });
        }
        out.sort(function (a, b) { return a.t - b.t; });
        S.lines = out;

        var song = (p.song && typeof p.song === "object") ? p.song : {};
        songName = (song.name == null) ? "" : String(song.name);
        duration = Math.max(0, num(p.duration, 0));

        setAccent(p.accent);

        if (typeof p.playing === "boolean") S.playing = p.playing;
        else S.playing = true;

        lineVersion++;
        S.idx = -1;
        layout.idx = -2;
        layout.glyphs = [];
        layout.rows = [];
        layout.text = "";
        hasText = false;
        buildLayout(-1);
        drawLyricCanvas(true);
        lastLineChange = sceneT - 0.001;
        whipVel += 0.6;

      } else if (d.type === "tick") {
        var tt = Number(p.time);
        if (isFinite(tt)) S.t = tt;
        if (typeof p.playing === "boolean") S.playing = p.playing;
        lastTickAt = performance.now();

      } else if (d.type === "beat") {
        var lv = clamp(num(p.level, 0.5), 0, 1);
        var bi = num(p.index, 0);
        beatEnv = Math.max(beatEnv, lv);
        lastBeatAt = sceneT;
        lastBeatLevel = lv;
        if (lv > 0.42 || bi === 0) {
          flareStart = sceneT;
          flareY = 0.40 + ((Math.abs(bi * 0.37 + lv * 1.7) % 0.18));
          flareLevel = Math.max(0.35, lv);
        }
        if (lv > 0.25) shakeDrops(lv, bi);

      } else if (d.type === "live") {
        var pb = clamp(num(p.bass, 0), 0, 1);
        var pm = clamp(num(p.mid, 0), 0, 1);
        var pt = clamp(num(p.treble, 0), 0, 1);
        var pl = clamp(num(p.level, 0), 0, 1);
        liveTarget.bass = pb;
        liveTarget.mid = pm;
        liveTarget.treble = pt;
        liveTarget.level = pl;
        liveTarget.bpm = num(p.bpm, 0);
        if (typeof p.playing === "boolean") S.playing = p.playing;
      }
    } catch (e) { reportErr(e); }
  });

  /* ============================================================
     7) 歌词排版（逐字 + 自动换行 + 雾面显影）
     ============================================================ */
  var layout = { idx: -2, rows: [], glyphs: [], fs: 48, lineHeight: 60, reflectY: 0.42, text: "" };
  var hasText = false;
  var lastLyricDraw = 0;

  function charTimes(line, n) {
    var out = new Array(n);
    var i, k;
    var cs = line && line.chars;
    var usable = Array.isArray(cs) ? cs.length : 0;
    if (usable > 0) {
      var rel = false;
      var first = cs[0];
      if (first && isFinite(Number(first.t))) rel = (Number(first.t) < line.t - 0.08);
      for (i = 0; i < n; i++) {
        k = (usable === n) ? i : Math.min(usable - 1, Math.floor(i * usable / Math.max(1, n)));
        var rec = cs[k];
        var ct = rec ? Number(rec.t) : NaN;
        out[i] = isFinite(ct) ? (rel ? line.t + ct : ct) : line.t;
      }
      return out;
    }
    var dur = (line && line.dur > 0 && isFinite(line.dur)) ? line.dur : 3.2;
    var step = dur * 0.9 / Math.max(1, n);
    for (i = 0; i < n; i++) out[i] = line.t + i * step;
    return out;
  }

  function wrapChars(chars, sep, maxW) {
    var rows = [], row = [], w = 0;
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      var adv = 0;
      try { adv = lctx.measureText(c).width; } catch (e) { adv = 0; }
      if (!isFinite(adv) || adv <= 0) adv = sep > 0 ? sep * 6 : 12;
      adv += sep;
      if (row.length && w + adv > maxW) {
        rows.push({ chars: row, width: w });
        row = [];
        w = 0;
      }
      row.push({ c: c, adv: adv });
      w += adv;
    }
    if (row.length) rows.push({ chars: row, width: w });
    if (!rows.length) rows.push({ chars: [], width: 0 });
    return rows;
  }

  function buildLayout(i) {
    layout.idx = i;
    layout.rows = [];
    layout.glyphs = [];
    layout.text = "";
    hasText = false;

    var line = (i >= 0 && S.lines[i]) ? S.lines[i] : null;
    if (!line) return;

    var text = (line.text == null) ? "" : String(line.text);
    text = text.replace(/[\r\n\t]+/g, " ");
    layout.text = text;
    if (!text) return;

    var chars = Array.from(text);
    if (!chars.length) return;
    hasText = true;

    var times = charTimes(line, chars.length);
    var isPortrait = H > W;
    var fs = Math.min(86, Math.max(28, Math.min(W * 0.056, H * 0.088)));
    if (isPortrait) fs = Math.min(fs, 54);
    var maxW = W * (W > 1100 ? 0.70 : (isPortrait ? 0.84 : 0.80));
    var sepFactor = 0.055;

    var rows = null;
    for (var attempt = 0; attempt < 8; attempt++) {
      try {
        lctx.font = "700 " + fs.toFixed(1) + "px \"PingFang SC\",\"Hiragino Sans GB\",\"Microsoft YaHei\",\"Noto Sans CJK SC\",sans-serif";
      } catch (e) {}
      rows = wrapChars(chars, fs * sepFactor, maxW);
      if (rows.length <= (isPortrait ? 3 : 2) || fs <= 23) break;
      fs *= 0.87;
    }
    if (!rows) rows = wrapChars(chars, fs * sepFactor, maxW);

    var lh = fs * 1.32;
    var totalH = rows.length * lh;
    var cy = H * (isPortrait ? 0.545 : 0.535);
    var y0 = cy - totalH / 2 + lh / 2;

    var k = 0;
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var y = y0 + r * lh;
      var x = (W - row.width) / 2;
      for (var g = 0; g < row.chars.length; g++) {
        var it = row.chars[g];
        var gt = (k < times.length) ? times[k] : line.t;
        layout.glyphs.push({ c: it.c, x: x + it.adv / 2, y: y, t: (isFinite(gt) ? gt : line.t) });
        x += it.adv;
        k++;
      }
      layout.rows.push({ y: y });
    }

    layout.fs = fs;
    layout.lineHeight = lh;
    var bottom = y0 + (rows.length - 1) * lh + fs * 0.62;
    layout.reflectY = clamp(1 - (bottom + fs * 0.18) / Math.max(1, H), 0.08, 0.94);

    if (sceneU) sceneU.uReflectY.value = layout.reflectY;
  }

  function drawLyricCanvas(force) {
    if (!lctx) return;
    var pn = performance.now();
    if (!force && pn - lastLyricDraw < 32) return;
    lastLyricDraw = pn;

    var cw = lyrCv.width, chh = lyrCv.height;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, cw, chh);
    var sc = cw / Math.max(1, W);
    lctx.setTransform(sc, 0, 0, sc, 0, 0);
    lctx.textAlign = "center";
    lctx.textBaseline = "middle";
    lctx.lineJoin = "round";

    if (!hasText) {
      if (S.lines.length === 0 && inited) {
        var hfs = Math.max(12, Math.min(30, Math.min(W, H) * 0.03));
        try {
          lctx.font = "500 " + hfs.toFixed(1) + "px \"PingFang SC\",\"Hiragino Sans GB\",\"Microsoft YaHei\",sans-serif";
        } catch (e) {}
        lctx.shadowColor = accentSoftCss;
        lctx.shadowBlur = hfs * 1.1;
        lctx.fillStyle = "rgba(206,232,246,0.5)";
        lctx.fillText("雨夜行驶中 · 暂无歌词", W * 0.5, H * 0.545);
        lctx.shadowBlur = 0;
        lctx.fillStyle = "rgba(120,180,210,0.22)";
        lctx.fillRect(W * 0.5 - hfs * 3.2, H * 0.545 + hfs * 1.05, hfs * 6.4, Math.max(1, hfs * 0.045));
        if (sceneU) sceneU.uReflectY.value = 0.44;
      }
      lyricTexUpdate();
      return;
    }

    var fs = layout.fs || 48;
    try {
      lctx.font = "700 " + fs.toFixed(1) + "px \"PingFang SC\",\"Hiragino Sans GB\",\"Microsoft YaHei\",\"Noto Sans CJK SC\",sans-serif";
    } catch (e) {}

    var glow = accentCss;
    var core = "rgba(255,255,255,";
    var nowT = S.t;
    var line = (layout.idx >= 0) ? S.lines[layout.idx] : null;
    var base = line ? line.t : 0;
    var lineOpen = clamp((sceneT - lastLineChange) / 0.35, 0, 1);

    for (var i = 0; i < layout.glyphs.length; i++) {
      var g = layout.glyphs[i];
      if (!g) continue;
      var t0 = isFinite(g.t) ? g.t : base;
      var p = clamp((nowT - t0) / 0.34, 0, 1);
      var ease = p * p * (3 - 2 * p);
      var alpha = (0.085 + 0.915 * ease) * (0.55 + 0.45 * lineOpen);
      if (alpha <= 0.012) continue;
      var hot = clamp(1 - Math.abs(nowT - t0 - 0.14) / 0.55, 0, 1);
      hot *= hot;
      var gust = liveS.bass * 0.35 + beatEnv * 0.5;
      var lift = (1 - ease) * fs * 0.20;

      var ch = g.c;
      if (ch === " ") ch = " ";
      var gx = g.x;
      var gy = g.y - lift;

      lctx.save();
      lctx.globalAlpha = alpha;
      lctx.shadowColor = glow;
      lctx.shadowBlur = fs * (0.22 + 0.52 * ease + 0.34 * hot + 0.18 * gust);
      lctx.fillStyle = glow;
      lctx.fillText(ch, gx, gy);
      lctx.fillText(ch, gx, gy);
      lctx.restore();

      lctx.save();
      lctx.globalAlpha = alpha * (0.62 + 0.38 * ease);
      lctx.shadowColor = "rgba(205,240,255,0.92)";
      lctx.shadowBlur = fs * (0.10 + 0.16 * hot);
      lctx.fillStyle = core + (0.55 + 0.45 * ease).toFixed(3) + ")";
      lctx.fillText(ch, gx, gy);
      lctx.restore();
    }

    lctx.shadowBlur = 0;
    lctx.globalAlpha = 1;

    if (sceneU) {
      sceneU.uReflectY.value = layout.reflectY;
    }
    lyricTexUpdate();
  }

  /* ============================================================
     8) 雨滴（玻璃前景层）
     ============================================================ */
  var NDROPS = 26;
  var drops = [];

  function dropScale() {
    return Math.max(0.55, Math.min(1.7, Math.min(W, H) / 900));
  }

  function resetDrop(d, initial) {
    var sc = dropScale();
    d.r = (8 + Math.random() * 18) * sc;
    d.x = d.r + Math.random() * Math.max(1, W - d.r * 2);
    d.y = initial ? Math.random() * H : (-30 - Math.random() * H * 0.22);
    d.v = (7 + Math.random() * 21) * (0.60 + d.r / 34) * sc;
    d.baseV = d.v;
    d.trail = d.r * (3.5 + Math.random() * 3.5) + Math.random() * 60 * sc;
    d.phase = Math.random() * 6.283;
    d.wob = (0.4 + Math.random() * 1.3) * sc;
    d.stall = Math.random() * 5;
    d.stallDir = 1;
    d.vy = 0;
    d.slide = 0.55 + Math.random() * 0.6;
  }

  for (var di = 0; di < NDROPS; di++) {
    var dd = {};
    resetDrop(dd, true);
    dd.y = Math.random() * H;
    drops.push(dd);
  }

  function shakeDrops(level, index) {
    var n = RM ? 1 : 4;
    for (var s = 0; s < n; s++) {
      var d = drops[(Math.floor(Math.random() * NDROPS) + (num(index, 0) * 3 | 0)) % NDROPS];
      if (!d) continue;
      d.vy += (Math.random() - 0.45) * 90 * level * dropScale();
      d.stall = 0;
      d.v = Math.max(d.v, d.baseV * (1 + 0.35 * level));
    }
  }

  function updateDrops(dt) {
    var sc = dropScale();
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i];
      if (!d) continue;

      if (d.stall > 0) {
        d.stall -= dt * (RM ? 0.5 : 1);
        if (d.stall <= 0) {
          d.v = d.baseV * (0.7 + Math.random() * 0.9);
          d.x += (Math.random() - 0.5) * 4;
        }
      } else {
        var breathe = RM ? 1 : (1 + 0.25 * Math.sin(sceneT * 0.9 + d.phase));
        d.y += d.v * breathe * dt * d.slide;
        d.x += Math.sin(sceneT * 0.6 + d.phase) * d.wob * dt * 6;
        d.x += d.vy * dt;
        d.vy *= Math.exp(-dt * 2.4);
        if (!RM && Math.random() < dt * 0.05) d.stall = 0.6 + Math.random() * 2.6;
      }

      d.x = clamp(d.x, d.r * 0.4, W - d.r * 0.4);
      if (d.y - d.r > H + 8) {
        resetDrop(d, false);
        d.y = -d.r * 2 - Math.random() * 10;
      }
      if (d.y > H + 4) d.y = H + 4;

      if (glassU && glassU.uDrops && glassU.uDrops.value[i]) {
        glassU.uDrops.value[i].set(d.x, d.y, d.r, d.trail);
      }
    }
  }

  /* ============================================================
     9) 2D 兜底（WebGL 不可用时）
     ============================================================ */
  var fbLights = [];
  for (var fi = 0; fi < 18; fi++) {
    fbLights.push({
      x: Math.random(),
      y: 0.16 + Math.random() * 0.66,
      r: 0.04 + Math.random() * 0.13,
      sp: 0.004 + Math.random() * 0.014,
      dep: 0.4 + Math.random() * 0.9,
      ph: Math.random() * 6.283,
      k: fi % 5
    });
  }
  var FB_COL = [
    "rgba(52,198,255,", "rgba(255,118,40,", "rgba(255,54,132,",
    "rgba(150,132,255,", "rgba(255,208,130,"
  ];

  function stopSafe(g, p, c) {
    try { g.addColorStop(p, c); } catch (e) {}
  }

  function drawFallback() {
    if (!ctx2d) return;
    ctx2d.setTransform(DPR, 0, 0, DPR, 0, 0);

    var bg = ctx2d.createLinearGradient(0, 0, 0, H);
    stopSafe(bg, 0, "#05080f");
    stopSafe(bg, 0.5, "#070b14");
    stopSafe(bg, 1, "#020307");
    ctx2d.fillStyle = bg;
    ctx2d.fillRect(0, 0, W, H);

    var haze = ctx2d.createRadialGradient(W * 0.5, H * 0.62, 0, W * 0.5, H * 0.62, Math.max(W, H) * 0.7);
    stopSafe(haze, 0, "rgba(30,72,96,0.30)");
    stopSafe(haze, 0.5, "rgba(12,20,36,0.15)");
    stopSafe(haze, 1, "rgba(0,0,0,0)");
    ctx2d.fillStyle = haze;
    ctx2d.fillRect(0, 0, W, H);

    ctx2d.globalCompositeOperation = "lighter";
    var pan = sceneT * 0.02;
    for (var i = 0; i < fbLights.length; i++) {
      var L = fbLights[i];
      var x = (((L.x + pan * L.dep + 1) % 1.25) - 0.12) * W;
      var y = (L.y + Math.sin(sceneT * 0.3 + L.ph) * 0.012) * H;
      var rad = L.r * Math.min(W, H) * (0.9 + liveS.bass * 0.35);
      var col = FB_COL[L.k] || FB_COL[0];
      var g = ctx2d.createRadialGradient(x, y, 0, x, y, rad);
      stopSafe(g, 0, col + "0.30)");
      stopSafe(g, 0.62, col + "0.18)");
      stopSafe(g, 0.9, col + "0.05)");
      stopSafe(g, 1, col + "0)");
      ctx2d.fillStyle = g;
      ctx2d.beginPath();
      ctx2d.arc(x, y, rad, 0, 6.2832);
      ctx2d.fill();
    }

    for (var r = 0; r < 7; r++) {
      var lx = (((r * 0.137 + pan * 0.5 + 1) % 1.2) - 0.1) * W;
      var w = Math.max(6, W * (0.012 + (r % 3) * 0.012));
      var col2 = FB_COL[(r + 1) % 5];
      var g2 = ctx2d.createLinearGradient(0, H * 0.58, 0, H);
      stopSafe(g2, 0, col2 + "0.15)");
      stopSafe(g2, 1, col2 + "0)");
      ctx2d.fillStyle = g2;
      ctx2d.fillRect(lx - w / 2, H * 0.58, w, H * 0.42);
    }
    ctx2d.globalCompositeOperation = "source-over";

    for (var p = 0; p < 10; p++) {
      var d = drops[p];
      if (!d) continue;
      var dg = ctx2d.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.4, d.r * 0.1, d.x, d.y, d.r * 1.1);
      stopSafe(dg, 0, "rgba(210,245,255,0.55)");
      stopSafe(dg, 0.55, "rgba(120,190,225,0.20)");
      stopSafe(dg, 1, "rgba(40,90,120,0.05)");
      ctx2d.fillStyle = dg;
      ctx2d.beginPath();
      ctx2d.arc(d.x, d.y, d.r, 0, 6.2832);
      ctx2d.fill();
      var tg = ctx2d.createLinearGradient(0, d.y - d.trail, 0, d.y);
      stopSafe(tg, 0, "rgba(140,200,230,0)");
      stopSafe(tg, 1, "rgba(150,210,235,0.14)");
      ctx2d.fillStyle = tg;
      ctx2d.fillRect(d.x - d.r * 0.28, d.y - d.trail, d.r * 0.5, d.trail);
    }

    ctx2d.globalCompositeOperation = "lighter";
    try { ctx2d.drawImage(lyrCv, 0, 0, W, H); } catch (e) {}
    var ry = layout.reflectY;
    if (isFinite(ry)) {
      ctx2d.save();
      ctx2d.globalAlpha = 0.16;
      ctx2d.translate(0, H * ry * 2);
      ctx2d.scale(1, -1);
      try { ctx2d.drawImage(lyrCv, 0, 0, W, H); } catch (e) {}
      ctx2d.restore();
      ctx2d.globalAlpha = 1;
    }
    ctx2d.globalCompositeOperation = "source-over";

    var vg = ctx2d.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    stopSafe(vg, 0, "rgba(0,0,0,0)");
    stopSafe(vg, 1, "rgba(0,0,0,0.72)");
    ctx2d.fillStyle = vg;
    ctx2d.fillRect(0, 0, W, H);
  }

  /* ============================================================
     10) WebGL —— 三段式：玻璃法线场 / 场景(霓虹散景+歌词) / 折射合成
     ============================================================ */
  var VS_FULL = [
    "varying vec2 vUv;",
    "void main(){",
    "  vUv = uv;",
    "  gl_Position = vec4(position.xy, 0.0, 1.0);",
    "}"
  ].join("\n");

  /* ---- 玻璃雨滴场：RG=法线 BA=透镜/湿度 ---- */
  var GLASS_FS = [
    "precision highp float;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform vec4 uDrops[26];",
    "varying vec2 vUv;",
    "float h21(vec2 p){",
    "  p = fract(p * vec2(123.34, 456.21));",
    "  p += dot(p, p + 45.32);",
    "  return fract(p.x * p.y);",
    "}",
    "vec2 h22(vec2 p){ return vec2(h21(p), h21(p + 19.19)); }",
    "void main(){",
    "  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;",
    "  vec2 n = vec2(0.0);",
    "  float lens = 0.0;",
    "  float wet = 0.0;",
    "  for (int i = 0; i < 26; i++){",
    "    vec4 D = uDrops[i];",
    "    if (D.z < 0.4) continue;",
    "    vec2 dd = (p - D.xy) / vec2(D.z, D.z * 1.06);",
    "    float q = length(dd);",
    "    if (q < 1.0){",
    "      float e = 1.0 - q;",
    "      n += (dd / max(q, 0.0001)) * (e * e * 1.10);",
    "      lens = max(lens, e);",
    "      wet = max(wet, smoothstep(0.0, 0.22, e));",
    "    }",
    "    float up = D.y - p.y;",
    "    if (up > 0.0 && up < D.w && D.w > 1.0){",
    "      float t = up / D.w;",
    "      float wx = max(1.0, D.z * (0.60 - 0.34 * t));",
    "      float xoff = p.x - D.x - sin(up * 0.045 + float(i) * 1.7) * D.z * 0.30 * t;",
    "      float band = exp(-pow(xoff / wx, 2.0)) * (1.0 - t);",
    "      float edge = clamp(xoff / wx, -1.0, 1.0);",
    "      n += vec2(edge * band * 0.50, 0.0);",
    "      wet = max(wet, band * 0.80);",
    "      lens = max(lens, band * 0.20);",
    "    }",
    "  }",
    "  float cell = 25.0;",
    "  vec2 c0 = floor(p / cell);",
    "  for (int j = -1; j <= 1; j++){",
    "    for (int k = -1; k <= 1; k++){",
    "      vec2 ci = c0 + vec2(float(k), float(j));",
    "      vec2 hh = h22(ci + 3.7);",
    "      float h3 = h21(ci * 1.13 + 7.7);",
    "      vec2 c = (ci + 0.15 + 0.7 * hh) * cell;",
    "      float r = 1.3 + h3 * 4.0;",
    "      vec2 dq = (p - c) / r;",
    "      float q = length(dq);",
    "      if (q < 1.0){",
    "        float e = 1.0 - q;",
    "        n += (dq / max(q, 0.0001)) * (e * e * 0.85);",
    "        lens = max(lens, e * 0.5);",
    "        wet = max(wet, 0.9);",
    "      }",
    "    }",
    "  }",
    "  float mist = 0.5 + 0.5 * sin(p.x * 0.011 + sin(p.y * 0.008 + uTime * 0.12) * 2.2 + uTime * 0.05);",
    "  wet = max(wet, mist * 0.035);",
    "  n = clamp(n, vec2(-1.0), vec2(1.0));",
    "  gl_FragColor = vec4(n * 0.5 + 0.5, clamp(lens, 0.0, 1.0), clamp(wet, 0.0, 1.0));",
    "}"
  ].join("\n");

  /* ---- 场景：虚化霓虹 + 湿沥青倒影 + 歌词 + 镜面倒影 ---- */
  var SCENE_FS = [
    "precision highp float;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform float uPan;",
    "uniform float uFocus;",
    "uniform float uBeat;",
    "uniform float uBass;",
    "uniform float uMid;",
    "uniform float uTreble;",
    "uniform float uLevel;",
    "uniform float uLineFlash;",
    "uniform float uHasLyric;",
    "uniform float uSoft;",
    "uniform float uReflectY;",
    "uniform vec3 uAccent;",
    "uniform sampler2D uLyric;",
    "varying vec2 vUv;",
    "float h11(float p){",
    "  p = fract(p * 0.1031);",
    "  p *= p + 33.33;",
    "  p *= p + p;",
    "  return fract(p);",
    "}",
    "float h21(vec2 p){",
    "  vec3 p3 = fract(vec3(p.xyx) * 0.1031);",
    "  p3 += dot(p3, p3.yzx + 33.33);",
    "  return fract((p3.x + p3.y) * p3.z);",
    "}",
    "vec3 neonPal(float k){",
    "  k = mod(k, 5.0);",
    "  if (k < 1.0) return vec3(0.16, 0.74, 1.0);",
    "  if (k < 2.0) return vec3(1.0, 0.40, 0.12);",
    "  if (k < 3.0) return vec3(1.0, 0.14, 0.48);",
    "  if (k < 4.0) return vec3(0.56, 0.48, 1.0);",
    "  return vec3(1.0, 0.80, 0.50);",
    "}",
    "vec3 bokehField(vec2 uv, float t, float pan, float aspect){",
    "  vec3 col = vec3(0.0);",
    "  vec2 pp = vec2(uv.x * aspect, uv.y);",
    "  for (int i = 0; i < 18; i++){",
    "    float fi = float(i);",
    "    float a1 = h11(fi + 1.3);",
    "    float a2 = h11(fi + 7.1);",
    "    float a3 = h11(fi + 13.7);",
    "    float a4 = h11(fi + 21.9);",
    "    float depth = 0.45 + a4 * 0.9;",
    "    float x = fract(a1 + t * (0.004 + 0.013 * a2) * depth + pan * 0.09 * depth);",
    "    x = x * 1.4 - 0.2;",
    "    float y = 0.17 + a3 * 0.64 + 0.014 * sin(t * 0.32 + fi * 1.7);",
    "    vec2 c = vec2(x * aspect, y);",
    "    float rad = (0.020 + 0.080 * a2) * (0.80 + depth * 0.55) * (1.0 + uBass * 0.22);",
    "    c.x += 0.006 * sin(t * 0.7 + fi * 2.3);",
    "    c.y += 0.004 * sin(t * 0.9 + fi * 1.1);",
    "    float d = length(pp - c);",
    "    float soft = 0.003 + rad * 0.22;",
    "    float disc = smoothstep(rad + soft, rad - soft, d);",
    "    float rim = smoothstep(rad * 0.66, rad * 0.98, d) * disc;",
    "    float glow = exp(-pow(d / max(rad * 0.62, 0.001), 2.0)) * 0.52;",
    "    float wide = step(0.66, a1);",
    "    float dw = length(vec2((pp.x - c.x) * mix(1.0, 0.20, wide), (pp.y - c.y) * 0.92));",
    "    float streak = smoothstep(rad * 1.60 + soft, rad * 1.05, dw) * wide;",
    "    vec3 lc = neonPal(fi + a2 * 2.0);",
    "    lc = mix(lc, uAccent * 1.35, 0.22);",
    "    float inten = (0.20 + 0.55 * a3) * (0.60 + 0.55 * uBass) * (0.82 + 0.50 * uLevel);",
    "    float vfade = smoothstep(0.01, 0.16, uv.y) * (1.0 - smoothstep(0.90, 1.0, uv.y));",
    "    col += lc * (disc * 0.62 + rim * 0.62 + glow + streak * 0.40) * inten * vfade;",
    "  }",
    "  return col;",
    "}",
    "vec3 roadField(vec2 uv, float t, float pan, float aspect){",
    "  vec3 col = vec3(0.0);",
    "  float below = smoothstep(0.54, 0.40, uv.y);",
    "  if (below <= 0.001) return col;",
    "  for (int i = 0; i < 7; i++){",
    "    float fi = float(i);",
    "    float a1 = h11(fi * 3.1 + 2.0);",
    "    float a2 = h11(fi * 5.7 + 9.0);",
    "    float x = fract(a1 + pan * 0.18 + t * 0.006) * 1.3 - 0.15;",
    "    float w = (0.016 + 0.042 * a2) / max(aspect, 0.2);",
    "    float dx = (uv.x - x) / w;",
    "    float dy = 0.53 - uv.y;",
    "    if (dy > 0.0){",
    "      float band = exp(-dx * dx);",
    "      float fall = exp(-dy * (5.5 + 9.0 * a2));",
    "      float ripple = 0.55 + 0.45 * sin(uv.x * 130.0 + t * 1.3 + fi * 2.1);",
    "      vec3 lc = neonPal(fi + 1.0);",
    "      col += lc * band * fall * ripple * below * (0.55 + 0.50 * uBass);",
    "    }",
    "  }",
    "  return col;",
    "}",
    "vec4 lyricSample(vec2 uv){",
    "  uv = clamp(uv, vec2(0.001), vec2(0.999));",
    "  vec2 d = vec2(uSoft, uSoft * 0.78);",
    "  vec4 s = texture2D(uLyric, uv) * 2.0;",
    "  s += texture2D(uLyric, uv + vec2(d.x, 0.0));",
    "  s += texture2D(uLyric, uv - vec2(d.x, 0.0));",
    "  s += texture2D(uLyric, uv + vec2(0.0, d.y));",
    "  s += texture2D(uLyric, uv - vec2(0.0, d.y));",
    "  return s / 6.0;",
    "}",
    "void main(){",
    "  vec2 uv = vUv;",
    "  float aspect = uRes.x / max(uRes.y, 1.0);",
    "  vec3 col = mix(vec3(0.004, 0.006, 0.013), vec3(0.010, 0.015, 0.028), smoothstep(0.0, 0.85, uv.y));",
    "  col += vec3(0.16, 0.36, 0.50) * 0.070 * exp(-pow((uv.y - 0.54) * 4.2, 2.0));",
    "  col += uAccent * 0.045 * exp(-pow((uv.y - 0.47) * 3.0, 2.0));",
    "  float fogN = h21(uv * uRes * 0.012 + vec2(uTime * 0.012, -uTime * 0.008));",
    "  col += vec3(0.020, 0.045, 0.065) * fogN * 0.55;",
    "  col += bokehField(uv, uTime, uPan, aspect);",
    "  float roadMask = smoothstep(0.50, 0.36, uv.y);",
    "  col *= mix(1.0, 0.70, roadMask);",
    "  col += vec3(0.006, 0.010, 0.016) * roadMask;",
    "  col += roadField(uv, uTime, uPan, aspect) * 1.15;",
    "  vec4 ly = lyricSample(uv);",
    "  float lyricGain = mix(0.82, 1.18, uFocus) + uLineFlash * 0.40 + uBeat * 0.20;",
    "  col += ly.rgb * ly.a * lyricGain;",
    "  float ry = 2.0 * uReflectY - uv.y;",
    "  if (uHasLyric > 0.5 && uv.y < uReflectY && ry > 0.0 && ry < 1.0){",
    "    float fade = exp(-(uReflectY - uv.y) * mix(12.0, 6.5, uFocus));",
    "    float wob = 0.0035 * sin(uv.y * 42.0 + uTime * 1.15) + 0.0028 * sin(uv.x * 24.0 - uTime * 0.75);",
    "    vec2 ruv = vec2(clamp(uv.x + wob, 0.001, 0.999), clamp(ry, 0.001, 0.999));",
    "    vec4 r1 = texture2D(uLyric, ruv);",
    "    vec4 r2 = texture2D(uLyric, ruv + vec2(0.0, 0.011));",
    "    vec4 r3 = texture2D(uLyric, ruv - vec2(0.0, 0.011));",
    "    vec4 r4 = texture2D(uLyric, ruv + vec2(0.007, 0.0));",
    "    vec4 r5 = texture2D(uLyric, ruv - vec2(0.007, 0.0));",
    "    vec4 rr = (r1 * 2.0 + r2 + r3 + r4 + r5) / 6.0;",
    "    col += rr.rgb * rr.a * vec3(0.60, 0.90, 1.0) * fade * 0.16;",
    "  }",
    "  col += vec3(0.004, 0.006, 0.010);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  /* ---- 最终合成：折射/色散 + 玻璃高光 + 变形宽银幕眩光 ---- */
  var FINAL_FS = [
    "precision highp float;",
    "uniform sampler2D uScene;",
    "uniform sampler2D uGlass;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform float uFocus;",
    "uniform float uBeat;",
    "uniform float uBass;",
    "uniform float uLevel;",
    "uniform float uFlare;",
    "uniform float uFlareX;",
    "uniform float uFlareY;",
    "uniform float uWhip;",
    "uniform float uWhipRot;",
    "uniform vec3 uAccent;",
    "uniform float uReduced;",
    "varying vec2 vUv;",
    "float h21(vec2 p){",
    "  vec3 p3 = fract(vec3(p.xyx) * 0.1031);",
    "  p3 += dot(p3, p3.yzx + 33.33);",
    "  return fract((p3.x + p3.y) * p3.z);",
    "}",
    "vec2 rot2(vec2 p, float a){",
    "  float c = cos(a); float s = sin(a);",
    "  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);",
    "}",
    "void main(){",
    "  vec2 uv = vUv;",
    "  vec2 rel = uv - 0.5;",
    "  rel = rot2(rel, uWhipRot);",
    "  rel.x += uWhip * 0.032;",
    "  rel.y += uWhip * 0.007;",
    "  uv = rel + 0.5;",
    "  uv += vec2(sin(uTime * 0.63) * 0.0016, cos(uTime * 0.47) * 0.0021) * (1.0 - 0.7 * uReduced);",
    "  uv = clamp(uv, vec2(0.0008), vec2(0.9992));",
    "  vec4 g = texture2D(uGlass, vUv);",
    "  vec2 n = g.rg * 2.0 - 1.0;",
    "  float lens = g.b;",
    "  float wet = g.a;",
    "  float glassFocus = 1.0 - uFocus;",
    "  float strength = (0.006 + 0.048 * lens) * (0.55 + 0.55 * glassFocus);",
    "  vec2 nUv = vec2(n.x, -n.y);",
    "  vec2 suv = clamp(uv - nUv * strength, vec2(0.0008), vec2(0.9992));",
    "  float disp = (0.0010 + 0.0034 * lens) * (0.55 + 0.75 * glassFocus) + abs(uWhip) * 0.0045;",
    "  vec2 dOff = nUv * disp * 0.55 + vec2(disp, 0.0);",
    "  vec3 col;",
    "  col.r = texture2D(uScene, clamp(suv + dOff, vec2(0.0008), vec2(0.9992))).r;",
    "  col.g = texture2D(uScene, suv).g;",
    "  col.b = texture2D(uScene, clamp(suv - dOff, vec2(0.0008), vec2(0.9992))).b;",
    "  vec3 nrm = normalize(vec3(nUv * 1.4, 0.72));",
    "  float glint = pow(max(dot(nrm, normalize(vec3(0.46, 0.63, 0.62))), 0.0), 26.0);",
    "  float glint2 = pow(max(dot(nrm, normalize(vec3(-0.52, 0.42, 0.58))), 0.0), 34.0);",
    "  col += vec3(0.72, 0.92, 1.0) * glint * (0.35 + 1.10 * glassFocus) * (0.30 + 0.70 * wet);",
    "  col += vec3(1.0, 0.62, 0.30) * glint2 * 0.55 * glassFocus;",
    "  float bead = smoothstep(0.42, 0.95, wet) * (1.0 - lens);",
    "  col += vec3(0.42, 0.74, 1.0) * bead * 0.060 * glassFocus;",
    "  float rim = smoothstep(0.60, 0.99, lens);",
    "  col *= 1.0 - 0.11 * rim * glassFocus;",
    "  col += vec3(0.45, 0.80, 1.0) * pow(abs(nUv.x), 1.6) * wet * 0.17 * glassFocus;",
    "  col += vec3(0.60, 0.88, 1.0) * pow(abs(nUv.x), 3.0) * wet * 0.22 * glassFocus;",
    "  col += mix(uAccent, vec3(0.66, 0.92, 1.0), 0.5) * rim * rim * 0.10 * glassFocus;",
    "  col += vec3(0.18, 0.32, 0.42) * wet * 0.018;",
    "  float fy = uv.y - uFlareY;",
    "  float band = exp(-pow(fy / 0.045, 2.0));",
    "  float along = exp(-pow((uv.x - uFlareX) / 0.50, 2.0));",
    "  col += uFlare * band * along * vec3(0.30, 0.68, 1.0) * 0.85;",
    "  col += uFlare * exp(-pow(fy / 0.007, 2.0)) * exp(-pow((uv.x - uFlareX) / 0.55, 2.0)) * vec3(0.76, 0.93, 1.0) * 0.45;",
    "  for (int i = 1; i <= 3; i++){",
    "    float fi = float(i);",
    "    vec2 gc = vec2(uFlareX, uFlareY) + vec2(-0.13 * fi, 0.035 * sin(fi * 2.1));",
    "    float gd = length((uv - gc) * vec2(uRes.x / max(uRes.y, 1.0), 1.0));",
    "    float gr = 0.012 + 0.010 * fi;",
    "    col += uFlare * vec3(0.40, 0.80, 1.0) * smoothstep(gr, gr * 0.38, gd) * 0.055;",
    "  }",
    "  col *= 1.0 + uBeat * 0.17;",
    "  float vig = smoothstep(1.18, 0.34, length((vUv - 0.5) * vec2(1.02, 1.18)));",
    "  col *= 0.42 + 0.58 * vig;",
    "  col *= mix(vec3(0.87, 0.94, 1.08), vec3(1.0), smoothstep(0.0, 0.62, vUv.y));",
    "  col += uAccent * 0.016;",
    "  col = col / (1.0 + max(col, 0.0) * 0.16);",
    "  float gn = h21(vUv * uRes + vec2(uTime * 37.0, uTime * 17.0));",
    "  col += (gn - 0.5) * 0.028 * (0.55 + 0.45 * uLevel);",
    "  gl_FragColor = vec4(max(col, 0.0), 1.0);",
    "}"
  ].join("\n");

  function bootGL() {
    if (renderer || GL_OK) return;
    if (typeof THREE === "undefined" || !THREE) { reportErr(new Error("three unavailable")); return; }
    try {
      var T = THREE;
      renderer = new T.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
      renderer.domElement.id = "glcv";
      renderer.setClearColor(0x000000, 1);
      renderer.autoClear = true;
      try {
        if (T.LinearSRGBColorSpace !== undefined) renderer.outputColorSpace = T.LinearSRGBColorSpace;
        renderer.toneMapping = T.NoToneMapping;
      } catch (e0) {}

      glDpr = Math.min(2, DPR);
      renderer.setPixelRatio(glDpr);
      renderer.setSize(W, H, false);

      cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      quadGeo = new T.PlaneGeometry(2, 2);

      var rtOpt = {
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        format: T.RGBAFormat,
        type: T.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false
      };
      sceneRT = new T.WebGLRenderTarget(
        Math.max(4, Math.round(W * glDpr)),
        Math.max(4, Math.round(H * glDpr)), rtOpt);
      glassRT = new T.WebGLRenderTarget(
        Math.max(4, Math.round(W * glDpr * 0.5)),
        Math.max(4, Math.round(H * glDpr * 0.5)), rtOpt);
      try {
        sceneRT.texture.colorSpace = T.NoColorSpace;
        glassRT.texture.colorSpace = T.NoColorSpace;
      } catch (e1) {}

      glassU = {
        uRes: { value: new T.Vector2(W, H) },
        uTime: { value: 0 },
        uDrops: { value: [] }
      };
      var dv = [];
      for (var i = 0; i < 26; i++) dv.push(new T.Vector4(0, 0, 0, 0));
      glassU.uDrops.value = dv;

      lyricTex = new T.CanvasTexture(lyrCv);
      lyricTex.minFilter = T.LinearFilter;
      lyricTex.magFilter = T.LinearFilter;
      lyricTex.generateMipmaps = false;
      try { lyricTex.colorSpace = T.NoColorSpace; } catch (e2) {}

      sceneU = {
        uRes: { value: new T.Vector2(W, H) },
        uTime: { value: 0 },
        uPan: { value: 0 },
        uFocus: { value: 0.5 },
        uBeat: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uTreble: { value: 0 },
        uLevel: { value: 0 },
        uLineFlash: { value: 0 },
        uHasLyric: { value: 0 },
        uSoft: { value: 0.003 },
        uReflectY: { value: layout.reflectY },
        uAccent: { value: new T.Vector3(accent[0] / 255, accent[1] / 255, accent[2] / 255) },
        uLyric: { value: lyricTex }
      };

      finalU = {
        uScene: { value: sceneRT.texture },
        uGlass: { value: glassRT.texture },
        uRes: { value: new T.Vector2(W, H) },
        uTime: { value: 0 },
        uFocus: { value: 0.5 },
        uBeat: { value: 0 },
        uBass: { value: 0 },
        uLevel: { value: 0 },
        uFlare: { value: 0 },
        uFlareX: { value: 0 },
        uFlareY: { value: 0.5 },
        uWhip: { value: 0 },
        uWhipRot: { value: 0 },
        uAccent: { value: new T.Vector3(accent[0] / 255, accent[1] / 255, accent[2] / 255) },
        uReduced: { value: RM ? 1 : 0 }
      };

      glassMat = new T.ShaderMaterial({
        uniforms: glassU, vertexShader: VS_FULL, fragmentShader: GLASS_FS,
        depthTest: false, depthWrite: false, transparent: false
      });
      sceneMat = new T.ShaderMaterial({
        uniforms: sceneU, vertexShader: VS_FULL, fragmentShader: SCENE_FS,
        depthTest: false, depthWrite: false, transparent: false
      });
      finalMat = new T.ShaderMaterial({
        uniforms: finalU, vertexShader: VS_FULL, fragmentShader: FINAL_FS,
        depthTest: false, depthWrite: false, transparent: false
      });

      glassScene = new T.Scene();
      quadMeshG = new T.Mesh(quadGeo, glassMat);
      glassScene.add(quadMeshG);
      sceneScene = new T.Scene();
      quadMeshS = new T.Mesh(quadGeo, sceneMat);
      sceneScene.add(quadMeshS);
      finalScene = new T.Scene();
      quadMeshF = new T.Mesh(quadGeo, finalMat);
      finalScene.add(quadMeshF);

      document.body.appendChild(renderer.domElement);

      resize();
      drawLyricCanvas(true);
      GL_OK = true;
      if (cv) cv.style.display = "none";
    } catch (e) {
      GL_OK = false;
      try {
        if (renderer && renderer.domElement && renderer.domElement.parentNode) {
          renderer.domElement.parentNode.removeChild(renderer.domElement);
        }
      } catch (e2) {}
      renderer = null;
      reportErr(e);
    }
  }

  /* ============================================================
     11) 运行时动态
     ============================================================ */
  var sceneT = 0;
  var panV = 0;
  var beatEnv = 0;
  var lineFlash = 0;
  var focusV = 0.5;
  var whip = 0, whipVel = 0;
  var flareStart = -100;
  var flareY = 0.5;
  var flareLevel = 0;
  var flareEnv = 0;
  var flareX = 0;
  var liveS = { bass: 0, mid: 0, treble: 0, level: 0 };
  var liveTarget = { bass: 0, mid: 0, treble: 0, level: 0, bpm: 0 };

  function renderGL() {
    if (!renderer || !GL_OK) return;
    var t = sceneT;
    glassU.uTime.value = t;
    sceneU.uTime.value = t;
    finalU.uTime.value = t;

    glassU.uRes.value.set(W, H);
    sceneU.uRes.value.set(W, H);
    finalU.uRes.value.set(W, H);

    sceneU.uPan.value = panV;
    sceneU.uFocus.value = focusV;
    sceneU.uBeat.value = beatEnv;
    sceneU.uBass.value = liveS.bass;
    sceneU.uMid.value = liveS.mid;
    sceneU.uTreble.value = liveS.treble;
    sceneU.uLevel.value = liveS.level;
    sceneU.uLineFlash.value = lineFlash;
    sceneU.uHasLyric.value = S.lines.length > 0 ? 1 : 0;
    sceneU.uSoft.value = lerp(0.0060, 0.0015, focusV);
    sceneU.uReflectY.value = layout.reflectY;

    finalU.uFocus.value = focusV;
    finalU.uBeat.value = beatEnv;
    finalU.uBass.value = liveS.bass;
    finalU.uLevel.value = liveS.level;
    finalU.uFlare.value = flareEnv;
    finalU.uFlareX.value = flareX;
    finalU.uFlareY.value = flareY;
    finalU.uWhip.value = whip * (RM ? 0.35 : 1);
    finalU.uWhipRot.value = whip * (RM ? 0.35 : 1) * 0.012;
    finalU.uReduced.value = RM ? 1 : 0;

    renderer.setRenderTarget(glassRT);
    renderer.render(glassScene, cam);
    renderer.setRenderTarget(sceneRT);
    renderer.render(sceneScene, cam);
    renderer.setRenderTarget(null);
    renderer.render(finalScene, cam);
  }

  /* ============================================================
     12) 主循环
     ============================================================ */
  var lastNow = 0;

  function frame(now) {
    var js0 = performance.now();
    try {
      if (!lastNow) lastNow = now;
      var dt = (now - lastNow) / 1000;
      lastNow = now;
      if (!isFinite(dt) || dt < 0) dt = 0;
      dt = Math.min(0.05, dt);

      sceneT += dt;
      panV += dt * 0.42 * (0.7 + liveS.bass * 0.6);
      if (panV > 1000) panV -= 1000;

      if (S.playing) S.t += dt;
      if (!isFinite(S.t)) S.t = 0;

      liveS.bass += (liveTarget.bass - liveS.bass) * Math.min(1, dt * 4.5);
      liveS.mid += (liveTarget.mid - liveS.mid) * Math.min(1, dt * 4.0);
      liveS.treble += (liveTarget.treble - liveS.treble) * Math.min(1, dt * 5.5);
      liveS.level += (liveTarget.level - liveS.level) * Math.min(1, dt * 4.0);

      var i = idxAt(S.t);
      if (i !== S.idx) {
        var prev = S.idx;
        S.idx = i;
        if (i !== layout.idx) {
          buildLayout(i);
          lastLineChange = sceneT;
          lineFlash = 1;
          whipVel += (i > prev ? 1 : -1) * (RM ? 0.55 : 1.9);
          drawLyricCanvas(true);
        }
      }

      var lineNow = (S.idx >= 0 && S.lines[S.idx]) ? S.lines[S.idx] : null;
      if (hasText && lineNow) {
        var span = Math.max(4, lineNow.dur || 5) + 2.6;
        if (S.t - lineNow.t < span) drawLyricCanvas(false);
      }

      beatEnv *= Math.exp(-dt * 3.3);
      lineFlash *= Math.exp(-dt * 2.6);

      if (window.__liziShake === false) { whip = 0; whipVel = 0; }
      whipVel += (-whip * 110 - whipVel * 13) * dt;
      whip += whipVel * dt;
      whip = clamp(whip, -1.2, 1.2);

      var fp = (sceneT - flareStart) / 0.85;
      if (fp >= 0 && fp <= 1) {
        flareEnv = Math.pow(1 - fp, 1.55) * clamp(flareLevel, 0, 1);
        flareX = -0.25 + fp * 1.5;
      } else {
        flareEnv = 0;
      }

      var fTarget = 0.5 + 0.5 * Math.sin(sceneT * 0.34 - 0.4);
      if (sceneT - lastLineChange < 1.4) fTarget = Math.max(fTarget, 0.94);
      if (sceneT - lastBeatAt < 0.55) fTarget = Math.min(fTarget, 0.28);
      fTarget = clamp(fTarget, 0, 1);
      focusV += (fTarget - focusV) * Math.min(1, dt * 3.2);

      updateDrops(dt * (RM ? 0.55 : 1));

      if (GL_OK && renderer) renderGL();
      else drawFallback();

      S.frames++;
    } catch (e) {
      reportErr(e);
    }
    S.js = performance.now() - js0;
    requestAnimationFrame(frame);
  }

  /* ============================================================
     13) 启动
     ============================================================ */
  addEventListener("resize", resize);
  resize();
  requestAnimationFrame(frame);
})();
