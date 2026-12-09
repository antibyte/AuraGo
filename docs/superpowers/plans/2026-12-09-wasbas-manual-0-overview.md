# WasBas Handbook — Part 0: Overview and Frozen Contract

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 has no tasks of its own. It is the binding contract for Parts M1–M9. Do not rename, retype or reinterpret anything defined here. A part may add names that stay internal to it, as long as they do not clash.

**Goal:** a complete, professionally designed English manual for the WasBas BASIC dialect, published from one Markdown
source as a "WasBas Handbook" desktop window (tied into the WasBas IDE) and as a book-quality PDF.

**Architecture:**
- **One source.** Chapters are Markdown files under `documentation/wasbas-manual/en/` with a small set of extensions
  (section 4). Only the Node build parses them.
- **One build.** `npm run build:wasbas-manual` (`scripts/wasbas-manual/build.mjs`) writes HTML fragments and JSON to
  `ui/wasbas-manual/`, renders screenshots of graphics examples with the real JS runtime in headless Chrome, prints the
  PDF with Chrome and records hashes in `build.json`. All outputs are committed; `ui/` is embedded in the binary.
- **Proof in Go.** A test-only package `internal/wasbas/manual` runs every example from `examples.json` on the
  interpreter, checks that every keyword, builtin, type, diagnostic, runtime error and prelude member has an entry, and
  checks that the outputs are fresh.
- **Window.** A new built-in desktop app `wasbas-manual` renders the fragments with sidebar, search and deep links; the
  WasBas IDE opens it from F1, from error codes and from its Help menu, and the handbook opens examples in the IDE.

**Tech Stack:** Node ≥ 22 (here 24) ES modules with the existing npm packages `markdown-it` 15.0.3 and `pdfjs-dist`
6.4.299 (no new dependency); the installed Google Chrome over the DevTools protocol; Go 1.27 standard library;
vanilla classic-script JS for the window; Git Bash.

**Spec:** `docs/superpowers/specs/2026-12-09-wasbas-manual-design.md` (committed 3850d261b). **Language contracts:**
`docs/superpowers/specs/2026-12-04-wasbas-design.md` and the P1–P4a plans (`docs/superpowers/plans/2026-12-0*-wasbas-*`).

**Plan files** (all under `docs/superpowers/plans/`, git-ignored, committed by the coordinator through `commit-paths.sh`):
- `2026-12-09-wasbas-manual-0-overview.md` (this file)
- `…-manual-m1-pipeline.md`, `…-manual-m2-window.md`, `…-manual-m3-print.md`, `…-manual-m4-sample.md`
- later (section 2): `…-manual-m5-part1.md` … `…-manual-m9-reference.md`

**Research notes the part writers read** (facts with file:line at HEAD 931b0315a), in `C:/disposable/wasbas/manual/`:
- `recon-app.md` (desktop app registration, window context, IDE hooks, i18n, asset guards, embedding)
- `recon-build.md` (wasbas-dev, reference and diag APIs, running programs in Go, JS runtime, Node and Chrome patterns)
- `probe-pdf.mjs` (a working Chrome → PDF → pdf.js round trip, see H-7)

---

## 1. Decisions and spec amendments (H-1 … H-14)

- **H-1 Lean tests** (standing user rule): exactly the tests of section 13, no screenshot diffing, no per-chapter
  tests, no duplicate interpreter/wasm runs, no review loops for minor findings.
- **H-2 Staging.** This round plans and executes Part 0 and M1–M4 with complete code and content. The content parts
  M5–M9 are planned after the user has approved the M4 sample (look and writing style) and follow the chapter outlines
  frozen in section 11. Reason: 250–350 pages of content should not be written before the sample is approved.
- **H-3 Content lives in the plans.** Content tasks carry the complete chapter Markdown in `File:` blocks, written by
  the plan writers. The dry run builds the manual and runs every example before execution; a failing example is fixed
  in the plan.
- **H-4 One parser.** Only the Node build reads Markdown. Go reads the generated `examples.json` and `index.json`.
- **H-5 No new dependency, no external asset.** Fonts come from `ui/fonts`; nothing loads from the Internet, in the
  window or in the print HTML.
- **H-6 Chrome.** The build finds Chrome as `scripts/test-storymaker-raster-browser.mjs` does (`CHROME_BIN`, then the
  standard install paths), starts it headless with its own temporary profile and `--remote-debugging-port=0`, and stops
  only its own child process. CI never runs the screenshot or PDF stages (section 10.3).
- **H-7 PDF technique (proven by `probe-pdf.mjs`).** Chrome 156 prints named pages with `@page` margin boxes (running
  heads, folios) and `generateDocumentOutline` gives an outline whose destinations pdf.js maps to page numbers. Chrome
  does **not** insert blank pages for `break-before: right`; the page pass inserts them (section 9.4).
- **H-8 Page numbers** are continuous arabic numbers from the cover on, equal to the PDF viewer's page index. No roman
  front matter.
- **H-9 Spec amendment — front matter.** A chapter's part is given by `manual.json`, not by front matter; front matter
  holds `id`, `title` and `summary` only (spec 4.1 listed `part`).
- **H-10 Spec amendment — reference layout.** Part V has one source file per initial letter (`en/ref/a.md` …);
  each entry is a `##` heading with an anchor. Keywords that only occur inside another statement (`Then`, `To`,
  `Step`, `Next`, `Loop`, `Wend`, `Case`, `Until`, `ElseIf`, …) get a short entry that points to the statement.
- **H-11 Coverage switch.** `manual.json` carries `"coverage": "partial"` until M9 sets `"complete"`. With `partial`
  the coverage test logs what is missing and passes; with `complete` it fails on the first missing entry.
- **H-12 Trusted fragments.** markdown-it runs with `html: false`; every text that reaches HTML is escaped by the
  build. The window inserts only fragments fetched from `/wasbas-manual/` and never user text.
- **H-13 English content, localized chrome.** Manual text is English only. The window's own strings and the IDE's
  new strings are keys `wasbas.manual.*` in `ui/lang/wasbas/*.json` (the i18n section `wasbas`, which the handbook app
  loads too). `TestWasBasTranslations` rules apply: `en.json` and `de.json` are authored, the other 14 locales are
  byte copies of `en.json`. The app name is `desktop.app_wasbas_manual` in all 16 `ui/lang/desktop/*.json`.
- **H-14 Size and shipping.** Production serves `ui/` from the asset pack built from `assets/web-assets.json`
  (`ui/embed.go` is a dev `os.DirFS`). M2 adds `"wasbas-manual"` to the `ui` root's `directories` and `".pdf"` to its
  `extensions`; otherwise nothing of the handbook ships. M4 reports the measured size of `ui/wasbas-manual/`; the user
  decides at the M4 review whether the PDF stays in the pack.
- **H-15 Inline rendering.** The window renders fragments into its own DOM (like WasBas), never in an iframe: the
  desktop's `X-Frame-Options: DENY` and `frame-ancestors 'none'` forbid framing `/wasbas-manual/`. The path needs a
  session like every non-public path; that is fine for a desktop window and for the PDF link.
- **H-16 Shared desktop files.** M2 edits core desktop files that other sessions also change
  (`module-loader.js`, `menus-and-routing.js`, `window-shell-runtime.js`, `session-runtime.js`,
  `desktop-foundation.js`, `assets/web-assets.json`) and regenerates `ui/js/desktop/bundles/main.bundle.js` with
  `npm run build:ui`. Before M2 runs, the executor checks `git status --short` for these files and for every bundle
  `npm run build:ui` writes; a file with foreign uncommitted changes stops the task until it is clean (commit-paths
  commits whole files).
- **H-17 Runtime for screenshots.** The browser runtime has no fixed timestep or seed option and no frame counter for
  the page; the screenshot harness drives `WasBasRuntime.createRunnerSession` with its own `env` (`now`, `frame`,
  `tick`, `wait`), so time and frames advance only when the harness says so (section 9.5). Programs seed their own
  random numbers (12.2).

## 2. Scope and exit criteria

**This round (M1–M4):**
1. `npm run build:wasbas-manual` builds HTML, screenshots and PDF from the sample content without warnings;
   `--html-only` builds only the text outputs; `--check` reports "up to date" on a fresh tree.
2. `go test ./internal/wasbas/manual -count=1` passes (examples, coverage in partial mode, freshness).
3. The handbook window opens from the Start menu and from the IDE (Help menu, F1, a WB code link, a runtime error link)
   at the right anchor; "Open in editor" opens the example in WasBas; search finds `For`.
4. The PDF has a cover, a table of contents with correct page numbers, chapter opener pages on right-hand pages,
   running heads, folios, a working outline and embedded Inter and JetBrains Mono.
5. The sample content of section 11.2 is complete and all its examples pass.
6. Execution stops after M4 for the user's review (spec section 10).

**Later (M5–M9):** the chapters of section 11.1, Part V and the appendices; `coverage` becomes `complete`.

## 3. Parts, file ownership and dependencies

| Part | Owns (creates or modifies) | Depends on |
|---|---|---|
| M1 pipeline | `scripts/wasbas-manual/{build,markdown,highlight,reference,render-html,hash}.mjs`, `scripts/wasbas-manual/markdown.test.mjs`, `cmd/wasbas-dev/` (two subcommands), `internal/wasbas/manual/` (Go tests and run helper), `package.json` (two scripts), `documentation/wasbas-manual/manual.json` (skeleton), `documentation/wasbas-manual/en/90-fixture.md` (test fixture, see 13) | Part 0 |
| M2 window | `ui/js/desktop/apps/wasbas-manual/*.js`, `ui/css/desktop-app-wasbas-manual.css`, `ui/css/wasbas-manual-content.css`, the registration files of recon-app's list (`internal/desktop/types.go` row, `ui/img/desktop-icons/wasbas-manual.svg`, `desktop-foundation.js` `appGlobalName`, `module-loader.js` assets and `APP_I18N_SECTIONS`, `menus-and-routing.js` branch, `window-shell-runtime.js` size and reuse hook, `session-runtime.js` context key `anchor`, `ui/lang/desktop/*.json`, regenerated `main.bundle.js`), `assets/web-assets.json`, `ui/js/desktop/apps/wasbas/*.js` (F1, help links, Help button, open source), `ui/lang/wasbas/*.json`, `ui/desktop_wasbas_registration_test.go` (only if a frozen marker it checks moves), `internal/server/wasbas_manual_browser_test.go` and its fixture under `internal/server/testdata/wasbas-manual/` | Part 0 |
| M3 print | `scripts/wasbas-manual/{chrome,serve,screenshots,pdf,print-html,pages}.mjs`, `scripts/wasbas-manual/print.css`, `scripts/wasbas-manual/shot.html`, `scripts/wasbas-manual/pages.test.mjs`, the marked stage line in `build.mjs` (section 5.3) | Part 0 (M1's `build.mjs` marker) |
| M4 sample | `documentation/wasbas-manual/en/07-loops.md`, `en/ref/f.md`, `en/appendix/a-compile-errors.md`, `documentation/wasbas-manual/assets/` (if a figure is used), `manual.json` chapter lists, all generated `ui/wasbas-manual/**` outputs, removal of the fixture from `manual.json` | M1, M2, M3 |

`ui/css/wasbas-manual-content.css` is owned by M2 but loaded by M3's print HTML too; M3 adds print rules only in its
own `print.css`.

## 4. Source format (frozen)

### 4.1 Files

```
documentation/wasbas-manual/
  manual.json
  en/NN-<slug>.md           chapters of Parts I–IV, NN = chapter number 01–40
  en/ref/<letter>.md         Part V, one file per initial letter (a–z, only letters with entries)
  en/appendix/<x>-<slug>.md  appendices, x = a–f
  assets/<name>.svg          hand-made figures (SVG only)
  assets/<name>.png|.wav     example assets: every example run (Go test and screenshot) loads LoadImage/LoadSound
                             files by name from this folder
```

`manual.json` (UTF-8, two-space indent):

```json
{
  "title": "WasBas Handbook",
  "subtitle": "The complete guide to the WasBas BASIC language",
  "edition": "First edition",
  "language": "WasBas P4a",
  "coverage": "partial",
  "parts": [
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["07-loops"]},
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": []},
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": []},
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": []},
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/f"]},
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors"]}
  ]
}
```

(That is the state after M4. M1 creates it with the fixture chapter only, section 13.) Chapter entries are paths under
`en/` without `.md`, in reading order. A part with an empty list is hidden.

**Chapter labels:** Parts I–IV: the number from the `NN` prefix ("7"). Part V: "Reference" plus the upper-case letter
("Reference F"). Appendices: "Appendix" plus the upper-case first letter of the file name ("Appendix A").

**Front matter** (first lines of every chapter file, exactly this form):

```
---
id: loops
title: Repeating things
summary: Repeat work with For, While and Do, and leave a loop early.
---
```

`id`: `[a-z0-9-]+`, unique across the manual. `summary`: one sentence, shown in the TOC, the chapter opener and search.
Chapter body: no `#` heading (the title comes from the front matter); `##` = section, `###` = subsection, `####` only
inside reference and appendix entries.

### 4.2 Code fences

The info string is a language word followed by attributes separated by spaces. An attribute is `name=value`,
`name="value"` (inside quotes `\"`, `\\` and `\n` are escapes) or a bare flag. Unknown languages or attributes are
build errors.

| Fence | Meaning |
|---|---|
| ` ```basic ` | Runnable example. Compiles without errors and runs to the end. |
| ` ```output ` | Only directly after a `basic` block (or project group): the expected console output. |
| ` ```syntax ` | Syntax box, not compiled (4.3). |
| ` ```text ` | Plain preformatted text (tables of key codes, file trees), not highlighted. |

`basic` attributes:

| Attribute | Meaning |
|---|---|
| `title="…"` | Caption; without it the example is captioned "Example <label>.<n>". |
| `stdin="…"` | Text fed to `Input`/`LineInput`, split at `\n` into the lines of `interp.Options.Stdin`. |
| `keys="…"` | Key input for `InKey`: the string of `interp.Options.Keys` (the format of the conformance directive `' wasbas: keys=TEXT`). |
| `graphics` | Graphics example: runs `frames` frames (default 1); the build stores a screenshot. |
| `frames=N` | Frames to run (1–600); only with `graphics`. |
| `error=WBnnnn` | The check must report this code; the example does not run. |
| `runtime-error=N` | The program must stop with runtime error N; an `output` block, if present, holds the output printed before it. |
| `no-run` | Compile only (endless loops, programs that wait for input that cannot be scripted). |
| `fragment` | Not a whole program; only parsed. Use sparingly; never in Part I. |
| `project="name"` and `file="x.bas"` | Multi-file example: consecutive `basic` blocks with the same `project` form one program; the entry file is `main.bas`; the `output` block follows the last block of the group. |

Exactly one mode applies: run (default), `graphics`, `error`, `runtime-error`, `no-run` or `fragment`. Output
comparison trims trailing newlines on both sides and is otherwise exact.

### 4.3 Syntax boxes

Inside ` ```syntax `: `*name*` is a placeholder (rendered italic), `[` `]` enclose optional parts, `{a | b}` is a
choice, `...` means "repeat". Everything else is literal. No highlighting.

### 4.4 Callouts

A blockquote whose first line is `[!TIP]`, `[!NOTE]`, `[!WARNING]` or `[!QBASIC]` (alone on the line) becomes a callout
with the title "Tip", "Note", "Warning" or "QBasic and VB" and the rest of the quote as body. Other blockquotes stay
blockquotes.

### 4.5 Anchors, directives, cross references

- **Explicit anchor:** ` {#id}` at the end of a `##`/`###`/`####` heading. `id` matches `[a-z0-9][a-z0-9-]*`. Without
  one, a heading gets `<chapterId>--<slug>` (slug: lower case, runs of non-alphanumerics → `-`, trimmed). Inside a
  `section.wbm-entry`, a `####` heading without an explicit anchor gets `<entryAnchor>--<slug>` (`ref-for--example`,
  `wb-1020--fix`). Elsewhere a repeated automatic anchor gets the suffix `-2`, `-3`, … in document order. Duplicate
  explicit anchors are build errors (CR-M4-1).
- **Reserved anchor forms** (the coverage test looks for them):
  - `ref-<name>` for a keyword, builtin or type, `<name>` lower case without `$` (`ref-len`, `ref-mid`, `ref-for`,
    `ref-integer`). A heading has one anchor. An entry that covers several names (for example `Line` and
    `LineInput`) registers the others with a `{{names …}}` directive right under its heading; the coverage test
    accepts a name when `index.json` maps it to any anchor.
  - `wb-<digits>` for a diagnostic (`wb-2207`), `rt-<number>` for a runtime error (`rt-9`).
  - `cls-<class>` for a prelude class and `cls-<class>-<member>` for a member (`cls-list`, `cls-list-add`), lower case.
- **Directives** (a paragraph that consists of exactly the directive):
  - `{{signatures Name}}` → kind and category line plus the signature table of a builtin, from the reference document.
  - `{{diagnostic WBnnnn}}` → code, severity and message template from the catalog.
  - `{{runtime N}}` → number and message of a runtime error.
  - `{{names A, B, …}}` → no output; registers the names as aliases of the enclosing entry's anchor in `index.json`.
  An unknown builtin, code or number is a build error.
- **Cross references:** `[[target]]` or `[[target|text]]`. `target` is an anchor id, or a name looked up
  case-insensitively in the `names` table (`Len`, `Mid$`, `List.Add`, `WB2207`). The default text is the name as
  written. An unresolved target is a build error.
- **Figures:** `![alt](assets/name.svg)`; the build copies the file to `ui/wasbas-manual/img/` and rewrites the source.

## 5. Build pipeline contract

### 5.1 Command line

```
node scripts/wasbas-manual/build.mjs [--html-only] [--check]
npm run build:wasbas-manual            (= node scripts/wasbas-manual/build.mjs)
npm run test:wasbas-manual             (= node --test "scripts/wasbas-manual/*.test.mjs")
```

Exit code 0 on success; on any error the build prints `wasbas-manual: <file>:<line>: <message>` lines and exits 1
without writing partial outputs (it renders into memory first, then writes). `--check` renders the text outputs in
memory, compares them with the committed files and exits 1 listing every differing path ("run npm run
build:wasbas-manual").

### 5.2 Stages and the shared context

`build.mjs` builds one context object and runs the stages in order:

```js
// ctx, shared by all stages
{
  root,            // absolute repo root (forward slashes)
  srcDir,          // root + '/documentation/wasbas-manual'
  outDir,          // root + '/ui/wasbas-manual'
  manual,          // parsed manual.json
  reference,       // parsed output of `go run ./cmd/wasbas-dev reference`
  diagnostics,     // parsed output of `go run ./cmd/wasbas-dev diagnostics`
  outputs,         // Map<relativePath under outDir, string|Buffer> filled by the stages
  toc, index, examples, search,   // the objects of section 6, set by the HTML stage
  options,         // {htmlOnly, check}
  tmpDir,          // a fresh directory under os.tmpdir(), removed when the build ends
  wasbasDev,       // the wasbas-dev binary built once into tmpDir (section 5.4)
  log              // (message) => void, prints "wasbas-manual: <message>"
}
```

Stage order: `loadSources` → `renderHtml` (M1) → `renderScreenshots` (M3) → `renderPdf` (M3) → `writeBuildInfo`
(M1) → write outputs. `--html-only` and `--check` skip the two M3 stages; they keep the committed PNGs, PDF and the
`images`/`pdf` fields of `build.json` as they are.

### 5.3 The M3 hook in `build.mjs` (frozen text)

M1 writes these exact lines in `build.mjs`, and M3 replaces the middle line with its imports and calls:

```js
  if (!ctx.options.htmlOnly && !ctx.options.check) {
    // M3 stages: screenshots and PDF.
  }
```

M3's stage functions have these signatures (ES module exports):

```js
// scripts/wasbas-manual/screenshots.mjs
export async function renderScreenshots(ctx)  // writes ctx.outputs 'img/ex-<hash>.png' for every graphics example
                                              // whose file is missing; returns {rendered: n, kept: m}
// scripts/wasbas-manual/pdf.mjs
export async function renderPdf(ctx)          // writes ctx.outputs 'wasbas-handbook.pdf'; returns {pages, bytes}
```

### 5.4 Go helpers (`cmd/wasbas-dev`)

- `wasbas-dev reference` prints the body of `reference.JSON("en")` (the bytes `/api/wasbas/reference?lang=en` serves)
  followed by one `\n`.
- `wasbas-dev diagnostics` prints `{"version":1,"diagnostics":[{"code":"WB1020","severity":"error","template":"…"}…],"runtime":[{"number":3,"message":"Return without GoSub"}…]}`
  followed by one `\n`, diagnostics in catalog order, runtime errors in ascending number.
- Both outputs come from exported Go functions that the freshness test calls too (section 10.2), so the hashed bytes are
  identical: `manualdata.ReferenceJSON() []byte` (the body of `reference.JSON("en")`) and
  `manualdata.DiagnosticsJSON() ([]byte, error)` in a new package `internal/wasbas/manual/manualdata` (non-test code,
  standard library and WasBas packages only). `manualdata.RuntimeErrors = []int{3, 4, 5, 6, 7, 9, 11, 13, 28, 52, 53,
  62, 91, 1000}` is the list both `DiagnosticsJSON` and the coverage test use; there is no exported list elsewhere, so a
  `manualdata` test checks that each number has a message other than the default "Runtime error N".
- `build.mjs` builds the dev tool once (`go build -o <ctx.tmpDir>/wasbas-dev[.exe] ./cmd/wasbas-dev`, as
  `scripts/test-wasbas.mjs` does), runs `<ctx.wasbasDev> reference` and `… diagnostics`, and removes exactly one
  trailing `\n` from each stdout before parsing and hashing.

## 6. Output files (frozen)

All under `ui/wasbas-manual/`, UTF-8, LF, JSON with two-space indent and a final newline, keys in the order shown.

**`toc.json`**

```json
{
  "version": 1,
  "title": "WasBas Handbook",
  "subtitle": "…",
  "edition": "…",
  "language": "WasBas P4a",
  "parts": [
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75",
     "chapters": [
       {"id": "loops", "label": "7", "title": "Repeating things", "summary": "…", "file": "chapters/loops.html",
        "sections": [{"id": "loops--for-loops", "title": "For loops", "level": 2}]}
     ]}
  ]
}
```

**`chapters/<id>.html`** — one fragment per chapter:

```html
<article class="wbm-chapter" data-chapter="loops" data-part="start">
<header class="wbm-chapter-head"><p class="wbm-chapter-label">Chapter 7</p><h1 id="loops">Repeating things</h1><p class="wbm-chapter-summary">…</p></header>
… body …
</article>
```

The label is "Chapter 7", "Reference F" or "Appendix A".

**`index.json`**

```json
{
  "version": 1,
  "anchors": {"ref-for": {"chapter": "reference-f", "title": "For … Next"}},
  "names": {"for": "ref-for", "len": "ref-len", "mid$": "ref-mid", "list.add": "cls-list-add", "wb2207": "wb-2207", "rt9": "rt-9"}
}
```

`anchors` holds every heading anchor (explicit and automatic) and every chapter id (title = chapter title). `names`
holds, lower case: every builtin name and alias, keyword and type with a `ref-` entry; `<class>` and
`<class>.<member>` for `cls-` entries; `wb<digits>` and `rt<n>`; plus `{{names}}` aliases. Part V chapter ids are
`reference-<letter>`, appendix chapter ids come from their front matter.

**`examples.json`**

```json
{
  "version": 1,
  "examples": [
    {"id": "loops-3", "chapter": "loops", "source": "en/07-loops.md", "line": 42, "title": "Counting down",
     "files": [{"name": "main.bas", "text": "For i = 3 To 1 Step -1\n…"}],
     "mode": "run", "stdin": "", "keys": "", "frames": 0,
     "output": "3\n2\n1\n", "error": "", "runtimeError": 0, "image": ""}
  ]
}
```

`mode` ∈ `run`, `graphics`, `error`, `runtime-error`, `no-run`, `fragment`. `output` is `null` when the example has
no `output` block. `image` is `img/ex-<h>.png` for graphics examples, `<h>` = first 16 hex digits of
SHA-256 over the files (`name + "\0" + text + "\0"` each, in order) plus `"frames=" + frames`. `id` =
`<chapterId>-<n>`, n counting from 1 in the chapter.

**`search.json`**

```json
{"version": 1, "docs": [{"id": "ref-for", "chapter": "reference-f", "kind": "ref", "title": "For … Next", "text": "plain text, at most 300 characters"}]}
```

`kind` ∈ `chapter`, `section`, `ref`, `wb`, `rt`, `cls`. One doc per chapter, per `##`/`###` heading and per entry.

**`img/`** — `ex-<h>.png` screenshots (M3) and copied figures (M1).
**`wasbas-handbook.pdf`** — the book (M3).
**`build.json`**

```json
{"version": 1, "sourceHash": "<64 hex>", "images": {"img/ex-0123456789abcdef.png": "<64 hex>"}, "pdf": {"sha256": "<64 hex>", "pages": 312}}
```

## 7. Design system (frozen)

### 7.1 Fonts

Text: `Inter` from `/fonts/fonts.css` (static faces per subset, weights 300–700; the manual uses 400, 500, 600).
Code: `JetBrains Mono` from `/fonts/jetbrains-mono.css` (400 latin and latin-ext, 600). The desktop page already links
`fonts.css`; the window loads `jetbrains-mono.css` through its style list, the print HTML links both files.
Fallbacks: `Inter, system-ui, sans-serif` and `'JetBrains Mono', ui-monospace, monospace`. There is no 700 mono face:
bold code uses 600.

### 7.2 Tokens

Declared by `wasbas-manual-content.css` on `.wbm-root` (light) and `.wbm-root[data-scheme="dark"]` (dark); the print
HTML uses light.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--wbm-bg` | `#ffffff` | `#16181d` | page |
| `--wbm-surface` | `#f5f6f8` | `#1e2128` | code, output, sidebar |
| `--wbm-text` | `#1b1d21` | `#e6e8eb` | body |
| `--wbm-text-2` | `#565c66` | `#a3aab5` | secondary |
| `--wbm-border` | `#e1e4e9` | `#2d313a` | hairlines |
| `--wbm-accent` | `#2f6fde` | `#79a8ff` | links, focus, active nav |
| `--wbm-accent-bg` | `#eaf1fd` | `#1c2a45` | active nav, note callout |
| `--wbm-tip` / `--wbm-tip-bg` | `#16774f` / `#e6f4ed` | `#62d2a1` / `#15302a` | tip callout |
| `--wbm-warn` / `--wbm-warn-bg` | `#985a00` / `#fdf2df` | `#f1b55b` / `#352a14` | warning callout |
| `--wbm-qb` / `--wbm-qb-bg` | `#5a4ab5` / `#efedfb` | `#ab9ef3` / `#27223f` | QBasic callout |
| `--wbm-error` / `--wbm-error-bg` | `#b42318` / `#fdecea` | `#ff8a80` / `#3a1d1b` | "does not compile" examples |
| `--wbm-hl-kw` | `#8a3ab9` | `#c9a6ff` | keywords |
| `--wbm-hl-type` | `#0b7a83` | `#5fd0d9` | types |
| `--wbm-hl-fn` | `#1f5fbf` | `#82b1ff` | builtins |
| `--wbm-hl-str` | `#b4501a` | `#f0a36e` | strings |
| `--wbm-hl-num` | `#9a3d8c` | `#e59bd6` | numbers |
| `--wbm-hl-com` | `#6b7280` | `#8b93a1` | comments (italic) |
| `--wbm-part` | the part colour | same | set per chapter from `data-part` |

Type scale (window; print in 9.2): body 15px/1.65, h1 30px/1.2 600, h2 21px/1.3 600, h3 17px/1.35 600,
h4 15px 600, code 13.5px/1.55, small 13px. Content column max width 72ch.

### 7.3 HTML classes produced by M1 (frozen; styled by M2's content CSS and M3's print CSS)

| Element | Classes and attributes |
|---|---|
| chapter | `article.wbm-chapter[data-chapter][data-part]`, `header.wbm-chapter-head`, `p.wbm-chapter-label`, `p.wbm-chapter-summary` |
| headings | `h2`/`h3`/`h4` with `id`; reference entries additionally `section.wbm-entry[data-anchor]` wrapping the entry from its heading to the next heading of the same level |
| example | `figure.wbm-example[data-example="<id>"][data-mode]` > `figcaption.wbm-example-head` (`span.wbm-example-title`, `span.wbm-example-actions` with `button.wbm-btn[data-wbm-action="copy"]` and `[data-wbm-action="open"]`) + `pre.wbm-code` > `code` (highlighted) + optional `pre.wbm-output` + optional `img.wbm-shot[src="/wasbas-manual/img/ex-<h>.png"][alt][width][height]` + optional `p.wbm-error-note` |
| project example | one `figure.wbm-example` with one `pre.wbm-code[data-file="x.bas"]` per file, each preceded by `p.wbm-file-name` |
| syntax box | `pre.wbm-syntax`, placeholders `var`, optional parts `span.wbm-opt` |
| callout | `aside.wbm-callout.wbm-callout-tip|note|warning|qbasic` > `p.wbm-callout-title` + body |
| directive output | `div.wbm-sig` (table `table.wbm-sig-table`, kind line `p.wbm-kind`), `div.wbm-diag` (`code.wbm-code-badge`, `span.wbm-severity`, `p.wbm-template`), `div.wbm-rt` |
| cross reference | `a.wbm-xref[href="#<anchor>"][data-anchor="<anchor>"]` |
| tables | `table.wbm-table` inside `div.wbm-table-wrap` |
| highlight | `span.hl-kw`, `hl-type`, `hl-fn`, `hl-str`, `hl-num`, `hl-com`, `hl-op` |
| figures | `img.wbm-figure` |

Buttons carry text, not icons only: "Copy" and "Open in editor" (the window localizes them through
`data-i18n` attributes M1 sets: `wasbas.manual.copy`, `wasbas.manual.open_in_editor`). The print CSS hides
`.wbm-example-actions`.

## 8. Handbook window contract (M2)

- **App:** id `wasbas-manual`, name "WasBas Handbook", category `dev`, icon `wasbas-manual`
  (`/img/desktop-icons/wasbas-manual.svg`, 64×64 viewBox, < 8 KB, no script/href/image/http), `Entry:
  "builtin://wasbas-manual"`, version `1.0.0`, registered at every place of recon-app's final list. Global object
  `window.WasBasManualApp` with `render(container, windowId, ctx)`, `open(windowId, {anchor})` and
  `dispose(windowId)`, mounted by a `renderAppContent` branch that passes the same context object as the `wasbas`
  branch. Scripts under `ui/js/desktop/apps/wasbas-manual/`, i18n section `['wasbas']`, styles
  `appStyles('/fonts/jetbrains-mono.css', '/css/wasbas-manual-content.css', '/css/desktop-app-wasbas-manual.css')`.
- **Window context:** `{anchor: "<anchor or chapter id>"}`, written with `ctx.updateWindowContext(windowId, {anchor})`
  on every navigation. `session-runtime.js` `SESSION_CONTEXT_KEYS` gains `'anchor'` so restore keeps it. An empty
  context opens the first chapter.
- **Open from elsewhere:** the IDE calls `ctx.openApp('wasbas-manual', {anchor})`. `openApp` reuses an open handbook
  window; a reuse hook in `window-shell-runtime.js` next to the `wasbas` one calls
  `window.WasBasManualApp.open(existing.id, {anchor: context.anchor})` so the open window navigates.
- **IDE hooks (M2 edits `ui/js/desktop/apps/wasbas/`):**
  - F1 in the editor (a new entry in the `ideKeys` keymap of `wasbas-editor.js`, calling a new `o.onHelp(word)`
    option): the word at the cursor (the checker's `wordAt` rules), lower-cased, with a following `$` kept and `a.b`
    member access kept as one word, is looked up in `/wasbas-manual/index.json` `names` (fetched once); found →
    `{anchor}`, not found → `{anchor: 'search:' + word}`, which the handbook shows as a search for the word.
  - Every WB code row in the problems list and the runtime error line in the console get a "?" button **beside**
    the row button (never nested in it), `data-wb="help"` with `data-anchor="wb-<digits>"` or `"rt-<n>"`, routed
    through the console's existing click handler.
  - A "Handbook" toolbar button (`data-wb="handbook"`) opens the handbook; its title says F1. The handbook's own
    toolbar offers the PDF (`/wasbas-manual/wasbas-handbook.pdf` in a new browser tab).
  - "Open in editor": the handbook calls `ctx.openApp('wasbas', {source: {title, files}})` with the example's files.
    WasBas opens it like a read-only gallery example (`loadProject` with `preview: true`, title = example title), so
    it runs at once; the user saves a copy through the existing "save as project" flow if it exists, otherwise the
    preview stays unsaved. The `wasbas` reuse hook passes `{source}` to `WasBasApp.open` as it passes `{path}`.
    `source` is not a session key: a restored WasBas window does not reopen a snippet.
- **Window layout:** toolbar (back, forward, search field, "Open WasBas", "PDF"), sidebar (parts, chapters, the
  current chapter's sections), content, "On this page" column at widths ≥ 1100px, previous/next links. Narrow
  windows (< 760px) fold the sidebar into a drawer. Keyboard: Ctrl+K and `/` focus search, Alt+Left/Right back and
  forward, Escape closes the drawer.
- **Search:** client-side over `search.json`; lower-case tokens; a doc matches when every query token is a prefix of a
  token in its title or text; title matches rank first, then `ref`/`cls`/`wb`/`rt` kinds, then sections. Top 50.
- **Scheme:** `data-scheme="light|dark"` on `.wbm-root` follows the desktop the way the WasBas editor decides between
  its light and dark editor theme (`wasbas-editor.js` reads `document.body` `data-theme`, `data-fruity-mode` and
  `data-scheme`), and updates when those attributes change.
- **Production:** `assets/web-assets.json` `ui` root gains `"wasbas-manual"` in `directories` and `".pdf"` in
  `extensions` (H-14).

## 9. Print book contract (M3)

### 9.1 Print HTML

`print-html.mjs` builds one HTML document from `toc.json` and the chapter fragments: cover, half title, colophon,
table of contents, all chapters (each preceded by its opener page), the generated index, last page. It links
`/fonts/…` and the two CSS files through the local server of `serve.mjs` (serves the repo's `ui/` at `/`).

### 9.2 Page geometry and type

A4 portrait. Margins: top 20mm, bottom 22mm, inner 22mm, outer 18mm (`@page :right` inner = left). Body 10pt/14.5pt
Inter, h2 15pt, h3 12pt, code 8.6pt/12pt JetBrains Mono. Text column justified with hyphenation off (`hyphens: manual`).

### 9.3 Named pages

Per chapter `<id>`: `@page ch-<id>` with running head in the outer top margin box (`"<label> · <title>"`, 8pt,
`--wbm-text-2`) and folio `counter(page)` in the outer bottom margin box; `@page ch-<id>-open` for the opener page
without running head. A thin part-colour tab in the outer margin on every page of a chapter (margin box with a
background). Front matter and index use their own named pages without running head on the cover.

### 9.4 Page pass

1. Print pass 1 with `generateDocumentOutline: true`.
2. Read the outline with pdf.js; zip it in document order with the HTML headings (h1 of chapters, h2, h3); a title
   mismatch is a build error.
3. For every chapter opener whose page is even, insert a blank page before it (accumulating the shift); fill the TOC
   and index page numbers from the shifted map.
4. Print pass 2; read the outline again; if any number differs from the filled numbers, repeat once more; after three
   passes, fail.
5. Verify: outline present, page count 1–1000, every font in the PDF embedded (pdf.js `getOperatorList` font names or
   the document's font dictionary), metadata title "WasBas Handbook".

### 9.5 Screenshots

`screenshots.mjs` writes each graphics example's files to `ctx.tmpDir`, compiles them with
`<ctx.wasbasDev> build --profile release -o <x>.wasm --map <x>.map.json <dir>`, and opens
`scripts/wasbas-manual/shot.html` through the local server of `serve.mjs` (which serves `ui/` at `/`,
`scripts/wasbas-manual/` at `/__wbm/`, `documentation/wasbas-manual/assets/` at `/__assets/` and the temporary wasm at
`/__tmp/`). The harness loads the runtime scripts in the runner page order (`core.js`, `console.js`, `gfx2d.js`,
`input.js`, `audio.js`, `screen-view.js`, `runner.js`), creates `WasBasRuntime.createRunnerSession(env)` with a canvas
`gfxDevice`, a silent audio device, and its own `now`/`frame`/`tick`/`wait` so that the build advances exactly
`frames` frames of 1/60 s each, answers asset requests from `/__assets/`, then returns `canvas.toDataURL('image/png')`.
Images are stored as `img/ex-<h>.png` at the canvas size (default 640×360) and shown at that size, scaled down in
print. Existing files with the same name are kept.

## 10. Go side (M1)

### 10.1 Example test (`internal/wasbas/manual/examples_test.go`)

For every entry of `examples.json`, as a subtest named by the example id. The project is
`project.FromFiles` of the example's files (entry `main.bas`); compile with
`compiler.IR(ctx, p, ir.L1, ir.ProfileNone)`, run with `interp.Run(ctx, res.Module, interp.Options{Stdin, Keys,
MaxFrames, Assets})` where `Stdin` is `stdin` split at `\n` (empty → nil), `Assets` loads by name from
`documentation/wasbas-manual/assets/`, and `MaxFrames = frames` for graphics examples (0 otherwise). The pattern is
`reference_test.go` `TestTopicExamplesRun` and `conformance/run_test.go` `runCase`.
- `run`: stop reason `done`, no runtime error; compare output (trailing newlines trimmed) with `output` when it is not
  null.
- `graphics`: stop reason `done` or `frame_limit`; no runtime error.
- `error`: `compiler.Check` reports a diagnostic with that code (any severity).
- `runtime-error`: stop reason `error` with `Result.Error.Number` equal to the number; compare `output` when present.
- `no-run`: `compiler.Check` reports no error. `fragment`: the parser reports no error.
Failure messages name `source:line`. Helpers live in `internal/wasbas/manual/run.go` (package `manual`, non-test, so
the coverage and freshness tests share them).

### 10.2 Coverage and freshness (`coverage_test.go`, `fresh_test.go`)

- Coverage: the expected names are every `lexer.Keywords()` entry, every `builtins.All` name, every type of the
  reference document, every catalog code, every runtime error number and every public class and member of the prelude
  modules. The prelude list comes from parsing each `prelude.Modules()` source: every `Public` class and interface,
  and their `Public` subs, functions, properties and fields, plus `New` (as `<class>.new`) when declared; operators
  are documented in the class entry and not listed. Each must be a key of `index.json` `names` (lower case: the name itself
  for keywords, builtins and types, `<class>` and `<class>.<member>`, `wb<digits>`, `rt<n>`) whose anchor exists in
  `anchors`. Coverage
  `partial`: `t.Logf` the missing count and the first 20; `complete`: `t.Errorf` each missing one.
- Freshness: `sourceHash` = SHA-256 (hex) over, in this order, for each file sorted by path:
  `<path relative to repo root, forward slashes>` + `"\x00"` + content + `"\x00"`, for all files under
  `documentation/wasbas-manual/`, the `*.mjs`, `*.css` and `*.html` files directly in `scripts/wasbas-manual/`, and
  `ui/css/wasbas-manual-content.css`. Content of `.md`, `.json`, `.svg`, `.mjs`, `.css` and `.html` files has CRLF
  turned into LF; other files (PNG, WAV) are hashed as they are.
  then `"reference\x00"` + `manualdata.ReferenceJSON()` + `"\x00"` + `"diagnostics\x00"` +
  `manualdata.DiagnosticsJSON()` + `"\x00"`. `hash.mjs` (M1) implements the same algorithm in Node; the Node and Go
  results must match (the M1 unit test pins one fixed value for a two-file input).
- The test fails with `ui/wasbas-manual is stale: run npm run build:wasbas-manual` when the hash differs, and checks
  the SHA-256 of `wasbas-handbook.pdf` and of every listed image against `build.json`.

### 10.3 CI

The Go tests need only committed files. CI never runs Chrome. A content change without a rebuild fails `fresh_test.go`.

## 11. Content outline

### 11.1 Chapters (files and ids frozen; section lists are the minimum each chapter covers)

Part I `start`: `01-welcome` welcome · `02-ide` ide · `03-first-program` first-program · `04-variables` variables ·
`05-input` input · `06-decisions` decisions · `07-loops` loops · `08-drawing` drawing · `09-moving-pictures`
moving-pictures · `10-first-game` first-game.

Part II `language`: `11-structure` structure · `12-types` types · `13-operators` operators · `14-control-flow`
control-flow · `15-procedures` procedures · `16-arrays` arrays · `17-strings` strings · `18-math` math ·
`19-user-types` user-types · `20-data` data · `21-modules` modules · `22-errors` errors.

Part III `media`: `23-screen` screen · `24-drawing-commands` drawing-commands · `25-text-graphics` text-graphics ·
`26-images` images · `27-camera` camera · `28-sound` sound · `29-input-devices` input-devices · `30-time` time ·
`31-complete-game` complete-game.

Part IV `advanced`: `32-classes` classes · `33-inheritance` inheritance · `34-interfaces` interfaces ·
`35-enums-operators` enums-operators · `36-lambdas` lambdas · `37-generics` generics · `38-collections` collections ·
`39-exceptions` exceptions · `40-performance` performance.

Part V `reference`: `ref/<letter>` for every letter that has an entry. Appendices: `appendix/a-compile-errors`
compile-errors · `appendix/b-runtime-errors` runtime-errors · `appendix/c-operators-keywords` operators-keywords ·
`appendix/d-keys-colors` keys-colors · `appendix/e-differences` differences · `appendix/f-glossary` glossary. The index
exists only in the PDF.

The section topics of each chapter are those of spec section 8.

### 11.2 The M4 sample (complete in M4's plan)

1. **`07-loops.md`, chapter 7 "Repeating things"** (summary as in 4.1). Sections: why loops; `For … Next` (counting
   up, `Step`, counting down, the counter after the loop, changing bounds inside the loop); `While … Wend`;
   `Do … Loop` (`While`/`Until` at the top and at the bottom, the endless `Do … Loop`); choosing the right loop (a
   table); leaving early (`Exit For`, `Exit Do`, `Exit While`) and skipping (`Continue For/Do/While`); nested loops
   (a multiplication table); a small graphics loop (a row of circles, `graphics`); common mistakes (endless loop,
   off-by-one, `error=` example for `Exit` outside a loop); summary; exercises with solutions. At least 14 examples,
   at least one each of `run` with output, `graphics`, `error` and `stdin`.
2. **`ref/f.md`, "Reference F"** (front matter id `reference-f`) with full entries, in alphabetical order, following
   section 12.3: `False` {#ref-false}, `Finally` {#ref-finally}, `Fix` {#ref-fix}, `FixedStep` {#ref-fixedstep},
   `Flip` {#ref-flip}, `For … Next` {#ref-for} (also covering `For Each … Next`, with `{{names Each}}` only if `Each`
   is a keyword of `lexer.Keywords()`), `FreeImage` {#ref-freeimage}, `FreeSound` {#ref-freesound}, `Function`
   {#ref-function}. The writer checks the list against `lexer.Keywords()` and `builtins.All` and adds any F-name
   found there.
3. **`appendix/a-compile-errors.md`, "Appendix A — Compile errors"** (id `compile-errors`) with an introduction (how
   to read a diagnostic, the severities, the code ranges and what they mean) and the complete entries for WB1020
   ("'Exit {kind}' is not inside a {kind} block") and WB1021 ("'Continue {kind}' is not inside a {kind} loop"),
   following section 12.4.

## 12. Writing style (binding for all content parts)

### 12.1 Voice
Second person, present tense, active voice, short sentences, American spelling, sentence-case headings, no
exclamation marks, no "simply"/"just"/"easy". Every new idea is followed by an example within the next paragraph.
Terms are introduced in italics once and listed in the glossary (M9).

### 12.2 Examples
- Complete programs (except `fragment`), at most 25 lines in Parts I–III, 40 in Part IV; comments explain intent, not
  syntax.
- Every `run` example shows its output. Random numbers use a fixed seed (`Randomize 42` or the dialect's form).
- Names are readable English (`score`, `lives`), keywords in the canonical capitalization of the reference document.
- Part I uses only features introduced in earlier chapters of Part I.

### 12.3 Reference entry template

````markdown
## Len {#ref-len}

{{signatures Len}}

Returns the number of characters in a string, counted in UTF-16 code units.

#### Parameters
- *s* — the string to measure.

#### Returns
An `Integer`.

#### Errors
None.

#### Remarks
…

#### Example
```basic
Print Len("Hello")
```
```output
5
```

> [!QBASIC]
> …

#### See also
[[Mid]] · [[Left]] · [[InStr]]
````

Keywords without a builtin row use a ` ```syntax ` box instead of `{{signatures}}` and a kind line written as
`*Statement*` or `*Keyword*`. Sections that do not apply are left out, except Example and See also.

### 12.4 Appendix entry templates

Compile error: `## WB2207 {#wb-2207}`, `{{diagnostic WB2207}}`, `#### Cause`, a `basic error=WB2207` example,
`#### Fix`, the corrected program as a `basic` example. Runtime error: `## 9 · Subscript out of range {#rt-9}`,
`{{runtime 9}}`, `#### Cause`, a `basic runtime-error=9` example, `#### Fix` with the corrected program. Codes that a
program cannot trigger say so under Cause and have no example.

## 13. Test policy and commands

| Task area | Test it adds (and no more) |
|---|---|
| M1 Markdown extensions | `scripts/wasbas-manual/markdown.test.mjs`: each syntax of section 4 once, unknown cross reference and unknown attribute fail, the hash pin of 10.2 |
| M1 wasbas-dev | one test in `cmd/wasbas-dev/main_test.go`: both subcommands print JSON that parses and has the version field |
| M1 Go package | `examples_test.go`, `coverage_test.go`, `fresh_test.go` as in section 10, run against the fixture chapter `en/90-fixture.md` (one example of every mode) that M1 adds and M4 removes from `manual.json` and deletes |
| M2 window | one browser smoke test `internal/server/wasbas_manual_browser_test.go` (`AURAGO_RUN_BROWSER_SMOKE=1`): open at an anchor, search, "Open in editor" reaches WasBas with the source, F1 from the editor lands on the entry; plus the existing desktop and i18n guards updated |
| M3 print | `scripts/wasbas-manual/pages.test.mjs`: the blank-page insertion and the outline-to-heading zip on a fixed input; the PDF build verifies itself (9.4 step 5) |
| M4 sample | the full build, `go test ./internal/wasbas/manual -count=1`, the browser smoke once |

**The fixture chapter.** M1 adds `documentation/wasbas-manual/en/90-fixture.md` (id `fixture`, title "Fixture") with
exactly one example of each mode (`run` with output, `stdin`, `keys`, `graphics frames=3`, `error=`,
`runtime-error=`, `no-run`, `fragment`, a two-file `project`), one callout of each kind, one syntax box, one directive
of each kind, one `[[…]]` reference to each anchor form and a table. M1's `manual.json` lists only it, in the `start`
part, with `"coverage": "partial"`. M1-3 builds with `--html-only` and commits the text outputs; M3-4 runs the full
build and commits the fixture's screenshot, the PDF and the updated `build.json`; M4-4 removes the fixture from
`manual.json`, deletes the file and rebuilds. The M2 browser smoke does not depend on it: it serves its own tiny
fixture (`internal/server/testdata/wasbas-manual/`) at `/wasbas-manual/`.

**Commands:**
- `npm run build:wasbas-manual` · `node scripts/wasbas-manual/build.mjs --html-only` · `… --check`
- `npm run test:wasbas-manual`
- `go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1`
- `go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1`
- `go test ./internal/desktop -count=1` (app list guards, recon-app)
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestWasBasManualBrowser$' -count=1`

Never run `go build ./...` or a repo-wide `go test ./...`. Scope every command.

## 14. Commit procedure

- Commit with `bash C:/disposable/wasbas/commit-paths.sh -m "subject" [-m "body"] -- <files>` after
  `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (partial results are
  expected here). Never `git add`, `commit`, `stash`, `reset`, `checkout`, `restore` or `clean`: other sessions commit
  to main in the same checkout.
- Impact analysis (`run.cjs impact "<symbol>" --direction upstream --repo .`) in its own shell call before editing an
  existing function, e.g. `createApp` (wasbas.js), the editor keymap builder, the problems-list and console renderers,
  the desktop registration functions. UNKNOWN: confirm callers with a scoped `git grep -n`; HIGH: record and confirm;
  CRITICAL: stop and report.
- Commit types `feat`, `fix`, `test`, `docs`, scope `(wasbas-manual)`. One commit per task; M4-1 and M4-2 commit with M4-3 (CR-DR-1).

## 15. Task index and batches

Part files, next to this one: `2026-12-09-wasbas-manual-m1-pipeline.md`, `…-m2-window.md`, `…-m3-print.md`,
`…-m4-sample.md`. The content parts M5–M9 are planned after the M4 review (H-2).

| Part | Tasks (outline; the part file is authoritative) |
|---|---|
| M1 | M1-1 `manualdata` + wasbas-dev subcommands · M1-2 Markdown renderer, highlighter, directives, cross references + unit test · M1-3 HTML/JSON outputs, `build.mjs`, hash, `--check`, npm scripts, fixture chapter · M1-4 Go example, coverage and freshness tests |
| M2 | M2-1 content CSS + window shell, registration, icon, i18n · M2-2 navigation, search, deep links, restore, drawer · M2-3 IDE hooks (F1, "?" buttons, Handbook toolbar button, open source) · M2-4 browser smoke |
| M3 | M3-1 Chrome/CDP helper + local server · M3-2 screenshots · M3-3 print HTML + print CSS (cover, TOC, openers, named pages, index) · M3-4 page pass, outline, verification, `build.mjs` hook + unit test |
| M4 | M4-1 chapter 7 · M4-2 Reference F · M4-3 Appendix A part, then build and commit all three (CR-DR-1) · M4-4 `manual.json`, fixture removal, full build, commit outputs, measure size · **STOP for user review** |

| Batch | Tasks | Needs |
|---|---|---|
| 1 | M1-1 … M1-4, M2-1 … M2-4 | Part 0 (M2's smoke uses its own fixture outputs) |
| 2 | M3-1 … M3-4 | batch 1 (`build.mjs` hook, outputs) |
| 3 | M4-1 … M4-4 | batch 2 |

After each batch: the commands of section 13 for the finished tasks; `npm run test:wasbas` stays green (the IDE edits
must not break it).

## 16. Risks

- **Chrome sandbox on this machine:** see the memory recipe (reference_chrome_launch_from_agent); the probe started
  Chrome from Node in the plain Bash tool on 2026-12-09.
- **pdf.js outline zip:** headings with identical titles in one chapter are zipped by order, not by title; the title
  comparison uses whitespace-normalized text.
- **Interpreter vs browser:** examples are proven on the interpreter; graphics screenshots come from the browser
  runtime. Both run the same compiled semantics (conformance corpus), so a difference is a WasBas bug, not a manual bug.
- **Large appendix A:** about 130 entries; M9 may split it into two files (`a-compile-errors`, `a2-…`) only by a CR.

## 17. Change requests accepted from the part writers

- **CR-M4-1 (accepted, applied in 4.5; M1 informed while writing):** automatic `####` anchors inside a reference or
  appendix entry are `<entryAnchor>--<slug>`; other repeated automatic anchors get `-2`, `-3`; only explicit anchors
  must be unique. Reason: the templates of 12.3 and 12.4 repeat `#### Example`, `#### Cause`, … in every entry.
- **CR-M4-2 (accepted, for M9):** the front matter title of a Part V file is `<first entry> to <last entry>`
  (`ref/f.md`: `False to Function`); a letter with one entry uses that entry's name. The label stays `Reference F`.
- **CR-M4-3 (accepted, for M9):** M9 may edit the "See also" lines of `en/ref/f.md` to turn code-span names into
  `[[…]]` links once their entries exist (an unresolved `[[…]]` is a build error before that).
- **CR-M3-1 (accepted, adds to 5.2; M1 informed):** a stage reports a build error by throwing an `Error` whose
  message is the text after `wasbas-manual: ` (`<file>:<line>: <message>`, else `<area>: <message>`); `build.mjs` catches
  it, prints `wasbas-manual: ` + message and exits 1 without writing outputs.
- **CR-M3-2 (accepted, adds to 5.3; M1 informed):** the M3 hook stores `renderPdf`'s result as `ctx.pdfInfo`
  (`null` before). A full build writes `images` (SHA-256 per distinct image, from `ctx.outputs` when rendered this build,
  else from the committed file; keys sorted) and `pdf` `{sha256, pages}`; `--html-only` and `--check` keep both as
  committed. `ctx.outputs` values may be Buffers.
- **CR-M3-3 (accepted; M2 informed):** the print HTML imports the content CSS into the cascade layer `content`; the
  content CSS has no `@page` rules and no `!important` outside a reduced-motion gate.
- **CR-M3-4 (accepted):** every M3 task that adds a hashed file under `scripts/wasbas-manual/` runs
  `build.mjs --html-only` and commits the refreshed `ui/wasbas-manual/build.json` (only `sourceHash` changes).
- **CR-M1-1 (accepted):** the Node/Go hash agreement is pinned by the hashed byte stream of a fixed input (sort order,
  CRLF rule for text only, separators), not by a digest.
- **CR-M1-2 (accepted, amends 10.2):** public prelude TYPEs count like classes (`cls-vec2`, `vec2.x`); class fields count
  only when `Public`; TYPE and interface fields always; subs, functions and properties unless `Private`/`Protected`;
  operators never.
- **CR-M1-3 (accepted, amends 7.3; M2 informed, M3 fixed by the coordinator):** ```text fences render as
  `pre.wbm-text`.
- **CR-M1-4 (accepted, amends 14):** a task that changes a hashed input runs `build.mjs --html-only` (or the full build)
  and commits the changed `ui/wasbas-manual/` files in the same commit (M2-1 content CSS, every M3 script).
- **CR-M1-5 (accepted, amends 3):** M1-3 appends `.gitattributes` lines: `documentation/wasbas-manual/** text eol=lf`,
  assets PNG/WAV binary, `ui/wasbas-manual/** text eol=lf`, its PNGs and the PDF binary.
- **CR-M1-6 (accepted, merged with CR-M3-1/2/4):** until M3, `pdf` is `null` and `images` `{}`; a full build without
  the M3 stages fails with a pointer to `--html-only`.
- **CR-M1-7 (accepted):** `img.wbm-shot` width/height come from the committed PNG, else a literal `Screen w, h`, else
  640×360; the build rewrites them from freshly rendered PNGs.
- **CR-M1-8 (accepted, amends 4.2/6):** default captions use the short label ("Example 7.3", "Example F.2",
  "Example A.4"); `examples.json` `title` always holds the caption.
- **CR-M1-9 (accepted, amends 4):** the build rejects Markdown links and autolinks, indented code, `#`/`#####`/`######`
  headings, headings in lists or quotes, `####` and `{{names}}` outside an entry, malformed reserved anchors, all-digit
  anchors and ids, misplaced `output`/`stdin`/`keys`, extra attributes on later project blocks, non-adjacent project
  blocks and file names other than `[a-z][a-z0-9_]*.bas`.
- **CR-M1-10 (accepted, amends 7.3; M2 informed):** inner HTML of `div.wbm-sig`, `div.wbm-diag`, `div.wbm-rt`, error
  notes and buttons as listed in the M1 plan.
- **CR-M1-11:** = CR-M4-1.
- **Early example check (coordinator, before the dry run):** all 43 `basic` examples of M4 (chapter 7, Reference F,
  Appendix A) ran on `wasbas-dev run --level 1` / `check` with the stated mode, stdin and keys; every output block
  matched (script `C:/disposable/wasbas/manual/check-examples.mjs`).
- **CR-M2-1 (accepted):** `ui/css/wasbas-manual-content.css` and `ui/css/desktop-app-wasbas-manual.css` join
  `desktopAppMaterialsExempt` (`ui/desktop_app_materials_test.go`); both keep the theme-independent palette of 7.2 and
  never mention `--vd-mat-`.
- **CR-M2-2 (accepted, amends 8):** `SESSION_CONTEXT_PATTERNS` gains
  `anchor: /^(?:[a-z0-9][a-z0-9-]{0,127}|search:[^\x00-\x1f]{1,100})$/`; M2-1 moves the pinned session-key markers in
  `ui/desktop_easydrag_test.go` and `ui/desktop_homedash_wiring_test.go`.
- **CR-M2-3 (accepted, amends 8):** F1 on `a.b` that `names` lacks uses the only key ending in `.b`, else opens
  `search:b`.
- **CR-M2-4 (accepted, amends 3):** M2 also edits `internal/desktop/wasbas_app_test.go` and adds
  `TestDesktopWasBasManualRegistration` to `ui/desktop_wasbas_registration_test.go`.
- **CR-M2-5:** = CR-M1-4 for the content CSS (M2-1 Step 13, M2-2 Step 10).
- **CR-M2-6 (accepted, amends 8):** the reuse hook navigates only for a non-empty `anchor`; an empty one only focuses
  the open handbook (IDE Handbook button, Start menu, F1 outside the editor).
- **CR-M2-7 (accepted, amends 1/2):** the IDE entry point is the Handbook toolbar button (`data-wb="handbook"`) that 8
  binds, not a Help menu.
- **CR-DR-1 (dry run, M4):** M4-1 and M4-2 only write their files; M4-3 builds, tests and commits all three sample
  files, because chapter 7, Reference F and Appendix A link to each other and an unresolved `[[…]]` is a build error.
- **CR-DR-2 (dry run, M3):** `print.css` resets the window sizes the content sheet sets (`.wbm-chapter` font size and
  line height, example head and title, inline-code border, `th`), so the print scale of 9 holds with M2 in place.

## 18. Dry run

Run on 2026-12-09 in a detached scratch worktree (`D:/dev-scratch/wasbas-p4-dry`, base be2246bfa, real `node_modules`
copy), every file and edit applied by the dry-run tool from the plan text, every command step run as written, in
the execution order M1-1 … M1-4, M2-1 … M2-4, M3-1 … M3-4, M4-1 … M4-4 (batches 1–3).

- **Result:** all steps pass.
  - M1: `TestRuntimeErrors`, `TestManualDataCommands`, the Markdown unit test, `TestExamples` (fixture, 9 examples),
    `TestCoverage` (partial), `TestFresh`, `TestHashPin`; a wrong expected output fails `TestExamples` as it should.
  - M2: `npm run build:ui` changes only `main.bundle.js`; the UI guards, `internal/desktop`, the IDE unit scripts
    (console 5, editor 23 checks) and `npm run test:wasbas` (303 cases, 19 demos) pass;
    `TestWasBasManualBrowser` passes (open, search, example to WasBas, F1 reuses the open handbook window).
  - M3: unit tests 7/7; fixture book 16 pages, settled after 2 prints; outline, fonts and title verified.
  - M4: 43 examples pass; `--check` up to date; coverage partial with 463 of 474 names still missing;
    the browser smoke passes again next to the sample content.
- **Sample book (M4-4 Step 8):** 50 pages (7 of them planned blanks), PDF 1 848 112 bytes, the whole folder
  `ui/wasbas-manual/` about 2.0 MB, 3 screenshots 25 343 bytes. Contact sheets of every page were checked by eye.
- **Plan fixes made by the coordinator** (log: `C:/disposable/wasbas/manual/FIXES.md`):
  - M3: pdf.js 6 has no `PDFDocumentProxy.destroy`, use `loadingTask.destroy()`.
  - M3: the hidden outline prefix ("Chapter 7 · ") is transparent text, not clipped, so Chrome keeps it in the outline.
  - M3: the contents leader has `flex: 1 1 0`, so titles no longer wrap into narrow columns.
  - M3: the index skips `--` anchors (they listed every "Example" heading), and the cover kicker is fixed text.
  - M3: CR-DR-2 (print reset block); without it the PDF grew from 50 to 54 pages once M2's content sheet existed.
  - M1: a doc comment named the fixture file, which M4-4 Step 2 greps for; it names `07-loops` now.
  - M4: CR-DR-1 (build order), and M4-4 Step 8 measures with three `du` calls (one call skips nested paths).
- **Known items for the M4 review:**
  - Inter is embedded as Type 3 fonts (about 78 subsets), because `ui/fonts` ships variable woff2 subsets.
    JetBrains Mono embeds as real fonts. Text stays searchable and pdf.js renders it cleanly; a static Inter would
    need fontTools, which is a download the user has to allow.
  - H-14: the size above is for 3 chapters; the full book will be several times larger.
  - The first H-16 check stops while another session leaves `scripts/build-ui-bundles.js` or a theme bundle
    uncommitted; the executor reports and waits.

## 19. Execution

Executed on 2026-12-09 on the user's go, part by part with maker agents. Every File/Edit block was applied by the dry-run
tool from the plan text, and every task was committed with commit-paths.

| Part | Commits | Notes |
|---|---|---|
| M1 | M1-1 26ce696d9 · M1-2 7f06f8f95 · M1-3 e6b0859e3 · M1-4 235884056 | no HIGH; coverage partial 467/474 with the fixture |
| M2 | M2-1 041571cb1 · M2-2 f1fef162d · M2-3 9a730ea42 · M2-4 c8962295e | no HIGH; `npm run test:wasbas` 303 cases, 1867 runs, 19 demos; browser smoke PASS |
| M3 | M3-1 74fa93101 · M3-2 bbe461753 · M3-3 169a78d6f · M3-4 7c9a38aeb | HIGH on `runStages` was a name clash with the Go `compiler.runStages`; the JS function's only caller is the npm script |
| M4 | M4-1…M4-3 109e01ff1 · M4-4 4fd62bfb4 | 43 examples; 50 pages, 1 848 112 bytes; folder 2 046 374 bytes; coverage 463/474 missing |
| Review fixes | 5a0139ad8 | see below |

**H-16 deviation (coordinator decision).** At M2 another session had `scripts/build-ui-bundles.js` and
`ui/js/desktop/bundles/desktop-theme-fx.bundle.js` uncommitted (Orbit theme work, untouched since 6–8 December). That change only adds
`orbit-recovery.js` to the theme-fx bundle; `desktopMainParts` was unchanged and every bundle checked fresh. M2 went
ahead with `C:/disposable/wasbas/bundle-snapshot.mjs` around `npm run build:ui` (save, build, restore every output but
`main.bundle.js`). The restore reported that nothing else had changed, and no foreign file was edited or committed.

**Review.** One correctness review and one security review over 391336ae9..4fd62bfb4.
- No Critical findings.
- Correctness: 3 Important and 4 Minor.
- Security: 5 Low, nothing higher.
- Fixed in 5a0139ad8, which amends the contract for M5–M9:
  - **CR-RV-1 (§6, §10.2):** `build.json` `pdf.inputHash`.
    - It is the SHA-256 over the `sourceHash` line plus one `<path> <sha256>` line per text output, sorted, excluding `build.json` and the PDF.
    - `--html-only` keeps the old `pdf` and warns.
    - `--check` and `TestFresh` fail when the PDF is stale or a screenshot named in `examples.json` is missing.
    - A content task therefore ends with the full build before its commit.
  - **CR-RV-2 (§4.5):** a `[[target|text]]` cut by a table cell is a build error; inside a table write `\|`.
  - **CR-RV-3 (§6):** the screenshot name also hashes `stdin`, `keys` and the files under
    `documentation/wasbas-manual/assets/`.
  - **CR-RV-4 (§8):** an unknown `wb-N` opens the compile-errors appendix. An unknown `rt-N` opens the runtime-errors appendix, or the compile-errors one while there is no runtime-errors appendix yet.
  - **CR-RV-5 (§6, §8):** `search.json` docs gain `words`: the section's remaining unique words. The window matches them below title and text; `search.json` grew from 18 874 to 27 003 bytes.
  - **CR-RV-6 (§4.4, §4.5):** a callout marker with text on its line, and a `{{…}}` directive inside running text, are build errors.
  - **CR-RV-7 (§4.5):** an anchor longer than 128 characters is a build error.
  - **CR-RV-8 (§9):** `cssString` escapes `<`, `>` and `&`.
  - **CR-RV-9 (§4.5):** `{{names}}` entries must match `[A-Za-z][A-Za-z0-9$_.]*`. Write `{{names Print}}`, not `?`, and `LineInput`, not `Line Input`; aliases are registered through their main name.
- Open for the M4 review (H-14 and the security Lows):
  - `.pdf` is allowed for the whole `ui` root of `assets/web-assets.json`, not only for `wasbas-manual`.
  - The build's Chrome uses a DevTools TCP port on 127.0.0.1.
  - The local build server has no Host check.
  - All three affect the build machine or packing only.

**Stopped after M4 for the user's review (H-2).** M5–M9 are planned after it.

## 20. The content round M5–M9 (after the M4 review)

### 20.1 The user's decisions at the M4 review (2026-12-09)

- **H-18 Look and style approved.** Chapter 7, Reference F and Appendix A as committed in 5a0139ad8 are the model for every
  content part, online and in print ("Approved, plan M5–M9").
- **H-19 The PDF does not ship in the app** (replaces the open question of H-14).
  - `.pdf` leaves `assets/web-assets.json`.
  - The window's PDF link opens `https://github.com/antibyte/AuraGo/raw/main/ui/wasbas-manual/wasbas-handbook.pdf` in a new tab; the repository is public.
  - The build still writes `ui/wasbas-manual/wasbas-handbook.pdf`, and it is committed.
- **H-20 The PDF is rebuilt and committed once per part.** This happens in the last task of M5, M6, M7, M8 and M9. Chapter tasks build without the PDF stage (20.2 B1).
- **H-21 fontTools is allowed** (one download, user's yes). It generates a static Inter for print once, so the PDF embeds real fonts instead of about 80 Type 3 subsets (20.2 B4).

### 20.2 Part M4b: build changes before the content (`…-manual-m4b-infra.md`)

- **B1 `--no-pdf`.**
  - `build.mjs --no-pdf` runs every stage except the PDF. It writes the text outputs and the screenshots, and keeps `pdf` from the committed `build.json`.
  - A stale PDF (CR-RV-1 `inputHash` differs) is a warning in `--check` and `TestFresh` while `manual.json` says `"coverage": "partial"`, and an error when it says `"complete"`. A screenshot named in `examples.json` that is missing stays an error in both modes.
- **B2 Pending cross references.**
  - While coverage is `partial`, an unresolved `[[target]]` or `[[target|text]]` renders as its text without a link. The build prints one line per distinct target: `wasbas-manual: pending link <target> (<file>:<line>)`.
  - With `complete` it is a build error, as in §4.5.
  - The target must still have the form of an anchor or a name; anything else stays an error.
- **B3 The PDF link (H-19).**
  - The window's PDF button uses the GitHub URL above.
  - `.pdf` is removed from the `ui` root's extensions in `assets/web-assets.json`; this also closes the security Low of §19.
  - The guards that pin these change with them.
- **B4 Static Inter for print (H-21).**
  - A venv under `C:/disposable/wasbas/fonttools-venv` with `fonttools` and `brotli` (needed to read woff2).
  - Instance the variable Inter of `ui/fonts` at the weights `print.css` uses, into TTFs under `scripts/wasbas-manual/fonts/`, together with Inter's license. Nothing there ships.
  - `print.css` loads them, and the build log's font line shows no Type 3 font for Inter.
- **B5 Held keys in examples.**
  - The new fence attribute `hold="KEY@frame+frames …"` lists key presses, separated by spaces: a key name as `host.KeyCode` accepts it, the frame at which the key goes down (0 is before the first `Flip`), and optionally how many frames it stays down (default 1).
  - It is allowed in `basic` and `basic graphics frames=N` examples. Without it, examples cannot show `KeyDown` with a key held, only the path where no key is pressed (the writers' finding for chapters 9, 10 and 29).
  - The Go runner passes the presses as `interp.Options.KeyEvents`, with the same meaning as `internal/wasbas/service`, and `ValidateKeyEvents` rules apply. The screenshot page installs the runtime's input layer with the same presses (`options.keyEvents`) and steps them after each `Flip`, with the same frame meaning.
  - The example hash includes the attribute only when it is present, so every existing example keeps its id and screenshot.
  - One case in `markdown.test.mjs` (parse and reject) covers the attribute. M4b-5 proves both runners with a temporary chapter that is removed again (same picture, same output); afterwards the held-key examples of chapters 9, 10, 29, 31 and Reference K keep it covered in every build.

### 20.3 How the content is written and planned

- **Writers** (planning only) are docs-agents. They write the Markdown files into the scratch worktree `D:/dev-scratch/wbm-content` (detached at the planning base, with M4b applied).
- **The coordinator proves the writing.**
  - It keeps that worktree's `manual.json` in step with the files, runs `build.mjs --no-pdf` (text outputs and screenshots) and `go test ./internal/wasbas/manual -run TestExamples`, and sends the failures back to the writer.
  - A writer is done when its files build and every example passes.
- **The part plans are generated** from the proven files by `C:/disposable/wasbas/manual/m5plan/gen-content-plan.mjs`. The Markdown in the plans is byte-identical to what passed, so H-3 holds: the plans carry the complete content.
- **The dry run** applies M4b and all content plans in execution order to a fresh worktree, runs every step, and ends with coverage `complete`.
- **Content task layout (generated).** Each task covers one chapter, one reference letter file or one appendix:
  1. the `File:` block;
  2. an `Edit:` of that part's one line in `manual.json` (each part is one line, so the parts never touch each other's text);
  3. `node scripts/wasbas-manual/build.mjs --no-pdf`;
  4. `go test ./internal/wasbas/manual -count=1`;
  5. the commit of the Markdown, `manual.json` and every changed or new file under `ui/wasbas-manual/`, listed with `git status --porcelain -uall`.
  The last task of a part adds the full build and commits the PDF (H-20).
- **Links across writers.**
  - `[[Name]]` for any name of the reference (keywords, builtins, types, prelude classes and members, `WBnnnn`, `KEY_…`).
  - `[[chapter-id]]` for the frozen chapter ids of §11.1.
  - Section anchors only inside the writer's own files.
  - Pending links (B2) keep every intermediate commit buildable; the dry run's final `complete` proves every link.
- **Part V layout.**
  - Files: one per initial letter, `en/ref/<letter>.md`, front matter id `reference-<letter>`, title per CR-M4-2, alphabetical.
  - Keywords, builtins and types: one `##` entry each per §12.3 and H-10.
  - Prelude classes: one entry `## List {#cls-list}` with `### List.Add {#cls-list-add}` member headings.
  - Aliases go through `{{names}}` (CR-RV-9).
  - The 80 `KEY_…` constants are registered by Appendix D's key table.
  - Coverage becomes `complete` in M9's last task.
- **Appendices.**
  - A: all 128 diagnostics, keeping WB1020 and WB1021 as committed.
  - B: the 14 runtime errors.
  - C: operator precedence and the keyword list.
  - D: key codes (with `{{names}}`), colors and screen modes.
  - E: differences from QBasic and Visual Basic .NET.
  - F: the glossary. It is written last, from the italic terms of all chapters.
- **Size targets.** Part I chapters 8–16 pages, Parts II–IV 10–18 pages. Reference entries leave out template sections that do not apply (§12.3). The whole book is expected at about 600–800 pages.

### 20.4 Writers, parts and batches

| Part | Plan file | Writers (files) |
|---|---|---|
| M4b | `…-m4b-infra.md` | plan-agent (code plan, as M1–M3) |
| M5 | `…-m5-part1.md` | M5a: 01–05 · M5b: 06, 08, 09, 10 |
| M6 | `…-m6-part2.md` | M6a: 11–16 · M6b: 17–22 |
| M7 | `…-m7-part3.md` | M7a: 23–27 · M7b: 28–31 |
| M8 | `…-m8-part4.md` | M8a: 32–36 · M8b: 37–40 |
| M9 | `…-m9-reference.md` | M9a: ref A–D · M9b: ref E, G–L (F stays; CR-M4-3 may add to it) · M9c: ref M–R · M9d: ref S · M9e: ref T–Z · M9f: Appendix A (three writers by code range, WB1001–WB2016, WB2101–WB2221, WB2301 on; their parts were merged into one file before the plan was generated) · M9g: Appendices B–E · M9h: Appendix F glossary (last) |

Letters without a name (H, Y, Z) get no file. The split follows the name count per letter (A–D 39, E and G–L 65, M–R 59, S 39, T–Z 41; class members count with their class).

- **Execution batches:** M4b, then M5, M6, M7, M8 and M9, in that order.
- **Tests (H-1, unchanged in spirit).**
  - Each content task: the build and `go test ./internal/wasbas/manual`.
  - Each part end: the full build, `--check`, and `go test ./internal/wasbas/manual/... ./cmd/wasbas-dev`.
  - The end of M9: the browser smoke once.

### 20.5 Planning record of the content round (2026-12-09)

- **Writers.** Eighteen docs-agents wrote the content in `D:/dev-scratch/wbm-content` as in 20.4. Appendix A had three writers by code range (WB1001–WB2016, WB2101–WB2221, WB2301 on). Their parts were proven as temporary chapters `appendix/a-tmp2` and `appendix/a-tmp3`, then merged into `a-compile-errors.md` in code order before the plan was generated. The glossary was written last from the 144 italic first uses of chapters 1–40 (120 terms).
- **Proof of the content.**
  - 1288 examples, all pass on the interpreter.
  - With `"coverage": "complete"`: the full build passes, `--check` says `up to date`, and `go test ./internal/wasbas/manual/... ./cmd/wasbas-dev` passes, `TestCoverage` included: every name of the reference has an entry, every link resolves.
  - The book: 968 pages, 32.1 MB. That is above the 600–800 pages of 20.3, mainly because Appendix A has an entry with an example and a fix for each of the 128 diagnostics.
  - Fonts: Inter Regular, Medium and SemiBold and JetBrains Mono are embedded as real fonts (B4). The only Type 3 font is the color emoji 😀 of chapter 17's string example (page 222). Chrome always embeds color glyphs that way.
- **The part PDFs (H-20).** 156 pages (4.1 MB) after M5, 302 (8.5 MB) after M6, 396 (11.3 MB) after M7, 530 (15.5 MB) after M8, 968 (32.1 MB) after M9. Together with M4b's 50-page PDF (1.2 MB), about 73 MB of PDF go into the history.
- **The dry run (20.3).**
  - Tool: `C:/disposable/wasbas/manual/m5plan/replay.mjs`. It applies each step's `File:`/`Edit:` blocks with `apply-step.mjs`, runs the step's `bash` lines in the worktree, expects a failure only in steps whose title says so, and skips GitNexus lines. Commits go through a copy of `commit-paths.sh` without the `main` check (`commit-paths-dry.sh`), on the scratch branch `wbm-replay-dry`.
  - Fresh tree: `D:/dev-scratch/wbm-replay`, reset to main 4a69f125a, `core.eol=lf` like the main checkout (a CRLF checkout breaks the CSS marker guard of `TestDesktopWasBasManualRegistration`).
  - Result: all 73 tasks of M4b, M5, M6, M7, M8 and M9 pass in execution order, in 2420 s, with 73 commits and a clean tree after each one. The last task builds the 968-page PDF with coverage `complete`; `--check` says `up to date`, the tests pass, and the browser smoke `TestWasBasManualBrowser` passes.
  - Plan fixes the dry run found, both in M4b: Task M4b-3 step 1 now reads `grep -c "wasbas" scripts/build-ui-bundles.js || true`, and Task M4b-4 step 8 reads `! grep -n "Inter," …`. In both, `grep` finding nothing is the expected result, but `grep` exits 1 then, which stops an executor.
- **Coordinator fixes to the content** (besides the failures that went back to the writers):
  - Chapter 2: a build profile does change behaviour for a loop that never ends (Debug and IDE stop it with a limit error, Release does not); the sentence now says so, as chapter 40 does.
  - Chapter 22: runtime error 3 ("Return without GoSub") is in the catalog but never raised, because `GoSub` is WB4001; the table row says so.
  - Chapter 33: a derived class, not the base class, overrides a method.
  - Appendix D: the key table's heading is the entry `## Key codes {#ref-keycodes}`, because `{{names}}` must be inside an entry.
  - Reference R: the `Rect` example ends with `Flip` instead of a `Print` with an output block (no output block after a graphics example).
  - Links: `[[For|For Each]]`, `[[Select|Select Case]]`, `[[differences]]`.
- **Findings outside the handbook** (not changed; for the user):
  - `Dim Shared` inside a `Sub` compiles to an ordinary local; in QBasic it makes the variable global.
  - The catalog text of `Stop` (`internal/wasbas/builtins/console.go:32`, "Pauses in the debugger") and the spec line 198 describe a pause; `Stop` compiles to nothing.
  - `LoadImage` reads PNG, GIF and JPEG in the Go host, and also WebP and BMP in the browser.
  - `topics.go:454` says everything drawn appears at the next `Flip`, but the runtime shows drawing before the first `Flip`.
  - Runtime error 3 is in the catalog but can never be raised.
  - Not a bug: `Data` in a module is WB4003 (a module holds only declarations), so `collectData` reading only the entry file is right.
