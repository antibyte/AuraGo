# WasBas speech P2a — language surface without an engine — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 2a of the WasBas speech design. The eleven narrator names (`Narrate` … `NarratorLanguage`) compile, bind
to the new host module `wb_tts` and run in the Go interpreter, in Node and in the browser. No speech engine exists yet,
so every runtime answers as a device without the speech model: defaults, error 5 for bad arguments, error 95 for
`Narrate` and `SpeechSound`. Error numbers 95 and 96 exist everywhere. The handbook documents all of it, and a
conformance case pins the behaviour.

**Architecture:**
- **Host rows:** 11 rows of module `wb_tts` are appended after `wb_ai.llm`, at indexes 351–361
  (`host/registry_tts.go`).
- **Builtins:** they bind to those rows (`builtins/tts.go`).
- **Go interpreter:** `interp/tts.go` answers the rows through the nil path of a new `interp.Speech` interface.
- **Browser and Node:** `ui/js/wasbas/runtime/tts.js` checks the arguments and bounds the queue. It talks to an engine
  object through a documented seam, and P2a ships only the engine "none". `core.js` loads `tts.js` on demand.
- **Restrictions:** threads, server actions and QB files refuse `wb_tts` with their existing mechanisms.
- **Exports:** an exported program that uses `wb_tts` carries `tts.js`.

**Tech Stack:** Go (`internal/wasbas`, `internal/wbapp`), classic-script JavaScript runtime (Node 24 headless,
browser), Markdown handbook built by `scripts/wasbas-manual/build.mjs` (Node + Chrome for the PDF), Git Bash on
Windows 11.

---

## Spec and inputs

- Spec: `docs/superpowers/specs/2026-12-20-wasbas-speech-design.md`, section 3 (names, arguments, behaviour), 4.4
  (rows), 7 (restrictions, errors 95/96), 11 (stage 2 rows).
- Precedents:
  - `wb_ai`: `host/registry_ai.go`, `builtins/ai.go`, `interp/ai.go:151-224`, `ui/js/wasbas/runtime/ai.js:95-600`,
    and the conformance case `testdata/conformance/ai_unavailable.bas`.
  - Device stand-ins: `interp/devices.go:54-63`.
- Another implementer (P1) is working in `tools/wasbas-speech/`, `scripts/build-wasbas-speech.mjs`,
  `scripts/build-wasbas-vendor.mjs`, `ui/js/vendor/wasbas/`, `internal/wasbas/speech/`, `package.json`,
  `.gitattributes`, `internal/wasbas/AGENTS.md`, `ui/js/wasbas/runtime/tts-worker.js`,
  `scripts/wasbas/speech-reference.mjs` and `licences/`. **This plan edits none of these.**

## Rules for every task

- Run every command from the repository root. In Git Bash, start every call with
  `cd /c/Users/Andi/Documents/repo/AuraGo &&`.
- **Shared files.** Before the first edit of a tracked file, run `git status --short -- <file>`. It must print
  nothing. If it prints anything, stop and report to the coordinator. Locale files and `core.js` are often edited by
  other sessions.
- **New files.** Before creating a file, run `test ! -e <file> && echo free`. It must print `free`.
- **Impact.** Before editing an existing function or method, run
  `node .gitnexus/run.cjs impact "<symbol>" --direction upstream --repo .` and write the risk into the task report.
  - HIGH or CRITICAL stops the task and goes to the coordinator (see the plan notes).
  - UNKNOWN is confirmed with the scoped text search that the step names.
  - Data edits (package variables, constants, table literals, Markdown, JSON) need no impact run.
- **Before every commit**, run `node .gitnexus/run.cjs detect-changes --scope all --repo .`. The files of this work
  that it lists must be exactly the task's files. Other sessions' files are expected and are ignored.
- **Commits.** Commit only through
  `bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "<subject>" -- <files>`:
  - Use repository-relative files only, never directories, and no double quotes in the subject.
  - On `index.lock`, wait 10 s and retry, up to six times. Never delete the lock. If it stays, report.
  - Never push. Never stage anything in the shared index.
- **Go commands** are scoped to packages and use `-count=1`. A `-run` pattern has the form `'(?i)(a|b)'`.
- Long scripts go into files, never heredocs. Stop only processes you started, by process id.
- **Generated files.** This plan touches no desktop bundle. It regenerates two kinds of files: the four IR goldens
  (Task 7) and `ui/wasbas-manual/**` (Task 8).

## File structure

| Path | New/changed | Purpose |
|---|---|---|
| `internal/wasbas/host/registry_tts.go` | new | `FirstTTS`, `IdxTts*`, the 11 `wb_tts` rows |
| `internal/wasbas/host/registry.go` | changed | append `ttsImports` to `Registry` |
| `internal/wasbas/host/host_test.go` | changed | row count 362, last row `wb_tts.voice_language` |
| `internal/wasbas/host/js_sync_test.go` | changed | pair `wb_tts` ↔ `tts.js` |
| `ui/js/wasbas/runtime/tts.js` | new | rows, argument checks, queue bound, error mapping, engine seam, engine none |
| `ui/js/wasbas/runtime/core.js` | changed | `ON_DEMAND.wb_tts`, no command trace for `wb_tts`, texts 95/96 |
| `scripts/test-wasbas.mjs` | changed | `tts.js` joins the line budget |
| `internal/wasbas/interp/tts.go` | new | `Speech`, `SpeechVoice`, `ttsCall`, `ttsCheck` |
| `internal/wasbas/interp/hostcall.go` | changed | dispatch to `ttsCall` |
| `internal/wasbas/interp/par.go` | changed | `wb_tts` refused in threads (error 73) |
| `internal/wasbas/interp/interp.go` | changed | `Options.Speech`, messages 95/96 |
| `internal/wbapp/actions.go` | changed | server actions refuse `wb_tts` with their own reason |
| `ui/js/desktop/apps/wasbas/wasbas-export.js` | changed | exports carry `tts.js` (A7) |
| `internal/wasbas/builtins/tts.go` | new | `IsSpeech`, the eleven builtins |
| `internal/wasbas/builtins/builtins.go` | changed | `ttsBuiltins()` after `aiBuiltins()` |
| `internal/wasbas/builtins/builtins_test.go` | changed | table order |
| `internal/wasbas/sema/calls.go` | changed | WB4103 in QB files for `IsSpeech` |
| `internal/wasbas/diag/runtime.go`, `diag/diag_test.go` | changed | messages 95/96 |
| `internal/wasbas/prelude/exceptions.bas` | changed | `__RuntimeText` 95/96 |
| `internal/wasbas/testdata/ir/{try,qb_onerror}.{l0,l1}.ir` | regenerated | they embed `__RuntimeText` |
| `ui/lang/wasbas/*.json` (16) | changed | `wasbas.rt.95`, `wasbas.rt.96` |
| `internal/wasbas/manual/manualdata/manualdata.go` | changed | 95, 96 in `RuntimeErrors` |
| `documentation/wasbas-manual/en/ref/n.md`, `ref/s.md`, `appendix/b-runtime-errors.md` | changed | 11 entries, rt95, rt96 |
| `ui/wasbas-manual/**` | regenerated | full handbook build including the PDF |
| `internal/wasbas/conformance/conformance.go` | changed | prefix `speech_` |
| `internal/wasbas/testdata/conformance/speech_unavailable.bas`, `.out` | new | the one conformance case |

## Batches

| Batch | Tasks | Needs | Parallel with | Checkpoint |
|---|---|---|---|---|
| B1 Rows and runtimes | 1, 2, 3 | — | B2 | host tests, interp, handbook still fresh, `npm run test:wasbas` |
| B2 Server action and export | 4, 5 | — | B1, B3 | wbapp tests, `node --check` |
| B3 Names, errors, handbook | 6, 7, 8 | B1 | B2 | builtins, lower, sema, diag, prelude, ui i18n, handbook tests |
| B4 Conformance | 9 | B3 | — | conformance package, `npm run test:wasbas` |

- B2 shares no file with B1 or B3.
- B3 binds builtins to B1's rows, and its handbook examples need B1's interpreter path.
- B4 uses B3's names.
- The pairing, counting and coverage tests are kept green at every checkpoint:
  - `TestJSSyncImports` and `TestRegistryTable`: rows, pair and `tts.js` land together in Task 1.
  - `TestTableOrder` and `TestBuiltinBindings`: Task 6.
  - `TestWasBasTranslations`, `TestRuntimeMessages` and `TestRuntimeMessage`: diag, prelude and locales land
    together in Task 7.
  - `TestCoverage` and `TestFresh`: the reference JSON and diagnostics change only in B3, and the rebuild closes B3.
- Between the Task 6 commit and the Task 8 commit, `TestCoverage` and `TestFresh` are red. No checkpoint falls there.

---

## B1 — Rows and runtimes

### Task 1: Host rows, JS pair and `tts.js`

**Files:** `internal/wasbas/host/registry_tts.go` (new), `internal/wasbas/host/registry.go`,
`internal/wasbas/host/host_test.go`, `internal/wasbas/host/js_sync_test.go`, `ui/js/wasbas/runtime/tts.js` (new)

- [ ] **Step 1: Check the files.** Run:

  ```bash
  git status --short -- internal/wasbas/host/registry.go internal/wasbas/host/host_test.go internal/wasbas/host/js_sync_test.go
  test ! -e internal/wasbas/host/registry_tts.go && test ! -e ui/js/wasbas/runtime/tts.js && echo free
  ```

  Expected: no status lines, then `free`.

- [ ] **Step 2: Impact of the test function.** Run
  `node .gitnexus/run.cjs impact "TestRegistryTable" --direction upstream --repo .`. Expected: LOW or UNKNOWN. A test
  function has no callers; for UNKNOWN, `grep -rn "TestRegistryTable" internal/wasbas` shows only its definition.

- [ ] **Step 3: Create `internal/wasbas/host/registry_tts.go`.**

  ```go
  package host

  // FirstTTS is the registry index of the first speech output row; the rows follow the AI rows.
  const FirstTTS = 351

  // Registry indexes of the speech output rows (module wb_tts, the on-device narrator).
  const (
  	IdxTtsNarrate = FirstTTS + iota
  	IdxTtsNarrating
  	IdxTtsLevel
  	IdxTtsStop
  	IdxTtsSound
  	IdxTtsReadyWait
  	IdxTtsReady
  	IdxTtsProgress
  	IdxTtsVoices
  	IdxTtsVoiceName
  	IdxTtsVoiceLanguage
  )

  // ttsImports follow the AI rows. A text is 1 to 2000 UTF-16 units; a language is "" or one of en fr de es pt.
  var ttsImports = []Import{
  	{Module: "wb_tts", Name: "narrate", Params: []ValType{VStr, VStr, VStr}, Results: []ValType{VI32}, ErrCode: true, JSFile: "tts.js", Phase: 7, Doc: "Queues text with a voice and a language and returns at once; 5 for a bad text or language, 95 without the speech model, 96 for an unknown voice, 7 when 16 lines wait."},
  	{Module: "wb_tts", Name: "narrating", Results: []ValType{VI32}, JSFile: "tts.js", Phase: 7, Doc: "Returns -1 while a line is queued or heard, else 0."},
  	{Module: "wb_tts", Name: "level", Results: []ValType{VF64}, JSFile: "tts.js", Phase: 7, Doc: "Returns the level 0..1 of the narration heard now."},
  	{Module: "wb_tts", Name: "stop", JSFile: "tts.js", Phase: 7, Doc: "Stops the narration now and clears the queue."},
  	{Module: "wb_tts", Name: "sound", Params: []ValType{VStr, VStr, VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "tts.js", Phase: 7, Doc: "Synthesizes text with a voice and a language into a new sound and returns its handle; 5 for a bad text or language or above 120 s, 95 without the speech model, 96 for an unknown voice."},
  	{Module: "wb_tts", Name: "ready_wait", Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", JSFile: "tts.js", Phase: 7, Doc: "Waits until the speech model and its voices are loaded (-1) or not available (0)."},
  	{Module: "wb_tts", Name: "ready", Results: []ValType{VI32}, JSFile: "tts.js", Phase: 7, Doc: "Returns -1 when the speech model and its voices are loaded, else 0."},
  	{Module: "wb_tts", Name: "progress", Results: []ValType{VF64}, JSFile: "tts.js", Phase: 7, Doc: "Returns the load progress 0..1 of the speech model."},
  	{Module: "wb_tts", Name: "voices", Results: []ValType{VI32}, JSFile: "tts.js", Phase: 7, Doc: "Returns the number of voices this run can use."},
  	{Module: "wb_tts", Name: "voice_name", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "tts.js", Phase: 7, Doc: "Returns the name of the voice at a zero-based index, or \"\"."},
  	{Module: "wb_tts", Name: "voice_language", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "tts.js", Phase: 7, Doc: "Returns the language code of the voice at a zero-based index, or \"\"."},
  }
  ```

- [ ] **Step 4: Append the rows in `internal/wasbas/host/registry.go`.** Make two edits. The `index` map is built from
  `Registry` at package init (`registry.go:635`), so the rows must be part of the literal.
  - First edit (`:34`). Old:

    ```go
    var Registry = append(append(append(append([]Import{
    ```

    New:

    ```go
    var Registry = append(append(append(append(append([]Import{
    ```

  - Second edit (`:314`). Old:

    ```go
    }, serviceImports()...), parImports...), mediaImports...), aiImports...)
    ```

    New:

    ```go
    }, serviceImports()...), parImports...), mediaImports...), aiImports...), ttsImports...)
    ```

- [ ] **Step 5: Update the row count in `internal/wasbas/host/host_test.go` (`:12-14`).** Old:

  ```go
  	if len(Registry) != 351 || IdxAiLlm != 350 || index["wb_ai.llm"] != IdxAiLlm {
  		t.Fatalf("Registry has %d rows, want 351 ending in wb_ai.llm", len(Registry))
  	}
  ```

  New:

  ```go
  	if len(Registry) != 362 || IdxAiLlm != 350 || index["wb_ai.llm"] != IdxAiLlm || FirstTTS != 351 ||
  		IdxTtsVoiceLanguage != 361 || index["wb_tts.voice_language"] != IdxTtsVoiceLanguage {
  		t.Fatalf("Registry has %d rows, want 362 ending in wb_tts.voice_language", len(Registry))
  	}
  ```

- [ ] **Step 6: Add the pair in `internal/wasbas/host/js_sync_test.go` (`:46`).** Old:

  ```go
  	{"wb_ai", "ai.js"},
  ```

  New:

  ```go
  	{"wb_ai", "ai.js"},
  	{"wb_tts", "tts.js"},
  ```

- [ ] **Step 7: Create `ui/js/wasbas/runtime/tts.js`.** The `def` lines must keep the form `def('<name>', '<sig>'`.
  `TestJSSyncImports` reads them with the regex in `js_sync_test.go:18`.

  ```js
  // The on-device narrator (WasBas speech P2a, rows wb_tts.*). This file checks the arguments, bounds the queue at
  // 16 lines and maps the engine's state to the errors 5, 7, 95 and 96; an engine object does the rest. P2a ships
  // only the engine "none" (no speech model), which is also the answer of every headless run. The rows are never
  // traced, because they carry the program's text (core.js defineImport).
  //
  // Engine seam (P2b adds the worker engine over tts-worker.js; every member is required):
  //   state()                'loading' | 'ready' | 'missing'
  //   progress()             load progress 0..1
  //   voices()               [{name, language}] in catalogue order; [] unless ready
  //   busy()                 true while a line waits or is heard (Narrating)
  //   queued()               lines waiting, for the 16-line bound (error 7)
  //   level()                level 0..1 of what is heard now
  //   enqueue(line)          line {text, voice, language}: voice is a list index when ready, else the raw argument,
  //                          which the engine resolves once loaded; a line whose voice fits nothing is dropped
  //   synthesize(req, done)  req {text, voice (index), language}; calls done(0, handle) or done(errorNumber) once
  //   whenSettled(done)      calls done() once state() is no longer 'loading'
  //   stop()                 stops the line that is heard and clears the queue
  //   dispose()              ends the engine at the end of the run
  (function (R) {
    'use strict';
    const TEXT_MAX = 2000; // UTF-16 units, as Len counts
    const QUEUE_MAX = 16;
    const LANGUAGES = ['', 'en', 'fr', 'de', 'es', 'pt'];
    const NO_VOICE = { name: '', language: '' };

    // noneEngine is a device without the speech model: never ready, no voices, nothing heard.
    function noneEngine() {
      return {
        state: () => 'missing',
        progress: () => 0,
        voices: () => [],
        busy: () => false,
        queued: () => 0,
        level: () => 0,
        enqueue() {},
        synthesize(req, done) {
          done(95);
        },
        whenSettled(done) {
          done();
        },
        stop() {},
        dispose() {},
      };
    }

    // chooseEngine(host, opts) picks the engine of a run. P2a: always none. P2b: the worker engine when the page has a
    // parent (opts.device or host.device), Worker and Blob; none headless; a missing engine without WebAssembly SIMD.
    function chooseEngine() {
      return noneEngine();
    }

    // badArgs is the check of error 5: a text of 1 to 2000 units and a language of LANGUAGES, matched exactly as in Go.
    function badArgs(text, language) {
      return text.length < 1 || text.length > TEXT_MAX || LANGUAGES.indexOf(language) < 0;
    }

    // pickVoice resolves a voice argument against the run's list (spec 3): "" is the first voice, a name matches in
    // any case, a language code picks the first voice of that language. -1 when nothing matches.
    function pickVoice(voices, voice) {
      if (voices.length === 0) return -1;
      if (voice === '') return 0;
      const want = voice.toLowerCase();
      for (let i = 0; i < voices.length; i++) if (String(voices[i].name).toLowerCase() === want) return i;
      for (let i = 0; i < voices.length; i++) if (voices[i].language === want) return i;
      return -1;
    }

    R.modules.tts = function (host, opts) {
      host.imports.wb_tts = {};
      const def = (name, sig, fn) => R.defineImport(host, 'wb_tts', name, sig, fn);
      host.awaiters = host.awaiters || {};
      const engine = chooseEngine(host, opts);
      let disposed = false;

      function dispose() {
        if (disposed) return;
        disposed = true;
        engine.dispose();
      }
      // The runner ends a run through host.parDispose (runner.js finish and drop). ai.js and par.js install theirs
      // before or after this file, so this property calls the earlier one and forwards later assignments to it.
      const before = Object.getOwnPropertyDescriptor(host, 'parDispose');
      let plain = before && !before.get ? before.value : null;
      Object.defineProperty(host, 'parDispose', {
        configurable: true,
        get() {
          return function () {
            dispose();
            const next = before && before.get ? before.get.call(host) : plain;
            return typeof next === 'function' ? next.apply(null, arguments) : undefined;
          };
        },
        set(fn) {
          if (before && before.set) before.set.call(host, fn);
          else plain = fn;
        },
      });

      function voiceAt(index) {
        const list = engine.voices();
        return index >= 0 && index < list.length ? list[index] : NO_VOICE;
      }
      // fail answers a suspend with an error that the res_i32 fetch raises at the statement, or records for
      // wb.err_take in a catchable module (core.js wb.res_i32).
      function fail(request, number, done) {
        host.result.i32 = 0;
        host.result.error = { number, stmt: request.stmt };
        done(0);
      }
      function answer(value, done) {
        host.result.i32 = value;
        done(value);
      }
      // settle carries out a suspend once the engine knows whether it has the model: readiness for ready_wait, a new
      // sound for sound (95 without the model, 96 for an unknown voice, the engine's error number otherwise).
      function settle(request, done) {
        engine.whenSettled(function () {
          const ready = !disposed && engine.state() === 'ready';
          if (request.op === 'ready') return answer(ready ? -1 : 0, done);
          if (!ready) return fail(request, 95, done);
          const voice = pickVoice(engine.voices(), request.voice);
          if (voice < 0) return fail(request, 96, done);
          engine.synthesize({ text: request.text, voice, language: request.language }, function (code, handle) {
            if (code) fail(request, code, done);
            else answer(handle | 0, done);
          });
          return undefined;
        });
      }
      // Suspends: P2b routes kind 'tts' to the awaiter (runner.js:475). Until then, and in every headless host, the
      // performer answers at once, which needs an engine that calls back synchronously (none does).
      host.awaiters.tts = settle;
      host.performers.tts = function (request) {
        settle(request, function () {});
      };

      def('narrate', 'sss', function (text, voice, language) {
        if (badArgs(text, language)) return 5;
        const state = engine.state();
        if (state === 'missing') return 95;
        let pick = voice;
        if (state === 'ready') {
          pick = pickVoice(engine.voices(), voice);
          if (pick < 0) return 96;
        }
        if (engine.queued() >= QUEUE_MAX) return 7;
        engine.enqueue({ text, voice: pick, language });
        return 0;
      });
      def('narrating', '', () => (engine.busy() ? -1 : 0));
      def('level', '', () => engine.level());
      def('stop', '', function () {
        engine.stop();
      });
      def('sound', 'ssst', function (text, voice, language, stmt) {
        if (badArgs(text, language)) throw new R.WasBasRuntimeError(5, stmt);
        host.pending = { kind: 'tts', op: 'sound', text, voice, language, stmt };
        return 1;
      });
      def('ready_wait', '', function () {
        host.pending = { kind: 'tts', op: 'ready' };
        return 1;
      });
      def('ready', '', () => (engine.state() === 'ready' ? -1 : 0));
      def('progress', '', () => engine.progress());
      def('voices', '', () => engine.voices().length);
      def('voice_name', 'i', (index) => host.writeStr(voiceAt(index).name));
      def('voice_language', 'i', (index) => host.writeStr(voiceAt(index).language));
    };
  })(globalThis.WasBasRuntime);
  ```

- [ ] **Step 8: Prove it.** Run:

  ```bash
  node --check ui/js/wasbas/runtime/tts.js && go test ./internal/wasbas/host/... -count=1
  ```

  Expected: no output from `node --check`, then `ok  	aurago/internal/wasbas/host`. This includes
  `TestRegistryTable` and `TestJSSyncImports`.

- [ ] **Step 9: Commit.** Run detect-changes (Rules), then:

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): add wb_tts host rows and the tts.js runtime with engine none" -- internal/wasbas/host/registry_tts.go internal/wasbas/host/registry.go internal/wasbas/host/host_test.go internal/wasbas/host/js_sync_test.go ui/js/wasbas/runtime/tts.js
  ```

### Task 2: `core.js` loading, trace, messages; line budget

**Files:** `ui/js/wasbas/runtime/core.js`, `scripts/test-wasbas.mjs`

- [ ] **Step 1: Check the files.** Run `git status --short -- ui/js/wasbas/runtime/core.js scripts/test-wasbas.mjs`.
  Expected: nothing.

- [ ] **Step 2: Impact.** Run `node .gitnexus/run.cjs impact "defineImport" --direction upstream --repo .`.
  - HIGH or CRITICAL: stop and report. The edit only adds `wb_tts` to the untraced modules.
  - UNKNOWN: confirm that `grep -rn "defineImport" ui/js/wasbas/runtime scripts/wasbas` shows only the
    `R.defineImport(host, '<module>', …)` installers.

- [ ] **Step 3: Exclude `wb_tts` from the command trace (`core.js:551`, inside `defineImport`).** Old:

  ```js
      const trace = host.recordCommands && module !== 'wb_data' && module !== 'wb_net' && module !== 'wb_speech' && module !== 'wb_host' && module !== 'wb_par' && module !== 'wb_mic' && module !== 'wb_cam' && module !== 'wb_ai';
  ```

  New:

  ```js
      const trace = host.recordCommands && module !== 'wb_data' && module !== 'wb_net' && module !== 'wb_speech' && module !== 'wb_host' && module !== 'wb_par' && module !== 'wb_mic' && module !== 'wb_cam' && module !== 'wb_ai' && module !== 'wb_tts';
  ```

- [ ] **Step 4: Load `tts.js` on demand (`core.js:651-654`).** Old:

  ```js
      wb_ai: {
        requires: [], vendor: [],
        runtime: [{ file: 'ai.js', realOnly: false }],
      },
  ```

  New:

  ```js
      wb_ai: {
        requires: [], vendor: [],
        runtime: [{ file: 'ai.js', realOnly: false }],
      },
      wb_tts: {
        requires: [], vendor: [],
        runtime: [{ file: 'tts.js', realOnly: false }],
      },
  ```

- [ ] **Step 5: Add the runtime texts (`core.js:53`).** No test pairs this table, so it lands with the runtime.
  Old:

  ```js
      [94, 'AI job was cancelled'],
  ```

  New:

  ```js
      [94, 'AI job was cancelled'],
      [95, 'Speech model not available'],
      [96, 'Speech voice not available'],
  ```

- [ ] **Step 6: Add `tts.js` to the line budget (`scripts/test-wasbas.mjs:46`).** Old:

  ```js
    ...['synth', 'synth-dsp', 'midi', 'mod', 'bfxr', 'speech', 'par'].map(name => path.join(RUNTIME_DIR, name + '.js')),
  ```

  New:

  ```js
    ...['synth', 'synth-dsp', 'midi', 'mod', 'bfxr', 'speech', 'par', 'tts'].map(name => path.join(RUNTIME_DIR, name + '.js')),
  ```

- [ ] **Step 7: Prove it.** Run:

  ```bash
  node --check ui/js/wasbas/runtime/core.js && node --check scripts/test-wasbas.mjs && wc -l ui/js/wasbas/runtime/core.js
  ```

  Expected: no check output, and a line count below 1100 (about 1014).

- [ ] **Step 8: Commit.** Run detect-changes, then:

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): load tts.js on demand and keep wb_tts out of the command trace" -- ui/js/wasbas/runtime/core.js scripts/test-wasbas.mjs
  ```

### Task 3: Interpreter no-engine path

**Files:** `internal/wasbas/interp/tts.go` (new), `internal/wasbas/interp/hostcall.go`,
`internal/wasbas/interp/par.go`, `internal/wasbas/interp/interp.go`

- [ ] **Step 1: Check the files.** Run:

  ```bash
  git status --short -- internal/wasbas/interp/hostcall.go internal/wasbas/interp/par.go internal/wasbas/interp/interp.go
  test ! -e internal/wasbas/interp/tts.go && echo free
  ```

  Expected: no status lines, then `free`.

- [ ] **Step 2: Impact.** Run:

  ```bash
  node .gitnexus/run.cjs impact "hostCall" --direction upstream --repo .
  node .gitnexus/run.cjs impact "refusedInThread" --direction upstream --repo .
  node .gitnexus/run.cjs impact "Options" --direction upstream --repo .
  ```

  - HIGH or CRITICAL on `hostCall` stops the task. The edit adds one guarded dispatch branch in the `default` case,
    after `aiCall` (`hostcall.go:147-152`).
  - `Options`: the new field is appended. For an ambiguous or UNKNOWN result, confirm that no positional literal
    exists: `grep -rn "interp.Options{[^}]" --include=*.go internal cmd` must show only keyed literals (`Name:`).
  - `refusedInThread`: UNKNOWN is confirmed by `grep -rn "refusedInThread" internal/wasbas/interp`, which shows only
    `hostcall.go:87` and the definition.

- [ ] **Step 3: Create `internal/wasbas/interp/tts.go`.**

  ```go
  package interp

  import (
  	"context"

  	"aurago/internal/wasbas/host"
  	"aurago/internal/wasbas/ir"
  )

  // Speech is the engine behind the wb_tts rows (the on-device narrator). Options.Speech nil means no speech model:
  // the readiness rows report not ready, there are no voices, and Narrate and SpeechSound raise error 95. The creator
  // of a Speech closes it; Run does not. The rows read only the nil path until the engine rows exist (stage 4).
  type Speech interface {
  	// Voices lists the voices of the run in catalogue order.
  	Voices() []SpeechVoice
  	// Synthesize speaks text with the voice at index voice and returns 24 kHz and 16 kHz mono PCM.
  	Synthesize(ctx context.Context, voice int, language, text string) (pcm24, pcm16 []float32, err error)
  	// Close frees the engine.
  	Close()
  }

  // SpeechVoice is one voice of a Speech engine: its name and its language code (en fr de es pt).
  type SpeechVoice struct {
  	Name     string
  	Language string
  }

  // ttsTextMax is the longest text of Narrate and SpeechSound in UTF-16 units (spec section 3).
  const ttsTextMax = 2000

  // ttsLanguages are the language arguments the rows accept, matched exactly; "" means the language of the voice.
  var ttsLanguages = map[string]bool{"": true, "en": true, "fr": true, "de": true, "es": true, "pt": true}

  // ttsCall performs one wb_tts row and reports false for any other import. The rows are never recorded in the
  // command log: they carry the program's text. Without a speech model narrate returns its error number, sound raises
  // it at its statement, and every query returns its default.
  func (it *interp) ttsCall(h *ir.HostImport, args []any) ([]any, bool) {
  	if h.Registry < host.IdxTtsNarrate || h.Registry > host.IdxTtsVoiceLanguage {
  		return nil, false
  	}
  	switch h.Registry {
  	case host.IdxTtsNarrate:
  		return resI32(ttsCheck(args)), true
  	case host.IdxTtsSound:
  		return it.stmtValue(0, ttsCheck(args), args), true
  	case host.IdxTtsLevel, host.IdxTtsProgress:
  		return []any{float64(0)}, true
  	case host.IdxTtsVoiceName, host.IdxTtsVoiceLanguage:
  		return []any{it.newStr(nil)}, true
  	case host.IdxTtsStop:
  		return nil, true
  	}
  	return resI32(0), true // narrating, ready_wait, ready, voices
  }

  // ttsCheck checks the text (1 to 2000 UTF-16 units) and the language (error 5), then the speech model (95).
  func ttsCheck(args []any) int32 {
  	n := len(args[0].(*strObj).u)
  	if n < 1 || n > ttsTextMax || !ttsLanguages[argStr(args, 2)] {
  		return 5
  	}
  	return 95
  }
  ```

- [ ] **Step 4: Dispatch in `internal/wasbas/interp/hostcall.go` (`:147-150`).** Old:

  ```go
  		if res, ok := it.aiCall(mc, h, args); ok {
  			return res
  		}
  		if res, ok := it.mediaCall(mc, h, args); ok {
  ```

  New:

  ```go
  		if res, ok := it.aiCall(mc, h, args); ok {
  			return res
  		}
  		if res, ok := it.ttsCall(h, args); ok {
  			return res
  		}
  		if res, ok := it.mediaCall(mc, h, args); ok {
  ```

- [ ] **Step 5: Refuse `wb_tts` in threads (`internal/wasbas/interp/par.go:403-408`).** Old:

  ```go
  // refusedInThread reports whether a host module raises error 73 inside a thread instance. The browser refuses every
  // non-core host import in a thread worker (par.js createWorkerHost); Go covers the modules of the AI and media
  // feature here. The older modules (graphics, sound, network) are not covered yet: widening the rule is this list.
  func refusedInThread(module string) bool {
  	switch module {
  	case "wb_ai", "wb_mic", "wb_cam":
  ```

  New:

  ```go
  // refusedInThread reports whether a host module raises error 73 inside a thread instance. The browser refuses every
  // non-core host import in a thread worker (par.js createWorkerHost); Go covers the modules of the AI, media and
  // speech features here. The older modules (graphics, sound, network) are not covered yet: widening the rule is this
  // list.
  func refusedInThread(module string) bool {
  	switch module {
  	case "wb_ai", "wb_mic", "wb_cam", "wb_tts":
  ```

- [ ] **Step 6: Add the option (`internal/wasbas/interp/interp.go:54-57`).** Old:

  ```go
  	// AIBudget is the time all provider calls of a run may take together; 0 means 300 s.
  	// The time a call takes is not counted against Timeout.
  	AIBudget time.Duration
  }
  ```

  New:

  ```go
  	// AIBudget is the time all provider calls of a run may take together; 0 means 300 s.
  	// The time a call takes is not counted against Timeout.
  	AIBudget time.Duration
  	// Speech is the engine behind the wb_tts rows; nil means no speech model (Narrate and SpeechSound raise 95).
  	// Its creator closes it. Until the engine rows exist (stage 4) the rows answer as for nil.
  	Speech Speech
  }
  ```

- [ ] **Step 7: Add the messages (`interp.go:92`, the end of `runtimeMessages`).** Old:

  ```go
  94: "AI job was cancelled", 1000: "Unhandled exception"}
  ```

  New:

  ```go
  94: "AI job was cancelled", 95: "Speech model not available", 96: "Speech voice not available", 1000: "Unhandled exception"}
  ```

- [ ] **Step 8: Prove it.** Run:

  ```bash
  go build ./internal/wasbas/... && go test ./internal/wasbas/interp/... -count=1
  ```

  Expected: no build output, then `ok  	aurago/internal/wasbas/interp`.

- [ ] **Step 9: Commit.** Run detect-changes, then:

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): answer wb_tts in the interpreter without a speech engine" -- internal/wasbas/interp/tts.go internal/wasbas/interp/hostcall.go internal/wasbas/interp/par.go internal/wasbas/interp/interp.go
  ```

### Checkpoint B1

Run:

```bash
go test ./internal/wasbas/host/... ./internal/wasbas/interp/... -count=1
go test ./internal/wasbas/manual/... -run '(?i)(TestFresh|TestCoverage)' -count=1
npm run test:wasbas
```

Expected:
- Two `ok` lines.
- `ok  	aurago/internal/wasbas/manual`: the handbook is still fresh, because rows change neither the reference JSON nor
  the diagnostics.
- `npm run test:wasbas` exits 0 with no failures and no line-budget message.

## B2 — Server action and export (parallel with B1 and B3)

### Task 4: Server actions refuse `wb_tts`

**Files:** `internal/wbapp/actions.go`

- [ ] **Step 1: Check the file.** Run `git status --short -- internal/wbapp/actions.go`. Expected: nothing.

- [ ] **Step 2: Impact.** Run `node .gitnexus/run.cjs impact "safeModule" --direction upstream --repo .`.
  - HIGH or CRITICAL: stop and report.
  - UNKNOWN: confirm with `grep -rn "safeModule(" internal/wbapp`.

- [ ] **Step 3: Add the refusal (`actions.go:122-124`).** Old:

  ```go
  		if h.Module == "wb_mic" || h.Module == "wb_cam" || h.Module == "wb_ai" {
  			return false, "the microphone, the camera and AI models are not available in server actions"
  		}
  ```

  New:

  ```go
  		if h.Module == "wb_mic" || h.Module == "wb_cam" || h.Module == "wb_ai" {
  			return false, "the microphone, the camera and AI models are not available in server actions"
  		}
  		if h.Module == "wb_tts" {
  			return false, "speech output is not available in server actions"
  		}
  ```

- [ ] **Step 4: Prove it.** Run `go test ./internal/wbapp/... -count=1`. Expected: `ok  	aurago/internal/wbapp`.

- [ ] **Step 5: Commit.** Run detect-changes, then:

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wbapp): refuse speech output in server actions" -- internal/wbapp/actions.go
  ```

### Task 5: Exports carry `tts.js` (A7)

**Files:** `ui/js/desktop/apps/wasbas/wasbas-export.js`. It is not part of any desktop bundle; `build-ui-bundles.js`
does not list it.

- [ ] **Step 1: Check the file.** Run `git status --short -- ui/js/desktop/apps/wasbas/wasbas-export.js`.
  Expected: nothing.

- [ ] **Step 2: Impact.** Run `node .gitnexus/run.cjs impact "runtime" --direction upstream --repo .`.
  - Pick the `runtime` of `wasbas-export.js` (`:142`). HIGH or CRITICAL: stop and report.
  - Ambiguous or UNKNOWN: confirm with `grep -n "runtime(" ui/js/desktop/apps/wasbas/wasbas-export.js` that it is
    called only inside this file.

- [ ] **Step 3: Add the extra file (`wasbas-export.js:156`).** Old:

  ```js
          if (uses('wb_cam')) extra.push('cam');
  ```

  New:

  ```js
          if (uses('wb_cam')) extra.push('cam');
          if (uses('wb_tts')) extra.push('tts');
  ```

- [ ] **Step 4: Prove it.** Run `node --check ui/js/desktop/apps/wasbas/wasbas-export.js`. Expected: no output.

- [ ] **Step 5: Commit.** Run detect-changes, then:

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): exports of wb_tts programs carry tts.js" -- ui/js/desktop/apps/wasbas/wasbas-export.js
  ```

### Checkpoint B2

Run:

```bash
go test ./internal/wbapp/... -count=1 && node --check ui/js/desktop/apps/wasbas/wasbas-export.js
```

Expected: `ok  	aurago/internal/wbapp`, and no output from the check.

## B3 — Names, errors, handbook (after B1)

### Task 6: Builtins and the QB check

**Files:** `internal/wasbas/builtins/tts.go` (new), `internal/wasbas/builtins/builtins.go`,
`internal/wasbas/builtins/builtins_test.go`, `internal/wasbas/sema/calls.go`

- [ ] **Step 1: Check the files.** Run:

  ```bash
  git status --short -- internal/wasbas/builtins/builtins.go internal/wasbas/builtins/builtins_test.go internal/wasbas/sema/calls.go
  test ! -e internal/wasbas/builtins/tts.go && echo free
  ```

  Expected: no status lines, then `free`.

- [ ] **Step 2: Impact.** Run:

  ```bash
  node .gitnexus/run.cjs impact "collect" --direction upstream --repo .
  node .gitnexus/run.cjs impact "TestTableOrder" --direction upstream --repo .
  node .gitnexus/run.cjs impact "builtinCall" --direction upstream --repo .
  ```

  - HIGH or CRITICAL on `builtinCall` stops the task. The edit adds one `||` term to the WB4103 condition
    (`calls.go:406`).
  - UNKNOWN on `collect` is confirmed with `grep -rn "collect()" internal/wasbas/builtins`, which shows only the
    package's `All` initialisation.

- [ ] **Step 3: Create `internal/wasbas/builtins/tts.go`.**

  ```go
  package builtins

  import "strings"

  // IsSpeech reports whether any overload of b targets the speech output module wb_tts (the narrator).
  func IsSpeech(b *Builtin) bool {
  	for _, o := range b.Overloads {
  		if strings.HasPrefix(o.Target, "wb_tts.") {
  			return true
  		}
  	}
  	return false
  }

  // ttsBuiltins are the Phase 7 narrator builtins over the wb_tts rows (host rows 351-361), one per row in row order.
  func ttsBuiltins() []*Builtin {
  	live := func(b *Builtin, de string) *Builtin {
  		b.Phase, b.DocDE = 7, de
  		return b
  	}
  	text, voice, language := arg("text", tStr), optArgS("voice", ""), optArgS("language", "")
  	return []*Builtin{
  		live(sub("Narrate", "sound", "Queues text for the speech model on the device and returns at once. voice is a name, a language code or \"\" for the first voice.", nil,
  			hostErr("wb_tts.narrate", text, voice, language)),
  			"Reiht Text für das Sprachmodell auf dem Gerät ein und kehrt sofort zurück. voice ist ein Name, ein Sprachcode oder \"\" für die erste Stimme."),
  		live(fn("Narrating", "sound", "True while narration is queued or heard.", nil,
  			ov(BindHost, "wb_tts.narrating", tB)),
  			"True, solange eine Ansage wartet oder zu hören ist."),
  		live(fn("NarrationLevel", "sound", "Level of the narration heard now, from 0 to 1.", nil,
  			ov(BindHost, "wb_tts.level", tD)),
  			"Pegel der gerade hörbaren Ansage, von 0 bis 1."),
  		live(sub("StopNarrating", "sound", "Stops the narration now and clears the queue.", nil,
  			ov(BindHost, "wb_tts.stop", tV)),
  			"Beendet die Ansage sofort und leert die Warteschlange."),
  		live(suspending(fn("SpeechSound", "sound", "Synthesizes the whole text into a new sound and returns its handle. Waits until the sound is ready.", nil,
  			withStmt(ov(BindHost, "wb_tts.sound", tI, text, voice, language)))),
  			"Erzeugt aus dem ganzen Text einen neuen Klang und gibt sein Handle zurück. Wartet, bis der Klang fertig ist."),
  		live(suspending(fn("NarratorWait", "sound", "Waits until the speech model and its voices are loaded. Returns False when speech is not available.", nil,
  			ov(BindHost, "wb_tts.ready_wait", tB))),
  			"Wartet, bis das Sprachmodell und seine Stimmen geladen sind. Gibt False zurück, wenn Sprache nicht verfügbar ist."),
  		live(fn("NarratorReady", "sound", "True when the speech model and its voices are loaded.", nil,
  			ov(BindHost, "wb_tts.ready", tB)),
  			"True, wenn das Sprachmodell und seine Stimmen geladen sind."),
  		live(fn("NarratorProgress", "sound", "Loading progress of the speech model, from 0 to 1.", nil,
  			ov(BindHost, "wb_tts.progress", tD)),
  			"Ladefortschritt des Sprachmodells, von 0 bis 1."),
  		live(fn("NarratorVoices", "sound", "Number of voices this run can use.", nil,
  			ov(BindHost, "wb_tts.voices", tI)),
  			"Anzahl der Stimmen, die dieser Lauf nutzen kann."),
  		live(fn("NarratorVoice", "sound", "Name of the voice at a zero-based index, or an empty string.", nil,
  			ov(BindHost, "wb_tts.voice_name", tStr, arg("index", tI))),
  			"Name der Stimme an einem nullbasierten Index oder ein leerer Text."),
  		live(fn("NarratorLanguage", "sound", "Language code of the voice at a zero-based index, or an empty string.", nil,
  			ov(BindHost, "wb_tts.voice_language", tStr, arg("index", tI))),
  			"Sprachcode der Stimme an einem nullbasierten Index oder ein leerer Text."),
  	}
  }
  ```

- [ ] **Step 4: Register the builtins (`builtins.go:93`).** Old:

  ```go
  	all = append(all, aiBuiltins()...)
  ```

  New:

  ```go
  	all = append(all, aiBuiltins()...)
  	all = append(all, ttsBuiltins()...)
  ```

- [ ] **Step 5: Update the table order (`builtins_test.go:80`, end of the line).** Old:

  ```go
  CamWidth CamHeight AiWait AiReady AiProgress AiContext " + p4bOrder
  ```

  New:

  ```go
  CamWidth CamHeight AiWait AiReady AiProgress AiContext Narrate Narrating NarrationLevel StopNarrating SpeechSound NarratorWait NarratorReady NarratorProgress NarratorVoices NarratorVoice NarratorLanguage " + p4bOrder
  ```

- [ ] **Step 6: Add the QB check (`sema/calls.go:406`).** Old:

  ```go
  	if c.qbAt(name.S) && (builtins.IsDevice(b) || builtins.IsAI(b)) {
  ```

  New:

  ```go
  	if c.qbAt(name.S) && (builtins.IsDevice(b) || builtins.IsAI(b) || builtins.IsSpeech(b)) {
  ```

- [ ] **Step 7: Prove it.** Run:

  ```bash
  go test ./internal/wasbas/builtins/... ./internal/wasbas/lower/... ./internal/wasbas/sema/... ./internal/wasbas/reference/... -count=1
  ```

  Expected: four `ok` lines. These cover `TestTableOrder`, `TestRegistryInvariants`, `TestBuiltinBindings` and
  `TestDocumentShape`.

- [ ] **Step 8: Commit.** Run detect-changes, then:

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): add the eleven narrator builtins and the QB refusal" -- internal/wasbas/builtins/tts.go internal/wasbas/builtins/builtins.go internal/wasbas/builtins/builtins_test.go internal/wasbas/sema/calls.go
  ```

### Task 7: Runtime errors 95 and 96

**Files:**
- `internal/wasbas/diag/runtime.go`, `internal/wasbas/diag/diag_test.go`
- `internal/wasbas/prelude/exceptions.bas`
- `internal/wasbas/testdata/ir/try.l0.ir`, `try.l1.ir`, `qb_onerror.l0.ir`, `qb_onerror.l1.ir`
- `ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`

- [ ] **Step 1: Check the files.** Run:

  ```bash
  git status --short -- internal/wasbas/diag/runtime.go internal/wasbas/diag/diag_test.go internal/wasbas/prelude/exceptions.bas internal/wasbas/testdata/ir ui/lang/wasbas
  ```

  Expected: nothing.

- [ ] **Step 2: Impact.** Run:

  ```bash
  node .gitnexus/run.cjs impact "RuntimeMessage" --direction upstream --repo .
  node .gitnexus/run.cjs impact "TestRuntimeMessage" --direction upstream --repo .
  node .gitnexus/run.cjs impact "__RuntimeText" --direction upstream --repo .
  ```

  - HIGH or CRITICAL on `RuntimeMessage` stops the task. The edit adds two `case` arms (`runtime.go:57-58`).
  - `__RuntimeText` is BASIC. For UNKNOWN, `grep -rn "__RuntimeText" internal/wasbas --include=*.bas --include=*.go`
    shows only `exceptions.bas:22`, `:42`, `:43` and `exceptions_test.go:12`.

- [ ] **Step 3: Add the messages to `internal/wasbas/diag/runtime.go` (`:57-58`).** Old:

  ```go
  	case 94:
  		return "AI job was cancelled"
  ```

  New:

  ```go
  	case 94:
  		return "AI job was cancelled"
  	case 95:
  		return "Speech model not available"
  	case 96:
  		return "Speech voice not available"
  ```

- [ ] **Step 4: Add the test rows to `internal/wasbas/diag/diag_test.go` (`:149`).** Old:

  ```go
  		{94, "AI job was cancelled"},
  ```

  New:

  ```go
  		{94, "AI job was cancelled"},
  		{95, "Speech model not available"},
  		{96, "Speech voice not available"},
  ```

- [ ] **Step 5: Add the cases to `internal/wasbas/prelude/exceptions.bas` (`:93-94`).** Old:

  ```basic
          Case 94
              Return "AI job was cancelled"
  ```

  New:

  ```basic
          Case 94
              Return "AI job was cancelled"
          Case 95
              Return "Speech model not available"
          Case 96
              Return "Speech voice not available"
  ```

- [ ] **Step 6: Edit the 16 locale files.** In each file `ui/lang/wasbas/<locale>.json`:
  - Replace the exact old line 292 with that same line followed by two new lines:
    `  "wasbas.rt.95": "<text 95>",` and `  "wasbas.rt.96": "<text 96>",`. Each new line has two spaces of indentation
    and ends with a comma.
  - The next line, `"wasbas.rt.1000"`, stays.
  - `fr` uses the typographic apostrophe `’` in its old line.

| Locale | Exact old line 292 | Text 95 | Text 96 |
|---|---|---|---|
| cs | `  "wasbas.rt.94": "Úloha AI byla zrušena",` | Model řeči není k dispozici | Hlas řeči není k dispozici |
| da | `  "wasbas.rt.94": "AI-opgaven blev annulleret",` | Talemodel ikke tilgængelig | Talestemme ikke tilgængelig |
| de | `  "wasbas.rt.94": "KI-Auftrag wurde abgebrochen",` | Sprachmodell nicht verfügbar | Sprechstimme nicht verfügbar |
| el | `  "wasbas.rt.94": "Η εργασία AI ακυρώθηκε",` | Το μοντέλο ομιλίας δεν είναι διαθέσιμο | Η φωνή ομιλίας δεν είναι διαθέσιμη |
| en | `  "wasbas.rt.94": "AI job was cancelled",` | Speech model not available | Speech voice not available |
| es | `  "wasbas.rt.94": "La tarea de IA fue cancelada",` | Modelo de voz no disponible | Voz no disponible |
| fr | `  "wasbas.rt.94": "La tâche d’IA a été annulée",` | Modèle vocal indisponible | Voix indisponible |
| hi | `  "wasbas.rt.94": "AI कार्य रद्द कर दिया गया",` | स्पीच मॉडल उपलब्ध नहीं है | स्पीच आवाज़ उपलब्ध नहीं है |
| it | `  "wasbas.rt.94": "Il compito IA è stato annullato",` | Modello vocale non disponibile | Voce non disponibile |
| ja | `  "wasbas.rt.94": "AI ジョブはキャンセルされました",` | 読み上げモデルを利用できません | 読み上げ音声を利用できません |
| nl | `  "wasbas.rt.94": "AI-taak is geannuleerd",` | Spraakmodel niet beschikbaar | Spraakstem niet beschikbaar |
| no | `  "wasbas.rt.94": "AI-oppgaven ble avbrutt",` | Talemodellen er ikke tilgjengelig | Talestemmen er ikke tilgjengelig |
| pl | `  "wasbas.rt.94": "Zadanie AI zostało anulowane",` | Model syntezy mowy jest niedostępny | Głos syntezy mowy jest niedostępny |
| pt | `  "wasbas.rt.94": "A tarefa de IA foi cancelada",` | Modelo de voz indisponível | Voz indisponível |
| sv | `  "wasbas.rt.94": "AI-jobbet avbröts",` | Talmodellen är inte tillgänglig | Talrösten är inte tillgänglig |
| zh | `  "wasbas.rt.94": "AI 任务已取消",` | 语音模型不可用 | 语音音色不可用 |

  For example, `en.json` lines 292-294 become:

  ```json
    "wasbas.rt.94": "AI job was cancelled",
    "wasbas.rt.95": "Speech model not available",
    "wasbas.rt.96": "Speech voice not available",
  ```

- [ ] **Step 7: Regenerate the IR goldens (generated files).** Run:

  ```bash
  go test ./internal/wasbas/lower/... -run '(?i)TestIRGoldens' -update -count=1
  git status --short -- internal/wasbas/testdata/ir
  git diff -U0 -- internal/wasbas/testdata/ir
  ```

  Expected:
  - `ok`, then exactly ` M` on `try.l0.ir`, `try.l1.ir`, `qb_onerror.l0.ir` and `qb_onerror.l1.ir`.
  - Every changed line belongs to `__RuntimeText`: its two new cases, the strings `Speech model not available` and
    `Speech voice not available`, and the renumbered blocks or labels of that function.
  - If any other function changes, stop and report.

- [ ] **Step 8: Prove it.** Run:

  ```bash
  go test ./internal/wasbas/diag/... ./internal/wasbas/prelude/... ./internal/wasbas/lower/... ./internal/wasbas/manual/manualdata/... -count=1
  go test ./ui -run '(?i)TestWasBasTranslations' -count=1
  ```

  Expected: four `ok` lines (`TestRuntimeMessage`, `TestRuntimeMessages`, `TestIRGoldens`, `TestRuntimeErrors`), then
  `ok  	aurago/ui`.

- [ ] **Step 9: Commit.** Run detect-changes, then:

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): add runtime errors 95 and 96 for speech" -- internal/wasbas/diag/runtime.go internal/wasbas/diag/diag_test.go internal/wasbas/prelude/exceptions.bas internal/wasbas/testdata/ir/try.l0.ir internal/wasbas/testdata/ir/try.l1.ir internal/wasbas/testdata/ir/qb_onerror.l0.ir internal/wasbas/testdata/ir/qb_onerror.l1.ir ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/de.json ui/lang/wasbas/el.json ui/lang/wasbas/en.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json
  ```

### Task 8: Handbook entries and the full rebuild

**Files:**
- `internal/wasbas/manual/manualdata/manualdata.go`
- `documentation/wasbas-manual/en/ref/n.md`, `documentation/wasbas-manual/en/ref/s.md`,
  `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
- `ui/wasbas-manual/**` (generated)

- [ ] **Step 1: Check the sources and outputs.** Run:

  ```bash
  git status --porcelain --untracked-files=all -- internal/wasbas/manual documentation/wasbas-manual scripts/wasbas-manual ui/css/wasbas-manual-content.css ui/wasbas-manual internal/wasbas/builtins internal/wasbas/reference internal/wasbas/diag
  ```

  Expected: nothing. Any foreign change would be baked into the generated handbook: stop and report.

- [ ] **Step 2: Add 95 and 96 to the documented errors (`manualdata.go:17`).** Old:

  ```go
  92, 93, 94, 1000}
  ```

  New:

  ```go
  92, 93, 94, 95, 96, 1000}
  ```

- [ ] **Step 3: Update `documentation/wasbas-manual/en/ref/n.md` (`:1-9`).** Change the front matter and the intro, and
  insert nine entries before `NetClose`. Old:

  ~~~~markdown
  ---
  id: reference-n
  title: NetClose to Nothing
  summary: Manage HTTP requests and WebSockets, create objects and control program flow.
  ---

  Each program run gets its own request handles. The first request asks for permission per method and destination origin for the rest of that run. Denial blocks further requests. Stopping releases the handles and permissions. The reference interpreter and Node host stay offline.

  ## NetClose {#ref-netclose}
  ~~~~

  New:

  ~~~~markdown
  ---
  id: reference-n
  title: Narrate to Nothing
  summary: Narrate text on the device, manage HTTP requests and WebSockets, create objects and control program flow.
  ---

  The Narrate and Narrator entries speak text with the speech model on the device. For the network entries, each program run gets its own request handles. The first request asks for permission per method and destination origin for the rest of that run. Denial blocks further requests. Stopping releases the handles and permissions. The reference interpreter and Node host stay offline.

  ## Narrate {#ref-narrate}

  {{signatures Narrate}}

  Queues a line for the speech model and returns at once. Lines are heard in the order they were queued. The model runs where the program runs, so the text is not sent to a speech service.

  #### Parameters
  - *text* — 1 to 2,000 characters, counted as [[Len]] counts them.
  - *voice* — a voice name such as `"Nele"` in any case, or a language code such as `"de"` for the first voice of that language. `""` picks the first voice of the list.
  - *language* — the text rules: `"en"`, `"fr"`, `"de"`, `"es"` or `"pt"`. `""` uses the language of the voice.

  #### Returns
  None.

  #### Errors
  - [[rt5]] for an empty or too long text, or another language code.
  - [[rt95]] when the speech model is not available.
  - [[rt96]] when no voice fits *voice*.
  - [[rt7]] when 16 lines are waiting.

  #### Remarks
  - The page may still be loading the model when the program starts. A line from that time waits. If the model or the voice then turns out to be missing, the line is dropped without an error, and later calls raise the error. Call [[NarratorWait]] first to get the error for the first line too.
  - [[Speak]] uses the browser's own voices instead. [[StopNarrating]] stops the narration.

  #### Example
  ```basic no-run
  If NarratorWait() Then
      Narrate "Willkommen an Bord.", "Nele"
  Else
      Print "Willkommen an Bord."
  End If
  ```

  #### See also
  [[Narrating]] · [[NarrationLevel]] · [[SpeechSound]] · [[NarratorVoices]] · [[sound]]

  ## Narrating {#ref-narrating}

  {{signatures Narrating}}

  True while a line from [[Narrate]] is waiting or being heard.

  #### Parameters
  None.

  #### Returns
  A `Boolean`. Without the speech model it is False.

  #### Errors
  None.

  #### Example
  ```basic no-run
  Narrate "The gate opens."
  Do While Narrating()
      Flip
  Loop
  Print "The gate is open."
  ```

  #### See also
  [[Narrate]] · [[NarrationLevel]] · [[StopNarrating]]

  ## NarrationLevel {#ref-narrationlevel}

  {{signatures NarrationLevel}}

  The loudness of the narration that is heard now, from 0 to 1. A mouth, a light or a meter can follow it.

  #### Parameters
  None.

  #### Returns
  A `Double` from 0 to 1. It is 0 between lines and without the speech model.

  #### Errors
  None.

  #### Remarks
  The value follows what comes out of the speakers, not what is being made, so a picture that uses it stays in time with the voice.

  #### Example
  ```basic no-run
  ' A mouth that opens with the voice
  Screen 320, 240
  Narrate "Hello, traveller."
  Do While Narrating()
      Cls RGB(20, 20, 40)
      Ellipse 160, 120, 40, 4 + 30 * NarrationLevel(), RGB(200, 60, 60)
      Flip
  Loop
  ```

  #### See also
  [[Narrating]] · [[Narrate]] · [[SoundLevel]]

  ## NarratorLanguage {#ref-narratorlanguage}

  {{signatures NarratorLanguage}}

  Returns the language code of the voice at *index*: `"en"`, `"fr"`, `"de"`, `"es"` or `"pt"`.

  #### Parameters
  - *index* — position in the voice list, starting at 0.

  #### Returns
  A `String`, empty when there is no voice at *index*.

  #### Errors
  None.

  #### Example
  ```basic
  ' Without the speech model there is no voice 0
  Print "[" & NarratorLanguage(0) & "]"
  ```
  ```output
  []
  ```

  #### See also
  [[NarratorVoice]] · [[NarratorVoices]] · [[Narrate]]

  ## NarratorProgress {#ref-narratorprogress}

  {{signatures NarratorProgress}}

  How far the speech model and its voices have loaded, from 0 to 1.

  #### Parameters
  None.

  #### Returns
  A `Double` from 0 to 1. It is 0 without the speech model.

  #### Errors
  None.

  #### Example
  ```basic
  ' Without the speech model the progress stays 0
  Print "Speech model: " & Int(NarratorProgress() * 100) & " %"
  ```
  ```output
  Speech model: 0 %
  ```

  #### See also
  [[NarratorReady]] · [[NarratorWait]]

  ## NarratorReady {#ref-narratorready}

  {{signatures NarratorReady}}

  True when the speech model and its voices are loaded. Unlike [[NarratorWait]] it does not wait.

  #### Parameters
  None.

  #### Returns
  A `Boolean`. Without the speech model it is False.

  #### Errors
  None.

  #### Example
  ```basic
  ' Without the speech model the narrator is never ready
  Print NarratorReady()
  ```
  ```output
  False
  ```

  #### See also
  [[NarratorWait]] · [[NarratorProgress]]

  ## NarratorVoice {#ref-narratorvoice}

  {{signatures NarratorVoice}}

  Returns the name of the voice at *index*. The name can be passed as the *voice* argument of [[Narrate]] and [[SpeechSound]].

  #### Parameters
  - *index* — position in the voice list, starting at 0.

  #### Returns
  A `String`, empty when there is no voice at *index*.

  #### Errors
  None.

  #### Example
  ```basic
  ' Without the speech model there is no voice 0
  Print "[" & NarratorVoice(0) & "]"
  ```
  ```output
  []
  ```

  #### See also
  [[NarratorVoices]] · [[NarratorLanguage]] · [[Narrate]]

  ## NarratorVoices {#ref-narratorvoices}

  {{signatures NarratorVoices}}

  Returns the number of voices this run can use. The voices are numbered from 0, in the order of the catalogue.

  #### Parameters
  None.

  #### Returns
  An `Integer`. It is 0 until the voices are loaded, and without the speech model.

  #### Errors
  None.

  #### Example
  ```basic
  ' Lists the voices; the handbook runs without the speech model
  Dim n As Integer = NarratorVoices()
  Dim i As Integer
  For i = 0 To n - 1
      Print NarratorVoice(i) & " (" & NarratorLanguage(i) & ")"
  Next
  Print n & " voices"
  ```
  ```output
  0 voices
  ```

  #### See also
  [[NarratorVoice]] · [[NarratorLanguage]] · [[NarratorWait]]

  ## NarratorWait {#ref-narratorwait}

  {{signatures NarratorWait}}

  Waits until the speech model and its voices are loaded. It returns True when narration can start and False when the speech model is not available. Without the model it returns False at once.

  #### Parameters
  None.

  #### Returns
  A `Boolean`: True when the speech model is ready.

  #### Errors
  None. After False, [[Narrate]] and [[SpeechSound]] raise [[rt95]].

  #### Remarks
  [[NarratorReady]] checks without waiting, and [[NarratorProgress]] reports how far the loading has come.

  #### Example
  ```basic
  ' Without the speech model the text is printed instead
  If NarratorWait() Then
      Narrate "Welcome aboard."
  Else
      Print "Welcome aboard."
  End If
  ```
  ```output
  Welcome aboard.
  ```

  #### See also
  [[Narrate]] · [[NarratorReady]] · [[rt95]]

  ## NetClose {#ref-netclose}
  ~~~~

- [ ] **Step 4: Insert `SpeechSound` in `documentation/wasbas-manual/en/ref/s.md` (before `:2478`).** Old:

  ~~~~markdown
  ## SpeechVoice {#ref-speechvoice}
  ~~~~

  New:

  ~~~~markdown
  ## SpeechSound {#ref-speechsound}

  {{signatures SpeechSound}}

  Makes the whole text into a new sound with the speech model and returns its handle. The program waits until the sound is ready. The handle works like one from [[LoadSound]] with [[PlaySound]], [[LoopSound]], [[EmitSound]], [[SoundDuration]], [[SoundPlaying]] and [[Transcribe]].

  #### Parameters
  - *text* — 1 to 2,000 characters, counted as [[Len]] counts them.
  - *voice* — a voice name, a language code or `""`, as for [[Narrate]].
  - *language* — `"en"`, `"fr"`, `"de"`, `"es"`, `"pt"` or `""`, as for [[Narrate]].

  #### Returns
  An `Integer`: the handle of the new sound.

  #### Errors
  - [[rt5]] for an empty or too long text, another language code, or more than 120 seconds of audio.
  - [[rt95]] when the speech model is not available.
  - [[rt96]] when no voice fits *voice*.

  #### Remarks
  - The request runs after the line that is heard now and before the lines that [[Narrate]] queued.
  - The same text, voice and language give the same sound each time.

  #### Example
  ```basic no-run
  ' A door that announces itself
  Dim door As Integer = SpeechSound("Door open.", "Anton")
  PlaySound door
  ```

  #### See also
  [[Narrate]] · [[PlaySound]] · [[NarratorWait]] · [[sound]]

  ## SpeechVoice {#ref-speechvoice}
  ~~~~

- [ ] **Step 5: Insert `StopNarrating` in `s.md` (before `## StopSound`, `:3592`).** Old:

  ~~~~markdown
  ## StopSound {#ref-stopsound}
  ~~~~

  New:

  ~~~~markdown
  ## StopNarrating {#ref-stopnarrating}

  {{signatures StopNarrating}}

  Stops the line that is heard now and clears the queue of [[Narrate]]. Without the speech model it does nothing.

  #### Parameters
  None.

  #### Returns
  None.

  #### Errors
  None.

  #### Example
  ```basic
  ' Afterwards nothing is heard
  StopNarrating
  Print Narrating()
  ```
  ```output
  False
  ```

  #### See also
  [[Narrate]] · [[Narrating]] · [[StopSpeech]]

  ## StopSound {#ref-stopsound}
  ~~~~

- [ ] **Step 6: Insert rt95 and rt96 in `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (before
  `:840`).** Old:

  ~~~~markdown
  ## 1000 · Unhandled exception {#rt-1000}
  ~~~~

  New:

  ~~~~markdown
  ## 95 · Speech model not available {#rt-95}

  {{runtime 95}}

  #### Cause
  [[Narrate]] or [[SpeechSound]] was called, and the speech model cannot run. The model may be missing where the program runs, its loading may have failed, the browser may lack WebAssembly SIMD, the engine may have stopped after repeated failures, or the run may have used up its speech time. The handbook runs its examples without the speech model.

  ```basic runtime-error=95 title="A line without the speech model"
  Print "before"
  Narrate "Welcome aboard."
  Print "not printed"
  ```
  ```output
  before
  ```

  #### Fix
  Call [[NarratorWait]] before the first line, and show the text instead when it returns False. A `Try` block around the call catches the error as well.

  ## 96 · Speech voice not available {#rt-96}

  {{runtime 96}}

  #### Cause
  The *voice* argument of [[Narrate]] or [[SpeechSound]] fits no voice of the run's list. It is neither the name of a voice nor the language code of one. [[NarratorVoices]] gives the length of the list.

  ```basic no-run title="A voice that is not in the list"
  If NarratorWait() Then
      Narrate "Hello.", "Nobody"
  End If
  ```

  #### Fix
  Use a name that [[NarratorVoice]] returns, a language code such as `"de"`, or `""` for the first voice.

  ## 1000 · Unhandled exception {#rt-1000}
  ~~~~

- [ ] **Step 7: Full handbook build including the PDF (generated files).**
  - Run `npm run build:wasbas-manual`. It needs Chrome and can take several minutes: give the call a timeout of at
    least 30 minutes, or start it in the background and wait for that process id.
  - Expected: exit 0 and no `wasbas-manual: <file>:<line>:` problem lines.
  - If it reports `pages is outside 1 to 1500` (before this task: 1482 pages, `ui/wasbas-manual/build.json`), stop
    and report. Do not raise `MAX_PAGES` (`scripts/wasbas-manual/pdf.mjs:19`).
  - If Chrome cannot start, stop and report.

- [ ] **Step 8: List the generated files.** Run:

  ```bash
  git status --porcelain --untracked-files=all -- ui/wasbas-manual documentation/wasbas-manual internal/wasbas/manual
  ```

  Expected:
  - The three Markdown files and `manualdata.go`.
  - Under `ui/wasbas-manual/`: at least `build.json`, `index.json`, `search.json`, `toc.json`, `examples.json`,
    `chapters/reference-n.html`, `chapters/reference-s.html`, `chapters/runtime-errors.html` and
    `wasbas-handbook.pdf`.
  - Every `ui/wasbas-manual/` path listed goes into the commit, which now consists of all files listed.

- [ ] **Step 9: Prove it.** Run:

  ```bash
  node scripts/wasbas-manual/build.mjs --check
  go test ./internal/wasbas/manual/... -run '(?i)(TestCoverage|TestFresh|TestExamples|TestRuntimeErrors)' -count=1
  npm run test:wasbas-manual
  ```

  Expected: the check exits 0; `ok` for `internal/wasbas/manual` and `internal/wasbas/manual/manualdata`; the Node tests
  pass.

- [ ] **Step 10: Commit.** Run detect-changes, then commit the four source files and every `ui/wasbas-manual/` file
  from Step 8, one path each. The list below shows the expected set; add any further `ui/wasbas-manual/` path that
  Step 8 listed.

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "docs(wasbas): handbook entries for the narrator and errors 95 and 96" -- internal/wasbas/manual/manualdata/manualdata.go documentation/wasbas-manual/en/ref/n.md documentation/wasbas-manual/en/ref/s.md documentation/wasbas-manual/en/appendix/b-runtime-errors.md ui/wasbas-manual/build.json ui/wasbas-manual/index.json ui/wasbas-manual/search.json ui/wasbas-manual/toc.json ui/wasbas-manual/examples.json ui/wasbas-manual/chapters/reference-n.html ui/wasbas-manual/chapters/reference-s.html ui/wasbas-manual/chapters/runtime-errors.html ui/wasbas-manual/wasbas-handbook.pdf
  ```

### Checkpoint B3

Run:

```bash
go test ./internal/wasbas/builtins/... ./internal/wasbas/lower/... ./internal/wasbas/sema/... ./internal/wasbas/diag/... ./internal/wasbas/prelude/... ./internal/wasbas/reference/... ./internal/wasbas/manual/... -count=1
go test ./ui -run '(?i)TestWasBasTranslations' -count=1
node scripts/wasbas-manual/build.mjs --check
```

Expected: an `ok` line for every package, including `manual` and `manual/manualdata`; `ok  	aurago/ui`; the check
exits 0.

## B4 — Conformance (after B3)

### Task 9: `speech_unavailable`

**Files:** `internal/wasbas/conformance/conformance.go`,
`internal/wasbas/testdata/conformance/speech_unavailable.bas` (new), `speech_unavailable.out` (new)

- [ ] **Step 1: Check the files.** Run:

  ```bash
  git status --short -- internal/wasbas/conformance/conformance.go
  test ! -e internal/wasbas/testdata/conformance/speech_unavailable.bas && echo free
  ```

  Expected: nothing, then `free`.

- [ ] **Step 2: Add the prefix (`conformance.go:20`, end of `Prefixes`).** Every case name needs a listed prefix
  (`conformance.go:192`). Data edit, no impact run. Old:

  ```go
  "media_", "ai_"}
  ```

  New:

  ```go
  "media_", "ai_", "speech_"}
  ```

- [ ] **Step 3: Create `internal/wasbas/testdata/conformance/speech_unavailable.bas`.**

  ```basic
  ' speech_unavailable: wb_tts without a speech model gives the defaults, error 5 for bad arguments and a caught 95.
  Print NarratorWait() & " " & NarratorReady() & " " & NarratorProgress()
  Print NarratorVoices() & " [" & NarratorVoice(0) & "] [" & NarratorLanguage(0) & "]"
  Print Narrating() & " " & NarrationLevel()
  StopNarrating
  Try
      Narrate ""
      Print "no error"
  Catch e As RuntimeError
      Print "empty " & e.Number
  End Try
  Try
      Narrate "Hello.", "", "xx"
      Print "no error"
  Catch e As RuntimeError
      Print "language " & e.Number
  End Try
  Try
      Narrate "Willkommen an Bord.", "Nele"
      Print "no error"
  Catch e As RuntimeError
      Print "narrate " & e.Number
  End Try
  Try
      Dim door As Integer = SpeechSound("Door open.", "Anton")
      Print "no error " & door
  Catch e As RuntimeError
      Print "sound " & e.Number
  End Try
  Try
      Dim blank As Integer = SpeechSound("", "", "de")
      Print "no error " & blank
  Catch e As RuntimeError
      Print "sound empty " & e.Number
  End Try
  Print Narrating() & " " & NarratorReady()
  ```

- [ ] **Step 4: Create `internal/wasbas/testdata/conformance/speech_unavailable.out`.** It ends with a newline.

  ```text
  False False 0
  0 [] []
  False 0
  empty 5
  language 5
  narrate 95
  sound 95
  sound empty 5
  False False
  ```

- [ ] **Step 5: Prove it in Go.** Run `go test ./internal/wasbas/conformance/... -count=1`. Expected:
  `ok  	aurago/internal/wasbas/conformance`. This includes `TestConformance/cases/speech_unavailable` at L0, L1, L2 chaos
  1–3 and L2 release, the three builds, `TestCorpusLint` and `TestCorpusCounts`.

- [ ] **Step 6: Prove it in Node.** Run `npm run test:wasbas`. Expected: exit 0 with no failures. The case runs through
  `tts.js` with engine none in every profile and matches the `.out` file.

- [ ] **Step 7: Commit.** Run detect-changes, then:

  ```bash
  bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "test(wasbas): conformance case for speech without a model" -- internal/wasbas/conformance/conformance.go internal/wasbas/testdata/conformance/speech_unavailable.bas internal/wasbas/testdata/conformance/speech_unavailable.out
  ```

### Checkpoint B4

Run:

```bash
go test ./internal/wasbas/conformance/... ./internal/wasbas/host/... ./internal/wasbas/builtins/... ./internal/wasbas/manual/... -count=1
npm run test:wasbas
```

Expected: an `ok` line for every package; `npm run test:wasbas` exits 0.

## Plan notes for the coordinator

- **Decide in advance.** Before B1 and B3 start, decide what an expected HIGH or CRITICAL impact result means. Likely
  HIGH: `hostCall` (Task 3), `defineImport` (Task 2), `builtinCall` (Task 6) and `RuntimeMessage` (Task 7). Each edit
  is one guarded branch, term or case. Under the rules, HIGH stops the task.
- **Changed decisions:**
  - A9: `speech_` is not a conformance prefix yet, so Task 9 adds it (`conformance.go:20`, checked at `:192`).
  - A5: `Run` stays unedited. Unlike `opts.AI`, `Speech` is closed by its creator. This avoids a second
    high-fan-in edit; stage 4 may move `Close` into `Run` if it prefers.
  - A6: `tts.js` chains `parDispose` through the earlier property descriptor and forwards later assignments to it.
    Copying `ai.js:483-496` would lose ai.js's dispose when both files install before par.js.
  - A4: the `interp.go:92` messages and the `core.js` table land in B1. No test pairs them with diag; diag, prelude and
    the locales land together in Task 7 because `TestWasBasTranslations` and `TestRuntimeMessages` pair them.
  - A8: the `n.md` title becomes "Narrate to Nothing", and the intro now names both groups of entries.
  - A6: `node-host.mjs` and `par.js` need no change. Node loads `tts.js` through `ON_DEMAND`, and
    `par.js:337-345` stubs `wb_tts` with error 73 in thread workers.
- **Engine seam for P2b:** read the header of `tts.js`.
  - Members: `state`, `progress`, `voices`, `busy`, `queued`, `level`, `enqueue`, `synthesize`, `whenSettled`, `stop`,
    `dispose`.
  - P2b changes only `chooseEngine` and adds the worker engine over `tts-worker.js`.
  - P2b adds `'tts'` to the awaiter kinds at `runner.js:475`, with no line growth.
  - To detect usage, read `host.wasmModule` or `R.importModules`. `runner.js:690` compiles a module only for
    `wb_par` and `wb_ai`.
  - No `wb:tts-*` messages exist yet.
- **Generated files:**
  - The four IR goldens: `go test ./internal/wasbas/lower/... -run '(?i)TestIRGoldens' -update`.
  - `ui/wasbas-manual/**`: full `npm run build:wasbas-manual`, needs Chrome, with `--check` to verify. The page guard is
    1500 (`pdf.mjs:19`) and the handbook was 1482 pages, so later chapters must budget pages or raise the guard
    deliberately.
- **Stage 3 and 4:**
  - The F1 topic id `speech` is taken (`reference/topics_lang.go:404`, Transcribe), so a narrator topic needs another
    id, such as `narration`.
  - `ttsCall` gets the present-provider branch, plus `Options.SpeechBudget` and the 150 s limit that raises 95.
  - `wasbas_generate.go:188` and `codegen` `modules()` stay unchanged, as the spec says.
- **No P1-owned file is edited.** Task 8 must not run while another session edits `documentation/wasbas-manual/`.
