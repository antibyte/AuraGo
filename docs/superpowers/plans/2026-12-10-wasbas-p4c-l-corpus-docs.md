# WasBas P4c — Part L: Corpus, demos and docs

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish P4c's corpus, gallery and docs.
- **Corpus.** Add 15 `qbc_` programs, for 31 in total: 10 check a pixel hash, 3 use files and 3 use sound. Add 11 `qb_demo_*` programs that pin the idioms the demos use. Together they bring the corpus to 400 programs outside `qbc_`.
- **Gallery.** Add eight full-screen SCREEN 13 QB demos that show what Wasm can do. The gallery grows from 19 to 27.
- **Docs.** Add the topics, the developer and agent docs, and handbook pages for every P4c name, plus the differences appendix. Finish with a fresh full handbook build.

**Architecture:**
- **L1** adds only test data and raises the pins in `conformance/coverage_test.go`.
- **L2a and L2b** add demo folders under `internal/wasbas/examples/` and adapt `examples_test.go`.
  - Each demo is one QB-dialect `main.bas`.
  - It recomputes every pixel each frame from precomputed Integer/Long tables and syncs with one `WAIT &H3DA, 8` (CR-F18).
  - It draws a TIMER-based HUD with the F3b font (CR-F20).
- **L3** changes the reference topics, `qbwords.Statements()`, the developer and agent docs and the handbook sources, then regenerates `ui/wasbas-manual/`.

**Tech Stack:**
- WasBas QB dialect (`'$DIALECT: QB`)
- Go tests in `internal/wasbas/conformance` and `internal/wasbas/examples`
- Node: `npm run test:wasbas`
- `wasbas-dev qbshot` (CR-F21)
- Handbook tooling: `scripts/wasbas-manual/build.mjs` and `internal/wasbas/manual`

**Files:**
- **L1:**
  - Modify `internal/wasbas/conformance/coverage_test.go`.
  - Create these 26 programs in `internal/wasbas/testdata/conformance/`, each as `.bas` and `.out`:
    - `qb_demo_{frame_clock,int_tables,palette_build,line_spans,play_mb_frames,hud_text,lcg,fixed_point,depth_sort,height_buffers,keys}`
    - `qbc_{bar_chart,line_graph,clock_face,house_draw,maze_solver,spirograph,palette_cycle,sprite_parade,artillery,tile_floor,phone_book,stock_ledger,mail_merge,music_box,morse_code}`
  - Generate the `.pix` files of the first ten `qbc_` programs.
- **L2a:**
  - Modify `internal/wasbas/examples/examples_test.go`.
  - Create `internal/wasbas/examples/{qb-starlight,qb-plasma,qb-inferno,qb-tunnel}/`, each with `main.bas`, `meta.json`, `expect.json`, `expect.out` and `expect.log`.
- **L2b:**
  - Modify `internal/wasbas/examples/examples_test.go`.
  - Create `internal/wasbas/examples/{qb-metaballs,qb-ripples,qb-julia,qb-vector}/` with the same five files.
- **L3** (Task L3 gives the exact list):
  - `internal/wasbas/reference/topics_qb.go` and `reference_test.go`
  - `internal/wasbas/qbwords/qbwords.go`
  - `internal/wasbas/manual/run.go`
  - `documentation/wasbas.md`
  - `prompts/tools_manuals/wasbas.md`
  - `ui/js/desktop/apps/wasbas/wasbas-lang.js`
  - the handbook sources under `documentation/wasbas-manual/`
  - the generated `ui/wasbas-manual/`

---

## Part 0 change requests

- **CR-L1 (user request 2026-12-10). Eight QB demos replace the single demo.**
  - **What it overrides:** §2 exit 4, §3 row L (L2 files), §11 "Demo", §12 L2 and §14 row L2.
  - **The demos, as gallery demos 20 to 27, in this `galleryIDs` order:**
    1. `qb-starlight`
    2. `qb-plasma`
    3. `qb-inferno`
    4. `qb-tunnel`
    5. `qb-metaballs`
    6. `qb-ripples`
    7. `qb-julia`
    8. `qb-vector`
  - **Gallery size.** `wantDemos` becomes 27. In each `meta.json`, `order` is the position in `galleryIDs` (20–27).
  - **Contract for L2:**
    - **Screen.** SCREEN 13, and every frame changes the whole screen.
    - **Frame sync.** Exactly one `WAIT &H3DA, 8` per frame.
    - **HUD.** It shows fps and either Mpx/s or Miter/s, measured with TIMER over windows of at least 500 ms. It is drawn with LOCATE/PRINT on the QB screen, and H toggles it.
    - **Keys** (INKEY$, once per frame): space pauses, `+`/`-` move the detail knob, H toggles the HUD, Esc ends.
    - **Music.** At least two demos (`qb-starlight` and one more) play a `PLAY "MB…"` melody that never holds a frame.
    - **Originality.** Original code and data, no external assets, and no duplicate of a gallery idea:
      - `mandelbrot` exists, so `qb-julia` is a morphing Julia set;
      - `raytracer` and `voxelflight` exist, so `qb-vector` is flat-shaded polygons.
    - **Performance.** Integer/Long tables and integer maths, no RND (the demos keep their own LCG), at most 300 lines (§9.2), and a ≥ 50 fps target in the browser.
  - **Split.** L2 becomes **L2a** and **L2b**, four demos each.
    - L2a (batch 12, after L1) adds all eight ids to `galleryIDs`, sets `wantDemos = 27` and puts the four L2b ids in `pendingDemos`.
    - L2b (batch 13, before L3) adds its four folders and empties `pendingDemos`.
    - This is the P3 mechanism that `shippedDemos` already supports.
  - **Wording for the Part 0 amendment** (the coordinator applies it): §2 exit 4 reads "Eight original SCREEN 13 QB demos (gallery demos 20–27) pass TestDemos and the Node demo stage and reach ≥ 50 fps in the browser, shown by their HUD".
- **CR-L2 (§9.2, `examples_test.go`). QB demo headers.**
  - `TestDemoMeta` requires every `.bas` file to start with `' `. A QB entry must start with `'$DIALECT: QB` instead, because `manifestText` is fixed to `{"entry": "src/main.bas"}` and the dialect comes from line 1.
  - L2a changes the check so that it also accepts `'$DIALECT: QB\n' `, which means the header comment moves to line 2.
- **CR-L3 (§9.2, `examples_test.go`). A step cap for full-screen demos.**
  - The default L1 limit `stepBudget` stays at 30,000,000.
  - L2a adds `maxDemoSteps = 120_000_000`. `readInput` accepts `max_steps` up to that cap instead of up to `stepBudget`, and `runDetail` prints the limit of the run.
  - **Reason.** A full-screen frame costs about 4–5 million interpreter steps (the dry-run probe measured 94 ms per frame at L0). Julia-style frames cost several times that.
  - **What each QB demo sets in `expect.json`:**
    - `frames` from 1 to 3;
    - `max_steps`, which is the logged L1 steps × 1.5, rounded up to a million.
  - The Node stage is unaffected: it runs at 2.5 ms per frame.
- **CR-L4 (§9.3). The QB demos' stdout is empty.**
  - In SCREEN 13, PRINT draws (CR-F13), so `expect.out` is an empty file. `TestDemos` and the Node stage both accept `""`, so no code changes.
  - Each demo runs headless with `frames` > 0 and ends with stop `frame_limit`. The goldens are written by `TestDemos -update` and pin the command log, which counts `wb_gfx.flip` and `wb_gfx.qb_present`.
- **CR-L5 (§12 L1, §20.1, CR-F21). Corpus counts and their file.**
  - **Recount before L1** (dry-run fact, batches 8–11): 405 cases in total: 389 outside `qbc_`, 16 `qbc_`, 77 `qb_`. Node reports 2479 runs and 19 demos.
  - **L1 adds 26 programs:**
    - 15 `qbc_`, giving 31;
    - 11 `qb_demo_*` in the `qb_` group, giving 88 `qb_` and exactly 400 outside `qbc_`.
  - **After L1:** 431 cases and 2635 Node runs (6 per finite case).
  - **The pins.** `TestCorpusCounts` sets the minimums `qb_` ≥ 60, `qbc_` ≥ 30 and ≥ 400 outside `qbc_`. It also pins the §2 exit 2 mix: among the `qbc_` programs, ≥ 10 have a `.pix`, ≥ 3 use `OPEN` and ≥ 2 use `PLAY` or `SOUND`. It counts these with the file's own `scan`, which drops comments and strings.
  - **Which file.** `coverage_test.go` lives in `conformance/`, but it is not one of F4's files: CR-F21 names `conformance.go`, `run_test.go` and `conformance_test.go`. §3 row L gives it to L1.
- **CR-L6 (§14). Batches.**
  - Batch 12 is G1, then L1, then L2a.
  - Batch 13 is L2b, then L3.
  - L1 and L2a share no file with G1.
- **CR-L7 (F erratum to CR-F18, CR-F20 item 5, CR-G2, CR-H6/H7, CR-J13, §20.4). L3 scope.**
  - L3 adds `"wait"` to `qbwords.Statements()`, on its own line after the `// P4c F2` anchor, and writes its handbook page (`WAIT &H3DA, 8[, x]` is the frame sync, and every other form is WB-hardware).
  - The differences appendix gets these items:
    - §20.4;
    - CR-G2 (INPUT shows the console);
    - the CR-H6/H7 items from Part H's "Items for L3";
    - the J.13 list and CR-J13;
    - the CR-F20 item 5 list.
  - Every place in the docs that lists the gallery names the eight demos, including `documentation/wasbas.md`'s "gallery demo 20" line.

---

### Task L1: QB corpus to 31 programs, eleven demo-idiom programs and the P4c corpus minimums

Batch 12, after G1.

**Depends on:**
- F: the `qbscreen` prelude, the CR-F18 WAIT, the F3b font and F4's `.pix`, `-update-pix` and qbshot;
- H1: PLAY and SOUND;
- J2: the file statements.

**Files:**
- Modify: `internal/wasbas/conformance/coverage_test.go`
- Create, in `internal/wasbas/testdata/conformance/`:
  - `qb_demo_frame_clock`, `qb_demo_int_tables`, `qb_demo_palette_build`, `qb_demo_line_spans`, `qb_demo_play_mb_frames`, `qb_demo_hud_text`, `qb_demo_lcg`, `qb_demo_fixed_point`, `qb_demo_depth_sort`, `qb_demo_height_buffers` and `qb_demo_keys`, each as `.bas` and `.out`;
  - `qbc_bar_chart`, `qbc_line_graph`, `qbc_clock_face`, `qbc_house_draw`, `qbc_maze_solver`, `qbc_spirograph`, `qbc_palette_cycle`, `qbc_sprite_parade`, `qbc_artillery`, `qbc_tile_floor`, `qbc_phone_book`, `qbc_stock_ledger`, `qbc_mail_merge`, `qbc_music_box` and `qbc_morse_code`, each as `.bas` and `.out`.
- Create (generated): the `.pix` files of the first ten `qbc_` programs above.

**Minimal tests (P4b-1 §12).**
- **`TestCorpusCounts`** gets the P4c minimums and fails first.
- **The 26 programs** are the behaviour proof. Each runs at L0, L1, three L2 chaos seeds and L2-Release in Go, and in every wasm build in Node.
- **The ten `.pix` files** pin pixels across engines.
- **No new Go test.**

**Tests this task breaks, and how it fixes them:**
- Only `TestCorpusCounts`, on purpose, until the programs exist.
- `TestCorpusCoverage` and `TestCorpusLint` only see more cases.

**Rules every program here follows:**
- Line 1 is `'$DIALECT: QB` and line 2 is the description.
- `qb_` programs have at most 80 lines and `qbc_` programs at most 200.
- Every `.out` ends with one LF and has no trailing spaces, so numbers are printed with `STR$` concatenation.
- Graphics programs print to stdout only before the first SCREEN, or after `SCREEN 0` (CR-F13).
- A `.pix` program ends with its graphics screen shown.
- DRAW uses TA only in multiples of 90 (CR-F20).
- No program uses CIRCLE arcs (CR-F19).
- Sine and cosine tables are rounded once, and none of their entries lies near .5.

**Failure policy:** if a case fails, check it against its derivation.
- If the derivation is wrong, fix the `.out` and say so in the report.
- If the derivation holds, stop and report the case, the level and the diff.

- [ ] **Step 1: Recount the corpus and run impact analysis**

```bash
ls internal/wasbas/testdata/conformance/*.bas | wc -l
ls internal/wasbas/testdata/conformance/qbc_*.bas | wc -l
ls internal/wasbas/testdata/conformance/qb_*.bas | wc -l
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCorpusCounts" --direction upstream --repo .
git grep -n "TestCorpusCounts" -- internal/wasbas
```
Expected:
- **Counts:** `405`, `16` and `77`.
  - If they differ, every count in this task moves by the same amount.
  - If 389 + 11 would no longer reach 400 outside `qbc_`, stop and report.
- **Impact:** `TestCorpusCounts` is a test with no callers, so expect LOW or `UNKNOWN`. The `git grep` shows only `coverage_test.go` and plan or doc mentions.
- **HIGH or CRITICAL:** stop and report.

- [ ] **Step 2: Raise the corpus minimums (test first)**

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
// TestCorpusCounts enforces the per-prefix minimums of P1 Part 0 section 13,
// the P4a group minimums, the P4b groups qb_ (>= 40) and qbc_ (>= 15) and the
// P4b corpus size: >= 350 programs outside qbc_ (P4b Part 0 section 11).
func TestCorpusCounts(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	count := map[string]int{}
	gotos := 0
	for _, c := range cases {
		count[Prefix(c.Name)]++
		if strings.HasPrefix(c.Name, "ctl_goto_") {
			gotos++
		}
	}
```
New:
```go
// TestCorpusCounts enforces the per-prefix minimums of P1 Part 0 section 13,
// the P4a group minimums, the groups qb_ (>= 60) and qbc_ (>= 30), the corpus
// size of >= 400 programs outside qbc_, and the mix of the qbc_ corpus: at
// least 10 programs with a .pix, 3 that use OPEN and 2 that use PLAY or SOUND
// (P4b Part 0 section 2, P4c exits 1 and 2).
func TestCorpusCounts(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	count := map[string]int{}
	gotos := 0
	mix := map[string]int{}
	for _, c := range cases {
		count[Prefix(c.Name)]++
		if strings.HasPrefix(c.Name, "ctl_goto_") {
			gotos++
		}
		if !strings.HasPrefix(c.Name, "qbc_") {
			continue
		}
		if c.Pix != nil {
			mix["a .pix"]++
		}
		words := map[string]bool{}
		for _, tk := range scan(c.Source) {
			if tk.kind == 'i' {
				words[tk.text] = true
			}
		}
		if words["open"] {
			mix["OPEN"]++
		}
		if words["play"] || words["sound"] {
			mix["PLAY or SOUND"]++
		}
	}
```

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
		{[]string{"qb_"}, 40},
		{[]string{"qbc_"}, 15},
```
New:
```go
		{[]string{"qb_"}, 60},
		{[]string{"qbc_"}, 30},
```

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
	if n := len(cases) - count["qbc_"]; n < 350 {
		t.Errorf("corpus has %d cases outside qbc_, need >= 350", n)
	}
}
```
New:
```go
	if n := len(cases) - count["qbc_"]; n < 400 {
		t.Errorf("corpus has %d cases outside qbc_, need >= 400", n)
	}
	for _, m := range []struct {
		what string
		min  int
	}{{"a .pix", 10}, {"OPEN", 3}, {"PLAY or SOUND", 2}} {
		if mix[m.what] < m.min {
			t.Errorf("qbc_ cases with %s: %d, need >= %d", m.what, mix[m.what], m.min)
		}
	}
}
```

- [ ] **Step 3: Run the counts test and see it fail**

```bash
go test ./internal/wasbas/conformance -run 'TestCorpusCounts' -count=1
```
Expected: FAIL with exactly these five messages:
- `qbc_: 16 cases, need >= 30`
- `corpus has 389 cases outside qbc_, need >= 400`
- `qbc_ cases with a .pix: 0, need >= 10`
- `qbc_ cases with OPEN: 0, need >= 3`
- `qbc_ cases with PLAY or SOUND: 0, need >= 2`

`qb_` already has 77, so it passes.

- [ ] **Step 4: Write the eleven demo-idiom programs**

Each program pins one technique that the L2 demos use. All of them print in SCREEN 0, so none gets a `.pix`.

File: `internal/wasbas/testdata/conformance/qb_demo_frame_clock.bas`
```basic
'$DIALECT: QB
' qb_demo_frame_clock: WAIT &H3DA, 8 is one frame of 1/60 s on the virtual clock; the demo HUD measures fps and Mpx/s with TIMER over 500 ms (P4c L1)
DEFINT A-Z
DIM t0 AS DOUBLE
t0 = TIMER
FOR f = 1 TO 4
    WAIT &H3DA, 8
    PRINT "frame" + STR$(f) + " at" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
NEXT f
t0 = TIMER
frames = 0
DO
    WAIT &H3DA, 8
    frames = frames + 1
    ms& = CLNG((TIMER - t0) * 1000)
LOOP UNTIL ms& >= 500
PRINT "frames:" + STR$(frames) + ", ms:" + STR$(ms&)
PRINT USING "##.# fps"; frames * 1000! / ms&
PRINT USING "#.## Mpx/s"; 64000! * frames / ms& / 1000
t0 = TIMER
WAIT &H3DA, 8, 8
PRINT "bit 3 set:" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
```

File: `internal/wasbas/testdata/conformance/qb_demo_frame_clock.out`
```text
frame 1 at 16 ms
frame 2 at 33 ms
frame 3 at 50 ms
frame 4 at 66 ms
frames: 30, ms: 500
60.0 fps
3.84 Mpx/s
bit 3 set: 0 ms
```
How it is derived:
- After frame f, the clock is floor(f·1000/60) ms: 16, 33, 50 and 66.
- **The 500 ms window** starts at 66 ms. Frame 33 is at 550 (484 since the start), and frame 34 is at 566 (500). So 30 frames take 500 ms.
  - The comparison uses the rounded `ms&`, never the raw Double difference: 0.566 − 0.066 is 0.49999999999999994.
- **The rates.** 30·1000/500 = 60.0 fps, and 64000·30/500/1000 = 3.84 Mpx/s.
- **`WAIT &H3DA, 8, 8`** has bit 3 set in its last argument, so it returns at once with no frame (CR-F18).

File: `internal/wasbas/testdata/conformance/qb_demo_int_tables.bas`
```basic
'$DIALECT: QB
' qb_demo_int_tables: the demos' precomputed tables: a 256-step sine table rounded once with CINT, its symmetry, and a four-term plasma sum with AND 255 wrapping that stays inside 1-255 (P4c L1)
DEFINT A-Z
DIM s(255)
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
PRINT "quarter points:" + STR$(s(0)) + STR$(s(64)) + STR$(s(128)) + " " + STR$(s(192))
PRINT "s(16) s(32) s(48):" + STR$(s(16)) + STR$(s(32)) + STR$(s(48))
bad = 0
FOR i = 1 TO 127
    IF s(256 - i) <> -s(i) THEN bad = bad + 1
    IF s(128 - i) <> s(i) THEN bad = bad + 1
NEXT i
PRINT "symmetry errors:" + STR$(bad)
outside = 0
FOR t = 0 TO 600 STEP 75
    FOR y = 0 TO 199 STEP 9
        FOR x = 0 TO 319 STEP 11
            c = (s((x + t) AND 255) + s((y * 2 + t) AND 255) + s((x + y + t * 2) AND 255) + s((x * 3 - y + 512) AND 255)) \ 4 + 128
            IF c < 1 OR c > 255 THEN outside = outside + 1
        NEXT x
    NEXT y
NEXT t
PRINT "plasma values outside 1-255:" + STR$(outside)
```

File: `internal/wasbas/testdata/conformance/qb_demo_int_tables.out`
```text
quarter points: 0 127 0 -127
s(16) s(32) s(48): 49 90 117
symmetry errors: 0
plasma values outside 1-255: 0
```
How it is derived:
- **Quarter points.** sin(π/2) is exactly 1. 127·sin(π) is about 1.6e-14, so CINT gives 0.
- **The three entries:**
  - 127·0.38268 = 48.60, which rounds to 49;
  - 127·0.70711 = 89.80, which rounds to 90;
  - 127·0.92388 = 117.33, which rounds to 117.
- **Symmetry.** The table is odd about 128 and mirrored about 64. The only exact .5 cases would need sin to be k/254 with k odd, and no entry is near one.
- **Plasma range.** Each term lies in −127..127, so the sum lies in −508..508. `\ 4` truncates that to −127..127, and adding 128 gives 1..255. Every index is non-negative before `AND 255`.

File: `internal/wasbas/testdata/conformance/qb_demo_palette_build.bas`
```basic
'$DIALECT: QB
' qb_demo_palette_build: a 256-entry fire ramp built from 0-63 parts as 65536 * b + 256 * g + r and set with PALETTE in SCREEN 13; POINT still reads indexes, and a part above 63 raises error 5 (P4c L1)
DEFINT A-Z
DECLARE FUNCTION Fire& (i)
PRINT "fire 0, 64, 128, 192, 255:" + STR$(Fire&(0)) + STR$(Fire&(64)) + STR$(Fire&(128)) + STR$(Fire&(192)) + STR$(Fire&(255))
ON ERROR GOTO Trap
SCREEN 13
FOR i = 0 TO 255
    PALETTE i, Fire&(i)
NEXT i
FOR x = 0 TO 255
    LINE (x, 0)-(x, 9), x
NEXT x
p1 = POINT(0, 0): p2 = POINT(200, 5): p3 = POINT(255, 9): p4 = POINT(300, 5)
PALETTE 1, 64
SCREEN 0
PRINT "POINT:" + STR$(p1) + STR$(p2) + STR$(p3) + STR$(p4)
PRINT "PALETTE 1, 64: error" + STR$(e)
END
Trap:
e = ERR
RESUME NEXT

FUNCTION Fire& (i)
    r = i \ 2
    IF r > 63 THEN r = 63
    g = (i - 64) \ 2
    IF g < 0 THEN g = 0
    IF g > 63 THEN g = 63
    b = (i - 160) \ 2
    IF b < 0 THEN b = 0
    IF b > 63 THEN b = 63
    Fire& = 65536 * b + 256& * g + r
END FUNCTION
```

File: `internal/wasbas/testdata/conformance/qb_demo_palette_build.out`
```text
fire 0, 64, 128, 192, 255: 0 32 8255 1064767 3096383
POINT: 0 200 255 0
PALETTE 1, 64: error 5
```
How it is derived:
- **The ramp:**
  - Fire(0) is 0.
  - Fire(64) has r = 32, so it is 32.
  - Fire(128) has r = 63 and g = 32: 8192 + 63 = 8255.
  - Fire(192) has r = 63, g = 63 and b = 16: 1048576 + 16128 + 63 = 1064767.
  - Fire(255) has r = 63, g = 63 and b = 47: 3080192 + 16128 + 63 = 3096383.
- **POINT.** Column x has index x, so POINT reads 0, 200 and 255. Nothing is drawn at x 300, so it reads 0.
- **The error.** 64 is at most `&H3F3F3F`, but its red part 64 is above 63, which raises error 5 (CR-F19 item 6).

File: `internal/wasbas/testdata/conformance/qb_demo_line_spans.bas`
```basic
'$DIALECT: QB
' qb_demo_line_spans: the polygon spans of qb-vector: LINE clips each pixel, LINE ... BF clips a one-row box at both ends in either direction and skips rows off the screen; POINT counts the pixels (P4c L1)
DEFINT A-Z
DECLARE FUNCTION RowCount (y, c)
SCREEN 13
LINE (-5, 10)-(5, 10), 4
LINE (315, 20)-(330, 20), 4
LINE (50, 30)-(41, 30), 4
LINE (-500, 40)-(900, 40), 9, BF
LINE (200, 50)-(100, 50), 9, BF
LINE (10, 60)-(10, 60), 9, BF
LINE (400, 70)-(500, 70), 9, BF
LINE (0, 200)-(319, 230), 9, BF
LINE (0, -9)-(319, -1), 9, BF
a = RowCount(10, 4): b = RowCount(20, 4): c = RowCount(30, 4)
d = RowCount(40, 9): e = RowCount(50, 9): f = RowCount(60, 9): g = RowCount(70, 9)
h = RowCount(199, 9) + RowCount(0, 9)
SCREEN 0
PRINT "LINE rows 10, 20, 30:" + STR$(a) + STR$(b) + STR$(c)
PRINT "BF rows 40, 50, 60, 70:" + STR$(d) + STR$(e) + STR$(f) + STR$(g)
PRINT "BF rows off the screen:" + STR$(h)

FUNCTION RowCount (y, c)
    n = 0
    FOR x = 0 TO 319
        IF POINT(x, y) = c THEN n = n + 1
    NEXT x
    RowCount = n
END FUNCTION
```

File: `internal/wasbas/testdata/conformance/qb_demo_line_spans.out`
```text
LINE rows 10, 20, 30: 6 5 10
BF rows 40, 50, 60, 70: 320 101 1 0
BF rows off the screen: 0
```
How it is derived:
- **LINE** plots and clips each pixel: x 0..5 gives 6, x 315..319 gives 5, and 41..50 (drawn right to left) gives 10.
- **BF** (`__QbBox`) clamps both ends to the screen:
  - −500..900 becomes 0..319, which is 320;
  - 100..200 is 101;
  - one pixel is 1;
  - 400..500 starts beyond x 319, so it draws nothing.
- **Rows** 200..230 and −9..−1 lie off the screen, so they draw nothing and raise no error.

File: `internal/wasbas/testdata/conformance/qb_demo_play_mb_frames.bas`
```basic
'$DIALECT: QB
' qb_demo_play_mb_frames: a demo melody in MB mode does not hold the frame loop: frames advance the clock while the notes play, and MF waits only for its own notes (P4c L1)
DEFINT A-Z
DIM SHARED t0 AS DOUBLE
t0 = TIMER
PLAY "MB T150 L8 O3 CEGCEG>C<GEC"
Lap "MB melody"
FOR f = 1 TO 6
    WAIT &H3DA, 8
NEXT f
Lap "6 frames"
PLAY "MB P2"
Lap "MB pause"
PLAY "MF T240 L16 C"
Lap "MF note"
SOUND 523, 1
Lap "SOUND in MF"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_demo_play_mb_frames.out`
```text
MB melody 0
6 frames 100
MB pause 0
MF note 63
SOUND in MF 55
```
How it is derived (CR-H6):
- **MB** never waits.
- **Six frames** move the clock to floor(6000/60) = 100.
- **MF** waits only for its own note: 240000/(240·16) = 62.5, and round gives 63. Earlier MB notes do not count.
- **SOUND** follows MF: Int(5000/91 + 0.5) = 55.

File: `internal/wasbas/testdata/conformance/qb_demo_hud_text.bas`
```basic
'$DIALECT: QB
' qb_demo_hud_text: the demo HUD in SCREEN 13: COLOR, LOCATE, PRINT and PRINT USING draw 8x8 glyphs into the frame and nothing reaches stdout; a ';' on the last row avoids a scroll; POINT finds the glyphs (P4c L1)
DEFINT A-Z
DECLARE FUNCTION Lit (x0, y0, w, h, c)
PRINT "stdout before SCREEN 13"
SCREEN 13
COLOR 14
LOCATE 1, 1
PRINT USING "##.# fps"; 60;
LOCATE 25, 33
PRINT "H=HUD";
LOCATE 2, 2
PRINT "-";
fps = Lit(0, 0, 64, 8, 14)
help = Lit(256, 192, 40, 8, 14)
dash = Lit(8, 8, 8, 8, 14)
dashAt = POINT(9, 11)
beside = Lit(64, 0, 256, 8, 14)
COLOR 0
LOCATE 1, 1
PRINT SPACE$(8);
gone = Lit(0, 0, 64, 8, 14)
SCREEN 0
IF fps > 0 AND help > 0 THEN PRINT "fps and help text drawn" ELSE PRINT "text missing"
PRINT "dash pixels:" + STR$(dash) + ", at (9, 11):" + STR$(dashAt)
PRINT "right of the fps text:" + STR$(beside)
PRINT "after the spaces:" + STR$(gone)

FUNCTION Lit (x0, y0, w, h, c)
    n = 0
    FOR y = y0 TO y0 + h - 1
        FOR x = x0 TO x0 + w - 1
            IF POINT(x, y) = c THEN n = n + 1
        NEXT x
    NEXT y
    Lit = n
END FUNCTION
```

File: `internal/wasbas/testdata/conformance/qb_demo_hud_text.out`
```text
stdout before SCREEN 13
fps and help text drawn
dash pixels: 5, at (9, 11): 14
right of the fps text: 0
after the spaces: 0
```
How it is derived:
- **stdout.** Only the first line and the lines after `SCREEN 0` reach stdout (CR-F13).
- **"60.0 fps"** is 8 cells in row 1 (x 0..63), and "H=HUD" sits in row 25 from column 33 (x 256..295, y 192..199). Both have lit pixels.
- **The `-` glyph** is `0000007C00000000` (F3b font): row 3 holds `&H7C`, which is columns 1..5. In cell (2, 2) that is y = 11 and x = 9..13, so 5 pixels, and POINT(9, 11) = 14.
- **Nothing else is drawn in row 1** right of x 63.
- **The erase.** Spaces in foreground 0 on background 0 clear the cells, so the count is 0.

File: `internal/wasbas/testdata/conformance/qb_demo_lcg.bas`
```basic
'$DIALECT: QB
' qb_demo_lcg: the demos' own random numbers instead of RND: the ZX81 generator seed = (75 * seed + 74) MOD 65537 in Long, scaled to screen columns with \, and its full period of 65536 (P4c L1)
DEFINT A-Z
DECLARE SUB NextSeed ()
DIM SHARED seed AS LONG
seed = 1
FOR i = 1 TO 5
    NextSeed
    PRINT "seed" + STR$(seed) + " -> column" + STR$(seed * 320 \ 65537)
NEXT i
seed = 1
n& = 0
DO
    NextSeed
    n& = n& + 1
LOOP UNTIL seed = 1
PRINT "period:" + STR$(n&)

SUB NextSeed
    seed = (75 * seed + 74) MOD 65537
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_demo_lcg.out`
```text
seed 149 -> column 0
seed 11249 -> column 54
seed 57305 -> column 279
seed 38044 -> column 185
seed 35283 -> column 172
period: 65536
```
How it is derived:
- **The five seeds:**
  - 75 + 74 = 149;
  - 11175 + 74 = 11249;
  - 843749 − 12·65537 = 57305;
  - 4297949 − 65·65537 = 38044;
  - 2853374 − 43·65537 = 35283.
- **Columns** use `seed·320 \ 65537`:
  - 47680 gives 0;
  - 3599680 gives 54 (54·65537 = 3538998);
  - 18337600 gives 279 (18284823);
  - 12174080 gives 185 (12124345);
  - 11290560 gives 172 (11272364).
- **Period.** With u = seed + 1, each step is u ← 75u mod 65537. 75 = 3·5² is a quadratic non-residue mod the Fermat prime 65537, because (3/65537) = (65537 mod 3 / 3) = (2/3) = −1. So 75 is a primitive root, and the period is 65536.

File: `internal/wasbas/testdata/conformance/qb_demo_fixed_point.bas`
```basic
'$DIALECT: QB
' qb_demo_fixed_point: the Long fixed-point maths of qb-vector and qb-tunnel: scale 256, \ truncating toward zero, a 256-step cos/sin table for rotation, the perspective divide and Long screen offsets (P4c L1)
DEFINT A-Z
DIM ct(255) AS LONG, st(255) AS LONG
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    ct(i) = CLNG(256 * COS(i * pi2# / 256))
    st(i) = CLNG(256 * SIN(i * pi2# / 256))
NEXT i
PRINT "cos, sin at 0, 32, 64:" + STR$(ct(0)) + STR$(st(0)) + STR$(ct(32)) + STR$(st(32)) + STR$(ct(64)) + STR$(st(64))
PRINT "-300 \ 256 = " + STR$(-300 \ 256) + ", INT(-300 / 256) = " + STR$(INT(-300 / 256))
FOR a = 0 TO 128 STEP 32
    x& = (100 * ct(a)) \ 256
    y& = (100 * st(a)) \ 256
    PRINT "rotate (100, 0) by" + STR$(a) + ": " + LTRIM$(STR$(x&)) + " " + LTRIM$(STR$(y&))
NEXT a
FOR p = 1 TO 2
    READ px&, py&, pz&
    PRINT "project to" + STR$(160 + (px& * 200) \ pz&) + STR$(100 - (py& * 200) \ pz&)
NEXT p
ON ERROR GOTO Trap
yy = 199: xx = 319
PRINT "Long offset:" + STR$(yy * 320& + xx)
e = 0
o = yy * 320 + xx
IF e THEN PRINT "Integer offset: error" + STR$(e) ELSE PRINT "Integer offset:" + STR$(o)
END
Trap:
e = ERR
RESUME NEXT
DATA 100, 50, 400, -100, -50, 200
```

File: `internal/wasbas/testdata/conformance/qb_demo_fixed_point.out`
```text
cos, sin at 0, 32, 64: 256 0 181 181 0 256
-300 \ 256 = -1, INT(-300 / 256) = -2
rotate (100, 0) by 0: 100 0
rotate (100, 0) by 32: 70 70
rotate (100, 0) by 64: 0 100
rotate (100, 0) by 96: -70 70
rotate (100, 0) by 128: -100 0
project to 210 75
project to 60 150
Long offset: 63999
Integer offset: error 6
```
How it is derived:
- **The table.** 256·0.70711 = 181.02, which rounds to 181. 256·cos(π/2) is about 1.6e-14, which rounds to 0. 256·cos(3π/4) rounds to −181, and 256·sin(π) rounds to 0.
- **`\` truncates** −1.17 to −1. INT floors it to −2.
- **Rotation.** 100·181 = 18100, and `\ 256` gives 70 (70.7). −18100 gives −70.
- **Projection:**
  - 160 + 20000 \ 400 = 210, and 100 − 10000 \ 400 = 75.
  - 160 + (−20000) \ 200 = 60, and 100 − (−10000 \ 200) = 150.
- **Offsets.** 199·320 + 319 = 63999 fits a Long. As an Integer product, 199·320 = 63680 overflows, which raises error 6, and `RESUME NEXT` continues at the IF.

File: `internal/wasbas/testdata/conformance/qb_demo_depth_sort.bas`
```basic
'$DIALECT: QB
' qb_demo_depth_sort: the face pipeline of qb-vector: the sign of a 2-D cross product culls back faces, an insertion sort orders the rest far to near, and a Long dot product with the light picks a grey (P4c L1)
DEFINT A-Z
DIM nm$(5), x0(5), y0(5), x1(5), y1(5), x2(5), y2(5), z(5), nx(5), ny(5), nz(5), vis(5)
FOR f = 0 TO 5
    READ nm$(f), x0(f), y0(f), x1(f), y1(f), x2(f), y2(f), z(f), nx(f), ny(f), nz(f)
NEXT f
n = 0: v$ = ""
FOR f = 0 TO 5
    cross& = CLNG(x1(f) - x0(f)) * (y2(f) - y0(f)) - CLNG(y1(f) - y0(f)) * (x2(f) - x0(f))
    IF cross& > 0 THEN vis(n) = f: n = n + 1: v$ = v$ + " " + nm$(f)
NEXT f
PRINT "visible:" + v$ + " (" + LTRIM$(STR$(6 - n)) + " culled)"
FOR i = 1 TO n - 1
    j = i
    DO WHILE j > 0
        IF z(vis(j - 1)) >= z(vis(j)) THEN EXIT DO
        SWAP vis(j - 1), vis(j)
        j = j - 1
    LOOP
NEXT i
FOR i = 0 TO n - 1
    f = vis(i)
    dot& = 36& * nx(f) + 48& * ny(f) - 80& * nz(f)
    IF dot& < 0 THEN dot& = 0
    PRINT "draw " + nm$(f) + " at depth" + STR$(z(f)) + " in grey" + STR$(16 + dot& * 15 \ 10000)
NEXT i
DATA front, 100, 100, 200, 100, 200, 200, 300, 0, 0, -100
DATA back, 230, 70, 130, 70, 130, 170, 500, 0, 0, 100
DATA top, 130, 70, 230, 70, 200, 100, 410, 0, 100, 0
DATA bottom, 100, 200, 200, 200, 230, 170, 380, 0, -100, 0
DATA left, 100, 100, 100, 200, 130, 170, 420, -100, 0, 0
DATA right, 200, 100, 230, 70, 230, 170, 390, 100, 0, 0
```

File: `internal/wasbas/testdata/conformance/qb_demo_depth_sort.out`
```text
visible: front top right (3 culled)
draw top at depth 410 in grey 23
draw right at depth 390 in grey 21
draw front at depth 300 in grey 28
```
How it is derived:
- **Cross products:**
  - front: 100·100 − 0 = 10000;
  - back: −100·100 = −10000;
  - top: 100·30 − 0 = 3000;
  - bottom: 100·(−30) = −3000;
  - left: 0 − 100·30 = −3000;
  - right: 30·70 − (−30)·30 = 3000.
- **Sorting.** Sorted by depth, far first: top 410, right 390, front 300.
- **Shades.** The light is (36, 48, −80), which has length 100.
  - top: dot 4800, and 72000 \ 10000 = 7, so grey 23;
  - right: dot 3600, and 54000 \ 10000 = 5, so grey 21;
  - front: dot 8000, and 120000 \ 10000 = 12, so grey 28.

File: `internal/wasbas/testdata/conformance/qb_demo_height_buffers.bas`
```basic
'$DIALECT: QB
' qb_demo_height_buffers: the cell updates of qb-ripples and qb-inferno on small grids: two height buffers with a neighbour sum, the old height and damping, and a fire buffer that averages the row below and cools (P4c L1)
DEFINT A-Z
DIM a(4, 4), b(4, 4), f(5, 3)
a(2, 2) = 1000
FOR y = 1 TO 3
    FOR x = 1 TO 3
        n = (a(x - 1, y) + a(x + 1, y) + a(x, y - 1) + a(x, y + 1)) \ 2 - b(x, y)
        b(x, y) = n - n \ 32
    NEXT x
NEXT y
k = 2: w = 5: yy = 1: label$ = "ripple 1 row 1:": GOSUB PrintRow
yy = 2: label$ = "ripple 1 row 2:": GOSUB PrintRow
FOR y = 1 TO 3
    FOR x = 1 TO 3
        n = (b(x - 1, y) + b(x + 1, y) + b(x, y - 1) + b(x, y + 1)) \ 2 - a(x, y)
        a(x, y) = n - n \ 32
    NEXT x
NEXT y
k = 1: yy = 1: label$ = "ripple 2 row 1:": GOSUB PrintRow
yy = 2: label$ = "ripple 2 row 2:": GOSUB PrintRow
f(2, 3) = 255: f(3, 3) = 255
k = 3: w = 6
FOR yy = 2 TO 0 STEP -1
    FOR x = 0 TO 5
        l = 0: r = 0
        IF x > 0 THEN l = f(x - 1, yy + 1)
        IF x < 5 THEN r = f(x + 1, yy + 1)
        v = (l + 2 * f(x, yy + 1) + r) \ 4 - 2
        IF v < 0 THEN v = 0
        f(x, yy) = v
    NEXT x
    label$ = "fire row" + STR$(yy) + ":": GOSUB PrintRow
NEXT yy
END

PrintRow:
t$ = label$
FOR x = 0 TO w - 1
    IF k = 1 THEN v = a(x, yy)
    IF k = 2 THEN v = b(x, yy)
    IF k = 3 THEN v = f(x, yy)
    t$ = t$ + " " + LTRIM$(STR$(v))
NEXT x
PRINT t$
RETURN
```

File: `internal/wasbas/testdata/conformance/qb_demo_height_buffers.out`
```text
ripple 1 row 1: 0 0 485 0 0
ripple 1 row 2: 0 485 0 485 0
ripple 2 row 1: 0 470 0 470 0
ripple 2 row 2: 0 0 -30 0 0
fire row 2: 0 61 189 189 61 0
fire row 1: 13 75 155 155 75 13
fire row 0: 23 77 133 133 77 23
```
How it is derived. Each cell reads only the other buffer and its own old value, so the update order does not matter.
- **Ripple step 1** (current a, previous b).
  - The four neighbours of the drop have neighbour sum 1000, so 1000 \ 2 − 0 = 500, and damping gives 500 − 15 = 485.
  - Every other cell gets 0.
- **Ripple step 2** (current b, previous a):
  - each corner of the inner 3×3 sees two 485s, so 970 \ 2 = 485, and damping gives 470;
  - the centre: 4·485 \ 2 − 1000 = −30, and −30 \ 32 = 0, so it stays −30;
  - the edge midpoints get 0.
- **Fire.** v = (left + 2·mid + right) \ 4 − 2, at least 0. Cells outside the grid count as 0.
  - **Row 2:** 255 \ 4 − 2 = 61, and 765 \ 4 − 2 = 189.
  - **Row 1:**
    - 61 \ 4 − 2 = 13;
    - (122 + 189) \ 4 − 2 = 75;
    - (61 + 378 + 189) \ 4 − 2 = 155.
  - **Row 0:**
    - (26 + 75) \ 4 − 2 = 23;
    - (13 + 150 + 155) \ 4 − 2 = 77;
    - (75 + 310 + 155) \ 4 − 2 = 133.

File: `internal/wasbas/testdata/conformance/qb_demo_keys.bas`
```basic
'$DIALECT: QB
' qb_demo_keys: the demo controls, read with INKEY$ once per frame: space pauses, + and - set the detail step within 1-4, H toggles the HUD, other keys are ignored and Esc ends the demo (P4c L1)
' wasbas: keys=++++ -hx----h
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE FUNCTION OnOff$ (v)
DIM SHARED detail, paused, hud, quit, ignored
detail = 2: hud = -1
t = 0: trace$ = ""
FOR f = 1 TO 14
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN t = t + 1
    trace$ = trace$ + LTRIM$(STR$(detail))
    WAIT &H3DA, 8
NEXT f
PRINT "detail per frame: " + trace$
PRINT "detail" + STR$(detail) + ", pause " + OnOff$(paused) + ", HUD " + OnOff$(hud) + ", ignored" + STR$(ignored)
PRINT "animation steps:" + STR$(t)
HandleKey "H"
PRINT "H toggles too: HUD " + OnOff$(hud)
HandleKey CHR$(27)
IF quit THEN PRINT "Esc ends the demo"

SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+"
            IF detail < 4 THEN detail = detail + 1
        CASE "-"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
        CASE ELSE
            ignored = ignored + 1
    END SELECT
END SUB

FUNCTION OnOff$ (v)
    IF v THEN OnOff$ = "on" ELSE OnOff$ = "off"
END FUNCTION
```

File: `internal/wasbas/testdata/conformance/qb_demo_keys.out`
```text
detail per frame: 34444333211111
detail 1, pause on, HUD on, ignored 1
animation steps: 4
H toggles too: HUD off
Esc ends the demo
```
How it is derived. The key queue `++++ -hx----h` has 13 units, and INKEY$ serves one per call, so frame 14 gets "".
- **Detail** starts at 2:
  - `+` raises it to 3, then 4, and it stays at 4 for the next two;
  - after the space, `-` lowers it to 3;
  - `h` and `x` leave it;
  - the next `-` keys lower it to 2, then 1, and it stays at 1.
- **Pause.** The space at frame 5 pauses, so only frames 1–4 advance the animation step.
- **HUD.** `h` toggles it off at frame 7 and on at frame 13. `x` is the one ignored key.
- **Esc.** The direct calls show that `"H"` toggles too and that CHR$(27) sets `quit`. Esc cannot go in a `keys=` directive.

- [ ] **Step 5: Write the five file and sound programs of the QB corpus**

File: `internal/wasbas/testdata/conformance/qbc_phone_book.bas`
```basic
'$DIALECT: QB
' qbc_phone_book: a phone book kept in a text file: WRITE # saves records whose names hold commas, INPUT # and EOF read them back, LOF sizes the file, an insertion sort orders them and PRINT USING lists them
DEFINT A-Z
CONST MAXN = 10
DIM nm$(1 TO MAXN), ph$(1 TO MAXN), age(1 TO MAXN)
READ n
OPEN "phone.txt" FOR OUTPUT AS #1
FOR i = 1 TO n
    READ a$, b$, c
    WRITE #1, a$, b$, c
NEXT i
CLOSE #1
OPEN "phone.txt" FOR INPUT AS #1
PRINT "File size:" + STR$(LOF(1)) + " units"
count = 0
DO WHILE NOT EOF(1)
    INPUT #1, a$, b$, c
    count = count + 1
    nm$(count) = a$: ph$(count) = b$: age(count) = c
LOOP
CLOSE #1
PRINT "Records:" + STR$(count)
FOR i = 2 TO count
    j = i
    DO WHILE j > 1
        IF nm$(j - 1) <= nm$(j) THEN EXIT DO
        SWAP nm$(j - 1), nm$(j)
        SWAP ph$(j - 1), ph$(j)
        SWAP age(j - 1), age(j)
        j = j - 1
    LOOP
NEXT i
PRINT "Name           Phone    Age"
total = 0
FOR i = 1 TO count
    PRINT USING "\            \ \      \ ###"; nm$(i); ph$(i); age(i)
    total = total + age(i)
NEXT i
PRINT USING "Average age: ##.#"; total / count
KILL "phone.txt"
DATA 4
DATA "Silva, Clara", "555-0142", 34
DATA "Novak, Dan", "555-0177", 51
DATA "Miller, Ann", "555-0108", 27
DATA "Okafor, Ben", "555-0163", 46
```

File: `internal/wasbas/testdata/conformance/qbc_phone_book.out`
```text
File size: 112 units
Records: 4
Name           Phone    Age
Miller, Ann    555-0108  27
Novak, Dan     555-0177  51
Okafor, Ben    555-0163  46
Silva, Clara   555-0142  34
Average age: 39.5
```
How it is derived:
- **WRITE # lines** quote the strings, separate the items with commas and end with LF (J.7, `qb_file_write_quotes`):
  - `"Silva, Clara","555-0142",34` is 14 + 1 + 10 + 1 + 2 + LF = 29;
  - Novak's line is 12 + 1 + 10 + 1 + 2 + 1 = 27;
  - Miller's and Okafor's lines are 28 each.
  - The total is 112.
- **INPUT #** reads the quoted names with their commas. After the last LF, EOF is −1.
- **Layout.** The name field is 14 wide (`\` + 12 spaces + `\`) and the phone field is 8 wide. `###` right-aligns the age after one space.
- **Average.** 158/4 = 39.5, an exact value, so no rounding is involved.

File: `internal/wasbas/testdata/conformance/qbc_stock_ledger.bas`
```basic
'$DIALECT: QB
' qbc_stock_ledger: a stock ledger that grows over three sessions with OPEN FOR APPEND and FREEFILE, is replayed with LINE INPUT #, INSTR and VAL into an audit file, and is removed with KILL; then OPEN FOR INPUT fails with error 53
DEFINT A-Z
ON ERROR GOTO Trap
FOR s = 1 TO 3
    f = FREEFILE
    OPEN "ledger.txt" FOR APPEND AS #f
    READ n
    FOR i = 1 TO n
        READ item$, qty
        PRINT #f, item$; ","; qty
    NEXT i
    CLOSE #f
NEXT s
GOSUB Replay
KILL "ledger.txt"
GOSUB Replay
PRINT "Done"
END

Replay:
e = 0
OPEN "audit.txt" FOR OUTPUT AS #1
f = FREEFILE
OPEN "ledger.txt" FOR INPUT AS #f
IF e THEN
    PRINT "Error" + STR$(e) + ": the ledger is gone"
    CLOSE
    RETURN
END IF
bolts = 0: nuts = 0: washers = 0: count = 0
DO WHILE NOT EOF(f)
    LINE INPUT #f, l$
    count = count + 1
    p = INSTR(l$, ",")
    q = VAL(MID$(l$, p + 1))
    SELECT CASE LEFT$(l$, p - 1)
        CASE "bolts"
            bolts = bolts + q
        CASE "nuts"
            nuts = nuts + q
        CASE "washers"
            washers = washers + q
    END SELECT
LOOP
PRINT "Ledger on #" + LTRIM$(STR$(f)) + ":" + STR$(count) + " lines," + STR$(LOF(f)) + " units"
PRINT #1, "bolts"; bolts
PRINT #1, "nuts"; nuts
PRINT #1, "washers"; washers
PRINT USING "Bolts ####  Nuts ####  Washers ####"; bolts; nuts; washers
PRINT "Audit:" + STR$(LOF(1)) + " units"
CLOSE
RETURN

Trap:
e = ERR
RESUME NEXT

DATA 3, bolts, 100, nuts, 250, washers, 400
DATA 2, bolts, -40, nuts, -75
DATA 3, washers, -120, bolts, 25, nuts, -30
```

File: `internal/wasbas/testdata/conformance/qbc_stock_ledger.out`
```text
Ledger on #2: 8 lines, 93 units
Bolts   85  Nuts  145  Washers  280
Audit: 33 units
Error 53: the ledger is gone
Done
```
How it is derived:
- **Ledger lines.** PRINT # writes a number like PRINT does: `" 100 "` for 100 and `"-40 "` for −40. So the eight lines are:
  - `bolts, 100 ` (11 + LF = 12)
  - `nuts, 250 ` (11)
  - `washers, 400 ` (14)
  - `bolts,-40 ` (11)
  - `nuts,-75 ` (10)
  - `washers,-120 ` (14)
  - `bolts, 25 ` (11)
  - `nuts,-30 ` (10)

  That is 93 units in total.
- **FREEFILE.** Each session finds number 1 free. In Replay, `audit.txt` holds #1, so the ledger opens as #2.
- **Totals:** bolts 100 − 40 + 25 = 85, nuts 250 − 75 − 30 = 145, washers 400 − 120 = 280.
- **The audit file** holds `bolts 85 `, `nuts 145 ` and `washers 280 `, which are 10 + 10 + 13 = 33 units. LOF counts an open writer (J.7).
- **After KILL,** OPEN FOR INPUT raises 53. The handler stores it and `RESUME NEXT` continues at the IF.

File: `internal/wasbas/testdata/conformance/qbc_mail_merge.bas`
```basic
'$DIALECT: QB
' qbc_mail_merge: a form letter kept in a text file: PRINT # writes the template, LINE INPUT # reads it once per customer, and an INSTR loop fills the {fields}; money is shown from cents with \ and MOD
DEFINT A-Z
DECLARE FUNCTION Fill$ (s$, fld$, v$)
DIM SHARED filled
OPEN "letter.txt" FOR OUTPUT AS #1
PRINT #1, "Dear {name},"
PRINT #1, "your order of {qty} x {item} has shipped."
PRINT #1, "Total: {total}"
PRINT #1, "--"
CLOSE #1
OPEN "letter.txt" FOR INPUT AS #1
lines = 0
DO WHILE NOT EOF(1)
    LINE INPUT #1, l$
    lines = lines + 1
LOOP
PRINT "Template:" + STR$(lines) + " lines," + STR$(LOF(1)) + " units"
CLOSE #1
READ n
FOR c = 1 TO n
    READ who$, qty, item$, cents
    total& = CLNG(qty) * cents
    money$ = "$" + LTRIM$(STR$(total& \ 100)) + "." + RIGHT$("0" + LTRIM$(STR$(total& MOD 100)), 2)
    OPEN "letter.txt" FOR INPUT AS #1
    DO WHILE NOT EOF(1)
        LINE INPUT #1, l$
        l$ = Fill$(l$, "{name}", who$)
        l$ = Fill$(l$, "{qty}", LTRIM$(STR$(qty)))
        l$ = Fill$(l$, "{item}", item$)
        l$ = Fill$(l$, "{total}", money$)
        PRINT l$
    LOOP
    CLOSE #1
NEXT c
PRINT "Letters:" + STR$(n) + ", fields filled:" + STR$(filled)
KILL "letter.txt"
DATA 3
DATA "Ms Ito", 3, "lamps", 1500
DATA "Mr Berg", 12, "cups", 275
DATA "Dr Haas", 1, "chair", 8999

FUNCTION Fill$ (s$, fld$, v$)
    t$ = s$
    p = INSTR(t$, fld$)
    DO WHILE p > 0
        t$ = LEFT$(t$, p - 1) + v$ + MID$(t$, p + LEN(fld$))
        filled = filled + 1
        p = INSTR(p + LEN(v$), t$, fld$)
    LOOP
    Fill$ = t$
END FUNCTION
```

File: `internal/wasbas/testdata/conformance/qbc_mail_merge.out`
```text
Template: 4 lines, 73 units
Dear Ms Ito,
your order of 3 x lamps has shipped.
Total: $45.00
--
Dear Mr Berg,
your order of 12 x cups has shipped.
Total: $33.00
--
Dear Dr Haas,
your order of 1 x chair has shipped.
Total: $89.99
--
Letters: 3, fields filled: 12
```
How it is derived:
- **Template size.** The lines are 12, 41, 14 and 2 units long. Adding four LFs gives 73.
- **Money:**
  - 3·1500 = 4500 gives `$45.00`;
  - 12·275 = 3300 gives `$33.00`;
  - 8999 gives `$89.99`. `RIGHT$("099", 2)` is "99".
- **Fields.** Each letter fills four fields, so 12 in total.

File: `internal/wasbas/testdata/conformance/qbc_music_box.bas`
```basic
'$DIALECT: QB
' qbc_music_box: a music box that plays three tunes from DATA with PLAY in MF mode, counts their notes and times each with TIMER: tempo, lengths, octaves, dots, pauses and MS staccato
DEFINT A-Z
DIM t0 AS DOUBLE
READ n
total& = 0
FOR i = 1 TO n
    READ title$, tune$
    notes = 0
    FOR k = 1 TO LEN(tune$)
        IF INSTR("ABCDEFG", MID$(tune$, k, 1)) > 0 THEN notes = notes + 1
    NEXT k
    t0 = TIMER
    PLAY tune$
    ms& = CLNG((TIMER - t0) * 1000)
    total& = total& + ms&
    PRINT title$ + ":" + STR$(notes) + " notes," + STR$(ms&) + " ms"
NEXT i
PRINT "Total:" + STR$(total&) + " ms"
DATA 3
DATA "Sunrise", "T120 O4 L8 CEG>C<GEC4"
DATA "Waltz", "T180 L4 O3 GBBABBG2."
DATA "Rain", "T150 MS L16 O5 EDCD EEE8 P8 DDD8"
```

File: `internal/wasbas/testdata/conformance/qbc_music_box.out`
```text
Sunrise: 7 notes, 2000 ms
Waltz: 7 notes, 2998 ms
Rain: 10 notes, 1400 ms
Total: 6398 ms
```
How it is derived. A full note is 240000/(T·n) ms, ×1.5 for a dot, and PLAY waits for the sum of round(full) (CR-H6).
- **Sunrise.**
  - Six eighths at T120 are 6·250 = 1500, plus C4 at 500, for 2000.
  - The tune names only C, E and G, so 7 letters fall in A–G. T, O and L do not.
- **Waltz.**
  - Six quarters at T180: 333.33 rounds to 333, so 6·333 = 1998.
  - G2. is 666.67·1.5, which rounds to 1000.
  - The total is 2998.
- **Rain.**
  - At T150, L16 is 100 and an eighth is 200.
  - `EDCD` is 400, `EEE8` is 400, `P8` is 200 and `DDD8` is 400, for 1400.
  - M, S, L, O and P are not notes, so 10 letters count.
- **Total.** 2000 + 2998 + 1400 = 6398.

File: `internal/wasbas/testdata/conformance/qbc_morse_code.bas`
```basic
'$DIALECT: QB
' qbc_morse_code: a Morse code sender: a DATA table for A-Z, the code text, SOUND tones of 2 and 6 ticks, silent gaps above 20000 Hz, and the sending time from TIMER
DEFINT A-Z
DIM code$(1 TO 26)
DIM t0 AS DOUBLE
FOR i = 1 TO 26
    READ code$(i)
NEXT i
READ msg$
PRINT "Message: " + msg$
txt$ = "": dots = 0: dashes = 0: gap = 0
t0 = TIMER
FOR i = 1 TO LEN(msg$)
    ch$ = MID$(msg$, i, 1)
    IF ch$ = " " THEN
        txt$ = txt$ + " /"
        gap = 14
    ELSE
        c$ = code$(ASC(ch$) - 64)
        IF LEN(txt$) > 0 THEN txt$ = txt$ + " "
        txt$ = txt$ + c$
        IF gap > 0 THEN SOUND 32767, gap
        FOR k = 1 TO LEN(c$)
            IF k > 1 THEN SOUND 32767, 2
            IF MID$(c$, k, 1) = "." THEN
                SOUND 800, 2
                dots = dots + 1
            ELSE
                SOUND 800, 6
                dashes = dashes + 1
            END IF
        NEXT k
        gap = 6
    END IF
NEXT i
PRINT "Code: " + txt$
PRINT "Dots" + STR$(dots) + ", dashes" + STR$(dashes)
PRINT "Sent in" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
DATA ".-", "-...", "-.-.", "-..", ".", "..-.", "--.", "....", "..", ".---", "-.-", ".-..", "--"
DATA "-.", "---", ".--.", "--.-", ".-.", "...", "-", "..-", "...-", ".--", "-..-", "-.--", "--.."
DATA "HI WASM"
```

File: `internal/wasbas/testdata/conformance/qbc_morse_code.out`
```text
Message: HI WASM
Code: .... .. / .-- .- ... --
Dots 11, dashes 5
Sent in 6049 ms
```
How it is derived. The SOUND time is Int(ticks·5000/91 + 0.5): 2 ticks are 110 ms, 6 ticks are 330 ms and 14 ticks are 769 ms. SOUND 32767 is silent but still waits (CR-H6).
- **The letters:**
  - H is 4·110 + 3·110 = 770;
  - I is 220 + 110 = 330;
  - W is 110 + 330 + 330 + 220 = 990;
  - A is 110 + 330 + 110 = 550;
  - S is 550;
  - M is 660 + 110 = 770.
  - Together they make 3960.
- **The gaps** are four letter gaps (4·330) and one word gap (769), for 2089.
- **Total.** 3960 + 2089 = 6049.
- **Counts.** Dots: 4 + 2 + 1 + 1 + 3 = 11. Dashes: 2 + 1 + 2 = 5.

- [ ] **Step 6: Write the ten graphics programs of the QB corpus**

Each program prints only before its first SCREEN and ends on its graphics screen. Their pixels are pinned in Step 8.

File: `internal/wasbas/testdata/conformance/qbc_bar_chart.bas`
```basic
'$DIALECT: QB
' qbc_bar_chart: quarterly unit sales from DATA as a PRINT USING table with the best seller, then a SCREEN 12 bar chart with LINE axes, a dashed grid, LINE BF bars with LINE B frames and text labels
DEFINT A-Z
CONST PRODUCTS = 3, QUARTERS = 4
DIM units(1 TO PRODUCTS, 1 TO QUARTERS), prod$(1 TO PRODUCTS)
FOR p = 1 TO PRODUCTS
    READ prod$(p)
    FOR q = 1 TO QUARTERS
        READ units(p, q)
    NEXT q
NEXT p
PRINT "Product      Q1   Q2   Q3   Q4 Total"
best = 0
FOR p = 1 TO PRODUCTS
    total = 0
    FOR q = 1 TO QUARTERS
        total = total + units(p, q)
    NEXT q
    PRINT USING "\        \ #### #### #### #### #####"; prod$(p); units(p, 1); units(p, 2); units(p, 3); units(p, 4); total
    IF total > best THEN best = total: top$ = prod$(p)
NEXT p
PRINT "Best seller: " + top$
SCREEN 12
LINE (40, 20)-(40, 440), 15
LINE (40, 440)-(620, 440), 15
FOR v = 100 TO 400 STEP 100
    LINE (36, 440 - v)-(620, 440 - v), 8, , &HCCCC
    row = (440 - v) \ 16 + 1: LOCATE row, 1: PRINT LTRIM$(STR$(v));
NEXT v
FOR q = 1 TO QUARTERS
    FOR p = 1 TO PRODUCTS
        x = 60 + (q - 1) * 140 + (p - 1) * 40
        LINE (x, 440 - units(p, q))-(x + 30, 439), p + 8, BF
        LINE (x, 440 - units(p, q))-(x + 30, 439), 15, B
    NEXT p
    LOCATE 29, (107 + (q - 1) * 140) \ 8 + 1: PRINT "Q" + LTRIM$(STR$(q));
NEXT q
FOR p = 1 TO PRODUCTS
    LINE (440, p * 16 + 3)-(462, p * 16 + 12), p + 8, BF
    LOCATE p + 1, 60: PRINT prod$(p);
NEXT p
DATA Widgets, 120, 180, 260, 310
DATA Gadgets, 200, 150, 170, 240
DATA Gizmos, 90, 140, 220, 390
```

File: `internal/wasbas/testdata/conformance/qbc_bar_chart.out`
```text
Product      Q1   Q2   Q3   Q4 Total
Widgets     120  180  260  310   870
Gadgets     200  150  170  240   760
Gizmos       90  140  220  390   840
Best seller: Widgets
```
How it is derived:
- **Totals:** 870, 760 and 840.
- **Field layout.** The name field is 10 wide, the quarter fields are `####` after one space, and the total is `#####` after one space.
- **Example row.** "Gizmos" is padded to 10, then 1 + 2 spaces come before "90".

File: `internal/wasbas/testdata/conformance/qbc_line_graph.bas`
```basic
'$DIALECT: QB
' qbc_line_graph: twelve monthly temperatures from DATA with the coldest, warmest and average month and the biggest changes, then a SCREEN 9 line graph with PSET and LINE -(x, y), a dotted average line and CIRCLE markers
DEFINT A-Z
DIM temp(1 TO 12)
lo = 1: hi = 1: sum = 0
FOR m = 1 TO 12
    READ temp(m)
    sum = sum + temp(m)
    IF temp(m) < temp(lo) THEN lo = m
    IF temp(m) > temp(hi) THEN hi = m
NEXT m
rise = 2: fall = 2
FOR m = 3 TO 12
    IF temp(m) - temp(m - 1) > temp(rise) - temp(rise - 1) THEN rise = m
    IF temp(m) - temp(m - 1) < temp(fall) - temp(fall - 1) THEN fall = m
NEXT m
PRINT "Coldest: month" + STR$(lo) + " at" + STR$(temp(lo)) + " C"
PRINT "Warmest: month" + STR$(hi) + " at" + STR$(temp(hi)) + " C"
PRINT USING "Average: ##.# C"; sum / 12
PRINT "Biggest rise into month" + STR$(rise) + ":" + STR$(temp(rise) - temp(rise - 1))
PRINT "Biggest fall into month" + STR$(fall) + ": " + STR$(temp(fall) - temp(fall - 1))
SCREEN 9
LINE (50, 20)-(50, 320), 7
LINE (50, 320)-(610, 320), 7
FOR t = 0 TO 25 STEP 5
    LINE (44, 300 - t * 10)-(50, 300 - t * 10), 7
NEXT t
avgY = 300 - (sum * 10 + 6) \ 12
LINE (50, avgY)-(610, avgY), 14, , &HAAAA
FOR m = 1 TO 12
    x = 70 + (m - 1) * 48
    y = 300 - temp(m) * 10
    IF m = 1 THEN PSET (x, y), 11 ELSE LINE -(x, y), 11
NEXT m
CIRCLE (70 + (lo - 1) * 48, 300 - temp(lo) * 10), 6, 9
CIRCLE (70 + (hi - 1) * 48, 300 - temp(hi) * 10), 6, 12
LOCATE 2, 10: PRINT "Monthly temperature (C)";
DATA 2, 3, 7, 11, 16, 19, 22, 21, 17, 12, 6, 3
```

File: `internal/wasbas/testdata/conformance/qbc_line_graph.out`
```text
Coldest: month 1 at 2 C
Warmest: month 7 at 22 C
Average: 11.6 C
Biggest rise into month 5: 5
Biggest fall into month 11: -6
```
How it is derived:
- **Average.** The sum is 139, and 139/12 = 11.583, so `##.#` gives 11.6.
- **Monthly changes**, from month 2 to month 12: 1, 4, 4, 5, 3, 3, −1, −4, −5, −6, −3.
  - The strict comparisons keep the first maximum, +5 into month 5.
  - The minimum is −6, into month 11.
- **Average line.** It lies at y = 300 − 1396 \ 12 = 184.

File: `internal/wasbas/testdata/conformance/qbc_clock_face.bas`
```basic
'$DIALECT: QB
' qbc_clock_face: a clock face for a time from DATA: VAL, LEFT$, MID$ and RIGHT$ parse it, Long seconds since midnight, hand angles in degrees, then SCREEN 13 ticks and hands from a 360-entry Long sine table and GOSUB
DEFINT A-Z
DIM sn(359) AS LONG
READ t$
h = VAL(LEFT$(t$, 2)): m = VAL(MID$(t$, 4, 2)): s = VAL(RIGHT$(t$, 2))
PRINT "Time " + t$
PRINT "Seconds since midnight:" + STR$(h * 3600& + m * 60 + s)
ha = (h MOD 12) * 30 + m \ 2
ma = m * 6 + s \ 10
sa = s * 6
PRINT "Hands at" + STR$(ha) + "," + STR$(ma) + " and" + STR$(sa) + " degrees"
pi# = 4 * ATN(1#)
FOR d = 0 TO 359
    sn(d) = CLNG(1000 * SIN(d * pi# / 180))
NEXT d
SCREEN 13
CIRCLE (160, 100), 96, 7
CIRCLE (160, 100), 93, 8
FOR k = 0 TO 59
    a = k * 6: r1 = 84: r2 = 90: col = 8
    IF k MOD 5 = 0 THEN r1 = 76: col = 15
    GOSUB Spoke
NEXT k
a = ha: r1 = 0: r2 = 48: col = 15: GOSUB Spoke
a = ma: r1 = 0: r2 = 70: col = 11: GOSUB Spoke
a = sa: r1 = -14: r2 = 80: col = 12: GOSUB Spoke
CIRCLE (160, 100), 3, 14
PAINT (160, 100), 14
LOCATE 2, 20: PRINT "12";
LOCATE 13, 34: PRINT "3";
LOCATE 24, 20: PRINT "6";
LOCATE 13, 7: PRINT "9";
LOCATE 25, 17: PRINT t$;
END

Spoke:
co& = sn((a + 90) MOD 360)
LINE (160 + (r1 * sn(a)) \ 1000, 100 - (r1 * co& * 5) \ 6000)-(160 + (r2 * sn(a)) \ 1000, 100 - (r2 * co& * 5) \ 6000), col
RETURN
DATA "10:10:30"
```

File: `internal/wasbas/testdata/conformance/qbc_clock_face.out`
```text
Time 10:10:30
Seconds since midnight: 36630
Hands at 305, 63 and 180 degrees
```
How it is derived:
- **Seconds.** 10·3600& + 600 + 30 = 36630. The `&` keeps the product out of Integer overflow.
- **Hands:**
  - the hour hand is 10·30 + 10 \ 2 = 305;
  - the minute hand is 60 + 30 \ 10 = 63;
  - the second hand is 30·6 = 180.
- **The drawing.** It scales y by 5/6, the mode 13 aspect, so the ticks follow the default-aspect circles. The text uses `;` on row 25 so the screen does not scroll.

File: `internal/wasbas/testdata/conformance/qbc_house_draw.bas`
```basic
'$DIALECT: QB
' qbc_house_draw: a house scene in SCREEN 7 drawn with DRAW strings built from numbers: BM moves, U D L R E F, N for sun rays, S for scale, A2 for a turned window, TA90 for a flag and P to paint
DEFINT A-Z
w = 80: h = 50: r = w \ 2
wall$ = "BM120,140 R" + LTRIM$(STR$(w)) + " U" + LTRIM$(STR$(h)) + " L" + LTRIM$(STR$(w)) + " D" + LTRIM$(STR$(h))
roof$ = "BM120," + LTRIM$(STR$(140 - h)) + " E" + LTRIM$(STR$(r)) + " F" + LTRIM$(STR$(r))
win$ = "U12 R14 D12 L14"
PRINT "House" + STR$(w) + " x" + STR$(h) + " with a roof of" + STR$(r)
PRINT wall$
PRINT roof$
PRINT "Window: " + win$
SCREEN 7
DRAW "C2 BM0,141 R319"
DRAW "C15 " + wall$
DRAW roof$
DRAW "BM150,140 U24 R14 D24"
DRAW "BM132,112 " + win$
DRAW "A2 BM190,100 " + win$ + " A0"
DRAW "BM125,135 P4,15 BM157,130 P6,15"
DRAW "BM139,106 P14,15 BM183,106 P14,15 BM160,75 P12,15"
DRAW "C14 BM280,30 NU8 ND8 NL8 NR8 NE6 NF6 NG6 NH6"
DRAW "C6 BM40,140 S8 U10 S4 C2 BM30,120 E10 F10 L20 BM40,115 P2,2"
DRAW "C12 BM250,140 TA90 R30 TA0 R12 D6 L12"
LOCATE 2, 2: PRINT "HOME";
```

File: `internal/wasbas/testdata/conformance/qbc_house_draw.out`
```text
House 80 x 50 with a roof of 40
BM120,140 R80 U50 L80 D50
BM120,90 E40 F40
Window: U12 R14 D12 L14
```
How it is derived:
- **The strings.** `LTRIM$(STR$(n))` drops the leading space. The roof starts at y 140 − 50 = 90, and r = 80 \ 2 = 40.
- **DRAW rules for the drawing (CR-F20):**
  - an absolute `BM` is neither turned nor scaled;
  - under `A2`, the window drawn from (190, 100) covers x 176..190 and y 100..112, mirroring the first window;
  - `TA90 R30` draws up 30;
  - A, TA, S and C persist, so the strings reset them with `A0`, `TA0` and `S4`.

File: `internal/wasbas/testdata/conformance/qbc_maze_solver.bas`
```basic
'$DIALECT: QB
' qbc_maze_solver: a breadth-first search through a maze from DATA strings with an array queue, the path rebuilt from parent directions, then SCREEN 13 shows walls, distance shades and the path
DEFINT A-Z
CONST W = 9, H = 7
DIM wall(W - 1, H - 1), dist(W - 1, H - 1), par(W - 1, H - 1)
DIM qx(W * H), qy(W * H), dx(3), dy(3)
FOR d = 0 TO 3: READ dx(d), dy(d): NEXT d
cells = 0
FOR y = 0 TO H - 1
    READ row$
    FOR x = 0 TO W - 1
        ch$ = MID$(row$, x + 1, 1)
        dist(x, y) = -1
        IF ch$ = "#" THEN wall(x, y) = 1 ELSE cells = cells + 1
        IF ch$ = "S" THEN sx = x: sy = y
        IF ch$ = "E" THEN ex = x: ey = y
    NEXT x
NEXT y
head = 0: tail = 1
qx(0) = sx: qy(0) = sy: dist(sx, sy) = 0
DO WHILE head < tail
    x = qx(head): y = qy(head): head = head + 1
    FOR d = 0 TO 3
        nx = x + dx(d): ny = y + dy(d)
        IF wall(nx, ny) = 0 AND dist(nx, ny) < 0 THEN
            dist(nx, ny) = dist(x, y) + 1: par(nx, ny) = d
            qx(tail) = nx: qy(tail) = ny: tail = tail + 1
        END IF
    NEXT d
LOOP
path$ = "": x = ex: y = ey
DO WHILE x <> sx OR y <> sy
    d = par(x, y)
    path$ = MID$("RDLU", d + 1, 1) + path$
    x = x - dx(d): y = y - dy(d)
LOOP
PRINT "Maze" + STR$(W) + " x" + STR$(H) + ", open cells:" + STR$(cells)
PRINT "Reached:" + STR$(tail) + " cells"
PRINT "Shortest path:" + STR$(dist(ex, ey)) + " steps"
PRINT "Path: " + path$
SCREEN 13
ox = 88: oy = 44
FOR y = 0 TO H - 1
    FOR x = 0 TO W - 1
        IF wall(x, y) THEN c = 8 ELSE c = 32 + dist(x, y) * 4
        LINE (ox + x * 16, oy + y * 16)-(ox + x * 16 + 15, oy + y * 16 + 15), c, BF
    NEXT x
NEXT y
x = ex: y = ey
DO WHILE x <> sx OR y <> sy
    LINE (ox + x * 16 + 5, oy + y * 16 + 5)-(ox + x * 16 + 10, oy + y * 16 + 10), 15, BF
    d = par(x, y): x = x - dx(d): y = y - dy(d)
LOOP
CIRCLE (ox + sx * 16 + 7, oy + sy * 16 + 7), 5, 14
CIRCLE (ox + ex * 16 + 7, oy + ey * 16 + 7), 5, 12
LOCATE 2, 15: PRINT "Maze solver";
LOCATE 24, 15: PRINT "Steps:" + STR$(dist(ex, ey));
DATA 1, 0, 0, 1, -1, 0, 0, -1
DATA "#########"
DATA "#S..#...#"
DATA "#.#.#.#.#"
DATA "#.#...#.#"
DATA "#.#####.#"
DATA "#...#..E#"
DATA "#########"
```

File: `internal/wasbas/testdata/conformance/qbc_maze_solver.out`
```text
Maze 9 x 7, open cells: 23
Reached: 23 cells
Shortest path: 14 steps
Path: RRDDRRUURRDDDD
```
How it is derived:
- **Open cells** per row: 6 + 4 + 5 + 2 + 6 = 23. All of them are reachable. The dead end (1,2)..(3,5) hangs off S, and (5,5)–(6,5) hangs off E.
- **The only route** is (1,1) → (3,1) → (3,3) → (5,3) → (5,1) → (7,1) → (7,5): RR DD RR UU RR DDDD, which is 14 steps.

File: `internal/wasbas/testdata/conformance/qbc_spirograph.bas`
```basic
'$DIALECT: QB
' qbc_spirograph: three spirograph curves from DATA: GOSUB Euclid finds the gcd that gives petals and turns, a 360-entry Long cosine table gives integer points, and PSET plus LINE -(x, y) join them in SCREEN 12
DEFINT A-Z
DIM cs(359) AS LONG, big(2), small(2), arm(2), cx(2), col(2)
FOR i = 0 TO 2
    READ big(i), small(i), arm(i), cx(i), col(i)
    a = big(i): b = small(i): GOSUB Euclid
    PRINT "Curve" + STR$(i + 1) + ": R" + STR$(big(i)) + ", r" + STR$(small(i)) + ", d" + STR$(arm(i)) + " ->" + STR$(big(i) \ g) + " petals," + STR$(small(i) \ g) + " turns"
NEXT i
pi# = 4 * ATN(1#)
FOR d = 0 TO 359
    cs(d) = CLNG(1024 * COS(d * pi# / 180))
NEXT d
SCREEN 12
FOR i = 0 TO 2
    a = big(i): b = small(i): GOSUB Euclid
    st = small(i) \ g: k2 = (big(i) - small(i)) \ g: rr = big(i) - small(i)
    FOR k = 0 TO 360 * st STEP st
        u = k MOD 360: v = ((k \ st) * k2) MOD 360
        x = cx(i) + (rr * cs(u) + arm(i) * cs(v)) \ 1024
        y = 240 + (rr * cs((u + 270) MOD 360) - arm(i) * cs((v + 270) MOD 360)) \ 1024
        IF k = 0 THEN PSET (x, y), col(i) ELSE LINE -(x, y), col(i)
    NEXT k
NEXT i
LOCATE 28, 36: PRINT "Spirograph";
END

Euclid:
DO WHILE b <> 0
    t = a MOD b: a = b: b = t
LOOP
g = a
RETURN
DATA 96, 36, 50, 115, 9
DATA 96, 60, 30, 320, 10
DATA 90, 35, 50, 525, 12
```

File: `internal/wasbas/testdata/conformance/qbc_spirograph.out`
```text
Curve 1: R 96, r 36, d 50 -> 8 petals, 3 turns
Curve 2: R 96, r 60, d 30 -> 8 petals, 5 turns
Curve 3: R 90, r 35, d 50 -> 18 petals, 7 turns
```
How it is derived:
- **gcd(96, 36):** 96 mod 36 = 24, 36 mod 24 = 12, and 24 mod 12 = 0, so it is 12. That gives 96/12 = 8 petals and 36/12 = 3 turns.
- **gcd(96, 60):** 36, 24, 12, so it is 12. That gives 8 petals and 5 turns.
- **gcd(90, 35):** 20, 15, 5, so it is 5. That gives 18 petals and 7 turns.
- **The points.** Each point is integer: k steps by r/g degrees, so the second angle (k \ st)·((R − r)/g) is exact.

File: `internal/wasbas/testdata/conformance/qbc_palette_cycle.bas`
```basic
'$DIALECT: QB
' qbc_palette_cycle: a 24-step hue table built from 0-63 parts with SELECT CASE, concentric CIRCLE rings in colours 32-55, then 30 frames of PALETTE rotation, each ended by WAIT &H3DA, 8
DEFINT A-Z
CONST STEPS = 24, FRAMES = 30
DIM hue(STEPS - 1) AS LONG
FOR i = 0 TO STEPS - 1
    s = (i MOD 4) * 16
    SELECT CASE i \ 4
        CASE 0
            r = 63: g = s: b = 0
        CASE 1
            r = 63 - s: g = 63: b = 0
        CASE 2
            r = 0: g = 63: b = s
        CASE 3
            r = 0: g = 63 - s: b = 63
        CASE 4
            r = s: g = 0: b = 63
        CASE ELSE
            r = 63: g = 0: b = 63 - s
    END SELECT
    hue(i) = 65536 * b + 256& * g + r
NEXT i
PRINT "Hue table:" + STR$(STEPS) + " entries"
PRINT "Entries 0, 4, 8, 12, 16, 20:" + STR$(hue(0)) + STR$(hue(4)) + STR$(hue(8)) + STR$(hue(12)) + STR$(hue(16)) + STR$(hue(20))
PRINT "Entry 6:" + STR$(hue(6))
PRINT "After" + STR$(FRAMES) + " frames colour 32 shows hue" + STR$(FRAMES MOD STEPS)
SCREEN 13
FOR i = 0 TO STEPS - 1
    PALETTE 32 + i, hue(i)
NEXT i
FOR rad = 2 TO 96
    CIRCLE (160, 100), rad, 32 + (rad \ 4) MOD STEPS
NEXT rad
FOR f = 1 TO FRAMES
    FOR i = 0 TO STEPS - 1
        PALETTE 32 + i, hue((i + f) MOD STEPS)
    NEXT i
    WAIT &H3DA, 8
NEXT f
LOCATE 25, 13: PRINT "PALETTE CYCLE";
```

File: `internal/wasbas/testdata/conformance/qbc_palette_cycle.out`
```text
Hue table: 24 entries
Entries 0, 4, 8, 12, 16, 20: 63 16191 16128 4144896 4128768 4128831
Entry 6: 16159
After 30 frames colour 32 shows hue 6
```
How it is derived. Every fourth entry has s = 0:
- 0 is red, 63;
- 4 is yellow, 16128 + 63 = 16191;
- 8 is green, 16128;
- 12 is cyan, 4128768 + 16128 = 4144896;
- 16 is blue, 4128768;
- 20 is magenta, 4128831.

Entry 6 has s = 32, so r = 31 and g = 63, which gives 16159. After the last frame, colour 32 + i shows hue (i + 30) mod 24, so colour 32 shows hue 6.

File: `internal/wasbas/testdata/conformance/qbc_sprite_parade.bas`
```basic
'$DIALECT: QB
' qbc_sprite_parade: three 8x8 sprites from DATA strings with a colour key, their pixel and colour counts, then a four-frame parade in SCREEN 13 drawn with LINE BF blocks and one WAIT &H3DA, 8 per frame
DEFINT A-Z
CONST SPRITES = 3, MARCHERS = 5, FRAMES = 4
DIM spr$(SPRITES - 1, 7), nm$(SPRITES - 1), ink(1 TO 4)
ink(1) = 4: ink(2) = 14: ink(3) = 15: ink(4) = 1
FOR s = 0 TO SPRITES - 1
    READ nm$(s)
    px = 0: used$ = ""
    FOR r = 0 TO 7
        READ spr$(s, r)
        FOR c = 1 TO 8
            ch$ = MID$(spr$(s, r), c, 1)
            IF ch$ <> "." THEN
                px = px + 1
                IF INSTR(used$, ch$) = 0 THEN used$ = used$ + ch$
            END IF
        NEXT c
    NEXT r
    PRINT nm$(s) + ":" + STR$(px) + " pixels in" + STR$(LEN(used$)) + " colour(s)"
NEXT s
PRINT "Parade:" + STR$(MARCHERS) + " sprites," + STR$(FRAMES) + " frames"
SCREEN 13
FOR f = 0 TO FRAMES - 1
    FOR b = 0 TO 15
        LINE (0, b * 13)-(319, b * 13 + 12), 16 + b, BF
    NEXT b
    LINE (0, 170)-(319, 199), 2, BF
    FOR i = 0 TO MARCHERS - 1
        s = i MOD SPRITES
        x0 = 10 + i * 62 + f * 4
        y0 = 120 + (i MOD 2) * 16 - (f MOD 2) * 4
        FOR r = 0 TO 7
            FOR c = 1 TO 8
                k = INSTR("RYWB", MID$(spr$(s, r), c, 1))
                IF k > 0 THEN LINE (x0 + c * 3 - 3, y0 + r * 3)-(x0 + c * 3 - 1, y0 + r * 3 + 2), ink(k), BF
            NEXT c
        NEXT r
    NEXT i
    WAIT &H3DA, 8
NEXT f
LOCATE 2, 14: PRINT "SPRITE PARADE";
DATA "bug", "..Y..Y..", "...YY...", "..YYYY..", ".YRYYRY.", "YYYYYYYY", "Y.YYYY.Y", "Y.Y..Y.Y", "...YY..."
DATA "ghost", "..WWWW..", ".WWWWWW.", "WWBWWBWW", "WWBWWBWW", "WWWWWWWW", "WWWWWWWW", "WW.WW.WW", "W..WW..W"
DATA "heart", "........", ".RR..RR.", "RRRRRRRR", "RRRRRRRR", ".RRRRRR.", "..RRRR..", "...RR...", "........"
```

File: `internal/wasbas/testdata/conformance/qbc_sprite_parade.out`
```text
bug: 34 pixels in 2 colour(s)
ghost: 52 pixels in 2 colour(s)
heart: 32 pixels in 1 colour(s)
Parade: 5 sprites, 4 frames
```
How it is derived. These are the non-`.` cells of each row:
- **bug:** 2, 2, 4, 6, 8, 6, 4, 2, which is 34, in Y and R;
- **ghost:** 4, 6, 8, 8, 8, 8, 6, 4, which is 52, in W and B;
- **heart:** 0, 4, 8, 8, 6, 4, 2, 0, which is 32, in R only.

File: `internal/wasbas/testdata/conformance/qbc_artillery.bas`
```basic
'$DIALECT: QB
' qbc_artillery: three cannon shots from DATA with integer physics (velocity, gravity 1 per tick), their landing point, peak and miss distance, then a SCREEN 1 picture of the trajectories with CIRCLE craters and SOUND on each impact
DEFINT A-Z
CONST SHOTS = 3, GROUND = 150, X0 = 20, T1 = 160, T2 = 180
DIM px(1 TO SHOTS, 30), py(1 TO SHOTS, 30), ticks(1 TO SHOTS), hit(1 TO SHOTS)
hits = 0
FOR n = 1 TO SHOTS
    READ vx, vy
    PRINT "Shot" + STR$(n) + ": vx" + STR$(vx) + ", vy " + STR$(vy);
    x = X0: y = GROUND: t = 0: peak = y
    px(n, 0) = x: py(n, 0) = y
    DO
        x = x + vx: y = y + vy: vy = vy + 1: t = t + 1
        px(n, t) = x: py(n, t) = y
        IF y < peak THEN peak = y
    LOOP UNTIL y >= GROUND
    ticks(n) = t
    PRINT " lands at x" + STR$(x) + " after" + STR$(t) + " ticks, peak y" + STR$(peak);
    IF x < T1 THEN PRINT ", short by" + STR$(T1 - x)
    IF x > T2 THEN PRINT ", long by" + STR$(x - T2)
    IF x >= T1 AND x <= T2 THEN PRINT ", HIT": hit(n) = -1: hits = hits + 1
NEXT n
PRINT "Hits:" + STR$(hits) + " of" + STR$(SHOTS)
SCREEN 1
LINE (0, GROUND + 1)-(319, 199), 1, BF
LINE (T1, GROUND - 4)-(T2, GROUND), 2, BF
LINE (X0 - 6, GROUND - 6)-(X0 + 4, GROUND), 3, BF
FOR n = 1 TO SHOTS
    FOR t = 0 TO ticks(n)
        PSET (px(n, t), py(n, t)), 3
    NEXT t
    x = px(n, ticks(n))
    IF hit(n) THEN
        CIRCLE (x, GROUND), 10, 3
        SOUND 880, 4
    ELSE
        CIRCLE (x, GROUND), 5, 2
        SOUND 110, 2
    END IF
NEXT n
LOCATE 2, 2: PRINT "ARTILLERY";
DATA 4, -10, 7, -11, 6, -12
```

File: `internal/wasbas/testdata/conformance/qbc_artillery.out`
```text
Shot 1: vx 4, vy -10 lands at x 104 after 21 ticks, peak y 95, short by 56
Shot 2: vx 7, vy -11 lands at x 181 after 23 ticks, peak y 84, long by 1
Shot 3: vx 6, vy -12 lands at x 170 after 25 ticks, peak y 72, HIT
Hits: 1 of 3
```
How it is derived. After t ticks, y = 150 + t·v + t(t − 1)/2, so the shot lands at the first t ≥ 1 − 2v.
- **v = −10:** t = 21, y = 150 − 210 + 210 = 150, and x = 20 + 84 = 104. The peak is y(10) = y(11) = 95, and 160 − 104 = 56.
- **v = −11:** t = 23 and x = 181. The peak is y(11) = 84, and 181 − 180 = 1.
- **v = −12:** t = 25 and x = 170, which is inside 160..180. The peak is y(12) = 72.

File: `internal/wasbas/testdata/conformance/qbc_tile_floor.bas`
```basic
'$DIALECT: QB
' qbc_tile_floor: a perspective tile floor in SCREEN 2: integer row depths, 17 rays to a vanishing point, curve-stitching corners and a checker rug filled with PAINT
DEFINT A-Z
CONST HORIZON = 60, VX = 320
DIM rowY(7)
t$ = ""
FOR k = 1 TO 7
    rowY(k) = HORIZON + (140 * k * k) \ 64
    t$ = t$ + STR$(rowY(k))
NEXT k
PRINT "Floor rows:" + t$
n = 0
FOR k = 0 TO 16
    xb = -320 + k * 80
    IF xb >= 0 AND xb <= 639 THEN n = n + 1
NEXT k
PRINT "Rays reaching the bottom edge:" + STR$(n) + " of 17"
SCREEN 2
LINE (0, HORIZON)-(639, HORIZON), 1
FOR k = 1 TO 7
    LINE (0, rowY(k))-(639, rowY(k)), 1
NEXT k
FOR k = 0 TO 16
    LINE (VX, HORIZON)-(-320 + k * 80, 199), 1
NEXT k
FOR i = 0 TO 15
    LINE (i * 20, 0)-(0, (15 - i) * 3), 1
    LINE (639 - i * 20, 0)-(639, (15 - i) * 3), 1
NEXT i
PAINT (330, 126), 1
PAINT (305, 152), 1
PAINT (400, 152), 1
PAINT (340, 185), 1
LOCATE 2, 36: PRINT "TILE FLOOR";
```

File: `internal/wasbas/testdata/conformance/qbc_tile_floor.out`
```text
Floor rows: 62 68 79 95 114 138 167
Rays reaching the bottom edge: 8 of 17
```
How it is derived:
- **Rows.** 140·k² \ 64 for k = 1..7 gives 2, 8, 19, 35, 54, 78 and 107. Adding 60 gives the printed rows.
- **Rays.** The bottom ends are −320 + 80k. Only k = 4..11 (0..560) lie in 0..639, so 8 rays reach the bottom edge.
- **PAINT seeds.** Each seed lies at least 10 pixels inside its tile:
  - (330, 126) between ray 8 (x 320) and ray 9 (x 358 at that row), rows 114..138;
  - (305, 152), (400, 152) and (340, 185) in the tiles around it, which gives a diamond checker.
  - The rays are 8-connected, so the 4-connected fill cannot leak through them.

- [ ] **Step 7: Run the new cases and the lint**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(qb_demo_|qbc_)' -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts)' -count=1
```
Expected:
- **The first command prints `ok`.** It covers the 11 `qb_demo_*`, the 16 old `qbc_` and the 15 new `qbc_` cases at L0, L1, three L2 chaos seeds and L2-Release. No `.pix` exists yet, so pixels are not compared.
- **The second command FAILS with exactly one message:** `qbc_ cases with a .pix: 0, need >= 10`.
- **A failing case:** follow the failure policy above.

- [ ] **Step 8: Generate the ten `.pix` files**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qbc_' -update-pix -count=1 -v 2>&1 | grep -c 'wrote qbc_'
git status --porcelain --untracked-files=all -- internal/wasbas/testdata/conformance | grep '\.pix$'
```
Expected:
- **The first command prints `10`.**
- **The second lists exactly these ten untracked files:** `qbc_bar_chart.pix`, `qbc_line_graph.pix`, `qbc_clock_face.pix`, `qbc_house_draw.pix`, `qbc_maze_solver.pix`, `qbc_spirograph.pix`, `qbc_palette_cycle.pix`, `qbc_sprite_parade.pix`, `qbc_artillery.pix` and `qbc_tile_floor.pix`.
- **If a different set appears,** a program does not end on its graphics screen. Fix the program, delete the wrong `.pix` and generate again.

- [ ] **Step 9: Review every picture once with qbshot**

```bash
mkdir -p C:/disposable/wasbas/p4c/qbshots
for n in bar_chart line_graph clock_face house_draw maze_solver spirograph palette_cycle sprite_parade artillery tile_floor; do go run ./cmd/wasbas-dev qbshot internal/wasbas/testdata/conformance/qbc_$n.bas C:/disposable/wasbas/p4c/qbshots/qbc_$n.png || echo "FAIL $n"; cat internal/wasbas/testdata/conformance/qbc_$n.pix; done
```
Expected:
- 10 pairs of lines: `…qbc_<n>.png WxH hash H stop done`, then the `.pix` content, which equals H.
- No `FAIL` line.
- The sizes are:
  - 640x480 for bar_chart and spirograph;
  - 640x350 for line_graph;
  - 640x200 for tile_floor;
  - 320x200 for the others.

Open each PNG with the Read tool and check it against this list. The PNG is twice the QB size.
- **bar_chart:**
  - white axes on the left and at the bottom, and four dashed grey grid lines with the labels 100–400;
  - four groups of three bars (light blue, light green, light cyan) with white frames, the tallest being Gizmos in Q4;
  - Q1–Q4 under the groups, and a legend of three swatches with names at the top right.
- **line_graph:**
  - grey axes with six ticks and a dotted yellow line at y 184;
  - a light cyan polyline that rises to month 7 and falls again;
  - a blue circle at the first point, a light red circle at the peak, and the title at the top left.
- **clock_face:**
  - two grey rings and 60 ticks, 12 of them long and white;
  - the hour hand toward 10, the minute hand toward 2, and a red second hand straight down with a short tail;
  - a yellow hub, the numerals 12, 3, 6 and 9, and "10:10:30" at the bottom.
- **house_draw:**
  - a green ground line, and a white house outline filled red, with a brown door, two yellow windows and a light red roof;
  - a yellow sun with eight rays, a tree with a brown trunk and a green crown, a light red flag on a pole, and "HOME".
- **maze_solver:**
  - a centred 9×7 grid of 16-pixel cells with dark grey walls, and open cells in hues that change with distance;
  - white squares on the 14 path cells, a yellow circle at S and a light red circle at E;
  - the title and "Steps: 14".
- **spirograph:**
  - three rosettes: blue with 8 lobes on the left, a smaller green one with 8 lobes in the middle, and red with 18 lobes on the right;
  - "Spirograph" at the bottom.
- **palette_cycle:**
  - concentric ellipse rings out to 96×80 in the 24 hues, rotated by six entries, with some black gaps between rings;
  - "PALETTE CYCLE" at the bottom.
- **sprite_parade:**
  - 16 grey bands from dark at the top to light, and green ground from y 170;
  - five 24×24 sprites in a row (bug, ghost, heart, bug, ghost) at their frame-3 positions;
  - "SPRITE PARADE" at the top.
- **artillery:**
  - cyan ground from y 151, a magenta target block at 160–180 and a white cannon at the left;
  - three dotted white arcs of different heights, small magenta craters at x 104 and 181, and a larger white circle at 170;
  - "ARTILLERY".
- **tile_floor:**
  - a horizon at y 60, seven floor lines spreading toward the bottom, 17 rays fanning from (320, 60), and curve-stitched envelopes in both top corners;
  - four filled tiles in a diamond checker below the centre, and "TILE FLOOR".

**On a mismatch,** delete that `.pix`, fix the program and run Step 8 again. If the fault is in F's drawing code, stop and report.

- [ ] **Step 10: Run the tests and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(qb_demo_|qbc_)' -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts|TestCorpusCoverage)' -count=1
gofmt -l internal/wasbas/conformance
```
Expected:
- Two `ok` lines.
- The ten `.pix` hashes match at every Go level.
- `gofmt` prints nothing.

- [ ] **Step 11: Close the batch part of L1**

```bash
go test ./internal/wasbas/conformance -count=1
npm run test:wasbas
```
Expected:
- **`ok`.**
- **`npm` prints `wasbas: 431 cases, 2635 runs, 19 demos OK`.**
  - Each wasm build matches the Go `interp.pix` and the `.pix` file of the ten `qbc_` graphics cases.
- **A `pix: interp …, wasm …` failure** means Go and JS draw a frame differently. Stop and report the case, the profile and both hashes.
  - For `qbc_clock_face` or `qbc_spirograph`, also mention the table risk of CR-F19.

- [ ] **Step 12: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- The report must not say `partial: true` or `truncated: true`. If it does, run it again.
- **Changed symbol:** `TestCorpusCounts` in `conformance/coverage_test.go`.
- **The 62 new testdata files** appear at most as file-level changes.
- **Changes outside these paths** belong to other sessions. Leave them alone.

- [ ] **Step 13: Commit**

```bash
d=internal/wasbas/testdata/conformance
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): QB corpus to 31 qbc_ programs, demo idiom programs and the P4c corpus minimums" -- internal/wasbas/conformance/coverage_test.go \
  $d/qb_demo_frame_clock.bas $d/qb_demo_frame_clock.out $d/qb_demo_int_tables.bas $d/qb_demo_int_tables.out \
  $d/qb_demo_palette_build.bas $d/qb_demo_palette_build.out $d/qb_demo_line_spans.bas $d/qb_demo_line_spans.out \
  $d/qb_demo_play_mb_frames.bas $d/qb_demo_play_mb_frames.out $d/qb_demo_hud_text.bas $d/qb_demo_hud_text.out \
  $d/qb_demo_lcg.bas $d/qb_demo_lcg.out $d/qb_demo_fixed_point.bas $d/qb_demo_fixed_point.out \
  $d/qb_demo_depth_sort.bas $d/qb_demo_depth_sort.out $d/qb_demo_height_buffers.bas $d/qb_demo_height_buffers.out \
  $d/qb_demo_keys.bas $d/qb_demo_keys.out \
  $d/qbc_bar_chart.bas $d/qbc_bar_chart.out $d/qbc_bar_chart.pix $d/qbc_line_graph.bas $d/qbc_line_graph.out $d/qbc_line_graph.pix \
  $d/qbc_clock_face.bas $d/qbc_clock_face.out $d/qbc_clock_face.pix $d/qbc_house_draw.bas $d/qbc_house_draw.out $d/qbc_house_draw.pix \
  $d/qbc_maze_solver.bas $d/qbc_maze_solver.out $d/qbc_maze_solver.pix $d/qbc_spirograph.bas $d/qbc_spirograph.out $d/qbc_spirograph.pix \
  $d/qbc_palette_cycle.bas $d/qbc_palette_cycle.out $d/qbc_palette_cycle.pix $d/qbc_sprite_parade.bas $d/qbc_sprite_parade.out $d/qbc_sprite_parade.pix \
  $d/qbc_artillery.bas $d/qbc_artillery.out $d/qbc_artillery.pix $d/qbc_tile_floor.bas $d/qbc_tile_floor.out $d/qbc_tile_floor.pix \
  $d/qbc_phone_book.bas $d/qbc_phone_book.out $d/qbc_stock_ledger.bas $d/qbc_stock_ledger.out $d/qbc_mail_merge.bas $d/qbc_mail_merge.out \
  $d/qbc_music_box.bas $d/qbc_music_box.out $d/qbc_morse_code.bas $d/qbc_morse_code.out
```
Expected: one commit on main with exactly 63 paths: `coverage_test.go`, 26 `.bas`, 26 `.out` and 10 `.pix`.

---

### Task L2a: Four QB gallery demos: Starlight, Neon Plasma, Inferno and Tunnel Run

Batch 12, after L1.

**Depends on:**
- **F:**
  - SCREEN 13, PSET, LINE … BF, DRAW with `P`, PALETTE and POINT;
  - the text of the graphics modes (F3b, CR-F20);
  - `WAIT &H3DA, 8` (CR-F18);
  - `qbshot --frames` (CR-F21).
- **H1:** PLAY in MB mode.
- **L1:** nothing in code. The demos reuse the idioms that L1's `qb_demo_*` programs pin.

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go`
- Create, in each of `internal/wasbas/examples/qb-starlight/`, `qb-plasma/`, `qb-inferno/` and `qb-tunnel/`: `main.bas`, `meta.json` and `expect.json`
- Create (generated): `expect.out` (empty) and `expect.log` in the same four folders
- Outside the repo, not committed: `C:/disposable/wasbas/p4c/frame-time.mjs`, a script that measures frame times

**Minimal tests (P4b-1 §12, CR-L3).**
- **No new test.** These existing checks cover the four folders:
  - `TestDemoMeta` and `TestExamplesAPI` check the meta and the files;
  - `TestDemos` runs L1 and L2-chaos against the goldens and builds all three profiles.
- **The Node demo stage** runs each demo in the three wasm builds against the same goldens, which adds 12 runs.
- **Every `expect.json` is `frames: 1`, with no `keys`.**
  - Two frames are computed, because the run stops at the second WAIT.
  - The two `wb_gfx.qb_present` entries in `expect.log` carry different pixel hashes, so the goldens show the effect moving.
- **Cost.** The four demos add about 100 M interpreter steps at L1 plus L2, which is about 2 s of CPU. The subtests run in parallel, so the examples package grows by about 1 s of wall time. L2b adds about the same, which keeps both tasks well under the 10 s limit.

**Tests this task breaks, and how it fixes them:**
- `TestDemoMeta` and `TestExamplesAPI` fail from Step 2 on: 23 ids are shipped but only 19 folders exist.
- They pass again once Step 8 has written the goldens.

**The demo contract (CR-L1).** It applies to the eight QB demos of L2a and L2b.
- **File layout.** Line 1 is `'$DIALECT: QB` and line 2 is the header comment (CR-L2). The file has at most 300 lines.
- **Frames.** The demo runs in `SCREEN 13`. Each frame redraws all 64,000 pixels and shows them with exactly one `WAIT &H3DA, 8`.
- **Keys.** INKEY$ is read once per frame.
  - `+` (or `=`) and `-` (or `_`) move the knob.
  - Space pauses the animation, and `H` toggles the HUD.
  - Esc ends the loop. The demo then switches to `SCREEN 0` and prints one goodbye line.
- **HUD.**
  - `DrawHud` prints `###.# fps ##.## Mpx/s` in row 1 and the knob with the keys in row 2. The text is colour 255, always white, on black.
  - `Measure` runs after each WAIT, so a window counts frames that were shown.
  - Every 500 ms or more of TIMER, it turns the counts into rates. When TIMER passes midnight, it starts a new window.
  - In the headless runs, TIMER is the virtual clock, so the HUD reads `60.0 fps` and `3.84 Mpx/s` from frame 30 on. In the browser it measures real time.
- **No RND and no RANDOMIZE.** A demo that needs noise uses the ZX81 generator of `qb_demo_lcg`.
- **Integer maths.**
  - Every demo uses `DEFINT A-Z`.
  - Every product that can pass 32767 is a Long (`&`).
  - Every value is non-negative before `AND 255`.
  - Tables are rounded once, with CINT.
- **No statement's first argument starts with `(`.** This avoids the WB1010 parser gap found in the L1 dry run. PSET, PRESET, LINE, CIRCLE and PAINT are safe, because their own parsers expect the point.
- **Colours.** Colour 0 stays black, because it is the HUD background, and colour 255 stays white.

**Budget per demo.**
- The figures were measured in the P4c dry run (Go L1 log and `frame-time.mjs`), at the default knob.
- The L1 figures assume about 90–120 steps per PSET pixel. The dry run measured 94 ms per full-screen PSET frame at L0 and 2.5 ms in Node wasm.
- "Logged" is the `L1: … steps` line of `TestDemos`: 2 frames plus the setup.

| Demo | Work per frame | L1 steps per frame | Logged L1 steps | Planned `max_steps` | Node wasm per frame | Knob `+`/`-` (default) |
|---|---|---|---|---|---|---|
| `qb-starlight` | 64 PALETTE calls, 2,560 BF boxes, 160 star streaks, one DRAW with 2 PAINT fills, 6 BF flames, about 75 glyphs | ~1.3 M | 2,720,390 | 5,000,000 | 1.50 ms | stars 80–320 (160) |
| `qb-plasma` | 254 PALETTE calls, 2,078 table entries, 64,000 PSET with 5 table reads each | ~10.7 M | 21,556,367 | 33,000,000 | 2.30 ms | layers 2–5 (5) |
| `qb-inferno` | 64,000 cells, each with 4 reads, 1 write and 1 PSET; ~2,400 word cells; 720 table entries | ~16 M | 32,301,580 | 49,000,000 | 2.51 ms | flame rows 50–200 (200) |
| `qb-tunnel` | 16,000 quarter points, each with 3 table reads, 4 texel reads and 4 PSET; setup: 16,000 ATN and SQR | ~10 M | 20,313,437 | 31,000,000 | 1.82 ms | pixel size 4, 2, 1 (1) |

- **The ≥ 50 fps target** means at most 20 ms per browser frame, including the present.
- **Step 11** measures Node wasm. Each demo must stay at or below 8 ms per frame, which leaves room for the canvas upload.
- **The knob** in the table is what a user turns down when a machine misses 50 fps. If a default misses the target in Step 11, lower that demo's `detail = …` default by one and report it.
- **`max_steps` (CR-L3).** Each `expect.json` holds 1.5 × the logged steps of the dry run, rounded up to a million. Step 9 checks it against the real log.

**Failure policy:**
- **Compile error, or a runtime error such as error 6 from an Integer product.** Fix the smallest thing in that demo, and report the line and the fix.
- **A demo that logs more than 40,000,000 L1 steps.** Stop and report. The frame-time estimates are off as well.
- **A pixel or command-log difference between Go and the Node stage.** Stop and report the demo, the profile and the first difference.

- [ ] **Step 1: Run impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "readInput" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runDetail" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestDemoMeta" --direction upstream --repo .
git grep -n -e "stepBudget" -e "wantDemos" -e "pendingDemos" -e "galleryIDs" -- internal/wasbas
ls internal/wasbas/examples
```
Expected:
- **Callers.** `readInput` is called by `checkDemo`, and `runDetail` by `writeGoldens` and `checkRun`. All of them are in `examples_test.go`, so the risk is LOW.
  - If the graph resolves a symbol of the same name elsewhere, use the one in `examples_test.go`.
  - `TestDemoMeta` is a test, so LOW or `UNKNOWN` is expected.
- **`git grep`** shows only `examples_test.go`.
- **`ls`** shows the 19 demo folders and the Go files, and no `qb-*` folder.
- **HIGH or CRITICAL:** stop and report.

- [ ] **Step 2: Point the gallery at 27 demos (test first)**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
// galleryIDs is the order of the demo gallery (Part 0 section 9.1).
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake", "catcher", "breaker", "cave", "swarm", "raytracer", "zxspectrum", "voxelflight", "glowdigger", "stargarden"}

// wantDemos is the size of the gallery (Part 0 section 9.3; P4a Part 0
// section 11.2 adds Star Garden as demo 19).
const wantDemos = 19

// pendingDemos are gallery demos whose folders a later task of the P3 Part E
// plan adds; the gallery checks skip them. E3 leaves this map empty.
var pendingDemos = map[string]bool{}
```
New:
```go
// galleryIDs is the order of the demo gallery (Part 0 section 9.1; P4c CR-L1
// appends the eight QB demos).
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake", "catcher", "breaker", "cave", "swarm", "raytracer", "zxspectrum", "voxelflight", "glowdigger", "stargarden", "qb-starlight", "qb-plasma", "qb-inferno", "qb-tunnel", "qb-metaballs", "qb-ripples", "qb-julia", "qb-vector"}

// wantDemos is the size of the gallery (Part 0 section 9.3; P4a Part 0
// section 11.2 adds Star Garden as demo 19; P4c CR-L1 adds the QB demos 20-27).
const wantDemos = 27

// pendingDemos are gallery demos whose folders a later task adds; the gallery
// checks skip them. P4c L2a lists the four demos of L2b, and L2b empties the map.
var pendingDemos = map[string]bool{"qb-metaballs": true, "qb-ripples": true, "qb-julia": true, "qb-vector": true}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
// stepBudget is the L1 step limit of every demo (Part 0 section 9.2).
const stepBudget = 30_000_000
```
New:
```go
// stepBudget is the L1 step limit of a demo without max_steps (Part 0
// section 9.2).
const stepBudget = 30_000_000

// maxDemoSteps caps max_steps in expect.json. A full-screen QB demo costs
// millions of steps per frame (P4c CR-L3); its expect.json sets max_steps to
// 1.5 times its logged L1 steps, rounded up to a million.
const maxDemoSteps = 120_000_000
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	case r.Stop == interp.StopStepLimit:
		return fmt.Sprintf(" (after %d steps; Part 0 section 9.2 allows %d at L1)", r.Steps, stepBudget)
```
New:
```go
	case r.Stop == interp.StopStepLimit:
		return fmt.Sprintf(" (stopped at the step limit after %d steps; the default limit is %d at L1, and expect.json may set max_steps up to %d, P4c CR-L3)", r.Steps, stepBudget, maxDemoSteps)
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	if in.MaxSteps < 0 || in.MaxSteps > stepBudget {
		t.Fatalf("%s/expect.json: max_steps %d is outside 0..%d", id, in.MaxSteps, stepBudget)
	}
```
New:
```go
	if in.MaxSteps < 0 || in.MaxSteps > maxDemoSteps {
		t.Fatalf("%s/expect.json: max_steps %d is outside 0..%d", id, in.MaxSteps, maxDemoSteps)
	}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
			if !strings.HasPrefix(src, "' ") {
				t.Errorf("%s/%s does not start with its header comment", id, f.Name())
			}
```
New:
```go
			// A QB demo starts with its dialect line (P4c CR-L2).
			if !strings.HasPrefix(src, "' ") && !strings.HasPrefix(src, "'$DIALECT: QB\n' ") {
				t.Errorf("%s/%s does not start with its header comment", id, f.Name())
			}
```

- [ ] **Step 3: Run the gallery checks and see them fail**

```bash
go test ./internal/wasbas/examples -run '(?i)(TestDemoMeta|TestExamplesAPI)' -count=1
```
Expected: FAIL.
- **`TestDemoMeta`** reports `IDs() = [mandelbrot … stargarden], want [mandelbrot … stargarden qb-starlight qb-plasma qb-inferno qb-tunnel]`.
- **`TestExamplesAPI`** reports `IDs() = [...], want 23 demos`.

- [ ] **Step 4: Write qb-starlight**

How it works:
- **Sky.** Colours 64–127 form the sky. Each frame, 64 PALETTE calls set each colour to a dark blue base plus a Gauss-shaped aurora band. Three drifting sines tint the band.
- **Curtain.** 40 strips of 8 columns each draw the 64-band gradient as LINE BF boxes. Two sines shift each strip up or down, which makes the curtain wave.
- **Stars.** Up to 320 stars are projected as `x * 96 / z`. Each one is a streak back to depth `z + 4 * speed + 4`, in greys 16–31.
- **Ship.** One DRAW string draws the ship at scale 8, with hull and cockpit outlines and two `P` fills, and no TA (CR-F20). The flames are three nested BF boxes under each exhaust.
- **Score line.** `PRINT USING` shows the warp and the distance in row 25, ending with `;`.
- **Music.** Two 4-second `PLAY "MB …"` phrases alternate, and about one second of melody is always queued.

File: `internal/wasbas/examples/qb-starlight/main.bas`
```basic
'$DIALECT: QB
' qb-starlight: warp through a 3D starfield under a waving aurora (P4c L2a).
' Each frame recolours the sky with 64 PALETTE calls, redraws it as 2560
' LINE ... BF boxes, draws up to 320 star streaks, a DRAW ship with PAINT
' fills, its engine flames and a PRINT USING line, and keeps a PLAY MB melody
' queued. Keys: + and - set the star count, Space pauses, H toggles the HUD,
' Esc quits.
DEFINT A-Z
DECLARE SUB NewStar (i)
DECLARE SUB NextSeed ()
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED px(319), py(319), pz(319)
DIM SHARED seed AS LONG
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM s(255), rs(64), band(63), bb(63), mel$(1)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' The sky: 64 bands of about 3 rows (rs), an aurora weight per band that
' peaks at band 26 (band) and a dark blue base, lighter at the horizon (bb)
FOR i = 0 TO 63
    rs(i) = i * 200 \ 64
    d! = (i - 26) / 7
    band(i) = CINT(63 * EXP(-d! * d!))
    bb(i) = 3 + i \ 6
NEXT i
rs(0) = -40: rs(64) = 240

' 320 stars at random places and depths, from the demo's own generator
seed = 7
FOR i = 0 TO 319
    NewStar i
    NextSeed
    pz(i) = 8 + (seed AND 1015)
NEXT i

' Two phrases of 16 eighths at T120: 250 ms a note, 4 s a phrase
mel$(0) = "MB T120 L8 MN O3 A O4 C E A O3 G B O4 D G O3 F A O4 C F O3 E G# B O4 E"
mel$(1) = "MB T120 L8 MN O3 D F A O4 D O3 C E G O4 C O2 B O3 D G B O2 A O3 C# E A"
' The ship from its nose, two pixels a unit: hull outline, hull fill, cockpit
' outline and cockpit fill (no TA, so every move is exact)
ship$ = "S8 C15 F6 D6 F4 D3 L4 H2 L8 G2 L4 U3 E4 U6 E6 BD10 P9,15 BU4 C11 F2 G2 H2 E2 BD2 P11,11"

SCREEN 13
PALETTE 255, &H3F3F3F
detail = 2: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    mv = 0
    IF NOT paused THEN
        tick = (tick + 1) AND 1023
        speed = 7 + s((tick * 2) AND 255) \ 32
        mv = speed
        dist& = dist& + speed
    END IF

    ' The aurora: sky colours 64-127 are the base plus the band weight times
    ' a tint made of three drifting sines
    ph = (tick * 3) AND 255
    tr = 24 + s(ph) \ 8
    tg = 40 + s((ph + 85) AND 255) \ 6
    tb = 36 + s((ph + 170) AND 255) \ 8
    FOR i = 0 TO 63
        r = band(i) * tr \ 64
        g = band(i) * tg \ 64
        b = bb(i) + band(i) * tb \ 64
        IF b > 63 THEN b = 63
        PALETTE 64 + i, 65536 * b + 256& * g + r
    NEXT i
    ' 40 strips of 8 columns, each the band gradient moved by two sine waves
    FOR k = 0 TO 39
        drop = s((k * 6 + tick * 2) AND 255) \ 6 + s((k * 13 + 1024 - tick) AND 255) \ 12
        x0 = k * 8
        FOR i = 0 TO 63
            LINE (x0, rs(i) + drop)-(x0 + 7, rs(i + 1) - 1 + drop), 64 + i, BF
        NEXT i
    NEXT k

    ' Stars: x * 96 / z from the centre and a streak back to the depth
    ' z + 4 * speed + 4, grey 31 near to 16 far; a star that leaves the screen
    ' starts again far away
    FOR i = 0 TO 80 * detail - 1
        pz(i) = pz(i) - mv
        IF pz(i) < 8 THEN NewStar i
        x1 = 160 + (px(i) * 96&) \ pz(i)
        y1 = 100 + (py(i) * 96&) \ pz(i)
        IF x1 < 0 OR x1 > 319 OR y1 < 0 OR y1 > 199 THEN
            NewStar i
        ELSE
            zz = pz(i) + 4 * mv + 4
            LINE (160 + (px(i) * 96&) \ zz, 100 + (py(i) * 96&) \ zz)-(x1, y1), 31 - pz(i) \ 64
        END IF
    NEXT i

    ' The ship banks on two sines; its flames flicker with the generator
    cx = 160 + s((tick * 3) AND 255) \ 3
    cy = 128 + s((tick * 5 + 64) AND 255) \ 10
    DRAW "BM" + LTRIM$(STR$(cx)) + "," + LTRIM$(STR$(cy)) + ship$
    NextSeed
    fl = seed AND 7
    FOR side = -1 TO 1 STEP 2
        ex = cx + side * 16
        LINE (ex - 3, cy + 39)-(ex + 3, cy + 42 + fl), 40, BF
        LINE (ex - 2, cy + 39)-(ex + 2, cy + 41 + fl \ 2), 42, BF
        LINE (ex - 1, cy + 39)-(ex + 1, cy + 40 + fl \ 4), 44, BF
    NEXT side

    COLOR 255
    LOCATE 25, 8
    PRINT USING "WARP ##   DIST ######## LY"; speed; dist&;
    IF hud THEN DrawHud "stars", 80 * detail

    ' Keep about a second of melody queued; PLAY MB never holds the frame
    tn# = TIMER
    IF due# < tn# OR due# - tn# > 30 THEN due# = tn#
    IF due# - tn# < 1 THEN
        PLAY mel$(part)
        due# = due# + 4
        part = 1 - part
    END IF
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Starlight: you travelled" + STR$(dist&) + " light years."

' NewStar puts star i far away at a random place
SUB NewStar (i)
    NextSeed
    px(i) = (seed AND 2047) - 1024
    NextSeed
    py(i) = (seed AND 1023) - 512
    NextSeed
    pz(i) = 1023 - (seed AND 255)
END SUB

' NextSeed steps the ZX81 generator (period 65536); the demos use no RND
SUB NextSeed
    seed = (75 * seed + 74) MOD 65537
END SUB

' HandleKey applies one key: + or = and - or _ move the knob within 1-4
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 4 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ##.## Mpx/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (pixels); once 500 ms of TIMER
' have passed it turns the counts into frames and millions per second. A
' negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB
```

Checks on the arithmetic:
- **Star coordinates.**
  - `|px| ≤ 1024`, so `px * 96& \ pz` is at most 12,288 because `pz` is at least 8. `x1` and `y1` therefore fit an Integer.
  - The streak depth `zz` is at most 1023 + 44.
- **Index expressions.** `k * 13 + 1024 - tick` stays positive because `tick ≤ 1023`. `tick * 5 + 64` is at most 5,179.
- **Ship bounds.** The ship spans `cx ± 20` and `cy … cy + 38`, which is x 98–222 and y 116–178. The flames end by y 189. So the outline is never clipped, and PAINT cannot leak.
- **Flame placement.** The exhausts are the rear segments at x ±12…±20 (scale 8), so the flames are centred at `cx ± 16`.
- **Colours.** The flames use default colours 40 (red), 42 (orange) and 44 (yellow) from the hue table (CR-F19). The ship uses 15, 9 and 11. Stars use greys 16–31, which never equal the PAINT border colour 15.

File: `internal/wasbas/examples/qb-starlight/meta.json`
```json
{
  "id": "qb-starlight",
  "order": 20,
  "tags": ["qbasic", "graphics", "music", "demoscene"],
  "title": {
    "en": "Starlight",
    "de": "Sternenlicht"
  },
  "description": {
    "en": "A QBasic SCREEN 13 demo: warp through a 3D starfield under a waving aurora. Every frame recolours the sky with PALETTE and redraws it from 2,560 LINE boxes; a ship drawn with DRAW and filled with PAINT banks across the stars, PLAY MB keeps a melody going and PRINT USING shows warp and distance. Keys: + and - change the star count, Space pauses, H hides the HUD, Esc quits.",
    "de": "Eine QBasic-Demo in SCREEN 13: Warpflug durch ein 3D-Sternenfeld unter wehenden Polarlichtern. Jedes Bild färbt den Himmel mit PALETTE um und zeichnet ihn aus 2.560 LINE-Rechtecken neu; ein mit DRAW gezeichnetes und mit PAINT gefülltes Schiff legt sich in die Kurven, PLAY MB spielt eine Melodie im Hintergrund und PRINT USING zeigt Warp und Strecke. Tasten: + und - ändern die Zahl der Sterne, Leertaste pausiert, H blendet das HUD aus, Esc beendet."
  }
}
```

File: `internal/wasbas/examples/qb-starlight/expect.json`
```json
{"frames": 1, "max_steps": 5000000}
```

- [ ] **Step 5: Write qb-plasma**

How it works:
- **Tables per frame.** Five tables are rebuilt each frame from the sine table:
  - columns, 320 entries;
  - rows, 200 entries, plus 640;
  - the two diagonals `x + y` and `x - y + 199`, 519 entries each;
  - squared distances from a wandering centre, 320 + 200 entries.
- **The pixel.** Each pixel is the colour `pm(sum)` of 2 to 5 table entries. The `pm` table maps a sum plus 640 onto colours 1–254, with one turn of the colour wheel per 512.
- **Palette.** Each frame, 254 PALETTE calls turn the wheel and let its three colour sines drift apart, so the colours morph.
- **Knob.** The layer count picks one of four inner loops, so a lower count really costs less.

File: `internal/wasbas/examples/qb-plasma/main.bas`
```basic
'$DIALECT: QB
' qb-plasma: a neon plasma recomputed for all 64000 pixels every frame (P4c
' L2a). Up to five sine layers (columns, rows, rings around a wandering
' centre and two diagonals) come from small tables rebuilt each frame, and
' 254 PALETTE calls a frame turn and morph the colour wheel. Keys: + and -
' set the layer count (2-5), Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM s(255), vx(319), vy(199), dp(518), dm(518), qx(319), qy(199), pm(1280)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' pm maps a layer sum plus 640 (5 to 1275) to the colours 1-254, one turn of
' the colour wheel per 512; colour 0 stays black and 255 white for the HUD
FOR i = 0 TO 1280
    pm(i) = 1 + ((i \ 2) AND 255) * 127 \ 128
NEXT i

SCREEN 13
PALETTE 255, &H3F3F3F
detail = 5: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN tick = (tick + 1) AND 1023

    ' The colour wheel: entry i shows wheel position i + cyc, and the phases
    ' of its three colour sines drift apart at different speeds
    cyc = (tick * 2) AND 255
    pr = tick AND 255
    pg = (tick * 3 \ 2) AND 255
    pb = (1024 - tick) AND 255
    FOR i = 1 TO 254
        j = i + cyc
        r = 32 + s((j + pr) AND 255) \ 4
        g = 32 + s((j * 2 + pg) AND 255) \ 4
        b = 32 + s((j + pb + 85) AND 255) \ 4
        PALETTE i, 65536 * b + 256& * g + r
    NEXT i

    ' The layer tables of this frame
    t1 = tick * 2: t2 = tick * 3: t4 = 1024 - tick
    FOR x = 0 TO 319
        vx(x) = s((x * 2 + t1) AND 255)
    NEXT x
    FOR y = 0 TO 199
        vy(y) = s((y * 3 + t2) AND 255) + 640
    NEXT y
    FOR i = 0 TO 518
        dp(i) = s((i + tick) AND 255)
        dm(i) = s((i * 3 \ 2 + t4) AND 255)
    NEXT i
    ' Rings: squared distances from a wandering centre, wrapped to 0-255
    cx = 160 + s(tick AND 255) \ 2
    cy = 100 + s((tick * 2 + 64) AND 255) \ 3
    FOR x = 0 TO 319
        qx(x) = (CLNG(x - cx) * (x - cx) \ 96) AND 255
    NEXT x
    FOR y = 0 TO 199
        qy(y) = (CLNG(y - cy) * (y - cy) \ 64 + t2) AND 255
    NEXT y

    ' 64000 pixels: a sum of table entries each, then the colour map
    FOR y = 0 TO 199
        rb = vy(y): q = qy(y): dd = 199 - y
        SELECT CASE detail
            CASE 2
                FOR x = 0 TO 319
                    PSET (x, y), pm(vx(x) + rb)
                NEXT x
            CASE 3
                FOR x = 0 TO 319
                    PSET (x, y), pm(vx(x) + rb + s((qx(x) + q) AND 255))
                NEXT x
            CASE 4
                FOR x = 0 TO 319
                    PSET (x, y), pm(vx(x) + rb + s((qx(x) + q) AND 255) + dp(x + y))
                NEXT x
            CASE ELSE
                FOR x = 0 TO 319
                    PSET (x, y), pm(vx(x) + rb + s((qx(x) + q) AND 255) + dp(x + y) + dm(x + dd))
                NEXT x
        END SELECT
    NEXT y
    IF hud THEN DrawHud "layers", detail
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Neon Plasma: the colours fade."

' HandleKey applies one key: + or = and - or _ move the knob within 2-5
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 5 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 2 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ##.## Mpx/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (pixels); once 500 ms of TIMER
' have passed it turns the counts into frames and millions per second. A
' negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB
```

Checks on the arithmetic:
- **`pm`.** `255 * 127` is 32,385, which still fits an Integer. Its entries are 1 for k = 0 and 254 for k = 255.
- **The sum** lies in 640 ± 5·127, which is 5 to 1275. Both diagonal indexes lie in 0–518.
- **The rings.** `|x - cx| ≤ 222` and `|y - cy| ≤ 142`, so the squares are Long products. `qy` adds `t2 ≤ 3069` before `AND 255`.
- **Palette parts.** Each part is `32 ± 31`, so 1–63.

File: `internal/wasbas/examples/qb-plasma/meta.json`
```json
{
  "id": "qb-plasma",
  "order": 21,
  "tags": ["qbasic", "graphics", "performance", "demoscene"],
  "title": {
    "en": "Neon Plasma",
    "de": "Neon-Plasma"
  },
  "description": {
    "en": "A QBasic SCREEN 13 demo: up to five sine layers, among them rings around a wandering centre, are summed for all 64,000 pixels every frame from small tables, while PALETTE turns and morphs a wheel of 254 colours. The HUD shows frames and megapixels per second. Keys: + and - change the layer count, Space pauses, H hides the HUD, Esc quits.",
    "de": "Eine QBasic-Demo in SCREEN 13: Bis zu fünf Sinusschichten, darunter Ringe um ein wanderndes Zentrum, werden jedes Bild für alle 64.000 Pixel aus kleinen Tabellen addiert, während PALETTE ein Farbrad mit 254 Farben dreht und verwandelt. Das HUD zeigt Bilder und Megapixel pro Sekunde. Tasten: + und - ändern die Zahl der Schichten, Leertaste pausiert, H blendet das HUD aus, Esc beendet."
  }
}
```

File: `internal/wasbas/examples/qb-plasma/expect.json`
```json
{"frames": 1, "max_steps": 33000000}
```

- [ ] **Step 6: Write qb-inferno**

How it works:
- **Heat buffer.** `f(323, 200)` holds the heat of each cell. Screen pixel (x, y) is cell (x + 2, y). Row 200 is a hidden fuel row of hot and cool blocks, four cells wide.
- **The update.** Rows run from the knob's top row down to 199. Each cell becomes `(left + 2 * mid + right) \ 4` of the row below, minus a noise value.
  - The reads move by a wind table of −1, 0 or 1 per row.
  - Going top-down, each row reads the row below before that row is updated, so one buffer is enough (`qb_demo_height_buffers`).
- **Colours.**
  - Heat maps through `pv` to the fire ramp in colours 0–239.
  - A cold cell shows smoke in colours 240–253, from a column table and a row table.
  - Rows above the knob's top show smoke in 8-pixel spans.
- **The word.** INFERNO is printed once in colour 255, read back with POINT, scaled 4 × 4 into about 2,400 cells and cleared with CLS. Each frame those cells flicker between 150 and 255, so flames rise from the letters.
- **Knob.** The flame height sets both the simulated rows (50 per step) and the cooling (2 more per step down), so lower settings cost less.
- **Pause.** While paused, the buffer is drawn but not updated.

File: `internal/wasbas/examples/qb-inferno/main.bas`
```basic
'$DIALECT: QB
' qb-inferno: a fire recomputed cell by cell over the whole screen every
' frame (P4c L2a). Each cell averages three cells of the row below, bent by
' a wind table and cooled by a noise table; the word INFERNO is printed
' once, read back with POINT and burns as a heat source. Keys: + and - set
' the flame height, Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB NextSeed ()
DECLARE SUB MakeNoise ()
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED cn(1023)
DIM SHARED seed AS LONG
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
' f is the heat of each cell, 0-255. Screen pixel (x, y) is cell (x + 2, y);
' columns 0, 1, 322 and 323 stay cold, and row 200 is the hidden fuel row.
DIM s(255), f(323, 200), pv(255), wd(199), sm(323), sy(199), mkx(7167), mky(7167)

' A 256-step sine table, rounded once, and heat 0-255 to colours 0-239
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
    pv(i) = i * 15 \ 16
NEXT i

SCREEN 13
' Colours 0-239 run black, red, orange, yellow and pale yellow; 240-254 are
' smoke and 255 is the white of the HUD
FOR i = 0 TO 239
    h = i * 16 \ 15
    r = h \ 2: IF r > 63 THEN r = 63
    g = (h - 64) \ 2: IF g < 0 THEN g = 0
    IF g > 63 THEN g = 63
    b = (h - 160) \ 2: IF b < 0 THEN b = 0
    PALETTE i, 65536 * b + 256& * g + r
NEXT i
FOR i = 0 TO 14
    PALETTE 240 + i, 65536 * (5 + i \ 2) + 256& * (2 + i \ 3) + 4 + i \ 2
NEXT i
PALETTE 255, &H3F3F3F

' The word: print it once in the first text row, read its glyph pixels back
' with POINT and keep each one as a 4 x 4 block of heat cells
COLOR 255
LOCATE 1, 1
PRINT "INFERNO";
n = 0
FOR gy = 0 TO 7
    FOR gx = 0 TO 55
        IF POINT(gx, gy) = 255 THEN
            FOR ky = 0 TO 3
                FOR kx = 0 TO 3
                    mkx(n) = 50 + gx * 4 + kx
                    mky(n) = 116 + gy * 4 + ky
                    n = n + 1
                NEXT kx
            NEXT ky
        END IF
    NEXT gx
NEXT gy
CLS

detail = 4: hud = -1: seed = 1
MakeNoise
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN
        od = detail
        HandleKey k$
        IF detail <> od THEN MakeNoise
    END IF
    top = 200 - 50 * detail
    IF NOT paused THEN
        tick = (tick + 1) AND 1023
        ' Fuel: blocks of four cells in the hidden row, hot or cool; a block
        ' flips on one frame in 16, so hot spots last and rise as tongues. The
        ' word's cells flicker between 150 and 255
        FOR x = 2 TO 318 STEP 4
            NextSeed
            IF (seed AND 15) = 0 OR tick = 1 THEN
                v = 255: IF f(x, 200) = 255 OR (seed AND 64) THEN v = 60
                f(x, 200) = v: f(x + 1, 200) = v: f(x + 2, 200) = v: f(x + 3, 200) = v
            END IF
        NEXT x
        FOR m = 0 TO n - 1
            f(mkx(m), mky(m)) = 150 + (((m AND 255) * 7 + tick * 13) AND 105)
        NEXT m
        ' Wind per row (-1, 0 or 1 cell) and the smoke behind the flames
        FOR y = 0 TO 199
            wd(y) = s((y * 37 + tick * 3) AND 255) \ 86
            sy(y) = (s((y * 3 + 2048 - tick * 2) AND 255) + 127) \ 32
        NEXT y
        FOR x = 2 TO 321
            sm(x) = 240 + (s((x * 2 + tick) AND 255) + 127) \ 37
        NEXT x
        ' Rows from the top down: each reads the row below before that row
        ' is updated, so one buffer is enough
        FOR y = top TO 199
            w = wd(y): y1 = y + 1: sh = sy(y)
            nb = (y * 41 + tick * 7) AND 1023
            FOR x = 2 TO 321
                v = (f(x + w - 1, y1) + 2 * f(x + w, y1) + f(x + w + 1, y1)) \ 4 - cn((x + nb) AND 1023)
                IF v < 0 THEN v = 0
                f(x, y) = v
                IF v THEN c = pv(v) ELSE c = sm(x) + sh
                PSET (x - 2, y), c
            NEXT x
        NEXT y
    ELSE
        ' Paused: draw the cells as they are
        FOR y = top TO 199
            sh = sy(y)
            FOR x = 2 TO 321
                v = f(x, y)
                IF v THEN c = pv(v) ELSE c = sm(x) + sh
                PSET (x - 2, y), c
            NEXT x
        NEXT y
    END IF
    ' Above the flame rows there is only smoke, in spans of 8 pixels
    FOR y = 0 TO top - 1
        FOR x = 0 TO 312 STEP 8
            LINE (x, y)-(x + 7, y), sm(x + 2) + sy(y), BF
        NEXT x
    NEXT y
    IF hud THEN DrawHud "flame rows", 200 - top
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Inferno: the fire is out."

' NextSeed steps the ZX81 generator (period 65536); the demos use no RND
SUB NextSeed
    seed = (75 * seed + 74) MOD 65537
END SUB

' MakeNoise fills the cooling table: 0-3, plus 2 for each knob step below 4
SUB MakeNoise
    FOR i = 0 TO 1023
        NextSeed
        cn(i) = (seed AND 3) + 2 * (4 - detail)
    NEXT i
END SUB

' HandleKey applies one key: + or = and - or _ move the knob within 1-4
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 4 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ##.## Mpx/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (pixels); once 500 ms of TIMER
' have passed it turns the counts into frames and millions per second. A
' negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB
```

Checks on the arithmetic:
- **Reads and the heat range.**
  - With w = ±1, the reads span columns 0–323.
  - The heat sum is at most 1020, so `v` stays within 0–255.
  - `pv(255)` is 239.
- **The word cells.**
  - `mkx` and `mky` hold at most 448 × 16 = 7168 cells, which is the worst case of a fully lit 56 × 8 area.
  - `(m AND 255) * 7 + tick * 13` is at most 15,084.
- **Index expressions.** `y * 41 + tick * 7` is at most 15,320. `y * 3 + 2048 - tick * 2` is at least 2.
- **Smoke colours.** The highest smoke colour is 240 + 6 + 7 = 253.
- **Flame heights.** The average cooling is 1.5, 3.5, 5.5 or 7.5 for knob values 4, 3, 2 and 1. The flames die within the 200, 150, 100 or 50 simulated rows.
- **The word.** It sits in rows 116–147, so it burns at knob values 2–4.

File: `internal/wasbas/examples/qb-inferno/meta.json`
```json
{
  "id": "qb-inferno",
  "order": 22,
  "tags": ["qbasic", "graphics", "simulation", "demoscene"],
  "title": {
    "en": "Inferno",
    "de": "Inferno"
  },
  "description": {
    "en": "A QBasic SCREEN 13 demo: a fire simulation that updates all 64,000 cells every frame. Each cell averages three cells of the row below, bent by a wind table and cooled by a noise table; the word INFERNO is printed once, read back with POINT and then burns as a heat source. Keys: + and - change the flame height, Space pauses, H hides the HUD, Esc quits.",
    "de": "Eine QBasic-Demo in SCREEN 13: eine Feuersimulation, die jedes Bild alle 64.000 Zellen neu berechnet. Jede Zelle mittelt drei Zellen der Zeile darunter, von einer Windtabelle gebogen und von einer Rauschtabelle gekühlt; das Wort INFERNO wird einmal gedruckt, mit POINT zurückgelesen und brennt dann als Wärmequelle. Tasten: + und - ändern die Flammenhöhe, Leertaste pausiert, H blendet das HUD aus, Esc beendet."
  }
}
```

File: `internal/wasbas/examples/qb-inferno/expect.json`
```json
{"frames": 1, "max_steps": 49000000}
```

- [ ] **Step 7: Write qb-tunnel**

How it works:
- **Setup tables.** One screen quarter of 160 × 100 points gets three tables, built once:
  - the angle 0–64 with ATN;
  - the depth `4096 / r` with SQR;
  - the light 0–31, growing with r.
- **Half-pixel offsets.** Each point sits at a half-pixel offset from the centre. So the other three quarters are exact mirrors, with angles `128 - a`, `128 + a` and `256 - a`, and no point lies on an axis.
- **The texture.** Each frame, the texel is `(angle + twist) XOR (depth + flight)`. The twist grows with depth and turns with time.
- **Colours.** A 256 × 32 table maps a texel and a light level to a colour `hue * 32 + light`, in 8 hues. Hue 7 is white, so colour 255 is white.
- **Knob.** The pixel size is 4, 2 or 1. Pixel sizes above 1 draw 4 BF blocks per point.
- **Music.** A 32-note `PLAY "MB …"` bass phrase of sixteenths alternates between two progressions.

File: `internal/wasbas/examples/qb-tunnel/main.bas`
```basic
'$DIALECT: QB
' qb-tunnel: fly down a twisting tunnel (P4c L2a). Angle, depth and light
' tables for one screen quarter are built once with ATN and SQR and mirrored
' into all four quarters every frame; the texture is an XOR pattern in eight
' hues, and PLAY MB drives a bass line. Keys: + and - set the pixel size (4,
' 2, 1), Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM an(159, 99), dp(159, 99), lv(159, 99), lt(255, 31), mel$(1)

' One quarter of the screen: pixel (160 + qx, 100 + qy) sees the point
' (qx + .5, qy + .5) from the centre, and the other quarters mirror it
pi2# = 8 * ATN(1#)
FOR qy = 0 TO 99
    FOR qx = 0 TO 159
        dx# = qx + .5: dy# = qy + .5
        an(qx, qy) = CINT(ATN(dy# / dx#) * 256 / pi2#)
        rr# = SQR(dx# * dx# + dy# * dy#)
        dp(qx, qy) = CINT(4096 / rr#)
        l = CINT(rr# * 31 / 150)
        IF l > 31 THEN l = 31
        lv(qx, qy) = l
    NEXT qx
NEXT qy
' Colour = hue * 32 + light: texel t gives the hue (t \ 32) and a panel ramp
FOR t = 0 TO 255
    fb = 31 - (t AND 15)
    FOR l = 0 TO 31
        lt(t, l) = (t \ 32) * 32 + l * fb \ 31
    NEXT l
NEXT t

SCREEN 13
' Eight hues, each a ramp from black to its colour; hue 7 is white
FOR h = 0 TO 7
    READ hr, hg, hb
    FOR l = 0 TO 31
        PALETTE h * 32 + l, 65536 * (hb * l \ 31) + 256& * (hg * l \ 31) + hr * l \ 31
    NEXT l
NEXT h

' Two bass phrases of 32 sixteenths at T150: 100 ms a note, 3.2 s a phrase
mel$(0) = "MB T150 L16 MS O2 A A O3 A O2 A O3 C O2 A O3 E O2 A A A O3 A O2 A O3 C O2 A O3 E O2 A F F O3 F O2 F O3 A O2 F O3 C O2 F G G O3 G O2 G O3 B O2 G O3 D O2 G"
mel$(1) = "MB T150 L16 MS O2 A A O3 A O2 A O3 C O2 A O3 E O2 A D D O3 D O2 D O3 F O2 D O3 A O2 D E E O3 E O2 E O3 G# O2 E O3 B O2 E A A O3 A O2 A O3 E O2 A O3 C O2 A"

detail = 3: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN tick = (tick + 1) AND 1023
    ps = 4 \ detail
    rot = tick AND 255
    zoff = (tick * 3) AND 255
    ' Each quarter point gives four mirrored pixels (or blocks of ps x ps)
    FOR qy = 0 TO 99 STEP ps
        yb = 100 + qy: yt = 100 - qy - ps
        FOR qx = 0 TO 159 STEP ps
            a = an(qx, qy): w = dp(qx, qy): l = lv(qx, qy)
            v = (w + zoff) AND 255
            tw = rot + w \ 16
            xr = 160 + qx: xl = 160 - qx - ps
            c1 = lt(((tw + a) AND 255) XOR v, l)
            c2 = lt(((tw + 128 - a) AND 255) XOR v, l)
            c3 = lt(((tw + 128 + a) AND 255) XOR v, l)
            c4 = lt(((tw + 256 - a) AND 255) XOR v, l)
            IF ps = 1 THEN
                PSET (xr, yb), c1
                PSET (xl, yb), c2
                PSET (xl, yt), c3
                PSET (xr, yt), c4
            ELSE
                ez = ps - 1
                LINE (xr, yb)-(xr + ez, yb + ez), c1, BF
                LINE (xl, yb)-(xl + ez, yb + ez), c2, BF
                LINE (xl, yt)-(xl + ez, yt + ez), c3, BF
                LINE (xr, yt)-(xr + ez, yt + ez), c4, BF
            END IF
        NEXT qx
    NEXT qy
    IF hud THEN DrawHud "pixel size", ps

    ' Keep about a second of bass queued; PLAY MB never holds the frame
    tn# = TIMER
    IF due# < tn# OR due# - tn# > 30 THEN due# = tn#
    IF due# - tn# < 1 THEN
        PLAY mel$(part)
        due# = due# + 3.2
        part = 1 - part
    END IF
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Tunnel Run: end of the line."
' The hues as 6-bit red, green, blue: blue, cyan, green, gold, orange,
' magenta, violet and white
DATA 16, 28, 63, 8, 56, 63, 12, 63, 36, 63, 52, 12
DATA 63, 30, 8, 63, 16, 48, 36, 20, 63, 63, 63, 63

' HandleKey applies one key: + or = and - or _ move the knob within 1-3
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 3 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ##.## Mpx/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (pixels); once 500 ms of TIMER
' have passed it turns the counts into frames and millions per second. A
' negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB
```

Checks on the arithmetic and on the rounding:
- **Ranges.**
  - `r` is at least 0.707, so the largest depth is 5,793.
  - `tw` is at most 255 + 362.
  - Every value is non-negative before `AND 255`.
- **No exact halves.** `r` is sqrt(N)/2, where N is a sum of two odd squares, so N ≡ 2 (mod 4) and is never a square. That makes the depth and light values irrational, so CINT never meets an exact .5 between Go and wasm.
  - The only special angle is ATN(1) on the diagonal, which gives exactly 32.
- **Block layout.** With pixel size 4 or 2, the last steps (qy 96 or 98, qx 156 or 158) give `yt = 0` and `xl = 0`, so the blocks tile the screen exactly.
- **The bass phrases.** Each is 32 notes: Am Am F G, then Am Dm E Am. At T150, L16 is 240000 / 2400 = 100 ms, so each phrase is 3.2 s.

File: `internal/wasbas/examples/qb-tunnel/meta.json`
```json
{
  "id": "qb-tunnel",
  "order": 23,
  "tags": ["qbasic", "graphics", "music", "demoscene"],
  "title": {
    "en": "Tunnel Run",
    "de": "Tunnelflug"
  },
  "description": {
    "en": "A QBasic SCREEN 13 demo: fly down a twisting tunnel. Angle, depth and light tables for one screen quarter are built once with ATN and SQR and mirrored into all four quarters every frame; an XOR texture in eight hues streams toward you while PLAY MB drives a bass line. Keys: + and - change the pixel size, Space pauses, H hides the HUD, Esc quits.",
    "de": "Eine QBasic-Demo in SCREEN 13: Flug durch einen sich windenden Tunnel. Winkel-, Tiefen- und Lichttabellen für ein Bildschirmviertel entstehen einmal mit ATN und SQR und werden jedes Bild in alle vier Viertel gespiegelt; eine XOR-Textur in acht Farbtönen strömt auf dich zu, während PLAY MB eine Basslinie spielt. Tasten: + und - ändern die Pixelgröße, Leertaste pausiert, H blendet das HUD aus, Esc beendet."
  }
}
```

File: `internal/wasbas/examples/qb-tunnel/expect.json`
```json
{"frames": 1, "max_steps": 31000000}
```

- [ ] **Step 8: Generate the goldens and log the L1 steps**

```bash
go test ./internal/wasbas/examples -run 'TestDemos/all/qb-' -update -count=1 -v 2>&1 | grep -E 'L1:|--- (PASS|FAIL)|^(ok|FAIL)'
git status --porcelain --untracked-files=all -- internal/wasbas/examples
wc -c internal/wasbas/examples/qb-*/expect.out
```
Expected:
- **Four lines `L1: N steps (limit M), 1 frames`.** The dry run logged these values of N:
  - qb-starlight 2,720,390;
  - qb-plasma 21,556,367;
  - qb-inferno 32,301,580;
  - qb-tunnel 20,313,437.

  The run is deterministic, so N should match exactly. A small difference is fine if N stays below the limit. Above 40 M, follow the failure policy.
- **Five `--- PASS: TestDemos…` lines** (the parent and the four `qb-` subtests), then `ok`.
- **`git status`** shows ` M internal/wasbas/examples/examples_test.go` and 20 untracked files: `main.bas`, `meta.json`, `expect.json`, `expect.out` and `expect.log` in each of the four folders.
  - There is no `expect.screen`, because the demos never touch the console.
- **`wc -c`** prints `0` for each `expect.out` (CR-L4).
- **If a run ends with `step_limit`:**
  1. Set that demo's `max_steps` to 120000000.
  2. Run this step again.
  3. Continue with Step 9.

- [ ] **Step 9: Set max_steps from the logged steps**

For each demo, take its logged N from Step 8 and compute M = ceil(1.5 × N / 1,000,000) × 1,000,000 (CR-L3).
- The planned values, from the dry run, are 5,000,000, 33,000,000, 49,000,000 and 31,000,000.
- If M differs from the planned value, change only that number in the demo's `expect.json`.
- `max_steps` changes no golden, so nothing needs to be regenerated.
- Report N and M for all four demos.

```bash
cat internal/wasbas/examples/qb-*/expect.json
```
Expected: four one-line files, each `{"frames": 1, "max_steps": M}` with its final M.

- [ ] **Step 10: Review the frames with qbshot**

```bash
go build -o C:/disposable/wasbas/p4c/wasbas-dev.exe ./cmd/wasbas-dev
mkdir -p C:/disposable/wasbas/p4c/qbshots
for d in qb-starlight:40 qb-plasma:40 qb-inferno:90 qb-tunnel:40; do id=${d%%:*}; C:/disposable/wasbas/p4c/wasbas-dev.exe qbshot --steps 10000000000 --frames ${d##*:} internal/wasbas/examples/$id C:/disposable/wasbas/p4c/qbshots/$id.png || echo "FAIL $id"; done
```
Expected:
- Four lines `C:/disposable/wasbas/p4c/qbshots/<id>.png 320x200 hash <16 hex> stop frame_limit`, and no `FAIL`. The size is the QB size; the PNG is twice that.
- `--steps` lifts the default 50M step limit (CR-F21). The inferno shot takes longest: 90 frames at L0, about 8 s. More frames reach the interpreter's 10 s time limit (stop `time_limit`).

Open each PNG with the Read tool. It is twice the QB size. The HUD rows read `60.0 fps  3.84 Mpx/s` and the knob line.
- **qb-starlight (frame 40):**
  - the sky is dark blue, lighter toward the bottom;
  - a wavy green-teal aurora band crosses its upper half, built from 8-pixel strips at different heights;
  - grey star streaks point away from the centre;
  - a light blue ship with a white outline and a light cyan cockpit diamond sits in the lower middle, with red, orange and yellow flames under its two exhausts;
  - `WARP` and `DIST … LY` appear in the bottom row;
  - the HUD's second row reads `stars 160  +/- Space H Esc`.
- **qb-plasma (frame 40):**
  - the whole screen is smooth neon colour bands with no black area;
  - there are elliptical rings around a point off the screen centre, crossed by diagonal waves;
  - the HUD's second row reads `layers 5`.
- **qb-inferno (frame 90):**
  - flame tongues of red, orange and yellow with pale yellow cores rise straight up from the bottom edge to about row 110;
  - the word INFERNO burns across the centre (x 48–271, y 116–147) with flames rising from its letters;
  - dark purple-brown smoke fills the places where nothing burns;
  - the HUD's second row reads `flame rows 200`.
- **qb-tunnel (frame 40):**
  - a tunnel is centred on the screen, black in the middle;
  - its walls are panels in eight hues (blue, cyan, green, gold, orange, magenta, violet, white) in a twisted XOR checker, brighter toward the edges;
  - the four quarters join without a seam;
  - the HUD's second row reads `pixel size 1`.

**On a mismatch,** fix the demo and run Steps 8–10 again. If the fault is in F's or H's prelude code, stop and report.

- [ ] **Step 11: Measure the frame time in Node wasm**

File: `C:/disposable/wasbas/p4c/frame-time.mjs`
```js
// frame-time.mjs: milliseconds per frame of gallery demos in Node wasm (Release
// profile), for the P4c L2 target of at least 50 fps. Run it from the repo root:
//   node C:/disposable/wasbas/p4c/frame-time.mjs WASBAS_DEV_EXE ID...
// Each demo runs once for 1 frame and once for 121 frames; the difference / 120
// is the cost of one frame, including the qb_present of the headless host.
import { mkdtempSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { runModule } = await import(pathToFileURL(path.resolve('scripts/wasbas/node-host.mjs')).href);
const [exe, ...ids] = process.argv.slice(2);
const tmp = mkdtempSync(path.join(os.tmpdir(), 'wasbas-ft-'));
for (const id of ids) {
  const wasm = path.join(tmp, id + '.wasm');
  const map = path.join(tmp, id + '.map.json');
  const b = spawnSync(exe, ['build', '--profile', 'release', '-o', wasm, '--map', map, path.join('internal', 'wasbas', 'examples', id)], { encoding: 'utf8' });
  if (b.status !== 0) {
    console.log(`${id}: build failed\n${b.stderr}`);
    continue;
  }
  const mod = await WebAssembly.compile(readFileSync(wasm));
  const run = async (frames) => {
    const t = performance.now();
    const r = await runModule(mod, { maxFrames: frames });
    return { ms: performance.now() - t, stop: r.stop };
  };
  await run(1);
  const one = await run(1);
  const many = await run(121);
  console.log(`${id}: ${((many.ms - one.ms) / 120).toFixed(2)} ms per frame (stop ${many.stop})`);
}
```

```bash
node C:/disposable/wasbas/p4c/frame-time.mjs C:/disposable/wasbas/p4c/wasbas-dev.exe qb-starlight qb-plasma qb-inferno qb-tunnel
```
Expected:
- Four lines `qb-<id>: X.XX ms per frame (stop frame_limit)`, each at most `8.00`.
- The estimates are about 0.3, 3, 4 and 3 ms.
- Report the four values.
- **A value above 8 ms:** lower that demo's `detail = …` default by one, run Steps 8–11 again for it, and report.

- [ ] **Step 12: Run the tests and see them pass**

```bash
go test ./internal/wasbas/examples -count=1 -v 2>&1 | grep -E -- '--- (PASS|FAIL): TestDemos/all/qb-|demos in|^(ok|FAIL|--- FAIL)'
gofmt -l internal/wasbas/examples
```
Expected:
- Four lines `--- PASS: TestDemos/all/qb-<id> (X.XXs)`, each at most 2.5 s. Report the four durations.
- One line with `23 demos in`, then `ok`.
- `gofmt` prints nothing.

- [ ] **Step 13: Run the Node suite**

```bash
npm run test:wasbas
```
Expected:
- `wasbas: 431 cases, 2647 runs, 23 demos OK`.
- **The 12 new demo runs** compare stop `frame_limit`, exit code 0, the empty stdout and `expect.log`, including both pixel hashes, with the Go goldens.
- **A difference:** follow the failure policy.

- [ ] **Step 14: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- The report must not say `partial: true` or `truncated: true`. If it does, run it again.
- **Changed symbols** in `examples_test.go`:
  - the functions `readInput`, `runDetail` and `TestDemoMeta`;
  - the declarations `galleryIDs`, `wantDemos`, `pendingDemos` and `maxDemoSteps`.
- **The 20 demo files** appear at most as file-level changes.
- **Changes outside these paths** belong to other sessions. Leave them alone.

- [ ] **Step 15: Commit**

```bash
e=internal/wasbas/examples
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB gallery demos Starlight, Neon Plasma, Inferno and Tunnel Run" -- $e/examples_test.go \
  $e/qb-starlight/main.bas $e/qb-starlight/meta.json $e/qb-starlight/expect.json $e/qb-starlight/expect.out $e/qb-starlight/expect.log \
  $e/qb-plasma/main.bas $e/qb-plasma/meta.json $e/qb-plasma/expect.json $e/qb-plasma/expect.out $e/qb-plasma/expect.log \
  $e/qb-inferno/main.bas $e/qb-inferno/meta.json $e/qb-inferno/expect.json $e/qb-inferno/expect.out $e/qb-inferno/expect.log \
  $e/qb-tunnel/main.bas $e/qb-tunnel/meta.json $e/qb-tunnel/expect.json $e/qb-tunnel/expect.out $e/qb-tunnel/expect.log
```
Expected: one commit on main with exactly 21 paths: `examples_test.go` and five files in each of the four folders.

---

### Task L2b: Four more QB gallery demos: Metaballs, Rain Pond, Julia Morph and Vector Cubes

Batch 13, before L3.

**Depends on:** L2a, for the gallery ids, `maxDemoSteps`, the header check and `frame-time.mjs`. It also needs F, like L2a.

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go`
- Create, in each of `internal/wasbas/examples/qb-metaballs/`, `qb-ripples/`, `qb-julia/` and `qb-vector/`: `main.bas`, `meta.json` and `expect.json`
- Create (generated): `expect.out` (empty) and `expect.log` in the same four folders

**Minimal tests (P4b-1 §12, CR-L3).** These are the same as in L2a.
- **No new test.**
- **`TestDemoMeta`, `TestExamplesAPI`, `TestDemos` and the Node demo stage** cover the four folders. The Node stage adds 12 runs.
- **`frames: 1` and no `keys`.**
- **Cost** (measured in the dry run). The four demos log 115.5 M L1 steps. With L2a, the eight demos run in parallel subtests of 1.2–2.4 s each, and the examples package takes about 2.7 s in all.

**Tests this task breaks, and how it fixes them:**
- `TestDemoMeta` and `TestExamplesAPI` fail after Step 2: 27 ids, 23 folders.
- They pass again once Step 8 has written the goldens.

**The demo contract** of Task L2a applies unchanged:
- `SCREEN 13`, with all 64,000 pixels redrawn every frame;
- one `WAIT &H3DA, 8` per frame;
- the keys `+`, `-`, Space, `H` and Esc;
- the HUD, with `Measure` after the WAIT;
- no RND;
- Long products;
- no statement whose first argument starts with `(`.

Here also IF conditions start with a name, so the parser gap cannot touch them.

**Budget per demo** (measured in the P4c dry run at the default knob, the same way as in L2a):

| Demo | Work per frame | L1 steps per frame | Logged L1 steps | Planned `max_steps` | Node wasm per frame | Knob `+`/`-` (default) |
|---|---|---|---|---|---|---|
| `qb-metaballs` | 127 PALETTE calls, 6 × 320 column entries, 64,000 PSET with 4 field reads each | ~12 M | 24,840,802 | 38,000,000 | 2.47 ms | balls 3–6 (4) |
| `qb-ripples` | 64,000 cells, each with 5 height reads, 1 write, 1 shade read and 1 PSET | ~20 M | 40,461,216 | 61,000,000 | 2.62 ms | cell size 2 or 1 (1) |
| `qb-julia` | 32,000 points with about 16 iterations inside and 5 outside, 2 PSET each | ~24 M | 48,900,473 | 74,000,000 | 3.31 ms | iteration cap 8–32 (16) |
| `qb-vector` | 55 PALETTE calls, ~770 BF spans of sky, sun and floor; 8 cubes, 24 faces of ~25 spans | ~0.6 M | 1,303,290 | 2,000,000 | 1.05 ms | cubes 4–16 (8) |

- **The Julia estimate is the worst case on purpose.** The demo starts with c = −0.7885, inside the period-2 bulb, where the set has the most interior. So the goldens, Step 11's measurement and the first seconds in the browser all see the costliest frames. c then turns once every 4096 frames.
- **Failure policy** is as in L2a, except that the step stop rule reads: a demo that logs more than twice its estimate. Then stop and report.

- [ ] **Step 1: Run impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "shippedDemos" --direction upstream --repo .
git grep -n "pendingDemos" -- internal/wasbas
ls internal/wasbas/examples
```
Expected:
- **`shippedDemos`** is called by `TestDemoMeta` and `TestExamplesAPI` in `examples_test.go`, so the risk is LOW. If the risk is HIGH or CRITICAL, stop and report.
- **`git grep`** shows the `pendingDemos` declaration with the four L2b ids and its use in `shippedDemos`.
- **`ls`** shows 23 demo folders, including the four `qb-` folders from L2a.

- [ ] **Step 2: Ship the whole gallery (test first)**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
// pendingDemos are gallery demos whose folders a later task adds; the gallery
// checks skip them. P4c L2a lists the four demos of L2b, and L2b empties the map.
var pendingDemos = map[string]bool{"qb-metaballs": true, "qb-ripples": true, "qb-julia": true, "qb-vector": true}
```
New:
```go
// pendingDemos are gallery demos whose folders a later task adds; the gallery
// checks skip them. P4c L2b leaves this map empty.
var pendingDemos = map[string]bool{}
```

- [ ] **Step 3: Run the gallery checks and see them fail**

```bash
go test ./internal/wasbas/examples -run '(?i)(TestDemoMeta|TestExamplesAPI)' -count=1
```
Expected: FAIL.
- **`TestDemoMeta`** reports `IDs() = [... qb-tunnel], want [... qb-tunnel qb-metaballs qb-ripples qb-julia qb-vector]`.
- **`TestExamplesAPI`** reports `want 27 demos`.

- [ ] **Step 4: Write qb-metaballs**

How it works:
- **The field.** A ball's field at squared distance 16k is `fi(k) = 3200 \ (k + 1)`, capped at 255. One ball alone shows its rim (field sum 100–139) about 19–22 pixels from its centre. The 1/d² tails of the fields reach the whole screen, so the dark background moves with the balls.
- **Tables per frame.** Each frame, six column tables `q0`–`q5` hold `(x - ox)² \ 16`, and each row adds `(y - oy)² \ 16` per ball.
- **The pixel.** The colour is `cm(sum of 3 to 6 fi reads)`: background 1–63, rim 64–127, inside 128–254. The knob picks one of four unrolled inner loops.
- **Palette.** Each frame, 127 PALETTE calls let the molten inside colours flow.
- **Ball paths.** The balls follow Lissajous paths. `tick` wraps at 3072, so every path speed (`(o + 2) / 2` and `(o + 3) / 3` of a turn per 256 ticks) closes smoothly.

File: `internal/wasbas/examples/qb-metaballs/main.bas`
```basic
'$DIALECT: QB
' qb-metaballs: glowing blobs that drift, merge and split (P4c L2b). Every
' frame adds the fields of 3 to 6 balls for all 64000 pixels from column
' tables of squared distances, one row value per ball and a table of 1 / d^2;
' the sum picks a colour of the background, the glowing rim or the molten
' inside, whose colours flow with 127 PALETTE calls a frame. Keys: + and -
' set the ball count, Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM s(255), fi(7000), cm(1530), ox(5), oy(5), rq(5)
DIM q0(319), q1(319), q2(319), q3(319), q4(319), q5(319)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' The field of one ball at squared distance 16 * k: 3200 / (k + 1), at most 255
FOR k = 0 TO 7000
    fv& = 3200 \ (k + 1)
    IF fv& > 255 THEN fv& = 255
    fi(k) = fv&
NEXT k
' A field sum picks a colour: background 1-63, rim 64-127, inside 128-254
FOR v = 0 TO 1530
    IF v < 100 THEN
        c = 1 + v * 62 \ 99
    ELSE
        IF v < 140 THEN
            c = 64 + (v - 100) * 63 \ 39
        ELSE
            c = 128 + (v - 140) \ 4
            IF c > 254 THEN c = 254
        END IF
    END IF
    cm(v) = c
NEXT v

SCREEN 13
' Background navy to indigo, rim light blue to white; 255 the HUD
FOR i = 1 TO 63
    PALETTE i, 65536 * (10 + i \ 2) + 256& * (i \ 6) + i \ 3
NEXT i
FOR i = 64 TO 127
    t = i - 64
    PALETTE i, 65536 * 63 + 256& * (40 + t * 23 \ 63) + 20 + t * 43 \ 63
NEXT i
PALETTE 255, &H3F3F3F

detail = 4: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN tick = (tick + 1) MOD 3072

    ' The molten inside: red falls, green and blue flow in two sines
    ph = (tick * 2) AND 255
    FOR j = 0 TO 126
        g = 24 + s((j * 2 + ph) AND 255) \ 6
        b = 20 + s((j * 3 + 512 - ph) AND 255) \ 7
        PALETTE 128 + j, 65536 * b + 256& * g + 63 - j \ 6
    NEXT j

    ' Six balls on Lissajous paths, and their column tables
    FOR o = 0 TO 5
        ox(o) = 160 + s((tick * (o + 2) \ 2 + o * 43) AND 255) * 110 \ 127
        oy(o) = 100 + s((tick * (o + 3) \ 3 + o * 71 + 64) AND 255) * 65 \ 127
    NEXT o
    FOR x = 0 TO 319
        q0(x) = CLNG(x - ox(0)) * (x - ox(0)) \ 16
        q1(x) = CLNG(x - ox(1)) * (x - ox(1)) \ 16
        q2(x) = CLNG(x - ox(2)) * (x - ox(2)) \ 16
        q3(x) = CLNG(x - ox(3)) * (x - ox(3)) \ 16
        q4(x) = CLNG(x - ox(4)) * (x - ox(4)) \ 16
        q5(x) = CLNG(x - ox(5)) * (x - ox(5)) \ 16
    NEXT x

    ' 64000 pixels: one field read per ball, then the colour map
    FOR y = 0 TO 199
        FOR o = 0 TO 5
            rq(o) = CLNG(y - oy(o)) * (y - oy(o)) \ 16
        NEXT o
        r0 = rq(0): r1 = rq(1): r2 = rq(2): r3 = rq(3): r4 = rq(4): r5 = rq(5)
        SELECT CASE detail
            CASE 3
                FOR x = 0 TO 319
                    PSET (x, y), cm(fi(q0(x) + r0) + fi(q1(x) + r1) + fi(q2(x) + r2))
                NEXT x
            CASE 4
                FOR x = 0 TO 319
                    PSET (x, y), cm(fi(q0(x) + r0) + fi(q1(x) + r1) + fi(q2(x) + r2) + fi(q3(x) + r3))
                NEXT x
            CASE 5
                FOR x = 0 TO 319
                    PSET (x, y), cm(fi(q0(x) + r0) + fi(q1(x) + r1) + fi(q2(x) + r2) + fi(q3(x) + r3) + fi(q4(x) + r4))
                NEXT x
            CASE ELSE
                FOR x = 0 TO 319
                    PSET (x, y), cm(fi(q0(x) + r0) + fi(q1(x) + r1) + fi(q2(x) + r2) + fi(q3(x) + r3) + fi(q4(x) + r4) + fi(q5(x) + r5))
                NEXT x
        END SELECT
    NEXT y
    IF hud THEN DrawHud "balls", detail
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Metaballs: the blobs cool down."

' HandleKey applies one key: + or = and - or _ move the knob within 3-6
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 6 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 3 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ##.## Mpx/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (pixels); once 500 ms of TIMER
' have passed it turns the counts into frames and millions per second. A
' negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB
```

Checks on the arithmetic:
- **Squared distances.** `ox` lies in 50–270 and `oy` in 35–165. The column entries are at most 270² \ 16 = 4556 and the row values at most 165² \ 16 = 1701, so every `fi` index is at most 6257.
- **The field sum** is at most 6 · 255 = 1530.
- **Time indexes.** `tick * (o + 3)` is at most 3071 · 8 = 24,568. In the `cm` loop, `v * 62` is only computed for v < 100.
- **No two variables share a name with different suffixes.** The Long `fv&` has no Integer twin.

File: `internal/wasbas/examples/qb-metaballs/meta.json`
```json
{
  "id": "qb-metaballs",
  "order": 24,
  "tags": ["qbasic", "graphics", "performance", "demoscene"],
  "title": {
    "en": "Metaballs",
    "de": "Metabälle"
  },
  "description": {
    "en": "A QBasic SCREEN 13 demo: glowing blobs drift, merge and split. Every frame adds the fields of up to six balls for all 64,000 pixels from distance tables and an inverse-square table, and the sum picks a dark background, a glowing rim or a molten inside whose colours flow with PALETTE. Keys: + and - change the ball count, Space pauses, H hides the HUD, Esc quits.",
    "de": "Eine QBasic-Demo in SCREEN 13: leuchtende Kleckse treiben, verschmelzen und trennen sich. Jedes Bild addiert für alle 64.000 Pixel die Felder von bis zu sechs Bällen aus Abstandstabellen und einer Tabelle für 1/d²; die Summe wählt einen dunklen Hintergrund, einen leuchtenden Rand oder ein glühendes Inneres, dessen Farben mit PALETTE fließen. Tasten: + und - ändern die Zahl der Bälle, Leertaste pausiert, H blendet das HUD aus, Esc beendet."
  }
}
```

File: `internal/wasbas/examples/qb-metaballs/expect.json`
```json
{"frames": 1, "max_steps": 38000000}
```

- [ ] **Step 5: Write qb-ripples**

How it works:
- **Two buffers in one array.** One `h(323, 407)` holds both height buffers: buffer p is rows 204p to 204p + 203. Screen pixel (x, y) is cell (x + 2, y + 2), and the two-cell border stays 0.
- **The wave step** follows the idiom of `qb_demo_height_buffers`. The new height is half the four neighbours' sum minus the old height, damped by 1/32 and clamped to ±2000. It is written over the old buffer, and `SWAP oc, oo` exchanges the roles.
- **The picture** is drawn in the same pass. The light is the slope `(l - r + u - d) \ 8`, plus a per-row sky shimmer, through a clamp table to the water colours 1–127.
- **Forcing.** Two swimmers lift the water every frame, which leaves V-shaped wakes because they move faster than the waves. A rain drop dents a 3 × 3 patch every 8 frames, starting with frame 1, so the goldens contain a drop.
- **Knob.** A cell size of 2 runs the same step on every second cell and draws 2 × 2 BF blocks, at about a quarter of the cost.

File: `internal/wasbas/examples/qb-ripples/main.bas`
```basic
'$DIALECT: QB
' qb-ripples: rain on a pond with two swimmers (P4c L2b). Every frame runs
' the wave equation on every cell (the new height is half the sum of the four
' neighbours minus the old height, damped by 1/32) with two height buffers in
' one array, and shades each pixel by the slope of the water plus a shimmer
' of the sky per row. Keys: + and - set the cell size (2 or 1), Space
' pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB NextSeed ()
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED seed AS LONG
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
' h holds both height buffers: buffer p is rows 204 * p to 204 * p + 203.
' Screen pixel (x, y) is cell (x + 2, y + 2); the two-cell border stays 0.
DIM s(255), h(323, 407), shim(199), lk(2200)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' lk turns 1024 + light into a water colour 1-127
FOR i = 0 TO 2200
    v = i - 1024
    IF v < 1 THEN v = 1
    IF v > 127 THEN v = 127
    lk(i) = v
NEXT i

SCREEN 13
' Colours 1-127: deep navy, blue, cyan and white foam; 255 the HUD
FOR i = 1 TO 127
    IF i < 64 THEN
        r = 0: g = 4 + i * 20 \ 63: b = 16 + i * 32 \ 63
    ELSE
        IF i < 100 THEN
            t = i - 64: r = t * 16 \ 35: g = 24 + t * 28 \ 35: b = 48 + t * 15 \ 35
        ELSE
            t = i - 100: r = 16 + t * 47 \ 27: g = 52 + t * 11 \ 27: b = 63
        END IF
    END IF
    PALETTE i, 65536 * b + 256& * g + r
NEXT i
PALETTE 255, &H3F3F3F

detail = 2: hud = -1: seed = 3
oc = 0: oo = 204
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    st = 3 - detail
    IF NOT paused THEN
        tick = (tick + 1) AND 1023
        ' Two swimmers on slow loops lift the water where they are
        FOR w = 0 TO 1
            sx = 160 + s((tick * (w + 1) + w * 90) AND 255) * 120 \ 127
            sy = 100 + s((tick * (2 - w) + w * 40 + 64) AND 255) * 70 \ 127
            sx = sx - sx MOD st: sy = sy - sy MOD st
            h(sx + 2, sy + 2 + oc) = 600
        NEXT w
        ' A rain drop every 8 frames: a 3 x 3 dent on the cell lattice
        rain = tick AND 7
        IF rain = 1 THEN
            NextSeed
            rx = 8 + seed MOD 304
            NextSeed
            ry = 8 + seed MOD 184
            rx = rx - rx MOD st: ry = ry - ry MOD st
            FOR j = -1 TO 1
                FOR i = -1 TO 1
                    h(rx + 2 + i * st, ry + 2 + j * st + oc) = -1000
                NEXT i
            NEXT j
        END IF
        ' A shimmer of the sky in each row, lighter toward the bottom
        FOR y = 0 TO 199
            shim(y) = 1060 + y \ 4 + s((y * 4 + tick * 2) AND 255) \ 32
        NEXT y
        ' The wave step and the picture in one pass: read the current buffer
        ' (oc) and write the new heights over the old buffer (oo)
        FOR y = 2 TO 201 STEP st
            yc = y + oc: yo = y + oo: sb = shim(y - 2)
            FOR x = 2 TO 321 STEP st
                l = h(x - st, yc): r = h(x + st, yc)
                u = h(x, yc - st): d = h(x, yc + st)
                n = (l + r + u + d) \ 2 - h(x, yo)
                n = n - n \ 32
                IF n > 2000 THEN n = 2000
                IF n < -2000 THEN n = -2000
                h(x, yo) = n
                c = lk(sb + (l - r + u - d) \ 8)
                IF st = 1 THEN PSET (x - 2, y - 2), c ELSE LINE (x - 2, y - 2)-(x - 1, y - 1), c, BF
            NEXT x
        NEXT y
        SWAP oc, oo
    ELSE
        ' Paused: shade the current buffer as it is
        FOR y = 2 TO 201 STEP st
            yc = y + oc: sb = shim(y - 2)
            FOR x = 2 TO 321 STEP st
                c = lk(sb + (h(x - st, yc) - h(x + st, yc) + h(x, yc - st) - h(x, yc + st)) \ 8)
                IF st = 1 THEN PSET (x - 2, y - 2), c ELSE LINE (x - 2, y - 2)-(x - 1, y - 1), c, BF
            NEXT x
        NEXT y
    END IF
    IF hud THEN DrawHud "cell size", st
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Rain Pond: the rain stops."

' NextSeed steps the ZX81 generator (period 65536); the demos use no RND
SUB NextSeed
    seed = (75 * seed + 74) MOD 65537
END SUB

' HandleKey applies one key: + or = and - or _ move the knob within 1-2
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 2 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ##.## Mpx/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (pixels); once 500 ms of TIMER
' have passed it turns the counts into frames and millions per second. A
' negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB
```

Checks on the arithmetic:
- **Heights** are clamped to ±2000, so the neighbour sum is at most 8000, `n` before the clamp is at most 6000, and the light index lies in 1056 − 1000 to 1113 + 1000, inside `lk` (0–2200).
- **Reads.** With cell size 2, the reads reach columns 0–322 and rows 0–203 of each buffer. The cells used are x = 2 + 2m and y = 2 + 2m, which is why the swimmers and the drops snap to even screen coordinates.
- **The swimmers' paths** close at the `tick` wrap, because 1024 and 2048 are multiples of 256.

File: `internal/wasbas/examples/qb-ripples/meta.json`
```json
{
  "id": "qb-ripples",
  "order": 25,
  "tags": ["qbasic", "graphics", "simulation", "demoscene"],
  "title": {
    "en": "Rain Pond",
    "de": "Regenteich"
  },
  "description": {
    "en": "A QBasic SCREEN 13 demo: rain falls on a pond while two swimmers pull wakes. Every frame runs the wave equation on all 64,000 cells with two height buffers and shades the water by its slope, with a shimmer of the sky in each row. Keys: + and - change the cell size, Space pauses, H hides the HUD, Esc quits.",
    "de": "Eine QBasic-Demo in SCREEN 13: Regen fällt auf einen Teich, während zwei Schwimmer Bugwellen ziehen. Jedes Bild rechnet die Wellengleichung für alle 64.000 Zellen mit zwei Höhenpuffern und schattiert das Wasser nach seiner Neigung, mit einem Himmelsschimmer in jeder Zeile. Tasten: + und - ändern die Zellgröße, Leertaste pausiert, H blendet das HUD aus, Esc beendet."
  }
}
```

File: `internal/wasbas/examples/qb-ripples/expect.json`
```json
{"frames": 1, "max_steps": 61000000}
```

- [ ] **Step 6: Write qb-julia**

How it works:
- **Coordinates.** Pixel (x, y) is z = ((2x − 319) + (2y − 199)i) · 512 / 25 in units of 1/4096, so the view is 3.2 wide and 2 high.
  - `\` truncates toward zero, so pixel (319 − x, 199 − y) is exactly −z.
  - A Julia set is point-symmetric: −z has the same orbit lengths, because (−z)² = z² in integer maths too.
  - So the demo iterates the top 100 rows and sets two pixels per point.
- **The iteration** is z = z² + c in Long fixed point with escape at |z|² > 4.
- **Colours.** The iteration count picks a colour from a cyclic wheel. The wheel offset moves with the frame, so the colours flow. Inside points get colour 128, whose blue pulses.
- **The path of c.** c runs on the circle of radius 0.7885 (3230 / 4096), starting at −0.7885 and turning once every 4096 frames.
- **HUD.** It counts iterations: `Miter/s`.

File: `internal/wasbas/examples/qb-julia/main.bas`
```basic
'$DIALECT: QB
' qb-julia: a Julia set that morphs as c circles the Mandelbrot set (P4c
' L2b). Every frame iterates z = z * z + c in 12-bit Long fixed point for
' the top half of the screen and mirrors each pixel through the centre, as
' the set is point-symmetric; the colours flow with the frame and the HUD
' counts million iterations per second. Keys: + and - set the iteration cap
' (8-32), Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM zr(319) AS LONG
DIM zi(99) AS LONG
DIM s(255), cmap(32)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' Pixel (x, y) is z = ((2x - 319) + (2y - 199) i) * 512 / 25 in units of
' 1/4096: 3.2 wide and 2 high; pixel (319 - x, 199 - y) is exactly -z
FOR x = 0 TO 319
    zr(x) = (2 * x - 319) * 512& \ 25
NEXT x
FOR y = 0 TO 99
    zi(y) = (2 * y - 199) * 512& \ 25
NEXT y

SCREEN 13
' Colours 1-127: a cyclic wheel of three sines; 128 the inside; 255 the HUD
FOR i = 1 TO 127
    r = 32 + s((i * 2) AND 255) \ 4
    g = 32 + s((i * 2 + 85) AND 255) \ 4
    b = 32 + s((i * 2 + 170) AND 255) \ 4
    PALETTE i, 65536 * b + 256& * g + r
NEXT i
PALETTE 255, &H3F3F3F

' c starts at -0.7885, inside the period-2 bulb where the sets cost most,
' and turns once in 4096 frames
detail = 2: hud = -1: ph = 2048
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN
        tick = (tick + 1) AND 1023
        ph = (ph + 1) AND 4095
    END IF
    cap = 8 * detail
    cr& = CLNG(3230 * COS(ph * pi2# / 4096))
    ci& = CLNG(3230 * SIN(ph * pi2# / 4096))
    FOR n = 0 TO cap - 1
        cmap(n) = 1 + (n * 6 + tick) MOD 127
    NEXT n
    cmap(cap) = 128
    PALETTE 128, 65536 * (6 + (s((tick * 2) AND 255) + 127) \ 32)

    ' The top half: iterate each point, then set it and its mirror image
    its& = 0
    FOR y = 0 TO 99
        yi& = zi(y): y2 = 199 - y
        FOR x = 0 TO 319
            zx& = zr(x): zy& = yi&: n = 0
            DO
                xx& = zx& * zx& \ 4096
                yy& = zy& * zy& \ 4096
                IF xx& + yy& > 16384 THEN EXIT DO
                zy& = zx& * zy& \ 2048 + ci&
                zx& = xx& - yy& + cr&
                n = n + 1
            LOOP UNTIL n = cap
            its& = its& + n
            c = cmap(n)
            PSET (x, y), c
            PSET (319 - x, y2), c
        NEXT x
    NEXT y
    IF hud THEN DrawHud "iterations", cap
    WAIT &H3DA, 8
    Measure its&
LOOP UNTIL quit
SCREEN 0
PRINT "Julia Morph: c comes to rest."

' HandleKey applies one key: + or = and - or _ move the knob within 1-4
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 4 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ###.# Miter/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (iterations); once 500 ms of
' TIMER have passed it turns the counts into frames and millions per second.
' A negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB
```

Checks on the arithmetic and the rounding:
- **No Long overflow.**
  - The start points satisfy |zr| ≤ 6533 and |zi| ≤ 4075.
  - Passing the escape check means |zx| and |zy| are at most 8192, so `zx& * zy&` is at most 67 M.
  - After one step |zy| ≤ 35,998 and |zx| ≤ 19,614. Their squares, at most 1.3 G, still fit a Long before the next check exits.
- **No exact halves.** `(2x - 319) * 512 \ 25` is an integer division, and so is `zi`.
- **The two golden frames** have ph = 2049 and 2050:
  - for ph = 2049, `3230 * COS` is −3229.996, which rounds to −3230, and `SIN` gives −4.955, which rounds to −5;
  - for ph = 2050, `COS` gives −3229.98, which rounds to −3230, and `SIN` gives −9.91, which rounds to −10.

  None of these is near .5.
- **Variable names.** `xx&` and `yy&` have no Integer twins, and `b` (the palette loop) and the Long variables never share a name.

File: `internal/wasbas/examples/qb-julia/meta.json`
```json
{
  "id": "qb-julia",
  "order": 26,
  "tags": ["qbasic", "math", "performance", "demoscene"],
  "title": {
    "en": "Julia Morph",
    "de": "Julia-Verwandlung"
  },
  "description": {
    "en": "A QBasic SCREEN 13 demo: a Julia set that morphs as its constant c circles the Mandelbrot set. Every frame iterates z = z² + c in Long fixed-point maths for half the screen and mirrors each pixel through the centre; the colours flow and the HUD counts million iterations per second. Keys: + and - change the iteration cap, Space pauses, H hides the HUD, Esc quits.",
    "de": "Eine QBasic-Demo in SCREEN 13: eine Julia-Menge, die sich verwandelt, während ihre Konstante c die Mandelbrot-Menge umkreist. Jedes Bild iteriert z = z² + c in Long-Festkommarechnung für die halbe Bildfläche und spiegelt jedes Pixel am Mittelpunkt; die Farben fließen, und das HUD zählt Millionen Iterationen pro Sekunde. Tasten: + und - ändern die Iterationsgrenze, Leertaste pausiert, H blendet das HUD aus, Esc beendet."
  }
}
```

File: `internal/wasbas/examples/qb-julia/expect.json`
```json
{"frames": 1, "max_steps": 74000000}
```

- [ ] **Step 7: Write qb-vector**

How it works:
- **Background.**
  - The sky is 110 BF rows in colours 1–55. Each frame, 55 PALETTE calls pulse their red.
  - The slit sun is 60 BF rows of a disc of radius 60. Its slits widen toward the horizon and drift down.
  - The floor is rows 110–199. Row 110 + d lies at depth `4096 \ d`. Its tiles are 3d pixels wide and meet at the vanishing point. Their parity moves with the frame, so the checkerboard scrolls toward the viewer.
- **Cubes.** 4–16 cubes sit on a ring of radius 150 at depth 420. They bob and spin about y and x.
  - The rotated axes (scale 127) give the 8 corners and the 6 face normals.
  - A face is visible when normal · centre < −127 · 28, which compares the face plane's distance from the eye with zero. No winding rules are needed.
  - Visible faces get a shade from the light (−92, −123, −205) / 256 and are sorted far to near by insertion sort, as in `qb_demo_depth_sort`.
  - Each face is filled as one LINE BF span per row (`qb_demo_line_spans`). `Edge` walks each edge into the row minimum and maximum, and `FillPoly` draws the spans.

File: `internal/wasbas/examples/qb-vector/main.bas`
```basic
'$DIALECT: QB
' qb-vector: a ring of flat-shaded cubes over a synthwave floor (P4c L2b).
' Every frame redraws the sky as LINE ... BF rows recoloured by 55 PALETTE
' calls, a slit sun, a perspective checkerboard that scrolls toward you and
' up to 16 spinning cubes: back faces are culled by their normals, the rest
' sorted far to near and filled as one BF span per row. Keys: + and - set
' the cube count (4-16), Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB FillPoly (col)
DECLARE SUB Edge (x1, y1, x2, y2)
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED qx(3), qy(3), lo(199), hi(199)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM s(255), fv(5, 3), sunw(59), fz(89), vsx(127), vsy(127), ax(2), ay(2), az(2)
DIM fk(47), ff(47), fc(47), ord(47)
DIM fd(47) AS LONG

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' The six faces of a cube (+x, -x, +y, -y, +z, -z), four corners each in
' order around the face; corner i lies at -1 or +1 by bits 1, 2 and 4 of i
FOR f = 0 TO 5
    FOR j = 0 TO 3
        READ fv(f, j)
    NEXT j
NEXT f
' The sun's half widths for rows 50-109, and the floor depth of row 110 + d
FOR i = 0 TO 59
    sunw(i) = CINT(SQR(3600 - (60 - i) * (60 - i)))
NEXT i
FOR d = 4 TO 89
    fz(d) = 4096 \ d
NEXT d

SCREEN 13
' 56-63 the sun, yellow to pink; 64-191 eight cube hues in 16 shades each;
' 192-223 the two floor tiles in 16 distances; 224 the haze; 255 the HUD
FOR j = 0 TO 7
    PALETTE 56 + j, 65536 * (j * 5) + 256& * (56 - j * 7) + 63
NEXT j
FOR h = 0 TO 7
    READ hr, hg, hb
    FOR sh = 0 TO 15
        PALETTE 64 + h * 16 + sh, 65536 * (hb * (sh + 1) \ 16) + 256& * (hg * (sh + 1) \ 16) + hr * (sh + 1) \ 16
    NEXT sh
NEXT h
FOR sh = 0 TO 15
    PALETTE 192 + sh, 65536 * (14 + sh) + 256& * (sh \ 4) + 6 + sh
    PALETTE 208 + sh, 65536 * (40 + sh) + 256& * (4 + sh) + 30 + sh * 2
NEXT sh
PALETTE 224, 65536 * 44 + 256& * 10 + 40
PALETTE 255, &H3F3F3F

detail = 2: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN tick = (tick + 1) AND 1023
    nc = 4 * detail

    ' The sky: 55 colours whose red pulses with a slow sine, two rows each
    pulse = (s((tick * 2) AND 255) + 127) \ 32
    FOR i = 0 TO 54
        PALETTE 1 + i, 65536 * (22 + i * 20 \ 54) + 256& * (2 + i * 6 \ 54) + 6 + i * (40 + pulse) \ 54
    NEXT i
    FOR y = 0 TO 109
        LINE (0, y)-(319, y), 1 + y \ 2, BF
    NEXT y
    ' The sun: a disc of radius 60 on the horizon, cut by slits that widen
    ' toward the horizon and drift down
    FOR i = 0 TO 59
        y = 50 + i
        slit = (y + 256 - tick \ 4) AND 7
        IF slit >= i \ 10 THEN LINE (160 - sunw(i), y)-(160 + sunw(i), y), 56 + i \ 8, BF
    NEXT i
    ' The floor: row 110 + d lies at depth 4096 / d; its tiles are 3 * d
    ' pixels wide, meet at (160, 110) and scroll toward the viewer
    scr = (tick * 8) AND 127
    FOR d = 0 TO 89
        y = 110 + d
        IF d < 4 THEN
            LINE (0, y)-(319, y), 224, BF
        ELSE
            par = ((fz(d) + scr) \ 64) AND 1
            w = d * 3: sh = d \ 6: kk = 160 \ w + 1
            FOR k = -kk TO kk
                odd = (k + 64 + par) AND 1
                IF odd THEN c = 208 + sh ELSE c = 192 + sh
                LINE (160 + k * w, y)-(159 + k * w + w, y), c, BF
            NEXT k
        END IF
    NEXT d

    ' The cubes: centres on a ring of radius 150 at depth 420, bobbing; each
    ' spins about y and x, and its rotated axes (scale 127) are the normals
    nf = 0
    FOR k = 0 TO nc - 1
        an = (tick * 2 + k * 256 \ nc) AND 255
        ccx = 150& * s((an + 64) AND 255) \ 127
        ccz = 420 + 150& * s(an) \ 127
        ccy = -12 + s((tick * 3 + k * 40) AND 255) \ 4
        a = (tick * 3 + k * 37) AND 255: b = (tick * 2 + k * 53) AND 255
        ca = s((a + 64) AND 255): sa = s(a): cb = s((b + 64) AND 255): sb = s(b)
        ax(0) = ca: ay(0) = sa * sb \ 127: az(0) = -sa * cb \ 127
        ax(1) = 0: ay(1) = cb: az(1) = sb
        ax(2) = sa: ay(2) = -ca * sb \ 127: az(2) = ca * cb \ 127
        FOR i = 0 TO 7
            gx = (i AND 1) * 2 - 1: gy = ((i \ 2) AND 1) * 2 - 1: gz = (i \ 4) * 2 - 1
            px& = ccx + (gx * ax(0) + gy * ax(1) + gz * ax(2)) * 28 \ 127
            py& = ccy + (gx * ay(0) + gy * ay(1) + gz * ay(2)) * 28 \ 127
            pz& = ccz + (gx * az(0) + gy * az(1) + gz * az(2)) * 28 \ 127
            vsx(k * 8 + i) = 160 + px& * 200 \ pz&
            vsy(k * 8 + i) = 96 + py& * 200 \ pz&
        NEXT i
        ' A face is visible when its plane faces the eye: n . C < -127 * 28
        FOR f = 0 TO 5
            m = f \ 2: sg = 1 - 2 * (f AND 1)
            nx = sg * ax(m): ny = sg * ay(m): nz = sg * az(m)
            IF CLNG(nx) * ccx + CLNG(ny) * ccy + CLNG(nz) * ccz < -3556 THEN
                lit& = -92& * nx - 123& * ny - 205& * nz
                IF lit& < 0 THEN lit& = 0
                fk(nf) = k: ff(nf) = f
                fd(nf) = CLNG(ccz) * 127 + nz * 28
                fc(nf) = 64 + (k AND 7) * 16 + 2 + lit& * 13 \ 32512
                nf = nf + 1
            END IF
        NEXT f
    NEXT k
    ' Far to near (insertion sort on the depth), then one span per row
    FOR i = 0 TO nf - 1
        ord(i) = i
    NEXT i
    FOR i = 1 TO nf - 1
        j = i
        DO WHILE j > 0
            IF fd(ord(j - 1)) >= fd(ord(j)) THEN EXIT DO
            SWAP ord(j - 1), ord(j)
            j = j - 1
        LOOP
    NEXT i
    FOR i = 0 TO nf - 1
        o = ord(i): b8 = fk(o) * 8: f = ff(o)
        FOR j = 0 TO 3
            qx(j) = vsx(b8 + fv(f, j)): qy(j) = vsy(b8 + fv(f, j))
        NEXT j
        FillPoly fc(o)
    NEXT i
    IF hud THEN DrawHud "cubes", nc
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Vector Cubes: the ring stops."
DATA 1, 3, 7, 5, 0, 2, 6, 4, 2, 3, 7, 6, 0, 1, 5, 4, 4, 5, 7, 6, 0, 1, 3, 2
' The cube hues as 6-bit red, green, blue: pink, sky, gold, green, coral,
' violet, aqua and white
DATA 63, 20, 50, 20, 50, 63, 63, 50, 10, 30, 63, 30
DATA 63, 30, 20, 40, 30, 63, 10, 63, 63, 63, 63, 63

' FillPoly fills the convex quadrilateral qx(), qy() in colour col: every
' edge widens the span of the rows it crosses, then one BF span per row
SUB FillPoly (col)
    ymin = qy(0): ymax = qy(0)
    FOR i = 1 TO 3
        IF qy(i) < ymin THEN ymin = qy(i)
        IF qy(i) > ymax THEN ymax = qy(i)
    NEXT i
    IF ymin < 0 THEN ymin = 0
    IF ymax > 199 THEN ymax = 199
    IF ymin > ymax THEN EXIT SUB
    FOR y = ymin TO ymax
        lo(y) = 32000: hi(y) = -32000
    NEXT y
    FOR i = 0 TO 3
        j = (i + 1) AND 3
        Edge qx(i), qy(i), qx(j), qy(j)
    NEXT i
    FOR y = ymin TO ymax
        IF lo(y) <= hi(y) THEN LINE (lo(y), y)-(hi(y), y), col, BF
    NEXT y
END SUB

' Edge walks the edge from (x1, y1) to (x2, y2) over the rows 0-199 and
' widens lo() and hi() by its x in each row
SUB Edge (x1, y1, x2, y2)
    IF y1 <= y2 THEN
        u1 = x1: v1 = y1: u2 = x2: v2 = y2
    ELSE
        u1 = x2: v1 = y2: u2 = x1: v2 = y1
    END IF
    ys = v1: IF ys < 0 THEN ys = 0
    ye = v2: IF ye > 199 THEN ye = 199
    dy = v2 - v1
    FOR y = ys TO ye
        x = u1
        IF dy > 0 THEN x = u1 + CLNG(u2 - u1) * (y - v1) \ dy
        IF x < lo(y) THEN lo(y) = x
        IF x > hi(y) THEN hi(y) = x
    NEXT y
    IF dy = 0 AND ys <= ye THEN
        IF u2 < lo(ys) THEN lo(ys) = u2
        IF u2 > hi(ys) THEN hi(ys) = u2
    END IF
END SUB

' HandleKey applies one key: + or = and - or _ move the knob within 1-4
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 4 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ##.## Mpx/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (pixels); once 500 ms of TIMER
' have passed it turns the counts into frames and millions per second. A
' negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB
```

Checks on the arithmetic and the geometry:
- **Rotation.**
  - The rotation is Rx(b) · Ry(a). Applied to the unit axes it gives (ca, sa·sb, −sa·cb), (0, cb, sb) and (sa, −ca·sb, ca·cb), all at scale 127. Every product is at most 16,129.
  - A corner offset is at most 3 · 127 · 28 \ 127 = 84.
- **Depth and screen bounds.** The depth is at least 420 − 150 − 84 = 186, so the projected x lies in −20 to 340 and y in 0 to 190. LINE BF clips the x, and `Edge` clips the rows.
- **Visible faces.** A cube shows at most 3 faces, so `nf` is at most 48 = 16 · 3.
- **Shades.** `lit&` is at most 127 · 256 = 32,512, so a shade lies in 2–15.
- **The floor.**
  - kk is at most 160 \ 12 + 1 = 14, so `k * w` is at most 267.
  - `(k + 64 + par) AND 1` and the sun's `(y + 256 - tick \ 4) AND 7` see only non-negative values.
- **The sun's half widths** are SQR of integers. They are integers when exact and irrational otherwise, so CINT never meets an exact .5.

File: `internal/wasbas/examples/qb-vector/meta.json`
```json
{
  "id": "qb-vector",
  "order": 27,
  "tags": ["qbasic", "graphics", "polygons", "demoscene"],
  "title": {
    "en": "Vector Cubes",
    "de": "Vektorwürfel"
  },
  "description": {
    "en": "A QBasic SCREEN 13 demo: a ring of spinning, flat-shaded cubes over a synthwave floor. Every frame culls back faces by their normals, sorts the rest far to near and fills them as LINE spans, under a pulsing PALETTE sky, a slit sun and a checkerboard that scrolls toward you. Keys: + and - change the cube count, Space pauses, H hides the HUD, Esc quits.",
    "de": "Eine QBasic-Demo in SCREEN 13: ein Ring sich drehender, flach schattierter Würfel über einem Synthwave-Boden. Jedes Bild verwirft Rückseiten anhand ihrer Normalen, sortiert den Rest von hinten nach vorn und füllt ihn als LINE-Spannen, unter einem pulsierenden PALETTE-Himmel, einer gestreiften Sonne und einem Schachbrett, das auf dich zuläuft. Tasten: + und - ändern die Zahl der Würfel, Leertaste pausiert, H blendet das HUD aus, Esc beendet."
  }
}
```

File: `internal/wasbas/examples/qb-vector/expect.json`
```json
{"frames": 1, "max_steps": 2000000}
```

- [ ] **Step 8: Generate the goldens and log the L1 steps**

```bash
go test ./internal/wasbas/examples -run 'TestDemos/all/qb-(metaballs|ripples|julia|vector)$' -update -count=1 -v 2>&1 | grep -E 'L1:|--- (PASS|FAIL)|^(ok|FAIL)'
git status --porcelain --untracked-files=all -- internal/wasbas/examples
wc -c internal/wasbas/examples/qb-*/expect.out
```
Expected:
- **Four lines `L1: N steps (limit M), 1 frames`.** The dry run logged these values of N (the run is deterministic):
  - qb-metaballs 24,840,802;
  - qb-ripples 40,461,216;
  - qb-julia 48,900,473;
  - qb-vector 1,303,290.

  More than twice an estimate means stop and report.
- **Five `--- PASS: TestDemos…` lines** (the parent and the four subtests), then `ok`.
- **`git status`** shows ` M internal/wasbas/examples/examples_test.go` and 20 untracked files: `main.bas`, `meta.json`, `expect.json`, `expect.out` and `expect.log` in each of the four new folders. There is no `expect.screen`.
- **`wc -c`** prints `0` for all eight `expect.out` files.
- **If a run ends with `step_limit`:**
  1. Set that demo's `max_steps` to 120000000.
  2. Run this step again.
  3. Continue with Step 9.

- [ ] **Step 9: Set max_steps from the logged steps**

For each of the four demos, compute M = ceil(1.5 × N / 1,000,000) × 1,000,000 from its logged N (CR-L3).
- The planned values, from the dry run, are 38,000,000, 61,000,000, 74,000,000 and 2,000,000.
- If M differs from the planned value, change only that number in the demo's `expect.json`.
- Report N and M for all four demos.

```bash
cat internal/wasbas/examples/qb-*/expect.json
```
Expected: eight one-line files, each `{"frames": 1, "max_steps": M}`. The four L2a files are unchanged.

- [ ] **Step 10: Review the frames with qbshot**

```bash
go build -o C:/disposable/wasbas/p4c/wasbas-dev.exe ./cmd/wasbas-dev
mkdir -p C:/disposable/wasbas/p4c/qbshots
for d in qb-metaballs:40 qb-ripples:60 qb-julia:40 qb-vector:40; do id=${d%%:*}; C:/disposable/wasbas/p4c/wasbas-dev.exe qbshot --steps 10000000000 --frames ${d##*:} internal/wasbas/examples/$id C:/disposable/wasbas/p4c/qbshots/$id.png || echo "FAIL $id"; done
```
Expected: four lines `C:/disposable/wasbas/p4c/qbshots/<id>.png 320x200 hash <16 hex> stop frame_limit`, and no `FAIL`.

Open each PNG with the Read tool.
- **qb-metaballs (frame 40):**
  - a dark navy to indigo background with lighter halos around the blobs;
  - four blobs with light blue to white glowing rims and molten red, orange and pink insides, two of them possibly merged;
  - HUD rows 1 and 2: `60.0 fps  3.84 Mpx/s` and `balls 4  +/- Space H Esc`.
- **qb-ripples (frame 60):**
  - blue water, lighter toward the bottom, with a faint row shimmer;
  - eight expanding rings from rain drops, the oldest about 40 pixels wide;
  - two V-shaped wakes behind the swimmers;
  - light and dark crests on the wave fronts;
  - HUD row 2: `cell size 1`.
- **qb-julia (frame 40):**
  - c is near −0.787 − 0.05i, inside the period-2 bulb, so the set is a connected, basilica-like chain of dark blue-black blobs centred on the screen;
  - the outside is in banded wheel colours that get denser toward the set;
  - the picture looks the same after a half turn about the centre;
  - HUD row 1 reads `60.0 fps` with a `Miter/s` value; row 2 reads `iterations 16`.
- **qb-vector (frame 40):**
  - an indigo to pink sky and a yellow-to-pink sun cut by horizontal slits on the horizon;
  - a purple and magenta checkerboard floor in perspective, hazy at the horizon;
  - eight cubes in a ring, in eight hues, each showing up to three flat-shaded faces with brighter faces toward the upper left;
  - nearer cubes are larger and drawn over farther ones;
  - HUD row 2: `cubes 8`.

**On a mismatch,** fix the demo and run Steps 8–10 again. If the fault is in a prelude module, stop and report.

- [ ] **Step 11: Measure the frame time in Node wasm**

This uses `C:/disposable/wasbas/p4c/frame-time.mjs` from Task L2a Step 11. If it is missing, write it again from that step.

```bash
node C:/disposable/wasbas/p4c/frame-time.mjs C:/disposable/wasbas/p4c/wasbas-dev.exe qb-metaballs qb-ripples qb-julia qb-vector
```
Expected:
- Four lines `qb-<id>: X.XX ms per frame (stop frame_limit)`, each at most `8.00`.
- The dry run measured 2.47, 2.62, 3.31 and 1.05 ms.
- The Julia value covers its costliest region, because c starts in the period-2 bulb and moves only about 10° in 121 frames.
- **A value above 8 ms:** lower that demo's `detail = …` default by one, run Steps 8–11 again for it, and report.

- [ ] **Step 12: Run the tests and see them pass**

```bash
go test ./internal/wasbas/examples -count=1 -v 2>&1 | grep -E -- '--- (PASS|FAIL): TestDemos/all/qb-|demos in|^(ok|FAIL|--- FAIL)'
gofmt -l internal/wasbas/examples
```
Expected:
- Eight lines `--- PASS: TestDemos/all/qb-<id> (X.XXs)`, each at most 3 s. Report the eight durations.
- One line with `27 demos in`, then `ok`.
- `gofmt` prints nothing.

- [ ] **Step 13: Run the Node suite**

```bash
npm run test:wasbas
```
Expected:
- `wasbas: 431 cases, 2659 runs, 27 demos OK`.
- **A difference:** follow the failure policy.

- [ ] **Step 14: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- The report must not say `partial: true` or `truncated: true`. If it does, run it again.
- **Changed declaration:** `pendingDemos` in `examples_test.go`.
- **The 20 demo files** appear at most as file-level changes.
- **Changes outside these paths** belong to other sessions. Leave them alone.

- [ ] **Step 15: Commit**

```bash
e=internal/wasbas/examples
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB gallery demos Metaballs, Rain Pond, Julia Morph and Vector Cubes" -- $e/examples_test.go \
  $e/qb-metaballs/main.bas $e/qb-metaballs/meta.json $e/qb-metaballs/expect.json $e/qb-metaballs/expect.out $e/qb-metaballs/expect.log \
  $e/qb-ripples/main.bas $e/qb-ripples/meta.json $e/qb-ripples/expect.json $e/qb-ripples/expect.out $e/qb-ripples/expect.log \
  $e/qb-julia/main.bas $e/qb-julia/meta.json $e/qb-julia/expect.json $e/qb-julia/expect.out $e/qb-julia/expect.log \
  $e/qb-vector/main.bas $e/qb-vector/meta.json $e/qb-vector/expect.json $e/qb-vector/expect.out $e/qb-vector/expect.log
```
Expected: one commit on main with exactly 21 paths: `examples_test.go` and five files in each of the four folders.

**Manual acceptance (for the user, after deployment; not a plan step).** This is the §2 exit 4 browser check (CR-L1).
1. Open each of the eight demos from the WasBas gallery.
2. Read the HUD after a few seconds. Each demo should show at least 50 fps at its default knob, and normally the display rate.
3. Press `+` until the knob is at its top. Only `qb-julia` (cap 32) and `qb-ripples` are expected to come near the limit on a slow machine.
4. Check that Space, H and Esc work, and that Starlight and Tunnel Run play music without stutter.

---

### Task L3: QB topics, IDE words, developer and agent docs, handbook pages and the full build

Batch 13, after L2b (CR-L6). L3 changes no compiler code. The only code edits are:
- the three reference topics;
- the `"wait"` word in `qbwords.Statements()`, whose only caller is `manual.ExpectedNames`;
- the QB word list of the IDE tokenizer;
- the screenshot harness, which now captures QB frames (§F.10, CR-G2 note).

Everything else is documentation. The task ends with `"coverage": "complete"` and a fresh full handbook build (§2 exit 7, P4b-23).

**Erratum to this part's header.** The L3 file list there names `internal/wasbas/manual/run.go`. It does not change, because `ExpectedNames` already reads `qbwords.Statements()` (E3). L3 also changes these files, which the header does not name:
- `scripts/wasbas/test-editor-unit.mjs`
- `scripts/wasbas-manual/shot.html`
- `documentation/wasbas-manual/en/23-screen.md`

**Files:**
- Modify: `internal/wasbas/reference/topics_qb.go`, `internal/wasbas/reference/reference_test.go`
- Modify: `internal/wasbas/qbwords/qbwords.go`
- Modify: `ui/js/desktop/apps/wasbas/wasbas-lang.js`, `scripts/wasbas/test-editor-unit.mjs`
- Modify: `prompts/tools_manuals/wasbas.md`, `documentation/wasbas.md`
- Modify: `scripts/wasbas-manual/shot.html`
- Modify: `documentation/wasbas-manual/manual.json`, `documentation/wasbas-manual/en/02-ide.md`, `documentation/wasbas-manual/en/23-screen.md`
- Modify: `documentation/wasbas-manual/en/ref/{c,d,e,f,i,k,l,o,p,r,s,w}.md`
- Modify: `documentation/wasbas-manual/en/appendix/{a-compile-errors,b-runtime-errors,e-differences}.md`
- Generate: `ui/wasbas-manual/` (HTML, examples, index, screenshots, PDF, `build.json`)

**Minimal tests** (§12 L3 "as E3"):
- `TestTopics` and `TestTopicExamplesRun`, plus the `TestSearch*`/`TestHitJSON` pins;
- the editor unit script, which gains one check;
- the agent manual tests;
- manual `TestCoverage` (complete), `TestExamples`, `TestFresh` and `TestHashPin` after the full build.

No new Go test. No package-tree run: L2b ran `./internal/wasbas/examples` and `npm run test:wasbas` just before, and L3 touches no compiler path.

- [ ] **Step 1: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Statements" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "qbTopics" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestTopics" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "QB_WORDS" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "shoot" --direction upstream --repo .
```
Expected:
- **`Statements`:** LOW, with one caller, `ExpectedNames` (`internal/wasbas/manual/run.go`). Pick the `qbwords` symbol if the name is ambiguous.
- **`qbTopics`:** LOW or UNKNOWN. The only reader is the `topics` list of the `reference` package.
- **`TestTopics`:** no callers.
- **`QB_WORDS` and `shoot`:** probably UNKNOWN, because they are inline JS and an HTML script. Confirm with:
  ```bash
  git grep -n "QB_WORDS" -- ui scripts
  git grep -n "wbmShot\|shoot(" -- scripts/wasbas-manual
  ```
  Expected: `QB_WORDS` appears only in `wasbas-lang.js`. `shoot` appears only in `shot.html`, and `wbmShot` in `shot.html` and `screenshots.mjs`.
- **Any HIGH or CRITICAL result:** stop and report.

- [ ] **Step 2: Write the failing tests**

Edit: `internal/wasbas/reference/reference_test.go`
Old:
```go
		"classes", "properties", "enums", "lambdas", "generics", "for-each", "exceptions", "qb", "on-error"}
```
New:
```go
		"classes", "properties", "enums", "lambdas", "generics", "for-each", "exceptions", "qb", "on-error",
		"qb-graphics", "qb-sound", "qb-files"}
```

Edit: `scripts/wasbas/test-editor-unit.mjs`
Old:
```js
  assert.deepEqual(tokens(PARSER, ['SWAP a, b']), ['variableName:SWAP', 'variableName:a', 'punctuation:,', 'variableName:b']);
});
```
New:
```js
  assert.deepEqual(tokens(PARSER, ['SWAP a, b']), ['variableName:SWAP', 'variableName:a', 'punctuation:,', 'variableName:b']);
});

check('tokenizer: the P4c QB words WAIT, PLAY and KILL are keywords in a QB file', () => {
  assert.deepEqual(tokens(PARSER, ["'$DIALECT: QB", 'WAIT &H3DA, 8', 'PLAY "C"', 'KILL f$']), [
    "meta:'$DIALECT: QB",
    'keyword:WAIT', 'number:&H3DA', 'punctuation:,', 'number:8',
    'keyword:PLAY', 'string:"C"',
    'keyword:KILL', 'variableName:f$',
  ]);
});
```

```bash
go test ./internal/wasbas/reference -run '(?i)(TestTopics|TestTopicExamplesRun)' -count=1
node scripts/wasbas/test-editor-unit.mjs
```
Expected:
- **Go:** FAIL with `30 topics, want 33`.
- **Node:** `1 of 25 checks failed`. The new check reports `variableName:WAIT` where it wants `keyword:WAIT`.

- [ ] **Step 3: Add the three QB topics**

Edit: `internal/wasbas/reference/topics_qb.go`
Old:
```go
// qbTopics are the P4b QB topics (P4b Part 0 section 11), in reference order
```
New:
```go
// qbTopics are the QB topics of P4b and P4c (Part 0 section 11), in reference order
```

Edit: `internal/wasbas/reference/topics_qb.go`
Old:
```go
PRINT "error"; ERR; "near line"; ERL
RESUME NEXT
`,
	},
}
```
New:
```go
PRINT "error"; ERR; "near line"; ERL
RESUME NEXT
`,
	},
	{
		ID:       "qb-graphics",
		Title:    "QB graphics",
		Keywords: []string{"SCREEN", "PSET", "PRESET", "LINE", "CIRCLE", "PAINT", "DRAW", "PALETTE", "POINT", "WAIT"},
		Body: "SCREEN m opens a QB graphics screen: 1 (320x200, 4 colours), 2 (640x200, 2), 7 (320x200, 16), 9 (640x350, 16), 12 (640x480, 16) or 13 (320x200, 256). Each SCREEN starts fresh, and SCREEN 0 shows the text console again.\n" +
			"PSET (x, y), c and PRESET set a point, LINE (x1, y1)-(x2, y2), c[, B|BF][, style] draws a line or box, CIRCLE (x, y), r[, c[, start, end[, aspect]]] a circle or arc (radians), PAINT (x, y), c[, border] fills a 4-connected area, and DRAW \"U10 R10 D10 L10\" moves a pen. STEP (dx, dy) counts from the last point. Coordinates round like CINT; a colour outside the mode raises error 5.\n" +
			"POINT(x, y) reads a palette index, or -1 off the screen. PALETTE attr, 65536 * b + 256 * g + r sets a colour from parts 0 to 63, PALETTE alone restores the default, and pixels already drawn change colour too.\n" +
			"PRINT, CLS, COLOR and LOCATE draw text on the graphics screen; INPUT shows the text console while it waits. WAIT &H3DA, 8 shows the frame and waits for the next one, like Flip. VIEW, WINDOW, PCOPY and graphics GET/PUT give WB4105.",
		Example: `'$DIALECT: QB
' Draw in SCREEN 13, read pixels back with POINT, then report on the console
SCREEN 13
LINE (10, 10)-(100, 60), 4, B
CIRCLE (160, 100), 40, 14
PAINT (160, 100), 1, 14
PSET (5, 5), 2
a% = POINT(10, 10): b% = POINT(160, 100): c% = POINT(5, 5): d% = POINT(400, 0)
SCREEN 0
PRINT "box"; a%; "disc"; b%; "point"; c%; "outside"; d%
`,
	},
	{
		ID:       "qb-sound",
		Title:    "QB sound and music",
		Keywords: []string{"SOUND", "PLAY", "MML", "MB", "MF"},
		Body: "SOUND freq, ticks plays a tone. A tick is 1/18.2 s, so SOUND 440, 18.2 lasts one second. freq is 37 to 20000 Hz (higher is silence) and ticks 0 to 65535, else error 5.\n" +
			"PLAY \"...\" plays QBasic music strings: notes A to G with # or + (sharp) and - (flat) and an optional length (C8), Pn a pause, N0 to N84 a note number, O0 to O6 or < and > the octave, L1 to L64 the default length, T32 to T255 the tempo in quarter notes per minute, and a dot for 1.5 times the length. MN, ML and MS sound 7/8, all or 3/4 of a note. Defaults: T120 L4 O4 MN MF. O3 C is middle C and N46 is 440 Hz. Spaces are skipped and lower case works.\n" +
			"In MF mode PLAY waits until its own notes end; after MB it returns at once and the notes play in the background, so a game keeps drawing. The settings last for the whole run, and SOUND follows MB and MF too. X, = and unknown letters raise error 5, and so does a note longer than one hour. ON PLAY and PLAY ON give WB4104, PLAY(n) WB4001. The default dialect has Sound freq, ms, wave instead (topic sound).",
		Example: `'$DIALECT: QB
' PLAY waits for its notes in MF mode; after MB it returns at once
t0 = TIMER
PLAY "T120 L4 O3 C D E"
PRINT "three quarter notes take"; CLNG((TIMER - t0) * 1000); "ms"
t0 = TIMER
SOUND 440, 18.2
PRINT "SOUND 440, 18.2 takes"; CLNG((TIMER - t0) * 1000); "ms"
t0 = TIMER
PLAY "MB L8 C E G > C"
PRINT "in the background it takes"; CLNG((TIMER - t0) * 1000); "ms"
`,
	},
	{
		ID:       "qb-files",
		Title:    "QB files and saved data",
		Keywords: []string{"OPEN", "CLOSE", "PRINT #", "WRITE #", "INPUT #", "LINE INPUT #", "EOF", "LOF", "FREEFILE", "KILL", "SaveData", "LoadData", "DeleteData"},
		Body: "OPEN f$ FOR INPUT, OUTPUT or APPEND AS #n opens a text file under a number from 1 to 255; FREEFILE gives a free one. CLOSE #n closes one file and CLOSE alone all. PRINT #n, WRITE #n, INPUT #n and LINE INPUT #n write and read like their console forms; the comma after #n is required. EOF(n) is -1 at the end of an INPUT file, LOF(n) is the length in characters, and KILL f$ deletes a file.\n" +
			"Files live in the program's store, not on a disk: a name has 1 to 64 letters, digits, _, - and . (not first), no folders, and any case. A project has one store of up to 1,048,576 characters. The IDE saves it with the project; headless runs start with an empty store. Writes count when the file is closed or the program ends.\n" +
			"SaveData key$, value$, LoadData(key$) and DeleteData key$ keep single values in the same store, in both dialects; LoadData gives \"\" for a missing key. Errors: 52 bad number, 53 not found, 54 wrong mode, 55 already open, 61 store full, 62 past the end, 64 bad name, 67 no free number. RANDOM, BINARY, GET #, PUT # and FIELD give WB4102.",
		Example: `'$DIALECT: QB
' Write a file, append to it, then read it back line by line
OPEN "notes.txt" FOR OUTPUT AS #1
PRINT #1, "first"
WRITE #1, "second", 2
CLOSE #1
OPEN "notes.txt" FOR APPEND AS #1
PRINT #1, "third"
CLOSE #1
OPEN "notes.txt" FOR INPUT AS #1
PRINT "length" + STR$(LOF(1))
DO WHILE NOT EOF(1)
    LINE INPUT #1, l$
    PRINT l$
LOOP
CLOSE #1
KILL "notes.txt"
`,
	},
}
```

```bash
gofmt -w internal/wasbas/reference/topics_qb.go
go test ./internal/wasbas/reference -run '(?i)(TestTopics|TestTopicExamplesRun|TestSearch|TestHitJSON)' -count=1
```
Expected:
- `ok  aurago/internal/wasbas/reference`.
- My counts of the three bodies are about 1040, 1025 and 1046 characters.
- **A body over 1200:** shorten its last paragraph.
- **A failure in `TestTopicExamplesRun/qb-*`:** fix the example, not the rule. Its stdout must not be empty, and the qb-files example prints `length 23`.

- [ ] **Step 4: Add WAIT to the QB statement words (CR-L7)**

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	out = append(out, "screen", "pset", "preset", "circle", "paint", "draw", "palette") // P4c F2
```
New:
```go
	out = append(out, "screen", "pset", "preset", "circle", "paint", "draw", "palette") // P4c F2
	out = append(out, "wait")
```

```bash
gofmt -l internal/wasbas/qbwords
go vet ./internal/wasbas/qbwords
```
Expected: no output from either command.

- [ ] **Step 5: Highlight the P4c QB words in the IDE**

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
    // The QB statement words of qbwords.Statements (P4b §4.1). They are keywords only in a file whose line 1 is the
    // '$DIALECT: QB metacommand (source.DetectDialect); a project-wide "dialect": "qb" does not reach the tokenizer.
    const QB_WORDS = new Set(['resume', 'error', 'defint', 'deflng', 'defsng', 'defdbl', 'defstr', 'def', 'declare',
        'common', 'swap', 'mid$', 'write', 'system', 'key']);
```
New:
```js
    // The QB statement words of qbwords.Statements (P4b §4.1, plus the P4c graphics, sound, file and WAIT words). They
    // are keywords only in a file whose line 1 is the '$DIALECT: QB metacommand (source.DetectDialect); a project-wide
    // "dialect": "qb" does not reach the tokenizer.
    const QB_WORDS = new Set(['resume', 'error', 'defint', 'deflng', 'defsng', 'defdbl', 'defstr', 'def', 'declare',
        'common', 'swap', 'mid$', 'write', 'system', 'key', 'sound', 'play', 'screen', 'pset', 'preset', 'circle',
        'paint', 'draw', 'palette', 'open', 'close', 'kill', 'wait']);
```

```bash
node scripts/wasbas/test-editor-unit.mjs
```
Expected: `wasbas editor unit: 25 checks OK`.

- [ ] **Step 6: Update the agent manual**

Edit: `prompts/tools_manuals/wasbas.md`
Old:
```markdown
When unsure whether a statement or builtin exists, ask `docs`. Its topics include `graphics`, `game-loop`, `sound`, `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each`, `exceptions`, `qb` and `on-error`.
```
New:
```markdown
When unsure whether a statement or builtin exists, ask `docs`. Its topics include `graphics`, `game-loop`, `sound`, `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each`, `exceptions`, `qb`, `on-error`, `qb-graphics`, `qb-sound` and `qb-files`.
```

Edit: `prompts/tools_manuals/wasbas.md`
Old:
```markdown
- Not in this version: `SCREEN`, `PSET`, `PLAY`, `OPEN` and the other graphics, sound and file statements (WB4001). Hardware, DOS, event trapping and `LPRINT` are WB4101 to WB4108.
```
New:
```markdown
- Graphics: `SCREEN 13` (also 1, 2, 7, 9, 12), `PSET`, `PRESET`, `LINE`, `CIRCLE`, `PAINT`, `DRAW`, `PALETTE` and `POINT(x, y)` with palette indexes; `PRINT` draws text there. `WAIT &H3DA, 8` shows the frame and waits like `Flip`, so `frames` counts it.
- Sound: `SOUND freq, ticks` (18.2 ticks per second) and `PLAY "T120 L8 CDE"`; `MB` plays in the background.
- Files: `OPEN f$ FOR INPUT|OUTPUT|APPEND AS #1`, `PRINT #1,`, `WRITE #1,`, `INPUT #1,`, `LINE INPUT #1,`, `EOF(1)`, `LOF(1)`, `FREEFILE`, `CLOSE`, `KILL`. Files live in the project's store; a headless `run` starts with it empty.
- Not supported: `RANDOM`/`BINARY` files, `GET #`, `PUT #`, `FIELD` (WB4102); `VIEW`, `WINDOW`, `PCOPY`, screen pages (WB4105). Hardware, DOS, event trapping and `LPRINT` are WB4101 to WB4108.
```

Edit: `prompts/tools_manuals/wasbas.md`
Old:
```markdown
- **Sound:** `LoadSound`, `PlaySound`, `StopSound`, `FreeSound`, `Sound freq, ms, wave`, `Beep`.
```
New:
```markdown
- **Sound:** `LoadSound`, `PlaySound`, `StopSound`, `FreeSound`, `Sound freq, ms, wave`, `Beep`.
- **Saved data:** `SaveData key, value`, `LoadData(key)` ("" when missing) and `DeleteData key` keep text in the project's store between IDE runs. A headless `run` starts with an empty store.
```

```bash
go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync)' -count=1
```
Expected: `ok  aurago/internal/agent`. The JSON examples are unchanged, so there are still at least 5.

- [ ] **Step 7: Update the developer docs**

Edit: `documentation/wasbas.md`
Old:
```markdown
  - P4c adds `SCREEN` modes, `PLAY`, `DRAW`, `PAINT`, storage-backed `OPEN`, gallery demo 20, at least 30 `qbc_` programs and at least 400 conformance programs.
```
New:
```markdown
  - P4c adds QBasic graphics (`SCREEN` modes, `LINE`, `CIRCLE`, `PAINT`, `DRAW`, `PALETTE`, `POINT`, the `WAIT &H3DA, 8` frame sync), sound (`SOUND`, `PLAY`) and text files in a per-project store (`OPEN`, `SaveData`). It also adds eight SCREEN 13 gallery demos, 20 to 27: Starlight, Neon Plasma, Inferno, Tunnel Run, Metaballs, Rain Pond, Julia Morph and Vector Cubes. The corpus grows to 31 `qbc_` programs and 400 programs outside `qbc_` (see QB screen, sound and files below).
```

Edit: `documentation/wasbas.md`
Old:
```markdown
    - WB4001 for the statements that P4c brings.
```
New:
```markdown
    - WB4102 for the file forms WasBas lacks (`RANDOM`, `BINARY`, `GET #`, `FIELD`, `LOC`, `MKI$` …);
    - WB4105 for the graphics forms WasBas lacks (`VIEW`, `WINDOW`, `PCOPY`, `PMAP`, graphics `GET`/`PUT`).
```

Edit: `documentation/wasbas.md`
Old:
```markdown
- **IDE.** `wasbas-lang.js` highlights the QB statement words as keywords when line 1 of the file is `'$DIALECT: QB`. A project-wide `"dialect": "qb"` does not reach the tokenizer.

### Number formatting
```
New:
```markdown
- **IDE.** `wasbas-lang.js` highlights the QB statement words as keywords when line 1 of the file is `'$DIALECT: QB`. A project-wide `"dialect": "qb"` does not reach the tokenizer.

### QB screen, sound and files (P4c)

P4c adds QBasic's graphics, sound and file statements to QB files. For programmers, they are described in the reference topics `qb-graphics`, `qb-sound` and `qb-files` and in the handbook. This section covers how they are built.

- **Statements become prelude calls.**
  - The parser turns these words into `ast.QBCallStmt` nodes:
    - `SCREEN`, `PSET`, `PRESET`, `LINE`, `CIRCLE`, `PAINT`, `DRAW`, `PALETTE` and `WAIT &H3DA, 8` (`parser/qb_gfx.go`);
    - `SOUND` and `PLAY` (`parser/qb_sound.go`).
  - Each node is a call of a private procedure of the prelude module `qbscreen` or `qbsound`. An omitted argument becomes a constant.
  - Sema (`sema/qb_gfx.go`) checks the call against the procedure, and lowering uses the user-call path.
  - `File.QBNeeds` includes only the modules a program uses.
  - `POINT(x, y)` is the QB-only builtin `Point`, bound to `qbscreen.__QbPoint`.
- **The QB screen.**
  - `prelude/qbscreen.bas` keeps a framebuffer of palette indexes and draws everything in BASIC:
    - modes 1, 2, 7, 9, 12 and 13;
    - LINE, CIRCLE, PAINT, DRAW and PALETTE;
    - an original 8 by 8 font and text in graphics modes. `lower/qb_redirect.go` sends `PRINT`, `CLS`, `COLOR` and `LOCATE` of a QB file there.
  - The intrinsics `__PixSet` and `__PixGet` keep PSET and POINT cheap.
- **Presenting.**
  - `__QbFlush` presents a changed frame through host row 79, `wb_gfx.qb_present`:
    - `qb-screen.js` in the browser and Node;
    - `Result.QBFrame` and `Result.PixelHash` in Go.
  - `WAIT &H3DA, 8` flushes and then calls `Flip`, so it counts as a frame.
  - The export `wb_qb_flush` lets a host flush.
    - The runner flushes at yields only until the first Flip, then once at exit, except after a trap.
    - `R.createQbDevice` draws frames on a canvas that `.wb-qb` stretches to a 4:3 box.
    - While `INPUT` waits, the text console shows instead.
- **Sound.** `prelude/qbsound.bas` turns ticks and music strings into tones. In MF mode it waits with `Sleep`. Its settings last for the run.
- **Files and the store.**
  - The program store `{version, data, files}` is defined in `host/storage.go`: the name rule and a quota of 1,048,576 UTF-16 units.
  - Both hosts keep it in memory: `host/files.go` and `interp/storage.go` in Go, `storage.js` in JS.
  - Host rows 80–92 (`wb_io.*`) serve these synchronously:
    - `OPEN` and `CLOSE`;
    - the `#` forms of `PRINT`, `WRITE`, `INPUT` and `LINE INPUT`;
    - `EOF`, `LOF`, `FREEFILE` and `KILL`;
    - `SaveData`, `LoadData` and `DeleteData` (both dialects).
  - A writer commits at `CLOSE` and at the end of the run.
- **Saving** (`internal/server/wasbas_save.go`).
  - **The route.** `GET /api/wasbas/save?root=WasBas/<name>` returns the store of a project, and `PUT` replaces it (204). The file is `<project>/.wasbas/save/store.json`.
  - **The gates.** GET is a desktop read, and PUT is a desktop write, so a read-only desktop refuses it.
  - **The answers:**
    - 400 `bad_path`, `invalid_json` or `invalid_store`;
    - 403, 404 and 405;
    - 409 for a damaged file;
    - 413 `too_large`;
    - 500.
  - **The flow.** The IDE loads the store before a run. The runner posts `wb:store` at most every 500 ms and at exit, and the IDE saves it. A failed save shows the console hint `wasbas.run.store_failed`.
- **Known limits.**
  - **Lost changes.** Up to 500 ms of the last changes are lost when the runner page is replaced during a run: Stop of a release loop that never yields, closing the window, or a new run.
  - **Lone surrogates** become U+FFFD on the server.
  - **A damaged `store.json`** answers 409. Runs then start empty until the file is fixed or deleted.
  - **A linked `.wasbas` folder** gives the empty store, and PUT answers 404.
  - **Stale files.** A stale `.store-*.tmp` is ignored, and the project loader skips `.wasbas`.
  - **Empty starts.** Example previews and headless, agent and conformance runs start with an empty store.
- **Tests.**
  - **Pixel hashes.** A conformance `.pix` file pins the pixel hash of the final frame; `-update-pix` writes it. `wasbas-dev qbshot` writes a PNG of a program's last frame.
  - **Groups.** The new groups are `qb_gfx_*`, `qb_sound_*`, `qb_file_*`, `qb_demo_*` and `io_save_*`, and there are 31 `qbc_` programs.
  - **Counts.** `TestCorpusCounts` pins at least 400 programs outside `qbc_`.
- **Demos.**
  - Gallery demos 20 to 27 are SCREEN 13 QB demos: Starlight, Neon Plasma, Inferno, Tunnel Run, Metaballs, Rain Pond, Julia Morph and Vector Cubes.
  - Each redraws the whole screen every frame from Integer/Long tables and syncs with one `WAIT &H3DA, 8`. Its HUD shows fps and Mpx/s or Miter/s, and H toggles it.
  - `expect.json` sets `frames: 1` and a `max_steps` up to `maxDemoSteps` (120M).
  - In a Node release build, a frame takes about 1 to 3.5 ms.

### Number formatting
```

- [ ] **Step 8: Let the screenshot harness capture QB frames (§F.10, CR-G2 note)**

Edit: `scripts/wasbas-manual/shot.html`
Old:
```html
<script src="/js/wasbas/runtime/audio.js"></script>
<script src="/js/wasbas/runtime/screen-view.js"></script>
```
New:
```html
<script src="/js/wasbas/runtime/audio.js"></script>
<script src="/js/wasbas/runtime/qb-screen.js"></script>
<script src="/js/wasbas/runtime/storage.js"></script>
<script src="/js/wasbas/runtime/screen-view.js"></script>
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
//   - a canvas device whose clock is the virtual one, and a silent audio device;
```
New:
```js
//   - a canvas device whose clock is the virtual one, and a silent audio device;
//   - a second canvas for QB frames (R.createQbDevice, P4c G1); a QB example is shot from that canvas;
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const device = R.createCanvasDevice(canvas);
```
New:
```js
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const device = R.createCanvasDevice(canvas);
    // QB examples (SCREEN 1 to 13) present on their own canvas, at the size of the mode (P4c F.7, G1).
    const qbCanvas = document.createElement('canvas');
    document.body.appendChild(qbCanvas);
    const qbDevice = R.createQbDevice(qbCanvas);
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
      gfxDevice: device,
      audioDevice: audio,
```
New:
```js
      gfxDevice: device,
      qbDevice: qbDevice,
      audioDevice: audio,
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
      if (!g || !g.open) throw new Error('the program never opened the graphics screen');
      if (limit && g.frames !== frames) throw new Error('the frame limit hit after frame ' + g.frames + ' instead of ' + frames);
      const url = canvas.toDataURL('image/png');
      return {
        ok: true,
        png: url.slice(url.indexOf(',') + 1),
        width: canvas.width,
        height: canvas.height,
        frames: g.frames,
```
New:
```js
      // A QB program is shot from its last QB frame: WAIT presented it, or the runner's exit flush did (G1).
      const qb = !!(host && host.qbScreen && host.qbScreen.w > 0);
      if (!qb && (!g || !g.open)) throw new Error('the program never opened the graphics screen');
      if (limit && g.frames !== frames) throw new Error('the frame limit hit after frame ' + g.frames + ' instead of ' + frames);
      const shown = qb ? qbCanvas : canvas;
      const url = shown.toDataURL('image/png');
      return {
        ok: true,
        png: url.slice(url.indexOf(',') + 1),
        width: shown.width,
        height: shown.height,
        frames: g ? g.frames : 0,
```

Edit: `scripts/wasbas-manual/shot.html`
Old:
```js
      if (!exit) session.handle({ type: 'wb:stop', runId: RUN_ID });
      canvas.remove();
```
New:
```js
      if (!exit) session.handle({ type: 'wb:stop', runId: RUN_ID });
      canvas.remove();
      qbCanvas.remove();
```

No test runs in this step. The full build in Step 15 exercises the harness.

- [ ] **Step 9: Switch the handbook to P4c and complete coverage**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
  "language": "WasBas P4b",
  "coverage": "partial",
```
New:
```json
  "language": "WasBas P4c",
  "coverage": "complete",
```

- [ ] **Step 10: Generate the handbook HTML (coverage check)**

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected: the build exits 0.

- [ ] **Step 11: Run TestCoverage and see it fail**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestCoverage)' -count=1 2>&1 | grep -c 'no handbook entry for'
go test ./internal/wasbas/manual -run '(?i)(TestCoverage)' -count=1 2>&1 | grep 'no handbook entry for' | sed 's/.*entry for //' | sort | tr '\n' ' '
```
Expected:
- **First command:** `18`.
- **Second command:** `close deletedata draw eof freefile kill loaddata lof open paint palette play point preset savedata wait wb4102 wb4105`.
- **A different list:** an earlier part added or dropped a name. Add an entry for each extra name in the style of Step 12. Report the difference.

- [ ] **Step 12: Write the reference entries**

Each new entry follows the handbook entry rules:
- QB-only words use `*Statement*` or `*Function*` and a syntax box, like `Erl` and `Swap`.
- The storage builtins of both dialects use `{{signatures}}`.
- Expected outputs avoid trailing spaces, so a number that ends a line is printed with `STR$`.

Edit: `documentation/wasbas-manual/en/ref/c.md`
Old:
````markdown
## Cls {#ref-cls}
````
New:
````markdown
## Close {#ref-close}

*Statement*

```syntax
Close
Close [#]*n* [, [#]*n*]...
```

In QB mode, closes the files that [[Open]] opened under the numbers *n*. `CLOSE` with no number, or `CLOSE 0`, closes
every open file.

#### Parameters
- *n* — a file number from 1 to 255. The `#` is optional.

#### Errors
- None. A number that is not open, or that lies outside 1 to 255, is ignored.

#### Remarks
- What the program wrote to a file counts in the store when the file is closed. The end of the program closes every
  file.
- After `CLOSE`, the number is free again for [[Open]] and [[FreeFile]].

#### Example
```basic
'$DIALECT: QB
' CLOSE frees number 1, so OPEN can use it again
OPEN "a.txt" FOR OUTPUT AS #1
PRINT #1, "one"
CLOSE #1
OPEN "a.txt" FOR INPUT AS #1
LINE INPUT #1, s$
CLOSE
PRINT s$
```
```output
one
```

#### See also
[[Open]] · [[FreeFile]] · [[Kill]] · [[differences]]

## Cls {#ref-cls}
````

Edit: `documentation/wasbas-manual/en/ref/c.md`
Old:
````markdown
#### See also
[[Ellipse]] · [[Rect]] · [[Triangle]] · [[RGB]] · [[drawing-commands]]
````
New:
````markdown
#### QB mode
```syntax
Circle [Step] (*x*, *y*), *radius* [, [*color*] [, [*start*] [, [*end*] [, *aspect*]]]]
```
In a QB file, `CIRCLE` draws an outline on the screen of [[Screen]] in a palette colour.
- *start* and *end* are angles in radians, counter-clockwise from the right. A negative angle also draws a line from
  the centre to the arc.
- *aspect* is the height divided by the width. The default makes a round circle on a 4:3 screen, 5/6 in SCREEN 13.
- A negative radius or aspect raises [[rt5]]. The example of [[Screen]] draws a circle and an arc.

#### See also
[[Ellipse]] · [[Rect]] · [[Triangle]] · [[RGB]] · [[drawing-commands]]
````

Edit: `documentation/wasbas-manual/en/ref/d.md`
Old:
````markdown
## DeltaTime {#ref-deltatime}
````
New:
````markdown
## DeleteData {#ref-deletedata}

{{signatures DeleteData}}

Removes *key* and its value from the program's store. A key that is not there is no error.

#### Parameters
- *key* — the name of the value, 1 to 64 characters.

#### Errors
- Runtime error 5 (Illegal function call) when *key* is empty or longer than 64 characters. See [[rt5]].

#### Remarks
- [[SaveData]] stores a value and [[LoadData]] reads it. All three work in both dialects.

#### Example
```basic
' After DeleteData, LoadData gives an empty String
SaveData "name", "Ada"
DeleteData "name"
Print "[" & LoadData("name") & "]"
```
```output
[]
```

#### See also
[[SaveData]] · [[LoadData]]

## DeltaTime {#ref-deltatime}
````

Edit: `documentation/wasbas-manual/en/ref/d.md`
Old:
````markdown
## DrawImage {#ref-drawimage}
````
New:
````markdown
## Draw {#ref-draw}

*Statement*

```syntax
Draw *commands*
```

In QB mode, draws lines with the pen commands in the string *commands*. The pen starts at the last point of the
graphics screen.

#### Parameters
- *commands* — a string of commands. Letters may be upper or lower case. Spaces and `;` between commands are skipped.

| Command | Effect |
|---|---|
| `U` *n*, `D` *n*, `L` *n*, `R` *n* | Move up, down, left or right by *n* units (default 1) |
| `E` *n*, `F` *n*, `G` *n*, `H` *n* | Move diagonally: up-right, down-right, down-left, up-left |
| `M` *x*,*y* | Move to the point *x*, *y*; with a sign on *x*, as in `M+5,-3`, move by that much |
| `B` | Prefix: the next move does not draw |
| `N` | Prefix: the next move draws, and the pen returns |
| `C` *n* | Draw the next lines in colour *n* |
| `S` *n* | Scale: a unit is *n*/4 pixels, 1 to 255 (default 4) |
| `A` *n* | Turn the moves by *n* × 90 degrees, 0 to 3 |
| `TA` *n* | Turn the moves by *n* degrees, -360 to 360 |
| `P` *c*,*b* | Paint from the pen with colour *c* up to the border colour *b* |

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, for `X`, `=` or an unknown letter, and for a missing or
  out-of-range number. See [[rt5]].

#### Remarks
- Each relative move is turned counter-clockwise by A·90 + TA degrees and scaled by S/4. It is then rounded to whole
  pixels, so a long path of small moves can end a pixel away from QBasic's.
- `C`, `S`, `A` and `TA` keep their values for later `DRAW` statements until the next [[Screen]].

#### Example
```basic graphics frames=1 title="A house drawn with DRAW"
'$DIALECT: QB
' Walls and roof with pen moves, a red fill with P, then a yellow door
SCREEN 13
DRAW "BM140,150 C15 U40 E20 F20 D40 L40"
DRAW "BM160,130 P4,15"
DRAW "BM150,150 C14 U15 R10 D15"
```

#### See also
[[Paint]] · [[Screen]] · [[PReset]] · [[differences]]

## DrawImage {#ref-drawimage}
````

Edit: `documentation/wasbas-manual/en/ref/e.md`
Old:
````markdown
## Eqv {#ref-eqv}
````
New:
````markdown
## Eof {#ref-eof}

*Function*

```syntax
Eof(*n*)
```

In QB mode, gives -1 (true) when the file opened `FOR INPUT` as number *n* has no more text to read, and 0 otherwise.

#### Parameters
- *n* — the file number of [[Open]].

#### Returns
-1 or 0.

#### Errors
- Runtime error 52 (Bad file name or number) when *n* is not an open file. See [[rt52]].
- Runtime error 54 (Bad file mode) when the file is open for `OUTPUT` or `APPEND`. See [[rt54]].

#### Example
```basic
'$DIALECT: QB
' Read lines until EOF says the file is used up
OPEN "list.txt" FOR OUTPUT AS #1
PRINT #1, "red": PRINT #1, "green"
CLOSE #1
OPEN "list.txt" FOR INPUT AS #1
DO WHILE NOT EOF(1)
    LINE INPUT #1, c$
    PRINT c$
LOOP
CLOSE #1
```
```output
red
green
```

#### See also
[[Open]] · [[Lof]] · [[LineInput]] · [[rt62]]

## Eqv {#ref-eqv}
````

Edit: `documentation/wasbas-manual/en/ref/f.md`
Old:
````markdown
## FreeImage {#ref-freeimage}
````
New:
````markdown
## FreeFile {#ref-freefile}

*Function*

```syntax
FreeFile
```

In QB mode, gives the lowest file number from 1 to 255 that no open file uses. Pass it to [[Open]] when the program
does not know which numbers are taken.

#### Returns
A whole number from 1 to 255.

#### Errors
- Runtime error 67 (Too many files) when all 255 numbers are open. See [[rt67]].

#### Example
```basic
'$DIALECT: QB
' FREEFILE skips the numbers that are in use
OPEN "a.txt" FOR OUTPUT AS #1
f% = FREEFILE
OPEN "b.txt" FOR OUTPUT AS #f%
PRINT "first free" + STR$(f%) + ", next free" + STR$(FREEFILE)
CLOSE
```
```output
first free 2, next free 3
```

#### See also
[[Open]] · [[Close]]

## FreeImage {#ref-freeimage}
````

Edit: `documentation/wasbas-manual/en/ref/i.md`
Old:
````markdown
- [[LineInput]] reads a whole line into one `String`, commas and all. Use it for text that may contain commas.
- The console is described in [[input]].
````
New:
````markdown
- [[LineInput]] reads a whole line into one `String`, commas and all. Use it for text that may contain commas.
- In QB mode, `INPUT #n, a, b$` reads items from the file opened as number *n* (see [[Open]]). It shows no prompt.
- While `INPUT` waits on a QB graphics screen, the IDE shows the text console. The picture comes back after Enter.
- The console is described in [[input]].
````

Edit: `documentation/wasbas-manual/en/ref/k.md`
Old:
````markdown
title: Key to KeyHit
summary: The QB statement Key and the keyboard builtins KeyDown and KeyHit, with their forms, key codes, rules and examples.
````
New:
````markdown
title: Key to Kill
summary: The QB statements Key and Kill and the keyboard builtins KeyDown and KeyHit, with their forms, key codes, rules and examples.
````

Edit: `documentation/wasbas-manual/en/ref/k.md`
Old:
````markdown
This part of the reference covers the QB statement `Key` and the two keyboard builtins whose name starts with K. The
````
New:
````markdown
This part of the reference covers the QB statements `Key` and `Kill` and the two keyboard builtins whose name starts with K. The
````

Edit: `documentation/wasbas-manual/en/ref/k.md`
Old:
````markdown
[[KeyDown]] · [[InKey]] · [[MouseHit]] · [[JoyDown]] · [[keys-colors]]
````
New:
````markdown
[[KeyDown]] · [[InKey]] · [[MouseHit]] · [[JoyDown]] · [[keys-colors]]

## Kill {#ref-kill}

*Statement*

```syntax
Kill *name*
```

In QB mode, deletes the file *name* from the program's store.

#### Parameters
- *name* — the file name, with the rules of [[Open]].

#### Errors
- Runtime error 53 (File not found) when there is no such file. See [[rt53]].
- Runtime error 55 (File already open) when the file is open. See [[rt55]].
- Runtime error 64 (Bad file name) for a name that breaks the rules of [[Open]]. See [[rt64]].
- Compile error [[WB4102]] for a name in quotes that contains `:`, such as a drive.

#### Remarks
- QBasic's `KILL` takes wildcards such as `*.TXT`. WasBas's does not, because `*` is not allowed in a name.

#### Example
```basic runtime-error=53
'$DIALECT: QB
' After KILL the file is gone, so opening it for INPUT fails
OPEN "old.txt" FOR OUTPUT AS #1
CLOSE #1
KILL "old.txt"
OPEN "old.txt" FOR INPUT AS #1
```

#### See also
[[Open]] · [[Close]] · [[DeleteData]]
````

Edit: `documentation/wasbas-manual/en/ref/l.md`
Old:
````markdown
#### See also
[[LineWidth]] · [[PSet]] · [[Rect]] · [[Circle]] · [[drawing-commands]]
````
New:
````markdown
#### QB mode
```syntax
Line [[Step] (*x1*, *y1*)]-[Step] (*x2*, *y2*) [, [*color*] [, [B | BF] [, *style*]]]
```
In a QB file, `LINE` draws on the screen of [[Screen]] in a palette colour.
- `B` draws the outline of the box with the two points as corners, and `BF` fills it.
- *style* is a 16-bit mask for dashed lines: pixel *k* is drawn when bit 15 − (*k* mod 16) is set.
- Without the first point, the line starts at the last point. `STEP` counts from the last point, and for the second
  point from the first.
- The example of [[Screen]] uses each form.

#### See also
[[LineWidth]] · [[PSet]] · [[Rect]] · [[Circle]] · [[drawing-commands]]
````

Edit: `documentation/wasbas-manual/en/ref/l.md`
Old:
````markdown
- [[Input]] splits the line into fields at its commas and converts numbers. Use `LineInput` for text, and `Input` for
  numbers.
- The console is described in [[input]].
````
New:
````markdown
- [[Input]] splits the line into fields at its commas and converts numbers. Use `LineInput` for text, and `Input` for
  numbers.
- In QB mode, `LINE INPUT #n, s$` reads the next line of the file opened as number *n* (see [[Open]]). A CR before the
  line end is dropped. Past the end it raises [[rt62]].
- The console is described in [[input]].
````

Edit: `documentation/wasbas-manual/en/ref/l.md`
Old:
````markdown
## LoadImage {#ref-loadimage}
````
New:
````markdown
## LoadData {#ref-loaddata}

{{signatures LoadData}}

Gives the value that [[SaveData]] stored under *key*, or an empty `String` when there is none.

#### Parameters
- *key* — the name of the value.

#### Returns
A `String`.

#### Errors
- None.

#### Remarks
- In the IDE, the store is saved with the project, so a value is still there in the next run. A headless run, such as
  the agent's `run`, starts with an empty store.
- [[SaveData]] describes the store and its limit.

#### Example
```basic
' Count the runs; in the IDE the count goes up from run to run
Dim runs As Integer = CInt(Val(LoadData("runs"))) + 1
SaveData "runs", Str(runs)
Print "run " & runs
```
```output
run 1
```

#### See also
[[SaveData]] · [[DeleteData]] · [[Val]]

## LoadImage {#ref-loadimage}
````

Edit: `documentation/wasbas-manual/en/ref/l.md`
Old:
````markdown
## Log {#ref-log}
````
New:
````markdown
## Lof {#ref-lof}

*Function*

```syntax
Lof(*n*)
```

In QB mode, gives the length of the open file number *n* in characters (UTF-16 units). For a file open for writing,
the length includes the text written so far.

#### Parameters
- *n* — the file number of [[Open]].

#### Returns
A whole number.

#### Errors
- Runtime error 52 (Bad file name or number) when *n* is not an open file. See [[rt52]].

#### Remarks
- `PRINT #` ends a line with one character, LF. QBasic writes CR and LF, so its lengths are larger by one per line.

#### Example
```basic
'$DIALECT: QB
' Two lines of 3 characters plus their line ends make 8
OPEN "n.txt" FOR OUTPUT AS #1
PRINT #1, "abc"
PRINT #1, "def"
PRINT "while writing" + STR$(LOF(1))
CLOSE #1
```
```output
while writing 8
```

#### See also
[[Open]] · [[Eof]]

## Log {#ref-log}
````

Edit: `documentation/wasbas-manual/en/ref/o.md`
Old:
````markdown
## Operator {#ref-operator}
````
New:
````markdown
## Open {#ref-open}

*Statement*

```syntax
Open *name* For Input As [#]*n*
Open *name* For Output As [#]*n*
Open *name* For Append As [#]*n*
```

In QB mode, opens the text file *name* in the program's store under the number *n*:
- `INPUT` reads an existing file from its start;
- `OUTPUT` creates the file or empties it;
- `APPEND` adds to its end, and creates it when it is missing.

#### Parameters
- *name* — the file name: 1 to 64 characters from `A`–`Z`, `a`–`z`, `0`–`9`, `_`, `-` and `.`, not starting with `.`.
  Spaces around it are dropped, and upper and lower case name the same file. There are no folders.
- *n* — the file number, 1 to 255. [[FreeFile]] gives a free one.

#### Errors
- Runtime error 52 (Bad file name or number) when *n* is outside 1 to 255. See [[rt52]].
- Runtime error 53 (File not found) for `INPUT` of a missing file. See [[rt53]].
- Runtime error 55 (File already open) when *n* is in use. It is also raised for `INPUT` of a file that is open for
  writing, and for `OUTPUT` or `APPEND` of a file that is open at all. See [[rt55]].
- Runtime error 61 (Disk full) when the store would grow past 1,048,576 characters. See [[rt61]].
- Runtime error 64 (Bad file name) for a name that breaks the rules. See [[rt64]].
- Compile error [[WB4102]] for `RANDOM`, `BINARY`, `ACCESS`, `SHARED`, `LOCK`, `LEN =`, the old form
  `OPEN "O", #1, name`, and a name in quotes that contains `:`.

#### Remarks
- **The store.** Files live in the program's store, next to the values of [[SaveData]]. In the IDE the store is saved with the project; a
  headless run starts with an empty store.
- **Reading and writing.** `PRINT #n`, `WRITE #n`, `INPUT #n` and `LINE INPUT #n` write and read the file, and the comma after `#n` is
  required. [[Eof]] and [[Lof]] tell where the file stands, and [[Close]] ends the work with it.
- **Line ends.** `PRINT #` ends lines with LF alone. `LINE INPUT #` also accepts CR LF.
- **When writes count.** What a program writes counts in the store when the file is closed or the program ends.

#### Example
```basic
'$DIALECT: QB
' Write a small table with WRITE #, then read it back item by item with INPUT #
OPEN "scores.txt" FOR OUTPUT AS #1
WRITE #1, "Ada", 120
WRITE #1, "Bob", 95
CLOSE #1
OPEN "scores.txt" FOR INPUT AS #1
DO WHILE NOT EOF(1)
    INPUT #1, who$, points%
    PRINT who$ + STR$(points%)
LOOP
CLOSE #1
```
```output
Ada 120
Bob 95
```

A name with a folder breaks the rules:

```basic runtime-error=64
'$DIALECT: QB
' Files in the store have no folders
OPEN "notes/a.txt" FOR OUTPUT AS #1
```

#### See also
[[Close]] · [[Eof]] · [[Lof]] · [[FreeFile]] · [[Kill]] · [[SaveData]] · [[differences]]

## Operator {#ref-operator}
````

Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
````markdown
title: PlaySound to PSet
summary: The entries from PlaySound to PSet, covering sound, array resizing, the Print statement, class properties and the pixel command.
---

This part of the reference covers the entries whose names run from PlaySound to PSet. `Print` has the most rules, so its
````
New:
````markdown
title: Paint to PSet
summary: The entries from Paint to PSet, covering the QB graphics and music statements, sound, array resizing, the Print statement, class properties and the pixel command.
---

This part of the reference covers the entries whose names run from Paint to PSet. `Paint`, `Palette`, `Play`, `Point`
and `PReset` belong to QB mode. `Print` has the most rules, so its
````

Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
````markdown
## PlaySound {#ref-playsound}
````
New:
````markdown
## Paint {#ref-paint}

*Statement*

```syntax
Paint [Step] (*x*, *y*) [, [*color*] [, *border*]]
```

In QB mode, fills the area around the point *x*, *y* with *color*. The fill spreads to the four neighbours of each
pixel and stops at pixels of the colour *border*.

#### Parameters
- *x*, *y* — the start point. With `STEP` they count from the last point.
- *color* — the palette index of the fill. The default is the foreground colour.
- *border* — the palette index that bounds the fill. The default is *color*.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, or for a colour outside the mode. See [[rt5]].
- Compile error [[WB4105]] for a tile pattern: a string as the colour, or a background argument after *border*.

#### Remarks
- A pixel that already has the fill colour also stops the fill. When the start pixel has the border or the fill
  colour, or lies off the screen, nothing happens.
- The shape must be closed, or the paint leaks out to the rest of the screen.

#### Example
```basic graphics frames=1 title="A ring filled with PAINT"
'$DIALECT: QB
' Two circles make a ring; PAINT fills the space between them
SCREEN 13
CIRCLE (160, 100), 60, 15
CIRCLE (160, 100), 30, 15
PAINT (160, 60), 9, 15
```

#### See also
[[Draw]] · [[Screen]] · [[Palette]]

## Palette {#ref-palette}

*Statement*

```syntax
Palette
Palette *attribute*, *rgb*
```

In QB mode, sets the colour that the palette index *attribute* shows. `PALETTE` without arguments restores the
colours of the mode.

#### Parameters
- *attribute* — the palette index, from 0 to the number of colours of the mode minus 1.
- *rgb* — the colour as `65536 * blue + 256 * green + red`, each part from 0 to 63.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, for an index outside the mode, and for a negative *rgb* or a
  part above 63. See [[rt5]].
- Compile error [[WB4105]] for `PALETTE USING`.

#### Remarks
- Pixels already drawn in that index change colour too, as on a VGA card. Changing the palette each frame animates a
  still picture.
- Each part from 0 to 63 is widened to 0 to 255 for the display.

#### Example
```basic graphics frames=1 title="Sixty-four shades of red from PALETTE"
'$DIALECT: QB
' Colours 16 to 79 become a ramp from black to red, drawn as 64 bars
SCREEN 13
FOR i% = 0 TO 63
    PALETTE 16 + i%, i%
    LINE (i% * 5, 60)-(i% * 5 + 4, 140), 16 + i%, BF
NEXT i%
```

#### See also
[[Screen]] · [[Paint]] · [[differences]]

## Play {#ref-play}

*Statement*

```syntax
Play *music*
```

In QB mode, plays the notes in the string *music*, written in QBasic's music macro language.

#### Parameters
- *music* — a string of commands. Letters may be upper or lower case, and spaces are skipped.

| Command | Effect |
|---|---|
| `A` to `G` | A note; `#` or `+` after it raises it, `-` lowers it; a number after it is its length (`C8`) |
| `N` *n* | Note number *n*, 1 to 84; `N0` is a pause |
| `P` *n* | A pause of length *n* |
| `O` *n*, `<`, `>` | Octave 0 to 6 (default 4), one octave down, one up; `O3 C` is middle C |
| `L` *n* | Default length 1 to 64, where 4 is a quarter note (default 4) |
| `T` *n* | Tempo, 32 to 255 quarter notes per minute (default 120) |
| `.` | After a note or pause: 1.5 times as long, again for each dot |
| `MN`, `ML`, `MS` | Notes sound 7/8 of their length (default), all of it, or 3/4 |
| `MF`, `MB` | Wait for the notes (default) or play them in the background |

#### Errors
- Runtime error 5 (Illegal function call) for `X`, `=`, an unknown letter, a missing or out-of-range number, and a
  note longer than one hour. Notes queued before the error still play. See [[rt5]].
- Compile error [[WB4104]] for `ON PLAY`, `PLAY ON`, `PLAY OFF` and `PLAY STOP`, and [[WB4001]] for the function
  `PLAY(n)`.

#### Remarks
- A note lasts 240000 / (tempo × length) milliseconds. `N46`, the A of octave 3, is 440 Hz.
- With `MF`, `PLAY` waits only for its own notes. With `MB` it returns at once, so a game loop keeps running. WasBas
  has no limit on the notes waiting in the background.
- The settings stay for the whole run, and they apply to `SOUND` in QB mode too (see [[Sound]]).
- An error that no `ON ERROR` handler traps is reported at a line of `@prelude/qbsound.bas`.

#### Example
```basic
'$DIALECT: QB
' Three quarter notes at tempo 120 take 1.5 seconds; MB returns at once
t0 = TIMER
PLAY "T120 L4 O3 C D E"
PRINT "foreground:" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
t0 = TIMER
PLAY "MB O4 L8 C E G > C"
PRINT "background:" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
```
```output
foreground: 1500 ms
background: 0 ms
```

#### See also
[[Sound]] · [[Timer]] · [[sound]] · [[differences]]

## PlaySound {#ref-playsound}
````

Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
````markdown
## Preserve {#ref-preserve}
````
New:
````markdown
## Point {#ref-point}

*Function*

```syntax
Point(*x*, *y*)
```

In QB mode, gives the palette index of the pixel at *x*, *y* on the graphics screen, or -1 when the point lies off the
screen.

#### Parameters
- *x*, *y* — the position, rounded like `CINT`.

#### Returns
A whole number.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0. See [[rt5]].
- Compile error [[WB4105]] for the form `POINT(n)` with one argument, which reads the graphics cursor in QBasic.

#### Example
```basic
'$DIALECT: QB
' Draw, read the pixels back, then show the numbers on the text console
SCREEN 13
LINE (10, 10)-(100, 60), 4, B
PSET (5, 5), 2
a% = POINT(10, 10): b% = POINT(5, 5): c% = POINT(50, 30): d% = POINT(400, 0)
SCREEN 0
PRINT "box" + STR$(a%) + ", pixel" + STR$(b%) + ", inside" + STR$(c%) + ", outside " + LTRIM$(STR$(d%))
```
```output
box 4, pixel 2, inside 0, outside -1
```

#### See also
[[PReset]] · [[Screen]]

## Preserve {#ref-preserve}
````

Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
````markdown
## Print {#ref-print}
````
New:
````markdown
## PReset {#ref-preset}

*Statement*

```syntax
PSet [Step] (*x*, *y*) [, *color*]
PReset [Step] (*x*, *y*) [, *color*]
```

In QB mode, `PSET` sets the pixel at *x*, *y* to *color*. `PRESET` does the same, with the background colour as its
default. Both move the last point to *x*, *y*.

#### Parameters
- *x*, *y* — the point, rounded like `CINT`. With `STEP` they count from the last point. A point off the screen is
  skipped.
- *color* — a palette index of the mode. `PSET` uses the foreground colour of `COLOR` by default, and `PRESET` the
  background colour.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, or for a colour outside the mode. See [[rt5]].

#### Remarks
- `PSet x, y, color` in the default dialect takes an [[RGB]] colour. See [[PSet]].
- A release build sets all 64000 pixels of SCREEN 13 in a few milliseconds, so a pixel effect can redraw the whole
  screen in every frame. The QB demos of the examples gallery do that.

#### Example
```basic graphics frames=1 title="A colour square drawn pixel by pixel"
'$DIALECT: QB
' Every pixel of a 64 by 64 square takes its colour from the SCREEN 13 palette; PRESET clears one
SCREEN 13
FOR y% = 0 TO 63
    FOR x% = 0 TO 63
        PSET (128 + x%, 68 + y%), 32 + (x% \ 8) * 3 + y% \ 22
    NEXT x%
NEXT y%
PRESET (160, 100)
```

#### See also
[[Point]] · [[Screen]] · [[PSet]]

## Print {#ref-print}
````

Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
````markdown
#### See also
[[Str]] · [[Input]] · [[LineInput]] · [[Write]] · [[WB2101]]
````
New:
````markdown
#### QB mode
- `PRINT #n, ...` writes the same text to the file opened as number *n* (see [[Open]]). `PRINT #n, USING` works
  too.
- In a graphics mode of [[Screen]], `PRINT` draws its text on the screen with an 8 by 8 font, not on the console.

#### See also
[[Str]] · [[Input]] · [[LineInput]] · [[Write]] · [[Open]] · [[WB2101]]
````

Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
````markdown
- For a shape, [[Line]] and [[Rect]] draw in one call. [[screen]] describes the screen and the coordinate system.
````
New:
````markdown
- For a shape, [[Line]] and [[Rect]] draw in one call. [[screen]] describes the screen and the coordinate system.
- In QB mode, `PSET (x, y), c` takes a palette index of a `SCREEN` mode. See [[PReset]].
````

Edit: `documentation/wasbas-manual/en/ref/r.md`
Old:
````markdown
  Errors 3 and 20 come from `Return` and `Resume` in QB mode. No statement of this version raises 54, 55, 61, 64 or 67;
  they are there for the file statements of a later version.
````
New:
````markdown
  Errors 3 and 20 come from `Return` and `Resume` in QB mode. Errors 52 to 67 come from the file statements of QB mode,
  from [[SaveData]], and (52 and 53) from the asset loaders.
````

Edit: `documentation/wasbas-manual/en/ref/s.md`
Old:
````markdown
title: SByte to System
summary: The keywords, builtins, types and prelude classes from SByte to System, with their forms, rules and examples.
````
New:
````markdown
title: SaveData to System
summary: The keywords, builtins, types and prelude classes from SaveData to System, with their forms, rules and examples.
````

Edit: `documentation/wasbas-manual/en/ref/s.md`
Old:
````markdown
## SByte {#ref-sbyte}
````
New:
````markdown
## SaveData {#ref-savedata}

{{signatures SaveData}}

Stores the text *value* under the name *key* in the program's store. A value stored earlier under the same key is
replaced.

#### Parameters
- *key* — the name, 1 to 64 characters.
- *value* — the text to store. Store a number with [[Str]], and read it back with [[Val]].

#### Errors
- Runtime error 5 (Illegal function call) when *key* is empty or longer than 64 characters. See [[rt5]].
- Runtime error 61 (Disk full) when the store would hold more than 1,048,576 characters in all. See [[rt61]].

#### Remarks
- **One store per project.** It holds these values and the files of [[Open]] in QB mode. The limit counts keys, values, file
  names and file texts together.
- **Saving in the IDE.** While the program runs and when it ends, the runner sends the store to AuraGo. AuraGo keeps it in
  `.wasbas/save/store.json` inside the project folder, and the next run starts with it. On a read-only desktop, the store is not saved.
- **Runs that keep nothing.** A headless run, an example preview and the agent's `run` start with an empty store and keep nothing.
- **Both dialects.** `SaveData`, [[LoadData]] and [[DeleteData]] work in both dialects.

#### Example
```basic
' A high score that survives the end of the program
Dim best As Integer = CInt(Val(LoadData("best")))
Dim score As Integer = 420
If score > best Then
    SaveData "best", Str(score)
    Print "new best: " & score
End If
```
```output
new best: 420
```

#### See also
[[LoadData]] · [[DeleteData]] · [[Open]] · [[rt61]]

## SByte {#ref-sbyte}
````

Edit: `documentation/wasbas-manual/en/ref/s.md`
Old:
````markdown
> [!QBASIC]
> QBasic's `SCREEN` takes a mode number, such as `SCREEN 12`. WasBas's `Screen` takes a size in pixels instead, and it has no modes.
````
New:
````markdown
#### QB mode
In a QB file, `SCREEN` *mode* opens one of QBasic's graphics modes. The drawing statements then take palette indexes,
not [[RGB]] colours.

| Mode | Size | Colours | Text rows × columns |
|---|---|---|---|
| 0 | the text console | 16 | 25 × 80 |
| 1 | 320 × 200 | 4 | 25 × 40 |
| 2 | 640 × 200 | 2 | 25 × 80 |
| 7 | 320 × 200 | 16 | 25 × 40 |
| 9 | 640 × 350 | 16 | 25 × 80 |
| 12 | 640 × 480 | 16 | 30 × 80 |
| 13 | 320 × 200 | 256 | 25 × 40 |

- **A fresh start.** Every `SCREEN` with a graphics mode starts fresh:
  - all pixels are 0;
  - the palette is the default;
  - the text cursor is at row 1, column 1;
  - the last point is in the middle.

  `SCREEN 0` shows the text console again.
- **Errors.**
  - Another mode number raises [[rt5]].
  - A second argument (screen pages) gives [[WB4105]], and so do `VIEW`, `WINDOW`, `PCOPY` and the graphics `GET` and `PUT`.
- **The statements:** [[PReset]] (with `PSET`), [[Line]], [[Circle]], [[Paint]], [[Draw]], [[Palette]], [[Wait]] and the function [[Point]].
- **Text.** `PRINT`, `CLS`, `COLOR` and `LOCATE` draw text on the graphics screen with an 8 by 8 font. Modes 9 and 12 have taller cells. `INPUT` and `LINE INPUT` show the text console while they wait.
- **Display.** The IDE stretches every mode to a 4:3 box, as a monitor of the time did.

```basic graphics frames=1 title="QB drawing statements in SCREEN 13"
'$DIALECT: QB
' A box, a filled box, a dashed line, a circle, an arc with radius lines, and text
SCREEN 13
LINE (20, 20)-(140, 90), 14, B
LINE (30, 30)-(130, 80), 1, BF
LINE (20, 110)-(300, 110), 15, , &HF0F0
CIRCLE (230, 55), 40, 12
CIRCLE (230, 150), 35, 10, -0.5, -2.5
COLOR 11
LOCATE 23, 3
PRINT "SCREEN 13: 320 x 200, 256 colours"
```
````

Edit: `documentation/wasbas-manual/en/ref/s.md`
Old:
````markdown
> [!QBASIC]
> QBasic's `SOUND` takes its length in clock ticks, not milliseconds, and it has no wave argument. WasBas's `Sound` takes milliseconds and the optional wave.
````
New:
````markdown
#### QB mode
In a QB file, `SOUND` takes its length in clock ticks, as in QBasic. A tick is 1/18.2 seconds, so `SOUND 440, 18.2`
sounds for one second.

```syntax
Sound *frequency*, *ticks*
```

- *frequency* — 37 to 20000 Hz. A higher value plays silence for the length, and a lower one raises [[rt5]].
- *ticks* — 0 to 65535, else [[rt5]]. The length is `INT(ticks * 5000 / 91 + .5)` milliseconds, and 0 plays nothing.
- `SOUND` waits for its tone, unless [[Play]] switched to the background with `MB`. It shares the settings of `PLAY`.
- There is no wave argument.

```basic
'$DIALECT: QB
' 18.2 ticks make one second
t0 = TIMER
SOUND 440, 18.2
PRINT "waited" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
```
```output
waited 1000 ms
```
````

Edit: `documentation/wasbas-manual/en/ref/w.md`
Old:
````markdown
title: Wend to Write
summary: The While loop, its closing keyword Wend, the Width statement and the QB statement Write, with their forms, rules and examples.
---

This part of the reference covers the `While … Wend` loop with its closing keyword `Wend`, the `Width` statement that
````
New:
````markdown
title: Wait to Write
summary: The QB frame sync Wait, the While loop, its closing keyword Wend, the Width statement and the QB statement Write, with their forms, rules and examples.
---

This part of the reference covers the frame sync `Wait` of QB mode, the `While … Wend` loop with its closing keyword `Wend`, the `Width` statement that
````

Edit: `documentation/wasbas-manual/en/ref/w.md`
Old:
````markdown
## Wend {#ref-wend}
````
New:
````markdown
## Wait {#ref-wait}

*Statement*

```syntax
Wait &H3DA, 8 [, *x*]
```

In QB mode, `WAIT &H3DA, 8` is the frame sync of QBasic demos. It shows the frame drawn so far and waits for the next
frame of the display, like [[Flip]]. Put one at the end of each frame of an animation.

#### Parameters
- *x* — optional. When bit 3 of *x* is set, as in `WAIT &H3DA, 8, 8`, the statement returns at once. QBasic programs
  pair that line with a plain `WAIT &H3DA, 8`, so the pair waits for one frame.

#### Errors
- Compile error [[WB4101]] for every other form of `WAIT`, which reads a hardware port in QBasic. The port must be
  written as `&H3DA` or `986`, and the mask as `8`.

#### Remarks
- Each `WAIT &H3DA, 8` counts as a frame, like `Flip`, so a headless run with a frame limit stops after that many.
- It also works in SCREEN 0, where it only waits.

#### Example
```basic graphics frames=30 title="A bar that grows in each frame"
'$DIALECT: QB
' Thirty frames: each one adds a piece to the bar, shows it and waits for the next frame
SCREEN 13
FOR f% = 1 TO 30
    LINE (f% * 10, 90)-(f% * 10 + 9, 110), 10, BF
    WAIT &H3DA, 8
NEXT f%
```

#### See also
[[Flip]] · [[Screen]] · [[WB4101]]

## Wend {#ref-wend}
````

Edit: `documentation/wasbas-manual/en/ref/w.md`
Old:
````markdown
- Compile error [[WB4001]] for `WRITE #`, which writes to a file. This version has no file statements.
````
New:
````markdown
- Compile error [[WB1010]] when `WRITE #n` has no comma after the number.
````

Edit: `documentation/wasbas-manual/en/ref/w.md`
Old:
````markdown
- QBasic wrote data files with `WRITE #` and read them back with `INPUT #`. On the screen, `WRITE` shows the same line.
````
New:
````markdown
- `WRITE #n, ...` writes the same line to the file opened as number *n*, and `INPUT #n` reads the items back (see
  [[Open]]). `WRITE #n,` alone writes an empty line.
````

Edit: `documentation/wasbas-manual/en/ref/w.md`
Old:
````markdown
#### See also
[[Print]] · [[Str]]
````
New:
````markdown
#### See also
[[Print]] · [[Str]] · [[Open]]
````

- [ ] **Step 13: Write the appendix entries, the differences and the chapter notes**

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
Old:
````markdown
fixed-size array (`Array assignment`) and a type suffix on the use of a name (`Type suffix '%'`). In QB mode, the
QBasic graphics, sound and file statements that this version does not provide yet give WB4001 as well. The compiler
````
New:
````markdown
fixed-size array (`Array assignment`) and a type suffix on the use of a name (`Type suffix '%'`). In QB mode, the
function `PLAY(n)`, which counts the notes in QBasic's music buffer, gives WB4001 as well. The compiler
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
Old:
````markdown
such memory and no ports. `{feature}` names the feature.
````
New:
````markdown
such memory and no ports. `{feature}` names the feature. One form of `WAIT` is allowed: `WAIT &H3DA, 8`, the frame
sync of QBasic demos, waits for the next frame (see [[Wait]]).
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
Old:
````markdown
## WB4103 {#wb-4103}
````
New:
````markdown
## WB4102 {#wb-4102}

{{diagnostic WB4102}}

#### Cause
A QB file uses a file feature of QBasic that WasBas does not have. WasBas keeps text files in the program's store and
reads and writes them line by line or item by item. `{feature}` names the feature:

- `OPEN` with `FOR RANDOM` or `FOR BINARY`, `ACCESS`, `SHARED`, `LOCK` or `LEN =`, and the old form `OPEN "O", #1, name`;
- the record and byte statements `GET #`, `PUT #`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK` and `UNLOCK`;
- the functions `LOC`, `MKI$`, `MKL$`, `MKS$`, `MKD$`, `CVI`, `CVL`, `CVS` and `CVD`;
- a file name in quotes that contains `:`, such as a drive or a device, in `OPEN` and `KILL`.

```basic error=WB4102
'$DIALECT: QB
' A file of fixed-length records
OPEN "data.bin" FOR RANDOM AS #1 LEN = 16
```

#### Fix
Write the values as text with `WRITE #` and read them back with `INPUT #`, or keep single values with [[SaveData]]:

```basic
'$DIALECT: QB
' A record as a line of text
OPEN "data.txt" FOR OUTPUT AS #1
WRITE #1, "Ada", 36
CLOSE #1
OPEN "data.txt" FOR INPUT AS #1
INPUT #1, n$, age%
CLOSE #1
PRINT n$ + " is" + STR$(age%)
```
```output
Ada is 36
```

## WB4103 {#wb-4103}
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
Old:
````markdown
## WB4106 {#wb-4106}
````
New:
````markdown
## WB4105 {#wb-4105}

{{diagnostic WB4105}}

#### Cause
A QB file uses a graphics feature of QBasic that WasBas does not have. WasBas draws on one visible screen with plain
pixel coordinates. `{feature}` names the feature:

- `SCREEN` with a second argument, which chooses screen pages, and `PCOPY`, which copies pages;
- `VIEW` and `WINDOW`, which set a viewport and world coordinates, and the function `PMAP`;
- the graphics forms of `GET` and `PUT`, which copy blocks of pixels;
- `PAINT` with a tile pattern, `PALETTE USING`, and `POINT(n)` with one argument.

`VIEW PRINT` gives [[WB4103]].

```basic error=WB4105
'$DIALECT: QB
' WINDOW would turn on world coordinates
SCREEN 13
WINDOW (-1, -1)-(1, 1)
PSET (0, 0), 15
```

#### Fix
Compute the pixel position yourself. For a picture that changes, redraw it and end each frame with [[Wait]] instead
of copying pages:

```basic graphics frames=1 title="World coordinates computed by hand"
'$DIALECT: QB
' Map x and y from -1 to 1 onto the 320 by 200 screen
SCREEN 13
FOR i% = 0 TO 200
    x = -1 + i% / 100
    y = x * x * x
    PSET (160 + x * 150, 100 - y * 90), 14
NEXT i%
```

## WB4106 {#wb-4106}
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
The table below lists the runtime error numbers in order. Entry 62 cannot be raised by a program, as its entry
explains. No statement of this version raises 54, 55, 61, 64 or 67. Those numbers belong to the file statements of
QBasic, which a later version of WasBas adds.
````
New:
````markdown
The table below lists the runtime error numbers in order. The numbers 52 to 67 come from the file statements of QB
mode and from the store builtins [[SaveData]] and [[DeleteData]]; 52 and 53 also come from the asset loaders.
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
| [[rt62]] | Input past end of file | Not raised by a program |
````
New:
````markdown
| [[rt62]] | Input past end of file | Yes |
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
pic = LoadImage("ship.png")
Print "loaded"
```

#### Fix
Put the file in the assets folder of the project, and give its name with the `assets/` prefix. The example needs that
file, so it is not run by the checker.
````
New:
````markdown
pic = LoadImage("ship.png")
Print "loaded"
```

In QB mode, the file statements raise 52 for a file number outside 1 to 255, and for a number that no `OPEN` uses:

```basic runtime-error=52
'$DIALECT: QB
' Number 2 was never opened
OPEN "a.txt" FOR OUTPUT AS #1
PRINT #2, "hello"
```

#### Fix
For a file number, open the file first and use the number of its `OPEN`; [[FreeFile]] gives a free one. For an asset,
put the file in the assets folder of the project, and give its name with the `assets/` prefix. The example needs that
file, so it is not run by the checker.
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
#### Fix
Use the name of a file that exists in the assets folder.
````
New:
````markdown
In QB mode, `OPEN … FOR INPUT` and `KILL` raise 53 when the program's store has no file of that name:

```basic runtime-error=53
'$DIALECT: QB
' The store of a new run is empty, so there is nothing to read
OPEN "missing.txt" FOR INPUT AS #1
```

#### Fix
Write the file before the program reads it, or check the spelling of its name. For an asset, use the name of a file
that exists in the assets folder.
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, a file statement raises it when the statement does not fit the mode that the file was opened
in, such as `PRINT #` on a file opened `FOR INPUT`. A program can raise the number itself, with `ERROR 54` in QB mode
or `Throw New RuntimeError(54)`, and the message is then `Bad file mode`.
````
New:
````markdown
A file statement does not fit the mode of its file in QB mode. `PRINT #` or `WRITE #` was used on a file opened
`FOR INPUT`, or `INPUT #`, `LINE INPUT #` or [[Eof]] on a file opened `FOR OUTPUT` or `APPEND`.

```basic runtime-error=54
'$DIALECT: QB
' A file opened FOR INPUT cannot be written
OPEN "log.txt" FOR OUTPUT AS #1
CLOSE #1
OPEN "log.txt" FOR INPUT AS #1
PRINT #1, "more"
```

#### Fix
Close the file and open it again in the mode you need: `OUTPUT` or `APPEND` to write, `INPUT` to read.
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, `OPEN` raises it for a file number that is already in use, and `KILL` or `NAME` for a file
that is open. A program can raise the number itself, with `ERROR 55` in QB mode or `Throw New RuntimeError(55)`, and
the message is then `File already open`.
````
New:
````markdown
In QB mode, [[Open]] raises it in three cases:
- the file number is already in use;
- the file is opened `FOR INPUT` while it is open for writing;
- the file is opened `FOR OUTPUT` or `APPEND` while it is open at all.

[[Kill]] raises it for a file that is open.

```basic runtime-error=55
'$DIALECT: QB
' Number 1 is still open
OPEN "a.txt" FOR OUTPUT AS #1
OPEN "b.txt" FOR OUTPUT AS #1
```

#### Fix
Close the first file before its number is used again, or take another number from [[FreeFile]].
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, a statement that writes to a file raises it when the disk has no room left. A program can
raise the number itself, with `ERROR 61` in QB mode or `Throw New RuntimeError(61)`, and the message is then
`Disk full`.
````
New:
````markdown
The program's store would grow past its limit of 1,048,576 characters. The limit counts every key and value of
[[SaveData]] and every file name and file text. `SaveData` and the statements that write to a file raise it, and
nothing changes.

```basic runtime-error=61
' One value cannot be larger than the store
SaveData "big", Space(1048576)
```

#### Fix
Store less. Remove the values the program no longer needs with [[DeleteData]], and the files with [[Kill]].
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
A program cannot raise this error. When the program asks for input and the input supplied to it has run out, the run
stops with the stop reason `input_exhausted`, and the console reports that the input was used up. The number 62 is in
the list of runtime errors so that the message has a name. A `Try` block does not catch it, because the program does not
continue after the stop.

For how the IDE shows the input of a running program, see [[ide]].
````
New:
````markdown
In QB mode, `INPUT #` or `LINE INPUT #` reads past the end of a file.

```basic runtime-error=62
'$DIALECT: QB
' The file has one line, so the second LINE INPUT # finds nothing
OPEN "one.txt" FOR OUTPUT AS #1
PRINT #1, "only line"
CLOSE #1
OPEN "one.txt" FOR INPUT AS #1
LINE INPUT #1, a$
LINE INPUT #1, b$
```

The console is different. When the program asks for console input and the input supplied to it has run out, the run
stops with the stop reason `input_exhausted`, which no `Try` block and no `ON ERROR` handler sees. For how the IDE
shows the input of a running program, see [[ide]].

#### Fix
Check [[Eof]] before each read, as in `DO WHILE NOT EOF(1)`.
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, `OPEN`, `KILL` and `NAME` raise it for a file name that DOS does not accept. A program can
raise the number itself, with `ERROR 64` in QB mode or `Throw New RuntimeError(64)`, and the message is then
`Bad file name`.
````
New:
````markdown
In QB mode, [[Open]] or [[Kill]] gets a file name that breaks the rules of the store. A name has 1 to 64 characters
from `A`–`Z`, `a`–`z`, `0`–`9`, `_`, `-` and `.`, and it does not start with `.`. A folder, a drive or a space inside
the name is not allowed. A name in quotes that contains `:` is already compile error [[WB4102]].

```basic runtime-error=64
'$DIALECT: QB
' Files in the store have no folders
OPEN "notes/a.txt" FOR OUTPUT AS #1
```

#### Fix
Use a plain name such as `notes-a.txt`.
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
Old:
````markdown
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, `OPEN` raises it when too many files are open at once, or when the directory has no room for
another file. A program can raise the number itself, with `ERROR 67` in QB mode or `Throw New RuntimeError(67)`, and
the message is then `Too many files`.
````
New:
````markdown
In QB mode, all 255 file numbers are open, and [[FreeFile]] has no free number left to give.

```basic runtime-error=67
'$DIALECT: QB
' Open 255 files, then ask for one more number
FOR n% = 1 TO 255
    OPEN "f" + LTRIM$(STR$(n%)) + ".txt" FOR OUTPUT AS #n%
NEXT n%
f% = FREEFILE
```

#### Fix
Close the files that the program no longer needs with [[Close]].
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`
Old:
````markdown
QBasic chooses a screen mode with a number, as in `SCREEN 12`. WasBas has no numbered modes. `Screen` takes a size in pixels,
as in `Screen 320, 180`, and [[screen]] describes the sizes that are allowed.

> [!QBASIC]
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. WasBas has no numbered modes. `Screen` takes a size in pixels,
````
New:
````markdown
QBasic chooses a screen mode with a number, as in `SCREEN 12`. The default dialect has no numbered modes. `Screen` takes
a size in pixels, as in `Screen 320, 180`, and [[screen]] describes the sizes that are allowed. QB mode has QBasic's
modes, as the section *QB mode* describes.

> [!QBASIC]
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. The default dialect has no numbered modes. `Screen` takes a size in pixels,
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`
Old:
````markdown
and `Beep`, but a tone is queued, and the program goes on at once. `LoadSound` and `PlaySound` have no QBasic counterpart.
````
New:
````markdown
and `Beep`, but a tone is queued, and the program goes on at once. `LoadSound` and `PlaySound` have no QBasic counterpart.
In QB mode, `SOUND` counts clock ticks and `PLAY` plays music strings, as in QBasic.
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`
Old:
````markdown
QBasic rounds the binary value. When the 8th significant digit of that text is a 5 and no digit follows it, the 7th
digit can differ by one from QBasic.
````
New:
````markdown
QBasic rounds the binary value. When the 8th significant digit of that text is a 5 and no digit follows it, the 7th
digit can differ by one from QBasic.

Two more number cases differ:
- **Division by zero.** `1 / 0` gives an infinity, where QBasic raises error 11 (Division by zero). `\` by zero still raises [[rt11]].
- **`READ` of text into a number.** When `READ` puts a `DATA` item that is not a number into a numeric variable, it raises [[rt13]]. QBasic may report a syntax error (2) instead.
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`
Old:
````markdown
  the error arrives at your statement, so `ERL`, `RESUME` and `RESUME NEXT` work on your line.

### QBasic features that QB mode rejects

QB mode reports these QBasic features with the codes below. The program does not run until you remove them. The
features that give WB4001 come with a later version of WasBas.

| Feature | Diagnostic | Use instead |
|---|---|---|
| `PEEK`, `POKE`, `INP`, `OUT`, `WAIT`, `DEF SEG`, `BLOAD`, `BSAVE`, `VARPTR`, `VARSEG`, `SADD`, `SETMEM` | WB4101 | Variables and arrays of the program |
````
New:
````markdown
  the error arrives at your statement, so `ERL`, `RESUME` and `RESUME NEXT` work on your line.
- Some errors are raised by the test at the end of a loop, such as an overflow of the counter at `NEXT` or an error in
  the condition of `LOOP UNTIL`. For those, the console and `RuntimeError.Line` name the line of the `DO` or the
  `FOR`. `ERL` names the right line.
- An array used without `DIM` with seven subscripts would need more than 19 million elements. It raises [[rt7]], and
  the error names line 0.
- While `INPUT` or `LINE INPUT` waits in a graphics mode, the IDE shows the text console with the answer line, and the
  picture comes back after Enter. QBasic draws the question on the graphics screen.

### Graphics

- **Modes.** `SCREEN` takes the modes 0, 1, 2, 7, 9, 12 and 13. There are no screen pages, so `SCREEN` takes only the
  mode.
- **Rejected forms.** These give [[WB4105]]:
  - `PCOPY`, `VIEW`, `WINDOW` and `PMAP`;
  - the graphics `GET` and `PUT`;
  - `PAINT` with a tile pattern, `PALETTE USING` and `POINT(n)`.
- **Frame sync.** `WAIT &H3DA, 8` shows the picture and waits for the next frame of the display, so QBasic demos run at
  the display rate. Each one counts as a frame, like `Flip`.
- **Display.** The IDE shows every mode in a 4:3 box.
- **Text.** Text in graphics modes uses an 8 by 8 font drawn for WasBas, not the font of the VGA card, so letters look
  different.
  - A character code below 32, other than line feed, carriage return and tab, draws a hollow box.
  - `COLOR` takes palette indexes and has no blinking colours 16 to 31.
- **SCREEN 13 colours.** Colours 16 to 255 come from WasBas's own default palette: a grey ramp and blocks of hues, close
  to the VGA default but not the same. Set exact colours with [[Palette]].
- **DRAW.** [[Draw]] turns each move by A·90 + TA degrees and scales it by S/4. It then rounds the move to whole pixels,
  so a long path of small moves can end a pixel away from QBasic's. `C`, `S`, `A` and `TA` stay set until the next
  `SCREEN`.

### Sound

- **SOUND.** `SOUND` counts its length in clock ticks of 1/18.2 seconds, as in QBasic.
  - A frequency above 20000 Hz plays silence. QBasic raises error 5 above 32767.
  - `SOUND f, 0` plays nothing and does not stop a tone that is playing.
- **Waiting.** In `MF` mode, `PLAY` and `SOUND` wait only for their own notes, not for notes queued before in `MB` mode.
  `MB` has no buffer of 32 notes, so it never waits.
- **Error 5.** A note or pause longer than one hour raises [[rt5]]. So do `X` and `=`, because WasBas has no `VARPTR$`.
- **Rejected forms.** `PLAY(n)` gives [[WB4001]]. `ON PLAY`, `PLAY ON`, `PLAY OFF` and `PLAY STOP` give [[WB4104]].
- **Error lines.** A sound error that no `ON ERROR` handler traps names a line of `@prelude/qbsound.bas`. Under
  `ON ERROR`, `ERL` and `RESUME` see your line.

### Files and saved data

- **The store.** Files live in the program's store, not on a disk.
  - Each project has one store of at most 1,048,576 characters, shared with [[SaveData]].
  - The IDE saves it in `.wasbas/save/store.json` in the project folder.
  - A headless run, an example preview and the agent's `run` start with an empty store and keep nothing.
- **File names.** A file name has 1 to 64 characters from `A`–`Z`, `a`–`z`, `0`–`9`, `_`, `-` and `.`, does not start
  with `.`, and ignores case. There are no folders, drives or devices: a name in quotes with `:` gives [[WB4102]],
  and a computed one raises [[rt64]].
- **Text files only.** `RANDOM`, `BINARY`, `GET #`, `PUT #`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK`, `UNLOCK`, `LOC`
  and the `MKx$` and `CVx` functions give [[WB4102]].
- **Line ends and lengths.** `PRINT #` ends a line with LF alone, and `LINE INPUT #` drops a CR before the LF. [[Lof]]
  counts characters (UTF-16 units), not bytes.
- **Closing and EOF.** `CLOSE` of a number that is not open does nothing. [[Eof]] of a file opened for writing raises
  [[rt54]].
- **The comma.** The comma after `#n` is required in `PRINT #`, `WRITE #`, `INPUT #` and `LINE INPUT #`. Without it,
  the line is [[WB1010]].
- **When writes count.** Text written to a file counts in the store when the file is closed or the program ends.
- **Saving in the IDE.**
  - The runner sends the store to AuraGo at most twice a second and at the end of the run. So up to half a second of
    changes is lost when a run is cut off, for example by closing the window.
  - A damaged `store.json` makes runs start empty, and the console shows a hint until the file is fixed or deleted.
  - On a read-only desktop, the store is not saved.

### QBasic features that QB mode rejects

QB mode reports these QBasic features with the codes below. The program does not run until you remove them.

| Feature | Diagnostic | Use instead |
|---|---|---|
| `PEEK`, `POKE`, `INP`, `OUT`, `WAIT` (except `WAIT &H3DA, 8`), `DEF SEG`, `BLOAD`, `BSAVE`, `VARPTR`, `VARSEG`, `SADD`, `SETMEM` | WB4101 | Variables and arrays of the program |
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`
Old:
````markdown
| `TIMER ON`, `KEY(n) ON`, `COM(n)`, `STRIG(n)` and the other event switches | WB4104 | A loop that checks `INKEY$` or `TIMER` |
| A multi-line `DEF FN`, `EXIT DEF`, `END DEF` | WB4107 | A `FUNCTION`, or a single-line `DEF FN` |
| `LPRINT`, `LPRINT USING`, `WIDTH LPRINT`, `LPOS` | WB4108 | `PRINT` and `PRINT USING` |
| `SCREEN`, `PSET`, `PRESET`, `CIRCLE`, `PAINT`, `DRAW`, `PALETTE`, `VIEW`, `WINDOW`, `PCOPY`, `POINT`, `PMAP` | WB4001 | The default dialect, as [[drawing]] describes |
| `SOUND`, `PLAY` | WB4001 | `Sound` and `Beep` in the default dialect |
| `OPEN`, `CLOSE`, `GET`, `PUT`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK`, `UNLOCK`, `KILL`, `WRITE #` | WB4001 | `DATA` and `READ` for fixed data |
| `EOF`, `LOF`, `LOC`, `FREEFILE`, `MKI$`, `MKL$`, `MKS$`, `MKD$`, `CVI`, `CVL`, `CVS`, `CVD` | WB4001 | A later version of WasBas |
````
New:
````markdown
| `TIMER ON`, `PLAY ON`, `KEY(n) ON`, `COM(n)`, `STRIG(n)` and the other event switches | WB4104 | A loop that checks `INKEY$` or `TIMER` |
| A multi-line `DEF FN`, `EXIT DEF`, `END DEF` | WB4107 | A `FUNCTION`, or a single-line `DEF FN` |
| `LPRINT`, `LPRINT USING`, `WIDTH LPRINT`, `LPOS` | WB4108 | `PRINT` and `PRINT USING` |
| `SCREEN` pages, `PCOPY`, `VIEW`, `WINDOW`, `PMAP`, the graphics `GET` and `PUT`, `PAINT` tiles, `PALETTE USING`, `POINT(n)` | WB4105 | One screen with pixel coordinates, and [[Wait]] for each frame |
| `OPEN` with `RANDOM`, `BINARY`, `ACCESS`, `LOCK` or `LEN =`, the form `OPEN "O", #1, name`, a name in quotes with `:` | WB4102 | Text files `FOR INPUT`, `OUTPUT` or `APPEND` |
| `GET #`, `PUT #`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK`, `UNLOCK`, `LOC`, `MKI$`, `MKL$`, `MKS$`, `MKD$`, `CVI`, `CVL`, `CVS`, `CVD` | WB4102 | `WRITE #` and `INPUT #`, or [[SaveData]] |
| The function `PLAY(n)` | WB4001 | Time the music with `TIMER` |
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`
Old:
````markdown
These features are read by the checker and reported with WB4001 or WB4004. The program stops at the compile error and
````
New:
````markdown
These features are read by the checker and reported with WB1010, WB4001 or WB4004. The program stops at the compile error and
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`
Old:
````markdown
| `Friend`, `Shadows`, `Overloads`, `NotOverridable`, `WriteOnly` | WB4001, the word | The default access, or remove the word |
````
New:
````markdown
| `Friend`, `Shadows`, `Overloads`, `NotOverridable`, `WriteOnly` | WB4001, the word | The default access, or remove the word |
| A statement whose first argument begins with a parenthesis, such as `LOCATE (y) + 1, x` | WB1010 | Put the value in a variable first, or write `LOCATE y + 1, x` |

The WB1010 row does not apply to the point in parentheses of `PSET`, `PRESET`, `LINE`, `CIRCLE` and `PAINT`, which is
part of those statements.
````

Edit: `documentation/wasbas-manual/en/23-screen.md`
Old:
````markdown
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. WasBas has no numbered modes. `Screen` takes a size in pixels,
> and every color is a 24-bit value that `RGB` builds from three components.
````
New:
````markdown
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. The default dialect has no numbered modes. `Screen` takes a
> size in pixels, and every color is a 24-bit value that `RGB` builds from three components. In QB mode, `SCREEN 12` and the
> other QBasic modes work with palette colours, as [[Screen]] describes.
````

Edit: `documentation/wasbas-manual/en/02-ide.md`
Old:
````markdown
simulations. Each example is a complete program. Read an example after you finish Part I, and run it, to see how a
larger program is built.
````
New:
````markdown
simulations. Each example is a complete program. Read an example after you finish Part I, and run it, to see how a
larger program is built.

The last eight examples are QBasic demos in SCREEN 13: Starlight, Neon Plasma, Inferno, Tunnel Run, Metaballs, Rain
Pond, Julia Morph and Vector Cubes.
- Each one computes the whole screen anew in every frame.
- A small display at the top shows its speed: frames per second, and millions of pixels (Mpx/s) or of iterations
  (Miter/s) per second.
- The keys are the same in all eight: `+` and `-` change the amount of detail, Space pauses, H hides the speed display,
  and Esc ends the demo.
- They are written in QB mode, with the statements that [[Screen]], [[Wait]] and [[Play]] describe.
````

- [ ] **Step 14: Generate the handbook HTML (examples check)**

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected: the build exits 0. A build error is reported as `<source>:<line>: <message>`:
- **A cross-reference that does not resolve or an unbalanced syntax box:** fix the source line.
- **An unknown builtin in `{{signatures}}`:** check that J2 landed `SaveData`, `LoadData` and `DeleteData`.

- [ ] **Step 15: Run the coverage and example tests**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestCoverage|TestExamples)' -count=1 2>&1 | tail -n 30
```
Expected:
- `ok  aurago/internal/wasbas/manual`.
- **An `output differs` failure in a new example:** compare it with the rule in Parts F, H or J.
  - If the docs state the rule correctly, fix the expected output or the example and report it.
  - If the docs and the implementation disagree, stop and report. Do not change the docs to match a bug.

- [ ] **Step 16: Generate the full handbook (screenshots and PDF)**

```bash
npm run build:wasbas-manual
```
Expected:
- **Screenshots.** The build renders the screenshots of the new graphics examples. There are seven: Draw, Paint, Palette, PReset, the QB mode of Screen, Wait and the WB4105 fix.
  - Each QB example logs `screenshot img/ex-<hash>.png: <id>, 320x200, done after <n> frames`. `n` is 30 for the Wait example and 0 for the others.
  - Kept images are not rendered again.
- **The PDF** has more than 1008 pages and at most 1500 (`MAX_PAGES`). Report the count from the build log.
- **A QB screenshot that is all black:** the runner's exit flush did not reach `qbCanvas`. Check that `finish()` calls `qbFlush` before it posts `wb:exit`, and report it. Do not edit `runner.js` in this task.

Open two of the new PNGs under `ui/wasbas-manual/img/` with the Read tool:
- **The Screen QB-mode picture:** a yellow box around a filled blue box, a dashed white line, a red circle, a green arc with two radius lines, and a cyan text line near the bottom.
- **The Draw picture:** a white house outline filled red, with a yellow door.

- [ ] **Step 17: Check freshness and run the handbook tests**

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```
Expected:
- `wasbas-manual: up to date`.
- `--- PASS` lines for `TestCoverage`, `TestExamples`, `TestFresh` and `TestHashPin`, then `ok  aurago/internal/wasbas/manual`.

- [ ] **Step 18: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- The report must not say `partial: true` or `truncated: true`. If it does, run it again.
- **Changed symbols:** `Statements`, `qbTopics`, `TestTopics`, and possibly `QB_WORDS` and `shoot`.
- The Markdown, JSON and generated files appear at most as file-level changes.
- **Changes outside the paths of Step 19** belong to other sessions. Leave them alone.

- [ ] **Step 19: Commit**

```bash
m=documentation/wasbas-manual/en
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): QB graphics, sound and files in topics, docs and handbook; coverage complete (P4c L3)" -- \
  internal/wasbas/reference/topics_qb.go internal/wasbas/reference/reference_test.go internal/wasbas/qbwords/qbwords.go \
  ui/js/desktop/apps/wasbas/wasbas-lang.js scripts/wasbas/test-editor-unit.mjs scripts/wasbas-manual/shot.html \
  prompts/tools_manuals/wasbas.md documentation/wasbas.md documentation/wasbas-manual/manual.json \
  $m/02-ide.md $m/23-screen.md \
  $m/ref/c.md $m/ref/d.md $m/ref/e.md $m/ref/f.md $m/ref/i.md $m/ref/k.md $m/ref/l.md $m/ref/o.md $m/ref/p.md $m/ref/r.md $m/ref/s.md $m/ref/w.md \
  $m/appendix/a-compile-errors.md $m/appendix/b-runtime-errors.md $m/appendix/e-differences.md \
  $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one commit on main with the 26 listed source paths plus the regenerated files under `ui/wasbas-manual/`.

**Manual acceptance (for the user, after deployment; not a plan step):**
1. In the IDE, open a QB file. `WAIT`, `PLAY`, `OPEN` and `KILL` show as keywords, and the same words in a default-dialect file do not.
2. Press F1 on `PLAY`, `OPEN` and `WAIT` in a QB file. The handbook opens at the new entries.
3. Check the handbook pages Screen (QB mode), Draw and Wait: their pictures show the QB screen at 320×200.
4. Check that the differences appendix lists the WB1010 row for `LOCATE (y) + 1, x`.

## Self-review

**Spec coverage** (§3 row L, §11, §12 L1–L3, §14, §15, §20.3 and §20.4):

| Item | Where |
|---|---|
| §11 corpus: 31 `qbc_` programs (≥ 10 `.pix`, ≥ 3 OPEN, ≥ 2 sound), ≥ 60 `qb_`, 400 outside `qbc_` | L1, `TestCorpusCounts` (CR-L5) |
| §11 demos, amended by CR-L1: eight SCREEN 13 demos, gallery 20–27 | L2a, L2b |
| §11 topics `qb-graphics`, `qb-sound`, `qb-files` (≤ 1200 characters, exact list) | L3 Steps 2–3 |
| §11 developer docs `### QB screen, sound and files (P4c)` | L3 Step 7 |
| §11 agent docs: short QB section, ≥ 5 JSON examples | L3 Step 6 |
| §11 handbook: an entry for every expected name, coverage complete, full build | L3 Steps 9–17 |
| §11 IDE highlighting of the new QB words | L3 Step 5 |
| §12 L1 / L2 / L3 ("as E3") | L1 tests; `TestDemos` and the Node stage; L3 Steps 2, 3, 5, 6, 15 and 17 |
| §14 batches | CR-L6: batch 12 is G1, L1, L2a; batch 13 is L2b, L3 |
| §15 handbook freshness and silent example breaks | `--html-only` in Step 14, one full build in Step 16, `TestExamples` in Steps 15 and 17 |
| §20.4 items | e-differences: Numbers (1/0, READ 13) and Waiting (loop tail line, rank-7 array) |
| CR-L7 items: CR-G2, CR-H6/H7, J.13/CR-J13, CR-F20 item 5, `"wait"` word | e-differences Graphics, Sound and Files; Steps 4 and 12 (Wait entry) |
| Part K known limits, route, answers, gates, file, hint | `documentation/wasbas.md` (Step 7); user-facing limits in e-differences |
| Coordinator: WB1010 row for `LOCATE (y) + 1, x` | e-differences "Not supported in this version" (Step 13) |
| Coordinator: the eight real demo titles | `documentation/wasbas.md` (Step 7, twice) and `02-ide.md` (Step 13) |

**Change requests and measured data.** CR-L1 to CR-L7 were accepted. The coordinator's condition for CR-L3 holds: every demo uses `frames: 1`.

| Demo | Logged L1 steps | `max_steps` | Node Release ms per frame |
|---|---|---|---|
| Starlight | 2,720,390 | 5M | within 8 ms |
| Neon Plasma | 21,556,367 | 33M | within 8 ms |
| Inferno | 32,301,580 | 49M | within 8 ms |
| Tunnel Run | 20,313,437 | 31M | within 8 ms |
| Metaballs | 24,840,802 | 38M | 2.47 |
| Rain Pond | about 40.5M | 61M | 2.62 |
| Julia Morph | 48,900,473 | 74M | 3.31 |
| Vector Cubes | 1,303,290 | 2M | 1.05 |

- The L2a Node times were within the 8 ms cap and the coordinator's ~6 ms headroom.
- Go reports 27 demos in 2.7 s, each subtest at most 2.4 s.
- npm reports `431 cases, 2659 runs, 27 demos OK`.

**Errata already applied by the coordinator:**
- **Step estimates.** The L2a estimates were 2–3× too low; about 160 L1 steps per PSET pixel is the working figure.
- **qbshot.** It needs `--steps 10000000000` and prints `320x200`.
- **Inferno.** The wind and fuel modulation now averages out along the motion it drives.
- **Rain Pond contrast.** `\16`→`\8`, -400→-1000 and 300→600.
- **Parentheses.** No statement starts its first argument with `(`. L3's new examples keep that rule; the coordinate pairs of graphics statements are their own syntax.

**Other errata:**
- **This part's header** names `manual/run.go` for L3, which does not change. It omits `shot.html`, `test-editor-unit.mjs` and `23-screen.md` (see the note at the top of Task L3).

**Placeholder scan.**
- **Placeholders.** No "TBD", no "similar to", and no step without code or command.
- **Edit anchors.** Every Old anchor was read from the current files, or for `qbwords.go` from F.4 "after F2".
- **Numbers left open.** The PDF page count and the screenshot hashes are reported by the executor, because they are generated values.

**Test economy.**
- **Tests added.** One editor check and the extended topic list. No new Go test.
- **Runs.** Each changed area gets one focused run:
  - reference;
  - the editor unit;
  - the agent manual;
  - the handbook tests, before and after the full build.
- **Left out.** No package-tree run and no `npm run test:wasbas`. L2b ran both just before, and L3 touches no compiler path. `qbwords.Statements()` has the single caller `ExpectedNames`.
- **Cost.** The ten QB handbook examples each run well under 2M L1 steps. `TestExamples` should grow by a second or two.

**Risks.**
1. **Expected outputs were derived, not run.** I derived them from the rules of Parts F, H, J and K:
   - `length 23`;
   - `1500 ms` and `1000 ms`;
   - `first free 2, next free 3`;
   - `while writing 8`;
   - `box 4, pixel 2, inside 0, outside -1`;
   - `Ada is 36`.

   Step 15 catches a mismatch. The rule there is to fix the example only when the docs state the rule correctly.
2. **Topic bodies** are about 1025–1046 characters by my count. Step 3 has the fallback.
3. **The QB screenshots** depend on G1's `R.createQbDevice`, `host.qbScreen` and the exit flush. They come out at the mode size, 320×200, not at the IDE's 4:3. Step 16 names the check for an all-black picture.
4. **Builtin names.** `SCREEN`, `PSET`, `CIRCLE` and `SOUND` are also modern builtin names. Their colour in a QB file depends on which class the tokenizer checks first. The new check uses only words that are not builtins.
5. **The PDF** grows by an estimated 30–50 pages, which is far below `MAX_PAGES` (1500).

**Hand-offs.**
- **To the coordinator:** the ★ review of batch 13 (L2b and L3), and the `docs/superpowers/plans` overview amendment wording from CR-L1.
- **To the user:**
  - the demo browser check (L2b manual acceptance);
  - the IDE and handbook checks above;
  - the save acceptance of Part K (counter, reopen, QB append);
  - deployment.
