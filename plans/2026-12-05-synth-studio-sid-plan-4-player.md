# Synth Studio SID Studio — Plan 4: Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the SID Studio Player view. It plays PSID/RSID/MUS/STR/PRG/P00 files through `sidplay.wasm` and shows the tune info, subtunes, settings, voice mutes, song lengths and STIL text. Beside it are an HVSC folder browser and the Classics, Demos and Recent lists. It also has WAV export, Open in Editor for the shipped demos, and a browser-test extension.

**Architecture:** The Player is two bundle parts. `synth-studio-sid-library.js` (`SynthStudioSidLibrary`, new in plan 4) holds the side lists and every lookup for a loaded tune: the shipped HVSC entry, a shipped demo, and the user's `Songlengths.md5` and `STIL.txt`. `synth-studio-sid-player.js` (`SynthStudioSidPlayer`) replaces the plan 2b placeholder. It drives the panel's `'player'` LiveEngine, validates every file in the render Worker before the live load (spec 11), and renders the deck, info and settings. Both talk to the rest of SID Studio only through plan 0's ViewContext, host and files contracts.

**Tech Stack:** Vanilla JS (UMD modules, no framework), libsidplayfp 3.1.2 + libresidfp 1.3.0 in `sidplay.wasm` (plan 1), AudioWorklet/Worker runtime (plan 2a), Node test runner `scripts/test-synth-studio-sid.mjs`, Go + rod browser test.

**Binding inputs:** plan 0 (`plans/2026-12-05-synth-studio-sid-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

| Path | Action | Responsibility |
|---|---|---|
| `ui/js/desktop/apps/synth-studio-sid-library.js` | Replace the 2b placeholder (Task 1) | `SynthStudioSidLibrary`: Classics/Demos/Folder/Recent lists, HVSC folder browser, header-on-demand search, Songlengths/STIL loading, `resolve()` lookups, MUS/STR pairing |
| `ui/js/desktop/apps/synth-studio-sid-player.js` | Replace the 2b placeholder (Task 2) | `SynthStudioSidPlayer`: transport, subtunes, settings, mutes, info, STIL, C64 note, WAV export, Open in Editor, prefs, SHA-256 |
| `scripts/test-synth-studio-sid.mjs` | Modify (Tasks 1-5, shared file) | Node section `p4Player` |
| `ui/js/desktop/apps/synth-studio-sid-files.js` | Modify only if Task 1's contract check fails | `list()` reads the real `type` field; `pickFolder()` result shape |
| `scripts/build-ui-bundles.js` | Not edited | Plan 2b already lists the library part before the player part (controller decision) |
| `ui/js/desktop/bundles/synth-studio-sid.bundle.js` | Regenerate (Task 3, shared file) | 9 parts |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Modify (Task 4, shared files) | 67 `synthStudio.sd_pl_*` keys |
| `ui/css/desktop-app-synth-studio-sid.css` | Modify (Task 5, shared file) | Section `/* ---- plan 4: player ---- */` |
| `ui/desktop_synth_studio_browser_test.go` | Modify (Task 6, shared file) | Plan 4 block before `// ---- SID end ----` |

Line ranges: the files from plans 1, 2a and 2b do not exist when this plan is written (checked 2026-12-05: `ui/js/desktop/apps/synth-studio-sid*` has no matches). Every edit to them is anchored on a literal line, and each task gives a `Select-String` check for that anchor. `scripts/build-ui-bundles.js` currently holds the tracker entry at lines 151-166. Plan 2b inserts the SID entry right after it.

Execution order inside this plan: Task 1 → 2 → 3 → 4 → 5 → 6. Plan 4 runs alongside plan 3 (plan 0 section 1). Plan 4 never touches `synth-studio-sid-regs.js`, `synth-studio-sid-instruments.js` or `synth-studio-sid-editor.js`.

---

### Task 1: Player library module

**Files:**
- Replace: `ui/js/desktop/apps/synth-studio-sid-library.js` (the 3-line plan 2b placeholder; write the whole file)
- Modify: `scripts/test-synth-studio-sid.mjs`: replace a plan 1 stub `async function p4Player()` if there is one, otherwise insert above `async function main() {` (shared file)
- Modify, only if Step 4 shows the contract failure: `ui/js/desktop/apps/synth-studio-sid-files.js` (functions `list` and `pickFolder` inside `create`)
- Test: `scripts/test-synth-studio-sid.mjs` (section `p4Player`: `p4LibraryHelpers`, `p4FilesContract`, `p4EngineMd5`)

- [ ] **Step 1: Write the failing test**

Check that the shared file is clean and see whether plan 1 left a stub:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE; Select-String -Path scripts\test-synth-studio-sid.mjs -Pattern 'p4Player|async function main\(\)|all checks passed'
```

Expected: `0`, then the `async function main() {` line and the `console.log('synth-studio-sid: all checks passed');` line. There may also be a `p4Player` stub line and an `await p4Player();` line. If the first value is not `0`, another agent has the file open: wait until it is clean, and do not edit it before then.

Insert this block:
- If `async function p4Player()` already exists (a stub from plan 1), replace that whole function with the block. `main()` already calls it.
- Otherwise insert the block directly above `async function main() {`. Then add `await p4Player();` directly above the `console.log('synth-studio-sid: all checks passed');` line, with the same indentation as that line.

ESM hoists `import` declarations, so the three imports may sit in the middle of the file. Their local names do not clash with plan 1's imports.

```js
// ---- plan 4: player ----
import p4Assert from 'node:assert/strict';
import * as p4Fs from 'node:fs';
import * as p4Crypto from 'node:crypto';

// UMD files are loaded as CommonJS function bodies (plan 0 b: never require()).
function p4Load(file) {
    const mod = { exports: {} };
    new Function('module', 'exports', p4Fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
}

// PSID v2, 0x7C-byte header (big-endian), load address in the first two data bytes ($1000).
// init $1000: LDA #$0F, STA $D418, RTS; play $1006: RTS.
function p4Psid(title, songs) {
    const head = new Uint8Array(0x7c);
    const dv = new DataView(head.buffer);
    head.set([0x50, 0x53, 0x49, 0x44]);
    dv.setUint16(4, 2);
    dv.setUint16(6, 0x7c);
    dv.setUint16(8, 0);
    dv.setUint16(10, 0x1000);
    dv.setUint16(12, 0x1006);
    dv.setUint16(14, songs);
    dv.setUint16(16, 1);
    dv.setUint32(18, 0);
    for (let i = 0; i < title.length; i++) head[0x16 + i] = title.charCodeAt(i);
    for (let i = 0; i < 4; i++) head[0x36 + i] = 'AURA'.charCodeAt(i);
    dv.setUint16(0x76, 0x0014);
    const data = [0x00, 0x10, 0xa9, 0x0f, 0x8d, 0x18, 0xd4, 0x60, 0x60];
    const out = new Uint8Array(head.length + data.length);
    out.set(head);
    out.set(data, head.length);
    return out;
}

async function p4LibraryHelpers() {
    const L = p4Load('ui/js/desktop/apps/synth-studio-sid-library.js');
    const H = L.helpers;
    const db = [
        '[Database]',
        '; /MUSICIANS/H/Hubbard_Rob/Commando.sid',
        '0123456789abcdef0123456789abcdef=3:31',
        '; /MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid',
        'FEDCBA9876543210FEDCBA9876543210=5:58 0:12.500',
        'stray=1:00',
        '; not a path',
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=0:10'
    ].join('\r\n');
    const idx = H.parseSonglengthIndex(db);
    p4Assert.deepEqual(idx.paths, ['/MUSICIANS/H/Hubbard_Rob/Commando.sid', '/MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid']);
    p4Assert.equal(idx.pathByMd5.get('fedcba9876543210fedcba9876543210'), '/MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid');
    p4Assert.equal(idx.pathByMd5.has('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), false, 'a comment that is not a path names nothing');

    p4Assert.deepEqual(H.searchPaths(idx.paths, 'ocean loader', 10), { items: ['/MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid'], total: 1 });
    p4Assert.deepEqual(H.searchPaths(idx.paths, 'musicians', 1), { items: ['/MUSICIANS/H/Hubbard_Rob/Commando.sid'], total: 2 });
    p4Assert.deepEqual(H.searchPaths(idx.paths, '   ', 10), { items: [], total: 0 });
    p4Assert.equal(H.matchText('Ocean_Loader_2 Martin Galway', 'galway loader'), true);
    p4Assert.equal(H.matchText('Commando', 'galway'), false);

    p4Assert.equal(H.hvscRootOf('Music/C64Music', []), 'Music/C64Music');
    p4Assert.equal(H.hvscRootOf('Music/HVSC', [{ name: 'c64music', path: 'Music/HVSC/c64music', isDir: true }]), 'Music/HVSC/c64music');
    p4Assert.equal(H.hvscRootOf('Music/HVSC', [{ name: 'C64Music', path: 'Music/HVSC/C64Music', isDir: false }]), null);
    p4Assert.equal(H.hvscPathOf('Music/HVSC/C64Music', 'Music/HVSC/C64Music/MUSICIANS/H/Hubbard_Rob/Commando.sid'), '/MUSICIANS/H/Hubbard_Rob/Commando.sid');
    p4Assert.equal(H.hvscPathOf('Music/HVSC/C64Music', 'Music/Other/x.sid'), null);
    p4Assert.equal(H.hvscPathOf(null, 'Music/x.sid'), null);

    const f = (name) => ({ name, bytes: new Uint8Array([1]) });
    const exts = ['sid', 'psid', 'rsid', 'mus', 'str', 'prg', 'p00'];
    let p = H.pairMusStr([f('Tune.STR'), f('other.str'), f('tune.mus')], exts);
    p4Assert.deepEqual([p.main.name, p.companion.name], ['tune.mus', 'Tune.STR']);
    p = H.pairMusStr([f('a.mus'), f('b.str')], exts);
    p4Assert.deepEqual([p.main.name, p.companion.name], ['a.mus', 'b.str']);
    p = H.pairMusStr([f('readme.txt'), f('x.prg')], exts);
    p4Assert.deepEqual([p.main.name, p.companion], ['x.prg', null]);
    p4Assert.deepEqual(H.pairMusStr([], exts), { main: null, companion: null });
    p4Assert.equal(H.isPlayable('A.SID', exts), true);
    p4Assert.equal(H.isPlayable('song.sng', exts), false);
    p4Assert.equal(H.extOf('dir.v2/tune'), '');

    const stil = H.lowerKeys(new Map([
        ['/MUSICIANS/H/Hubbard_Rob/', 'Rob Hubbard directory'],
        ['/MUSICIANS/H/Hubbard_Rob/Commando.sid', 'COMMENT: Arcade conversion']
    ]));
    p4Assert.equal(H.stilText(stil, '/musicians/h/hubbard_rob/Commando.sid'), 'COMMENT: Arcade conversion\n\nRob Hubbard directory');
    p4Assert.equal(H.stilText(stil, '/MUSICIANS/H/Hubbard_Rob/Other.sid'), 'Rob Hubbard directory');
    p4Assert.equal(H.stilText(stil, '/GAMES/x.sid'), null);
    p4Assert.equal(H.stilText(null, '/GAMES/x.sid'), null);

    // Lookup order: shipped HVSC entry > shipped demo > user Songlengths.md5 > nothing.
    const shipped = { path: '/MUSICIANS/H/Hubbard_Rob/Commando.sid', md5: 'AB'.repeat(16), lengths: [211000], stil: 'shipped STIL', startSubtune: 0 };
    const demo = { id: 'jingle', sid: 'jingle.sid', sng: 'jingle.sng', subtune: 0, lengthMs: 12000, sha256Sid: 'CD'.repeat(32) };
    const tables = H.indexTables({ tunes: [shipped] }, [demo]);
    tables.songDb = new Map([['ab'.repeat(16), [1000]], ['ef'.repeat(16), [5000, 6000]]]);
    tables.pathByMd5 = new Map([['ef'.repeat(16), '/MUSICIANS/H/Hubbard_Rob/Commando.sid']]);
    tables.stil = stil;
    let r = H.resolveTune(tables, { md5: 'ab'.repeat(16), sha256: 'cd'.repeat(32) });
    p4Assert.deepEqual([r.source, r.lengths, r.stil, r.hvscPath, r.demo && r.demo.id], ['shipped', [211000], 'shipped STIL', '/MUSICIANS/H/Hubbard_Rob/Commando.sid', 'jingle']);
    r = H.resolveTune(tables, { md5: '00'.repeat(16), sha256: 'cd'.repeat(32) });
    p4Assert.deepEqual([r.source, r.lengths[0], r.demo.id], ['demo', 12000, 'jingle']);
    r = H.resolveTune(tables, { md5: 'ef'.repeat(16), sha256: '11'.repeat(32) });
    p4Assert.deepEqual([r.source, r.lengths, r.hvscPath, r.stil, r.demo], ['hvsc', [5000, 6000], '/MUSICIANS/H/Hubbard_Rob/Commando.sid', 'COMMENT: Arcade conversion\n\nRob Hubbard directory', null]);
    r = H.resolveTune(tables, { md5: '22'.repeat(16), sha256: '', hvscPath: '/MUSICIANS/H/Hubbard_Rob/New.sid' });
    p4Assert.deepEqual([r.source, r.lengths, r.stil], ['none', [], 'Rob Hubbard directory']);
    r = H.resolveTune(tables, { md5: 'ef'.repeat(16), shipped });
    p4Assert.equal(r.source, 'shipped', 'an explicit shipped entry (Classics list) wins over the user database');
    r = H.resolveTune(H.indexTables(null, []), { md5: 'ab'.repeat(16), sha256: 'cd'.repeat(32) });
    p4Assert.deepEqual([r.source, r.lengths, r.stil, r.demo], ['none', [], null, null], 'before plan 5 nothing is shipped');
}

// The 2a files module must read the real desktop listing ({files:[{name, path, type:'directory'|'file'}]},
// internal/desktop/types.go FileEntry) and the folder dialog result (file-dialog-runtime.js 426-430).
async function p4FilesContract() {
    const saved = globalThis.SynthStudioTrackerFiles;
    globalThis.SynthStudioTrackerFiles = { create: () => ({ pickOpen: async () => [], pickSave: async () => null, read: async () => new Uint8Array(0), write: async () => ({}), upload: async () => [], download: () => {} }) };
    try {
        const Files = p4Load('ui/js/desktop/apps/synth-studio-sid-files.js');
        const calls = [];
        let dialog = { canceled: false, path: 'Music/HVSC', folder: { path: 'Music/HVSC', name: 'HVSC' } };
        const ctx = {
            api: async (url) => {
                calls.push(url);
                return { files: [
                    { name: 'C64Music', path: 'Music/HVSC/C64Music', type: 'directory', size: 0 },
                    { name: 'Commando.sid', path: 'Music/HVSC/Commando.sid', type: 'file', size: 4400 }
                ] };
            },
            openFileDialog: async (o) => { calls.push(o); return dialog; }
        };
        const files = Files.create({ ctx, signal: new AbortController().signal });
        const list = await files.list('Music/HVSC');
        p4Assert.equal(calls[0], '/api/desktop/files?path=' + encodeURIComponent('Music/HVSC'));
        p4Assert.deepEqual(list.map((e) => [e.name, e.path, e.isDir]), [['C64Music', 'Music/HVSC/C64Music', true], ['Commando.sid', 'Music/HVSC/Commando.sid', false]]);
        p4Assert.equal(await files.pickFolder({ title: 'x' }), 'Music/HVSC');
        p4Assert.equal(calls[1].mode, 'select-folder');
        p4Assert.ok(!calls[1].multiple, 'a folder pick must not set multiple (file-dialog-runtime.js 184-188 turns it into open-files)');
        dialog = { canceled: true };
        p4Assert.equal(await files.pickFolder({}), null);
    } finally {
        if (saved === undefined) delete globalThis.SynthStudioTrackerFiles;
        else globalThis.SynthStudioTrackerFiles = saved;
    }
}

// SD_STR_MD5 is libsidplayfp's full-file MD5 (PSID.cpp 423-440 createMD5New), the key of the HVSC
// Songlengths.md5 database (SidDatabase.cpp 155-217). The comment line above an entry names the HVSC path.
async function p4EngineMd5() {
    const Abi = p4Load('ui/js/desktop/apps/synth-studio-sid-abi.js');
    const Model = p4Load('ui/js/desktop/apps/synth-studio-sid-model.js');
    const L = p4Load('ui/js/desktop/apps/synth-studio-sid-library.js');
    const file = p4Psid('P4 md5', 2);
    const md5 = p4Crypto.createHash('md5').update(file).digest('hex');
    const eng = await Abi.instantiate(new Uint8Array(p4Fs.readFileSync('ui/js/vendor/sid/sidplay.wasm')));
    const h = eng.create(44100);
    let info;
    try {
        eng.load(h, file, { name: 'p4.sid' });
        info = Abi.readInfo(eng, h);
    } finally {
        eng.destroy(h);
    }
    p4Assert.equal(info.md5, md5, 'SD_STR_MD5 is the full-file MD5');
    p4Assert.deepEqual([info.title, info.author, info.subtunes, info.startSubtune], ['P4 md5', 'AURA', 2, 0]);
    const text = ['[Database]', '; /MUSICIANS/X/p4.sid', md5 + '=0:03 1:02'].join('\r\n') + '\r\n';
    const tables = L.helpers.indexTables(null, []);
    tables.songDb = Model.parseSonglengths(text);
    tables.pathByMd5 = L.helpers.parseSonglengthIndex(text).pathByMd5;
    const r = L.helpers.resolveTune(tables, { md5: info.md5, sha256: '' });
    p4Assert.deepEqual([r.source, r.lengths, r.hvscPath], ['hvsc', [3000, 62000], '/MUSICIANS/X/p4.sid']);
}

async function p4Player() {
    await p4LibraryHelpers();
    await p4FilesContract();
    await p4EngineMd5();
    // p4 checks end
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`

Expected: the earlier sections pass, then `Error: ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-sid-library.js'`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid-library.js` (about 440 lines):

```js
// SPDX-License-Identifier: MIT
// SID Studio Player library (plan 4). The Classics, Demos, Folder and Recent lists beside the Player,
// the HVSC folder browser over the user's desktop files, and the lookups for a loaded tune: the shipped
// HVSC entry (hvsc/index.json, plan 5), a shipped demo (sid-demos/demos.json, plan 5), and the user's own
// DOCUMENTS/Songlengths.md5 and STIL.txt. Loaded before synth-studio-sid-player.js in the SID bundle.
// Contract (new in plan 4): SynthStudioSidLibrary.create(viewCtx, container, {open, say, prefs, savePrefs, changed})
// -> {el, ready, render(), resolve(keys), extensions(), uploadAccept(), hvscPathFor(path), partnerFor(path),
//     openFolder(path, quiet), pickFolder(), recentChanged(), dispose()}.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidLibrary = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const LIST_LIMIT = 400;            // rows per folder listing or list tab
  const SEARCH_LIMIT = 200;          // rows per search result
  const HEADER_BATCH = 40;           // PSID headers read per folder view
  const HEADER_CACHE = 4000;
  const DOC_MAX = 32 * 1024 * 1024;  // Songlengths.md5 and STIL.txt
  const TUNE_MAX = 1048576;          // SD_IO_BYTES
  const SEARCH_DELAY_MS = 200;
  const FALLBACK_EXTENSIONS = ['sid', 'psid', 'rsid', 'mus', 'str', 'prg', 'p00'];
  const HEADER_EXTENSIONS = ['sid', 'psid', 'rsid'];
  const TABS = ['classics', 'demos', 'folder', 'recent'];
  const TAB_KEYS = { classics: 'sd_pl_classics', demos: 'sd_pl_demos', folder: 'sd_pl_folder_tab', recent: 'sd_pl_recent' };
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';

  const baseName = (p) => String(p || '').split('/').pop() || '';
  const dirName = (p) => String(p || '').split('/').slice(0, -1).join('/');
  const extOf = (name) => { const n = baseName(name).toLowerCase(); const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1) : ''; };
  const stemOf = (name) => { const n = baseName(name).toLowerCase(); const i = n.lastIndexOf('.'); return i > 0 ? n.slice(0, i) : n; };
  const isPlayable = (name, exts) => (Array.isArray(exts) && exts.length ? exts : FALLBACK_EXTENSIONS).includes(extOf(name));
  const normText = (s) => String(s || '').toLowerCase().replace(/_/g, ' ');
  const words = (query) => normText(query).split(/\s+/).filter(Boolean);

  // ---- pure helpers (Node-tested: scripts/test-synth-studio-sid.mjs, p4LibraryHelpers) ----------------

  // Songlengths.md5 names every tune in a comment line ("; /MUSICIANS/H/Hubbard_Rob/Commando.sid") directly
  // above its "<md5>=<lengths>" line. The Player uses it for the HVSC-wide search and to find the STIL entry
  // of a file that was opened from somewhere else.
  function parseSonglengthIndex(text) {
      const pathByMd5 = new Map();
      const paths = [];
      let pending = '';
      for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
          const line = raw.trim();
          if (!line) continue;
          if (line[0] === ';') {
              const p = line.slice(1).trim();
              pending = p[0] === '/' ? p : '';
              continue;
          }
          const m = /^([0-9a-fA-F]{32})=/.exec(line);
          if (m && pending) {
              pathByMd5.set(m[1].toLowerCase(), pending);
              paths.push(pending);
          }
          pending = '';
      }
      return { pathByMd5, paths };
  }

  // Every search word must occur; "_" counts as a space (HVSC file names use underscores).
  function matchText(text, query) {
      const list = words(query);
      if (!list.length) return true;
      const hay = normText(text);
      return list.every((w) => hay.includes(w));
  }

  function searchPaths(paths, query, limit) {
      const list = words(query);
      const max = limit > 0 ? limit : SEARCH_LIMIT;
      const items = [];
      let total = 0;
      if (!list.length) return { items, total };
      for (const p of paths || []) {
          const hay = normText(p);
          if (!list.every((w) => hay.includes(w))) continue;
          total++;
          if (items.length < max) items.push(p);
      }
      return { items, total };
  }

  // The HVSC root is the folder named C64Music, or its C64Music child folder (case-insensitive, spec 6).
  function hvscRootOf(folder, entries) {
      const f = String(folder || '').replace(/\/+$/, '');
      if (baseName(f).toLowerCase() === 'c64music') return f;
      const child = (entries || []).find((e) => e && e.isDir && String(e.name).toLowerCase() === 'c64music');
      return child ? String(child.path || (f ? f + '/' : '') + child.name) : null;
  }

  // Desktop path under the HVSC root -> HVSC path ("/MUSICIANS/..."), else null.
  function hvscPathOf(rootPath, path) {
      const r = String(rootPath || '').replace(/\/+$/, '');
      const p = String(path || '');
      if (!r || p.length <= r.length + 1) return null;
      if (p.slice(0, r.length + 1).toLowerCase() !== (r + '/').toLowerCase()) return null;
      return '/' + p.slice(r.length + 1);
  }

  // MUS+STR (Compute!'s Sidplayer stereo pairs) travel together: the glue stores the companion as
  // "<stem>.str" (plan 0 a). For anything else the first playable file wins.
  function pairMusStr(list, exts) {
      const files = (Array.isArray(list) ? list : []).filter((f) => f && f.name);
      if (!files.length) return { main: null, companion: null };
      const mus = files.find((f) => extOf(f.name) === 'mus');
      if (mus) {
          const strs = files.filter((f) => extOf(f.name) === 'str');
          const str = strs.find((f) => stemOf(f.name) === stemOf(mus.name)) || strs[0] || null;
          return { main: mus, companion: str };
      }
      return { main: files.find((f) => isPlayable(f.name, exts)) || files[0], companion: null };
  }

  function lowerKeys(map) {
      const out = new Map();
      if (map && typeof map.forEach === 'function') map.forEach((value, key) => out.set(String(key).toLowerCase(), value));
      return out;
  }

  // STIL text for an HVSC path: the file entry, then the comment of its directory (keys end in "/").
  function stilText(map, hvscPath) {
      if (!map || !hvscPath) return null;
      const p = String(hvscPath).toLowerCase();
      const file = map.get(p) || null;
      const dirKey = p.slice(0, p.lastIndexOf('/') + 1);
      const dir = dirKey ? map.get(dirKey) || null : null;
      const parts = [file, dir].filter((s) => s && String(s).trim());
      return parts.length ? parts.join('\n\n') : null;
  }

  function indexTables(index, demos) {
      const shippedByMd5 = new Map();
      for (const t of index && Array.isArray(index.tunes) ? index.tunes : []) {
          if (t && t.md5) shippedByMd5.set(String(t.md5).toLowerCase(), t);
      }
      const demosBySha = new Map();
      for (const d of Array.isArray(demos) ? demos : []) {
          if (d && d.sha256Sid) demosBySha.set(String(d.sha256Sid).toLowerCase(), d);
      }
      return { shippedByMd5, demosBySha };
  }

  // Where a loaded tune's lengths and STIL text come from, in this order: the shipped HVSC entry, a shipped
  // demo, the user's Songlengths.md5, nothing (the Player then uses its seconds field, spec 6).
  function resolveTune(tables, keys) {
      const t = tables || {};
      const k = keys || {};
      const md5 = k.md5 ? String(k.md5).toLowerCase() : '';
      const sha = k.sha256 ? String(k.sha256).toLowerCase() : '';
      const out = { lengths: [], source: 'none', stil: null, hvscPath: k.hvscPath || null, demo: null };
      const shipped = k.shipped || (md5 && t.shippedByMd5 ? t.shippedByMd5.get(md5) || null : null);
      const demo = sha && t.demosBySha ? t.demosBySha.get(sha) || null : null;
      if (shipped) {
          out.lengths = Array.isArray(shipped.lengths) ? shipped.lengths.slice() : [];
          out.source = 'shipped';
          out.hvscPath = shipped.path || out.hvscPath;
          out.stil = shipped.stil || null;
      } else if (demo) {
          out.lengths = [];
          out.lengths[demo.subtune | 0] = demo.lengthMs | 0;
          out.source = 'demo';
      } else if (md5 && t.songDb && t.songDb.has(md5)) {
          out.lengths = t.songDb.get(md5).slice();
          out.source = 'hvsc';
      }
      out.demo = demo;
      if (!out.hvscPath && md5 && t.pathByMd5) out.hvscPath = t.pathByMd5.get(md5) || null;
      if (!out.stil) out.stil = stilText(t.stil, out.hvscPath);
      return out;
  }

  // ---- the lists ---------------------------------------------------------------------------------------

  function create(viewCtx, container, hooks) {
      const v = viewCtx;
      const tr = v.tr;
      const esc = v.esc;
      const fmt = (key, vars) => (typeof v.fmt === 'function' ? v.fmt(key, vars) : tr(key, vars));
      const h = hooks || {};
      const host = v.host;
      const files = v.files;
      const Model = () => v.model || root.SynthStudioSidModel;
      const prefs = h.prefs || {};
      const say = (text, tone) => { if (typeof h.say === 'function') h.say(text, tone); };
      const persist = () => { if (typeof h.savePrefs === 'function') h.savePrefs(); };
      const changed = () => { if (typeof h.changed === 'function') h.changed(); };
      const life = new AbortController();
      const headers = new Map();        // desktop path -> {title, author, released} | null (unreadable)
      let disposed = false;
      let tab = TABS.includes(prefs.tab) ? prefs.tab : 'classics';
      let index = null;
      let demos = [];
      let exts = FALLBACK_EXTENSIONS.slice();
      let songDb = null;
      let pathIndex = null;
      let stilMap = null;
      let tables = indexTables(null, []);
      let base = '';                    // the folder the user opened, or its C64Music child
      let hvscRoot = null;              // set when base is an HVSC C64Music folder
      let dir = '';                     // the folder shown
      let entries = [];
      let listToken = 0;
      let headerToken = 0;
      let docToken = 0;
      let restored = false;
      let query = '';
      let searchTimer = 0;

      const T = (key) => esc(tr(key));
      const on = (target, type, fn) => target.addEventListener(type, fn, { signal: life.signal });
      const el = document.createElement('section');
      el.className = 'ss-sd-pl-lib';
      el.setAttribute('aria-label', tr('sd_pl_lists'));
      el.innerHTML = '<div class="ss-sd-pl-tabs" role="tablist">'
          + TABS.map((id) => '<button type="button" role="tab" class="ss-sd-pl-tab" data-sd-pl-tab="' + id + '" aria-selected="false">' + T(TAB_KEYS[id]) + '</button>').join('')
          + '</div>'
          + '<input type="search" class="ss-sd-pl-search" data-sd-pl="search" placeholder="' + T('sd_pl_search') + '" aria-label="' + T('sd_pl_search') + '">'
          + '<nav class="ss-sd-pl-crumbs" data-sd-pl-crumbs hidden></nav>'
          + TABS.map((id) => '<div class="ss-sd-pl-list" role="tabpanel" data-sd-pl-list="' + id + '" hidden></div>').join('');
      container.appendChild(el);
      const listEl = (id) => el.querySelector('[data-sd-pl-list="' + id + '"]');
      const searchEl = el.querySelector('[data-sd-pl="search"]');
      const crumbsEl = el.querySelector('[data-sd-pl-crumbs]');

      // Names and header strings are untrusted: textContent only.
      function item(attrs, title, sub) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ss-sd-pl-item';
          for (const name of Object.keys(attrs)) b.setAttribute(name, attrs[name]);
          const t = document.createElement('b');
          t.textContent = title;
          b.appendChild(t);
          if (sub) {
              const s = document.createElement('small');
              s.textContent = sub;
              b.appendChild(s);
          }
          return b;
      }

      function emptyNote(text) {
          const p = document.createElement('p');
          p.className = 'ss-sd-pl-empty';
          p.textContent = text;
          return p;
      }

      function fileItem(path, name, fallbackSub) {
          const head = headers.get(path);
          if (head && head.title) return item({ 'data-sd-hvsc-item': path }, head.title, [head.author, name].filter(Boolean).join(DOT));
          return item({ 'data-sd-hvsc-item': path }, name, fallbackSub || '');
      }

      function refreshTables() {
          const t = indexTables(index, demos);
          t.songDb = songDb;
          t.pathByMd5 = pathIndex ? pathIndex.pathByMd5 : null;
          t.stil = stilMap;
          tables = t;
      }

      function resolve(keys) {
          const k = Object.assign({}, keys || {});
          if (!k.hvscPath && k.path) k.hvscPath = hvscPathOf(hvscRoot, k.path);
          return resolveTune(tables, k);
      }

      function renderClassics() {
          const box = listEl('classics');
          box.textContent = '';
          const tunes = index && Array.isArray(index.tunes) ? index.tunes : [];
          if (!tunes.length) { box.appendChild(emptyNote(tr('sd_pl_classics_empty'))); return; }
          const hits = tunes.filter((t) => matchText([t.title, t.author, t.released, t.path].join(' '), query));
          if (!hits.length) { box.appendChild(emptyNote(tr('sd_pl_no_match'))); return; }
          for (const t of hits.slice(0, LIST_LIMIT)) {
              box.appendChild(item({ 'data-sd-hvsc-item': String(t.path) }, t.title || baseName(t.path), [t.author, t.released].filter(Boolean).join(DOT)));
          }
      }

      function renderDemos() {
          const box = listEl('demos');
          box.textContent = '';
          if (!demos.length) { box.appendChild(emptyNote(tr('sd_pl_demos_empty'))); return; }
          const hits = demos.filter((d) => matchText([d.title, d.style, d.id].join(' '), query));
          if (!hits.length) { box.appendChild(emptyNote(tr('sd_pl_no_match'))); return; }
          for (const d of hits) {
              const length = d.lengthMs > 0 ? Model().formatMs(d.lengthMs) : '';
              box.appendChild(item({ 'data-sd-pl-demo': String(d.id) }, d.title || d.id, [d.style, length].filter(Boolean).join(DOT)));
          }
      }

      function renderRecent() {
          const box = listEl('recent');
          box.textContent = '';
          const list = files.recent.list();
          if (!list.length) { box.appendChild(emptyNote(tr('sd_pl_recent_empty'))); return; }
          let shown = 0;
          list.forEach((r, i) => {
              const name = r.name || baseName(r.path);
              if (!matchText(name + ' ' + r.path, query)) return;
              box.appendChild(item({ 'data-sd-pl-recent': String(i) }, name, dirName(r.path)));
              shown++;
          });
          if (!shown) box.appendChild(emptyNote(tr('sd_pl_no_match')));
          const clear = document.createElement('button');
          clear.type = 'button';
          clear.className = 'ss-sd-pl-clear';
          clear.setAttribute('data-sd-pl-recent-clear', '');
          clear.textContent = tr('sd_pl_recent_clear');
          box.appendChild(clear);
      }

      function renderCrumbs() {
          crumbsEl.textContent = '';
          const show = tab === 'folder' && !!base;
          crumbsEl.hidden = !show;
          if (!show) return;
          const add = (label, path) => {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'ss-sd-pl-crumb';
              b.setAttribute('data-sd-pl-crumb', path);
              b.textContent = label;
              crumbsEl.appendChild(b);
          };
          add(baseName(base) || base, base);
          let path = base;
          const rest = dir.length > base.length ? dir.slice(base.length + 1).split('/').filter(Boolean) : [];
          for (const part of rest) {
              path = path + '/' + part;
              add(part, path);
          }
      }

      function renderFolder() {
          const box = listEl('folder');
          box.textContent = '';
          renderCrumbs();
          if (!base) { box.appendChild(emptyNote(tr('sd_pl_folder_empty'))); return; }
          if (query) { renderFolderSearch(box); return; }
          if (dir && dir !== base) box.appendChild(item({ 'data-sd-pl-dir': dirName(dir) }, '..', tr('sd_pl_up')));
          const dirs = entries.filter((e) => e.isDir);
          const tunes = entries.filter((e) => !e.isDir && isPlayable(e.name, exts));
          const shownDirs = dirs.slice(0, LIST_LIMIT);
          const shownTunes = tunes.slice(0, LIST_LIMIT);
          for (const d of shownDirs) box.appendChild(item({ 'data-sd-pl-dir': d.path }, d.name + '/', ''));
          for (const f of shownTunes) box.appendChild(fileItem(f.path, f.name, ''));
          if (!dirs.length && !tunes.length) box.appendChild(emptyNote(tr('sd_pl_folder_none')));
          const hidden = dirs.length - shownDirs.length + tunes.length - shownTunes.length;
          if (hidden > 0) box.appendChild(emptyNote(fmt('sd_pl_more', { n: hidden })));
          readHeaders(shownTunes);
      }

      // Search in the Folder tab: the shown folder (name, title, author), every header read so far, and,
      // with an HVSC root and Songlengths.md5, all HVSC paths (spec 6).
      function renderFolderSearch(box) {
          const seen = new Set();
          const hits = [];
          const add = (path) => { if (!seen.has(path)) { seen.add(path); hits.push(path); } };
          for (const e of entries) {
              if (e.isDir || !isPlayable(e.name, exts)) continue;
              const head = headers.get(e.path);
              if (matchText(e.name + ' ' + (head ? head.title + ' ' + head.author : ''), query)) add(e.path);
          }
          headers.forEach((head, path) => {
              if (head && matchText(baseName(path) + ' ' + head.title + ' ' + head.author, query)) add(path);
          });
          let more = 0;
          if (hvscRoot && pathIndex && query.length >= 2) {
              const found = searchPaths(pathIndex.paths, query, SEARCH_LIMIT);
              for (const p of found.items) add(hvscRoot + p);
              more = found.total - found.items.length;
          }
          if (!hits.length) { box.appendChild(emptyNote(tr('sd_pl_no_match'))); return; }
          const shown = hits.slice(0, SEARCH_LIMIT);
          for (const path of shown) {
              const folder = dirName(path);
              box.appendChild(fileItem(path, baseName(path), folder.length > base.length ? folder.slice(base.length + 1) : ''));
          }
          more += hits.length - shown.length;
          if (more > 0) box.appendChild(emptyNote(fmt('sd_pl_more', { n: more })));
      }

      function render() {
          if (disposed) return;
          renderCrumbs();
          if (tab === 'classics') renderClassics();
          else if (tab === 'demos') renderDemos();
          else if (tab === 'folder') renderFolder();
          else renderRecent();
      }

      function setTab(id, save) {
          if (!TABS.includes(id) || disposed) return;
          tab = id;
          if (save !== false) { prefs.tab = id; persist(); }
          for (const b of el.querySelectorAll('[data-sd-pl-tab]')) {
              const sel = b.getAttribute('data-sd-pl-tab') === id;
              b.setAttribute('aria-selected', sel ? 'true' : 'false');
              b.classList.toggle('is-on', sel);
          }
          for (const name of TABS) listEl(name).hidden = name !== id;
          if (id === 'folder' && !base && prefs.folder && !restored) {
              restored = true;
              openFolder(prefs.folder, true);
          }
          render();
      }

      function clearSearch() {
          root.clearTimeout(searchTimer);
          query = '';
          searchEl.value = '';
      }

      function remember(path, head) {
          if (headers.size >= HEADER_CACHE) headers.delete(headers.keys().next().value);
          headers.set(path, head);
      }

      // Titles and authors come from the PSID headers, read on demand (spec 6), one file at a time.
      async function readHeaders(list) {
          const token = ++headerToken;
          const todo = list.filter((f) => HEADER_EXTENSIONS.includes(extOf(f.name)) && !headers.has(f.path)).slice(0, HEADER_BATCH);
          for (const f of todo) {
              if (disposed || token !== headerToken) return;
              let head = null;
              try {
                  const parsed = Model().parseSidHeader(await files.read(f.path, { maxBytes: TUNE_MAX }));
                  if (parsed) head = { title: String(parsed.title || ''), author: String(parsed.author || ''), released: String(parsed.released || '') };
              } catch (_err) {
                  head = null;
              }
              if (disposed || token !== headerToken) return;
              remember(f.path, head);
              if (tab !== 'folder' || query) continue;
              for (const b of listEl('folder').querySelectorAll('[data-sd-hvsc-item]')) {
                  if (b.getAttribute('data-sd-hvsc-item') === f.path) { b.replaceWith(fileItem(f.path, f.name, '')); break; }
              }
          }
      }

      function sortEntries(list) {
          return list.filter((e) => e && e.name && e.name[0] !== '.').slice().sort((a, b) => {
              if (!!a.isDir !== !!b.isDir) return a.isDir ? -1 : 1;
              return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base', numeric: true });
          });
      }

      async function showDir(path, listed) {
          const token = ++listToken;
          let list = listed || null;
          if (!list) {
              try { list = await files.list(path); } catch (_err) { list = null; }
          }
          if (disposed || token !== listToken) return;
          if (!list) { say(fmt('sd_pl_err_read', { name: path }), 'error'); return; }
          dir = path;
          entries = sortEntries(list);
          if (tab === 'folder') renderFolder();
      }

      async function openFolder(path, quiet) {
          const target = String(path || '').replace(/\/+$/, '');
          if (!target || disposed) return false;
          restored = true;
          let listed;
          try {
              listed = await files.list(target);
          } catch (_err) {
              if (!quiet) say(fmt('sd_pl_err_read', { name: target }), 'error');
              return false;
          }
          if (disposed) return false;
          hvscRoot = hvscRootOf(target, listed);
          base = hvscRoot || target;
          songDb = null;
          pathIndex = null;
          stilMap = null;
          refreshTables();
          prefs.folder = target;
          persist();
          clearSearch();
          if (tab !== 'folder') setTab('folder');
          await showDir(base, base === target ? listed : null);
          if (hvscRoot) loadDocuments(hvscRoot, quiet);
          else changed();
          return true;
      }

      async function pickFolder() {
          let path = null;
          try { path = await files.pickFolder({ title: tr('sd_pl_folder_title') }); } catch (_err) { path = null; }
          if (path && !disposed) await openFolder(path, false);
      }

      // DOCUMENTS/Songlengths.md5 and DOCUMENTS/STIL.txt of the HVSC root (spec 6 and 11). Both files are
      // Latin-1 text. Without Songlengths.md5 the browser still works and lengths use the seconds field.
      async function loadDocuments(rootPath, quiet) {
          const token = ++docToken;
          const find = (list, name, wantDir) => (list || []).find((e) => !!e.isDir === wantDir && String(e.name).toLowerCase() === name);
          let docs = null;
          try {
              const top = await files.list(rootPath);
              const d = find(top, 'documents', true);
              docs = d ? await files.list(d.path) : null;
          } catch (_err) {
              docs = null;
          }
          if (disposed || token !== docToken) return;
          const lengthsEntry = find(docs, 'songlengths.md5', false);
          const stilEntry = find(docs, 'stil.txt', false);
          const latin1 = new TextDecoder('latin1');
          if (lengthsEntry) {
              try {
                  const text = latin1.decode(await files.read(lengthsEntry.path, { maxBytes: DOC_MAX }));
                  if (disposed || token !== docToken) return;
                  songDb = Model().parseSonglengths(text);
                  pathIndex = parseSonglengthIndex(text);
              } catch (_err) {
                  songDb = null;
                  pathIndex = null;
              }
          }
          if (stilEntry) {
              try {
                  const text = latin1.decode(await files.read(stilEntry.path, { maxBytes: DOC_MAX }));
                  if (disposed || token !== docToken) return;
                  stilMap = lowerKeys(Model().parseStil(text));
              } catch (_err) {
                  stilMap = null;
              }
          }
          refreshTables();
          if (!quiet) {
              if (!songDb) say(tr('sd_pl_hvsc_no_docs'));
              else say(fmt('sd_pl_hvsc_found', { n: songDb.size }) + (stilMap ? ' ' + tr('sd_pl_hvsc_stil') : ''));
          }
          changed();
      }

      // The partner of a .mus or .str file from the same desktop folder, matched by stem.
      async function partnerFor(path) {
          const ext = extOf(path);
          if (!path || (ext !== 'mus' && ext !== 'str')) return null;
          const want = ext === 'mus' ? 'str' : 'mus';
          let list;
          try { list = await files.list(dirName(path)); } catch (_err) { return null; }
          const hit = (list || []).find((e) => !e.isDir && extOf(e.name) === want && stemOf(e.name) === stemOf(path));
          if (!hit) return null;
          try {
              return { name: String(hit.name), path: String(hit.path), bytes: await files.read(hit.path, { maxBytes: TUNE_MAX }) };
          } catch (_err) {
              return null;
          }
      }

      async function loadExtensions() {
          try {
              const res = await root.fetch(host.versioned(host.ASSETS.manifest));
              const m = res && res.ok ? await res.json() : null;
              const list = m && m.engines && m.engines.sidplay && m.engines.sidplay.extensions;
              if (Array.isArray(list) && list.length) exts = list.map((e) => String(e).toLowerCase().replace(/^\./, '')).filter(Boolean);
          } catch (_err) {
              /* keep FALLBACK_EXTENSIONS */
          }
      }

      async function openClassic(path) {
          const t = (index && Array.isArray(index.tunes) ? index.tunes : []).find((x) => x.path === path);
          if (!t) return;
          let bytes;
          try { bytes = await host.fetchBytes(host.ASSETS.hvsc + t.file); } catch (_err) { say(fmt('sd_pl_err_read', { name: t.title || t.file }), 'error'); return; }
          if (!disposed) await h.open(bytes, baseName(t.path), { subtune: t.startSubtune | 0, shipped: t });
      }

      async function openDemo(id) {
          const d = demos.find((x) => String(x.id) === id);
          if (!d) return;
          let bytes;
          try { bytes = await host.fetchBytes(host.ASSETS.demos + d.sid); } catch (_err) { say(fmt('sd_pl_err_read', { name: d.sid }), 'error'); return; }
          if (!disposed) await h.open(bytes, d.sid, { subtune: d.subtune | 0 });
      }

      async function openPath(path, name) {
          let bytes;
          try {
              bytes = await files.read(path, { maxBytes: TUNE_MAX });
          } catch (err) {
              say(fmt(err && err.code === 'file_too_large' ? 'sd_pl_err_too_large' : 'sd_pl_err_read', { name }), 'error');
              return;
          }
          if (!disposed) await h.open(bytes, name, { path });
      }

      function openRecent(i) {
          const entry = files.recent.list()[i];
          if (entry && entry.path) openPath(entry.path, entry.name || baseName(entry.path));
      }

      on(el, 'click', (e) => {
          const b = e.target.closest('button');
          if (!b || !el.contains(b) || b.disabled) return;
          if (b.hasAttribute('data-sd-pl-tab')) setTab(b.getAttribute('data-sd-pl-tab'));
          else if (b.hasAttribute('data-sd-pl-crumb')) { clearSearch(); showDir(b.getAttribute('data-sd-pl-crumb')); }
          else if (b.hasAttribute('data-sd-pl-dir')) { clearSearch(); showDir(b.getAttribute('data-sd-pl-dir')); }
          else if (b.hasAttribute('data-sd-pl-demo')) openDemo(b.getAttribute('data-sd-pl-demo'));
          else if (b.hasAttribute('data-sd-pl-recent-clear')) { files.recent.clear(); renderRecent(); }
          else if (b.hasAttribute('data-sd-pl-recent')) openRecent(Number(b.getAttribute('data-sd-pl-recent')));
          else if (b.hasAttribute('data-sd-hvsc-item')) {
              const path = b.getAttribute('data-sd-hvsc-item');
              if (b.closest('[data-sd-pl-list="classics"]')) openClassic(path);
              else openPath(path, baseName(path));
          }
      });
      on(searchEl, 'input', () => {
          root.clearTimeout(searchTimer);
          searchTimer = root.setTimeout(() => { query = searchEl.value.trim(); render(); }, SEARCH_DELAY_MS);
      });
      on(searchEl, 'keydown', (e) => {
          if (e.key !== 'Escape' || !searchEl.value) return;
          e.preventDefault();
          e.stopPropagation();
          clearSearch();
          render();
      });

      const ready = Promise.all([
          Promise.resolve().then(() => host.hvscIndex()).catch(() => null),
          Promise.resolve().then(() => host.demos()).catch(() => []),
          loadExtensions()
      ]).then(([idx, list]) => {
          if (disposed) return;
          index = idx && Array.isArray(idx.tunes) ? idx : null;
          demos = Array.isArray(list) ? list.filter((d) => d && d.id && d.sid) : [];
          refreshTables();
          render();
          changed();
      });

      function dispose() {
          if (disposed) return;
          disposed = true;
          root.clearTimeout(searchTimer);
          listToken++;
          headerToken++;
          docToken++;
          life.abort();
          el.remove();
      }

      setTab(tab, false);
      return {
          el,
          ready,
          render,
          resolve,
          extensions: () => exts.slice(),
          uploadAccept: () => exts.map((e) => '.' + e).join(','),
          hvscPathFor: (path) => hvscPathOf(hvscRoot, path),
          partnerFor,
          openFolder,
          pickFolder,
          recentChanged: () => { if (tab === 'recent') renderRecent(); },
          dispose
      };
  }

  return {
      create,
      TABS,
      LIST_LIMIT,
      SEARCH_LIMIT,
      HEADER_BATCH,
      DOC_MAX,
      helpers: { parseSonglengthIndex, matchText, searchPaths, hvscRootOf, hvscPathOf, pairMusStr, isPlayable, extOf, lowerKeys, stilText, indexTables, resolveTune }
  };
});
```

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`

Expected: `synth-studio-sid: all checks passed`.

If the run fails inside another plan's section (for example `p3Instruments` while plan 3 is in progress), report it to the controller and go on.

If it fails in `p4FilesContract` (most likely `isDir` is `false` for `C64Music`, because plan 0 g describes the listing as `is_dir`, but the server sends `type`), fix the 2a files module as follows. Only do this if it fails.

1. Impact check:
   - `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "pickFolder" --direction upstream --repo .`
   - The `list` function is too generic for a symbol lookup. Confirm its callers by text: `Select-String -Path ui\js\desktop\apps\synth-studio-sid*.js -Pattern 'files\.list\(|\.pickFolder\('`. Expected callers: only `synth-studio-sid-library.js`.
   - Report the risk. Warn on HIGH or CRITICAL, and treat `UNKNOWN` as confirmed only by the text search.
2. Check that the file is clean: `git diff --quiet -- ui/js/desktop/apps/synth-studio-sid-files.js; $LASTEXITCODE` must print `0`.
3. In `ui/js/desktop/apps/synth-studio-sid-files.js`, replace the whole functions `list` and `pickFolder` inside `create` with the code below. `ctx`, `signal` and `FOLDER` are the module's `create({ctx, signal})` arguments and its plan 0 constant. If plan 2a named them differently, use its names.

```js
      // Desktop listing: the server sends type "directory" | "file" (internal/desktop/types.go FileEntry,
      // internal/desktop/service_files.go); is_dir and "folder" are accepted too.
      async function list(path) {
          const dirPath = String(path || '');
          const body = await ctx.api('/api/desktop/files?path=' + encodeURIComponent(dirPath), { signal });
          const entries = Array.isArray(body && body.files) ? body.files : [];
          return entries.filter((e) => e && e.name).map((e) => {
              const kind = String(e.type || '').toLowerCase();
              return { name: String(e.name), path: String(e.path || (dirPath ? dirPath + '/' : '') + e.name), isDir: kind === 'directory' || kind === 'folder' || e.is_dir === true };
          });
      }

      // file-dialog-runtime.js: openDesktopFileDialog keeps mode 'select-folder' unless multiple is set
      // (184-188); a folder pick resolves {canceled:false, path, folder:{path, name}} (426-430).
      async function pickFolder(opts) {
          const o = opts || {};
          const res = await ctx.openFileDialog({ mode: 'select-folder', initialPath: FOLDER, title: o.title });
          if (!res || res.canceled) return null;
          return String(res.path || (res.folder && res.folder.path) || '') || null;
      }
```

Then re-run `node scripts/test-synth-studio-sid.mjs`. Expected: `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

The library is a new file and no existing function is edited, unless the conditional files fix above was applied; its impact step is in Step 4.

Without the files fix:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-library.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: only these two files, `partial: false`, `truncated: false` (re-run otherwise).

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): player library with HVSC folder browser, lists and song-length lookups" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-library.js scripts/test-synth-studio-sid.mjs
```

With the files fix, add `ui/js/desktop/apps/synth-studio-sid-files.js` to the `git add`, to the `git diff --` and to the commit pathspec, and report the deviation to the controller.

Expected: `[main <sha>] feat(sid): player library …`, 2 (or 3) files changed.

---

### Task 2: Player module

**Files:**
- Modify (replace whole file): `ui/js/desktop/apps/synth-studio-sid-player.js`, the plan 2b placeholder (3 lines: SPDX header, `// placeholder, replaced by plan 4`, empty IIFE)
- Modify: `scripts/test-synth-studio-sid.mjs` (section `p4Player`, shared file)
- Test: `scripts/test-synth-studio-sid.mjs` (`p4PlayerHelpers`)

- [ ] **Step 1: Write the failing test**

Check the anchors and that the shared file is clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE; Get-Content ui\js\desktop\apps\synth-studio-sid-player.js; Select-String -Path scripts\test-synth-studio-sid.mjs -Pattern 'async function p4Player\(\)|// p4 checks end'
```

Expected: `0`, the three placeholder lines, and the two anchor lines.

Insert this function directly above the line `async function p4Player() {`:

```js
async function p4PlayerHelpers() {
    const Player = p4Load('ui/js/desktop/apps/synth-studio-sid-player.js');
    const Abi = p4Load('ui/js/desktop/apps/synth-studio-sid-abi.js');
    p4Assert.equal(Player.MAX_SECONDS, 900);
    p4Assert.equal(Player.DEFAULT_SECONDS, 180);
    const H = Player.helpers;
    p4Assert.deepEqual(H.normalizePrefs(null), { model: 0, clock: 0, filter: 1, curve6581: 500, range6581: 500, curve8580: 500, digiboost: 0, loop: false, seconds: 180, folder: '', tab: 'classics' });
    const n = H.normalizePrefs({ model: '2', clock: 7, filter: 0, curve6581: -5, range6581: 2000, curve8580: '', digiboost: 1, loop: true, seconds: 5000, folder: 'Music/HVSC', tab: 'nope' });
    p4Assert.deepEqual(n, { model: 2, clock: 2, filter: 0, curve6581: 0, range6581: 1000, curve8580: 500, digiboost: 1, loop: true, seconds: 900, folder: 'Music/HVSC', tab: 'classics' });
    const C = Abi.CTL;
    p4Assert.deepEqual(H.settingsCtl(n, C), [[C.MODEL, 2], [C.CLOCK, 2], [C.FILTER, 0], [C.CURVE_6581, 0], [C.RANGE_6581, 1000], [C.CURVE_8580, 500], [C.DIGI_BOOST, 1]]);
    p4Assert.equal(H.lengthMsFor([3000, 0], 0, 180), 3000);
    p4Assert.equal(H.lengthMsFor([3000, 0], 1, 180), 180000);
    p4Assert.equal(H.lengthMsFor([], 0, 30), 30000);
    p4Assert.equal(H.lengthMsFor([2000000], 0, 30), 900000, 'capped at SD_MAX_MS');
    p4Assert.equal(H.lengthKnown([3000], 0), true);
    p4Assert.equal(H.lengthKnown([3000], 1), false);
    p4Assert.equal(H.exportName('Commando.sid', 0, 1), 'Commando.wav');
    p4Assert.equal(H.exportName('Commando.sid', 2, 3), 'Commando-3.wav');
    p4Assert.equal(H.exportName('', 0, 1), 'tune.wav');
    p4Assert.equal(H.stateOf({ busy: true, loaded: true, phase: 'playing' }), 'loading');
    p4Assert.equal(H.stateOf({ loaded: false, failed: false }), 'idle');
    p4Assert.equal(H.stateOf({ loaded: false, failed: true }), 'error');
    p4Assert.equal(H.stateOf({ loaded: true, phase: 'playing' }), 'playing');
    p4Assert.equal(H.stateOf({ loaded: true, phase: 'ended' }), 'ended');
    p4Assert.equal(H.stateOf({ loaded: true, phase: 'stopped' }), 'paused');
    p4Assert.equal(H.addresses({ loadAddr: 0x1000, initAddr: 0x1000, playAddr: 0x1003 }), '$1000 / $1000 / $1003');
    // Open in Editor matches demos by SHA-256; crypto.subtle is missing on insecure origins, so the
    // script version must agree with node:crypto across the padding edges.
    for (const len of [0, 55, 56, 64, 1000]) {
        const b = new Uint8Array(len);
        for (let i = 0; i < len; i++) b[i] = (i * 31 + 7) & 255;
        p4Assert.equal(H.sha256Js(b), p4Crypto.createHash('sha256').update(b).digest('hex'), 'sha256Js length ' + len);
    }
    const small = new Uint8Array([1, 2, 3]);
    p4Assert.equal(await H.sha256Hex(small), p4Crypto.createHash('sha256').update(small).digest('hex'));
}
```

Insert `    await p4PlayerHelpers();` directly above the line `    // p4 checks end`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`

Expected: `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `undefined !== 900` (the placeholder exports nothing).

- [ ] **Step 3: Implement**

GitNexus first. The placeholder defines no symbol, so this checks who refers to the global:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "SynthStudioSidPlayer" --direction upstream --repo .; Select-String -Path ui\js\desktop\apps\*.js, ui\*.go -Pattern 'SynthStudioSidPlayer'
```

Expected: risk `UNKNOWN` or LOW. The text search lists only the plan 2b panel (`synth-studio-sid.js`) and, if plan 2b already added it, the browser test. Report the result, and warn if it is HIGH or CRITICAL.

Replace the whole of `ui/js/desktop/apps/synth-studio-sid-player.js` with this file (about 650 lines):

```js
// SPDX-License-Identifier: MIT
// SID Studio Player view (plan 4). Adapted from synth-studio-tracker-player.js.
// Plays every file libsidplayfp reads (PSID, RSID, MUS/STR, PRG, P00) on the panel's 'player' LiveEngine
// (sidplay.wasm): tune info, subtunes, settings, voice mutes, the register view (plan 3, when loaded),
// STIL text, WAV export of the current subtune through the render Worker, and Open in Editor for the
// shipped demos. Lists and song-length lookups: synth-studio-sid-library.js (the bundle part before this one).
// Contract (plan 0, g): SynthStudioSidPlayer.create(viewCtx, container) -> {open(bytes, name, {path, subtune}?),
// stop(), current(), render(), keydown, dispose()}; statics MAX_SECONDS = 900, DEFAULT_SECONDS = 180.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidPlayer = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const MAX_SECONDS = 900;           // SD_MAX_MS / 1000
  const DEFAULT_SECONDS = 180;       // spec 6: duration field default
  const MAX_FILE_BYTES = 1048576;    // SD_IO_BYTES
  const PEAK_LEVEL = 0.01;           // plan 0 h: data-sd-peak semantics
  const PEAK_HOLD_MS = 100;
  const SILENCE_MS = 4000;           // an RSID/BASIC tune silent this long gets the C64 note (spec 11)
  const PREFS_KEY = 'aurago:synth-studio:sid-player:1';
  const TABS = ['classics', 'demos', 'folder', 'recent'];
  const FALLBACK_EXTENSIONS = ['sid', 'psid', 'rsid', 'mus', 'str', 'prg', 'p00'];
  const SLIDERS = [['curve6581', 'CURVE_6581'], ['range6581', 'RANGE_6581'], ['curve8580', 'CURVE_8580']];
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
  const PREV = String.fromCodePoint(0x2039);
  const NEXT = String.fromCodePoint(0x203a);
  const INFO = [['title', 'sd_pl_title'], ['author', 'sd_pl_author'], ['released', 'sd_pl_released'], ['format', 'sd_pl_format'],
      ['addresses', 'sd_pl_addresses'], ['model', 'sd_pl_model'], ['clock', 'sd_pl_clock'], ['sids', 'sd_pl_sids'],
      ['subtunes', 'sd_pl_subtunes'], ['duration', 'sd_pl_duration']];

  const abi = () => root.SynthStudioSidAbi;
  const Library = () => root.SynthStudioSidLibrary;
  const copy = (b) => (b instanceof Uint8Array ? b.slice() : new Uint8Array(b || 0).slice());
  const baseName = (p) => String(p || '').split('/').pop() || '';
  const extOf = (name) => { const n = baseName(name).toLowerCase(); const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1) : ''; };

  // ---- SHA-256 (adapted from pixel-ora.js; crypto.subtle only exists on secure origins) ---------------

  const SHA_K = new Uint32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function sha256Js(input) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      const state = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
      const w = new Uint32Array(64);
      const block = (view, at) => {
          for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
          for (let i = 16; i < 64; i++) {
              const a = w[i - 15], b = w[i - 2];
              const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
              const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
              w[i] = w[i - 16] + s0 + w[i - 7] + s1;
          }
          let a = state[0], b = state[1], c = state[2], d = state[3], e = state[4], f = state[5], g = state[6], h = state[7];
          for (let i = 0; i < 64; i++) {
              const big1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
              const choose = (e & f) ^ (~e & g);
              const t1 = (h + big1 + choose + SHA_K[i] + w[i]) | 0;
              const big0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
              const majority = (a & b) ^ (a & c) ^ (b & c);
              const t2 = (big0 + majority) | 0;
              h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
          }
          state[0] += a; state[1] += b; state[2] += c; state[3] += d; state[4] += e; state[5] += f; state[6] += g; state[7] += h;
      };
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const full = Math.floor(bytes.length / 64);
      for (let i = 0; i < full; i++) block(view, i * 64);
      const rest = bytes.length - full * 64;
      const tail = new Uint8Array(rest < 56 ? 64 : 128);
      tail.set(bytes.subarray(full * 64));
      tail[rest] = 0x80;
      const tv = new DataView(tail.buffer);
      tv.setUint32(tail.length - 8, Math.floor(bytes.length / 0x20000000));
      tv.setUint32(tail.length - 4, (bytes.length * 8) % 0x100000000);
      for (let i = 0; i < tail.length; i += 64) block(tv, i);
      return Array.from(state, (word) => word.toString(16).padStart(8, '0')).join('');
  }

  async function sha256Hex(input) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      const subtle = root.crypto && root.crypto.subtle;
      if (subtle && typeof subtle.digest === 'function') {
          try {
              const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
              return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
          } catch (_err) { /* fall back to the script version */ }
      }
      return sha256Js(bytes);
  }

  // ---- pure helpers (Node-tested: scripts/test-synth-studio-sid.mjs, p4PlayerHelpers) ------------------

  function clampInt(value, lo, hi, fallback) {
      if (value === null || value === undefined || value === '') return fallback;
      const n = Math.round(Number(value));
      if (!isFinite(n)) return fallback;
      return Math.min(hi, Math.max(lo, n));
  }

  // Player prefs (storage key aurago:synth-studio:sid-player:1, plan 0 h). Engine control ranges: plan 0 a.
  function normalizePrefs(p) {
      const s = p && typeof p === 'object' ? p : {};
      return {
          model: clampInt(s.model, 0, 2, 0),
          clock: clampInt(s.clock, 0, 2, 0),
          filter: clampInt(s.filter, 0, 1, 1),
          curve6581: clampInt(s.curve6581, 0, 1000, 500),
          range6581: clampInt(s.range6581, 0, 1000, 500),
          curve8580: clampInt(s.curve8580, 0, 1000, 500),
          digiboost: clampInt(s.digiboost, 0, 1, 0),
          loop: s.loop === true,
          seconds: clampInt(s.seconds, 1, MAX_SECONDS, DEFAULT_SECONDS),
          folder: typeof s.folder === 'string' ? s.folder.slice(0, 1024) : '',
          tab: TABS.includes(s.tab) ? s.tab : 'classics'
      };
  }

  // The controls the live engine and the WAV export share. LENGTH_MS is sent on its own: the Worker sets it
  // after the load (plan 0 d step 5), the live engine gets it after every load and subtune change.
  function settingsCtl(p, CTL) {
      const C = CTL || abi().CTL;
      return [[C.MODEL, p.model], [C.CLOCK, p.clock], [C.FILTER, p.filter], [C.CURVE_6581, p.curve6581],
          [C.RANGE_6581, p.range6581], [C.CURVE_8580, p.curve8580], [C.DIGI_BOOST, p.digiboost]];
  }

  function lengthKnown(lengths, subtune) {
      return Array.isArray(lengths) && Number(lengths[subtune]) > 0;
  }

  function lengthMsFor(lengths, subtune, seconds) {
      const ms = lengthKnown(lengths, subtune) ? Math.round(Number(lengths[subtune])) : clampInt(seconds, 1, MAX_SECONDS, DEFAULT_SECONDS) * 1000;
      return Math.min(MAX_SECONDS * 1000, Math.max(1, ms));
  }

  function exportName(name, subtune, subtunes) {
      const base = String(name || 'tune').replace(/\.[^.]*$/, '') || 'tune';
      return base + (subtunes > 1 ? '-' + (subtune + 1) : '') + '.wav';
  }

  // data-sd-pl-state (plan 0 h). A loaded tune that is stopped shows as 'paused'.
  function stateOf(s) {
      if (s.busy) return 'loading';
      if (!s.loaded) return s.failed ? 'error' : 'idle';
      if (s.phase === 'playing' || s.phase === 'ended') return s.phase;
      return 'paused';
  }

  const hex4 = (n) => '$' + ((Number(n) >>> 0) & 0xffff).toString(16).toUpperCase().padStart(4, '0');

  function addresses(info) {
      return [info.loadAddr, info.initAddr, info.playAddr].map(hex4).join(' / ');
  }

  function loadPrefs() {
      try { return normalizePrefs(JSON.parse(root.localStorage.getItem(PREFS_KEY) || 'null')); } catch (_err) { return normalizePrefs(null); }
  }

  function storePrefs(p) {
      try { root.localStorage.setItem(PREFS_KEY, JSON.stringify(normalizePrefs(p))); } catch (_err) { /* private mode or quota: keep in memory */ }
  }

  // Used only if the library part is missing (a bundle built between plan 4 Tasks 2 and 3).
  function noLibrary() {
      return {
          el: null, ready: Promise.resolve(), render() {},
          resolve: () => ({ lengths: [], source: 'none', stil: null, hvscPath: null, demo: null }),
          extensions: () => FALLBACK_EXTENSIONS.slice(),
          uploadAccept: () => FALLBACK_EXTENSIONS.map((e) => '.' + e).join(','),
          hvscPathFor: () => null, partnerFor: async () => null, openFolder: async () => false,
          pickFolder: async () => {}, recentChanged() {}, dispose() {}
      };
  }

  // ---- the view ----------------------------------------------------------------------------------------

  function create(viewCtx, container) {
      const v = viewCtx;
      const tr = v.tr;
      const esc = v.esc;
      const fmt = (key, vars) => (typeof v.fmt === 'function' ? v.fmt(key, vars) : tr(key, vars));
      const host = v.host;
      const files = v.files;
      const Model = () => v.model || root.SynthStudioSidModel;
      const CTL = () => abi().CTL;
      const life = new AbortController();
      const offs = [];
      const prefs = loadPrefs();
      const muted = new Set();          // "<sid>:<voice>"
      let disposed = false;
      let current = null;               // {bytes, name, path, companion, info, version, sha256, shipped, lookup, demo, subtune, lengthMs}
      let owns = false;                 // the panel's 'player' LiveEngine holds current
      let phase = 'stopped';            // 'stopped' | 'playing' | 'paused' | 'ended'
      let busy = false;
      let failed = false;
      let exporting = false;
      let leaveAfterLoad = false;
      let lengthDirty = false;
      let romsMissing = false;
      let silent = false;
      let heard = false;
      let playStart = 0;
      let raf = 0;
      let lastLoud = 0;
      let peakBuf = null;
      let regs = null;
      let regsAnalyser = null;

      const T = (key) => esc(tr(key));
      const on = (target, type, fn) => target.addEventListener(type, fn, { signal: life.signal });
      const slider = (name, key) => '<label class="ss-sd-pl-field ss-sd-pl-slider">' + T(key)
          + '<input type="range" data-sd-pl="' + name + '" min="0" max="1000" step="10"><output data-sd-pl-out="' + name + '"></output></label>';
      const el = document.createElement('div');
      el.className = 'ss-sd-player';
      el.dataset.sdPlState = 'idle';
      el.dataset.sdPeak = '0';
      el.innerHTML = `
          <div class="ss-sd-pl-bar">
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-open">${T('sd_pl_open')}</button>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-upload">${T('sd_pl_upload')}</button>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-folder">${T('sd_pl_folder')}</button>
              <span class="ss-sd-pl-sep" aria-hidden="true"></span>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-prev" title="${T('sd_pl_prev')}" aria-label="${T('sd_pl_prev')}">${PREV}</button>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-play"><span class="ss-sd-pl-led" aria-hidden="true"></span>${T('sd_pl_play')}</button>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-pause">${T('sd_pl_pause')}</button>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-stop">${T('sd_pl_stop')}</button>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-next" title="${T('sd_pl_next')}" aria-label="${T('sd_pl_next')}">${NEXT}</button>
              <span class="ss-sd-pl-sep" aria-hidden="true"></span>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-loop" aria-pressed="false"><span class="ss-sd-pl-led" aria-hidden="true"></span>${T('sd_pl_loop')}</button>
              <span class="ss-sd-pl-sep" aria-hidden="true"></span>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-export">${T('sd_pl_export')}</button>
              <button type="button" class="ss-sd-pl-key" data-sd-action="pl-open-editor" hidden>${T('sd_pl_open_editor')}</button>
          </div>
          <p class="ss-sd-pl-status" data-sd-pl="status" role="status" aria-live="polite">${T('sd_pl_drop')}</p>
          <div class="ss-sd-pl-main">
              <aside class="ss-sd-pl-side" data-sd-pl-side></aside>
              <section class="ss-sd-pl-panel ss-sd-pl-deck">
                  <div class="ss-sd-pl-readout">
                      <span data-sd-pl="time">--:-- / --:--</span>
                      <label class="ss-sd-pl-field">${T('sd_pl_subtune')}<select data-sd-pl="subtune"></select></label>
                  </div>
                  <div class="ss-sd-pl-mutes" data-sd-pl-mutes role="group" aria-label="${T('sd_pl_voices')}"></div>
                  <div class="ss-sd-pl-regs" data-sd-pl-regs></div>
                  <div class="ss-sd-pl-settings">
                      <label class="ss-sd-pl-field">${T('sd_pl_model')}<select data-sd-pl="model"><option value="0">${T('sd_pl_auto')}</option><option value="1">6581</option><option value="2">8580</option></select></label>
                      <label class="ss-sd-pl-field">${T('sd_pl_clock')}<select data-sd-pl="clock"><option value="0">${T('sd_pl_auto')}</option><option value="1">PAL</option><option value="2">NTSC</option></select></label>
                      <label class="ss-sd-pl-check"><input type="checkbox" data-sd-pl="filter">${T('sd_pl_filter')}</label>
                      <label class="ss-sd-pl-check"><input type="checkbox" data-sd-pl="digiboost">${T('sd_pl_digiboost')}</label>
                      ${slider('curve6581', 'sd_pl_curve6581')}
                      ${slider('range6581', 'sd_pl_range6581')}
                      ${slider('curve8580', 'sd_pl_curve8580')}
                      <label class="ss-sd-pl-field">${T('sd_pl_seconds')}<input type="number" data-sd-pl="seconds" min="1" max="${MAX_SECONDS}" step="1"></label>
                  </div>
              </section>
              <section class="ss-sd-pl-panel ss-sd-pl-infopanel">
                  <dl class="ss-sd-pl-info">${INFO.map(([k, key]) => '<dt>' + T(key) + '</dt><dd data-sd-pl-info="' + k + '">-</dd>').join('')}</dl>
                  <p class="ss-sd-pl-note" data-sd-pl-note hidden>${T('sd_pl_needs_c64')}</p>
                  <h4 data-sd-pl-stil-title hidden>${T('sd_pl_stil')}</h4>
                  <pre class="ss-sd-pl-stil" data-sd-pl-info="stil" hidden></pre>
              </section>
          </div>`;
      container.appendChild(el);
      const pl = (name) => el.querySelector('[data-sd-pl="' + name + '"]');
      const infoEl = (name) => el.querySelector('[data-sd-pl-info="' + name + '"]');
      const act = (name) => el.querySelector('[data-sd-action="' + name + '"]');
      const outEl = (name) => el.querySelector('[data-sd-pl-out="' + name + '"]');
      const noteEl = el.querySelector('[data-sd-pl-note]');
      const lib = Library() && typeof Library().create === 'function'
          ? Library().create(v, el.querySelector('[data-sd-pl-side]'), { open: (b, n, o) => open(b, n, o), say, prefs, savePrefs: () => storePrefs(prefs), changed: () => relookup() })
          : noLibrary();
      const pair = (list, exts) => (Library() ? Library().helpers.pairMusStr(list, exts) : { main: (list || [])[0] || null, companion: null });

      function say(text, tone) {
          const s = el.querySelector('[data-sd-pl="status"]');
          if (!s) return;
          s.textContent = text || '';
          if (tone) s.dataset.tone = tone;
          else delete s.dataset.tone;
      }

      function liveIfOwned() {
          return owns ? v.live('player') : null;
      }

      function applyCtl(pairs) {
          const live = liveIfOwned();
          if (live) live.setCtls(pairs);
      }

      function sync() {
          if (disposed) return;
          if (phase === 'playing' && !liveIfOwned()) phase = 'stopped';
          const has = !!current;
          const count = has ? Math.max(1, current.info.subtunes | 0) : 0;
          el.dataset.sdPlState = stateOf({ busy, loaded: has, failed, phase });
          act('pl-open').disabled = busy;
          act('pl-upload').disabled = busy;
          act('pl-folder').disabled = busy;
          act('pl-play').disabled = !has || busy || phase === 'playing';
          act('pl-play').classList.toggle('is-on', phase === 'playing');
          act('pl-pause').disabled = !has || busy || phase !== 'playing';
          act('pl-stop').disabled = !has || busy;
          act('pl-prev').disabled = !has || busy || current.subtune <= 0;
          act('pl-next').disabled = !has || busy || current.subtune >= count - 1;
          act('pl-export').disabled = !has || busy || exporting;
          act('pl-open-editor').hidden = !(has && current.demo);
          act('pl-open-editor').disabled = busy;
          act('pl-loop').classList.toggle('is-on', prefs.loop);
          act('pl-loop').setAttribute('aria-pressed', prefs.loop ? 'true' : 'false');
          pl('subtune').disabled = !has || busy || count <= 1;
          for (const b of el.querySelectorAll('[data-sd-pl-mute]')) b.disabled = !has || busy;
      }

      function settle() {
          busy = false;
          sync();
          if (leaveAfterLoad && !disposed) {
              leaveAfterLoad = false;
              release();
          }
      }

      // The register view and oscilloscope are plan 3's module; the Player has its own instance (plan 0 g).
      function attachRegs(live) {
          const Regs = root.SynthStudioSidRegs;
          if (!Regs || typeof Regs.create !== 'function' || !live) return;
          if (regs && regsAnalyser === live.analyser) return;
          if (regs) { try { regs.dispose(); } catch (_err) { /* already gone */ } }
          regs = Regs.create(el.querySelector('[data-sd-pl-regs]'), { tr: v.tr, esc: v.esc, analyser: live.analyser });
          regsAnalyser = live.analyser;
      }

      // Loads entry into the panel's 'player' LiveEngine; resolves the live SidInfo.
      async function loadLive(entry) {
          owns = false;
          const live = await v.ensureLive('sidplay', { owner: 'player' });
          await live.ready;
          if (disposed) return null;
          const info = await live.load(copy(entry.bytes), {
              name: entry.name, companion: entry.companion ? copy(entry.companion) : undefined,
              subtune: entry.subtune, play: false, ctl: settingsCtl(prefs, CTL())
          });
          live.setCtls([[CTL().LENGTH_MS, entry.lengthMs]]);
          live.setLoop(prefs.loop);
          for (const key of muted) { const [s, vo] = key.split(':').map(Number); live.mute(s, vo, true); }
          owns = true;
          lengthDirty = false;
          phase = 'stopped';
          attachRegs(live);
          try { const a = await host.assets('sidplay'); romsMissing = !a || !a.roms; } catch (_err) { romsMissing = true; }
          return info;
      }

      function clearMutes() {
          const live = v.live('player');
          if (live) for (const key of muted) { const [s, vo] = key.split(':').map(Number); live.mute(s, vo, false); }
          muted.clear();
      }

      async function open(bytes, name, opts) {
          if (disposed || busy) return false;
          const o = opts || {};
          let data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
          let label = String(name || 'tune.sid');
          let path = String(o.path || '');
          if (data.length > MAX_FILE_BYTES) { say(fmt('sd_pl_err_too_large', { name: label }), 'error'); return false; }
          if (!data.length) { say(fmt('sd_pl_err_read', { name: label }), 'error'); return false; }
          if (abi().isGoatSong(data)) return v.openBytes(data, label, { view: 'editor', path: path || undefined });
          busy = true;
          sync();
          if (v.view() !== 'player') v.setView('player');
          say(fmt('sd_pl_loading', { name: label }));
          try {
              let companion = o.companion && o.companion.bytes ? o.companion : null;
              if (!companion && path) companion = await lib.partnerFor(path);
              if (companion && extOf(label) === 'str' && extOf(companion.name) === 'mus') {
                  const str = { name: label, bytes: data, path };
                  data = companion.bytes;
                  label = companion.name;
                  path = String(companion.path || '');
                  companion = str;
              }
              if (companion && extOf(label) !== 'mus') companion = null;
              const companionBytes = companion ? companion.bytes : null;
              // Validate in the render Worker first: a failed load must leave the playing tune alone (spec 11).
              let info;
              try {
                  info = await host.renderer().info({ engine: 'sidplay', bytes: copy(data), name: label, companion: companionBytes ? copy(companionBytes) : undefined });
              } catch (err) {
                  if (!disposed) say(err && err.code === 10 ? tr('sd_pl_err_engine') : fmt('sd_pl_err_format', { name: label, reason: String((err && err.message) || '-') }), 'error');
                  failed = !current;
                  return false;
              }
              if (disposed) return false;
              let version = 0;
              if (abi().isSidBytes(data)) {
                  try { const head = Model().parseSidHeader(data); version = head ? head.version | 0 : 0; } catch (_err) { version = 0; }
              }
              const sha256 = await sha256Hex(data);
              const lookup = lib.resolve({ md5: info.md5, sha256, path, shipped: o.shipped || null });
              const count = Math.max(1, info.subtunes | 0);
              const wanted = o.subtune === undefined || o.subtune === null ? info.startSubtune | 0 : o.subtune | 0;
              const subtune = Math.min(count - 1, Math.max(0, wanted));
              if (phase === 'playing') stop();
              clearMutes();
              const entry = {
                  bytes: data, name: label, path, companion: companionBytes, info, version, sha256,
                  shipped: o.shipped || null, lookup, demo: lookup.demo, subtune,
                  lengthMs: lengthMsFor(lookup.lengths, subtune, prefs.seconds)
              };
              const liveInfo = await loadLive(entry);
              if (disposed || !liveInfo) return false;
              entry.info = Object.assign({}, info, liveInfo, { md5: liveInfo.md5 || info.md5 });
              current = entry;
              failed = false;
              silent = false;
              if (path) { files.recent.add(path, label); lib.recentChanged(); }
              renderAll();
              say(label);
              return true;
          } catch (_err) {
              if (!disposed) say(tr('sd_pl_err_engine'), 'error');
              failed = !current;
              return false;
          } finally {
              settle();
          }
      }

      // Back in the Player view: reload the tune only if the player's engine was lost (crash or close).
      async function reclaim() {
          if (!current || owns || busy || disposed) return;
          busy = true;
          sync();
          try {
              const info = await loadLive(current);
              if (info && current) { current.info = Object.assign({}, current.info, info); renderAll(); }
          } catch (_err) {
              if (!disposed && current) say(tr('sd_pl_err_engine'), 'error');
          } finally {
              settle();
          }
      }

      // Leaving the Player view stops the player's engine (as the Tracker does); the tune stays loaded.
      function release() {
          if (!owns || disposed) return;
          const live = v.live('player');
          if (live) live.stop();
          phase = 'stopped';
          if (current) renderTime(0);
          sync();
      }

      function onView() {
          if (v.view() === 'player') {
              if (regs && typeof regs.refresh === 'function') regs.refresh();
              leaveAfterLoad = false;
              if (!v.live('player')) owns = false;
              reclaim();
          } else if (busy) leaveAfterLoad = true;
          else release();
      }

      async function play() {
          if (!current || busy) return;
          if (!v.live('player')) { owns = false; await reclaim(); }
          const live = liveIfOwned();
          if (!live || !current) return;
          if (typeof v.beforePlay === 'function') v.beforePlay();
          if (lengthDirty) { live.setCtls([[CTL().LENGTH_MS, current.lengthMs]]); lengthDirty = false; }
          live.play();
          phase = 'playing';
          playStart = root.performance.now();
          heard = false;
          sync();
          startPeak();
      }

      function pause() {
          const live = liveIfOwned();
          if (live) live.pause();
          if (phase === 'playing') phase = 'paused';
          sync();
      }

      function stop() {
          const live = liveIfOwned();
          if (live) {
              live.stop();
              if (current) live.setCtls([[CTL().LENGTH_MS, current.lengthMs]]);
          }
          lengthDirty = false;
          phase = 'stopped';
          if (current) renderTime(0);
          sync();
      }

      function selectSubtune(n) {
          if (!current || busy) return;
          const count = Math.max(1, current.info.subtunes | 0);
          const target = Math.min(count - 1, Math.max(0, n | 0));
          if (target === current.subtune) return;
          current.subtune = target;
          current.lengthMs = lengthMsFor(current.lookup.lengths, target, prefs.seconds);
          lengthDirty = false;
          const live = liveIfOwned();
          if (live) {
              live.setCtls([[CTL().LENGTH_MS, current.lengthMs]]);
              live.selectSubtune(target);
          }
          if (phase === 'ended') phase = 'stopped';
          pl('subtune').value = String(target);
          renderDuration();
          renderTime(0);
          sync();
      }

      function setLoop(onOff) {
          prefs.loop = !!onOff;
          storePrefs(prefs);
          const live = liveIfOwned();
          if (live) live.setLoop(prefs.loop);
          sync();
      }

      // The worklet posts a snapshot with ended:true before 'ended' when the loop is off (plan 0 c).
      function onSnap(s, owner) {
          if (owner !== 'player' || !owns || !s || !current || disposed) return;
          const was = phase;
          if (s.playing) phase = 'playing';
          else if (s.ended) phase = 'ended';
          else if (phase === 'playing') phase = 'paused';
          const n = s.subtune | 0;
          if (n !== current.subtune && n >= 0 && n < Math.max(1, current.info.subtunes | 0)) {
              current.subtune = n;
              current.lengthMs = lengthMsFor(current.lookup.lengths, n, prefs.seconds);
              pl('subtune').value = String(n);
              renderDuration();
          }
          renderTime(s.ms);
          if (regs && s.regs) regs.update(s.regs, s.clock);
          if (was !== phase) {
              sync();
              if (phase === 'playing') startPeak();
          }
      }

      // The player's own peak (plan 0 h data-sd-peak), plus the silence watch for RSID/BASIC tunes.
      function startPeak() {
          if (raf || disposed) return;
          const tick = () => {
              raf = 0;
              if (disposed) return;
              const live = liveIfOwned();
              const now = root.performance.now();
              if (live && live.analyser) {
                  const a = live.analyser;
                  if (!peakBuf || peakBuf.length !== a.fftSize) peakBuf = new Float32Array(a.fftSize);
                  a.getFloatTimeDomainData(peakBuf);
                  let peak = 0;
                  for (let i = 0; i < peakBuf.length; i++) { const x = Math.abs(peakBuf[i]); if (x > peak) peak = x; }
                  if (peak > PEAK_LEVEL) { lastLoud = now; heard = true; }
              }
              const loud = now - lastLoud <= PEAK_HOLD_MS;
              el.dataset.sdPeak = loud ? '1' : '0';
              if (phase === 'playing' && !live) { phase = 'stopped'; sync(); }
              if (phase === 'playing' && !heard && !silent && now - playStart > SILENCE_MS) { silent = true; renderNote(); }
              if (phase === 'playing' || loud) raf = root.requestAnimationFrame(tick);
          };
          raf = root.requestAnimationFrame(tick);
      }

      // ---- rendering ------------------------------------------------------------------------------------

      function modelText(m) { return m === 1 ? '6581' : m === 2 ? '8580' : m === 3 ? tr('sd_pl_any') : tr('sd_pl_unknown'); }
      function clockText(c) { return c === 1 ? 'PAL' : c === 2 ? 'NTSC' : c === 3 ? tr('sd_pl_any') : tr('sd_pl_unknown'); }

      function renderTime(ms) {
          const M = Model();
          pl('time').textContent = current ? M.formatMs(Math.max(0, ms | 0)) + ' / ' + M.formatMs(current.lengthMs) : '--:-- / --:--';
      }

      function renderDuration() {
          if (!current) { infoEl('duration').textContent = '-'; return; }
          const text = Model().formatMs(current.lengthMs);
          infoEl('duration').textContent = lengthKnown(current.lookup.lengths, current.subtune) ? text : fmt('sd_pl_len_default', { time: text });
      }

      function renderSubtunes() {
          const sel = pl('subtune');
          sel.textContent = '';
          if (!current) return;
          const count = Math.max(1, current.info.subtunes | 0);
          for (let i = 0; i < count; i++) {
              const opt = document.createElement('option');
              opt.value = String(i);
              opt.textContent = String(i + 1) + (lengthKnown(current.lookup.lengths, i) ? DOT + Model().formatMs(current.lookup.lengths[i]) : '');
              sel.appendChild(opt);
          }
          sel.value = String(current.subtune);
      }

      function renderMutes() {
          const box = el.querySelector('[data-sd-pl-mutes]');
          box.textContent = '';
          const sids = current ? Math.max(1, Math.min(3, current.info.sids | 0)) : 1;
          for (let s = 0; s < sids; s++) {
              for (let vo = 0; vo < 3; vo++) {
                  const key = s + ':' + vo;
                  const b = document.createElement('button');
                  b.type = 'button';
                  b.className = 'ss-sd-pl-mute';
                  b.setAttribute('data-sd-pl-mute', key);
                  b.setAttribute('aria-pressed', muted.has(key) ? 'true' : 'false');
                  b.title = fmt('sd_pl_mute_voice', { sid: s + 1, voice: vo + 1 });
                  b.setAttribute('aria-label', b.title);
                  b.textContent = sids > 1 ? (s + 1) + '.' + (vo + 1) : String(vo + 1);
                  box.appendChild(b);
              }
          }
      }

      function renderNote() {
          const info = current && current.info;
          noteEl.hidden = !(info && (info.compat | 0) >= 2 && (romsMissing || silent));
      }

      function renderInfo() {
          const set = (k, text) => { infoEl(k).textContent = text; };
          const stilTitle = el.querySelector('[data-sd-pl-stil-title]');
          const stilEl = infoEl('stil');
          if (!current) {
              for (const [k] of INFO) set(k, '-');
              stilTitle.hidden = true;
              stilEl.hidden = true;
              stilEl.textContent = '';
              return;
          }
          const info = current.info;
          set('title', info.title || current.name);
          set('author', info.author || '-');
          set('released', info.released || '-');
          set('format', (info.format || '-') + (current.version ? ', v' + current.version : ''));
          set('addresses', addresses(info));
          set('model', fmt('sd_pl_file_used', { file: modelText((info.models || [])[0] | 0), used: modelText(info.effModel | 0) }));
          set('clock', fmt('sd_pl_file_used', { file: clockText(info.clock | 0), used: clockText(info.effClock | 0) }));
          set('sids', String(Math.max(1, info.sids | 0)));
          set('subtunes', String(Math.max(1, info.subtunes | 0)));
          renderDuration();
          const stil = current.lookup.stil;
          stilTitle.hidden = !stil;
          stilEl.hidden = !stil;
          stilEl.textContent = stil || '';
      }

      function renderAll() {
          renderInfo();
          renderSubtunes();
          renderMutes();
          renderTime(0);
          renderNote();
          if (regs && current && typeof regs.setSidCount === 'function') regs.setSidCount(Math.max(1, current.info.sids | 0));
          sync();
      }

      // The library found new lookups (index/demos loaded, HVSC documents read): refresh lengths and STIL.
      function relookup() {
          if (!current || disposed) return;
          current.lookup = lib.resolve({ md5: current.info.md5, sha256: current.sha256, path: current.path, shipped: current.shipped });
          current.demo = current.lookup.demo;
          refreshLength();
          renderInfo();
          renderSubtunes();
          sync();
      }

      // LENGTH_MS restarts the position (plan 0 a), so a playing tune gets it at the next stop or play.
      function refreshLength() {
          if (!current) return;
          const ms = lengthMsFor(current.lookup.lengths, current.subtune, prefs.seconds);
          if (ms === current.lengthMs) return;
          current.lengthMs = ms;
          if (phase === 'playing') lengthDirty = true;
          else { applyCtl([[CTL().LENGTH_MS, ms]]); renderTime(0); }
          renderDuration();
      }

      // MODEL and CLOCK change the effective values the info panel shows.
      async function refreshInfo() {
          const live = liveIfOwned();
          if (!live || !current) return;
          try {
              const info = await live.info();
              if (current && owns) { current.info = Object.assign({}, current.info, info); renderInfo(); }
          } catch (_err) { /* keep the shown info */ }
      }

      function toggleMute(key) {
          if (!current) return;
          const [s, vo] = key.split(':').map(Number);
          const mute = !muted.has(key);
          if (mute) muted.add(key);
          else muted.delete(key);
          const live = liveIfOwned();
          if (live) live.mute(s, vo, mute);
          const b = el.querySelector('[data-sd-pl-mute="' + key + '"]');
          if (b) b.setAttribute('aria-pressed', mute ? 'true' : 'false');
      }

      function showPrefs() {
          pl('model').value = String(prefs.model);
          pl('clock').value = String(prefs.clock);
          pl('filter').checked = prefs.filter === 1;
          pl('digiboost').checked = prefs.digiboost === 1;
          for (const [name] of SLIDERS) { pl(name).value = String(prefs[name]); outEl(name).textContent = String(prefs[name]); }
          pl('seconds').value = String(prefs.seconds);
      }

      // ---- files, export, editor hand-over ---------------------------------------------------------------

      async function pickDesktop() {
          const exts = lib.extensions();
          let list = null;
          try {
              list = await files.pickOpen({ multiple: true, extensions: exts, filterLabel: tr('sd_pl_tunes') });
          } catch (_err) {
              say(fmt('sd_pl_err_read', { name: '-' }), 'error');
              return;
          }
          if (!list || !list.length || disposed) return;
          const { main, companion } = pair(list, exts);
          if (main) await open(main.bytes, main.name, { path: main.path, companion: companion ? { name: companion.name, bytes: companion.bytes, path: companion.path } : null });
      }

      async function pickUpload() {
          let list = null;
          try { list = await files.upload({ multiple: true, accept: lib.uploadAccept() }); } catch (_err) { list = null; }
          if (!list || !list.length || disposed) return;
          const { main, companion } = pair(list, lib.extensions());
          if (main) await open(main.bytes, main.name, { companion });
      }

      async function exportWav() {
          if (!current || exporting || busy) return;
          const entry = current;
          const subtune = entry.subtune;
          exporting = true;
          sync();
          say(tr('sd_pl_exporting'));
          try {
              const out = await host.renderer().render({
                  engine: 'sidplay', bytes: copy(entry.bytes), name: entry.name,
                  companion: entry.companion ? copy(entry.companion) : undefined,
                  subtune, lengthMs: entry.lengthMs, skipMs: 0, ctl: settingsCtl(prefs, CTL())
              });
              const wav = new Uint8Array(out.wav);
              const fileName = exportName(entry.name, subtune, entry.info.subtunes | 0);
              if (v.readonly()) {
                  files.download(fileName, wav, 'audio/wav');
                  say(fmt('sd_pl_exported', { name: fileName }));
              } else {
                  const target = await files.pickSave({ defaultName: fileName, extension: 'wav' });
                  if (!target) { say(entry.name); return; }
                  await files.write(target, wav);
                  say(fmt('sd_pl_exported', { name: baseName(target) }));
              }
          } catch (_err) {
              if (!disposed) say(tr('sd_pl_err_export'), 'error');
          } finally {
              exporting = false;
              sync();
          }
      }

      // Only the shipped demos have their .sng (spec 6); the match is the file's SHA-256 (plan 0 i).
      async function openInEditor() {
          if (!current || !current.demo || busy) return;
          const d = current.demo;
          let bytes;
          try { bytes = await host.fetchBytes(host.ASSETS.demos + d.sng); } catch (_err) { say(fmt('sd_pl_err_read', { name: d.sng }), 'error'); return; }
          if (disposed) return;
          stop();
          const ok = await v.openBytes(bytes, d.sng, { view: 'editor' });
          if (ok && d.settings && typeof d.settings === 'object') v.settings.set(d.settings);
      }

      function keydown(e) {
          if (!current || busy || disposed || e.ctrlKey || e.metaKey || e.altKey) return false;
          const t = e.target;
          if (t && typeof t.closest === 'function' && t.closest('input, select, textarea, [contenteditable="true"]')) return false;
          if (e.code === 'Space' || e.key === ' ') {
              e.preventDefault();
              if (phase === 'playing') pause();
              else play();
              return true;
          }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              selectSubtune(current.subtune + (e.key === 'ArrowLeft' ? -1 : 1));
              return true;
          }
          return false;
      }

      // ---- wiring ------------------------------------------------------------------------------------------

      on(el, 'click', (e) => {
          const mute = e.target.closest('[data-sd-pl-mute]');
          if (mute && el.contains(mute)) { if (!mute.disabled) toggleMute(mute.getAttribute('data-sd-pl-mute')); return; }
          const b = e.target.closest('[data-sd-action]');
          if (!b || !el.contains(b) || b.disabled) return;
          const a = b.dataset.sdAction;
          if (a === 'pl-open') pickDesktop();
          else if (a === 'pl-upload') pickUpload();
          else if (a === 'pl-folder') lib.pickFolder();
          else if (a === 'pl-play') play();
          else if (a === 'pl-pause') pause();
          else if (a === 'pl-stop') stop();
          else if (a === 'pl-prev') { if (current) selectSubtune(current.subtune - 1); }
          else if (a === 'pl-next') { if (current) selectSubtune(current.subtune + 1); }
          else if (a === 'pl-loop') setLoop(!prefs.loop);
          else if (a === 'pl-export') exportWav();
          else if (a === 'pl-open-editor') openInEditor();
      });
      on(pl('subtune'), 'change', () => selectSubtune(Number(pl('subtune').value)));
      on(pl('model'), 'change', () => {
          prefs.model = clampInt(pl('model').value, 0, 2, 0);
          storePrefs(prefs);
          applyCtl([[CTL().MODEL, prefs.model]]);
          refreshInfo();
      });
      on(pl('clock'), 'change', () => {
          prefs.clock = clampInt(pl('clock').value, 0, 2, 0);
          storePrefs(prefs);
          applyCtl([[CTL().CLOCK, prefs.clock]]);
          refreshInfo();
      });
      on(pl('filter'), 'change', () => {
          prefs.filter = pl('filter').checked ? 1 : 0;
          storePrefs(prefs);
          applyCtl([[CTL().FILTER, prefs.filter]]);
      });
      on(pl('digiboost'), 'change', () => {
          prefs.digiboost = pl('digiboost').checked ? 1 : 0;
          storePrefs(prefs);
          applyCtl([[CTL().DIGI_BOOST, prefs.digiboost]]);
      });
      for (const [name, ctl] of SLIDERS) {
          on(pl(name), 'input', () => {
              prefs[name] = clampInt(pl(name).value, 0, 1000, 500);
              outEl(name).textContent = String(prefs[name]);
              applyCtl([[CTL()[ctl], prefs[name]]]);
          });
          on(pl(name), 'change', () => storePrefs(prefs));
      }
      on(pl('seconds'), 'change', () => {
          prefs.seconds = clampInt(pl('seconds').value, 1, MAX_SECONDS, DEFAULT_SECONDS);
          pl('seconds').value = String(prefs.seconds);
          storePrefs(prefs);
          refreshLength();
      });
      // A drop on the Player is the Player's: the panel's own drop handler (editor) must not see it too.
      on(el, 'drop', (e) => e.stopPropagation());
      const offDrop = files.onDrop(el, (list) => {
          if (!list || !list.length || disposed) return;
          const { main, companion } = pair(list, lib.extensions());
          if (main) open(main.bytes, main.name, { companion });
      });
      offs.push(v.on('snapshot', onSnap));
      offs.push(v.on('view', onView));

      function currentInfo() {
          if (!current) return null;
          return { bytes: current.bytes.slice(), name: current.name, subtune: current.subtune, info: current.info, lengthMs: current.lengthMs };
      }

      function dispose() {
          if (disposed) return;
          if (owns) { const live = v.live('player'); if (live) live.stop(); }
          disposed = true;
          if (raf) root.cancelAnimationFrame(raf);
          raf = 0;
          life.abort();
          for (const off of offs) if (typeof off === 'function') off();
          if (typeof offDrop === 'function') offDrop();
          if (regs) { try { regs.dispose(); } catch (_err) { /* already gone */ } regs = null; }
          lib.dispose();
          owns = false;
          current = null;
          el.remove();
      }
      if (v.signal) v.signal.addEventListener('abort', dispose, { once: true });

      showPrefs();
      renderAll();
      return { open, stop, current: currentInfo, render: () => { renderAll(); lib.render(); }, keydown, dispose };
  }

  return {
      create,
      MAX_SECONDS,
      DEFAULT_SECONDS,
      PREFS_KEY,
      helpers: { normalizePrefs, settingsCtl, lengthMsFor, lengthKnown, exportName, stateOf, addresses, sha256Js, sha256Hex }
  };
});
```

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`

Expected: `synth-studio-sid: all checks passed`. If the failure is in another plan's section, report it and go on.

Run the file size check: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; (Get-Content ui\js\desktop\apps\synth-studio-sid-player.js).Count; (Get-Content ui\js\desktop\apps\synth-studio-sid-library.js).Count`

Expected: both under 800.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-player.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: only these two files, `partial: false`, `truncated: false`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): Player view with subtunes, settings, mutes, STIL and WAV export" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-player.js scripts/test-synth-studio-sid.mjs
```

Expected: `[main <sha>] feat(sid): Player view …`, 2 files changed.

---

### Task 3: Bundle wiring

**Files:**
- Read only: `scripts/build-ui-bundles.js`. Plan 2b already lists `synth-studio-sid-library.js` directly before `synth-studio-sid-player.js` in the SID entry (controller decision: plan 2b ships every placeholder part, so this plan never edits that file).
- Modify (generated): `ui/js/desktop/bundles/synth-studio-sid.bundle.js` (shared file)
- Modify: `scripts/test-synth-studio-sid.mjs` (shared file)
- Test: `scripts/test-synth-studio-sid.mjs` (`p4Wiring`), `scripts/test-synth-studio-registration.mjs`

No function is edited in this task (`bundles` is a data literal), so there is no impact step. The panel is not edited either. Plan 2b owns the `SynthStudioSidPlayer.create(` hook (plan 0 g), and Step 1 checks it.

- [ ] **Step 1: Write the failing test**

Check the anchors and that the files are clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/js/desktop/bundles/synth-studio-sid.bundle.js; $LASTEXITCODE; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE; Select-String -Path scripts\build-ui-bundles.js -Pattern 'synth-studio-sid'
```

Expected:
- `0` and `0`;
- the SID entry lines, in this order: `synth-studio-sid.bundle.js`, `-files.js`, `-regs.js`, `-keys.js`, `-editor.js`, `-instruments.js`, `-library.js`, `-player.js`, `-arrange.js`, `synth-studio-sid.js`.

If `-library.js` is missing from that list, plan 2b shipped without the library placeholder: stop and report to the controller. Do not edit `scripts/build-ui-bundles.js`.

Insert this function directly above `async function p4Player() {`:

```js
async function p4Wiring() {
    const build = p4Fs.readFileSync('scripts/build-ui-bundles.js', 'utf8').replace(/\r\n/g, '\n');
    const at = (f) => build.indexOf("'ui/js/desktop/apps/" + f + "'");
    for (const f of ['synth-studio-sid-instruments.js', 'synth-studio-sid-library.js', 'synth-studio-sid-player.js', 'synth-studio-sid.js']) {
        p4Assert.ok(at(f) > 0, f + ' is not a bundle part');
    }
    p4Assert.ok(at('synth-studio-sid-instruments.js') < at('synth-studio-sid-library.js')
        && at('synth-studio-sid-library.js') < at('synth-studio-sid-player.js')
        && at('synth-studio-sid-player.js') < at('synth-studio-sid.js'), 'bundle order: instruments, library, player, panel');
    const bundle = p4Fs.readFileSync('ui/js/desktop/bundles/synth-studio-sid.bundle.js', 'utf8');
    const libAt = bundle.indexOf('root.SynthStudioSidLibrary = api');
    const playerAt = bundle.indexOf('root.SynthStudioSidPlayer = api');
    p4Assert.ok(libAt > 0 && playerAt > libAt, 'the bundle carries the library before the player (npm run build:ui)');
    const panel = p4Fs.readFileSync('ui/js/desktop/apps/synth-studio-sid.js', 'utf8');
    p4Assert.ok(panel.includes('SynthStudioSidPlayer'), 'the panel creates the Player (plan 2b hook, plan 0 g)');
}
```

Insert `    await p4Wiring();` directly above `    // p4 checks end`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`

Expected: `AssertionError [ERR_ASSERTION]: the bundle carries the library before the player (npm run build:ui)` (the committed bundle still holds the 2b placeholders).

If it fails instead with `the panel creates the Player (plan 2b hook, plan 0 g)`, plan 2b did not ship the hook. Stop and report to the controller. Do not patch the panel.

- [ ] **Step 3: Implement**

`scripts/build-ui-bundles.js` needs no change. Check that no other agent has uncommitted SID part files. The bundle is built from the working tree, so their edits would leak into it:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --porcelain -- ui/js/desktop/apps/synth-studio-sid*.js ui/js/desktop/bundles/synth-studio-sid.bundle.js
```

Expected: no lines. If other `synth-studio-sid*` files show up, wait until their owner has committed, then continue.

Build:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui
```

Expected: among the output, `Built ui/js/desktop/bundles/synth-studio-sid.bundle.js (9 parts)`. Other bundles may be rewritten too. Leave them unstaged.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-registration.mjs; npm run check:ui
```

Expected:
- `synth-studio-sid: all checks passed`;
- the registration test passes (its own success line);
- `Checked ui/js/desktop/bundles/synth-studio-sid.bundle.js (9 parts)`.

If `check:ui` fails only on a bundle that is not SID (`Outdated …`), note it and continue (plan 0 section 4).

`p2bWiring`'s placeholder check skips the library and player parts once their placeholder marker line is gone, so it needs no change.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/bundles/synth-studio-sid.bundle.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: only these two files, `partial: false`, `truncated: false`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- ui/js/desktop/bundles/synth-studio-sid.bundle.js scripts/test-synth-studio-sid.mjs && git commit -m "build(sid): rebuild the SID bundle with the Player and its library" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/bundles/synth-studio-sid.bundle.js scripts/test-synth-studio-sid.mjs
```

Expected: `[main <sha>] build(sid): …`, 2 files changed.

---

### Task 4: Player strings in all 16 languages

**Files:**
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`: new keys directly after the last `synthStudio.` key (shared files)
- Modify: `scripts/test-synth-studio-sid.mjs` (shared file)
- Create (scratch, outside the repo): `C:\disposable\sid-studio\p4\sd-pl-i18n.json`, `C:\disposable\sid-studio\p4\merge-i18n.mjs`
- Test: `scripts/test-synth-studio-sid.mjs` (`p4I18nKeys`), Go i18n tests

- [ ] **Step 1: Write the failing test**

Check that the files are clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/lang/desktop; $LASTEXITCODE; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE
```

Expected: `0` and `0`. All 16 lang files carried another session's uncommitted changes when this plan was written. If the first value is not `0`, do not edit them: stop the task and report "Task 4 blocked: ui/lang/desktop is dirty".

Insert directly above `async function p4Player() {`:

```js
async function p4I18nKeys() {
    const src = ['ui/js/desktop/apps/synth-studio-sid-library.js', 'ui/js/desktop/apps/synth-studio-sid-player.js']
        .map((f) => p4Fs.readFileSync(f, 'utf8')).join('\n');
    const keys = [...new Set([...src.matchAll(/'(sd_pl_[a-z0-9_]+)'/g)].map((m) => m[1]))].sort();
    p4Assert.equal(keys.length, 66, 'player i18n keys: ' + keys.join(','));
    const holes = (s) => (String(s).match(/\{[a-z]+\}/g) || []).sort().join();
    const en = JSON.parse(p4Fs.readFileSync('ui/lang/desktop/en.json', 'utf8'));
    for (const lang of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
        const words = JSON.parse(p4Fs.readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'));
        for (const k of keys) {
            const text = String(words['synthStudio.' + k] || '');
            p4Assert.ok(text.trim(), lang + ' lacks synthStudio.' + k);
            p4Assert.equal(holes(text), holes(en['synthStudio.' + k]), lang + ' placeholders of ' + k);
        }
    }
}
```

Insert `    await p4I18nKeys();` directly above `    // p4 checks end`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`

Expected: `AssertionError [ERR_ASSERTION]: cs lacks synthStudio.sd_pl_addresses`.

If it reports a key count other than 66, the sources changed. Compare the listed keys with the 66 keys below before going on.

- [ ] **Step 3: Implement**

Run: `New-Item -ItemType Directory -Force C:\disposable\sid-studio\p4 | Out-Null`

Create `C:\disposable\sid-studio\p4\sd-pl-i18n.json` with one object per language. Keys are written without the `synthStudio.` prefix. Write literal characters such as `…`, `ä` and `ß`, never `\u` escapes. The `en` and `de` objects are exactly:

```json
{
"en": {
  "sd_pl_open": "Open",
  "sd_pl_upload": "Upload",
  "sd_pl_folder": "HVSC folder",
  "sd_pl_folder_title": "Choose a folder with SID tunes (for example the HVSC C64Music folder)",
  "sd_pl_prev": "Previous subtune",
  "sd_pl_next": "Next subtune",
  "sd_pl_play": "Play",
  "sd_pl_pause": "Pause",
  "sd_pl_stop": "Stop",
  "sd_pl_loop": "Loop",
  "sd_pl_export": "Export WAV",
  "sd_pl_open_editor": "Open in Editor",
  "sd_pl_drop": "Drop a SID tune here, or pick one from the lists.",
  "sd_pl_loading": "Opening {name}…",
  "sd_pl_exporting": "Exporting WAV…",
  "sd_pl_exported": "Saved {name}.",
  "sd_pl_err_format": "{name} could not be opened: {reason}",
  "sd_pl_err_engine": "The SID player engine could not be loaded. The rest of Synth Studio keeps working.",
  "sd_pl_err_read": "{name} could not be read.",
  "sd_pl_err_too_large": "{name} is larger than 1 MiB.",
  "sd_pl_err_export": "The WAV export failed.",
  "sd_pl_needs_c64": "This tune runs as a real C64 program (RSID or BASIC) and needs a full C64 environment with the KERNAL and BASIC ROMs. If it stays silent, the ROMs are missing or the tune is not supported.",
  "sd_pl_tunes": "SID tunes",
  "sd_pl_subtune": "Subtune",
  "sd_pl_voices": "Voices (click to mute)",
  "sd_pl_mute_voice": "Mute SID {sid} voice {voice}",
  "sd_pl_model": "SID model",
  "sd_pl_clock": "Clock",
  "sd_pl_auto": "Auto (from file)",
  "sd_pl_filter": "Filter",
  "sd_pl_digiboost": "Digi boost (8580)",
  "sd_pl_curve6581": "6581 filter curve",
  "sd_pl_range6581": "6581 filter range",
  "sd_pl_curve8580": "8580 filter curve",
  "sd_pl_seconds": "Length without database (s)",
  "sd_pl_title": "Title",
  "sd_pl_author": "Author",
  "sd_pl_released": "Released",
  "sd_pl_format": "Format",
  "sd_pl_addresses": "Load / init / play",
  "sd_pl_sids": "SID chips",
  "sd_pl_subtunes": "Subtunes",
  "sd_pl_duration": "Length",
  "sd_pl_file_used": "{file} (plays as {used})",
  "sd_pl_len_default": "{time} (no known length)",
  "sd_pl_stil": "STIL",
  "sd_pl_unknown": "unknown",
  "sd_pl_any": "any",
  "sd_pl_lists": "Tune lists",
  "sd_pl_classics": "Classics",
  "sd_pl_demos": "Demos",
  "sd_pl_folder_tab": "Folder",
  "sd_pl_recent": "Recent",
  "sd_pl_search": "Search",
  "sd_pl_classics_empty": "No classic tunes are installed yet.",
  "sd_pl_demos_empty": "No demo songs are installed yet.",
  "sd_pl_folder_empty": "Open a folder with SID tunes, for example your own HVSC copy.",
  "sd_pl_folder_none": "This folder has no SID tunes.",
  "sd_pl_recent_empty": "No recent files.",
  "sd_pl_recent_clear": "Clear list",
  "sd_pl_no_match": "Nothing matches the search.",
  "sd_pl_up": "Up one folder",
  "sd_pl_more": "{n} more not shown. Refine the search.",
  "sd_pl_hvsc_found": "HVSC found: song lengths for {n} tunes.",
  "sd_pl_hvsc_stil": "STIL comments loaded.",
  "sd_pl_hvsc_no_docs": "No DOCUMENTS/Songlengths.md5 found. Lengths use the seconds field."
},
"de": {
  "sd_pl_open": "Öffnen",
  "sd_pl_upload": "Hochladen",
  "sd_pl_folder": "HVSC-Ordner",
  "sd_pl_folder_title": "Ordner mit SID-Tunes wählen (zum Beispiel den HVSC-Ordner C64Music)",
  "sd_pl_prev": "Vorheriger Subtune",
  "sd_pl_next": "Nächster Subtune",
  "sd_pl_play": "Abspielen",
  "sd_pl_pause": "Pause",
  "sd_pl_stop": "Stopp",
  "sd_pl_loop": "Wiederholen",
  "sd_pl_export": "WAV exportieren",
  "sd_pl_open_editor": "Im Editor öffnen",
  "sd_pl_drop": "SID-Tune hier ablegen oder einen aus den Listen wählen.",
  "sd_pl_loading": "{name} wird geöffnet…",
  "sd_pl_exporting": "WAV wird exportiert…",
  "sd_pl_exported": "{name} gespeichert.",
  "sd_pl_err_format": "{name} konnte nicht geöffnet werden: {reason}",
  "sd_pl_err_engine": "Die SID-Player-Engine konnte nicht geladen werden. Der Rest von Synth Studio funktioniert weiter.",
  "sd_pl_err_read": "{name} konnte nicht gelesen werden.",
  "sd_pl_err_too_large": "{name} ist größer als 1 MiB.",
  "sd_pl_err_export": "Der WAV-Export ist fehlgeschlagen.",
  "sd_pl_needs_c64": "Dieser Tune läuft als echtes C64-Programm (RSID oder BASIC) und braucht eine vollständige C64-Umgebung mit den ROMs KERNAL und BASIC. Bleibt er stumm, fehlen die ROMs oder der Tune wird nicht unterstützt.",
  "sd_pl_tunes": "SID-Tunes",
  "sd_pl_subtune": "Subtune",
  "sd_pl_voices": "Stimmen (Klick schaltet stumm)",
  "sd_pl_mute_voice": "SID {sid}, Stimme {voice} stummschalten",
  "sd_pl_model": "SID-Modell",
  "sd_pl_clock": "Takt",
  "sd_pl_auto": "Automatisch (aus der Datei)",
  "sd_pl_filter": "Filter",
  "sd_pl_digiboost": "Digi-Boost (8580)",
  "sd_pl_curve6581": "6581-Filterkurve",
  "sd_pl_range6581": "6581-Filterbereich",
  "sd_pl_curve8580": "8580-Filterkurve",
  "sd_pl_seconds": "Länge ohne Datenbank (s)",
  "sd_pl_title": "Titel",
  "sd_pl_author": "Autor",
  "sd_pl_released": "Veröffentlicht",
  "sd_pl_format": "Format",
  "sd_pl_addresses": "Laden / Init / Play",
  "sd_pl_sids": "SID-Chips",
  "sd_pl_subtunes": "Subtunes",
  "sd_pl_duration": "Länge",
  "sd_pl_file_used": "{file} (spielt als {used})",
  "sd_pl_len_default": "{time} (Länge unbekannt)",
  "sd_pl_stil": "STIL",
  "sd_pl_unknown": "unbekannt",
  "sd_pl_any": "beliebig",
  "sd_pl_lists": "Tune-Listen",
  "sd_pl_classics": "Klassiker",
  "sd_pl_demos": "Demos",
  "sd_pl_folder_tab": "Ordner",
  "sd_pl_recent": "Zuletzt",
  "sd_pl_search": "Suchen",
  "sd_pl_classics_empty": "Noch keine klassischen Tunes installiert.",
  "sd_pl_demos_empty": "Noch keine Demo-Songs installiert.",
  "sd_pl_folder_empty": "Einen Ordner mit SID-Tunes öffnen, zum Beispiel die eigene HVSC-Kopie.",
  "sd_pl_folder_none": "Dieser Ordner enthält keine SID-Tunes.",
  "sd_pl_recent_empty": "Keine zuletzt geöffneten Dateien.",
  "sd_pl_recent_clear": "Liste leeren",
  "sd_pl_no_match": "Nichts passt zur Suche.",
  "sd_pl_up": "Eine Ebene höher",
  "sd_pl_more": "{n} weitere nicht angezeigt. Suche verfeinern.",
  "sd_pl_hvsc_found": "HVSC gefunden: Songlängen für {n} Tunes.",
  "sd_pl_hvsc_stil": "STIL-Kommentare geladen.",
  "sd_pl_hvsc_no_docs": "Keine DOCUMENTS/Songlengths.md5 gefunden. Längen kommen aus dem Sekundenfeld."
}
}
```

Then add the objects `cs`, `da`, `el`, `es`, `fr`, `hi`, `it`, `ja`, `nl`, `no`, `pl`, `pt`, `sv` and `zh`. Each has exactly these 66 keys, with real translations, never English copies. Rules:
- Keep the placeholders `{name}`, `{reason}`, `{sid}`, `{voice}`, `{time}`, `{n}`, `{file}` and `{used}` unchanged. The merge script refuses changed placeholders.
- Keep these names as they are: `SID`, `HVSC`, `STIL`, `C64`, `C64Music`, `KERNAL`, `BASIC`, `RSID`, `PAL`, `NTSC`, `WAV`, `MiB`, `6581`, `8580`, `DOCUMENTS/Songlengths.md5`, `Synth Studio`.
- `Subtune`, `Format`, `Filter`, `Demos` and `Pause` may stay only where the language really uses the loanword.
- Hindi, Japanese, Chinese and Greek use their own script around the kept names.

Create `C:\disposable\sid-studio\p4\merge-i18n.mjs`:

```js
// SPDX-License-Identifier: MIT
// Merges {lang: {key: text}} (keys without the synthStudio. prefix) into ui/lang/desktop/<lang>.json.
// New keys go directly after the last existing synthStudio.* key (plan 0 section 4); keys that already
// exist are updated in place. Refuses a file that does not round-trip through JSON.stringify(obj, null, 2),
// so the existing formatting is kept byte for byte apart from the merged keys.
import fs from 'node:fs';
import path from 'node:path';

const [dataPath, langDir] = process.argv.slice(2);
if (!dataPath || !langDir) throw new Error('usage: node merge-i18n.mjs <data.json> <ui/lang/desktop>');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const PREFIX = 'synthStudio.';
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const keys = Object.keys(data.en || {});
if (!keys.length) throw new Error('no English keys');
const holes = (s) => (String(s).match(/\{[a-z]+\}/g) || []).sort().join();
for (const lang of LANGS) {
  const add = data[lang];
  if (!add) throw new Error('missing language ' + lang);
  for (const k of keys) {
    if (typeof add[k] !== 'string' || !add[k].trim()) throw new Error(lang + ' lacks ' + k);
    if (holes(add[k]) !== holes(data.en[k])) throw new Error(lang + ' changes the placeholders of ' + k);
  }
  for (const k of Object.keys(add)) if (!keys.includes(k)) throw new Error(lang + ' has an extra key ' + k);
  const same = lang === 'en' ? [] : keys.filter((k) => add[k] === data.en[k]);
  if (same.length) console.log(lang + ' equals English for: ' + same.join(', '));
}
for (const lang of LANGS) {
  const file = path.join(langDir, lang + '.json');
  const raw = fs.readFileSync(file, 'utf8');
  const obj = JSON.parse(raw);
  const nl = raw.endsWith('\n') ? '\n' : '';
  if (JSON.stringify(obj, null, 2) + nl !== raw) throw new Error(file + ' does not round-trip; refusing to rewrite it');
  const words = data[lang];
  const entries = Object.entries(obj).map(([k, val]) => [k, k.startsWith(PREFIX) && has(words, k.slice(PREFIX.length)) ? words[k.slice(PREFIX.length)] : val]);
  let last = -1;
  entries.forEach(([k], i) => { if (k.startsWith(PREFIX)) last = i; });
  const fresh = keys.filter((k) => !has(obj, PREFIX + k)).map((k) => [PREFIX + k, words[k]]);
  const out = last < 0 ? entries.concat(fresh) : entries.slice(0, last + 1).concat(fresh, entries.slice(last + 1));
  fs.writeFileSync(file, JSON.stringify(Object.fromEntries(out), null, 2) + nl);
}
console.log('merged ' + keys.length + ' keys into ' + LANGS.length + ' files');
```

Merge:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\sid-studio\p4\merge-i18n.mjs C:\disposable\sid-studio\p4\sd-pl-i18n.json ui/lang/desktop
```

Expected: possibly a few `<lang> equals English for: sd_pl_stil, …` review lines, then `merged 66 keys into 16 files`. Each key a review line names must be translated, unless it is `sd_pl_stil` or a real loanword in that language. Fix those in the data file and re-run.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-registration.mjs
```

Expected: `synth-studio-sid: all checks passed`, and the registration test passes (synthStudio key parity).

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)(TestTranslations_AllKeysPresentInAllLanguages|TestTranslations_AllJSONFilesParse|TestTranslations_NoNestedStructures|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_JS_HardcodedUIToasts)' -count=1 -v
```

Expected: 5 `--- PASS` lines and `ok`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: only these 17 files, `partial: false`, `truncated: false`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- ui/lang/desktop scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): Player strings in all 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-sid.mjs
```

Expected: `[main <sha>] feat(sid): Player strings …`, 17 files changed.

---

### Task 5: Player styles

**Files:**
- Modify: `ui/css/desktop-app-synth-studio-sid.css`: directly below `/* ---- plan 4: player ---- */` and above `/* ---- plan 6: menus ---- */`, both created by plan 2b (shared file)
- Modify: `scripts/test-synth-studio-sid.mjs` (shared file)
- Test: `scripts/test-synth-studio-sid.mjs` (`p4Css`)

- [ ] **Step 1: Write the failing test**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/css/desktop-app-synth-studio-sid.css; $LASTEXITCODE; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE; Select-String -Path ui\css\desktop-app-synth-studio-sid.css -Pattern '/\* ---- plan (4|6)'
```

Expected: `0`, `0`, and the two section header lines.

Insert directly above `async function p4Player() {`. The `[hidden]` overrides matter: without them `display:flex` keeps the hidden list tabs and the Open in Editor key visible.

```js
async function p4Css() {
    const css = p4Fs.readFileSync('ui/css/desktop-app-synth-studio-sid.css', 'utf8').replace(/\r\n/g, '\n');
    const start = css.indexOf('/* ---- plan 4: player ---- */');
    const end = css.indexOf('/* ---- plan 6: menus ---- */');
    p4Assert.ok(start >= 0 && end > start, 'plan 2b section headers');
    const part = css.slice(start, end);
    for (const sel of ['.ss-sd-player {', '.ss-sd-pl-main {', '.ss-sd-pl-item {', '.ss-sd-pl-mute[aria-pressed="true"]', '.ss-sd-pl-list[hidden]', '.ss-sd-pl-key[hidden]', '.ss-sd-pl-note[hidden]', '.ss-sd-player[data-sd-drop="1"]']) {
        p4Assert.ok(part.includes(sel), 'plan 4 CSS lacks ' + sel);
    }
    p4Assert.ok(!/\.cc-/.test(part), 'plan 4 CSS uses ss-sd-* classes only');
}
```

Insert `    await p4Css();` directly above `    // p4 checks end`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`

Expected: `AssertionError [ERR_ASSERTION]: plan 4 CSS lacks .ss-sd-player {`.

- [ ] **Step 3: Implement**

Insert directly below the line `/* ---- plan 4: player ---- */`. The `--ss-*` tokens come from `.ss-app` in `ui/css/desktop-app-synth-studio-modern.css` lines 10-55.

```css
.ss-sd-player { display: flex; flex-direction: column; gap: 10px; flex: 1 1 auto; min-height: 0; height: 100%; padding: 10px 12px; color: var(--ss-ink); }
.ss-sd-pl-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ss-sd-pl-key, .ss-sd-pl-tab, .ss-sd-pl-mute, .ss-sd-pl-clear {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 30px; padding: 0 12px; border: 0;
  border-radius: var(--ss-key-radius); color: var(--ss-ink); font: 600 11px/1 var(--ss-label-font); letter-spacing: .06em;
  text-transform: uppercase; background: var(--ss-key); box-shadow: var(--ss-key-shadow); cursor: pointer;
}
.ss-sd-pl-key:hover:not(:disabled), .ss-sd-pl-tab:hover, .ss-sd-pl-mute:hover:not(:disabled), .ss-sd-pl-clear:hover { background: var(--ss-key-hover); }
.ss-sd-pl-key:disabled, .ss-sd-pl-mute:disabled { opacity: .45; cursor: default; }
.ss-sd-pl-key.is-on, .ss-sd-pl-tab[aria-selected="true"] { color: var(--ss-phosphor); background: var(--ss-key-sel); box-shadow: var(--ss-key-pressed); }
.ss-sd-pl-led { width: 7px; height: 7px; border-radius: 50%; background: #2a3036; box-shadow: inset 0 1px 1px rgba(0, 0, 0, .7); }
.ss-sd-pl-key.is-on .ss-sd-pl-led { background: var(--ss-phosphor); box-shadow: 0 0 6px var(--ss-phosphor-glow); }
.ss-sd-pl-sep { width: 1px; align-self: stretch; margin: 2px 4px; background: var(--ss-cut); box-shadow: 1px 0 0 var(--ss-rim); }
.ss-sd-pl-check, .ss-sd-pl-field {
  display: inline-flex; align-items: center; gap: 6px; color: var(--ss-ink-soft);
  font: 600 11px/1 var(--ss-label-font); letter-spacing: .05em; text-transform: uppercase;
}
.ss-sd-player select, .ss-sd-player input[type="number"], .ss-sd-pl-search {
  min-height: 28px; padding: 0 8px; color: var(--ss-ink); background: var(--ss-well-bg); border: 1px solid #000;
  border-radius: 4px; box-shadow: var(--ss-well-in); font: 12px/1 var(--ss-mono-font); text-transform: none;
}
.ss-sd-player select { max-width: 220px; }
.ss-sd-player input[type="number"] { width: 72px; }
.ss-sd-player select:disabled { opacity: .5; }
.ss-sd-pl-status { min-height: 18px; margin: 0; color: var(--ss-phosphor-dim); font: 12px/1.4 var(--ss-mono-font); }
.ss-sd-pl-status[data-tone="error"] { color: var(--ss-red); }
.ss-sd-pl-main { display: flex; flex-wrap: wrap; align-items: stretch; gap: 10px; flex: 1 1 0; min-height: 0; }
.ss-sd-pl-side, .ss-sd-pl-panel {
  display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; padding: 10px; overflow: auto;
  border-radius: 8px; background: var(--ss-glass), var(--ss-panel); box-shadow: var(--ss-edge);
}
.ss-sd-pl-side { flex: 1 1 220px; max-width: 320px; }
.ss-sd-pl-deck { flex: 3 1 360px; }
.ss-sd-pl-infopanel { flex: 1 1 240px; max-width: 360px; }
.ss-sd-pl-lib { display: flex; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 0; }
.ss-sd-pl-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
.ss-sd-pl-tab { min-height: 26px; padding: 0 9px; font-size: 10.5px; }
.ss-sd-pl-search { width: 100%; box-sizing: border-box; }
.ss-sd-pl-crumbs { display: flex; flex-wrap: wrap; gap: 2px 4px; font: 11px/1.4 var(--ss-mono-font); }
.ss-sd-pl-crumb { padding: 1px 3px; border: 0; background: none; color: var(--ss-phosphor-dim); font: inherit; cursor: pointer; }
.ss-sd-pl-crumb:hover { color: var(--ss-phosphor); text-decoration: underline; }
.ss-sd-pl-crumb + .ss-sd-pl-crumb::before { content: "/"; margin-right: 4px; color: var(--ss-ink-faint); }
.ss-sd-pl-list { display: flex; flex-direction: column; gap: 2px; flex: 1 1 0; min-height: 140px; overflow: auto; }
.ss-sd-pl-item {
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; padding: 5px 8px; border: 0;
  border-radius: 4px; background: transparent; color: var(--ss-ink); text-align: left; cursor: pointer;
}
.ss-sd-pl-item:hover, .ss-sd-pl-item:focus-visible { background: var(--ss-ghost); outline: none; }
.ss-sd-pl-item b { color: var(--ss-phosphor); font: 400 12px/1.3 var(--ss-mono-font); overflow-wrap: anywhere; }
.ss-sd-pl-item small { color: var(--ss-ink-faint); font: 10.5px/1.3 var(--ss-mono-font); overflow-wrap: anywhere; }
.ss-sd-pl-item[data-sd-pl-dir] b { color: var(--ss-amber); }
.ss-sd-pl-empty { margin: 6px 4px; color: var(--ss-ink-faint); font: 12px/1.4 var(--ss-mono-font); }
.ss-sd-pl-clear { align-self: flex-start; min-height: 24px; margin-top: 6px; padding: 0 9px; font-size: 10px; }
.ss-sd-pl-readout {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px;
  border-radius: 6px; background: var(--ss-screen); box-shadow: var(--ss-well-in);
}
.ss-sd-pl-readout [data-sd-pl="time"] { color: var(--ss-phosphor); font: 22px/1 var(--ss-mono-font); text-shadow: 0 0 8px var(--ss-phosphor-glow); }
.ss-sd-pl-mutes { display: flex; flex-wrap: wrap; gap: 4px; }
.ss-sd-pl-mute { min-width: 38px; min-height: 26px; padding: 0 8px; font-family: var(--ss-mono-font); letter-spacing: 0; }
.ss-sd-pl-mute[aria-pressed="true"] { color: var(--ss-red); background: var(--ss-key-sel); box-shadow: var(--ss-key-pressed); text-decoration: line-through; }
.ss-sd-pl-regs:empty { display: none; }
.ss-sd-pl-settings { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px 14px; align-items: center; }
.ss-sd-pl-slider input[type="range"] { flex: 1 1 auto; min-width: 70px; accent-color: var(--ss-phosphor); }
.ss-sd-pl-slider output { min-width: 3em; color: var(--ss-phosphor); font: 11px/1 var(--ss-mono-font); text-align: right; }
.ss-sd-pl-info { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin: 0; font-size: 12px; }
.ss-sd-pl-info dt { color: var(--ss-ink-faint); font: 600 10.5px/1.5 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; }
.ss-sd-pl-info dd { margin: 0; overflow-wrap: anywhere; color: var(--ss-phosphor); font-family: var(--ss-mono-font); }
.ss-sd-pl-note {
  margin: 0; padding: 6px 8px; border-left: 3px solid var(--ss-amber); border-radius: 3px; color: var(--ss-amber);
  background: rgba(255, 180, 84, .08); font: 12px/1.4 var(--ss-mono-font);
}
.ss-sd-pl-infopanel h4 { margin: 4px 0 0; color: var(--ss-ink-faint); font: 600 10.5px/1 var(--ss-label-font); letter-spacing: .09em; text-transform: uppercase; }
.ss-sd-pl-stil { max-height: 260px; margin: 0; overflow: auto; white-space: pre-wrap; color: var(--ss-ink-soft); font: 11px/1.45 var(--ss-mono-font); }
.ss-sd-pl-key[hidden], .ss-sd-pl-list[hidden], .ss-sd-pl-crumbs[hidden], .ss-sd-pl-note[hidden], .ss-sd-pl-stil[hidden], .ss-sd-pl-infopanel h4[hidden] { display: none; }
.ss-sd-player[data-sd-drop="1"] { outline: 2px dashed var(--ss-phosphor-dim); outline-offset: -4px; }
```

The layout is narrow-window safe: `.ss-sd-pl-main` wraps (flex-wrap), so the three columns stack in small windows without viewport media queries, the same as the Tracker Player.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1 -v
```

Expected: `synth-studio-sid: all checks passed`; 1 `--- PASS` line and `ok`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/css/desktop-app-synth-studio-sid.css scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: only these two files, `partial: false`, `truncated: false`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- ui/css/desktop-app-synth-studio-sid.css scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): Player styles" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/css/desktop-app-synth-studio-sid.css scripts/test-synth-studio-sid.mjs
```

Expected: `[main <sha>] feat(sid): Player styles`, 2 files changed.

---

### Task 6: Browser-test extension

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go`: the plan 4 block goes directly above `	// ---- SID end ----`. Plan 2b's SID section follows `// ---- Tracker end ----`, currently line 723 (shared file).
- Test: the same file (`TestDesktopSynthStudioBrowser`, run by the controller only)

- [ ] **Step 1: Write the failing test**

GitNexus and the clean check first:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .; Select-String -Path ui\*.go -Pattern 'TestDesktopSynthStudioBrowser\('; git diff --quiet -- ui/desktop_synth_studio_browser_test.go; $LASTEXITCODE; Select-String -Path ui\desktop_synth_studio_browser_test.go -Pattern '// ---- SID'
```

Expected:
- impact shows no callers (a test entry point), LOW or `UNKNOWN`;
- the text search finds only the definition;
- `0`;
- the `// ---- SID ----` and `// ---- SID end ----` lines.

Report the risk.

Insert this block directly above the line `	// ---- SID end ----` (Go source, tab-indented):

```go
	// Plan 4: the Player opens a .sid that goatexport.wasm exported from an editor song at runtime,
	// libsidplayfp plays it, and the player's own analyser peak proves the signal (plan 0 h).
	{
		for _, asset := range []string{"/js/vendor/sid/sidplay.wasm", "/js/vendor/sid/goatexport.wasm", "/js/desktop/apps/synth-studio-sid-worker.js"} {
			res, err := http.Get(srv.URL + asset)
			if err != nil {
				t.Fatalf("GET %s: %v", asset, err)
			}
			res.Body.Close()
			if res.StatusCode != http.StatusOK {
				t.Fatalf("GET %s: status %d", asset, res.StatusCode)
			}
		}
		sdPlWait := func(name, cond string) {
			t.Helper()
			check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+30000;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,50))}return ok()}`)
		}
		check("the player and its library are in the SID bundle", `()=>typeof SynthStudioSidPlayer==='object'&&typeof SynthStudioSidPlayer.create==='function'&&SynthStudioSidPlayer.MAX_SECONDS===900&&typeof SynthStudioSidLibrary==='object'`)
		page.MustElement("[data-work-tab=sid]").MustClick()
		sdPlWait("the SID panel is ready", `!!document.querySelector('.ss-sd[data-sd-ready]')`)
		page.MustEval(`async()=>{
			const M=SynthStudioSidModel,s=M.emptySong();
			s.name='P4 export';
			Object.assign(s.instruments[1],{ad:0,sr:0xF0,wave:1,name:'saw'});
			s.tables[0].left[0]=0x21;s.tables[0].right[0]=0;s.tables[0].left[1]=0xFF;s.tables[0].right[1]=0;
			s.patterns[0][0]=0x90;s.patterns[0][1]=1;
			const sid=await SynthStudioSidHost.renderer().exportSong({bytes:M.serialize(s),format:'sid',settings:M.DEFAULT_SETTINGS});
			if(!SynthStudioSidAbi.isSidBytes(sid))throw new Error('the export is not a PSID/RSID file');
			await synthInstance().sid().openBytes(sid,'p4-export.sid',{view:'player'});
		}`)
		sdPlWait("the player opens the exported tune", `document.querySelector('.ss-sd-player').dataset.sdPlState==='paused'`)
		check("the info panel shows the exported PSID", `()=>{const p=document.querySelector('.ss-sd-player'),q=k=>p.querySelector('[data-sd-pl-info='+k+']').textContent;return document.querySelector('.ss-sd').dataset.sdView==='player'&&q('title')==='P4 export'&&q('format').includes('PSID')&&q('subtunes')==='1'&&q('sids')==='1'&&p.querySelector('[data-sd-action=pl-open-editor]').hidden}`)
		page.MustEval(`()=>{const b=document.querySelector('.ss-sd-player [data-sd-action=pl-loop]');if(b.getAttribute('aria-pressed')!=='true')b.click()}`)
		page.MustElement(".ss-sd-player [data-sd-action=pl-play]").MustClick()
		sdPlWait("the exported tune is audible in the player", `document.querySelector('.ss-sd-player').dataset.sdPeak==='1'&&document.querySelector('.ss-sd-player').dataset.sdPlState==='playing'`)
		page.MustElement(".ss-sd-player [data-sd-action=pl-stop]").MustClick()
		sdPlWait("stop ends player playback", `document.querySelector('.ss-sd-player').dataset.sdPlState==='paused'`)
		check("the Classics list shows tunes or its empty note", `()=>{const l=document.querySelector('.ss-sd-player [data-sd-pl-list=classics]');return !!l&&(l.querySelectorAll('[data-sd-hvsc-item]').length>0||!!l.querySelector('.ss-sd-pl-empty'))}`)
		page.MustElement(".ss-sd [data-sd-action=view-editor]").MustClick()
		sdPlWait("the editor view is back", `document.querySelector('.ss-sd').dataset.sdView==='editor'`)
		check("the player check leaves no browser errors", `()=>fixtureErrors.length===0`)
	}
```

The song is 1 sawtooth note (wave table `$21`, then the `$FF $00` stop). Instrument 1 has sustain F. GoatTracker's relocator writes the song name as the PSID title (`greloc.c` lines 1596-1680, header strings at 1662), so the title check proves that the export reached the Player unchanged.

- [ ] **Step 2: Run it and see it fail**

The behavioural run is the controller's. Here, only check that the test compiles:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; gofmt -l ui/desktop_synth_studio_browser_test.go; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui
```

Expected: no output from `gofmt -l` and no output from `go vet`. If `gofmt -l` lists the file, run `gofmt -w ui/desktop_synth_studio_browser_test.go` and check again.

- [ ] **Step 3: Implement**

Tasks 1-5 are the implementation, so there is no new product code here. Run the guards that must stay green:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; npm run check:ui; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)(TestShippedWebAssetsLoadNothingExternal|TestTranslations_AllKeysPresentInAllLanguages|TestTranslations_AllJSONFilesParse)' -count=1 -v
```

Expected:
- `synth-studio-sid: all checks passed`;
- `Checked ui/js/desktop/bundles/synth-studio-sid.bundle.js (9 parts)`;
- 3 `--- PASS` lines and `ok`.

- [ ] **Step 4: Run it and see it pass**

Controller runs:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m
```

Expected: `ok  	github.com/…/ui`.

Known failure shapes and their fixes:
- `context deadline exceeded` after the SID section has started: the shared page deadline (`Timeout(300 * time.Second)`, line 52) is too short now that SID adds 2-3 wasm boots. Change it to `Timeout(420 * time.Second)` and update the comment above it. This changes another plan's line, so report it.
- `the player opens the exported tune` times out with state `error`: read the status line (`document.querySelector('.ss-sd-player [data-sd-pl=status]').textContent`). Code 10 means the Worker could not boot `sidplay.wasm`, which is a plan 2a host problem: report it.
- `the exported tune is audible` times out while the state is `playing`: the AudioContext may be suspended. The real click on `pl-play` should resume it through the panel's gesture handler (plan 2b, as in the Tracker). Report it to the controller and do not add a workaround to the Player.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/desktop_synth_studio_browser_test.go; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: only `ui/desktop_synth_studio_browser_test.go` (`TestDesktopSynthStudioBrowser`), `partial: false`, `truncated: false`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- ui/desktop_synth_studio_browser_test.go && git commit -m "test(sid): browser check for the Player with a runtime-exported tune" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/desktop_synth_studio_browser_test.go
```

Expected: `[main <sha>] test(sid): browser check …`, 1 file changed.

---

## Self-review

**Spec coverage (spec section → task):**

| Spec | Covered by |
|---|---|
| 6: formats PSID v1-v4, RSID, 2SID/3SID, MUS/STR, PRG, P00 | Task 2: `open()` validates through `renderer().info` and pairs MUS/STR with `pairMusStr`/`partnerFor` (Task 1). Extensions come from `manifest.engines.sidplay.extensions` with a fallback list (Task 1). Mutes cover up to 3 SIDs (Task 2). |
| 6: ROMs passed on every load | Host/worklet (plan 2a). The Player reports missing ROMs (`romsMissing` from `host.assets('sidplay').roms`) through the C64 note (Task 2). |
| 6: info panel (title, author, released, format and version, addresses, model and clock from the header, SIDs, subtunes, current subtune, duration) | Task 2: `renderInfo`, `renderSubtunes`, `renderDuration`. The version comes from `parseSidHeader`. |
| 6: STIL (shipped tunes, user `DOCUMENTS/STIL.txt`) | Task 1: `stilText`, `loadDocuments`, `resolveTune`. Task 2: STIL `<pre>`. |
| 6: song lengths (shipped → `Songlengths.md5` → duration field, default 3 min, max 15) | Task 1: `resolveTune` and `p4EngineMd5` (engine MD5 = database key). Task 2: `lengthMsFor`, the `seconds` field, LENGTH_MS handling. |
| 6: transport (play, pause, stop, prev/next/list, no seek, loop) | Task 2: `play`/`pause`/`stop`/`selectSubtune`/`setLoop`, Space and ArrowLeft/Right. Task 6: browser run. |
| 6: settings (model, clock, curves, digi boost, mutes; plus FILTER and RANGE_6581 from plan 0 a) | Task 2: `settingsCtl`, control handlers, `toggleMute`, prefs storage. |
| 6: register view + oscilloscope, SID selector | Task 2: `attachRegs` uses plan 3's `SynthStudioSidRegs` in `[data-sd-pl-regs]` and calls `setSidCount`. |
| 6: HVSC browser (open folder, C64Music detection, composers and tunes, search by file name/author/title with headers on demand, `DOCUMENTS/`, plain folder fallback) | Task 1: `openFolder`, `hvscRootOf`, `readHeaders`, `renderFolderSearch`, `searchPaths`, `loadDocuments`. |
| 6: Classics and Demos lists | Task 1: `renderClassics`, `renderDemos`, empty states until plan 5. Task 6: list check. |
| 6: WAV export (current subtune, song length, max 15 min) | Task 2: `exportWav` (Worker `render`, `exportName`). |
| 6: Open in Editor only for own demos | Task 1: demo match by `sha256Sid`. Task 2: `openInEditor`, SHA-256 with fallback; the button is hidden otherwise (Task 6 checks `hidden`). |
| 6: recent files (paths only, 20) | `files.recent` (plan 2a). Task 1: Recent tab. Task 2: `files.recent.add`. |
| 11: corrupt file (name + reason, nothing else changes) | Task 2: Worker validation before the live load, `sd_pl_err_format {name, reason}`. |
| 11: RSID/BASIC that fails → silence plus the "full C64 environment" note | Task 2: `SILENCE_MS` watch and `renderNote` (`sd_pl_needs_c64`). |
| 11: HVSC folder without the documents | Task 1: `sd_pl_hvsc_no_docs`; lengths fall back, STIL stays hidden. |
| 12: browser (Player plays and has signal) | Task 6. The shipped HVSC tune check is plan 6's (plan 0 h). |
| 12: guards | Tasks 4-6: i18n tests, `TestShippedWebAssetsLoadNothingExternal`, `go vet ./ui`, `check:ui`. |
| Plan 0 h: DOM, storage key, CSS section, `sd_pl_*` keys | Tasks 2, 4, 5. |

**Placeholder scan:** done. There is no "TBD", "TODO", "similar to", or unshown code. Two steps are conditional, and both give complete code and commands: the 2a files fix in Task 1 Step 4, and the page deadline in Task 6. The 14 non-English translation objects are produced by the implementer under explicit rules, following the tracker plan 4 precedent, and the merge script enforces completeness and placeholders.

**Name consistency:** checked against plan 0.
- Globals: `SynthStudioSidPlayer`, `SynthStudioSidRegs`, `SynthStudioSidHost`, `SynthStudioSidModel`, `SynthStudioSidAbi`.
- Owner and engine: `'player'`/`sidplay`.
- Actions: `pl-open … pl-open-editor`.
- `[data-sd-pl=subtune|model|clock|curve6581|range6581|curve8580|digiboost|seconds|search]`, `[data-sd-pl-info=…|stil]`, `[data-sd-pl-mute="<sid>:<voice>"]`, `[data-sd-pl-list=…]`, `[data-sd-hvsc-item]`, `[data-sd-pl-regs]`.
- `data-sd-pl-state` values `idle|loading|playing|paused|ended|error`, `data-sd-peak`.
- Storage key `aurago:synth-studio:sid-player:1`.
- CSS section header and `ss-sd-*` only.
- Node section `p4Player`.
- Statics `MAX_SECONDS = 900`, `DEFAULT_SECONDS = 180`.
- The test key regex and the 66 keys match the sources: 21 keys in the library, 47 in the player, 2 shared (`sd_pl_err_read`, `sd_pl_err_too_large`).

## Notes for the controller

1. **New file and bundle part (deviation).**
   - The Player is about 1,090 lines in total. To stay under the 800-line rule it is split into `synth-studio-sid-player.js` (about 650 lines) and `synth-studio-sid-library.js` (about 440 lines, global `SynthStudioSidLibrary`, new in plan 4).
   - Controller decision: plan 2b ships the library placeholder and lists it before the player part (the bundle has 9 parts), so this plan does not edit `scripts/build-ui-bundles.js`.
   - Until Task 3 lands, the Player falls back to `noLibrary()`: it plays files but shows no side lists.
   - If `p2bWiring` asserts the exact SID part list, Task 3 adds the library entry there and reports it.

2. **Contracts added (new in plan 4).**
   - `SynthStudioSidLibrary.create(viewCtx, container, {open, say, prefs, savePrefs, changed})` → `{el, ready, render, resolve, extensions, uploadAccept, hvscPathFor, partnerFor, openFolder, pickFolder, recentChanged, dispose}`, plus `helpers`.
   - Player `open()` also takes `opts.companion` (`{name, bytes, path?}`) and `opts.shipped` (an index entry). Player statics `PREFS_KEY` and `helpers`.
   - DOM:
     - `[data-sd-pl=status|time|filter]`;
     - `[data-sd-pl-side]`, `[data-sd-pl-mutes]`, `[data-sd-pl-out]`, `[data-sd-pl-note]`, `[data-sd-pl-stil-title]`;
     - library: `[data-sd-pl-tab]`, `[data-sd-pl-crumbs]`, `[data-sd-pl-crumb]`, `[data-sd-pl-dir]`, `[data-sd-pl-demo]`, `[data-sd-pl-recent]`, `[data-sd-pl-recent-clear]`;
     - CSS classes `ss-sd-pl-*`.
   - Prefs fields `filter` (the FILTER control; the spec lists none, but plan 0 a has it) and `tab`, on top of plan 0's list.
   - i18n placeholders `{file}` and `{used}` (`sd_pl_file_used`).
   - Plan 6's `pl-send-arrange` can use `player.current()` (`{bytes, name, subtune, info, lengthMs}`). The length is the shipped length, then the user database, then the seconds field, as plan 0 g "Length" asks.

3. **Files contract mismatch (affects plan 2a).**
   - Plan 0 g says `list` maps `{files:[{name, path, is_dir}]}`.
   - The server sends `type: "directory"|"file"` and no `is_dir` (`internal/desktop/types.go` 143-156; the Tracker already handles `type` in `synth-studio-tracker-files.js` 215-216).
   - Task 1's `p4FilesContract` catches this. If it fails, Task 1 replaces `list` and `pickFolder` in `synth-studio-sid-files.js` (a 2a file), with an impact step, and reports it.

4. **`pickFolder` result shape confirmed**, as plan 0 asks:
   - `file-dialog-runtime.js` 184-188: `multiple` turns the mode into `open-files`.
   - Line 199: `isFolder`.
   - Lines 426-430: `{canceled:false, path, folder:{path, name}}`; a cancel resolves `{canceled:true}`.
   - `ctx.openFileDialog` maps to it at `menus-and-routing.js` 727.

5. **Unverified facts.**
   - `host.fetchBytes(url)` is assumed to add the version itself, as the Tracker's does (`synth-studio-tracker-host.js` 52-56). The Player passes unversioned `ASSETS.hvsc`/`ASSETS.demos` URLs.
   - `v.fmt(key, vars)` is used for placeholders, with `tr(key, vars)` as the fallback.
   - The HVSC `Songlengths.md5` path comment above each entry is used for the HVSC-wide search and for finding STIL by MD5. It could not be checked against a local HVSC copy. If a release lacks those comments, lengths still work by MD5; only the global search and the STIL lookup for files outside the folder stay empty.
   - `Model.parseSonglengths` is assumed to skip the `[Database]` line. `p4EngineMd5` exercises this, and a failure there belongs to plan 2a.

6. **Behaviour choices.**
   - End detection uses the snapshot's `ended` flag (no `ended` event was added to the panel).
   - A stopped, loaded tune shows `data-sd-pl-state="paused"`, because plan 0's state list has no `stopped`.
   - Leaving the Player view stops playback, as the Tracker does.
   - A LENGTH_MS change (seconds field, late database load) restarts the position, so it is deferred while playing.
   - MODEL/CLOCK/DIGI_BOOST changes restart the subtune (engine behaviour, plan 0 a).
   - WAV export ignores voice mutes, because the Worker has no mute.

7. **Open in Editor** relies on the panel's `openBytes` confirm before a modified song is replaced (plan 2b `confirmReplace`, which also covers a restored draft); the Player asks nothing itself, so the user sees one prompt (controller fix after the cross-plan review).

8. **SHA-256** for the demo match uses `crypto.subtle` when present, with a pure-JS fallback adapted from `pixel-ora.js` 654-715, because `crypto.subtle` is missing on plain-HTTP origins. `p4PlayerHelpers` checks it against `node:crypto`.

9. **Plan 3 dependency.** The register view appears only when `SynthStudioSidRegs` exists (plan 3). Before that, `[data-sd-pl-regs]` stays empty and hidden (`:empty`).

10. **Browser test.**
    - Plan 4 adds about 2 wasm boots, an export and a playback. The shared page deadline is still 300 s (line 52). Task 6 gives the exact change to 420 s if the controller's run times out.
    - The spec 12 step "play a shipped HVSC tune" stays with plan 6 (plan 0 h).

11. **Translations.** The plan gives `en` and `de` in full. The other 14 languages are written by the implementer under explicit rules, as in tracker plan 4. `merge-i18n.mjs` and `p4I18nKeys` enforce that every key is present and that placeholders are unchanged.

12. **Shared files still blocked.** The 16 lang files are dirty from another session at the time of writing. Task 4 stops and reports if they still are.