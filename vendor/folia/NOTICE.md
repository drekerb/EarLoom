Folia focus components, Copyright Folia contributors.
Source: https://github.com/chthollyphile/folia-major
Revision: a8199f85c0e812e76b7f51d5b0d64dfce6eca242
License: AGPL-3.0, included in LICENSE.

Original source modules are preserved in src. MineLink adapters: entry.tsx, estimatedWords.ts, stores/motionSignals.ts, services/beatFx/beatFxLive.ts. Only the classic word renderer and latent background are integrated, not every Folia visualizer or service.
The application source is shipped next to the executable; no publication was performed.

2026-11-18: Metaphor renderer and its runtime are from Folia v0.7.29 (visualizerMetaphor, https://github.com/chthollyphile/folia-major/pull/1269). They are stored in the existing upstream-0.7.27 visualizer tree to use the MineLink host adapters and shared visualizer dependencies. Full rendering is loaded on demand in focus mode. Desktop click-through uses a separate lightweight MineLink lyrics layer.

2026-10-22 MineLink focus-only adapter: selectable classic/readable/static lyric layouts, independent latent dithering/mesh/both, cover-backlight/solid backgrounds, glyph timing from the original parser, and online artwork routing. Classic GlowWord and latent shader modules remain upstream source; the readable/static layouts and focus controls are MineLink adaptations, not a claim to port all Folia modes. The visualizer runs in an ephemeral same-origin drawing document created only on focus entry; exit unmounts React, loses WebGL contexts and destroys the document. On-screen attribution text was removed at the user's request; source attribution and this license remain bundled.

Additional adaptations: frequency-bin widths use the actual audio sample rate; ordinary-LRC estimates are marked in the focus UI; the Paper shader mount CSS is served locally to retain the existing CSP. Local song metadata drives the host controls.
2026-10-21 adapter changes: replace CSP-dependent popLayout with explicitly overlaid full-width sync transitions; correct spacing seed; stop legacy focus glyph drawing. Original upstream modules remain unchanged.

2026-10-21 lifecycle update: ordinary playback no longer starts the model automatically. Calibration is explicit in focus settings, aborts on leaving focus/minimizing, and preserves only completed caches. Enable compositor-filter glow on Windows as well as Linux and map the original will-change-transform utility in local CSS.

2026-11-10: MineLink adds the Hanabi, Machi and Nebbia renderers from Folia v0.7.27, commit 4a545c96229664c0e07d4fb04971264e8d75fdd2. The source used for this revision is in upstream-0.7.27, under the same AGPL-3.0 license. MineLink uses its existing isolated focus host, playback clock, settings controls and resource teardown. Folia's standalone camera bar and offline Beat This!/HTDemucs analysis are outside this host. Nebbia's raindrop sprite includes its MIT license next to the source. The bundled AnimCJK stroke medians include their Arphic Public License and transformation notice under public/folia-full/licenses/nebbia-strokes.


2026-11-21: Focus Listening mounts Folia FloatingPlayerControls, ProgressBar, LyricsTimelineModal, PlayerBottomBarPositioner and settings-kit Tabs, PictureGrid, Row, Toggle, Slider and Button. MineLink maps playback, seek, queue, volume, positioning and display preferences to its existing state. The adapted upstream components include seek layout locking, keyboard focus in the isolated controls, accessible names and host visibility reporting. Folium mod slots are empty in MineLink. The style grid uses the bundled MineLink thumbnails and renders actual selected styles through the existing Folia stage. The original preview-window services are outside this build.

2026-11-21: Focus Listening also mounts upstream PanelShell, PanelHandle, TabDock, Segments and QuickTile from upstream-src/components/panelTab. The MineLink adapter in host/focus-panel.tsx supplies the track and controls, its queue, audio preferences and theme options. The original Folia shell measures and animates the mounted content. Source attribution and licensing are unchanged.
