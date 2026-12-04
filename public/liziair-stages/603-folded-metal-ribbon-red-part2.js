

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '折曲红绸',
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
   603 · 折曲红绸 / FOLDED METAL RIBBON (RED)
   一辆跑车清漆红的长绸，在碳黑空间里折成字、盘成结。
   歌词主体 = 有厚度的金属绸带实体，沿字形掩膜连续盘绕。
   ============================================================ */

/* ---------- 1) 自检口：最外层、无条件、直接算 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var RM = false;
try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}
try {
  if (window.matchMedia){
    var mqRM = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mqRM.addEventListener) mqRM.addEventListener("change", function(ev){ RM = !!ev.matches; });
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
function reportErr(e){
  var msg = String((e && e.message) || e || "error");
  S.err = msg;
  var n = (window.performance && performance.now) ? performance.now() : Date.now();
  if (n - lastErrAt > 1000){
    lastErrAt = n;
    try { console.error(e); } catch(_){}
  }
  try { parent.postMessage({ __c100: 1, type: "error", payload: { msg: msg } }, "*"); } catch(_){}
}

/* ---------- 4) DOM / 尺寸 ---------- */
var cv = document.getElementById("cv");
var tcEl = document.getElementById("tc");
var wmEl = document.getElementById("wm");
var blEl = document.getElementById("bl");
var brEl = document.getElementById("br");
var bvEl = document.getElementById("bv");
var emptyEl = document.getElementById("empty");
var flashEl = document.getElementById("flash");

var W = 1440, H = 900, DPR = 1;
function readSize(){
  W = window.innerWidth || 1440;
  H = window.innerHeight || 900;
  if (!isFinite(W) || W <= 0) W = 1440;
  if (!isFinite(H) || H <= 0) H = 900;
  DPR = Math.min(2, window.devicePixelRatio || 1);
}
readSize();

/* ---------- 5) 工具 ---------- */
function clamp01(v){ v = Number(v); if (!isFinite(v)) return 0; return v < 0 ? 0 : (v > 1 ? 1 : v); }
function clampN(v, a, b){ v = Number(v); if (!isFinite(v)) return a; return v < a ? a : (v > b ? b : v); }
function pad2(n){ n = Math.floor(n); return n < 10 ? "0" + n : "" + n; }
function easeOutQuint(t){ t = clamp01(t); return 1 - Math.pow(1 - t, 5); }
function easeOutCubic(t){ t = clamp01(t); return 1 - Math.pow(1 - t, 3); }
function smooth01(t){ t = clamp01(t); return t * t * (3 - 2 * t); }
function idxAt(t){
  var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi){
    var m = (lo + hi) >> 1;
    var lt = (a[m] && isFinite(a[m].t)) ? a[m].t : 0;
    if (lt <= t + 0.02){ best = m; lo = m + 1; }
    else hi = m - 1;
  }
  return best;
}
function normLines(arr){
  if (!Array.isArray(arr)) return [];
  var out = [], i, l, tt, dd;
  for (i = 0; i < arr.length; i++){
    l = arr[i];
    if (!l || typeof l !== "object") continue;
    tt = Number(l.t); if (!isFinite(tt)) tt = 0;
    dd = Number(l.dur); if (!isFinite(dd) || dd < 0) dd = 0;
    out.push({
      t: tt,
      dur: dd,
      text: (l.text == null ? "" : String(l.text)),
      chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
    });
  }
  out.sort(function(a, b){ return a.t - b.t; });
  return out;
}
function charTimesFor(line, n){
  var out = [], i, j, rec, ct, d = (line && line.dur > 0) ? line.dur : 3.4;
  var cs = line && line.chars;
  if (Array.isArray(cs) && cs.length){
    var c0 = cs[0];
    var rel = !!(c0 && isFinite(Number(c0.t)) && Number(c0.t) < (line.t - 0.08));
    for (i = 0; i < n; i++){
      j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
      rec = cs[j] || null;
      ct = rec ? Number(rec.t) : NaN;
      out.push(isFinite(ct) ? (rel ? line.t + ct : ct) : (line.t + d * 0.86 * i / Math.max(1, n)));
    }
  } else {
    for (i = 0; i < n; i++) out.push(line.t + d * 0.86 * i / Math.max(1, n));
  }
  return out;
}
function sanitizeAccent(a){
  var r = 196, g = 22, b = 30, ok = false;
  if (Array.isArray(a) && a.length >= 3){
    var rr = Number(a[0]), gg = Number(a[1]), bb = Number(a[2]);
    if (isFinite(rr) && isFinite(gg) && isFinite(bb)){ r = rr; g = gg; b = bb; ok = true; }
  }
  if (!ok || (r === 0 && g === 0 && b === 0)){ r = 196; g = 22; b = 30; }
  return {
    r: Math.round(clampN(r, 0, 255)),
    g: Math.round(clampN(g, 0, 255)),
    b: Math.round(clampN(b, 0, 255))
  };
}

/* ---------- 6) 共享状态 ---------- */
var renderer = null, scene = null, camera = null, glReady = false;
var pendingInit = false;
var accent = { r: 196, g: 22, b: 30 };
var accentColor = null;
var asph = { r: 36, g: 14, b: 16 };
var ribbonCore = null, sungColor = null, unsungColor = null, flashColor = null, sungEmissive = null;
var songName = "", songArtists = "";
var lastLineSig = "__none__";

var animT = 0;
var lastNow = (window.performance && performance.now) ? performance.now() : Date.now();
var lineSerial = 0;
var curLine = null;
var outgoing = [];

var beatFlash = 0, beatPulse = 0;
var liveBass = 0, liveMid = 0, liveTreble = 0, liveLevel = 0, liveBpm = 0;

var baseCamZ = 8.5;
var camGoalX = 0;
var camKick = 0;
var camPos = { x: 0, y: 2.1, z: 8.5 };
var lookAtY = 2.05;

var sculptureGroup = null, bgRibbonMat = null, accentRibbonMat = null, haloMat = null;
var dust = null, dustMat = null;
var sweepLight = null, keyLight = null;
var envTex = null, dotTex = null;
var fgGroup = null;

var GLYPH_CANVAS = 256;
var GLYPH_PX = 196;
var GLYPH_ROW = 0.040;
var GLYPH_HALFW = 0.0312;
var GLYPH_THIN = 0.0042;
var GLYPH_THICK = 0.021;
var GLYPH_CENTER_Y = 0.50;
var glyphCache = {};
var glyphCacheCount = 0;
var FONT_STACK = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Arial Unicode MS","SimHei",sans-serif';

/* ---------- 7) 三维绸带几何：8 边截面，沿路径串联 ---------- */
var RIB_PROFILE = [
  [1.0, 0.55], [0.55, 1.0], [-0.55, 1.0], [-1.0, 0.55],
  [-1.0, -0.55], [-0.55, -1.0], [0.55, -1.0], [1.0, -0.55]
];

function ribbonFromStations(st, thick){
  if (!st || st.length < 2) return null;
  var P = RIB_PROFILE.length;
  var n = st.length;
  var pos = [];
  var idx = [];
  var i, k;

  for (i = 0; i < n; i++){
    var s = st[i];
    var a = st[Math.max(0, i - 1)], b = st[Math.min(n - 1, i + 1)];
    var tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z;
    var tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (tl < 1e-8){ tx = 1; ty = 0; tz = 0; } else { tx /= tl; ty /= tl; tz /= tl; }

    var nx, ny, nz;
    if (typeof s.nx === "number" && isFinite(s.nx)){
      nx = s.nx; ny = s.ny; nz = s.nz || 0;
      var nl0 = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= nl0; ny /= nl0; nz /= nl0;
    } else {
      nx = -ty; ny = tx; nz = 0;
      var nl1 = Math.sqrt(nx * nx + ny * ny);
      if (nl1 < 1e-8){ nx = 0; ny = 1; } else { nx /= nl1; ny /= nl1; }
    }

    var bx = ty * nz - tz * ny;
    var by = tz * nx - tx * nz;
    var bz = tx * ny - ty * nx;
    var bl = Math.sqrt(bx * bx + by * by + bz * bz);
    if (bl < 1e-8){ bx = 0; by = 0; bz = 1; } else { bx /= bl; by /= bl; bz /= bl; }

    var tw = s.tw || 0;
    var ca = Math.cos(tw), sa = Math.sin(tw);
    var ux = nx * ca + bx * sa, uy = ny * ca + by * sa, uz = nz * ca + bz * sa;
    var vx = bx * ca - nx * sa, vy = by * ca - ny * sa, vz = bz * ca - nz * sa;

    var hw = Math.max(0.0008, s.hw || 0.01);
    var ht = thick * 0.5;

    for (k = 0; k < P; k++){
      var pu = RIB_PROFILE[k][0] * hw;
      var pv = RIB_PROFILE[k][1] * ht;
      pos.push(s.x + ux * pu + vx * pv,
               s.y + uy * pu + vy * pv,
               s.z + uz * pu + vz * pv);
    }
  }

  for (i = 0; i < n - 1; i++){
    for (k = 0; k < P; k++){
      var a0 = i * P + k;
      var b0 = i * P + ((k + 1) % P);
      var c0 = (i + 1) * P + ((k + 1) % P);
      var d0 = (i + 1) * P + k;
      idx.push(a0, b0, c0, a0, c0, d0);
    }
  }

  var capA = n * P;
  pos.push(st[0].x, st[0].y, st[0].z);
  var capB = capA + 1;
  pos.push(st[n - 1].x, st[n - 1].y, st[n - 1].z);
  for (k = 0; k < P; k++){
    idx.push(capA, (k + 1) % P, k);
    idx.push(capB, (n - 1) * P + k, (n - 1) * P + ((k + 1) % P));
  }

  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/* ---------- 8) 字形 → 连续绸带盘绕的实体 ---------- */
function makeGlyphRibbon(ch){
  var cvs = document.createElement("canvas");
  cvs.width = GLYPH_CANVAS; cvs.height = GLYPH_CANVAS;
  var g = cvs.getContext("2d", { willReadFrequently: true });
  if (!g) return null;

  g.clearRect(0, 0, GLYPH_CANVAS, GLYPH_CANVAS);
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.font = "700 " + GLYPH_PX + "px " + FONT_STACK;
  try { g.fillText(ch, GLYPH_CANVAS / 2, 196); } catch(e){ return null; }

  var data;
  try { data = g.getImageData(0, 0, GLYPH_CANVAS, GLYPH_CANVAS).data; } catch(e){ return null; }

  var minX = GLYPH_CANVAS, minY = GLYPH_CANVAS, maxX = -1, maxY = -1;
  var x, y, a;
  for (y = 0; y < GLYPH_CANVAS; y++){
    var ro = y * GLYPH_CANVAS * 4;
    for (x = 0; x < GLYPH_CANVAS; x++){
      a = data[ro + x * 4 + 3];
      if (a > 40){
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0 || maxY < 0) return null;

  var bh = maxY - minY + 1;
  var bw = maxX - minX + 1;
  var sc = 1 / (GLYPH_PX * 0.86);
  function nx(px){ return (px - GLYPH_CANVAS * 0.5) * sc; }

  var advPx = 0;
  try { advPx = g.measureText(ch).width; } catch(e){}
  var bboxW = bw * sc;
  var w = Math.max(0.20, (advPx > 0 ? advPx * sc : bboxW + 0.015), bboxW + 0.012);
  if (!isFinite(w)) w = Math.max(0.20, bboxW);
  var adv = w;
  var yTop = (196 - minY) * sc;
  var yBottom = (196 - maxY) * sc;

  var seed = ((ch.charCodeAt(0) || 33) % 97) / 97 * Math.PI * 2;
  var rows = [];
  var ri = 0;
  var yy, py, k, x2, al;
  for (yy = yTop - GLYPH_ROW * 0.5; yy > yBottom; yy -= GLYPH_ROW, ri++){
    py = Math.round(196 - yy / sc);
    var y0 = Math.max(0, py - 1), y1 = Math.min(GLYPH_CANVAS - 1, py + 1);
    var runs = [];
    var start = -1, lastIn = -1;
    for (x2 = Math.max(0, minX - 2); x2 <= Math.min(GLYPH_CANVAS - 1, maxX + 2); x2++){
      al = 0;
      for (y = y0; y <= y1; y++){
        var v = data[(y * GLYPH_CANVAS + x2) * 4 + 3];
        if (v > al) al = v;
      }
      if (al > 62){
        if (start < 0) start = x2;
        lastIn = x2;
      } else if (start >= 0 && (x2 - lastIn) > 2){
        runs.push([start, lastIn]);
        start = -1; lastIn = -1;
      }
    }
    if (start >= 0) runs.push([start, lastIn]);
    if (!runs.length) continue;

    var conv = [];
    for (k = 0; k < runs.length; k++){
      var xa = nx(runs[k][0]), xb = nx(runs[k][1]);
      if (Math.abs(xb - xa) < 0.013) continue;
      conv.push([xa, xb]);
    }
    if (!conv.length) continue;
    conv.sort(function(A, B){ return A[0] - B[0]; });
    if ((ri % 2) === 1) conv.reverse();

    for (k = 0; k < conv.length; k++){
      if ((ri % 2) === 1) rows.push({ xs: conv[k][1], xe: conv[k][0], y: yy, r: ri });
      else rows.push({ xs: conv[k][0], xe: conv[k][1], y: yy, r: ri });
    }
  }
  if (rows.length < 2) return null;

  var st = [];
  var prev = null;
  for (var sIdx = 0; sIdx < rows.length; sIdx++){
    var seg = rows[sIdx];

    if (prev){
      var dx = seg.xs - prev.x, dy = seg.y - prev.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var cn = Math.max(2, Math.min(11, Math.ceil(dist / 0.027)));
      for (k = 1; k < cn; k++){
        var u = k / cn;
        st.push({
          x: prev.x + dx * u,
          y: prev.y + dy * u,
          z: -0.104 - 0.040 * Math.sin(u * Math.PI) + 0.012 * Math.sin(u * 7.0 + seed),
          hw: GLYPH_THIN + (0.38 * GLYPH_HALFW - GLYPH_THIN) * Math.pow(Math.abs(2 * u - 1), 2),
          tw: 1.05 * Math.sin(u * Math.PI) + 0.35 * seed
        });
      }
    }

    var L = Math.abs(seg.xe - seg.xs);
    var nSeg = Math.max(2, Math.min(42, Math.ceil(L / 0.024)));
    var zRow = 0.023 * Math.sin(seg.r * 1.31 + seed);
    for (k = 0; k <= nSeg; k++){
      var uu = k / nSeg;
      var xx = seg.xs + (seg.xe - seg.xs) * uu;
      var edge = Math.min(uu, 1 - uu);
      var ramp = smooth01(Math.min(1, edge / 0.10));
      var hw = GLYPH_HALFW * (0.38 + 0.62 * ramp);
      var zz = zRow - 0.085 * xx * xx + 0.010 * Math.sin(xx * 9.0 + seed) * ramp;
      var tw = (0.30 * Math.sin(uu * Math.PI) + 0.10 * Math.sin(seg.r * 0.7 + seed)) * ramp;
      st.push({ x: xx, y: seg.y, z: zz, hw: hw, tw: tw });
    }
    prev = { x: seg.xe, y: seg.y };
  }

  if (st.length < 8) return null;
  var geo = ribbonFromStations(st, GLYPH_THICK);
  if (!geo) return null;
  return { geo: geo, w: w, adv: adv };
}

function getGlyphRibbon(ch){
  if (Object.prototype.hasOwnProperty.call(glyphCache, ch)) return glyphCache[ch] || null;
  var out = null;
  try { out = makeGlyphRibbon(ch); } catch(e){ out = null; }
  if (glyphCacheCount < 620){
    glyphCache[ch] = out;
    glyphCacheCount++;
  }
  return out;
}

/* ---------- 9) 程序化环境：风洞灯带反射 ---------- */
function makeEnvTex(){
  var c = document.createElement("canvas");
  c.width = 1024; c.height = 512;
  var g = c.getContext("2d");
  if (!g) return null;

  var grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0.00, "#0b0b0e");
  grd.addColorStop(0.36, "#050507");
  grd.addColorStop(0.52, "#170506");
  grd.addColorStop(0.66, "#050507");
  grd.addColorStop(1.00, "#010102");
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 512);

  var i, x, y, w, h, r;
  for (i = 0; i < 8; i++){
    x = 40 + i * 128 + Math.sin(i * 2.1) * 26;
    y = 42 + (i % 3) * 34;
    w = 150 + (i % 4) * 42;
    h = 5 + (i % 2) * 3;
    var lg = g.createLinearGradient(x, 0, x + w, 0);
    lg.addColorStop(0, "rgba(255,255,255,0)");
    lg.addColorStop(0.22, "rgba(255,252,248,0.92)");
    lg.addColorStop(0.78, "rgba(255,244,236,0.92)");
    lg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = lg;
    g.shadowColor = "rgba(255,250,244,0.75)";
    g.shadowBlur = 18;
    g.fillRect(x, y, w, h);
  }
  g.shadowBlur = 0;

  for (i = 0; i < 4; i++){
    y = 250 + i * 26;
    var rg = g.createLinearGradient(0, y, 1024, y);
    rg.addColorStop(0, "rgba(255,20,16,0)");
    rg.addColorStop(0.30, "rgba(210,10,16,0.42)");
    rg.addColorStop(0.62, "rgba(255,54,32,0.34)");
    rg.addColorStop(1, "rgba(255,20,16,0)");
    g.fillStyle = rg;
    g.fillRect(0, y, 1024, 7);
  }

  for (i = 0; i < 26; i++){
    x = (i * 173) % 1024;
    y = 270 + ((i * 97) % 200);
    r = 3 + (i % 4) * 2;
    var dg = g.createRadialGradient(x, y, 0, x, y, r * 6);
    dg.addColorStop(0, "rgba(255,226,214,0.75)");
    dg.addColorStop(1, "rgba(255,120,90,0)");
    g.fillStyle = dg;
    g.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
  }

  var tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDotTex(){
  var c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  var g = c.getContext("2d");
  if (!g) return null;
  var grd = g.createRadialGradient(32, 32, 0, 32, 32, 31);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.30, "rgba(255,226,214,0.72)");
  grd.addColorStop(0.70, "rgba(255,70,44,0.18)");
  grd.addColorStop(1, "rgba(255,40,24,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCarbonTex(){
  var c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  var g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#08080a";
  g.fillRect(0, 0, 256, 256);
  var i, j;
  for (i = 0; i < 32; i++){
    for (j = 0; j < 32; j++){
      var dark = ((i + j) % 2) === 0;
      g.fillStyle = dark ? "rgba(18,18,21,0.85)" : "rgba(4,4,6,0.85)";
      g.fillRect(i * 8, j * 8, 8, 8);
      g.strokeStyle = "rgba(44,20,22,0.10)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(i * 8, j * 8 + 4);
      g.lineTo(i * 8 + 8, j * 8 + 4);
      g.stroke();
    }
  }
  var tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(13, 13);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------- 10) 场景搭建 ---------- */
function buildLights(){
  scene.add(new THREE.AmbientLight(0x2a0b09, 0.72));
  var hemi = new THREE.HemisphereLight(0xff3a26, 0x070609, 0.52);
  scene.add(hemi);

  keyLight = new THREE.DirectionalLight(0xfff3ec, 3.1);
  keyLight.position.set(6.5, 9.5, 8.0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -12;
  keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 10;
  keyLight.shadow.camera.bottom = -8;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 40;
  keyLight.shadow.bias = -0.0012;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  var rim = new THREE.DirectionalLight(0xff2418, 2.7);
  rim.position.set(-7.5, 3.0, -5.0);
  scene.add(rim);

  var top = new THREE.PointLight(0xffffff, 42, 42, 2);
  top.position.set(0.0, 8.2, 3.4);
  scene.add(top);

  var redFill = new THREE.PointLight(0xff1a10, 30, 32, 2);
  redFill.position.set(-4.5, 0.4, 1.6);
  scene.add(redFill);

  sweepLight = new THREE.PointLight(0xfff6ef, 26, 30, 2);
  sweepLight.position.set(-3.5, 3.0, 3.0);
  scene.add(sweepLight);
}

function buildFloor(){
  var tex = null;
  try { tex = makeCarbonTex(); } catch(e){ tex = null; }
  var mat = new THREE.MeshStandardMaterial({
    color: 0x0a0a0c,
    roughness: 0.44,
    metalness: 0.62,
    map: tex,
    envMapIntensity: 0.55
  });
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), mat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3.55;
  floor.receiveShadow = true;
  scene.add(floor);
}

function makeCurveRibbonGeo(curve, width, thick, segments, twistTurns, closed){
  var frames = curve.computeFrenetFrames(segments, !!closed);
  var st = [];
  var i;
  for (i = 0; i <= segments; i++){
    var u = i / segments;
    var p = curve.getPointAt(Math.min(1, u));
    var N = frames.normals[i], B = frames.binormals[i];
    if (!N || !B) continue;
    var tw = twistTurns * Math.PI * 2 * u;
    var ca = Math.cos(tw), sa = Math.sin(tw);
    st.push({
      x: p.x, y: p.y, z: p.z,
      nx: N.x * ca + B.x * sa,
      ny: N.y * ca + B.y * sa,
      nz: N.z * ca + B.z * sa,
      hw: width * 0.5,
      tw: 0
    });
  }
  return ribbonFromStations(st, thick);
}

function buildSculpture(){
  sculptureGroup = new THREE.Group();
  sculptureGroup.position.z = 0;

  var pts = [], i, a, r;
  for (i = 0; i < 32; i++){
    a = i / 32 * Math.PI * 2;
    r = 10.6 + 2.4 * Math.sin(a * 3.0 + 0.7);
    pts.push(new THREE.Vector3(
      Math.cos(a) * r * 1.04,
      3.9 + Math.sin(a * 2.0 + 1.2) * 2.9,
      -13.6 - 4.2 * Math.sin(a * 1.5 + 0.3)
    ));
  }
  var curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.5);
  var geo = makeCurveRibbonGeo(curve, 0.58, 0.062, 560, 3.0, true);
  bgRibbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x4a0609,
    metalness: 1.0,
    roughness: 0.20,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    emissive: 0x250204,
    emissiveIntensity: 0.5,
    envMapIntensity: 1.65,
    side: THREE.DoubleSide
  });
  var big = new THREE.Mesh(geo, bgRibbonMat);
  big.frustumCulled = false;
  sculptureGroup.add(big);

  var pts2 = [];
  for (i = 0; i < 26; i++){
    a = i / 26 * Math.PI * 2;
    r = 8.4 + 2.2 * Math.sin(a * 2.4 + 2.2);
    pts2.push(new THREE.Vector3(
      Math.cos(a) * r,
      3.4 + 2.4 * Math.sin(a * 3.0 + 0.4),
      -11.4 - 3.4 * Math.cos(a * 1.7 + 0.8)
    ));
  }
  var curve2 = new THREE.CatmullRomCurve3(pts2, true, "catmullrom", 0.45);
  var geo2 = makeCurveRibbonGeo(curve2, 0.20, 0.036, 420, 5.5, true);
  accentRibbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x8d0c12,
    metalness: 0.98,
    roughness: 0.17,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    emissive: 0x3a0206,
    emissiveIntensity: 1.0,
    envMapIntensity: 1.9,
    side: THREE.DoubleSide
  });
  var thin = new THREE.Mesh(geo2, accentRibbonMat);
  thin.frustumCulled = false;
  sculptureGroup.add(thin);

  var hpts = [];
  for (i = 0; i < 40; i++){
    a = i / 40 * Math.PI * 2;
    hpts.push(new THREE.Vector3(
      Math.cos(a) * 7.3,
      2.1 + Math.sin(a) * 4.6,
      -4.6 + Math.sin(a * 2.0) * 0.55
    ));
  }
  var hcurve = new THREE.CatmullRomCurve3(hpts, true, "catmullrom", 0.5);
  var hgeo = makeCurveRibbonGeo(hcurve, 0.085, 0.026, 280, 1.2, true);
  haloMat = new THREE.MeshPhysicalMaterial({
    color: 0x3d0508,
    metalness: 1.0,
    roughness: 0.24,
    clearcoat: 0.8,
    emissive: 0x210204,
    emissiveIntensity: 0.7,
    envMapIntensity: 1.4,
    side: THREE.DoubleSide
  });
  var halo = new THREE.Mesh(hgeo, haloMat);
  halo.frustumCulled = false;
  sculptureGroup.add(halo);

  var bars = new THREE.Group();
  var barMat = new THREE.MeshBasicMaterial({ color: 0xfff2e8, transparent: true, opacity: 0.30 });
  for (i = 0; i < 5; i++){
    var bgeo = new THREE.BoxGeometry(0.035, 0.035, 22);
    var bar = new THREE.Mesh(bgeo, barMat);
    bar.position.set(-8.4 + i * 4.2, 8.8 + (i % 2) * 1.15, -8.0);
    bar.rotation.z = 0.02 * i;
    bars.add(bar);
  }
  sculptureGroup.add(bars);

  scene.add(sculptureGroup);
}

function buildForeground(){
  fgGroup = new THREE.Group();

  var p1 = [
    new THREE.Vector3(-16.0, -4.15, 4.65),
    new THREE.Vector3(-10.2, -3.10, 3.25),
    new THREE.Vector3(-4.3, -3.60, 4.05),
    new THREE.Vector3(1.8, -2.92, 2.60),
    new THREE.Vector3(8.2, -4.05, 4.20),
    new THREE.Vector3(15.4, -3.02, 2.45)
  ];
  var c1 = new THREE.CatmullRomCurve3(p1, false, "catmullrom", 0.5);
  var g1 = makeCurveRibbonGeo(c1, 0.34, 0.045, 380, 2.2, false);
  var m1 = new THREE.MeshPhysicalMaterial({
    color: 0x6f080d,
    metalness: 1.0,
    roughness: 0.19,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    emissive: 0x1c0103,
    emissiveIntensity: 0.7,
    envMapIntensity: 1.7,
    side: THREE.DoubleSide
  });
  var f1 = new THREE.Mesh(g1, m1);
  f1.frustumCulled = false;
  fgGroup.add(f1);

  var p2 = [
    new THREE.Vector3(5.2, 6.35, 1.85),
    new THREE.Vector3(9.0, 5.30, 2.80),
    new THREE.Vector3(13.2, 6.05, 1.45),
    new THREE.Vector3(17.0, 5.10, 2.65)
  ];
  var c2 = new THREE.CatmullRomCurve3(p2, false, "catmullrom", 0.5);
  var g2 = makeCurveRibbonGeo(c2, 0.19, 0.032, 240, 1.4, false);
  var m2 = new THREE.MeshPhysicalMaterial({
    color: 0x5b070b,
    metalness: 1.0,
    roughness: 0.22,
    clearcoat: 1.0,
    emissive: 0x180103,
    emissiveIntensity: 0.6,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide
  });
  var f2 = new THREE.Mesh(g2, m2);
  f2.frustumCulled = false;
  fgGroup.add(f2);

  scene.add(fgGroup);
}

function buildDust(){
  var N = 420;
  var arr = new Float32Array(N * 3);
  var i;
  for (i = 0; i < N; i++){
    arr[i * 3] = (Math.random() * 2 - 1) * 19;
    arr[i * 3 + 1] = -2.0 + Math.random() * 13.5;
    arr[i * 3 + 2] = -26 + Math.random() * 31;
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  dustMat = new THREE.PointsMaterial({
    size: 0.052,
    map: dotTex,
    color: 0xff5c47,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true
  });
  dust = new THREE.Points(geo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);
}

/* ---------- 11) 颜色 ---------- */
function applyAccentColors(){
  var base = new THREE.Color(0xc40f18);
  var acc = new THREE.Color(accent.r / 255, accent.g / 255, accent.b / 255);
  var hsl = { h: 0, s: 0, l: 0 };
  acc.getHSL(hsl);
  var reddish = (hsl.s > 0.24 && hsl.l > 0.10 && (hsl.h < 0.088 || hsl.h > 0.915));
  if (reddish){
    base.copy(acc);
    var h2 = { h: 0, s: 0, l: 0 };
    base.getHSL(h2);
    base.setHSL(h2.h, Math.max(0.72, h2.s), clampN(h2.l, 0.34, 0.54));
  }
  var hb = { h: 0, s: 0, l: 0 };
  base.getHSL(hb);

  ribbonCore = base.clone();
  sungColor = base.clone().multiplyScalar(0.92);
  unsungColor = new THREE.Color(0x3c080b);
  flashColor = new THREE.Color(0xffd8cc);
  sungEmissive = base.clone().multiplyScalar(0.58);

  if (bgRibbonMat){
    bgRibbonMat.color.copy(base).multiplyScalar(0.36);
    bgRibbonMat.emissive.copy(base).multiplyScalar(0.16);
  }
  if (accentRibbonMat){
    accentRibbonMat.color.copy(base).multiplyScalar(0.68);
    accentRibbonMat.emissive.copy(base).multiplyScalar(0.28);
  }
  if (haloMat){
    haloMat.color.copy(base).multiplyScalar(0.30);
    haloMat.emissive.copy(base).multiplyScalar(0.14);
  }
}

/* ---------- 12) 一句歌词 = 一排盘绕成字的金属绸带 ---------- */
function visibleLineWidth(){
  var aspect = W / Math.max(1, H);
  var tanV = Math.tan(21 * Math.PI / 180);
  return Math.max(2.35, 2 * baseCamZ * tanV * aspect * 0.88);
}

function makeCharMat(){
  var m = new THREE.MeshPhysicalMaterial({
    color: (unsungColor || new THREE.Color(0x1e0507)).clone(),
    metalness: 0.97,
    roughness: 0.215,
    clearcoat: 1.0,
    clearcoatRoughness: 0.075,
    emissive: (sungEmissive || new THREE.Color(0x6a0509)).clone(),
    emissiveIntensity: 0.08,
    envMapIntensity: 1.85,
    side: THREE.DoubleSide
  });
  return m;
}

function buildLine(line, lineIndex){
  if (!glReady) return;
  if (curLine) retireLine(curLine);
  curLine = null;
  if (!line) return;

  var text = (line.text == null) ? "" : String(line.text);
  var arr = Array.from(text).slice(0, 90);
  if (!arr.length) return;

  var aspect = W / Math.max(1, H);
  var maxRowEm = aspect < 0.85 ? 6.2 : (aspect < 1.28 ? 13.5 : 22.5);
  var gapEm = 0.115;

  var nodes = [], totalEm = 0, i, ch, gl;
  for (i = 0; i < arr.length; i++){
    ch = arr[i];
    if (ch === " " || ch === "　" || ch === "\t"){
      nodes.push({ gap: 0.46, ch: ch, i: i });
      totalEm += 0.46 + gapEm;
      continue;
    }
    gl = getGlyphRibbon(ch);
    if (!gl){
      nodes.push({ gap: 0.30, ch: ch, i: i });
      totalEm += 0.30 + gapEm;
      continue;
    }
    nodes.push({ g: gl, ch: ch, i: i, w: gl.w });
    totalEm += gl.w + gapEm;
  }
  if (!nodes.length) return;

  var hasGlyph = false;
  for (i = 0; i < nodes.length; i++){ if (nodes[i].g){ hasGlyph = true; break; } }
  if (!hasGlyph) return;

  var nRows = Math.max(1, Math.ceil(totalEm / Math.max(1.0, maxRowEm)));
  var perRow = Math.max(1, Math.ceil(nodes.length / nRows));
  var rows = [];
  for (i = 0; i < nodes.length; i += perRow){
    rows.push(nodes.slice(i, Math.min(nodes.length, i + perRow)));
  }
  if (!rows.length) return;

  var maxRowWEm = 0.001, rr, rw;
  for (rr = 0; rr < rows.length; rr++){
    rw = 0;
    for (i = 0; i < rows[rr].length; i++){
      if (i) rw += gapEm;
      rw += rows[rr][i].g ? rows[rr][i].w : rows[rr][i].gap;
    }
    if (rw > maxRowWEm) maxRowWEm = rw;
  }

  var maxW = visibleLineWidth();
  var hBase = aspect < 0.85 ? 1.06 : 2.24;
  var rowH = 1.18;
  var visH = 2 * baseCamZ * Math.tan(21 * Math.PI / 180);
  var h = clampN(Math.min(
    hBase,
    maxW / Math.max(0.01, maxRowWEm),
    (visH * 0.72) / Math.max(0.01, rows.length * rowH)
  ), 0.10, 2.5);

  var baseLineY = aspect < 0.85 ? 2.15 : 2.05;
  var group = new THREE.Group();
  group.position.set(0, baseLineY, 0);
  group.scale.setScalar(h);
  group.rotation.set(0.026, -0.043, Math.sin(lineSerial * 0.63) * 0.008);
  scene.add(group);

  var cts = charTimesFor(line, arr.length);
  var entries = [];
  var ser = ++lineSerial;
  var nowT = animT;
  var riseIndex = 0;

  for (rr = 0; rr < rows.length; rr++){
    var r = rows[rr];
    var rowW = 0;
    for (i = 0; i < r.length; i++){
      if (i) rowW += gapEm;
      rowW += r[i].g ? r[i].w : r[i].gap;
    }
    var cursor = -rowW * 0.5;
    var rowY = ((rows.length - 1) * 0.5 - rr) * rowH - GLYPH_CENTER_Y;

    for (i = 0; i < r.length; i++){
      var nd = r[i];
      if (!nd.g){
        cursor += nd.gap + gapEm;
        continue;
      }
      var g = nd.g;
      var mat = makeCharMat();
      var mesh = new THREE.Mesh(g.geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      var xNorm = (cursor + g.w * 0.5) / Math.max(0.35, rowW * 0.5);
      var z = -0.30 * xNorm * xNorm + 0.032 * Math.sin(nd.i * 1.71 + ser * 0.53);
      var ry = (Math.sin(nd.i * 2.17 + ser * 0.7) * 0.5) * 0.085;
      var rz = (Math.sin(nd.i * 1.31 + ser) * 0.5) * 0.030;
      var rx = (Math.sin(nd.i * 0.91 + ser * 1.3) * 0.5) * 0.025;

      mesh.position.set(cursor + g.w * 0.5, rowY, z);
      mesh.rotation.set(rx, ry, rz);

      group.add(mesh);
      entries.push({
        mesh: mesh,
        mat: mat,
        g: g,
        i: nd.i,
        baseX: cursor + g.w * 0.5,
        baseY: rowY,
        baseZ: z,
        baseRX: rx,
        baseRY: ry,
        baseRZ: rz,
        phase: nd.i * 0.73 + ser * 0.41,
        riseAt: nowT + Math.min(0.62, riseIndex * 0.022),
        charTime: (nd.i < cts.length) ? cts[nd.i] : null,
        lit: 0,
        wasLit: false,
        flash: 0
      });
      riseIndex++;
      cursor += g.w + gapEm;
    }
  }

  if (!entries.length){
    scene.remove(group);
    return;
  }

  curLine = {
    group: group,
    entries: entries,
    line: line,
    lineIndex: (typeof lineIndex === "number" ? lineIndex : -1),
    scale: h,
    born: nowT,
    serial: ser,
    state: "in",
    dir: (ser % 2 === 0) ? 1 : -1,
    baseY: baseLineY,
    baseRY: group.rotation.y
  };

  var slot = ser % 3;
  camGoalX = slot === 0 ? 0 : (slot === 1 ? -0.62 : 0.62);
  camKick = 1;
  if (accentRibbonMat) accentRibbonMat.emissiveIntensity = Math.max(accentRibbonMat.emissiveIntensity, 1.6);

  updateEmpty();
}

function retireLine(L){
  if (!L) return;
  if (curLine === L) curLine = null;
  L.state = "out";
  L.outBorn = animT;
  outgoing.push(L);
}

function disposeMats(L){
  if (!L || !L.entries) return;
  for (var i = 0; i < L.entries.length; i++){
    try { if (L.entries[i].mat) L.entries[i].mat.dispose(); } catch(e){}
  }
}

function clearAllLines(){
  if (curLine){
    try { scene.remove(curLine.group); } catch(e){}
    disposeMats(curLine);
    curLine = null;
  }
  for (var i = 0; i < outgoing.length; i++){
    try { scene.remove(outgoing[i].group); } catch(e){}
    disposeMats(outgoing[i]);
  }
  outgoing.length = 0;
}

function updateEmpty(){
  if (!emptyEl) return;
  if (S.lines.length === 0) emptyEl.className = "on";
  else emptyEl.className = "";
}

function updateLineAnim(dt){
  var t = animT;
  var L = curLine;
  var m = RM ? 0.30 : 1.0;

  if (L){
    L.group.position.y = L.baseY + Math.sin(t * 0.52 + L.serial * 0.4) * 0.013 * m;
    L.group.rotation.y = L.baseRY + Math.sin(t * 0.24 + 0.7) * 0.008 * m;
    L.group.rotation.z = Math.sin(t * 0.19 + 1.3) * 0.004 * m;

    var es = L.entries;
    for (var i = 0; i < es.length; i++){
      var e = es[i];
      var rt = t - e.riseAt;
      var rise = rt <= 0 ? 0 : (rt >= 0.60 ? 1 : easeOutQuint(rt / 0.60));
      var want = (e.charTime != null && isFinite(e.charTime) && S.t >= e.charTime - 0.02) ? 1 : 0;
      if (want && !e.wasLit){
        e.flash = 1;
        e.wasLit = true;
        camKick = Math.max(camKick, 0.18);
      }
      if (!want) e.wasLit = false;
      e.lit += (want - e.lit) * Math.min(1, dt * 11);
      if (e.lit > 0.998) e.lit = 1;
      if (e.lit < 0.002) e.lit = 0;
      e.flash *= Math.pow(0.0075, dt);

      var riseY = (1 - rise) * -0.62;
      var wob = Math.sin(t * 0.62 + e.phase) * 0.012 * m;
      e.mesh.position.set(
        e.baseX,
        e.baseY + riseY + wob,
        e.baseZ + Math.cos(t * 0.47 + e.phase) * 0.008 * m
      );
      e.mesh.rotation.set(
        e.baseRX + Math.sin(t * 0.33 + e.phase) * 0.012 * m,
        e.baseRY + Math.sin(t * 0.41 + e.phase) * 0.015 * m,
        e.baseRZ + Math.sin(t * 0.29 + e.phase * 1.3) * 0.010 * m
      );
      var pop = (0.80 + 0.20 * rise) * (1 + e.flash * 0.045);
      e.mesh.scale.setScalar(pop);

      if (unsungColor && sungColor && flashColor){
        e.mat.color.copy(unsungColor).lerp(sungColor, e.lit);
        if (e.flash > 0.001){
          e.mat.color.lerp(flashColor, Math.min(0.72, e.flash * 0.62));
        }
        e.mat.emissiveIntensity = 0.10 + e.lit * 0.60 + e.flash * 2.65;
      }
    }
  }

  for (var j = outgoing.length - 1; j >= 0; j--){
    var O = outgoing[j];
    var k = t - O.outBorn;
    if (k < 0) k = 0;
    var d = easeOutCubic(clamp01(k / 2.15));
    O.group.position.y = O.baseY + d * 0.95;
    O.group.position.z = -d * 2.35;
    O.group.rotation.z = O.dir * d * 0.10;
    O.group.rotation.y = O.baseRY + O.dir * d * 0.16;
    O.group.scale.setScalar(O.scale * (1 - 0.24 * d));

    var oes = O.entries;
    for (var q = 0; q < oes.length; q++){
      var oe = oes[q];
      var spread = 0.28 + (q % 6) * 0.045;
      oe.mesh.position.set(
        oe.baseX + O.dir * d * spread,
        oe.baseY + d * (0.08 + (q % 5) * 0.05),
        oe.baseZ - d * (0.45 + (q % 4) * 0.18)
      );
      oe.mesh.rotation.set(
        oe.baseRX + O.dir * d * (0.5 + (q % 3) * 0.22),
        oe.baseRY + O.dir * d * 0.7,
        oe.baseRZ + d * (0.35 + (q % 4) * 0.14)
      );
      oe.mat.emissiveIntensity = 0.42 * (1 - d) + 0.04;
      if (unsungColor) oe.mat.color.copy(unsungColor).multiplyScalar(1 - d * 0.35);
    }

    if (k > 2.6){
      try { scene.remove(O.group); } catch(e){}
      disposeMats(O);
      outgoing.splice(j, 1);
    }
  }
}

/* ---------- 13) 场景动画 ---------- */
function updateSculpture(dt){
  if (!sculptureGroup) return;
  var m = RM ? 0.26 : 1.0;
  sculptureGroup.rotation.y += dt * 0.0075 * m;
  sculptureGroup.rotation.z = Math.sin(animT * 0.045 + 0.4) * 0.018 * m;
  sculptureGroup.position.z = Math.sin(animT * 0.071 + 1.1) * 0.34 * m;
  var pulse = 1 + beatFlash * 0.010 + liveBass * 0.014;
  sculptureGroup.scale.setScalar(pulse);

  if (bgRibbonMat){
    bgRibbonMat.emissiveIntensity = 0.34 + liveBass * 0.42 + beatFlash * 0.72;
    bgRibbonMat.roughness = 0.20 + liveMid * 0.03;
  }
  if (accentRibbonMat){
    accentRibbonMat.emissiveIntensity = 0.72 + liveTreble * 0.75 + beatFlash * 0.85;
  }
  if (haloMat){
    haloMat.emissiveIntensity = 0.50 + liveBass * 0.34 + beatFlash * 0.38;
  }
  if (fgGroup){
    fgGroup.rotation.z = Math.sin(animT * 0.09 + 2.0) * 0.006 * m;
    fgGroup.position.y = Math.sin(animT * 0.12 + 0.3) * 0.045 * m;
  }
  if (dust){
    dust.rotation.y += dt * 0.012 * m;
    dust.position.y = Math.sin(animT * 0.10) * 0.22 * m;
    if (dustMat){
      dustMat.opacity = 0.30 + liveTreble * 0.30 + beatFlash * 0.10;
      dustMat.size = 0.048 + liveTreble * 0.010;
    }
  }
  if (sweepLight){
    sweepLight.position.x = Math.sin(animT * 0.86) * 6.4;
    sweepLight.position.y = 2.7 + Math.sin(animT * 0.63 + 0.8) * 1.35;
    sweepLight.position.z = 3.2 + Math.cos(animT * 0.51) * 0.8;
    sweepLight.intensity = 15 + liveTreble * 22 + beatFlash * 26;
  }
  if (keyLight){
    keyLight.intensity = 2.9 + liveLevel * 0.55 + beatFlash * 0.60;
  }
  if (flashEl){
    flashEl.style.opacity = (beatFlash * 0.17 + (RM ? 0.0 : beatPulse * 0.04)).toFixed(3);
  }
}

function updateCamera(dt){
  if (!camera) return;
  var m = RM ? 0.22 : 1.0;
  var t = animT;
  var aspect = W / Math.max(1, H);

  var slotX = camGoalX + Math.sin(t * 0.113 + 0.6) * 0.34 * m + Math.sin(t * 0.043 + 2.1) * 0.19 * m;
  var wantY = 2.10 + Math.sin(t * 0.089 + 0.7) * 0.11 * m + Math.sin(t * 0.207 + 1.4) * 0.030 * m;
  var ck = (window.__liziShake === false) ? 0 : camKick;
  var wantZ = baseCamZ + Math.sin(t * 0.067 + 2.2) * 0.26 * m - ck * 0.62;

  var f = 1 - Math.exp(-dt * 2.1);
  camPos.x += (slotX - camPos.x) * f;
  camPos.y += (wantY - camPos.y) * f;
  camPos.z += (wantZ - camPos.z) * f;

  camera.position.set(camPos.x, camPos.y, camPos.z);

  var roll = Math.sin(t * 0.105 + 0.3) * 0.011 * m + ck * 0.020 * Math.sin(t * 6.1);
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  var lookX = camPos.x * 0.20 + Math.sin(t * 0.037 + 0.2) * 0.15 * m;
  var lookY = lookAtY + Math.sin(t * 0.055 + 0.9) * 0.055 * m;
  camera.lookAt(lookX, lookY, -0.35);

  var fov = 42 - ck * 1.1;
  if (Math.abs(camera.fov - fov) > 0.001){
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camKick *= Math.pow(0.020, dt);
  if (camKick < 0.0005) camKick = 0;
}

/* ---------- 14) HUD ---------- */
var hudAcc = 0;
function updateHUD(dt){
  hudAcc += dt;
  if (hudAcc < 0.11) return;
  hudAcc = 0;
  var t = (isFinite(S.t) && S.t > 0) ? S.t : 0;
  var mm = Math.floor(t / 60);
  var ss = Math.floor(t) % 60;
  var ff = Math.floor((t - Math.floor(t)) * 24);
  if (tcEl) tcEl.textContent = pad2(mm) + ":" + pad2(ss) + ":" + pad2(ff);
  if (bvEl) bvEl.textContent = (liveBpm > 0 ? "BPM " + pad2(liveBpm) : "BPM ---") + " · CRIMSON / CARBON";
}

/* ---------- 15) 主循环 ---------- */
var cleanFrames = 0;
function frame(now){
  var js0 = (window.performance && performance.now) ? performance.now() : Date.now();
  try {
    var dt = (now - lastNow) / 1000;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.06) dt = 0.06;
    lastNow = now;
    animT += dt * (RM ? 0.60 : 1.0);
    beatFlash *= Math.pow(0.018, dt);
    beatPulse *= Math.pow(0.10, dt);

    var want = idxAt(S.t);
    if (want !== S.idx){
      S.idx = want;
      if (glReady){
        if (want >= 0 && S.lines[want]) buildLine(S.lines[want], want);
        else if (curLine) retireLine(curLine);
      }
    }

    if (glReady && renderer && scene && camera){
      updateSculpture(dt);
      updateLineAnim(dt);
      updateCamera(dt);
      try { renderer.render(scene, camera); } catch(e){ reportErr(e); }
    }

    updateHUD(dt);
    S.frames++;
    cleanFrames++;
    if (cleanFrames > 50) S.err = "";
  } catch(e){
    cleanFrames = 0;
    reportErr(e);
  }
  S.js = ((window.performance && performance.now) ? performance.now() : Date.now()) - js0;
  requestAnimationFrame(frame);
}

/* ---------- 16) init：全部重算，不忽略 ---------- */
function lineSignature(){
  var out = [], i, l;
  for (i = 0; i < S.lines.length; i++){
    l = S.lines[i];
    var cs = "";
    if (l.chars){
      for (var q = 0; q < l.chars.length; q++){
        var c = l.chars[q];
        cs += (c && isFinite(Number(c.t))) ? (Math.round(Number(c.t) * 100) / 100) : "-";
        cs += (c && c.c != null) ? String(c.c) : "";
        cs += ",";
      }
    }
    out.push((Math.round(l.t * 1000) / 1000) + "|" + (l.text || "") + "|" + cs);
  }
  return out.join("~");
}

function applyInit(){
  if (!glReady) return;
  applyAccentColors();
  var sig = lineSignature();
  S.idx = idxAt(S.t);
  if (sig !== lastLineSig){
    lastLineSig = sig;
    clearAllLines();
  }
  if (S.lines.length === 0){
    if (curLine) retireLine(curLine);
    updateEmpty();
    return;
  }
  if (S.idx >= 0 && S.lines[S.idx]){
    if (!curLine || curLine.lineIndex !== S.idx){
      buildLine(S.lines[S.idx], S.idx);
    }
  } else if (curLine){
    retireLine(curLine);
  }
  updateEmpty();
}

window.addEventListener("message", function(ev){
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      S.lines = normLines(p.lines);
      accent = sanitizeAccent(p.accent);

      songName = "";
      songArtists = "";
      if (p.song && typeof p.song === "object"){
        if (typeof p.song.name === "string") songName = p.song.name;
        if (Array.isArray(p.song.artists)){
          var parts = [];
          for (var ai = 0; ai < p.song.artists.length; ai++){
            if (typeof p.song.artists[ai] === "string" && p.song.artists[ai]) parts.push(p.song.artists[ai]);
          }
          songArtists = parts.join(" / ");
        } else if (typeof p.song.artists === "string"){
          songArtists = p.song.artists;
        }
      }
      if (wmEl) wmEl.textContent = "LIZI · " + (songName || "折曲红绸") + (songArtists ? " · " + songArtists : "");
      S.playing = (typeof p.playing === "boolean") ? p.playing : true;
      updateEmpty();
      if (glReady) applyInit();
      else pendingInit = true;
    } else if (d.type === "tick"){
      var tt = Number(p.time);
      if (isFinite(tt)) S.t = tt;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "beat"){
      var lv = clamp01(p.level);
      beatFlash = Math.max(beatFlash, 0.35 + lv * 0.95);
      beatPulse = Math.max(beatPulse, lv);
      camKick = Math.max(camKick, 0.30 + lv * 0.85);
    } else if (d.type === "live"){
      liveBass = clamp01(p.bass);
      liveMid = clamp01(p.mid);
      liveTreble = clamp01(p.treble);
      liveLevel = clamp01(p.level);
      var bp = Number(p.bpm);
      if (isFinite(bp) && bp > 0) liveBpm = bp;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    }
  } catch(e){ reportErr(e); }
});

/* ---------- 17) 输入转发 ---------- */
var lastAct = 0;
function pingActivity(){
  var n = (window.performance && performance.now) ? performance.now() : Date.now();
  if (n - lastAct < 120) return;
  lastAct = n;
  try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch(e){}
}
window.addEventListener("pointermove", pingActivity, { passive: true });
window.addEventListener("pointerdown", pingActivity, { passive: true });
window.addEventListener("touchstart", pingActivity, { passive: true });
window.addEventListener("wheel", pingActivity, { passive: true });
window.addEventListener("keydown", function(ev){
  try { parent.postMessage({ __c100: 1, type: "key", payload: { key: (ev && ev.key) || "Space" } }, "*"); } catch(e){}
  pingActivity();
});

/* ---------- 18) resize ---------- */
window.addEventListener("resize", function(){
  readSize();
  if (!glReady) return;
  try {
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
  } catch(e){}
  var aspectNow = W / Math.max(1, H);
  baseCamZ = aspectNow < 0.9 ? 9.35 : (aspectNow < 1.30 ? 8.85 : 8.45);
  if (camera){
    camera.aspect = aspectNow;
    camera.updateProjectionMatrix();
  }
  if (curLine && curLine.line){
    clearAllLines();
  }
  if (S.lines.length && S.idx >= 0 && S.lines[S.idx]) buildLine(S.lines[S.idx], S.idx);
  lastLineSig = lineSignature();
});

/* ---------- 19) GL boot（ready 之后才执行） ---------- */
function bootGL(){
  if (glReady) return;
  if (!readySent) sendReady();
  try {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    renderer = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040405);
    scene.fog = new THREE.FogExp2(0x050506, 0.0155);

    try {
      envTex = makeEnvTex();
      if (envTex) scene.environment = envTex;
    } catch(e){ envTex = null; }
    try { dotTex = makeDotTex(); } catch(e){ dotTex = null; }

    baseCamZ = (W / Math.max(1, H)) < 0.9 ? 9.35 : ((W / Math.max(1, H)) < 1.30 ? 8.85 : 8.45);
    camera = new THREE.PerspectiveCamera(42, W / Math.max(1, H), 0.05, 180);
    camPos.x = 0; camPos.y = 2.10; camPos.z = baseCamZ;
    camera.position.set(0, 2.10, baseCamZ);
    camera.lookAt(0, lookAtY, -0.35);

    accentColor = new THREE.Color(accent.r / 255, accent.g / 255, accent.b / 255);
    applyAccentColors();

    buildLights();
    buildFloor();
    buildSculpture();
    buildForeground();
    buildDust();

    glReady = true;
    if (pendingInit){ pendingInit = false; applyInit(); }
    else if (S.lines.length && S.idx >= 0) buildLine(S.lines[S.idx], S.idx);
    updateEmpty();

    try {
      cv.addEventListener("webglcontextlost", function(e){
        try { e.preventDefault(); } catch(_){}
        glReady = false;
        reportErr("webgl context lost");
      });
      cv.addEventListener("webglcontextrestored", function(){
        try { bootGL(); } catch(e){ reportErr(e); }
      });
    } catch(e){}
  } catch(e){
    reportErr(e);
  }
}

/* ---------- 20) 启动 ---------- */
setTimeout(bootGL, 120);
requestAnimationFrame(frame);

})();
