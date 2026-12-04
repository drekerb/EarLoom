

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '晴日手记',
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
  'use strict';
  var S = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: '', text: '', gl: false,
            rm: false, name: '', artists: '', accent: [212,176,120], duration: 0 };
  try { S.rm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch(e){}
  window.__stage = function(){ return { lines:S.lines.length, idx:S.idx, t:S.t, playing:S.playing,
      frames:S.frames, js:S.js, err:S.err, text:S.text, gl:S.gl, rm:S.rm }; };

  var elLyric = document.getElementById('lyric');
  var readySent = false;
  function sendReady(){
    if (readySent) return; readySent = true;
    try { parent.postMessage({__c100:1, type:'ready'}, '*'); }
    catch(e){ console.error('[429] ready post failed', e); }
  }

  function normalize(raw){
    var out = [];
    if (!raw || !raw.length) return out;
    var n = Math.min(raw.length, 400);
    for (var i = 0; i < n; i++){
      var L = raw[i]; if (!L) continue;
      var t = Number(L.t); if (!isFinite(t)) t = 0;
      var dur = Number(L.dur); if (!isFinite(dur) || dur <= 0) dur = 3.6;
      var text = (L.text == null) ? '' : String(L.text);
      var chars = null;
      if (L.chars && L.chars.length){
        chars = []; var m = Math.min(L.chars.length, 400);
        for (var k = 0; k < m; k++){
          var c = L.chars[k]; if (!c) continue;
          var ct = Number(c.t); if (!isFinite(ct)) ct = t;
          chars.push({c: (c.c == null ? '' : String(c.c)), t: ct});
        }
        if (!chars.length) chars = null;
      }
      out.push({t:t, dur:dur, text:text, chars:chars});
    }
    out.sort(function(a,b){ return a.t - b.t; });
    return out;
  }

  function pickIdx(t){
    var L = S.lines, lo = 0, hi = L.length - 1, ans = -1;
    while (lo <= hi){
      var mid = (lo + hi) >> 1;
      if (L[mid].t <= t + 0.04){ ans = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return ans;
  }

  /* ================= visuals ================= */
  var cv = document.getElementById('dust'), ctx = cv.getContext('2d', {alpha:true});
  var W = 0, H = 0, DPR = 1;
  var motes = [];
  var low = 0, bassL = 0, levelL = 0, pulse = 0, beatFlash = 0, energyS = 0;

  function resize(){
    if (!ctx) return;
    var w = window.innerWidth || 0, h = window.innerHeight || 0;
    if (!isFinite(w) || w <= 0) w = 1440;
    if (!isFinite(h) || h <= 0) h = 900;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = w; H = h;
    cv.width = Math.max(1, Math.round(w * DPR));
    cv.height = Math.max(1, Math.round(h * DPR));
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    seed();
  }
  function seed(){
    var n = Math.max(18, Math.min(70, Math.round((W * H) / 30000)));
    motes = [];
    for (var i = 0; i < n; i++) motes.push(newMote(true));
  }
  function newMote(any){
    return {
      x: Math.random() * W,
      y: any ? Math.random() * H : H + 12 + Math.random() * H * .18,
      r: .7 + Math.random() * 2.5,
      a: .10 + Math.random() * .42,
      vy: -(2.5 + Math.random() * 11),
      vx: (Math.random() - .35) * 7,
      ph: Math.random() * 6.283,
      sp: .5 + Math.random() * 1.6
    };
  }

  /* one pre-rendered glow sprite, drawn with globalAlpha — no per-frame gradients */
  var sprite = null, SPR = 32;
  function makeSprite(){
    var c = document.createElement('canvas');
    c.width = c.height = SPR;
    var g2 = c.getContext('2d');
    if (!g2) return null;
    var g = g2.createRadialGradient(SPR / 2, SPR / 2, 0, SPR / 2, SPR / 2, SPR / 2);
    g.addColorStop(0, 'rgba(255,250,228,1)');
    g.addColorStop(.42, 'rgba(255,234,184,.52)');
    g.addColorStop(1, 'rgba(255,226,168,0)');
    g2.fillStyle = g;
    g2.fillRect(0, 0, SPR, SPR);
    return c;
  }

  function drawDust(dt, energy){
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    if (!sprite) sprite = makeSprite();
    var n = motes.length, i, m, sway, tsec = S.t + performance.now() * .0005;
    for (i = 0; i < n; i++){
      m = motes[i];
      sway = Math.sin(tsec * m.sp + m.ph);
      m.x += (m.vx + sway * 9) * dt;
      m.y += m.vy * dt * (1 + energy * .8);
      if (m.y < -14 || m.x < -20 || m.x > W + 20){ motes[i] = newMote(false); continue; }
      var d = m.r * 8.4;
      ctx.globalAlpha = m.a * (.55 + .45 * (0.5 + 0.5 * sway));
      if (sprite) ctx.drawImage(sprite, m.x - d / 2, m.y - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
  }

  /* ---- polaroid warmth reacts to spectrum ---- */
  var polaEl = document.getElementById('pola');
  var lastTransform = '';
  function applyPulse(){
    var k = (1 + pulse * .006 + bassL * .004).toFixed(4);
    var r = (-1.55 + Math.sin(S.t * .21) * .55).toFixed(3);
    var tr = 'rotate(' + r + 'deg) scale(' + k + ')';
    if (tr === lastTransform) return;
    lastTransform = tr;
    polaEl.style.transform = tr;
  }

  /* ---- lyric rendering ---- */
  var LYRIC_MAX_CHARS = 320;
  function buildLine(L){
    elLyric.textContent = '';
    var frag = document.createDocumentFragment();
    var text = L.text || '';
    var n = text.length;
    if (n > LYRIC_MAX_CHARS){ text = text.slice(0, LYRIC_MAX_CHARS); n = LYRIC_MAX_CHARS; }
    var chars = (L.chars && L.chars.length === n) ? L.chars : null;
    var spans = [];
    var i, sp;
    for (i = 0; i < n; i++){
      sp = document.createElement('span');
      sp.className = 'c';
      sp.textContent = text.charAt(i);
      // handwriting wobble: deterministic baseline drift, no animation
      if (text.charAt(i) !== ' '){
        var dy = (Math.sin(i * 1.7) * .055 + Math.sin(i * .61) * .03).toFixed(3);
        var rt = (Math.sin(i * 2.3 + 1.1) * 1.35).toFixed(2);
        sp.style.transform = 'translateY(' + dy + 'em) rotate(' + rt + 'deg)';
      }
      frag.appendChild(sp);
      spans.push(sp);
    }
    elLyric.appendChild(frag);
    S._spans = spans;
    S._line = L;
    S._litCount = -1;
  }

  function paintLine(){
    var L = S._line, spans = S._spans;
    if (!L || !spans) return;
    var n = spans.length, lit = 0, i;
    if (L.chars && L.chars.length === n){
      for (i = 0; i < n; i++){ if (L.chars[i].t <= S.t + .02) lit++; else break; }
    } else {
      var dur = L.dur > 0 ? L.dur : 3.6;
      var prog = S.t - L.t;
      if (prog < 0) prog = 0;
      lit = Math.floor(prog / (dur / Math.max(1, n)));
    }
    if (lit > n) lit = n;
    if (lit === S._litCount) return;
    S._litCount = lit;
    for (i = 0; i < n; i++){
      var sp = spans[i];
      if (i < lit) sp.classList.add('lit');
      else sp.classList.remove('lit');
    }
  }

  var elNext = document.getElementById('next'), elCapName = document.getElementById('capName'),
      elCapArtist = document.getElementById('capArtist'), elCover = document.getElementById('cover'),
      elDatemark = document.getElementById('datemark');

  function datemark(){
    var d = new Date();
    var mm = d.getMonth() + 1, dd = d.getDate();
    return (mm < 10 ? '0' : '') + mm + ' / ' + (dd < 10 ? '0' : '') + dd;
  }

  function setLine(i){
    if (i === S.idx) return;
    S.idx = i;
    var L = (i >= 0 && S.lines[i]) ? S.lines[i] : null;
    S.text = L ? (L.text || '') : '';
    if (L && L.text){
      buildLine(L);
      elLyric.style.fontSize = '';
      elLyric.classList.remove('idle');
      if (S.lines.length > i + 1) elNext.textContent = S.lines[i + 1].text || '';
      else elNext.textContent = '';
      elNext.style.visibility = 'visible';
    } else if (S.lines.length){
      elLyric.textContent = '· · ·';
      elLyric.classList.add('idle');
      S._line = null; S._spans = null; S._litCount = -1;
      elNext.textContent = (S.lines[0] && S.lines[0].text) ? S.lines[0].text : '';
    } else {
      elLyric.textContent = '';
      elLyric.classList.add('idle');
      S._line = null; S._spans = null; S._litCount = -1;
      elNext.textContent = '这张相纸还没写字，先听歌';
      elNext.style.visibility = 'visible';
    }
    fitLyric();
  }

  /* keep very long lines inside the sheet: measure, then shrink until it fits */
  var fitBox = null;
  function fitLyric(){
    if (!elLyric) return;
    if (!S._line){ elLyric.style.fontSize = ''; return; }
    var n = (S._line.text || '').length;
    var maxH = elLyric.parentNode ? elLyric.parentNode.clientHeight : 0;
    if (!maxH || maxH < 20) maxH = (window.innerHeight || 900) * .22;
    var fs = Math.min(window.innerWidth * .025, 42);
    if (n > 24) fs = Math.min(fs, Math.max(14, fs * (24 / n) * 1.25));
    fs = Math.max(13, fs);
    elLyric.style.fontSize = fs.toFixed(1) + 'px';
    // safety: if it still overflows the box, step down with a hard bound
    var guard = 0;
    while (guard < 9 && elLyric.scrollHeight > maxH + 1 && fs > 12.5){
      fs -= 1.6; guard++;
      elLyric.style.fontSize = fs.toFixed(1) + 'px';
    }
  }

  /* ---- cover ---- */
  var coverUrl = '';
  function setCover(url){
    if (!elCover) return;
    if (!url || typeof url !== 'string'){ elCover.classList.remove('on'); elCover.removeAttribute('src'); coverUrl = ''; return; }
    if (url === coverUrl) return;
    coverUrl = url;
    elCover.onerror = function(){ console.error('[429] cover failed', url); elCover.classList.remove('on'); };
    elCover.onload = function(){ elCover.classList.add('on'); };
    elCover.src = url;
  }

  /* ---- accent into the page's ink ---- */
  function applyAccent(){
    var a = S.accent, lum = (.299 * a[0] + .587 * a[1] + .114 * a[2]) / 255;
    var r = a[0], g = a[1], b = a[2];
    // force readable ink: dark, blue-leaning, but tinted by the record
    var ink = mixInk(r, g, b, lum);
    document.documentElement.style.setProperty('--ink', ink);
    document.documentElement.style.setProperty('--inkdim', 'rgba(' + Math.round(inkR * .30) + ',' + Math.round(inkG * .30) + ',' + Math.round(inkB * .30) + ',.42)');
    var wallTint = 'inset 0 0 0 200vmax rgba(' + Math.round(255 - (255 - r) * .18) + ',' + Math.round(255 - (255 - g) * .22) + ',' + Math.round(255 - (255 - b) * .30) + ',.16)';
    var wl = document.querySelector('.wall');
    if (wl) wl.style.boxShadow = wallTint;
  }
  var inkR = 35, inkG = 65, inkB = 124;
  function mixInk(r, g, b, lum){
    // bias strongly to ballpoint blue, take a hint of the accent's hue
    var tr = 34, tg = 62, tb = 126;
    var w = .30;
    inkR = Math.round(tr * (1 - w) + (r * .34 + 8) * w);
    inkG = Math.round(tg * (1 - w) + (g * .40 + 12) * w);
    inkB = Math.round(tb * (1 - w) + (b * .55 + 30) * w);
    if (inkR + inkG + inkB < 190){ inkR += 26; inkG += 26; inkB += 22; }
    return 'rgb(' + inkR + ',' + inkG + ',' + inkB + ')';
  }

  /* ---- message handlers ---- */
  function onInit(p){
    p = p || {};
    var song = p.song || {};
    var ar = song.artists;
    var artists = Array.isArray(ar) ? ar.filter(Boolean).join(' / ') : (ar == null ? '' : String(ar));
    S.name = song.name == null ? '' : String(song.name);
    S.artists = artists;
    var ac = p.accent;
    if (ac && ac.length >= 3) S.accent = [clamp255(ac[0]), clamp255(ac[1]), clamp255(ac[2])];
    var d = Number(p.duration); S.duration = (isFinite(d) && d > 0) ? d : 0;
    if (!('playing' in p)) S.playing = true;
    else S.playing = !!p.playing;

    if (elCapName) elCapName.textContent = S.name || 'untitled';
    if (elCapArtist) elCapArtist.textContent = S.artists || '';
    if (elDatemark) elDatemark.textContent = datemark();
    setCover(song.cover);
    try { applyAccent(); } catch(e){ console.error('[429] accent', e); }

    S.lines = normalize(p.lines);
    S.idx = -2;
    S._line = null; S._spans = null; S._litCount = -1;
    setLine(S.lines.length ? pickIdx(S.t) : -1);
    if (S.lines.length) setLine(pickIdx(S.t));
  }
  function clamp255(v){ v = Number(v); if (!isFinite(v)) return 0; return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }

  window.addEventListener('message', function(ev){
    var d = ev.data;
    if (!d || d.__c100 !== 1) return;
    try {
      if (d.type === 'init') onInit(d.payload);
      else if (d.type === 'tick'){
        var p = d.payload || {}, t = Number(p.time);
        if (isFinite(t) && t >= 0) S.t = t;
        if (typeof p.playing === 'boolean') S.playing = p.playing;
        setLine(pickIdx(S.t));
      }
      else if (d.type === 'beat'){
        var b = d.payload || {}, lv = Number(b.level);
        if (!isFinite(lv)) lv = .5;
        beatFlash = Math.min(1, Math.max(0, lv));
        pulse = Math.min(1, pulse + .55 + beatFlash * .5);
      }
      else if (d.type === 'live'){
        var L = d.payload || {};
        if (typeof L.level === 'number' && isFinite(L.level)) levelL = L.level;
        if (typeof L.bass === 'number' && isFinite(L.bass)) bassL = L.bass;
        if (typeof L.playing === 'boolean') S.playing = L.playing;
      }
    } catch(e){ console.error('[429] message handler', e); }
  });

  /* ================= loop ================= */
  var lastNow = 0, lastPaint = 0;
  function frame(now){
    requestAnimationFrame(frame);
    if (!readySent) sendReady();   // first rAF, unconditional, before any heavy work
    var t0 = performance.now();
    S.frames++;
    if (!lastNow) lastNow = now;
    var dt = Math.min(.05, Math.max(.001, (now - lastNow) / 1000));
    lastNow = now;

    if (S.lines.length){
      var i = pickIdx(S.t);
      if (i !== S.idx) setLine(i);
      else paintLine();
    }

    pulse *= S.rm ? .80 : .90;
    if (window.__liziShake === false) pulse = 0;
    bassL *= .93; levelL *= .94; beatFlash *= .86;

    // spectrum breathes the sunlight
    var energy = Math.min(1, levelL * .8 + bassL * .5);
    if (now - lastPaint > 45){
      lastPaint = now;
      energyS = energyS + (energy - energyS) * .18;
      if (shaftA) shaftA.style.opacity = (0.62 + energyS * .32 + pulse * .12).toFixed(3);
      if (shaftB) shaftB.style.opacity = (0.26 + energyS * .24).toFixed(3);
      if (polaEl) applyPulse();
    }

    var md = S.rm ? 0.55 : 1;
    drawDust(dt * md * (1 + energy * .5), energy);

    S.js = Math.round((performance.now() - t0) * 100) / 100;
  }

  var shaftA = document.querySelector('.s1'), shaftB = document.querySelector('.s2');
  function boot(){
    try { resize(); } catch(e){ console.error('[429] resize', e); }
    window.addEventListener('resize', function(){
      try { resize(); fitLyric(); } catch(e){ console.error('[429] resize evt', e); }
    });
    // kick the ambient warmth once so the page is never static before init
    if (polaEl) polaEl.style.willChange = 'transform';
    if (elLyric && !elLyric.textContent){ elLyric.classList.add('idle'); elLyric.textContent = '♪'; }
  }
  try { boot(); } catch(e){ console.error('[429] boot', e); }

  // ready also fires from the very first rAF; these timers are only a safety net
  setTimeout(sendReady, 450);
  setTimeout(sendReady, 1400);
  requestAnimationFrame(frame);
  window.addEventListener('error', function(e){
    S.err = String(e.message || 'error');
    console.error('[429]', e.message);
  });
})();
