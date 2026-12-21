# WasBas speech P4a — wazero provider, agent tool and CLI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 4a of the WasBas speech design (spec 4.9). In a headless run with the Phonon model (the agent tool on a
host that has the Phonon package, `wasbas-dev run --speech DIR`), `SpeechSound` makes a real sound with a duration,
`Narrate` checks its arguments and voice but stays silent, and the readiness rows and voice names come from the
installed voices. Without the model everything behaves as after P2a.

**Architecture:**
- `internal/wasbas/speech/provider.go` implements `interp.Speech` over `Engine`. It follows the Cactus provider
  (`cactus/provider.go`): the provider package imports `interp`, never the other way round. One provider per run,
  loaded lazily, with its own process-wide one-slot channel and the three-aborts rule.
- `interp/tts.go` gets the present-provider branch: voice resolution (96), the `Options.SpeechBudget` timing
  (150 s, modelled on `aiTimed`, `ai.go:282-307`) and a new `SpeechError`. The host `Media` keeps the 16 kHz
  samples of a synthesized sound, so `SoundDuration`, `SoundSamples` and `Transcribe` read them.
- Wiring: `service.RunOptions.Speech`, `tools.WasBasNewSpeech` (closed by `wasbasRun`, off with `NoAI`), and
  `wasbas-dev run --speech DIR --speech-engine FILE`.

**Tech Stack:** Go (`internal/wasbas/{interp,host,speech,service}`, `internal/tools`, `cmd/wasbas-dev`), wazero
(compiler engine, already used by `speech/engine.go`), `internal/phonon` (stage 2b functions), Git Bash on
Windows 11.

---

## Inputs and preconditions

- Spec `docs/superpowers/specs/2026-12-20-wasbas-speech-design.md`, sections 3, 4.8, 4.9, 7, 13, 14.
- On disk: `speech/engine.go` (with the security review's changes: `WithCloseOnContextDone(true)` at `:66`, context
  checks between calls at `:373`, `:388`, `MaxTextUnits` at `:20`), `speech/catalog.go` (`CheckEngine`), and P2a's
  `interp/tts.go` (`Speech`, `SpeechVoice`, `ttsCall`, `ttsCheck`).
- **P2a and P2b must be committed first.** P4a edits `interp/tts.go` and `interp/interp.go` (P2a) and calls
  `phonon.ModelReady` and `phonon.ModelPath` (P2b). This plan assumes `ModelReady(root string) error` and
  `ModelPath(root, name string) string`. Task 4 step 1 checks the real signatures.

## Rules for every task

- Run every command from the repository root. In Git Bash, start every call with
  `cd /c/Users/Andi/Documents/repo/AuraGo &&`.
- **Shared files.** Before you first edit a tracked file, run `git status --short -- <file>`. It must print
  nothing. P2a's `interp/tts.go` and `interp/interp.go` and stage 1's `internal/wasbas/AGENTS.md` may still show
  changes. That is expected while those stages run. Committing them here would carry another stage's work, so stop
  and report, except for `AGENTS.md` (Task 9 says what to do). Any other output is a stop.
- **New files.** Before you create a file, run `test ! -e <file> && echo free`. It must print `free`.
- **Impact.** Before you edit an existing function, method or type, run
  `node .gitnexus/run.cjs impact "<symbol>" --direction upstream --repo .` and write the risk into the task report.
  - HIGH or CRITICAL on a symbol named "expected central" in the plan notes: report it and continue.
  - HIGH or CRITICAL on any other symbol: stop the task and report.
  - UNKNOWN: confirm with the scoped text search that the step gives.
- **Before every commit:**
  1. Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`. The files of this work that it lists must be
     exactly the batch's files. Other sessions' files are expected; ignore them.
  2. Wait until the index lock has been absent for six seconds:

     ```bash
     n=0; for i in $(seq 1 90); do if [ -e "$(git rev-parse --git-dir)/index.lock" ]; then n=0; else n=$((n+1)); fi; [ $n -ge 6 ] && break; sleep 1; done; echo "lock-free for ${n}s"
     ```

     Expected: `lock-free for 6s`.
  3. Commit only with `bash /c/disposable/wasbas/phonon-coord/commit-paths.sh -m "<subject>" -- <files>`:
     repository-relative files only, never directories, no double quotes in the subject.
  4. If it reports `index.lock`, wait 10 s and retry, up to six times. Never delete the lock. If the lock stays,
     report it.
  5. Never push. Never stage anything in the shared index.
- **Go commands** are scoped to packages and use `-count=1`. A `-run` pattern has the form `'(?i)(a|b)'`.
  `go build ./...` is too slow here.
- **Model files** never enter the repository, a commit or `testdata`. The opt-in test reads the bundle folder from
  `WASBAS_SPEECH_DIR`. On this machine that folder is `C:/Users/Andi/Documents/repo/AuraGo/deploy/phonon`.
- Long scripts go into files, never heredocs. Stop only processes you started, by process id.

## File structure

| Path | New/changed | Purpose |
|---|---|---|
| `internal/wasbas/host/media.go` | changed | field `pcmSounds`; `FreeSound` drops it |
| `internal/wasbas/host/media_devices.go` | changed | `AddPCMSound`, `SoundSeconds`; `soundPCM` reads synthesized samples |
| `internal/wasbas/interp/studio.go` | changed | `SoundDuration` from `SoundSeconds` |
| `internal/wasbas/interp/tts.go` | changed | `SpeechError`, provider branch, voice resolution, budget |
| `internal/wasbas/interp/interp.go` | changed | `Options.SpeechBudget`, field `ttsSt` |
| `internal/wasbas/interp/tts_test.go` | new | the fast test with a fake `Speech` |
| `internal/wasbas/speech/provider.go` | new | `Provider` (implements `interp.Speech`), slot, aborts |
| `internal/wasbas/speech/provider_test.go` | new | opt-in real-model run through the interpreter |
| `internal/wasbas/service/run.go` | changed | `RunOptions.Speech`, `SpeechBudget` |
| `internal/tools/wasbas.go` | changed | `WasBasNewSpeech`, wiring in `wasbasRun` |
| `cmd/wasbas-dev/build.go` | changed | `--speech`, `--speech-engine`, help text |
| `internal/wasbas/AGENTS.md` | changed | one bullet: provider, slot, budget |

## Batches

| Batch | Tasks | Needs | Checkpoint |
|---|---|---|---|
| B1 Interpreter and host | 1, 2, 3 | P2a committed | host, interp, `speech_unavailable` conformance |
| B2 Provider | 4, 5 | B1, P2b committed | speech package; the opt-in real-model run |
| B3 Wiring | 6, 7, 8, 9 | B2 | service, tools, CLI tests; CLI smoke with and without `--speech` |

The batches run in order, and each ends with exactly one commit.

---

## B1 — Interpreter and host

### Task 1: Synthesized sounds in the headless `Media`

**Files:** `internal/wasbas/host/media.go`, `internal/wasbas/host/media_devices.go`, `internal/wasbas/interp/studio.go`

- [ ] **Step 1: Check the files.**

  ```bash
  git status --short -- internal/wasbas/host/media.go internal/wasbas/host/media_devices.go internal/wasbas/interp/studio.go
  ```

  Expected: no output.

- [ ] **Step 2: Impact.**

  ```bash
  node .gitnexus/run.cjs impact "Media" --direction upstream --repo .
  node .gitnexus/run.cjs impact "FreeSound" --direction upstream --repo .
  node .gitnexus/run.cjs impact "soundPCM" --direction upstream --repo .
  node .gitnexus/run.cjs impact "studioCall" --direction upstream --repo .
  ```

  - `Media` and `studioCall` are expected central.
  - If `soundPCM` is UNKNOWN, confirm with `grep -rn "soundPCM(" internal/wasbas/host`. It must show only
    `media_devices.go` (the definition, `SoundSamples` and `SoundPCM`).

- [ ] **Step 3: Add the field (`host/media.go:59-60`).** Old:

  ```go
  	sounds     map[int32]bool
  	soundPaths map[int32]string
  ```

  New:

  ```go
  	sounds     map[int32]bool
  	soundPaths map[int32]string
  	pcmSounds  map[int32][]float32 // 16 kHz samples of a synthesized sound (AddPCMSound)
  ```

- [ ] **Step 4: Free the samples (`host/media.go:480-483`).** Old:

  ```go
  	delete(md.sounds, id)
  	delete(md.soundPaths, id)
  	return 0
  }
  ```

  New:

  ```go
  	delete(md.sounds, id)
  	delete(md.soundPaths, id)
  	delete(md.pcmSounds, id)
  	return 0
  }
  ```

- [ ] **Step 5: Read synthesized samples first (`host/media_devices.go:121-124`).** Old:

  ```go
  // soundPCM returns the 16 kHz samples of a file sound. A bad handle, a
  // generated sound or a file that has no PCM gives 5.
  func (md *Media) soundPCM(h int32) ([]float32, int32) {
  	path, ok := md.soundPaths[h]
  ```

  New:

  ```go
  // soundPCM returns the 16 kHz samples of a synthesized sound (AddPCMSound) or
  // of a file sound. A bad handle, a generated sound or a file that has no PCM
  // gives 5.
  func (md *Media) soundPCM(h int32) ([]float32, int32) {
  	if pcm, ok := md.pcmSounds[h]; ok && md.sounds[h] {
  		return pcm, 0
  	}
  	path, ok := md.soundPaths[h]
  ```

- [ ] **Step 6: Add the two methods at the end of `host/media_devices.go` (`:181-187`).** Old:

  ```go
  // MicSamples returns count samples of silence: count must be 1..16000, else 5.
  func (md *Media) MicSamples(count int32) ([]uint16, int32) {
  	if count < 1 || count > maxMicSamples {
  		return nil, 5
  	}
  	return SamplesBlob(make([]float32, count)), 0
  }
  ```

  New:

  ```go
  // MicSamples returns count samples of silence: count must be 1..16000, else 5.
  func (md *Media) MicSamples(count int32) ([]uint16, int32) {
  	if count < 1 || count > maxMicSamples {
  		return nil, 5
  	}
  	return SamplesBlob(make([]float32, count)), 0
  }

  // AddPCMSound returns a new sound handle whose 16 kHz samples are known (a
  // SpeechSound). SoundDuration, SoundSamples and Transcribe read them, the way
  // the Node runtime reads addSound(null, pcm16).
  func (md *Media) AddPCMSound(pcm16 []float32) int32 {
  	id := md.NewSound()
  	if md.pcmSounds == nil {
  		md.pcmSounds = map[int32][]float32{}
  	}
  	md.pcmSounds[id] = pcm16
  	return id
  }

  // SoundSeconds returns the length of a sound in seconds: its sample count /
  // 16000 for a synthesized sound, else 0, because headless runs decode no files.
  func (md *Media) SoundSeconds(h int32) float64 {
  	if !md.sounds[h] {
  		return 0
  	}
  	return float64(len(md.pcmSounds[h])) / 16000
  }
  ```

- [ ] **Step 7: Make `SoundDuration` read it (`interp/studio.go:47-48`).** Old:

  ```go
  	case host.IdxSoundPosition, host.IdxSoundDuration:
  		return []any{float64(0)}
  ```

  New:

  ```go
  	case host.IdxSoundPosition:
  		return []any{float64(0)}
  	case host.IdxSoundDuration:
  		return []any{md.SoundSeconds(i(0))}
  ```

- [ ] **Step 8: Prove it.**

  ```bash
  go test ./internal/wasbas/host/ -count=1 && go test ./internal/wasbas/interp/ -run '(?i)(TestStudio)' -count=1
  ```

  Expected: `ok  	aurago/internal/wasbas/host`, then `ok  	aurago/internal/wasbas/interp`. File sounds still
  report 0 (`studio_test.go:17`).

### Task 2: The present-provider branch in the interpreter

**Files:** `internal/wasbas/interp/tts.go`, `internal/wasbas/interp/interp.go`

- [ ] **Step 1: Check the files.**

  ```bash
  git status --short -- internal/wasbas/interp/tts.go internal/wasbas/interp/interp.go
  git log --oneline -1 -- internal/wasbas/interp/tts.go
  ```

  Expected: no status lines, and a log line for P2a's commit "answer wb_tts in the interpreter without a speech
  engine". If either file shows changes, P2a is not finished: stop and report.

- [ ] **Step 2: Impact.**

  ```bash
  node .gitnexus/run.cjs impact "ttsCall" --direction upstream --repo .
  node .gitnexus/run.cjs impact "ttsCheck" --direction upstream --repo .
  node .gitnexus/run.cjs impact "Options" --direction upstream --repo .
  node .gitnexus/run.cjs impact "interp" --direction upstream --repo .
  ```

  - `Options` and `interp` (the struct) are expected central. Both edits only append a field.
  - For an ambiguous result, confirm that only keyed literals exist:
    `grep -rn "interp.Options{[^}]" --include=*.go internal cmd` and `grep -rn "&interp{" internal/wasbas/interp`
    must show only `Name:`-style fields.
  - `ttsCheck`: if UNKNOWN, confirm with `grep -rn "ttsCheck" internal/wasbas`. It must show only `tts.go`.

- [ ] **Step 3: Imports and the type comment (`tts.go:3-13`, P2a text).** Old:

  ```go
  import (
  	"context"

  	"aurago/internal/wasbas/host"
  	"aurago/internal/wasbas/ir"
  )

  // Speech is the engine behind the wb_tts rows (the on-device narrator). Options.Speech nil means no speech model:
  // the readiness rows report not ready, there are no voices, and Narrate and SpeechSound raise error 95. The creator
  // of a Speech closes it; Run does not. The rows read only the nil path until the engine rows exist (stage 4).
  type Speech interface {
  ```

  New:

  ```go
  import (
  	"context"
  	"errors"
  	"strings"
  	"time"

  	"aurago/internal/wasbas/host"
  	"aurago/internal/wasbas/ir"
  )

  // Speech is the engine behind the wb_tts rows (the on-device narrator). Options.Speech nil means no speech model:
  // the readiness rows report not ready, there are no voices, and Narrate and SpeechSound raise error 95. The creator
  // of a Speech closes it; Run does not. The wazero provider is internal/wasbas/speech.Provider.
  type Speech interface {
  ```

- [ ] **Step 4: Replace everything from `// ttsTextMax is the longest text` to the end of `tts.go` (`:28-63`).**
  Old:

  ```go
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

  New:

  ```go
  // SpeechError is an error of Speech.Synthesize with the runtime error it raises: 5 for a text the engine cannot
  // speak, 96 for a voice that cannot be used, 95 otherwise. Final marks a 95 after which the engine gives no more
  // speech in this run (model or engine unusable, slot busy, three aborts in a row); the readiness rows then report
  // not available. Any other error raises 95.
  type SpeechError struct {
  	Code   int
  	Detail string
  	Final  bool
  }

  func (e *SpeechError) Error() string { return e.Detail }

  const (
  	// ttsTextMax is the longest text of Narrate and SpeechSound in UTF-16 units (spec section 3).
  	ttsTextMax = 2000
  	// ttsSoundMax is the most 24 kHz samples one SpeechSound may give (120 s); more raises 5.
  	ttsSoundMax = 120 * 24000
  	// ttsRunBudget is the default of Options.SpeechBudget, the synthesis time of a run (spec 4.9).
  	ttsRunBudget = 150 * time.Second
  )

  // ttsLanguages are the language arguments the rows accept, matched exactly; "" means the language of the voice.
  var ttsLanguages = map[string]bool{"": true, "en": true, "fr": true, "de": true, "es": true, "pt": true}

  // ttsState is the speech state of a run.
  type ttsState struct {
  	spent  time.Duration // synthesis time used so far (ttsTimed)
  	down   bool          // speech became unavailable: budget used up or a final provider error
  	voices []SpeechVoice // the provider's list, read once
  }

  func (it *interp) tts() *ttsState {
  	if it.ttsSt == nil {
  		it.ttsSt = &ttsState{}
  	}
  	return it.ttsSt
  }

  // ttsCall performs one wb_tts row and reports false for any other import. The rows are never recorded in the
  // command log: they carry the program's text. Narrate checks its arguments and its voice but makes no audio (a
  // headless run hears nothing), so Narrating stays False and the level 0. SpeechSound synthesizes through the
  // provider and returns a sound with 16 kHz samples. Without a provider every query returns its default.
  func (it *interp) ttsCall(h *ir.HostImport, args []any) ([]any, bool) {
  	if h.Registry < host.IdxTtsNarrate || h.Registry > host.IdxTtsVoiceLanguage {
  		return nil, false
  	}
  	switch h.Registry {
  	case host.IdxTtsNarrate:
  		_, _, rc := it.ttsResolve(args)
  		return resI32(rc), true
  	case host.IdxTtsSound:
  		v, rc := it.ttsSound(args)
  		return it.stmtValue(v, rc, args), true
  	case host.IdxTtsLevel:
  		return []any{float64(0)}, true
  	case host.IdxTtsProgress:
  		if it.ttsReady() {
  			return []any{float64(1)}, true
  		}
  		return []any{float64(0)}, true
  	case host.IdxTtsReadyWait, host.IdxTtsReady:
  		return []any{boolI32(it.ttsReady())}, true
  	case host.IdxTtsVoices:
  		return resI32(int32(len(it.ttsVoices()))), true
  	case host.IdxTtsVoiceName, host.IdxTtsVoiceLanguage:
  		vs, i := it.ttsVoices(), argI32(args, 0)
  		if i < 0 || int(i) >= len(vs) {
  			return []any{it.newStr(nil)}, true
  		}
  		s := vs[i].Name
  		if h.Registry == host.IdxTtsVoiceLanguage {
  			s = vs[i].Language
  		}
  		return []any{it.newStr(host.UTF16(s))}, true
  	case host.IdxTtsStop:
  		return nil, true
  	}
  	return resI32(0), true // narrating
  }

  // ttsReady reports that the run has a speech provider and speech has not become unavailable.
  func (it *interp) ttsReady() bool { return it.opts.Speech != nil && !it.tts().down }

  // ttsVoices is the run's voice list: the provider's, read once; none while speech is not available.
  func (it *interp) ttsVoices() []SpeechVoice {
  	if !it.ttsReady() {
  		return nil
  	}
  	s := it.tts()
  	if s.voices == nil {
  		s.voices = append([]SpeechVoice{}, it.opts.Speech.Voices()...)
  	}
  	return s.voices
  }

  // ttsResolve checks a Narrate or SpeechSound call in the order of spec section 3: the text and the language (5),
  // the speech model (95), the voice (96). The voice is a name of the run's list (any case), a language code (its
  // first voice) or "" (the first voice). It returns the voice index and the language to speak; "" becomes the
  // voice's own language.
  func (it *interp) ttsResolve(args []any) (int, string, int32) {
  	n, lang := len(argU16(args, 0)), argStr(args, 2)
  	if n < 1 || n > ttsTextMax || !ttsLanguages[lang] {
  		return 0, "", 5
  	}
  	if !it.ttsReady() {
  		return 0, "", 95
  	}
  	vs, name := it.ttsVoices(), argStr(args, 1)
  	at := -1
  	for i, v := range vs {
  		if strings.EqualFold(v.Name, name) {
  			at = i
  			break
  		}
  	}
  	for i := 0; at < 0 && i < len(vs); i++ {
  		if name == "" || vs[i].Language == name {
  			at = i
  		}
  	}
  	if at < 0 {
  		return 0, "", 96
  	}
  	if lang == "" {
  		lang = vs[at].Language
  	}
  	return at, lang, 0
  }

  // ttsSound performs SpeechSound: it returns the handle of the new sound or the error to raise. The 16 kHz samples
  // count against the heap limit.
  func (it *interp) ttsSound(args []any) (int32, int32) {
  	voice, lang, rc := it.ttsResolve(args)
  	if rc != 0 {
  		return 0, rc
  	}
  	text := argStr(args, 0)
  	var pcm24, pcm16 []float32
  	err := it.ttsTimed(func(ctx context.Context) error {
  		var err error
  		pcm24, pcm16, err = it.opts.Speech.Synthesize(ctx, voice, lang, text)
  		return err
  	})
  	if err != nil {
  		var se *SpeechError
  		if !errors.As(err, &se) {
  			return 0, 95
  		}
  		if se.Final {
  			it.tts().down = true
  		}
  		if se.Code == 5 || se.Code == 96 {
  			return 0, int32(se.Code)
  		}
  		return 0, 95
  	}
  	if len(pcm16) < 1 || len(pcm24) > ttsSoundMax {
  		return 0, 5
  	}
  	it.alloc(4 * int64(len(pcm16)))
  	return it.mc.Media.AddPCMSound(pcm16), 0
  }

  // ttsTimed runs one Synthesize under the speech budget (Options.SpeechBudget, 150 s by default), as aiTimed does
  // for the AI rows. The call gets a context that ends with the run and with the budget left. Its duration counts
  // against the budget and is added to the run deadline, so the program's own Timeout does not count it. A used-up
  // budget makes speech unavailable for the rest of the run.
  func (it *interp) ttsTimed(fn func(ctx context.Context) error) error {
  	s := it.tts()
  	budget := it.opts.SpeechBudget
  	if budget <= 0 {
  		budget = ttsRunBudget
  	}
  	left := budget - s.spent
  	if left <= 0 {
  		s.down = true
  		return &SpeechError{Code: 95, Detail: "time limit", Final: true}
  	}
  	parent := it.ctx
  	if parent == nil {
  		parent = context.Background()
  	}
  	ctx, cancel := context.WithTimeout(parent, left)
  	start := time.Now()
  	err := fn(ctx)
  	d := time.Since(start)
  	cancel()
  	s.spent += d
  	it.deadline = it.deadline.Add(d)
  	if s.spent >= budget {
  		s.down = true
  	}
  	return err
  }
  ```

  `ttsCall` reads `it.mc`, which `Run` sets before any host call (`hostcall.go:30-31`). The dispatch in
  `hostcall.go:150` is unchanged. `boolI32` is in `ai.go:141`, `argU16` in `storage.go:67`, `stmtValue` in
  `media.go:216`.

- [ ] **Step 5: The option (`interp.go:57-60`, P2a text).** Old:

  ```go
  	// Speech is the engine behind the wb_tts rows; nil means no speech model (Narrate and SpeechSound raise 95).
  	// Its creator closes it. Until the engine rows exist (stage 4) the rows answer as for nil.
  	Speech Speech
  }
  ```

  New:

  ```go
  	// Speech is the engine behind the wb_tts rows; nil means no speech model (Narrate and SpeechSound raise 95).
  	// Its creator closes it; Run does not.
  	Speech Speech
  	// SpeechBudget is the synthesis time all Speech calls of a run may take together; 0 means 150 s. After it,
  	// SpeechSound raises 95. The time a call takes is not counted against Timeout.
  	SpeechBudget time.Duration
  }
  ```

- [ ] **Step 6: The state field (`interp.go:182`).** Old:

  ```go
  	aiSt *aiState // wb_ai jobs (ai.go)
  ```

  New:

  ```go
  	aiSt  *aiState  // wb_ai jobs (ai.go)
  	ttsSt *ttsState // wb_tts state of the run (tts.go)
  ```

- [ ] **Step 7: Prove it.**

  ```bash
  go vet ./internal/wasbas/interp/ && go test ./internal/wasbas/conformance/ -run 'TestConformance/cases/speech_' -count=1
  ```

  Expected: no vet output, then `ok  	aurago/internal/wasbas/conformance`. The no-provider path is unchanged.

### Task 3: Fast interpreter test with a fake `Speech`

**Files:** `internal/wasbas/interp/tts_test.go` (new)

- [ ] **Step 1: Check.** Run `test ! -e internal/wasbas/interp/tts_test.go && echo free`. Expected: `free`.

- [ ] **Step 2: Create `internal/wasbas/interp/tts_test.go`.**

  ```go
  package interp

  import (
  	"context"
  	"encoding/json"
  	"strings"
  	"testing"
  	"time"
  )

  // fakeSpeech has two voices and answers every text with half a second of silence; it records its calls.
  type fakeSpeech struct {
  	calls    int
  	voice    int
  	language string
  	deadline bool
  }

  func (f *fakeSpeech) Voices() []SpeechVoice {
  	return []SpeechVoice{{Name: "Zoey", Language: "en"}, {Name: "Nele", Language: "de"}}
  }

  func (f *fakeSpeech) Synthesize(ctx context.Context, voice int, language, text string) ([]float32, []float32, error) {
  	time.Sleep(2 * time.Millisecond)
  	_, f.deadline = ctx.Deadline()
  	f.calls++
  	f.voice, f.language = voice, language
  	return make([]float32, 12000), make([]float32, 8000), nil
  }

  func (f *fakeSpeech) Close() {}

  // TestTTSWithProvider: Narrate checks its voice but makes no audio; SpeechSound gives a sound with a duration that
  // PlaySound accepts; the command log never shows a wb_tts row or the text; an unknown voice gives 96; a used-up
  // budget gives 95.
  func TestTTSWithProvider(t *testing.T) {
  	src := joinLines(
  		`Print NarratorWait() & " " & NarratorVoices() & " " & NarratorVoice(1) & " " & NarratorLanguage(1)`,
  		`Narrate "Hallo Welt.", "nele"`,
  		`Print Narrating() & " " & NarrationLevel()`,
  		`Dim s As Integer = SpeechSound("Hallo Welt.", "de")`,
  		`Print SoundDuration(s) = 0.5`,
  		`PlaySound s`,
  		`Try`,
  		`    Narrate "Hallo Welt.", "Nobody"`,
  		`Catch e As RuntimeError`,
  		`    Print "narrate " & e.Number`,
  		`End Try`,
  		`Try`,
  		`    Dim t As Integer = SpeechSound("Hallo Welt.", "Nobody")`,
  		`Catch e As RuntimeError`,
  		`    Print "sound " & e.Number`,
  		`End Try`)
  	f := &fakeSpeech{}
  	for i, r := range mediaRuns(t, src, Options{Speech: f}) {
  		if r.Stop != StopDone || r.Stdout != "True 2 Nele de\nFalse 0\nTrue\nnarrate 96\nsound 96\n" {
  			t.Fatalf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
  		}
  		log, err := json.Marshal(r.Log)
  		if err != nil || strings.Contains(string(log), "wb_tts") || strings.Contains(string(log), "Hallo") || r.Log.Counts["wb_snd.play_sound"] != 1 {
  			t.Errorf("run %d: command log %s", i, log)
  		}
  	}
  	if f.calls != 2 || f.voice != 1 || f.language != "de" || !f.deadline {
  		t.Fatalf("provider calls %d voice %d language %q deadline %v; want 2, 1, de, true", f.calls, f.voice, f.language, f.deadline)
  	}
  	src = joinLines(
  		`Dim a As Integer = SpeechSound("One.")`,
  		`Print a > 0`,
  		`Print NarratorReady()`,
  		`Try`,
  		`    Dim b As Integer = SpeechSound("Two.")`,
  		`Catch e As RuntimeError`,
  		`    Print "budget " & e.Number`,
  		`End Try`)
  	g := &fakeSpeech{}
  	for i, r := range mediaRuns(t, src, Options{Speech: g, SpeechBudget: time.Nanosecond}) {
  		if r.Stop != StopDone || r.Stdout != "True\nFalse\nbudget 95\n" {
  			t.Fatalf("budget run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
  		}
  	}
  	if g.calls != 2 {
  		t.Fatalf("budget: provider calls %d, want 2 (one per run)", g.calls)
  	}
  }
  ```

  `mediaRuns` (`media_test.go:36`) runs L1 and L2 with chaos. `joinLines` is in `bench_test.go:34`.

- [ ] **Step 3: Prove it.**

  ```bash
  go test ./internal/wasbas/interp/ -run '(?i)(TestTTSWithProvider)' -count=1 -v
  ```

  Expected: `--- PASS: TestTTSWithProvider` and `ok  	aurago/internal/wasbas/interp`.

### Checkpoint B1

```bash
go vet ./internal/wasbas/host/ ./internal/wasbas/interp/
go test ./internal/wasbas/host/ ./internal/wasbas/interp/ -count=1
go test ./internal/wasbas/conformance/ -run 'TestConformance/cases/speech_' -count=1
```

Expected: no vet output, then three `ok` lines (host, interp, conformance).

- [ ] **Commit B1.** Run detect-changes and the lock wait, then:

  ```bash
  bash /c/disposable/wasbas/phonon-coord/commit-paths.sh -m "feat(wasbas): speak SpeechSound through a provider in the interpreter" -- internal/wasbas/host/media.go internal/wasbas/host/media_devices.go internal/wasbas/interp/studio.go internal/wasbas/interp/tts.go internal/wasbas/interp/interp.go internal/wasbas/interp/tts_test.go
  ```

## B2 — Provider

### Task 4: `speech.Provider`

**Files:** `internal/wasbas/speech/provider.go` (new)

- [ ] **Step 1: Check the P2b functions and the file.**

  ```bash
  grep -n "func ModelReady\|func ModelPath" internal/phonon/*.go
  test ! -e internal/wasbas/speech/provider.go && echo free
  ```

  - Expected: two lines, `func ModelReady(root string) error` and `func ModelPath(root, name string) string`, then
    `free`.
  - If the names differ, adapt the calls of this plan: `load` and `ensureEngine` here, and Task 7 and Task 8.
    Report the change.
  - If the functions are missing, P2b has not landed: stop and report.

- [ ] **Step 2: Create `internal/wasbas/speech/provider.go`.**

  ```go
  package speech

  import (
  	"context"
  	"errors"
  	"os"
  	"runtime/debug"
  	"sync"
  	"time"

  	"aurago/internal/phonon"
  	"aurago/internal/wasbas/interp"
  )

  // Provider limits (spec 4.9).
  const (
  	SlotWait  = 10 * time.Second // how long a provider waits for the speech slot of the process
  	MaxAborts = 3                // engine faults in a row that stop a provider (MAX_ABORTS of the browser runtime)
  	MaxVoices = 6                // prompted voices one engine keeps; a seventh voice reloads the engine
  )

  // The model files the engine reads (spec 4.8), below <root>/model.
  const (
  	modelWeights   = "model.q8.gguf"
  	modelTokenizer = "tokenizer.json"
  	modelConfig    = "config.json"
  )

  // slot is the one speech slot of the process, separate from the Cactus slot: a run may use both, and a shared slot
  // would stall it. A provider holds it from its first Synthesize until Close.
  var slot = make(chan struct{}, 1)

  // voiceFile is one installed voice of the run: its name and language, and its catalogue ID, through which
  // phonon.VoicePath finds and checks the file again when the voice is first used.
  type voiceFile struct {
  	interp.SpeechVoice
  	id string
  }

  // Provider is the interp.Speech of the Go interpreter over the plain module (spec 4.9). One provider serves one run:
  // it lists the installed voices without loading anything, and it creates the engine, loads the model and prompts a
  // voice on the first Synthesize that needs them. The compiled module is shared in the process (the engine's
  // compilation cache). It is safe for concurrent use but runs one call at a time.
  type Provider struct {
  	wasm    []byte
  	root    string // Phonon bundle folder with model/ and voices/
  	dataDir string // folder whose phonon/voices holds downloaded voices
  	voices  []voiceFile

  	mu       sync.Mutex
  	held     bool  // this provider holds the slot
  	busy     bool  // the slot was not free in time: sticky
  	failed   error // the model or the engine could not be loaded: sticky
  	stopped  bool  // MaxAborts faults in a row
  	closed   bool
  	aborts   int
  	eng      *Engine
  	prompted map[int]int32 // index in voices -> voice index in eng
  }

  var _ interp.Speech = (*Provider)(nil)

  // NewProvider makes the provider of one run. root is a Phonon bundle folder (model/, voices/); dataDir is the AuraGo
  // data folder whose phonon/voices holds downloaded voices, or "". Then root stands in, so that no path is relative
  // to the working directory. The voices are the installed catalogue voices in catalogue order, each checked by size
  // and SHA-256 (phonon.Voices). Nothing is loaded; the engine bytes are checked when the engine is created.
  func NewProvider(wasm []byte, root, dataDir string) *Provider {
  	p := &Provider{wasm: wasm, root: root, dataDir: dataDir}
  	if p.dataDir == "" {
  		p.dataDir = root
  	}
  	if root == "" {
  		return p
  	}
  	for _, v := range phonon.Voices(root, p.dataDir) {
  		if lang := phonon.Language(v.Language); v.Installed && lang != "" {
  			p.voices = append(p.voices, voiceFile{interp.SpeechVoice{Name: v.Name, Language: lang}, v.ID})
  		}
  	}
  	return p
  }

  func speechErr(code int, detail string, final bool) *interp.SpeechError {
  	return &interp.SpeechError{Code: code, Detail: detail, Final: final}
  }

  // Voices lists the installed voices in catalogue order. It loads nothing.
  func (p *Provider) Voices() []interp.SpeechVoice {
  	out := make([]interp.SpeechVoice, len(p.voices))
  	for i, v := range p.voices {
  		out[i] = v.SpeechVoice
  	}
  	return out
  }

  // Synthesize speaks text with the voice at index voice of Voices in language (en fr de es pt). Every error is an
  // *interp.SpeechError: 5 for a text the module refuses, 96 for a voice file that cannot be used, 95 otherwise. A
  // fault of the engine (a trap, a closed instance, a bad pointer) drops the instance and retries once with a new
  // one, as the browser runtime does (spec 4.5). MaxAborts faults in a row stop the provider for the run.
  func (p *Provider) Synthesize(ctx context.Context, voice int, language, text string) (pcm24, pcm16 []float32, err error) {
  	p.mu.Lock()
  	defer p.mu.Unlock()
  	defer func() {
  		if r := recover(); r != nil {
  			p.dropEngine()
  			pcm24, pcm16, err = nil, nil, speechErr(95, "engine failed", false)
  		}
  	}()
  	if voice < 0 || voice >= len(p.voices) {
  		return nil, nil, speechErr(96, "unknown voice", false)
  	}
  	if err := p.usable(); err != nil {
  		return nil, nil, err
  	}
  	if err := p.acquire(ctx); err != nil {
  		return nil, nil, err
  	}
  	for try := 0; ; try++ {
  		s, err := p.attempt(ctx, voice, language, text)
  		if err == nil {
  			p.aborts = 0
  			return s.PCM24, s.PCM16, nil
  		}
  		var se *interp.SpeechError
  		if errors.As(err, &se) {
  			return nil, nil, se
  		}
  		p.dropEngine()
  		if ctx.Err() != nil {
  			return nil, nil, speechErr(95, "time limit", false)
  		}
  		p.aborts++
  		if p.aborts >= MaxAborts {
  			p.stopped = true
  			return nil, nil, speechErr(95, "engine stopped after repeated failures", true)
  		}
  		if try > 0 {
  			return nil, nil, speechErr(95, "engine failed", false)
  		}
  	}
  }

  // usable reports a state in which the provider gives no more speech.
  func (p *Provider) usable() error {
  	switch {
  	case p.closed:
  		return speechErr(95, "closed", true)
  	case p.stopped:
  		return speechErr(95, "engine stopped after repeated failures", true)
  	case p.failed != nil:
  		return p.failed
  	}
  	return nil
  }

  // acquire takes the speech slot for this provider (once). A wait ends after SlotWait, after which the provider stays
  // busy, or when the context ends.
  func (p *Provider) acquire(ctx context.Context) error {
  	if p.held {
  		return nil
  	}
  	if p.busy {
  		return speechErr(95, "busy", true)
  	}
  	select {
  	case slot <- struct{}{}:
  		p.held = true
  		return nil
  	default:
  	}
  	t := time.NewTimer(SlotWait)
  	defer t.Stop()
  	select {
  	case slot <- struct{}{}:
  		p.held = true
  		return nil
  	case <-t.C:
  		p.busy = true
  		return speechErr(95, "busy", true)
  	case <-ctx.Done():
  		return speechErr(95, "time limit", false)
  	}
  }

  // attempt runs one synthesis on the current engine, after creating it and prompting the voice where needed. An
  // error that the module reports without a fault while the context is alive belongs to the text: error 5.
  func (p *Provider) attempt(ctx context.Context, voice int, language, text string) (*Sound, error) {
  	if err := p.ensureEngine(ctx); err != nil {
  		return nil, err
  	}
  	v, err := p.ensureVoice(ctx, voice)
  	if err != nil {
  		return nil, err
  	}
  	s, err := p.eng.Synthesize(ctx, v, language, text)
  	if err != nil && !p.eng.dead && ctx.Err() == nil {
  		return nil, speechErr(5, err.Error(), false)
  	}
  	return s, err
  }

  // ensureEngine creates the engine and loads the model from the checked files. A model or engine that cannot be
  // used makes speech unavailable for the rest of the run; a context that ends during the load does not.
  func (p *Provider) ensureEngine(ctx context.Context) error {
  	if p.eng != nil {
  		return nil
  	}
  	if err := phonon.ModelReady(p.root); err != nil {
  		p.failed = speechErr(95, "model not available", true)
  		return p.failed
  	}
  	e, err := New(ctx, p.wasm)
  	if err == nil {
  		if err = p.load(ctx, e); err != nil {
  			e.Close()
  		}
  	}
  	if err != nil {
  		if ctx.Err() != nil {
  			return err
  		}
  		p.failed = speechErr(95, "model or engine failed", true)
  		return p.failed
  	}
  	p.eng, p.prompted = e, map[int]int32{}
  	return nil
  }

  // load reads the tokenizer and the configuration and lets the module read the weights through host_read: ReadAt
  // straight from the model file that phonon.ModelReady has checked. The file is closed when tts_load returns.
  func (p *Provider) load(ctx context.Context, e *Engine) error {
  	tok, err := os.ReadFile(phonon.ModelPath(p.root, modelTokenizer))
  	if err != nil {
  		return err
  	}
  	cfg, err := os.ReadFile(phonon.ModelPath(p.root, modelConfig))
  	if err != nil {
  		return err
  	}
  	f, err := os.Open(phonon.ModelPath(p.root, modelWeights))
  	if err != nil {
  		return err
  	}
  	defer f.Close()
  	st, err := f.Stat()
  	if err != nil {
  		return err
  	}
  	return e.Load(ctx, f, st.Size(), tok, cfg)
  }

  // ensureVoice prompts the voice once per engine. phonon.VoicePath finds and checks the file again. A voice that
  // cannot be read or that the module refuses gives 96. A seventh voice reloads the engine, which frees the others
  // (engine.go wraps no tts_free_voice).
  func (p *Provider) ensureVoice(ctx context.Context, voice int) (int32, error) {
  	if v, ok := p.prompted[voice]; ok {
  		return v, nil
  	}
  	if len(p.prompted) >= MaxVoices {
  		p.dropEngine()
  		if err := p.ensureEngine(ctx); err != nil {
  			return 0, err
  		}
  	}
  	path, err := phonon.VoicePath(p.root, p.dataDir, p.voices[voice].id)
  	if err != nil {
  		return 0, speechErr(96, "voice not available", false)
  	}
  	b, err := os.ReadFile(path)
  	if err != nil {
  		return 0, speechErr(96, "voice not available", false)
  	}
  	v, err := p.eng.AddVoice(ctx, b)
  	if err != nil {
  		if !p.eng.dead && ctx.Err() == nil {
  			return 0, speechErr(96, "voice not available", false)
  		}
  		return 0, err
  	}
  	p.prompted[voice] = v
  	return v, nil
  }

  // dropEngine closes the instance; the next call creates a new one and loads the model again.
  func (p *Provider) dropEngine() {
  	if p.eng != nil {
  		p.eng.Close()
  		p.eng, p.prompted = nil, nil
  	}
  }

  // Close releases the instance and the slot. It is idempotent; later calls return 95. After an instance with the
  // model was closed, the freed memory goes back to the system.
  func (p *Provider) Close() {
  	p.mu.Lock()
  	defer p.mu.Unlock()
  	if p.closed {
  		return
  	}
  	p.closed = true
  	loaded := p.eng != nil
  	p.dropEngine()
  	if p.held {
  		p.held = false
  		<-slot
  	}
  	if loaded {
  		debug.FreeOSMemory()
  	}
  }
  ```

  The provider reads `Engine.dead` (`engine.go:54`) because it is in the same package. A call that the context ends
  closes the module (`WithCloseOnContextDone(true)`, `engine.go:66`, `:148-151`). A context that ends between two
  calls stops the line (`engine.go:373-374`, `:430-433`). Both paths drop the engine here.

- [ ] **Step 3: Prove it.**

  ```bash
  go vet ./internal/wasbas/speech/ && go test ./internal/wasbas/speech/ -count=1
  ```

  Expected: no vet output, then `ok  	aurago/internal/wasbas/speech`. The mirror test passes; the reference and gate
  tests skip.

### Task 5: Opt-in run with the real model

**Files:** `internal/wasbas/speech/provider_test.go` (new)

- [ ] **Step 1: Check.** Run `test ! -e internal/wasbas/speech/provider_test.go && echo free`. Expected: `free`.

- [ ] **Step 2: Create `internal/wasbas/speech/provider_test.go`.**

  ```go
  package speech

  import (
  	"context"
  	"os"
  	"path/filepath"
  	"testing"
  	"time"

  	"aurago/internal/wasbas/service"
  )

  // TestProviderRunsSpeechSound runs a program with the real model through service.Run and the interpreter. It proves
  // the bundle layout, the lazy load of the model and a voice, and the slot. WASBAS_SPEECH_DIR names a Phonon bundle
  // folder (model/, voices/).
  func TestProviderRunsSpeechSound(t *testing.T) {
  	dir := os.Getenv("WASBAS_SPEECH_DIR")
  	if dir == "" {
  		t.Skip("set WASBAS_SPEECH_DIR to a Phonon bundle folder")
  	}
  	if !Supported() {
  		t.Skip("the wazero compiler does not run on this platform")
  	}
  	wasm, err := os.ReadFile(filepath.Join(vendorDir, "wasbas-speech.wasm"))
  	if err != nil {
  		t.Fatal(err)
  	}
  	p := NewProvider(wasm, dir, "")
  	defer p.Close()
  	if len(p.Voices()) == 0 {
  		t.Fatalf("no installed voice in %s", dir)
  	}
  	src := "Print NarratorWait()\nDim s As Integer = SpeechSound(\"Willkommen an Bord.\", \"de\")\nPrint SoundDuration(s) > 0\n"
  	proj, err := service.Project([]service.File{{Path: "main.bas", Text: src}}, "")
  	if err != nil {
  		t.Fatal(err)
  	}
  	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
  	defer cancel()
  	r := service.Run(ctx, proj, service.RunOptions{Speech: p})
  	if r.Status != "done" || r.Stdout != "True\nTrue\n" {
  		t.Fatalf("status %s stdout %q error %+v", r.Status, r.Stdout, r.Error)
  	}
  	if !p.held || len(slot) != 1 {
  		t.Fatal("the provider does not hold the speech slot after a call")
  	}
  	p.Close()
  	if len(slot) != 0 {
  		t.Fatal("Close did not free the speech slot")
  	}
  }
  ```

  `vendorDir` is in `mirror_test.go:10`. `service.RunOptions.Speech` arrives in Task 6, so this file compiles only
  after B3 Task 6. The B2 checkpoint therefore runs it after Task 6 (see below).

- [ ] **Step 3: Prove it compiles once Task 6 is done.** This is deferred to the B2 checkpoint.

### Checkpoint B2

B2's test needs `service.RunOptions.Speech`. Do **Task 6** (B3) now, then run:

```bash
go vet ./internal/wasbas/speech/ ./internal/wasbas/service/
go test ./internal/wasbas/speech/ ./internal/wasbas/service/ -count=1
WASBAS_SPEECH_DIR=C:/Users/Andi/Documents/repo/AuraGo/deploy/phonon go test ./internal/wasbas/speech/ -run '(?i)(TestProviderRunsSpeechSound)' -count=1 -v -timeout 20m
```

Expected:
- No vet output.
- Two `ok` lines.
- `--- PASS: TestProviderRunsSpeechSound`. If `phonon.ModelReady` refuses the folder, report its error; do not copy
  model files anywhere.

- [ ] **Commit B2** with the service file of Task 6. Run detect-changes and the lock wait, then:

  ```bash
  bash /c/disposable/wasbas/phonon-coord/commit-paths.sh -m "feat(wasbas): wazero speech provider for the Go interpreter" -- internal/wasbas/speech/provider.go internal/wasbas/speech/provider_test.go internal/wasbas/service/run.go
  ```

## B3 — Wiring

### Task 6: `service.RunOptions` carries the provider (run inside B2, see Checkpoint B2)

**Files:** `internal/wasbas/service/run.go`

- [ ] **Step 1: Check and impact.**

  ```bash
  git status --short -- internal/wasbas/service/run.go
  node .gitnexus/run.cjs impact "RunOptions" --direction upstream --repo .
  node .gitnexus/run.cjs impact "interpOptions" --direction upstream --repo .
  ```

  - Expected: no status lines. `interpOptions` is expected central.
  - If `RunOptions` is UNKNOWN, confirm with `grep -rn "service.RunOptions{" --include=*.go internal cmd`. It must
    show only `internal/tools/wasbas.go:349`.

- [ ] **Step 2: Cap (`run.go:22-23`).** Old:

  ```go
  	maxAIBudget      = 300 * time.Second
  )
  ```

  New:

  ```go
  	maxAIBudget      = 300 * time.Second
  	maxSpeechBudget  = 150 * time.Second
  )
  ```

- [ ] **Step 3: Fields (`run.go:46-48`).** Old:

  ```go
  	AI        interp.AI
  	AIBudget  time.Duration
  }
  ```

  New:

  ```go
  	AI        interp.AI
  	AIBudget  time.Duration
  	// Speech is the engine behind the wb_tts rows (nil: no speech model); the caller closes it. SpeechBudget is the
  	// synthesis time of a run (0 means 150 s, capped at 150 s); that time is not counted against Timeout either.
  	Speech       interp.Speech
  	SpeechBudget time.Duration
  }
  ```

- [ ] **Step 4: Pass them (`run.go:66`).** Old:

  ```go
  	return interp.Options{Stdin: o.Stdin, Keys: o.Keys, MaxSteps: steps, Timeout: timeout, MaxOutput: output, StartMs: o.StartMs, MaxFrames: max(o.MaxFrames, 0), KeyEvents: o.KeyEvents, Assets: o.Assets, AI: o.AI, AIBudget: min(max(o.AIBudget, 0), maxAIBudget)}
  ```

  New:

  ```go
  	return interp.Options{Stdin: o.Stdin, Keys: o.Keys, MaxSteps: steps, Timeout: timeout, MaxOutput: output, StartMs: o.StartMs, MaxFrames: max(o.MaxFrames, 0), KeyEvents: o.KeyEvents, Assets: o.Assets, AI: o.AI, AIBudget: min(max(o.AIBudget, 0), maxAIBudget), Speech: o.Speech, SpeechBudget: min(max(o.SpeechBudget, 0), maxSpeechBudget)}
  ```

- [ ] **Step 5: Prove it.** Run `go test ./internal/wasbas/service/ -count=1`. Expected:
  `ok  	aurago/internal/wasbas/service`. Then go back to Checkpoint B2.

### Task 7: `WasBasNewSpeech` and the agent tool's run

**Files:** `internal/tools/wasbas.go`

- [ ] **Step 1: Check and impact.**

  ```bash
  git status --short -- internal/tools/wasbas.go
  node .gitnexus/run.cjs impact "wasbasRun" --direction upstream --repo .
  ```

  Expected: no status lines. `wasbasRun` is expected central.

- [ ] **Step 2: Imports (`wasbas.go:21-30`).** Old:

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

  Old:

  ```go
  	"aurago/internal/wasbas/service"
  	"aurago/internal/webassets"
  ```

  New:

  ```go
  	"aurago/internal/wasbas/service"
  	"aurago/internal/wasbas/speech"
  	"aurago/internal/webassets"
  ```

- [ ] **Step 3: Package comment (`wasbas.go:36-37`).** Old:

  ```go
  // and host (Part 0 section 3; host for the P3 key, asset and command log types), so project and diagnostic values are
  // used through the service results; interp, cactus and models only for the on-device AI provider of a run (wasbasAI).
  ```

  New:

  ```go
  // and host (Part 0 section 3; host for the P3 key, asset and command log types), so project and diagnostic values are
  // used through the service results; interp, cactus and models only for the on-device AI provider of a run (wasbasAI),
  // speech and phonon only for its speech provider (wasbasSpeech).
  ```

- [ ] **Step 4: `NoAI` comment (`wasbas.go:98-100`).** Old:

  ```go
  	// NoAI runs the program without the on-device models (a run for a remote A2A peer): its AI jobs answer as when no
  	// model is installed.
  	NoAI bool
  ```

  New:

  ```go
  	// NoAI runs the program without the on-device models and without speech (a run for a remote A2A peer): its AI jobs
  	// and its speech rows answer as when no model is installed.
  	NoAI bool
  ```

- [ ] **Step 5: Wire the run (`wasbas.go:340-349`).** Old:

  ```go
  	var aiTime time.Duration
  	if ai != nil {
  		defer ai.Close()
  		aiTime = wasbasAIBudget
  		answers = &wasbasAIAnswers{AI: ai}
  		ai = answers
  	}
  	rctx, cancel := context.WithTimeout(ctx, timeout+wasbasRunSlack+aiTime)
  	defer cancel()
  	resp := service.Run(rctx, p, service.RunOptions{Stdin: req.Stdin, Keys: req.Keys, MaxSteps: max(req.MaxSteps, 0), Timeout: timeout, StartMs: wasbasStartMs(req.Seed), MaxFrames: frames, KeyEvents: events, Assets: assets, AI: ai})
  ```

  New:

  ```go
  	var aiTime time.Duration
  	if ai != nil {
  		defer ai.Close()
  		aiTime = wasbasAIBudget
  		answers = &wasbasAIAnswers{AI: ai}
  		ai = answers
  	}
  	// The speech provider (nil without the Phonon model) is closed here as well; NoAI turns it off too. Its synthesis
  	// time does not count against the program's time either: the context grows by the speech budget. It returns no
  	// text to the program, so a run with speech needs no isolation.
  	var sp interp.Speech
  	if !req.NoAI {
  		sp = WasBasNewSpeech(cfg)
  	}
  	var speechTime time.Duration
  	if sp != nil {
  		defer sp.Close()
  		speechTime = wasbasSpeechBudget
  	}
  	rctx, cancel := context.WithTimeout(ctx, timeout+wasbasRunSlack+aiTime+speechTime)
  	defer cancel()
  	resp := service.Run(rctx, p, service.RunOptions{Stdin: req.Stdin, Keys: req.Keys, MaxSteps: max(req.MaxSteps, 0), Timeout: timeout, StartMs: wasbasStartMs(req.Seed), MaxFrames: frames, KeyEvents: events, Assets: assets, AI: ai, Speech: sp})
  ```

- [ ] **Step 6: The source (`wasbas.go:456-458`).** Old:

  ```go
  // WasBasNewAI is the provider source of a run: wasbasAI. Tests (also of the agent package) replace it with a scripted
  // provider so that no model file is loaded.
  var WasBasNewAI = wasbasAI
  ```

  New:

  ```go
  // WasBasNewAI is the provider source of a run: wasbasAI. Tests (also of the agent package) replace it with a scripted
  // provider so that no model file is loaded.
  var WasBasNewAI = wasbasAI

  // wasbasSpeechBudget is the synthesis time of one run (interp's default; service caps it at the same number); the
  // run context grows by it when a speech provider is set.
  const wasbasSpeechBudget = 150 * time.Second

  // wasbasSpeechEngine holds the speech engine bytes of the binary's own embedded assets, read and checked once.
  var wasbasSpeechEngine struct {
  	once sync.Once
  	wasm []byte
  	err  error
  }

  // wasbasSpeech returns the speech provider for one run, or nil. A provider exists only when the platform can run the
  // engine, the Phonon model files below phonon.Root() pass their pins, the embedded engine file passes CheckEngine
  // and at least one voice is installed. Downloaded voices come from <DataDir>/phonon/voices. The caller closes it.
  // The result is a nil interface, never a typed nil pointer.
  func wasbasSpeech(cfg *config.Config) interp.Speech {
  	if cfg == nil || !speech.Supported() {
  		return nil
  	}
  	root := phonon.Root()
  	if root == "" || phonon.ModelReady(root) != nil {
  		return nil
  	}
  	wasbasSpeechEngine.once.Do(func() {
  		wasbasSpeechEngine.wasm, wasbasSpeechEngine.err = fs.ReadFile(webassets.Namespace("ui"), "js/vendor/wasbas/wasbas-speech.wasm")
  		if wasbasSpeechEngine.err == nil {
  			wasbasSpeechEngine.err = speech.CheckEngine("wasbas-speech.wasm", wasbasSpeechEngine.wasm)
  		}
  		if wasbasSpeechEngine.err != nil {
  			slog.Warn("WasBas speech is off: the engine file is unusable", "error", wasbasSpeechEngine.err)
  		}
  	})
  	if wasbasSpeechEngine.err != nil {
  		return nil
  	}
  	p := speech.NewProvider(wasbasSpeechEngine.wasm, root, cfg.Directories.DataDir)
  	if len(p.Voices()) == 0 {
  		p.Close()
  		return nil
  	}
  	return p
  }

  // WasBasNewSpeech is the speech provider source of a run: wasbasSpeech. Tests may replace it.
  var WasBasNewSpeech = wasbasSpeech
  ```

- [ ] **Step 7: Prove it.**

  ```bash
  go vet ./internal/tools/ && go test ./internal/tools/ -run '(?i)(TestWasBasRun)' -count=1
  ```

  Expected: no vet output, then `ok  	aurago/internal/tools`. In tests `phonon.Root()` points next to the test binary,
  so the provider is nil and the answers are unchanged.

### Task 8: `wasbas-dev run --speech DIR --speech-engine FILE`

**Files:** `cmd/wasbas-dev/build.go`

- [ ] **Step 1: Check and impact.**

  ```bash
  git status --short -- cmd/wasbas-dev/build.go
  node .gitnexus/run.cjs impact "cmdRun" --direction upstream --repo .
  ```

  Expected: no status lines. If the risk is UNKNOWN, confirm with `grep -rn "cmdRun" cmd/wasbas-dev`. It must show
  the `register` line and the definition.

- [ ] **Step 2: Imports (`build.go:14-19`).** Old:

  ```go
  	"aurago/internal/wasbas/cactus"
  ```

  New:

  ```go
  	"aurago/internal/phonon"
  	"aurago/internal/wasbas/cactus"
  ```

  Old:

  ```go
  	"aurago/internal/wasbas/models"
  )
  ```

  New:

  ```go
  	"aurago/internal/wasbas/models"
  	"aurago/internal/wasbas/speech"
  )
  ```

- [ ] **Step 3: Help text (`build.go:24`).** Old:

  ```go
  	register("run", "[--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--pgo-out FILE] [--pgo-scenario FILE] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--models DIR] [--engine FILE] [--ai-budget-ms N] [--json] PATH", cmdRun)
  ```

  New:

  ```go
  	register("run", "[--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--pgo-out FILE] [--pgo-scenario FILE] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--models DIR] [--engine FILE] [--ai-budget-ms N] [--speech DIR] [--speech-engine FILE] [--json] PATH", cmdRun)
  ```

- [ ] **Step 4: Flags (`build.go:102`).** Old:

  ```go
  	aiBudgetMs := fl.Int64("ai-budget-ms", 0, "total time of the model calls of the run in ms (0 = 300000)")
  ```

  New:

  ```go
  	aiBudgetMs := fl.Int64("ai-budget-ms", 0, "total time of the model calls of the run in ms (0 = 300000)")
  	speechDir := fl.String("speech", "", "Phonon bundle folder with model/ and voices/ for Narrate and SpeechSound (files are checked against their pins; 150 s of synthesis per run)")
  	speechEngine := fl.String("speech-engine", "ui/js/vendor/wasbas/wasbas-speech.wasm", "speech engine file for --speech (must be the pinned wasbas-speech.wasm)")
  ```

- [ ] **Step 5: The provider (`build.go:152-154`).** Old:

  ```go
  		ai = cactus.NewProviderWith(engine, models.NewStore(*modelsDir, noFetch), cactus.Options{NoInterrupt: true})
  		defer ai.Close()
  	}
  ```

  New:

  ```go
  		ai = cactus.NewProviderWith(engine, models.NewStore(*modelsDir, noFetch), cactus.Options{NoInterrupt: true})
  		defer ai.Close()
  	}
  	var sp *speech.Provider
  	if *speechDir != "" {
  		if !speech.Supported() {
  			fmt.Fprintln(stderr, "run: --speech needs an amd64 or arm64 build")
  			return exitUsage
  		}
  		engine, err := os.ReadFile(*speechEngine)
  		if err != nil {
  			fmt.Fprintf(stderr, "run: --speech-engine: %v\n", err)
  			return exitUsage
  		}
  		if err := speech.CheckEngine("wasbas-speech.wasm", engine); err != nil {
  			fmt.Fprintln(stderr, "run: --speech-engine is not the pinned wasbas-speech.wasm")
  			return exitUsage
  		}
  		if err := phonon.ModelReady(*speechDir); err != nil {
  			fmt.Fprintf(stderr, "run: --speech: %v\n", err)
  			return exitUsage
  		}
  		sp = speech.NewProvider(engine, *speechDir, "")
  		defer sp.Close()
  		if len(sp.Voices()) == 0 {
  			fmt.Fprintln(stderr, "run: --speech: no installed voice in the folder's voices/")
  			return exitUsage
  		}
  	}
  ```

- [ ] **Step 6: Pass it (`build.go:187-190`).** Old:

  ```go
  	if ai != nil {
  		opts.AI = ai
  		opts.AIBudget = time.Duration(*aiBudgetMs) * time.Millisecond
  	}
  ```

  New:

  ```go
  	if ai != nil {
  		opts.AI = ai
  		opts.AIBudget = time.Duration(*aiBudgetMs) * time.Millisecond
  	}
  	if sp != nil {
  		opts.Speech = sp
  	}
  ```

  The `if` keeps a typed nil pointer out of the interface.

- [ ] **Step 7: Prove it.**

  ```bash
  go vet ./cmd/wasbas-dev/ && go test ./cmd/wasbas-dev/ -run '(?i)(TestRunModelsFlags)' -count=1
  ```

  Expected: no vet output, then `ok  	aurago/cmd/wasbas-dev`.

### Task 9: `internal/wasbas/AGENTS.md`

**Files:** `internal/wasbas/AGENTS.md`

- [ ] **Step 1: See how the repository treats the file.**

  ```bash
  git ls-files -v -- internal/wasbas/AGENTS.md
  git diff --stat -- internal/wasbas/AGENTS.md
  ```

  - Expected: `H internal/wasbas/AGENTS.md` (tracked, not assume-unchanged), and no diff.
  - If the first prints `h` (assume-unchanged), report it. `commit-paths.sh` still commits the working file.
  - If the diff is not empty, other stages' lines are uncommitted. Make the edit anyway, leave the file **out** of
    the B3 commit, and report it to the coordinator.

- [ ] **Step 2: Add a bullet after the speech-pin bullet (`AGENTS.md:54`).** Old:

  ```text
  both pin copies together, then run `npm run build:wasbas-vendor`.
  ```

  New:

  ```text
  both pin copies together, then run `npm run build:wasbas-vendor`.
  - Go speech provider: `speech/provider.go` implements `interp.Speech` over the plain module. It lists the installed Phonon voices without loading anything. It creates the engine, loads the model (through `host_read`, `ReadAt` straight from the checked `model.q8.gguf`) and prompts each voice (at most 6 per engine) on the first `SpeechSound` that needs them. It has its own one-slot channel, separate from the Cactus slot, held from the first call until `Close`. A wait for the slot ends after 10 s or when the call's context ends. A fault drops the instance and retries once; three faults in a row stop the provider for the run (the browser's `MAX_ABORTS` of 3). `interp` gives every call a context bounded by the run and by `Options.SpeechBudget` (150 s of synthesis per run, not counted against `Timeout`). After the budget, `SpeechSound` raises 95. In Go, `Narrate` checks its arguments and voice but stays silent. The creator closes the provider (`tools.wasbasRun`, `wasbas-dev run --speech`); `Run` does not. A test that needs the real model reads the bundle folder from `WASBAS_SPEECH_DIR`.
  ```

- [ ] **Step 3: Prove it.** Run `grep -c "Go speech provider" internal/wasbas/AGENTS.md`. Expected: `1`.

### Checkpoint B3

1. Write the smoke program with the Write tool to `C:/disposable/wasbas/phonon-coord/p4a-smoke/main.bas`:

   ```basic
   Print NarratorWait()
   Dim s As Integer = SpeechSound("Willkommen an Bord.", "de")
   Print SoundDuration(s) > 0
   ```

2. Run:

   ```bash
   go vet ./internal/wasbas/service/ ./internal/tools/ ./cmd/wasbas-dev/
   go test ./internal/wasbas/service/ ./cmd/wasbas-dev/ -count=1
   go test ./internal/tools/ -run '(?i)(TestWasBasRun)' -count=1
   go run ./cmd/wasbas-dev run --speech C:/Users/Andi/Documents/repo/AuraGo/deploy/phonon C:/disposable/wasbas/phonon-coord/p4a-smoke/main.bas; echo "exit $?"
   go run ./cmd/wasbas-dev run C:/disposable/wasbas/phonon-coord/p4a-smoke/main.bas; echo "exit $?"
   ```

Expected:
- No vet output, then three `ok` lines (service, wasbas-dev, tools).
- With `--speech`: stdout `True` and `True`, then `exit 0`.
- Without it: stdout `False`, stderr `runtime error 95 (Speech model not available) at main.bas:2:…`, then
  `exit status 4` from `go run` and `exit 1`.

- [ ] **Commit B3.** Run detect-changes and the lock wait, then commit. Leave out `AGENTS.md` if Task 9 step 1 said so:

  ```bash
  bash /c/disposable/wasbas/phonon-coord/commit-paths.sh -m "feat(wasbas): speech provider in the agent tool and wasbas-dev run --speech" -- internal/tools/wasbas.go cmd/wasbas-dev/build.go internal/wasbas/AGENTS.md
  ```

## Plan notes for the coordinator

- **F1 changed:**
  - A fault drops the instance and retries once with a new one (browser parity, spec 4.5), so one call can use two
    of the three aborts.
  - One engine keeps at most 6 prompted voices; a seventh reloads it, because `engine.go:29` wraps no
    `tts_free_voice`.
  - Where a call fails because its context ended, the engine is dropped.
- **F2 changed:**
  - New `interp.SpeechError{Code, Detail, Final}` in `tts.go`. It maps provider errors to 5, 96 and 95. `Final`
    marks a permanent failure (model, busy slot, three aborts). Only then, or when the budget is used up, do the
    readiness rows drop to "not available"; one or two aborts do not. The `Speech` interface is unchanged.
  - `ttsCall` reads `it.mc` (`hostcall.go:30-31`), so `hostcall.go` stays untouched.
  - `SoundDuration` in Go now returns samples/16000 for synthesized sounds (`studio.go:47`, `Media.pcmSounds`). File
    sounds stay at 0.
  - Synthesis time extends the run deadline, as `aiTimed` does (`ai.go:282-307`).
  - Voice matching: a name in any case, a language code exactly (lowercase). `language ""` becomes the voice's own
    language. P2b's `tts.js` should match this.
- **F3 changed:**
  - There is no `no_ai` tool parameter. `NoAI` is set internally for A2A runs (`internal/agent/wasbas_tool.go:22`),
    and `prompts/tools_manuals/wasbas.md` never mentions it. So no manual sentence and no agent file change.
  - `WasBasNewSpeech` is called in `tools.wasbasRun` next to `WasBasNewAI` (`wasbas.go:335-349`), and the creator
    closes the provider.
  - Speech also needs `service.RunOptions.Speech` (`service/run.go:36-66`), the only path from the tool to `interp`.
    That is why Task 6 runs inside B2.
  - When a provider exists, the agent's run context grows by 150 s.
- **F5:** no CLI flag test and no provider unit tests, only the two tests of the brief.
- **P2b dependency:** this plan assumes `phonon.ModelReady(root string) error` and
  `phonon.ModelPath(root, name string) string`. Task 4 step 1 checks them.
- **Expected central (HIGH allowed):** `Media`, `Options`, `interp` (struct), `studioCall`, `interpOptions`,
  `wasbasRun`.
- **For P4b, headless behaviour:**
  - **Without the model** (gallery `TestDemos`, conformance, Node, `wasbas-dev run` without `--speech`, the agent on
    hosts without Phonon): `NarratorWait`/`NarratorReady` False, progress 0, no voices, `Narrating` False, level 0.
    `Narrate` and `SpeechSound` raise 95, which a program can catch. `expect.out` records this path.
  - **With the model** (agent with Phonon, `--speech`): `NarratorWait` True, progress 1, voices are the installed
    ones in catalogue order. `Narrate` returns at once and stays silent, so `Narrating` is False at once and the
    level is 0: a `Do While Narrating()` loop ends immediately.
  - `SpeechSound` waits: about 3 s for the first compile in the process, plus the model load, about 0.5 s per new
    voice, and about real time. Its 150 s budget is not counted against the run's `Timeout`. `SoundDuration` is
    samples/16000.
  - `wasbas-speech.wasm` must be in the binary's `ui` asset namespace, as `cactus.wasm` is. Otherwise speech is off
    and a warning is logged.
