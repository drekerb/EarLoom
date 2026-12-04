

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '深海回响',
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
  'use strict';

  /* ============================================================
     0. 自检口状态 / __stage（最外层，无条件）
     ============================================================ */
  var RM = false;
  try {
    RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { RM = false; }

  var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: '' };

  var GL_OK = false;
  try {
    var probe = document.createElement('canvas');
    GL_OK = !!(probe.getContext('webgl2') || probe.getContext('webgl') || probe.getContext('experimental-webgl'));
  } catch (e2) { GL_OK = false; }

  window.__stage = function () {
    var i = S.idx;
    var ln = (i >= 0 && i < S.lines.length) ? S.lines[i] : null;
    return {
      lines: S.lines.length,
      idx: ln ? i : -1,
      t: isFinite(S.t) ? S.t : 0,
      playing: !!S.playing,
      frames: S.frames,
      js: Math.round(S.js * 100) / 100,
      err: S.err || '',
      text: ln && ln.text != null ? String(ln.text) : '',
      gl: GL_OK,
      rm: RM
    };
  };

  /* ============================================================
     1. ready —— 第一个 rAF 无条件发，只发一次
     ============================================================ */
  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    try { parent.postMessage({ __c100: 1, type: 'ready' }, '*'); } catch (e) {}
    // 重活全部推迟到 ready 之后
    setTimeout(boot, 30);
  }
  requestAnimationFrame(sendReady);
  setTimeout(sendReady, 800);

  /* ============================================================
     2. 基础工具 / 状态
     ============================================================ */
  var TAU = Math.PI * 2;
  var cv = document.getElementById('cv');
  var emptyEl = document.getElementById('empty');

  var W = 1440, H = 900, DPR = 1;
  var lastNow = (window.performance && performance.now) ? performance.now() : Date.now();
  var visT = 0;

  var ACC = { r: 0.38, g: 0.80, b: 0.88 };
  var live = { level: 0, bass: 0, mid: 0, treble: 0, bpm: 0 };
  var smooth = { level: 0, bass: 0, treble: 0 };
  var surge = 0, beatPulse = 0;
  var inited = false;
  var curIdx = -2;
  var lastBassRipple = -99;
  var lastCharRipple = -99;

  var R = null, scene = null, camera = null, lyricRoot = null;
  var bgScene = null, bgCam = null, bgMat = null;
  var postScene = null, postCam = null, postMat = null, rt = null;
  var snowMat = null, bubbleMat = null;
  var glowTex = null, glowGeo = null;
  var bokeh = [];
  var lineG = null, ghosts = [];
  var ripples = [];

  var _v2 = null, _v3 = null;
  var lastErrLog = 0;

  function reportErr(e) {
    var msg = (e && e.message) ? String(e.message) : String(e);
    S.err = msg;
    var now = Date.now();
    if (now - lastErrLog > 1000) {
      lastErrLog = now;
      try { console.error('[522]', e); } catch (e3) {}
      try { parent.postMessage({ __c100: 1, type: 'error', payload: { msg: msg } }, '*'); } catch (e4) {}
    }
  }

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function nextPow2(v, cap) {
    var p = 1;
    v = Math.max(1, Math.ceil(v));
    while (p < v && p < cap) p *= 2;
    return p;
  }

  function parseAccent(a) {
    var out = { r: 0.38, g: 0.80, b: 0.88 };
    try {
      if (Array.isArray(a) && a.length >= 3) {
        var r = Number(a[0]), g = Number(a[1]), b = Number(a[2]);
        if (isFinite(r) && isFinite(g) && isFinite(b) && !(r === 0 && g === 0 && b === 0)) {
          r = clamp01(r / 255); g = clamp01(g / 255); b = clamp01(b / 255);
          var mx = Math.max(r, g, b);
          if (mx > 0.001) {
            var k = 0.88 / mx;
            r = clamp01(r * k); g = clamp01(g * k); b = clamp01(b * k);
          }
          // 与深海生物荧光蓝做 35% 融合，保证调性统一
          out.r = r * 0.65 + 0.38 * 0.35;
          out.g = g * 0.65 + 0.80 * 0.35;
          out.b = b * 0.65 + 0.88 * 0.35;
        }
      }
    } catch (e) {}
    return out;
  }

  function normalizeLines(arr) {
    var out = [];
    if (!Array.isArray(arr)) return out;
    for (var i = 0; i < arr.length; i++) {
      var l = arr[i];
      if (!l || typeof l !== 'object') continue;
      var text = (l.text == null) ? '' : String(l.text);
      if (!text.replace(/\s/g, '')) continue;   // 空句跳过，不编词
      var t = Number(l.t);
      var dur = Number(l.dur);
      var chars = null;
      if (Array.isArray(l.chars) && l.chars.length) {
        chars = new Array(l.chars.length);
        for (var j = 0; j < l.chars.length; j++) {
          var c = l.chars[j];
          if (!c || typeof c !== 'object') { chars[j] = null; continue; }
          var ct = Number(c.t);
          chars[j] = { c: c.c == null ? '' : String(c.c), t: isFinite(ct) ? ct : null };
        }
      }
      out.push({
        t: isFinite(t) ? t : 0,
        dur: (isFinite(dur) && dur > 0) ? dur : 0,
        text: text,
        chars: chars
      });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  function applyAccent() {
    try {
      if (bgMat) bgMat.uniforms.uAccent.value.set(ACC.r, ACC.g, ACC.b);
      if (postMat) postMat.uniforms.uAccent.value.set(ACC.r, ACC.g, ACC.b);
      for (var i = 0; i < bokeh.length; i++) {
        var b = bokeh[i];
        if (!b || !b.mat) continue;
        var w = b.acc;
        b.mat.color.setRGB(
          0.55 * (1 - w) + ACC.r * w,
          0.86 * (1 - w) + ACC.g * w,
          0.95 * (1 - w) + ACC.b * w
        );
      }
    } catch (e) { reportErr(e); }
  }

  function showEmpty(on) {
    if (!emptyEl) return;
    if (on) emptyEl.classList.add('on');
    else emptyEl.classList.remove('on');
  }

  /* ============================================================
     3. 尺寸
     ============================================================ */
  function resizeGL() {
    if (!R) return;
    var maxDim = 3840;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    DPR = Math.min(DPR, maxDim / Math.max(1, W), maxDim / Math.max(1, H));
    DPR = Math.max(0.75, DPR);
    R.setPixelRatio(DPR);
    R.setSize(W, H, false);
    if (camera) {
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
    }
    if (rt && _v2) {
      R.getDrawingBufferSize(_v2);
      rt.setSize(Math.max(1, Math.floor(_v2.x)), Math.max(1, Math.floor(_v2.y)));
    }
    if (bgMat) bgMat.uniforms.uRes.value.set(W, H);
    if (postMat) postMat.uniforms.uRes.value.set(W, H);
    if (snowMat) snowMat.uniforms.uPR.value = DPR;
    if (bubbleMat) bubbleMat.uniforms.uPR.value = DPR;
  }

  function resize() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    W = (isFinite(w) && w > 0) ? w : 1440;
    H = (isFinite(h) && h > 0) ? h : 900;
    resizeGL();
    if (R && lineG && S.idx >= 0) {
      disposeLine(lineG);
      lineG = null;
      startLine(S.idx);
    }
  }
  window.addEventListener('resize', resize);
  resize();

  /* ============================================================
     4. 歌词数据 → 时间
     ============================================================ */
  function idxAt(t) {
    var a = S.lines, lo = 0, hi = a.length - 1, best = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (a[m].t <= t + 0.03) { best = m; lo = m + 1; }
      else hi = m - 1;
    }
    return best;
  }

  function charTimes(line, n) {
    var out = new Array(n);
    var cs = line.chars;
    var dur = line.dur > 0 ? line.dur : 3.4;
    var rel = false;
    var i;
    if (cs && cs.length) {
      var first = cs[0];
      var ft = first ? first.t : null;
      rel = (ft != null) && isFinite(ft) && ft < line.t - 0.08;
      for (i = 0; i < n; i++) {
        var j = (cs.length === n) ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / Math.max(1, n)));
        var rec = cs[j] || null;
        var ct = rec ? rec.t : null;
        if (ct != null && isFinite(ct)) out[i] = rel ? line.t + ct : ct;
        else out[i] = line.t + dur * 0.82 * i / Math.max(1, n);
      }
    } else {
      for (i = 0; i < n; i++) out[i] = line.t + dur * 0.82 * i / Math.max(1, n);
    }
    return out;
  }

  /* ============================================================
     5. 歌词排版（世界单位）
     ============================================================ */
  function layoutLine(n) {
    var dist = 6.8;
    var vh = 2 * dist * Math.tan(54 * Math.PI / 360);
    var vw = vh * (W / Math.max(1, H));
    var maxW = vw * (W >= H ? 0.76 : 0.86);
    var ideal = Math.min(0.68, maxW / (n * 1.10));
    var rows = 1;
    if (ideal < 0.30) {
      rows = Math.min(3, Math.max(2, Math.ceil((n * 0.30 * 1.10) / maxW)));
    }
    var cols = Math.ceil(n / rows);
    var charW = Math.min(0.68, maxW / (cols * 1.10));
    charW = Math.max(0.11, charW);
    return { rows: rows, cols: cols, charW: charW, charH: charW * 1.16 };
  }

  /* ============================================================
     6. 渲染器 / 场景初始化（ready 之后）
     ============================================================ */
  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    try {
      initGL();
      if (R) {
        startLine(S.idx);
        if (S.lines.length === 0 && inited) showEmpty(true);
      }
    } catch (e) {
      GL_OK = false;
      reportErr(e);
    }
  }

  function initGL() {
    if (R) return;
    if (typeof THREE === 'undefined') throw new Error('THREE missing');

    _v2 = new THREE.Vector2();
    _v3 = new THREE.Vector3();

    R = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance'
    });
    R.setPixelRatio(DPR);
    R.setSize(W, H, false);
    R.autoClear = true;
    R.setClearColor(0x02060d, 1);
    try { R.outputColorSpace = THREE.SRGBColorSpace; } catch (e) {}

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(54, W / H, 0.1, 240);
    camera.position.set(0, 0, 0);
    scene.add(camera);

    lyricRoot = new THREE.Group();
    lyricRoot.position.set(0, 0.14, -6.8);
    camera.add(lyricRoot);

    buildBackground();
    buildPoints();
    buildBokeh();
    buildPost();

    glowTex = makeAuraTexture();
    glowGeo = new THREE.PlaneGeometry(1, 1);

    GL_OK = true;
    resizeGL();
    applyAccent();
    if (lineG) { updateLineChars(lineG, S.t, 0.016); }
  }

  /* ============================================================
     7. Shaders
     ============================================================ */
  var VS_FULL = [
    'varying vec2 vUv;',
    'void main(){',
    '  vUv = uv;',
    '  gl_Position = vec4(position.xy, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS_BG = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform float uTime;',
    'uniform vec2 uRes;',
    'uniform vec3 uAccent;',
    'uniform float uLevel;',
    'uniform float uBass;',
    'uniform vec2 uCam;',
    '',
    'float hash21(vec2 p){',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    'float noise2(vec2 p){',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i);',
    '  float b = hash21(i + vec2(1.0, 0.0));',
    '  float c = hash21(i + vec2(0.0, 1.0));',
    '  float d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'float fbm(vec2 p){',
    '  float v = 0.0;',
    '  float a = 0.5;',
    '  for (int i = 0; i < 4; i++){',
    '    v += a * noise2(p);',
    '    p *= 2.03;',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',
    'float caustic(vec2 p, float t){',
    '  vec2 q = p;',
    '  q += vec2(sin(q.y * 1.6 + t * 0.35), cos(q.x * 1.4 - t * 0.28)) * 0.55;',
    '  float a = sin(q.x * 2.3 + t * 0.55);',
    '  float b = sin(q.y * 2.9 - t * 0.42);',
    '  float c = sin((q.x + q.y) * 1.7 + t * 0.31);',
    '  float v = a * b + c * 0.55;',
    '  return pow(clamp(1.0 - abs(v), 0.0, 1.0), 5.0);',
    '}',
    '',
    'void main(){',
    '  vec2 uv = vUv;',
    '  float aspect = uRes.x / max(uRes.y, 1.0);',
    '  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);',
    '  float t = uTime;',
    '',
    '  vec3 cBot = vec3(0.006, 0.020, 0.048);',
    '  vec3 cMid = vec3(0.014, 0.062, 0.105);',
    '  vec3 cTop = vec3(0.035, 0.155, 0.205);',
    '  float gy = clamp(uv.y + (uCam.y - 0.2) * 0.07, 0.0, 1.0);',
    '  vec3 col = mix(cBot, cMid, smoothstep(0.0, 0.62, gy));',
    '  col = mix(col, cTop, smoothstep(0.55, 1.02, gy) * 0.85);',
    '',
    '  float bandY = 0.46 + 0.05 * sin(p.x * 1.4 + t * 0.13) + 0.03 * sin(p.x * 2.7 - t * 0.19);',
    '  float bn = (uv.y - bandY) * 4.2;',
    '  float band = exp(-bn * bn);',
    '  float wisps = fbm(vec2(p.x * 1.1 + t * 0.03, uv.y * 2.0 - t * 0.05));',
    '  col += uAccent * band * (0.10 + 0.22 * wisps) * (0.8 + uLevel * 0.6);',
    '',
    '  float bn2 = (uv.y - 0.18) * 7.0;',
    '  float band2 = exp(-bn2 * bn2);',
    '  col += vec3(0.16, 0.10, 0.30) * band2 * (0.08 + 0.12 * fbm(vec2(p.x * 2.0 - t * 0.04, 3.0)));',
    '',
    '  vec2 src = vec2(0.06 + uCam.x * 0.08, 1.18 - uCam.y * 0.04);',
    '  vec2 d = p - src;',
    '  float ang = atan(d.x, -d.y);',
    '  float rad = length(d);',
    '  float rayn = fbm(vec2(ang * 4.5 + 0.6, t * 0.045 + rad * 0.25));',
    '  float rays = pow(smoothstep(0.38, 0.86, rayn), 1.6);',
    '  float fall = smoothstep(1.9, 0.15, rad);',
    '  float flick = 0.65 + 0.35 * sin(t * 0.7 + ang * 7.0);',
    '  col += vec3(0.24, 0.66, 0.72) * rays * fall * flick * (0.16 + uLevel * 0.22);',
    '',
    '  vec2 cp = vec2(p.x * 2.6 + uCam.x * 0.4, uv.y * 4.2 - t * 0.12);',
    '  float ca = caustic(cp, t);',
    '  float ca2 = caustic(cp * 1.7 + vec2(3.1, 1.7), t * 0.8);',
    '  float topMask = smoothstep(0.60, 1.0, uv.y);',
    '  col += vec3(0.42, 0.95, 0.95) * (ca * 0.65 + ca2 * 0.35) * topMask * (0.35 + uBass * 0.40);',
    '',
    '  float haze = fbm(vec2(p.x * 1.6 + t * 0.02, uv.y * 2.4 - t * 0.03));',
    '  col += vec3(0.02, 0.08, 0.11) * haze * 0.55;',
    '',
    '  col *= mix(1.0, 0.55, smoothstep(0.35, 0.0, uv.y));',
    '  col += vec3(0.01, 0.03, 0.06) * smoothstep(0.30, 0.0, uv.y);',
    '  col += vec3(0.08, 0.22, 0.24) * smoothstep(0.86, 1.0, uv.y) * (0.35 + uBass * 0.3);',
    '',
    '  float vig = smoothstep(1.35, 0.42, length((uv - 0.5) * vec2(aspect, 1.0) * 1.25));',
    '  col *= mix(0.60, 1.0, vig);',
    '',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var VS_SNOW = [
    'uniform float uTime;',
    'uniform float uPR;',
    'uniform float uMotion;',
    'attribute float aSize;',
    'attribute float aSeed;',
    'varying float vA;',
    'varying float vS;',
    'void main(){',
    '  vec3 p = position;',
    '  float t = uTime * uMotion;',
    '  p.y = mod(p.y + t * (0.10 + aSeed * 0.26) + 16.0, 32.0) - 16.0;',
    '  p.x += sin(t * 0.22 + aSeed * 41.0) * 0.55;',
    '  p.z += cos(t * 0.17 + aSeed * 23.0) * 0.50;',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = aSize * uPR * (320.0 / max(-mv.z, 1.0));',
    '  vA = smoothstep(36.0, 5.0, -mv.z) * (0.22 + aSeed * 0.50);',
    '  vS = aSeed;',
    '}'
  ].join('\n');

  var FS_SNOW = [
    'precision highp float;',
    'varying float vA;',
    'varying float vS;',
    'void main(){',
    '  vec2 q = gl_PointCoord - 0.5;',
    '  float d = length(q);',
    '  float a = smoothstep(0.5, 0.05, d);',
    '  a = a * a;',
    '  vec3 col = mix(vec3(0.52, 0.80, 0.90), vec3(0.85, 0.99, 1.0), vS);',
    '  gl_FragColor = vec4(col * (0.9 + vS * 0.6), a * vA);',
    '}'
  ].join('\n');

  var VS_BUB = [
    'uniform float uTime;',
    'uniform float uPR;',
    'uniform float uMotion;',
    'attribute float aSize;',
    'attribute float aSeed;',
    'varying float vA;',
    'void main(){',
    '  vec3 p = position;',
    '  float t = uTime * uMotion;',
    '  float speed = 0.35 + aSeed * 0.80;',
    '  p.y = mod(p.y + t * speed + 14.0, 28.0) - 14.0;',
    '  p.x += sin(t * (0.7 + aSeed) + aSeed * 31.0) * 0.35;',
    '  p.z += cos(t * 0.6 + aSeed * 17.0) * 0.30;',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = aSize * uPR * (330.0 / max(-mv.z, 1.0));',
    '  vA = smoothstep(32.0, 4.0, -mv.z) * (0.35 + aSeed * 0.45);',
    '}'
  ].join('\n');

  var FS_BUB = [
    'precision highp float;',
    'varying float vA;',
    'void main(){',
    '  vec2 q = gl_PointCoord - 0.5;',
    '  float r = length(q);',
    '  float rim = smoothstep(0.50, 0.43, r) * (1.0 - smoothstep(0.40, 0.33, r));',
    '  float core = (1.0 - smoothstep(0.0, 0.34, r)) * 0.12;',
    '  float hl = (1.0 - smoothstep(0.0, 0.16, length(q - vec2(-0.13, 0.13)))) * 0.55;',
    '  float a = (rim * 0.75 + core + hl) * vA;',
    '  gl_FragColor = vec4(vec3(0.72, 0.95, 1.0), a);',
    '}'
  ].join('\n');

  var FS_POST = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform sampler2D tDiffuse;',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'uniform float uBass;',
    'uniform float uLevel;',
    'uniform vec3 uAccent;',
    'uniform vec4 uRipples[10];',
    'uniform float uRippleCount;',
    'uniform float uMotion;',
    '',
    'float hash21(vec2 p){',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    '',
    'void main(){',
    '  vec2 uv = vUv;',
    '  float aspect = uRes.x / max(uRes.y, 1.0);',
    '  float t = uTime;',
    '',
    '  float wob = (0.0009 + uBass * 0.0016) * uMotion;',
    '  uv.x += sin(uv.y * 10.0 + t * 0.75) * wob;',
    '  uv.y += cos(uv.x * 8.0 - t * 0.55) * wob * 0.7;',
    '',
    '  vec2 disp = vec2(0.0);',
    '  float shine = 0.0;',
    '  for (int i = 0; i < 10; i++){',
    '    if (float(i) >= uRippleCount) break;',
    '    vec4 rp = uRipples[i];',
    '    vec2 q = (uv - rp.xy) * vec2(aspect, 1.0);',
    '    float d = length(q) + 0.0001;',
    '    float bn = (d - rp.z) / 0.055;',
    '    float band = exp(-bn * bn);',
    '    float wav = sin((d - rp.z) * 42.0) * rp.w * band;',
    '    disp += (q / d) * wav * 0.014;',
    '    shine += band * rp.w * 0.06;',
    '  }',
    '  uv += disp;',
    '',
    '  float dml = length(disp);',
    '  if (dml > 0.016) disp *= 0.016 / dml;',
    '  float ca = min(0.0022, 0.0008 + dml * 0.10);',
    '  vec2 uvR = uv + vec2(ca, ca * 0.25);',
    '  vec2 uvB = uv - vec2(ca, ca * 0.25);',
    '  vec3 col;',
    '  col.r = texture2D(tDiffuse, uvR).r;',
    '  col.g = texture2D(tDiffuse, uv).g;',
    '  col.b = texture2D(tDiffuse, uvB).b;',
    '',
    '  col += uAccent * shine * 0.55;',
    '',
    '  float vig = smoothstep(1.32, 0.38, length((vUv - 0.5) * vec2(aspect, 1.0) * 1.18));',
    '  col *= mix(0.52, 1.0, vig);',
    '',
    '  float gr = hash21(vUv * uRes * 0.5 + fract(t) * 37.0);',
    '  col += (gr - 0.5) * 0.020;',
    '  col += vec3(0.004, 0.010, 0.018);',
    '',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  /* ============================================================
     8. 场景构件
     ============================================================ */
  function buildBackground() {
    bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    bgMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uRes: { value: new THREE.Vector2(W, H) },
        uAccent: { value: new THREE.Vector3(ACC.r, ACC.g, ACC.b) },
        uLevel: { value: 0 },
        uBass: { value: 0 },
        uCam: { value: new THREE.Vector2(0, 0) }
      },
      vertexShader: VS_FULL,
      fragmentShader: FS_BG,
      depthTest: false,
      depthWrite: false
    });
    bgScene = new THREE.Scene();
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
    mesh.frustumCulled = false;
    bgScene.add(mesh);
  }

  function buildPoints() {
    // 海洋雪
    var N = RM ? 420 : 1200;
    var pos = new Float32Array(N * 3);
    var sizes = new Float32Array(N);
    var seeds = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      pos[i * 3] = -16 + Math.random() * 32;
      pos[i * 3 + 1] = -16 + Math.random() * 32;
      pos[i * 3 + 2] = -34 + Math.random() * 33;
      sizes[i] = 0.05 + Math.random() * 0.11;
      seeds[i] = Math.random();
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    snowMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPR: { value: DPR }, uMotion: { value: RM ? 0.4 : 1 } },
      vertexShader: VS_SNOW,
      fragmentShader: FS_SNOW,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var snow = new THREE.Points(geo, snowMat);
    snow.frustumCulled = false;
    scene.add(snow);

    // 上浮气泡
    var M = RM ? 34 : 86;
    var bp = new Float32Array(M * 3);
    var bs = new Float32Array(M);
    var bd = new Float32Array(M);
    for (var k = 0; k < M; k++) {
      bp[k * 3] = -13 + Math.random() * 26;
      bp[k * 3 + 1] = -14 + Math.random() * 28;
      bp[k * 3 + 2] = -30 + Math.random() * 28;
      bs[k] = 0.22 + Math.random() * 0.70;
      bd[k] = Math.random();
    }
    var bgeo = new THREE.BufferGeometry();
    bgeo.setAttribute('position', new THREE.BufferAttribute(bp, 3));
    bgeo.setAttribute('aSize', new THREE.BufferAttribute(bs, 1));
    bgeo.setAttribute('aSeed', new THREE.BufferAttribute(bd, 1));
    bubbleMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPR: { value: DPR }, uMotion: { value: RM ? 0.4 : 1 } },
      vertexShader: VS_BUB,
      fragmentShader: FS_BUB,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var bubbles = new THREE.Points(bgeo, bubbleMat);
    bubbles.frustumCulled = false;
    scene.add(bubbles);
  }

  function addStop(g, pos, color) {
    try { g.addColorStop(pos, color); } catch (e) {}
  }

  function makeBokehTexture() {
    var s = 128;
    var c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    var g = c.getContext('2d');
    if (!g) return null;
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    addStop(grd, 0.00, 'rgba(255,255,255,0.55)');
    addStop(grd, 0.55, 'rgba(255,255,255,0.14)');
    addStop(grd, 0.78, 'rgba(255,255,255,0.34)');
    addStop(grd, 0.90, 'rgba(255,255,255,0.08)');
    addStop(grd, 1.00, 'rgba(255,255,255,0)');
    try {
      g.fillStyle = grd;
      g.fillRect(0, 0, s, s);
    } catch (e) {}
    var tex = new THREE.CanvasTexture(c);
    try { tex.colorSpace = THREE.LinearSRGBColorSpace; } catch (e2) {}
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  function makeAuraTexture() {
    var s = 128;
    var c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    var g = c.getContext('2d');
    if (!g) return null;
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    addStop(grd, 0.00, 'rgba(255,255,255,0.42)');
    addStop(grd, 0.35, 'rgba(255,255,255,0.20)');
    addStop(grd, 0.66, 'rgba(255,255,255,0.06)');
    addStop(grd, 1.00, 'rgba(255,255,255,0)');
    try {
      g.fillStyle = grd;
      g.fillRect(0, 0, s, s);
    } catch (e) {}
    var tex = new THREE.CanvasTexture(c);
    try { tex.colorSpace = THREE.LinearSRGBColorSpace; } catch (e2) {}
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  function buildBokeh() {
    var tex = makeBokehTexture();
    if (!tex) return;
    var count = RM ? 36 : 72;
    for (var i = 0; i < count; i++) {
      var mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        opacity: 0
      });
      var sp = new THREE.Sprite(mat);
      var near = (i % 9 === 0);
      var size = near ? rnd(0.30, 0.80) : rnd(0.70, 3.10);
      var z = near ? rnd(-4.6, -1.6) : rnd(-28, -8.5);
      sp.position.set(rnd(-13, 13), near ? rnd(-4, 5) : rnd(-9, 11), z);
      sp.scale.set(size, size, 1);
      sp.frustumCulled = false;
      scene.add(sp);
      bokeh.push({
        sp: sp, mat: mat, size: size,
        acc: (i % 4 === 0) ? 0.85 : (i % 7 === 0 ? 0.45 : 0.08),
        op: near ? rnd(0.06, 0.13) : rnd(0.08, 0.28),
        vy: near ? 0.02 : rnd(0.03, 0.13),
        ymin: near ? -4.5 : -9.5,
        ymax: near ? 5.5 : 11.5,
        seed: Math.random()
      });
    }
    // 深处大团荧光
    for (var j = 0; j < 6; j++) {
      var gm = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        opacity: 0
      });
      var gs = new THREE.Sprite(gm);
      var gz = rnd(-26, -14);
      var gsize = rnd(7, 15);
      gs.position.set(rnd(-12, 12), rnd(-5, 9), gz);
      gs.scale.set(gsize, gsize, 1);
      gs.frustumCulled = false;
      scene.add(gs);
      bokeh.push({
        sp: gs, mat: gm, size: gsize,
        acc: 1,
        op: rnd(0.025, 0.06),
        vy: rnd(0.01, 0.03),
        ymin: -7, ymax: 12, seed: Math.random()
      });
    }
  }

  function buildPost() {
    var arr = [];
    for (var i = 0; i < 10; i++) arr.push(new THREE.Vector4(0, 0, 0, 0));
    postMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uRes: { value: new THREE.Vector2(W, H) },
        uTime: { value: 0 },
        uBass: { value: 0 },
        uLevel: { value: 0 },
        uAccent: { value: new THREE.Vector3(ACC.r, ACC.g, ACC.b) },
        uRipples: { value: arr },
        uRippleCount: { value: 0 },
        uMotion: { value: RM ? 0.4 : 1 }
      },
      vertexShader: VS_FULL,
      fragmentShader: FS_POST,
      depthTest: false,
      depthWrite: false
    });
    postScene = new THREE.Scene();
    postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
    m.frustumCulled = false;
    postScene.add(m);

    R.getDrawingBufferSize(_v2);
    rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(_v2.x)), Math.max(1, Math.floor(_v2.y)), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      type: THREE.UnsignedByteType
    });
    postMat.uniforms.tDiffuse.value = rt.texture;
  }

  /* ============================================================
     9. 歌词 · 逐字 3D 载体
     ============================================================ */
  function disposeLine(lo) {
    if (!lo) return;
    try {
      if (lo.group && lo.group.parent) lo.group.parent.remove(lo.group);
      if (lo.geos) for (var i = 0; i < lo.geos.length; i++) { if (lo.geos[i]) lo.geos[i].dispose(); }
      if (lo.mats) for (var j = 0; j < lo.mats.length; j++) { if (lo.mats[j]) lo.mats[j].dispose(); }
      if (lo.tex) lo.tex.dispose();
      if (lo.chars) lo.chars.length = 0;
    } catch (e) {}
  }

  function clearLines() {
    if (lineG) { disposeLine(lineG); lineG = null; }
    for (var i = 0; i < ghosts.length; i++) disposeLine(ghosts[i]);
    ghosts.length = 0;
  }

  function buildLine(line) {
    if (!R || !lyricRoot || !line) return null;
    var text = String(line.text || '');
    var glyphs = Array.from(text);
    var n = glyphs.length;
    if (!n) return null;

    var lay = layoutLine(n);
    var rows = lay.rows, cols = lay.cols;
    var charW = lay.charW, charH = lay.charH;
    var step = charW * 1.10;
    var lineGap = charH * 1.34;

    var cell = 256;
    var maxCell = Math.floor(8192 / Math.max(1, cols));
    if (maxCell < cell) cell = Math.max(16, maxCell);
    var atlasW = nextPow2(cols * cell, 8192);
    var atlasH = nextPow2(rows * cell, 8192);

    var can = document.createElement('canvas');
    can.width = atlasW;
    can.height = atlasH;
    var g = can.getContext('2d');
    if (!g) return null;
    g.clearRect(0, 0, atlasW, atlasH);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = '600 ' + Math.round(cell * 0.66) + 'px "PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","Microsoft YaHei",sans-serif';

    var i, ch, row, col, x, y;
    for (i = 0; i < n; i++) {
      row = Math.floor(i / cols);
      col = i - row * cols;
      ch = glyphs[i];
      if (!ch || /^\s$/.test(ch) || ch === '　') continue;
      x = col * cell + cell / 2;
      y = row * cell + cell * 0.72;
      try {
        g.fillStyle = 'rgba(255,255,255,1)';
        g.fillText(ch, x, y);
      } catch (e) {}
    }

    var tex = new THREE.CanvasTexture(can);
    try { tex.colorSpace = THREE.LinearSRGBColorSpace; } catch (e5) {}
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    try { tex.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); } catch (e6) {}
    tex.needsUpdate = true;

    var times = charTimes(line, n);
    var root = new THREE.Group();
    var chars = [];
    var geos = [];
    var mats = [];
    var pad = cell * 0.055;

    for (i = 0; i < n; i++) {
      ch = glyphs[i];
      if (!ch || /^\s$/.test(ch) || ch === '　') continue;
      row = Math.floor(i / cols);
      col = i - row * cols;
      var rowN = Math.min(cols, n - row * cols);
      x = (col - (rowN - 1) / 2) * step;
      y = ((rows - 1) / 2 - row) * lineGap;

      var geo = new THREE.PlaneGeometry(1, 1);
      var u0 = (col * cell + pad) / atlasW;
      var u1 = ((col + 1) * cell - pad) / atlasW;
      var vTop = 1 - (row * cell + pad) / atlasH;
      var vBot = 1 - ((row + 1) * cell - pad) / atlasH;
      var uv = geo.attributes.uv;
      uv.setXY(0, u0, vTop);
      uv.setXY(1, u1, vTop);
      uv.setXY(2, u0, vBot);
      uv.setXY(3, u1, vBot);
      uv.needsUpdate = true;

      var mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: 0
      });
      var mesh = new THREE.Mesh(geo, mat);
      var zz = Math.sin(i * 2.399 + 1.7) * 0.28;
      mesh.position.set(x, y, zz);
      mesh.scale.set(charW, charH, 1);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      root.add(mesh);

      var gmat = new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        blending: THREE.AdditiveBlending
      });
      var glow = new THREE.Mesh(glowGeo, gmat);
      glow.position.copy(mesh.position);
      glow.scale.set(charW * 2.3, charH * 2.0, 1);
      glow.frustumCulled = false;
      glow.renderOrder = 1;
      root.add(glow);

      geos.push(geo);
      mats.push(mat);
      mats.push(gmat);

      chars.push({
        mesh: mesh, glow: glow, mat: mat, gmat: gmat,
        ct: times[i],
        x: x, y: y, z: zz,
        w: charW, h: charH,
        seed: Math.random(),
        lit: false
      });
    }

    root.rotation.z = Math.sin(line.t * 0.7) * 0.006;
    lyricRoot.add(root);

    return {
      group: root,
      chars: chars,
      tex: tex,
      geos: geos,
      mats: mats,
      ghost: false,
      ghostT: 0,
      pid: Math.random() * 10
    };
  }

  function startLine(i) {
    if (!R) return;
    if (lineG) {
      lineG.ghost = true;
      lineG.ghostT = 0;
      ghosts.push(lineG);
      lineG = null;
    }
    while (ghosts.length > 3) disposeLine(ghosts.shift());
    if (i < 0 || !S.lines[i]) return;
    try {
      lineG = buildLine(S.lines[i]);
    } catch (e) {
      lineG = null;
      reportErr(e);
    }
    addRipple(0.5, 0.56, 0.70, 0.85);
  }

  function updateLineChars(lo, t, dt) {
    if (!lo || !lo.chars) return;
    var gfade = 1;
    if (lo.ghost) gfade = Math.max(0, 1 - lo.ghostT / 1.25);
    lo.group.rotation.z = Math.sin(visT * 0.18 + lo.pid) * 0.008;
    lo.group.position.y = Math.sin(visT * 0.30 + lo.pid) * 0.02;

    var chars = lo.chars;
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (!c || !c.mesh) continue;

      var p = lo.ghost ? 1 : clamp01((t - (c.ct - 0.45)) / 0.45);
      if (p <= 0 || gfade <= 0) {
        c.mesh.visible = false;
        if (c.glow) c.glow.visible = false;
        continue;
      }
      c.mesh.visible = true;
      if (c.glow) c.glow.visible = true;

      var ease = p * p * (3 - 2 * p);
      var age = t - c.ct;
      var post = age > 0 ? age : 0;
      var flash = Math.exp(-(age * age) / 0.10);
      var sc = 1 + (1 - ease) * 0.42 + flash * 0.08;
      var stretch = 1 + Math.min(0.30, post * 0.020);
      var lift = Math.min(0.16, post * 0.014);
      var sway = Math.sin(post * 0.55 + c.seed * 6.283) * Math.min(0.035, post * 0.005);
      var fade = 1 - Math.min(0.32, post * 0.012);
      var ghostLift = lo.ghost ? lo.ghostT * (0.55 + c.seed * 0.75) : 0;
      var op = ease * fade * gfade * 0.98;

      c.mesh.position.set(c.x + sway, c.y + lift + ghostLift, c.z);
      c.mesh.scale.set(c.w * sc, c.h * sc * stretch, 1);

      var tint = Math.min(1, post * 0.5) * 0.16;
      var r = (0.78 + 0.22 * flash) * (1 - tint) + (0.55 + ACC.r * 0.45) * tint;
      var gg = (0.90 + 0.10 * flash) * (1 - tint) + (0.62 + ACC.g * 0.38) * tint;
      var bb = (1.0) * (1 - tint) + (0.70 + ACC.b * 0.30) * tint;
      c.mat.opacity = op;
      c.mat.color.setRGB(r, gg, bb);

      if (c.glow) {
        c.glow.position.copy(c.mesh.position);
        c.glow.scale.set(c.w * sc * 2.45, c.h * sc * stretch * 2.15, 1);
        c.gmat.opacity = op * (0.16 + flash * 0.34) * (lo.ghost ? 0.45 : 1);
        c.gmat.color.setRGB(0.25 + ACC.r * 0.65, 0.35 + ACC.g * 0.55, 0.40 + ACC.b * 0.50);
      }

      if (!lo.ghost && !c.lit && t >= c.ct) {
        c.lit = true;
        if (R && camera && _v3) {
          c.mesh.getWorldPosition(_v3);
          _v3.project(camera);
          if (isFinite(_v3.x) && isFinite(_v3.y) && visT - lastCharRipple > 0.13) {
            lastCharRipple = visT;
            addRipple(_v3.x * 0.5 + 0.5, _v3.y * 0.5 + 0.5, 0.24, 0.85);
          }
        }
      }
    }
  }

  /* ============================================================
     10. 涟漪池
     ============================================================ */
  function addRipple(x, y, amp, speed) {
    if (!isFinite(x) || !isFinite(y) || !isFinite(amp)) return;
    if (ripples.length > 22) ripples.shift();
    ripples.push({
      x: clamp01(x), y: clamp01(y),
      t0: visT,
      amp: Math.max(0, Math.min(2.5, amp)),
      speed: isFinite(speed) && speed > 0.05 ? speed : 0.8
    });
  }

  /* ============================================================
     11. 相机 / 环境更新
     ============================================================ */
  function updateCamera() {
    var t = visT;
    var m = RM ? 0.45 : 1;
    var su = surge;
    camera.position.x = (Math.sin(t * 0.13) * 0.55 + Math.sin(t * 0.047 + 2.1) * 0.35) * m;
    camera.position.y = 0.12 + Math.sin(t * 0.17 + 1.2) * 0.28 * m + su * 0.85;
    camera.position.z = Math.sin(t * 0.09) * 0.50 * m;
    var ly = 0.30 + Math.sin(t * 0.11 + 0.6) * 0.16 * m + su * 0.95;
    var lx = Math.sin(t * 0.07 + 1.7) * 0.30 * m;
    camera.lookAt(lx, ly, camera.position.z - 8.0);
    camera.rotation.z += Math.sin(t * 0.08) * 0.014 * m;
    camera.fov = 54 + Math.sin(t * 0.105) * 1.1 * m + smooth.level * 2.4 + beatPulse * 0.8;
    camera.updateProjectionMatrix();
  }

  function updateBokeh(dt) {
    var m = RM ? 0.45 : 1;
    var t = visT;
    var bass = smooth.bass;
    for (var i = 0; i < bokeh.length; i++) {
      var b = bokeh[i];
      if (!b || !b.sp) continue;
      b.sp.position.y += b.vy * dt * m;
      b.sp.position.x += Math.sin(t * 0.08 + b.seed * 6.283) * 0.06 * dt * m;
      if (b.sp.position.y > b.ymax) {
        b.sp.position.y = b.ymin;
        b.sp.position.x = rnd(-14, 14);
      }
      var pulse = 1 + bass * 0.30 + Math.sin(t * 0.40 + b.seed * 9.0) * 0.04;
      var s = b.size * pulse;
      b.sp.scale.set(s, s, 1);
      b.mat.opacity = b.op * (0.72 + 0.28 * Math.sin(t * 0.35 + b.seed * 12.0)) * (RM ? 0.7 : 1);
    }
  }

  function updateScene(dt) {
    if (!R) return;
    var m = RM ? 0.4 : 1;

    updateCamera();
    camera.updateMatrixWorld(true);

    if (bgMat) {
      bgMat.uniforms.uTime.value = visT;
      bgMat.uniforms.uLevel.value = smooth.level;
      bgMat.uniforms.uBass.value = smooth.bass;
      bgMat.uniforms.uAccent.value.set(ACC.r, ACC.g, ACC.b);
      bgMat.uniforms.uCam.value.set(camera.position.x, camera.position.y);
    }
    if (snowMat) {
      snowMat.uniforms.uTime.value = visT;
      snowMat.uniforms.uMotion.value = m;
    }
    if (bubbleMat) {
      bubbleMat.uniforms.uTime.value = visT;
      bubbleMat.uniforms.uMotion.value = m;
    }

    updateBokeh(dt);

    if (lineG) updateLineChars(lineG, S.t, dt);
    for (var gi = ghosts.length - 1; gi >= 0; gi--) {
      var lo = ghosts[gi];
      lo.ghostT += dt;
      updateLineChars(lo, S.t, dt);
      if (lo.ghostT > 1.5) {
        disposeLine(lo);
        ghosts.splice(gi, 1);
      }
    }

    var rv = postMat.uniforms.uRipples.value;
    var cnt = 0;
    for (var i = 0; i < ripples.length && cnt < 10; i++) {
      var rp = ripples[i];
      if (!rp) continue;
      var age = visT - rp.t0;
      if (!(age >= 0)) continue;
      var rad = age * rp.speed;
      if (rad > 2.2) continue;
      var decay = Math.pow(Math.max(0, 1 - rad / 2.2), 1.5);
      rv[cnt].set(rp.x, rp.y, rad, rp.amp * decay);
      cnt++;
    }
    if (ripples.length > 26) ripples = ripples.slice(ripples.length - 20);

    postMat.uniforms.uRippleCount.value = cnt;
    postMat.uniforms.uTime.value = visT;
    postMat.uniforms.uBass.value = smooth.bass;
    postMat.uniforms.uLevel.value = smooth.level;
    postMat.uniforms.uAccent.value.set(ACC.r, ACC.g, ACC.b);
    postMat.uniforms.uMotion.value = m;
  }

  function render() {
    if (!R || !rt) return;
    R.setRenderTarget(rt);
    R.autoClear = true;
    R.render(bgScene, bgCam);
    R.autoClear = false;
    R.render(scene, camera);
    R.autoClear = true;
    R.setRenderTarget(null);
    R.render(postScene, postCam);
  }

  /* ============================================================
     12. 主循环
     ============================================================ */
  function tickFrame(now) {
    var js0 = performance.now();
    S.frames++;
    try {
      var dtRaw = (now - lastNow) / 1000;
      lastNow = now;
      var dt = (dtRaw > 0) ? Math.min(0.10, dtRaw) : 0;

      visT += dt * (RM ? 0.40 : 1);
      if (S.playing) S.t += dt;

      var i = idxAt(S.t);
      if (i !== curIdx) {
        curIdx = i;
        S.idx = i;
        startLine(i);
      }

      var k = 1 - Math.exp(-dt * 4.0);
      smooth.level += (live.level - smooth.level) * k;
      smooth.bass += (live.bass - smooth.bass) * k;
      smooth.treble += (live.treble - smooth.treble) * k;
      surge += ((live.level * 0.9) - surge) * (1 - Math.exp(-dt * 1.6));
      if (window.__liziShake === false) beatPulse = 0;
      beatPulse *= Math.exp(-dt * 2.4);

      updateScene(dt);
      render();
    } catch (e) {
      reportErr(e);
    }
    S.js = performance.now() - js0;
    requestAnimationFrame(tickFrame);
  }
  requestAnimationFrame(tickFrame);

  /* ============================================================
     13. 消息
     ============================================================ */
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.__c100 !== 1) return;
    var p = d.payload || {};
    try {
      if (d.type === 'init') {
        inited = true;
        ACC = parseAccent(p.accent);
        S.lines = normalizeLines(p.lines);
        S.playing = (typeof p.playing === 'boolean') ? p.playing : true;
        S.idx = -1;
        curIdx = -2;
        if (R) {
          clearLines();
          applyAccent();
        }
        showEmpty(S.lines.length === 0);

      } else if (d.type === 'tick') {
        var t = Number(p.time);
        if (isFinite(t)) S.t = t;
        if (typeof p.playing === 'boolean') S.playing = p.playing;

      } else if (d.type === 'beat') {
        var lv = Number(p.level);
        lv = isFinite(lv) ? clamp01(lv) : 0.5;
        beatPulse = Math.max(beatPulse, lv);
        addRipple(
          0.5 + (Math.random() - 0.5) * 0.10,
          0.55 + (Math.random() - 0.5) * 0.10,
          0.55 + lv * 1.05,
          0.9 + lv * 0.55
        );

      } else if (d.type === 'live') {
        var lvv = Number(p.level);
        if (isFinite(lvv)) live.level = clamp01(lvv);
        var bs = Number(p.bass);
        if (isFinite(bs)) live.bass = clamp01(bs);
        var md = Number(p.mid);
        if (isFinite(md)) live.mid = clamp01(md);
        var tr = Number(p.treble);
        if (isFinite(tr)) live.treble = clamp01(tr);
        var bp = Number(p.bpm);
        if (isFinite(bp)) live.bpm = bp;
        if (typeof p.playing === 'boolean') S.playing = p.playing;
        if (live.bass > 0.68 && visT - lastBassRipple > 1.5) {
          lastBassRipple = visT;
          addRipple(0.5, 0.5, 0.95, 0.62);
        }
      }
    } catch (e) {
      reportErr(e);
    }
  });

  /* ============================================================
     14. 用户活动转发
     ============================================================ */
  var lastAct = 0;
  function sendActivity() {
    var now = Date.now();
    if (now - lastAct < 120) return;
    lastAct = now;
    try { parent.postMessage({ __c100: 1, type: 'activity' }, '*'); } catch (e) {}
  }
  window.addEventListener('mousemove', sendActivity, { passive: true });
  window.addEventListener('pointerdown', sendActivity, { passive: true });
  window.addEventListener('touchstart', sendActivity, { passive: true });
  window.addEventListener('wheel', sendActivity, { passive: true });
  window.addEventListener('keydown', function (e) {
    try {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
        parent.postMessage({ __c100: 1, type: 'key', payload: { key: 'Space' } }, '*');
      }
    } catch (e2) {}
  });

})();
