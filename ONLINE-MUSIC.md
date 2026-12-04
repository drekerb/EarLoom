# Online discovery and homepage styles — 2026-10-21

Implemented requests:

1. Online discovery exists only in the home content. Sources enabled by the supplied configuration and implemented here: NetEase (wy), Kugou (kg), Kuwo (kw). QQ/Bilibili/Migu are visibly unavailable rather than pretending to work. The source configuration was copied from an external music client's local source configuration file without modifying that file.
2. The top search brings results to home and combines the existing local table with the selected online source. Local rows explicitly say 本地歌曲. Online records are stored separately from local tracks, and exact normalized title+artist matches or completed downloads receive a local badge. Near matches are not treated as confirmed duplicates.
3. Clicking a song no longer opens the playing scene automatically. Explicit cover/lyrics controls remain available.
4. Forest, ink and sand styles change home colors using CSS and the same DOM/resources. Preferences and home both expose the choices. Local preference persists.
5. Selected hearts are bright pink and online favorites persist per local account; home includes their own collection.

Online search adapters use the platform endpoints observed in the user's installed QingMusic desktop application. Standard-quality playback resolution uses https://musicserver.haitangw.cc/v1/music/resolve-url, also observed there. No application implementation, embedded account credentials, cookie or authentication bypass was copied. The public project https://github.com/kejichangqing/QingMusic only publishes documentation, license and line configuration; it does not implement the function names in the supplied JSON. This integration is independently implemented and depends on external service availability.

Playback is a ranged streaming proxy with a per-process signed native playback URL. The source catalog, resolved URLs and thumbnails have bounded caches. No second application, rendering library or model was added. Downloads stream to a temporary file in the selected directory, then move to a unique final name and enter the existing local library. The desktop folder picker persists its choice per account. NetEase lyrics and thumbnail cover are included when available. Downloads are limited to two concurrent jobs overall and one per account, with a 150 MB file limit and timeout. Browser playback uses the same authenticated proxy; directory choice is a desktop feature.

Validation:

- 82 unit/API checks passed; 5 optional checks skipped, including new account-isolation, filename/URL validation, download completion and failure cases.
- All 9 unified native desktop checks passed.
- Live NetEase search returned 20 results; native online audio opened and advanced. A 4,515,885-byte test download reached the isolated configured directory and played successfully as a local song.
- Live Kugou and Kuwo searches each returned 20 results and actual native playback succeeded.
- Native UI probes clicked the actual home/search/song/favorite/style controls: mixed local/online results appeared, song selection stayed on home, and favorite state changed. These probes exist only with MINELINK_DIAGNOSTICS.
- Style switching measured private working sets of 273.2, 268.6, 268.2 and 266.5 MB (forest, ink, sand, forest). JS heaps were about 4.8–5.2 MB. This is a specific test, not a memory cap or a substitute for summed working-set/GPU measurements.

Evidence: adjacent work/online-qa/verification.json, provider-checks.json, ui-verification.json, final-tests.txt. Test accounts/files were isolated from the original user library.

Limits: standard quality only; not every song is guaranteed playable/downloadable. Only NetEase lyric retrieval is implemented. This does not import the full QingMusic client or all its sources. A precise download badge requires an exact local match or a completed download made here.

## 2026-10-21 queue, downloads and library recovery

- Online selection uses the native player's temporary insertion operation, with saved insertion frames. Previous returns to the interrupted song; next resumes the original queue and mode. Single-repeat continues repeating the inserted song until explicit previous. Failed source resolution leaves the queue intact. Explicit play-next retains the current mode.
- Downloads display a themed directory prompt with an account-specific remember choice. Preferences allow restoring the prompt and selecting download and temporary-download directories. Temporary files stream to the configured cache directory, including cross-volume finalization, and are cleaned after success/failure.
- Local songs have right-click play/play-next and library-only versus physical-file removal. Physical removal uses the Windows recycle bin for the selected audio and exact same-stem lyric sidecars; shared audio is protected and shared folder art is retained. No original user file was deleted for verification.
- Icon buttons have themed delayed text hints, including the lyrics-stage control and window controls.
- The original 664-song guest library was preserved. The 2-song library was a different guest account, not deleted tracks. Desktop now honors an explicit preferred guest library; local guest libraries can be switched in preferences without merging/deleting their contents. Registered accounts are not overridden.

Validation: 98 ordinary checks: 93 passed, 5 optional skipped. The native EXE suite ran separately: all 10 checks passed, including insertion, play-next, minimize/restore, duplicate activation and complete exit. Native UI checks found the download/cache preference controls and right-click actions. The download prompt was inspected in the actual window (work/online-qa/download-prompt-review-2.png). The normal application was reopened and its UI reported libraryCount=664; exactly one main MineLink process remained. Evidence: work/online-qa/revision-tests.txt, revision-ui.jsonl and restored-library.jsonl.

## 2026-10-21 playlist browsing and global themes

- The home page now prioritizes online discovery. Playlist cards have actual platform cover images; opening one displays its cover, creator, description and compact song rows. Both Kugou and NetEase catalogs/details are integrated. Kugou discovery is repaginated into 12 distinct cards per page; song pages use the provider's actual offset/page. NetEase follows all public track IDs and requests the corresponding 30 song metadata entries rather than reusing its ten-song preview. A playlist can be saved per account and revisited from the saved-playlist section. Local playlists now derive their cover from a song in that playlist and have a cover/detail header.
- Recommended and searched songs use small square thumbnails, artist/name rows and round favorite/download actions. Kugou cover URLs normalize the provider's size placeholder, with a public song-cover lookup as fallback.
- Forest, ink, sand and new light themes share CSS variables across the window, sidebar, player, dialogs, menus and entrance. Theme persistence applies before the app paints. Select controls use keyboard-accessible rounded option menus; action buttons use pill or circular shapes.
- No renderer, model or canvas was added. Album art remains lazy-loaded, image payloads capped, playlist response caches bounded. Focus playback, temporary online insertion and original local accounts are preserved. Provider availability and song rights still determine actual playback/download availability; this does not implement platform account synchronization or all features of the separate Kugou client. Kuwo song search/playback remains available; its playlist catalog is not yet adapted.

Validation: 101 ordinary tests, 96 passed and 5 optional skipped; all 10 separately run native EXE checks passed. Actual native UI checks verified light window/player colors, loaded covers, distinct catalog/song pages, playlist detail, rounded selectors and the white close prompt. Live API checks verified playlist saving, image responses, online playback and return to the original local queue. Theme switching measured private working sets of approximately 271.5, 271.8, 282.1 and 281.7 MB for the isolated test library. These are measurements, not caps or GPU-memory figures. The app's existing summed working-set indicator includes shared pages and should not be equated with these private-memory samples.

Evidence under work/online-qa: playlist-theme-final-tests.txt, playlist-theme-evidence.json, playlist-api-evidence.json, theme-memory.json, playlist-white-home.png, playlist-white-close.png. The normal original library contained 662 songs before and after this work, reflecting the user's intervening removals. Only one normal main application is left running.

## 2026-10-21 settings, lyric emphasis and online artwork

Added persisted settings for download/lyric directories, artist/album grouping, filenames, 1–3 concurrent downloads, editable global/media hotkeys, window and desktop lyric appearance, lyric docking above the Windows taskbar, audio output, fades, five-band EQ, visual quality/back design and request timeouts/retries. Tray actions expose playback, lyrics, locking and preferences. Taskbar docking is a lyric window above the taskbar, not text injected into Windows taskbar. Video renderer and automatic update services are not implemented.

Online artwork now uses the online image endpoint in the transport, queue, 3D front/back and lyric view. The back includes subdued cover texture, thumbnail/record and metadata. Fixed the opaque front container that previously hid the rotated back. Particle buffers are bounded by quality and released when inactive.

Lyrics emphasize the current glyph against sung/unsung text, with theme-aware colors. Genuine word timestamps remain authoritative; ordinary line LRC uses a clearly labeled weighted estimate and cannot guarantee precise syllable alignment. Desktop lyrics share the playback clock and styling. Download commits reserve unique filenames without overwriting existing music. Custom-directory exported lyrics are not yet included in the existing same-stem audio-sidecar recycle operation.

Validation: 105 ordinary tests: 100 passed, 5 optional skipped; all 10 separate native executable checks passed. Native UI checks verified 10 preference categories, live controls, loaded online artwork, changing current glyphs, desktop styling/docking and library preservation. Visually inspected the repaired back in work/online-qa/fixed-cover-back-2.png. Isolated scene sample: private RAM 235.9 MB, dedicated GPU memory 141.9 MB, shared GPU memory 22.7 MB. Measurements are not caps and differ from the summed working-set badge.

The normal application was restored with 662 original library songs and exactly one main process. Evidence: work/online-qa/settings-tests-final.txt, settings-native-evidence.json, desktop-settings-evidence.json and settings-restored-library.jsonl. No original music file was deleted during verification.

## 2026-10-21 listening entries, online lyrics and minimal background

Home has explicit Record Roaming (唱片漫游), Focus Listening and Minimal Background entries. Removed the native fullscreen title and suppress native button titles when showing themed hints, preventing duplicate white tooltips.

Implemented lyric retrieval for Kugou (KRC word offsets, with LRC fallback), Kuwo timed lines and NetEase timed LRC. Catalog refresh preserves fetched lyrics and enriched artwork. Concurrent lyric fetches coalesce, and renderer adoption ignores stale track responses. Real native playback verified the home scene/focus entries and current glyphs in Kugou 情歌. NetEase 素颜 and Kuwo 晴天 returned timed lyrics; provider availability still applies.

Window-local and global shortcut settings are separate, independently editable and resettable. Default global playback uses Alt+F5, Alt+Left/Right, Alt+Up/Down, following the supplied Kugou reference; local playback uses Space, Ctrl+Left/Right, arrows for seeking/volume. Actual remapped Ctrl+Alt+F8 changed tracks through Windows while minimal mode was active; remapped Ctrl+Shift+J changed tracks inside the renderer. Inputs suppress playback shortcuts; registered global chords do not double-fire locally. Fixed the entry guard that had blocked global keys in minimal mode.

Minimal mode saves playback state, closes the full app and relaunches a single headless instance using the existing Windows system audio host. It starts no browser renderer, canvas, artwork or lyric window; the basic tray, global play/skip/volume keys and playback modes remain. The tray and duplicate activation restore the full app through the same serialized restart. Short restart gaps are possible. Audio uses the system default output; browser EQ/fades and custom output are omitted in this mode. Online stream playback, next-track, single repeat, shuffle and restoration were verified. Original mode/queue/history rules are unchanged. The native host accepts HTTP audio URLs and exits with the parent/control pipe.

Memory sample includes all MineLink processes plus MineLink.Host: private working set 68.1 MB, private commit 143.2 MB. The raw per-process evidence is work/online-qa/minimal-memory-final.json. The application badge sums full working sets, including repeated shared pages, and is not equivalent to Task Manager's private-working-set memory column. This is a measured sample, not an enforced all-files 150 MB ceiling. No working-set trimming or artificial memory cap was used.

Validation: 110 ordinary checks, 105 passed, 5 optional skipped; all 10 separate native executable checks passed. Additional actual UI/keyboard/system-audio tests are recorded in work/online-qa/modes-final-ui-evidence.json, modes-evidence.json, modes-native-tests.txt and modes-tests-final.txt. Screenshots: modes-home.png and hotkeys-split.png. All testing used the isolated library; no original music file was modified/deleted.

## 2026-10-21 hotkey recording error correction

Shared one key-event conversion between capture and local runtime dispatch. Extended validated accelerator support to Space combinations, F1–F24 (including standalone global function keys), Enter, Home/End, page/navigation and common punctuation. Physical letter/digit keys remain stable under shifted layouts. Repeat/composition events cannot submit repeated saves. Invalid, reserved and same-scope duplicate combinations now produce actionable status-400 messages and retain the previous binding, rather than a generic server error. Global bare typing keys require a modifier. Registration failures report system reservation/other-application conflicts, and editing/blur refreshes registration status without claiming unavailable keys are ready.

Validation: 112 ordinary checks, 107 passed, 5 optional skipped; final 12 targeted checks passed after status-display adjustment. Isolated real desktop API verified four valid combinations save and register, and four rejected combinations return specific errors without changing the old binding. Actual Windows Ctrl+Alt+F13 input advanced the native player. Evidence: work/online-qa/keyfix-tests.txt, keyfix-api-evidence.json. Normal user settings/music were not used for test remapping.

## 2026-10-22 connected navigation, lyric visibility and download state

Fixed the obsolete higher-specificity transparent lyric fill that masked the active line. Active glyph fill now follows each glyph's actual color; current-glyph shadow is reduced to 1 px for clarity. Native diagnostics verified opaque color/fill equality for 7 Years at 1:29. Track adoption clears prior lyrics before changing metadata to avoid briefly displaying another song's text.

Escape closes the top ordinary dialog first; lyrics/focus/record playback return to the discovery hall, and online playlist details return to the playlist catalog. Focus back also returns to the hall. Every scene close explicitly deactivates focus before navigating, and hall return clears selected playlist/search state. Actual native checks verified lyric Escape, focus Escape and playlist Escape. Early UI probe attempts missed a mode transition; the focused follow-up checks passed and the diagnostics are retained.

A chosen download folder is the shared default across discovery and settings. A separate explicit always-ask option remains available. Legacy default ask rows no longer override a previously selected folder. The prompt can use the displayed current path directly or change it, and an online context menu closes before opening the prompt to avoid layered dialogs. Tests verify folder selection, explicit prompting and account isolation.

Local song menus show their actual file path via an owned-track, local-only endpoint and offer Open Containing Folder through Electron's shell. Native UI verified the displayed path. No arbitrary client-supplied path is accepted for revealing files.

Completed the earlier pending exported-lyric deletion link for new downloads: record the exact path and content hash of lyric files created by this app, include unchanged registered sidecars in recycle operations, preserve files replaced/edited later and sidecars shared by another record. Existing untracked files are not guessed. An isolated download test verified actual sidecar registration; no original user file was deleted.

Validation: 114 ordinary checks, 109 passed and 5 optional skipped; an additional new sidecar-export test passed with all 12 download/deletion checks. The first native run had a transient minimize-sleep assertion failure; the unchanged rerun passed all 10 executable checks. Evidence: work/online-qa/connected-tests.txt, connected-native-tests.txt, connected-native-tests-recheck.txt, connected-evidence.json and connected-ui.jsonl. Only one normal main application remains; isolated test instances exited.
