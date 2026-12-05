# WasBas P3 — Part D: IDE

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 (`2026-12-05-wasbas-p3-0-overview.md`) is the binding contract. This part implements its section 3 row "D IDE", tasks D1–D2 of section 13, sections 6.1 and 6.2 (IDE side), 8 and 9.5, and the D1/D2 checks of section 11 (P3-1: lean tests). The coordinator's corrections 3 and 4 apply:
> - `wb:audio-blocked` detection is the runner's job, and the IDE side follows section 6.2;
> - the IDE never sends `ok: true` with `bytes: null`.

**Goal:** The WasBas IDE serves the runner's asset requests from the project's `assets/` folder, shows the `loading` state and prints a sound hint once per run when audio is blocked. A rod smoke test then proves the P3 graphics path end to end in the real browser:
- a PNG and a WAV asset load through the IDE;
- a sprite and a box are drawn;
- a held key moves the sprite;
- Stop ends the run.

**Architecture:**
- **`wasbas-run.js` (D1)**
  - `STATES` gains `loading`.
  - `checkIncoming` accepts `wb:asset-request` (reqId 1…2³¹−1, path a string) and `wb:audio-blocked`, under the P2 source and runId rules.
  - For the current run:
    - **Asset request.** `answerAsset` calls `fetch('/api/wasbas/asset?path=' + encodeURIComponent(root + '/' + path), {credentials: 'same-origin', cache: 'no-store'})`. It maps 200 to `ok: true` with the bytes in the transfer list (a body over 16 MiB gives `too_large`); 400, 404 and 413 to `bad_path`, `not_found` and `too_large`; anything else, or a network failure, to `network`.
    - **No root.** Without a root it answers `no_project`. A path that does not start with `assets/` or is longer than 240 characters gets `bad_path` without a fetch.
    - **Stale replies.** A reply is posted only while `running && currentRunId === runId`.
    - **Audio.** `wb:audio-blocked` calls `onAudioBlocked()` once per runId.
- **`wasbas.js` (D1)**
  - **`assetRoot()`** returns `WasBas/<name>`, the first two segments of the open project's root, or `null` for an example preview or a file directly in `WasBas/`. The server only serves `WasBas/<project>/assets/…`, so a single file below a project uses that project's assets (change request 7).
  - **`onAudioBlocked()`** prints `wasbas.run.audio_blocked` as a line of its own through `consolePanel.appendStdout`. The console has no system-line API (change request 6). `state.stdoutOpen` tracks whether the last stdout ended without a newline. It is reset when a run starts building.
  - **`loading`** needs no new code: `onStatus` already shows `t('wasbas.run.' + value)`.
- **i18n (D1).** `wasbas.run.loading` and `wasbas.run.audio_blocked` go into `en.json` and `de.json` with the exact section 6.2 texts. The 14 other locales are byte copies of `en.json`.
- **Registration guard (D1).** `ui/desktop_wasbas_registration_test.go` pins the `createRunner` call text (line 414). The one marker line changes with the call (change request 3).
- **Smoke test (D2).** New `internal/server/wasbas_graphics_browser_test.go`:
  - **Reuse.** It reuses the P2 helpers (`wbnbPage`, `wbnbWait`, `wbnbClick`, `wbnbState`, `wbnbDump`, `wbnbJS`, `wbnbWin`, `wbnbRoot`, `wbnbManifest`).
  - **Fixtures.** It writes the fixture project into the desktop workspace before the page opens. The PNG is made with `image/png`, the WAV with `encoding/binary`.
  - **Opening.** It opens the project through the launch path `auditTest.openApp('wasbas',{path:'WasBas/gfxtest'})`.
  - **Pixels.** Each screenshot is a CDP `Page.captureScreenshot` clipped to the runner iframe's box, decoded with `image/png`.
  - **Input.** The key goes through `page.Keyboard.Press`/`Release(input.ArrowRight)` after a real mouse click has focused the frame.
- **Budget.** `wasbas-run.js` grows from 367 to about 420 lines and `wasbas.js` from 833 to about 860, both under 1100. No new IDE script file, so the registration test's 8-script list stays unchanged.

**Tech Stack:**
- vanilla classic-script JS;
- JSON;
- Go 1.27.4 with `github.com/go-rod/rod` v0.116.2 (`rod`, `lib/proto`, `lib/input`) and the standard library (`image`, `image/png`, `encoding/binary`, `math`).

**Files:**
- Modify `ui/js/desktop/apps/wasbas/wasbas-run.js` (D1)
- Modify `ui/js/desktop/apps/wasbas/wasbas.js` (D1)
- Modify `ui/lang/wasbas/en.json`, `de.json` and the 14 copies `cs da el es fr hi it ja nl no pl pt sv zh` (D1)
- Modify `ui/desktop_wasbas_registration_test.go`, the one marker line (D1, change request 3)
- Create `internal/server/wasbas_graphics_browser_test.go` (D2)

**Batches** (Part 0 section 13):
- D1 runs in batch 4. It needs C5 (the runner's asset protocol) and B2 (the asset route).
- D2 runs in batch 6, after everything else.

**Foreign failures.** A failure in `go test ./ui …` or `go test ./internal/server …` that names no Part D file is foreign: report it and do not fix it.

---

### Task D1: Asset replies, `loading`, the sound hint and the two i18n keys

**Files:**
- Modify: `ui/js/desktop/apps/wasbas/wasbas-run.js`
- Modify: `ui/js/desktop/apps/wasbas/wasbas.js`
- Modify: `ui/lang/wasbas/*.json` (16 files)
- Test: `ui/desktop_wasbas_registration_test.go` (one marker line)

- [ ] **Step 1: Impact analysis for `checkIncoming`, `createRunner` and `createApp`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkIncoming" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createRunner" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createApp" --direction upstream --repo .
```

Expected. Read only the entries in `ui/js/desktop/apps/wasbas/`, because `createApp` and `createRunner` also exist elsewhere:

| Symbol | Callers |
|---|---|
| `checkIncoming` | `onMessage` (`wasbas-run.js`) |
| `createRunner` | `createApp` (`wasbas.js`, via `IDE.createRunner`), `scripts/wasbas/test-runner-unit.mjs` |
| `createApp` | `render` (`wasbas.js`) |

- Risk LOW or UNKNOWN (UNKNOWN is expected, Part 0 section 12). On HIGH or CRITICAL: stop and report.
- On UNKNOWN or an empty caller set, confirm with these greps and report:
  - `git grep -n "checkIncoming" -- ui/js/desktop/apps/wasbas`: the definition and the call in `onMessage` only.
  - `git grep -n "createRunner" -- ui scripts/wasbas`: `wasbas-run.js` (definition, comment, `IDE.createRunner = createRunner`), `wasbas.js:144`, `test-runner-unit.mjs`, and the marker in `ui/desktop_wasbas_registration_test.go`.

- [ ] **Step 2: Change the registration marker**

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
		"IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild })",
```
New:
```go
		"IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked })",
```

- [ ] **Step 3: Run the ui guards, expect the root contract to fail**

```bash
go test ./ui -run '(?i)(wasbas|LineBudget|ShippedWebAssetsLoadNothingExternal)' -count=1
```

Expected:
- `--- FAIL: TestWasBasAppRootContract` with `wasbas.js lacks "IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked })"`.
- Last line: `FAIL	aurago/ui`.

- [ ] **Step 4: Answer asset requests and report blocked audio in `wasbas-run.js`**

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
    const STATES = ['running', 'input', 'sleeping', 'waiting_key'];
```
New:
```js
    const STATES = ['running', 'input', 'sleeping', 'waiting_key', 'loading'];
    // Assets (P3 Part 0 §6.1, §6.2): the route, the largest asset, the reqId range, the longest asset path and the
    // reply code of each failing HTTP status (any other status is "network").
    const ASSET_URL = '/api/wasbas/asset?path=';
    const ASSET_MAX_BYTES = 16 * 1024 * 1024;
    const REQ_ID_MAX = 2147483647;
    const ASSET_PATH_MAX = 240;
    const ASSET_ERRORS = { 400: 'bad_path', 404: 'not_found', 413: 'too_large' };
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
            case 'wb:key-shortcut':
                return SHORTCUTS.indexOf(msg.key) >= 0 ? Object.assign(base, { key: msg.key }) : null;
            default:
                return null;
```
New:
```js
            case 'wb:key-shortcut':
                return SHORTCUTS.indexOf(msg.key) >= 0 ? Object.assign(base, { key: msg.key }) : null;
            case 'wb:asset-request':
                if (!isInt(msg.reqId) || msg.reqId < 1 || msg.reqId > REQ_ID_MAX || typeof msg.path !== 'string') return null;
                return Object.assign(base, { reqId: msg.reqId, path: msg.path.slice(0, ASSET_PATH_MAX + 1) });
            case 'wb:audio-blocked':
                return base;
            default:
                return null;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
    // createRunner({host, api, t, onStdout, onStatus, onExit, onShortcut?, onBuild?}) → {run, stop, restart,
    // focus, fullscreen, isRunning, dispose} (Part 0 §6.4). The iframe is created at once, so it loads while the
    // user edits; run() waits at most READY_TIMEOUT_MS for its wb:ready.
```
New:
```js
    // createRunner({host, api, t, onStdout, onStatus, onExit, onShortcut?, onBuild?, assetRoot?, onAudioBlocked?}) →
    // {run, stop, restart, focus, fullscreen, isRunning, dispose} (Part 0 §6.4). The iframe is created at once, so it
    // loads while the user edits; run() waits at most READY_TIMEOUT_MS for its wb:ready. assetRoot() names the project
    // folder (WasBas/<name>) that asset requests read from, or null. onAudioBlocked() fires once per run when the
    // runner reports blocked sound (P3 Part 0 §6.2).
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
        let lastRequest = null;
        let stopping = null;
```
New:
```js
        let lastRequest = null;
        let stopping = null;
        let audioBlockedRunId = '';
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
            } else if (msg.type === 'wb:status') emit('onStatus', msg.state);
            else if (msg.type === 'wb:exit') endRun({ status: msg.status, exitCode: msg.exitCode, error: msg.error, detail: msg.detail });
        }
```
New:
```js
            } else if (msg.type === 'wb:status') emit('onStatus', msg.state);
            else if (msg.type === 'wb:exit') endRun({ status: msg.status, exitCode: msg.exitCode, error: msg.error, detail: msg.detail });
            else if (msg.type === 'wb:asset-request') answerAsset(msg.runId, msg.reqId, msg.path).catch((err) => console.error('wasbas runner: asset reply failed', err));
            else if (msg.type === 'wb:audio-blocked' && audioBlockedRunId !== msg.runId) {
                audioBlockedRunId = msg.runId;
                emit('onAudioBlocked');
            }
        }

        // assetRootNow asks the app for the project folder of asset requests. A missing or failing option means none.
        function assetRootNow() {
            if (typeof o.assetRoot !== 'function') return null;
            try {
                const root = o.assetRoot();
                return typeof root === 'string' && root ? root : null;
            } catch (err) {
                return null;
            }
        }

        // answerAsset reads one asset of the current run through GET /api/wasbas/asset. It replies wb:asset with the
        // bytes in the transfer list (P3 Part 0 §6.1, §6.2): ok is true exactly when bytes is an ArrayBuffer. Nothing
        // is posted once the run has ended or another run has started.
        async function answerAsset(runId, reqId, path) {
            const reply = (bytes, error) => {
                if (!running || currentRunId !== runId) return;
                post({ type: 'wb:asset', runId: runId, reqId: reqId, ok: !!bytes, bytes: bytes, error: error }, bytes ? [bytes] : []);
            };
            const root = assetRootNow();
            if (!root) return reply(null, 'no_project');
            if (!path || path.length > ASSET_PATH_MAX || path.indexOf('assets/') !== 0) return reply(null, 'bad_path');
            let res;
            try {
                res = await fetch(ASSET_URL + encodeURIComponent(root + '/' + path), { credentials: 'same-origin', cache: 'no-store' });
            } catch (err) {
                return reply(null, 'network');
            }
            if (res.status !== 200) return reply(null, ASSET_ERRORS[res.status] || 'network');
            let bytes;
            try {
                bytes = await res.arrayBuffer();
            } catch (err) {
                return reply(null, 'network');
            }
            if (bytes.byteLength > ASSET_MAX_BYTES) return reply(null, 'too_large');
            reply(bytes, null);
        }
```

- [ ] **Step 5: Wire `assetRoot` and `onAudioBlocked` in `wasbas.js`**

Edit: `ui/js/desktop/apps/wasbas/wasbas.js`
Old:
```js
            flashTimer: 0,
            disposed: false
        };
```
New:
```js
            flashTimer: 0,
            stdoutOpen: false, // the last stdout text in the console did not end with a newline
            disposed: false
        };
```

Edit: `ui/js/desktop/apps/wasbas/wasbas.js`
Old:
```js
        const runner = IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild });
```
New:
```js
        const runner = IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked });
```

Edit: `ui/js/desktop/apps/wasbas/wasbas.js`
Old:
```js
        function onStdout(text) {
            if (!state.disposed) consolePanel.appendStdout(text);
        }

        function onStatus(next) {
            if (state.disposed) return;
            const value = typeof next === 'string' && next ? next : 'idle';
            root.dataset.runState = value;
```
New:
```js
        function onStdout(text) {
            if (state.disposed) return;
            consolePanel.appendStdout(text);
            state.stdoutOpen = !String(text).endsWith('\n');
        }

        // onAudioBlocked prints the sound hint as a line of its own (P3 Part 0 §6.2). The runner reports blocked sound
        // at most once per run.
        function onAudioBlocked() {
            if (state.disposed) return;
            consolePanel.appendStdout((state.stdoutOpen ? '\n' : '') + t('wasbas.run.audio_blocked') + '\n');
            state.stdoutOpen = false;
        }

        // assetRoot is the project folder WasBas/<name> that the runner's asset requests read from (P3 Part 0 §6.2,
        // §8). A file below a project uses that project's assets. An example preview or a file directly in WasBas/
        // has none.
        function assetRoot() {
            const p = state.project;
            if (!p || p.preview || !p.root) return null;
            const parts = String(p.root).split('/');
            return parts.length >= 2 && parts[0] === 'WasBas' && parts[1] ? parts[0] + '/' + parts[1] : null;
        }

        function onStatus(next) {
            if (state.disposed) return;
            const value = typeof next === 'string' && next ? next : 'idle';
            if (value === 'building') state.stdoutOpen = false; // runProgram and restartProgram cleared the console
            root.dataset.runState = value;
```

- [ ] **Step 6: Add the two keys to `en.json` and `de.json`**

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.run.network_error": "The server could not be reached",
```
New:
```json
  "wasbas.run.network_error": "The server could not be reached",
  "wasbas.run.loading": "Loading assets…",
  "wasbas.run.audio_blocked": "Click the program to turn on sound",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.run.network_error": "Der Server ist nicht erreichbar",
```
New:
```json
  "wasbas.run.network_error": "Der Server ist nicht erreichbar",
  "wasbas.run.loading": "Lade Dateien…",
  "wasbas.run.audio_blocked": "Programm anklicken, um den Ton einzuschalten",
```

The ellipsis in both `loading` texts is the single character U+2026, as in the existing `"Building…"`. Type it literally, never as an escape.

- [ ] **Step 7: Copy `en.json` to the 14 other locales**

```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json "ui/lang/wasbas/$l.json"; done
```

Expected: no output. `git status --short ui/lang/wasbas` lists all 16 files as modified.

- [ ] **Step 8: Run the ui guards and the syntax checks**

```bash
go test ./ui -run '(?i)(wasbas|LineBudget|ShippedWebAssetsLoadNothingExternal)' -count=1
node --check ui/js/desktop/apps/wasbas/wasbas-run.js
node --check ui/js/desktop/apps/wasbas/wasbas.js
node scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `ok  	aurago/ui`. This covers `TestWasBasTranslations`, which checks the byte copies, the de keys and the placeholders, and `TestWasBasScriptKeysExist`, which finds the literal `t('wasbas.run.audio_blocked')`. It also covers `TestWasBasAppRootContract` and the line budgets.
- Both `node --check` commands print nothing and exit 0.
- `test-runner-unit.mjs` exits 0 with no `FAIL` line. It loads `wasbas-run.js` with a fake DOM; the new code only runs on asset or audio messages, which it never sends to the IDE runner.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): IDE answers asset requests, shows loading and the sound hint" -- ui/js/desktop/apps/wasbas/wasbas-run.js ui/js/desktop/apps/wasbas/wasbas.js ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json ui/desktop_wasbas_registration_test.go
```

Expected:
- `detect-changes` lists symbols in `wasbas-run.js` (`checkIncoming`, `createRunner`, `answerAsset`, `assetRootNow`) and `wasbas.js` (`createApp`, `onStdout`, `onStatus`, `onAudioBlocked`, `assetRoot`), plus the JSON and test files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 19 files changed.

---

### Task D2: Graphics browser smoke test

**Files:**
- Create: `internal/server/wasbas_graphics_browser_test.go`

- [ ] **Step 1: Impact analysis**

D2 creates one test file and edits no existing function, so no impact analysis is needed. Confirm the helper names are free:

```bash
git grep -n "wbgfx" -- internal/server
```

Expected: no output.

- [ ] **Step 2: Write the smoke test**

File: `internal/server/wasbas_graphics_browser_test.go`
```go
package server

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// TestWasBasGraphicsBrowser is exit criterion 1 of WasBas P3 (Part 0 sections 2 and 9.5). The real desktop shell, the
// real WasBas IDE and the real runner page run in the installed Chrome, with the server's asset route and workspace
// file routes. The test:
//   - writes a project with a PNG and a WAV asset and runs it;
//   - finds the drawn box and sprite in a screenshot of the runner frame;
//   - holds Right to move the sprite;
//   - stops the program.
//
// Gated by AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasGraphicsBrowser -count=1 -timeout 15m

// wbgfxProgram is the frozen smoke program of Part 0 section 9.5.
const wbgfxProgram = `' gfxtest - P3 smoke program
Screen 320, 180
Dim dot = LoadImage("assets/dot.png")
Dim blip = LoadSound("assets/blip.wav")
PlaySound blip
Dim x As Double = 60
Do
    If KeyDown(KEY_RIGHT) Then x = x + 3
    If x > 280 Then x = 280
    Cls RGB(16, 32, 64)
    Rect 10, 10, 40, 40, RGB(0, 255, 0)
    DrawSprite dot, x, 120, 0, 6
    Flip
Loop
`

// wbgfxDotPNG is assets/dot.png: 8x8 opaque magenta (#FF00FF).
func wbgfxDotPNG(t *testing.T) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, 8, 8))
	for y := 0; y < 8; y++ {
		for x := 0; x < 8; x++ {
			img.SetNRGBA(x, y, color.NRGBA{R: 0xff, B: 0xff, A: 0xff})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

// wbgfxBlipWAV is assets/blip.wav: 0.1 s of a 440 Hz tone, 16-bit mono PCM at 22,050 Hz.
func wbgfxBlipWAV() []byte {
	const rate, samples = 22050, 2205
	header := struct {
		Riff     [4]byte
		Size     uint32
		Wave     [8]byte
		FmtSize  uint32
		Format   uint16
		Channels uint16
		Rate     uint32
		ByteRate uint32
		Align    uint16
		Bits     uint16
		Data     [4]byte
		DataSize uint32
	}{[4]byte{'R', 'I', 'F', 'F'}, 36 + 2*samples, [8]byte{'W', 'A', 'V', 'E', 'f', 'm', 't', ' '}, 16, 1, 1, rate, 2 * rate, 2, 16, [4]byte{'d', 'a', 't', 'a'}, 2 * samples}
	pcm := make([]int16, samples)
	for i := range pcm {
		pcm[i] = int16(16000 * math.Sin(2*math.Pi*440*float64(i)/rate))
	}
	var buf bytes.Buffer
	_ = binary.Write(&buf, binary.LittleEndian, header)
	_ = binary.Write(&buf, binary.LittleEndian, pcm)
	return buf.Bytes()
}

// wbgfxShot counts the magenta and green pixels of a runner screenshot and the mean x of the magenta ones.
type wbgfxShot struct {
	Magenta, Green int
	MeanX          float64
}

// wbgfxNear is the tolerance of section 9.5: ±40 per channel.
func wbgfxNear(v uint8, want int) bool {
	d := int(v) - want
	return d >= -40 && d <= 40
}

// wbgfxShoot takes a CDP screenshot clipped to the runner frame's box (inside the viewport) and counts the colours.
func wbgfxShoot(t *testing.T, page *rod.Page) wbgfxShot {
	t.Helper()
	raw := page.MustEval(`(sel)=>{const f=document.querySelector(sel);if(!f)return '';const r=f.getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top,w:Math.min(r.width,innerWidth-r.left),h:Math.min(r.height,innerHeight-r.top)});}`, wbnbWin+` .wb-runner-frame`).String()
	var box struct{ X, Y, W, H float64 }
	if err := json.Unmarshal([]byte(raw), &box); err != nil || box.W < 32 || box.H < 32 {
		t.Fatalf("no runner frame box: %q (%v)\nstate: %s", raw, err, wbnbDump(page))
	}
	data, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng, Clip: &proto.PageViewport{X: box.X, Y: box.Y, Width: box.W, Height: box.H, Scale: 1}})
	if err != nil {
		t.Fatalf("screenshot of the runner frame: %v\nstate: %s", err, wbnbDump(page))
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("decode the screenshot: %v", err)
	}
	var shot wbgfxShot
	sumX := 0
	b := img.Bounds()
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			c := color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA)
			switch {
			case wbgfxNear(c.R, 255) && wbgfxNear(c.G, 0) && wbgfxNear(c.B, 255):
				shot.Magenta++
				sumX += x - b.Min.X
			case wbgfxNear(c.R, 0) && wbgfxNear(c.G, 255) && wbgfxNear(c.B, 0):
				shot.Green++
			}
		}
	}
	if shot.Magenta > 0 {
		shot.MeanX = float64(sumX) / float64(shot.Magenta)
	}
	return shot
}

func TestWasBasGraphicsBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas graphics browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false

	// The fixture project: the manifest, the frozen program and the two assets, written before the IDE opens.
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", "gfxtest")
	for name, data := range map[string][]byte{
		"wasbas.json":     []byte(wbnbManifest),
		"src/main.bas":    []byte(wbgfxProgram),
		"assets/dot.png":  wbgfxDotPNG(t),
		"assets/blip.wav": wbgfxBlipWAV(),
	} {
		file := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPage(t, s)

	// 1. Open the project through the launch path and press Run.
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/gfxtest'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/gfxtest'`)
	before := wbnbState(t, page).Seq
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)

	// 2. The program runs. Give it 1 s for the asset loads and the first frames.
	wbnbWait(t, page, "the program is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)
	time.Sleep(time.Second)

	// 3 and 4. Screenshot the runner frame until the green box and the magenta sprite are both drawn (at most 10 s more).
	var first wbgfxShot
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(250 * time.Millisecond) {
		if st := wbnbState(t, page); st.Seq != before {
			t.Fatalf("the program ended before the screenshot: %+v\nstate: %s", st, wbnbDump(page))
		}
		first = wbgfxShoot(t, page)
		if first.Magenta >= 100 && first.Green >= 100 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("the runner frame shows %d magenta and %d green pixels, want at least 100 of each\nstate: %s", first.Magenta, first.Green, wbnbDump(page))
		}
	}

	// 5. A real click focuses the runner frame and lets its sound play. Then hold Right for 600 ms through the rod
	// keyboard, release it, wait 300 ms and screenshot again.
	raw := page.MustEval(`(sel)=>{const r=document.querySelector(sel).getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});}`, wbnbWin+` .wb-runner-frame`).String()
	var centre struct{ X, Y float64 }
	if err := json.Unmarshal([]byte(raw), &centre); err != nil {
		t.Fatalf("runner frame centre %q: %v", raw, err)
	}
	page.Mouse.MustMoveTo(centre.X, centre.Y).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(200 * time.Millisecond)
	if err := page.Keyboard.Press(input.ArrowRight); err != nil {
		t.Fatalf("press Right: %v", err)
	}
	time.Sleep(600 * time.Millisecond)
	if err := page.Keyboard.Release(input.ArrowRight); err != nil {
		t.Fatalf("release Right: %v", err)
	}
	time.Sleep(300 * time.Millisecond)
	second := wbgfxShoot(t, page)

	// 6. The sprite moved right by at least 8 pixels, and the program is still running (no error exit).
	if st := wbnbState(t, page); st.Seq != before || st.Run == "idle" {
		t.Fatalf("the program ended while Right was held: %+v\nstate: %s", st, wbnbDump(page))
	}
	if second.Magenta < 100 || second.MeanX-first.MeanX < 8 {
		t.Fatalf("magenta mean x %.1f -> %.1f (%d pixels after), want a move of at least 8 pixels\nstate: %s", first.MeanX, second.MeanX, second.Magenta, wbnbDump(page))
	}

	// 7. Stop: the run ends with stopped within 2 s.
	raw = page.MustEval(`async(sel)=>{const root=document.querySelector(sel);const before=Number(root.dataset.exitSeq);const t0=performance.now();root.querySelector('[data-wb="stop"]').click();while(performance.now()-t0<5000){if(Number(root.dataset.exitSeq)>before)return JSON.stringify({ms:Math.round(performance.now()-t0),exit:root.dataset.lastExit});await new Promise(r=>setTimeout(r,10));}return JSON.stringify({ms:-1,exit:root.dataset.lastExit});}`, wbnbRoot).String()
	var stop struct {
		Ms   int    `json:"ms"`
		Exit string `json:"exit"`
	}
	if err := json.Unmarshal([]byte(raw), &stop); err != nil {
		t.Fatalf("stop timing %q: %v", raw, err)
	}
	if stop.Ms < 0 || stop.Ms > 2000 || stop.Exit != "stopped" {
		t.Fatalf("Stop = %+v, want stopped within 2000 ms\nstate: %s", stop, wbnbDump(page))
	}

	// No script error, and no failed request to the WasBas API (the asset route included), during the whole run.
	if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
		t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
	}
	if got := page.MustEval(`()=>JSON.stringify(window.failedWasBas)`).String(); got != "[]" {
		t.Fatalf("failed requests to /api/wasbas/ or /api/desktop/file: %s\nstate: %s", got, wbnbDump(page))
	}
}
```

- [ ] **Step 3: Check the gate and the compile**

```bash
go test ./internal/server -run TestWasBasGraphicsBrowser -count=1 -v
```

Expected:
- `--- SKIP: TestWasBasGraphicsBrowser` with `set AURAGO_RUN_BROWSER_SMOKE=1 …`.
- Last line: `ok  	aurago/internal/server`.

- [ ] **Step 4: Run the smoke test**

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasGraphicsBrowser -count=1 -timeout 15m
```

Expected:
- `ok  	aurago/internal/server`, usually in 1–3 minutes.
- Without an installed Chrome the test skips with `no Chrome or Chromium is installed`. Report that, do not count it as a pass.
- Every part this test needs is in place by batch 6, so there is no red phase. If a step fails, the message names the step, and `state:` shows the IDE dataset, the console text, `fixtureErrors` and `failedWasBas`:
  - a 4xx asset request in `failedWasBas` points to B2 or `assetRoot`;
  - error 53 in the console points to the runner's asset path (C5);
  - "magenta mean x … want a move" means the key did not reach the runner frame (see the risk below).
- Fix only Part D code. Report a failure in another part's code to the coordinator.
- Do not stop Chrome processes by image name. The launcher cleans up its own browser.

- [ ] **Step 5: gofmt and vet**

```bash
gofmt -l internal/server/wasbas_graphics_browser_test.go
go vet ./internal/server
```

Expected: `gofmt` prints nothing; `go vet` exits 0 with no output.

- [ ] **Step 6: Run the server tests once more**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```

Expected: `ok  	aurago/internal/server`. The two browser tests skip without the gate.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): graphics browser smoke test with PNG and WAV assets" -- internal/server/wasbas_graphics_browser_test.go
```

Expected:
- `detect-changes` lists only the new test file's symbols. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 1 file changed.

**Risks of D2:**
- **Out-of-process frame.** Chrome may run the sandboxed opaque-origin runner frame in its own process (isolated sandboxed iframes). CDP screenshots include such frames. Key events from `Input.dispatchKeyEvent` go to the focused frame, and the real mouse click gives the frame that focus first.
  - If the key still does not arrive, fail and report. Do not switch to synthetic DOM events: the runner reads real `keydown`/`keyup` events with `code` `ArrowRight`.
- **Files written straight to disk.** The test writes the project directly on disk, as the P2 test reads its saved files back. If the IDE's project list does not show `gfxtest`, the launch path `{path:'WasBas/gfxtest'}` still opens it through `GET /api/desktop/files`, which reads the disk.
- **Headless audio.** In headless Chrome, `PlaySound` may start with a suspended audio context. The runner then reports `wb:audio-blocked` and the console prints the hint. That is not an error, and the click in step 5 resumes the context.
