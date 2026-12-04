

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '丝绒歌剧院',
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

/* ============ self-check surface: top level, unconditional ============ */
var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: "" };
var RM = false;
try { RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}

window.__stage = function(){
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
    gl: true,
    rm: RM
  };
};

/* ============ ready: first rAF + 800ms fallback, once ============ */
var readySent = false;
function sendReady(){
  if (readySent) return;
  readySent = true;
  try { parent.postMessage({ __c100:1, type:"ready" }, "*"); } catch(e){}
}
requestAnimationFrame(sendReady);
setTimeout(sendReady, 800);

/* ============ error reporting (throttled) ============ */
var lastErrAt = 0;
function reportErr(e){
  var msg = String((e && e.message) || e || "error");
  S.err = msg;
  var n = (window.performance && performance.now) ? performance.now() : Date.now();
  if (n - lastErrAt > 1000){
    lastErrAt = n;
    try { console.error(e); } catch(_){}
  }
  try { parent.postMessage({ __c100:1, type:"error", payload:{ msg: msg } }, "*"); } catch(_){}
}

/* ============ dom ============ */
var cv = document.getElementById("cv");
var tcEl = document.getElementById("tc");
var wmEl = document.getElementById("wm");
var emptyEl = document.getElementById("empty");

/* ============ size ============ */
var W = 1440, H = 900, DPR = 1, baseDist = 10;
function readSize(){
  W = window.innerWidth || 1440;
  H = window.innerHeight || 900;
  if (!isFinite(W) || W <= 0) W = 1440;
  if (!isFinite(H) || H <= 0) H = 900;
  DPR = Math.min(2, window.devicePixelRatio || 1);
}
readSize();

function calcDist(){
  var aspect = W / Math.max(1, H);
  var vfov = 55 * Math.PI / 180;
  var hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  var dW = (15.6 / 2) / Math.max(0.001, Math.tan(hfov / 2));
  var dH = (7.6 / 2) / Math.max(0.001, Math.tan(vfov / 2));
  return Math.max(9.6, Math.min(34, Math.max(dW, dH) + 0.9));
}

/* ============ shared state ============ */
var renderer = null, scene = null, camera = null, glReady = false;
var initGot = false, songName = "";
var accent = { r: 186, g: 96, b: 60 };
var accentColor = null, GOLD = null;
var cubeGeo = null, glowTex = null, shaftTex = null;
var goldMatBase = null, goldTrim = null;
var curtainUniforms = null, leftCurtain = null, rightCurtain = null, edgeL = null, edgeR = null;
var keyLight = null, spot2 = null, spot3 = null, fillLight = null;
var beams = [], beamSrc = [], beamTgt = [];
var confMesh = null, confetti = [], confDummy = null;
var dustGroup = null, sparkPoints = null, sparkGeo = null, sparkAttr = null;
var sparks = [], sparkCursor = 0, SPARK_N = 420;
var floorPools = [];
var lineGroup = null, lineChars = [], displayedIdx = -2, pendingIdx = -3;
var lineDrop = 0, TEXT_Y = 3.0;
var openAmount = 0;
var trans = { active:false, phase:"closing", t:0, fromOpen:0 };
var camPush = 0, spotSwing = 0, spotFocus = 0, spotFocusTarget = 0;
var beatPulse = 0, liveBass = 0, liveMid = 0, liveTreble = 0, liveLevel = 0;
var sceneT = 0;
var glyphCache = {}, glyphCanvas = null, glyphCtx = null;
var GLYPH_SIZE = 120, GLYPH_FONT = 96, GLYPH_STEP = 4;
var GOLD_PALETTE = null;
var tmpV1 = null, tmpV2 = null, tmpV3 = null;

/* ============ small utils ============ */
function clamp01(v){ v = Number(v); if (!isFinite(v)) return 0; return v < 0 ? 0 : (v > 1 ? 1 : v); }
function pad2(n){ n = Math.floor(n); return n < 10 ? "0" + n : "" + n; }
function easeOutCubic(t){ t = clamp01(t); return 1 - Math.pow(1 - t, 3); }
function easeOutQuint(t){ t = clamp01(t); return 1 - Math.pow(1 - t, 5); }
function easeInOutCubic(t){ t = clamp01(t); return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2; }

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

/* ============ boot ============ */
function bootGL(){
  if (glReady) return;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060103);
    scene.fog = new THREE.FogExp2(0x080103, 0.010);

    camera = new THREE.PerspectiveCamera(55, W / Math.max(1, H), 0.1, 160);
    baseDist = calcDist();
    camera.position.set(0, 2.05, baseDist);
    camera.lookAt(0, 3.15, 0.1);

    GOLD = new THREE.Color(0xffd27a);
    accentColor = new THREE.Color();
    try { accentColor.setRGB(accent.r / 255, accent.g / 255, accent.b / 255, THREE.SRGBColorSpace); }
    catch(e){ accentColor.setHex(0xba603c); }

    GOLD_PALETTE = [
      new THREE.Color(0xffc64a), new THREE.Color(0xffd97a),
      new THREE.Color(0xd99b35), new THREE.Color(0xffe9b0),
      new THREE.Color(0xc9832c)
    ];

    cubeGeo = new THREE.BoxGeometry(1, 1, 1);
    goldMatBase = new THREE.MeshStandardMaterial({
      color: 0xffffff, metalness: 1.0, roughness: 0.23,
      emissive: 0x3a1b00, emissiveIntensity: 0.2, envMapIntensity: 1.5
    });
    goldTrim = new THREE.MeshStandardMaterial({
      color: 0xd9a441, metalness: 1.0, roughness: 0.3,
      emissive: 0x1c0d00, emissiveIntensity: 0.22, envMapIntensity: 1.35
    });

    glowTex = makeRadialTex(128);
    shaftTex = makeShaftTex();

    tmpV1 = new THREE.Vector3(); tmpV2 = new THREE.Vector3(); tmpV3 = new THREE.Vector3();

    try { scene.environment = makeEnv(renderer); } catch(e){ reportErr(e); }

    buildRoom();
    buildLights();
    buildCurtains();
    buildConfetti();
    buildDust();
    buildSparks();

    glReady = true;

    if (curtainUniforms){
      curtainUniforms.uAccent.value.copy(accentColor);
    }
    updateSpotColors();

    if (initGot){
      displayedIdx = -2;
      applyLine(idxAt(S.t));
      openAmount = 0;
      trans.active = true; trans.phase = "opening"; trans.t = 0;
      lineDrop = 3.3;
    } else {
      openAmount = 0.0;
    }
  } catch(e){
    reportErr(e);
  }
}

/* ============ textures ============ */
function makeCanvas(w, h){
  var c = document.createElement("canvas");
  c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0);
  return c;
}

function makeRadialTex(size){
  var c = makeCanvas(size, size), g = c.getContext("2d");
  var rg = g.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
  try {
    rg.addColorStop(0, "rgba(255,255,255,1)");
    rg.addColorStop(0.22, "rgba(255,244,214,0.8)");
    rg.addColorStop(0.55, "rgba(255,206,120,0.24)");
    rg.addColorStop(1, "rgba(255,190,90,0)");
  } catch(e){}
  g.fillStyle = rg;
  g.beginPath(); g.arc(size/2, size/2, size/2, 0, Math.PI * 2); g.fill();
  var t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeShaftTex(){
  var c = makeCanvas(64, 256), g = c.getContext("2d");
  var rg = g.createRadialGradient(32, 128, 0, 32, 128, 128);
  try {
    rg.addColorStop(0, "rgba(255,246,220,0.95)");
    rg.addColorStop(0.35, "rgba(255,220,150,0.45)");
    rg.addColorStop(1, "rgba(255,190,90,0)");
  } catch(e){}
  g.save();
  g.translate(32, 128); g.scale(0.32, 1); g.translate(-32, -128);
  g.fillStyle = rg;
  g.beginPath(); g.arc(32, 128, 128, 0, Math.PI * 2); g.fill();
  g.restore();
  var t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeWoodTex(){
  var c = makeCanvas(512, 512), g = c.getContext("2d");
  g.fillStyle = "#170809"; g.fillRect(0, 0, 512, 512);
  for (var i = 0; i < 150; i++){
    var y = Math.random() * 512;
    var r = 46 + (Math.random() * 42) | 0;
    var gr = 18 + (Math.random() * 22) | 0;
    var a = 0.10 + Math.random() * 0.24;
    g.strokeStyle = "rgba(" + r + "," + gr + "," + (gr + 2) + "," + a.toFixed(3) + ")";
    g.lineWidth = 0.6 + Math.random() * 1.8;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(150, y + (Math.random() * 12 - 6), 360, y - (Math.random() * 12 - 6), 512, y + (Math.random() * 10 - 5));
    g.stroke();
  }
  for (var x = 0; x < 512; x += 86){
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(x, 0, 2, 512);
  }
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 3);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeEnv(rd){
  var c = makeCanvas(512, 256), g = c.getContext("2d");
  var lg = g.createLinearGradient(0, 0, 0, 256);
  try {
    lg.addColorStop(0, "#2b1012");
    lg.addColorStop(0.42, "#160607");
    lg.addColorStop(1, "#050102");
  } catch(e){}
  g.fillStyle = lg; g.fillRect(0, 0, 512, 256);

  function blob(cx, cy, rx, ry, alpha){
    g.save();
    g.translate(cx, cy); g.scale(rx, ry);
    var rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    try {
      rg.addColorStop(0, "rgba(255,232,186," + alpha + ")");
      rg.addColorStop(0.5, "rgba(255,190,110," + (alpha * 0.4).toFixed(3) + ")");
      rg.addColorStop(1, "rgba(255,170,80,0)");
    } catch(e){}
    g.fillStyle = rg;
    g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  blob(70, 58, 78, 54, 0.95);
  blob(190, 42, 46, 40, 0.8);
  blob(360, 62, 58, 48, 0.65);
  blob(470, 90, 36, 70, 0.75);
  blob(256, 210, 220, 40, 0.35);

  var tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  var pm = new THREE.PMREMGenerator(rd);
  pm.compileEquirectangularShader();
  var env = pm.fromEquirectangular(tex).texture;
  tex.dispose(); pm.dispose();
  return env;
}

/* ============ room ============ */
function buildRoom(){
  var floorMat = new THREE.MeshStandardMaterial({
    map: makeWoodTex(), color: 0xffffff, roughness: 0.22, metalness: 0.5, envMapIntensity: 1.0
  });
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 52), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.01, -4);
  floor.receiveShadow = true;
  scene.add(floor);

  var backMat = new THREE.MeshBasicMaterial({ color: 0x2a0609 });
  var back = new THREE.Mesh(new THREE.PlaneGeometry(46, 24), backMat);
  back.position.set(0, 9, -9.5);
  scene.add(back);

  var glow = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 15),
    new THREE.MeshBasicMaterial({ map: glowTex, color: 0x7d2026, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  glow.position.set(0, 6.0, -9.35);
  scene.add(glow);

  var sideMat = new THREE.MeshStandardMaterial({ color: 0x2c070c, roughness: 0.94, metalness: 0.05, side: THREE.DoubleSide });
  var sideL = new THREE.Mesh(new THREE.PlaneGeometry(26, 20), sideMat);
  sideL.rotation.y = Math.PI / 2;
  sideL.position.set(-12.5, 8, -3);
  scene.add(sideL);
  var sideR = sideL.clone();
  sideR.rotation.y = -Math.PI / 2;
  sideR.position.x = 12.5;
  scene.add(sideR);

  // gilded ribs on the back wall
  for (var i = -4; i <= 4; i++){
    var rib = new THREE.Mesh(new THREE.BoxGeometry(0.10, 15, 0.10), goldTrim);
    rib.position.set(i * 1.8, 7.2, -9.2);
    scene.add(rib);
  }

  // great gilded proscenium
  var arch = new THREE.Mesh(new THREE.TorusGeometry(7.4, 0.22, 14, 96, Math.PI), goldTrim);
  arch.position.set(0, 0.42, 1.55);
  scene.add(arch);
  var arch2 = new THREE.Mesh(new THREE.TorusGeometry(6.98, 0.055, 8, 96, Math.PI), goldTrim);
  arch2.position.set(0, 0.42, 1.58);
  scene.add(arch2);

  for (var k = 0; k <= 8; k++){
    var ang = (k / 8) * Math.PI;
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), goldTrim);
    bulb.position.set(Math.cos(ang) * 7.4, 0.42 + Math.sin(ang) * 7.4, 1.55);
    scene.add(bulb);
  }

  var pedestalGeo = new THREE.BoxGeometry(1.0, 0.7, 1.0);
  var pedL = new THREE.Mesh(pedestalGeo, goldTrim);
  pedL.position.set(-7.4, 0.35, 1.55); scene.add(pedL);
  var pedR = pedL.clone(); pedR.position.x = 7.4; scene.add(pedR);

  var crest = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), goldTrim);
  crest.position.set(0, 7.86, 1.55); scene.add(crest);

  // front stage lip
  var lip = new THREE.Mesh(new THREE.BoxGeometry(30, 0.4, 0.7), goldTrim);
  lip.position.set(0, 0.16, 2.6);
  scene.add(lip);

  // truss above
  var trussMat = new THREE.MeshStandardMaterial({ color: 0x1b1213, roughness: 0.6, metalness: 0.8 });
  for (var b = -1; b <= 1; b++){
    var bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 17, 8), trussMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 11.2 + b * 0.5, -0.6 + b * 0.7);
    scene.add(bar);
  }

  // light pools on the lacquered floor
  for (var p = 0; p < 3; p++){
    var pool = new THREE.Mesh(
      new THREE.PlaneGeometry(7.4, 13),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffb45c, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set((p - 1) * 5.4, 0.012, -0.6);
    scene.add(pool);
    floorPools.push(pool);
  }

  // long gold reflection smear beneath the airborne letters
  var smear = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 17),
    new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffc46a, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  smear.rotation.x = -Math.PI / 2;
  smear.position.set(0, 0.016, 1.2);
  scene.add(smear);
  floorPools.push(smear);
}

/* ============ lights ============ */
function buildLights(){
  scene.add(new THREE.AmbientLight(0xffd9c4, 0.5));
  scene.add(new THREE.HemisphereLight(0x8a3b38, 0x120208, 0.7));

  keyLight = new THREE.SpotLight(0xffdcaa, 1050, 60, 0.50, 0.68, 2);
  keyLight.position.set(0, 15.5, 4.2);
  keyLight.target.position.set(0, 3.0, 0.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1.5;
  keyLight.shadow.camera.far = 45;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);
  scene.add(keyLight.target);

  spot2 = new THREE.SpotLight(0xffb579, 520, 55, 0.42, 0.72, 2);
  spot2.position.set(-8.2, 13.5, 5.0);
  spot2.target.position.set(-1.0, 3.0, 0.1);
  scene.add(spot2);
  scene.add(spot2.target);

  spot3 = new THREE.SpotLight(0xff9f80, 520, 55, 0.42, 0.72, 2);
  spot3.position.set(8.2, 13.5, 5.0);
  spot3.target.position.set(1.0, 3.0, 0.1);
  scene.add(spot3);
  scene.add(spot3.target);

  fillLight = new THREE.PointLight(0xffbd80, 70, 30, 2);
  fillLight.position.set(0, 4.4, 6.4);
  scene.add(fillLight);

  var rim = new THREE.DirectionalLight(0x9c2b3a, 1.5);
  rim.position.set(0, 8, -8);
  scene.add(rim);

  beamSrc = [
    new THREE.Vector3(-6.6, 13.4, 2.4),
    new THREE.Vector3(0, 15.2, 3.4),
    new THREE.Vector3(6.6, 13.4, 2.4)
  ];
  beamTgt = [new THREE.Vector3(-1.2, 2.9, 0), new THREE.Vector3(0, 3.0, 0.2), new THREE.Vector3(1.2, 2.9, 0)];
  var bCols = [0xffb070, 0xffdfae, 0xffb070];
  var bOps = [0.055, 0.075, 0.055];
  for (var i = 0; i < 3; i++){
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(bCols[i]) },
        uOpacity: { value: bOps[i] }
      },
      vertexShader: [
        "varying float vV;",
        "varying vec3 vNv;",
        "varying vec3 vVd;",
        "void main(){",
        "  vV = uv.y;",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  vNv = normalize(normalMatrix * normal);",
        "  vVd = normalize(cameraPosition - wp.xyz);",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uColor;",
        "uniform float uOpacity;",
        "varying float vV;",
        "varying vec3 vNv;",
        "varying vec3 vVd;",
        "void main(){",
        "  float edge = pow(1.0 - abs(dot(normalize(vNv), normalize(vVd))), 2.0);",
        "  float a = (0.18 + 0.82 * edge) * pow(clamp(vV, 0.0, 1.0), 1.7) * uOpacity;",
        "  gl_FragColor = vec4(uColor, a);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    var beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 40, 1, true), mat);
    beam.frustumCulled = false;
    scene.add(beam);
    beams.push(beam);
  }
  orientBeams();
}

function updateSpotColors(){
  if (!glReady || !spot2 || !accentColor) return;
  try {
    var mixed = new THREE.Color().copy(accentColor).lerp(GOLD, 0.58);
    spot2.color.copy(mixed);
    spot3.color.copy(new THREE.Color().copy(GOLD).lerp(accentColor, 0.22));
    if (beams[1] && beams[1].material) beams[1].material.uniforms.uColor.value.copy(mixed);
    if (curtainUniforms) curtainUniforms.uAccent.value.copy(accentColor);
  } catch(e){ reportErr(e); }
}

function orientBeams(){
  if (!beams.length) return;
  var up = new THREE.Vector3(0, 1, 0);
  for (var i = 0; i < beams.length; i++){
    var src = beamSrc[i], dst = beamTgt[i];
    if (!src || !dst) continue;
    tmpV1.subVectors(src, dst);
    var len = tmpV1.length();
    if (len < 0.01) continue;
    tmpV2.copy(src).add(dst).multiplyScalar(0.5);
    beams[i].position.copy(tmpV2);
    tmpV3.copy(tmpV1).normalize();
    beams[i].quaternion.setFromUnitVectors(up, tmpV3);
    var rad = Math.tan(0.30) * len;
    beams[i].scale.set(rad, len, rad);
  }
}

/* ============ velvet curtains ============ */
function buildCurtains(){
  curtainUniforms = {
    uTime: { value: 0 },
    uOpen: { value: 0 },
    uBase: { value: new THREE.Color(0x5a0612) },
    uAccent: { value: new THREE.Color(0xba603c) },
    uShine: { value: 0.7 },
    uSpotX: { value: 0 }
  };
  var mat = new THREE.ShaderMaterial({
    uniforms: curtainUniforms,
    vertexShader: [
      "uniform float uTime;",
      "uniform float uOpen;",
      "varying vec3 vN;",
      "varying vec3 vWorld;",
      "varying vec2 vUv;",
      "void main(){",
      "  vUv = uv;",
      "  vec3 p = position;",
      "  float gather = 1.0 - uOpen * 0.22;",
      "  float amp = 0.30 * gather;",
      "  float fx = position.x * 1.15 + position.y * 0.18;",
      "  float fold = sin(fx * 1.15 + uTime * 0.32) * amp + sin(fx * 2.55 - uTime * 0.21) * amp * 0.35;",
      "  p.z += fold;",
      "  p.x += sin(position.y * 0.42 + uTime * 0.25) * 0.05 * (0.4 + 0.6 * uOpen);",
      "  float dzdx = cos(fx * 1.15 + uTime * 0.32) * 1.15 * amp + cos(fx * 2.55 - uTime * 0.21) * 2.55 * amp * 0.35;",
      "  vec3 n = normalize(vec3(-dzdx, 0.0, 1.0));",
      "  vN = normalize(normalMatrix * n);",
      "  vec4 wp = modelMatrix * vec4(p, 1.0);",
      "  vWorld = wp.xyz;",
      "  gl_Position = projectionMatrix * viewMatrix * wp;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform vec3 uBase;",
      "uniform vec3 uAccent;",
      "uniform float uTime;",
      "uniform float uShine;",
      "uniform float uOpen;",
      "uniform float uSpotX;",
      "varying vec3 vN;",
      "varying vec3 vWorld;",
      "varying vec2 vUv;",
      "void main(){",
      "  vec3 n = normalize(vN);",
      "  vec3 V = normalize(cameraPosition - vWorld);",
      "  float d1 = max(dot(n, normalize(vec3(-0.42, 0.76, 0.5))), 0.0);",
      "  float d2 = max(dot(n, normalize(vec3(0.3, 0.1, 0.92))), 0.0);",
      "  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);",
      "  vec3 col = uBase * (0.22 + 0.80 * d1 + 0.16 * d2);",
      "  col += vec3(0.98, 0.40, 0.32) * fres * (0.40 + 0.42 * uShine);",
      "  float vgrad = smoothstep(-6.2, 6.2, vWorld.y);",
      "  col *= (0.72 + 0.42 * vgrad);",
      "  float beam = exp(-pow((vWorld.x - uSpotX) * 0.34, 2.0));",
      "  col += vec3(1.0, 0.64, 0.26) * beam * (0.10 + 0.12 * uShine) * smoothstep(0.0, 6.5, vWorld.y);",
      "  float grain = 0.5 + 0.5 * sin(vWorld.x * 44.0 + uTime * 0.55) * sin(vWorld.y * 36.0 - uTime * 0.38);",
      "  col *= 0.95 + 0.05 * grain;",
      "  col = mix(col, uAccent * 0.62, 0.05);",
      "  gl_FragColor = vec4(col, 1.0);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "}"
    ].join("\n"),
    side: THREE.DoubleSide
  });

  var geo = new THREE.PlaneGeometry(13.4, 12, 150, 14);

  leftCurtain = new THREE.Group();
  var lm = new THREE.Mesh(geo, mat);
  lm.position.y = 6;
  leftCurtain.add(lm);
  leftCurtain.position.set(-6.7, 0, 0.95);
  scene.add(leftCurtain);

  rightCurtain = new THREE.Group();
  var rm = new THREE.Mesh(geo, mat);
  rm.position.y = 6;
  rightCurtain.add(rm);
  rightCurtain.position.set(6.7, 0, 0.95);
  scene.add(rightCurtain);

  // rear velvet drape (behind the floating letters)
  var rear = new THREE.Mesh(geo, mat);
  rear.scale.set(1.9, 1.1, 1);
  rear.position.set(0, 6.6, -2.8);
  scene.add(rear);

  var trimGeo = new THREE.CylinderGeometry(0.07, 0.07, 12, 10);
  edgeL = new THREE.Mesh(trimGeo, goldTrim);
  edgeL.position.set(0, 6, 1.02);
  scene.add(edgeL);
  edgeR = new THREE.Mesh(trimGeo, goldTrim);
  edgeR.position.set(0, 6, 1.02);
  scene.add(edgeR);

}

/* ============ gold confetti ============ */
function buildConfetti(){
  var N = 1150;
  confDummy = new THREE.Object3D();
  var geo = new THREE.BoxGeometry(0.052, 0.135, 0.007);
  var mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.96, roughness: 0.2,
    emissive: 0x2c1700, emissiveIntensity: 0.26, envMapIntensity: 1.6,
    side: THREE.DoubleSide
  });
  confMesh = new THREE.InstancedMesh(geo, mat, N);
  confMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  confMesh.frustumCulled = false;
  confMesh.castShadow = false;
  confMesh.receiveShadow = false;
  scene.add(confMesh);

  for (var i = 0; i < N; i++){
    var c = {
      x: (Math.random() * 30 - 15),
      y: Math.random() * 22,
      z: (Math.random() * 3.0 - 2.2),
      vy: 0.45 + Math.random() * 1.55,
      vz: (Math.random() - 0.5) * 0.12,
      rx: Math.random() * 6.28,
      ry: Math.random() * 6.28,
      rz: Math.random() * 6.28,
      sx: (Math.random() - 0.5) * 4.2,
      sy: (Math.random() - 0.5) * 4.2,
      sz: (Math.random() - 0.5) * 3.0,
      s: 0.7 + Math.random() * 1.05,
      ph: Math.random() * 6.28,
      drift: 0.4 + Math.random() * 0.9
    };
    confetti.push(c);
    confMesh.setColorAt(i, GOLD_PALETTE[i % GOLD_PALETTE.length]);
    updateConfettiOne(i, c);
  }
  if (confMesh.instanceColor) confMesh.instanceColor.needsUpdate = true;
  confMesh.instanceMatrix.needsUpdate = true;
}

function updateConfettiOne(i, c){
  confDummy.position.set(c.x, c.y, c.z);
  confDummy.rotation.set(c.rx, c.ry, c.rz);
  confDummy.scale.set(c.s, c.s, c.s);
  confDummy.updateMatrix();
  confMesh.setMatrixAt(i, confDummy.matrix);
}

function updateConfetti(dt, t, speedK){
  if (!confMesh) return;
  var n = confetti.length;
  for (var i = 0; i < n; i++){
    var c = confetti[i];
    c.y -= c.vy * dt * speedK;
    c.x += Math.sin(t * c.drift + c.ph) * 0.10 * dt * 6.0;
    c.z += c.vz * dt;
    c.rx += c.sx * dt * speedK;
    c.ry += c.sy * dt * speedK;
    c.rz += c.sz * dt * speedK;
    if (c.z > 0.82) c.z = 0.82;
    if (c.z < -2.4) c.z = -2.4;
    if (c.x > 16) c.x = -16;
    if (c.x < -16) c.x = 16;
    if (c.y < 0.02){
      c.y = 16 + Math.random() * 8;
      c.x = Math.random() * 30 - 15;
      c.z = Math.random() * 3.0 - 2.2;
      c.vy = 0.45 + Math.random() * 1.55;
    }
    updateConfettiOne(i, c);
  }
  confMesh.instanceMatrix.needsUpdate = true;
}

function burstConfetti(level){
  if (!confMesh) return;
  var count = Math.floor(50 + clamp01(level) * 150);
  var n = confetti.length;
  for (var i = 0; i < Math.min(count, n); i++){
    var idx = (Math.random() * n) | 0;
    var c = confetti[idx];
    if (!c) continue;
    c.x = (Math.random() * 14 - 7);
    c.y = 11 + Math.random() * 6;
    c.z = Math.random() * 2.8 - 1.8;
    c.vy = 0.9 + Math.random() * 2.1;
    c.sx = (Math.random() - 0.5) * 8.0;
    c.sy = (Math.random() - 0.5) * 8.0;
    c.sz = (Math.random() - 0.5) * 6.0;
    updateConfettiOne(idx, c);
  }
  confMesh.instanceMatrix.needsUpdate = true;
}

/* ============ floating gold dust ============ */
function buildDust(){
  var N = 900;
  var pos = new Float32Array(N * 3);
  for (var i = 0; i < N; i++){
    pos[i*3] = Math.random() * 32 - 16;
    pos[i*3+1] = Math.random() * 13;
    pos[i*3+2] = Math.random() * 3.4 - 2.6;
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  var mat = new THREE.PointsMaterial({
    size: 0.045, map: glowTex, color: 0xffcf88, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, sizeAttenuation: true
  });
  dustGroup = new THREE.Points(geo, mat);
  dustGroup.frustumCulled = false;
  scene.add(dustGroup);
}

/* ============ char sparkles ============ */
function buildSparks(){
  sparkGeo = new THREE.BufferGeometry();
  var pos = new Float32Array(SPARK_N * 3);
  for (var i = 0; i < SPARK_N; i++){
    pos[i*3] = 0; pos[i*3+1] = -999; pos[i*3+2] = 0;
    sparks.push({ life: 0, vx: 0, vy: 0, vz: 0 });
  }
  sparkAttr = new THREE.BufferAttribute(pos, 3);
  sparkGeo.setAttribute("position", sparkAttr);
  var mat = new THREE.PointsMaterial({
    size: 0.085, map: glowTex, color: 0xffd68a, transparent: true, opacity: 1,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, sizeAttenuation: true
  });
  sparkPoints = new THREE.Points(sparkGeo, mat);
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);
}

function spawnSparks(pos, count){
  if (!pos) return;
  var arr = sparkAttr.array;
  var n = count || 20;
  for (var k = 0; k < n; k++){
    sparkCursor = (sparkCursor + 1) % SPARK_N;
    var s = sparks[sparkCursor];
    if (!s) continue;
    s.life = 0.45 + Math.random() * 0.85;
    s.vx = (Math.random() - 0.5) * 1.6;
    s.vy = 0.25 + Math.random() * 1.7;
    s.vz = (Math.random() - 0.5) * 1.1;
    var j = sparkCursor * 3;
    arr[j] = pos.x + (Math.random() - 0.5) * 0.7;
    arr[j+1] = pos.y + (Math.random() - 0.5) * 0.5;
    arr[j+2] = pos.z + 0.25 + Math.random() * 0.45;
  }
  sparkAttr.needsUpdate = true;
}

function updateSparks(dt){
  if (!sparkAttr) return;
  var arr = sparkAttr.array;
  for (var i = 0; i < SPARK_N; i++){
    var s = sparks[i];
    if (!s || s.life <= 0) continue;
    s.life -= dt;
    var j = i * 3;
    if (s.life <= 0){
      arr[j+1] = -999;
      continue;
    }
    arr[j] += s.vx * dt;
    arr[j+1] += s.vy * dt;
    arr[j+2] += s.vz * dt;
    s.vy -= 1.9 * dt;
    s.vx *= 0.985;
  }
  sparkAttr.needsUpdate = true;
}

/* ============ glyph capture -> 3D gold relief ============ */
function getGlyph(ch){
  if (glyphCache[ch]) return glyphCache[ch];
  if (!glyphCanvas){
    glyphCanvas = makeCanvas(GLYPH_SIZE, GLYPH_SIZE);
    glyphCtx = glyphCanvas.getContext("2d", { willReadFrequently: true });
  }
  var g = glyphCtx;
  g.clearRect(0, 0, GLYPH_SIZE, GLYPH_SIZE);
  g.font = "700 " + GLYPH_FONT + 'px "Times New Roman", Georgia, "Songti SC", "STSong", "SimSun", serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.fillText(ch, GLYPH_SIZE / 2, GLYPH_SIZE / 2);

  var img = g.getImageData(0, 0, GLYPH_SIZE, GLYPH_SIZE).data;
  var minX = GLYPH_SIZE, minY = GLYPH_SIZE, maxX = -1, maxY = -1;
  for (var y = 0; y < GLYPH_SIZE; y += 2){
    for (var x = 0; x < GLYPH_SIZE; x += 2){
      if (img[(y * GLYPH_SIZE + x) * 4 + 3] > 40){
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  var adv = g.measureText(ch).width / GLYPH_FONT;
  if (!isFinite(adv) || adv <= 0.05) adv = 0.62;
  if (adv > 1.25) adv = 1.25;

  var cells = [];
  if (maxX >= minX && maxY >= minY){
    var half = GLYPH_SIZE / 2;
    for (var yy = minY; yy <= maxY; yy += GLYPH_STEP){
      for (var xx = minX; xx <= maxX; xx += GLYPH_STEP){
        var a = img[(yy * GLYPH_SIZE + xx) * 4 + 3];
        if (a > 72){
          cells.push({
            x: (xx - half) / GLYPH_FONT,
            y: -(yy - half) / GLYPH_FONT,
            j: Math.random()
          });
        }
      }
    }
  }
  if (cells.length > 1700) cells.length = 1700;
  var data = { cells: cells, adv: adv, inkW: (maxX >= minX ? (maxX - minX + 1) / GLYPH_FONT : adv * 0.7) };
  glyphCache[ch] = data;
  return data;
}

function makeGlyphMesh(gd, em){
  var n = gd.cells.length;
  var mat = goldMatBase.clone();
  mat.emissiveIntensity = 0.2;
  var mesh = new THREE.InstancedMesh(cubeGeo, mat, n);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  var dummy = new THREE.Object3D();
  var cell = (GLYPH_STEP / GLYPH_FONT) * em;
  var depth = em * 0.17;
  for (var i = 0; i < n; i++){
    var c = gd.cells[i];
    dummy.position.set(c.x * em, c.y * em, depth * (0.40 + 0.30 * c.j));
    dummy.rotation.set(0, 0, (c.j - 0.5) * 0.05);
    dummy.scale.set(cell * (0.96 + 0.10 * c.j), cell * (0.96 + 0.10 * c.j), depth * (0.75 + 0.55 * c.j));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, GOLD_PALETTE[((c.j * 17) | 0) % GOLD_PALETTE.length]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.userData.mat = mat;
  return mesh;
}

function rowsFor(advs, em, maxW){
  var rows = [], cur = [], w = 0;
  var maxUnits = maxW / Math.max(0.2, em);
  var gap = 0.05;
  for (var i = 0; i < advs.length; i++){
    var a = advs[i];
    if (cur.length > 0 && (w + a + gap) > maxUnits){
      rows.push({ idx: cur, w: Math.max(0.1, w - gap) });
      cur = []; w = 0;
    }
    cur.push(i);
    w += a + gap;
  }
  if (cur.length) rows.push({ idx: cur, w: Math.max(0.1, w - gap) });
  return rows;
}

function charTimes(line, n){
  var out = [], i;
  var cs = line.chars;
  if (Array.isArray(cs) && cs.length){
    var rec0 = cs[0];
    var t0 = rec0 && Number(rec0.t);
    var rel = isFinite(t0) && t0 < line.t - 0.08;
    for (i = 0; i < n; i++){
      var j = cs.length === n ? i : Math.min(cs.length - 1, Math.floor(i * cs.length / n));
      var rec = cs[j];
      var ct = rec && Number(rec.t);
      out.push(isFinite(ct) ? (rel ? line.t + ct : ct) : null);
    }
  } else {
    var d = line.dur > 0 ? line.dur : 3.2;
    for (i = 0; i < n; i++){
      out.push(line.t + (n <= 1 ? 0 : d * 0.86 * i / (n - 1)));
    }
  }
  var prev = line.t;
  for (i = 0; i < n; i++){
    if (out[i] == null || !isFinite(out[i])) out[i] = prev;
    else prev = out[i];
  }
  return out;
}

function buildLine(line){
  var text = line.text == null ? "" : String(line.text);
  var chars = Array.from(text);
  var n = chars.length;
  if (!n) return null;

  var times = charTimes(line, n);
  var gs = [], advs = [], i;
  for (i = 0; i < n; i++){
    var ch = chars[i];
    var blank = (ch === " " || ch === "　" || ch === "\t" || ch === "\r" || ch === "\n");
    var gd = blank ? null : getGlyph(ch);
    gs.push(gd);
    advs.push(gd ? Math.max(0.3, gd.adv) : 0.42);
  }

  var em = 2.0, maxW = 12.8;
  var rows = rowsFor(advs, em, maxW);
  var totalH = (rows.length - 1) * 1.22 * em + em * 1.02;
  for (var pass = 0; pass < 2; pass++){
    if (totalH > 5.35 && em > 0.8){
      em = Math.max(0.8, em * Math.max(0.66, 5.35 / totalH));
      rows = rowsFor(advs, em, maxW);
      totalH = (rows.length - 1) * 1.22 * em + em * 1.02;
    }
  }
  if (!rows.length) return null;

  var group = new THREE.Group();
  group.position.set(0, TEXT_Y, 0.0);
  var entries = [];
  var gap = 0.05;
  var maxRowW = 0;
  for (var r = 0; r < rows.length; r++){
    if (rows[r].w > maxRowW) maxRowW = rows[r].w;
    var row = rows[r];
    var rowY = ((rows.length - 1) / 2 - r) * 1.22 * em;
    var pen = -row.w * em / 2;
    for (var q = 0; q < row.idx.length; q++){
      var idx = row.idx[q];
      var gd2 = gs[idx];
      var adv = advs[idx];
      var cx = pen + adv * em * 0.5;
      if (gd2 && gd2.cells && gd2.cells.length && chars[idx] && chars[idx].trim()){
        var mesh = makeGlyphMesh(gd2, em);
        mesh.position.set(cx, rowY, 0);
        group.add(mesh);

        var gm = new THREE.SpriteMaterial({
          map: glowTex, color: 0xffc66a, transparent: true, opacity: 0.04,
          blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
        });
        var glow = new THREE.Sprite(gm);
        glow.scale.set(em * 1.95, em * 1.95, 1);
        glow.position.set(cx, rowY, -0.55);
        group.add(glow);

        var sm = new THREE.SpriteMaterial({
          map: shaftTex, color: 0xffdd9a, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
        });
        var shaft = new THREE.Sprite(sm);
        shaft.scale.set(em * 0.55, em * 2.5, 1);
        shaft.position.set(cx, rowY + em * 0.95, -0.6);
        group.add(shaft);

        entries.push({
          mesh: mesh, mat: mesh.material, glow: glow, shaft: shaft,
          x: cx, y: rowY, t: times[idx], on: false, pop: 0, flash: 0
        });
      }
      pen += (adv + gap) * em;
    }
  }

  // suspension cables
  var cableGeo = new THREE.CylinderGeometry(0.014, 0.014, 3.4, 6);
  var cableY = em * 0.65 + 1.7;
  var span = Math.max(1.2, maxRowW * em * 0.32);
  for (var cIdx = 0; cIdx < 2; cIdx++){
    var cable = new THREE.Mesh(cableGeo, goldTrim);
    cable.position.set(cIdx === 0 ? -span : span, cableY, -0.22);
    group.add(cable);
  }
  var bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, span * 2 + 0.4, 8), goldTrim);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, em * 0.65 + 3.36, -0.22);
  group.add(bar);

  return { group: group, entries: entries, em: em };
}

function clearLine(){
  if (lineGroup){
    scene.remove(lineGroup);
    lineGroup.traverse(function(o){
      if (!o) return;
      if (o.isInstancedMesh && o.dispose) o.dispose();
      if (o.material && o.material !== goldTrim && o.material.dispose) o.material.dispose();
    });
  }
  lineGroup = null;
  lineChars = [];
}

function applyLine(idx){
  clearLine();
  displayedIdx = idx;
  var line = (idx >= 0 && S.lines[idx]) ? S.lines[idx] : null;
  if (line && line.text && String(line.text).replace(/\s/g, "").length){
    try {
      var built = buildLine(line);
      if (built){
        lineGroup = built.group;
        lineChars = built.entries;
        if (scene) scene.add(lineGroup);
      }
    } catch(e){ reportErr(e); }
  }
  lineDrop = 3.3;
}

/* ============ transitions ============ */
function startTransition(idx, force){
  if (!force && trans.active && idx === pendingIdx) return;
  if (!force && !trans.active && idx === pendingIdx && idx === displayedIdx) return;
  pendingIdx = idx;
  if (!glReady){
    trans.active = false;
    displayedIdx = idx;
    return;
  }
  trans.active = true;
  trans.phase = "closing";
  trans.t = 0;
  trans.fromOpen = openAmount;
}

function updateTransition(dt){
  if (!glReady) return;
  if (trans.active){
    trans.t += dt;
    if (trans.phase === "closing"){
      var k = Math.min(1, trans.t / 0.55);
      openAmount = trans.fromOpen * (1 - easeInOutCubic(k));
      if (k >= 1){
        openAmount = 0;
        applyLine(pendingIdx);
        camPush = 1.0;
        spotSwing = 1.25;
        trans.phase = "opening";
        trans.t = 0;
      }
    } else {
      var k2 = Math.min(1, trans.t / 1.05);
      openAmount = easeOutQuint(k2);
      lineDrop = 3.3 * (1 - easeOutCubic(k2));
      if (k2 >= 1){
        trans.active = false;
        openAmount = 1;
        lineDrop = 0;
      }
    }
  } else {
    if (!initGot){
      openAmount += (0.56 - openAmount) * Math.min(1, dt * 0.7);
    } else {
      openAmount += (1 - openAmount) * Math.min(1, dt * 2.4);
    }
    lineDrop *= Math.exp(-dt * 6.0);
    if (lineDrop < 0.002) lineDrop = 0;
  }
}

function updateCurtains(){
  if (!leftCurtain || !rightCurtain || !curtainUniforms) return;
  var s = 1 - 0.36 * openAmount;
  var mv = 7.0 * openAmount;
  leftCurtain.scale.x = s;
  leftCurtain.position.x = -(mv + 6.7 * s);
  rightCurtain.scale.x = s;
  rightCurtain.position.x = (mv + 6.7 * s);
  if (edgeL) edgeL.position.x = -mv;
  if (edgeR) edgeR.position.x = mv;
  curtainUniforms.uTime.value = sceneT;
  curtainUniforms.uOpen.value = openAmount;
  curtainUniforms.uShine.value = 0.55 + liveTreble * 0.8 + beatPulse * 0.65;
  curtainUniforms.uSpotX.value = spotFocus * 0.45;
}

/* ============ lyric animation ============ */
function updateLineAnim(dt){
  if (!lineGroup) return;
  var k = RM ? 0.35 : 1;
  lineGroup.position.y = TEXT_Y + lineDrop + Math.sin(sceneT * 0.9) * 0.03 * k;
  lineGroup.rotation.y = Math.sin(sceneT * 0.23) * 0.026 * k;
  lineGroup.rotation.z = Math.sin(sceneT * 0.17 + 0.7) * 0.006 * k;

  for (var i = 0; i < lineChars.length; i++){
    var e = lineChars[i];
    if (!e || !e.mesh) continue;
    var et = (e.t != null && isFinite(e.t)) ? e.t : 0;
    if (e.on && S.t < et - 0.25) e.on = false;
    if (!e.on && S.t >= et - 0.03){
      e.on = true;
      e.flash = 1;
      e.pop = 1;
      try {
        e.mesh.getWorldPosition(tmpV1);
        spawnSparks(tmpV1, 22);
      } catch(_){}
      spotFocusTarget = Math.max(-4.5, Math.min(4.5, e.x));
    }
    e.flash *= Math.exp(-dt * 4.2);
    e.pop *= Math.exp(-dt * 5.5);
    var targetInt = e.on ? (0.78 + e.flash * 1.7) : 0.16;
    if (e.mat){
      e.mat.emissiveIntensity += (targetInt - e.mat.emissiveIntensity) * Math.min(1, dt * 9);
    }
    var sc = 1 + e.pop * 0.08 + beatPulse * 0.012;
    e.mesh.scale.set(sc, sc, sc);
    if (e.glow && e.glow.material){
      var go = e.on ? (0.24 + e.flash * 0.52) : 0.03;
      e.glow.material.opacity += (go - e.glow.material.opacity) * Math.min(1, dt * 7);
    }
    if (e.shaft && e.shaft.material){
      var so = e.flash * 0.55;
      e.shaft.material.opacity += (so - e.shaft.material.opacity) * Math.min(1, dt * 7);
    }
  }
}

/* ============ lights / beams / camera ============ */
function updateSpotlights(dt, t){
  if (!keyLight || !spot2 || !spot3) return;
  var fx = spotFocus * 0.18;
  var sw = Math.sin(t * 9.0) * spotSwing * 0.8;
  keyLight.target.position.set(fx, 3.0, 0.15);
  spot2.target.position.set(fx - 1.3 + sw, 2.9, 0.0);
  spot3.target.position.set(fx + 1.3 - sw, 2.9, 0.0);
  keyLight.intensity = 950 * (0.85 + liveLevel * 0.25 + beatPulse * 0.45);
  spot2.intensity = 480 * (0.70 + liveBass * 0.55 + beatPulse * 0.30);
  spot3.intensity = 480 * (0.70 + liveMid * 0.55 + beatPulse * 0.30);
  if (fillLight) fillLight.intensity = 55 * (0.7 + liveLevel * 0.5);

  if (beamTgt.length === 3 && beamSrc.length === 3){
    beamTgt[0].set(fx - 1.2 + sw * 0.8, 2.9, 0.0);
    beamTgt[1].set(fx, 3.0, 0.15);
    beamTgt[2].set(fx + 1.2 - sw * 0.8, 2.9, 0.0);
    beamSrc[0].x = -6.6 + sw * 0.4;
    beamSrc[2].x = 6.6 - sw * 0.4;
    orientBeams();
  }
  for (var i = 0; i < beams.length; i++){
    if (beams[i] && beams[i].material && beams[i].material.uniforms){
      var base = i === 1 ? 0.075 : 0.055;
      beams[i].material.uniforms.uOpacity.value = base * (0.8 + liveLevel * 0.5 + beatPulse * 0.9);
    }
  }
}

function updateCamera(dt){
  if (!camera) return;
  var k = RM ? 0.3 : 1;
  var t = sceneT;
  var bob = Math.sin(t * 0.19 + 0.4) * 0.06 * k + Math.sin(t * 0.43) * 0.025 * k;
  var side = Math.sin(t * 0.13) * 0.42 * k + Math.sin(t * 0.37 + 1.2) * 0.10 * k;
  var z = baseDist - camPush * 0.85 + Math.sin(t * 0.11) * 0.08 * k + (window.__liziShake === false ? 0 : beatPulse * 0.03 * Math.sin(t * 37.0));
  camera.position.set(side, 2.05 + bob + openAmount * 0.30, z);
  camera.lookAt(spotFocus * 0.06, 3.15, 0.1);
  camera.updateProjectionMatrix();
}

/* ============ draw ============ */
function draw(dt, nowSec){
  if (!glReady || !renderer || !scene || !camera) return;
  beatPulse *= Math.exp(-dt * 2.9);
  spotSwing *= Math.exp(-dt * 1.7);
  spotFocus += (spotFocusTarget - spotFocus) * Math.min(1, dt * 3.0);
  spotFocusTarget *= Math.exp(-dt * 0.85);
  camPush *= Math.exp(-dt * 1.5);

  updateTransition(dt);
  updateCurtains();
  updateLineAnim(dt);
  updateSpotlights(dt, nowSec);
  updateConfetti(dt, nowSec, (S.playing ? 1 : 0.45) * (RM ? 0.55 : 1));

  if (dustGroup){
    dustGroup.rotation.y = Math.sin(nowSec * 0.06) * 0.12;
    dustGroup.position.y = Math.sin(nowSec * 0.21) * 0.16;
    if (dustGroup.material){
      dustGroup.material.opacity = 0.26 + liveTreble * 0.34 + beatPulse * 0.16;
    }
  }
  for (var i = 0; i < floorPools.length; i++){
    var pm = floorPools[i] && floorPools[i].material;
    if (pm) pm.opacity = 0.10 + liveBass * 0.05 + beatPulse * 0.075;
  }
  updateSparks(dt);
  updateCamera(dt);
  try { renderer.render(scene, camera); } catch(e){ reportErr(e); }
}

/* ============ hud ============ */
var hudAcc = 0;
function updateEmpty(){
  if (!emptyEl) return;
  emptyEl.className = (initGot && S.lines.length === 0) ? "on" : "";
}
function updateHUD(dt){
  hudAcc += dt;
  if (hudAcc < 0.1) return;
  hudAcc = 0;
  var t = (isFinite(S.t) && S.t > 0) ? S.t : 0;
  if (tcEl) tcEl.textContent = pad2(t / 60) + ":" + pad2(t % 60) + ":" + pad2((t % 1) * 24);
  updateEmpty();
}

/* ============ data ============ */
function normLines(arr){
  if (!Array.isArray(arr)) return [];
  var out = [];
  for (var i = 0; i < arr.length; i++){
    var l = arr[i];
    if (!l || typeof l !== "object") continue;
    var tt = Number(l.t);
    if (!isFinite(tt)) tt = 0;
    var dd = Number(l.dur);
    if (!isFinite(dd) || dd < 0) dd = 0;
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

function setAccent(a){
  var r = 0, g = 0, b = 0, ok = false;
  if (Array.isArray(a) && a.length >= 3){
    r = Number(a[0]); g = Number(a[1]); b = Number(a[2]);
    ok = isFinite(r) && isFinite(g) && isFinite(b);
  }
  if (ok){
    r = Math.max(0, Math.min(255, Math.round(r)));
    g = Math.max(0, Math.min(255, Math.round(g)));
    b = Math.max(0, Math.min(255, Math.round(b)));
  }
  if (!ok || (r === 0 && g === 0 && b === 0)){
    r = 186; g = 96; b = 60;
  }
  accent = { r: r, g: g, b: b };
  if (glReady && accentColor){
    try { accentColor.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); }
    catch(e){ accentColor.setHex(0xba603c); }
    updateSpotColors();
  }
}

/* ============ messages ============ */
window.addEventListener("message", function(ev){
  var d = ev.data;
  if (!d || d.__c100 !== 1) return;
  var p = d.payload || {};
  try {
    if (d.type === "init"){
      S.lines = normLines(p.lines);
      setAccent(p.accent);
      songName = "";
      if (p.song && typeof p.song === "object" && typeof p.song.name === "string"){
        songName = p.song.name;
      }
      if (wmEl) wmEl.textContent = "LIZI · " + (songName || "丝绒歌剧院");
      if (typeof p.playing === "boolean") S.playing = p.playing;
      else S.playing = true;
      initGot = true;
      var want = idxAt(S.t);
      S.idx = want;
      updateEmpty();
      if (glReady) startTransition(want, true);
      else displayedIdx = -2;
    } else if (d.type === "tick"){
      var t = Number(p.time);
      if (isFinite(t)) S.t = t;
      if (typeof p.playing === "boolean") S.playing = p.playing;
    } else if (d.type === "beat"){
      var lv = clamp01(p.level);
      beatPulse = Math.max(beatPulse, lv);
      if (glReady) burstConfetti(lv);
    } else if (d.type === "live"){
      liveBass = clamp01(p.bass);
      liveMid = clamp01(p.mid);
      liveTreble = clamp01(p.treble);
      liveLevel = clamp01(p.level);
      if (typeof p.playing === "boolean") S.playing = p.playing;
    }
  } catch(e){ reportErr(e); }
});

/* ============ input forwarding ============ */
var lastAct = 0;
function pingActivity(){
  var n = (window.performance && performance.now) ? performance.now() : Date.now();
  if (n - lastAct < 120) return;
  lastAct = n;
  try { parent.postMessage({ __c100:1, type:"activity" }, "*"); } catch(e){}
}
window.addEventListener("pointermove", pingActivity, { passive: true });
window.addEventListener("pointerdown", pingActivity, { passive: true });
window.addEventListener("touchstart", pingActivity, { passive: true });
window.addEventListener("wheel", pingActivity, { passive: true });
window.addEventListener("keydown", function(ev){
  try {
    parent.postMessage({ __c100:1, type:"key", payload:{ key: (ev && ev.key) || "Space" } }, "*");
  } catch(e){}
  pingActivity();
});

/* ============ resize ============ */
window.addEventListener("resize", function(){
  readSize();
  baseDist = calcDist();
  if (renderer){
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
  }
  if (camera){
    camera.aspect = W / Math.max(1, H);
    camera.updateProjectionMatrix();
  }
});

/* ============ main loop ============ */
var lastNow = performance.now();
var cleanFrames = 0;
function frame(now){
  var js0 = performance.now();
  try {
    var dt = (now - lastNow) / 1000;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.06) dt = 0.06;
    lastNow = now;
    sceneT += dt * (RM ? 0.6 : 1.0);

    var want = idxAt(S.t);
    if (want !== S.idx){
      S.idx = want;
      if (glReady) startTransition(want, false);
    }

    if (glReady && scene && camera) draw(dt, now / 1000);
    updateHUD(dt);
    S.frames++;
    cleanFrames++;
    if (cleanFrames > 20) S.err = "";
  } catch(e){
    cleanFrames = 0;
    reportErr(e);
  }
  S.js = performance.now() - js0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* heavy boot after ready has gone out */
setTimeout(bootGL, 60);
})();

