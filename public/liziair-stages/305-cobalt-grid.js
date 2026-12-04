

/* ---- 形态设置面板：宿主在 ready 后同步读取，必须先于 ready 声明 ---- */
window.__liziShake = true;
window.__stagePanel = {
  title: '钴蓝网格',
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
  var $=function(id){return document.getElementById(id)};
  var elPrev=$('lnPrev'), elCur=$('lnCur'), elNext=$('lnNext');
  var elCover=$('cover'), elPlate=$('plate');
  var elName=$('tName'), elArtist=$('tArtist'), elNow=$('tNow'), elDur=$('tDur'), elBpm=$('tBpm');
  var elProg=$('progBar'), elHead=$('progHead'), elNum=$('lnNum'), elTot=$('lnTot'), elCue=$('lnCue');
  var elGhost=$('ghost'), elRCur=$('rCur'), elRPrev=$('rPrev'), elRNext=$('rNext');
  var elLyr=$('lyr');
  var tcPrev=$('tcPrev'), tcCur=$('tcCur'), tcNext=$('tcNext');
  var elGrain=$('grain'), elPcap=$('pcap'), elStage=$('stage');
  var sigs=document.querySelectorAll('.sig i');

  var S={
    lines:[], idx:-1, t:0, target:0, playing:true, duration:0,
    song:{name:'',artists:'',cover:''}, songId:'', accent:null,
    bpm:0, level:0, bass:0, mid:0, treble:0, pulse:0,
    frames:0, js:0, err:'', gl:false, rm:false, ready:false
  };
  try{ S.rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){}

  /* ---------- cobalt palette derived from the cover accent ---------- */
  var ROOT=document.documentElement.style;
  function rgb2hsl(r,g,b){
    r=(r|0)/255; g=(g|0)/255; b=(b|0)/255;
    var mx=Math.max(r,g,b), mn=Math.min(r,g,b), l=(mx+mn)/2, d=mx-mn, h=0, s=0;
    if(d>0.0001){
      s = l>0.5 ? d/(2-mx-mn) : d/(mx+mn);
      if(mx===r) h=((g-b)/d+(g<b?6:0));
      else if(mx===g) h=((b-r)/d+2);
      else h=((r-g)/d+4);
      h*=60;
    }
    return [h,s,l];
  }
  function hs(h,s,l){ return 'hsl('+h.toFixed(1)+','+s.toFixed(1)+'%,'+l.toFixed(1)+'%)'; }
  function hsa(h,s,l,a){ return 'hsla('+h.toFixed(1)+','+s.toFixed(1)+'%,'+l.toFixed(1)+'%,'+a+')'; }

  function applyPalette(acc){
    var h=226, sat=76;
    if(acc && acc.length>=3){
      var r=+acc[0], g=+acc[1], b=+acc[2];
      if(isFinite(r)&&isFinite(g)&&isFinite(b)){
        var q=rgb2hsl(r,g,b), ah=q[0], as=q[1];
        /* keep the whole frame inside the cobalt / indigo band, borrow the album's intensity */
        if(isFinite(ah)&&ah>=186&&ah<=282) h=Math.min(268,Math.max(200,ah));
        if(isFinite(as)) sat=Math.min(92,Math.max(48,as*96));
      }
    }
    if(!isFinite(h)) h=226;
    if(!isFinite(sat)) sat=76;
    ROOT.setProperty('--h',h.toFixed(1));
    ROOT.setProperty('--bg0',hs(h,sat*0.55,3.0));
    ROOT.setProperty('--bg1',hs(h,sat*0.78,9.5));
    ROOT.setProperty('--ink',hs(h,30,96));
    ROOT.setProperty('--bright',hs(h,26,97.5));
    ROOT.setProperty('--ink-dim',hsa(h,45,88,.44));
    ROOT.setProperty('--line',hsa(h,60,80,.17));
    ROOT.setProperty('--line2',hsa(h,60,84,.36));
    ROOT.setProperty('--glow',hs(h,94,60));
    ROOT.setProperty('--accent',hs(h,96,64));
    ROOT.setProperty('--duo',hs(h,88,44));
    ROOT.setProperty('--wash1',hsa(h,95,48,.32));
    ROOT.setProperty('--wash2',hsa(h,92,34,.42));
    ROOT.setProperty('--wash3',hsa(h,88,52,.14));
  }

  /* film grain: generated once, never fetched */
  (function makeGrain(){
    try{
      var c=document.createElement('canvas'); c.width=c.height=96;
      var x=c.getContext('2d'), im=x.createImageData(96,96), d=im.data;
      for(var i=0;i<d.length;i+=4){
        var v=(Math.random()*255)|0;
        d[i]=d[i+1]=d[i+2]=v; d[i+3]=255;
      }
      x.putImageData(im,0,0);
      ROOT.setProperty('--grain','url('+c.toDataURL('image/png')+')');
    }catch(e){}
  })();

  function artistsText(a){
    if(!a) return '';
    if(Object.prototype.toString.call(a)==='[object Array]') return a.filter(Boolean).join(' / ');
    return String(a);
  }
  function pad2(n){ n=Math.max(0,Math.floor(n||0)); return (n<10?'0':'')+n; }
  function mmss(s){ s=Math.max(0,Math.floor(s||0)); return Math.floor(s/60)+':'+pad2(s%60); }

  var A_ARR=function(v){ return Object.prototype.toString.call(v)==='[object Array]'; };
  function num(v, dflt){
    var n=(typeof v==='number')?v:parseFloat(v);
    return (typeof n==='number'&&isFinite(n))?n:dflt;
  }
  /* every field may arrive dirty: normalise once so the render loop stays simple */
  function normalizeLines(src){
    if(!A_ARR(src)) return [];
    var out=[], i, l;
    for(i=0;i<src.length;i++){
      l=src[i];
      if(!l||typeof l!=='object') continue;
      out.push({
        t: num(l.t,0),
        dur: (num(l.dur,0)>0)?num(l.dur,0):0,
        text: (typeof l.text==='string')?l.text:(l.text==null?'':String(l.text)),
        chars: (A_ARR(l.chars)&&l.chars.length)?l.chars:null
      });
    }
    out.sort(function(a,b){ return a.t-b.t; });
    return out;
  }

  /* ---------- init ---------- */
  function onInit(p){
    p=p||{};
    S.song = {
      name: (p.song&&p.song.name)?String(p.song.name):'',
      artists: artistsText(p.song&&p.song.artists),
      cover: (p.song&&p.song.cover)?String(p.song.cover):''
    };
    S.accent = (p.accent&&p.accent.length>=3)?p.accent.slice(0,3):null;
    S.lines = normalizeLines(p.lines);
    S.duration = (typeof p.duration==='number'&&isFinite(p.duration)&&p.duration>0)?p.duration:0;
    S.playing = (typeof p.playing==='boolean')?p.playing:true;
    S.idx = -1; S.lastIdx = -1;
    var nid = (p.song && p.song.id!=null) ? String(p.song.id) : '';
    if(nid!==S.songId){ S.songId=nid; if(!S.playing){ S.t=0; S.target=0; } }

    applyPalette(S.accent);
    if(S.song.cover){
      elPlate.classList.remove('hide');
      if(elCover.getAttribute('src')!==S.song.cover) elCover.setAttribute('src',S.song.cover);
      elStage.classList.remove('noplate');
    } else {
      elPlate.classList.add('hide');
      elCover.removeAttribute('src');
      elStage.classList.add('noplate');
    }
    elPcap.textContent = 'fig. 01 — ' + (S.song.name ? S.song.name.slice(0,26) : 'cover study');

    elName.textContent = S.song.name || 'untitled';
    elArtist.textContent = S.song.artists || '—';
    elDur.textContent = mmss(S.duration);
    elTot.textContent = '/ ' + pad2(S.lines.length);
    lastIdx = -99; lastText = ''; lastEmpty = null;
    if(elCur._line) { elCur._line = null; elCur._r = null; elCur.textContent=''; }
    paint();
  }

  /* ---------- render ---------- */
  var lastIdx=-99, lastText='', lastCue='', lastEmpty=null, lastSec=-1, shownText='';
  function lineText(l){ return (l&&typeof l.text==='string'&&l.text!=='')?l.text:'…'; }

  function kFor(tx){
    var n=Array.from(tx).length, k=1;
    if(n>10)k=.95; if(n>15)k=.87; if(n>22)k=.77;
    if(n>32)k=.67; if(n>46)k=.57; if(n>64)k=.48;
    return k;
  }

  /* timing per character: YRC wins when its length matches the text, otherwise
     the line duration is divided evenly across the printed characters */
  function charTimes(line, arr, i){
    var n=arr.length, t0=(typeof line.t==='number'&&isFinite(line.t))?line.t:0, out=[], j;
    var dur=(typeof line.dur==='number'&&isFinite(line.dur)&&line.dur>0)?line.dur:0;
    if(!dur){
      var nx=S.lines[i+1];
      dur=(nx&&typeof nx.t==='number'&&nx.t>t0)?Math.max(.9,Math.min(9,nx.t-t0)):2.4;
    }
    if(line.chars && line.chars.length===n){
      for(j=0;j<n;j++){
        var c=line.chars[j];
        out[j]=(c&&typeof c.t==='number'&&isFinite(c.t))?c.t:(t0+dur*(j/n));
      }
      return out;
    }
    var span=dur*0.94;
    for(j=0;j<n;j++) out[j]=t0+span*(j/Math.max(1,n));
    return out;
  }

  var CJK=/[\u2E80-\u303F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\uAC00-\uD7AF]/;
  var WORD=/[A-Za-z0-9\u00C0-\u024F'’_@&\-]/;
  /* latin runs stay whole words (no mid-word breaks), CJK reveals character by character */
  function tokenize(arr){
    var out=[], i=0, n=arr.length;
    while(i<n){
      var c=arr[i], s=i;
      if(CJK.test(c)) i++;
      else if(WORD.test(c)){ while(i<n && WORD.test(arr[i])) i++; }
      else if(/\s/.test(c)){ while(i<n && /\s/.test(arr[i])) i++; }
      else i++;
      out.push({s:arr.slice(s,i).join(''), i0:s});
    }
    return out;
  }

  function buildCur(line, i, tx){
    var arr=Array.from(tx||''), toks=tokenize(arr), times=charTimes(line, arr, i);
    var frag=document.createDocumentFragment(), spans=[], tArr=[];
    for(var j=0;j<toks.length;j++){
      var sp=document.createElement('span');
      sp.className='ch';
      sp.textContent=toks[j].s;
      spans.push(sp); tArr.push(times[toks[j].i0]||0);
      frag.appendChild(sp);
    }
    elCur.textContent='';
    elCur.appendChild(frag);
    elCur._r={spans:spans, times:tArr, lit:0};
    elCur._line=line; elCur._sig=tx+'|'+(line&&line.chars?line.chars.length:0);
  }

  function updateReveal(r, t){
    var n=r.times.length, target=0, i;
    while(target<n && r.times[target]<=t+0.005) target++;
    if(target===r.lit) return;
    if(target>r.lit){ for(i=r.lit;i<target;i++) r.spans[i].classList.add('on'); }
    else { for(i=r.lit-1;i>=target;i--) r.spans[i].classList.remove('on','act'); }
    if(r.lit>0 && r.spans[r.lit-1]) r.spans[r.lit-1].classList.remove('act');
    if(target>0 && r.spans[target-1]) r.spans[target-1].classList.add('act');
    r.lit=target;
  }

  function paint(){
    var L=S.lines, n=L.length, i=S.idx, tx='', empty=(n===0);
    var cur, prev, next;
    if(i<0){ cur = n?L[0]:null; prev = null; next = n>1?L[1]:null; }
    else { cur = L[i]; prev = i>0?L[i-1]:null; next = i+1<n?L[i+1]:null; }

    if(lastEmpty!==empty){
      lastEmpty=empty;
      elLyr.classList.toggle('no-lyr',empty);
      if(empty){ elNum.textContent='—'; elGhost.textContent='—'; }
    }

    if(lastIdx!==i){
      lastIdx=i;
      elPrev.textContent = prev?lineText(prev):'';
      elNext.textContent = next?lineText(next):'';
      tcPrev.textContent = prev?mmss(prev.t):'--:--';
      tcNext.textContent = next?mmss(next.t):'--:--';
      if(!empty){
        var num = (i<0?'00':pad2(i+1));
        elNum.textContent = num;
        elGhost.textContent = num;
      }
      elRPrev.style.opacity = prev?1:0;
      elRNext.style.opacity = next?1:0;
    }

    tx = cur?lineText(cur):'';
    var sig = tx+'|'+(cur&&cur.chars?cur.chars.length:0);
    if(!cur){
      if(elCur._line!==null){ elCur.textContent=''; elCur._line=null; elCur._r=null; lastText=''; }
    } else if(elCur._line!==cur || elCur._sig!==sig){
      lastText=tx;
      buildCur(cur, i<0?0:i, tx);
      elRCur.style.setProperty('--k', kFor(tx));
      elCur.classList.remove('in');
      void elCur.offsetWidth;
      elCur.classList.add('in');
      tcCur.textContent = mmss(cur.t);
    }
    if(elCur._r) updateReveal(elCur._r, S.t);

    var cue = empty ? 'no vocal' : (!S.playing ? 'paused' : (i<0 ? 'standby' : 'mono / on air'));
    if(cue!==lastCue){ lastCue=cue; elCue.textContent=cue; }
    var sec = S.t<0?0:Math.floor(S.t);
    if(sec!==lastSec){ lastSec=sec; elNow.textContent=mmss(sec); }
    shownText = (i>=0 && !empty) ? tx : '';
  }

  var lastPg=-1, lastP=-1;
  function frame(){
    S.frames++;
    var t0=performance.now();
    if(S.playing){
      /* follow the 15 Hz tick clock, smoothed so the playhead does not stair-step */
      var d=S.target-S.t;
      S.t += Math.abs(d)<0.004?d:d*0.26;
    }
    var L=S.lines, i=-1;
    for(var k=0;k<L.length;k++){ if(S.t+0.02>=L[k].t){ i=k; } else break; }
    S.idx=i;
    paint();
    if(S.duration>0){
      var pg=S.t/S.duration;
      pg = pg<0?0:(pg>1?1:pg);
      elProg.style.transform='scaleX('+pg.toFixed(4)+')';
      if(Math.abs(pg-lastPg)>0.0015){ lastPg=pg; elHead.style.left=(pg*100).toFixed(2)+'%'; }
    }
    if(S.pulse>0.001) S.pulse*=0.93; else S.pulse=0;
    var pv = (S.rm || window.__liziShake === false) ? 0 : S.pulse;
    if(pv!==lastP){ lastP=pv; elStage.style.setProperty('--p',pv.toFixed(3)); }
    if(!S.ready){ S.ready=true; post({__c100:1,type:'ready'}); }
    S.js=performance.now()-t0;
    requestAnimationFrame(frame);
  }

  /* ---------- messages ---------- */
  function post(m){ try{ parent.postMessage(m,'*'); }catch(e){} }
  window.addEventListener('message', function(ev){
    var d=ev.data;
    if(!d||d.__c100!==1) return;
    if(!S.ready){ S.ready=true; post({__c100:1,type:'ready'}); }
    var p=d.payload||{};
    if(d.type==='init') onInit(p);
    else if(d.type==='tick'){
      if(typeof p.time==='number'&&isFinite(p.time)) S.target=p.time;
      if(typeof p.playing==='boolean') S.playing=p.playing;
      if(S.target!==undefined&&Math.abs(S.t-S.target)>1.2) S.t=S.target;
    }
    else if(d.type==='beat'){
      var lv=(typeof p.level==='number'&&isFinite(p.level))?p.level:.5;
      S.pulse=Math.min(1,Math.max(.06,lv));
      if(!S.rm){
        if(window.__liziShake === false){
          elStage.style.setProperty('--jx','0');
          elStage.style.setProperty('--jy','0');
        } else {
          elStage.style.setProperty('--jx',((Math.random()*5-2.5)).toFixed(1));
          elStage.style.setProperty('--jy',((Math.random()*5-2.5)).toFixed(1));
        }
      }
    }
    else if(d.type==='live'){
      if(typeof p.bpm==='number'&&p.bpm>0&&p.bpm!==S.bpm){ S.bpm=p.bpm;
        elBpm.textContent=Math.round(S.bpm)+' bpm'; }
      if(typeof p.level==='number') S.level=p.level;
      if(typeof p.bass==='number') S.bass=p.bass;
      if(typeof p.mid==='number') S.mid=p.mid;
      if(typeof p.treble==='number') S.treble=p.treble;
      var v=[S.bass,S.mid,S.treble,S.level];
      for(var si=0;si<sigs.length;si++){
        var q=v[si]; q=(typeof q==='number'&&isFinite(q))?q:0;
        sigs[si].style.transform='scaleY('+Math.max(.08,Math.min(1,q)).toFixed(2)+')';
      }
    }
  });

  window.__stage=function(){ return {
    lines:S.lines.length, idx:S.idx, t:+S.t.toFixed(3), playing:!!S.playing,
    frames:S.frames, js:+S.js.toFixed(2), err:S.err, text:shownText, gl:S.gl, rm:!!S.rm
  }; };

  elCover.addEventListener('error', function(){
    elPlate.classList.add('hide');
    elStage.classList.add('noplate');
    S.coverFailed=true;
  });
  applyPalette(null);
  requestAnimationFrame(frame);
})();
