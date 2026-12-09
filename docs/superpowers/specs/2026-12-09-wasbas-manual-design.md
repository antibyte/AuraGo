# WasBas Handbook — design

Date: 2026-12-09. Status: approved in conversation (online home, look and build approach), spec under user review.

## 1. Goal

One complete, professionally designed English manual for the WasBas BASIC dialect, published twice from one source:

- **Online:** a "WasBas Handbook" window in the AuraGo desktop, tied into the WasBas IDE (F1 help, error links, "Open in editor"
  on every example), offline, no external assets.
- **PDF:** a book-quality PDF (cover, table of contents with page numbers, running headers, PDF bookmarks, index) that the
  handbook window offers as a download.

Audience: complete beginners (Part I) up to experienced programmers (Part IV advanced, Part V reference). Nothing the
language offers may be missing; a test enforces it (section 9).

Scope: the language as it stands after P4a (P1–P4a). The QB dialect (P4b) adds its own chapter later; the completeness
test forces that.

Non-goals: translations (English only; the window's few UI strings go through the usual locale files), a
public web site outside AuraGo, and editing the manual from the window.

## 2. Decisions taken

| Question | Decision |
| --- | --- |
| Where the online manual lives | Its own desktop window in AuraGo, opened from the WasBas IDE (and from the Start menu). |
| Visual direction | "Modern docs": clean sans-serif, sidebar navigation, example boxes with output and an "Open in editor" button, tip/note/warning callouts. The PDF uses the same design as a book. |
| Build approach | One Markdown source → one Node build → HTML fragments for the window and, through the installed Chrome, the PDF. No second renderer (gofpdf rejected: weak code and table typography), no Go data structures for prose. |

## 3. Facts the design rests on (recon 2026-12-09)

- The IDE already reads a reference document from `GET /api/wasbas/reference` (`internal/wasbas/reference`): keywords
  (`lexer.Keywords()`), types, every registry builtin (`builtins.All`, about 106: graphics 32, math 19, string 17, input
  13, console 10, sound 6, array 4, data 3, control 2) with signatures, and 28 topics.
- Compile diagnostics: `diag.Catalog` (about 128 WB codes). Runtime errors: 14 numbers (3, 4, 5, 6, 7, 9, 11, 13, 28, 52,
  53, 62, 91, 1000), texts in `diag.RuntimeMessage` and `ui/js/wasbas/runtime/core.js`.
- Prelude: `@prelude/collections` (`List`, `Map`, `Set`, `Queue`, `Stack`), `@prelude/vec` (`Vec2`, `Vec3`),
  `@prelude/exceptions` (`Exception`, `RuntimeError`, …).
- Desktop apps are declared in `internal/desktop/types.go` (the `wasbas` entry, category `dev`), mapped in
  `ui/js/desktop/core/desktop-foundation.js`, loaded by `ui/js/desktop/core/module-loader.js` and routed in
  `ui/js/desktop/core/menus-and-routing.js`. The `ui/` tree is embedded in the binary.
- Bundled fonts: Inter (variable woff2 subsets) and JetBrains Mono (`jetbrains-mono-latin-400-normal.woff2`,
  `JetBrainsMono-SemiBold.woff2`) in `ui/fonts`. `markdown-it` 15 and `pdfjs-dist` 6 are npm dependencies already.
- Node scripts here already drive the installed Chrome over the DevTools protocol (`--remote-debugging-port=0`, built-in
  `WebSocket`), e.g. `scripts/test-storymaker-raster-browser.mjs`. Chrome 156 supports `@page` margin boxes, named pages
  and `Page.printToPDF` with `generateDocumentOutline`.
- `documentation/**/*.md` is tracked; `docs/` is ignored (specs and plans are committed through `commit-paths.sh`).

## 4. Source format

### 4.1 Files

```
documentation/wasbas-manual/
  manual.json            book metadata: title, subtitle, version, parts (id, title, colour), chapter order
  en/
    00-preface.md
    01-first-steps.md … 40-…       one file per chapter, numbered in book order
    appendix-a-errors.md …          appendices
  assets/                hand-made figures (SVG only), e.g. the coordinate system
```

Each chapter starts with a small front matter block:

```
---
id: loops
title: Loops
part: language
summary: Repeat work with For, While and Do, and leave a loop early.
---
```

### 4.2 Markdown extensions

Plain CommonMark (markdown-it, `html: false`, so no raw HTML in the source) plus:

| Syntax | Meaning |
| --- | --- |
| ` ```basic ` | A complete, runnable example. Must compile and run. |
| ` ```output ` | Directly after a `basic` block: the exact expected console output. |
| ` ```basic graphics frames=60 ` | Graphics example: run for the given number of frames; the build takes a screenshot of the canvas. |
| ` ```basic stdin="Ada\n42" keys="Space" ` | Input fed to `Input`/`LineInput` and to the key queue. |
| ` ```basic error=WB2207 ` | Must fail to compile with exactly that code (shown as a "this does not compile" example). |
| ` ```basic runtime-error=9 ` | Must stop with that runtime error number. |
| ` ```basic no-run ` | Compile only (endless game loops, programs that wait for the mouse). |
| ` ```basic fragment ` | A snippet that is not a whole program; must parse. Use sparingly. |
| ` ```syntax ` | A syntax box: not compiled; `[...]` optional, `{a \| b}` choices, *italic* placeholders. |
| `> [!TIP]`, `> [!NOTE]`, `> [!WARNING]`, `> [!QBASIC]` | Callouts; `QBASIC` marks a difference from QBasic or Visual Basic. |
| `{#ref-len}` after a heading | Stable anchor; every reference entry has one (`ref-<name>`, `wb-<code>`, `rt-<number>`, `cls-<class>`). |
| `{{signatures Len}}` | Expands to the signature table of a builtin from the reference document, so signatures never drift from the registry. |
| `{{diagnostic WB2207}}` | Expands to the code, severity and message template from `diag.Catalog`. |
| `{{runtime 9}}` | Expands to the runtime error text. |
| `[[Len]]`, `[[ref-len\|the Len function]]` | Cross references; the build fails on an unknown target. |

Example blocks get a title from an optional `title="…"` attribute; untitled ones are numbered per chapter
("Example 4.3").

## 5. Build pipeline

`scripts/wasbas-manual/` (Node, ES modules, no new npm dependency):

```
build.mjs           entry: npm run build:wasbas-manual [--html-only] [--check]
markdown.mjs        markdown-it setup and the extensions of 4.2
highlight.mjs       BASIC highlighter (keywords and types from the reference document; strings, numbers, comments)
reference.mjs       loads reference.json and diagnostics.json written by wasbas-dev
render-html.mjs     chapter fragments, toc.json, search.json, index.json, examples.json
screenshots.mjs     graphics examples → PNG through Chrome and the real JS runtime
pdf.mjs             print book: HTML → Chrome → PDF, page-number pass, outline
chrome.mjs          start Chrome headless on a free port, CDP helper, clean shutdown (own PID only)
```

Go helpers, added to the existing dev tool: `wasbas-dev reference --json` (the same document `/api/wasbas/reference`
serves, `lang=en`) and `wasbas-dev diagnostics --json` (`diag.Catalog` plus the runtime messages). `wasbas-dev build`
already compiles examples to wasm for the screenshots.

Output, committed, under `ui/wasbas-manual/` (embedded in the binary like the rest of `ui/`):

```
toc.json            parts → chapters → sections (titles, anchors)
chapters/<id>.html  one sanitized HTML fragment per chapter
search.json         compact full-text index (headings, reference names, WB codes, body text)
index.json          term → anchors, used by F1 and the error links
examples.json       every example with its attributes and expected output (read by the Go tests)
img/<hash>.png      screenshots of graphics examples
wasbas-handbook.pdf the book
build.json          hash of all sources, of the reference document and of the build scripts; PDF page count
```

`--html-only` skips screenshots and PDF (fast loop while writing). `--check` rebuilds in memory and fails if a committed
text output differs (PDF and PNGs are checked through the hashes in `build.json`, see 9.3).

Screenshots: `screenshots.mjs` compiles each graphics example with `wasbas-dev build --profile release`, loads it in a
small harness page served from `ui/` that uses the real runtime (`ui/js/wasbas/runtime/`), runs it for `frames` frames with
a fixed timestep and seed, and reads the canvas as PNG. File names are content hashes, so unchanged examples are not
re-rendered.

## 6. The handbook window

- New built-in desktop app `wasbas-manual`, name "WasBas Handbook", category `dev`, its own icon; registered at the same
  places as `wasbas` (section 3). English content; the window chrome strings go through `ui/lang/wasbas/*.json`.
- **Layout** (modern docs): toolbar (back, forward, search, PDF download, "Open WasBas"), left sidebar with the five parts
  and their chapters (collapsible, current chapter highlighted), content column with a readable measure (about 72
  characters), right "On this page" list of the chapter's sections on wide windows. Previous/next links at the end of each
  chapter. Narrow windows fold the sidebar into a drawer.
- **Examples:** code box with highlighting, a file-name style header with "Copy" and "Open in editor", the expected output
  below it in a quieter box, the screenshot for graphics examples. "Open in editor" opens the WasBas window with the
  example as a new unsaved program titled after the example (the IDE gains a small `openSource({title, source})` entry
  point used by the window context).
- **Search:** instant, client-side over `search.json`; results grouped by chapter, reference and errors; Enter opens the
  first result; Ctrl+K or `/` focuses the search.
- **Links from the IDE:** F1 in the editor looks up the word at the cursor in `index.json` (builtin, keyword, class,
  member) and opens or focuses the handbook at that anchor; every WB code and runtime error shown in the IDE's problems
  list and console gets a "?" link to its appendix entry; the IDE's Help menu gets "Handbook" and "Handbook (PDF)".
- **Deep links and restore:** the window context holds the current anchor, so session restore reopens the same place.
- **Theme:** light and dark follow the desktop colour scheme; colours are the handbook's own neutral palette with one
  accent, not the per-theme skins, so the manual looks the same in every desktop theme.
- **Safety:** fragments are generated from our own Markdown with raw HTML disabled; the window inserts only these
  same-origin fragments and never user input.

## 7. The PDF

- Format A4 portrait, mirrored margins (inner 22 mm, outer 18 mm, top 20 mm, bottom 22 mm), body 10/14.5 pt Inter, code
  8.6/12 pt JetBrains Mono, headings Inter semibold.
- **Front matter:** cover (title, subtitle, version, a large WasBas mark), half title, copyright/colophon (version, build
  date, generated from the sources), table of contents with real page numbers and leader dots.
- **Each chapter** starts on a right-hand page with a chapter opener (part colour band, chapter number, title, the summary
  from the front matter, a list of its sections).
- **Running heads and folios:** named pages per chapter (`@page ch-12 { @top-left { content: "12 · Loops" } }`) generated
  by the build, page numbers in the outer bottom margin box (`counter(page)`), part colour as a thin margin tab on the
  outer edge.
- **Examples:** code and output keep together where they fit (`break-inside: avoid` for blocks under half a page); long
  listings may break with a "continued" marker; screenshots at fixed print width.
- **Page numbers for TOC and index:** pass 1 prints with `generateDocumentOutline`; `pdf.mjs` reads the outline and the
  page index of every heading with `pdfjs-dist`, writes the numbers into the TOC and the index, prints pass 2 and compares
  the outline again (a third pass if a number moved; fail after three).
- **Back matter:** appendices, glossary, index (two columns, terms with page numbers), last page with the version.
- Metadata: title, author "AuraGo", subject, keywords; PDF outline (bookmarks) for parts, chapters and sections; fonts
  embedded by Chrome. Expected size 250–350 pages.

## 8. Content

Voice: second person, active, short sentences, every new idea followed by an example. Each example is a complete small
program (unless marked `fragment`), shows its output, and uses fixed seeds where it uses random numbers. American spelling.

### Part I — Getting started (beginners)
1. Welcome: what WasBas is, how this handbook works, conventions used.
2. The WasBas IDE: windows, projects, running, the console, errors and how to read them, the gallery.
3. Your first program: `Print`, text and numbers, comments, `Cls`, `Locate`, `Color`.
4. Variables and values: names, `Dim`, the basic types, `Const`, arithmetic, operator precedence basics.
5. Asking the user: `Input`, `LineInput`, converting text to numbers.
6. Making decisions: `If`/`ElseIf`/`Else`, comparisons, `And`/`Or`/`Not`, `Select Case`.
7. Repeating things: `For`/`Next`, `While`, `Do`/`Loop`, nested loops, `Exit`, `Continue`.
8. Drawing: `Screen`, coordinates, colours with `RGB`, `PSet`, `Line`, `Rect`, `Circle`, `Flip`.
9. Moving pictures: the game loop, `KeyDown`, `DeltaTime`, `SetFPS`.
10. Project: build a small game step by step (catch the falling stars), every step a runnable program.

### Part II — The language
11. Program structure: statements, lines and continuation, comments, `Option`, the entry point, `End`/`Stop`.
12. Types in depth: all numeric types and their ranges, `String`, `Boolean`, conversions, type suffixes where the
    language has them, literals, overflow.
13. Operators: arithmetic, `Mod`, integer division, string operators, comparisons, logic (`AndAlso`, `OrElse`, `Xor`,
    `Eqv`, `Imp`), full precedence table.
14. Control flow complete: every `If`, `Select Case` and loop form, `GoTo`, `GoSub`/`Return`, labels, and every `On`
    form the parser accepts.
15. Subs and Functions: parameters, `ByVal`/`ByRef`, `Optional` and defaults, return values, recursion, `Static`, scope.
16. Arrays: `Dim` with bounds, multi-dimensional arrays, `ReDim`/`Preserve`, `Erase`, `LBound`/`UBound`, arrays as
    parameters.
17. Strings: every string function with examples, formatting numbers, characters and codes.
18. Math: every math function, random numbers and seeds, rounding rules.
19. User-defined types: `Type … End Type`, nested types, arrays of types.
20. DATA, READ and RESTORE.
21. Modules and `Import`: projects with several files, visibility, the prelude modules.
22. Handling errors: runtime errors, `Err`, what stops a program; pointer to Part IV for `Try`.

### Part III — Graphics, sound and input
23. The screen: modes, size, `Screen`, `Width`, `Cls`, `Flip`, frames, `SetFrames`, `FixedStep`.
24. Drawing: every drawing command, `LineWidth`, `SetAlpha`, `SetBlend`, pixels (`SetPixel`, `GetPixel`).
25. Text on the screen: `DrawText`, `TextSize`.
26. Images and sprites: `CreateImage`, `LoadImage`, project assets, `DrawImage`, `DrawSprite`, `FreeImage`, limits.
27. The camera: `Camera`, `CameraOff`, scrolling worlds.
28. Sound: `Beep`, `Sound`, `LoadSound`, `PlaySound`, `StopSound`, `FreeSound`.
29. Keyboard, mouse, touch and gamepads: every input function, key codes, polling versus hits.
30. Time: `Timer`, `Millisecs`, `DeltaTime`, `Sleep`, frame-rate independent movement.
31. Writing a complete game: structure, states, collision, score, a full example (pointing to the gallery demos).

### Part IV — Advanced
32. Classes and objects: `Class`, fields, `New`, constructors, `Me`, `Nothing`, `Shared` members, properties
    (`Property`, auto-properties, `ReadOnly`), access modifiers.
33. Inheritance: `Inherits`, `Overridable`/`Overrides`, `MustInherit`/`MustOverride`, `MyBase`, casts (`CType`,
    `DirectCast`, `TryCast`, `TypeOf … Is`).
34. Interfaces: `Interface`, `Implements`, programming against interfaces.
35. Enums and operator overloading: `Enum`, `Operator`.
36. Lambdas and closures: `Function(…)`, `Sub(…)`, capturing variables, functions as values.
37. Generics: generic classes and functions, `(Of T)`, constraints and limits.
38. Collections: `List`, `Map`, `Set`, `Queue`, `Stack`, `For Each`, equality and hashing rules; `Vec2`/`Vec3`.
39. Exceptions: `Try`/`Catch`/`When`/`Finally`, `Throw`, custom exception classes, runtime errors as exceptions, error
    1000.
40. Performance and how WasBas works: compilation to WebAssembly, profiles, what is fast and what is not, limits.

### Part V — Reference A–Z
One entry per keyword, statement, builtin, prelude class and member, in alphabetical order. Entry template: name and kind,
one-line summary, `{{signatures}}` or syntax box, parameters, return value, errors it can raise, remarks, at least one
example with output, QBasic differences, see also.

### Appendices
A. Compile errors: every WB code with message, cause, a failing example (`error=` block) and the fix.
B. Runtime errors: every number with message, cause, example (`runtime-error=` block) and the fix.
C. Operator precedence and the full keyword list.
D. Key codes, colour values and screen modes.
E. Differences from QBasic and from Visual Basic .NET.
F. Glossary.
G. Index (PDF; online the search replaces it).

## 9. Quality gates

### 9.1 Examples are proven (Go)
`internal/wasbas/manual` (test-only package) reads `ui/wasbas-manual/examples.json` and, for every example:
`basic` compiles and runs on the interpreter at L1 with its `stdin`/`keys`; the console output must equal the `output`
block byte for byte; `graphics` examples must run their frames without error; `error=` must fail with exactly that code;
`runtime-error=` must stop with that number; `no-run` compiles; `fragment` parses. There is no second run on wasm: the
conformance corpus already proves that the interpreter and the wasm build agree.

### 9.2 Nothing is missing (Go)
The same package checks `ui/wasbas-manual/index.json` for an anchor for every `lexer.Keywords()` entry, every
`builtins.All` name, every `diag.Catalog` code, every runtime error number and every public class and member of the
prelude modules. Unknown cross references already fail the build.

### 9.3 The outputs are fresh
`build.json` holds the hash of the sources; a Go test recomputes it from `documentation/wasbas-manual/**`, the reference
document and `scripts/wasbas-manual/*.mjs` and fails with "run npm run build:wasbas-manual" when they differ.
`build.json` also lists the SHA-256 of the committed PDF and of every PNG; the same test checks those files against it, so
a PDF built from older sources cannot be committed unnoticed.

### 9.4 Build and window
A Node unit test for the Markdown extensions (each syntax of 4.2 once, plus the failure on an unknown cross
reference). One browser smoke test for the window (opens, navigates to an anchor, search finds `Len`, "Open in editor"
opens WasBas with the source, F1 from the editor lands on the entry). The PDF build verifies itself (outline present,
TOC numbers stable, fonts embedded, page count in range) and fails otherwise.

Tests stay lean (the user's standing rule): no screenshot diffing, no per-chapter tests, no duplicate interp/wasm runs.

## 10. Work packages

Same layout as the P3/P4a plans: a Part 0 contract plus parts with tasks, a dry run before execution.

| Part | Content |
| --- | --- |
| 0 | Contract: source format, design tokens, file layout, test rules, the chapter list above. |
| M1 | Build pipeline: Markdown extensions, highlighter, HTML outputs, `wasbas-dev reference/diagnostics`, Go example, completeness and freshness tests. |
| M2 | Handbook window: app registration, layout, search, deep links, "Open in editor", F1 and error links in the IDE. |
| M3 | Print book and PDF: print stylesheet, named pages, chapter openers, two-pass page numbers, outline, screenshots. |
| M4 | Sample chapter (chapter 7 "Repeating things", one reference entry, one appendix entry) to approve the look online and in the PDF. **Stop for user review.** |
| M5 | Part I. |
| M6 | Part II. |
| M7 | Part III. |
| M8 | Part IV. |
| M9 | Part V and the appendices; completeness test turns green. |

M1–M3 can partly run in parallel (shared contract from Part 0). M5–M9 are writing work for docs-agents, each chapter one
task with its examples proven by 9.1.

## 11. Risks and limits

- **Chrome on this machine:** the build starts the installed Chrome from Node, as other scripts here do. If a
  sandbox blocks it, the recipe in the Chrome memory applies; CI does not build the PDF, only checks freshness (9.3).
- **Binary size:** the PDF (estimate 6–12 MB with screenshots) and the PNGs are embedded in the AuraGo binary. If that
  is too much, the PDF can move to a download built on demand; decided at M4.
- **Behaviour changes** in the compiler show up as failing manual examples. That is intended: the manual cannot drift.
- **P4b:** the QB dialect chapter and reference entries are added when P4b lands; the completeness test enforces it.
