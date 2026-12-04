const accelerator = 'Control+Alt+Shift+F11';

exports.registerFocusClickThrough = function (shortcuts, toggle) {
  return shortcuts.register(accelerator, toggle);
};

exports.isClickThrough = window => enabledWindows.has(window);

exports.toggleClickThrough = function (window) {
  if (!window || window.isDestroyed() || !window.isVisible()) return;
  setFocusClickThrough(window, !enabledWindows.has(window));
};

const enabledWindows = new WeakSet();

function setFocusClickThrough(window, enabled) {
  if (!window || window.isDestroyed()) return;
  window.setIgnoreMouseEvents(enabled);
  if (enabled) enabledWindows.add(window);
  else enabledWindows.delete(window);
}

exports.resetFocusClickThrough = function (window) {
  if (window && enabledWindows.has(window)) setFocusClickThrough(window, false);
};
