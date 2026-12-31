# Live Speech

## Purpose

Talk with AuraGo through a realtime voice session.

## Ownership

- Files in `ui/js/desktop/apps/`: `live-speech*.js`. Styles in `ui/css/`: `desktop-app-live-speech.css`.

## Local Contracts

- `live-speech.js` mounts the shared realtime-speech panel on the desktop in a
  compact window (preset 440×520, min 340×460 in
  `window-shell-runtime.js`; panel mounted with `compact: true`).
  The desktop header's speaker control lives beside the FX toggle and opens
  the shared audio settings dialog; pass its `[data-live-speech-audio-controls]`
  host through the mount `audioControls` option.
  The shared panel places its animated persona beside wrapping, scrollable
  captions; small windows scroll vertically. Avatar disposal uses the existing
  panel unmount and preserves `keepSession`. The decorative FX remain separate
  from the avatar and never control its mouth from microphone levels.
  OpenAI, xAI, and Gemini stay on their existing streaming adapters. Speech
  Lab is a keyless `local_s2s` profile that transcribes and speaks through
  the managed or external s2s container. The app shows
  `/api/desktop/integrations/speech-lab/status` and may start a managed
  container through `/api/desktop/integrations/speech-lab/deployment/start`.
  Load the `chat` translation section with `live-speech` for the shared
  panel and audio controls even when the chat has never opened.
  Use the shared panel's `speechLabCanStart` for the status response, including
  models available on demand. Keep a selected starting or unverified profile
  visible with session start disabled. Always allow stopping an active session.
  Reject older status responses after decoding their body and on disposal.
  `live-speech-fx.js` loads before `live-speech.js` and renders the
  audio-reactive background canvas (`window.LiveSpeechFX.create`, per-window
  instance with `setEnabled`/`dispose`, FX toggle persisted under
  `aurago.desktop.livespeech.fx`). On the transparent canvas it draws aurora
  blobs, a rotating radial voice halo with a pulsing orb and speech-onset
  ripples, an oscilloscope ribbon from the real microphone waveform, and a
  full-width bottom spectrum equalizer with peak-hold caps; the panel and
  header turn glass while it runs (see the material note below), so the
  visualisation shows through the compact window. Reactivity comes from the
  runtime `level` event (mic RMS emitted by `RealtimeAudioGate`), the local
  microphone taps `getInputSpectrum()` / `getInputWaveform()` (the gate's
  analyser tap on the browser input at 70 Hz–8 kHz log bands and its rolling
  frame buffer for every input mode, delegated by the runtime; display-only,
  never sent anywhere) and the optional adapter output taps
  `getOutputLevel()` / `getOutputSpectrum()` (PCMPlayer for Gemini/xAI,
  zero-gain MediaStream tap for OpenAI, MediaElement tap for Speech Lab);
  without a tap the FX fall back to RMS-shaped bars. The FX must keep its
  pooled particles, DPR cap, and `prefers-reduced-motion` static fallback,
  and must never feed the avatar mouth. Verify `node --check` on the touched
  modules, `node scripts/test-live-speech-fx.mjs`,
  `node scripts/test-realtime-speech.mjs` and
  `go test ./ui -run TestDesktopLiveSpeechLoadsSpeechLabProvider`.

### App theme bridge

- Live Speech canvas FX stay decorative; the lab panel and realtime surface
  use `--vd-theme-panel-bg`. While the FX run, `live-speech.js` puts
  `is-fx-on` on `.vd-live-speech-app` and the header, lab panel and realtime
  panel turn glass over the canvas (`color-mix` of the `--vd-mat-*` card/bar
  tokens with `backdrop-filter` blur, denser in the light scheme); with the
  FX off they are opaque again.

### Texts and formats

- `live-speech.js` - Desktop Live Speech. Missing-host throws reuse
  `desktop.load_failed` via `text(key)` with no fallback. Loaded
  lazily. Exposes `window.LiveSpeechApp`.

## Work Guidance

## Verification

## Child DOX Index

None.
