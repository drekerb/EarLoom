
window.__stagePanel = {
  title: '偏色过境',
  hint: '歌词自左向右掠过；拖「景深厚度」拉开红蓝分离，拖「黑边宽度」加厚黑框。调完自动记住，切歌不变。',
  items: [
    { key: 'offset',   label: '景深厚度', type: 'range', min: 0,   max: 60,  step: 1,   def: 24 },
    { key: 'size',     label: '字号',     type: 'range', min: 48,  max: 220, step: 1,   def: 140 },
    { key: 'stroke',   label: '线条粗细', type: 'range', min: 1,   max: 9,   step: 0.5, def: 3.5 },
    { key: 'pad',      label: '黑边宽度', type: 'range', min: 0,   max: 240, step: 2,   def: 96 },
    { key: 'speed',    label: '滑行速度', type: 'range', min: 0.3, max: 2.2, step: 0.1, def: 1 },
    { key: 'enter',    label: '入场方式', type: 'segment', def: 'slide',
      options: [ { v: 'slide', t: '左右滑过' }, { v: 'fade', t: '中间渐变' } ] },
    { key: 'style',    label: '笔触',     type: 'segment', def: 'sketch',
      options: [ { v: 'sketch', t: '排线' }, { v: 'hollow', t: '空心' }, { v: 'solid', t: '净色' } ] },
    { key: 'breath',   label: '呼吸视差', type: 'switch', def: false },
    { key: 'beat',     label: '鼓点震动', type: 'switch', def: false },
    { key: 'hatch',    label: '手绘排线', type: 'switch', def: true }
  ]
};

/* ---- 统一「震动」开关：宿主在 ready 后同步读取 ---- */
window.__liziShake = true;
if (!window.__stagePanel.items.some(function (it) { return it.key === 'shake'; })) {
  window.__stagePanel.items.push({ key: 'shake', label: '震动', type: 'switch', def: true });
}
addEventListener('message', function (e) {
  var d = e.data;
  if (!d || d.__c100 !== 1 || d.type !== 'setting' || !d.payload) return;
  if (d.payload.key === 'shake') window.__liziShake = d.payload.value !== false;
});
