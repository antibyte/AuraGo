# Synth Studio Retro Speech — Plan 5: Speech Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the ninth Synth Studio workspace mode, the Speech tab (Alt+9). It speaks and sings text through the three retro chips. It plays live syllables from the test keyboard, from MIDI and from speech tracks. It exports the spoken text as a mono WAV and opens Arrange speech clips for editing.

**Architecture:** The tab is one UMD panel (`synth-studio-speech.js`) plus three UMD parts (`-voice`, `-strip`, `-keys`). They are bundled as `synth-studio-speech.bundle.js` and lazy-loaded after the speech host. The host gains a dependency-injected live-note engine (`createLive` → `live()`), `speak()` and `encodeWavMono()`. The audio engine gains `playBuffer()`, which plays one-shot buffers on its own buses, so engine `stop()`/`panic()` leave them alone. `synth-studio.js` wires the mode like SID: `ensureSpeech()`, the six mutual-exclusion places, keyboard ownership, live routing in `noteOn`/`audition`, and "Open in Speech tab" in the Arrange clip bar.

**Tech Stack:** Vanilla browser JavaScript (UMD modules, Web Audio, `localStorage`), CSS, Node 20+ test script (`node:assert/strict`, `node:vm`), Go + rod browser test (controller only), `scripts/build-ui-bundles.js`.

**Binding inputs:** plan 0 (`plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

| File | Create / modify | Responsibility |
|---|---|---|
| `ui/js/desktop/apps/synth-studio-audio.js` | Modify | `playBuffer(track, buffer, { fadeIn, gain })` on its own bus map (Task 1) |
| `ui/js/desktop/apps/synth-studio-speech-host.js` | Modify (plan 4 file) | `liveRenderer`, `createLive`, `live`, `speak`, `encodeWavMono`, `LIVE_MIN_HEAD_MS` (Task 2) |
| `ui/js/desktop/apps/synth-studio-speech-keys.js` | Create | Test keyboard markup, computer-key map (SID layout), `typing()` (Task 3) |
| `ui/js/desktop/apps/synth-studio-speech-voice.js` | Create | Voice normaliser, chip cards, knob markup and value format (Task 3) |
| `ui/js/desktop/apps/synth-studio-speech-strip.js` | Create | Syllable strip markup, phonemes text, validation, inline `[...]` write-back (Task 3) |
| `ui/js/desktop/apps/synth-studio-speech.js` | Create | The Speech tab panel (`window.SynthStudioSpeech`), ViewContext consumer (Task 4) |
| `ui/css/desktop-app-synth-studio-speech.css` | Modify (plan 4 file) | Section `/* ---- plan 5: Speech tab ---- */`: mode rules and tab styles (Task 4) |
| `ui/js/desktop/apps/synth-studio-workspace.js` | Modify | Mode `speech`, workbench section, toggle, `isSpeech` (Task 5) |
| `ui/js/desktop/apps/synth-studio.js` | Modify (shared) | `ensureSpeech`, mutual exclusion, Alt+9, keyboard ownership, live routing, clip bar button, new speech track (Task 5) |
| `scripts/build-ui-bundles.js` | Modify (shared, dirty) | Speech bundle entry (Task 6) |
| `ui/js/desktop/bundles/synth-studio-speech.bundle.js` | Create (generated) | The bundle (Task 6) |
| `ui/js/desktop/core/module-loader.js` | Modify (shared) | Bundle after the host (Task 6) |
| `scripts/test-synth-studio-registration.mjs` | Modify (shared) | Script list gains the bundle (Task 6) |
| `ui/lang/desktop/*.json` (16) | Modify (shared) | 29 plan-5 keys; Alt+1–8 → Alt+1–9 (Task 7) |
| `scripts/test-synth-studio-speech.mjs` | Modify (shared) | Node section `p5Panel` (Tasks 1–7) |
| `ui/desktop_synth_studio_browser_test.go` | Modify (shared) | Bundle script and the plan-5 part of the SPEECH block (Task 8) |
| `C:\disposable\speech\p5-preflight.mjs`, `p5-i18n.json`, `p5-merge-i18n.mjs`, `keep-hunk.mjs`, `own.patch` | Scratch | Not committed |

Roster: a maker-agent implements each task. A test-agent runs the test commands; it cannot edit files. One reader-agent does one combined review after Task 8. The controller runs the browser test.

---

## Pre-flight (no commit)

Plan 5 depends on plan 4. Plan 4 was not written when this plan was written, so plan 5 anchors on quoted text, not line numbers. This pre-flight checks every anchor once.

- [ ] **Step 1: Confirm that plans 1–4 landed**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git log --oneline -60 | Select-String '\(speech\)'
```

Expected: commits from plans 1–4, for example `feat(speech): ...` lines that mention Arrange, the host and the model. If no plan-4 commit is listed, stop and report.

- [ ] **Step 2: Make sure the scratch folder and `keep-hunk.mjs` exist**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; New-Item -ItemType Directory -Force C:\disposable\speech | Out-Null; Test-Path C:\disposable\speech\keep-hunk.mjs
```

Expected: `True`. If it prints `False`, write `C:\disposable\speech\keep-hunk.mjs` with the file-write tool, with exactly this content (plan 0 §5):

```js
// keep-hunk.mjs <file> <marker-regex> <out.patch>: writes the hunks of `git diff -- <file>` whose changed lines match the marker.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [file, marker, out] = process.argv.slice(2);
if (!file || !marker || !out) { console.error('usage: node keep-hunk.mjs <file> <marker-regex> <out.patch>'); process.exit(2); }
const re = new RegExp(marker);
const diff = execFileSync('git', ['-c', 'core.quotepath=off', 'diff', '--no-color', '-U3', '--', file], { encoding: 'utf8' });
const head = [], hunks = [];
let cur = null;
for (const line of diff.split('\n')) {
  if (line.startsWith('@@')) { cur = [line]; hunks.push(cur); }
  else if (cur) cur.push(line);
  else head.push(line);
}
const changed = (h) => h.slice(1).filter((l) => (l.startsWith('+') || l.startsWith('-')));
const keep = hunks.filter((h) => changed(h).some((l) => re.test(l)));
if (!keep.length) { console.error('no hunk matches ' + marker); process.exit(1); }
const mixed = keep.filter((h) => changed(h).some((l) => !re.test(l))).length;
writeFileSync(out, head.join('\n') + '\n' + keep.map((h) => h.join('\n').replace(/\n+$/, '')).join('\n') + '\n');
console.log('kept ' + keep.length + ' of ' + hunks.length + ' hunks; ' + mixed + ' kept hunks also change unmarked lines - read git diff --cached');
```

- [ ] **Step 3: Write and run the anchor check**

Write `C:\disposable\speech\p5-preflight.mjs` with the file-write tool:

```js
// SPDX-License-Identifier: MIT
// p5-preflight.mjs: checks the anchors plan 5 edits after plan 4 landed. Prints "preflight: ok" or the problems.
import { readFileSync, existsSync } from 'node:fs';
const R = 'C:/Users/Andi/Documents/repo/AuraGo/';
const read = rel => readFileSync(R + rel, 'utf8').replace(/\r\n/g, '\n');
const count = (text, needle) => text.split(needle).length - 1;
const problems = [];
const once = (text, needle, where) => { const n = count(text, needle); if (n !== 1) problems.push(where + ': expected exactly one ' + JSON.stringify(needle) + ', found ' + n); };
const none = (text, needle, where) => { if (text.includes(needle)) problems.push(where + ': unexpected ' + JSON.stringify(needle)); };

const host = read('ui/js/desktop/apps/synth-studio-speech-host.js');
for (const s of ['function createRenderer(', 'function renderer(', 'function parse(', 'function ti99(', 'function audioBufferOf(', 'function ready(', 'const LIMITS', 'const RATE']) once(host, s, 'host');
for (const s of ['function live(', 'function speak(', 'function encodeWavMono(', 'function createLive(', 'LIVE_MIN_HEAD_MS']) none(host, s, 'host');
console.log('host liveRenderer: ' + (host.includes('function liveRenderer(') ? 'present' : 'absent'));
console.log('host tail (the public return object):');
console.log(host.trimEnd().split('\n').slice(-16).join('\n'));

const app = read('ui/js/desktop/apps/synth-studio.js');
for (const s of [
  "sid: 'shortcuts_sid' };",
  'let workspace, composer, stage, strudel, rb338, tracker, sid, parameterGesture = null;',
  'onSpeechClip: renderSpeechClip,',
  '                composer?.refresh();\n                stage?.refresh();\n                window.SynthStudioControls?.upgradeAll?.(root);',
  '            onSid: active => { if (active) ensureSid(); sid?.activate?.(active); }',
  'beforePlay: () => { rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); generation++;',
  'beforePlay: () => { generation++; strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); composer?.stop();',
  'composer?.stop(); rb338?.stop?.(); sid?.stop?.(); if (playing)',
  'composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); if (playing)',
  '        if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });',
  '            stage?.refresh();\n            strudel?.refresh();',
  '        function loadProject(p) {',
  '            strudel?.stop(); rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.();\n            if (disposed || busy) return;',
  '            strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); generation++;',
  '        async function audition(pitch = 60, instrument) {\n            if (stage?.active()) return;\n',
  "            if (String(instrument || '').startsWith('speech-') || (!instrument && (isSpeechTrack(track()) || (!track() && String(selectedInstrument).startsWith('speech-'))))) return;\n",
  "note.release = t.instrument === 'speech' ? null : audio.noteOn(t, pitch, velocity);",
  '        function recordTick(time) {',
  "'7': 'tracker', '8': 'sid' };",
  '            if (workspace.isSid?.()) return;',
  'sid?.dispose?.(); sdRelease?.(); sdRelease = null;',
  '            sid: () => sid\n        };',
  'const isSpeechTrack = ',
  'function renderSpeechClip('
]) once(app, s, 'synth-studio.js');
once(app, 'note.release = ', 'synth-studio.js');
for (const s of ['function ensureSpeech(', 'speechNoteOn', 'speechAudition', 'spLive']) none(app, s, 'synth-studio.js');
const rec = read('scripts/test-synth-studio-recording.mjs');
for (const s of ["const names = ['utf8ByteLength', 'position', 'stop', 'panic', 'recordTick', 'stopForRecordingLimit', 'eventBytes', 'noteOn', 'noteOff', 'controller', 'startRecording', 'finishRecording'];", 'return { startRecording, noteOn, controller, finishRecording }; }', '            noteOn: () => () => {},', "composer: null, stage: null, notice(){}, storageState: {}, live: new Map(), errors: [], playCalls: 0,", "console.log('Synth Studio recording-boundary checks passed.');"]) once(rec, s, 'recording test');
none(rec, 'speechNoteOn', 'recording test');
console.log('noteOn release line: ' + (app.split('\n').find(l => l.includes('note.release = ')) || '(missing)').trim());
console.log('audition now:');
console.log(app.slice(app.indexOf('        async function audition('), app.indexOf('        function recordTick(time) {')).trimEnd());

const ws = read('ui/js/desktop/apps/synth-studio-workspace.js');
for (const s of ["'tracker', 'sid'];", "tracker: 'tracker', sid: 'sid' };", '        let sdActive = false;\n', "                if (started && typeof options.onSid === 'function') options.onSid(sdOn);\n            }\n", '            sid,\n            welcome,', '            isSid: () => sdActive,']) once(ws, s, 'workspace');

const audio = read('ui/js/desktop/apps/synth-studio-audio.js');
for (const s of ['    const audioSources = new Set();\n', '\n    function dispose() {\n', 'scheduleNote, noteOn, addController, panic,']) once(audio, s, 'audio');
none(audio, 'playBuffer', 'audio');

const editor = read('ui/js/desktop/apps/synth-studio-editor.js');
for (const s of ['data-rs-clipbar', 'onSpeechClip']) if (!editor.includes(s)) problems.push('editor: missing ' + s);

const go = read('ui/desktop_synth_studio_browser_test.go');
for (const s of ['// ---- SPEECH ----', '// ---- SPEECH end ----', '"/js/desktop/apps/synth-studio-speech-host.js", "/js/desktop/apps/synth-studio.js"', 'desktop-app-synth-studio-speech.css']) once(go, s, 'browser test');

const loader = read('ui/js/desktop/core/module-loader.js');
once(loader, "'/js/desktop/apps/synth-studio-speech-host.js', '/js/desktop/apps/synth-studio.js'", 'module-loader');
none(loader, 'synth-studio-speech.bundle.js', 'module-loader');
once(read('scripts/test-synth-studio-registration.mjs'), "'/js/desktop/apps/synth-studio-speech-host.js',", 'registration test');
const bundles = read('scripts/build-ui-bundles.js');
once(bundles, "      'ui/js/desktop/apps/synth-studio-sid.js'\n    ]\n  },\n", 'build-ui-bundles');
none(bundles, 'synth-studio-speech', 'build-ui-bundles');

if (!existsSync(R + 'ui/css/desktop-app-synth-studio-speech.css')) problems.push('missing ui/css/desktop-app-synth-studio-speech.css');
else none(read('ui/css/desktop-app-synth-studio-speech.css'), 'plan 5', 'speech CSS');

const test = read('scripts/test-synth-studio-speech.mjs');
once(test, 'async function main()', 'speech test');
once(test, 'await p4Arrange();', 'speech test');
none(test, 'p5Panel', 'speech test');

const model = read('ui/js/desktop/apps/synth-studio-model.js');
for (const s of ['SPEECH_CHIPS', 'SPEECH_DEFAULTS']) if (!model.includes(s)) problems.push('model: missing ' + s);
const en = read('ui/lang/desktop/en.json');
for (const k of ['rs_engine_failed', 'rs_lang', 'rs_lang_en', 'rs_lang_de', 'rs_chip_unavailable', 'rs_clip_too_long', 'rs_instrument', 'rs_chip_ti99']) if (!en.includes('"synthStudio.' + k + '"')) problems.push('en.json: missing plan 4 key ' + k);
none(en, '"synthStudio.mode_speech"', 'en.json');
for (const f of ['synth-studio-speech.js', 'synth-studio-speech-voice.js', 'synth-studio-speech-strip.js', 'synth-studio-speech-keys.js']) if (existsSync(R + 'ui/js/desktop/apps/' + f)) problems.push('already exists: ' + f);
if (!existsSync('C:/disposable/speech/keep-hunk.mjs')) problems.push('missing C:/disposable/speech/keep-hunk.mjs (Step 2)');

if (problems.length) { console.log('preflight: PROBLEMS'); for (const p of problems) console.log(' - ' + p); process.exit(1); }
console.log('preflight: ok');
```

Run it:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p5-preflight.mjs; "exit $LASTEXITCODE"
```

Expected:
- a line `host liveRenderer: present` (plan 4 ships it; Task 2 does not add its own copy);
- the last 16 lines of the host, ending with the factory's public `return { ... };` and the UMD close;
- `noteOn release line: note.release = t.instrument === 'speech' ? null : audio.noteOn(t, pitch, velocity);` (plan 4's silent speech guard, inline because the recording test extracts `noteOn`);
- the current `audition` function;
- `preflight: ok`;
- `exit 0`.

Read the printed `audition`. It must hold plan 4's single silent speech guard line (the pre-flight list checks its exact text) and nothing else new. If plan 4 changed anything else in it, stop and report. If the script prints `preflight: PROBLEMS`, stop and report the list.

- [ ] **Step 4: Note which shared files carry other sessions' changes**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --short -- scripts/build-ui-bundles.js ui/js/desktop/core/module-loader.js ui/js/desktop/apps/synth-studio.js ui/desktop_synth_studio_browser_test.go scripts/test-synth-studio-registration.mjs scripts/test-synth-studio-speech.mjs ui/lang/desktop
```

Expected: at least ` M scripts/build-ui-bundles.js` (another session's line). Every listed file is "dirty" for the shared-file protocol. Each task checks again right before its own edit, because other sessions commit in this checkout.

---

### Task 1: Audio engine `playBuffer`

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-audio.js:404` (after `const audioSources = new Set();`), `:946` (insert above `function dispose() {`), `:984` (return object). (Line numbers corrected 2026-12-16 for plan 4's code.) Plan 4 moves these lines by a few; anchor on the quoted text.
- Modify: `scripts/test-synth-studio-speech.mjs` (new `p5Panel` section directly above `async function main()`; one call line after `await p4Arrange();`)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Shared-file check before the edit:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `0` (clean). `1` means dirty: stage with the keep-hunk protocol in Step 5.

Insert this block directly above the line `async function main()` in `scripts/test-synth-studio-speech.mjs`:

```js
// ---- p5Panel (plan 5): Speech tab ----
// Self-contained helpers (own imports), so this section does not depend on the helpers of other sections.
const P5_URL = import.meta.url;

async function p5Deps() {
  const [{ default: assert }, fs, vm, path, url, nodeModule] = await Promise.all([
    import('node:assert/strict'), import('node:fs'), import('node:vm'), import('node:path'), import('node:url'), import('node:module')
  ]);
  const root = path.resolve(path.dirname(url.fileURLToPath(P5_URL)), '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  const nodeRequire = nodeModule.createRequire(P5_URL);
  // UMD loader: module/exports for the module, a require that resolves './x.js' next to the module.
  const umd = rel => {
    const mod = { exports: {} };
    const req = spec => (spec.startsWith('./') ? umd(path.posix.join(path.posix.dirname(rel), spec.slice(2))) : nodeRequire(spec));
    new Function('module', 'exports', 'require', read(rel))(mod, mod.exports, req);
    return mod.exports;
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  return { assert, fs, vm, path, root, read, umd, esc, settle };
}

async function p5PlayBuffer(d) {
  const { assert, vm, read } = d;
  class Param {
    constructor(v) { this.value = v; this.calls = []; }
    cancelScheduledValues(t) { this.calls.push(['cancel', t]); }
    setValueAtTime(v, t) { this.value = v; this.calls.push(['set', v, t]); }
    linearRampToValueAtTime(v, t) { this.value = v; this.calls.push(['ramp', v, t]); }
    setTargetAtTime(v) { this.value = v; }
  }
  class FakeNode {
    constructor(kind) { this.kind = kind; this.gain = new Param(1); this.calls = []; this.targets = []; this.buffer = null; this.onended = null; }
    connect(target) { this.targets.push(target); return target; }
    disconnect() { this.targets = []; }
    start(...args) { this.calls.push(['start', ...args]); }
    stop(...args) { this.calls.push(['stop', ...args]); }
  }
  const sources = [], gains = [], buses = [];
  let ctx = null;
  class FakeContext {
    constructor() { this.currentTime = 1; this.state = 'running'; this.destination = new FakeNode('destination'); ctx = this; }
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createBufferSource() { const n = new FakeNode('source'); sources.push(n); return n; }
    createGain() { const n = new FakeNode('gain'); gains.push(n); return n; }
  }
  const voices = {
    DEFAULT_PARAMS: { tone: 0.5, resonance: 0, drive: 0, attack: 0.01, release: 0.3, reverb: 0.1, delay: 0 },
    clamp(value, min, max, fallback) { const n = Number(value); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback; },
    operatorsFor() { return []; },
    voiceReleaseSeconds() { return 0.008; },
    makeMix() { return { master: { gain: new Param(0.78) } }; },
    createTrackBus(_context, _mix, track) { const bus = { input: new FakeNode('bus'), trackId: track.id, instrument: track.instrument }; buses.push(bus); return bus; },
    updateTrackBus() {},
    updateTrackParameter() {},
    scheduleMetronome() {},
    createVoice() { throw new Error('playBuffer must not create synth voices'); },
    disposeVoice() {},
    releaseVoice() {},
    makeTrackState() { return { voices: new Set(), pending: [], sustain: false, bend: 0, mod: 0 }; },
    applyController() {},
    releaseTrackState() {}
  };
  const sandbox = { console, AudioContext: FakeContext, SynthStudioVoices: voices, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('ui/js/desktop/apps/synth-studio-audio.js'), sandbox);
  const audio = sandbox.SynthStudioAudio.create({});
  assert.equal(typeof audio.playBuffer, 'function', 'the audio engine exposes playBuffer');
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, what + ': ' + a + ' is not ' + b);
  const buffer = { duration: 0.5, length: 22050, numberOfChannels: 1, sampleRate: 44100 };
  assert.equal(audio.playBuffer(null, null), null, 'no buffer plays nothing');
  assert.equal(audio.playBuffer(null, { duration: 0 }), null, 'an empty buffer plays nothing');

  const preview = audio.playBuffer(null, buffer, { fadeIn: 0.01 });
  assert.ok(preview && typeof preview.stop === 'function', 'playBuffer returns a handle');
  assert.equal(buses.length, 1, 'one bus for the preview track');
  assert.equal(buses[0].trackId, 'speech-preview');
  assert.equal(buses[0].instrument, 'speech');
  const src = sources[0], amp = gains[0];
  assert.equal(src.buffer, buffer);
  assert.equal(src.targets[0], amp, 'the source feeds its own gain node');
  assert.equal(amp.targets[0], buses[0].input, 'the gain node feeds the track bus input');
  assert.equal(src.calls[0][0], 'start');
  near(src.calls[0][1], 1.004, 'start time');
  assert.deepEqual(amp.gain.calls.map(c => c[0]), ['set', 'ramp'], 'a fade-in ramps up from silence');
  assert.equal(amp.gain.calls[0][1], 0);
  assert.equal(amp.gain.calls[1][1], 1);
  near(amp.gain.calls[1][2], 1.014, 'fade-in end');
  near(preview.endTime, 1.504, 'end time');

  audio.stop();
  audio.panic();
  assert.ok(!src.calls.some(c => c[0] === 'stop'), 'engine stop() and panic() leave playBuffer sources alone');
  ctx.currentTime = 1.2;
  preview.stop(0.01);
  const stopCall = src.calls.find(c => c[0] === 'stop');
  assert.ok(stopCall, 'handle.stop stops the source');
  near(stopCall[1], 1.212, 'stop time after the fade');
  const ramp = amp.gain.calls[amp.gain.calls.length - 1];
  assert.equal(ramp[0], 'ramp');
  assert.equal(ramp[1], 0);
  near(ramp[2], 1.21, 'fade-out end');
  near(preview.endTime, 1.212, 'end time after stop');

  const track = { id: 'speech-track', name: 'Speech', instrument: 'speech', volume: 0.8, pan: 0, mute: false, solo: false, params: {}, clips: [] };
  assert.equal(audio.playBuffer({ ...track, id: 'muted', mute: true }, buffer), null, 'a muted track plays nothing');
  const loud = audio.playBuffer(track, buffer, { gain: 0.5 });
  assert.ok(loud, 'an audible track plays');
  const bus = buses.find(b => b.trackId === 'speech-track');
  assert.ok(bus, 'the track gets its own bus');
  const amp2 = gains[gains.length - 1];
  assert.deepEqual(amp2.gain.calls[0].slice(0, 2), ['set', 0.5], 'the gain option sets the level');
  assert.equal(amp2.targets[0], bus.input);
  sources[sources.length - 1].onended();
  console.log('    p5PlayBuffer ok');
}

async function p5Panel() {
  const d = await p5Deps();
  await p5PlayBuffer(d);
  console.log('  p5Panel ok');
}
```

In `main()`, insert this line directly after the line that holds `await p4Arrange();`, with the same indentation:

```js
    await p5Panel();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: the earlier sections print as before, then `AssertionError [ERR_ASSERTION]: the audio engine exposes playBuffer`, then `exit 1`.

- [ ] **Step 3: Implement**

GitNexus impact before editing `create` in the audio engine:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .
```

`create` is a generic name and resolves to the wrong file. Confirm the callers by text search:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioAudio\.create\(' | Select-Object Path, LineNumber
```

Expected: matches in `synth-studio.js` and `synth-studio-compose.js`. The change is additive (a new method and two new private collections), so the risk is LOW. Report the callers and the risk.

Edit 1. Replace

```js
    const audioSources = new Set();
```

with

```js
    const audioSources = new Set();
    // Plan 5: one-shot buffers (Speak, live speech notes) on their own buses; stop() and panic() leave them alone.
    const bufferSources = new Set();
    const bufferBuses = new Map();
```

Edit 2. Insert this block directly above the line `    function dispose() {` (the one inside `create`):

```js
    // Plan 5: the preview track for Speak and live notes outside a speech track (plan 0 4j).
    const SPEECH_PREVIEW_TRACK = { id: "speech-preview", name: "Speech", instrument: "speech", volume: 0.8, pan: 0, mute: false, solo: false, params: { ...DEFAULT_PARAMS }, fx: { inserts: [] }, clips: [], automation: [] };

    // playBuffer keeps its own buses: stop() calls disconnectBuses() when the transport is idle, which would cut
    // a Speak or a live note. Both bus maps end in mix.master, so the master meter sees these sources too.
    function bufferBusFor(track) {
      const ctx = ensureContext();
      let entry = bufferBuses.get(track.id);
      if (entry && entry.ctx !== ctx) { releaseBufferBus(entry.bus); entry = null; }
      if (!entry) {
        entry = { bus: createTrackBus(ctx, mix, track), ctx };
        bufferBuses.set(track.id, entry);
      } else {
        updateTrackBus(entry.bus, track);
      }
      return entry.bus;
    }

    function releaseBufferBus(bus) {
      for (const insert of bus.inserts || []) {
        try { insert.processor && insert.processor.dispose && insert.processor.dispose(); } catch (_) {}
      }
      for (const node of Object.values(bus)) {
        if (node && typeof node.stop === "function") try { node.stop(); } catch (_) {}
        try { node.disconnect(); } catch (_) {}
      }
    }

    function retireBufferBuses() {
      for (const [id, entry] of bufferBuses) {
        let busy = false;
        for (const item of bufferSources) if (item.trackId === id) { busy = true; break; }
        if (!busy) { releaseBufferBus(entry.bus); bufferBuses.delete(id); }
      }
    }

    // playBuffer(track, buffer, { fadeIn = 0, gain = 1 }) -> { stop(fadeSeconds = 0.01), endTime } | null.
    // track null uses the preview track. A muted (or not soloed) project track plays nothing.
    function playBuffer(trackValue, buffer, options = {}) {
      if (!buffer || !(buffer.duration > 0)) return null;
      const fadeIn = clamp(options && options.fadeIn, 0, 1, 0);
      const level = clamp(options && options.gain, 0, 4, 1);
      const track = resolveTrack(trackValue == null ? SPEECH_PREVIEW_TRACK : trackValue);
      if (trackValue != null && !isAudible(track, Boolean(currentInfo?.tracks.some(item => item.solo)))) return null;
      const ctx = ensureContext();
      const bus = bufferBusFor(track);
      const source = ctx.createBufferSource();
      const amp = ctx.createGain();
      source.buffer = buffer;
      const at = ctx.currentTime + 0.004;
      if (fadeIn > 0) {
        amp.gain.setValueAtTime(0, at);
        amp.gain.linearRampToValueAtTime(level, at + fadeIn);
      } else {
        amp.gain.setValueAtTime(level, at);
      }
      source.connect(amp);
      amp.connect(bus.input);
      const entry = { source, amp, trackId: track.id, endTime: at + buffer.duration, stopped: false };
      bufferSources.add(entry);
      source.onended = () => {
        bufferSources.delete(entry);
        try { source.disconnect(); } catch (_) {}
        try { amp.disconnect(); } catch (_) {}
        retireBufferBuses();
      };
      source.start(at);
      const handle = {
        endTime: entry.endTime,
        stop(fadeSeconds = 0.01) {
          if (entry.stopped || context !== ctx) return;
          entry.stopped = true;
          const now = ctx.currentTime;
          const fade = clamp(fadeSeconds, 0, 1, 0.01);
          try {
            amp.gain.cancelScheduledValues(now);
            amp.gain.setValueAtTime(amp.gain.value, now);
            amp.gain.linearRampToValueAtTime(0, now + fade);
            source.stop(now + fade + 0.002);
          } catch (_) {}
          entry.endTime = Math.min(entry.endTime, now + fade + 0.002);
          handle.endTime = entry.endTime;
        }
      };
      return handle;
    }

```

Edit 3. In the return object of `create`, replace

```js
scheduleNote, noteOn, addController, panic,
```

with

```js
scheduleNote, noteOn, playBuffer, addController, panic,
```

`dispose()` is unchanged: it closes the context, which ends these sources. `bufferBusFor` builds a new bus when the context changed.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: the earlier sections pass, then

```
    p5PlayBuffer ok
  p5Panel ok
synth-studio-speech: all checks passed
exit 0
```

Also run the existing audio-clip test, because it loads the same engine:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-audio-clips.mjs; "exit $LASTEXITCODE"
```

Expected: its usual pass line, then `exit 0`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-recording.mjs; "exit $LASTEXITCODE"
```

Expected: `Synth Studio recording-boundary checks passed.`, then `exit 0`. This test extracts production functions from `synth-studio.js`. It has no plan-5 change yet in this task. The run proves plan 4's edits to `noteOn`/`audition` left it green.

- [ ] **Step 5: GitNexus + commit**

Stage. `synth-studio-audio.js` is not a shared file. For the speech test: if Step 1 printed `0`, use `git add`. Otherwise run the keep-hunk protocol with marker `p5`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-audio.js scripts/test-synth-studio-speech.mjs
```

Dirty speech test only, instead of adding it above:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\keep-hunk.mjs scripts/test-synth-studio-speech.mjs "p5" C:\disposable\speech\own.patch
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git apply --cached C:\disposable\speech\own.patch
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached -- scripts/test-synth-studio-speech.mjs
```

The cached diff must show only the p5 lines. If a hunk holds foreign lines, run `git restore --staged -- scripts/test-synth-studio-speech.mjs`, then stop and report.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```

Expected: exactly `scripts/test-synth-studio-speech.mjs` and `ui/js/desktop/apps/synth-studio-audio.js`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): audio playBuffer for one-shot speech buffers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse --short HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected:
- detect-changes reports a partial result naming `synth-studio-audio.js`;
- the commit succeeds;
- `git rev-parse` prints the new short sha. Use it as `<sha>`;
- the last command prints `0`.

---

### Task 2: Host live notes, Speak and mono WAV

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-speech-host.js` (plan 4 file). The new block goes directly above the factory's public `return {` (printed by pre-flight Step 3). The new keys go at the start of that object.
- Modify: `scripts/test-synth-studio-speech.mjs` (new `p5Live` and `p5Wav` above `async function p5Panel()`; new body of `p5Panel`)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Shared-file check:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `0`.

Insert directly above `async function p5Panel() {`:

```js
async function p5Live(d) {
  const { assert, umd, settle } = d;
  const Host = umd('ui/js/desktop/apps/synth-studio-speech-host.js');
  for (const name of ['createLive', 'live', 'speak', 'encodeWavMono', 'liveRenderer']) assert.equal(typeof Host[name], 'function', 'SynthStudioSpeechHost.' + name);
  assert.equal(Host.LIVE_MIN_HEAD_MS, 120);
  const L = Host.LIMITS;
  const fade = L.crossfadeMs / 1000;
  let clock = 0;
  const timers = [], renders = [], plays = [], warnings = [];
  const runTimers = async () => {
    while (timers.length) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers.shift();
      clock = Math.max(clock, next.at);
      next.fn();
      await settle();
    }
  };
  const syl = (onset, nucleus, stress = 1) => ({ onset, nucleus, coda: [], stress, melisma: false, wordStart: true, wordEnd: true, mark: null });
  const LISTS = {
    'hello world': [syl(['HH'], 'AH', 0), { unit: 0, melisma: true }, syl(['L'], 'OW'), syl(['W'], 'ER')],
    other: [syl([], 'IY')]
  };
  const model = { tag: 'ti99-model' };
  const live = Host.createLive({
    parse: async (text, lang) => ({ lang, units: [], syllables: LISTS[text] || [] }),
    ti99: async () => model,
    score: { liveHead: input => ({ part: 'head', input }), liveTail: input => ({ part: 'tail', input }) },
    render: async req => { renders.push(req); return { pcm: new Float32Array(111), peak: 0.5 }; },
    makeBuffer: pcm => ({ pcm, duration: pcm.length / 44100 }),
    now: () => clock,
    setTimer: (fn, ms) => { timers.push({ at: clock + ms, fn }); },
    warn: err => warnings.push(err)
  });
  const play = (buffer, opts) => { const rec = { buffer, opts, stops: [] }; plays.push(rec); return { stop: s => rec.stops.push(s) }; };
  const note = (key, extra = {}) => live.noteOn({ key, voice: { chip: 'al2' }, pitch: 60, velocity: 0.8, text: 'hello world', lang: 'en', play, ...extra });
  const heads = () => renders.filter(r => r.part === 'head');

  // A: cursor, head, tail after the minimum head time, crossfade.
  const release = note('a');
  assert.deepEqual(live.cursor(), { index: 1, count: 0 }, 'the cursor moves on note-on, before the text is parsed');
  await settle();
  assert.deepEqual(live.cursor(), { index: 1, count: 3 }, 'melisma entries are not live syllables');
  assert.deepEqual(renders.map(r => r.part), ['head', 'tail'], 'note-on renders the head, then pre-renders the tail');
  const h0 = renders[0].input;
  assert.equal(h0.syllable.nucleus, 'AH');
  assert.equal(h0.pitch, 60);
  assert.equal(h0.velocity, 0.8);
  assert.equal(h0.chip, 'al2');
  assert.equal(h0.ti99, null);
  assert.equal(plays.length, 1, 'the head plays as soon as it is rendered');
  assert.equal(plays[0].opts.fadeIn, 0);
  assert.equal(plays[0].buffer.pcm.length, 111, 'the rendered PCM is played unchanged');
  clock = 50;
  release();
  assert.equal(plays.length, 1, 'the tail waits for the minimum head time');
  assert.equal(timers.length, 1);
  assert.equal(timers[0].at, Host.LIVE_MIN_HEAD_MS);
  await runTimers();
  assert.equal(plays.length, 2, 'the tail plays after release');
  assert.equal(plays[1].opts.fadeIn, fade, 'the tail fades in');
  assert.deepEqual(plays[0].stops, [fade], 'the head fades out');
  assert.equal(live.sounding(), 0, 'the voice is dropped after its tail');

  // B: chords share a syllable, the cursor walks on and wraps, a fifth voice stops the oldest.
  live.allOff(); live.reset(); renders.length = 0; plays.length = 0;
  clock = 1000; note('b'); await settle();
  clock = 1010; note('c'); await settle();
  clock = 1100; note('d'); await settle();
  clock = 1200; note('e'); await settle();
  assert.equal(live.sounding(), 4);
  clock = 1300; note('f'); await settle();
  assert.deepEqual(heads().map(r => r.input.syllable.nucleus), ['AH', 'AH', 'OW', 'ER', 'AH'], 'notes within chordMs share a syllable; the cursor wraps');
  assert.deepEqual(plays[0].stops, [fade], 'a fifth voice stops the oldest with a crossfade');
  assert.equal(live.sounding(), L.voices);
  assert.deepEqual(live.cursor(), { index: 1, count: 3 });

  // C: the cursor resets after cursorResetMs without notes, and when the text changes.
  live.allOff(); renders.length = 0;
  clock = 1300 + L.cursorResetMs + 1; note('g'); await settle();
  assert.equal(heads()[0].input.syllable.nucleus, 'AH', 'a pause longer than cursorResetMs restarts the text');
  clock += 100; note('h', { text: 'other' }); await settle();
  assert.equal(heads()[1].input.syllable.nucleus, 'IY', 'a new text restarts the cursor');
  assert.deepEqual(live.cursor(), { index: 0, count: 1 });

  // D: TI-99 notes get the phone model.
  live.allOff(); renders.length = 0;
  clock += 100; note('i', { voice: { chip: 'ti99' } }); await settle();
  assert.equal(heads()[0].input.ti99, model, 'ti99 notes carry the phone model');
  assert.equal(heads()[0].input.chip, 'ti99');

  // E: a retriggered key stops its old note; allOff(prefix) only stops matching keys.
  live.allOff(); plays.length = 0;
  clock += 100; note('w1|k'); await settle();
  clock += 100; note('w1|k'); await settle();
  assert.deepEqual(plays[0].stops, [fade], 'the same key stops its previous note');
  clock += 100; note('w2|k'); await settle();
  live.allOff('w1|');
  assert.deepEqual(plays[1].stops, [0], 'allOff(prefix) hard-stops matching notes');
  assert.deepEqual(plays[2].stops, [], 'allOff(prefix) leaves other keys alone');
  assert.equal(live.sounding(), 1);
  live.allOff();
  assert.deepEqual(plays[2].stops, [0]);
  assert.equal(live.sounding(), 0);

  // F: a release before the head arrives still plays head and tail.
  plays.length = 0; live.reset();
  clock += 100;
  const quick = note('q');
  quick();
  await settle();
  assert.equal(plays.length, 1, 'the head still plays');
  await runTimers();
  assert.equal(plays.length, 2, 'the tail follows after the minimum head time');
  assert.deepEqual(warnings, [], 'no live note failed');
  console.log('    p5Live ok');
}

async function p5Wav(d) {
  const { assert, umd } = d;
  const Host = umd('ui/js/desktop/apps/synth-studio-speech-host.js');
  const bytes = Host.encodeWavMono(new Float32Array([0, 1, -1, 0.5, 2]), 22050);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes.length, 54);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = at => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  assert.deepEqual([tag(0), tag(8), tag(12), tag(36)], ['RIFF', 'WAVE', 'fmt ', 'data']);
  assert.deepEqual(
    [view.getUint32(4, true), view.getUint32(16, true), view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint32(28, true), view.getUint16(32, true), view.getUint16(34, true), view.getUint32(40, true)],
    [46, 16, 1, 1, 22050, 44100, 2, 16, 10],
    'RIFF size, fmt chunk (PCM, mono, rate, byte rate, block align, 16 bit) and data size'
  );
  assert.deepEqual([0, 1, 2, 3, 4].map(i => view.getInt16(44 + i * 2, true)), [0, 32767, -32768, 16384, 32767], 'samples are clipped and scaled');
  const empty = Host.encodeWavMono(new Float32Array(0));
  assert.equal(empty.length, 44);
  assert.equal(new DataView(empty.buffer).getUint32(24, true), 44100, 'the default rate is 44100');
  console.log('    p5Wav ok');
}
```

Replace the whole `p5Panel` function with:

```js
async function p5Panel() {
  const d = await p5Deps();
  await p5PlayBuffer(d);
  await p5Live(d);
  await p5Wav(d);
  console.log('  p5Panel ok');
}
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: `    p5PlayBuffer ok`, then `AssertionError [ERR_ASSERTION]: SynthStudioSpeechHost.createLive`, then `exit 1`.

- [ ] **Step 3: Implement**

GitNexus impact. The new functions are additive. The public object of the host gains keys. Check its users:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "audioBufferOf" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioSpeechHost' | Select-Object Path, LineNumber
```

Expected: an UNKNOWN or empty graph result, because the index is stale and plan 4's host is new. The text search lists `synth-studio.js` (plan 4 wiring) and the host itself. Risk LOW, since nothing existing changes behaviour.

Insert this block directly above the factory's public `return {` in `synth-studio-speech-host.js`. Plan 4 already has `liveRenderer()` (the live Worker, P2, held in `liveOne`) and exports it, so this block does not define it again and the keys below do not list it (corrected 2026-12-16; the pre-flight line `host liveRenderer: present` is the expected result).

```js
  // ---- plan 5: live notes, Speak and mono WAV ----
  // liveRenderer() (plan 4) is the live Worker, separate from the clip and Speak Worker (P2), so clip renders never delay a live note.

  // A head sounds at least this long before the release crossfade starts, so a quick tap keeps its consonant.
  const LIVE_MIN_HEAD_MS = 120;
  const LIVE_VOICE = { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 };
  const LIVE_FALLBACK_SYLLABLE = { onset: [], nucleus: 'AA', coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null };
  const liveVoiceOf = voice => Object.assign({}, LIVE_VOICE, voice && typeof voice === 'object' ? voice : {});
  const liveLangOf = lang => (lang === 'de' ? 'de' : 'en');

  // createLive(deps) is the live-note engine behind live(). deps = { parse, ti99, score: { liveHead, liveTail },
  // render, makeBuffer, now, setTimer, warn }, so Node tests can drive it without a Worker or Web Audio.
  function createLive(deps) {
    const d = deps || {};
    const now = typeof d.now === 'function' ? d.now : () => Date.now();
    const setTimer = typeof d.setTimer === 'function' ? d.setTimer : (fn, ms) => setTimeout(fn, ms);
    const warn = typeof d.warn === 'function' ? d.warn : () => {};
    const fade = LIMITS.crossfadeMs / 1000;
    const voices = [];
    const lists = new Map();
    const fresh = (src, count) => ({ src, index: 0, count, lastAt: -Infinity, chordAt: -Infinity, chordSlot: 0 });
    let cur = fresh('', 0);

    // Live syllables of a text: parsed once (the 4 latest texts are kept), melisma entries left out.
    function syllables(text, lang) {
      const key = JSON.stringify([text, lang]);
      let job = lists.get(key);
      if (!job) {
        job = Promise.resolve().then(() => d.parse(text, lang)).then(parsed => {
          const list = (parsed && Array.isArray(parsed.syllables) ? parsed.syllables : []).filter(s => s && !s.melisma);
          return list.length ? list : [LIVE_FALLBACK_SYLLABLE];
        });
        job.catch(() => lists.delete(key));
        lists.set(key, job);
        while (lists.size > 4) lists.delete(lists.keys().next().value);
      }
      return job;
    }

    // One syllable per note-on; notes within chordMs share it. A new text or a pause over cursorResetMs restarts.
    function advance(src, t) {
      if (src !== cur.src || t - cur.lastAt > LIMITS.cursorResetMs) cur = fresh(src, src === cur.src ? cur.count : 0);
      let slot;
      if (t - cur.chordAt <= LIMITS.chordMs) slot = cur.chordSlot;
      else { slot = cur.index; cur.index += 1; cur.chordAt = t; cur.chordSlot = slot; }
      cur.lastAt = t;
      return slot;
    }

    function drop(v) {
      v.dead = true;
      const i = voices.indexOf(v);
      if (i >= 0) voices.splice(i, 1);
    }

    function stopVoice(v, seconds) {
      drop(v);
      for (const handle of [v.head, v.tail]) {
        if (handle && typeof handle.stop === 'function') { try { handle.stop(seconds); } catch (_) { /* ended */ } }
      }
      v.head = null;
      v.tail = null;
    }

    function startTail(v) {
      if (v.dead || v.tailStarted) return;
      v.tailStarted = true;
      const go = () => {
        if (v.dead) return;
        v.tailJob.then(tail => {
          if (v.dead) return;
          v.tail = v.play(d.makeBuffer(tail.pcm), { fadeIn: fade });
          if (v.head && typeof v.head.stop === 'function') { try { v.head.stop(fade); } catch (_) { /* ended */ } }
          v.head = null;
          setTimer(() => drop(v), (tail.pcm.length / RATE) * 1000 + 20);
        }, err => {
          warn(err);
          stopVoice(v, fade);
        });
      };
      const wait = v.headAt + LIVE_MIN_HEAD_MS - now();
      if (wait > 0) setTimer(go, wait);
      else go();
    }

    function noteOn(options) {
      const n = options || {};
      const key = String(n.key || '');
      const voice = liveVoiceOf(n.voice);
      const text = String(n.text ?? ''), lang = liveLangOf(n.lang);
      const src = JSON.stringify([text, lang]);
      const t = now();
      for (const old of voices.filter(x => x.key === key)) stopVoice(old, fade);
      while (voices.length >= LIMITS.voices) stopVoice(voices[0], fade);
      const slot = advance(src, t);
      const v = { key, play: typeof n.play === 'function' ? n.play : () => null, head: null, tail: null, tailJob: null, headAt: 0, started: false, released: false, tailStarted: false, dead: false };
      voices.push(v);
      const job = syllables(text, lang);
      job.then(list => { if (cur.src === src) cur.count = list.length; }, () => {});
      job.then(async list => {
        const syllable = list[slot % list.length];
        const model = voice.chip === 'ti99' ? await d.ti99() : null;
        if (v.dead) return;
        const input = { chip: voice.chip, syllable, pitch: Number(n.pitch), velocity: Number.isFinite(n.velocity) ? n.velocity : 0.8, voice, ti99: model };
        const headJob = Promise.resolve().then(() => d.render(d.score.liveHead(input)));
        v.tailJob = Promise.resolve().then(() => d.render(d.score.liveTail(input)));
        v.tailJob.catch(() => {});
        const head = await headJob;
        if (v.dead) return;
        v.head = v.play(d.makeBuffer(head.pcm), { fadeIn: 0 });
        v.headAt = now();
        v.started = true;
        if (v.released) startTail(v);
      }).catch(err => {
        warn(err);
        stopVoice(v, fade);
      });
      return function release() {
        if (v.released) return;
        v.released = true;
        if (v.started) startTail(v);
      };
    }

    // allOff(): hard stop of every sounding note, no tails. allOff(prefix) only stops keys that start with prefix.
    function allOff(prefix) {
      const p = typeof prefix === 'string' ? prefix : '';
      for (const v of voices.slice()) if (!p || v.key.startsWith(p)) stopVoice(v, 0);
    }
    function reset() { cur = fresh('', 0); }
    function cursor() { return { index: cur.count ? cur.index % cur.count : cur.index, count: cur.count }; }
    function sounding() { return voices.length; }
    return { noteOn, allOff, reset, cursor, sounding };
  }

  let liveEngine = null;
  // live(): one page-wide live-note engine on the live Worker.
  function live() {
    if (!liveEngine) {
      const score = () => {
        const S = globalThis.SynthStudioSpeechScore;
        if (!S) throw Object.assign(new Error('SynthStudioSpeechScore is not loaded.'), { code: 'engine' });
        return S;
      };
      liveEngine = createLive({
        parse: (text, lang) => parse(text, lang),
        ti99: () => ti99(),
        score: { liveHead: input => score().liveHead(input), liveTail: input => score().liveTail(input) },
        render: req => liveRenderer().render(req),
        makeBuffer: samples => audioBufferOf(samples),
        now: () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now()),
        setTimer: (fn, ms) => setTimeout(fn, ms),
        warn: err => { if (globalThis.console) globalThis.console.warn('Retro Speech live note failed', err); }
      });
    }
    return liveEngine;
  }

  function speechAbortError() {
    const error = new Error('The speech request was aborted.');
    error.name = 'AbortError';
    return error;
  }

  // speak(text, lang, voice, { signal }) -> { samples, rate, peak, syllables }. Speak mode on the clip Worker.
  async function speak(text, lang, voice, options) {
    const signal = options && options.signal;
    const check = () => { if (signal && signal.aborted) throw speechAbortError(); };
    check();
    const v = liveVoiceOf(voice), l = liveLangOf(lang);
    const Score = globalThis.SynthStudioSpeechScore;
    if (!Score || typeof Score.speak !== 'function') throw Object.assign(new Error('SynthStudioSpeechScore is not loaded.'), { code: 'engine' });
    const parsed = await parse(String(text ?? ''), l);
    check();
    const model = v.chip === 'ti99' ? await ti99() : null;
    check();
    const req = Score.speak({ chip: v.chip, syllables: parsed.syllables, voice: v, ti99: model });
    if (req && req.frames > LIMITS.clipSeconds * RATE) throw Object.assign(new Error('The spoken text is longer than 180 seconds.'), { code: 'too_long' });
    await ready();
    check();
    const out = await renderer().render(req);
    check();
    return { samples: out.pcm, rate: RATE, peak: out.peak, syllables: parsed.syllables };
  }

  // encodeWavMono(samples, rate) -> Uint8Array: RIFF/WAVE, 16-bit PCM, one channel.
  function encodeWavMono(samples, rate = RATE) {
    const src = samples || new Float32Array(0);
    const count = src.length;
    const sampleRate = Math.round(Number(rate) > 0 ? Number(rate) : RATE);
    const bytes = new Uint8Array(44 + count * 2);
    const view = new DataView(bytes.buffer);
    const tag = (at, s) => { for (let i = 0; i < 4; i++) bytes[at + i] = s.charCodeAt(i); };
    tag(0, 'RIFF');
    view.setUint32(4, 36 + count * 2, true);
    tag(8, 'WAVE');
    tag(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    tag(36, 'data');
    view.setUint32(40, count * 2, true);
    for (let i = 0; i < count; i++) {
      const value = Number(src[i]);
      const s = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
      view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
    }
    return bytes;
  }

```

Then add these keys as the first entries of the public return object (directly after `return {`):

```js
    createLive, live, speak, encodeWavMono, LIVE_MIN_HEAD_MS,
```

If the public object is built in a variable instead of a literal `return {`, add the same keys as the first entries of that object literal.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected:

```
    p5PlayBuffer ok
    p5Live ok
    p5Wav ok
  p5Panel ok
synth-studio-speech: all checks passed
exit 0
```

`p4Arrange` must still pass, because it loads the same host.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-host.js scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```

Expected: exactly those two paths. If the speech test was dirty in Step 1, stage it with the keep-hunk protocol (marker `p5`) as in Task 1.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): host live notes, Speak and mono WAV encoding" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse --short HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: a partial detect-changes result, the commit, the sha, then `0`.

---

### Task 3: Bundle parts: keys, voice, strip

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-keys.js`
- Create: `ui/js/desktop/apps/synth-studio-speech-voice.js`
- Create: `ui/js/desktop/apps/synth-studio-speech-strip.js`
- Modify: `scripts/test-synth-studio-speech.mjs` (`p5Keys`, `p5Voice`, `p5Strip`; new `p5Panel` body)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Shared-file check:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `0`.

Insert directly above `async function p5Panel() {`:

```js
async function p5Keys(d) {
  const { assert, umd, esc } = d;
  const K = umd('ui/js/desktop/apps/synth-studio-speech-keys.js');
  const Sid = umd('ui/js/desktop/apps/synth-studio-sid-model.js');
  assert.equal(Object.keys(K.CODES).length, 29, '29 computer keys, as in SID');
  for (const [code, offset] of Object.entries(K.CODES)) {
    assert.equal(K.noteForCode(code), 48 + offset, code);
    assert.equal(Sid.noteForKey(code, 0) - Sid.noteForKey('KeyZ', 0), offset, code + ' matches the SID key map');
  }
  assert.equal(K.noteForCode('KeyA'), null);
  assert.equal(K.FIRST, 48);
  assert.equal(K.LAST, 72);
  assert.equal(K.isBlack(48), false);
  assert.equal(K.isBlack(49), true);
  assert.equal(K.isBlack(54), true);
  assert.equal(K.noteName(60), 'C4');
  assert.equal(K.noteName(61), 'C#4');
  assert.equal(K.noteName(48), 'C3');
  assert.equal(K.labelFor(48), 'Z');
  assert.equal(K.labelFor(61), '2');
  assert.equal(K.labelFor(71), 'U');
  assert.equal(K.labelFor(80), '');
  assert.equal(K.typing({ tagName: 'TEXTAREA' }), true);
  assert.equal(K.typing({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(K.typing({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(K.typing({ tagName: 'BUTTON' }), false);
  const html = K.keyboardMarkup(esc, key => key);
  assert.ok(html.includes('data-rs-keys'));
  assert.equal((html.match(/data-rs-key="/g) || []).length, 25, 'two octaves, C3 to C5');
  assert.equal((html.match(/ss-rs-key is-black/g) || []).length, 10);
  assert.ok(html.includes('data-rs-key="48"') && html.includes('data-rs-key="72"'));
  console.log('    p5Keys ok');
}

async function p5Voice(d) {
  const { assert, umd, esc } = d;
  const V = umd('ui/js/desktop/apps/synth-studio-speech-voice.js');
  const Model = umd('ui/js/desktop/apps/synth-studio-model.js');
  assert.deepEqual(V.CHIPS, Model.SPEECH_CHIPS);
  assert.deepEqual(V.DEFAULTS, Model.SPEECH_DEFAULTS);
  assert.deepEqual(V.KNOBS.map(k => k.key), ['speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock']);
  assert.deepEqual(
    V.normalizeVoice({ chip: 'zz', speed: 9, glide: -1, vibratoDepth: 'x', vibratoRate: 0, clock: 3.6, extra: 1 }),
    { chip: 'al2', speed: 2, glide: 0, vibratoDepth: 0.15, vibratoRate: 1, clock: 4 },
    'unknown keys are dropped, values clamped, clock rounded'
  );
  assert.deepEqual(V.normalizeVoice(null), Model.SPEECH_DEFAULTS);
  assert.equal(Object.is(V.normalizeVoice({ clock: -0.4 }).clock, 0), true, 'clock never becomes -0');
  const p = Model.create('Voice check');
  const t = Model.addTrack(p, 'speech');
  t.speech = V.normalizeVoice({ chip: 'sc01', speed: 1.5, clock: -12 });
  assert.doesNotThrow(() => Model.validate(p), 'a normalised voice is a valid track.speech');
  assert.equal(V.format('speed', 1), '1.00' + String.fromCodePoint(0xd7));
  assert.equal(V.format('clock', 3), '+3');
  assert.equal(V.format('clock', -2), '-2');
  assert.equal(V.format('vibratoRate', 5.5), '5.5 Hz');
  const label = (key, params) => key + (params ? JSON.stringify(params) : '');
  const cards = V.chipCards(esc, label, 'sc01', { ti99: true, sc01: true, al2: false });
  assert.equal((cards.match(/data-rs-chip-card="/g) || []).length, 3);
  assert.equal((cards.match(/aria-pressed="true"/g) || []).length, 1);
  assert.match(cards, /data-rs-chip-card="sc01" aria-pressed="true"/);
  assert.match(cards, /data-rs-chip-card="al2" aria-pressed="false" disabled title="rs_chip_unavailable/);
  const knobs = V.knobsMarkup(esc, label, null);
  assert.equal((knobs.match(/data-ss-kind="knob"/g) || []).length, 5);
  assert.match(knobs, /data-rs-knob="speed" min="0.5" max="2" step="0.01" value="1" data-ss-default="1"/);
  assert.ok(knobs.includes('data-rs-knob-value="clock"'));
  console.log('    p5Voice ok');
}

async function p5Strip(d) {
  const { assert, umd, esc } = d;
  const S = umd('ui/js/desktop/apps/synth-studio-speech-strip.js');
  const label = (key, params) => key + (params ? ':' + Object.values(params).join(',') : '');
  const syl = (onset, nucleus, coda, stress) => ({ onset, nucleus, coda, stress });
  const text = 'hello [W ER1 L D] [QQ1]';
  const units = [
    { text: 'hello', start: 0, end: 5, source: 'dict', phones: ['HH', 'AH0', 'L', 'OW1'], syllables: [syl(['HH'], 'AH', [], 0), syl(['L'], 'OW', [], 1)], error: null },
    { text: '[W ER1 L D]', start: 6, end: 17, source: 'inline', phones: ['W', 'ER1', 'L', 'D'], syllables: [syl(['W'], 'ER', ['L', 'D'], 1)], error: null },
    { text: '[QQ1]', start: 18, end: 23, source: 'inline', phones: ['QQ1'], syllables: [], error: { kind: 'phone', bad: ['QQ1'] } }
  ];
  const html = S.markup({ units, syllables: [] }, esc, label);
  assert.equal((html.match(/data-rs-unit="/g) || []).length, 3);
  assert.equal((html.match(/is-error/g) || []).length, 1);
  assert.match(html, /class="ss-rs-unit is-error" data-rs-unit="2" title="rs_phone_error:QQ1"/);
  assert.match(html, /<span class="ss-rs-syl">HH AH0<\/span><span class="ss-rs-syl">L OW1<\/span>/);
  assert.ok(!S.markup({ units: [{ text: '<b>', start: 0, end: 3, phones: [], syllables: [], error: null }] }, esc, label).includes('<b>'), 'unit text is escaped');
  assert.equal(S.phonesText(units[0]), 'HH AH0 - L OW1');
  assert.equal(S.phonesText(units[1]), 'W ER1 L D');
  assert.equal(S.phonesText(units[2]), 'QQ1');
  assert.deepEqual([3, 5, 6, 10, 23, 100].map(at => S.unitAt(units, at)), [0, 0, 1, 1, 2, -1]);
  assert.equal(S.replaceUnit(text, units[0], 'HH EH1 - L OW0'), '[HH EH1 - L OW0] [W ER1 L D] [QQ1]');
  assert.equal(S.replaceUnit(text, units[1], 'W ER0 L D'), 'hello [W ER0 L D] [QQ1]');
  assert.equal(S.replaceUnit(text, { ...units[1], start: 7, end: 16 }, 'W ER0 L D'), 'hello [W ER0 L D] [QQ1]', 'offsets inside the brackets replace the whole group');
  assert.equal(S.replaceUnit('a', { start: 0, end: 1 }, 'AA '.repeat(700).trim()), null, 'a result over 2000 characters is refused');
  assert.deepEqual(S.validatePhones('hh  ah0 - l ow1'), { ok: true, phones: 'HH AH0 - L OW1', bad: [] });
  assert.deepEqual(S.validatePhones('[W QQ1]', s => s !== 'QQ1'), { ok: false, phones: 'W QQ1', bad: ['QQ1'] });
  assert.deepEqual(S.validatePhones('AH7').bad, ['AH7']);
  assert.equal(S.validatePhones(' - ').ok, false);

  // The real text front end (plan 2): inline groups written back by the strip parse to the same text.
  const previous = globalThis.SynthStudioSpeechLexicon;
  globalThis.SynthStudioSpeechLexicon = umd('ui/js/desktop/apps/synth-studio-speech-lexicon.js');
  try {
    const T = umd('ui/js/desktop/apps/synth-studio-speech-text.js');
    const res = { dict: null, german: null };
    const source = '[HH AH0 - L OW1] [W ER1 L D]';
    const parsed = await T.parse(source, 'en', res);
    assert.equal(parsed.units.length, 2);
    for (const unit of parsed.units) assert.equal(S.replaceUnit(source, unit, S.phonesText(unit)), source, 'writing a unit back unchanged keeps the text');
    const edited = S.replaceUnit(source, parsed.units[0], 'HH EH1 - L OW0 - W ER0');
    const again = await T.parse(edited, 'en', res);
    assert.deepEqual(again.units[0].syllables.map(s => s.nucleus + s.stress), ['EH1', 'OW0', 'ER0']);
    assert.ok(edited.slice(again.units[1].start, again.units[1].end).includes('W ER1 L D'), 'later units move with the edit');
    const bad = await T.parse('[HH QQ1]', 'en', res);
    assert.ok(bad.units[0].error && bad.units[0].error.kind === 'phone');
    assert.match(S.markup(bad, esc, label), /is-error/);
  } finally {
    if (previous === undefined) delete globalThis.SynthStudioSpeechLexicon;
    else globalThis.SynthStudioSpeechLexicon = previous;
  }
  console.log('    p5Strip ok');
}
```

Replace the whole `p5Panel` function with:

```js
async function p5Panel() {
  const d = await p5Deps();
  await p5PlayBuffer(d);
  await p5Live(d);
  await p5Wav(d);
  await p5Keys(d);
  await p5Voice(d);
  await p5Strip(d);
  console.log('  p5Panel ok');
}
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: `    p5Wav ok`, then `Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\ui\js\desktop\apps\synth-studio-speech-keys.js'`, then `exit 1`.

- [ ] **Step 3: Implement**

No existing function is edited, so there is no impact step.

Create `ui/js/desktop/apps/synth-studio-speech-keys.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab, keys part (plan 5): the two-octave test keyboard and the computer-key map.
// The map is the SID and Tracker layout: Z-M from 48, Q-P from 60 (plan 0 4k).
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeechKeys = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';
  const BASE = 48;
  const FIRST = 48;
  const LAST = 72;
  const ORDER = [
    'KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
    'KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
    'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP'
  ];
  const CODES = {};
  ORDER.forEach((code, i) => { CODES[code] = i; });
  const KEY_CODES = {};
  ORDER.forEach((code, i) => { KEY_CODES[BASE + i] = code; });
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];

  function noteForCode(code) {
    return Object.prototype.hasOwnProperty.call(CODES, code) ? BASE + CODES[code] : null;
  }

  function isBlack(midi) {
    return BLACK[((midi % 12) + 12) % 12];
  }

  // MIDI 60 is C4.
  function noteName(midi) {
    return NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  }

  function labelFor(midi) {
    const code = KEY_CODES[midi];
    return code ? code.replace(/^Key|^Digit/, '') : '';
  }

  // True when a key press belongs to a text field (as in SID).
  function typing(t) {
    if (!t || !t.tagName) return false;
    if (t.isContentEditable) return true;
    const n = t.tagName;
    if (n === 'TEXTAREA' || n === 'SELECT') return true;
    if (n === 'INPUT') return ['range', 'checkbox', 'radio', 'button', 'submit'].indexOf((t.type || 'text').toLowerCase()) < 0;
    return false;
  }

  function keyboardMarkup(esc, label) {
    let out = '<div class="ss-rs-keys" data-rs-keys role="group" aria-label="' + esc(label('rs_keys')) + '">';
    for (let m = FIRST; m <= LAST; m++) {
      const hint = labelFor(m);
      out += '<button type="button" class="ss-rs-key' + (isBlack(m) ? ' is-black' : '') + '" data-rs-key="' + m + '"'
        + ' aria-label="' + esc(noteName(m)) + '" title="' + esc(noteName(m) + (hint ? ' (' + hint + ')' : '')) + '">'
        + '<span>' + esc(hint) + '</span></button>';
    }
    return out + '</div>';
  }

  return { BASE, FIRST, LAST, CODES, KEY_CODES, noteForCode, isBlack, noteName, labelFor, typing, keyboardMarkup };
});
```

Create `ui/js/desktop/apps/synth-studio-speech-voice.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab, voice part (plan 5): the voice normaliser (model rules of plan 0 4i),
// the chip cards and the five voice knobs.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeechVoice = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';
  const CHIPS = ['ti99', 'sc01', 'al2'];
  const DEFAULTS = { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 };
  const KNOBS = [
    { key: 'speed', label: 'rs_speed', min: 0.5, max: 2, step: 0.01 },
    { key: 'glide', label: 'rs_glide', min: 0, max: 0.5, step: 0.01 },
    { key: 'vibratoDepth', label: 'rs_vibrato_depth', min: 0, max: 1, step: 0.01 },
    { key: 'vibratoRate', label: 'rs_vibrato_rate', min: 1, max: 10, step: 0.1 },
    { key: 'clock', label: 'rs_clock', min: -12, max: 12, step: 1 }
  ];
  const TIMES = String.fromCodePoint(0xd7);

  function num(value, min, max, fallback) {
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
  }

  // Exactly the six model keys, clamped; clock is an integer.
  function normalizeVoice(voice) {
    const v = voice && typeof voice === 'object' ? voice : {};
    return {
      chip: CHIPS.includes(v.chip) ? v.chip : DEFAULTS.chip,
      speed: num(v.speed, 0.5, 2, DEFAULTS.speed),
      glide: num(v.glide, 0, 0.5, DEFAULTS.glide),
      vibratoDepth: num(v.vibratoDepth, 0, 1, DEFAULTS.vibratoDepth),
      vibratoRate: num(v.vibratoRate, 1, 10, DEFAULTS.vibratoRate),
      clock: Math.round(num(v.clock, -12, 12, DEFAULTS.clock)) || 0
    };
  }

  function format(key, value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    if (key === 'speed') return n.toFixed(2) + TIMES;
    if (key === 'glide') return n.toFixed(2) + ' s';
    if (key === 'vibratoDepth') return n.toFixed(2);
    if (key === 'vibratoRate') return n.toFixed(1) + ' Hz';
    if (key === 'clock') { const r = Math.round(n) || 0; return r > 0 ? '+' + r : String(r); }
    return String(n);
  }

  // available: status().chips or null (null = all shown as available while the engine loads).
  function chipCards(esc, label, current, available) {
    return CHIPS.map(id => {
      const on = id === current, ok = !available || available[id] !== false, name = label('rs_chip_' + id);
      return '<button type="button" class="ss-rs-chip' + (on ? ' is-on' : '') + '" data-rs-chip-card="' + id + '" aria-pressed="' + on + '"'
        + (ok ? '' : ' disabled title="' + esc(label('rs_chip_unavailable', { chip: name })) + '"') + '>'
        + '<i class="ss-rs-led" aria-hidden="true"></i><span class="ss-rs-chip-art" aria-hidden="true"></span>'
        + '<span class="ss-rs-chip-name">' + esc(name) + '</span></button>';
    }).join('');
  }

  // Range inputs with data-ss-kind="knob" become dials through SynthStudioControls.observe on the app root.
  function knobsMarkup(esc, label, voice) {
    const v = normalizeVoice(voice);
    return KNOBS.map(k => '<label class="ss-rs-knob"><span class="ss-rs-knob-label">' + esc(label(k.label)) + '</span>'
      + '<input type="range" data-ss-kind="knob" data-rs-knob="' + k.key + '" min="' + k.min + '" max="' + k.max + '" step="' + k.step + '" value="' + v[k.key] + '" data-ss-default="' + DEFAULTS[k.key] + '" aria-label="' + esc(label(k.label)) + '">'
      + '<output class="ss-rs-knob-value" data-rs-knob-value="' + k.key + '">' + esc(format(k.key, v[k.key])) + '</output></label>').join('');
  }

  return { CHIPS, DEFAULTS, KNOBS, normalizeVoice, format, chipCards, knobsMarkup };
});
```

Create `ui/js/desktop/apps/synth-studio-speech-strip.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab, strip part (plan 5): the syllable strip, the phonemes of a unit, phoneme
// validation and the inline [ ... ] write-back into the text (spec 10, item 4).
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeechStrip = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';
  const TEXT_MAX = 2000;
  const FALLBACK_PHONE = /^[A-Z]{1,2}[0-2]?$/;

  // One syllable as phones: onset, nucleus with its stress digit, coda.
  function syllableText(s) {
    const onset = Array.isArray(s.onset) ? s.onset : [];
    const coda = Array.isArray(s.coda) ? s.coda : [];
    const nucleus = String(s.nucleus || '') + (Number.isInteger(s.stress) ? String(s.stress) : '');
    return [...onset, nucleus, ...coda].filter(Boolean).join(' ');
  }

  // The editable phonemes of a unit: syllables joined by ' - ' (a forced break), or the raw phones of an error unit.
  function phonesText(unit) {
    const syllables = unit && Array.isArray(unit.syllables) ? unit.syllables : [];
    if (syllables.length && !(unit && unit.error)) return syllables.map(syllableText).join(' - ');
    return (unit && Array.isArray(unit.phones) ? unit.phones : []).join(' ');
  }

  // The strip: one button per sung unit, labelled with its word, holding its syllables. Errors are red.
  function markup(parsed, esc, label) {
    const units = parsed && Array.isArray(parsed.units) ? parsed.units : [];
    return units.map((u, i) => {
      const error = !!(u && u.error);
      const syllables = !error && Array.isArray(u.syllables) && u.syllables.length
        ? u.syllables.map(syllableText)
        : [(Array.isArray(u.phones) ? u.phones : []).join(' ')];
      const title = error ? label('rs_phone_error', { phone: (u.error.bad || []).join(' ') }) : label('rs_strip_edit', { word: u.text });
      return '<button type="button" class="ss-rs-unit' + (error ? ' is-error' : '') + '" data-rs-unit="' + i + '" title="' + esc(title) + '" aria-label="' + esc(u.text) + '">'
        + '<span class="ss-rs-word">' + esc(u.text) + '</span><span class="ss-rs-syls">'
        + syllables.map(s => '<span class="ss-rs-syl">' + esc(s) + '</span>').join('') + '</span></button>';
    }).join('');
  }

  // The unit under a text offset (end inclusive), or -1.
  function unitAt(units, offset) {
    const list = Array.isArray(units) ? units : [];
    const at = Number(offset);
    for (let i = 0; i < list.length; i++) if (list[i] && at >= list[i].start && at <= list[i].end) return i;
    return -1;
  }

  // isPhone is SynthStudioSpeechText.isPhone when loaded. '-' is a forced syllable break.
  function validatePhones(input, isPhone) {
    const check = typeof isPhone === 'function' ? isPhone : (s => FALLBACK_PHONE.test(s));
    const tokens = String(input || '').replace(/[[\]]/g, ' ').trim().toUpperCase().split(/\s+/).filter(Boolean);
    const phones = tokens.filter(t => t !== '-');
    if (!phones.length) return { ok: false, phones: '', bad: ['-'] };
    const bad = phones.filter(t => !check(t));
    return { ok: bad.length === 0, phones: tokens.join(' '), bad };
  }

  // Replaces a unit with an inline group. Offsets inside an existing [ ... ] replace the whole group.
  // Returns null when the result would exceed 2000 characters.
  function replaceUnit(text, unit, phones) {
    const src = String(text ?? '');
    let start = Math.max(0, Math.min(src.length, Math.floor(Number(unit && unit.start) || 0)));
    let end = Math.max(start, Math.min(src.length, Math.floor(Number(unit && unit.end) || 0)));
    if (src[start] === '[') {
      if (src[end - 1] !== ']') { const close = src.indexOf(']', end); if (close >= 0) end = close + 1; }
    } else {
      let a = start - 1;
      while (a >= 0 && src[a] === ' ') a--;
      let b = end;
      while (b < src.length && src[b] === ' ') b++;
      if (a >= 0 && src[a] === '[' && src[b] === ']') { start = a; end = b + 1; }
    }
    const out = src.slice(0, start) + '[' + String(phones) + ']' + src.slice(end);
    return out.length > TEXT_MAX ? null : out;
  }

  return { TEXT_MAX, syllableText, phonesText, markup, unitAt, validatePhones, replaceUnit };
});
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected:

```
    p5PlayBuffer ok
    p5Live ok
    p5Wav ok
    p5Keys ok
    p5Voice ok
    p5Strip ok
  p5Panel ok
synth-studio-speech: all checks passed
exit 0
```

If only the real-parse half of `p5Strip` fails, do not change the strip to fit. Report the failing assertion, because it is a plan 2 interface question (see Notes).

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-keys.js ui/js/desktop/apps/synth-studio-speech-voice.js ui/js/desktop/apps/synth-studio-speech-strip.js scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```

Expected: exactly the four paths. A dirty speech test uses the keep-hunk protocol (marker `p5`).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): Speech tab voice, strip and keyboard parts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse --short HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: a partial detect-changes result, the commit, the sha, then `0`.

---

### Task 4: Speech tab panel and styles

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech.js`
- Modify: `ui/css/desktop-app-synth-studio-speech.css` (plan 4 file; append the plan-5 section at the end)
- Modify: `scripts/test-synth-studio-speech.mjs` (`p5PanelModule`; new `p5Panel` body)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Shared-file check:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `0`.

Insert directly above `async function p5Panel() {`:

```js
async function p5PanelModule(d) {
  const { assert, umd, read } = d;
  const P = umd('ui/js/desktop/apps/synth-studio-speech.js');
  const V = umd('ui/js/desktop/apps/synth-studio-speech-voice.js');
  const Model = umd('ui/js/desktop/apps/synth-studio-model.js');
  for (const name of ['create', 'readFree', 'sanitizeText']) assert.equal(typeof P[name], 'function', 'SynthStudioSpeech.' + name);
  assert.equal(P.FREE_KEY, 'aurago:synth-studio:speech:free');
  assert.equal(P.PRESETS[0].id, 'greeting');
  assert.equal(new Set(P.PRESETS.map(p => p.id)).size, P.PRESETS.length, 'preset ids are unique');
  for (const p of P.PRESETS) {
    assert.ok(p.lang === 'en' || p.lang === 'de', 'preset ' + p.id + ' has a language');
    assert.equal(P.sanitizeText(p.text), p.text, 'preset ' + p.id + ' is clean text');
  }
  const ch = n => String.fromCodePoint(n);
  assert.equal(P.sanitizeText('a' + ch(9) + 'b' + ch(13) + ch(10) + 'c' + ch(7) + 'd' + ch(127)), 'a b' + ch(10) + 'cd', 'tab to space, CR and control characters dropped, LF kept');
  assert.equal(P.sanitizeText('x'.repeat(2100)).length, 2000);
  const store = value => ({ data: value, getItem() { return this.data; }, setItem(_key, v) { this.data = v; } });
  assert.deepEqual(P.readFree(store(null)), { text: P.PRESETS[0].text, lang: 'en', voice: Model.SPEECH_DEFAULTS }, 'defaults: the greeting, English, the model voice');
  assert.deepEqual(P.readFree(store('{not json')), P.readFree(store(null)), 'a corrupt entry falls back to the defaults');
  globalThis.SynthStudioSpeechVoice = V;
  try {
    const saved = P.readFree(store(JSON.stringify({ text: 'hi' + ch(7), lang: 'xx', voice: { chip: 'ti99', speed: 7 } })));
    assert.deepEqual(saved, { text: 'hi', lang: 'en', voice: { ...Model.SPEECH_DEFAULTS, chip: 'ti99', speed: 2 } }, 'a stored entry is cleaned');
  } finally {
    delete globalThis.SynthStudioSpeechVoice;
  }
  const css = read('ui/css/desktop-app-synth-studio-speech.css');
  assert.ok(css.includes('/* ---- plan 5: Speech tab ---- */'), 'the CSS has the plan 5 section');
  for (const rule of [
    '.ss-app[data-mode=speech] :is(.ss-workspace, .ss-transport, .ss-master-panel, .ss-midi-panel) { display: none !important; }',
    '.ss-app .ss-rs-workbench { display: none; }',
    '.ss-app[data-mode=speech] .ss-rs-workbench:not([hidden]) { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; }'
  ]) assert.ok(css.includes(rule), 'speech CSS has the mode rule ' + rule);
  console.log('    p5PanelModule ok');
}
```

Replace the whole `p5Panel` function with:

```js
async function p5Panel() {
  const d = await p5Deps();
  await p5PlayBuffer(d);
  await p5Live(d);
  await p5Wav(d);
  await p5Keys(d);
  await p5Voice(d);
  await p5Strip(d);
  await p5PanelModule(d);
  console.log('  p5Panel ok');
}
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: `    p5Strip ok`, then `Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\ui\js\desktop\apps\synth-studio-speech.js'`, then `exit 1`.

- [ ] **Step 3: Implement**

No existing function is edited. The CSS file gets an appended section only.

Create `ui/js/desktop/apps/synth-studio-speech.js` (about 520 lines):

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab (plan 5): target line, chip cards, text and presets, syllable strip, voice knobs,
// Speak / Stop / Export WAV and the test keyboard. Parts: synth-studio-speech-voice.js, -strip.js and -keys.js.
// All four files are bundled as synth-studio-speech.bundle.js.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeech = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const FREE_KEY = 'aurago:synth-studio:speech:free';
  const TEXT_MAX = 2000;
  const COMMIT_MS = 500;
  const PARSE_MS = 150;
  const TAP_MS = 300;
  // Plan 6 adds the other presets. The label key is 'rs_preset_' + id with '-' replaced by '_'.
  const PRESETS = [
    { id: 'greeting', lang: 'en', text: 'Hello! I am a retro speech chip. Nice to meet you.' }
  ];
  const FALLBACK_VOICE = { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 };

  // The model's text rules (plan 0 4i): no code point 0x00-0x09, 0x0B-0x1F or 0x7F, at most 2000 UTF-16 units.
  // A tab becomes a space. CR is dropped, so pasted CRLF keeps its line breaks.
  function sanitizeText(value) {
    const s = String(value ?? '');
    let out = '';
    for (let i = 0; i < s.length && out.length < TEXT_MAX; i++) {
      const c = s.charCodeAt(i);
      if (c === 9) out += ' ';
      else if (c === 10 || (c >= 32 && c !== 127)) out += s[i];
    }
    return out;
  }

  function storage() {
    try { return root.localStorage || null; } catch (_) { return null; }
  }

  function voiceOf(voice) {
    const V = root.SynthStudioSpeechVoice;
    return V ? V.normalizeVoice(voice) : Object.assign({}, FALLBACK_VOICE);
  }

  // The free text and its voice: { text, lang, voice } in localStorage under FREE_KEY.
  function readFree(store) {
    const s = store === undefined ? storage() : store;
    const base = { text: PRESETS[0].text, lang: PRESETS[0].lang, voice: voiceOf(null) };
    let raw = null;
    try { raw = s ? JSON.parse(s.getItem(FREE_KEY) || 'null') : null; } catch (_) { raw = null; }
    if (!raw || typeof raw !== 'object') return base;
    return { text: typeof raw.text === 'string' ? sanitizeText(raw.text) : base.text, lang: raw.lang === 'de' ? 'de' : 'en', voice: voiceOf(raw.voice) };
  }

  function writeFree(free, store) {
    const s = store === undefined ? storage() : store;
    try { if (s) s.setItem(FREE_KEY, JSON.stringify({ text: free.text, lang: free.lang, voice: free.voice })); } catch (_) { /* private mode */ }
  }

  function slug(text) {
    const words = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 4);
    return words.length ? words.join('-').slice(0, 32) : 'speech';
  }

  // create(section, o): o is the ViewContext of plan 0 4k.
  function create(section, o) {
    const V = root.SynthStudioSpeechVoice, S = root.SynthStudioSpeechStrip, K = root.SynthStudioSpeechKeys;
    const doc = section.ownerDocument;
    const win = doc.defaultView || root;
    const tr = (key, params) => o.tr(key, params);
    const esc = o.esc;
    const host = () => root.SynthStudioSpeechHost || null;
    const readonly = () => (typeof o.readonly === 'function' ? !!o.readonly() : !!o.readonly);
    const livePrefix = String(o.windowId || '') + '|panel:';
    const life = new AbortController();
    const sig = life.signal;
    let active = false, disposed = false, booted = false, engineOk = false, owning = false, exporting = false;
    let free = readFree();
    let chipsAvail = null;
    let parsed = null, parsedKey = '', parseSeq = 0, parseTimer = 0;
    let pending = null, commitTimer = 0;
    let speakCtl = null, speakHandle = null, speakTimer = 0;
    let editing = -1, focusUnit = -1, knobBusy = '';
    const held = new Map();
    const downCount = new Map();
    const pointers = new Map();
    const taps = new Set();
    const keyOf = src => JSON.stringify([src.text, src.lang]);

    section.innerHTML = markup();
    const panel = section.querySelector('.ss-rs');
    const q = sel => panel.querySelector(sel);
    const targetText = q('[data-rs-target-text]'), newBtn = q('[data-rs-new-track]'), statusEl = q('[data-rs-status]');
    const chipsEl = q('[data-rs-chips]'), textEl = q('[data-rs-text]'), presetsEl = q('[data-rs-presets]');
    const stripEl = q('[data-rs-strip]'), phonesBox = q('[data-rs-phones-editor]'), phonesLabel = q('[data-rs-phones-label]');
    const phonesInput = q('[data-rs-phones]'), phonesError = q('[data-rs-phones-error]');
    const speakBtn = q('[data-rs-speak]'), exportBtn = q('[data-rs-export]'), keysEl = q('[data-rs-keys]');

    function markup() {
      const voice = free.voice;
      const presets = PRESETS.map(p => '<option value="' + esc(p.id) + '">' + esc(tr('rs_preset_' + p.id.replace(/-/g, '_'))) + '</option>').join('');
      return '<div class="ss-rs" data-rs-state="loading" data-rs-chip="' + esc(voice.chip) + '" data-rs-target="free" data-rs-peak="0">'
        + '<header class="ss-rs-target"><span class="ss-rs-target-text" data-rs-target-text></span>'
        + '<button type="button" class="ss-rs-btn" data-rs-new-track>' + esc(tr('rs_new_track')) + '</button></header>'
        + '<p class="ss-rs-status" data-rs-status role="status" aria-live="polite"></p>'
        + '<div class="ss-rs-chips" role="group" aria-label="' + esc(tr('rs_chip_pick')) + '" data-rs-chips>' // (amended 2026-12-16: role="group", review fix C12; was radiogroup) + V.chipCards(esc, tr, voice.chip, null) + '</div>'
        + '<div class="ss-rs-text"><h3 class="ss-rs-label">' + esc(tr('rs_text')) + '</h3>'
        + '<textarea data-rs-text maxlength="' + TEXT_MAX + '" rows="3" spellcheck="false" aria-label="' + esc(tr('rs_text')) + '" placeholder="' + esc(tr('rs_text_placeholder')) + '"></textarea>'
        + '<div class="ss-rs-text-side"><div class="ss-rs-lang" role="group" aria-label="' + esc(tr('rs_lang')) + '">'
        + '<button type="button" data-rs-lang="en" aria-pressed="false">' + esc(tr('rs_lang_en')) + '</button>'
        + '<button type="button" data-rs-lang="de" aria-pressed="false">' + esc(tr('rs_lang_de')) + '</button></div>'
        + '<select data-rs-presets aria-label="' + esc(tr('rs_presets')) + '"><option value="">' + esc(tr('rs_presets')) + '</option>' + presets + '</select></div></div>'
        + '<section class="ss-rs-strip-wrap"><h3 class="ss-rs-label">' + esc(tr('rs_strip')) + '</h3>'
        + '<div class="ss-rs-strip" data-rs-strip role="group" aria-label="' + esc(tr('rs_strip')) + '"></div>'
        + '<div class="ss-rs-phones" data-rs-phones-editor hidden><span class="ss-rs-label" data-rs-phones-label></span>'
        + '<input type="text" data-rs-phones spellcheck="false" autocomplete="off">'
        + '<button type="button" class="ss-rs-btn" data-rs-phones-save>' + esc(tr('rs_phones_save')) + '</button>'
        + '<button type="button" class="ss-rs-btn" data-rs-phones-cancel>' + esc(tr('rs_phones_cancel')) + '</button>'
        + '<span class="ss-rs-phones-error" data-rs-phones-error role="alert"></span></div></section>'
        + '<div class="ss-rs-knobs">' + V.knobsMarkup(esc, tr, voice) + '</div>'
        + '<div class="ss-rs-transport">'
        + '<button type="button" class="ss-rs-btn is-primary" data-rs-speak aria-pressed="false" disabled>' + esc(tr('rs_speak')) + '</button>'
        + '<button type="button" class="ss-rs-btn" data-rs-stop>' + esc(tr('rs_stop')) + '</button>'
        + '<button type="button" class="ss-rs-btn" data-rs-export disabled>' + esc(tr('rs_export_wav')) + '</button></div>'
        + '<section class="ss-rs-keys-wrap"><h3 class="ss-rs-label">' + esc(tr('rs_keys')) + '</h3>' + K.keyboardMarkup(esc, tr) + '</section>'
        + '</div>';
    }

    // Clip mode: the selection is a clip on a speech track. Otherwise the tab edits the free text.
    function target() {
      const p = typeof o.project === 'function' ? o.project() : null;
      const sel = (typeof o.selection === 'function' && o.selection()) || {};
      const t = p && Array.isArray(p.tracks) ? p.tracks.find(x => x.id === sel.trackId) : null;
      const c = t && t.instrument === 'speech' ? t.clips.find(x => x.id === sel.clipId) : null;
      return c ? { mode: 'clip', track: t, clip: c } : { mode: 'free', track: null, clip: null };
    }

    function textOf(tg) {
      if (tg.mode !== 'clip') return { text: free.text, lang: free.lang };
      const lang = tg.clip.speech && tg.clip.speech.lang === 'de' ? 'de' : 'en';
      if (pending && pending.clipId === tg.clip.id) return { text: pending.text, lang };
      return { text: tg.clip.speech ? String(tg.clip.speech.text || '') : '', lang };
    }

    function voiceFor(tg) {
      return tg.mode === 'clip' ? V.normalizeVoice(tg.track.speech) : free.voice;
    }

    function setState(state) {
      panel.dataset.rsState = state;
      speakBtn.setAttribute('aria-pressed', String(state === 'speaking' || state === 'rendering'));
      statusEl.textContent = state === 'loading' ? tr('rs_loading')
        : state === 'error' ? tr('rs_engine_failed')
          : state === 'speaking' || state === 'rendering' ? tr('rs_speaking') : '';
    }

    // ---- project edits ----
    function commitClip(trackId, clipId, edit) {
      const p = typeof o.project === 'function' ? o.project() : null;
      const t = p && p.tracks.find(x => x.id === trackId);
      if (!t || !t.clips.some(c => c.id === clipId)) return false;
      return o.mutate(next => {
        const nt = next.tracks.find(x => x.id === trackId);
        const nc = nt && nt.clips.find(x => x.id === clipId);
        if (nc) edit(nc, nt);
      }) !== false;
    }

    // Text bursts commit 500 ms after the last keystroke and on blur: one undo step per burst.
    function flushText() {
      clearTimeout(commitTimer);
      commitTimer = 0;
      const p = pending;
      pending = null;
      if (!p) return true;
      return commitClip(p.trackId, p.clipId, c => { c.speech = { text: p.text, lang: c.speech && c.speech.lang === 'de' ? 'de' : 'en' }; });
    }

    function onText(raw) {
      const value = sanitizeText(raw);
      if (value !== raw) {
        const at = Math.min(textEl.selectionStart || 0, value.length);
        textEl.value = value;
        try { textEl.setSelectionRange(at, at); } catch (_) { /* not focused */ }
      }
      const tg = target();
      if (tg.mode === 'clip') {
        if (readonly()) return;
        pending = { trackId: tg.track.id, clipId: tg.clip.id, text: value };
        clearTimeout(commitTimer);
        commitTimer = setTimeout(flushText, COMMIT_MS);
      } else {
        free.text = value;
        writeFree(free);
      }
      scheduleParse();
    }

    // Presets, the en/de switch and the phonemes editor commit at once.
    function setTextLang(text, lang) {
      const value = sanitizeText(text), language = lang === 'de' ? 'de' : 'en';
      const tg = target();
      if (tg.mode === 'clip') {
        clearTimeout(commitTimer);
        commitTimer = 0;
        pending = null;
        commitClip(tg.track.id, tg.clip.id, c => { c.speech = { text: value, lang: language }; });
      } else {
        free.text = value;
        free.lang = language;
        writeFree(free);
      }
      textEl.value = textOf(target()).text;
      refresh();
      runParse();
    }

    // The chip and the knobs: track.speech in clip mode, the free voice otherwise.
    function setVoice(patch) {
      const tg = target();
      if (tg.mode === 'clip') {
        const next = V.normalizeVoice(Object.assign({}, tg.track.speech, patch)), trackId = tg.track.id;
        o.mutate(p => { const t = p.tracks.find(x => x.id === trackId); if (t && t.instrument === 'speech') t.speech = next; });
      } else {
        free.voice = V.normalizeVoice(Object.assign({}, free.voice, patch));
        writeFree(free);
      }
      refresh();
    }

    function onKnobInput(input) {
      const key = input.dataset.rsKnob;
      knobBusy = key;
      const out = panel.querySelector('[data-rs-knob-value="' + key + '"]');
      if (out) out.textContent = V.format(key, Number(input.value));
      if (target().mode === 'free') free.voice = V.normalizeVoice(Object.assign({}, free.voice, { [key]: Number(input.value) }));
    }

    function onKnobChange(input) {
      const key = input.dataset.rsKnob;
      knobBusy = '';
      setVoice({ [key]: Number(input.value) });
    }

    // ---- view ----
    function refresh() {
      if (disposed || !active) return;
      const tg = target();
      if (pending && (tg.mode !== 'clip' || tg.clip.id !== pending.clipId)) queueMicrotask(() => { if (!disposed) flushText(); });
      const src = textOf(tg), voice = voiceFor(tg), locked = tg.mode === 'clip' && readonly();
      panel.dataset.rsTarget = tg.mode;
      panel.dataset.rsChip = voice.chip;
      targetText.textContent = tg.mode === 'clip' ? tr('rs_target_clip', { track: tg.track.name, clip: tg.clip.name }) : tr('rs_target_free');
      newBtn.disabled = typeof o.newSpeechTrack !== 'function' || readonly();
      chipsEl.querySelectorAll('[data-rs-chip-card]').forEach(b => {
        const id = b.dataset.rsChipCard, on = id === voice.chip, ok = !chipsAvail || chipsAvail[id] !== false;
        b.setAttribute('aria-pressed', String(on));
        b.classList.toggle('is-on', on);
        b.disabled = !ok || locked;
        if (ok) b.removeAttribute('title');
        else b.title = tr('rs_chip_unavailable', { chip: tr('rs_chip_' + id) });
      });
      if (doc.activeElement !== textEl && textEl.value !== src.text) textEl.value = src.text;
      textEl.readOnly = locked;
      panel.querySelectorAll('[data-rs-lang]').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.rsLang === src.lang));
        b.disabled = locked;
      });
      panel.querySelectorAll('[data-rs-knob]').forEach(input => {
        const key = input.dataset.rsKnob;
        input.disabled = locked;
        if (key === knobBusy || doc.activeElement === input) return;
        if (Number(input.value) !== voice[key]) input.value = String(voice[key]);
        const out = panel.querySelector('[data-rs-knob-value="' + key + '"]');
        if (out) out.textContent = V.format(key, voice[key]);
      });
      if (root.SynthStudioControls && typeof root.SynthStudioControls.sync === 'function') root.SynthStudioControls.sync(panel);
      speakBtn.disabled = !engineOk;
      exportBtn.disabled = !engineOk || exporting;
      keysEl.querySelectorAll('[data-rs-key]').forEach(b => { b.disabled = !engineOk; });
      if (keyOf(src) !== parsedKey) scheduleParse();
      else markCaret();
    }

    // ---- strip ----
    function scheduleParse() {
      clearTimeout(parseTimer);
      parseTimer = setTimeout(runParse, PARSE_MS);
    }

    function runParse() {
      clearTimeout(parseTimer);
      parseTimer = 0;
      const H = host();
      if (!H || typeof H.parse !== 'function' || disposed) return;
      const src = textOf(target()), key = keyOf(src), seq = ++parseSeq;
      Promise.resolve().then(() => H.parse(src.text, src.lang)).then(res => {
        if (seq !== parseSeq || disposed) return;
        if (key !== parsedKey && editing >= 0) closePhones(false);
        parsed = res || null;
        parsedKey = key;
        renderStrip();
      }, () => {
        if (seq !== parseSeq || disposed) return;
        if (editing >= 0) closePhones(false);
        parsed = null;
        parsedKey = key;
        renderStrip();
      });
    }

    function renderStrip() {
      stripEl.innerHTML = parsed ? S.markup(parsed, esc, tr) : '';
      if (focusUnit >= 0) {
        const b = stripEl.querySelector('[data-rs-unit="' + focusUnit + '"]');
        focusUnit = -1;
        if (b) b.focus();
      }
      markCaret();
    }

    // The unit under the text caret is outlined in the strip.
    function markCaret() {
      const units = parsed && Array.isArray(parsed.units) ? parsed.units : [];
      const src = textOf(target());
      const i = doc.activeElement === textEl && parsedKey === keyOf(src) ? S.unitAt(units, textEl.selectionStart) : -1;
      stripEl.querySelectorAll('.ss-rs-unit.is-caret').forEach(b => b.classList.remove('is-caret'));
      const b = i >= 0 ? stripEl.querySelector('[data-rs-unit="' + i + '"]') : null;
      if (b) b.classList.add('is-caret');
    }

    function currentUnit(i) {
      const src = textOf(target());
      return parsed && parsedKey === keyOf(src) && Array.isArray(parsed.units) ? parsed.units[i] || null : null;
    }

    function openPhones(i) {
      const u = currentUnit(i);
      if (!u) { runParse(); return; }
      if (target().mode === 'clip' && readonly()) return;
      const src = textOf(target());
      editing = i;
      const label = tr('rs_strip_edit', { word: u.text });
      phonesLabel.textContent = label;
      phonesInput.setAttribute('aria-label', label);
      phonesInput.value = S.phonesText(u);
      phonesInput.maxLength = Math.max(1, TEXT_MAX - (src.text.length - (u.end - u.start)) - 2);
      phonesInput.removeAttribute('aria-invalid');
      phonesError.textContent = '';
      phonesBox.hidden = false;
      phonesInput.focus();
      phonesInput.select();
    }

    function closePhones(refocus) {
      const i = editing;
      editing = -1;
      phonesBox.hidden = true;
      phonesError.textContent = '';
      phonesInput.removeAttribute('aria-invalid');
      if (refocus && i >= 0) {
        const b = stripEl.querySelector('[data-rs-unit="' + i + '"]');
        if (b) b.focus();
      }
    }

    // Saving writes an inline [ ... ] group into the text in place of the unit (spec 10, item 4).
    function savePhones() {
      if (editing < 0) { closePhones(false); return; }
      const raw = phonesInput.value;
      if (!raw.trim()) { closePhones(true); return; }
      const u = currentUnit(editing);
      if (!u) { closePhones(false); runParse(); return; }
      const T = root.SynthStudioSpeechText;
      const check = S.validatePhones(raw, T && typeof T.isPhone === 'function' ? s => T.isPhone(s) : null);
      if (!check.ok) {
        phonesInput.setAttribute('aria-invalid', 'true');
        phonesError.textContent = tr('rs_phone_error', { phone: check.bad.join(' ') });
        return;
      }
      const src = textOf(target());
      const next = S.replaceUnit(src.text, u, check.phones);
      if (next == null) { phonesInput.setAttribute('aria-invalid', 'true'); return; }
      focusUnit = editing;
      closePhones(false);
      setTextLang(next, src.lang);
    }

    // ---- Speak, Stop and Export ----
    // The tab stops everything else once, when it starts to make sound (plan 0 4k, beforePlay).
    function claim() {
      if (owning) return;
      if (typeof o.beforePlay === 'function') o.beforePlay();
      owning = true;
    }

    function stopSpeak() {
      if (speakCtl) { speakCtl.abort(); speakCtl = null; }
      if (speakHandle) { try { speakHandle.stop(0.01); } catch (_) { /* ended */ } speakHandle = null; }
      clearTimeout(speakTimer);
      speakTimer = 0;
    }

    function toggleSpeak() {
      if (speakCtl || speakHandle) {
        stopSpeak();
        if (engineOk) setState('idle');
        return;
      }
      speakNow();
    }

    async function speakNow() {
      const H = host();
      if (!engineOk || !H || typeof H.speak !== 'function') { o.notice(tr('rs_engine_failed')); return; }
      flushText();
      const tg = target(), src = textOf(tg), voice = voiceFor(tg), track = tg.mode === 'clip' ? tg.track : null;
      claim();
      const unlocking = Promise.resolve(o.audio.unlock());
      const ctl = new AbortController();
      speakCtl = ctl;
      setState('rendering');
      try {
        await unlocking;
        const out = await H.speak(src.text, src.lang, voice, { signal: ctl.signal });
        if (ctl !== speakCtl || disposed) return;
        speakCtl = null;
        panel.dataset.rsPeak = (Number(out.peak) || 0).toFixed(3);
        const buffer = H.audioBufferOf(out.samples);
        const handle = o.audio.playBuffer(track, buffer);
        if (!handle) { setState('idle'); return; }
        speakHandle = handle;
        setState('speaking');
        speakTimer = setTimeout(() => {
          if (speakHandle !== handle) return;
          speakHandle = null;
          if (!disposed) setState('idle');
        }, Math.ceil(buffer.duration * 1000) + 60);
      } catch (err) {
        if (ctl !== speakCtl) return;
        speakCtl = null;
        if (disposed || (err && err.name === 'AbortError')) return;
        setState(engineOk ? 'idle' : 'error');
        o.notice(tr(err && err.code === 'too_long' ? 'rs_clip_too_long' : 'rs_speak_failed'));
      }
    }

    // Export WAV: the spoken text as 44.1 kHz 16-bit mono (spec 10, item 6).
    function exportWav() {
      const H = host();
      if (!engineOk || !H || typeof H.speak !== 'function' || exporting) return;
      flushText();
      const tg = target(), src = textOf(tg), voice = voiceFor(tg);
      exporting = true;
      exportBtn.disabled = true;
      Promise.resolve().then(() => H.speak(src.text, src.lang, voice, { signal: sig })).then(out => {
        if (disposed) return;
        const bytes = H.encodeWavMono(out.samples, out.rate);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })), a = doc.createElement('a');
        a.href = url;
        a.download = 'retro-speech-' + slug(src.text) + '.wav';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        o.notice(tr('rs_exported'));
      }, err => {
        if (disposed || (err && err.name === 'AbortError')) return;
        o.notice(tr(err && err.code === 'too_long' ? 'rs_clip_too_long' : 'rs_speak_failed'));
      }).finally(() => {
        exporting = false;
        if (!disposed) exportBtn.disabled = !engineOk;
      });
    }

    // ---- test keyboard (live notes through the page-wide live engine) ----
    function markKey(pitch, on) {
      const n = Math.max(0, (downCount.get(pitch) || 0) + (on ? 1 : -1));
      if (n) downCount.set(pitch, n);
      else downCount.delete(pitch);
      const b = keysEl.querySelector('[data-rs-key="' + pitch + '"]');
      if (b) b.classList.toggle('is-down', n > 0);
    }

    function keyOn(id, pitch) {
      const H = host();
      if (!active || disposed || !engineOk || !H || typeof H.live !== 'function' || held.has(id)) return;
      claim();
      Promise.resolve(o.audio.unlock()).catch(() => {});
      const tg = target(), src = textOf(tg), voice = voiceFor(tg), track = tg.mode === 'clip' ? tg.track : null;
      let release = null;
      try {
        release = H.live().noteOn({ key: livePrefix + id, voice, pitch, velocity: 0.8, text: src.text, lang: src.lang, play: (buffer, opts) => o.audio.playBuffer(track, buffer, opts) });
      } catch (_) { release = null; }
      held.set(id, { release, pitch });
      markKey(pitch, true);
    }

    function keyOff(id) {
      const h = held.get(id);
      if (!h) return;
      held.delete(id);
      try { if (typeof h.release === 'function') h.release(); } catch (_) { /* ended */ }
      markKey(h.pitch, false);
    }

    function releaseAll() {
      for (const id of [...held.keys()]) keyOff(id);
      pointers.clear();
    }

    // A key activated from the keyboard (Enter or Space on a focused key) sings for 300 ms.
    function tap(pitch) {
      const id = 'tap:' + pitch + ':' + Date.now();
      keyOn(id, pitch);
      const timer = setTimeout(() => { taps.delete(timer); keyOff(id); }, TAP_MS);
      taps.add(timer);
    }

    function newTrack() {
      if (typeof o.newSpeechTrack !== 'function' || readonly()) return;
      flushText();
      const tg = target(), src = textOf(tg), voice = voiceFor(tg);
      newBtn.disabled = true;
      Promise.resolve(o.newSpeechTrack({ chip: voice.chip, text: src.text, lang: src.lang })).catch(() => null).then(() => { if (!disposed) refresh(); });
    }

    // ---- public ----
    function stop() {
      stopSpeak();
      for (const timer of taps) clearTimeout(timer);
      taps.clear();
      releaseAll();
      if (owning) {
        const H = host();
        try { if (H && typeof H.live === 'function') H.live().allOff(livePrefix); } catch (_) { /* engine gone */ }
      }
      owning = false;
      if (engineOk && !disposed) setState('idle');
    }

    function isPlaying() {
      return !!(speakCtl || speakHandle || held.size);
    }

    // The text live notes walk through: the selected speech clip's text, or the free text (spec 9.3).
    function liveSource() {
      return textOf(target());
    }

    function boot() {
      if (booted) return;
      booted = true;
      const H = host();
      if (!H || typeof H.ready !== 'function') { engineOk = false; setState('error'); refresh(); return; }
      setState('loading');
      Promise.resolve().then(() => H.ready()).then(status => {
        if (disposed) return;
        engineOk = !!status && status.state === 'ready';
        chipsAvail = status && status.chips ? status.chips : null;
        if (engineOk) panel.setAttribute('data-rs-ready', '');
        setState(engineOk ? 'idle' : 'error');
        refresh();
      }, () => {
        if (disposed) return;
        engineOk = false;
        setState('error');
        refresh();
      });
    }

    function activate(on) {
      if (disposed) return;
      active = !!on;
      if (active) { boot(); refresh(); return; }
      stop();
      closePhones(false);
      flushText();
    }

    function dispose() {
      if (disposed) return;
      stop();
      flushText();
      disposed = true;
      active = false;
      clearTimeout(parseTimer);
      clearTimeout(commitTimer);
      clearTimeout(speakTimer);
      life.abort();
      section.innerHTML = '';
    }

    // ---- events ----
    section.addEventListener('click', e => {
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!b || !panel.contains(b) || b.disabled) return;
      if (b.hasAttribute('data-rs-new-track')) { newTrack(); return; }
      if (b.dataset.rsChipCard) { setVoice({ chip: b.dataset.rsChipCard }); return; }
      if (b.dataset.rsLang) {
        const src = textOf(target());
        if (src.lang !== b.dataset.rsLang) setTextLang(src.text, b.dataset.rsLang);
        return;
      }
      if (b.dataset.rsUnit !== undefined) { openPhones(Number(b.dataset.rsUnit)); return; }
      if (b.hasAttribute('data-rs-phones-save')) { savePhones(); return; }
      if (b.hasAttribute('data-rs-phones-cancel')) { closePhones(true); return; }
      if (b.hasAttribute('data-rs-speak')) { toggleSpeak(); return; }
      if (b.hasAttribute('data-rs-stop')) { stop(); return; }
      if (b.hasAttribute('data-rs-export')) { exportWav(); return; }
      if (b.dataset.rsKey !== undefined && e.detail === 0) tap(Number(b.dataset.rsKey));
    }, { signal: sig });

    section.addEventListener('input', e => {
      const t = e.target;
      if (t === textEl) { onText(t.value); return; }
      if (t.matches && t.matches('[data-rs-knob]')) { onKnobInput(t); return; }
      if (t === phonesInput && phonesInput.hasAttribute('aria-invalid')) {
        phonesInput.removeAttribute('aria-invalid');
        phonesError.textContent = '';
      }
    }, { signal: sig });

    section.addEventListener('change', e => {
      const t = e.target;
      if (t.matches && t.matches('[data-rs-knob]')) { onKnobChange(t); return; }
      if (t === presetsEl) {
        const id = presetsEl.value;
        presetsEl.value = '';
        const preset = PRESETS.find(x => x.id === id);
        if (preset) setTextLang(preset.text, preset.lang);
      }
    }, { signal: sig });

    section.addEventListener('focusout', e => {
      if (e.target === textEl) { flushText(); markCaret(); }
    }, { signal: sig });
    for (const type of ['keyup', 'click', 'select']) textEl.addEventListener(type, markCaret, { signal: sig });

    // Keyboard ownership: Space speaks or stops, Esc stops (or closes the phonemes editor), note keys sing.
    (o.root || section).addEventListener('keydown', e => {
      if (!active || disposed || e.isComposing) return;
      const t = e.target;
      if (t && t.closest && t.closest('dialog, [role="dialog"], [role="alertdialog"]') && !panel.contains(t)) return;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!phonesBox.hidden) closePhones(true);
        else stop();
        return;
      }
      if (t === phonesInput && e.key === 'Enter') { e.preventDefault(); savePhones(); return; }
      if (K.typing(t)) return;
      if (e.code === 'Space') {
        if (t && t.closest && t.closest('button, select, summary, a[href], [role="tab"]')) return;
        e.preventDefault();
        if (!e.repeat) toggleSpeak();
        return;
      }
      const pitch = K.noteForCode(e.code);
      if (pitch == null) return;
      e.preventDefault();
      if (!e.repeat) keyOn('kb:' + e.code, pitch);
    }, { signal: sig });
    win.addEventListener('keyup', e => { if (K.noteForCode(e.code) != null) keyOff('kb:' + e.code); }, { signal: sig });
    win.addEventListener('blur', () => releaseAll(), { signal: sig });

    keysEl.addEventListener('pointerdown', e => {
      const b = e.target && e.target.closest ? e.target.closest('[data-rs-key]') : null;
      if (!b || b.disabled || e.button !== 0) return;
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (_) { /* no capture */ }
      const id = 'ptr:' + e.pointerId;
      pointers.set(e.pointerId, id);
      keyOn(id, Number(b.dataset.rsKey));
    }, { signal: sig });
    const lift = e => {
      const id = pointers.get(e.pointerId);
      if (!id) return;
      pointers.delete(e.pointerId);
      keyOff(id);
    };
    keysEl.addEventListener('pointerup', lift, { signal: sig });
    keysEl.addEventListener('pointercancel', lift, { signal: sig });

    if (o.signal && typeof o.signal.addEventListener === 'function') o.signal.addEventListener('abort', dispose, { once: true });
    return { activate, stop, refresh, liveSource, dispose }; // (amended 2026-12-16: isPlaying removed, review fix C12; the code returns also flush, see the execution notes)
  }

  return { create, PRESETS, FREE_KEY, readFree, sanitizeText };
});
```

Append this section at the end of `ui/css/desktop-app-synth-studio-speech.css`:

```css

/* ---- plan 5: Speech tab ---- */
.ss-app[data-mode=speech] :is(.ss-workspace, .ss-transport, .ss-master-panel, .ss-midi-panel) { display: none !important; }
.ss-app .ss-rs-workbench { display: none; }
.ss-app[data-mode=speech] .ss-rs-workbench:not([hidden]) { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; }

.ss-rs { position: relative; display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; padding: 8px 10px 10px; color: var(--ss-ink); font-family: var(--ss-label-font); }
.ss-rs [hidden] { display: none !important; }
.ss-rs-target, .ss-rs-chips, .ss-rs-text, .ss-rs-strip-wrap, .ss-rs-knobs, .ss-rs-transport, .ss-rs-keys-wrap { border-radius: 9px; background: var(--ss-screws), var(--ss-card); border: 1px solid var(--ss-card-border); box-shadow: var(--ss-edge); }
.ss-rs-label { margin: 0 0 6px; font: 600 10px/1 var(--ss-label-font); letter-spacing: .12em; text-transform: uppercase; color: var(--ss-ink-soft); }

.ss-rs-target { display: flex; align-items: center; gap: 10px; padding: 7px 10px; }
.ss-rs-target-text { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font: 12px var(--ss-mono-font); color: var(--ss-phosphor); text-shadow: 0 0 6px var(--ss-phosphor-glow); }
.ss-rs[data-rs-target="clip"] .ss-rs-target-text { color: var(--ss-amber); text-shadow: none; }
.ss-rs-status { margin: 0; padding: 0 4px; font-size: 12px; color: var(--ss-ink-soft); }
.ss-rs-status:empty { display: none; }
.ss-rs[data-rs-state="error"] .ss-rs-status { color: var(--ss-red); }
.ss-rs[data-rs-state="loading"] .ss-rs-status::after { content: ''; display: inline-block; width: 6px; height: 6px; margin-left: 8px; border-radius: 50%; background: var(--ss-amber); animation: ss-blink 1s steps(2) infinite; }

:is(.ss-rs-btn, .ss-rs-lang > button) {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 28px; padding: 0 10px;
  font: 600 11px/1 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; color: var(--ss-ink);
  border: 1px solid var(--ss-rim); border-radius: var(--ss-key-radius); background: var(--ss-key); box-shadow: var(--ss-key-shadow); cursor: pointer;
}
:is(.ss-rs-btn, .ss-rs-lang > button, .ss-rs-chip, .ss-rs-unit):hover:not(:disabled) { background: var(--ss-key-hover); }
:is(.ss-rs-btn, .ss-rs-lang > button, .ss-rs-chip, .ss-rs-unit):active:not(:disabled) { background: var(--ss-key-pressed); box-shadow: none; }
:is(.ss-rs-btn, .ss-rs-lang > button, .ss-rs-chip, .ss-rs-key):disabled { opacity: .45; cursor: default; }
.ss-rs-btn.is-primary { background: var(--ss-primary-grad); box-shadow: var(--ss-primary-shadow); color: #04110e; }
.ss-rs-btn.is-primary[aria-pressed="true"] { box-shadow: var(--ss-primary-shadow), 0 0 12px var(--ss-phosphor-glow); }
.ss-rs :is(button, input, select, textarea):focus-visible { outline: 2px solid var(--ss-phosphor); outline-offset: 2px; }

.ss-rs-chips { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 8px; }
.ss-rs-chip { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 76px; padding: 12px 8px 8px; color: var(--ss-ink); border: 1px solid var(--ss-rim); border-radius: 7px; background: var(--ss-key); box-shadow: var(--ss-key-shadow); cursor: pointer; }
.ss-rs-chip[aria-pressed="true"] { background: var(--ss-key-sel); color: var(--ss-phosphor); border-color: color-mix(in srgb, var(--ss-phosphor) 45%, var(--ss-rim)); }
.ss-rs-led { position: absolute; top: 7px; right: 7px; width: 8px; height: 8px; border-radius: 50%; background: #13301d; box-shadow: inset 0 1px 1px rgba(0, 0, 0, .6); }
.ss-rs-chip[aria-pressed="true"] .ss-rs-led { background: var(--ss-green); box-shadow: 0 0 8px var(--ss-green); }
.ss-rs-chip-art { position: relative; width: 66px; height: 22px; margin: 4px 0; border-radius: 3px; background: linear-gradient(180deg, #2b2e34, #141619); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08), 0 1px 2px rgba(0, 0, 0, .6); }
.ss-rs-chip-art::before, .ss-rs-chip-art::after { content: ''; position: absolute; left: 4px; right: 4px; height: 4px; background: repeating-linear-gradient(90deg, #b9bcc2 0 3px, transparent 3px 7px); }
.ss-rs-chip-art::before { top: -4px; }
.ss-rs-chip-art::after { bottom: -4px; }
.ss-rs-chip-name { font: 600 11px/1.25 var(--ss-label-font); letter-spacing: .04em; text-align: center; }

.ss-rs-text { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 10px; padding: 8px 10px; }
.ss-rs-text > .ss-rs-label { grid-column: 1 / -1; }
.ss-rs-text textarea { min-height: 84px; resize: vertical; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); box-shadow: var(--ss-well-in); color: var(--ss-phosphor); font: 13px/1.45 var(--ss-mono-font); }
.ss-rs-text textarea::placeholder { color: var(--ss-ink-faint); }
.ss-rs-text-side { display: flex; flex-direction: column; align-items: stretch; gap: 8px; }
.ss-rs-lang { display: inline-flex; }
.ss-rs-lang > button { flex: 1; border-radius: 0; }
.ss-rs-lang > button:first-child { border-radius: var(--ss-key-radius) 0 0 var(--ss-key-radius); }
.ss-rs-lang > button:last-child { border-radius: 0 var(--ss-key-radius) var(--ss-key-radius) 0; }
.ss-rs-lang > button[aria-pressed="true"] { background: var(--ss-key-sel); color: var(--ss-phosphor); }
.ss-rs-text select, .ss-rs-phones input { min-width: 0; height: 28px; padding: 0 6px; border-radius: 5px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); color: var(--ss-phosphor); font: 12px var(--ss-mono-font); }

.ss-rs-strip-wrap { padding: 8px 10px; }
.ss-rs-strip { display: flex; flex-wrap: wrap; gap: 6px; min-height: 44px; padding: 6px; border-radius: 6px; background: var(--ss-screen); border: 1px solid var(--ss-cut); }
.ss-rs-unit { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 4px 7px; border: 1px solid var(--ss-rim); border-radius: 5px; background: var(--ss-key); color: var(--ss-ink); font: 12px var(--ss-label-font); cursor: pointer; }
.ss-rs-unit.is-caret { border-color: var(--ss-phosphor); box-shadow: 0 0 0 1px var(--ss-phosphor); }
.ss-rs-unit.is-error { border-color: var(--ss-red); color: var(--ss-red); background: color-mix(in srgb, var(--ss-red) 14%, var(--ss-key)); }
.ss-rs-word { font-weight: 600; }
.ss-rs-syls { display: inline-flex; flex-wrap: wrap; gap: 3px; }
.ss-rs-syl { padding: 1px 4px; border-radius: 3px; background: var(--ss-well-bg); color: var(--ss-phosphor); font: 10px/1.3 var(--ss-mono-font); }
.ss-rs-unit.is-error .ss-rs-syl { color: var(--ss-red); }
.ss-rs-phones { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; }
.ss-rs-phones > .ss-rs-label { flex-basis: 100%; margin: 0; }
.ss-rs-phones input { flex: 1 1 220px; text-transform: uppercase; }
.ss-rs-phones input[aria-invalid="true"] { border-color: var(--ss-red); }
.ss-rs-phones-error { flex-basis: 100%; font-size: 12px; color: var(--ss-red); }
.ss-rs-phones-error:empty { display: none; }

.ss-rs-knobs { display: flex; flex-wrap: wrap; gap: 10px 18px; padding: 8px 12px; }
.ss-rs-knob { display: inline-flex; flex-direction: column; align-items: center; gap: 3px; min-width: 64px; }
.ss-rs-knob-label { font: 600 10px/1 var(--ss-label-font); letter-spacing: .1em; text-transform: uppercase; color: var(--ss-ink-soft); }
.ss-rs-knob-value { font: 11px var(--ss-mono-font); color: var(--ss-phosphor); }

.ss-rs-transport { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 7px 10px; }

.ss-rs-keys-wrap { padding: 8px 10px; }
.ss-rs-keys { display: flex; height: 96px; user-select: none; touch-action: none; }
.ss-rs-key { position: relative; flex: 1 1 0; min-width: 0; display: flex; align-items: flex-end; justify-content: center; padding: 0 0 6px; border: 1px solid #2a2a2a; border-radius: 0 0 5px 5px; background: linear-gradient(180deg, #f3f0e7, #d8d3c5); color: #555; font: 600 10px/1 var(--ss-mono-font); cursor: pointer; }
.ss-rs-key.is-black { z-index: 1; flex: 0 0 3.4%; height: 60%; margin: 0 -1.7%; border-color: #000; background: linear-gradient(180deg, #2d2d2d, #0d0d0d); color: #bbb; }
.ss-rs-key.is-down { background: var(--ss-phosphor); color: #04110e; }
.ss-rs-key.is-black.is-down { background: color-mix(in srgb, var(--ss-phosphor) 70%, #000); }

.ss-rs-clipbar [data-rs-clip-open] { margin-left: auto; min-height: 24px; padding: 0 8px; font: 600 10px/1 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; color: var(--ss-ink); border: 1px solid var(--ss-rim); border-radius: var(--ss-key-radius); background: var(--ss-key); box-shadow: var(--ss-key-shadow); cursor: pointer; }
.ss-rs-clipbar [data-rs-clip-open]:hover:not(:disabled) { background: var(--ss-key-hover); }
.ss-rs-clipbar [data-rs-clip-open]:disabled { opacity: .45; cursor: default; }

@media (max-width: 720px) {
  .ss-rs-chips { grid-template-columns: minmax(0, 1fr); }
  .ss-rs-text { grid-template-columns: minmax(0, 1fr); }
}
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: the seven `p5*` lines through `    p5PanelModule ok`, then `  p5Panel ok`, `synth-studio-speech: all checks passed`, `exit 0`.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech.js ui/css/desktop-app-synth-studio-speech.css scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```

Expected: exactly the three paths. A dirty speech test uses the keep-hunk protocol (marker `p5`).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): Speech tab panel and styles" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse --short HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: a partial detect-changes result, the commit, the sha, then `0`.

---

### Task 5: Workspace mode and `synth-studio.js` wiring

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-workspace.js:3`, `:4`, `:134` (after `let sdActive = false;`), `:218` (after the SID toggle), `:346`, `:350`
- Modify: `ui/js/desktop/apps/synth-studio.js` (line numbers checked 2026-12-16 against plan 4's code): `:54`, `:56`, `:163` (plan 4's `onSpeechClip`), `:170–172`, `:196`, `:202`, `:213`, `:225`, `:237`, after `:243`, `:388–389`, above `:635` (`function loadProject`), `:1061–1062`, `:1080`, `:1092`–`:1095` (`audition`), `:1135` (`noteOn`), `:1562`, `:1575`, `:1629`, `:1635`. Anchor on the quoted text; the numbers are for orientation only.
- Modify: `scripts/test-synth-studio-speech.mjs` (`p5Wiring`; new `p5Panel` body)
- Modify: `scripts/test-synth-studio-recording.mjs` (stubs for the new free identifiers of `noteOn`/`stop`; two new checks)
- Test: `scripts/test-synth-studio-speech.mjs`, `scripts/test-synth-studio-recording.mjs`

- [ ] **Step 1: Write the failing test**

Shared-file checks:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/js/desktop/apps/synth-studio.js; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-recording.mjs; $LASTEXITCODE
```

Expected: `0`, `0` and `0`. Note any `1`: that file is staged with the keep-hunk protocol in Step 5.

**Recording test (`scripts/test-synth-studio-recording.mjs`).** This test pulls `noteOn` and `stop` out of `synth-studio.js` and runs them inside `with (state)`. The new `noteOn` line calls `speechNoteOn`, and the new `stop` line uses `spLive`, `sessionKey()`, `speech`, `tracker` and `sid`. None of them is defined in the test, so each needs a stub on `state`. Six edits:

R1. Replace
```js
    return new Function('state', `with (state) { ${eventCount}\n${functions}\nreturn { startRecording, noteOn, controller, finishRecording }; }`)(state);
```
with
```js
    return new Function('state', `with (state) { ${eventCount}\n${functions}\nreturn { startRecording, noteOn, controller, finishRecording, stop }; }`)(state);
```

R2. Insert directly above `function harness(initial) {`:
```js
function projectWithSpeechTrack() {
    const project = M.create('Speech recording');
    M.addTrack(project, 'speech');
    return M.validate(project);
}

```

R3. Replace
```js
        composer: null, stage: null, notice(){}, storageState: {}, live: new Map(), errors: [], playCalls: 0,
```
with
```js
        composer: null, stage: null, notice(){}, storageState: {}, live: new Map(), errors: [], playCalls: 0,
        tracker: null, sid: null, speech: null, spLive: null, ctx: { sessionKey: 'sk-test' }, audioNotes: 0, speechCalls: [],
        sessionKey() { return this.ctx.sessionKey; },
        speechNoteOn(t, pitch, velocity, key) { state.speechCalls.push({ instrument: t.instrument, pitch, velocity, key }); return () => {}; },
```

R4. Replace
```js
            noteOn: () => () => {},
```
with
```js
            noteOn: () => { state.audioNotes++; return () => {}; },
```

R5. Insert directly above the line `console.log('Synth Studio recording-boundary checks passed.');`:
```js
// Plan 5: a speech track's live note goes through speechNoteOn (key channel:pitch), a synth track's through audio.noteOn.
{
    const speech = harness(projectWithSpeechTrack());
    await speech.api.noteOn(60, 0.8, globalThis.performance.now(), 1);
    assert.deepEqual(speech.state.errors, []);
    assert.deepEqual(speech.state.speechCalls, [{ instrument: 'speech', pitch: 60, velocity: 0.8, key: '1:60' }]);
    assert.equal(speech.state.audioNotes, 0);
    assert.equal(typeof speech.state.live.get('1:60')?.release, 'function');
    const synth = harness(projectWithClipCount(0));
    await synth.api.noteOn(60, 0.8, globalThis.performance.now(), 1);
    assert.equal(synth.state.audioNotes, 1);
    assert.deepEqual(synth.state.speechCalls, []);
}

// Plan 5: stop() releases every live speech note of this window by the session-key prefix, panel voices included.
{
    const { state, api } = harness(projectWithSpeechTrack());
    const prefixes = [];
    state.ctx = { sessionKey: 'sk-7' };
    state.spLive = { allOff: prefix => prefixes.push(prefix) };
    api.stop();
    assert.deepEqual(prefixes, ['sk-7|']);
    for (const key of ['sk-7|1:60', 'sk-7|audition:64', 'sk-7|panel:C4']) assert.ok(key.startsWith(prefixes[0]), key + ' is released by the prefix');
    assert.ok(!'sk-70|1:60'.startsWith(prefixes[0]), 'another window with a longer key is not released');
}

```

R6. Nothing else. The check in R5 fails before Step 3 because plan 4's `noteOn` line returns `null` for a speech track (no `speechCalls`), and `stop()` has no `allOff` call.

If `api.stop()` throws a `ReferenceError` for another free identifier, add that name to the stub line of R3 (value `null`) and run again.

Insert directly above `async function p5Panel() {`:

```js
async function p5Wiring(d) {
  const { assert, read } = d;
  const ws = read('ui/js/desktop/apps/synth-studio-workspace.js');
  assert.match(ws, /const MODES = \[[^\]]*'sid', 'speech'\];/, 'workspace MODES ends with speech');
  for (const s of ["sid: 'sid', speech: 'speech' };", "speech.className = 'ss-rs-workbench';", 'options.onSpeech(spOn)', 'isSpeech: () => spActive,']) assert.ok(ws.includes(s), 'workspace has ' + s);
  const app = read('ui/js/desktop/apps/synth-studio.js');
  for (const s of [
    "speech: 'shortcuts_speech' }",
    'let spLive = null;',
    'function ensureSpeech()',
    'onSpeech: active => { if (active) ensureSpeech(); speech?.activate?.(active); }',
    'if (workspace.isSpeech?.()) ensureSpeech()?.activate?.(true, { restored: true });',
    "'9': 'speech' }",
    'if (workspace.isSpeech?.()) return;',
    'speech?.dispose?.();',
    "spLive?.allOff(sessionKey() + '|')",
    'function speechAudition(',
    'await speechAudition(pitch, instrument); return;',
    'speech: () => speech',
    'function speechNoteOn(',
    'function newSpeechTrack(',
    'function speechClipOpen(',
    'data-rs-clip-open',
    'speechClipOpen(info)',
    'playBuffer: (t, b, opts) => audio.playBuffer(t, b, opts)',
    "t.instrument === 'speech' ? speechNoteOn(t, pitch, velocity, key) : audio.noteOn(t, pitch, velocity)",
    "key: sessionKey() + '|' + key"
  ]) assert.ok(app.includes(s), 'synth-studio.js has ' + s);
  assert.ok(!app.includes("id + '|'"), 'live speech keys never use the bare window id');
  assert.equal(app.split("spLive?.allOff(sessionKey() + '|')").length - 1, 2, 'stop() and dispose() release by the session-key prefix');
  assert.equal(app.split('speech?.stop?.()').length - 1, 6, 'speech stops in the 4 other beforePlay hooks, in play() and in stop()');
  assert.ok(app.split('speech?.refresh?.()').length - 1 >= 2, 'refresh() and onSelect refresh the Speech tab');
  const audio = read('ui/js/desktop/apps/synth-studio-audio.js');
  assert.ok(audio.includes('scheduleNote, noteOn, playBuffer, addController'), 'the engine returns playBuffer');
  console.log('    p5Wiring ok');
}
```

Replace the whole `p5Panel` function with:

```js
async function p5Panel() {
  const d = await p5Deps();
  await p5PlayBuffer(d);
  await p5Live(d);
  await p5Wav(d);
  await p5Keys(d);
  await p5Voice(d);
  await p5Strip(d);
  await p5PanelModule(d);
  await p5Wiring(d);
  console.log('  p5Panel ok');
}
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: `    p5PanelModule ok`, then `AssertionError [ERR_ASSERTION]: workspace MODES ends with speech`, then `exit 1`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-recording.mjs; "exit $LASTEXITCODE"
```

Expected: an `AssertionError` from the new speech `noteOn` check (`speechCalls` is `[]`, one call expected), then `exit 1`.

- [ ] **Step 3: Implement**

GitNexus impact before the edits:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "audition" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "noteOn" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "refresh" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "stop" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "play" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "render" --direction upstream --repo .
```

These are generic names. They resolve to several files or to UNKNOWN. Confirm the in-file callers by text search:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern '\baudition\(|[^.]\bnoteOn\(|\brefresh\(\)|[^.?]\bstop\(|[^.?]\bplay\(' | Measure-Object | Select-Object Count
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioWorkspace\.create\(' | Select-Object Path, LineNumber
```

Expected: many matches inside `synth-studio.js`, and the workspace created only in `synth-studio.js`. The edits add calls to optional members (`speech?.…`). The only behaviour change for non-speech tracks is none. Risk: MEDIUM for `synth-studio.js` (central file); report it. Warn if any graph result says HIGH or CRITICAL.

**Workspace (`synth-studio-workspace.js`).**

W1. Replace `'tracker', 'sid'];` with `'tracker', 'sid', 'speech'];`.

W2. Replace `tracker: 'tracker', sid: 'sid' };` with `tracker: 'tracker', sid: 'sid', speech: 'speech' };`.

W3. Replace

```js
        let sdActive = false;
```

with

```js
        let sdActive = false;
        const speech = document.createElement('section');
        speech.className = 'ss-rs-workbench';
        speech.dataset.speechPanel = '';
        speech.hidden = true;
        root.insertBefore(speech, root.querySelector('[data-midi-panel]') || root.querySelector('.ss-footer'));
        let spActive = false;
```

W4. Replace

```js
                if (started && typeof options.onSid === 'function') options.onSid(sdOn);
            }
```

with

```js
                if (started && typeof options.onSid === 'function') options.onSid(sdOn);
            }
            const spOn = view.panel === 'speech';
            speech.hidden = !spOn;
            if (spOn !== spActive) {
                spActive = spOn;
                if (started && typeof options.onSpeech === 'function') options.onSpeech(spOn);
            }
```

W5. Replace

```js
            sid,
            welcome,
```

with

```js
            sid,
            speech,
            welcome,
```

W6. Replace `            isSid: () => sdActive,` with

```js
            isSid: () => sdActive,
            isSpeech: () => spActive,
```

**App (`synth-studio.js`).**

E1 (:54). Replace `tracker: 'shortcuts_tracker', sid: 'shortcuts_sid' };` with `tracker: 'shortcuts_tracker', sid: 'shortcuts_sid', speech: 'shortcuts_speech' };`.

E2 (:56). Replace

```js
        let workspace, composer, stage, strudel, rb338, tracker, sid, parameterGesture = null;
```

with

```js
        let workspace, composer, stage, strudel, rb338, tracker, sid, speech, parameterGesture = null;
        let spLive = null; // the page-wide Retro Speech live engine (SynthStudioSpeechHost.live()), set on the first live speech note
```

E3 (plan 4's editor option). Replace `onSpeechClip: renderSpeechClip,` with

```js
            onSpeechClip: info => { renderSpeechClip(info); speechClipOpen(info); },
```

Keep the line's original indentation.

E4 (onSelect, :170–172). Replace

```js
                composer?.refresh();
                stage?.refresh();
                window.SynthStudioControls?.upgradeAll?.(root);
```

with

```js
                composer?.refresh();
                stage?.refresh();
                speech?.refresh?.();
                window.SynthStudioControls?.upgradeAll?.(root);
```

E5 (:196). Replace

```js
            onSid: active => { if (active) ensureSid(); sid?.activate?.(active); }
```

with

```js
            onSid: active => { if (active) ensureSid(); sid?.activate?.(active); },
            onSpeech: active => { if (active) ensureSpeech(); speech?.activate?.(active); }
```

E6 (:202). Replace `beforePlay: () => { rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); generation++;` with `beforePlay: () => { rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); speech?.stop?.(); generation++;`.

E7 (:213). Replace `beforePlay: () => { generation++; strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); composer?.stop();` with `beforePlay: () => { generation++; strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); speech?.stop?.(); composer?.stop();`.

E8 (:225). Replace `composer?.stop(); rb338?.stop?.(); sid?.stop?.(); if (playing)` with `composer?.stop(); rb338?.stop?.(); sid?.stop?.(); speech?.stop?.(); if (playing)`.

E9 (:237). Replace `composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); if (playing)` with `composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); speech?.stop?.(); if (playing)`. Do E9 before E10.

E10 (after :243). Replace

```js
        if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });
```

with

```js
        if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });
        function ensureSpeech() {
            if (!speech && !disposed && window.SynthStudioSpeech) {
                speech = window.SynthStudioSpeech.create(workspace.speech, {
                    tr, esc, signal, root, windowId: sessionKey(), notice, blocked, readonly, ctx,
                    confirm: (title, text) => ctx.confirmDialog?.(title, text),
                    beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); } },
                    audio: { unlock: () => audio.unlock(), playBuffer: (t, b, opts) => audio.playBuffer(t, b, opts) }, // (amended 2026-12-16: no meter, review fix C12)
                    project, selection: () => editor.selection(), mutate, select: (t, c) => editor.select(t, c),
                    newSpeechTrack, replaceProject
                });
            }
            return speech;
        }
        if (workspace.isSpeech?.()) ensureSpeech()?.activate?.(true, { restored: true });
```

E11 (refresh, :388–389). Replace

```js
            stage?.refresh();
            strudel?.refresh();
```

with

```js
            stage?.refresh();
            strudel?.refresh();
            speech?.refresh?.();
```

E12. Insert directly above the line `        function loadProject(p) {`:

```js
        // Plan 5: "Open in Speech tab" in the Arrange clip bar of a speech clip.
        function speechClipOpen(info) {
            const h = info?.host;
            if (!h || h.querySelector('[data-rs-clip-open]')) return;
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.rsClipOpen = '';
            b.textContent = tr('rs_clip_open');
            if (!window.SynthStudioSpeech) b.disabled = true;
            b.addEventListener('click', () => { editor.select(info.trackId, info.clipId); workspace.panel('speech'); ensureSpeech()?.refresh?.(); }, { signal });
            h.appendChild(b);
        }

        // The text a live note sings when the Speech tab is not loaded: the selected speech clip, else the free text.
        function selectedClipText(t) {
            const sel = editor.selection(), c = t && sel.trackId === t.id ? t.clips.find(x => x.id === sel.clipId) : null;
            if (c && c.speech) return { text: String(c.speech.text || ''), lang: c.speech.lang === 'de' ? 'de' : 'en' };
            const f = window.SynthStudioSpeech?.readFree?.();
            return f ? { text: f.text, lang: f.lang } : { text: '', lang: 'en' };
        }

        // Plan 5: live speech notes (computer keyboard, MIDI, auditions) sing through SynthStudioSpeechHost.live().
        // Keys start with this window's sessionKey() and '|' (the Speech tab's panel keys do too), so stop() and dispose() silence exactly this window's notes.
        function speechNoteOn(t, pitch, velocity, key, voice = t?.speech) {
            const H = window.SynthStudioSpeechHost;
            if (!H?.live || !voice) return null;
            spLive = spLive || H.live();
            const src = speech?.liveSource?.() || selectedClipText(t);
            const target = isSpeechTrack(t) ? t : null;
            return spLive.noteOn({ key: sessionKey() + '|' + key, voice, pitch, velocity, text: src.text, lang: src.lang, play: (b, opts) => audio.playBuffer(target, b, opts) });
        }

        // Plan 5 (P13): "New speech track" adds a speech track and a 4-bar clip holding the text,
        // one quarter note per syllable (at most 16) at A3.
        async function newSpeechTrack({ chip, text, lang } = {}) {
            if (blocked()) return null;
            const H = window.SynthStudioSpeechHost, value = String(text ?? ''), language = lang === 'de' ? 'de' : 'en';
            let count = 1;
            try {
                const parsed = await H?.parse?.(value, language);
                count = Math.max(1, Math.min(16, parsed?.syllables?.filter(s => !s.melisma).length || 1));
            } catch (_) { count = 1; }
            if (disposed || blocked()) return null;
            let trackId = '', clipId = '';
            const ok = mutate(p => {
                const t = M.addTrack(p, 'speech');
                t.name = tr('rs_instrument');
                if (M.SPEECH_CHIPS.includes(chip)) t.speech.chip = chip;
                const c = M.createClip('speech', 0);
                c.name = tr('clip');
                c.length = BAR * 4;
                c.speech = { text: value, lang: language };
                c.notes = Array.from({ length: count }, (_, i) => ({ id: M.newID('note'), pitch: 57, start: i * PPQ, duration: PPQ, velocity: 0.8 }));
                t.clips.push(c);
                trackId = t.id;
                clipId = c.id;
            });
            if (!ok || !trackId) return null;
            editor.select(trackId, clipId);
            return { trackId, clipId };
        }

```

E13 (play, :1061–1062). Replace

```js
            strudel?.stop(); rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.();
            if (disposed || busy) return;
```

with

```js
            strudel?.stop(); rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); speech?.stop?.();
            if (disposed || busy) return;
```

E14 (stop, :1080). Replace

```js
            strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); generation++;
```

with

```js
            strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); speech?.stop?.(); spLive?.allOff(sessionKey() + '|'); generation++;
```

E15 (audition). Targeted edit against plan 4's post-edit text. Do not replace the function: plan 4's guard line stays, with the same condition. Two steps.

E15a. Insert directly above the line `        async function audition(pitch = 60, instrument) {`:

```js
        // Plan 5: a speech track, or a speech-* library id, sings one live syllable instead of a synth note.
        async function speechAudition(pitch, instrument) {
            const epoch = generation;
            try {
                await audio.unlock();
                if (disposed || epoch !== generation) return;
                const sel = track(), name = String(instrument || (sel ? '' : selectedInstrument) || ''), chip = name.startsWith('speech-') ? name.slice(7) : '';
                const own = !instrument && isSpeechTrack(sel);
                const voice = own ? sel.speech : M.SPEECH_CHIPS?.includes(chip) ? { ...M.SPEECH_DEFAULTS, chip } : null;
                const release = voice ? speechNoteOn(own ? sel : null, pitch, 0.7, 'audition:' + pitch, voice) : null;
                later(() => release?.(), 300);
            } catch (error) { fail(error); }
        }
```

E15b. In `audition`, replace plan 4's two lines (a comment and the guard):

```js
            // Retro Speech has no synth voice to audition until plan 5 routes it through the live renderer.
            if (String(instrument || '').startsWith('speech-') || (!instrument && (isSpeechTrack(track()) || (!track() && String(selectedInstrument).startsWith('speech-'))))) return;
```

with:

```js
            // Plan 5: the same guard as plan 4 (a speech-* id, or a speech track or speech default selected), now routed to the live renderer.
            if (String(instrument || '').startsWith('speech-') || (!instrument && (isSpeechTrack(track()) || (!track() && String(selectedInstrument).startsWith('speech-'))))) { await speechAudition(pitch, instrument); return; }
```

The condition is character-for-character plan 4's. The rest of `audition` (the `stage?.active()` line, `epoch`, the synth path) is untouched. Pre-flight checked that the guard line exists exactly once.

E16 (noteOn, :1135). Replace the single line below (plan 4 made it silent for speech; the line stays inline and uses `t.instrument` because `scripts/test-synth-studio-recording.mjs` extracts `noteOn` without helpers such as `isSpeechTrack`):

```js
                note.release = t.instrument === 'speech' ? null : audio.noteOn(t, pitch, velocity);
```

with:

```js
                note.release = t.instrument === 'speech' ? speechNoteOn(t, pitch, velocity, key) : audio.noteOn(t, pitch, velocity);
```

`speechNoteOn` is the only new free identifier in `noteOn`. The recording test gets a stub for it in Step 1 (R3).

E17 (:1562). Replace `'7': 'tracker', '8': 'sid' };` with `'7': 'tracker', '8': 'sid', '9': 'speech' };`.

E18 (:1575). Replace

```js
            if (workspace.isSid?.()) return;
```

with

```js
            if (workspace.isSid?.()) return;
            // The Speech tab owns the keyboard (Space, Esc and the note keys) while it is shown.
            if (workspace.isSpeech?.()) return;
```

E19 (:1629). Replace `sid?.dispose?.(); sdRelease?.(); sdRelease = null;` with `sid?.dispose?.(); sdRelease?.(); sdRelease = null; speech?.dispose?.(); spLive?.allOff(sessionKey() + '|'); spLive = null;`.

E20 (:1635). Replace

```js
            sid: () => sid
        };
```

with

```js
            sid: () => sid,
            speech: () => speech
        };
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: the `p5*` lines through `    p5Wiring ok`, then `  p5Panel ok`, `synth-studio-speech: all checks passed`, `exit 0`.

Syntax check of the two edited files:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node --check ui/js/desktop/apps/synth-studio.js; node --check ui/js/desktop/apps/synth-studio-workspace.js; "exit $LASTEXITCODE"
```

Expected: no output except `exit 0`.

The recording test runs the new `noteOn` line and the new `stop` line in a sandbox:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-recording.mjs; "exit $LASTEXITCODE"
```

Expected: `Synth Studio recording-boundary checks passed.`, then `exit 0`.

- [ ] **Step 5: GitNexus + commit**

Stage. `synth-studio-workspace.js` is not shared. `synth-studio.js` is shared: use `git add` if Step 1 printed `0`. Otherwise use the keep-hunk protocol with marker `speech|Speech` (every plan-5 hunk in that file names speech).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-workspace.js ui/js/desktop/apps/synth-studio.js scripts/test-synth-studio-speech.mjs scripts/test-synth-studio-recording.mjs
```

Dirty `synth-studio.js` only, instead of adding it above (a dirty `scripts/test-synth-studio-recording.mjs` is handled the same way, with marker `speech|Speech|sessionKey|audioNotes`):

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\keep-hunk.mjs ui/js/desktop/apps/synth-studio.js "speech|Speech" C:\disposable\speech\own.patch
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git apply --cached C:\disposable\speech\own.patch
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached -- ui/js/desktop/apps/synth-studio.js
```

Read the cached diff. It must show only plan-5 lines. If not, run `git restore --staged -- ui/js/desktop/apps/synth-studio.js`, then stop and report.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```

Expected: exactly the four paths (`synth-studio-workspace.js`, `synth-studio.js`, `test-synth-studio-speech.mjs`, `test-synth-studio-recording.mjs`).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): Speech workspace mode, Alt+9 and live speech notes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse --short HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: a partial detect-changes result naming `audition`, `noteOn`, `refresh`, `stop`, `play` and the workspace `render`; the commit; the sha; then `0`.

---

### Task 6: Bundle, lazy loading and registration test

**Files:**
- Modify: `scripts/build-ui-bundles.js:181` (insert after the SID entry; shared, dirty)
- Create: `ui/js/desktop/bundles/synth-studio-speech.bundle.js` (generated by `npm run build:ui`)
- Modify: `ui/js/desktop/core/module-loader.js:437` (shared)
- Modify: `scripts/test-synth-studio-registration.mjs:49` area (shared; the line plan 4 gave the speech host)
- Modify: `scripts/test-synth-studio-speech.mjs` (`p5Bundle`; new `p5Panel` body)
- Test: `scripts/test-synth-studio-registration.mjs`, `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Shared-file checks:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($f in 'scripts/build-ui-bundles.js','ui/js/desktop/core/module-loader.js','scripts/test-synth-studio-registration.mjs','scripts/test-synth-studio-speech.mjs') { git diff --quiet -- $f; "$f $LASTEXITCODE" }
```

Expected: `scripts/build-ui-bundles.js 1` (another session's line), and `0` for the others unless pre-flight Step 4 listed them. Note each result.

In `scripts/test-synth-studio-registration.mjs`, replace

```js
'/js/desktop/apps/synth-studio-speech-host.js',
```

with

```js
'/js/desktop/apps/synth-studio-speech-host.js', '/js/desktop/bundles/synth-studio-speech.bundle.js',
```

In `scripts/test-synth-studio-speech.mjs`, insert directly above `async function p5Panel() {`:

```js
async function p5Bundle(d) {
  const { assert, read, vm } = d;
  const PARTS = [
    'ui/js/desktop/apps/synth-studio-speech-voice.js',
    'ui/js/desktop/apps/synth-studio-speech-strip.js',
    'ui/js/desktop/apps/synth-studio-speech-keys.js',
    'ui/js/desktop/apps/synth-studio-speech.js'
  ];
  const builder = read('scripts/build-ui-bundles.js');
  const entry = "out: 'ui/js/desktop/bundles/synth-studio-speech.bundle.js'";
  assert.ok(builder.includes(entry), 'build-ui-bundles.js has the speech bundle entry');
  let at = builder.indexOf(entry);
  for (const part of PARTS) {
    const next = builder.indexOf("'" + part + "'", at);
    assert.ok(next > at, 'bundle part in order: ' + part);
    at = next;
  }
  const bundle = read('ui/js/desktop/bundles/synth-studio-speech.bundle.js');
  assert.ok(bundle.startsWith('// Generated by scripts/build-ui-bundles.js. Do not edit by hand.'));
  let pos = 0;
  for (const part of PARTS) {
    const next = bundle.indexOf('/* ' + part + ' */', pos);
    assert.ok(next >= pos, 'the bundle holds ' + part + ' in order');
    pos = next + 1;
  }
  const loader = read('ui/js/desktop/core/module-loader.js');
  assert.match(loader, /'\/js\/desktop\/apps\/synth-studio-speech-host\.js',\s*'\/js\/desktop\/bundles\/synth-studio-speech\.bundle\.js',\s*'\/js\/desktop\/apps\/synth-studio\.js'/, 'module-loader loads the bundle after the host and before the app');
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(bundle, sandbox);
  for (const [name, fn] of [['SynthStudioSpeechVoice', 'normalizeVoice'], ['SynthStudioSpeechStrip', 'markup'], ['SynthStudioSpeechKeys', 'noteForCode'], ['SynthStudioSpeech', 'create']]) {
    assert.equal(typeof sandbox[name]?.[fn], 'function', 'the bundle defines ' + name + '.' + fn);
  }
  console.log('    p5Bundle ok');
}
```

Replace the whole `p5Panel` function with:

```js
async function p5Panel() {
  const d = await p5Deps();
  await p5PlayBuffer(d);
  await p5Live(d);
  await p5Wav(d);
  await p5Keys(d);
  await p5Voice(d);
  await p5Strip(d);
  await p5PanelModule(d);
  await p5Wiring(d);
  await p5Bundle(d);
  console.log('  p5Panel ok');
}
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-registration.mjs; "exit $LASTEXITCODE"
```

Expected: `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` (the script list), then `exit 1`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: `    p5Wiring ok`, then `AssertionError [ERR_ASSERTION]: build-ui-bundles.js has the speech bundle entry`, then `exit 1`.

- [ ] **Step 3: Implement**

No function is edited, so there is no impact step. These are configuration arrays.

In `scripts/build-ui-bundles.js`, replace

```js
      'ui/js/desktop/apps/synth-studio-sid.js'
    ]
  },
```

with

```js
      'ui/js/desktop/apps/synth-studio-sid.js'
    ]
  },
  {
    out: 'ui/js/desktop/bundles/synth-studio-speech.bundle.js',
    parts: [
      'ui/js/desktop/apps/synth-studio-speech-voice.js',
      'ui/js/desktop/apps/synth-studio-speech-strip.js',
      'ui/js/desktop/apps/synth-studio-speech-keys.js',
      'ui/js/desktop/apps/synth-studio-speech.js'
    ]
  },
```

In `ui/js/desktop/core/module-loader.js`, replace

```js
'/js/desktop/apps/synth-studio-speech-host.js', '/js/desktop/apps/synth-studio.js'
```

with

```js
'/js/desktop/apps/synth-studio-speech-host.js', '/js/desktop/bundles/synth-studio-speech.bundle.js', '/js/desktop/apps/synth-studio.js'
```

`npm run build:ui` regenerates every bundle, including bundles that another session has changed (for example the dirty `desktop-theme-fx.bundle.js`). Record the bundle state first:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --short -- ui/js/desktop/bundles
```

Note the printed lines (probably ` M ui/js/desktop/bundles/desktop-theme-fx.bundle.js`, or nothing). Build the bundles:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --short -- ui/js/desktop/bundles
```

Expected: a list of `Built …` lines, including `Built ui/js/desktop/bundles/synth-studio-speech.bundle.js (4 parts)`. The second status shows `?? ui/js/desktop/bundles/synth-studio-speech.bundle.js` plus the lines noted before. Any other bundle that is new in that list was rewritten by the build, not by this plan: leave it unstaged and mention it in the report. Do not restore or stage it.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-registration.mjs; "exit $LASTEXITCODE"
```

Expected: `Synth Studio registration: lazy assets, dependency order, i18n section, and .aurasynth routes pass`, then `exit 0`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: the `p5*` lines through `    p5Bundle ok`, then `  p5Panel ok`, `synth-studio-speech: all checks passed`, `exit 0`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run check:ui
```

Expected: among the lines, `Checked ui/js/desktop/bundles/synth-studio-speech.bundle.js (4 parts)`. If the command fails only on a bundle that is not the speech bundle (for example an `Outdated …` line for another session's dirty theme bundle), note it and go on.

- [ ] **Step 5: GitNexus + commit**

`scripts/build-ui-bundles.js` is dirty (another session). Stage only the speech hunk:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\keep-hunk.mjs scripts/build-ui-bundles.js "synth-studio-speech" C:\disposable\speech\own.patch
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git apply --cached C:\disposable\speech\own.patch
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached -- scripts/build-ui-bundles.js
```

Expected: `kept 1 of N hunks; 1 kept hunks also change unmarked lines - read git diff --cached`. Our own `{`, `parts: [`, `]` and `},` lines do not hold the marker, so the kept hunk counts as mixed. The cached diff must show only the ten added lines of the speech entry. If it shows another session's line, run `git restore --staged -- scripts/build-ui-bundles.js`, then stop and report.

`module-loader.js` and the registration test: if clean in Step 1, `git add` them. If dirty, use the keep-hunk protocol with marker `synth-studio-speech` (both changed lines hold it).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/core/module-loader.js scripts/test-synth-studio-registration.mjs ui/js/desktop/bundles/synth-studio-speech.bundle.js scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```

Expected: exactly these five paths:
- `scripts/build-ui-bundles.js`;
- `scripts/test-synth-studio-registration.mjs`;
- `scripts/test-synth-studio-speech.mjs`;
- `ui/js/desktop/bundles/synth-studio-speech.bundle.js`;
- `ui/js/desktop/core/module-loader.js`.

Stage only the named paths above, never `git add -A`, `git add .` or `git add ui/js/desktop/bundles`. Prove that no other bundle is staged:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only | Select-String 'bundles/'
```

Expected: exactly one line, `ui/js/desktop/bundles/synth-studio-speech.bundle.js`. If any other `bundles/` path shows (for example `desktop-theme-fx.bundle.js`), run `git restore --staged -- <that path>`, run the check again, and report it. The same rule holds for `scripts/build-ui-bundles.js`: only the speech hunk is staged (the cached diff above), not another session's hunk. Other bundles rewritten by `npm run build:ui` stay unstaged and uncommitted: they belong to the other session.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "build(speech): Speech tab bundle and lazy loading" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse --short HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: a partial detect-changes result, the commit, the sha, then `0`.

---

### Task 7: Strings (29 keys) and Alt+1–9

**Files:**
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`. Insert after the last `synthStudio.` key, which is a plan 4 `rs_*` key. Replace Alt+1–8 in six `shortcuts_*` keys (en: currently :15053, :15054, :15056, :15057, :15282, :15551 in `en.json`, checked 2026-12-16).
- Modify: `scripts/test-synth-studio-speech.mjs` (`p5I18n`; new `p5Panel` body)
- Scratch: `C:\disposable\speech\p5-i18n.json`, `C:\disposable\speech\p5-merge-i18n.mjs`
- Test: `scripts/test-synth-studio-speech.mjs`, `scripts/test-synth-studio-registration.mjs`

- [ ] **Step 1: Write the failing test**

Shared-file checks:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($l in 'cs','da','de','el','en','es','fr','hi','it','ja','nl','no','pl','pt','sv','zh') { git diff --quiet -- "ui/lang/desktop/$l.json"; "$l $LASTEXITCODE" }
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: 16 lines ending in ` 0`, then `0`. Note any `1`.

Insert directly above `async function p5Panel() {`:

```js
async function p5I18n(d) {
  const { assert, read } = d;
  const KEYS = ['mode_speech', 'shortcuts_speech', 'rs_target_free', 'rs_target_clip', 'rs_new_track', 'rs_chip_pick', 'rs_text', 'rs_text_placeholder', 'rs_presets', 'rs_preset_greeting', 'rs_strip', 'rs_strip_edit', 'rs_phones_save', 'rs_phones_cancel', 'rs_phone_error', 'rs_speed', 'rs_glide', 'rs_vibrato_depth', 'rs_vibrato_rate', 'rs_clock', 'rs_speak', 'rs_stop', 'rs_export_wav', 'rs_exported', 'rs_keys', 'rs_clip_open', 'rs_loading', 'rs_speaking', 'rs_speak_failed'];
  assert.equal(KEYS.length, 29);
  const DASH = String.fromCodePoint(0x2013);
  const alt = n => new RegExp('Alt\\s*\\+\\s*1\\s*[' + DASH + '-]\\s*' + n);
  const SHORTCUTS = ['shortcuts_mix', 'shortcuts_perform', 'shortcuts_sound', 'shortcuts_strudel', 'shortcuts_tracker', 'shortcuts_sid', 'shortcuts_speech'];
  const locales = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
  const en = JSON.parse(read('ui/lang/desktop/en.json'));
  for (const loc of locales) {
    const dict = JSON.parse(read('ui/lang/desktop/' + loc + '.json'));
    for (const k of KEYS) {
      const v = dict['synthStudio.' + k];
      assert.equal(typeof v, 'string', loc + ' has synthStudio.' + k);
      assert.ok(v.trim().length > 0, loc + ' synthStudio.' + k + ' is not empty');
      for (const ph of ['{track}', '{clip}', '{word}', '{phone}']) {
        if (en['synthStudio.' + k].includes(ph)) assert.ok(v.includes(ph), loc + ' keeps ' + ph + ' in ' + k);
      }
      if (loc !== 'en') assert.notEqual(v, en['synthStudio.' + k], loc + ' translates ' + k);
    }
    for (const k of SHORTCUTS) assert.match(dict['synthStudio.' + k], alt(9), loc + ' ' + k + ' says Alt+1-9');
    for (const [k, v] of Object.entries(dict)) {
      if (k.startsWith('synthStudio.')) assert.ok(!alt(8).test(v), loc + ' ' + k + ' still says Alt+1-8');
    }
  }
  console.log('    p5I18n ok');
}
```

Replace the whole `p5Panel` function with:

```js
async function p5Panel() {
  const d = await p5Deps();
  await p5PlayBuffer(d);
  await p5Live(d);
  await p5Wav(d);
  await p5Keys(d);
  await p5Voice(d);
  await p5Strip(d);
  await p5PanelModule(d);
  await p5Wiring(d);
  await p5Bundle(d);
  await p5I18n(d);
  console.log('  p5Panel ok');
}
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: `    p5Bundle ok`, then `AssertionError [ERR_ASSERTION]: cs has synthStudio.mode_speech`, then `exit 1`.

- [ ] **Step 3: Implement**

No function is edited. These are data files.

Write `C:\disposable\speech\p5-i18n.json` with the file-write tool (literal characters, no escapes):

```json
{
  "cs": {
    "mode_speech": "Řeč",
    "shortcuts_speech": "Esc: zastavit · Z–M / Q–P: zpívat · Mezerník: vyslovit/zastavit · Alt+1–9: zobrazení",
    "rs_target_free": "Volný text",
    "rs_target_clip": "Úpravy: {track} · {clip}",
    "rs_new_track": "Nová řečová stopa",
    "rs_chip_pick": "Řečový čip",
    "rs_text": "Text k vyslovení",
    "rs_text_placeholder": "Napište něco k vyslovení nebo zazpívání…",
    "rs_presets": "Předvolby",
    "rs_preset_greeting": "Pozdrav",
    "rs_strip": "Slabiky",
    "rs_strip_edit": "Upravit fonémy slova {word}",
    "rs_phones_save": "Použít tyto fonémy",
    "rs_phones_cancel": "Zrušit",
    "rs_phone_error": "Neznámý foném: {phone}",
    "rs_speed": "Rychlost",
    "rs_glide": "Klouzání",
    "rs_vibrato_depth": "Hloubka vibrata",
    "rs_vibrato_rate": "Rychlost vibrata",
    "rs_clock": "Takt",
    "rs_speak": "Vyslovit",
    "rs_stop": "Zastavit",
    "rs_export_wav": "Exportovat WAV",
    "rs_exported": "Vyslovený text byl exportován jako WAV.",
    "rs_keys": "Testovací klávesnice",
    "rs_clip_open": "Otevřít na kartě Řeč",
    "rs_loading": "Načítání řečového enginu…",
    "rs_speaking": "Mluví…",
    "rs_speak_failed": "Text se nepodařilo vyslovit."
  },
  "da": {
    "mode_speech": "Tale",
    "shortcuts_speech": "Esc: stop · Z–M / Q–P: syng · Mellemrum: tal/stop · Alt+1–9: visninger",
    "rs_target_free": "Fri tekst",
    "rs_target_clip": "Redigerer: {track} · {clip}",
    "rs_new_track": "Nyt talespor",
    "rs_chip_pick": "Talechip",
    "rs_text": "Tekst",
    "rs_text_placeholder": "Skriv noget at sige eller synge…",
    "rs_presets": "Forudindstillinger",
    "rs_preset_greeting": "Hilsen",
    "rs_strip": "Stavelser",
    "rs_strip_edit": "Rediger fonemerne i {word}",
    "rs_phones_save": "Brug disse fonemer",
    "rs_phones_cancel": "Annuller",
    "rs_phone_error": "Ukendt fonem: {phone}",
    "rs_speed": "Hastighed",
    "rs_glide": "Glid",
    "rs_vibrato_depth": "Vibratodybde",
    "rs_vibrato_rate": "Vibratohastighed",
    "rs_clock": "Takt",
    "rs_speak": "Tal",
    "rs_stop": "Stands",
    "rs_export_wav": "Eksportér WAV",
    "rs_exported": "Den talte tekst blev eksporteret som WAV.",
    "rs_keys": "Testtastatur",
    "rs_clip_open": "Åbn i fanen Tale",
    "rs_loading": "Indlæser talemotoren…",
    "rs_speaking": "Taler…",
    "rs_speak_failed": "Teksten kunne ikke udtales."
  },
  "de": {
    "mode_speech": "Sprache",
    "shortcuts_speech": "Esc: Stopp · Z–M / Q–P: singen · Leertaste: Sprechen/Stopp · Alt+1–9: Bereiche",
    "rs_target_free": "Freier Text",
    "rs_target_clip": "Bearbeitung: {track} · {clip}",
    "rs_new_track": "Neue Sprachspur",
    "rs_chip_pick": "Sprachchip",
    "rs_text": "Sprechtext",
    "rs_text_placeholder": "Tippe etwas zum Sprechen oder Singen…",
    "rs_presets": "Vorlagen",
    "rs_preset_greeting": "Begrüßung",
    "rs_strip": "Silben",
    "rs_strip_edit": "Phoneme von {word} bearbeiten",
    "rs_phones_save": "Diese Phoneme verwenden",
    "rs_phones_cancel": "Abbrechen",
    "rs_phone_error": "Unbekanntes Phonem: {phone}",
    "rs_speed": "Tempo",
    "rs_glide": "Gleiten",
    "rs_vibrato_depth": "Vibratotiefe",
    "rs_vibrato_rate": "Vibratotempo",
    "rs_clock": "Chiptakt",
    "rs_speak": "Sprechen",
    "rs_stop": "Stopp",
    "rs_export_wav": "WAV exportieren",
    "rs_exported": "Der gesprochene Text wurde als WAV exportiert.",
    "rs_keys": "Testtastatur",
    "rs_clip_open": "Im Sprache-Tab öffnen",
    "rs_loading": "Sprach-Engine wird geladen…",
    "rs_speaking": "Spricht…",
    "rs_speak_failed": "Der Text konnte nicht gesprochen werden."
  },
  "el": {
    "mode_speech": "Ομιλία",
    "shortcuts_speech": "Esc: διακοπή · Z–M / Q–P: τραγούδι · Space: εκφώνηση/διακοπή · Alt+1–9: προβολές",
    "rs_target_free": "Ελεύθερο κείμενο",
    "rs_target_clip": "Επεξεργασία: {track} · {clip}",
    "rs_new_track": "Νέο κομμάτι ομιλίας",
    "rs_chip_pick": "Τσιπ ομιλίας",
    "rs_text": "Κείμενο",
    "rs_text_placeholder": "Πληκτρολογήστε κάτι για εκφώνηση ή τραγούδι…",
    "rs_presets": "Προεπιλογές",
    "rs_preset_greeting": "Χαιρετισμός",
    "rs_strip": "Συλλαβές",
    "rs_strip_edit": "Επεξεργασία των φωνημάτων του {word}",
    "rs_phones_save": "Χρήση αυτών των φωνημάτων",
    "rs_phones_cancel": "Ακύρωση",
    "rs_phone_error": "Άγνωστο φώνημα: {phone}",
    "rs_speed": "Ταχύτητα",
    "rs_glide": "Γλίστρημα",
    "rs_vibrato_depth": "Βάθος βιμπράτο",
    "rs_vibrato_rate": "Ρυθμός βιμπράτο",
    "rs_clock": "Ρολόι",
    "rs_speak": "Εκφώνηση",
    "rs_stop": "Διακοπή",
    "rs_export_wav": "Εξαγωγή WAV",
    "rs_exported": "Το εκφωνημένο κείμενο εξήχθη ως WAV.",
    "rs_keys": "Πληκτρολόγιο δοκιμής",
    "rs_clip_open": "Άνοιγμα στην καρτέλα Ομιλία",
    "rs_loading": "Φόρτωση της μηχανής ομιλίας…",
    "rs_speaking": "Εκφώνηση σε εξέλιξη…",
    "rs_speak_failed": "Δεν ήταν δυνατή η εκφώνηση του κειμένου."
  },
  "en": {
    "mode_speech": "Speech",
    "shortcuts_speech": "Esc: stop · Z–M / Q–P: sing · Space: speak/stop · Alt+1–9: views",
    "rs_target_free": "Free text",
    "rs_target_clip": "Editing: {track} · {clip}",
    "rs_new_track": "New speech track",
    "rs_chip_pick": "Speech chip",
    "rs_text": "Text",
    "rs_text_placeholder": "Type something to say or sing…",
    "rs_presets": "Presets",
    "rs_preset_greeting": "Greeting",
    "rs_strip": "Syllables",
    "rs_strip_edit": "Edit the phonemes of {word}",
    "rs_phones_save": "Use these phonemes",
    "rs_phones_cancel": "Cancel",
    "rs_phone_error": "Unknown phoneme: {phone}",
    "rs_speed": "Speed",
    "rs_glide": "Glide",
    "rs_vibrato_depth": "Vibrato depth",
    "rs_vibrato_rate": "Vibrato rate",
    "rs_clock": "Clock",
    "rs_speak": "Speak",
    "rs_stop": "Stop",
    "rs_export_wav": "Export WAV",
    "rs_exported": "The spoken text was exported as WAV.",
    "rs_keys": "Test keyboard",
    "rs_clip_open": "Open in Speech tab",
    "rs_loading": "Loading the speech engine…",
    "rs_speaking": "Speaking…",
    "rs_speak_failed": "The text could not be spoken."
  },
  "es": {
    "mode_speech": "Voz",
    "shortcuts_speech": "Esc: detener · Z–M / Q–P: cantar · Espacio: hablar/detener · Alt+1–9: vistas",
    "rs_target_free": "Texto libre",
    "rs_target_clip": "Editando: {track} · {clip}",
    "rs_new_track": "Nueva pista de voz",
    "rs_chip_pick": "Chip de voz",
    "rs_text": "Texto",
    "rs_text_placeholder": "Escribe algo para decir o cantar…",
    "rs_presets": "Preajustes",
    "rs_preset_greeting": "Saludo",
    "rs_strip": "Sílabas",
    "rs_strip_edit": "Editar los fonemas de {word}",
    "rs_phones_save": "Usar estos fonemas",
    "rs_phones_cancel": "Cancelar",
    "rs_phone_error": "Fonema desconocido: {phone}",
    "rs_speed": "Velocidad",
    "rs_glide": "Deslizamiento",
    "rs_vibrato_depth": "Profundidad del vibrato",
    "rs_vibrato_rate": "Velocidad del vibrato",
    "rs_clock": "Reloj",
    "rs_speak": "Hablar",
    "rs_stop": "Detener",
    "rs_export_wav": "Exportar WAV",
    "rs_exported": "El texto hablado se exportó como WAV.",
    "rs_keys": "Teclado de prueba",
    "rs_clip_open": "Abrir en la pestaña Voz",
    "rs_loading": "Cargando el motor de voz…",
    "rs_speaking": "Hablando…",
    "rs_speak_failed": "No se pudo pronunciar el texto."
  },
  "fr": {
    "mode_speech": "Parole",
    "shortcuts_speech": "Esc : arrêt · Z–M / Q–P : chanter · Espace : parler/arrêter · Alt+1–9 : vues",
    "rs_target_free": "Texte libre",
    "rs_target_clip": "Édition : {track} · {clip}",
    "rs_new_track": "Nouvelle piste vocale",
    "rs_chip_pick": "Puce vocale",
    "rs_text": "Texte",
    "rs_text_placeholder": "Tapez quelque chose à dire ou à chanter…",
    "rs_presets": "Préréglages",
    "rs_preset_greeting": "Salutation",
    "rs_strip": "Syllabes",
    "rs_strip_edit": "Modifier les phonèmes de {word}",
    "rs_phones_save": "Utiliser ces phonèmes",
    "rs_phones_cancel": "Annuler",
    "rs_phone_error": "Phonème inconnu : {phone}",
    "rs_speed": "Vitesse",
    "rs_glide": "Glissement",
    "rs_vibrato_depth": "Profondeur du vibrato",
    "rs_vibrato_rate": "Vitesse du vibrato",
    "rs_clock": "Horloge",
    "rs_speak": "Parler",
    "rs_stop": "Arrêter",
    "rs_export_wav": "Exporter en WAV",
    "rs_exported": "Le texte parlé a été exporté en WAV.",
    "rs_keys": "Clavier de test",
    "rs_clip_open": "Ouvrir dans l'onglet Parole",
    "rs_loading": "Chargement du moteur vocal…",
    "rs_speaking": "Parole en cours…",
    "rs_speak_failed": "Le texte n'a pas pu être prononcé."
  },
  "hi": {
    "mode_speech": "वाणी",
    "shortcuts_speech": "Esc: रोकें · Z–M / Q–P: गाएँ · Space: बोलें/रोकें · Alt+1–9: दृश्य",
    "rs_target_free": "मुक्त पाठ",
    "rs_target_clip": "संपादन: {track} · {clip}",
    "rs_new_track": "नया वाणी ट्रैक",
    "rs_chip_pick": "वाणी चिप",
    "rs_text": "पाठ",
    "rs_text_placeholder": "बोलने या गाने के लिए कुछ लिखें…",
    "rs_presets": "प्रीसेट",
    "rs_preset_greeting": "अभिवादन",
    "rs_strip": "अक्षर",
    "rs_strip_edit": "{word} के स्वनिम संपादित करें",
    "rs_phones_save": "ये स्वनिम उपयोग करें",
    "rs_phones_cancel": "रद्द करें",
    "rs_phone_error": "अज्ञात स्वनिम: {phone}",
    "rs_speed": "गति",
    "rs_glide": "ग्लाइड",
    "rs_vibrato_depth": "वाइब्रेटो गहराई",
    "rs_vibrato_rate": "वाइब्रेटो दर",
    "rs_clock": "क्लॉक",
    "rs_speak": "बोलें",
    "rs_stop": "रोकें",
    "rs_export_wav": "WAV निर्यात करें",
    "rs_exported": "बोला गया पाठ WAV के रूप में निर्यात किया गया।",
    "rs_keys": "परीक्षण कीबोर्ड",
    "rs_clip_open": "वाणी टैब में खोलें",
    "rs_loading": "वाणी इंजन लोड हो रहा है…",
    "rs_speaking": "बोल रहा है…",
    "rs_speak_failed": "पाठ बोला नहीं जा सका।"
  },
  "it": {
    "mode_speech": "Voce",
    "shortcuts_speech": "Esc: ferma · Z–M / Q–P: canta · Spazio: parla/ferma · Alt+1–9: viste",
    "rs_target_free": "Testo libero",
    "rs_target_clip": "Modifica: {track} · {clip}",
    "rs_new_track": "Nuova traccia vocale",
    "rs_chip_pick": "Chip vocale",
    "rs_text": "Testo",
    "rs_text_placeholder": "Scrivi qualcosa da dire o cantare…",
    "rs_presets": "Predefiniti",
    "rs_preset_greeting": "Saluto",
    "rs_strip": "Sillabe",
    "rs_strip_edit": "Modifica i fonemi di {word}",
    "rs_phones_save": "Usa questi fonemi",
    "rs_phones_cancel": "Annulla",
    "rs_phone_error": "Fonema sconosciuto: {phone}",
    "rs_speed": "Velocità",
    "rs_glide": "Glissato",
    "rs_vibrato_depth": "Profondità vibrato",
    "rs_vibrato_rate": "Velocità vibrato",
    "rs_clock": "Frequenza di clock",
    "rs_speak": "Parla",
    "rs_stop": "Arresta",
    "rs_export_wav": "Esporta WAV",
    "rs_exported": "Il testo parlato è stato esportato come WAV.",
    "rs_keys": "Tastiera di prova",
    "rs_clip_open": "Apri nella scheda Voce",
    "rs_loading": "Caricamento del motore vocale…",
    "rs_speaking": "Sta parlando…",
    "rs_speak_failed": "Impossibile pronunciare il testo."
  },
  "ja": {
    "mode_speech": "音声",
    "shortcuts_speech": "Esc: 停止 · Z–M / Q–P: 歌う · Space: 話す/停止 · Alt+1–9: ビュー",
    "rs_target_free": "フリーテキスト",
    "rs_target_clip": "編集中: {track} · {clip}",
    "rs_new_track": "新しい音声トラック",
    "rs_chip_pick": "音声チップ",
    "rs_text": "テキスト",
    "rs_text_placeholder": "話す、または歌う言葉を入力…",
    "rs_presets": "プリセット",
    "rs_preset_greeting": "あいさつ",
    "rs_strip": "音節",
    "rs_strip_edit": "{word} の音素を編集",
    "rs_phones_save": "この音素を使う",
    "rs_phones_cancel": "キャンセル",
    "rs_phone_error": "不明な音素: {phone}",
    "rs_speed": "速さ",
    "rs_glide": "グライド",
    "rs_vibrato_depth": "ビブラートの深さ",
    "rs_vibrato_rate": "ビブラートの速さ",
    "rs_clock": "クロック",
    "rs_speak": "話す",
    "rs_stop": "停止",
    "rs_export_wav": "WAV を書き出す",
    "rs_exported": "読み上げたテキストを WAV として書き出しました。",
    "rs_keys": "テスト用キーボード",
    "rs_clip_open": "音声タブで開く",
    "rs_loading": "音声エンジンを読み込み中…",
    "rs_speaking": "話しています…",
    "rs_speak_failed": "テキストを読み上げられませんでした。"
  },
  "nl": {
    "mode_speech": "Spraak",
    "shortcuts_speech": "Esc: stoppen · Z–M / Q–P: zingen · Spatie: uitspreken/stoppen · Alt+1–9: weergaven",
    "rs_target_free": "Vrije tekst",
    "rs_target_clip": "Bewerken: {track} · {clip}",
    "rs_new_track": "Nieuw spraakspoor",
    "rs_chip_pick": "Spraakchip",
    "rs_text": "Tekst",
    "rs_text_placeholder": "Typ iets om te zeggen of te zingen…",
    "rs_presets": "Voorinstellingen",
    "rs_preset_greeting": "Begroeting",
    "rs_strip": "Lettergrepen",
    "rs_strip_edit": "Fonemen van {word} bewerken",
    "rs_phones_save": "Deze fonemen gebruiken",
    "rs_phones_cancel": "Annuleren",
    "rs_phone_error": "Onbekend foneem: {phone}",
    "rs_speed": "Snelheid",
    "rs_glide": "Glijden",
    "rs_vibrato_depth": "Vibratodiepte",
    "rs_vibrato_rate": "Vibratosnelheid",
    "rs_clock": "Klok",
    "rs_speak": "Uitspreken",
    "rs_stop": "Stoppen",
    "rs_export_wav": "WAV exporteren",
    "rs_exported": "De gesproken tekst is als WAV geëxporteerd.",
    "rs_keys": "Testtoetsenbord",
    "rs_clip_open": "Openen in het tabblad Spraak",
    "rs_loading": "Spraakengine wordt geladen…",
    "rs_speaking": "Spreekt…",
    "rs_speak_failed": "De tekst kon niet worden uitgesproken."
  },
  "no": {
    "mode_speech": "Tale",
    "shortcuts_speech": "Esc: stopp · Z–M / Q–P: syng · Mellomrom: snakk/stopp · Alt+1–9: visninger",
    "rs_target_free": "Fritekst",
    "rs_target_clip": "Redigerer: {track} · {clip}",
    "rs_new_track": "Nytt talespor",
    "rs_chip_pick": "Talebrikke",
    "rs_text": "Tekst",
    "rs_text_placeholder": "Skriv noe å si eller synge…",
    "rs_presets": "Forhåndsinnstillinger",
    "rs_preset_greeting": "Hilsen",
    "rs_strip": "Stavelser",
    "rs_strip_edit": "Rediger fonemene i {word}",
    "rs_phones_save": "Bruk disse fonemene",
    "rs_phones_cancel": "Avbryt",
    "rs_phone_error": "Ukjent fonem: {phone}",
    "rs_speed": "Hastighet",
    "rs_glide": "Gli",
    "rs_vibrato_depth": "Vibratodybde",
    "rs_vibrato_rate": "Vibratohastighet",
    "rs_clock": "Klokke",
    "rs_speak": "Snakk",
    "rs_stop": "Stopp",
    "rs_export_wav": "Eksporter WAV",
    "rs_exported": "Den talte teksten ble eksportert som WAV.",
    "rs_keys": "Testtastatur",
    "rs_clip_open": "Åpne i fanen Tale",
    "rs_loading": "Laster talemotoren…",
    "rs_speaking": "Snakker…",
    "rs_speak_failed": "Teksten kunne ikke leses opp."
  },
  "pl": {
    "mode_speech": "Mowa",
    "shortcuts_speech": "Esc: zatrzymaj · Z–M / Q–P: śpiewaj · Spacja: mów/zatrzymaj · Alt+1–9: widoki",
    "rs_target_free": "Wolny tekst",
    "rs_target_clip": "Edycja: {track} · {clip}",
    "rs_new_track": "Nowa ścieżka mowy",
    "rs_chip_pick": "Układ mowy",
    "rs_text": "Tekst",
    "rs_text_placeholder": "Wpisz coś do powiedzenia lub zaśpiewania…",
    "rs_presets": "Presety",
    "rs_preset_greeting": "Powitanie",
    "rs_strip": "Sylaby",
    "rs_strip_edit": "Edytuj fonemy słowa {word}",
    "rs_phones_save": "Użyj tych fonemów",
    "rs_phones_cancel": "Anuluj",
    "rs_phone_error": "Nieznany fonem: {phone}",
    "rs_speed": "Szybkość",
    "rs_glide": "Poślizg",
    "rs_vibrato_depth": "Głębokość vibrato",
    "rs_vibrato_rate": "Szybkość vibrato",
    "rs_clock": "Zegar",
    "rs_speak": "Mów",
    "rs_stop": "Zatrzymaj",
    "rs_export_wav": "Eksportuj WAV",
    "rs_exported": "Wypowiedziany tekst wyeksportowano jako WAV.",
    "rs_keys": "Klawiatura testowa",
    "rs_clip_open": "Otwórz w karcie Mowa",
    "rs_loading": "Wczytywanie silnika mowy…",
    "rs_speaking": "Mówi…",
    "rs_speak_failed": "Nie udało się wypowiedzieć tekstu."
  },
  "pt": {
    "mode_speech": "Voz",
    "shortcuts_speech": "Esc: parar · Z–M / Q–P: cantar · Espaço: falar/parar · Alt+1–9: vistas",
    "rs_target_free": "Texto livre",
    "rs_target_clip": "A editar: {track} · {clip}",
    "rs_new_track": "Nova faixa de voz",
    "rs_chip_pick": "Chip de voz",
    "rs_text": "Texto",
    "rs_text_placeholder": "Escreva algo para dizer ou cantar…",
    "rs_presets": "Predefinições",
    "rs_preset_greeting": "Saudação",
    "rs_strip": "Sílabas",
    "rs_strip_edit": "Editar os fonemas de {word}",
    "rs_phones_save": "Usar estes fonemas",
    "rs_phones_cancel": "Cancelar",
    "rs_phone_error": "Fonema desconhecido: {phone}",
    "rs_speed": "Velocidade",
    "rs_glide": "Deslize",
    "rs_vibrato_depth": "Profundidade do vibrato",
    "rs_vibrato_rate": "Velocidade do vibrato",
    "rs_clock": "Relógio",
    "rs_speak": "Falar",
    "rs_stop": "Parar",
    "rs_export_wav": "Exportar WAV",
    "rs_exported": "O texto falado foi exportado como WAV.",
    "rs_keys": "Teclado de teste",
    "rs_clip_open": "Abrir no separador Voz",
    "rs_loading": "A carregar o motor de voz…",
    "rs_speaking": "A falar…",
    "rs_speak_failed": "Não foi possível falar o texto."
  },
  "sv": {
    "mode_speech": "Tal",
    "shortcuts_speech": "Esc: stoppa · Z–M / Q–P: sjung · Mellanslag: tala/stoppa · Alt+1–9: vyer",
    "rs_target_free": "Fri text",
    "rs_target_clip": "Redigerar: {track} · {clip}",
    "rs_new_track": "Nytt talspår",
    "rs_chip_pick": "Talchip",
    "rs_text": "Text att säga",
    "rs_text_placeholder": "Skriv något att säga eller sjunga…",
    "rs_presets": "Förinställningar",
    "rs_preset_greeting": "Hälsning",
    "rs_strip": "Stavelser",
    "rs_strip_edit": "Redigera fonemen i {word}",
    "rs_phones_save": "Använd dessa fonem",
    "rs_phones_cancel": "Avbryt",
    "rs_phone_error": "Okänt fonem: {phone}",
    "rs_speed": "Hastighet",
    "rs_glide": "Glid",
    "rs_vibrato_depth": "Vibratodjup",
    "rs_vibrato_rate": "Vibratohastighet",
    "rs_clock": "Klocka",
    "rs_speak": "Tala",
    "rs_stop": "Stoppa",
    "rs_export_wav": "Exportera WAV",
    "rs_exported": "Den talade texten exporterades som WAV.",
    "rs_keys": "Testtangentbord",
    "rs_clip_open": "Öppna i fliken Tal",
    "rs_loading": "Läser in talmotorn…",
    "rs_speaking": "Talar…",
    "rs_speak_failed": "Texten kunde inte talas."
  },
  "zh": {
    "mode_speech": "语音",
    "shortcuts_speech": "Esc: 停止 · Z–M / Q–P: 演唱 · 空格: 朗读/停止 · Alt+1–9: 视图",
    "rs_target_free": "自由文本",
    "rs_target_clip": "正在编辑: {track} · {clip}",
    "rs_new_track": "新建语音轨道",
    "rs_chip_pick": "语音芯片",
    "rs_text": "文本",
    "rs_text_placeholder": "输入要朗读或演唱的内容…",
    "rs_presets": "预设",
    "rs_preset_greeting": "问候",
    "rs_strip": "音节",
    "rs_strip_edit": "编辑 {word} 的音素",
    "rs_phones_save": "使用这些音素",
    "rs_phones_cancel": "取消",
    "rs_phone_error": "未知音素: {phone}",
    "rs_speed": "速度",
    "rs_glide": "滑音",
    "rs_vibrato_depth": "颤音深度",
    "rs_vibrato_rate": "颤音速率",
    "rs_clock": "时钟",
    "rs_speak": "朗读",
    "rs_stop": "停止",
    "rs_export_wav": "导出 WAV",
    "rs_exported": "朗读的文本已导出为 WAV。",
    "rs_keys": "测试键盘",
    "rs_clip_open": "在语音标签页中打开",
    "rs_loading": "正在加载语音引擎…",
    "rs_speaking": "正在朗读…",
    "rs_speak_failed": "无法朗读该文本。"
  }
}
```

Write `C:\disposable\speech\p5-merge-i18n.mjs` with the file-write tool:

```js
// SPDX-License-Identifier: MIT
// p5-merge-i18n.mjs: inserts the 29 plan-5 keys after the last synthStudio key and turns Alt+1-8 into Alt+1-9
// in the six existing shortcut hints, in all 16 desktop language files, keeping each file's EOL and indentation.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const ROOT = 'C:/Users/Andi/Documents/repo/AuraGo';
const DATA = JSON.parse(readFileSync('C:/disposable/speech/p5-i18n.json', 'utf8'));
const KEYS = ['mode_speech', 'shortcuts_speech', 'rs_target_free', 'rs_target_clip', 'rs_new_track', 'rs_chip_pick', 'rs_text', 'rs_text_placeholder', 'rs_presets', 'rs_preset_greeting', 'rs_strip', 'rs_strip_edit', 'rs_phones_save', 'rs_phones_cancel', 'rs_phone_error', 'rs_speed', 'rs_glide', 'rs_vibrato_depth', 'rs_vibrato_rate', 'rs_clock', 'rs_speak', 'rs_stop', 'rs_export_wav', 'rs_exported', 'rs_keys', 'rs_clip_open', 'rs_loading', 'rs_speaking', 'rs_speak_failed'];
const SHORTCUTS = ['shortcuts_mix', 'shortcuts_perform', 'shortcuts_sound', 'shortcuts_strudel', 'shortcuts_tracker', 'shortcuts_sid'];
const DASH = String.fromCodePoint(0x2013);
const ALT8 = new RegExp('(Alt\\s*\\+\\s*1\\s*[' + DASH + '-]\\s*)8');
const locales = Object.keys(DATA);
if (locales.length !== 16) throw new Error('expected 16 locales, found ' + locales.length);
if (KEYS.length !== 29) throw new Error('expected 29 keys');
for (const loc of locales) {
  const file = path.join(ROOT, 'ui/lang/desktop', loc + '.json');
  const raw = readFileSync(file, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(eol);
  const values = DATA[loc];
  for (const k of KEYS) {
    if (typeof values[k] !== 'string' || !values[k].trim()) throw new Error(loc + ': no value for ' + k);
    if (lines.some(l => l.includes('"synthStudio.' + k + '"'))) throw new Error(loc + ': synthStudio.' + k + ' already exists');
  }
  for (const k of SHORTCUTS) {
    const at = lines.findIndex(l => l.includes('"synthStudio.' + k + '"'));
    if (at < 0) throw new Error(loc + ': no synthStudio.' + k);
    if (!ALT8.test(lines[at])) throw new Error(loc + ': synthStudio.' + k + ' has no Alt+1-8');
    lines[at] = lines[at].replace(ALT8, (_, head) => head + '9');
  }
  let last = -1;
  for (let i = 0; i < lines.length; i++) if (/^\s*"synthStudio\./.test(lines[i])) last = i;
  if (last < 0) throw new Error(loc + ': no synthStudio keys');
  const indent = lines[last].match(/^\s*/)[0];
  const hadComma = /,\s*$/.test(lines[last]);
  if (!hadComma) lines[last] = lines[last].replace(/\s*$/, ',');
  const added = KEYS.map((k, i) => indent + JSON.stringify('synthStudio.' + k) + ': ' + JSON.stringify(values[k]) + (i < KEYS.length - 1 || hadComma ? ',' : ''));
  lines.splice(last + 1, 0, ...added);
  const out = lines.join(eol);
  JSON.parse(out.charCodeAt(0) === 0xfeff ? out.slice(1) : out);
  writeFileSync(file, out, 'utf8');
  console.log(loc + ': +' + KEYS.length + ' keys, ' + SHORTCUTS.length + ' shortcuts');
}
```

Run it once:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p5-merge-i18n.mjs; "exit $LASTEXITCODE"
```

Expected: 16 lines `cs: +29 keys, 6 shortcuts` … `zh: +29 keys, 6 shortcuts`, then `exit 0`. If it throws before writing a file, fix nothing in the repository: stop and report the message.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; "exit $LASTEXITCODE"
```

Expected: the `p5*` lines through `    p5I18n ok`, then `  p5Panel ok`, `synth-studio-speech: all checks passed`, `exit 0`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-registration.mjs; "exit $LASTEXITCODE"
```

Expected: `Synth Studio registration: lazy assets, dependency order, i18n section, and .aurasynth routes pass`, then `exit 0` (all 16 files have the same `synthStudio.*` key set).

- [ ] **Step 5: GitNexus + commit**

Clean language files: `git add`. A dirty language file: keep-hunk with marker `synthStudio\.(rs_|mode_speech|shortcuts_)`, then `git apply --cached`, then read `git diff --cached -- <file>`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```

Expected: exactly the 16 language files and `scripts/test-synth-studio-speech.mjs`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): Speech tab strings and Alt+1-9 hints" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse --short HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: a partial detect-changes result (data files only), the commit, the sha, then `0`.

---

### Task 8: Browser test extension and final verification

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go:23` (script list: insert the bundle after the speech host), and the SPEECH block (insert directly above `// ---- SPEECH end ----`, which plan 4 placed after `// ---- SID end ----`, currently :879)
- Test: `ui/desktop_synth_studio_browser_test.go` (controller runs it)

- [ ] **Step 1: Write the failing test**

Shared-file check:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/desktop_synth_studio_browser_test.go; $LASTEXITCODE
```

Expected: `0`.

In the `scripts := []string{…}` line, replace

```go
"/js/desktop/apps/synth-studio-speech-host.js", "/js/desktop/apps/synth-studio.js"
```

with

```go
"/js/desktop/apps/synth-studio-speech-host.js", "/js/desktop/bundles/synth-studio-speech.bundle.js", "/js/desktop/apps/synth-studio.js"
```

Insert this block directly above the line `	// ---- SPEECH end ----`. The block has its own `rsWait` and `rsKey`. It is a nested scope, so it also works when plan 4 already declared helpers with these names.

```go
	{
		// Plan 5: Alt+9 opens the Speech tab. Speak renders audibly; a chip card and the test keyboard work;
		// "New speech track" adds a clip; Arrange's "Open in Speech tab" comes back to that clip.
		rsWait := func(name, js string) {
			t.Helper()
			deadline := time.Now().Add(30 * time.Second)
			for !page.MustEval(js).Bool() {
				if time.Now().After(deadline) {
					t.Fatalf("Speech: %s timed out (state %s, errors %s)", name, page.MustEval(`()=>document.querySelector('.ss-rs')?.dataset.rsState||'missing'`).Str(), page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
				}
				time.Sleep(100 * time.Millisecond)
			}
		}
		rsKey := func(key, code string, vk, mods int) {
			t.Helper()
			for _, typ := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
				if err := (proto.InputDispatchKeyEvent{Type: typ, Key: key, Code: code, Modifiers: mods, WindowsVirtualKeyCode: vk}).Call(page); err != nil {
					t.Fatal(err)
				}
			}
		}
		page.MustEval(`()=>{document.querySelector('.ss-app [data-template=electronic]').click();return true}`)
		rsWait("a fresh template project", `()=>{const p=synthInstance().project();return p.tracks.length===5&&!p.tracks.some(x=>x.instrument==='speech')}`)
		check("Speech tab is offered", `()=>!!document.querySelector('[data-work-tab=speech]')`)
		page.MustEval(`()=>document.querySelector('[data-work-tab=notes]').focus()`)
		rsKey("9", "Digit9", 57, 1)
		rsWait("Alt+9 selects the Speech tab", `()=>document.querySelector('[data-work-tab=speech]').getAttribute('aria-selected')==='true'`)
		rsWait("speech engine boot", `()=>!!document.querySelector('.ss-rs[data-rs-ready]')||document.querySelector('.ss-rs')?.dataset.rsState==='error'`)
		check("Speech engine is ready, the target is free text and the arrangement transport is hidden", `()=>fixtureErrors.length===0&&!!document.querySelector('.ss-rs[data-rs-ready]')&&document.querySelector('.ss-rs').dataset.rsTarget==='free'&&[...document.querySelectorAll('.ss-transport')].every(e=>getComputedStyle(e).display==='none')`)
		page.MustEval(`()=>{const s=document.querySelector('.ss-rs [data-rs-presets]');s.value='greeting';s.dispatchEvent(new Event('change',{bubbles:true}));return true}`)
		page.MustElement(`.ss-rs [data-rs-speak]`).MustClick()
		rsWait("Speak renders the greeting", `()=>Number(document.querySelector('.ss-rs').dataset.rsPeak)>0.01||fixtureErrors.length>0`)
		check("Speak renders audible speech without errors", `()=>fixtureErrors.length===0&&Number(document.querySelector('.ss-rs').dataset.rsPeak)>0.01`)
		page.MustElement(`.ss-rs [data-rs-stop]`).MustClick()
		page.MustElement(`.ss-rs [data-rs-chip-card=sc01]`).MustClick()
		check("the SC-01A chip card selects the free voice chip", `()=>{const r=document.querySelector('.ss-rs');const saved=JSON.parse(localStorage.getItem('aurago:synth-studio:speech:free')||'null');return r.dataset.rsChip==='sc01'&&r.querySelector('[data-rs-chip-card=sc01]').getAttribute('aria-pressed')==='true'&&!!saved&&saved.voice.chip==='sc01'}`)
		page.MustEval(`()=>document.querySelector('.ss-rs [data-rs-key="60"]').focus()`)
		rsKey("z", "KeyZ", 90, 0)
		rsWait("a test-keyboard key sings through the live cursor", `()=>{const c=SynthStudioSpeechHost.live().cursor();return (c.index===1&&c.count>1)||fixtureErrors.length>0}`)
		check("the live note leaves no browser errors", `()=>fixtureErrors.length===0`)
		page.MustElement(`.ss-rs [data-rs-new-track]`).MustClick()
		rsWait("New speech track adds a speech clip with the text", `()=>{const p=synthInstance().project(),tk=p.tracks.find(x=>x.instrument==='speech'),c=tk&&tk.clips[0];return (!!c&&!!c.speech&&c.speech.text===document.querySelector('.ss-rs [data-rs-text]').value&&c.notes.length>1&&tk.speech.chip==='sc01'&&document.querySelector('.ss-rs').dataset.rsTarget==='clip')||fixtureErrors.length>0}`)
		check("the new speech track is in a version 5 project without errors", `()=>fixtureErrors.length===0&&synthInstance().project().version===5`)
		page.MustElement(`[data-work-tab=notes]`).MustClick()
		rsWait("the speech clip bar offers Open in Speech tab", `()=>!!document.querySelector('.ss-rs-clipbar [data-rs-clip-open]')`)
		page.MustElement(`.ss-rs-clipbar [data-rs-clip-open]`).MustClick()
		rsWait("Open in Speech tab returns to the clip", `()=>document.querySelector('[data-work-tab=speech]').getAttribute('aria-selected')==='true'&&document.querySelector('.ss-rs').dataset.rsTarget==='clip'`)
		check("the Speech tab round trip leaves no browser errors", `()=>fixtureErrors.length===0`)
	}
```

- [ ] **Step 2: Run it and see it fail**

Subagents never run the browser test. They only compile it:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui; "exit $LASTEXITCODE"
```

Expected: no vet findings, then `exit 0`.

Before Tasks 1–7 landed, this block fails at "Speech tab is offered". All of them have landed now, so there is no red run here. The run in Step 4 is the real check.

- [ ] **Step 3: Implement**

This task adds no production code; Tasks 1–7 hold it all. Run the full local verification (test-agent):

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; "exit $LASTEXITCODE"
```

Expected: every Synth Studio test passes. The last lines are `  p5Panel ok`, `synth-studio-speech: all checks passed`, `exit 0`. The speech test part takes under 60 s.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-registration.mjs; "exit $LASTEXITCODE"
```

Expected: `Synth Studio registration: lazy assets, dependency order, i18n section, and .aurasynth routes pass`, then `exit 0`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui; git status --short -- ui/js/desktop/bundles/synth-studio-speech.bundle.js
```

Expected: `Built ui/js/desktop/bundles/synth-studio-speech.bundle.js (4 parts)` among the build lines, and no status line for the speech bundle (it is up to date). The build may rewrite other bundles; they stay unstaged (see Task 6, Step 5).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run check:ui
```

Expected: `Checked ui/js/desktop/bundles/synth-studio-speech.bundle.js (4 parts)`. A failure on a bundle that is not speech is noted and ignored.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1 -v
```

Expected: one `--- PASS: TestShippedWebAssetsLoadNothingExternal` line and `ok`.

- [ ] **Step 4: Run it and see it pass**

Controller runs:

```
AURAGO_RUN_BROWSER_SMOKE=1 GOCACHE='D:\dev-cache\go-build' GOTMPDIR='D:\tmp\go-build' go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v
```

PowerShell form:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v
```

Expected: `--- PASS: TestDesktopSynthStudioBrowser` and `ok`. If the run stops on the page deadline (`context deadline exceeded`), see the Notes about the 300-second page timeout.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .
```

Expected: no callers (a test function). Risk LOW.

Stage. If Step 1 printed `0`, use `git add`. Otherwise use the keep-hunk protocol with marker `speech|Speech`: both plan-5 hunks hold the word, the script line via `synth-studio-speech` and the block via its comment and messages.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/desktop_synth_studio_browser_test.go
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```

Expected: exactly `ui/desktop_synth_studio_browser_test.go`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "test(speech): Speech tab browser checks" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse --short HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: a partial detect-changes result naming `TestDesktopSynthStudioBrowser`, the commit, the sha, then `0`. The maker commits after Step 3. The controller's Step 4 run may follow the commit.

After Task 8: one combined reader-agent review of the eight commits. No re-review loop.

---

## Self-review

**Spec coverage (slice of plan 0 §2 row 5 and the spec sections it owns):**
- Spec 10 (Speech tab UI):
  - target line and "New speech track" → Tasks 4, 5;
  - chip picker with LEDs and chip drawing → Tasks 3, 4;
  - text area, en/de switch and presets → Task 4 (presets: greeting; plan 6 adds the rest);
  - phoneme and syllable strip with inline write-back and red errors → Tasks 3, 4;
  - voice knobs → Tasks 3, 4;
  - Speak / Stop / Export WAV → Tasks 2, 4;
  - test keyboard with the SID key map → Tasks 3, 4;
  - "Open in Speech tab" in Arrange → Task 5;
  - Esc stops; controls keyboard reachable; strip blocks are buttons labelled with the word → Tasks 3, 4.
- Spec 9.3 (live play): cursor, 2-s reset, chords up to 4 voices, head/tail with a 10 ms crossfade → Task 2. Keyboard, MIDI and audition routing → Task 5.
- Spec 9.1 (`live()`, `speak()`) and plan 0 4h (`encodeWavMono`) → Task 2.
- Plan 0 4j (`playBuffer`) → Task 1.
- Plan 0 4k:
  - workspace → Task 5;
  - ViewContext and `ensureSpeech` → Task 5;
  - 6 mutual-exclusion places → Task 5;
  - Alt+9, keyboard ownership, refresh, dispose, instance → Task 5;
  - DOM and CSS mode rules → Task 4;
  - bundle and module-loader → Task 6.
- Spec 13.1 (modes, `MODE_KEYS`, transport hiding, keyboard return) → Tasks 4, 5. Spec 13.6 (loading) → Task 6. Spec 13.8 (strings) → Task 7. Spec 13.10 (tests) → Tasks 1–8.
- Spec 14, row "speech.wasm fails to load": the tab shows `rs_engine_failed` and stays usable for the strip → Task 4.
- Plan 0 4l, plan-5 keys (29) and Alt+1–9 → Task 7.
- Plan 0 §5 `p5Panel` must-tests:
  - strip mapping and inline write-back → Task 3 (`p5Strip`);
  - key map → Task 3 (`p5Keys`);
  - live cursor, chords and reset → Task 2 (`p5Live`);
  - `encodeWavMono` header → Task 2 (`p5Wav`).

**Review fixes applied:**
- The `noteOn` edit (E16) anchors on plan 4's post-edit line and keeps the inline `t.instrument === 'speech'` test. `scripts/test-synth-studio-recording.mjs` gets stubs for `speechNoteOn`, `sessionKey`, `spLive`, `speech`, `tracker`, `sid`, `ctx`, plus two checks. It runs in Task 1 Step 4 and Task 5.
- `audition` (E15) is a targeted edit: plan 4's guard condition stays and calls the new `speechAudition`.
- All live keys use `sessionKey() + '|'`; a test checks `stop()` releases them.
- Task 6 stages only the speech bundle and its own `build-ui-bundles.js` hunk, and checks that no other bundle is staged.

**Placeholder scan:** done. Every code step shows the full code. The only variable parts are on purpose and are resolved by pre-flight Step 3:
- `<sha>` in the merge-base command comes from the `git rev-parse` line just before it;
- `N` in the keep-hunk output is the other session's hunk count;
- the position of the host's public `return {` is printed by pre-flight.

**Name consistency:**
- Globals: `SynthStudioSpeech`, `SynthStudioSpeechVoice`, `SynthStudioSpeechStrip`, `SynthStudioSpeechKeys`, `SynthStudioSpeechHost`.
- Attributes: `data-rs-*` as in plan 0 4k, plus the new ones listed in the Notes.
- Classes: `ss-rs-*`.
- Keys: `synthStudio.rs_*`, `mode_speech`, `shortcuts_speech`.
- Storage key: `aurago:synth-studio:speech:free`.
- Test: section `p5Panel`, browser helpers `rsWait`/`rsKey`, markers as in plan 0 §5 (one deviation, below).
- The bundle part order (voice, strip, keys, panel) matches plan 0 4k.

## Notes for the controller

**Deviations from plan 0 or the spec (with reasons)**
1. **`playBuffer` uses its own bus map** (`bufferBuses`), not `busFor(track)`. When the transport is idle, the engine's `stop()` calls `disconnectBuses()`, and every `beforePlay` calls `audio.stop()`. That would cut a running Speak or live note. Both bus maps end in `mix.master`, so the master meter still sees the sources. `dispose()` is unchanged: it closes the context.
2. **The live tail is pre-rendered at note-on.** Plan 0 says `release()` renders the tail. With pre-rendering, release only starts it, which saves one Worker round trip at release.
   - The crossfade waits until the head has played `LIVE_MIN_HEAD_MS = 120` ms (new in plan 5), so a quick tap keeps its consonant.
   - Melisma entries are skipped by the live cursor.
3. **`allOff(prefix)`** takes an optional key prefix (new in plan 5). every live key starts with `sessionKey() + '|'`: `speechNoteOn` builds `sessionKey() + '|' + key`, and the panel's `windowId` is the same `sessionKey()`, so its keys (`windowId + '|panel:'`) share the prefix. `stop()` and `dispose()` in `synth-studio.js` call `allOff(sessionKey() + '|')`, which therefore also releases the panel's voices. One window's stop then does not silence another window. `allOff()` with no argument still stops everything, as plan 0 says.
4. **`speechNoteOn`** passes the track to `playBuffer` only for speech tracks. A `speech-*` audition without a speech track plays on the preview track. Plan 0's sketch passed `t` always.
5. **Esc** first closes an open phonemes editor; the next Esc stops. The spec says "Esc stops Speak".
6. **Strip buttons:** `aria-label` = the word (spec 10), `title` = `rs_strip_edit` or `rs_phone_error`.
7. **The marker for `scripts/test-synth-studio-speech.mjs`** in the keep-hunk protocol is `p5`, not `speech|Speech`. The `await p5Panel();` line in `main()` does not contain "speech".
8. **One preset** (`greeting`) ships in plan 5, as plan 0 4l assigns. Plan 6 extends `PRESETS` in `synth-studio-speech.js`.
9. The comment at `synth-studio.js:1576` ("The three modes above…") is left unchanged; the speech return now sits above it too.
10. The panel stores the free voice while a knob is dragged (on `input`) but writes `localStorage` and the project only on `change` (plan 0: "Knobs commit on change").

11. **`scripts/test-synth-studio-recording.mjs` is edited** (Task 5, Step 1, R1-R5). It extracts `noteOn` and `stop` from `synth-studio.js`, so every free identifier those functions gain needs a stub on its `state`. Plan 4's own `noteOn` edit adds none (it stays inline), so plan 4 needs no stub.
12. **`speechAudition`** is a new helper above `audition`. Plan 4's silent guard stays in `audition` with the same condition and now awaits the helper.

**Contracts added (new in plan 5)**
- Host:
  - `createLive(deps)` with `deps = { parse, ti99, score: { liveHead, liveTail }, render, makeBuffer, now, setTimer, warn }`;
  - `LIVE_MIN_HEAD_MS`;
  - on the live object: `sounding()` and `allOff(prefix)`.
- `window.SynthStudioSpeech`: `{ create, PRESETS, FREE_KEY, readFree, sanitizeText }`.
- `SynthStudioSpeechVoice`: `{ CHIPS, DEFAULTS, KNOBS, normalizeVoice, format, chipCards, knobsMarkup }`.
- `SynthStudioSpeechStrip`: `{ TEXT_MAX, syllableText, phonesText, markup, unitAt, validatePhones, replaceUnit }`.
- `SynthStudioSpeechKeys`: `{ BASE, FIRST, LAST, CODES, KEY_CODES, noteForCode, isBlack, noteName, labelFor, typing, keyboardMarkup }`.
- `synth-studio.js`: `spLive`, `speechNoteOn`, `speechAudition`, `selectedClipText`, `newSpeechTrack` (returns a Promise), `speechClipOpen`, and `speech()` on the instance.
- DOM additions:
  - attributes `data-rs-status`, `data-rs-chips`, `data-rs-phones-label`, `data-rs-phones-error`, `data-rs-knob-value`;
  - classes `ss-rs-status`, `ss-rs-label`, `ss-rs-target-text`, `ss-rs-text-side`, `ss-rs-strip-wrap`, `ss-rs-word`, `ss-rs-syls`, `ss-rs-knob`, `ss-rs-knob-label`, `ss-rs-knob-value`, `ss-rs-chip-art`, `ss-rs-chip-name`, `ss-rs-phones-error`, `ss-rs-keys-wrap`, `ss-rs-key`, `ss-rs-btn`;
  - state classes `is-on`, `is-caret`, `is-down`.

**Assumptions about plan 4 (pre-flight Step 3 checks them; stop on a mismatch)**
- The host has these local functions: `createRenderer(opts)` (optional `{ startMs, renderMs }`; returns `{ render, tables, warm, close }`, corrected 2026-12-16), `renderer()`, `liveRenderer()`, `parse()`, `ti99()`, `audioBufferOf()` and `ready()`, and the constants `LIMITS` and `RATE`. `ready()` is `renderer().warm()`: it loads the clip and Speak Worker, not the live Worker.
- `renderer().render(req)` accepts the score output object `{ chip, clock, voices, frames, trim }` directly.
- A renderer made by `createRenderer()` initialises its own Worker when it first renders or warms up. Clip rendering uses `renderer()`. Live notes use `liveRenderer()` directly (corrected 2026-12-16: the earlier text had Plan 5 await `ready()` before each live render, which warmed the wrong Worker). The first request starts the Worker and loads the engine by itself (`call` awaits `ensureEngine`), so no `warm()` call is needed.
- Plan 4 ships `liveRenderer()` (pre-flight prints `present`). Task 2 does not add its own copy.
- In `synth-studio.js`:
  - plan 4 adds `onSpeechClip: renderSpeechClip,`, `isSpeechTrack`, `renderSpeechClip`;
  - `noteOn` has exactly one `note.release = ` line, and it reads `t.instrument === 'speech' ? null : audio.noteOn(t, pitch, velocity)` (inline on purpose: the recording test extracts `noteOn` without helpers);
  - `audition` holds one silent speech-guard line (the exact text is in Task 5, E15b). Task 5 keeps its condition and routes it to the new `speechAudition`; it does not replace `audition`.
- Plan 4 ends the speech scripts with `…speech-host.js` followed by `…synth-studio.js` in `module-loader.js`, the registration test and the browser test. (Plan 4 Task 0 also inserts `synth-studio-demo-songs.js` after the model in the same three lists. Every plan-5 anchor there is the host/app pair, which that entry does not touch.) It creates `desktop-app-synth-studio-speech.css` and links it in the browser test.

**Facts I could not verify (plans 1–4 were not written yet)**
- `p5Strip`'s real-parse half assumes three things about plan 2's text module:
  - it loads in Node through `module`/`exports` (a `require` for `./…` is supplied);
  - it finds `SynthStudioSpeechLexicon` on `globalThis`;
  - `parse(text, 'en', { dict: null, german: null })` on inline-only text gives one unit per `[ … ]` group, with `syllables[].{ onset, nucleus, coda, stress }`.

  If that half fails, it is an interface question for plan 2. The strip should not be changed to fit.
- Plan 1's `main()` is assumed to exit with code 1 on an `AssertionError`.
- **Browser test deadline.** The test's page deadline is 300 s (`desktop_synth_studio_browser_test.go:49–53`, the `Timeout(300 * time.Second)` at :53). The Speech block adds an engine boot, a dictionary load, one Speak render, one live note and a new-track parse. If the controller's run hits the deadline, raise `Timeout(300 * time.Second)` and update that comment.
- **Bus filter.** `updateTrackBus` (`synth-studio-voices.js:536–538`) opens the filter only for `instrument === "audio"`. Speech tracks and the preview track get the tone low-pass: about 9.5 kHz at tone 0.5, Q about 1.1. This is plan 4's decision for Arrange playback. Plan 5 does not change `synth-studio-voices.js`.
- `synth-studio-audio.js` was already over the 800-line guideline (about 1130 lines on 2026-12-16) and grows by about 100 lines. It is not split in this plan.

**Decided 2026-12-16: typed text and clicks (applies to Tasks 4 and 5)**
- The panel also returns `flush: flushText` (Task 4: `return { activate, stop, isPlaying, refresh, liveSource, flush: flushText, dispose };`; amended 2026-12-16: the code returns `{ activate, stop, refresh, liveSource, flush: flushText, dispose }`, with `isPlaying` removed by review fix C12).
  In `synth-studio.js`, `flushSpeechText()` first calls the panel's `flush?.()` (Task 5). So every action that already flushes the
  Arrange draft (Ctrl+S, Play, export, open, save, undo, `mutate`, guard, dispose) also commits the text of the Speech tab.
  `flushText()` clears `pending` before it calls `o.mutate`, so the nested call from `mutate` does nothing.
- Ctrl+S with the focus in a text field never reaches the global key handler. The panel's text fields handle it themselves, as
  the Arrange clip bar does: prevent the default, flush, then save.
- A commit on blur runs between mousedown and mouseup. If it replaces the pressed button, the click is lost (found in plan 4).
  The panel must not rebuild buttons in `refresh()` while a pointer is pressed, or it must commit after `pointerup` as
  `renderSpeechClip` does. Check it in Chrome with real mouse events: `C:\disposable\speech\ss-harness\shot.mjs`, probe `mouse2`.

**For plan 6**
- Extend `PRESETS` in `synth-studio-speech.js`. The label key rule is in the comment there.
- Put `<button data-rs-demo>` into `.ss-rs-transport`. `replaceProject` is already in the ViewContext.
- Insert `synth-studio-speech-demo.js` before the panel in the bundle entry.
- The i18n audit can reuse `p5I18n`'s pattern.

**Workflow notes**
- The GitNexus index is stale. All plan-5 symbols are new to it, so expect UNKNOWN results and confirm them by text search, as the steps do.
- `scripts/build-ui-bundles.js` carries another session's uncommitted line. Task 6 stages only the speech hunk.
- `npm run build:ui` rewrites every bundle, including another session's dirty `desktop-theme-fx.bundle.js`. Task 6 (and any later task that builds) stages only `synth-studio-speech.bundle.js` and its own hunk of `scripts/build-ui-bundles.js`, and checks with `git diff --cached --name-only | Select-String 'bundles/'` that no other bundle is staged.

## Execution notes (2026-12-16)

- **Commits.** Task 1 `39de63cd2` (audio `playBuffer`), Task 2 `7ed128a1a` (host: live notes, Speak, mono WAV), Task 3 `3a6b8cba5` (voice, strip and keyboard parts), Task 4 `ffafe864b` (panel and styles), Task 5 `6479dc0aa` (workspace mode, Alt+9, live speech notes), Task 6 `ebdbc3683` (bundle, lazy loading), Task 7 `3015f8a43` (strings, hints), Task 8 `2e37ddebc` (browser test). Then `b796940eb` (first-look fixes), `cb8c52292` (demo menu), `f5f4c0150` (progress redraws), `bdf71d1df` (review fixes), `1d2367e52` (final songs), `677101351` (progress follow-up). Other commits between them belong to other sessions.
- **Differences from the plan (D1 to D8, `plan5-brief.md`).**
  - D1: `LIVE_VOICE` is `VOICE_DEFAULTS` (one voice table, no copy).
  - D2: `warm()` in `createRenderer` drops `engine` when a ROM chip is missing; one helper (`reloadIfMissing`) is shared with `render()`.
  - D3: a failed start is not final. `activate(true)` boots again when the engine is not ready or a chip is missing, but not while a boot runs; while a retry for a missing chip runs, the tab stays usable.
  - D4: the panel returns `flush: flushText`; `flushSpeechText()` in `synth-studio.js` calls `speech?.flush?.()` and treats only `=== true` as a commit.
  - D5: Ctrl/Cmd+S with a text field focused is handled by the panel, which prevents the default, flushes and calls `save(as)`.
  - D6: no `renderStrip` while a pointer is pressed (a rebuild between mousedown and mouseup loses the click).
  - D7: `warmLive()` runs at `activate(true)` and in the host, so the first live note does not wait for the engine.
  - D8: the demo menu reuses `flushSpeechText`, `speechMessage`, `speechProblem` and `waitForSpeech` from the app instead of new helpers.
- **Esc and undo (step E18).** The global key handler returns early for the Speech tab, so the text fields and the keys of the tab keep their own keys: `if (workspace.isSpeech?.() && !(e.ctrlKey || e.metaKey)) return;`. Without the Ctrl/Cmd check, Ctrl+Z was swallowed by the tab.
- **Old pins.** Some pins of the old behaviour in `scripts/test-synth-studio-sid.mjs` and `scripts/test-synth-studio-rb338.mjs` were changed on purpose, because the shared key and status paths now also serve the Speech tab. The changes are in the commits that touched `synth-studio*.js`.
- **Fix commits, one paragraph each.**
  - `b796940eb` (first look, A1 to A7): the `.ss-rs` selectors get a `.ss-app` prefix, because `.ss-app button` (0,1,1) and `.ss-app button:hover:not(:disabled)` (0,3,1) in `desktop-app-synth-studio.css` beat plain class rules. The status moves into the target bar. The chip art, LED and chip name get `pointer-events: none`. The heading gets padding. The chip art shows CD2501E, SC-01A and SP0256A-AL2. The German mode name is "Speech". The key labels follow the real keyboard layout (`navigator.keyboard.getLayoutMap()`, `applyLayout`).
  - `cb8c52292` (demo menu): the Speech tab gets a "Demo songs" button (`data-rs-demos`) with a menu of four songs (`synth-studio-speech-songs.js`, one file per song in `speech-songs/`). Choosing a song asks once when the project has unsaved work (`replaceProject` returns whether it was replaced), replaces the project, shows Arrange and starts playback (since `bdf71d1df` without waiting for the song to end; before, the button stayed disabled for the whole song).
  - `f5f4c0150` (progress): a shared helper (`clipProgressTracker` in `synth-studio.js`) coalesces the progress redraws of all clip kinds (speech, rb338, tracker, sid). The first redraw comes 1000 ms after the first progress, then at most one per 1000 ms, and the gap grows to four times the cost of the last redraw. A group of overlapping runs ends with exactly one redraw.
  - `bdf71d1df` (review fixes C2 to C13): free text is read, changed and written field by field, so two windows do not overwrite each other. Typed text is kept when `mutate` refuses (`locked` covers clip mode with `readonly` or `blocked`). A live note of a speech track sings that track's words (`liveSource(trackId)`). `play` is not awaited in the demo menu. A failed boot retry keeps `engineOk`. The track is looked up by id at `playBuffer`. Speak, Export WAV and Space are disabled for a text without letters or for an unavailable chip. The footer hint names no letters ("letter keys: sing" in all 16 languages). Focus returns to the "Demo songs" button after a cancelled question or a failed song. The chip cards use `role="group"`; the strip button name includes the syllables; the status says "rendering" while Speak renders; `isPlaying` and `meter` are removed; `sanitizeText` does not end with half a surrogate pair. Tests for these were added (C13).
  - `1d2367e52` (demo songs): the four songs are final (50 to 120 s each, all with speech tracks; the test `p5Songs` checks the length, the phoneme errors and the note starts).
  - `677101351` (progress follow-up): a group of overlapping runs always ends with exactly one redraw. After `f5f4c0150` a later run whose only clip failed ended without one, and the clip bar kept saying "Rendering speech…".
- **Measurements (controller, this machine).** Demo song start: 7 to 13 s before `f5f4c0150`, 3.1 to 3.7 s after it (the goal was below 3 s; not reached on this machine, which is loaded by other work). About 30 full redraws per song before, each with about 150 ms `editor.render` and about 150 ms forced layout in `drawAnalyser`; the renders themselves need about 1 s.
- **Browser test hang.** The browser test hung at `MustClick` on a chip card. go-rod counted the CSS pseudo elements of the chip art as covering the card. Since `b796940eb` the decorations have `pointer-events: none`, so the click reaches the card.
- **Rejected findings (not changed).** R4 and R5 (a render takes milliseconds, so no change), R13, R16, Alt+digit inside text fields (the global shortcut stays), and the stop before the question (same as the header's demo action).
- **WAV export time.** The WAV export time grows with the square of the song length: 87 s of music take about 160 s. This predates plan 5 and is not changed here. Fixed later the same day in `f9028607d`.
- **Plan 6 pointers.** The "For plan 6" list above is superseded: the demo is a menu with four songs in `synth-studio-speech-demos.js` and `synth-studio-speech-songs.js`, not a single demo module. See `plans/2026-12-10-synth-studio-retro-speech-plan-6-demo-docs.md`.
