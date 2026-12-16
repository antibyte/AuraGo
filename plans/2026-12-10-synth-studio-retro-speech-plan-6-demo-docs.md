# Synth Studio Retro Speech — Plan 6: Demo, Docs and Acceptance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the "Retro Speech Demo" song with its "Load demo song" button, the seven remaining text presets, the plan 6 strings and the `rs_*` i18n audit, the Retro Speech documentation (guide, en/de manual, AGENTS files), the final browser-test extension, and run the full plan 0 section 8 acceptance.

**Architecture:** A new UMD bundle part, `synth-studio-speech-demo.js` (`SynthStudioSpeechDemo`), holds the song as declarative data (`SONG`). It also holds `build()`, which turns the data into a validated v5 project through `SynthStudioModel`, and `attach()`, which wires the Speech tab's `[data-rs-demo]` button through a delegated click on the panel root. The panel (`synth-studio-speech.js`, plan 5) gets the seven `PRESETS` entries, the button markup and three wiring lines. The bundle lists the demo part directly before the panel. The Node section `p6Acceptance` renders every demo speech clip through the real engine, Worker code and score in a browser-like `vm` realm, checks the presets and the button logic, and audits the `rs_*` strings in 16 languages.

**Tech Stack:** Vanilla-JS UMD modules, `speech.wasm` (plan 1) through `SynthStudioSpeechAbi` and the Worker's `renderRequest`, Node `vm`/`zlib` test realm, Go/rod browser test, Markdown docs.

**Binding inputs:** plan 0 (`plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

Created by this plan:
- `ui/js/desktop/apps/synth-studio-speech-demo.js`: bundle part `SynthStudioSpeechDemo` (P17). It holds the song data (`SONG`), `build(options)`, which returns a validated v5 project, and `attach(panel, o)`, which wires the "Load demo song" button.
- Scratch files, never committed:
  - `C:\disposable\speech\p6\i18n.json` and `C:\disposable\speech\p6\merge-i18n.mjs`: translation input and merge script;
  - `C:\disposable\speech\p6\i18n-fix.json`: only if the audit reports a problem;
  - `C:\disposable\speech\p6\render-phrases.mjs`: the acceptance listening renders;
  - `C:\disposable\speech\acceptance\`: the acceptance outputs.

Modified by this plan:
- `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`: the 10 plan 6 keys, after the last `"synthStudio.` line.
- `ui/js/desktop/apps/synth-studio-speech.js` (plan 5 file): seven more `PRESETS` entries (P18), the `[data-rs-demo]` button in the transport, and `rsDemo` attach/sync/dispose lines.
- `ui/css/desktop-app-synth-studio-speech.css` (plan 4/5 file): the section `/* ---- plan 6: demo ---- */`.
- `scripts/build-ui-bundles.js` (the speech entry that plan 5 adds after today's line 181): the demo part before the panel.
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

The 10 keys come from plan 0, section 4l:

| Key | English | German |
|---|---|---|
| `rs_preset_countdown` | Countdown | Countdown |
| `rs_preset_alphabet` | Alphabet | Alphabet |
| `rs_preset_weather` | Weather report | Wetterbericht |
| `rs_preset_computer_de` | Ich bin ein Computer | Ich bin ein Computer |
| `rs_preset_robot_de` | Robot (German) | Roboter (Deutsch) |
| `rs_preset_numbers` | Numbers | Zahlen |
| `rs_preset_goodbye` | Goodbye | Auf Wiedersehen |
| `rs_demo` | Load demo song | Demosong laden |
| `rs_demo_confirm` | Replace the current project with the Retro Speech Demo? | Das aktuelle Projekt durch die Retro Speech Demo ersetzen? |
| `rs_demo_name` | Retro Speech Demo | Retro Speech Demo |

- [ ] **Step 1: Write the failing test** (maker-agent)

Check that the test file is clean: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report.

GitNexus impact for `main` (this step adds one line to it): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`. `main` is a generic name and the index is stale, so confirm by text search: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern '^async function main\(\)|^main\(\)|^await main\(\)'`. Expected: the definition and its single top-level call. Report the risk; a test entry point is LOW.

Insert this block directly above the line `async function main() {` in `scripts/test-synth-studio-speech.mjs`. Import declarations are legal anywhere at module top level, and the `p6` names cannot clash with earlier sections.

```js
// ---- p6Acceptance: plan 6 (strings, presets, demo song, demo button, i18n audit) ----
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
  'rs_preset_robot_de', 'rs_preset_numbers', 'rs_preset_goodbye', 'rs_demo', 'rs_demo_confirm', 'rs_demo_name'];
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

// The ten plan 6 strings exist and are not empty in all 16 languages.
function p6Keys() {
  const en = JSON.parse(p6Text('ui/lang/desktop/en.json'));
  for (const lang of P6_LANGS) {
    const t = JSON.parse(p6Text('ui/lang/desktop/' + lang + '.json'));
    for (const k of P6_KEYS) {
      const v = t['synthStudio.' + k];
      p6assert.ok(typeof v === 'string' && v.trim() !== '', lang + ' has synthStudio.' + k);
    }
  }
  p6assert.equal(en['synthStudio.rs_demo'], 'Load demo song');
  p6assert.equal(en['synthStudio.rs_demo_name'], 'Retro Speech Demo');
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
  "rs_preset_goodbye": "Rozloučení",
  "rs_demo": "Načíst ukázkovou skladbu",
  "rs_demo_confirm": "Nahradit aktuální projekt skladbou Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"da": {
  "rs_preset_countdown": "Nedtælling",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Vejrudsigt",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (tysk)",
  "rs_preset_numbers": "Tal",
  "rs_preset_goodbye": "Farvel",
  "rs_demo": "Indlæs demosang",
  "rs_demo_confirm": "Vil du erstatte det aktuelle projekt med Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"de": {
  "rs_preset_countdown": "Countdown",
  "rs_preset_alphabet": "Alphabet",
  "rs_preset_weather": "Wetterbericht",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Roboter (Deutsch)",
  "rs_preset_numbers": "Zahlen",
  "rs_preset_goodbye": "Auf Wiedersehen",
  "rs_demo": "Demosong laden",
  "rs_demo_confirm": "Das aktuelle Projekt durch die Retro Speech Demo ersetzen?",
  "rs_demo_name": "Retro Speech Demo"
},
"el": {
  "rs_preset_countdown": "Αντίστροφη μέτρηση",
  "rs_preset_alphabet": "Αλφάβητο",
  "rs_preset_weather": "Δελτίο καιρού",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Ρομπότ (γερμανικά)",
  "rs_preset_numbers": "Αριθμοί",
  "rs_preset_goodbye": "Αντίο",
  "rs_demo": "Φόρτωση τραγουδιού επίδειξης",
  "rs_demo_confirm": "Να αντικατασταθεί το τρέχον έργο με το Retro Speech Demo;",
  "rs_demo_name": "Retro Speech Demo"
},
"en": {
  "rs_preset_countdown": "Countdown",
  "rs_preset_alphabet": "Alphabet",
  "rs_preset_weather": "Weather report",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (German)",
  "rs_preset_numbers": "Numbers",
  "rs_preset_goodbye": "Goodbye",
  "rs_demo": "Load demo song",
  "rs_demo_confirm": "Replace the current project with the Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"es": {
  "rs_preset_countdown": "Cuenta atrás",
  "rs_preset_alphabet": "Alfabeto",
  "rs_preset_weather": "Parte meteorológico",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (alemán)",
  "rs_preset_numbers": "Números",
  "rs_preset_goodbye": "Despedida",
  "rs_demo": "Cargar canción de demostración",
  "rs_demo_confirm": "¿Reemplazar el proyecto actual por Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"fr": {
  "rs_preset_countdown": "Compte à rebours",
  "rs_preset_alphabet": "Alphabet",
  "rs_preset_weather": "Bulletin météo",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (allemand)",
  "rs_preset_numbers": "Nombres",
  "rs_preset_goodbye": "Au revoir",
  "rs_demo": "Charger le morceau de démo",
  "rs_demo_confirm": "Remplacer le projet actuel par Retro Speech Demo ?",
  "rs_demo_name": "Retro Speech Demo"
},
"hi": {
  "rs_preset_countdown": "उलटी गिनती",
  "rs_preset_alphabet": "वर्णमाला",
  "rs_preset_weather": "मौसम का हाल",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "रोबोट (जर्मन)",
  "rs_preset_numbers": "संख्याएँ",
  "rs_preset_goodbye": "अलविदा",
  "rs_demo": "डेमो गाना लोड करें",
  "rs_demo_confirm": "मौजूदा प्रोजेक्ट को Retro Speech Demo से बदलें?",
  "rs_demo_name": "Retro Speech Demo"
},
"it": {
  "rs_preset_countdown": "Conto alla rovescia",
  "rs_preset_alphabet": "Alfabeto",
  "rs_preset_weather": "Previsioni del tempo",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (tedesco)",
  "rs_preset_numbers": "Numeri",
  "rs_preset_goodbye": "Arrivederci",
  "rs_demo": "Carica il brano demo",
  "rs_demo_confirm": "Sostituire il progetto attuale con Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"ja": {
  "rs_preset_countdown": "カウントダウン",
  "rs_preset_alphabet": "アルファベット",
  "rs_preset_weather": "天気予報",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "ロボット（ドイツ語）",
  "rs_preset_numbers": "数字",
  "rs_preset_goodbye": "さようなら",
  "rs_demo": "デモ曲を読み込む",
  "rs_demo_confirm": "現在のプロジェクトを Retro Speech Demo に置き換えますか？",
  "rs_demo_name": "Retro Speech Demo"
},
"nl": {
  "rs_preset_countdown": "Aftellen",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Weerbericht",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (Duits)",
  "rs_preset_numbers": "Getallen",
  "rs_preset_goodbye": "Tot ziens",
  "rs_demo": "Demonummer laden",
  "rs_demo_confirm": "Het huidige project vervangen door Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"no": {
  "rs_preset_countdown": "Nedtelling",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Værmelding",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (tysk)",
  "rs_preset_numbers": "Tall",
  "rs_preset_goodbye": "Ha det",
  "rs_demo": "Last inn demosang",
  "rs_demo_confirm": "Vil du erstatte det gjeldende prosjektet med Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"pl": {
  "rs_preset_countdown": "Odliczanie",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Prognoza pogody",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (po niemiecku)",
  "rs_preset_numbers": "Liczby",
  "rs_preset_goodbye": "Pożegnanie",
  "rs_demo": "Wczytaj utwór demo",
  "rs_demo_confirm": "Zastąpić bieżący projekt utworem Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"pt": {
  "rs_preset_countdown": "Contagem regressiva",
  "rs_preset_alphabet": "Alfabeto",
  "rs_preset_weather": "Previsão do tempo",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robô (alemão)",
  "rs_preset_numbers": "Números",
  "rs_preset_goodbye": "Despedida",
  "rs_demo": "Carregar música de demonstração",
  "rs_demo_confirm": "Substituir o projeto atual pela Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"sv": {
  "rs_preset_countdown": "Nedräkning",
  "rs_preset_alphabet": "Alfabet",
  "rs_preset_weather": "Väderrapport",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "Robot (tyska)",
  "rs_preset_numbers": "Siffror",
  "rs_preset_goodbye": "Hej då",
  "rs_demo": "Läs in demolåt",
  "rs_demo_confirm": "Vill du ersätta det aktuella projektet med Retro Speech Demo?",
  "rs_demo_name": "Retro Speech Demo"
},
"zh": {
  "rs_preset_countdown": "倒计时",
  "rs_preset_alphabet": "字母表",
  "rs_preset_weather": "天气预报",
  "rs_preset_computer_de": "Ich bin ein Computer",
  "rs_preset_robot_de": "机器人（德语）",
  "rs_preset_numbers": "数字",
  "rs_preset_goodbye": "再见",
  "rs_demo": "加载演示歌曲",
  "rs_demo_confirm": "要用 Retro Speech Demo 替换当前项目吗？",
  "rs_demo_name": "Retro Speech Demo"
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
const SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_preset_computer_de', 'rs_demo_name']);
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
Expected: 16 lines, from `cs: 10 keys` to `zh: 10 keys`.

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

### Task 3: The Retro Speech Demo module and its render check

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-demo.js`
- Modify: `scripts/test-synth-studio-speech.mjs` (section `p6Acceptance`)
- Test: `scripts/test-synth-studio-speech.mjs`

The song is an own composition. It is in A minor at 100 BPM over 16 bars (38.4 s), with the loop on, and runs Am | F | C | G four times:

| Bars | Backing | Speech |
|---|---|---|
| 0–3 | chords, soft hats and kick, a snare fill | TI-99 counts in: "count with me, one, two, three, four" (en) |
| 4–7 | drums, bass, chords | AL2: "hel-lo, I am your com-pu-ter. I can sing a song for you." (en) |
| 8–11 | drums, bass, chords | Votrax SC-01A: "Hal-lo Welt, ich bin ein Ro-bo-ter. Ich sin-ge mit Strom und Licht." (de) |
| 12–15 | drums, bass, chords | all three: "sing with me, sing a-long, good-bye" (en), in three-part harmony; the AL2's last syllable is a C major chord (64, 67, 72) |

The tracks are, in order. The order is a convention, not a constraint: no check after the SPEECH block reads tracks by index.
- `[0]` Drums (`drums-kit`);
- `[1]` Bass (`bass-sub`);
- `[2]` Chords (`pad-analog`);
- `[3]` TI-99 (speech, `ti99`);
- `[4]` Votrax (speech, `sc01`);
- `[5]` AL2 (speech, `al2`).

Every speech clip has exactly one syllable per note start. The `-` breaks fix the syllable count of every word that has more than one syllable.

- [ ] **Step 1: Write the failing test** (maker-agent)

Insert directly above `async function p6Acceptance() {`:

```js
// Loads the demo module into the shared realm once.
let p6DemoLoaded = false;
async function p6DemoApi() {
  const s = await p6Speech();
  if (!p6DemoLoaded) {
    p6vm.runInContext(p6Text(P6_APPS + 'synth-studio-speech-demo.js'), s.realm, { filename: P6_APPS + 'synth-studio-speech-demo.js' });
    p6DemoLoaded = true;
  }
  return { s, D: s.realm.SynthStudioSpeechDemo };
}

// The demo is a valid v5 project with one speech track per chip, English and German lyrics, one syllable
// per note start, and every speech clip audible (RMS above -40 dBFS) with its peak at or below -1 dBFS,
// rendered through the real engine, score and Worker code.
async function p6Demo() {
  const { s, D } = await p6DemoApi();
  p6assert.ok(D && typeof D.build === 'function', 'SynthStudioSpeechDemo loads');
  const M = s.realm.SynthStudioModel;
  const p = D.build({ name: 'Retro Speech Demo' });
  p6assert.equal(p.version, 5, 'the demo is a v5 project');
  p6assert.equal(p.name, 'Retro Speech Demo');
  p6assert.equal(p.tempo, D.SONG.tempo);
  p6assert.deepEqual(p.loop, { enabled: true, start: 0, end: D.SONG.bars * p.ppq * 4 }, 'the loop covers the song');
  p6assert.equal(JSON.stringify(M.validate(JSON.parse(JSON.stringify(p)))), JSON.stringify(p), 'the demo round-trips through validate');
  const speech = p.tracks.filter((t) => M.isSpeechTrack(t));
  p6assert.deepEqual(speech.map((t) => t.speech.chip), ['ti99', 'sc01', 'al2'], 'one speech track per chip, in UI order');
  p6assert.equal(speech.flatMap((t) => t.clips).length, 6, 'six speech clips');
  p6assert.ok(!M.isSpeechTrack(p.tracks[1]) && p.tracks[1].clips.length > 0, 'track 2 is a synth track with clips (the layout convention)');
  p6assert.deepEqual([...new Set(speech.flatMap((t) => t.clips.map((c) => c.speech.lang)))].sort(), ['de', 'en'], 'lyrics in English and German');

  const A = s.realm.SynthStudioSpeechAbi;
  const W = s.realm.SynthStudioSpeechWorker;
  const Score = s.realm.SynthStudioSpeechScore;
  const engine = await A.instantiate(p6Bytes(P6_VENDOR + 'speech.wasm'));
  const roms = { sc01: p6Bytes(P6_VENDOR + 'roms/sc01a.bin'), al2: p6Bytes(P6_VENDOR + 'roms/sp0256a-al2.bin') };
  const ti99 = s.realm.SynthStudioSpeechTi99.prepare(JSON.parse(p6Text(P6_VENDOR + 'ti99-phones.json')), engine.tables());
  const report = [];
  for (const t of speech) {
    for (const c of t.clips) {
      const label = t.name + '/' + c.name;
      const parsed = s.Text.parse(c.speech.text, c.speech.lang, { dict: s.dict, german: s.german });
      p6assert.deepEqual(parsed.units.filter((u) => u.error).map((u) => u.text), [], label + ': the lyrics parse');
      const starts = new Set(c.notes.map((n) => n.start)).size;
      const sung = parsed.syllables.map((x) => (x.melisma ? '~' : x.onset.join('') + x.nucleus + x.coda.join(''))).join(' ');
      p6assert.equal(parsed.syllables.length, starts, label + ': one syllable per note start (' + sung + ')');
      const plan = Score.sing({ chip: t.speech.chip, syllables: parsed.syllables, units: parsed.units, notes: c.notes, controllers: c.controllers,
        voice: t.speech, timing: { tempo: p.tempo, ppq: p.ppq }, length: c.length, ti99: t.speech.chip === 'ti99' ? ti99 : null });
      // (amended 2026-12-16) sing returns voices: [] when no note sounds; a demo clip must sound, so an empty list fails here and never reaches renderRequest.
      p6assert.ok(plan.voices.length > 0, label + ': no note sounds, so sing returned no voices');
      const voices = plan.voices.map((v) => { const b = A.packEvents(v); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
      let r = W.renderRequest(engine, roms, { chip: plan.chip, clock: plan.clock, voices, frames: plan.frames, trim: plan.trim, limit: true });
      if (r && typeof r.then === 'function') r = await r;
      const pcm = ArrayBuffer.isView(r.pcm) ? new Float32Array(r.pcm.buffer, r.pcm.byteOffset, r.pcm.length) : new Float32Array(r.pcm);
      let peak = 0, sum = 0;
      for (let i = 0; i < pcm.length; i++) { const x = Math.abs(pcm[i]); if (x > peak) peak = x; sum += x * x; }
      const rms = Math.sqrt(sum / Math.max(1, pcm.length));
      report.push(label + ' rms ' + p6Db(rms) + ' peak ' + p6Db(peak) + ' dBFS');
      p6assert.equal(pcm.length, plan.frames, label + ': the render has the clip length');
      p6assert.ok(rms > P6_AUDIBLE, label + ': audible, rms ' + p6Db(rms) + ' dBFS');
      p6assert.ok(peak <= P6_CEILING + 1e-6, label + ': peak ' + p6Db(peak) + ' dBFS is at or below -1 dBFS');
    }
  }
  console.log('p6 demo: ' + report.join(' | '));
}

// The "Load demo song" logic with a fake panel: Yes replaces the project with the demo and shows Arrange,
// No keeps the project, read-only disables the button and never asks, dispose removes the listener.
async function p6DemoButton() {
  const { D } = await p6DemoApi();
  p6assert.equal(typeof D.attach, 'function', 'SynthStudioSpeechDemo.attach exists');
  const en = JSON.parse(p6Text('ui/lang/desktop/en.json'));
  const tr = (k) => en['synthStudio.' + k] || k;
  const harness = (answer, readonly) => {
    const calls = { confirm: [], replaced: null, arrange: 0 };
    const button = { disabled: false, closest: (sel) => (sel === '[data-rs-demo]' ? button : null) };
    const listeners = [];
    const panel = {
      addEventListener: (type, fn) => { listeners.push([type, fn]); },
      removeEventListener: (type, fn) => { const i = listeners.findIndex((l) => l[0] === type && l[1] === fn); if (i >= 0) listeners.splice(i, 1); },
      querySelectorAll: (sel) => (sel === '[data-rs-demo]' ? [button] : []),
      contains: (el) => el === button
    };
    let current = { name: 'Before', tracks: [] };
    const o = {
      tr, notice: () => {}, readonly: () => readonly, blocked: () => false,
      confirm: async (title, text) => { calls.confirm.push([title, text]); return answer; },
      replaceProject: async (proj) => { calls.replaced = proj; current = proj; },
      project: () => current,
      root: { querySelector: (sel) => (sel === '[data-work-tab="notes"]' ? { click: () => { calls.arrange++; } } : null) }
    };
    const api = D.attach(panel, o);
    const click = async () => {
      for (const [type, fn] of listeners.slice()) if (type === 'click') fn({ target: button, preventDefault() {} });
      await api.pending();
    };
    return { calls, api, click, button, listeners };
  };

  const yes = harness(true, false);
  await yes.click();
  p6assert.deepEqual(yes.calls.confirm, [[tr('rs_demo'), tr('rs_demo_confirm')]], 'Load demo song asks first');
  p6assert.ok(yes.calls.replaced && yes.calls.replaced.name === 'Retro Speech Demo', 'Yes loads the Retro Speech Demo');
  p6assert.equal(yes.calls.replaced.tracks.filter((t) => t.instrument === 'speech').length, 3);
  p6assert.equal(yes.calls.arrange, 1, 'Arrange is shown after loading');
  p6assert.equal(yes.button.disabled, false, 'the button is enabled again');
  yes.api.dispose();
  p6assert.equal(yes.listeners.length, 0, 'dispose removes the click listener');

  const no = harness(false, false);
  await no.click();
  p6assert.equal(no.calls.confirm.length, 1);
  p6assert.equal(no.calls.replaced, null, 'No keeps the project');
  p6assert.equal(no.calls.arrange, 0);

  const ro = harness(true, true);
  p6assert.equal(ro.button.disabled, true, 'read-only disables the button');
  await ro.click();
  p6assert.equal(ro.calls.confirm.length, 0, 'read-only never asks');
  p6assert.equal(ro.calls.replaced, null);
}
```

Replace the whole `async function p6Acceptance() { … }` with:

```js
async function p6Acceptance() {
  p6Keys();
  await p6Presets();
  await p6Demo();
  await p6DemoButton();
}
```

- [ ] **Step 2: Run it and see it fail** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`
Expected: exit code 1 with `Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\ui\js\desktop\apps\synth-studio-speech-demo.js'`.

- [ ] **Step 3: Implement** (maker-agent)

This is a new file, so no impact step is needed. Create `ui/js/desktop/apps/synth-studio-speech-demo.js`:

```js
// SPDX-License-Identifier: MIT
// Retro Speech Demo (Synth Studio Retro Speech plan 6, P17): an own composition in which the three speech
// chips sing English and German lyrics over drums, bass and chords. build() turns SONG into a validated v5
// project; attach() wires the Speech tab's "Load demo song" button. Bundle part of
// synth-studio-speech.bundle.js, placed before the panel. UMD, so the Node tests load it as well.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.SynthStudioSpeechDemo = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    const VERSION = 1;
    const BAR = 1920; // ticks per 4/4 bar at 480 ppq; build() checks it against SynthStudioModel.BAR

    // Notes are [pitch, start, duration, velocity], with ticks counted from the clip start.
    function eighths(pitch, bars, loud, soft) {
        const notes = [];
        for (let i = 0; i < bars * 8; i++) notes.push([pitch, i * 240, 60, i % 2 ? soft : loud]);
        return notes;
    }
    function everyBar(bars, pattern) {
        const notes = [];
        for (let bar = 0; bar < bars; bar++) {
            for (const [pitch, at, len, vel] of pattern) notes.push([pitch, bar * BAR + at, len, vel]);
        }
        return notes;
    }

    // Backing, four bars: Am | F | C | G.
    const ROOTS = [45, 41, 48, 43];
    const TRIADS = [[57, 60, 64], [53, 57, 60], [52, 55, 60], [55, 59, 62]];
    // Bass bar: [semitones above the root, start, duration, velocity].
    const BASS_BAR = [[0, 0, 420, 0.72], [0, 480, 200, 0.52], [12, 720, 200, 0.46], [0, 960, 420, 0.68], [0, 1440, 200, 0.52], [7, 1680, 200, 0.5]];

    const DRUMS_INTRO = [
        ...eighths(42, 4, 0.22, 0.15),
        ...everyBar(4, [[36, 0, 120, 0.45]]),
        [38, 7200, 120, 0.36], [38, 7440, 100, 0.44], [38, 7560, 100, 0.52]
    ];
    const DRUMS_BEAT = [
        ...eighths(42, 4, 0.26, 0.18),
        ...everyBar(4, [[36, 0, 120, 0.72], [38, 480, 120, 0.6], [36, 960, 120, 0.66], [36, 1200, 120, 0.48], [38, 1440, 120, 0.62]]),
        [46, 7440, 200, 0.32]
    ];
    const BASS = ROOTS.flatMap((rootPitch, bar) => BASS_BAR.map(([step, at, len, vel]) => [rootPitch + step, bar * BAR + at, len, vel]));
    const CHORDS = TRIADS.flatMap((triad, bar) => triad.map((pitch, i) => [pitch, bar * BAR, 1800, [0.4, 0.34, 0.36][i]]));

    // Lyrics: one syllable per note start; "-" fixes the breaks inside a word.
    // 7 syllables: count with me one two three four
    const COUNT_TEXT = 'count with me, one, two, three, four';
    const COUNT = [
        [57, 0, 420, 0.85], [60, 480, 420, 0.85], [64, 960, 840, 0.88],
        [60, 3840, 400, 0.85], [62, 4320, 400, 0.85], [64, 4800, 400, 0.85], [67, 5280, 1500, 0.9]
    ];
    // 15 syllables: hel lo I am your com pu ter / I can sing a song for you
    const HELLO_TEXT = 'hel-lo, I am your com-pu-ter. I can sing a song for you.';
    const HELLO = [
        [64, 0, 220, 0.85], [64, 240, 660, 0.88], [62, 960, 220, 0.82], [60, 1200, 220, 0.82], [62, 1440, 420, 0.85],
        [65, 1920, 220, 0.85], [64, 2160, 220, 0.85], [60, 2400, 1300, 0.88],
        [60, 3840, 220, 0.82], [62, 4080, 220, 0.82], [64, 4320, 420, 0.85], [62, 4800, 220, 0.82], [64, 5040, 660, 0.88],
        [62, 5760, 420, 0.85], [59, 6240, 1300, 0.88]
    ];
    // 16 syllables: Hal lo Welt ich bin ein Ro bo ter / Ich sin ge mit Strom und Licht
    const HALLO_TEXT = 'Hal-lo Welt, ich bin ein Ro-bo-ter. Ich sin-ge mit Strom und Licht.';
    const HALLO = [
        [57, 0, 220, 0.85], [60, 240, 420, 0.85], [64, 720, 600, 0.88], [64, 1440, 220, 0.82], [62, 1680, 220, 0.82],
        [60, 1920, 220, 0.82], [65, 2160, 420, 0.88], [64, 2640, 220, 0.85], [60, 2880, 900, 0.88],
        [64, 3840, 220, 0.85], [67, 4080, 420, 0.88], [64, 4560, 220, 0.85], [62, 4800, 220, 0.82], [64, 5040, 660, 0.88],
        [62, 5760, 420, 0.85], [59, 6240, 1300, 0.88]
    ];
    // 8 syllables, sung by all three chips in harmony: sing with me sing a long good bye
    const FINALE_TEXT = 'sing with me, sing a-long, good-bye';
    // The shared finale rhythm, one [start, duration] per syllable.
    const FINALE_RHYTHM = [[0, 420], [480, 420], [960, 840], [1920, 420], [2400, 220], [2640, 1080], [3840, 840], [4800, 2700]];
    // One pitch per syllable; an array is a chord that sings one syllable.
    function finale(pitches, velocity) {
        return pitches.flatMap((p, i) => (Array.isArray(p) ? p : [p]).map((pitch) => [pitch, FINALE_RHYTHM[i][0], FINALE_RHYTHM[i][1], velocity]));
    }
    const FINALE_TI99 = finale([57, 55, 57, 53, 55, 57, 55, 48], 0.86);
    const FINALE_SC01 = finale([64, 64, 60, 60, 60, 60, 64, 60], 0.84);
    const FINALE_AL2 = finale([69, 67, 64, 65, 64, 65, 67, [64, 67, 72]], 0.86);

    const SPEECH_MIX = { tone: 0.5, resonance: 0, drive: 0, attack: 0.01, release: 0.3, reverb: 0.14, delay: 0.06 };
    const SONG = {
        name: 'Retro Speech Demo',
        tempo: 100,
        bars: 16,
        master: { volume: 0.62, low: 1, mid: 0, high: 0.5, threshold: -16, ratio: 4, width: 1.04, plateSize: 0.5, plateDecay: 0.6, echoFeedback: 0.22, echoSync: '1/8' },
        tracks: [
            { name: 'Drums', instrument: 'drums-kit', volume: 0.55, pan: 0, params: { tone: 0.72, resonance: 0.1, drive: 0.16, attack: 0.002, release: 0.12, reverb: 0.05, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.25, drive: 0.2 }] },
            { name: 'Bass', instrument: 'bass-sub', volume: 0.5, pan: -0.05, params: { tone: 0.42, resonance: 0.24, drive: 0.18, attack: 0.006, release: 0.14, reverb: 0.02, delay: 0 }, inserts: [{ type: 'eq3', mix: 1, low: 2, mid: -1, high: 0, freq: 900 }] },
            { name: 'Chords', instrument: 'pad-analog', volume: 0.32, pan: 0.16, params: { tone: 0.5, resonance: 0.14, drive: 0.06, attack: 0.2, release: 0.6, reverb: 0.3, delay: 0.1 }, inserts: [{ type: 'chorus', mix: 0.4, rate: 0.6, depth: 0.4 }] },
            { name: 'TI-99', speech: { chip: 'ti99', speed: 1, glide: 0.02, vibratoDepth: 0.1, vibratoRate: 5, clock: 0 }, volume: 0.85, pan: -0.3, params: SPEECH_MIX },
            { name: 'Votrax', speech: { chip: 'sc01', speed: 1, glide: 0.04, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 }, volume: 0.8, pan: 0.3, params: SPEECH_MIX },
            { name: 'AL2', speech: { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.2, vibratoRate: 5.5, clock: 0 }, volume: 0.85, pan: 0, params: SPEECH_MIX }
        ],
        // Clip placements: track index, start bars, length in bars, name, notes, and for speech the text and language.
        clips: [
            { track: 0, bars: [0], length: 4, name: 'Intro beat', notes: DRUMS_INTRO },
            { track: 0, bars: [4, 8, 12], length: 4, name: 'Beat', notes: DRUMS_BEAT },
            { track: 1, bars: [4, 8, 12], length: 4, name: 'Bass', notes: BASS },
            { track: 2, bars: [0, 4, 8, 12], length: 4, name: 'Chords', notes: CHORDS },
            { track: 3, bars: [0], length: 4, name: 'Count', notes: COUNT, text: COUNT_TEXT, lang: 'en' },
            { track: 3, bars: [12], length: 4, name: 'Finale', notes: FINALE_TI99, text: FINALE_TEXT, lang: 'en' },
            { track: 4, bars: [8], length: 4, name: 'Hallo Welt', notes: HALLO, text: HALLO_TEXT, lang: 'de' },
            { track: 4, bars: [12], length: 4, name: 'Finale', notes: FINALE_SC01, text: FINALE_TEXT, lang: 'en' },
            { track: 5, bars: [4], length: 4, name: 'Hello', notes: HELLO, text: HELLO_TEXT, lang: 'en' },
            { track: 5, bars: [12], length: 4, name: 'Finale', notes: FINALE_AL2, text: FINALE_TEXT, lang: 'en' }
        ]
    };

    // SONG as a validated v5 project. options: { name, model } (model defaults to SynthStudioModel).
    function build(options) {
        const opts = options || {};
        const M = opts.model || root.SynthStudioModel;
        if (!M || typeof M.addTrack !== 'function' || typeof M.createClip !== 'function') throw new Error('SynthStudioModel is not loaded.');
        if (M.BAR !== BAR || M.PPQ !== 480) throw new Error('The Retro Speech Demo expects 480 ticks per quarter note.');
        const project = M.create(opts.name || SONG.name);
        project.tempo = SONG.tempo;
        const tracks = SONG.tracks.map((entry) => {
            const track = M.addTrack(project, entry.speech ? 'speech' : entry.instrument);
            track.name = entry.name;
            track.volume = entry.volume;
            track.pan = entry.pan;
            track.params = Object.assign({}, track.params, entry.params);
            if (entry.inserts) track.fx = { inserts: entry.inserts.map((spec) => M.insertSpec(spec.type, spec)) };
            if (entry.speech) track.speech = Object.assign({}, track.speech, entry.speech);
            return track;
        });
        for (const part of SONG.clips) {
            const track = tracks[part.track];
            for (const bar of part.bars) {
                const clip = M.createClip(track.instrument, bar * BAR);
                clip.name = part.name;
                clip.length = part.length * BAR;
                clip.notes = part.notes.map(([pitch, start, duration, velocity]) => ({ id: M.newID('note'), pitch, start, duration, velocity }));
                if (typeof part.text === 'string') clip.speech = { text: part.text, lang: part.lang };
                track.clips.push(clip);
            }
        }
        project.loop = { enabled: true, start: 0, end: SONG.bars * BAR };
        project.master = Object.assign({}, project.master, SONG.master);
        return M.validate(project);
    }

    // Wires every [data-rs-demo] button inside `panel` (delegated, so panel re-renders keep working).
    // `o` is the Speech tab's ViewContext (plan 0 section 4k): tr, confirm, replaceProject, project, root,
    // notice, readonly, blocked. Returns { load, sync, pending, dispose }.
    function attach(panel, o) {
        let busy = false;
        let disposed = false;
        let pending = Promise.resolve(false);
        const readonly = () => !!(o.readonly && o.readonly());
        const buttons = () => (panel && typeof panel.querySelectorAll === 'function' ? Array.from(panel.querySelectorAll('[data-rs-demo]')) : []);
        function sync() {
            const off = disposed || busy || readonly();
            for (const button of buttons()) button.disabled = off;
        }
        async function run() {
            if (disposed || readonly() || (o.blocked && o.blocked())) return false;
            busy = true;
            sync();
            try {
                const ok = typeof o.confirm === 'function' ? await o.confirm(o.tr('rs_demo'), o.tr('rs_demo_confirm')) : true;
                if (!ok || disposed) return false;
                const project = build({ name: o.tr('rs_demo_name') });
                await o.replaceProject(project);
                if (disposed) return false;
                const now = o.project();
                const loaded = !!now && now.name === project.name && now.tracks.filter((t) => t.instrument === 'speech').length === 3;
                const tab = loaded && o.root && typeof o.root.querySelector === 'function' ? o.root.querySelector('[data-work-tab="notes"]') : null;
                if (tab) tab.click();
                return loaded;
            } catch (error) {
                if (!disposed && typeof o.notice === 'function') o.notice(String((error && error.message) || error));
                return false;
            } finally {
                busy = false;
                if (!disposed) sync();
            }
        }
        function load() {
            if (busy) return pending;
            pending = run();
            return pending;
        }
        function onClick(event) {
            const target = event && event.target;
            const button = target && typeof target.closest === 'function' ? target.closest('[data-rs-demo]') : null;
            if (!button || (typeof panel.contains === 'function' && !panel.contains(button))) return;
            if (typeof event.preventDefault === 'function') event.preventDefault();
            load();
        }
        if (panel && typeof panel.addEventListener === 'function') panel.addEventListener('click', onClick);
        sync();
        return {
            load,
            sync,
            pending: () => pending,
            dispose() {
                disposed = true;
                if (panel && typeof panel.removeEventListener === 'function') panel.removeEventListener('click', onClick);
            }
        };
    }

    return { VERSION, SONG, build, attach };
});
```

- [ ] **Step 4: Run it and see it pass** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`
Expected:
- a line `p6 demo: TI-99/Count rms … peak … dBFS | … | AL2/Finale rms … peak … dBFS`, with six entries;
- then `synth-studio-speech: all checks passed`.

Record the `p6 demo:` line for Task 8.

There is one contingency, for maker-agent. It applies only if the single failing assertion is `<track>/<clip>: one syllable per note start (…)`. The message lists the syllables that plan 2's parser produced. Compare them with the comment above that clip's text, and fix the text only, never the notes:
- if the parser merged two sung syllables, add the missing `-` inside that word;
- if it split a one-syllable word into two (for example a German final `RX0`), write that word as inline phonemes with one vowel, for example `[D EY1 RX]` (amended 2026-12-16: was `[D EH1 RX]`; the engine now reads "der" as `D EY1 RX`, one syllable from its word list, so the example shows the form and no longer describes a split that happens for "der");
- update the syllable comment to match.

Re-run, then report the change in the commit message body. If an audibility or peak assertion fails, do not tune the demo: stop and report. Those checks test plans 1–3.

- [ ] **Step 5: GitNexus + commit** (maker-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-demo.js scripts/test-synth-studio-speech.mjs`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only`
Expected: exactly those two files.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the new file and the test file. A partial result is expected.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): Retro Speech Demo song, builder and demo button logic" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H --fixed-strings --grep "feat(speech): Retro Speech Demo song, builder and demo button logic"; $sha; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE`
Expected: a SHA, then `0`.

---

### Task 4: The "Load demo song" button in the Speech tab

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-speech.js` (plan 5 file): transport markup, `create()` body, `refresh()` and `dispose()` of the returned object.
- Modify: `ui/css/desktop-app-synth-studio-speech.css` (append the plan 6 section).
- Modify: `scripts/build-ui-bundles.js`: in the speech entry (after today's line 181), the demo part goes directly before `'ui/js/desktop/apps/synth-studio-speech.js'`.
- Regenerate: `ui/js/desktop/bundles/synth-studio-speech.bundle.js`
- Modify: `scripts/test-synth-studio-speech.mjs` (section `p6Acceptance`)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test** (maker-agent)

Insert directly above `async function p6Acceptance() {`:

```js
// The button is wired: the bundle lists the demo part right before the panel, the panel renders
// [data-rs-demo] and attaches, syncs and disposes the demo module, the CSS has the plan 6 section and
// the built bundle contains the demo part.
function p6Wiring() {
  const bundles = p6Text('scripts/build-ui-bundles.js');
  const at = bundles.indexOf("out: 'ui/js/desktop/bundles/synth-studio-speech.bundle.js'");
  p6assert.ok(at >= 0, 'the speech bundle entry exists');
  const entry = bundles.slice(at, bundles.indexOf(']', at));
  const parts = [...entry.matchAll(/'(ui\/js\/desktop\/apps\/[^']+)'/g)].map((m) => m[1]);
  p6assert.deepEqual(parts.slice(-2), ['ui/js/desktop/apps/synth-studio-speech-demo.js', 'ui/js/desktop/apps/synth-studio-speech.js'],
    'the demo part comes right before the panel');
  const panel = p6Text(P6_APPS + 'synth-studio-speech.js');
  p6assert.match(panel, /data-rs-demo/, 'the transport renders the Load demo song button');
  p6assert.match(panel, /'rs_demo'/, 'the button is labelled with rs_demo');
  p6assert.match(panel, /SynthStudioSpeechDemo\.attach\(/, 'the panel attaches the demo module');
  p6assert.match(panel, /rsDemo\?\.sync\(\)/, 'refresh() syncs the button');
  p6assert.match(panel, /rsDemo\?\.dispose\(\)/, 'dispose() disposes the demo module');
  p6assert.match(p6Text('ui/css/desktop-app-synth-studio-speech.css'), /\/\* ---- plan 6: demo ---- \*\//, 'the plan 6 CSS section exists');
  p6assert.ok(p6Text('ui/js/desktop/bundles/synth-studio-speech.bundle.js').includes('root.SynthStudioSpeechDemo = api'),
    'the built bundle contains the demo part');
}
```

Replace the whole `async function p6Acceptance() { … }` with:

```js
async function p6Acceptance() {
  p6Keys();
  await p6Presets();
  await p6Demo();
  await p6DemoButton();
  p6Wiring();
}
```

- [ ] **Step 2: Run it and see it fail** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: the demo part comes right before the panel`.

- [ ] **Step 3: Implement** (maker-agent)

GitNexus impact for the panel factory: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .`. `create` is generic and can resolve to the wrong file, so confirm by text search:
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui/js/desktop/apps/*.js -Pattern 'SynthStudioSpeech\.create\('`
Expected: the single caller in `synth-studio.js`, inside `ensureSpeech()`. Report the callers and the risk, and warn if the risk is HIGH or CRITICAL.

The edit below also changes `refresh()` and `dispose()` inside the same file. Both names are generic, so run the impact for each and confirm the real callers by text search:
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "refresh" --direction upstream --repo .`
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "dispose" --direction upstream --repo .`
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui/js/desktop/apps/synth-studio-speech.js -Pattern '\brefresh\b|\bdispose\b'`
Expected: the graph may resolve the names to other files. The text search shows the two definitions in the object `create` returns, and their callers are the host's `refresh`/`dispose` calls in `synth-studio.js`. Report the callers and the risk for each, and warn if the risk is HIGH or CRITICAL. Treat `UNKNOWN` as unresolved: confirm by the text search before going on.

**a) Panel (`ui/js/desktop/apps/synth-studio-speech.js`)**, three edits inside `create(section, o)`. `o` is the ViewContext; plan 0 names it `o`, so use plan 5's name if it differs. The file must stay under about 800 lines; these edits add five.

1. **Button markup.** Find the `data-rs-export` button inside `.ss-rs-transport`. Directly after that button, add the demo button. Build it by copying the export button's opening tag:
   - replace `data-rs-export` with `data-rs-demo`;
   - replace the label expression that uses `'rs_export_wav'` with the same expression using `'rs_demo'`;
   - keep its `class` and `type` attributes.

   With plan 0's template markup, the result looks like this. Here `ss-rs-btn` stands for whatever class the export button carries:
   ```js
   <button type="button" class="ss-rs-btn" data-rs-demo>${esc(tr('rs_demo'))}</button>
   ```
   If plan 5 builds the transport with `document.createElement`, clone the statements that create the export button into a new `demoButton`:
   - set `demoButton.dataset.rsDemo = ''` instead of the export data attribute;
   - set `demoButton.textContent = tr('rs_demo')` (plan 5's local `tr` helper);
   - append it directly after the export button.
2. **Attach.** Directly after the statement that creates or finds the panel root element (the element with class `ss-rs`), add:
   ```js
           const rsDemo = globalThis.SynthStudioSpeechDemo ? globalThis.SynthStudioSpeechDemo.attach(panel, o) : null;
   ```
   Here `panel` stands for plan 5's variable that holds the `.ss-rs` element. Use plan 5's name; this is the only substitution in this step.
3. **Refresh and dispose.** In the object that `create` returns:
   - add `rsDemo?.sync();` as the last line of `refresh()`;
   - add `rsDemo?.dispose();` as the first line of `dispose()`.

**b) CSS.** First check: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/css/desktop-app-synth-studio-speech.css; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report. Then append at the end of `ui/css/desktop-app-synth-studio-speech.css`:

```css

/* ---- plan 6: demo ---- */
.ss-rs-transport [data-rs-demo] { margin-left: auto; }
.ss-rs-transport [data-rs-demo]:disabled { opacity: 0.45; cursor: default; }
```

**c) Bundle entry (`scripts/build-ui-bundles.js`, shared and dirty).** In the entry whose `out` is `'ui/js/desktop/bundles/synth-studio-speech.bundle.js'`, insert one line directly above `'ui/js/desktop/apps/synth-studio-speech.js'`:

```js
      'ui/js/desktop/apps/synth-studio-speech-demo.js',
```

Keep the entry's indentation. The panel line stays last and keeps having no trailing comma.

**d) `keep-hunk.mjs`.** Check: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Test-Path C:\disposable\speech\keep-hunk.mjs`. If it prints `False`, write `C:\disposable\speech\keep-hunk.mjs` with this exact content from plan 0, section 5:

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

**e) Build the bundles.** Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui`
Expected: exit code 0. Other bundles may be rewritten. Leave them unstaged.

- [ ] **Step 4: Run it and see it pass** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; node scripts/test-synth-studio-registration.mjs; npm run check:ui`
Expected:
- `synth-studio-speech: all checks passed`;
- the registration test exits 0;
- `check:ui` exits 0. If it fails only on a bundle that is not `synth-studio-speech.bundle.js`, note it and go on (plan 0, section 5).

- [ ] **Step 5: GitNexus + commit** (maker-agent)

Stage the panel, the CSS, the bundle and the test file:
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech.js ui/css/desktop-app-synth-studio-speech.css ui/js/desktop/bundles/synth-studio-speech.bundle.js scripts/test-synth-studio-speech.mjs`

Stage the bundle script. Check: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/build-ui-bundles.js; $LASTEXITCODE`. The file is dirty from another session, so this prints `1`. Stage only this plan's hunk:
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\keep-hunk.mjs scripts/build-ui-bundles.js "synth-studio-speech" C:\disposable\speech\own.patch`
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git apply --cached C:\disposable\speech\own.patch`
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached -- scripts/build-ui-bundles.js`. It must show exactly one added line, `'ui/js/desktop/apps/synth-studio-speech-demo.js',`. If the hunk also holds foreign lines, run `git restore --staged -- scripts/build-ui-bundles.js` (this only unstages), stop and report.

If the check printed `0` (clean), use `git add -- scripts/build-ui-bundles.js` instead.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only`
Expected: exactly these five files:
- `scripts/build-ui-bundles.js`;
- `scripts/test-synth-studio-speech.mjs`;
- `ui/css/desktop-app-synth-studio-speech.css`;
- `ui/js/desktop/apps/synth-studio-speech.js`;
- `ui/js/desktop/bundles/synth-studio-speech.bundle.js`.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the panel's `create` among the changed symbols. A partial result is expected.
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): Load demo song button in the Speech tab" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H --fixed-strings --grep "feat(speech): Load demo song button in the Speech tab"; $sha; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE`
Expected: a SHA, then `0`.

---

### Task 5: Browser test, the final `SPEECH` extension

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go`. Insert directly above the line `// ---- SPEECH end ----`. Plans 4 and 5 put the `SPEECH` block after `// ---- SID end ----`, which is line 879 at `4d71cdc68`.
- Test: `TestDesktopSynthStudioBrowser` (the controller runs it)

The block:
- loads the demo through the button and checks that Arrange is shown;
- checks that the six speech clips on ti99, sc01 and al2 become `ready` within 60 s, are audible and peak at or below −1 dBFS;
- checks that the presets menu lists all eight presets;
- speaks the German preset `computer-de` and checks the peak.

The Perform check at browser test line 395 runs before the demo is loaded; no check after the SPEECH block reads tracks by index.

The block declares its own `rsWait` in a nested scope. If plans 4/5 already declared an `rsWait` in the enclosing scope, this one shadows it, which Go allows. `fmt` is already imported.

- [ ] **Step 1: Write the browser-test block** (maker-agent)

Check that the file is clean: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/desktop_synth_studio_browser_test.go; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report.

GitNexus impact: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .`. Expected: no callers (a test entry point). Confirm with `Select-String -Path ui/*.go -Pattern 'TestDesktopSynthStudioBrowser\('`, which should show only the definition. Risk: LOW.

Insert directly above `// ---- SPEECH end ----`. This is Go, tab-indented one level as in the surrounding test body:

```go
	// Plan 6: "Load demo song" asks, loads the Retro Speech Demo and shows Arrange; its six speech clips on
	// ti99, sc01 and al2 render within 60 s; the presets menu lists all eight presets; a German one speaks.
	{
		rsWait := func(name, cond string, seconds int) {
			t.Helper()
			check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+`+fmt.Sprint(seconds*1000)+`;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,100))}return ok()}`)
		}
		page.MustElement("[data-work-tab=speech]").MustClick()
		rsWait("Speech demo: the tab is ready", `!!document.querySelector('.ss-rs[data-rs-ready]')&&!document.querySelector('[data-speech-panel]').hidden`, 60)
		check("Speech demo: the transport offers Load demo song", `()=>{const b=document.querySelector('.ss-rs .ss-rs-transport [data-rs-demo]');return !!b&&!b.disabled&&b.textContent.trim()==='Load demo song'}`)
		page.MustElement(".ss-rs [data-rs-demo]").MustClick()
		rsWait("Speech demo: the project is the Retro Speech Demo", `(()=>{const p=synthInstance().project();return p.name==='Retro Speech Demo'&&p.version===5&&p.tracks.filter(t=>t.instrument==='speech').map(t=>t.speech.chip).join(',')==='ti99,sc01,al2'})()`, 30)
		rsWait("Speech demo: Arrange is shown after loading", `document.querySelector('[data-speech-panel]').hidden===true`, 10)
		rsWait("Speech demo: the six speech clips are ready within 60 s", `(()=>{const p=synthInstance().project(),tm={tempo:p.tempo,ppq:p.ppq},st=p.tracks.filter(t=>t.instrument==='speech').flatMap(t=>t.clips.map(c=>SynthStudioSpeechHost.clips.state(t,c,tm)));return st.length===6&&st.every(s=>s==='ready')})()`, 60)
		check("Speech demo: every speech clip is audible and peaks at or below -1 dBFS", `()=>{const p=synthInstance().project(),tm={tempo:p.tempo,ppq:p.ppq};return fixtureErrors.length===0&&p.tracks.filter(t=>t.instrument==='speech').every(t=>t.clips.every(c=>{const b=SynthStudioSpeechHost.clips.buffer(t,c,tm);if(!b)return false;const d=b.getChannelData(0);let m=0;for(let i=0;i<d.length;i++)m=Math.max(m,Math.abs(d[i]));return m>0.01&&m<=0.8913}))}`)
		page.MustElement("[data-work-tab=speech]").MustClick()
		rsWait("Speech demo: the tab edits free text after the demo", `!document.querySelector('[data-speech-panel]').hidden&&document.querySelector('.ss-rs').dataset.rsTarget==='free'`, 10)
		check("Speech demo: the presets menu lists the eight presets in order", `()=>[...document.querySelectorAll('.ss-rs [data-rs-presets] option')].map(o=>o.value).filter(Boolean).join(',')==='greeting,countdown,alphabet,weather,computer-de,robot-de,numbers,goodbye'`)
		page.MustEval(`()=>{const s=document.querySelector('.ss-rs [data-rs-presets]');s.value='computer-de';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.ss-rs').dataset.rsPeak='0'}`)
		rsWait("Speech demo: the German preset fills the text and selects German", `/Computer/.test(document.querySelector('.ss-rs [data-rs-text]').value)&&document.querySelector('.ss-rs [data-rs-lang="de"]').getAttribute('aria-pressed')==='true'`, 10)
		page.MustElement(".ss-rs [data-rs-speak]").MustClick()
		rsWait("Speech demo: the German preset is audible", `Number(document.querySelector('.ss-rs').dataset.rsPeak)>0.01`, 30)
		rsWait("Speech demo: speaking ends", `document.querySelector('.ss-rs').dataset.rsState==='idle'`, 30)
		check("Speech demo: no browser errors", `()=>fixtureErrors.length===0`)
	}
```

- [ ] **Step 2: Compile it** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui`
Expected: no output (exit code 0). `go vet` type-checks the test file, so a compile error shows up here.

- [ ] **Step 3: Static check that nothing else changed** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --stat -- ui/desktop_synth_studio_browser_test.go`
Expected: one file, about 25 insertions and no deletions.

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
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($f in 'en','de') { $j = Get-Content "ui/lang/desktop/$f.json" -Raw -Encoding UTF8 | ConvertFrom-Json; foreach ($k in 'mode_speech','rs_instrument','rs_target_free','rs_target_clip','rs_new_track','rs_presets','rs_strip','rs_speak','rs_stop','rs_export_wav','rs_keys','rs_clip_open','rs_demo') { "$f $k = $($j."synthStudio.$k")" } }`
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
- The drafts below use the plan 0 English values. The German drafts use these expected German values: **Sprache** (`mode_speech`), **Retro Speech** (`rs_instrument`), **Freier Text** (`rs_target_free`), „Bearbeite: <Spur> · <Clip>“ (`rs_target_clip`, with `{track}`/`{clip}` written as `<Spur>`/`<Clip>`), **Neue Sprachspur** (`rs_new_track`), **Vorlagen** (`rs_presets`), **Silben** (`rs_strip`), **Sprechen** (`rs_speak`), **Stopp** (`rs_stop`), **WAV exportieren** (`rs_export_wav`), **Testtastatur** (`rs_keys`), **Im Sprach-Tab öffnen** (`rs_clip_open`) and **Demosong laden** (`rs_demo`).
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
  strip, a test keyboard and the "Retro Speech Demo", and speech tracks whose note clips sing their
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
- **Speak**, **Stop**, **Export WAV** (the spoken text as 44.1 kHz 16-bit mono) and **Load demo song**;
- a two-octave test keyboard; the computer keys map as in the Tracker and SID Studio, and each note
  sings the next syllable.

Space speaks or stops, and Esc stops. Without a selected speech clip the tab edits its own free text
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
- Live notes on a speech track (computer keyboard or MIDI) sing the selected clip's text, or the
  tab's free text, one syllable per note; the syllable cursor resets after two seconds without notes.
- MIDI export writes speech tracks with General MIDI program 54 ("Synth Voice").

**Demo.** **Load demo song** asks first, then replaces the project with the "Retro Speech Demo" and
shows Arrange. It is an own composition in A minor at 100 BPM over 16 bars: the TI-99 counts in, the
AL2 sings "hel-lo, I am your com-pu-ter", the SC-01A answers in German with "Hal-lo Welt, ich bin
ein Ro-bo-ter", and all three sing the finale over drums, bass and chords. The header **Demo** button
still loads "Neon Sketch".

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
Desktop window keeps it running. **Load demo song** in the Speech tab loads the "Retro Speech Demo" (see
[Retro Speech](#retro-speech)).
```

m) Line 44: replace `## The Eight Workspace Modes` with `## The Nine Workspace Modes`. Line 46: replace `Switch between eight focused, viewport-locked workbenches from the header mode bar:` with `Switch between nine focused, viewport-locked workbenches from the header mode bar:`.

n) After line 57 (the `| **SID** |` row), insert:

```markdown
| **Speech** | Retro Speech: three emulated speech chips (TI-99/4A, Votrax SC-01A, SPO256-AL2) speak and sing English and German text, with presets, a syllable strip, a test keyboard and the "Retro Speech Demo"; see [Retro Speech](#retro-speech). |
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
- **Speak**, **Stop**, **Export WAV** (the spoken text as a 44.1 kHz 16-bit mono file) and **Load demo song**.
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

**The demo.** **Load demo song** asks first, then replaces the current project with the "Retro Speech Demo" and shows
Arrange. It is a 16-bar song in A minor at 100 BPM: the TI-99 counts in, the AL2 sings "Hello, I am your computer",
the Votrax answers in German ("Hallo Welt, ich bin ein Roboter"), and all three sing the finale over drums, bass and
chords. The **demo** button in the header still loads "Neon Sketch".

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
weiter. **Demosong laden** im Tab **Sprache** lädt die „Retro Speech Demo“ (siehe [Retro Speech](#retro-speech)).
```

x) Line 45: replace `## Die acht Arbeitsmodi` with `## Die neun Arbeitsmodi`. Line 47: replace `Über die Modus-Tabs im Kopf wechselst du ohne langes Scrollen zwischen den acht fokussierten Arbeitsbereichen:` with `Über die Modus-Tabs im Kopf wechselst du ohne langes Scrollen zwischen den neun fokussierten Arbeitsbereichen:`.

y) After line 58 (the `| **SID** |` row), insert:

```markdown
| **Sprache** | Retro Speech: drei emulierte Sprachchips (TI-99/4A, Votrax SC-01A, SPO256-AL2) sprechen und singen deutschen und englischen Text, mit Vorlagen, Silbenleiste, Testtastatur und der „Retro Speech Demo“; siehe [Retro Speech](#retro-speech). |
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
  **Demosong laden**.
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

**Die Demo.** **Demosong laden** ersetzt nach einer Rückfrage das aktuelle Projekt durch die „Retro Speech Demo“ und
zeigt Arrange. Sie ist ein Song über 16 Takte in a-Moll mit 100 BPM: Der TI-99 zählt ein, der AL2 singt „Hello, I am
your computer“, der Votrax antwortet auf Deutsch („Hallo Welt, ich bin ein Roboter“), und im Finale singen alle drei
über Schlagzeug, Bass und Akkorden. Die Schaltfläche **Demosong** im Kopf lädt weiterhin „Neon Sketch“.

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
- The bundle `synth-studio-speech.bundle.js` concatenates `-voice.js`, `-strip.js`, `-keys.js`, `-demo.js` (`SynthStudioSpeechDemo`: the Retro Speech Demo and the "Load demo song" button) and the panel `synth-studio-speech.js` last; `PRESETS` lives in the panel.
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
- Tests live in `test-synth-studio-speech.mjs`, one `p<plan>` section per plan (`p6Acceptance` holds the demo render check and the `rs_*` i18n audit), and run with `npm run test:synth-studio`.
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

The audit is modelled on SID plan 6 Task 9 (plan 0, section 4l). It covers every `rs_*` key that `synth-studio.js`, `synth-studio-editor.js` and all `synth-studio-speech*.js` files use. It also covers the keys built at run time: `'rs_chip_' + chip` for the three chips and `'rs_preset_' + id` for the eight presets. The checks:
- the key exists and is not empty in all 16 languages;
- placeholders survive;
- a non-English value is not a copy of the English one. Exceptions: `rs_chip_ti99`, `rs_chip_sc01`, `rs_chip_al2`, `rs_preset_computer_de` and `rs_demo_name`. As in SID, only English values with two or more words of three or more letters are checked;
- no `synthStudio.*` value still names Alt+1–8.

The 12 wasm export names (`SynthStudioSpeechAbi.EXPORT_NAMES`, 4b) also start with `rs_` and are excluded.

- [ ] **Step 1: Write the test** (maker-agent)

Insert directly above `async function p6Acceptance() {`:

```js
// Plan 0 section 4l: values that may equal the English text (chip names, the German preset title, the song title).
const P6_SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_preset_computer_de', 'rs_demo_name']);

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
  await p6Demo();
  await p6DemoButton();
  p6Wiring();
  await p6I18nAudit();
}
```

- [ ] **Step 2: Run it** (test-agent)

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs`
Expected: `p6 i18n audit: <n> rs_* keys in 16 languages`, with n at least 57 (18 + 29 + 10 keys from plans 4–6), then `synth-studio-speech: all checks passed`.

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
- item 9: the `p6 demo:` line shows six clips, each with RMS above −40 dBFS and a peak at or below −1.0 dBFS;
- item 11: the `p6 i18n audit:` line is printed (the audit passed, with no Alt+1–8 left);
- item 5: `build:ui` and `check:ui` exit 0, and `git status` prints nothing for the speech bundle. If `check:ui` fails only on a bundle that is not the speech bundle, note it and go on.

Record the `p6 demo:` and `p6 i18n audit:` lines in the report.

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
- the plan 6 demo checks: three speech tracks on ti99, sc01 and al2 ready within 60 s.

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
   - The demo's German line "Hallo Welt, ich bin ein Roboter" is understandable.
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
   - **Load demo song** asks first; No keeps the project.
   - Yes loads the "Retro Speech Demo" and switches to Arrange. The song plays through and loops.
   - The three chips are clearly audible over the backing, the levels are balanced, and nothing clips.
6. **Tab and shortcuts.**
   - `Alt+9` opens the Speech tab, and the global transport is hidden. Space speaks or stops; Esc stops.
   - Starting Arrange, Strudel, RB-338, the Tracker or SID Studio stops Speak, and the other way round.
7. **Arrange.**
   - A speech clip shows the start of its text.
   - The clip bar's text field and language switch re-render the clip.
   - **Open in Speech tab** opens it in clip mode, and undo restores a text change.
8. **Persistence.** Save the project, reload the page and reopen it. The speech clips render again and play.
9. **Read-only Desktop mode.** **Load demo song** is disabled, and the tab cannot change the project.
10. **Languages.**
    - Switch the Desktop language to German. The tab, the presets menu, the demo button and its question are translated.
    - Spot-check a third language, for example Japanese.
11. **Docs.** The guide section "Retro Speech (speech chips)" and the manual chapter section "Retro Speech" (en/de) read correctly, and the table-of-contents links work.

## Self-review

Spec coverage (plan 0 section 2, row 6, and the spec sections plan 6 owns, mapped to tasks):
- Spec 11.2 and P17 (the demo song, an own composition with three speech tracks over a backing, English and German lyrics, the Node render check): Task 3 (data, `build`, render check), Task 4 (button in the Speech tab, bundle part), Task 5 (browser).
- Spec 11.3 and P18 (about eight presets, `PRESETS` in the panel, seven added): Task 2; labels in Task 1.
- Plan 0 section 4l plan 6 keys (10): Task 1. The i18n audit (D12, section 4l): Task 7.
- Spec 13.9 docs (`synth-studio.md`, en/de manual with nine workspace modes, `ui/js/desktop/apps/AGENTS.md`, `scripts/AGENTS.md`): Task 6.
- Spec 15 browser block ("open the Speech tab, Speak a preset and check the peak") and plan 0 section 8 item 6 ("Demo: three speech tracks become ready within 60 s"): Task 5.
- Plan 0 section 5, `p6Acceptance` (demo audible and at or below −1 dBFS, the i18n audit, presets parse without errors): Tasks 1–4 and 7.
- Plan 0 section 8, items 1–14: Task 8 steps 2–8 and the Manual checklist (item 14).

Placeholder scan: done.
- Every code step shows complete code.
- Plan 5's file does not exist yet. Its edits name exact anchors (`PRESETS`/`greeting`, the `data-rs-export` button, the `.ss-rs` element, `refresh()`, `dispose()`). The rules are deterministic transformations; the only substitution is plan 5's variable name for the `.ss-rs` element.
- Task 7 Step 3 and the Task 3 syllable contingency are conditional by design. They name the exact files, shapes and commands.

Name consistency: checked against plan 0.
- `SynthStudioSpeechDemo`, `synth-studio-speech-demo.js`, `[data-rs-demo]`, `.ss-rs-transport`, `.ss-rs[data-rs-ready]`, `data-rs-peak`, `data-rs-state`, `data-rs-target`, `[data-rs-presets]`, `[data-rs-text]`, `[data-rs-lang]`, `[data-rs-speak]`, `[data-speech-panel]`;
- keys `rs_preset_*`, `rs_demo`, `rs_demo_confirm`, `rs_demo_name`; preset ids `greeting`, `countdown`, `alphabet`, `weather`, `computer-de`, `robot-de`, `numbers`, `goodbye`;
- `SynthStudioSpeechHost.clips.state/buffer(track, clip, timing)`, `SynthStudioSpeechAbi.EXPORT_NAMES`, `SynthStudioSpeechChips.IDS`, `Worker.renderRequest(engine, roms, req)`, `Score.sing`/`speak`, `Lexicon.openDictionary`/`createGerman`, `Ti99.prepare`;
- the ViewContext fields `tr`, `confirm`, `replaceProject`, `project`, `root`, `notice`, `readonly`, `blocked`;
- the Node section `p6Acceptance`, the browser markers `// ---- SPEECH ----` and `// ---- SPEECH end ----`, and the helper name `rsWait`.

## Notes for the controller

Deviations from plan 0 or the spec, with reasons:
- **The button wiring lives in the demo module.** `SynthStudioSpeechDemo.attach(panelRoot, o)` (new in plan 6) uses a delegated click on the panel root:
  - plan 5's panel gets only five lines: the markup, the attach line, `rsDemo?.sync()` and `rsDemo?.dispose()`;
  - the button keeps working when plan 5 re-renders its markup;
  - the logic is testable in Node without a DOM.
- **After a successful load, the button switches to Arrange** (new in plan 6). It clicks `[data-work-tab="notes"]` on the app root, the same pattern as the `notes` hand-off in `loadProject`-style code at `synth-studio.js:530` (checked 2026-12-16; the SID hand-off is at `synth-studio.js:248`). The user lands where the song can be played.
- **The confirm uses `rs_demo` as its title.** Plan 0 defines `rs_demo_confirm` but no title key. A dirty, unnamed project can still get the storage guard's own save prompt afterwards. That is a different question, and it is deliberately kept.
- **The copy rule of the i18n audit follows SID.** Only English values with two or more words of three or more letters are checked, besides plan 0's five exceptions. Strictly, plan 0's wording would also flag single words that equal the English, such as German and French "Alphabet" or German "Countdown". These are correct translations. The merge script uses the same rule.
- **Acceptance item 7 also runs the two `./ui` i18n guards** (`TestDesktopUsedI18nKeysExistInAllLanguages`, `TestDesktopAuditedI18nKeysAndPlaceholders`). They are cheap and prove that the 16 files still parse.
- **`synth-studio.md` "Modes and controls"** said "five modes". Task 6 makes it nine and adds the four missing bullets.
- **Demo lyrics.** The German verse is on the SC-01A. The finale is English on all three chips in harmony, so the syllable counts are fixed for the render check. The spec's example line "ich bin der Ro-bo-ter" became "ich bin ein Ro-bo-ter": "der" risks a syllabic `RX0` in the German rules, which would add a syllable. (amended 2026-12-16: this no longer holds for "der". The word list reads it as one syllable, `D EY1 RX`, so "ich bin der Ro-bo-ter" would keep the same count as "ich bin ein Ro-bo-ter". The text stays as it is.)
- **Size gate.** "speech.wasm < 250 KB" is checked as below 256,000 bytes (250 KiB). Task 8 reports the exact size, so the controller can apply plan 1's own reading if it differs.
- **Review fixes applied (2026-12-10).**
  - The Worker's IIFE-scoped ABI is set only by `handlers.init`, so `p6Realm` and `render-phrases.mjs` call `handlers.init({ type: 'init', abiUrl: '' })` after loading the files and assert the reply `ready` (precedent: SID plan 6). `postMessage` in the realm records replies.
  - `Score.sing` gets `units: parsed.units` (plan 3 reads `units` so a `_` unit stays one slot).
  - `p6Speech` loads `synth-studio-demo-songs.js` (plan 4 Task 0) after the model, because `SynthStudioModel.demo()` and `template()` look it up at call time. Plan 6's own code does not call them today.
  - No `tracks[1]` constraint exists any more: the Perform check (browser test line 395) runs before the demo loads, and no check after the SPEECH block reads tracks by index.
  - Task 4 runs GitNexus impact for `refresh` and `dispose` as well as `create`; the button label uses plan 5's local `esc(tr(...))`; the browser test dispatches only `change` on the presets menu.
- **Browser deadline.** The page has one 300 s deadline for the whole run. Task 5 Step 5 has a defined contingency (420 s, own commit) in case the added speech blocks push the run past it.

Contracts added (new in plan 6):
- `SynthStudioSpeechDemo` (UMD, `root.SynthStudioSpeechDemo`):
  - `VERSION` (1);
  - `SONG` (`{ name, tempo: 100, bars: 16, master, tracks, clips }`);
  - `build({ name?, model? })` returns a validated v5 project;
  - `attach(panel, o)` returns `{ load(), sync(), pending(), dispose() }`.
- The demo's track layout `[Drums, Bass, Chords, TI-99, Votrax, AL2]`, kept as a convention. Nothing depends on `tracks[1]`: the Perform check (browser test line 395) runs before the demo is loaded, and no check after the SPEECH block reads tracks by index.
- The panel variable `rsDemo`; the CSS section `/* ---- plan 6: demo ---- */`.
- Test names:
  - helpers and constants: `p6Text`, `p6Bytes`, `p6Db`, `p6Realm`, `p6Speech`, `p6DemoApi`, `P6_SAME_OK`, `P6_PRESET_IDS`, `P6_CEILING`, `P6_AUDIBLE`;
  - checks: `p6Keys`, `p6Presets`, `p6Demo`, `p6DemoButton`, `p6Wiring`, `p6I18nAudit`.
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
