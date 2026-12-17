# Synth Studio Retro Speech — Plan 6: Demo, Docs and Acceptance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** (amended 2026-12-16: the demo songs and their menu are done in plan 5, four songs in `speech-songs/`) Ship the seven remaining text presets, the plan 6 strings and the `rs_*` i18n audit, the Retro Speech documentation (guide, en/de manual, AGENTS files), the final browser-test extension, and run the full plan 0 section 8 acceptance.

**Architecture:** (amended 2026-12-16) The demo menu is `synth-studio-speech-demos.js` (`SynthStudioSpeechDemos`, plan 5) and the songs are `synth-studio-speech-songs.js` (`SynthStudioSpeechSongs`) with one file per song in `speech-songs/`. The panel (`synth-studio-speech.js`, plan 5) gets the seven `PRESETS` entries in this plan. The Node section `p6Acceptance` renders every demo speech clip through the real engine, Worker code and score in a browser-like `vm` realm, checks the presets and the button logic, and audits the `rs_*` strings in 16 languages.

**Tech Stack:** Vanilla-JS UMD modules, `speech.wasm` (plan 1) through `SynthStudioSpeechAbi` and the Worker's `renderRequest`, Node `vm`/`zlib` test realm, Go/rod browser test, Markdown docs.

**Binding inputs:** plan 0 (`plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

Created by this plan (amended 2026-12-16: the demo is done in plan 5, see "Done in plan 5" under Tasks 3 and 4; this plan creates no demo file):
- Scratch files, never committed:
  - `C:\disposable\speech\p6\i18n.json` and `C:\disposable\speech\p6\merge-i18n.mjs`: translation input and merge script;
  - `C:\disposable\speech\p6\i18n-fix.json`: only if the audit reports a problem;
  - `C:\disposable\speech\p6\render-phrases.mjs`: the acceptance listening renders;
  - `C:\disposable\speech\acceptance\`: the acceptance outputs.

Modified by this plan:
- `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`: the 7 plan 6 preset keys, after the last `"synthStudio.` line (amended 2026-12-16: the demo keys are not added; `rs_demos` and `rs_demo_failed` already exist from plan 5).
- `ui/js/desktop/apps/synth-studio-speech.js` (plan 5 file): seven more `PRESETS` entries (P18). Amended 2026-12-16: the button `data-rs-demos` and its menu already exist (plan 5); no `rsDemo` lines.
- `ui/css/desktop-app-synth-studio-speech.css` (plan 4/5 file): no plan 6 section needed for the demo (amended 2026-12-16; the menu styles are in the plan 5 section `/* ---- plan 5: Speech tab ---- */`).
- `scripts/build-ui-bundles.js`: no change in plan 6 (amended 2026-12-16: the speech bundle parts are already `synth-studio-speech-voice.js`, `-strip.js`, `-keys.js`, `-songs.js`, `speech-songs/*.js` (four files), `synth-studio-speech-demos.js`, `synth-studio-speech.js`; see build-ui-bundles.js lines 183-197).
- `ui/js/desktop/bundles/synth-studio-speech.bundle.js`: regenerated.
- `scripts/test-synth-studio-speech.mjs` (plan 1 file): section `p6Acceptance`, placed above `async function main()`, plus one call in `main()`.
- `ui/desktop_synth_studio_browser_test.go`: the plan 6 block directly above `// ---- SPEECH end ----`.
- `documentation/synth-studio.md:14-20, 48 (insert after), 277 (insert before), 325, 335 (insert after), 553 (insert after), 558-559`.
- `documentation/manuals/en/36-synth-studio.md:13, 19-23, 32, 35, 39, 41-42, 44, 46, 57 (insert after), 273 (insert before), 330, 367 (insert after)`.
- `documentation/manuals/de/36-synth-studio.md:12, 18-22, 31, 35, 40, 42-43, 45, 47, 58 (insert after), 278 (insert before), 334, 371 (insert after)`.
- `ui/js/desktop/apps/AGENTS.md:922 (insert after), 975`.
- `scripts/AGENTS.md:127 (insert after)`.

All docs, bundle-script and browser-test line numbers were verified at `4d71cdc68` (2026-12-10). Plans 1–5 will move lines in the code files. Every edit therefore names the quoted anchor text, and the Edit tool finds that text, not the line number.

Preconditions (check before Task 1; if one fails, stop and report to the controller):
- Plans 1–5 have landed on `main`. Check the files with:
  `Set-Location C:\Users\Andi\Documents\repo\AuraGo; 'scripts/test-synth-studio-speech.mjs','ui/js/desktop/apps/synth-studio-speech.js','ui/js/desktop/apps/synth-studio-speech-voice.js','ui/js/desktop/apps/synth-studio-speech-strip.js','ui/js/desktop/apps/synth-studio-speech-keys.js','ui/js/desktop/apps/synth-studio-speech-host.js','ui/js/desktop/apps/synth-studio-speech-score.js','ui/js/desktop/apps/synth-studio-speech-pitch.js','ui/js/desktop/apps/synth-studio-speech-ti99.js','ui/js/desktop/apps/synth-studio-speech-chips.js','ui/js/desktop/apps/synth-studio-speech-text.js','ui/js/desktop/apps/synth-studio-speech-lexicon.js','ui/js/desktop/apps/synth-studio-speech-abi.js','ui/js/desktop/apps/synth-studio-speech-worker.js','ui/js/vendor/speech/speech.wasm','ui/js/vendor/speech/cmudict.bin','ui/js/vendor/speech/de-rules.json','ui/js/vendor/speech/ti99-phones.json','ui/js/vendor/speech/roms/sc01a.bin','ui/js/vendor/speech/roms/sp0256a-al2.bin','ui/css/desktop-app-synth-studio-speech.css','ui/js/desktop/bundles/synth-studio-speech.bundle.js' | ForEach-Object { "$_ $(Test-Path $_)" }`
  Every line must end in `True`.
- Check the anchors with:
  `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui/desktop_synth_studio_browser_test.go -SimpleMatch -Pattern '// ---- SPEECH end ----'; Select-String -Path scripts/build-ui-bundles.js -SimpleMatch -Pattern "out: 'ui/js/desktop/bundles/synth-studio-speech.bundle.js'"; Select-String -Path ui/lang/desktop/en.json -SimpleMatch -Pattern '"synthStudio.rs_preset_greeting"'; Select-String -Path ui/js/desktop/apps/synth-studio-speech.js -Pattern 'PRESETS'`
  Each pattern must match at least once.
- Check that the suite passes before you start: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`. It must end with `synth-studio-speech: all checks passed`.

Roles follow CLAUDE.md:
- maker-agent implements code;
- test-agent runs tests and commands and edits no file;
- docs-agent writes the docs (Read/Write/Edit only);
- reader-agent does one combined review before Task 8;
- the controller commits for docs-agent, runs the browser test and calls the earshot tool.

---

### Task 1: Plan 6 strings in all 16 languages and the `p6Acceptance` section

**Files:**
- Create (scratch, not committed): `C:\disposable\speech\p6\i18n.json`, `C:\disposable\speech\p6\merge-i18n.mjs`
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`. Each key goes after the last existing `"synthStudio.` line.
- Modify: `scripts/test-synth-studio-speech.mjs`. Insert the p6 block directly above `async function main() {`, and add one call in `main()`.
- Test: `scripts/test-synth-studio-speech.mjs`

The 7 keys come from plan 0, section 4l (amended 2026-12-16: the demo keys `rs_demo`, `rs_demo_confirm` and `rs_demo_name` are dropped; the demo menu uses the plan 5 keys `rs_demos` ("Demo songs" / "Demo-Songs") and `rs_demo_failed`, both already in all 16 files):

| Key | English | German |
|---|---|---|
| `rs_preset_countdown` | Countdown | Countdown |
| `rs_preset_alphabet` | Alphabet | Alphabet |
| `rs_preset_weather` | Weather report | Wetterbericht |
| `rs_preset_computer_de` | Ich bin ein Computer | Ich bin ein Computer |
| `rs_preset_robot_de` | Robot (German) | Roboter (Deutsch) |
| `rs_preset_numbers` | Numbers | Zahlen |
| `rs_preset_goodbye` | Goodbye | Auf Wiedersehen |

- [ ] **Step 1: Write the failing test** (maker-agent)

Check that the test file is clean: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report.

GitNexus impact for `main` (this step adds one line to it): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`. `main` is a generic name and the index is stale, so confirm by text search: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern '^async function main\(\)|^main\(\)|^await main\(\)'`. Expected: the definition and its single top-level call. Report the risk; a test entry point is LOW.

Insert this block directly above the line `async function main() {` in `scripts/test-synth-studio-speech.mjs`. Import declarations are legal anywhere at module top level, and the `p6` names cannot clash with earlier sections.

```js
// ---- p6Acceptance: plan 6 (strings, presets, i18n audit; amended 2026-12-16: no demo checks) ----
import p6assert from 'node:assert/strict';
import p6fs from 'node:fs';
import p6path from 'node:path';
import p6vm from 'node:vm';
import p6zlib from 'node:zlib';
import { fileURLToPath as p6FileURLToPath } from 'node:url';

const P6_ROOT = p6path.resolve(p6path.dirname(p6FileURLToPath(import.meta.url)), '..');
const P6_APPS = 'ui/js/desktop/apps/';
const P6_VENDOR = 'ui/js/vendor/speech/';
const P6_LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const P6_KEYS = ['rs_preset_countdown', 'rs_preset_alphabet', 'rs_preset_weather', 'rs_preset_computer_de',
  'rs_preset_robot_de', 'rs_preset_numbers', 'rs_preset_goodbye'];
const P6_PRESET_IDS = ['greeting', 'countdown', 'alphabet', 'weather', 'computer-de', 'robot-de', 'numbers', 'goodbye'];
const P6_CEILING = 0.8912509; // -1 dBFS, the P24 limiter ceiling
const P6_AUDIBLE = 0.01;      // -40 dBFS RMS (plan 0 section 8, item 9)

function p6Text(rel) { return p6fs.readFileSync(p6path.join(P6_ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
function p6Bytes(rel) { return new Uint8Array(p6fs.readFileSync(p6path.join(P6_ROOT, rel))); }
function p6Db(v) { return (20 * Math.log10(Math.max(v, 1e-9))).toFixed(1); }

// A browser-like realm: the UMD files see no `module`, so each one attaches its global to the realm, as in
// the page. Typed arrays and WebAssembly come from this Node realm, so instanceof checks hold both ways.
// The Worker file keeps its ABI in an IIFE-scoped variable that only `handlers.init` sets (plan 1), so a realm
// that holds the Worker file runs `init` once after loading. `importScripts` is a no-op (the ABI file is
// already in the realm) and `postMessage` records the replies in `sb.posted`.
function p6Realm(files) {
  const posted = [];
  const sb = {
    console, TextEncoder, TextDecoder, crypto: globalThis.crypto, setTimeout, clearTimeout, queueMicrotask,
    WebAssembly, ArrayBuffer, DataView, Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array,
    Float32Array, Float64Array, posted,
    addEventListener() {}, removeEventListener() {}, postMessage(m) { posted.push(m); }, importScripts() {}, close() {}
  };
  sb.window = sb;
  sb.self = sb;
  sb.globalThis = sb;
  p6vm.createContext(sb);
  for (const rel of files) p6vm.runInContext(p6Text(rel), sb, { filename: rel });
  if (sb.SynthStudioSpeechWorker) {
    sb.SynthStudioSpeechWorker.handlers.init({ type: 'init', abiUrl: '' });
    const reply = posted[posted.length - 1];
    p6assert.ok(reply && reply.type === 'ready', 'the Worker init in the realm replies ready (got ' + JSON.stringify(reply) + ')');
  }
  return sb;
}

// The model, the speech core and the Worker code in one realm, with the shipped dictionary and German rules.
let p6SpeechPromise = null;
function p6Speech() {
  if (!p6SpeechPromise) {
    p6SpeechPromise = (async () => {
      // `synth-studio-demo-songs.js` (plan 4 Task 0) follows the model: `SynthStudioModel.demo()` and
      // `template()` look it up at call time, so any code in this realm that calls them needs it.
      const realm = p6Realm(['synth-studio-presets.js', 'synth-studio-model.js', 'synth-studio-demo-songs.js',
        'synth-studio-speech-abi.js',
        'synth-studio-speech-lexicon.js', 'synth-studio-speech-text.js', 'synth-studio-speech-chips.js',
        'synth-studio-speech-ti99.js', 'synth-studio-speech-pitch.js', 'synth-studio-speech-score.js',
        'synth-studio-speech-worker.js'].map((f) => P6_APPS + f));
      const L = realm.SynthStudioSpeechLexicon;
      const gunzip = (b) => Promise.resolve(new Uint8Array(p6zlib.gunzipSync(b)));
      const dict = await L.openDictionary(p6Bytes(P6_VENDOR + 'cmudict.bin'), { gunzip });
      const german = L.createGerman(JSON.parse(p6Text(P6_VENDOR + 'de-rules.json')));
      return { realm, Text: realm.SynthStudioSpeechText, dict, german };
    })();
  }
  return p6SpeechPromise;
}

// The seven plan 6 strings exist and are not empty in all 16 languages (amended 2026-12-16: the demo keys are dropped).
function p6Keys() {
  const en = JSON.parse(p6Text('ui/lang/desktop/en.json'));
  for (const lang of P6_LANGS) {
    const t = JSON.parse(p6Text('ui/lang/desktop/' + lang + '.json'));
    for (const k of P6_KEYS) {
      const v = t['synthStudio.' + k];
      p6assert.ok(typeof v === 'string' && v.trim() !== '', lang + ' has synthStudio.' + k);
    }
  }
  p6assert.equal(en['synthStudio.rs_preset_computer_de'], 'Ich bin ein Computer');
}

async function p6Acceptance() {
  p6Keys();
}
```

In `main()`, add `await p6Acceptance();` as the last section call, directly above the line `console.log('synth-studio-speech: all checks passed')`.

- [ ] **Step 2: Run it and see it fail** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`
Expected: exit code 1. The earlier sections pass, then you see `AssertionError [ERR_ASSERTION]: cs has synthStudio.rs_preset_countdown`.

- [ ] **Step 3: Implement** (maker-agent)

First record which language files are dirty. Plan 0 says they were clean; if one is dirty, Step 5 stages only this plan's hunks.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($l in 'cs','da','de','el','en','es','fr','hi','it','ja','nl','no','pl','pt','sv','zh') { git diff --quiet -- "ui/lang/desktop/$l.json"; if ($LASTEXITCODE -ne 0) { "DIRTY ui/lang/desktop/$l.json" } }; 'done'`
Expected: only `done`. Note any `DIRTY` lines for Step 5.

Create `C:\disposable\speech\p6\i18n.json`:

```json
{
"cs": {
  "rs_preset_countdown": "Odpočítávání",
  "rs_preset_alphabet": "Abeceda",
  "rs_preset_weather": "Předpověď počasí",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (německy)",
  "rs_preset_numbers": "Čísla",
  "rs_preset_goodbye": "Rozloučení"
},
"da": {
  "rs_preset_countdown": "Nedtælling",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Vejrudsigt",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (tysk)",
  "rs_preset_numbers": "Tal",
  "rs_preset_goodbye": "Farvel"
},
"de": {
  "rs_preset_countdown": "Countdown",
  "rs_preset_alphabet": "Alphabet",
  "rs_preset_weather": "Wetterbericht",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Roboter (Deutsch)",
  "rs_preset_numbers": "Zahlen",
  "rs_preset_goodbye": "Auf Wiedersehen"
},
"el": {
  "rs_preset_countdown": "Αντίστροφη μέτρηση",
  "rs_preset_alphabet": "Αλφάβητο",
  "rs_preset_weather": "Δελτίο καιρού",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Ρομπότ (γερμανικά)",
  "rs_preset_numbers": "Αριθμοί",
  "rs_preset_goodbye": "Αντίο"
},
"en": {
  "rs_preset_countdown": "Countdown",
  "rs_preset_alphabet": "Alphabet",
  "rs_preset_weather": "Weather report",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (German)",
  "rs_preset_numbers": "Numbers",
  "rs_preset_goodbye": "Goodbye"
},
"es": {
  "rs_preset_countdown": "Cuenta atrás",
  "rs_preset_alphabet": "Alfabeto",
  "rs_preset_weather": "Parte meteorológico",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (alemán)",
  "rs_preset_numbers": "Números",
  "rs_preset_goodbye": "Despedida"
},
"fr": {
  "rs_preset_countdown": "Compte à rebours",
  "rs_preset_alphabet": "Alphabet",
  "rs_preset_weather": "Bulletin météo",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (allemand)",
  "rs_preset_numbers": "Nombres",
  "rs_preset_goodbye": "Au revoir"
},
"hi": {
  "rs_preset_countdown": "उलटी गिनती",
  "rs_preset_alphabet": "वर्णमाला",
  "rs_preset_weather": "मौसम का हाल",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "रोबोट (जर्मन)",
  "rs_preset_numbers": "संख्याएँ",
  "rs_preset_goodbye": "अलविदा"
},
"it": {
  "rs_preset_countdown": "Conto alla rovescia",
  "rs_preset_alphabet": "Alfabeto",
  "rs_preset_weather": "Previsioni del tempo",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (tedesco)",
  "rs_preset_numbers": "Numeri",
  "rs_preset_goodbye": "Arrivederci"
},
"ja": {
  "rs_preset_countdown": "カウントダウン",
  "rs_preset_alphabet": "アルファベット",
  "rs_preset_weather": "天気予報",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "ロボット（ドイツ語）",
  "rs_preset_numbers": "数字",
  "rs_preset_goodbye": "さようなら"
},
"nl": {
  "rs_preset_countdown": "Aftellen",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Weerbericht",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (Duits)",
  "rs_preset_numbers": "Getallen",
  "rs_preset_goodbye": "Tot ziens"
},
"no": {
  "rs_preset_countdown": "Nedtelling",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Værmelding",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (tysk)",
  "rs_preset_numbers": "Tall",
  "rs_preset_goodbye": "Ha det"
},
"pl": {
  "rs_preset_countdown": "Odliczanie",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Prognoza pogody",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (po niemiecku)",
  "rs_preset_numbers": "Liczby",
  "rs_preset_goodbye": "Pożegnanie"
},
"pt": {
  "rs_preset_countdown": "Contagem regressiva",
  "rs_preset_alphabet": "Alfabeto",
  "rs_preset_weather": "Previsão do tempo",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robô (alemão)",
  "rs_preset_numbers": "Números",
  "rs_preset_goodbye": "Despedida"
},
"sv": {
  "rs_preset_countdown": "Nedräkning",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Väderrapport",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (tyska)",
  "rs_preset_numbers": "Siffror",
  "rs_preset_goodbye": "Hej då"
},
"zh": {
  "rs_preset_countdown": "倒计时",
  "rs_preset_alphabet": "字母表",
  "rs_preset_weather": "天气预报",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "机器人（德语）",
  "rs_preset_numbers": "数字",
  "rs_preset_goodbye": "再见"
}
}
```

Create `C:\disposable\speech\p6\merge-i18n.mjs`. It is adapted from the SID plan 6 merge script. The copy check uses the audit's rule (Task 7): only English values with two or more words of three or more letters must differ, apart from the plan 0 exceptions.

```js
// SPDX-License-Identifier: MIT
// Merges {lang: {key: text}} into ui/lang/desktop/<lang>.json as synthStudio.<key>, keeping the file's
// two-space flat layout and line endings. New keys go after the last existing synthStudio. key;
// existing keys are updated in place. Usage: node merge-i18n.mjs <repoRoot> <i18n.json>
import fs from 'node:fs';
import path from 'node:path';

const [root, src] = process.argv.slice(2);
if (!root || !src) { console.error('usage: node merge-i18n.mjs <repoRoot> <i18n.json>'); process.exit(2); }
const all = JSON.parse(fs.readFileSync(src, 'utf8'));
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
// Plan 0 section 4l: the values that may equal the English text in every language.
const SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_preset_computer_de']);
const words = (s) => (s.match(/[A-Za-z]{3,}/g) || []).length;
const keys = Object.keys(all.en);
for (const lang of LANGS) {
  const add = all[lang];
  if (!add) throw new Error('missing language ' + lang);
  for (const k of keys) {
    if (typeof add[k] !== 'string' || !add[k].trim()) throw new Error(lang + ' misses ' + k);
    if (lang !== 'en' && add[k] === all.en[k] && words(all.en[k]) >= 2 && !SAME_OK.has(k)) throw new Error(lang + ' copies the English text of ' + k);
    for (const ph of (all.en[k].match(/\{[a-z]+\}/g) || [])) if (!add[k].includes(ph)) throw new Error(lang + ' ' + k + ' lost ' + ph);
  }
  if (Object.keys(add).length !== keys.length) throw new Error(lang + ' has extra keys');
}
for (const lang of LANGS) {
  const add = all[lang];
  const file = path.join(root, 'ui/lang/desktop', lang + '.json');
  const text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  for (const k of keys) {
    const name = JSON.stringify('synthStudio.' + k);
    const value = JSON.stringify(add[k]);
    const at = lines.findIndex((l) => l.startsWith('  ' + name + ':'));
    if (at >= 0) {
      const comma = lines[at].trimEnd().endsWith(',') ? ',' : '';
      lines[at] = '  ' + name + ': ' + value + comma;
      continue;
    }
    let last = -1;
    lines.forEach((l, i) => { if (l.startsWith('  "synthStudio.')) last = i; });
    if (last < 0) throw new Error(lang + ': no synthStudio keys found');
    const hadComma = lines[last].trimEnd().endsWith(',');
    if (!hadComma) lines[last] = lines[last].trimEnd() + ',';
    lines.splice(last + 1, 0, '  ' + name + ': ' + value + (hadComma ? ',' : ''));
  }
  const out = lines.join(eol);
  JSON.parse(out);
  fs.writeFileSync(file, out);
  console.log(lang + ': ' + keys.length + ' keys');
}
```

The script checks all 16 languages first and writes only when every language passes.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p6\merge-i18n.mjs C:\Users\Andi\Documents\repo\AuraGo C:\disposable\speech\p6\i18n.json`
Expected: 16 lines, from `cs: 7 keys` to `zh: 7 keys` (amended 2026-12-16: was 10).

- [ ] **Step 4: Run it and see it pass** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; node scripts/test-synth-studio-registration.mjs; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestDesktopUsedI18nKeysExistInAllLanguages|TestDesktopAuditedI18nKeysAndPlaceholders)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'`

Expected:
- the speech test ends with `synth-studio-speech: all checks passed`;
- the registration test exits 0 and prints its pass line;
- two `--- PASS` lines and `ok`.

The Go key scan skips the `synthStudio` prefix (D12). For these keys it only proves that the files still parse. Key parity comes from the registration test and `p6Keys`.

- [ ] **Step 5: GitNexus + commit** (maker-agent)

No existing function changes except the one call in `main()` (impact done in Step 1).

If Step 3 printed no `DIRTY` line, stage normally:
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-speech.mjs`

If some files were `DIRTY`, stage the clean files and the test file with `git add -- <those paths>`. For each dirty file `<f>`, run the plan 0 hunk protocol:
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\keep-hunk.mjs <f> "synthStudio\.(rs_|mode_speech|shortcuts_)" C:\disposable\speech\own.patch`
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git apply --cached C:\disposable\speech\own.patch`
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached -- <f>`. It must show only the 10 new lines and at most one changed comma line. Otherwise run `git restore --staged -- <f>` (this only unstages), stop and report.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only`
Expected: exactly the 16 language files and `scripts/test-synth-studio-speech.mjs`. If anything else is staged, stop and report.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the staged files only. A partial result is expected.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): plan 6 strings in all 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
Expected: one commit with 17 files changed.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H --fixed-strings --grep "feat(speech): plan 6 strings in all 16 languages"; $sha; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE`
Expected: a 40-character SHA, then `0`.

---

### Task 2: The seven remaining text presets

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-speech.js` (plan 5 file), the `PRESETS` constant. Find it by the text `PRESETS` and the `greeting` entry.
- Modify: `scripts/test-synth-studio-speech.mjs` (section `p6Acceptance`)
- Test: `scripts/test-synth-studio-speech.mjs`

The texts are own phrases (spec 11.3). Each one shows a front-end feature:
- `countdown`: phrase marks and pauses;
- `alphabet`: single capitals spelled out;
- `weather`: an English number (24);
- `computer-de`: German rules and a German number (64);
- `robot-de`: German with a phrase mark `!`;
- `numbers`: English cardinals and the year form (1984, 2026);
- `goodbye`: plain English.

No text is a lyric from an existing song.

- [ ] **Step 1: Write the failing test** (maker-agent)

Insert directly above `async function p6Acceptance() {`:

```js
// The eight text presets: plan 0's ids in order, each with a language and a text that parses with no unit
// error into real syllables (not the "ah" fallback); the German ones go through the German rules.
async function p6Presets() {
  const panelRealm = p6Realm(['synth-studio-speech-voice.js', 'synth-studio-speech-strip.js', 'synth-studio-speech-keys.js',
    'synth-studio-speech.js'].map((f) => P6_APPS + f));
  const panel = panelRealm.SynthStudioSpeech;
  p6assert.ok(panel && panel.PRESETS, 'window.SynthStudioSpeech.PRESETS is exported');
  const list = Array.isArray(panel.PRESETS)
    ? panel.PRESETS
    : Object.keys(panel.PRESETS).map((id) => ({ id, ...panel.PRESETS[id] }));
  p6assert.deepEqual(list.map((p) => p.id), P6_PRESET_IDS, 'preset ids and order');
  const { Text, dict, german } = await p6Speech();
  for (const p of list) {
    p6assert.ok(p.lang === 'en' || p.lang === 'de', p.id + ' has a language');
    p6assert.ok(typeof p.text === 'string' && p.text.trim() !== '' && p.text.length <= 2000, p.id + ' has a text');
    const parsed = Text.parse(p.text, p.lang, { dict, german });
    p6assert.deepEqual(parsed.units.filter((u) => u.error).map((u) => u.text), [], p.id + ' parses without errors');
    p6assert.ok(parsed.syllables.length >= 4, p.id + ' gives syllables (' + parsed.syllables.length + ')');
    if (p.lang === 'de') p6assert.ok(parsed.units.some((u) => u.source === 'de'), p.id + ' uses the German rules');
  }
}
```

Replace the whole `async function p6Acceptance() { … }` with:

```js
async function p6Acceptance() {
  p6Keys();
  await p6Presets();
}
```

- [ ] **Step 2: Run it and see it fail** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: preset ids and order`. The actual list is `[ 'greeting' ]`.

There is one other failure:
- If the run fails earlier with a `ReferenceError` while loading `synth-studio-speech.js`, for example `document is not defined`, plan 5 broke plan 0's "every part is UMD, so Node can load it". Stop and report.

Plan 5 already exports `PRESETS` on `window.SynthStudioSpeech` (plan 5, `PRESETS` export), so the export needs no edit here.

- [ ] **Step 3: Implement** (maker-agent)

`PRESETS` is a constant, not a function, so no impact step is needed.

Open `ui/js/desktop/apps/synth-studio-speech.js` and find `PRESETS`. Plan 5 ships it with the single `greeting` entry. Directly after the `greeting` entry, insert these seven entries in this order:

```js
        { id: 'countdown', lang: 'en', text: 'Ten, nine, eight, seven, six, five, four, three, two, one. Lift off!' },
        { id: 'alphabet', lang: 'en', text: 'A B C D E F G H I J K L M N O P Q R S T U V W X Y Z' },
        { id: 'weather', lang: 'en', text: 'Good evening. Here is the weather report. Tomorrow will be sunny and warm, with a high of 24 degrees. At night, light rain from the west.' },
        { id: 'computer-de', lang: 'de', text: 'Ich bin ein Computer. Ich rechne schnell und spreche langsam. Mein Speicher hat 64 Kilobyte.' },
        { id: 'robot-de', lang: 'de', text: 'Hallo Mensch! Ich bin ein Roboter. Meine Stimme ist aus Strom gemacht. Ich singe für dich.' },
        { id: 'numbers', lang: 'en', text: '1, 2, 3, 4, 5. 12 and 42. 100. 1984 and 2026.' },
        { id: 'goodbye', lang: 'en', text: 'That is all for today. Thank you for listening. Goodbye, and see you soon!' }
```

Shape rules, so the entries match plan 5's code:
- Keep plan 5's indentation, and put a comma after the `greeting` entry if it had none.
- If the `greeting` entry has more properties than `id`, `lang` and `text`, give each new entry the same property for its own id. For example, a label key becomes `'rs_preset_' + id` with `-` replaced by `_`: `rs_preset_computer_de`.
- If plan 5 made `PRESETS` an object keyed by id instead of an array, add the same seven ids as keys in the same order, each with `{ lang, text }`.

The `<select data-rs-presets>` options and their labels (`rs_preset_*`, added in Task 1) come from plan 5's code. Nothing else changes.

- [ ] **Step 4: Run it and see it pass** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`
Expected: `synth-studio-speech: all checks passed`.

- [ ] **Step 5: GitNexus + commit** (maker-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech.js scripts/test-synth-studio-speech.mjs`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only`
Expected: exactly those two files.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the two files. A partial result is expected.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): seven more text presets in English and German" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H --fixed-strings --grep "feat(speech): seven more text presets in English and German"; $sha; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE`
Expected: a SHA, then `0`.

---

### Task 3: Done in plan 5 (amended 2026-12-16)

The demo songs were built in plan 5 (`1d2367e52`, `cb8c52292`) and are not built again here. This task has no steps left.

- Files: `ui/js/desktop/apps/synth-studio-speech-songs.js` (`SynthStudioSpeechSongs`: `add`, `list`, `build`, which returns a validated v5 project); one file per song in `ui/js/desktop/apps/speech-songs/` (`silicon-heart.js`, `nachtstrom.js`, `satellite-lullaby.js`, `three-chip-choir.js`); the menu `ui/js/desktop/apps/synth-studio-speech-demos.js` (`SynthStudioSpeechDemos`: `create`, `load`).
- How to add a song: add a file to `speech-songs/`, add its path to the speech bundle entry in `scripts/build-ui-bundles.js` (after the other `speech-songs/` lines, before `synth-studio-speech-demos.js`), and run `npm run build:ui`. The `p5Songs` section of `scripts/test-synth-studio-speech.mjs` checks every file in `speech-songs/`.
- The demo song's composition (Am | F | C | G, 16 bars, six speech clips) is not part of this plan any more; the four songs replace it. There is no Node render check for the demo songs (controller decision, 2026-12-16): `p5Songs` checks structure and syllables, the browser test plays one song, and the controller checked all four in Chrome (every speech clip "ready", playback without errors).

---

### Task 4: Done in plan 5 (amended 2026-12-16)

The "Load demo song" button of this plan is the "Demo songs" menu button `data-rs-demos` with the menu `data-rs-demo-menu`, built in plan 5 (`cb8c52292`, `bdf71d1df`). The panel's `refresh()` closes the menu when the button is disabled, `activate(false)` closes it, and the menu's listeners use the panel's abort signal (`synth-studio-speech-demos.js` line 47), so `dispose()` removes them. The menu styles are in the plan 5 section of `ui/css/desktop-app-synth-studio-speech.css`. The bundle entry lists `synth-studio-speech-demos.js` before the panel. The plan 5 tests `p5PanelDom` and `p5Bundle` check these. This task has no steps left.

### Task 5: Browser test, the final `SPEECH` extension

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go`. Insert directly above the line `// ---- SPEECH end ----`. Plans 4 and 5 put the `SPEECH` block after `// ---- SID end ----`. (amended 2026-12-16: the line number 879 at `4d71cdc68` is stale; the SPEECH block is at lines 915 to 1042 of the current file.)
- Test: `TestDesktopSynthStudioBrowser` (the controller runs it)

The block:
(amended 2026-12-16) The demo checks (the "Demo songs" menu, the four songs, the first song playing, Arrange shown) are in the plan 5 block, which this plan does not change. This block:
- checks that the presets menu lists all eight presets in order (`greeting` plus the seven plan 6 presets; the code has only `greeting` until Task 2 lands);
- speaks the German preset `computer-de` and checks the peak.

The block sits between `// ---- SPEECH ----` and `// ---- SPEECH end ----`, which the controller checks in `ui/desktop_synth_studio_browser_test.go` (the SPEECH end marker is at line 1042 of the current file; the plan 5 block ends with Stop, and this block plays nothing).

The block declares its own `rsWait` in a nested scope. If plans 4/5 already declared an `rsWait` in the enclosing scope, this one shadows it, which Go allows. `fmt` is already imported.

- [ ] **Step 1: Write the browser-test block** (maker-agent)

Check that the file is clean: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/desktop_synth_studio_browser_test.go; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report.

GitNexus impact: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .`. Expected: no callers (a test entry point). Confirm with `Select-String -Path ui/*.go -Pattern 'TestDesktopSynthStudioBrowser\('`, which should show only the definition. Risk: LOW.

Insert directly above `// ---- SPEECH end ----`. This is Go, tab-indented one level as in the surrounding test body:

```go
	// Plan 6 (amended 2026-12-16): the presets menu lists all eight presets and a German one speaks.
	// The demo menu and its first song are checked by the plan 5 block above, so this block has no demo steps.
	{
		rsWait := func(name, cond string, seconds int) {
			t.Helper()
			check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+`+fmt.Sprint(seconds*1000)+`;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,100))}return ok()}`)
		}
		page.MustElement("[data-work-tab=speech]").MustClick()
		rsWait("Speech presets: the tab edits free text", `!document.querySelector('[data-speech-panel]').hidden&&document.querySelector('.ss-rs').dataset.rsTarget==='free'`, 10)
		check("Speech presets: the presets menu lists the eight presets in order", `()=>[...document.querySelectorAll('.ss-rs [data-rs-presets] option')].map(o=>o.value).filter(Boolean).join(',')==='greeting,countdown,alphabet,weather,computer-de,robot-de,numbers,goodbye'`)
		page.MustEval(`()=>{const s=document.querySelector('.ss-rs [data-rs-presets]');s.value='computer-de';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.ss-rs').dataset.rsPeak='0'}`)
		rsWait("Speech presets: the German preset fills the text and selects German", `/Computer/.test(document.querySelector('.ss-rs [data-rs-text]').value)&&document.querySelector('.ss-rs [data-rs-lang="de"]').getAttribute('aria-pressed')==='true'`, 10)
		page.MustElement(".ss-rs [data-rs-speak]").MustClick()
		rsWait("Speech presets: the German preset is audible", `Number(document.querySelector('.ss-rs').dataset.rsPeak)>0.01`, 30)
		rsWait("Speech presets: speaking ends", `document.querySelector('.ss-rs').dataset.rsState==='idle'`, 30)
		check("Speech presets: no browser errors", `()=>fixtureErrors.length===0`)
	}
```

- [ ] **Step 2: Compile it** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui`
Expected: no output (exit code 0). `go vet` type-checks the test file, so a compile error shows up here.

- [ ] **Step 3: Static check that nothing else changed** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --stat -- ui/desktop_synth_studio_browser_test.go`
Expected: one file, about 12 insertions and no deletions (amended 2026-12-16: was "about 25").

- [ ] **Step 4: GitNexus + commit** (maker-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/desktop_synth_studio_browser_test.go`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only`
Expected: only `ui/desktop_synth_studio_browser_test.go`.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: `TestDesktopSynthStudioBrowser` changed. A partial result is expected.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "test(speech): browser test for the demo song and the presets" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H --fixed-strings --grep "test(speech): browser test for the demo song and the presets"; $sha; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE`
Expected: a SHA, then `0`.

- [ ] **Step 5: Run the browser test** (controller only)

Controller runs: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v`
Expected: `--- PASS: TestDesktopSynthStudioBrowser` and `ok`. Subagents never run this step.

Contingency: the page carries one 300 s deadline for the whole run (`ui/desktop_synth_studio_browser_test.go:52`). If the run fails with `context deadline exceeded` after the plan 6 checks have started, raise the deadline. maker-agent replaces `page := newSmokeBrowser(t).MustPage().Timeout(300 * time.Second)` with `page := newSmokeBrowser(t).MustPage().Timeout(420 * time.Second)`. It also adds one comment line above it, after the existing comment lines: `// Retro Speech adds the engine boot, six demo clip renders and a Speak check.` This change gets its own commit: `test(speech): longer page deadline for the Retro Speech checks`, with the same add, diff, detect-changes, commit and merge-base steps. Then the controller runs the test again.

---

### Task 6: Documentation and AGENTS.md

**Files:**
- Modify: `documentation/synth-studio.md:14-20, 48 (insert after), 277 (insert before), 325, 335 (insert after), 553 (insert after), 558-559`
- Modify: `documentation/manuals/en/36-synth-studio.md:13, 19-23, 32, 35, 39, 41-42, 44, 46, 57 (insert after), 273 (insert before), 330, 367 (insert after)`
- Modify: `documentation/manuals/de/36-synth-studio.md:12, 18-22, 31, 35, 40, 42-43, 45, 47, 58 (insert after), 278 (insert before), 334, 371 (insert after)`
- Modify: `ui/js/desktop/apps/AGENTS.md:922 (insert after), 975`, `scripts/AGENTS.md:127 (insert after)`
- Test: `internal/audit/desktop_features_docs_test.go` (the four plan 0 docs tests, by exact name)

Roles:
- docs-agent makes the edits in Step 3. It has no shell.
- test-agent runs Steps 1, 2 and 4.
- the controller runs Step 5 (commit).

All line numbers were verified at `4d71cdc68`. Many have moved since (checked 2026-12-16: `ui/js/desktop/apps/AGENTS.md` Synth Studio section at 968, `scripts/AGENTS.md` SID tests line at 241, `documentation/synth-studio.md` workspace paragraph at 14–20 still matches). docs-agent finds each spot by the quoted old text with the Edit tool, so moved lines do not matter. Where a quoted old text no longer exists, the Edit fails and the spot must be checked by hand; that is not a reason to guess. The plan adds no chapter, so the hub count stays 36.

- [ ] **Step 1: Pre-checks and the old wording** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- documentation/synth-studio.md documentation/manuals/en/36-synth-studio.md documentation/manuals/de/36-synth-studio.md ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md; $LASTEXITCODE`
Expected: `0`. Otherwise stop and report.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git ls-files -v -- ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md`
Expected: two lines, both starting with `H `.
- A lowercase `h` means the file is marked assume-unchanged, and a clean `git diff` proves nothing. Do not clear the flag; stop and report.
- No output means the file is not tracked; stop and report. New AGENTS.md files are git-ignored in this repo.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git check-ignore -v --no-index -- ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md`
Expected: both paths reported against `.gitignore:149:AGENTS.md`. They are tracked anyway, so Step 5 adds them by name. Step 5 falls back to `git add -f -- <that path>` only if `git add` refuses one of these two tracked files.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path documentation/synth-studio.md,documentation/manuals/en/36-synth-studio.md,documentation/manuals/de/36-synth-studio.md -Pattern 'Alt\+1`.`Alt\+8|bis `Alt\+8`|Eight Workspace|acht Arbeitsmodi|eight-workspace-modes|die-acht-arbeitsmodi|five modes|Retro Speech' | Select-Object Path, LineNumber`

Also read the German and English UI labels that the manual text uses. docs-agent needs them in Step 3:
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($f in 'en','de') { $j = Get-Content "ui/lang/desktop/$f.json" -Raw -Encoding UTF8 | ConvertFrom-Json; foreach ($k in 'mode_speech','rs_instrument','rs_target_free','rs_target_clip','rs_new_track','rs_presets','rs_strip','rs_speak','rs_stop','rs_export_wav','rs_keys','rs_clip_open','rs_demos') { "$f $k = $($j."synthStudio.$k")" } }`
Hand the 26 printed lines to docs-agent.

- [ ] **Step 2: Expected state before the edits** (test-agent)

Expected from the `Select-String` in Step 1:
- `Alt+1`–`Alt+8`: `synth-studio.md` line 19 and en line 32;
- ``bis `Alt+8` ``: de line 31;
- `Eight Workspace` / `eight-workspace-modes`: en lines 13 and 44;
- `acht Arbeitsmodi` / `die-acht-arbeitsmodi`: de lines 12 and 45;
- `five modes`: `synth-studio.md` line 325;
- no `Retro Speech` match.

The single `Alt+8` at `synth-studio.md` line 203 is the SID shortcut; it stays. No other file links to the two anchors. This was checked with a repository search at `4d71cdc68`; only the two tables of contents use them.

- [ ] **Step 3: Implement** (docs-agent)

Rules for docs-agent:
- Use the Edit tool with the exact old text quoted below.
- Keep each file's line endings and its existing wrapping style.
- Bold UI labels must equal the values printed in Step 1:
  - en manual and `synth-studio.md`: the `en` values;
  - de manual: the `de` values.
- The drafts below use the plan 0 English values. The German drafts use these expected German values: **Sprache** (`mode_speech`), **Retro Speech** (`rs_instrument`), **Freier Text** (`rs_target_free`), „Bearbeite: <Spur> · <Clip>“ (`rs_target_clip`, with `{track}`/`{clip}` written as `<Spur>`/`<Clip>`), **Neue Sprachspur** (`rs_new_track`), **Vorlagen** (`rs_presets`), **Silben** (`rs_strip`), **Sprechen** (`rs_speak`), **Stopp** (`rs_stop`), **WAV exportieren** (`rs_export_wav`), **Testtastatur** (`rs_keys`), **Im Sprach-Tab öffnen** (`rs_clip_open`) and **Demo-Songs** (`rs_demos`; amended 2026-12-16: was `rs_demo`).
- Where a printed value differs, replace the label with the printed value. Change nothing else.

**`documentation/synth-studio.md`**

a) Replace lines 14–20:

```markdown
- **Compact 2-bar header and transport.** Mode tabs (**Arrange**, **Sound design**,
  **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID**) live directly in the header
  alongside the dirty indicator, the **Library** drawer toggle, the **MIDI** popover toggle
  (with activity LED) and file/export actions. The transport bar adds a global **Active track**
  selector with direct M/S buttons, while **Strudel**, **RB-338**, **Tracker** and **SID** hide
  the global arrangement transport so their own editors fill the workspace (`Alt+1`–`Alt+8` switches
  modes, `Alt+L` toggles the library, `Esc` closes popovers/drawers).
```

with:

```markdown
- **Compact 2-bar header and transport.** Mode tabs (**Arrange**, **Sound design**,
  **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID**, **Speech**) live directly in
  the header alongside the dirty indicator, the **Library** drawer toggle, the **MIDI** popover toggle
  (with activity LED) and file/export actions. The transport bar adds a global **Active track**
  selector with direct M/S buttons, while **Strudel**, **RB-338**, **Tracker**, **SID** and **Speech**
  hide the global arrangement transport so their own editors fill the workspace (`Alt+1`–`Alt+9`
  switches modes, `Alt+L` toggles the library, `Esc` closes popovers/drawers).
```

b) After line 48 (`  behind an **Editor | Player** switch; see "SID Studio (Commodore 64)".`), insert:

```markdown
- **Retro Speech.** Three emulated speech chips of the early 1980s (TI-99/4A, Votrax SC-01A,
  SPO256-AL2) speak and sing English and German text: the **Speech** tab with presets, a syllable
  strip, a test keyboard and four demo songs, and speech tracks whose note clips sing their
  lyrics in Arrange; see "Retro Speech (speech chips)".
```

c) Directly before line 277 (`## Compose`), insert:

```markdown
## Retro Speech (speech chips)

The **Speech** mode (`Alt+9`) speaks and sings English and German text with emulations of three
speech chips from the early 1980s:
- **TI-99/4A (CD2501E)**: the LPC chip of the TI-99/4A Speech Synthesizer. Its phonemes come from
  AuraGo's own allophone table (`ti99-phones.json`), converted to chip frames in the browser;
- **Votrax SC-01A**: the phoneme chip with its 64-phoneme ROM;
- **SPO256-AL2**: General Instrument's allophone chip with its 64-allophone ROM.

The three cores are adapted from MAME (BSD-3-Clause) and compiled into one WebAssembly file,
`speech.wasm`, which a Worker runs. The SC-01A and AL2 ROMs ship with AuraGo; their notices are in
`ui/js/vendor/speech/roms/NOTICE.txt`, everything else is in `ui/js/vendor/speech/NOTICE.txt` and
`licences/THIRD_PARTY_NOTICES.md`. No GPL or LGPL code is compiled or shipped. Like the Tracker and
SID Studio, the tab hides the global arrangement transport. Speech, Arrange, Strudel, RB-338, Tracker
and SID Studio playback are mutually exclusive. If the engine cannot load, the tab shows a notice,
speech clips show that they could not be rendered, and the rest of Synth Studio keeps working.

**Text.** Text becomes phonemes and syllables on the main thread; the Worker only renders.
- English uses the CMU Pronouncing Dictionary (`cmudict.bin`, the first pronunciation of each word,
  loaded on first use) and the NRL letter-to-sound rules for unknown words.
- German uses letter-to-sound rules adapted from Epitran (`de-rules.json`), with one primary stress
  per word. Common loanwords (Computer, Maschine, Musik) are built in. Rare ones may be stressed on the first syllable,
  and English words in a German text are read by German rules; write those as inline phonemes.
- Digits are read as number words: 1984 becomes "nineteen eighty-four" or
  "neunzehnhundertvierundachtzig".
- A single capital letter, or a word of up to four capitals that is not in the dictionary, is
  spelled out.
- `-` inside a word forces a syllable break and is not spoken; `_` joins words into one sung unit;
  `~` is a melisma (the note continues the previous vowel); `[ ... ]` holds phonemes, for example
  `[HH AH0 L OW1]`. An unknown phoneme marks its group red, and the group is skipped.
- `.` `!` `?` and `,` shape the Speak melody and add pauses; they never take a note.

**The tab**, from top to bottom:
- the target line: "Free text", or "Editing: <track> · <clip>" when a speech clip is selected in
  Arrange. **New speech track** adds a speech track on the tab's chip with a 4-bar clip that holds the
  text and one quarter note per syllable (at most 16);
- chip cards for the three chips;
- the text with an English/German switch and **Presets**: greeting, countdown, alphabet, weather
  report, "Ich bin ein Computer", a German robot, numbers and goodbye;
- the syllable strip: click a word to edit its phonemes; saving writes an inline `[...]` group;
- knobs: speed, glide, vibrato depth, vibrato rate and clock (±12 semitones of chip clock);
- **Speak**, **Stop**, **Export WAV** (the spoken text as 44.1 kHz 16-bit mono) and the **Demo songs** menu (amended 2026-12-16: was one "Load demo song" button);
- a two-octave test keyboard; the computer keys map as in the Tracker and SID Studio, and each note
  sings the next syllable.

Space speaks or stops, and Esc stops. The footer hint reads "letter keys: sing" (the keys print the letters of your keyboard layout). Without a selected speech clip the tab edits its own free text
and voice, kept in this browser. With one selected, the text, the chip and the knobs edit the clip
and its track through the undo history.

**Speech tracks in Arrange.** The library lists **Retro Speech** with one entry per chip. A speech
track (`instrument: "speech"`) holds note clips; the track stores the chip and the knobs
(`track.speech`), each clip its text and language (`clip.speech`). Projects with a speech track use
format v5.
- Each new note start sings the next syllable. Notes that start together sing one syllable as a chord
  of up to four chip voices. When the syllables run out, they start again from the first.
- Above the piano roll, the clip bar holds the text field, the language switch, the render state and
  **Open in Speech tab**.
- Clips render in the background and play from a cache that all windows share. WAV and stems exports
  wait until every speech clip has rendered. A clip without notes stays silent, and a clip longer
  than 180 seconds is not rendered.
- Speed changes TI-99 phoneme lengths, vowel holds and pauses. SC-01A and AL2 consonants keep their
  ROM length; only the clock knob changes them.
- Live notes on a speech track (computer keyboard or MIDI) sing that track's words, one syllable per note:
  the clip of the open tab if it is on that track, else the selected clip of that track, else the clip under
  the playhead, else its first clip with text; the tab's free text only when the track has none. The
  syllable cursor resets after two seconds without notes.
- MIDI export writes speech tracks with General MIDI program 54 ("Synth Voice").

**Demo songs.** The **Demo songs** menu of the Speech tab lists four songs. A click loads the song,
switches to Arrange and starts it. With unsaved work, Synth Studio asks first.
- Silicon Heart (synth-pop, 112 BPM, English)
- Nachtstrom (electro, German lyrics)
- Lullaby for a Lost Satellite (ballad, English)
- Three Chip Choir (a cappella, English)

Each song has speech tracks for the chips. The header **Demo** button still loads "Neon Sketch".

Maintenance:
- `node scripts/build-speech-vendor.mjs --check` verifies `speech.wasm` and its manifest; `--verify`
  rebuilds the engine with emsdk and compares.
- `node scripts/build-speech-content.mjs --check` verifies the ROMs, `cmudict.bin` and
  `de-rules.json` offline. Downloads are pinned by SHA-256 in `tools/speech-content/sources.json`;
  `AURAGO_SPEECH_CACHE` sets the download cache.
- `node scripts/build-speech-ti99.mjs --check` re-derives the TI-99 golden frames.
- `npm run test:synth-studio` runs the Node tests (`test-synth-studio-speech.mjs` among them), and
  `TestDesktopSynthStudioBrowser` covers the tab and the demo in a real browser.

```

d) Line 325: replace `The transport stays visible above a mode bar with five modes, drawn as tabs with an LED bar under the selected` with `The transport stays visible above a mode bar with nine modes, drawn as tabs with an LED bar under the selected`. Then, after line 335 (`- **Mixer** - the master strip with the effect inserts.`), insert:

```markdown
- **RB-338** - the dual-303/808/909 rack.
- **Tracker** - the ProTracker MOD editor and module player (see "Tracker (Amiga modules)").
- **SID** - the GoatTracker 2 editor and SID player (see "SID Studio (Commodore 64)").
- **Speech** - the Retro Speech tab (see "Retro Speech (speech chips)").
```

e) After line 553 (`Draft recovery and conditional writes continue to apply.`), insert an empty line and then:

```markdown
Rendered RB-338, Tracker and SID clips use format v4. Adding a Retro Speech track raises the project
to format v5, which adds the speech track and clip fields; v1 to v4 files still open unchanged.
```

f) Replace lines 558–559:

```markdown
their draft. WAV and stems exports wait until every RB-338, Tracker and SID clip of
the arrangement has rendered.
```

with:

```markdown
their draft. WAV and stems exports wait until every RB-338, Tracker, SID and Retro Speech
clip of the arrangement has rendered.
```

**`documentation/manuals/en/36-synth-studio.md`**

g) Line 13: replace `2. [The Eight Workspace Modes](#the-eight-workspace-modes)` with `2. [The Nine Workspace Modes](#the-nine-workspace-modes)`.

h) Replace lines 19–23:

```markdown
8. [SID Studio](#sid-studio)
9. [Musical Tools](#musical-tools)
10. [MIDI Keyboard and Files](#midi-keyboard-and-files)
11. [Saving and Exporting](#saving-and-exporting)
12. [When No Sound Comes Out](#when-no-sound-comes-out)
```

with:

```markdown
8. [SID Studio](#sid-studio)
9. [Retro Speech](#retro-speech)
10. [Musical Tools](#musical-tools)
11. [MIDI Keyboard and Files](#midi-keyboard-and-files)
12. [Saving and Exporting](#saving-and-exporting)
13. [When No Sound Comes Out](#when-no-sound-comes-out)
```

i) Line 32: replace `(**Arrange**, **Sound design**, **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID**, switchable via `Alt+1`–`Alt+8`), the` with `(**Arrange**, **Sound design**, **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID**, **Speech**, switchable via `Alt+1`–`Alt+9`), the`.

j) Line 35: replace `toggles, undo/redo, analyser and **Master**. **Strudel**, **RB-338**, **Tracker** and **SID** hide the global arrangement transport so their` with `toggles, undo/redo, analyser and **Master**. **Strudel**, **RB-338**, **Tracker**, **SID** and **Speech** hide the global arrangement transport so their`.

k) Line 39: replace `A project uses 4/4 and a constant 40–240 BPM tempo with up to sixteen tracks (including percussion or rendered RB-338, Tracker or SID clips).` with `A project uses 4/4 and a constant 40–240 BPM tempo with up to sixteen tracks (including percussion, rendered RB-338, Tracker or SID clips, and Retro Speech tracks).`.

l) Replace lines 41–42:

```markdown
Retro templates are sixteen-bar compositions that start paused. Hiding the browser tab pauses playback; minimizing only the
Desktop window keeps it running.
```

with:

```markdown
Retro templates are sixteen-bar compositions that start paused. Hiding the browser tab pauses playback; minimizing only the
Desktop window keeps it running. The **Demo songs** menu of the Speech tab loads one of four songs (see
[Retro Speech](#retro-speech)).
```

m) Line 44: replace `## The Eight Workspace Modes` with `## The Nine Workspace Modes`. Line 46: replace `Switch between eight focused, viewport-locked workbenches from the header mode bar:` with `Switch between nine focused, viewport-locked workbenches from the header mode bar:`.

n) After line 57 (the `| **SID** |` row), insert:

```markdown
| **Speech** | Retro Speech: three emulated speech chips (TI-99/4A, Votrax SC-01A, SPO256-AL2) speak and sing English and German text, with presets, a syllable strip, a test keyboard and four demo songs; see [Retro Speech](#retro-speech). |
```

o) Directly before line 273 (`## Musical Tools`), insert:

```markdown
## Retro Speech

The **Speech** mode (`Alt+9`) speaks and sings text with emulations of three speech chips from the early 1980s: the
speech synthesizer of the **TI-99/4A** (CD2501E), the **Votrax SC-01A** and the **SPO256-AL2**. The chip cores come
from MAME and run as WebAssembly in your browser; the Votrax and AL2 ROMs ship with AuraGo. Like the Tracker and SID
Studio, the tab hides the global arrangement transport, and starting it stops playback in the other modes. If the
engine cannot load, the tab shows a notice and the rest of Synth Studio keeps working.

**The tab, from top to bottom:**
- The target line reads **Free text**, or "Editing: <track> · <clip>" when a speech clip is selected in Arrange.
  **New speech track** adds a speech track with a four-bar clip that holds the current text and one note per syllable.
- The chip cards choose the chip.
- The text box has an English/German switch and **Presets**: a greeting, a countdown, the alphabet, a weather report,
  "Ich bin ein Computer", a German robot, numbers and a goodbye.
- The **Syllables** strip shows how the text is split. Click a word to edit its phonemes; they are then written into
  the text in square brackets.
- Knobs: speed, glide, vibrato depth, vibrato rate and clock. The clock knob shifts the chip clock by up to 12
  semitones, which changes pitch and pace together, as on the real chip.
- **Speak**, **Stop**, **Export WAV** (the spoken text as a 44.1 kHz 16-bit mono file) and the **Demo songs** menu.
- The **Test keyboard** sings the text one syllable per note. The computer keys work as in the Tracker and SID Studio,
  and a MIDI keyboard works too.

Space speaks or stops, and `Esc` stops. While a speech clip is selected, the text, the chip and the knobs edit that
clip and its track, and you can undo every change.

**Writing text.**
- English words come from the CMU Pronouncing Dictionary; words it does not know follow letter-to-sound rules. German
  has rules of its own.
- Digits are read as words: 1984 becomes "nineteen eighty-four" in English and "neunzehnhundertvierundachtzig" in
  German.
- A hyphen inside a word sets a syllable break and is not spoken: `com-pu-ter`.
- An underscore joins words into one sung unit, and `~` holds the previous vowel on a new note (a melisma).
- Phonemes in square brackets replace a word, for example `[HH AH0 L OW1]`. An unknown phoneme turns the word red, and
  the word is skipped.
- `.` `!` `?` and `,` shape the speaking melody and add pauses; they do not use notes.

**Singing in Arrange.** Add a speech track from the library (**Retro Speech**, one entry per chip) and write notes into
its clip. Type the lyrics into the text field above the piano roll and choose the language. Each note start sings the
next syllable; notes that start together sing one syllable as a chord of up to four voices, and when the syllables run
out they start again from the first. The clip renders in the background and then plays like any other clip; WAV and
stem export include it. **Open in Speech tab** opens the clip in the tab. A clip without notes stays silent, and a
clip longer than 180 seconds is not rendered.

**The demo songs.** The **Demo songs** menu lists four songs: Silicon Heart (synth-pop, English), Nachtstrom
(electro, German), Lullaby for a Lost Satellite (ballad, English) and Three Chip Choir (a cappella, English). A click
loads the song, switches to Arrange and starts it. With unsaved work, Synth Studio asks first. The **demo** button in
the header still loads "Neon Sketch".

```

p) Line 330: replace `in the regular picker, so the original file stays protected.` with `in the regular picker, so the original file stays protected. Rendered RB-338, Tracker and SID clips use format v4, and a Retro Speech track raises the project to format v5; older files still open unchanged.`.

q) After line 367 (`| Send to Arrange refuses a SID file | A SID clip stores the file, which must be a PSID or RSID file of at most 128 KiB. |`), insert:

```markdown
| The Speech tab shows an engine notice | The speech engine (`speech.wasm`) could not be loaded. Reload the page; the rest of Synth Studio keeps working. |
| A speech clip stays silent | The clip needs notes: each note start sings one syllable. A clip longer than 180 seconds is not rendered, and its state says so. |
| A chip card shows the chip as unavailable | Its ROM could not be loaded. Reload the page; the other chips keep working. |
| A word sounds wrong | Write it with syllable breaks (`com-pu-ter`) or as phonemes in square brackets, for example `[K AH0 M P Y UW1 T ER0]`. Click the word in the syllable strip to edit its phonemes. |
| English words sound odd | The English dictionary could not be loaded, so letter-to-sound rules read every word. Reload the page. |
```

**`documentation/manuals/de/36-synth-studio.md`**

r) Line 12: replace `2. [Die acht Arbeitsmodi](#die-acht-arbeitsmodi)` with `2. [Die neun Arbeitsmodi](#die-neun-arbeitsmodi)`.

s) Replace lines 18–22:

```markdown
8. [SID Studio](#sid-studio)
9. [Musikalische Werkzeuge](#musikalische-werkzeuge)
10. [MIDI-Tastatur und Dateien](#midi-tastatur-und-dateien)
11. [Speichern und Exportieren](#speichern-und-exportieren)
12. [Wenn kein Ton kommt](#wenn-kein-ton-kommt)
```

with:

```markdown
8. [SID Studio](#sid-studio)
9. [Retro Speech](#retro-speech)
10. [Musikalische Werkzeuge](#musikalische-werkzeuge)
11. [MIDI-Tastatur und Dateien](#midi-tastatur-und-dateien)
12. [Speichern und Exportieren](#speichern-und-exportieren)
13. [Wenn kein Ton kommt](#wenn-kein-ton-kommt)
```

t) Line 31: replace `(**Arrangieren**, **Sound-Design**, **Spielen**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID**; per `Alt+1` bis `Alt+8` erreichbar),` with `(**Arrangieren**, **Sound-Design**, **Spielen**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID**, **Sprache**; per `Alt+1` bis `Alt+9` erreichbar),`.

u) Line 35: replace `**Strudel**, **RB-338**, **Tracker** und **SID** blendet die globale Transportleiste sich automatisch aus, damit die Editoren den vollen Platz` with `**Strudel**, **RB-338**, **Tracker**, **SID** und **Sprache** blendet die globale Transportleiste sich automatisch aus, damit die Editoren den vollen Platz`.

v) Line 40: replace `Spuren plus Drum- oder gerenderten RB-338-, Tracker- oder SID-Audio-Clips). Die Schaltfläche **Demosong** lädt „Neon Sketch“, einen` with `Spuren plus Drum- oder gerenderten RB-338-, Tracker- oder SID-Audio-Clips; Retro-Speech-Spuren zählen zu den melodischen). Die Schaltfläche **Demosong** lädt „Neon Sketch“, einen`.

w) Replace lines 42–43:

```markdown
pausiert starten. Ein verborgenes Browser-Tab pausiert die Wiedergabe; wenn du nur das Desktop-Fenster minimierst, läuft sie
weiter.
```

with:

```markdown
pausiert starten. Ein verborgenes Browser-Tab pausiert die Wiedergabe; wenn du nur das Desktop-Fenster minimierst, läuft sie
weiter. Das Menü **Demo-Songs** im Tab **Sprache** lädt einen von vier Songs (siehe [Retro Speech](#retro-speech)).
```

x) Line 45: replace `## Die acht Arbeitsmodi` with `## Die neun Arbeitsmodi`. Line 47: replace `Über die Modus-Tabs im Kopf wechselst du ohne langes Scrollen zwischen den acht fokussierten Arbeitsbereichen:` with `Über die Modus-Tabs im Kopf wechselst du ohne langes Scrollen zwischen den neun fokussierten Arbeitsbereichen:`.

y) After line 58 (the `| **SID** |` row), insert:

```markdown
| **Sprache** | Retro Speech: drei emulierte Sprachchips (TI-99/4A, Votrax SC-01A, SPO256-AL2) sprechen und singen deutschen und englischen Text, mit Vorlagen, Silbenleiste, Testtastatur und vier Demosongs; siehe [Retro Speech](#retro-speech). |
```

z) Directly before line 278 (`## Musikalische Werkzeuge`), insert:

```markdown
## Retro Speech

Der Modus **Sprache** (`Alt+9`) spricht und singt Text mit Emulationen dreier Sprachchips aus den frühen 1980er-Jahren:
dem Sprachsynthesizer des **TI-99/4A** (CD2501E), dem **Votrax SC-01A** und dem **SPO256-AL2**. Die Chip-Kerne stammen
aus MAME und laufen als WebAssembly in deinem Browser; die ROMs von Votrax und AL2 liefert AuraGo mit. Wie der Tracker
und SID Studio blendet der Tab die globale Transportleiste aus, und sein Start stoppt die Wiedergabe in den anderen
Modi. Lässt sich die Engine nicht laden, zeigt der Tab einen Hinweis, und der Rest von Synth Studio arbeitet weiter.

**Der Tab, von oben nach unten:**
- Die Zielzeile zeigt **Freier Text** oder „Bearbeite: <Spur> · <Clip>“, wenn in Arrange ein Sprach-Clip gewählt ist.
  **Neue Sprachspur** legt eine Sprachspur mit einem viertaktigen Clip an, der den aktuellen Text und eine Note je
  Silbe enthält.
- Die Chip-Karten wählen den Chip.
- Das Textfeld hat einen Umschalter Englisch/Deutsch und **Vorlagen**: eine Begrüßung, einen Countdown, das Alphabet,
  einen Wetterbericht, „Ich bin ein Computer“, einen deutschen Roboter, Zahlen und einen Abschied.
- Die Leiste **Silben** zeigt, wie der Text zerlegt wird. Klicke ein Wort an, um seine Phoneme zu bearbeiten; sie
  stehen danach in eckigen Klammern im Text.
- Regler: Tempo, Gleiten, Vibrato-Tiefe, Vibrato-Rate und Takt. Der Takt-Regler verschiebt den Chiptakt um bis zu 12
  Halbtöne und ändert Tonhöhe und Sprechtempo gemeinsam, wie beim echten Chip.
- **Sprechen**, **Stopp**, **WAV exportieren** (der gesprochene Text als Mono-WAV mit 44,1 kHz und 16 Bit) und
  das Menü **Demo-Songs**.
- Die Fußzeile zeigt „Buchstabentasten: singen“.
- Die **Testtastatur** singt den Text Silbe für Silbe. Die Computertastatur arbeitet wie im Tracker und in SID Studio,
  eine MIDI-Tastatur ebenso.

Die Leertaste spricht oder stoppt, `Esc` stoppt. Ist ein Sprach-Clip gewählt, bearbeiten Text, Chip und Regler diesen
Clip und seine Spur, und jede Änderung lässt sich rückgängig machen.

**Text schreiben.**
- Englische Wörter kommen aus dem CMU Pronouncing Dictionary; unbekannte Wörter folgen Ausspracheregeln. Deutsch hat
  eigene Regeln.
- Ziffern werden als Wörter gelesen: 1984 wird auf Deutsch zu „neunzehnhundertvierundachtzig“ und auf Englisch zu
  „nineteen eighty-four“.
- Ein Bindestrich im Wort setzt eine Silbengrenze und wird nicht gesprochen: `Ro-bo-ter`.
- Ein Unterstrich verbindet Wörter zu einer gesungenen Einheit, und `~` hält den vorigen Vokal auf einer neuen Note
  (Melisma).
- Phoneme in eckigen Klammern ersetzen ein Wort, zum Beispiel `[HH AH0 L OW1]`. Ein unbekanntes Phonem färbt das Wort
  rot, und es wird übersprungen.
- `.` `!` `?` und `,` formen die Sprechmelodie und setzen Pausen; sie brauchen keine Noten.
- Häufige Fremdwörter wie „Computer“ oder „Maschine“ werden richtig betont. Seltenere landen oft auf der ersten Silbe,
  und englische Wörter in einem deutschen Text werden nach deutschen Regeln gelesen. Schreibe solche Wörter bei Bedarf in
  Phonemen.

**Singen in Arrange.** Füge aus der Bibliothek eine Sprachspur hinzu (**Retro Speech**, ein Eintrag je Chip) und
schreibe Noten in ihren Clip. Tippe den Liedtext in das Textfeld über dem Piano-Roll und wähle die Sprache. Jeder
Notenanfang singt die nächste Silbe; Noten, die gemeinsam beginnen, singen eine Silbe als Akkord mit bis zu vier
Stimmen, und gehen die Silben aus, beginnt es wieder bei der ersten. Der Clip wird im Hintergrund berechnet und spielt
dann wie jeder andere Clip; WAV- und Spur-Export enthalten ihn. **Im Sprach-Tab öffnen** öffnet den Clip im Tab. Ein
Clip ohne Noten bleibt stumm, und ein Clip über 180 Sekunden wird nicht berechnet.

**Die Demosongs.** Das Menü **Demo-Songs** im Sprach-Tab enthält vier Songs: Silicon Heart (Synth-Pop, Englisch),
Nachtstrom (Electro, Deutsch), Lullaby for a Lost Satellite (Ballade, Englisch) und Three Chip Choir (a cappella,
Englisch). Ein Klick lädt den Song, wechselt zu Arrange und startet ihn. Bei ungespeicherter Arbeit fragt Synth Studio
zuerst nach. Die Schaltfläche **Demosong** im Kopf lädt weiterhin „Neon Sketch“.

```

aa) Line 334: replace `Dateinamen, so bleibt die Originaldatei geschützt.` with `Dateinamen, so bleibt die Originaldatei geschützt. Gerenderte RB-338-, Tracker- und SID-Clips nutzen Format v4, und eine Retro-Speech-Spur hebt das Projekt auf Format v5; ältere Dateien öffnen weiterhin unverändert.`.

bb) After line 371 (`| „An Arrange senden“ lehnt eine SID-Datei ab | Ein SID-Clip speichert die Datei; sie muss eine PSID- oder RSID-Datei von höchstens 128 KiB sein. |`), insert:

```markdown
| Der Tab Sprache zeigt einen Engine-Hinweis | Die Sprach-Engine (`speech.wasm`) konnte nicht geladen werden. Lade die Seite neu; der Rest von Synth Studio arbeitet weiter. |
| Ein Sprach-Clip bleibt stumm | Der Clip braucht Noten: Jeder Notenanfang singt eine Silbe. Ein Clip über 180 Sekunden wird nicht berechnet; sein Status zeigt das an. |
| Eine Chip-Karte meldet den Chip als nicht verfügbar | Sein ROM konnte nicht geladen werden. Lade die Seite neu; die anderen Chips arbeiten weiter. |
| Ein Wort klingt falsch | Schreibe es mit Silbengrenzen (`Ro-bo-ter`) oder in Phonemen in eckigen Klammern, zum Beispiel `[K AH0 M P Y UW1 T RX0]`. Klicke das Wort in der Silbenleiste an, um seine Phoneme zu bearbeiten. |
| Englische Wörter klingen seltsam | Das englische Wörterbuch konnte nicht geladen werden; dann lesen Ausspracheregeln jedes Wort. Lade die Seite neu. |
```

**`ui/js/desktop/apps/AGENTS.md`**

cc) After line 993 (corrected 2026-12-16; the quoted text is what counts) (``- Verify `npm run test:synth-studio`, `node scripts/build-sid-vendor.mjs --check`, `node scripts/build-sid-demos.mjs --check` and `TestDesktopSynthStudioBrowser`.``), insert an empty line and then:

```markdown
- Retro Speech (`speech`, Alt+9). Contracts live in `plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`.
- Files: `synth-studio-speech-abi.js` (rs_* ABI for every realm); `-worker.js` (render Worker, fetched by URL, never bundled); `-lexicon.js` (CMUdict, NRL rules, German rule engine) and `-text.js` (tokens, numbers, syllables, `parse`); `-chips.js` (phone mapping, measured durations, leads, gains); `-ti99.js` (formants to CD2501E frames); `-pitch.js` and `-score.js` (notes and syllables to chip event timelines, the Speak contour); `-host.js` (assets, two Workers, `clips` cache, `live()`, `speak()`, `encodeWavMono`). Text and score run on the main thread; the Workers only render.
- One `speech.wasm` holds the three MAME cores (BSD-3-Clause). No GPL or LGPL code: MAME `speechsyn.cpp`, eSpeak-NG and GmEsoft code stay out; only the AL2 ROM bytes come from GmEsoft's array.
- The bundle `synth-studio-speech.bundle.js` concatenates `-voice.js`, `-strip.js`, `-keys.js`, `-songs.js`, the four `speech-songs/*.js` files, `-demos.js` (the "Demo songs" menu) and the panel `synth-studio-speech.js` last (amended 2026-12-16: there is no `-demo.js`; plan 6 adds no part). `PRESETS` lives in the panel.
- Speech tracks are `instrument:'speech'` with `track.speech` (`chip, speed, glide, vibratoDepth, vibratoRate, clock`) and note clips with an optional `clip.speech` (`text`, `lang`), project format v5 (`SPEECH_CHIPS`, `SPEECH_DEFAULTS`, `SPEECH_TEXT_MAX`, `isSpeechTrack` in `synth-studio-model.js`). The audio engine plays them through `speechBuffer(track, clip, {tempo, ppq})`.
- `clips` in `-host.js` follows the SID cache (owner per window, `KEEP_UNUSED = 4`, failed entries retried, exports wait), keyed by `clipKey(track, clip, timing)`, the canonical JSON of the render inputs. It has no `put` and no `guardClose`.
- `ui/js/vendor/speech/` is generated (`build-speech-vendor.mjs`, `build-speech-content.mjs`, `build-speech-ti99.mjs`); never edit it by hand.
- Classes are `ss-rs-*` and data attributes `data-rs-*`, with one CSS section per plan in `desktop-app-synth-studio-speech.css`; strings are `synthStudio.rs_*` plus `mode_speech` and `shortcuts_speech`.
- Verify `npm run test:synth-studio`, `node scripts/build-speech-vendor.mjs --check`, `node scripts/build-speech-content.mjs --check`, `node scripts/build-speech-ti99.mjs --check` and `TestDesktopSynthStudioBrowser`.
```

dd) Line 1048 (corrected 2026-12-16; the old text had `tracker` and `sid` already): replace ``  `performance`, `mix`, `strudel`, `rb338`, `tracker`, `sid`), Perform sub-tabs (`stage` | `compose`,`` with ``  `performance`, `mix`, `strudel`, `rb338`, `tracker`, `sid`, `speech`), Perform sub-tabs (`stage` | `compose`,``.

**`scripts/AGENTS.md`**

ee) After line 241 (corrected 2026-12-16; the quoted text is what counts) (``- Tests live in `test-synth-studio-sid.mjs`, one `p<plan>` section per plan, and run with `npm run test:synth-studio`.``), insert:

```markdown
- Synth Studio Retro Speech:
- `build-speech-vendor.mjs` owns `speech.wasm` and `manifest.json` in `ui/js/vendor/speech/` (the three adapted MAME cores in `tools/speech-wasm/`, emsdk 7.0.1): `--check` is fast, `--verify` rebuilds and compares. It is the only script that runs emcc for speech.
- `build-speech-content.mjs` owns the pinned downloads in `tools/speech-content/sources.json`: the SC-01A and AL2 ROMs, `cmudict.bin` (CMUD v1) and `de-rules.json`. `--check` is offline, `--pin` records new hashes, and `AURAGO_SPEECH_CACHE` sets the download cache.
- `build-speech-ti99.mjs` validates `ti99-phones.json` and re-derives `ti99-golden.json` (`--check`); `--audition` renders test words for listening.
- Tests live in `test-synth-studio-speech.mjs`, one `p<plan>` section per plan (`p6Acceptance` holds the presets check and the `rs_*` i18n audit; amended 2026-12-16: no demo render check), and run with `npm run test:synth-studio`.
```

- [ ] **Step 4: Run it and see it pass** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path documentation/synth-studio.md,documentation/manuals/en/36-synth-studio.md,documentation/manuals/de/36-synth-studio.md -Pattern 'Alt\+1`.`Alt\+8|bis `Alt\+8`|Eight Workspace|acht Arbeitsmodi|eight-workspace-modes|die-acht-arbeitsmodi|five modes'`
Expected: no output.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; (Select-String -Path documentation/synth-studio.md,documentation/manuals/en/36-synth-studio.md,documentation/manuals/de/36-synth-studio.md -Pattern '^## Retro Speech').Count`
Expected: `3`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./internal/audit/ -run '(?i)^(TestStorymakerAndDesktopAppsAreDocumented|TestDocumentationLinksResolve|TestManualHubChapterCountMatchesTheFiles|TestNewManualChaptersAreIndexed)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'`
Expected: four `--- PASS` lines and `ok`.

- [ ] **Step 5: GitNexus + commit** (controller; docs-agent has no shell)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- documentation/synth-studio.md documentation/manuals/en/36-synth-studio.md documentation/manuals/de/36-synth-studio.md ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md`
If git refuses one of the two AGENTS.md paths as ignored, repeat the add for that path only with `git add -f -- <that path>`. Both are tracked (Step 1).
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only`
Expected: exactly the five files.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: documentation only. A partial result is expected.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "docs(speech): Retro Speech guide, manual chapter (en/de) and AGENTS entries" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H --fixed-strings --grep "docs(speech): Retro Speech guide, manual chapter (en/de) and AGENTS entries"; $sha; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE`
Expected: a SHA, then `0`.

---

### Task 7: i18n audit of the `rs_*` strings in 16 languages

**Files:**
- Modify: `scripts/test-synth-studio-speech.mjs` (section `p6Acceptance`)
- Modify (only if the audit reports a problem): `ui/lang/desktop/*.json`
- Test: `scripts/test-synth-studio-speech.mjs`

The audit is modelled on SID plan 6 Task 9 (plan 0, section 4l). It covers every `rs_*` key that `synth-studio.js`, `synth-studio-editor.js` and all `synth-studio-speech*.js` files use. It also covers the keys built at run time: `'rs_chip_' + chip` for the three chips and `'rs_preset_' + id` for the eight presets (`greeting` from plan 5 and the seven of this plan). The checks:
- the key exists and is not empty in all 16 languages;
- placeholders survive;
- a non-English value is not a copy of the English one. Exceptions: `rs_chip_ti99`, `rs_chip_sc01`, `rs_chip_al2` and `rs_preset_computer_de` (amended 2026-12-16: `rs_demo_name` is dropped). As in SID, only English values with two or more words of three or more letters are checked;
- no `synthStudio.*` value still names Alt+1–8.

The 12 wasm export names (`SynthStudioSpeechAbi.EXPORT_NAMES`, 4b) also start with `rs_` and are excluded.

- [ ] **Step 1: Write the test** (maker-agent)

Insert directly above `async function p6Acceptance() {`:

```js
// Plan 0 section 4l: values that may equal the English text (chip names, the German preset title, the song title).
const P6_SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_preset_computer_de']);

// Plan 6 i18n audit: every rs_* key the speech UI code and synth-studio.js use exists in all 16 languages,
// keeps its placeholders and is translated; no synthStudio string still names Alt+1-8 (plan 5 made it 1-9).
async function p6I18nAudit() {
  const files = ['synth-studio.js', 'synth-studio-editor.js',
    ...p6fs.readdirSync(p6path.join(P6_ROOT, P6_APPS)).filter((f) => /^synth-studio-speech(-[a-z0-9]+)?\.js$/.test(f))]
    .map((f) => P6_APPS + f);
  const { realm } = await p6Speech();
  const notKeys = new Set(realm.SynthStudioSpeechAbi.EXPORT_NAMES);
  p6assert.equal(notKeys.size, 12, 'the 12 rs_* wasm export names are excluded');
  const used = new Set();
  for (const f of files) {
    for (const m of p6Text(f).matchAll(/['"`](rs_[a-z0-9_]*[a-z0-9])['"`]/g)) if (!notKeys.has(m[1])) used.add(m[1]);
  }
  for (const chip of realm.SynthStudioSpeechChips.IDS) used.add('rs_chip_' + chip);
  for (const id of P6_PRESET_IDS) used.add('rs_preset_' + id.replace(/-/g, '_'));
  for (const k of P6_KEYS) p6assert.ok(used.has(k), 'the code uses ' + k);
  const tables = Object.fromEntries(P6_LANGS.map((l) => [l, JSON.parse(p6Text('ui/lang/desktop/' + l + '.json'))]));
  const en = tables.en;
  const words = (s) => (s.match(/[A-Za-z]{3,}/g) || []).length;
  const problems = [];
  for (const k of [...used].sort()) {
    const name = 'synthStudio.' + k;
    if (typeof en[name] !== 'string' || !en[name].trim()) { problems.push('en misses ' + name); continue; }
    const ph = en[name].match(/\{[a-z]+\}/g) || [];
    for (const l of P6_LANGS) {
      const v = tables[l][name];
      if (typeof v !== 'string' || !v.trim()) { problems.push(l + ' misses ' + name); continue; }
      for (const p of ph) if (!v.includes(p)) problems.push(l + ' ' + name + ' lost ' + p);
      if (l !== 'en' && v === en[name] && words(en[name]) >= 2 && !P6_SAME_OK.has(k)) problems.push(l + ' copies the English text of ' + name);
    }
  }
  const alt8 = new RegExp('Alt\\s*\\+\\s*1\\s*[' + String.fromCodePoint(0x2013) + '-]\\s*8(?![0-9])');
  for (const l of P6_LANGS) {
    for (const [k, v] of Object.entries(tables[l])) {
      if (k.startsWith('synthStudio.') && typeof v === 'string' && alt8.test(v)) problems.push(l + ' ' + k + ' still names Alt+1-8');
    }
  }
  p6assert.deepEqual(problems, [], 'Retro Speech i18n audit (' + used.size + ' keys)');
  console.log('p6 i18n audit: ' + used.size + ' rs_* keys in 16 languages');
}
```

Replace the whole `async function p6Acceptance() { … }` with:

```js
async function p6Acceptance() {
  p6Keys();
  await p6Presets();
  await p6I18nAudit();
}
```

- [ ] **Step 2: Run it** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`
Expected: `p6 i18n audit: <n> rs_* keys in 16 languages`, with n = 54 (amended 2026-12-16: the 47 `synthStudio.rs_*` keys present in `en.json` on 2026-12-16 plus the 7 presets of this plan), then `synth-studio-speech: all checks passed`.

If the audit fails, `deepEqual` prints every problem. There are three kinds:
- `<lang> misses <key>`;
- `<lang> <key> lost {x}`;
- `<lang> copies the English text of <key>`, or `still names Alt+1-8`.

Go to Step 3 only in that case.

- [ ] **Step 3: Fix only what the audit reports** (maker-agent; skip if Step 2 passed)

- Check the 16 files: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/lang/desktop; $LASTEXITCODE`. Expected: `0`. If dirty, follow the dirty-file branch of Task 1 Step 5 when staging.
- Write `C:\disposable\speech\p6\i18n-fix.json` in the shape of `i18n.json`:
  - one object per language;
  - each object holds exactly the reported keys, without the `synthStudio.` prefix;
  - the `en` object holds the current English values from `ui/lang/desktop/en.json`, with `Alt+1–8` changed to `Alt+1–9` where reported;
  - the other 15 objects hold real translations.
- If a reported copy is the normal term in that language, for example a product name, do not force a translation. Add the key to `P6_SAME_OK` with a one-line comment, and to `SAME_OK` in the merge script.
- Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p6\merge-i18n.mjs C:\Users\Andi\Documents\repo\AuraGo C:\disposable\speech\p6\i18n-fix.json`
- Expected: 16 lines `<lang>: <n> keys`.

- [ ] **Step 4: Run it and see it pass** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; node scripts/test-synth-studio-registration.mjs`
Expected: `synth-studio-speech: all checks passed`, then the registration test exits 0.

- [ ] **Step 5: GitNexus + commit** (maker-agent)

Run (without fixes): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- scripts/test-synth-studio-speech.mjs`
Run (with fixes): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- scripts/test-synth-studio-speech.mjs ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only`
Expected: the test file, plus the language files when fixed.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the staged files. A partial result is expected.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "test(speech): i18n audit of the Retro Speech strings in 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H --fixed-strings --grep "test(speech): i18n audit of the Retro Speech strings in 16 languages"; $sha; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE`
Expected: a SHA, then `0`.

---

### Task 8: Acceptance (plan 0 section 8)

**Files:** none in the repository. This task only verifies and has no commit. The only file it writes is the scratch script `C:\disposable\speech\p6\render-phrases.mjs`, plus outputs under `C:\disposable\speech\acceptance\`. If a check fails, stop and report the failing command and its output. Do not patch anything in this task.

- [ ] **Step 1: One combined review** (reader-agent, before the checks)

reader-agent reviews all plan 6 commits once, against plan 0 and this plan. reader-agent has no Bash, so the controller lists the commits and passes the output in the prompt. The controller runs: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git log --oneline --grep "(speech)" -12`. Findings go to the controller. Fixes, if any, are one maker-agent commit with the same commit protocol. There is no re-review loop (lean workflow).

- [ ] **Step 2: Node suites, registration, bundles (items 1, 5, 8, 9, 11)** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; node scripts/test-synth-studio-registration.mjs; npm run build:ui; npm run check:ui; git status --porcelain -- ui/js/desktop/bundles/synth-studio-speech.bundle.js`

Expected:
- exit code 0 for `test:synth-studio` and the registration test;
- the output includes every Synth Studio suite's success line, and ends with `synth-studio-speech: all checks passed`;
- item 8: the `p1Engine` and `p3Score` sections ran green inside that suite. They measure A3 at 220 Hz ±3% per chip, native pitch, the al2 syllable length under the override, D4 onset ±5 ms and D6 ±3 dB;
- item 9: no Node render line for the demo songs (amended 2026-12-16: the controller decided on no Node render check; the songs were checked in Chrome: every speech clip ready, playback without errors);
- item 11: the `p6 i18n audit:` line is printed (the audit passed, with no Alt+1–8 left);
- item 5: `build:ui` and `check:ui` exit 0, and `git status` prints nothing for the speech bundle. If `check:ui` fails only on a bundle that is not the speech bundle, note it and go on.

Record the `p6 i18n audit:` line in the report.

- [ ] **Step 3: Engine, content and TI-99 checks (items 2, 3, 4)** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-vendor.mjs --check; node scripts/build-speech-content.mjs --check; node scripts/build-speech-ti99.mjs --check`
Expected: exit code 0 and the success line of each script (plans 1–3).

Run (item 2, long; needs emsdk 7.0.1 as plan 1 set it up, see `tools/speech-wasm/emsdk-version.txt`): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-vendor.mjs --verify`
Expected: exit code 0 and plan 1's `--verify` success line.

Run (item 3, full content run from an empty cache; needs network):
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; $cache = 'C:\disposable\speech\acceptance\cache'; if (Test-Path $cache) { Remove-Item -Recurse -Force $cache }; New-Item -ItemType Directory -Path $cache | Out-Null; $env:AURAGO_SPEECH_CACHE = $cache; node scripts/build-speech-content.mjs; git status --porcelain -- ui/js/vendor/speech tools/speech-content`
Expected:
- exit code 0;
- `git status` prints nothing, which means byte-identical ROMs, `de-rules.json` and `cmudict.bin`;
- or it prints only ` M ui/js/vendor/speech/cmudict.bin`, because plan 0 promises only the payload SHA-256 for that file. In that case:
  - `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs --check` must still pass (the payload hash);
  - then undo this run's own change with `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git restore -- ui/js/vendor/speech/cmudict.bin`.
- Any other changed path fails item 3: stop and report.

- [ ] **Step 4: Sizes (item 10) and licences (item 12)** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; (Get-Item ui/js/vendor/speech/speech.wasm).Length; (Get-Item ui/js/vendor/speech/cmudict.bin).Length`
Expected:
- the first number is below `256000` (250 KiB, plan 1's gate; report the exact value);
- the second is at most `1048576` (1 MiB).

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Test-Path ui/js/vendor/speech/NOTICE.txt; Test-Path ui/js/vendor/speech/roms/NOTICE.txt; (Select-String -Path licences/THIRD_PARTY_NOTICES.md -Pattern '^## Synth Studio Retro Speech . (speech chip engines \(MAME cores\)|ROMs|text data \(CMUdict, Epitran, NRL rules\))$').Count`
Expected: `True`, `True`, `3`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git ls-files -- tools/speech-wasm | Select-String -Pattern '(?i)gmesoft|sp0256_al2\.cpp|cts256|speechsyn'; git grep -l -I -i "gmesoft" -- tools/speech-wasm; git grep -l -I -E "GNU (Lesser |Library )?General Public License|SPDX-License-Identifier: *L?GPL" -- tools/speech-wasm`
Expected: no output at all. That means no GmEsoft source, no `speechsyn`, and no LGPL/GPL file under `tools/speech-wasm/`. Notices may name GmEsoft as the ROM's source; they are outside `tools/speech-wasm/`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Get-ChildItem tools/speech-wasm/src/mame -File | ForEach-Object { $l = (Get-Content $_.FullName -TotalCount 3)[2]; "$($_.Name) $($l -eq ('// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/' + $_.Name))" }`
Expected: every line ends in `True`. This is the provenance line, line 3 of each adapted file.

- [ ] **Step 5: Go guards (item 7)** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestShippedWebAssetsLoadNothingExternal|TestDesktopUsedI18nKeysExistInAllLanguages|TestDesktopAuditedI18nKeysAndPlaceholders)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'; go test ./internal/audit/ -run '(?i)^(TestStorymakerAndDesktopAppsAreDocumented|TestDocumentationLinksResolve|TestManualHubChapterCountMatchesTheFiles|TestNewManualChaptersAreIndexed)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'; go vet ./ui; go test ./cmd/assetpack/ -run '^TestDeterministicProductionPack$' -count=1`

Expected:
- three `--- PASS` lines and `ok` for `./ui`;
- four `--- PASS` lines and `ok` for `./internal/audit`;
- no `go vet` output;
- `ok` for `./cmd/assetpack`.

- [ ] **Step 6: Browser test (item 6)** (controller only)

Controller runs: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v`
Expected: `ok`. The full `SPEECH` block passes:
- the plan 4 Arrange checks;
- the plan 5 tab checks (Alt+9, `.ss-rs[data-rs-ready]`, Speak "greeting", the test keyboard);
- the plan 6 presets checks (amended 2026-12-16: the demo checks are the plan 5 ones, and the songs were checked in Chrome by the controller).

There are no `fixtureErrors`. Subagents never run this step.

- [ ] **Step 7: Listening (item 13)** (maker-agent writes the script, test-agent runs it, the controller calls earshot)

maker-agent creates `C:\disposable\speech\p6\render-phrases.mjs` (scratch, never committed):

```js
// SPDX-License-Identifier: MIT
// Plan 6 acceptance: speaks one phrase per chip through the shipped engine and writes 16-bit mono WAVs.
// Usage: node render-phrases.mjs <repoRoot> <outDir>
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';

const [repo, out] = process.argv.slice(2);
if (!repo || !out) { console.error('usage: node render-phrases.mjs <repoRoot> <outDir>'); process.exit(2); }
const apps = path.join(repo, 'ui/js/desktop/apps');
const vendor = path.join(repo, 'ui/js/vendor/speech');
const posted = [];
const sb = {
  console, TextEncoder, TextDecoder, crypto: globalThis.crypto, setTimeout, clearTimeout, queueMicrotask,
  WebAssembly, ArrayBuffer, DataView, Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array,
  Float32Array, Float64Array,
  addEventListener() {}, removeEventListener() {}, postMessage(m) { posted.push(m); }, importScripts() {}, close() {}
};
sb.window = sb;
sb.self = sb;
sb.globalThis = sb;
vm.createContext(sb);
for (const f of ['abi', 'lexicon', 'text', 'chips', 'ti99', 'pitch', 'score', 'worker']) {
  const file = path.join(apps, 'synth-studio-speech-' + f + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), sb, { filename: file });
}
// The Worker's module-level ABI is set only by handlers.init (plan 1); importScripts is a no-op here
// because the ABI file is already loaded in this realm.
sb.SynthStudioSpeechWorker.handlers.init({ type: 'init', abiUrl: '' });
if (!posted.length || posted[posted.length - 1].type !== 'ready') { console.error('Worker init did not reply ready: ' + JSON.stringify(posted)); process.exit(1); }
const A = sb.SynthStudioSpeechAbi;
const bytes = (rel) => new Uint8Array(fs.readFileSync(path.join(vendor, rel)));
const dict = await sb.SynthStudioSpeechLexicon.openDictionary(bytes('cmudict.bin'), { gunzip: (b) => Promise.resolve(new Uint8Array(zlib.gunzipSync(b))) });
const german = sb.SynthStudioSpeechLexicon.createGerman(JSON.parse(fs.readFileSync(path.join(vendor, 'de-rules.json'), 'utf8')));
const engine = await A.instantiate(bytes('speech.wasm'));
const roms = { sc01: bytes('roms/sc01a.bin'), al2: bytes('roms/sp0256a-al2.bin') };
const ti99 = sb.SynthStudioSpeechTi99.prepare(JSON.parse(fs.readFileSync(path.join(vendor, 'ti99-phones.json'), 'utf8')), engine.tables());
const PHRASE = 'Hello, I am your computer. Can you hear my voice?';

function wav(samples, rate) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'ascii'); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8, 'ascii');
  head.write('fmt ', 12, 'ascii'); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36, 'ascii'); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

fs.mkdirSync(out, { recursive: true });
const parsed = sb.SynthStudioSpeechText.parse(PHRASE, 'en', { dict, german });
for (const chip of ['ti99', 'sc01', 'al2']) {
  const voice = { chip, speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 };
  const plan = sb.SynthStudioSpeechScore.speak({ chip, syllables: parsed.syllables, voice, ti99: chip === 'ti99' ? ti99 : null });
  const voices = plan.voices.map((v) => { const b = A.packEvents(v); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
  let r = sb.SynthStudioSpeechWorker.renderRequest(engine, roms, { chip: plan.chip, clock: plan.clock, voices, frames: plan.frames, trim: plan.trim, limit: true });
  if (r && typeof r.then === 'function') r = await r;
  const pcm = ArrayBuffer.isView(r.pcm) ? new Float32Array(r.pcm.buffer, r.pcm.byteOffset, r.pcm.length) : new Float32Array(r.pcm);
  let peak = 0, sum = 0;
  for (const x of pcm) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
  const file = path.join(out, 'phrase-' + chip + '.wav');
  fs.writeFileSync(file, wav(pcm, A.RATE));
  const db = (v) => (20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);
  console.log(chip + ': ' + file + ' ' + (pcm.length / A.RATE).toFixed(2) + ' s, rms ' + db(Math.sqrt(sum / Math.max(1, pcm.length))) + ' dBFS, peak ' + db(peak) + ' dBFS');
}
```

test-agent runs: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p6\render-phrases.mjs C:\Users\Andi\Documents\repo\AuraGo C:\disposable\speech\acceptance`
Expected: three lines (`ti99:`, `sc01:`, `al2:`), each a 2–6 s file with a peak at or below −1.0 dBFS.

The controller then runs the earshot `describe` tool on each file:
- `C:\disposable\speech\acceptance\phrase-ti99.wav`
- `C:\disposable\speech\acceptance\phrase-sc01.wav`
- `C:\disposable\speech\acceptance\phrase-al2.wav`

Expected: "Speech" or "Speech synthesizer" is among the top 3 AudioSet classes for each file. Record the three top-3 lists in the acceptance report.

- [ ] **Step 8: Manual checklist (item 14)** (controller hands it to the user)

The controller gives the user the "Manual checklist" below and records the answers. Every failure gets a screenshot or WAV path under `C:\disposable\speech\acceptance\`.

## Manual checklist

Start a local scratch instance or use the deployed test server. Open Synth Studio and tick each item.

1. **Listening per chip (TI-99, Votrax SC-01A, SPO256-AL2).**
   - Speak each of the eight presets on each chip. The words are intelligible for a speech chip of the era. The TI-99 sounds like the TI-99 Speech Synthesizer, the Votrax like the classic arcade robot, and the AL2 like the AL2.
   - Long texts have no clicks, dropouts or overload.
   - The knobs work: speed, glide, vibrato depth, vibrato rate and clock (pitch and pace move together).
2. **German phrases.**
   - "Ich bin ein Computer" and "Robot (German)" sound German, not English.
   - The German lyrics of the demo songs (for example "Nachtstrom") are understandable.
   - "Computer" and "Maschine" are stressed correctly without help. A wrong word (for example the English "Games" in a German text) can be fixed with inline phonemes in brackets, and the syllable strip shows the change.
3. **Live keyboard latency.**
   - Play the test keyboard with the computer keys, then with a MIDI keyboard. Each note starts its syllable without a noticeable delay.
   - A chord of up to four notes sings one syllable.
   - After two seconds of silence the syllable cursor starts at the first syllable again.
   - Esc stops everything.
4. **Export WAV.**
   - **Export WAV** in the Speech tab downloads a 44.1 kHz 16-bit mono file that plays in the Desktop Audio Player and matches what Speak played.
   - The project's WAV and stems exports include the speech tracks.
5. **Demo song.**
   - (amended 2026-12-16) Open the **Demo songs** menu: it lists Silicon Heart, Nachtstrom, Lullaby for a Lost Satellite and Three Chip Choir.
   - With unsaved work, Synth Studio asks first; No keeps the project.
   - A click loads the song, switches to Arrange and starts it. Each of the four songs plays through, with its speech clips ready and no browser errors (checked by the controller in Chrome on 2026-12-16).
   - The chips are clearly audible over the backing, the levels are balanced, and nothing clips.
6. **Tab and shortcuts.**
   - `Alt+9` opens the Speech tab, and the global transport is hidden. Space speaks or stops; Esc stops.
   - Starting Arrange, Strudel, RB-338, the Tracker or SID Studio stops Speak, and the other way round.
7. **Arrange.**
   - A speech clip shows the start of its text.
   - The clip bar's text field and language switch re-render the clip.
   - **Open in Speech tab** opens it in clip mode, and undo restores a text change.
8. **Persistence.** Save the project, reload the page and reopen it. The speech clips render again and play.
9. **Read-only Desktop mode.** The **Demo songs** menu is disabled, and the tab cannot change the project.
10. **Languages.**
    - Switch the Desktop language to German. The tab, the presets menu, the demo menu and its messages are translated.
    - Spot-check a third language, for example Japanese.
11. **Docs.** The guide section "Retro Speech (speech chips)" and the manual chapter section "Retro Speech" (en/de) read correctly, and the table-of-contents links work.

## Self-review

Spec coverage (plan 0 section 2, row 6, and the spec sections plan 6 owns, mapped to tasks):
- Spec 11.2 and P17 (the demo songs): done in plan 5 (amended 2026-12-16; Tasks 3 and 4 here are notes only). Task 5 keeps the presets checks; the song checks are in plan 5 and `p5Songs`.
- Spec 11.3 and P18 (about eight presets, `PRESETS` in the panel, seven added): Task 2; labels in Task 1.
- Plan 0 section 4l plan 6 keys (7 `rs_preset_*`; amended 2026-12-16, was 10): Task 1. The i18n audit (D12, section 4l): Task 7.
- Spec 13.9 docs (`synth-studio.md`, en/de manual with nine workspace modes, `ui/js/desktop/apps/AGENTS.md`, `scripts/AGENTS.md`): Task 6.
- Spec 15 browser block ("open the Speech tab, Speak a preset and check the peak") and plan 0 section 8 item 6 ("Demo: three speech tracks become ready within 60 s"): Task 5.
- Plan 0 section 5, `p6Acceptance` (amended 2026-12-16: the presets, the i18n audit and presets parse without errors; the demo audibility check is dropped, see the Notes): Tasks 1, 2 and 7.
- Plan 0 section 8, items 1–14: Task 8 steps 2–8 and the Manual checklist (item 14).

Placeholder scan: done.
- Every code step shows complete code.
- Plan 5's file does not exist yet. Its edits name exact anchors (`PRESETS`/`greeting`, the `data-rs-export` button, the `.ss-rs` element, `refresh()`, `dispose()`). The rules are deterministic transformations; the only substitution is plan 5's variable name for the `.ss-rs` element.
- Task 7 Step 3 and the Task 3 syllable contingency are conditional by design. They name the exact files, shapes and commands.

Name consistency: checked against plan 0.
- `SynthStudioSpeechDemos`, `SynthStudioSpeechSongs`, `synth-studio-speech-demos.js`, `synth-studio-speech-songs.js`, `[data-rs-demos]`, `[data-rs-demo-menu]`, `.ss-rs-transport`, `.ss-rs[data-rs-ready]`, `data-rs-peak`, `data-rs-state`, `data-rs-target`, `[data-rs-presets]`, `[data-rs-text]`, `[data-rs-lang]`, `[data-rs-speak]`, `[data-speech-panel]` (amended 2026-12-16: the demo names are the plan 5 ones);
- keys `rs_preset_*` (seven), `rs_demos`, `rs_demo_failed` (plan 5); preset ids `greeting`, `countdown`, `alphabet`, `weather`, `computer-de`, `robot-de`, `numbers`, `goodbye`;
- `SynthStudioSpeechHost.clips.state/buffer(track, clip, timing)`, `SynthStudioSpeechAbi.EXPORT_NAMES`, `SynthStudioSpeechChips.IDS`, `Worker.renderRequest(engine, roms, req)`, `Score.sing`/`speak`, `Lexicon.openDictionary`/`createGerman`, `Ti99.prepare`;
- the ViewContext fields `tr`, `confirm`, `replaceProject`, `project`, `root`, `notice`, `readonly`, `blocked`;
- the Node section `p6Acceptance`, the browser markers `// ---- SPEECH ----` and `// ---- SPEECH end ----`, and the helper name `rsWait`.

## Notes for the controller

Deviations from plan 0 or the spec, with reasons:
- **Dropped (amended 2026-12-16, controller decision).** The demo module, its `attach`/`build` wiring and the `p6DemoButton` logic test are gone. The menu is plan 5's `SynthStudioSpeechDemos` (`data-rs-demos`), and its load path is `SynthStudioSpeechDemos.load` with `showArrange` and `play` from the ViewContext, not a click on `[data-work-tab="notes"]`.
- **Dropped: the Node render check of the demo songs.** The controller decided there is no Node render check. `p5Songs` checks structure and syllables, the browser test plays one song, and the controller checked all four in Chrome (every speech clip "ready", playback without errors).
- **Dropped keys.** `rs_demo`, `rs_demo_confirm` and `rs_demo_name` are not used; the confirm is the storage guard's `replaceProject` prompt, asked once.
- **The copy rule of the i18n audit follows SID.** Only English values with two or more words of three or more letters are checked, besides plan 0's five exceptions. Strictly, plan 0's wording would also flag single words that equal the English, such as German and French "Alphabet" or German "Countdown". These are correct translations. The merge script uses the same rule.
- **Acceptance item 7 also runs the two `./ui` i18n guards** (`TestDesktopUsedI18nKeysExistInAllLanguages`, `TestDesktopAuditedI18nKeysAndPlaceholders`). They are cheap and prove that the 16 files still parse.
- **`synth-studio.md` "Modes and controls"** said "five modes". Task 6 makes it nine and adds the four missing bullets.
- **Demo lyrics (amended 2026-12-16: obsolete).** The lyrics below belonged to the dropped single demo; the four songs have their own texts in `speech-songs/`. Kept for history only: the German verse was on the SC-01A. The finale is English on all three chips in harmony, so the syllable counts are fixed for the render check. The spec's example line "ich bin der Ro-bo-ter" became "ich bin ein Ro-bo-ter": "der" risks a syllabic `RX0` in the German rules, which would add a syllable. (amended 2026-12-16: this no longer holds for "der". The word list reads it as one syllable, `D EY1 RX`, so "ich bin der Ro-bo-ter" would keep the same count as "ich bin ein Ro-bo-ter". The text stays as it is.)
- **Size gate.** "speech.wasm < 250 KB" is checked as below 256,000 bytes (250 KiB). Task 8 reports the exact size, so the controller can apply plan 1's own reading if it differs.
- **Review fixes applied (2026-12-10).**
  - The Worker's IIFE-scoped ABI is set only by `handlers.init`, so `p6Realm` and `render-phrases.mjs` call `handlers.init({ type: 'init', abiUrl: '' })` after loading the files and assert the reply `ready` (precedent: SID plan 6). `postMessage` in the realm records replies.
  - `Score.sing` gets `units: parsed.units` (plan 3 reads `units` so a `_` unit stays one slot).
  - `p6Speech` loads `synth-studio-demo-songs.js` (plan 4 Task 0) after the model, because `SynthStudioModel.demo()` and `template()` look it up at call time. Plan 6's own code does not call them today.
  - (amended 2026-12-16) No `tracks[1]` constraint exists: the demo layout is gone, and nothing depends on track indexes.
  - Task 4 runs GitNexus impact for `refresh` and `dispose` as well as `create`; the browser test dispatches only `change` on the presets menu.
- **Browser deadline.** The page has one 300 s deadline for the whole run. Decided 2026-12-16: it stays at 300 s; the last complete run took 102 s. The Task 5 contingency (420 s) is not needed unless a run hits the deadline.

Contracts added (new in plan 6):
- No plan 6 contract is added for the demo. The demo contracts are plan 5's: `SynthStudioSpeechSongs` (`add`, `list`, `build`) and `SynthStudioSpeechDemos` (`create`, `load`, `place`, `clock`, `DOT`) (amended 2026-12-16).
- Test names (amended 2026-12-16):
  - helpers and constants: `p6Text`, `p6Bytes`, `p6Db`, `p6Realm`, `p6Speech`, `P6_SAME_OK`, `P6_PRESET_IDS`, `P6_CEILING`, `P6_AUDIBLE`;
  - checks: `p6Keys`, `p6Presets`, `p6I18nAudit`. `p6Demo`, `p6DemoButton` and `p6Wiring` are dropped.
- Scratch: `C:\disposable\speech\p6\` (i18n inputs, merge script, `render-phrases.mjs`) and `C:\disposable\speech\acceptance\` (cache and WAVs).

Assumptions about plans 1–5 that I could not verify (their files do not exist yet):
- `PRESETS` is an array of `{ id, lang, text }`, exported on `window.SynthStudioSpeech` by plan 5. Task 2 adapts to an object map or extra properties; it does not add the export.
- The panel and its parts load in a DOM-less `vm` realm (plan 0: "Every part is UMD, so Node can load it"). Task 2 stops if not.
- The panel has a variable holding the `.ss-rs` element, a `data-rs-export` button in `.ss-rs-transport`, and `refresh()`/`dispose()` in its returned object.
- `Worker.handlers.init({ type: 'init', abiUrl: '' })` replies `{ type: 'ready' }` through `self.postMessage` when `importScripts` is a no-op and the ABI file is already in the realm (plan 1 Worker code).
- `Worker.renderRequest(engine, roms, req)` accepts ROMs as `Uint8Array` and returns `{ pcm, peak }` with `pcm` `frames` long, synchronously or as a promise (both are handled). `Abi.instantiate` accepts the wasm bytes. `Lexicon.openDictionary` accepts the raw `cmudict.bin` bytes.
- `Text.parse` gives one syllable per `-`-separated segment, and the German rules count Hallo (2), Roboter (3), singe (2) and ich/bin/ein/Welt/mit/Strom/und/Licht (1) as the probe measured. Task 3 Step 4 holds a text-only contingency.
- `SynthStudioSpeechHost.clips.state/buffer(track, clip, { tempo, ppq })` work as in plan 0 section 4h. The demo's clips are prepared by `loadProject` through plan 4's `prepareClips`/`prepareSpeech`.
- Plan 5's panel sets `data-rs-target="free"` when the selection is not a speech clip, applies a preset on `change` of `[data-rs-presets]` (plan 5 :2181-2189) (switching `[data-rs-lang="de"]` to `aria-pressed="true"`), and overwrites `data-rs-peak` after each Speak.
- The German UI labels in the de manual come from plan 5's `de.json` values. Task 6 reads them in Step 1 and uses them.

Things another plan or session must know:
- `scripts/build-ui-bundles.js` is dirty from another session. Task 4 stages only its own hunk with `keep-hunk.mjs`.
- The 16 language files were clean at plan 0. Task 1 handles dirty files with the hunk protocol.
- Task 8 Step 3 may rewrite `ui/js/vendor/speech/cmudict.bin` if the gzip container is not byte-stable. That step restores only that file, after `--check` has proven the payload hash.

## Execution notes (2026-12-16)

- **Commits.** Task 1 `6b4f4a3ac` (strings), Task 2 `443cb980e` (seven presets), Task 7 `dc7a51a02` (i18n audit, 54 keys in 16 languages), Task 5 `9cf934df2` (browser test), Task 6 `5c9967fc4` (guide, manuals, AGENTS files). After that: `b3fd99a9b` (capital A), `f5e342137` and `c44992030` (lost click), `03c37bfbd` and `a42c5e0c3` (review fixes).
- **Differences from the plan.**
  - `PRESETS` lives in `synth-studio-speech-voice.js`, because `synth-studio-speech.js` is at the 800-line limit. The panel re-exports the list.
  - The section in `scripts/test-synth-studio-speech.mjs` consists of `p6Presets` and `p6I18nAudit` and uses the existing test helpers; the plan's own realm and level helpers were not needed.
  - German `rs_clip_open` is now "Im Speech-Tab öffnen", like the name of the tab.
- **Capital A.** The alphabet preset read its first letter as the article. A lone capital A next to another lone capital is now the letter; "A cat" keeps the article. The clip cache lives only in memory, so `VERSION` stays 1.
- **Lost click.** A progress redraw between mousedown and mouseup replaced the pressed button. It is now held until the pointer is released and then drawn once. Seen first as a rare browser test failure at "Open in Speech tab".
- **Listening check (plan 0 section 8, item 13).** TI-99 and AL2 pass. On the plan's phrase the SC-01A misses the criterion: the classifier ranks "Speech" only fifth (p 0.08). On two other phrases "Speech" is first (0.42 and 0.35), and the speech recogniser understands the SC-01A best of all three, so this counts as a property of the classifier and that phrase.
- **What the chips can say** (whisper base, five English sentences each, a relative measure): SC-01A mostly understood, AL2 mixed, TI-99 almost nothing; speed 0.8 and 0.65 help the TI-99 only a little. The cause is our own TI-99 allophone table. Improving it is a separate task.
  - **Amendment 2026-12-17: TI-99 voice replaced** in 7a40e4c4e (new model, table, gain table, tests) and 190e3e193 (review fixes). The frames now use formant tracks with consonant loci, a voice bar, aspiration, burst and noise shapes, nasals, new durations, and energy taken from measured spectra at the sung pitch. Held-out results with a speech recogniser (Whisper base; words and sentences not used for tuning): English, right word out of two, old 59 %, new 82 % (SC-01A 67 %, AL2 71 %, chance 50 %); English whole sentences, word errors old 114 %, new 33 % (SC-01A 80 %, AL2 107 %; added words count as errors, so more than 100 % is possible); singing, new 81 / 78 / 74 / 71 / 67 / 66 % at 82 / 110 / 165 / 247 / 330 / 440 Hz (SC-01A 75 % at 82 Hz and 63 % at 440 Hz, AL2 70 % and 64 %; standard error about 4 points; the TI-99 was tuned with the same word list, so its singing lead is not certain). Open weak points: consonants at word ends (robe, rope), F against TH, very short words at the start of a sentence; German, no chip got a whole test sentence fully right and the TI-99 came closest. The gain table and `LEVEL_DB.ti99` (1 to 1.5) were re-measured.
  - **Demo songs rebalanced 2026-12-17** (df06c8653, levels only): the envelope fix 8385eb87e had made the band 0.6 to 1.3 dB quieter, and the new TI-99 is louder or quieter than the old one depending on the song. Mixes are at -14.4 to -15.8 LUFS, true peak at most -1.9 dBTP. The TI-99 hum in Three Chip Choir stays about 0.9 dB quieter than before (its track volume is at the maximum). Nobody has listened yet. The Synth Studio suite and both Synth Studio browser tests passed on df06c8653 (they need `AURAGO_RUN_BROWSER_SMOKE=1`, otherwise they are skipped and the run still reports ok).
- **Export time.** `f9028607d` (a separate session) renders in slices. Measured through the export menu with Nachtstrom (87 s of music): WAV 12.4 s, stems 48.4 s. The notes on the export time in plan 5 are superseded.
- **Acceptance (HEAD `a42c5e0c3`).** Task 8 passed, except for the SC-01A listening criterion on one phrase (see above): the Synth Studio suite, the bundle check, the Go guards, both Synth Studio browser tests (249 s) and the vendor, content and TI-99 checks. `npm run check:ui` replaced `build:ui`, because other sessions were editing bundles.
- **Open:** the manual checklist above.
