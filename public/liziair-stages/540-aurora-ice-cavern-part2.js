

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '极地冰洞',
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

/* ==================================================================
   540 · 极地冰洞 / aurora-ice-cavern
   ================================================================== */

/* ---------- 自检口状态 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var RM = false;
try { RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}

/* ---------- 默认色 / 传入色 ---------- */
var DEF_ACC = [150, 165, 255];
var ACC = DEF_ACC.slice();          // 0-255
var ACCN = [0.588, 0.647, 1.0];     // 0-1
var DUR = 0;
var SONG = "";
var ARTIST = "";
var LEVEL = 0, BASS = 0, MID = 0, TREB = 0, BPM = 0;
var smLevel = 0, smBass = 0, smMid = 0, smTreb = 0;

window.__stage = function(){
  var i = S.idx;
  var ln = (i >= 0 && S.lines[i]) ? S.lines[i] : null;
  return {
    lines: S.lines.length,
    idx: i,
    t: S.t,
    playing: !!S.playing,
    frames: S.frames,
    js: Math.round(S.js * 100) / 100,
    err: S.err || "",
    text: (ln && ln.text != null) ? String(ln.text) : "",
    gl: true,
    rm: RM
  };
};

/* ---------- ready：首个 rAF 无条件发一次 ---------- */
var readySent = false;
function sendReady(){
  if (readySent) return;
  readySent = true;
  try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch(e){}
  /* 重活推迟到 ready 之后 */
  setTimeout(bootGL, 30);
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- DOM ---------- */
var cvGL = document.getElementById("gl");
var cvFX = document.getElementById("fx");
var ctxFX = cvFX.getContext("2d");
var lyrEl = document.getElementById("lyr");
var emptyEl = document.getElementById("empty");
var songNameEl = document.getElementById("songName");
var tcEl = document.getElementById("tc");
var frEl = document.getElementById("frIdx");
var depthEl = document.getElementById("depth");
var progBar = document.getElementById("progBar");
var bootEl = document.getElementById("boot");

/* ---------- 画布尺寸 ---------- */
var W = 1440, H = 900, DPR = 1, isPortrait = false;
function resize(){
  W = (window.innerWidth || 1440);
  H = (window.innerHeight || 900);
  if (!isFinite(W) || W <= 0) W = 1440;
  if (!isFinite(H) || H <= 0) H = 900;
  DPR = Math.min(2, window.devicePixelRatio || 1);
  if (!isFinite(DPR) || DPR <= 0) DPR = 1;
  isPortrait = H > W * 1.15;
  cvFX.width = Math.max(1, Math.round(W * DPR));
  cvFX.height = Math.max(1, Math.round(H * DPR));
  cvFX.style.width = W + "px";
  cvFX.style.height = H + "px";
  ctxFX.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (onResizeGL) onResizeGL();
}
addEventListener("resize", resize, { passive: true });

/* ---------- 时间 ---------- */
var lastTickWall = 0;
var tickSeen = false;
var startWall = performance.now();

function nowT(){
  if (tickSeen){
    if (!S.playing) return S.t;
    var d = (performance.now() - lastTickWall) / 1000;
    if (!isFinite(d) || d < 0) d = 0;
    if (d > 0.22) d = 0.22;
    return S.t + d;
  }
  if (!S.playing) return S.t;
  var d2 = (performance.now() - startWall) / 1000;
  return S.t + (isFinite(d2) ? Math.min(d2, 0.22) : 0);
}

function idxAt(t){
  var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
  if (!a.length) return -1;
  if (!isFinite(t)) return -1;
  while (lo <= hi){
    var m = (lo + hi) >> 1;
    if (a[m] && a[m].t <= t + 0.02){ best = m; lo = m + 1; }
    else hi = m - 1;
  }
  return best;
}

/* ---------- 逐字时间 ---------- */
function charTimes(line){
  var txt = line && line.text != null ? String(line.text) : "";
  var n = Math.min(txt.length, 400);
  var out = new Array(n), i;
  var cs = line && line.chars;
  if (cs && cs.length){
    var c0 = cs[0];
    var rel = false;
    if (c0 && isFinite(Number(c0.t))) rel = Number(c0.t) < (line.t - 0.08);
    for (i = 0; i < n; i++){
      var j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
      var rec = cs[j];
      var ct = rec ? Number(rec.t) : NaN;
      out[i] = isFinite(ct) ? (rel ? line.t + ct : ct) : null;
    }
    return out;
  }
  var d = (line && line.dur > 0) ? line.dur : 3.4;
  for (i = 0; i < n; i++) out[i] = line.t + d * 0.9 * (i / Math.max(1, n));
  return out;
}

/* ---------- 歌词 ---------- */
var curIdx = -2;
var curLineEl = null;
var curSpans = [];
var lineToken = 0;

function makeSpans(text, times, parent){
  var arr = [];
  var n = Math.min(text.length, 400);
  for (var k = 0; k < n; k++){
    var sp = document.createElement("span");
    sp.className = "ch";
    var ch = text.charAt(k);
    sp.textContent = (ch === " ") ? " " : ch;
    parent.appendChild(sp);
    arr.push({ el: sp, t: times[k], on: false });
  }
  return arr;
}

function buildLine(line){
  var el = document.createElement("div");
  el.className = "line";
  var text = (line && line.text != null) ? String(line.text) : "";
  var times = charTimes(line);
  var spans = makeSpans(text, times, el);
  var refl = document.createElement("div");
  refl.className = "line refl";
  var relSpans = makeSpans(text, times, refl);
  el.appendChild(refl);
  lyrEl.appendChild(el);
  curLineEl = el;
  curSpans = spans.concat(relSpans);
}

function killLine(el, delay){
  if (!el) return;
  el.classList.add("out");
  setTimeout(function(){
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }, delay || 700);
}

function setIndex(i, prevRects){
  if (i === curIdx) return;
  var oldEl = curLineEl;
  var oldSpans = curSpans;
  var oldIdx = curIdx;
  curIdx = i;
  S.idx = i;
  curLineEl = null;
  curSpans = [];

  if (i >= 0 && S.lines[i]){
    buildLine(S.lines[i]);
  } else {
    lyrEl.innerHTML = "";
  }

  if (oldEl){
    /* 旧句碎裂 */
    var rects = [];
    for (var k = 0; k < oldSpans.length; k++){
      var sp = oldSpans[k];
      if (!sp || !sp.el || !sp.el.getBoundingClientRect) continue;
      var r = sp.el.getBoundingClientRect();
      if (r && r.width > 0) rects.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height });
      if (rects.length > 160) break;
    }
    if (rects.length && typeof spawnShards === "function") spawnShards(rects, RM ? 0.25 : 1);
    killLine(oldEl, RM ? 320 : 720);
  }

  if (i >= 0 && oldIdx !== i && typeof triggerSlide === "function"){
    triggerSlide(i);
  }

  refreshEmpty();
}

function refreshEmpty(){
  var hasText = false;
  for (var i = 0; i < S.lines.length; i++){
    if (S.lines[i] && S.lines[i].text && String(S.lines[i].text).replace(/\s/g, "").length){ hasText = true; break; }
  }
  if (hasText) emptyEl.classList.remove("show");
  else emptyEl.classList.add("show");
}

function updateChars(T){
  for (var k = 0; k < curSpans.length; k++){
    var sp = curSpans[k];
    if (!sp) continue;
    var on = sp.t != null && T >= sp.t;
    if (on !== sp.on){
      sp.on = on;
      sp.el.className = "ch" + (on ? " on" : "");
    }
  }
}

/* ---------- HUD ---------- */
var hudAcc = 0;
function pad(n, w){
  var s = String(Math.max(0, Math.floor(n)));
  while (s.length < w) s = "0" + s;
  return s;
}
function updateHUD(nowMs){
  var T = Math.max(0, S.t);
  var mm = Math.floor(T / 60);
  var ss = Math.floor(T % 60);
  var ff = Math.floor((T % 1) * 25);
  tcEl.textContent = pad(mm, 2) + ":" + pad(ss, 2) + ":" + pad(ff, 2);
  frEl.textContent = pad(S.frames, 6);
  var dep = 110 + Math.round((typeof camZ === "number" ? -camZ : 0) * 7.2);
  depthEl.textContent = pad(dep, 4) + " m";
  if (DUR > 0){
    var p = Math.min(1, Math.max(0, S.t / DUR));
    progBar.style.transform = "scaleX(" + p.toFixed(4) + ")";
  } else {
    progBar.style.transform = "scaleX(0)";
  }
}

/* ---------- 用户活动转发 ---------- */
var lastAct = 0;
function sendActivity(){
  var now = performance.now();
  if (now - lastAct < 160) return;
  lastAct = now;
  try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch(e){}
}
addEventListener("mousemove", sendActivity, { passive: true });
addEventListener("pointerdown", sendActivity, { passive: true });
addEventListener("wheel", sendActivity, { passive: true });
addEventListener("keydown", function(ev){
  var k = ev && ev.key;
  if (k === " " || k === "Spacebar" || (ev && ev.code === "Space")){
    try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch(e){}
    sendActivity();
  }
}, true);

/* ---------- 消息 ---------- */
function sanitizeLines(raw){
  if (!Array.isArray(raw)) return [];
  var out = [];
  for (var i = 0; i < raw.length; i++){
    var l = raw[i];
    if (!l || typeof l !== "object") continue;
    var t = Number(l.t);
    if (!isFinite(t)) t = 0;
    var d = Number(l.dur);
    if (!isFinite(d) || d < 0) d = 0;
    var tx = (l.text == null) ? "" : String(l.text);
    out.push({
      t: t,
      dur: d,
      text: tx,
      chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
    });
  }
  out.sort(function(a, b){ return a.t - b.t; });
  return out;
}

function applyAccent(raw){
  var ok = Array.isArray(raw) && raw.length >= 3;
  if (ok){
    var r = Number(raw[0]), g = Number(raw[1]), b = Number(raw[2]);
    if (!(isFinite(r) && isFinite(g) && isFinite(b))) ok = false;
    else if (r + g + b < 12) ok = false;
  }
  ACC = ok ? [
    Math.max(0, Math.min(255, Math.round(Number(raw[0])))),
    Math.max(0, Math.min(255, Math.round(Number(raw[1])))),
    Math.max(0, Math.min(255, Math.round(Number(raw[2]))))
  ] : DEF_ACC.slice();
  ACCN = [ACC[0] / 255, ACC[1] / 255, ACC[2] / 255];
  if (typeof onAccentGL === "function") onAccentGL(ACCN);
}

addEventListener("message", function(ev){
  var d = ev && ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      S.lines = sanitizeLines(p.lines);
      DUR = Number(p.duration);
      if (!isFinite(DUR) || DUR < 0) DUR = 0;
      var song = p.song || {};
      if (typeof song.artists === "string") ARTIST = song.artists;
      else if (Array.isArray(song.artists)) ARTIST = song.artists.join(" / ");
      else ARTIST = "";
      SONG = (song.name == null) ? "" : String(song.name);
      songNameEl.textContent = SONG ? (SONG + (ARTIST ? "  ·  " + ARTIST : "")) : "—";
      applyAccent(p.accent);

      if (typeof p.playing === "boolean") S.playing = p.playing;
      else S.playing = true;

      var t0 = Number(p.time);
      if (isFinite(t0) && t0 >= 0) S.t = t0;

      curIdx = -2;
      S.idx = -1;
      if (curLineEl){ try { curLineEl.parentNode.removeChild(curLineEl); } catch(e){} }
      curLineEl = null; curSpans = [];
      lyrEl.innerHTML = "";
      refreshEmpty();
      lineToken++;

      /* 立刻补一次索引，避免等下一帧 */
      var ii = idxAt(nowT());
      if (ii >= 0) setIndex(ii); else refreshEmpty();
      if (typeof resetCam === "function" && lineToken === 1) resetCam();

    } else if (d.type === "tick"){
      var t = Number(p.time);
      if (isFinite(t)){                 /* 无条件采纳，只挡 NaN/Infinity */
        S.t = t;
        lastTickWall = performance.now();
        tickSeen = true;
      }
      if (typeof p.playing === "boolean") S.playing = p.playing;
      var i2 = idxAt(nowT());
      if (i2 !== curIdx) setIndex(i2);
      else S.idx = i2;

    } else if (d.type === "beat"){
      var lvl = Number(p.level);
      if (!isFinite(lvl)) lvl = 0.5;
      lvl = Math.max(0, Math.min(1, lvl));
      var bi = Number(p.index);
      if (!isFinite(bi)) bi = 0;
      onBeat(bi, lvl);

    } else if (d.type === "live"){
      var a1 = Number(p.level), a2 = Number(p.bass), a3 = Number(p.mid), a4 = Number(p.treble);
      LEVEL = isFinite(a1) ? Math.max(0, Math.min(1, a1)) : 0;
      BASS  = isFinite(a2) ? Math.max(0, Math.min(1, a2)) : 0;
      MID   = isFinite(a3) ? Math.max(0, Math.min(1, a3)) : 0;
      TREB  = isFinite(a4) ? Math.max(0, Math.min(1, a4)) : 0;
      var bb = Number(p.bpm);
      if (isFinite(bb) && bb > 0) BPM = bb;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    }
  } catch(err){
    S.err = String((err && err.message) || err);
    if (typeof logErr === "function") logErr(err);
  }
});

/* ---------- 错误限流 ---------- */
var lastErrAt = 0;
function logErr(e){
  var now = performance.now();
  if (now - lastErrAt < 1000) return;
  lastErrAt = now;
  try { console.error("[540]", e); } catch(_){}
  S.err = String((e && e.message) || e);
}

/* ==================================================================
   WebGL 冰洞场景
   ================================================================== */
var GL = null;
var renderer = null, scene = null, camera = null;
var waterY = -3.4;
var camZ = 24;
var camRoll = 0, rollFrom = 0, rollTo = 0, rollT = 1;
var slideVel = 0, slideDip = 0;
var slideCount = 0;
var beatPulse = 0, flashAmt = 0;
var U = null;
var mirrorGroup = null;
var waterMesh = null, causticMesh = null;
var ribbonMats = [];
var portal = null;
var GL_READY = false;

function tunnelCenterX(z){ return 1.9 * Math.sin(z * 0.0065) + 0.7 * Math.sin(z * 0.021 + 1.3); }
function tunnelCenterY(z){ return 3.35 + 1.25 * Math.sin(z * 0.008 + 0.7); }
function tunnelRadius(z){
  return 10.4 + 2.1 * Math.sin(z * 0.0125) + 1.0 * Math.sin(z * 0.037 + 2.1);
}

function bootGL(){
  if (GL_READY) return;
  try {
    initGL();
    GL_READY = true;
    if (bootEl) bootEl.style.display = "none";
  } catch(e){
    logErr(e);
    GL = null;
    try { if (bootEl) bootEl.style.opacity = "0.0"; } catch(_){}
  }
}

function initGL(){
  if (typeof THREE === "undefined") throw new Error("THREE missing");
  THREE.ColorManagement.enabled = false;

  renderer = new THREE.WebGLRenderer({ canvas: cvGL, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x02070e, 1);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, W / Math.max(1, H), 0.1, 900);
  camera.position.set(tunnelCenterX(camZ), tunnelCenterY(camZ) - 0.4, camZ);
  camera.lookAt(tunnelCenterX(camZ - 24), tunnelCenterY(camZ - 24) - 0.6, camZ - 24);

  U = {
    uTime:   { value: 0 },
    uBass:   { value: 0 },
    uMid:    { value: 0 },
    uTreble: { value: 0 },
    uFlash:  { value: 0 },
    uSeed:   { value: 3.17 },
    uGreen:  { value: new THREE.Color(0x2effa8) },
    uViolet: { value: new THREE.Color(0x9a63ff) },
    uAccent: { value: new THREE.Color(ACCN[0], ACCN[1], ACCN[2]) }
  };

  buildCave();
  buildWater();
  buildRibbons();
  buildBeams();
  buildPortal();

  GL = renderer;
  onResizeGL();
  renderer.render(scene, camera);
}

/* ---------------- 冰洞几何 ---------------- */
function buildCave(){
  var rings = 800, seg = 44, zStep = 5.0, z0 = 40;
  var pos = [];
  var vIdx = new Array(rings * seg);
  var i, s;

  for (i = 0; i < rings; i++){
    var z = z0 - i * zStep;
    var cx = tunnelCenterX(z);
    var cy = tunnelCenterY(z);
    var R = tunnelRadius(z);
    for (s = 0; s < seg; s++){
      var a = s / seg * Math.PI * 2;
      var ridge = 1
        + 0.155 * Math.sin(a * 3 + z * 0.052)
        + 0.095 * Math.sin(a * 7 - z * 0.031 + 1.7)
        + 0.045 * Math.sin(a * 13 + z * 0.093 + 0.4)
        + 0.030 * Math.sin(a * 23 - z * 0.17);
      var rr = R * ridge;
      var x = cx + Math.cos(a) * rr * 1.16 + 0.35 * Math.sin(z * 0.21 + a * 2.0);
      var y = cy + Math.sin(a) * rr * 1.02;
      var zz = z + 0.55 * Math.sin(a * 5 + z * 0.13);
      vIdx[i * seg + s] = pos.length / 3;
      pos.push(x, y, zz);
    }
  }

  var idx = [];
  for (i = 0; i < rings - 1; i++){
    for (s = 0; s < seg; s++){
      var s2 = (s + 1) % seg;
      var a0 = vIdx[i * seg + s], b0 = vIdx[i * seg + s2];
      var a1 = vIdx[(i + 1) * seg + s], b1 = vIdx[(i + 1) * seg + s2];
      var y0 = pos[a0 * 3 + 1], y1 = pos[b0 * 3 + 1], y2 = pos[a1 * 3 + 1], y3 = pos[b1 * 3 + 1];
      /* 冰面以下留洞，交给结冰暗河 */
      if (y0 < waterY + 0.3 || y1 < waterY + 0.3 || y2 < waterY + 0.3 || y3 < waterY + 0.3) continue;
      idx.push(a0, a1, b0);
      idx.push(b0, a1, b1);
    }
  }

  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();

  var n = geo.attributes.position.count;
  var tints = new Float32Array(n * 3);
  for (i = 0; i < n; i += 3){
    var jitter = 0.78 + Math.random() * 0.46;
    var cool = 0.9 + Math.random() * 0.2;
    for (var k = 0; k < 3; k++){
      tints[(i + k) * 3 + 0] = jitter * cool;
      tints[(i + k) * 3 + 1] = jitter * (0.94 + Math.random() * 0.12);
      tints[(i + k) * 3 + 2] = jitter;
    }
  }
  geo.setAttribute("aTint", new THREE.BufferAttribute(tints, 3));

  var matMain = iceMaterial(0.0);
  var matMirror = iceMaterial(1.0);
  var main = new THREE.Mesh(geo, matMain);
  main.frustumCulled = false;
  main.renderOrder = 0;
  scene.add(main);

  mirrorGroup = new THREE.Group();
  mirrorGroup.scale.set(1, -1, 1);
  mirrorGroup.position.y = waterY * 2;
  var mir = new THREE.Mesh(geo, matMirror);
  mir.frustumCulled = false;
  mir.renderOrder = 0;
  mirrorGroup.add(mir);
  scene.add(mirrorGroup);

  /* 洞顶垂冰 */
  var icGeo = new THREE.ConeGeometry(0.55, 4.2, 6, 1, false);
  icGeo = icGeo.toNonIndexed();
  icGeo.computeVertexNormals();
  var icN = icGeo.attributes.position.count;
  var icTint = new Float32Array(icN * 3);
  for (i = 0; i < icN; i += 3){
    var ij = 0.82 + Math.random() * 0.36;
    for (var kk = 0; kk < 3; kk++){
      icTint[(i + kk) * 3 + 0] = ij * 0.95;
      icTint[(i + kk) * 3 + 1] = ij;
      icTint[(i + kk) * 3 + 2] = ij * 1.06;
    }
  }
  icGeo.setAttribute("aTint", new THREE.BufferAttribute(icTint, 3));
  var icMat = iceMaterial(0.12);
  /* 洞壁冰晶簇 */
  var crGeo = new THREE.OctahedronGeometry(1, 0);
  crGeo.computeVertexNormals();
  var crN = crGeo.attributes.position.count;
  var crT = new Float32Array(crN * 3);
  for (i = 0; i < crN; i += 3){
    var cj = 0.85 + Math.random() * 0.5;
    for (var ck = 0; ck < 3; ck++){
      crT[(i + ck) * 3 + 0] = cj * 0.92;
      crT[(i + ck) * 3 + 1] = cj;
      crT[(i + ck) * 3 + 2] = cj * 1.1;
    }
  }
  crGeo.setAttribute("aTint", new THREE.BufferAttribute(crT, 3));
  var crMat = iceMaterial(0.06);
  for (i = 0; i < 70; i++){
    var cz = -12 - Math.random() * 3100;
    var ca = Math.random() * Math.PI * 2;
    var cR = tunnelRadius(cz) * (0.74 + Math.random() * 0.2);
    var cm = new THREE.Mesh(crGeo, crMat);
    cm.position.set(
      tunnelCenterX(cz) + Math.cos(ca) * cR * 1.16,
      tunnelCenterY(cz) + Math.sin(ca) * cR * 1.02,
      cz
    );
    cm.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    var cs = 0.45 + Math.random() * 1.35;
    cm.scale.set(cs * (0.6 + Math.random() * 0.8), cs * (1.1 + Math.random() * 1.9), cs * (0.6 + Math.random() * 0.8));
    cm.frustumCulled = false;
    scene.add(cm);
  }

  for (i = 0; i < 64; i++){
    var zz = 20 - (i / 64) * 2600 - Math.random() * 26;
    var ang = (0.30 + Math.random() * 0.40) * Math.PI;
    var cy = tunnelCenterY(zz), R = tunnelRadius(zz);
    var rad = R * (0.72 + Math.random() * 0.22);
    var p = new THREE.Mesh(icGeo, icMat);
    p.position.set(
      tunnelCenterX(zz) + Math.cos(ang) * rad * 1.16,
      cy + Math.sin(ang) * rad * 1.02 - 1.6,
      zz
    );
    p.rotation.set(Math.PI + (Math.random() - 0.5) * 0.35, Math.random() * 6.28, (Math.random() - 0.5) * 0.3);
    var sc = 0.5 + Math.random() * 1.15;
    p.scale.set(sc, sc * (0.7 + Math.random() * 1.2), sc);
    p.frustumCulled = false;
    scene.add(p);
  }
}

function iceMaterial(mirror){
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uBass: U.uBass, uMid: U.uMid, uTreble: U.uTreble,
      uGreen: U.uGreen, uViolet: U.uViolet, uAccent: U.uAccent,
      uSeed: U.uSeed, uFlash: U.uFlash,
      uMirror: { value: mirror }
    },
    vertexShader: [
      "uniform float uTime;",
      "uniform float uBass;",
      "uniform float uMirror;",
      "attribute vec3 aTint;",
      "varying vec3 vPos;",
      "varying vec3 vN;",
      "varying vec3 vView;",
      "varying vec3 vTint;",
      "varying float vDepth;",
      "void main(){",
      "  vec3 p = position;",
      "  float amp = smoothstep(-7.0, -2.5, p.y);",
      "  float breath = sin(p.z*0.085 + uTime*0.30) * 0.55 + sin(p.x*0.21 - p.y*0.17 + uTime*0.47) * 0.32;",
      "  p += normal * breath * (0.45 + uBass*1.35) * amp;",
      "  vec4 wp = modelMatrix * vec4(p, 1.0);",
      "  vec4 mv = viewMatrix * wp;",
      "  vPos = wp.xyz;",
      "  vN = normalize(mat3(modelMatrix) * normal);",
      "  vView = normalize(cameraPosition - wp.xyz);",
      "  vTint = aTint;",
      "  vDepth = -mv.z;",
      "  gl_Position = projectionMatrix * mv;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime;",
      "uniform float uBass;",
      "uniform float uMid;",
      "uniform float uTreble;",
      "uniform float uFlash;",
      "uniform float uSeed;",
      "uniform float uMirror;",
      "uniform vec3 uGreen;",
      "uniform vec3 uViolet;",
      "uniform vec3 uAccent;",
      "varying vec3 vPos;",
      "varying vec3 vN;",
      "varying vec3 vView;",
      "varying vec3 vTint;",
      "varying float vDepth;",
      "float h31(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453123); }",
      "float noise3(vec3 p){",
      "  vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);",
      "  float x00 = mix(h31(i+vec3(0,0,0)), h31(i+vec3(1,0,0)), f.x);",
      "  float x10 = mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x);",
      "  float x01 = mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x);",
      "  float x11 = mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x);",
      "  float a = mix(x00, x10, f.y);",
      "  float b = mix(x01, x11, f.y);",
      "  return mix(a, b, f.z);",
      "}",
      "float fbm3(vec3 p){ float s=0.0; float a=0.5; for(int i=0;i<3;i++){ s+=a*noise3(p); p=p*2.03+vec3(11.3,7.7,5.1); a*=0.5; } return s; }",
      "void main(){",
      "  vec3 n = normalize(vN);",
      "  vec3 v = normalize(vView);",
      "  float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);",
      "  float fres = pow(1.0 - ndv, 2.0);",
      "  float upness = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);",
      "  vec3 q = vPos * 0.055;",
      "  float warp = fbm3(q * 1.7 + vec3(0.0, uTime*0.055, uTime*0.085));",
      "  vec3 look = reflect(-v, n);",
      "  float disp = fres * 1.6 + 0.12;",
      "  vec2 rp = look.xz * 0.85 + vec2(warp * 1.15, warp * 0.75);",
      "  float bandA = 0.5 + 0.5*sin(rp.x*2.15 + rp.y*1.35 + uTime*0.34);",
      "  float bandB = 0.5 + 0.5*sin(rp.x*2.15 + rp.y*1.35 + uTime*0.34 + disp);",
      "  float bandC = 0.5 + 0.5*sin(rp.x*2.15 + rp.y*1.35 + uTime*0.34 - disp);",
      "  float band2 = 0.5 + 0.5*sin(rp.y*3.1 - rp.x*1.6 - uTime*0.21 + 2.1);",
      "  vec3 aur = uGreen*bandA + uViolet*band2*0.85 + uAccent*(bandB*0.45 + bandC*0.25);",
      "  float aurMask = pow(upness, 1.55) * (0.55 + 0.95*uMid);",
      "  float body = fbm3(vPos*0.085 + vec3(uSeed, 0.0, uSeed*0.7));",
      "  float body2 = noise3(vPos*0.31 + vec3(5.1, uTime*0.02, 1.3));",
      "  vec3 deepIce = vec3(0.005, 0.030, 0.082);",
      "  vec3 litIce  = vec3(0.034, 0.168, 0.270);",
      "  vec3 col = mix(deepIce, litIce, clamp(0.12 + 0.58*body + 0.16*upness, 0.0, 1.0));",
      "  col *= vTint;",
      "  col += uGreen * pow(upness, 2.4) * (0.13 + 0.26*uMid) * (0.5 + 0.5*body);",
      "  col += aur * aurMask * (0.28 + 0.46*body) * 0.52;",
      "  col += uViolet * pow(max(n.y, 0.0), 2.4) * 0.10 * (0.6 + uMid);",
      "  float vphase = vPos.z*0.075 + vPos.x*0.04 + uTime*0.30;",
      "  float v1 = 0.5 + 0.5*sin(vphase*2.4 + sin(vPos.y*0.22 + uTime*0.37)*2.2);",
      "  float v2 = 0.5 + 0.5*sin(vphase*1.35 - 1.2 + uTime*0.21);",
      "  vec3 aurWorld = mix(uViolet, uGreen, clamp(0.22 + 0.66*v2, 0.0, 1.0));",
      "  float aurBand = pow(v1, 2.6) * pow(upness, 1.35);",
      "  col += aurWorld * aurBand * (0.55 + 0.55*uMid + 0.35*uFlash) * 0.62;",
      "  col += mix(vec3(0.32,0.82,1.0), uAccent, 0.32) * fres * (0.26 + 0.34*uTreble);",
      "  col += uGreen * fres * band2 * 0.10;",
      "  float c1 = 1.0 - smoothstep(0.0, 0.030, abs(fbm3(vPos*0.135 + vec3(0.0, uTime*0.008, 0.0)) - 0.52));",
      "  float c2 = 1.0 - smoothstep(0.0, 0.022, abs(fbm3(vPos*0.305 - vec3(3.1, 0.0, uTime*0.016)) - 0.48));",
      "  float crack = c1 * 0.10 + c2 * 0.06;",
      "  col += mix(vec3(0.55,0.88,1.0), uGreen, 0.42) * crack * (0.45 + fres) * (1.0 + uFlash*2.2);",
      "  float bub = smoothstep(0.80, 0.97, noise3(vPos*0.52 + 3.7));",
      "  col += vec3(0.70,0.92,1.0) * bub * (0.05 + 0.22*uTreble) * (0.5 + body2);",
      "  float fog = 1.0 - exp(-max(vDepth - 1.5, 0.0) * 0.0235);",
      "  col = mix(col, vec3(0.006, 0.026, 0.064), clamp(fog, 0.0, 1.0));",
      "  col *= mix(1.0, 0.64, uMirror);",
      "  col += vec3(0.004, 0.012, 0.024) * (1.0 - uMirror);",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n"),
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    depthTest: true
  });
}

/* ---------------- 结冰暗河 ---------------- */
function buildWater(){
  var geo = new THREE.PlaneGeometry(90, 4200, 1, 1);
  geo.rotateX(-Math.PI / 2);

  var mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMid: U.uMid, uTreble: U.uTreble, uFlash: U.uFlash,
      uGreen: U.uGreen, uViolet: U.uViolet, uAccent: U.uAccent
    },
    vertexShader: [
      "varying vec3 vW;",
      "varying float vDepth;",
      "void main(){",
      "  vec4 wp = modelMatrix * vec4(position,1.0);",
      "  vec4 mv = viewMatrix * wp;",
      "  vW = wp.xyz;",
      "  vDepth = -mv.z;",
      "  gl_Position = projectionMatrix * mv;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime; uniform float uMid; uniform float uTreble; uniform float uFlash;",
      "uniform vec3 uGreen; uniform vec3 uViolet; uniform vec3 uAccent;",
      "varying vec3 vW; varying float vDepth;",
      "float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5453); }",
      "float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);",
      "  float a=mix(h21(i),h21(i+vec2(1,0)),f.x); float b=mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x); return mix(a,b,f.y); }",
      "void main(){",
      "  vec2 p = vW.xz;",
      "  float t = uTime;",
      "  float ripples = vn(p*0.30 + vec2(t*0.19, t*0.11)) * 0.6 + vn(p*0.85 - vec2(t*0.33, t*0.21)) * 0.4;",
      "  float caustic = pow(1.0 - abs(ripples*2.0 - 1.0), 5.0);",
      "  float run = 0.5 + 0.5*sin(p.y*0.52 + p.x*0.10 + t*0.85 + sin(p.x*0.2 - t*0.3)*2.0);",
      "  vec3 base = vec3(0.010, 0.055, 0.095);",
      "  vec3 tint = mix(uGreen, uViolet, 0.45 + 0.35*sin(p.y*0.03 + t*0.12)) * 0.55 + uAccent*0.25;",
      "  vec3 col = base + tint * caustic * (0.30 + 0.55*uMid) + vec3(0.35,0.7,0.85)*run*0.035;",
      "  float depthFog = 1.0 - exp(-max(vDepth, 0.0) * 0.020);",
      "  col = mix(col, vec3(0.006,0.026,0.060), clamp(depthFog,0.0,1.0));",
      "  float a = clamp(0.31 + caustic*0.14 + uFlash*0.10, 0.0, 0.85);",
      "  gl_FragColor = vec4(col * (1.0 + uFlash*0.8), a);",
      "}"
    ].join("\n"),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending
  });

  waterMesh = new THREE.Mesh(geo, mat);
  waterMesh.position.set(0, waterY, -1960);
  waterMesh.renderOrder = 2;
  waterMesh.frustumCulled = false;
  scene.add(waterMesh);

  var mat2 = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMid: U.uMid, uTreble: U.uTreble, uFlash: U.uFlash,
      uGreen: U.uGreen, uViolet: U.uViolet, uAccent: U.uAccent
    },
    vertexShader: [
      "varying vec3 vW; varying float vDepth;",
      "void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vec4 mv=viewMatrix*wp; vW=wp.xyz; vDepth=-mv.z; gl_Position=projectionMatrix*mv; }"
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime; uniform float uMid; uniform float uTreble; uniform float uFlash;",
      "uniform vec3 uGreen; uniform vec3 uViolet; uniform vec3 uAccent;",
      "varying vec3 vW; varying float vDepth;",
      "float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5453); }",
      "float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);",
      "  float a=mix(h21(i),h21(i+vec2(1,0)),f.x); float b=mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x); return mix(a,b,f.y); }",
      "void main(){",
      "  vec2 p = vW.xz; float t = uTime;",
      "  float r1 = vn(p*0.55 + vec2(-t*0.25, t*0.17));",
      "  float r2 = vn(p*1.25 + vec2(t*0.41, -t*0.29));",
      "  float lines = pow(smoothstep(0.62, 1.0, 1.0 - abs(r1*2.0-1.0)), 3.0);",
      "  float sheen = pow(smoothstep(0.55, 1.0, 1.0 - abs(r2*2.0-1.0)), 6.0);",
      "  float band = 0.5 + 0.5*sin(p.y*0.16 - p.x*0.05 - t*0.5);",
      "  vec3 col = mix(uGreen, uViolet, band) * (lines*0.55 + sheen*0.85) + uAccent * lines * 0.35;",
      "  float fade = exp(-max(vDepth, 0.0) * 0.020);",
      "  float a = clamp((lines*0.20 + sheen*0.35) * fade * (0.55 + 0.8*(uTreble + uFlash)), 0.0, 0.8);",
      "  gl_FragColor = vec4(col * (0.8 + 0.6*uMid), a);",
      "}"
    ].join("\n"),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });

  causticMesh = new THREE.Mesh(geo, mat2);
  causticMesh.position.set(0, waterY + 0.03, -1960);
  causticMesh.renderOrder = 3;
  causticMesh.frustumCulled = false;
  scene.add(causticMesh);
}

/* ---------------- 极光幕帘 ---------------- */
function buildRibbons(){
  var geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  var spots = [
    { z: -420,  x: 2,   y: 9.6,  w: 74, h: 34, ry: -0.24, rx: -0.28, k: 0.42 },
    { z: -1040, x: -3,  y: 9.2,  w: 82, h: 36, ry: 0.30,  rx: -0.24, k: 0.34 },
    { z: -1860, x: 4,   y: 9.8,  w: 92, h: 38, ry: -0.26, rx: -0.22, k: 0.28 },
    { z: -2760, x: -2,  y: 9.4,  w: 102, h: 42, ry: 0.20,  rx: -0.22, k: 0.22 }
  ];
  for (var i = 0; i < spots.length; i++){
    var sp = spots[i];
    var u = {
      uTime: U.uTime, uMid: U.uMid, uTreble: U.uTreble, uFlash: U.uFlash,
      uGreen: U.uGreen, uViolet: U.uViolet, uAccent: U.uAccent,
      uIntensity: { value: sp.k },
      uPhase: { value: i * 1.37 }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: [
        "varying vec2 vUv; varying float vDepth;",
        "void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vDepth=-mv.z; gl_Position=projectionMatrix*mv; }"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime; uniform float uMid; uniform float uTreble; uniform float uFlash;",
        "uniform vec3 uGreen; uniform vec3 uViolet; uniform vec3 uAccent;",
        "uniform float uIntensity; uniform float uPhase;",
        "varying vec2 vUv; varying float vDepth;",
        "void main(){",
        "  float x = vUv.x, y = vUv.y;",
        "  float wave = sin(x*7.0 + uTime*0.34 + uPhase) * 0.5 + 0.5;",
        "  float wave2 = sin(x*13.0 - uTime*0.22 + uPhase*2.1 + y*3.0) * 0.5 + 0.5;",
        "  float curtain = pow(wave * wave2, 1.6);",
        "  float stria = 0.55 + 0.45 * sin(x*210.0 + sin(y*7.0 + uTime*0.9 + uPhase)*4.0);",
        "  float edge = smoothstep(0.0, 0.30, y) * smoothstep(1.0, 0.42, y);",
        "  edge *= smoothstep(0.0, 0.26, x) * smoothstep(1.0, 0.74, x);",
        "  float top = smoothstep(0.0, 0.55, y);",
        "  float a = curtain * stria * edge * mix(0.35, 1.0, top) * uIntensity;",
        "  a *= (0.55 + 0.75*uMid + 0.55*uFlash);",
        "  vec3 col = mix(uViolet, uGreen, 0.35 + 0.5*y) + uAccent*0.35;",
        "  col *= 1.0 + 0.4*uTreble*stria;",
        "  float fade = exp(-max(vDepth, 0.0) * 0.0042);",
        "  gl_FragColor = vec4(col * a * 2.4, a * fade * 0.85);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(sp.x, sp.y, sp.z);
    mesh.scale.set(sp.w, sp.h, 1);
    mesh.rotation.set(sp.rx, sp.ry, 0);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    scene.add(mesh);
    ribbonMats.push(mat);
  }
}

/* ---------------- 洞顶极光光柱 ---------------- */
function buildBeams(){
  var geo = new THREE.ConeGeometry(4.2, 15, 18, 1, true);
  var mats = [];
  for (var mi = 0; mi < 2; mi++){
    mats.push(new THREE.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uMid: U.uMid, uTreble: U.uTreble, uFlash: U.uFlash,
        uGreen: U.uGreen, uViolet: U.uViolet, uAccent: U.uAccent,
        uMix: { value: mi === 0 ? 0.9 : 0.16 },
        uPhase: { value: mi * 2.7 }
      },
      vertexShader: [
        "varying vec2 vUv; varying vec3 vW; varying float vDepth;",
        "void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.0); vec4 mv=viewMatrix*wp; vW=wp.xyz; vDepth=-mv.z; gl_Position=projectionMatrix*mv; }"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime; uniform float uMid; uniform float uTreble; uniform float uFlash;",
        "uniform vec3 uGreen; uniform vec3 uViolet; uniform vec3 uAccent;",
        "uniform float uMix; uniform float uPhase;",
        "varying vec2 vUv; varying vec3 vW; varying float vDepth;",
        "void main(){",
        "  float y = vUv.y;",
        "  float fall = smoothstep(0.0, 0.34, y) * smoothstep(1.0, 0.72, y);",
        "  float veil = 0.55 + 0.45*sin(vW.x*0.9 + vW.z*0.55 + uTime*0.55 + uPhase);",
        "  float fine = 0.55 + 0.45*sin(vW.x*2.6 - vW.z*1.9 + uTime*0.9 + uPhase*2.0);",
        "  float a = fall * veil * fine * 0.17 * (0.55 + 0.8*uMid + 0.5*uFlash);",
        "  float dist = exp(-max(vDepth, 0.0) * 0.010);",
        "  a *= dist;",
        "  vec3 col = mix(uViolet, uGreen, clamp(uMix + 0.16*sin(uTime*0.3 + uPhase), 0.0, 1.0)) + uAccent*0.25;",
        "  gl_FragColor = vec4(col * a * 2.2, a);",
        "}"
      ].join("\n"),
      transparent: true, depthWrite: false, depthTest: true,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending
    }));
  }
  for (var i = 0; i < 14; i++){
    var z = -70 - i * 215 - Math.random() * 60;
    var cx = tunnelCenterX(z);
    var cy = tunnelCenterY(z);
    var R = tunnelRadius(z);
    var m = new THREE.Mesh(geo, mats[i % 2]);
    m.position.set(cx + (Math.random() - 0.5) * R * 0.75, cy + R * 0.52, z);
    m.rotation.y = Math.random() * 3.14;
    m.rotation.z = (Math.random() - 0.5) * 0.16;
    var sc = 0.7 + Math.random() * 0.9;
    m.scale.set(sc, 0.8 + Math.random() * 0.7, sc);
    m.frustumCulled = false;
    m.renderOrder = 4;
    scene.add(m);
  }
}

/* ---------------- 洞底极光天窗 ---------------- */
function buildPortal(){
  var geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  var mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMid: U.uMid, uTreble: U.uTreble, uFlash: U.uFlash,
      uGreen: U.uGreen, uViolet: U.uViolet, uAccent: U.uAccent
    },
    vertexShader: [
      "varying vec2 vUv; varying float vDepth;",
      "void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vDepth=-mv.z; gl_Position=projectionMatrix*mv; }"
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime; uniform float uMid; uniform float uTreble; uniform float uFlash;",
      "uniform vec3 uGreen; uniform vec3 uViolet; uniform vec3 uAccent;",
      "varying vec2 vUv; varying float vDepth;",
      "void main(){",
      "  vec2 p = vUv - 0.5;",
      "  float r = length(p * vec2(1.10, 1.48));",
      "  float core = smoothstep(0.60, 0.00, r);",
      "  float halo = smoothstep(1.00, 0.10, r);",
      "  float band  = 0.5 + 0.5*sin(vUv.x*5.2 + uTime*0.24 + sin(vUv.y*3.0 + uTime*0.35)*1.7);",
      "  float band2 = 0.5 + 0.5*sin(vUv.x*9.0 - uTime*0.17 + vUv.y*2.2);",
      "  float curtain = smoothstep(0.15, 0.95, band*0.65 + band2*0.55);",
      "  vec3 col = mix(uViolet, uGreen, 0.30 + 0.44*band2) + uAccent*0.45;",
      "  float a = (core*0.30 + curtain*core*0.34 + halo*0.13) * (0.55 + 0.55*uMid + 0.45*uFlash);",
      "  a = clamp(a, 0.0, 0.85);",
      "  gl_FragColor = vec4(col * a * 1.5, a);",
      "}"
    ].join("\n"),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });
  portal = new THREE.Mesh(geo, mat);
  portal.scale.set(56, 38, 1);
  portal.position.set(0, 4, -230);
  portal.renderOrder = 3;
  portal.frustumCulled = false;
  scene.add(portal);
}

/* ---------------- 镜头 ---------------- */
function resetCam(){
  camRoll = 0; rollFrom = 0; rollTo = 0; rollT = 1;
  slideVel = 0; slideDip = 0; slideCount = 0;
}

function triggerSlide(i){
  if (!GL_READY) return;
  slideVel += RM ? 6 : (26 + Math.min(18, LEVEL * 26));
  slideDip = Math.max(slideDip, RM ? 0.15 : 0.95);
  flashAmt = Math.max(flashAmt, RM ? 0.10 : 0.32);
  /* 每四句翻一次，镜子与真实互换 */
  if (!RM && (slideCount % 4) === 3){
    rollFrom = camRoll;
    rollTo = camRoll + Math.PI;
    rollT = 0;
  }
  slideCount++;
}

function updateCam(dt, T){
  var speed = (S.playing ? 1.55 : 0.18) * (1 + smBass * 0.9 + smLevel * 0.35);
  if (RM) speed *= 0.35;
  camZ -= (speed + slideVel) * dt;
  if (camZ < -3380) camZ = -3380;
  slideVel *= Math.exp(-3.0 * dt);
  if (slideVel < 0.01) slideVel = 0;

  slideDip *= Math.exp(-2.2 * dt);

  var hand = (window.__liziShake === false) ? 0 : (RM ? 0.25 : 1.0);
  var hx = (Math.sin(T * 0.47) * 0.20 + Math.sin(T * 1.13 + 1.2) * 0.10) * hand;
  var hy = (Math.sin(T * 0.39 + 0.7) * 0.16 + Math.sin(T * 1.71) * 0.07) * hand;

  var cx = tunnelCenterX(camZ), cy = tunnelCenterY(camZ);
  var dip = slideDip * 0.9;
  camera.position.set(cx + hx, cy - 0.35 + hy - dip, camZ);

  if (portal){
    var pz = camZ - 248;
    portal.position.set(tunnelCenterX(pz) * 0.45, tunnelCenterY(pz) + 1.2, pz);
    portal.rotation.set(0, 0, 0);
  }

  var tz = camZ - 26;
  var tx = tunnelCenterX(tz), ty = tunnelCenterY(tz) - 0.75;
  camera.up.set(0, 1, 0);
  camera.lookAt(tx, ty, tz);

  if (rollT < 1){
    rollT = Math.min(1, rollT + dt / 1.45);
    var e = rollT; /* 1-(1-t)^5 */
    e = 1 - Math.pow(1 - e, 5);
    camRoll = rollFrom + (rollTo - rollFrom) * e;
  }
  if (Math.abs(camRoll) > 0.0001) camera.rotateZ(camRoll);

  var fovBase = isPortrait ? 68 : 60;
  var wantFov = fovBase + beatPulse * 3.2 + (rollT < 1 ? Math.sin(rollT * Math.PI) * 5.0 : 0);
  if (RM) wantFov = fovBase + beatPulse * 0.7;
  camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 6);
  camera.aspect = W / Math.max(1, H);
  camera.updateProjectionMatrix();

  camera.updateMatrixWorld();
}

/* ---------------- 每帧 GL ---------------- */
function updateGL(dt, T){
  if (!GL_READY || !renderer) return;
  U.uTime.value = T * (RM ? 0.4 : 1.0);
  U.uBass.value = smBass;
  U.uMid.value = smMid;
  U.uTreble.value = smTreb;
  U.uFlash.value = flashAmt;
  updateCam(dt, T);
  renderer.render(scene, camera);
}

function onResizeGL(){
  if (!renderer || !camera) return;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(W, H, false);
  camera.aspect = W / Math.max(1, H);
  camera.updateProjectionMatrix();
}

function onAccentGL(acc){
  if (U && U.uAccent) U.uAccent.value.setRGB(acc[0], acc[1], acc[2]);
}

/* ==================================================================
   2D 叠加层：冰裂 / 六角霜 / 冰碴 / 冰尘
   ================================================================== */
var shards = [];
var cracks = [];
var dust = [];
var frostSpots = [];
var frostLevel = 0.35;
var fxInitDone = false;

function rnd(a, b){ return a + Math.random() * (b - a); }
function clamp01(v){ return v < 0 ? 0 : (v > 1 ? 1 : v); }

/* ---------------- 旧句碎裂 ---------------- */
function spawnShards(rects, power){
  if (!rects || !rects.length) return;
  if (!isFinite(power) || power <= 0) power = 1;
  var max = RM ? 90 : 260;
  var per = RM ? 1 : 2;
  for (var i = 0; i < rects.length; i++){
    var r = rects[i];
    for (var c = 0; c < per; c++){
      if (shards.length >= max) break;
      shards.push({
        x: r.x + rnd(-r.w * 0.4, r.w * 0.4),
        y: r.y + rnd(-r.h * 0.35, r.h * 0.35),
        vx: rnd(-46, 46) * power,
        vy: rnd(-58, 8) * power,
        g: rnd(260, 520),
        rot: rnd(0, 6.283),
        vr: rnd(-4.5, 4.5),
        size: rnd(2.2, 6.8) * (0.8 + power * 0.35),
        life: rnd(0.9, 1.9) / Math.max(0.6, power),
        age: 0,
        glint: Math.random() < 0.3
      });
    }
  }
}

/* ---------------- 鼓点冰裂 ---------------- */
function makeCrack(level){
  if (!isFinite(level)) level = 0.5;
  var ox = W * rnd(0.12, 0.88);
  var oy = H * rnd(0.60, 0.97);
  var nb = RM ? 3 : (3 + Math.floor(Math.random() * 3));
  var branches = [];
  for (var b = 0; b < nb; b++){
    var ang = rnd(0, Math.PI * 2);
    var steps = 5 + Math.floor(Math.random() * 5);
    var len = rnd(26, 120) * (0.55 + level * 0.95) * Math.max(0.6, Math.min(1.6, W / 1440));
    var seg = [];
    var x = 0, y = 0;
    for (var s = 0; s < steps; s++){
      ang += rnd(-0.55, 0.55);
      var stepLen = len / steps * rnd(0.6, 1.5);
      x += Math.cos(ang) * stepLen;
      y += Math.sin(ang) * stepLen * 0.55;
      seg.push({ x: x, y: y });
    }
    branches.push(seg);
  }
  cracks.push({ x: ox, y: oy, age: 0, dur: rnd(0.5, 0.95), branches: branches, level: level, seed: Math.random() * 6.28 });
  if (cracks.length > (RM ? 4 : 9)) cracks.shift();
}

function onBeat(index, level){
  beatPulse = Math.max(beatPulse, level);
  flashAmt = Math.max(flashAmt, RM ? 0.05 : (0.06 + level * 0.20));
  frostLevel = Math.min(1.55, frostLevel + level * 0.10);
  if (!RM) makeCrack(level);
  else if (Math.random() < 0.25) makeCrack(level * 0.6);
}

/* ---------------- 冰尘 ---------------- */
function initDust(){
  dust = [];
  var n = RM ? 50 : 120;
  for (var i = 0; i < n; i++){
    dust.push({
      x: Math.random() * W,
      y: Math.random() * H,
      z: rnd(0.2, 1),
      vx: rnd(-5, 9),
      vy: rnd(-16, -3),
      tw: rnd(0, 6.283),
      sp: rnd(0.5, 2.2)
    });
  }
}

function initFrost(){
  frostSpots = [];
  var n = RM ? 60 : 110;
  for (var i = 0; i < n; i++){
    var edge = i % 4;
    var x, y;
    if (edge === 0){ x = rnd(0, W); y = rnd(0, H * 0.14); }
    else if (edge === 1){ x = rnd(W * 0.86, W); y = rnd(0, H); }
    else if (edge === 2){ x = rnd(0, W); y = rnd(H * 0.86, H); }
    else { x = rnd(0, W * 0.14); y = rnd(0, H); }
    frostSpots.push({
      x: x, y: y,
      r: rnd(4, 17) * (Math.min(W, H) < 700 ? 0.75 : 1),
      a: rnd(0, 6.283),
      ph: rnd(0, 6.283),
      sp: rnd(0.25, 0.8)
    });
  }
  fxInitDone = true;
}

/* ---------------- 绘制 ---------------- */
function drawCracks(dt){
  if (!cracks.length) return;
  ctxFX.save();
  ctxFX.globalCompositeOperation = "lighter";
  ctxFX.lineCap = "round";
  for (var i = cracks.length - 1; i >= 0; i--){
    var c = cracks[i];
    c.age += dt;
    var p = clamp01(c.age / c.dur);
    if (p >= 1 && c.age > c.dur + 0.5){ cracks.splice(i, 1); continue; }
    var fade = 1 - clamp01((c.age - c.dur) / 0.5);
    var prog = 1 - Math.pow(1 - clamp01(p), 3);
    var lvl = c.level;
    for (var pass = 0; pass < 3; pass++){
      ctxFX.beginPath();
      for (var b = 0; b < c.branches.length; b++){
        var seg = c.branches[b];
        var upto = Math.max(1, Math.floor(seg.length * prog));
        ctxFX.moveTo(c.x, c.y);
        for (var s = 0; s < upto; s++){
          var pt = seg[s];
          if (!pt) break;
          ctxFX.lineTo(c.x + pt.x, c.y + pt.y);
        }
      }
      if (pass === 0){
        ctxFX.strokeStyle = "rgba(120,225,255," + (0.11 * fade * (0.5 + lvl)) + ")";
        ctxFX.lineWidth = 7.5;
      } else if (pass === 1){
        ctxFX.strokeStyle = "rgba(120,255,220," + (0.20 * fade) + ")";
        ctxFX.lineWidth = 2.2;
      } else {
        ctxFX.strokeStyle = "rgba(235,255,255," + (0.42 * fade) + ")";
        ctxFX.lineWidth = 0.85;
      }
      ctxFX.stroke();
    }
    /* 中心冷光 */
    if (p < 0.6){
      var gr = 26 + lvl * 48;
      var g = ctxFX.createRadialGradient(c.x, c.y, 0, c.x, c.y, gr);
      try {
        g.addColorStop(0, "rgba(190,255,255," + (0.30 * fade * (1 - p)) + ")");
        g.addColorStop(0.55, "rgba(90,220,230," + (0.10 * fade * (1 - p)) + ")");
        g.addColorStop(1, "rgba(60,120,200,0)");
      } catch(e){}
      ctxFX.fillStyle = g;
      ctxFX.beginPath();
      ctxFX.arc(c.x, c.y, gr, 0, 6.283);
      ctxFX.fill();
    }
  }
  ctxFX.restore();
}

function drawShards(dt){
  if (!shards.length) return;
  ctxFX.save();
  ctxFX.globalCompositeOperation = "lighter";
  for (var i = shards.length - 1; i >= 0; i--){
    var s = shards[i];
    s.age += dt;
    if (s.age >= s.life){ shards.splice(i, 1); continue; }
    s.vy += s.g * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.rot += s.vr * dt;
    var k = 1 - s.age / s.life;
    var a = Math.pow(k, 0.7);
    ctxFX.save();
    ctxFX.translate(s.x, s.y);
    ctxFX.rotate(s.rot);
    var sz = s.size;
    ctxFX.beginPath();
    ctxFX.moveTo(0, -sz);
    ctxFX.lineTo(sz * 0.55, sz * 0.45);
    ctxFX.lineTo(-sz * 0.62, sz * 0.7);
    ctxFX.closePath();
    ctxFX.fillStyle = s.glint
      ? "rgba(225,252,255," + (0.85 * a) + ")"
      : "rgba(140,220,255," + (0.55 * a) + ")";
    ctxFX.fill();
    ctxFX.restore();
  }
  ctxFX.restore();
}

function drawDust(dt, T){
  if (!dust.length) return;
  ctxFX.save();
  ctxFX.globalCompositeOperation = "lighter";
  for (var i = 0; i < dust.length; i++){
    var d = dust[i];
    d.x += (d.vx + Math.sin(T * 0.5 + d.tw) * 6) * dt * d.z;
    d.y += d.vy * dt * (0.4 + d.z);
    if (d.y < -8){ d.y = H + 8; d.x = Math.random() * W; }
    if (d.x < -8) d.x = W + 8;
    if (d.x > W + 8) d.x = -8;
    var tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(T * d.sp + d.tw));
    var a = (0.10 + 0.30 * tw) * d.z;
    var rad = 0.6 + d.z * 1.5;
    ctxFX.beginPath();
    ctxFX.arc(d.x, d.y, rad, 0, 6.283);
    ctxFX.fillStyle = "rgba(190,238,255," + a + ")";
    ctxFX.fill();
  }
  ctxFX.restore();
}

function hexPath(cx, cy, r, rot){
  ctxFX.beginPath();
  for (var i = 0; i < 6; i++){
    var a = rot + i / 6 * Math.PI * 2;
    var x = cx + Math.cos(a) * r;
    var y = cy + Math.sin(a) * r;
    if (i === 0) ctxFX.moveTo(x, y); else ctxFX.lineTo(x, y);
  }
  ctxFX.closePath();
}

function drawFrost(dt, T){
  if (!frostSpots.length) return;
  frostLevel *= Math.exp(-0.55 * dt);
  if (frostLevel < 0.28) frostLevel = 0.28;
  var base = 0.10 + frostLevel * 0.12 + smLevel * 0.10;
  ctxFX.save();
  ctxFX.globalCompositeOperation = "lighter";
  for (var i = 0; i < frostSpots.length; i++){
    var f = frostSpots[i];
    var br = 0.55 + 0.45 * Math.sin(T * f.sp + f.ph);
    var a = base * br;
    if (a <= 0.005) continue;
    ctxFX.strokeStyle = "rgba(180,235,255," + a + ")";
    ctxFX.lineWidth = 0.7;
    hexPath(f.x, f.y, f.r, f.a + T * 0.02 * f.sp);
    ctxFX.stroke();
    hexPath(f.x, f.y, f.r * 0.56, f.a - T * 0.03 * f.sp);
    ctxFX.stroke();
    ctxFX.beginPath();
    for (var k = 0; k < 3; k++){
      var ang = f.a + k / 3 * Math.PI + T * 0.01;
      ctxFX.moveTo(f.x + Math.cos(ang) * f.r * 0.2, f.y + Math.sin(ang) * f.r * 0.2);
      ctxFX.lineTo(f.x + Math.cos(ang) * f.r * 1.15, f.y + Math.sin(ang) * f.r * 1.15);
    }
    ctxFX.strokeStyle = "rgba(150,220,255," + (a * 0.5) + ")";
    ctxFX.stroke();
  }
  ctxFX.restore();
}

function drawFX(dt, T){
  if (!fxInitDone) initFrost();
  if (!dust.length) initDust();
  ctxFX.clearRect(0, 0, W, H);
  drawDust(dt, T);
  drawCracks(dt);
  drawShards(dt);
  drawFrost(dt, T);
}

/* ==================================================================
   主循环
   ================================================================== */
var lastNow = performance.now();
var hudAcc = 0;

function frame(now){
  var js0 = performance.now();
  try {
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.06) dt = 0.06;

    var T = nowT();

    smLevel += (LEVEL - smLevel) * Math.min(1, dt * 5.5);
    smBass  += (BASS  - smBass)  * Math.min(1, dt * 6.5);
    smMid   += (MID   - smMid)   * Math.min(1, dt * 5.0);
    smTreb  += (TREB  - smTreb)  * Math.min(1, dt * 7.0);
    beatPulse *= Math.exp(-4.2 * dt);
    flashAmt *= Math.exp(-2.6 * dt);
    if (flashAmt < 0.001) flashAmt = 0;

    var i = idxAt(T);
    if (i !== curIdx) setIndex(i);
    else S.idx = i;

    updateChars(T);
    updateGL(dt, T);
    drawFX(dt, T);

    hudAcc += dt;
    if (hudAcc > 0.1){
      hudAcc = 0;
      updateHUD(now);
    }

    S.frames++;
  } catch(e){
    logErr(e);
  }
  S.js = performance.now() - js0;
  requestAnimationFrame(frame);
}

/* 启动 */
resize();
if (GL_READY) onResizeGL();
requestAnimationFrame(frame);

})();
