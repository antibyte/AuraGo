# WasBas Handbook — Part M4b: build changes for the content round

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Get the handbook build ready for the content round M5–M9 (Part 0 §20.2):
- Chapter tasks build without the PDF (`--no-pdf`).
- Chapter tasks stay green while coverage is `partial`, even with a stale PDF or links to chapters that do not exist yet.
- The window's PDF button opens the committed book on GitHub, and `.pdf` leaves the asset pack.
- The print book embeds a static Inter as real TrueType fonts instead of about 80 Type 3 subsets.
- Examples can hold keys, so `KeyDown` examples show a held key in both the Go check and the screenshot.

**Architecture:**
- **B1 (`build.mjs`, `fresh_test.go`):**
  - `--no-pdf` runs the screenshot stage but never loads `pdf.mjs`.
  - `writeBuildInfo` records `images` and keeps the committed `pdf` entry.
  - `--check` and `TestFresh` split their findings into errors and warnings. A differing `pdf.inputHash` is a warning while `manual.json` says `"coverage": "partial"` and an error with `"complete"`.
  - Missing screenshots, a missing `pdf` entry and a PDF whose bytes differ from its own record stay errors.
- **B2 (`markdown.mjs`, `render-html.mjs`):**
  - `buildManual` already receives the parsed `manual` from `ctx.manual` (`render-html.mjs:259-269`, `build.mjs:111`). It passes `pendingLinks = manual.coverage === 'partial'` to `renderChapter`.
  - The `wbm_xref` render rule renders an unresolved target of anchor or name form as plain text and records `{file, line, target}`.
  - `buildManual` turns the records into one `pending link <target> (<file>:<line>)` line per distinct target, and `renderHtml` logs them through `ctx.log`.
- **B3 (window, asset pack):**
  - `PDF_URL` becomes the GitHub raw URL of H-19. The link already opens in a new tab with `rel="noopener"` (`wasbas-manual-view.js:84`).
  - `.pdf` leaves the `ui` root of `assets/web-assets.json`, and the registration guard flips.
  - `main.bundle.js` is not affected: `scripts/build-ui-bundles.js` bundles no handbook file.
- **B4 (print fonts):**
  - `make-print-fonts.py` (fontTools `varLib.instancer`) instances the 7 variable Inter woff2 subsets of `ui/fonts` at 400/500/600, upright. It writes 21 TTFs plus Inter's license to `scripts/wasbas-manual/fonts/`.
  - `print.css` declares them as the print-only family `'Inter Print'`, with the unicode ranges of `fonts.css`, through relative URLs. The existing `/__wbm/` mount of `serve.mjs` serves them.
  - `print.css` and the generated `@page` boxes use only that family, and `pagePrepare` loads it.
- **B5 (`markdown.mjs`, `render-html.mjs`, `run.go`, `screenshots.mjs`, `shot.html`):**
  - **Parsing:** the fence attribute `hold="KEY@frame+frames …"` becomes a list of presses `{frame, key, hold}`.
    - Key names are checked against the reference's `KEY_` constants, which `builtins/input.go` makes from `host.Keys`.
    - The attribute is allowed only in run and graphics examples.
  - **Outputs:** `examples.json` gets a `hold` list for every example. The screenshot name hashes the presses only when there are any, so every existing id and image name stays.
  - **Go:** `RunExample` checks the presses with `service.ValidateKeyEvents` and passes them as `interp.Options.KeyEvents`.
  - **Screenshot page:** `shot.html` installs `input.js` again for the shot run, with the presses as `options.keyEvents`, and applies that key script after every Flip.
    - This is the runtime's own headless key script, the JS mirror of Go's `applyScript`.
    - Both runners therefore use the same frame meaning: 0 is before the first `Flip`, n is after `Flip` n.

**Tech Stack:**
- Node ≥ 22 ES modules and `node:test`, with the existing `markdown-it` and `pdfjs-dist`.
- Go 1.27 standard library tests.
- Python 3 with `fonttools` and `brotli`, in a venv outside the repo (H-21). The build never runs it.
- The installed Chrome, for the full build in M4b-4.
- No new npm package or Go module. The one external URL is the GitHub PDF link that H-19 requires.

**Files:**
- `scripts/wasbas-manual/build.mjs` (modify, M4b-1): `--no-pdf`, stage selection, `writeBuildInfo`, errors and warnings in `--check`.
- `internal/wasbas/manual/fresh_test.go` (modify, M4b-1): a stale PDF is a logged warning while coverage is partial.
- `scripts/wasbas-manual/markdown.mjs` (modify, M4b-2 and M4b-5): pending cross references; the `hold` fence attribute.
- `scripts/wasbas-manual/render-html.mjs` (modify, M4b-2 and M4b-5): passes the coverage mode, builds and logs the pending lines; writes `hold` into `examples.json`.
- `scripts/wasbas-manual/markdown.test.mjs` (modify, M4b-2 and M4b-5): one case each; two `KEY_` constants in its reference fixture.
- `ui/js/desktop/apps/wasbas-manual/wasbas-manual-view.js` (modify, M4b-3): `PDF_URL` set to the GitHub URL.
- `assets/web-assets.json` (modify, M4b-3): `.pdf` removed from the `ui` root extensions.
- `ui/desktop_wasbas_registration_test.go` (modify, M4b-3): the guard pins the directory without `.pdf`.
- `scripts/wasbas-manual/make-print-fonts.py` (create, M4b-4): makes the static Inter TTFs (committed for reproducibility).
- `scripts/wasbas-manual/fonts/Inter-{Regular,Medium,SemiBold}-{cyrillic-ext,cyrillic,greek-ext,greek,vietnamese,latin-ext,latin}.ttf` (create, 21 generated files, M4b-4): static Inter for print.
- `scripts/wasbas-manual/fonts/Inter-LICENSE.txt` (create, a copy of `ui/fonts/Inter-LICENSE.txt`, M4b-4).
- `scripts/wasbas-manual/print.css` (modify, M4b-4): `@font-face 'Inter Print'`, every Inter use switched.
- `scripts/wasbas-manual/print-html.mjs` (modify, M4b-4): margin-box font and the `pagePrepare` faces.
- `ui/wasbas-manual/build.json` (modify; generated in M4b-1, M4b-2, M4b-4 and M4b-5).
- `ui/wasbas-manual/wasbas-handbook.pdf` (modify; generated in M4b-4).
- `internal/wasbas/manual/run.go` (modify, M4b-5): `Example.Hold`, checked and passed as `interp.Options.KeyEvents`.
- `scripts/wasbas-manual/screenshots.mjs` (modify, M4b-5): passes `hold` to the screenshot page.
- `scripts/wasbas-manual/shot.html` (modify, M4b-5): the runtime's key script for the shot run.
- `ui/wasbas-manual/examples.json` (modify; generated in M4b-5): a `hold` list per example, empty for the existing ones.
- Temporary, never committed (M4b-5 Steps 10–11): `documentation/wasbas-manual/en/98-hold-check.md` and a one-line edit of `documentation/wasbas-manual/manual.json`, both undone in the same task.

---

## Part 0 change requests

**CR-M4b-1 (amends §5.1 and §5.2; B1).**
- **Evidence:** `build.mjs:280-289` knows only `--html-only` and `--check`. §5.2 lists `options` as `{htmlOnly, check}`.
- **Proposed change:**
  - The command line is `node scripts/wasbas-manual/build.mjs [--html-only] [--check]` or `node scripts/wasbas-manual/build.mjs --no-pdf`. `--no-pdf` cannot be combined with the other two flags.
  - `ctx.options` is `{htmlOnly, noPdf, check}`.
  - `--no-pdf` logs `--no-pdf keeps the old wasbas-handbook.pdf, which is now stale; …` when `inputHash` differs.
  - `--check` prints `wasbas-manual: warning: <message>; coverage is partial, …` for a stale PDF and then ends with `wasbas-manual: up to date, except the PDF` (exit 0).
  - `pdf.sha256` keeps being checked as an error in both modes. It compares the committed PDF with the record that `--no-pdf` keeps, so it only fails on a hand-edited PDF.

**CR-M4b-2 (amends §4.5; B2).**
- **"The form of an anchor or a name"** means one of:
  - a name matching `[A-Za-z][A-Za-z0-9$_.]*` (the `{{names}}` rule, CR-RV-9);
  - an anchor id matching `[a-z0-9][a-z0-9-]*` that contains a letter, has at most 128 characters, and uses `ref-`, `wb-`, `rt-` and `cls-` only in their reserved forms.
- A pending `[[Line Input]]` is therefore still an error; write `[[LineInput]]`.
- "Distinct target" compares case-insensitively, as name lookup does.
- `<file>` in the log line is the repo-relative path (`documentation/wasbas-manual/en/…`), as in build errors.
- In partial mode, a malformed unresolved target reports `unknown cross reference [[x]]; a pending link needs an anchor id or a name as its target`.
- **Internal API of M1's files:**
  - `renderChapter(parsed, {resolve, hasAnchor, shotSize, pendingLinks})` returns `{html, errors, pending}`.
  - `buildManual` returns `pending`: the log lines.

**CR-M4b-3 (amends §7.1, §9.1 and §9.4 step 5; B4).**
- The print book's text family is `'Inter Print'`: the 21 static TTFs under `scripts/wasbas-manual/fonts/`, declared in `print.css` and served at `/__wbm/fonts/`.
- `print.css` sets `--wbm-font` to it. The `@page` boxes of `print.css` and `print-html.mjs` and the `pagePrepare` faces use it.
- The print HTML still links `/fonts/fonts.css` (§9.1 unchanged), but no print rule names `Inter` any more. A stray use would therefore show up as a Type 3 count in the build's font line.
- The PDF's BaseFont names become `Inter-Regular`, `Inter-Medium` and `Inter-SemiBold`, and the font line reads `(0 as Type 3)`.
- The window keeps the variable Inter of `/fonts/fonts.css`.

**CR-M4b-4 (note on §10.2; B4).**
- `make-print-fonts.py` and `scripts/wasbas-manual/fonts/*` are not hashed. Only `.mjs`, `.css` and `.html` files directly in `scripts/wasbas-manual/` are (`hash.mjs:42-44`, `run.go:302-312`). Directories and `.py` are skipped.
- No hash change is proposed:
  - The fonts change only when someone runs the script by hand.
  - The hashed `print.css` and `print-html.mjs` edits that switch to them force the full build in M4b-4. That build records the new `sourceHash` and the new `pdf` in `build.json`.

**CR-M4b-5 (amends §4.2, §6, §9.5 and §10.1; B5).**
- **§4.2, a new `basic` attribute row: `hold="KEY@frame+frames …"`.** It holds keys for `KeyDown` and `KeyHit`: presses separated by spaces.
  - KEY is the name of a `KEY_` constant without `KEY_`. It is case-insensitive, as `host.KeyCode` reads it, and written upper-case.
  - frame (0 or more) is when the key goes down: 0 is before the first `Flip`, n is after `Flip` n.
  - frames (1 or more, default 1) is how long the key stays down. Both numbers have at most 6 digits.
  - Overlapping presses of one key keep it down until the last one ends, as in the Go key script.
  - The attribute is allowed only with run (the default) and `graphics`. In a graphics example a press must start before frame `frames`, because only those presses can show in the picture.
  - The key script does not feed `InKey`; `keys="…"` does that.
- **§6, `examples.json`:** every example gets `"hold": [{"frame", "key", "hold"}]` after `"keys"`, an empty list without the attribute. These are the field names of `host.KeyEvent`. The screenshot name hashes, after its current input, the extra text `\0hold=` + `KEY@frame+frames` joined by spaces, and only when there are presses.
- **§9.5:** the screenshot page applies the presses through the runtime's key script. `input.js` is installed again with `options.keyEvents`, which applies frame 0 at once, and a wrapper of the Flip performer applies the script after each Flip. The page does not use `session.keydown` or `keyup`: they also feed the `InKey` queue, swallow F5, and do not count a second press of a held key.
- **§10.1:** `RunExample` rejects presses that `service.ValidateKeyEvents` rejects, and runs with `interp.Options.KeyEvents` set to them.
- **B5's "one fixture example":** replaced, at the coordinator's request, by the `markdown.test.mjs` case plus the uncommitted two-runner check of M4b-5 Step 10. The browser smoke test does not run examples, so its fixture `internal/server/testdata/wasbas-manual/` gets none.

### Task M4b-1: `--no-pdf` and the stale-PDF rule (B1)

**Files:**
- Modify: `scripts/wasbas-manual/build.mjs`
- Modify: `internal/wasbas/manual/fresh_test.go`
- Modify: `ui/wasbas-manual/build.json` (generated; only `sourceHash` changes)
- Test: `TestFresh` (changed); `npm run test:wasbas-manual` (unchanged, must stay green)

- [ ] **Step 1: Check that the tree is clean and fresh**

```bash
git status --short scripts/wasbas-manual internal/wasbas/manual ui/wasbas-manual documentation/wasbas-manual
```
Expected: no output. If a path shows foreign uncommitted changes, stop and report, because commit-paths commits whole files.

```bash
node scripts/wasbas-manual/build.mjs --check
```
Expected: `wasbas-manual: up to date`, exit 0. Anything else means the baseline is broken: stop and report.

- [ ] **Step 2: Impact analysis of the functions this task edits**

Run each line as its own shell call:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "writeBuildInfo" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runStages" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkPdfAndImages" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkOutputs" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "main" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestFresh" --direction upstream --repo .
```
Expected: LOW or UNKNOWN for each. The callers are inside `build.mjs`; the npm scripts run it, and `go test` runs `TestFresh`.

Name clashes:
- `runStages` also names the Go `compiler.runStages` (Part 0 §19).
- `main` names many files.

A HIGH or CRITICAL that points at another file's symbol is a clash. Record it and confirm:
```bash
git grep -n -e "writeBuildInfo(" -e "runStages(" -e "checkPdfAndImages(" -e "checkOutputs(" -e "await main(" -- scripts/wasbas-manual
git grep -n "TestFresh" -- internal/wasbas/manual
```
Expected: every call site is in `scripts/wasbas-manual/build.mjs`, and `TestFresh` appears only in its own definition.
- On CRITICAL for a symbol of `build.mjs` itself: stop and report.
- On HIGH: record it, confirm with the grep above, and go on.
- On UNKNOWN: confirm with the grep above and go on.

- [ ] **Step 3: Edit `build.mjs`**

Edit: `scripts/wasbas-manual/build.mjs`
Old:
```js
//   node scripts/wasbas-manual/build.mjs [--html-only] [--check]
//
// Renders documentation/wasbas-manual into the HTML fragments and JSON files of
// ui/wasbas-manual in memory, runs the screenshot and PDF stages (M3) in a full
// build, records hashes in build.json and writes everything at the end.
// --html-only skips the M3 stages; --check compares instead of writing.
```
New:
```js
//   node scripts/wasbas-manual/build.mjs [--html-only] [--check]
//   node scripts/wasbas-manual/build.mjs --no-pdf
//
// Renders documentation/wasbas-manual into the HTML fragments and JSON files of
// ui/wasbas-manual in memory, runs the screenshot and PDF stages (M3) in a full
// build, records hashes in build.json and writes everything at the end.
// --html-only skips the M3 stages; --no-pdf runs the screenshots but not the PDF
// and keeps the pdf entry of build.json (M4b B1); --check compares instead of
// writing. While manual.json says "coverage": "partial", --check only warns about
// a stale PDF and an unresolved [[target]] renders as its text (M4b B1, B2).
```

Edit: `scripts/wasbas-manual/build.mjs`
Old:
```js
// writeBuildInfo adds build.json to ctx.outputs (CR-M1-6, CR-M3-2, CR-M3-4).
async function writeBuildInfo(ctx) {
  const previous = readJsonOrNull(path.join(ctx.outDir, 'build.json'));
  let images = previous && previous.images && typeof previous.images === 'object' ? previous.images : {};
  let pdf = previous && previous.pdf ? previous.pdf : null;
  if (!ctx.options.htmlOnly && !ctx.options.check) {
    const problems = [];
    const sums = {};
    for (const ex of ctx.examples.examples) {
      if (!ex.image || sums[ex.image]) continue;
      const data = ctx.outputs.get(ex.image) || readFileOrNull(path.join(ctx.outDir, ex.image));
      if (data) sums[ex.image] = sha256Hex(data);
      else problems.push({ file: `documentation/wasbas-manual/${ex.source}`, line: ex.line, message: `screenshot ${ex.image} is missing` });
    }
    const pdfData = ctx.outputs.get(PDF_NAME);
    if (!pdfData || !ctx.pdfInfo) problems.push({ file: '', line: 0, message: `build: the full build has no ${PDF_NAME}; the M3 stages are not installed yet, use --html-only` });
    if (problems.length) throw new BuildFailure(problems);
    images = Object.fromEntries(Object.keys(sums).sort().map((key) => [key, sums[key]]));
    pdf = { sha256: sha256Hex(pdfData), pages: ctx.pdfInfo.pages, inputHash: pdfInputHash(ctx) };
  } else if (ctx.options.htmlOnly) {
    ctx.log(`--html-only keeps the old PDF and screenshots, which are now stale: ${STALE_HINT} before committing`);
  }
  ctx.outputs.set('build.json', jsonText({ version: 1, sourceHash: ctx.sourceHash, images, pdf }));
}
```
New:
```js
// writeBuildInfo adds build.json to ctx.outputs (CR-M1-6, CR-M3-2, CR-M3-4). A full build records the screenshots
// and the new PDF. --no-pdf records the screenshots and keeps the old pdf entry (M4b B1). --html-only and --check
// keep both as committed.
async function writeBuildInfo(ctx) {
  const previous = readJsonOrNull(path.join(ctx.outDir, 'build.json'));
  let images = previous && previous.images && typeof previous.images === 'object' ? previous.images : {};
  let pdf = previous && previous.pdf ? previous.pdf : null;
  if (!ctx.options.htmlOnly && !ctx.options.check) {
    const problems = [];
    const sums = {};
    for (const ex of ctx.examples.examples) {
      if (!ex.image || sums[ex.image]) continue;
      const data = ctx.outputs.get(ex.image) || readFileOrNull(path.join(ctx.outDir, ex.image));
      if (data) sums[ex.image] = sha256Hex(data);
      else problems.push({ file: `documentation/wasbas-manual/${ex.source}`, line: ex.line, message: `screenshot ${ex.image} is missing` });
    }
    const pdfData = ctx.outputs.get(PDF_NAME);
    if (!ctx.options.noPdf && (!pdfData || !ctx.pdfInfo)) problems.push({ file: '', line: 0, message: `build: the full build has no ${PDF_NAME}; the M3 stages are not installed yet, use --html-only` });
    if (problems.length) throw new BuildFailure(problems);
    images = Object.fromEntries(Object.keys(sums).sort().map((key) => [key, sums[key]]));
    if (!ctx.options.noPdf) {
      pdf = { sha256: sha256Hex(pdfData), pages: ctx.pdfInfo.pages, inputHash: pdfInputHash(ctx) };
    } else if (!pdf || pdf.inputHash !== pdfInputHash(ctx)) {
      ctx.log(`--no-pdf keeps the old ${PDF_NAME}, which is now stale; ${STALE_HINT} at the end of the part`);
    }
  } else if (ctx.options.htmlOnly) {
    ctx.log(`--html-only keeps the old screenshots and PDF; use --no-pdf for a new graphics example, and ${STALE_HINT} for a fresh PDF`);
  }
  ctx.outputs.set('build.json', jsonText({ version: 1, sourceHash: ctx.sourceHash, images, pdf }));
}
```

Edit: `scripts/wasbas-manual/build.mjs`
Old:
```js
    // M3 stages (Part 0 §5.3), loaded only for a full build, so --html-only and --check never start Chrome or pdf.js.
    const {renderScreenshots} = await import('./screenshots.mjs');
    const {renderPdf} = await import('./pdf.mjs');
    const shots = await renderScreenshots(ctx);
    ctx.log(`screenshots: ${shots.rendered} rendered, ${shots.kept} kept`);
    ctx.pdfInfo = await renderPdf(ctx);
    ctx.log(`pdf: ${ctx.pdfInfo.pages} pages, ${ctx.pdfInfo.bytes} bytes`);
```
New:
```js
    // M3 stages (Part 0 §5.3), loaded only when they run: --html-only and --check never start Chrome, and
    // --no-pdf (M4b B1) renders the missing screenshots but never loads pdf.js.
    const {renderScreenshots} = await import('./screenshots.mjs');
    const shots = await renderScreenshots(ctx);
    ctx.log(`screenshots: ${shots.rendered} rendered, ${shots.kept} kept`);
    if (!ctx.options.noPdf) {
      const {renderPdf} = await import('./pdf.mjs');
      ctx.pdfInfo = await renderPdf(ctx);
      ctx.log(`pdf: ${ctx.pdfInfo.pages} pages, ${ctx.pdfInfo.bytes} bytes`);
    }
```

Edit: `scripts/wasbas-manual/build.mjs`
Old:
```js
// checkPdfAndImages reports the freshness gaps an --html-only build leaves: a screenshot that
// examples.json names but build.json or the disk lacks, and a PDF that is missing or was built
// from other text outputs (F1).
function checkPdfAndImages(ctx) {
  const messages = [];
  const info = readJsonOrNull(path.join(ctx.outDir, 'build.json')) || {};
  const recorded = info.images && typeof info.images === 'object' ? info.images : {};
  for (const image of new Set(ctx.examples.examples.map((ex) => ex.image).filter(Boolean))) {
    if (!Object.prototype.hasOwnProperty.call(recorded, image)) messages.push(`screenshot ui/wasbas-manual/${image} is not in build.json images; the PDF and the screenshots are stale`);
    else if (!readFileOrNull(path.join(ctx.outDir, image))) messages.push(`screenshot ui/wasbas-manual/${image} is missing on disk; the screenshots are stale`);
  }
  if (!info.pdf || typeof info.pdf !== 'object') messages.push('build.json has no pdf entry; the PDF is stale');
  else if (info.pdf.inputHash !== pdfInputHash(ctx)) messages.push(`${PDF_NAME} was built from other text outputs (pdf.inputHash differs); the PDF and the screenshots are stale`);
  return messages;
}
```
New:
```js
// checkPdfAndImages reports the freshness gaps an --html-only or --no-pdf build leaves, as {errors, warnings}:
//   - a screenshot that examples.json names but build.json or the disk lacks: an error;
//   - no pdf entry in build.json: an error;
//   - a PDF built from other text outputs (pdf.inputHash differs, F1): a warning while manual.json says
//     "coverage": "partial", an error when it says "complete" (M4b B1).
function checkPdfAndImages(ctx) {
  const errors = [];
  const warnings = [];
  const info = readJsonOrNull(path.join(ctx.outDir, 'build.json')) || {};
  const recorded = info.images && typeof info.images === 'object' ? info.images : {};
  for (const image of new Set(ctx.examples.examples.map((ex) => ex.image).filter(Boolean))) {
    if (!Object.prototype.hasOwnProperty.call(recorded, image)) errors.push(`screenshot ui/wasbas-manual/${image} is not in build.json images; the screenshots are stale (--no-pdf renders them)`);
    else if (!readFileOrNull(path.join(ctx.outDir, image))) errors.push(`screenshot ui/wasbas-manual/${image} is missing on disk; the screenshots are stale (--no-pdf renders them)`);
  }
  if (!info.pdf || typeof info.pdf !== 'object') {
    errors.push('build.json has no pdf entry; the PDF is stale');
  } else if (info.pdf.inputHash !== pdfInputHash(ctx)) {
    const message = `${PDF_NAME} was built from other text outputs (pdf.inputHash differs); the PDF is stale`;
    if (ctx.manual.coverage === 'complete') errors.push(message);
    else warnings.push(message);
  }
  return { errors, warnings };
}
```

Edit: `scripts/wasbas-manual/build.mjs`
Old:
```js
  differing.push(...staleFiles(ctx, false));
  const problems = checkPdfAndImages(ctx);
  if (!differing.length && !problems.length) {
    ctx.log('up to date');
    return 0;
  }
  for (const rel of differing.sort()) console.error(`wasbas-manual: ui/wasbas-manual/${rel} is stale`);
  for (const message of problems) console.error(`wasbas-manual: ${message}`);
  console.error(`wasbas-manual: ${differing.length + problems.length} problem(s): ${STALE_HINT}`);
```
New:
```js
  differing.push(...staleFiles(ctx, false));
  const { errors, warnings } = checkPdfAndImages(ctx);
  for (const message of warnings) ctx.log(`warning: ${message}; coverage is partial, so the full build at the end of the part refreshes it`);
  if (!differing.length && !errors.length) {
    ctx.log(warnings.length ? 'up to date, except the PDF' : 'up to date');
    return 0;
  }
  for (const rel of differing.sort()) console.error(`wasbas-manual: ui/wasbas-manual/${rel} is stale`);
  for (const message of errors) console.error(`wasbas-manual: ${message}`);
  console.error(`wasbas-manual: ${differing.length + errors.length} problem(s): ${STALE_HINT}`);
```

Edit: `scripts/wasbas-manual/build.mjs`
Old:
```js
async function main(argv) {
  const options = { htmlOnly: false, check: false };
  for (const arg of argv) {
    if (arg === '--html-only') options.htmlOnly = true;
    else if (arg === '--check') options.check = true;
    else {
      console.error(`wasbas-manual: build: unknown option ${arg}; use --html-only or --check`);
      return 1;
    }
  }
```
New:
```js
async function main(argv) {
  const options = { htmlOnly: false, noPdf: false, check: false };
  for (const arg of argv) {
    if (arg === '--html-only') options.htmlOnly = true;
    else if (arg === '--no-pdf') options.noPdf = true;
    else if (arg === '--check') options.check = true;
    else {
      console.error(`wasbas-manual: build: unknown option ${arg}; use --html-only, --no-pdf or --check`);
      return 1;
    }
  }
  if (options.noPdf && (options.htmlOnly || options.check)) {
    console.error('wasbas-manual: build: --no-pdf cannot be combined with --html-only or --check');
    return 1;
  }
```

- [ ] **Step 4: Refresh `build.json`, smoke-test `--no-pdf`, and check**

```bash
node --check scripts/wasbas-manual/build.mjs && node scripts/wasbas-manual/build.mjs --html-only && git status --short ui/wasbas-manual
```
Expected:
- The `--html-only keeps the old screenshots and PDF; …` line.
- `wasbas-manual: wrote ui/wasbas-manual (8 files, 43 examples)`.
- Exactly ` M ui/wasbas-manual/build.json`: only `sourceHash` changed, because `build.mjs` is hashed (§10.2).

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected, exit 0:
- `wasbas-manual: screenshots: 0 rendered, 3 kept`. All three screenshots exist, so Chrome does not start.
- `wasbas-manual: --no-pdf keeps the old wasbas-handbook.pdf, which is now stale; run npm run build:wasbas-manual at the end of the part`.
- `wasbas-manual: wrote ui/wasbas-manual (8 files, 43 examples)`.
- `build.json` is unchanged from the previous command: the same `images`, and the same kept `pdf`.

```bash
node scripts/wasbas-manual/build.mjs --check
```
Expected, exit 0:
- `wasbas-manual: warning: wasbas-handbook.pdf was built from other text outputs (pdf.inputHash differs); the PDF is stale; coverage is partial, so the full build at the end of the part refreshes it`.
- Then `wasbas-manual: up to date, except the PDF`.

- [ ] **Step 5: See the old freshness test fail on the stale PDF**

```bash
go test ./internal/wasbas/manual -run '^TestFresh$' -count=1
```
Expected: `--- FAIL: TestFresh` with `pdf.inputHash 3f9f64d8…, the text outputs hash to …: ui/wasbas-manual is stale: run npm run build:wasbas-manual`. This is the case B1 turns into a warning.

- [ ] **Step 6: Edit `fresh_test.go`**

Edit: `internal/wasbas/manual/fresh_test.go`
Old:
```go
// TestFresh recomputes the source hash and checks the PDF and screenshot
// hashes recorded in build.json, that the PDF was built from the text outputs
// now on disk (pdf.inputHash) and that every screenshot examples.json names is
// in build.json and on disk (an --html-only build leaves both stale).
func TestFresh(t *testing.T) {
	root := repoRoot(t)
	out := filepath.Join(root, "ui", "wasbas-manual")
	var info buildInfo
```
New:
```go
// TestFresh recomputes the source hash and checks the PDF and screenshot
// hashes recorded in build.json, that every screenshot examples.json names is
// in build.json and on disk, and that the PDF was built from the text outputs
// now on disk (pdf.inputHash). An --html-only or --no-pdf build leaves the PDF
// stale: a logged warning while manual.json says "coverage": "partial", an
// error when it says "complete" (handbook Part 0 section 20.2 B1). A missing
// screenshot is always an error.
func TestFresh(t *testing.T) {
	root := repoRoot(t)
	out := filepath.Join(root, "ui", "wasbas-manual")
	var manual struct {
		Coverage string `json:"coverage"`
	}
	readJSON(t, filepath.Join(root, "documentation", "wasbas-manual", "manual.json"), &manual)
	var info buildInfo
```

Edit: `internal/wasbas/manual/fresh_test.go`
Old:
```go
		if input != info.PDF.InputHash {
			t.Errorf("pdf.inputHash %s, the text outputs hash to %s: %s", info.PDF.InputHash, input, staleMessage)
		}
```
New:
```go
		if input != info.PDF.InputHash {
			stale := "pdf.inputHash " + info.PDF.InputHash + ", the text outputs hash to " + input + ": the PDF is stale"
			if manual.Coverage == "complete" {
				t.Errorf("%s; %s", stale, staleMessage)
			} else {
				t.Logf("warning: %s; coverage is %q, so the full build at the end of the part refreshes it", stale, manual.Coverage)
			}
		}
```

- [ ] **Step 7: Run the tests**

```bash
gofmt -l internal/wasbas/manual
go test ./internal/wasbas/manual -run '^TestFresh$' -count=1 -v
```
Expected:
- `gofmt` prints nothing.
- The test log has a line `warning: pdf.inputHash …: the PDF is stale; coverage is "partial", so the full build at the end of the part refreshes it`.
- `--- PASS: TestFresh`, then `ok  	aurago/internal/wasbas/manual`.

```bash
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
npm run test:wasbas-manual
```
Expected: `ok` for `aurago/internal/wasbas/manual`, `aurago/internal/wasbas/manual/manualdata` and `aurago/cmd/wasbas-dev`. The Node tests end with `# fail 0`.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): --no-pdf build, a stale PDF is a warning while coverage is partial" -- scripts/wasbas-manual/build.mjs internal/wasbas/manual/fresh_test.go ui/wasbas-manual/build.json
```
Expected: detect-changes lists the edited functions of `build.mjs` and `TestFresh`; partial results are expected here. The commit holds exactly the three paths.

### Task M4b-2: pending cross references (B2)

**Files:**
- Modify: `scripts/wasbas-manual/markdown.mjs`
- Modify: `scripts/wasbas-manual/render-html.mjs`
- Modify: `scripts/wasbas-manual/markdown.test.mjs` (one new case)
- Modify: `ui/wasbas-manual/build.json` (generated; only `sourceHash` changes)

- [ ] **Step 1: Impact analysis**

Run each line as its own shell call:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "installRenderRules" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createMarkdown" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "buildManual" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "renderHtml" --direction upstream --repo .
```
Expected: LOW or UNKNOWN. `renderHtml` may clash with other symbols of that name in the repo. Confirm:
```bash
git grep -n -e "installRenderRules(" -e "createMarkdown(" -e "buildManual(" -e "renderHtml(" -e "renderChapter(" -- scripts/wasbas-manual
```
Expected: callers only in `markdown.mjs`, `render-html.mjs`, `build.mjs:185` and `markdown.test.mjs`.
- On CRITICAL for these files: stop and report.
- On HIGH: record it, confirm with the grep above, and go on.
- On UNKNOWN: confirm with the grep above and go on.

- [ ] **Step 2: Write the test first**

Edit: `scripts/wasbas-manual/markdown.test.mjs`
Old:
```js
import { createLookups, createMarkdown, namesForAnchor, namesForName, parseFrontMatter } from './markdown.mjs';
```
New:
```js
import { createLookups, createMarkdown, namesForAnchor, namesForName, parseFrontMatter } from './markdown.mjs';
import { buildManual } from './render-html.mjs';
```

Edit: `scripts/wasbas-manual/markdown.test.mjs`
Old:
```js
test('an unknown cross reference fails', () => {
  const r = render(chapter('bad', ['', 'First line.', 'See [[Nowhere]] here.', '']));
  assert.deepEqual(r.errors, [{ file: FILE, line: 8, message: 'unknown cross reference [[Nowhere]]' }]);
});
```
New:
```js
test('an unknown cross reference fails', () => {
  const r = render(chapter('bad', ['', 'First line.', 'See [[Nowhere]] here.', '']));
  assert.deepEqual(r.errors, [{ file: FILE, line: 8, message: 'unknown cross reference [[Nowhere]]' }]);
});

// M4b B2: while manual.json says "coverage": "partial", an unresolved [[target]] renders as its text and the build
// logs one pending line per distinct target; with "complete" every unresolved reference is an error.
test('an unresolved cross reference is pending while coverage is partial', () => {
  const text = chapter('pend', ['', 'See [[Nowhere]] and [[Nowhere|the missing entry]].', '']);
  const build = (coverage) => {
    const manual = {
      title: 'T',
      subtitle: 'S',
      edition: 'E',
      language: 'L',
      coverage,
      parts: [{ id: 'start', numeral: 'I', title: 'Start', color: '#1D9E75', chapters: ['01-pend'] }],
    };
    return buildManual({
      manual,
      manualText: JSON.stringify(manual, null, 2),
      sources: new Map([['01-pend', { file: 'en/01-pend.md', text }]]),
      reference,
      diagnostics,
      readAsset: () => null,
      shotSize: () => ({ width: 320, height: 180 }),
    });
  };
  const partial = build('partial');
  assert.deepEqual(partial.problems, []);
  assert.deepEqual(partial.pending, ['pending link Nowhere (documentation/wasbas-manual/en/01-pend.md:7)']);
  const html = partial.outputs.get('chapters/pend.html');
  assert.ok(html.includes('<p>See Nowhere and the missing entry.</p>'), html);
  assert.ok(!html.includes('wbm-xref'));
  const complete = build('complete');
  const unknown = { file: 'documentation/wasbas-manual/en/01-pend.md', line: 7, message: 'unknown cross reference [[Nowhere]]' };
  assert.deepEqual(complete.problems, [unknown, unknown]);
});
```

- [ ] **Step 3: Run it and see it fail**

```bash
npm run test:wasbas-manual
```
Expected: exactly one failing test, `an unresolved cross reference is pending while coverage is partial`. `partial.problems` still holds two `unknown cross reference [[Nowhere]]` errors. Every other test passes.

- [ ] **Step 4: The renderer: pending links**

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
/** anchorKind returns 'ref', 'wb', 'rt' or 'cls' for a reserved anchor, else ''. */
export function anchorKind(anchor) {
  for (const [kind, re] of RESERVED_FORMS) if (re.test(anchor)) return kind;
  return '';
}
```
New:
```js
/** anchorKind returns 'ref', 'wb', 'rt' or 'cls' for a reserved anchor, else ''. */
export function anchorKind(anchor) {
  for (const [kind, re] of RESERVED_FORMS) if (re.test(anchor)) return kind;
  return '';
}

/**
 * pendingForm tells whether an unresolved cross reference may stay pending while coverage is "partial" (M4b B2):
 * its target must have the form of a name (the {{names}} rule) or of an anchor id (with a letter, at most 128
 * characters, and ref-, wb-, rt- and cls- only in their reserved forms).
 */
function pendingForm(target) {
  if (NAME_RE.test(target)) return true;
  if (!ANCHOR_RE.test(target) || !/[a-z]/.test(target) || target.length > ANCHOR_MAX) return false;
  return !RESERVED_PREFIX_RE.test(target) || anchorKind(target) !== '';
}
```

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
    if (!anchor) {
      r.errors.push({ file: r.file, line, message: `unknown cross reference [[${target}]]` });
      return escapeHtml(text);
    }
```
New:
```js
    if (!anchor) {
      if (r.pendingLinks && pendingForm(target)) {
        r.pending.push({ file: r.file, line, target });
      } else {
        const hint = r.pendingLinks ? '; a pending link needs an anchor id or a name as its target' : '';
        r.errors.push({ file: r.file, line, message: `unknown cross reference [[${target}]]${hint}` });
      }
      return escapeHtml(text);
    }
```

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
 *   renderChapter(parsed, {resolve, hasAnchor, shotSize}) -> {html, errors}
 * resolve(target) returns an anchor id or null; hasAnchor(id) is a boolean;
 * shotSize(example) returns {width, height} for a graphics example.
 */
```
New:
```js
 *   renderChapter(parsed, {resolve, hasAnchor, shotSize, pendingLinks}) -> {html, errors, pending}
 * resolve(target) returns an anchor id or null; hasAnchor(id) is a boolean;
 * shotSize(example) returns {width, height} for a graphics example. With
 * pendingLinks (coverage "partial", M4b B2) an unresolved cross reference whose
 * target has the form of an anchor id or a name renders as its text and is
 * listed in pending as {file, line, target}; otherwise it is an error.
 */
```

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
    renderChapter(parsed, { resolve, hasAnchor, shotSize }) {
      const errors = [];
      const env = { render: { file: parsed.file, resolve, hasAnchor, shotSize, errors } };
      const html = md.renderer.render(parsed.tokens, md.options, env);
      return { html, errors };
    },
```
New:
```js
    renderChapter(parsed, { resolve, hasAnchor, shotSize, pendingLinks = false }) {
      const errors = [];
      const pending = [];
      const env = { render: { file: parsed.file, resolve, hasAnchor, shotSize, pendingLinks, errors, pending } };
      const html = md.renderer.render(parsed.tokens, md.options, env);
      return { html, errors, pending };
    },
```

- [ ] **Step 5: The coverage mode reaches the renderer; the build logs the pending lines**

Edit: `scripts/wasbas-manual/render-html.mjs`
Old:
```js
/**
 * buildManual renders the whole manual in memory. sources maps a chapter path
 * ("07-loops") to {file: "en/07-loops.md", text}; readAsset(name) returns
 * the bytes of assets/<name> or null; shotSize(example) gives the screenshot
 * size. Returns {problems} or {problems: [], outputs, toc, index, examples, search}.
 */
export function buildManual({ manual, manualText, sources, reference, diagnostics, readAsset, shotSize, assetsDigest = '' }) {
  const problems = [];
```
New:
```js
/**
 * pendingLines turns the pending cross references of a partial manual into the build log lines of M4b B2,
 * "pending link <target> (<file>:<line>)": one per distinct target (case-insensitive, as names are), at its first
 * occurrence, in document order.
 */
function pendingLines(pending) {
  const seen = new Set();
  const lines = [];
  for (const p of pending) {
    const key = p.target.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`pending link ${p.target} (${SRC_PREFIX}${p.file}:${p.line})`);
  }
  return lines;
}

/**
 * buildManual renders the whole manual in memory. sources maps a chapter path
 * ("07-loops") to {file: "en/07-loops.md", text}; readAsset(name) returns
 * the bytes of assets/<name> or null; shotSize(example) gives the screenshot
 * size. Returns {problems} or {problems: [], outputs, toc, index, examples, search, pending}.
 * While manual.coverage is "partial" an unresolved cross reference renders as its text and pending holds one log
 * line per distinct target; with "complete" it is a problem (M4b B2).
 */
export function buildManual({ manual, manualText, sources, reference, diagnostics, readAsset, shotSize, assetsDigest = '' }) {
  const problems = [];
  const pendingLinks = manual.coverage === 'partial';
  const pending = [];
```

Edit: `scripts/wasbas-manual/render-html.mjs`
Old:
```js
    const rendered = md.renderChapter(ch.parsed, { resolve, hasAnchor, shotSize });
    problems.push(...rendered.errors.map(atSource));
```
New:
```js
    const rendered = md.renderChapter(ch.parsed, { resolve, hasAnchor, shotSize, pendingLinks });
    problems.push(...rendered.errors.map(atSource));
    pending.push(...rendered.pending);
```

Edit: `scripts/wasbas-manual/render-html.mjs`
Old:
```js
  return { problems: [], outputs, toc, index, examples: examplesDoc, search };
```
New:
```js
  return { problems: [], outputs, toc, index, examples: examplesDoc, search, pending: pendingLines(pending) };
```

Edit: `scripts/wasbas-manual/render-html.mjs`
Old:
```js
  if (result.problems.length) return result.problems;
  for (const [rel, data] of result.outputs) ctx.outputs.set(rel, data);
```
New:
```js
  if (result.problems.length) return result.problems;
  for (const line of result.pending) ctx.log(line);
  for (const [rel, data] of result.outputs) ctx.outputs.set(rel, data);
```

- [ ] **Step 6: Run the unit tests**

```bash
node --check scripts/wasbas-manual/markdown.mjs && node --check scripts/wasbas-manual/render-html.mjs && npm run test:wasbas-manual
```
Expected: no syntax output, and the test run ends with `# fail 0`. The new test passes, so the run has one more pass than in M4b-1.

- [ ] **Step 7: Refresh `build.json`, check, and run the Go tests**

```bash
node scripts/wasbas-manual/build.mjs --html-only && git status --short ui/wasbas-manual
```
Expected:
- No `pending link` line: every reference of the sample content resolves.
- `wasbas-manual: wrote ui/wasbas-manual (8 files, 43 examples)`.
- Exactly ` M ui/wasbas-manual/build.json`: `sourceHash` changed because the three `.mjs` files are hashed.

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
```
Expected:
- `--check` prints the stale-PDF warning, then `wasbas-manual: up to date, except the PDF`, exit 0.
- `ok` for the three Go packages.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): pending cross references while coverage is partial" -- scripts/wasbas-manual/markdown.mjs scripts/wasbas-manual/render-html.mjs scripts/wasbas-manual/markdown.test.mjs ui/wasbas-manual/build.json
```
Expected: the commit holds exactly the four paths.

### Task M4b-3: the PDF link to GitHub, `.pdf` out of the asset pack (B3)

**Files:**
- Modify: `ui/js/desktop/apps/wasbas-manual/wasbas-manual-view.js`
- Modify: `assets/web-assets.json`
- Modify: `ui/desktop_wasbas_registration_test.go`. Its guard `TestDesktopWasBasManualRegistration` (`:530-538`) requires `.pdf` in the `ui` root and would fail. It now requires its absence (H-19).

Other guards that read `web-assets.json` were checked and need nothing:
- `ui/storymaker_catalog_test.go:515` (`.json`, `.png`, `.wav`);
- `internal/server/dashboard_template_test.go:53` (directories only);
- `internal/unkernel/handler_test.go:180` (the `ui/unkernel` root);
- the nasscad root keeps its own `.pdf`.

The server smoke fixture `internal/server/testdata/wasbas-manual/` has no PDF, and `wasbas_manual_browser_test.go` never touches the link. `ui/wasbas-manual/wasbas-handbook.pdf` is the only PDF under `ui/`.

- [ ] **Step 1: Check the shared files and the bundle list**

```bash
git status --short assets/web-assets.json ui/desktop_wasbas_registration_test.go ui/js/desktop/apps/wasbas-manual
grep -c "wasbas" scripts/build-ui-bundles.js || true
```
Expected:
- `git status` prints nothing. A listed file with foreign changes stops the task (H-16).
- `grep` prints `0` (`|| true` because `grep` exits 1 when it counts nothing). No handbook file is bundled, so `main.bundle.js` and `npm run build:ui` are not involved.

- [ ] **Step 2: Impact analysis of the guard**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestDesktopWasBasManualRegistration" --direction upstream --repo .
```
Expected: UNKNOWN (only `go test` calls it). Confirm with `git grep -n "TestDesktopWasBasManualRegistration" -- ui`, which should show only its definition, and go on.

The view edit changes only the module constant `PDF_URL`, not the body of `shell`.

- [ ] **Step 3: The window's PDF link**

Edit: `ui/js/desktop/apps/wasbas-manual/wasbas-manual-view.js`
Old:
```js
    const PDF_URL = '/wasbas-manual/wasbas-handbook.pdf';
```
New:
```js
    // The PDF is not in the asset pack (handbook H-19): the toolbar link opens the committed book on GitHub in a new
    // tab (target="_blank", rel="noopener" in shell below).
    const PDF_URL = 'https://github.com/antibyte/AuraGo/raw/main/ui/wasbas-manual/wasbas-handbook.pdf';
```

- [ ] **Step 4: `.pdf` out of the `ui` root**

Edit: `assets/web-assets.json`
Old:
```json
".rbm", ".rbs", ".mod", ".pdf"]},
```
New:
```json
".rbm", ".rbs", ".mod"]},
```

- [ ] **Step 5: The guard follows H-19**

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
// session key anchor and the shipped directory and PDF extension. Every core marker must also be in main.bundle.js.
```
New:
```go
// session key anchor, and the shipped directory without .pdf files (H-19). Every core marker must also be in main.bundle.js.
```

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
			shipped = has(root.Directories, "wasbas-manual") && has(root.Extensions, ".pdf")
		}
	}
	if !shipped {
		t.Error("assets/web-assets.json: the ui root must ship the wasbas-manual directory and .pdf files (handbook Part 0 H-14)")
	}
```
New:
```go
			shipped = has(root.Directories, "wasbas-manual") && !has(root.Extensions, ".pdf")
		}
	}
	if !shipped {
		t.Error("assets/web-assets.json: the ui root must ship the wasbas-manual directory and no .pdf files; the handbook PDF opens from GitHub (handbook Part 0 H-19)")
	}
```

- [ ] **Step 6: Check**

```bash
node --check ui/js/desktop/apps/wasbas-manual/wasbas-manual-view.js && node -e "JSON.parse(require('fs').readFileSync('assets/web-assets.json', 'utf8')); console.log('json-ok')"
gofmt -l ui/desktop_wasbas_registration_test.go
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
node scripts/wasbas-manual/build.mjs --check
```
Expected:
- `json-ok`, and `gofmt` prints nothing.
- `ok  	aurago/ui`. `TestShippedWebAssetsLoadNothingExternal` checks font and analytics hosts and remote loads, not `<a href>` navigation.
- `--check` prints the stale-PDF warning and `up to date, except the PDF`, exit 0. No hashed input changed in this task, so there is no rebuild.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): the handbook PDF opens from GitHub and leaves the asset pack" -- ui/js/desktop/apps/wasbas-manual/wasbas-manual-view.js assets/web-assets.json ui/desktop_wasbas_registration_test.go
```
Expected: the commit holds exactly the three paths.

### Task M4b-4: static Inter for print (B4)

**Files:**
- Create: `scripts/wasbas-manual/make-print-fonts.py`
- Create, generated: `scripts/wasbas-manual/fonts/Inter-{Regular,Medium,SemiBold}-{cyrillic-ext,cyrillic,greek-ext,greek,vietnamese,latin-ext,latin}.ttf` (21 files)
- Create, copied: `scripts/wasbas-manual/fonts/Inter-LICENSE.txt`
- Modify: `scripts/wasbas-manual/print.css`, `scripts/wasbas-manual/print-html.mjs`
- Modify, generated: `ui/wasbas-manual/build.json`, `ui/wasbas-manual/wasbas-handbook.pdf`
- Not modified: `serve.mjs`. `/__wbm/` maps every path below `scripts/wasbas-manual/` (`serve.mjs:45`, `:84-85`), and `.ttf` has a content type (`serve.mjs:31`).

What the print book uses:
- **Weights:** 400 (body, leaders), 500 (running heads, cover foot, `.wbm-xref` of the content sheet), and 600 (headings, folios, labels; `strong` and `th` are set to 600 by `print.css`). There is no 300 and no 700.
- **Style:** upright only. `ui/fonts` has no Inter italic, so Chrome slants `em` from the upright face, now as before.
- **Inter files:** `ui/fonts/fonts.css:368-682` declares 35 Inter faces: 5 weights over the same 7 variable woff2 subsets.

- [ ] **Step 1: Confirm the Inter files of `ui/fonts`**

```bash
grep -c "font-family: 'Inter';" ui/fonts/fonts.css
grep -o "UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa[A-Za-z0-9_]*\.woff2" ui/fonts/fonts.css | sort -u
```
Expected: `35`, then the seven names `UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa0ZL7SUc.woff2`, `…1ZL7.woff2`, `…1pL7SUc.woff2`, `…25L7SUc.woff2`, `…2JL7SUc.woff2`, `…2ZL7SUc.woff2` and `…2pL7SUc.woff2`. These are exactly the `SUBSETS` of the script below.

- [ ] **Step 2: The fontTools venv (H-21; the user allowed this download)**

```bash
python -m venv C:/disposable/wasbas/fonttools-venv
C:/disposable/wasbas/fonttools-venv/Scripts/python.exe -m pip install fonttools brotli
C:/disposable/wasbas/fonttools-venv/Scripts/python.exe -c "import brotli, fontTools; print('fonttools', fontTools.version)"
```
Expected:
- pip ends with `Successfully installed brotli-… fonttools-…`, or `Requirement already satisfied` when the venv exists.
- The last line is `fonttools 4.…`.
- If `python` is not found, use `py -3 -m venv C:/disposable/wasbas/fonttools-venv` for the first line.

- [ ] **Step 3: Write the font script**

File: `scripts/wasbas-manual/make-print-fonts.py`
```python
"""Static Inter for the WasBas Handbook print book (handbook Part 0 section 20.2 B4, H-21).

Chrome prints text in a variable font into a PDF as Type 3 glyph outlines; a static font is embedded as a real
TrueType font. ui/fonts holds Inter only as variable woff2 subsets (one file per subset for every weight from 300
to 700, see ui/fonts/fonts.css). This script instances each subset at the weights the print book uses (400, 500
and 600, upright only: Chrome slants italic text from the upright face, as it does with the variable font) and
writes static TrueType files plus a copy of Inter's license to scripts/wasbas-manual/fonts/.
scripts/wasbas-manual/print.css declares them as the font family "Inter Print" with the unicode ranges of
fonts.css. Only the print book uses them; nothing under scripts/ ships.

The build does not run this script; its output is committed. Run it from any directory with a Python that has
fonttools and brotli (brotli reads woff2):

    python -m pip install fonttools brotli
    python scripts/wasbas-manual/make-print-fonts.py
"""

import shutil
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2]
SOURCE_DIR = ROOT / "ui" / "fonts"
OUT_DIR = ROOT / "scripts" / "wasbas-manual" / "fonts"
LICENSE = "Inter-LICENSE.txt"
FAMILY = "Inter"

# The Inter files of ui/fonts/fonts.css, in its order, with the subset name used in the output file name.
SUBSETS = [
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2JL7SUc.woff2", "cyrillic-ext"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa0ZL7SUc.woff2", "cyrillic"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2ZL7SUc.woff2", "greek-ext"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1pL7SUc.woff2", "greek"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2pL7SUc.woff2", "vietnamese"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa25L7SUc.woff2", "latin-ext"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2", "latin"),
]

# The weights of print.css, of the page boxes of print-html.mjs and of the content sheet, with their style names.
WEIGHTS = [(400, "Regular"), (500, "Medium"), (600, "SemiBold")]

# OS/2 fsSelection bits ITALIC, BOLD and REGULAR.
FS_STYLE_BITS = 0x01 | 0x20 | 0x40
FS_REGULAR = 0x40


def fail(message):
    raise SystemExit("make-print-fonts: " + message)


def axis_limits(font, source_name, weight):
    """Pins every axis: wght at the weight, any other axis (for example opsz) at its default."""
    if "fvar" not in font:
        fail(source_name + " is not a variable font")
    limits = {}
    for axis in font["fvar"].axes:
        if axis.axisTag == "wght":
            if not axis.minValue <= weight <= axis.maxValue:
                fail(f"{source_name}: weight {weight} is outside the wght axis {axis.minValue:g} to {axis.maxValue:g}")
            limits["wght"] = weight
        else:
            limits[axis.axisTag] = axis.defaultValue
    if "wght" not in limits:
        fail(source_name + " has no wght axis")
    return limits


def set_names(font, weight, style):
    """Names the instance "Inter <style>" with the PostScript name Inter-<style>, which the PDF shows as BaseFont."""
    name = font["name"]
    for name_id in (1, 2, 3, 4, 6, 16, 17, 21, 22, 25):
        name.removeNames(nameID=name_id)
    full = f"{FAMILY} {style}"
    postscript = f"{FAMILY}-{style}"
    if style == "Regular":
        name.setName(FAMILY, 1, 3, 1, 0x409)
    else:
        name.setName(full, 1, 3, 1, 0x409)
        name.setName(FAMILY, 16, 3, 1, 0x409)
        name.setName(style, 17, 3, 1, 0x409)
    name.setName("Regular", 2, 3, 1, 0x409)
    name.setName(postscript + ";static print instance", 3, 3, 1, 0x409)
    name.setName(full, 4, 3, 1, 0x409)
    name.setName(postscript, 6, 3, 1, 0x409)
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    os2.fsSelection = (os2.fsSelection & ~FS_STYLE_BITS) | (FS_REGULAR if style == "Regular" else 0)
    os2.fsType = 0
    font["head"].macStyle = 0


def make(source, subset, weight, style):
    font = TTFont(str(source), recalcTimestamp=False)
    static = instancer.instantiateVariableFont(font, axis_limits(font, source.name, weight))
    for tag in ("fvar", "gvar"):
        if tag in static:
            fail(f"{source.name} at {weight}: the instance still has a {tag} table")
    set_names(static, weight, style)
    static.flavor = None
    static.flavorData = None
    static.recalcTimestamp = False
    target = OUT_DIR / f"{FAMILY}-{style}-{subset}.ttf"
    static.save(str(target))
    glyphs = len(static.getGlyphOrder())
    check = TTFont(str(target))
    if check.flavor is not None or "fvar" in check or "glyf" not in check:
        fail(f"{target.name} is not a static TrueType font")
    check.close()
    print(f"make-print-fonts: {target.relative_to(ROOT).as_posix()} ({target.stat().st_size} bytes, {glyphs} glyphs)")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for file_name, subset in SUBSETS:
        source = SOURCE_DIR / file_name
        if not source.is_file():
            fail(f"{source} is missing")
        for weight, style in WEIGHTS:
            make(source, subset, weight, style)
    shutil.copyfile(SOURCE_DIR / LICENSE, OUT_DIR / LICENSE)
    count = len(SUBSETS) * len(WEIGHTS)
    print(f"make-print-fonts: {count} fonts and {LICENSE} written to {OUT_DIR.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
```

- [ ] **Step 4: Make the fonts**

```bash
C:/disposable/wasbas/fonttools-venv/Scripts/python.exe -I scripts/wasbas-manual/make-print-fonts.py
ls scripts/wasbas-manual/fonts | wc -l
du -cb scripts/wasbas-manual/fonts/*.ttf | tail -n 1
```
Expected:
- 21 lines `make-print-fonts: scripts/wasbas-manual/fonts/Inter-<Style>-<subset>.ttf (<n> bytes, <g> glyphs)`, then `make-print-fonts: 21 fonts and Inter-LICENSE.txt written to scripts/wasbas-manual/fonts`.
- `22` files.
- The total size of the TTFs, roughly 0.5–1.5 MB. Record it in the task report.
- A `make-print-fonts:` error stops the task: report its text.

- [ ] **Step 5: The new files stay outside the source hash**

```bash
node --input-type=module -e "import {hashedPaths} from './scripts/wasbas-manual/hash.mjs'; const p = hashedPaths('.'); console.log(p.length, p.filter((x) => x.includes('/fonts/') || x.endsWith('.py')).length)"
```
Expected: two numbers, and the second is `0`. `hash.mjs:42-44` hashes only `.mjs`, `.css` and `.html` files directly in `scripts/wasbas-manual/`, and `run.go:302-312` does the same in Go (CR-M4b-4). `build.json` changes in this task only because `print.css` and `print-html.mjs` are hashed. The full build in Step 9 records the new `sourceHash` and the new `pdf`.

- [ ] **Step 6: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pagePrepare" --direction upstream --repo .
```
Expected: LOW or UNKNOWN. `pdf.mjs` sends its source through `inPageCall`. Confirm with `git grep -n "pagePrepare" -- scripts/wasbas-manual`, which should show only `print-html.mjs` and `pdf.mjs`, and go on. `BOX_FONT` is a module constant; `pageCss` reads it and its body is not edited.

- [ ] **Step 7: `print.css` uses only the static family**

Edit: `scripts/wasbas-manual/print.css`
Old:
```css
   Headings h1-h3 get no generated content, because Chrome copies their text into the PDF outline, which pdf.mjs
   compares with the HTML. */
```
New:
```css
   Headings h1-h3 get no generated content, because Chrome copies their text into the PDF outline, which pdf.mjs
   compares with the HTML. */

/* ---- Fonts ------------------------------------------------------------------------------------------------ */

/* "Inter Print" is the static Inter of fonts/ (make-print-fonts.py, M4b B4). Chrome embeds a variable font as Type 3
   glyphs and a static one as a TrueType font, so the book sets its text only in this family, never in the variable
   "Inter" of /fonts/fonts.css. One face per weight (400, 500, 600) and Inter subset, with the unicode ranges of
   fonts.css; Chrome slants italic text from the upright face. The URLs resolve to /__wbm/fonts/ (serve.mjs). */

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url("fonts/Inter-Regular-cyrillic-ext.ttf") format("truetype");
  unicode-range: U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url("fonts/Inter-Regular-cyrillic.ttf") format("truetype");
  unicode-range: U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url("fonts/Inter-Regular-greek-ext.ttf") format("truetype");
  unicode-range: U+1F00-1FFF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url("fonts/Inter-Regular-greek.ttf") format("truetype");
  unicode-range: U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url("fonts/Inter-Regular-vietnamese.ttf") format("truetype");
  unicode-range: U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url("fonts/Inter-Regular-latin-ext.ttf") format("truetype");
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url("fonts/Inter-Regular-latin.ttf") format("truetype");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url("fonts/Inter-Medium-cyrillic-ext.ttf") format("truetype");
  unicode-range: U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url("fonts/Inter-Medium-cyrillic.ttf") format("truetype");
  unicode-range: U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url("fonts/Inter-Medium-greek-ext.ttf") format("truetype");
  unicode-range: U+1F00-1FFF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url("fonts/Inter-Medium-greek.ttf") format("truetype");
  unicode-range: U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url("fonts/Inter-Medium-vietnamese.ttf") format("truetype");
  unicode-range: U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url("fonts/Inter-Medium-latin-ext.ttf") format("truetype");
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url("fonts/Inter-Medium-latin.ttf") format("truetype");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url("fonts/Inter-SemiBold-cyrillic-ext.ttf") format("truetype");
  unicode-range: U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url("fonts/Inter-SemiBold-cyrillic.ttf") format("truetype");
  unicode-range: U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url("fonts/Inter-SemiBold-greek-ext.ttf") format("truetype");
  unicode-range: U+1F00-1FFF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url("fonts/Inter-SemiBold-greek.ttf") format("truetype");
  unicode-range: U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url("fonts/Inter-SemiBold-vietnamese.ttf") format("truetype");
  unicode-range: U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url("fonts/Inter-SemiBold-latin-ext.ttf") format("truetype");
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}

@font-face {
  font-family: 'Inter Print';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url("fonts/Inter-SemiBold-latin.ttf") format("truetype");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
```

Edit: `scripts/wasbas-manual/print.css`
Old:
```css
@page wbm-toc:right {
  margin: 20mm 18mm 22mm 22mm;
  @bottom-right {
    content: counter(page);
    font: 600 8.5pt/1 Inter, system-ui, sans-serif;
    color: #1b1d21;
    text-align: right;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-toc:left {
  margin: 20mm 22mm 22mm 18mm;
  @bottom-left {
    content: counter(page);
    font: 600 8.5pt/1 Inter, system-ui, sans-serif;
    color: #1b1d21;
    text-align: left;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-index:right {
  margin: 20mm 18mm 22mm 22mm;
  @top-right {
    content: "Index";
    font: 500 7.5pt/1.2 Inter, system-ui, sans-serif;
    color: #565c66;
    letter-spacing: 0.02em;
    text-align: right;
    vertical-align: bottom;
    padding-bottom: 7mm;
  }
  @bottom-right {
    content: counter(page);
    font: 600 8.5pt/1 Inter, system-ui, sans-serif;
    color: #1b1d21;
    text-align: right;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-index:left {
  margin: 20mm 22mm 22mm 18mm;
  @top-left {
    content: "Index";
    font: 500 7.5pt/1.2 Inter, system-ui, sans-serif;
    color: #565c66;
    letter-spacing: 0.02em;
    text-align: left;
    vertical-align: bottom;
    padding-bottom: 7mm;
  }
  @bottom-left {
    content: counter(page);
    font: 600 8.5pt/1 Inter, system-ui, sans-serif;
    color: #1b1d21;
    text-align: left;
    vertical-align: top;
    padding-top: 8mm;
  }
}
```
New:
```css
@page wbm-toc:right {
  margin: 20mm 18mm 22mm 22mm;
  @bottom-right {
    content: counter(page);
    font: 600 8.5pt/1 'Inter Print', system-ui, sans-serif;
    color: #1b1d21;
    text-align: right;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-toc:left {
  margin: 20mm 22mm 22mm 18mm;
  @bottom-left {
    content: counter(page);
    font: 600 8.5pt/1 'Inter Print', system-ui, sans-serif;
    color: #1b1d21;
    text-align: left;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-index:right {
  margin: 20mm 18mm 22mm 22mm;
  @top-right {
    content: "Index";
    font: 500 7.5pt/1.2 'Inter Print', system-ui, sans-serif;
    color: #565c66;
    letter-spacing: 0.02em;
    text-align: right;
    vertical-align: bottom;
    padding-bottom: 7mm;
  }
  @bottom-right {
    content: counter(page);
    font: 600 8.5pt/1 'Inter Print', system-ui, sans-serif;
    color: #1b1d21;
    text-align: right;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-index:left {
  margin: 20mm 22mm 22mm 18mm;
  @top-left {
    content: "Index";
    font: 500 7.5pt/1.2 'Inter Print', system-ui, sans-serif;
    color: #565c66;
    letter-spacing: 0.02em;
    text-align: left;
    vertical-align: bottom;
    padding-bottom: 7mm;
  }
  @bottom-left {
    content: counter(page);
    font: 600 8.5pt/1 'Inter Print', system-ui, sans-serif;
    color: #1b1d21;
    text-align: left;
    vertical-align: top;
    padding-top: 8mm;
  }
}
```

The content sheet sets `.wbm-chapter`, buttons and the output label through `var(--wbm-font)`. This override makes it the print family:

Edit: `scripts/wasbas-manual/print.css`
Old:
```css
  --wbp-code-bg: #fbfbfc;
  --wbp-cover-accent: #79a8ff;
}
```
New:
```css
  --wbp-code-bg: #fbfbfc;
  --wbp-cover-accent: #79a8ff;
  --wbm-font: 'Inter Print', system-ui, sans-serif;
}
```

Edit: `scripts/wasbas-manual/print.css`
Old:
```css
  font-family: Inter, system-ui, sans-serif;
  font-size: 10pt;
```
New:
```css
  font-family: 'Inter Print', system-ui, sans-serif;
  font-size: 10pt;
```

Edit: `scripts/wasbas-manual/print.css`
Old:
```css
  font: 600 6.8pt/9pt Inter, system-ui, sans-serif;
```
New:
```css
  font: 600 6.8pt/9pt 'Inter Print', system-ui, sans-serif;
```

- [ ] **Step 8: `print-html.mjs`: margin boxes and the font check**

Edit: `scripts/wasbas-manual/print-html.mjs`
Old:
```js
const BOX_FONT = 'Inter, system-ui, sans-serif';
```
New:
```js
// The static print family of print.css (M4b B4); the variable Inter would print as Type 3 glyphs.
const BOX_FONT = "'Inter Print', system-ui, sans-serif";
```

Edit: `scripts/wasbas-manual/print-html.mjs`
Old:
```js
//   - waits for the fonts of §7.1;
```
New:
```js
//   - waits for the print fonts: the static "Inter Print" of print.css (M4b B4) and JetBrains Mono;
```

Edit: `scripts/wasbas-manual/print-html.mjs`
Old:
```js
  const faces = ['400 10pt Inter', '500 10pt Inter', '600 10pt Inter', '400 10pt "JetBrains Mono"', '600 10pt "JetBrains Mono"'];
```
New:
```js
  const faces = ['400 10pt "Inter Print"', '500 10pt "Inter Print"', '600 10pt "Inter Print"', '400 10pt "JetBrains Mono"', '600 10pt "JetBrains Mono"'];
```

```bash
node --check scripts/wasbas-manual/print-html.mjs && ! grep -n "Inter," scripts/wasbas-manual/print.css scripts/wasbas-manual/print-html.mjs
```
Expected: no syntax output, grep prints nothing and the line exits 0 (`!` turns a match into a failure): no rule names the variable `Inter` any more.

- [ ] **Step 9: Full build**

```bash
npm run build:wasbas-manual
```
Expected, exit 0:
- `wasbas-manual: screenshots: 0 rendered, 3 kept`.
- Two or three `wasbas-manual: pdf: print N: … pages, … blank pages planned` lines.
- The font line `wasbas-manual: pdf: <n> fonts embedded (0 as Type 3): …`. It lists `Inter-Medium`, `Inter-Regular` and `Inter-SemiBold`, then the JetBrains Mono names.
- `wasbas-manual: pdf: <pages> pages, <bytes> bytes`, where pages is 50 or within a page or two of it. Record the byte count; the old book had 1 848 112 bytes.
- `wasbas-manual: wrote ui/wasbas-manual (9 files, 43 examples)`.
- On Windows, a `chrome: profile cleanup deferred: …` line may appear.

If the Type 3 count is not `0`, or no `Inter-` name is listed, stop and report the font line: a print rule still reaches the variable Inter. If Chrome does not start, see Part 0 §16.

- [ ] **Step 10: Check, test and list the outputs**

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
npm run test:wasbas-manual
git status --porcelain -uall ui/wasbas-manual scripts/wasbas-manual
```
Expected:
- `--check` prints `wasbas-manual: up to date` with no warning: the PDF is fresh again.
- `ok` for the three Go packages, and `# fail 0`.
- `git status` lists exactly:
  - ` M scripts/wasbas-manual/print-html.mjs` and ` M scripts/wasbas-manual/print.css`;
  - ` M ui/wasbas-manual/build.json` and ` M ui/wasbas-manual/wasbas-handbook.pdf`;
  - `?? scripts/wasbas-manual/make-print-fonts.py`;
  - 22 `?? scripts/wasbas-manual/fonts/…` lines (21 `.ttf` and `Inter-LICENSE.txt`).
- If another path under `ui/wasbas-manual/` shows up, add it to the commit below.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): static Inter for the print book" -m "make-print-fonts.py instances the variable Inter subsets of ui/fonts at 400, 500 and 600 with fontTools; print.css sets the book in the static 'Inter Print' family, so the PDF embeds TrueType fonts instead of Type 3 glyphs." -- scripts/wasbas-manual/make-print-fonts.py scripts/wasbas-manual/fonts/*.ttf scripts/wasbas-manual/fonts/Inter-LICENSE.txt scripts/wasbas-manual/print.css scripts/wasbas-manual/print-html.mjs ui/wasbas-manual/build.json ui/wasbas-manual/wasbas-handbook.pdf
```
Expected: the commit holds the 28 paths listed in Step 10. `.gitattributes` `* text=auto` treats the TTFs as binary (they contain NUL bytes), and the PDF is `binary` (`.gitattributes:155`).

### Task M4b-5: held keys in examples (B5)

**Files:**
- Modify: `scripts/wasbas-manual/markdown.mjs`
- Modify: `scripts/wasbas-manual/render-html.mjs`
- Modify: `scripts/wasbas-manual/screenshots.mjs`
- Modify: `scripts/wasbas-manual/shot.html`
- Modify: `internal/wasbas/manual/run.go`
- Modify: `ui/wasbas-manual/build.json` and `ui/wasbas-manual/examples.json` (both generated)
- Test: `scripts/wasbas-manual/markdown.test.mjs` (one case, and two `KEY_` constants in its reference fixture)
- Temporary, never committed: `documentation/wasbas-manual/en/98-hold-check.md` (created in Step 10, deleted in Step 11) and a one-line edit of `documentation/wasbas-manual/manual.json` (undone in Step 11)

**How the frame meaning lines up in both runners:**
- **Go:** `host.NewMedia` applies the key script at frame count 0, and `Media.Flip` applies it after each count increment (`internal/wasbas/host/media.go:80-123`). `TestMediaKeyScript` (`internal/wasbas/interp/media_test.go:55-64`) pins this.
- **JS key script:** `input.js:121-205` is the same key script, read from `options.keyEvents`. The headless Flip of `gfx2d.js:109-123` applies it. The runner's Flip passes a time stamp and skips it.
- **The page:** `KeyDown` reads the `input.js` counters (`input.js:258`). So the page installs `input.js` again with the presses and applies the script after each Flip.

- [ ] **Step 1: Check the tree and the baseline**

```bash
git status --short scripts/wasbas-manual internal/wasbas/manual ui/wasbas-manual documentation/wasbas-manual
node scripts/wasbas-manual/build.mjs --check
```
Expected: `git status` prints nothing, and `--check` prints `wasbas-manual: up to date` (M4b-4 left a fresh PDF). A foreign change in a listed path stops the task: report it.

- [ ] **Step 2: Impact analysis**

Run each line as its own shell call:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "basicOptions" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "takeFence" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "exampleImage" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "exampleJson" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "renderScreenshots" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "RunExample" --direction upstream --repo .
```
Expected: LOW or UNKNOWN. The inline script of `shot.html` is not indexed. Confirm the callers:
```bash
git grep -n -e "basicOptions(" -e "takeFence(" -e "exampleImage(" -e "exampleJson(" -e "renderScreenshots" -e "wbmShot" -- scripts/wasbas-manual
git grep -n "RunExample(" -- internal/wasbas/manual
```
Expected:
- First grep:
  - `basicOptions` and `exampleImage` only in `markdown.mjs`; `takeFence` only in `markdown.mjs` (definition and `blockRule`).
  - `exampleJson` only in `render-html.mjs`.
  - `renderScreenshots` in `screenshots.mjs` and `build.mjs`.
  - `wbmShot` in `shot.html` and `screenshots.mjs`.
- Second grep: `run.go` (definition) and `examples_test.go`. No package outside `internal/wasbas/manual` imports it.

What to do with the result:
- CRITICAL for one of these files: stop and report.
- HIGH: record it, confirm with the greps above, and go on.
- UNKNOWN: confirm with the greps above and go on.

- [ ] **Step 3: Write the test first**

Edit: `scripts/wasbas-manual/markdown.test.mjs`
Old:
```js
    { name: 'LineInput', aliases: ['Line Input'], kind: 'statement', category: 'console', doc: '', example: '', suspends: true, signatures: [] },
  ],
```
New:
```js
    { name: 'LineInput', aliases: ['Line Input'], kind: 'statement', category: 'console', doc: '', example: '', suspends: true, signatures: [] },
    { name: 'KEY_RIGHT', aliases: [], kind: 'const', category: 'input', doc: '', example: '', suspends: false, signatures: [] },
    { name: 'KEY_SPACE', aliases: [], kind: 'const', category: 'input', doc: '', example: '', suspends: false, signatures: [] },
  ],
```

Edit: `scripts/wasbas-manual/markdown.test.mjs`
Old:
```js
test('the screenshot name follows the keys text', () => {
  const image = (keys) => render(chapter('shot', ['', `${F}basic graphics keys="${keys}"`, 'Screen 320, 180', F, ''])).parsed.examples[0].image;
  assert.match(image('a'), /^img\/ex-[0-9a-f]{16}\.png$/);
  assert.notEqual(image('a'), image('b'));
});
```
New:
```js
test('the screenshot name follows the keys text', () => {
  const image = (keys) => render(chapter('shot', ['', `${F}basic graphics keys="${keys}"`, 'Screen 320, 180', F, ''])).parsed.examples[0].image;
  assert.match(image('a'), /^img\/ex-[0-9a-f]{16}\.png$/);
  assert.notEqual(image('a'), image('b'));
});

// M4b B5: hold="KEY@frame+frames ..." scripts held keys for run and graphics examples; the screenshot name changes
// only when there are presses.
test('a hold attribute lists key presses and is checked', () => {
  const shot = (attrs) => render(chapter('hold', ['', `${F}basic graphics frames=10${attrs}`, 'Screen 320, 180', F, '']));
  const held = shot(' hold="right@0+3 SPACE@5"');
  assert.deepEqual(held.errors, []);
  assert.deepEqual(held.parsed.examples[0].hold, [{ frame: 0, key: 'RIGHT', hold: 3 }, { frame: 5, key: 'SPACE', hold: 1 }]);
  assert.notEqual(held.parsed.examples[0].image, shot('').parsed.examples[0].image);
  const bad = render(chapter('bad', ['', `${F}basic hold="RITE@0"`, 'Print 1', F, '', `${F}basic no-run hold="RIGHT@0"`, 'Do', 'Loop', F, '']));
  assert.deepEqual(bad.errors.map((e) => e.line), [7, 11]);
  assert.match(bad.errors[0].message, /unknown key 'RITE' in hold/);
  assert.match(bad.errors[1].message, /'hold' needs a run or graphics example/);
});
```

- [ ] **Step 4: Run it and see it fail**

```bash
npm run test:wasbas-manual
```
Expected: exactly one failing test, `a hold attribute lists key presses and is checked`, because `held.errors` holds `unknown attribute 'hold' on a basic block`. Every other test passes, including the M4b-2 case: the two new constants change nothing there.

- [ ] **Step 5: `markdown.mjs`: the `hold` attribute**

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
const BASIC_ATTRS = new Set(['title', 'stdin', 'keys', 'graphics', 'frames', 'error', 'runtime-error', 'no-run', 'fragment', 'project', 'file']);
```
New:
```js
const BASIC_ATTRS = new Set(['title', 'stdin', 'keys', 'hold', 'graphics', 'frames', 'error', 'runtime-error', 'no-run', 'fragment', 'project', 'file']);
const HOLD_RE = /^([A-Za-z0-9]+)@([0-9]{1,6})(?:\+([0-9]{1,6}))?$/;
```

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
/**
 * exampleImage is img/ex-<16 hex>.png over everything that decides the picture: the files, the frame
 * count, the stdin and keys text and the digest of the runtime assets the screenshot harness serves.
 */
export function exampleImage(files, frames, stdin = '', keys = '', assetsDigest = '') {
  const hash = createHash('sha256');
  for (const f of files) hash.update(`${f.name}\x00${f.text}\x00`, 'utf8');
  hash.update(`frames=${frames}\x00stdin=${stdin}\x00keys=${keys}\x00assets=${assetsDigest}`, 'utf8');
  return `img/ex-${hash.digest('hex').slice(0, 16)}.png`;
}
```
New:
```js
/**
 * exampleImage is img/ex-<16 hex>.png over everything that decides the picture: the files, the frame
 * count, the stdin and keys text, the digest of the runtime assets the screenshot harness serves and,
 * only when there are any, the hold presses (M4b B5), so an example without them keeps its name.
 */
export function exampleImage(files, frames, stdin = '', keys = '', assetsDigest = '', hold = []) {
  const hash = createHash('sha256');
  for (const f of files) hash.update(`${f.name}\x00${f.text}\x00`, 'utf8');
  hash.update(`frames=${frames}\x00stdin=${stdin}\x00keys=${keys}\x00assets=${assetsDigest}`, 'utf8');
  if (hold.length) hash.update(`\x00hold=${hold.map((p) => `${p.key}@${p.frame}+${p.hold}`).join(' ')}`, 'utf8');
  return `img/ex-${hash.digest('hex').slice(0, 16)}.png`;
}
```

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
function basicOptions(ctx, attrs, line) {
  let ok = true;
```
New:
```js
/**
 * parseHold reads the hold attribute of a run or graphics example (M4b B5): presses separated by spaces, each
 * KEY@frame or KEY@frame+frames. KEY is the name of a KEY_ constant without KEY_ (case-insensitive, as host.KeyCode
 * reads it; kept upper-case). frame is when the key goes down: 0 is before the first Flip, n after Flip n. frames is
 * how long it stays down, 1 or more (default 1). Overlapping presses of one key keep it down until the last one
 * ends, as in the Go key script. A graphics example shows frame `frames`, so its presses must start before it.
 * Returns {presses: [{frame, key, hold}], error}.
 */
function parseHold(text, lookups, frames) {
  const presses = [];
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return { presses, error: `'hold' needs at least one press, such as hold="RIGHT@0+30"` };
  for (const word of words) {
    const m = HOLD_RE.exec(word);
    const hold = m && m[3] !== undefined ? Number(m[3]) : 1;
    if (!m || hold < 1) {
      return { presses, error: `bad press '${word}' in hold; write KEY@frame or KEY@frame+frames, such as RIGHT@0+30, with frame 0 or more and frames 1 or more (at most 6 digits each)` };
    }
    const constant = lookups.builtins.get(`key_${m[1].toLowerCase()}`);
    if (!constant || constant.kind !== 'const') {
      return { presses, error: `unknown key '${m[1]}' in hold; use the name of a KEY_ constant without KEY_, such as RIGHT or SPACE` };
    }
    const frame = Number(m[2]);
    if (frames > 0 && frame >= frames) {
      return { presses, error: `the press '${word}' in hold starts at frame ${frame}, but the screenshot shows frame ${frames}; start it earlier` };
    }
    presses.push({ frame, key: m[1].toUpperCase(), hold });
  }
  return { presses, error: '' };
}

function basicOptions(ctx, attrs, line) {
  let ok = true;
```

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
  for (const name of ['stdin', 'keys']) {
    if (attrs.has(name) && !RUNNING_MODES.has(mode)) fail(`'${name}' needs a mode that runs the program`);
  }
```
New:
```js
  for (const name of ['stdin', 'keys']) {
    if (attrs.has(name) && !RUNNING_MODES.has(mode)) fail(`'${name}' needs a mode that runs the program`);
  }
  let hold = [];
  if (attrs.has('hold')) {
    if (mode !== 'run' && mode !== 'graphics') {
      fail("'hold' needs a run or graphics example");
    } else {
      const parsed = parseHold(attrs.get('hold'), ctx.lookups, frames);
      if (parsed.error) fail(parsed.error);
      else hold = parsed.presses;
    }
  }
```

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
    keys: attrs.get('keys') || '',
    frames,
```
New:
```js
    keys: attrs.get('keys') || '',
    hold,
    frames,
```

Edit: `scripts/wasbas-manual/markdown.mjs`
Old:
```js
    keys: opts.keys,
    frames: opts.frames,
    output,
    error: opts.error,
    runtimeError: opts.runtimeError,
    image: opts.mode === 'graphics' ? exampleImage(files, opts.frames, opts.stdin, opts.keys, ctx.assetsDigest) : '',
```
New:
```js
    keys: opts.keys,
    hold: opts.hold,
    frames: opts.frames,
    output,
    error: opts.error,
    runtimeError: opts.runtimeError,
    image: opts.mode === 'graphics' ? exampleImage(files, opts.frames, opts.stdin, opts.keys, ctx.assetsDigest, opts.hold) : '',
```

- [ ] **Step 6: `render-html.mjs`: `hold` in `examples.json`, then the unit tests**

Edit: `scripts/wasbas-manual/render-html.mjs`
Old:
```js
    keys: ex.keys,
    frames: ex.frames,
```
New:
```js
    keys: ex.keys,
    hold: ex.hold.map((p) => ({ frame: p.frame, key: p.key, hold: p.hold })),
    frames: ex.frames,
```

```bash
node --check scripts/wasbas-manual/markdown.mjs && node --check scripts/wasbas-manual/render-html.mjs && npm run test:wasbas-manual
```
Expected: no syntax output, and the test run ends with `# fail 0`; the new case passes.

- [ ] **Step 7: The Go runner**

Edit: `internal/wasbas/manual/run.go`
Old:
```go
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
)
```
New:
```go
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/service"
	"aurago/internal/wasbas/source"
)
```

Edit: `internal/wasbas/manual/run.go`
Old:
```go
// Example is one entry of examples.json (Part 0 section 6).
type Example struct {
	ID           string        `json:"id"`
	Chapter      string        `json:"chapter"`
	Source       string        `json:"source"`
	Line         int           `json:"line"`
	Title        string        `json:"title"`
	Files        []ExampleFile `json:"files"`
	Mode         string        `json:"mode"`
	Stdin        string        `json:"stdin"`
	Keys         string        `json:"keys"`
	Frames       int           `json:"frames"`
	Output       *string       `json:"output"`
	Error        string        `json:"error"`
	RuntimeError int           `json:"runtimeError"`
	Image        string        `json:"image"`
}
```
New:
```go
// Example is one entry of examples.json (Part 0 section 6). Hold is the key
// script of the hold attribute (section 20.2 B5); RunExample passes it as
// interp.Options.KeyEvents.
type Example struct {
	ID           string          `json:"id"`
	Chapter      string          `json:"chapter"`
	Source       string          `json:"source"`
	Line         int             `json:"line"`
	Title        string          `json:"title"`
	Files        []ExampleFile   `json:"files"`
	Mode         string          `json:"mode"`
	Stdin        string          `json:"stdin"`
	Keys         string          `json:"keys"`
	Hold         []host.KeyEvent `json:"hold"`
	Frames       int             `json:"frames"`
	Output       *string         `json:"output"`
	Error        string          `json:"error"`
	RuntimeError int             `json:"runtimeError"`
	Image        string          `json:"image"`
}
```

Edit: `internal/wasbas/manual/run.go`
Old:
```go
// example has one; graphics runs MaxFrames frames; error, no-run and fragment
// only compile or parse.
```
New:
```go
// example has one; graphics runs MaxFrames frames; error, no-run and fragment
// only compile or parse. The hold presses of run and graphics examples are the
// run's key script, interp.Options.KeyEvents, checked by
// service.ValidateKeyEvents as service.Run checks them (section 20.2 B5).
```

Edit: `internal/wasbas/manual/run.go`
Old:
```go
	opts := interp.Options{Stdin: stdinLines(e.Stdin), Keys: e.Keys, Assets: assets}
```
New:
```go
	if err := service.ValidateKeyEvents(e.Hold); err != nil {
		return fmt.Errorf("hold: %w", err)
	}
	opts := interp.Options{Stdin: stdinLines(e.Stdin), Keys: e.Keys, KeyEvents: e.Hold, Assets: assets}
```

```bash
gofmt -l internal/wasbas/manual
go test ./internal/wasbas/manual -run '^TestExamples$' -count=1
```
Expected:
- `gofmt` prints nothing. If it lists `run.go`, run `gofmt -w internal/wasbas/manual/run.go` (the struct's column alignment) and check again.
- `ok  	aurago/internal/wasbas/manual`: the 43 committed examples still pass; their `examples.json` has no `hold` yet, which decodes as none.

There is no import cycle: `service` imports `compiler`, `diag`, `format`, `host`, `interp`, `ir`, `project`, `sema` and `source`, and none of them imports `manual`.

- [ ] **Step 8: The screenshot page**

Edit: `scripts/wasbas-manual/screenshots.mjs`
Old:
```js
        keys: typeof example.keys === 'string' ? example.keys : '',
        assets: '/__assets/',
```
New:
```js
        keys: typeof example.keys === 'string' ? example.keys : '',
        hold: Array.isArray(example.hold) ? example.hold : [],
        assets: '/__assets/',
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
// and calls wbmShot.run(spec) once per graphics example; spec is {wasm, map, frames, stdin, keys, assets}.
```
New:
```js
// and calls wbmShot.run(spec) once per graphics example; spec is {wasm, map, frames, stdin, keys, hold, assets}.
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
//   - the example's keys typed when the run starts, and its Input lines typed when the runner asks;
//   - assets fetched from /__assets/.
```
New:
```js
//   - the example's keys typed when the run starts, and its Input lines typed when the runner asks;
//   - the example's hold presses as the runtime's key script (see the wbmShot installer);
//   - assets fetched from /__assets/.
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
  // The runner's createHost call passes no maxFrames. This installer runs inside it, after the runtime's own
  // modules, and sets the limit of the run being shot.
  R.modules.wbmShot = function (host) {
    if (!current || current.host) return;
    current.host = host;
    host.maxFrames = current.frames;
  };
```
New:
```js
  // The runner's createHost call passes no maxFrames and no keyEvents. This installer runs inside it, after the
  // runtime's own modules, and sets the limit of the run being shot. An example with hold presses (handbook Part 0
  // section 20.2 B5) gets the runtime's own headless key script, the mirror of interp.Options.KeyEvents: input.js
  // is installed again with the presses as options.keyEvents, which checks them and applies frame 0 at once
  // (before the first Flip). The runner performs a Flip with a time stamp, and gfx2d.js runs the key script only
  // on a headless Flip, so the wrapper runs it after each Flip with the frame count that Flip reached. KeyDown
  // reads the same counters, so the picture shows the state of the Go run. session.keydown is not used: it also
  // feeds the InKey queue, turns F5 into the IDE shortcut and does not count a second press of a held key.
  R.modules.wbmShot = function (host, options) {
    if (!current || current.host) return;
    current.host = host;
    host.maxFrames = current.frames;
    if (current.hold.length === 0) return;
    R.modules.input(host, Object.assign({}, options, { keyEvents: current.hold }));
    const flip = host.performers.flip;
    host.performers.flip = function (now) {
      flip(now);
      if (typeof now === 'number') host.input.script(host.gfx.frames);
    };
  };
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
    const keys = keyEvents(String(spec.keys || ''));
    if (keys.length > KEYS_MAX) throw new Error('more than ' + KEYS_MAX + ' keys');
```
New:
```js
    const keys = keyEvents(String(spec.keys || ''));
    if (keys.length > KEYS_MAX) throw new Error('more than ' + KEYS_MAX + ' keys');
    // The hold presses ({frame, key, hold}, handbook Part 0 section 20.2 B5); input.js checks them like Go does.
    const hold = Array.isArray(spec.hold) ? spec.hold : [];
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
    current = { frames: frames, host: null };
```
New:
```js
    current = { frames: frames, host: null, hold: hold };
```

```bash
node --check scripts/wasbas-manual/screenshots.mjs && node -e "const s = require('fs').readFileSync('scripts/wasbas-manual/shot.html', 'utf8'); const i = s.indexOf('<script>'); new Function(s.slice(i + 8, s.indexOf('</script>', i))); console.log('shot.html script parses')"
```
Expected: `shot.html script parses`. The head's tags are `<script src=…>`, so `indexOf('<script>')` finds the inline harness.

What the page relies on:
- An unknown key or a bad number makes `input.js` throw inside `createHost`. The rejected start promise then becomes `runner: wasbas: …` through the existing `started.catch` in `shoot`.
- `R.modules` runs its installers in registration order (`core.js:474`), so `wbmShot` runs after `gfx2d.js` and `input.js`. `host.performers.flip` and `host.gfx` exist by then (`gfx2d.js:67`, `:109`).

- [ ] **Step 9: Refresh the outputs and prove ids and image names stay**

```bash
node scripts/wasbas-manual/build.mjs --html-only && git status --short ui/wasbas-manual && git diff --numstat ui/wasbas-manual/examples.json
```
Expected:
- `wasbas-manual: wrote ui/wasbas-manual (8 files, 43 examples)`.
- `git status`: exactly ` M ui/wasbas-manual/build.json` and ` M ui/wasbas-manual/examples.json`.
- `43	0	ui/wasbas-manual/examples.json`: one added `"hold": [],` line per example and no removed line, so no `id` or `image` changed. Any other numstat stops the task: report the diff.

- [ ] **Step 10: Temporary check in both runners (not committed)**

A scratch chapter holds three examples:
1. A graphics example whose box moves with RIGHT held at frames 0–2 and 7–11. The second press runs past the end of the run, so an off-by-one frame in either direction changes where the box ends.
2. The same picture drawn directly at the expected place.
3. The same presses as a run example, whose Go output must be ` 28` (4 + 6 moves of 4).

If anything in this step fails, still do Step 11 first, then stop and report.

File: `documentation/wasbas-manual/en/98-hold-check.md`
````markdown
---
id: hold-check
title: Hold check
summary: Temporary check of the hold attribute; never committed.
---

A held key moves the box 4 pixels per frame.

```basic graphics frames=10 hold="RIGHT@0+3 right@7+5"
Screen 64, 32
Dim x As Integer
Dim i As Integer
x = 4
For i = 1 To 10
    If KeyDown(KEY_RIGHT) Then
        x = x + 4
    End If
    Cls RGB(16, 24, 48)
    Rect x, 12, 8, 8, RGB(255, 200, 0)
    Flip
Next
```

The same picture, drawn without keys.

```basic graphics
Screen 64, 32
Cls RGB(16, 24, 48)
Rect 28, 12, 8, 8, RGB(255, 200, 0)
Flip
```

The same presses on the Go runner, which prints where the box ends.

```basic hold="RIGHT@0+3 right@7+5"
Dim x As Integer
Dim i As Integer
x = 4
For i = 1 To 10
    If KeyDown(KEY_RIGHT) Then
        x = x + 4
    End If
    Flip
Next
Print x
```
```output
 28
```
````

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
"color": "#D85A30", "chapters": []},
```
New:
```json
"color": "#D85A30", "chapters": ["98-hold-check"]},
```

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected, exit 0:
- `wasbas-manual: screenshot img/ex-<16 hex>.png: hold-check-1, 64x32, done after 10 frames`.
- `wasbas-manual: screenshot img/ex-<16 hex>.png: hold-check-2, 64x32, done after 1 frames`.
- `wasbas-manual: screenshots: 2 rendered, 3 kept`.
- The `--no-pdf keeps the old wasbas-handbook.pdf, which is now stale; …` line.
- `wasbas-manual: wrote ui/wasbas-manual (11 files, 46 examples)`.

If Chrome does not start, see Part 0 §16.

```bash
node -e "const fs = require('fs'); const ex = JSON.parse(fs.readFileSync('ui/wasbas-manual/examples.json', 'utf8')).examples.filter((e) => e.chapter === 'hold-check'); for (const e of ex) console.log(e.id, e.mode, JSON.stringify(e.hold), e.image); const shots = ex.filter((e) => e.image).map((e) => fs.readFileSync('ui/wasbas-manual/' + e.image)); console.log(shots.length === 2 && shots[0].equals(shots[1]) ? 'same picture' : 'DIFFERENT pictures');"
```
Expected:
```
hold-check-1 graphics [{"frame":0,"key":"RIGHT","hold":3},{"frame":7,"key":"RIGHT","hold":5}] img/ex-<16 hex>.png
hold-check-2 graphics [] img/ex-<16 hex>.png
hold-check-3 run [{"frame":0,"key":"RIGHT","hold":3},{"frame":7,"key":"RIGHT","hold":5}]
same picture
```
`same picture` means the browser ended the box at x = 28. An ignored hold would leave it at 4. A frame late would give 24, and a frame early 32.

```bash
go test ./internal/wasbas/manual -run '^TestExamples$/^hold-check-' -count=1 -v
```
Expected: `--- PASS: TestExamples/hold-check-1`, `--- PASS: TestExamples/hold-check-2`, `--- PASS: TestExamples/hold-check-3`, `--- PASS: TestExamples`, then `ok  	aurago/internal/wasbas/manual`. hold-check-3 passing means the Go run printed ` 28` with the same presses; without them it prints ` 4` and fails with `output differs`.

- [ ] **Step 11: Remove the scratch chapter**

```bash
rm documentation/wasbas-manual/en/98-hold-check.md
```
Expected: no output.

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
"color": "#D85A30", "chapters": ["98-hold-check"]},
```
New:
```json
"color": "#D85A30", "chapters": []},
```

```bash
node scripts/wasbas-manual/build.mjs --no-pdf && git status --porcelain -uall documentation/wasbas-manual ui/wasbas-manual && git diff --numstat ui/wasbas-manual/examples.json
```
Expected:
- The build prints `wasbas-manual: screenshots: 0 rendered, 3 kept`, the `--no-pdf keeps …` line, and `wasbas-manual: wrote ui/wasbas-manual (8 files, 43 examples)`. `--no-pdf` removes `chapters/hold-check.html` and the two scratch screenshots.
- `git status`: exactly ` M ui/wasbas-manual/build.json` and ` M ui/wasbas-manual/examples.json`, with nothing under `documentation/wasbas-manual` and no `??` line.
- numstat: `43	0	ui/wasbas-manual/examples.json` again.

- [ ] **Step 12: Check and test**

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
npm run test:wasbas-manual
```
Expected:
- `--check` prints the warning `wasbas-handbook.pdf was built from other text outputs (pdf.inputHash differs); the PDF is stale; coverage is partial, …`, then `wasbas-manual: up to date, except the PDF`, exit 0. The full build at the end of M5 refreshes the PDF (H-20).
- `ok` for `aurago/internal/wasbas/manual`, `aurago/internal/wasbas/manual/manualdata` and `aurago/cmd/wasbas-dev`. `TestFresh` logs the stale-PDF warning and passes.
- `# fail 0`.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): held keys in examples (hold attribute)" -- scripts/wasbas-manual/markdown.mjs scripts/wasbas-manual/markdown.test.mjs scripts/wasbas-manual/render-html.mjs scripts/wasbas-manual/screenshots.mjs scripts/wasbas-manual/shot.html internal/wasbas/manual/run.go ui/wasbas-manual/build.json ui/wasbas-manual/examples.json
```
Expected: the commit holds exactly the eight paths; the scratch chapter and `manual.json` are not in it.

## Self-review

- **Coverage of Part 0 §20.2:**
  - B1: `--no-pdf` (M4b-1 Steps 3–4); the partial/complete split in `--check` (`checkPdfAndImages`, `checkOutputs`) and in `TestFresh`; missing screenshots stay errors.
  - B2: the coverage mode goes from `manual.json` to `buildManual` to `renderChapter`. There is plain text plus one `pending link <target> (<file>:<line>)` line per distinct target, an error with `complete`, and an error for targets of neither form. The test case asks for exactly that.
  - B3: the GitHub URL; the link keeps `target="_blank" rel="noopener"`; `.pdf` is out of the `ui` root and the guard is flipped; no bundle rebuild is needed.
  - B4: the venv, the script, 21 TTFs and the license, the print-only family through the existing `/__wbm/` mount, the full build with a `(0 as Type 3)` expectation, and the hash question answered (CR-M4b-4).
- **Tests (H-1):** only the new `markdown.test.mjs` case, the changed `TestFresh`, and the flipped registration guard. Everything else is the existing §13 commands.
- **Placeholders:** none. Every file and edit is complete. Old blocks are copied from the files at HEAD and are unique: the hook block in `build.mjs` starts at its comment line because the `if` line also occurs in `writeBuildInfo`.
- **Consistency:**
  - `options.noPdf` is used in `main`, `runStages` and `writeBuildInfo`.
  - `pending` holds `{file, line, target}` from `markdown.mjs` and becomes a string list in `buildManual`, which is what the test asserts and what `renderHtml` logs.
  - The family name `'Inter Print'` is the same in `print.css` (`@font-face`, `--wbm-font`, root, page boxes, output label) and in `print-html.mjs` (`BOX_FONT`, `pagePrepare`).
  - The TTF names `Inter-<Regular|Medium|SemiBold>-<subset>.ttf` match the script's `FAMILY`, `WEIGHTS` and `SUBSETS`.
  - The Go edit needs no new import.
- **Risks:**
  - The full build needs Chrome (§16).
  - The fontTools version is not pinned, so the TTF bytes can differ between runs. The output is committed, so this does not matter.
  - If the Google subsets carry an `opsz` axis, it is pinned at its default (the text design). Large headings may then set a little wider than with the variable font, and the page count can move by a page.
- **B5 coverage:**
  - The attribute is parsed and checked, including allowed modes and key names from the reference's `KEY_` constants (Steps 3–5).
  - It reaches `examples.json` and the screenshot hash only when there are presses. The numstat `43 0` in Steps 9 and 11 proves no existing id or image name changed.
  - Go uses `KeyEvents` after `ValidateKeyEvents` (Step 7). The screenshot page uses the runtime's own key script after every Flip (Step 8).
  - The uncommitted Step 10 proves both runners agree: the same picture, and Go output ` 28`. The hold runs past the end of the run, so an off-by-one frame in either direction fails the check.
- **Types:** a press is `{frame, key, hold}` everywhere: `parseHold`, `examples.json`, the JSON tags of `host.KeyEvent`, and the fields that `input.js` `scriptEvents` reads.
- **Old blocks:** none overlaps M4b-1 or M4b-2. The `markdown.test.mjs` edits sit in the fixture and after the keys-text test, away from M4b-2's import and pending-link case.
