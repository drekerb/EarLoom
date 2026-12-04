
(function () {
"use strict";

/* ============================================================
   629 · 运动路径
   一个无限的空间：线在长，点在漂，词落在某处
   镜头像无人机一样飞过去，读到一句，再飞向下一句
   ============================================================ */

var TAU = Math.PI * 2;
var FONT = 'Arial,"Helvetica Neue","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
var GLYPH_H = 1.34;
var PX = 180;

/* ---------- 自检口 ---------- */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var SONG = { name: "", artists: "" };
var DUR = 0;
var ACC = [16, 16, 224];
var RM = false;
try { RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
var GL_OK = false;

window.__stage = function () {
  var i = S.idx;
  return {
    lines: S.lines.length,
    idx: i,
    t: S.t,
    playing: S.playing,
    frames: S.frames,
    js: Math.round(S.js * 100) / 100,
    err: S.err,
    text: (i >= 0 && S.lines[i] && S.lines[i].text) ? String(S.lines[i].text) : "",
    gl: !!GL_OK,
    rm: RM
  };
};

/* ---------- 设置面板 ---------- */
var P = { rate: 0.62, sway: 0.5, tilt: 0.65, trail: 0.8, fly: 1 };
var lastKickAt = -9;

window.__stagePanel = {
  title: '运动路径',
  hint: '调完自动记住，切歌不变。',
  items: [
    { key: 'rate',  label: '摇摆频率', type: 'range', min: 0.2, max: 2,    step: 0.02, def: 0.62 },
    { key: 'sway',  label: '摇摆幅度', type: 'range', min: 0,   max: 1.6,  step: 0.02, def: 0.5 },
    { key: 'tilt',  label: '侧翻程度', type: 'range', min: 0,   max: 1,    step: 0.05, def: 0.65 },
    { key: 'trail', label: '拖影',     type: 'range', min: 0,   max: 0.92, step: 0.01, def: 0.8 },
    { key: 'fly',   label: '飞行速度', type: 'range', min: 0.6, max: 1.8,  step: 0.05, def: 1 }
  ]
};

/* ---- 统一「震动」开关：宿主在 ready 后同步读取 ---- */
window.__liziShake = true;
if (!window.__stagePanel.items.some(function (it) { return it.key === 'shake'; })) {
  window.__stagePanel.items.push({ key: 'shake', label: '震动', type: 'switch', def: true });
}
addEventListener('message', function (e) {
  var d = e.data;
  if (!d || d.__c100 !== 1 || d.type !== 'setting' || !d.payload) return;
  if (d.payload.key === 'shake') window.__liziShake = d.payload.value !== false;
});

/* ---------- ready ---------- */
var readySent = false;
function sendReady() {
  if (readySent) return;
  readySent = true;
  try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) {}
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ---------- 报错限流 ---------- */
var lastErrAt = 0;
function errLog(e) {
  S.err = String((e && (e.message || e)) || e);
  var now = performance.now();
  if (now - lastErrAt > 1000) {
    lastErrAt = now;
    try { console.error(e); } catch (_) {}
  }
}

/* ---------- DOM ---------- */
var cv = document.getElementById("cv");
var elNow = document.getElementById("now");
var elTtl = document.getElementById("ttl");
var elArt = document.getElementById("art");
var elClock = document.getElementById("clock");
var elBarIn = document.querySelector("#bar > i");
var elFb = document.getElementById("fb");

var W = 1440, H = 900;
function measure() {
  var w = window.innerWidth || 1440, h = window.innerHeight || 900;
  if (!isFinite(w) || w <= 0) w = 1440;
  if (!isFinite(h) || h <= 0) h = 900;
  W = w; H = h;
}
measure();
addEventListener("resize", function () { measure(); resizeGL(); });

/* ---------- 歌词工具 ---------- */
function idxAt(t) {
  var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
  while (lo <= hi) {
    var m = (lo + hi) >> 1;
    if (a[m].t <= t + 0.02) { best = m; lo = m + 1; } else hi = m - 1;
  }
  return best;
}

function charTimes(t, dur, text, chars) {
  var arr = Array.from(text), n = arr.length, out = new Array(n), i;
  if (chars && chars.length) {
    var f = chars[0], ft = f ? Number(f.t) : NaN;
    var rel = isFinite(ft) && ft < t - 0.08;
    for (i = 0; i < n; i++) {
      var j = chars.length === n ? i : Math.min(chars.length - 1, Math.floor(i * chars.length / n));
      var rec = chars[j];
      var ct = rec ? Number(rec.t) : NaN;
      out[i] = isFinite(ct) ? (rel ? t + ct : ct) : null;
    }
    return out;
  }
  var d = dur > 0 ? dur : 3.4;
  for (i = 0; i < n; i++) out[i] = t + d * 0.9 * i / Math.max(1, n);
  return out;
}

function normLines(src) {
  var out = [], i;
  if (!Array.isArray(src)) return out;
  for (i = 0; i < src.length; i++) {
    var l = src[i];
    if (!l || typeof l !== "object") continue;
    var t = Number(l.t); if (!isFinite(t)) t = 0;
    var d = Number(l.dur); if (!isFinite(d)) d = 0;
    var text = l.text == null ? "" : String(l.text);
    if (!text) continue;
    var chars = (Array.isArray(l.chars) && l.chars.length) ? l.chars : null;
    out.push({ t: t, dur: d, text: text, chars: chars, ct: charTimes(t, d, text, chars) });
  }
  out.sort(function (a, b) { return a.t - b.t; });
  return out;
}

/* ---------- 消息 ---------- */
addEventListener("message", function (ev) {
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init") {
      var song = p.song || {};
      SONG.name = song.name ? String(song.name) : "";
      var ar = song.artists;
      SONG.artists = Array.isArray(ar) ? ar.filter(Boolean).join(" / ") : (ar ? String(ar) : "");
      DUR = Number(p.duration); if (!isFinite(DUR) || DUR < 0) DUR = 0;

      if (Array.isArray(p.accent) && p.accent.length >= 3) {
        var a0 = Math.round(Number(p.accent[0])), a1 = Math.round(Number(p.accent[1])), a2 = Math.round(Number(p.accent[2]));
        if (!isFinite(a0)) a0 = 0; if (!isFinite(a1)) a1 = 0; if (!isFinite(a2)) a2 = 0;
        a0 = Math.max(0, Math.min(255, a0)); a1 = Math.max(0, Math.min(255, a1)); a2 = Math.max(0, Math.min(255, a2));
        ACC = (a0 + a1 + a2 < 24) ? [16, 16, 224] : [a0, a1, a2];
      } else {
        ACC = [16, 16, 224];
      }

      S.lines = normLines(p.lines);
      S.playing = typeof p.playing === "boolean" ? p.playing : true;
      curIdx = -2;
      if (GL_OK) applyAccent();
      updateHudNow();
      if (!GL_OK) updateFallback();
    } else if (d.type === "tick") {
      var t = Number(p.time);
      if (isFinite(t)) S.t = t;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "beat") {
      var lv = Number(p.level); if (!isFinite(lv)) lv = 0;
      if (S.playing && !RM && T - lastKickAt > 1.25) {
        lastKickAt = T;
        whip = Math.min(1, whip + (0.06 + lv * 0.28) * (0.4 + P.sway));
      }
    } else if (d.type === "setting") {
      var sk = p.key, sv = Number(p.value);
      if (sk in P && isFinite(sv)) {
        P[sk] = sv;
        if (sk === "trail" && matMix) matMix.uniforms.k.value = RM ? 0 : P.trail;
      }
    } else if (d.type === "live") {
      var bl = Number(p.level); if (isFinite(bl)) LIVE.level = Math.max(0, Math.min(1, bl));
      var bb = Number(p.bass); if (isFinite(bb)) LIVE.bass = Math.max(0, Math.min(1, bb));
      if (typeof p.playing === "boolean") S.playing = p.playing;
    }
  } catch (e) { errLog(e); }
});

/* ---------- HUD ---------- */
function fmt(t) {
  if (!isFinite(t) || t < 0) t = 0;
  var m = Math.floor(t / 60), s = Math.floor(t % 60);
  return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
}
function updateHudNow() {
  elTtl.textContent = SONG.name || "";
  elArt.textContent = SONG.artists || "";
  elNow.style.display = (SONG.name || SONG.artists) ? "" : "none";
}
function updateHud() {
  elClock.textContent = fmt(S.t) + (DUR > 1 ? "  /  " + fmt(DUR) : "");
  var f = DUR > 1 ? Math.max(0, Math.min(1, S.t / DUR)) : 0;
  elBarIn.style.width = (f * 100).toFixed(2) + "%";
}

/* ---------- 降级 ---------- */
function updateFallback() {
  if (GL_OK) return;
  var i = S.idx;
  var txt = (i >= 0 && S.lines[i]) ? S.lines[i].text : "";
  elFb.style.display = "flex";
  elFb.textContent = txt || (SONG.name || "");
}

/* ============================================================
   3D
   ============================================================ */
var renderer, scene, camera, lyricRoot, wordmark;
var quadScene, quadCam, quad, matMix, matCopy;
var rtScene = null, accA = null, accB = null, accRead = null, accWrite = null;
var T = 0, lastNow = performance.now(), curIdx = -2, cur = null;
var idleVis = 1, idleTarget = 1, idleUsed = false;
var accentMats = [];
var LIVE = { level: 0, bass: 0 };
var sizeV = null;
var whip = 0, settleAt = -9;

var UP, FWD, RGT, UPV, _p, _look, _v1, _v2, _v3;
var station = null, stationPrimed = false;
var flight = null;
var heading = null, prevP = null;

var dotTex = null, props = [], dots = [], growers = [], retired = [];
var propCanvas = [];

function initGL() {
  if (typeof THREE === "undefined") throw new Error("three not loaded");
  if (GL_OK) return;

  THREE.ColorManagement.enabled = false;

  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false;
  renderer.setClearColor(0xffffff, 1);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 1, 0.08, 400);
  camera.position.set(0, 0.2, 15);
  lyricRoot = new THREE.Group();
  scene.add(lyricRoot);
  sizeV = new THREE.Vector2();

  UP = new THREE.Vector3(0, 1, 0);
  FWD = new THREE.Vector3();
  RGT = new THREE.Vector3();
  UPV = new THREE.Vector3();
  _p = new THREE.Vector3(); _look = new THREE.Vector3();
  _v1 = new THREE.Vector3(); _v2 = new THREE.Vector3(); _v3 = new THREE.Vector3();

  heading = new THREE.Vector3(0, 0, -1);
  prevP = new THREE.Vector3(0, 0, 0);

  station = {
    p: new THREE.Vector3(0, 0.1, 0),
    q: new THREE.Quaternion(),
    normal: new THREE.Vector3(0, 0, 1),
    up: new THREE.Vector3(0, 1, 0),
    right: new THREE.Vector3(1, 0, 0),
    camPos: new THREE.Vector3(0, 0.1, 13.6),
    dist: 13.6,
    fov: 42
  };

  flight = {
    t: 1, dur: 1.25,
    p0: new THREE.Vector3(), p1: new THREE.Vector3(),
    q0: new THREE.Quaternion(), q1: new THREE.Quaternion()
  };

  quadScene = new THREE.Scene();
  quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  quadScene.add(quad);

  var VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  matMix = new THREE.ShaderMaterial({
    uniforms: { tCur: { value: null }, tPrev: { value: null }, k: { value: RM ? 0 : P.trail } },
    vertexShader: VS,
    fragmentShader: "uniform sampler2D tCur; uniform sampler2D tPrev; uniform float k; varying vec2 vUv;\n" +
      "void main(){ vec3 c = texture2D(tCur, vUv).rgb; vec3 p = texture2D(tPrev, vUv).rgb; gl_FragColor = vec4(mix(c, p, k), 1.0); }",
    depthTest: false, depthWrite: false
  });
  matCopy = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: VS,
    fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv;\nvoid main(){ gl_FragColor = texture2D(tDiffuse, vUv); }",
    depthTest: false, depthWrite: false
  });

  buildAmbient();
  buildGrowers();
  buildWordmark();
  buildLiziSolo();

  resizeGL();
  GL_OK = true;
  applyAccent();
  elFb.style.display = "none";
  updateHudNow();
  curIdx = -2;

  window.__629setK = function (v) { if (matMix) matMix.uniforms.k.value = +v; return matMix ? matMix.uniforms.k.value : -1; };
  window.__629cam = function () {
    return [camera.position.x, camera.position.y, camera.position.z, flight.t, settleAt, T];
  };
  window.__629meshes = function () {
    var out = [], v = new THREE.Vector3();
    scene.traverse(function (o) {
      if (o.isMesh) {
        o.getWorldPosition(v);
        out.push({
          map: !!(o.material && o.material.map),
          p: [+v.x.toFixed(1), +v.y.toFixed(1), +v.z.toFixed(1)],
          s: [+o.scale.x.toFixed(2), +o.scale.y.toFixed(2)],
          op: o.material ? +o.material.opacity.toFixed(2) : -1
        });
      }
    });
    return out;
  };
  window.__629dbg = function () {
    return {
      station: station ? {
        p: [+station.p.x.toFixed(1), +station.p.y.toFixed(1), +station.p.z.toFixed(1)],
        n: [+station.normal.x.toFixed(2), +station.normal.y.toFixed(2), +station.normal.z.toFixed(2)],
        dist: +station.dist.toFixed(1)
      } : null,
      cam: [+camera.position.x.toFixed(1), +camera.position.y.toFixed(1), +camera.position.z.toFixed(1)],
      flight: +flight.t.toFixed(2),
      cur: cur ? { idx: cur.idx, chars: cur.chars.length, em: +cur.em.toFixed(2) } : null,
      retired: retired.length,
      props: props.length,
      growers: growers.length,
      growN: growers.map(function (g) { return g.n; }),
      rows: cur ? cur.rows.length : 0,
      lizi: !!(liziSolo && liziSolo.visible),
      P: { rate: P.rate, sway: P.sway, tilt: P.tilt, trail: P.trail, fly: P.fly },
      k: +matMix.uniforms.k.value.toFixed(3)
    };
  };
}

/* ---------- 站点 ---------- */
function buildStationBasis(n, roll) {
  var up = UP.clone();
  if (Math.abs(n.dot(up)) > 0.9) up.set(1, 0, 0);
  var r = new THREE.Vector3().crossVectors(up, n).normalize();
  up.crossVectors(n, r).normalize();
  var q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, up, n));
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
  return q;
}

function faceQuat(pos, target, up) {
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, target, up));
}

function nextStation() {
  var a = (Math.random() - 0.5) * 1.35;
  heading.applyAxisAngle(UP, a);
  heading.y += (Math.random() - 0.5) * 0.20;
  heading.normalize();

  var step = 24 + Math.random() * 12;
  var p = prevP.clone()
    .addScaledVector(heading, step)
    .addScaledVector(UP, (Math.random() - 0.5) * 7);
  prevP.copy(p);

  var n = heading.clone().multiplyScalar(-1);
  n.x += (Math.random() - 0.5) * 0.4;
  n.y += (Math.random() - 0.5) * 0.35;
  n.z += (Math.random() - 0.5) * 0.4;
  n.normalize();

  var rolls = [0, 0, 0, 0, Math.PI / 2, -Math.PI / 2, Math.PI];
  var q = buildStationBasis(n, rolls[(Math.random() * rolls.length) | 0] * P.tilt);

  station.p.copy(p);
  station.q.copy(q);
  station.normal.copy(n);
  station.up.set(0, 1, 0).applyQuaternion(q);
  station.right.set(1, 0, 0).applyQuaternion(q);
  station.dist = 12.6 + Math.random() * 2.2;
  station.fov = 40 + Math.random() * 6;
  station.camPos.copy(p)
    .addScaledVector(station.normal, station.dist)
    .addScaledVector(station.right, (Math.random() - 0.5) * 2.2)
    .addScaledVector(station.up, (Math.random() - 0.5) * 1.6);
}

function flyTo(first) {
  if (first) {
    camera.position.copy(station.camPos);
    camera.up.copy(station.up);
    camera.lookAt(station.p);
    camera.fov = station.fov;
    camera.updateProjectionMatrix();
    flight.t = 1;
    settleAt = T;
    return;
  }
  flight.p0.copy(camera.position);
  flight.q0.copy(camera.quaternion);
  flight.p1.copy(station.camPos);
  flight.q1.copy(faceQuat(station.camPos, station.p, station.up));
  flight.f0 = camera.fov;
  flight.f1 = station.fov;
  flight.dur = (1.0 + Math.min(0.25, station.dist * 0.01)) / Math.max(0.5, P.fly);
  flight.t = 0;
}

function easeIO(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

function updateCamera(dt) {
  var driftT = T;

  if (flight.t < 1) {
    flight.t = Math.min(1, flight.t + dt / flight.dur);
    var e = easeIO(flight.t);
    camera.position.lerpVectors(flight.p0, flight.p1, e);
    camera.quaternion.slerpQuaternions(flight.q0, flight.q1, e);
    var nf = flight.f0 + (flight.f1 - flight.f0) * e;
    if (Math.abs(camera.fov - nf) > 0.01) {
      camera.fov = nf;
      camera.updateProjectionMatrix();
    }
    if (flight.t >= 1) settleAt = T;
  } else {
    /* 落位后把推近和漂移用 0.45s 淡入，避免飞行结束那一帧往前跳一下 */
    var settle = Math.min(1, Math.max(0, (T - settleAt) * 2.2));
    var push = cur ? Math.min(4.2, (T - cur.born) * 1.05) * settle : 0;
    var rr = P.rate, dw = P.sway * settle;
    _p.copy(station.camPos)
      .addScaledVector(station.right, Math.sin(driftT * 0.31 * rr + 1.1) * 0.55 * dw)
      .addScaledVector(station.up, Math.sin(driftT * 0.23 * rr + 0.4) * 0.36 * dw)
      .addScaledVector(station.normal, -push);
    camera.position.copy(_p);
    camera.up.copy(station.up);
    _look.copy(station.p)
      .addScaledVector(station.right, Math.sin(driftT * 0.19 * rr + 2.2) * 0.28 * dw)
      .addScaledVector(station.up, Math.cos(driftT * 0.17 * rr + 0.9) * 0.20 * dw);
    camera.lookAt(_look);
  }

  if (whip > 0.001 && !RM && window.__liziShake !== false) {
    camera.position.addScaledVector(station.right, Math.sin(T * 11.7) * 0.55 * whip);
    camera.position.addScaledVector(station.up, Math.cos(T * 14.3) * 0.42 * whip);
    camera.rotateZ(Math.sin(T * 8.3) * 0.04 * whip);
    whip *= Math.exp(-dt * 4.0);
  } else {
    whip = 0;
  }
}

/* ============================================================
   环境：波点 / 图卡 / 丝带 / 圆环
   ============================================================ */
function circleTexture() {
  var c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  var x = c.getContext("2d");
  var g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.62, "rgba(255,255,255,1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.beginPath(); x.arc(32, 32, 31, 0, TAU); x.fill();
  return new THREE.CanvasTexture(c);
}

function halftoneCanvas(n, alpha) {
  var c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  var x = c.getContext("2d");
  var step = 512 / n, i, j;
  for (j = 0; j < n; j++) {
    for (i = 0; i < n; i++) {
      var v = Math.sin((i + 0.5) / n * Math.PI) * Math.sin((j + 0.5) / n * Math.PI);
      var r = step * (0.10 + 0.34 * v);
      x.fillStyle = "rgba(10,10,10," + (alpha * (0.18 + 0.82 * v)).toFixed(3) + ")";
      x.beginPath();
      x.arc(i * step + step / 2, j * step + step / 2, r, 0, TAU);
      x.fill();
    }
  }
  return c;
}

function crossCanvas() {
  var c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  var x = c.getContext("2d");
  x.strokeStyle = "rgba(10,10,10,0.85)";
  x.lineWidth = 5;
  x.beginPath(); x.moveTo(64, 10); x.lineTo(64, 118); x.stroke();
  x.beginPath(); x.moveTo(10, 64); x.lineTo(118, 64); x.stroke();
  return c;
}

function plainCanvas(text, color, px) {
  var c = document.createElement("canvas");
  var x = c.getContext("2d");
  x.font = "700 " + px + "px " + FONT;
  var w = Math.ceil(x.measureText(text).width) + px * 0.5;
  var h = Math.ceil(px * 1.45);
  c.width = Math.max(8, w); c.height = Math.max(8, h);
  x = c.getContext("2d");
  x.font = "700 " + px + "px " + FONT;
  x.fillStyle = color;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text, c.width / 2, c.height / 2);
  return c;
}

function arcCanvas(text, color, px, cw, ch) {
  var c = document.createElement("canvas");
  c.width = cw; c.height = ch;
  var x = c.getContext("2d");
  var font = "900 " + px + "px " + FONT;
  x.font = font;
  var chars = Array.from(text), widths = [], total = 0, i;
  for (i = 0; i < chars.length; i++) {
    var w = x.measureText(chars[i]).width;
    widths.push(w);
    total += w;
  }
  var R = total * 1.45;
  var span = total / R;
  var cy = ch * 0.55 - R;
  var cx = cw / 2;
  x.fillStyle = color;
  x.textAlign = "center";
  x.textBaseline = "middle";
  var acc = 0;
  for (i = 0; i < chars.length; i++) {
    var mid = acc + widths[i] / 2;
    var a = -span / 2 + mid / R;
    var gx = cx + R * Math.sin(a);
    var gy = cy + R * Math.cos(a);
    x.save();
    x.translate(gx, gy);
    x.rotate(-a);
    x.fillText(chars[i], 0, 0);
    x.restore();
    acc += widths[i];
  }
  return c;
}

function chartCanvas() {
  var c = document.createElement("canvas");
  c.width = 768; c.height = 512;
  var x = c.getContext("2d");
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, 768, 512);
  var cols = ["#e6007a", "#ff2d2d", "#1b1be0", "#00c853", "#00e5ff", "#ffd200", "#111111", "#ffffff"];
  var cw = 96, chh = 64, r, i;
  for (r = 0; r < 4; r++) {
    for (i = 0; i < 8; i++) {
      x.fillStyle = cols[(i + r) % 8];
      x.fillRect(i * cw, r * chh, cw, chh);
    }
  }
  for (r = 0; r < 4; r++) {
    for (i = 0; i < 4; i++) {
      x.fillStyle = ((i + r) % 2) ? "#111111" : "#ffffff";
      x.fillRect(i * 48, 256 + r * 48, 48, 48);
    }
  }
  for (i = 0; i < 8; i++) {
    var v = Math.round(255 * i / 7);
    x.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
    x.fillRect(192 + i * 36, 256, 36, 192);
  }
  x.strokeStyle = "rgba(0,0,0,.25)";
  x.lineWidth = 2;
  for (i = 0; i <= 8; i++) {
    x.beginPath(); x.moveTo(i * 96, 0); x.lineTo(i * 96, 512); x.stroke();
  }
  for (i = 0; i <= 8; i++) {
    x.beginPath(); x.moveTo(0, i * 64); x.lineTo(768, i * 64); x.stroke();
  }
  return c;
}

/* 随机 emoji 小元素 */
var EMOJIS = ["🎵", "🎧", "💿", "🎚", "🎛", "🔈", "🔉", "🔥", "⚡", "🌀", "🌙", "☁", "🎶", "🎤"];

function emojiCanvas() {
  var c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  var x = c.getContext("2d");
  x.font = "190px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(EMOJIS[(Math.random() * EMOJIS.length) | 0], 128, 140);
  return c;
}

function emojiTex() {
  var t = new THREE.CanvasTexture(emojiCanvas());
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

function emojiMesh(h) {
  return new THREE.Mesh(new THREE.PlaneGeometry(h, h), new THREE.MeshBasicMaterial({
    map: emojiTex(), transparent: true, depthWrite: false, opacity: 0.95
  }));
}

function canvasMesh(canvas, h, opacity, transparent) {
  var tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  var mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: transparent !== false, depthWrite: false,
    opacity: opacity == null ? 1 : opacity
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(h * canvas.width / canvas.height, h), mat);
}

function addProp(o) {
  o.frustumCulled = false;
  props.push(o);
  scene.add(o);
  return o;
}

function placeAhead(o, minD, maxD) {
  camera.getWorldDirection(FWD);
  RGT.set(1, 0, 0).applyQuaternion(camera.quaternion);
  UPV.set(0, 1, 0).applyQuaternion(camera.quaternion);
  var d = minD + Math.random() * (maxD - minD);
  o.position.copy(camera.position)
    .addScaledVector(FWD, d)
    .addScaledVector(RGT, (Math.random() - 0.5) * d * 1.15)
    .addScaledVector(UPV, (Math.random() - 0.5) * d * 0.66);
  o.rotation.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 0.7);
}

function addRibbon(pts, radius, color) {
  var v = [], i;
  for (i = 0; i < pts.length; i++) v.push(new THREE.Vector3(pts[i][0], pts[i][1], pts[i][2]));
  var curve = new THREE.CatmullRomCurve3(v);
  var m = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, radius, 8, false), new THREE.MeshBasicMaterial({ color: color }));
  addProp(m);
  m.userData.ribbon = true;
  placeAhead(m, 16, 40);
}

function buildAmbient() {
  dotTex = circleTexture();

  var i;
  /* 波点云 */
  for (i = 0; i < 2; i++) {
    var n = i === 0 ? 420 : 200;
    var arr = new Float32Array(n * 3);
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    var pm = new THREE.PointsMaterial({
      size: i === 0 ? 0.30 : 0.55,
      map: dotTex,
      color: 0x0b0b0b,
      transparent: true,
      opacity: i === 0 ? 0.55 : 0.72,
      depthWrite: false,
      sizeAttenuation: true,
      alphaTest: 0.04
    });
    var pts = new THREE.Points(g, pm);
    pts.frustumCulled = false;
    scene.add(pts);
    dots.push({ pts: pts, arr: arr, n: n });
    for (var k = 0; k < n; k++) {
      arr[k * 3] = (Math.random() - 0.5) * 90;
      arr[k * 3 + 1] = (Math.random() - 0.5) * 50;
      arr[k * 3 + 2] = 20 - Math.random() * 110;
    }
  }

  /* 半调网点卡片 */
  var ht1 = canvasMesh(halftoneCanvas(16, 0.9), 4.2, 1);
  addProp(ht1); placeAhead(ht1, 14, 34);
  var ht2 = canvasMesh(halftoneCanvas(26, 0.6), 3.0, 1);
  addProp(ht2); placeAhead(ht2, 18, 44);

  /* 色卡 */
  var chart = canvasMesh(chartCanvas(), 2.9, 0.95);
  addProp(chart); placeAhead(chart, 16, 38);

  /* 文字标签 */
  var lab1 = canvasMesh(plainCanvas("MOTION PATH", "#141414", 110), 0.5, 0.9);
  addProp(lab1); placeAhead(lab1, 12, 30);
  /* 随机 emoji */
  for (i = 0; i < 2; i++) {
    var em = emojiMesh(2.3);
    em.userData.emoji = true;
    addProp(em); placeAhead(em, 12, 34);
    em.rotation.set((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5);
  }


  /* 十字标 */
  var cr = crossCanvas();
  for (i = 0; i < 3; i++) {
    var cm = canvasMesh(cr, 0.5, 0.8);
    addProp(cm); placeAhead(cm, 10, 36);
  }

  /* 细横线 */
  for (i = 0; i < 2; i++) {
    var rule = new THREE.Mesh(new THREE.PlaneGeometry(9 + Math.random() * 8, 0.012), new THREE.MeshBasicMaterial({ color: 0x0b0b0b }));
    addProp(rule); placeAhead(rule, 10, 34);
  }

  /* 圆环 */
  for (i = 0; i < 2; i++) {
    var rr = 4 + Math.random() * 4;
    var ringMat = new THREE.LineBasicMaterial({ color: i === 0 ? 0x1414e0 : 0x0b0b0b, transparent: true, opacity: i === 0 ? 0.6 : 0.35 });
    if (i === 0) accentMats.push(ringMat);
    var pts2 = [];
    for (var qq = 0; qq <= 120; qq++) {
      var aa = qq / 120 * TAU;
      pts2.push(new THREE.Vector3(Math.cos(aa) * rr, Math.sin(aa) * rr, 0));
    }
    var ringObj = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts2), ringMat);
    addProp(ringObj); placeAhead(ringObj, 14, 36);
  }

  /* 粗黄丝带 */
  addRibbon([[-17, -8, 0], [-9, -2, 0], [-2, 3, 0], [6, 7, 0], [14, 0, 0], [20, -7, 0]], 0.17, 0xf2e400);
  addRibbon([[-15, 7, 0], [-6, 9, 0], [3, 4, 0], [12, 6, 0], [19, 0, 0]], 0.09, 0xf2e400);
  addRibbon([[-18, -2, 0], [-9, -5, 0], [-2, -6, 0], [7, -4, 0], [16, -8, 0]], 0.055, 0x0b0b0b);
}

function updateAmbient(dt) {
  camera.getWorldDirection(FWD);
  RGT.set(1, 0, 0).applyQuaternion(camera.quaternion);
  UPV.set(0, 1, 0).applyQuaternion(camera.quaternion);

  var i, k;
  for (i = 0; i < props.length; i++) {
    var o = props[i];
    var dx = o.position.x - camera.position.x;
    var dy = o.position.y - camera.position.y;
    var dz = o.position.z - camera.position.z;
    var along = dx * FWD.x + dy * FWD.y + dz * FWD.z;
    if (along < -16 || (dx * dx + dy * dy + dz * dz) > 110 * 110) {
      placeAhead(o, 22, 55);
      if (o.userData.emoji) {
        if (o.material.map) o.material.map.dispose();
        o.material.map = emojiTex();
        o.material.needsUpdate = true;
        o.rotation.set((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5);
      }
    } else {
      o.rotation.z += dt * 0.06;
    }
  }

  for (i = 0; i < dots.length; i++) {
    var d = dots[i], a = d.arr, n = d.n;
    for (k = 0; k < n; k++) {
      var px = a[k * 3], py = a[k * 3 + 1], pz = a[k * 3 + 2];
      var rx = px - camera.position.x, ry = py - camera.position.y, rz = pz - camera.position.z;
      var al = rx * FWD.x + ry * FWD.y + rz * FWD.z;
      var dist2 = rx * rx + ry * ry + rz * rz;
      if (al < -22 || dist2 > 95 * 95) {
        var nd = 24 + Math.random() * 55;
        a[k * 3] = camera.position.x + FWD.x * nd + RGT.x * (Math.random() - 0.5) * 62 + UPV.x * (Math.random() - 0.5) * 38;
        a[k * 3 + 1] = camera.position.y + FWD.y * nd + RGT.y * (Math.random() - 0.5) * 62 + UPV.y * (Math.random() - 0.5) * 38;
        a[k * 3 + 2] = camera.position.z + FWD.z * nd + RGT.z * (Math.random() - 0.5) * 62 + UPV.z * (Math.random() - 0.5) * 38;
      }
    }
    d.pts.geometry.attributes.position.needsUpdate = true;
  }
}

/* ---------- 生长的线 ---------- */
function makeGrower(color, opacity) {
  var MAX = 460;
  var arr = new Float32Array(MAX * 3);
  var g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  g.setDrawRange(0, 0);
  var mat = new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: opacity });
  var line = new THREE.Line(g, mat);
  line.frustumCulled = false;
  scene.add(line);
  var o = {
    arr: arr, geo: g, mat: mat, line: line,
    n: 0, max: MAX, head: new THREE.Vector3(), dir: new THREE.Vector3(),
    ang: Math.random() * TAU, tilt: (Math.random() - 0.5) * 0.6,
    seed: Math.random() * 100, baseOp: opacity, fade: 1, step: 0.16, state: 0
  };
  spawnGrower(o, true);
  return o;
}

function spawnGrower(o, initial) {
  camera.getWorldDirection(FWD);
  RGT.set(1, 0, 0).applyQuaternion(camera.quaternion);
  UPV.set(0, 1, 0).applyQuaternion(camera.quaternion);
  var d = initial ? (6 + Math.random() * 26) : (3 + Math.random() * 12);
  o.head.copy(camera.position)
    .addScaledVector(FWD, d + 4)
    .addScaledVector(RGT, (Math.random() - 0.5) * 26)
    .addScaledVector(UPV, (Math.random() - 0.5) * 16);
  o.ang = Math.random() * TAU;
  o.tilt = (Math.random() - 0.5) * 0.8;
  o.n = 0;
  o.fade = 1;
  o.state = 0;
  o.mat.opacity = o.baseOp;
  o.geo.setDrawRange(0, 0);
  o.seed = Math.random() * 100;
}

function buildGrowers() {
  var i;
  for (i = 0; i < 6; i++) {
    var o = makeGrower(0x0b0b0b, i < 3 ? 0.55 : 0.38);
    if (i < 3) {
      accentMats.push(o.mat);
      o.isAcc = true;
    }
    if (i === 5) { o.mat.color.setHex(0xf2e400); o.mat.opacity = 0.85; o.baseOp = 0.85; }
    growers.push(o);
  }
}

function updateGrowers(dt) {
  var i, k;
  for (i = 0; i < growers.length; i++) {
    var g = growers[i];

    if (g.n < g.max) {
      for (k = 0; k < 2 && g.n < g.max; k++) {
        var L = g.n * g.step;
        g.ang += (Math.sin(L * 0.085 + g.seed) * 0.055 + 0.010) * Math.min(1, L * 0.08);
        g.tilt += Math.sin(L * 0.061 + g.seed * 1.7) * 0.032;
        if (g.tilt > 1.0) g.tilt = 1.0;
        if (g.tilt < -1.0) g.tilt = -1.0;
        var ct = Math.cos(g.tilt);
        g.dir.set(ct * Math.cos(g.ang), Math.sin(g.tilt), ct * Math.sin(g.ang));
        g.head.addScaledVector(g.dir, g.step);
        g.arr[g.n * 3] = g.head.x;
        g.arr[g.n * 3 + 1] = g.head.y;
        g.arr[g.n * 3 + 2] = g.head.z;
        g.n++;
      }
      g.geo.setDrawRange(0, g.n);
      g.geo.attributes.position.needsUpdate = true;
      g.state = 0;
    } else {
      g.state = 1;
      g.fade -= dt * 0.42;
      g.mat.opacity = g.baseOp * Math.max(0, g.fade);
      if (g.fade <= 0) spawnGrower(g, false);
    }
  }
}

function respawnGrowersNear(p) {
  for (var i = 0; i < growers.length; i++) {
    if (growers[i].state === 1) continue;
    if (i < 2) {
      var g = growers[i];
      g.head.copy(p).add(_v1.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 6));
      g.ang = Math.random() * TAU;
      g.tilt = (Math.random() - 0.5) * 0.9;
      g.n = 0;
      g.fade = 1;
      g.state = 0;
      g.mat.opacity = g.baseOp;
      g.geo.setDrawRange(0, 0);
    }
  }
}

/* ---------- 待机字 ---------- */
function buildWordmark() {
  wordmark = canvasMesh(arcCanvas("motion path", "#0b0b0b", 300, 2048, 1024), 7.0, 1);
  wordmark.renderOrder = 5;
  scene.add(wordmark);
}

/* ---------- LIZI 板：稀有元素，一首歌最多一两块 ---------- */
var liziSolo = null, liziAt = -99;

function buildLiziSolo() {
  liziSolo = canvasMesh(plainCanvas("LIZI", "#0b0b0b", 300), 2.4, 1);
  liziSolo.visible = false;
  scene.add(liziSolo);
}

function maybeLizi() {
  if (!liziSolo) return;
  liziSolo.visible = false;
  if (T - liziAt < 26) return;
  if (Math.random() > 0.24) return;
  liziAt = T;
  liziSolo.visible = true;
  liziSolo.position.copy(station.p)
    .addScaledVector(station.normal, -(21 + Math.random() * 9))
    .addScaledVector(station.right, (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 5))
    .addScaledVector(station.up, (Math.random() - 0.5) * 6);
  liziSolo.quaternion.copy(station.q);
}

function updateIdle(dt) {
  idleVis += (idleTarget - idleVis) * Math.min(1, dt * 3.2);
  if (!wordmark) return;
  wordmark.visible = idleVis > 0.012;
  wordmark.material.opacity = idleVis;
  if (!wordmark.visible) return;
  var visH = 2 * 14 * Math.tan(camera.fov * Math.PI / 360);
  var visW = visH * camera.aspect;
  var sc = Math.min(1, visW / 17.5) * (1 + (1 - idleVis) * 0.06);
  wordmark.scale.set(sc, sc, 1);
  camera.getWorldDirection(FWD);
  wordmark.position.copy(camera.position).addScaledVector(FWD, 14);
  wordmark.quaternion.copy(camera.quaternion);
}

/* ============================================================
   歌词
   ============================================================ */
var mctx = null;
function glyphW(ch) {
  if (!mctx) mctx = document.createElement("canvas").getContext("2d");
  mctx.font = "900 " + PX + "px " + FONT;
  var w = mctx.measureText(ch).width;
  return (Math.max(4, Math.ceil(w) + Math.ceil(PX * 0.1))) / PX;
}

function buildAtlas(chars, px) {
  var uniq = [], seen = {}, i, ch;
  for (i = 0; i < chars.length; i++) {
    ch = chars[i];
    if (ch === " " || ch === "\n") continue;
    if (!seen[ch]) { seen[ch] = 1; uniq.push(ch); }
  }
  var c = document.createElement("canvas");
  var x = c.getContext("2d");
  var font = "900 " + px + "px " + FONT;
  x.font = font;

  var met = {}, pad = 6, W2 = 1024, x0 = pad, y0 = pad, rowH = 0, H2 = 0;
  for (i = 0; i < uniq.length; i++) {
    ch = uniq[i];
    var mw = x.measureText(ch).width;
    met[ch] = { w: Math.max(4, Math.ceil(mw) + Math.ceil(px * 0.1)), h: Math.ceil(px * GLYPH_H) };
  }
  var placed = [];
  for (i = 0; i < uniq.length; i++) {
    ch = uniq[i];
    var g = met[ch];
    if (x0 + g.w + pad > W2) { x0 = pad; y0 += rowH + pad; rowH = 0; }
    placed.push({ ch: ch, x: x0, y: y0, w: g.w, h: g.h });
    x0 += g.w + pad;
    rowH = Math.max(rowH, g.h);
    H2 = Math.max(H2, y0 + g.h + pad);
  }
  H2 = Math.max(64, Math.ceil(H2));
  c.width = W2; c.height = H2;
  x = c.getContext("2d");
  x.font = font;
  x.fillStyle = "#ffffff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  for (i = 0; i < placed.length; i++) {
    var p = placed[i];
    x.fillText(p.ch, p.x + p.w / 2, p.y + p.h / 2 + px * 0.015);
  }

  var tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  var uv = {};
  for (i = 0; i < placed.length; i++) {
    var q = placed[i];
    uv[q.ch] = {
      u0: q.x / W2, u1: (q.x + q.w) / W2,
      v0: 1 - (q.y + q.h) / H2, v1: 1 - q.y / H2
    };
  }
  return { tex: tex, uv: uv };
}

function planeWithUV(u) {
  var g = new THREE.PlaneGeometry(1, 1);
  var a = g.attributes.uv;
  a.setXY(0, u.u0, u.v1);
  a.setXY(1, u.u1, u.v1);
  a.setXY(2, u.u0, u.v0);
  a.setXY(3, u.u1, u.v0);
  a.needsUpdate = true;
  return g;
}

function packRows(chars, em, maxW) {
  var rows = [], row = [], w = 0, i;
  for (i = 0; i < chars.length; i++) {
    var ch = chars[i];
    var space = (ch === " " || ch === "\n");
    var cw = space ? em * 0.42 : glyphW(ch) * em;
    if (!space && w + cw > maxW && row.length) {
      rows.push({ items: row, w: w });
      row = []; w = 0;
    }
    row.push({ ch: ch, w: cw, x: w + cw / 2, idx: i, space: space });
    w += cw;
  }
  if (row.length) rows.push({ items: row, w: w });
  return rows;
}

function buildLine(i) {
  var L = S.lines[i];
  if (!L) return;
  var chars = Array.from(L.text);

  var visH = 2 * station.dist * Math.tan(station.fov * Math.PI / 360);
  var visW = visH * camera.aspect;
  var maxRowW = visW * 0.84;

  var sumW = 0, q;
  for (q = 0; q < chars.length; q++) sumW += (chars[q] === " " ? 0.42 : glyphW(chars[q]));
  var em = Math.min(2.3, Math.max(0.52, maxRowW * 0.95 / Math.max(1, sumW)));
  var rows = packRows(chars, em, maxRowW), guard = 0;
  while (rows.length > 2 && guard++ < 8 && em > 0.42) {
    em *= 0.92;
    rows = packRows(chars, em, maxRowW);
  }

  var atlas = buildAtlas(chars, PX);
  var group = new THREE.Group();
  group.position.copy(station.p);
  group.quaternion.copy(station.q);
  lyricRoot.add(group);

  var rec = { idx: i, group: group, atlas: atlas, chars: [], rows: [], em: em, born: T };
  var rowGap = em * 1.5, ri;

  for (ri = 0; ri < rows.length; ri++) {
    var row = rows[ri];
    var yBase = rows.length > 1 ? (rows.length - 1) * rowGap / 2 - ri * rowGap : 0;
    var R = Math.max(row.w * 1.55, 6);
    var rowObj = { baseGeo: null, progGeo: null, tickGeo: null, baseMat: null, progMat: null, tickMat: null, n: 0, chars: [] };

    for (var k = 0; k < row.items.length; k++) {
      var it = row.items[k];
      if (it.space) continue;
      var cx = it.x - row.w / 2;
      var a = cx / R;
      var cool = 1 - Math.cos(a);
      var bx = R * Math.sin(a);
      var by = yBase + R * cool * 0.6;
      var bz = -R * cool * 0.28;

      var uvs = atlas.uv[it.ch];
      if (!uvs) continue;
      var geo = planeWithUV(uvs);
      var mat = new THREE.MeshBasicMaterial({
        map: atlas.tex, transparent: true, depthWrite: false,
        color: 0xb4b4b4, opacity: 0, side: THREE.DoubleSide
      });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 30;
      mesh.position.set(bx, by, bz);
      mesh.rotation.z = a;
      mesh.scale.set(it.w, em * GLYPH_H, 1);
      group.add(mesh);

      var ang = Math.random() * TAU, rad = 1.4 + Math.random() * 2.4;
      var cObj = {
        mesh: mesh, geo: geo, mat: mat,
        w: it.w, h: em * GLYPH_H,
        bx: bx, by: by, bz: bz, brz: a,
        fx: bx + Math.cos(ang) * rad,
        fy: by + Math.sin(ang) * rad * 0.72,
        fz: bz + 1.2 + Math.random() * 2.0,
        frx: (Math.random() - 0.5) * 1.3,
        fry: (Math.random() - 0.5) * 1.3,
        frz: a + (Math.random() - 0.5) * 1.0,
        t0: T + 0.018 * rec.chars.length + Math.random() * 0.08,
        ct: (L.ct && isFinite(L.ct[it.idx])) ? L.ct[it.idx] : null,
        sung: false, pop: 0
      };
      rec.chars.push(cObj);
      rowObj.chars.push(cObj);
      rowObj.n++;
    }

    if (rowObj.n) {
      var half = row.w / 2 + em * 0.5, M = 80, pts = [], s;
      for (s = 0; s <= M; s++) {
        var xx = -half + (2 * half) * s / M;
        var aa = xx / R;
        var co = 1 - Math.cos(aa);
        pts.push(new THREE.Vector3(R * Math.sin(aa), yBase + R * co * 0.6 - em * 0.92, -R * co * 0.28));
      }
      rowObj.baseGeo = new THREE.BufferGeometry().setFromPoints(pts);
      rowObj.baseMat = new THREE.LineBasicMaterial({ color: 0x1414e0, transparent: true, opacity: 0.22, depthWrite: false });
      var baseLine = new THREE.Line(rowObj.baseGeo, rowObj.baseMat);
      baseLine.renderOrder = 20;
      baseLine.frustumCulled = false;
      group.add(baseLine);
      accentMats.push(rowObj.baseMat);

      rowObj.progGeo = new THREE.BufferGeometry().setFromPoints(pts);
      rowObj.progGeo.setDrawRange(0, 0);
      rowObj.progMat = new THREE.LineBasicMaterial({ color: 0x1414e0, transparent: true, opacity: 0.95, depthWrite: false });
      var progLine = new THREE.Line(rowObj.progGeo, rowObj.progMat);
      progLine.renderOrder = 21;
      progLine.frustumCulled = false;
      group.add(progLine);
      accentMats.push(rowObj.progMat);

      var tickVerts = [];
      for (k = 0; k < row.items.length; k++) {
        var it2 = row.items[k];
        if (it2.space) continue;
        var cx2 = it2.x - row.w / 2;
        var a2 = cx2 / R;
        var co2 = 1 - Math.cos(a2);
        var tx = R * Math.sin(a2);
        var ty = yBase + R * co2 * 0.6 - em * 0.92;
        tickVerts.push(tx, ty, -R * co2 * 0.28, tx, ty - em * 0.17, -R * co2 * 0.28);
      }
      rowObj.tickGeo = new THREE.BufferGeometry();
      rowObj.tickGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickVerts, 3));
      rowObj.tickGeo.setDrawRange(0, 0);
      rowObj.tickMat = new THREE.LineBasicMaterial({ color: 0x1414e0, transparent: true, opacity: 0.9, depthWrite: false });
      var ticks = new THREE.LineSegments(rowObj.tickGeo, rowObj.tickMat);
      ticks.renderOrder = 22;
      ticks.frustumCulled = false;
      group.add(ticks);
      accentMats.push(rowObj.tickMat);
    }
    rec.rows.push(rowObj);
  }

  cur = rec;
  idleTarget = 0;
}

function retireCur() {
  if (!cur) return;
  retired.push({ group: cur.group, chars: cur.chars, rows: cur.rows, atlas: cur.atlas, age: 0 });
  cur = null;
}

function disposeRetired(r) {
  var i;
  for (i = 0; i < r.chars.length; i++) {
    if (r.chars[i].geo) r.chars[i].geo.dispose();
    if (r.chars[i].mat) r.chars[i].mat.dispose();
  }
  for (i = 0; i < r.rows.length; i++) {
    var row = r.rows[i];
    if (row.baseGeo) row.baseGeo.dispose();
    if (row.progGeo) row.progGeo.dispose();
    if (row.tickGeo) row.tickGeo.dispose();
    if (row.baseMat) row.baseMat.dispose();
    if (row.progMat) row.progMat.dispose();
    if (row.tickMat) row.tickMat.dispose();
  }
  if (r.atlas && r.atlas.tex) r.atlas.tex.dispose();
  if (r.group && r.group.parent) r.group.parent.remove(r.group);
}

function updateRetired(dt) {
  for (var i = retired.length - 1; i >= 0; i--) {
    var r = retired[i];
    r.age += dt;
    var k = Math.exp(-dt * 2.9);
    var j;
    for (j = 0; j < r.chars.length; j++) r.chars[j].mat.opacity *= k;
    for (j = 0; j < r.rows.length; j++) {
      var row = r.rows[j];
      if (row.baseMat) row.baseMat.opacity *= k;
      if (row.progMat) row.progMat.opacity *= k;
      if (row.tickMat) row.tickMat.opacity *= k;
    }
    if (r.age > 1.9) {
      disposeRetired(r);
      retired.splice(i, 1);
    }
  }
}

function updateLine(dt) {
  if (!cur) return;
  var i, k;
  for (i = 0; i < cur.chars.length; i++) {
    var c = cur.chars[i];
    var p = (T - c.t0) / 0.52;
    if (p < 0) p = 0; else if (p > 1) p = 1;
    var e = 1 - Math.pow(1 - p, 3);

    var sung = c.ct != null && S.t >= c.ct;
    if (sung && !c.sung) { c.sung = true; c.pop = 1; }
    if (c.pop > 0) { c.pop -= dt * 3.2; if (c.pop < 0) c.pop = 0; }

    c.mesh.position.set(
      c.bx + (c.fx - c.bx) * (1 - e),
      c.by + (c.fy - c.by) * (1 - e),
      c.bz + (c.fz - c.bz) * (1 - e)
    );
    c.mesh.rotation.set(c.frx * (1 - e), c.fry * (1 - e), c.brz + (c.frz - c.brz) * (1 - e));

    var sc = 1 + 0.5 * (1 - e) + 0.13 * c.pop;
    c.mesh.scale.set(c.w * sc, c.h * sc, 1);

    var v = c.sung ? 0.045 : 0.70;
    c.mat.color.setRGB(v, v, v);
    c.mat.opacity = e;
  }

  for (i = 0; i < cur.rows.length; i++) {
    var r = cur.rows[i], n = r.n, sungN = 0;
    for (k = 0; k < r.chars.length; k++) if (r.chars[k].sung) sungN++;
    if (r.progGeo) r.progGeo.setDrawRange(0, Math.min(81, Math.max(0, Math.round(80 * sungN / Math.max(1, n)) + (sungN ? 1 : 0))));
    if (r.tickGeo) r.tickGeo.setDrawRange(0, sungN * 2);
  }
}

function onLine(i) {
  var has = (i >= 0 && S.lines[i]);
  if (!has) {
    retireCur();
    if (liziSolo) liziSolo.visible = false;
    idleTarget = 1;
    if (!GL_OK) updateFallback();
    return;
  }
  idleTarget = 0;
  if (!GL_OK) { updateFallback(); return; }

  retireCur();
  var wasFirst = !stationPrimed;
  if (!wasFirst) nextStation();
  stationPrimed = true;
  buildLine(i);
  flyTo(wasFirst);
  respawnGrowersNear(station.p);
  maybeLizi();
}

/* ---------- 渲染 ---------- */
function resizeGL() {
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();

  renderer.getDrawingBufferSize(sizeV);
  var rw = Math.max(2, Math.floor(sizeV.x)), rh = Math.max(2, Math.floor(sizeV.y));

  if (rtScene) rtScene.dispose();
  if (accA) accA.dispose();
  if (accB) accB.dispose();

  rtScene = new THREE.WebGLRenderTarget(rw, rh, {
    depthBuffer: true, samples: 4,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
  });
  accA = new THREE.WebGLRenderTarget(rw, rh, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  accB = new THREE.WebGLRenderTarget(rw, rh, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  accRead = accA; accWrite = accB;

  renderer.setRenderTarget(accA); renderer.setClearColor(0xffffff, 1); renderer.clear(true, false, false);
  renderer.setRenderTarget(accB); renderer.clear(true, false, false);
  renderer.setRenderTarget(null);

  if (GL_OK && cur) {
    var ix = cur.idx;
    retireCur();
    buildLine(ix);
  }
}

function renderGL() {
  if (!GL_OK) return;
  renderer.setRenderTarget(rtScene);
  renderer.setClearColor(0xffffff, 1);
  renderer.clear(true, true, true);
  renderer.render(scene, camera);

  matMix.uniforms.tCur.value = rtScene.texture;
  matMix.uniforms.tPrev.value = accRead.texture;
  quad.material = matMix;
  renderer.setRenderTarget(accWrite);
  renderer.render(quadScene, quadCam);

  matCopy.uniforms.tDiffuse.value = accWrite.texture;
  quad.material = matCopy;
  renderer.setRenderTarget(null);
  renderer.render(quadScene, quadCam);

  var tmp = accRead; accRead = accWrite; accWrite = tmp;
}

function applyAccent() {
  if (!GL_OK) return;
  var c = new THREE.Color(ACC[0] / 255, ACC[1] / 255, ACC[2] / 255);
  for (var i = 0; i < accentMats.length; i++) {
    if (accentMats[i] && accentMats[i].color) accentMats[i].color.copy(c);
  }
}

/* ---------- 交互转发 ---------- */
var lastActAt = 0;
function act() {
  var now = performance.now();
  if (now - lastActAt < 160) return;
  lastActAt = now;
  try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
}
addEventListener("mousemove", act, { passive: true });
addEventListener("pointerdown", act, { passive: true });
addEventListener("wheel", act, { passive: true });
addEventListener("keydown", function (e) {
  if (e.code === "Space" || e.key === " ") {
    try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch (_) {}
  }
});

/* ---------- 主循环 ---------- */
function tick(now) {
  var js0 = performance.now();
  var dt = (now - lastNow) / 1000;
  lastNow = now;
  if (!isFinite(dt) || dt < 0) dt = 0.016;
  if (dt > 0.1) dt = 0.1;
  T += dt;

  try {
    if (S.playing) S.t += dt;

    var i = idxAt(S.t);
    if (i !== curIdx) {
      curIdx = i;
      S.idx = i;
      onLine(i);
    }

    if (GL_OK) {
      updateCamera(dt);
      updateAmbient(dt);
      updateGrowers(dt);
      updateLine(dt);
      updateRetired(dt);
      updateIdle(dt);
      renderGL();
    }

    updateHud();
    S.frames++;
  } catch (e) { errLog(e); }

  S.js = performance.now() - js0;
  requestAnimationFrame(tick);
}

requestAnimationFrame(function () {
  setTimeout(function () {
    try { initGL(); } catch (e) { errLog(e); updateFallback(); }
  }, 40);
});
requestAnimationFrame(tick);

})();
