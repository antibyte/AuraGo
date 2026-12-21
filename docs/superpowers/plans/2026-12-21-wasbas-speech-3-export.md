# WasBas speech P3 — exports — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A program that imports `wb_tts` speaks in every export kind: single HTML, native app, app with backend and
installed AuraGo app. A program without `wb_tts` exports exactly as today; only the random storage key differs.

**Architecture:** All new export code for speech lives in `wasbas-speech.js` under `WasBasIDE.speechExport`.
`wasbas-export.js` only calls it. Every export with speech inlines `wasbas-speech.js`. Its `boot()` runs in the
exported page before the player, so `standalone.js` stays unchanged.

The speech source has three modes:
- Single HTML and native: every file sits in the page as a base64 element.
- Backend: the two engines sit in the page; the model and the voices come from `/wb/speech/` of the app server.
- Installed app: the P2b host path, unchanged.

The page keeps one master copy of each embedded file and checks every file against `data.speech`. On the Go side,
`wbapp` checks `data.speech` against the Phonon pins when it packs and when it loads. It stores the files as
`speech/<name>` entries. `wbserver` serves them, and the export route reads them from `phonon.Root()`.

**Tech Stack:** Classic-script JS IIFEs on `window.WasBasIDE`, Go 1.x (`archive/zip`, `net/http`), Node 24 for the
unit test, `go test` for the Go and i18n checks.

---

## File structure map

| File | Batch | Change | Responsibility |
| --- | --- | --- | --- |
| `internal/wbapp/package.go` | 1 | edit | `data.speech` check, `speech/` entries, `PackApp`, `SpeechPin`, limit 41 |
| `internal/wbapp/package_speech_test.go` | 1 | new | `TestPackSpeech` (the one wbapp case of E8) |
| `internal/wbserver/server.go` | 1 | edit | `GET /wb/speech/<name>` through `serveSpeech` |
| `internal/server/wasbas_export.go` | 1 | edit | optional multipart part `speech`, read the Phonon files, `PackApp` |
| `ui/js/desktop/apps/wasbas/wasbas-speech.js` | 2 | edit | page-side source modes, `speechExport` (dialog part, assets, collect, budget, boot) |
| `ui/css/desktop-app-wasbas.css` | 2 | edit | styles of the speech fieldset |
| `ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | 2 | edit | 8 new keys each |
| `ui/js/desktop/apps/wasbas/wasbas-export.js` | 3 | edit | calls into `speechExport`, one player rewrite, `IDE.exportUtil` |
| `scripts/wasbas/test-speech-export-unit.mjs` | 3 | new | export unit test (E8) |
| `scripts/test-wasbas.mjs` | 3 | edit | line budget list and harness spawn of the new test |

Not touched: `ui/js/wasbas/standalone.js`, `ui/js/desktop/apps/wasbas/wasbas-run.js`,
`ui/js/desktop/apps/wasbas/wasbas-models.js`, `tts.js`, `tts-worker.js`, `runner.js`, bundles, `module-loader.js`.

**Batches and parallel runs.** Batch 1 (Go) shares no file with batches 2 and 3 and can run in parallel with both.
Batch 3 needs batch 2: it calls `WasBasIDE.speechExport` and uses the new language keys. Run batch 3 after the
batch 2 commit.

**Rules for every task.**
- Before a step edits a tracked file, run `git status --short -- <file>`. Expected: no output. Any output: stop and
  report. Never touch other dirty files in this checkout, for example `scripts/build-ui-bundles.js`,
  `ui/i18n_lint_test.go`, `internal/server/server.go`, `internal/server/server_routes.go`, `AGENTS.md` files and
  pixel or chess files.
- Before editing an existing function, run the impact command given in the task.
  - HIGH or CRITICAL on a symbol listed under "Expected HIGH" in the notes: report it and continue.
  - HIGH or CRITICAL on any other symbol: stop the task.
  - UNKNOWN: confirm with the scoped text search given in the task.
  - If the output says `staleness.status` is behind or diverged, run `node .gitnexus/run.cjs analyze --index-only`
    once and repeat.
- Edits are exact old/new pairs. Do the steps of a task in order: some old texts are unique only at that point.
- Model files never enter the repository, a commit or `testdata`. Tests use tiny stand-ins.
- Stop only processes you started, by PID. Nothing is pushed.

---

## Task 0: Preflight

- [ ] **Step 1: Base.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git log --oneline -40 | grep -cE '^(f814c2d13|b150d7184|551904a54) '
```

Expected: `3` (the P2b commits are in).

- [ ] **Step 2: Shared files are clean.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wbapp/package.go internal/wbserver/server.go internal/server/wasbas_export.go ui/js/desktop/apps/wasbas/wasbas-speech.js ui/js/desktop/apps/wasbas/wasbas-export.js ui/css/desktop-app-wasbas.css ui/lang/wasbas scripts/test-wasbas.mjs internal/wbapp/package_speech_test.go scripts/wasbas/test-speech-export-unit.mjs
```

Expected: no output.

- [ ] **Step 3: Proof that P3 has no generated files.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -c wasbas scripts/build-ui-bundles.js; grep -rln 'desktop-app-wasbas.css\|wasbas-speech.js\|wasbas-export.js' scripts --include=*.js --include=*.mjs; grep -c 'wasbas-speech' ui/js/desktop/core/module-loader.js
```

Expected: `0`, then no file names, then `0`. No bundle includes the files that P3 edits, so no rebuild step exists.
`wasbas-speech.js` is imported on demand, and `desktop_wasbas_registration_test.go:309-328` freezes the loader list.

- [ ] **Step 4: Lock-wait helper outside the repository.** Create `C:\disposable\wasbas\phonon-coord\p3-lockwait.sh`
  with the Write tool:

```bash
#!/usr/bin/env bash
# p3-lockwait.sh: returns once the index.lock of the AuraGo checkout has been absent for 6 s in a row.
# Never deletes the lock. Gives up after 10 minutes.
cd /c/Users/Andi/Documents/repo/AuraGo || exit 1
lock="$(git rev-parse --git-dir)/index.lock"
quiet=0
waited=0
while [ "$quiet" -lt 6 ]; do
  if [ -e "$lock" ]; then quiet=0; else quiet=$((quiet + 1)); fi
  sleep 1
  waited=$((waited + 1))
  if [ "$waited" -ge 600 ]; then echo "p3-lockwait: index.lock present for 10 minutes" >&2; exit 1; fi
done
```

- [ ] **Step 5: Check the helper.** Run:

```bash
bash -n /c/disposable/wasbas/phonon-coord/p3-lockwait.sh && bash /c/disposable/wasbas/phonon-coord/p3-lockwait.sh && echo lock-free
```

Expected: `lock-free` after about 6 s.

**Commit procedure (one commit step per batch).** Run the command given in the batch. If the helper fails with a
message that names `index.lock`, run `sleep 10` and the same command again, up to six times. Never delete the lock.
If it stays, stop and report.

---

## Batch 1 — Go: pack, load and serve speech files

### Task 1: `data.speech` and `speech/` entries in `internal/wbapp/package.go`

- [ ] **Step 1: Impact.** Run, one symbol at a time:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "parsePage" --direction upstream --repo . && node .gitnexus/run.cjs impact "PackModels" --direction upstream --repo . && node .gitnexus/run.cjs impact "LoadPackage" --direction upstream --repo .
```

All three are expected central functions. Report the risk and continue. UNKNOWN: confirm with
`grep -rn 'PackModels\|LoadPackage\|parsePage(' internal cmd --include=*.go`.

- [ ] **Step 2: Shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wbapp/package.go`.
  Expected: no output.

- [ ] **Step 3: Import.** Old:

```go
	"strings"

	"aurago/internal/wasbas/models"
)
```

New:

```go
	"strings"

	"aurago/internal/phonon"
	"aurago/internal/wasbas/models"
)
```

- [ ] **Step 4: Pins, limit and entry type.** Old:

```go
var ModelLookup = models.Lookup
```

New:

```go
var ModelLookup = models.Lookup

// SpeechModelFiles and SpeechVoiceLookup are the Phonon pins of an export with
// speech (speech P3). Tests replace them with stand-ins; do not call
// t.Parallel in such tests.
var SpeechModelFiles = phonon.ModelFiles
var SpeechVoiceLookup = phonon.Lookup

// MaxSpeechVoices is the largest voice list of an export with speech.
const MaxSpeechVoices = 32

// maxArchiveEntries: manifest, page and definition, three models, the three
// speech model files and the voices.
const maxArchiveEntries = 3 + 3 + 3 + MaxSpeechVoices

// SpeechFile is one Phonon file to pack as a stored speech/<name> entry: a
// model file of SpeechModelFiles or voices/<id>.safetensors.
type SpeechFile struct {
	Name string
	Data []byte
}
```

- [ ] **Step 5: Payload types.** Old:

```go
type pageModel struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
	Mode   string `json:"mode"`
}
```

New:

```go
type pageModel struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
	Mode   string `json:"mode"`
}

// speechPin and speechVoice are the entries of data.speech (speech P3): the
// model files of the speech module and the voices an export carries.
type speechPin struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

type speechVoice struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Language string `json:"language"`
	Size     int64  `json:"size"`
	SHA256   string `json:"sha256"`
}

type pageSpeech struct {
	Mode   string        `json:"mode"`
	Files  []speechPin   `json:"files"`
	Voices []speechVoice `json:"voices"`
}
```

- [ ] **Step 6: Package field.** Old:

```go
	Models map[string][]byte
	Hash   string
}
```

New:

```go
	Models map[string][]byte
	// Speech holds the verified Phonon files of host speech (speech P3), keyed
	// by entry name below speech/; zero-copy subslices like Models.
	Speech map[string][]byte
	Hash   string
}
```

- [ ] **Step 7: Payload field.** Old:

```go
	Models  []pageModel       `json:"models"`
	Scalar  struct {
```

New:

```go
	Models  []pageModel       `json:"models"`
	Speech  *pageSpeech       `json:"speech"`
	Scalar  struct {
```

- [ ] **Step 8: Page check.** Old:

```go
	if checkModels(payload.Models, native) != nil {
		return nil, denied
	}
	return &payload, nil
```

New:

```go
	if checkModels(payload.Models, native) != nil || checkSpeech(payload.Speech, native) != nil {
		return nil, denied
	}
	return &payload, nil
```

- [ ] **Step 9: Speech checks.** Old:

```go
func zipEntry(w *zip.Writer, name string, mode os.FileMode, b []byte, method uint16) error {
```

New:

```go
// checkSpeech validates data.speech of a page payload against the Phonon pins:
// native pages embed and backend pages use host; the files are exactly the
// speech module's model files in order; 1 to MaxSpeechVoices unique catalogue
// voices with their catalogue name, language, size and SHA-256.
func checkSpeech(s *pageSpeech, native bool) error {
	if s == nil {
		return nil
	}
	if native && s.Mode != "embed" || !native && s.Mode != "host" {
		return denied
	}
	files := SpeechModelFiles()
	if len(files) == 0 || len(s.Files) != len(files) {
		return denied
	}
	for i, f := range files {
		if s.Files[i] != (speechPin{f.Name, f.Size, f.SHA256}) {
			return denied
		}
	}
	if len(s.Voices) < 1 || len(s.Voices) > MaxSpeechVoices {
		return denied
	}
	seen := map[string]bool{}
	for _, v := range s.Voices {
		pin, ok := SpeechVoiceLookup(v.ID)
		if !ok || seen[v.ID] || v != (speechVoice{pin.ID, pin.Name, pin.Language, pin.Size, pin.SHA256}) {
			return denied
		}
		seen[v.ID] = true
	}
	return nil
}

// SpeechPin returns the pin of one speech entry: a model file of
// SpeechModelFiles or voices/<id>.safetensors of a catalogue voice. Every
// other name has no pin.
func SpeechPin(name string) (phonon.File, bool) {
	if rest, isVoice := strings.CutPrefix(name, "voices/"); isVoice {
		id, hasSuffix := strings.CutSuffix(rest, ".safetensors")
		v, found := SpeechVoiceLookup(id)
		if !hasSuffix || !found || v.ID != id {
			return phonon.File{}, false
		}
		return phonon.File{Name: name, Size: v.Size, SHA256: v.SHA256}, true
	}
	for _, f := range SpeechModelFiles() {
		if f.Name == name {
			return f, true
		}
	}
	return phonon.File{}, false
}

// matchSpeech requires that host-mode data.speech and the packed speech files
// are the same set (the model files and voices/<id>.safetensors of every listed
// voice), each with its pinned size and digest. Without host speech there are
// no speech files.
func matchSpeech(s *pageSpeech, files []SpeechFile) error {
	want := map[string]bool{}
	if s != nil && s.Mode == "host" {
		for _, f := range s.Files {
			want[f.Name] = true
		}
		for _, v := range s.Voices {
			want["voices/"+v.ID+".safetensors"] = true
		}
	}
	seen := map[string]bool{}
	for _, f := range files {
		pin, ok := SpeechPin(f.Name)
		if !ok || seen[f.Name] || !want[f.Name] || int64(len(f.Data)) != pin.Size || Digest(f.Data) != pin.SHA256 {
			return denied
		}
		seen[f.Name] = true
	}
	if len(seen) != len(want) {
		return denied
	}
	return nil
}

func zipEntry(w *zip.Writer, name string, mode os.FileMode, b []byte, method uint16) error {
```

- [ ] **Step 10: `PackApp`.** Old:

```go
func Pack(page []byte, d Definition) ([]byte, error) { return PackModels(page, d, nil) }

// PackModels packs a backend page, its private definition and up to three
// verified AI model files as stored models/<name>.cact entries.
func PackModels(page []byte, d Definition, files []ModelFile) ([]byte, error) {
	payload, e := parsePage(page, false)
	if e != nil || matchModels(payload.Models, files) != nil {
		return nil, denied
	}
```

New:

```go
func Pack(page []byte, d Definition) ([]byte, error) { return PackApp(page, d, nil, nil) }

// PackModels packs a backend page, its private definition and up to three
// verified AI model files as stored models/<name>.cact entries.
func PackModels(page []byte, d Definition, files []ModelFile) ([]byte, error) {
	return PackApp(page, d, files, nil)
}

// PackApp packs like PackModels and adds the verified Phonon files of host
// speech (speech P3) as stored speech/<name> entries.
func PackApp(page []byte, d Definition, files []ModelFile, speech []SpeechFile) ([]byte, error) {
	payload, e := parsePage(page, false)
	if e != nil || matchModels(payload.Models, files) != nil || matchSpeech(payload.Speech, speech) != nil {
		return nil, denied
	}
```

- [ ] **Step 11: Manifest digests.** Old:

```go
	for _, f := range files {
		m.Files["models/"+f.Name+".cact"] = Digest(f.Data)
	}
```

New:

```go
	for _, f := range files {
		m.Files["models/"+f.Name+".cact"] = Digest(f.Data)
	}
	for _, f := range speech {
		m.Files["speech/"+f.Name] = Digest(f.Data)
	}
```

- [ ] **Step 12: Stored entries.** Old:

```go
	for _, f := range files {
		if e = zipEntry(w, "models/"+f.Name+".cact", 0600, f.Data, zip.Store); e != nil {
			return nil, e
		}
	}
```

New:

```go
	for _, f := range files {
		if e = zipEntry(w, "models/"+f.Name+".cact", 0600, f.Data, zip.Store); e != nil {
			return nil, e
		}
	}
	for _, f := range speech {
		if e = zipEntry(w, "speech/"+f.Name, 0600, f.Data, zip.Store); e != nil {
			return nil, e
		}
	}
```

- [ ] **Step 13: Entry count.** Old:

```go
	if e != nil || len(archive.File) < 3 || len(archive.File) > 6 {
```

New:

```go
	if e != nil || len(archive.File) < 3 || len(archive.File) > maxArchiveEntries {
```

- [ ] **Step 14: Limits and map.** Old:

```go
	limits := map[string]int{"manifest.json": 4096, "public/index.html": MaxPage, "private/app.json": 12 << 20}
	mods := map[string][]byte{}
```

New:

```go
	// The manifest lists up to 41 digests (speech P3), so its limit is 16 KiB.
	limits := map[string]int{"manifest.json": 16 << 10, "public/index.html": MaxPage, "private/app.json": 12 << 20}
	mods := map[string][]byte{}
	speech := map[string][]byte{}
```

- [ ] **Step 15: Read `speech/` entries.** Old:

```go
			mods[name] = data[off : off+pin.Size : off+pin.Size]
			continue
		}
```

New:

```go
			mods[name] = data[off : off+pin.Size : off+pin.Size]
			continue
		}
		if strings.HasPrefix(f.Name, "speech/") {
			name := strings.TrimPrefix(f.Name, "speech/")
			pin, ok := SpeechPin(name)
			if !ok || speech[name] != nil || f.Method != zip.Store || !f.Mode().IsRegular() ||
				f.UncompressedSize64 != uint64(pin.Size) || f.CompressedSize64 != uint64(pin.Size) {
				return nil, denied
			}
			off, e := f.DataOffset()
			if e != nil || off < 0 || off+pin.Size > int64(len(data)) {
				return nil, denied
			}
			speech[name] = data[off : off+pin.Size : off+pin.Size]
			continue
		}
```

- [ ] **Step 16: Manifest count.** Old:

```go
	if json.Unmarshal(entries["manifest.json"], &m) != nil || m.Version != 1 || len(m.Files) != 2+len(mods) {
```

New:

```go
	if json.Unmarshal(entries["manifest.json"], &m) != nil || m.Version != 1 || len(m.Files) != 2+len(mods)+len(speech) {
```

- [ ] **Step 17: Entry digests.** Old:

```go
	for name, b := range mods {
		pin, _ := ModelLookup(name)
		if d := Digest(b); d != m.Files["models/"+name+".cact"] || d != pin.SHA256 {
			return nil, denied
		}
	}
```

New:

```go
	for name, b := range mods {
		pin, _ := ModelLookup(name)
		if d := Digest(b); d != m.Files["models/"+name+".cact"] || d != pin.SHA256 {
			return nil, denied
		}
	}
	for name, b := range speech {
		pin, _ := SpeechPin(name)
		if d := Digest(b); d != m.Files["speech/"+name] || d != pin.SHA256 {
			return nil, denied
		}
	}
```

- [ ] **Step 18: Match at load.** Old:

```go
	if matchModels(payload.Models, files) != nil {
		return nil, denied
	}
	p.Assets = payload.Assets
	p.Models = mods
	return p, nil
```

New:

```go
	speechFiles := make([]SpeechFile, 0, len(speech))
	for name, b := range speech {
		speechFiles = append(speechFiles, SpeechFile{name, b})
	}
	if matchModels(payload.Models, files) != nil || matchSpeech(payload.Speech, speechFiles) != nil {
		return nil, denied
	}
	p.Assets = payload.Assets
	p.Models = mods
	p.Speech = speech
	return p, nil
```

- [ ] **Step 19: Format and build.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -w internal/wbapp/package.go && gofmt -l internal/wbapp && go build ./internal/wbapp ./cmd/wasbas-server
```

Expected: no output. Building two packages writes no binary into the repository.

### Task 2: `TestPackSpeech` in `internal/wbapp/package_speech_test.go`

The case goes into a new file because `internal/wbapp/package_test.go` does not exist. It reuses `handPack`,
`handEntry` and `load` from `package_models_test.go`.

- [ ] **Step 1: New file is absent.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && test ! -e internal/wbapp/package_speech_test.go && echo absent
```

Expected: `absent`.

- [ ] **Step 2: Create `internal/wbapp/package_speech_test.go`.**

```go
package wbapp

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"aurago/internal/phonon"
)

// speechStandIns swaps the Phonon pins for tiny stand-ins (three model files,
// two voices) and returns their bytes by entry name. Tests that use it must not
// run in parallel.
func speechStandIns(t *testing.T) map[string][]byte {
	t.Helper()
	data := map[string][]byte{
		"model.q8.gguf":           bytes.Repeat([]byte{1, 2, 3}, 32),
		"tokenizer.json":          []byte(`{"t":1}`),
		"config.json":             []byte(`{"c":2}`),
		"voices/zoey.safetensors": bytes.Repeat([]byte{4}, 40),
		"voices/max.safetensors":  bytes.Repeat([]byte{5}, 41),
	}
	voices := map[string]phonon.Voice{
		"zoey": {ID: "zoey", Name: "Zoey", Language: "en", Size: 40, SHA256: Digest(data["voices/zoey.safetensors"])},
		"max":  {ID: "max", Name: "Max", Language: "de", Size: 41, SHA256: Digest(data["voices/max.safetensors"])},
	}
	oldFiles, oldLookup := SpeechModelFiles, SpeechVoiceLookup
	t.Cleanup(func() { SpeechModelFiles, SpeechVoiceLookup = oldFiles, oldLookup })
	SpeechModelFiles = func() []phonon.File {
		out := []phonon.File{}
		for _, name := range []string{"model.q8.gguf", "tokenizer.json", "config.json"} {
			out = append(out, phonon.File{Name: name, Size: int64(len(data[name])), SHA256: Digest(data[name])})
		}
		return out
	}
	SpeechVoiceLookup = func(id string) (phonon.Voice, bool) {
		v, ok := voices[id]
		return v, ok
	}
	return data
}

// speechPage builds a page whose payload carries data.speech in mode for the
// given voices.
func speechPage(native bool, mode string, ids ...string) []byte {
	s := pageSpeech{Mode: mode}
	for _, f := range SpeechModelFiles() {
		s.Files = append(s.Files, speechPin{f.Name, f.Size, f.SHA256})
	}
	for _, id := range ids {
		v, _ := SpeechVoiceLookup(id)
		s.Voices = append(s.Voices, speechVoice{v.ID, v.Name, v.Language, v.Size, v.SHA256})
	}
	raw, _ := json.Marshal(s)
	return []byte(fmt.Sprintf(`%s{"backend":%t,"native":%t,"assets":{},"scalar":{"wasm_b64":"AGFzbQEAAAA=","imports":[]},"speech":%s}</script>`,
		packageMarker, !native, native, raw))
}

func speechFiles(data map[string][]byte, names ...string) []SpeechFile {
	out := []SpeechFile{}
	for _, name := range names {
		out = append(out, SpeechFile{name, data[name]})
	}
	return out
}

func TestPackSpeech(t *testing.T) {
	data := speechStandIns(t)
	all := []string{"model.q8.gguf", "tokenizer.json", "config.json", "voices/zoey.safetensors", "voices/max.safetensors"}
	page := speechPage(false, "host", "zoey", "max")

	t.Run("round trip", func(t *testing.T) {
		raw, err := PackApp(page, Definition{}, nil, speechFiles(data, all...))
		if err != nil {
			t.Fatal(err)
		}
		p, err := load(raw)
		if err != nil {
			t.Fatal(err)
		}
		if len(p.Speech) != len(all) {
			t.Fatalf("%d speech entries, want %d", len(p.Speech), len(all))
		}
		for _, name := range all {
			if !bytes.Equal(p.Speech[name], data[name]) {
				t.Fatalf("%s differs", name)
			}
		}
		z, _ := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
		for _, f := range z.File {
			if strings.HasPrefix(f.Name, "speech/") && f.Method != zip.Store {
				t.Fatalf("%s is not stored", f.Name)
			}
		}
	})
	t.Run("pack refuses a flipped byte and a missing voice", func(t *testing.T) {
		bad := speechFiles(data, all...)
		bad[3].Data = append([]byte(nil), bad[3].Data...)
		bad[3].Data[0] ^= 1
		if _, err := PackApp(page, Definition{}, nil, bad); err == nil {
			t.Fatal("changed voice accepted")
		}
		if _, err := PackApp(page, Definition{}, nil, speechFiles(data, all[:4]...)); err == nil {
			t.Fatal("pack without a listed voice accepted")
		}
	})
	t.Run("load refuses an entry that differs from the manifest", func(t *testing.T) {
		build := func(changed bool) []byte {
			entries := []handEntry{}
			digests := map[string]string{}
			for _, name := range all {
				b := data[name]
				digests["speech/"+name] = Digest(b)
				if changed && name == "config.json" {
					b = []byte(`{"c":3}`)
				}
				entries = append(entries, handEntry{"speech/" + name, b, zip.Store})
			}
			return handPack(t, page, entries, digests)
		}
		if _, err := load(build(false)); err != nil {
			t.Fatalf("hand-built speech pack refused: %v", err)
		}
		if _, err := load(build(true)); err == nil {
			t.Fatal("changed speech entry accepted")
		}
	})
	t.Run("native pages embed listed voices", func(t *testing.T) {
		if _, err := NativeImports(speechPage(true, "embed", "zoey")); err != nil {
			t.Fatalf("native embed refused: %v", err)
		}
		for _, bad := range [][]byte{speechPage(true, "host", "zoey"), speechPage(true, "embed"), speechPage(true, "embed", "zoey", "zoey")} {
			if _, err := NativeImports(bad); err == nil {
				t.Fatal("bad native speech accepted")
			}
		}
	})
}
```

- [ ] **Step 3: Run the wbapp tests.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -w internal/wbapp/package_speech_test.go && gofmt -l internal/wbapp && go test ./internal/wbapp -run '(?i)(TestPackSpeech|TestPackModels|TestNativeModels)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```

Expected: no gofmt output, then `--- PASS: TestPackSpeech`, `--- PASS: TestPackModels` and `--- PASS: TestNativeModels`,
then `ok  	aurago/internal/wbapp`.

### Task 3: `/wb/speech/` in `internal/wbserver/server.go`

- [ ] **Step 1: Impact.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "ServeHTTP" --direction upstream --repo .
```

This is the `Handler.ServeHTTP` of `internal/wbserver/server.go`, an expected central function: report and continue.
If the name is ambiguous or UNKNOWN, confirm with `grep -rn 'wbserver.New\|\.ServeHTTP(' cmd/wasbas-server internal/wbserver`.

- [ ] **Step 2: Shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wbserver/server.go`.
  Expected: no output.

- [ ] **Step 3: Route.** Old:

```go
	if (r.Method == http.MethodGet || r.Method == http.MethodHead) && strings.HasPrefix(r.URL.Path, "/wb/models/") {
		h.serveModel(w, r)
		return
	}
```

New:

```go
	if (r.Method == http.MethodGet || r.Method == http.MethodHead) && strings.HasPrefix(r.URL.Path, "/wb/models/") {
		h.serveModel(w, r)
		return
	}
	if (r.Method == http.MethodGet || r.Method == http.MethodHead) && strings.HasPrefix(r.URL.Path, "/wb/speech/") {
		h.serveSpeech(w, r)
		return
	}
```

- [ ] **Step 4: Handler.** Old:

```go
func (h *Handler) info(s *session) wbapp.Info {
```

New:

```go
// serveSpeech serves one Phonon file of the loaded pack (speech P3): a model
// file or voices/<id>.safetensors. Only keys of the pack's Speech are served,
// as zero-copy slices of the archive, like serveModel.
func (h *Handler) serveSpeech(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/wb/speech/")
	data, ok := h.app.Speech[name]
	pin, pinOK := wbapp.SpeechPin(name)
	if !ok || !pinOK {
		http.NotFound(w, r)
		return
	}
	// Not every ResponseWriter supports deadlines (tests); ignore that error.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(10 * time.Minute))
	head := w.Header()
	head.Set("Content-Type", "application/octet-stream")
	head.Set("Cache-Control", "no-store")
	head.Set("X-Content-Type-Options", "nosniff")
	head.Set("ETag", `"`+pin.SHA256+`"`)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

func (h *Handler) info(s *session) wbapp.Info {
```

- [ ] **Step 5: Format and existing tests.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/wbserver && go test ./internal/wbserver -run '(?i)(TestModelsRoute|TestSecurityGates)' -count=1
```

Expected: no gofmt output, then `ok  	aurago/internal/wbserver`.

### Task 4: Speech part of `POST /api/wasbas/export` (`internal/server/wasbas_export.go`)

- [ ] **Step 1: Impact.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "handleWasBasExport" --direction upstream --repo .
```

This is an expected central function: report and continue. UNKNOWN: confirm with
`grep -rn 'handleWasBasExport' internal/server`.

- [ ] **Step 2: Shared file and free names.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/server/wasbas_export.go; grep -rn 'writeWasBasModelMissing\|validWasBasExportVoices\|wasbasExportSpeech' internal/server
```

Expected: no output from either command.

- [ ] **Step 3: Import.** Old:

```go
	"aurago/internal/config"
	"aurago/internal/security"
```

New:

```go
	"aurago/internal/config"
	"aurago/internal/phonon"
	"aurago/internal/security"
```

- [ ] **Step 4: Limit.** Old:

```go
const wasbasExportModelsLimit = 256
```

New:

```go
const wasbasExportModelsLimit = 256

// wasbasExportSpeechLimit bounds the "speech" part: a JSON array of up to wbapp.MaxSpeechVoices catalogue voice IDs.
const wasbasExportSpeechLimit = 2048
```

- [ ] **Step 5: Helpers.** Old:

```go
func handleWasBasExport(s *Server) http.HandlerFunc {
```

New:

```go
// validWasBasExportVoices parses the "speech" part (speech P3): a JSON array of 1 to wbapp.MaxSpeechVoices unique
// catalogue voice IDs. Nothing is opened here; an ID never becomes a path by itself.
func validWasBasExportVoices(raw []byte, out *[]string) bool {
	var list []string
	if json.Unmarshal(raw, &list) != nil || len(list) < 1 || len(list) > wbapp.MaxSpeechVoices {
		return false
	}
	seen := map[string]bool{}
	for _, id := range list {
		if _, ok := wbapp.SpeechVoiceLookup(id); !ok || seen[id] {
			return false
		}
		seen[id] = true
	}
	*out = list
	return true
}

// wasbasExportSpeechFiles reads the Phonon model files and the listed voices from phonon.Root() and the data
// directory. Every file must have its pinned size and SHA-256; anything else counts as missing.
func wasbasExportSpeechFiles(dataDir string, voices []string) ([]wbapp.SpeechFile, error) {
	root := phonon.Root()
	var out []wbapp.SpeechFile
	readPinned := func(name, path string) error {
		pin, ok := wbapp.SpeechPin(name)
		if !ok {
			return errWasBasModelMissing
		}
		f, e := os.Open(path)
		if e != nil {
			return errWasBasModelMissing
		}
		defer f.Close()
		data, e := io.ReadAll(io.LimitReader(f, pin.Size+1))
		if e != nil || int64(len(data)) != pin.Size || wbapp.Digest(data) != pin.SHA256 {
			return errWasBasModelMissing
		}
		out = append(out, wbapp.SpeechFile{Name: name, Data: data})
		return nil
	}
	for _, f := range wbapp.SpeechModelFiles() {
		path, _, e := phonon.ModelPath(root, f.Name)
		if e != nil || readPinned(f.Name, path) != nil {
			return nil, errWasBasModelMissing
		}
	}
	for _, id := range voices {
		path, e := phonon.VoicePath(root, dataDir, id)
		if e != nil || readPinned("voices/"+id+".safetensors", path) != nil {
			return nil, errWasBasModelMissing
		}
	}
	return out, nil
}

// writeWasBasModelMissing answers 409 {"error":"model_missing","name":name}: a model the export needs (or phonon,
// the speech files) is not on this server.
func writeWasBasModelMissing(w http.ResponseWriter, name string) {
	body, _ := json.Marshal(map[string]string{"error": "model_missing", "name": name})
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(409)
	_, _ = w.Write(body)
}

func handleWasBasExport(s *Server) http.HandlerFunc {
```

- [ ] **Step 6: Body limit.** Old:

```go
		r.Body = http.MaxBytesReader(w, r.Body, wbapp.MaxPage+wasbasProjectBodyLimit+4096)
```

New:

```go
		r.Body = http.MaxBytesReader(w, r.Body, wbapp.MaxPage+wasbasProjectBodyLimit+8192)
```

- [ ] **Step 7: Optional parts.** Old:

```go
		page := read("page", wbapp.MaxPage)
		var names []string
		part, e := reader.NextPart()
		if e == nil {
			// The optional part "models" follows the page.
			if part.FormName() != "models" {
				writeWasBasError(w, 400, "invalid_export", "")
				return
			}
			raw, re := io.ReadAll(io.LimitReader(part, wasbasExportModelsLimit+1))
			if re != nil || len(raw) > wasbasExportModelsLimit || !validWasBasExportModels(raw, &names) {
				writeWasBasError(w, 400, "invalid_models", "")
				return
			}
			_, e = reader.NextPart()
		}
		if e != io.EOF {
```

New:

```go
		page := read("page", wbapp.MaxPage)
		var names, voices []string
		part, e := reader.NextPart()
		if e == nil && part.FormName() == "models" {
			// The optional part "models" follows the page.
			raw, re := io.ReadAll(io.LimitReader(part, wasbasExportModelsLimit+1))
			if re != nil || len(raw) > wasbasExportModelsLimit || !validWasBasExportModels(raw, &names) {
				writeWasBasError(w, 400, "invalid_models", "")
				return
			}
			part, e = reader.NextPart()
		}
		if e == nil && part.FormName() == "speech" {
			// The optional part "speech" (the voice IDs of an export with speech, speech P3) follows the models.
			raw, re := io.ReadAll(io.LimitReader(part, wasbasExportSpeechLimit+1))
			if re != nil || len(raw) > wasbasExportSpeechLimit || !validWasBasExportVoices(raw, &voices) {
				writeWasBasError(w, 400, "invalid_speech", "")
				return
			}
			_, e = reader.NextPart()
		}
		if e != io.EOF {
```

An unknown part, or a second `models` part, still ends in `invalid_export`.

- [ ] **Step 8: Read and pack.** Old:

```go
		var modelFiles []wbapp.ModelFile
		for _, name := range names {
			data, e := s.wasbasExportModelBytes(cfg, name)
			if e != nil {
				body, _ := json.Marshal(map[string]string{"error": "model_missing", "name": name})
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.Header().Set("Cache-Control", "no-store")
				w.WriteHeader(409)
				_, _ = w.Write(body)
				return
			}
			modelFiles = append(modelFiles, wbapp.ModelFile{Name: name, Data: data})
		}
		pack, e := wbapp.PackModels(page, d, modelFiles)
```

New:

```go
		var modelFiles []wbapp.ModelFile
		for _, name := range names {
			data, e := s.wasbasExportModelBytes(cfg, name)
			if e != nil {
				writeWasBasModelMissing(w, name)
				return
			}
			modelFiles = append(modelFiles, wbapp.ModelFile{Name: name, Data: data})
		}
		var speechFiles []wbapp.SpeechFile
		if len(voices) > 0 {
			if speechFiles, e = wasbasExportSpeechFiles(cfg.Directories.DataDir, voices); e != nil {
				writeWasBasModelMissing(w, "phonon")
				return
			}
		}
		pack, e := wbapp.PackApp(page, d, modelFiles, speechFiles)
```

- [ ] **Step 9: Format, build and existing tests.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/server/wasbas_export.go && go build ./internal/server ./cmd/wasbas-server && go test ./internal/server -run '(?i)(TestWasBasExportModels|TestWasBasExportReadDeadline|TestWasBasSpeechFileNames)' -count=1
```

Expected: no gofmt output, then `ok  	aurago/internal/server`.

### Checkpoint 1

- [ ] **Step 1: Format and builds.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/wbapp internal/wbserver internal/server/wasbas_export.go && go build ./internal/wbapp ./internal/wbserver ./internal/server ./cmd/wasbas-server
```

Expected: no output.

- [ ] **Step 2: Tests.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wbapp -count=1 && go test ./internal/wbserver -run '(?i)(TestModelsRoute|TestSecurityGates)' -count=1 && go test ./internal/server -run '(?i)(TestWasBasExportModels|TestWasBasExportReadDeadline)' -count=1
```

Expected: three `ok` lines.

- [ ] **Step 3: Change analysis.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Report the result. If it says `partial` or `truncated`, run it again until it does not. Changes outside the four
batch files belong to other sessions: name them, but do not commit them.

- [ ] **Step 4: Commit.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/phonon-coord/p3-lockwait.sh && bash /c/disposable/wasbas/phonon-coord/commit-paths.sh -m "feat(wasbas): pack and serve the Phonon files of backend exports" -- internal/wbapp/package.go internal/wbapp/package_speech_test.go internal/wbserver/server.go internal/server/wasbas_export.go
```

Expected: a commit that lists the four files. On an index.lock error, follow the commit procedure in Task 0.

---

## Batch 2 — page side and dialog part (`wasbas-speech.js`, CSS, languages)

### Task 5: Export modes and `speechExport` in `wasbas-speech.js`

- [ ] **Step 1: Impact.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "createSpeechSource" --direction upstream --repo .
```

This is an expected central function: report and continue. UNKNOWN: confirm with
`grep -rn 'createSpeechSource' ui/js scripts`. Expected hits: `wasbas-run.js` and `wasbas-speech.js` only.

- [ ] **Step 2: Shared file.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/desktop/apps/wasbas/wasbas-speech.js
```

Expected: no output.

- [ ] **Step 3: Header.** Old:

```js
// The IDE keeps no master copy. wasbas-run.js imports this file on demand; it publishes WasBasIDE.createSpeechSource
// and WasBasIDE.speechUtil.
```

New:

```js
// The IDE keeps no master copy. wasbas-run.js imports this file on demand; it publishes WasBasIDE.createSpeechSource
// and WasBasIDE.speechUtil. Speech P3 (exports, spec 5 and 6) adds WasBasIDE.speechExport: the speech part of the
// export dialog, the files an export carries, and boot(), which runs in an exported page (this file is inlined
// there). An exported page keeps one master copy of each embedded file and checks every file against data.speech.
```

- [ ] **Step 4: Constants.** Old:

```js
    const VOICE_MAX = 8 * 1048576;
```

New:

```js
    const VOICE_MAX = 8 * 1048576;
    // Exports (speech P3): the backend route of the app's server, the readers' URLs and the dialog's limits.
    const WB_URL = '/wb/speech/';
    const RUNTIME_URL = '/js/wasbas/runtime/';
    const SELF_URL = '/js/desktop/apps/wasbas/wasbas-speech.js';
    const LICENCE_URL = 'https://creativecommons.org/licenses/by-nc/4.0/';
    const ENGINE_FILES = ['wasbas-speech.wasm', 'wasbas-speech-relaxed.wasm'];
    const ENGINE_BYTES = ENGINE_FILES.reduce((n, name) => n + SPEECH.files[name].size, 0);
    const EXPORT_VOICES_MAX = 32; // wbapp.MaxSpeechVoices
    const ARCHIVE_MAX = 232 * 1048576; // wbapp.MaxArchive
    const PAGE_OVERHEAD = 4 * 1048576; // wasbas-models.js PAGE_OVERHEAD
    const mb = n => Math.round(n / 1048576) + ' MB';
    let pageDefaults = null; // set by boot() in an exported page
```

- [ ] **Step 5: Source options.** Old:

```js
    // createSpeechSource({status, fetch, caches, subtle}) → {start(runId, post), stop()}. status is the model line of
    // createModelStatus; fetch, caches and subtle are test seams.
    function createSpeechSource(options) {
        const o = options || {};
```

New:

```js
    // createSpeechSource({status, fetch, caches, subtle, payload, backend, page}) → {start(runId, post), stop()}. status
    // is the model line of createModelStatus; fetch, caches and subtle are test seams. In an exported page (speech P3)
    // boot() sets payload (data.speech, used instead of the status route), page (its wb-speech-* elements) and backend
    // (the files that are not in the page come from /wb/speech/ of the app's server) for every source.
    function createSpeechSource(options) {
        const o = Object.assign({}, pageDefaults, options);
```

- [ ] **Step 6: Payload and master copy.** Old:

```js
        const subtle = o.subtle;
        let current = null;
        let storePromise = null;
```

New:

```js
        const subtle = o.subtle;
        let current = null;
        let storePromise = null;
        const payload = o.payload || null;
        // One master copy per embedded file (spec 4.7): decoded on first use, its element emptied, a copy per run.
        const master = new Map();
```

- [ ] **Step 7: Reader of embedded files.** Old:

```js
        async function toCache(store, pin, bytes) {
            if (!store) return;
            try {
                await store.put(CACHE_KEY + pin.sha256, new Response(bytes.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
            } catch (err) { /* a full or refused cache is not an error */ }
        }
```

New:

```js
        async function toCache(store, pin, bytes) {
            if (!store) return;
            try {
                await store.put(CACHE_KEY + pin.sha256, new Response(bytes.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
            } catch (err) { /* a full or refused cache is not an error */ }
        }
        // fromPage(id, pin) → a copy of an embedded file, null when its element is bad (length, base64, size or
        // SHA-256), or undefined when the page does not hold it. The element is emptied when it is first read; the
        // map keeps the promise, so a second run that starts meanwhile waits for the same decode.
        async function fromPage(id, pin) {
            if (!payload || !o.page) return undefined;
            if (!master.has(id)) {
                const el = o.page.getElementById(id);
                if (!el) return undefined;
                const text = el.textContent;
                el.textContent = '';
                master.set(id, (async () => {
                    const bytes = IDE.modelsUtil.decodeBase64(text, pin.size);
                    return bytes && await verified(bytes.buffer, pin.sha256) ? bytes.buffer : null;
                })());
            }
            const kept = await master.get(id);
            return kept ? kept.slice(0) : null;
        }
```

- [ ] **Step 8: Status from the payload.** Old:

```js
            let info = null;
            try {
                const res = await doFetch(STATUS_URL, { credentials: 'same-origin', cache: 'no-store', signal });
                info = res && res.status === 200 ? checkStatus(await res.json()) : null;
            } catch (err) {
                info = null;
            }
```

New:

```js
            let info = null;
            try {
                if (payload) info = checkStatus({ state: 'ready', files: payload.files, voices: payload.voices });
                else {
                    const res = await doFetch(STATUS_URL, { credentials: 'same-origin', cache: 'no-store', signal });
                    info = res && res.status === 200 ? checkStatus(await res.json()) : null;
                }
            } catch (err) {
                info = null;
            }
```

- [ ] **Step 9: Page first, then cache and route.** Old:

```js
            const one = async (url, pin) => {
                if (!live()) return null;
                let bytes = await fromCache(store, pin);
```

New:

```js
            // In an exported page the files come from its elements first; url is '' where the page must hold them.
            const voiceURL = v => !payload ? FILE_URL + 'voice=' + encodeURIComponent(v.id) :
                o.backend ? WB_URL + 'voices/' + encodeURIComponent(v.id) + '.safetensors' : '';
            const fileURL = name => !payload ? FILE_URL + 'name=' + encodeURIComponent(name) :
                o.backend ? WB_URL + encodeURIComponent(name) : '';
            const one = async (url, pin, id) => {
                if (!live()) return null;
                const kept = await fromPage(id, pin);
                if (!live()) return null;
                if (kept === null || (kept === undefined && !url)) {
                    fail(kept === null ? 'checksum' : 'missing');
                    return null;
                }
                let bytes = kept || await fromCache(store, pin);
```

- [ ] **Step 10: Voice call.** Old:

```js
                const bytes = await one(FILE_URL + 'voice=' + encodeURIComponent(v.id), v);
```

New:

```js
                const bytes = await one(voiceURL(v), v, 'wb-speech-voice-' + v.id);
```

- [ ] **Step 11: Engine call.** Old:

```js
            const wasm = await one(VENDOR_URL + engine, enginePin);
```

New:

```js
            const wasm = await one(payload ? '' : VENDOR_URL + engine, enginePin, 'wb-speech-' + engine);
```

- [ ] **Step 12: Model call.** Old:

```js
                const bytes = await one(FILE_URL + 'name=' + encodeURIComponent(name), info.files[name]);
```

New:

```js
                const bytes = await one(fileURL(name), info.files[name], 'wb-speech-' + name);
```

- [ ] **Step 13: Export functions and publication.** Old:

```js
    IDE.createSpeechSource = createSpeechSource;
    IDE.speechUtil = { SPEECH, engineName, checkStatus };
})();
```

New:

```js
    // budget(kind, models, embedModels, assetBytes, dataBytes) → {size, max, blocked}. size estimates the page (html,
    // native: everything base64) or the server package (backend: the page with the engines, plus the raw model and
    // speech entries); max is 128 MiB for native, 232 MiB for backend and 0 (no cap) for html.
    function budget(kind, models, embedModels, assetBytes, dataBytes) {
        const util = IDE.modelsUtil;
        const cactus = models.length > 0 && embedModels;
        const engines = Math.ceil(ENGINE_BYTES * 4 / 3);
        const assets = Math.ceil((assetBytes || 0) * 4 / 3);
        let size;
        if (kind === 'backend') size = assets + PAGE_OVERHEAD + engines + (cactus ? util.modelSize(models) : 0) + dataBytes;
        else size = (cactus ? util.embedEstimate(models, assetBytes) : assets + PAGE_OVERHEAD) + engines + Math.ceil(dataBytes * 4 / 3);
        const max = kind === 'native' ? util.NATIVE_MAX : kind === 'backend' ? ARCHIVE_MAX : 0;
        return { size, max, blocked: max > 0 && size > max };
    }

    // exportAssets({text, bytes, subtle}) reads what every page with speech carries (spec 5): the worker script
    // (tts-worker.js), this file (the page side), the notice and both engine variants as base64 (the page picks one at
    // run time). The notice and the engines are checked against SPEECH; text(url) and bytes(url) are the exporter's
    // readers.
    async function exportAssets(o) {
        const pinned = async name => {
            const buf = await o.bytes(VENDOR_URL + name);
            const pin = SPEECH.files[name];
            if (buf.byteLength !== pin.size || !await IDE.modelsUtil.verify(buf, pin.sha256, o.subtle)) throw new Error(name);
            return buf;
        };
        const [worker, script, notice, ...engines] = await Promise.all([o.text(RUNTIME_URL + 'tts-worker.js'), o.text(SELF_URL),
            pinned('wasbas-speech-LICENSES.txt'), ...ENGINE_FILES.map(name => pinned(name))]);
        const elements = {};
        for (let i = 0; i < ENGINE_FILES.length; i++) {
            elements['wb-speech-' + ENGINE_FILES[i]] = await IDE.modelsUtil.toBase64(new Uint8Array(engines[i]));
        }
        return { worker, script, licenses: new TextDecoder().decode(notice), elements };
    }

    // collect(info, ids, {backend, signal, fetch, subtle, progress, t}) → {payload, elements}. info is a checkStatus
    // answer, ids the ticked voices. payload becomes data.speech: mode embed (the page holds every file) or host (the
    // server reads the files itself and packs them; only the engines are in the page). For embed every file is read
    // from this AuraGo server, checked against its pin and turned into base64.
    async function collect(info, ids, o) {
        const voices = info.voices.filter(v => ids.includes(v.id));
        if (!voices.length || voices.length > EXPORT_VOICES_MAX) throw new Error(o.t('wasbas.export.speech_missing'));
        const payload = {
            mode: o.backend ? 'host' : 'embed',
            files: MODEL_FILES.map(name => ({ name, size: info.files[name].size, sha256: info.files[name].sha256 })),
            voices: voices.map(v => ({ id: v.id, name: v.name, language: v.language, size: v.size, sha256: v.sha256 })),
        };
        const elements = {};
        if (o.backend) return { payload, elements };
        const doFetch = o.fetch || ((...args) => globalThis.fetch(...args));
        const list = voices.map(v => [FILE_URL + 'voice=' + encodeURIComponent(v.id), v, 'wb-speech-voice-' + v.id])
            .concat(MODEL_FILES.map(name => [FILE_URL + 'name=' + encodeURIComponent(name), info.files[name], 'wb-speech-' + name]));
        const total = list.reduce((n, item) => n + item[1].size, 0);
        let done = 0;
        for (const [url, pin, id] of list) {
            const res = await doFetch(url, { credentials: 'same-origin', cache: 'no-store', signal: o.signal });
            if (!res || res.status !== 200) {
                throw new Error(res && res.status === 404 ? o.t('wasbas.export.speech_missing') : o.t('wasbas.models.failed', { name: NAME }));
            }
            const base = done;
            const got = await IDE.modelsUtil.readBounded(res, pin.size, n => o.progress && o.progress(base + n, total));
            if (!got.bytes || !await IDE.modelsUtil.verify(got.bytes, pin.sha256, o.subtle)) {
                throw new Error(o.t('wasbas.models.failed', { name: NAME }));
            }
            elements[id] = await IDE.modelsUtil.toBase64(new Uint8Array(got.bytes));
            done += pin.size;
        }
        return { payload, elements };
    }

    // createExportPart({anchor, t, esc, api, onChange}) adds the speech part of the export dialog after anchor (the
    // models fieldset): the installed voices (the bundled ones ticked; 1 to 32), the licence notice, the size line and
    // a note. load(signal) reads GET /api/wasbas/speech once. update(kind, models, embedModels, assetBytes) shows the
    // totals and returns true while the export must wait or is too big. collect(o) reads the ticked voices' files.
    function createExportPart(o) {
        const t = o.t;
        const box = document.createElement('fieldset');
        box.dataset.wb = 'speech';
        box.hidden = true;
        box.innerHTML = '<legend>' + o.esc(t('wasbas.export.speech')) + '</legend><div class="wb-asset-list"></div>' +
            '<p data-wb="speech-notice"></p><p data-wb="speech-size"></p><p data-wb="speech-note"></p>';
        o.anchor.after(box);
        const list = box.querySelector('.wb-asset-list');
        const size = box.querySelector('[data-wb="speech-size"]');
        const note = box.querySelector('[data-wb="speech-note"]');
        const link = document.createElement('a');
        link.href = LICENCE_URL;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = LICENCE_URL.replace('https://', '').replace(/\/$/, '');
        box.querySelector('[data-wb="speech-notice"]').append(t('wasbas.export.speech_notice') + ' ', link);
        let info = null;
        let loading = null;
        let loaded = false;
        const boxes = () => [...list.querySelectorAll('input')];
        const ids = () => boxes().filter(b => b.checked).map(b => b.value);
        // At least one voice stays ticked and at most EXPORT_VOICES_MAX are.
        function limit() {
            const n = ids().length;
            for (const b of boxes()) b.disabled = b.checked ? n <= 1 : n >= EXPORT_VOICES_MAX;
        }
        function row(v) {
            const label = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.value = v.id;
            input.checked = v.bundled === true;
            const kib = document.createElement('small');
            kib.textContent = Math.ceil(v.size / 1024).toLocaleString() + ' KiB';
            label.append(input, v.name + ' · ' + v.language, kib);
            return label;
        }
        function load(signal) {
            loading ||= Promise.resolve().then(() => o.api(STATUS_URL, { signal })).then(body => checkStatus(body), () => null).then(got => {
                info = got && got.ready && got.voices.length ? got : null;
                loaded = true;
                list.replaceChildren(...(info ? info.voices.map(row) : []));
                const all = boxes();
                if (all.length && !ids().length) all[0].checked = true;
                all.filter(b => b.checked).slice(EXPORT_VOICES_MAX).forEach(b => { b.checked = false; });
                limit();
                return info;
            });
            return loading;
        }
        list.onchange = () => {
            limit();
            o.onChange();
        };
        function update(kind, models, embedModels, assetBytes) {
            box.hidden = false;
            note.dataset.error = 'false';
            if (!info) {
                size.textContent = '';
                note.textContent = loaded ? t('wasbas.export.speech_missing') : t('wasbas.run.loading');
                note.dataset.error = String(loaded);
                return true;
            }
            const chosen = info.voices.filter(v => ids().includes(v.id));
            const data = chosen.reduce((n, v) => n + v.size, 0) + MODEL_FILES.reduce((n, name) => n + info.files[name].size, 0);
            const b = budget(kind, models, embedModels, assetBytes, data);
            size.textContent = t('wasbas.export.speech_size', { count: chosen.length, size: mb(data + ENGINE_BYTES) });
            if (b.blocked) {
                note.textContent = kind === 'native' ? t('wasbas.export.models_too_big', { size: mb(b.size) }) + ' ' + t('wasbas.export.speech_hint') :
                    t('wasbas.export.speech_too_big_backend', { size: mb(b.size) });
                note.dataset.error = 'true';
            } else note.textContent = t('wasbas.export.models_total', { size: mb(b.size) });
            return b.blocked;
        }
        return {
            box, load, update, ids,
            hide() { box.hidden = true; },
            note: () => note.textContent || t('wasbas.export.speech_missing'),
            async collect(c) {
                const got = await load(c.signal);
                if (!got) throw new Error(t('wasbas.export.speech_missing'));
                return collect(got, ids(), { ...c, t });
            },
        };
    }

    // exportLabels(t) → the texts boot() shows in an exported page.
    function exportLabels(t) {
        return { credit: t('wasbas.speech.credit'), licences: t('wasbas.speech.licences'), close: t('desktop.close') };
    }

    // showCredit(doc, labels) shows the Phonon credit of an exported app (spec 6): a line before the nav (in the header,
    // or in the details panel of a native app), a Licences button in the nav and a dialog with data.licenses, read
    // from the package element when it first opens. The page's stylesheet stays unchanged, so the styles are inline.
    function showCredit(doc, labels) {
        const nav = doc.querySelector('nav');
        if (!nav || doc.getElementById('licences')) return;
        const credit = doc.createElement('small');
        credit.textContent = labels.credit;
        credit.style.cssText = 'color: #abbcd2; font-size: .78rem; overflow-wrap: anywhere; padding: 0 .8rem;';
        nav.before(credit);
        const open = doc.createElement('button');
        open.id = 'licences';
        open.type = 'button';
        open.textContent = labels.licences;
        nav.append(open);
        const dialog = doc.createElement('dialog');
        dialog.style.cssText = 'width: min(46rem, 92vw); max-height: 86vh; padding: 0; border: 1px solid #3a485e; border-radius: .6rem; background: #141a25; color: #edf2fb;';
        const text = doc.createElement('pre');
        text.style.cssText = 'margin: 0; padding: 1rem; max-height: 72vh; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: .8rem/1.45 ui-monospace, monospace;';
        const close = doc.createElement('button');
        close.type = 'button';
        close.textContent = labels.close;
        close.style.cssText = 'margin: .6rem 1rem;';
        close.onclick = () => dialog.close();
        dialog.append(text, close);
        doc.body.append(dialog);
        open.onclick = () => {
            if (!text.textContent) {
                try {
                    text.textContent = String(JSON.parse(doc.getElementById('package').textContent).licenses || '');
                } catch (err) {
                    text.textContent = '';
                }
            }
            dialog.showModal();
        };
    }

    // boot(doc, init) runs once in an exported page with speech, after the toolbar and before the player
    // (standalone.js, which stays unchanged). init is {speech, backend, labels} from the exporter. Every speech source
    // of the page then reads data.speech, the page's wb-speech-* elements and, with a backend, /wb/speech/.
    function boot(doc, init) {
        pageDefaults = { payload: init.speech, backend: init.backend === true, page: doc };
        showCredit(doc, init.labels);
    }

    IDE.createSpeechSource = createSpeechSource;
    IDE.speechUtil = { SPEECH, engineName, checkStatus };
    IDE.speechExport = { createPart: createExportPart, assets: exportAssets, collect, budget, labels: exportLabels, boot };
})();
```

- [ ] **Step 14: Syntax, size and pin mirror.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/desktop/apps/wasbas/wasbas-speech.js && wc -l ui/js/desktop/apps/wasbas/wasbas-speech.js && go test ./internal/wasbas/speech -run '(?i)(TestSpeechPinsMirror)' -count=1
```

Expected: no syntax error, about 530 lines (below 1100), then `ok  	aurago/internal/wasbas/speech`.

### Task 6: Speech fieldset styles (`ui/css/desktop-app-wasbas.css`)

- [ ] **Step 1: Shared file.** Run `cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/css/desktop-app-wasbas.css`.
  Expected: no output.

- [ ] **Step 2: Rules.** Old:

```css
.wb-export fieldset[data-wb="models"] p { margin-top: 6px; font-size: 13px; }
.wb-export fieldset[data-wb="models"] p:empty { display: none; }
.wb-export [data-wb="models-note"][data-error="true"] { color: var(--wb-err); }
```

New:

```css
.wb-export fieldset[data-wb="models"] p, .wb-export fieldset[data-wb="speech"] p { margin-top: 6px; font-size: 13px; }
.wb-export fieldset[data-wb="models"] p:empty, .wb-export fieldset[data-wb="speech"] p:empty { display: none; }
.wb-export [data-wb="models-note"][data-error="true"], .wb-export [data-wb="speech-note"][data-error="true"] { color: var(--wb-err); }
.wb-export [data-wb="speech-notice"] a { color: var(--vd-accent); }
```

- [ ] **Step 3: Check.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./ui -run '(?i)(TestWasBasStylesheetScoped)' -count=1
```

Expected: `ok  	aurago/ui`.

### Task 7: Eight keys in all 16 files of `ui/lang/wasbas/`

Each file gets the same 8 keys right after its line 528, the `wasbas.export.models_missing` line.
The type names in `speech_hint` and `speech_too_big_backend` are the locale's own `wasbas.export.html` and
`wasbas.export.backend` texts (lines 71 and 80).

- [ ] **Step 1: Shared files.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/lang/wasbas
```

Expected: no output.

- [ ] **Step 2: `cs.json`.** Old:

```json
  "wasbas.export.models_missing": "Model AI {name} není na tomto serveru AuraGo.",
```

New:

```json
  "wasbas.export.models_missing": "Model AI {name} není na tomto serveru AuraGo.",
  "wasbas.export.speech": "Řeč (Phonon)",
  "wasbas.export.speech_notice": "Phonon od Gradium, CC BY-NC 4.0, pouze pro nekomerční použití. Model beze změn; hlasy Apache-2.0. Licence:",
  "wasbas.export.speech_size": "Řeč: počet hlasů {count} · {size}",
  "wasbas.export.speech_hint": "Zrušte výběr některých hlasů nebo zvolte Samostatný soubor HTML či Aplikace se serverem.",
  "wasbas.export.speech_missing": "Řečový model Phonon není na tomto serveru AuraGo nainstalován.",
  "wasbas.export.speech_too_big_backend": "S řečí by serverový balíček měl asi {size}. Smí mít nejvýše 232 MiB. Zrušte výběr některých hlasů nebo zvolte Samostatný soubor HTML.",
  "wasbas.speech.credit": "Řeč: Phonon od Gradium · CC BY-NC 4.0 · pouze nekomerční použití",
  "wasbas.speech.licences": "Licence",
```

- [ ] **Step 3: `da.json`.** Old:

```json
  "wasbas.export.models_missing": "AI-modellen {name} findes ikke på denne AuraGo-server.",
```

New:

```json
  "wasbas.export.models_missing": "AI-modellen {name} findes ikke på denne AuraGo-server.",
  "wasbas.export.speech": "Tale (Phonon)",
  "wasbas.export.speech_notice": "Phonon fra Gradium, CC BY-NC 4.0, kun til ikke-kommerciel brug. Modellen er uændret; stemmer Apache-2.0. Licens:",
  "wasbas.export.speech_size": "Tale: {count} stemmer · {size}",
  "wasbas.export.speech_hint": "Fravælg stemmer, eller vælg Selvstændig HTML-fil eller App med server.",
  "wasbas.export.speech_missing": "Phonon-talemodellen er ikke installeret på denne AuraGo-server.",
  "wasbas.export.speech_too_big_backend": "Med tale ville serverpakken fylde omkring {size}. Den må højst fylde 232 MiB. Fravælg stemmer, eller vælg Selvstændig HTML-fil.",
  "wasbas.speech.credit": "Tale: Phonon fra Gradium · CC BY-NC 4.0 · kun ikke-kommerciel brug",
  "wasbas.speech.licences": "Licenser",
```

- [ ] **Step 4: `de.json`.** Old:

```json
  "wasbas.export.models_missing": "Das KI-Modell {name} liegt nicht auf diesem AuraGo-Server.",
```

New:

```json
  "wasbas.export.models_missing": "Das KI-Modell {name} liegt nicht auf diesem AuraGo-Server.",
  "wasbas.export.speech": "Sprachausgabe (Phonon)",
  "wasbas.export.speech_notice": "Phonon von Gradium, CC BY-NC 4.0, nur nicht-kommerzielle Nutzung. Modell unverändert; Stimmen Apache-2.0. Lizenz:",
  "wasbas.export.speech_size": "Sprachausgabe: {count} Stimmen · {size}",
  "wasbas.export.speech_hint": "Stimmen abwählen oder Einzelne HTML-Datei oder Anwendung mit Backend wählen.",
  "wasbas.export.speech_missing": "Das Phonon-Sprachmodell ist auf diesem AuraGo-Server nicht installiert.",
  "wasbas.export.speech_too_big_backend": "Mit Sprachausgabe wäre das Serverpaket etwa {size} groß. Es darf höchstens 232 MiB groß sein. Stimmen abwählen oder Einzelne HTML-Datei wählen.",
  "wasbas.speech.credit": "Sprachausgabe: Phonon von Gradium · CC BY-NC 4.0 · nur nicht-kommerzielle Nutzung",
  "wasbas.speech.licences": "Lizenzen",
```

- [ ] **Step 5: `el.json`.** Old:

```json
  "wasbas.export.models_missing": "Το μοντέλο AI {name} δεν υπάρχει σε αυτόν τον διακομιστή AuraGo.",
```

New:

```json
  "wasbas.export.models_missing": "Το μοντέλο AI {name} δεν υπάρχει σε αυτόν τον διακομιστή AuraGo.",
  "wasbas.export.speech": "Ομιλία (Phonon)",
  "wasbas.export.speech_notice": "Phonon από την Gradium, CC BY-NC 4.0, μόνο για μη εμπορική χρήση. Μοντέλο αμετάβλητο· φωνές Apache-2.0. Άδεια:",
  "wasbas.export.speech_size": "Ομιλία: {count} φωνές · {size}",
  "wasbas.export.speech_hint": "Αποεπιλέξτε φωνές ή επιλέξτε Αυτόνομο αρχείο HTML ή Εφαρμογή με διακομιστή.",
  "wasbas.export.speech_missing": "Το μοντέλο ομιλίας Phonon δεν είναι εγκατεστημένο σε αυτόν τον διακομιστή AuraGo.",
  "wasbas.export.speech_too_big_backend": "Με την ομιλία το πακέτο διακομιστή θα ήταν περίπου {size}. Μπορεί να είναι το πολύ 232 MiB. Αποεπιλέξτε φωνές ή επιλέξτε Αυτόνομο αρχείο HTML.",
  "wasbas.speech.credit": "Ομιλία: Phonon από την Gradium · CC BY-NC 4.0 · μόνο μη εμπορική χρήση",
  "wasbas.speech.licences": "Άδειες",
```

- [ ] **Step 6: `en.json`.** Old:

```json
  "wasbas.export.models_missing": "The AI model {name} is not on this AuraGo server.",
```

New:

```json
  "wasbas.export.models_missing": "The AI model {name} is not on this AuraGo server.",
  "wasbas.export.speech": "Speech (Phonon)",
  "wasbas.export.speech_notice": "Phonon by Gradium, CC BY-NC 4.0, non-commercial use only. Model unmodified; voices Apache-2.0. Licence:",
  "wasbas.export.speech_size": "Speech: {count} voices · {size}",
  "wasbas.export.speech_hint": "Deselect voices, or choose Standalone HTML or Application with backend.",
  "wasbas.export.speech_missing": "The Phonon speech model is not installed on this AuraGo server.",
  "wasbas.export.speech_too_big_backend": "With speech the server package would be about {size}. It can be at most 232 MiB. Deselect voices or choose Standalone HTML.",
  "wasbas.speech.credit": "Speech: Phonon by Gradium · CC BY-NC 4.0 · non-commercial use only",
  "wasbas.speech.licences": "Licences",
```

- [ ] **Step 7: `es.json`.** Old:

```json
  "wasbas.export.models_missing": "El modelo de IA {name} no está en este servidor AuraGo.",
```

New:

```json
  "wasbas.export.models_missing": "El modelo de IA {name} no está en este servidor AuraGo.",
  "wasbas.export.speech": "Voz (Phonon)",
  "wasbas.export.speech_notice": "Phonon de Gradium, CC BY-NC 4.0, solo para uso no comercial. Modelo sin modificar; voces Apache-2.0. Licencia:",
  "wasbas.export.speech_size": "Voz: {count} voces · {size}",
  "wasbas.export.speech_hint": "Desmarca voces o elige HTML independiente o Aplicación con servidor.",
  "wasbas.export.speech_missing": "El modelo de voz Phonon no está instalado en este servidor AuraGo.",
  "wasbas.export.speech_too_big_backend": "Con voz, el paquete del servidor ocuparía unos {size}. Puede ocupar como máximo 232 MiB. Desmarca voces o elige HTML independiente.",
  "wasbas.speech.credit": "Voz: Phonon de Gradium · CC BY-NC 4.0 · solo uso no comercial",
  "wasbas.speech.licences": "Licencias",
```

- [ ] **Step 8: `fr.json`.** Old:

```json
  "wasbas.export.models_missing": "Le modèle d’IA {name} n’est pas sur ce serveur AuraGo.",
```

New:

```json
  "wasbas.export.models_missing": "Le modèle d’IA {name} n’est pas sur ce serveur AuraGo.",
  "wasbas.export.speech": "Voix (Phonon)",
  "wasbas.export.speech_notice": "Phonon par Gradium, CC BY-NC 4.0, usage non commercial uniquement. Modèle non modifié ; voix Apache-2.0. Licence :",
  "wasbas.export.speech_size": "Voix : {count} voix · {size}",
  "wasbas.export.speech_hint": "Désélectionnez des voix ou choisissez Fichier HTML autonome ou Application avec serveur.",
  "wasbas.export.speech_missing": "Le modèle vocal Phonon n’est pas installé sur ce serveur AuraGo.",
  "wasbas.export.speech_too_big_backend": "Avec la voix, le paquet serveur ferait environ {size}. Il peut faire au plus 232 MiB. Désélectionnez des voix ou choisissez Fichier HTML autonome.",
  "wasbas.speech.credit": "Voix : Phonon par Gradium · CC BY-NC 4.0 · usage non commercial uniquement",
  "wasbas.speech.licences": "Licences",
```

- [ ] **Step 9: `hi.json`.** Old:

```json
  "wasbas.export.models_missing": "AI मॉडल {name} इस AuraGo सर्वर पर नहीं है।",
```

New:

```json
  "wasbas.export.models_missing": "AI मॉडल {name} इस AuraGo सर्वर पर नहीं है।",
  "wasbas.export.speech": "वाणी (Phonon)",
  "wasbas.export.speech_notice": "Gradium का Phonon, CC BY-NC 4.0, केवल गैर-व्यावसायिक उपयोग के लिए। मॉडल अपरिवर्तित; आवाज़ें Apache-2.0। लाइसेंस:",
  "wasbas.export.speech_size": "वाणी: {count} आवाज़ें · {size}",
  "wasbas.export.speech_hint": "कुछ आवाज़ों का चयन हटाएँ, या स्वतंत्र HTML फ़ाइल या सर्वर वाला ऐप चुनें।",
  "wasbas.export.speech_missing": "Phonon वाणी मॉडल इस AuraGo सर्वर पर इंस्टॉल नहीं है।",
  "wasbas.export.speech_too_big_backend": "वाणी के साथ सर्वर पैकेज लगभग {size} का होगा। यह अधिकतम 232 MiB का हो सकता है। कुछ आवाज़ों का चयन हटाएँ या स्वतंत्र HTML फ़ाइल चुनें।",
  "wasbas.speech.credit": "वाणी: Gradium का Phonon · CC BY-NC 4.0 · केवल गैर-व्यावसायिक उपयोग",
  "wasbas.speech.licences": "लाइसेंस",
```

- [ ] **Step 10: `it.json`.** Old:

```json
  "wasbas.export.models_missing": "Il modello IA {name} non si trova su questo server AuraGo.",
```

New:

```json
  "wasbas.export.models_missing": "Il modello IA {name} non si trova su questo server AuraGo.",
  "wasbas.export.speech": "Voce (Phonon)",
  "wasbas.export.speech_notice": "Phonon di Gradium, CC BY-NC 4.0, solo per uso non commerciale. Modello non modificato; voci Apache-2.0. Licenza:",
  "wasbas.export.speech_size": "Voce: {count} voci · {size}",
  "wasbas.export.speech_hint": "Deseleziona alcune voci oppure scegli File HTML autonomo o Applicazione con server.",
  "wasbas.export.speech_missing": "Il modello vocale Phonon non è installato su questo server AuraGo.",
  "wasbas.export.speech_too_big_backend": "Con la voce il pacchetto server sarebbe di circa {size}. Può essere al massimo di 232 MiB. Deseleziona alcune voci oppure scegli File HTML autonomo.",
  "wasbas.speech.credit": "Voce: Phonon di Gradium · CC BY-NC 4.0 · solo uso non commerciale",
  "wasbas.speech.licences": "Licenze",
```

- [ ] **Step 11: `ja.json`.** Old:

```json
  "wasbas.export.models_missing": "AI モデル {name} はこの AuraGo サーバーにありません。",
```

New:

```json
  "wasbas.export.models_missing": "AI モデル {name} はこの AuraGo サーバーにありません。",
  "wasbas.export.speech": "音声合成 (Phonon)",
  "wasbas.export.speech_notice": "Phonon（Gradium 製）、CC BY-NC 4.0、非営利目的のみ。モデルは無改変、音声は Apache-2.0。ライセンス:",
  "wasbas.export.speech_size": "音声合成: {count} 個の声 · {size}",
  "wasbas.export.speech_hint": "声の選択を減らすか、単独で動作する HTML ファイルまたはサーバー付きアプリを選んでください。",
  "wasbas.export.speech_missing": "Phonon 音声モデルはこの AuraGo サーバーにインストールされていません。",
  "wasbas.export.speech_too_big_backend": "音声合成を含めるとサーバーパッケージは約 {size} になります。上限は 232 MiB です。声の選択を減らすか、単独で動作する HTML ファイルを選んでください。",
  "wasbas.speech.credit": "音声合成: Phonon（Gradium 製）· CC BY-NC 4.0 · 非営利目的のみ",
  "wasbas.speech.licences": "ライセンス",
```

- [ ] **Step 12: `nl.json`.** Old:

```json
  "wasbas.export.models_missing": "Het AI-model {name} staat niet op deze AuraGo-server.",
```

New:

```json
  "wasbas.export.models_missing": "Het AI-model {name} staat niet op deze AuraGo-server.",
  "wasbas.export.speech": "Spraak (Phonon)",
  "wasbas.export.speech_notice": "Phonon van Gradium, CC BY-NC 4.0, alleen voor niet-commercieel gebruik. Model ongewijzigd; stemmen Apache-2.0. Licentie:",
  "wasbas.export.speech_size": "Spraak: {count} stemmen · {size}",
  "wasbas.export.speech_hint": "Deselecteer stemmen, of kies Zelfstandig HTML-bestand of App met server.",
  "wasbas.export.speech_missing": "Het Phonon-spraakmodel is niet geïnstalleerd op deze AuraGo-server.",
  "wasbas.export.speech_too_big_backend": "Met spraak zou het serverpakket ongeveer {size} groot zijn. Het mag hoogstens 232 MiB zijn. Deselecteer stemmen of kies Zelfstandig HTML-bestand.",
  "wasbas.speech.credit": "Spraak: Phonon van Gradium · CC BY-NC 4.0 · alleen niet-commercieel gebruik",
  "wasbas.speech.licences": "Licenties",
```

- [ ] **Step 13: `no.json`.** Old:

```json
  "wasbas.export.models_missing": "AI-modellen {name} finnes ikke på denne AuraGo-serveren.",
```

New:

```json
  "wasbas.export.models_missing": "AI-modellen {name} finnes ikke på denne AuraGo-serveren.",
  "wasbas.export.speech": "Tale (Phonon)",
  "wasbas.export.speech_notice": "Phonon fra Gradium, CC BY-NC 4.0, kun til ikke-kommersiell bruk. Modellen er uendret; stemmer Apache-2.0. Lisens:",
  "wasbas.export.speech_size": "Tale: {count} stemmer · {size}",
  "wasbas.export.speech_hint": "Fjern merkingen av stemmer, eller velg Frittstående HTML-fil eller App med server.",
  "wasbas.export.speech_missing": "Phonon-talemodellen er ikke installert på denne AuraGo-serveren.",
  "wasbas.export.speech_too_big_backend": "Med tale ville serverpakken bli omtrent {size}. Den kan være høyst 232 MiB. Fjern merkingen av stemmer eller velg Frittstående HTML-fil.",
  "wasbas.speech.credit": "Tale: Phonon fra Gradium · CC BY-NC 4.0 · kun ikke-kommersiell bruk",
  "wasbas.speech.licences": "Lisenser",
```

- [ ] **Step 14: `pl.json`.** Old:

```json
  "wasbas.export.models_missing": "Modelu AI {name} nie ma na tym serwerze AuraGo.",
```

New:

```json
  "wasbas.export.models_missing": "Modelu AI {name} nie ma na tym serwerze AuraGo.",
  "wasbas.export.speech": "Mowa (Phonon)",
  "wasbas.export.speech_notice": "Phonon od Gradium, CC BY-NC 4.0, wyłącznie do użytku niekomercyjnego. Model bez zmian; głosy Apache-2.0. Licencja:",
  "wasbas.export.speech_size": "Mowa: liczba głosów {count} · {size}",
  "wasbas.export.speech_hint": "Odznacz głosy albo wybierz Samodzielny plik HTML lub Aplikacja z serwerem.",
  "wasbas.export.speech_missing": "Model mowy Phonon nie jest zainstalowany na tym serwerze AuraGo.",
  "wasbas.export.speech_too_big_backend": "Z mową pakiet serwera miałby około {size}. Może mieć najwyżej 232 MiB. Odznacz głosy albo wybierz Samodzielny plik HTML.",
  "wasbas.speech.credit": "Mowa: Phonon od Gradium · CC BY-NC 4.0 · wyłącznie do użytku niekomercyjnego",
  "wasbas.speech.licences": "Licencje",
```

- [ ] **Step 15: `pt.json`.** Old:

```json
  "wasbas.export.models_missing": "O modelo de IA {name} não está neste servidor AuraGo.",
```

New:

```json
  "wasbas.export.models_missing": "O modelo de IA {name} não está neste servidor AuraGo.",
  "wasbas.export.speech": "Voz (Phonon)",
  "wasbas.export.speech_notice": "Phonon da Gradium, CC BY-NC 4.0, somente para uso não comercial. Modelo sem alterações; vozes Apache-2.0. Licença:",
  "wasbas.export.speech_size": "Voz: {count} vozes · {size}",
  "wasbas.export.speech_hint": "Desmarque vozes ou escolha Arquivo HTML independente ou Aplicação com servidor.",
  "wasbas.export.speech_missing": "O modelo de voz Phonon não está instalado neste servidor AuraGo.",
  "wasbas.export.speech_too_big_backend": "Com voz, o pacote do servidor teria cerca de {size}. Ele pode ter no máximo 232 MiB. Desmarque vozes ou escolha Arquivo HTML independente.",
  "wasbas.speech.credit": "Voz: Phonon da Gradium · CC BY-NC 4.0 · somente uso não comercial",
  "wasbas.speech.licences": "Licenças",
```

- [ ] **Step 16: `sv.json`.** Old:

```json
  "wasbas.export.models_missing": "AI-modellen {name} finns inte på den här AuraGo-servern.",
```

New:

```json
  "wasbas.export.models_missing": "AI-modellen {name} finns inte på den här AuraGo-servern.",
  "wasbas.export.speech": "Tal (Phonon)",
  "wasbas.export.speech_notice": "Phonon från Gradium, CC BY-NC 4.0, endast för icke-kommersiell användning. Modellen är oförändrad; röster Apache-2.0. Licens:",
  "wasbas.export.speech_size": "Tal: {count} röster · {size}",
  "wasbas.export.speech_hint": "Avmarkera röster, eller välj Fristående HTML-fil eller App med server.",
  "wasbas.export.speech_missing": "Phonon-talmodellen är inte installerad på den här AuraGo-servern.",
  "wasbas.export.speech_too_big_backend": "Med tal skulle serverpaketet bli ungefär {size}. Det får vara högst 232 MiB. Avmarkera röster eller välj Fristående HTML-fil.",
  "wasbas.speech.credit": "Tal: Phonon från Gradium · CC BY-NC 4.0 · endast icke-kommersiell användning",
  "wasbas.speech.licences": "Licenser",
```

- [ ] **Step 17: `zh.json`.** Old:

```json
  "wasbas.export.models_missing": "AI 模型 {name} 不在此 AuraGo 服务器上。",
```

New:

```json
  "wasbas.export.models_missing": "AI 模型 {name} 不在此 AuraGo 服务器上。",
  "wasbas.export.speech": "语音（Phonon）",
  "wasbas.export.speech_notice": "Phonon（Gradium 出品），CC BY-NC 4.0，仅限非商业用途。模型未经修改；声音为 Apache-2.0。许可证：",
  "wasbas.export.speech_size": "语音：{count} 个声音 · {size}",
  "wasbas.export.speech_hint": "请取消选择部分声音，或选择独立 HTML 文件或带后端的应用。",
  "wasbas.export.speech_missing": "此 AuraGo 服务器上未安装 Phonon 语音模型。",
  "wasbas.export.speech_too_big_backend": "包含语音后，服务器包约为 {size}。上限为 232 MiB。请取消选择部分声音，或选择独立 HTML 文件。",
  "wasbas.speech.credit": "语音：Phonon（Gradium 出品）· CC BY-NC 4.0 · 仅限非商业用途",
  "wasbas.speech.licences": "许可证",
```

- [ ] **Step 18: Check.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./ui -run '(?i)(TestWasBasTranslations|TestWasBasScriptKeysExist)' -count=1
```

Expected: `ok  	aurago/ui`. All 16 files share the same key count and placeholders, and every literal key in
`wasbas-speech.js` exists.

### Checkpoint 2

- [ ] **Step 1: Syntax and tests.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/desktop/apps/wasbas/wasbas-speech.js && go test ./ui -run '(?i)(TestWasBasTranslations|TestWasBasScriptKeysExist|TestWasBasStylesheetScoped|TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget|TestWasBasPanelModulesKeepTheirContracts)' -count=1 && go test ./internal/wasbas/speech -run '(?i)(TestSpeechPinsMirror)' -count=1
```

Expected: no syntax error, then `ok  	aurago/ui`, then `ok  	aurago/internal/wasbas/speech`.

- [ ] **Step 2: Change analysis.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Report the result. Re-run it on `partial` or `truncated`.

- [ ] **Step 3: Commit.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/phonon-coord/p3-lockwait.sh && bash /c/disposable/wasbas/phonon-coord/commit-paths.sh -m "feat(wasbas): page side and dialog part of speech exports" -- ui/js/desktop/apps/wasbas/wasbas-speech.js ui/css/desktop-app-wasbas.css ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/de.json ui/lang/wasbas/el.json ui/lang/wasbas/en.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json
```

Expected: a commit that lists the 18 files.

---

## Batch 3 — exporter and unit test (after batch 2)

### Task 8: Calls in `ui/js/desktop/apps/wasbas/wasbas-export.js`

- [ ] **Step 1: Impact.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "runtime" --direction upstream --repo . && node .gitnexus/run.cjs impact "application" --direction upstream --repo . && node .gitnexus/run.cjs impact "createExporter" --direction upstream --repo .
```

Use the symbols in `wasbas-export.js`; all three are expected central functions, so report and continue. If a name is
ambiguous or UNKNOWN, confirm with
`grep -rn 'runtime(\|application(\|createExporter' ui/js/desktop/apps/wasbas`. Expected: callers only inside
`wasbas-export.js`, plus `IDE.createExporter` in `wasbas.js`.

- [ ] **Step 2: Shared file.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/desktop/apps/wasbas/wasbas-export.js
```

Expected: no output.

- [ ] **Step 3: Player anchor.** Old:

```js
    const PLAYER_MODEL_ANCHOR = 'createModelStatus(document.body, notice, t)';
```

New:

```js
    const PLAYER_MODEL_ANCHOR = 'createModelStatus(document.body, notice, t)';
    // An export with speech shows the model line too: it rewrites this one condition of standalone.js, and every other
    // export keeps the player text unchanged (speech P3).
    const PLAYER_SPEECH_ANCHOR = '(ai || window.WasBasIDE.createLLM)';
```

- [ ] **Step 4: Loader.** Old:

```js
    async function read(url, signal) {
        const res = await fetch(url, { signal, credentials: 'same-origin', redirect: 'error' });
        if (!res.ok) throw new Error(url + ' (HTTP ' + res.status + ')');
        return res;
    }
```

New:

```js
    async function read(url, signal) {
        const res = await fetch(url, { signal, credentials: 'same-origin', redirect: 'error' });
        if (!res.ok) throw new Error(url + ' (HTTP ' + res.status + ')');
        return res;
    }

    // The speech part of the exporter lives in wasbas-speech.js (speech P3), imported on first use as in the runner.
    async function speechExport() {
        if (!IDE.speechExport) await import('/js/desktop/apps/wasbas/wasbas-speech.js');
        return IDE.speechExport;
    }
```

- [ ] **Step 5: Speech flag.** Old:

```js
        if (uses('wb_tts')) extra.push('tts');
```

New:

```js
        const speech = uses('wb_tts');
        if (speech) extra.push('tts');
```

- [ ] **Step 6: Destructuring.** Old:

```js
        const [css, scripts, devices, bridge, player, style, licenses, transport, engine] = await Promise.all([
```

New:

```js
        const [css, scripts, devices, bridge, player, style, licenses, transport, engine, speechAssets] = await Promise.all([
```

- [ ] **Step 7: Speech assets.** Old:

```js
            cactus ? Promise.all([engineFile('cactus.js', signal), engineFile('cactus.wasm', signal),
                source(RUNTIME + 'ai-worker.js'), source('/js/desktop/apps/wasbas/wasbas-models.js')]) : null
        ]);
```

New:

```js
            cactus ? Promise.all([engineFile('cactus.js', signal), engineFile('cactus.wasm', signal),
                source(RUNTIME + 'ai-worker.js'), source('/js/desktop/apps/wasbas/wasbas-models.js')]) : null,
            // Speech (P3): the worker script, wasbas-speech.js and both engines, each engine checked against its pin.
            speech ? speechExport().then(s => s.assets({ text: source, bytes: url => read(url, signal).then(res => res.arrayBuffer()) })) : null
        ]);
```

- [ ] **Step 8: Model line script and worker text.** Old:

```js
        // The Worker script is built from these texts (par.js workerSources: core, data, par); the page has no origin to load from.
```

New:

```js
        // Speech needs the model line of wasbas-models.js and the worker text: tts.js reads R.ttsWorkerSource (no origin).
        if (speech && !modelsScript) modelsScript = await source('/js/desktop/apps/wasbas/wasbas-models.js');
        const speechWorker = speech ? inline('WasBasRuntime.ttsWorkerSource = ' + JSON.stringify(speechAssets.worker)
            .replace(/</g, '\x5cu003c') + ';') : '';
        // The Worker script is built from these texts (par.js workerSources: core, data, par); the page has no origin to load from.
```

The text `'\x5cu003c'` is the same source text as in the existing `aiWorkers` line. Write it exactly like that, never
as a literal backslash-u escape.

- [ ] **Step 9: Policy, document and result.** Old:

```js
            '<meta http-equiv="Content-Security-Policy" content="' + policyFor(threads || ai) + '"><style>' + css +
            '</style>' + scripts.join('') + workers + aiWorkers + '</head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>';
        return { doc, devices, bridge, player, style, licenses, transport, threads, ai, engineB64, modelsScript, llmScript };
```

New:

```js
            '<meta http-equiv="Content-Security-Policy" content="' + policyFor(threads || ai || speech) + '"><style>' + css +
            '</style>' + scripts.join('') + workers + aiWorkers + speechWorker + '</head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>';
        // With speech the notice joins the licences and the page gets the model line (ai), as an AI export does.
        return { doc, devices, bridge, player, style, licenses: speech ? [licenses, speechAssets.licenses].filter(Boolean).join('\n\n') : licenses,
            transport, threads, ai: ai || speech, engineB64, modelsScript, llmScript, speech: speechAssets };
```

- [ ] **Step 10: Player rewrite and boot script.** Old:

```js
        let player = resources.player;
        if (resources.ai) {
            if (!player.includes(PLAYER_MODEL_ANCHOR)) throw new Error('model line anchor');
            player = player.replace(PLAYER_MODEL_ANCHOR, 'createModelStatus(document.body, status, t)');
        }
```

New:

```js
        let player = resources.player;
        if (resources.ai) {
            if (!player.includes(PLAYER_MODEL_ANCHOR)) throw new Error('model line anchor');
            player = player.replace(PLAYER_MODEL_ANCHOR, 'createModelStatus(document.body, status, t)');
        }
        // Speech (P3): the page side (wasbas-speech.js) starts before the player and points its sources at data.speech.
        let speechScript = '';
        if (resources.speech) {
            if (!player.includes(PLAYER_SPEECH_ANCHOR)) throw new Error('speech anchor');
            player = player.replace(PLAYER_SPEECH_ANCHOR, '(ai || !!data.speech || window.WasBasIDE.createLLM)');
            speechScript = inline(resources.speech.script + '\nWasBasIDE.speechExport.boot(document, ' + JSON.stringify({
                speech: data.speech, backend: data.backend === true, labels: IDE.speechExport.labels(t) }).replace(/</g, '\x5cu003c') + ');');
        }
```

- [ ] **Step 11: Speech elements.** Old:

```js
            ...(resources.engineB64 ? modelElement('wb-engine', resources.engineB64) : []),
```

New:

```js
            ...(resources.engineB64 ? modelElement('wb-engine', resources.engineB64) : []),
            ...Object.entries(resources.speech ? resources.speech.elements : {}).flatMap(([id, text]) => modelElement(id, text)),
```

- [ ] **Step 12: Boot script position.** Old:

```js
            inline(resources.devices), resources.ai ? inline(resources.modelsScript) : '', resources.llmScript,
```

New:

```js
            inline(resources.devices), resources.ai ? inline(resources.modelsScript) : '', resources.llmScript, speechScript,
```

- [ ] **Step 13: Dialog state.** Old:

```js
            let blocked = false;
            let busy = false;
```

New:

```js
            let blocked = false;
            let busy = false;
            let speechPart = null; // the speech part of wasbas-speech.js, once the build imports wb_tts
```

- [ ] **Step 14: Early build.** Old:

```js
            early.then(result => {
                if (signal.aborted) return;
                lastResult = result;
                updateModels(result);
            });
```

New:

```js
            early.then(result => {
                if (signal.aborted) return;
                lastResult = result;
                updateModels(result);
                ensureSpeech(result).catch(err => { if (!signal.aborted) failed(err); });
            });
```

- [ ] **Step 15: Totals of the speech part.** Old:

```js
                    } else if (chosen === 'embed') modelsNote.textContent = t('wasbas.export.models_total', { size: mb(estimate) });
                }
                if (blocked !== was && !install && !busy) submit.disabled = blocked;
            }
```

New:

```js
                    } else if (chosen === 'embed') modelsNote.textContent = t('wasbas.export.models_total', { size: mb(estimate) });
                }
                // The speech part adds its own totals and budget (speech P3).
                if (speechPart) {
                    const speaks = !install && !!result && result.imports.some(name => name.startsWith('wb_tts.'));
                    const embedModels = mode.value === 'native' || find('[name=wb-models]:checked')?.value === 'embed';
                    if (speaks) blocked = speechPart.update(mode.value, required, embedModels, selectedBytes()) || blocked;
                    else speechPart.hide();
                }
                if (blocked !== was && !install && !busy) submit.disabled = blocked;
            }
```

- [ ] **Step 16: `ensureSpeech`.** Old:

```js
            if (install) return prepareInstallation();
```

New:

```js
            // The speech part appears when the build imports wb_tts (speech P3); an installation has none, because the
            // installed app reads the speech files of this server itself.
            async function ensureSpeech(result) {
                if (install || speechPart || !result || !result.imports.some(name => name.startsWith('wb_tts.'))) return speechPart;
                const s = await speechExport();
                signal.throwIfAborted();
                speechPart ||= s.createPart({ anchor: modelsBox, t, esc, api, onChange: () => updateModels(lastResult) });
                updateModels(lastResult);
                await speechPart.load(signal);
                signal.throwIfAborted();
                updateModels(lastResult);
                return speechPart;
            }

            if (install) return prepareInstallation();
```

- [ ] **Step 17: Lock the part while exporting.** Old:

```js
                submit.disabled = mode.disabled = target.disabled = name.disabled = find('fieldset').disabled = modelsBox.disabled = true;
```

New:

```js
                submit.disabled = mode.disabled = target.disabled = name.disabled = find('fieldset').disabled = modelsBox.disabled = true;
                if (speechPart) speechPart.box.disabled = true;
```

- [ ] **Step 18: Speech budget at submit.** Old:

```js
                    if (native && need.length && util.embedEstimate(need, selectedBytes()) > util.NATIVE_MAX) {
                        throw new Error(t('wasbas.export.models_too_big', { size: mb(util.embedEstimate(need, selectedBytes())) }));
                    }
```

New:

```js
                    if (native && need.length && util.embedEstimate(need, selectedBytes()) > util.NATIVE_MAX) {
                        throw new Error(t('wasbas.export.models_too_big', { size: mb(util.embedEstimate(need, selectedBytes())) }));
                    }
                    // A program that imports wb_tts exports with speech: the part must be ready and within its budget.
                    const part = await ensureSpeech(scalar);
                    if (part && part.update(mode.value, need, modelMode === 'embed', selectedBytes())) throw new Error(part.note());
```

- [ ] **Step 19: Collect the speech files.** Old:

```js
                    modelStatus.clear();
                    const models = need.map(model => ({ name: model, size: util.MODELS.models[model].size,
```

New:

```js
                    const speech = part ? await part.collect({ backend, signal,
                        progress: (n, total) => setStatus(t('wasbas.models.progress', { percent: Math.floor(100 * n / total) })) }) : null;
                    if (speech) Object.assign(resources.speech.elements, speech.elements);
                    modelStatus.clear();
                    const models = need.map(model => ({ name: model, size: util.MODELS.models[model].size,
```

- [ ] **Step 20: `data.speech`.** Old:

```js
                    let file = application(title, lang, { scalar, simd, assets: encoded, ...(models.length ? { models } : {}),
                        ...(backend ? {backend:true} : native ? {native:true} : {}) }, resources, t, esc, embedded);
```

New:

```js
                    let file = application(title, lang, { scalar, simd, assets: encoded, ...(models.length ? { models } : {}),
                        ...(speech ? { speech: speech.payload } : {}),
                        ...(backend ? {backend:true} : native ? {native:true} : {}) }, resources, t, esc, embedded);
```

- [ ] **Step 21: Drop the large strings.** Old:

```js
                    embedded = null; // the page is a Blob now; drop the large strings
```

New:

```js
                    embedded = null; // the page is a Blob now; drop the large strings
                    if (resources.speech) resources.speech.elements = {};
```

- [ ] **Step 22: Voice IDs for the server.** Old:

```js
                        if (modelMode === 'embed') form.append('models', JSON.stringify(need)); // after the page
```

New:

```js
                        if (modelMode === 'embed') form.append('models', JSON.stringify(need)); // after the page
                        if (speech) form.append('speech', JSON.stringify(speech.payload.voices.map(v => v.id))); // after the models
```

- [ ] **Step 23: 409 for phonon.** Old:

```js
                            throw new Error(res.status === 409 && body.error === 'model_missing' ?
                                t('wasbas.export.models_missing', { name: String(body.name || '') }) : body.error || 'export_failed');
```

New:

```js
                            throw new Error(res.status === 409 && body.error === 'model_missing' ? (body.name === 'phonon' ?
                                t('wasbas.export.speech_missing') : t('wasbas.export.models_missing', { name: String(body.name || '') })) :
                                body.error || 'export_failed');
```

- [ ] **Step 24: Unlock the part.** Old:

```js
                    modelsBox.disabled = find('fieldset').disabled = mode.disabled = target.disabled = name.disabled = false;
                    submit.disabled = blocked;
```

New:

```js
                    modelsBox.disabled = find('fieldset').disabled = mode.disabled = target.disabled = name.disabled = false;
                    if (speechPart) speechPart.box.disabled = false;
                    submit.disabled = blocked;
```

- [ ] **Step 25: Test seam.** Old:

```js
    IDE.createExporter = createExporter;
```

New:

```js
    IDE.createExporter = createExporter;
    IDE.exportUtil = { runtime, application }; // for scripts/wasbas/test-speech-export-unit.mjs
```

- [ ] **Step 26: Syntax and size.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/desktop/apps/wasbas/wasbas-export.js && wc -l ui/js/desktop/apps/wasbas/wasbas-export.js
```

Expected: no syntax error, about 970 lines (below 1100).

### Task 9: `scripts/wasbas/test-speech-export-unit.mjs` and the harness

- [ ] **Step 1: New file is absent, harness is clean.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && test ! -e scripts/wasbas/test-speech-export-unit.mjs && echo absent && git status --short -- scripts/test-wasbas.mjs
```

Expected: `absent` and nothing else.

- [ ] **Step 2: Create `scripts/wasbas/test-speech-export-unit.mjs`.**

```js
// Unit tests of the speech exports (speech P3): wasbas-export.js runtime() and application() with and without
// wb_tts, and wasbas-speech.js collect(), budget() and the source of an exported page. The real engine files and the
// notice under ui/js/vendor/wasbas are read from disk; tiny stand-ins (a 96-byte model, two voices) take the place
// of the Phonon files. fetch is a fake; nothing touches a network.
// Run: node scripts/wasbas/test-speech-export-unit.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const UI = path.join(ROOT, 'ui');
globalThis.window = globalThis;
if (typeof Uint8Array.prototype.toBase64 !== 'function') {
  // toBase64 of wasbas-models.js falls back to FileReader, which Node lacks.
  globalThis.FileReader = class {
    readAsDataURL(blob) {
      blob.arrayBuffer().then(buf => {
        this.result = 'data:application/octet-stream;base64,' + Buffer.from(buf).toString('base64');
        this.onload();
      }, err => {
        this.error = err;
        this.onerror();
      });
    }
  };
}
for (const file of ['wasbas-models.js', 'wasbas-speech.js', 'wasbas-export.js']) {
  const filename = path.join(UI, 'js', 'desktop', 'apps', 'wasbas', file);
  vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
}
const IDE = globalThis.WasBasIDE;
IDE.supportsSIMD = () => true; // wasbas-run.js is not loaded here
const S = IDE.speechExport;
const { runtime, application } = IDE.exportUtil;

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fill = (size, seed) => Uint8Array.from({ length: size }, (_, i) => (i * 7 + seed) & 255);
const MODEL = {
  'model.q8.gguf': fill(96, 1),
  'tokenizer.json': new TextEncoder().encode('{"t":1}'),
  'config.json': new TextEncoder().encode('{"c":2}'),
};
const VOICES = { zoey: fill(40, 3), max: fill(41, 4) };
const info = {
  ready: true,
  files: Object.fromEntries(Object.entries(MODEL).map(([name, b]) => [name, { size: b.length, sha256: sha(b) }])),
  voices: [
    { id: 'zoey', name: 'Zoey', language: 'en', size: 40, sha256: sha(VOICES.zoey), bundled: true },
    { id: 'max', name: 'Max', language: 'de', size: 41, sha256: sha(VOICES.max), bundled: false },
  ],
};
const POLICY = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; " +
  "frame-src about:; connect-src data: blob:; media-src data: blob:; img-src data: blob:; base-uri 'none'; form-action 'none'";
const PLAIN = ['wb_console.print'];
const TTS = ['wb_console.print', 'wb_tts.sound'];
const SCALAR = { wasm_b64: 'AGFzbQEAAAA=', imports: TTS };
const signal = new AbortController().signal;
const t = (key, vars = {}) => key + (Object.keys(vars).length ? JSON.stringify(vars) : '');
const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const readUI = rel => readFileSync(path.join(UI, ...rel.split('/')), 'utf8');

const fetched = [];
globalThis.fetch = async url => {
  fetched.push(url);
  const u = new URL(url, 'http://aurago.test');
  if (u.pathname === '/api/wasbas/speech/file') {
    const bytes = u.searchParams.has('name') ? MODEL[u.searchParams.get('name')] : VOICES[u.searchParams.get('voice')];
    return bytes ? new Response(bytes.slice()) : new Response('', { status: 404 });
  }
  try {
    return new Response(readFileSync(path.join(UI, ...u.pathname.split('/').filter(Boolean))));
  } catch {
    return new Response('', { status: 404 });
  }
};

const payloadOf = html => JSON.parse(html.split('<script type="application/json" id="package">')[1].split('</script>')[0]);
const cspOf = html => html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1];
const elementsOf = html => [...html.matchAll(/<script type="application\/octet-stream" id="([^"]+)">([^<]*)<\/script>/g)]
  .map(m => [m[1], m[2]]);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('an export without wb_tts fetches, builds and embeds nothing new', async () => {
  for (const native of [false, true]) {
    fetched.length = 0;
    const r = await runtime(PLAIN, signal, native, t);
    assert.deepEqual([...fetched].sort(), [
      '/css/wasbas-runner.css', '/css/wasbas-standalone.css',
      ...['core', 'console', 'gfx2d', 'gfx-webgl', 'input', 'audio', 'qb-screen', 'storage', 'screen-view', 'runner']
        .map(n => '/js/wasbas/runtime/' + n + '.js'),
      '/js/desktop/apps/wasbas/wasbas-devices.js', '/js/desktop/apps/wasbas/wasbas-run.js', '/js/wasbas/standalone.js',
    ].sort());
    assert.equal(r.speech, null);
    assert.equal(r.ai, false);
    assert.equal(r.licenses, '');
    assert.ok(r.doc.includes('content="' + POLICY + '"'));
    assert.ok(!r.doc.includes('worker-src') && !r.doc.includes('ttsWorkerSource'));
    const data = { scalar: { wasm_b64: 'AGFzbQEAAAA=', imports: PLAIN }, simd: null, assets: {}, ...(native ? { native: true } : {}) };
    const html = await application('App', 'en', data, r, t, esc).text();
    assert.equal(cspOf(html), POLICY);
    assert.equal(elementsOf(html).length, 0);
    assert.ok(!html.includes('wb-speech-') && !html.includes('speechExport.boot') && !html.includes('wasbas.speech.'));
    assert.ok(html.includes('<script>' + readUI('js/wasbas/standalone.js') + '\n</script>'), 'player text unchanged');
    assert.deepEqual(Object.keys(payloadOf(html)).sort(),
      ['assets', 'document', 'labels', 'licenses', 'scalar', 'simd', 'storage', 'transport', ...(native ? ['native'] : [])].sort());
  }
});

test('with wb_tts the runtime carries the worker, the page side, both engines and the notice', async () => {
  fetched.length = 0;
  const r = await runtime(TTS, signal, false, t);
  for (const url of ['/js/wasbas/runtime/tts.js', '/js/wasbas/runtime/tts-worker.js', '/js/desktop/apps/wasbas/wasbas-speech.js',
    '/js/desktop/apps/wasbas/wasbas-models.js', '/js/vendor/wasbas/wasbas-speech.wasm',
    '/js/vendor/wasbas/wasbas-speech-relaxed.wasm', '/js/vendor/wasbas/wasbas-speech-LICENSES.txt']) {
    assert.ok(fetched.includes(url), url);
  }
  assert.ok(r.doc.includes('worker-src blob:') && r.doc.includes('WasBasRuntime.ttsWorkerSource = '));
  assert.equal(r.ai, true);
  assert.ok(r.licenses.includes('## Phonon model and voices'));
  for (const name of ['wasbas-speech.wasm', 'wasbas-speech-relaxed.wasm']) {
    const disk = readFileSync(path.join(UI, 'js', 'vendor', 'wasbas', name));
    assert.equal(r.speech.elements['wb-speech-' + name], disk.toString('base64'));
  }
});

test('a single HTML export embeds every file and its page source hands them to the runner', async () => {
  const r = await runtime(TTS, signal, false, t);
  const speech = await S.collect(info, ['zoey', 'max'], { backend: false, signal, t });
  assert.deepEqual(speech.payload, {
    mode: 'embed',
    files: ['model.q8.gguf', 'tokenizer.json', 'config.json'].map(name => ({ name, ...info.files[name] })),
    voices: info.voices.map(({ id, name, language, size, sha256 }) => ({ id, name, language, size, sha256 })),
  });
  Object.assign(r.speech.elements, speech.elements);
  const html = await application('App', 'en', { scalar: SCALAR, simd: null, assets: {}, speech: speech.payload }, r, t, esc).text();
  assert.ok(cspOf(html).includes('worker-src blob:'));
  const payload = payloadOf(html);
  assert.deepEqual(payload.speech, speech.payload);
  assert.ok(payload.licenses.includes('## Phonon model and voices'));
  assert.ok(html.includes('WasBasIDE.speechExport.boot(document, '));
  assert.ok(html.includes('(ai || !!data.speech || window.WasBasIDE.createLLM)'));
  const els = new Map(elementsOf(html));
  assert.deepEqual([...els.keys()], ['wb-speech-wasbas-speech.wasm', 'wb-speech-wasbas-speech-relaxed.wasm',
    'wb-speech-voice-zoey', 'wb-speech-voice-max', 'wb-speech-model.q8.gguf', 'wb-speech-tokenizer.json', 'wb-speech-config.json']);
  // The page side reads each element once, empties it, and posts voices, engine and model.
  const nodes = Object.fromEntries([...els].map(([id, text]) => [id, { textContent: text }]));
  const page = { getElementById: id => nodes[id] || null };
  const posts = [];
  const source = IDE.createSpeechSource({ payload: payload.speech, page });
  await source.start('r1', msg => posts.push(msg));
  assert.deepEqual(posts.filter(m => m.type !== 'wb:tts-progress').map(m => m.type), ['wb:tts-voices', 'wb:tts-engine', 'wb:tts-model']);
  const voices = posts.find(m => m.type === 'wb:tts-voices');
  assert.deepEqual(voices.voices, [{ name: 'Zoey', language: 'en' }, { name: 'Max', language: 'de' }]);
  assert.deepEqual(new Uint8Array(voices.files[0]), VOICES.zoey);
  assert.deepEqual(new Uint8Array(posts.find(m => m.type === 'wb:tts-model').weights), MODEL['model.q8.gguf']);
  const engine = posts.find(m => m.type === 'wb:tts-engine');
  assert.equal(engine.wasm.byteLength, IDE.speechUtil.SPEECH.files[IDE.speechUtil.engineName()].size);
  const used = ['wb-speech-voice-zoey', 'wb-speech-voice-max', 'wb-speech-model.q8.gguf', 'wb-speech-' + IDE.speechUtil.engineName()];
  assert.ok(used.every(id => nodes[id].textContent === ''), 'read elements are emptied');
  // A second run takes copies of the master copy.
  posts.length = 0;
  await source.start('r2', msg => posts.push(msg));
  assert.ok(posts.some(m => m.type === 'wb:tts-model' && !m.error && m.weights.byteLength === 96));
});

test('budgets and backend collect', async () => {
  const data = 74553568 + 277749 + 4674 + 10 * 256136;
  assert.equal(S.budget('native', [], true, 0, data).blocked, false);
  assert.equal(S.budget('native', ['needle3'], true, 0, data).blocked, true);
  assert.equal(S.budget('html', ['needle3'], true, 0, data).max, 0);
  assert.equal(S.budget('backend', [], true, 0, data).blocked, false);
  fetched.length = 0;
  const speech = await S.collect(info, ['max'], { backend: true, signal, t });
  assert.equal(speech.payload.mode, 'host');
  assert.deepEqual(speech.payload.voices.map(v => v.id), ['max']);
  assert.deepEqual(speech.elements, {});
  assert.equal(fetched.length, 0);
});

test('collect refuses a file whose bytes differ from the pin', async () => {
  const bad = structuredClone(info);
  bad.voices[0].sha256 = sha(fill(40, 9));
  await assert.rejects(S.collect(bad, ['zoey'], { backend: false, signal, t }));
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log('ok   ' + name);
  } catch (err) {
    failed++;
    console.log('FAIL ' + name);
    console.log(err && err.stack || err);
  }
}
if (failed) {
  console.log(failed + ' speech export unit test(s) failed');
  process.exit(1);
}
console.log('speech export unit tests passed (' + tests.length + ')');
```

- [ ] **Step 3: Line budget list.** In `scripts/test-wasbas.mjs`, old:

```js
  path.join(ROOT, 'scripts', 'wasbas', 'test-models-export-unit.mjs'),
```

New:

```js
  path.join(ROOT, 'scripts', 'wasbas', 'test-models-export-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-speech-export-unit.mjs'),
```

- [ ] **Step 4: Harness spawn.** Old:

```js
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-models-export-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: models export unit tests failed'); process.exit(1); }
```

New:

```js
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-models-export-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: models export unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-speech-export-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: speech export unit tests failed'); process.exit(1); }
```

- [ ] **Step 5: Run.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check scripts/test-wasbas.mjs && node scripts/wasbas/test-speech-export-unit.mjs
```

Expected: five `ok   ...` lines, then `speech export unit tests passed (5)`, exit code 0.

### Checkpoint 3

- [ ] **Step 1: Syntax, size and tests.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/desktop/apps/wasbas/wasbas-export.js && node --check ui/js/desktop/apps/wasbas/wasbas-speech.js && node scripts/wasbas/test-speech-export-unit.mjs | tail -1 && node scripts/wasbas/test-models-export-unit.mjs | tail -1 && go test ./ui -run '(?i)(TestWasBasScriptKeysExist|TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget|TestWasBasPanelModulesKeepTheirContracts)' -count=1
```

Expected:
- `speech export unit tests passed (5)`;
- the pass line of the models export unit test;
- `ok  	aurago/ui`.

The full `npm run test:wasbas` harness is not part of this checkpoint (lean testing).

- [ ] **Step 2: Change analysis.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Report the result. Re-run it on `partial` or `truncated`.

- [ ] **Step 3: Commit.** Run:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/phonon-coord/p3-lockwait.sh && bash /c/disposable/wasbas/phonon-coord/commit-paths.sh -m "feat(wasbas): export programs with speech in every format" -- ui/js/desktop/apps/wasbas/wasbas-export.js scripts/wasbas/test-speech-export-unit.mjs scripts/test-wasbas.mjs
```

Expected: a commit that lists the three files.

---

## Plan notes for the coordinator

- **E4 changed:** `standalone.js` stays unchanged. The inlined `wasbas-speech.js` checks the files, and its `boot()`
  sets the source defaults. The exporter rewrites one player condition, `standalone.js:12`, only when the program
  has speech, following the `PLAYER_MODEL_ANCHOR` pattern (`wasbas-export.js:40,292-295`). Reason: exports without
  `wb_tts` keep identical scripts (D10). `wasbas-run.js` and `wasbas-models.js` also stay untouched.
- **E7 changed:** the credit and button texts go to `boot()` as arguments, not into `data.labels`. The dialog reads
  `data.licenses` from `#package` when it first opens. Reason: avoids a second parse of a payload of up to 64 MiB.
- **E6 changed:**
  - The backend over-limit message is a new key, because `models_too_big` names the 128 MiB desktop limit.
  - Install mode gets no speech part. The installed app uses the P2b host path through `wasbas-player.js:40-43`.
  - An export with speech is blocked while Phonon is missing on the server, because speech has no remote mode.
- **E8 changed:** the wbapp case is a new file, `internal/wbapp/package_speech_test.go`, because
  `internal/wbapp/package_test.go` does not exist.
- **E5 additions:**
  - The manifest limit grows from 4096 to 16 KiB (`package.go:224`), because 41 digests do not fit in 4 KiB.
  - The 409 for missing speech files uses the name `phonon`.
  - `wbapp` now imports `phonon` (no import cycle; Checkpoint 1 builds `cmd/wasbas-server`).
- **E3 note:** the installed app needs no P3 code. `/api/wasbas/speech` requires admin (`wasbas_speech.go:26-27`),
  so non-admin users get "missing".
- **Expected HIGH** (report and continue): `parsePage`, `PackModels`, `LoadPackage`, `ServeHTTP`,
  `handleWasBasExport`, `createSpeechSource`, `runtime`, `application`, `createExporter`.
- **Generated files:** none. Task 0 Step 3 proves that no bundle, loader list or generator covers the edited files.
- **Manual check with the real model:**
  - HTML: about 113 MB; works offline from `file://`; elements empty after the first speech; credit and Licences
    dialog; both engines.
  - Native: about 112 MiB with 10 voices; blocked with needle3, with the hint; credit in the details panel.
  - Backend: needs a `wasbas-server` built from this tree (`WASBAS_RUNTIME_PINS`). Check `/wb/speech/model.q8.gguf`
    for 200 with ETag, 404 for unknown names and 401 without login, and that voices play.
  - Installed app: speaks for an admin user.
- **Stage 4 must know:**
  - Released `wasbas-server` binaries refuse packages with `speech/` entries, so a new runtime release and new pins
    are needed.
  - Shape of `data.speech`: `{mode, files:[{name,size,sha256}], voices:[{id,name,language,size,sha256}]}`.
  - The exporter API is `WasBasIDE.speechExport` and the Licences button ID is `licences`.
  - Element IDs are `wb-speech-<file>` and `wb-speech-voice-<id>`.
