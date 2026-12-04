

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '隧道远光灯',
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
     0. 自检口与全局状态（最外层、无条件）
     ============================================================ */
  var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
  var RM = false;
  try { RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}

  var accent = [255, 153, 34];
  var songName = "";
  var duration = 0;
  var gotInit = false;

  window.__stage = function () {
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

  /* ============================================================
     1. ready —— 首个 rAF 无条件发一次 + 800ms 兜底
     ============================================================ */
  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) {}
  }
  requestAnimationFrame(sendReady);
  setTimeout(sendReady, 800);

  /* ============================================================
     2. DOM / HUD
     ============================================================ */
  var stageEl = document.getElementById("stage");
  var flareEl = document.getElementById("flare");
  var tcEl = document.getElementById("tc");
  var songEl = document.getElementById("song");
  var emptyEl = document.getElementById("empty");

  function pad2(n) { n = Math.floor(n); return (n < 10 ? "0" : "") + n; }
  function fmtTC(t) {
    if (!isFinite(t) || t < 0) t = 0;
    return pad2(t / 60) + ":" + pad2(t % 60) + ":" + pad2((t % 1) * 24);
  }

  var hudAcc = 0;
  function updateHud(dt) {
    hudAcc += dt;
    if (hudAcc < 0.1) return;
    hudAcc = 0;
    var tc = fmtTC(S.t);
    if (tcEl.textContent !== tc) tcEl.textContent = tc;
    var nm = songName || "未知曲目";
    if (songEl.textContent !== nm) songEl.textContent = nm;
    var showEmpty = (gotInit && S.lines.length === 0) ? "1" : "0";
    if (emptyEl.style.opacity !== showEmpty) emptyEl.style.opacity = showEmpty;
  }

  /* ============================================================
     3. 错误（限流）
     ============================================================ */
  var lastErrAt = 0;
  function reportErr(e) {
    var msg = String((e && e.message) || e || "error");
    S.err = msg;
    var now = performance.now();
    if (now - lastErrAt > 1000) {
      lastErrAt = now;
      try { console.error(e); } catch (_) {}
    }
  }

  /* ============================================================
     4. 歌词时间与索引
     ============================================================ */
  function idxAt(t) {
    var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (a[m].t <= t + 0.02) { best = m; lo = m + 1; } else { hi = m - 1; }
    }
    return best;
  }

  function charTimes(line, arr) {
    var n = arr.length, out = new Array(n), i;
    var d = (line.dur > 0 ? line.dur : 3.4);
    var cs = line.chars;
    if (cs && cs.length) {
      var t0 = Number((cs[0] && cs[0].t));
      var rel = isFinite(t0) && t0 < line.t - 0.08;
      for (i = 0; i < n; i++) {
        var j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
        var rec = cs[j] || null;
        var ct = rec ? Number(rec.t) : NaN;
        out[i] = isFinite(ct) ? (rel ? line.t + ct : ct) : (line.t + d * 0.9 * i / Math.max(1, n));
      }
    } else {
      for (i = 0; i < n; i++) out[i] = line.t + d * 0.9 * i / Math.max(1, n);
    }
    return out;
  }

  /* ============================================================
     5. 尺寸
     ============================================================ */
  var W = 1440, H = 900;
  function readSize() {
    var w = window.innerWidth, h = window.innerHeight;
    if (!isFinite(w) || w <= 0) w = 1440;
    if (!isFinite(h) || h <= 0) h = 900;
    W = w; H = h;
  }

  /* ============================================================
     6. 三维世界
     ============================================================ */
  var THREE_OK = false;
  var renderer = null, scene = null, camera = null;
  var wallTex = null, roadTex = null, glowTex = null;
  var maxAniso = 1;
  var accentColor = null, fogBase = null;

  var SPEED = 63;
  var RING_N = 26, RING_GAP = 15, CYCLE = RING_N * RING_GAP;
  var rings = [];
  var lampLights = [];
  var lampMat = null, lampGlowMat = null;
  var headLight = null, headGlow = null, mouthMat = null;
  var BOX_GEO = null;
  var lineObjs = [], curLineObj = null, curIdx = -2;
  var laneX = 0, laneTarget = 0, laneDir = 1;
  var beatFlash = 0, liveBass = 0, liveLevel = 0, liveMid = 0, liveTreble = 0;
  var swapFlash = 0, retireFlip = 0;
  var dust = null, dustPos = null;

  function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }
  function easeInCubic(x) { return x * x * x; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function radialTex(inner, mid) {
    var c = document.createElement("canvas");
    c.width = c.height = 256;
    var x = c.getContext("2d");
    var g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    try {
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(inner, "rgba(255,255,255,0.85)");
      g.addColorStop(mid, "rgba(255,255,255,0.25)");
      g.addColorStop(1, "rgba(255,255,255,0)");
    } catch (e) {}
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    var tex = new THREE.CanvasTexture(c);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeWallTexture() {
    var c = document.createElement("canvas");
    c.width = c.height = 512;
    var x = c.getContext("2d");
    x.fillStyle = "#3d444e"; x.fillRect(0, 0, 512, 512);
    var i;
    for (i = 0; i < 11000; i++) {
      var v = 26 + Math.random() * 54;
      x.fillStyle = "rgba(" + (v | 0) + "," + ((v + 7) | 0) + "," + ((v + 15) | 0) + "," + (0.08 + Math.random() * 0.24).toFixed(3) + ")";
      x.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 7, 1 + Math.random() * 4);
    }
    // 瓷砖横行接缝
    x.strokeStyle = "rgba(9,12,17,0.60)"; x.lineWidth = 3;
    for (i = 0; i <= 8; i++) {
      x.beginPath(); x.moveTo(0, i * 64); x.lineTo(512, i * 64); x.stroke();
    }
    // 竖缝（错缝）
    x.strokeStyle = "rgba(8,11,16,0.42)"; x.lineWidth = 2;
    for (i = 0; i < 8; i++) {
      var yy = i * 64, xx = (i % 2 ? 128 : 0) + 30 + Math.random() * 60;
      x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx, yy + 64); x.stroke();
    }
    // 潮湿垂痕
    for (i = 0; i < 30; i++) {
      var sx = Math.random() * 512, sy = Math.random() * 512, len = 50 + Math.random() * 240;
      var g2 = x.createLinearGradient(sx, sy, sx, sy + len);
      try {
        g2.addColorStop(0, "rgba(6,10,16,0)");
        g2.addColorStop(0.32, "rgba(6,10,16," + (0.10 + Math.random() * 0.22).toFixed(3) + ")");
        g2.addColorStop(1, "rgba(6,10,16,0)");
      } catch (e) {}
      x.fillStyle = g2;
      x.fillRect(sx, sy, 2 + Math.random() * 9, len);
    }
    // 反光小点
    for (i = 0; i < 180; i++) {
      x.fillStyle = "rgba(150,175,205," + (0.03 + Math.random() * 0.07).toFixed(3) + ")";
      x.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2.5, 1 + Math.random() * 2);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 42);
    tex.anisotropy = maxAniso;
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeRoadTexture() {
    var c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    var x = c.getContext("2d");
    x.fillStyle = "#141920"; x.fillRect(0, 0, 512, 512);
    var i;
    for (i = 0; i < 9000; i++) {
      var v = 18 + Math.random() * 42;
      x.fillStyle = "rgba(" + (v | 0) + "," + ((v + 5) | 0) + "," + ((v + 12) | 0) + "," + (0.06 + Math.random() * 0.22).toFixed(3) + ")";
      x.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 5, 1 + Math.random() * 3);
    }
    // 湿沥青纵向水痕
    for (i = 0; i < 22; i++) {
      var sx = Math.random() * 512;
      x.fillStyle = "rgba(120,150,180," + (0.015 + Math.random() * 0.035).toFixed(3) + ")";
      x.fillRect(sx, 0, 4 + Math.random() * 26, 512);
    }
    // 车道虚线
    x.fillStyle = "rgba(198,190,164,0.30)";
    var y;
    for (y = 0; y < 512; y += 128) {
      x.fillRect(150, y, 7, 56);
      x.fillRect(354, y, 7, 56);
    }
    // 边线
    x.fillStyle = "rgba(170,166,150,0.16)";
    x.fillRect(14, 0, 5, 512);
    x.fillRect(493, 0, 5, 512);
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 46);
    tex.anisotropy = maxAniso;
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ---- 三维文字：离屏字形 → 体素块实例化 ---- */
  var glyphCanvas = document.createElement("canvas");
  glyphCanvas.width = glyphCanvas.height = 208;
  var gctx = glyphCanvas.getContext("2d", { willReadFrequently: true });

  function sampleGlyph(ch, res) {
    var cs = glyphCanvas.width;
    gctx.setTransform(1, 0, 0, 1, 0, 0);
    gctx.clearRect(0, 0, cs, cs);
    gctx.textAlign = "center";
    gctx.textBaseline = "middle";
    gctx.lineJoin = "round";
    gctx.lineCap = "round";
    gctx.fillStyle = "#fff";
    gctx.strokeStyle = "#fff";
    gctx.lineWidth = cs * 0.035;
    var fs = Math.round(cs * 0.86);
    gctx.font = "900 " + fs + 'px "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
    gctx.strokeText(ch, cs / 2, cs * 0.53);
    gctx.fillText(ch, cs / 2, cs * 0.53);
    var img;
    try { img = gctx.getImageData(0, 0, cs, cs).data; } catch (e) { return []; }
    var cell = cs / res, out = [];
    for (var gy = 0; gy < res; gy++) {
      for (var gx = 0; gx < res; gx++) {
        var px = Math.min(cs - 1, Math.floor((gx + 0.5) * cell));
        var py = Math.min(cs - 1, Math.floor((gy + 0.5) * cell));
        if (img[(py * cs + px) * 4 + 3] > 108) out.push(gx, gy);
      }
    }
    return out;
  }

  function makeCharMesh(ch, charW, res, depth) {
    var cells = sampleGlyph(ch, res);
    var n = cells.length >> 1;
    if (n <= 0) return null;
    var mat = new THREE.MeshStandardMaterial({
      color: 0x5f6670,
      roughness: 0.84,
      metalness: 0.07,
      emissive: new THREE.Color(0xff9a44),
      emissiveIntensity: 0.015
    });
    var mesh = new THREE.InstancedMesh(BOX_GEO, mat, n);
    var mtx = new THREE.Matrix4();
    var sc = charW / res;
    var half = res / 2;
    for (var k = 0; k < n; k++) {
      var gx = cells[k * 2], gy = cells[k * 2 + 1];
      mtx.makeScale(sc * 0.94, sc * 0.94, depth);
      mtx.setPosition((gx - half + 0.5) * sc, (half - gy - 0.5) * sc, 0);
      mesh.setMatrixAt(k, mtx);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return { mesh: mesh, mat: mat };
  }

  function buildLine(line, seed) {
    var raw = String(line.text == null ? "" : line.text);
    var arr = Array.from(raw.replace(/^\s+|\s+$/g, ""));
    var n = arr.length;
    var times = charTimes(line, arr);
    var rows = n > 5 ? 2 : 1;
    var perRow = Math.ceil(n / Math.max(1, rows));
    var avail = 13.6;
    var charW = Math.min(3.15, avail / Math.max(1, perRow * 1.1));
    charW = Math.max(0.72, charW);
    var res = n > 10 ? 22 : 26;
    if (charW < 1.35) res = 20;
    var gap = charW * 0.10;
    var rowH = charW * 1.14;
    var depth = Math.max(0.16, charW * 0.17);

    var group = new THREE.Group();
    group.position.set(0, 0, -92);
    var chars = [];

    for (var i = 0; i < n; i++) {
      var ch = arr[i];
      var row = Math.floor(i / perRow);
      var col = i % perRow;
      var inRow = Math.min(perRow, n - row * perRow);
      var x = (col - (inRow - 1) / 2) * (charW + gap);
      var baseY = 0.18 + (rows - 1 - row) * rowH + charW * 0.5;

      var built = null;
      if (ch !== " " && ch !== "　") {
        built = makeCharMesh(ch, charW, res, depth);
      }
      if (built) {
        built.mesh.position.set(x, baseY, 0);
        group.add(built.mesh);
        chars.push({
          mesh: built.mesh,
          mat: built.mat,
          baseY: baseY,
          time: times[i],
          lit: false,
          spark: 0,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    scene.add(group);
    return {
      group: group,
      chars: chars,
      line: line,
      dur: line.dur > 0 ? line.dur : 3.4,
      age: 0,
      state: "live",
      deadT: 0,
      mode: seed % 2,
      swayDir: (seed % 2 ? 1 : -1)
    };
  }

  function retireLine(o) {
    if (!o || o.state === "dying") return;
    o.state = "dying";
    o.deadT = 0;
    retireFlip = 1 - retireFlip;
    o.mode = retireFlip;
    for (var k = 0; k < o.chars.length; k++) {
      var m = o.chars[k].mat;
      m.transparent = true;
      m.opacity = 1;
      m.depthWrite = false;
    }
    swapFlash = Math.max(swapFlash, 0.9);
  }

  function removeLineObj(o, idx) {
    if (scene) scene.remove(o.group);
    for (var k = 0; k < o.chars.length; k++) {
      var c = o.chars[k];
      try { if (c.mat) c.mat.dispose(); } catch (e) {}
      try { if (c.mesh && c.mesh.dispose) c.mesh.dispose(); } catch (e) {}
    }
    o.chars.length = 0;
    lineObjs.splice(idx, 1);
  }

  function onLine(i) {
    if (curLineObj) { retireLine(curLineObj); curLineObj = null; }
    if (!THREE_OK) return;
    var line = S.lines[i];
    if (!line) return;
    if (!String(line.text || "").length) return;
    curLineObj = buildLine(line, i + 1);
    lineObjs.push(curLineObj);

    laneDir = -laneDir;
    laneTarget = laneDir * 2.15;
    swapFlash = 1;
  }

  function updateLineObj(o, t, dt, now, idx) {
    if (o.state === "dying") {
      o.deadT += dt;
      var q = clamp(o.deadT / 0.9, 0, 1);
      var e = q * q;
      if (o.mode === 0) {
        // 被隧道地面/墙吞没
        o.group.position.y = -6.4 * e;
        o.group.position.z += dt * 9;
        o.group.scale.setScalar(1 - 0.55 * q);
        o.group.rotation.x = -0.55 * e;
      } else {
        // 被远光灯冲爆，加速掠过镜头
        o.group.position.z += dt * (55 + 165 * q);
        o.group.scale.setScalar(1 + 0.34 * Math.sin(Math.PI * q));
        o.group.rotation.y = o.swayDir * 0.55 * e;
        o.group.rotation.z = o.swayDir * 0.12 * e;
      }
      for (var k = 0; k < o.chars.length; k++) {
        var cm = o.chars[k].mat;
        cm.opacity = 1 - q;
        cm.emissiveIntensity = 0.18 + 3.0 * q;
      }
      if (q >= 1) removeLineObj(o, idx);
      return;
    }

    o.age += dt;
    var dur = o.dur > 0 ? o.dur : 3.4;
    var p = clamp((t - o.line.t) / dur, 0, 1);
    var targetZ = -46 + 30 * easeOutCubic(p);
    var arrive = clamp(o.age / (RM ? 1.7 : 1.05), 0, 1);
    var z = -92 + (targetZ + 92) * easeOutCubic(arrive);
    o.group.position.z = z;

    for (var j = 0; j < o.chars.length; j++) {
      var c = o.chars[j];
      var ct = c.time;
      var isLit = t >= ct - 0.02;

      if (isLit && !c.lit) {
        c.lit = true;
        c.spark = 1;
        c.mat.color.setHex(0xd9c9a6);
        c.mat.roughness = 0.42;
      } else if (!isLit && c.lit) {
        c.lit = false;
        c.mat.color.setHex(0x5f6670);
        c.mat.roughness = 0.84;
      }

      // 逐字的近大远小：未唱更深，已唱更近
      var dz = (ct > t) ? -Math.min(9.5, (ct - t) * 5.5) : Math.min(5.2, (t - ct) * 2.6);
      c.mesh.position.z = dz;
      c.mesh.position.y = c.baseY + (c.lit ? Math.sin(now * 2.2 + c.phase) * 0.035 : 0);

      if (c.spark > 0) c.spark = Math.max(0, c.spark - dt * 2.4);
      var targetE = (isLit ? 0.32 : 0.015) + c.spark * 2.4 + beatFlash * 0.28;
      c.mat.emissiveIntensity += (targetE - c.mat.emissiveIntensity) * Math.min(1, dt * 10);
      var sc = 1 + c.spark * 0.14 + beatFlash * 0.02;
      c.mesh.scale.setScalar(sc);
    }
  }

  /* ---- 隧道 ---- */
  function addTunnel() {
    // 内壁：半圆拱
    var wallGeo = new THREE.CylinderGeometry(9.42, 9.42, 440, 44, 1, true, 0, Math.PI);
    wallGeo.rotateX(Math.PI / 2);
    wallGeo.rotateZ(Math.PI / 2);
    wallTex = makeWallTexture();
    var wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      color: 0x8b95a3,
      roughness: 0.66,
      metalness: 0.16,
      side: THREE.BackSide
    });
    var wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.set(0, 0, -200);
    wall.receiveShadow = true;
    scene.add(wall);

    // 路面
    roadTex = makeRoadTexture();
    var roadGeo = new THREE.PlaneGeometry(18.9, 448);
    roadGeo.rotateX(-Math.PI / 2);
    var roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      color: 0xffffff,
      roughness: 0.30,
      metalness: 0.28
    });
    var road = new THREE.Mesh(roadGeo, roadMat);
    road.position.set(0, 0, -196);
    road.receiveShadow = true;
    scene.add(road);

    // 拱形肋
    var pts = [];
    for (var a = 0; a <= 32; a++) {
      var th = Math.PI * a / 32;
      pts.push(new THREE.Vector3(Math.cos(th) * 9.28, Math.sin(th) * 9.28, 0));
    }
    var curve = new THREE.CatmullRomCurve3(pts);
    var ribGeo = new THREE.TubeGeometry(curve, 48, 0.13, 5, false);
    var ribMat = new THREE.MeshStandardMaterial({ color: 0x39404a, roughness: 0.62, metalness: 0.34 });

    // 钠灯
    lampMat = new THREE.MeshStandardMaterial({
      color: 0x2a1a08,
      emissive: new THREE.Color(0xffa63c),
      emissiveIntensity: 2.2,
      roughness: 0.4,
      metalness: 0.2
    });
    var lampGeo = new THREE.BoxGeometry(1.55, 0.24, 0.62);
    glowTex = radialTex(0.22, 0.5);
    lampGlowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffa646,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var coneGeo = new THREE.CylinderGeometry(0.26, 3.15, 7.6, 14, 1, true);
    var coneMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xff9a3a) },
        uOpacity: { value: 0.085 }
      },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity; void main(){ float a = pow(clamp(vUv.y,0.0,1.0), 1.7) * uOpacity; gl_FragColor = vec4(uColor, a); }",
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    for (var r = 0; r < RING_N; r++) {
      var ring = new THREE.Mesh(ribGeo, ribMat);
      ring.position.set(0, 0, 15 - r * RING_GAP);
      ring.castShadow = true;
      ring.receiveShadow = true;
      scene.add(ring);
      rings.push(ring);

      for (var s = 0; s < 2; s++) {
        var lx = s === 0 ? -4.62 : 4.62;
        var ly = 8.02;
        var fix = new THREE.Mesh(lampGeo, lampMat);
        fix.position.set(lx, ly, 0);
        ring.add(fix);

        var gl = new THREE.Sprite(lampGlowMat);
        gl.position.set(lx, ly - 0.1, 0);
        gl.scale.set(5.6, 5.6, 1);
        ring.add(gl);

        var cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(lx, ly - 4.05, 0);
        ring.add(cone);
      }
    }

    // 钠灯点光源池
    for (var k = 0; k < 3; k++) {
      var pl = new THREE.PointLight(0xff9922, 150, 62, 1.6);
      if (k < 2) {
        pl.castShadow = true;
        pl.shadow.mapSize.width = 512;
        pl.shadow.mapSize.height = 512;
        pl.shadow.camera.near = 1;
        pl.shadow.camera.far = 38;
        pl.shadow.bias = -0.0022;
        pl.shadow.normalBias = 0.03;
      }
      scene.add(pl);
      lampLights.push(pl);
    }

    // 深处隧道口光
    mouthMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(accent[0] / 255, accent[1] / 255, accent[2] / 255),
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    var mouth = new THREE.Sprite(mouthMat);
    mouth.position.set(0, 5.4, -298);
    mouth.scale.set(74, 40, 1);
    scene.add(mouth);

    // 远处红色尾灯
    var tailMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xff3a1c,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    var tailA = new THREE.Sprite(tailMat);
    tailA.position.set(-1.55, 1.05, -108);
    tailA.scale.set(2.0, 1.2, 1);
    scene.add(tailA);
    var tailB = new THREE.Sprite(tailMat);
    tailB.position.set(1.55, 1.05, -108);
    tailB.scale.set(2.0, 1.2, 1);
    scene.add(tailB);

    // 空气尘
    var dustN = 700;
    dustPos = new Float32Array(dustN * 3);
    for (var d = 0; d < dustN; d++) {
      dustPos[d * 3] = (Math.random() * 2 - 1) * 8.4;
      dustPos[d * 3 + 1] = 0.3 + Math.random() * 8.2;
      dustPos[d * 3 + 2] = 8 - Math.random() * 390;
    }
    var dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    var dustMat = new THREE.PointsMaterial({
      color: 0xa9c0d6,
      size: 0.055,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true
    });
    dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    scene.add(dust);
  }

  function applyAccent() {
    var r = accent[0], g = accent[1], b = accent[2];
    document.documentElement.style.setProperty("--accent", "rgb(" + r + "," + g + "," + b + ")");
    if (!THREE_OK) return;
    try {
      accentColor.setRGB(r / 255, g / 255, b / 255);
      if (scene && scene.fog) {
        scene.fog.color.copy(fogBase).lerp(accentColor, 0.22);
      }
      if (mouthMat) mouthMat.color.copy(accentColor).lerp(new THREE.Color(0xffffff), 0.18);
    } catch (e) {}
  }

  /* ---- 初始化三维（ready 之后执行） ---- */
  function initThree() {
    try {
      if (!window.THREE) throw new Error("THREE not available");
      readSize();
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(W, H);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.03;
      stageEl.appendChild(renderer.domElement);
      maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;

      scene = new THREE.Scene();
      fogBase = new THREE.Color(0x05080d);
      scene.fog = new THREE.Fog(fogBase.clone(), 30, 225);
      scene.background = new THREE.Color(0x04060b);

      camera = new THREE.PerspectiveCamera(62, W / Math.max(1, H), 0.1, 500);
      camera.position.set(0, 2.85, 0);
      scene.add(camera);

      accentColor = new THREE.Color(accent[0] / 255, accent[1] / 255, accent[2] / 255);

      BOX_GEO = new THREE.BoxGeometry(1, 1, 1);

      scene.add(new THREE.HemisphereLight(0x35506e, 0x07090d, 0.48));

      headLight = new THREE.SpotLight(0xfff0d2, 1500, 220, 0.56, 0.55, 1.6);
      headLight.position.set(0, 2.75, 0.5);
      headLight.target.position.set(0, 1.9, -60);
      headLight.castShadow = true;
      headLight.shadow.mapSize.width = 2048;
      headLight.shadow.mapSize.height = 2048;
      headLight.shadow.camera.near = 1;
      headLight.shadow.camera.far = 170;
      headLight.shadow.bias = -0.0007;
      headLight.shadow.normalBias = 0.03;
      scene.add(headLight);
      scene.add(headLight.target);

      headGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: radialTex(0.18, 0.46),
        color: 0xffe0ae,
        transparent: true,
        opacity: 0.20,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false
      }));
      headGlow.position.set(0, -0.35, -2.4);
      headGlow.scale.set(17, 9, 1);
      camera.add(headGlow);

      addTunnel();
      THREE_OK = true;
      applyAccent();

      curIdx = -2;
      S.idx = -1;

      window.addEventListener("resize", onResize);
    } catch (e) {
      reportErr(e);
    }
  }

  function onResize() {
    readSize();
    if (renderer) renderer.setSize(W, H);
    if (camera) { camera.aspect = W / Math.max(1, H); camera.updateProjectionMatrix(); }
  }

  /* ============================================================
     7. 主循环
     ============================================================ */
  var last = performance.now();

  function frame(now) {
    var js0 = performance.now();
    try {
      var dt = (now - last) / 1000;
      last = now;
      if (!isFinite(dt) || dt < 0) dt = 0;
      dt = Math.min(dt, 0.05);

      if (S.playing) S.t += dt;

      var i = idxAt(S.t);
      if (i !== curIdx) {
        curIdx = i;
        S.idx = i;
        onLine(i);
      }

      updateHud(dt);

      if (THREE_OK) renderWorld(dt);
      S.frames++;
    } catch (e) {
      reportErr(e);
    }
    S.js = performance.now() - js0;
    requestAnimationFrame(frame);
  }

  function renderWorld(dt) {
    var now = performance.now() * 0.001;
    var spd = SPEED * (S.playing ? 1 : 0.12) * (RM ? 0.35 : 1);

    // 纹理滚动（都朝镜头方向）
    if (wallTex) wallTex.offset.y -= spd * dt / 10.2;
    if (roadTex) roadTex.offset.y += spd * dt / 9.7;

    // 拱肋循环
    var r;
    for (r = 0; r < rings.length; r++) {
      var rm = rings[r];
      rm.position.z += spd * dt;
      if (rm.position.z > 20) rm.position.z -= CYCLE;
    }

    // 尘
    if (dust && dustPos) {
      for (var d = 0; d < dustPos.length; d += 3) {
        dustPos[d + 2] += spd * dt;
        if (dustPos[d + 2] > 10) dustPos[d + 2] -= 398;
      }
      dust.geometry.attributes.position.needsUpdate = true;
    }

    // 相机：手持微呼吸 + 变道侧倾
    laneX += (laneTarget - laneX) * Math.min(1, dt * 3.4);
    var nk = RM ? 0.15 : 1;
    var shakeOn = window.__liziShake === false ? 0 : nk;
    var shX = (Math.sin(now * 0.83) * 0.11 + Math.sin(now * 2.31 + 1.7) * 0.035) * shakeOn;
    var shY = (Math.sin(now * 1.13 + 0.4) * 0.055 + Math.sin(now * 3.1) * 0.02) * shakeOn;
    camera.position.set(laneX + shX, 2.86 + shY, 0);
    camera.lookAt(laneX * 0.55, 2.34, -48);
    camera.rotation.z += -(laneTarget - laneX) * 0.021 + Math.sin(now * 0.7) * 0.0035 * shakeOn;

    var fovT = 62 + beatFlash * 2.6 + (RM ? 0 : 0.6);
    if (Math.abs(camera.fov - fovT) > 0.01) {
      camera.fov += (fovT - camera.fov) * Math.min(1, dt * 8);
      camera.updateProjectionMatrix();
    }

    // 头灯跟随
    if (headLight) {
      headLight.position.set(camera.position.x, 2.75, 0.5);
      headLight.target.position.set(laneX * 0.55, 1.95, -60);
      headLight.target.updateMatrixWorld();
      headLight.intensity = 1500 * (1 + beatFlash * 0.45 + liveBass * 0.18);
    }

    // 钠灯点光源：跟随最近三盏灯
    if (lampLights.length) {
      var cand = [];
      for (r = 0; r < rings.length; r++) {
        var zz = rings[r].position.z;
        if (zz < 5 && zz > -46) cand.push(zz);
      }
      cand.sort(function (a, b) { return Math.abs(a) - Math.abs(b); });
      for (var k = 0; k < lampLights.length; k++) {
        var pl = lampLights[k];
        if (cand[k] !== undefined) {
          pl.position.set(k % 2 === 0 ? -4.62 : 4.62, 8.02, cand[k]);
          pl.intensity = 150 * (1 + liveBass * 0.55 + beatFlash * 0.6);
        } else {
          pl.intensity = 0;
        }
      }
    }

    if (lampMat) lampMat.emissiveIntensity = 2.0 + beatFlash * 2.6 + liveLevel * 0.6;
    if (headGlow) headGlow.material.opacity = 0.16 + beatFlash * 0.22 + liveLevel * 0.06;

    // 歌词组
    for (var oi = lineObjs.length - 1; oi >= 0; oi--) {
      updateLineObj(lineObjs[oi], S.t, dt, now, oi);
    }

    // 衰减
    beatFlash = Math.max(0, beatFlash - dt * 2.6);
    swapFlash = Math.max(0, swapFlash - dt * 1.5);

    // 全屏眩光
    var fo = clamp(swapFlash * 0.72 + beatFlash * 0.34 + liveBass * 0.10 + 0.02, 0, 0.95);
    if (RM) fo *= 0.45;
    flareEl.style.opacity = fo.toFixed(3);

    if (mouthMat) mouthMat.opacity = 0.30 + liveBass * 0.26 + beatFlash * 0.22;

    renderer.render(scene, camera);
  }

  /* ============================================================
     8. 消息
     ============================================================ */
  function safeAccent(a) {
    if (!Array.isArray(a) || a.length < 3) return [255, 153, 34];
    var r = Math.round(Number(a[0])), g = Math.round(Number(a[1])), b = Math.round(Number(a[2]));
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return [255, 153, 34];
    r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
    if (r + g + b < 14) return [255, 153, 34];
    return [r, g, b];
  }

  addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || d.__c100 !== 1) return;
    var p = d.payload || {};
    try {
      if (d.type === "init") {
        gotInit = true;
        var raw = Array.isArray(p.lines) ? p.lines : [];
        S.lines = raw
          .filter(function (l) { return l && typeof l === "object"; })
          .map(function (l) {
            return {
              t: isFinite(Number(l.t)) ? Number(l.t) : 0,
              dur: isFinite(Number(l.dur)) ? Number(l.dur) : 0,
              text: (l.text == null ? "" : String(l.text)),
              chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
            };
          })
          .sort(function (a, b) { return a.t - b.t; });

        accent = safeAccent(p.accent);

        var song = p.song || {};
        var nm = song.name ? String(song.name) : "";
        var ar = song.artists;
        if (Array.isArray(ar)) ar = ar.filter(Boolean).join(" / ");
        songName = nm + (ar ? (nm ? " — " : "") + String(ar) : "");

        duration = isFinite(Number(p.duration)) ? Number(p.duration) : 0;
        S.playing = (typeof p.playing === "boolean") ? p.playing : true;

        applyAccent();

        curIdx = -2;
        S.idx = -1;
        if (curLineObj) { retireLine(curLineObj); curLineObj = null; }
        S.err = "";

      } else if (d.type === "tick") {
        var t = Number(p.time);
        if (isFinite(t)) S.t = t;
        if (typeof p.playing === "boolean") S.playing = p.playing;

      } else if (d.type === "beat") {
        var lvl = Number(p.level);
        if (!isFinite(lvl)) lvl = 0.6;
        lvl = clamp(lvl, 0, 1);
        beatFlash = Math.max(beatFlash, lvl * 1.05);
        swapFlash = Math.max(swapFlash, lvl * 0.25);

      } else if (d.type === "live") {
        var lb = Number(p.bass), ll = Number(p.level), lm = Number(p.mid), lt = Number(p.treble);
        if (isFinite(lb)) liveBass += (clamp(lb, 0, 1) - liveBass) * 0.4;
        if (isFinite(ll)) liveLevel += (clamp(ll, 0, 1) - liveLevel) * 0.4;
        if (isFinite(lm)) liveMid += (clamp(lm, 0, 1) - liveMid) * 0.4;
        if (isFinite(lt)) liveTreble += (clamp(lt, 0, 1) - liveTreble) * 0.4;
        if (typeof p.playing === "boolean") S.playing = p.playing;
      }
    } catch (e) {
      reportErr(e);
    }
  });

  /* ============================================================
     9. 用户活动 / 空格转发
     ============================================================ */
  var lastAct = 0;
  function sendActivity() {
    var now = performance.now();
    if (now - lastAct < 260) return;
    lastAct = now;
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
  }
  window.addEventListener("pointermove", sendActivity, { passive: true });
  window.addEventListener("pointerdown", sendActivity, { passive: true });
  window.addEventListener("touchstart", sendActivity, { passive: true });
  window.addEventListener("wheel", sendActivity, { passive: true });

  window.addEventListener("keydown", function (ev) {
    if (ev.code === "Space" || ev.key === " ") {
      try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch (e) {}
    }
    sendActivity();
  });

  /* ============================================================
     10. 启动
     ============================================================ */
  readSize();
  addEventListener("resize", onResize);
  requestAnimationFrame(frame);
  setTimeout(initThree, 40);
})();
