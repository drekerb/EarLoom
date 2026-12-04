
var ST = { lines: [], idx: -1, t: 0, playing: true, frames: 0, js: 0, err: '', gl: false, rm: false, dur: 0 };
window.__stage = function () {
  try {
    var ln = ST.lines[ST.idx];
    return {
      lines: ST.lines.length,
      idx: ST.idx,
      t: ST.t,
      playing: !!ST.playing,
      frames: ST.frames,
      js: ST.js,
      err: ST.err || '',
      text: ln ? String(ln.text == null ? '' : ln.text) : '',
      gl: !!ST.gl,
      rm: !!ST.rm
    };
  } catch (e) {
    return { lines: 0, idx: -1, t: 0, playing: false, frames: ST.frames, js: ST.js, err: '', text: '', gl: !!ST.gl, rm: !!ST.rm };
  }
};
