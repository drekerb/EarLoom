

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '童核',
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
  var post = function (m) { try { parent.postMessage(m, '*'); } catch (e) {} };

  var S = {
    lines: [], idx: -1, t: 0, playing: true, duration: 0,
    accent: [255, 120, 90], song: null, frames: 0, js: 0,
    beat: 0, beatAt: -1e9, live: { bpm: 0, level: 0, bass: 0, mid: 0, treble: 0 },
    rm: false, err: '', gl: false,
    /* 手写抖动开关：默认开；window.__S.hand = false 可关（下一次换行生效） */
    hand: true
  };
  window.__S = S;

  var readySent = false;
  function sendReady() {
    if (readySent) return;
    readySent = true;
    post({ __c100: 1, type: 'ready' });
  }

  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  S.rm = !!(mq && mq.matches);
  if (mq) {
    var onMq = function (e) { S.rm = e.matches; };
    if (mq.addEventListener) mq.addEventListener('change', onMq);
    else if (mq.addListener) mq.addListener(onMq);
  }

  var cv = document.getElementById('art');
  var cx = cv.getContext('2d');
  var dcv = document.getElementById('dyn');
  var dx2 = dcv.getContext('2d');
  var paper = document.getElementById('paper');
  var W = 0, H = 0, DPR = 1;

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, Math.round(paper.clientWidth || window.innerWidth));
    H = Math.max(1, Math.round(paper.clientHeight || window.innerHeight));
    [cv, dcv].forEach(function (el) {
      el.width = Math.round(W * DPR);
      el.height = Math.round(H * DPR);
    });
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    dx2.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (typeof onResize === 'function') onResize();
  }
  var onResize = null;

  /* ---------- paper grain (generated once, no external assets) ---------- */
  var NOISE = null;
  (function grain() {
    try {
      var n = document.createElement('canvas');
      n.width = n.height = 180;
      var g = n.getContext('2d');
      var img = g.createImageData(180, 180);
      var d = img.data;
      for (var i = 0; i < d.length; i += 4) {
        var v = 120 + (Math.random() * 110 - 55);
        d[i] = v; d[i + 1] = v * .95; d[i + 2] = v * .86;
        d[i + 3] = Math.random() < .5 ? 0 : 18 + Math.random() * 46;
      }
      g.putImageData(img, 0, 0);
      NOISE = n;
    } catch (e) {}
  })();

  /* ---------- chrome: accent, title, polaroid ---------- */
  function rgb2css(c) { return c[0] + ',' + c[1] + ',' + c[2]; }

  function paintChrome() {
    var a = S.accent;
    document.documentElement.style.setProperty('--accent', rgb2css(a));
    var song = S.song || {};
    var t = song.name || '';
    /* 播放器有时把 artists 当字符串发（"A / B"），有时当数组发 —— 两种都要接住 */
    var ar = (Array.isArray(song.artists) ? song.artists : (song.artists ? [song.artists] : []))
      .filter(Boolean).join(' / ');
    var b = document.querySelector('#masthead .song b');
    if (b) b.textContent = t ? t + (ar ? ' — ' + ar : '') : '';
    document.getElementById('masthead').style.display = t ? 'flex' : 'none';
    var snap = document.getElementById('snap');
    var img = document.getElementById('cover');
    if (song.cover && /^https?:|^data:|^blob:/.test(song.cover)) {
      img.onerror = function () { snap.style.display = 'none'; };
      img.src = song.cover;
      document.querySelector('#snap .cap').textContent = t ? t.slice(0, 22) : '';
      snap.style.display = 'block';
    } else {
      snap.style.display = 'none';
    }
  }

  /* ================= crayon kit ================= */
  var seedA = 7;
  function rnd() { seedA = (seedA * 1664525 + 1013904223) >>> 0; return seedA / 4294967296; }
  function R(a, b) { return a + rnd() * (b - a); }

  function rgb2hsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    var h = 0, s = 0, l = (mx + mn) / 2;
    if (d) {
      s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s * 100, l * 100];
  }
  function hsl(h, s, l, a) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(100, s)); l = Math.max(0, Math.min(100, l));
    return a === undefined ? 'hsl(' + h.toFixed(0) + ' ' + s.toFixed(0) + '% ' + l.toFixed(0) + '%)'
      : 'hsla(' + h.toFixed(0) + ' ' + s.toFixed(0) + '% ' + l.toFixed(0) + '% / ' + a + ')';
  }

  var PAL = {};
  function buildPalette() {
    var a = rgb2hsl(S.accent);
    var h = a[0];
    PAL.ink = '#4b4039';
    PAL.pencil = 'rgba(78,66,58,';
    PAL.acc = S.accent;
    PAL.accC = 'rgb(' + S.accent.join(',') + ')';
    PAL.deep = hsl(h, Math.min(88, a[1] * .95 + 16), 44);
    PAL.soft = hsl(h, Math.min(92, a[1] * .9 + 20), 68);
    PAL.butter = hsl(h + 34, 78, 66);
    PAL.grass = hsl(h + 108, 52, 52);
    PAL.sky = hsl(h + 186, 46, 68);
    PAL.plum = hsl(h + 300, 34, 56);
  }

  function wax(pts, col, w, a) {
    if (!pts.length) return;
    cx.beginPath();
    cx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) cx.lineTo(pts[i][0], pts[i][1]);
    cx.strokeStyle = col;
    cx.lineWidth = w;
    cx.globalAlpha = a;
    cx.lineCap = 'round';
    cx.lineJoin = 'round';
    cx.stroke();
    cx.globalAlpha = 1;
  }

  function wob(x1, y1, x2, y2, amp) {
    var dx = x2 - x1, dy = y2 - y1, L = Math.sqrt(dx * dx + dy * dy) || 1;
    var n = Math.max(2, Math.min(26, Math.round(L / 26)));
    var pts = [], nx = -dy / L, ny = dx / L;
    for (var i = 0; i <= n; i++) {
      var u = i / n;
      var bend = Math.sin(u * Math.PI) * R(-amp, amp) + Math.sin(u * 9.1 + 1.7) * amp * .3;
      pts.push([x1 + dx * u + nx * bend, y1 + dy * u + ny * bend]);
    }
    return pts;
  }

  function crayonLine(x1, y1, x2, y2, col, w, a, amp, passes) {
    passes = passes || 2;
    for (var p = 0; p < passes; p++) {
      var o = p ? R(-.8, .8) : 0;
      wax(wob(x1 + o, y1 + o, x2 + o, y2 + o, amp === undefined ? 1.6 : amp), col, w * R(.82, 1.16), a / passes * 1.35);
    }
  }

  function crayonPoly(pts, col, w, a, amp, close) {
    amp = amp === undefined ? 2.2 : amp;
    for (var i = 0; i < pts.length - 1; i++) {
      crayonLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], col, w, a, amp, 2);
    }
    if (close) crayonLine(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], col, w, a, amp, 2);
  }

  function scribbleFill(x0, y0, x1, y1, col, gap, w, a, ang, shape) {
    cx.save();
    cx.beginPath();
    if (shape) shape(cx);
    else cx.rect(x0, y0, x1 - x0, y1 - y0);
    cx.clip();
    var diag = Math.sqrt(Math.pow(x1 - x0, 2) + Math.pow(y1 - y0, 2));
    var cxm = (x0 + x1) / 2, cym = (y0 + y1) / 2;
    var ca = Math.cos(ang === undefined ? -0.62 : ang), sa = Math.sin(ang === undefined ? -0.62 : ang);
    var steps = Math.ceil(diag / Math.max(4, gap));
    for (var i = -steps; i <= steps; i++) {
      var o = i * gap + R(-gap * .35, gap * .35);
      var px = cxm + ca * o, py = cym + sa * o;
      var len = diag * .8;
      wax(wob(px - sa * -len, py - ca * -len, px + sa * -len, py + ca * -len, R(.6, 2.4)),
        col, w * R(.7, 1.15), a * R(.5, 1));
    }
    cx.restore();
  }

  function crayonCircle(cxx, cyy, r, col, w, a, amp, rot0) {
    var n = Math.max(12, Math.round(r * .8));
    var pts = [];
    for (var i = 0; i <= n; i++) {
      var th = i / n * Math.PI * 2;
      var rr = r + Math.sin(th * 3 + (rot0 || 0)) * (amp === undefined ? 1.8 : amp) + R(-.7, .7);
      pts.push([cxx + Math.cos(th) * rr, cyy + Math.sin(th) * rr * .97]);
    }
    wax(pts, col, w, a);
  }

  function heartPath(cxx, cyy, s, rot) {
    cx.beginPath();
    var pts = [];
    for (var i = 0; i <= 40; i++) {
      var t = i / 40 * Math.PI * 2;
      var x = 16 * Math.pow(Math.sin(t), 3);
      var y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      var rr = rot || 0;
      var xx = (x * Math.cos(rr) - y * Math.sin(rr)) * s / 16;
      var yy = (x * Math.sin(rr) + y * Math.cos(rr)) * s / 16;
      pts.push([cxx + xx, cyy + yy]);
    }
    for (var j = 0; j < pts.length; j++) {
      if (j) cx.lineTo(pts[j][0], pts[j][1]); else cx.moveTo(pts[j][0], pts[j][1]);
    }
  }

  /* ================= the drawing ================= */
  var ART = null;

  function drawArt() {
    if (!W || !H) return;
    buildPalette();
    seedA = 20261101;
    cx.clearRect(0, 0, W, H);
    cx.lineCap = 'round';
    cx.lineJoin = 'round';

    var k = Math.min(W, H);
    var land = W / H > 1.12;
    var hz = H * (land ? .505 : .372);
    var houseW = Math.min(k * .225, W * .34);
    var houseH = houseW * .60;
    var over = houseW * .09;
    var roofH = houseW * .52;
    var hx = Math.max(W * .085, k * .10);
    var baseY = hz;
    var topY = hz - houseH;
    var apexY = topY - roofH;
    var midX = hx + houseW / 2;

    var sunX = W * (land ? .665 : .70), sunY = H * (land ? .255 : .20);
    var sunR = k * (land ? .078 : .082);

    ART = {
      k: k, hz: hz, land: land,
      sun: { x: sunX, y: sunY, r: sunR },
      house: { x: hx, w: houseW, h: houseH, top: topY, apex: apexY, mid: midX, over: over },
      chim: { x: hx + houseW * .76, y: 0 },
      t: 0
    };

    /* ---- sky: a few long crayon streaks ---- */
    cx.save();
    cx.beginPath(); cx.rect(0, 0, W, hz - 2); cx.clip();
    var skyN = Math.round(W / 90);
    for (var i = 0; i < skyN; i++) {
      var yy = R(-H * .05, hz);
      crayonLine(R(-W * .1, W * .2), yy, R(W * .55, W * 1.12), yy + R(-10, 10),
        PAL.sky, k * .014, .085, 2.6, 1);
    }
    cx.restore();

    /* ---- clouds ---- */
    function cloud(cx0, cy0, s, alpha) {
      var puffs = [[0, 0, .62], [.48, -.20, .50], [.95, .02, .42], [.42, .16, .44]];
      for (var p = 0; p < puffs.length; p++) {
        var c = puffs[p];
        crayonCircle(cx0 + c[0] * s, cy0 + c[1] * s, s * c[2] * .62, PAL.pencil + (alpha * .85) + ')', k * .006, 1, 2.4, p);
      }
      cx.save();
      cx.beginPath();
      cx.ellipse(cx0 + s * .45, cy0 + s * .02, s * .95, s * .42, 0, 0, Math.PI * 2);
      cx.clip();
      scribbleFill(cx0 - s, cy0 - s * .5, cx0 + s * 1.6, cy0 + s * .6, '#fffdf4', k * .02, k * .012, .5, -.2);
      cx.restore();
    }
    cloud(W * (land ? .36 : .26), H * (land ? .118 : .105), k * .075, .34);
    cloud(W * (land ? .86 : .60), H * (land ? .20 : .075), k * .058, .28);

    /* ---- sun: circle + face (rays live in the breath layer) ---- */
    cx.save();
    cx.beginPath(); cx.arc(sunX, sunY, sunR * .97, 0, Math.PI * 2); cx.clip();
    scribbleFill(sunX - sunR, sunY - sunR, sunX + sunR, sunY + sunR, PAL.butter, k * .016, k * .011, .30, -.9);
    scribbleFill(sunX - sunR, sunY - sunR, sunX + sunR, sunY + sunR, PAL.accC, k * .022, k * .010, .18, -.3);
    cx.restore();
    crayonCircle(sunX, sunY, sunR, PAL.accC, k * .008, .80, 2.2, .4);

    /* eyes + smile */
    cx.fillStyle = PAL.ink;
    cx.globalAlpha = .82;
    cx.beginPath(); cx.arc(sunX - sunR * .30, sunY - sunR * .13, sunR * .072, 0, 7); cx.fill();
    cx.beginPath(); cx.arc(sunX + sunR * .30, sunY - sunR * .13, sunR * .072, 0, 7); cx.fill();
    cx.globalAlpha = 1;
    cx.beginPath();
    cx.arc(sunX, sunY + sunR * .04, sunR * .40, .18 * Math.PI, .82 * Math.PI);
    cx.strokeStyle = PAL.ink; cx.globalAlpha = .76; cx.lineWidth = k * .0068; cx.stroke();
    cx.globalAlpha = 1;

    /* ---- horizon ---- */
    crayonLine(0, hz, W, hz + R(-1, 1), PAL.pencil + '.30)', k * .0045, 1, 1.6, 2);

    /* ---- house ---- */
    cx.save();
    cx.beginPath(); cx.rect(hx, topY, houseW, houseH); cx.clip();
    scribbleFill(hx, topY, hx + houseW, baseY, PAL.butter, k * .015, k * .010, .40, -.55);
    cx.restore();
    crayonPoly([[hx, topY], [hx + houseW, topY], [hx + houseW, baseY], [hx, baseY]],
      PAL.pencil + '.72)', k * .0075, 1, 1.8, true);

    /* roof */
    cx.save();
    cx.beginPath();
    cx.moveTo(hx - over, topY + 2); cx.lineTo(midX, apexY); cx.lineTo(hx + houseW + over, topY + 2);
    cx.closePath(); cx.clip();
    scribbleFill(hx - over, apexY, hx + houseW + over, topY + 2, PAL.deep, k * .012, k * .009, .46, -.85);
    scribbleFill(hx - over, apexY, hx + houseW + over, topY + 2, PAL.accC, k * .018, k * .008, .26, -.35);
    cx.restore();
    crayonPoly([[hx - over, topY + 2], [midX, apexY], [hx + houseW + over, topY + 2]],
      PAL.pencil + '.80)', k * .0075, 1, 2.2, true);

    /* chimney */
    var cw = houseW * .13, chx = hx + houseW * .76;
    var ratio = Math.abs(chx - midX) / (houseW / 2 + over);
    var roofY = topY - roofH * (1 - Math.min(1, ratio));
    var chTop = roofY - houseH * .52, chBot = roofY + houseH * .1;
    cx.save();
    cx.beginPath(); cx.rect(chx - cw / 2, chTop, cw, chBot - chTop); cx.clip();
    scribbleFill(chx - cw / 2, chTop, chx + cw / 2, chBot, PAL.deep, k * .012, k * .008, .45, -1.1);
    cx.restore();
    crayonPoly([[chx - cw / 2, chTop], [chx + cw / 2, chTop], [chx + cw / 2, chBot], [chx - cw / 2, chBot]],
      PAL.pencil + '.7)', k * .0065, 1, 1.4, false);
    ART.chim = { x: chx, y: chTop, w: cw };

    /* door */
    var dw = houseW * .21, dh = houseH * .55;
    var dx = hx + houseW * .46, dy = baseY - dh;
    cx.save();
    cx.beginPath(); cx.rect(dx, dy, dw, dh); cx.clip();
    scribbleFill(dx, dy, dx + dw, dy + dh, PAL.soft, k * .012, k * .009, .5, -.95);
    cx.restore();
    crayonPoly([[dx, dy], [dx + dw, dy], [dx + dw, dy + dh], [dx, dy + dh]],
      PAL.pencil + '.78)', k * .007, 1, 1.2, false);
    cx.beginPath();
    cx.arc(dx + dw * .78, dy + dh * .56, Math.max(1.6, k * .0055), 0, 7);
    cx.fillStyle = PAL.pencil + '.75)'; cx.fill();

    /* windows */
    function win(wx, wy, ws) {
      cx.save();
      cx.beginPath(); cx.rect(wx, wy, ws, ws); cx.clip();
      scribbleFill(wx, wy, wx + ws, wy + ws, '#fffaea', k * .012, k * .008, .55, -.7);
      cx.restore();
      crayonPoly([[wx, wy], [wx + ws, wy], [wx + ws, wy + ws], [wx, wy + ws]],
        PAL.pencil + '.78)', k * .0065, 1, 1.1, true);
      crayonLine(wx + ws / 2, wy, wx + ws / 2, wy + ws, PAL.pencil + '.6)', k * .0045, 1, .6, 1);
      crayonLine(wx, wy + ws / 2, wx + ws, wy + ws / 2, PAL.pencil + '.6)', k * .0045, 1, .6, 1);
    }
    win(hx + houseW * .10, topY + houseH * .20, houseW * .185);
    win(hx + houseW * .72, topY + houseH * .20, houseW * .185);

    /* little crayon label on the house */
    cx.save();
    cx.translate(midX, topY + houseH * .30);
    cx.rotate(-.05);
    cx.font = '600 ' + Math.round(houseW * .15) + 'px KaiTi, STKaiti, "Kaiti SC", serif';
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillStyle = PAL.pencil + '.42)';
    cx.fillText('家', 0, 0);
    cx.restore();

    /* ---- a faded little rainbow ---- */
    (function rainbow() {
      var rx = W * (land ? .80 : .78), ry = baseY + 1;
      var r0 = k * (land ? .052 : .046), bw = k * .0115;
      var cols = [PAL.accC, PAL.butter, PAL.grass];
      for (var bi = 0; bi < 3; bi++) {
        var pts = [];
        for (var p = 0; p <= 22; p++) {
          var th = Math.PI + p / 22 * Math.PI;
          var rr = r0 + bi * bw + R(-1.1, 1.1);
          pts.push([rx + Math.cos(th) * rr, ry + Math.sin(th) * rr]);
        }
        wax(pts, cols[bi], bw * .62, .34);
      }
    })();

    /* ---- tree ---- */
    var tx = hx + houseW + over + k * .035, ty = baseY;
    var th = houseH * .95, crown = k * .058;
    crayonLine(tx, ty, tx + R(-3, 3), ty - th, PAL.pencil + '.65)', k * .007, 1, 1.2, 2);
    crayonLine(tx - k * .008, ty - th * .45, tx - k * .045, ty - th * .72, PAL.pencil + '.55)', k * .0055, 1, 1, 1);
    cx.save();
    cx.beginPath();
    cx.ellipse(tx, ty - th - crown * .35, crown * 1.12, crown, 0, 0, Math.PI * 2);
    cx.clip();
    scribbleFill(tx - crown * 1.2, ty - th - crown * 1.5, tx + crown * 1.2, ty - th + crown * .7,
      PAL.grass, k * .012, k * .009, .34, .7);
    cx.restore();
    crayonCircle(tx, ty - th - crown * .35, crown, PAL.grass, k * .007, .55, 3.2, 1.1);

    /* ---- road ---- */
    function qp(p0, p1, p2, n) {
      var out = [];
      for (var i = 0; i <= n; i++) {
        var u = i / n, v = 1 - u;
        out.push([v * v * p0[0] + 2 * v * u * p1[0] + u * u * p2[0],
        v * v * p0[1] + 2 * v * u * p1[1] + u * u * p2[1]]);
      }
      return out;
    }
    var roadPts = qp([dx + dw / 2, baseY + 1], [W * .46, hz + H * .012], [W * .87, hz + H * .075], 26);
    function offsetPath(pts, d0, d1) {
      var out = [], n = pts.length;
      for (var i = 0; i < n; i++) {
        var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        var dxv = b[0] - a[0], dyv = b[1] - a[1], L = Math.sqrt(dxv * dxv + dyv * dyv) || 1;
        var d = d0 + (d1 - d0) * (i / (n - 1));
        out.push([pts[i][0] - dyv / L * d, pts[i][1] + dxv / L * d]);
      }
      return out;
    }
    function strokePath(pts, col, w, a) {
      for (var i = 0; i < pts.length - 1; i++) {
        crayonLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], col, w, a, .9, 1);
      }
    }
    var half = k * .012;
    strokePath(offsetPath(roadPts, half, half * 2.6), PAL.pencil + '.42)', k * .005, 1.1);
    strokePath(offsetPath(roadPts, -half, -half * 2.6), PAL.pencil + '.42)', k * .005, 1.1);
    for (var i = 2; i < roadPts.length - 1; i += 3) {
      var q = roadPts[i];
      var d1 = half * (.8 + i / roadPts.length * 1.7), d2 = half * (.8 + i / roadPts.length * 1.7);
      crayonLine(q[0] - d1 * .7, q[1] - d1 * .7, q[0] + d1 * .7, q[1] + d1 * .7, PAL.pencil + '.26)', k * .004, .9, .5, 1);
    }

    /* ---- the kid, walking away ---- */
    var ku = .70, ki = Math.round(ku * (roadPts.length - 1));
    var kx = roadPts[ki][0], ky = roadPts[ki][1];
    var fh = Math.min(k * .085, H * .075);
    var hd = fh * .16, feety = ky + fh * .02;
    var bodTop = feety - fh * .80, bodBot = feety - fh * .34;
    var shoulder = feety - fh * .70;
    cx.globalAlpha = .34;
    cx.beginPath();
    cx.ellipse(kx, feety + 2, fh * .16, fh * .035, 0, 0, Math.PI * 2);
    cx.fillStyle = PAL.pencil + '.5)'; cx.fill();
    cx.globalAlpha = 1;
    /* legs mid-stride */
    crayonLine(kx - fh * .015, bodBot, kx - fh * .085, feety, PAL.pencil + '.82)', Math.max(1.5, fh * .055), 1, .8, 2);
    crayonLine(kx + fh * .015, bodBot, kx + fh * .085, feety - fh * .01, PAL.pencil + '.82)', Math.max(1.5, fh * .055), 1, .8, 2);
    /* body */
    crayonLine(kx, bodTop, kx, bodBot, PAL.pencil + '.85)', Math.max(1.7, fh * .075), 1, .9, 2);
    /* arms */
    crayonLine(kx - fh * .01, shoulder, kx - fh * .10, shoulder + fh * .14, PAL.pencil + '.75)', Math.max(1.3, fh * .045), 1, .7, 2);
    crayonLine(kx + fh * .01, shoulder, kx + fh * .10, shoulder + fh * .13, PAL.pencil + '.75)', Math.max(1.3, fh * .045), 1, .7, 2);
    /* backpack */
    var bw = fh * .21, bh = fh * .24;
    cx.save();
    cx.beginPath();
    cx.roundRect ? cx.roundRect(kx - bw / 2, shoulder - fh * .02, bw, bh, 2)
      : cx.rect(kx - bw / 2, shoulder - fh * .02, bw, bh);
    cx.clip();
    scribbleFill(kx - bw, shoulder - fh * .06, kx + bw, shoulder + bh, PAL.deep, k * .01, k * .007, .5, .9);
    cx.restore();
    crayonPoly([[kx - bw / 2, shoulder - fh * .02], [kx + bw / 2, shoulder - fh * .02],
    [kx + bw / 2, shoulder + bh - fh * .02], [kx - bw / 2, shoulder + bh - fh * .02]],
      PAL.pencil + '.7)', Math.max(1.1, fh * .032), 1, .7, false);
    /* head + hair (seen from behind) */
    var headY = bodTop - hd * .82;
    cx.beginPath();
    cx.arc(kx, headY, hd, 0, Math.PI * 2);
    cx.fillStyle = hsl(rgb2hsl(S.accent)[0] + 18, 20, 36);
    cx.globalAlpha = .88; cx.fill(); cx.globalAlpha = 1;
    crayonCircle(kx, headY, hd, PAL.pencil + '.82)', Math.max(1.1, fh * .034), 1, 1.1, 2);
    for (var hh = 0; hh < 4; hh++) {
      crayonLine(kx - hd * .72 + hh * hd * .42, headY - hd * .72,
        kx - hd * .86 + hh * hd * .44, headY - hd * .15, hsl(rgb2hsl(S.accent)[0] + 18, 14, 62), Math.max(1, fh * .020), .5, .6, 1);
    }

    /* ---- grass + flowers ---- */
    for (var gx = k * .02; gx < W; gx += k * R(.035, .07)) {
      if (gx > hx - k * .02 && gx < hx + houseW + k * .02) continue;
      var gh = k * R(.008, .022);
      crayonLine(gx, hz + R(0, 2), gx - gh * .5, hz - gh, PAL.grass, k * .0035, .5, .6, 1);
      crayonLine(gx + k * .004, hz + R(0, 2), gx + gh * .7, hz - gh * .8, PAL.grass, k * .0035, .48, .6, 1);
    }
    for (var fi = 0; fi < 4; fi++) {
      var fx = W * R(.13, .93), fy = hz + R(-.02, .012) * H;
      var fr = k * R(.006, .01);
      crayonLine(fx, fy + fr * 3, fx + R(-2, 2), fy, PAL.grass, k * .003, .6, .4, 1);
      for (var pe = 0; pe < 5; pe++) {
        var pa = pe / 5 * Math.PI * 2 + .4;
        crayonCircle(fx + Math.cos(pa) * fr, fy + Math.sin(pa) * fr, fr * .62,
          fi % 2 ? PAL.accC : PAL.plum, k * .003, .55, .5, pe);
      }
      cx.beginPath(); cx.arc(fx, fy, fr * .42, 0, 7); cx.fillStyle = PAL.butter; cx.globalAlpha = .9; cx.fill(); cx.globalAlpha = 1;
    }

    /* ---- hearts + sparks ---- */
    for (var hi = 0; hi < 3; hi++) {
      var hpx = hx - k * R(.01, .05) + hi * k * .018, hpy = topY - roofH * R(.15, .7);
      heartPath(hpx, hpy, k * R(.008, .015), R(-.3, .3));
      cx.strokeStyle = PAL.accC; cx.globalAlpha = .55; cx.lineWidth = k * .004; cx.stroke(); cx.globalAlpha = 1;
    }
    for (var si = 0; si < 3; si++) {
      var sx2 = W * R(.25, .55), sy2 = H * R(.06, .18), ss = k * R(.006, .011);
      crayonLine(sx2 - ss, sy2, sx2 + ss, sy2, PAL.accC, k * .0035, .45, .4, 1);
      crayonLine(sx2, sy2 - ss, sx2, sy2 + ss, PAL.accC, k * .0035, .45, .4, 1);
    }

    /* ---- paper tooth: one baked grain pass over everything ---- */
    if (NOISE) {
      try {
        var pat = cx.createPattern(NOISE, 'repeat');
        if (pat) {
          cx.globalAlpha = .82;
          cx.fillStyle = pat;
          cx.fillRect(0, 0, W, H);
          cx.globalAlpha = 1;
        }
      } catch (e) { }
    }
  }

  resize();
  window.addEventListener('resize', function () { resize(); });

  function applyInit(p) {
    S.duration = p.duration || 0;
    S.song = p.song || null;
    if (p.accent && p.accent.length >= 3) S.accent = [p.accent[0] | 0, p.accent[1] | 0, p.accent[2] | 0];
    S.lines = Array.isArray(p.lines) ? p.lines.filter(function (l) {
      return l && typeof l.text === 'string' && l.text.length;
    }) : [];
    S.idx = -1;
    S.playing = p.playing === undefined ? true : !!p.playing;
    S.t = 0;
    paintChrome();
    buildLines();
    updateLyrics(true);
  }

  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.__c100 !== 1) return;
    var p = d.payload || {};
    if (d.type === 'init') { applyInit(p); sendReady(); return; }
    if (d.type === 'tick') {
      if (typeof p.time === 'number' && isFinite(p.time)) S.t = p.time;
      S.playing = p.playing === undefined ? S.playing : !!p.playing;
      return;
    }
    if (d.type === 'beat') {
      S.beat = Math.max(0, Math.min(1, +p.level || 0));
      S.beatAt = performance.now();
      return;
    }
    if (d.type === 'live') {
      var L = S.live;
      L.bpm = +p.bpm || 0;
      L.level = +p.level || 0;
      L.bass = +p.bass || 0;
      L.mid = +p.mid || 0;
      L.treble = +p.treble || 0;
      if (p.playing !== undefined) S.playing = !!p.playing;
    }
  });

  /* ================= lyric sheet ================= */
  var LY = {
    prev: document.querySelector('#lyrics .prev'),
    cur: document.querySelector('#lyrics .cur'),
    next: document.querySelector('#lyrics .next'),
    tx: document.querySelector('#lyrics .cur .tx'),
    u: document.querySelector('#lyrics .cur .u'),
    spans: [], on: 0, key: null
  };
  var emptyEl = document.getElementById('empty');
  var lyricsEl = document.getElementById('lyrics');

  function buildLines() {
    var src = S.lines, out = [];
    for (var i = 0; i < src.length; i++) {
      var l = src[i];
      var text = String(l.text || '').replace(/\r/g, '');
      if (!text.trim()) continue;
      var g = Array.from(text);
      var t0 = +l.t;
      if (!isFinite(t0)) t0 = 0;
      var dur = +l.dur;
      if (!(dur > 0)) dur = Math.max(1.6, Math.min(9, g.length * 0.24));
      var times = new Array(g.length);
      var j, tt;
      if (Array.isArray(l.chars) && l.chars.length) {
        var cl = l.chars.length;
        for (j = 0; j < g.length; j++) {
          var src2 = l.chars[Math.min(cl - 1, Math.floor(j * cl / g.length))];
          tt = src2 ? +src2.t : NaN;
          if (!isFinite(tt)) tt = t0 + (j / g.length) * dur * 0.95;
          times[j] = tt;
        }
      } else {
        for (j = 0; j < g.length; j++) times[j] = t0 + (j / g.length) * dur * 0.95;
      }
      for (j = 1; j < times.length; j++) if (times[j] < times[j - 1]) times[j] = times[j - 1];
      out.push({ t: t0, dur: dur, text: text, g: g, times: times });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    S.lines = out;
    var has = out.length > 0;
    emptyEl.style.display = has ? 'none' : 'flex';
    lyricsEl.style.display = has ? 'flex' : 'none';
    LY.key = null;
    LY.on = 0;
    LY.spans = [];
    LY.tx.textContent = '';
    LY.prev.textContent = '';
    LY.next.textContent = '';
    S.idx = -1;
    if (!has) {
      LY.u.style.transform = 'scaleX(0)';
    }
  }

  function findIdx(t) {
    var a = S.lines, lo = 0, hi = a.length - 1, r = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (a[m].t <= t + 0.001) { r = m; lo = m + 1; } else hi = m - 1;
    }
    return r;
  }

  function fitLine() {
    var el = LY.cur;
    el.style.fontSize = '';
    var base = parseFloat(getComputedStyle(el).fontSize) || 30;
    var budget = H * 0.30;
    var k = 1, guard = 0;
    while (guard++ < 14 && k > 0.40 && (el.offsetHeight > budget || el.scrollWidth > el.clientWidth + 1)) {
      k -= 0.07;
      el.style.fontSize = Math.max(11, base * k).toFixed(1) + 'px';
    }
    return k;
  }

  function renderWindow(idx) {
    var line = S.lines[idx];
    LY.prev.textContent = idx > 0 ? S.lines[idx - 1].text : '';
    LY.next.textContent = S.lines[idx + 1] ? S.lines[idx + 1].text : '';

    LY.tx.textContent = '';
    LY.spans = [];
    LY.on = 0;

    if (!line) {
      LY.cur.style.fontSize = '';
      LY.cur.classList.remove('anim');
      LY.u.style.transform = 'scaleX(0)';
      return;
    }

    var frag = document.createDocumentFragment();
    var n = line.g.length;
    LY.cur.classList.toggle('anim', !S.rm && n < 90);
    for (var i = 0; i < n; i++) {
      var s = document.createElement('span');
      s.className = 'c';
      s.textContent = line.g[i];
      if (!S.rm) s.style.transitionDelay = (i % 5) * 0.026 + 's';
      if (S.hand) {
        /* 手写抖动的种子只取「行号 + 字序」，同一行即使重绘也一模一样；
           幅度写死 ±0.75° / ±0.035em —— 能看出手摆，又不影响认字。
           注意：不引入时间变量，所以不会每帧乱跳。 */
        var h = (((idx + 1) * 2654435761) ^ ((i + 1) * 2246822519)) >>> 0;
        s.style.setProperty('--jr', ((h % 1000) / 1000 * 1.5 - 0.75).toFixed(2) + 'deg');
        s.style.setProperty('--jy', (((h >>> 10) % 1000) / 1000 * 0.07 - 0.035).toFixed(3) + 'em');
      }
      frag.appendChild(s);
      LY.spans.push(s);
    }
    LY.tx.appendChild(frag);
    fitLine();
  }

  function updateLyrics(force) {
    if (!S.lines.length) {
      if (force) { LY.key = null; renderWindow(-1); }
      return;
    }
    var idx = findIdx(S.t);
    if (force || idx !== S.idx) {
      S.idx = idx;
      renderWindow(idx);
    }
    var line = S.lines[idx];
    if (!line) return;
    var times = line.times, n = times.length;
    var guard = 0;
    while (LY.on < n && times[LY.on] <= S.t + 0.0005 && guard++ < 400) {
      var sp = LY.spans[LY.on];
      if (sp) sp.classList.add('on');
      LY.on++;
    }
    if (!S.playing) {
      while (LY.on < n && guard++ < 400) {
        var sp2 = LY.spans[LY.on];
        if (sp2) sp2.classList.add('on');
        LY.on++;
      }
    }
    var last = times[n - 1] || line.t;
    var span = Math.max(0.4, (last - line.t) + Math.max(0.25, line.dur * 0.10));
    var p = (S.t - line.t) / span;
    if (!(p > 0)) p = 0; else if (p > 1) p = 1;
    LY.u.style.transform = 'rotate(-.5deg) scaleX(' + (p * 0.997).toFixed(4) + ')';
  }

  /* ================= breath layer ================= */
  var TAU = Math.PI * 2;
  var lev = 0, bassS = 0, trebS = 0, pulse = 0, artScale = 1;

  function drawDyn(now) {
    var g = dx2;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!ART) return;

    var k = ART.k, sun = ART.sun, chim = ART.chim;
    var live = S.live;
    var since = now - S.beatAt;
    var bp = (window.__liziShake === false) ? 0 : S.beat * Math.exp(-since / 300);
    if (bp > 1) bp = 1;
    lev += ((live.level || 0) - lev) * 0.07;
    bassS += ((live.bass || 0) - bassS) * 0.09;
    trebS += ((live.treble || 0) - trebS) * 0.12;
    var motion = S.rm ? 0.28 : 1;
    var breathe = Math.max(bp, lev * 0.82, S.rm ? 0 : (Math.sin(now / 2600) * 0.5 + 0.5) * 0.22);
    pulse += (breathe - pulse) * 0.2;

    var acc = S.accent.join(',');
    var rot = now * 0.000035 * motion;

    /* halo */
    if (pulse > 0.03) {
      var hg = g.createRadialGradient(sun.x, sun.y, sun.r * 0.9, sun.x, sun.y, sun.r * (1.9 + pulse * 0.55));
      hg.addColorStop(0, 'rgba(' + acc + ',' + (pulse * 0.17).toFixed(3) + ')');
      hg.addColorStop(1, 'rgba(' + acc + ',0)');
      g.fillStyle = hg;
      g.beginPath(); g.arc(sun.x, sun.y, sun.r * (1.9 + pulse * 0.55), 0, TAU); g.fill();
    }

    /* sun rays */
    g.lineCap = 'round';
    g.strokeStyle = PAL.accC;
    for (var i = 0; i < 11; i++) {
      var ang = i / 11 * TAU + rot + 0.12;
      var r0 = sun.r * (1.14 + pulse * 0.09);
      var r1 = sun.r * (1.40 + pulse * 0.20 + Math.sin(now * 0.0013 + i * 1.7) * 0.022 * motion);
      g.globalAlpha = 0.42 + pulse * 0.3;
      g.lineWidth = k * 0.0118 * (1 + pulse * 0.3);
      g.beginPath();
      g.moveTo(sun.x + Math.cos(ang) * r0, sun.y + Math.sin(ang) * r0);
      g.lineTo(sun.x + Math.cos(ang) * r1, sun.y + Math.sin(ang) * r1);
      g.stroke();
    }
    g.globalAlpha = 1;

    /* chimney smoke */
    var kk = k;
    for (var s2 = 0; s2 < 3; s2++) {
      var life = ((now / 4200 + s2 / 3) % 1);
      var px = chim.x + Math.sin(life * 6.2 + s2 * 2.1) * kk * 0.014 + life * kk * 0.055;
      var py = chim.y - life * kk * 0.135;
      var pr = kk * (0.006 + life * 0.020) * (1 + pulse * 0.12);
      g.globalAlpha = (1 - life) * 0.34;
      g.strokeStyle = PAL.pencil + '.7)';
      g.lineWidth = Math.max(0.8, kk * 0.0032);
      g.beginPath(); g.arc(px, py, pr, 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;

    /* two birds, drawn the way a child draws them */
    for (var b = 0; b < 2; b++) {
      var speed = (b ? 0.000046 : 0.000038) * motion;
      var bx = ((now * speed + b * 0.46) % 1.3 - 0.15) * W;
      var by = H * (0.085 + b * 0.045) + Math.sin(now * 0.0007 + b * 2) * k * 0.012;
      var bs = k * (0.010 + b * 0.002);
      var flap = Math.sin(now * 0.0045 + b * 1.3) * 0.55;
      g.strokeStyle = PAL.pencil + '.55)';
      g.globalAlpha = 0.6;
      g.lineWidth = Math.max(1, k * 0.0032);
      g.beginPath();
      g.moveTo(bx - bs, by + bs * (0.25 + flap));
      g.quadraticCurveTo(bx - bs * 0.4, by - bs * 0.35, bx, by);
      g.quadraticCurveTo(bx + bs * 0.4, by - bs * 0.35, bx + bs, by + bs * (0.25 + flap));
      g.stroke();
    }
    g.globalAlpha = 1;

    /* treble sparkle near the sun */
    if (trebS > 0.08) {
      for (var t2 = 0; t2 < 4; t2++) {
        var sa = now * 0.002 + t2 * 1.9;
        var sx3 = sun.x + Math.cos(sa) * sun.r * (1.75 + Math.sin(now * 0.003 + t2) * 0.25);
        var sy3 = sun.y + Math.sin(sa * 0.8) * sun.r * 1.3;
        var ss = k * (0.005 + trebS * 0.008);
        g.globalAlpha = Math.min(0.5, trebS * 0.7);
        g.strokeStyle = PAL.butter;
        g.lineWidth = Math.max(0.8, k * 0.0028);
        g.beginPath();
        g.moveTo(sx3 - ss, sy3); g.lineTo(sx3 + ss, sy3);
        g.moveTo(sx3, sy3 - ss); g.lineTo(sx3, sy3 + ss);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  }

  function frame(now) {
    var t0 = performance.now();
    S.frames++;
    try {
      if (S.lines.length) updateLyrics(false);
      drawDyn(now);
      var sc = 1 + pulse * 0.0055;
      if (Math.abs(sc - artScale) > 0.0004) {
        artScale = sc;
        cv.style.transform = 'scale(' + sc.toFixed(4) + ')';
      }
    } catch (e) { }
    S.js = performance.now() - t0;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  onResize = function () {
    drawArt();
    if (S.lines.length) { LY.key = null; updateLyrics(true); }
  };
  drawArt();
  updateLyrics(true);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 260); });
  if (document.readyState === 'complete') sendReady();
  else window.addEventListener('load', sendReady);

  window.__stage = function () {
    var cur = S.lines[S.idx];
    return {
      lines: S.lines.length,
      idx: S.idx,
      t: S.t,
      playing: S.playing,
      frames: S.frames,
      js: S.js,
      err: S.err,
      text: cur ? cur.text : '',
      gl: S.gl,
      rm: S.rm
    };
  };
})();
