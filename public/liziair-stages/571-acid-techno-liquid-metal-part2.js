

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '酸性液态镀铬',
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
     571 · 酸性液态镀铬 · acid-techno-liquid-metal
     歌词是场景里的挤出铬实体（ExtrudeGeometry），不是平面字幕。
     ============================================================ */

  /* ---------- 1) 自检口：最外层、无条件、直接算 ---------- */
  var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
  var RM = false;
  try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { RM = false; }

  window.__stage = function () {
    var i = S.idx;
    if (typeof i !== "number" || !isFinite(i) || i < 0) i = -1;
    return {
      lines: S.lines.length,
      idx: i,
      t: S.t,
      playing: !!S.playing,
      frames: S.frames,
      js: Math.round(S.js * 100) / 100,
      err: S.err,
      text: (i >= 0 && S.lines[i] && S.lines[i].text != null) ? String(S.lines[i].text) : "",
      gl: true,
      rm: RM
    };
  };

  var lastErrLog = 0;
  function reportErr(e) {
    var msg = "";
    try { msg = String((e && e.message) || e); } catch (_) { msg = "error"; }
    S.err = msg;
    var n = (window.performance && performance.now) ? performance.now() : Date.now();
    if (n - lastErrLog > 1000) {
      lastErrLog = n;
      try { console.error(e); } catch (_) { }
      try { parent.postMessage({ __c100: 1, type: "error", payload: { msg: msg } }, "*"); } catch (_) { }
    }
  }

  /* ---------- 2) ready：第一个 rAF 无条件发一次 + 800ms 兜底 ---------- */
  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    try { parent.postMessage({ __c100: 1, type: "ready" }, "*"); } catch (e) { }
    setTimeout(boot, 50);
  }
  requestAnimationFrame(sendReady);
  setTimeout(sendReady, 800);

  /* ---------- 3) DOM / 尺寸 ---------- */
  var cv = document.getElementById("cv");
  var tcEl = document.getElementById("tc");
  var songEl = document.getElementById("song");
  var W = 1440, H = 900, DPR = 1;
  function readSize() {
    var w = 0, h = 0;
    try { w = window.innerWidth; h = window.innerHeight; } catch (e) { }
    if (!isFinite(w) || w <= 0) w = 1440;
    if (!isFinite(h) || h <= 0) h = 900;
    W = w; H = h;
  }
  readSize();

  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function easeOutQuint(k) { return 1 - Math.pow(1 - k, 5); }

  var ACC = [204, 255, 0];
  function sanitizeAccent(a) {
    if (Array.isArray(a) && a.length >= 3) {
      var r = Number(a[0]), g = Number(a[1]), b = Number(a[2]);
      if (isFinite(r) && isFinite(g) && isFinite(b)) {
        r = Math.round(clamp(r, 0, 255));
        g = Math.round(clamp(g, 0, 255));
        b = Math.round(clamp(b, 0, 255));
        if (r + g + b > 18) return [r, g, b];
      }
      var r3 = Number(a[0]), g3 = Number(a[1]), b3 = Number(a[2]);
      if (isFinite(r3) && isFinite(g3) && isFinite(b3) && (r3 + g3 + b3) <= 18) return [204, 255, 0];
    }
    return [204, 255, 0];
  }

  /* ---------- 4) 音频/交互状态 ---------- */
  var LIVE = { bass: 0, mid: 0, treble: 0, level: 0, bpm: 0 };
  var bassSm = 0, midSm = 0, treSm = 0, lvlSm = 0, flash = 0, beatPulse = 0;
  var lastBeatAt = -10;
  var clockTime = 0;

  /* ---------- 5) Three.js 全局 ---------- */
  var renderer = null, scene = null, camera = null;
  var bgScene = null, bgCam = null, bgQuad = null, bgMat = null;
  var rt = null, postScene = null, postCam = null, postMat = null, postQuad = null;
  var glReady = false, booted = false;
  var U = {
    time: { value: 0 },
    acid: { value: null },
    flash: { value: 0 }
  };
  var liquidMats = [];
  var chromeMat = null;
  var sculpture = null, sculpture2 = null, sculpture3 = null;
  var rings = [], fgBlobs = [], satBlobs = [];
  var pool = null;
  var drops = null;
  var DROP_N = 220;
  var dropPX = new Float32Array(DROP_N), dropPY = new Float32Array(DROP_N), dropPZ = new Float32Array(DROP_N);
  var dropVX = new Float32Array(DROP_N), dropVY = new Float32Array(DROP_N), dropVZ = new Float32Array(DROP_N);
  var dropLife = new Float32Array(DROP_N), dropSeed = new Float32Array(DROP_N);
  var dropActive = new Uint8Array(DROP_N);
  var dropCursor = 0;
  var dropDummy = null;
  var fakeTmp = null;

  var curLine = null;
  var meltLines = [];
  var curIdx = -2;
  var lastSig = "";
  var textGroupRoot = null;

  var camSwing = { active: false, t0: 0, dur: 1.45, dir: 1, fromX: 0, fromY: 0, fromZ: 20, fromRoll: 0, fromFov: 55 };
  var baseFit = 14;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function addStop(grad, pos, color) {
    try { grad.addColorStop(pos, color); } catch (e) { }
  }

  function hexToRgba(hex, a) {
    var h = String(hex).replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (!isFinite(n)) return "rgba(255,255,255," + a + ")";
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  /* ---------- 6) 启动 ---------- */
  function boot() {
    if (booted) return;
    booted = true;
    try {
      initRenderer();
      initScene();
      initEnvironment();
      initSculpture();
      initPool();
      initDrops();
      initTextRoot();
      initBackground();
      initPost();
      onResize();
      glReady = true;
      curIdx = -2;
      // 延迟一点点，让第一批 shader 编译不堵住 ready 后的消息处理
      setTimeout(function () { try { precompile(); } catch (e) { reportErr(e); } }, 60);
    } catch (e) {
      reportErr(e);
    }
  }

  function initRenderer() {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance" });
    DPR = Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    try { renderer.setClearColor(0x030206, 1); } catch (e) { }
    camera = new THREE.PerspectiveCamera(55, W / Math.max(1, H), 0.12, 420);
    camera.position.set(0, 0.2, 15);
    camera.lookAt(0, 0, 0);
  }

  function initScene() {
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x040309, 0.0105);
    var key = new THREE.DirectionalLight(0xf4f8ff, 2.4);
    key.position.set(6, 10, 8);
    scene.add(key);
    var acidL = new THREE.PointLight(0xccff00, 55, 60, 1.8);
    acidL.position.set(-7.5, -1.5, 5.5);
    scene.add(acidL);
    var purpL = new THREE.PointLight(0xa040ff, 42, 60, 1.8);
    purpL.position.set(7.5, 3.5, 3.0);
    scene.add(purpL);
    var magL = new THREE.PointLight(0xff2fa8, 26, 48, 1.8);
    magL.position.set(0, -5, -6);
    scene.add(magL);
    var rim = new THREE.PointLight(0xffffff, 24, 40, 1.6);
    rim.position.set(0, 3.5, 10);
    scene.add(rim);
    U.acid.value = new THREE.Color(204 / 255, 1.0, 0.0);
  }

  /* ---------- 7) 程序化环境贴图（酸性霓虹反射源） ---------- */
  function buildEnvCanvas() {
    var c = document.createElement("canvas");
    c.width = 1024; c.height = 512;
    var g = c.getContext("2d");
    g.fillStyle = "#04030a";
    g.fillRect(0, 0, 1024, 512);

    var lg = g.createLinearGradient(0, 0, 0, 512);
    addStop(lg, 0.0, "#0a0518");
    addStop(lg, 0.42, "#141a07");
    addStop(lg, 0.60, "#241035");
    addStop(lg, 0.78, "#0a0614");
    addStop(lg, 1.0, "#020204");
    g.fillStyle = lg;
    g.fillRect(0, 0, 1024, 512);

    var rnd = mulberry32(5717);
    var palette = ["#ccff00", "#9b3cff", "#ff2fa8", "#00ffd0", "#ffffff", "#5a1aa8", "#eaff6b"];
    var i, x, y, r, col, rg, vg;
    for (i = 0; i < 38; i++) {
      x = rnd() * 1024; y = rnd() * 512; r = 22 + rnd() * 190;
      col = palette[Math.floor(rnd() * palette.length) % palette.length];
      rg = g.createRadialGradient(x, y, 0, x, y, r);
      addStop(rg, 0, hexToRgba(col, 0.70 + rnd() * 0.30));
      addStop(rg, 0.5, hexToRgba(col, 0.22));
      addStop(rg, 1, hexToRgba(col, 0));
      g.fillStyle = rg;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    var strips = g.createLinearGradient(0, 52, 0, 156);
    addStop(strips, 0, "rgba(255,255,255,0)");
    addStop(strips, 0.46, "rgba(255,255,255,0.96)");
    addStop(strips, 0.54, "rgba(232,255,240,0.9)");
    addStop(strips, 1, "rgba(255,255,255,0)");
    g.fillStyle = strips;
    g.fillRect(0, 52, 1024, 104);

    var hb = g.createLinearGradient(0, 372, 0, 476);
    addStop(hb, 0, "rgba(204,255,0,0)");
    addStop(hb, 0.46, "rgba(204,255,0,0.92)");
    addStop(hb, 1, "rgba(120,255,0,0)");
    g.fillStyle = hb;
    g.fillRect(0, 372, 1024, 104);

    var pb = g.createLinearGradient(0, 250, 0, 330);
    addStop(pb, 0, "rgba(160,64,255,0)");
    addStop(pb, 0.5, "rgba(180,60,255,0.55)");
    addStop(pb, 1, "rgba(160,64,255,0)");
    g.fillStyle = pb;
    g.fillRect(0, 250, 1024, 80);

    for (i = 0; i < 22; i++) {
      var vx = rnd() * 1024, vw = 2 + rnd() * 12, vh = 110 + rnd() * 280;
      vg = g.createLinearGradient(vx, 0, vx + vw, 0);
      col = palette[Math.floor(rnd() * palette.length) % palette.length];
      addStop(vg, 0, hexToRgba(col, 0));
      addStop(vg, 0.5, hexToRgba(col, 0.55));
      addStop(vg, 1, hexToRgba(col, 0));
      g.fillStyle = vg;
      g.fillRect(vx, rnd() * 240, vw, vh);
    }
    return c;
  }

  function initEnvironment() {
    var envTex = new THREE.CanvasTexture(buildEnvCanvas());
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    try { envTex.colorSpace = THREE.SRGBColorSpace; } catch (e) { }
    var pmrem = new THREE.PMREMGenerator(renderer);
    try { pmrem.compileEquirectangularShader(); } catch (e) { }
    var envRT = pmrem.fromEquirectangular(envTex);
    scene.environment = envRT.texture;
    try { envTex.dispose(); } catch (e) { }
    try { pmrem.dispose(); } catch (e) { }
  }

  /* ---------- 8) 液态金属材质 ---------- */
  function makeLiquidMat(color, rough, emColor, emInt, wob) {
    var m = new THREE.MeshStandardMaterial({
      color: color,
      metalness: 1.0,
      roughness: rough,
      emissive: emColor,
      emissiveIntensity: emInt,
      envMapIntensity: 1.45
    });
    m.userData.wob = { value: wob != null ? wob : 0.05 };
    m.userData.kind = "liquid";
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = U.time;
      sh.uniforms.uWob = m.userData.wob;
      sh.vertexShader = "uniform float uTime;\nuniform float uWob;\n" + sh.vertexShader;
      sh.vertexShader = sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" +
        "float lq1 = sin(position.y * 2.1 + uTime * 1.15) * sin(position.x * 1.7 - uTime * 0.83);\n" +
        "float lq2 = sin(position.z * 3.0 + uTime * 1.47 + position.y * 1.3);\n" +
        "float lq3 = cos(position.x * 2.6 + position.z * 2.2 + uTime * 0.61);\n" +
        "transformed += normal * ((lq1 * 0.7 + lq2 * 0.5 + lq3 * 0.35) * (0.010 + uWob));\n"
      );
    };
    m.customProgramCacheKey = function () { return "571-liquid"; };
    liquidMats.push(m);
    return m;
  }

  function makeTextMat(bright, meltU) {
    var m = new THREE.MeshStandardMaterial({
      color: bright ? 0xe9f2ff : 0x6c7382,
      metalness: 1.0,
      roughness: bright ? 0.055 : 0.23,
      emissive: bright ? new THREE.Color(0x2c4300) : new THREE.Color(0x150b28),
      emissiveIntensity: bright ? 1.25 : 0.55,
      envMapIntensity: bright ? 1.95 : 1.05
    });
    m.userData.melt = meltU;
    m.userData.kind = "text";
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = U.time;
      sh.uniforms.uMelt = meltU;
      sh.vertexShader = "uniform float uTime;\nuniform float uMelt;\n" + sh.vertexShader;
      sh.vertexShader = sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" +
        "float tw1 = sin(position.y * 3.4 + uTime * 1.75) * cos(position.x * 2.6 - uTime * 1.15);\n" +
        "float tw2 = sin(position.z * 4.6 + uTime * 2.25 + position.x * 2.1);\n" +
        "float tw3 = sin(position.y * 6.2 - uTime * 3.1 + position.z * 2.4);\n" +
        "float amp = 0.014 + uMelt * 1.05;\n" +
        "transformed += normal * ((tw1 + tw2 * 0.55 + tw3 * 0.28) * amp);\n" +
        "transformed.y -= uMelt * 0.62 * (0.55 + 0.45 * sin(position.x * 3.7 + uTime * 1.9));\n" +
        "transformed.x += uMelt * 0.16 * sin(position.y * 4.4 + uTime * 2.4);\n"
      );
    };
    m.customProgramCacheKey = function () { return "571-text"; };
    return m;
  }

  /* ---------- 9) 中央液态镀铬雕塑 ---------- */
  function initSculpture() {
    chromeMat = makeLiquidMat(0xdfe9f4, 0.035, 0x0c1700, 0.55, 0.14);
    sculpture = new THREE.Mesh(new THREE.IcosahedronGeometry(2.65, 40), chromeMat);
    sculpture.position.set(0, -1.35, -7.8);
    scene.add(sculpture);

    var mat2 = makeLiquidMat(0xc9d8e8, 0.06, 0x1a0730, 0.5, 0.22);
    sculpture2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 20), mat2);
    sculpture2.position.set(6.2, 2.6, -4.6);
    scene.add(sculpture2);

    var mat3 = makeLiquidMat(0xe4ecf6, 0.05, 0x001a14, 0.45, 0.2);
    sculpture3 = new THREE.Mesh(new THREE.TorusKnotGeometry(0.72, 0.26, 160, 24, 2, 3), mat3);
    sculpture3.position.set(-6.6, 2.1, -5.4);
    scene.add(sculpture3);

    var ringMat = makeLiquidMat(0xd6e2ee, 0.07, 0x0a1500, 0.5, 0.03);
    for (var i = 0; i < 3; i++) {
      var rg = new THREE.TorusGeometry(3.9 + i * 0.62, 0.038, 8, 200);
      var ring = new THREE.Mesh(rg, ringMat);
      ring.position.copy(sculpture.position);
      ring.rotation.set(1.05 + i * 0.35, 0.3 * i, 0.2 * i);
      scene.add(ring);
      rings.push(ring);
    }

    // 前景遮挡块：让文字能被真正挡住，读出景深
    for (var j = 0; j < 3; j++) {
      var fgMat = makeLiquidMat(0xb8c6d6, 0.1, 0x12061f, 0.35, 0.12 + j * 0.04);
      var fgm = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0 + j * 0.28, 18), fgMat);
      fgm.visible = false;
      scene.add(fgm);
      fgBlobs.push(fgm);
    }
    var satMat = makeLiquidMat(0xeef4ff, 0.04, 0x0a1a00, 0.6, 0.18);
    for (var k = 0; k < 4; k++) {
      var s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 + k * 0.055, 10), satMat);
      s.userData.seed = k * 1.7;
      scene.add(s);
      satBlobs.push(s);
    }
  }

  /* ---------- 10) 液态金属池 ---------- */
  function initPool() {
    var mat = makeLiquidMat(0x9fb0c0, 0.09, 0x081203, 0.32, 0.09);
    mat.userData.wob = { value: 0.1 };
    pool = new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 1, 1), mat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, -4.45, -8);
    scene.add(pool);
  }

  /* ---------- 11) 液滴 ---------- */
  function initDrops() {
    dropDummy = new THREE.Object3D();
    var dmat = makeLiquidMat(0xe8f1fa, 0.05, 0x0a1400, 0.6, 0.05);
    drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 1), dmat, DROP_N);
    drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    drops.frustumCulled = false;
    for (var i = 0; i < DROP_N; i++) {
      dropDummy.position.set(0, -999, 0);
      dropDummy.scale.setScalar(0.0001);
      dropDummy.updateMatrix();
      drops.setMatrixAt(i, dropDummy.matrix);
      dropSeed[i] = Math.random();
    }
    drops.instanceMatrix.needsUpdate = true;
    scene.add(drops);
  }

  function spawnDrop(x, y, z, vx, vy, vz, sc) {
    var i = dropCursor;
    dropCursor = (dropCursor + 1) % DROP_N;
    dropPX[i] = x; dropPY[i] = y; dropPZ[i] = z;
    dropVX[i] = vx; dropVY[i] = vy; dropVZ[i] = vz;
    dropLife[i] = 0;
    dropActive[i] = 1;
    dropSeed[i] = sc != null ? sc : 1;
  }

  function initTextRoot() {
    textGroupRoot = new THREE.Group();
    scene.add(textGroupRoot);
    fakeTmp = new THREE.Vector3();
  }

  function precompile() {
    if (!renderer || !scene || !camera) return;
    try { renderer.compile(scene, camera); } catch (e) { }
  }

  /* ============================================================
     字形 → 轮廓 → 挤出实体（真 3D，共享缓存）
     ============================================================ */
  var G_W = 176, G_H = 216;
  var gCanvas = null, gCtx = null;
  var FONT_STACK = '"Arial Black","Microsoft YaHei","PingFang SC","Heiti SC",Impact,sans-serif';
  var UNIT = 1 / 64;
  var glyphMaskCache = {};
  var glyphGeoCache = {};

  function ensureGlyphCtx() {
    if (gCtx) return;
    gCanvas = document.createElement("canvas");
    gCanvas.width = G_W; gCanvas.height = G_H;
    gCtx = gCanvas.getContext("2d", { willReadFrequently: true });
  }

  function glyphMask(ch) {
    if (Object.prototype.hasOwnProperty.call(glyphMaskCache, ch)) return glyphMaskCache[ch];
    ensureGlyphCtx();
    if (!gCtx) return null;
    var res = null;
    try {
      gCtx.setTransform(1, 0, 0, 1, 0, 0);
      gCtx.clearRect(0, 0, G_W, G_H);
      gCtx.fillStyle = "#ffffff";
      gCtx.textAlign = "center";
      gCtx.textBaseline = "middle";
      var fs = 150;
      gCtx.font = "900 " + fs + "px " + FONT_STACK;
      var mw = 0;
      try { mw = gCtx.measureText(ch).width; } catch (e) { mw = fs; }
      if (!isFinite(mw) || mw <= 0) mw = fs;
      if (mw > G_W - 14) {
        fs = Math.max(42, Math.floor(fs * (G_W - 14) / mw));
        gCtx.font = "900 " + fs + "px " + FONT_STACK;
        try { mw = gCtx.measureText(ch).width; } catch (e) { mw = fs; }
      }
      gCtx.fillText(ch, G_W / 2, G_H / 2);
      var img = gCtx.getImageData(0, 0, G_W, G_H).data;
      var n = G_W * G_H;
      var al = new Uint8Array(n);
      for (var i = 0; i < n; i++) al[i] = img[i * 4 + 3];
      res = { a: al, w: G_W, h: G_H, adv: (mw > 0 ? mw : fs) * UNIT };
    } catch (e) {
      reportErr(e);
      res = null;
    }
    glyphMaskCache[ch] = res;
    return res;
  }

  function polyArea(pts) {
    var s = 0, n = pts.length;
    for (var i = 0; i < n; i++) {
      var p = pts[i], q = pts[(i + 1) % n];
      if (!p || !q) continue;
      s += p[0] * q[1] - q[0] * p[1];
    }
    return s * 0.5;
  }

  function pointInPoly(x, y, pts) {
    var inside = false, n = pts.length;
    for (var i = 0, j = n - 1; i < n; j = i++) {
      var pi = pts[i], pj = pts[j];
      if (!pi || !pj) continue;
      var xi = pi[0], yi = pi[1], xj = pj[0], yj = pj[1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) inside = !inside;
    }
    return inside;
  }

  function rdpSimplify(pts, eps) {
    var n = pts.length;
    if (n < 3) return pts;
    var keep = new Uint8Array(n);
    keep[0] = 1; keep[n - 1] = 1;
    var stack = [[0, n - 1]];
    var guard = 0;
    while (stack.length && guard++ < 20000) {
      var seg = stack.pop();
      var a = seg[0], b = seg[1];
      if (b - a < 2) continue;
      var pa = pts[a], pb = pts[b];
      if (!pa || !pb) continue;
      var ax = pa[0], ay = pa[1], bx = pb[0], by = pb[1];
      var dx = bx - ax, dy = by - ay;
      var len = Math.sqrt(dx * dx + dy * dy);
      var closed = len < 1e-4;
      var best = -1, bi = -1;
      for (var i = a + 1; i < b; i++) {
        var pp = pts[i];
        if (!pp) continue;
        var d;
        if (closed) {
          // 闭合环的首尾点重合：用锚点距离，避免退化直线导致简化为 2 点
          var ex = pp[0] - ax, ey = pp[1] - ay;
          d = Math.sqrt(ex * ex + ey * ey);
        } else {
          d = Math.abs(dy * (pp[0] - ax) - dx * (pp[1] - ay)) / len;
        }
        if (d > best) { best = d; bi = i; }
      }
      if (best > eps && bi > 0) {
        keep[bi] = 1;
        stack.push([a, bi]);
        stack.push([bi, b]);
      }
    }
    var out = [];
    for (var j = 0; j < n; j++) if (keep[j]) out.push(pts[j]);
    return out;
  }

  /* Marching squares：从 alpha 掩膜抽取亚像素轮廓环 */
  function contoursFromMask(mask) {
    var w = mask.w, h = mask.h, a = mask.a, T = 128;
    var segs = [];
    function lerpT(v0, v1) {
      var d = v1 - v0;
      if (Math.abs(d) < 1e-9) return 0.5;
      return clamp01((T - v0) / d);
    }
    for (var y = 0; y < h - 1; y++) {
      var row = y * w, nrow = (y + 1) * w;
      for (var x = 0; x < w - 1; x++) {
        var a0 = a[row + x], b0 = a[row + x + 1], c0 = a[nrow + x + 1], d0 = a[nrow + x];
        var cs = (a0 > T ? 1 : 0) | (b0 > T ? 2 : 0) | (c0 > T ? 4 : 0) | (d0 > T ? 8 : 0);
        if (cs === 0 || cs === 15) continue;
        var top = null, right = null, bottom = null, left = null;
        if ((a0 > T) !== (b0 > T)) top = [x + lerpT(a0, b0), y];
        if ((b0 > T) !== (c0 > T)) right = [x + 1, y + lerpT(b0, c0)];
        if ((d0 > T) !== (c0 > T)) bottom = [x + lerpT(d0, c0), y + 1];
        if ((a0 > T) !== (d0 > T)) left = [x, y + lerpT(a0, d0)];
        var center = (a0 + b0 + c0 + d0) * 0.25 > T;
        var pairs = null;
        switch (cs) {
          case 1: pairs = [[left, top]]; break;
          case 2: pairs = [[top, right]]; break;
          case 3: pairs = [[left, right]]; break;
          case 4: pairs = [[right, bottom]]; break;
          case 5: pairs = center ? [[top, right], [left, bottom]] : [[left, top], [right, bottom]]; break;
          case 6: pairs = [[top, bottom]]; break;
          case 7: pairs = [[left, bottom]]; break;
          case 8: pairs = [[bottom, left]]; break;
          case 9: pairs = [[top, bottom]]; break;
          case 10: pairs = center ? [[left, top], [right, bottom]] : [[top, right], [bottom, left]]; break;
          case 11: pairs = [[right, bottom]]; break;
          case 12: pairs = [[left, right]]; break;
          case 13: pairs = [[top, right]]; break;
          case 14: pairs = [[left, top]]; break;
          default: break;
        }
        if (!pairs) continue;
        for (var pi = 0; pi < pairs.length; pi++) {
          var pr = pairs[pi];
          if (pr && pr[0] && pr[1]) segs.push(pr);
        }
      }
    }

    var keyOf = function (p) { return p[0].toFixed(2) + "," + p[1].toFixed(2); };
    var segObjs = [];
    var links = {};
    var si;
    for (si = 0; si < segs.length; si++) {
      var A = segs[si][0], B = segs[si][1];
      var ka = keyOf(A), kb = keyOf(B);
      if (ka === kb) continue;
      var rec = { a: A, b: B, ka: ka, kb: kb, used: false };
      var idx = segObjs.length;
      segObjs.push(rec);
      if (!links[ka]) links[ka] = [];
      if (!links[kb]) links[kb] = [];
      links[ka].push(idx);
      links[kb].push(idx);
    }

    var loops = [];
    for (si = 0; si < segObjs.length; si++) {
      var s0 = segObjs[si];
      if (!s0 || s0.used) continue;
      s0.used = true;
      var pts = [s0.a];
      var curKey = s0.kb;
      var cur = s0.b;
      var guard = 0;
      while (guard++ < 40000) {
        pts.push(cur);
        if (curKey === s0.ka) break;
        var cands = links[curKey];
        var nxt = null;
        if (cands) {
          for (var q = 0; q < cands.length; q++) {
            var sg = segObjs[cands[q]];
            if (sg && !sg.used) { nxt = sg; break; }
          }
        }
        if (!nxt) break;
        nxt.used = true;
        if (nxt.ka === curKey) { cur = nxt.b; curKey = nxt.kb; }
        else { cur = nxt.a; curKey = nxt.ka; }
      }
      if (pts.length > 3) loops.push(pts);
    }
    return loops;
  }

  function contourToV2(pts, mask) {
    var arr = [];
    var ox = mask.w / 2, oy = mask.h / 2;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (!p) continue;
      arr.push(new THREE.Vector2((p[0] - ox) * UNIT, -(p[1] - oy) * UNIT));
    }
    return arr;
  }

  function buildGlyph(ch) {
    if (Object.prototype.hasOwnProperty.call(glyphGeoCache, ch)) return glyphGeoCache[ch];
    var res = null;
    try {
      var mask = glyphMask(ch);
      if (mask) {
        var loops = contoursFromMask(mask);
        var polys = [];
        var i, k;
        for (i = 0; i < loops.length; i++) {
          var simp = rdpSimplify(loops[i], 0.55);
          if (!simp || simp.length < 4) continue;
          var area = polyArea(simp);
          if (!isFinite(area) || Math.abs(area) < 9) continue;
          polys.push({ pts: simp, area: area, used: false });
        }
        polys.sort(function (p1, p2) { return Math.abs(p2.area) - Math.abs(p1.area); });

        var shapes = [];
        for (i = 0; i < polys.length; i++) {
          var outer = polys[i];
          if (outer.used) continue;
          outer.used = true;
          var shape = new THREE.Shape(contourToV2(outer.pts, mask));
          var holes = [];
          for (k = i + 1; k < polys.length; k++) {
            var cand = polys[k];
            if (cand.used) continue;
            if (Math.abs(cand.area) >= Math.abs(outer.area)) continue;
            var probe = cand.pts[0];
            if (probe && pointInPoly(probe[0], probe[1], outer.pts)) {
              cand.used = true;
              holes.push(new THREE.Path(contourToV2(cand.pts, mask)));
            }
          }
          if (holes.length) shape.holes = holes;
          shapes.push(shape);
        }

        if (shapes.length) {
          var geo = new THREE.ExtrudeGeometry(shapes, {
            depth: 0.30,
            bevelEnabled: true,
            bevelThickness: 0.038,
            bevelSize: 0.028,
            bevelSegments: 2,
            curveSegments: 2,
            steps: 1
          });
          geo.computeBoundingBox();
          var bb = geo.boundingBox;
          var bw = (bb.max.x - bb.min.x), bh = (bb.max.y - bb.min.y);
          if (bw > 0.001 && bh > 0.001) {
            res = { geo: geo, w: bw, h: bh, adv: Math.max(0.7, mask.adv) };
          } else {
            try { geo.dispose(); } catch (e) { }
            res = null;
          }
        }
      }
    } catch (e) {
      reportErr(e);
      res = null;
    }
    glyphGeoCache[ch] = res;
    return res;
  }

  /* ============================================================
     歌词行 → 世界坐标里的挤出铬字
     ============================================================ */
  function idxAt(t) {
    var a = S.lines;
    if (!a.length) return -1;
    if (t + 0.02 < a[0].t) return -1;
    var lo = 0, hi = a.length - 1, best = -1;
    var guard = 0;
    while (lo <= hi && guard++ < 64) {
      var m = (lo + hi) >> 1;
      if (a[m] && a[m].t <= t + 0.02) { best = m; lo = m + 1; }
      else hi = m - 1;
    }
    return best;
  }

  function charTimes(line) {
    var arr = Array.from(line.text || "");
    var n = arr.length, out = new Array(n), i;
    var cs = line.chars;
    if (Array.isArray(cs) && cs.length) {
      var c0 = cs[0];
      var t0 = c0 ? Number(c0.t) : NaN;
      var rel = isFinite(t0) && t0 < line.t - 0.08;
      for (i = 0; i < n; i++) {
        var j = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
        if (j < 0) j = 0;
        var rec = cs[j];
        var ct = rec ? Number(rec.t) : NaN;
        out[i] = isFinite(ct) ? (rel ? line.t + ct : ct) : null;
      }
    } else {
      var d = (isFinite(line.dur) && line.dur > 0) ? line.dur : 3.4;
      for (i = 0; i < n; i++) out[i] = line.t + d * 0.85 * i / Math.max(1, n);
    }
    return out;
  }

  function rowCapacity() {
    var aspect = W / Math.max(1, H);
    if (aspect >= 1.5) return 8;
    if (aspect >= 1.05) return 7;
    if (aspect >= 0.72) return 5;
    return 4;
  }

  function buildLine(line, lineIdx) {
    var chars = Array.from(line.text || "");
    var N = chars.length;
    if (!N) return null;
    var times = charTimes(line);

    var group = new THREE.Group();
    var meltU = { value: 0.055 };
    var dark = makeTextMat(false, meltU);
    var bright = makeTextMat(true, meltU);

    var maxPer = rowCapacity();
    var rowsN = Math.max(1, Math.ceil(N / maxPer));
    var perRow = Math.ceil(N / rowsN);
    var rowH = 2.45;

    var metas = [];
    var i, q;
    for (i = 0; i < N; i++) {
      var ch = chars[i];
      var isSpace = (ch === " " || ch === "　" || ch === " ");
      var geo = null;
      if (!isSpace) geo = buildGlyph(ch);
      var adv = geo ? geo.adv : (isSpace ? 0.75 : 1.9);
      metas.push({ ch: ch, geo: geo, adv: adv });
    }

    var seed = lineIdx * 1.618 + 0.41;
    var entries = [];
    var maxRowW = 0;
    var wsum = 0;

    for (var r = 0; r < rowsN; r++) {
      var start = r * perRow;
      var end = Math.min(N, start + perRow);
      if (start >= end) break;
      var rowW = 0;
      for (q = start; q < end; q++) rowW += metas[q].adv + 0.10;
      if (rowW > maxRowW) maxRowW = rowW;
      wsum += rowW;
      var xAt = -rowW / 2;
      var rowY = (rowsN - 1) * rowH * 0.5 - r * rowH;
      for (q = start; q < end; q++) {
        var meta = metas[q];
        var adv2 = meta.adv + 0.10;
        var cx = xAt + meta.adv * 0.5;
        xAt += adv2;
        if (!meta.geo) continue;
        var mesh = new THREE.Mesh(meta.geo.geo, dark);
        var bx = cx;
        var by = rowY + Math.sin(q * 1.21 + seed) * 0.15;
        var bz = Math.cos(q * 0.83 + seed * 1.7) * 0.95;
        var ry = -Math.sin(q * 0.71 + seed) * 0.30;
        var rz = Math.sin(q * 1.11 + seed * 2.3) * 0.075;
        var rx = Math.cos(q * 0.93 + seed) * 0.06;
        mesh.position.set(bx, by - 5.8, bz);
        mesh.rotation.set(rx * 2.2, ry * 2.2, rz * 2.2);
        mesh.scale.setScalar(0.45);
        group.add(mesh);
        var at = times[q];
        if (!isFinite(at)) at = line.t;
        entries.push({
          mesh: mesh,
          at: at,
          bx: bx, by: by, bz: bz,
          rx: rx, ry: ry, rz: rz,
          age: -Math.min(0.42, q * 0.030),
          dur: 0.74 + (q % 3) * 0.05,
          sung: false,
          pop: 99
        });
      }
    }

    if (!entries.length) {
      try { dark.dispose(); bright.dispose(); } catch (e) { }
      return null;
    }

    var lineW = Math.max(6.0, maxRowW);
    var lineH = Math.max(2.2, rowsN * rowH - 0.35);
    group.position.set(0, 0.12, 0);
    textGroupRoot.add(group);

    var snap = Math.abs(S.t - line.t) > 1.5;
    for (i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (snap) {
        e.age = 99;
      }
      var sungNow = S.t >= e.at - 0.02;
      e.sung = sungNow;
      e.mesh.material = sungNow ? bright : dark;
      if (sungNow) e.pop = 0.001;
    }

    return {
      idx: lineIdx,
      group: group,
      dark: dark,
      bright: bright,
      meltU: meltU,
      entries: entries,
      width: lineW,
      height: lineH,
      state: "live",
      age: 0,
      fallV: 0,
      spin: (lineIdx % 2 === 0) ? 1 : -1
    };
  }

  function applyEntryFinal(e) {
    e.mesh.position.set(e.bx, e.by, e.bz);
    e.mesh.rotation.set(e.rx, e.ry, e.rz);
    e.mesh.scale.set(1, 1, 1);
  }

  function updateLiveLine(L, dt) {
    if (!L || L.state !== "live") return;
    L.age += dt;
    var i, e;
    for (i = 0; i < L.entries.length; i++) {
      e = L.entries[i];
      if (!e) continue;
      e.age += dt;
      var k = e.age / e.dur;
      if (k < 0) k = 0;
      if (k > 1) k = 1;
      var ee = 1 - Math.pow(1 - k, 4);
      var rise = 1 - ee;

      var sungNow = S.t >= e.at - 0.02;
      if (sungNow !== e.sung) {
        e.sung = sungNow;
        if (sungNow) {
          e.pop = 0.0001;
          e.mesh.material = L.bright;
        } else {
          e.mesh.material = L.dark;
        }
      }
      e.pop += dt;
      var popS = 1;
      if (e.pop < 1.3) {
        popS = 1 + Math.exp(-e.pop * 6.5) * Math.sin(e.pop * 25.0) * 0.17;
      }

      var sc = (0.45 + 0.55 * ee) * popS;
      if (k > 0.62 && k < 1) sc += Math.sin((k - 0.62) / 0.38 * Math.PI) * 0.05;

      e.mesh.position.set(
        e.bx + Math.sin(clockTime * 0.7 + i * 0.9) * 0.025 * (1 - rise),
        e.by - rise * 5.8 + Math.sin(clockTime * 1.1 + i) * 0.03 * (1 - rise),
        e.bz
      );
      e.mesh.rotation.set(
        e.rx + rise * 1.25,
        e.ry + rise * 0.95,
        e.rz + rise * 0.65
      );
      e.mesh.scale.set(sc, sc, sc);
    }
    var meltBase = 0.055 + 0.018 * Math.sin(clockTime * 0.8) + LIVE.bass * 0.03;
    L.meltU.value = meltBase;
  }

  function meltLine(L) {
    if (!L || L.state === "melt") return;
    L.state = "melt";
    L.age = 0;
    L.fallV = 0.5;
    var i, j;
    for (i = 0; i < L.entries.length; i++) {
      var e = L.entries[i];
      if (!e || !e.mesh) continue;
      var p = e.mesh.position;
      var n = 3;
      for (j = 0; j < n; j++) {
        spawnDrop(
          p.x + (Math.random() - 0.5) * 1.5,
          p.y + (Math.random() - 0.5) * 1.5,
          p.z + (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 1.4,
          0.4 + Math.random() * 1.6,
          (Math.random() - 0.5) * 1.2,
          0.55 + Math.random() * 0.9
        );
      }
    }
    meltLines.push(L);
  }

  function updateMeltLines(dt) {
    var i;
    for (i = meltLines.length - 1; i >= 0; i--) {
      var L = meltLines[i];
      if (!L) { meltLines.splice(i, 1); continue; }
      L.age += dt;
      L.fallV += 9.2 * dt;
      L.group.position.y -= L.fallV * dt;
      L.group.rotation.z += dt * 0.26 * L.spin;
      L.group.rotation.x += dt * 0.09 * L.spin;
      var mv = Math.min(0.55, 0.055 + L.age * 1.3);
      L.meltU.value = mv;
      L.group.traverse(function (o) {
        if (o && o.isMesh) {
          o.position.x += Math.sin(L.age * 5.0 + o.position.y) * dt * 0.05;
        }
      });
      if (L.age > 2.4 || L.group.position.y < -9.5) {
        try {
          if (L.group.parent) L.group.parent.remove(L.group);
          L.dark.dispose();
          L.bright.dispose();
        } catch (e) { }
        meltLines.splice(i, 1);
      }
    }
  }

  function clearAllLines(instant) {
    if (curLine) {
      if (instant) {
        try {
          if (curLine.group.parent) curLine.group.parent.remove(curLine.group);
          curLine.dark.dispose();
          curLine.bright.dispose();
        } catch (e) { }
      } else {
        meltLine(curLine);
      }
      curLine = null;
    }
    if (instant) {
      for (var i = 0; i < meltLines.length; i++) {
        var L = meltLines[i];
        try {
          if (L && L.group && L.group.parent) L.group.parent.remove(L.group);
          if (L) { L.dark.dispose(); L.bright.dispose(); }
        } catch (e) { }
      }
      meltLines.length = 0;
    }
  }

  function onLineChange(i) {
    if (curLine) {
      meltLine(curLine);
      curLine = null;
    }
    if (i >= 0 && i < S.lines.length) {
      var line = S.lines[i];
      if (line && line.text) {
        try { curLine = buildLine(line, i); } catch (e) { reportErr(e); curLine = null; }
      }
    }
    startSwing(i);
  }

  /* ---------- 液滴更新 ---------- */
  function updateDrops(dt) {
    if (!drops || !dropDummy) return;
    var i;
    for (i = 0; i < DROP_N; i++) {
      if (!dropActive[i]) continue;
      dropLife[i] += dt;
      dropVY[i] -= 9.4 * dt;
      dropPX[i] += dropVX[i] * dt;
      dropPY[i] += dropVY[i] * dt;
      dropPZ[i] += dropVZ[i] * dt;
      if (dropPY[i] < -4.35 || dropLife[i] > 2.6) {
        dropActive[i] = 0;
        dropDummy.position.set(0, -999, 0);
        dropDummy.scale.setScalar(0.0001);
      } else {
        var lf = dropLife[i];
        var sc = dropSeed[i] * (1.0 - Math.min(1, lf / 2.6));
        if (sc < 0.0005) sc = 0.0005;
        dropDummy.position.set(dropPX[i], dropPY[i], dropPZ[i]);
        dropDummy.rotation.set(lf * 3.0 + i, lf * 2.0, lf * 1.4);
        dropDummy.scale.setScalar(sc);
      }
      dropDummy.updateMatrix();
      drops.setMatrixAt(i, dropDummy.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }

  /* ---------- 12) 摄像机（低音推拉 + 荷兰角甩镜 + 手持微抖） ---------- */
  function startSwing(i) {
    if (!camera) return;
    camSwing.active = true;
    camSwing.t0 = clockTime;
    camSwing.dur = RM ? 1.9 : 1.45;
    camSwing.dir = (i % 2 === 0) ? 1 : -1;
    camSwing.fromX = camera.position.x;
    camSwing.fromY = camera.position.y;
    camSwing.fromZ = camera.position.z;
    camSwing.fromRoll = RM ? 0.1 * camSwing.dir : 0.62 * camSwing.dir;
    camSwing.fromFov = camera.fov;
  }

  function fitDistance() {
    var lw = curLine ? curLine.width : 11.5;
    var lh = curLine ? curLine.height : 3.1;
    var aspect = W / Math.max(1, H);
    var vf = (RM ? 52 : 55) * Math.PI / 180;
    var tanH = Math.tan(vf * 0.5);
    var dw = (lw * 0.5) / Math.max(0.12, tanH * aspect) * 1.16;
    var dh = (lh * 0.5) / tanH * 1.24;
    var d = Math.max(dw, dh, 6.6);
    if (d > 85) d = 85;
    return d;
  }

  function updateCamera(dt) {
    if (!camera) return;
    baseFit = fitDistance();
    var t = clockTime;
    var hh = RM ? 0.22 : 1.0;

    var bassK = clamp01(LIVE.bass);
    var tx = Math.sin(t * 0.23) * 0.7 * hh;
    var ty = 0.18 + Math.sin(t * 0.37 + 1.1) * 0.22 * hh;
    var tz = baseFit;
    var roll = 0;

    if (camSwing.active) {
      var k = clamp01((t - camSwing.t0) / camSwing.dur);
      var e = easeOutQuint(k);
      tx = lerp(camSwing.fromX, tx, e);
      ty = lerp(camSwing.fromY, ty, e);
      tz = lerp(camSwing.fromZ, tz, e);
      roll = lerp(camSwing.fromRoll, 0, e) * (1 - 0.2 * e);
      if (k >= 1) camSwing.active = false;
    }

    var shakeK = (window.__liziShake === false) ? 0 : 1;
    var nx = (Math.sin(t * 0.71) * 0.10 + Math.sin(t * 1.93 + 1.3) * 0.045) * shakeK;
    var ny = (Math.cos(t * 0.53 + 0.4) * 0.085 + Math.sin(t * 2.31) * 0.035) * shakeK;
    var nz = (Math.sin(t * 0.31) * 0.10) * shakeK;

    var fovBase = RM ? 52 : 55;
    var fov = fovBase + bassK * (RM ? 4 : 13) + beatPulse * (RM ? 1.5 : 5.5) - flash * 1.5;
    if (camSwing.active) {
      fov = lerp(camSwing.fromFov, fov, clamp01((t - camSwing.t0) / camSwing.dur));
    }

    camera.position.set(
      tx + nx * hh,
      ty + ny * hh,
      tz + nz * hh - bassK * 0.9
    );
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(0, 0.05, 0);
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  /* ---------- 13) 背景全屏 Shader ---------- */
  var BG_FRAG = [
    "uniform float uTime;",
    "uniform float uAspect;",
    "uniform float uBass;",
    "uniform float uLevel;",
    "uniform float uFlash;",
    "uniform float uRM;",
    "uniform vec3 uAccent;",
    "varying vec2 vUv;",
    "float hash21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }",
    "void main(){",
    "  vec2 p = vUv - 0.5;",
    "  p.x *= uAspect;",
    "  float r = length(p);",
    "  float a = atan(p.y, p.x);",
    "  float t = uTime;",
    "  float warp = sin(a * 5.0 + t * 0.5 + sin(r * 8.0 - t * 0.8) * 1.6) * 0.5;",
    "  float band = sin(r * 54.0 - t * 7.0 + warp * 7.0 + sin(p.x * 9.0 + t * 0.9) * 2.4);",
    "  band = smoothstep(-0.42, 0.92, band);",
    "  float cyc = 0.5 + 0.5 * sin(t * 0.42 + r * 4.0 - a * 1.5);",
    "  vec3 acid = uAccent;",
    "  vec3 purp = vec3(0.42, 0.055, 1.0);",
    "  vec3 mag = vec3(1.0, 0.06, 0.55);",
    "  vec3 cA = mix(purp, acid, cyc);",
    "  vec3 cB = mix(mag, vec3(0.02, 0.004, 0.055), 0.55 + 0.45 * sin(a * 2.0 + t * 0.6));",
    "  vec3 col = mix(cB, cA, band);",
    "  float ringR = 0.33 + 0.022 * sin(a * 4.0 + t * 0.7);",
    "  float ring = 1.0 - smoothstep(0.0, 0.05, abs(r - ringR));",
    "  vec3 ringCol = mix(acid, purp, 0.5 + 0.5 * sin(a * 5.0 - t * 1.4));",
    "  col += ring * ringCol * 0.72;",
    "  float ring2 = 1.0 - smoothstep(0.0, 0.024, abs(r - 0.465 - 0.016 * cos(a * 3.0 - t * 0.9)));",
    "  col += ring2 * mix(mag, acid, 0.5 + 0.5 * sin(t * 0.8)) * 0.46;",
    "  float spoke = smoothstep(0.94, 1.0, sin(a * 12.0 + t * 0.6 + r * 6.0));",
    "  col += spoke * acid * 0.10 * smoothstep(0.12, 0.7, r);",
    "  float dark = 1.0 - smoothstep(0.06, 0.66, r);",
    "  col *= 1.0 - 0.80 * dark;",
    "  col += acid * uBass * 0.06 * (1.0 - smoothstep(0.0, 0.55, r));",
    "  col += uFlash * vec3(0.55, 0.9, 0.18) * 0.22;",
    "  col *= 1.0 - smoothstep(0.34, 1.0, r) * 0.62;",
    "  col += (hash21(vUv * 731.0 + t) - 0.5) * (0.018 + uRM * -0.010);",
    "  gl_FragColor = vec4(max(col, 0.0), 1.0);",
    "}"
  ].join("\n");

  function initBackground() {
    bgScene = new THREE.Scene();
    bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    bgMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: U.time,
        uAspect: { value: W / Math.max(1, H) },
        uBass: { value: 0 },
        uLevel: { value: 0 },
        uFlash: { value: 0 },
        uRM: { value: RM ? 1 : 0 },
        uAccent: { value: new THREE.Color(204 / 255, 1.0, 0.0) }
      },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: BG_FRAG,
      depthTest: false,
      depthWrite: false
    });
    bgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
    bgQuad.frustumCulled = false;
    bgScene.add(bgQuad);
  }

  /* ---------- 14) 后处理（鱼眼色散 + 伪泛光 + 频闪 + 颗粒） ---------- */
  var POST_FRAG = [
    "uniform sampler2D tDiffuse;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform float uFlash;",
    "uniform float uAberr;",
    "uniform float uRM;",
    "varying vec2 vUv;",
    "void main(){",
    "  vec2 uv = vUv;",
    "  vec2 p = uv - 0.5;",
    "  float r2 = dot(p, p);",
    "  vec2 uv2 = 0.5 + p * (1.0 + 0.055 * r2 + 0.018 * sin(uTime * 0.7));",
    "  float ab = uAberr * (0.22 + r2 * 2.4) * (1.0 - uRM * 0.5);",
    "  vec3 col;",
    "  col.r = texture2D(tDiffuse, uv2 + p * ab).r;",
    "  col.g = texture2D(tDiffuse, uv2).g;",
    "  col.b = texture2D(tDiffuse, uv2 - p * ab).b;",
    "  vec3 bl = vec3(0.0);",
    "  for (int i = 0; i < 10; i++) {",
    "    float ang = float(i) * 0.6283185;",
    "    float rr = 0.007 + 0.0045 * float(i - (i / 3) * 3);",
    "    vec2 off = vec2(cos(ang), sin(ang)) * rr;",
    "    bl += texture2D(tDiffuse, uv2 + off).rgb;",
    "  }",
    "  bl *= 0.1;",
    "  col += max(bl - 0.42, 0.0) * 0.95;",
    "  col += uFlash * vec3(0.55, 0.85, 0.18) * 0.32;",
    "  float g = fract(sin(dot(uv * uRes, vec2(12.9898, 78.233)) + uTime * 0.37) * 43758.5453);",
    "  col += (g - 0.5) * (0.05 - uRM * 0.025);",
    "  col *= 1.0 - 0.055 * sin(uv.y * uRes.y * 1.55);",
    "  col *= 1.0 - r2 * 0.68;",
    "  col = pow(max(col, 0.0), vec3(0.4545));",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  function initPost() {
    var rw = Math.max(2, Math.round(W * DPR));
    var rh = Math.max(2, Math.round(H * DPR));
    rt = new THREE.WebGLRenderTarget(rw, rh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false
    });
    postScene = new THREE.Scene();
    postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    postMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: rt.texture },
        uRes: { value: new THREE.Vector2(rw, rh) },
        uTime: U.time,
        uFlash: { value: 0 },
        uAberr: { value: 0.0042 },
        uRM: { value: RM ? 1 : 0 }
      },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false
    });
    postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
    postQuad.frustumCulled = false;
    postScene.add(postQuad);
  }

  /* ---------- 15) 场景每帧更新 ---------- */
  function updateScene(dt) {
    if (!scene) return;
    var t = clockTime;
    var bass = LIVE.bass;
    var lvl = LIVE.level;

    if (sculpture) {
      sculpture.rotation.y += dt * 0.16;
      sculpture.rotation.x = Math.sin(t * 0.23) * 0.35;
      sculpture.rotation.z += dt * 0.05;
      var sp = 1.0 + bass * 0.10 + Math.sin(t * 1.7) * 0.012;
      sculpture.scale.setScalar(sp);
      sculpture.position.y = -1.35 + Math.sin(t * 0.6) * 0.16;
    }
    if (sculpture2) {
      sculpture2.position.x = 6.2 + Math.sin(t * 0.42) * 0.9;
      sculpture2.position.y = 2.6 + Math.cos(t * 0.55) * 0.7;
      sculpture2.rotation.y -= dt * 0.5;
      sculpture2.rotation.x += dt * 0.22;
    }
    if (sculpture3) {
      sculpture3.position.x = -6.6 + Math.sin(t * 0.35 + 2.1) * 0.8;
      sculpture3.position.y = 2.1 + Math.sin(t * 0.48 + 1.1) * 0.6;
      sculpture3.rotation.x += dt * 0.35;
      sculpture3.rotation.y += dt * 0.48;
    }
    var i;
    for (i = 0; i < rings.length; i++) {
      var rg = rings[i];
      if (!rg) continue;
      rg.rotation.z += dt * (0.12 + i * 0.05);
      rg.rotation.y += dt * (0.08 + i * 0.03);
      rg.scale.setScalar(1.0 + bass * 0.05);
    }
    // 三颗前景液态球的 z 一直在字带前方（fd*0.26 / fd*0.34，字面在 z≈0），
    // 所以不是 renderOrder 问题，而是深度上球本来就比字更靠近相机，必然盖字。
    // 这里保持 z 和 x 轨迹不动，只把球心沿 y 移出字带：
    // 球比字更近相机、投影更大，故按“字半高/相机距离 + 留白”×“相机到球的距离”
    // 反推世界 y，再补上球半径；这样屏幕上球缘始终停在字带外，留白不会被透视吃掉。
    var camD = (camera && camera.position) ? Math.max(1.0, camera.position.z) : Math.max(7.5, baseFit);
    var textHalfH = curLine ? (curLine.height * 0.5 + 0.2) : 1.35;
    var gap = 0.12; // 字带边缘与球缘的屏幕留白（按相机距离归一，约屏高 10%）
    for (i = 0; i < fgBlobs.length; i++) {
      var fg = fgBlobs[i];
      if (!fg) continue;
      var fd = Math.max(7.5, baseFit);
      var side = (i === 0) ? -1 : (i === 2 ? 1 : -1);
      var zz = (i === 1) ? 0.34 : 0.26;
      var fgR = (1.0 + i * 0.28) * (1.0 + bass * 0.12);
      var camDist = Math.max(0.6, camD - fd * zz); // 球在相机后方时约等于不可见，仅防负数
      // 字带中心在 y=0.12（见 buildLine 的 group.position.y），上排球多让 0.12、下排球少让
      var bandY = (i === 1) ? (textHalfH - 0.12) : (textHalfH + 0.12);
      // +0.35 是下面 y 正弦摆动的最大幅度，先预留，摆动到最低点也不会蹭到字
      var yOut = (bandY / camD + gap) * camDist + fgR + 0.35;
      fg.position.set(
        side * fd * (0.36 + i * 0.035) + Math.sin(t * 0.5 + i) * 0.35,
        (i === 1 ? -1 : 1) * yOut + Math.sin(t * 0.7 + i * 2.1) * 0.35,
        fd * zz
      );
      fg.visible = true;
      fg.rotation.x += dt * 0.18;
      fg.rotation.y += dt * 0.23;
      fg.scale.setScalar(1.0 + bass * 0.12);
    }
    for (i = 0; i < satBlobs.length; i++) {
      var sb = satBlobs[i];
      if (!sb) continue;
      var sd = sb.userData.seed || 0;
      var rad = 4.2 + i * 1.15;
      sb.position.set(
        Math.cos(t * 0.33 + sd) * rad,
        Math.sin(t * 0.47 + sd * 1.7) * 2.2 + 0.2,
        Math.sin(t * 0.29 + sd) * 2.6 - 2.2
      );
      sb.scale.setScalar(1.0 + bass * 0.35);
    }
    if (pool) {
      pool.position.x = Math.sin(t * 0.12) * 1.2;
    }
  }

  function updateLiveSmoothing(dt) {
    var k = 1 - Math.exp(-dt * 6.0);
    bassSm += (clamp01(LIVE.bass) - bassSm) * k;
    midSm += (clamp01(LIVE.mid) - midSm) * k;
    treSm += (clamp01(LIVE.treble) - treSm) * k;
    lvlSm += (clamp01(LIVE.level) - lvlSm) * k;
    flash *= Math.exp(-dt * (RM ? 9 : 5.2));
    beatPulse *= Math.exp(-dt * 7.5);
    if (flash < 0.0001) flash = 0;
  }

  /* ---------- 16) 渲染 ---------- */
  function renderFrame() {
    if (!renderer || !scene || !camera || !rt) return;
    try {
      renderer.setRenderTarget(rt);
      renderer.autoClear = true;
      renderer.setClearColor(0x030206, 1);
      renderer.clear(true, true, true);
      if (bgScene && bgCam) renderer.render(bgScene, bgCam);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    } catch (e) {
      reportErr(e);
    }
  }

  function onResize() {
    readSize();
    DPR = Math.min(2, window.devicePixelRatio || 1);
    if (!renderer) return;
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    if (camera) {
      camera.aspect = W / Math.max(1, H);
      camera.updateProjectionMatrix();
    }
    if (rt) {
      var rw = Math.max(2, Math.round(W * DPR));
      var rh = Math.max(2, Math.round(H * DPR));
      try { rt.setSize(rw, rh); } catch (e) { }
      if (postMat && postMat.uniforms.uRes) postMat.uniforms.uRes.value.set(rw, rh);
    }
    if (bgMat && bgMat.uniforms.uAspect) bgMat.uniforms.uAspect.value = W / Math.max(1, H);
  }
  window.addEventListener("resize", onResize);

  /* ---------- 17) 主循环 ---------- */
  var lastNow = (window.performance && performance.now) ? performance.now() : Date.now();

  function frame(now) {
    var js0 = (window.performance && performance.now) ? performance.now() : Date.now();
    try {
      var rawNow = isFinite(now) ? now : js0;
      var dt = (rawNow - lastNow) / 1000;
      lastNow = rawNow;
      if (!isFinite(dt)) dt = 0.016;
      if (dt < 0) dt = 0;
      if (dt > 0.06) dt = 0.06;
      clockTime += dt;
      S.frames++;

      U.time.value = clockTime;
      updateLiveSmoothing(dt);

      if (glReady) {
        // 音频包络喂给 shader
        if (bgMat) {
          bgMat.uniforms.uBass.value = bassSm;
          bgMat.uniforms.uLevel.value = lvlSm;
          bgMat.uniforms.uFlash.value = flash * (RM ? 0.3 : 1.0);
        }
        if (postMat) {
          postMat.uniforms.uFlash.value = flash * (RM ? 0.28 : 1.0);
          postMat.uniforms.uAberr.value = (0.0035 + (RM ? 0 : 0.0035 * bassSm)) + beatPulse * 0.002;
        }

        var i = idxAt(S.t);
        S.idx = i;
        if (i !== curIdx) {
          curIdx = i;
          onLineChange(i);
        }
        if (curLine) updateLiveLine(curLine, dt);
        updateMeltLines(dt);
        updateDrops(dt);
        updateScene(dt);
        updateCamera(dt);
        renderFrame();
      } else {
        var j = idxAt(S.t);
        S.idx = j;
      }

      // HUD 时间码
      if (tcEl) {
        var tt = Math.max(0, S.t);
        var mm = Math.floor(tt / 60);
        var ss = Math.floor(tt % 60);
        var ff = Math.floor((tt % 1) * 30);
        var str = (mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss + ":" + (ff < 10 ? "0" : "") + ff;
        if (tcEl.textContent !== str) tcEl.textContent = str;
      }
    } catch (e) {
      reportErr(e);
    }
    var js1 = (window.performance && performance.now) ? performance.now() : Date.now();
    S.js = Math.max(0, js1 - js0);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---------- 18) 消息协议 ---------- */
  function normalizeLines(raw) {
    var arr = Array.isArray(raw) ? raw : [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var l = arr[i];
      if (!l || typeof l !== "object") continue;
      var text = (l.text == null) ? "" : String(l.text);
      var t = Number(l.t);
      var dur = Number(l.dur);
      out.push({
        t: isFinite(t) ? t : 0,
        dur: isFinite(dur) ? dur : 0,
        text: text,
        chars: (Array.isArray(l.chars) && l.chars.length) ? l.chars : null
      });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  function lineSignature(lines) {
    var s = [];
    for (var i = 0; i < lines.length && i < 400; i++) {
      var l = lines[i];
      var last = l.chars && l.chars.length ? l.chars[l.chars.length - 1] : null;
      s.push(l.t.toFixed(2) + "|" + l.text + "|" + (last && isFinite(Number(last.t)) ? Number(last.t).toFixed(2) : ""));
    }
    return s.join("§");
  }

  function setSongLabel(song) {
    if (!songEl) return;
    var name = "";
    var artists = "";
    if (song) {
      name = (song.name == null) ? "" : String(song.name);
      if (Array.isArray(song.artists)) artists = song.artists.filter(function (x) { return x != null; }).join(" / ");
      else if (song.artists != null) artists = String(song.artists);
    }
    var label = "";
    if (name) label += name;
    if (artists) label += (label ? "  ·  " : "") + artists;
    if (!label) label = "LIZI";
    if (songEl.textContent !== label) songEl.textContent = label;
  }

  function onInit(p) {
    if (!p) p = {};
    var ac = sanitizeAccent(p.accent);
    ACC = ac;
    var cr = Math.round(clamp(ac[0], 0, 255)) / 255;
    var cg = Math.round(clamp(ac[1], 0, 255)) / 255;
    var cb = Math.round(clamp(ac[2], 0, 255)) / 255;
    if (U.acid && U.acid.value) {
      try { U.acid.value.setRGB(cr, cg, cb); } catch (e) { }
    }
    if (bgMat && bgMat.uniforms.uAccent) {
      try { bgMat.uniforms.uAccent.value.setRGB(cr, cg, cb); } catch (e) { }
    }

    var lines = normalizeLines(p.lines);
    S.lines = lines;
    if (typeof p.playing === "boolean") S.playing = p.playing;
    else S.playing = true;

    setSongLabel(p.song);

    var sig = String((p.song && p.song.id != null) ? p.song.id : "") + "#" + lineSignature(lines) + "#" + (p.song && p.song.name ? p.song.name : "");
    if (sig !== lastSig) {
      lastSig = sig;
      clearAllLines(true);
      curIdx = -2;
      S.idx = -1;
      camSwing.active = false;
    }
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
        if (isFinite(t)) S.t = t;
        if (typeof p.playing === "boolean") S.playing = p.playing;
      } else if (d.type === "beat") {
        var lv = Number(p.level);
        if (isFinite(lv)) {
          lv = clamp01(lv);
          beatPulse = Math.max(beatPulse, lv);
          if (clockTime - lastBeatAt > 0.075) {
            flash = Math.min(1, Math.max(flash, (RM ? 0.22 : 0.55) * lv + 0.08));
            lastBeatAt = clockTime;
          }
        }
      } else if (d.type === "live") {
        var b = Number(p.bass), m = Number(p.mid), tr = Number(p.treble), le = Number(p.level), bp = Number(p.bpm);
        if (isFinite(b)) LIVE.bass = clamp01(b);
        if (isFinite(m)) LIVE.mid = clamp01(m);
        if (isFinite(tr)) LIVE.treble = clamp01(tr);
        if (isFinite(le)) LIVE.level = clamp01(le);
        if (isFinite(bp)) LIVE.bpm = bp;
        if (typeof p.playing === "boolean") S.playing = p.playing;
      } else if (d.type === "setting") {
        // 本形态不声明设置面板，忽略
      }
    } catch (e) {
      reportErr(e);
    }
  });

  /* ---------- 19) 交互转发（HUD 唤醒 / 空格） ---------- */
  var lastAct = 0;
  window.addEventListener("mousemove", function () {
    var n = (window.performance && performance.now) ? performance.now() : Date.now();
    if (n - lastAct < 110) return;
    lastAct = n;
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) { }
  }, { passive: true });

  window.addEventListener("keydown", function (ev) {
    var code = ev && (ev.code || ev.key);
    if (code === "Space" || code === " " || ev.keyCode === 32) {
      try { parent.postMessage({ __c100: 1, type: "key", payload: { key: "Space" } }, "*"); } catch (e) { }
    }
  });

  window.addEventListener("pointerdown", function () {
    try { parent.postMessage({ __c100: 1, type: "activity" }, "*"); } catch (e) { }
  }, { passive: true });

  /* ---------- TEMP DEBUG ---------- */
  window.__dbg571 = function () {
    var parts = {};
    for (var k in glyphGeoCache) {
      if (!Object.prototype.hasOwnProperty.call(glyphGeoCache, k)) continue;
      var gg = glyphGeoCache[k];
      parts[k] = gg ? { n: gg.geo.attributes.position.count, w: +gg.w.toFixed(3), h: +gg.h.toFixed(3), adv: +gg.adv.toFixed(3) } : null;
    }
    var lc = null;
    if (curLine) {
      var e0 = curLine.entries[0];
      lc = {
        entries: curLine.entries.length, w: curLine.width, h: curLine.height,
        gy: curLine.group.position.y, parent: !!curLine.group.parent,
        e0: e0 ? {
          p: e0.mesh.position.toArray().map(function (x) { return +x.toFixed(2); }),
          s: e0.mesh.scale.toArray().map(function (x) { return +x.toFixed(2); }),
          age: +e0.age.toFixed(2), vis: e0.mesh.visible, mat: !!e0.mesh.material,
          geo: e0.mesh.geometry ? e0.mesh.geometry.attributes.position.count : -1
        } : null
      };
    }
    var masks = {};
    for (var c in glyphMaskCache) {
      if (!Object.prototype.hasOwnProperty.call(glyphMaskCache, c)) continue;
      var mm = glyphMaskCache[c];
      var nz = 0;
      if (mm) { for (var i = 0; i < mm.a.length; i += 17) if (mm.a[i] > 128) nz++; }
      masks[c] = mm ? { nzSample: nz, adv: +mm.adv.toFixed(3) } : null;
    }
    var probe = {};
    try {
      var mk = glyphMaskCache["酸"];
      if (mk) {
        var lp = contoursFromMask(mk);
        probe.loops = lp.length;
        probe.rawPts = lp.map(function (l) { return l.length; });
        var rp = [];
        for (var q = 0; q < lp.length; q++) {
          var sm = rdpSimplify(lp[q], 0.55);
          rp.push({ n: sm.length, area: +polyArea(sm).toFixed(1) });
        }
        probe.rdp = rp;
      }
    } catch (e2) { probe.err = String(e2 && e2.message || e2); }
    return {
      glyphs: parts, masks: masks, line: lc, probe: probe,
      cam: camera ? camera.position.toArray().map(function (x) { return +x.toFixed(2); }) : null,
      fov: camera ? camera.fov : null,
      groupRoot: !!textGroupRoot,
      rootChildren: textGroupRoot ? textGroupRoot.children.length : -1
    };
  };

  /* ---------- 20) 页面兜底 ---------- */
  document.addEventListener("visibilitychange", function () {
    lastNow = (window.performance && performance.now) ? performance.now() : Date.now();
  });
})();

