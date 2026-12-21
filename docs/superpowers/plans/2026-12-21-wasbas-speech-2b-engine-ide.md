# WasBas speech P2b — engine in the browser and the IDE — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A WasBas program that imports `wb_tts` speaks in the IDE. The parent page fetches the Phonon model, the
installed voices and the engine from the AuraGo server and checks them. The runner runs `tts-worker.js` in two
pipelined Blob workers and streams the speech onto the sound bus. `NarrationLevel` follows what is heard, and
`SpeechSound` returns a normal sound handle.

**Architecture:** `tts.js` gets the worker engine behind the P2a seam, plus a playback part (lead rule, underrun
pause, levels). It stays one file, so `ON_DEMAND`, the exporter and the runner learn of no new file. `runner.js`
routes `wb:tts-*` messages to `host.ttsDev` and the awaiter kind `tts` to `host.awaiters.tts`, with no net line
growth. The new parent module `wasbas-speech.js` is imported on demand by `wasbas-run.js`, as `wasbas-llm.js` is. It
reads `GET /api/wasbas/speech` and the file route, verifies with `IDE.modelsUtil`, caches by SHA-256, and drives the
model line with the name `phonon`. `internal/phonon` gains `ModelFiles`, `ModelReady` and `ModelPath`, and
`internal/server/wasbas_speech.go` adds the two admin-only routes.

**Tech Stack:** Classic-script JavaScript (runtime and IDE), Web Audio, Web Workers, MessageChannel, CacheStorage, Go
`net/http`, Node 24 unit tests with fake workers, go-rod Chrome test.

---

## File structure

| File | Batch | New/edit | Role |
|---|---|---|---|
| `internal/phonon/wasm.go` | 1 | new | `ModelFiles`, `ModelReady`, `ModelPath` |
| `internal/server/wasbas_speech.go` | 1 | new | `GET /api/wasbas/speech`, `GET /api/wasbas/speech/file` |
| `internal/server/wasbas_handlers.go` | 1 | edit | register the speech routes |
| `internal/server/wasbas_speech_test.go` | 1 | new | name rule of the file route |
| `ui/js/wasbas/runtime/tts.js` | 2 | edit | worker engine, playback, voice rule |
| `ui/js/wasbas/runtime/runner.js` | 2 | edit | `wb:tts-*` routing, awaiter kind `tts`, compile for `wb_tts` |
| `scripts/wasbas/test-tts-unit.mjs` | 2 | new | worker protocol unit test |
| `scripts/test-wasbas.mjs` | 2 | edit | budget list and spawn of the new unit test |
| `ui/js/desktop/apps/wasbas/wasbas-speech.js` | 3 | new | parent speech source, `SPEECH-BEGIN/END` pins |
| `internal/wasbas/speech/mirror_test.go` | 3 | edit | JS pin block as a mirror source |
| `ui/js/desktop/apps/wasbas/wasbas-models.js` | 3 | edit | model line accepts `phonon`; export `readBounded` |
| `ui/js/desktop/apps/wasbas/wasbas-run.js` | 3 | edit | `wb:tts-status` check, lazy import, stop |
| `internal/server/wasbas_speech_browser_test.go` | 4 | new | opt-in Chrome test |

Batches 1, 2 and 3 share no file and could run in parallel. Batch 4 needs all three. One implementer runs them in
the order 1, 2, 3, 4.

Generated files: none. No file of this plan is a source of a bundle or of a generated manifest (Task 0 Step 3
proves it), and the vendor files and `manifest.json` stay unchanged.

## Rules for every task

- Every command runs from the repository root, as `cd /c/Users/Andi/Documents/repo/AuraGo && <command>`, in Git Bash.
- **Shared files.** Before a step edits an existing tracked file, run `git status --short -- <file>`. It must print
  nothing, because stages 1 and 2a are committed (`1249decd5`, `dc7829988`). Stage 4a batch 1 is editing
  `internal/wasbas/host/media.go`, `media_devices.go`, `internal/wasbas/interp/studio.go`, `tts.go`, `interp.go` and
  `interp/tts_test.go` right now. P2b touches none of them. Any output is a stop: report the file and its status.
- **GitNexus.** Before a task edits an existing function, run
  `node .gitnexus/run.cjs impact "<symbol>" --direction upstream --repo .` and report the risk. If the CLI lists
  several candidates, pick the one in the file the task edits.
  - HIGH or CRITICAL on a symbol that the plan notes list as an expected dispatcher: report it and continue.
  - HIGH or CRITICAL on any other symbol: stop the task.
  - UNKNOWN: confirm it with the scoped text search given in the step.
- **Model files** never enter the repository, a commit or `testdata`. The browser test copies them into `t.TempDir()`.
- **Commits.** One commit per batch, made at the batch checkpoint through `p2b-commit.sh` (Task 0). That script waits
  until `.git/index.lock` has been absent for six seconds, then runs
  `bash /c/disposable/wasbas/phonon-coord/commit-paths.sh -m "<subject>" -- <files>`. On a lock error it waits 10 s
  and retries, up to six times, and it never deletes the lock. If it ends with `the lock stayed`, report that.
  - Nothing is pushed, and nothing is ever staged in the shared index.
  - Before every commit, run `node .gitnexus/run.cjs detect-changes --scope all --repo .`. A result with
    `partial: true` or `truncated: true` is not clean: run it again.
- **Processes.** Stop only the processes you started, by PID. Long scripts go into files, not heredocs.
- **Tests stay lean.** Run only the commands the steps name.

---

## Task 0: Preflight

- [ ] **Step 1: Write the commit helper (outside the repository).** Create
  `C:/disposable/wasbas/phonon-coord/p2b-commit.sh` with the Write tool:

```bash
#!/usr/bin/env bash
# p2b-commit.sh -m "<subject>" -- <file>...: waits until .git/index.lock has been absent for 6 s, then runs
# commit-paths.sh with the same arguments. On a lock error it waits 10 s and retries, at most six times. It never
# deletes the lock.
set -u
cd /c/Users/Andi/Documents/repo/AuraGo || exit 1
for try in 1 2 3 4 5 6 7; do
  quiet=0
  while [ "$quiet" -lt 6 ]; do
    if [ -e .git/index.lock ]; then quiet=0; else quiet=$((quiet + 1)); fi
    sleep 1
  done
  out="$(bash /c/disposable/wasbas/phonon-coord/commit-paths.sh "$@" 2>&1)"
  rc=$?
  printf '%s\n' "$out"
  [ "$rc" -eq 0 ] && exit 0
  case "$out" in
    *index.lock*|*"HEAD moved"*|*"ref moved"*) ;;
    *) exit "$rc" ;;
  esac
  [ "$try" -eq 7 ] && break
  sleep 10
done
echo "p2b-commit: the lock stayed; report this" >&2
exit 1
```

- [ ] **Step 2: Check the base.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && git log --oneline -1 dc7829988 && test -f ui/js/wasbas/runtime/tts.js && test -f ui/js/vendor/wasbas/wasbas-speech.wasm && echo base-ok`.
  Expected: the commit line, then `base-ok`.

- [ ] **Step 3: Prove that no bundle is involved.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && grep -nE "wasbas|tts" scripts/build-ui-bundles.js; echo "exit=$?"`.
  Expected: `exit=1` and no match. The runtime files load as single scripts (`internal/server/wasbas_runner.go:35-48`
  and the on-demand loader). `wasbas-run.js` and `wasbas-models.js` load as plain tags from
  `ui/js/desktop/core/module-loader.js:33`. `wasbas-speech.js` is imported on demand. Any match: stop and report it.

- [ ] **Step 4: Check that the new files are absent.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && for f in internal/phonon/wasm.go internal/server/wasbas_speech.go internal/server/wasbas_speech_test.go scripts/wasbas/test-tts-unit.mjs ui/js/desktop/apps/wasbas/wasbas-speech.js internal/server/wasbas_speech_browser_test.go; do test -e "$f" && echo "EXISTS $f"; done; echo checked`.
  Expected: only `checked`.

---

## Batch 1 — server

### Task 1: Model files of the speech module (`internal/phonon/wasm.go`)

- [ ] **Step 1: Create `internal/phonon/wasm.go`.** It is a new file, so no impact run is needed. `verifyFile`
  (`files.go:44`) and `manifest.ModelFiles` (`catalog.go:34`) are reused unchanged.

```go
package phonon

import (
	"errors"
	"os"
	"path/filepath"
)

// wasmModelNames are the model files the WasBas speech module loads (spec 4.8), in the order of wb:tts-model:
// weights, tokenizer, config. default-voice.safetensors and the native runtime are not among them.
var wasmModelNames = []string{"model.q8.gguf", "tokenizer.json", "config.json"}

// ModelFiles returns the pins of the model files the WasBas speech module needs, in the order of wasmModelNames.
func ModelFiles() []File {
	out := make([]File, 0, len(wasmModelNames))
	for _, name := range wasmModelNames {
		for _, file := range manifest.ModelFiles {
			if file.Name == name {
				out = append(out, file)
			}
		}
	}
	return out
}

// ModelReady checks the model files of the WasBas speech module below root by size and SHA-256. Unlike Ready it
// does not need the native runtime binary.
func ModelReady(root string) error {
	if root == "" {
		return errors.New("Phonon resources are not installed")
	}
	for _, file := range ModelFiles() {
		if err := verifyFile(filepath.Join(root, "model", file.Name), file); err != nil {
			return err
		}
	}
	return nil
}

// ModelPath returns the path and pin of one model file of the WasBas speech module. Only the names of ModelFiles
// are accepted, never a path, and the file must be a regular file of the pinned size. The SHA-256 is checked by
// ModelReady and by the page, which refuses every file whose hash differs from the pin.
func ModelPath(root, name string) (string, File, error) {
	for _, file := range ModelFiles() {
		if root == "" || file.Name != name {
			continue
		}
		path := filepath.Join(root, "model", file.Name)
		info, err := os.Lstat(path)
		if err != nil || !info.Mode().IsRegular() || info.Size() != file.Size {
			return "", File{}, errors.New("Phonon model file is missing")
		}
		return path, file, nil
	}
	return "", File{}, errors.New("unknown Phonon model file")
}
```

- [ ] **Step 2: Format and build.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -w internal/phonon/wasm.go && gofmt -l internal/phonon && go build ./internal/phonon`.
  Expected: no output.

### Task 2: Speech routes (`internal/server/wasbas_speech.go`)

- [ ] **Step 1: Run impact.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "registerWasBasRoutes" --direction upstream --repo .`
  and report the risk. `registerWasBasRoutes` is an expected dispatcher. On UNKNOWN, confirm the callers with
  Grep, pattern `registerWasBasRoutes\(`, path `internal/server`.

- [ ] **Step 2: Check the shared file.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/server/wasbas_handlers.go`. Expected: no
  output.

- [ ] **Step 3: Create `internal/server/wasbas_speech.go`.** The helpers are copied from
  `wasbas_models.go:46-53` (method check, `requireDesktopOperation`) and `wasbas_models.go:133-137` (file headers).

```go
package server

import (
	"net/http"
	"os"
	"path/filepath"

	"aurago/internal/phonon"
)

// wasbasSpeechVoice is one installed Phonon voice as GET /api/wasbas/speech lists it.
type wasbasSpeechVoice struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Language string `json:"language"`
	Gender   string `json:"gender"`
	Size     int64  `json:"size"`
	SHA256   string `json:"sha256"`
	Bundled  bool   `json:"bundled"`
}

// registerWasBasSpeech adds the routes the IDE's speech source reads (spec 4.8). Both are admin-only, as
// /api/wasbas/models is. The request never names a path: model files come from the manifest, voices from the
// catalogue through phonon.VoicePath.
func registerWasBasSpeech(mux *http.ServeMux, s *Server) {
	mux.Handle("/api/wasbas/speech", requireAdmin(s, handleWasBasSpeech(s)))
	mux.Handle("/api/wasbas/speech/file", requireAdmin(s, handleWasBasSpeechFile(s)))
}

// wasbasSpeechGet admits a GET with desktop read permission and answers every other request.
func wasbasSpeechGet(s *Server, w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeWasBasError(w, http.StatusMethodNotAllowed, "method_not_allowed", "")
		return false
	}
	return requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead)
}

func wasbasSpeechDataDir(s *Server) string {
	if cfg := s.ConfigSnapshot(); cfg != nil {
		return cfg.Directories.DataDir
	}
	return ""
}

// handleWasBasSpeech serves GET /api/wasbas/speech: state "ready" when the three model files of the speech module
// are verified (else "missing"), their pins, and the installed voices in catalogue order.
func handleWasBasSpeech(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasSpeechGet(s, w, r) {
			return
		}
		root := phonon.Root()
		state := "ready"
		if phonon.ModelReady(root) != nil {
			state = "missing"
		}
		voices := []wasbasSpeechVoice{}
		for _, v := range phonon.Voices(root, wasbasSpeechDataDir(s)) {
			if v.Installed {
				voices = append(voices, wasbasSpeechVoice{ID: v.ID, Name: v.Name, Language: v.Language, Gender: v.Gender, Size: v.Size, SHA256: v.SHA256, Bundled: v.Bundled})
			}
		}
		writeWasBasJSON(w, http.StatusOK, map[string]any{"state": state, "files": phonon.ModelFiles(), "voices": voices})
	}
}

// handleWasBasSpeechFile serves GET /api/wasbas/speech/file?name=<model file> or ?voice=<catalogue id>. Exactly one
// of the two must be given. Anything else, an unknown name and a missing file give 404.
func handleWasBasSpeechFile(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasSpeechGet(s, w, r) {
			return
		}
		q := r.URL.Query()
		root := phonon.Root()
		path, sha := "", ""
		if q.Has("name") && !q.Has("voice") {
			if p, file, err := phonon.ModelPath(root, q.Get("name")); err == nil {
				path, sha = p, file.SHA256
			}
		} else if q.Has("voice") && !q.Has("name") {
			if v, ok := phonon.Lookup(q.Get("voice")); ok {
				if p, err := phonon.VoicePath(root, wasbasSpeechDataDir(s), v.ID); err == nil {
					path, sha = p, v.SHA256
				}
			}
		}
		if path == "" {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		f, err := os.Open(path)
		if err != nil {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		h := w.Header()
		h.Set("Content-Type", "application/octet-stream")
		h.Set("ETag", `"`+sha+`"`)
		h.Set("Cache-Control", "private, no-cache")
		http.ServeContent(w, r, filepath.Base(path), st.ModTime(), f)
	}
}
```

- [ ] **Step 4: Register the routes.** Edit `internal/server/wasbas_handlers.go` (lines 86-88).

Old:
```go
	registerWasBasHost(mux, s)
	registerWasBasModels(mux, s)
}
```
New:
```go
	registerWasBasHost(mux, s)
	registerWasBasModels(mux, s)
	registerWasBasSpeech(mux, s)
}
```

- [ ] **Step 5: Create `internal/server/wasbas_speech_test.go`.** It uses `newWasBasTestServer` and `serveWasBas`
  (`wasbas_handlers_test.go:23,33`) and `wantWasBasStatus` (`wasbas_models_test.go:69`).

```go
package server

import (
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/phonon"
)

// TestWasBasSpeechFileNames checks the name rule of GET /api/wasbas/speech/file. A model file of the manifest is
// served from the Phonon folder. Every other name, a path trick and a catalogue voice that is not installed give 404.
func TestWasBasSpeechFileNames(t *testing.T) {
	t.Setenv("AURAGO_PHONON_DIR", t.TempDir())
	dir := filepath.Join(phonon.Root(), "model")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	var config phonon.File
	for _, f := range phonon.ModelFiles() {
		if f.Name == "config.json" {
			config = f
		}
	}
	if config.Size == 0 {
		t.Fatal("no config.json among phonon.ModelFiles")
	}
	// The route checks the name and the size; the page checks the SHA-256.
	if err := os.WriteFile(filepath.Join(dir, "config.json"), make([]byte, config.Size), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "default-voice.safetensors"), []byte("not served"), 0o644); err != nil {
		t.Fatal(err)
	}
	s := newWasBasTestServer(false)
	s.Cfg.Directories.DataDir = t.TempDir()
	rr := serveWasBas(s, http.MethodGet, "/api/wasbas/speech/file?name=config.json", "", nil)
	wantWasBasStatus(t, rr, 200)
	if rr.Body.Len() != int(config.Size) || rr.Header().Get("ETag") != `"`+config.SHA256+`"` || rr.Header().Get("Cache-Control") != "private, no-cache" {
		t.Errorf("config.json: %d bytes, ETag %q, Cache-Control %q", rr.Body.Len(), rr.Header().Get("ETag"), rr.Header().Get("Cache-Control"))
	}
	for _, query := range []string{
		"name=default-voice.safetensors",
		"name=model.q8.gguf",
		"name=CONFIG.JSON",
		"name=model%2Fconfig.json",
		"name=..%2Fmodel%2Fconfig.json",
		"name=" + url.QueryEscape(filepath.Join(dir, "config.json")),
		"voice=..%2Fmodel%2Fconfig.json",
		"voice=NbpkqMVS3CJeq2j8",
		"name=config.json&voice=NbpkqMVS3CJeq2j8",
		"",
	} {
		if rr := serveWasBas(s, http.MethodGet, "/api/wasbas/speech/file?"+query, "", nil); rr.Code != http.StatusNotFound {
			t.Errorf("%q = %d, want 404", query, rr.Code)
		}
	}
}
```

### Checkpoint 1

- [ ] **Step 1: Format check.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -w internal/server/wasbas_speech.go internal/server/wasbas_speech_test.go && gofmt -l internal/phonon internal/server/wasbas_speech.go internal/server/wasbas_speech_test.go internal/server/wasbas_handlers.go`.
  Expected: no output.
- [ ] **Step 2: Tests.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/phonon -count=1 && go test ./internal/server -run '(?i)(TestWasBasSpeechFileNames|TestWasBasModelsList)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'`.
  Expected: `ok  	aurago/internal/phonon`, `--- PASS: TestWasBasSpeechFileNames`, `--- PASS: TestWasBasModelsList` and
  `ok  	aurago/internal/server`.
- [ ] **Step 3: Change analysis.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .`
  and report it, including foreign dirty files.
- [ ] **Step 4: Commit.** Run
  `bash /c/disposable/wasbas/phonon-coord/p2b-commit.sh -m "feat(wasbas): serve the Phonon model and voices to the speech engine" -- internal/phonon/wasm.go internal/server/wasbas_speech.go internal/server/wasbas_handlers.go internal/server/wasbas_speech_test.go`.
  Expected: a `git log --stat` line that lists the four files.

---

## Batch 2 — runtime

### Task 3: Worker engine in `tts.js`

- [ ] **Step 1: Run impact.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "chooseEngine" --direction upstream --repo . && node .gitnexus/run.cjs impact "pickVoice" --direction upstream --repo .`.
  Both are expected to be LOW, with their only caller inside `tts.js`. HIGH or CRITICAL: stop. On UNKNOWN, confirm
  with Grep, pattern `chooseEngine|pickVoice`, path `ui/js/wasbas`. Only `tts.js` may match.
- [ ] **Step 2: Check the shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/wasbas/runtime/tts.js`.
  Expected: no output.
- [ ] **Step 3: Header.** Edit `ui/js/wasbas/runtime/tts.js` (lines 1-4).

Old:
```js
// The on-device narrator (WasBas speech P2a, rows wb_tts.*). This file checks the arguments, bounds the queue at
// 16 lines and maps the engine's state to the errors 5, 7, 95 and 96; an engine object does the rest. P2a ships
// only the engine "none" (no speech model), which is also the answer of every headless run. The rows are never
// traced, because they carry the program's text (core.js defineImport).
```
New:
```js
// The on-device narrator (WasBas speech, rows wb_tts.*). This file checks the arguments, bounds the queue at 16 lines
// and maps the engine's state to the errors 5, 7, 95 and 96; an engine object does the rest. The worker engine (P2b,
// spec 4.5 and 4.6) runs tts-worker.js in two Blob workers and plays the narration on the shared sound bus; the
// engine "none" (no speech model) answers every headless run. The rows are never traced, because they carry the
// program's text (core.js defineImport).
```

- [ ] **Step 4: Seam line.** Edit line 6.

Old:
```js
// Engine seam (P2b adds the worker engine over tts-worker.js; every member is required):
```
New:
```js
// Engine seam (every member is required):
```

- [ ] **Step 5: Constants.** Edit the `NO_VOICE` line (line 24).

Old:
```js
  const NO_VOICE = { name: '', language: '' };
```
New:
```js
  const NO_VOICE = { name: '', language: '' };
  const RATE = 24000; // samples per second of the module (tts-worker.js RATE)
  const FRAME = 1920; // samples per 80 ms frame (tts-worker.js FRAME)
  const LEVEL_STEP = 0.02; // seconds per level value (tts_levels)
  const RAMP = 0.005; // the fades of an underrun, a resume and StopNarrating
  const LEAD_MIN = 0.24; // lead rule (spec 4.6): max(0.24 s, D x (1/r - 1) + 0.16 s), at most the chunk
  const LEAD_PAD = 0.16;
  const START_DELAY = 0.02; // seconds from scheduling a (re)start to its first sample
  const MAX_ABORTS = 3; // as ai-worker.js: the third abort ends speech for the run
  const VOICES_MAX = 200;
  const VOICE_BYTES_MAX = 8 << 20;
  const ENGINE_BYTES_MAX = 16 << 20;
  const MODEL_BYTES_MAX = 128 << 20;
  const TEXT_BYTES_MAX = 4 << 20; // tokenizer.json and config.json
  const REASONS = ['missing', 'checksum', 'failed', 'unsupported'];
```

- [ ] **Step 6: Replace `chooseEngine` with the worker engine.** Edit lines 47-51.

Old:
```js
  // chooseEngine(host, opts) picks the engine of a run. P2a: always none. P2b: the worker engine when the page has a
  // parent (opts.device or host.device), Worker and Blob; none headless; a missing engine without WebAssembly SIMD.
  function chooseEngine() {
    return noneEngine();
  }
```
New:
```js
  function isBuffer(v, max) {
    return Object.prototype.toString.call(v) === '[object ArrayBuffer]' && v.byteLength >= 1 && v.byteLength <= max;
  }

  // usesSpeech is true when the run's compiled module imports wb_tts (runner.js compiles such modules).
  function usesSpeech(mod) {
    try {
      return !!mod && WebAssembly.Module.imports(mod).some((imp) => imp.module === 'wb_tts');
    } catch (err) {
      return false;
    }
  }

  // checkVoices returns [{name, language}] of a wb:tts-voices message, or null: 1 to 200 voices, each a name, a
  // language the engine speaks and its bytes.
  function checkVoices(msg) {
    const v = msg.voices;
    const f = msg.files;
    if (!Array.isArray(v) || !Array.isArray(f) || v.length < 1 || v.length > VOICES_MAX || v.length !== f.length) return null;
    const list = [];
    for (let i = 0; i < v.length; i++) {
      const e = v[i];
      if (!e || typeof e.name !== 'string' || !e.name || e.name.length > 64 || LANGUAGES.indexOf(e.language) < 1) return null;
      if (!isBuffer(f[i], VOICE_BYTES_MAX)) return null;
      list.push({ name: e.name, language: e.language });
    }
    return list;
  }

  // createPlayback plays the narration (spec 4.6). Each PCM batch becomes a 24 kHz AudioBufferSourceNode that starts
  // where the previous one ends, through one narration GainNode into the shared bus, so the master compressor and
  // SoundLevel apply. A chunk starts once its lead is buffered. When the scheduled audio runs dry, the gain has faded
  // out over 5 ms at the end of the last frame, and playback pauses until the lead is buffered again. The speed r is
  // measured here from the arrival of the batches: in pipeline mode the worker's speed field times only stage B's
  // decoding (tts-worker.js decodeMessage). Without an audio device nothing is heard and the level stays 0.
  function createPlayback(host, dev, changed) {
    let ctx = null;
    let gain = null;
    let sources = [];
    let pending = []; // [{pcm, levels}] waiting for the lead
    let pendingSec = 0;
    let envelope = []; // [{t0, t1, levels}] of the scheduled batches, in time order
    let endAt = 0; // context time where the scheduled audio ends
    let playing = false; // false before a start and after an underrun or a stop
    let chunkLeft = 0; // seconds of the current chunk's frame budget not yet scheduled
    let audio = 0; // seconds of audio received in this run
    let work = 0; // seconds of generation they took
    let mark = -1; // context time of the last speak or batch of the line in flight; -1 between lines

    function graph() {
      if (!ctx && dev) {
        const g = dev.graph();
        ctx = g.ctx;
        gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(g.bus);
        dev.session({ dispose: stopNow, finish() {} });
      }
      return ctx;
    }
    function lead(left) {
      const r = work > 0 ? audio / work : 1;
      return Math.min(left, Math.max(LEAD_MIN, left * (1 / r - 1) + LEAD_PAD));
    }
    // dry notes an underrun: the fade-out at the end of the scheduled audio has begun, so playback pauses.
    function dry(now) {
      if (playing && now >= endAt - RAMP) playing = false;
    }
    function forget(src) {
      const i = sources.indexOf(src);
      if (i >= 0) sources.splice(i, 1);
      try {
        src.disconnect();
      } catch (err) {
        // Already disconnected.
      }
      changed();
    }
    // flush schedules every pending batch, after the scheduled audio or, when playback starts or resumes, after a
    // 5 ms fade-in. The gain fades out over the last 5 ms; the next batch cancels that fade if it comes in time.
    function flush() {
      if (!pending.length || !graph()) return;
      const now = ctx.currentTime;
      const g = gain.gain;
      dry(now);
      if (playing) {
        g.cancelScheduledValues(endAt - RAMP);
      } else {
        endAt = Math.max(endAt, now + START_DELAY);
        g.cancelScheduledValues(endAt);
        g.setValueAtTime(0, endAt);
        g.linearRampToValueAtTime(1, endAt + RAMP);
        playing = true;
        host.snd.wake();
      }
      for (const b of pending) {
        const sec = b.pcm.length / RATE;
        const buffer = ctx.createBuffer(1, b.pcm.length, RATE);
        buffer.copyToChannel(b.pcm, 0);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(gain);
        src.onended = () => forget(src);
        src.start(endAt);
        sources.push(src);
        envelope.push({ t0: endAt, t1: endAt + sec, levels: b.levels });
        endAt += sec;
        chunkLeft = Math.max(0, chunkLeft - sec);
      }
      pending = [];
      pendingSec = 0;
      g.setValueAtTime(1, endAt - RAMP);
      g.linearRampToValueAtTime(0, endAt);
    }
    // stop is StopNarrating: a 5 ms fade from now, then every source ends.
    function stop() {
      pending = [];
      pendingSec = 0;
      envelope = [];
      chunkLeft = 0;
      mark = -1;
      if (ctx && sources.length) {
        const now = ctx.currentTime;
        const g = gain.gain;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + RAMP);
        for (const src of sources) {
          try {
            src.stop(now + RAMP);
          } catch (err) {
            // Not started or already stopped.
          }
        }
      }
      sources = [];
      playing = false;
      endAt = 0;
      changed();
    }
    // stopNow ends everything at once: the end of the run and the audio device's reset().
    function stopNow() {
      for (const src of sources) {
        try {
          src.stop();
          src.disconnect();
        } catch (err) {
          // Already stopped.
        }
      }
      sources = [];
      pending = [];
      pendingSec = 0;
      envelope = [];
      playing = false;
      endAt = 0;
      chunkLeft = 0;
      mark = -1;
      if (gain) {
        try {
          gain.disconnect();
        } catch (err) {
          // Already disconnected.
        }
      }
      gain = null;
      ctx = null;
    }
    return {
      // begin marks the start of a line's generation (its speak message).
      begin() {
        mark = graph() ? ctx.currentTime : -1;
      },
      // chunk starts a chunk with its frame budget; what is left of the previous chunk plays now.
      chunk(budget) {
        flush();
        chunkLeft = (budget * FRAME) / RATE;
      },
      push(pcm, levels) {
        if (!pcm.length || !graph()) return;
        const now = ctx.currentTime;
        const sec = pcm.length / RATE;
        if (mark >= 0) {
          work += Math.max(0, now - mark);
          audio += sec;
          mark = now;
        }
        pending.push({ pcm, levels });
        pendingSec += sec;
        dry(now);
        if (playing || pendingSec >= lead(Math.max(chunkLeft, pendingSec)) - 1e-9) flush();
      },
      // end plays what is buffered at the end of a line.
      end() {
        flush();
        chunkLeft = 0;
        mark = -1;
      },
      // sound registers a finished SpeechSound: a 24 kHz buffer (none without a device) and the 16 kHz samples.
      sound(pcm, pcm16) {
        let buffer = null;
        if (pcm.length && graph()) {
          buffer = ctx.createBuffer(1, pcm.length, RATE);
          buffer.copyToChannel(pcm, 0);
        }
        return host.snd.addSound(buffer, pcm16);
      },
      // level is the envelope at the time that is heard now, linearly interpolated; 0 while paused or idle.
      level() {
        if (!ctx) return 0;
        const t = ctx.currentTime - (Number(ctx.outputLatency) || 0);
        while (envelope.length && envelope[0].t1 <= t) envelope.shift();
        const e = envelope[0];
        if (!e || t < e.t0 || !e.levels.length) return 0;
        const x = (t - e.t0) / LEVEL_STEP;
        const i = Math.min(Math.floor(x), e.levels.length - 1);
        const a = e.levels[i];
        const b = i + 1 < e.levels.length ? e.levels[i + 1] : a;
        return Math.max(0, Math.min(1, a + (b - a) * (x - i)));
      },
      busy() {
        return pendingSec > 0 || (!!ctx && sources.length > 0 && endAt > ctx.currentTime);
      },
      stop,
      stopNow,
    };
  }

  // workerEngine runs tts-worker.js in two Blob workers (pipeline mode, spec 4.2 and 4.5). Worker A (part 0) plans
  // and makes latents and sends them through a MessageChannel port to worker B (part 1). B decodes and posts
  // everything a line returns. The parent sends the voices, the engine and the model (wb:tts-*). This engine keeps
  // them for restarts, keeps the queue and sends one request at a time, SpeechSound requests before waiting lines.
  // A trap restarts both workers and retries the request once; the third abort ends speech for the run (95).
  function workerEngine(host, opts, send, script) {
    let state = 'loading';
    let reason = '';
    let loaded = 0;
    let total = 0;
    let voiceList = null; // [{name, language}] in catalogue order
    let voiceFiles = null; // [ArrayBuffer] in the same order
    const kept = { wasm: null, weights: null, tokenizer: null, config: null };
    let team = null; // {a, b, url, ready: loaded workers, model: model sent}
    let everLoaded = false;
    let aborts = 0;
    let lines = []; // Narrate lines waiting
    let sounds = []; // SpeechSound requests waiting
    let current = null; // the request the workers run
    let nextId = 1;
    let waiters = [];
    let lastStatus = '';
    let disposed = false;
    const playback = createPlayback(host, opts.audioDevice || null, () => update());

    function isBusy() {
      return lines.length > 0 || (current !== null && current.kind === 'stream') || playback.busy();
    }
    function update() {
      if (disposed) return;
      const s = state === 'missing' ? 'failed' : state;
      const busy = isBusy();
      const sig = s + (busy ? '!' : '') + reason;
      if (sig === lastStatus) return;
      lastStatus = sig;
      send(s === 'failed' ? { type: 'wb:tts-status', state: s, busy, reason } : { type: 'wb:tts-status', state: s, busy });
    }
    function setState(next, why) {
      state = next;
      reason = why || '';
      const list = waiters;
      waiters = [];
      for (const done of list) done();
      update();
    }
    function killWorkers() {
      if (!team) return;
      for (const w of [team.a, team.b]) {
        try {
          w.terminate();
        } catch (err) {
          // Gone already.
        }
      }
      try {
        URL.revokeObjectURL(team.url);
      } catch (err) {
        // Nothing to free.
      }
      team = null;
    }
    function sendModel() {
      if (!team || team.model || !kept.weights) return;
      team.model = true;
      for (const w of [team.a, team.b]) {
        const m = { type: 'model', weights: kept.weights.slice(0), tokenizer: kept.tokenizer.slice(0), config: kept.config.slice(0) };
        w.postMessage(m, [m.weights, m.tokenizer, m.config]);
      }
    }
    // startWorkers starts A and B from the kept bytes: init, the latent port, the voices (A only, before the model)
    // and the model once it is there.
    function startWorkers() {
      let url = '';
      const made = [];
      let channel = null;
      try {
        url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
        made.push(new Worker(url));
        made.push(new Worker(url));
        channel = new MessageChannel();
      } catch (err) {
        for (const w of made) w.terminate();
        if (url) URL.revokeObjectURL(url);
        giveUp('failed');
        return;
      }
      const a = made[0];
      const b = made[1];
      const mine = { a, b, url, ready: 0, model: false };
      team = mine;
      for (const w of made) {
        w.onmessage = (ev) => {
          if (team === mine) onWorker(ev.data || {});
        };
        w.onerror = () => {
          if (team === mine) fault();
        };
      }
      const wasmA = kept.wasm.slice(0);
      const wasmB = kept.wasm.slice(0);
      a.postMessage({ type: 'init', wasm: wasmA, part: 0 }, [wasmA]);
      b.postMessage({ type: 'init', wasm: wasmB, part: 1 }, [wasmB]);
      a.postMessage({ type: 'port', port: channel.port1 }, [channel.port1]);
      b.postMessage({ type: 'port', port: channel.port2 }, [channel.port2]);
      voiceFiles.forEach((bytes, index) => {
        const copy = bytes.slice(0);
        a.postMessage({ type: 'voice', index, bytes: copy }, [copy]);
      });
      sendModel();
    }
    // giveUp ends speech for the run: state missing, queued lines dropped, waiting sounds answered with 95.
    function giveUp(why) {
      if (state === 'missing') return;
      killWorkers();
      for (const key of Object.keys(kept)) kept[key] = null;
      const waiting = sounds.slice();
      if (current && current.kind === 'sound' && !current.answered) waiting.push(current);
      lines = [];
      sounds = [];
      current = null;
      playback.stop();
      setState('missing', why);
      for (const req of waiting) req.done(95);
    }
    // fault is an abort: a trap, an engine error or a worker error. Both workers restart with the kept bytes and
    // the running request is retried once; after MAX_ABORTS speech is unavailable for the run.
    function fault() {
      if (disposed || state === 'missing') return;
      aborts++;
      killWorkers();
      const req = current && !current.answered ? current : null;
      current = null;
      if (req && req.kind === 'stream') playback.stop();
      if (aborts >= MAX_ABORTS) {
        if (req && req.kind === 'sound') sounds.unshift(req);
        giveUp('failed');
        return;
      }
      if (req && !req.retried) {
        req.retried = true;
        (req.kind === 'sound' ? sounds : lines).unshift(req);
      } else if (req && req.kind === 'sound') {
        req.done(95);
      }
      startWorkers();
      update();
    }
    // pump sends the next request once both workers are loaded: a SpeechSound first, else the oldest line. A line
    // queued before the voices were known is resolved now and dropped when its voice fits nothing. "" as language
    // is the voice's own language.
    function pump() {
      if (disposed || current || !team || team.ready < 2) return;
      for (;;) {
        const req = sounds.length ? sounds.shift() : lines.shift();
        if (!req) break;
        if (typeof req.voice !== 'number') {
          req.voice = pickVoice(voiceList, req.voice);
          if (req.voice < 0) continue;
        }
        current = req;
        if (req.kind === 'stream') playback.begin();
        const lang = req.language || voiceList[req.voice].language;
        team.a.postMessage({ type: 'speak', id: req.id, voice: req.voice, lang, text: req.text, kind: req.kind });
        break;
      }
      update();
    }
    function onWorker(m) {
      if (disposed || state === 'missing') return;
      if (m.type === 'loaded') {
        team.ready++;
        if (team.ready < 2) return;
        everLoaded = true;
        if (state === 'loading') setState('ready');
        pump();
        return;
      }
      if (m.type === 'failed') {
        if (everLoaded) fault();
        else giveUp('failed');
        return;
      }
      if (m.type === 'error' && m.kind !== 'text') {
        fault();
        return;
      }
      const req = current;
      if (!req || m.id !== req.id) return;
      if (m.type === 'error') {
        // kind 'text': the plan failed, the text was too long or the sound passed 120 s (tts-worker.js MAX_*).
        current = null;
        if (req.kind === 'sound') req.done(5);
        else playback.end();
        pump();
      } else if (m.type === 'chunk') {
        if (req.kind === 'stream' && Number.isInteger(m.budget) && m.budget > 0) playback.chunk(m.budget);
      } else if (m.type === 'pcm') {
        if (req.kind === 'stream' && m.pcm instanceof Float32Array && m.levels instanceof Float32Array) playback.push(m.pcm, m.levels);
      } else if (m.type === 'sound') {
        if (req.kind === 'sound' && !req.answered && m.pcm instanceof Float32Array && m.pcm16 instanceof Float32Array) {
          req.answered = true;
          req.done(0, playback.sound(m.pcm, m.pcm16));
        }
      } else if (m.type === 'done') {
        current = null;
        if (req.kind === 'stream') playback.end();
        else if (!req.answered) req.done(95);
        pump();
      }
      update();
    }

    // The parent's messages (runner.js routes every wb:tts-* message here). Anything invalid is dropped.
    host.ttsDev = {
      message(msg) {
        if (disposed || state !== 'loading' || !msg || typeof msg !== 'object') return;
        if (msg.type === 'wb:tts-progress') {
          if (Number.isFinite(msg.loaded) && Number.isFinite(msg.total) && msg.loaded >= 0 && msg.total >= 0) {
            loaded = msg.loaded;
            total = msg.total;
          }
          return;
        }
        if (msg.type === 'wb:tts-voices') {
          const list = voiceFiles ? null : checkVoices(msg);
          if (!list) return;
          voiceList = list;
          voiceFiles = msg.files;
        } else if (msg.type === 'wb:tts-engine') {
          if (kept.wasm || !isBuffer(msg.wasm, ENGINE_BYTES_MAX)) return;
          kept.wasm = msg.wasm;
        } else if (msg.type === 'wb:tts-model') {
          if (typeof msg.error === 'string') {
            giveUp(REASONS.indexOf(msg.error) >= 0 ? msg.error : 'failed');
            return;
          }
          if (kept.weights || !isBuffer(msg.weights, MODEL_BYTES_MAX) || !isBuffer(msg.tokenizer, TEXT_BYTES_MAX) || !isBuffer(msg.config, TEXT_BYTES_MAX)) return;
          if (!voiceFiles) {
            giveUp('failed');
            return;
          }
          kept.weights = msg.weights;
          kept.tokenizer = msg.tokenizer;
          kept.config = msg.config;
        } else {
          return;
        }
        if (!team && kept.wasm && voiceFiles) startWorkers();
        else sendModel();
      },
    };

    update();
    return {
      state: () => state,
      progress: () => (state === 'ready' ? 1 : total > 0 ? Math.min(1, loaded / total) : 0),
      voices: () => (state === 'ready' ? voiceList : []),
      busy: isBusy,
      queued: () => lines.length,
      level: () => playback.level(),
      enqueue(line) {
        lines.push({ id: nextId++, kind: 'stream', text: line.text, voice: line.voice, language: line.language, retried: false });
        pump();
        update();
      },
      synthesize(req, done) {
        sounds.push({ id: nextId++, kind: 'sound', text: req.text, voice: req.voice, language: req.language, done, answered: false, retried: false });
        pump();
      },
      whenSettled(done) {
        if (state === 'loading') waiters.push(done);
        else done();
      },
      stop() {
        lines = [];
        if (current && current.kind === 'stream') {
          current = null;
          if (team) {
            team.a.postMessage({ type: 'stop' });
            team.b.postMessage({ type: 'stop' });
          }
        }
        playback.stop();
        pump();
        update();
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        killWorkers();
        playback.stopNow();
        lines = [];
        sounds = [];
        current = null;
        waiters = [];
        for (const key of Object.keys(kept)) kept[key] = null;
      },
    };
  }

  // chooseEngine(host, opts) picks the engine of a run. It is the worker engine when the module imports wb_tts and the
  // page has a parent (opts.device or host.device), Worker, Blob and the worker script (R.ttsWorkerSource in exports,
  // opts.scriptBase in the IDE). Otherwise it is none, which covers headless runs and runs without wb_tts after
  // tts.js was loaded. Without WebAssembly SIMD the parent answers "unsupported" (wasbas-speech.js).
  function chooseEngine(host, opts) {
    const o = opts || {};
    const send = typeof o.device === 'function' ? o.device : typeof host.device === 'function' ? host.device : null;
    let script = '';
    if (typeof R.ttsWorkerSource === 'string') script = R.ttsWorkerSource;
    else if (o.scriptBase) script = 'importScripts(' + JSON.stringify(String(o.scriptBase) + 'tts-worker.js') + ');\n';
    if (!send || !script || typeof Worker !== 'function' || typeof Blob !== 'function' || !usesSpeech(o.wasmModule)) return noneEngine();
    return workerEngine(host, o, send, script);
  }
```

- [ ] **Step 7: Voice rule as in Go.** Edit `pickVoice` (lines 58-67). The rule follows `ttsResolve` in
  `docs/superpowers/plans/2026-12-21-wasbas-speech-4a-provider.md` (Task 2, lines 470-488):
  - a voice name matches in any letter case;
  - otherwise a language code matches exactly;
  - `""` selects the first voice.

  The P2a code compared the language after lowercasing it.

Old:
```js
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
```
New:
```js
  // pickVoice resolves a voice argument against the run's list as the Go interpreter does (interp ttsResolve): a
  // name in any letter case, else a language code matched exactly (its first voice), else "" for the first voice.
  // -1 when nothing matches (error 96).
  function pickVoice(voices, voice) {
    const want = voice.toLowerCase();
    for (let i = 0; i < voices.length; i++) if (String(voices[i].name).toLowerCase() === want) return i;
    for (let i = 0; i < voices.length; i++) if (voice === '' || voices[i].language === voice) return i;
    return -1;
  }
```

- [ ] **Step 8: Suspend comment.** Edit lines 131-132.

Old:
```js
    // Suspends: P2b routes kind 'tts' to the awaiter (runner.js:475). Until then, and in every headless host, the
    // performer answers at once, which needs an engine that calls back synchronously (none does).
```
New:
```js
    // Suspends: the runner routes kind 'tts' to the awaiter (runner.js suspend). Every headless host uses the
    // performer, which answers at once, because the engine there is none and calls back synchronously.
```

- [ ] **Step 9: Syntax check.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/wasbas/runtime/tts.js && wc -l ui/js/wasbas/runtime/tts.js`.
  Expected: no error, and fewer than 1100 lines (about 600).

### Task 4: Runner routing (`runner.js`, no net line growth)

- [ ] **Step 1: Run impact.** For each of `checkRunnerMessage`, `suspend`, `start` and `handle` (in
  `ui/js/wasbas/runtime/runner.js`), run `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "<symbol>" --direction upstream --repo .`.
  All four are expected dispatchers: report HIGH and continue.
- [ ] **Step 2: Check the shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/wasbas/runtime/runner.js && wc -l ui/js/wasbas/runtime/runner.js`.
  Expected: no status line, `1097`.
- [ ] **Step 3: Message check (line 96).**

Old:
```js
    if (msg.type.indexOf('wb:ai-') === 0) return msg; // ai.js checks the fields
```
New:
```js
    if (/^wb:(ai|tts)-/.test(msg.type)) return msg; // ai.js and tts.js check the fields
```

- [ ] **Step 4: Awaiter kind (line 475).**

Old:
```js
      } else if ((request.kind === 'mic' || request.kind === 'cam' || request.kind === 'ai') && r.host.awaiters && typeof r.host.awaiters[request.kind] === 'function') {
```
New:
```js
      } else if (['mic', 'cam', 'ai', 'tts'].includes(request.kind) && r.host.awaiters && typeof r.host.awaiters[request.kind] === 'function') {
```

- [ ] **Step 5: Compile `wb_tts` modules (lines 688-690).** Without this edit `opts.wasmModule` is null and the
  engine stays none.

Old:
```js
      // A module with wb_par or wb_ai is compiled here: threads share the Module (par.js), ai.js reads its imports.
      let wasmModule = null;
      if (modules.indexOf('wb_par') >= 0 || modules.indexOf('wb_ai') >= 0) {
```
New:
```js
      // wb_par, wb_ai and wb_tts modules are compiled here: par.js shares the Module, ai.js and tts.js read its imports.
      let wasmModule = null;
      if (modules.indexOf('wb_par') >= 0 || modules.indexOf('wb_ai') >= 0 || modules.indexOf('wb_tts') >= 0) {
```

- [ ] **Step 6: Route parent messages (lines 773-776).**

Old:
```js
      if (msg.type.indexOf('wb:ai-') === 0) {
        if (run && run.id === msg.runId && !run.ended && run.host && run.host.aiDev) run.host.aiDev.message(msg);
        return undefined;
      }
```
New:
```js
      if (/^wb:(ai|tts)-/.test(msg.type)) {
        if (run && run.id === msg.runId && !run.ended) run.host?.[msg.type.startsWith('wb:ai-') ? 'aiDev' : 'ttsDev']?.message(msg);
        return undefined;
      }
```

- [ ] **Step 7: Check.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/wasbas/runtime/runner.js && wc -l ui/js/wasbas/runtime/runner.js`.
  Expected: `1097`.

### Task 5: Unit test and harness

- [ ] **Step 1: Create `scripts/wasbas/test-tts-unit.mjs`.** Its pattern follows `test-ai-unit.mjs:5-111`
  (`loadRuntime`, FakeWorker, string table). `MessageChannel` is faked so no port keeps Node alive.

```js
// Unit tests for the WasBas narrator (speech P2b): tts.js with fake Workers and a fake audio device. They cover the
// worker protocol of spec 4.5 and the playback of spec 4.6: boot order, queue order, SpeechSound priority, stop, lead
// and underrun pause, level timing, restart and error 95 after three aborts. No engine and no model file is needed.
// Run: node scripts/wasbas/test-tts-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, RUNTIME_DIR } from './node-host.mjs';

const R = loadRuntime();
const ttsFile = path.join(RUNTIME_DIR, 'tts.js');
vm.runInThisContext(readFileSync(ttsFile, 'utf8'), { filename: ttsFile });
R.loadedScripts.add('runtime/tts.js');

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

// A fake Worker records what tts.js posts and lets the test answer as tts-worker.js would.
class FakeWorker {
  constructor(url) {
    this.url = url;
    this.posted = [];
    this.terminated = false;
    FakeWorker.all.push(this);
  }
  postMessage(msg) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  emit(data) {
    this.onmessage({ data });
  }
}
FakeWorker.all = [];
globalThis.Worker = FakeWorker;
globalThis.MessageChannel = class {
  constructor() {
    this.port1 = { name: 'port1' };
    this.port2 = { name: 'port2' };
  }
};
const blobs = [];
URL.createObjectURL = (blob) => {
  blobs.push(blob);
  return 'blob:fake/' + blobs.length;
};
URL.revokeObjectURL = () => {};

// moduleBytes builds a wasm module that imports wb_tts functions, enough for WebAssembly.Module.imports.
function moduleBytes(names) {
  const enc = new TextEncoder();
  const str = (s) => [s.length, ...enc.encode(s)];
  const entries = names.flatMap((n) => [...str('wb_tts'), ...str(n), 0, 0]);
  const imports = [names.length, ...entries];
  return Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, imports.length, ...imports]);
}
const SPEECH_MODULE = new WebAssembly.Module(moduleBytes(['narrate']));
const SCRIPT_BASE = 'https://host.example/js/wasbas/runtime/';
const VOICES = [{ name: 'Zoey', language: 'en' }, { name: 'Lea', language: 'de' }];

const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1e-6, (what || 'value') + ' ' + got + ', want ' + want);
const ev = (e) => e[0] + ' ' + e.slice(1).map((x) => +x.toFixed(6)).join(' ');
const frames = (n, level = 0.5) => ({ pcm: new Float32Array(n * 1920), levels: new Float32Array(n * 4).fill(level) });

function fakeParam() {
  const p = { value: 0, events: [] };
  for (const name of ['setValueAtTime', 'linearRampToValueAtTime', 'cancelScheduledValues']) {
    p[name] = (...args) => p.events.push([name, ...args]);
  }
  return p;
}
// fakeAudio is the audio device of audio.js as tts.js uses it: graph(), session() and start() for host.snd.wake.
function fakeAudio() {
  const ctx = {
    currentTime: 0,
    outputLatency: 0,
    sources: [],
    gains: [],
    createGain() {
      const g = { gain: fakeParam(), connect() {}, disconnect() {} };
      ctx.gains.push(g);
      return g;
    },
    createBufferSource() {
      const s = { buffer: null, at: -1, stopAt: -1, connect() {}, disconnect() {}, start(t) { s.at = t; }, stop(t) { s.stopAt = t === undefined ? 0 : t; } };
      ctx.sources.push(s);
      return s;
    },
    createBuffer(channels, length, rate) {
      return { length, sampleRate: rate, duration: length / rate, data: null, copyToChannel(a) { this.data = a; } };
    },
  };
  const dev = { ctx, owners: [], started: 0, graph: () => ({ ctx, bus: {}, master: {} }), session(o) { dev.owners.push(o); }, start() { dev.started++; } };
  return dev;
}

// newTts creates a host with tts.js in worker mode. Strings cross the import boundary as table indexes.
function newTts() {
  const sent = [];
  const table = [''];
  const dev = fakeAudio();
  const host = R.createHost({ wasmModule: SPEECH_MODULE, device: (msg) => sent.push(msg), scriptBase: SCRIPT_BASE, audioDevice: dev });
  host.readStr = (p) => table[p];
  host.writeStr = (v) => String(v).length;
  const imp = host.imports.wb_tts;
  const S = (text) => {
    table.push(text);
    return table.length - 1;
  };
  const suspend = () => {
    const request = host.pending;
    host.pending = null;
    const got = [];
    host.awaiters.tts(request, (v) => got.push({ v, i32: host.result.i32, error: host.result.error }));
    return got;
  };
  return {
    host,
    imp,
    sent,
    ctx: dev.ctx,
    narrate: (text, voice = '', lang = '') => imp.narrate(S(text), 1, S(voice), 1, S(lang), 1),
    sound(text, voice = '', lang = '') {
      assert.equal(imp.sound(S(text), 1, S(voice), 1, S(lang), 1, 7), 1);
      return suspend();
    },
    waitReady() {
      assert.equal(imp.ready_wait(), 1);
      return suspend();
    },
    message: (m) => host.ttsDev.message(m),
    a: () => FakeWorker.all.at(-2),
    b: () => FakeWorker.all.at(-1),
    status: () => sent.filter((m) => m.type === 'wb:tts-status').map((m) => m.state + (m.busy ? '!' : '') + (m.reason ? ':' + m.reason : '')),
  };
}

// boot sends what the parent sends (voices, engine, model) and answers as both workers do after loading.
function boot(t) {
  t.message({ type: 'wb:tts-voices', voices: VOICES, files: [new ArrayBuffer(8), new ArrayBuffer(8)] });
  t.message({ type: 'wb:tts-engine', wasm: new ArrayBuffer(16), variant: 'relaxed' });
  t.message({ type: 'wb:tts-model', weights: new ArrayBuffer(32), tokenizer: new ArrayBuffer(4), config: new ArrayBuffer(4) });
  const a = t.a();
  const b = t.b();
  for (const w of [a, b]) {
    w.emit({ type: 'ready', rate: 24000, frame: 1920 });
    w.emit({ type: 'loaded' });
  }
  return { a, b };
}

check('the engine is none without wb_tts; voices go before the model; both workers load before ready', async () => {
  const quiet = [];
  const before = FakeWorker.all.length;
  R.createHost({ device: (m) => quiet.push(m), scriptBase: SCRIPT_BASE });
  assert.equal(quiet.filter((m) => m.type === 'wb:tts-status').length, 0, 'no status without wb_tts');
  const t = newTts();
  assert.deepEqual(t.status(), ['loading']);
  const wait = t.waitReady();
  t.message({ type: 'wb:tts-progress', loaded: 50, total: 200 });
  near(t.imp.progress(), 0.25, 'progress');
  assert.equal(FakeWorker.all.length, before, 'no worker before the engine bytes');
  const { a, b } = boot(t);
  assert.equal(await blobs.at(-1).text(), 'importScripts("' + SCRIPT_BASE + 'tts-worker.js");\n');
  assert.deepEqual(a.posted.map((m) => m.type), ['init', 'port', 'voice', 'voice', 'model']);
  assert.deepEqual(b.posted.map((m) => m.type), ['init', 'port', 'model']);
  assert.deepEqual([a.posted[0].part, b.posted[0].part, a.posted[2].index, a.posted[3].index], [0, 1, 0, 1]);
  assert.deepEqual(wait.map((g) => g.v), [-1]);
  assert.deepEqual(t.status(), ['loading', 'ready']);
  assert.deepEqual([t.imp.ready(), t.imp.voices(), t.imp.progress()], [-1, 2, 1]);
});

check('lines run one at a time in order, a SpeechSound goes before waiting lines, a failed plan is error 5', () => {
  const t = newTts();
  const { a, b } = boot(t);
  const speaks = () => a.posted.filter((m) => m.type === 'speak');
  assert.equal(t.narrate('one'), 0);
  assert.equal(t.narrate('two', 'lea'), 0);
  const got = t.sound('three', 'de');
  assert.deepEqual(speaks().map((m) => [m.text, m.voice, m.lang, m.kind]), [['one', 0, 'en', 'stream']]);
  b.emit({ type: 'done', id: speaks()[0].id });
  const s = speaks()[1];
  assert.deepEqual([s.text, s.voice, s.lang, s.kind], ['three', 1, 'de', 'sound']);
  const pcm = new Float32Array(2400);
  const pcm16 = new Float32Array(1600);
  b.emit({ type: 'sound', id: s.id, pcm, pcm16 });
  assert.equal(got.length, 1);
  const handle = got[0].i32;
  assert.ok(handle > 0);
  assert.equal(t.host.snd.pcmOf(handle), pcm16);
  assert.equal(t.host.snd.sounds.get(handle).buffer.sampleRate, 24000);
  b.emit({ type: 'done', id: s.id });
  assert.deepEqual(speaks().map((m) => [m.text, m.voice, m.lang]).at(-1), ['two', 1, 'de']);
  b.emit({ type: 'done', id: speaks()[2].id });
  const bad = t.sound('four');
  a.emit({ type: 'error', id: a.posted.at(-1).id, kind: 'text', text: 'sound longer than 120 s', restarted: false });
  assert.equal(bad[0].error.number, 5);
  assert.equal(t.narrate('x', 'DE'), 96, 'a language code is matched exactly');
});

check('StopNarrating stops the line with a 5 ms fade, clears the queue and drops late batches', () => {
  const t = newTts();
  const { a, b } = boot(t);
  t.narrate('one');
  t.narrate('two');
  const id = a.posted.at(-1).id;
  b.emit({ type: 'chunk', id, budget: 1 });
  b.emit({ type: 'pcm', id, ...frames(1), speed: 1 });
  assert.equal(t.imp.narrating(), -1);
  assert.equal(t.ctx.sources.length, 1);
  t.ctx.currentTime = 0.05;
  t.imp.stop();
  assert.deepEqual([a.posted.at(-1).type, b.posted.at(-1).type], ['stop', 'stop']);
  near(t.ctx.sources[0].stopAt, 0.055, 'stop time');
  assert.equal(ev(t.ctx.gains[0].gain.events.at(-1)), 'linearRampToValueAtTime 0 0.055');
  b.emit({ type: 'pcm', id, ...frames(2), speed: 1 });
  assert.equal(t.ctx.sources.length, 1, 'a late batch of the stopped line is dropped');
  assert.equal(t.imp.narrating(), 0);
  assert.equal(t.imp.level(), 0);
  t.narrate('three');
  const speak = a.posted.at(-1);
  assert.deepEqual([speak.type, speak.text], ['speak', 'three']);
  assert.notEqual(speak.id, id);
});

check('a chunk waits for its lead, and a dry buffer pauses after a fade at the end of the last frame', () => {
  const t = newTts();
  const { a, b } = boot(t);
  t.narrate('a long line');
  const id = a.posted.at(-1).id;
  b.emit({ type: 'chunk', id, budget: 25 }); // 2.0 s of audio
  t.ctx.currentTime = 0.08;
  b.emit({ type: 'pcm', id, ...frames(1), speed: 9 }); // r = 1 so far: the lead is 0.24 s
  assert.equal(t.ctx.sources.length, 0);
  t.ctx.currentTime = 0.24;
  b.emit({ type: 'pcm', id, ...frames(2), speed: 9 });
  assert.deepEqual(t.ctx.sources.map((s) => +s.at.toFixed(6)), [0.26, 0.34]);
  const g = t.ctx.gains[0].gain.events;
  assert.deepEqual(g.slice(-2).map(ev), ['setValueAtTime 1 0.495', 'linearRampToValueAtTime 0 0.5']);
  t.ctx.currentTime = 0.6; // the scheduled audio ended at 0.5
  b.emit({ type: 'pcm', id, ...frames(2), speed: 9 }); // r = 0.4 / 0.6: the lead of the 1.76 s left is 1.04 s
  assert.equal(t.ctx.sources.length, 2, 'paused until the lead is buffered');
  assert.equal(t.imp.narrating(), -1);
  assert.equal(t.imp.level(), 0, 'nothing is heard while paused');
  b.emit({ type: 'done', id }); // the end of the line plays what is buffered, after a fade-in
  assert.equal(t.ctx.sources.length, 3);
  near(t.ctx.sources[2].at, 0.62, 'resume time');
  assert.deepEqual(g.slice(-5, -2).map(ev), ['cancelScheduledValues 0.62', 'setValueAtTime 0 0.62', 'linearRampToValueAtTime 1 0.625']);
});

check('NarrationLevel is the envelope at currentTime - outputLatency, interpolated, and 0 outside', () => {
  const t = newTts();
  const { a, b } = boot(t);
  t.narrate('hi');
  const id = a.posted.at(-1).id;
  b.emit({ type: 'chunk', id, budget: 1 });
  b.emit({ type: 'pcm', id, pcm: new Float32Array(1920), levels: Float32Array.of(0, 0.4, 0.8, 0.4), speed: 1 });
  near(t.ctx.sources[0].at, 0.02, 'start');
  t.ctx.outputLatency = 0.01;
  const at = (time) => {
    t.ctx.currentTime = time;
    return t.imp.level();
  };
  near(at(0.02), 0, 'before the first sample is heard');
  near(at(0.05), 0.4, 'the second value');
  near(at(0.06), 0.6, 'halfway to the third value');
  near(at(0.2), 0, 'after the end');
});

check('a trap restarts both workers with the kept bytes and retries once; the third abort is error 95', () => {
  const t = newTts();
  let { a, b } = boot(t);
  const got = t.sound('hello');
  const first = a.posted.at(-1);
  assert.equal(first.type, 'speak');
  a.emit({ type: 'error', id: first.id, kind: 'engine', text: 'unreachable', restarted: false });
  assert.ok(a.terminated && b.terminated);
  a = t.a();
  b = t.b();
  assert.deepEqual(a.posted.map((m) => m.type), ['init', 'port', 'voice', 'voice', 'model']);
  assert.deepEqual(b.posted.map((m) => m.type), ['init', 'port', 'model']);
  for (const w of [a, b]) w.emit({ type: 'loaded' });
  const retry = a.posted.at(-1);
  assert.deepEqual([retry.type, retry.id, retry.text], ['speak', first.id, 'hello']);
  b.onerror(); // second abort: the retried request fails
  assert.equal(got[0].error.number, 95);
  a = t.a();
  b = t.b();
  for (const w of [a, b]) w.emit({ type: 'loaded' });
  assert.equal(t.imp.ready(), -1);
  a.emit({ type: 'error', id: 0, kind: 'engine', text: 'trap', restarted: false }); // third abort
  assert.equal(t.imp.ready(), 0);
  assert.equal(FakeWorker.all.at(-1), b, 'no fourth pair of workers');
  assert.equal(t.status().at(-1), 'failed:failed');
  assert.equal(t.sound('again')[0].error.number, 95);
  assert.equal(t.narrate('again'), 95);
});

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
    console.log('ok   ' + c.name);
  } catch (err) {
    failed++;
    console.error('FAIL ' + c.name + ': ' + (err && err.stack ? err.stack : err));
  }
}
if (failed) process.exit(1);
console.log('wasbas tts unit: ' + checks.length + ' checks passed');
```

- [ ] **Step 2: Check the shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- scripts/test-wasbas.mjs`.
  Expected: no output.
- [ ] **Step 3: Run impact.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "main" --direction upstream --repo .`
  and pick `scripts/test-wasbas.mjs`. This script entry is an expected dispatcher. On UNKNOWN, confirm with Grep,
  pattern `test-wasbas\.mjs`, path `package.json`: only npm scripts may match.
- [ ] **Step 4: Budget list (line 26).**

Old:
```js
  path.join(ROOT, 'scripts', 'wasbas', 'test-ai-unit.mjs'),
```
New:
```js
  path.join(ROOT, 'scripts', 'wasbas', 'test-ai-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-tts-unit.mjs'),
```

- [ ] **Step 5: Spawn (line 623).**

Old:
```js
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-ai-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: ai unit tests failed'); process.exit(1); }
```
New:
```js
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-ai-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: ai unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-tts-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: tts unit tests failed'); process.exit(1); }
```

### Checkpoint 2

- [ ] **Step 1: Unit tests.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && node scripts/wasbas/test-tts-unit.mjs && node scripts/wasbas/test-ai-unit.mjs | tail -1 && node scripts/wasbas/test-runner-unit.mjs > /tmp/p2b-runner.txt 2>&1; echo "runner exit=$?"; grep -c FAIL /tmp/p2b-runner.txt`.
  Expected:
  - six `ok   ` lines, then `wasbas tts unit: 6 checks passed`;
  - `wasbas ai unit: <n> checks passed`;
  - `runner exit=0`, then `0`.
- [ ] **Step 2: Harness and budgets.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && node --check scripts/test-wasbas.mjs && wc -l ui/js/wasbas/runtime/tts.js ui/js/wasbas/runtime/runner.js scripts/wasbas/test-tts-unit.mjs`.
  Expected: no syntax error, `runner.js` at 1097 lines, and every file below 1100 lines.
- [ ] **Step 3: Change analysis.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .`
  and report it.
- [ ] **Step 4: Commit.** Run
  `bash /c/disposable/wasbas/phonon-coord/p2b-commit.sh -m "feat(wasbas): run the speech worker engine in the browser runtime" -- ui/js/wasbas/runtime/tts.js ui/js/wasbas/runtime/runner.js scripts/wasbas/test-tts-unit.mjs scripts/test-wasbas.mjs`.
  Expected: the commit lists the four files.

---

## Batch 3 — parent page

### Task 6: Speech source (`wasbas-speech.js`) and its pin mirror

- [ ] **Step 1: Create `ui/js/desktop/apps/wasbas/wasbas-speech.js`.** The `SPEECH` values are copied from
  `internal/wasbas/speech/catalog.go:30-32`. `deepFreeze` is copied from `wasbas-models.js:27-33`, and the cache
  pattern from `wasbas-models.js:388-425`.

```js
// WasBas speech source (speech P2b, spec 4.7): the parent side of the narrator. A run that imports wb_tts sends
// wb:tts-status. On the first one this module reads GET /api/wasbas/speech, then fetches the installed voices, the
// engine variant this browser runs and the three Phonon model files. Every file is checked against its pinned size
// and SHA-256 (IDE.modelsUtil, with the pure-JS fallback where crypto.subtle is missing) and kept in CacheStorage by
// SHA-256 where the page has it; a hit is checked again. The runner gets wb:tts-voices first (small), then
// wb:tts-engine, wb:tts-model (or wb:tts-model {error}) and wb:tts-progress. The model line shows the name phonon.
// The IDE keeps no master copy. wasbas-run.js imports this file on demand; it publishes WasBasIDE.createSpeechSource
// and WasBasIDE.speechUtil.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};

    function deepFreeze(value) {
        if (value && typeof value === 'object') {
            Object.freeze(value);
            for (const key of Object.keys(value)) deepFreeze(value[key]);
        }
        return value;
    }

    // The pins of the engine modules and the notice file. Copies: the SPEECH block of scripts/build-wasbas-vendor.mjs
    // and internal/wasbas/speech/catalog.go (EngineInfo); internal/wasbas/speech/mirror_test.go keeps them equal.
    // SPEECH-BEGIN
    const SPEECH = deepFreeze({
        "files": {
            "wasbas-speech.wasm": { "size": 3934422, "sha256": "6428cac3022263a742122a0b0c637ecad0f4d797b9c6e7b1a6f71dc4031f5462" },
            "wasbas-speech-relaxed.wasm": { "size": 3955152, "sha256": "5f3352d57ddee80b9b80b75b95695454e4c8111a4118fbc3f0e57044ef4b66d3" },
            "wasbas-speech-LICENSES.txt": { "size": 296537, "sha256": "e42dc05032ec1a2da96277fa19f57bc5b9c6f3dd8b538b3deefbde9c95a8d2ad" }
        }
    });
    // SPEECH-END

    const NAME = 'phonon';
    const STATUS_URL = '/api/wasbas/speech';
    const FILE_URL = '/api/wasbas/speech/file?';
    const VENDOR_URL = '/js/vendor/wasbas/';
    const CACHE_NAME = 'wasbas-speech-v1';
    const CACHE_KEY = 'https://wasbas-speech.invalid/';
    const MODEL_FILES = ['model.q8.gguf', 'tokenizer.json', 'config.json']; // wb:tts-model weights, tokenizer, config
    const LANGUAGES = ['en', 'fr', 'de', 'es', 'pt'];
    const VOICES_MAX = 200;
    const FILE_MAX = 128 * 1048576;
    const VOICE_MAX = 8 * 1048576;
    // A module whose one function runs i8x16.relaxed_swizzle: it validates only where Relaxed SIMD is on.
    const RELAXED_PROBE = new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0,
        10, 16, 1, 14, 0, 65, 0, 253, 15, 65, 0, 253, 15, 253, 128, 2, 26, 11
    ]);

    // engineName picks the module this browser runs: relaxed with Relaxed SIMD, plain with SIMD, '' without SIMD.
    function engineName() {
        if (typeof IDE.supportsSIMD !== 'function' || !IDE.supportsSIMD()) return '';
        try {
            if (WebAssembly.validate(RELAXED_PROBE)) return 'wasbas-speech-relaxed.wasm';
        } catch {
            // No Relaxed SIMD.
        }
        return 'wasbas-speech.wasm';
    }

    function isPin(f, max) {
        return !!f && Number.isSafeInteger(f.size) && f.size > 0 && f.size <= max && typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256);
    }

    // checkStatus keeps the parts of the server answer this module uses, or returns null.
    function checkStatus(body) {
        if (!body || typeof body !== 'object' || !Array.isArray(body.files) || !Array.isArray(body.voices)) return null;
        const files = {};
        for (const f of body.files) {
            if (f && MODEL_FILES.includes(f.name) && isPin(f, FILE_MAX)) files[f.name] = { size: f.size, sha256: f.sha256 };
        }
        if (MODEL_FILES.some(name => !files[name])) return null;
        const voices = body.voices.filter(v => v && typeof v.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v.id) &&
            typeof v.name === 'string' && v.name.length > 0 && v.name.length <= 64 && LANGUAGES.includes(v.language) &&
            isPin(v, VOICE_MAX)).slice(0, VOICES_MAX);
        return { ready: body.state === 'ready', files, voices };
    }

    // createSpeechSource({status, fetch, caches, subtle}) → {start(runId, post), stop()}. status is the model line of
    // createModelStatus; fetch, caches and subtle are test seams.
    function createSpeechSource(options) {
        const o = options || {};
        const status = o.status || { show() {} };
        const doFetch = o.fetch || ((...args) => globalThis.fetch(...args));
        const subtle = o.subtle;
        let current = null;
        let storePromise = null;

        // The cache is found by trial, never inferred from the page address.
        function openCache() {
            if (!storePromise) {
                storePromise = (async () => {
                    try {
                        const ct = o.caches || globalThis.caches;
                        return ct ? (await ct.open(CACHE_NAME)) || null : null;
                    } catch (err) {
                        return null;
                    }
                })();
            }
            return storePromise;
        }
        async function verified(bytes, sha) {
            try {
                return await IDE.modelsUtil.verify(bytes, sha, subtle);
            } catch (err) {
                return false;
            }
        }
        // A hit is never trusted: any page of the same origin can write into this cache. It must have the pinned size
        // and SHA-256; a bad one is deleted and counts as a miss.
        async function fromCache(store, pin) {
            if (!store) return null;
            const key = CACHE_KEY + pin.sha256;
            let bytes = null;
            try {
                const res = await store.match(key);
                if (!res) return null;
                const got = await IDE.modelsUtil.readBounded(res, pin.size);
                bytes = got.bytes || null;
            } catch (err) {
                bytes = null;
            }
            if (bytes && bytes.byteLength === pin.size && await verified(bytes, pin.sha256)) return bytes;
            try { await store.delete(key); } catch (err) { /* the entry stays; it is checked again next time */ }
            return null;
        }
        async function toCache(store, pin, bytes) {
            if (!store) return;
            try {
                await store.put(CACHE_KEY + pin.sha256, new Response(bytes.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
            } catch (err) { /* a full or refused cache is not an error */ }
        }

        async function run(job) {
            const { post } = job;
            const signal = job.abort.signal;
            const live = () => current === job;
            const fail = reason => {
                if (!live()) return;
                post({ type: 'wb:tts-model', error: reason });
                status.show('failed', { name: NAME });
            };
            const engine = engineName();
            if (!engine) return fail('unsupported');
            let info = null;
            try {
                const res = await doFetch(STATUS_URL, { credentials: 'same-origin', cache: 'no-store', signal });
                info = res && res.status === 200 ? checkStatus(await res.json()) : null;
            } catch (err) {
                info = null;
            }
            if (!live()) return;
            if (!info || !info.ready || info.voices.length === 0) return fail('missing');
            const enginePin = SPEECH.files[engine];
            const total = info.voices.reduce((n, v) => n + v.size, 0) + enginePin.size + MODEL_FILES.reduce((n, name) => n + info.files[name].size, 0);
            let done = 0;
            let lastPercent = -1;
            const report = now => {
                if (!live()) return;
                post({ type: 'wb:tts-progress', loaded: now, total });
                const percent = total > 0 ? Math.floor(100 * now / total) : 100;
                if (percent !== lastPercent) {
                    lastPercent = percent;
                    status.show('progress', { percent });
                }
            };
            const store = await openCache();
            // one reads one pinned file: the cache first, else the route with a bounded read. null after a failure
            // (already reported) or when the run has ended.
            const one = async (url, pin) => {
                if (!live()) return null;
                let bytes = await fromCache(store, pin);
                if (!live()) return null;
                if (!bytes) {
                    let res;
                    try {
                        res = await doFetch(url, { credentials: 'same-origin', cache: 'no-store', signal });
                    } catch (err) {
                        fail('failed');
                        return null;
                    }
                    if (!live()) return null;
                    if (!res || res.status !== 200) {
                        fail(res && res.status === 404 ? 'missing' : 'failed');
                        return null;
                    }
                    const base = done;
                    let got;
                    try {
                        got = await IDE.modelsUtil.readBounded(res, pin.size, n => report(base + n));
                    } catch (err) {
                        fail('failed');
                        return null;
                    }
                    if (!live()) return null;
                    if (!got.bytes) {
                        fail(got.reason === 'checksum' ? 'checksum' : 'failed');
                        return null;
                    }
                    if (!await verified(got.bytes, pin.sha256)) {
                        fail('checksum');
                        return null;
                    }
                    if (!live()) return null;
                    bytes = got.bytes;
                    await toCache(store, pin, bytes);
                    if (!live()) return null;
                }
                done += pin.size;
                report(done);
                return bytes;
            };
            const files = [];
            for (const v of info.voices) {
                const bytes = await one(FILE_URL + 'voice=' + encodeURIComponent(v.id), v);
                if (!bytes) return;
                files.push(bytes);
            }
            post({ type: 'wb:tts-voices', voices: info.voices.map(v => ({ name: v.name, language: v.language })), files }, files);
            const wasm = await one(VENDOR_URL + engine, enginePin);
            if (!wasm) return;
            post({ type: 'wb:tts-engine', wasm, variant: engine === 'wasbas-speech.wasm' ? 'plain' : 'relaxed' }, [wasm]);
            const model = [];
            for (const name of MODEL_FILES) {
                const bytes = await one(FILE_URL + 'name=' + encodeURIComponent(name), info.files[name]);
                if (!bytes) return;
                model.push(bytes);
            }
            post({ type: 'wb:tts-model', weights: model[0], tokenizer: model[1], config: model[2] }, model);
        }

        return {
            // start(runId, post): post(msg, transfer) posts to the runner of that run.
            start(runId, post) {
                if (current) current.abort.abort();
                const job = { runId, post, abort: new AbortController() };
                current = job;
                return run(job).catch(() => {
                    if (current !== job) return;
                    post({ type: 'wb:tts-model', error: 'failed' });
                    status.show('failed', { name: NAME });
                });
            },
            stop() {
                if (current) current.abort.abort();
                current = null;
            },
        };
    }

    IDE.createSpeechSource = createSpeechSource;
    IDE.speechUtil = { SPEECH, engineName, checkStatus };
})();
```

- [ ] **Step 2: Check the shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/speech/mirror_test.go`.
  Expected: no output.
- [ ] **Step 3: Mirror imports.** Edit `internal/wasbas/speech/mirror_test.go` (lines 3-8).

Old:
```go
import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)
```
New:
```go
import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"testing"
)
```

- [ ] **Step 4: Mirror source.** Edit lines 12-19.

Old:
```go
// pinSources lists every copy of EngineInfo.Files outside this package. Stage 2 adds the SPEECH-BEGIN/END block of
// ui/js/desktop/apps/wasbas/wasbas-speech.js here as one more entry.
var pinSources = []struct {
	name string
	read func() (map[string]File, error)
}{
	{"ui/js/vendor/wasbas/manifest.json", manifestPins},
}
```
New:
```go
// pinSources lists every copy of EngineInfo.Files outside this package.
var pinSources = []struct {
	name string
	read func() (map[string]File, error)
}{
	{"ui/js/vendor/wasbas/manifest.json", manifestPins},
	{"ui/js/desktop/apps/wasbas/wasbas-speech.js", jsSpeechPins},
}

// jsSpeechPins reads the SPEECH-BEGIN/END block of the IDE's wasbas-speech.js (the page check and the export check).
func jsSpeechPins() (map[string]File, error) {
	src, err := os.ReadFile(filepath.Join("..", "..", "..", "ui", "js", "desktop", "apps", "wasbas", "wasbas-speech.js"))
	if err != nil {
		return nil, err
	}
	m := regexp.MustCompile(`(?s)// SPEECH-BEGIN\s*const SPEECH = deepFreeze\((.*?)\);\s*// SPEECH-END`).FindSubmatch(src)
	if m == nil {
		return nil, errors.New("no SPEECH block between SPEECH-BEGIN and SPEECH-END")
	}
	var js struct {
		Files map[string]struct {
			Size   int64  `json:"size"`
			SHA256 string `json:"sha256"`
		} `json:"files"`
	}
	if err := json.Unmarshal(m[1], &js); err != nil {
		return nil, err
	}
	out := make(map[string]File, len(js.Files))
	for name, f := range js.Files {
		out[name] = File{Size: f.Size, SHA256: f.SHA256}
	}
	return out, nil
}
```

### Task 7: Model line accepts `phonon` (`wasbas-models.js`)

- [ ] **Step 1: Run impact.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "createModelStatus" --direction upstream --repo .`.
  It is an expected dispatcher: report HIGH and continue.
- [ ] **Step 2: Check the shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/desktop/apps/wasbas/wasbas-models.js`.
  Expected: no output.
- [ ] **Step 3: Problem lines (line 652).**

Old:
```js
            for (const name of Object.keys(MODELS.models)) {
```
New:
```js
            for (const name of Object.keys(MODELS.models).concat('phonon')) {
```

- [ ] **Step 4: Problem names (line 661).**

Old:
```js
            if (bad && Object.prototype.hasOwnProperty.call(MODELS.models, i.name) && !problems.has(i.name)) problems.set(i.name, next);
```
New:
```js
            if (bad && (Object.prototype.hasOwnProperty.call(MODELS.models, i.name) || i.name === 'phonon') && !problems.has(i.name)) problems.set(i.name, next);
```

- [ ] **Step 5: Export `readBounded` (line 790).**

Old:
```js
        modelModes, modelSize, embedEstimate, serverModel,
```
New:
```js
        modelModes, modelSize, embedEstimate, serverModel, readBounded,
```

### Task 8: Runner hookup (`wasbas-run.js`)

- [ ] **Step 1: Run impact.** For `checkIncoming` and `createRunner` (in `ui/js/desktop/apps/wasbas/wasbas-run.js`),
  run `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "<symbol>" --direction upstream --repo .`.
  Both are expected dispatchers: report HIGH and continue.
- [ ] **Step 2: Check the shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/desktop/apps/wasbas/wasbas-run.js`.
  Expected: no output.
- [ ] **Step 3: Incoming check (lines 146-147).**

Old:
```js
            case 'wb:ai-status':
                if (AI_STATES.indexOf(msg.state) < 0 || typeof msg.busy !== 'boolean') return null;
```
New:
```js
            case 'wb:tts-status':
                return AI_STATES.indexOf(msg.state) >= 0 && typeof msg.busy === 'boolean' ? Object.assign(base, { state: msg.state, busy: msg.busy }) : null;
            case 'wb:ai-status':
                if (AI_STATES.indexOf(msg.state) < 0 || typeof msg.busy !== 'boolean') return null;
```

- [ ] **Step 4: Speech status handler.** Insert it before the comment at line 477.

Old:
```js
        // Without a model source every model the program needs is answered "no engine", so its jobs end in state 4.
```
New:
```js
        // The speech source (wasbas-speech.js, imported on demand) starts on the first wb:tts-status of a run and hands
        // the runner the voices, the engine and the Phonon model. The model line names it phonon.
        let speech = null;
        let ttsRunId = '';
        async function ttsStatus(msg) {
            if (stopping) return; // nothing new starts while the run ends
            if (msg.state === 'ready') modelLine.show(msg.busy ? 'working' : 'ready', { name: 'phonon' });
            else if (msg.state === 'failed') modelLine.show('failed', { name: 'phonon' });
            if (ttsRunId === msg.runId) return;
            ttsRunId = msg.runId;
            const reply = (m, transfer) => {
                if (running && !stopping && currentRunId === msg.runId) post(Object.assign({}, m, { runId: msg.runId }), transfer);
            };
            try {
                if (!IDE.createSpeechSource && !o.embedded) await import('/js/desktop/apps/wasbas/wasbas-speech.js');
                if (!running || currentRunId !== msg.runId) return;
                speech ||= IDE.createSpeechSource({ status: modelLine });
                speech.start(msg.runId, reply);
            } catch {
                reply({ type: 'wb:tts-model', error: 'missing' });
            }
        }
        // Without a model source every model the program needs is answered "no engine", so its jobs end in state 4.
```

- [ ] **Step 5: Route the message (line 633).**

Old:
```js
            else if (msg.type === 'wb:ai-status') aiStatus(msg);
```
New:
```js
            else if (msg.type === 'wb:ai-status') aiStatus(msg);
            else if (msg.type === 'wb:tts-status') ttsStatus(msg);
```

- [ ] **Step 6: Stop the source in `endRun`.**

Old:
```js
            if (models) models.stop();
            stopLLM();
            modelLine.clear();
```
New:
```js
            if (models) models.stop();
            stopLLM();
            speech?.stop();
            modelLine.clear();
```

- [ ] **Step 7: Stop the source in `stop()`.**

Old:
```js
            if (models) models.stop();
            stopLLM();
            if (stopping) return stopping.promise;
```
New:
```js
            if (models) models.stop();
            stopLLM();
            speech?.stop();
            if (stopping) return stopping.promise;
```

- [ ] **Step 8: Stop the source in `dispose()`.**

Old:
```js
            if (models) models.stop();
            stopLLM();
            if (running) post({ type: 'wb:stop', runId: currentRunId });
```
New:
```js
            if (models) models.stop();
            stopLLM();
            speech?.stop();
            if (running) post({ type: 'wb:stop', runId: currentRunId });
```

- [ ] **Step 9: Reset per run (lines 859-860).**

Old:
```js
            runImports = Array.isArray(resp.imports) ? resp.imports : [];
            aiRunId = '';
```
New:
```js
            runImports = Array.isArray(resp.imports) ? resp.imports : [];
            aiRunId = '';
            ttsRunId = '';
```

### Checkpoint 3

- [ ] **Step 1: Syntax and size.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/desktop/apps/wasbas/wasbas-speech.js && node --check ui/js/desktop/apps/wasbas/wasbas-run.js && node --check ui/js/desktop/apps/wasbas/wasbas-models.js && wc -l ui/js/desktop/apps/wasbas/wasbas-speech.js ui/js/desktop/apps/wasbas/wasbas-run.js ui/js/desktop/apps/wasbas/wasbas-models.js && gofmt -l internal/wasbas/speech`.
  Expected: no syntax error, `wasbas-run.js` at about 1040 lines, every file below 1100, and no gofmt output.
- [ ] **Step 2: Tests.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/speech -run '(?i)(TestSpeechPinsMirror)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)' && go test ./ui -run '(?i)(TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget|TestWasBasScriptKeysExist|TestWasBasPanelModulesKeepTheirContracts)' -count=1 && node scripts/wasbas/test-models-unit.mjs | tail -1`.
  Expected:
  - `--- PASS: TestSpeechPinsMirror`, then `ok  	aurago/internal/wasbas/speech`;
  - `ok  	aurago/ui`;
  - the pass line of the models unit test, with exit code 0.
- [ ] **Step 3: Change analysis.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .`
  and report it.
- [ ] **Step 4: Commit.** Run
  `bash /c/disposable/wasbas/phonon-coord/p2b-commit.sh -m "feat(wasbas): fetch and hand the speech engine and model to the runner" -- ui/js/desktop/apps/wasbas/wasbas-speech.js internal/wasbas/speech/mirror_test.go ui/js/desktop/apps/wasbas/wasbas-models.js ui/js/desktop/apps/wasbas/wasbas-run.js`.
  Expected: the commit lists the four files.

---

## Batch 4 — Chrome test

### Task 9: Opt-in browser test

- [ ] **Step 1: Create `internal/server/wasbas_speech_browser_test.go`.** It reuses these helpers:
  - `wbaiServer` (`wasbas_ai_browser_test.go:207`), `wbaiOutput` (`:196`) and `wbaiFlat` (`:202`);
  - `wbnbPageWith`, `wbnbWait`, `wbnbClick`, `wbnbJS`, `wbnbWin`, `wbnbRoot` and `wbnbManifest`
    (`wasbas_app_browser_test.go:33-36,56,85,187,195`).

  The autoplay flag follows `wasbas_music_browser_test.go:23-25`.

```go
package server

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/phonon"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

// wbttsProgram waits for the narrator, speaks one line while it watches the level, then makes a SpeechSound.
const wbttsProgram = `Print NarratorWait()
Print NarratorVoices() > 0
Narrate "Hello from WasBas. The narrator speaks in the browser."
Print Narrating()
Dim peak As Double = 0
Dim t0 As Double = Timer
Do While Narrating() And Timer - t0 < 60
    If NarrationLevel() > peak Then peak = NarrationLevel()
    Sleep 20
Loop
Print peak > 0
Print Narrating()
Dim s As Integer = SpeechSound("Door open.")
Print SoundDuration(s) > 0.3
`

// TestWasBasSpeechBrowser runs the narrator end to end in the installed Chrome. The IDE reads the engine, the Phonon
// model and the installed voices through the real speech routes. The runner starts the two workers, and the program
// hears its line and gets a sound. The bundle comes from WASBAS_SPEECH_DIR (a folder with model/ and voices/) and is
// copied into a temporary Phonon root. Nothing is downloaded, and no model file enters the repository. Gated:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SPEECH_DIR=<bundle> go test ./internal/server -run TestWasBasSpeechBrowser -count=1 -timeout 15m -v
func TestWasBasSpeechBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas speech browser test")
	}
	src := os.Getenv("WASBAS_SPEECH_DIR")
	if src == "" {
		t.Skip("set WASBAS_SPEECH_DIR to a Phonon bundle folder with model/ and voices/")
	}
	t.Setenv("AURAGO_PHONON_DIR", t.TempDir())
	for _, sub := range []string{"model", "voices"} {
		if err := os.CopyFS(filepath.Join(phonon.Root(), sub), os.DirFS(filepath.Join(src, sub))); err != nil {
			t.Fatalf("copy %s: %v", sub, err)
		}
	}
	if err := phonon.ModelReady(phonon.Root()); err != nil {
		t.Fatalf("the bundle in WASBAS_SPEECH_DIR is not usable: %v", err)
	}
	s := wbaiServer(t, nil)
	page := wbttsOpen(t, s, "Speech", wbttsProgram)
	out := wbaiFlat(wbaiOutput(t, page, 1))
	if want := "True / True / True / True / False / True"; !strings.Contains(out, want) {
		t.Fatalf("output %q, want it to contain %q", out, want)
	}
	if bad := page.MustEval(`()=>JSON.stringify(window.failedWasBas.concat(window.fixtureErrors))`).String(); bad != "[]" {
		t.Errorf("failed requests or page errors: %s", bad)
	}
}

// wbttsOpen writes the project, opens it in a Chrome that may play audio without a gesture and starts the run.
func wbttsOpen(t *testing.T, s *Server, name, program string) *rod.Page {
	t.Helper()
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	for file, data := range map[string]string{"wasbas.json": wbnbManifest, "src/main.bas": program} {
		path := filepath.Join(dir, filepath.FromSlash(file))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPageWith(t, s, func(l *launcher.Launcher) { l.Set("autoplay-policy", "no-user-gesture-required") })
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	return page
}
```

### Checkpoint 4

- [ ] **Step 1: Format check and the skip path.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/server/wasbas_speech_browser_test.go && go test ./internal/server -run '(?i)(TestWasBasSpeechBrowser)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'`.
  Expected: no gofmt output, then `--- SKIP: TestWasBasSpeechBrowser` and `ok`.
- [ ] **Step 2: Real run (opt-in, about 1-3 minutes).** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SPEECH_DIR=C:/Users/Andi/Documents/repo/AuraGo/deploy/phonon go test ./internal/server -run '(?i)(TestWasBasSpeechBrowser)' -count=1 -timeout 15m -v 2>&1 | grep -E '^(--- |ok|FAIL)|wasbas_speech'`.
  Expected: `--- PASS: TestWasBasSpeechBrowser` and `ok`.
  - If Chrome does not start, the test skips: report that.
  - On a failure, report the message, which contains `wbnbDump`. Do not loop on fixes: report and stop.
  - The browser started by rod is closed by the test's cleanup. Stop nothing else.
- [ ] **Step 3: Check that no model file was added.** Run
  `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short --untracked-files=all | grep -E '\.(gguf|safetensors)$|tokenizer\.json|deploy/phonon'; echo "exit=$?"`.
  Expected: `exit=1`.
- [ ] **Step 4: Change analysis.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .`
  and report it.
- [ ] **Step 5: Commit.** Run
  `bash /c/disposable/wasbas/phonon-coord/p2b-commit.sh -m "test(wasbas): add the opt-in Chrome test of browser speech" -- internal/server/wasbas_speech_browser_test.go`.
  Expected: the commit lists the one file.

---

## Plan notes for the coordinator

**Changed decisions**
- **B1, one file.** The engine and playback live in `tts.js` (about 600 lines). Pipeline mode is always used; there
  is no one-worker fallback, because the gate kept the pipeline (`tools/wasbas-speech/README.md`).
- **B2, speed r.** r is measured in `tts.js` from the arrival times of the batches. The worker's `speed` field is
  per batch (`tts-worker.js:225-228`), and in pipeline mode it times only B's decoding (`tts-worker.js:309-315`).
- **B3, routing.** Routing uses the prefix test `/^wb:(ai|tts)-/` plus a computed `aiDev`/`ttsDev` name, not a table.
  `runner.js:690` now also compiles `wb_tts` modules; otherwise `opts.wasmModule` is null and the engine stays none.
- **B4, loading.** `wasbas-speech.js` is loaded with `import()`, as `wasbas-llm.js` is (`wasbas-run.js:469`). So there
  is no `module-loader.js` edit, no registration-test edit and no bundle. The status is read with `fetch`, because
  the runner's `api` helper is not needed.
- **B5, `ModelPath`.** It checks the name and the size only. The hash is checked by `ModelReady` and by the page, which
  lets the handler test serve a zero-filled `config.json` (`verifyFile`, `files.go:44-65`, would hash).
- **Voice rule (coordinator fact 1).** It is now `pickVoice` in `tts.js`, following the 4a plan lines 470-488. P2a
  lowercased the language. `""` as language becomes the voice's own language when the speak is sent.
- **Worker errors.** Kind `text` maps to error 5, for SpeechSound only; a stream line is dropped. Every other worker
  error, `failed` after the first load and `onerror` count as one abort.
- **B7.** `tts-worker.js` is unchanged.

**Expected HIGH impact (report and continue):** `checkRunnerMessage`, `suspend`, `start` and `handle` (`runner.js`);
`createRunner` and `checkIncoming` (`wasbas-run.js`); `createModelStatus`; `registerWasBasRoutes`; `main`
(`scripts/test-wasbas.mjs`). `chooseEngine` and `pickVoice` must be LOW.

**Generated files:** none. No bundle source, vendor file or manifest is touched; Task 0 Step 3 proves it.

**Stage 3 (exports) must know**
- `chooseEngine` takes the worker text from `R.ttsWorkerSource` (the text of `tts-worker.js`) when no `scriptBase`
  exists.
- `wasbas-run.js` skips the import when `o.embedded` is set, so an export must define `IDE.createSpeechSource`
  itself, for example by extending `wasbas-speech.js` with page elements. Otherwise the run gets `missing`.
- `IDE.speechUtil` exposes `SPEECH`, `engineName` and `checkStatus`. `IDE.modelsUtil.readBounded` is exported now.
- The runner message order is voices, engine, model. `tts.js` caps voices at 8 MiB, the engine at 16 MiB and the
  model at 128 MiB.

**Stage 4 (provider, demo, handbook) must know**
- The voice and language rule now matches `ttsResolve`.
- The `wb:tts-status` messages carry `reason` when the state is `failed`.
- `NarrationLevel` is 0 without an audio device.
- Narration is cut at the end of a run (`parDispose`), so demos must loop while `Narrating()`.
