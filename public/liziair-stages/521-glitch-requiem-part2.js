

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '赛博挽歌',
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
     1) 自检口：最外层、无条件、直接由当前状态计算
     ============================================================ */
  var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
  var RM = false;
  try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
  var RMK = RM ? 0.35 : 1;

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
      gl: true,
      rm: RM
    };
  };

  /* ============================================================
     2) 通用小工具
     ============================================================ */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hash01(n) {
    var x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }
  var lastErrLog = 0;
  function reportErr(e) {
    var msg = (e && e.message) ? e.message : String(e || "error");
    S.err = String(msg).slice(0, 240);
    var n = performance.now();
    if (n - lastErrLog > 1000) {
      lastErrLog = n;
      try { console.error(e); } catch (_) {}
    }
  }
  function addStop(gr, p, c) {
    if (!gr) return;
    try { gr.addColorStop(clamp(p, 0, 1), c); } catch (e) { reportErr(e); }
  }
  function post(m) {
    try {
      m.__c100 = 1;
      parent.postMessage(m, "*");
    } catch (e) {}
  }

  /* ============================================================
     3) ready：第一个 rAF 无条件发一次 + 800ms 兜底
     ============================================================ */
  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) { console.error(e); }
  }

  var bootScheduled = false;
  function scheduleBoot() {
    if (bootScheduled) return;
    bootScheduled = true;
    /* 重活全部等到 ready 之后再启动 */
    setTimeout(function () {
      try { bootGL(); } catch (e) { reportErr(e); }
    }, 60);
  }

  requestAnimationFrame(function () { sendReady(); scheduleBoot(); });
  setTimeout(function () { sendReady(); scheduleBoot(); }, 800);

  /* ============================================================
     4) 颜色 / 状态
     ============================================================ */
  var ACC = [0, 245, 212];
  var ACC_FALLBACK = [0, 245, 212];
  var ACCCSS = "rgba(0,245,212,";
  var CYANCSS = "rgba(0,245,212,";
  var MAGCSS = "rgba(255,0,85,";
  var YELCSS = "rgba(255,230,0,";

  var SONG = { name: "", artists: "" };
  var DUR = 0;

  var LV = { bpm: 0, level: 0, bass: 0, mid: 0, treble: 0 };
  var BEAT = { level: 0, index: 0 };
  var G = { amt: 0, eff: 0, seed: 1, lastSeed: 0, nextIdle: 0 };
  var CUT = { at: -99999, until: 0, sign: 1 };
  var TRK = { x: 0, y: 0, at: -99999 };
  var camShake = 0;

  var linesVersion = 0;
  var curLineKey = "";

  function rebuildAccent() {
    ACCCSS = "rgba(" + ACC[0] + "," + ACC[1] + "," + ACC[2] + ",";
    try { applyAccentGL(); } catch (e) {}
  }

  function normAccent(a) {
    if (Array.isArray(a) && a.length >= 3) {
      var r = Math.round(Number(a[0])), g = Math.round(Number(a[1])), b = Math.round(Number(a[2]));
      if (isFinite(r) && isFinite(g) && isFinite(b) && (r + g + b) > 12) {
        return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
      }
    }
    return ACC_FALLBACK.slice();
  }

  /* ============================================================
     5) 画布 / 尺寸
     ============================================================ */
  var glCanvas = document.getElementById("gl");
  var lyrCanvas = document.getElementById("lyr");
  var lctx = lyrCanvas.getContext("2d", { alpha: true });
  var lyrBuf = document.createElement("canvas");
  var bctx = lyrBuf.getContext("2d", { alpha: true });

  var W = 1440, H = 900, DPR = 1;

  var SANS = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Source Han Sans SC","Noto Sans SC",sans-serif';
  var MONO = '"Consolas","SFMono-Regular","Menlo","Liberation Mono",monospace';

  function resize() {
    var w = Number(window.innerWidth || 0);
    var h = Number(window.innerHeight || 0);
    if (!isFinite(w) || w <= 0) w = 1440;
    if (!isFinite(h) || h <= 0) h = 900;
    W = Math.round(w); H = Math.round(h);
    DPR = Math.min(2, window.devicePixelRatio || 1);
    if (!isFinite(DPR) || DPR <= 0) DPR = 1;

    lyrCanvas.width = Math.max(2, Math.round(W * DPR));
    lyrCanvas.height = Math.max(2, Math.round(H * DPR));
    lyrCanvas.style.width = W + "px";
    lyrCanvas.style.height = H + "px";
    lctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    lyrBuf.width = lyrCanvas.width;
    lyrBuf.height = lyrCanvas.height;
    bctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    curLineKey = "";
    resizeGL();
  }

  addEventListener("resize", resize, { passive: true });
  resize();

  /* ============================================================
     6) 歌词索引 / 时间
     ============================================================ */
  function idxAt(t) {
    var a = S.lines;
    if (!a || !a.length) return -1;
    var lo = 0, hi = a.length - 1, best = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (a[m] && a[m].t <= t + 0.02) { best = m; lo = m + 1; }
      else hi = m - 1;
    }
    return best;
  }

  function lineCharTimes(line) {
    var chars = Array.from(line && line.text != null ? String(line.text) : "");
    var n = chars.length;
    var out = new Array(n);
    var d = (line && line.dur > 0) ? line.dur : Math.max(2.4, n * 0.26);
    var cs = line && line.chars;
    var i, k;
    if (cs && cs.length) {
      var t0 = Number(cs[0] && cs[0].t);
      var rel = isFinite(t0) && t0 < line.t - 0.08;
      for (i = 0; i < n; i++) {
        var j = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
        var rec = cs[j] || null;
        var ct = rec ? Number(rec.t) : NaN;
        if (isFinite(ct)) out[i] = rel ? line.t + ct : ct;
        else out[i] = line.t + d * 0.9 * i / Math.max(1, n);
      }
    } else {
      for (k = 0; k < n; k++) out[k] = line.t + d * 0.9 * k / Math.max(1, n);
    }
    return { chars: chars, times: out, dur: d };
  }

  function activeChar(times, t) {
    if (!times || !times.length) return -1;
    var k = -1;
    for (var i = 0; i < times.length; i++) {
      if (isFinite(times[i]) && times[i] <= t + 0.001) k = i;
    }
    return k;
  }

  function setIdx(ni) {
    if (!isFinite(ni)) ni = -1;
    if (ni < -1) ni = -1;
    if (ni === S.idx) return;
    S.idx = ni;
    curLineKey = "";
    if (ni >= 0) {
      var now = performance.now();
      G.amt = Math.max(G.amt, RM ? 0.35 : 0.98);
      G.seed = Math.random() * 1000;
      G.lastSeed = now;
      CUT.at = now;
      CUT.until = now + 150;
      CUT.sign = -CUT.sign;
      TRK.at = now;
      TRK.x = W * 0.5 + (Math.random() - 0.5) * W * 0.55;
      TRK.y = H * 0.46 + (Math.random() - 0.5) * H * 0.30;
    }
  }

  function syncIdx() {
    var ni = idxAt(S.t);
    if (ni !== S.idx) setIdx(ni);
  }

  /* ============================================================
     7) 消息
     ============================================================ */
  function handleInit(p) {
    p = p || {};
    var song = p.song || {};
    var nm = song.name == null ? "" : String(song.name);
    var ar = "";
    if (Array.isArray(song.artists)) {
      var parts = [];
      for (var q = 0; q < song.artists.length; q++) {
        if (song.artists[q] != null) parts.push(String(song.artists[q]));
      }
      ar = parts.join(" / ");
    } else if (song.artists != null) {
      ar = String(song.artists);
    }
    SONG.name = nm;
    SONG.artists = ar;

    var raw = Array.isArray(p.lines) ? p.lines : [];
    var arr = [];
    for (var i = 0; i < raw.length; i++) {
      var l = raw[i];
      if (!l || typeof l !== "object") continue;
      var lt = Number(l.t);
      var ld = Number(l.dur);
      arr.push({
        t: isFinite(lt) ? lt : 0,
        dur: isFinite(ld) && ld > 0 ? ld : 0,
        text: l.text == null ? "" : String(l.text),
        chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
      });
    }
    arr.sort(function (a, b) { return a.t - b.t; });

    S.lines = arr;
    linesVersion++;
    S.idx = -1;
    curLineKey = "";

    ACC = normAccent(p.accent);
    rebuildAccent();

    var dd = Number(p.duration);
    DUR = (isFinite(dd) && dd > 0) ? dd : 0;

    if (typeof p.playing === "boolean") S.playing = p.playing;
    else S.playing = true;

    var now = performance.now();
    G.amt = Math.max(G.amt, RM ? 0.25 : 0.8);
    G.seed = Math.random() * 1000;
    CUT.at = now;
    CUT.until = now + 120;
    CUT.sign = -CUT.sign;
  }

  addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || d.__c100 !== 1) return;
    var p = d.payload || {};
    try {
      if (d.type === "init") {
        handleInit(p);
      } else if (d.type === "tick") {
        var t = Number(p.time);
        if (isFinite(t)) S.t = t;               /* 无条件采纳，只挡 NaN/Infinity */
        if (typeof p.playing === "boolean") S.playing = p.playing;
        syncIdx();
      } else if (d.type === "beat") {
        var bl = Number(p.level);
        BEAT.level = isFinite(bl) ? clamp(bl, 0, 1) : 0.6;
        var bi = Number(p.index);
        BEAT.index = isFinite(bi) ? bi : 0;
        camShake = Math.min(1.4, camShake + BEAT.level * 0.85);
        G.amt = Math.min(1, G.amt + (0.22 + BEAT.level * 0.62) * RMK);
        G.seed = Math.random() * 1000;
      } else if (d.type === "live") {
        var bb = Number(p.bpm);
        LV.bpm = isFinite(bb) ? bb : 0;
        LV.level = clamp(Number(p.level) || 0, 0, 1);
        LV.bass = clamp(Number(p.bass) || 0, 0, 1);
        LV.mid = clamp(Number(p.mid) || 0, 0, 1);
        LV.treble = clamp(Number(p.treble) || 0, 0, 1);
        if (typeof p.playing === "boolean") S.playing = p.playing;
        if (LV.bass > 0.65 && !RM) {
          G.amt = Math.max(G.amt, 0.18 + (LV.bass - 0.65) * 1.5);
        }
      }
    } catch (e) {
      reportErr(e);
    }
  });

  /* 活动 / 空格转发 */
  var lastAct = 0;
  addEventListener("mousemove", function () {
    var n = performance.now();
    if (n - lastAct > 120) { lastAct = n; post({ type: "activity" }); }
  }, { passive: true });
  addEventListener("pointerdown", function () { post({ type: "activity" }); }, { passive: true });
  addEventListener("keydown", function (e) {
    if (e.code === "Space" || e.key === " " || e.keyCode === 32) {
      post({ type: "key", payload: { key: "Space" } });
      try { e.preventDefault(); } catch (_) {}
    }
  });

  /* ============================================================
     8) 2D：辅助绘制
     ============================================================ */
  var SCR = "ﾊﾐﾋｰｳｼﾅﾓﾆｻﾜﾂｵﾘｱﾎﾃﾏｹﾒｴｶｷﾑﾕﾗｾﾈｽﾀﾇﾍ0123456789ABCDEF#%&@$*<>/\\|=+";

  function fmtTime(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60);
    var s = Math.floor(t % 60);
    var cs = Math.floor((t - Math.floor(t)) * 100);
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s + "." + (cs < 10 ? "0" : "") + cs;
  }

  function drawCorners(pad) {
    var L = Math.max(16, Math.min(30, W * 0.022));
    var x0 = pad, y0 = pad, x1 = W - pad, y1 = H - pad;
    lctx.strokeStyle = "rgba(0,245,212,0.35)";
    lctx.lineWidth = 1.2;
    var pts = [
      [x0, y0 + L, x0, y0, x0 + L, y0],
      [x1 - L, y0, x1, y0, x1, y0 + L],
      [x0, y1 - L, x0, y1, x0 + L, y1],
      [x1 - L, y1, x1, y1, x1, y1 - L]
    ];
    for (var i = 0; i < pts.length; i++) {
      lctx.beginPath();
      lctx.moveTo(pts[i][0], pts[i][1]);
      lctx.lineTo(pts[i][2], pts[i][3]);
      lctx.lineTo(pts[i][4], pts[i][5]);
      lctx.stroke();
    }
  }

  function drawHexStreams(now, inset) {
    if (W < 860) return;
    var rows = Math.min(28, Math.floor((H * 0.55) / 22));
    var seed = Math.floor(now / 110);
    var cols = 2;
    lctx.font = '500 10px ' + MONO;
    for (var c = 0; c < cols; c++) {
      var side = c === 0 ? -1 : 1;
      lctx.textAlign = side < 0 ? "left" : "right";
      for (var r = 0; r < rows; r++) {
        var hv = Math.floor(hash01(seed * 0.31 + r * 7.71 + c * 51.3) * 65535).toString(16).toUpperCase();
        while (hv.length < 4) hv = "0" + hv;
        var al = 0.045 + 0.06 * hash01(seed * 0.13 + r * 3.7 + c * 9.1);
        lctx.fillStyle = side < 0 ? (CYANCSS + al + ")") : (MAGCSS + al + ")");
        lctx.fillText(hv, side < 0 ? inset + 12 : W - inset - 12, inset + 62 + r * 22);
      }
    }
  }

  function drawSpectrumHUD(inset) {
    var b = LV.bass, m = LV.mid, t = LV.treble;
    var bx = inset + 12;
    var by = H - inset - 26;
    var bw = 3, gap = 2;
    var vals = [b, m, t];
    lctx.textAlign = "left";
    for (var g = 0; g < 3; g++) {
      var v = clamp(vals[g], 0, 1);
      for (var i = 0; i < 9; i++) {
        var on = (i / 9) < v;
        lctx.fillStyle = on ? (g === 0 ? CYANCSS + "0.55)" : g === 1 ? ACCCSS + "0.5)" : MAGCSS + "0.5)") : "rgba(255,255,255,0.08)";
        lctx.fillRect(bx + g * 38 + i * (bw + gap), by, bw, 9);
      }
    }
  }

  function drawHUD(now) {
    var inset = Math.max(14, Math.min(W, H) * 0.028);
    var small = Math.max(9, Math.min(12, W * 0.0088));
    lctx.save();
    lctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    drawCorners(inset);
    drawHexStreams(now, inset);

    lctx.font = '600 ' + small + 'px ' + MONO;
    lctx.textBaseline = "alphabetic";
    lctx.textAlign = "left";
    lctx.fillStyle = "rgba(0,245,212,0.55)";
    lctx.fillText("SIGNAL//521  GLITCH REQUIEM", inset + 12, inset + 20);

    var nm = SONG.name ? SONG.name : "UNKNOWN TRACK";
    var ar = SONG.artists ? (" / " + SONG.artists) : "";
    lctx.font = '500 ' + (small + 1) + 'px ' + SANS;
    lctx.fillStyle = "rgba(225,248,250,0.40)";
    lctx.fillText((nm + ar).slice(0, 60), inset + 12, inset + 38);

    lctx.font = '600 ' + small + 'px ' + MONO;
    lctx.textAlign = "right";
    lctx.fillStyle = "rgba(0,245,212,0.48)";
    lctx.fillText("T+" + fmtTime(S.t) + "  " + (S.playing ? "RUN" : "HOLD"), W - inset - 12, inset + 20);
    lctx.fillStyle = "rgba(255,0,85,0.42)";
    lctx.fillText("BPM " + (LV.bpm > 0 ? Math.round(LV.bpm) : "--") + "   CH 521", W - inset - 12, inset + 38);

    /* 进度条 */
    if (DUR > 0) {
      var pw = Math.max(40, W - 2 * (inset + 12));
      var py = H - inset - 8;
      lctx.fillStyle = "rgba(255,255,255,0.10)";
      lctx.fillRect(inset + 12, py, pw, 1.5);
      lctx.fillStyle = "rgba(0,245,212,0.55)";
      lctx.fillRect(inset + 12, py, pw * clamp(S.t / DUR, 0, 1), 1.5);
      lctx.fillStyle = "rgba(255,0,85,0.7)";
      lctx.fillRect(inset + 12 + pw * clamp(S.t / DUR, 0, 1) - 1, py - 2, 2, 5.5);
    }

    drawSpectrumHUD(inset);

    /* 锁定框（换句时闪现） */
    var age = now - TRK.at;
    if (age >= 0 && age < 1500) {
      var a = (1 - age / 1500) * 0.55;
      var tx = clamp(TRK.x, inset + 60, W - inset - 60);
      var ty = clamp(TRK.y, inset + 60, H - inset - 60);
      var tw = 88, th = 30;
      var jx = (hash01(Math.floor(now / 45)) - 0.5) * 8 * G.eff;
      var jy = (hash01(Math.floor(now / 45) + 5) - 0.5) * 6 * G.eff;
      lctx.strokeStyle = "rgba(255,230,0," + a.toFixed(3) + ")";
      lctx.lineWidth = 1;
      var L2 = 9;
      lctx.beginPath();
      lctx.moveTo(tx - tw / 2 + jx, ty - th / 2 + L2 + jy);
      lctx.lineTo(tx - tw / 2 + jx, ty - th / 2 + jy);
      lctx.lineTo(tx - tw / 2 + L2 + jx, ty - th / 2 + jy);
      lctx.moveTo(tx + tw / 2 - L2 + jx, ty - th / 2 + jy);
      lctx.lineTo(tx + tw / 2 + jx, ty - th / 2 + jy);
      lctx.lineTo(tx + tw / 2 + jx, ty - th / 2 + L2 + jy);
      lctx.moveTo(tx + tw / 2 + jx, ty + th / 2 - L2 + jy);
      lctx.lineTo(tx + tw / 2 + jx, ty + th / 2 + jy);
      lctx.lineTo(tx + tw / 2 - L2 + jx, ty + th / 2 + jy);
      lctx.moveTo(tx - tw / 2 + L2 + jx, ty + th / 2 + jy);
      lctx.lineTo(tx - tw / 2 + jx, ty + th / 2 + jy);
      lctx.lineTo(tx - tw / 2 + jx, ty + th / 2 - L2 + jy);
      lctx.stroke();
      lctx.beginPath();
      lctx.moveTo(tx - 4 + jx, ty + jy); lctx.lineTo(tx + 4 + jx, ty + jy);
      lctx.moveTo(tx + jx, ty - 4 + jy); lctx.lineTo(tx + jx, ty + 4 + jy);
      lctx.stroke();
      lctx.font = '500 9px ' + MONO;
      lctx.textAlign = "left";
      lctx.fillStyle = "rgba(255,230,0," + (a * 0.9).toFixed(3) + ")";
      lctx.fillText("TRK" + (S.idx >= 0 ? ("0" + (S.idx + 1)).slice(-2) : "00") + "//LOCK", tx - tw / 2 + jx, ty - th / 2 - 5 + jy);
    }

    lctx.restore();
  }

  /* ============================================================
     9) 2D：歌词
     ============================================================ */
  function drawEmpty(now) {
    var cy = H * 0.52;
    var fs = Math.min(W * 0.062, H * 0.095, 96);
    lctx.save();
    lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    lctx.textAlign = "center";
    lctx.textBaseline = "middle";
    lctx.font = '900 ' + fs + 'px ' + MONO;
    lctx.shadowColor = ACCCSS + "0.8)";
    lctx.shadowBlur = 26 + LV.level * 30;
    lctx.fillStyle = "rgba(225,255,250,0.92)";
    lctx.fillText("NO SIGNAL", W / 2, cy);
    lctx.shadowBlur = 0;
    lctx.globalCompositeOperation = "lighter";
    lctx.fillStyle = "rgba(0,245,212,0.22)";
    lctx.fillText("NO SIGNAL", W / 2 - 3 - G.eff * 9, cy);
    lctx.fillStyle = "rgba(255,0,85,0.20)";
    lctx.fillText("NO SIGNAL", W / 2 + 3 + G.eff * 9, cy);
    lctx.globalCompositeOperation = "source-over";

    lctx.font = '600 ' + Math.max(10, fs * 0.18) + 'px ' + MONO;
    lctx.fillStyle = YELCSS + "0.42)";
    lctx.fillText("// 521  GLITCH REQUIEM", W / 2, cy - fs * 0.95);

    lctx.font = '500 ' + Math.max(13, fs * 0.235) + 'px ' + SANS;
    lctx.fillStyle = "rgba(150,212,218,0.55)";
    lctx.fillText("歌词信号缺失 · AWAITING DATA STREAM", W / 2, cy + fs * 0.82);

    lctx.font = '500 10px ' + MONO;
    lctx.fillStyle = "rgba(0,245,212,0.35)";
    lctx.fillText("[ RECONNECTING / 等待下一段数据 ]", W / 2, cy + fs * 1.12);
    lctx.restore();
  }

  function drawStandby(now) {
    var blink = 0.3 + 0.35 * (0.5 + 0.5 * Math.sin(now * 0.004));
    lctx.save();
    lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    lctx.textAlign = "center";
    lctx.textBaseline = "middle";
    lctx.font = '600 ' + Math.max(10, Math.min(14, W * 0.012)) + 'px ' + MONO;
    lctx.fillStyle = "rgba(0,245,212," + blink.toFixed(3) + ")";
    lctx.fillText("> LINK STANDBY_", W / 2, H * 0.57);
    lctx.font = '500 9px ' + MONO;
    lctx.fillStyle = "rgba(255,0,85,0.22)";
    lctx.fillText("AWAITING FIRST LINE", W / 2, H * 0.57 + 22);
    lctx.restore();
  }

  function drawLyric(now) {
    if (!S.lines || !S.lines.length) { drawEmpty(now); return; }
    if (S.idx < 0) { drawStandby(now); return; }
    var line = S.lines[S.idx];
    if (!line) { drawStandby(now); return; }

    var info = lineCharTimes(line);
    var chars = info.chars;
    var n = chars.length;
    if (!n) return;
    var times = info.times;

    var fs = Math.min(H * 0.122, W * 0.098);
    if (W < 720) fs = Math.min(fs, H * 0.085);
    fs = Math.max(16, fs);
    var maxW = W * (W < 720 ? 0.90 : 0.86);
    var widths = [], total = 0, gap = 0;
    var i;

    function measureFont(fsz) {
      bctx.font = '900 ' + fsz + 'px ' + SANS;
      widths = [];
      total = 0;
      for (var k = 0; k < n; k++) {
        var w = bctx.measureText(chars[k]).width;
        if (!isFinite(w) || w <= 0) w = fsz * 0.62;
        widths.push(w);
        total += w;
      }
      gap = Math.min(fsz * 0.07, 12);
      total += gap * Math.max(0, n - 1);
    }
    measureFont(fs);
    if (total > maxW) {
      fs = Math.max(14, fs * maxW / total);
      measureFont(fs);
    }

    var baseY = H * (W < 720 ? 0.615 : 0.585);
    var sinceCut = now - CUT.at;
    var tilt = 0;
    if (!RM && sinceCut >= 0 && sinceCut < 900) {
      tilt = CUT.sign * 0.05 * Math.exp(-sinceCut / 230) * Math.sin(sinceCut * 0.018 + 1.2);
    }

    /* ---- 在透明缓冲里画整句，之后按条带撕裂 ---- */
    bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    bctx.clearRect(0, 0, W, H);
    bctx.save();
    bctx.translate(W / 2, baseY);
    bctx.rotate(tilt);
    bctx.translate(-W / 2, -baseY);

    var shift = 0;
    if (G.eff > 0.12 && !RM) {
      shift = (hash01(Math.floor(now / 45) + 7.3) - 0.5) * 20 * G.eff;
    }

    var act = activeChar(times, S.t);
    var xs = new Array(n);
    var x = (W - total) / 2;

    for (i = 0; i < n; i++) {
      var ch = chars[i];
      var cw = widths[i] || fs * 0.6;
      var cx = x + cw / 2 + shift;
      xs[i] = cx;
      var ct = times[i];
      var locked = isFinite(ct) ? (S.t >= ct) : (S.t >= line.t);
      var sinceLock = locked ? (S.t - ct) : -1;
      var gy = baseY + Math.sin(now * 0.0016 + i * 0.73) * (RM ? 0.3 : 0.9);

      if (ch === " " || ch === "　" || ch === " ") {
        x += cw + gap;
        continue;
      }

      if (!locked) {
        var near = isFinite(ct) && (ct - S.t) < 0.18;
        var tick = Math.floor(now / (near ? 30 : 68) + i * 3.13);
        var pick = SCR.charAt(Math.floor(hash01(tick + i * 31.7) * SCR.length));
        var alpha = near ? (0.5 + 0.24 * Math.sin(now * 0.03 + i)) : 0.23;
        bctx.globalAlpha = alpha;
        bctx.shadowBlur = 0;
        bctx.fillStyle = "rgba(148,238,236,1)";
        bctx.font = '600 ' + (fs * 0.9) + 'px ' + MONO;
        bctx.textAlign = "center";
        bctx.textBaseline = "middle";
        bctx.fillText(pick, cx, gy);
        if (near) {
          bctx.globalAlpha = 0.22;
          bctx.fillStyle = "rgba(255,255,255,1)";
          bctx.font = '900 ' + fs + 'px ' + SANS;
          bctx.fillText(ch, cx, gy);
        }
        bctx.globalAlpha = 1;
      } else {
        var prog = clamp(sinceLock / 0.26, 0, 1);
        var splitting = sinceLock >= 0 && sinceLock < 0.26;
        bctx.save();
        bctx.font = '900 ' + fs + 'px ' + SANS;
        bctx.textAlign = "center";
        bctx.textBaseline = "middle";
        bctx.shadowColor = ACCCSS + "0.9)";
        bctx.shadowBlur = (12 + BEAT.level * 34) * (1 - prog * 0.35);

        if (G.eff > 0.18 && !RM) {
          bctx.shadowBlur = 0;
          bctx.globalCompositeOperation = "lighter";
          bctx.fillStyle = "rgba(0,245,212," + (0.30 * G.eff).toFixed(3) + ")";
          bctx.fillText(ch, cx - 2 - 10 * G.eff, gy);
          bctx.fillStyle = "rgba(255,0,85," + (0.28 * G.eff).toFixed(3) + ")";
          bctx.fillText(ch, cx + 2 + 10 * G.eff, gy);
          bctx.globalCompositeOperation = "source-over";
          bctx.shadowColor = ACCCSS + "0.9)";
          bctx.shadowBlur = (12 + BEAT.level * 34) * (1 - prog * 0.35);
        }

        bctx.fillStyle = "#eefffb";
        if (splitting) {
          var e = 1 - Math.pow(1 - prog, 3);
          var off = (1 - e) * fs * 0.9;
          var dir = (i % 2 === 0) ? 1 : -1;
          bctx.save();
          bctx.beginPath();
          bctx.rect(cx - cw, gy - fs * 0.85, cw * 2, fs * 0.64);
          bctx.clip();
          bctx.fillText(ch, cx - off * dir, gy);
          bctx.restore();
          bctx.save();
          bctx.beginPath();
          bctx.rect(cx - cw, gy - fs * 0.16, cw * 2, fs * 0.86);
          bctx.clip();
          bctx.fillText(ch, cx + off * dir, gy);
          bctx.restore();
          bctx.shadowBlur = 0;
          bctx.fillStyle = "rgba(255,0,85,0.8)";
          bctx.fillRect(cx - cw * 0.5, gy + fs * 0.44, cw * 1.0, 1.4);
        } else {
          bctx.fillText(ch, cx, gy);
        }
        bctx.restore();
      }
      x += cw + gap;
    }

    /* 当前字的锁定括线 */
    if (act >= 0 && act < n && isFinite(times[act]) && (S.t - times[act]) < 0.62) {
      var ax = xs[act], aw = widths[act] || fs * 0.6;
      var aa = 1 - clamp((S.t - times[act]) / 0.62, 0, 1);
      var ay = baseY + fs * 0.52;
      bctx.shadowBlur = 0;
      bctx.strokeStyle = "rgba(255,230,0," + (0.75 * aa).toFixed(3) + ")";
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.moveTo(ax - aw * 0.55, ay - 3); bctx.lineTo(ax - aw * 0.55, ay); bctx.lineTo(ax - aw * 0.3, ay);
      bctx.moveTo(ax + aw * 0.55, ay); bctx.lineTo(ax + aw * 0.55, ay - 3); bctx.lineTo(ax + aw * 0.3, ay - 3);
      bctx.stroke();
    }

    bctx.restore();

    /* ---- 合成到主层：整体 + 故障条带 ---- */
    lctx.save();
    lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (lyrBuf.width > 0 && lyrBuf.height > 0) {
      lctx.drawImage(lyrBuf, 0, 0, W, H);
      if (G.eff > 0.16 && !RM) {
        var sseed = Math.floor(G.seed + now / 85);
        var bands = 5 + Math.floor(G.eff * 10);
        for (var b = 0; b < bands; b++) {
          var ry = hash01(sseed * 0.37 + b * 13.7) * H;
          var rh = 4 + hash01(b * 7.1 + sseed) * (18 + 46 * G.eff);
          var rdx = (hash01(b * 3.3 + sseed * 0.7) - 0.5) * 76 * G.eff;
          var sy = clamp(Math.round(ry * DPR), 0, Math.max(0, lyrBuf.height - 1));
          var sh = clamp(Math.round(rh * DPR), 1, Math.max(1, lyrBuf.height - sy));
          lctx.drawImage(lyrBuf, 0, sy, lyrBuf.width, sh, rdx, ry, W, rh);
        }
        if (G.eff > 0.62) {
          lctx.globalCompositeOperation = "difference";
          lctx.fillStyle = "rgba(255,255,255,0.78)";
          var iw = 40 + hash01(sseed + 3) * 190;
          var ih = 5 + hash01(sseed + 4) * 22;
          lctx.fillRect(hash01(sseed + 5) * (W - iw), hash01(sseed + 6) * (H - ih), iw, ih);
          lctx.globalCompositeOperation = "source-over";
        }
      }

      /* 文字地线 */
      var lineW = Math.min(total * 0.92, W * 0.68);
      var ly = baseY + fs * 0.78;
      var lg = lctx.createLinearGradient(W / 2 - lineW / 2, ly, W / 2 + lineW / 2, ly);
      addStop(lg, 0, ACCCSS + "0)");
      addStop(lg, 0.2, ACCCSS + "0.45)");
      addStop(lg, 0.5, "rgba(255,255,255,0.35)");
      addStop(lg, 0.8, MAGCSS + "0.4)");
      addStop(lg, 1, MAGCSS + "0)");
      if (lg) { lctx.fillStyle = lg; lctx.fillRect(W / 2 - lineW / 2, ly, lineW, 1.2); }

      lctx.font = '500 9px ' + MONO;
      lctx.textAlign = "right";
      lctx.textBaseline = "alphabetic";
      lctx.fillStyle = "rgba(0,245,212,0.32)";
      lctx.fillText(("0" + (S.idx + 1)).slice(-2) + " / " + ("0" + S.lines.length).slice(-2), W / 2 + lineW / 2, ly - 6);

      /* 地面光晕 + 倒影 */
      var fg = lctx.createRadialGradient(W / 2, baseY + fs * 1.15, 0, W / 2, baseY + fs * 1.15, Math.max(120, total * 0.55));
      addStop(fg, 0, ACCCSS + "0.10)");
      addStop(fg, 0.6, ACCCSS + "0.035)");
      addStop(fg, 1, ACCCSS + "0)");
      if (fg) {
        lctx.save();
        lctx.translate(W / 2, baseY + fs * 1.15);
        lctx.scale(1, 0.26);
        lctx.fillStyle = fg;
        lctx.beginPath();
        lctx.arc(0, 0, Math.max(120, total * 0.55), 0, Math.PI * 2);
        lctx.fill();
        lctx.restore();
      }

      var ry0 = baseY - fs * 0.95;
      var rh0 = fs * 1.55;
      var syy = clamp(Math.round(ry0 * DPR), 0, Math.max(0, lyrBuf.height - 1));
      var shh = clamp(Math.round(rh0 * DPR), 1, Math.max(1, lyrBuf.height - syy));
      lctx.save();
      lctx.globalAlpha = 0.08;
      lctx.globalCompositeOperation = "lighter";
      try { lctx.filter = "blur(2.5px)"; } catch (_) {}
      lctx.translate(0, (baseY + fs * 0.62) * 2);
      lctx.scale(1, -1);
      lctx.drawImage(lyrBuf, 0, syy, lyrBuf.width, shh, 0, ry0, W, rh0);
      try { lctx.filter = "none"; } catch (_) {}
      lctx.restore();
    }
    lctx.restore();
  }

  /* ============================================================
     10) 2D：WebGL 不可用时的后备画面
     ============================================================ */
  function drawFallback(now) {
    var t = now / 1000;
    lctx.save();
    lctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    var g = lctx.createLinearGradient(0, 0, 0, H);
    addStop(g, 0, "#02040a");
    addStop(g, 0.44, "#061225");
    addStop(g, 1, "#010206");
    if (g) { lctx.fillStyle = g; lctx.fillRect(0, 0, W, H); }

    var rg = lctx.createRadialGradient(W * 0.5, H * 0.46, 0, W * 0.5, H * 0.46, W * 0.55);
    addStop(rg, 0, ACCCSS + "0.15)");
    addStop(rg, 1, ACCCSS + "0)");
    if (rg) { lctx.fillStyle = rg; lctx.fillRect(0, 0, W, H); }

    var hz = H * 0.47;
    lctx.strokeStyle = "rgba(0,245,212,0.18)";
    lctx.lineWidth = 1;
    var vx = W * 0.5, vy = hz;
    var i;
    for (i = -14; i <= 14; i++) {
      lctx.beginPath();
      lctx.moveTo(vx + i * (W * 0.02), H + 40);
      lctx.lineTo(vx + i * 2, vy);
      lctx.stroke();
    }
    for (i = 0; i < 22; i++) {
      var q = ((i + (t * 0.35) % 1) / 22);
      var yy = hz + Math.pow(q, 2.3) * (H * 0.6);
      lctx.beginPath();
      lctx.moveTo(0, yy);
      lctx.lineTo(W, yy);
      var al = 0.05 + q * 0.22;
      lctx.strokeStyle = "rgba(0,245,212," + al.toFixed(3) + ")";
      lctx.stroke();
    }
    lctx.strokeStyle = "rgba(255,0,85,0.30)";
    lctx.beginPath();
    lctx.moveTo(0, hz); lctx.lineTo(W, hz);
    lctx.stroke();
    lctx.fillStyle = "rgba(0,245,212,0.06)";
    lctx.fillRect(0, hz, W, H - hz);
    lctx.restore();
  }

  /* ============================================================
     11) Three.js 场景
     ============================================================ */
  var THREE = window.THREE;
  var renderer = null, scene = null, camera = null, postScene = null, postCam = null, postMat = null, rt = null;
  var gridFloor = null, gridCeil = null, gridFloorMat = null, gridCeilMat = null;
  var bgMat = null, icoMesh = null, icoMat = null;
  var points = null, pAttr = null, pPos = null, pSpeed = null, pCount = 0;
  var bars = null, barData = [];
  var U = null;
  var GL_TRIED = false, GL_OK = false;
  var travel = 0;
  var tmpM = null, tmpQ = null, tmpV = null, tmpS = null;

  var GRID_VERT = [
    "uniform float uTime;",
    "uniform float uFlip;",
    "uniform float uAmp;",
    "uniform float uGlitch;",
    "varying float vH;",
    "varying float vDist;",
    "varying vec3 vW;",
    "float hash21(vec2 p){ p=fract(p*vec2(127.1,311.7)); p+=dot(p,p+34.56); return fract(p.x*p.y); }",
    "void main(){",
    "  vec3 p = position;",
    "  float z = p.z;",
    "  float t = uTime;",
    "  float k = 0.31415926;",
    "  float h = 0.0;",
    "  h += sin(p.x*0.045 + z*k*1.0 + t*0.55) * 1.8;",
    "  h += sin(p.x*0.11  - z*k*1.0 - t*0.85) * 0.9;",
    "  h += sin(p.x*0.021 + z*k*1.0 + t*0.32) * 2.8;",
    "  h += sin(p.x*0.07  + z*k*1.0 + t*1.10) * 0.5;",
    "  float ax = abs(p.x);",
    "  float wall = smoothstep(12.0, 100.0, ax);",
    "  h += pow(wall, 2.0) * 40.0;",
    "  h += smoothstep(0.15, 1.0, sin(p.x*0.09 + z*k*1.0 + t*0.5)) * 2.2 * wall;",
    "  h += sin(p.x*0.11 + z*k*1.0 - t*1.6) * 0.8 * wall;",
    "  float colR = hash21(vec2(floor(p.x/10.0), floor(t*5.0)));",
    "  h += step(0.97, colR) * uGlitch * 1.8 * (colR - 0.5);",
    "  h *= uAmp * uFlip;",
    "  p.y += h;",
    "  vH = h * uFlip;",
    "  vec4 wp = modelMatrix * vec4(p, 1.0);",
    "  vW = wp.xyz;",
    "  vDist = distance(cameraPosition, wp.xyz);",
    "  gl_Position = projectionMatrix * viewMatrix * wp;",
    "}"
  ].join("\n");

  var GRID_FRAG = [
    "uniform vec3 uAcc;",
    "uniform float uGlitch;",
    "uniform float uOpacity;",
    "uniform float uTime;",
    "varying float vH;",
    "varying float vDist;",
    "varying vec3 vW;",
    "void main(){",
    "  float hh = clamp(vH / 46.0, 0.0, 1.0);",
    "  float fade = clamp(1.0 - vDist / 268.0, 0.0, 1.0);",
    "  fade *= fade;",
    "  vec3 cyan = vec3(0.0, 0.96, 0.84);",
    "  vec3 mag  = vec3(1.0, 0.0, 0.33);",
    "  vec3 yel  = vec3(1.0, 0.86, 0.0);",
    "  vec3 col = mix(cyan, mag, smoothstep(0.03, 0.55, hh));",
    "  col = mix(col, uAcc, 0.42);",
    "  col = mix(col, yel, pow(smoothstep(0.5, 1.0, hh), 3.0) * 0.6);",
    "  float sweep = 0.5 + 0.5 * sin(vW.z * 0.085 - uTime * 4.0);",
    "  float pulse = 0.55 + 0.45 * sweep;",
    "  float a = uOpacity * fade * (0.34 + 0.66 * pulse);",
    "  a *= 0.85 + uGlitch * 0.8;",
    "  gl_FragColor = vec4(col * (0.8 + pulse * 1.1), a);",
    "}"
  ].join("\n");

  var BG_VERT = [
    "varying vec2 vUv;",
    "void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
  ].join("\n");

  var BG_FRAG = [
    "varying vec2 vUv;",
    "uniform float uTime;",
    "uniform float uLevel;",
    "uniform vec3 uCyan;",
    "uniform vec3 uMag;",
    "float hash21(vec2 p){ p=fract(p*vec2(127.1,311.7)); p+=dot(p,p+34.56); return fract(p.x*p.y); }",
    "float noise2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);",
    "  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }",
    "void main(){",
    "  vec2 uv = vUv;",
    "  vec3 col = mix(vec3(0.0,0.004,0.012), vec3(0.004,0.008,0.020), smoothstep(0.0,1.0,uv.y));",
    "  float hy = exp(-pow((uv.y-0.34)*9.0, 2.0));",
    "  vec3 hc = mix(uCyan, uMag, smoothstep(0.15,0.85,uv.x));",
    "  col += hc * hy * (0.2 + uLevel*0.32);",
    "  float n1 = noise2(vec2(uv.x*140.0, uv.y*2.0 - uTime*0.35));",
    "  float streak = smoothstep(0.78,1.0,n1) * smoothstep(0.02,0.55,uv.y);",
    "  col += uCyan * streak * 0.16;",
    "  float n2 = noise2(vec2(uv.x*3.0 + uTime*0.05, uv.y*9.0 - uTime*0.22));",
    "  col += mix(uCyan, uMag, n2) * smoothstep(0.45,1.0,n2) * 0.05;",
    "  col *= 0.92 + 0.08*sin(uv.y*900.0);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  var PT_VERT = [
    "attribute float aSize;",
    "attribute vec3 aColor;",
    "uniform float uPR;",
    "varying vec3 vC;",
    "varying float vA;",
    "void main(){",
    "  vec4 mv = modelViewMatrix * vec4(position,1.0);",
    "  gl_Position = projectionMatrix * mv;",
    "  float s = aSize * uPR * (95.0 / max(6.0, -mv.z));",
    "  gl_PointSize = clamp(s, 1.0, 18.0);",
    "  vC = aColor;",
    "  vA = clamp(1.0 - (-mv.z)/260.0, 0.0, 1.0);",
    "}"
  ].join("\n");

  var PT_FRAG = [
    "varying vec3 vC;",
    "varying float vA;",
    "void main(){",
    "  vec2 d = gl_PointCoord - 0.5;",
    "  float r = length(d);",
    "  float a = smoothstep(0.5, 0.0, r);",
    "  a = pow(a, 2.3);",
    "  gl_FragColor = vec4(vC, a * vA);",
    "}"
  ].join("\n");

  var POST_VERT = [
    "varying vec2 vUv;",
    "void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"
  ].join("\n");

  var POST_FRAG = [
    "uniform sampler2D uTex;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform float uGlitch;",
    "uniform float uSeed;",
    "uniform float uFisheye;",
    "uniform float uBeat;",
    "uniform vec3 uAcc;",
    "varying vec2 vUv;",
    "float h11(float p){ p=fract(p*0.1031); p*=p+33.33; p*=p+p; return fract(p); }",
    "float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }",
    "void main(){",
    "  vec2 uv = vUv;",
    "  vec2 c = uv - 0.5;",
    "  float r2 = dot(c,c);",
    "  uv = 0.5 + c * (1.0 + uFisheye * r2 * 2.0);",
    "  float edge = smoothstep(0.05, 0.62, r2);",
    "  float g = uGlitch;",
    "  float n = floor(mix(6.0, 19.0, h11(uSeed*1.7 + 0.3)));",
    "  float band = floor(uv.y * n);",
    "  float bandR = h21(vec2(band, uSeed));",
    "  float bandOn = step(1.0 - (0.32 + 0.58*g), h21(vec2(band*1.7, uSeed*0.73)));",
    "  float dx = (bandR - 0.5) * 0.16 * g * bandOn;",
    "  float vb = floor(uv.x * 5.0);",
    "  float vr = h21(vec2(vb*3.7, uSeed*1.3));",
    "  dx += step(0.86, vr) * (vr - 0.5) * 0.12 * g;",
    "  uv.x += dx;",
    "  uv = clamp(uv, vec2(0.001), vec2(0.999));",
    "  float sp = 0.0008 + 0.010*g + uBeat*0.0025;",
    "  vec2 dir = normalize(c + vec2(0.0001,0.0001));",
    "  float rC = texture2D(uTex, clamp(uv + dir*sp*1.3, 0.0, 1.0)).r;",
    "  float gC = texture2D(uTex, uv).g;",
    "  float bC = texture2D(uTex, clamp(uv - dir*sp*1.7, 0.0, 1.0)).b;",
    "  vec3 col = vec3(rC, gC, bC);",
    "  if (g > 0.14) {",
    "    vec3 add = vec3(0.0);",
    "    float acc = 0.0;",
    "    for (int i=1; i<=7; i++) {",
    "      float fi = float(i);",
    "      vec2 su = uv + vec2(fi*0.0055*g*(0.4 + h21(vec2(uv.y*97.0, uSeed))), 0.0);",
    "      vec3 sc = texture2D(uTex, clamp(su, 0.0, 1.0)).rgb;",
    "      float lum = dot(sc, vec3(0.299,0.587,0.114));",
    "      float w = smoothstep(0.34, 0.94, lum) * (1.0 - fi*0.115);",
    "      add += sc * w; acc += w;",
    "    }",
    "    col = mix(col, max(col, add / max(acc, 0.001)), 0.55*g);",
    "  }",
    "  vec2 cell = floor(uv * vec2(44.0,26.0));",
    "  float cellR = h21(cell + floor(uTime*12.0));",
    "  if (g > 0.6 && cellR > 0.985) {",
    "    col = mix(col, vec3(0.02,0.28,0.33) + (1.0-col)*0.35, 0.75);",
    "  }",
    "  if (g > 0.55 && cellR > 0.975 && cellR < 0.982) {",
    "    col = mix(col, vec3(1.0,0.0,0.34) + uAcc*0.4, 0.3);",
    "  }",
    "  float sl = 0.92 + 0.08 * sin(uv.y * uRes.y * 1.6 + uTime*3.0);",
    "  col *= sl;",
    "  float roll = smoothstep(0.0, 0.035, abs(fract(uv.y*0.85 - uTime*0.17) - 0.5));",
    "  col += vec3(0.02,0.06,0.07) * (1.0-roll) * 0.5;",
    "  float gr = h21(uv * uRes + fract(uTime)*317.0) - 0.5;",
    "  col += gr * (0.045 + 0.09*g);",
    "  col *= 1.0 - smoothstep(0.34, 1.0, r2*1.9) * 0.75;",
    "  col += uAcc * edge * 0.03;",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  function buildGridGeo(sx, sz, stepX, stepZ, segX, segZ) {
    var pos = [];
    var x0 = -sx / 2, x1 = sx / 2, z0 = -sz / 2, z1 = sz / 2;
    var x, z, i;
    for (z = z0; z <= z1 + 0.0001; z += stepZ) {
      for (i = 0; i < segX; i++) {
        var xa = x0 + (x1 - x0) * i / segX;
        var xb = x0 + (x1 - x0) * (i + 1) / segX;
        pos.push(xa, 0, z, xb, 0, z);
      }
    }
    for (x = x0; x <= x1 + 0.0001; x += stepX) {
      for (i = 0; i < segZ; i++) {
        var za = z0 + (z1 - z0) * i / segZ;
        var zb = z0 + (z1 - z0) * (i + 1) / segZ;
        pos.push(x, 0, za, x, 0, zb);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return geo;
  }

  function gridMaterial(flip, opacity) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFlip: { value: flip },
        uAmp: { value: 1 },
        uGlitch: { value: 0 },
        uAcc: { value: new THREE.Vector3(ACC[0] / 255, ACC[1] / 255, ACC[2] / 255) },
        uOpacity: { value: opacity }
      },
      vertexShader: GRID_VERT,
      fragmentShader: GRID_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending
    });
  }

  function bootGL() {
    if (GL_TRIED) return;
    GL_TRIED = true;
    if (!THREE) { reportErr(new Error("THREE unavailable")); return; }

    renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x02040a, 1);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02040a);
    scene.fog = new THREE.FogExp2(0x02040a, 0.0085);

    camera = new THREE.PerspectiveCamera(70, W / Math.max(1, H), 0.1, 700);
    camera.position.set(0, 8, 0);

    tmpM = new THREE.Matrix4();
    tmpQ = new THREE.Quaternion();
    tmpV = new THREE.Vector3();
    tmpS = new THREE.Vector3();

    /* 背景 */
    bgMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLevel: { value: 0 },
        uCyan: { value: new THREE.Vector3(0.0, 0.96, 0.84) },
        uMag: { value: new THREE.Vector3(1.0, 0.0, 0.33) }
      },
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      depthWrite: false,
      depthTest: false
    });
    var bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1400, 1, 1), bgMat);
    bgMesh.position.set(0, 30, -430);
    bgMesh.renderOrder = -10;
    scene.add(bgMesh);

    /* 线框峡谷：地面 + 天顶 */
    var gridGeo = buildGridGeo(360, 520, 10, 10, 80, 110);
    gridFloorMat = gridMaterial(1, 0.55);
    gridCeilMat = gridMaterial(-1, 0.16);
    gridFloor = new THREE.LineSegments(gridGeo, gridFloorMat);
    gridFloor.frustumCulled = false;
    scene.add(gridFloor);
    gridCeil = new THREE.LineSegments(gridGeo, gridCeilMat);
    gridCeil.position.y = 44;
    gridCeil.frustumCulled = false;
    scene.add(gridCeil);

    /* 远处旋转线框球 */
    icoMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(ACC[0] / 255, ACC[1] / 255, ACC[2] / 255),
      wireframe: true,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    icoMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(22, 2), icoMat);
    icoMesh.position.set(0, 22, -150);
    scene.add(icoMesh);

    /* 数据粒子 */
    pCount = RM ? 520 : 1200;
    pPos = new Float32Array(pCount * 3);
    var pCol = new Float32Array(pCount * 3);
    var pSize = new Float32Array(pCount);
    pSpeed = new Float32Array(pCount);
    var pal = [
      [0.0, 0.96, 0.84], [1.0, 0.0, 0.33],
      [ACC[0] / 255, ACC[1] / 255, ACC[2] / 255], [1.0, 0.86, 0.0]
    ];
    for (var i = 0; i < pCount; i++) {
      var i3 = i * 3;
      pPos[i3] = (Math.random() - 0.5) * 170;
      pPos[i3 + 1] = -10 + Math.random() * 66;
      pPos[i3 + 2] = 20 - Math.random() * 255;
      var pc = pal[Math.floor(Math.random() * pal.length)];
      pCol[i3] = pc[0]; pCol[i3 + 1] = pc[1]; pCol[i3 + 2] = pc[2];
      pSize[i] = 0.8 + Math.random() * 2.4;
      pSpeed[i] = 0.5 + Math.random() * 1.6;
    }
    var pGeo = new THREE.BufferGeometry();
    pAttr = new THREE.BufferAttribute(pPos, 3);
    pAttr.setUsage(THREE.DynamicDrawUsage);
    pGeo.setAttribute("position", pAttr);
    pGeo.setAttribute("aColor", new THREE.BufferAttribute(pCol, 3));
    pGeo.setAttribute("aSize", new THREE.BufferAttribute(pSize, 1));
    var pMat = new THREE.ShaderMaterial({
      uniforms: { uPR: { value: Math.min(2, window.devicePixelRatio || 1) } },
      vertexShader: PT_VERT,
      fragmentShader: PT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    points = new THREE.Points(pGeo, pMat);
    points.frustumCulled = false;
    scene.add(points);

    /* 频谱柱矩阵 */
    var barGeo = new THREE.BoxGeometry(1, 1, 1);
    barGeo.translate(0, 0.5, 0);
    var barMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    barData = [];
    var COL = 30, ROW = 2;
    for (var row = 0; row < ROW; row++) {
      for (var j = 0; j < COL; j++) {
        barData.push({
          x: -118 + (j + 0.5) * (236 / COL),
          z0: -92 - row * 54,
          w: 2.1 + Math.random() * 0.9,
          seed: Math.random(),
          base: 0.45 + 0.55 * Math.sin(j * 0.52 + row * 1.7 + 0.6),
          layer: row
        });
      }
    }
    bars = new THREE.InstancedMesh(barGeo, barMat, barData.length);
    bars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bars.frustumCulled = false;
    for (var bi = 0; bi < barData.length; bi++) {
      var bcol = (bi % 11 === 0) ? new THREE.Color(1.0, 0.82, 0.0)
        : ((bi % 3 === 0) ? new THREE.Color(1.0, 0.0, 0.33) : new THREE.Color(0.0, 0.96, 0.84));
      bars.setColorAt(bi, bcol);
    }
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
    scene.add(bars);

    /* 后处理 */
    var size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    rt = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false
    });
    try { rt.texture.colorSpace = THREE.SRGBColorSpace; } catch (_) {}

    postMat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: rt.texture },
        uRes: { value: new THREE.Vector2(size.x, size.y) },
        uTime: { value: 0 },
        uGlitch: { value: 0 },
        uSeed: { value: 1 },
        uFisheye: { value: 0.04 },
        uBeat: { value: 0 },
        uAcc: { value: new THREE.Vector3(ACC[0] / 255, ACC[1] / 255, ACC[2] / 255) }
      },
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false
    });
    postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    postScene = new THREE.Scene();
    postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

    U = { size: size };

    GL_OK = true;
    resizeGL();
    applyAccentGL();
  }

  function resizeGL() {
    if (!renderer || !rt || !camera || !postMat) return;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    var size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    rt.setSize(Math.max(2, size.x), Math.max(2, size.y));
    postMat.uniforms.uRes.value.set(size.x, size.y);
    camera.aspect = W / Math.max(1, H);
    camera.updateProjectionMatrix();
  }

  function applyAccentGL() {
    if (!GL_OK) return;
    var cr = ACC[0] / 255, cg = ACC[1] / 255, cb = ACC[2] / 255;
    try {
      if (gridFloorMat) gridFloorMat.uniforms.uAcc.value.set(cr, cg, cb);
      if (gridCeilMat) gridCeilMat.uniforms.uAcc.value.set(cr, cg, cb);
      if (postMat) postMat.uniforms.uAcc.value.set(cr, cg, cb);
      if (icoMat) icoMat.color.setRGB(cr, cg, cb);
    } catch (e) { reportErr(e); }
  }

  function updateCamera(now) {
    if (!camera) return;
    var wt = now / 1000;
    var cutAge = now - CUT.at;
    var cutting = !RM && cutAge >= 0 && cutAge < 145;
    var bass = LV.bass || 0;
    var lvl = LV.level || 0;
    var shake = camShake * (RM ? 0.12 : 1) * (window.__liziShake === false ? 0 : 1);
    var px, py, pz, lx, ly, lz, roll, fov;

    if (cutting) {
      var second = cutAge > 58;
      var dir = CUT.sign;
      if (!second) {
        px = dir * 27 + Math.sin(wt * 3.1) * 2;
        py = 35;
        pz = 16;
        lx = -dir * 8; ly = 2; lz = -80;
        roll = dir * 0.64;
        fov = 96;
      } else {
        px = -dir * 9 + Math.cos(wt * 4.7) * 2;
        py = -14;
        pz = 22;
        lx = dir * 5; ly = 26; lz = -60;
        roll = -dir * 0.46;
        fov = 58;
      }
      px += (hash01(Math.floor(now / 17) + 1.3) - 0.5) * 5;
      py += (hash01(Math.floor(now / 17) + 4.7) - 0.5) * 4;
    } else {
      px = Math.sin(wt * 0.16) * 5 + (hash01(Math.floor(now / 60) + 2.2) - 0.5) * shake * 3;
      py = 8 + Math.sin(wt * 0.235) * 2.2 + (hash01(Math.floor(now / 50) + 8.4) - 0.5) * shake * 2;
      pz = 0;
      lx = Math.sin(wt * 0.11) * 4;
      ly = 3 + Math.sin(wt * 0.19) * 1.6 + bass * 2;
      lz = -90;
      roll = Math.sin(wt * 0.13) * 0.035 * (RM ? 0.3 : 1) + Math.sin(wt * 3.0) * 0.014 * shake;
      fov = 70 + bass * 7 + lvl * 4 + Math.sin(wt * 0.6) * 1.2;
    }

    camera.position.set(px, py, pz);
    camera.up.set(0, 1, 0);
    camera.lookAt(lx, ly, lz);
    camera.rotateZ(roll);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    if (postMat) {
      var fisheye = 0.038 + bass * 0.025 + (cutting ? 0.12 : 0);
      postMat.uniforms.uFisheye.value = fisheye;
    }
  }

  function updateGL(dt, now) {
    if (!GL_OK) return;
    var wt = now / 1000;

    travel += dt * (RM ? 13 : 34);

    /* 地面 / 天顶整体位移：周期 20，网格步长可整除，接缝不可见 */
    var shift = travel % 20;
    if (gridFloor) gridFloor.position.z = shift;
    if (gridCeil) gridCeil.position.z = shift;

    var gAmt = G.eff;
    if (gridFloorMat) {
      gridFloorMat.uniforms.uTime.value = wt;
      gridFloorMat.uniforms.uGlitch.value = gAmt;
    }
    if (gridCeilMat) {
      gridCeilMat.uniforms.uTime.value = wt;
      gridCeilMat.uniforms.uGlitch.value = gAmt;
    }
    if (bgMat) {
      bgMat.uniforms.uTime.value = wt;
      bgMat.uniforms.uLevel.value = LV.level;
    }

    if (icoMesh && icoMat) {
      icoMesh.rotation.y += dt * 0.09;
      icoMesh.rotation.x += dt * 0.035;
      icoMesh.position.y = 26 + Math.sin(wt * 0.3) * 3;
      icoMat.opacity = 0.22 + LV.level * 0.2;
      icoMesh.scale.setScalar(1 + LV.bass * 0.18 + BEAT.level * 0.05);
    }

    /* 粒子流 */
    if (points && pPos) {
      var i, i3;
      for (i = 0; i < pCount; i++) {
        i3 = i * 3;
        pPos[i3 + 2] += dt * (10 + pSpeed[i] * 26) * (RM ? 0.32 : 1);
        if (pPos[i3 + 2] > 26) {
          pPos[i3 + 2] -= 260;
          pPos[i3] = (Math.random() - 0.5) * 170;
          pPos[i3 + 1] = -10 + Math.random() * 66;
        }
      }
      if (pAttr) pAttr.needsUpdate = true;
    }

    /* 频谱柱 */
    if (bars) {
      for (var k = 0; k < barData.length; k++) {
        var b = barData[k];
        var z = b.z0 + Math.sin(wt * 0.35 + b.seed * 6.28) * 1.6;
        var band = b.seed < 0.45 ? 0 : (b.seed < 0.78 ? 1 : 2);
        var en = band === 0 ? LV.bass : (band === 1 ? LV.mid : LV.treble);
        var hgt = 2.5 + b.base * 6 + en * (10 + b.seed * 10) + (0.5 + 0.5 * Math.sin(wt * 2.2 + k * 0.7)) * 2;
        tmpV.set(b.x, -10, z);
        tmpQ.identity();
        tmpS.set(b.w, Math.max(0.8, hgt), 1.6);
        tmpM.compose(tmpV, tmpQ, tmpS);
        bars.setMatrixAt(k, tmpM);
      }
      bars.instanceMatrix.needsUpdate = true;
    }

    updateCamera(now);

    if (postMat) {
      postMat.uniforms.uTime.value = wt;
      postMat.uniforms.uGlitch.value = gAmt;
      postMat.uniforms.uSeed.value = G.seed;
      postMat.uniforms.uBeat.value = BEAT.level;
    }

    /* 渲染：场景 → RT → 故障后处理 → 屏幕 */
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }

  /* ============================================================
     12) 主循环
     ============================================================ */
  var lastNow = performance.now();

  function frame(now) {
    var js0 = performance.now();
    try {
      var dt = (now - lastNow) / 1000;
      lastNow = now;
      if (!isFinite(dt) || dt < 0) dt = 0.016;
      if (dt > 0.08) dt = 0.08;

      /* 故障衰减 */
      G.amt = Math.max(0, G.amt - dt * (RM ? 7.5 : 5.2));
      camShake = Math.max(0, camShake - dt * 3.6);
      BEAT.level = Math.max(0, BEAT.level - dt * 4.5);

      if (!RM && now > G.nextIdle) {
        G.nextIdle = now + 2600 + Math.random() * 4600;
        G.amt = Math.max(G.amt, 0.20 + Math.random() * 0.24);
        G.seed = Math.random() * 1000;
      }
      if (G.amt > 0.1 && now - G.lastSeed > 85) {
        G.lastSeed = now;
        G.seed = Math.random() * 1000;
      }

      syncIdx();

      var glGlitch = G.amt;
      if (LV.bass > 0.65 && !RM) glGlitch = Math.max(glGlitch, (LV.bass - 0.65) * 1.35);
      G.eff = clamp(glGlitch * (RM ? 0.45 : 1), 0, 1);

      lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      lctx.clearRect(0, 0, W, H);

      if (!GL_OK) drawFallback(now);
      drawHUD(now);
      drawLyric(now);

      if (GL_OK) {
        try {
          updateGL(dt, now);
        } catch (e) {
          reportErr(e);
          GL_OK = false;
        }
      }
    } catch (e) {
      reportErr(e);
    }
    S.js = performance.now() - js0;
    S.frames++;
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

})();
