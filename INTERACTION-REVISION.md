# Interaction fixes — 2026-10-21

- Song rows lift 2px and scale 1.004 on hover/focus, without Y-axis rotation. Cover cards lift 5px and scale 1.015 as one flat surface; nested cover transforms and pointer-driven tilt were removed from those cards. Reduced-motion users get no lift.
- The desktop main content now owns a viewport-height vertical scroller. Navigation resets that scroller. Window shape and the fixed sidebar/player remain separate.
- Cold startup restores the last song, position, queue and mode while paused. Reattaching an existing playback session does not pause it. Browser restoration also waits for explicit play.
- Local controls: Space/Ctrl+P, Ctrl+Left/Right, Left/Right seeking, Up/Down volume, Ctrl+F search, Ctrl+D desktop lyrics. Text inputs, composition, dialogs, default-prevented events and introductory screens are excluded. Native global controls use Ctrl+Alt+P/Left/Right/Up/Down/D and are gated until entry. Registration failures are visible in preferences.

Reference for the established NetEase global combinations: https://github.com/longweiqiang/MediaCtrl/blob/master/MediaCtrl.py (Ctrl+Alt+P, Left, Right, D). No reference code copied.

Validation: 78 unit checks passed, 5 optional checks skipped; 9 native desktop integration checks passed. Native isolated-data inspection verified actual wheel scrolling, card hover with decoded test cover images, preferences rendering, Ctrl+P playback, global next restarting the same song while retaining repeat=2, and paused cold restoration. Ctrl+Alt+P was unavailable on this machine; preferences correctly reported it. The earlier global-next assertion used an assumed rather than configured mode; explicit repeat=2 verification passed.

Evidence screenshots are under the adjacent work directory: interaction-hover-verified.png, interaction-settings-verified.png, interaction-scrolled.png. Original music, cover data and settings were not used as test fixtures or edited.
