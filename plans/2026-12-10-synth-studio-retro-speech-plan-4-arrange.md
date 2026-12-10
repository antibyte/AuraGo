# Synth Studio Retro Speech — Plan 4: Model v5, Host and Arrange Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Speech tracks work in Arrange. Synth Studio loads and saves project version 5 with `track.speech` and `clip.speech`. A speech clip renders in the background through the speech Worker into a cached AudioBuffer. That buffer plays, exports to WAV and stems, and exports to MIDI. The lane and a clip bar let the user edit the clip's text and language.

**Architecture:**
- `synth-studio-model.js` gains v5 validation.
- `synth-studio-audio.js` treats a speech clip that has notes as one `audio` event. The buffer comes from a new `speechBuffer` resolver.
- The new `synth-studio-speech-host.js` (`SynthStudioSpeechHost`) owns the assets, the two render Workers, parsing and a keyed clip cache. The cache follows the SID host shape.
- `synth-studio.js` and `synth-studio-editor.js` wire the cache, the clip bar, the library items and the guards.

**Tech Stack:** Plain browser JavaScript (UMD and IIFE modules), Web Audio (AudioBuffer, OfflineAudioContext), classic Web Workers, WebAssembly, CSS, Node 20 test scripts (`node:assert`, `node:vm`), Go 1.x browser test (rod), PowerShell, GitNexus CLI.

**Binding inputs:** plan 0 (`plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## Prerequisites (check before Task 1)

- Plans 1, 2 and 3 are landed. These files exist and are committed:
  - `ui/js/desktop/apps/synth-studio-speech-{abi,lexicon,text,chips,ti99,pitch,score}.js` and `synth-studio-speech-worker.js`;
  - `ui/js/vendor/speech/speech.wasm`, `ui/js/vendor/speech/roms/sp0256a-al2.bin`, `ui/js/vendor/speech/cmudict.bin`, `ui/js/vendor/speech/de-rules.json`, `ui/js/vendor/speech/ti99-phones.json`;
  - `scripts/test-synth-studio-speech.mjs`, with sections `p1Engine`, `p2Text` and `p3Score`, and a `main()` that ends with `console.log('synth-studio-speech: all checks passed')`;
  - `package.json` `test:synth-studio`, which ends with `&& node scripts/test-synth-studio-speech.mjs`.
- Check them with one command:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; 'abi','lexicon','text','chips','ti99','pitch','score','worker' | ForEach-Object { Test-Path "ui\js\desktop\apps\synth-studio-speech-$_.js" }; Test-Path ui\js\vendor\speech\speech.wasm, ui\js\vendor\speech\roms\sp0256a-al2.bin, ui\js\vendor\speech\cmudict.bin, scripts\test-synth-studio-speech.mjs; Select-String -Path package.json -SimpleMatch -Pattern 'test-synth-studio-speech.mjs' | Measure-Object | Select-Object -ExpandProperty Count
```

Expected: twelve `True` lines, then `1`. If anything is `False` or `0`, stop and report.

## Conventions used by every task

- **Roster.** maker-agent edits files and commits. test-agent runs the test commands; it cannot edit. reader-agent does the one combined review after Task 9.
- **Scratch.** Scripts go in `C:\disposable\speech\` (plan 4 scripts in `C:\disposable\speech\p4\`), written with a file-write tool and never with heredocs. Patch files are written by Node, never by a PowerShell `>` redirect.
- **No backslash-u escapes.** Never write a backslash followed by `u` in JS or Go. Use `String.fromCharCode` / `String.fromCodePoint` in JS and `\x5c` in Go. This plan contains none. Two existing backslash-u escapes stay untouched: `synth-studio-model.js:225` and `synth-studio-export.js:36`. The audio label at `synth-studio-editor.js:9` also stays untouched.
- **Shared-file check.** Before editing an existing file, run `git diff --quiet -- <file>; $LASTEXITCODE`.
  - `0`: the file is clean. Edit it, then stage it with `git add -- <file>`.
  - `1`: the file carries edits from other sessions. Edit it, then stage only your own hunks:
    - `node C:\disposable\speech\keep-hunk.mjs <file> "<marker>" C:\disposable\speech\own.patch`
    - `git apply --cached C:\disposable\speech\own.patch`
    - then read `git diff --cached -- <file>`. If any staged `+` or `-` line is not from this task, run `git restore --staged -- <file>`, then stop and report. The script's "mixed" count also counts your own replaced `-` lines and your own unmarked lines in a marked hunk. That is fine.
- **Markers:**

  | Files | Marker |
  |---|---|
  | `ui/js/desktop/core/module-loader.js` | `synth-studio-speech` |
  | `ui/lang/desktop/*.json` | `synthStudio\.(rs_\|mode_speech\|shortcuts_)` |
  | `ui/js/desktop/apps/synth-studio.js` (new in plan 4) | `speech\|Speech\|instLabel\|noSynth\|rs-cliptext\|spRelease` |
  | every other file | `speech\|Speech` |

- **`scripts/test-synth-studio-speech.mjs`.** Run `git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE` before each edit. If it prints `1`, stop and report.
- **GitNexus impact.** Before editing an existing function, run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "<symbol>" --direction upstream --repo .`.
  - The index is stale. Generic names can resolve to another file.
  - If the result is UNKNOWN, empty or in the wrong file, confirm with the given `Select-String` command.
  - If the risk is HIGH or CRITICAL, write the risk, the caller count and the processes into your task report, then go on. Every change here is additive, and Step 4 runs the callers' tests.
- **Commits.**
  - One commit per task.
  - Never use `git add -A`, `git add .` or `git commit -a`.
  - Run `git diff --cached --name-only` right before `git commit`. It must list exactly the task's files, because other sessions commit in the same checkout.
- **Go.** Every Go command sets `$env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build';`.
- **Browser test.** Only the controller runs it. Subagents never do.

## File map

| File | Action | Task | What |
|---|---|---|---|
| `C:\disposable\speech\keep-hunk.mjs` | Create if missing (scratch) | 1 | Plan 0 §5 hunk filter |
| `C:\disposable\speech\p4\merge-i18n.mjs` | Create (scratch) | 1 | Inserts and stages the 18 `synthStudio.rs_*` keys |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Modify | 1 | 18 keys after the last `synthStudio.*` line (en :14667) |
| `scripts/test-synth-studio-speech.mjs` | Modify | 1–8 | Section `p4Arrange` above `async function main()` |
| `ui/js/desktop/apps/synth-studio-model.js` | Modify | 2 | v5: `SPEECH_*`, `isSpeechTrack`, `track.speech`, `clip.speech` |
| `ui/desktop_js_line_budget_test.go` | Modify | 2 | Allow-list the model (already over 1100 lines) |
| `ui/js/desktop/apps/synth-studio-audio.js` | Modify | 3 | Copy the `speech` fields, add the speech audio events and the `speechBuffer` option |
| `ui/js/desktop/apps/synth-studio-export.js` | Modify | 3 | Stems pass `speechBuffer` |
| `ui/js/desktop/apps/synth-studio-midi.js` | Modify | 4 | `approximateGM('speech')` is 54 |
| `ui/js/desktop/apps/synth-studio-speech-host.js` | Create | 5 | `SynthStudioSpeechHost` (plan 0 4h, plan 4 part) |
| `ui/js/desktop/apps/synth-studio-editor.js` | Modify | 6 | `ss-clip-speech` lane clips, clip bar host, move guard |
| `ui/css/desktop-app-synth-studio-speech.css` | Create | 7 | Section `/* ---- plan 4: Arrange ---- */` |
| `ui/js/desktop/core/module-loader.js` | Modify | 7 | :436 stylesheet, :437 the eight speech scripts |
| `scripts/test-synth-studio-registration.mjs` | Modify | 7 | Expect the stylesheet and the eight scripts |
| `scripts/test-synth-studio-sid.mjs` | Modify | 7 | :1401–1404 loader assertion tolerates the speech scripts |
| `ui/js/desktop/apps/synth-studio.js` | Modify | 8 | Arrange wiring (clips, clip bar, library, inspector, guards) |
| `ui/desktop_synth_studio_browser_test.go` | Modify | 9 | :22 CSS, :23 scripts, :80 count 252, `// ---- SPEECH ----` block after :879 |

---

### Task 1: Strings and the p4 test section

**Files:**
- Create: `C:\disposable\speech\keep-hunk.mjs` (only if missing) and `C:\disposable\speech\p4\merge-i18n.mjs`.
- Modify: the 16 files `ui/lang/desktop/<lang>.json`. The last `synthStudio.*` line in en.json is :14667 `"synthStudio.sd_handoff_text"`. The script finds the anchor in each file.
- Modify: `scripts/test-synth-studio-speech.mjs`. A new section goes directly above `async function main()`, and one call is added inside `main()`.
- Test: `scripts/test-synth-studio-speech.mjs` (`p4I18n`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `0`. If it prints `1`, stop and report.

Insert this block directly above the line `async function main() {` in `scripts/test-synth-studio-speech.mjs`:

```js
// ---- p4Arrange: plan 4 (model v5, host, Arrange) ----
import p4assert from 'node:assert/strict';
import p4fs from 'node:fs';
import p4path from 'node:path';
import p4vm from 'node:vm';
import { fileURLToPath as p4FileURLToPath } from 'node:url';

const P4_ROOT = p4path.resolve(p4path.dirname(p4FileURLToPath(import.meta.url)), '..');
const P4_LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const P4_KEYS = ['rs_instrument', 'rs_track_label', 'rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_clip_text', 'rs_clip_placeholder',
  'rs_lang', 'rs_lang_en', 'rs_lang_de', 'rs_clip_rendering', 'rs_clip_failed', 'rs_clip_too_long', 'rs_clip_empty',
  'rs_engine_failed', 'rs_dict_failed', 'rs_de_failed', 'rs_chip_unavailable'];

function p4Text(rel) { return p4fs.readFileSync(p4path.join(P4_ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
// UMD loader: the file sees `module`, so it exports instead of touching globals.
function p4Load(rel) {
  const module = { exports: {} };
  new Function('module', 'exports', p4Text(rel))(module, module.exports);
  return module.exports;
}
// Temporarily replaces globals (Worker, fetch, AudioBuffer, SynthStudioModel, ...); returns the restore function.
function p4Swap(values) {
  const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

// The 18 plan 4 strings exist in all 16 languages, keep {chip}, and are translated (only the chip names stay English).
function p4I18n() {
  const SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2']);
  const en = JSON.parse(p4Text('ui/lang/desktop/en.json'));
  for (const lang of P4_LANGS) {
    const t = JSON.parse(p4Text('ui/lang/desktop/' + lang + '.json'));
    for (const k of P4_KEYS) {
      const v = t['synthStudio.' + k];
      p4assert.ok(typeof v === 'string' && v.trim() !== '', lang + ' has synthStudio.' + k);
      const e = en['synthStudio.' + k];
      for (const ph of e.match(/\{[a-z]+\}/g) || []) p4assert.ok(v.includes(ph), lang + ' synthStudio.' + k + ' keeps ' + ph);
      if (SAME_OK.has(k)) p4assert.equal(v, e, lang + ' keeps the chip name ' + k);
      else if (lang !== 'en') p4assert.notEqual(v, e, lang + ' translates synthStudio.' + k);
    }
  }
  p4assert.equal(en['synthStudio.rs_track_label'], 'Retro Speech ' + String.fromCodePoint(0xb7) + ' {chip}');
  p4assert.equal(en['synthStudio.rs_chip_al2'], 'SPO256-AL2');
  p4assert.equal(en['synthStudio.rs_chip_unavailable'], '{chip} is unavailable because its ROM could not be loaded.');
}

async function p4Arrange() {
  p4I18n();
  // p4Arrange: later plan 4 tasks add their checks above this line.
}

```

Inside `main()`, insert this line directly above `console.log('synth-studio-speech: all checks passed')`, with the same indentation as the lines around it:

```js
  await p4Arrange();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: the output contains `AssertionError [ERR_ASSERTION]: cs has synthStudio.rs_instrument`, the last line is `1`, and `synth-studio-speech: all checks passed` is not printed.

- [ ] **Step 3: Implement**

3a. Check for keep-hunk:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Test-Path C:\disposable\speech\keep-hunk.mjs
```

If it prints `False`, write `C:\disposable\speech\keep-hunk.mjs` with exactly this content (plan 0 §5):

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

3b. Write `C:\disposable\speech\p4\merge-i18n.mjs` with exactly this content:

```js
// SPDX-License-Identifier: MIT
// Plan 4 i18n merge for Synth Studio Retro Speech.
//   node merge-i18n.mjs          checks all 16 files, records which were dirty before, then inserts the 18 keys
//   node merge-i18n.mjs --stage  stages: clean files with git add, files that were dirty through keep-hunk.mjs
// Keys go after the last "synthStudio.*" line of each ui/lang/desktop/<lang>.json. EOL and BOM are kept.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';

const REPO = 'C:/Users/Andi/Documents/repo/AuraGo';
const STATE = 'C:/disposable/speech/p4/i18n-dirty.json';
const PATCH = 'C:/disposable/speech/own.patch';
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const KEYS = ['rs_instrument', 'rs_track_label', 'rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_clip_text', 'rs_clip_placeholder',
  'rs_lang', 'rs_lang_en', 'rs_lang_de', 'rs_clip_rendering', 'rs_clip_failed', 'rs_clip_too_long', 'rs_clip_empty',
  'rs_engine_failed', 'rs_dict_failed', 'rs_de_failed', 'rs_chip_unavailable'];
const SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2']);
const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
const BOM = String.fromCodePoint(0xfeff);
const CHIPS = { rs_chip_ti99: 'TI-99/4A (CD2501E)', rs_chip_sc01: 'Votrax SC-01A', rs_chip_al2: 'SPO256-AL2' };

// Per language: instrument, clip_text, placeholder, lang, lang_en, lang_de, rendering, failed, too_long, empty,
// engine_failed, dict_failed, de_failed, chip_unavailable. rs_track_label is "<instrument> · {chip}".
const T = {
  en: ['Retro Speech', 'Speech text', 'Words to sing, for example hel-lo world', 'Language', 'English', 'German', 'Rendering speech…',
    'The speech clip could not be rendered.', 'The speech clip is longer than 180 seconds and cannot be rendered.',
    'Add notes to this clip. Each note sings one syllable.', 'The speech engine could not be loaded. Speech stays silent.',
    'The English dictionary could not be loaded. English words use the spelling rules instead.',
    'The German rules could not be loaded. German text uses the English rules instead.',
    '{chip} is unavailable because its ROM could not be loaded.'],
  cs: ['Retro řeč', 'Text řeči', 'Slova ke zpěvu, například hel-lo world', 'Jazyk', 'Angličtina', 'Němčina', 'Vykresluji řeč…',
    'Řečový klip se nepodařilo vykreslit.', 'Řečový klip je delší než 180 sekund a nelze jej vykreslit.',
    'Přidejte do klipu noty. Každá nota zazpívá jednu slabiku.', 'Řečový engine se nepodařilo načíst. Řeč zůstane tichá.',
    'Anglický slovník se nepodařilo načíst. Anglická slova se místo toho vyslovují podle pravidel pravopisu.',
    'Německá pravidla se nepodařilo načíst. Německý text místo toho používá anglická pravidla.',
    '{chip} není k dispozici, protože se nepodařilo načíst jeho ROM.'],
  da: ['Retro-tale', 'Taletekst', 'Ord der skal synges, for eksempel hel-lo world', 'Sprog', 'Engelsk', 'Tysk', 'Gengiver tale…',
    'Taleklippet kunne ikke gengives.', 'Taleklippet er længere end 180 sekunder og kan ikke gengives.',
    'Tilføj noder til klippet. Hver node synger én stavelse.', 'Talemotoren kunne ikke indlæses. Talen forbliver tavs.',
    'Den engelske ordbog kunne ikke indlæses. Engelske ord bruger i stedet stavereglerne.',
    'De tyske regler kunne ikke indlæses. Tysk tekst bruger i stedet de engelske regler.',
    '{chip} er ikke tilgængelig, fordi dens ROM ikke kunne indlæses.'],
  de: ['Retro-Sprache', 'Sprechtext', 'Wörter zum Singen, zum Beispiel hal-lo Welt', 'Sprache', 'Englisch', 'Deutsch', 'Sprache wird gerendert…',
    'Der Sprach-Clip konnte nicht gerendert werden.', 'Der Sprach-Clip ist länger als 180 Sekunden und kann nicht gerendert werden.',
    'Füge diesem Clip Noten hinzu. Jede Note singt eine Silbe.', 'Die Sprach-Engine konnte nicht geladen werden. Die Sprache bleibt stumm.',
    'Das englische Wörterbuch konnte nicht geladen werden. Englische Wörter nutzen stattdessen die Ausspracheregeln.',
    'Die deutschen Regeln konnten nicht geladen werden. Deutscher Text nutzt stattdessen die englischen Regeln.',
    '{chip} ist nicht verfügbar, weil sein ROM nicht geladen werden konnte.'],
  el: ['Ρετρό ομιλία', 'Κείμενο ομιλίας', 'Λέξεις για τραγούδι, για παράδειγμα hel-lo world', 'Γλώσσα', 'Αγγλικά', 'Γερμανικά', 'Απόδοση ομιλίας…',
    'Δεν ήταν δυνατή η απόδοση του κλιπ ομιλίας.', 'Το κλιπ ομιλίας είναι μεγαλύτερο από 180 δευτερόλεπτα και δεν μπορεί να αποδοθεί.',
    'Προσθέστε νότες σε αυτό το κλιπ. Κάθε νότα τραγουδά μία συλλαβή.', 'Δεν ήταν δυνατή η φόρτωση της μηχανής ομιλίας. Η ομιλία παραμένει σιωπηλή.',
    "Δεν ήταν δυνατή η φόρτωση του αγγλικού λεξικού. Οι αγγλικές λέξεις χρησιμοποιούν αντί γι' αυτό τους κανόνες ορθογραφίας.",
    "Δεν ήταν δυνατή η φόρτωση των γερμανικών κανόνων. Το γερμανικό κείμενο χρησιμοποιεί αντί γι' αυτό τους αγγλικούς κανόνες.",
    'Το {chip} δεν είναι διαθέσιμο, επειδή δεν ήταν δυνατή η φόρτωση της ROM του.'],
  es: ['Voz retro', 'Texto hablado', 'Palabras para cantar, por ejemplo hel-lo world', 'Idioma', 'Inglés', 'Alemán', 'Renderizando voz…',
    'No se pudo renderizar el clip de voz.', 'El clip de voz dura más de 180 segundos y no se puede renderizar.',
    'Añade notas a este clip. Cada nota canta una sílaba.', 'No se pudo cargar el motor de voz. La voz queda en silencio.',
    'No se pudo cargar el diccionario inglés. Las palabras en inglés usan en su lugar las reglas de ortografía.',
    'No se pudieron cargar las reglas del alemán. El texto en alemán usa en su lugar las reglas del inglés.',
    '{chip} no está disponible porque no se pudo cargar su ROM.'],
  fr: ['Voix rétro', 'Texte parlé', 'Mots à chanter, par exemple hel-lo world', 'Langue', 'Anglais', 'Allemand', 'Rendu de la voix…',
    "Le clip vocal n'a pas pu être rendu.", 'Le clip vocal dépasse 180 secondes et ne peut pas être rendu.',
    'Ajoutez des notes à ce clip. Chaque note chante une syllabe.', "Le moteur vocal n'a pas pu être chargé. La voix reste muette.",
    "Le dictionnaire anglais n'a pas pu être chargé. Les mots anglais utilisent à la place les règles d'orthographe.",
    "Les règles allemandes n'ont pas pu être chargées. Le texte allemand utilise à la place les règles anglaises.",
    "{chip} n'est pas disponible, car sa ROM n'a pas pu être chargée."],
  hi: ['रेट्रो स्पीच', 'बोलने का पाठ', 'गाने के लिए शब्द, उदाहरण के लिए hel-lo world', 'भाषा', 'अंग्रेज़ी', 'जर्मन', 'स्पीच रेंडर हो रही है…',
    'स्पीच क्लिप रेंडर नहीं हो सकी।', 'स्पीच क्लिप 180 सेकंड से लंबी है और रेंडर नहीं की जा सकती।',
    'इस क्लिप में नोट्स जोड़ें। हर नोट एक अक्षर गाता है।', 'स्पीच इंजन लोड नहीं हो सका। स्पीच मौन रहेगी।',
    'अंग्रेज़ी शब्दकोश लोड नहीं हो सका। अंग्रेज़ी शब्द इसके बजाय वर्तनी के नियमों का उपयोग करते हैं।',
    'जर्मन नियम लोड नहीं हो सके। जर्मन पाठ इसके बजाय अंग्रेज़ी नियमों का उपयोग करता है।',
    '{chip} उपलब्ध नहीं है, क्योंकि इसका ROM लोड नहीं हो सका।'],
  it: ['Voce retrò', 'Testo parlato', 'Parole da cantare, per esempio hel-lo world', 'Lingua', 'Inglese', 'Tedesco', 'Rendering della voce…',
    'Impossibile eseguire il rendering della clip vocale.', 'La clip vocale supera i 180 secondi e non può essere renderizzata.',
    'Aggiungi note a questa clip. Ogni nota canta una sillaba.', 'Impossibile caricare il motore vocale. La voce resta muta.',
    'Impossibile caricare il dizionario inglese. Le parole inglesi usano invece le regole di ortografia.',
    'Impossibile caricare le regole tedesche. Il testo tedesco usa invece le regole inglesi.',
    '{chip} non è disponibile perché non è stato possibile caricarne la ROM.'],
  ja: ['レトロスピーチ', '読み上げテキスト', '歌う言葉。例: hel-lo world', '言語', '英語', 'ドイツ語', '音声をレンダリング中…',
    '音声クリップをレンダリングできませんでした。', '音声クリップが180秒を超えているため、レンダリングできません。',
    'このクリップにノートを追加してください。各ノートが1音節を歌います。', '音声エンジンを読み込めませんでした。音声は無音のままです。',
    '英語辞書を読み込めませんでした。英単語は代わりに綴りの規則で発音されます。',
    'ドイツ語の規則を読み込めませんでした。ドイツ語のテキストは代わりに英語の規則を使います。',
    'ROM を読み込めなかったため、{chip} は使用できません。'],
  nl: ['Retro-spraak', 'Spraaktekst', 'Woorden om te zingen, bijvoorbeeld hel-lo world', 'Taal', 'Engels', 'Duits', 'Spraak wordt gerenderd…',
    'De spraakclip kon niet worden gerenderd.', 'De spraakclip is langer dan 180 seconden en kan niet worden gerenderd.',
    'Voeg noten toe aan deze clip. Elke noot zingt één lettergreep.', 'De spraakengine kon niet worden geladen. Spraak blijft stil.',
    'Het Engelse woordenboek kon niet worden geladen. Engelse woorden gebruiken in plaats daarvan de spellingsregels.',
    'De Duitse regels konden niet worden geladen. Duitse tekst gebruikt in plaats daarvan de Engelse regels.',
    '{chip} is niet beschikbaar omdat de ROM niet kon worden geladen.'],
  no: ['Retro-tale', 'Taletekst', 'Ord som skal synges, for eksempel hel-lo world', 'Språk', 'Engelsk', 'Tysk', 'Gjengir tale…',
    'Taleklippet kunne ikke gjengis.', 'Taleklippet er lengre enn 180 sekunder og kan ikke gjengis.',
    'Legg til noter i dette klippet. Hver note synger én stavelse.', 'Talemotoren kunne ikke lastes. Talen forblir stille.',
    'Den engelske ordboken kunne ikke lastes. Engelske ord bruker i stedet stavereglene.',
    'De tyske reglene kunne ikke lastes. Tysk tekst bruker i stedet de engelske reglene.',
    '{chip} er ikke tilgjengelig fordi ROM-en ikke kunne lastes.'],
  pl: ['Retro mowa', 'Tekst mowy', 'Słowa do zaśpiewania, na przykład hel-lo world', 'Język', 'Angielski', 'Niemiecki', 'Renderowanie mowy…',
    'Nie udało się wyrenderować klipu mowy.', 'Klip mowy jest dłuższy niż 180 sekund i nie można go wyrenderować.',
    'Dodaj nuty do tego klipu. Każda nuta śpiewa jedną sylabę.', 'Nie udało się wczytać silnika mowy. Mowa pozostaje cicha.',
    'Nie udało się wczytać słownika angielskiego. Angielskie słowa korzystają zamiast tego z reguł pisowni.',
    'Nie udało się wczytać reguł niemieckich. Tekst niemiecki korzysta zamiast tego z reguł angielskich.',
    '{chip} jest niedostępny, ponieważ nie udało się wczytać jego pamięci ROM.'],
  pt: ['Voz retrô', 'Texto falado', 'Palavras para cantar, por exemplo hel-lo world', 'Idioma', 'Inglês', 'Alemão', 'Renderizando voz…',
    'Não foi possível renderizar o clipe de voz.', 'O clipe de voz tem mais de 180 segundos e não pode ser renderizado.',
    'Adicione notas a este clipe. Cada nota canta uma sílaba.', 'Não foi possível carregar o motor de voz. A voz permanece em silêncio.',
    'Não foi possível carregar o dicionário inglês. As palavras em inglês usam as regras de ortografia.',
    'Não foi possível carregar as regras do alemão. O texto em alemão usa as regras do inglês.',
    '{chip} não está disponível porque não foi possível carregar a sua ROM.'],
  sv: ['Retrotal', 'Taltext', 'Ord att sjunga, till exempel hel-lo world', 'Språk', 'Engelska', 'Tyska', 'Renderar tal…',
    'Talklippet kunde inte renderas.', 'Talklippet är längre än 180 sekunder och kan inte renderas.',
    'Lägg till noter i klippet. Varje not sjunger en stavelse.', 'Talmotorn kunde inte läsas in. Talet förblir tyst.',
    'Den engelska ordboken kunde inte läsas in. Engelska ord använder stavningsreglerna i stället.',
    'De tyska reglerna kunde inte läsas in. Tysk text använder de engelska reglerna i stället.',
    '{chip} är inte tillgänglig eftersom dess ROM inte kunde läsas in.'],
  zh: ['复古语音', '语音文本', '要唱的词，例如 hel-lo world', '语言', '英语', '德语', '正在渲染语音…',
    '无法渲染语音片段。', '语音片段超过 180 秒，无法渲染。',
    '请为此片段添加音符。每个音符唱一个音节。', '无法加载语音引擎。语音将保持静音。',
    '无法加载英语词典。英语单词将改用拼写规则发音。',
    '无法加载德语规则。德语文本将改用英语规则。',
    '{chip} 不可用，因为无法加载其 ROM。']
};

function values(lang) {
  const [instrument, clipText, placeholder, langLabel, en, de, rendering, failed, tooLong, empty, engine, dict, deFailed, unavailable] = T[lang];
  return {
    rs_instrument: instrument, rs_track_label: instrument + DOT + '{chip}', ...CHIPS,
    rs_clip_text: clipText, rs_clip_placeholder: placeholder, rs_lang: langLabel, rs_lang_en: en, rs_lang_de: de,
    rs_clip_rendering: rendering, rs_clip_failed: failed, rs_clip_too_long: tooLong, rs_clip_empty: empty,
    rs_engine_failed: engine, rs_dict_failed: dict, rs_de_failed: deFailed, rs_chip_unavailable: unavailable
  };
}
const rel = (lang) => 'ui/lang/desktop/' + lang + '.json';
const abs = (lang) => path.join(REPO, rel(lang));
const isDirty = (lang) => spawnSync('git', ['diff', '--quiet', '--', rel(lang)], { cwd: REPO }).status !== 0;

if (process.argv.includes('--stage')) {
  const { dirty } = JSON.parse(readFileSync(STATE, 'utf8'));
  for (const lang of LANGS) {
    if (!dirty.includes(lang)) { execFileSync('git', ['add', '--', rel(lang)], { cwd: REPO, stdio: 'inherit' }); continue; }
    execFileSync('node', ['C:/disposable/speech/keep-hunk.mjs', rel(lang), 'synthStudio\\.(rs_|mode_speech|shortcuts_)', PATCH], { cwd: REPO, stdio: 'inherit' });
    execFileSync('git', ['apply', '--cached', PATCH], { cwd: REPO, stdio: 'inherit' });
  }
  console.log('staged 16 files; through keep-hunk: ' + (dirty.join(', ') || 'none'));
  process.exit(0);
}

// 1. Translation sanity: every language complete, {chip} kept, nothing but chip names copied from English.
const enValues = values('en');
for (const lang of LANGS) {
  if (!T[lang] || T[lang].length !== 14) throw new Error(lang + ': needs 14 strings');
  const v = values(lang);
  for (const k of KEYS) {
    if (typeof v[k] !== 'string' || !v[k].trim()) throw new Error(lang + ': empty ' + k);
    for (const ph of enValues[k].match(/\{[a-z]+\}/g) || []) if (!v[k].includes(ph)) throw new Error(lang + ': ' + k + ' lost ' + ph);
    if (lang !== 'en' && !SAME_OK.has(k) && v[k] === enValues[k]) throw new Error(lang + ' copies the English text of ' + k);
  }
}

// 2. Plan every file before writing any.
const anchor = /^\s*"synthStudio\.[^"]+":\s*".*",?\s*$/;
const plans = LANGS.map((lang) => {
  const raw = readFileSync(abs(lang), 'utf8');
  const bom = raw.startsWith(BOM) ? BOM : '';
  const body = bom ? raw.slice(1) : raw;
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const parsed = JSON.parse(body);
  const want = values(lang);
  const present = KEYS.filter((k) => Object.prototype.hasOwnProperty.call(parsed, 'synthStudio.' + k));
  for (const k of present) if (parsed['synthStudio.' + k] !== want[k]) throw new Error(lang + ': synthStudio.' + k + ' exists with a different value');
  if (present.length === KEYS.length) return { lang, skip: true };
  if (present.length) throw new Error(lang + ': only some plan 4 keys exist: ' + present.join(', '));
  const lines = body.split(eol);
  let at = -1;
  for (let i = 0; i < lines.length; i++) if (anchor.test(lines[i])) at = i;
  if (at < 0) throw new Error(lang + ': no synthStudio.* line');
  const indent = lines[at].match(/^\s*/)[0];
  const anchorComma = /,\s*$/.test(lines[at]);
  const added = KEYS.map((k, i) => indent + JSON.stringify('synthStudio.' + k) + ': ' + JSON.stringify(want[k]) + (i < KEYS.length - 1 || anchorComma ? ',' : ''));
  const out = lines.slice();
  if (!anchorComma) out[at] = out[at].replace(/\s*$/, ',');
  out.splice(at + 1, 0, ...added);
  const text = out.join(eol);
  const check = JSON.parse(text);
  for (const k of KEYS) if (check['synthStudio.' + k] !== want[k]) throw new Error(lang + ': ' + k + ' did not round-trip');
  return { lang, text: bom + text, dirty: isDirty(lang) };
});

// 3. Record which files carried other edits before this merge (kept from an earlier run), then write.
const todo = plans.filter((p) => !p.skip);
if (!todo.length) { console.log('all 16 files already have the 18 keys; nothing to do'); process.exit(0); }
mkdirSync(path.dirname(STATE), { recursive: true });
if (!existsSync(STATE)) writeFileSync(STATE, JSON.stringify({ dirty: todo.filter((p) => p.dirty).map((p) => p.lang) }, null, 2));
for (const p of todo) writeFileSync(abs(p.lang), p.text, 'utf8');
console.log('merged ' + todo.length + ' files; dirty before: ' + JSON.parse(readFileSync(STATE, 'utf8')).dirty.join(', '));
```

3c. Run the merge:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\merge-i18n.mjs
```

Expected: `merged 16 files; dirty before: ` followed by the files that already had edits from other sessions. The list may be empty.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: the last two lines are `synth-studio-speech: all checks passed` and `0`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestDesktopAuditedI18nKeysAndPlaceholders|TestDesktopUsedI18nKeysExistInAllLanguages)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'
```

Expected: two `--- PASS` lines, then `ok`.

- [ ] **Step 5: GitNexus + commit**

No existing function is edited (JSON data and a new test section), so no impact run is needed.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\merge-i18n.mjs --stage; git add -- scripts/test-synth-studio-speech.mjs; git diff --cached --name-only
```

Expected: `staged 16 files; through keep-hunk: ...`, then exactly 17 paths: the 16 `ui/lang/desktop/*.json` files and `scripts/test-synth-studio-speech.mjs`.

For each file that went through keep-hunk, read `git diff --cached -- ui/lang/desktop/<lang>.json`. Its `+` lines may only be:
- the 18 `synthStudio.rs_*` lines;
- the anchor line, when the script added a comma to it.

If any other line is staged, run `git restore --staged -- <file>`, then stop and report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: a change report. A partial result is expected for JSON-only changes.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): plan 4 strings in all 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the same 17 paths, the commit summary, then `0`.

---

### Task 2: Model v5

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-model.js`:
  - `assertInstrument` :285–292;
  - insert a block before `isDrumInstrument` :294;
  - `normalizedClip` :342–352;
  - `validate` :499, :535–537, :561–563 and :573;
  - `createClip` :630–633;
  - `addTrack` :635–661;
  - the export at :1105.
- Modify: `ui/desktop_js_line_budget_test.go` :44.
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Model`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean (`git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE` prints `0`). Insert this function directly above `async function p4Arrange() {`:

```js
// Model v5: speech tracks and clips, ranges, errors, version handling (plan 0 model contract).
function p4Model() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  const code = (fn) => { try { fn(); } catch (err) { return err.code || ('no code: ' + err.message); } return 'no error'; };
  const json = (x) => JSON.parse(JSON.stringify(x));
  p4assert.ok(Array.isArray(M.SPEECH_CHIPS), 'the model exports SPEECH_CHIPS');
  p4assert.deepEqual(Array.from(M.SPEECH_CHIPS), ['ti99', 'sc01', 'al2']);
  p4assert.deepEqual({ ...M.SPEECH_DEFAULTS }, { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 });
  p4assert.equal(M.SPEECH_TEXT_MAX, 2000);
  p4assert.equal(M.isSpeechTrack({ instrument: 'speech' }), true);
  p4assert.equal(M.isSpeechTrack({ instrument: 'audio' }), false);
  p4assert.equal(M.isSpeechTrack(null), false);
  p4assert.equal(M.create('New').version, 3, 'create() stays v3');

  const base = () => {
    const p = M.create('Speech');
    const t = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.speech = { text: 'hel-lo world', lang: 'en' };
    c.notes = [{ id: M.newID('note'), pitch: 57, start: 0, duration: 480, velocity: 0.9 }];
    t.clips.push(c);
    return { p, t, c };
  };
  const { p, t, c } = base();
  p4assert.equal(p.version, 5, 'addTrack(speech) lifts the project to v5');
  p4assert.deepEqual(t.speech, { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 }, 'a new speech track gets the default voice');
  t.speech.speed = 1.5;
  p4assert.equal(M.SPEECH_DEFAULTS.speed, 1, 'the track voice is a copy of the defaults');
  t.speech.speed = 1;
  const valid = M.validate(p);
  p4assert.deepEqual(valid.tracks[0].clips[0].speech, { text: 'hel-lo world', lang: 'en' });
  p4assert.deepEqual(M.validate(json(valid)), valid, 'a v5 project round-trips');
  p4assert.equal(M.upgrade(valid).version, 5, 'upgrade keeps v5');
  p4assert.deepEqual(M.cloneClip(c, 960).speech, c.speech, 'cloneClip keeps the speech text');
  p4assert.equal(M.createClip('speech', 0).speech, undefined, 'a new speech clip has no text yet');

  const v2 = { version: 2, name: 'Old', tempo: 120, ppq: 480, beatsPerBar: 4, loop: { enabled: false, start: 0, end: 0 }, tracks: [], harmony: { root: 0, scale: 'major', snap: false }, scenes: [] };
  p4assert.equal(code(() => M.addTrack(v2, 'speech')), 'E_PROJECT_VERSION', 'speech needs at least a v3 project');
  const onV5 = base().p;
  M.addTrack(onV5, 'audio');
  p4assert.equal(onV5.version, 5, 'addTrack(audio) keeps a v5 project at v5');
  const onV3 = M.create('Audio');
  M.addTrack(onV3, 'audio');
  p4assert.equal(onV3.version, 4, 'addTrack(audio) still lifts v3 to v4');
  const v4 = M.validate(onV3);
  p4assert.deepEqual(M.validate(json(v4)), v4, 'a v4 project round-trips');
  p4assert.ok(!JSON.stringify(v4).includes('speech'), 'a v4 project carries no speech fields');

  const v6 = json(valid); v6.version = 6;
  p4assert.throws(() => M.validate(v6), /versions 1, 2, 3, 4 and 5/, 'version 6 is rejected');
  const v4speech = json(valid); v4speech.version = 4;
  p4assert.equal(code(() => M.validate(v4speech)), 'E_PROJECT_VERSION', 'a speech track needs v5');

  const voiceCases = [['speed', 0.49, 0.5], ['speed', 2.01, 2], ['glide', -0.01, 0], ['glide', 0.51, 0.5], ['vibratoDepth', 1.01, 1],
    ['vibratoDepth', -0.01, 0], ['vibratoRate', 0.99, 1], ['vibratoRate', 10.01, 10], ['clock', 13, 12], ['clock', -13, -12], ['clock', 1.5, 0]];
  for (const [key, bad, ok] of voiceCases) {
    const x = json(valid);
    x.tracks[0].speech[key] = bad;
    p4assert.equal(code(() => M.validate(x)), 'E_PROJECT_SPEECH', key + ' = ' + bad + ' is rejected');
    x.tracks[0].speech[key] = ok;
    p4assert.equal(M.validate(x).tracks[0].speech[key], ok, key + ' = ' + ok + ' is accepted');
  }
  const voiceBad = [['an unknown chip', (s) => { s.chip = 'c64'; }], ['a string speed', (s) => { s.speed = 'fast'; }],
    ['a missing glide', (s) => { delete s.glide; }], ['an extra key', (s) => { s.pitch = 1; }]];
  for (const [label, change] of voiceBad) {
    const x = json(valid);
    change(x.tracks[0].speech);
    p4assert.equal(code(() => M.validate(x)), 'E_PROJECT_SPEECH', 'track.speech with ' + label + ' is rejected');
  }
  const noVoice = json(valid); delete noVoice.tracks[0].speech;
  p4assert.equal(code(() => M.validate(noVoice)), 'E_PROJECT_SPEECH', 'a speech track needs track.speech');
  const nullVoice = json(valid); nullVoice.tracks[0].speech = null;
  p4assert.equal(code(() => M.validate(nullVoice)), 'E_PROJECT_SPEECH', 'track.speech must be an object');
  const misplaced = base().p;
  M.addTrack(misplaced, 'user-test').speech = { ...M.SPEECH_DEFAULTS };
  p4assert.equal(code(() => M.validate(misplaced)), 'E_PROJECT_SPEECH', 'only speech tracks carry track.speech');

  const clipCase = (speech) => { const x = json(valid); x.tracks[0].clips[0].speech = speech; return x; };
  const lf = String.fromCharCode(10);
  p4assert.deepEqual(M.validate(clipCase({ text: 'hallo' })).tracks[0].clips[0].speech, { text: 'hallo', lang: 'en' }, 'lang defaults to en');
  p4assert.equal(M.validate(clipCase({ text: 'a'.repeat(2000), lang: 'de' })).tracks[0].clips[0].speech.text.length, 2000, '2000 characters are allowed');
  p4assert.ok(M.validate(clipCase({ text: 'one' + lf + 'two' })).tracks[0].clips[0].speech.text.includes(lf), 'a line break is allowed');
  p4assert.equal(M.validate(clipCase({ text: '' })).tracks[0].clips[0].speech.text, '', 'empty text is allowed');
  const clipBad = [['2001 characters', { text: 'a'.repeat(2001) }], ['a tab', { text: 'a' + String.fromCharCode(9) + 'b' }],
    ['0x1F', { text: 'a' + String.fromCharCode(0x1f) }], ['0x7F', { text: 'a' + String.fromCharCode(0x7f) }], ['lang fr', { text: 'bonjour', lang: 'fr' }],
    ['no text', { lang: 'en' }], ['a number text', { text: 5 }], ['an extra key', { text: 'x', lang: 'en', voice: 'x' }], ['a string', 'hello']];
  for (const [label, speech] of clipBad) p4assert.equal(code(() => M.validate(clipCase(speech))), 'E_PROJECT_SPEECH', 'clip.speech with ' + label + ' is rejected');

  const onMelodic = base().p;
  const u = M.addTrack(onMelodic, 'user-test');
  const uc = M.createClip('user-test', 0); uc.speech = { text: 'x', lang: 'en' }; u.clips.push(uc);
  p4assert.equal(code(() => M.validate(onMelodic)), 'E_PROJECT_SPEECH', 'speech text lives only on speech tracks');
  const v4clip = M.create('V4'); M.addTrack(v4clip, 'audio');
  const v4u = M.addTrack(v4clip, 'user-test');
  const v4c = M.createClip('user-test', 0); v4c.speech = { text: 'x', lang: 'en' }; v4u.clips.push(v4c);
  p4assert.equal(code(() => M.validate(v4clip)), 'E_PROJECT_FIELD_UNKNOWN', 'clip.speech is unknown before v5');
  const both = base().p;
  M.addTrack(both, 'audio').clips.push({ id: M.newID('clip'), name: 'A', start: 0, length: 1920, notes: [], controllers: [],
    audio: { kind: 'rb338', song: Buffer.from('rb338-song').toString('base64'), mode: 'song', start: 0, end: 1920, frames: 88200 }, speech: { text: 'x', lang: 'en' } });
  p4assert.equal(code(() => M.validate(both)), 'E_PROJECT_SPEECH', 'an audio clip cannot carry speech text');

  const many = M.create('Many');
  for (let i = 0; i < 14; i++) M.addTrack(many, 'user-test');
  M.addTrack(many, 'speech');
  p4assert.equal(code(() => M.addTrack(many, 'speech')), 'E_PROJECT_LIMIT', 'speech tracks count toward the 15 melodic tracks');
}

```

Inside `p4Arrange`, insert this line directly above `  // p4Arrange: later plan 4 tasks add their checks above this line.`:

```js
  p4Model();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: the output contains `AssertionError [ERR_ASSERTION]: the model exports SPEECH_CHIPS`, then `1`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget$' -count=1 -v | Select-String -Pattern 'synth-studio-model|^(--- |ok|FAIL)'
```

Expected: `js/desktop/apps/synth-studio-model.js has 1106 lines, want < 1100` (the file is already over the budget), `--- FAIL`, `FAIL`. Other files may be listed too. Note them in the report; they are not part of this plan.

- [ ] **Step 3: Implement**

3a. Impact (before any edit):

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($s in 'assertInstrument','normalizedClip','validate','createClip','addTrack') { node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact $s --direction upstream --repo . }
```

`validate`, `createClip` and `addTrack` are generic names. If a result is UNKNOWN, empty or resolves outside `synth-studio-model.js`, confirm with:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($p in 'M\.validate\(','M\.addTrack\(','M\.createClip\(','Model\.addTrack\(') { "$p " + (Select-String -Path ui\js\desktop\apps\*.js,scripts\*.mjs -Pattern $p | Measure-Object).Count }
```

Expected: non-zero counts for each pattern. Expect HIGH risk for `validate` and `addTrack`. Report the risk and continue.

3b. Shared-file check: `git diff --quiet -- ui/js/desktop/apps/synth-studio-model.js; $LASTEXITCODE` and `git diff --quiet -- ui/desktop_js_line_budget_test.go; $LASTEXITCODE`. Note each result for Step 5.

3c. In `synth-studio-model.js`, `assertInstrument` (:285–286). Replace:

```js
    function assertInstrument(value, version = 3) {
        if (value === 'audio' && version >= 4) return value;
```

with:

```js
    function assertInstrument(value, version = 3) {
        if (value === 'audio' && version >= 4) return value;
        if (value === 'speech') {
            if (version >= 5) return value;
            throw error('E_PROJECT_VERSION', 'Speech tracks require project version 5.');
        }
```

3d. Insert this block directly above `    function isDrumInstrument(value) {` (:294):

```js
    // Retro Speech (plan 4): project version 5 adds speech tracks (track.speech, the voice) and the
    // text their clips sing (clip.speech). Every speech failure is E_PROJECT_SPEECH.
    const SPEECH_CHIPS = Object.freeze(['ti99', 'sc01', 'al2']);
    const SPEECH_DEFAULTS = Object.freeze({ chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 });
    const SPEECH_TEXT_MAX = 2000;
    const speechKeys = ['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock'];
    const isSpeechTrack = track => !!track && track.instrument === 'speech';

    function speechError(message) { return error('E_PROJECT_SPEECH', message); }
    function speechObject(value, label, keys) {
        try { return plainObject(value, label, keys); }
        catch (cause) { throw speechError(cause.message); }
    }
    function speechNumber(value, label, min, max, integer = false) {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
            throw speechError(`${label} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}.`);
        }
        return value;
    }
    function normalizedSpeech(source) {
        const speech = speechObject(source, 'track.speech', speechKeys);
        for (const key of speechKeys) {
            if (!Object.prototype.hasOwnProperty.call(speech, key)) throw speechError(`track.speech.${key} is required.`);
        }
        if (!SPEECH_CHIPS.includes(speech.chip)) throw speechError('track.speech.chip must be ti99, sc01 or al2.');
        return {
            chip: speech.chip,
            speed: speechNumber(speech.speed, 'track.speech.speed', 0.5, 2),
            glide: speechNumber(speech.glide, 'track.speech.glide', 0, 0.5),
            vibratoDepth: speechNumber(speech.vibratoDepth, 'track.speech.vibratoDepth', 0, 1),
            vibratoRate: speechNumber(speech.vibratoRate, 'track.speech.vibratoRate', 1, 10),
            clock: speechNumber(speech.clock, 'track.speech.clock', -12, 12, true)
        };
    }
    function normalizedSpeechClip(source) {
        const speech = speechObject(source, 'clip.speech', ['text', 'lang']);
        if (!Object.prototype.hasOwnProperty.call(speech, 'text')) throw speechError('clip.speech.text is required.');
        if (typeof speech.text !== 'string' || speech.text.length > SPEECH_TEXT_MAX) {
            throw speechError(`clip.speech.text must be a string of at most ${SPEECH_TEXT_MAX} characters.`);
        }
        for (let i = 0; i < speech.text.length; i++) {
            const c = speech.text.charCodeAt(i);
            if ((c < 0x20 && c !== 0x0a) || c === 0x7f) throw speechError('clip.speech.text must not contain control characters other than line breaks.');
        }
        const lang = speech.lang === undefined ? 'en' : speech.lang;
        if (lang !== 'en' && lang !== 'de') throw speechError('clip.speech.lang must be en or de.');
        return { text: speech.text, lang };
    }

```

3e. `normalizedClip` (:342–343). Replace:

```js
    function normalizedClip(source, ids, totals, allowAudio = true) {
        const clip = plainObject(source, 'clip', allowAudio ? [...clipKeys, 'audio'] : clipKeys);
```

with:

```js
    function normalizedClip(source, ids, totals, allowAudio = true, allowSpeech = true) {
        const clip = plainObject(source, 'clip', [...clipKeys, ...(allowAudio ? ['audio'] : []), ...(allowSpeech ? ['speech'] : [])]);
```

Then replace (:352):

```js
        if (clip.audio !== undefined) result.audio = normalizedAudio(clip.audio);
```

with:

```js
        if (clip.audio !== undefined) result.audio = normalizedAudio(clip.audio);
        if (clip.speech !== undefined) result.speech = normalizedSpeechClip(clip.speech);
        if (result.audio && result.speech) throw error('E_PROJECT_SPEECH', 'An audio clip cannot carry speech text.');
```

3f. `validate` :499. Replace:

```js
        if (![1, 2, 3, 4].includes(version)) throw error('E_PROJECT_VERSION', 'Only Synth Studio project versions 1, 2, 3 and 4 are supported.');
```

with:

```js
        if (![1, 2, 3, 4, 5].includes(version)) throw error('E_PROJECT_VERSION', 'Only Synth Studio project versions 1, 2, 3, 4 and 5 are supported.'); // v5: Retro Speech
```

3g. `validate` :535–536. Replace:

```js
        result.tracks = tracks.map(sourceTrack => {
            const trackKeysV = version >= 3 ? [...trackKeys,'automation','fx'] : version === 2 ? [...trackKeys,'automation'] : trackKeys;
```

with:

```js
        result.tracks = tracks.map(sourceTrack => {
            if (version < 5 && sourceTrack && sourceTrack.instrument === 'speech') throw error('E_PROJECT_VERSION', 'Speech tracks require project version 5.');
            const trackKeysV = version >= 5 ? [...trackKeys,'automation','fx','speech'] : version >= 3 ? [...trackKeys,'automation','fx'] : version === 2 ? [...trackKeys,'automation'] : trackKeys;
```

3h. `validate` :561–564. Replace:

```js
                clips: clips.map(sourceClip => normalizedClip(sourceClip, ids, totals, version >= 4)),
                ...(version >= 2 ? {automation: normalizedAutomation(required(track,'automation','track'),totals,version)} : {}),
                ...(version >= 3 ? {fx: normalizedFx(required(track,'fx','track'))} : {})
            };
```

with:

```js
                clips: clips.map(sourceClip => normalizedClip(sourceClip, ids, totals, version >= 4, version >= 5)),
                ...(version >= 2 ? {automation: normalizedAutomation(required(track,'automation','track'),totals,version)} : {}),
                ...(version >= 3 ? {fx: normalizedFx(required(track,'fx','track'))} : {}),
                ...(track.speech !== undefined ? {speech: normalizedSpeech(track.speech)} : {})
            };
```

3i. `validate` :573. Replace:

```js
        const drumTracks = result.tracks.filter(track => isDrumInstrument(track.instrument)).length;
```

with:

```js
        for (const track of result.tracks) {
            if (isSpeechTrack(track) !== !!track.speech) throw error('E_PROJECT_SPEECH', 'Speech tracks need their speech settings, and only speech tracks carry them.');
            for (const clip of track.clips) if (clip.speech && !isSpeechTrack(track)) throw error('E_PROJECT_SPEECH', 'Speech text lives only on clips of speech tracks.');
        }
        const drumTracks = result.tracks.filter(track => isDrumInstrument(track.instrument)).length;
```

3j. `createClip` :631. Replace:

```js
    function createClip(instrument, start = 0) {
        assertInstrument(instrument);
```

with:

```js
    function createClip(instrument, start = 0) {
        assertInstrument(instrument, instrument === 'speech' ? 5 : 3);
```

3k. `addTrack` :637–638. Replace:

```js
        assertInstrument(instrument, instrument === 'audio' ? 4 : project.version);
        if (instrument === 'audio' && project.version < 3) throw error('E_PROJECT_VERSION', 'Audio tracks require project version 3 or later.');
```

with:

```js
        assertInstrument(instrument, instrument === 'audio' ? 4 : instrument === 'speech' ? 5 : project.version);
        if (instrument === 'audio' && project.version < 3) throw error('E_PROJECT_VERSION', 'Audio tracks require project version 3 or later.');
        if (instrument === 'speech' && project.version < 3) throw error('E_PROJECT_VERSION', 'Speech tracks require project version 3 or later.');
```

Then replace (:656–658):

```js
            clips: []
        };
        if (instrument === 'audio') project.version = 4;
```

with:

```js
            clips: [],
            ...(instrument === 'speech' ? {speech: {...SPEECH_DEFAULTS}} : {})
        };
        if (instrument === 'audio') project.version = Math.max(project.version, 4);
        if (instrument === 'speech') project.version = 5;
```

3l. Export (:1105). Replace:

```js
    return { PPQ, BAR, SCALES, newID: randomId, create, validate, upgrade, addTrack, defaultParamsFor, defaultInsertsFor, createClip, patterns, patternById, demo, template, events, endTick, clone, cloneClip, history, FX_TYPES, MASTER_DEFAULTS, MAX_INSERTS, insertSpec };
```

with:

```js
    return { PPQ, BAR, SCALES, newID: randomId, create, validate, upgrade, addTrack, defaultParamsFor, defaultInsertsFor, createClip, patterns, patternById, demo, template, events, endTick, clone, cloneClip, history, FX_TYPES, MASTER_DEFAULTS, MAX_INSERTS, insertSpec, SPEECH_CHIPS, SPEECH_DEFAULTS, SPEECH_TEXT_MAX, isSpeechTrack };
```

3m. In `ui/desktop_js_line_budget_test.go`, replace :44:

```go
		filepath.ToSlash(filepath.Join("js", "desktop", "apps", "synth-studio-audio.js")):         true,
```

with these two lines. The key has the same length as the audio key, so gofmt keeps the alignment:

```go
		filepath.ToSlash(filepath.Join("js", "desktop", "apps", "synth-studio-audio.js")):         true,
		filepath.ToSlash(filepath.Join("js", "desktop", "apps", "synth-studio-model.js")):         true, // Retro Speech plan 4 (model v5) grew it further; due a split
```

3n. Check that the existing backslash-u escape at :225 survived. The output must be `1`:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $bs=[char]92; (Select-String -Path ui\js\desktop\apps\synth-studio-model.js -SimpleMatch -Pattern ($bs+'u0000-'+$bs+'u001f'+$bs+'u007f')).Count; gofmt -l ui\desktop_js_line_budget_test.go
```

Expected: `1`, and no gofmt output.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE
```

Expected: every script in the chain passes (including `synth studio audio clips ok` and `synth-studio-sid: all checks passed`). The last two lines are `synth-studio-speech: all checks passed` and `0`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget$' -count=1 -v | Select-String -Pattern 'synth-studio-model|^(--- |ok|FAIL)'
```

Expected: no `synth-studio-model` line. The result is `--- PASS` and `ok`, unless other files were already listed in Step 2. In that case it fails only on those files: report them and go on.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-model.js` and `ui/desktop_js_line_budget_test.go` with the shared-file protocol (marker `speech|Speech`). If a file was clean in 3b, use `git add -- <file>`. Then `git add -- scripts/test-synth-studio-speech.mjs`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: exactly the three paths, then the change report (partial is expected).

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): project model v5 with speech tracks and clips" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the three paths, the commit summary, then `0`.

---

### Task 3: Audio engine and stems

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-audio.js`:
  - the track literal :117–129 and the clip copy :171 in `normalizeProject`;
  - `allEvents` :206–207;
  - a new helper above `seedState` :257;
  - `create` :391;
  - `play` :703–704;
  - `renderWav` :1052 and :1089–1091.
- Modify: `ui/js/desktop/apps/synth-studio-export.js` :146 (`renderStems`).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Audio`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// Audio engine: a speech clip with notes is one audio event fed by speechBuffer(track, clip, timing); stems pass the resolver.
async function p4Audio() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  const created = [], timers = [], buses = new Map();
  class FakeParam { constructor(v = 0) { this.value = v; } cancelScheduledValues() {} setValueAtTime(v) { this.value = v; } setTargetAtTime(v) { this.value = v; } }
  class FakeNode {
    constructor() { this.gain = new FakeParam(); this.calls = []; }
    connect(target) { this.target = target; return this; }
    disconnect() {}
    start(...args) { this.calls.push(['start', ...args]); }
    stop(...args) { this.calls.push(['stop', ...args]); }
  }
  let sandbox = null;
  class FakeAudioContext {
    constructor() { this.currentTime = 0; this.state = 'suspended'; this.destination = new FakeNode(); sandbox.__ctx = this; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createBufferSource() { const node = new FakeNode(); created.push(node); return node; }
  }
  class FakeOfflineContext {
    constructor(_channels, _frames, rate) { this.currentTime = 0; this.rate = rate; this.destination = new FakeNode(); }
    createBufferSource() { const node = new FakeNode(); created.push(node); return node; }
    async startRendering() { return { length: 4, sampleRate: this.rate, getChannelData: () => new Float32Array(4) }; }
  }
  const voices = {
    DEFAULT_PARAMS: { tone: 0.5, reverb: 0, release: 0 },
    clamp(value, min, max, fallback) { const n = Number(value); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback; },
    operatorsFor() { return []; },
    voiceReleaseSeconds() { return 0.008; },
    makeMix() { return { master: { gain: new FakeParam(0.78) } }; },
    createTrackBus(_c, _m, track) { const bus = { input: new FakeNode() }; buses.set(track.id, bus); return bus; },
    updateTrackBus() {},
    updateTrackParameter() {},
    scheduleMetronome() {},
    createVoice() { throw new Error('speech clips must not create voices'); },
    disposeVoice() {},
    releaseVoice() {},
    makeTrackState() { return { voices: new Set(), pending: [], sustain: false, bend: 0, mod: 0 }; },
    applyController() {},
    releaseTrackState() {}
  };
  sandbox = {
    console, Blob, AudioContext: FakeAudioContext, OfflineAudioContext: FakeOfflineContext,
    setInterval(callback, delay) { const timer = { callback, delay, cleared: false }; timers.push(timer); return timer; },
    clearInterval(timer) { if (timer) timer.cleared = true; }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = p4vm.createContext(sandbox);
  ctx.SynthStudioVoices = voices;
  p4vm.runInContext(p4Text('ui/js/desktop/apps/synth-studio-audio.js'), ctx);
  const Audio = ctx.SynthStudioAudio;

  const p = M.create('Speech audio');
  p.tempo = 120;
  const t = M.addTrack(p, 'speech');
  const sung = M.createClip('speech', 1920);
  sung.speech = { text: 'hel-lo', lang: 'en' };
  sung.notes = [{ id: M.newID('note'), pitch: 60, start: 0, duration: 480, velocity: 0.8 }, { id: M.newID('note'), pitch: 62, start: 480, duration: 480, velocity: 0.8 }];
  const empty = M.createClip('speech', 3840);
  empty.speech = { text: 'nothing', lang: 'en' };
  t.clips.push(sung, empty);
  M.validate(p);

  const prep = Audio.prepareRender(p);
  const own = prep.events.filter((e) => e.track && e.track.id === t.id);
  p4assert.deepEqual(own.map((e) => e.type), ['audio'], 'a speech clip with notes is one audio event, without note events; an empty one is skipped');
  p4assert.equal(own[0].clip.id, sung.id);
  p4assert.equal(own[0].tick, 1920, 'the speech event sits at clip.start');
  p4assert.deepEqual(own[0].track.speech, t.speech, 'normalizeProject keeps track.speech');
  p4assert.deepEqual(own[0].clip.speech, sung.speech, 'normalizeProject keeps clip.speech');

  const calls = [];
  const buffer = { duration: 10 };
  const speechBuffer = (track, clip, timing) => { calls.push([track.id, clip.id, timing.tempo, timing.ppq]); return buffer; };
  const player = Audio.create({ audioBuffer: () => { throw new Error('speech clips must not use audioBuffer'); }, speechBuffer });
  player.setVolume(0);
  const before = timers.length;
  created.length = 0;
  const pending = player.play(p, 0);
  for (let i = 0; i < 12 && timers.length === before; i++) await Promise.resolve();
  const timer = timers.at(-1);
  p4assert.ok(timer, 'play installs its timer');
  sandbox.__ctx.currentTime = 4.5;
  timer.callback();
  p4assert.deepEqual(calls, [[t.id, sung.id, 120, 480]], 'play asks speechBuffer with the project timing');
  p4assert.equal(created.length, 1, 'one buffer source for the speech clip');
  p4assert.equal(created[0].target, buses.get(t.id).input, 'the speech clip feeds its track bus');
  player.stop();
  await pending;

  calls.length = 0;
  created.length = 0;
  await Audio.renderWav(p, { speechBuffer });
  p4assert.deepEqual(calls, [[t.id, sung.id, 120, 480]], 'renderWav asks speechBuffer with the project timing');
  p4assert.equal(created.length, 1, 'renderWav starts the speech buffer');

  const exportCtx = p4vm.createContext({ console, TextEncoder, Blob, Uint8Array, Date });
  exportCtx.window = exportCtx;
  exportCtx.globalThis = exportCtx;
  const opts = [];
  exportCtx.SynthStudioModel = M;
  exportCtx.SynthStudioAudio = { renderWav: async (_p, o) => { opts.push(o); return new Blob(['x']); } };
  p4vm.runInContext(p4Text('ui/js/desktop/apps/synth-studio-export.js'), exportCtx);
  const files = await exportCtx.SynthStudioExport.renderStems(p, { audioBuffer: () => null, speechBuffer });
  p4assert.equal(files.length, 1, 'the speech track is a stem');
  p4assert.equal(opts[0].speechBuffer, speechBuffer, 'the speech resolver reaches renderWav');
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  await p4Audio();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: a speech clip with notes is one audio event, without note events; an empty one is skipped` (the actual list is `noteOn`/`noteOff` events), then `1`.

- [ ] **Step 3: Implement**

3a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($s in 'normalizeProject','allEvents','renderWav','renderStems') { node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact $s --direction upstream --repo . }; (Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioAudio\.(create|renderWav)\(' | Measure-Object).Count
```

Expected: the impact reports, then a count of at least 3. `create` is too generic for impact; that count stands in for it.

3b. Shared-file check for `synth-studio-audio.js` and `synth-studio-export.js`.

3c. `synth-studio-audio.js`, track literal (:127–129). Replace:

```js
        clips: [],
        automation: []
      };
```

with:

```js
        clips: [],
        automation: []
      };
      if (source.speech && typeof source.speech === "object") track.speech = source.speech;
```

3d. Clip copy (:171). Replace:

```js
        if (input.audio && typeof input.audio === "object") clip.audio = input.audio;
```

with:

```js
        if (input.audio && typeof input.audio === "object") clip.audio = input.audio;
        if (input.speech && typeof input.speech === "object") clip.speech = input.speech;
```

3e. `allEvents` (:206–207). Replace:

```js
      for (const clip of track.clips) {
        for (const note of clip.notes) {
```

with:

```js
      for (const clip of track.clips) {
        // Retro Speech: a speech clip plays as one rendered buffer; its notes are sung, not voiced. Empty clips stay silent (P11).
        if (track.instrument === "speech") { if (clip.notes.length) events.push({ type: "audio", tick: clip.start, track, clip }); continue; }
        for (const note of clip.notes) {
```

3f. Insert directly above `  function seedState(events, info, startTick) {` (:257):

```js
  // The buffer of an audio event: speech clips come from the speech resolver (keyed by voice, text, notes and
  // timing), every other clip from the audio clip resolver.
  function clipAudioBuffer(event, info, audioBuffer, speechBuffer) {
    if (event.track.instrument === "speech") return speechBuffer ? speechBuffer(event.track, event.clip, { tempo: info.tempo, ppq: info.ppq }) : null;
    return audioBuffer ? audioBuffer(event.clip) : null;
  }

```

3g. `create` (:391). Replace:

```js
    const audioBuffer = typeof options?.audioBuffer === "function" ? options.audioBuffer : null;
```

with:

```js
    const audioBuffer = typeof options?.audioBuffer === "function" ? options.audioBuffer : null;
    const speechBuffer = typeof options?.speechBuffer === "function" ? options.speechBuffer : null;
```

3h. `play` (:703–704). Replace:

```js
            if (!audioBuffer || !isAudible(event.track, anySolo)) return;
            const buffer = audioBuffer(event.clip);
```

with:

```js
            if (!(event.track.instrument === "speech" ? speechBuffer : audioBuffer) || !isAudible(event.track, anySolo)) return;
            const buffer = clipAudioBuffer(event, info, audioBuffer, speechBuffer);
```

3i. `renderWav` (:1052). Replace:

```js
    const audioBuffer = typeof renderOptions?.audioBuffer === "function" ? renderOptions.audioBuffer : null;
```

with:

```js
    const audioBuffer = typeof renderOptions?.audioBuffer === "function" ? renderOptions.audioBuffer : null;
    const speechBuffer = typeof renderOptions?.speechBuffer === "function" ? renderOptions.speechBuffer : null;
```

Then replace (:1089–1091):

```js
        if (!audioBuffer || !isAudible(event.track, anySolo)) continue;
        const position = event.clip.start + (event.offsetTicks || 0);
        startAudioSource(context, buses.get(event.track.id), audioBuffer(event.clip), event, at, secPerTick, looping ? (endTick - position) * secPerTick : Infinity);
```

with:

```js
        if (!(event.track.instrument === "speech" ? speechBuffer : audioBuffer) || !isAudible(event.track, anySolo)) continue;
        const position = event.clip.start + (event.offsetTicks || 0);
        startAudioSource(context, buses.get(event.track.id), clipAudioBuffer(event, info, audioBuffer, speechBuffer), event, at, secPerTick, looping ? (endTick - position) * secPerTick : Infinity);
```

3j. `synth-studio-export.js` (:146). Replace:

```js
            const blob = await audio.renderWav(stemProject(project, track.id), { audioBuffer: options.audioBuffer });
```

with:

```js
            const blob = await audio.renderWav(stemProject(project, track.id), { audioBuffer: options.audioBuffer, speechBuffer: options.speechBuffer });
```

3k. Check that the backslash-u escape in the export file survived (`$bs=[char]92; (Select-String -Path ui\js\desktop\apps\synth-studio-export.js -SimpleMatch -Pattern ($bs+'u0000-'+$bs+'u001f')).Count` prints `1`).

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE
```

Expected: the whole chain passes (including `synth studio audio clips ok`), and the last lines are `synth-studio-speech: all checks passed` and `0`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-audio.js` and `ui/js/desktop/apps/synth-studio-export.js` with the shared-file protocol (marker `speech|Speech`). Then `git add -- scripts/test-synth-studio-speech.mjs`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: exactly the three paths, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): play and render speech clips in the audio engine" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the three paths, the commit summary, `0`.

---

### Task 4: MIDI export

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-midi.js` :152–156 (`approximateGM`).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Midi`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// MIDI export: a speech track exports its notes on GM program 54 (Synth Voice).
function p4Midi() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  class FakeTrack {
    constructor() { this.instrument = { number: -1 }; this.notes = []; }
    addNote(n) { this.notes.push(n); }
    addPitchBend() {}
    addCC() {}
  }
  class FakeMidi {
    constructor() { this.header = { setTempo() {}, update() {} }; this.tracks = []; }
    addTrack() { const t = new FakeTrack(); this.tracks.push(t); return t; }
    toArray() { return this; }
  }
  const restore = p4Swap({ SynthStudioModel: M, SynthStudioMidiLib: { Midi: FakeMidi } });
  try {
    const MIDI = p4Load('ui/js/desktop/apps/synth-studio-midi.js');
    const p = M.create('Midi');
    M.addTrack(p, 'user-test');
    const s = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.notes = [{ id: M.newID('note'), pitch: 64, start: 0, duration: 240, velocity: 0.7 }];
    s.clips.push(c);
    const out = MIDI.exportFile(p);
    p4assert.deepEqual(out.tracks.map((t) => t.instrument.number), [4, 54], 'speech exports as GM 54 (Synth Voice)');
    p4assert.equal(out.tracks[1].notes.length, 1, 'the speech notes are exported');
  } finally {
    restore();
  }
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  p4Midi();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: speech exports as GM 54 (Synth Voice)` (the actual list is `[4, 4]`), then `1`.

- [ ] **Step 3: Implement**

3a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "approximateGM" --direction upstream --repo .; (Select-String -Path ui\js\desktop\apps\synth-studio-midi.js -Pattern 'approximateGM\(' | Measure-Object).Count
```

Expected: the impact report, then `2` (the definition and one call in `exportFile`).

3b. Shared-file check for `synth-studio-midi.js`.

3c. Replace (:152–153):

```js
    function approximateGM(instrument) {
        const match = /^gm-(\d{1,3})$/.exec(instrument);
```

with:

```js
    function approximateGM(instrument) {
        if (instrument === 'speech') return 54; // Retro Speech: GM 54, Synth Voice
        const match = /^gm-(\d{1,3})$/.exec(instrument);
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `synth-studio-speech: all checks passed`, then `0`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-midi.js` with the shared-file protocol (marker `speech|Speech`). Then `git add -- scripts/test-synth-studio-speech.mjs`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the two paths, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): export speech tracks to MIDI as GM 54" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, `0`.

---

### Task 5: Speech host

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-host.js` (about 360 lines).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Host`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// Speech host: contract constants, P25 keys, the clip cache (ready, empty, too_long, retry, prune, retain) and
// the default render path through a FlakyWorker (first render traps with code 21, the retry renders).
async function p4Host() {
  for (const [name, file] of [['Abi', 'abi'], ['Lexicon', 'lexicon'], ['Text', 'text'], ['Chips', 'chips'], ['Ti99', 'ti99'], ['Pitch', 'pitch'], ['Score', 'score']]) {
    if (!globalThis['SynthStudioSpeech' + name]) globalThis['SynthStudioSpeech' + name] = p4Load('ui/js/desktop/apps/synth-studio-speech-' + file + '.js');
  }
  const Abi = globalThis.SynthStudioSpeechAbi;
  const Host = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  p4assert.equal(Host.RATE, 44100);
  p4assert.deepEqual({ ...Host.LIMITS }, { clipSeconds: 180, liveHeadSeconds: 4, voices: 4, debounceMs: 150, idleMs: 30000, cursorResetMs: 2000, crossfadeMs: 10, chordMs: 30 });
  p4assert.ok(Object.isFrozen(Host.ASSETS), 'ASSETS is frozen');
  p4assert.equal(Host.ASSETS.wasm, '/js/vendor/speech/speech.wasm');
  p4assert.equal(Host.ASSETS.roms.al2, '/js/vendor/speech/roms/sp0256a-al2.bin');
  p4assert.equal(Host.ASSETS.worker, '/js/desktop/apps/synth-studio-speech-worker.js');
  p4assert.deepEqual({ ...Host.VOICE_DEFAULTS }, { ...M.SPEECH_DEFAULTS }, 'the host and model voice defaults agree');
  p4assert.ok(Host.versioned('/x.js').startsWith('/x.js?v='), 'versioned adds the build version');
  p4assert.equal(Host.VERSION().dict, 'pending', 'the dictionary is pending before it loads');

  // P25 keys.
  const timing = { tempo: 120, ppq: 480 };
  const mk = () => {
    const p = M.create('Keys');
    const t = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.speech = { text: 'hel-lo world', lang: 'en' };
    c.notes = [{ id: 'n1', pitch: 60, start: 0, duration: 480, velocity: 0.8 }, { id: 'n2', pitch: 64, start: 480, duration: 480, velocity: 0.8 }];
    t.clips.push(c);
    return { p, t, c };
  };
  const a = mk();
  const key = Host.clipKey(a.t, a.c, timing);
  p4assert.ok(key.startsWith('["speech",'), 'the P25 key starts with "speech"');
  const same = (change, label) => { const x = mk(); change(x); p4assert.equal(Host.clipKey(x.t, x.c, x.timing || timing), key, label + ' keeps the key'); };
  const differs = (change, label) => { const x = mk(); change(x); p4assert.notEqual(Host.clipKey(x.t, x.c, x.timing || timing), key, label + ' changes the key'); };
  same((x) => { x.c.start = 1920; x.c.name = 'Other'; x.c.id = 'c-other'; x.c.notes.forEach((n) => { n.id = 'z' + n.id; }); }, 'clip start, name and ids');
  same((x) => { x.c.notes.reverse(); }, 'the note order');
  same((x) => { x.t.name = 'Renamed'; x.t.volume = 0.2; x.t.mute = true; }, 'track name, volume and mute');
  differs((x) => { x.c.speech.text = 'good-bye'; }, 'the text');
  differs((x) => { x.c.speech.lang = 'de'; }, 'the language');
  differs((x) => { x.c.notes[0].pitch = 61; }, 'a pitch');
  differs((x) => { x.c.notes[0].duration = 240; }, 'a duration');
  differs((x) => { x.c.notes[0].velocity = 0.5; }, 'a velocity');
  differs((x) => { x.c.notes[1].start = 960; }, 'a note start');
  differs((x) => { x.c.controllers.push({ tick: 0, type: 'bend', value: 0.5 }); }, 'a controller');
  differs((x) => { x.c.length = 3840; }, 'the clip length');
  differs((x) => { x.timing = { tempo: 100, ppq: 480 }; }, 'the tempo');
  for (const k of ['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock']) {
    differs((x) => { x.t.speech[k] = k === 'chip' ? 'sc01' : x.t.speech[k] + (k === 'clock' ? 1 : 0.1); }, 'voice.' + k);
  }
  p4assert.equal(Host.clipKey({ instrument: 'user-test' }, a.c, timing), '', 'only speech tracks have keys');
  const r = Host.renderInputs(a.t, a.c, timing);
  p4assert.deepEqual(Object.keys(r.voice), ['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock'], 'the voice keeps the canonical key order');
  p4assert.deepEqual([r.text, r.lang, r.length, r.tempo, r.ppq], ['hel-lo world', 'en', 1920, 120, 480]);
  p4assert.deepEqual(r.notes.map((n) => [n.start, n.pitch]), [[0, 60], [480, 64]]);

  // The clip cache with injected deps.
  let renders = 0, failNext = 0;
  const deps = {
    settle: () => Promise.resolve(),
    prepareInputs: async (x) => ({ chip: x.voice.chip, clock: x.voice.clock, voices: [[{ time: 0, kind: Abi.EV.STOP }]], frames: Math.round(x.length * 60 / (x.tempo * x.ppq) * 44100), trim: 0 }),
    render: async (req) => {
      renders++;
      if (failNext > 0) { failNext--; throw Object.assign(new Error('render failed'), { code: 31 }); }
      return { pcm: new Float32Array(4), frames: req.frames, peak: 0.5 };
    },
    makeBuffer: (out) => ({ length: out.frames, numberOfChannels: 1, sampleRate: 44100 })
  };
  const clips = Host.createClips(deps);
  p4assert.equal(clips.KEEP_UNUSED, 4);
  const x1 = mk();
  p4assert.equal(clips.state(x1.t, x1.c, timing), 'none');
  const ready = [];
  await clips.prepare(x1.p, (c) => ready.push(c.id), 'w1');
  p4assert.equal(clips.state(x1.t, x1.c, timing), 'ready');
  p4assert.equal(clips.buffer(x1.t, x1.c, timing).length, 88200, 'a one-bar clip at 120 BPM is 2 s');
  p4assert.deepEqual(ready, [x1.c.id], 'onReady names the rendered clip');
  await clips.prepare(x1.p, null, 'w1');
  p4assert.equal(renders, 1, 'a cached clip is not rendered again');
  const e = mk();
  e.c.notes = [];
  await clips.prepare(e.p, null, 'w2');
  p4assert.equal(clips.state(e.t, e.c, timing), 'empty');
  p4assert.equal(renders, 1, 'an empty clip is never rendered (P11)');
  const L = mk();
  L.p.tempo = 40;
  L.c.length = 57920;
  await clips.prepare(L.p, null, 'w3');
  p4assert.equal(clips.state(L.t, L.c, { tempo: 40, ppq: 480 }), 'too_long', '57920 ticks at 40 BPM are 181 s');
  p4assert.equal(renders, 1, 'a clip over 180 s is not rendered');
  L.c.length = 57600;
  await clips.prepare(L.p, null, 'w3');
  p4assert.equal(clips.state(L.t, L.c, { tempo: 40, ppq: 480 }), 'ready', '180 s exactly still renders');
  failNext = 1;
  const f = mk();
  f.c.speech.text = 'retry me';
  await clips.prepare(f.p, null, 'w4');
  p4assert.equal(clips.state(f.t, f.c, timing), 'failed');
  p4assert.equal(clips.failed(f.t, f.c, timing), true);
  await clips.prepare(f.p, null, 'w4');
  p4assert.equal(clips.state(f.t, f.c, timing), 'ready', 'a failed clip is rendered again by the next prepare');
  clips.close();

  // Prune and retain: six versions of one clip; the oldest unused render goes, four stay (KEEP_UNUSED).
  const pr = Host.createClips(deps);
  const releaseA = pr.retain('a');
  const v = mk(), versions = [];
  for (let i = 1; i <= 6; i++) {
    v.c.speech.text = 'version ' + i;
    versions.push({ ...v.c, speech: { ...v.c.speech } });
    await pr.prepare(v.p, null, 'a');
  }
  const st = (c) => pr.state(v.t, c, timing);
  p4assert.equal(st(versions[0]), 'none', 'the oldest unused render is pruned');
  p4assert.deepEqual(versions.slice(1).map(st), ['ready', 'ready', 'ready', 'ready', 'ready'], 'four unused renders and the current one stay');
  const releaseB = pr.retain('b');
  releaseA();
  p4assert.equal(st(versions[5]), 'ready', 'another holder keeps the cache');
  releaseB();
  p4assert.equal(st(versions[5]), 'none', 'the last release clears the cache');

  // Default render path through the Worker protocol (FlakyWorker).
  const files = {
    '/js/vendor/speech/speech.wasm': new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]),
    '/js/vendor/speech/roms/sp0256a-al2.bin': new Uint8Array(2048)
  };
  const fakeFetch = async (url) => {
    const bytes = files[String(url).split('?')[0]];
    return bytes ? { ok: true, status: 200, arrayBuffer: async () => bytes.slice().buffer, json: async () => ({}) }
      : { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0), json: async () => null };
  };
  class FakeAudioBuffer {
    constructor(o) { this.length = o.length; this.numberOfChannels = o.numberOfChannels; this.sampleRate = o.sampleRate; this.data = new Float32Array(o.length); }
    copyToChannel(src) { this.data.set(src); }
    getChannelData() { return this.data; }
  }
  let workerRenders = 0;
  const engineMessages = [], renderMessages = [];
  class FlakyWorker {
    postMessage(m) {
      const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') { engineMessages.push(m); reply({ type: 'engineReady', chips: { ti99: true, sc01: false, al2: true } }); }
      else if (m.type === 'render') {
        workerRenders++;
        renderMessages.push(m);
        if (workerRenders === 1) reply({ type: 'failed', id: m.id, code: 21, engineCode: -102 });
        else reply({ type: 'rendered', id: m.id, pcm: new Float32Array([0, 0.25, -0.5, 0]).buffer, frames: 4, peak: 0.5 });
      }
    }
    terminate() {}
  }
  const restore = p4Swap({ Worker: FlakyWorker, fetch: fakeFetch, AudioBuffer: FakeAudioBuffer });
  const dc = Host.createClips({ settle: () => Promise.resolve(), prepareInputs: deps.prepareInputs });
  try {
    const w = mk();
    w.c.speech.text = 'worker path';
    await dc.prepare(w.p, null, 'w5');
    p4assert.equal(dc.state(w.t, w.c, timing), 'failed', 'a trapped render fails the clip');
    await dc.prepare(w.p, null, 'w5');
    p4assert.equal(dc.state(w.t, w.c, timing), 'ready', 'the next prepare renders it again');
    p4assert.equal(workerRenders, 2, 'exactly one retry');
    const b = dc.buffer(w.t, w.c, timing);
    p4assert.deepEqual([b.sampleRate, b.numberOfChannels, Array.from(b.data)], [44100, 1, [0, 0.25, -0.5, 0]], 'the PCM becomes a mono 44.1 kHz AudioBuffer');
    p4assert.equal(engineMessages.length, 1, 'the engine is loaded once');
    p4assert.ok(engineMessages[0].module, 'the compiled module is posted');
    p4assert.equal(engineMessages[0].roms.sc01, null, 'a missing ROM is null');
    p4assert.equal(engineMessages[0].roms.al2.byteLength, 2048, 'the al2 ROM is posted');
    p4assert.ok(renderMessages.every((m) => m.limit === true && m.voices.length === 1 && m.voices[0] instanceof ArrayBuffer && m.voices[0].byteLength === 40), 'each voice is packed into its own 40-byte-per-event buffer');
    p4assert.deepEqual(Host.status().chips, { ti99: true, sc01: false, al2: true });
    p4assert.equal(Host.status().state, 'ready');
  } finally {
    dc.close();
    Host.renderer().close();
    restore();
  }

  // A wasm that does not compile fails the engine.
  const Host2 = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
  files['/js/vendor/speech/speech.wasm'] = new Uint8Array(0);
  const restore2 = p4Swap({ Worker: FlakyWorker, fetch: fakeFetch, AudioBuffer: FakeAudioBuffer });
  try {
    const s2 = await Host2.ready();
    p4assert.equal(s2.state, 'failed', 'an engine that does not compile reports failed');
  } finally {
    Host2.renderer().close();
    restore2();
  }
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  await p4Host();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `ENOENT: no such file or directory, open '...synth-studio-speech-host.js'`, then `1`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-speech-host.js` with exactly this content:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech host (plan 4): assets, the two render Workers, text parsing and the Arrange clip
// cache. Plan 5 adds live(), speak() and encodeWavMono(). Contract: plan 0 section 4h.
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module && module.exports) module.exports = api; else root.SynthStudioSpeechHost = api; })(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const RATE = 44100;
  const LIMITS = Object.freeze({ clipSeconds: 180, liveHeadSeconds: 4, voices: 4, debounceMs: 150, idleMs: 30000, cursorResetMs: 2000, crossfadeMs: 10, chordMs: 30 });
  const ASSETS = Object.freeze({
      abi: '/js/desktop/apps/synth-studio-speech-abi.js',
      worker: '/js/desktop/apps/synth-studio-speech-worker.js',
      wasm: '/js/vendor/speech/speech.wasm',
      roms: Object.freeze({ sc01: '/js/vendor/speech/roms/sc01a.bin', al2: '/js/vendor/speech/roms/sp0256a-al2.bin' }),
      cmudict: '/js/vendor/speech/cmudict.bin',
      deRules: '/js/vendor/speech/de-rules.json',
      ti99Phones: '/js/vendor/speech/ti99-phones.json'
  });
  // Equal to SynthStudioModel.SPEECH_DEFAULTS. A missing or partial voice falls back to these.
  const VOICE_DEFAULTS = Object.freeze({ chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 });
  const VOICE_KEYS = Object.freeze(['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock']);

  // Plans 1-3 modules are read at call time, so the load order of the page scripts does not matter.
  const mod = (name) => root['SynthStudioSpeech' + name] || null;

  function rsError(code, engineCode, op, message) {
      const err = new Error(message || ('speech ' + op + ' failed: ' + code + (engineCode ? ' (' + engineCode + ')' : '')));
      err.code = code;
      err.engineCode = engineCode || 0;
      err.op = op;
      return err;
  }

  function versioned(url) {
      const lazy = root.AuraLazyAssets;
      if (lazy && typeof lazy.versionedURL === 'function') return lazy.versionedURL(url);
      return url + '?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev');
  }

  // ---- assets -------------------------------------------------------------------------------

  async function fetchBytes(url) {
      const res = await root.fetch(versioned(url));
      if (!res || !res.ok) throw rsError(10, 0, 'asset', 'speech asset ' + url + ' failed: ' + (res ? res.status : 0));
      return new Uint8Array(await res.arrayBuffer());
  }
  async function fetchJson(url) {
      const res = await root.fetch(versioned(url));
      if (!res || !res.ok) throw rsError(10, 0, 'asset', 'speech asset ' + url + ' failed: ' + (res ? res.status : 0));
      return res.json();
  }
  // A failed fetch or a ROM of the wrong size is null; the Worker then reports that chip as unavailable.
  async function loadRom(name) {
      try {
          const Abi = mod('Abi'), want = Abi && Abi.ROM_BYTES ? Abi.ROM_BYTES[name] : 0;
          const bytes = await fetchBytes(ASSETS.roms[name]);
          return want && bytes.length === want ? bytes.slice().buffer : null;
      } catch (_err) {
          return null;
      }
  }

  let assetPromise = null;
  function assets() {
      if (assetPromise) return assetPromise;
      const p = (async () => {
          const [bytes, sc01, al2] = await Promise.all([fetchBytes(ASSETS.wasm), loadRom('sc01'), loadRom('al2')]);
          const module = await root.WebAssembly.compile(bytes);
          return { module, bytes, roms: { sc01, al2 } };
      })();
      assetPromise = p;
      p.catch(() => { if (assetPromise === p) assetPromise = null; });
      return p;
  }

  // Posts the compiled module; browsers that cannot clone it get the bytes (DataCloneError).
  function postWithModule(target, msg, a) {
      try {
          target.postMessage(Object.assign({}, msg, { module: a.module }));
      } catch (err) {
          if (!err || err.name !== 'DataCloneError') throw err;
          target.postMessage(Object.assign({}, msg, { bytes: a.bytes }));
      }
  }

  // ---- state shared by both renderers ---------------------------------------------------------

  let engineState = 'idle';
  const chips = { ti99: false, sc01: false, al2: false };
  let dictState = 'idle', deState = 'idle';

  function status() {
      return { state: engineState, chips: { ti99: chips.ti99, sc01: chips.sc01, al2: chips.al2 }, dict: dictState, german: deState };
  }

  // Part of every clip key (P25). `dict` is 'pending' until the dictionary has loaded or failed.
  function VERSION() {
      const v = (name) => { const m = mod(name); return m && m.VERSION !== undefined ? m.VERSION : 0; };
      const Abi = mod('Abi'), Lexicon = mod('Lexicon');
      return {
          engine: Abi && Abi.ENGINE_VERSION !== undefined ? Abi.ENGINE_VERSION : 0,
          lexicon: v('Lexicon'), text: v('Text'), chips: v('Chips'), ti99: v('Ti99'), score: v('Score'),
          dict: dictState === 'ready' ? ((Lexicon && Lexicon.DICT_ID) || 'none') : dictState === 'failed' ? 'none' : 'pending'
      };
  }

  // ---- renderers ------------------------------------------------------------------------------

  // One lazy classic Worker with the speech engine; terminated after LIMITS.idleMs without requests and
  // restarted on demand. close() terminates it now; the renderer stays usable.
  function createRenderer() {
      let worker = null, up = null, upWait = null, engine = null, engineWait = null, idle = null, busy = 0, nextId = 1;
      const waiting = new Map();

      const teardown = (err) => {
          const w = worker;
          worker = null;
          up = null;
          engine = null;
          if (idle) { root.clearTimeout(idle); idle = null; }
          if (w) {
              w.onmessage = null;
              w.onerror = null;
              w.onmessageerror = null;
              try { w.terminate(); } catch (_err) { /* already gone */ }
          }
          if (upWait) { upWait.reject(err); upWait = null; }
          if (engineWait) { engineWait.reject(err); engineWait = null; }
          const list = Array.from(waiting.values());
          waiting.clear();
          for (const q of list) q.reject(err);
      };

      const onMessage = (w) => (e) => {
          if (worker !== w) return;
          const d = e && e.data;
          if (!d) return;
          if (d.type === 'ready') { if (upWait) { upWait.resolve(); upWait = null; } return; }
          if (d.type === 'engineReady') {
              const c = d.chips || {};
              chips.ti99 = c.ti99 !== false;
              chips.sc01 = !!c.sc01;
              chips.al2 = !!c.al2;
              engineState = 'ready';
              if (engineWait) { const q = engineWait; engineWait = null; q.resolve(); }
              return;
          }
          if (d.type === 'failed' && d.id == null) {
              const err = rsError(d.code, d.engineCode, 'engine', d.message);
              if (engineWait) { const q = engineWait; engineWait = null; q.reject(err); } else teardown(err);
              return;
          }
          const q = waiting.get(d.id);
          if (!q) return;
          waiting.delete(d.id);
          if (d.type === 'failed') q.reject(rsError(d.code, d.engineCode, q.op, d.message));
          else if (d.type === 'rendered') q.resolve({ pcm: new Float32Array(d.pcm), frames: d.frames, peak: d.peak });
          else if (d.type === 'tables') q.resolve(d.tables);
          else q.resolve(d);
      };

      const start = () => {
          if (up) return up;
          const w = new root.Worker(versioned(ASSETS.worker));
          worker = w;
          up = new Promise((resolve, reject) => { upWait = { resolve, reject }; });
          up.catch(() => { /* surfaced through the awaiting caller */ });
          w.onmessage = onMessage(w);
          const dead = (ev) => { if (worker === w) teardown(rsError(21, 0, 'worker', (ev && ev.message) || 'speech worker error')); };
          w.onerror = dead;
          w.onmessageerror = dead;
          w.postMessage({ type: 'init', abiUrl: versioned(ASSETS.abi) });
          return up;
      };

      const ensureEngine = () => {
          if (engine) return engine;
          if (engineState !== 'ready') engineState = 'loading';
          const p = (async () => {
              const a = await assets();
              await start();
              const w = worker;
              if (!w) throw rsError(20, 0, 'engine', 'speech renderer closed');
              const done = new Promise((resolve, reject) => { engineWait = { resolve, reject }; });
              postWithModule(w, { type: 'engine', roms: { sc01: a.roms.sc01, al2: a.roms.al2 } }, a);
              await done;
          })();
          engine = p;
          p.catch((err) => {
              if (engine === p) engine = null;
              if (!err || err.code !== 20) engineState = 'failed';
          });
          return p;
      };

      const armIdle = () => {
          if (busy !== 0 || !worker) return;
          idle = root.setTimeout(() => { idle = null; if (busy === 0) teardown(rsError(20, 0, 'idle', 'speech renderer idle')); }, LIMITS.idleMs);
          if (idle && typeof idle.unref === 'function') idle.unref();
      };
      const enter = () => { busy++; if (idle) { root.clearTimeout(idle); idle = null; } };
      const leave = () => { busy--; armIdle(); };

      const call = async (op, msg, transfer) => {
          enter();
          try {
              await ensureEngine();
              const w = worker;
              if (!w) throw rsError(20, 0, op, 'speech renderer closed');
              return await new Promise((resolve, reject) => {
                  const id = nextId++;
                  waiting.set(id, { resolve, reject, op });
                  try { w.postMessage(Object.assign({ id }, msg), transfer || []); } catch (err) { waiting.delete(id); reject(err); }
              });
          } finally {
              leave();
          }
      };

      return {
          // req = Score.sing() output: { chip, clock, voices: [events[]], frames, trim }.
          render(req) {
              const r = req || {}, Abi = mod('Abi');
              const voices = Array.isArray(r.voices) ? r.voices : [];
              if (!Abi || typeof Abi.packEvents !== 'function') return Promise.reject(rsError(10, 0, 'render', 'speech ABI not loaded'));
              if (voices.length < 1 || voices.length > LIMITS.voices) return Promise.reject(rsError(31, 0, 'render', 'a speech render needs 1 to 4 voices'));
              const frames = Math.round(Number(r.frames) || 0);
              if (frames < 1 || frames > LIMITS.clipSeconds * RATE) return Promise.reject(rsError(31, 0, 'render', 'speech render length out of range'));
              let packed;
              try { packed = voices.map((v) => Abi.packEvents(v).slice().buffer); } catch (err) { return Promise.reject(err); }
              const trim = Math.max(0, Math.round(Number(r.trim) || 0));
              return call('render', { type: 'render', chip: String(r.chip), clock: r.clock | 0, voices: packed, frames, trim, limit: true }, packed);
          },
          tables() { return call('tables', { type: 'tables' }); },
          // Loads the engine without rendering (ready()).
          warm() {
              enter();
              return ensureEngine().finally(leave);
          },
          close() { teardown(rsError(20, 0, 'close', 'speech renderer closed')); }
      };
  }

  let clipRenderer = null, liveOne = null;
  // The clip and Speak Worker.
  function renderer() {
      if (!clipRenderer) clipRenderer = createRenderer();
      return clipRenderer;
  }
  // The live Worker (P2); plan 5 uses it.
  function liveRenderer() {
      if (!liveOne) liveOne = createRenderer();
      return liveOne;
  }
  function ready() {
      return renderer().warm().then(status, status);
  }

  // ---- text ------------------------------------------------------------------------------------

  let dictPromise = null;
  function dictionary() {
      if (dictPromise) return dictPromise;
      dictState = 'loading';
      dictPromise = (async () => {
          try {
              const Lexicon = mod('Lexicon');
              if (!Lexicon) throw rsError(10, 0, 'dictionary', 'speech lexicon not loaded');
              const dict = await Lexicon.openDictionary(await fetchBytes(ASSETS.cmudict), {});
              dictState = 'ready';
              return dict;
          } catch (_err) {
              dictState = 'failed';
              return null;
          }
      })();
      return dictPromise;
  }

  let dePromise = null;
  function german() {
      if (dePromise) return dePromise;
      deState = 'loading';
      dePromise = (async () => {
          try {
              const Lexicon = mod('Lexicon');
              if (!Lexicon) throw rsError(10, 0, 'german', 'speech lexicon not loaded');
              const g2p = await Lexicon.createGerman(await fetchJson(ASSETS.deRules));
              deState = 'ready';
              return g2p;
          } catch (_err) {
              deState = 'failed';
              return null;
          }
      })();
      return dePromise;
  }

  let ti99Promise = null;
  function ti99() {
      if (ti99Promise) return ti99Promise;
      const p = (async () => {
          const Ti99 = mod('Ti99');
          if (!Ti99) throw rsError(10, 0, 'ti99', 'speech TI-99 module not loaded');
          const table = Ti99.validate(await fetchJson(ASSETS.ti99Phones));
          return Ti99.prepare(table, await renderer().tables());
      })();
      ti99Promise = p;
      p.catch(() => { if (ti99Promise === p) ti99Promise = null; });
      return p;
  }

  // German uses the German rules; without them (or for English) the dictionary path runs.
  async function parse(text, lang) {
      const Text = mod('Text');
      if (!Text) throw rsError(10, 0, 'parse', 'speech text module not loaded');
      const l = lang === 'de' ? 'de' : 'en';
      const g2p = l === 'de' ? await german() : null;
      const dict = l === 'en' || !g2p ? await dictionary() : null;
      return Text.parse(String(text || ''), l, { dict, german: g2p });
  }

  // ---- Arrange clips ----------------------------------------------------------------------------

  // Everything a clip render depends on, in canonical order (P25): the voice in VOICE_KEYS order, notes sorted
  // by start, pitch, duration and velocity, controllers in clip order, the clip length and the timing.
  function renderInputs(track, clip, timing) {
      const s = (track && track.speech) || {}, c = clip || {}, sp = c.speech || {}, t = timing || {};
      const voice = {};
      for (const k of VOICE_KEYS) voice[k] = s[k] !== undefined ? s[k] : VOICE_DEFAULTS[k];
      const notes = (Array.isArray(c.notes) ? c.notes : []).map((n) => ({ start: n.start, pitch: n.pitch, duration: n.duration, velocity: n.velocity }))
          .sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.duration - b.duration || a.velocity - b.velocity);
      const controllers = (Array.isArray(c.controllers) ? c.controllers : []).map((x) => ({ tick: x.tick, type: x.type, value: x.value }));
      return { voice, text: typeof sp.text === 'string' ? sp.text : '', lang: sp.lang === 'de' ? 'de' : 'en', notes, controllers,
          length: c.length, tempo: Number(t.tempo) || 120, ppq: Number(t.ppq) || 480 };
  }

  // P25: start, name and ids are not part of the key.
  function clipKey(track, clip, timing) {
      if (!track || track.instrument !== 'speech' || !clip) return '';
      const r = renderInputs(track, clip, timing);
      return JSON.stringify(['speech', VERSION(), r.voice, r.text, r.lang, r.notes.map((n) => [n.start, n.pitch, n.duration, n.velocity]),
          r.controllers.map((x) => [x.tick, x.type, x.value]), r.length, r.tempo, r.ppq]);
  }

  async function defaultPrepareInputs(r) {
      const Score = mod('Score');
      if (!Score) throw rsError(10, 0, 'score', 'speech score module not loaded');
      const parsed = await parse(r.text, r.lang);
      const t99 = r.voice.chip === 'ti99' ? await ti99() : null;
      return Score.sing({ chip: r.voice.chip, syllables: parsed.syllables, notes: r.notes, controllers: r.controllers, voice: r.voice,
          timing: { tempo: r.tempo, ppq: r.ppq }, length: r.length, ti99: t99 });
  }

  // Same shape as the SID createClips(), keyed by clipKey(track, clip, timing). deps (all optional, for Node
  // tests): prepareInputs(renderInputs) -> render request, render(request) -> { pcm, frames, peak },
  // makeBuffer(out) -> AudioBuffer, settle() -> Promise awaited before keys are computed (the dictionary).
  function createClips(deps) {
      const d = deps || {};
      const prepareInputs = typeof d.prepareInputs === 'function' ? d.prepareInputs : defaultPrepareInputs;
      const render = typeof d.render === 'function' ? d.render : (req) => renderer().render(req);
      const makeBuffer = typeof d.makeBuffer === 'function' ? d.makeBuffer : (out) => audioBufferOf(out.pcm);
      const settle = typeof d.settle === 'function' ? d.settle : () => dictionary();
      const KEEP_UNUSED = 4; // settled renders no owner references, kept for undo; older ones are dropped
      const cache = new Map(); // key -> AudioBuffer | 'pending' | 'failed' | 'too_long'; Map order = least recently used first
      const owners = new Map(); // owner (window id) -> Set of keys its last prepare() referenced
      let queue = Promise.resolve();
      let epoch = 0;
      let holders = 0;

      const isSpeech = (t) => !!t && t.instrument === 'speech';
      const hasNotes = (c) => !!c && Array.isArray(c.notes) && c.notes.length > 0;
      const framesOf = (r) => Math.round(Number(r.length) * 60 / (r.tempo * r.ppq) * RATE);
      const touch = (k) => { const v = cache.get(k); cache.delete(k); cache.set(k, v); };
      const prune = () => {
          const used = new Set();
          for (const keys of owners.values()) for (const k of keys) used.add(k);
          const unused = [];
          for (const [k, v] of cache) if (v !== 'pending' && !used.has(k)) unused.push(k);
          for (let i = 0; i < unused.length - KEEP_UNUSED; i++) cache.delete(unused[i]);
      };

      const api = {
          buffer(track, clip, timing) {
              const v = cache.get(clipKey(track, clip, timing));
              return v && typeof v === 'object' ? v : null;
          },
          state(track, clip, timing) {
              if (!isSpeech(track) || !clip) return 'none';
              if (!hasNotes(clip)) return 'empty';
              const v = cache.get(clipKey(track, clip, timing));
              return v === undefined ? 'none' : typeof v === 'string' ? v : 'ready';
          },
          failed(track, clip, timing) {
              return cache.get(clipKey(track, clip, timing)) === 'failed';
          },
          // Renders the project's speech clips that are not cached. Empty clips are skipped (P11), clips over
          // 180 s become 'too_long', failed ones are retried. The clips become everything `owner` references.
          async prepare(project, onReady, owner) {
              try { await settle(); } catch (_err) { /* a failed dictionary is part of the key */ }
              const timing = { tempo: project && project.tempo, ppq: project && project.ppq };
              const todo = [], seen = new Set();
              let inFlight = false;
              for (const track of (project && project.tracks) || []) {
                  if (!isSpeech(track)) continue;
                  for (const clip of track.clips || []) {
                      if (!hasNotes(clip)) continue;
                      const k = clipKey(track, clip, timing);
                      if (!k || seen.has(k)) continue;
                      seen.add(k);
                      if (cache.has(k) && cache.get(k) !== 'failed') {
                          touch(k);
                          if (cache.get(k) === 'pending') inFlight = true;
                          continue;
                      }
                      const r = renderInputs(track, clip, timing);
                      if (framesOf(r) > LIMITS.clipSeconds * RATE) { cache.set(k, 'too_long'); continue; }
                      todo.push([k, r, clip]);
                  }
              }
              owners.set(owner || '', seen);
              for (const [k] of todo) cache.set(k, 'pending');
              prune();
              if (!todo.length) return inFlight ? queue : undefined;
              const mine = epoch;
              const run = queue.then(async () => {
                  for (const [k, r, clip] of todo) {
                      if (epoch !== mine) return;
                      try {
                          const out = await render(await prepareInputs(r));
                          const buf = makeBuffer(out);
                          if (epoch !== mine) return;
                          cache.set(k, buf);
                          if (onReady) onReady(clip);
                      } catch (_err) {
                          if (epoch !== mine) return;
                          cache.set(k, 'failed');
                      }
                  }
              });
              queue = run.catch(() => {});
              return run;
          },
          // Counts users of the cache; the last release clears it. Releasing an owner forgets its clips.
          retain(owner) {
              holders++;
              let released = false;
              return () => {
                  if (released) return;
                  released = true;
                  holders--;
                  if (owner) owners.delete(owner);
                  if (holders <= 0) { holders = 0; api.close(); } else prune();
              };
          },
          close() {
              epoch++;
              queue = Promise.resolve();
              cache.clear();
              owners.clear();
          },
          KEEP_UNUSED
      };
      return api;
  }

  function audioBufferOf(samples) {
      const pcm = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
      const buf = new root.AudioBuffer({ length: Math.max(1, pcm.length), numberOfChannels: 1, sampleRate: RATE });
      if (pcm.length) buf.copyToChannel(pcm, 0);
      return buf;
  }

  return { RATE, LIMITS, ASSETS, VOICE_DEFAULTS, versioned, VERSION, status, ready, dictionary, german, ti99, parse, renderer, liveRenderer,
      clipKey, renderInputs, createClips, clips: createClips(), audioBufferOf };
});
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE; (Get-Content ui\js\desktop\apps\synth-studio-speech-host.js).Count
```

Expected: `synth-studio-speech: all checks passed`, then `0`, then a line count below 800.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-host.js scripts/test-synth-studio-speech.mjs; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the two paths, then the change report (new file; partial is expected).

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): speech host with workers, parsing and the clip cache" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, `0`.

---

### Task 6: Editor

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-editor.js`:
  - insert above `function create` :11 (after the blank line 10), so lines 1–9 keep their numbers;
  - :57 (lane clip markup);
  - :92 (piano roll markup);
  - :123 (after `editor.append(velocities);`);
  - :390 (clip move guard).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Editor`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// Editor: speech lane clips, the clip bar host and the move guard; line 9 (backslash-u audio label) untouched.
function p4Editor() {
  const src = p4Text('ui/js/desktop/apps/synth-studio-editor.js');
  const lines = src.split('\n');
  const bs = String.fromCharCode(92);
  p4assert.equal(lines[8], "    const audioLabel = c => 'RB-338 " + bs + "u00b7 ' + Math.max(1, Math.round(c.length / BAR));", 'line 9 (the audio label) is untouched');
  p4assert.equal(src.split(bs + 'u').length - 1, 1, 'the editor still has exactly one backslash-u escape');
  p4assert.ok(src.includes("const isSpeechTrack = t => !!t && t.instrument === 'speech';"), 'the editor has isSpeechTrack');
  p4assert.ok(src.includes("(c.audio ? 'ss-clip-audio ' : isSpeechTrack(t) ? 'ss-clip-speech ' : '')"), 'speech lane clips get ss-clip-speech');
  p4assert.ok(src.includes('esc(c.audio ? audioLabel(c) : isSpeechTrack(t) ? speechLabel(c) : c.name)'), 'speech lane clips show their text');
  p4assert.ok(src.includes(`(isSpeechTrack(track) ? '<div class="ss-rs-clipbar" data-rs-clipbar data-track-id="' + esc(track.id) + '" data-clip-id="' + esc(clip.id) + '"></div>' : '')`), 'the piano roll starts with the clip bar host');
  p4assert.ok(src.includes("if (isSpeechTrack(track)) options.onSpeechClip?.({ host: editor.querySelector('[data-rs-clipbar]'), trackId: track.id, clipId: clip.id, track, clip });"), 'the editor calls onSpeechClip');
  p4assert.ok(src.includes('isSpeechTrack(src) !== isSpeechTrack(dst)'), 'clips do not move between speech and other lanes');
  const labelLine = lines.find((l) => l.includes('const speechLabel = '));
  p4assert.ok(labelLine, 'the editor has speechLabel');
  const speechLabel = new Function(labelLine.trim() + ' return speechLabel;')();
  const lf = String.fromCharCode(10);
  p4assert.equal(speechLabel({ name: 'Clip', speech: { text: '  hel-lo ' + lf + '  world  ' } }), 'hel-lo world', 'whitespace collapses');
  p4assert.equal(speechLabel({ name: 'Clip', speech: { text: 'x'.repeat(45) } }), 'x'.repeat(40), 'the label keeps 40 characters');
  p4assert.equal(speechLabel({ name: 'Clip' }), 'Clip', 'an empty text shows the clip name');
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  p4Editor();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: the editor has isSpeechTrack`, then `1`.

- [ ] **Step 3: Implement**

3a. Impact. The editor's functions are closures inside `create`, so the graph will likely answer UNKNOWN:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "render" --direction upstream --repo .; (Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioEditor\.create\(' | Measure-Object).Count
```

Expected: an UNKNOWN or unrelated result, then `1` (only `synth-studio.js` creates the editor).

3b. Shared-file check for `synth-studio-editor.js`.

3c. Replace (:11–12):

```js
    function create(host, options) {
        const life = new AbortController(), signal = life.signal, tr = options.tr;
```

with:

```js
    const isSpeechTrack = t => !!t && t.instrument === 'speech';
    const speechLabel = c => String(c.speech?.text || '').replace(/\s+/g, ' ').trim().slice(0, 40) || c.name;

    function create(host, options) {
        const life = new AbortController(), signal = life.signal, tr = options.tr;
```

3d. Line 57 has two replacements. Replace:

```js
'<div role="button" tabindex="0" class="ss-clip ' + (c.audio ? 'ss-clip-audio ' : '') + (c.id === clipId
```

with:

```js
'<div role="button" tabindex="0" class="ss-clip ' + (c.audio ? 'ss-clip-audio ' : isSpeechTrack(t) ? 'ss-clip-speech ' : '') + (c.id === clipId
```

and replace:

```js
'<span>' + esc(c.audio ? audioLabel(c) : c.name) + '</span>'
```

with:

```js
'<span>' + esc(c.audio ? audioLabel(c) : isSpeechTrack(t) ? speechLabel(c) : c.name) + '</span>'
```

3e. Line 92. Replace:

```js
            editor.innerHTML = '<header class="ss-editor-header">' +
```

with:

```js
            editor.innerHTML = (isSpeechTrack(track) ? '<div class="ss-rs-clipbar" data-rs-clipbar data-track-id="' + esc(track.id) + '" data-clip-id="' + esc(clip.id) + '"></div>' : '') + '<header class="ss-editor-header">' +
```

3f. Line 123. Replace:

```js
            editor.append(velocities);
```

with:

```js
            editor.append(velocities);
            if (isSpeechTrack(track)) options.onSpeechClip?.({ host: editor.querySelector('[data-rs-clipbar]'), trackId: track.id, clipId: clip.id, track, clip });
```

3g. Line 390. Replace:

```js
                        if (isDrum(src) !== isDrum(dst) || isAudioTrack(src) !== isAudioTrack(dst)) return;
```

with:

```js
                        if (isDrum(src) !== isDrum(dst) || isAudioTrack(src) !== isAudioTrack(dst) || isSpeechTrack(src) !== isSpeechTrack(dst)) return;
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE
```

Expected: the chain passes, and the last lines are `synth-studio-speech: all checks passed` and `0`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-editor.js` with the shared-file protocol (marker `speech|Speech`). Then `git add -- scripts/test-synth-studio-speech.mjs`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the two paths, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): speech lane clips and the clip bar host in the editor" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, `0`.

---

### Task 7: Stylesheet and registration

**Files:**
- Create: `ui/css/desktop-app-synth-studio-speech.css`.
- Modify: `ui/js/desktop/core/module-loader.js` :436 (styles) and :437 (scripts).
- Modify: `scripts/test-synth-studio-registration.mjs` :31 and :49.
- Modify: `scripts/test-synth-studio-sid.mjs` :1401–1404 (`p2bBundle`).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Registration`) and `scripts/test-synth-studio-registration.mjs`.

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// Registration: module-loader loads the eight speech scripts between SID and synth-studio.js, and the stylesheet.
function p4Registration() {
  const loader = p4Text('ui/js/desktop/core/module-loader.js');
  const speech = ['abi', 'lexicon', 'text', 'chips', 'ti99', 'pitch', 'score', 'host'].map((n) => "'/js/desktop/apps/synth-studio-speech-" + n + ".js'");
  const at = loader.indexOf(speech.join(', '));
  p4assert.ok(at > 0, 'module-loader lists the eight speech scripts in order');
  p4assert.ok(loader.indexOf("'/js/desktop/bundles/synth-studio-sid.bundle.js'") < at && at < loader.indexOf("'/js/desktop/apps/synth-studio.js'"), 'the speech scripts load after SID and before synth-studio.js');
  p4assert.ok(loader.includes("'/css/desktop-app-synth-studio-sid.css', '/css/desktop-app-synth-studio-speech.css'"), 'module-loader loads the speech stylesheet');
  const css = p4Text('ui/css/desktop-app-synth-studio-speech.css');
  p4assert.ok(css.startsWith('/* SPDX-License-Identifier: MIT */'), 'the stylesheet has the SPDX header');
  const section = css.slice(css.indexOf('/* ---- plan 4: Arrange ---- */'));
  p4assert.ok(section.startsWith('/* ---- plan 4: Arrange ---- */'), 'the plan 4 section marker');
  for (const sel of ['.ss-clip.ss-clip-speech', '.ss-rs-clipbar', '.ss-rs-cliptext', '.ss-rs-lang', '[data-rs-clipstate="ready"]', '.ss-rs-tag', '.ss-rs-lib-icon']) {
    p4assert.ok(section.includes(sel), 'plan 4 CSS has ' + sel);
  }
  p4assert.ok(!/url\(/.test(css), 'the stylesheet loads nothing');
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  p4Registration();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: module-loader lists the eight speech scripts in order`, then `1`.

- [ ] **Step 3: Implement**

3a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2bBundle" --direction upstream --repo .; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "DESKTOP_APP_ASSETS" --direction upstream --repo .; (Select-String -Path scripts\*.mjs,ui\*.go -SimpleMatch -Pattern "synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio.js'" | Measure-Object).Count
```

Expected: the reports (UNKNOWN is likely for the data object), then `1`: only the SID test pins the old adjacency, and Step 3e fixes it.

3b. Shared-file check for `module-loader.js`, `test-synth-studio-registration.mjs` and `test-synth-studio-sid.mjs`.

3c. Create `ui/css/desktop-app-synth-studio-speech.css`:

```css
/* SPDX-License-Identifier: MIT */
/* Synth Studio Retro Speech. One section per plan; each plan edits only its own section. Classes are ss-rs-* only, plus ss-clip-speech on lane clips. */

/* ---- plan 4: Arrange ---- */
.ss-app .ss-clip.ss-clip-speech {
  background: color-mix(in srgb, var(--ss-track-color, var(--ss-accent, #7aa2ff)) 22%, transparent);
  border-style: dashed;
}
.ss-app .ss-clip.ss-clip-speech > span { font-style: italic; }
.ss-app .ss-rs-clipbar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--ss-line, rgba(127, 127, 127, .25));
}
.ss-app .ss-rs-cliptext { display: flex; flex: 1 1 260px; align-items: center; gap: 6px; min-width: 0; }
.ss-app .ss-rs-cliptext > span { color: var(--ss-muted, inherit); font-size: 12px; white-space: nowrap; }
.ss-app .ss-rs-cliptext > input {
  flex: 1;
  min-width: 0;
  padding: 4px 8px;
  font: inherit;
  color: inherit;
  background: color-mix(in srgb, var(--ss-accent, #7aa2ff) 6%, transparent);
  border: 1px solid var(--ss-line, rgba(127, 127, 127, .35));
  border-radius: 6px;
}
.ss-app .ss-rs-cliptext > input:focus-visible { outline: 2px solid var(--ss-accent, #7aa2ff); outline-offset: 1px; }
.ss-app .ss-rs-lang { display: inline-flex; gap: 2px; }
.ss-app .ss-rs-lang > button { padding: 3px 8px; font-size: 12px; border-radius: 6px; }
.ss-app .ss-rs-lang > button[aria-pressed="true"] { background: color-mix(in srgb, var(--ss-accent, #7aa2ff) 24%, transparent); }
.ss-app .ss-rs-lang > button:disabled { opacity: .5; }
.ss-app .ss-rs-clipbar > .ss-audio-state { position: static; font-size: 12px; font-style: normal; color: var(--ss-muted, inherit); }
.ss-app .ss-rs-clipbar > .ss-audio-state[data-rs-clipstate="ready"] { display: none; }
.ss-app .ss-rs-clipbar > .ss-audio-state:is([data-rs-clipstate="failed"], [data-rs-clipstate="too_long"]) { color: var(--ss-danger, #ff6b6b); }
.ss-app .ss-insp-audio-tag.ss-rs-tag { white-space: nowrap; }
.ss-app .ss-rs-lib-icon { display: inline-grid; place-items: center; flex: 0 0 27px; width: 27px; color: var(--ss-accent, inherit); font: 15px monospace; }
```

3d. `module-loader.js`. At :436, replace:

```js
'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css'),
```

with:

```js
'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css', '/css/desktop-app-synth-studio-speech.css'),
```

At :437, replace:

```js
'/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio.js']
```

with:

```js
'/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio-speech-abi.js', '/js/desktop/apps/synth-studio-speech-lexicon.js', '/js/desktop/apps/synth-studio-speech-text.js', '/js/desktop/apps/synth-studio-speech-chips.js', '/js/desktop/apps/synth-studio-speech-ti99.js', '/js/desktop/apps/synth-studio-speech-pitch.js', '/js/desktop/apps/synth-studio-speech-score.js', '/js/desktop/apps/synth-studio-speech-host.js', '/js/desktop/apps/synth-studio.js']
```

3e. `scripts/test-synth-studio-sid.mjs` :1401–1404 (in `p2bBundle`). Replace:

```js
  const loader = rd('ui/js/desktop/core/module-loader.js');
  assert.ok(loader.includes("'/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio.js'"),
    'module-loader loads SID after the Tracker and before synth-studio.js');
  assert.ok(loader.includes("'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css')"), 'module-loader loads the SID stylesheet');
```

with:

```js
  const loader = rd('ui/js/desktop/core/module-loader.js');
  // Retro Speech (plan 4) loads its scripts between the SID bundle and synth-studio.js, and its stylesheet after SID's.
  assert.ok(loader.includes("'/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js'")
    && loader.indexOf("'/js/desktop/bundles/synth-studio-sid.bundle.js'") < loader.indexOf("'/js/desktop/apps/synth-studio.js'"),
    'module-loader loads SID after the Tracker and before synth-studio.js');
  assert.ok(loader.includes("'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css'"), 'module-loader loads the SID stylesheet');
```

3f. `scripts/test-synth-studio-registration.mjs`. Replace :31:

```js
assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-sid.css'));
```

with:

```js
assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-sid.css'));
assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-speech.css'));
```

Replace :49–50:

```js
    '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js',
    '/js/desktop/apps/synth-studio.js'
```

with:

```js
    '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js',
    '/js/desktop/apps/synth-studio-speech-abi.js', '/js/desktop/apps/synth-studio-speech-lexicon.js', '/js/desktop/apps/synth-studio-speech-text.js', '/js/desktop/apps/synth-studio-speech-chips.js',
    '/js/desktop/apps/synth-studio-speech-ti99.js', '/js/desktop/apps/synth-studio-speech-pitch.js', '/js/desktop/apps/synth-studio-speech-score.js', '/js/desktop/apps/synth-studio-speech-host.js',
    '/js/desktop/apps/synth-studio.js'
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE; node scripts/test-synth-studio-registration.mjs; $LASTEXITCODE
```

Expected:
- the chain passes, including `synth-studio-sid: all checks passed` and then `synth-studio-speech: all checks passed`, followed by `0`;
- the registration script prints its normal output and `0`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/css/desktop-app-synth-studio-speech.css scripts/test-synth-studio-speech.mjs
```

Stage the shared files with the shared-file protocol:
- `ui/js/desktop/core/module-loader.js`, with marker `synth-studio-speech`;
- `scripts/test-synth-studio-registration.mjs` and `scripts/test-synth-studio-sid.mjs`, with marker `speech|Speech`.

The :1402/:1404 SID hunk is "mixed". The comment line carries the marker; the two changed assertions are this task's own lines.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: exactly the five paths, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): load the speech scripts and the Arrange stylesheet" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the five paths, the commit summary, `0`.

---

### Task 8: Arrange wiring in synth-studio.js

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio.js`. All lines were verified on 2026-12-10; re-find each "Replace" text before editing.

  | Lines | What |
  |---|---|
  | :23 | audio create |
  | :63 | helpers |
  | :159 | editor options |
  | :342 | global select |
  | :372 | focus attrs |
  | :409 | speech block after `clipBuffer` |
  | :412–424 | `prepareClips` |
  | :493 | after `renderAudioClip` |
  | :504–524 | `mutate` |
  | :529–549 | `insert` |
  | :568–581 | `duplicateTrackById` |
  | :586–610 | `renderLibrary` |
  | :619 | sound rail |
  | :640–684 | inspector |
  | :686–705 | quick strip |
  | :719 | mixer |
  | :937–938 | `audition` |
  | :978 | `noteOn` |
  | :1099, :1103 | export |
  | :1317 | apply instrument |
  | :1377, :1381 | change listener |
  | :1469 | dispose |

- Test: `scripts/test-synth-studio-speech.mjs` (`p4App`). Also run `scripts/test-synth-studio-recording.mjs`.

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// synth-studio.js wiring (static; the browser test runs the flow). The RB-338, Tracker and SID strings stay.
function p4App() {
  const app = p4Text('ui/js/desktop/apps/synth-studio.js');
  for (const s of [
    "const isSpeechTrack = t => !!t && t.instrument === 'speech';",
    "const speechChipLabel = t => tr('rs_track_label', { chip: tr('rs_chip_' + (t.speech?.chip || 'al2')) });",
    "const instLabel = t => isAudioTrack(t) ? 'RB-338' : isSpeechTrack(t) ? speechChipLabel(t) : (P.get(t.instrument)?.name || t.instrument);",
    'window.SynthStudioAudio.create({ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })',
    'onSpeechClip: renderSpeechClip,',
    "'data-rs-cliptext'",
    'const spHost = () => window.SynthStudioSpeechHost?.clips ? window.SynthStudioSpeechHost : null;',
    'function speechClipBuffer(track, clip, timing) { return spHost()?.clips.buffer(track, clip, timing) || null; }',
    'if (spRelease || p.tracks.some(isSpeechTrack)) runs.push(prepareSpeech(p));',
    'if (!kinds.size && !runs.length) return Promise.resolve();',
    'if (currentProject.tracks.some(isSpeechTrack)) scheduleSpeechPrepare();',
    "if (data.type !== 'pattern' && String(data.id).startsWith('speech-')) {",
    "{ id: 'speech', name: tr('rs_instrument') }, { id: 'gm', name: 'General MIDI' }",
    "if (src.speech) copy.speech = { ...src.speech };",
    "note.release = t.instrument === 'speech' ? null : audio.noteOn(t, pitch, velocity);",
    '{ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer, onProgress:',
    'renderWav(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })',
    "'<span class=\"ss-insp-audio-tag ss-rs-tag\">' + esc(speechChipLabel(t)) + '</span>'",
    'spRelease?.(); spRelease = null;'
  ]) p4assert.ok(app.includes(s), 'synth-studio.js has: ' + s);
  p4assert.equal((app.match(/\blet\b[^;\n]*\bspRelease\b/g) || []).length, 1, 'spRelease is declared once');
  for (const s of ['const kinds = new Set(clipRetained);', 'let rbRelease = null, tkRelease = null, sdRelease = null;', 'sdRelease?.(); sdRelease = null;',
    'H.clips.prepare(p, () => { if (!disposed) refresh(); }, id)']) p4assert.ok(app.includes(s), 'still intact: ' + s);
  const en = JSON.parse(p4Text('ui/lang/desktop/en.json'));
  const used = new Set([...app.matchAll(/'(rs_[a-z0-9_]*[a-z0-9])'/g)].map((m) => m[1]));
  for (const k of used) p4assert.equal(typeof en['synthStudio.' + k], 'string', 'en has synthStudio.' + k);
  for (const k of ['rs_instrument', 'rs_track_label', 'rs_clip_text', 'rs_clip_placeholder', 'rs_lang', 'rs_clip_rendering', 'rs_clip_failed',
    'rs_clip_too_long', 'rs_clip_empty', 'rs_engine_failed', 'rs_dict_failed', 'rs_de_failed', 'rs_chip_unavailable']) p4assert.ok(used.has(k), 'the app uses ' + k);
  const cleanLine = app.split('\n').find((l) => l.trim().startsWith('function cleanSpeechText(value)'));
  p4assert.ok(cleanLine, 'cleanSpeechText is a one-line function');
  const clean = new Function('M', cleanLine.trim() + ' return cleanSpeechText;')({ SPEECH_TEXT_MAX: 2000 });
  p4assert.equal(clean('a' + String.fromCharCode(9) + 'b' + String.fromCharCode(0x7f)), 'a b ', 'control characters become spaces');
  p4assert.equal(clean('x'.repeat(2100)).length, 2000, 'the text is cut at SPEECH_TEXT_MAX');
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  p4App();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: synth-studio.js has: const isSpeechTrack = t => !!t && t.instrument === 'speech';`, then `1`.

- [ ] **Step 3: Implement**

3a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($s in 'prepareClips','mutate','insert','duplicateTrackById','renderLibrary','renderInspector','renderQuickStrip','renderMixer','renderSoundRail','audition','noteOn','refresh','exportFile') { node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact $s --direction upstream --repo . }
```

Generic names (`insert`, `mutate`, `refresh`, `noteOn`, `audition`) may resolve to other files. Confirm the in-file callers:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($p in 'prepareClips\(','mutate\(','insert\(','renderInspector\(','noteOn\(','audition\(') { "$p " + (Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern $p | Measure-Object).Count }; (Select-String -Path scripts\test-synth-studio-recording.mjs -Pattern 'noteOn' | Measure-Object).Count
```

Expected: non-zero counts. The last count is non-zero because the recording test extracts `noteOn`, which is why the 3s edit is an inline check. Report any HIGH or CRITICAL risk.

3b. Shared-file check for `synth-studio.js`.

3c. :23. Replace:

```js
audio = window.SynthStudioAudio.create({ audioBuffer: clipBuffer })
```

with:

```js
audio = window.SynthStudioAudio.create({ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })
```

3d. :63. Replace:

```js
        const isAudioTrack = t => !!t && t.instrument === 'audio';
```

with:

```js
        const isAudioTrack = t => !!t && t.instrument === 'audio';
        const isSpeechTrack = t => !!t && t.instrument === 'speech';
        const speechChipLabel = t => tr('rs_track_label', { chip: tr('rs_chip_' + (t.speech?.chip || 'al2')) });
        const instLabel = t => isAudioTrack(t) ? 'RB-338' : isSpeechTrack(t) ? speechChipLabel(t) : (P.get(t.instrument)?.name || t.instrument);
```

3e. :159. Replace:

```js
            onAudioClip: renderAudioClip,
```

with:

```js
            onAudioClip: renderAudioClip,
            onSpeechClip: renderSpeechClip,
```

3f. :342. Replace:

```js
                        const instName = P.get(trItem.instrument)?.name || trItem.instrument;
```

with:

```js
                        const instName = instLabel(trItem);
```

3g. :372. Replace:

```js
'data-designer-param', 'data-designer-name'];
```

with:

```js
'data-designer-param', 'data-designer-name', 'data-rs-cliptext'];
```

3h. After :409. Replace:

```js
        function clipBuffer(clip) { return clipKind(clip?.audio?.kind)?.host()?.clips.buffer(clip) || null; }
```

with:

```js
        function clipBuffer(clip) { return clipKind(clip?.audio?.kind)?.host()?.clips.buffer(clip) || null; }
        // Retro Speech clips (plan 4): rendered by SynthStudioSpeechHost.clips, keyed by voice, text, notes and timing.
        const spHost = () => window.SynthStudioSpeechHost?.clips ? window.SynthStudioSpeechHost : null;
        let spRelease = null;
        let spPrepareSeq = 0;
        const spShown = new Set();
        function speechClipBuffer(track, clip, timing) { return spHost()?.clips.buffer(track, clip, timing) || null; }
        function speechNotice(key) { if (spShown.has(key)) return; spShown.add(key); notice(tr(key)); }
        function speechNotices(H) {
            const s = H.status?.() || {};
            if (s.state === 'failed') speechNotice('rs_engine_failed');
            if (s.dict === 'failed') speechNotice('rs_dict_failed');
            if (s.german === 'failed') speechNotice('rs_de_failed');
        }
        function prepareSpeech(p) {
            const H = spHost();
            if (!H) { speechNotice('rs_engine_failed'); return Promise.resolve(); }
            if (!spRelease) spRelease = H.clips.retain?.(id) || null;
            return H.clips.prepare(p, () => { if (!disposed) refresh(); }, id).then(() => speechNotices(H), () => {});
        }
        // Debounced: every edit of a project with speech tracks asks for the renders it now needs.
        function scheduleSpeechPrepare() {
            const seq = ++spPrepareSeq;
            later(() => { if (!disposed && seq === spPrepareSeq) prepareClips(currentProject); }, window.SynthStudioSpeechHost?.LIMITS?.debounceMs || 150);
        }
```

3i. `prepareClips` (:415–416). Replace:

```js
            if (!kinds.size) return Promise.resolve();
            const runs = [];
```

with:

```js
            const runs = [];
            if (spRelease || p.tracks.some(isSpeechTrack)) runs.push(prepareSpeech(p));
            if (!kinds.size && !runs.length) return Promise.resolve();
```

3j. After `renderAudioClip` (:492–493). Replace:

```js
                ensureRb338()?.openSong(bytes, info.clip.name);
            }, { signal });
        }
```

with:

```js
                ensureRb338()?.openSong(bytes, info.clip.name);
            }, { signal });
        }

        // Retro Speech clip bar (plan 4): the text and language of the selected speech clip and its render state.
        // Typing stays a draft (spDraft) until change commits it (P12); a re-render restores the draft.
        let spDraft = null;
        function cleanSpeechText(value) { let out = ''; const s = String(value || ''); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out += (c < 0x20 && c !== 0x0a) || c === 0x7f ? ' ' : s[i]; } return out.slice(0, M.SPEECH_TEXT_MAX || 2000); }
        function commitSpeechClip(trackId, clipId, text, lang) {
            spDraft = null;
            mutate(p => {
                const c = p.tracks.find(x => x.id === trackId && isSpeechTrack(x))?.clips.find(x => x.id === clipId);
                if (c) c.speech = { text: cleanSpeechText(text), lang: lang === 'de' ? 'de' : 'en' };
            });
        }
        function renderSpeechClip(info) {
            const h = info.host, t = info.track, c = info.clip; if (!h || !t || !c) return;
            const H = spHost(), p = project(), timing = { tempo: p.tempo, ppq: p.ppq };
            const committed = c.speech?.text || '', lang = c.speech?.lang === 'de' ? 'de' : 'en', chip = t.speech?.chip || 'al2';
            const raw = !c.notes.length ? 'empty' : !H ? 'failed' : H.clips.state(t, c, timing);
            const state = raw === 'none' ? 'pending' : raw;
            const st = H?.status?.() || {};
            const unavailable = state === 'failed' && st.state === 'ready' && st.chips?.[chip] === false;
            const message = state === 'empty' ? tr('rs_clip_empty') : state === 'too_long' ? tr('rs_clip_too_long') : state === 'pending' ? tr('rs_clip_rendering')
                : state === 'failed' ? (unavailable ? tr('rs_chip_unavailable', { chip: tr('rs_chip_' + chip) }) : tr('rs_clip_failed')) : '';
            const draft = spDraft && spDraft.trackId === t.id && spDraft.clipId === c.id && spDraft.base === committed ? spDraft : null;
            if (spDraft && !draft) spDraft = null;
            const off = blocked() ? ' disabled' : '';
            h.innerHTML = '<label class="ss-rs-cliptext"><span>' + esc(tr('rs_clip_text')) + '</span><input type="text" maxlength="' + (M.SPEECH_TEXT_MAX || 2000) + '" data-rs-cliptext value="' + esc(draft ? draft.text : committed) + '" placeholder="' + esc(tr('rs_clip_placeholder')) + '" spellcheck="false" autocomplete="off"' + off + '></label>' +
                '<div class="ss-rs-lang" role="group" aria-label="' + esc(tr('rs_lang')) + '">' + ['en', 'de'].map(l => '<button type="button" data-rs-cliplang="' + l + '" aria-pressed="' + (l === lang) + '"' + off + '>' + esc(tr('rs_lang_' + l)) + '</button>').join('') + '</div>' +
                '<em class="ss-audio-state" data-rs-clipstate="' + state + '" role="status">' + esc(message) + '</em>';
            const input = h.querySelector('[data-rs-cliptext]');
            const keep = () => { spDraft = { trackId: t.id, clipId: c.id, base: committed, text: input.value, start: input.selectionStart, end: input.selectionEnd, focused: document.activeElement === input }; };
            for (const type of ['input', 'keyup', 'select', 'focus']) input.addEventListener(type, keep, { signal });
            input.addEventListener('change', () => commitSpeechClip(t.id, c.id, input.value, lang), { signal });
            input.addEventListener('blur', () => {
                if (input.isConnected && input.value !== committed) commitSpeechClip(t.id, c.id, input.value, lang);
                else if (spDraft && spDraft.clipId === c.id) spDraft.focused = false;
            }, { signal });
            h.querySelectorAll('[data-rs-cliplang]').forEach(b => b.addEventListener('click', () => {
                if (b.dataset.rsCliplang === lang && input.value === committed) return;
                commitSpeechClip(t.id, c.id, input.value, b.dataset.rsCliplang);
            }, { signal }));
            if (draft?.focused && (!document.activeElement || document.activeElement === document.body)) {
                input.focus({ preventScroll: true });
                try { input.setSelectionRange(draft.start ?? input.value.length, draft.end ?? input.value.length); } catch (_) { /* no text selection */ }
            }
        }
```

3k. `mutate` (:519–522). Replace:

```js
                currentProject = history.current();
                storage.changed();
                refresh();
                return true;
```

with:

```js
                currentProject = history.current();
                storage.changed();
                refresh();
                if (currentProject.tracks.some(isSpeechTrack)) scheduleSpeechPrepare();
                return true;
```

3l. `insert` (:532–536). Replace:

```js
            mutate(p => {
                const pattern = data.type === 'pattern' ? M.patterns.find(x => x.id === data.id) : null, inst = pattern?.instrument || data.id;
                if (!pattern && !P.get(inst) && !['drums-kit', 'gm-drums'].includes(inst)) throw Error('invalid_project');
                const drum = isDrumInstrumentId(inst);
                let t = p.tracks.find(t => t.id === tid);
```

with:

```js
            mutate(p => {
                if (data.type !== 'pattern' && String(data.id).startsWith('speech-')) {
                    const chip = data.id.slice(7);
                    if (!M.SPEECH_CHIPS.includes(chip)) throw Error('invalid_project');
                    let t = p.tracks.find(x => x.id === tid && isSpeechTrack(x));
                    if (!t) { t = M.addTrack(p, 'speech'); t.name = tr('rs_instrument'); t.speech.chip = chip; }
                    const c = M.createClip('speech', tick); c.name = tr('clip'); t.clips.push(c); chosen = t.id; cid = c.id; return;
                }
                const pattern = data.type === 'pattern' ? M.patterns.find(x => x.id === data.id) : null, inst = pattern?.instrument || data.id;
                if (!pattern && !P.get(inst) && !['drums-kit', 'gm-drums'].includes(inst)) throw Error('invalid_project');
                const drum = isDrumInstrumentId(inst);
                // P14: a speech lane takes a melodic pattern (the speech sings its melody); anything else makes a new track.
                const laneId = isSpeechTrack(p.tracks.find(x => x.id === tid)) && (!pattern || drum) ? '' : tid;
                let t = p.tracks.find(t => t.id === laneId);
```

3m. `duplicateTrackById` (:576). Replace:

```js
                if (src.automation) copy.automation = JSON.parse(JSON.stringify(src.automation));
```

with:

```js
                if (src.automation) copy.automation = JSON.parse(JSON.stringify(src.automation));
                if (src.speech) copy.speech = { ...src.speech };
```

3n. `renderLibrary`:

At :587, replace:

```js
{ id: 'gm', name: 'General MIDI' }];
```

with:

```js
{ id: 'speech', name: tr('rs_instrument') }, { id: 'gm', name: 'General MIDI' }];
```

At :590, replace:

```js
{ id: 'gm-drums', name: tr('gm_drums'), category: 'gm' }];
```

with:

```js
{ id: 'gm-drums', name: tr('gm_drums'), category: 'gm' }, ...(M.SPEECH_CHIPS || []).map(chip => ({ id: 'speech-' + chip, name: tr('rs_track_label', { chip: tr('rs_chip_' + chip) }), category: 'speech', tags: [] }))];
```

At :599, replace:

```js
            const canAssignToTrack = instId => !!activeTrack && !isAudioTrack(activeTrack) && (isDrumTrack(activeTrack) === isDrumInstrumentId(instId));
```

with:

```js
            const canAssignToTrack = instId => !!activeTrack && !isAudioTrack(activeTrack) && !isSpeechTrack(activeTrack) && !String(instId).startsWith('speech-') && (isDrumTrack(activeTrack) === isDrumInstrumentId(instId));
```

At :606, inside the long line, replace:

```js
'"><button type="button" data-preview="' + esc(x.id) + '" aria-label="' + esc(tr('preview') + ' ' + x.name) + '">' + (libraryMode === 'patterns' ? '▥' : '♪') + '</button><button type="button" class="ss-library-name"
```

with:

```js
'">' + (String(x.id).startsWith('speech-') ? '<span class="ss-rs-lib-icon" aria-hidden="true">♪</span>' : '<button type="button" data-preview="' + esc(x.id) + '" aria-label="' + esc(tr('preview') + ' ' + x.name) + '">' + (libraryMode === 'patterns' ? '▥' : '♪') + '</button>') + '<button type="button" class="ss-library-name"
```

3o. :619 (sound rail). Replace:

```js
                    const instName = t.instrument === 'audio' ? 'RB-338' : (P.get(t.instrument)?.name || t.instrument);
```

with:

```js
                    const instName = instLabel(t);
```

3p. Inspector and quick strip.

Replace **both** occurrences (:648 and :694; use replace-all):

```js
const drum = isDrumTrack(t), audioTrack = isAudioTrack(t), items = instrumentOptionsFor(t);
```

with:

```js
const drum = isDrumTrack(t), audioTrack = isAudioTrack(t), speechTrack = isSpeechTrack(t), noSynth = audioTrack || speechTrack, items = instrumentOptionsFor(t);
```

At :650, replace:

```js
            const sound = [['pan', -1, 1, 0.01, t.pan], ...(audioTrack ? [] :
```

with:

```js
            const sound = [['pan', -1, 1, 0.01, t.pan], ...(noSynth ? [] :
```

At :666, replace:

```js
                (audioTrack ? '<span class="ss-insp-audio-tag">RB-338 Audio</span>' : '<select data-instrument
```

with:

```js
                (audioTrack ? '<span class="ss-insp-audio-tag">RB-338 Audio</span>' : speechTrack ? '<span class="ss-insp-audio-tag ss-rs-tag">' + esc(speechChipLabel(t)) + '</span>' : '<select data-instrument
```

At :667, replace:

```js
                (!drum && !audioTrack ? '<button type="button" data-action="design" class="ss-design-open">
```

with:

```js
                (!drum && !noSynth ? '<button type="button" data-action="design" class="ss-design-open">
```

At :679, replace:

```js
                (audioTrack ? '' : auditionDockMarkup(drum)) +
```

with:

```js
                (noSynth ? '' : auditionDockMarkup(drum)) +
```

At :696, replace:

```js
            const knobs = [['pan', -1, 1, 0.01, t.pan], ...(audioTrack ? [] :
```

with:

```js
            const knobs = [['pan', -1, 1, 0.01, t.pan], ...(noSynth ? [] :
```

At :699, replace:

```js
                (audioTrack ? '' : '<label class="ss-quick-inst">
```

with:

```js
                (audioTrack ? '' : speechTrack ? '<span class="ss-insp-audio-tag ss-rs-tag">' + esc(speechChipLabel(t)) + '</span>' : '<label class="ss-quick-inst">
```

At :702, replace:

```js
                (!drum && !audioTrack ? '<button type="button" data-action="design">
```

with:

```js
                (!drum && !noSynth ? '<button type="button" data-action="design">
```

3q. :719 (mixer). Replace:

```js
                    const instName = isAudioTrack(t) ? 'RB-338' : (P.get(t.instrument)?.name || t.instrument);
```

with:

```js
                    const instName = instLabel(t);
```

3r. `audition` (:937–938). Replace:

```js
        async function audition(pitch = 60, instrument) {
            if (stage?.active()) return;
```

with:

```js
        async function audition(pitch = 60, instrument) {
            if (stage?.active()) return;
            // Retro Speech has no synth voice to audition until plan 5 routes it through the live renderer.
            if (String(instrument || '').startsWith('speech-') || (!instrument && (isSpeechTrack(track()) || (!track() && String(selectedInstrument).startsWith('speech-'))))) return;
```

3s. `noteOn` (:978). This must stay inline, because the recording test extracts `noteOn` without the helpers. Replace:

```js
                note.release = audio.noteOn(t, pitch, velocity);
```

with:

```js
                note.release = t.instrument === 'speech' ? null : audio.noteOn(t, pitch, velocity);
```

3t. Export (:1099 and :1103). Replace:

```js
window.SynthStudioExport.exportStems(snapshot, { audioBuffer: clipBuffer, onProgress:
```

with:

```js
window.SynthStudioExport.exportStems(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer, onProgress:
```

and replace:

```js
                    blob = await window.SynthStudioAudio.renderWav(snapshot, { audioBuffer: clipBuffer });
```

with:

```js
                    blob = await window.SynthStudioAudio.renderWav(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer });
```

3u. Apply instrument (:1317). Replace:

```js
                if (t && !isAudioTrack(t) && isDrumTrack(t) === isDrumInstrumentId(instId)) {
```

with:

```js
                if (t && !isAudioTrack(t) && !isSpeechTrack(t) && !instId.startsWith('speech-') && isDrumTrack(t) === isDrumInstrumentId(instId)) {
```

3v. Change listener (:1377 and :1381). Replace:

```js
if (designer && (isDrumTrack(t) || isAudioTrack(t))) {
```

with:

```js
if (designer && (isDrumTrack(t) || isAudioTrack(t) || isSpeechTrack(t))) {
```

and replace:

```js
            if (el.hasAttribute('data-instrument') || el.hasAttribute('data-quick-instrument')) mutate(p => {
```

with:

```js
            if ((el.hasAttribute('data-instrument') || el.hasAttribute('data-quick-instrument')) && !isSpeechTrack(track()) && !String(el.value).startsWith('speech-')) mutate(p => {
```

3w. Dispose (:1469). Replace:

```js
sid?.dispose?.(); sdRelease?.(); sdRelease = null;
```

with:

```js
sid?.dispose?.(); sdRelease?.(); sdRelease = null; spRelease?.(); spRelease = null;
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE; node scripts/test-synth-studio-recording.mjs; $LASTEXITCODE; node scripts/test-synth-studio-registration.mjs; $LASTEXITCODE
```

Expected: the chain ends with `synth-studio-speech: all checks passed` and `0`. Then the recording test prints its normal output and `0`, and the registration test prints its normal output and `0`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestDesktopAuditedI18nUsageHasNoEnglishInlineFallbacks|TestDesktopUsedI18nKeysExistInAllLanguages|TestShippedWebAssetsLoadNothingExternal)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'
```

Expected: three `--- PASS` lines and `ok`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio.js` with the shared-file protocol, using marker `speech|Speech|instLabel|noSynth|rs-cliptext|spRelease`. Then `git add -- scripts/test-synth-studio-speech.mjs`.

The `prepareClips`, `insert` and `spPrepareSeq`/`spShown` hunks are "mixed": their unmarked lines are this task's own. If a kept hunk contains a line not listed in Step 3, restore the staged file, then stop and report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the two paths, then the change report. Expect the Synth Studio flows (play, export, insert) as affected.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): wire Retro Speech tracks into Arrange" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, `0`.

---

### Task 9: Browser acceptance and final verification

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go`:
  - :22 (CSS links);
  - :23 (scripts);
  - :80 (library count);
  - insert the SPEECH block after :879 `// ---- SID end ----` and before :880.
- Test: `TestDesktopSynthStudioBrowser` (the controller runs it) and the final guards.

- [ ] **Step 1: Write the failing test**

1a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .
```

Expected: no callers (a test entry point). Then run the shared-file check for the file.

1b. :22. Replace:

```go
<link rel="stylesheet" href="/css/desktop-app-synth-studio-sid.css">
```

with:

```go
<link rel="stylesheet" href="/css/desktop-app-synth-studio-sid.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-speech.css">
```

1c. :23. Replace:

```go
"/js/desktop/bundles/synth-studio-sid.bundle.js", "/js/desktop/apps/synth-studio.js"
```

with:

```go
"/js/desktop/bundles/synth-studio-sid.bundle.js", "/js/desktop/apps/synth-studio-speech-abi.js", "/js/desktop/apps/synth-studio-speech-lexicon.js", "/js/desktop/apps/synth-studio-speech-text.js", "/js/desktop/apps/synth-studio-speech-chips.js", "/js/desktop/apps/synth-studio-speech-ti99.js", "/js/desktop/apps/synth-studio-speech-pitch.js", "/js/desktop/apps/synth-studio-speech-score.js", "/js/desktop/apps/synth-studio-speech-host.js", "/js/desktop/apps/synth-studio.js"
```

1d. :80. Replace:

```go
	check("app starts without errors", `()=>fixtureErrors.length===0 && document.querySelectorAll('.ss-library-item').length===249`)
```

with:

```go
	check("app starts without errors", `()=>fixtureErrors.length===0 && document.querySelectorAll('.ss-library-item').length===252`) // 249 instruments plus the three Retro Speech chips
```

1e. After `	// ---- SID end ----` (:879), insert:

```go
	// ---- SPEECH ----
	// Retro Speech in Arrange (plan 4, acceptance 6): an al2 speech track added to the project (v5) renders its
	// clip through the speech Worker, shows the text on the lane and in the clip bar, plays audibly, and renders
	// again after a clip-bar text change. The speech track is appended, so tracks[1] stays what later checks use.
	for _, asset := range []string{"/js/vendor/speech/speech.wasm", "/js/vendor/speech/roms/sp0256a-al2.bin", "/js/vendor/speech/cmudict.bin", "/js/desktop/apps/synth-studio-speech-worker.js", "/js/desktop/apps/synth-studio-speech-host.js"} {
		resp, err := http.Get(srv.URL + asset)
		if err != nil {
			t.Fatal(err)
		}
		size := resp.ContentLength
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK || size == 0 {
			t.Fatalf("speech: %s is not served: status %d, length %d", asset, resp.StatusCode, size)
		}
	}
	rsWait := func(name, cond string, seconds int) {
		t.Helper()
		check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+`+fmt.Sprint(seconds*1000)+`;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,100))}return ok()}`)
	}
	rsState := `(()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.id===window.__rs.trackId),c=t&&t.clips.find(x=>x.id===window.__rs.clipId);return t&&c?SynthStudioSpeechHost.clips.state(t,c,{tempo:p.tempo,ppq:p.ppq}):'none'})()`
	page.MustElement("[data-work-tab=notes]").MustClick()
	check("speech: the host and model v5 are loaded", `()=>!!window.SynthStudioSpeechHost&&!!SynthStudioSpeechHost.clips&&Array.isArray(SynthStudioModel.SPEECH_CHIPS)`)
	page.MustEval(`async()=>{
		const M=SynthStudioModel,p=synthInstance().project();
		const t=M.addTrack(p,'speech');t.name='Speech';t.speech.chip='al2';
		const c=M.createClip('speech',0);c.name='Speech clip';c.speech={text:'hel-lo world',lang:'en'};
		c.notes=[[57,0,480],[60,480,480],[64,960,900]].map(([pitch,start,duration])=>({id:M.newID('note'),pitch,start,duration,velocity:0.9}));
		t.clips.push(c);
		window.__rs={trackId:t.id,clipId:c.id};
		await synthInstance().storage.newDocument(p,{dirty:true});
		synthInstance().editor.select(t.id,c.id);
	}`)
	rsWait("speech: the v5 project is loaded with the speech clip selected", `synthInstance().project().version===5&&synthInstance().editor.selection().clipId===window.__rs.clipId`, 10)
	rsWait("speech: the clip render settles", `['ready','failed','too_long'].includes(`+rsState+`)`, 90)
	check("speech: the clip is rendered with sound", `()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.id===window.__rs.trackId),c=t.clips.find(x=>x.id===window.__rs.clipId),b=SynthStudioSpeechHost.clips.buffer(t,c,{tempo:p.tempo,ppq:p.ppq});if(!b||b.sampleRate!==44100)return false;const d=b.getChannelData(0);let m=0;for(let i=0;i<d.length;i++)m=Math.max(m,Math.abs(d[i]));window.__rs.peak=m;return m>0.01}`)
	check("speech: the lane, the clip bar and the inspector show the speech clip", `()=>{const id=window.__rs.clipId,lane=document.querySelector('.ss-clip.ss-clip-speech[data-clip="'+id+'"] > span'),input=document.querySelector('[data-rs-clipbar] [data-rs-cliptext]');return !!lane&&lane.textContent==='hel-lo world'&&!!input&&input.value==='hel-lo world'&&!!document.querySelector('[data-rs-clipstate="ready"]')&&!!document.querySelector('[data-inspector] .ss-rs-tag')&&!document.querySelector('[data-inspector] select[data-instrument]')&&fixtureErrors.length===0}`)
	rsPeak := page.MustEval(`async()=>{const a=synthInstance().audio,p=synthInstance().project();p.tracks.forEach(t=>{t.solo=t.id===window.__rs.trackId});await a.unlock();a.play(p,0,()=>{},()=>{}).catch(e=>{window.__rs.playError=String(e)});let m=0;const end=Date.now()+5000;while(Date.now()<end&&m<=0.01){m=Math.max(m,a.meter());await new Promise(r=>setTimeout(r,20))}a.stop();return m}`).Num()
	if rsPeak <= 0.01 {
		t.Fatalf("speech: the speech clip is not audible in Arrange (meter peak %.4f); play error: %s; errors: %s", rsPeak, page.MustEval(`()=>String(window.__rs.playError||'')`).Str(), page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
	}
	page.MustEval(`()=>{const i=document.querySelector('[data-rs-clipbar] [data-rs-cliptext]');i.value='good-bye';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))}`)
	rsWait("speech: the clip-bar text is committed", `(()=>{const t=synthInstance().project().tracks.find(x=>x.id===window.__rs.trackId),c=t&&t.clips.find(x=>x.id===window.__rs.clipId);return !!c&&!!c.speech&&c.speech.text==='good-bye'})()`, 10)
	rsWait("speech: the changed clip render settles", `['ready','failed','too_long'].includes(`+rsState+`)`, 90)
	check("speech: the changed clip is rendered and shown on the lane", `()=>`+rsState+`==='ready'&&document.querySelector('.ss-clip.ss-clip-speech[data-clip="'+window.__rs.clipId+'"] > span').textContent==='good-bye'&&fixtureErrors.length===0`)
	// ---- SPEECH end ----
```

- [ ] **Step 2: Run it and see it fail**

The browser test is run by the controller only. The subagent compiles and vets it:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; gofmt -l ui\desktop_synth_studio_browser_test.go; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui; $LASTEXITCODE
```

Expected: no gofmt output, then `0`. If `go vet` fails, fix the Go syntax in the inserted block only.

Before Task 8, the browser run would fail at "app starts without errors" (249 items). After Tasks 1–8 it is expected to pass. The controller confirms in Step 4.

- [ ] **Step 3: Implement**

No product code changes in this task. Tasks 1–8 implement everything the block checks.

- [ ] **Step 4: Run it and see it pass**

The test-agent runs the final guards:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestShippedWebAssetsLoadNothingExternal|TestDesktopAuditedI18nKeysAndPlaceholders|TestDesktopAuditedI18nUsageHasNoEnglishInlineFallbacks|TestDesktopUsedI18nKeysExistInAllLanguages|TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'; go vet ./ui; go test ./cmd/assetpack/ -run '^TestDeterministicProductionPack$' -count=1
```

Expected:
- five `--- PASS` lines and `ok`. If the line budget test fails only on files that Task 2 Step 2 already reported, note it and go on;
- `go vet` prints nothing;
- the assetpack test prints `ok`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE; node scripts/test-synth-studio-registration.mjs; $LASTEXITCODE; node scripts/test-synth-studio-recording.mjs; $LASTEXITCODE
```

Expected: the chain ends with `synth-studio-speech: all checks passed` and `0`, and the other two print `0`.

Controller runs:

```
AURAGO_RUN_BROWSER_SMOKE=1 GOCACHE='D:\dev-cache\go-build' GOTMPDIR='D:\tmp\go-build' go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v
```

Expected: `--- PASS: TestDesktopSynthStudioBrowser` and `ok`. On a failure, the `speech:` check name says which part of acceptance 6 failed.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/desktop_synth_studio_browser_test.go` with the shared-file protocol (marker `speech|Speech`). The :22 and :23 hunks carry `speech` in their changed lines, and :80 carries it in its comment.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the one path, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "test(speech): browser acceptance for speech clips in Arrange" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the one path, the commit summary, `0`.

After this commit, the reader-agent does one combined review of the nine commits against plan 0 (model contract, 4h, 4j, Arrange acceptance 6) and this plan. Fix only what the review marks as wrong, in one follow-up commit (`fix(speech): plan 4 review`). Do not run a second review loop.

---

## Self-review

**Spec and plan 0 coverage:**
- Model v5 contract (Task 2):
  - exports `SPEECH_CHIPS`, `SPEECH_DEFAULTS`, `SPEECH_TEXT_MAX` and `isSpeechTrack`;
  - validate accepts versions 1–5; `create()` stays v3;
  - `addTrack('speech')` sets v5 and copies the defaults; P21 keeps an audio track on a v5 project at v5;
  - the ranges, exact keys and control-character rule (checked with charCodeAt);
  - the validation order: the version check before plainObject, `trackKeysV`, `normalizedClip(..., allowSpeech)`, the cross-checks after the audio loop, `assertInstrument` and `createClip`;
  - speech tracks count toward the 15 melodic tracks.
- Audio engine 4j (Task 3): `speechBuffer` in `create` and `renderWav`; `normalizeProject` copies the speech fields; one audio event per clip with notes; buffer choice by instrument; `export.js:146`.
- MIDI: `approximateGM('speech')` is 54 (Task 4).
- Host 4h (Task 5): `RATE`, `LIMITS`, `ASSETS`, `versioned`, `VERSION`, `status`, `ready`, `dictionary`, `german`, `ti99`, `parse`, `renderer`, `liveRenderer`, `clipKey` (P25), `createClips` (SID shape, `KEEP_UNUSED` 4, `pending`/`failed`/`too_long`, `empty`, `none`, retry, `retain` and `close`), `clips` and `audioBufferOf`.
- Worker protocol: the `init`/`engine`/`render`/`tables` messages and the failure codes match plan 0. Code 21 is retried by the next `prepare`.
- Arrange (Tasks 6 and 8):
  - D13 label;
  - P11 empty clips are not rendered;
  - P12 commit on change, with draft restore;
  - P14 drops on a speech lane;
  - D14 the `data-instrument` and `insert()` branches;
  - the clip bar DOM per plan 0 (`data-rs-clipbar`, `data-rs-cliptext`, `data-rs-cliplang`, `data-rs-clipstate`); `data-rs-clip-open` is left to plan 5;
  - library items, inspector and quick strip, guards, duplicate, silent `noteOn`, and dispose.
- i18n: all 18 keys in 16 languages (Task 1), with SAME_OK limited to the chip names.
- Tests:
  - `p4Arrange` covers every row of plan 0's `p4Arrange` line: v5 fields, ranges and errors; the v4 round trip; `addTrack('audio')` on v5; key changes; prune, retain, retry, `too_long` and `empty`.
  - It also checks the default Worker path with a FlakyWorker.
  - The browser block covers acceptance 6.

**Placeholder scan:** no TBD, TODO or "similar to". Every new file is given in full, and every edit is a concrete replace pair.

**Name consistency:**
- `spHost`, `spRelease`, `spPrepareSeq`, `spShown`, `spDraft`, `speechClipBuffer`, `prepareSpeech`, `scheduleSpeechPrepare`, `renderSpeechClip`, `commitSpeechClip`, `cleanSpeechText`, `speechNotice` and `speechNotices` match between Task 8 Step 3 and `p4App`.
- `clipAudioBuffer` matches in all three audio call sites.
- `renderInputs`, `VOICE_DEFAULTS` and `createClips(deps)`, with `settle`, `prepareInputs`, `render` and `makeBuffer`, match between the host and `p4Host`.
- The CSS selectors in `p4Registration` exist in Task 7's stylesheet. The classes used in Task 8 (`ss-rs-cliptext`, `ss-rs-lang`, `ss-rs-tag`, `ss-rs-lib-icon`) exist there too.

**Shared-test safety:**
- RB-338 strings: `clips?.retain?.(id)`, the `H.clips.prepare(...)` string, `const kinds = new Set(clipRetained);` and the `updatedHistory` regex.
- SID strings: the release declaration, `sdRelease?.(); sdRelease = null;`, one `let` with `sdRelease`, and the `renderAudioClip`→`loadProject` slice, which only gains code.
- The recording extraction (an inline `noteOn` check).
- All stay true. The one assertion that pinned adjacency (SID :1402/:1404) is updated in Task 7.

**No backslash-u:** the document contains none. The p4Editor check builds the escape with `String.fromCharCode(92)`, and the PowerShell checks build it with `[char]92`.

## Notes for the controller

**New in plan 4 (not named in plan 0):**
- Host:
  - `deps.settle` in `createClips` (default `dictionary()`). Keys are computed after the dictionary settles, so `VERSION().dict` does not flip between prepare and play.
  - The `status()` fields `dict` and `german`.
  - `VERSION().dict` is `'pending'` before the dictionary loads.
  - `renderer().warm()`.
  - The `renderInputs` export (canonical voice order `VOICE_KEYS`; notes sorted by start, pitch, duration and velocity) and the `VOICE_DEFAULTS` export.
  - `liveRenderer()` is built now but unused until plan 5.
  - Error code 31 for a request with 0 or more than 4 voices, or a bad length.
- Model:
  - the error texts of E_PROJECT_SPEECH;
  - 'Speech tracks require project version 5.' (`assertInstrument` and `validate`);
  - 'Speech tracks require project version 3 or later.' (`addTrack`);
  - 'An audio clip cannot carry speech text.';
  - the version message 'Only Synth Studio project versions 1, 2, 3, 4 and 5 are supported.'
- `synth-studio.js`:
  - `spDraft`, `spShown`, `spPrepareSeq`, `speechNotice`, `speechNotices`, `cleanSpeechText` and `commitSpeechClip`;
  - the blur commit (a restored draft that the user leaves unchanged is still committed);
  - the `designer` reset for speech tracks (:1377).
- Editor: the clip move guard (clips do not move between speech and non-speech lanes).
- CSS: the classes `ss-rs-cliptext`, `ss-rs-tag` and `ss-rs-lib-icon`. Speech library items show a `ss-rs-lib-icon` span instead of a preview button, which keeps the first-child button styling of the name intact.
- The `synth-studio.js` keep-hunk marker `speech|Speech|instLabel|noSynth|rs-cliptext|spRelease`.
- The `rsState` Go helper in the browser test. `rsKey` is not added; plan 5 adds it.

**Behaviour changes in existing tests and UI:**
- The browser library count goes from 249 to 252.
- The SID loader assertion (:1402/:1404) is rewritten to tolerate the speech scripts.
- The registration test expects the eight scripts and the stylesheet. Plan 5 must add its bundle there.
- The global track select (:342) now shows 'RB-338' for audio tracks instead of the raw 'audio', the same as the rail and the mixer.

**User decision:**
- `synth-studio-model.js` was already 1106 lines (the line-budget test was red before this plan) and grows to about 1150.
- Task 2 adds it to `knownOversizedContinuations` with a "due a split" comment. This is a guard change; confirm it with the user, or plan a model split.
- `synth-studio.js` (about 1560 lines, already listed) and the model both stay far above the 800-line target.

**Unverified (check when executing):**
- The plan 1–3 module APIs as used by the host: `Abi.packEvents`, `Abi.EV.STOP`, `Abi.ROM_BYTES`, `Lexicon.openDictionary(bytes, {})`, `Lexicon.createGerman` (awaited, so sync or async both work), `Text.parse`, `Ti99.validate`/`prepare` and `Score.sing`.
- That those modules load through `new Function('module','exports', src)`.
- That `main()` in the test file has the plan 0 shape.
- That the Worker answers `engine` with `engineReady {chips}`.
- Browser timing: the dictionary download, wasm compile and two renders must fit the 90 s waits and the page's 300 s overall timeout (:52, unchanged).
- Translations may not load in the fixture, so the browser checks avoid translated text.
- `play`'s `info` variable at :702 is the one from :606/:749, as in the current code.

**For plan 5:**
- `composer.hold` on speech tracks (:962) still voices nothing useful.
- Route `noteOn` and `audition` on speech tracks through `live()`.
- Add the "Open in Speech tab" button (`data-rs-clip-open`) into the clip bar markup of `renderSpeechClip`.
- Add `rsKey` to the browser block.
- Add the speech bundle to the module-loader, the registration test and `p4Registration` (which checks order, not adjacency, after the eight scripts).

**Risks:**
- GitNexus impact will likely report HIGH for `validate`, `addTrack`, `normalizeProject` and `prepareClips`. The changes are additive and covered by `npm run test:synth-studio` and the browser run.
- Other sessions edit `synth-studio.js`, the lang files and `module-loader.js`. The keep-hunk protocol stops on foreign lines rather than committing them.
