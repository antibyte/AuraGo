# WasBas P4c — Part H: QB sound

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** QB files get `SOUND freq, ticks` and `PLAY mml` (Part 0 P4b-28, §4.9). Both words become `ast.QBCallStmt` calls of the private procedures `__QbSound` and `__QbPlay` in the new prelude module `@prelude/qbsound.bas`. That module holds the MML interpreter:
- the commands `T O L < > N P MB MF ML MN MS`, the accidentals `+ # -` and dots;
- note numbering where octave 3 starts at middle C and `N46` is 440 Hz, with the defaults T120 L4 O4 MN MF;
- the SOUND tick conversion, the 10000 ms tone split, and the rules for 20000 Hz (silence) and 37 Hz (error 5);
- MB and MF.

Tones go out through the existing `Sound` builtin (`wb_snd.tone`, square wave). Rests and articulation gaps are tones of frequency 0. In MF mode the statement waits with `Sleep` for the total length.

**Architecture:**
- **Parser.** A new file `parser/qb_sound.go` registers `sound` and `play` in `qbStmtWords` in its own `init()`, as F.3 says. `parseQBSound` and `parseQBPlay` build the node with F2's `p.qbCall(t, "qbsound", proc, ast.QBNeedSound, args)`. `PLAY ON`, `PLAY OFF` and `PLAY STOP` are checked first and go to `p.rejectWord()`, which reports WB4104, following the model of `parseKey`.
- **Sema and lowering.** No code. F2's generic QBCallStmt handler checks the call against the prelude procedure, which is a Sub with all ByVal parameters. F2's sema inclusion adds the module by its `Need` bit. Lowering emits a user call, so ON ERROR, ERL and RESUME NEXT see the user's statement.
- **Prelude.** `qbsound.bas` is modern BASIC and all of it is Private. Module-level state (`qsTempo`, `qsLength`, `qsOctave`, `qsArt`, `qsBack`) lasts for the run. A ready flag sets the defaults on first use, so nothing depends on the order of initializers.
- **Hosts.** No change. `wb_snd.tone` and `wb.sleep` already exist in Go, Node and the browser. In the Go machine and the Node host, `Sleep` moves the virtual clock forward and `TIMER` reads it. That is how the conformance programs observe sound.
- **qbwords.** The F2 line `add(statements, later, "SOUND", "PLAY")` is replaced by a names entry, so the `PLAY(n)` function gives WB4001 instead of silently becoming an implicit array. `Statements()` gains `"sound", "play"`.
- No generated files. `qbsound` is included only by need, so the `testdata/ir/qb_*` goldens do not change (§20.3). `qbwords.Statements()` is not a hashed handbook input.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. The prelude is WasBas modern BASIC. Git Bash runs the commit helper.

**Files:**
- Create `internal/wasbas/prelude/qbsound.bas`: the SOUND procedure and the MML interpreter.
- Create `internal/wasbas/parser/qb_sound.go`: the SOUND and PLAY statement parsers.
- Create `internal/wasbas/interp/qbsound_test.go`: the one Go test (the command log).
- Create `internal/wasbas/testdata/sema/qb_sound.bas`: the parse and sema expectations.
- Create `internal/wasbas/testdata/conformance/qb_sound_{play_timing,sound_ticks,background,errors,state,long}.bas` and `.out` (12 files).
- Modify `internal/wasbas/prelude/prelude.go`: the embed, and the module list line.
- Modify `internal/wasbas/prelude/prelude_test.go`: the `uses` entry `"qbsound"`.
- Modify `internal/wasbas/qbwords/qbwords.go`: the SOUND/PLAY `later` line, and `Statements()`.

H1 is the only task of this part. It runs in batch 11 (wave 3b), after F2 (batch 9), F3 and J2 (batch 10).

---

## Part 0 change requests

- **CR-H1 (§3 row H, §20.2).** H1 does not edit `parser/qb_stmt.go`. It creates `parser/qb_sound.go` with its own `init()`, as F.3 and F.4 require ("H1 and J2 do not need the init() block of this file"). The `PLAY ON|OFF|STOP` check lives in `parseQBPlay`. After this change the writers of `qb_stmt.go` are F2 and J2 only.
- **CR-H2 (§3 row H, §14).** H1 also touches files that the outline does not name:
  - `qbwords/qbwords.go`, as F.4 and CR-F14 foresee;
  - `prelude/prelude_test.go`, because `TestModulesCompile` requires a `uses` program for every module;
  - `testdata/sema/qb_sound.bas`;
  - `interp/qbsound_test.go`. The one Go test lives in `interp` because only `interp.Result` exposes the command log.
- **CR-H3 (§4.10, §1 "Sound: PLAY(n) and NOISE" out of scope).** H1 replaces the F2 line `add(statements, later, "SOUND", "PLAY")` with `names["play"] = Word{later, "PLAY(n)"}` and a comment. Without that entry, `x = PLAY(0)` would create an implicit array and return 0 without any error. With it, sema reports WB4001 "'PLAY(n)' is not supported in this version of WasBas". The `later` const stays in use.
- **CR-H4 (F.4 `Statements()` anchor, gofmt).** F.4 says each part inserts `out = append(...) // P4c H1|J2` after the `// P4c F2` line. H1 does it differently:
  - It inserts `out = append(out, "sound", "play")` **before** the F2 line, with no trailing comment.
  - It anchors on `		"common", "swap", "mid$", "write", "system", "key"}`, which neither F2 nor J2 changes.

  The reason: gofmt aligns the trailing comments of consecutive lines. If J2's commented line is longer than F2's, gofmt re-pads F2's line, so its exact text is unknown to H. A commented H1 line in that block would also need padding that H cannot predict. The order of `Statements()` does not matter, because `manual.ExpectedNames` puts the words in a set.
- **CR-H5 (anchors).** `C:/disposable/wasbas/p4c/parts/F-2.md` did not exist while this part was written (checked several times, last at the end). So H1's Old texts come only from F's contract F.4:
  - the `prelude.go` pair `//go:embed qbscreen.bas` / `var qbscreenText string`;
  - the line `		{Name: "qbscreen", Path: "@prelude/qbscreen.bas", Text: qbscreenText, Need: ast.QBNeedScreen},`;
  - the `qbwords.go` line `	add(statements, later, "SOUND", "PLAY")`.

  F.4 gives no text for F2's `"qbscreen"` `uses` entry. So the `prelude_test.go` edit anchors on main's `	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +` line, which puts `"qbsound"` after `"qbscreen"`. F2 and F3 must keep these lines byte for byte. §20.2 names F3 as the earlier `prelude.go` writer, but CR-F7 moved that file to F2; F3 must not change these lines either. If F2's real text differs, the executor fixes only the Old text, not the New content.
- **CR-H6 (P4b-28, rules the overview leaves open).** `qbsound.bas` implements these rules. L3 documents them.
  1. **SOUND duration.** ms = Int(ticks·5000/91 + 0.5). 5000/91 is exactly 1000/18.2, and halves round up.
     - ticks outside 0..65535, or NaN, raise 5.
     - A result of 0 ms queues nothing and does not wait. QBasic's "SOUND f, 0 stops the current sound" has no counterpart.
  2. **SOUND frequency.** Above 20000 Hz the tone is silence, and that includes values above QBasic's 32767 limit, where QBasic raises 5. Below 37, or NaN, raises 5.
  3. **PLAY note length.** A note's full length is 240000/(T·n) ms, times 1.5 per dot.
     - The sounding part is round(full·k/8), with k = 7 (MN), 8 (ML) or 6 (MS).
     - The rest of round(full) is a gap of frequency 0.
     - Frequencies are round(440·2^((N−46)/12)).
     - PLAY waits for the sum of round(full).
  4. **One-hour cap.** A note or pause longer than one hour (3,600,000 ms) raises 5. This bounds one note to 360 tone calls, and an absurd number of dots gives error 5 instead of an overflow (error 6).
  5. **Syntax.**
     - Spaces are skipped and lower case is accepted.
     - `X`, `=` and every unknown character raise 5, as DRAW does in F.2.
     - A missing or out-of-range number raises 5. The ranges are: O 0..6, lengths 1..64, T 32..255, N 0..84, and a note after `+ # -` within 1..84.
     - `<` at octave 0 and `>` at octave 6 do nothing.
  6. **Errors.** An error stops the PLAY at once.
     - Tones already queued by that string stay queued.
     - Settings already changed by it stay changed.
     - The statement does not wait.
  7. **MB and MF.** The mode in effect at the end of the string decides whether that PLAY waits.
     - MF waits only for the statement's own notes, not for notes queued earlier in MB mode.
     - MB never blocks, because there is no 32-note buffer.
  8. **State.** T, L, O, MN/ML/MS and MB/MF last for the run, and every PLAY and SOUND statement shares them. SOUND follows MB/MF too.
- **CR-H7 (§11, §12 observability).** Conformance compares only stdout, screen, stop and error, so the `qb_sound_*` programs observe sound in two ways:
  - They print TIMER deltas. `Sleep` moves the virtual clock forward in Go and in Node.
  - They print ERR and ERL.

  Exact tone arguments are checked only by the Go test, through `Result.Log`. Its ring keeps 64 entries; the test logs 11.

  An uncaught error inside `qbsound.bas` reports a `qbsound.bas` line. That is the coordinator's P4b decision, and reporting at the first user frame is still only a P4c candidate. So every error program traps with ON ERROR, and no program uses `expect-error`.
- **CR-H8 (F2 doc comment).** H1 does not touch the `Modules()` doc comment, which F2 rewrites. F2 should name the final order of §9 there ("exceptions, collections, vec, qb, qbscreen, qbsound"). Otherwise the comment stays one module short until a review fix.

---

### Task H1: SOUND and PLAY through the qbsound prelude

**Files:**
- Create: `internal/wasbas/prelude/qbsound.bas`, `internal/wasbas/parser/qb_sound.go`
- Create: `internal/wasbas/interp/qbsound_test.go`, `internal/wasbas/testdata/sema/qb_sound.bas`
- Create: `internal/wasbas/testdata/conformance/qb_sound_play_timing.bas`, `.out`; `qb_sound_sound_ticks.bas`, `.out`; `qb_sound_background.bas`, `.out`; `qb_sound_errors.bas`, `.out`; `qb_sound_state.bas`, `.out`; `qb_sound_long.bas`, `.out`
- Modify: `internal/wasbas/prelude/prelude.go`, `internal/wasbas/prelude/prelude_test.go`, `internal/wasbas/qbwords/qbwords.go`
- Test: `go test ./internal/wasbas/interp/ -run '(?i)(TestQBSoundLog)'`, `./internal/wasbas/sema/`, `./internal/wasbas/prelude/`, `./internal/wasbas/parser/`, conformance `TestConformance/cases/qb_sound_` + `TestCorpusLint` + `TestCorpusCounts`, manual `TestFresh`/`TestCoverage`, `npm run test:wasbas`

Minimal tests (P4b-1, §12 H1):
- **The Go test.** The command log of `PLAY "T120 L4 O4 CDE"` holds the 3 notes with exact frequency and ms. A few more lines pin what conformance cannot observe: N46, ML, P, MB, the 10000 ms split and the 20000 Hz rule.
- **Six `qb_sound_*` programs.** Five print TIMER deltas. One prints ERR and ERL for each error-5 rule.
- **One sema expect file.** It pins that `PLAY ON|OFF|STOP` takes precedence, the missing comma, and `PLAY(n)`.
- **The `qbsound` entry** that `TestModulesCompile` requires.

Tests this task breaks, and how it fixes them:
- **`prelude.TestModulesCompile`.** Every module needs a `uses` program, so the task adds `"qbsound"`.
- **Nothing else.** No IR, parse or handbook golden changes. `qbsound` is included only by need, `Statements()` is not hashed, and handbook coverage is "partial" after F0, so the new name `play` is only logged.

- [ ] **Step 1: Impact checks for the edited Go functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Modules" --direction upstream --repo .
```
Expected:
- The callers are `sema.(*checker).preludeModules` (or the inclusion code in `sema/prelude.go`), `manual.PreludeNames` and the two prelude tests. Risk is LOW or MEDIUM.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN, or a result that mixes in other `Modules` symbols: confirm with `git grep -n "prelude.Modules()" -- internal/wasbas` and go on. It shows exactly 4 hits: `manual/run.go`, `prelude/exceptions_test.go`, `prelude/prelude_test.go` and `sema/prelude.go`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Statements" --direction upstream --repo .
```
Expected:
- The one caller is `manual.ExpectedNames`. Risk is LOW.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN, or a mix with other `Statements` symbols: confirm with `git grep -n "qbwords.Statements()" -- internal/wasbas` (one hit, `manual/run.go`) and go on.

The third edited function is the `init()` of `qbwords`. The Go runtime calls it and it has no callers, so no impact command is needed.

- [ ] **Step 2: Write the failing Go test**

File: `internal/wasbas/interp/qbsound_test.go`
```go
package interp

import (
	"encoding/json"
	"testing"
)

// TestQBSoundLog pins the tones that the qbsound prelude queues (P4c H1, Part 0
// P4b-28). PLAY "T120 L4 O4 CDE" gives three MN notes of round(500*7/8) = 438
// ms at round(440*2^(k/12)) = 523, 587 and 659 Hz (N49, N51, N53), each
// followed by a 62 ms rest, and waits 1500 ms. Then, in MB mode: N46 is 440 Hz,
// ML sounds the full 500 ms, P8 is a 250 ms rest, SOUND 500, 200 lasts
// round(200*5000/91) = 10989 ms in two tones, a frequency above 20000 Hz is
// silence, and none of them waits.
func TestQBSoundLog(t *testing.T) {
	src := joinLines("'$DIALECT: QB", `PLAY "T120 L4 O4 CDE"`, `PLAY "MB ML O3 N46 P8"`, "SOUND 500, 200", "SOUND 25000, 1")
	want := []string{"[523,438,0]", "[0,62,0]", "[587,438,0]", "[0,62,0]", "[659,438,0]", "[0,62,0]",
		"[440,500,0]", "[0,250,0]", "[500,10000,0]", "[500,989,0]", "[0,55,0]"}
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.VirtualMs != 1500 || len(r.Log.Last) != len(want) {
			t.Fatalf("run %d: stop %s virtual %d logged %d error %+v internal %q", i, r.Stop, r.VirtualMs, len(r.Log.Last), r.Error, r.Internal)
		}
		for k, args := range want {
			w := `{"name":"wb_snd.tone","args":` + args + `}`
			if b, err := json.Marshal(r.Log.Last[k]); err != nil || string(b) != w {
				t.Errorf("run %d: tone %d = %s (%v), want %s", i, k, b, err, w)
			}
		}
	}
}
```

How the expected values are derived:
- **Frequencies.** O4 C is N = 4·12 + 1 = 49, so it plays 440·2^(3/12) = 523.25 Hz, which rounds to 523. D is N51: 587.33 → 587. E is N53: 659.26 → 659. N46 is 440·2^0 = 440 exactly.
- **T120 L4.** full = 240000/(120·4) = 500 ms. MN sounds Int(500·7/8 + 0.5) = Int(438.0) = 438 ms, and the gap is 500 − 438 = 62 ms.
- **ML** sounds the full 500 ms, with no gap. P8 = 240000/(120·8) = 250 ms.
- **SOUND 500, 200** lasts Int(1000000/91 + 0.5) = Int(10989.51) = 10989 ms. The 10000 ms split turns that into 10000 + 989.
- **SOUND 25000, 1** lasts Int(5000/91 + 0.5) = Int(55.45) = 55 ms, at frequency 0.
- **The clock.** Only the first PLAY waits (MF, 3 × 500 ms); after it everything is MB, so `VirtualMs` = 1500. `wb.sleep` is not a `wb_gfx`/`wb_snd`/`wb_in` call, so it is not logged.

- [ ] **Step 3: Write the sema expectations**

File: `internal/wasbas/testdata/sema/qb_sound.bas`
```basic
'$DIALECT: QB
' qb_sound: SOUND and PLAY parse to qbsound calls; PLAY ON, OFF and STOP stay event trapping; PLAY(n) is rejected
SOUND 440, 2
PLAY "C" + CHR$(68)
PLAY ON ' expect: WB4104 @5:1
PLAY OFF ' expect: WB4104 @6:1
PLAY STOP ' expect: WB4104 @7:1
SOUND 440: ' expect: WB1010 @8:10
x = PLAY(0) ' expect: WB4001 @9:5
```

What each line checks:
- Lines 3 and 4 must give no diagnostic. That pins the parse, F2's argument count and coercion checks against `__QbSound(Double, Double)` and `__QbPlay(String)`, and the module inclusion.
- Line 8: `expect` reports WB1010 at the `:` (column 10). `skipBad` then builds no node.
- Line 9: `PLAY` starts at column 5.

- [ ] **Step 4: Write the six conformance programs**

All the timing programs share the SUB `Lap`. It prints the milliseconds since the last lap, as `CLNG((TIMER - t0) * 1000)`. `STR$` of a non-negative number has a leading space. Every `.out` file ends with one newline after its last line.

File: `internal/wasbas/testdata/conformance/qb_sound_play_timing.bas`
```basic
'$DIALECT: QB
' qb_sound_play_timing: in MF mode PLAY waits for its notes; L, dots, P, N and T set the milliseconds
DIM SHARED t0 AS DOUBLE
t0 = TIMER
PLAY "CDE"
Lap "CDE"
PLAY "L8 CDEF"
Lap "L8 CDEF"
PLAY "C4. D2.."
Lap "C4. D2.."
PLAY "P4 N0 N46"
Lap "P4 N0 N46"
PLAY "T240 C L16 C C"
Lap "T240"
PLAY "t60 o2 c+8 d-8"
Lap "t60"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_sound_play_timing.out`
```text
CDE 1500
L8 CDEF 1000
C4. D2.. 3000
P4 N0 N46 1000
T240 251
t60 1000
```

How each line is derived. A full note is 240000/(T·n) ms; PLAY waits for the sum of round(full).
- `CDE`: at the defaults T120 L4, each note is 500 ms, 3 × 500 = 1500.
- `L8 CDEF`: each note is 250 ms, 4 × 250 = 1000. L8 stays in effect.
- `C4. D2..`: 500·1.5 = 750, plus 1000·1.5·1.5 = 2250, gives 3000.
- `P4 N0 N46`: P4 is 500 ms. N0 (a rest) and N46 use L8, 250 ms each. 500 + 250 + 250 = 1000.
- `T240 C L16 C C`: C at L8 is 125 ms. At L16 a note is 62.5 ms, and Int(62.5 + 0.5) = 63, twice. 125 + 63 + 63 = 251.
- `t60 o2 c+8 d-8`: lower case is accepted. At T60 an eighth is 500 ms, 2 × 500 = 1000.

File: `internal/wasbas/testdata/conformance/qb_sound_sound_ticks.bas`
```basic
'$DIALECT: QB
' qb_sound_sound_ticks: SOUND f, ticks waits round(ticks * 1000 / 18.2) ms; 0 ticks waits nothing; above 20000 Hz is silence
DIM SHARED t0 AS DOUBLE
t0 = TIMER
SOUND 440, 18.2
Lap "18.2"
SOUND 1000, 1
Lap "1"
SOUND 300, 9.1
Lap "9.1"
SOUND 880, 0
Lap "0"
SOUND 25000, 2
Lap "2 at 25000 Hz"
SOUND 500, 200
Lap "200"
SOUND 37, .5
Lap ".5"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_sound_sound_ticks.out`
```text
18.2 1000
1 55
9.1 500
0 0
2 at 25000 Hz 110
200 10989
.5 27
```

How each line is derived, with ms = Int(ticks·5000/91 + 0.5):
- `18.2`: as a Single, the literal is 18.2000007629…, and 91000.0038/91 = 1000.00004 → 1000. As a Double the result is 1000 as well.
- `1`: 5000/91 = 54.945 → 55.
- `9.1`: 9.1000003815·5000/91 = 500.00002 → 500.
- `0`: 0 ticks queue nothing and do not wait.
- `2 at 25000 Hz`: 10000/91 = 109.89 → 110. The tone is silent but still waits.
- `200`: 1000000/91 = 10989.01 → 10989 (two tones).
- `.5`: 2500/91 = 27.47 → 27. 37 Hz is the lowest allowed frequency.

File: `internal/wasbas/testdata/conformance/qb_sound_background.bas`
```basic
'$DIALECT: QB
' qb_sound_background: after MB, PLAY and SOUND return at once until MF; the mode at the end of the string decides
DIM SHARED t0 AS DOUBLE
t0 = TIMER
PLAY "MB CDE"
Lap "MB CDE"
SOUND 440, 18.2
Lap "SOUND in MB"
PLAY "C"
Lap "C still MB"
PLAY "MF C"
Lap "MF C"
SOUND 440, 18.2
Lap "SOUND in MF"
PLAY "CD MB"
Lap "CD MB"
PLAY "MF"
Lap "MF alone"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_sound_background.out`
```text
MB CDE 0
SOUND in MB 0
C still MB 0
MF C 500
SOUND in MF 1000
CD MB 0
MF alone 0
```

How each line is derived:
- MB lasts across statements and applies to SOUND as well.
- `MF C` waits for its 500 ms note, and `SOUND 440, 18.2` in MF mode waits 1000 ms.
- `CD MB` ends in MB, so it does not wait.
- `MF` alone has no notes of its own, so it waits 0 ms (CR-H6 item 7).

File: `internal/wasbas/testdata/conformance/qb_sound_errors.bas`
```basic
'$DIALECT: QB
' qb_sound_errors: bad SOUND arguments and bad MML raise error 5 at the PLAY or SOUND line; ERL and RESUME NEXT work there
ON ERROR GOTO 900
10 SOUND 36, 1
20 SOUND 440, -1
30 SOUND 440, 65536
40 PLAY "O7"
50 PLAY "L65"
60 PLAY "T31"
70 PLAY "N85"
80 PLAY "P0"
90 PLAY "C0"
100 PLAY "O0 C-"
110 PLAY "O6 B+"
120 PLAY "L"
130 PLAY "MQ"
140 PLAY "C X"
150 PRINT "done at" + STR$(TIMER)
END
900 PRINT "error" + STR$(ERR) + " in" + STR$(ERL)
RESUME NEXT
```

File: `internal/wasbas/testdata/conformance/qb_sound_errors.out`
```text
error 5 in 10
error 5 in 20
error 5 in 30
error 5 in 40
error 5 in 50
error 5 in 60
error 5 in 70
error 5 in 80
error 5 in 90
error 5 in 100
error 5 in 110
error 5 in 120
error 5 in 130
error 5 in 140
done at 0
```

Which rule each line breaks:
- Line 10: the 37 Hz rule.
- Lines 20 and 30: ticks outside 0..65535.
- Line 40: octave 7. Line 50: L65. Line 60: T31.
- Line 70: N85. Line 80: P0. Line 90: a C0 length.
- Line 100: O0 C- is note 0.
- Line 110: O6 B+ is note 85.
- Line 120: L without a number. Line 130: an unknown M command.
- Line 140: `C X` first queues a C (O6, 500 ms), then raises at `X` before the wait.

`TIMER` is still 0 at line 150, so no failed statement waited. This rests on the F2 lowering: an error in the prelude procedure unwinds to the user's QBCallStmt, as it would for a CALL.

File: `internal/wasbas/testdata/conformance/qb_sound_state.bas`
```basic
'$DIALECT: QB
' qb_sound_state: T, L and O last across PLAY statements and SUBs; < and > stop at octaves 0 and 6; any string expression plays
DIM SHARED t0 AS DOUBLE
t0 = TIMER
PLAY "T150 L8"
Lap "set"
PLAY "C"
Lap "C"
Tune "o6 >>> b < c"
Lap "tune"
m$ = "o0 <<< c"
PLAY m$ + " d"
Lap "low"
PLAY "T120"
Lap "T120"
FOR i% = 1 TO 2
    PLAY "N" + LTRIM$(STR$(i% * 40))
NEXT
Lap "N40 N80"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB

SUB Tune (s$)
    PLAY s$
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_sound_state.out`
```text
set 0
C 200
tune 400
low 400
T120 0
N40 N80 500
```

How each line is derived:
- `set`: T150 L8 changes settings only.
- `C`: 240000/(150·8) = 200 ms.
- `tune`: `>>>` stays at O6, and B is N84, the highest note. `<` gives O5, then C. 2 × 200 = 400. If `>` were not capped, this would be error 5 and the program would stop.
- `low`: `<<<` stays at O0, then C (N1) and D (N3). 2 × 200 = 400.
- `T120`: settings only.
- `N40 N80`: L8 at T120 is 250 ms, 2 × 250 = 500.

File: `internal/wasbas/testdata/conformance/qb_sound_long.bas`
```basic
'$DIALECT: QB
' qb_sound_long: notes and SOUND waits longer than the 10000 ms tone limit; a note over one hour raises error 5
DIM SHARED t0 AS DOUBLE
ON ERROR GOTO 900
t0 = TIMER
PLAY "T32 L1 C"
Lap "T32 L1"
PLAY "C..."
Lap "dots"
SOUND 100, 1000
Lap "1000 ticks"
SOUND 100, 65535
Lap "65535 ticks"
PLAY "C................"
Lap "16 dots"
END
900 PRINT "error" + STR$(ERR)
RESUME NEXT

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_sound_long.out`
```text
T32 L1 7500
dots 25313
1000 ticks 54945
65535 ticks 3600824
error 5
16 dots 0
```

How each line is derived:
- `T32 L1`: 240000/32 = 7500 ms.
- `dots`: 7500·1.5³ = 25312.5, and Int(25313.0) = 25313. The note is played as tones of 10000 + 10000 + 2148 ms (MN), plus a 3165 ms gap.
- `1000 ticks`: 5000000/91 = 54945.05 → 54945.
- `65535 ticks`: 327675000/91 = 3600824.18 → 3600824. That is the longest possible SOUND, played as 361 tones.
- `16 dots`: the string is `C` followed by 16 dots. 7500·1.5^15 = 3284179.7 is still allowed, but 7500·1.5^16 = 4926306.2 exceeds 3600000. That raises error 5 before any tone, and RESUME NEXT prints a lap of 0.

- [ ] **Step 5: Run the new tests and see them fail**

```bash
go test ./internal/wasbas/interp/ -run '(?i)(TestQBSoundLog)' -count=1
```
Expected: FAIL. `TestQBSoundLog` stops with `sema errors:`, which lists WB4001 for `PLAY` and `SOUND`.

```bash
go test ./internal/wasbas/sema/ -run 'TestExpect/qb_sound$' -count=1
```
Expected: FAIL. The report shows these mismatches:
- unexpected WB4001 at 3:1, 4:1 and 8:1;
- the expected WB1010 @8:10 is missing;
- the expected WB4001 @9:5 is missing.

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_sound_' -count=1
```
Expected: FAIL. Each of the six `qb_sound_*` subtests reports error diagnostics with WB4001.

- [ ] **Step 6: Write the qbsound prelude module**

File: `internal/wasbas/prelude/qbsound.bas`
```basic
' qbsound.bas: SOUND and PLAY of QB files (P4b-28, P4c Part H). The parser
' turns SOUND f, ticks into __QbSound and PLAY s into __QbPlay (ast.QBCallStmt
' with ast.QBNeedSound). Both queue square-wave tones with the Sound builtin
' (wb_snd.tone); rests and articulation gaps are tones of frequency 0. In MF
' mode (the default) they then wait with Sleep for the total length; in MB mode
' they return at once. The file is modern BASIC: every procedure is Private and
' uses only __Raise and modern builtins.

' The PLAY state lasts for the whole run. Every value is zero until __QsStart
' sets the defaults T120 L4 O4 MN MF on first use.
Private qsReady As Boolean
Private qsTempo As Integer  ' T: quarter notes per minute, 32-255
Private qsLength As Integer ' L: the default note is a 1/L note, 1-64
Private qsOctave As Integer ' O: 0-6; octave 3 starts at middle C
Private qsArt As Integer    ' eighths of a note that sound: MN 7, ML 8, MS 6
Private qsBack As Boolean   ' MB True, MF False

Private Sub __QsStart()
    If Not qsReady Then
        qsReady = True
        qsTempo = 120
        qsLength = 4
        qsOctave = 4
        qsArt = 7
        qsBack = False
    End If
End Sub

' __QsTone queues freq Hz for ms (>= 0) ms as tones of at most 10000 ms.
Private Sub __QsTone(freq As Double, ms As Long)
    Dim remain As Long = ms
    Do While remain > 10000
        Sound freq, 10000, 0
        remain = remain - 10000
    Loop
    If remain > 0 Then Sound freq, CInt(remain), 0
End Sub

' __QsWait sleeps ms in MF mode, in chunks of 1e9 ms; in MB mode it returns.
Private Sub __QsWait(ms As Long)
    Dim remain As Long = ms
    If qsBack Then remain = 0
    Do While remain > 1000000000
        Sleep 1000000000
        remain = remain - 1000000000
    Loop
    If remain > 0 Then Sleep CInt(remain)
End Sub

' SOUND f, ticks: ms = round(ticks * 1000 / 18.2) = Int(ticks * 5000 / 91 + 0.5),
' and 0 ms queues nothing. A frequency below 37 (or NaN) or ticks outside
' 0..65535 raise 5; a frequency above 20000 Hz is silence.
Private Sub __QbSound(freq As Double, ticks As Double)
    Dim f As Double = freq
    Dim ms As Long
    __QsStart
    If Not (freq >= 37) OrElse Not (ticks >= 0 AndAlso ticks <= 65535) Then __Raise(5)
    If freq > 20000 Then f = 0
    ms = CLng(Int(ticks * 5000 / 91 + 0.5))
    If ms > 0 Then
        __QsTone f, ms
        __QsWait ms
    End If
End Sub

' __QsNum reads the decimal number at p and moves p past it; -1 when there is
' none. Values above 999999 stop growing, so a range check rejects them.
Private Function __QsNum(s As String, ByRef p As Integer) As Integer
    Dim v As Integer = -1
    Dim d As Integer
    Do While p <= Len(s)
        d = Asc(Mid(s, p, 1)) - 48
        If d < 0 OrElse d > 9 Then Exit Do
        If v < 0 Then v = 0
        If v < 100000 Then v = v * 10 + d
        p = p + 1
    Loop
    Return v
End Function

' __QsDots counts the dots at p and moves p past them.
Private Function __QsDots(s As String, ByRef p As Integer) As Integer
    Dim n As Integer = 0
    Do While p <= Len(s) AndAlso Mid(s, p, 1) = "."
        n = n + 1
        p = p + 1
    Loop
    Return n
End Function

' __QsFull is the length of a 1/size note: 240000 / (T * size) ms, times 1.5
' per dot. A note longer than one hour (3600000 ms) raises 5.
Private Function __QsFull(size As Integer, dots As Integer) As Double
    Dim ms As Double = 240000 / (qsTempo * size)
    Dim i As Integer
    For i = 1 To dots
        ms = ms * 1.5
        If ms > 3600000 Then __Raise(5)
    Next
    Return ms
End Function

' __QsNote queues note n (1-84) for round(full * qsArt / 8) ms and a rest up to
' round(full); n = 0 is a rest of round(full). It returns round(full).
Private Function __QsNote(n As Integer, full As Double) As Long
    Dim fullMs As Long = CLng(Int(full + 0.5))
    Dim onMs As Long
    If n = 0 Then
        __QsTone 0, fullMs
    Else
        onMs = CLng(Int(full * qsArt / 8 + 0.5))
        __QsTone Int(440 * 2 ^ ((n - 46) / 12) + 0.5), onMs
        If fullMs > onMs Then __QsTone 0, fullMs - onMs
    End If
    Return fullMs
End Function

' PLAY mml: the commands of Part 0 P4b-28. Spaces are skipped and lower case is
' upper case. Any other character, X and = included, raises 5, and so does a
' number out of range; tones already queued stay queued and PLAY does not wait
' then. The MB or MF mode in effect at the end of the string decides the wait.
Private Sub __QbPlay(mml As String)
    Dim s As String = Replace(UCase(mml), " ", "")
    Dim p As Integer = 1
    Dim c As String
    Dim n As Integer
    Dim v As Integer
    Dim total As Long = 0
    __QsStart
    Do While p <= Len(s)
        c = Mid(s, p, 1)
        p = p + 1
        Select Case c
            Case "A", "B", "C", "D", "E", "F", "G"
                ' C is note 1 of octave 0, so O4 C is N49 and O3 A is N46 (440 Hz).
                n = qsOctave * 12 + InStr("C D EF G A B", c)
                c = Mid(s, p, 1)
                If c = "+" OrElse c = "#" Then
                    n = n + 1
                    p = p + 1
                ElseIf c = "-" Then
                    n = n - 1
                    p = p + 1
                End If
                v = __QsNum(s, p)
                If v < 0 Then v = qsLength
                If v < 1 OrElse v > 64 OrElse n < 1 OrElse n > 84 Then __Raise(5)
                total = total + __QsNote(n, __QsFull(v, __QsDots(s, p)))
            Case "N"
                n = __QsNum(s, p)
                If n < 0 OrElse n > 84 Then __Raise(5)
                total = total + __QsNote(n, __QsFull(qsLength, __QsDots(s, p)))
            Case "P"
                v = __QsNum(s, p)
                If v < 1 OrElse v > 64 Then __Raise(5)
                total = total + __QsNote(0, __QsFull(v, __QsDots(s, p)))
            Case "O"
                v = __QsNum(s, p)
                If v < 0 OrElse v > 6 Then __Raise(5)
                qsOctave = v
            Case "<"
                If qsOctave > 0 Then qsOctave = qsOctave - 1
            Case ">"
                If qsOctave < 6 Then qsOctave = qsOctave + 1
            Case "L"
                v = __QsNum(s, p)
                If v < 1 OrElse v > 64 Then __Raise(5)
                qsLength = v
            Case "T"
                v = __QsNum(s, p)
                If v < 32 OrElse v > 255 Then __Raise(5)
                qsTempo = v
            Case "M"
                c = Mid(s, p, 1)
                p = p + 1
                If c = "F" Then
                    qsBack = False
                ElseIf c = "B" Then
                    qsBack = True
                ElseIf c = "N" Then
                    qsArt = 7
                ElseIf c = "L" Then
                    qsArt = 8
                ElseIf c = "S" Then
                    qsArt = 6
                Else
                    __Raise(5)
                End If
            Case Else
                __Raise(5)
        End Select
    Loop
    __QsWait total
End Sub
```

Notes for the executor:
- **Note numbering.** The InStr positions in "C D EF G A B" are C 1, D 3, E 5, F 6, G 8, A 10 and B 12, so `+`, `#` and `-` reach the semitones in between.
- **Arithmetic.** Every value stays inside its type under Option Checked:
  - `qsTempo * size` is at most 255·64 = 16320;
  - every ms value is at most 3600824, or a Long total;
  - every `CInt` argument is at most 1e9.
- **Rounding.** No frequency of N1..N84 lies within 0.01 of a .5. So `Int(… + 0.5)` gives the same result in Go and in JS, even though `^` is the host pow.

- [ ] **Step 7: Register the module**

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
//go:embed qbscreen.bas
var qbscreenText string
```
New:
```go
//go:embed qbscreen.bas
var qbscreenText string

//go:embed qbsound.bas
var qbsoundText string
```

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
		{Name: "qbscreen", Path: "@prelude/qbscreen.bas", Text: qbscreenText, Need: ast.QBNeedScreen},
```
New:
```go
		{Name: "qbscreen", Path: "@prelude/qbscreen.bas", Text: qbscreenText, Need: ast.QBNeedScreen},
		{Name: "qbsound", Path: "@prelude/qbsound.bas", Text: qbsoundText, Need: ast.QBNeedSound},
```

Edit: `internal/wasbas/prelude/prelude_test.go`
Old:
```go
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
```
New:
```go
	"qbsound": "'$DIALECT: QB\n" +
		"SOUND 440, 2\n" +
		"PLAY \"MB CDE\"\n",
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
```

- [ ] **Step 8: Add the SOUND and PLAY parsers**

File: `internal/wasbas/parser/qb_sound.go`
```go
package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// init registers the QB sound statements (P4c H1, Part 0 section 4.9,
// P4b-28). SOUND and PLAY become calls of the private procedures of the
// prelude module qbsound through qbCall (Part F contract F.3), which sets
// ast.QBNeedSound so that sema includes the module.
func init() {
	qbStmtWords["sound"] = parseQBSound
	qbStmtWords["play"] = parseQBPlay
}

// parseQBSound parses SOUND freq, ticks into qbsound.__QbSound(freq, ticks).
func parseQBSound(p *parser) ast.Stmt {
	t := p.next()
	freq := p.parseExpr()
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	ticks := p.parseExpr()
	return p.qbCall(t, "qbsound", "__QbSound", ast.QBNeedSound, []ast.Expr{freq, ticks})
}

// parseQBPlay parses PLAY mml into qbsound.__QbPlay(mml). PLAY ON, PLAY OFF and
// PLAY STOP are event trapping: this parser takes precedence over the qbwords
// table, so it hands them to rejectWord, which reports their WB4104 entries.
func parseQBPlay(p *parser) ast.Stmt {
	if n := p.peekTok(1); n.Kind == lexer.ON || n.Kind == lexer.STOP || isWord(n, "off") {
		s, _ := p.rejectWord()
		return s
	}
	t := p.next()
	mml := p.parseExpr()
	return p.qbCall(t, "qbsound", "__QbPlay", ast.QBNeedSound, []ast.Expr{mml})
}
```

- [ ] **Step 9: Update the qbwords table**

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	add(statements, later, "SOUND", "PLAY")
```
New:
```go
	// SOUND and PLAY are parsed by parser/qb_sound.go (P4c H1). The PLAY(n)
	// function stays out of P4 (Part 0 section 1), so sema rejects the name.
	names["play"] = Word{later, "PLAY(n)"}
```

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
		"common", "swap", "mid$", "write", "system", "key"}
```
New:
```go
		"common", "swap", "mid$", "write", "system", "key"}
	out = append(out, "sound", "play")
```

The second edit follows CR-H4: the line has no trailing comment and goes before F2's `// P4c F2` line.

- [ ] **Step 10: Check the formatting**

```bash
gofmt -l internal/wasbas/parser/qb_sound.go internal/wasbas/interp/qbsound_test.go internal/wasbas/prelude internal/wasbas/qbwords
```
Expected: no output.

- [ ] **Step 11: Run the tests and see them pass**

```bash
go test ./internal/wasbas/interp/ -run '(?i)(TestQBSoundLog|TestMedia)' -count=1
```
Expected: `ok  aurago/internal/wasbas/interp`.

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`, which includes `TestExpect/qb_sound` and `TestCoverage`.

```bash
go test ./internal/wasbas/prelude/ ./internal/wasbas/parser/ ./internal/wasbas/qbwords/ -count=1
```
Expected:
- `ok  aurago/internal/wasbas/prelude`: `TestModulesCompile` includes `@prelude/qbsound` for the `"qbsound"` program;
- `ok  aurago/internal/wasbas/parser`;
- `?  aurago/internal/wasbas/qbwords [no test files]`.

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_sound_' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`. All six cases pass at L0, L1, L2-IDE chaos 1–3 and L2-Release, and build for Debug, IDE-Run and Release.

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`.

- [ ] **Step 12: Check the handbook tests**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1
```
Expected: `ok  aurago/internal/wasbas/manual`.
- `TestFresh` is unchanged: no hashed input changed.
- `PreludeNames` parses `qbsound.bas` and finds no public types.
- In partial mode, `TestCoverage` logs `play` among the undocumented names. L3 documents it.

- [ ] **Step 13: Run the WasBas JS and Node suite**

```bash
npm run test:wasbas
```
Expected: exit 0. The Node conformance run has six more cases, and every `qb_sound_*` case runs in every profile with the same stdout. In Node, `wb_snd.tone` accepts every tone that qbsound emits: freq 0 or 33..20000, ms 1..10000, wave 0.

- [ ] **Step 14: Check the graph changes and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- The changed symbols include `Modules`, `Statements` and the `init` of `qbwords`.
- The new symbols include `parseQBSound`, `parseQBPlay` and `TestQBSoundLog`.

A partial or UNKNOWN result is expected for WasBas; note it in the report. If the result is `truncated`, re-run it.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB SOUND and PLAY through the qbsound prelude (MML, ticks, MB/MF)" -- internal/wasbas/prelude/qbsound.bas internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go internal/wasbas/parser/qb_sound.go internal/wasbas/qbwords/qbwords.go internal/wasbas/interp/qbsound_test.go internal/wasbas/testdata/sema/qb_sound.bas internal/wasbas/testdata/conformance/qb_sound_play_timing.bas internal/wasbas/testdata/conformance/qb_sound_play_timing.out internal/wasbas/testdata/conformance/qb_sound_sound_ticks.bas internal/wasbas/testdata/conformance/qb_sound_sound_ticks.out internal/wasbas/testdata/conformance/qb_sound_background.bas internal/wasbas/testdata/conformance/qb_sound_background.out internal/wasbas/testdata/conformance/qb_sound_errors.bas internal/wasbas/testdata/conformance/qb_sound_errors.out internal/wasbas/testdata/conformance/qb_sound_state.bas internal/wasbas/testdata/conformance/qb_sound_state.out internal/wasbas/testdata/conformance/qb_sound_long.bas internal/wasbas/testdata/conformance/qb_sound_long.out
```
Expected: one commit on main with exactly these 19 paths.

---

## Items for L3

- **Handbook pages.** `SOUND` and `PLAY` need pages, plus the topic `qb-sound` (§1) with the MML table. `qbwords.Statements()` now lists `sound` and `play`. `sound` is already expected as the modern builtin `Sound`, so the QB page must name both forms.
- **Rules to document.** All of CR-H6:
  - the tick formula and its rounding;
  - silence above 20000 Hz;
  - error 5 below 37 Hz and outside 0..65535 ticks;
  - the note length and articulation formulas;
  - the defaults;
  - lower case and spaces;
  - persistent state, including that SOUND follows MB/MF.
- **Differences appendix** (`appendix/e-differences.md`):
  - the one-hour limit per note;
  - MF waits only for the statement's own notes, and there is no 32-note background buffer (MB never blocks);
  - a frequency above 32767 is silence, where QBasic raises 5;
  - `SOUND f, 0` does not stop a running sound;
  - `X` and `=` raise 5;
  - `PLAY(n)` gives WB4001, and `ON PLAY` / `PLAY ON|OFF|STOP` give WB4104;
  - an uncaught sound error reports a `qbsound.bas` line, while ON ERROR handlers see the user's line.
- **IDE.** If L3 keeps the QB keyword list in `wasbas-lang.js`, it adds `SOUND` and `PLAY`.
- **Corpus and demo.** The `qbc_` programs with PLAY or SOUND (§2 asks for at least 2) can only show sound through TIMER deltas or ERR. The `qb-starlight` demo melody should use `MB`, so the animation keeps running.

## Self-review

- **Spec coverage, P4b-28.**
  - MML commands `T O L < > N P MB MF ML MN MS`, `+ # -` and dots: `__QbPlay`.
  - Octave 3 at middle C and `N46` = 440 Hz: the InStr numbering and `__QsNote`; the Go test.
  - Integer frequencies: `Int(… + 0.5)`.
  - Defaults T120 L4 O4 MN MF: `__QsStart`, `qb_sound_play_timing`.
  - MF/MB: `__QsWait`, `qb_sound_background`.
  - SOUND ticks: `__QbSound`, `qb_sound_sound_ticks`.
  - The 10000 ms split: `__QsTone`, the Go test, `qb_sound_long`.
  - Above 20000 Hz is silence: the Go test `[0,55,0]` and the ticks program.
  - Below 37 Hz is error 5: `qb_sound_errors` line 10.
  - The square wave: wave 0 in every tone.
  - §4.9 grammar, and `PLAY ON|OFF|STOP` → WB4104: `qb_sound.go` and the sema file.
  - §9 signatures `Sub __QbSound(freq As Double, ticks As Double)` and `Sub __QbPlay(mml As String)`, both Private Subs with ByVal parameters, as F.3 requires.
  - Module order exceptions, collections, vec, qb, qbscreen, qbsound: the list edit.
- **§12 H1.** One Go test with the 3 exact tones of `PLAY "T120 L4 O4 CDE"` (523/587/659 Hz, 438 ms, plus 62 ms gaps). Five programs print TIMER deltas, where §12 asks for at least 2. Six programs count toward the P4c target of at least 43 outside `qbc_`.
- **Derivations.** Every `.out` line is derived above: the ms arithmetic, the Single literals 18.2 and 9.1, the 62.5 → 63 rounding, the cap at 16 dots against 15. TIMER deltas go through `CLNG((TIMER - t0) * 1000)`. The floating error of TIMER differences is below 1e-9 ms, far from a rounding edge.
- **Format.**
  - Edit headers are `Edit: \`path\``, and new files `File: \`path\``.
  - Every Old text is a single unique line or pair. Four Old texts come from F.4, and two from main lines that F2, F3 and J2 leave unchanged (CR-H4, CR-H5).
  - There are no empty New blocks, no Generate steps and no git commands.
  - The commit line lists all 19 paths.
  - No backslash-u appears anywhere.
  - Every program has `'$DIALECT: QB` on line 1 and a description on line 2 without `' expect:`, is at most 28 lines long, and prints on every finite path.
- **Risks.**
  1. **F2 is unseen.** H1 relies on these F.3/F.4 contracts:
     - the `qbCall` signature;
     - the `Module.Need` field;
     - the QBCallStmt sema handler;
     - that the QBCallStmt lowering gives the statement an ON ERROR raise site like a CALL. `qb_sound_errors` is the first program that pins this for a prelude statement call. If it fails only there, the gap is in F2's lowering, not in H1.
  2. **Cascading errors.** `x = PLAY(0)` relies on `qbCallExpr` returning a nil type after WB4001 without a second error. `n = CSRLIN` in `qb_names.bas` shows the same pattern for a name without arguments. If a second diagnostic appears, drop line 9 of the sema file and keep the names entry.
  3. **gofmt.** The `qbwords` and `prelude.go` lines have no trailing comments, so gofmt alignment cannot depend on J2's or F2's lines.
  4. **Cost of `qb_sound_long`.** 361 tone calls for `SOUND 100, 65535` take a few thousand interpreter steps per run, well inside the 25 s budget.
- **Placeholders and consistency.**
  - The names agree across all files: the procedures `__QbSound` and `__QbPlay`, the module `qbsound`, and the bit `ast.QBNeedSound`.
  - The test name `TestQBSoundLog` matches its `-run` pattern.
  - There are no placeholders.
