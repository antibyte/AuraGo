# Synth Studio Retro Speech — Plan 2: Text Front End Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn lyric text (English and German) into phones and syllables for the speech chips, with pinned, reproducible dictionary and rule data.

**Architecture:** The content script gets the text groups through a new helper module that packs CMUdict into `cmudict.bin`, compiles the patched Epitran German rules into `de-rules.json` and writes `NOTICE.txt` sections 3–5. Two UMD files hold the runtime: `synth-studio-speech-lexicon.js` (dictionary index, NRL fallback, German engine) and `synth-studio-speech-text.js` (phone set, syllables, numbers, letters, tokenizer, `parse`). Both expose exactly plan 0 section 4d and are tested in the Node section `p2Text`.

**Tech Stack:** Node 18+ ES modules (`node:zlib`, `node:crypto`, `fetch`), browser and Node UMD JavaScript, `DecompressionStream('gzip')`, JSON data files, PowerShell.

**Binding inputs:** plan 0 (`plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

| Path | Action | Responsibility |
|---|---|---|
| `scripts/build-speech-content-text.mjs` | Create (new in plan 2) | The text groups of the content script: CMUD v1 packer, Epitran rule compiler, patches, NOTICE sections 3–5; registers the `cmudict`, `epitran` and `nrl` groups (each with `build`, `check`, `pin`) in plan 1's `GROUPS` |
| `tools/speech-content/de-patches.json` | Create | Patches P1–P11 as exact-once line substitutions, plus the prefix split |
| `scripts/build-speech-content.mjs` | Modify (plan 1's file) | One line in `main()`: a dynamic import of the text module, which registers its groups in `GROUPS` |
| `tools/speech-content/sources.json` | Modify (plan 1's file) | The `cmudict`, `epitran` and `nrl` groups (plan 0 section 4m) |
| `ui/js/vendor/speech/cmudict.bin` | Create (generated) | CMUD v1, gzip |
| `ui/js/vendor/speech/de-rules.json` | Create (generated) | Compiled German rules |
| `ui/js/vendor/speech/NOTICE.txt` | Modify (generated sections) | Sections 3, 4 and 5 |
| `ui/js/desktop/apps/synth-studio-speech-lexicon.js` | Create | `SynthStudioSpeechLexicon`: CMUD decode and sparse index, `openDictionary`, NRL, German engine |
| `ui/js/desktop/apps/synth-studio-speech-text.js` | Create | `SynthStudioSpeechText`: phone set, syllables, numbers, letters, `tokenize`, `parse` |
| `scripts/test-synth-studio-speech.mjs` | Modify (shared) | Node section `p2Text` |
| `licences/THIRD_PARTY_NOTICES.md` | Modify (shared) | Section "Synth Studio Retro Speech — text data (CMUdict, Epitran, NRL rules)" |

## Preconditions (run once before Task 1)

Plan 2 runs after plan 1 is complete. Plan 1 creates `scripts/build-speech-content.mjs`, `tools/speech-content/sources.json`, `ui/js/vendor/speech/NOTICE.txt` (heading and sections 1–2), the `.gitignore` re-include for `ui/js/vendor/speech/**/*.bin`, and `scripts/test-synth-studio-speech.mjs` with `p1Engine` and `main()`.

- [ ] **Check plan 1's outputs.**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; @('scripts/build-speech-content.mjs','tools/speech-content/sources.json','ui/js/vendor/speech/NOTICE.txt','scripts/test-synth-studio-speech.mjs') | ForEach-Object { "$_ " + (Test-Path $_) }
```
Expected: four lines, each ending in `True`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern 'await p1Engine\(\);','^async function main\(\)','all checks passed'
```
Expected: three matches, one per pattern.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git check-ignore -q ui/js/vendor/speech/cmudict.bin; $LASTEXITCODE
```
Expected: `1` (the path is not ignored). If it prints `0`, stop and report: plan 1's re-include is missing.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs --check; $LASTEXITCODE
```
Expected: plan 1's check output, then `0`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; New-Item -ItemType Directory -Force C:\disposable\speech | Out-Null; node --version
```
Expected: `v18` or later.

- [ ] **Check the probe prototypes this plan adapts.** The code in this plan is the final, adapted form. These hashes confirm the source the adaptation was made from. They are full SHA-256 values.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $p = 'C:\disposable\speech-plan\text'; @(@('cmudict-pack.mjs','8e3922556a397c551efbbf423dfce85408d7688bffbcee27f3b3347a9f241a09'),@('cmudict-unpack.mjs','f36966677a0e24ef480a49bbaf95078648e0e6db1a94a1d689d60fc295e4f803'),@('nrl.mjs','8deadcee92b5102be5dc28210463b6100cc6e54c62ce8b475a61101213a2303d'),@('de-g2p.mjs','a482300e4da7b07f284cf2052cb21ae94da132d155717166460e72bd7b0e4c16'),@('numbers.mjs','9c26a7fbe2d50bba97faaa482b1cc0aa24a811253ec95b26132496d516d603e8'),@('syllables.mjs','39c6a00c7cb7be4957c1a3801d204a51c88782334627a8c2ae4403c148fe5002')) | ForEach-Object { $_[0] + ' ' + ((Get-FileHash (Join-Path $p $_[0]) -Algorithm SHA256).Hash.ToLower() -eq $_[1]) }
```
Expected: six lines, each ending in `True`. If one is `False`, STOP and report it to the controller: the code in this plan was adapted from a different file than the one on disk. Do not continue.

**Roles:** maker-agent writes the code and commits; test-agent runs the test commands (it cannot edit files); reader-agent does the one combined review in Task 8. The browser test is not needed for plan 2 (no UI).

**Shared-file rule for every task that touches `scripts/test-synth-studio-speech.mjs` or `licences/THIRD_PARTY_NOTICES.md`:** first run `git diff --quiet -- <file>; $LASTEXITCODE`. `0` means clean: edit, then `git add -- <file>`. `1` means another session has changes: edit anyway, then stage only your hunks with plan 0's `keep-hunk.mjs` and the marker `p2[A-Z]|P2_|speech|Speech` (test file) or `speech|Speech` (notices):

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\keep-hunk.mjs <file> "<marker>" C:\disposable\speech\own.patch
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git apply --cached C:\disposable\speech\own.patch
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached -- <file>
```
The cached diff must show only your lines. If `keep-hunk.mjs` does not exist yet, write it with the exact content from plan 0 section 5.

---

### Task 1: Text build module and German patches

**Files:**
- Create: `scripts/build-speech-content-text.mjs` (new in plan 2)
- Create: `tools/speech-content/de-patches.json`
- Modify: `scripts/test-synth-studio-speech.mjs` (created by plan 1; anchors by text: the line `async function main() {` and the line `await p1Engine();`)
- Test: `scripts/test-synth-studio-speech.mjs` (section `p2Text`)

Sources adapted: `C:\disposable\speech-plan\text\cmudict-pack.mjs` (`8e3922556a39…`: `parseCmudict`, `packEntries` → `packCmud`, `SYMBOLS` → `CMUD_SYMBOLS`) and `C:\disposable\speech-plan\text\de-g2p.mjs` (`a482300e4da7…`: `parseMap`, `compileRules`, `PATCHES`, `applyPatches`). Changes: the compiler wraps `a` in `(?<a>…)` as Epitran's `rules.py` does; metathesis rules are rejected; the map rejects duplicate keys; patches are whole-line runs kept in a JSON file; outputs are stored NFC, one entry per line.

- [ ] **Step 1: Write the failing test**

Run the shared-file check for `scripts/test-synth-studio-speech.mjs`. Then run the impact step for the function you edit:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern 'main\('
```
Expected: `main` is a generic name; the graph result may point elsewhere or be UNKNOWN. The text search shows only the definition and the final `main().catch(...)` call. Report the risk as LOW (a test entry point).

Insert this block directly above the line `async function main() {`:

```js
// ---- p2Text (plan 2): text front end -------------------------------------------------------------
import p2assert from 'node:assert/strict';
import p2fs from 'node:fs';
import p2path from 'node:path';
import { createHash as p2createHash } from 'node:crypto';
import { gunzipSync as p2gunzipSync } from 'node:zlib';
import { spawnSync as p2spawnSync } from 'node:child_process';
import { fileURLToPath as p2fileURLToPath, pathToFileURL as p2pathToFileURL } from 'node:url';

const P2_ROOT = p2path.resolve(p2path.dirname(p2fileURLToPath(import.meta.url)), '..');
const p2sha = (b) => p2createHash('sha256').update(b).digest('hex');
const p2read = (rel) => p2fs.readFileSync(p2path.join(P2_ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
function p2Load(rel) {
    const mod = { exports: {} };
    new Function('module', 'exports', p2fs.readFileSync(p2path.join(P2_ROOT, rel), 'utf8'))(mod, mod.exports);
    return mod.exports;
}
const p2Memo = new Map();
function p2Once(key, make) {
    if (!p2Memo.has(key)) p2Memo.set(key, make());
    return p2Memo.get(key);
}
const p2Build = () => p2Once('build', () => import(p2pathToFileURL(p2path.join(P2_ROOT, 'scripts', 'build-speech-content-text.mjs')).href));

async function p2BuildUnits() {
    const B = await p2Build();
    // CMUD v1 packing: 69 symbols (235 table bytes), sorted records, front coding, 0x80 + symbol index
    p2assert.equal(B.CMUD_SYMBOLS.length, 69);
    p2assert.equal(B.CMUD_SYMBOLS.join(' ').length, 235);
    const parsed = B.parseCmudict('hello HH AH0 L OW1\nhello(2) HH EH0 L OW1\nhellner HH EH1 L N ER0 # name\n');
    p2assert.deepEqual(parsed.entries, [['hello', 'HH AH0 L OW1'], ['hellner', 'HH EH1 L N ER0']]);
    const raw = B.packCmud(parsed.entries);
    p2assert.equal(raw.toString('latin1', 0, 4), 'CMUD');
    p2assert.deepEqual([raw[4], raw[5], raw.readUInt16LE(6), raw.readUInt32LE(8), raw.readUInt32LE(12)], [1, 0, 235, 2, 19]);
    p2assert.equal(raw.length, 16 + 235 + 19);
    p2assert.deepEqual([...raw.subarray(raw.length - 6)], [0x04, 0x6f, 0xa1, 0x86, 0xaa, 0xaf]);
    // Epitran rule files (rules.py at d917be7e): '#' -> ^ / $, '0' is empty, symbols pasted as text
    p2assert.deepEqual(B.compileEpitranRules('a -> b / # _ #'), [['(?<X>^)(?<a>a)(?<Y>$)', 'b']]);
    p2assert.deepEqual(B.compileEpitranRules('::v:: = a|e\n% comment\nh -> 0 / (::v::) _ (::v::)'),
        [['(?<X>(a|e))(?<a>h)(?<Y>(a|e))', '']]);
    p2assert.throws(() => B.compileEpitranRules('x -> y / (::nope::) _'), /undefined symbol/);
    p2assert.throws(() => B.compileEpitranRules('(?P<sw1>a)(?P<sw2>b) -> 0 / _'), /metathesis/);
    p2assert.deepEqual(B.parseEpitranMap('Orth,Phon\r\nsch,Dʃ\r\na,A'), [['sch', 'Dʃ'], ['a', 'A']]);
    p2assert.throws(() => B.parseEpitranMap('Orth,Phon\na,A\na,B\n'), /one-to-many/);
    // patches: whole lines, exactly once, in file order
    const doc = JSON.parse(p2read('tools/speech-content/de-patches.json'));
    p2assert.deepEqual(doc.patches.map((p) => p.id), ['P1', 'P2', 'P3a', 'P3b', 'P3c', 'P3d', 'P3e', 'P3f', 'P3g', 'P3h',
        'P4', 'P5a', 'P5b', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11']);
    p2assert.deepEqual(doc.prefixSplit.prefixes, ['ver', 'zer', 'ent', 'emp', 'be', 'ge', 'er']);
    p2assert.throws(() => B.applyDePatches({ map: 'Orth,Phon\na,A\n', post: '' }, doc), /P1 matched 0 times/);
    const tiny = { schema: 1, patches: [{ id: 'T1', file: 'post', find: ['b -> p / _ #'], replace: ['b -> p / _ #', 'n{U+0261} -> ŋ / _ #'] }] };
    const out = B.applyDePatches({ map: 'Orth,Phon\r\na,A\r\n', post: '% x\nb -> p / _ #\n' }, tiny);
    p2assert.equal(out.post, '% x\nb -> p / _ #\nn' + String.fromCodePoint(0x261) + ' -> ŋ / _ #\n');
    p2assert.equal(out.map, 'Orth,Phon\na,A\n');
    p2assert.throws(() => B.applyDePatches({ map: '', post: 'b -> p / _ #\nb -> p / _ #\n' }, tiny), /T1 matched 2 times/);
}

async function p2Text() {
    await p2BuildUnits();
    // ---- p2Text calls end ----
    console.log('p2Text: ok');
}

```

In `main()`, add this line directly after the line that holds `await p1Engine();`, with the same indentation:

```js
    await p2Text();
```

Later tasks insert their functions directly above the line `async function p2Text() {` and their calls directly above the line `    // ---- p2Text calls end ----`.

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: plan 1's `p1Engine` output, then an error `Cannot find module` naming `build-speech-content-text.mjs`, then `1`.

- [ ] **Step 3: Implement**

Create `tools/speech-content/de-patches.json` with exactly this content:

```json
{
  "schema": 1,
  "about": "AuraGo patches to Epitran deu-Latn at d917be7eebbc40a113a55c927103650a8e3f2e2d, applied by scripts/build-speech-content-text.mjs in this order to the NFD text of the map (epitran/data/map/deu-Latn.csv, CRLF read as LF) or the post rules (epitran/data/post/deu-Latn.txt). Each find is a run of whole lines that must occur exactly once; replace is the new run of lines ([] deletes the run). {U+XXXX} stands for that code point.",
  "patches": [
    { "id": "P1", "file": "map", "find": ["ew,juː"], "replace": [], "why": "ew -> juː fires across be-/ge- + w (Bewegung, Gewicht) and in ewig" },
    { "id": "P2", "file": "map", "find": ["ss,Ds"], "replace": ["ss,Dß"], "why": "ss stays voiceless: ß -> s runs after the s -> z rule (Strasse)" },
    { "id": "P3a", "file": "post", "find": ["A -> a / _ (::consonant::)(::consonant::)"], "replace": ["A -> a / _ (::consonant::|r)(::consonant::)"], "why": "r counts as the first of two consonants for the short vowel (Morgen, hundert, Wort)" },
    { "id": "P3b", "file": "post", "find": ["Æ -> ɛ / _ (::consonant::)(::consonant::)"], "replace": ["Æ -> ɛ / _ (::consonant::|r)(::consonant::)"], "why": "r counts as the first of two consonants for the short vowel (Morgen, hundert, Wort)" },
    { "id": "P3c", "file": "post", "find": ["E -> ɛ / _ (::consonant::)(::consonant::)"], "replace": ["E -> ɛ / _ (::consonant::|r)(::consonant::)"], "why": "r counts as the first of two consonants for the short vowel (Morgen, hundert, Wort)" },
    { "id": "P3d", "file": "post", "find": ["I -> ɪ / _ (::consonant::)(::consonant::)"], "replace": ["I -> ɪ / _ (::consonant::|r)(::consonant::)"], "why": "r counts as the first of two consonants for the short vowel (Morgen, hundert, Wort)" },
    { "id": "P3e", "file": "post", "find": ["O -> ɔ / _ (::consonant::)(::consonant::)"], "replace": ["O -> ɔ / _ (::consonant::|r)(::consonant::)"], "why": "r counts as the first of two consonants for the short vowel (Morgen, hundert, Wort)" },
    { "id": "P3f", "file": "post", "find": ["Ø -> œ / _ (::consonant::)(::consonant::)"], "replace": ["Ø -> œ / _ (::consonant::|r)(::consonant::)"], "why": "r counts as the first of two consonants for the short vowel (Morgen, hundert, Wort)" },
    { "id": "P3g", "file": "post", "find": ["U -> ʊ / _ (::consonant::)(::consonant::)"], "replace": ["U -> ʊ / _ (::consonant::|r)(::consonant::)"], "why": "r counts as the first of two consonants for the short vowel (Morgen, hundert, Wort)" },
    { "id": "P3h", "file": "post", "find": ["Y -> ʏ / _ (::consonant::)(::consonant::)"], "replace": ["Y -> ʏ / _ (::consonant::|r)(::consonant::)"], "why": "r counts as the first of two consonants for the short vowel (Morgen, hundert, Wort)" },
    { "id": "P4", "file": "post", "find": ["d -> t / _ #"], "replace": ["n{U+0261} -> ŋ / _ #", "d -> t / _ #"], "why": "final -ng is ŋ, not ŋk: final devoicing ran first (Bewegung, Ring)" },
    { "id": "P5a", "file": "post", "find": ["% Ichlaut and Auchlaut"], "replace": ["% Ichlaut and Auchlaut", "X -> k / _ (s)"], "why": "chs is ks even after front vowels (sechs)" },
    { "id": "P5b", "file": "post", "find": ["X -> k / _ (s)", "X -> x / _"], "replace": ["X -> x / (a|aː|o|oː|ɔ|u|uː|ʊ|aʊ{U+032F}) _", "X -> ç / _"], "why": "ach-laut only after back vowels, ich-laut elsewhere (Mädchen, Milch)" },
    { "id": "P6", "file": "post", "find": ["s -> z / [^{U+0361}] _ (::vowel::)"], "replace": ["s -> z / [^{U+0361}] _ (::vowel::|ɐ|n{U+0329}|l{U+0329}|m{U+0329})"], "why": "voice s before ɐ and syllabic n, l, m too (Häuser, tausend)" },
    { "id": "P7", "file": "post", "find": ["ː -> 0 / _ (::consonant::)(::consonant::)"], "replace": ["ː -> 0 / _ (::consonant::)(::consonant::)(?!{U+0329})"], "why": "keep the length mark before a syllabic consonant (Abend)" },
    { "id": "P8", "file": "map", "find": ["gu,{U+0261}"], "replace": [], "why": "gu -> ɡ deletes the u of gut, Bewegung, Gurke" },
    { "id": "P9", "file": "post", "find": ["% The short vowels"], "replace": ["% The short vowels", "D -> 0 / (::consonant::|r) _"], "why": "the gemination mark D only shortens a vowel right before it (Milch, Mensch, Kirche)" },
    { "id": "P10", "file": "post", "find": ["E -> ɛː / _"], "replace": ["E -> eː / _"], "why": "a long e is eː, not ɛː (Weg, Bewegung, ewig); ä keeps ɛː" },
    { "id": "P11", "file": "map", "find": ["u,U"], "replace": ["u,U", "uh,uː", "äh,ɛː"], "why": "add the missing lengthening-h digraphs uh and äh (Uhr, Kuh, zählen)" }
  ],
  "prefixSplit": {
    "prefixes": ["ver", "zer", "ent", "emp", "be", "ge", "er"],
    "why": "An unstressed prefix and its stem are transcribed as two words, so '#' rules see the stem start (ver|stehen, ge|sagt, be|wegung), and the primary stress goes on the stem. Not for be/ge + i (bei-, gei-), and only when the stem still holds a full vowel once a final -e/-en/-er/-el ending is removed. The code is unstressedPrefix() in ui/js/desktop/apps/synth-studio-speech-lexicon.js."
  }
}
```

Create `scripts/build-speech-content-text.mjs` with exactly this content:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech, plan 2: the text groups of the content script (plan 0 section 4m).
// Importing this file registers the groups "cmudict", "epitran" and "nrl" in plan 1's GROUPS
// (scripts/build-speech-content.mjs), each with build(group), check(group, problems) and pin(group).
// Plan 1's main() imports this file dynamically before it reads GROUPS, so there is no import cycle:
// this file imports plan 1's helpers, plan 1 does not import this file at load time.
//   build  cmudict: download (cached), verify, write cmudict.bin
//          epitran: download (cached), verify, write de-rules.json, splice NOTICE.txt sections 3-5
//          nrl:     download (cached) and verify the provenance page
//   check  offline: the committed files against the pins
//   pin    epitran only: re-pin epitran.outSha256 from the committed de-rules.json
// The Epitran compiler follows epitran/rules.py at the pinned commit: one regex per rule,
// (?<X>X)(?<a>a)(?<Y>Y), '#' becomes ^ in X and $ in Y, '0' is empty, symbols are pasted as text.
// Cache: plan 1's CACHE (AURAGO_SPEECH_CACHE, default ~/.cache/aurago-speech), files under text/<group>/
// (plan 1's dl/ folder keys files by base name, and the Epitran files share base names).
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import {
  GROUPS, ROOT, VENDOR, CACHE, sha256, fail, readSources, fetchVerified, writeAtomic,
} from './build-speech-content.mjs';

const NOTICE = path.join(VENDOR, 'NOTICE.txt');
const TEXT_CACHE = path.join(CACHE, 'text');
const EPI_MAP = 'epitran/data/map/deu-Latn.csv';
const EPI_PRE = 'epitran/data/pre/deu-Latn.txt';
const EPI_POST = 'epitran/data/post/deu-Latn.txt';
const EPI_LICENCE = 'LICENSE.txt';
const WASSER = [
  'Here are the programs you need to translate English text to',
  'phonemes.  The translation rules are from a government study',
  'and are probably in the public domain.  The rest of the code',
  'was written by me and is now in the public domain.  Have fun!',
];
export const TEXT_GROUPS = Object.freeze(['cmudict', 'epitran', 'nrl']);

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const readIf = (file) => (fs.existsSync(file) ? fs.readFileSync(file) : null);

// ---- CMUD v1 (adapted from the probe's cmudict-pack.mjs) --------------------------------------
const BASE_PHONES = ['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'B', 'CH', 'D', 'DH', 'EH', 'ER', 'EY', 'F', 'G', 'HH', 'IH',
  'IY', 'JH', 'K', 'L', 'M', 'N', 'NG', 'OW', 'OY', 'P', 'R', 'S', 'SH', 'T', 'TH', 'UH', 'UW', 'V', 'W', 'Y', 'Z', 'ZH'];
const CMU_VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);
export const CMUD_SYMBOLS = Object.freeze(BASE_PHONES.flatMap((p) => (CMU_VOWELS.has(p) ? [p + '0', p + '1', p + '2'] : [p])));

// cmudict.dict text -> { entries: [[word, 'PH PH1 ...']], lines, variants, comments }; first pronunciation only.
export function parseCmudict(text) {
  const seen = new Map();
  let lines = 0, variants = 0, comments = 0;
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    if (!raw.trim()) continue;
    lines++;
    let line = raw;
    const hash = line.indexOf('#');
    if (hash >= 0) { comments++; line = line.slice(0, hash); }
    const parts = line.trim().split(/\s+/);
    const head = parts.shift();
    if (/\(\d+\)$/.test(head)) { variants++; continue; }
    if (seen.has(head)) fail('cmudict: duplicate headword ' + head);
    if (!parts.length) fail('cmudict: no phones for ' + head);
    seen.set(head, parts.join(' '));
  }
  return { entries: [...seen.entries()], lines, variants, comments };
}

// [[word, phones]] -> CMUD v1 bytes. Header (LE): "CMUD", version 1, flags 0, u16 P, u32 N, u32 B;
// phone table (symbols joined by one space, symbol i = byte 0x80 + i); body of N records sorted by
// headword in JS code-unit order: prefix byte 0x00-0x1F, suffix bytes 0x20-0x7F, phone bytes 0x80-0xFF.
export function packCmud(entries) {
  const index = new Map(CMUD_SYMBOLS.map((p, i) => [p, i]));
  const sorted = entries.slice().sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const body = [];
  let prev = '';
  for (const [word, phones] of sorted) {
    if (word.length > 64) fail('cmudict: headword longer than 64 characters: ' + word);
    let p = 0;
    while (p < word.length && p < prev.length && word[p] === prev[p] && p < 0x1f) p++;
    if (p === word.length) fail('cmudict: empty suffix for ' + word);
    body.push(p);
    for (let i = p; i < word.length; i++) {
      const c = word.charCodeAt(i);
      if (c < 0x20 || c > 0x7f) fail('cmudict: non-ASCII headword ' + word);
      body.push(c);
    }
    for (const ph of phones.split(' ')) {
      if (!index.has(ph)) fail('cmudict: bad phone ' + ph + ' in ' + word);
      body.push(0x80 + index.get(ph));
    }
    prev = word;
  }
  const table = Buffer.from(CMUD_SYMBOLS.join(' '), 'latin1');
  const head = Buffer.alloc(16);
  head.write('CMUD', 0, 'latin1');
  head[4] = 1;
  head[5] = 0;
  head.writeUInt16LE(table.length, 6);
  head.writeUInt32LE(sorted.length, 8);
  head.writeUInt32LE(body.length, 12);
  return Buffer.concat([head, table, Buffer.from(body)]);
}

export function cmudHeader(raw) {
  if (raw.length < 16 || raw.toString('latin1', 0, 4) !== 'CMUD') fail('bad magic');
  const h = { version: raw[4], flags: raw[5], P: raw.readUInt16LE(6), N: raw.readUInt32LE(8), B: raw.readUInt32LE(12) };
  if (h.version !== 1 || h.flags !== 0) fail('unsupported version ' + h.version + ' or flags ' + h.flags);
  if (16 + h.P + h.B !== raw.length) fail('length mismatch');
  h.symbols = raw.toString('latin1', 16, 16 + h.P).split(' ');
  return h;
}

export function cmudictProblems(gz, c) {
  const name = 'cmudict: ' + c.out;
  if (!gz) return [name + ' is missing'];
  if (gz.length < 2 || gz[0] !== 0x1f || gz[1] !== 0x8b) return [name + ' is not gzip data'];
  if (gz.length > c.maxBytes) return [name + ' is ' + gz.length + ' bytes, over ' + c.maxBytes];
  let raw;
  try { raw = gunzipSync(gz); } catch (err) { return [name + ': gunzip failed: ' + err.message]; }
  if (raw.length !== c.payloadBytes || sha256(raw) !== c.payloadSha256) {
    return [name + ': payload ' + raw.length + ' bytes, sha256 ' + sha256(raw) + '; pinned ' + c.payloadBytes + ', ' + c.payloadSha256];
  }
  try {
    const h = cmudHeader(raw);
    if (h.symbols.join(' ') !== CMUD_SYMBOLS.join(' ')) return [name + ': unexpected phone table'];
  } catch (err) { return [name + ': ' + err.message]; }
  return [];
}

// ---- Epitran deu-Latn (adapted from the probe's de-g2p.mjs; semantics of rules.py/simple.py) -----
export function parseEpitranMap(csv) {
  const lines = csv.replace(/\r\n/g, '\n').normalize('NFD').split('\n').filter((l) => l.trim() !== '');
  if (lines[0] !== 'Orth,Phon') fail('deu-Latn.csv: the header is not Orth,Phon');
  const seen = new Set();
  const map = [];
  for (const line of lines.slice(1)) {
    const i = line.indexOf(',');
    if (i <= 0 || line.indexOf(',', i + 1) >= 0) fail('deu-Latn.csv: cannot parse ' + JSON.stringify(line));
    const k = line.slice(0, i);
    if (seen.has(k)) fail('deu-Latn.csv: one-to-many mapping for ' + JSON.stringify(k));
    seen.add(k);
    map.push([k, line.slice(i + 1)]);
  }
  return map;
}

export function compileEpitranRules(text) {
  const symbols = new Map();
  const rules = [];
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    let line = raw.trim().normalize('NFD');
    if (!line || /^\s*%/.test(line)) continue;
    const def = /^(::\w+::)\s*=\s*(.+)/.exec(line);
    if (def) { symbols.set(def[1], def[2]); continue; }
    for (let m = /::\w+::/.exec(line); m; m = /::\w+::/.exec(line)) {
      if (!symbols.has(m[0])) fail('rule file: undefined symbol ' + m[0]);
      line = line.split(m[0]).join(symbols.get(m[0]));
    }
    const r = /^(\S+)\s*->\s*(\S+)\s*\/\s*(\S*)\s*[_]\s*(\S*)/.exec(line);
    if (!r) fail('rule file: cannot parse ' + JSON.stringify(line));
    const a = r[1].replace(/0/g, '');
    const b = r[2].replace(/0/g, '');
    const X = r[3].replace(/#/g, '^');
    const Y = r[4].replace(/#/g, '$');
    if (/[?]P[<]sw1[>].+[?]P[<]sw2[>]/.test(a)) fail('rule file: metathesis rules are not supported: ' + JSON.stringify(line));
    const re = '(?<X>' + X + ')(?<a>' + a + ')(?<Y>' + Y + ')';
    new RegExp(re, 'g'); // throws on a pattern JavaScript cannot compile
    rules.push([re, b]);
  }
  return rules;
}

export const expandCodePoints = (s) => String(s).replace(/\{U\+([0-9A-Fa-f]{4,6})\}/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));

function countOf(hay, needle) {
  let n = 0;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) n++;
  return n;
}

// texts: { map, post } as downloaded. Returns the patched { map, post }, LF and NFD.
export function applyDePatches(texts, patchDoc) {
  if (!patchDoc || patchDoc.schema !== 1 || !Array.isArray(patchDoc.patches)) fail('de-patches.json: unsupported schema');
  const out = {
    map: '\n' + texts.map.replace(/\r\n/g, '\n').normalize('NFD') + '\n',
    post: '\n' + texts.post.replace(/\r\n/g, '\n').normalize('NFD') + '\n',
  };
  for (const p of patchDoc.patches) {
    if (p.file !== 'map' && p.file !== 'post') fail('de-patches.json: patch ' + p.id + ' has an unknown file');
    const find = ('\n' + p.find.map(expandCodePoints).join('\n') + '\n').normalize('NFD');
    const repl = (p.replace.length ? '\n' + p.replace.map(expandCodePoints).join('\n') + '\n' : '\n').normalize('NFD');
    const n = countOf(out[p.file], find);
    if (n !== 1) fail('de-patches.json: patch ' + p.id + ' matched ' + n + ' times');
    out[p.file] = out[p.file].replace(find, () => repl);
  }
  return { map: out.map.slice(1, -1), post: out.post.slice(1, -1) };
}

// files: { mapCsv, preTxt, postTxt } -> the de-rules.json object (strings stored NFC).
export function buildDeRules(files, patchDoc, commit) {
  const patched = applyDePatches({ map: files.mapCsv, post: files.postTxt }, patchDoc);
  const nfc = (pair) => [pair[0].normalize('NFC'), pair[1].normalize('NFC')];
  return {
    schema: 1,
    source: 'Epitran deu-Latn (https://github.com/dmort27/epitran at ' + commit + '), MIT, Copyright (c) 2016 David Mortensen;'
      + ' AuraGo patches P1-P11 and the unstressed-prefix split (tools/speech-content/de-patches.json)',
    normalize: 'lowercase + NFD in; NFC out',
    map: parseEpitranMap(patched.map).map(nfc),
    pre: compileEpitranRules(files.preTxt).map(nfc),
    post: compileEpitranRules(patched.post).map(nfc),
  };
}

export function deRulesText(rules) {
  const arr = (items) => (items.length ? '[\n' + items.map((x) => '    ' + JSON.stringify(x)).join(',\n') + '\n  ]' : '[]');
  return '{\n'
    + '  "schema": ' + rules.schema + ',\n'
    + '  "source": ' + JSON.stringify(rules.source) + ',\n'
    + '  "normalize": ' + JSON.stringify(rules.normalize) + ',\n'
    + '  "map": ' + arr(rules.map) + ',\n'
    + '  "pre": ' + arr(rules.pre) + ',\n'
    + '  "post": ' + arr(rules.post) + '\n'
    + '}\n';
}

// ---- NOTICE.txt sections 3-5 ------------------------------------------------------------------
const licenceMarker = (name, pin) => 'Licence (' + name + ', ' + pin.bytes + ' bytes, sha256 ' + pin.sha256 + '), verbatim:\n\n';
const epitranLicencePin = (e) => e.files.find((f) => f.path === EPI_LICENCE) || fail('sources.json: epitran has no ' + EPI_LICENCE);
const commitOf = (url) => (/\/([0-9a-f]{40})\//.exec(url) || fail('no commit in ' + url))[1];

export function textNotice(src, licences) {
  const c = src.cmudict, e = src.epitran, n = src.nrl;
  const lic = (s) => (s.endsWith('\n') ? s : s + '\n');
  return '3. cmudict.bin - CMU Pronouncing Dictionary\n\n'
    + 'Source: https://github.com/cmusphinx/cmudict at ' + commitOf(c.url) + ' (cmudict.dict).\n'
    + 'Repacked into the CMUD v1 format; first pronunciation of each headword only.\n'
    + licenceMarker('LICENSE', c.license) + lic(licences.cmudict)
    + '\n'
    + '4. de-rules.json - German rules adapted from Epitran\n\n'
    + 'Source: https://github.com/dmort27/epitran at ' + e.commit + '\n'
    + '(' + [EPI_MAP, EPI_PRE, EPI_POST].join(', ') + ').\n'
    + 'AuraGo modifications: patches P1-P11 and the unstressed-prefix split, listed in tools/speech-content/de-patches.json.\n'
    + licenceMarker('LICENSE.txt', epitranLicencePin(e)) + lic(licences.epitran)
    + '\n'
    + '5. English letter-to-sound fallback\n\n'
    + 'NRL Report 7948 (Elovitz, Johnson, McHugh, Shore, 1976), from John A. Wasser\'s 1985 C port\n'
    + '(comp.sources.unix, March 1985: ' + n.url + ').\n'
    + 'Wasser\'s public-domain statement:\n\n'
    + WASSER.map((l) => '    ' + l).join('\n') + '\n\n'
    + 'Ported to JavaScript in synth-studio-speech-lexicon.js; left-context first-character check fixed.\n';
}

// Replaces sections 3-5 (from "3. cmudict.bin - " up to "6. " or the end) or inserts them.
export function spliceNotice(notice, section) {
  const text = notice.replace(/\r\n/g, '\n');
  const sixFrom = (from) => { const m = /^6\. /m.exec(text.slice(from)); return m ? from + m.index : -1; };
  const start = text.search(/^3\. cmudict\.bin - /m);
  if (start >= 0) {
    const end = sixFrom(start);
    return text.slice(0, start) + section + (end >= 0 ? '\n' + text.slice(end) : '');
  }
  const six = sixFrom(0);
  if (six >= 0) return text.slice(0, six) + section + '\n' + text.slice(six);
  return text.replace(/\n*$/, '\n\n') + section;
}

function noticeRegion(notice) {
  const text = notice.replace(/\r\n/g, '\n');
  const start = text.search(/^3\. cmudict\.bin - /m);
  if (start < 0) return null;
  const m = /^6\. /m.exec(text.slice(start));
  return m ? text.slice(start, start + m.index - 1) : text.slice(start);
}

export function noticeProblems(notice, src) {
  const region = noticeRegion(notice);
  if (region === null) return ['NOTICE.txt: section "3. cmudict.bin - CMU Pronouncing Dictionary" is missing'];
  const buf = Buffer.from(region, 'utf8');
  const texts = {};
  const problems = [];
  for (const [key, name, pin] of [['cmudict', 'LICENSE', src.cmudict.license], ['epitran', 'LICENSE.txt', epitranLicencePin(src.epitran)]]) {
    const marker = Buffer.from(licenceMarker(name, pin), 'utf8');
    const at = buf.indexOf(marker);
    if (at < 0) { problems.push('NOTICE.txt: no verbatim ' + key + ' licence block'); continue; }
    const body = buf.subarray(at + marker.length, at + marker.length + pin.bytes);
    if (sha256(body) !== pin.sha256) { problems.push('NOTICE.txt: the ' + key + ' licence text is not the pinned file'); continue; }
    texts[key] = body.toString('utf8');
  }
  if (problems.length) return problems;
  if (region !== textNotice(src, texts)) return ['NOTICE.txt: sections 3-5 differ from the generated text; run node scripts/build-speech-content.mjs'];
  return [];
}

// ---- sources.json: plan 1's readSources/writeSources own the file; this code only validates ----------
function textGroups(src) {
  for (const g of TEXT_GROUPS) if (!src || !src[g]) fail('sources.json: group ' + g + ' is missing');
  const { cmudict: c, epitran: e, nrl: n } = src;
  for (const url of [c.url, c.license.url, e.raw, n.url]) if (!/^https:\/\//.test(url)) fail('sources.json: not an https URL: ' + url);
  if (!e.raw.includes(e.commit)) fail('sources.json: epitran.raw does not hold epitran.commit');
  for (const p of [EPI_MAP, EPI_PRE, EPI_POST, EPI_LICENCE]) if (!e.files.some((f) => f.path === p)) fail('sources.json: epitran.files has no ' + p);
  if (!Array.isArray(e.verify)) fail('sources.json: epitran.verify must be a list');
  return src;
}

function readPatches(e) {
  const segs = String(e.patches).split('/');
  if (segs.some((s) => s === '' || s === '.' || s === '..')) fail('sources.json: bad patches path');
  return JSON.parse(fs.readFileSync(path.join(ROOT, ...segs), 'utf8'));
}

// ---- cache (downloads, redirect refusal, size caps and verified fetch come from plan 1) -----------------
function cachePath(group, p) {
  const segs = String(p).split('/');
  if (segs.some((s) => s === '' || s === '.' || s === '..')) fail('bad cache path ' + p);
  return path.join(TEXT_CACHE, group, ...segs);
}

const readCached = (file, sha) => { const b = readIf(file); return b && sha256(b) === sha ? b : null; };

const epitranTexts = (got) => ({
  mapCsv: got.get(EPI_MAP).toString('utf8'),
  preTxt: got.get(EPI_PRE).toString('utf8'),
  postTxt: got.get(EPI_POST).toString('utf8'),
});

// ---- group entry points -------------------------------------------------------------------------------
// The sources.json of plan 1 holds every group; a group handed in by GROUPS is checked together with the others.
function withGroup(name, group) {
  const src = { ...readSources(), [name]: group };
  return textGroups(src);
}

async function buildCmudict(c) {
  withGroup('cmudict', c);
  const dict = await fetchVerified(c.url, c.sha256, c.bytes, cachePath('cmudict', 'cmudict.dict'));
  await fetchVerified(c.license.url, c.license.sha256, c.license.bytes, cachePath('cmudict', 'LICENSE'));
  const parsed = parseCmudict(dict.toString('utf8'));
  const raw = packCmud(parsed.entries);
  if (raw.length !== c.payloadBytes || sha256(raw) !== c.payloadSha256) {
    fail('cmudict: packed payload ' + raw.length + ' bytes, sha256 ' + sha256(raw) + '; pinned ' + c.payloadBytes + ', ' + c.payloadSha256);
  }
  const binFile = path.join(VENDOR, c.out);
  if (cmudictProblems(readIf(binFile), c).length === 0) {
    console.log('cmudict: ' + rel(binFile) + ' is up to date (' + parsed.entries.length + ' headwords)');
  } else {
    const gz = gzipSync(raw, { level: 9 });
    if (gz.length > c.maxBytes) fail('cmudict: gzip is ' + gz.length + ' bytes, over ' + c.maxBytes);
    writeAtomic(binFile, gz);
    console.log('cmudict: wrote ' + rel(binFile) + ', ' + gz.length + ' bytes (' + parsed.entries.length + ' headwords, payload ' + raw.length + ' bytes)');
  }
}

// The epitran build also writes NOTICE.txt sections 3-5, which cover all three text groups.
async function buildEpitran(e) {
  const src = withGroup('epitran', e);
  const { cmudict: c, nrl: n } = src;
  const patchDoc = readPatches(e);
  const cmuLicence = await fetchVerified(c.license.url, c.license.sha256, c.license.bytes, cachePath('cmudict', 'LICENSE'));
  const got = new Map();
  for (const f of e.files) got.set(f.path, await fetchVerified(e.raw + f.path, f.sha256, f.bytes, cachePath('epitran', f.path)));
  for (const f of e.verify) await fetchVerified(e.raw + f.path, f.sha256, f.bytes, cachePath('epitran', f.path));
  console.log('epitran: verify-only pins ok (' + e.verify.map((f) => f.path).join(', ') + ')');
  const rules = buildDeRules(epitranTexts(got), patchDoc, e.commit);
  const text = deRulesText(rules);
  const deFile = path.join(VENDOR, e.out);
  const old = readIf(deFile);
  if (!old || old.toString('utf8') !== text) writeAtomic(deFile, Buffer.from(text, 'utf8'));
  const deSha = sha256(Buffer.from(text, 'utf8'));
  console.log('epitran: ' + rel(deFile) + ' sha256 ' + deSha + ' (' + rules.map.length + ' map keys, ' + rules.pre.length + ' pre rules, ' + rules.post.length + ' post rules)');
  if (deSha !== e.outSha256) console.log('epitran: ' + e.out + ' is not the pinned ' + e.outSha256 + '; run node scripts/build-speech-content.mjs --pin');
  if (!fs.existsSync(NOTICE)) fail(rel(NOTICE) + ' is missing; plan 1 writes its heading and sections 1-2');
  const cur = fs.readFileSync(NOTICE, 'utf8').replace(/\r\n/g, '\n');
  const next = spliceNotice(cur, textNotice(src, { cmudict: cmuLicence.toString('utf8'), epitran: got.get(EPI_LICENCE).toString('utf8') }));
  if (next === cur) console.log('NOTICE.txt: sections 3-5 up to date');
  else { writeAtomic(NOTICE, Buffer.from(next, 'utf8')); console.log('NOTICE.txt: sections 3-5 written'); }
}

async function buildNrl(n) {
  withGroup('nrl', n);
  await fetchVerified(n.url, n.sha256, n.bytes, cachePath('nrl', '004962.html'));
  console.log('nrl: provenance page ok (' + n.bytes + ' bytes)');
}

function checkCmudict(c, problems) {
  try { withGroup('cmudict', c); } catch (err) { problems.push(err.message); return; }
  problems.push(...cmudictProblems(readIf(path.join(VENDOR, c.out)), c));
}

function checkEpitran(e, problems) {
  let src;
  try { src = withGroup('epitran', e); } catch (err) { problems.push(err.message); return; }
  const start = problems.length;
  let patchDoc = null;
  try { patchDoc = readPatches(e); } catch (err) { problems.push('epitran: de-patches.json: ' + err.message); }
  const de = readIf(path.join(VENDOR, e.out));
  if (!de) problems.push('epitran: ' + e.out + ' is missing');
  else if (sha256(de) !== e.outSha256) problems.push('epitran: ' + e.out + ' sha256 ' + sha256(de) + ', pinned ' + e.outSha256);
  const got = new Map(e.files.map((f) => [f.path, readCached(cachePath('epitran', f.path), f.sha256)]));
  let rederived = false;
  if (de && patchDoc && [...got.values()].every(Boolean)) {
    try {
      if (deRulesText(buildDeRules(epitranTexts(got), patchDoc, e.commit)) !== de.toString('utf8')) {
        problems.push('epitran: ' + e.out + ' is not what the cached Epitran files and de-patches.json give');
      }
      rederived = true;
    } catch (err) { problems.push('epitran: ' + err.message); }
  }
  for (const f of e.verify) {
    const file = cachePath('epitran', f.path);
    if (fs.existsSync(file) && sha256(fs.readFileSync(file)) !== f.sha256) problems.push('epitran: cached ' + f.path + ' does not match its pin');
  }
  if (!fs.existsSync(NOTICE)) problems.push(rel(NOTICE) + ' is missing');
  else problems.push(...noticeProblems(fs.readFileSync(NOTICE, 'utf8'), src));
  if (problems.length === start) {
    console.log('text: de-rules.json and NOTICE.txt sections 3-5 ok ('
      + (rederived ? 'de-rules.json re-derived from the cache' : 'Epitran files not cached; de-rules.json hash only') + ')');
  }
}

function checkNrl(n, problems) {
  try { withGroup('nrl', n); } catch (err) { problems.push(err.message); return; }
  const file = cachePath('nrl', '004962.html');
  if (fs.existsSync(file) && sha256(fs.readFileSync(file)) !== n.sha256) problems.push('nrl: cached provenance page does not match its pin');
}

// Plan 1 writes sources.json (writeSources) after every pin call; only epitran.outSha256 is re-pinned here.
// The cmudict payload pins and all download pins stay fixed: a drift there is a failure, not a re-pin.
function pinEpitran(e) {
  const de = readIf(path.join(VENDOR, e.out));
  if (!de) fail('pin: ' + e.out + ' is missing; run node scripts/build-speech-content.mjs first');
  e.outSha256 = sha256(de);
  console.log('text: pinned epitran.outSha256 ' + e.outSha256);
}

// ---- registration in plan 1's GROUPS (plan 1's main() reads GROUPS after importing this file) -------------
GROUPS.cmudict = { build: buildCmudict, check: checkCmudict, pin: () => {} };
GROUPS.epitran = { build: buildEpitran, check: checkEpitran, pin: pinEpitran };
GROUPS.nrl = { build: buildNrl, check: checkNrl, pin: () => {} };
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: plan 1's output, `p2Text: ok`, `synth-studio-speech: all checks passed`, then `0`.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- scripts/build-speech-content-text.mjs tools/speech-content/de-patches.json scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "build(speech): Epitran rule compiler, CMUD packer and de-patches.json" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: the name list shows exactly the three paths (use `keep-hunk.mjs` for the test file if it was dirty); detect-changes is partial; the last command prints `0`.

---

### Task 2: Content-script text groups, generated data and NOTICE sections

**Files:**
- Modify: `scripts/build-speech-content.mjs` (plan 1's file; one added line in `main()`, anchored by the text of the `unknown argument` line)
- Modify: `tools/speech-content/sources.json` (the text groups are appended as the last keys)
- Create: `ui/js/vendor/speech/cmudict.bin`, `ui/js/vendor/speech/de-rules.json` (generated)
- Modify: `ui/js/vendor/speech/NOTICE.txt` (sections 3–5, generated)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p2Text() {`:

```js
async function p2Content() {
    await p2Build();   // importing the text module registers its groups in plan 1's GROUPS
    const S = await import(p2pathToFileURL(p2path.join(P2_ROOT, 'scripts', 'build-speech-content.mjs')).href);
    const src = JSON.parse(p2read('tools/speech-content/sources.json'));
    for (const g of ['cmudict', 'epitran', 'nrl']) {
        p2assert.ok(src[g], 'sources.json has the ' + g + ' group');
        for (const fn of ['build', 'check', 'pin']) p2assert.equal(typeof S.GROUPS[g][fn], 'function', g + '.' + fn);
    }
    p2assert.deepEqual(Object.keys(S.GROUPS), ['roms', 'cmudict', 'epitran', 'nrl']);
    p2assert.deepEqual(src.epitran.verify.map((f) => f.path), ['epitran/rules.py', 'epitran/simple.py', 'epitran/stripdiacritics.py']);
    const runChecks = (s) => {
        const found = [];
        const log = console.log;
        console.log = () => {};
        try { for (const g of ['cmudict', 'epitran', 'nrl']) S.GROUPS[g].check(s[g], found); } finally { console.log = log; }
        return found;
    };
    p2assert.deepEqual(runChecks(src), []);
    const bad = JSON.parse(JSON.stringify(src));
    bad.epitran.outSha256 = '0'.repeat(64);
    bad.cmudict.payloadSha256 = '0'.repeat(64);
    const problems = runChecks(bad);
    p2assert.ok(problems.some((p) => /de-rules\.json sha256/.test(p)), problems.join('\n'));
    p2assert.ok(problems.some((p) => /^cmudict: .*payload/.test(p)), problems.join('\n'));
    const r = p2spawnSync(process.execPath, ['scripts/build-speech-content.mjs', '--check'], { cwd: P2_ROOT, encoding: 'utf8' });
    p2assert.equal(r.status, 0, r.stdout + r.stderr);
    p2assert.match(r.stdout, /text: de-rules\.json and NOTICE\.txt sections 3-5 ok/);
    p2assert.match(r.stdout, /speech content check ok: roms, cmudict, epitran, nrl/);
    const notice = p2read('ui/js/vendor/speech/NOTICE.txt');
    p2assert.match(notice, /^3\. cmudict\.bin - CMU Pronouncing Dictionary$/m);
    p2assert.match(notice, /^4\. de-rules\.json - German rules adapted from Epitran$/m);
    p2assert.match(notice, /^5\. English letter-to-sound fallback$/m);
    p2assert.match(notice, /left-context first-character check fixed\./);
}
```

Insert directly above `    // ---- p2Text calls end ----`:

```js
    await p2Content();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `AssertionError` with the message `sources.json has the cmudict group`, then `1`.

- [ ] **Step 3: Implement**

**3a. Impact and anchors in plan 1's script.**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/build-speech-content.mjs tools/speech-content/sources.json ui/js/vendor/speech/NOTICE.txt; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/build-speech-content.mjs -Pattern '^export const GROUPS','^async function main','readSources\(\)','--check','--pin','^export (async )?function (download|fetchVerified|writeAtomic|writeSources|readSources|fail)','^export const (ROOT|VENDOR|CACHE|sha256)'
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .
```
Expected: `0` (all three files clean; if not, stop and report). The `Select-String` output shows plan 1's `export const GROUPS = { roms: ...`, `async function main()`, the line `const src = readSources();` inside it, and all of the exports this plan imports: `ROOT`, `VENDOR`, `CACHE`, `sha256`, `fail`, `readSources`, `writeSources`, `download`, `writeAtomic`, `fetchVerified`. If one export is missing, stop and report. `main` is a script entry point with no callers outside the file: report LOW.

**3b. Edit plan 1's script.** One edit and nothing else. Plan 1's `main()` already loops over `GROUPS` for build, `--check` (`g.check(group, problems)`) and `--pin` (`g.pin(group)`, then one `writeSources(src)`), and its comment says "Plan 2 adds its groups here". The text module registers its groups itself (`GROUPS.cmudict`, `GROUPS.epitran`, `GROUPS.nrl`). Plan 1 must load it before it reads `GROUPS`, and it must do so dynamically: a static import would be a cycle (the text module imports plan 1's helpers) and would run the text module before plan 1's constants exist. In `main()`, directly after the line `for (const a of args) if (a !== '--check' && a !== '--pin') fail('unknown argument: ' + a);` and before `const src = readSources();`, add:

```js
  await import('./build-speech-content-text.mjs'); // plan 2: registers cmudict, epitran and nrl in GROUPS
```

Plan 1's `--check` compares only the NOTICE heading (`checkNotices`), so it stays valid with sections 3-5 present. The ROM notice is a separate file (`roms/NOTICE.txt`). If plan 1's code differs from this description in any way, stop and report.

**3c. Add the text groups to `sources.json`.** Write `C:\disposable\speech\p2-add-text-groups.mjs` with the file-write tool, exactly. It uses plan 1's `readSources` and `writeSources`, so the file keeps plan 1's formatting:

```js
// Plan 2 Task 2: add the text groups to tools/speech-content/sources.json (plan 0 section 4m).
import { readSources, writeSources } from 'file:///C:/Users/Andi/Documents/repo/AuraGo/scripts/build-speech-content.mjs';

const src = readSources();
if (src.cmudict || src.epitran || src.nrl) throw new Error('sources.json already has text groups');
const raw = 'https://raw.githubusercontent.com/dmort27/epitran/d917be7eebbc40a113a55c927103650a8e3f2e2d/';
Object.assign(src, {
  cmudict: {
    url: 'https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/cmudict.dict',
    bytes: 3618488,
    sha256: '81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22',
    license: {
      url: 'https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/LICENSE',
      bytes: 1754,
      sha256: 'bd4ce8e44170a5f9f481310ca85c51de3c4f851a65e679b40e603b143bd3542a',
    },
    out: 'cmudict.bin',
    format: 'CMUD1',
    maxBytes: 1048576,
    payloadBytes: 1225124,
    payloadSha256: '48cb718ab0886dc2a5fd2470027ccb44e846f6dece3e35d959fe4a25385ac4eb',
  },
  epitran: {
    commit: 'd917be7eebbc40a113a55c927103650a8e3f2e2d',
    raw,
    files: [
      { path: 'epitran/data/map/deu-Latn.csv', bytes: 782, sha256: '8199d1f7d59cda84d14bbd3f2d91dfe2763c58028a7a7e22b6e8fae06bba4603' },
      { path: 'epitran/data/pre/deu-Latn.txt', bytes: 113, sha256: 'a3bc4ac8746e74f539b88b25c93fbbdb2b6a688bf4a499d0fba7f074464d9e18' },
      { path: 'epitran/data/post/deu-Latn.txt', bytes: 2690, sha256: '45b53f020c1bc21da02007d97a5c2bf480795ad1bcb9ca1fc9c0fdfce00f4bca' },
      { path: 'LICENSE.txt', bytes: 1082, sha256: 'bd46b34e5bc6a0b5042a7fb115058213b7ffa112a864124b0a67ecb92cf040d5' },
    ],
    verify: [
      { path: 'epitran/rules.py', bytes: 4954, sha256: 'bcbec50e0497009da69651557e585bf6131bac59d47b65bb722a5e309f004518' },
      { path: 'epitran/simple.py', bytes: 17472, sha256: '3a97954b3637987e0354fc913dc85e4c94e2b2061d909378478e98921ef7f216' },
      { path: 'epitran/stripdiacritics.py', bytes: 1648, sha256: 'c736e136a3a734ab9156b148f40e80c615d3d6f873aef371a4ec2aaeb973626c' },
    ],
    patches: 'tools/speech-content/de-patches.json',
    out: 'de-rules.json',
    outSha256: 'f58c9c258399e5fd177862a4cd1b2c8af8af5cc98abe1f3f60b04cd6c4f2a500',
  },
  nrl: {
    url: 'https://www.tuhs.org/Usenet/comp.sources.unix/1985-March/004962.html',
    bytes: 39798,
    sha256: '39c797755636d9138e9b44d438ffa91722ad569f191b9e9a1754d43e4804007b',
    use: 'provenance',
  },
});
writeSources(src);
console.log('text groups added');
```

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p2-add-text-groups.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --stat -- tools/speech-content/sources.json
```
Expected: `text groups added`. The diff is additions only (the three groups after `roms`, plus the comma after plan 1's last group). If it also shows removed or reformatted plan 1 lines, stop and report: plan 1's file does not round-trip through `writeSources`.

**3d. Build.** This downloads about 3.7 MB from `raw.githubusercontent.com` and one page from `www.tuhs.org`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs; $LASTEXITCODE
```
Expected, besides plan 1's ROM lines (the groups run in the order `roms`, `cmudict`, `epitran`, `nrl`, each after plan 1's line `build <group>`):
- `cmudict: wrote ui/js/vendor/speech/cmudict.bin, <n> bytes (126052 headwords, payload 1225124 bytes)`, where `<n>` is about 663,660 and must be ≤ 1,048,576;
- `epitran: verify-only pins ok (epitran/rules.py, epitran/simple.py, epitran/stripdiacritics.py)`;
- `epitran: ui/js/vendor/speech/de-rules.json sha256 <hex> (102 map keys, 0 pre rules, 74 post rules)`;
- `epitran: de-rules.json is not the pinned f58c9c25…; run node scripts/build-speech-content.mjs --pin` (expected: the shipped form stores rules NFC, wraps `a` in `(?<a>…)` and has one entry per line, so the bytes differ from the probe's file);
- `NOTICE.txt: sections 3-5 written` (printed by the epitran build, before the nrl group);
- `nrl: provenance page ok (39798 bytes)`;
- plan 1's line `speech content written to ui/js/vendor/speech`, then `0`.

A hash or byte mismatch on any download stops the build with a message naming the URL. Stop and report; do not re-pin a download.

**3e. Pin and check.**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Copy-Item tools/speech-content/sources.json C:\disposable\speech\sources-before-pin.json -Force
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs --pin; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --no-index --stat C:\disposable\speech\sources-before-pin.json tools/speech-content/sources.json
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --no-index C:\disposable\speech\sources-before-pin.json tools/speech-content/sources.json
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs --check; $LASTEXITCODE
```
Expected: `--pin` prints `pin cmudict`, `pin epitran`, `text: pinned epitran.outSha256 <hex>` (the same hex as 3d), `pin nrl`, plan 1's line `speech content pins written to tools/speech-content/sources.json`, and `0`. The no-index diff changes exactly one line, `"outSha256"`. If plan 1's pin also changed ROM pins or any other line, stop and report. `--check` prints `text: de-rules.json and NOTICE.txt sections 3-5 ok (de-rules.json re-derived from the cache)` and plan 1's line `speech content check ok: roms, cmudict, epitran, nrl`, then `0`.

Record the new `outSha256` for the closing notes.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `p2Text: ok`, `synth-studio-speech: all checks passed`, `0`.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- scripts/build-speech-content.mjs tools/speech-content/sources.json ui/js/vendor/speech/cmudict.bin ui/js/vendor/speech/de-rules.json ui/js/vendor/speech/NOTICE.txt scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "build(speech): cmudict.bin, de-rules.json and text notices from the content script" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: exactly the six paths; detect-changes partial; `0`.

---

### Task 3: Lexicon part 1 — CMUD dictionary and NRL fallback

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-lexicon.js`
- Test: `scripts/test-synth-studio-speech.mjs`

Sources adapted: `C:\disposable\speech-plan\text\cmudict-unpack.mjs` (`f36966677a0e…`: `parseHeader` → `CMUD.decode`, `indexCmud` → `CMUD.index`; lookup lowercases and returns arrays) and `C:\disposable\speech-plan\text\nrl.mjs` (SHA-256 `8deadcee92b5102be5dc28210463b6100cc6e54c62ce8b475a61101213a2303d`: the rule table verbatim, `codes`, `leftMatch`, `rightMatch`, `nrlWord`). This task writes the whole file except the German section, which Task 4 adds.

- [ ] **Step 1: Write the failing test**

Run the impact step for the function whose body changes:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2Text" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern 'p2Text\('
```
Expected: UNKNOWN or empty (new, unindexed). The text search shows the definition and the one call in `main()`. Risk LOW.

Insert directly above `async function p2Text() {`:

```js
const p2Lex = () => p2Once('lex', () => {
    const Lex = p2Load('ui/js/desktop/apps/synth-studio-speech-lexicon.js');
    globalThis.SynthStudioSpeechLexicon = Lex;
    return Lex;
});
const p2Dict = () => p2Once('dict', () => p2Lex().openDictionary(
    p2fs.readFileSync(p2path.join(P2_ROOT, 'ui', 'js', 'vendor', 'speech', 'cmudict.bin')),
    { gunzip: (b) => Promise.resolve(p2gunzipSync(b)) }));

async function p2Dictionary() {
    const Lex = p2Lex();
    const gz = p2fs.readFileSync(p2path.join(P2_ROOT, 'ui', 'js', 'vendor', 'speech', 'cmudict.bin'));
    p2assert.deepEqual([gz[0], gz[1]], [0x1f, 0x8b]);
    p2assert.ok(gz.length <= 1048576, 'cmudict.bin is ' + gz.length + ' bytes');
    const raw = p2gunzipSync(gz);
    p2assert.equal(raw.length, 1225124);
    p2assert.equal(p2sha(raw), '48cb718ab0886dc2a5fd2470027ccb44e846f6dece3e35d959fe4a25385ac4eb');
    p2assert.equal(Lex.DICT_ID, 'cmud1-' + p2sha(raw).slice(0, 8));
    const { header, body } = Lex.CMUD.decode(raw);
    p2assert.deepEqual({ ...header, phones: header.phones.length },
        { magic: 'CMUD', version: 1, flags: 0, phoneCount: 235, words: 126052, bodyBytes: 1224873, phones: 69 });
    p2assert.deepEqual([header.phones[0], header.phones[68]], ['AA0', 'ZH']);
    p2assert.equal(body.length, 1224873);
    p2assert.throws(() => Lex.CMUD.decode(raw.subarray(0, raw.length - 1)), /length mismatch/);
    const dict = await p2Dict();
    p2assert.deepEqual([dict.count, dict.version], [126052, 'cmud1']);
    p2assert.deepEqual(dict.lookup('hello'), ['HH', 'AH0', 'L', 'OW1']);
    p2assert.deepEqual(dict.lookup('HELLO'), ['HH', 'AH0', 'L', 'OW1']);
    p2assert.deepEqual(dict.lookup("don't"), ['D', 'OW1', 'N', 'T']);
    p2assert.equal(dict.lookup('zzzz'), null);
    p2assert.equal(dict.lookup(''), null);
    const dense = Lex.CMUD.index(raw, 1);
    for (const w of ['a', "'bout", 'speech', 'zero', 'world']) p2assert.deepEqual(dense.lookup(w), dict.lookup(w), w);
    const viaStream = await Lex.openDictionary(gz);
    p2assert.deepEqual(viaStream.lookup('computer'), ['K', 'AH0', 'M', 'P', 'Y', 'UW1', 'T', 'ER0']);
    await p2assert.rejects(Lex.openDictionary(raw), /not gzip/);
}

async function p2Nrl() {
    const Lex = p2Lex();
    const dict = await p2Dict();
    const words = ['the', 'of', 'and', 'to', 'in', 'is', 'you', 'that', 'it', 'was', 'for', 'are', 'with', 'have', 'this',
        'hello', 'computer', 'robot', 'speech', 'music', 'voice', 'sing', 'song', 'world', 'number', 'time', 'people', 'water', 'night', 'dance'];
    const bare = (list) => list.map((p) => p.replace(/[0-2]$/, '')).join(' ');
    const exact = (opts) => words.filter((w) => bare(Lex.nrlWord(w, opts)) === bare(dict.lookup(w))).length;
    const fixed = exact({});
    const bug = exact({ wasserBug: true });
    p2assert.ok(fixed >= 22, 'NRL fixed form: ' + fixed + '/30 exact, floor 22');
    p2assert.ok(bug < fixed, 'NRL Wasser form ' + bug + ' must stay below the fixed form ' + fixed);
    p2assert.deepEqual(Lex.nrlWord('speech'), ['S', 'P', 'IY1', 'CH']);
    p2assert.equal(Lex.nrlWord('speech', { wasserBug: true }).slice(-1)[0], 'K');
    p2assert.deepEqual(Lex.nrlWord('phone', { wasserBug: true }), ['F', 'W', 'AH1', 'N']);
    p2assert.equal(Lex.NRL_RULE_COUNT, 356);
}
```

Insert directly above `    // ---- p2Text calls end ----`:

```js
    await p2Dictionary();
    await p2Nrl();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `ENOENT: no such file or directory` naming `synth-studio-speech-lexicon.js`, then `1`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-speech-lexicon.js` with exactly this content (Task 4 inserts the German section at the marked line):

```js
// SPDX-License-Identifier: MIT
// Portions: NRL letter-to-sound rules (public domain, J. A. Wasser 1985 port); German rule engine adapted from Epitran (MIT, Copyright (c) 2016 David Mortensen).
// Synth Studio Retro Speech: pronunciation sources (plan 0 section 4d), for the main thread, Workers and Node.
//   CMUD: the CMUD v1 dictionary (cmudict.bin) with a sparse index;
//   nrlWord: the NRL Report 7948 letter-to-sound rules, the English fallback;
//   createGerman: the Epitran deu-Latn rule engine over de-rules.json, IPA to internal phones, stress.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechLexicon = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    // Bump VERSION whenever the output of de-rules.json or of the German/NRL engines changes: plan 4's clip key
    // carries this number but no German-rules hash, so a rules change without a bump would serve stale clips.
    const VERSION = 1;
    const DICT_ID = 'cmud1-48cb718a';

    // ---- CMUD v1 -------------------------------------------------------------------------------------
    // Header (little-endian): "CMUD", version 1, flags 0, u16 P (phone table bytes), u32 N (records),
    // u32 B (body bytes); then the phone table (symbols joined by one space; symbol i is byte 0x80 + i)
    // and the body. Record: prefix byte 0x00-0x1F (characters shared with the previous headword),
    // suffix bytes 0x20-0x7F, phone bytes 0x80-0xFF, no terminator. Sorted in JS code-unit order.
    const MAX_WORD = 64;

    function toBytes(data) {
        if (data instanceof Uint8Array) return data;
        if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        throw new TypeError('cmud: expected bytes');
    }

    function decode(rawBytes) {
        const u8 = toBytes(rawBytes);
        if (u8.length < 16) throw new Error('cmud: too short');
        const magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
        if (magic !== 'CMUD') throw new Error('cmud: bad magic');
        if (u8[4] !== 1) throw new Error('cmud: unsupported version ' + u8[4]);
        if (u8[5] !== 0) throw new Error('cmud: unsupported flags ' + u8[5]);
        const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        const phoneCount = dv.getUint16(6, true);
        const words = dv.getUint32(8, true);
        const bodyBytes = dv.getUint32(12, true);
        if (16 + phoneCount + bodyBytes !== u8.length) throw new Error('cmud: length mismatch');
        let table = '';
        for (let i = 16; i < 16 + phoneCount; i++) table += String.fromCharCode(u8[i]);
        const phones = table.split(' ');
        if (phones.length > 128 || phones.some((p) => !/^[A-Z]+[0-2]?$/.test(p))) throw new Error('cmud: bad phone table');
        return { header: { magic, version: 1, flags: 0, phoneCount, words, bodyBytes, phones }, body: u8.subarray(16 + phoneCount) };
    }

    // Sparse index: the byte offset and full headword of every step-th record. lookup() binary-searches
    // those keys and scans at most step records. Every record is validated once while indexing.
    function index(rawBytes, every) {
        const step = every === undefined ? 32 : every;
        if (!Number.isInteger(step) || step < 1) throw new RangeError('cmud: every must be a positive integer');
        const { header, body } = decode(rawBytes);
        const names = header.phones;
        const end = body.length;
        const offs = [];
        const keys = [];
        const buf = new Uint8Array(MAX_WORD);
        let pos = 0;
        let count = 0;
        let prevLen = 0;
        while (pos < end) {
            const start = pos;
            const p = body[pos++];
            if (p > 0x1f || p > prevLen) throw new Error('cmud: bad prefix byte at ' + start);
            let len = p;
            while (pos < end && body[pos] >= 0x20 && body[pos] < 0x80) {
                if (len >= MAX_WORD) throw new Error('cmud: headword too long at ' + start);
                buf[len++] = body[pos++];
            }
            if (len === p) throw new Error('cmud: empty suffix at ' + start);
            const firstPhone = pos;
            while (pos < end && body[pos] >= 0x80) {
                if (body[pos] - 0x80 >= names.length) throw new Error('cmud: bad phone byte at ' + pos);
                pos++;
            }
            if (pos === firstPhone) throw new Error('cmud: no phones at ' + start);
            if (count % step === 0) {
                offs.push(start);
                keys.push(String.fromCharCode.apply(null, buf.subarray(0, len)));
            }
            prevLen = len;
            count++;
        }
        if (count !== header.words) throw new Error('cmud: ' + count + ' records, the header says ' + header.words);

        function lookup(word) {
            const w = String(word).toLowerCase();
            let lo = 0;
            let hi = keys.length - 1;
            let k = -1;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                if (keys[mid] <= w) { k = mid; lo = mid + 1; } else hi = mid - 1;
            }
            if (k < 0) return null;
            let at = offs[k];
            let prev = '';
            for (let i = 0; i < step && at < end; i++) {
                const p = body[at++];
                let suffix = '';
                while (at < end && body[at] >= 0x20 && body[at] < 0x80) suffix += String.fromCharCode(body[at++]);
                const cur = i === 0 ? keys[k] : prev.slice(0, p) + suffix;
                const ph = [];
                while (at < end && body[at] >= 0x80) ph.push(names[body[at++] - 0x80]);
                if (cur === w) return ph;
                if (cur > w) return null;
                prev = cur;
            }
            return null;
        }
        return Object.freeze({ lookup, count, version: 'cmud1' });
    }

    async function gunzipBrowser(u8) {
        if (typeof DecompressionStream !== 'function') throw new Error('cmud: DecompressionStream is not available');
        const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
    }

    // gzBytes: the bytes of cmudict.bin. opts.gunzip(bytes) -> bytes or Promise<bytes> (Node passes zlib).
    async function openDictionary(gzBytes, opts) {
        const gunzip = (opts && opts.gunzip) || gunzipBrowser;
        const u8 = toBytes(gzBytes);
        if (u8.length < 2 || u8[0] !== 0x1f || u8[1] !== 0x8b) throw new Error('cmud: not gzip data');
        return index(toBytes(await gunzip(u8)), 32);
    }

    // ---- NRL letter-to-sound rules ---------------------------------------------------------------------
    // NRL Report 7948 (Elovitz, Johnson, McHugh, Shore, 1976), ported from John A. Wasser's 1985 C port
    // (ENGLISH.C rules, PHONEME.C matcher). Rule = "left|match|right|output" in Wasser's phoneme codes.
    // The word is uppercased and padded with one blank on each side; at each position the rules of the
    // current letter's group are tried in order; the first whose match text and both contexts fit emits
    // its output and the position moves past the match text. Context symbols:
    //   #  one or more vowels (A E I O U)      :  zero or more consonants
    //   ^  one consonant                       .  one of B D V G J L M N R W Z
    //   +  one of E I Y                        %  ER, E, ES, ED, ING, ELY (right context only)
    //   blank is the word edge; letters and ' match themselves.
    // Wasser's leftmatch() never checks the first character of a left context. nrlWord() checks it
    // (plan 0 D11) unless { wasserBug: true } asks for the original behaviour.
    const RULES = {
        '0': [
            "| |'|", "| || ", "|-||", ".|'S||z", "#:.E|'S||z", "#|'S||z",
            "|'||", "|,|| ", "|.|| ", "|?|| ", "|!|| ",
        ],
        'A': [
            "|A| |AX", " |ARE| |AAr", " |AR|O|AXr", "|AR|#|EHr", "^|AS|#|EYs", "|A|WA|AX",
            "|AW||AO", " :|ANY||EHnIY", "|A|^+#|EY", "#:|ALLY||AXlIY", " |AL|#|AXl", "|AGAIN||AXgEHn",
            "#:|AG|E|IHj", "|A|^+:#|AE", " :|A|^+ |EY", "|A|^%|EY", " |ARR||AXr", "|ARR||AEr",
            " :|AR| |AAr", "|AR| |ER", "|AR||AAr", "|AIR||EHr", "|AI||EY", "|AY||EY",
            "|AU||AO", "#:|AL| |AXl", "#:|ALS| |AXlz", "|ALK||AOk", "|AL|^|AOl", " :|ABLE||EYbAXl",
            "|ABLE||AXbAXl", "|ANG|+|EYnj", "|A||AE",
        ],
        'B': [
            " |BE|^#|bIH", "|BEING||bIYIHNG", " |BOTH| |bOWTH", " |BUS|#|bIHz", "|BUIL||bIHl", "|B||b",
        ],
        'C': [
            " |CH|^|k", "^E|CH||k", "|CH||CH", " S|CI|#|sAY", "|CI|A|SH", "|CI|O|SH",
            "|CI|EN|SH", "|C|+|s", "|CK||k", "|COM|%|kAHm", "|C||k",
        ],
        'D': [
            "#:|DED| |dIHd", ".E|D| |d", "#^:E|D| |t", " |DE|^#|dIH", " |DO| |dUW", " |DOES||dAHz",
            " |DOING||dUWIHNG", " |DOW||dAW", "|DU|A|jUW", "|D||d",
        ],
        'E': [
            "#:|E| |", "'^:|E| |", " :|E| |IY", "#|ED| |d", "#:|E|D |", "|EV|ER|EHv",
            "|E|^%|IY", "|ERI|#|IYrIY", "|ERI||EHrIH", "#:|ER|#|ER", "|ER|#|EHr", "|ER||ER",
            " |EVEN||IYvEHn", "#:|E|W|", "T|EW||UW", "S|EW||UW", "R|EW||UW", "D|EW||UW",
            "L|EW||UW", "Z|EW||UW", "N|EW||UW", "J|EW||UW", "TH|EW||UW", "CH|EW||UW",
            "SH|EW||UW", "|EW||YUw", "|E|O|IY", "#:S|ES| |IHz", "#:C|ES| |IHz", "#:G|ES| |IHz",
            "#:Z|ES| |IHz", "#:X|ES| |IHz", "#:J|ES| |IHz", "#:CH|ES| |IHz", "#:SH|ES| |IHz", "#:|E|S |",
            "#:|ELY| |lIY", "#:|EMENT||mEHnt", "|EFUL||fUHl", "|EE||IY", "|EARN||ERn", " |EAR|^|ER",
            "|EAD||EHd", "#:|EA| |IYAX", "|EA|SU|EH", "|EA||IY", "|EIGH||EY", "|EI||IY",
            " |EYE||AY", "|EY||IY", "|EU||YUw", "|E||EH",
        ],
        'F': [
            "|FUL||fUHl", "|F||f",
        ],
        'G': [
            "|GIV||gIHv", " |G|I^|g", "|GE|T|gEH", "SU|GGES||gjEHs", "|GG||g", " B#|G||g",
            "|G|+|j", "|GREAT||grEYt", "#|GH||", "|G||g",
        ],
        'H': [
            " |HAV||hAEv", " |HERE||hIYr", " |HOUR||AWER", "|HOW||hAW", "|H|#|h", "|H||",
        ],
        'I': [
            " |IN||IHn", " |I| |AY", "|IN|D|AYn", "|IER||IYER", "#:R|IED||IYd", "|IED| |AYd",
            "|IEN||IYEHn", "|IE|T|AYEH", " :|I|%|AY", "|I|%|IY", "|IE||IY", "|I|^+:#|IH",
            "|IR|#|AYr", "|IZ|%|AYz", "|IS|%|AYz", "|I|D%|AY", "+^|I|^+|IH", "|I|T%|AY",
            "#^:|I|^+|IH", "|I|^+|AY", "|IR||ER", "|IGH||AY", "|ILD||AYld", "|IGN| |AYn",
            "|IGN|^|AYn", "|IGN|%|AYn", "|IQUE||IYk", "|I||IH",
        ],
        'J': [
            "|J||j",
        ],
        'K': [
            " |K|N|", "|K||k",
        ],
        'L': [
            "|LO|C#|lOW", "L|L||", "#^:|L|%|AXl", "|LEAD||lIYd", "|L||l",
        ],
        'M': [
            "|MOV||mUWv", "|M||m",
        ],
        'N': [
            "E|NG|+|nj", "|NG|R|NGg", "|NG|#|NGg", "|NGL|%|NGgAXl", "|NG||NG", "|NK||NGk",
            " |NOW| |nAW", "|N||n",
        ],
        'O': [
            "|OF| |AXv", "|OROUGH||EROW", "#:|OR| |ER", "#:|ORS| |ERz", "|OR||AOr", " |ONE||wAHn",
            "|OW||OW", " |OVER||OWvER", "|OV||AHv", "|O|^%|OW", "|O|^EN|OW", "|O|^I#|OW",
            "|OL|D|OWl", "|OUGHT||AOt", "|OUGH||AHf", " |OU||AW", "H|OU|S#|AW", "|OUS||AXs",
            "|OUR||AOr", "|OULD||UHd", "^|OU|^L|AH", "|OUP||UWp", "|OU||AW", "|OY||OY",
            "|OING||OWIHNG", "|OI||OY", "|OOR||AOr", "|OOK||UHk", "|OOD||UHd", "|OO||UW",
            "|O|E|OW", "|O| |OW", "|OA||OW", " |ONLY||OWnlIY", " |ONCE||wAHns", "|ON'T||OWnt",
            "C|O|N|AA", "|O|NG|AO", "^:|O|N|AH", "I|ON||AXn", "#:|ON| |AXn", "#^|ON||AXn",
            "|O|ST |OW", "|OF|^|AOf", "|OTHER||AHDHER", "|OSS| |AOs", "#^:|OM||AHm", "|O||AA",
        ],
        'P': [
            "|PH||f", "|PEOP||pIYp", "|POW||pAW", "|PUT| |pUHt", "|P||p",
        ],
        'Q': [
            "|QUAR||kwAOr", "|QU||kw", "|Q||k",
        ],
        'R': [
            " |RE|^#|rIY", "|R||r",
        ],
        'S': [
            "|SH||SH", "#|SION||ZHAXn", "|SOME||sAHm", "#|SUR|#|ZHER", "|SUR|#|SHER", "#|SU|#|ZHUW",
            "#|SSU|#|SHUW", "#|SED| |zd", "#|S|#|z", "|SAID||sEHd", "^|SION||SHAXn", "|S|S|",
            ".|S| |z", "#:.E|S| |z", "#^:##|S| |z", "#^:#|S| |s", "U|S| |s", " :#|S| |z",
            " |SCH||sk", "|S|C+|", "#|SM||zm", "#|SN|'|zAXn", "|S||s",
        ],
        'T': [
            " |THE| |DHAX", "|TO| |tUW", "|THAT| |DHAEt", " |THIS| |DHIHs", " |THEY||DHEY", " |THERE||DHEHr",
            "|THER||DHER", "|THEIR||DHEHr", " |THAN| |DHAEn", " |THEM| |DHEHm", "|THESE| |DHIYz", " |THEN||DHEHn",
            "|THROUGH||THrUW", "|THOSE||DHOWz", "|THOUGH| |DHOW", " |THUS||DHAHs", "|TH||TH", "#:|TED| |tIHd",
            "S|TI|#N|CH", "|TI|O|SH", "|TI|A|SH", "|TIEN||SHAXn", "|TUR|#|CHER", "|TU|A|CHUW",
            " |TWO||tUW", "|T||t",
        ],
        'U': [
            " |UN|I|yUWn", " |UN||AHn", " |UPON||AXpAOn", "T|UR|#|UHr", "S|UR|#|UHr", "R|UR|#|UHr",
            "D|UR|#|UHr", "L|UR|#|UHr", "Z|UR|#|UHr", "N|UR|#|UHr", "J|UR|#|UHr", "TH|UR|#|UHr",
            "CH|UR|#|UHr", "SH|UR|#|UHr", "|UR|#|yUHr", "|UR||ER", "|U|^ |AH", "|U^^||AH",
            "|UY||AY", " G|U|#|", "G|U|%|", "G|U|#|w", "#N|U||YUw", "T|U||UW",
            "S|U||UW", "R|U||UW", "D|U||UW", "L|U||UW", "Z|U||UW", "N|U||UW",
            "J|U||UW", "TH|U||UW", "CH|U||UW", "SH|U||UW", "|U||YUw",
        ],
        'V': [
            "|VIEW||vYUw", "|V||v",
        ],
        'W': [
            " |WERE||wER", "|WA|S|wAA", "|WA|T|wAA", "|WERE||WHEHr", "|WHAT||WHAAt", "|WHOL||hOWl",
            "|WHO||hUW", "|WH||WH", "|WAR||wAOr", "|WOR|^|wER", "|WR||r", "|W||w",
        ],
        'X': [
            "|X||ks",
        ],
        'Y': [
            "|YOUNG||yAHNG", " |YOU||yUW", " |YES||yEHs", " |Y||y", "#^:|Y| |IY", "#^:|Y|I|IY",
            " :|Y| |AY", " :|Y|#|AY", " :|Y|^+:#|IH", " :|Y|^#|AY", "|Y||IH",
        ],
        'Z': [
            "|Z||z",
        ],
    };

    // Wasser phoneme code -> ARPAbet base phone.
    const TO_ARPA = {
        IY: 'IY', IH: 'IH', EY: 'EY', EH: 'EH', AE: 'AE', AA: 'AA', AO: 'AO', OW: 'OW', UH: 'UH', UW: 'UW',
        ER: 'ER', AX: 'AH', AH: 'AH', AY: 'AY', AW: 'AW', OY: 'OY',
        p: 'P', b: 'B', t: 'T', d: 'D', k: 'K', g: 'G', f: 'F', v: 'V', TH: 'TH', DH: 'DH', s: 'S', z: 'Z',
        SH: 'SH', ZH: 'ZH', h: 'HH', m: 'M', n: 'N', NG: 'NG', l: 'L', w: 'W', y: 'Y', r: 'R', CH: 'CH',
        j: 'JH', WH: 'W', YUw: 'Y UW',
    };
    const NRL_VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);

    // One rule output -> Wasser codes: "YUw", a two-letter capital code, or one lowercase letter.
    function codes(out) {
        const res = [];
        for (let i = 0; i < out.length;) {
            if (out.startsWith('YUw', i)) { res.push('YUw'); i += 3; continue; }
            const two = out.slice(i, i + 2);
            if (TO_ARPA[two] && two === two.toUpperCase()) { res.push(two); i += 2; continue; }
            if (TO_ARPA[out[i]]) { res.push(out[i]); i += 1; continue; }
            if (out[i] === ' ') { i += 1; continue; }
            throw new Error('nrl: unknown code in ' + out);
        }
        return res;
    }

    const TABLE = {};
    for (const [group, list] of Object.entries(RULES)) {
        TABLE[group] = list.map((s) => {
            const [left, match, right, out] = s.split('|');
            return { left, match, right, phones: codes(out).flatMap((c) => (c === 'AX' ? ['AX'] : TO_ARPA[c].split(' '))) };
        });
    }
    const NRL_RULE_COUNT = Object.values(RULES).reduce((n, l) => n + l.length, 0);

    const isV = (c) => c === 'A' || c === 'E' || c === 'I' || c === 'O' || c === 'U';
    const isC = (c) => c !== undefined && c >= 'A' && c <= 'Z' && !isV(c);
    const VOICED = new Set('BDVGJLMNRWZ');
    const FRONT = new Set('EIY');
    const isLiteral = (p) => (p >= 'A' && p <= 'Z') || p === "'" || p === ' ';

    function leftMatch(pat, w, i, bug) {
        for (let k = pat.length - 1; k >= (bug ? 1 : 0); k--) {
            const p = pat[k];
            if (isLiteral(p)) { if (w[i] !== p) return false; i--; continue; }
            switch (p) {
                case '#': if (!isV(w[i])) return false; i--; while (isV(w[i])) i--; break;
                case ':': while (isC(w[i])) i--; break;
                case '^': if (!isC(w[i])) return false; i--; break;
                case '.': if (!VOICED.has(w[i])) return false; i--; break;
                case '+': if (!FRONT.has(w[i])) return false; i--; break;
                default: return false;
            }
        }
        return true;
    }

    function rightMatch(pat, w, i) {
        for (const p of pat) {
            if (isLiteral(p)) { if (w[i] !== p) return false; i++; continue; }
            switch (p) {
                case '#': if (!isV(w[i])) return false; i++; while (isV(w[i])) i++; break;
                case ':': while (isC(w[i])) i++; break;
                case '^': if (!isC(w[i])) return false; i++; break;
                case '.': if (!VOICED.has(w[i])) return false; i++; break;
                case '+': if (!FRONT.has(w[i])) return false; i++; break;
                case '%':
                    if (w[i] === 'E') {
                        i++;
                        if (w[i] === 'L') { if (w[i + 1] === 'Y') i += 2; } else if (w[i] === 'R' || w[i] === 'S' || w[i] === 'D') i++;
                        break;
                    }
                    if (w[i] === 'I' && w[i + 1] === 'N' && w[i + 2] === 'G') { i += 3; break; }
                    return false;
                default: return false;
            }
        }
        return true;
    }

    // Word -> ARPAbet with stress digits. The rules have no stress: AX is AH0, the first other vowel
    // gets 1 and the rest 0.
    function nrlWord(word, opts) {
        const bug = !!(opts && opts.wasserBug);
        const w = ' ' + String(word).toUpperCase().replace(/[^A-Z'\-]/g, '') + ' ';
        const raw = [];
        for (let i = 1; i < w.length;) {
            const c = w[i];
            const list = TABLE[c >= 'A' && c <= 'Z' ? c : '0'];
            let hit = null;
            for (const r of list) {
                if (!w.startsWith(r.match, i)) continue;
                if (!leftMatch(r.left, w, i - 1, bug)) continue;
                if (!rightMatch(r.right, w, i + r.match.length)) continue;
                hit = r;
                break;
            }
            if (!hit) { i++; continue; }
            raw.push(...hit.phones);
            i += hit.match.length;
        }
        let stressed = false;
        return raw.map((p) => {
            if (p === 'AX') return 'AH0';
            if (!NRL_VOWELS.has(p)) return p;
            if (!stressed) { stressed = true; return p + '1'; }
            return p + '0';
        });
    }

    // ---- German (Task 4) ----

    return Object.freeze({
        VERSION,
        CMUD: Object.freeze({ decode, index }),
        openDictionary,
        DICT_ID,
        nrlWord,
        NRL_RULE_COUNT,
    });
});
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `p2Text: ok`, `synth-studio-speech: all checks passed`, `0`.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-lexicon.js scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): lexicon dictionary index and NRL fallback" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: the two paths; detect-changes partial; `0`.

---

### Task 4: Lexicon part 2 — German rule engine

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-speech-lexicon.js` (the line `    // ---- German (Task 4) ----` and the final `return Object.freeze({ … })`, from Task 3)
- Test: `scripts/test-synth-studio-speech.mjs`

Source adapted: `C:\disposable\speech-plan\text\de-g2p.mjs` (`a482300e4da7…`: `createDeG2P` → `createGerman` over the JSON, `IPA_TABLE`, `ipaToPhones`, `unstressedPrefix`, `addStress`). Changes: the engine reads `de-rules.json` only; `addStress(phones, prefixLen)` takes the number of unstressed prefix syllables (plan 0 signature); combining marks, `ɡ`, `ː`, `ç` and the umlauts are written with `String.fromCodePoint`.

- [ ] **Step 1: Write the failing test**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2Text" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern 'p2Text\('
```
Expected: UNKNOWN or empty; the text search shows the definition and the call in `main()`. Risk LOW.

Insert directly above `async function p2Text() {`:

```js
const p2De = () => p2Once('de', () => p2Lex().createGerman(p2read('ui/js/vendor/speech/de-rules.json')));

async function p2GermanWords() {
    const Lex = p2Lex();
    const de = p2De();
    const WORDS = [
        ['Computer', 'K AO1 M P UW2 T RX0'], ['Roboter', 'R OW1 B OW2 T RX0'], ['Maschine', 'M AA1 SH IY2 N AH0'],
        ['ich', 'IH1 XX'], ['acht', 'AA1 XX T'], ['schön', 'SH OE1 N'], ['über', 'UE1 B RX0'],
        ['Strasse', 'SH T R AA1 S AH0'], ['Sprache', 'SH P R AA1 XX AH0'], ['zwei', 'T S V AY1'], ['Zahl', 'T S AA1 L'],
        ['Pfeffer', 'P F EH1 F RX0'], ['singen', 'Z IH1 NG AH0 N'], ['Stimme', 'SH T IH1 M AH0'], ['Musik', 'M UW1 Z IY2 K'],
        ['Welt', 'V EH1 L T'], ['heute', 'HH OY1 T AH0'], ['Abend', 'AA1 B AH0 N T'], ['Hallo', 'HH AA1 L OW2'],
        ['Morgen', 'M AO1 R G AH0 N'], ['Nacht', 'N AA1 XX T'], ['Bahnhof', 'B AA1 N HH OW2 F'],
        ['verstehen', 'F RX0 SH T EY1 AH0 N'], ['gesagt', 'G AH0 Z AA1 K T'], ['Erde', 'EH1 R D AH0'],
        ['Bewegung', 'B AH0 V EY1 G UH0 NG'], ['Vater', 'F AA1 T RX0'], ['Häuser', 'HH OY1 Z RX0'],
        ['Wasser', 'V AA1 S RX0'], ['Mädchen', 'M EH1 D XX AH0 N'],
    ];
    p2assert.equal(WORDS.length, 30);
    for (const [w, want] of WORDS) {
        const got = de.word(w).phones;
        p2assert.equal(got.join(' '), want, w);
        p2assert.equal(got.filter((p) => p.endsWith('1')).length, 1, w + ': exactly one primary stress');
    }
    const EXTRA = [['gut', 'G UH1 T'], ['Ring', 'R IH1 NG'], ['sechs', 'Z EH1 K S'], ['Milch', 'M IH1 L XX'],
        ['zählen', 'T S EH1 L AH0 N'], ['Uhr', 'UW1 RX'], ['Bauer', 'B AW1 RX0'], ['vier', 'F IY1 RX'],
        ['hundert', 'HH UH1 N D EH0 RX T'], ['gestern', 'G AH0 S T EH1 RX N']];
    for (const [w, want] of EXTRA) p2assert.equal(de.word(w).phones.join(' '), want, w);
    p2assert.equal(de.word('Strasse').ipa, 'ʃtrasə');
    p2assert.equal(de.word('Bewegung').ipa, 'bəveː' + String.fromCodePoint(0x261) + 'ʊŋ');
    const doc = JSON.parse(p2read('tools/speech-content/de-patches.json'));
    for (const p of doc.prefixSplit.prefixes) p2assert.equal(Lex.unstressedPrefix(p + 'stehen'), p, p);
    p2assert.equal(Lex.unstressedPrefix('gehen'), '');
    p2assert.equal(Lex.unstressedPrefix('Beispiel'), '');
    p2assert.deepEqual(Lex.ipaToPhones('t' + String.fromCodePoint(0x361) + 'saːl'), ['T', 'S', 'AA*', 'L']);
    p2assert.deepEqual(Lex.addStress(['G', 'AH', 'V', 'IH', 'XX', 'T'], 1), ['G', 'AH0', 'V', 'IH1', 'XX', 'T']);
    p2assert.throws(() => Lex.createGerman({ schema: 2, map: [], pre: [], post: [] }), /de-rules/);
}

async function p2EpitranSemantics() {
    const Lex = p2Lex();
    const B = await p2Build();
    const eng = (map, post) => Lex.createGerman({ schema: 1, source: 'test', normalize: 'test', map, pre: [], post: B.compileEpitranRules(post) });
    const ipa = (e, w) => e.word(w).ipa;
    // point 3: '#' is ^ in X and $ in Y
    const edge = eng([], 'a -> b / # _ #');
    p2assert.equal(ipa(edge, 'a'), 'b');
    p2assert.equal(ipa(edge, 'aa'), 'aa');
    // point 4: one left-to-right pass over non-overlapping matches; X and Y are consumed
    p2assert.equal(ipa(eng([], 'a -> b / a _'), 'aaaa'), 'abab');
    // point 5: every rule once, in file order, no fixpoint
    p2assert.equal(ipa(eng([], 'a -> b / _\nb -> c / _'), 'a'), 'c');
    p2assert.equal(ipa(eng([], 'b -> c / _\na -> b / _'), 'a'), 'b');
    // point 6: greedy map, longest key first; an unknown character passes through
    const greedy = eng([['s', 'S'], ['sc', 'X'], ['sch', 'ʃ']], '');
    p2assert.equal(ipa(greedy, 'schs'), 'ʃS');
    p2assert.equal(ipa(greedy, 'scq'), 'Xq');
    // points 1-2: lowercase + NFD in, NFC out, no diacritic stripping for deu-Latn
    p2assert.equal(ipa(eng([['ä', 'E']], ''), 'Ä'), 'E');
    p2assert.equal(ipa(eng([['x', 'a' + String.fromCodePoint(0x308)]], ''), 'x'), String.fromCodePoint(0xe4));
    p2assert.equal(ipa(eng([['e', 'E'], ['é', 'eː']], ''), 'é'), 'eː');
}
```

Insert directly above `    // ---- p2Text calls end ----`:

```js
    await p2GermanWords();
    await p2EpitranSemantics();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `TypeError: p2Lex(...).createGerman is not a function`, then `1`.

- [ ] **Step 3: Implement**

In `ui/js/desktop/apps/synth-studio-speech-lexicon.js`, replace the line `    // ---- German (Task 4) ----` with:

```js
    // ---- German: Epitran deu-Latn over de-rules.json --------------------------------------------------
    // de-rules.json (built by scripts/build-speech-content.mjs) holds the patched map and the compiled
    // pre/post rules [regexSource, replacement], stored NFC. As in Epitran's transliterate: lowercase,
    // NFD; pre rules; greedy map (longest key first; unknown characters pass through); post rules, each
    // once, in order, as one left-to-right replace of X + a + Y by X + b + Y; NFC.
    const NONSYL = String.fromCodePoint(0x32f); // combining inverted breve below (non-syllabic)
    const SYL = String.fromCodePoint(0x329); // combining vertical line below (syllabic)
    const TIE = String.fromCodePoint(0x361); // combining double inverted breve (tie bar)
    const SCRIPT_G = String.fromCodePoint(0x261);
    const LONG = String.fromCodePoint(0x2d0);
    const C_CEDILLA = String.fromCodePoint(0xe7);
    const UMLAUTS = String.fromCodePoint(0xe4, 0xf6, 0xfc);
    const PREFIXES = Object.freeze(['ver', 'zer', 'ent', 'emp', 'be', 'ge', 'er']);
    const SCHWA_ENDING = new RegExp('e[^aeiouy' + UMLAUTS + ']*$');
    const FULL_VOWEL = new RegExp('[aeiouy' + UMLAUTS + ']');
    const VOWEL_BASE = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW', 'UE', 'OE', 'RX']);

    // IPA -> internal phones, longest match first. '*' marks a long vowel and 'RX-' the glide ɐ̯;
    // addStress() turns both into final phones.
    const V = { a: 'AA', 'ɛ': 'EH', e: 'EY', 'ə': 'AH', 'ɪ': 'IH', i: 'IY', 'ɔ': 'AO', o: 'OW', 'ʊ': 'UH', u: 'UW', 'ʏ': 'UE', y: 'UE', 'œ': 'OE', 'ø': 'OE' };
    const IPA_TABLE = new Map([
        ['aɪ' + NONSYL, ['AY*']], ['aʊ' + NONSYL, ['AW*']], ['ɔɪ' + NONSYL, ['OY*']], ['oɪ' + NONSYL, ['OY*']],
        ['ɐ' + NONSYL, ['RX-']], ['ɐ', ['RX']], ['e' + NONSYL, []],
        ['l' + SYL, ['AH', 'L']], ['m' + SYL, ['AH', 'M']], ['n' + SYL, ['AH', 'N']],
        ['t' + TIE + 's', ['T', 'S']], ['p' + TIE + 'f', ['P', 'F']], ['t' + TIE + 'ʃ', ['CH']], ['d' + TIE + 'ʒ', ['JH']],
        ['b', ['B']], ['d', ['D']], [SCRIPT_G, ['G']], ['g', ['G']], ['k', ['K']], ['p', ['P']], ['t', ['T']], ['q', ['K']],
        ['f', ['F']], ['v', ['V']], ['w', ['V']], ['s', ['S']], ['z', ['Z']], ['ʃ', ['SH']], ['ʒ', ['ZH']],
        [C_CEDILLA, ['XX']], ['x', ['XX']], ['h', ['HH']], ['j', ['Y']], ['l', ['L']], ['m', ['M']], ['n', ['N']],
        ['ŋ', ['NG']], ['r', ['R']], ['ʁ', ['R']], ['ʀ', ['R']], ['c', ['K']],
    ]);
    for (const [ch, ph] of Object.entries(V)) {
        IPA_TABLE.set(ch, [ph]);
        IPA_TABLE.set(ch + LONG, [ph + '*']);
        IPA_TABLE.set(ch + ':', [ph + '*']); // the Epitran data uses an ASCII ':' twice
    }
    const IPA_MAX = Math.max(...[...IPA_TABLE.keys()].map((k) => k.length));

    // Unknown characters are dropped and listed in result.unknown.
    function ipaToPhones(ipa) {
        const s = String(ipa);
        const out = [];
        const unknown = [];
        for (let i = 0; i < s.length;) {
            let hit = 0;
            for (let n = Math.min(IPA_MAX, s.length - i); n > 0; n--) if (IPA_TABLE.has(s.substr(i, n))) { hit = n; break; }
            if (!hit) { unknown.push(s[i]); i++; continue; }
            out.push(...IPA_TABLE.get(s.substr(i, hit)));
            i += hit;
        }
        if (unknown.length) out.unknown = unknown;
        return out;
    }

    // The unstressed prefix of a German word, or ''. Not be/ge + i (bei-, gei-); the rest must hold a
    // full vowel once a final -e/-en/-er/-el-type ending is removed (gehen, Erde, besser: no prefix).
    function unstressedPrefix(word) {
        const w = String(word).normalize('NFC').toLowerCase();
        for (const p of PREFIXES) {
            if (!w.startsWith(p)) continue;
            const rest = w.slice(p.length);
            if (p.endsWith('e') && rest.startsWith('i')) return '';
            return FULL_VOWEL.test(rest.replace(SCHWA_ENDING, '')) ? p : '';
        }
        return '';
    }

    // phones from ipaToPhones(); prefixLen = number of unstressed prefix syllables (0 or 1).
    // Primary 1 on the first nucleus after the prefix, moving past a schwa; other long vowels and
    // diphthongs 2; the rest 0. The glide RX- becomes RX with no digit (plan 0 D10).
    function addStress(phones, prefixLen) {
        const nuclei = [];
        phones.forEach((p, i) => {
            if (p === 'RX-' || !VOWEL_BASE.has(p.replace(/[*-]$/, ''))) return;
            nuclei.push(i);
        });
        let t = Math.max(0, Math.min(prefixLen || 0, nuclei.length - 1));
        while (t + 1 < nuclei.length && phones[nuclei[t]] === 'AH') t++;
        const target = nuclei.length ? nuclei[t] : -1;
        const res = phones.map((p, i) => {
            const base = p.replace(/[*-]$/, '');
            if (!VOWEL_BASE.has(base)) return base;
            if (p === 'RX-') return 'RX';
            if (base === 'AH' && !p.endsWith('*')) return 'AH0';
            if (i === target) return base + '1';
            return base + (p.endsWith('*') ? '2' : '0');
        });
        if (phones.unknown) res.unknown = phones.unknown.slice();
        return res;
    }

    // rulesJson: the de-rules.json text or its parsed object.
    function createGerman(rulesJson) {
        const data = typeof rulesJson === 'string' ? JSON.parse(rulesJson) : rulesJson;
        if (!data || data.schema !== 1 || !Array.isArray(data.map) || !Array.isArray(data.pre) || !Array.isArray(data.post)) {
            throw new Error('de-rules: unsupported data');
        }
        const map = new Map();
        for (const [k, v] of data.map) map.set(String(k).normalize('NFD'), String(v).normalize('NFD'));
        const maxKey = Math.max(1, ...[...map.keys()].map((k) => k.length));
        const compile = (list) => list.map(([re, b]) => ({ rx: new RegExp(String(re).normalize('NFD'), 'g'), b: String(b).normalize('NFD') }));
        const pre = compile(data.pre);
        const post = compile(data.post);
        const apply = (rules, s) => {
            for (const r of rules) {
                s = s.replace(r.rx, (...args) => {
                    const g = args[args.length - 1];
                    return (g.X || '') + r.b + (g.Y || '');
                });
            }
            return s;
        };
        function ipa(text) {
            const s = apply(pre, String(text).toLowerCase().normalize('NFD'));
            let out = '';
            for (let i = 0; i < s.length;) {
                let hit = 0;
                for (let n = Math.min(maxKey, s.length - i); n > 0; n--) if (map.has(s.substr(i, n))) { hit = n; break; }
                if (hit) { out += map.get(s.substr(i, hit)); i += hit; } else { out += s[i]; i++; }
            }
            return apply(post, out).normalize('NFC');
        }
        // An unstressed prefix and its stem are transcribed as two words, so '#' rules see the stem start.
        function word(w) {
            const lw = String(w).normalize('NFC').toLowerCase();
            const p = unstressedPrefix(lw);
            const text = p ? ipa(p) + ipa(lw.slice(p.length)) : ipa(lw);
            return { ipa: text, phones: addStress(ipaToPhones(text), p ? 1 : 0) };
        }
        return Object.freeze({ word });
    }
```

Replace the final return block of the factory with:

```js
    return Object.freeze({
        VERSION,
        CMUD: Object.freeze({ decode, index }),
        openDictionary,
        DICT_ID,
        nrlWord,
        NRL_RULE_COUNT,
        createGerman,
        IPA_TABLE,
        ipaToPhones,
        unstressedPrefix,
        addStress,
    });
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `p2Text: ok`, `synth-studio-speech: all checks passed`, `0`. If a German word differs from the list, compare with `C:\disposable\speech-plan\text\de-test-output.txt` (patched column) and report the word; do not change the expected value.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-lexicon.js scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): German rule engine over de-rules.json" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: the two paths; detect-changes partial; `0`.

---

### Task 5: Text part 1 — phone set, syllables, numbers, letter names

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-text.js`
- Test: `scripts/test-synth-studio-speech.mjs`

Sources adapted: `C:\disposable\speech-plan\text\syllables.mjs` (`39c6a00c7cb7…`: onset lists and `syllabify`; the nucleus is returned without its digit and the digit becomes `stress`, as plan 0 section 4d asks; `makeOnsets(...lists)` is variadic) and `C:\disposable\speech-plan\text\numbers.mjs` (`9c26a7fbe2d5…`: unchanged rules; `deNumberParts` stays internal). This task writes the whole file except the tokenizer and parse section, which Task 6 adds.

- [ ] **Step 1: Write the failing test**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2Text" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern 'p2Text\('
```
Expected: UNKNOWN or empty; the text search shows the definition and the call in `main()`. Risk LOW.

Insert directly above `async function p2Text() {`:

```js
const p2TextMod = () => p2Once('text', () => { p2Lex(); return p2Load('ui/js/desktop/apps/synth-studio-speech-text.js'); });
const p2SylText = (syls) => syls.map((s) => [...s.onset, s.nucleus + s.stress, ...s.coda].join(' ')).join(' | ');

async function p2Phones() {
    const T = p2TextMod();
    p2assert.equal(T.PHONES.length, 43);
    p2assert.equal(T.VOWELS.length, 18);
    p2assert.deepEqual(T.PHONES.slice(-4), ['UE', 'OE', 'XX', 'RX']);
    for (const ok of ['AA1', 'RX0', 'RX', 'XX', 'UE2', 'ZH']) p2assert.ok(T.isPhone(ok), ok);
    for (const bad of ['K1', 'AA3', 'QQ', 'aa1', '']) p2assert.ok(!T.isPhone(bad), bad);
    p2assert.equal(Object.keys(T.LETTERS_EN).length, 26);
    p2assert.equal(Object.keys(T.LETTERS_DE).length, 29);
    for (const table of [T.LETTERS_EN, T.LETTERS_DE]) {
        for (const [letter, phones] of Object.entries(table)) {
            p2assert.ok(phones.every(T.isPhone), letter);
            p2assert.equal(phones.filter((p) => p.endsWith('1')).length, 1, letter);
        }
    }
}

async function p2Syllables() {
    const T = p2TextMod();
    const dict = await p2Dict();
    const de = p2De();
    const DE_ON = T.makeOnsets(T.ONSETS_EN, T.ONSETS_DE_EXTRA);
    const EN = [['hello', 'HH AH0 | L OW1'], ['computer', 'K AH0 M | P Y UW1 | T ER0'], ['robot', 'R OW1 | B AA2 T'],
        ['mister', 'M IH1 | S T ER0'], ['abstract', 'AE0 B | S T R AE1 K T'], ['instrument', 'IH1 N | S T R AH0 | M AH0 N T'],
        ['music', 'M Y UW1 | Z IH0 K'], ['beautiful', 'B Y UW1 | T AH0 | F AH0 L'], ['country', 'K AH1 N | T R IY0'],
        ['explain', 'IH0 K | S P L EY1 N'], ['hundred', 'HH AH1 N | D R AH0 D'], ['children', 'CH IH1 L | D R AH0 N'],
        ['singing', 'S IH1 NG | IH0 NG'], ['everything', 'EH1 V | R IY0 | TH IH2 NG'], ['monster', 'M AA1 N | S T ER0']];
    for (const [w, want] of EN) p2assert.equal(p2SylText(T.syllabify(dict.lookup(w))), want, w);
    const DE = [['Roboter', 'R OW1 | B OW2 | T RX0'], ['Sprache', 'SH P R AA1 | XX AH0'], ['Fenster', 'F EH1 N | S T RX0'],
        ['Bewegung', 'B AH0 | V EY1 | G UH0 NG'], ['vierzig', 'F IY1 R | T S IH0 XX']];
    for (const [w, want] of DE) p2assert.equal(p2SylText(T.syllabify(de.word(w).phones, DE_ON)), want, w);
    p2assert.equal(p2SylText(T.syllabify(de.word('vierzig').phones)), 'F IY1 R T | S IH0 XX');
    // RX: with a digit a nucleus, without one after a vowel a glide in the coda
    p2assert.equal(p2SylText(T.syllabify(['F', 'IY1', 'RX'])), 'F IY1 RX');
    p2assert.equal(p2SylText(T.syllabify(['B', 'AW1', 'RX0'])), 'B AW1 | RX0');
    p2assert.deepEqual(T.syllabify(['HH', 'M']), [{ onset: ['HH', 'M'], nucleus: '', coda: [], stress: 0 }]);
}

async function p2Numbers() {
    const T = p2TextMod();
    const EN = [['0', 'zero'], ['21', 'twenty-one'], ['101', 'one hundred one'], ['1105', 'eleven oh five'],
        ['1984', 'nineteen eighty-four'], ['2005', 'two thousand five'], ['2026', 'twenty twenty-six'], ['007', 'zero zero seven'],
        ['999999999', 'nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine']];
    for (const [n, want] of EN) p2assert.equal(T.enNumber(n), want, 'en ' + n);
    const DE = [['1', 'eins'], ['17', 'siebzehn'], ['101', 'hunderteins'], ['1984', 'neunzehnhundertvierundachtzig'],
        ['2026', 'zweitausendsechsundzwanzig'], ['3100', 'dreitausendeinhundert'], ['1001000', 'eine Million eintausend']];
    for (const [n, want] of DE) p2assert.equal(T.deNumber(n), want, 'de ' + n);
    p2assert.equal(T.enNumber('1984', { year: false }), 'one thousand nine hundred eighty-four');
    p2assert.deepEqual([T.isEnYear('2009'), T.isEnYear('2010'), T.isEnYear(1984)], [false, true, true]);
    p2assert.deepEqual([T.isDeYear('2026'), T.isDeYear('1100')], [false, true]);
}
```

Insert directly above `    // ---- p2Text calls end ----`:

```js
    await p2Phones();
    await p2Syllables();
    await p2Numbers();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `ENOENT: no such file or directory` naming `synth-studio-speech-text.js`, then `1`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-speech-text.js` with exactly this content (Task 6 inserts the tokenizer and parse section at the marked line):

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech: text front end (plan 0 section 4d). The internal phone set, maximal-onset
// syllables, English and German number words, letter names, the lyric tokenizer and parse().
// parse() resolves words through SynthStudioSpeechLexicon, which must be loaded first.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechText = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const VERSION = 1;

    // ---- phone set --------------------------------------------------------------------------------------
    const PHONES = Object.freeze(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'B', 'CH', 'D', 'DH', 'EH', 'ER', 'EY', 'F', 'G', 'HH',
        'IH', 'IY', 'JH', 'K', 'L', 'M', 'N', 'NG', 'OW', 'OY', 'P', 'R', 'S', 'SH', 'T', 'TH', 'UH', 'UW', 'V', 'W', 'Y', 'Z',
        'ZH', 'UE', 'OE', 'XX', 'RX']);
    const VOWELS = Object.freeze(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW', 'UE', 'OE', 'RX']);
    const PHONE_SET = new Set(PHONES);
    const VOWEL_SET = new Set(VOWELS);
    const baseOf = (p) => String(p).replace(/[0-2]$/, '');
    const isVowel = (p) => VOWEL_SET.has(baseOf(p));
    const stressOf = (p) => (/[0-2]$/.test(p) ? Number(p.slice(-1)) : 0);

    // A phone symbol, with a stress digit 0-2 on vowels only.
    function isPhone(symbol) {
        const m = /^([A-Z]+)([0-2]?)$/.exec(String(symbol));
        if (!m || !PHONE_SET.has(m[1])) return false;
        return m[2] === '' || VOWEL_SET.has(m[1]);
    }

    // ---- syllables ----------------------------------------------------------------------------------------
    // Legal onsets: any one consonant except NG, plus these clusters.
    const ONSETS_EN = Object.freeze([
        'P R', 'B R', 'T R', 'D R', 'K R', 'G R', 'F R', 'TH R', 'SH R',
        'P L', 'B L', 'K L', 'G L', 'F L', 'S L',
        'T W', 'D W', 'K W', 'G W', 'S W', 'TH W',
        'P Y', 'B Y', 'F Y', 'V Y', 'K Y', 'G Y', 'M Y', 'HH Y',
        'S P', 'S T', 'S K', 'S M', 'S N', 'S F',
        'S P R', 'S T R', 'S K R', 'S P L', 'S K L', 'S K W', 'S P Y', 'S K Y',
    ]);
    const ONSETS_DE_EXTRA = Object.freeze([
        'SH T', 'SH P', 'SH R', 'SH L', 'SH M', 'SH N', 'SH V', 'SH T R', 'SH P R', 'SH P L',
        'T S', 'T S V', 'P F', 'P F R', 'P F L', 'K N', 'G N', 'K V', 'T S W',
    ]);
    function makeOnsets(...lists) {
        return new Set((lists.length ? lists : [ONSETS_EN]).flat());
    }
    const EN_ONSETS = makeOnsets(ONSETS_EN);
    const DE_ONSETS = makeOnsets(ONSETS_EN, ONSETS_DE_EXTRA);

    function legalOnset(cluster, onsets) {
        if (cluster.length === 0) return true;
        if (cluster.length === 1) return cluster[0] !== 'NG';
        return onsets.has(cluster.join(' '));
    }

    // phones -> [{ onset, nucleus, coda, stress }]. The nucleus is a vowel without its digit; stress is
    // the digit (0 when absent). A digit-less RX right after a vowel is a glide in that vowel's coda.
    // Between two nuclei the longest legal onset tail starts the next syllable. A list without a vowel
    // gives one syllable with nucleus '' (parse() drops it).
    function syllabify(phones, onsets) {
        const set = onsets || EN_ONSETS;
        const list = Array.from(phones);
        const nuc = [];
        list.forEach((p, i) => {
            if (!isVowel(p)) return;
            if (p === 'RX' && i > 0 && isVowel(list[i - 1])) return;
            nuc.push(i);
        });
        if (!nuc.length) return [{ onset: list, nucleus: '', coda: [], stress: 0 }];
        const syl = nuc.map((i) => ({ onset: [], nucleus: baseOf(list[i]), coda: [], stress: stressOf(list[i]) }));
        syl[0].onset = list.slice(0, nuc[0]);
        for (let k = 0; k < nuc.length; k++) {
            let from = nuc[k] + 1;
            const to = k + 1 < nuc.length ? nuc[k + 1] : list.length;
            while (from < to && list[from] === 'RX') syl[k].coda.push(list[from++]);
            const cluster = list.slice(from, to);
            if (k + 1 === nuc.length) { syl[k].coda.push(...cluster); break; }
            let j = 0;
            while (j < cluster.length && !legalOnset(cluster.slice(j), set)) j++;
            syl[k].coda.push(...cluster.slice(0, j));
            syl[k + 1].onset = cluster.slice(j);
        }
        return syl;
    }

    // ---- number words (0 .. 999,999,999; a leading zero or more than 9 digits: digit by digit) -----------
    const EN1 = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
        'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const EN10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const en99 = (n) => (n < 20 ? EN1[n] : EN10[Math.floor(n / 10)] + (n % 10 ? '-' + EN1[n % 10] : ''));
    const en999 = (n) => {
        const h = Math.floor(n / 100);
        const r = n % 100;
        return [h ? EN1[h] + ' hundred' : '', r || !h ? en99(r) : ''].filter(Boolean).join(' ');
    };
    function enCardinal(n) {
        if (n === 0) return 'zero';
        const m = Math.floor(n / 1e6);
        const k = Math.floor(n / 1e3) % 1000;
        const r = n % 1000;
        return [m ? en999(m) + ' million' : '', k ? en999(k) + ' thousand' : '', r ? en999(r) : ''].filter(Boolean).join(' ');
    }
    // English year form: exactly 4 digits in 1100-1999 or 2010-2099.
    function isEnYear(n) {
        const s = String(n);
        return /^\d{4}$/.test(s) && ((s >= '1100' && s <= '1999') || (s >= '2010' && s <= '2099'));
    }
    function enYear(n) {
        const hi = Math.floor(n / 100);
        const lo = n % 100;
        if (lo === 0) return en99(hi) + ' hundred';
        return en99(hi) + (lo < 10 ? ' oh ' + EN1[lo] : ' ' + en99(lo));
    }
    // American cardinals without "and"; a hyphen in 21..99.
    function enNumber(digits, opts) {
        const s = String(digits);
        if (!/^\d+$/.test(s)) throw new Error('not a digit string: ' + s);
        if ((s.length > 1 && s[0] === '0') || s.length > 9) return Array.from(s, (d) => EN1[Number(d)]).join(' ');
        if (!(opts && opts.year === false) && isEnYear(s)) return enYear(Number(s));
        return enCardinal(Number(s));
    }

    const DE1 = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf',
        'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
    const DE10 = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
    function de99(n, last) {
        if (n === 1) return [last ? 'eins' : 'ein'];
        if (n < 20) return [DE1[n]];
        const t = DE10[Math.floor(n / 10)];
        const u = n % 10;
        return u ? [u === 1 ? 'ein' : DE1[u], 'und', t] : [t];
    }
    function de999(n, last, leading) {
        const h = Math.floor(n / 100);
        const r = n % 100;
        const out = [];
        if (h) {
            if (!(h === 1 && leading)) out.push(h === 1 ? 'ein' : DE1[h]);
            out.push('hundert');
        }
        if (r) out.push(...de99(r, last));
        return out;
    }
    // German year form: exactly 4 digits in 1100-1999, read <hi>hundert<lo>.
    function isDeYear(n) {
        const s = String(n);
        return /^\d{4}$/.test(s) && s >= '1100' && s <= '1999';
    }
    // The morphemes of a German number; ' ' marks a word break (around Million/Millionen).
    function deNumberParts(digits, opts) {
        const s = String(digits);
        if (!/^\d+$/.test(s)) throw new Error('not a digit string: ' + s);
        if ((s.length > 1 && s[0] === '0') || s.length > 9) return Array.from(s).flatMap((d, i) => (i ? [' ', DE1[Number(d)]] : [DE1[Number(d)]]));
        const n = Number(s);
        if (!(opts && opts.year === false) && isDeYear(s)) {
            const lo = n % 100;
            return [...de99(Math.floor(n / 100), false), 'hundert', ...(lo ? de99(lo, true) : [])];
        }
        if (n === 0) return ['null'];
        const m = Math.floor(n / 1e6);
        const k = Math.floor(n / 1e3) % 1000;
        const r = n % 1000;
        const out = [];
        if (m) out.push(...(m === 1 ? ['eine'] : de999(m, false, true)), ' ', m === 1 ? 'Million' : 'Millionen');
        if (k) {
            if (out.length) out.push(' ');
            out.push(...(k === 1 && !m ? [] : de999(k, false, !m)), 'tausend');
        }
        if (r) {
            if (m && !k) out.push(' ');
            out.push(...de999(r, true, !m && !k));
        }
        return out;
    }
    const deNumber = (digits, opts) => deNumberParts(digits, opts).join('').replace(/ +/g, ' ');

    // ---- letter names (spelling, spec 4.2 item 4) -------------------------------------------------------
    const LETTERS_EN = Object.freeze({
        A: ['EY1'], B: ['B', 'IY1'], C: ['S', 'IY1'], D: ['D', 'IY1'], E: ['IY1'], F: ['EH1', 'F'], G: ['JH', 'IY1'],
        H: ['EY1', 'CH'], I: ['AY1'], J: ['JH', 'EY1'], K: ['K', 'EY1'], L: ['EH1', 'L'], M: ['EH1', 'M'], N: ['EH1', 'N'],
        O: ['OW1'], P: ['P', 'IY1'], Q: ['K', 'Y', 'UW1'], R: ['AA1', 'R'], S: ['EH1', 'S'], T: ['T', 'IY1'], U: ['Y', 'UW1'],
        V: ['V', 'IY1'], W: ['D', 'AH1', 'B', 'AH0', 'L', 'Y', 'UW0'], X: ['EH1', 'K', 'S'], Y: ['W', 'AY1'], Z: ['Z', 'IY1'],
    });
    const LETTERS_DE = Object.freeze({
        A: ['AA1'], B: ['B', 'EY1'], C: ['T', 'S', 'EY1'], D: ['D', 'EY1'], E: ['EY1'], F: ['EH1', 'F'], G: ['G', 'EY1'],
        H: ['HH', 'AA1'], I: ['IY1'], J: ['Y', 'AO1', 'T'], K: ['K', 'AA1'], L: ['EH1', 'L'], M: ['EH1', 'M'], N: ['EH1', 'N'],
        O: ['OW1'], P: ['P', 'EY1'], Q: ['K', 'UW1'], R: ['EH1', 'R'], S: ['EH1', 'S'], T: ['T', 'EY1'], U: ['UW1'],
        V: ['F', 'AW1'], W: ['V', 'EY1'], X: ['IH1', 'K', 'S'], Y: ['UE1', 'P', 'S', 'IY0', 'L', 'AO0', 'N'], Z: ['T', 'S', 'EH1', 'T'],
        [String.fromCodePoint(0xc4)]: ['EH1'], [String.fromCodePoint(0xd6)]: ['OE1'], [String.fromCodePoint(0xdc)]: ['UE1'],
    });

    // ---- tokenizer and parse (Task 6) ----

    return Object.freeze({
        VERSION,
        PHONES,
        VOWELS,
        isPhone,
        ONSETS_EN,
        ONSETS_DE_EXTRA,
        makeOnsets,
        syllabify,
        enNumber,
        deNumber,
        isEnYear,
        isDeYear,
        LETTERS_EN,
        LETTERS_DE,
    });
});
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `p2Text: ok`, `synth-studio-speech: all checks passed`, `0`.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-text.js scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): phone set, syllables, number words and letter names" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: the two paths; detect-changes partial; `0`.

---

### Task 6: Text part 2 — tokenizer and parse

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-speech-text.js` (the line `    // ---- tokenizer and parse (Task 6) ----` and the final return block, from Task 5)
- Test: `scripts/test-synth-studio-speech.mjs`

New code (the probe had no tokenizer; probe-text.md section 7 item 11). Rules, from spec 4.4 and plan 0 section 4d:
- **Tokens:** `[`…`]` is one `phones` token (an unclosed group runs to the end); ASCII digit runs are `number`; letters (`\p{L}\p{M}`) with an apostrophe (`'` or U+2019) between letters are one `word`; `, . ! ?` are `mark`; `_` is `join`; `~` is `melisma`; `-` is `break`; everything else is skipped. `text === source.slice(start, end)` (UTF-16 offsets).
- **Word groups:** words joined by `-` or `~` with no gap are one unit, pronounced as the whole word (dictionary, NRL or German engine), then split.
- **`-` override:** with k segments and n automatic syllables (k ≥ 2, n ≥ k), each segment becomes exactly one syllable. Syllables are assigned to segments by the count of vowel-letter runs per segment (or 1 each and the rest to the last when the counts do not add up). At each break the consonant cluster is re-split by the letters: the left syllable keeps as many as its segment has trailing consonant letters, leaving at least one for the right syllable when its segment starts with a consonant. Several syllables in one segment collapse into one. With n < k the breaks are ignored.
- **Collapse:** the last nucleus is held; everything before it goes into the onset (earlier vowels without digits); the coda is the last coda; stress is the highest of 1, 2, 0.
- **`~`:** inside a word group, a melisma after that segment's syllable (or after the word's last syllable when breaks are ignored); standalone, a melisma after the last syllable so far.
- **`_`:** the next unit merges into the previous unit when the previous unit's syllable is the last entry; the merged unit has one collapsed syllable.
- **Spelling:** a single capital letter, or 2–4 capitals that have no dictionary entry (German: always), when every letter has a name in the table.
- **Inline groups:** symbols separated by spaces, `-` splits segments; uppercase; unknown symbols make the unit an error (`syllables: []`); vowels without a digit get 0, except a digit-less RX right after a vowel; with no 1 or 2 the first vowel gets 1; several segments are collapsed one per segment.
- **Marks** set `mark` on the last syllable before them; a later mark wins, except that `,` never replaces `.`, `!` or `?`.
- **Fallback:** no syllables → `[{ unit: -1, onset: [], nucleus: 'AA', coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null }]` (`unit: -1` is new in plan 2).

- [ ] **Step 1: Write the failing test**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2Text" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern 'p2Text\('
```
Expected: UNKNOWN or empty; the text search shows the definition and the call in `main()`. Risk LOW.

Insert directly above `async function p2Text() {`:

```js
async function p2Tokenize() {
    const T = p2TextMod();
    const rows = (s) => T.tokenize(s).map((t) => [t.kind, t.text, t.start, t.end]);
    p2assert.deepEqual(rows("Hel-lo, [HH AY1] you_2~ don't!?"), [
        ['word', 'Hel', 0, 3], ['break', '-', 3, 4], ['word', 'lo', 4, 6], ['mark', ',', 6, 7],
        ['phones', '[HH AY1]', 8, 16], ['word', 'you', 17, 20], ['join', '_', 20, 21], ['number', '2', 21, 22],
        ['melisma', '~', 22, 23], ['word', "don't", 24, 29], ['mark', '!', 29, 30], ['mark', '?', 30, 31],
    ]);
    p2assert.deepEqual(rows('[AA'), [['phones', '[AA', 0, 3]]);
    p2assert.deepEqual(rows('a "b" @'), [['word', 'a', 0, 1], ['word', 'b', 3, 4]]);
}

async function p2Parse() {
    const T = p2TextMod();
    const Lex = p2Lex();
    const dict = await p2Dict();
    const german = p2De();
    const en = (s) => T.parse(s, 'en', { dict, german: null });
    const deP = (s) => T.parse(s, 'de', { dict: null, german });
    const FALLBACK = { unit: -1, onset: [], nucleus: 'AA', coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null };
    // words, units and flat syllables
    const hw = en('hello world');
    p2assert.equal(hw.lang, 'en');
    p2assert.deepEqual(hw.units.map((u) => [u.text, u.start, u.end, u.source, u.error]), [['hello', 0, 5, 'dict', null], ['world', 6, 11, 'dict', null]]);
    p2assert.deepEqual(hw.units[0].syllables, [{ onset: ['HH'], nucleus: 'AH', coda: [], stress: 0 }, { onset: ['L'], nucleus: 'OW', coda: [], stress: 1 }]);
    p2assert.deepEqual(hw.syllables[0], { unit: 0, onset: ['HH'], nucleus: 'AH', coda: [], stress: 0, melisma: false, wordStart: true, wordEnd: false, mark: null });
    p2assert.deepEqual(hw.syllables.map((s) => [s.unit, s.wordStart, s.wordEnd]), [[0, true, false], [0, false, true], [1, true, true]]);
    // '-' overrides the split; between two '-' the phones form one syllable
    const mister = en('mis-ter');
    p2assert.deepEqual([mister.units[0].text, mister.units[0].end], ['mis-ter', 7]);
    p2assert.deepEqual(mister.units[0].syllables, [{ onset: ['M'], nucleus: 'IH', coda: ['S'], stress: 1 }, { onset: ['T'], nucleus: 'ER', coda: [], stress: 0 }]);
    p2assert.deepEqual(en('beau-tiful').units[0].syllables, [{ onset: ['B', 'Y'], nucleus: 'UW', coda: [], stress: 1 }, { onset: ['T', 'AH', 'F'], nucleus: 'AH', coda: ['L'], stress: 0 }]);
    // '_' joins words into one sung unit
    const joined = en('hello_world');
    p2assert.equal(joined.units.length, 1);
    p2assert.deepEqual([joined.units[0].text, joined.units[0].source], ['hello_world', 'dict']);
    p2assert.deepEqual(joined.units[0].phones, ['HH', 'AH0', 'L', 'OW1', 'W', 'ER1', 'L', 'D']);
    p2assert.deepEqual(joined.syllables, [{ unit: 0, onset: ['HH', 'AH', 'L', 'OW', 'W'], nucleus: 'ER', coda: ['L', 'D'], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null }]);
    // '~' adds a melisma entry
    p2assert.deepEqual(en('la~ la').syllables.map((s) => [s.unit, s.melisma]), [[0, false], [0, true], [1, false]]);
    const love = en('lo~ve');
    p2assert.deepEqual([love.units[0].text, love.syllables.map((s) => s.melisma)], ['lo~ve', [false, true]]);
    // phrase marks
    p2assert.deepEqual(en('hello, world?').syllables.map((s) => s.mark), [null, ',', '?']);
    // inline phonemes, RX rules and errors
    p2assert.deepEqual(en('[F IY RX]').units[0].syllables, [{ onset: ['F'], nucleus: 'IY', coda: ['RX'], stress: 1 }]);
    const bauer = en('[B AW RX0]');
    p2assert.deepEqual([bauer.units[0].source, bauer.units[0].phones], ['inline', ['B', 'AW1', 'RX0']]);
    p2assert.equal(bauer.syllables.length, 2);
    p2assert.deepEqual(en('[hh ah0 - l ow1]').units[0].syllables, [{ onset: ['HH'], nucleus: 'AH', coda: [], stress: 0 }, { onset: ['L'], nucleus: 'OW', coda: [], stress: 1 }]);
    const err = en('[HH QQ AH1]');
    p2assert.deepEqual(err.units[0].error, { kind: 'phone', bad: ['QQ'] });
    p2assert.deepEqual(err.syllables, [FALLBACK]);
    p2assert.deepEqual(en('').syllables, [FALLBACK]);
    p2assert.deepEqual(en(' ... ').syllables, [FALLBACK]);
    // numbers
    const y = en('1984');
    p2assert.deepEqual([y.units[0].source, y.syllables.length], ['number', 5]);
    p2assert.deepEqual(y.syllables.map((s) => s.wordStart), [true, false, true, false, true]);
    const dy = deP('1984');
    p2assert.equal(dy.units[0].phones.join(' '), 'N OY1 N T S EY2 N HH UH1 N D EH0 RX T F IY1 RX UH1 N T AA1 XX T S IH0 XX');
    p2assert.deepEqual(dy.syllables.map((s) => s.wordStart), [true, false, true, false, true, true, true, false]);
    // spelling, dictionary, apostrophes, NRL fallback
    const qxz = en('QXZ');
    p2assert.deepEqual([qxz.units[0].source, qxz.units[0].phones.join(' '), qxz.syllables.length], ['spell', 'K Y UW1 EH1 K S Z IY1', 3]);
    p2assert.deepEqual([en('I').units[0].source, en('ABC').units[0].source], ['spell', 'dict']);
    p2assert.deepEqual(en("don't").units[0].phones, ['D', 'OW1', 'N', 'T']);
    p2assert.deepEqual(en('don' + String.fromCodePoint(0x2019) + 't').units[0].phones, ['D', 'OW1', 'N', 'T']);
    const nrl = en('blorptastic');
    p2assert.deepEqual([nrl.units[0].source, nrl.units[0].phones], ['nrl', Lex.nrlWord('blorptastic')]);
    p2assert.deepEqual(T.parse('hello', 'en', { dict: null, german: null }).units[0].phones, Lex.nrlWord('hello'));
    // German path, and German text through the English path when german is null
    const wasser = deP('Wasser');
    p2assert.deepEqual([wasser.lang, wasser.units[0].source, wasser.units[0].phones.join(' '), wasser.syllables.length], ['de', 'de', 'V AA1 S RX0', 2]);
    const zdf = deP('ZDF');
    p2assert.deepEqual([zdf.units[0].source, zdf.syllables.length], ['spell', 3]);
    const deNull = T.parse('hello', 'de', { dict, german: null });
    p2assert.deepEqual([deNull.lang, deNull.units[0].source], ['de', 'dict']);
}
```

Insert directly above `    // ---- p2Text calls end ----`:

```js
    await p2Tokenize();
    await p2Parse();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `TypeError: T.tokenize is not a function`, then `1`.

- [ ] **Step 3: Implement**

In `ui/js/desktop/apps/synth-studio-speech-text.js`, replace the line `    // ---- tokenizer and parse (Task 6) ----` with:

```js
    // ---- tokenizer -----------------------------------------------------------------------------------------
    const LETTER = /[\p{L}\p{M}]/u;
    const RSQUO = String.fromCodePoint(0x2019);
    const MARKS = ',.!?';
    const charLen = (s, i) => (s.codePointAt(i) > 0xffff ? 2 : 1);
    const isLetterAt = (s, i) => i < s.length && LETTER.test(String.fromCodePoint(s.codePointAt(i)));

    function tokenize(text) {
        const s = String(text == null ? '' : text);
        const out = [];
        let i = 0;
        while (i < s.length) {
            const ch = s[i];
            if (ch === '[') {
                const close = s.indexOf(']', i + 1);
                const end = close < 0 ? s.length : close + 1;
                out.push({ kind: 'phones', text: s.slice(i, end), start: i, end });
                i = end;
            } else if (ch >= '0' && ch <= '9') {
                let j = i + 1;
                while (j < s.length && s[j] >= '0' && s[j] <= '9') j++;
                out.push({ kind: 'number', text: s.slice(i, j), start: i, end: j });
                i = j;
            } else if (isLetterAt(s, i)) {
                let j = i + charLen(s, i);
                for (;;) {
                    if (isLetterAt(s, j)) { j += charLen(s, j); continue; }
                    if ((s[j] === "'" || s[j] === RSQUO) && isLetterAt(s, j + 1)) { j += 1; continue; }
                    break;
                }
                out.push({ kind: 'word', text: s.slice(i, j), start: i, end: j });
                i = j;
            } else {
                const kind = MARKS.includes(ch) ? 'mark' : ch === '_' ? 'join' : ch === '~' ? 'melisma' : ch === '-' ? 'break' : null;
                if (kind) out.push({ kind, text: ch, start: i, end: i + 1 });
                i += 1;
            }
        }
        return out;
    }

    // ---- parse helpers ---------------------------------------------------------------------------------------
    function lexicon() {
        const lex = root.SynthStudioSpeechLexicon;
        if (!lex || typeof lex.nrlWord !== 'function') throw new Error('SynthStudioSpeechText: SynthStudioSpeechLexicon is not loaded');
        return lex;
    }
    const plain = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '');
    const letters = (s) => plain(s).toLowerCase().replace(/[^a-z]/g, '');
    const vowelRuns = (s) => (letters(s).match(/[aeiouy]+/g) || []).length;
    const edgeConsonants = (s, atEnd) => (atEnd ? /[^aeiouy]*$/ : /^[^aeiouy]*/).exec(letters(s))[0].length;
    const copySyl = (s) => ({ onset: s.onset.slice(), nucleus: s.nucleus, coda: s.coda.slice(), stress: s.stress });
    const plainSyl = copySyl;

    // Several syllables -> one: the last nucleus is held, everything before it is onset.
    function collapse(group) {
        if (group.length === 1) return copySyl(group[0]);
        const last = group[group.length - 1];
        const onset = [];
        for (const s of group.slice(0, -1)) {
            onset.push(...s.onset);
            if (s.nucleus) onset.push(s.nucleus);
            onset.push(...s.coda);
        }
        onset.push(...last.onset);
        const stress = group.some((s) => s.stress === 1) ? 1 : group.some((s) => s.stress === 2) ? 2 : 0;
        return { onset, nucleus: last.nucleus, coda: last.coda.slice(), stress };
    }

    // The user's '-' breaks: one syllable per segment, consonants at each break placed by the letters.
    function applyBreaks(syls, parts) {
        const k = parts.length;
        const n = syls.length;
        if (k < 2 || n < k) return null;
        let counts = parts.map((p) => Math.max(1, vowelRuns(p)));
        if (counts.reduce((a, b) => a + b, 0) !== n) counts = parts.map((p, i) => (i < k - 1 ? 1 : n - k + 1));
        const groups = [];
        let at = 0;
        for (const c of counts) { groups.push(syls.slice(at, at + c).map(copySyl)); at += c; }
        for (let i = 0; i + 1 < k; i++) {
            const left = groups[i][groups[i].length - 1];
            const right = groups[i + 1][0];
            let g = 0;
            while (g < left.coda.length && left.coda[g] === 'RX') g++;
            const cluster = left.coda.slice(g).concat(right.onset);
            const lead = edgeConsonants(parts[i + 1], false);
            const keep = Math.max(0, Math.min(edgeConsonants(parts[i], true), cluster.length - (lead > 0 ? 1 : 0)));
            left.coda = left.coda.slice(0, g).concat(cluster.slice(0, keep));
            right.onset = cluster.slice(keep);
        }
        return groups.map((grp, i) => {
            const s = collapse(grp);
            s.ws = i === 0;
            s.we = i === k - 1;
            return s;
        });
    }

    // One phone list per spoken word -> syllables with word flags; vowelless words give none.
    function wordSyllables(words, onsets) {
        const out = [];
        for (const phones of words) {
            const syls = syllabify(phones, onsets).filter((s) => s.nucleus);
            syls.forEach((s, i) => { s.ws = i === 0; s.we = i === syls.length - 1; out.push(s); });
        }
        return out;
    }

    function englishWord(text, dict) {
        const key = plain(text).split(RSQUO).join("'").toLowerCase();
        const hit = dict ? dict.lookup(key) : null;
        if (hit) return { source: 'dict', phones: hit.slice() };
        return { source: 'nrl', phones: lexicon().nrlWord(key) };
    }

    // Spec 4.2 item 4: one capital, or 2-4 capitals with no dictionary entry (German: no dictionary).
    function spellWord(text, ctx) {
        const word = text.normalize('NFC');
        const chars = Array.from(word);
        if (!chars.length || chars.length > 4 || !/^\p{Lu}+$/u.test(word)) return null;
        const table = ctx.de ? LETTERS_DE : LETTERS_EN;
        if (chars.some((c) => !table[c])) return null;
        if (chars.length > 1 && !ctx.de && ctx.dict && ctx.dict.lookup(plain(word).toLowerCase())) return null;
        return chars.map((c) => table[c].slice());
    }

    // Each builder returns [unit, syllables with word flags, melisma count after each syllable].
    function wordUnit(segs, mel, ctx) {
        const start = segs[0].start;
        const end = segs[segs.length - 1].end;
        const word = segs.map((s) => s.text).join('');
        const spelled = spellWord(word, ctx);
        let source;
        let words;
        if (spelled) { source = 'spell'; words = spelled; }
        else if (ctx.de) { source = 'de'; words = [ctx.german.word(word).phones.slice()]; }
        else { const w = englishWord(word, ctx.dict); source = w.source; words = [w.phones]; }
        let syls = wordSyllables(words, ctx.onsets);
        let melAt = syls.map(() => 0);
        const grouped = words.length === 1 ? applyBreaks(syls, segs.map((s) => s.text)) : null;
        if (grouped) { syls = grouped; melAt = mel.slice(); }
        else if (syls.length) melAt[syls.length - 1] = mel.reduce((n, m) => n + m, 0);
        const unit = { text: ctx.source.slice(start, end), start, end, source, phones: words.flat(), syllables: syls.map(plainSyl), error: null };
        return [unit, syls, melAt];
    }

    function numberUnit(t, ctx) {
        const words = ctx.de
            ? deNumberParts(t.text).filter((p) => p !== ' ').map((p) => ctx.german.word(p).phones.slice())
            : enNumber(t.text).split(/[\s-]+/).filter(Boolean).map((w) => englishWord(w, ctx.dict).phones);
        const syls = wordSyllables(words, ctx.onsets);
        const unit = { text: t.text, start: t.start, end: t.end, source: 'number', phones: words.flat(), syllables: syls.map(plainSyl), error: null };
        return [unit, syls, syls.map(() => 0)];
    }

    function inlineUnit(t, ctx) {
        const inner = t.text.replace(/^\[/, '').replace(/\]$/, '');
        const segs = [[]];
        const bad = [];
        for (const piece of inner.split(/\s+/)) {
            for (const part of piece.split(/(-)/)) {
                if (part === '-') { segs.push([]); continue; }
                if (!part) continue;
                const sym = part.toUpperCase();
                if (isPhone(sym)) segs[segs.length - 1].push(sym); else bad.push(part);
            }
        }
        const groups = segs.filter((g) => g.length);
        for (const g of groups) {
            g.forEach((p, i) => {
                if (VOWEL_SET.has(p) && !(p === 'RX' && i > 0 && isVowel(g[i - 1]))) g[i] = p + '0';
            });
        }
        if (!groups.flat().some((p) => /[12]$/.test(p))) {
            for (const g of groups) {
                const i = g.findIndex((p) => /0$/.test(p));
                if (i >= 0) { g[i] = g[i].slice(0, -1) + '1'; break; }
            }
        }
        const phones = groups.flat();
        const unit = { text: t.text, start: t.start, end: t.end, source: 'inline', phones, syllables: [], error: null };
        if (bad.length) { unit.error = { kind: 'phone', bad }; return [unit, [], []]; }
        let syls;
        if (groups.length <= 1) syls = syllabify(phones, ctx.onsets).filter((s) => s.nucleus);
        else {
            syls = [];
            let carry = [];
            for (const g of groups) {
                const part = syllabify(carry.concat(g), ctx.onsets).filter((s) => s.nucleus);
                if (!part.length) { carry = carry.concat(g); continue; }
                carry = [];
                syls.push(collapse(part));
            }
            if (carry.length && syls.length) syls[syls.length - 1].coda.push(...carry);
        }
        syls.forEach((s, i) => { s.ws = i === 0; s.we = i === syls.length - 1; });
        unit.syllables = syls.map(plainSyl);
        return [unit, syls, syls.map(() => 0)];
    }

    function markLast(syllables, mark) {
        for (let j = syllables.length - 1; j >= 0; j--) {
            const s = syllables[j];
            if (s.melisma) continue;
            if (!(mark === ',' && s.mark && s.mark !== ',')) s.mark = mark;
            return;
        }
    }

    // ---- parse -------------------------------------------------------------------------------------------------
    // res = { dict, german }. German uses res.german; without it German text takes the English path.
    function parse(text, lang, res) {
        const source = String(text == null ? '' : text);
        const L = lang === 'de' ? 'de' : 'en';
        const r = res || {};
        const german = L === 'de' && r.german ? r.german : null;
        const ctx = { dict: r.dict || null, german, de: !!german, onsets: german ? DE_ONSETS : EN_ONSETS, source };
        const toks = tokenize(source);
        const units = [];
        const sylsOf = [];
        const seq = []; // { unit, k } | { melisma: true, unit? } | { mark }
        let join = false;

        function merge(a, unit, syls, melAt) {
            const A = units[a];
            let melismas = melAt.reduce((n, m) => n + m, 0);
            while (seq.length && seq[seq.length - 1].unit === a) if (seq.pop().melisma) melismas++;
            A.end = unit.end;
            A.text = source.slice(A.start, A.end);
            A.phones = A.phones.concat(unit.phones);
            if (unit.error) {
                A.error = { kind: 'phone', bad: unit.error.bad.slice() };
                A.syllables = [];
                sylsOf[a] = [];
                return;
            }
            const one = collapse(sylsOf[a].concat(syls));
            one.ws = true;
            one.we = true;
            sylsOf[a] = [one];
            A.syllables = [plainSyl(one)];
            seq.push({ unit: a, k: 0 });
            for (let m = 0; m < melismas; m++) seq.push({ melisma: true, unit: a });
        }
        function add([unit, syls, melAt]) {
            const a = units.length - 1;
            const last = seq[seq.length - 1];
            const joinNow = join && a >= 0 && last && last.unit === a && !last.melisma;
            join = false;
            if (joinNow) { merge(a, unit, syls, melAt); return; }
            const index = units.length;
            units.push(unit);
            sylsOf.push(syls);
            syls.forEach((s, k) => {
                seq.push({ unit: index, k });
                for (let m = 0; m < (melAt[k] || 0); m++) seq.push({ melisma: true, unit: index });
            });
        }

        for (let i = 0; i < toks.length;) {
            const t = toks[i];
            if (t.kind === 'word') {
                const segs = [t];
                const mel = [0];
                let j = i;
                for (;;) {
                    let k = j + 1;
                    let m = 0;
                    while (k < toks.length && (toks[k].kind === 'break' || toks[k].kind === 'melisma') && toks[k].start === toks[k - 1].end) {
                        if (toks[k].kind === 'melisma') m++;
                        k++;
                    }
                    if (k === j + 1 || k >= toks.length || toks[k].kind !== 'word' || toks[k].start !== toks[k - 1].end) break;
                    mel[mel.length - 1] += m;
                    segs.push(toks[k]);
                    mel.push(0);
                    j = k;
                }
                add(wordUnit(segs, mel, ctx));
                i = j + 1;
            } else if (t.kind === 'number') { add(numberUnit(t, ctx)); i++; }
            else if (t.kind === 'phones') { add(inlineUnit(t, ctx)); i++; }
            else if (t.kind === 'join') { join = true; i++; }
            else if (t.kind === 'mark') { seq.push({ mark: t.text }); join = false; i++; }
            else if (t.kind === 'melisma') { seq.push({ melisma: true }); join = false; i++; }
            else i++;
        }

        const syllables = [];
        for (const e of seq) {
            if (e.mark) { markLast(syllables, e.mark); continue; }
            if (e.melisma) {
                if (syllables.length) syllables.push({ unit: syllables[syllables.length - 1].unit, melisma: true });
                continue;
            }
            const s = sylsOf[e.unit][e.k];
            syllables.push({ unit: e.unit, onset: s.onset.slice(), nucleus: s.nucleus, coda: s.coda.slice(), stress: s.stress,
                melisma: false, wordStart: !!s.ws, wordEnd: !!s.we, mark: null });
        }
        if (!syllables.length) {
            syllables.push({ unit: -1, onset: [], nucleus: 'AA', coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null });
        }
        return { lang: L, units, syllables };
    }
```

Replace the final return block of the factory with:

```js
    return Object.freeze({
        VERSION,
        PHONES,
        VOWELS,
        isPhone,
        ONSETS_EN,
        ONSETS_DE_EXTRA,
        makeOnsets,
        syllabify,
        enNumber,
        deNumber,
        isEnYear,
        isDeYear,
        LETTERS_EN,
        LETTERS_DE,
        tokenize,
        parse,
    });
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; (Get-Content ui/js/desktop/apps/synth-studio-speech-text.js).Count; (Get-Content ui/js/desktop/apps/synth-studio-speech-lexicon.js).Count
```
Expected: `p2Text: ok`, `synth-studio-speech: all checks passed`, `0`; both line counts below 800 (about 590 and 520).

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-text.js scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): tokenizer and parse for the text front end" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: the two paths; detect-changes partial; `0`.

---

### Task 7: THIRD_PARTY_NOTICES text-data section

**Files:**
- Modify: `licences/THIRD_PARTY_NOTICES.md` (insert directly before the line `## Browser Linux (unkernel)`, currently :248; after plan 1's `## Synth Studio Retro Speech — ROMs` section)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2Text" --direction upstream --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-speech.mjs -Pattern 'p2Text\('
```
Expected: UNKNOWN or empty; the text search shows the definition and the call in `main()`. Risk LOW.

Insert directly above `async function p2Text() {`:

```js
async function p2Notices() {
    const text = p2read('licences/THIRD_PARTY_NOTICES.md');
    const at = text.indexOf('\n## Synth Studio Retro Speech — text data (CMUdict, Epitran, NRL rules)\n');
    p2assert.ok(at > 0, 'THIRD_PARTY_NOTICES.md has the text-data section');
    const roms = text.indexOf('\n## Synth Studio Retro Speech — ROMs\n');
    p2assert.ok(roms >= 0 && roms < at, 'the text-data section follows the ROMs section');
    p2assert.ok(at < text.indexOf('\n## Browser Linux (unkernel)\n'), 'the text-data section sits before Browser Linux');
    const section = text.slice(at, text.indexOf('\n## ', at + 1));
    const notice = p2read('ui/js/vendor/speech/NOTICE.txt');
    for (const [name, bytes] of [['LICENSE', 1754], ['LICENSE.txt', 1082]]) {
        const m = new RegExp('Licence \\(' + name.replace('.', '\\.') + ', ' + bytes + ' bytes, sha256 [0-9a-f]{64}\\), verbatim:\n\n').exec(notice);
        p2assert.ok(m, 'NOTICE.txt has the ' + name + ' block');
        const licence = notice.slice(m.index + m[0].length, m.index + m[0].length + bytes).trimEnd();
        p2assert.ok(section.includes(licence), name + ' is verbatim in THIRD_PARTY_NOTICES.md');
    }
    p2assert.match(section, /left-context first-character check fixed/);
    p2assert.match(section, /NRL Report 7948/);
}
```

Insert directly above `    // ---- p2Text calls end ----`:

```js
    await p2Notices();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `AssertionError` with `THIRD_PARTY_NOTICES.md has the text-data section`, then `1`.

- [ ] **Step 3: Implement**

Run the shared-file check for `licences/THIRD_PARTY_NOTICES.md`, then confirm the anchors:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path licences/THIRD_PARTY_NOTICES.md -Pattern '^## Synth Studio Retro Speech','^## Browser Linux \(unkernel\)'
```
Expected: plan 1's two Retro Speech headings, then `## Browser Linux (unkernel)`.

Insert this text directly before the line `## Browser Linux (unkernel)` (one blank line before that heading):

````markdown
## Synth Studio Retro Speech — text data (CMUdict, Epitran, NRL rules)

**CMU Pronouncing Dictionary.** `ui/js/vendor/speech/cmudict.bin` is the CMU Pronouncing Dictionary
(https://github.com/cmusphinx/cmudict at commit 74790861f652b15e4ac49015a90074ad62a27690, file
`cmudict.dict`), repacked by `scripts/build-speech-content.mjs` into AuraGo's CMUD v1 format with the
first pronunciation of each headword only. Its licence (BSD-2-Clause style), verbatim:

```
Copyright (C) 1993-2015 Carnegie Mellon University. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
   The contents of this file are deemed to be source code.

2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in
   the documentation and/or other materials provided with the
   distribution.

This work was supported in part by funding from the Defense Advanced
Research Projects Agency, the Office of Naval Research and the National
Science Foundation of the United States of America, and by member
companies of the Carnegie Mellon Sphinx Speech Consortium. We acknowledge
the contributions of many volunteers to the expansion and improvement of
this dictionary.

THIS SOFTWARE IS PROVIDED BY CARNEGIE MELLON UNIVERSITY ``AS IS'' AND
ANY EXPRESSED OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL CARNEGIE MELLON UNIVERSITY
NOR ITS EMPLOYEES BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

**Epitran German rules.** `ui/js/vendor/speech/de-rules.json` is compiled from Epitran's `deu-Latn`
map and rule files (https://github.com/dmort27/epitran at commit
d917be7eebbc40a113a55c927103650a8e3f2e2d), with AuraGo's patches P1-P11 and the unstressed-prefix
split listed in `tools/speech-content/de-patches.json`. The rule engine in
`ui/js/desktop/apps/synth-studio-speech-lexicon.js` follows Epitran's `rules.py` and `simple.py` at
that commit. Its licence (MIT), verbatim:

```
The MIT License (MIT)

Copyright (c) 2016 David Mortensen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

**NRL letter-to-sound rules.** The English fallback in `synth-studio-speech-lexicon.js` uses the rules
of NRL Report 7948 (Elovitz, Johnson, McHugh and Shore, Naval Research Laboratory, 1976), ported to
JavaScript from John A. Wasser's 1985 C program (comp.sources.unix, March 1985,
https://www.tuhs.org/Usenet/comp.sources.unix/1985-March/004962.html); left-context first-character
check fixed. Wasser wrote: "The translation rules are from a government study and are probably in the
public domain. The rest of the code was written by me and is now in the public domain."

URLs, sizes and SHA-256 hashes are pinned in `tools/speech-content/sources.json`;
`ui/js/vendor/speech/NOTICE.txt` sections 3-5 repeat these notices.

````

The two licence blocks must match the files byte for byte (the test compares them with `NOTICE.txt`, which the build wrote from the pinned downloads). Keep the double spaces in the CMU text.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```
Expected: `p2Text: ok`, `synth-studio-speech: all checks passed`, `0`.

- [ ] **Step 5: GitNexus + commit**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- licences/THIRD_PARTY_NOTICES.md scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "docs(speech): third-party notice for the text data" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: the two paths (with `keep-hunk.mjs` where a file was dirty); detect-changes partial; `0`.

---

### Task 8: Combined review and final verification

**Files:**
- Test only: all files of Tasks 1–7. A fix found here is one extra commit of the fixed paths (`fix(speech): …`).

- [ ] **Step 1: Write the failing test**

No new test. The reader-agent reviews, against plan 0 section 4d and this plan:
- the exports of both UMD files equal the 4d lists exactly (no extra names);
- the licence header lines of the lexicon file (line 2 exact, plan 0 section 5);
- `de-patches.json` and `buildDeRules` follow `rules.py` (refs points 3–6);
- `NOTICE.txt` sections 3–5 and the THIRD_PARTY section;
- no backslash-u escapes, no URLs fetched at runtime, files under 800 lines.

The reader-agent reports findings; it does not edit.

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui/js/desktop/apps/synth-studio-speech-lexicon.js,ui/js/desktop/apps/synth-studio-speech-text.js,scripts/build-speech-content-text.mjs,tools/speech-content/de-patches.json -Pattern '[\x5c]u[0-9A-Fa-f]{4}'
```
Expected: no output (nothing to fail). Any hit is a finding.

- [ ] **Step 3: Implement**

The maker-agent fixes each finding the controller accepts, re-runs Step 4, and commits the fixed paths with the Task 1 command sequence and a `fix(speech): <summary>` message.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs --check; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; (Get-Content ui/js/desktop/apps/synth-studio-speech-text.js).Count; (Get-Content ui/js/desktop/apps/synth-studio-speech-lexicon.js).Count; (Get-Content scripts/build-speech-content-text.mjs).Count
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --short -- scripts/build-speech-content-text.mjs scripts/build-speech-content.mjs tools/speech-content ui/js/vendor/speech ui/js/desktop/apps/synth-studio-speech-lexicon.js ui/js/desktop/apps/synth-studio-speech-text.js
```
Expected: the npm run ends with `synth-studio-speech: all checks passed` and `0` (the speech part under 60 s); `--check` prints the `text: … ok (…)` line and `0`; the Go guard prints `ok` and `0`; all three line counts below 800; `git status` prints nothing for these paths.

- [ ] **Step 5: GitNexus + commit**

Only when Step 3 changed files:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- <the fixed paths>
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "fix(speech): <summary of the review fixes>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: only the fixed paths; detect-changes partial; `0`.

---

## Execution notes (2026-12-16)

- **Status.** Tasks 1 to 7 are executed. Commits: 4d8012c7f (Task 1), 9b5e9894a (Task 2), affe25926 (Task 3), f53f40fb3 (Task 4), 55bfb70ed (Task 5), 5a6428ce6 (Task 6), 33c1a8a5d (Task 7). Corrections: c5c10e0e5 and 3596c80b6 (German rules and word list), 490a6764d (parser, lyric capitals, chs), and a last commit with the review fixes.
- **Code is the reference.** The code blocks and pinned phones in the tasks show the plan before execution. Where they differ, the committed files are the reference: `scripts/build-speech-content-text.mjs`, `tools/speech-content/de-patches.json`, `ui/js/desktop/apps/synth-studio-speech-lexicon.js`, `ui/js/desktop/apps/synth-studio-speech-text.js`.
- **German engine, as built.**
  - Patches run P1 to P21. P5a differs (`s -> ß / X _`, then `X -> k / _ (ß)`). P12a to P21 are new: final z, schwa and unstressed -er, ch/tsch/ck/tz/gn, dsch, syllabic nd.
  - Suffix split after the prefix split: -heit, -keit, -schaft, -lich, -ling, -nis, -sam, -bar, -los, -tum, -lein, -chen, -tion, -ität, -ier, with fixed phones (`SUFFIXES`).
  - Stressed endings: -tion, -ität and -ier take the primary stress; long vowels before them get 0.
  - Prefix split only before a possible onset (`ONSET`); exceptions in `NO_PREFIX`.
  - Word list `words` (de-patches.json): 105 entries (limit 110), looked up first; their `ipa` is empty.
  - `addStress(phones, prefixLen, tailLen)`: the third argument counts the suffix nuclei, which take the primary stress only when marked '!'.
  - The "no suffix list" note under Notes for the controller no longer holds.
- **Parser, as built.**
  - German words in capitals are spoken. Only vowelless words and the abbreviations in `DE_LETTER_WORDS` are spelled.
  - English `A` before a word on the same line is the article, not a spelled letter.
  - A line break sets the mark ',' on the syllable before it (unless that syllable has a mark). It also ends `_` joins and `-` breaks.
  - A final r after ER or RX does not count as a consonant at a `-` break.
- **For plans 3 to 5.**
  - The exports and shapes of plan 0 4d are unchanged. The one addition is the optional third argument of `addStress`.
  - The onset of a collapsed syllable (from `_` or a multi-vowel `-` segment) may hold vowel symbols without digits. Speak them at native length.
  - Melisma entries are `{ unit, melisma: true }` with no `mark` property (checked in `parse`).
  - `parse` needs `SynthStudioSpeechLexicon` loaded first; English words call `nrlWord` and throw otherwise.
- **Versions.** The lexicon `VERSION` stays 1 until the first release. After that, every change of the output needs a bump, because the clip cache key depends on it.
- **Known limits.**
  - English words in a German text follow German rules.
  - A `-` inside a German compound is not a word seam: "Winter-sturm" keeps `S T`.
  - Inline phonemes fix single words.

## Self-review

**Spec and plan 0 coverage**
- Spec 4.1 (internal phone set), plan 0 4d `PHONES`/`VOWELS`/`isPhone`, RX convention → Task 5 (`p2Phones`, RX cases in `p2Syllables`), Task 6 (inline RX).
- Spec 4.2.1 and D9 (dictionary, gzip, ≤ 1 MiB, sparse index, `DecompressionStream`) → Task 1 (packer), Task 2 (`cmudict.bin`, `--check` on the decompressed SHA-256), Task 3 (`CMUD`, `openDictionary`, `DICT_ID`).
- Spec 4.2.2 and D11 (NRL fallback, fixed left context) → Task 3 (`p2Nrl`), Task 7 (notice sentence).
- Spec 4.2.3 and 4.3 numbers → Task 5 (`enNumber`, `deNumber`), Task 6 (number units).
- Spec 4.2.4 (spelling) → Task 5 (letter tables), Task 6 (`spellWord`, QXZ, I, ABC, ZDF).
- Spec 4.3 and D10 (Epitran rules, IPA table, one primary stress, prefixes, RX0/RX) → Tasks 1, 2, 4; refs.md section 3 points 3–6 → `p2BuildUnits` and `p2EpitranSemantics`; verify-only pins → Task 2.
- Spec 4.4 (tokens, `-`, `_`, `~`, `[ ]`, marks, maximal onset, unknown characters, errors, empty text) → Tasks 5 and 6.
- Spec 11.1 (`cmudict.bin`, `de-rules.json`, `NOTICE.txt`) and plan 0 4m (sources groups, modes, NOTICE sections 3–5) → Task 2.
- Spec 12.2 and plan 0 4m (THIRD_PARTY text-data section) → Task 7.
- Spec 14 ("dictionary fails to load" → NRL) → Task 6 (`dict: null` case).
- Spec 15 text tests and plan 0 `p2Text` list → Tasks 1–7.

**Placeholder scan:** done. Every code step shows complete code. Task 2 Step 3b is written against plan 1's real `build-speech-content.mjs` code (exports, `GROUPS`, `main()` loop, `check`/`pin`/`build` signatures); Step 3a stops if plan 1 differs.

**Name consistency:** export names match plan 0 4d (`VERSION`, `CMUD.decode/index`, `openDictionary`, `DICT_ID`, `nrlWord`, `NRL_RULE_COUNT`, `createGerman`, `IPA_TABLE`, `ipaToPhones`, `unstressedPrefix`, `addStress`; `VERSION`, `PHONES`, `VOWELS`, `isPhone`, `ONSETS_EN`, `ONSETS_DE_EXTRA`, `makeOnsets`, `syllabify`, `enNumber`, `deNumber`, `isEnYear`, `isDeYear`, `LETTERS_EN`, `LETTERS_DE`, `tokenize`, `parse`). Globals `SynthStudioSpeechLexicon`, `SynthStudioSpeechText`; `USER_AGENT = 'AuraGo-build-speech-content'`; cache env `AURAGO_SPEECH_CACHE`; test section `p2Text`; NOTICE headings as in plan 0 4m.

## Notes for the controller

**Deviations and decisions**
- **New helper module (new in plan 2):** `scripts/build-speech-content-text.mjs` holds all text-group code. It imports plan 1's exported helpers (`ROOT`, `VENDOR`, `CACHE`, `sha256`, `fail`, `readSources`, `fetchVerified`, `writeAtomic`) instead of re-implementing downloads, and registers the `cmudict`, `epitran` and `nrl` groups in plan 1's `GROUPS`, each with `build(group)`, `check(group, problems)` and `pin(group)`. Plan 1's `main()` gains one line, a dynamic `await import('./build-speech-content-text.mjs')` before it reads `GROUPS`. A static import would be a cycle that runs the text module before plan 1's constants exist. Plan 1's `writeSources` writes `sources.json` in every mode, so plan 2 has no `sources.json` writer of its own.
- **Plan 1 contract fixed:** Task 2 Step 3a checks that plan 1 exports what plan 2 imports and stops otherwise. Plan 1's `--check` compares only the NOTICE heading, so sections 3-5 do not clash with it.
- **NOTICE splice sits in the epitran build.** Sections 3-5 cover all three groups, so `buildEpitran` reads the other groups with plan 1's `readSources()` (merged with the group it was given) and fetches the cmudict licence from the cache. `GROUPS` order (`roms`, `cmudict`, `epitran`, `nrl`) makes that licence already cached.
- **Cache:** text files live under plan 1's `CACHE/text/<group>/`, not in plan 1's `dl/` folder, which keys files by base name (the Epitran files share base names, for example `deu-Latn.txt`).
- **`de-rules.json` and the clip key (F2.I2):** plan 4's clip key carries `Lexicon.VERSION` but no German-rules hash. Any change to the `de-rules.json` output (new patch, new Epitran pin, compiler change) must bump `VERSION` in `synth-studio-speech-lexicon.js` in the same commit. A comment at the constant says so.
- **`de-rules.json` re-pinned:** the build will not reproduce the probe hash `f58c9c25…`. The shipped form stores the rules NFC (plan 0 4d), wraps `a` in `(?<a>…)` as `rules.py` does, fixes the stale "P1-P7" source text and writes one entry per line. No `a` field in deu-Latn contains `|`, so the wrapping changes no output; the 30-word list must give the probe's phones. Task 2 runs `--pin`; the new `outSha256` is recorded in the Task 2 commit.
- **`--check` and the verify-only pins:** `--check` stays offline (plan 0 4m). The default build downloads and checks `rules.py`, `simple.py`, `stripdiacritics.py` and the NRL page. `--check` re-checks them only when they are in the cache. It also re-derives `de-rules.json` from the cached Epitran files when they are present. refs.md says "checked by `--check`"; plan 0's "offline" wins.
- **`epitran.verify` has three entries** (`rules.py`, `simple.py`, `stripdiacritics.py`) with the values from refs.md section 3, written directly; plan 0 4m listed two and expected `--pin` to fill them.
- **`--pin` for text** only re-pins `epitran.outSha256` (`pinEpitran`; the `cmudict` and `nrl` pin functions do nothing). The cmudict payload pins stay fixed (a drift there is a failure, not a re-pin). Plan 1 writes `sources.json` after the pin calls, so group order in the file no longer matters.
- **German loanword stress (probe-text.md section 7 item 3): no suffix list.** (superseded 2026-12-16, see Execution notes) Words like Musik, Maschine and Computer keep first-syllable stress; users fix single words with inline phonemes (spec 4.3 "Inline phonemes fix single words"). A suffix list is not in the spec and would add guesswork.
- **`addStress(phones, prefixLen)`** follows plan 0's signature; `prefixLen` is the number of unstressed prefix syllables (0 or 1), not a character count.
- **`unit: -1` (new in plan 2)** marks the fallback syllable `AA1` of a text without any syllable. `units` is empty only for an empty text. An all-error text keeps its error units, plus the fallback syllable with `unit: -1`. The spec says "one unit [AA1]"; plan 0 4d only fixes `syllables`, and a synthetic unit would have no text offsets for plan 5's strip.
- **Collapsed syllables (for plan 3):** `_` joins and `-` segments with several vowels give one syllable whose `onset` may hold vowel symbols without digits (the held nucleus is the last vowel). Plan 3's `map(chip, syllable)` must accept vowels in the onset and speak them at native length.
- **`-` override:** consonants at each break are placed by the letters of the segments (trailing consonant letters stay left, at least one consonant goes right when the next segment starts with a consonant). With fewer automatic syllables than segments the breaks are ignored.
- **Vowelless words** (`hmm`, `shh`) keep their phones in `units[i].phones` but produce no syllables and no error.
- **German numbers** are spoken as separate morphemes (neunzehn | hundert | vier | und | achtzig), each with its own primary stress. "One primary stress per word" is tested on the 30-word list.
- **No digit grouping:** `1,984` is three tokens (number, mark, number), as the probe left it to the tokenizer.
- **`text.js` resolves the lexicon lazily** through `root.SynthStudioSpeechLexicon` (needed only for `nrlWord`). Plan 4's loader order (abi, lexicon, text) satisfies this; Node tests set the global.
- **`VOWELS` and `PHONES` are frozen arrays**, not Sets.
- **`joined unit` write-back (for plan 5):** a `_`-joined unit's `text`, `start` and `end` span all joined parts, including the `_`.

**Facts not verified at plan time**
- The prototype checks use full SHA-256 values (from the review inputs) and stop on a mismatch. Only the six files this plan adapts are checked.
- The gzip size of `cmudict.bin` (about 663,660 bytes with Node's zlib) depends on the zlib version; only the decompressed payload is pinned.
- The tuhs.org page must still serve the pinned 39,798 bytes; if it changed, the build stops on the provenance pin and the controller must decide.
- The CMUD header P = 235 was computed from the symbol table (45 vowel symbols of 3 characters, 24 consonants with 32 characters, 68 spaces) and is checked against the built file in Task 3.

**Cross-plan information**
- Plan 3: see "Collapsed syllables" above; syllable nuclei never carry digits; a glide `RX` appears only at the start of a coda.
- Plan 4: `createGerman` accepts the `de-rules.json` text or object; `openDictionary(gzBytes)` uses `DecompressionStream` by default; `DICT_ID` is `cmud1-48cb718a`; `parse` needs `SynthStudioSpeechLexicon` loaded first.
- Plan 3 adds `NOTICE.txt` section 6; `spliceNotice` keeps a section starting with `6. ` and inserts sections 3–5 before it.
