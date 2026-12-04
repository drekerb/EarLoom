

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '非欧传送门',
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
   614 · 非欧传送门 / NON-EUCLIDEAN PORTAL ROOMS
   冷峻深空蓝主世界 ↔ 炽热落日金平行世界。
   歌词不是屏幕上的字：每个汉字被拆成前后两层真正立体的字块，
   立在传送门平面上——前层留在冷色空间，后层已经探进暖色空间。
   门框在字上切出真实的遮挡；换句时摄像机加速穿过门框，旧字被门
   吸走，新字从下一扇门里长出来。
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
function mix3(a, b, t){ return [lerpN(a[0],b[0],t), lerpN(a[1],b[1],t), lerpN(a[2],b[2],t)]; }
function pad2(n){ n = Math.floor(n); return n < 10 ? "0" + n : "" + n; }
function easeOutQuint(t){ t = clamp01(t); return 1 - Math.pow(1 - t, 5); }
function easeInOutCubic(t){
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function fractN(x){ return x - Math.floor(x); }
function hash1(x){ return fractN(Math.sin(x * 127.1 + 311.7) * 43758.5453123); }
function hash2(x, y, s){
  return fractN(Math.sin(x * 12.9898 + y * 78.233 + s * 37.719) * 43758.5453);
}
function noise1(x){
  var i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerpN(hash1(i), hash1(i + 1), u) * 2 - 1;
}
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
    var rel = !!(c0 && c0.t != null && isFinite(Number(c0.t)) && Number(c0.t) < (line.t - 0.08));
    for (i = 0; i < n; i++){
      j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
      rec = cs[j] || null;
      ct = (rec && rec.t != null) ? Number(rec.t) : NaN;
      out.push(isFinite(ct) ? (rel ? line.t + ct : ct) : (line.t + d * 0.86 * i / Math.max(1, n)));
    }
  } else {
    for (i = 0; i < n; i++) out.push(line.t + d * 0.86 * i / Math.max(1, n));
  }
  return out;
}
function sanitizeAccent(a){
  var r = 255, g = 150, b = 70, ok = false;
  if (Array.isArray(a) && a.length >= 3){
    var rr = Number(a[0]), gg = Number(a[1]), bb = Number(a[2]);
    if (isFinite(rr) && isFinite(gg) && isFinite(bb) && (rr + gg + bb) > 42 && (rr + gg + bb) < 740){
      r = rr; g = gg; b = bb; ok = true;
    }
  }
  if (!ok){ r = 255; g = 150; b = 70; }
  return {
    r: Math.round(clampN(r, 0, 255)),
    g: Math.round(clampN(g, 0, 255)),
    b: Math.round(clampN(b, 0, 255))
  };
}

/* ---------- 6) 全局状态 ---------- */
var D = 18, RW = 16, RH = 12.0;
var AW = 11.5, AH = 7.0;
var BASE_Y = 0.4;
var FOV_LAND = 47, FOV_PORT = 68;
function baseZ(){ return IS_PORTRAIT ? -1.0 : -5.0; }

var cam = { x: 0, y: BASE_Y, z: baseZ(), roll: 0 };
var animT = 0, lastNow = nowMs();
var renderer = null, scene = null, camera = null, glReady = false, pendingInit = false, gotInit = false;
var accent = { r: 255, g: 150, b: 70 };
var accentVec = [1.0, 0.59, 0.27];
var songId = "", songName = "", songArtists = "", duration = 0;
var lastSig = "__none__";
var liveBass = 0, liveMid = 0, liveTreble = 0, liveLevel = 0, liveBpm = 0;
var beatPulse = 0, flashAmt = 0, crossAmt = 0, camKick = 0;
var rooms = [], curRoom = 0, themeCounter = 3;
var curLine = null, dyingLines = [];
var shot = { active: false, t: 0, dur: 1.12, fromZ: 0, toZ: 0, crossed: false };
var glyphCache = Object.create(null);
var MAX_CHARS = 44;
var FONT_STACK = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Arial Unicode MS","SimHei",sans-serif';
var SAMPLE = 96, FONT_PX = 82, STEP = 2, SAMPLE_TEX = 192, FONT_TEX = 168;
var BOX = null, PLANE = null, glowTex = null;
var tmpM4 = null, tmpObj = null;
var keyCam = null;
var ringPool = [], ringIdx = 0;
var post = null;
var fogCol = null, fogTarget = [0.012, 0.032, 0.060], fogCur = [0.012, 0.032, 0.060];
var lastHudT = -1;

/* ---------- 7) 调色板 ---------- */
function paletteFor(idx){
  var warm = (idx % 2) === 1;
  var variant = Math.floor(idx / 2);
  var acc = accentVec;
  if (warm){
    var a = mix3([1.0, 0.62, 0.24], acc, 0.36);
    a = [Math.max(0.72, a[0]), Math.max(0.34, a[1]), Math.max(0.10, a[2])];
    var b = mix3([1.0, 0.24, 0.46], [0.72, 0.34, 1.0], 0.22 + 0.12 * Math.sin(variant * 1.7));
    return {
      warm: true,
      wall: [0.080 + 0.010 * (variant % 3), 0.038, 0.022],
      wallE: [0.095, 0.032, 0.010],
      a: a,
      b: b,
      core: mix3(a, [1, 1, 1], 0.62),
      fog: [0.070 + 0.008 * (variant % 3), 0.034, 0.026],
      glow: a,
      textBack: a
    };
  }
  var c = [0.36, 0.86, 1.0];
  var d = [0.56, 0.46, 1.0];
  var v = 0.5 + 0.5 * Math.sin(variant * 1.3);
  c = mix3(c, [0.55, 0.72, 1.0], v * 0.28);
  d = mix3(d, [0.34, 0.96, 0.90], v * 0.22);
  return {
    warm: false,
    wall: [0.024, 0.045, 0.075],
    wallE: [0.006, 0.024, 0.046],
    a: c,
    b: d,
    core: mix3(c, [1, 1, 1], 0.58),
    fog: [0.012, 0.032, 0.060],
    glow: c,
    textBack: c
  };
}

/* ---------- 8) 字形采样（离屏 canvas → 体素字块） ---------- */
function getGlyph(ch){
  if (Object.prototype.hasOwnProperty.call(glyphCache, ch)) return glyphCache[ch];
  var out = null;
  try {
    var c = document.createElement("canvas");
    c.width = SAMPLE; c.height = SAMPLE;
    var g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.clearRect(0, 0, SAMPLE, SAMPLE);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.font = "700 " + FONT_PX + "px " + FONT_STACK;
    g.lineWidth = 3;
    g.strokeStyle = "#000000";
    g.strokeText(ch, SAMPLE / 2, SAMPLE / 2 + 2);
    g.fillStyle = "#ffffff";
    g.fillText(ch, SAMPLE / 2, SAMPLE / 2 + 2);

    var data = g.getImageData(0, 0, SAMPLE, SAMPLE).data;
    var minX = SAMPLE, minY = SAMPLE, maxX = -1, maxY = -1;
    var x, y, a;
    for (y = 0; y < SAMPLE; y++){
      var ro = y * SAMPLE * 4;
      for (x = 0; x < SAMPLE; x++){
        a = data[ro + x * 4 + 3];
        if (a > 84){
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    var adv = FONT_PX * 0.62;
    try {
      var mm = g.measureText(ch);
      if (mm && isFinite(mm.width) && mm.width > 0) adv = mm.width;
    } catch(e){}

    /* 高分辨率字形面板：黑描边 + 白面，保证亮底也读得清 */
    var texC = document.createElement("canvas");
    texC.width = SAMPLE_TEX; texC.height = SAMPLE_TEX;
    var tg = texC.getContext("2d");
    if (tg){
      tg.clearRect(0, 0, SAMPLE_TEX, SAMPLE_TEX);
      tg.textAlign = "center";
      tg.textBaseline = "middle";
      tg.lineJoin = "round";
      tg.font = "700 " + FONT_TEX + "px " + FONT_STACK;
      tg.lineWidth = 13;
      tg.strokeStyle = "#000000";
      tg.strokeText(ch, SAMPLE_TEX / 2, SAMPLE_TEX / 2 + 4);
      tg.fillStyle = "#ffffff";
      tg.fillText(ch, SAMPLE_TEX / 2, SAMPLE_TEX / 2 + 4);
    }
    var tex = null;
    try {
      tex = new THREE.CanvasTexture(texC);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
    } catch(e){ tex = null; }

    if (maxX < 0 || maxY < 0){
      out = { cw: 0, ch: 0, occ: null, edge: null, minX: 0, minY: 0, tex: tex, adv: adv, empty: true };
      glyphCache[ch] = out;
      return out;
    }

    var cw = Math.max(1, Math.ceil((maxX - minX + 1) / STEP));
    var chh = Math.max(1, Math.ceil((maxY - minY + 1) / STEP));
    var occ = new Uint8Array(cw * chh);
    var edge = new Uint8Array(cw * chh);
    var cx, cy, sx, sy, al, idx;
    for (cy = 0; cy < chh; cy++){
      for (cx = 0; cx < cw; cx++){
        sx = Math.min(SAMPLE - 1, minX + cx * STEP + (STEP >> 1));
        sy = Math.min(SAMPLE - 1, minY + cy * STEP + (STEP >> 1));
        al = data[(sy * SAMPLE + sx) * 4 + 3];
        if (al > 76) occ[cy * cw + cx] = 1;
      }
    }
    for (cy = 0; cy < chh; cy++){
      for (cx = 0; cx < cw; cx++){
        idx = cy * cw + cx;
        if (!occ[idx]) continue;
        a = 0;
        if (cx === 0 || cx === cw - 1 || cy === 0 || cy === chh - 1) a = 1;
        else {
          if (!occ[idx - 1] || !occ[idx + 1] || !occ[idx - cw] || !occ[idx + cw]) a = 1;
          else if (!occ[idx - cw - 1] || !occ[idx - cw + 1] || !occ[idx + cw - 1] || !occ[idx + cw + 1]) a = 1;
        }
        edge[idx] = a;
      }
    }

    out = { cw: cw, ch: chh, occ: occ, edge: edge, minX: minX, minY: minY, tex: tex, adv: adv, empty: false };
    glyphCache[ch] = out;
    return out;
  } catch(e){
    reportErr(e);
    glyphCache[ch] = null;
    return null;
  }
}

function makeLayer(gd, cs, depth, zSign, seed, material, colorBase, inset){
  var count = 0, q;
  for (q = 0; q < gd.occ.length; q++) if (gd.occ[q]) count++;
  if (count > 1100) count = 1100;
  var im = new THREE.InstancedMesh(BOX, material, Math.max(1, count));
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false;
  var cell = (STEP / FONT_PX) * cs * (inset || 1);
  var m4 = new THREE.Matrix4();
  var col = new THREE.Color();
  var n = 0, cy, cx, idx, e, s, wx, wy, zoff, shade;
  for (cy = 0; cy < gd.ch && n < count; cy++){
    for (cx = 0; cx < gd.cw && n < count; cx++){
      idx = cy * gd.cw + cx;
      if (!gd.occ[idx]) continue;
      var cxp = gd.minX + (cx + 0.5) * STEP;
      var cyp = gd.minY + (cy + 0.5) * STEP;
      wx = (cxp - SAMPLE / 2) / FONT_PX * cs;
      wy = (SAMPLE / 2 - cyp) / FONT_PX * cs;
      s = cell * (1.02 + 0.03 * hash2(cx, cy, seed));
      zoff = zSign * depth * 0.25 + (hash2(cx, cy, seed + 3) - 0.5) * depth * 0.05;
      m4.makeScale(s, s, depth * 0.5);
      m4.setPosition(wx, wy, zoff);
      im.setMatrixAt(n, m4);
      e = gd.edge ? gd.edge[idx] : 0;
      shade = 0.70 + 0.30 * e;
      col.setRGB(
        Math.min(1, shade * colorBase[0] + e * 0.10),
        Math.min(1, shade * colorBase[1] + e * 0.10),
        Math.min(1, shade * colorBase[2] + e * 0.10)
      );
      im.setColorAt(n, col);
      n++;
    }
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return im;
}

function makeChar(ch, cs, palFront, palBack, k, lineIdx){
  var gd = getGlyph(ch);
  if (!gd || gd.empty || !gd.occ || !gd.occ.length) return null;
  var grp = new THREE.Group();
  var depth = cs * 0.66;
  var frontMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.28, roughness: 0.40,
    emissive: 0x0b1a24, emissiveIntensity: 0.9
  });
  var backMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.20, roughness: 0.46,
    emissive: 0x3a1204, emissiveIntensity: 1.0
  });
  var frontBase = [palFront[0], palFront[1], palFront[2]];
  var backBase = [palBack[0], palBack[1], palBack[2]];
  var f = makeLayer(gd, cs, depth, +1, k * 3.1 + lineIdx, frontMat, frontBase, 1.0);
  var b = makeLayer(gd, cs, depth, -1, k * 5.7 + lineIdx + 11, backMat, backBase, 0.985);
  grp.add(f); grp.add(b);

  var plateMat = null, plate = null, plateCold = [0.58, 0.735, 0.86], plateLit = [1.0, 0.965, 0.86];
  if (gd.tex){
    var pc0 = mix3(palFront, [0.86, 0.90, 0.96], 0.55);
    plateCold = [pc0[0] * 0.86, pc0[1] * 0.86, pc0[2] * 0.86];
    plateLit = mix3(palFront, [1.0, 0.985, 0.93], 0.82);
    plateMat = new THREE.MeshBasicMaterial({
      map: gd.tex, color: 0xb9cfe4, transparent: false, alphaTest: 0.32,
      side: THREE.FrontSide, depthWrite: true
    });
    plate = new THREE.Mesh(PLANE, plateMat);
    var pw = (SAMPLE / FONT_PX) * cs;
    plate.scale.set(pw, pw, 1);
    plate.position.z = depth * 0.5 + 0.018;
    grp.add(plate);
  }

  var glowMat = null, glow = null;
  if (glowTex){
    glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color(palBack[0], palBack[1], palBack[2]), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(cs * 2.5);
    glow.position.z = -depth * 0.1;
    grp.add(glow);
  }

  return {
    group: grp, frontMat: frontMat, backMat: backMat,
    plateMat: plateMat, plate: plate, glowMat: glowMat, glow: glow,
    lit: false, flash: 0, time: 0, cs: cs, depth: depth,
    palFront: palFront.slice(), palBack: palBack.slice(), plateCold: plateCold, plateLit: plateLit,
    tx: 0, ty: 0, tz: 0, ry: 0, rz: 0, phase: 0, delay: 0
  };
}

function setCharLit(c, lit){
  if (!c) return;
  c.lit = lit;
  if (c.frontMat){
    var pf = c.palFront || [0.64, 0.80, 0.94];
    if (lit){
      c.frontMat.color.setRGB(1.0, 0.985, 0.95);
      c.frontMat.emissive.setRGB(Math.min(1, pf[0] * 0.22 + 0.03), Math.min(1, pf[1] * 0.22 + 0.03), Math.min(1, pf[2] * 0.22 + 0.03));
      c.frontMat.emissiveIntensity = 1.0;
      c.frontMat.metalness = 0.38;
      c.frontMat.roughness = 0.30;
    } else {
      c.frontMat.color.setRGB(0.47, 0.62, 0.76);
      c.frontMat.emissive.setRGB(pf[0] * 0.05, pf[1] * 0.05, pf[2] * 0.05);
      c.frontMat.emissiveIntensity = 0.8;
      c.frontMat.metalness = 0.22;
      c.frontMat.roughness = 0.46;
    }
  }
  if (c.backMat){
    var pb = c.palBack;
    if (lit){
      c.backMat.color.setRGB(Math.min(1, pb[0] * 1.10 + 0.08), Math.min(1, pb[1] * 1.10 + 0.08), Math.min(1, pb[2] * 1.10 + 0.08));
      c.backMat.emissive.setRGB(pb[0] * 0.62, pb[1] * 0.62, pb[2] * 0.62);
      c.backMat.emissiveIntensity = 1.35;
    } else {
      c.backMat.color.setRGB(pb[0] * 0.40, pb[1] * 0.40, pb[2] * 0.40);
      c.backMat.emissive.setRGB(pb[0] * 0.14, pb[1] * 0.14, pb[2] * 0.14);
      c.backMat.emissiveIntensity = 0.9;
    }
  }
  if (c.plateMat){
    var pc = lit ? (c.plateLit || [1.0, 0.965, 0.86]) : (c.plateCold || [0.58, 0.735, 0.86]);
    c.plateMat.color.setRGB(pc[0], pc[1], pc[2]);
  }
  if (c.glowMat) c.glowMat.opacity = lit ? 0.18 : 0.0;
}

/* ---------- 9) 文本排版 ---------- */
function viewMetrics(){
  var fov = IS_PORTRAIT ? FOV_PORT : FOV_LAND;
  var dist = Math.abs(baseZ() - (-D));
  var tan = Math.tan(fov * Math.PI / 360);
  var visH = 2 * tan * dist;
  var visW = visH * ASPECT;
  return {
    dist: dist, visW: visW, visH: visH,
    maxW: Math.min(IS_PORTRAIT ? 9.4 : 12.4, visW * 0.90),
    maxH: 5.3
  };
}

function chooseTextLayout(n, advs, maxW, maxH){
  if (n <= 0) return { rows: 1, cols: 1, cs: 1.0 };
  var best = null;
  var maxRows = Math.min(3, Math.max(1, Math.ceil(n / 4)));
  for (var rows = 1; rows <= maxRows; rows++){
    var cols = Math.ceil(n / rows);
    var maxRow = 0, r, k, start, end, w, cnt;
    for (r = 0; r < rows; r++){
      start = r * cols; end = Math.min(n, start + cols);
      w = 0; cnt = 0;
      for (k = start; k < end; k++){ w += advs[k] / FONT_PX; cnt++; }
      w += 0.10 * Math.max(0, cnt - 1);
      if (w > maxRow) maxRow = w;
    }
    var csW = maxW / Math.max(0.25, maxRow);
    var csH = maxH / (rows * 1.26);
    var cs = Math.min(1.70, csW, csH);
    if (cs < 0.32) continue;
    var rowBoost = rows === 1 ? 1.14 : (rows === 2 ? 1.0 : 0.94);
    var score = cs * rowBoost;
    if (!best || score > best.score) best = { rows: rows, cols: cols, cs: cs, score: score };
  }
  if (!best){
    var rr = Math.min(3, Math.max(1, Math.ceil(n / 12)));
    best = { rows: rr, cols: Math.ceil(n / rr), cs: 0.32, score: 0 };
  }
  return best;
}

function buildLine(room, lineIdx){
  var src = S.lines[lineIdx] || { t: 0, dur: 0, text: "", chars: null };
  var all = Array.from(src.text || "");
  if (all.length > MAX_CHARS) all = all.slice(0, MAX_CHARS);
  var n = all.length;
  var times = charTimesFor(src, n);
  var advs = [], i, gd;
  for (i = 0; i < n; i++){
    if (all[i] === " " || all[i] === "　"){ advs.push(FONT_PX * 0.34); continue; }
    gd = getGlyph(all[i]);
    advs.push((gd && gd.adv) ? gd.adv : FONT_PX * 0.62);
  }
  var vm = viewMetrics();
  var lay = chooseTextLayout(n, advs, vm.maxW, vm.maxH);
  var cs = lay.cs, cols = lay.cols, rows = lay.rows;
  var gap = cs * 0.09;
  var palFront = paletteFor(room.theme).textBack;
  var palBack = paletteFor(room.theme + 1).textBack;

  var root = new THREE.Group();
  root.position.set(0, 0.16, -D);
  root.rotation.y = -0.02;
  room.group.add(root);

  var line = {
    room: room, root: root, idx: lineIdx, chars: [],
    dying: false, deadT: 0, enterT: 0, palBack: palBack
  };

  for (var r = 0; r < rows; r++){
    var start = r * cols;
    if (start >= n) break;
    var end = Math.min(n, start + cols);
    var wsum = 0, widths = [], k;
    for (k = start; k < end; k++){
      var ww0 = advs[k] / FONT_PX * cs;
      widths.push(ww0);
      wsum += ww0;
    }
    wsum += gap * Math.max(0, end - start - 1);
    var x = -wsum * 0.5;
    var y = ((rows - 1) * 0.5 - r) * cs * 1.26;
    for (k = start; k < end; k++){
      var ww = widths[k - start];
      var cxp = x + ww * 0.5;
      x += ww + gap;
      if (all[k] === " " || all[k] === "　") continue;
      var c = makeChar(all[k], cs, palFront, palBack, k, lineIdx);
      if (!c) continue;
      c.time = isFinite(times[k]) ? times[k] : src.t;
      c.phase = hash2(k, 3.7, lineIdx) * 6.283;
      c.tx = cxp;
      c.ty = y;
      c.tz = (hash2(k, 9.1, lineIdx) - 0.5) * 0.06;
      c.ry = (hash2(k, 5.3, lineIdx) - 0.5) * 0.50;
      c.rz = (hash2(k, 11.7, lineIdx) - 0.5) * 0.05;
      c.delay = Math.min(0.55, k * 0.028);
      c.group.position.set(cxp * 0.55, y * 0.6, c.tz - 2.15);
      c.group.rotation.set(0, c.ry + 0.72, c.rz);
      c.group.scale.setScalar(0.42);
      root.add(c.group);
      if (S.t >= c.time - 0.01) setCharLit(c, true);
      else setCharLit(c, false);
      line.chars.push(c);
    }
  }
  return line;
}

function disposeLine(line){
  if (!line) return;
  var root = line.root;
  if (root && root.parent){ try { root.parent.remove(root); } catch(e){} }
  for (var i = 0; i < line.chars.length; i++){
    var c = line.chars[i];
    if (!c) continue;
    try { if (c.frontMat) c.frontMat.dispose(); } catch(e){}
    try { if (c.backMat) c.backMat.dispose(); } catch(e){}
    try { if (c.plateMat) c.plateMat.dispose(); } catch(e){}
    try { if (c.glowMat) c.glowMat.dispose(); } catch(e){}
  }
  line.chars.length = 0;
}

function killLine(line, immediate){
  if (!line) return;
  if (curLine === line) curLine = null;
  if (immediate){ disposeLine(line); return; }
  if (line.dying) return;
  line.dying = true;
  line.deadT = 0;
  dyingLines.push(line);
}

function clearAllLines(){
  if (curLine){ disposeLine(curLine); curLine = null; }
  for (var i = dyingLines.length - 1; i >= 0; i--){ disposeLine(dyingLines[i]); }
  dyingLines.length = 0;
}

/* ---------- 10) 房间 ---------- */
var GLOW_VS = [
  "varying vec2 vUv;",
  "void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
].join("\n");

var GRID_FS = [
  "varying vec3 vW;",
  "uniform float uTime;",
  "uniform vec3 uA; uniform vec3 uB;",
  "void main(){",
  "  float gx = abs(fract(vW.x * 0.34 + 0.5) - 0.5);",
  "  float gz = abs(fract(vW.z * 0.34 - uTime * 0.05 + 0.5) - 0.5);",
  "  float lx = smoothstep(0.468, 0.5, gx);",
  "  float lz = smoothstep(0.468, 0.5, gz);",
  "  float line = max(lx, lz);",
  "  float t = clamp(-vW.z / 18.0, 0.0, 1.2);",
  "  float fade = smoothstep(0.0, 0.22, t) * (0.35 + 0.65 * smoothstep(0.35, 1.0, t));",
  "  vec3 col = mix(uA, uB, smoothstep(-18.0, 3.0, vW.z));",
  "  gl_FragColor = vec4(col * line * (0.26 + 0.5 * fade), line * 0.28 * fade);",
  "}"
].join("\n");

var GRID_VS = [
  "varying vec3 vW;",
  "void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }"
].join("\n");

var MEM_FS = [
  "varying vec2 vUv;",
  "uniform float uTime; uniform float uPulse; uniform float uCross;",
  "uniform vec3 uA; uniform vec3 uB;",
  "void main(){",
  "  vec2 p = vUv * 2.0 - 1.0;",
  "  float edge = smoothstep(1.0, 0.70, max(abs(p.x), abs(p.y)));",
  "  float r = length(p * vec2(0.90, 1.25));",
  "  float rings = 0.5 + 0.5 * sin(r * 17.0 - uTime * 2.6);",
  "  float scan = pow(0.5 + 0.5 * sin(p.y * 36.0 + uTime * 1.8), 6.0);",
  "  vec3 col = mix(uA, uB, 0.5 + 0.5 * sin(p.x * 3.0 + uTime * 0.7));",
  "  float a = (0.032 + uPulse * 0.075 + uCross * 0.22) * edge * (0.42 + rings * 0.58 + scan * 0.30);",
  "  gl_FragColor = vec4(col * a * 1.7, a);",
  "}"
].join("\n");

function addBox(parent, w, h, d, x, y, z, mat){
  var m = new THREE.Mesh(BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function buildRoom(themeIdx){
  var g = new THREE.Group();
  var pal = paletteFor(themeIdx);
  var room = {
    group: g, theme: themeIdx, pal: pal,
    wallMats: [], edgeMats: [], frameMats: [], auraMats: [], auras: [],
    lights: [], lightBase: [], tickA: null, tickB: null, outer: null,
    membraneU: null, gridU: null, pointMat: null, glowMat: null,
    coldGroup: null, warmGroup: null, points: null
  };

  var wallMat = new THREE.MeshStandardMaterial({
    color: 0x081420, emissive: 0x061a2a, emissiveIntensity: 0.85,
    metalness: 0.28, roughness: 0.76
  });
  room.wallMats.push(wallMat);
  var edgeMat = new THREE.MeshBasicMaterial({ color: 0x6fdcff });
  room.edgeMats.push(edgeMat);

  /* 地面网格 */
  var gu = {
    uTime: { value: 0 },
    uA: { value: new THREE.Color(0.36, 0.86, 1.0) },
    uB: { value: new THREE.Color(0.56, 0.46, 1.0) }
  };
  room.gridU = gu;
  var gridMat = new THREE.ShaderMaterial({
    uniforms: gu, vertexShader: GRID_VS, fragmentShader: GRID_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * RW, D), gridMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -RH + 0.03, -D / 2);
  g.add(floor);

  /* 墙、顶、地 */
  var ceiling = addBox(g, 2 * RW, 0.4, D, 0, RH, -D / 2, wallMat);
  var wallL = addBox(g, 0.4, 2 * RH, D, -RW, 0, -D / 2, wallMat);
  var wallR = addBox(g, 0.4, 2 * RH, D, RW, 0, -D / 2, wallMat);

  /* 远端墙：中间留门洞 */
  var topH = RH - AH / 2;
  addBox(g, 2 * RW, topH, 0.5, 0, (AH / 2 + RH) / 2, -D, wallMat);
  addBox(g, 2 * RW, topH, 0.5, 0, -(AH / 2 + RH) / 2, -D, wallMat);
  addBox(g, RW - AW / 2, AH, 0.5, -(AW / 2 + RW) / 2, 0, -D, wallMat);
  addBox(g, RW - AW / 2, AH, 0.5, (AW / 2 + RW) / 2, 0, -D, wallMat);

  /* 门洞金属唇边 */
  addBox(g, AW + 0.5, 0.10, 0.65, 0, AH / 2 + 0.05, -D + 0.30, edgeMat);
  addBox(g, AW + 0.5, 0.10, 0.65, 0, -AH / 2 - 0.05, -D + 0.30, edgeMat);
  addBox(g, 0.10, AH + 0.5, 0.65, -AW / 2 - 0.05, 0, -D + 0.30, edgeMat);
  addBox(g, 0.10, AH + 0.5, 0.65, AW / 2 + 0.05, 0, -D + 0.30, edgeMat);

  /* 隧道肋条 */
  for (var i = 0; i < 8; i++){
    var z = -2.2 - i * 2.05;
    addBox(g, 0.16, 2 * RH * 0.92, 0.16, -RW + 0.42, 0, z, edgeMat);
    addBox(g, 0.16, 2 * RH * 0.92, 0.16, RW - 0.42, 0, z, edgeMat);
    addBox(g, 2 * RW * 0.94, 0.07, 0.12, 0, RH - 0.28, z, edgeMat);
  }
  addBox(g, 0.08, 0.08, D, -RW + 0.28, RH - 0.28, -D / 2, edgeMat);
  addBox(g, 0.08, 0.08, D, RW - 0.28, RH - 0.28, -D / 2, edgeMat);
  addBox(g, 0.08, 0.08, D, -RW + 0.28, -RH + 0.28, -D / 2, edgeMat);
  addBox(g, 0.08, 0.08, D, RW - 0.28, -RH + 0.28, -D / 2, edgeMat);

  /* 门框 */
  var frameCoreMat = new THREE.MeshBasicMaterial({ color: 0xbdf2ff });
  var frameGlowMat = new THREE.MeshBasicMaterial({
    color: 0x59d6ff, transparent: true, opacity: 0.30,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  room.frameMats.push(frameCoreMat, frameGlowMat);
  var fg = new THREE.Group();
  fg.position.z = -D + 0.55;
  g.add(fg);
  function bar(w, h, d, x, y, z, mat){
    var m = new THREE.Mesh(BOX, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    fg.add(m);
    return m;
  }
  var bw = AW + 1.15, bh = AH + 1.15;
  bar(bw, 0.20, 0.42, 0, AH / 2 + 0.16, 0, frameCoreMat);
  bar(bw, 0.20, 0.42, 0, -AH / 2 - 0.16, 0, frameCoreMat);
  bar(0.20, bh, 0.42, -AW / 2 - 0.16, 0, 0, frameCoreMat);
  bar(0.20, bh, 0.42, AW / 2 + 0.16, 0, 0, frameCoreMat);
  bar(bw + 0.55, 0.62, 0.14, 0, AH / 2 + 0.34, -0.13, frameGlowMat);
  bar(bw + 0.55, 0.62, 0.14, 0, -AH / 2 - 0.34, -0.13, frameGlowMat);
  bar(0.62, bh + 0.55, 0.14, -AW / 2 - 0.34, 0, -0.13, frameGlowMat);
  bar(0.62, bh + 0.55, 0.14, AW / 2 + 0.34, 0, -0.13, frameGlowMat);

  /* 第二层旋转框（非欧错位） */
  var outer = new THREE.Group();
  outer.position.z = -D + 0.52;
  g.add(outer);
  room.outer = outer;
  var outerMat = frameGlowMat;
  var ow = AW + 2.1, oh = AH + 2.1;
  (function(){
    var m;
    m = new THREE.Mesh(BOX, outerMat); m.scale.set(ow, 0.07, 0.07); m.position.set(0, oh / 2, 0); outer.add(m);
    m = new THREE.Mesh(BOX, outerMat); m.scale.set(ow, 0.07, 0.07); m.position.set(0, -oh / 2, 0); outer.add(m);
    m = new THREE.Mesh(BOX, outerMat); m.scale.set(0.07, oh, 0.07); m.position.set(-ow / 2, 0, 0); outer.add(m);
    m = new THREE.Mesh(BOX, outerMat); m.scale.set(0.07, oh, 0.07); m.position.set(ow / 2, 0, 0); outer.add(m);
  })();

  /* 角块 */
  var cornerMat = new THREE.MeshBasicMaterial({ color: 0xe9feff });
  room.frameMats.push(cornerMat);
  var corners = [[-1,-1],[1,-1],[-1,1],[1,1]];
  for (var ci = 0; ci < 4; ci++){
    var cm = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), cornerMat);
    cm.position.set(corners[ci][0] * (AW / 2 + 0.16), corners[ci][1] * (AH / 2 + 0.16), 0);
    fg.add(cm);
  }

  /* 门框刻度环（两个反向旋转） */
  var tickMat = new THREE.MeshBasicMaterial({ color: 0x9fe9ff });
  room.frameMats.push(tickMat);
  function buildTicks(){
    var tg = new THREE.Group();
    var tw = AW + 2.7, th = AH + 2.7;
    var count = 34;
    for (var q = 0; q < count; q++){
      var u = q / count;
      var x, y;
      if (u < 0.25){ x = -tw / 2 + u * 4 * tw; y = th / 2; }
      else if (u < 0.5){ x = tw / 2; y = th / 2 - (u - 0.25) * 4 * th; }
      else if (u < 0.75){ x = tw / 2 - (u - 0.5) * 4 * tw; y = -th / 2; }
      else { x = -tw / 2; y = -th / 2 + (u - 0.75) * 4 * th; }
      var m = new THREE.Mesh(BOX, tickMat);
      m.scale.set(0.045, q % 5 === 0 ? 0.42 : 0.20, 0.045);
      m.position.set(x, y, 0);
      tg.add(m);
    }
    tg.position.z = -D + 0.55;
    g.add(tg);
    return tg;
  }
  room.tickA = buildTicks();
  room.tickB = buildTicks();
  room.tickB.scale.setScalar(1.075);

  /* 入口薄膜 */
  var mu = {
    uTime: { value: 0 }, uPulse: { value: 0 }, uCross: { value: 0 },
    uA: { value: new THREE.Color(0.6, 0.9, 1.0) },
    uB: { value: new THREE.Color(1.0, 0.55, 0.25) }
  };
  room.membraneU = mu;
  var memMat = new THREE.ShaderMaterial({
    uniforms: mu, vertexShader: GLOW_VS, fragmentShader: MEM_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  var membrane = new THREE.Mesh(new THREE.PlaneGeometry(AW, AH), memMat);
  membrane.position.z = -D + 0.07;
  g.add(membrane);

  /* 门内扫描线：在字的后方，被字的实体真实遮挡 */
  var scanMat = new THREE.MeshBasicMaterial({
    color: 0x9fe9ff, transparent: true, opacity: 0.12,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  room.scanMat = scanMat;
  addBox(g, AW * 0.94, 0.016, 0.016, 0, -2.1, -D + 0.11, scanMat);
  addBox(g, AW * 0.94, 0.016, 0.016, 0, 2.1, -D + 0.11, scanMat);
  addBox(g, 0.016, AH * 0.9, 0.016, 0, 0, -D + 0.11, scanMat);

  /* 远端辉光（落在下一间房的入口处） */
  var glowMat = new THREE.MeshBasicMaterial({
    map: glowTex, color: 0xffa040, transparent: true, opacity: 0.17,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  room.glowMat = glowMat;
  var glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(28, 18), glowMat);
  glowPlane.position.set(0, 0.2, -D - 4.2);
  g.add(glowPlane);

  /* 冷世界几何 */
  var coldGroup = new THREE.Group();
  g.add(coldGroup);
  room.coldGroup = coldGroup;
  var shardMat = new THREE.MeshStandardMaterial({
    color: 0x2c526b, metalness: 0.72, roughness: 0.28,
    emissive: 0x0b5d78, emissiveIntensity: 1.0
  });
  var shardGeo = new THREE.OctahedronGeometry(0.55, 0);
  var shards = new THREE.InstancedMesh(shardGeo, shardMat, 30);
  shards.frustumCulled = false;
  for (var si = 0; si < 30; si++){
    var side = si % 2 === 0 ? -1 : 1;
    var sx = side * (6.8 + hash2(si, 1, 614) * 2.6);
    var sy = (hash2(si, 2, 614) * 2 - 1) * 5.2;
    var sz = -7.5 - hash2(si, 3, 614) * 9.0;
    var ss = 0.45 + hash2(si, 4, 614) * 1.35;
    tmpObj.position.set(sx, sy, sz);
    tmpObj.rotation.set(hash2(si,5,614) * 3.14, hash2(si,6,614) * 3.14, hash2(si,7,614) * 3.14);
    tmpObj.scale.set(ss * (0.5 + hash2(si,8,614)), ss, ss * 0.4);
    tmpObj.updateMatrix();
    shards.setMatrixAt(si, tmpObj.matrix);
  }
  coldGroup.add(shards);

  var wireMat = new THREE.LineBasicMaterial({ color: 0x4fd8ff, transparent: true, opacity: 0.34 });
  for (var wi = 0; wi < 3; wi++){
    var rad = 1.6 + wi * 0.4;
    var wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(rad, 0)), wireMat);
    wire.position.set((wi % 2 === 0 ? -1 : 1) * (8.6 + wi * 0.8), (wi - 1) * 3.6, -10.0 - wi * 3.0);
    wire.rotation.set(wi * 0.7, wi * 1.1, 0.2);
    coldGroup.add(wire);
  }
  var pillarMat = new THREE.MeshBasicMaterial({ color: 0x6fe8ff });
  for (var pi = 0; pi < 8; pi++){
    var px = (pi % 2 === 0 ? -1 : 1) * (7.4 + hash2(pi, 11, 614) * 2.2);
    addBox(coldGroup, 0.055, 7.4 + hash2(pi,12,614) * 2.2, 0.055, px, 0, -8.0 - pi * 1.15, pillarMat);
  }
  var stairMatC = new THREE.MeshBasicMaterial({ color: 0x8fe4ff, transparent: true, opacity: 0.55 });
  for (var st = 0; st < 7; st++){
    addBox(coldGroup, 1.7, 0.10, 0.62, 7.0 + st * 0.26, -4.2 + st * 1.2, -9.0 - st * 0.85, stairMatC);
  }

  /* 暖世界几何 */
  var warmGroup = new THREE.Group();
  g.add(warmGroup);
  room.warmGroup = warmGroup;
  var ringGeoW = new THREE.TorusGeometry(1, 0.038, 6, 70);
  var warmRingMat = new THREE.MeshBasicMaterial({
    color: 0xffa63c, transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  for (var ri = 0; ri < 5; ri++){
    var ring = new THREE.Mesh(ringGeoW, warmRingMat);
    var rr = 1.5 + hash2(ri, 21, 614) * 1.1;
    ring.scale.setScalar(rr);
    ring.position.set((ri % 2 === 0 ? -1 : 1) * (8.8 + hash2(ri,22,614) * 1.6), (hash2(ri,23,614) * 2 - 1) * 4.6, -8.5 - ri * 1.9);
    ring.rotation.set(hash2(ri,24,614) * 3.1, hash2(ri,25,614) * 3.1, hash2(ri,26,614) * 3.1);
    warmGroup.add(ring);
  }
  var orbMat = new THREE.MeshStandardMaterial({
    color: 0xffc27a, metalness: 0.5, roughness: 0.28,
    emissive: 0xff6a1e, emissiveIntensity: 1.15
  });
  var orbGeo = new THREE.IcosahedronGeometry(0.50, 1);
  var orbs = new THREE.InstancedMesh(orbGeo, orbMat, 26);
  orbs.frustumCulled = false;
  for (var oi = 0; oi < 26; oi++){
    var os = 0.42 + hash2(oi, 31, 614) * 1.1;
    tmpObj.position.set(
      (oi % 2 === 0 ? -1 : 1) * (6.8 + hash2(oi,32,614) * 2.8),
      (hash2(oi,33,614) * 2 - 1) * 5.0,
      -7.0 - hash2(oi,34,614) * 9.0
    );
    tmpObj.rotation.set(0, hash2(oi,35,614) * 6.28, 0);
    tmpObj.scale.setScalar(os);
    tmpObj.updateMatrix();
    orbs.setMatrixAt(oi, tmpObj.matrix);
  }
  warmGroup.add(orbs);
  var knotMat = new THREE.MeshBasicMaterial({
    color: 0xff4f9a, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  for (var ki = 0; ki < 2; ki++){
    var knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1.35, 0.038, 90, 8), knotMat);
    knot.position.set((ki === 0 ? -1 : 1) * 9.2, (ki === 0 ? 2.8 : -2.8), -11.0 - ki * 3.0);
    knot.rotation.set(0.8 + ki, 0.5, 0.2);
    warmGroup.add(knot);
  }
  var stairMatW = new THREE.MeshBasicMaterial({ color: 0xffc06a, transparent: true, opacity: 0.62 });
  for (var sw = 0; sw < 7; sw++){
    addBox(warmGroup, 1.7, 0.10, 0.62, -7.0 - sw * 0.26, -4.2 + sw * 1.2, -9.0 - sw * 0.85, stairMatW);
  }
  var slabMatW = new THREE.MeshStandardMaterial({
    color: 0xffb15a, metalness: 0.68, roughness: 0.30,
    emissive: 0x8a2a04, emissiveIntensity: 0.9
  });
  for (var sl = 0; sl < 10; sl++){
    var slab = addBox(warmGroup, 0.08 + hash2(sl,41,614) * 0.9, 0.08, 1.2 + hash2(sl,42,614) * 1.4,
      (sl % 2 === 0 ? -1 : 1) * (7.2 + hash2(sl,43,614) * 2.6),
      (hash2(sl,44,614) * 2 - 1) * 5.0, -8.0 - hash2(sl,45,614) * 8.5, slabMatW);
    slab.rotation.set(hash2(sl,46,614) * 1.2, hash2(sl,47,614) * 3.1, hash2(sl,48,614) * 0.8);
  }

  /* 尘埃 */
  var pcount = 260;
  var pos = new Float32Array(pcount * 3);
  for (var di = 0; di < pcount; di++){
    pos[di * 3] = (hash2(di, 51, 614) * 2 - 1) * 8.8;
    pos[di * 3 + 1] = (hash2(di, 52, 614) * 2 - 1) * 6.4;
    pos[di * 3 + 2] = -1.5 - hash2(di, 53, 614) * 15.5;
  }
  var pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  var pmat = new THREE.PointsMaterial({
    size: 0.085, map: glowTex, color: 0x7fe0ff, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
  });
  room.pointMat = pmat;
  var points = new THREE.Points(pgeo, pmat);
  g.add(points);
  room.points = points;

  /* 灯光（4 盏，颜色随主题变） */
  var lp = [[-8.5, 5.5, -5.5], [8.5, -4.5, -11.5], [0, 2.0, -14.0], [0, -3.0, -4.5]];
  for (var li = 0; li < 4; li++){
    var pl = new THREE.PointLight(0xffffff, 14, 34, 1.7);
    pl.position.set(lp[li][0], lp[li][1], lp[li][2]);
    g.add(pl);
    room.lights.push(pl);
  }
  room.lightBase = [14, 12, 14, 10];

  /* 门框光晕 sprite */
  var auraPos = [
    [0, AH / 2 + 0.4, 0], [0, -AH / 2 - 0.4, 0],
    [-AW / 2 - 0.4, 0, 0], [AW / 2 + 0.4, 0, 0],
    [-AW / 2, AH / 2, 0], [AW / 2, -AH / 2, 0]
  ];
  for (var ai = 0; ai < auraPos.length; ai++){
    var am = new THREE.SpriteMaterial({
      map: glowTex, color: 0x6fe4ff, transparent: true, opacity: 0.30,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    var as = new THREE.Sprite(am);
    as.position.set(auraPos[ai][0], auraPos[ai][1], -D + 0.55);
    var baseScale = (ai < 4 ? 5.0 : 3.4);
    as.scale.setScalar(baseScale);
    g.add(as);
    room.auraMats.push(am);
    room.auras.push({ sprite: as, base: baseScale, mat: am });
  }

  scene.add(g);
  g.position.z = -themeIdx * D;
  applyTheme(room, themeIdx);
  rooms.push(room);
  return room;
}

function applyTheme(room, themeIdx){
  if (!room) return;
  var pal = paletteFor(themeIdx);
  room.theme = themeIdx;
  room.pal = pal;
  for (var i = 0; i < room.wallMats.length; i++){
    room.wallMats[i].color.setRGB(pal.wall[0], pal.wall[1], pal.wall[2]);
    room.wallMats[i].emissive.setRGB(pal.wallE[0], pal.wallE[1], pal.wallE[2]);
  }
  for (i = 0; i < room.edgeMats.length; i++){
    room.edgeMats[i].color.setRGB(pal.a[0] * 0.92, pal.a[1] * 0.92, pal.a[2] * 0.92);
  }
  if (room.gridU){
    room.gridU.uA.value.setRGB(pal.a[0], pal.a[1], pal.a[2]);
    room.gridU.uB.value.setRGB(pal.b[0], pal.b[1], pal.b[2]);
  }
  if (room.membraneU){
    room.membraneU.uA.value.setRGB(pal.a[0], pal.a[1], pal.a[2]);
    room.membraneU.uB.value.setRGB(pal.b[0], pal.b[1], pal.b[2]);
  }
  if (room.scanMat) room.scanMat.color.setRGB(pal.a[0], pal.a[1], pal.a[2]);
  if (room.frameMats.length >= 2){
    room.frameMats[0].color.setRGB(pal.core[0], pal.core[1], pal.core[2]);
    room.frameMats[1].color.setRGB(pal.a[0], pal.a[1], pal.a[2]);
    room.frameMats[1].opacity = 0.30;
  }
  if (room.frameMats.length >= 4){
    room.frameMats[2].color.setRGB(pal.core[0], pal.core[1], pal.core[2]);
    room.frameMats[3].color.setRGB(pal.b[0], pal.b[1], pal.b[2]);
  }
  for (i = 0; i < room.auraMats.length; i++){
    room.auraMats[i].color.setRGB(pal.a[0], pal.a[1], pal.a[2]);
  }
  if (room.glowMat) room.glowMat.color.setRGB(pal.a[0], pal.a[1], pal.a[2]);
  if (room.pointMat) room.pointMat.color.setRGB(pal.a[0] * 0.8 + 0.2, pal.a[1] * 0.8 + 0.2, pal.a[2] * 0.8 + 0.2);
  if (room.lights.length >= 4){
    room.lights[0].color.setRGB(pal.a[0], pal.a[1], pal.a[2]);
    room.lights[1].color.setRGB(pal.b[0], pal.b[1], pal.b[2]);
    room.lights[2].color.setRGB(pal.a[0] * 0.75 + 0.25, pal.a[1] * 0.75 + 0.25, pal.a[2] * 0.75 + 0.25);
    room.lights[3].color.setRGB(pal.b[0] * 0.7 + 0.3, pal.b[1] * 0.7 + 0.3, pal.b[2] * 0.7 + 0.3);
    for (i = 0; i < 4; i++) room.lights[i].intensity = room.lightBase[i];
  }
  if (room.coldGroup) room.coldGroup.visible = !pal.warm;
  if (room.warmGroup) room.warmGroup.visible = pal.warm;
  if (room === rooms[curRoom]) updateFogTarget();
}

function updateFogTarget(){
  var r = rooms[curRoom];
  if (r && r.pal) fogTarget = r.pal.fog.slice();
}

/* ---------- 11) 特效池 ---------- */
function buildFX(){
  var geo = new THREE.TorusGeometry(1, 0.030, 6, 56);
  for (var i = 0; i < 24; i++){
    var mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    var m = new THREE.Mesh(geo, mat);
    m.visible = false;
    scene.add(m);
    ringPool.push({ mesh: m, mat: mat, life: 0, maxLife: 1, s0: 0.2, s1: 2, spin: 0, vz: 0 });
  }
}

function spawnRing(x, y, z, size, colorArr, life){
  if (!ringPool.length) return;
  var r = ringPool[ringIdx++ % ringPool.length];
  r.mesh.visible = true;
  r.mesh.position.set(x, y, z);
  r.mesh.rotation.set(
    (hash2(ringIdx, 1, animT) - 0.5) * 0.8,
    (hash2(ringIdx, 2, animT) - 0.5) * 0.8,
    hash2(ringIdx, 3, animT) * 6.28
  );
  r.mesh.scale.setScalar(size * 0.13);
  r.mat.color.setRGB(colorArr[0], colorArr[1], colorArr[2]);
  r.mat.opacity = 0.75;
  r.life = 0;
  r.maxLife = life || 0.9;
  r.s0 = size * 0.13;
  r.s1 = size;
  r.spin = (hash2(ringIdx, 4, animT) - 0.5) * 2.6;
  r.vz = (hash2(ringIdx, 5, animT) - 0.5) * 0.5;
}

function updateFX(dt){
  for (var i = 0; i < ringPool.length; i++){
    var r = ringPool[i];
    if (!r.mesh.visible) continue;
    r.life += dt;
    var p = clamp01(r.life / Math.max(0.01, r.maxLife));
    if (p >= 1){ r.mesh.visible = false; r.mat.opacity = 0; continue; }
    var e = easeOutQuint(p);
    r.mesh.scale.setScalar(lerpN(r.s0, r.s1, e));
    r.mat.opacity = Math.pow(1 - p, 2) * 0.75;
    r.mesh.rotation.z += r.spin * dt;
    r.mesh.position.z += r.vz * dt;
  }
}

function charWorldPos(c, line){
  var rz = (line && line.room && line.room.group) ? line.room.group.position.z : 0;
  return { x: c.tx, y: c.ty + 0.16, z: rz - D + c.tz };
}

/* ---------- 12) 镜头 / 传送 ---------- */
function startShot(){
  shot.active = true;
  shot.t = 0;
  shot.dur = RM ? 1.30 : 1.12;
  shot.fromZ = cam.z;
  shot.toZ = -D - 5.0;
  shot.crossed = false;
}

function triggerCross(){
  crossAmt = RM ? 0.55 : 1.0;
  flashAmt = RM ? 0.55 : 1.0;
  camKick = RM ? 0.35 : 1.0;
  var r = rooms[curRoom];
  if (!r) return;
  var z = r.group.position.z - D + 0.05;
  var pal = r.pal || paletteFor(r.theme);
  var n = RM ? 2 : 7;
  for (var i = 0; i < n; i++){
    var col = i % 2 === 0 ? pal.a : pal.b;
    spawnRing((hash2(i, 61, animT) - 0.5) * 6.5, (hash2(i, 62, animT) - 0.5) * 3.4, z,
      2.4 + hash2(i, 63, animT) * 3.6, col, 0.9 + hash2(i, 64, animT) * 0.5);
  }
}

function finishShot(){
  if (!shot.active) return;
  shot.active = false;
  var i;
  for (i = 0; i < rooms.length; i++) rooms[i].group.position.z += D;
  cam.z = baseZ();
  curRoom = (curRoom + 1) % rooms.length;
  var behind = (curRoom + rooms.length - 1) % rooms.length;
  var br = rooms[behind];
  br.group.visible = false;
  br.group.position.z = -2 * D;
  applyTheme(br, themeCounter++);
  br.group.visible = true;
  if (curLine) curLine.room = rooms[curRoom];
  for (i = dyingLines.length - 1; i >= 0; i--){ disposeLine(dyingLines[i]); dyingLines.splice(i, 1); }
  flashAmt = Math.max(flashAmt, 0.6);
  crossAmt = Math.max(crossAmt, 0.45);
  updateFogTarget();
}

function updateShot(dt){
  if (!shot.active) return;
  shot.t += dt;
  var p = clamp01(shot.t / shot.dur);
  var e = easeInOutCubic(p);
  cam.z = lerpN(shot.fromZ, shot.toZ, e);
  if (!shot.crossed && cam.z <= -D){
    shot.crossed = true;
    triggerCross();
  }
  if (shot.t >= shot.dur) finishShot();
}

function updateCamera(dt){
  var r = rooms[curRoom];
  var pal = r ? r.pal : paletteFor(0);
  var focus = shot.active ? 0.18 : 1.0;
  var hh = (RM ? 0.32 : 1.0) * focus;
  var shake = (window.__liziShake === false) ? 0 : camKick * 0.16 * (RM ? 0.35 : 1.0);
  cam.x = noise1(animT * 0.31 + 4.1) * 0.22 * hh + Math.sin(animT * 0.23 + 1.7) * 0.07 * hh;
  cam.y = BASE_Y + noise1(animT * 0.27 + 9.3) * 0.15 * hh + Math.sin(animT * 0.41) * 0.04 * hh;
  if (shot.active){
    cam.x *= 0.35;
    cam.y = lerpN(cam.y, BASE_Y, 0.55);
  }
  cam.x += (Math.random() - 0.5) * shake * 0.4;
  cam.y += (Math.random() - 0.5) * shake * 0.4;
  cam.roll = (noise1(animT * 0.22 + 2.3) * 0.012 + (RM ? 0 : Math.sin(animT * 0.5) * 0.004)) * focus;

  camera.position.set(cam.x, cam.y, cam.z);
  var lx = cam.x * 0.40 + noise1(animT * 0.25 + 7.7) * 0.05 * focus;
  var ly = BASE_Y + 0.02 + noise1(animT * 0.29 + 3.1) * 0.04 * focus;
  camera.lookAt(lx, ly, cam.z - 13.0);
  camera.rotation.z += cam.roll + camKick * (RM ? 0.02 : 0.06) * Math.sin(animT * 23.0);

  if (keyCam) keyCam.position.set(cam.x, cam.y + 0.6, cam.z + 1.0);
  camKick *= Math.pow(0.02, dt);
}

/* ---------- 13) 行与字更新 ---------- */
function updateLine(line, dt){
  if (!line || line.dying) return;
  line.enterT += dt;
  var chars = line.chars;
  var jitter = (0.008 + liveBass * 0.018 + beatPulse * 0.016) * (RM ? 0.28 : 1.0);
  for (var i = 0; i < chars.length; i++){
    var c = chars[i];
    if (!c || !c.group) continue;
    var p = clamp01((line.enterT - c.delay) / 0.98);
    var e = easeOutQuint(p);
    var jx = noise1(animT * 0.85 + c.phase) * jitter * 0.55;
    var jy = noise1(animT * 1.05 + c.phase * 1.4) * jitter;
    var jz = noise1(animT * 0.72 + c.phase * 0.7) * jitter * 0.8;
    var ex = c.tx + (1 - e) * (c.tx * -0.45);
    var ey = c.ty + (1 - e) * 0.18;
    var ez = c.tz - (1 - e) * 2.15;
    c.group.position.set(ex + jx * e, ey + jy * e, ez + jz * e);
    c.group.rotation.y = c.ry + (1 - e) * 0.72 + Math.sin(animT * 0.4 + c.phase) * 0.012;
    c.group.rotation.z = c.rz + (1 - e) * 0.16;
    c.group.scale.setScalar(0.42 + 0.58 * e);

    var on = S.t >= c.time - 0.01;
    if (on !== c.lit){
      setCharLit(c, on);
      if (on){
        c.flash = 1;
        if (!RM && (i % 2 === 0)){
          var wp = charWorldPos(c, line);
          spawnRing(wp.x, wp.y, wp.z + 0.35, c.cs * 1.7, c.palBack, 0.75);
        }
      }
    }
    if (c.flash > 0.005){
      c.flash *= Math.pow(0.006, dt);
      if (c.glowMat) c.glowMat.opacity = (c.lit ? 0.16 : 0) + c.flash * 0.55;
      if (c.frontMat) c.frontMat.emissiveIntensity = 1.0 + c.flash * 1.4;
      if (c.backMat) c.backMat.emissiveIntensity = 1.0 + c.flash * 2.0;
    } else if (c.flash !== 0){
      c.flash = 0;
      if (c.glowMat) c.glowMat.opacity = c.lit ? 0.16 : 0;
      if (c.frontMat) c.frontMat.emissiveIntensity = 1.0;
      if (c.backMat) c.backMat.emissiveIntensity = c.lit ? 1.35 : 0.9;
    }
  }
  line.enterT = Math.min(line.enterT, 8);
}

function updateDying(dt){
  for (var d = dyingLines.length - 1; d >= 0; d--){
    var line = dyingLines[d];
    line.deadT += dt;
    var p = clamp01(line.deadT / 0.76);
    if (p >= 1){
      disposeLine(line);
      dyingLines.splice(d, 1);
      continue;
    }
    var e = p * p;
    for (var i = 0; i < line.chars.length; i++){
      var c = line.chars[i];
      if (!c || !c.group) continue;
      c.group.position.x = lerpN(c.group.position.x, 0, Math.min(1, e * 1.53));
      c.group.position.y = lerpN(c.group.position.y, 0.02, Math.min(1, e * 1.53));
      c.group.position.z = c.tz - e * 2.6;
      c.group.rotation.y = c.ry + e * 2.8;
      c.group.rotation.z = c.rz + e * 1.4;
      var sc = Math.max(0.02, 1 - e * 1.15);
      c.group.scale.setScalar(sc * (0.42 + 0.58));
    }
  }
}

/* ---------- 14) 房间动画 ---------- */
function updateRooms(dt){
  var pulse = beatPulse;
  var bass = liveBass;
  for (var i = 0; i < rooms.length; i++){
    var r = rooms[i];
    var pal = r.pal || paletteFor(r.theme);
    if (r.coldGroup){
      r.coldGroup.rotation.z = Math.sin(animT * 0.07 + i) * 0.06;
      r.coldGroup.rotation.y = Math.sin(animT * 0.052 + i * 1.3) * 0.05;
    }
    if (r.warmGroup){
      r.warmGroup.rotation.z = Math.sin(animT * 0.06 + i * 1.7) * 0.06;
      r.warmGroup.rotation.y = Math.sin(animT * 0.047 + i) * 0.05;
    }
    if (r.outer) r.outer.rotation.z = Math.sin(animT * 0.33 + i) * 0.028;
    if (r.tickA) r.tickA.rotation.z = Math.sin(animT * (0.30 + bass * 0.16) + i) * 0.13;
    if (r.tickB) r.tickB.rotation.z = -Math.sin(animT * (0.24 + liveTreble * 0.14) + i * 1.7) * 0.10;
    if (r.points) {
      r.points.rotation.z += dt * 0.006;
      r.points.position.y = Math.sin(animT * 0.22 + i) * 0.18;
    }
    if (r.gridU) r.gridU.uTime.value = animT;
    if (r.membraneU){
      r.membraneU.uTime.value = animT;
      r.membraneU.uPulse.value = pulse * 0.8 + bass * 0.4;
      r.membraneU.uCross.value = (i === curRoom) ? crossAmt : 0;
    }
    if (r.scanMat) r.scanMat.opacity = 0.09 + pulse * 0.12 + bass * 0.06;
    if (r.frameMats.length >= 2){
      r.frameMats[1].opacity = 0.24 + pulse * 0.22 + bass * 0.08;
    }
    for (var a = 0; a < r.auras.length; a++){
      var au = r.auras[a];
      au.mat.opacity = 0.20 + pulse * 0.26 + bass * 0.10;
      au.sprite.scale.setScalar(au.base * (1 + pulse * 0.16 + bass * 0.08));
    }
    if (r.glowMat) r.glowMat.opacity = 0.14 + bass * 0.10 + pulse * 0.05;
    if (r.pointMat) r.pointMat.opacity = 0.36 + liveTreble * 0.26;
    for (var li = 0; li < r.lights.length; li++){
      r.lights[li].intensity = r.lightBase[li] * (0.86 + bass * 0.30 + pulse * 0.16);
    }
  }
}

/* ---------- 15) 后期 / 渲染 ---------- */
var COMP_VS = [
  "varying vec2 vUv;",
  "void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"
].join("\n");

var COMP_FS = [
  "precision highp float;",
  "varying vec2 vUv;",
  "uniform sampler2D uTex;",
  "uniform vec2 uRes;",
  "uniform float uTime; uniform float uCross; uniform float uFlash;",
  "uniform float uBass; uniform float uBeat;",
  "uniform vec3 uCold; uniform vec3 uWarm;",
  "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
  "void main(){",
  "  vec2 c = vUv - 0.5;",
  "  float r = length(c);",
  "  vec2 uv = c;",
  "  float rip = sin(r * 24.0 - uTime * 14.0);",
  "  uv *= 1.0 - (uCross * 0.10 + uBass * 0.004) * rip * smoothstep(0.0, 0.65, r);",
  "  uv *= 1.0 + uCross * 0.045 * smoothstep(0.12, 0.70, r);",
  "  uv += 0.5;",
  "  vec2 dir = normalize(c + vec2(0.0001));",
  "  float ca = (0.0011 + uCross * 0.012 + uFlash * 0.003) * (0.25 + r);",
  "  vec3 col;",
  "  col.r = texture2D(uTex, uv + dir * ca).r;",
  "  col.g = texture2D(uTex, uv).g;",
  "  col.b = texture2D(uTex, uv - dir * ca).b;",
  "  vec3 bl = vec3(0.0);",
  "  float rad = 2.6 / max(1.0, uRes.y);",
  "  for (int i = 0; i < 8; i++){",
  "    float a = float(i) * 0.785398;",
  "    vec2 o = vec2(cos(a), sin(a)) * rad * (1.0 + uBeat * 0.7);",
  "    vec3 s1 = texture2D(uTex, uv + o).rgb;",
  "    vec3 s2 = texture2D(uTex, uv + o * 2.4).rgb;",
  "    bl += max(vec3(0.0), s1 - vec3(0.42)) + max(vec3(0.0), s2 - vec3(0.55)) * 0.55;",
  "  }",
  "  bl /= 8.0;",
  "  col += bl * (0.55 + uBass * 0.55);",
  "  float ang = atan(c.y, c.x);",
  "  float band = pow(0.5 + 0.5 * sin(ang * 9.0 + uTime * 5.0 + r * 7.0), 3.0);",
  "  float ring = smoothstep(0.15, 0.38, r) * (1.0 - smoothstep(0.50, 0.84, r));",
  "  vec3 arc = mix(uCold, uWarm, 0.5 + 0.5 * sin(ang * 3.0 - uTime * 2.0));",
  "  col += arc * uCross * band * ring * 1.25;",
  "  col += mix(uWarm, vec3(0.68, 0.52, 1.0), 0.35) * uFlash * (0.04 + 0.55 * smoothstep(0.95, 0.0, r));",
  "  float vig = 1.0 - smoothstep(0.28, 0.86, r) * 0.58;",
  "  col *= vig;",
  "  col *= 0.975 + 0.025 * sin(vUv.y * uRes.y * 1.55);",
  "  col += (hash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.022;",
  "  col = max(col, vec3(0.0));",
  "  gl_FragColor = vec4(col, 1.0);",
  "}"
].join("\n");

function buildPost(){
  var w = Math.max(1, Math.round(W * DPR));
  var h = Math.max(1, Math.round(H * DPR));
  var rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false
  });
  var u = {
    uTex: { value: rt.texture },
    uRes: { value: new THREE.Vector2(w, h) },
    uTime: { value: 0 },
    uCross: { value: 0 },
    uFlash: { value: 0 },
    uBass: { value: 0 },
    uBeat: { value: 0 },
    uCold: { value: new THREE.Color(0.36, 0.86, 1.0) },
    uWarm: { value: new THREE.Color(1.0, 0.62, 0.24) }
  };
  var mat = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: COMP_VS, fragmentShader: COMP_FS,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide
  });
  var ps = new THREE.Scene();
  var pc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  ps.add(quad);
  post = { scene: ps, cam: pc, mat: mat, uniforms: u, rt: rt, w: w, h: h };
}

function updatePost(dt){
  crossAmt *= Math.pow(0.008, dt);
  flashAmt *= Math.pow(0.002, dt);
  beatPulse *= Math.pow(0.025, dt);
  if (liveBass > 0.55 && !RM) beatPulse = Math.max(beatPulse, liveBass * 0.22);

  var curTheme = rooms[curRoom] ? rooms[curRoom].theme : 0;
  var curPal = paletteFor(curTheme);
  var nextPal = paletteFor(curTheme + 1);
  if (post){
    post.uniforms.uTime.value = animT;
    var prox = clamp01(1 - Math.abs(cam.z + D) / 3.8) * 0.40;
    post.uniforms.uCross.value = Math.min(1, crossAmt + prox * (shot.active ? 1 : 0.4));
    post.uniforms.uFlash.value = flashAmt;
    post.uniforms.uBass.value = liveBass;
    post.uniforms.uBeat.value = beatPulse;
    post.uniforms.uCold.value.setRGB(curPal.a[0], curPal.a[1], curPal.a[2]);
    post.uniforms.uWarm.value.setRGB(nextPal.a[0], nextPal.a[1], nextPal.a[2]);
  }

  /* 雾色平滑过渡到当前房间 */
  for (var i = 0; i < 3; i++){
    fogCur[i] += (fogTarget[i] - fogCur[i]) * Math.min(1, dt * 2.4);
  }
  if (scene && scene.fog){
    scene.fog.color.setRGB(fogCur[0], fogCur[1], fogCur[2]);
  }
  if (fogCol){ fogCol.setRGB(fogCur[0], fogCur[1], fogCur[2]); }
}

function renderScene(){
  if (!renderer || !scene || !camera || !post) return;
  renderer.setRenderTarget(post.rt);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.render(post.scene, post.cam);
}

/* ---------- 16) HUD ---------- */
function setEmpty(on){
  if (!emptyEl) return;
  emptyEl.className = on ? "on" : "";
}

function setSongText(){
  if (!wmEl) return;
  if (songName) wmEl.textContent = "LIZI · " + songName + (songArtists ? " — " + songArtists : "");
  else wmEl.textContent = "LIZI · 非欧传送门";
}

function updateHUD(force){
  var now = animT;
  if (!force && now - lastHudT < 0.08) return;
  lastHudT = now;

  var t = Math.max(0, isFinite(S.t) ? S.t : 0);
  var mm = Math.floor(t / 60);
  var ss = Math.floor(t) % 60;
  var ff = Math.floor((t - Math.floor(t)) * 30) % 30;
  if (tcEl) tcEl.textContent = pad2(mm) + ":" + pad2(ss) + ":" + pad2(ff);

  if (progFillEl){
    if (duration > 0) progFillEl.style.transform = "scaleX(" + clamp01(t / duration).toFixed(4) + ")";
    else progFillEl.style.transform = "scaleX(0)";
  }
  if (blEl){
    var r = rooms[curRoom];
    var warm = r && r.pal ? r.pal.warm : false;
    blEl.textContent = "614 · NON-EUCLIDEAN PORTAL · " + (warm ? "GOLD SIDE" : "COLD SIDE");
  }
  if (acTxtEl){
    var rr = rooms[curRoom];
    var warm2 = rr && rr.pal ? rr.pal.warm : false;
    acTxtEl.textContent = "PORTAL " + pad2((curRoom + 1)) + " · " + (warm2 ? "GOLD" : "COLD") +
      " · " + (liveBpm > 0 ? Math.round(liveBpm) + " BPM" : "∞");
  }
  if (acDotEl){
    var r2 = Math.round(accent.r), g2 = Math.round(accent.g), b2 = Math.round(accent.b);
    acDotEl.style.background = "rgb(" + r2 + "," + g2 + "," + b2 + ")";
    acDotEl.style.boxShadow = "0 0 10px rgba(" + r2 + "," + g2 + "," + b2 + ",.9)";
  }
}

/* ---------- 17) init / 行调度 ---------- */
function lineSignature(){
  var out = [], i, q;
  for (i = 0; i < S.lines.length; i++){
    var l = S.lines[i];
    var cs = "";
    if (l.chars){
      for (q = 0; q < l.chars.length; q++){
        var c = l.chars[q];
        cs += (c && isFinite(Number(c.t))) ? (Math.round(Number(c.t) * 100) / 100) : "-";
        cs += (c && c.c != null) ? String(c.c) : "";
        cs += ",";
      }
    }
    out.push((Math.round(l.t * 1000) / 1000) + "|" + (Math.round((l.dur || 0) * 1000) / 1000) + "|" + (l.text || "") + "|" + cs);
  }
  return songId + "~" + out.join("~");
}

function resetWorld(){
  clearAllLines();
  shot.active = false;
  shot.crossed = false;
  cam.z = baseZ();
  for (var i = 0; i < rooms.length; i++){
    rooms[i].group.visible = true;
    rooms[i].group.position.z = -i * D;
    applyTheme(rooms[i], i);
  }
  curRoom = 0;
  themeCounter = 3;
  updateFogTarget();
  fogCur = fogTarget.slice();
}

function applyInit(){
  if (!glReady){ pendingInit = true; return; }
  var sig = lineSignature();
  var changed = (sig !== lastSig);
  lastSig = sig;

  for (var i = 0; i < rooms.length; i++) applyTheme(rooms[i], rooms[i].theme);
  setSongText();

  if (S.lines.length === 0){
    clearAllLines();
    shot.active = false;
    S.idx = -1;
    setEmpty(true);
    updateHUD(1);
    return;
  }
  setEmpty(false);

  if (changed || !curLine){
    resetWorld();
    var want = idxAt(S.t);
    S.idx = want;
    if (want >= 0){
      curLine = buildLine(rooms[curRoom], want);
    }
  }
  updateHUD(1);
}

function handleWant(want){
  if (!gotInit) return;
  if (S.lines.length === 0){
    if (curLine){ killLine(curLine, true); curLine = null; }
    S.idx = -1;
    return;
  }
  if (want === S.idx) return;
  if (want < 0){
    if (curLine){ killLine(curLine, true); curLine = null; }
    if (shot.active) finishShot();
    S.idx = -1;
    return;
  }
  if (!curLine){
    S.idx = want;
    curLine = buildLine(rooms[curRoom], want);
    return;
  }
  if (shot.active) finishShot();
  S.idx = want;
  var next = rooms[(curRoom + 1) % rooms.length];
  killLine(curLine);
  curLine = null;
  curLine = buildLine(next, want);
  startShot();
}

/* ---------- 18) 主循环 ---------- */
function frame(now){
  var js0 = nowMs();
  try {
    var dt = (now - lastNow) / 1000;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.06) dt = 0.06;
    lastNow = now;
    animT += dt * (S.playing ? 1.0 : 0.32) * (RM ? 0.66 : 1.0);

    var want = idxAt(S.t);
    if (glReady){
      handleWant(want);
      updateShot(dt);
      updateCamera(dt);
      if (curLine) updateLine(curLine, dt);
      updateDying(dt);
      updateRooms(dt);
      updateFX(dt);
      updatePost(dt);
      renderScene();
    } else {
      S.idx = want;
    }

    updateHUD(0);
    S.frames++;
  } catch(e){
    reportErr(e);
  }
  S.js = nowMs() - js0;
  requestAnimationFrame(frame);
}

/* ---------- 19) 消息 ---------- */
window.addEventListener("message", function(ev){
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      gotInit = true;
      S.lines = normLines(p.lines);
      accent = sanitizeAccent(p.accent);
      accentVec = [accent.r / 255, accent.g / 255, accent.b / 255];

      songId = ""; songName = ""; songArtists = "";
      if (p.song && typeof p.song === "object"){
        if (p.song.id != null) songId = String(p.song.id);
        if (typeof p.song.name === "string" && p.song.name) songName = p.song.name;
        if (Array.isArray(p.song.artists)){
          var parts = [], ai, av;
          for (ai = 0; ai < p.song.artists.length; ai++){
            av = p.song.artists[ai];
            if (typeof av === "string" && av) parts.push(av);
            else if (av && typeof av === "object" && typeof av.name === "string" && av.name) parts.push(av.name);
          }
          songArtists = parts.join(" / ");
        } else if (typeof p.song.artists === "string"){
          songArtists = p.song.artists;
        }
      }
      var dur = Number(p.duration);
      duration = (isFinite(dur) && dur > 0) ? dur : 0;
      S.playing = (typeof p.playing === "boolean") ? p.playing : true;

      if (glReady) applyInit();
      else pendingInit = true;
      updateHUD(1);

    } else if (d.type === "tick"){
      var tt = Number(p.time);
      if (isFinite(tt)) S.t = tt;
      if (typeof p.playing === "boolean") S.playing = p.playing;

    } else if (d.type === "beat"){
      var lv = clamp01(p.level);
      var strong = (lv > 0.50) || (typeof p.index === "number" && p.index === 0 && lv > 0.28);
      beatPulse = Math.max(beatPulse, strong ? (0.38 + lv * 0.9) : (0.10 + lv * 0.22));
      camKick = Math.max(camKick, strong ? (0.14 + lv * 0.5) : 0.04);
      flashAmt = Math.max(flashAmt, 0.10 + lv * 0.40);
      if (RM){ beatPulse *= 0.5; camKick *= 0.4; flashAmt *= 0.55; }
      if (glReady){
        var r = rooms[curRoom];
        if (r){
          var pz = r.group.position.z - D + 0.1;
          spawnRing((Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 1.4, pz,
            1.4 + lv * 2.6, (Math.random() < 0.5 ? r.pal.a : r.pal.b), 0.8);
        }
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
  } catch(e){ reportErr(e); }
});

/* ---------- 20) 输入转发 ---------- */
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

/* ---------- 21) resize ---------- */
var resizeTimer = 0;
function applySize(){
  ASPECT = W / Math.max(1, H);
  IS_PORTRAIT = ASPECT < 0.92;
  if (camera){
    camera.aspect = ASPECT;
    camera.fov = IS_PORTRAIT ? FOV_PORT : FOV_LAND;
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
  if (!shot.active) cam.z = baseZ();
}
window.addEventListener("resize", function(){
  readSize();
  applySize();
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function(){
    if (!glReady || !curLine || shot.active) return;
    var idx = curLine.idx;
    var room = curLine.room;
    disposeLine(curLine);
    curLine = buildLine(room, idx);
  }, 260);
});

/* ---------- 22) GL 启动（ready 之后） ---------- */
function bootGL(){
  if (glReady) return;
  if (!readySent) sendReady();
  try {
    readSize();
    applySize();

    renderer = new THREE.WebGLRenderer({
      canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance"
    });
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    renderer.setClearColor(0x03060b, 1);
    if (THREE.ColorManagement) THREE.ColorManagement.enabled = false;
    if ("outputColorSpace" in renderer && THREE.LinearSRGBColorSpace){
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    }
    renderer.toneMapping = (THREE.NoToneMapping != null) ? THREE.NoToneMapping : 0;

    scene = new THREE.Scene();
    fogCol = new THREE.Color(fogCur[0], fogCur[1], fogCur[2]);
    scene.background = fogCol;
    scene.fog = new THREE.FogExp2(0x02060c, 0.017);
    scene.fog.color.setRGB(fogCur[0], fogCur[1], fogCur[2]);

    camera = new THREE.PerspectiveCamera(IS_PORTRAIT ? FOV_PORT : FOV_LAND, ASPECT, 0.05, 240);
    cam.z = baseZ();
    camera.position.set(cam.x, cam.y, cam.z);
    camera.lookAt(0, BASE_Y, cam.z - 13);

    BOX = new THREE.BoxGeometry(1, 1, 1);
    PLANE = new THREE.PlaneGeometry(1, 1);
    tmpM4 = new THREE.Matrix4();
    tmpObj = new THREE.Object3D();
    glowTex = makeGlowTex();

    try {
      var amb = new THREE.AmbientLight(0x1a2a3e, 1.25);
      scene.add(amb);
      var hemi = new THREE.HemisphereLight(0x6db6ff, 0x120a06, 0.55);
      scene.add(hemi);
      keyCam = new THREE.PointLight(0xd8f2ff, 30, 26, 1.6);
      keyCam.position.set(0, 1.2, 0);
      scene.add(keyCam);
    } catch(e){}

    buildPost();
    rooms = [];
    buildRoom(0);
    buildRoom(1);
    buildRoom(2);
    curRoom = 0;
    themeCounter = 3;
    buildFX();

    glReady = true;
    if (pendingInit){
      pendingInit = false;
      applyInit();
    } else if (gotInit && S.lines.length === 0){
      setEmpty(true);
    }
    updateFogTarget();
    updateHUD(1);

    try {
      cv.addEventListener("webglcontextlost", function(e){
        try { e.preventDefault(); } catch(_){}
        glReady = false;
        reportErr("webgl context lost");
      });
      cv.addEventListener("webglcontextrestored", function(){
        try {
          renderer.setPixelRatio(DPR);
          renderer.setSize(W, H, false);
          glReady = true;
        } catch(e2){ reportErr(e2); }
      });
    } catch(e){}
  } catch(e){
    reportErr(e);
  }
}

function makeGlowTex(){
  try {
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var g = c.getContext("2d");
    if (!g) return null;
    var grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.22, "rgba(255,255,255,0.55)");
    grd.addColorStop(0.55, "rgba(255,255,255,0.14)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  } catch(e){ return null; }
}

/* ---------- 23) 启动 ---------- */
setTimeout(bootGL, 90);
requestAnimationFrame(frame);

})();
