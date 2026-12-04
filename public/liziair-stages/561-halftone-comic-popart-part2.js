
(function () {
  "use strict";

  /* ============================================================
     0. 状态 / 自检口 / ready
     ============================================================ */
  var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
  var RM = false;
  try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}

  /* 面板必须在 ready 之前同步声明，宿主 ready 后直接读取 */
  window.__stagePanel = {
    title: "波普网点分镜",
    hint: "关掉震动后镜头不再手持抖动；网点印刷与分镜节奏不受影响。",
    items: [
      { key: "shake", label: "震动", type: "switch", def: true }
    ]
  };
  window.__liziShake = true;

  window.__stage = function () {
    var i = S.idx;
    var ln = (i >= 0 && S.lines[i]) ? S.lines[i] : null;
    return {
      lines: S.lines.length,
      idx: i,
      t: S.t,
      playing: !!S.playing,
      frames: S.frames,
      js: Math.round(S.js * 100) / 100,
      err: S.err,
      text: (ln && ln.text != null) ? String(ln.text) : "",
      gl: true,
      rm: RM
    };
  };

  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) {}
  }
  requestAnimationFrame(sendReady);
  setTimeout(sendReady, 800);

  var lastErrAt = -1e9;
  function report(e) {
    try {
      S.err = String((e && e.message) || e || "error");
      var n = (window.performance ? performance.now() : Date.now());
      if (n - lastErrAt > 1000) {
        lastErrAt = n;
        if (window.console && console.error) console.error("[561]", e);
      }
    } catch (_) {}
  }

  /* ============================================================
     1. 尺寸 / 画布
     ============================================================ */
  var cv = document.getElementById("c");
  var W = 1440, H = 900, DPR = 1;
  function screenSize() {
    W = window.innerWidth || 1440;
    H = window.innerHeight || 900;
    if (!isFinite(W) || W <= 0) W = 1440;
    if (!isFinite(H) || H <= 0) H = 900;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    return { w: W, h: H, dpr: DPR };
  }
  screenSize();

  var tcEl = document.getElementById("tc");
  var songEl = document.getElementById("song");
  var beatTagEl = document.getElementById("beatTag");
  var panelTagEl = document.getElementById("panelTag");
  var fpsTagEl = document.getElementById("fpsTag");
  var emptyEl = document.getElementById("empty");
  var noglEl = document.getElementById("nogl");

  var accentRGB = [236, 28, 140];
  function readAccent(a) {
    if (!Array.isArray(a) || a.length < 3) return false;
    var r = Number(a[0]), g = Number(a[1]), b = Number(a[2]);
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return false;
    if (r + g + b < 18) return false;
    accentRGB = [
      Math.max(0, Math.min(255, Math.round(r))),
      Math.max(0, Math.min(255, Math.round(g))),
      Math.max(0, Math.min(255, Math.round(b)))
    ];
    return true;
  }

  /* ============================================================
     2. 字形采样（离屏 canvas -> 点云 -> 3D 体素）
     ============================================================ */
  var GS = 168;
  var gcv = document.createElement("canvas");
  gcv.width = GS; gcv.height = GS;
  var gtx = gcv.getContext("2d", { willReadFrequently: true });
  var glyphCache = {};

  function glyphData(ch, latin) {
    var key = (latin ? "L|" : "C|") + ch;
    if (glyphCache[key]) return glyphCache[key];
    var pts = [];
    var u0 = 8, u1 = -8, v0 = 8, v1 = -8;
    try {
      gtx.setTransform(1, 0, 0, 1, 0, 0);
      gtx.clearRect(0, 0, GS, GS);
      gtx.fillStyle = "#fff";
      gtx.textAlign = "center";
      gtx.textBaseline = "middle";
      gtx.font = latin
        ? "900 118px Impact,'Arial Black','Microsoft YaHei',sans-serif"
        : "900 124px 'Microsoft YaHei','PingFang SC','Noto Sans SC',sans-serif";
      gtx.fillText(ch, GS * 0.5, GS * 0.54);
      var img = gtx.getImageData(0, 0, GS, GS).data;
      var step = 5, half = GS * 0.5;
      for (var y = 9; y < GS - 9; y += step) {
        for (var x = 9; x < GS - 9; x += step) {
          var a = img[(y * GS + x) * 4 + 3];
          if (a > 140) {
            if (Math.random() > (a / 255) * 0.94) continue;
            var u = (x + step * 0.5 - half) / GS;
            var v = (half - (y + step * 0.5)) / GS;
            pts.push([u, v]);
            if (u < u0) u0 = u;
            if (u > u1) u1 = u;
            if (v < v0) v0 = v;
            if (v > v1) v1 = v;
          }
        }
      }
    } catch (e) { report(e); }
    if (!pts.length) { u0 = -0.28; u1 = 0.28; v0 = -0.36; v1 = 0.36; }
    var res = { pts: pts, u0: u0, u1: u1, v0: v0, v1: v1, cell: 5 / GS };
    glyphCache[key] = res;
    return res;
  }

  /* ============================================================
     3. 材质贴图（全部程序化生成，零外部请求）
     ============================================================ */
  function mkCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }
  function texFrom(c, repeatX, repeatY) {
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX || 1, repeatY || 1);
    t.anisotropy = 4;
    return t;
  }
  function clamp255(v) { v = Math.round(v); return v < 0 ? 0 : (v > 255 ? 255 : v); }
  function accentCss(a) {
    var r = clamp255(accentRGB[0]), g = clamp255(accentRGB[1]), b = clamp255(accentRGB[2]);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  function makeHalftoneTex() {
    var c = mkCanvas(64, 64), g = c.getContext("2d");
    g.fillStyle = "#cfcfcf"; g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#ffffff";
    for (var j = 0; j < 4; j++) {
      for (var i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(i * 16 + 8, j * 16 + 8, 7.2, 0, Math.PI * 2);
        g.fill();
      }
    }
    return texFrom(c, 2, 2);
  }

  function makeDotTex() {
    var c = mkCanvas(64, 64), g = c.getContext("2d");
    var gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    try { gr.addColorStop(0, "rgba(255,255,255,1)"); } catch (e) {}
    try { gr.addColorStop(0.45, "rgba(255,255,255,0.65)"); } catch (e) {}
    try { gr.addColorStop(1, "rgba(255,255,255,0)"); } catch (e) {}
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function makeSkyTex() {
    var c = mkCanvas(1024, 640), g = c.getContext("2d");
    g.fillStyle = "#0e1120"; g.fillRect(0, 0, 1024, 640);
    g.save();
    g.translate(512, 680);
    for (var i = 0; i < 34; i++) {
      var a0 = i / 34 * Math.PI * 2, a1 = (i + 0.58) / 34 * Math.PI * 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a0) * 1500, Math.sin(a0) * 1500);
      g.lineTo(Math.cos(a1) * 1500, Math.sin(a1) * 1500);
      g.closePath();
      g.fillStyle = i % 3 === 0 ? accentCss(0.26) : (i % 3 === 1 ? "rgba(20,190,255,0.20)" : "rgba(255,205,28,0.22)");
      g.fill();
    }
    g.restore();
    // 半调网点云
    for (var y = 3; y < 640; y += 7) {
      for (var x = 3; x < 1024; x += 7) {
        var d = Math.sqrt(Math.pow((x - 512) / 512, 2) + Math.pow((y - 650) / 700, 2));
        var r = Math.max(0, (1.12 - d) * 2.6);
        if (r > 0.15) {
          g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
          g.fillStyle = "rgba(4,5,10," + (0.22 + 0.28 * (1 - d)) + ")";
          g.fill();
        }
      }
    }
    // 手绘墨线 / 涂鸦
    g.strokeStyle = "rgba(240,235,220,0.10)"; g.lineWidth = 2;
    for (var k = 0; k < 26; k++) {
      g.beginPath();
      var sx = Math.random() * 1024, sy = Math.random() * 640;
      g.moveTo(sx, sy);
      g.lineTo(sx + (Math.random() - 0.5) * 260, sy + (Math.random() - 0.5) * 160);
      g.stroke();
    }
    g.strokeStyle = accentCss(0.16); g.lineWidth = 1;
    for (var k2 = 0; k2 < 40; k2++) {
      g.beginPath();
      var cx = Math.random() * 1024, cy = Math.random() * 640;
      g.arc(cx, cy, 4 + Math.random() * 26, 0, Math.PI * 2);
      g.stroke();
    }
    return texFrom(c, 1, 1);
  }

  function makeSunTex() {
    var c = mkCanvas(512, 512), g = c.getContext("2d");
    g.translate(256, 256);
    var cols = ["#ffd21e", "#ff2e88", "#14c8ff", "#ffd21e", "#f2542d"];
    for (var i = 0; i < 36; i++) {
      var a0 = i / 36 * Math.PI * 2, a1 = (i + 0.5) / 36 * Math.PI * 2;
      g.beginPath(); g.moveTo(0, 0);
      g.lineTo(Math.cos(a0) * 256, Math.sin(a0) * 256);
      g.lineTo(Math.cos(a1) * 256, Math.sin(a1) * 256);
      g.closePath();
      g.fillStyle = cols[i % cols.length];
      g.globalAlpha = 0.78;
      g.fill();
    }
    g.globalAlpha = 1;
    // 中心压暗（但不吞掉色彩）
    var gr = g.createRadialGradient(0, 0, 8, 0, 0, 140);
    try { gr.addColorStop(0, "rgba(7,8,16,0.94)"); } catch (e) {}
    try { gr.addColorStop(0.55, "rgba(7,8,16,0.62)"); } catch (e) {}
    try { gr.addColorStop(1, "rgba(7,8,16,0)"); } catch (e) {}
    g.fillStyle = gr;
    g.beginPath(); g.arc(0, 0, 140, 0, Math.PI * 2); g.fill();
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function makePanelTex(hueShift) {
    var c = mkCanvas(640, 400), g = c.getContext("2d");
    g.fillStyle = "#0a0a10"; g.fillRect(0, 0, 640, 400);
    g.fillStyle = "#efe6cf"; g.fillRect(16, 16, 608, 368);
    var cols = ["#ffd21e", "#ff2e88", "#14c8ff"];
    var main = cols[hueShift % 3];
    g.save();
    g.beginPath(); g.rect(16, 16, 608, 368); g.clip();
    g.fillStyle = main;
    g.beginPath();
    g.moveTo(16, 16); g.lineTo(430, 16); g.lineTo(250, 384); g.lineTo(16, 384);
    g.closePath(); g.fill();
    // 半调点
    for (var y = 22; y < 384; y += 9) {
      for (var x = 20; x < 630; x += 9) {
        var inA = x < (430 - (y - 16) * 0.45);
        var pr = inA ? 0.55 : 0.16;
        if (Math.random() > pr) continue;
        g.beginPath(); g.arc(x, y, inA ? 3.2 : 1.7, 0, Math.PI * 2);
        g.fillStyle = inA ? "rgba(10,10,16,0.55)" : "rgba(10,10,16,0.25)";
        g.fill();
      }
    }
    // 速度线
    g.strokeStyle = "rgba(10,10,16,0.85)";
    g.lineWidth = 2;
    for (var i2 = 0; i2 < 46; i2++) {
      var ang = Math.PI * (1.05 + Math.random() * 0.9);
      var r0 = 90 + Math.random() * 120, r1 = r0 + 160 + Math.random() * 220;
      var ox = 520, oy = 120;
      g.beginPath();
      g.moveTo(ox + Math.cos(ang) * r0, oy + Math.sin(ang) * r0);
      g.lineTo(ox + Math.cos(ang) * r1, oy + Math.sin(ang) * r1);
      g.stroke();
    }
    // 大号网点字块（装饰性色块，不是歌词）
    g.fillStyle = "rgba(10,10,16,0.92)";
    g.fillRect(40, 296, 168, 34);
    g.fillStyle = "#f3ead7";
    g.font = "900 22px Impact,'Arial Black',sans-serif";
    g.fillText("PANEL " + (hueShift + 1), 54, 322);
    g.restore();
    // 框：黑 + 白 keyline
    g.strokeStyle = "#0a0a10"; g.lineWidth = 14; g.strokeRect(7, 7, 626, 386);
    g.strokeStyle = "rgba(243,234,215,0.85)"; g.lineWidth = 3; g.strokeRect(17, 17, 606, 366);
    return texFrom(c, 1, 1);
  }

  /* ============================================================
     4. 场景
     ============================================================ */
  var renderer = null, scene = null, camera = null, camA = null, camB = null;
  var glReady = false, glFailed = false;
  var rtMain = null, rtA = null, rtB = null;
  var boxGeo = null, halftoneTex = null, dotTex = null;
  var plateGroup = null, plateMesh = null, plateRim = null;
  var sunA = null, sunB = null, skyMesh = null;
  var shardList = [], ringList = [];
  var points = null;
  var sfxPool = [];
  var lineCur = null, lineOld = [];
  var camSlam = 0, camShake = 0;
  var beatE = 0, liveBass = 0, liveMid = 0, liveTreble = 0, liveBpm = 0;
  var clockT = 0;
  var palette = [];

  function initPalette() {
    var ac = accentRGB;
    palette = [
      new THREE.Color(0x18c8ff),
      new THREE.Color(0xff2e88),
      new THREE.Color(0xffd21e),
      new THREE.Color(ac[0] / 255, ac[1] / 255, ac[2] / 255),
      new THREE.Color(0xf2542d),
      new THREE.Color(0x9d6bff)
    ];
  }

  function make3DPanel(tex, x, y, z, rx, ry, sx, sy) {
    var g = new THREE.Group();
    var geo = new THREE.PlaneGeometry(sx, sy);
    var mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    var m = new THREE.Mesh(geo, mat);
    g.add(m);
    var back = new THREE.Mesh(new THREE.BoxGeometry(sx * 1.06, sy * 1.06, 0.35), new THREE.MeshStandardMaterial({ color: 0x0a0a12, roughness: 0.9 }));
    back.position.z = -0.25;
    g.add(back);
    g.position.set(x, y, z);
    g.rotation.set(rx, ry, 0);
    return g;
  }

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07070c);
    scene.fog = new THREE.Fog(0x07070c, 40, 105);

    /* --- 灯光 --- */
    scene.add(new THREE.AmbientLight(0xffffff, 1.05));
    var key = new THREE.DirectionalLight(0xfff2d6, 2.0);
    key.position.set(-9, 13, 15);
    scene.add(key);
    var rimL = new THREE.DirectionalLight(0xff2e88, 1.15);
    rimL.position.set(12, 4, 6);
    scene.add(rimL);
    var pm = new THREE.PointLight(0xff2e88, 420, 90, 2);
    pm.position.set(-13, 3, 10);
    scene.add(pm);
    var pc = new THREE.PointLight(0x18c8ff, 360, 90, 2);
    pc.position.set(13, -4, 9);
    scene.add(pc);

    /* --- 天空 / 放射背板 --- */
    skyMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(190, 116),
      new THREE.MeshBasicMaterial({ map: makeSkyTex(), fog: false })
    );
    skyMesh.position.set(0, 6, -56);
    scene.add(skyMesh);

    sunA = new THREE.Mesh(
      new THREE.CircleGeometry(34, 96),
      new THREE.MeshBasicMaterial({ map: makeSunTex(), transparent: true, opacity: 0.95, depthWrite: false, fog: false })
    );
    sunA.position.set(0, 1.5, -26);
    scene.add(sunA);

    sunB = new THREE.Mesh(
      new THREE.RingGeometry(26, 27.4, 96),
      new THREE.MeshBasicMaterial({ color: 0xffd21e, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    sunB.position.set(0, 1.5, -25.5);
    scene.add(sunB);

    /* --- 地面网点 --- */
    var floorTex = halftoneTex.clone();
    floorTex.needsUpdate = true;
    floorTex.repeat.set(46, 46);
    var floor = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshStandardMaterial({ color: 0x0b0d1c, roughness: 0.92, metalness: 0.08, map: floorTex })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -8.5;
    scene.add(floor);

    /* --- 3D 漫画分镜框（真正的空间里） --- */
    var t0 = makePanelTex(0), t1 = makePanelTex(1), t2 = makePanelTex(2);
    var p1 = make3DPanel(t0, -15.5, 6.5, -15, 0.03, 0.42, 14.5, 9);
    var p2 = make3DPanel(t1, 16.0, -3.6, -21, -0.06, -0.52, 13.5, 8.6);
    var p3 = make3DPanel(t2, 4.0, -7.5, -36, 0.10, -0.1, 18, 11);
    scene.add(p1); scene.add(p2); scene.add(p3);

    /* --- 漂浮碎片 --- */
    var tri = new THREE.Shape();
    tri.moveTo(0, 1.15); tri.lineTo(1.0, -0.6); tri.lineTo(-0.95, -0.72); tri.closePath();
    var triGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.16, bevelEnabled: false });
    for (var i = 0; i < 26; i++) {
      var col = palette[i % palette.length];
      var mat = new THREE.MeshStandardMaterial({
        color: col, map: halftoneTex, roughness: 0.55, metalness: 0.12,
        emissive: col, emissiveIntensity: 0.22, side: THREE.DoubleSide
      });
      var mm = new THREE.Mesh(triGeo, mat);
      var side = Math.random() < 0.5 ? -1 : 1;
      var sx = side * (7.5 + Math.random() * 16);
      var sy = (Math.random() - 0.5) * 15;
      var sz = -32 + Math.random() * 42;
      if (sz > 1 && Math.abs(sy) < 4.6 && Math.abs(sx) < 11) sy += (sy >= 0 ? 1 : -1) * 5.2;
      mm.position.set(sx, sy, sz);
      mm.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      mm.scale.setScalar(0.5 + Math.random() * 1.9);
      mm.userData.spin = new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.4);
      mm.userData.bob = Math.random() * 6.28;
      scene.add(mm);
      shardList.push(mm);
    }

    /* --- 环 --- */
    for (var r = 0; r < 3; r++) {
      var rg = new THREE.Mesh(
        new THREE.TorusGeometry(13 + r * 4.5, 0.075 + r * 0.02, 8, 160),
        new THREE.MeshBasicMaterial({ color: r === 0 ? 0xffd21e : (r === 1 ? 0xff2e88 : 0x18c8ff), transparent: true, opacity: 0.42 })
      );
      rg.position.set(0, 0.8, -12 - r * 7);
      rg.rotation.set(1.2 + r * 0.12, 0.12 * r, 0.1 * r);
      rg.userData.spin = 0.05 + r * 0.02;
      scene.add(rg);
      ringList.push(rg);
    }

    /* --- 网点粒子 --- */
    var N = 1500;
    var pg = new THREE.BufferGeometry();
    var pos = new Float32Array(N * 3);
    var colr = new Float32Array(N * 3);
    var cc = new THREE.Color();
    for (var pi = 0; pi < N; pi++) {
      pos[pi * 3] = (Math.random() - 0.5) * 62;
      pos[pi * 3 + 1] = (Math.random() - 0.5) * 36;
      pos[pi * 3 + 2] = -40 + Math.random() * 56;
      cc.copy(palette[pi % 4]);
      colr[pi * 3] = cc.r; colr[pi * 3 + 1] = cc.g; colr[pi * 3 + 2] = cc.b;
    }
    pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    pg.setAttribute("color", new THREE.BufferAttribute(colr, 3));
    var pmat = new THREE.PointsMaterial({
      size: 0.30, map: dotTex, vertexColors: true, transparent: true,
      opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    });
    points = new THREE.Points(pg, pmat);
    scene.add(points);

    /* --- 歌词背板：黑色爆炸星（3D 挤出） --- */
    var plateTex = halftoneTex.clone();
    plateTex.needsUpdate = true;
    plateTex.repeat.set(7, 7);
    plateGroup = new THREE.Group();
    plateMesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(starburstShape(20, 6.7, 3.95), { depth: 0.6, bevelEnabled: true, bevelSize: 0.10, bevelThickness: 0.10, bevelSegments: 1 }),
      new THREE.MeshStandardMaterial({
        color: 0x12162b, roughness: 0.82, metalness: 0.08,
        map: plateTex, emissive: 0x0a0e20, emissiveIntensity: 0.9
      })
    );
    plateMesh.position.z = 0.75;
    plateGroup.add(plateMesh);

    plateRim = new THREE.Mesh(
      new THREE.ExtrudeGeometry(starburstShape(20, 7.55, 4.25), { depth: 0.4, bevelEnabled: false }),
      new THREE.MeshBasicMaterial({ color: 0xffd21e })
    );
    plateRim.position.z = 0.30;
    plateGroup.add(plateRim);

    var plateRim2 = new THREE.Mesh(
      new THREE.ExtrudeGeometry(starburstShape(20, 8.05, 4.5), { depth: 0.3, bevelEnabled: false }),
      new THREE.MeshBasicMaterial({ color: 0xff2e88 })
    );
    plateRim2.position.z = 0.10;
    plateGroup.add(plateRim2);

    plateGroup.position.set(0, 0.75, 0.6);
    plateGroup.scale.y = 0.84;
    scene.add(plateGroup);
  }

  function starburstShape(spikes, rOuter, rInner) {
    var sh = new THREE.Shape();
    var total = spikes * 2;
    for (var i = 0; i < total; i++) {
      var a = i / total * Math.PI * 2 - Math.PI / 2;
      var rr = (i % 2 === 0) ? rOuter : rInner;
      var jitter = 0.87 + ((i * 37) % 11) / 90;
      var x = Math.cos(a) * rr * jitter;
      var y = Math.sin(a) * rr * jitter;
      if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
    }
    sh.closePath();
    return sh;
  }

  /* --- 渲染目标 --- */
  function makeTargets() {
    var w = Math.max(2, Math.floor(W * DPR));
    var h = Math.max(2, Math.floor(H * DPR));
    var opt = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false
    };
    if (rtMain) { rtMain.dispose(); rtA.dispose(); rtB.dispose(); }
    rtMain = new THREE.WebGLRenderTarget(w, h, opt);
    rtA = new THREE.WebGLRenderTarget(w, h, opt);
    rtB = new THREE.WebGLRenderTarget(w, h, opt);
  }

  function resizeGL() {
    screenSize();
    if (!renderer) return;
    try {
      renderer.setPixelRatio(DPR);
      renderer.setSize(W, H, false);
      makeTargets();
      var asp = W / Math.max(1, H);
      camera.aspect = asp; camera.updateProjectionMatrix();
      camA.aspect = asp; camA.updateProjectionMatrix();
      camB.aspect = asp; camB.updateProjectionMatrix();
      if (postMat && postMat.uniforms) {
        postMat.uniforms.uRes.value.set(W * DPR, H * DPR);
        postMat.uniforms.uAspect.value = asp;
      }
      if (lineCur) {
        lineCur.fit = lineFit(lineCur);
        if (!lineCur.entering) lineCur.group.scale.setScalar(lineCur.fit);
      }
      for (var li = 0; li < lineOld.length; li++) {
        lineOld[li].fit = lineFit(lineOld[li]);
        lineOld[li].group.scale.setScalar(lineOld[li].fit);
      }
    } catch (e) { report(e); }
  }

  function initGL() {
    if (glReady || glFailed) return;
    glFailed = true;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance"
      });
      renderer.setPixelRatio(DPR);
      renderer.setSize(W, H, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x07070c, 1);

      halftoneTex = makeHalftoneTex();
      dotTex = makeDotTex();
      boxGeo = new THREE.BoxGeometry(1, 1, 1);
      initPalette();
      buildScene();

      camera = new THREE.PerspectiveCamera(38, W / Math.max(1, H), 0.1, 240);
      camera.position.set(0, 1.0, 22);
      camera.lookAt(0, 0.75, 0);

      camA = new THREE.PerspectiveCamera(46, W / Math.max(1, H), 0.1, 240);
      camA.position.set(11.5, 7.0, 15.5);
      camA.lookAt(0, 0.4, 1.5);

      camB = new THREE.PerspectiveCamera(56, W / Math.max(1, H), 0.1, 240);
      camB.position.set(-8.5, -5.2, 12.5);
      camB.lookAt(0, 0.9, 3.2);

      makeTargets();
      buildPost();
      buildSfxPool();

      glReady = true;
      glFailed = false;
      noglEl.style.display = "none";
      resizeGL();
      applyAccentToPost();
      S.idx = idxAt(S.t);
      shownIdx = -99;
      syncLine(S.idx);
    } catch (e) {
      report(e);
      noglEl.style.display = "flex";
    }
  }

  /*__GL_END__*/

  /* ============================================================
     5. 3D 歌词：字形点云 -> 体素挤出 -> InstancedMesh
     ============================================================ */
  var GHOST_COLOR = 0x9aa4c9;
  var GHOST_EMISSIVE = 0x3b4874;
  var letterCols = [];

  function refreshLetterCols() {
    if (!palette.length) return;
    letterCols = [palette[0], palette[1], palette[2]];
  }

  // 文字所在的 z=3 平面，距主相机约 19 个世界单位；按当前画幅算出安全宽度
  function viewMaxW() {
    var asp = W / Math.max(1, H);
    var visH = 2 * 19 * Math.tan(38 * Math.PI / 360);
    var visW = visH * asp;
    return Math.max(4.6, Math.min(20.0, visW * 0.82));
  }

  function lineFit(ln) {
    if (!ln || !ln.width) return 1;
    return Math.max(0.40, Math.min(1, viewMaxW() / ln.width));
  }

  function makeGlyphUnit(ch, latin, colorObj) {
    var gd = glyphData(ch, latin);
    var hgt = Math.max(0.06, gd.v1 - gd.v0);
    var sc = 1 / hgt;
    var cx = (gd.u0 + gd.u1) * 0.5;
    var cy = (gd.v0 + gd.v1) * 0.5;
    var pts = gd.pts;
    var n = Math.min(pts.length, 620);
    var layers = 3;
    var count = Math.max(1, n * layers);

    var mat = new THREE.MeshStandardMaterial({
      color: GHOST_COLOR,
      map: halftoneTex,
      roughness: 0.42,
      metalness: 0.18,
      emissive: GHOST_EMISSIVE,
      emissiveIntensity: 0.75
    });
    var omat = new THREE.MeshBasicMaterial({ color: 0x05060b });

    var mesh = new THREE.InstancedMesh(boxGeo, mat, count);
    var outline = new THREE.InstancedMesh(boxGeo, omat, count);
    mesh.frustumCulled = false;
    outline.frustumCulled = false;

    var cell = Math.max(0.030, gd.cell * sc * 1.46);
    var m = new THREE.Matrix4();
    var idx = 0;
    for (var i = 0; i < n; i++) {
      var p = pts[i];
      var px = (p[0] - cx) * sc;
      var py = (p[1] - cy) * sc;
      for (var l = 0; l < layers; l++) {
        var kk = 1 - l * 0.10;
        var sz = cell * kk;
        var zz = -l * 0.155;
        m.makeScale(sz, sz, sz * 0.94);
        m.setPosition(px, py, zz);
        mesh.setMatrixAt(idx, m);
        var oo = cell * 1.42 * kk;
        m.makeScale(oo, oo, oo * 0.94);
        m.setPosition(px, py, zz - 0.09);
        outline.setMatrixAt(idx, m);
        idx++;
      }
    }
    for (; idx < count; idx++) {
      m.makeScale(0.0001, 0.0001, 0.0001);
      m.setPosition(0, 0, 0);
      mesh.setMatrixAt(idx, m);
      outline.setMatrixAt(idx, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    outline.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere && mesh.computeBoundingSphere();

    var group = new THREE.Group();
    group.add(outline);
    group.add(mesh);

    return {
      group: group,
      mesh: mesh,
      outline: outline,
      mat: mat,
      omat: omat,
      w: (gd.u1 - gd.u0) * sc,
      h: 1,
      color: colorObj ? colorObj.clone() : null
    };
  }

  function lineTimes(line, n) {
    var out = new Array(n);
    var d = (isFinite(line.dur) && line.dur > 0) ? line.dur : 3.2;
    var cs = line.chars;
    if (cs && cs.length) {
      var first = null;
      for (var j = 0; j < cs.length; j++) {
        if (cs[j] && isFinite(Number(cs[j].t))) { first = Number(cs[j].t); break; }
      }
      var rel = (first != null && first < line.t - 0.08);
      for (var i = 0; i < n; i++) {
        var jj = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
        var rec = cs[jj] || null;
        var ct = (rec && isFinite(Number(rec.t))) ? Number(rec.t) : null;
        if (ct == null) out[i] = line.t + d * 0.85 * i / Math.max(1, n);
        else out[i] = rel ? (line.t + ct) : ct;
      }
    } else {
      for (var i2 = 0; i2 < n; i2++) {
        out[i2] = line.t + d * 0.85 * i2 / Math.max(1, n);
      }
    }
    return out;
  }

  function buildLine(line, index) {
    var text = (line.text == null) ? "" : String(line.text);
    var chars = Array.from(text);
    if (!chars.length) return null;
    if (chars.length > 44) chars = chars.slice(0, 44);
    var n = chars.length;
    var times = lineTimes(line, n);

    var maxW = viewMaxW();
    var rowsGuess = n <= 11 ? 1 : (n <= 22 ? 2 : 3);
    var perRow = Math.ceil(n / rowsGuess);
    var charH = Math.min(3.15, maxW / Math.max(1, perRow * 1.10));
    charH = Math.min(charH, 8.2 / (rowsGuess * 1.42));
    charH = Math.max(0.42, charH);

    refreshLetterCols();
    var seed = (index * 5) % 3;
    var items = [];
    for (var k = 0; k < n; k++) {
      var ch = chars[k];
      if (ch === " " || ch === "　" || ch === "\t") {
        items.push({ space: true, w: charH * 0.52, ch: ch });
        continue;
      }
      var col = letterCols.length ? letterCols[(k + seed) % letterCols.length] : new THREE.Color(0xffd21e);
      var gu = null;
      try { gu = makeGlyphUnit(ch, false, col); } catch (e) { report(e); }
      if (!gu) { items.push({ space: true, w: charH * 0.5, ch: ch }); continue; }
      gu.group.scale.setScalar(charH);
      var wid = Math.max(charH * 0.22, gu.w * charH);
      items.push({
        space: false,
        sub: gu.group,
        mesh: gu.mesh,
        outline: gu.outline,
        mat: gu.mat,
        omat: gu.omat,
        color: gu.color,
        w: wid,
        h: charH,
        ct: (isFinite(times[k]) ? times[k] : line.t),
        lit: false,
        litAt: -99,
        baseY: 0,
        rotZ: (Math.random() - 0.5) * 0.08,
        jitterZ: (Math.random() - 0.5) * 0.5,
        ch: ch
      });
    }

    var gap = charH * 0.075;
    var rows = [], row = [], rw = 0;
    for (var it = 0; it < items.length; it++) {
      var item = items[it];
      if (row.length && (rw + item.w) > maxW) {
        rows.push({ items: row, w: rw });
        row = []; rw = 0;
      }
      row.push(item);
      rw += item.w + gap;
    }
    if (row.length) rows.push({ items: row, w: rw });

    var rowGap = charH * 1.40;
    var group = new THREE.Group();
    var mats = [];
    var charList = [];
    var maxRowW = 0;

    for (var r = 0; r < rows.length; r++) {
      var rData = rows[r];
      var total = Math.max(0, rData.w - gap);
      if (total > maxRowW) maxRowW = total;
      var xx = -total * 0.5;
      var yy = (rows.length - 1) * 0.5 * rowGap - r * rowGap;
      for (var q = 0; q < rData.items.length; q++) {
        var im = rData.items[q];
        if (!im.space) {
          im.sub.position.set(xx + im.w * 0.5, yy, im.jitterZ);
          im.sub.rotation.set((Math.random() - 0.5) * 0.10, (Math.random() - 0.5) * 0.2, im.rotZ);
          group.add(im.sub);
          mats.push(im.mat);
          mats.push(im.omat);
          charList.push(im);
        }
        xx += im.w + gap;
      }
    }

    group.position.set(0, 0.85, 3);
    group.rotation.set(0, 0, 0);

    return {
      group: group,
      chars: charList,
      mats: mats,
      born: clockT,
      entering: true,
      leaving: -1,
      idx: index,
      seed: seed,
      width: maxRowW,
      fit: 1
    };
  }

  function disposeLine(ln) {
    if (!ln) return;
    try {
      if (ln.group && ln.group.parent) ln.group.parent.remove(ln.group);
      for (var i = 0; i < ln.chars.length; i++) {
        var c = ln.chars[i];
        if (c.mesh && c.mesh.dispose) c.mesh.dispose();
        if (c.outline && c.outline.dispose) c.outline.dispose();
        if (c.mat) c.mat.dispose();
        if (c.omat) c.omat.dispose();
      }
    } catch (e) { report(e); }
  }

  function retireLine(ln) {
    if (!ln || ln.leaving >= 0) return;
    ln.leaving = clockT;
    for (var i = 0; i < ln.mats.length; i++) {
      var mm = ln.mats[i];
      // 退场时会一路飞向镜头；黑色描边层若保持不透明，靠近镜头时会糊成整屏黑块
      try { mm.transparent = true; mm.opacity = 1; mm.depthWrite = false; mm.needsUpdate = true; } catch (e) {}
    }
    lineOld.push(ln);
  }

  function igniteChar(c, settled) {
    if (c.lit) return;
    c.lit = true;
    c.litAt = settled ? (clockT - 0.6) : clockT;
    try {
      c.mat.color.copy(c.color);
      c.mat.emissive.copy(c.color).multiplyScalar(0.62);
      c.mat.emissiveIntensity = 1.15;
    } catch (e) { report(e); }
  }

  var shownIdx = -99;
  var plateTarget = { sx: 1, sy: 0.84, rot: 0, y: 0.85 };

  function syncLine(idx) {
    if (idx === shownIdx) return;
    shownIdx = idx;
    if (lineCur) { retireLine(lineCur); lineCur = null; }
    if (idx < 0) return;
    var line = S.lines[idx];
    if (!line || !line.text) return;
    try {
      lineCur = buildLine(line, idx);
      if (lineCur) {
        scene.add(lineCur.group);
        var w = lineCur.width || 12;
        plateTarget.sx = Math.max(0.62, Math.min(1.45, w / 12.0));
        plateTarget.sy = 0.84 * Math.min(1, Math.max(0.42, (W / Math.max(1, H)) / 1.55));
        plateTarget.rot = (Math.random() - 0.5) * 0.30;
        camSlam = RM ? 0.3 : 1;
        var pre = 0;
        for (var i = 0; i < lineCur.chars.length; i++) {
          if (lineCur.chars[i].ct <= S.t + 0.03) pre++;
        }
        if (pre > 0 && lineCur.chars.length) {
          for (var j = 0; j < lineCur.chars.length; j++) {
            if (lineCur.chars[j].ct <= S.t + 0.03) igniteChar(lineCur.chars[j], true);
          }
        }
      }
    } catch (e) { report(e); }
  }

  function syncAllLines() {
    if (lineCur) { disposeLine(lineCur); lineCur = null; }
    for (var i = 0; i < lineOld.length; i++) disposeLine(lineOld[i]);
    lineOld.length = 0;
    shownIdx = -99;
    if (glReady) syncLine(S.idx);
  }

  /* ============================================================
     6. 拟声词（同样是 3D 体素字，装饰性，不是歌词）
     ============================================================ */
  var SFX_WORDS = ["POW!", "BAM!", "ZAP!", "KRAK!", "WHAM!", "BOOM!"];
  var sfxIndex = 0;
  var sfxCooldown = 0;

  function buildSfxPool() {
    refreshLetterCols();
    for (var w = 0; w < SFX_WORDS.length; w++) {
      var word = SFX_WORDS[w];
      var g = new THREE.Group();
      var chars = Array.from(word);
      var size = 0.66;
      var items = [];
      var total = 0;
      var col = (w % 2 === 0) ? new THREE.Color(0xffd21e) : new THREE.Color(0xff2e88);
      for (var k = 0; k < chars.length; k++) {
        if (chars[k] === " ") { items.push(null); total += size * 0.4; continue; }
        var gu = null;
        try { gu = makeGlyphUnit(chars[k], true, col); } catch (e) { report(e); }
        if (!gu) { items.push(null); total += size * 0.5; continue; }
        var wd = Math.max(size * 0.2, gu.w * size);
        gu.group.scale.setScalar(size);
        gu.mat.transparent = true;
        gu.omat.transparent = true;
        gu.mat.color.copy(col);
        gu.mat.emissive.copy(col).multiplyScalar(0.7);
        gu.mat.emissiveIntensity = 1.3;
        items.push({ sub: gu.group, mat: gu.mat, omat: gu.omat, w: wd });
        g.add(gu.group);
        total += wd + size * 0.07;
      }
      var x = -total * 0.5;
      for (var q = 0; q < items.length; q++) {
        if (items[q]) {
          items[q].sub.position.set(x + items[q].w * 0.5, 0, 0);
          x += items[q].w + size * 0.07;
        } else x += size * 0.45;
      }
      g.visible = false;
      g.userData = { alive: false, age: 0, life: 0.82, mats: [], spin: 0, vx: 0, vy: 0 };
      for (var mi = 0; mi < items.length; mi++) {
        if (items[mi]) { g.userData.mats.push(items[mi].mat); g.userData.mats.push(items[mi].omat); }
      }
      scene.add(g);
      sfxPool.push(g);
    }
  }

  function spawnSfx(level) {
    if (RM) return;
    if (sfxCooldown > 0) return;
    sfxCooldown = 1.05;
    var g = null;
    for (var i = 0; i < sfxPool.length; i++) {
      var cand = sfxPool[(sfxIndex + i) % sfxPool.length];
      if (!cand.userData.alive) { g = cand; sfxIndex = (sfxIndex + i + 1) % sfxPool.length; break; }
    }
    if (!g) {
      g = sfxPool[sfxIndex % sfxPool.length];
      sfxIndex = (sfxIndex + 1) % sfxPool.length;
    }
    var side = Math.random() < 0.5 ? -1 : 1;
    g.position.set(side * (7.5 + Math.random() * 5.5), 0.2 + Math.random() * 3.4, 8.5 + Math.random() * 4.0);
    g.rotation.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.55);
    g.scale.setScalar(0.15);
    g.visible = true;
    g.userData.alive = true;
    g.userData.age = 0;
    g.userData.vx = side * (1.2 + Math.random() * 1.8);
    g.userData.vy = 1.4 + Math.random() * 2.0;
    g.userData.spin = (Math.random() - 0.5) * 3.2;
    for (var mi = 0; mi < g.userData.mats.length; mi++) {
      try { g.userData.mats[mi].opacity = 1; } catch (e) {}
    }
  }

  function updateSfx(dt) {
    if (sfxCooldown > 0) sfxCooldown -= dt;
    for (var i = 0; i < sfxPool.length; i++) {
      var g = sfxPool[i];
      if (!g.userData.alive) continue;
      g.userData.age += dt;
      var age = g.userData.age;
      if (age >= g.userData.life) {
        g.userData.alive = false;
        g.visible = false;
        continue;
      }
      var q = Math.min(1, age / 0.30);
      q = Math.floor(q * 4) / 4;
      var s = 0.15 + q * 1.55;
      g.scale.setScalar(s);
      g.position.x += g.userData.vx * dt;
      g.position.y += g.userData.vy * dt;
      g.position.z += 2.4 * dt;
      g.rotation.z += g.userData.spin * dt;
      var fade = 1 - Math.max(0, (age - 0.46) / (g.userData.life - 0.46));
      for (var mi = 0; mi < g.userData.mats.length; mi++) {
        try { g.userData.mats[mi].opacity = Math.max(0, Math.min(1, fade)); } catch (e) {}
      }
    }
  }

  /* ============================================================
     7. 每帧更新
     ============================================================ */
  function updateLines(now) {
    if (!lineCur) return;
    var ln = lineCur;
    var age = clockT - ln.born;

    if (ln.entering) {
      var qq = Math.min(1, age / 0.52);
      var stepQ = Math.floor(qq * 7) / 7;
      var e = 1 - Math.pow(1 - stepQ, 5);
      ln.group.position.z = -36 + 39 * e;
      ln.group.position.x = (1 - e) * (ln.seed - 1) * 2.6;
      ln.group.rotation.y = (1 - e) * 0.9;
      ln.group.rotation.z = (1 - e) * -0.25;
      ln.fit = lineFit(ln);
      var sc = (0.42 + 0.58 * e) * ln.fit;
      ln.group.scale.setScalar(sc);
      if (qq >= 1) {
        ln.entering = false;
        ln.group.position.set(0, 0.85, 3);
        ln.group.rotation.set(0, 0, 0);
        ln.group.scale.setScalar(ln.fit);
      }
    } else {
      ln.group.position.z = 3 + Math.sin(clockT * 0.9 + ln.seed) * 0.06;
    }

    for (var i = 0; i < ln.chars.length; i++) {
      var c = ln.chars[i];
      if (!c.lit && c.ct <= S.t + 0.03) igniteChar(c, false);
      if (c.lit) {
        var a = clockT - c.litAt;
        var p = Math.min(1, Math.max(0, a / 0.30));
        var st = Math.floor(p * 4) / 4;
        var ss = (st < 1) ? (0.34 + st * 1.08) : 1.0;
        c.sub.scale.setScalar(c.h * ss);
        c.sub.position.z = c.jitterZ + (1 - st) * (1 - st) * 2.4;
        c.sub.rotation.z = c.rotZ + (1 - st) * 0.55;
      } else {
        c.sub.scale.setScalar(c.h);
      }
    }

    // 背板跟随
    if (plateGroup) {
      plateGroup.scale.x += (plateTarget.sx - plateGroup.scale.x) * Math.min(1, 0.08);
      plateGroup.rotation.z += (plateTarget.rot - plateGroup.rotation.z) * Math.min(1, 0.06);
      var pulse = plateTarget.sy * (1 + beatE * 0.05);
      plateGroup.scale.y += ((pulse) - plateGroup.scale.y) * Math.min(1, 0.12);
    }
  }

  function updateRetired(dt) {
    for (var i = lineOld.length - 1; i >= 0; i--) {
      var ln = lineOld[i];
      var age = clockT - ln.leaving;
      ln.group.position.z += dt * 30;
      ln.group.position.x += dt * (ln.seed - 1) * 5.5;
      ln.group.rotation.y += dt * 0.8;
      ln.group.rotation.z += dt * 0.35;
      // 与 0.62s 的退场寿命同步淡出，避免飞过镜头时变成黑块
      var fade = Math.max(0, Math.min(1, 1 - age / 0.62));
      for (var mi = 0; mi < ln.mats.length; mi++) {
        try { ln.mats[mi].opacity = fade; } catch (e) {}
      }
      if (age > 0.62) {
        disposeLine(ln);
        lineOld.splice(i, 1);
      }
    }
  }

  function updateWorld(dt) {
    if (!glReady) return;

    if (sunA) { sunA.rotation.z = clockT * (RM ? 0.015 : 0.075); }
    if (sunB) { sunB.rotation.z = -clockT * (RM ? 0.02 : 0.12); sunB.scale.setScalar(1 + liveBass * 0.05); }
    if (skyMesh) { skyMesh.position.x = Math.sin(clockT * 0.05) * 1.6; }

    for (var i = 0; i < shardList.length; i++) {
      var s = shardList[i];
      var sp = s.userData.spin;
      s.rotation.x += sp.x * dt * (RM ? 0.2 : 1);
      s.rotation.y += sp.y * dt * (RM ? 0.2 : 1);
      s.rotation.z += sp.z * dt * (RM ? 0.2 : 1);
      s.position.y += Math.sin(clockT * 0.6 + s.userData.bob) * dt * 0.42 * (RM ? 0.2 : 1);
    }
    for (var r = 0; r < ringList.length; r++) {
      ringList[r].rotation.z += ringList[r].userData.spin * dt * (RM ? 0.2 : 1);
    }
    if (points) {
      points.rotation.y += dt * 0.012 * (RM ? 0.15 : 1);
      points.rotation.z += dt * 0.004;
      points.position.z = Math.sin(clockT * 0.3) * 1.2;
      points.material.size = 0.28 + liveBass * 0.22 + beatE * 0.10;
    }

    // 主相机：手持 / 砸镜 / 节拍呼吸
    var shakeOn = (window.__liziShake !== false);
    var hh = shakeOn ? (RM ? 0.20 : 1.0) : 0;
    var nx = (Math.sin(clockT * 0.62) * 0.30 + Math.sin(clockT * 1.87 + 1.3) * 0.14) * hh;
    var ny = (Math.sin(clockT * 0.48 + 0.7) * 0.22 + Math.sin(clockT * 2.23 + 0.2) * 0.10) * hh;
    camSlam *= Math.exp(-dt * 4.6);
    var zBase = 22 - camSlam * 8.5 - beatE * 0.9;
    camera.position.set(nx, 1.0 + ny, zBase);
    camera.fov = 38 + beatE * 2.2 + liveBass * 0.8;
    camera.updateProjectionMatrix();
    camera.lookAt(nx * 0.35, 0.78 + ny * 0.3, 0);
    camera.rotation.z += Math.sin(clockT * 0.9) * 0.006 * hh + (shakeOn ? beatE * 0.01 * (Math.random() - 0.5) : 0);

    // 副机位（分镜格）
    var oa = clockT * (RM ? 0.02 : 0.085);
    camA.position.set(Math.cos(oa) * 11.5, 7.0 + Math.sin(oa * 0.8) * 1.5, 15.5 + Math.sin(oa) * 3.2);
    camA.lookAt(0, 0.4, 1.5);
    camA.fov = 46 + liveTreble * 3;
    camA.updateProjectionMatrix();

    var ob = clockT * (RM ? 0.015 : 0.06);
    camB.position.set(-8.5 - Math.sin(ob) * 3.0, -5.2 + Math.cos(ob * 1.3) * 1.4, 12.5 + Math.cos(ob) * 2.0);
    camB.lookAt(0, 0.9, 3.2);
    camB.fov = 56 + liveMid * 4;
    camB.updateProjectionMatrix();

    updateLines();
    updateSfx(dt);
    updateRetired(dt);
  }

  function idxAt(t) {
    var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      var tt = a[m] && isFinite(a[m].t) ? a[m].t : 0;
      if (tt <= t + 0.02) { best = m; lo = m + 1; } else hi = m - 1;
    }
    return best;
  }

  function fmtTime(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60);
    var s = Math.floor(t % 60);
    var f = Math.floor((t % 1) * 12);
    function p2(v) { return v < 10 ? "0" + v : "" + v; }
    return p2(m) + ":" + p2(s) + ":" + p2(f);
  }

  var hudAt = 0;
  function updateHud(nowMs) {
    if (nowMs - hudAt < 140) return;
    hudAt = nowMs;
    try {
      if (tcEl) tcEl.innerHTML = fmtTime(S.t).replace(/^(\d\d):(\d\d):(\d\d)$/, function (_, a, b, c) {
        return a + ":<b>" + b + "</b>:" + c;
      });
      if (beatTagEl) beatTagEl.textContent = beatE > 0.22 ? "BEAT / HIT" : (S.playing ? "ROLLING" : "HOLD");
      if (fpsTagEl) fpsTagEl.textContent = (liveBpm > 30 ? Math.round(liveBpm) + " BPM" : "12FPS") + " / 30LPI";
    } catch (e) { report(e); }
  }

  function setSongLabel(p) {
    try {
      if (!songEl) return;
      var nm = p && p.song ? p.song.name : "";
      var ar = p && p.song ? p.song.artists : "";
      if (Array.isArray(ar)) ar = ar.filter(Boolean).join(" / ");
      ar = ar == null ? "" : String(ar);
      nm = nm == null ? "" : String(nm);
      var s = nm || "UNTITLED";
      if (ar) s += " — " + ar;
      songEl.textContent = s.slice(0, 46);
    } catch (e) {}
  }

  /*__LINES_END__*/

  /* ============================================================
     8. 后处理：多分镜拼贴 + CMYK 半调 + 套色错版 + 速度线
     ============================================================ */
  var postScene = null, postCam = null, postMat = null;

  var POST_VERT = [
    "varying vec2 vUv;",
    "void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"
  ].join("\n");

  var POST_FRAG = [
    "precision highp float;",
    "varying vec2 vUv;",
    "uniform sampler2D tMain;",
    "uniform sampler2D tA;",
    "uniform sampler2D tB;",
    "uniform vec2 uRes;",
    "uniform float uAspect;",
    "uniform float uTime;",
    "uniform float uBeat;",
    "uniform float uFlash;",
    "uniform float uSpeed;",
    "uniform float uErr;",
    "uniform float uPrint;",
    "uniform float uRM;",
    "uniform vec3 uAccent;",
    "uniform vec3 uInk;",
    "uniform vec3 uPaper;",
    "uniform vec2 uFocus;",

    "vec2 rot2(vec2 p, float a){ float c=cos(a), s=sin(a); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }",
    "float sdRect(vec2 p, vec2 c, vec2 h, float a){",
    "  vec2 q = rot2(p - c, -a);",
    "  vec2 d = abs(q) - h;",
    "  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);",
    "}",
    "float band(float d, float r){ return (1.0 - smoothstep(0.0, 0.0105, d)) * step(0.0, d); }",
    "float keyline(float d, float off){ return 1.0 - smoothstep(0.0, 0.0017, abs(d + off)); }",

    "float inkDot(vec2 px, float ang, float scale, float amt){",
    "  vec2 q = rot2(px, ang) / scale;",
    "  vec2 f = fract(q) - 0.5;",
    "  float r = length(f);",
    "  float rad = 0.72 * sqrt(clamp(amt, 0.0, 1.0));",
    "  return 1.0 - smoothstep(rad - 0.10, rad + 0.10, r);",
    "}",

    "vec3 compAt(vec2 uv){",
    "  vec3 col = texture2D(tMain, uv).rgb;",
    "  vec2 p = vec2(uv.x * uAspect, uv.y);",
    "  float dA = sdRect(p, vec2(uAspect * 0.792, 0.776), vec2(uAspect * 0.188, 0.190), 0.17);",
    "  float dB = sdRect(p, vec2(uAspect * 0.196, 0.200), vec2(uAspect * 0.146, 0.150), -0.14);",
    "  float aa = 0.0018;",
    "  vec2 lA = rot2(p - vec2(uAspect * 0.792, 0.776), -0.17) / (vec2(uAspect * 0.188, 0.190) * 2.0) + 0.5;",
    "  vec2 lB = rot2(p - vec2(uAspect * 0.196, 0.200), 0.14) / (vec2(uAspect * 0.146, 0.150) * 2.0) + 0.5;",
    "  vec3 cA = texture2D(tA, clamp(lA, 0.0, 1.0)).rgb * vec3(1.05, 0.99, 0.93);",
    "  vec3 cB = texture2D(tB, clamp(lB, 0.0, 1.0)).rgb * vec3(0.95, 1.01, 1.07);",
    "  col = mix(col, cA, 1.0 - smoothstep(-aa, aa, dA));",
    "  col = mix(col, uInk, band(dA, 0.0130));",
    "  col = mix(col, uPaper, keyline(dA, 0.0175) * 0.9);",
    "  col = mix(col, uPaper, keyline(dA, -0.0155) * 0.55);",
    "  col = mix(col, cB, 1.0 - smoothstep(-aa, aa, dB));",
    "  col = mix(col, uInk, band(dB, 0.0130));",
    "  col = mix(col, uPaper, keyline(dB, 0.0175) * 0.9);",
    "  col = mix(col, uPaper, keyline(dB, -0.0155) * 0.55);",
    "  return col;",
    "}",

    "vec3 print4(vec3 col, vec2 px){",
    "  float k = 1.0 - clamp(max(max(col.r, col.g), col.b), 0.0, 1.0);",
    "  float inv = max(0.0001, 1.0 - k);",
    "  vec3 cmy = clamp((vec3(1.0) - col - k) / inv, 0.0, 1.0);",
    "  float dC = inkDot(px, 0.27, 4.8, cmy.r * 0.92);",
    "  float dM = inkDot(px, 1.32, 5.1, cmy.g * 0.92);",
    "  float dY = inkDot(px, 0.00, 5.4, cmy.b * 0.92);",
    "  float dK = inkDot(px, 0.79, 4.5, k * 0.96);",
    "  vec3 res = uPaper;",
    "  res *= mix(vec3(1.0), vec3(0.07, 0.69, 0.93), dC);",
    "  res *= mix(vec3(1.0), vec3(0.94, 0.05, 0.47), dM);",
    "  res *= mix(vec3(1.0), vec3(1.00, 0.84, 0.00), dY);",
    "  res *= mix(vec3(1.0), vec3(0.035, 0.035, 0.055), dK);",
    "  return res;",
    "}",

    "float hash21(vec2 p){",
    "  p = fract(p * vec2(123.34, 456.21));",
    "  p += dot(p, p + 45.32);",
    "  return fract(p.x * p.y);",
    "}",

    "void main(){",
    "  vec2 uv = vUv;",
    "  vec2 dir = uv - uFocus;",
    "  float ab = uErr * 0.006;",
    "  vec3 col;",
    "  col.r = compAt(uv + dir * ab).r;",
    "  col.g = compAt(uv).g;",
    "  col.b = compAt(uv - dir * ab).b;",

    "  float lum = dot(col, vec3(0.299, 0.587, 0.114));",
    "  vec3 pr = print4(col, uv * uRes);",
    "  col = mix(col, pr, uPrint * (0.72 + 0.45 * smoothstep(0.15, 0.85, lum)));",

    "  vec2 dv = (uv - uFocus) * vec2(uAspect, 1.0);",
    "  float rad = length(dv);",
    "  float ang = atan(dv.y, dv.x);",
    "  float lineA = smoothstep(0.58, 0.99, sin(ang * 76.0 + uTime * 3.4));",
    "  lineA *= smoothstep(0.16, 0.33, rad) * (1.0 - smoothstep(0.60, 1.05, rad));",
    "  col = mix(col, uInk, lineA * uSpeed * 0.68);",
    "  float lineB = smoothstep(0.80, 0.995, sin(ang * 47.0 - uTime * 2.1));",
    "  lineB *= smoothstep(0.10, 0.28, rad) * (1.0 - smoothstep(0.40, 0.78, rad));",
    "  col = mix(col, vec3(1.0, 0.96, 0.86), lineB * uSpeed * 0.30);",

    "  col += uFlash * vec3(1.0, 0.96, 0.86) * 0.26;",
    "  col += uAccent * uBeat * 0.055;",

    "  vec2 p2 = vec2(uv.x * uAspect, uv.y);",
    "  float edge = min(min(p2.x, uAspect - p2.x), min(p2.y, 1.0 - p2.y));",
    "  col = mix(col, uInk, 1.0 - smoothstep(0.0075, 0.0095, edge));",
    "  col = mix(col, uPaper, (1.0 - smoothstep(0.0, 0.0016, abs(edge - 0.017))) * 0.85);",

    "  float vig = smoothstep(0.52, 1.18, length((uv - 0.5) * vec2(uAspect, 1.0)));",
    "  col *= 1.0 - 0.46 * vig;",

    "  float grain = hash21(uv * uRes + vec2(uTime * 61.0, uTime * 37.0));",
    "  col += (grain - 0.5) * 0.055;",
    "  float dust = smoothstep(0.9955, 1.0, hash21(floor(uv * uRes / 2.0) + floor(uTime * 8.0)));",
    "  col += dust * 0.35 * (1.0 - uRM * 0.7);",

    "  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);",
    "}"
  ].join("\n");

  function buildPost() {
    postScene = new THREE.Scene();
    postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    postMat = new THREE.ShaderMaterial({
      uniforms: {
        tMain: { value: rtMain.texture },
        tA: { value: rtA.texture },
        tB: { value: rtB.texture },
        uRes: { value: new THREE.Vector2(W * DPR, H * DPR) },
        uAspect: { value: W / Math.max(1, H) },
        uTime: { value: 0 },
        uBeat: { value: 0 },
        uFlash: { value: 0 },
        uSpeed: { value: 0 },
        uErr: { value: 0 },
        uPrint: { value: 0.48 },
        uRM: { value: RM ? 1 : 0 },
        uAccent: { value: new THREE.Color(accentRGB[0] / 255, accentRGB[1] / 255, accentRGB[2] / 255) },
        uInk: { value: new THREE.Color(0x05060b) },
        uPaper: { value: new THREE.Color(0xf2ead6) },
        uFocus: { value: new THREE.Vector2(0.5, 0.56) }
      },
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false
    });
    var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
    quad.frustumCulled = false;
    postScene.add(quad);
  }

  function renderAll() {
    if (!renderer || !postMat) return;
    try {
      renderer.setRenderTarget(rtMain);
      renderer.clear();
      renderer.render(scene, camera);

      renderer.setRenderTarget(rtA);
      renderer.clear();
      renderer.render(scene, camA);

      renderer.setRenderTarget(rtB);
      renderer.clear();
      renderer.render(scene, camB);

      renderer.setRenderTarget(null);
      var u = postMat.uniforms;
      u.tMain.value = rtMain.texture;
      u.tA.value = rtA.texture;
      u.tB.value = rtB.texture;
      u.uTime.value = clockT;
      u.uBeat.value = beatE;
      u.uFlash.value = Math.min(1, beatE * (RM ? 0.45 : 1.15));
      u.uSpeed.value = Math.min(1, (beatE * 0.85 + camSlam * 0.55 + (lineCur ? 0.10 : 0)) * (RM ? 0.32 : 1));
      u.uErr.value = Math.min(1, beatE * 0.95 + 0.06);
      u.uFocus.value.set(0.5, 0.545);
      renderer.render(postScene, postCam);
    } catch (e) { report(e); }
  }

  function applyAccentToPost() {
    try {
      if (postMat && postMat.uniforms) {
        postMat.uniforms.uAccent.value.setRGB(accentRGB[0] / 255, accentRGB[1] / 255, accentRGB[2] / 255);
      }
      if (plateRim && plateRim.material) plateRim.material.color.setRGB(accentRGB[0] / 255, accentRGB[1] / 255, accentRGB[2] / 255);
    } catch (e) { report(e); }
  }

  /*__POST_END__*/

  /* ============================================================
     9. 主循环
     ============================================================ */
  var lastNow = (window.performance ? performance.now() : Date.now());
  var liveAt = -1e9;
  var beatCount = 0;

  function frame(now) {
    var js0 = (window.performance ? performance.now() : Date.now());
    try {
      var dt = (now - lastNow) / 1000;
      if (!isFinite(dt) || dt < 0) dt = 0;
      if (dt > 0.10) dt = 0.10;
      lastNow = now;
      clockT += dt;

      if (S.playing) S.t += dt;

      // 未到第一句 → -1
      S.idx = idxAt(S.t);

      if (glReady) {
        beatE *= Math.exp(-dt * 5.2);
        if (beatE < 0.0015) beatE = 0;
        if (now - liveAt > 380) {
          liveBass *= Math.exp(-dt * 2.4);
          liveMid *= Math.exp(-dt * 2.8);
          liveTreble *= Math.exp(-dt * 3.0);
        }
        syncLine(S.idx);
        updateWorld(dt);
        renderAll();
      }
      updateHud(now);
      S.frames++;
    } catch (e) { report(e); }
    S.js = (window.performance ? performance.now() : Date.now()) - js0;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // 重活推迟到 ready 之后
  setTimeout(function () {
    try { initGL(); } catch (e) { report(e); }
  }, 80);

  /* ---------- 尺寸 / 交互 ---------- */
  addEventListener("resize", function () {
    resizeGL();
  });
  addEventListener("orientationchange", function () {
    setTimeout(resizeGL, 260);
  });
  document.addEventListener("visibilitychange", function () {
    lastNow = (window.performance ? performance.now() : Date.now());
  });

  var lastAct = -1e9;
  addEventListener("mousemove", function () {
    var n = (window.performance ? performance.now() : Date.now());
    if (n - lastAct > 260) {
      lastAct = n;
      try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
    }
  }, { passive: true });
  addEventListener("pointerdown", function () {
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) {}
  }, { passive: true });

  addEventListener("keydown", function (ev) {
    try {
      if (ev && (ev.code === "Space" || ev.key === " " || ev.keyCode === 32)) {
        parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*");
      }
    } catch (e) {}
  });

  /*__LOOP_END__*/

  /* ============================================================
     10. 消息
     ============================================================ */
  function normLines(arr) {
    var out = [];
    if (!Array.isArray(arr)) return out;
    for (var i = 0; i < arr.length; i++) {
      var l = arr[i];
      if (!l || typeof l !== "object") continue;
      var t = Number(l.t); t = isFinite(t) ? t : 0;
      var dur = Number(l.dur); dur = (isFinite(dur) && dur > 0) ? dur : 0;
      var chars = (Array.isArray(l.chars) && l.chars.length) ? l.chars : null;
      var text = (l.text == null) ? "" : String(l.text);
      out.push({ t: t, dur: dur, text: text, chars: chars });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || d.__c100 !== 1) return;
    var p = d.payload || {};
    try {
      if (d.type === "init") {
        S.lines = normLines(p.lines);

        var gotAccent = readAccent(p.accent);
        if (gotAccent) {
          if (glReady) {
            initPalette();
            refreshLetterCols();
            applyAccentToPost();
          }
        }

        setSongLabel(p);
        S.playing = (typeof p.playing === "boolean") ? p.playing : true;

        var hasText = false;
        for (var i = 0; i < S.lines.length; i++) {
          if (S.lines[i] && S.lines[i].text && S.lines[i].text.length) { hasText = true; break; }
        }
        if (emptyEl) emptyEl.style.display = hasText ? "none" : "block";

        S.idx = idxAt(S.t);
        shownIdx = -99;
        syncAllLines();
        if (glReady) {
          S.idx = idxAt(S.t);
          syncLine(S.idx);
        }

      } else if (d.type === "tick") {
        var t = Number(p.time);
        if (isFinite(t)) S.t = t;              // 无条件采纳，只挡 NaN / Infinity
        if (typeof p.playing === "boolean") S.playing = p.playing;

      } else if (d.type === "beat") {
        var lv = Number(p.level);
        if (!isFinite(lv)) lv = 0.6;
        lv = Math.max(0, Math.min(1, lv));
        beatCount++;
        beatE = Math.max(beatE, lv);
        if (glReady && lv > 0.30) {
          spawnSfx(lv);
          if (plateTarget) plateTarget.rot += (Math.random() - 0.5) * 0.05;
        }

      } else if (d.type === "live") {
        liveAt = (window.performance ? performance.now() : Date.now());
        var bb = Number(p.bass), mm = Number(p.mid), tt2 = Number(p.treble), bp = Number(p.bpm);
        if (isFinite(bb)) liveBass = Math.max(0, Math.min(1, bb));
        if (isFinite(mm)) liveMid = Math.max(0, Math.min(1, mm));
        if (isFinite(tt2)) liveTreble = Math.max(0, Math.min(1, tt2));
        if (isFinite(bp) && bp > 0) liveBpm = bp;
        if (typeof p.playing === "boolean") S.playing = p.playing;

      } else if (d.type === "setting") {
        if (p.key === "shake") window.__liziShake = (p.value !== false);
      }
    } catch (e) { report(e); }
  });

  /*__MSG_END__*/

})();
