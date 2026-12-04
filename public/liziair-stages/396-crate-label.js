
/* ============ 自检口：脚本最外层无条件赋值（第一段） ============ */
var stageState = {
  lines: 0, idx: -1, t: 0, playing: true, frames: 0, js: 0,
  err: '', text: '', gl: false, rm: false
};
window.__stage = function () {
  return {
    lines: stageState.lines,
    idx: stageState.idx,
    t: stageState.t,
    playing: stageState.playing,
    frames: stageState.frames,
    js: stageState.js,
    err: stageState.err,
    text: stageState.text,
    gl: false,
    rm: stageState.rm
  };
};
