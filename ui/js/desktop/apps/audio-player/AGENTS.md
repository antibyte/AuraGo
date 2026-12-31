# Music Player

## Purpose

Play audio files in a native window with a library, cover art, live visualization and system media keys. The app id is `audio-player`; the WebAmp launcher is the separate app `music-player`.

## Ownership

- Files in `ui/js/desktop/apps/`: `audio-player*.js`. Styles in `ui/css/`: `desktop-app-audio-player.css`.

## Local Contracts

- `audio-player` is the native window for audio files. It is not the WebAmp launcher (`music-player`) and it never opens the gallery lightbox. Style: `css/desktop-app-audio-player.css`, prefix `vd-player`. The module loader lists the scripts in order: kit, tags, library, viz-signal, viz-gl, viz-cosmos, viz-matter, viz-worlds, viz-shapes, visualizer, eq, engine, list, wave, views, panels and `audio-player.js` last. `audio-player-visualizer-2d.js` and `audio-player-analysis-worker.js` load on demand by URL.
- `audio-player.js` owns the shell: queue, transport, stage, cinema mode, menus, shortcuts, media session and the saved session. `-views.js` draws the library pages, `-panels.js` the four tabs (queue, lyrics, sound, visuals), `-list.js` the virtual song list, `-wave.js` the waveform seek bar. Settings live in `aurago.audio-player.prefs.v1`.
- `audio-player-library.js` scans `Music` (all subfolders), reads tags in a small worker queue and caches tags, covers, analysis and play counts in IndexedDB `aurago-audio-player`. Playlists are plain `Music/Playlists/*.m3u8` files; `Favorites.m3u8` holds the favorites; lyrics are saved as `.lrc` next to the song. A playlist that could not be read keeps `paths = null` and must never be written back (`readable()`), and entries without a file stay in the list.
- A song object carries its track number in `track`; queue entries wrap the song as `{ track }`. Test for `path` to tell them apart.
- After importing one or more files, rescan even when a later file fails. Let a listing started before the import finish first. Verify `TestDesktopAudioPlayerPartialImportBrowser`.
- `audio-player-engine.js` plays on two `<audio>` decks for gapless joins and crossfades; the audible one carries `data-live`. Graph: deck, loudness, fade, EQ, effects (only while used), analyser, volume. `audio-player-eq.js` owns the 8-band chain, the presets, the response curve and the saved profiles (`aurago.audio-player.eq.v1`, at most 24).
- `audio-player-visualizer.js` controls ten WebGL2 scenes (`MODES`). The `-viz-*.js` files register a scene with `AudioPlayerGL.scene(id, factory)`; shared passes, noise, bloom and the GPU budget live in `-viz-gl.js`, the beat and band analysis in `-viz-signal.js`. Quality `auto` refuses software rendering and falls back to the 2D renderer, whose flat modes map through `FLAT_MODES`. Chrome ignores `failIfMajorPerformanceCaveat` without a graphics card, so `createKit` reads the renderer name from a spare canvas before the real one gets a context. Shaders are our own; do not paste third-party code. A new scene needs a `mode_*` text in all languages and a picture `ui/img/audio-player/<mode>.webp` (320x180).
- Only visible playback with motion enabled drives the frame loop. `data-animations="false"` and `prefers-reduced-motion` show a still picture; for the latter the stage offers a start button (`forceMotion`). Pausing lets the scene come to rest. Hidden and minimized windows stop drawing without stopping audio. `--pl-pulse` is written only on `.vd-player-glow`, and nothing over the canvas may use `backdrop-filter`.
- Media events publish idle/paused/playing/buffering/ended/error through the shared owner registration. Return asynchronous transport results, retain priority 60 and prevent late events or promises from claiming ownership after disposal.
- Visible copy uses `desktop.audio_player_*` keys across all 16 locales. Verify `node scripts/test-audio-player-eq.mjs`, `npm run check:ui`, and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestAudioPlayer|TestDesktopAudioPlayer.*Browser'`.

## Work Guidance

## Verification

## Child DOX Index

None.
