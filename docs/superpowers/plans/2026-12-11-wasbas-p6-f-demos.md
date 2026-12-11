# WasBas P6 — Part F: Demo assets and the three 3D showcase demos

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship three 3D gallery demos that make people stop and stare: `cascade` (order 28), `orrery` (29) and `neoncity` (30), together with what they need (P6 Part 0 §10). The part delivers:
- **F1:** asset plumbing:
  - `examples` loads an `assets/` folder per demo, with the P6-15 caps;
  - the detail route sends the assets as base64;
  - `copyExample` uploads them create-only before the project files;
  - `checkDemo` and `runDemos` serve them to the model runs;
  - `.gitattributes` marks the files binary.
- **F2:** `make-g3d-assets.mjs --demos` generates every demo asset: twelve files (one GLB, eleven WAVs). The embed line then takes them in.
- **F3–F5:** the demo programs, their `meta.json`, `expect.json` and goldens. These come in later chunks.
- **F6–F8:** none. The review polish is folded into F3, F4 and F5 (see their "Polish folded in" notes and CR-F8).

**Architecture:**
- **Assets.** A demo folder may hold `assets/<name>.glb|.wav`:
  - names match `^[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav)$`;
  - each file is 1 byte to 512 KiB, the demo total is at most 1 MiB and at most 32 files.
  - Go enforces this in `loadAssets` (embedded FS, plus the on-disk check in TestDemoMeta). The IDE re-checks it before writing.
  - A program loads a file as `"assets/<name>"`. This path is the same in the interpreter (`interp.Options.Assets`), the Node model run (`runModule` `assets`) and the IDE (`/api/wasbas/asset?path=<root>/assets/<name>`).
- **Transport.** `GET /api/wasbas/examples/<id>` adds `"assets":[{"path","data"}]`, with `data` base64 from `encoding/json`. The key is omitted when the demo has no assets. `copyExample` decodes each file and POSTs it to `/api/desktop/upload` (fields `path` = `WasBas/<name>/assets`, `file`) with `If-None-Match: *`. It then writes the `.bas` files and finally `wasbas.json`.
- **Pending demos.** F2 creates asset-only folders before F3–F5 add `main.bas`. The gallery tests treat the three ids as pending, and F3, F4 and F5 each remove their own id.
- **Generator.** The generator is plain Node and fully deterministic: seeded mulberry32, no clock. Every sound is mono 16-bit 22,050 Hz and is original synthesis. The orrery is built in code with `GlbBuilder`. No external file, font or library is used.

**Tech Stack:**
- Go 1.x (`embed`, `testing/fstest`);
- the classic-script desktop IDE (`api()`, `FormData`, `Blob`, `atob`);
- Node ≥ 22 ES modules (`node:zlib`, `node:crypto`);
- three 0.186.1 GLTFLoader as the consumer of the GLB (glTF 2.0: COLOR_0 VEC3 float, rotation channels, embedded PNG).

**Tasks and batches** (§15):
- F1 and F2 are batch 9 ★ (with G1). Run F1, then F2.
- F3 is batch 10, F4 batch 11, F5 batch 12.
- Shared-file order:
  - `scripts/test-wasbas.mjs`: D1 → F1;
  - `scripts/wasbas/make-g3d-assets.mjs`: C3 → F2;
  - `internal/wasbas/examples/examples_test.go`: F1 → F3 → F4 → F5.

**Files:**
- Modify `.gitattributes`: binary rules for demo assets (F1).
- Modify `internal/wasbas/examples/examples.go`: `Asset`, `Detail.Assets`, `loadAssets` (F1); the embed line (F2).
- Modify `internal/wasbas/examples/examples_test.go`: gallery ids, pending demos, asset loader, TestLoadDemoAssets (F1); one `pendingDemos` line each in F3, F4 and F5.
- Modify `internal/server/wasbas_handlers.go`: `assets` in the detail answer (F1).
- Modify `ui/js/desktop/apps/wasbas/wasbas-project.js`: `exampleAssets`, `uploadAsset`, `copyExample` (F1).
- Modify `scripts/wasbas/test-desktop-projects.mjs`: the upload fake and one check (F1).
- Modify `scripts/test-wasbas.mjs`: `runDemos` passes `assets` (F1).
- Modify `scripts/wasbas/make-g3d-assets.mjs`: the `--demos` mode (F2).
- Create (generated, F2):
  - `internal/wasbas/examples/cascade/assets/{clack1,clack2,clack3,knock,roll}.wav`;
  - `internal/wasbas/examples/orrery/assets/{orrery.glb,tick.wav,chime.wav}`;
  - `internal/wasbas/examples/neoncity/assets/{hum,rain,siren,whoosh}.wav`.
- Create (F3, F4, F5): `internal/wasbas/examples/<id>/main.bas`, the module `.bas` files each task names, `meta.json`, `expect.json`, and the goldens the `-update` run writes (`expect.out`, `expect.log`).

---

## Contract for later parts

**F.1 Asset API (F1).**
- `examples.Detail.Assets []examples.Asset` holds `{Path "assets/<name>", Data []byte}` sorted by name. `Get` returns copies.
- A bad assets folder skips the whole demo with a loader problem `"<id>: assets/…"`.
- The constants `assetDir`, `maxAssetBytes` (512 << 10), `maxDemoAssetBytes` (1 << 20), `maxDemoAssets` (32) and `assetPattern` live in `examples.go`.
- `checkDemo` passes `Assets: demoAssets(d.Assets)` to the L1 and L2 runs. `runDemos` passes `{ "assets/<name>": Uint8Array }`. In the model mode, a missing asset is error 53, so a wrong name fails TestDemos.
- The detail JSON key is `assets` (omitempty). `copyExample` uploads first and refuses the whole copy with `bad_path` on any rule break.

**F.2 Pending demos.**
- `galleryIDs` ends `…, "qb-vector", "cascade", "orrery", "neoncity"` and `wantDemos = 30`.
- After F1 the line reads exactly:
  `var pendingDemos = map[string]bool{"cascade": true, "orrery": true, "neoncity": true}`
- F3 changes it to `{"orrery": true, "neoncity": true}`, F4 to `{"neoncity": true}`, and F5 to `map[string]bool{}`.
- While an id is pending, `TestDemoMeta` ignores its folder and its loader problem (`shippedProblems`). Node `runDemos` skips folders without `main.bas`.

**F.3 Asset inventory (F2).** All WAVs are mono, 16-bit, 22,050 Hz. Loops are seamless: tones have whole periods per loop, and noise is folded over the end with an equal-power crossfade. One-shots fade out over their last 5 ms. The table gives the peak level as a fraction of full scale.

| Demo | File | Bytes | Kind | Content and intended use |
|---|---|---|---|---|
| cascade | `clack1.wav` | 5,336 | 0.12 s one-shot, peak 0.9 | Domino strike, modes from 1850 Hz, body 420 Hz. Volume from `CollisionSpeed`, pitch 0.9–1.15. |
| cascade | `clack2.wav` | 5,336 | 0.12 s one-shot, peak 0.9 | Same, 2250 Hz / 520 Hz. |
| cascade | `clack3.wav` | 5,336 | 0.12 s one-shot, peak 0.9 | Same, 2700 Hz / 600 Hz. |
| cascade | `knock.wav` | 13,274 | 0.3 s one-shot, peak 0.9 | Glass marble on stone: 2.4 kHz tink plus a low knock. Marble impacts. |
| cascade | `roll.wav` | 88,244 | 2 s loop, peak 0.7 | Rolling rumble with a tile-joint click every 0.25 s. Looped per marble, volume and pitch from speed. |
| orrery | `orrery.glb` | about 400,000 (cap 524,288) | model | F.4. |
| orrery | `tick.wav` | 44,144 | 1 s loop, peak 0.8 | Tick at 0 s, lower tock at 0.5 s, soft whirr. Looped on the orrery; pitch follows the speed key. |
| orrery | `chime.wav` | 132,344 | 3 s one-shot, peak 0.9 | Brass bell bar on G5 (784 Hz) with a shimmer and a fifth. Planet click; pitch per planet. |
| neoncity | `hum.wav` | 176,444 | 4 s loop, peak 0.7 | Night rumble, 50 Hz mains hum, a 110/165/220 Hz drone that beats every 2 s. At the listener. |
| neoncity | `rain.wav` | 176,444 | 4 s loop, peak 0.6 | Rain hiss and about 60 drops per second. At the listener, under the hum. |
| neoncity | `siren.wav` | 176,444 | 4 s one-shot, peak 0.9 | Far-away wail, 650→1350→650 Hz twice, dulled, three echoes. Positional, now and then. |
| neoncity | `whoosh.wav` | 61,784 | 1.4 s one-shot, peak 0.9 | Air band 400→2500→600 Hz plus an engine tone falling 180→120 Hz. On a car passing the camera. |

Totals: cascade 117,526 bytes; orrery about 576,000; neoncity 591,116. All are under 1 MiB.

**F.4 `orrery.glb`.**
- **Frame:** metres, Y up, the origin at the centre of the base bottom. About 1.24 m across (the base radius is 0.62). The Sun's top is at y 0.505; all planets ride at y 0.44.
- **Root nodes:**
  - `Base` (walnut drum), `Plate` (brass ring), `Dial` (star dial, y 0.116, r 0.5), `SunPost`;
  - `Sun` (pivot at (0, 0.44, 0)) with child `SunBall` (r 0.065);
  - `Sleeve<P>` (static tubes);
  - pivots `Mercury`, `Venus`, `Earth`, `Mars`, `Jupiter`, `Saturn` at the origin, which turn about Y;
  - `GearMain` (48 teeth, y 0.122), `Pinion1`..`Pinion4` (16 teeth at radius 0.2, 45/135/225/315°), `Axle1`..`Axle4`, `GearTop` (32 teeth, y 0.14).
- **Under each planet pivot `<P>`:** `Collar<P>`, `Arm<P>`, `Post<P>`, and `<P>Ball`. Orbit and ball radius:

  | Planet | Orbit (m) | Ball radius (m) |
  |---|---|---|
  | Mercury | 0.11 | 0.016 |
  | Venus | 0.17 | 0.024 |
  | Earth | 0.27 | 0.028 |
  | Mars | 0.375 | 0.022 |
  | Jupiter | 0.46 | 0.05 |
  | Saturn | 0.61 | 0.042 |

  Exceptions:
  - `EarthBall` hangs under `EarthTilt` (23.4° about Z);
  - `SaturnBall` and `SaturnRings` hang under `SaturnTilt` (26.7°);
  - `Earth` also holds `MoonArm`, which holds `MoonRod` and `Moon` (offset 0.06); `Moon` holds `MoonBall` (r 0.01).
- **Clip 0, `"Orbit"`:** 120 s, LINEAR rotation keys, loops without a jump. Turns per clip:

  | Node | Turns per clip |
  |---|---|
  | Mercury | 40 |
  | Venus | 16 |
  | Earth | 10 |
  | Mars | 5 |
  | Jupiter | 2 |
  | Saturn | 1 |
  | MoonArm | 60 |
  | EarthBall (spin) | 30 |
  | MarsBall (spin) | 30 |
  | JupiterBall (spin) | 48 |
  | SaturnBall (spin) | 40 |
  | GearMain | 10 |
  | Pinion1–4 | −30 each (they mesh with GearMain) |
  | GearTop | 16 |
- **Materials (11):**
  - `Brass` (brushed texture, metallic 1, rough 0.34);
  - `Wood` (walnut texture, rough 0.5);
  - `Dial` (texture, also as the emissive map, emissive factor 0.35);
  - `Steel`;
  - `Sun` (emissive factor (1, 0.62, 0.18); F4 raises it with `EntityEmissive` on `FindChild(model, "SunBall")`);
  - `Painted` (white plus vertex colours: Earth, Jupiter with its red spot, Saturn);
  - `Mercury`, `Venus`, `Mars`, `Moon`;
  - `Rings` (double-sided, vertex colours, Cassini gap).
  - Textures are 256² RGB PNGs. The orrery has 59 nodes and 20,148 rendered triangles.
- **Picking:** register `FindChild(model, n)` for n in `Sun`, `Mercury`, `Venus`, `Earth`, `Moon`, `Mars`, `Jupiter`, `Saturn`. A click on a ball, arm or post returns the nearest registered ancestor; the Moon wins over Earth for `MoonBall`.
- **Model mode** (Go interpreter and Node tests): `LoadMesh` gives an empty `model` entity, `FindChild` gives a non-zero placeholder, `CameraPick` gives 0, and the animation calls do nothing. So F4 prints nothing that depends on them.

**F.5 Generator.**
- Command: `node scripts/wasbas/make-g3d-assets.mjs --demos [--out <dir>]` writes `<dir>/<demo>/assets/<file>`. It throws above 512 KiB per file or 1 MiB per demo.
- F3–F5 use the assets as they are. Any later change to an asset edits the generator in F2 and reruns F2's Generate step.

**F.6 Not covered.**
- The read-only example preview has no asset root (CR-F6).
- The handbook text about `assets/` belongs to Part G (`documentation/wasbas.md:178` currently describes only `.bas` files).

---

## Part 0 change requests

**CR-F1: the embed line changes in F2, not F1.**
- *Change:* §10.1's embed extension (`*/assets/*.glb */assets/*.wav`) is applied by F2 after its Generate step. F1 adds the loader, the caps, `Detail.Assets`, the handler, `copyExample` and the tests, and leaves `examples.go:24` unchanged.
- *Evidence:* `internal/wasbas/examples/examples.go:24` reads `//go:embed */*.bas */meta.json`. A `go:embed` pattern that matches no file is a compile error, and no asset exists before F2.
- *Reason:* F1 must compile and pass on its own.

**CR-F2: explicit binary rules for demo assets.**
- *Change:* F1 adds `internal/wasbas/examples/*/assets/*.glb binary` and `…/*.wav binary` after `.gitattributes:154`. This replaces C-C1's note that demo assets need no line.
- *Evidence:*
  - `.gitattributes:2` `* text=auto` would decide `.glb` files by guessing;
  - `:110` `*.wav binary` covers WAVs only globally;
  - `:151-154` cover `internal/wasbas/testdata/**` only.
- *Reason:* Assets are hashed byte for byte (determinism check), so no EOL conversion may ever touch them. This is the coordinator's decision.

**CR-F3: the three demos are pending from F1 to their own task.**
- *Change:* F1 appends the ids to `galleryIDs`, sets `wantDemos = 30` and lists them in `pendingDemos`. TestDemoMeta skips the folders of pending demos and filters their loader problems (`shippedProblems`). F3, F4 and F5 each remove their id (F.2).
- *Evidence:*
  - `examples_test.go:42` (`pendingDemos`), `:327-331` (`shippedDemos` skips pending ids);
  - `:445-464` (TestDemoMeta fails on any loader problem and on any extra folder);
  - `examples.go:134-137` (a folder without `meta.json` becomes a problem).
  - After F2, `cascade/`, `orrery/` and `neoncity/` hold only `assets/`.
- *Reason:* Every batch stays green.

**CR-F4: where the "editor-unit upload check" lives.**
- *Change:* §13 F1's editor-unit check goes into `scripts/wasbas/test-desktop-projects.mjs` (run as `node scripts/wasbas/test-desktop-projects.mjs`), not into `test-editor-unit.mjs`.
- *Evidence:* `test-desktop-projects.mjs:1-3` is the unit test of `wasbas-project.js`, and its copyExample check is at `:231-243`. `test-editor-unit.mjs` tests the editor and has no fake desktop file API.
- *Reason:* The check needs the existing fake of the desktop file routes.

**CR-F5: `internal/server/wasbas_handlers_test.go` stays unchanged.**
- *Change:* §3 lists the file for F; F1 does not edit it. It runs the existing test instead.
- *Evidence:* `TestWasBasExampleDetailCarriesTheProjectFiles` (`wasbas_handlers_test.go:380-416`) checks `examples.IDs()[0]` (mandelbrot, no assets) for exactly six keys. With `json:"assets,omitempty"` it stays green, and in doing so it proves the omission.
- *Reason:* Minimal tests.

**CR-F6: the read-only preview has no assets (limitation, decision needed).**
- *Change:* none in F. In a read-only workspace, the gallery opens an example as a preview with `root: null`, so `LoadMesh`/`LoadSound` in the 3D demos stop with error 53.
- *Evidence:* `ui/js/desktop/apps/wasbas/wasbas.js:411-416` (`assetRoot()` is null without a root) and `:664-668` (the read-only branch of `openExample`).
- *Reason:* Fixing it needs a preview asset source, for example a data map from the detail body. That is outside §3 F. The coordinator decides: document it in Part G, or add a follow-up.

**CR-F7: sound inventory.**
- *Change:* §10.2's list becomes the F.3 table:
  - impacts are `clack1`–`clack3` (domino variants) plus `knock` (marble);
  - `neoncity` gains `rain.wav`, a loop under the hum that goes with the rain particles.
- *Evidence:* §10.4 asks for at least 3 impact variants (cascade) and for rain of at least 5,000 particles (neoncity). §10.2 has no rain sound.
- *Reason:* Rain without sound breaks the scene. The size stays under the cap (591,116 bytes).

---

### Task F1: Demo asset plumbing

**Files:**
- Modify: `.gitattributes`
- Modify: `internal/wasbas/examples/examples.go`
- Modify: `internal/wasbas/examples/examples_test.go`
- Modify: `internal/server/wasbas_handlers.go`
- Modify: `ui/js/desktop/apps/wasbas/wasbas-project.js`
- Modify: `scripts/wasbas/test-desktop-projects.mjs`
- Modify: `scripts/test-wasbas.mjs`
- Test: `go test ./internal/wasbas/examples` (TestLoadDemoAssets, TestDemoMeta), `node scripts/wasbas/test-desktop-projects.mjs`, and the existing server detail test as the compile check of the edited handler.

**Minimal tests** (§13 F1):
- the fstest asset test (TestLoadDemoAssets);
- the on-disk cap check in TestDemoMeta;
- one editor-unit upload check;
- plus one existing server test (CR-F5).

**Breaks and fixes:** none. No current demo has an `assets/` folder. The existing copyExample check writes only PUTs, and `puts()` ignores the new POSTs.

**Security notes** (for the security-agent review):
1. **Source.** Assets come only from the embedded gallery (`demoFS`); no route accepts asset input. `loadAssets` takes only the files that sit directly in `<id>/assets/` and match `^[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav)$`. It refuses subfolders, empty files, files over 512 KiB, more than 1 MiB per demo and more than 32 files, and any of these skips the demo. TestDemoMeta repeats the check on disk, so a file the embed patterns would drop cannot slip in unnoticed.
2. **Transport.** Go `encoding/json` base64; the key is omitted when there are no assets. No new route and no auth change.
3. **Client re-check.** Before any write, `exampleAssets` checks the received JSON again with the same limits (defence in depth):
   - the path must match `^assets\/[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav)$`: no further `/`, no leading dot, no `..`;
   - duplicates are refused;
   - base64 alphabet and length are checked;
   - the decoded size is computed before `atob`.

   Any failure rejects with `bad_path` and writes nothing (asserted).
4. **Write target.** `WasBas/<id or id-N>/assets/<name>`, where `validName` guards the id (`wasbas-project.js:21,29-31`). The upload is create-only (`If-None-Match: *`). The saved path must equal the requested one, otherwise the copy fails with `exists`.
5. **Second line on the server.** `requireDesktopOperation(…, desktopScopeWrite, desktopWrite)` (`desktop_handlers_files.go:418`), `sanitizeUploadFilename` (`:457`), and workspace resolution without symlinks (`atomic_write.go:27`). The read side (`/api/wasbas/asset`, 16 MiB cap, `wasbas_asset.go:21`) is unchanged.

- [ ] **Step 1: Pre-check and impact**

```bash
git diff --quiet -- .gitattributes internal/wasbas/examples internal/server/wasbas_handlers.go ui/js/desktop/apps/wasbas/wasbas-project.js scripts/wasbas/test-desktop-projects.mjs scripts/test-wasbas.mjs && echo CLEAN
```
Expected: `CLEAN`. Otherwise a foreign session has edits in an F1 file: stop and report, and touch nothing.

```bash
for s in loadDemo checkDemo handleWasBasExample copyExample runDemos fakeDesktop; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected callers:
- `loadDemo` ← `loadAll` (`examples.go`);
- `checkDemo` ← `TestDemos`;
- `handleWasBasExample` ← the route table in `internal/server`;
- `copyExample` ← reached dynamically through `projects.copyExample` (`wasbas.js:671`), so UNKNOWN is likely;
- `runDemos` ← `runAll` (`scripts/test-wasbas.mjs`);
- `fakeDesktop` ← the checks in its own file.

Judge only these files; other symbols with the same names are unrelated. On HIGH or CRITICAL, stop and report. On UNKNOWN, or for `Get` and `Detail` (names too generic for the graph), confirm with:
```bash
git grep -n -e "loadDemo(" -e "examples.Get(" -e "examples.Detail" -e "copyExample(" -e "runDemos(" -- internal cmd ui/js scripts
```
Expected:
- `loadDemo(`: `examples.go` only;
- `examples.Get(`: `wasbas_handlers.go:311` and `wasbas_handlers_test.go:383`;
- `examples.Detail`: no hits;
- `copyExample(`: `wasbas-project.js`, `wasbas.js:671` and `test-desktop-projects.mjs`;
- `runDemos(`: `scripts/test-wasbas.mjs` only.

- [ ] **Step 2: Write the failing tests**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
// galleryIDs is the order of the demo gallery (Part 0 section 9.1; P4c CR-L1
// appends the eight QB demos).
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake", "catcher", "breaker", "cave", "swarm", "raytracer", "zxspectrum", "voxelflight", "glowdigger", "stargarden", "qb-starlight", "qb-plasma", "qb-inferno", "qb-tunnel", "qb-metaballs", "qb-ripples", "qb-julia", "qb-vector"}

// wantDemos is the size of the gallery (Part 0 section 9.3; P4a Part 0
// section 11.2 adds Star Garden as demo 19; P4c CR-L1 adds the QB demos 20-27).
const wantDemos = 27

// pendingDemos are gallery demos whose folders a later task adds; the gallery
// checks skip them. P4c L2b leaves this map empty.
var pendingDemos = map[string]bool{}
```
New:
```go
// galleryIDs is the order of the demo gallery (Part 0 section 9.1; P4c CR-L1
// appends the eight QB demos; P6 Part F appends the three 3D demos).
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake", "catcher", "breaker", "cave", "swarm", "raytracer", "zxspectrum", "voxelflight", "glowdigger", "stargarden", "qb-starlight", "qb-plasma", "qb-inferno", "qb-tunnel", "qb-metaballs", "qb-ripples", "qb-julia", "qb-vector", "cascade", "orrery", "neoncity"}

// wantDemos is the size of the gallery (Part 0 section 9.3; P4a Part 0
// section 11.2 adds Star Garden as demo 19; P4c CR-L1 adds the QB demos 20-27;
// P6 Part 0 section 10.3 adds the 3D demos 28-30).
const wantDemos = 30

// pendingDemos are gallery demos whose folders a later task adds; the gallery
// checks skip them, and shippedProblems drops their loader problems (after P6
// F2 their assets/ folders exist before their main.bas). P6 F1 lists the three
// 3D demos; F3, F4 and F5 each remove their id.
var pendingDemos = map[string]bool{"cascade": true, "orrery": true, "neoncity": true}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	r1 := interp.Run(ctx, l1.Module, interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: limit, Timeout: runTimeout, MaxFrames: in.Frames, KeyEvents: in.KeyEvents})
```
New:
```go
	r1 := interp.Run(ctx, l1.Module, interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: limit, Timeout: runTimeout, MaxFrames: in.Frames, KeyEvents: in.KeyEvents, Assets: demoAssets(d.Assets)})
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	opts := interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: l2StepFactor * limit, Timeout: runTimeout, Fuel: runFuel, Chaos: true, Seed: 1, MaxFrames: in.Frames, KeyEvents: in.KeyEvents}
```
New:
```go
	opts := interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: l2StepFactor * limit, Timeout: runTimeout, Fuel: runFuel, Chaos: true, Seed: 1, MaxFrames: in.Frames, KeyEvents: in.KeyEvents, Assets: demoAssets(d.Assets)}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	return ids, order
}

// runDetail explains a run that did not end normally.
```
New:
```go
	return ids, order
}

// shippedProblems is loadProblems without the folders of pending demos, whose
// assets/ folders exist before their main.bas (P6 Part F, CR-F3).
func shippedProblems() []string {
	var out []string
	for _, p := range loadProblems() {
		if id, _, _ := strings.Cut(p, ":"); !pendingDemos[id] {
			out = append(out, p)
		}
	}
	return out
}

// demoAssets serves a demo's assets to the interpreter by their "assets/<name>"
// path (P6-15).
func demoAssets(assets []Asset) host.AssetLoader {
	return func(p string) ([]byte, bool) {
		for _, a := range assets {
			if a.Path == p {
				return a.Data, true
			}
		}
		return nil, false
	}
}

// runDetail explains a run that did not end normally.
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	if p := loadProblems(); len(p) > 0 {
```
New:
```go
	if p := shippedProblems(); len(p) > 0 {
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	for _, e := range entries {
		if e.IsDir() {
			dirs = append(dirs, e.Name())
		}
	}
```
New:
```go
	for _, e := range entries {
		if e.IsDir() && !pendingDemos[e.Name()] {
			dirs = append(dirs, e.Name())
		}
	}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
		for _, f := range files {
			if f.IsDir() || !(demoFiles[f.Name()] || modulePattern.MatchString(f.Name())) {
```
New:
```go
		for _, f := range files {
			if f.IsDir() && f.Name() == assetDir {
				continue
			}
			if f.IsDir() || !(demoFiles[f.Name()] || modulePattern.MatchString(f.Name())) {
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
		if _, ok := readOptional(t, id, "expect.out"); !ok {
			t.Errorf("%s/expect.out is missing", id)
		}
	}
}
```
New:
```go
		if _, ok := readOptional(t, id, "expect.out"); !ok {
			t.Errorf("%s/expect.out is missing", id)
		}
		// On disk, so a file the embed patterns would drop is caught too (P6-15).
		if _, err := loadAssets(os.DirFS("."), id); err != nil {
			t.Errorf("%s: %v", id, err)
		}
	}
}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
func TestExamplesAPI(t *testing.T) {
```
New:
```go
// TestLoadDemoAssets checks the assets/ folder of a demo (P6-15): sorted
// "assets/<name>" paths, and a skipped demo for another extension, an upper
// case or dot name, a subfolder, an empty file, a file over 512 KiB and more
// than 1 MiB in all.
func TestLoadDemoAssets(t *testing.T) {
	base := func(extra fstest.MapFS) fstest.MapFS {
		fsys := fstest.MapFS{
			"d/meta.json": {Data: []byte(`{"id":"d","order":1,"tags":["x"],"title":{"en":"T"},"description":{"en":"D"}}`)},
			"d/main.bas":  {Data: []byte("' d\n")},
		}
		for name, file := range extra {
			fsys[name] = file
		}
		return fsys
	}
	ds, problems := loadAll(base(fstest.MapFS{
		"d/assets/zap.wav":   {Data: []byte("RIFF")},
		"d/assets/model.glb": {Data: []byte("glTF")},
	}))
	if len(problems) != 0 || len(ds) != 1 {
		t.Fatalf("loadAll = %d demos, problems %v", len(ds), problems)
	}
	want := []Asset{{Path: "assets/model.glb", Data: []byte("glTF")}, {Path: "assets/zap.wav", Data: []byte("RIFF")}}
	if !reflect.DeepEqual(ds[0].assets, want) {
		t.Errorf("assets = %q, want %q", ds[0].assets, want)
	}
	half := make([]byte, maxAssetBytes)
	bad := map[string]fstest.MapFS{
		"other extension": {"d/assets/notes.txt": {Data: []byte("x")}},
		"upper case":      {"d/assets/Zap.WAV": {Data: []byte("x")}},
		"dot name":        {"d/assets/..wav": {Data: []byte("x")}},
		"folder":          {"d/assets/sub/zap.wav": {Data: []byte("x")}},
		"empty":           {"d/assets/zap.wav": {}},
		"over 512 KiB":    {"d/assets/zap.wav": {Data: make([]byte, maxAssetBytes+1)}},
		"over 1 MiB":      {"d/assets/a.wav": {Data: half}, "d/assets/b.wav": {Data: half}, "d/assets/c.wav": {Data: []byte("x")}},
	}
	for name, extra := range bad {
		if ds, problems := loadAll(base(extra)); len(ds) != 0 || len(problems) != 1 {
			t.Errorf("%s: loadAll = %d demos, problems %v; want the demo skipped", name, len(ds), problems)
		}
	}
}

func TestExamplesAPI(t *testing.T) {
```

Edit: `scripts/wasbas/test-desktop-projects.mjs`
Old:
```js
// Unit tests for the WasBas desktop project store (ui/js/desktop/apps/wasbas/wasbas-project.js, Part 0 §8.3, P2-13,
// P2-14) against an in-memory fake of the desktop file API (GET /api/desktop/files, GET and PUT /api/desktop/file).
```
New:
```js
// Unit tests for the WasBas desktop project store (ui/js/desktop/apps/wasbas/wasbas-project.js, Part 0 §8.3, P2-13,
// P2-14) against an in-memory fake of the desktop file API (GET /api/desktop/files, GET and PUT /api/desktop/file,
// POST /api/desktop/upload for the assets of a 3D demo, P6-15).
```

Edit: `scripts/wasbas/test-desktop-projects.mjs`
Old:
```js
  const sandbox = { window: {} };
```
New:
```js
  const sandbox = { window: {}, FormData, Blob, atob };
```

Edit: `scripts/wasbas/test-desktop-projects.mjs`
Old:
```js
    calls.push({ url, method, headers, body: options.body ? JSON.parse(options.body) : null });
```
New:
```js
    const call = { url, method, headers, body: typeof options.body === 'string' ? JSON.parse(options.body) : null };
    calls.push(call);
```

Edit: `scripts/wasbas/test-desktop-projects.mjs`
Old:
```js
    throw httpError(404, { error: `unexpected ${method} ${u.pathname}` });
```
New:
```js
    if (u.pathname === '/api/desktop/upload' && method === 'POST') {
      const file = options.body.get('file');
      const target = `${options.body.get('path')}/${file.name}`;
      if (headers['If-None-Match'] === '*' && files.has(target)) throw httpError(409, { error: 'file_conflict', code: 'file_conflict' });
      files.set(target, new Uint8Array(await file.arrayBuffer()));
      call.upload = target;
      return { status: 'ok', path: target, version: bump(target) };
    }
    throw httpError(404, { error: `unexpected ${method} ${u.pathname}` });
```

Edit: `scripts/wasbas/test-desktop-projects.mjs`
Old:
```js
check('a read-only store refuses every write with Error("readonly") and still opens', async () => {
```
New:
```js
check('copyExample uploads the checked assets first, create-only, then the files, wasbas.json last', async () => {
  const glb = Uint8Array.of(0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 255);
  const wav = Uint8Array.of(0x52, 0x49, 0x46, 0x46, 0);
  const b64 = (bytes) => Buffer.from(bytes).toString('base64');
  const files = [{ path: 'wasbas.json', text: MANIFEST_TEXT }, { path: 'src/main.bas', text: 'Print "O"\n' }];
  const detail = { id: 'orrery', files, assets: [{ path: 'assets/orrery.glb', data: b64(glb) }, { path: 'assets/tick.wav', data: b64(wav) }] };
  const ws = fakeDesktop();
  const store = IDE.createProjects({ api: ws.api, t });
  assert.deepEqual(plain(await store.copyExample(detail)), { root: 'WasBas/orrery' });
  const writes = ws.calls.filter((c) => c.method !== 'GET').map((c) => c.upload || c.body.path);
  assert.deepEqual(writes, ['WasBas/orrery/assets/orrery.glb', 'WasBas/orrery/assets/tick.wav', 'WasBas/orrery/src/main.bas', 'WasBas/orrery/wasbas.json']);
  assert.deepEqual([...ws.files.get('WasBas/orrery/assets/orrery.glb')], [...glb]);
  assert.deepEqual([...ws.files.get('WasBas/orrery/assets/tick.wav')], [...wav]);
  for (const c of ws.calls.filter((c) => c.upload)) assert.equal(c.headers['If-None-Match'], '*');
  const bad = [
    { path: 'assets/../x.glb', data: b64(glb) },
    { path: 'assets/x.exe', data: b64(glb) },
    { path: 'src/x.wav', data: b64(wav) },
    { path: 'assets/Tick.wav', data: b64(wav) },
    { path: 'assets/x.wav', data: 'not base64!' },
    { path: 'assets/x.wav', data: '' },
    { path: 'assets/x.wav', data: b64(new Uint8Array(512 * 1024 + 1)) },
  ];
  for (const asset of bad) {
    assert.equal((await rejection(store.copyExample({ id: 'evil', files, assets: [asset] }))).code, 'bad_path', asset.path);
  }
  const twice = [{ path: 'assets/x.wav', data: b64(wav) }, { path: 'assets/x.wav', data: b64(wav) }];
  assert.equal((await rejection(store.copyExample({ id: 'evil', files, assets: twice }))).code, 'bad_path');
  assert.equal([...ws.files.keys()].some((p) => p.startsWith('WasBas/evil')), false);
});

check('a read-only store refuses every write with Error("readonly") and still opens', async () => {
```

- [ ] **Step 3: Run them and watch them fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '(?i)(TestLoadDemoAssets|TestDemoMeta)' -count=1
node scripts/wasbas/test-desktop-projects.mjs
```
Expected:
- Go: `[build failed]` with `undefined: Asset`, `undefined: loadAssets`, `undefined: maxAssetBytes`, `undefined: assetDir`.
- Node: `FAIL copyExample uploads the checked assets first, …` (the write list lacks the uploads) and `wasbas desktop projects: 1 of 12 checks failed`.

- [ ] **Step 4: Load the assets in `examples.go`**

Edit: `internal/wasbas/examples/examples.go`
Old:
```go
// console and graphics programs that show what WasBas can do, one folder <id>/ each with
// main.bas, optional module files <name>.bas (Import, spec section 3.9) and
// meta.json. The test files next to them (expect.out, expect.screen,
// expect.json) are not embedded.
```
New:
```go
// console and graphics programs that show what WasBas can do, one folder <id>/ each with
// main.bas, optional module files <name>.bas (Import, spec section 3.9),
// meta.json and, for a 3D demo, an assets/ folder of .glb and .wav files
// (P6-15). The test files next to them (expect.out, expect.screen,
// expect.json) are not embedded.
```

Edit: `internal/wasbas/examples/examples.go`
Old:
```go
// Detail is one demo with its project files.
type Detail struct {
	Summary
	Files []project.File `json:"-"` // wasbas.json, src/main.bas, then src/<module>.bas sorted
}
```
New:
```go
// Detail is one demo with its project files and its assets.
type Detail struct {
	Summary
	Files  []project.File `json:"-"` // wasbas.json, src/main.bas, then src/<module>.bas sorted
	Assets []Asset        `json:"-"` // assets/<name> sorted; none without an assets/ folder
}

// Asset is one file of a demo's assets/ folder (P6-15). Path is
// "assets/<name>", the path a program loads it by; the detail route sends Data
// as base64.
type Asset struct {
	Path string `json:"path"`
	Data []byte `json:"data"`
}

// The asset limits of P6-15: the folder name, the size caps per file and per
// demo, and the number of files per demo. assetPattern is the file name: a
// lowercase name of up to 64 characters with the extension .glb or .wav. The
// IDE checks the same limits again before it writes (wasbas-project.js).
const (
	assetDir          = "assets"
	maxAssetBytes     = 512 << 10
	maxDemoAssetBytes = 1 << 20
	maxDemoAssets     = 32
)

var assetPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav)$`)
```

Edit: `internal/wasbas/examples/examples.go`
Old:
```go
	modules []project.File // module files with their src/ path, sorted by name
}
```
New:
```go
	modules []project.File // module files with their src/ path, sorted by name
	assets  []Asset        // the assets/ folder, sorted by name (P6-15)
}
```

Edit: `internal/wasbas/examples/examples.go`
Old:
```go
		files = append(files, d.modules...)
		return Detail{Summary: d.summary(lang), Files: files}, true
```
New:
```go
		files = append(files, d.modules...)
		var assets []Asset
		for _, a := range d.assets {
			assets = append(assets, Asset{Path: a.Path, Data: bytes.Clone(a.Data)})
		}
		return Detail{Summary: d.summary(lang), Files: files, Assets: assets}, true
```

Edit: `internal/wasbas/examples/examples.go`
Old:
```go
	sort.Slice(d.modules, func(i, j int) bool { return d.modules[i].Path < d.modules[j].Path })
	return d, nil
}
```
New:
```go
	sort.Slice(d.modules, func(i, j int) bool { return d.modules[i].Path < d.modules[j].Path })
	if d.assets, err = loadAssets(fsys, dir); err != nil {
		return demo{}, err
	}
	return d, nil
}

// loadAssets reads the assets/ folder of the demo in dir (P6-15). A missing
// folder gives none. Otherwise every entry must be a file named by
// assetPattern, non-empty and at most maxAssetBytes, and together at most
// maxDemoAssetBytes in at most maxDemoAssets files; anything else is an error,
// so the gallery never ships an asset the IDE would refuse.
func loadAssets(fsys fs.FS, dir string) ([]Asset, error) {
	entries, err := fs.ReadDir(fsys, path.Join(dir, assetDir))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if len(entries) > maxDemoAssets {
		return nil, fmt.Errorf("%s: %d files, the limit is %d", assetDir, len(entries), maxDemoAssets)
	}
	var out []Asset
	total := 0
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !assetPattern.MatchString(name) {
			return nil, fmt.Errorf("%s/%s: not a .glb or .wav file with a lowercase name", assetDir, name)
		}
		data, err := fs.ReadFile(fsys, path.Join(dir, assetDir, name))
		if err != nil {
			return nil, err
		}
		if len(data) == 0 || len(data) > maxAssetBytes {
			return nil, fmt.Errorf("%s/%s: %d bytes, want 1 to %d", assetDir, name, len(data), maxAssetBytes)
		}
		if total += len(data); total > maxDemoAssetBytes {
			return nil, fmt.Errorf("%s: more than %d bytes in all", assetDir, maxDemoAssetBytes)
		}
		out = append(out, Asset{Path: assetDir + "/" + name, Data: data})
	}
	return out, nil
}
```

- [ ] **Step 5: Send the assets in the detail route**

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
// wasbasExampleDetail is the answer of GET /api/wasbas/examples/<id>: the summary fields, then
// the project files (wasbas.json, src/main.bas).
type wasbasExampleDetail struct {
	examples.Summary
	Files []service.File `json:"files"`
}
```
New:
```go
// wasbasExampleDetail is the answer of GET /api/wasbas/examples/<id>: the summary fields, then
// the project files (wasbas.json, src/main.bas) and, for a 3D demo, its assets (path and base64
// data, P6-15; omitted when there are none).
type wasbasExampleDetail struct {
	examples.Summary
	Files  []service.File   `json:"files"`
	Assets []examples.Asset `json:"assets,omitempty"`
}
```

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
		writeWasBasJSON(w, http.StatusOK, wasbasExampleDetail{Summary: detail.Summary, Files: files})
```
New:
```go
		writeWasBasJSON(w, http.StatusOK, wasbasExampleDetail{Summary: detail.Summary, Files: files, Assets: detail.Assets})
```

- [ ] **Step 6: Check and upload the assets in `copyExample`**

Edit: `ui/js/desktop/apps/wasbas/wasbas-project.js`
Old:
```js
   (P2-14). All I/O goes through the desktop api(): GET /api/desktop/files (also recursive), GET and PUT
   /api/desktop/file. A save sends If-Match with the version that was read and a new file If-None-Match: *, so a change
```
New:
```js
   (P2-14). All I/O goes through the desktop api(): GET /api/desktop/files (also recursive), GET and PUT
   /api/desktop/file, and POST /api/desktop/upload for the assets of a 3D demo (P6-15, copyExample). A save sends
   If-Match with the version that was read and a new file If-None-Match: *, so a change
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-project.js`
Old:
```js
    const BAS_RE = /\.bas$/i;
```
New:
```js
    const BAS_RE = /\.bas$/i;
    // The assets of a 3D demo (P6-15): assets/<lowercase name>.glb or .wav, 1 byte to 512 KiB each, together at most
    // 1 MiB and 32 files. The server's examples package enforces the same limits.
    const ASSET_RE = /^assets\/[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav)$/;
    const BASE64_RE = /^[A-Za-z0-9+\/]*={0,2}$/;
    const MAX_ASSET_BYTES = 512 * 1024;
    const MAX_DEMO_ASSET_BYTES = 1024 * 1024;
    const MAX_DEMO_ASSETS = 32;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-project.js`
Old:
```js
    function codeError(code, vars) {
        const err = new Error(code);
        err.code = code;
        err.vars = vars || {};
        return err;
    }
```
New:
```js
    function codeError(code, vars) {
        const err = new Error(code);
        err.code = code;
        err.vars = vars || {};
        return err;
    }

    // exampleAssets checks and decodes detail.assets ([{path, data}], data in base64) before anything is written. A bad
    // or repeated path, bad base64 or a size over a cap rejects the whole copy with bad_path.
    function exampleAssets(detail) {
        const list = detail ? detail.assets : null;
        if (list == null) return [];
        if (!Array.isArray(list) || list.length > MAX_DEMO_ASSETS) throw codeError('bad_path', { path: 'assets' });
        const seen = new Set();
        let total = 0;
        return list.map(asset => {
            const rel = asset && typeof asset.path === 'string' ? asset.path : '';
            const data = asset && typeof asset.data === 'string' ? asset.data : '';
            const size = data.length / 4 * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
            total += size;
            if (!ASSET_RE.test(rel) || seen.has(rel) || data.length % 4 !== 0 || size < 1 || size > MAX_ASSET_BYTES
                || total > MAX_DEMO_ASSET_BYTES || !BASE64_RE.test(data)) throw codeError('bad_path', { path: rel || 'assets' });
            seen.add(rel);
            const raw = atob(data);
            const bytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
            return { name: rel.slice(rel.indexOf('/') + 1), bytes };
        });
    }
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-project.js`
Old:
```js
        async function copyExample(detail) {
```
New:
```js
        // uploadAsset writes one decoded asset create-only into dir (POST /api/desktop/upload) and returns the saved path.
        async function uploadAsset(dir, asset) {
            const form = new FormData();
            form.set('path', dir);
            form.set('file', new Blob([asset.bytes]), asset.name);
            const body = await api('/api/desktop/upload', { method: 'POST', headers: { 'If-None-Match': '*' }, body: form });
            return String((body && body.path) || '');
        }

        async function copyExample(detail) {
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-project.js`
Old:
```js
                if (!safeRel(rel) || hidden(rel)) throw codeError('bad_path', { path: file.path });
            }
            const used = new Set((await listDir(ROOT)).map(entry => String((entry && entry.name) || '').toLowerCase()));
```
New:
```js
                if (!safeRel(rel) || hidden(rel)) throw codeError('bad_path', { path: file.path });
            }
            const assets = exampleAssets(detail);
            const used = new Set((await listDir(ROOT)).map(entry => String((entry && entry.name) || '').toLowerCase()));
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-project.js`
Old:
```js
            const root = joinPath(ROOT, name);
            const isManifest = file => normalize(file.path) === MANIFEST;
```
New:
```js
            const root = joinPath(ROOT, name);
            // Assets first and wasbas.json last: a folder without wasbas.json is not listed, so an interrupted copy
            // leaves no half project.
            const assetDir = joinPath(root, 'assets');
            for (const asset of assets) {
                if (await uploadAsset(assetDir, asset) !== assetDir + '/' + asset.name) throw codeError('exists', { name });
            }
            const isManifest = file => normalize(file.path) === MANIFEST;
```

- [ ] **Step 7: Serve the assets to the Node demo runs**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
    const wantStop = frames > 0 ? 'frame_limit' : 'done';
```
New:
```js
    const wantStop = frames > 0 ? 'frame_limit' : 'done';
    // A 3D demo's assets/ folder is its headless asset store (P6-15, §10.1).
    const assetDir = path.join(dir, 'assets');
    const assets = existsSync(assetDir)
      ? Object.fromEntries(readdirSync(assetDir).sort().map((name) => [`assets/${name}`, new Uint8Array(readFileSync(path.join(assetDir, name)))]))
      : null;
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
        recordCommands: frames > 0,
        debugMap,
```
New:
```js
        recordCommands: frames > 0,
        debugMap,
        assets,
```

- [ ] **Step 8: Mark the assets binary**

Edit: `.gitattributes`
Old:
```
# The P6 mesh fixtures (scripts/wasbas/make-g3d-assets.mjs --fixtures) are binary.
internal/wasbas/testdata/g3d/*.glb binary
```
New:
```
# The P6 mesh fixtures (scripts/wasbas/make-g3d-assets.mjs --fixtures) are binary.
internal/wasbas/testdata/g3d/*.glb binary
# The assets of the P6 3D demos (make-g3d-assets.mjs --demos, P6-15) are binary; without these lines a .glb
# would fall to the text=auto guess of line 2.
internal/wasbas/examples/*/assets/*.glb binary
internal/wasbas/examples/*/assets/*.wav binary
```

- [ ] **Step 9: Run the checks and watch them pass**

```bash
gofmt -l internal/wasbas/examples/examples.go internal/wasbas/examples/examples_test.go internal/server/wasbas_handlers.go
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '(?i)(TestLoadDemoAssets|TestDemoMeta|TestExamplesAPI|TestLoadDemoModules)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/server -run '(?i)(TestWasBasExampleDetailCarriesTheProjectFiles)' -count=1
node scripts/wasbas/test-desktop-projects.mjs
node --check scripts/test-wasbas.mjs
git check-attr binary -- internal/wasbas/examples/orrery/assets/orrery.glb internal/wasbas/examples/neoncity/assets/hum.wav
```
Expected:
- `gofmt -l` prints nothing. If it names one of these three files, run `gofmt -w` on that file and run it again.
- Four `--- PASS` lines (TestDemoMeta, TestLoadDemoModules, TestLoadDemoAssets, TestExamplesAPI) and `ok`.
- Server: `ok`.
- Node: `wasbas desktop projects: 12 checks OK`.
- `node --check`: no output.
- check-attr: two lines ending in `binary: set`.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): demo assets in the gallery, the detail route and copyExample (P6 F1)" -- .gitattributes internal/wasbas/examples/examples.go internal/wasbas/examples/examples_test.go internal/server/wasbas_handlers.go ui/js/desktop/apps/wasbas/wasbas-project.js scripts/wasbas/test-desktop-projects.mjs scripts/test-wasbas.mjs
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names seven paths.

### Task F2: Demo asset generation

**Files:**
- Modify: `scripts/wasbas/make-g3d-assets.mjs`
- Modify: `internal/wasbas/examples/examples.go` (the embed line, CR-F1)
- Create (generated): the twelve files of F.3
- Test: the Generate checklist; `go test ./internal/wasbas/examples` (TestDemoMeta, TestExamplesAPI, TestLoadDemoAssets) as the embed compile check

**Minimal tests:**
- determinism (two runs, the same SHA-256);
- the caps (enforced by `writeAsset`, `writeDemos` and `loadAssets`);
- the GLB contract check inside the generator (node names, at least 5,000 triangles, at least 3 materials).

Sound and look are judged in the F6 review loop, not here.

**Breaks and fixes:** none. The `--fixtures` mode and its files do not change. The pending tolerance from F1 keeps TestDemoMeta green while the folders hold only `assets/`.

- [ ] **Step 1: Impact**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "MODES" --direction upstream --repo .
git grep -n -e "MODES" -e "demoFS" -- scripts/wasbas internal/wasbas/examples
```
Expected:
- `MODES` (C3, `make-g3d-assets.mjs`) is used only by `main` in the same file. UNKNOWN or no match is likely because the file is young.
- `demoFS` occurs only in `examples.go` (its declaration and `all()`).
- On HIGH or CRITICAL, stop and report.

- [ ] **Step 2: Add the `--demos` mode**

Edit: `scripts/wasbas/make-g3d-assets.mjs`
Old:
```js
// Run: node scripts/wasbas/make-g3d-assets.mjs --fixtures [--out <dir>]
```
New:
```js
// Run: node scripts/wasbas/make-g3d-assets.mjs --fixtures | --demos [--out <dir>]
```

Edit: `scripts/wasbas/make-g3d-assets.mjs`
Old:
```js
// F2 adds its demo mode below this line (P6 Part C contract).
```
New:
```js
// F2 adds its demo mode below this line (P6 Part C contract).
MODES.set('--demos', { dir: path.join(ROOT, 'internal', 'wasbas', 'examples'), write: writeDemos });

// ---- P6 Part F2: the assets of the 3D demos (P6 Part 0 §10.2, P6-15, P6-16; Part F contract F.3, F.4) ----
// Every sound is mono 16-bit at RATE and original synthesis. A loop is seamless (tones with whole periods, noise
// folded over its end); a one-shot fades out over its last 5 ms. Seeds are fixed, so each run writes the same bytes.

// DEMO_CAP is the cap of all assets of one demo (P6-15); CLIP is the length of the orrery clip "Orbit" in seconds.
const DEMO_CAP = 1024 * 1024;
const RATE = 22050;
const TAU = 2 * Math.PI;
const CLIP = 120;

// writeDemos builds the files of each demo, checks the demo cap, then writes <dir>/<demo>/assets/<name>.
function writeDemos(dir) {
  for (const [id, make] of [['cascade', cascadeAssets], ['orrery', orreryAssets], ['neoncity', neoncityAssets]]) {
    const files = make();
    const total = files.reduce((sum, [, bytes]) => sum + bytes.length, 0);
    if (total > DEMO_CAP) throw new Error(`${id}: ${total} bytes of assets is above the demo cap of ${DEMO_CAP}`);
    for (const [name, bytes] of files) writeAsset(path.join(dir, id, 'assets'), name, bytes);
  }
}

function cascadeAssets() {
  return [
    ['clack1.wav', wav(finish(clack(1850, 420, 1)), RATE)],
    ['clack2.wav', wav(finish(clack(2250, 520, 2)), RATE)],
    ['clack3.wav', wav(finish(clack(2700, 600, 3)), RATE)],
    ['knock.wav', wav(finish(knock()), RATE)],
    ['roll.wav', wav(roll(), RATE)],
  ];
}

function orreryAssets() {
  return [['orrery.glb', orreryGlb()], ['tick.wav', wav(tick(), RATE)], ['chime.wav', wav(finish(chime()), RATE)]];
}

function neoncityAssets() {
  return [['hum.wav', wav(hum(), RATE)], ['rain.wav', wav(rain(), RATE)], ['siren.wav', wav(siren(), RATE)], ['whoosh.wav', wav(whoosh(), RATE)]];
}

// rng is mulberry32: a seeded generator of numbers in [0, 1).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const white = (rnd) => () => rnd() * 2 - 1;

// lowpass and highpass are one-pole filters that work in place; hz is the cutoff.
function lowpass(x, hz) {
  const a = 1 - Math.exp((-TAU * hz) / RATE);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i] - y);
    x[i] = y;
  }
  return x;
}

function highpass(x, hz) {
  const a = 1 - Math.exp((-TAU * hz) / RATE);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i] - y);
    x[i] -= y;
  }
  return x;
}

// bandpass is a Chamberlin state-variable filter in place; hz(i) is the centre at sample i (below RATE / 6).
function bandpass(x, hz, damp) {
  let low = 0;
  let band = 0;
  for (let i = 0; i < x.length; i++) {
    const f = 2 * Math.sin((Math.PI * hz(i)) / RATE);
    low += f * band;
    band += f * (x[i] - low - damp * band);
    x[i] = band;
  }
  return x;
}

// finish scales x to the peak level; fade also ramps the last 5 ms to silence (not for loops).
function finish(x, level = 0.9, fade = true) {
  const n = fade ? Math.min(x.length, Math.round(0.005 * RATE)) : 0;
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < x.length; i++) x[i] *= level / peak;
  return x;
}

// seamless folds the part of x after seconds back over its start with an equal-power crossfade of fade seconds, so
// noise loops without a click.
function seamless(x, seconds, fade) {
  const n = Math.round(seconds * RATE);
  const f = Math.min(Math.round(fade * RATE), x.length - n);
  const out = x.slice(0, n);
  for (let i = 0; i < f; i++) {
    const g = (i / f) * (Math.PI / 2);
    out[i] = x[i] * Math.sin(g) + x[n + i] * Math.cos(g);
  }
  return out;
}

// clack is a domino striking the next: a click, four plastic modes from f0 and the knock of the body at body Hz.
function clack(f0, body, seed) {
  const rnd = rng(seed);
  return synth(0.12, RATE, (t) => {
    let s = 0.9 * Math.sin(TAU * body * t) * Math.exp(-t * 70) + (rnd() * 2 - 1) * Math.exp(-t * 900);
    [1, 1.58, 2.31, 3.37].forEach((r, k) => {
      s += (Math.sin(TAU * f0 * r * t) * Math.exp(-t * (60 + 35 * k))) / (k + 1);
    });
    return s;
  });
}

// knock is a glass marble striking stone: a bright tink over a short low knock.
function knock() {
  const rnd = rng(4);
  return synth(0.3, RATE, (t) =>
    Math.sin(TAU * 2400 * t) * Math.exp(-t * 22) + 0.5 * Math.sin(TAU * 6624 * t) * Math.exp(-t * 40) +
    0.8 * Math.sin(TAU * 260 * t) * Math.exp(-t * 60) + 0.6 * (rnd() * 2 - 1) * Math.exp(-t * 1200));
}

// roll is a marble rolling over tiles, a 2 s loop: a deep rumble with a faint joint click every 0.25 s.
function roll() {
  const rnd = rng(7);
  const x = seamless(lowpass(lowpass(synth(2.1, RATE, white(rnd)), 380), 380), 2, 0.1);
  for (let i = 0; i < x.length; i++) {
    const t = (i / RATE) % 0.25;
    x[i] = x[i] * (0.8 + 0.2 * Math.sin((TAU * 3 * i) / RATE)) + 0.025 * Math.sin(TAU * 1700 * t) * Math.exp(-t * 300);
  }
  return finish(x, 0.7, false);
}

// tick is the clockwork of the orrery, a 1 s loop: a tick at 0 s, a lower tock at 0.5 s and a soft whirr under both.
function tick() {
  const rnd = rng(11);
  const x = seamless(lowpass(synth(1.05, RATE, white(rnd)), 900), 1, 0.05);
  for (let i = 0; i < x.length; i++) {
    const s = i / RATE;
    const t = s % 0.5;
    const [a, b] = s < 0.5 ? [3100, 4300] : [2500, 3600];
    const click = Math.exp(-t * 130) * (Math.sin(TAU * a * t) + 0.6 * Math.sin(TAU * b * t)) + 0.4 * (rnd() * 2 - 1) * Math.exp(-t * 600);
    x[i] = 0.25 * x[i] * (1 + 0.5 * Math.sin(TAU * 4 * s)) + 0.03 * Math.sin(TAU * 120 * s) + click;
  }
  return finish(x, 0.8, false);
}

// chime is a struck brass bell bar, 3 s: partials 1, 3.93 and 9.61 of G5 (784 Hz), a detuned twin and a soft fifth.
function chime() {
  const partials = [[784, 1, 1.6], [787.1, 0.5, 1.9], [3081, 0.35, 4], [7534, 0.12, 9], [1176, 0.25, 2.2]];
  return synth(3, RATE, (t) => Math.min(1, t / 0.003) * partials.reduce((s, [f, a, d]) => s + a * Math.sin(TAU * f * t) * Math.exp(-t * d), 0));
}

// hum is the city at night, a 4 s loop: a deep rumble, mains hum and a drone whose two top tones beat every 2 s.
function hum() {
  const rnd = rng(21);
  const x = seamless(lowpass(lowpass(synth(4.3, RATE, white(rnd)), 140), 140), 4, 0.3);
  const tones = [[50, 0.1], [100, 0.05], [150, 0.03], [110, 0.06], [165, 0.035], [220, 0.03], [220.5, 0.03]];
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    x[i] *= 6;
    for (const [f, a] of tones) x[i] += a * Math.sin(TAU * f * t);
  }
  return finish(x, 0.7, false);
}

// rain is steady rain on streets and roofs, a 4 s loop: a band of hiss and about 60 small drops a second.
function rain() {
  const rnd = rng(31);
  const x = highpass(lowpass(synth(4.3, RATE, white(rnd)), 6000), 1200);
  for (let k = 0; k < 260; k++) {
    const start = Math.floor(rnd() * (x.length - 2000));
    const f = 1400 + 2600 * rnd();
    const a = 0.15 + 0.35 * rnd();
    for (let i = 0; i < 2000; i++) x[start + i] += a * Math.sin((TAU * f * i) / RATE) * Math.exp(-i / 90);
  }
  return finish(seamless(x, 4, 0.3), 0.6, false);
}

// siren is a far-away siren, 4 s: a wail from 650 to 1350 Hz and back, twice, dulled by distance, with three echoes.
function siren() {
  let phase = 0;
  const x = lowpass(lowpass(synth(4, RATE, (t) => {
    phase += (TAU * (1000 - 350 * Math.cos(Math.PI * t))) / RATE;
    return Math.min(1, t / 0.6) * Math.min(1, (4 - t) / 0.9) * (Math.sin(phase) + 0.3 * Math.sin(3 * phase));
  }), 1800), 2400);
  const out = x.slice();
  for (const [delay, gain] of [[0.11, 0.5], [0.23, 0.35], [0.37, 0.25]]) {
    const d = Math.round(delay * RATE);
    for (let i = d; i < out.length; i++) out[i] += gain * x[i - d];
  }
  return finish(out);
}

// whoosh is a flying car passing, 1.4 s: air through a band sweeping 400, 2500 and 600 Hz and a falling engine tone.
function whoosh() {
  const rnd = rng(41);
  const peak = 0.55;
  const centre = (i) => {
    const t = i / RATE;
    return t < peak ? 400 + 2100 * (t / peak) ** 2 : 600 + 1900 * Math.exp(-(t - peak) * 5);
  };
  const x = bandpass(synth(1.4, RATE, white(rnd)), centre, 0.5);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    phase += (TAU * (t < peak ? 180 : 120 + 60 * Math.exp(-(t - peak) * 8))) / RATE;
    const env = t < peak ? Math.sin((Math.PI / 2) * (t / peak)) ** 2 : Math.exp(-(t - peak) * 4.5);
    x[i] = env * (x[i] + 0.3 * Math.sin(phase));
  }
  return finish(x);
}

// noise2 is tileable 2D value noise over a period x period grid, smoothly interpolated, values 0..1.
function noise2(period, rnd) {
  const grid = Float32Array.from({ length: period * period }, rnd);
  const at = (i, j) => grid[(((j % period) + period) % period) * period + (((i % period) + period) % period)];
  const s = (f) => f * f * (3 - 2 * f);
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = s(x - i);
    const fy = s(y - j);
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

// fbm2 sums octaves of noise2; octave k has period period * 2^k, so the sum tiles over period.
function fbm2(period, octaves, rnd) {
  const layers = Array.from({ length: octaves }, (_, k) => noise2(period << k, rnd));
  return (x, y) => {
    let sum = 0;
    let weight = 0.5;
    let total = 0;
    layers.forEach((n, k) => {
      sum += weight * n(x * (1 << k), y * (1 << k));
      total += weight;
      weight /= 2;
    });
    return sum / total;
  };
}

// paint fills an RGB image of size x size from colour(x, y) -> [r, g, b] (sRGB 0..255) and encodes it as PNG.
function paint(size, colour) {
  const px = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = colour(x, y);
      for (let k = 0; k < 3; k++) px[3 * (y * size + x) + k] = Math.max(0, Math.min(255, Math.round(c[k])));
    }
  }
  return png(size, size, px, 3);
}

// brassTexture is brushed brass that tiles: fine streaks along u over soft darker patches.
function brassTexture() {
  const rnd = rng(51);
  const rows = Float32Array.from({ length: 256 }, rnd);
  const patch = fbm2(4, 4, rnd);
  return paint(256, (x, y) => {
    const streak = 0.5 * rows[y] + 0.25 * rows[(y + 1) & 255] + 0.25 * rows[(y + 255) & 255];
    const shade = 0.8 + 0.14 * streak + 0.1 * patch(x / 64, y / 64);
    return [226 * shade, 184 * shade, 104 * shade];
  });
}

// woodTexture is dark walnut that tiles: growth rings across u, bent by noise, with fine fibres along v.
function woodTexture() {
  const rnd = rng(61);
  const warp = fbm2(4, 3, rnd);
  const fibre = noise2(16, rnd);
  return paint(256, (x, y) => {
    const ring = ((x / 256) * 14 + 1.6 * warp(x / 64, y / 64)) % 1;
    const late = Math.abs(ring * 2 - 1) ** 4;
    const f = 0.92 + 0.08 * fibre(x / 2, y / 16);
    return [(96 + 52 * (1 - late)) * f, (56 + 34 * (1 - late)) * f, (32 + 20 * (1 - late)) * f];
  });
}

// dialTexture is the star dial, UV 0..1 across the disc: night-blue enamel with stars, a gold zodiac band of 72 ticks
// (longer every 30 degrees), 12 diamonds and three gold rings.
function dialTexture() {
  const rnd = rng(71);
  const stars = new Float32Array(256 * 256);
  for (let k = 0; k < 170; k++) {
    const r = 0.12 + 0.64 * Math.sqrt(rnd());
    const a = TAU * rnd();
    const cx = 128 + 128 * r * Math.cos(a);
    const cy = 128 + 128 * r * Math.sin(a);
    const b = 0.35 + 0.65 * rnd() ** 3;
    for (let y = Math.floor(cy) - 3; y <= Math.floor(cy) + 3; y++) {
      for (let x = Math.floor(cx) - 3; x <= Math.floor(cx) + 3; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const flare = b > 0.75 ? 0.6 * Math.exp(-4 * Math.min(dx * dx, dy * dy) - Math.hypot(dx, dy)) : 0;
        stars[y * 256 + x] += b * (Math.exp(-(dx * dx + dy * dy) / 0.7) + flare);
      }
    }
  }
  const cover = (d) => Math.max(0, Math.min(1, d + 0.5));
  const gold = [232, 186, 96];
  return paint(256, (x, y) => {
    const dx = x + 0.5 - 128;
    const dy = y + 0.5 - 128;
    const r = Math.hypot(dx, dy) / 128;
    const turn = (Math.atan2(dy, dx) / TAU + 1) % 1;
    const band = (r0, r1) => cover(Math.min(r - r0, r1 - r) * 128);
    const tick = (n) => (Math.abs(((turn * n + 0.5) % 1) - 0.5) / n) * TAU * r * 128;
    const gap = (n) => (Math.abs(((turn * n) % 1) - 0.5) / n) * TAU * r * 128;
    let g = Math.max(band(0.955, 0.985), band(0.8, 0.808), band(0.862, 0.866));
    g = Math.max(g, band(0.9, 0.95) * cover(0.6 - tick(72)), band(0.866, 0.95) * cover(1.1 - tick(12)));
    g = Math.max(g, cover(3 * (1 - Math.abs(r - 0.833) * 42 - gap(12) / 4.5)));
    const s = Math.min(1, stars[y * 256 + x]);
    const base = [12 + 14 * (1 - r), 20 + 18 * (1 - r), 48 + 34 * (1 - r)];
    return base.map((v, k) => v + (gold[k] - v) * g + (255 - v) * s * (k === 2 ? 1 : 0.88));
  });
}

// geo packs vertex lists into the typed arrays GlbBuilder.primitive takes.
function geo(positions, normals, uvs, indices) {
  const Index = positions.length / 3 > 65535 ? Uint32Array : Uint16Array;
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Index.from(indices) };
}

// lathe turns profile points [r, y] or [r, y, nr, ny] around the Y axis in seg segments (x = r cos a, z = -r sin a).
// The profile runs with the solid on its left (outward along the bottom, up the outside, inward along the top), so
// faces point out. u runs around, v along the profile. A point given twice makes a hard edge; nr, ny set the normal.
function lathe(profile, seg) {
  const same = (p, q) => p[0] === q[0] && p[1] === q[1];
  const lengths = [0];
  for (let k = 1; k < profile.length; k++) lengths.push(lengths[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
  const total = lengths[lengths.length - 1] || 1;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  profile.forEach((p, k) => {
    let nr = p[2];
    let ny = p[3];
    if (nr === undefined) {
      const a = k > 0 && !same(profile[k - 1], p) ? profile[k - 1] : p;
      const b = k < profile.length - 1 && !same(p, profile[k + 1]) ? profile[k + 1] : p;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      nr = (b[1] - a[1]) / len;
      ny = -(b[0] - a[0]) / len;
    }
    for (let j = 0; j <= seg; j++) {
      const th = (TAU * j) / seg;
      positions.push(p[0] * Math.cos(th), p[1], -p[0] * Math.sin(th));
      normals.push(nr * Math.cos(th), ny, -nr * Math.sin(th));
      uvs.push(j / seg, lengths[k] / total);
    }
  });
  for (let k = 0; k < profile.length - 1; k++) {
    if (same(profile[k], profile[k + 1])) continue;
    for (let j = 0; j < seg; j++) {
      const a = k * (seg + 1) + j;
      const d = a + seg + 1;
      if (profile[k][0] > 0) indices.push(a, a + 1, d + 1);
      if (profile[k + 1][0] > 0) indices.push(a, d + 1, d);
    }
  }
  return geo(positions, normals, uvs, indices);
}

// sphere is a unit sphere of seg segments and rings latitude rows with exact normals.
function sphere(seg, rings) {
  const profile = [];
  for (let k = 0; k <= rings; k++) {
    const phi = Math.PI * (k / rings - 0.5);
    const r = k === 0 || k === rings ? 0 : Math.cos(phi);
    profile.push([r, Math.sin(phi), r, Math.sin(phi)]);
  }
  return lathe(profile, seg);
}

// cylinder is the unit cylinder: radius 1 from y 0 to 1 with both caps.
function cylinder(seg) {
  return lathe([[0, 0, 0, -1], [1, 0, 0, -1], [1, 0, 1, 0], [1, 1, 1, 0], [1, 1, 0, 1], [0, 1, 0, 1]], seg);
}

// disc is a flat disc of radius r facing +Y with planar UVs across it.
function disc(r, seg) {
  const positions = [0, 0, 0];
  const normals = [0, 1, 0];
  const uvs = [0.5, 0.5];
  const indices = [];
  for (let j = 0; j <= seg; j++) {
    const th = (TAU * j) / seg;
    positions.push(r * Math.cos(th), 0, -r * Math.sin(th));
    normals.push(0, 1, 0);
    uvs.push(0.5 + 0.5 * Math.cos(th), 0.5 - 0.5 * Math.sin(th));
    if (j < seg) indices.push(0, j + 1, j + 2);
  }
  return geo(positions, normals, uvs, indices);
}

// gear is a spur gear of n trapezoid teeth around pitch radius r, from y 0 to h, depth the tooth height: flat top and
// bottom with planar UVs, side walls with flat normals. Tooth centres sit at (k + 0.3) / n turns, gaps at (k + 0.8) / n.
function gear(n, r, h, depth) {
  const outline = [];
  for (let k = 0; k < n; k++) {
    for (const [f, rr] of [[0, r - depth / 2], [0.15, r + depth / 2], [0.45, r + depth / 2], [0.6, r - depth / 2]]) {
      const th = (TAU * (k + f)) / n;
      outline.push([rr * Math.cos(th), -rr * Math.sin(th)]);
    }
  }
  const m = outline.length;
  const outer = 2 * (r + depth / 2);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (const [y, ny] of [[h, 1], [0, -1]]) {
    const c = positions.length / 3;
    positions.push(0, y, 0);
    normals.push(0, ny, 0);
    uvs.push(0.5, 0.5);
    outline.forEach(([x, z], i) => {
      positions.push(x, y, z);
      normals.push(0, ny, 0);
      uvs.push(0.5 + x / outer, 0.5 + z / outer);
      const next = c + 1 + ((i + 1) % m);
      if (ny > 0) indices.push(c, c + 1 + i, next);
      else indices.push(c, next, c + 1 + i);
    });
  }
  outline.forEach(([x0, z0], i) => {
    const [x1, z1] = outline[(i + 1) % m];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const v = positions.length / 3;
    for (const [x, y, z, u] of [[x0, 0, z0, i / m], [x1, 0, z1, (i + 1) / m], [x1, h, z1, (i + 1) / m], [x0, h, z0, i / m]]) {
      positions.push(x, y, z);
      normals.push(-(z1 - z0) / len, 0, (x1 - x0) / len);
      uvs.push(u * 8, y / h);
    }
    indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
  });
  return geo(positions, normals, uvs, indices);
}

// spin is a rotation channel about Y for node: turns whole turns over CLIP seconds (negative turns run clockwise seen
// from above) from start degrees, four keys per turn, so the clip loops without a jump.
function spin(node, turns, start = 0) {
  const keys = 4 * Math.abs(turns);
  const times = new Float32Array(keys + 1);
  const values = new Float32Array(4 * (keys + 1));
  for (let k = 0; k <= keys; k++) {
    const half = ((start * Math.PI) / 180 + (Math.sign(turns) * k * Math.PI) / 2) / 2;
    times[k] = (CLIP * k) / keys;
    values.set([0, Math.sin(half), 0, Math.cos(half)], 4 * k);
  }
  return { node, path: 'rotation', times, values };
}

// PLANETS: name, orbit radius, ball radius, turns per clip, arm height (the top of its sleeve), sleeve radius and
// self-spin turns per clip. Metres; the balls ride at PLANE.
const PLANETS = [
  ['Mercury', 0.11, 0.016, 40, 0.36, 0.012, 0],
  ['Venus', 0.17, 0.024, 16, 0.33, 0.017, 0],
  ['Earth', 0.27, 0.028, 10, 0.3, 0.022, 30],
  ['Mars', 0.375, 0.022, 5, 0.27, 0.028, 30],
  ['Jupiter', 0.46, 0.05, 2, 0.24, 0.034, 48],
  ['Saturn', 0.61, 0.042, 1, 0.21, 0.04, 40],
];
const PLANE = 0.44;

// orreryGlb is the brass orrery of the orrery demo (Part F contract F.4): a walnut base, a star dial, six planets and
// a moon on arms, meshing gears, and clip 0 "Orbit". It checks the contract before it returns the bytes.
function orreryGlb() {
  const b = new GlbBuilder();
  const rnd = rng(81);
  const node = (def, parent) => {
    const index = b.node(def, parent === undefined);
    if (parent !== undefined) (b.json.nodes[parent].children ||= []).push(index);
    return index;
  };
  const at = (name, mesh, translation, scale, parent, extra) => node({ name, mesh, translation, scale, ...extra }, parent);
  const mesh = (name, prim) => b.mesh(name, [prim]);
  const yq = (deg) => [0, Math.sin((deg * Math.PI) / 360), 0, Math.cos((deg * Math.PI) / 360)];
  const zq = (deg) => [0, 0, Math.sin((deg * Math.PI) / 360), Math.cos((deg * Math.PI) / 360)];
  const sampler = b.sampler({ magFilter: GL.LINEAR, minFilter: GL.LINEAR_MIPMAP_LINEAR, wrapS: GL.REPEAT, wrapT: GL.REPEAT });
  const texture = (bytes) => ({ index: b.texture(b.image(bytes), sampler) });
  const plain = (name, rgb, metal, rough, extra) => b.material({ name, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor: metal, roughnessFactor: rough }, ...extra });
  const brass = b.material({ name: 'Brass', pbrMetallicRoughness: { baseColorTexture: texture(brassTexture()), metallicFactor: 1, roughnessFactor: 0.34 } });
  const wood = b.material({ name: 'Wood', pbrMetallicRoughness: { baseColorTexture: texture(woodTexture()), metallicFactor: 0, roughnessFactor: 0.5 } });
  const dialMap = texture(dialTexture());
  const dial = b.material({ name: 'Dial', pbrMetallicRoughness: { baseColorTexture: dialMap, metallicFactor: 0.2, roughnessFactor: 0.4 }, emissiveTexture: dialMap, emissiveFactor: [0.35, 0.35, 0.35] });
  const steel = plain('Steel', [0.62, 0.64, 0.66], 1, 0.28);
  const sunMat = plain('Sun', [1, 0.8, 0.4], 0, 0.6, { emissiveFactor: [1, 0.62, 0.18] });
  const painted = plain('Painted', [1, 1, 1], 0, 0.55);
  const solid = { Mercury: plain('Mercury', [0.32, 0.3, 0.28], 0, 0.8), Venus: plain('Venus', [0.85, 0.68, 0.4], 0, 0.6), Mars: plain('Mars', [0.55, 0.16, 0.06], 0, 0.8), Moon: plain('Moon', [0.55, 0.55, 0.52], 0, 0.9) };

  // One sphere geometry for every ball; a copy of its primitive changes the material or adds linear COLOR_0.
  const sph = sphere(40, 20);
  const ball = b.primitive(sph, painted);
  const tinted = (fn) => {
    const colour = new Float32Array(sph.positions.length);
    for (let i = 0; i < colour.length; i += 3) colour.set(fn(sph.positions[i], sph.positions[i + 1], sph.positions[i + 2]), i);
    return { ...ball, attributes: { ...ball.attributes, COLOR_0: b.accessor(colour, 'VEC3', GL.ARRAY_BUFFER, false) } };
  };
  const land = fbm2(8, 4, rnd);
  const lon = (x, z) => (Math.atan2(-z, x) / TAU + 1) % 1;
  const balls = {
    Earth: tinted((x, y, z) => {
      if (Math.abs(y) > 0.86) return [0.85, 0.88, 0.92];
      const n = land(lon(x, z) * 8, (y + 1) * 4);
      return n > 0.53 ? [0.06 + 0.5 * (n - 0.53), 0.16, 0.04] : [0.02, 0.07, 0.2 + 0.15 * n];
    }),
    Jupiter: tinted((x, y, z) => {
      const band = 0.5 + 0.5 * Math.sin(y * 13 + 2.2 * (land(lon(x, z) * 8, y * 2 + 9) - 0.5));
      const spot = Math.max(0, 1 - Math.hypot((lon(x, z) - 0.3) * 9, (y + 0.36) * 14));
      return [0.62 + 0.25 * band, 0.42 + 0.2 * band, 0.24 + 0.18 * band].map((c, k) => c + ([0.55, 0.12, 0.05][k] - c) * spot);
    }),
    Saturn: tinted((x, y) => [0.7, 0.58, 0.34].map((c) => c * (0.9 + 0.12 * Math.sin(y * 9)))),
    Mercury: { ...ball, material: solid.Mercury },
    Venus: { ...ball, material: solid.Venus },
    Mars: { ...ball, material: solid.Mars },
  };
  const ringGeo = lathe([0.092, 0.088, 0.084, 0.08, 0.0765, 0.0755, 0.0725, 0.0715, 0.068, 0.064, 0.06, 0.056, 0.052].map((r) => [r, 0, 0, 1]), 64);
  const ringColour = new Float32Array(ringGeo.positions.length);
  for (let i = 0; i < ringColour.length; i += 3) {
    const r = Math.hypot(ringGeo.positions[i], ringGeo.positions[i + 2]);
    const c = r > 0.072 && r < 0.076 ? 0.06 : 0.62 + 0.25 * Math.sin(r * 700);
    ringColour.set([c, 0.86 * c, 0.64 * c], i);
  }
  const ringPrim = b.primitive(ringGeo, plain('Rings', [1, 1, 1], 0, 0.7, { doubleSided: true }));
  ringPrim.attributes.COLOR_0 = b.accessor(ringColour, 'VEC3', GL.ARRAY_BUFFER, false);
  const tube = b.primitive(cylinder(32), brass);
  const tubeMesh = mesh('Tube', tube);
  const steelMesh = mesh('SteelTube', { ...tube, material: steel });
  const barMesh = mesh('Bar', b.primitive(box(1, 1, 1), brass));

  const base = [[0, 0], [0.6, 0], [0.6, 0], [0.62, 0.015], [0.62, 0.015], [0.62, 0.085], [0.62, 0.085], [0.59, 0.1], [0.59, 0.1], [0, 0.1]];
  at('Base', mesh('Base', b.primitive(lathe(base, 64), wood)));
  const plate = [[0.56, 0.1], [0.56, 0.112], [0.56, 0.112], [0.545, 0.118], [0.545, 0.118], [0.5, 0.118], [0.5, 0.118], [0.5, 0.116]];
  at('Plate', mesh('Plate', b.primitive(lathe(plate, 64), brass)));
  at('Dial', mesh('Dial', b.primitive(disc(0.5, 96), dial)), [0, 0.116, 0]);
  at('SunPost', steelMesh, [0, 0.116, 0], [0.007, 0.264, 0.007]);
  const sun = node({ name: 'Sun', translation: [0, PLANE, 0] });
  at('SunBall', mesh('SunBall', { ...ball, material: sunMat }), undefined, [0.065, 0.065, 0.065], sun);

  const channels = [];
  for (const [name, orbit, radius, turns, top, sleeve, selfTurns] of PLANETS) {
    at('Sleeve' + name, tubeMesh, [0, 0.116, 0], [sleeve, top - 0.116, sleeve]);
    const pivot = node({ name });
    channels.push(spin(pivot, turns));
    at('Collar' + name, tubeMesh, [0, top - 0.012, 0], [sleeve + 0.006, 0.016, sleeve + 0.006], pivot);
    at('Arm' + name, barMesh, [(orbit + sleeve) / 2, top - 0.004, 0], [orbit - sleeve, 0.007, 0.009], pivot);
    at('Post' + name, tubeMesh, [orbit, top - 0.004, 0], [0.0035, PLANE - top + 0.004, 0.0035], pivot);
    const tilt = { Earth: 23.4, Saturn: 26.7 }[name];
    const holder = tilt ? node({ name: name + 'Tilt', translation: [orbit, PLANE, 0], rotation: zq(tilt) }, pivot) : pivot;
    const ballNode = at(name + 'Ball', mesh(name + 'Ball', balls[name]), tilt ? undefined : [orbit, PLANE, 0], [radius, radius, radius], holder);
    if (selfTurns) channels.push(spin(ballNode, selfTurns));
    if (name === 'Saturn') at('SaturnRings', mesh('SaturnRings', ringPrim), undefined, undefined, holder);
    if (name === 'Earth') {
      const moonArm = node({ name: 'MoonArm', translation: [orbit, PLANE, 0] }, pivot);
      channels.push(spin(moonArm, 60));
      at('MoonRod', barMesh, [0.03, 0, 0], [0.06, 0.003, 0.003], moonArm);
      const moon = node({ name: 'Moon', translation: [0.06, 0, 0] }, moonArm);
      at('MoonBall', mesh('MoonBall', { ...ball, material: solid.Moon }), undefined, [0.01, 0.01, 0.01], moon);
    }
  }

  // GearMain (48 teeth, Earth's sleeve) drives four 16-tooth pinions at radius 0.2: a main tooth faces each pinion
  // (start 5.25 degrees) and a pinion gap faces the main gear (start 4.5 degrees), so they mesh at every key.
  const gearNode = (name, meshIndex, translation, start) => at(name, meshIndex, translation, undefined, undefined, { rotation: yq(start) });
  channels.push(spin(gearNode('GearMain', mesh('GearMain', b.primitive(gear(48, 0.15, 0.012, 0.014), brass)), [0, 0.122, 0], 5.25), 10, 5.25));
  const pinion = mesh('Pinion', b.primitive(gear(16, 0.05, 0.012, 0.014), brass));
  [45, 135, 225, 315].forEach((deg, k) => {
    const x = 0.2 * Math.cos((deg * Math.PI) / 180);
    const z = -0.2 * Math.sin((deg * Math.PI) / 180);
    channels.push(spin(gearNode('Pinion' + (k + 1), pinion, [x, 0.122, z], 4.5), -30, 4.5));
    at('Axle' + (k + 1), steelMesh, [x, 0.116, z], [0.006, 0.026, 0.006]);
  });
  channels.push(spin(gearNode('GearTop', mesh('GearTop', b.primitive(gear(32, 0.064, 0.01, 0.009), brass)), [0, 0.14, 0], 0), 16));
  b.animation('Orbit', channels);

  const names = b.json.nodes.map((n) => n.name);
  const tris = b.json.nodes.reduce((sum, n) => sum + (n.mesh === undefined ? 0 : b.json.accessors[b.json.meshes[n.mesh].primitives[0].indices].count / 3), 0);
  const need = ['Sun', 'SunBall', 'Mercury', 'Venus', 'Earth', 'Moon', 'Mars', 'Jupiter', 'Saturn', 'SaturnRings', 'GearMain', 'Dial'];
  if (new Set(names).size !== names.length || !names.every((n) => /^[A-Za-z0-9_]+$/.test(n)) || !need.every((n) => names.includes(n)) || tris < 5000 || b.json.materials.length < 3) {
    throw new Error('orrery.glb breaks the Part F contract (unique node names, 5000 triangles, 3 materials)');
  }
  console.log(`make-g3d-assets: orrery.glb has ${names.length} nodes, ${tris} triangles, ${b.json.materials.length} materials, ${channels.length} channels`);
  return b.toGLB();
}
```

- [ ] **Step 3: Syntax check**

```bash
node --check scripts/wasbas/make-g3d-assets.mjs
```
Expected: no output.

- [ ] **Step 4: Generate the demo assets twice into scratch folders (determinism)**

```bash
rm -rf C:/disposable/wasbas/p6/f2-a C:/disposable/wasbas/p6/f2-b
node scripts/wasbas/make-g3d-assets.mjs --demos --out C:/disposable/wasbas/p6/f2-a
node scripts/wasbas/make-g3d-assets.mjs --demos --out C:/disposable/wasbas/p6/f2-b
(cd C:/disposable/wasbas/p6/f2-a && sha256sum */assets/*) > C:/disposable/wasbas/p6/f2-a.sha
(cd C:/disposable/wasbas/p6/f2-b && sha256sum */assets/*) > C:/disposable/wasbas/p6/f2-b.sha
diff C:/disposable/wasbas/p6/f2-a.sha C:/disposable/wasbas/p6/f2-b.sha && echo SAME
```
Expected:
- Each run prints twelve `make-g3d-assets: … bytes sha256 …` lines.
- The orrery line reads `orrery.glb has 59 nodes, 20148 triangles, 11 materials, 17 channels`. These are the plan's counts; a different count is a report item, not a stop, because the contract check already passed.
- Then `SAME`.
- If `writeAsset` throws for `orrery.glb` (above 524,288 bytes), change `sphere(40, 20)` to `sphere(32, 16)` in `orreryGlb`, rerun this step and report the change. Any other throw: stop and report.

- [ ] **Step 5: Generate the demo assets into the repository**

```bash
node scripts/wasbas/make-g3d-assets.mjs --demos
(cd internal/wasbas/examples && sha256sum */assets/*) | diff - C:/disposable/wasbas/p6/f2-a.sha && echo SAME
git status --porcelain -- internal/wasbas scripts/wasbas
git check-attr binary -- internal/wasbas/examples/orrery/assets/orrery.glb internal/wasbas/examples/cascade/assets/roll.wav
```
Expected:
- Twelve lines with paths `internal/wasbas/examples/{cascade,orrery,neoncity}/assets/…`, then `SAME`.
- Porcelain lists only ` M scripts/wasbas/make-g3d-assets.mjs`, `?? internal/wasbas/examples/cascade/`, `?? internal/wasbas/examples/neoncity/` and `?? internal/wasbas/examples/orrery/`.
- check-attr prints `binary: set` twice.

Review checklist (report each item):
1. WAV sizes are exactly:
   - clack1, clack2, clack3: 5,336;
   - knock: 13,274;
   - roll: 88,244;
   - tick: 44,144;
   - chime: 132,344;
   - hum, rain, siren: 176,444;
   - whoosh: 61,784.
2. `orrery.glb` is between 300,000 and 524,288 bytes. The orrery total is below 1,048,576 (`writeDemos` enforces it).
3. Deterministic: `SAME` twice.
4. No foreign path changed: the porcelain list above, nothing under `internal/wasbas/testdata`.

- [ ] **Step 6: Embed the assets**

Edit: `internal/wasbas/examples/examples.go`
Old:
```go
//go:embed */*.bas */meta.json
```
New:
```go
// The assets/ patterns embed the .glb and .wav files of the 3D demos (P6-15);
// loadAssets checks them.
//
//go:embed */*.bas */meta.json */assets/*.glb */assets/*.wav
```

- [ ] **Step 7: Run the checks**

```bash
gofmt -l internal/wasbas/examples/examples.go
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '(?i)(TestDemoMeta|TestExamplesAPI|TestLoadDemoAssets)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```
Expected:
- `gofmt -l` prints nothing.
- Three `--- PASS` lines and `ok`. The package compiles with the new patterns, and the asset-only folders stay pending (CR-F3).

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): generated assets of the 3D demos cascade, orrery and neoncity (P6 F2)" -- scripts/wasbas/make-g3d-assets.mjs internal/wasbas/examples/examples.go internal/wasbas/examples/cascade/assets/clack1.wav internal/wasbas/examples/cascade/assets/clack2.wav internal/wasbas/examples/cascade/assets/clack3.wav internal/wasbas/examples/cascade/assets/knock.wav internal/wasbas/examples/cascade/assets/roll.wav internal/wasbas/examples/orrery/assets/orrery.glb internal/wasbas/examples/orrery/assets/tick.wav internal/wasbas/examples/orrery/assets/chime.wav internal/wasbas/examples/neoncity/assets/hum.wav internal/wasbas/examples/neoncity/assets/rain.wav internal/wasbas/examples/neoncity/assets/siren.wav internal/wasbas/examples/neoncity/assets/whoosh.wav
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names fourteen paths.

### Task F3: `cascade`, the Domino Cascade demo

**Files:**
- Create: `internal/wasbas/examples/cascade/main.bas`: loop, input, 2D layer, F panel.
- Create: `internal/wasbas/examples/cascade/layout.bas`: the domino course, the LCG, the fallen tracker.
- Create: `internal/wasbas/examples/cascade/scene.bas`: world, light, floor texture, ramps, gong, tower, marbles, emitters.
- Create: `internal/wasbas/examples/cascade/impacts.bas`: contact sounds, dust, finale, rolls, click drops.
- Create: `internal/wasbas/examples/cascade/shots.bas`: the 20 s opening and the orbit.
- Create: `internal/wasbas/examples/cascade/meta.json` and `internal/wasbas/examples/cascade/expect.json`.
- Create (written by `-update`): `internal/wasbas/examples/cascade/expect.out` (empty) and `internal/wasbas/examples/cascade/expect.log`.
- Modify: `internal/wasbas/examples/examples_test.go`, the `pendingDemos` line (F.2).
- Uses, unchanged since F2: `cascade/assets/{clack1,clack2,clack3,knock,roll}.wav`.
- Test: TestDemos (new goldens), TestDemoMeta, TestExamplesAPI, TestLoadDemoAssets, and `npm run test:wasbas`.

**Minimal tests** (§13): no new test code.
- TestDemos runs the demo at L1 and at L2 IDE-Run with chaos seed 1, and builds Debug, IDE-Run and Release.
- TestDemoMeta checks the folder, `meta.json`, the headers and the 300-line limit, now that `cascade` is no longer pending.
- `npm run test:wasbas` runs the Node model against the Go goldens.

**Design** (for the executor and the review):
- **Course** (`layout.bas`). Every domino is a 0.25 × 0.5 × 0.08 m box body of mass 2, with 0.3 m spacing (S/H = 0.6).
  - The lead-in is 12 black dominoes at x = −9, from z = 3.6 down to 0.3, falling towards −Z.
  - The spiral starts at (−9, 0) with r = 9 m and shrinks 0.52 m per radian down to r = 2.4 m. That is about 241 dominoes in 12 rainbow bands.
  - At 250°, 330° and 410° a 0.9 m wide brass splitter replaces a spiral domino. Each splitter starts an ivory ray of 20 dominoes that bends outward. A second splitter at the ray's end feeds two fans of 10 dominoes each.
  - About 377 dominoes in total. With 15 static parts and 48 tray marbles that makes 440 bodies, plus the starter ball at its release and the click marbles.
  - Each domino style has a master, and the other dominoes of that style are CopyEntity copies, so they share one material.
- **Story.**
  - At 1.5 s the 0.2 m steel ball gets its body on ramp A (25°). The ramp ends 0.32 m above the floor, so the ball hits the first domino above its middle.
  - The last spiral domino strikes a brass gong (a static cylinder). That triggers the finale: a double knock, a spark fountain, the gong flash, the tower lantern lights, and the 48 tray marbles are pushed down ramp B (20°, outside the spiral at 100°, r = 14.5) at 40 per second.
  - If the gong has not been hit by 50 s, a fallback starts the finale anyway.
- **Opening** (`shots.bas`). Each shot change is a cut, except the reveal, which glides on from the close-up. Within a shot the eye and the aim ease towards their marks.

  | Shot | Time | Camera |
  |---|---|---|
  | I Crane | 0–4.5 s | From (−7.6, 0.45, 7.4) rising to (−4.5, 3.05, 7.2). Looks at the ball, then at the lead-in, north-west into the sun. FOV 42. |
  | II Dolly | 4.5–11 s | 2.4 m outside the wave front, 1.2 m behind it, 1.1 m up. Aims 1 m ahead of the front. FOV 50. |
  | III Close-up | 11–15 s | 0.2 m up, 0.42 m on the inner side, 11 dominoes ahead, looking back at the front. FOV 30, 3° Dutch tilt. |
  | IV Reveal | 15–20 s | Glides up to (0.8, 26, 3.6) above the centre. FOV 30 → 52. |
  | Orbit | from 20 s, or Space / a click | Centre (0, 0.4, 0). Drag turns, the wheel zooms. After 3 quiet seconds the camera drifts 5°/s towards a 34° view from 22 m. |

  The wave front is the last toppled domino on the main path. The camera follows the domino's build position, not its physics pose.
- **Light and look** (CR-C7):
  - `WorldSun 11, 300, 3`, exposure `EXPOSURE = 1.0` (the one knob), `WorldEnvironment 1`.
  - Key light: directional RGB(255,212,168) × 3.4 with `RotateEntity −11, −120, 0`. Its luminance is 0.711 × 3.4 = 2.42, close to the smoke's 2.57.
  - `LightShadow 2048, 17`: the whole course lies within ±17 m across the sun line.
  - `WorldBloom 0.45, 0.4, 1.5`.
  - Floor: a tile texture with `EntityPBR 0.2, 0.25`. The floor does not cast shadows, so there is no floor acne.
  - `WorldFog` RGB(214,186,160), 30 to 170 m, hides the edge of the 400 m floor.
  - Emissives, as intensity × linear colour luminance, measured against threshold 1.5:
    - lamp red × 10 → 2.36;
    - lamp green × 4 → 2.95;
    - gong flash × 7.2 → 3.63, fading over 2.5 s to × 1.2 → 0.61 (no glow);
    - lantern × 6 → 3.73.
  - Dust is additive RGB(120,104,84) (luminance 0.145), 0.12 → 0.6 m, 1.4 s. Sparks are RGB(255,214,130) (0.71), 0.12 → 0.03 m, about 5 px at 20 m.
- **Sound.**
  - Domino against domino: `clack1`–`3`, chosen by the LCG, volume 0.1 + 0.32 × CollisionSpeed (at most 1.6), pitch 0.90–1.15.
  - Domino on the floor: the same at 0.8 × volume and pitch 0.72–0.87, plus 6 dust motes. Domino hits above 1 m/s add 2 motes. At most 4 puffs per frame.
  - Marble contacts: `knock`, pitch 0.85–1.20.
  - Gong: `knock` 2.4 / 0.42 plus `clack1` 1.4 / 0.5.
  - Release latch: `clack3` at the lamp.
  - Contacts get at most 10 voices per frame, and rolls bring the total to at most 12.
  - `roll.wav` deviates from F.3's "looped": it plays as a one-shot again on each marble faster than 0.45 m/s, at most every 1.85 s per marble and at most one start every 0.22 s overall.
    - Volume is 0.3 × speed and pitch is 0.7 + 0.12 × speed, both set at each start.
    - Reason: EmitSound cannot change a playing voice, and 49 loops would fill the 32 voices (`audio.js:274`).
- **Determinism.** Sin and Cos only feed `wb_g3d`, `wb_phys` and `emit_sound` arguments, which the log rounds to 1e-6 (P6-11).
  - Every 2D argument and every branch is plain arithmetic on the LCG, integer `Millisecs` or `DeltaTime`.
  - The model never moves a domino, so the drawn counter is the build constant 0. Nothing is printed. CameraPick is only called after a real click.

**Breaks and fixes:**
- No existing file breaks: the task adds one folder. Removing `cascade` from `pendingDemos` makes TestDemoMeta and TestDemos check it.
- If TestDemos fails with "L1 compile (a demo has no errors and no warnings)", fix exactly the reported line and report every change:
  - WB3001: delete the unused variable;
  - WB3101: wrap the value in `CInt(...)`;
  - a construct the parser rejects (for example a module-level `Dim x() As Integer = {…}` or a multi-name `Public Dim`): rewrite it in the form `stargarden/main.bas` or `voxelflight/*.bas` uses.
- A run that "stopped at the step limit" or logs more than 20,000,000 L1 steps: add `"max_steps"` to `expect.json`, set to 1.5 × the logged steps rounded up to a million.
- A runtime error in the model run: the message names the statement. Fix the argument (contract B.9), not the runtime.
- If `npm run test:wasbas` differs from the Go golden, a last-bit Sin/Cos difference has reached a 2D argument or a branch. Restructure so it only reaches `wb_g3d` and `wb_phys` arguments. Never edit a golden by hand.

- [ ] **Step 1: Pre-check and impact**

```bash
git status --short -- internal/wasbas/examples/cascade internal/wasbas/examples/examples_test.go
ls internal/wasbas/examples/cascade/assets
git grep -n "var pendingDemos" -- internal/wasbas/examples/examples_test.go
```
Expected:
- the status prints nothing;
- `ls` lists `clack1.wav clack2.wav clack3.wav knock.wav roll.wav`;
- grep shows `{"cascade": true, "orrery": true, "neoncity": true}`.

Otherwise stop and report.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingDemos" --direction upstream --repo .
```
Expected: users only in `examples_test.go` (`shippedDemos`, `shippedProblems`, `TestDemoMeta`), risk LOW. On HIGH or CRITICAL, stop. On UNKNOWN, confirm with:
```bash
git grep -n "pendingDemos" -- internal scripts
```
Expected: `examples_test.go` lines only.

- [ ] **Step 2: Create the course module**

File: `internal/wasbas/examples/cascade/layout.bas`
```basic
' layout.bas - the domino course and the fallen tracker
' A black lead-in runs from the foot of ramp A into a rainbow spiral that winds inward around the
' origin. Brass splitters on the outer turn send three ivory rays outward; each ends in a second
' splitter and two fanning lines. Every domino is a top-level box body. Its build pose stays here,
' so the camera follows the wave front without reading physics, and the tracker tells a toppled
' domino by its pitch, the YXZ angle of a fall along its path.

Public Const D2R = 0.0174532925199433
Public Const DOMH = 0.5
Public Const DOMW = 0.25
Public Const DOMT = 0.08
Public Const GAP = 0.3
Public Const MAXDOM = 440
Const LEADX = -9.0
Const R0 = 9.0
Const R1 = 2.4
Const SHRINK = 0.52

Public Dim domEnt(MAXDOM) As Integer
Public Dim domX(MAXDOM) As Double
Public Dim domZ(MAXDOM) As Double
Public Dim domYaw(MAXDOM) As Double
Public Dim domDown(MAXDOM) As Boolean
Public Dim mainDom(MAXDOM) As Integer
Public Dim domCount, mainCount, fallenCount, front, bodyCount As Integer
Public Dim rng As Integer = 20261211
Dim master(14) As Integer
Dim checkAt As Integer
' Styles 0-11 are the saturated rainbow bands of the spiral, 12 black lacquer, 13 ivory, 14 the brass splitter.
Dim palette() As Integer = {RGB(232, 44, 36), RGB(246, 100, 22), RGB(250, 164, 20), RGB(236, 208, 36), RGB(130, 204, 40), RGB(34, 178, 84), RGB(20, 172, 160), RGB(30, 146, 230), RGB(44, 86, 226), RGB(104, 56, 210), RGB(182, 50, 200), RGB(236, 46, 134), RGB(30, 30, 36), RGB(238, 230, 214), RGB(214, 170, 90)}

' NextRandom is the demo's own LCG (no Rnd): 0 .. span - 1.
Public Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' AddDomino stands a domino of style s at x, z, turned to yaw degrees (forward is -Z turned by yaw).
' The first domino of a style is its master; the others are copies that share its paint. The
' brass splitter (style 14) is 0.9 m wide, so it tips two dominoes side by side.
Sub AddDomino(x As Double, z As Double, yaw As Double, s As Integer)
    Dim e As Integer
    If master(s) = 0 Then
        e = CreateCube()
        If s = 14 Then
            ScaleEntity e, 0.9, DOMH, DOMT
            EntityPBR e, 0.85, 0.35
        Else
            ScaleEntity e, DOMW, DOMH, DOMT
            EntityPBR e, 0, 0.28
            If s = 12 Then EntityPBR e, 0, 0.2
        End If
        EntityColor e, palette(s)
        master(s) = e
    Else
        e = CopyEntity(master(s))
    End If
    PositionEntity e, x, DOMH / 2 + 0.006, z
    RotateEntity e, 0, yaw, 0
    AddBody e, "dynamic", "box", 2
    BodyMaterial e, 0.55, 0.02
    domEnt(domCount) = e
    domX(domCount) = x
    domZ(domCount) = z
    domYaw(domCount) = yaw
    domDown(domCount) = False
    domCount += 1
    bodyCount += 1
End Sub

' AddMain adds a domino of the main path, the one the camera's wave front follows.
Sub AddMain(x As Double, z As Double, yaw As Double, s As Integer)
    AddDomino x, z, yaw, s
    mainDom(mainCount) = domCount - 1
    mainCount += 1
End Sub

' Fan lays ten ivory dominoes from x0, z0 that keep turning 3 degrees a step to one side
' (side -1 left, 1 right; a larger yaw turns left).
Sub Fan(x0 As Double, z0 As Double, yaw0 As Double, side As Integer)
    Dim i As Integer
    Dim x As Double = x0
    Dim z As Double = z0
    Dim yaw As Double = yaw0
    For i = 1 To 10
        AddDomino x, z, yaw, 13
        yaw -= 3 * side
        x -= Sin(yaw * D2R) * GAP
        z -= Cos(yaw * D2R) * GAP
    Next
End Sub

' BuildRay grows a ray from the splitter at x0, z0 (yaw0; th is its polar angle). The first domino
' stands one GAP ahead and 0.3 m outward, turned 25 degrees out; the ray bends out 7 degrees a step
' until it runs straight away from the centre. After 20 dominoes a second splitter feeds two fans.
Sub BuildRay(x0 As Double, z0 As Double, yaw0 As Double, th As Double)
    Dim i, side As Integer
    Dim x, z, yaw, c, s As Double
    yaw = yaw0 + 25
    x = x0 - Sin(yaw0 * D2R) * GAP + Cos(th) * 0.3
    z = z0 - Cos(yaw0 * D2R) * GAP + Sin(th) * 0.3
    For i = 1 To 20
        AddDomino x, z, yaw, 13
        yaw = Min(yaw0 + 90, yaw + 7)
        x -= Sin(yaw * D2R) * GAP
        z -= Cos(yaw * D2R) * GAP
    Next
    AddDomino x, z, yaw, 14
    c = Cos(yaw * D2R)
    s = Sin(yaw * D2R)
    For side = -1 To 1 Step 2
        Fan x - s * GAP + c * 0.3 * side, z - c * GAP - s * 0.3 * side, yaw - 25 * side, side
    Next
End Sub

' BuildCourse lays out the course: 12 black lead-in dominoes walk -Z to (-9, 0); the spiral then
' steps one GAP of arc at a time while its radius shrinks by SHRINK metres a radian. At 250, 330
' and 410 degrees a brass splitter takes the place of a spiral domino and starts a ray.
Public Sub BuildCourse()
    Dim i, fork As Integer
    Dim th, r, yaw As Double
    For i = 0 To 14
        master(i) = 0
    Next
    domCount = 0
    mainCount = 0
    fallenCount = 0
    front = 0
    checkAt = 0
    For i = 0 To 11
        AddMain LEADX, (12 - i) * GAP, 0, 12
    Next
    th = 180 * D2R
    r = R0
    fork = 0
    Do While r > R1
        yaw = 180 - th / D2R
        If fork < 3 AndAlso th >= (250 + 80 * fork) * D2R Then
            AddMain r * Cos(th), r * Sin(th), yaw, 14
            BuildRay r * Cos(th), r * Sin(th), yaw, th
            fork += 1
        Else
            AddMain r * Cos(th), r * Sin(th), yaw, Min(11, (mainCount - 12) * 12 \ 245)
        End If
        th += GAP / r
        r = R0 - SHRINK * (th - 180 * D2R)
    Loop
End Sub

' Tip marks domino i as fallen once its pitch passes 18 degrees.
Sub Tip(i As Integer)
    If domDown(i) Then Exit Sub
    If Abs(EntityPitch(domEnt(i))) > 18 Then
        domDown(i) = True
        fallenCount += 1
    End If
End Sub

' TrackFallen checks 48 dominoes a frame (all of them in eight frames), then moves the wave front
' up to four steps along the main path.
Public Sub TrackFallen()
    Dim n As Integer
    For n = 1 To 48
        Tip checkAt
        checkAt = (checkAt + 1) Mod domCount
    Next
    For n = 1 To 4
        If front + 1 < mainCount Then
            Tip mainDom(front + 1)
            If domDown(mainDom(front + 1)) Then front += 1
        End If
    Next
End Sub
```

- [ ] **Step 3: Create the scene module**

File: `internal/wasbas/examples/cascade/scene.bas`
```basic
' scene.bas - the hall at golden hour: a low sun, a stone floor and a hammered gong made with SetPixel
' and CreateTexture, ramp A with the steel ball, the marble tower with ramp B, dust and spark emitters
Import layout

' EXPOSURE is the one exposure knob (CR-C7): 1 suits WorldSun; the screenshot review tunes it.
Public Const EXPOSURE = 1.1
Public Const SUNEL = 17
Public Const SUNAZ = 300
Public Const TRAY = 48
Public Const POOL = 16
Const SHADOWMAP = 2048

Public Dim cam, keyLight, floorE, gong, lamp, lantern, starter, dust, sparks As Integer
Public Dim marbleFirst, marbleLast As Integer
Public Dim trayM(TRAY) As Integer
Public Dim poolM(POOL) As Integer
Public Dim hasBody(80) As Boolean
Public Dim gongX, gongZ As Double
Public Dim towerYaw As Double = -10
Public Dim towerX, towerZ As Double
Dim tile, gongTile, unitCube As Integer
Dim fx, fz, fyaw As Double
Dim mmaster(8) As Integer
Dim walnut As Integer = RGB(84, 54, 38)
Dim maple As Integer = RGB(196, 152, 98)
Dim brass As Integer = RGB(214, 170, 90)
Dim jewels() As Integer = {RGB(200, 30, 50), RGB(40, 80, 220), RGB(30, 170, 90), RGB(240, 150, 30), RGB(150, 60, 200), RGB(40, 200, 210), RGB(235, 230, 220), RGB(28, 28, 34)}

' MakeTiles paints the 256 x 256 floor once: 2 x 2 tiles of warm stone, each within 5 percent of
' RGB(104, 90, 76), with a fine LCG grain and thin grout. One image covers 4 m, a tile is 2 m.
Public Sub MakeTiles()
    Dim x, y, g, n As Integer
    Dim tv(3) As Integer
    tile = CreateImage(256, 256)
    For n = 0 To 3
        tv(n) = 95 + NextRandom(11)
    Next
    For y = 0 To 255
        For x = 0 To 255
            g = NextRandom(7) - 3
            n = tv(x \ 128 + (y \ 128) * 2)
            If x Mod 128 < 3 OrElse y Mod 128 < 3 Then
                SetPixel tile, x, y, RGB(86 + g, 74 + g, 62 + g)
            Else
                SetPixel tile, x, y, RGB(104 * n \ 100 + g, 90 * n \ 100 + g, 76 * n \ 100 + g)
            End If
        Next
    Next
    MakeGong
End Sub

' MakeGong paints the 128 x 128 gong face: brass rings, a darker centre and edge, LCG noise.
Sub MakeGong()
    Dim x, y, d, f, n As Integer
    gongTile = CreateImage(128, 128)
    For y = 0 To 127
        For x = 0 To 127
            d = CInt(Sqr((x - 64) * (x - 64) + (y - 64) * (y - 64)))
            f = 92 + ((d \ 5) Mod 2) * 8
            If d < 12 Then f = 70
            If d > 58 Then f = 80
            n = NextRandom(15) - 7
            SetPixel gongTile, x, y, RGB(214 * f \ 100 + n, 170 * f \ 100 + n, 90 * f \ 100 + n)
        Next
    Next
End Sub

' PutLocal moves e to lx, ly, lz of the frame fx, fz turned by fyaw about Y.
Sub PutLocal(e As Integer, lx As Double, ly As Double, lz As Double)
    Dim c As Double = Cos(fyaw * D2R)
    Dim s As Double = Sin(fyaw * D2R)
    PositionEntity e, fx + lx * c + lz * s, ly, fz - lx * s + lz * c
End Sub

' Block makes a box in the frame: centre lx, ly, lz, size sx, sy, sz, tilted by pitch, painted c
' with metalness and roughness. A solid block gets a static body.
Sub Block(lx As Double, ly As Double, lz As Double, sx As Double, sy As Double, sz As Double, pitch As Double, c As Integer, metal As Double, rough As Double, solid As Boolean)
    Dim e As Integer
    If unitCube = 0 Then
        unitCube = CreateCube()
        e = unitCube
    Else
        e = CopyEntity(unitCube)
    End If
    ScaleEntity e, sx, sy, sz
    PutLocal e, lx, ly, lz
    RotateEntity e, pitch, fyaw, 0
    EntityColor e, c
    EntityPBR e, metal, rough
    If solid Then
        AddBody e, "static", "box"
        bodyCount += 1
    End If
End Sub

' Leg stands a visual walnut leg of height h at lx, lz in the frame; Brace is a thin cross brace.
Sub Leg(lx As Double, lz As Double, h As Double)
    Block lx, h / 2, lz, 0.07, h, 0.07, 0, walnut, 0, 0.55, False
End Sub

Sub Brace(lx As Double, ly As Double, lz As Double, sx As Double, sz As Double)
    Block lx, ly, lz, sx, 0.04, sz, 0, walnut, 0, 0.55, False
End Sub

' BuildRampA: in the frame of the first domino, a maple ramp with brass rails on three trestles falls
' 25 degrees towards it and ends 0.32 m up, so the ball strikes the domino above its middle. The
' lamp on the slim post glows red until the release.
Sub BuildRampA()
    Dim i As Integer
    fx = -9
    fz = 3.6
    fyaw = 0
    Block 0, 0.8, 1.25, 0.5, 0.06, 2.4, -25, maple, 0, 0.3, True
    Block 0.15, 0.855, 1.225, 0.04, 0.06, 2.4, -25, brass, 0.85, 0.35, True
    Block -0.15, 0.855, 1.225, 0.04, 0.06, 2.4, -25, brass, 0.85, 0.35, True
    For i = 0 To 2
        Leg -0.18, 0.55 + 0.7 * i, 0.44 + 0.325 * i
        Leg 0.18, 0.55 + 0.7 * i, 0.44 + 0.325 * i
    Next
    Block 0, 0.65, 2.55, 0.16, 1.3, 0.16, 0, walnut, 0, 0.55, True
    Block 0, 1.33, 2.55, 0.36, 0.05, 0.36, 0, brass, 0.85, 0.35, False
    lamp = CreateSphere(16)
    ScaleEntity lamp, 0.1, 0.1, 0.1
    PutLocal lamp, 0, 1.47, 2.55
    EntityColor lamp, RGB(60, 12, 10)
    EntityEmissive lamp, RGB(255, 50, 30), 10
End Sub

' BuildGong hangs a brass disc 0.36 m past the last spiral domino, facing it, in a walnut frame: a
' hammered face texture, a brass rim and a boss on each side (visual parts, one static body).
Sub BuildGong()
    Dim i As Integer = mainDom(mainCount - 1)
    Dim rim, boss As Integer
    Dim bx As Double = Sin(domYaw(i) * D2R) * 0.03
    Dim bz As Double = Cos(domYaw(i) * D2R) * 0.03
    fyaw = domYaw(i)
    fx = domX(i) - Sin(fyaw * D2R) * 0.36
    fz = domZ(i) - Cos(fyaw * D2R) * 0.36
    gongX = fx
    gongZ = fz
    Block 0.46, 0.46, 0, 0.04, 0.92, 0.04, 0, walnut, 0, 0.5, True
    Block -0.46, 0.46, 0, 0.04, 0.92, 0.04, 0, walnut, 0, 0.5, True
    Block 0, 0.9, 0, 0.96, 0.04, 0.04, 0, walnut, 0, 0.5, False
    gong = CreateCylinder(40)
    ScaleEntity gong, 0.8, 0.05, 0.8
    PositionEntity gong, fx, 0.47, fz
    RotateEntity gong, 90, fyaw, 0
    EntityColor gong, RGB(255, 255, 255)
    EntityTexture gong, CreateTexture(gongTile)
    EntityPBR gong, 0.85, 0.3
    AddBody gong, "static", "cylinder"
    bodyCount += 1
    rim = CreateTorus(0.1, 48)
    ScaleEntity rim, 0.8, 0.8, 0.8
    PositionEntity rim, fx, 0.47, fz
    RotateEntity rim, 0, fyaw, 0
    EntityColor rim, brass
    EntityPBR rim, 0.85, 0.35
    boss = CreateSphere(16)
    ScaleEntity boss, 0.14, 0.14, 0.14
    EntityColor boss, brass
    EntityPBR boss, 0.85, 0.35
    PositionEntity boss, fx + bx, 0.47, fz + bz
    boss = CopyEntity(boss)
    PositionEntity boss, fx - bx, 0.47, fz - bz
End Sub

' BuildTower: the marble tower 14.5 m out at 100 degrees: four legs with cross braces carry a walled
' tray, and ramp B falls 20 degrees towards the spiral on two trestles. The lantern on the back wall
' lights up at the finale.
Sub BuildTower()
    Dim i As Integer
    Dim y As Double
    fx = 14.5 * Cos(100 * D2R)
    fz = 14.5 * Sin(100 * D2R)
    towerX = fx
    towerZ = fz
    fyaw = towerYaw
    Block 0, 1.75, 0, 1.7, 0.1, 1.5, 0, walnut, 0, 0.55, True
    For i = 0 To 3
        Leg 0.75 - 1.5 * (i Mod 2), 0.65 - 1.3 * (i \ 2), 1.7
    Next
    For i = 0 To 1
        y = 0.55 + 0.6 * i
        Brace 0, y, 0.65, 1.5, 0.05
        Brace 0, y, -0.65, 1.5, 0.05
        Brace 0.75, y, 0, 0.05, 1.3
        Brace -0.75, y, 0, 0.05, 1.3
    Next
    Leg 0.6, -2.2, 1.19
    Leg -0.6, -2.2, 1.19
    Leg 0.6, -4, 0.53
    Leg -0.6, -4, 0.53
    Block 0, 1.925, 0.71, 1.7, 0.25, 0.08, 0, maple, 0, 0.3, True
    Block 0.81, 1.925, 0, 0.08, 0.25, 1.5, 0, maple, 0, 0.3, True
    Block -0.81, 1.925, 0, 0.08, 0.25, 1.5, 0, maple, 0, 0.3, True
    Block 0, 0.804, -3.367, 1.5, 0.08, 5.6, -20, maple, 0, 0.3, True
    Block 0.79, 0.898, -3.401, 0.06, 0.12, 5.6, -20, brass, 0.85, 0.35, True
    Block -0.79, 0.898, -3.401, 0.06, 0.12, 5.6, -20, brass, 0.85, 0.35, True
    lantern = CreateSphere(24)
    ScaleEntity lantern, 0.24, 0.24, 0.24
    PutLocal lantern, 0, 2.2, 0.71
    EntityColor lantern, RGB(90, 70, 40)
    EntityEmissive lantern, RGB(255, 196, 120), 1.2
End Sub

' Marble returns a new glass marble of jewel j (0-7) or, for 8, the steel starter ball. The first
' of each kind is its master; the rest are copies that share its paint and its sphere.
Function Marble(j As Integer) As Integer
    Dim e As Integer
    If mmaster(j) <> 0 Then Return CopyEntity(mmaster(j))
    e = CreateSphere(32)
    If j = 8 Then
        ScaleEntity e, 0.2, 0.2, 0.2
        EntityColor e, RGB(214, 216, 222)
        EntityPBR e, 1, 0.1
    Else
        ScaleEntity e, 0.16, 0.16, 0.16
        EntityColor e, jewels(j)
        EntityPBR e, 0, 0.05
    End If
    mmaster(j) = e
    Return e
End Function

' BuildMarbles: the steel ball waits on ramp A (its body comes at the release), 48 marbles sit in
' the tray in six rows (front row first), and 16 hidden marbles wait for clicks. Their handles form
' one block, marbleFirst .. marbleLast.
Sub BuildMarbles()
    Dim i As Integer
    For i = 0 To 8
        mmaster(i) = 0
    Next
    For i = 0 To 80
        hasBody(i) = False
    Next
    starter = Marble(8)
    marbleFirst = starter
    PositionEntity starter, -9, 1.32, 5.657
    For i = 0 To TRAY - 1
        trayM(i) = Marble(NextRandom(8))
        PutLocal trayM(i), 0.19 * (i Mod 8) - 0.665, 1.884, 0.2 * (i \ 8) - 0.6
        AddBody trayM(i), "dynamic", "sphere", 1
        BodyMaterial trayM(i), 0.5, 0.3
        BodyDamping trayM(i), 0.35, 0.4
        hasBody(trayM(i) - marbleFirst) = True
        bodyCount += 1
    Next
    For i = 0 To POOL - 1
        poolM(i) = Marble(NextRandom(8))
        PositionEntity poolM(i), 0, -30, 0
        HideEntity poolM(i)
    Next
    marbleLast = poolM(POOL - 1)
End Sub

' BuildScene clears the world and builds all of it; R runs it again. Light (CR-C7): WorldSun at 17
' degrees, a key turned like the sun (-el, 180 - az), luminance 2.42; bloom threshold 1.5.
Public Sub BuildScene()
    Dim tex As Integer
    ClearWorld
    bodyCount = 0
    unitCube = 0
    WorldSun SUNEL, SUNAZ, 3
    WorldEnvironment 1
    WorldExposure EXPOSURE
    WorldShadows True
    WorldBloom 0.45, 0.4, 1.5
    WorldFog RGB(150, 140, 135), 40, 160
    cam = CreateCamera(42)
    CameraRange cam, 0.05, 400
    SoundListener cam
    keyLight = CreateLight("directional", RGB(255, 212, 168), 3.4)
    RotateEntity keyLight, -SUNEL, 180 - SUNAZ, 0
    LightShadow keyLight, True, SHADOWMAP, 17
    floorE = CreatePlane()
    ScaleEntity floorE, 400, 1, 400
    tex = CreateTexture(tile)
    TextureRepeat tex, 100, 100
    EntityTexture floorE, tex
    EntityPBR floorE, 0.2, 0.25
    EntityShadow floorE, False, True
    AddBody floorE, "static", "box"
    BodyMaterial floorE, 0.6, 0.15
    bodyCount += 1
    BuildRampA
    BuildCourse
    BuildGong
    BuildTower
    BuildMarbles
    dust = CreateEmitter(3000)
    EmitterRate dust, 0, 1.4
    EmitterMotion dust, 0.55, 80, 0, 0.2, 0
    EmitterLook dust, RGB(120, 104, 84), RGB(40, 34, 28), 0.2, 0.7
    sparks = CreateEmitter(4000)
    PositionEntity sparks, gongX, 0.95, gongZ
    EmitterRate sparks, 0, 1.6
    EmitterMotion sparks, 7, 25, 0, -9.8, 0
    EmitterLook sparks, RGB(255, 200, 90), RGB(200, 60, 10), 0.06, 0.015
End Sub
```

- [ ] **Step 4: Create the impacts module**

File: `internal/wasbas/examples/cascade/impacts.bas`
```basic
' impacts.bas - how the physics sounds and looks: positional clacks and knocks from the contact
' starts (volume from the closing speed, CR-D1), dust where dominoes strike, the gong finale with
' its sparks and the marble pour, the roll of moving marbles, and marbles dropped by a click
Import layout
Import scene

Public Const MAXSND = 12
Public Dim voices As Integer
Public Dim shake As Double
Public Dim finaleAt As Double = -1
Dim clack(2) As Integer
Dim knock, rolls, released, poolNext, rollAt, puffs As Integer
Dim nextRoll(80) As Double
Dim rollGate As Double
Dim sparksOff As Boolean

' LoadSounds loads the five generated sounds of assets/ (P6 F2) once.
Public Sub LoadSounds()
    clack(0) = LoadSound("assets/clack1.wav")
    clack(1) = LoadSound("assets/clack2.wav")
    clack(2) = LoadSound("assets/clack3.wav")
    knock = LoadSound("assets/knock.wav")
    rolls = LoadSound("assets/roll.wav")
End Sub

' ResetImpacts starts a new run of the course.
Public Sub ResetImpacts()
    Dim i As Integer
    For i = 0 To 80
        nextRoll(i) = 0
    Next
    finaleAt = -1
    released = 0
    poolNext = 0
    rollAt = 0
    rollGate = 0
    shake = 0
    sparksOff = False
End Sub

' KindOf sorts a contact's handle: 1 domino, 2 marble, 3 gong, 4 floor, 0 another static part.
' The dominoes and the marbles were made in one block of handles each.
Function KindOf(h As Integer) As Integer
    If h >= domEnt(0) AndAlso h <= domEnt(domCount - 1) Then Return 1
    If h >= marbleFirst AndAlso h <= marbleLast Then Return 2
    If h = gong Then Return 3
    If h = floorE Then Return 4
    Return 0
End Function

' Voice plays snd at entity e, louder with the closing speed sp.
Sub Voice(snd As Integer, e As Integer, sp As Double, pitch As Double)
    EmitSound snd, e, Min(1.6, 0.1 + sp * 0.32), pitch
    voices += 1
End Sub

' Puff raises n dust motes at the foot of entity e, at most three puffs a frame.
Sub Puff(e As Integer, n As Integer)
    If puffs >= 3 Then Exit Sub
    PositionEntity dust, EntityX(e), 0.05, EntityZ(e)
    EmitBurst dust, n
    puffs += 1
End Sub

' StartFinale rings the gong: a deep double knock, a fountain of sparks and a short camera shake.
Sub StartFinale(st As Double)
    finaleAt = st
    EmitSound knock, gong, 2.4, 0.42
    EmitSound clack(0), gong, 1.4, 0.5
    voices += 2
    EmitterRate sparks, 700, 1.6
    shake = 1
End Sub

' HandleImpacts voices the contact starts of the last PhysicsStep, at most MAXSND - 2 a frame (the
' rolls keep two) and none below 0.35 m/s. A domino on the floor thuds lower and raises dust.
Public Sub HandleImpacts(st As Double)
    Dim i, a, b, ka, kb, e As Integer
    Dim sp As Double
    voices = 0
    puffs = 0
    For i = 0 To CollisionCount() - 1
        sp = CollisionSpeed(i)
        If sp > 0.35 AndAlso voices < MAXSND - 2 Then
            a = CollisionA(i)
            b = CollisionB(i)
            ka = KindOf(a)
            kb = KindOf(b)
            If ka = 3 OrElse kb = 3 Then
                If finaleAt < 0 Then
                    StartFinale st
                Else
                    Voice knock, gong, sp, 0.5
                End If
            ElseIf ka = 2 OrElse kb = 2 Then
                e = a
                If ka <> 2 Then e = b
                Voice knock, e, sp, 0.85 + NextRandom(36) / 100
            ElseIf ka = 1 OrElse kb = 1 Then
                e = a
                If ka <> 1 Then e = b
                If ka = 4 OrElse kb = 4 Then
                    Voice clack(NextRandom(3)), e, sp * 0.8, 0.72 + NextRandom(16) / 100
                    Puff e, 6
                Else
                    Voice clack(NextRandom(3)), e, sp, 0.9 + NextRandom(26) / 100
                    If sp > 1 Then Puff e, 2
                End If
            End If
        End If
    Next
End Sub

' UpdateFinale runs the finale clock: the gong flashes gold (a 0.08 s attack, peak luminance 2.6) and settles to a warm glow, the sparks
' stop after 1.8 s, the lantern lights, and from 0.8 s on the tray marbles get a push towards ramp B,
' 40 a second. A broken chain still gets its finale at 50 s.
Public Sub UpdateFinale(st As Double, dt As Double)
    Dim t As Double
    shake = Max(0.0, shake - dt * 1.8)
    If finaleAt < 0 AndAlso st > 50 Then StartFinale st
    If finaleAt < 0 Then Exit Sub
    t = st - finaleAt
    If t < 3 Then
        EntityEmissive gong, RGB(255, 175, 70), 1.2 + 3.8 * Min(1.0, t / 0.08) * Max(0.0, 1 - Max(0.0, t - 0.08) / 2.42)
        EntityEmissive lantern, RGB(255, 196, 120), 1.2 + Min(4.8, t * 6)
    End If
    If t > 1.8 AndAlso Not sparksOff Then
        EmitterRate sparks, 0, 1.6
        sparksOff = True
    End If
    Do While released < TRAY AndAlso released < CInt(Int((t - 0.8) * 40))
        ApplyImpulse trayM(released), -Sin(towerYaw * D2R) * 0.9, 0, -Cos(towerYaw * D2R) * 0.9
        released += 1
    Loop
End Sub

' UpdateRolls looks at six marbles a frame and restarts the two-second roll sound on one that rolls
' faster than 0.45 m/s: once per 1.85 s per marble, one start per 0.22 s in all. Volume and pitch
' follow the speed at the start, because a playing voice keeps its settings.
Public Sub UpdateRolls(st As Double)
    Dim n, m As Integer
    Dim vx, vz, v As Double
    For n = 1 To 6
        rollAt = (rollAt + 1) Mod (marbleLast - marbleFirst + 1)
        m = marbleFirst + rollAt
        If hasBody(rollAt) AndAlso st >= nextRoll(rollAt) AndAlso st >= rollGate AndAlso voices < MAXSND Then
            vx = VelocityX(m)
            vz = VelocityZ(m)
            v = Sqr(vx * vx + vz * vz)
            If v > 0.45 Then
                EmitSound rolls, m, Min(1.2, v * 0.3), Min(1.5, 0.7 + v * 0.12)
                voices += 1
                nextRoll(rollAt) = st + 1.85
                rollGate = st + 0.22
            End If
        End If
    Next
End Sub

' ReleaseStarter gives the steel ball its body and a nudge down ramp A; the lamp turns green with a
' click of the latch.
Public Sub ReleaseStarter()
    AddBody starter, "dynamic", "sphere", 3
    BodyMaterial starter, 0.4, 0.05
    BodyDamping starter, 0.25, 0.3
    ApplyImpulse starter, 0, 0, -1.2
    hasBody(0) = True
    bodyCount += 1
    EntityColor lamp, RGB(10, 50, 20)
    EntityEmissive lamp, RGB(60, 255, 120), 4
    EmitSound clack(2), lamp, 0.5, 1.7
End Sub

' DropMarble lets the next of the 16 spare marbles fall from 2.4 m above x, y, z; the oldest drop
' comes back first. A marble gets its body on its first drop.
Public Sub DropMarble(x As Double, y As Double, z As Double)
    Dim m As Integer = poolM(poolNext)
    PositionEntity m, x, y + 2.4, z
    ShowEntity m
    If Not hasBody(m - marbleFirst) Then
        AddBody m, "dynamic", "sphere", 1
        BodyMaterial m, 0.5, 0.35
        BodyDamping m, 0.35, 0.4
        hasBody(m - marbleFirst) = True
        bodyCount += 1
    End If
    SetVelocity m, 0, -1.5, 0
    poolNext = (poolNext + 1) Mod POOL
End Sub
```

- [ ] **Step 5: Create the camera module**

File: `internal/wasbas/examples/cascade/shots.bas`
```basic
' shots.bas - the camera: a 20 s opening of four shots (a crane beside ramp A with the sun across the
' frame, a dolly beside the wave front, a low close-up ahead of it, a reveal that ends 18 m out at 55
' degrees), then a drag orbit that drifts on its own after three quiet seconds, and a finale shot that
' glides in to the gong when it rings
Import layout
Import scene
Import impacts

Public Const OPENING = 20
Const ORBYAW = -30
Const REVPITCH = 55
Const REVDIST = 18
Const ORBPITCH = 28
Const ORBDIST = 14
Const FINALELEN = 9
Const SUNKEEP = 60
Public Dim orbit As Boolean
Public Dim shot As Integer = -1
Dim ex, ey, ez, tx, ty, tz, fov, fs, tilt, idle As Double
Dim cx, cy, cz, oy, op, od, oyT, opT, odT As Double
Dim fex, fey, fez, ftx, fty, ftz As Double
Dim finMode As Integer
Dim driftDir As Integer = 1

' Ease is smoothstep on u clamped to 0..1.
Function Ease(u As Double) As Double
    Dim v As Double = Max(0.0, Min(1.0, u))
    Return v * v * (3 - 2 * v)
End Function

' Jitter is the camera shake after the gong, from the demo's LCG.
Function Jitter() As Double
    If shake <= 0 Then Return 0.0
    Return (NextRandom(21) - 10) * 0.006 * shake
End Function

' PathPoint is the build position at fractional step u of the main path, clamped to the path.
Function PathPoint(u As Double) As Vec3
    Dim v As Double = Max(0.0, Min(mainCount - 1.001, u))
    Dim i As Integer = CInt(Int(v))
    Dim a As Integer = mainDom(i)
    Dim b As Integer = mainDom(i + 1)
    Return Vec3(domX(a) + (domX(b) - domX(a)) * (v - i), 0, domZ(a) + (domZ(b) - domZ(a)) * (v - i))
End Function

' ResetShots restarts the opening's wave front and forces a cut.
Public Sub ResetShots()
    fs = 0
    shot = -1
End Sub

' Wrap180 turns an angle in degrees into -180 .. 180.
Function Wrap180(a As Double) As Double
    Return a - 360 * Int((a + 180) / 360)
End Function

' StartOrbit hands the camera to the orbit. After the opening it starts at the pose the reveal ends in
' (18 m, 55 degrees) and drifts down to the 14 m, 28 degree view at once; after a skip it starts in
' that view and waits for three quiet seconds. The yaw puts the sun across the frame.
Public Sub StartOrbit(drift As Boolean)
    orbit = True
    oy = ORBYAW
    op = ORBPITCH
    od = ORBDIST
    If drift Then
        op = REVPITCH
        od = REVDIST
    End If
    oyT = oy
    opT = op
    odT = od
    idle = 0
    driftDir = 1
    If drift Then idle = 3
End Sub

' OrbitInput turns the orbit by a drag of dx, dy pixels and zooms by wheel steps.
Public Sub OrbitInput(dx As Integer, dy As Integer, wheel As Integer)
    oyT -= dx * 0.3
    opT = Max(6.0, Min(86.0, opT + dy * 0.25))
    odT = Max(4.0, Min(45.0, odT + wheel * 1.6))
    idle = 0
    If finMode = 1 Then finMode = 2
End Sub

' FinalePose frames the gong from 5.5 m, 1.2 m up and a little to the side, looking on towards tower B
' and ramp B behind it.
Sub FinalePose()
    Dim dx As Double = towerX - gongX
    Dim dz As Double = towerZ - gongZ
    Dim n As Double = Sqr(dx * dx + dz * dz)
    dx /= n
    dz /= n
    fex = gongX - dx * 5.5 - dz * 1.4
    fey = 1.2
    fez = gongZ - dz * 5.5 + dx * 1.4
    ftx = gongX + dx * 2.5
    fty = 1.1
    ftz = gongZ + dz * 2.5
End Sub

' FinaleWeight is 0 to 1: the finale shot glides in over 1.5 s after the gong rings, holds, and glides
' back. It is skipped when the user dragged in the 3 quiet seconds before the gong, or drags during it.
Function FinaleWeight(st As Double) As Double
    Dim t As Double
    If finaleAt < 0 Then
        finMode = 0
        Return 0.0
    End If
    If finMode = 0 Then
        finMode = 2
        If idle >= 3 Then finMode = 1
    End If
    If finMode <> 1 Then Return 0.0
    t = st - finaleAt
    If t > FINALELEN Then Return 0.0
    Return Ease(t / 1.5) * Ease((FINALELEN - t) / 1.5)
End Function

' OrbitCamera turns around the course centre; when idle it drifts 5 degrees a second, towards the
' 28 degree view from 14 m, and turns round before the view comes within 60 degrees of the sun (the
' view-sun angle is Wrap180(yaw + SUNAZ)). The finale shot blends in over it.
Sub OrbitCamera(st As Double, dt As Double)
    Dim k As Double = Min(1.0, dt * 6)
    Dim c, w, f, s As Double
    idle += dt
    If idle > 3 Then
        s = Wrap180(oyT + SUNAZ)
        If Abs(s) < SUNKEEP Then
            If s < 0 Then driftDir = -1 Else driftDir = 1
        ElseIf Abs(Wrap180(oyT + driftDir * 5 * dt + SUNAZ)) < SUNKEEP Then
            driftDir = -driftDir
        End If
        oyT += driftDir * 5 * dt
        opT += (ORBPITCH - opT) * Min(1.0, dt * 0.5)
        odT += (ORBDIST - odT) * Min(1.0, dt * 0.5)
    End If
    oy += (oyT - oy) * k
    op += (opT - op) * k
    od += (odT - od) * k
    c = Cos(op * D2R) * od
    ex = Sin(oy * D2R) * c
    ey = 0.4 + Sin(op * D2R) * od
    ez = Cos(oy * D2R) * c
    tx = 0
    ty = 0.4
    tz = 0
    f = 52
    w = FinaleWeight(st)
    If w > 0 Then
        FinalePose
        ex += (fex - ex) * w
        ey += (fey - ey) * w
        ez += (fez - ez) * w
        tx += (ftx - tx) * w
        ty += (fty - ty) * w
        tz += (ftz - tz) * w
        f = 52 + (46 - 52) * w
    End If
    PositionEntity cam, ex + Jitter(), ey + Jitter(), ez
    LookAt cam, tx, ty, tz
    CameraFOV cam, f
End Sub

' UpdateCamera places the camera for show time st. A change of shot is a cut (the reveal glides on
' from the close-up); within a shot the eye and the aim follow their marks, so the dolly and the
' close-up ride the wave front smoothly.
Public Sub UpdateCamera(st As Double, dt As Double)
    Dim s As Integer = 3
    Dim u, k, c As Double
    Dim p, f, eye, aim As Vec3
    fs += (front - fs) * Min(1.0, dt * 2.5)
    If orbit Then
        OrbitCamera st, dt
        Exit Sub
    End If
    If st < 15 Then s = 2
    If st < 11 Then s = 1
    If st < 4.5 Then s = 0
    tilt = 0
    Select Case s
        Case 0
            u = Ease(st / 4.5)
            eye = Vec3(-7 + 0.4 * u, 0.5 + 1.7 * u, 1.2 - 0.2 * u)
            aim = Vec3(-9, 1 - 0.5 * u, 3.6 - 1 * u)
            fov = 42
        Case 1
            p = PathPoint(fs)
            f = (PathPoint(fs + 3) - p).Normalized()
            eye = Vec3(p.X + f.Z * 2.4 - f.X * 1.2, 1.1, p.Z - f.X * 2.4 - f.Z * 1.2)
            aim = p + f * 1.0 + Vec3(0, 0.25, 0)
            fov = 50
        Case 2
            p = PathPoint(fs + 11)
            f = (PathPoint(fs + 14) - p).Normalized()
            eye = Vec3(p.X - f.Z * 0.42, 0.2, p.Z + f.X * 0.42)
            aim = PathPoint(fs) + Vec3(0, 0.3, 0)
            cx = eye.X
            cy = eye.Y
            cz = eye.Z
            fov = 30
            tilt = 3
        Case 3
            u = Ease((st - 15) / 5)
            c = Cos(REVPITCH * D2R) * REVDIST
            eye = Vec3(cx + (Sin(ORBYAW * D2R) * c - cx) * u, cy + (0.4 + Sin(REVPITCH * D2R) * REVDIST - cy) * u, cz + (Cos(ORBYAW * D2R) * c - cz) * u)
            aim = (PathPoint(fs) + Vec3(0, 0.3, 0)) * (1 - u) + Vec3(0, 0.4, 0) * u
            fov = 30 + 22 * u
            tilt = 3 * (1 - u)
    End Select
    k = Min(1.0, dt * 5)
    If s <> shot AndAlso s <> 3 Then k = 1
    shot = s
    ex += (eye.X - ex) * k
    ey += (eye.Y - ey) * k
    ez += (eye.Z - ez) * k
    tx += (aim.X - tx) * k
    ty += (aim.Y - ty) * k
    tz += (aim.Z - tz) * k
    PositionEntity cam, ex + Jitter(), ey + Jitter(), ez
    LookAt cam, tx, ty, tz
    If tilt <> 0 Then TurnEntity cam, 0, 0, tilt
    CameraFOV cam, fov
End Sub
```

- [ ] **Step 6: Create the main program**

File: `internal/wasbas/examples/cascade/main.bas`
```basic
' Domino Cascade
' ----------------------------------------------------------------------------
' Shows: a 3D world at golden hour (WorldSun, soft shadows, bloom, fog and a
' polished floor texture made with SetPixel and CreateTexture), about 440 Rapier
' bodies, contact sounds placed in 3D with their volume from the closing speed,
' dust and spark emitters, picking, and a scripted opening. Five modules.
'
' One steel ball rolls down a ramp and tips 377 dominoes: a black lead-in, a
' rainbow spiral and three ivory rays that split at brass splitters. The last
' domino rings a gong, and the marble tower answers with 48 glass marbles. A
' 20 s opening films it (crane, dolly, close-up, top-down reveal). Then drag to
' orbit, use the wheel to zoom, click to drop a marble; R resets, F shows the
' frame times, Space skips the opening, Esc quits.
Import layout
Import scene
Import impacts
Import shots

Dim st, dt, hintT As Double
Dim hud, started, wasDown, dragged As Boolean
Dim t0, t1, tick, ringAt, cpuSum, pressX, pressY, lastMX, lastMY, lastWheel As Integer
Dim cpuRing(63) As Integer
Dim frmRing(63) As Integer
Dim cpuHist(99) As Integer
Dim frmHist(99) As Integer
Dim shotNames() As String = {"I   CRANE", "II   DOLLY", "III   CLOSE-UP", "IV   REVEAL"}

' NewShow builds the course and restarts the show clock; the camera mode stays.
Sub NewShow()
    BuildScene
    ResetImpacts
    ResetShots
    st = 0
    started = False
End Sub

' EnterOrbit hands the camera to the orbit; pointer and wheel count from where they are now.
Sub EnterOrbit(drift As Boolean)
    StartOrbit drift
    hintT = 0
    dragged = True
    wasDown = MouseDown(1)
    lastMX = MouseX()
    lastMY = MouseY()
    lastWheel = MouseZ()
End Sub

' MouseOrbit: a drag of more than 6 pixels turns the orbit and the wheel zooms. A press and release
' without a drag is a click: a marble drops where the pointer's ray meets the scene.
Sub MouseOrbit()
    Dim mx As Integer = MouseX()
    Dim my As Integer = MouseY()
    Dim wz As Integer = MouseZ()
    Dim hit As Boolean = MouseHit(1)
    Dim down As Boolean = MouseDown(1)
    If hit Then
        pressX = mx
        pressY = my
        dragged = False
    End If
    If down Then
        If Abs(mx - pressX) + Abs(my - pressY) > 6 Then dragged = True
        If dragged Then OrbitInput mx - lastMX, my - lastMY, 0
    ElseIf (hit OrElse wasDown) AndAlso Not dragged Then
        If CameraPick(cam, mx, my) <> 0 Then DropMarble PickedX(), PickedY(), PickedZ()
        dragged = True
    End If
    If wz <> lastWheel Then OrbitInput 0, 0, wz - lastWheel
    lastWheel = wz
    lastMX = mx
    lastMY = my
    wasDown = down
End Sub

' Sample keeps the CPU and frame times (ms) of the last 64 frames in rings with histograms.
Sub Sample(cpu As Integer, frm As Integer)
    Dim j As Integer = ringAt Mod 64
    If ringAt >= 64 Then
        cpuSum -= cpuRing(j)
        cpuHist(cpuRing(j)) -= 1
        frmHist(frmRing(j)) -= 1
    End If
    cpuRing(j) = Max(0, Min(99, cpu))
    frmRing(j) = Max(0, Min(99, frm))
    cpuSum += cpuRing(j)
    cpuHist(cpuRing(j)) += 1
    frmHist(frmRing(j)) += 1
    ringAt += 1
End Sub

' Quantile is the smallest ms value that at least q percent of the sampled frames do not exceed.
Function Quantile(hist() As Integer, q As Integer) As Integer
    Dim n As Integer = Min(ringAt, 64)
    Dim acc, v As Integer
    For v = 0 To 99
        acc += hist(v)
        If acc * 100 >= q * n Then Return v
    Next
    Return 99
End Function

' Tenths writes sum / n with one decimal, from integers only.
Function Tenths(sum As Integer, n As Integer) As String
    Dim v As Integer
    If n = 0 Then Return "0.0"
    v = (sum * 10 + n \ 2) \ n
    Return (v \ 10) & "." & (v Mod 10)
End Function

' Titles: the shot name in the top bar, and the title card in the bottom bar for the first 5 s.
Sub Titles()
    Dim a As Double = Min(1.0, Max(0.0, (st - 0.3) / 0.9)) * Min(1.0, Max(0.0, 5 - st))
    TextSize 13
    DrawText 1104, 32, shotNames(Max(0, shot)), RGB(150, 140, 128)
    If a <= 0 Then Exit Sub
    SetAlpha a
    TextSize 34
    DrawText 64, 652, "DOMINO CASCADE", RGB(255, 236, 208)
    TextSize 14
    DrawText 66, 694, domCount & " dominoes    " & (TRAY + 1) & " marbles    " & bodyCount & " bodies    one push", RGB(200, 188, 170)
    SetAlpha 1
End Sub

' Counter shows the fallen dominoes in the orbit.
Sub Counter()
    SetAlpha 0.55
    Rect 1032, 664, 224, 36, RGB(10, 10, 14)
    SetAlpha 1
    TextSize 18
    DrawText 1046, 672, "FALLEN  " & fallenCount & " / " & domCount, RGB(255, 226, 170)
End Sub

' Panel is the F key's frame-time panel (P6 Part 0 section 10.3).
Sub Panel(y0 As Double)
    SetAlpha 0.6
    Rect 16, y0, 372, 96, RGB(8, 8, 12)
    SetAlpha 1
    TextSize 14
    DrawText 28, y0 + 10, "CPU     avg " & Tenths(cpuSum, Min(ringAt, 64)) & " ms    p95 " & Quantile(cpuHist, 95) & " ms", RGB(170, 255, 190)
    DrawText 28, y0 + 30, "FRAME   median " & Quantile(frmHist, 50) & " ms", RGB(170, 255, 190)
    DrawText 28, y0 + 50, "BODIES  " & bodyCount & "    SOUNDS " & voices & " this frame", RGB(220, 230, 245)
    DrawText 28, y0 + 70, "FALLEN  " & fallenCount & " / " & domCount, RGB(220, 230, 245)
End Sub

' DrawOverlay is the 2D layer over the 3D frame: letterbox bars and titles in the opening, the
' controls hint for five seconds, the counter in the orbit, and the F panel.
Sub DrawOverlay()
    Dim bar, a As Double
    Dim hint As String = "SPACE skip intro      DRAG orbit      WHEEL zoom      CLICK drop a marble      R reset      F stats"
    bar = 76
    If orbit Then
        bar = Max(0.0, 76 - hintT * 95)
        hint = "DRAG orbit      WHEEL zoom      CLICK drop a marble      R reset      F stats      ESC quit"
    End If
    If bar > 0 Then
        Rect 0, 0, 1280, bar, RGB(0, 0, 0)
        Rect 0, 720 - bar, 1280, bar, RGB(0, 0, 0)
    End If
    If Not orbit Then Titles
    a = Min(1.0, Max(0.0, 5 - hintT))
    If a > 0 Then
        TextSize 15
        If orbit Then
            SetAlpha a * 0.45
            Rect 0, 676, 1280, 40, RGB(0, 0, 0)
            SetAlpha a
            DrawText 640 - Len(hint) * 4.1, 688, hint, RGB(240, 230, 214)
        Else
            SetAlpha a
            DrawText 640 - Len(hint) * 4.1, 30, hint, RGB(190, 180, 166)
        End If
        SetAlpha 1
    End If
    If orbit Then Counter
    If hud Then Panel bar + 14
End Sub

' The show: build once, then one frame per Flip until Esc. A frame's CPU time runs from the end of
' Flip to the end of the 2D layer (section 10.3).
Screen 1280, 720
LoadSounds
MakeTiles
NewShow
Do
    If KeyHit(KEY_ESCAPE) Then End
    tick = Millisecs()
    Sample t1 - t0, tick - t0
    t0 = tick
    dt = Min(0.05, DeltaTime())
    st += dt
    hintT += dt
    If KeyHit(KEY_F) Then hud = Not hud
    If KeyHit(KEY_R) Then NewShow
    If orbit Then
        MouseOrbit
    ElseIf st >= OPENING OrElse KeyHit(KEY_SPACE) OrElse MouseHit(1) Then
        EnterOrbit st >= OPENING
    End If
    If Not started AndAlso st >= 1.5 Then
        ReleaseStarter
        started = True
    End If
    PhysicsStep
    HandleImpacts st
    UpdateFinale st, dt
    UpdateRolls st
    TrackFallen
    UpdateCamera st, dt
    RenderWorld cam
    DrawOverlay
    t1 = Millisecs()
    Flip
Loop
```

- [ ] **Step 7: Create `meta.json` and `expect.json`**

File: `internal/wasbas/examples/cascade/meta.json`
```json
{
  "id": "cascade",
  "order": 28,
  "tags": ["physics", "graphics", "sound", "showcase"],
  "title": {
    "en": "Domino Cascade",
    "de": "Domino-Kaskade"
  },
  "description": {
    "en": "One steel ball rolls down a ramp and topples 377 dominoes at golden hour: a black lead-in, a rainbow spiral and three ivory rays that split at brass splitters. The last domino rings a gong, and a tower answers with a pour of 48 glass marbles. A 20 s opening films it as crane, dolly, close-up and top-down reveal; then drag to orbit, click to drop marbles, R to reset. About 440 Rapier bodies, long low-sun shadows, bloom, 3D sound, dust and sparks.",
    "de": "Eine Stahlkugel rollt eine Rampe hinab und stößt im Abendlicht 377 Dominosteine um: einen schwarzen Auftakt, eine Regenbogenspirale und drei elfenbeinfarbene Strahlen, die sich an Messingweichen teilen. Der letzte Stein schlägt einen Gong, und ein Turm antwortet mit 48 Glasmurmeln. Ein Vorspann von 20 Sekunden filmt alles als Kranfahrt, Kamerafahrt, Nahaufnahme und Draufsicht; danach dreht Ziehen die Kamera, ein Klick lässt Murmeln fallen, R setzt zurück. Rund 440 Rapier-Körper, lange Schatten der tiefen Sonne, Bloom, 3D-Klang, Staub und Funken."
  }
}
```

File: `internal/wasbas/examples/cascade/expect.json`
```json
{
  "frames": 120,
  "key_events": [
    {"frame": 20, "key": "F", "hold": 1},
    {"frame": 100, "key": "SPACE", "hold": 1},
    {"frame": 112, "key": "R", "hold": 1}
  ]
}
```
The 120 frames, at 1/60 s each, cover:
- the crane shot;
- the starter release at about frame 90 (`AddBody`, `ApplyImpulse`, the latch `EmitSound`);
- the F panel from frame 20;
- the skip to the orbit (bars, hint, counter);
- a full R rebuild (`ClearWorld` and `BuildScene`), followed by 8 orbit frames.

- [ ] **Step 8: Ship the demo (F.2)**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
var pendingDemos = map[string]bool{"cascade": true, "orrery": true, "neoncity": true}
```
New:
```go
var pendingDemos = map[string]bool{"orrery": true, "neoncity": true}
```

- [ ] **Step 9: Size check**

```bash
wc -l internal/wasbas/examples/cascade/*.bas
gofmt -l internal/wasbas/examples/examples_test.go
```
Expected:
- five files, each at most 300 lines (about 150, 215, 190, 150 and 210);
- `gofmt -l` prints nothing.

- [ ] **Step 10: Write the goldens (cascade only)**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '^TestDemos$/^all$/^cascade$' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
git status --porcelain -- internal/wasbas/examples
```
Expected:
- `L1: N steps (limit 30000000), 120 frames`, with N below 20,000,000 (estimated at 2–4 million);
- three `--- PASS` lines (`TestDemos`, `TestDemos/all`, `TestDemos/all/cascade`) and `ok`.
- Porcelain lists only:
  - ` M internal/wasbas/examples/examples_test.go`;
  - eight `??` lines, one per new file under `internal/wasbas/examples/cascade/` (the five `.bas` files, `meta.json`, `expect.json`, `expect.out`); `assets/` has been tracked since F2, so git lists the files one by one. `.gitignore:109` (`*.log`) hides `expect.log` from porcelain; it exists all the same, and the commit line names it, so `commit-paths.sh` commits it.

  No other demo's goldens change, because the `-run` filter limits `-update` to `cascade`.

Then check `head -c 2000 internal/wasbas/examples/cascade/expect.log` (the `counts` line runs about 1,500 bytes before the `wb_snd` keys):
- `"frames": 120`;
- `counts` include `wb_g3d.clear_world":2`, `wb_phys.add_body`, `wb_snd.load_sound":5` and `wb_snd.emit_sound`;
- `last` ends in the orbit frame's calls (`wb_g3d.render_world`, `wb_gfx.draw_text`, `wb_gfx.flip`).

On a failure, follow *Breaks and fixes* and rerun this step.

- [ ] **Step 11: Run the gallery tests**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '(?i)(TestDemos|TestDemoMeta|TestExamplesAPI|TestLoadDemoAssets)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)|/cascade'
```
Expected:
- `--- PASS: TestDemos/all/cascade`, `--- PASS: TestDemos`, `--- PASS: TestDemoMeta`, `--- PASS: TestExamplesAPI`, `--- PASS: TestLoadDemoAssets`, and `ok`;
- no `FAIL`.

- [ ] **Step 12: Node model run against the Go goldens**

```bash
npm run test:wasbas 2>&1 | tail -n 3
```
Expected: the last line reads `wasbas: <n> cases, <m> runs, 28 demos OK`. The count is 28 because `orrery` and `neoncity` still have no `main.bas`.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): Domino Cascade 3D showcase demo (P6 F3)" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/cascade/main.bas internal/wasbas/examples/cascade/layout.bas internal/wasbas/examples/cascade/scene.bas internal/wasbas/examples/cascade/impacts.bas internal/wasbas/examples/cascade/shots.bas internal/wasbas/examples/cascade/meta.json internal/wasbas/examples/cascade/expect.json internal/wasbas/examples/cascade/expect.out internal/wasbas/examples/cascade/expect.log
```
Expected:
- detect-changes reports PARTIAL because of foreign dirty files; note this in the report;
- the commit names ten paths.

**Review checklist** (coordinator, §10.5). Run the demo in the browser pane from the gallery copy, so `assets/` is uploaded. Wait for the run to start, then take screenshots at 3 s, 10 s and 25 s, plus one interaction.

| When | The screenshot should show |
|---|---|
| 3 s | **Crane, "I CRANE".** Black 76 px letterbox bars. "DOMINO CASCADE" and its subtitle (dominoes, 49 marbles, bodies, "one push") in the bottom bar. The controls hint in the top bar. The camera is low beside ramp A and rising, looking north-west into the low sun: the sun disc and its glare in the upper half, with no glare across the centre. The chrome ball on the ramp, or just striking the first black domino. The lamp on tower A glowing green. Long soft shadows running towards the camera over cream and taupe tiles that mirror the sky. Distant floor fading into warm haze. |
| 10 s | **Dolly, "II DOLLY".** Title and hint gone. The camera about 1.1 m up and outside the spiral's outer turn, gliding with the wave front. Rainbow dominoes topple one after another (amber, yellow or green bands by now), and the fallen ones lean in a tidy row. A faint warm dust haze trails the front. A brass splitter with an ivory ray peeling outward is in or near the frame. Sun-facing domino sides are bright, the shaded sides dark, and the shadows are long. |
| 25 s | **Orbit.** The bars are gone and the hint has just faded. The camera is about 22 m out and about 40° down, drifting slowly. Bottom right: "FALLEN n / 377" with n ≥ 250. Most of the spiral lies toppled as a rainbow swirl, with the three ivory rays fanned out. The floor's sun glare shows in the upper half. If the gong has rung (expected at about 24–30 s; physics timing varies): a golden flash with a spark fountain at the centre, and marbles streaming down ramp B from the lit tower on the left. |

**Interaction.** In the orbit, click a standing ivory fan domino at the end of a ray.
- Within one frame, a glass marble appears 2.4 m above the clicked point and falls.
- It gives a positional knock on impact and topples the domino, and FALLEN rises.
- Then press R: every domino stands again, the lamp is red, and at 1.5 s the steel ball rolls again while the camera stays in the orbit.

**Luminance targets.** Measure as the CR-C7 probe does: the HDR scene target, before bloom, as linear Rec. 709 luminance in a box of about 40 × 40 px.

| # | Region | Shot | Target |
|---|---|---|---|
| L1 | Sky 5–15° above the horizon, at least 25° to the side of the sun | 3 s | mean 0.4–1.6 |
| L2 | A sunlit cream tile in the foreground | 10 s | mean 0.18–0.45 |
| L3 | A cream tile inside a domino's long shadow | 10 s | mean 0.06–0.25, and at most 0.65 × L2 |
| L4 | The sun-facing side of a standing rainbow domino | 10 s | mean 0.15–0.6 |
| L5 | The green lamp (3 s); the gong flash or the lantern (finale) | 3 s / finale | max ≥ 2.5 / max ≥ 3, with a visible halo after bloom |

**Frame budget.** Press F at about 12 s and read the panel at about 25 s (§10.3):
- CPU avg ≤ 10 ms and p95 ≤ 16 ms;
- FRAME median ≤ 34 ms (1.1 × 31.2 ms in the pane);
- SOUNDS never above 12.

Check the console for script or WebGL errors and the frames for shadow acne. Clacks should pan with the camera, and the gong should sound deep.

**Polish levers for F6:**
- the light, in this order:
  1. `EXPOSURE` (scene.bas);
  2. `WorldEnvironment 1` → 0.6 if L3/L2 > 0.65 (washed-out shadows);
  3. key light 3.4;
  4. bloom 0.45;
- `EntityPBR floorE` (§10.4 fixes it at 0.2/0.25, so change it only with the user's consent);
- if over budget: `SHADOWMAP` 2048 → 1024, then fewer fan dominoes (`Fan` count 10 → 6);
- the dust colour and burst counts;
- the shot times in `shots.bas`.

**Polish folded in (F6, review loop 1-3, 2026-12-11).** The five File blocks above hold the demo after three coordinator review rounds (`C:/disposable/wasbas/p6/review/cascade-review-1.md` to `-3.md`, dry commits f4b676b06, cff5329d8, 668f550ba). Where the design notes above differ, the code wins:
- Crane: eye (-7, 0.5, 1.2) rising to (-6.6, 2.2, 1.0), aim (-9, 1, 3.6) to (-9, 0.5, 2.6); the sun stays 64-80 degrees off the view, tower A at the frame edge.
- Reveal ends at 18 m and 55 degrees (yaw -30); the orbit settles at 14 m and 28 degrees; its automatic drift keeps at least 60 degrees from the sun azimuth (`SUNKEEP`).
- Finale shot (`FinalePose`, `FinaleWeight`): on the gong hit the camera glides 1.5 s to a low view 5.5 m from the gong (tower B and ramp B behind it), holds, glides back; skipped or cancelled by a drag or zoom.
- Sun `SUNEL` 17; `EXPOSURE` 1.1; fog RGB(150, 140, 135) from 40 to 160 m.
- Floor: 256 px warm stone, base RGB(104, 90, 76), tiles 2 m, grout RGB(86, 74, 62); `EntityPBR 0.2, 0.25` unchanged.
- Brass RGB(214, 170, 90), metal 0.85, rough 0.35 (splitters, rails, caps); dominoes rough 0.28, lead-in 0.2; ramps on trestles, tower A a slim post, tower B on four legs with braces (visual parts are CopyEntity copies without bodies).
- Gong: hammered-brass face texture (`MakeGong`), torus rim, two bosses; flash RGB(255, 175, 70), emissive 1.2 + 3.8 x envelope (0.08 s attack, fade to 2.5 s).
- Dust 0.2 to 0.7 m, RGB(120, 104, 84) to RGB(40, 34, 28), life 1.4 s; sparks a 25 degree fountain at 7 m/s with gravity, 700 per s for 1.8 s, 0.06 to 0.015 m, gold to deep orange.
- Measured in the pane (rAF pumped at 60 Hz): CPU avg 3.8 to 10.5 ms, p95 5 to 13 ms, FRAME median 22 to 31 ms. L1 runs about 6.9 million steps (the floor and gong images are painted at start-up). The luminance gates L1-L5 stay advisory: the visual review superseded them.

### Task F4: `orrery`, the Brass Orrery demo

**Files:**
- Create in `internal/wasbas/examples/orrery/`:
  - `main.bas`: the loop, the opening cues, input, the 2D layer and the F panel;
  - `paint.bas`: the painters' LCG `Rand`, the value-noise field and the painted textures of the planets, the table and the window;
  - `room.bas`: the table, floor, walls, window and bookshelf;
  - `lights.bas`: the world settings, the key, rim and fill lights, the pendant lamp and the dust in the beam;
  - `orrery.bas`: the model, the pickable parts, speed and tick, chimes, the sun lamp and the pulse;
  - `rig.bas`: the 16 s opening and the orbit;
  - `meta.json` and `expect.json`.
- Created by `-update`: `orrery/expect.out` (empty) and `orrery/expect.log`.
- Modify: the `pendingDemos` line in `internal/wasbas/examples/examples_test.go` (F.2).
- Uses, unchanged since F2: `orrery/assets/{orrery.glb,tick.wav,chime.wav}`.
- Test: TestDemos (new goldens), TestDemoMeta, TestExamplesAPI, TestLoadDemoAssets, and `npm run test:wasbas`.

**Minimal tests** (§13): no new test code.
- TestDemos runs the demo at L1 and at L2 IDE-Run with chaos seed 1, and builds Debug, IDE-Run and Release.
- TestDemoMeta checks the folder, `meta.json`, the headers and the 300-line limit.
- `npm run test:wasbas` compares the Node model with the Go goldens.

**Design:**
- **Set.** It is night in a study. The orrery model (F.4) stands with its base on a round mahogany table whose top is the plane y = 0. The model sits at (0, 0.001, 0) so the two bottoms are not coplanar.
  - **Pendant lamp.** A brass shade (cone 0.36 × 0.22 m) hangs on a rod at (−0.6, 1.84, 0.4) and has a glowing diffuser disc under it. The spot key sits at y 1.82 and aims at (0, 0.2, 0).
  - **Room.** Four panelled walls, 6.5 m apart, rise from the floor at y −0.76. The north wall has a moonlit window (an emissive pane behind a dark frame and cross). The west wall has a walnut shelf with three boards of about 38 leather books each (six masters, the rest CopyEntity).
  - **Table texture.** `room.bas` paints a 128² mahogany image with SetPixel and turns it into a texture with `CreateTexture`. It tiles in both directions and is used with `TextureRepeat 2, 2`.
- **Opening** (`rig.bas`; Space or a click skips it):

  | Shot | Time | Camera |
  |---|---|---|
  | A Dolly | 0–5.5 s | Low at table level, from (1.55, 0.2, 1.25) in to (0.95, 0.3, 0.75). Aims at the sun. FOV 34. |
  | B Ride | 5.5–12 s | Rides 16 cm outside the Earth, at y 0.56 (7 cm above Jupiter's top). Looks across the inner orbits at the sun. FOV 40. |
  | C Crane | 12–16 s | Glides up to the orbit's start pose (yaw 35°, pitch 28°, 1.9 m), which is (0.962, 1.192, 1.374). |

  Cues in `main.bas`:
  - At 0.5 s the lamp clicks: `tick.wav` plays once at pitch 2.4 at the shade. The lamp then flickers up (smoothstep with random dips) and holds full from 1.2 s.
  - The sun wakes from 1.6 s to 3 s, with a low chime at pitch 0.5.
  - The clip winds up from speed 0 at 2 s. The tick loop starts at 4 s.
  - Unless a key has set the speed, the ride runs at a quarter speed and returns to 1× at 12 s. A skip during the slow ride also restores 1×.
- **Orbit.**
  - Drag turns the view and leaves a spin that decays within about a second.
  - Pitch is limited to 6–65°. Each wheel step zooms 12 %, within 0.5–3.2 m (0.14 m while following a part).
  - After 4 quiet seconds the view turns on its own at 6°/s.
  - A click without a drag runs `CameraPick`, then `PlanetOf`:
    - **On a part:** a chime at that part's pitch, an emissive pulse (luminance up to 1.5, fading over 1.2 s) and a card. The orbit centre glides to the part in 1 s and then follows it exactly through `EntityX/Y/Z(ball, True)`, and the distance eases to a close view.
    - **Elsewhere:** the centre returns to the orrery.
  - Chime pitches (G-major pentatonic): Sun 0.5, Mercury 2.0, Venus 1.667, Earth 1.5, Moon 2.5, Mars 1.25, Jupiter 1.0, Saturn 0.75.
- **Speed.**
  - Keys 1–3 set the target speed to ¼×, 1× or 4×, each with a short chime. At 1×, Mercury takes 3 s per orbit, the Earth 12 s and Saturn 120 s.
  - `Animate orr, 0, spd` eases towards the target. The same clip only changes its speed (`gfx3d-assets.js:245-276`).
  - A playing voice cannot change pitch, so `SetSpeed` restarts the tick loop with `StopSound` and then `EmitSound …, Sqr(v), True` (pitch 0.5, 1 or 2; Sqr comes from rtlib and is exact). F.3's "pitch follows the speed key" holds.
- **Picking** (F.4, `gfx3d.js:290-301`).
  - `CameraPick` returns the nearest registered ancestor.
  - The plan registers `FindChild(orr, n)` for Sun, Mercury, Venus, Earth, Moon, Mars, Jupiter and Saturn, and also each `<n>Ball` (needed for the glow and the positions). A click on a ball therefore returns the ball itself, and one on an arm or post returns the pivot. `PlanetOf` accepts either handle.
  - `MoonBall` wins over Earth.
  - `EntityEmissive` on a ball copies the loaded material first (`gfx3d-scene.js:392-408`), so a pulse on `EarthBall` does not light Jupiter and Saturn, which share `Painted`.
- **Sun lamp.**
  - A point light of 0.12 with range 0.8 m sits inside the emissive sun ball. It has no shadows; the ball's outer faces point away from it.
  - Mercury and Venus show clear day and night sides. The outer planets get a warm sun-side tint. This is the classic tellurion effect.
- **Dust.**
  - `UpdateDust` creates 260 motes per second at LCG points inside the beam: 10–90 % down its axis, within 0.7 × the cone radius at that depth.
  - The beam frame comes from `Vec3` `Normalized`/`Cross` (Sqr is exact), so the model log matches.
  - Each mote lives 9 s, drifts 1.2 cm/s in a random direction and sinks slowly. About 2,340 are alive at once (§10.4 asks for at least 2,000).
  - Mote look: start RGB(150,128,100) (luminance 0.23) to RGB(80,66,52); size 6 → 4 mm (about 3 px at 1.5 m).
- **Determinism.**
  - Sin and Cos feed only g3d arguments.
  - 2D arguments and branches use integers, the LCG, `DeltaTime` and the model-mode constants. `EntityX(…, True)` of a FindChild placeholder is the model's position in both Go and Node, and the ride shot falls back to (1, 0, 0) when it is 0.
  - Nothing is printed. Picking, the card and the following only run after a real click.

**Light math (CR-C7).** These are three 0.186's physical lights.
- Formulas:
  - A spot or point light at distance d gives irradiance E = I × c × cos θ / d², where c is the colour's linear luminance. A spot adds its cone falloff; a ranged light adds (1 − (d/r)⁴)².
  - Diffuse radiance: L = (1 − metalness) × ρ × E / π.
  - Hemisphere: L = ρ × I × mix(ground, sky, ½ + ½ n·up) / π.
  - `WorldSky` environment: diffuse adds ρ × k × the cosine-weighted dome radiance. A metal mirrors about F0 × k × the dome it faces.
- There is no measured exposure for interiors, so `EXPOSURE = 1.0` stays the one knob.
- Target (CR-C7): a lit surface of albedo 0.2–0.5 should sit at 0.1–0.4.

| Light | Setting | Colour (linear luminance) | Distance | Result |
|---|---|---|---|---|
| Key, spot, cone 30°, penumbra 0.45, shadow 1024 / 4 m | `KEYI = 10` | RGB(255,206,150), 0.676 | 1.5–2.1 m | E = 1.3 (dial, far side) to 3.0 (top of the sun). Albedo 0.3 gives 0.12–0.29; albedo 0.55 (Jupiter, Saturn, Moon) gives 0.23–0.53 at the facing point. |
| Rim, point at (0.8, 1.0, −0.8) | `RIMI = 3` | RGB(150,180,255), 0.463 | 0.8–1.7 m | E 0.5–2.2 face-on. Limbs of albedo 0.5 at cos ≈ 0.4: 0.03–0.14, about a quarter of the key. Saturn passes the window side at 0.36. |
| Fill, hemisphere | `FILLI = 1.2` | sky RGB(180,150,120) 0.329; ground RGB(40,28,20) 0.013 | none | ρ × 0.126 on up faces, ρ × 0.065 on side faces |
| Environment, `WorldSky` | `ENVI = 4` | top RGB(26,22,22) 0.0085; horizon RGB(70,52,40) 0.039; ground RGB(20,15,12) 0.005 | none | ρ × about 0.06 up, about 0.08 sideways. Brass (F0 luminance 0.43) mirrors about 0.07, so unlit brass stays dim gold. |
| Sun lamp, point, range 0.8 | `SUNI = 0.12` | RGB(255,180,100), 0.548 | 0.11–0.61 m | E: Mercury 5.4, Venus 2.3, Earth 0.88, Jupiter 0.25, Saturn 0.08. Sun-side L: Mercury 0.52 against 0.29 from the key, Venus 0.5. |

- **Why the default spot is too bright.** The default spot intensity of 60 is 6× the key. It would put albedo 0.5 at 0.7–2.9 and wash the brass and planets out.
- **Contrast.** Total fill is about ρ × 0.19 on up faces and ρ × 0.15 on side faces. The key-to-fill ratio is therefore 3:1 to 5:1: deep shadows that keep their detail. A shadowed albedo-0.5 surface sits at 0.07–0.09.
- **Brass glints.** A key glint on brass (GGX peak at roughness 0.34) reaches about 0.43 × 23.8 × E / 4 ≈ 6–8. It blooms as a sparkle; the high pass clamps the excess at 8.
- **Emissives** (bloom threshold 1.0, the night value from CR-C7; strength 0.4, radius 0.55):
  - sun RGB(255,190,110) × 3.5 = 2.07, plus the key on its top, so a subtle glow about 1.1–1.5 above the threshold;
  - lamp diffuser RGB(255,224,180) × 3 = 2.34;
  - window RGB(60,90,150) × 1.6 = 0.17 (no glow);
  - dial stars: GLB emissive 0.31 plus key, about 0.6–1.0 (at most a faint sparkle);
  - dial gold: emissive 0.19 plus key 0.3.
- **Haze.** `WorldFogDensity RGB(70,52,40), 0.1` is three's FogExp2 (`gfx3d-scene.js:489`). It adds 4 % at 2 m (the orrery stays clean), 9 % at 3 m and 18 % at 4.5 m. The walls dissolve into the dome's horizon tone.
- **Tone mapping.** ACES at exposure 1 maps 0.3 to about sRGB 164, 0.085 to about 77 and 0.02 to about 20. The result is a bright brass subject, a warm-brown table and a room close to black.

**Breaks and fixes:**
- No existing file breaks. Removing `orrery` from `pendingDemos` makes TestDemoMeta and TestDemos check the folder.
- "L1 compile (… no errors and no warnings)": fix exactly the reported line and report it.
  - WB3001: delete the variable.
  - WB3101: wrap the value in `CInt(...)`.
  - A rejected construct (for example a module-level `Dim x() As Double = {…}` or a multi-name `Public Dim`): use F3's fix, the form in `stargarden/main.bas` or `voxelflight/*.bas`.
  - A clash of a module name with a builtin (for example "Camera" exists in gfx.go:48, which is why the camera module is `rig`): rename the module and its `Import` lines.
- A runtime error in the model run:
  - error 53 means an asset name typo (the names are `assets/orrery.glb`, `assets/tick.wav` and `assets/chime.wav`);
  - error 5 means a light or emitter argument outside its range (contract B.9). Fix the argument.
  - Any decode error 73 belongs to F2 or C: stop and report.
- More than 20,000,000 L1 steps: set `max_steps` in `expect.json` to 1.5 × the logged steps, rounded up to a million.
- Node differs from the Go golden: a Sin/Cos result has reached a 2D argument or a branch. Restructure the code. Never edit a golden by hand.

- [ ] **Step 1: Pre-check and impact**

```bash
git status --short -- internal/wasbas/examples/orrery internal/wasbas/examples/examples_test.go
ls internal/wasbas/examples/orrery
ls internal/wasbas/examples/orrery/assets
git grep -n "var pendingDemos" -- internal/wasbas/examples/examples_test.go
```
Expected:
- `git status` prints nothing (F3 is committed);
- the first `ls` lists only `assets`;
- the second `ls` lists `chime.wav orrery.glb tick.wav`;
- grep shows `{"orrery": true, "neoncity": true}`.

Otherwise stop and report.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingDemos" --direction upstream --repo .
```
Expected: users only in `examples_test.go`, risk LOW. On HIGH or CRITICAL, stop. On UNKNOWN, confirm with:
```bash
git grep -n "pendingDemos" -- internal scripts
```
Expected: `examples_test.go` lines only.

- [ ] **Step 2: Create the paint and room modules**

File: `internal/wasbas/examples/orrery/paint.bas`
```basic
' paint.bas - the noise and palettes behind the textures, painted once at start-up from the demo's own
' LCG (Rand). Every pixel is integer arithmetic on lattice noise (no Sin, no Cos), so a run paints the
' same pixels everywhere: a 256 x 128 field of value noise feeds the planets, the table and the window.
Dim prng As Integer = 4417

' Rand is the painters' LCG: 0 .. span - 1.
Public Function Rand(span As Integer) As Integer
    prng = prng * 1103515245 + 12345
    Return ((prng \ 65536) And 32767) Mod span
End Function

Dim fld(32767) As Integer
Dim hf(8191) As Integer
Dim lat(960) As Integer
Dim sm(255) As Integer
Public Dim rt(1023) As Integer
Public Dim pr(255) As Integer
Public Dim pg(255) As Integer
Public Dim pb(255) As Integer
Dim jEnd() As Integer = {14, 34, 52, 68, 84, 108, 124, 146, 166, 186, 204, 226, 244, 255}
Dim jCol() As Integer = {RGB(170, 140, 110), RGB(214, 190, 150), RGB(176, 120, 78), RGB(228, 208, 170), RGB(150, 98, 64), RGB(232, 214, 178), RGB(190, 128, 84), RGB(236, 220, 186), RGB(160, 104, 68), RGB(222, 196, 154), RGB(178, 118, 76), RGB(226, 206, 166), RGB(170, 128, 96), RGB(140, 112, 92)}
Dim sEnd() As Integer = {20, 44, 62, 88, 110, 140, 164, 190, 214, 236, 255}
Dim sCol() As Integer = {RGB(190, 160, 112), RGB(224, 204, 154), RGB(204, 176, 124), RGB(238, 220, 172), RGB(196, 166, 114), RGB(226, 206, 158), RGB(208, 180, 128), RGB(236, 216, 168), RGB(198, 168, 116), RGB(222, 200, 150), RGB(186, 156, 108)}
Dim ready As Boolean

' Oct is one octave of 2-D value noise at the lattice from base, cell pixels apart (cells wrap in x).
Function Oct(base As Integer, cell As Integer, x As Integer, y As Integer) As Integer
    Dim gw As Integer = 256 \ cell + 1
    Dim s As Integer = 256 \ cell
    Dim fx As Integer = sm((x Mod cell) * s)
    Dim fy As Integer = sm((y Mod cell) * s)
    Dim p As Integer = base + (y \ cell) * gw + x \ cell
    Dim a As Integer = lat(p) + ((lat(p + 1) - lat(p)) * fx) \ 256
    Dim b As Integer = lat(p + gw) + ((lat(p + gw + 1) - lat(p + gw)) * fx) \ 256
    Return a + ((b - a) * fy) \ 256
End Function

' G1 is 1-D value noise at the lattice from base, cell pixels apart (x 0 .. 255).
Public Function G1(base As Integer, cell As Integer, x As Integer) As Integer
    Dim p As Integer = base + x \ cell
    Dim fx As Integer = sm((x Mod cell) * (256 \ cell))
    Return lat(p) + ((lat(p + 1) - lat(p)) * fx) \ 256
End Function

' Fl reads the field with both coordinates wrapped.
Public Function Fl(x As Integer, y As Integer) As Integer
    Return fld((y And 127) * 256 + (x And 255))
End Function

' Lattice fills the random lattice of one 2-D octave (cell 32, 16 or 8 pixels apart).
Sub Lattice(base As Integer, cell As Integer)
    Dim gw As Integer = 256 \ cell + 1
    Dim gh As Integer = 128 \ cell + 1
    Dim i, j As Integer
    For j = 0 To gh - 1
        For i = 0 To gw - 2
            lat(base + j * gw + i) = Rand(256)
        Next
        lat(base + j * gw + gw - 1) = lat(base + j * gw)
    Next
End Sub

Sub Lattice1(base As Integer, cell As Integer)
    Dim i As Integer
    For i = 0 To 256 \ cell - 1
        lat(base + i) = Rand(256)
    Next
    lat(base + 256 \ cell) = lat(base)
End Sub

' Prepare builds the tables once: the smoothstep table, the lattices, a table of random bytes (rt, for
' grain) and the field. The field is three octaves stretched about the middle (0 .. 255), computed on
' every second pixel and blended in between.
Public Sub Prepare()
    Dim i, x, y, xo, yo, a, b, c, d As Integer
    If ready Then Exit Sub
    ready = True
    For i = 0 To 255
        sm(i) = i * i * (768 - 2 * i) \ 65536
    Next
    Lattice 0, 32
    Lattice 45, 16
    Lattice 198, 8
    Lattice1 759, 32
    Lattice1 780, 8
    Lattice1 820, 2
    For i = 0 To 1023
        rt(i) = Rand(256)
    Next
    For y = 0 To 63
        For x = 0 To 127
            i = (Oct(0, 32, x * 2, y * 2) * 8 + Oct(45, 16, x * 2, y * 2) * 5 + Oct(198, 8, x * 2, y * 2) * 3) \ 16
            hf(y * 128 + x) = Max(0, Min(255, (i - 128) * 3 \ 2 + 128))
        Next
    Next
    For y = 0 To 127
        yo = y And 1
        For x = 0 To 255
            xo = x And 1
            i = (y \ 2) * 128
            a = hf(i + x \ 2)
            b = hf(i + ((x \ 2 + 1) And 127))
            i = Min(63, y \ 2 + 1) * 128
            c = hf(i + x \ 2)
            d = hf(i + ((x \ 2 + 1) And 127))
            fld(y * 256 + x) = (a * (2 - xo) * (2 - yo) + b * xo * (2 - yo) + c * (2 - xo) * yo + d * xo * yo) \ 4
        Next
    Next
End Sub

' Ramp fills palette entries i0 .. i1 with a straight blend of two colours.
Public Sub Ramp(i0 As Integer, i1 As Integer, r0 As Integer, g0 As Integer, b0 As Integer, r1 As Integer, g1 As Integer, b1 As Integer)
    Dim i As Integer
    Dim n As Integer = Max(1, i1 - i0)
    For i = i0 To i1
        pr(i) = r0 + (r1 - r0) * (i - i0) \ n
        pg(i) = g0 + (g1 - g0) * (i - i0) \ n
        pb(i) = b0 + (b1 - b0) * (i - i0) \ n
    Next
End Sub

' Bands fills the palette with flat bands (band k ends at ends(k)), then blurs the edges soft.
Sub Bands(ends() As Integer, cols() As Integer, n As Integer)
    Dim i, k, pass As Integer
    k = 0
    For i = 0 To 255
        If i > ends(k) AndAlso k < n - 1 Then k += 1
        pr(i) = (cols(k) \ 65536) And 255
        pg(i) = (cols(k) \ 256) And 255
        pb(i) = cols(k) And 255
    Next
    For pass = 1 To 3
        For i = 1 To 254
            pr(i) = (pr(i - 1) + 2 * pr(i) + pr(i + 1)) \ 4
            pg(i) = (pg(i - 1) + 2 * pg(i) + pg(i + 1)) \ 4
            pb(i) = (pb(i - 1) + 2 * pb(i) + pb(i + 1)) \ 4
        Next
    Next
End Sub

' Earth (256 x 128): deep to shallow ocean, green lowlands that turn brown and then dark on the
' highlands, ragged white caps and thin cloud streaks.
Public Function Earth() As Integer
    Dim img As Integer = CreateImage(256, 128)
    Dim x, y, n, c, r, g, b, a, cy As Integer
    Dim cx(255) As Integer
    For x = 0 To 255
        cx(x) = (x \ 3 + 90) And 255
    Next
    Ramp 0, 143, 14, 46, 112, 30, 78, 150
    Ramp 144, 148, 70, 150, 170, 190, 180, 120
    Ramp 149, 190, 46, 104, 48, 92, 122, 52
    Ramp 191, 225, 92, 122, 52, 126, 96, 60
    Ramp 226, 255, 126, 96, 60, 84, 70, 60
    For y = 0 To 127
        cy = ((y * 3 + 40) And 127) * 256
        For x = 0 To 255
            n = fld(y * 256 + x)
            r = pr(n)
            g = pg(n)
            b = pb(n)
            c = fld(cy + cx(x))
            If c > 168 Then
                a = Min(190, (c - 168) * 5)
                r += (240 - r) * a \ 256
                g += (242 - g) * a \ 256
                b += (246 - b) * a \ 256
            End If
            If (y < 20 OrElse y > 107) AndAlso (y + n \ 24 < 9 OrElse 127 - y + n \ 24 < 9) Then
                r = 236
                g = 240
                b = 246
            End If
            SetPixel img, x, y, RGB(r, g, b)
        Next
    Next
    Return CreateTexture(img)
End Function

' Jupiter (256 x 128): cream, tan and rust bands whose edges are pushed about by the noise, and the
' Great Red Spot.
Public Function Jupiter() As Integer
    Dim img As Integer = CreateImage(256, 128)
    Dim x, y, n, m, yy, j, e, f, t, r, g, b, sr, dy As Integer
    Dim dx(255) As Integer
    For x = 0 To 255
        dx(x) = (x - 176) * (x - 176) * 144
    Next
    Bands jEnd, jCol, 14
    For y = 0 To 127
        dy = (y - 84) * (y - 84) * 676
        For x = 0 To 255
            n = fld(y * 256 + (x \ 2))
            m = rt((x * 5 + y * 29) And 1023)
            yy = Max(0, Min(255, y * 2 + (n - 128) \ 4 + (m - 128) \ 20))
            j = (m - 128) \ 14
            r = pr(yy) + j
            g = pg(yy) + j
            b = pb(yy) + j
            e = dx(x) + dy
            If e <= 97344 Then
                f = e * 255 \ 97344
                sr = (m - 128) \ 8
                t = 256
                If f > 200 Then t = (255 - f) * 256 \ 55
                r += (160 + 54 * f \ 255 + sr - r) * t \ 256
                g += (54 + 78 * f \ 255 + sr - g) * t \ 256
                b += (30 + 62 * f \ 255 + sr - b) * t \ 256
            End If
            SetPixel img, x, y, RGB(r, g, b)
        Next
    Next
    Return CreateTexture(img)
End Function

' Saturn (128 x 64): pale gold bands with only a little turbulence.
Public Function Saturn() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, yy, j As Integer
    Bands sEnd, sCol, 11
    For y = 0 To 63
        For x = 0 To 127
            yy = Max(0, Min(255, y * 4 + (fld(y * 512 + x * 2) - 128) \ 12))
            j = (rt((x * 5 + y * 29) And 1023) - 128) \ 18
            SetPixel img, x, y, RGB(pr(yy) + j, pg(yy) + j, pb(yy) + j)
        Next
    Next
    Return CreateTexture(img)
End Function
```

File: `internal/wasbas/examples/orrery/room.bas`
```basic
' room.bas - the study around the orrery: a round mahogany table under the lamp, a dark floor,
' panelled walls, a moonlit window in the north wall and a bookshelf on the west wall. The books'
' sizes and colours come from the demo's own LCG, so every run builds the same room.

Import paint

Public Dim rng As Integer = 1874
Dim bookMaster(5) As Integer
Dim leather() As Integer = {RGB(112, 30, 28), RGB(36, 72, 46), RGB(34, 42, 80), RGB(150, 104, 60), RGB(30, 28, 26), RGB(168, 132, 52)}
Dim walnut As Integer = RGB(70, 46, 32)
Dim darkWood As Integer = RGB(26, 20, 16)

' NextRandom is the demo's own LCG (no Rnd): 0 .. span - 1.
Public Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' Ease is smoothstep on u clamped to 0..1.
Public Function Ease(u As Double) As Double
    Dim v As Double = Max(0.0, Min(1.0, u))
    Return v * v * (3 - 2 * v)
End Function

' Box makes a cube sx x sy x sz centred at x, y, z with colour c and roughness rough.
Function Box(x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double, c As Integer, rough As Double) As Integer
    Dim e As Integer = CreateCube()
    ScaleEntity e, sx, sy, sz
    PositionEntity e, x, y, z
    EntityColor e, c
    EntityPBR e, 0, rough
    Return e
End Function

Dim gr(255) As Integer
' PaintTable paints the 256 x 64 mahogany: long grain along x that sways with y, a faint figure from a
' second, skewed read of the grain and fine fibres, from RGB(70, 28, 16) to RGB(118, 50, 28). It tiles.
Function PaintTable() As Integer
    Dim img As Integer = CreateImage(256, 64)
    Dim x, y, t, f, sway As Integer
    Prepare
    For x = 0 To 255
        gr(x) = Max(0, Min(255, ((G1(759, 32, x) * 4 + G1(780, 8, x) * 3 + G1(820, 2, x) * 3) \ 10 - 128) * 2 + 128))
    Next
    Ramp 0, 255, 70, 28, 16, 118, 50, 28
    For y = 0 To 63
        sway = G1(759, 32, y * 4) \ 6
        For x = 0 To 255
            t = (gr((x + sway) And 255) * 5 + gr((x \ 3 + y) And 255) * 3) \ 8
            f = rt((x * 7 + y * 13) And 1023) \ 32
            SetPixel img, x, y, RGB(pr(t) - f, pg(t) - f \ 2, pb(t) - f \ 3)
        Next
    Next
    Return CreateTexture(img)
End Function

' PaintWindow paints the night in the window pane (128 x 192, top row first): a navy gradient, a few
' stars and a pale moon in the upper left pane. The pane's emissive intensity sets the brightness.
Function PaintWindow() As Integer
    Dim img As Integer = CreateImage(128, 192)
    Dim x, y, k, v, d, dx, dy, tone As Integer
    For y = 0 To 191
        For x = 0 To 127
            SetPixel img, x, y, RGB(6 + 16 * y \ 191, 10 + 24 * y \ 191, 30 + 40 * y \ 191)
        Next
    Next
    For k = 1 To 40
        x = Rand(128)
        y = Rand(192)
        v = 200 + Rand(56)
        SetPixel img, x, y, RGB(v, v, v)
    Next
    For dy = -11 To 11
        For dx = -11 To 11
            d = dx * dx + dy * dy
            If d <= 121 Then
                tone = 244 - (dx + dy) \ 3
                SetPixel img, 32 + dx, 36 + dy, RGB(tone, tone - 6, tone - 24)
            End If
        Next
    Next
    Return CreateTexture(img)
End Function

' BuildTable: a round top 2.2 m across whose surface is y = 0 (the orrery stands on it), a brass band
' under its edge, a pedestal, and a foot on the floor at y = -0.76.
Sub BuildTable()
    Dim tex As Integer = PaintTable()
    Dim e As Integer
    TextureRepeat tex, 2, 1
    e = CreateCylinder(72)
    ScaleEntity e, 2.2, 0.05, 2.2
    PositionEntity e, 0, -0.025, 0
    EntityTexture e, tex
    EntityPBR e, 0, 0.3
    e = CreateCylinder(72)
    ScaleEntity e, 2.23, 0.016, 2.23
    PositionEntity e, 0, -0.06, 0
    EntityColor e, RGB(226, 178, 92)
    EntityPBR e, 1, 0.3
    e = CreateCylinder(32)
    ScaleEntity e, 0.2, 0.64, 0.2
    PositionEntity e, 0, -0.4, 0
    EntityTexture e, tex
    e = CreateCylinder(40)
    ScaleEntity e, 0.9, 0.06, 0.9
    PositionEntity e, 0, -0.729, 0
    EntityTexture e, tex
End Sub

' BuildShelf: walnut uprights and four boards on the west wall; the lower three hold leather books of
' six colours, about 38 a board with a gap now and then. One book of each colour is made; the others
' are copies that share its paint.
Sub BuildShelf()
    Dim e, b, s As Integer
    Dim y, z, w, h As Double
    For b = 0 To 5
        bookMaster(b) = 0
    Next
    e = Box(-3.04, 0.6, -1.36, 0.32, 2.72, 0.05, walnut, 0.6)
    e = Box(-3.04, 0.6, 1.36, 0.32, 2.72, 0.05, walnut, 0.6)
    For s = 0 To 3
        y = -0.3 + 0.6 * s
        e = Box(-3.04, y - 0.015, 0, 0.32, 0.03, 2.67, walnut, 0.6)
        z = -1.31
        Do While s < 3 AndAlso z < 1.26
            w = 0.04 + NextRandom(36) / 1000
            h = 0.2 + NextRandom(14) / 100
            b = NextRandom(6)
            If NextRandom(12) = 0 Then
                z += 0.07
            Else
                If bookMaster(b) = 0 Then
                    e = Box(0, 0, 0, 1, 1, 1, leather(b), 0.75)
                    bookMaster(b) = e
                Else
                    e = CopyEntity(bookMaster(b))
                End If
                ScaleEntity e, 0.21, h, w
                PositionEntity e, -3.08, y + h / 2 + 0.001, z + w / 2
                z += w + 0.004
            End If
        Loop
    Next
End Sub

' BuildRoom builds the table, the floor, four walls 6.5 m apart up to 2.9 m, the window with its
' frame and cross (a pane lit by the night outside, luminance 0.17), and the shelf.
Public Sub BuildRoom()
    Dim e As Integer
    Dim wall As Integer = RGB(110, 84, 62)
    BuildTable
    e = CreatePlane()
    ScaleEntity e, 6.5, 1, 6.5
    PositionEntity e, 0, -0.76, 0
    EntityColor e, RGB(54, 40, 32)
    EntityPBR e, 0, 0.5
    EntityShadow e, False, True
    e = Box(0, 1.07, -3.25, 6.6, 3.66, 0.1, wall, 0.8)
    e = Box(0, 1.07, 3.25, 6.6, 3.66, 0.1, wall, 0.8)
    e = Box(-3.25, 1.07, 0, 0.1, 3.66, 6.6, wall, 0.8)
    e = Box(3.25, 1.07, 0, 0.1, 3.66, 6.6, wall, 0.8)
    e = Box(0.9, 1.0, -3.19, 1.4, 2.0, 0.02, RGB(20, 28, 44), 0.2)
    EntityTexture e, PaintWindow(), "emissive"
    EntityEmissive e, RGB(255, 255, 255), 1.2
    e = Box(0.9, 2.02, -3.17, 1.56, 0.08, 0.04, darkWood, 0.5)
    e = Box(0.9, -0.02, -3.17, 1.56, 0.08, 0.04, darkWood, 0.5)
    e = Box(0.16, 1.0, -3.17, 0.08, 2.12, 0.04, darkWood, 0.5)
    e = Box(1.64, 1.0, -3.17, 0.08, 2.12, 0.04, darkWood, 0.5)
    e = Box(0.9, 1.0, -3.165, 0.04, 2.0, 0.03, darkWood, 0.5)
    e = Box(0.9, 1.3, -3.165, 1.4, 0.04, 0.03, darkWood, 0.5)
    BuildShelf
End Sub
```

- [ ] **Step 3: Create the lights module**

File: `internal/wasbas/examples/orrery/lights.bas`
```basic
' lights.bas - light and air of the study, sized with the CR-C7 light math (radiance = albedo / pi x
' irradiance; a spot or point light gives intensity x colour luminance x cos / d squared): a warm spot
' key in the pendant lamp with soft shadows, a cool point rim from the window, a warm hemisphere fill,
' a dim panelled room as the environment, haze, bloom, and dust motes drifting in the lamp's beam
Import room

' EXPOSURE is the one exposure knob (CR-C7); the screenshot review tunes it.
Public Const EXPOSURE = 1.0
Public Const KEYI = 10.0
Public Const RIMI = 3.0
Public Const FILLI = 1.2
Public Const ENVI = 4.0
Public Const LAMPX = -0.6
Public Const LAMPY = 1.84
Public Const LAMPZ = 0.4
Const MOTES = 260
Const CONE = 23
Public Dim keyLight, rimLight, fillLight, shade, diffuser, dust, spawned As Integer
Dim keyCol As Integer = RGB(255, 206, 150)
Dim ax, ay, az, p1x, p1y, p1z, p2x, p2y, p2z, beam, debt As Double

' BuildLights sets the world's light and air and builds the pendant lamp, dark until SetLamp. Key:
' a spot of 10 at 1.5-2.1 m gives the orrery an irradiance of 1.3-3.0; rim: a point of 3 at 0.8-1.7 m;
' fill: a hemisphere of 1.2 plus a WorldSky room (horizon luminance 0.039) at environment 4.
Public Sub BuildLights()
    Dim e As Integer
    Dim a, p1, p2 As Vec3
    WorldSky RGB(26, 22, 22), RGB(70, 52, 40), RGB(20, 15, 12)
    WorldEnvironment ENVI
    WorldExposure EXPOSURE
    WorldShadows True
    WorldFogDensity RGB(70, 52, 40), 0.1
    WorldBloom 0.4, 0.4, 1.0
    keyLight = CreateLight("spot", keyCol, 0)
    PositionEntity keyLight, LAMPX, LAMPY - 0.02, LAMPZ
    LookAt keyLight, 0, 0.2, 0
    LightCone keyLight, CONE, 0.5
    LightShadow keyLight, True, 1024, 4
    rimLight = CreateLight("point", RGB(150, 180, 255), RIMI)
    PositionEntity rimLight, 0.8, 1.0, -0.8
    fillLight = CreateLight("hemisphere", RGB(180, 150, 120), FILLI)
    LightColor fillLight, RGB(180, 150, 120), FILLI, RGB(40, 28, 20)
    shade = CreateCone(40)
    ScaleEntity shade, 0.36, 0.22, 0.36
    PositionEntity shade, LAMPX, LAMPY + 0.11, LAMPZ
    EntityColor shade, RGB(226, 178, 92)
    EntityPBR shade, 1, 0.3
    EntityShadow shade, False, False
    e = CreateCylinder(12)
    ScaleEntity e, 0.012, 1.0, 0.012
    PositionEntity e, LAMPX, LAMPY + 0.72, LAMPZ
    EntityColor e, RGB(226, 178, 92)
    EntityPBR e, 1, 0.3
    EntityShadow e, False, False
    diffuser = CreateCylinder(40)
    ScaleEntity diffuser, 0.32, 0.006, 0.32
    PositionEntity diffuser, LAMPX, LAMPY - 0.005, LAMPZ
    EntityColor diffuser, RGB(90, 80, 66)
    EntityShadow diffuser, False, False
    SetLamp 0
    ' The beam for the dust: its axis from the key light to the aim point and two unit vectors across it.
    a = Vec3(-LAMPX, 0.2 - (LAMPY - 0.02), -LAMPZ)
    beam = a.Length()
    a = a.Normalized()
    p1 = a.Cross(Vec3(0, 1, 0)).Normalized()
    p2 = a.Cross(p1)
    ax = a.X
    ay = a.Y
    az = a.Z
    p1x = p1.X
    p1y = p1.Y
    p1z = p1.Z
    p2x = p2.X
    p2y = p2.Y
    p2z = p2.Z
    dust = CreateEmitter(3000)
    EmitterRate dust, 0, 9
    EmitterMotion dust, 0.012, 180, 0.003, -0.004, 0.002
    EmitterLook dust, RGB(150, 128, 100), RGB(80, 66, 52), 0.006, 0.004
    debt = 0
    spawned = 0
End Sub

' SetLamp sets the pendant lamp to level f (0-1): the key light and the diffuser's glow (luminance
' 0.78 x 3 = 2.34 at full, a bright halo over the bloom threshold 1).
Public Sub SetLamp(f As Double)
    LightColor keyLight, keyCol, KEYI * f
    EntityEmissive diffuser, RGB(255, 224, 180), 3 * f
End Sub

' UpdateDust lets MOTES motes a second appear at random points of the beam (10-90 % down its axis,
' inside 0.7 of its radius there, tan 23 = 0.424); each drifts for 9 s, so about 2,340 float at once.
Public Sub UpdateDust(dt As Double)
    Dim t, r, u, v As Double
    debt += dt * MOTES
    Do While debt >= 1
        debt -= 1
        t = (100 + NextRandom(800)) / 1000 * beam
        r = t * 0.424 * 0.7
        u = (NextRandom(2001) - 1000) / 1000 * r
        v = (NextRandom(2001) - 1000) / 1000 * r
        PositionEntity dust, LAMPX + ax * t + p1x * u + p2x * v, LAMPY - 0.02 + ay * t + p1y * u + p2y * v, LAMPZ + az * t + p1z * u + p2z * v
        EmitBurst dust, 1
        spawned += 1
    Loop
End Sub
```

- [ ] **Step 4: Create the orrery module**

File: `internal/wasbas/examples/orrery/orrery.bas`
```basic
' orrery.bas - the brass orrery: the generated model (Part F contract F.4) with its clip "Orbit", the
' eight parts a click can pick by their FindChild names, the clockwork's speed and its looping tick,
' the chimes, the sun's glow with the small lamp inside it that lights the planets' day sides, and the
' pulse of light on a picked planet
Import lights
Import paint

Public Const PLANETS = 8
Public Dim orr, sunLight As Integer
Public Dim speedIx As Integer = 1
Public Dim userSpeed As Boolean
Dim pivH(7) As Integer
Dim ballH(7) As Integer
Dim pivNames() As String = {"Sun", "Mercury", "Venus", "Earth", "Moon", "Mars", "Jupiter", "Saturn"}
Dim pitches() As Double = {0.5, 2.0, 1.6667, 1.5, 2.5, 1.25, 1.0, 0.75}
Dim speeds() As Double = {0.25, 1.0, 4.0}
Dim sTick, sChime As Integer
Dim pulseI As Integer = -1
Dim spd, spdT, pulseT, sunLevel As Double
Dim ticking As Boolean
Const SUNI = 0.12
Public Const SUNPEAK = 2.4
Dim skinH(7) As Integer

' Mars (128 x 64): rust with dark maria in the low parts of the field and a small white cap at each pole.
Function Mars() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, n, j, r, g, b As Integer
    Ramp 0, 96, 70, 38, 30, 112, 58, 40
    Ramp 97, 255, 150, 70, 40, 208, 122, 78
    For y = 0 To 63
        For x = 0 To 127
            n = Fl(x * 2, y * 2)
            j = (rt((x * 5 + y * 29) And 1023) - 128) \ 12
            r = pr(n) + j
            g = pg(n) + j
            b = pb(n) + j
            If y + n \ 80 < 3 OrElse 63 - y + n \ 80 < 2 Then
                r = 238
                g = 240
                b = 244
            End If
            SetPixel img, x, y, RGB(r, g, b)
        Next
    Next
    Return CreateTexture(img)
End Function

' Venus (128 x 64): pale yellow swirls, two sheared copies of the field laid across each other.
Function Venus() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, n As Integer
    Ramp 0, 255, 196, 164, 96, 242, 224, 164
    For y = 0 To 63
        For x = 0 To 127
            n = (Fl(x * 2 + y * 2, y * 2) + Fl(x * 4 - y * 2, y * 4 + 31)) \ 2
            SetPixel img, x, y, RGB(pr(n), pg(n), pb(n))
        Next
    Next
    Return CreateTexture(img)
End Function

' Craters stamps count craters of radius 1-3 on a 128 x 64 image, the bright rim only on the sun side (upper left): a dark floor and a bright one-pixel rim.
Sub Craters(img As Integer, count As Integer, floorC As Integer, rimC As Integer)
    Dim k, cx, cy, rad, x, y, d As Integer
    For k = 1 To count
        cx = Rand(128)
        cy = 3 + Rand(58)
        rad = 1 + Rand(3)
        For y = Max(0, cy - rad - 1) To Min(63, cy + rad + 1)
            For x = Max(0, cx - rad - 1) To Min(127, cx + rad + 1)
                d = (x - cx) * (x - cx) + (y - cy) * (y - cy)
                If d <= rad * rad Then
                    SetPixel img, x, y, floorC
                ElseIf d <= (rad + 1) * (rad + 1) AndAlso x + y <= cx + cy Then
                    SetPixel img, x, y, rimC
                End If
            Next
        Next
    Next
End Sub

' Rock paints Mercury (moon = False) or the Moon (128 x 64): grey ground, with dark maria on the Moon, then craters.
Function Rock(moon As Boolean) As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, n As Integer
    If moon Then
        Ramp 0, 110, 84, 82, 80, 112, 108, 102
        Ramp 111, 255, 138, 134, 126, 172, 168, 158
    Else
        Ramp 0, 255, 112, 104, 96, 152, 142, 130
    End If
    For y = 0 To 63
        For x = 0 To 127
            n = Fl(x * 2, y * 2)
            SetPixel img, x, y, RGB(pr(n), pg(n), pb(n))
        Next
    Next
    If moon Then Craters img, 90, RGB(98, 94, 88), RGB(206, 200, 188) Else Craters img, 120, RGB(86, 78, 70), RGB(200, 190, 174)
    Return CreateTexture(img)
End Function

' Sun (128 x 64) paints the emissive map: granules, the field with a grain of random bytes, between amber and almost white.
Function Sun() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, n As Integer
    Ramp 0, 255, 222, 200, 170, 255, 255, 255
    For y = 0 To 63
        For x = 0 To 127
            n = Max(0, Min(255, (Fl(x * 2, y * 2) * 3 + rt((x * 37 + y * 101) And 1023) * 5) \ 8 * 2 - 100))
            SetPixel img, x, y, RGB(pr(n), pg(n), pb(n))
        Next
    Next
    Return CreateTexture(img)
End Function

' PaintPlanet returns the texture of part i (0 the Sun .. 7 Saturn).
Function PaintPlanet(i As Integer) As Integer
    Prepare
    Select Case i
        Case 0
            Return Sun()
        Case 1
            Return Rock(False)
        Case 2
            Return Venus()
        Case 3
            Return Earth()
        Case 4
            Return Rock(True)
        Case 5
            Return Mars()
        Case 6
            Return Jupiter()
    End Select
    Return Saturn()
End Function

' Skin paints part i (the ball's alpha and shadow are set before the skin is parented, because those calls reach the whole subtree). Earth, Jupiter and Saturn carry vertex colours in the model, which would multiply any
' texture, so each gets a sphere of its own over its ball (the ball turns invisible but stays the pick
' target). The Sun's texture is its emissive map; the others are the ball's own colour map.
Sub Skin(i As Integer)
    Dim tex As Integer = PaintPlanet(i)
    Dim e As Integer
    skinH(i) = ballH(i)
    If i = 0 Then
        EntityTexture ballH(0), tex, "emissive"
    ElseIf i = 3 OrElse i >= 6 Then
        EntityAlpha ballH(i), 0
        EntityShadow ballH(i), False, False
        e = CreateSphere(48)
        ScaleEntity e, 2, 2, 2
        EntityParent e, ballH(i), False
        EntityTexture e, tex
        EntityPBR e, 0, 0.55
        EntityPickable e, False
        skinH(i) = e
    Else
        EntityTexture ballH(i), tex
        EntityColor ballH(i), RGB(255, 255, 255)
    End If
End Sub

' BuildOrrery loads the two sounds and the model, finds the eight pickable parts (the Sun, the
' planets' pivots and the Moon) and their balls, puts the small lamp into the sun, and starts the
' clip at speed 0, which holds its first pose.
Public Sub BuildOrrery()
    Dim i As Integer
    sTick = LoadSound("assets/tick.wav")
    sChime = LoadSound("assets/chime.wav")
    orr = LoadMesh("assets/orrery.glb")
    PositionEntity orr, 0, 0.001, 0
    For i = 0 To PLANETS - 1
        pivH(i) = FindChild(orr, pivNames(i))
        ballH(i) = FindChild(orr, pivNames(i) & "Ball")
        Skin i
    Next
    sunLight = CreateLight("point", RGB(255, 180, 100), 0)
    PositionEntity sunLight, 0, 0.441, 0
    LightRange sunLight, 0.8
    SunGlow 0
    Animate orr, 0, 0
End Sub

' SunGlow lights the sun to level f (0-1): amber emissive RGB(255,170,80) x 2.4 under the granule map
' (a saturated amber; above about 3 ACES turns it cream) and the lamp inside it at 0.12.
Public Sub SunGlow(f As Double)
    sunLevel = SUNPEAK * f
    EntityEmissive ballH(0), RGB(255, 170, 80), sunLevel
    LightColor sunLight, RGB(255, 180, 100), SUNI * f
End Sub

' LampClick is the lamp's pull switch: the tick played once and fast at the shade.
Public Sub LampClick()
    EmitSound sTick, shade, 0.9, 2.4
End Sub

' WakeChime is the low chime as the sun wakes.
Public Sub WakeChime()
    EmitSound sChime, ballH(0), 0.8, 0.5
End Sub

' SetSpeed sets the clockwork's target speed. A playing voice keeps its pitch, so the tick loop starts
' again at the new speed's pitch (Sqr: a quarter speed ticks an octave lower, 4x an octave higher).
Public Sub SetSpeed(v As Double)
    spdT = v
    If ticking Then
        StopSound sTick
        EmitSound sTick, orr, 0.55, Sqr(v), True
    End If
End Sub

' StartTick starts the looping tick at the orrery.
Public Sub StartTick()
    ticking = True
    EmitSound sTick, orr, 0.55, Sqr(spdT), True
End Sub

' SpeedKey: keys 1-3 choose a quarter, normal or four times speed, with a short chime.
Public Sub SpeedKey(i As Integer)
    speedIx = i
    userSpeed = True
    SetSpeed speeds(i)
    EmitSound sChime, orr, 0.35, 0.75 + 0.375 * i
End Sub

' Glow sets the extra glow v of part i; the sun keeps its own glow under it.
Sub Glow(i As Integer, v As Double)
    If i = 0 Then
        EntityEmissive ballH(0), RGB(255, 170, 80), sunLevel + v
    Else
        EntityEmissive skinH(i), RGB(255, 220, 170), v
    End If
End Sub

' UpdateClock eases the clip's speed to the target (Animate with the same clip only changes its
' speed) and fades a picked part's pulse over 1.2 s.
Public Sub UpdateClock(dt As Double)
    Dim u As Double
    If spd <> spdT Then
        spd += (spdT - spd) * Min(1.0, dt * 2.2)
        If Abs(spdT - spd) < 0.002 Then spd = spdT
        Animate orr, 0, spd
    End If
    If pulseI >= 0 Then
        pulseT += dt
        u = Max(0.0, 1 - pulseT / 1.2)
        Glow pulseI, 2 * u * u
        If u = 0 Then pulseI = -1
    End If
End Sub

' PickPlanet chimes part i at its pitch and lets it pulse (luminance up to 1.5 over its own light).
Public Sub PickPlanet(i As Integer)
    EmitSound sChime, ballH(i), 0.9, pitches(i)
    If pulseI >= 0 AndAlso pulseI <> i Then Glow pulseI, 0
    pulseI = i
    pulseT = 0
End Sub

' PlanetOf returns the part (0 the Sun .. 7 Saturn) that a CameraPick handle belongs to, or -1. A
' click finds the nearest named ancestor, so a ball, an arm or a post all count.
Public Function PlanetOf(h As Integer) As Integer
    Dim i As Integer
    For i = 0 To PLANETS - 1
        If h = pivH(i) OrElse h = ballH(i) Then Return i
    Next
    Return -1
End Function

' PlanetPos is where part i's ball is now, in the world.
Public Function PlanetPos(i As Integer) As Vec3
    Return Vec3(EntityX(ballH(i), True), EntityY(ballH(i), True), EntityZ(ballH(i), True))
End Function
```

- [ ] **Step 5: Create the camera module**

File: `internal/wasbas/examples/orrery/rig.bas`
```basic
' rig.bas - the camera: a 16 s opening (a low dolly-in while the lamp flickers on and the sun wakes,
' a slow-motion ride beside the Earth, a crane up to the orbit), then an orbit with inertia, wheel
' zoom, limits and an idle auto-turn. A picked part becomes the centre of the orbit.
Import room
Import orrery

Public Const OPENING = 16
Const D2R = 0.0174532925199433
Const SINY = 0.573576436351046
Const COSY = 0.819152044288992
Const ORBR = 1.6776
Public Dim cam As Integer
Public Dim orbit As Boolean
Public Dim focus As Integer = -1
Dim shot As Integer = -1
Dim ex, ey, ez, tx, ty, tz, rx, ry, rz, qx, qy, qz As Double
Dim yaw, pit, dist, distT, vy, vp, idle, blend As Double
Dim cx, cy, cz, bx, by, bz As Double
Dim focusDist() As Double = {0.62, 0.22, 0.26, 0.3, 0.2, 0.26, 0.45, 0.5}

' MakeCamera makes the camera; the positional sounds are heard from it.
Public Sub MakeCamera()
    cam = CreateCamera(34)
    CameraRange cam, 0.02, 40
    SoundListener cam
End Sub

' Centre is where the orbit looks: the followed part, else the middle of the orrery.
Function Centre() As Vec3
    If focus >= 0 Then Return PlanetPos(focus)
    Return Vec3(0, 0.3, 0)
End Function

' StartOrbit takes over at the crane's end pose (yaw 35, pitch 28, 1.9 m out). With drift the idle
' auto-turn starts at once; after a skip it waits for four quiet seconds.
Public Sub StartOrbit(drift As Boolean)
    orbit = True
    yaw = 35
    pit = 28
    dist = 1.9
    distT = 1.9
    vy = 0
    vp = 0
    blend = 1
    idle = 0
    If drift Then idle = 4
End Sub

' SetFocus makes part i (or -1, the whole orrery) the centre: the centre glides there in one second
' and then follows it exactly, and the distance eases to a close view of it.
Public Sub SetFocus(i As Integer)
    focus = i
    bx = cx
    by = cy
    bz = cz
    blend = 0
    idle = 0
    If i >= 0 Then distT = focusDist(i) Else distT = 1.9
End Sub

' OrbitInput: while held, a drag of dx, dy pixels turns the view and sets the spin it leaves behind;
' each wheel step zooms by 12 % within 0.5-3.2 m (0.14 m when following a part).
Public Sub OrbitInput(dx As Integer, dy As Integer, wheel As Integer, held As Boolean, dt As Double)
    Dim lo As Double = 0.5
    If focus >= 0 Then lo = 0.14
    If held Then
        vy = -dx * 0.25 / Max(0.008, dt)
        vp = dy * 0.2 / Max(0.008, dt)
        idle = 0
    End If
    If wheel <> 0 Then
        distT = Max(lo, Min(3.2, distT * (1 + 0.12 * wheel)))
        idle = 0
    End If
End Sub

' OrbitCamera turns by the spin, which dies away within about a second; after four quiet seconds the
' view turns on its own at 6 degrees a second. The pitch stays within 6-65 degrees.
Sub OrbitCamera(dt As Double)
    Dim k As Double = Min(1.0, dt * 2.5)
    Dim p As Vec3 = Centre()
    Dim c, u As Double
    idle += dt
    yaw += vy * dt
    pit = Max(6.0, Min(65.0, pit + vp * dt))
    vp -= vp * k
    If idle > 4 Then
        vy += (6 - vy) * Min(1.0, dt * 0.8)
    Else
        vy -= vy * k
    End If
    blend = Min(1.0, blend + dt)
    u = Ease(blend)
    cx = bx + (p.X - bx) * u
    cy = by + (p.Y - by) * u
    cz = bz + (p.Z - bz) * u
    dist += (distT - dist) * Min(1.0, dt * 4)
    c = Cos(pit * D2R) * dist
    PositionEntity cam, cx + Sin(yaw * D2R) * c, cy + Sin(pit * D2R) * dist, cz + Cos(yaw * D2R) * c
    LookAt cam, cx, cy, cz
    CameraFOV cam, 42
End Sub

' UpdateCamera places the camera for show time st: the opening's three shots, then the orbit. A new
' shot is a cut (the crane glides on from the ride); within a shot the eye and the aim ease along.
Public Sub UpdateCamera(st As Double, dt As Double)
    Dim s As Integer = 2
    Dim u, k, fov, h0, hx, hz, h1 As Double
    Dim p, d, eye, aim As Vec3
    If orbit Then
        OrbitCamera dt
        Exit Sub
    End If
    If st < 12 Then s = 1
    If st < 5.5 Then s = 0
    Select Case s
        Case 0
            u = Ease(st / 5.5)
            eye = Vec3(1.55 - 0.6 * u, 0.2 + 0.1 * u, 1.25 - 0.5 * u)
            aim = Vec3(0, 0.36 + 0.06 * u, 0)
            fov = 34
        Case 1
            p = PlanetPos(3)
            d = Vec3(p.X, 0, p.Z)
            If d.Length() < 0.01 Then d = Vec3(1, 0, 0) Else d = d.Normalized()
            eye = Vec3(p.X - d.Z * 0.22 + d.X * 0.04, 0.58, p.Z + d.X * 0.22 + d.Z * 0.04)
            aim = Vec3(p.X, 0.43, p.Z)
            fov = 44
        Case 2
            u = Ease((st - 12) / 4)
            h0 = Sqr(rx * rx + rz * rz)
            hx = rx / h0 + (SINY - rx / h0) * u
            hz = rz / h0 + (COSY - rz / h0) * u
            h1 = Sqr(hx * hx + hz * hz)
            If h1 < 0.2 Then
                hx = SINY
                hz = COSY
                h1 = 1
            End If
            h1 = (h0 + (ORBR - h0) * u) / h1
            eye = Vec3(hx * h1, ry + (1.192 - ry) * u, hz * h1)
            k = Ease((u - 0.3) / 0.7)
            aim = Vec3(qx * (1 - k), qy + (0.3 - qy) * k, qz * (1 - k))
            fov = 44 - 2 * u
    End Select
    k = Min(1.0, dt * 4)
    If s <> shot AndAlso s <> 2 Then k = 1
    If s = 2 Then k = 1
    shot = s
    ex += (eye.X - ex) * k
    ey += (eye.Y - ey) * k
    ez += (eye.Z - ez) * k
    tx += (aim.X - tx) * k
    ty += (aim.Y - ty) * k
    tz += (aim.Z - tz) * k
    If s = 1 Then
        rx = ex
        ry = ey
        rz = ez
        qx = tx
        qy = ty
        qz = tz
    End If
    PositionEntity cam, ex, ey, ez
    LookAt cam, tx, ty, tz
    CameraFOV cam, fov
End Sub
```

- [ ] **Step 6: Create the main program**

File: `internal/wasbas/examples/orrery/main.bas`
```basic
' Brass Orrery
' ----------------------------------------------------------------------------
' Shows: a glTF model loaded with LoadMesh, its animation clip (Animate) and its
' named parts (FindChild, CameraPick), a lamp-lit interior (a spot key with soft
' shadows, a point rim, a hemisphere fill and a WorldSky room as the
' environment), haze, bloom, a particle emitter and looping positional sound.
'
' A brass orrery turns on a mahogany table under a pendant lamp at night: six
' planets and a moon on brass arms, meshing gears, a star dial and a glowing
' sun with a small lamp inside that lights the planets' day sides. A 16 s
' opening switches the lamp on and rides beside the Earth. Then drag to orbit,
' use the wheel to zoom, click a planet to follow it and keys 1-3 to set the
' speed; F shows the frame times, Space skips the opening, Esc quits.
Import room
Import lights
Import orrery
Import rig

Dim st, dt, hintT As Double
Dim hud, wasDown, dragged, lampOn, sunOn As Boolean
Dim cue, t0, t1, tick, ringAt, cpuSum, pressX, pressY, lastMX, lastMY, lastWheel As Integer
Dim cpuRing(63) As Integer
Dim frmRing(63) As Integer
Dim cpuHist(99) As Integer
Dim frmHist(99) As Integer
Dim names() As String = {"THE SUN", "MERCURY", "VENUS", "EARTH", "THE MOON", "MARS", "JUPITER", "SATURN"}
Dim facts() As String = {"the lamp at the centre of it all", "a real year of 88 days", "a real year of 225 days", "a real year of 365 days", "27 days around the Earth", "a real year of 687 days", "a real year of 11.9 years", "a real year of 29.5 years"}
Dim turns() As Integer = {0, 40, 16, 10, 60, 5, 2, 1}
Dim speedNames() As String = {"1/4x", "1x", "4x"}
Dim speedQ() As Integer = {1, 4, 16}

' Cues runs the opening's lamp and clock by show time: the lamp clicks on at 0.5 s and flickers up
' until 1.2 s, the sun wakes from 1.6 s to 3 s, the clockwork winds up from 2 s and ticks from 4 s.
' Unless a key chose a speed, the ride beside the Earth (5.5-12 s) runs at a quarter speed.
Sub Cues()
    Dim f As Double = 0
    If st < 1.3 Then
        If st >= 0.5 Then
            If Not lampOn Then LampClick
            lampOn = True
            f = Ease((st - 0.5) / 0.7)
            If st < 1.2 AndAlso NextRandom(5) = 0 Then f = f * 0.3
        End If
        SetLamp f
    End If
    If st >= 1.6 AndAlso st < 3.2 Then
        If Not sunOn Then WakeChime
        sunOn = True
        SunGlow Ease((st - 1.6) / 1.4)
    End If
    If cue = 0 AndAlso st >= 2 Then
        cue = 1
        If Not userSpeed Then SetSpeed 1
    ElseIf cue = 1 AndAlso st >= 4 Then
        cue = 2
        StartTick
    ElseIf cue = 2 AndAlso st >= 5.5 Then
        cue = 3
        If Not userSpeed AndAlso Not orbit Then SetSpeed 0.25
    ElseIf cue = 3 AndAlso st >= 12 Then
        cue = 4
        If Not userSpeed AndAlso Not orbit Then SetSpeed 1
    End If
End Sub

' EnterOrbit hands the camera to the orbit, gives a skipped slow ride its normal speed back, and
' counts pointer and wheel from where they are now.
Sub EnterOrbit(drift As Boolean)
    StartOrbit drift
    If cue = 3 AndAlso Not userSpeed Then SetSpeed 1
    hintT = 0
    dragged = True
    wasDown = MouseDown(1)
    lastMX = MouseX()
    lastMY = MouseY()
    lastWheel = MouseZ()
End Sub

' MouseOrbit: a drag of more than 5 pixels turns the orbit and the wheel zooms. A press and release
' without a drag is a click: on a planet it chimes and follows that planet, elsewhere it lets go.
Sub MouseOrbit()
    Dim mx As Integer = MouseX()
    Dim my As Integer = MouseY()
    Dim wz As Integer = MouseZ()
    Dim hit As Boolean = MouseHit(1)
    Dim down As Boolean = MouseDown(1)
    Dim i As Integer
    If hit Then
        pressX = mx
        pressY = my
        dragged = False
    End If
    If down AndAlso Abs(mx - pressX) + Abs(my - pressY) > 5 Then dragged = True
    OrbitInput mx - lastMX, my - lastMY, wz - lastWheel, down AndAlso dragged, dt
    If Not down AndAlso (hit OrElse wasDown) AndAlso Not dragged Then
        i = PlanetOf(CameraPick(cam, mx, my))
        If i >= 0 Then PickPlanet i
        SetFocus i
        dragged = True
    End If
    lastWheel = wz
    lastMX = mx
    lastMY = my
    wasDown = down
End Sub

' Sample keeps the CPU and frame times (ms) of the last 64 frames in rings with histograms.
Sub Sample(cpu As Integer, frm As Integer)
    Dim j As Integer = ringAt Mod 64
    If ringAt >= 64 Then
        cpuSum -= cpuRing(j)
        cpuHist(cpuRing(j)) -= 1
        frmHist(frmRing(j)) -= 1
    End If
    cpuRing(j) = Max(0, Min(99, cpu))
    frmRing(j) = Max(0, Min(99, frm))
    cpuSum += cpuRing(j)
    cpuHist(cpuRing(j)) += 1
    frmHist(frmRing(j)) += 1
    ringAt += 1
End Sub

' Quantile is the smallest ms value that at least q percent of the sampled frames do not exceed.
Function Quantile(hist() As Integer, q As Integer) As Integer
    Dim n As Integer = Min(ringAt, 64)
    Dim acc, v As Integer
    For v = 0 To 99
        acc += hist(v)
        If acc * 100 >= q * n Then Return v
    Next
    Return 99
End Function

' Tenths writes sum / n with one decimal, from integers only.
Function Tenths(sum As Integer, n As Integer) As String
    Dim v As Integer
    If n = 0 Then Return "0.0"
    v = (sum * 10 + n \ 2) \ n
    Return (v \ 10) & "." & (v Mod 10)
End Function

' Titles: the title card at the bottom left, from 0.8 s to 6.5 s.
Sub Titles()
    Dim a As Double = Min(1.0, Max(0.0, st - 0.8)) * Min(1.0, Max(0.0, 6.5 - st))
    If a <= 0 Then Exit Sub
    SetAlpha a
    TextSize 34
    DrawText 64, 612, "BRASS ORRERY", RGB(255, 226, 180)
    TextSize 14
    DrawText 66, 654, "six planets and a moon on brass arms    one lamp    one clockwork", RGB(206, 188, 162)
    SetAlpha 1
End Sub

' SpeedPips shows the three speeds of keys 1-3 at the top right, the chosen one bright.
Sub SpeedPips()
    Dim i, c As Integer
    SetAlpha 0.5
    Rect 1040, 20, 216, 34, RGB(10, 8, 6)
    SetAlpha 1
    TextSize 14
    DrawText 1052, 29, "SPEED", RGB(170, 150, 120)
    For i = 0 To 2
        If i = speedIx Then c = RGB(255, 214, 150) Else c = RGB(110, 96, 80)
        DrawText 1112 + i * 46, 29, speedNames(i), c
    Next
End Sub

' Card names the followed part, its real year, and how long one turn takes here at this speed.
Sub Card()
    Dim v As Integer
    Dim txt As String = "it stands still while everything turns around it"
    If turns(focus) > 0 Then
        v = 4800 \ (turns(focus) * speedQ(speedIx))
        txt = "here one turn takes " & (v \ 10) & "." & (v Mod 10) & " s at " & speedNames(speedIx)
    End If
    SetAlpha 0.55
    Rect 40, 548, 440, 112, RGB(10, 8, 6)
    SetAlpha 1
    TextSize 26
    DrawText 60, 560, names(focus), RGB(255, 222, 170)
    TextSize 14
    DrawText 62, 600, facts(focus), RGB(214, 196, 170)
    DrawText 62, 624, txt, RGB(214, 196, 170)
End Sub

' Panel is the F key's frame-time panel (P6 Part 0 section 10.3).
Sub Panel()
    SetAlpha 0.6
    Rect 16, 16, 372, 96, RGB(8, 8, 12)
    SetAlpha 1
    TextSize 14
    DrawText 28, 26, "CPU     avg " & Tenths(cpuSum, Min(ringAt, 64)) & " ms    p95 " & Quantile(cpuHist, 95) & " ms", RGB(170, 255, 190)
    DrawText 28, 46, "FRAME   median " & Quantile(frmHist, 50) & " ms", RGB(170, 255, 190)
    DrawText 28, 66, "MOTES   " & Min(spawned, 2340) & " in the beam", RGB(220, 230, 245)
    DrawText 28, 86, "LIGHTS  spot key, rim, sun lamp, fill", RGB(220, 230, 245)
End Sub

' DrawOverlay is the 2D layer: the title card in the opening, the controls hint for five seconds (top
' in the opening, bottom in the orbit), the speed and the followed part's card, and the F panel.
Sub DrawOverlay()
    Dim a As Double = Min(1.0, Max(0.0, 5 - hintT))
    Dim y As Double = 30
    Dim hint As String = "SPACE skip intro      DRAG orbit      WHEEL zoom      CLICK a planet      1 2 3 speed      F stats"
    If orbit Then
        hint = "DRAG orbit      WHEEL zoom      CLICK a planet to follow it      1 2 3 speed      F stats      ESC quit"
        y = 688
        SpeedPips
        If focus >= 0 Then Card
    Else
        Titles
    End If
    If a > 0 Then
        SetAlpha a * 0.45
        Rect 0, y - 12, 1280, 40, RGB(0, 0, 0)
        SetAlpha a
        TextSize 15
        DrawText 640 - Len(hint) * 4.1, y, hint, RGB(240, 226, 200)
        SetAlpha 1
    End If
    If hud Then Panel
End Sub

' The show: build once, then one frame per Flip until Esc. A frame's CPU time runs from the end of
' Flip to the end of the 2D layer (section 10.3).
Screen 1280, 720
BuildRoom
BuildLights
BuildOrrery
MakeCamera
Do
    If KeyHit(KEY_ESCAPE) Then End
    tick = Millisecs()
    Sample t1 - t0, tick - t0
    t0 = tick
    dt = Min(0.05, DeltaTime())
    st += dt
    hintT += dt
    If KeyHit(KEY_F) Then hud = Not hud
    If KeyHit(KEY_1) Then SpeedKey 0
    If KeyHit(KEY_2) Then SpeedKey 1
    If KeyHit(KEY_3) Then SpeedKey 2
    If orbit Then
        MouseOrbit
    ElseIf st >= OPENING OrElse KeyHit(KEY_SPACE) OrElse MouseHit(1) Then
        EnterOrbit st >= OPENING
    End If
    Cues
    If st >= 1.2 Then UpdateDust dt
    UpdateClock dt
    UpdateCamera st, dt
    RenderWorld cam
    DrawOverlay
    t1 = Millisecs()
    Flip
Loop
```

- [ ] **Step 7: Create `meta.json` and `expect.json`**

File: `internal/wasbas/examples/orrery/meta.json`
```json
{
  "id": "orrery",
  "order": 29,
  "tags": ["graphics", "sound", "mouse", "showcase"],
  "title": {
    "en": "Brass Orrery",
    "de": "Messing-Planetarium"
  },
  "description": {
    "en": "A brass orrery turns on a mahogany table under a pendant lamp at night: six planets and a moon on brass arms, meshing gears, a star dial and a glowing sun with a small lamp inside that lights the planets' day sides. A 16 s opening switches the lamp on, wakes the sun and rides beside the Earth in slow motion. Then drag to orbit, use the wheel to zoom, click a planet to follow it with a chime, and set the speed with keys 1-3. A generated glTF model with its animation clip, a spot light with soft shadows, rim and fill lights, haze, bloom, 2,300 dust motes in the beam and a ticking clockwork in 3D sound.",
    "de": "Ein Messing-Planetarium dreht sich nachts auf einem Mahagonitisch unter einer Pendelleuchte: sechs Planeten und ein Mond an Messingarmen, ineinandergreifende Zahnräder, eine Sternscheibe und eine leuchtende Sonne mit einer kleinen Lampe darin, die die Tagseiten der Planeten erhellt. Ein Vorspann von 16 Sekunden schaltet die Lampe ein, weckt die Sonne und fährt in Zeitlupe neben der Erde mit. Danach dreht Ziehen die Kamera, das Mausrad zoomt, ein Klick auf einen Planeten folgt ihm mit einem Glockenton, und die Tasten 1-3 setzen das Tempo. Ein erzeugtes glTF-Modell mit Animationsclip, ein Spotlicht mit weichen Schatten, Kanten- und Fülllicht, Dunst, Bloom, 2.300 Staubteilchen im Lichtkegel und ein tickendes Uhrwerk in 3D-Klang."
  }
}
```

File: `internal/wasbas/examples/orrery/expect.json`
```json
{
  "frames": 120,
  "key_events": [
    {"frame": 20, "key": "F", "hold": 1},
    {"frame": 60, "key": "3", "hold": 1},
    {"frame": 100, "key": "SPACE", "hold": 1}
  ]
}
```
The 120 frames cover:
- the lamp click at frame 30 and the flicker up to frame 72;
- the F panel from frame 20;
- key 3 at frame 60: `SpeedKey 2` with its chime. The clip then eases from 0 to 4, with one `Animate` per frame;
- the dust from frame 72;
- the sun waking at frame 96;
- the skip to the orbit at frame 100 (speed pips, bottom hint, `OrbitCamera`) and 20 orbit frames.

- [ ] **Step 8: Ship the demo (F.2)**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
var pendingDemos = map[string]bool{"orrery": true, "neoncity": true}
```
New:
```go
var pendingDemos = map[string]bool{"neoncity": true}
```

- [ ] **Step 9: Size check**

```bash
wc -l internal/wasbas/examples/orrery/*.bas
gofmt -l internal/wasbas/examples/examples_test.go
```
Expected:
- six files, each at most 300 lines: 255 (main), 229 (paint), 173 (room), 106 (lights), 274 (orrery) and 167 (rig);
- `gofmt -l` prints nothing.

- [ ] **Step 10: Write the goldens (orrery only)**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '^TestDemos$/^all$/^orrery$' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
git status --porcelain -- internal/wasbas/examples
```
Expected:
- `L1: N steps (limit 30000000), 120 frames`, with N below 20,000,000 (17,237,810 in the dry run; painting the ten textures is most of it);
- three `--- PASS` lines (`TestDemos`, `TestDemos/all`, `TestDemos/all/orrery`) and `ok`.
- Porcelain lists only:
  - ` M internal/wasbas/examples/examples_test.go`;
  - nine `??` lines, one per new file under `internal/wasbas/examples/orrery/`: `expect.json`, `expect.out`, `lights.bas`, `main.bas`, `meta.json`, `orrery.bas`, `paint.bas`, `rig.bas`, `room.bas`. `.gitignore:109` (`*.log`) hides `expect.log`; it exists all the same, and the Step 13 commit line names it.

  Git lists them file by file because `orrery/assets/` has been tracked since F2. The same holds for F3 Step 10: there, porcelain lists cascade's eight visible new files individually, not `?? …/cascade/`.

Then check `head -c 2000 internal/wasbas/examples/orrery/expect.log` (the `counts` line runs about 1,500 bytes before the `wb_snd` keys):
- `"frames": 120`;
- `counts` include `wb_g3d.load_mesh":1`, `wb_g3d.find_child":16`, `wb_g3d.animate`, `wb_snd.load_sound":2`, `wb_snd.emit_sound`, `wb_g3d.emit_burst` and `wb_g3d.create_texture":10`.

On a failure, follow *Breaks and fixes* and rerun this step.

- [ ] **Step 11: Run the gallery tests**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '(?i)(TestDemos|TestDemoMeta|TestExamplesAPI|TestLoadDemoAssets)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)|/(orrery|cascade)'
```
Expected:
- `--- PASS: TestDemos/all/orrery`, `--- PASS: TestDemos/all/cascade`, `--- PASS: TestDemos`, `--- PASS: TestDemoMeta`, `--- PASS: TestExamplesAPI`, `--- PASS: TestLoadDemoAssets`, and `ok`;
- no `FAIL`.

- [ ] **Step 12: Node model run against the Go goldens**

```bash
npm run test:wasbas 2>&1 | tail -n 3
```
Expected: the last line reads `wasbas: <n> cases, <m> runs, 29 demos OK`. `neoncity` still has no `main.bas`.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): Brass Orrery 3D showcase demo (P6 F4)" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/orrery/main.bas internal/wasbas/examples/orrery/room.bas internal/wasbas/examples/orrery/lights.bas internal/wasbas/examples/orrery/orrery.bas internal/wasbas/examples/orrery/paint.bas internal/wasbas/examples/orrery/rig.bas internal/wasbas/examples/orrery/meta.json internal/wasbas/examples/orrery/expect.json internal/wasbas/examples/orrery/expect.out internal/wasbas/examples/orrery/expect.log
```
Expected:
- detect-changes reports PARTIAL because of foreign dirty files; note this in the report;
- the commit names eleven paths.

**Review checklist** (coordinator, §10.5). Run the gallery copy in the browser pane, so `assets/` is uploaded. Take screenshots at 3 s, 10 s and 25 s, plus one interaction.

| When | The screenshot should show |
|---|---|
| 3 s | **Dolly A.** The camera is low at table height, near (1.2, 0.27, 0.95), and moving in. The lamp is on (full since 1.2 s). Brass lit warm from the upper left, with sharp glints on the gears and arms. Thin, soft shadows of the arms and balls lie across the night-blue star dial, and its gold rings shine. The sun is at or near full glow with a soft halo; it wakes 1.6–3 s, so it may still be rising. The clockwork is winding up and the planets are just starting to move. Dust motes sparkle in the upper part of the frame. Behind: the dark study, the bookshelf faint at the left edge. "BRASS ORRERY" and its subtitle at the bottom left; the controls hint in a dark band at the top. |
| 10 s | **Ride B, at a quarter speed.** The Earth fills the lower foreground: blue oceans, green land and a white polar cap lit from above. Its side towards the sun is a little warmer. The Moon circles it on its rod. The glowing sun with its halo is in the upper middle. Mercury and Venus show bright day sides towards the sun. Brass arms sweep slowly below, and the room is dark beyond. No title and no hint. |
| 25 s | **Orbit.** Entered at 16 s and turning on its own. Yaw is about 80°: the camera is on the east side, about 1.9 m out and 28° up. The whole orrery sits in a warm elliptical pool of light on the mahogany, which falls off towards the table's edge. A thin crescent shadow lies beyond the base on the side away from the lamp. Dust drifts in the beam above. Faint books and walls fade into warm haze behind. "SPEED 1/4x 1x 4x" at the top right with 1x bright; the hint has faded. |

**Interaction.** In the orbit, click Jupiter.
- At once: a chime at pitch 1.0 from Jupiter's position, and Jupiter glows briefly.
- Within about 1 s the view glides to Jupiter, 0.45 m out, and from then on follows it exactly as it orbits, still turning slowly after 4 s.
- The card reads "JUPITER / a real year of 11.9 years / here one turn takes 60.0 s at 1x".
- Press 3: the tick jumps an octave and runs twice as fast, a short chime plays, the planets speed up over about a second, and the card shows "15.0 s at 4x".
- Click the table: the view returns to the whole orrery.
- Also click Saturn and Mercury: their chimes are deep and high.

**Luminance targets.** Measure as the CR-C7 probe does: the HDR scene target before bloom, linear Rec. 709, mean over a box of about 40 × 40 px unless stated otherwise.

| # | Region | Shot | Predicted | Target |
|---|---|---|---|---|
| L1 | Sun ball, centre | 3 s | emissive 2.07 plus key on its top | max 1.8–3.2; after bloom, a halo no wider than about 3 ball radii |
| L2 | Earth's lamp-lit upper half; its white polar cap | 10 s | ρ 0.07–0.14 with E about 2.8: 0.05–0.12; cap 0.87/π × 2.5 ≈ 0.7 | mean 0.04–0.2; cap max 0.4–1.1 |
| L3 | Table top in the pool beside the base, away from the lamp; and the base's crescent shadow next to it (box 20 × 20 px) | 25 s | lit 0.085; shadow 0.033 | lit mean 0.05–0.15; shadow ≤ 0.55 × lit |
| L4 | Back wall or bookshelf, away from the window | 25 s | 0.015–0.03 after fog | mean 0.008–0.05 (dark but not black) |
| L5 | Jupiter's lamp-facing cap while followed | interaction | 0.555/π × 2–3 × about 0.8 plus fill: 0.35–0.5 | mean 0.25–0.65 |

**Other checks:**
- The dust reads as sparkling motes in the beam only, not as a fog over the orrery.
- Brass not facing the lamp reads dim gold (about 0.07), not black.
- No acne on the planets. The spot's fixed normal bias of 0.02 m (`gfx3d-scene.js:351`) keeps the 1–5 cm balls from shadowing themselves. Arm shadows may sit about 7 mm off; note it only if it is visible.
- No z-fighting at the table band, the window frame or the shelf boards.
- The tick is positional, louder as the orbit zooms in and panned with the turn.
- No console errors.

**Frame budget** (§10.3). Press F at about 12 s and read the panel at about 25 s:
- CPU avg ≤ 10 ms and p95 ≤ 16 ms;
- FRAME median ≤ 34 ms;
- MOTES shows 2340.

**Polish levers for F7.**
- **Light, in this order:**
  1. `EXPOSURE` (`lights.bas`), the one knob;
  2. `KEYI` 10 (range 8–14);
  3. `FILLI` 1.2 and `ENVI` 4: raise them if the shadows read black (L3 shadow below 0.02), lower them if the frame looks flat (shadow above 0.55 × lit);
  4. `CONE` 30 and penumbra 0.45 (size and edge of the pool), and `LightShadow` 1024 (2048 gives crisper shadows);
  5. `RIMI` 3 and the rim position (0.8, 1.0, −0.8).
- **Air:** `WorldFogDensity` 0.1 (0.14 for deeper haze); `WorldBloom` 0.4 / 1.0; sun 3.5 and `SUNI` 0.12.
- **Dust:** `MOTES` 260 and its colour RGB(150,128,100).
- **Camera:** shot times, `focusDist`, and the wheel's direction (same sign as cascade).
- **If over budget:** books (3 boards to 2), `LightShadow` 1024 to 512, `MOTES` 260 to 180.

**Polish folded in (F7, review loop 1-2, 2026-12-11).** The File blocks above hold the demo after two coordinator review rounds (`C:/disposable/wasbas/p6/review/orrery-review-1.md` and `-2.md`, dry commits 2eef7a081 and 5fb2f3878). Where the design notes above differ, the code wins:
- New module `paint.bas`: the painters' LCG `Rand` (seed 4417) and one 256 x 128 field of integer value noise, painted once at start-up (no Sin, no Cos, so every run paints the same pixels). It feeds ten textures: Earth (oceans, land, ice caps, cloud streaks), Venus, Mars, Jupiter's bands, Saturn, the Moon and Mercury (128 x 64, grey-beige, craters with dark floors and a 1-pixel rim on the sun side, maria on the Moon), the mahogany table and the night window.
- Earth, Jupiter and Saturn wear a painted skin: a `CreateSphere 48` scaled 2 (the ball's own radius), not pickable, parented to the generated ball. The ball itself turns invisible (`EntityAlpha 0`) and casts no shadow, and stays the pick target. `EntityAlpha` and `EntityShadow` act on the whole subtree, so `Skin` calls them on the ball before `EntityParent`.
- The sun is a smaller amber ball, emissive peak at most 2.6, bloom radius 0.4. The table is a deep red polished mahogany under a spot cone of about 23 degrees.
- The window is a navy gradient RGB(6, 10, 30) to RGB(22, 34, 70) with 40 one-pixel stars and a near-white moon, emissive white x 1.2 (the moon just blooms); it lights a cool reflection on the table.
- The crane works in orbit coordinates and ends on Jupiter and Saturn; Ride B frames the Earth as the hero with the Moon on its rod.
- Measured in the dry run: L1 17,237,810 steps (painting is most of it), `wb_g3d.create_texture` 10. Pane review: all planets visible, the dolly, ride, crane, orbit, window and Jupiter follow as the checklist describes.

### Task F5: `neoncity`, the Neon City demo

**Files:**
- Create in `internal/wasbas/examples/neoncity/`:
  - `main.bas`: the loop, input, the 2D layer and the F panel;
  - `city.bas`: the LCG, the window, street and glyph textures, 576 towers in one built mesh, signs and stars;
  - `skyline.bas`: the aviation lights, the neon outlines and the billboards;
  - `air.bas`: sky, haze, bloom, lights and rain;
  - `traffic.bas`: 60 cars, trails, the police cruiser and the sounds;
  - `flight.bas`: the 60 s spline flyover and free flight;
  - `meta.json` and `expect.json`.
- Created by `-update`: `neoncity/expect.out` (empty) and `neoncity/expect.log`.
- Modify: `internal/wasbas/examples/examples_test.go`, the `pendingDemos` line (F.2, the last pending id).
- Uses, unchanged since F2: `neoncity/assets/{hum,rain,siren,whoosh}.wav`.
- Test: TestDemos (new goldens), TestDemoMeta, TestExamplesAPI, TestLoadDemoAssets, and `npm run test:wasbas`.

**Minimal tests** (§13): no new test code.
- TestDemos runs L1 and L2 (chaos seed 1) and builds Debug, IDE-Run and Release.
- TestDemoMeta checks the folder and the 300-line limit.
- `npm run test:wasbas` compares Node with the Go goldens.

**Design.** The review lessons from cascade (F6) apply from the start.

**City** (`city.bas`). A grid of 12 × 12 blocks of 40 m on a 56 m pitch, so the streets are 16 m wide. Streets run through x = 0 and z = 0 and every 56 m.
- **Towers.** Each block has 2 × 2 lots, which makes 576 towers (§10.4 asks for at least 500).
  - Footprints are 8–18 m.
  - Height is 12 m + LCG × (20 + 150 c²), where c = 1 − distance / 330. That gives about 30 m at the edge and up to about 180 m in the centre.
  - Towers taller than 80 m get a setback crown at 60 % width and +22 % height.
- **One built mesh.** All towers go into one `CreateMesh` through `AddVertex`/`AddTriangle`: 20 vertices and 10 triangles each, about 13,000 vertices in total. The city is one draw call, which is why the CPU budget holds.
  - Each wall gets its own four vertices, so `computeVertexNormals` gives flat walls.
  - Wall UVs count window bays of 3.2 m (16 bays per texture repeat), starting at a random bay, so every tower shows its own lit windows.
  - Roofs sample the dark frame texel at UV (0.5/128, 0.5/128).
- **Window texture.** 128² painted with SetPixel (§10.4): 16 × 16 bays of 8 px. 18 % are warm lit, 12 % cool, 4 % neon, the rest dark glass, each in a frame RGB(9,10,15).
  - It is used as the colour map and as the emissive map, with `EntityEmissive white × WINGLOW 1.4`.
  - Emissive luminance: warm 0.645 × 1.4 = 0.90, cool 0.77, neon windows about 0.4. These stay at or under the bloom threshold 0.9, so the windows are crisp and do not haze the frame.
- **Streets.** A 1,400 m plane with `EntityPBR 0.6, 0.15` (§10.4).
  - The 128² texture covers one 56 m pitch: asphalt RGB(74–82, 76–84, 86–94), dashed centre lines, kerbs, and mid-tone pavement RGB(98,90,80) (the ground lesson).
  - `TextureRepeat 25` puts the streets exactly on x, z = 56k, because the plane starts at −700 = −12.5 × 56.
- **Signs.** 72 neon signs with shape, not flat panels (the "flat discs" lesson). A 32 × 64 glyph texture has a bright tube frame and four 5 × 7 blocky glyphs on a dark backing; it serves as colour and emissive map.
  - 44 blade signs (2.6 × 9 × 0.4 m) stick out from the towers beside the main avenue x = 0, ending at least 6 m from its axis.
  - 28 flat signs sit on other south walls.
  - Colours and luminance: magenta 1.35, cyan 2.57, amber 2.16, violet 1.41. The peak is about 2.6 and no channel exceeds 7, so ACES keeps the hue (the emissive lesson).
- **Stars.** 3,200 points (§10.4 asks for at least 3,000) in one `CreatePoints(2)` cloud, from the LCG by cube rejection plus `Sqr`.
  - They lie on a 300 m half-dome at least 30° up, and the cloud follows the camera's position (not its rotation), like a skybox.
  - Reason: three fogs `PointsMaterial`, and at 300 m FogExp2 0.0022 still leaves 65 % of a star.

**Air** (`air.bas`).
- `WorldSky` RGB(6,8,22) / RGB(58,32,86) / RGB(14,10,22): a violet city glow on the horizon (luminance 0.026).
- `WorldFogDensity` in the same RGB(58,32,86) at 0.0022, so no band shows at the horizon (the fog lesson). It adds 4 % at 100 m, 18 % at 200 m and 43 % at 340 m, so the far city melts into violet.
- `WorldEnvironment 1.5`, `WorldShadows False` (night, no shadow pass), `WorldBloom 1.2, 0.6, 0.9` (strength about 1.2 as §10.4 asks; threshold 0.9, the night value), `EXPOSURE = 1.0` as the one knob.
- **Lights:**
  - moon, directional RGB(140,160,255) × 0.6, no shadows;
  - fill, hemisphere RGB(80,60,150) / RGB(30,20,40) × 1.5;
  - six neon street lights, `point` 900 cd with `LightRange 90`, at y 9 over the main avenue at z = 250 … −250.
- **No strong light is ever in view.** There is no sun or moon disc, the street lights have no geometry, and every visible emitter is at most about 2.6. The 35°/60° glare rule therefore needs no camera constraint here.
- **Rain.**
  - A 16 × 16 streak sprite: one pixel column, dim at the top and bright at the leading end.
  - `CreateEmitter(6000, sprite)` is turned so its +Y points down with an 8° slant. Drops fall at 18 m/s ± 20 % (spread 2°) for 1.3 s.
  - 700 positions per second, each `EmitBurst 6`, in a 56 × 56 × 12 m box 6–18 m above the camera and 0.5 s ahead of its motion. That makes 5,460 drops alive (§10.4 asks for at least 5,000).
  - A 0.55 m sprite is about 1 px wide and 17 px long at 20 m: thin and fast (the rain lesson). It costs 2 host calls per burst, about 24 calls per frame.

**Traffic** (`traffic.bas`). Ten lanes of 1.4 km, each wrapping at ±700 m, far outside the city at about 82 % fog. Six cars per lane makes 60 cars, plus a police cruiser.
- Lanes along z: x = 0 at y 34 (−Z) and 42 (+Z), right over the flyover's canyon run, and four more.
- Lanes along x: z = 0 at y 28 (6 m over the camera when it crosses z = 0), and three more.
- Speeds are 26–38 m/s. All heights differ, so lanes never collide.
- **Cars.** A car is a pivot with:
  - a dark metal body (1.8 × 0.55 × 3.8, PBR 0.8/0.3);
  - a headlight bar RGB(200,225,255) × 3.2 (luminance 2.35);
  - a tail bar in one of the four neon colours.

  There are four masters; the other cars are `CopyEntity` copies that share the masters' paint.
- **Trails.** Four emitters, one per colour, because the particle colour is per emitter (`gfx3d-fx.js:316-327`). Each frame each car moves its colour's emitter to its tail and calls `EmitBurst 1`.
  - Particles have speed 0 and live 0.55 s, shrinking from 0.9 to 0.25 m and fading from neon to RGB(10,6,20).
  - Dense trail cores add up past the threshold and bloom.
- **Police.** A white body with a light bar alternating red RGB(255,30,30) × 8 (luminance 1.78) and blue RGB(40,90,255) × 10 (1.5) at 4 Hz.
  - It flies along +X at y 46, z 3, at 1400/30 m/s, and is at x = 0 at st = 30, 60, 90 …
  - At those times the flyover camera crosses z = 0 in the canyon (time 30 in its loop), so the cruiser passes overhead at the climax.
  - The siren (4 s) starts at the cruiser as it crosses x = −150, 3.2 s before it passes, with volume 4 (the panner's inverse distance makes it faint at first).
- **Sound.**
  - `hum.wav` and `rain.wav` loop at the listener (the camera): `EmitSound …, True`, volumes 0.9 and 0.5.
  - `whoosh.wav` plays at a car within 24 m of the camera, at most once per 4 s per car and 3 per frame, with pitch 0.85–1.15.
- **Determinism.** No Sin, Cos or Atn anywhere. Lanes, the spline and free flight use only + − × /, `Int` and `Sqr` (exact). The whoosh and siren branches are therefore identical in Go and Node.

**Camera** (`flight.bas`).
- **Flyover.** A closed Catmull-Rom spline through 12 points, 5 s apart (60 s, §10.4). The eye is S(u); the aim is S(u + 0.45) lowered by 0.3 × eye height, so the camera looks down more the higher it flies.

  | Time | Path |
  |---|---|
  | 0–15 s | High approach over the south-east edge, from 170 m down to 90 m. |
  | 15 s | Into the mouth of the main avenue at 40 m. |
  | 20–35 s | Canyon run at x = 0, y 20–26, between towers up to 180 m. Cars on lanes 0 and 1 overtake and oncome 8–22 m overhead, the z = 0 lane crosses 6 m above, and the police passes at 30 s. |
  | 40–50 s | Climb out at z −190 to 150–230 m over the centre. |
  | 50–60 s | Sweep back. |

  - Clearances checked against the height formula:
    - x stays within ±3 m of the avenue axis while in it (Hermite overshoot is at most 0.148 × the tangent);
    - the edge descent passes 7 m or more above 33 m edge towers;
    - the climb clears the 56 m towers at z −190;
    - over the centre the path runs at 200 m or more where c ≤ 0.6 (towers ≤ 103 m).
  - The climax is built into the path, so no separate hero shot is needed (the climax lesson).
- **Free flight** (C toggles).
  - Keys: W/S forward and back, A/D strafe, Q/E down and up, Shift ×3 (90 m/s); arrows or a drag turn.
  - Turning uses the small-angle rotation c = 1 − a²/2, s = a, then a renormalise with `Sqr`. The pitch component is clamped to ±0.85. The camera is clamped to the city box with y ≥ 3.
  - C again cuts back to the flyover at its current time.

**Light math** (CR-C7; the emissive and ground lessons):

| Element | Setting | Luminance before bloom | Why |
|---|---|---|---|
| Lit windows | texture × `WINGLOW` 1.4 | warm 0.90, cool 0.77, neon 0.4 | At or just under the 0.9 threshold, so windows draw crisply and only the neon accents bloom. Mipmapped distant towers glow at about 0.3 × that. |
| Signs and tail bars | `neonK` 5 / 4 / 5 / 7 | 1.35 / 2.57 / 2.16 / 1.41 | 0.45–1.7 over the threshold: a strong neon halo at strength 1.2. The peak stays at about 2.6 and the hue holds (lesson). |
| Headlights | × 3.2 | 2.35 | The car reads as a white-fronted streak. |
| Street lights (6) | 900 cd, range 90 m, 9 m up | E below: cyan 6.6, amber 4.8, magenta 3.2, violet 2.5 | Wet street (albedo 0.081, metal 0.6): diffuse (1 − 0.6) × 0.081/π × E = 0.03–0.07, a visible pool. Glossy streak (GGX roughness 0.15, D ≈ 629, F0 ≈ 0.064): about 10 × E = 25–65, clamped at 8 by the high pass. These are the long coloured reflections of a wet avenue. |
| Fill: hemisphere 1.5 plus moon 0.6 | | pavement (0.105) about 0.008; facades (frame 0.003) black | Unlit areas stay night-dark. Towers read through their windows and their silhouettes against the 0.026 sky. |
| Sky and fog | RGB(58,32,86) | horizon 0.026, top 0.003 | ACES at exposure 1 maps 0.026 to about sRGB 30 (violet) and 0.9 to about sRGB 205. |
| Rain | RGB(90,100,130) additive × sprite | +0.05–0.12 per streak | Faint (lesson). It reads against dark facades, not over signs. |

**Breaks and fixes:**
- No existing file breaks. Emptying `pendingDemos` makes TestDemoMeta and TestDemos check all 30 demos.
- WB warnings: fix exactly the reported line (WB3001 delete, WB3101 `CInt`). A name pair that differs only in case clashes (lesson; here `freeMode` against `FlyFree`, `BLOCK` with no `block`): rename one.
- Runtime error 5 in the model: an argument outside its range (B.9); fix the argument. Error 53: an asset name typo.
- More than 20,000,000 L1 steps: set `max_steps` (1.5 × the steps, rounded up to a million).
- Node differs from Go: impossible by design (no transcendentals). If it happens, report it as a runtime finding and do not change the demo.

- [ ] **Step 1: Pre-check and impact**

```bash
git status --short -- internal/wasbas/examples/neoncity internal/wasbas/examples/examples_test.go
ls internal/wasbas/examples/neoncity internal/wasbas/examples/neoncity/assets
git grep -n "var pendingDemos" -- internal/wasbas/examples/examples_test.go
```
Expected:
- `git status` prints nothing;
- `neoncity` holds only `assets`, which lists `hum.wav rain.wav siren.wav whoosh.wav`;
- grep shows `{"neoncity": true}`.

Otherwise stop.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingDemos" --direction upstream --repo .
```
Expected: users only in `examples_test.go`, risk LOW. On HIGH or CRITICAL, stop. On UNKNOWN, confirm with `git grep -n "pendingDemos" -- internal scripts` (only `examples_test.go` lines).

- [ ] **Step 2: Create the city and skyline modules**

File: `internal/wasbas/examples/neoncity/city.bas`
```basic
' city.bas - the city: 576 towers in one built mesh (CreateMesh, AddVertex, AddTriangle) that wears a
' 128 x 128 SetPixel window texture as colour and emissive map, wet streets with lane markings, neon
' blade and wall signs with a glyph texture, and 3,200 stars. All of it comes from the demo's own LCG.

Public Const BLOCK = 56
Public Const WINGLOW = 1.4
Public Dim rng As Integer = 2077
Public Dim cityMesh, stars, buildings As Integer
Dim neon() As Integer = {RGB(255, 40, 200), RGB(40, 230, 255), RGB(255, 150, 40), RGB(140, 90, 255)}
Dim neonK() As Double = {5.0, 4.0, 5.0, 7.0}
Public Dim tX0(599) As Double
Public Dim tZ0(599) As Double
Public Dim tX1(599) As Double
Public Dim tZ1(599) As Double
Public Dim tH(599) As Double

' NextRandom is the demo's own LCG (no Rnd): 0 .. span - 1.
Public Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' NeonCol and NeonGlow give the four neon colours (magenta, cyan, amber, violet) and their emissive
' intensities: luminance 1.35, 2.57, 2.16 and 1.41, no channel above 7, so the hue survives ACES.
Public Function NeonCol(g As Integer) As Integer
    Return neon(g)
End Function

Public Function NeonGlow(g As Integer) As Double
    Return neonK(g)
End Function

' MakeWindows paints the facade, 256 x 256: 32 bays of 8 pixels (1.6 m) by 16 floors of 16 pixels
' (3.2 m). Each floor has a dark band and each bay a frame, a thin mullion and a window: dark blue-grey
' glass, or lit in runs along the floor (whole floors, offices, a few cool or neon runs, and scattered
' single windows), mostly warm. The image is the colour map and the emissive map.
Function MakeWindows() As Integer
    Dim img As Integer = CreateImage(256, 256)
    Dim fr, col, x, y, kind, start, runLen, runTone, tone, r, c As Integer
    Dim glass, lit As Boolean
    For fr = 0 To 15
        kind = NextRandom(100)
        start = NextRandom(32)
        runLen = 0
        runTone = 0
        If kind < 10 Then
            runLen = 32
        ElseIf kind < 24 Then
            runLen = 6 + NextRandom(14)
        ElseIf kind < 32 Then
            runLen = 5 + NextRandom(12)
            runTone = 1
        ElseIf kind < 35 Then
            runLen = 3 + NextRandom(4)
            runTone = 2
        End If
        For col = 0 To 31
            If (col - start + 32) Mod 32 < runLen Then
                lit = NextRandom(10) > 0
                tone = runTone
            Else
                r = NextRandom(100)
                lit = r < 12
                tone = 0
                If r >= 9 Then tone = 1
            End If
            If Not lit Then
                c = RGB(22 + NextRandom(5), 26 + NextRandom(5), 40 + NextRandom(6))
            ElseIf tone = 0 Then
                c = RGB(255, 196 + NextRandom(30), 130 + NextRandom(40))
            ElseIf tone = 1 Then
                c = RGB(150 + NextRandom(40), 200, 255)
            Else
                c = neon(NextRandom(4))
            End If
            For y = 0 To 15
                For x = 0 To 7
                    glass = x >= 1 AndAlso x <= 6 AndAlso y >= 3 AndAlso y <= 14
                    If Not glass Then
                        SetPixel img, col * 8 + x, fr * 16 + y, RGB(12, 13, 20)
                    ElseIf x = 3 AndAlso Not lit Then
                        SetPixel img, col * 8 + x, fr * 16 + y, RGB(42, 48, 66)
                    Else
                        SetPixel img, col * 8 + x, fr * 16 + y, c
                    End If
                Next
            Next
        Next
    Next
    Return CreateTexture(img)
End Function

' MakeStreets paints one 56 m pitch at 128 pixels: a 16 m street through the middle both ways with
' dashed centre lines and kerbs, and mid-tone pavement in the corners, where the towers stand.
Function MakeStreets() As Integer
    Dim img As Integer = CreateImage(128, 128)
    Dim x, y, g, c As Integer
    Dim sx, sy As Boolean
    For y = 0 To 127
        For x = 0 To 127
            g = NextRandom(9)
            sx = x >= 46 AndAlso x <= 81
            sy = y >= 46 AndAlso y <= 81
            If (sx AndAlso Not sy AndAlso x >= 63 AndAlso x <= 64 AndAlso y Mod 8 < 4) OrElse (sy AndAlso Not sx AndAlso y >= 63 AndAlso y <= 64 AndAlso x Mod 8 < 4) Then
                c = RGB(176, 168, 140)
            ElseIf sx OrElse sy Then
                c = RGB(74 + g, 76 + g, 86 + g)
            ElseIf x = 45 OrElse x = 82 OrElse y = 45 OrElse y = 82 Then
                c = RGB(130, 124, 116)
            Else
                c = RGB(98 + g, 90 + g, 80 + g)
            End If
            SetPixel img, x, y, c
        Next
    Next
    Return CreateTexture(img)
End Function

' MakeGlyphs paints a sign face, 32 x 64: a bright tube frame and four blocky glyphs of 5 x 7 cells on
' a dark backing. As the emissive map it lights only the tubes and glyphs.
Public Function MakeGlyphs() As Integer
    Dim img As Integer = CreateImage(32, 64)
    Dim x, y, k, r, c As Integer
    For y = 0 To 63
        For x = 0 To 31
            If x < 2 OrElse x > 29 OrElse y < 2 OrElse y > 61 Then
                SetPixel img, x, y, RGB(255, 255, 255)
            Else
                SetPixel img, x, y, RGB(18, 10, 22)
            End If
        Next
    Next
    For k = 0 To 3
        For r = 0 To 6
            For c = 0 To 4
                If NextRandom(100) < 45 Then
                    For y = 0 To 1
                        For x = 0 To 2
                            SetPixel img, 6 + c * 4 + x, 4 + k * 14 + r * 2 + y, RGB(255, 255, 255)
                        Next
                    Next
                End If
            Next
        Next
    Next
    Return CreateTexture(img)
End Function

' Wall adds the wall from (ax, az) to (bx, bz), y0 to y1, counter-clockwise seen from outside, with
' window UVs from (u0, v0) over du x dv.
Sub Wall(ax As Double, az As Double, bx As Double, bz As Double, y0 As Double, y1 As Double, u0 As Double, v0 As Double, du As Double, dv As Double)
    Dim a As Integer = AddVertex(cityMesh, ax, y0, az, u0, v0)
    Dim b As Integer = AddVertex(cityMesh, bx, y0, bz, u0 + du, v0)
    Dim c As Integer = AddVertex(cityMesh, bx, y1, bz, u0 + du, v0 + dv)
    Dim d As Integer = AddVertex(cityMesh, ax, y1, az, u0, v0 + dv)
    AddTriangle cityMesh, a, b, c
    AddTriangle cityMesh, a, c, d
End Sub

' Tower adds a box x0..x1 by z0..z1 from y0 to y1: four walls whose UVs count 3.2 m bays (16 bays a
' texture repeat) from a random bay, and a roof that samples the dark frame texel.
Public Sub Tower(x0 As Double, z0 As Double, x1 As Double, z1 As Double, y0 As Double, y1 As Double)
    Dim u0 As Double = NextRandom(16) / 16
    Dim v0 As Double = NextRandom(16) / 16
    Dim dv As Double = (y1 - y0) / 51.2
    Dim t As Double = 0.5 / 128
    Dim a, b, c, d As Integer
    Wall x0, z1, x1, z1, y0, y1, u0, v0, (x1 - x0) / 51.2, dv
    Wall x1, z1, x1, z0, y0, y1, u0, v0, (z1 - z0) / 51.2, dv
    Wall x1, z0, x0, z0, y0, y1, u0, v0, (x1 - x0) / 51.2, dv
    Wall x0, z0, x0, z1, y0, y1, u0, v0, (z1 - z0) / 51.2, dv
    a = AddVertex(cityMesh, x0, y1, z1, t, t)
    b = AddVertex(cityMesh, x1, y1, z1, t, t)
    c = AddVertex(cityMesh, x1, y1, z0, t, t)
    d = AddVertex(cityMesh, x0, y1, z0, t, t)
    AddTriangle cityMesh, a, b, c
    AddTriangle cityMesh, a, c, d
End Sub

' NearAvenue is True for a tower whose wall faces the main avenue x = 0 from at most 14 m.
Public Function NearAvenue(b As Integer) As Boolean
    Return (tX1(b) < 0 AndAlso tX1(b) > -14) OrElse (tX0(b) > 0 AndAlso tX0(b) < 14)
End Function

' Signs hangs 72 neon signs: 44 blades that stick 2.6 m out over the main avenue from the towers
' beside it, and 28 flat signs on other south walls. The first sign of each colour carries the glyph
' texture and its glow; the others are copies that share its paint.
Sub Signs()
    Dim tex As Integer = MakeGlyphs()
    Dim master(3) As Integer
    Dim s, b, g, e, tries, span As Integer
    Dim x, y As Double
    For s = 0 To 71
        g = s Mod 4
        If s < 4 Then
            e = CreateCube()
            EntityTexture e, tex
            EntityTexture e, tex, "emissive"
            EntityEmissive e, neon(g), neonK(g)
            EntityPBR e, 0.2, 0.4
            master(g) = e
        Else
            e = CopyEntity(master(g))
        End If
        b = NextRandom(buildings)
        tries = 0
        Do While s < 44 AndAlso tries < 80 AndAlso Not NearAvenue(b)
            b = NextRandom(buildings)
            tries += 1
        Loop
        span = Max(1, CInt(Min(60.0, tH(b)) - 12))
        y = 8 + NextRandom(span)
        If s < 44 Then
            x = tX0(b) - 1.35
            If tX1(b) < 0 Then x = tX1(b) + 1.35
            ScaleEntity e, 2.6, 9, 0.4
            PositionEntity e, x, y + 4.5, tZ0(b) + 1.5 + NextRandom(Max(1, CInt(tZ1(b) - tZ0(b)) - 3))
        Else
            ScaleEntity e, 6, 2.6, 0.3
            PositionEntity e, (tX0(b) + tX1(b)) / 2, y + 1.3, tZ1(b) + 0.2
        End If
    Next
End Sub

' MakeStars puts 3,200 stars on a half-dome of 300 m at least 30 degrees up (cube rejection and Sqr);
' main moves the cloud with the camera so the stars stay at the sky's distance but within the haze.
Sub MakeStars()
    Dim n, b As Integer
    Dim x, y, z, r As Double
    stars = CreatePoints(2)
    Do While n < 3200
        x = NextRandom(2001) / 1000 - 1
        y = NextRandom(1001) / 1000
        z = NextRandom(2001) / 1000 - 1
        r = x * x + y * y + z * z
        If r <= 1 AndAlso r > 0.04 AndAlso y * y >= 0.25 * r Then
            r = 300 / Sqr(r)
            b = 120 + NextRandom(136)
            AddPoint stars, x * r, y * r, z * r, RGB(b - NextRandom(40), b - NextRandom(30), b)
            n += 1
        End If
    Loop
End Sub

' BuildCity lays 12 x 12 blocks of 40 m on a 56 m pitch with four towers each (footprints 8-18 m,
' about 30 m tall at the edge and up to 180 m in the centre, a crown on the tall ones), then the
' streets, the signs and the stars.
Public Sub BuildCity()
    Dim i, j, k, e, tex As Integer
    Dim cx, cz, hw, hd, h, c As Double
    cityMesh = CreateMesh()
    buildings = 0
    For i = 0 To 11
        For j = 0 To 11
            For k = 0 To 3
                cx = (i - 5.5) * BLOCK + (k Mod 2) * 20 - 10
                cz = (j - 5.5) * BLOCK + (k \ 2) * 20 - 10
                c = Max(0.0, 1 - Sqr(cx * cx + cz * cz) / 330)
                hw = 4 + NextRandom(51) / 10
                hd = 4 + NextRandom(51) / 10
                h = 12 + NextRandom(1001) / 1000 * (20 + 150 * c * c)
                Tower cx - hw, cz - hd, cx + hw, cz + hd, 0, h
                If h > 80 Then Tower cx - hw * 0.6, cz - hd * 0.6, cx + hw * 0.6, cz + hd * 0.6, h, h * 1.22
                tX0(buildings) = cx - hw
                tZ0(buildings) = cz - hd
                tX1(buildings) = cx + hw
                tZ1(buildings) = cz + hd
                tH(buildings) = h
                buildings += 1
            Next
        Next
    Next
    tex = MakeWindows()
    EntityTexture cityMesh, tex
    EntityTexture cityMesh, tex, "emissive"
    EntityEmissive cityMesh, RGB(255, 255, 255), WINGLOW
    EntityPBR cityMesh, 0.3, 0.55
    e = CreatePlane()
    ScaleEntity e, 1400, 1, 1400
    tex = MakeStreets()
    TextureRepeat tex, 25, 25
    EntityTexture e, tex
    EntityPBR e, 0.6, 0.15
    e = CreatePlane()
    ScaleEntity e, 8000, 1, 8000
    PositionEntity e, 0, -0.4, 0
    EntityColor e, RGB(8, 5, 14)
    EntityPBR e, 0, 1
    Signs
    MakeStars
End Sub
```

File: `internal/wasbas/examples/neoncity/skyline.bas`
```basic
' skyline.bas - what makes the skyline readable: red aviation lights that blink on the 24 towers over
' 80 m (four meshes, each a quarter second out of step with the last), neon outlines along the crowns
' and corners of the twelve tallest towers (four meshes, one per colour) and six holographic
' billboards with the glyph texture: three facing the main avenue, three facing south for the approach.
Import city

Dim lightM(3) As Integer
Dim neonM(3) As Integer
Dim blinkOn(3) As Integer
Dim used(599) As Integer
Dim master(1) As Integer
Dim glyphTex As Integer

' BoxTo adds a box to mesh m with the city's tower builder.
Sub BoxTo(m As Integer, x0 As Double, z0 As Double, x1 As Double, z1 As Double, y0 As Double, y1 As Double)
    Dim keep As Integer = cityMesh
    cityMesh = m
    Tower x0, z0, x1, z1, y0, y1
    cityMesh = keep
End Sub

' Outline adds the neon strips of tower b (0.6 m thick) to mesh m: the crown's top rim and corners and
' the rim of the roof under it; the six tallest also get four corner strips up the whole tower.
Sub Outline(m As Integer, b As Integer, rank As Integer)
    Dim cx As Double = (tX0(b) + tX1(b)) / 2
    Dim cz As Double = (tZ0(b) + tZ1(b)) / 2
    Dim hw As Double = (tX1(b) - tX0(b)) * 0.3
    Dim hd As Double = (tZ1(b) - tZ0(b)) * 0.3
    Dim h As Double = tH(b)
    Dim top As Double = h * 1.22
    BoxTo m, cx - hw, cz - hd, cx + hw, cz - hd + 0.6, top - 0.6, top
    BoxTo m, cx - hw, cz + hd - 0.6, cx + hw, cz + hd, top - 0.6, top
    BoxTo m, cx - hw, cz - hd, cx - hw + 0.6, cz + hd, top - 0.6, top
    BoxTo m, cx + hw - 0.6, cz - hd, cx + hw, cz + hd, top - 0.6, top
    BoxTo m, cx - hw, cz - hd, cx - hw + 0.6, cz - hd + 0.6, h, top
    BoxTo m, cx + hw - 0.6, cz - hd, cx + hw, cz - hd + 0.6, h, top
    BoxTo m, cx - hw, cz + hd - 0.6, cx - hw + 0.6, cz + hd, h, top
    BoxTo m, cx + hw - 0.6, cz + hd - 0.6, cx + hw, cz + hd, h, top
    BoxTo m, tX0(b), tZ0(b), tX1(b), tZ0(b) + 0.6, h - 0.6, h
    BoxTo m, tX0(b), tZ1(b) - 0.6, tX1(b), tZ1(b), h - 0.6, h
    BoxTo m, tX0(b), tZ0(b), tX0(b) + 0.6, tZ1(b), h - 0.6, h
    BoxTo m, tX1(b) - 0.6, tZ0(b), tX1(b), tZ1(b), h - 0.6, h
    If rank < 6 Then
        BoxTo m, tX0(b) - 0.3, tZ1(b) - 0.3, tX0(b) + 0.3, tZ1(b) + 0.3, 4, h
        BoxTo m, tX1(b) - 0.3, tZ1(b) - 0.3, tX1(b) + 0.3, tZ1(b) + 0.3, 4, h
        BoxTo m, tX0(b) - 0.3, tZ0(b) - 0.3, tX0(b) + 0.3, tZ0(b) + 0.3, 4, h
        BoxTo m, tX1(b) - 0.3, tZ0(b) - 0.3, tX1(b) + 0.3, tZ0(b) + 0.3, 4, h
    End If
End Sub

' Tallest returns the tallest tower not used yet and marks it used: with avenue = 1 only a tower beside
' the main avenue, with -1 only one that is not, with 0 any.
Function Tallest(avenue As Integer) As Integer
    Dim b, best As Integer
    Dim ok As Boolean
    best = -1
    For b = 0 To buildings - 1
        ok = avenue = 0 OrElse (avenue = 1 AndAlso NearAvenue(b)) OrElse (avenue = -1 AndAlso Not NearAvenue(b))
        If used(b) = 0 AndAlso ok Then
            If best < 0 OrElse tH(b) > tH(best) Then best = b
        End If
    Next
    used(best) = 1
    Return best
End Function

' Billboard hangs a glowing glyph panel of neon colour g on tower b, 0.25 m off the facade: on the wall
' that faces the avenue (side 0) or on the south wall (side 1), w wide and ht tall around height y. The
' first panel of a colour carries the paint, the others are copies. Glow 4 on cyan is luminance 2.57
' and 5 on magenta 1.35, so a panel never passes 2.6.
Sub Billboard(g As Integer, b As Integer, side As Integer, w As Double, ht As Double, y As Double)
    Dim e As Integer
    If master(g) = 0 Then
        e = CreateCube()
        EntityTexture e, glyphTex
        EntityTexture e, glyphTex, "emissive"
        EntityEmissive e, NeonCol(g), NeonGlow(g)
        EntityPBR e, 0.2, 0.4
        master(g) = e
    Else
        e = CopyEntity(master(g))
    End If
    If side = 1 Then
        ScaleEntity e, w, ht, 0.3
        PositionEntity e, (tX0(b) + tX1(b)) / 2, y, tZ1(b) + 0.25
    ElseIf tX1(b) < 0 Then
        ScaleEntity e, 0.3, ht, w
        PositionEntity e, tX1(b) + 0.25, y, (tZ0(b) + tZ1(b)) / 2
    Else
        ScaleEntity e, 0.3, ht, w
        PositionEntity e, tX0(b) - 0.25, y, (tZ0(b) + tZ1(b)) / 2
    End If
End Sub

' BuildSkyline makes the aviation lights, the neon outlines and the billboards.
Public Sub BuildSkyline()
    Dim b, g, n, k As Integer
    Dim cx, cz, top, w As Double
    glyphTex = MakeGlyphs()
    For g = 0 To 3
        lightM(g) = CreateMesh()
        neonM(g) = CreateMesh()
        blinkOn(g) = -1
    Next
    For b = 0 To buildings - 1
        If tH(b) > 80 Then
            cx = (tX0(b) + tX1(b)) / 2
            cz = (tZ0(b) + tZ1(b)) / 2
            top = tH(b) * 1.22
            BoxTo lightM(n Mod 4), cx - 0.7, cz - 0.7, cx + 0.7, cz + 0.7, top, top + 1.4
            n += 1
        End If
    Next
    For k = 0 To 11
        Outline neonM(k Mod 4), Tallest(0), k
    Next
    For g = 0 To 3
        EntityColor neonM(g), NeonCol(g)
        EntityEmissive neonM(g), NeonCol(g), NeonGlow(g)
        EntityColor lightM(g), RGB(120, 10, 10)
    Next
    For b = 0 To buildings - 1
        used(b) = 0
    Next
    For k = 0 To 2
        b = Tallest(1)
        w = Min(14.0, (tZ1(b) - tZ0(b)) * 0.85)
        Billboard 1 - k Mod 2, b, 0, w, 30, tH(b) * 0.55
    Next
    For k = 0 To 2
        b = Tallest(-1)
        w = Min(18.0, (tX1(b) - tX0(b)) * 0.9)
        Billboard k Mod 2, b, 1, w, 36, tH(b) * 0.8
    Next
End Sub

' UpdateSkyline blinks the aviation lights once a second, each mesh a quarter second after the last
' (the mesh changes only when its state does).
Public Sub UpdateSkyline(st As Double)
    Dim g, isOn As Integer
    For g = 0 To 3
        isOn = CInt(Int(st * 2 + g * 0.5)) Mod 2
        If isOn <> blinkOn(g) Then
            blinkOn(g) = isOn
            EntityEmissive lightM(g), RGB(255, 24, 24), 6 * isOn
        End If
    Next
End Sub
```

- [ ] **Step 3: Create the air module**

File: `internal/wasbas/examples/neoncity/air.bas`
```basic
' air.bas - the night air: a violet city-glow sky with haze of the same colour (fog matches the
' horizon, so no band shows), a dim moon and a violet fill, six neon street lights whose glare
' streaks the wet avenue, bloom at 1.2, and thin fast rain around the camera from a streak sprite
Import city

' EXPOSURE is the one exposure knob (CR-C7); the screenshot review tunes it.
Public Const EXPOSURE = 1.0
Const RAINRATE = 420
Const STREETI = 900
Public Dim rain, rainCount As Integer
Dim streetCol() As Integer = {RGB(255, 60, 200), RGB(60, 220, 255), RGB(255, 150, 60), RGB(150, 100, 255), RGB(60, 220, 255), RGB(255, 60, 200)}
Dim debt As Double

' BuildAir sets sky, haze, bloom and lights, and makes the rain emitter: its +Y turned down with an
' 8 degree slant, drops at 18 m/s for 1.3 s, drawn with a one-pixel streak sprite.
Public Sub BuildAir()
    Dim e, i, img, y As Integer
    WorldSky RGB(6, 8, 22), RGB(58, 32, 86), RGB(58, 32, 86)
    WorldEnvironment 1.5
    WorldExposure EXPOSURE
    WorldShadows False
    WorldFogDensity RGB(58, 32, 86), 0.0022
    WorldBloom 1.2, 0.6, 0.9
    e = CreateLight("directional", RGB(140, 160, 255), 0.6)
    RotateEntity e, -35, 150, 0
    e = CreateLight("hemisphere", RGB(80, 60, 150), 1.5)
    LightColor e, RGB(80, 60, 150), 1.5, RGB(30, 20, 40)
    For i = 0 To 5
        e = CreateLight("point", streetCol(i), STREETI)
        PositionEntity e, 0, 9, 250 - 100 * i
        LightRange e, 90
    Next
    img = CreateImage(16, 16)
    For y = 0 To 15
        SetPixel img, 7, y, RGB(60 + y * 12, 64 + y * 12, 72 + y * 11)
    Next
    rain = CreateEmitter(6000, CreateTexture(img))
    RotateEntity rain, 172, 20, 0
    EmitterRate rain, 0, 1.3
    EmitterMotion rain, 18, 2, 0, 0, 0
    EmitterLook rain, RGB(90, 100, 130), RGB(70, 80, 110), 0.55, 0.55
End Sub

' UpdateRain starts RAINRATE bursts of ten drops a second at random points of a 56 x 56 x 12 m box
' 6-18 m above px, py, pz (main passes the camera half a second ahead): about 5,460 drops at once.
Public Sub UpdateRain(px As Double, py As Double, pz As Double, dt As Double)
    debt += dt * RAINRATE
    Do While debt >= 1
        debt -= 1
        PositionEntity rain, px + NextRandom(561) / 10 - 28, py + 6 + NextRandom(121) / 10, pz + NextRandom(561) / 10 - 28
        EmitBurst rain, 10
        rainCount += 10
    Loop
End Sub
```

- [ ] **Step 4: Create the traffic module**

File: `internal/wasbas/examples/neoncity/traffic.bas`
```basic
' traffic.bas - 60 flying cars on ten looping lanes 1.4 km long above the streets (each a dark body with
' a white headlight bar and a tail bar in its neon colour, trailing light), a police cruiser with a
' flashing light bar and its siren, whooshes as cars pass the camera, and the hum and the rain at the
' listener
Import city

Public Const CARS = 60
Public Dim whooshes, police As Integer
Dim laneX() As Integer = {0, 0, 0, 0, 0, 0, 1, 1, 1, 1}
Dim laneDir() As Integer = {-1, 1, 1, -1, 1, -1, 1, -1, 1, -1}
Dim laneAt() As Double = {4, -4, -112, 112, 224, -224, 0, 112, -112, 224}
Dim laneY() As Double = {24, 30, 30, 52, 38, 60, 28, 36, 50, 64}
Dim laneV() As Double = {0, 0, 28, 36, 32, 26, 30, 34, 28, 38}
Dim laneN() As Integer = {14, 14, 4, 4, 4, 4, 4, 4, 4, 4}
Dim carLane(59) As Integer
Dim carH(59) As Integer
Dim carOff(59) As Double
Dim nextWhoosh(60) As Double
Dim trail(3) As Integer
Dim redBar, blueBar, sHum, sRain, sSiren, sWhoosh As Integer
Dim policeX As Double
Dim frame As Integer

' Heading is the yaw of lane L's cars (forward is -Z turned by yaw; yaw 90 faces -X).
Function Heading(L As Integer) As Double
    If laneX(L) = 1 Then Return -90.0 * laneDir(L)
    Return 90.0 + 90 * laneDir(L)
End Function

' Bar adds a box sx x sy x sz at x, y, z under pivot p, glowing in c at k (k 0: no glow).
Function Bar(p As Integer, x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double, c As Integer, k As Double) As Integer
    Dim e As Integer = CreateCube()
    ScaleEntity e, sx, sy, sz
    PositionEntity e, x, y, z
    EntityColor e, RGB(40, 40, 46)
    If k > 0 Then EntityEmissive e, c, k
    EntityParent e, p
    Return e
End Function

' CarMaster builds a car of colour group g at the origin facing -Z: a dark metal body, a headlight bar
' RGB(200,225,255) x 3.2 (luminance 2.35) and a tail bar in the group's neon colour.
Function CarMaster(g As Integer) As Integer
    Dim p As Integer = CreatePivot()
    Dim e As Integer = Bar(p, 0, 0, 0, 1.8, 0.55, 3.8, 0, 0)
    EntityColor e, RGB(28, 30, 38)
    EntityPBR e, 0.8, 0.3
    e = Bar(p, 0, 0.05, -1.92, 1.6, 0.12, 0.08, RGB(200, 225, 255), 3.2)
    e = Bar(p, 0, 0.08, 1.92, 1.7, 0.22, 0.1, NeonCol(g), NeonGlow(g))
    Return p
End Function

' BuildTraffic makes four car masters and their trail emitters (the colour is per emitter), 56 copies,
' the police cruiser and the four sounds.
Public Sub BuildTraffic()
    Dim i, j, L, g, e As Integer
    Dim m(3) As Integer
    For g = 0 To 3
        m(g) = CarMaster(g)
        trail(g) = CreateEmitter(2400)
        EmitterRate trail(g), 0, 1.1
        EmitterMotion trail(g), 0, 0, 0, 0, 0
        EmitterLook trail(g), NeonCol(g), RGB(10, 6, 20), 1.2, 0.3
    Next
    laneV(0) = 1400 / 60
    laneV(1) = 1400 / 60
    i = 0
    For L = 0 To 9
        For j = 0 To laneN(L) - 1
            carLane(i) = L
            If L = 0 Then
                carOff(i) = 10 + j * 6
            ElseIf L = 1 Then
                carOff(i) = 660 + j * 8
                If j >= 7 Then carOff(i) = 1360 + (j - 7) * 8
            Else
                carOff(i) = j * 350 + NextRandom(120)
            End If
            If i < 4 Then carH(i) = m(i) Else carH(i) = CopyEntity(m(i Mod 4))
            RotateEntity carH(i), 0, Heading(L), 0
            i += 1
        Next
    Next
    police = CreatePivot()
    e = Bar(police, 0, 0, 0, 2, 0.6, 4.2, 0, 0)
    EntityColor e, RGB(210, 214, 224)
    EntityPBR e, 0.6, 0.3
    e = Bar(police, 0, 0.05, -2.12, 1.8, 0.12, 0.08, RGB(200, 225, 255), 3.2)
    redBar = Bar(police, -0.45, 0.4, 0, 0.8, 0.16, 0.4, 0, 0)
    blueBar = Bar(police, 0.45, 0.4, 0, 0.8, 0.16, 0.4, 0, 0)
    RotateEntity police, 0, -90, 0
    policeX = 0
    sHum = LoadSound("assets/hum.wav")
    sRain = LoadSound("assets/rain.wav")
    sSiren = LoadSound("assets/siren.wav")
    sWhoosh = LoadSound("assets/whoosh.wav")
End Sub

' StartAmbience loops the city's hum and the rain at the listener.
Public Sub StartAmbience(listener As Integer)
    EmitSound sHum, listener, 0.9, 1, True
    EmitSound sRain, listener, 0.5, 1, True
End Sub

' Whoosh lets car h at x, y, z whoosh past the camera at cx, cy, cz: within 24 m, once per 4 s per
' car (slot i), at most three a frame (n counts them).
Function Whoosh(i As Integer, h As Integer, x As Double, y As Double, z As Double, cx As Double, cy As Double, cz As Double, st As Double, n As Integer) As Integer
    If n >= 3 OrElse st < nextWhoosh(i) Then Return n
    If (x - cx) * (x - cx) + (y - cy) * (y - cy) + (z - cz) * (z - cz) >= 576 Then Return n
    EmitSound sWhoosh, h, 1.3, 0.85 + NextRandom(30) / 100
    nextWhoosh(i) = st + 4
    whooshes += 1
    Return n + 1
End Function

' UpdateTraffic moves every car along its lane (wrapping at +-700 m, outside the city in the haze),
' trails it, whooshes it past the camera, and flies the police over x = 0 at st = 30, 60, 90 ...
' with its siren from x = -150 and its light bar flashing at 4 Hz.
Public Sub UpdateTraffic(st As Double, cx As Double, cy As Double, cz As Double)
    Dim i, L, n, flash As Integer
    Dim u, s, x, y, z As Double
    For i = 0 To CARS - 1
        L = carLane(i)
        u = laneV(L) * st + carOff(i)
        u = u - Int(u / 1400) * 1400
        s = laneDir(L) * (u - 700)
        y = laneY(L)
        If laneX(L) = 1 Then
            x = s
            z = laneAt(L)
        Else
            x = laneAt(L)
            z = s
        End If
        PositionEntity carH(i), x, y, z
        If (frame + i) Mod 2 = 0 Then
            If laneX(L) = 1 Then PositionEntity trail(i Mod 4), x - 2.1 * laneDir(L), y + 0.08, z Else PositionEntity trail(i Mod 4), x, y + 0.08, z - 2.1 * laneDir(L)
            EmitBurst trail(i Mod 4), 1
        End If
        n = Whoosh(i, carH(i), x, y, z, cx, cy, cz, st, n)
    Next
    frame += 1
    u = (st - 30) * 1400 / 30 + 700
    x = u - Int(u / 1400) * 1400 - 700
    PositionEntity police, x, 46, 3
    If policeX < -150 AndAlso x >= -150 Then EmitSound sSiren, police, 4, 1
    policeX = x
    n = Whoosh(60, police, x, 46, 3, cx, cy, cz, st, n)
    flash = CInt(Int(st * 8)) Mod 2
    EntityEmissive redBar, RGB(255, 30, 30), 8 * flash
    EntityEmissive blueBar, RGB(40, 90, 255), 10 * (1 - flash)
End Sub
```

- [ ] **Step 5: Create the camera module**

File: `internal/wasbas/examples/neoncity/flight.bas`
```basic
' flight.bas - the camera: a 60 s Catmull-Rom flyover with two closed splines of 12 points, 5 s apart, one
' for the eye and one for the aim: a skyline approach from the south, the dive into the main avenue,
' a canyon run beside two platoons of cars, a rise along the west face of one tower (16 m off, aim
' up to 28 degrees) that crests over its roof and looks down on the city, a pass over the landmark
' crowns and a swing back to the start; and free flight (C), steered with W A S D Q E, the arrow keys
' or a drag. Only + - * / and Sqr move the camera, so the model log is exact and the whoosh test sees
' the same positions in Go and Node. The points were checked against the tower data: 8.3 m or more
' from every tower in the avenue, 13 m or more from the other towers and 12.9 m from the hero tower
' during the rise and the pass.

Public Const LOOPLEN = 60
Public Dim cam As Integer
Public Dim freeMode As Boolean
Public Dim camX, camY, camZ, velX, velZ As Double
Dim ptX() As Double = {90, 60, 25, 0, -1, -1, 0.5, -2, -3.5, 0, -1, -10}
Dim ptY() As Double = {90, 84, 76, 50, 24, 22, 22, 30, 88, 160, 162, 150}
Dim ptZ() As Double = {560, 470, 395, 300, 190, 105, 22, -56, -68, -70, 70, 300}
Dim aimPX() As Double = {0, 0, 0, 0, 0, 0, 0.5, 24, 24, 60, 60, 30}
Dim aimPY() As Double = {130, 125, 80, 34, 27, 28, 56, 50, 108, 135, 146, 135}
Dim aimPZ() As Double = {0, 0, 150, 190, 100, 30, -25, -84, -96, -25, 30, -20}
Dim aimX, aimY, aimZ, dirX, dirY, dirZ As Double

' MakeCamera makes the camera; the positional sounds are heard from it.
Public Sub MakeCamera()
    cam = CreateCamera(60)
    CameraRange cam, 0.5, 1500
    SoundListener cam
End Sub

' Spline is the closed Catmull-Rom curve through the 12 values of a at u (0-12, 5 s a span).
Function Spline(a() As Double, u As Double) As Double
    Dim i As Integer = CInt(Int(u))
    Dim f As Double = u - i
    Dim p0 As Double = a((i + 11) Mod 12)
    Dim p1 As Double = a(i Mod 12)
    Dim p2 As Double = a((i + 1) Mod 12)
    Dim p3 As Double = a((i + 2) Mod 12)
    Return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f)
End Function

' Flyover places the camera at show time st: the eye and the aim on their own splines, and the
' velocity for the rain.
Public Sub Flyover(st As Double)
    Dim u As Double = (st - Int(st / LOOPLEN) * LOOPLEN) / 5
    Dim nx, nz As Double
    camX = Spline(ptX, u)
    camY = Spline(ptY, u)
    camZ = Spline(ptZ, u)
    aimX = Spline(aimPX, u)
    aimY = Spline(aimPY, u)
    aimZ = Spline(aimPZ, u)
    nx = Spline(ptX, u + 0.02)
    nz = Spline(ptZ, u + 0.02)
    velX = (nx - camX) * 10
    velZ = (nz - camZ) * 10
    PositionEntity cam, camX, camY, camZ
    LookAt cam, aimX, aimY, aimZ
End Sub

' EnterFree starts free flight at the flyover's pose, looking where it looked.
Public Sub EnterFree()
    Dim n As Double
    dirX = aimX - camX
    dirY = aimY - camY
    dirZ = aimZ - camZ
    n = Sqr(dirX * dirX + dirY * dirY + dirZ * dirZ)
    If n < 0.001 Then
        dirX = 0
        dirY = 0
        dirZ = -1
    Else
        dirX = dirX / n
        dirY = dirY / n
        dirZ = dirZ / n
    End If
    freeMode = True
End Sub

' FlyFree steers free flight: Left/Right and a sideways drag turn by the small-angle rotation
' (c = 1 - a*a/2, s = a), Up/Down and a vertical drag tilt (kept within +-0.85), W S A D Q E move at
' 30 m/s (Shift 90), and the camera stays inside the city box, 3-400 m up.
Public Sub FlyFree(dt As Double, mdx As Integer, mdy As Integer, held As Boolean)
    Dim a As Double = 0
    Dim v As Double = 30
    Dim c, s, nx, h, ox, oz As Double
    If KeyDown(KEY_LEFT) Then a += 1.2 * dt
    If KeyDown(KEY_RIGHT) Then a -= 1.2 * dt
    If KeyDown(KEY_UP) Then dirY += 0.8 * dt
    If KeyDown(KEY_DOWN) Then dirY -= 0.8 * dt
    If held Then
        a -= mdx * 0.004
        dirY -= mdy * 0.004
    End If
    c = 1 - a * a / 2
    s = a
    nx = dirX * c + dirZ * s
    dirZ = dirZ * c - dirX * s
    dirX = nx
    dirY = Max(-0.85, Min(0.85, dirY))
    h = Sqr(dirX * dirX + dirZ * dirZ)
    dirX = dirX / h * Sqr(1 - dirY * dirY)
    dirZ = dirZ / h * Sqr(1 - dirY * dirY)
    h = Sqr(dirX * dirX + dirZ * dirZ)
    If KeyDown(KEY_SHIFT) Then v = 90
    ox = camX
    oz = camZ
    If KeyDown(KEY_W) Then
        camX += dirX * v * dt
        camY += dirY * v * dt
        camZ += dirZ * v * dt
    End If
    If KeyDown(KEY_S) Then
        camX -= dirX * v * dt
        camY -= dirY * v * dt
        camZ -= dirZ * v * dt
    End If
    If KeyDown(KEY_D) Then
        camX -= dirZ / h * v * dt
        camZ += dirX / h * v * dt
    End If
    If KeyDown(KEY_A) Then
        camX += dirZ / h * v * dt
        camZ -= dirX / h * v * dt
    End If
    If KeyDown(KEY_E) Then camY += v * dt
    If KeyDown(KEY_Q) Then camY -= v * dt
    camX = Max(-650.0, Min(650.0, camX))
    camY = Max(3.0, Min(400.0, camY))
    camZ = Max(-650.0, Min(650.0, camZ))
    velX = (camX - ox) / Max(0.008, dt)
    velZ = (camZ - oz) / Max(0.008, dt)
    PositionEntity cam, camX, camY, camZ
    LookAt cam, camX + dirX, camY + dirY, camZ + dirZ
End Sub
```

- [ ] **Step 6: Create the main program**

File: `internal/wasbas/examples/neoncity/main.bas`
```basic
' Neon City
' ----------------------------------------------------------------------------
' Shows: 576 towers in one built mesh (CreateMesh, AddVertex, AddTriangle) with
' a SetPixel window texture as colour and emissive map, wet streets, neon signs,
' blinking aviation lights, neon outlines and billboards, a night WorldSky with
' haze, strong bloom, 3,200 star points, 61 flying cars with particle trails,
' rain from a streak sprite, and looping and positional sound. Six modules;
' the camera moves without Sin or Cos.
'
' A 60 s flyover rises from a skyline approach to the main avenue, races under the
' traffic lanes while a police cruiser crosses with its siren, climbs along a
' tower's windows and sweeps over the roofs. C switches to free flight: W A S D
' fly, Q E sink and rise, the arrow keys or a drag look around, Shift is fast.
' F shows the frame times, Esc quits.
Import city
Import air
Import traffic
Import skyline
Import flight

Dim st, dt, hintT As Double
Dim hud As Boolean
Dim t0, t1, tick, ringAt, cpuSum, mx, my, lastMX, lastMY As Integer
Dim cpuRing(63) As Integer
Dim frmRing(63) As Integer
Dim cpuHist(99) As Integer
Dim frmHist(99) As Integer

' Sample keeps the CPU and frame times (ms) of the last 64 frames in rings with histograms.
Sub Sample(cpu As Integer, frm As Integer)
    Dim j As Integer = ringAt Mod 64
    If ringAt >= 64 Then
        cpuSum -= cpuRing(j)
        cpuHist(cpuRing(j)) -= 1
        frmHist(frmRing(j)) -= 1
    End If
    cpuRing(j) = Max(0, Min(99, cpu))
    frmRing(j) = Max(0, Min(99, frm))
    cpuSum += cpuRing(j)
    cpuHist(cpuRing(j)) += 1
    frmHist(frmRing(j)) += 1
    ringAt += 1
End Sub

' Quantile is the smallest ms value that at least q percent of the sampled frames do not exceed.
Function Quantile(hist() As Integer, q As Integer) As Integer
    Dim n As Integer = Min(ringAt, 64)
    Dim acc, v As Integer
    For v = 0 To 99
        acc += hist(v)
        If acc * 100 >= q * n Then Return v
    Next
    Return 99
End Function

' Tenths writes sum / n with one decimal, from integers only.
Function Tenths(sum As Integer, n As Integer) As String
    Dim v As Integer
    If n = 0 Then Return "0.0"
    v = (sum * 10 + n \ 2) \ n
    Return (v \ 10) & "." & (v Mod 10)
End Function

' Titles: the title card at the bottom left, from 0.8 s to 6.5 s.
Sub Titles()
    Dim a As Double = Min(1.0, Max(0.0, st - 0.8)) * Min(1.0, Max(0.0, 6.5 - st))
    If a <= 0 Then Exit Sub
    SetAlpha a
    TextSize 34
    DrawText 64, 612, "NEON CITY", RGB(120, 236, 255)
    TextSize 14
    DrawText 66, 654, buildings & " towers    " & (CARS + 1) & " flying cars    5,460 raindrops    one wet night", RGB(214, 170, 236)
    SetAlpha 1
End Sub

' Label shows the flyover's clock (from integers) or FREE FLIGHT at the top right.
Sub Label()
    Dim s As Integer = CInt(Int(st - Int(st / LOOPLEN) * LOOPLEN))
    Dim txt As String = "FLYOVER   0:" & s
    If s < 10 Then txt = "FLYOVER   0:0" & s
    If freeMode Then txt = "FREE FLIGHT"
    SetAlpha 0.5
    Rect 1060, 20, 196, 34, RGB(8, 4, 16)
    SetAlpha 1
    TextSize 14
    DrawText 1074, 29, txt, RGB(120, 230, 255)
End Sub

' Panel is the F key's frame-time panel (P6 Part 0 section 10.3).
Sub Panel()
    SetAlpha 0.6
    Rect 16, 16, 392, 96, RGB(8, 6, 14)
    SetAlpha 1
    TextSize 14
    DrawText 28, 26, "CPU     avg " & Tenths(cpuSum, Min(ringAt, 64)) & " ms    p95 " & Quantile(cpuHist, 95) & " ms", RGB(170, 255, 190)
    DrawText 28, 46, "FRAME   median " & Quantile(frmHist, 50) & " ms", RGB(170, 255, 190)
    DrawText 28, 66, "CARS    " & (CARS + 1) & "    WHOOSHES " & whooshes, RGB(220, 230, 245)
    DrawText 28, 86, "RAIN    " & Min(rainCount, 5460) & " drops    TOWERS " & buildings, RGB(220, 230, 245)
End Sub

' DrawOverlay is the 2D layer: the title card, the controls hint for five seconds (top in the flyover,
' bottom in free flight), the clock and the F panel.
Sub DrawOverlay()
    Dim a As Double = Min(1.0, Max(0.0, 5 - hintT))
    Dim y As Double = 30
    Dim hint As String = "C free flight      W A S D Q E fly      ARROWS or DRAG look      SHIFT fast      F stats      ESC quit"
    If freeMode Then y = 688 Else Titles
    If a > 0 Then
        SetAlpha a * 0.45
        Rect 0, y - 12, 1280, 40, RGB(0, 0, 0)
        SetAlpha a
        TextSize 15
        DrawText 640 - Len(hint) * 4.1, y, hint, RGB(236, 220, 255)
        SetAlpha 1
    End If
    Label
    If hud Then Panel
End Sub

' The show: build once, then one frame per Flip until Esc. A frame's CPU time runs from the end of
' Flip to the end of the 2D layer (section 10.3).
Screen 1280, 720
BuildCity
BuildSkyline
BuildAir
MakeCamera
BuildTraffic
StartAmbience cam
Do
    If KeyHit(KEY_ESCAPE) Then End
    tick = Millisecs()
    Sample t1 - t0, tick - t0
    t0 = tick
    dt = Min(0.05, DeltaTime())
    st += dt
    hintT += dt
    mx = MouseX()
    my = MouseY()
    If KeyHit(KEY_F) Then hud = Not hud
    If KeyHit(KEY_C) Then
        If freeMode Then freeMode = False Else EnterFree
        hintT = 0
    End If
    If freeMode Then
        FlyFree dt, mx - lastMX, my - lastMY, MouseDown(1)
    Else
        Flyover st
    End If
    lastMX = mx
    lastMY = my
    UpdateSkyline st
    UpdateTraffic st, camX, camY, camZ
    UpdateRain camX + velX * 0.5, camY, camZ + velZ * 0.5, dt
    PositionEntity stars, camX, camY, camZ
    RenderWorld cam
    DrawOverlay
    t1 = Millisecs()
    Flip
Loop
```

- [ ] **Step 7: Create `meta.json` and `expect.json`**

File: `internal/wasbas/examples/neoncity/meta.json`
```json
{
  "id": "neoncity",
  "order": 30,
  "tags": ["graphics", "sound", "performance", "showcase"],
  "title": {
    "en": "Neon City",
    "de": "Neon-Stadt"
  },
  "description": {
    "en": "A rainy night over a city of 576 glowing towers. A 60 s flyover dives from the stars into the main avenue, races down a canyon of neon blade signs under lanes of flying cars with light trails while a police cruiser crosses overhead with its siren, and climbs over the skyline again. Press C to fly freely with W A S D, Q E and the arrow keys or a drag. One built mesh with a painted window texture, wet reflective streets, violet haze, strong bloom, 3,200 stars, 61 cars, 5,400 raindrops, and a city hum, whooshes and a siren in 3D sound.",
    "de": "Eine Regennacht über einer Stadt aus 576 leuchtenden Türmen. Ein Flug von 60 Sekunden taucht aus den Sternen in die Hauptstraße, rast durch eine Schlucht aus Neon-Schildern unter Spuren fliegender Autos mit Lichtschweifen, während ein Polizeigleiter mit Sirene darüber kreuzt, und steigt wieder über die Skyline. Mit C fliegt man frei mit W A S D, Q E und den Pfeiltasten oder durch Ziehen. Ein selbst gebautes Mesh mit gemalter Fenstertextur, nasse spiegelnde Straßen, violetter Dunst, starkes Bloom, 3.200 Sterne, 61 Autos, 5.400 Regentropfen und ein Stadtbrummen, Vorbeiflüge und eine Sirene in 3D-Klang."
  }
}
```

File: `internal/wasbas/examples/neoncity/expect.json`
```json
{
  "frames": 120,
  "key_events": [
    {"frame": 20, "key": "F", "hold": 1},
    {"frame": 60, "key": "C", "hold": 1},
    {"frame": 62, "key": "W", "hold": 20},
    {"frame": 100, "key": "C", "hold": 1}
  ]
}
```
The run covers:
- the whole build;
- 60 flyover frames with traffic, trails, rain and stars;
- the F panel;
- free flight with W held for 20 frames;
- the return to the flyover.

No whoosh fires in 120 frames, because the camera is more than 100 m from every lane at 0–2 s. The function `Whoosh` is still compiled and called.

- [ ] **Step 8: Ship the last demo (F.2)**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
var pendingDemos = map[string]bool{"neoncity": true}
```
New:
```go
var pendingDemos = map[string]bool{}
```

- [ ] **Step 9: Size check**

```bash
wc -l internal/wasbas/examples/neoncity/*.bas
gofmt -l internal/wasbas/examples/examples_test.go
```
Expected:
- six files, each at most 300 lines: 291 (city), 148 (skyline), 54 (air), 152 (traffic), 134 (flight) and 159 (main);
- `gofmt -l` prints nothing.

- [ ] **Step 10: Write the goldens (neoncity only)**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '^TestDemos$/^all$/^neoncity$' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
git status --porcelain -- internal/wasbas/examples
```
Expected:
- `L1: N steps (limit 30000000), 120 frames`, with N below 8,000,000 (7,377,320 in the dry run). The painted images and the 576 towers are most of it.
- three `--- PASS` lines and `ok`.
- Porcelain lists ` M internal/wasbas/examples/examples_test.go` and nine `??` lines, one per new file in `neoncity/`: `air.bas`, `city.bas`, `expect.json`, `expect.out`, `flight.bas`, `main.bas`, `meta.json`, `skyline.bas`, `traffic.bas` (`assets/` has been tracked since F2). `.gitignore:109` (`*.log`) hides `expect.log`; it exists all the same, and the Step 13 commit line names it.

Then check `head -c 2000 internal/wasbas/examples/neoncity/expect.log` (the `counts` line runs about 1,500 bytes before the `wb_snd` keys):
- `counts` include `wb_g3d.create_mesh":9`, `wb_g3d.add_vertex`, `wb_g3d.add_triangle`, `wb_g3d.create_texture":5`, `wb_g3d.add_point":3200`, `wb_snd.load_sound":4`, `wb_snd.emit_sound":2` and `wb_g3d.emit_burst`.

On a failure, follow *Breaks and fixes* and rerun this step.

- [ ] **Step 11: Run the gallery tests**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/examples -run '(?i)(TestDemos|TestDemoMeta|TestExamplesAPI|TestLoadDemoAssets)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)|/(neoncity|orrery|cascade)'
```
Expected:
- PASS lines for `TestDemos/all/neoncity`, `…/orrery` and `…/cascade`, and for `TestDemos`, `TestDemoMeta`, `TestExamplesAPI` and `TestLoadDemoAssets`, then `ok`;
- no `FAIL`.

- [ ] **Step 12: Node model run against the Go goldens**

```bash
npm run test:wasbas 2>&1 | tail -n 3
```
Expected: `wasbas: <n> cases, <m> runs, 30 demos OK`.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): Neon City 3D showcase demo (P6 F5)" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/neoncity/main.bas internal/wasbas/examples/neoncity/city.bas internal/wasbas/examples/neoncity/skyline.bas internal/wasbas/examples/neoncity/air.bas internal/wasbas/examples/neoncity/traffic.bas internal/wasbas/examples/neoncity/flight.bas internal/wasbas/examples/neoncity/meta.json internal/wasbas/examples/neoncity/expect.json internal/wasbas/examples/neoncity/expect.out internal/wasbas/examples/neoncity/expect.log
```
Expected:
- detect-changes reports PARTIAL because of foreign dirty files; note it;
- the commit names eleven paths.

**Review checklist** (coordinator, §10.5). Run the gallery copy in the pane and take screenshots at 3 s, 10 s and 25 s, plus one interaction.

| When | The screenshot should show |
|---|---|
| 3 s | **High approach**, about 150 m over the south-east edge, looking west and down. The city spreads out as a grid of warm and cool window lights. The tall centre towers rise to the right in violet haze, and the far edge melts into the violet horizon with no band. Stars fill the upper sky. Neon trails cross on the lanes. Faint rain streaks are near the lens. "NEON CITY" and its subtitle sit at the bottom left, the hint at the top, and "FLYOVER 0:03" at the top right. |
| 10 s | **Dive into the avenue**, at about 90 m just south of the city. The camera looks down the main avenue: a canyon of lit towers with rows of blade signs (magenta, cyan, amber, violet) with bloom halos. Pools of coloured street light lie on the wet asphalt, with long glossy reflection streaks. Two lanes of cars with light trails run along the avenue above street level. |
| 25 s | **Canyon run**, 20 m up at z = 100, looking along −Z down the avenue. Towers up to 180 m rise on both sides, and blade signs pass close. Cars on the 34 m and 42 m lanes overtake and oncome 8–22 m overhead, with trails and white headlights. The wet street mirrors the cyan and magenta lights. The rain is visible against the dark facades. The police cruiser is not yet in view: it is at x ≈ −233 and crosses at 30 s. |

**Interaction.** At about 27 s, press C and hold W with Shift.
- The label shows FREE FLIGHT and the hint reappears at the bottom.
- The camera races down the avenue. A drag or the arrow keys turn it.
- Whooshes sound as cars pass within 24 m. At 30 s the police cruiser crosses overhead along x, flashing red and blue, with its siren rising since 26.8 s.
- Fly up between the towers with E: the stars stay fixed in the sky as the view turns.
- Press C: the view cuts back to the flyover at its current time.

**Luminance targets.** Advisory: the visual review supersedes them, as for cascade. Measure on the HDR scene target before bloom, linear Rec. 709.

| # | Region | Shot | Predicted | Target |
|---|---|---|---|---|
| L1 | A warm lit window on a near facade | 10 s or 25 s | 0.90 | max 0.75–1.1, crisp with no halo |
| L2 | A cyan blade-sign tube; a magenta one | 25 s | 2.57; 1.35 | max 2.2–3.2; 1.1–1.6, with halos and the hue kept |
| L3 | Wet street under a cyan light, off the streak; the reflection streak | 25 s | 0.067; clamped high | mean 0.03–0.12; streak max ≥ 4 |
| L4 | Sky just above the skyline | 3 s | 0.026 | mean 0.015–0.05, with B > R > G (violet) |
| L5 | A rain streak against a dark facade | 25 s | +0.05–0.12 | streak max minus facade mean 0.03–0.15 |

**Frame budget.** Press F at about 12 s and read the panel at about 25 s (canyon, the heaviest view):
- CPU avg ≤ 10 ms and p95 ≤ 16 ms;
- FRAME median ≤ 34 ms;
- RAIN 5460, CARS 61.

Expected cost per frame:
- about 24 rain calls, 122 car and trail calls, and about 7,000 particles stepped in JS;
- about 230 draw calls: the city mesh, 72 signs, 61 × 3 car meshes, 5 emitters, the stars and the streets;
- 8 lights and no shadow pass.

**Polish levers:**
- **Light:**
  1. `EXPOSURE` (`air.bas`);
  2. `WINGLOW` 1.4 (`city.bas`): lower it if windows haze, raise it towards 1.6 for a brighter city;
  3. `neonK` per colour;
  4. `STREETI` 900 and `LightRange` 90;
  5. `WorldBloom` 1.2 / 0.6 / 0.9 (§10.4 keeps the strength near 1.2);
  6. fog 0.0022 (higher hides the stars).
- **Look:** the window mix (18/12/4 %), the asphalt and pavement tones, the sign count and sizes.
- **Motion:** the spline points `ptX`/`ptY`/`ptZ` (keep x = 0 in the canyon), the 0.3 look-down, the police timing (`st − 30`), and the lane heights and speeds.
- **If over budget, in this order:**
  1. `RAINRATE` 700 → 500, which leaves 3,900 drops and breaks §10.4's 5,000, so only with the user's consent;
  2. trail life 0.55 → 0.4;
  3. street lights 6 → 4;
  4. cars per lane 6 → 5, which keeps 50 cars.

**Polish folded in (F8, review loop 1-2, 2026-12-11).** The File blocks above hold the demo after two coordinator review rounds (`C:/disposable/wasbas/p6/review/neoncity-review-1.md` and `-2.md`, dry commits ecbeb2cb7 and 54f48e510). Where the design notes above differ, the code wins:
- New module `skyline.bas` (called from `main.bas`): 24 red aviation lights on the towers over 80 m in 4 meshes, blinking at 1 Hz a quarter second apart (a mesh is touched only when its state changes); neon outlines (crown rim, crown corners, roof rim) on the 12 tallest towers in 4 colour meshes, with 4 full-height corner strips on the 6 tallest; 6 holographic billboards, 3 on the avenue walls and 3 on south walls, glow at most 2.6.
- Facade texture 256 x 256: 32 bays of 1.6 m by 16 floors of 3.2 m with floor bands, frames and mullions; dark glass about RGB(22-26, 26-30, 40-45); lit windows in runs (whole floors warm, warm, cool and neon runs) plus scattered singles. It is the colour and the emissive map, `WINGLOW` 1.4. The tower data and their random calls are unchanged.
- A dark 8 km ground plane RGB(8, 5, 14) at y -0.4. The `WorldSky` ground colour equals the fog colour RGB(58, 32, 86), so the plane edge does not show.
- The flyover uses two closed 12-point splines, one for the eye and one for the aim: 0-12 s skyline approach (y 90 to 76), 12-18 s dive into the avenue, 18-30 s canyon run at y 22-24, at 30 s a look-up at the police, 35-45 s rise along the west face of tower 306 about 14-16 m off (pitch at most 29 degrees), crest at 45 s tilting down to -12 to -18 degrees, 47-58 s rooftop pass at y 160 over the landmark crowns, then back to the start.
- Traffic: lanes 0 and 1 at x +-4 run at 23.33 m/s, so one loop is 60 s. A 14-car convoy in lane 0 stays ahead of the camera from 18 to 31 s, and two 7-car platoons in lane 1 meet it at 29-31 s (7-11 cars within 60 m ahead every second). Trails live 1.1 s, 1.2 to 0.3 m, emitted every second frame. The police cruiser starts at x 0, so its siren sounds once per pass, not on frame 1 (the Self-review's `policeX` erratum is folded in).
- Rain: 420 bursts of 10 drops a second, about 5,460 alive.
- Measured: L1 7,377,320 steps; in the pane (rAF pumped at 60 Hz) the F panel shows CPU avg 1.5 ms, p95 2 ms. Goldens: `create_mesh` 9, `create_texture` 5, `emit_sound` 2.
- Open for the user's sign-off: during the rise (about 37-42 s) the neon corner strips close to the camera bloom over large parts of the frame.

## Self-review

### 1. Part 0 coverage

| Part 0 item | Where it is met |
|---|---|
| P6-15, §10.1 demo assets | **F1:** `Asset`, `Detail.Assets`, `loadAssets` with the caps (512 KiB per file, 1 MiB and 32 files per demo, name pattern); `assets` (omitempty, base64) in the detail route; `copyExample` uploads create-only through `/api/desktop/upload` before the `.bas` files and `wasbas.json`; `checkDemo` and `runDemos` pass the assets; `demoFiles` allows `assets/`; `.gitattributes` (CR-F2); security review. **F2:** the embed line (CR-F1). |
| P6-16, §10.2 generated assets | **F2:** `make-g3d-assets.mjs --demos` writes 12 files (1 GLB, 11 WAV). It uses seeded mulberry32 and no clock, and has its own GLB, PNG and WAV code with no download, font or library. Its caps match Go's. The F.3 table replaces §10.2's list (CR-F7). |
| §10.3 common bar | **F3–F5, each:** `Screen 1280, 720`; the F panel with CPU avg, p95 and FRAME median (`Sample`, `Quantile`, `Tenths`); a title card and a hint that fades after 5 s; ≤ 300 lines per `.bas` (Step 9 `wc -l` and TestDemoMeta); the demo's own LCG; meta in de and en; tags `^[a-z]+$` (1–4); orders 28, 29 and 30; `expect.json` with 120 frames; goldens from `-update`; no printed pick or physics value. |
| §10.4.1 `cascade` | **F3**, as polished: 377 dominoes in a spiral with rays and splitters, two ramps, 48 marbles, about 440 bodies; the tile floor (`EntityPBR 0.2, 0.25`); `WorldSun`, `WorldEnvironment`, key light with `LightShadow` 2048, `WorldShadows True`; three clack variants plus knock, volume from `CollisionSpeed`, pitch jitter, ≤ 12 per frame; a 20 s opening; drag orbit, click marble, R reset; HUD "fallen / total". Two deviations, see §3. |
| §10.4.2 `orrery` | **F4:** the F.4 GLB (20,148 triangles, 11 materials, 256² PNGs, clip "Orbit"); spot key with soft shadow, cool rim point, hemisphere fill; fog; about 2,340 motes in the beam; subtle sun bloom; orbit with inertia, zoom, limits and idle turn; looping tick, pick chime, keys 1–3. |
| §10.4.3 `neoncity` | **F5:** 576 towers with the 128² SetPixel window texture as colour and emissive map; streets `EntityPBR 0.6, 0.15`; violet fog RGB(58,32,86); night `WorldSky`; 3,200 star points; bloom 1.2; 61 emissive cars on 10 looping lanes with trails; rain of about 5,460 particles; looped hum (and rain) at the listener; positional whooshes; a distant siren; a 60 s spline flyover; free flight on C. |
| §10.5 review loop | The Review checklist in F3–F5 (3/10/25 s, one interaction, L1–L5 advisory, budget, levers). Polish is folded in, not written as F6–F8 tasks (CR-F8). |
| §13 minimal tests | **F1:** TestLoadDemoAssets plus one editor-unit check (CR-F4); the existing handler test proves omitempty (CR-F5). **F2:** a byte-identical rerun. **F3–F5:** no new test code (TestDemos L1/L2 plus three builds, TestDemoMeta, Node `test:wasbas`). |
| §14 commits | Each task ends with detect-changes (PARTIAL expected) and `commit-paths.sh` naming every path, including the git-ignored `expect.log`. |

### 2. Demo polish (no F6–F8 tasks)
- **Polish is not a separate task.** After each demo's browser review, the coordinator folds the polished files back into that demo's File blocks and adds a dated "Polish folded in" note under the task, as at the end of F3 (f-partial.md:3069). Where the design notes and the code differ, the code wins.
- **Execution creates each demo in its final state.** Steps 2–13 apply unchanged to the polished files.
- **An asset change** (for example a new WAV) is folded into F2's generator File block as well, and F2's Generate step is rerun. Assets are hashed byte for byte.
- **The gate before G4 (batch 13)** is the user's sign-off of the three demos, on screenshots plus the F panel numbers.
- **Text to update in this file:**
  - line 14 → `- **F6–F8:** none. Review polish is folded into F3, F4 and F5 (see the "Polish folded in" notes and CR-F8).`;
  - F.5 (line 148) → `Any later change to an asset edits the generator in F2 and reruns F2's Generate step.`

### 3. Part F change requests

| CR | Subject | Decision |
|---|---|---|
| CR-F1 | The embed line changes in F2, not F1 (an empty `go:embed` pattern is a compile error). | Accepted. |
| CR-F2 | Explicit `binary` rules for `examples/*/assets/*.glb` and `*.wav`. | Accepted. |
| CR-F3 | The three ids are pending from F1 until their own task (`pendingDemos`, `shippedProblems`). | Accepted. |
| CR-F4 | The editor-unit upload check lives in `test-desktop-projects.mjs`. | Accepted. |
| CR-F5 | `wasbas_handlers_test.go` stays unchanged. | Accepted. |
| CR-F6 | The read-only preview has no asset root (error 53). | Accepted as a documented limitation: G4's "Known limits", g-partial.md:9280. |
| CR-F7 | The sound inventory is the F.3 table (clack1–3 + knock; `rain.wav` added). | Accepted. |
| CR-F8 (new) | §10.5 and §15: the F6–F8 addenda are replaced by polish folded into F3–F5, and the sign-off gates G4. | Coordinator decision, 2026-12-11. Amend Part 0 §10.5, §15 row F and batches 10–12 ("then review → F6/F7/F8" becomes "then review; polish folded into F3/F4/F5"). |

**Deviations from §10.4 for the user's sign-off** (record them in Part 0 §18):
- `cascade` sun elevation `SUNEL` 17°, where §10.4 asks for 8–15°. The review chose it.
- `roll.wav` is played as a one-shot, not looped per marble (accepted with chunk 2).

### 4. Errata
- **Found in dry runs:**
  - **F2:** a `//` comment line before `//go:embed` (gofmt).
  - **F3:** `domH` renamed to `domEnt` (case clash with the constant `DOMH`).
  - **F3:** `expect.log` is git-ignored (`.gitignore:109` `*.log`), so porcelain hides it and the `commit-paths.sh` line names it.
  - **F3:** 377 dominoes, not 376 (meta en/de, a comment, 440 bodies).
- **Found in this review, to apply:**
  - **F5, the siren fires at frame 1.** `policeX` starts at −999, so `policeX < -150 AndAlso x >= -150` is true on the first frame, with the cruiser at x ≈ 0. The dry golden shows it: `neoncity/expect.log` has `"wb_snd.emit_sound":3`, where Step 10 expects 2.
    - Folded in with the review polish: `policeX` now starts at 0, the cruiser's position at st = 0, and F5's golden has `emit_sound` 2.
  - **F3, F4 and F5 Step 10, porcelain.**
    - Each demo folder sits beside the tracked `assets/`, so porcelain lists one `??` line per new file, except `expect.log`. That is eight lines per demo, nine for orrery if `paint.bas` is folded in.
    - Fixed when folding: F3 Step 10 lists eight lines, F4 nine (with `paint.bas`) and F5 nine (with `skyline.bas`), each without `expect.log`.
    - The gate remains that nothing outside `examples_test.go` and the demo folder shows up.
  - **F4:** the dry tree holds `orrery/paint.bas` (the painters' LCG `Rand`), and f-partial F4 does not. Folded: F4 now has it in Files, Step 2, Step 9, Step 10 and the Step 13 commit line.
  - **F5 cost note:** at the pane's 32 Hz, rain is about 22 bursts, so 44 host calls per frame (24 is the 60 Hz figure). The budget reasoning still holds (§7).

### 5. Placeholder scan and name consistency
- **Placeholder scan.** f-partial.md has no TBD, TODO, FIXME or "fill in". The word "placeholder" occurs only for the model-mode `FindChild` value (:144, :3145).
  - Estimates that are not gates: `orrery.glb` "about 400,000" bytes (F.3; F2's dry run measured the real value, optional to substitute) and `<n> cases, <m> runs` in the npm Expected.
- **`pendingDemos`:**
  - F1 :298 holds all three ids;
  - F3 :2963 → :2967 `{"orrery","neoncity"}`;
  - F4 :4070 → :4074 `{"neoncity"}`;
  - F5 :5128 → :5132 `map[string]bool{}`.

  Each Old matches the previous New byte for byte. `galleryIDs` and `wantDemos = 30` (F1) match "30 demos OK" (F5 Step 12).
- **Asset names.** The F.3 table matches every load line, and all names match `assetPattern` (:639):
  - cascade `clack1–3`, `knock`, `roll` (:2299-2303);
  - orrery `tick`, `chime`, `orrery.glb` (:3504-3506);
  - neoncity `hum`, `rain`, `siren`, `whoosh` (:4730-4733).
- **Go API:**
  - `loadAssets(fsys fs.FS, dir string) ([]Asset, error)` (:692) is called by the gallery loader (:681) and on disk by TestDemoMeta (:420);
  - `Detail.Assets` → handler JSON `assets` (omitempty) → `exampleAssets(detail)` (:813) and `uploadAsset` (:843) in the IDE;
  - `demoAssets(d.Assets)` (:348) → `host.AssetLoader`;
  - the constants `assetDir`, `maxAssetBytes`, `maxDemoAssetBytes`, `maxDemoAssets` (:633-636) match the generator caps in `writeDemos` (:1022).
- **Module and identifier names:**
  - no module is named `camera` (F4 `rig.bas`, F5 `flight.bas`);
  - no F5 Sub or Function name matches a builtin or a prelude member (checked in the dry tree: `Label`, `Panel`, `Sample`, `Spline`, `Bar`, `Wall`, `Tower`, `Heading`, `Quantile`, `Tenths`, `Whoosh`);
  - the compiler rejects case-only pairs, and all three demos compiled in their dry runs (F5's goldens exist), so none remain.
- **Idioms** used across F3–F5 that the dry runs proved: module-level array initialisers, multi-name `Public Dim`, `CInt(Int())`, single-line `If … Then … Else …`, and array parameters `a() As Double`.

### 6. Determinism
- Goldens hold only model-mode command logs and empty stdout. Picks, physics, animation and particles are not modelled (F.4 model mode).
- **F5** uses no Sin, Cos or Atn. The spline, the lanes and free flight use + − × /, `Int` and `Sqr`, which are exact in Go and V8. The whoosh and siren branches therefore agree in Go and Node.
- **F4** uses Sin and Cos only in g3d arguments, which are logged rounded (P6-11).
- **F3** passed Go against Node in its dry run.
- Every 2D argument and branch uses integers, the LCG, `DeltaTime` or the model constants.

### 7. Risks

| Risk | Mitigation |
|---|---|
| **neoncity CPU budget.** Rain is about 44 calls and trails about 183 calls per frame at 32 Hz, about 7,000 JS-stepped particles, a 13,000-vertex mesh and about 230 draws. | Read the F panel in the canyon at 25 s. The levers, in order: trail life 0.55 → 0.4, street lights 6 → 4, cars per lane 6 → 5 (50 cars, still ≥ 40), and only then `RAINRATE` 700 → 500, which breaks §10.4's 5,000 drops and needs the user's consent. |
| **neoncity trails at 32 Hz.** One `EmitBurst` per car per frame leaves about 1 m between puffs, which can look dotted in the pane but not at 60 Hz. | Review item. Polish: two bursts per frame at the previous and current tail, or a larger start size (0.9 → 1.2). |
| **G4 demo lines against `meta.json`.** g-partial.md:9278 says "500 buildings … flying cars … rain". F5's meta says 576 towers, 61 cars, 5,400 raindrops and 3,200 stars. G4 Step 1 compares title, description and order and takes meta's values. | Before G4, the coordinator updates :9278 to match the final, polished meta: "576 towers with glowing windows, wet streets, violet haze, 3,200 stars, bloom, 61 flying cars with light trails, 5,400 raindrops, a city hum, whooshes and a siren". The cascade line (:9276: 377, 48, about 440) and the orrery line already match. Any polish that changes a count in meta must also change the G4 line, and the PDF build in G4 picks it up. |
| **Real-only behaviour** (fogged points, emitter orientation, light signatures, shadow acne) is not covered by goldens. | The browser review per demo (§10.5), with screenshots before the sign-off. |
| **Polish folding drifts** from the dry tree (example: `paint.bas`). | Fold all files, then re-run Steps 9–12 on the folded text in a scratch copy before execution (plan dry run). |
| **Foreign dirty files and concurrent sessions** (for example `assets/minigolf/**`, `internal/beyond/**`). | Path-limited `commit-paths.sh` only. Never git add, commit, stash, reset, checkout, restore or clean, and never push. PARTIAL from detect-changes is expected and noted. |
| **CR-F6 preview without assets.** | Documented in G4's "Known limits". A preview asset source is a P7 follow-up. |

<!-- END OF PART F -->
