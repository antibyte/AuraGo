# WasBas AI and media — plan 1: microphone, camera, pixels, polygons

Spec: `docs/superpowers/specs/2026-12-18-wasbas-ai-media-design.md` (commit bc97d1e0a). Section numbers (§) refer to
it. Every executing agent reads `C:\disposable\wasbas\cactus\EXEC-BRIEF.md` first. This plan does not repeat it.

## 0 Header

**Goal.** Any WasBas program can record from the microphone, use the camera as a live image, read and write all
pixels of an image, draw polygons and draw scaled images. This works in the IDE, in installed apps and in exports.
The Go interpreter and Node run the same programs with stand-ins.

**Spec sections covered.**
- §2.1–2.4: language.
- §2.11: threads, server actions, QB.
- §3: determinism of samples and pixels.
- §4.1–4.8 without AI: rows, blobs, the device shell, the protocol without `wb:ai-*`, `mic.js`, `cam.js`, the
  live image, PCM.
- §6: Go stand-ins only.
- §7: only the `wb_mic`/`wb_cam` family flags and the `cam` button.
- §9: camera button and consent bar.
- §10: capture and privacy.
- §11: the rows for mic, camera and samples.
- §12 stage 1.
- §13: the stage-1 items only.
- §14: demo 49 and reference entries.

**Shippable after this plan.** Microphone clips, utterances and samples; camera live image, snapshots and live 3D
texture; `ImagePixels`, `SetImagePixels`, `Polygon`, `FillPolygon`, `DrawImage` with 5 arguments, and
`SoundSamples`. All of this works in the IDE, installed apps, single-HTML and portable exports. The camera is
unavailable in native shells. Demo 49 "Hall of Mirrors" is in the gallery.

**Exit criteria (§12).**
1. The conformance cases `media_pixels`, `media_polygon` and `media_samples` pass at L0, L1, the three L2 chaos
   runs and L2 release, and in Node (`npm run test:wasbas`).
2. The Chrome smoke `TestWasBasDevicesBrowser` passes with fake devices: consent bar, `MicRecord`, `CamImage`
   drawn, `ImagePixels`.
3. Hall of Mirrors passes the coordinator's screenshot review (T19).
4. Also required: `TestIRGoldens` unchanged, gallery tests at 49, manual coverage green.

## 1 Gap findings (spec against code, decided)

**G1 — prelude host access.** §4.2 plans hidden `__` builtins. Rejected: they would break TestTableOrder, the
reference document, manual coverage, `wasbasReviewName` and the bindings test. Use five prelude-only intrinsics
instead (C3). They go in the `sema/prelude.go` table (lines 235-265) and are lowered in a new
`lower/media_intrinsics.go`. Only `@prelude` files can name them (`intrinsicName`, line 294), and user files get
WB2001 as today.

**G2 — thread rule.** A thread that calls `ImagePixels` reaches only intrinsics, so `builtin()`
(`sema/threads.go:521`) never fires.
- Fix in `threadWalk.call` (line 497): a `CallUser` whose procedure is declared in `@prelude/media.bas` reports
  WB2603 with builtin = the procedure's name and is not followed.
- Builtins on `wb_mic`/`wb_cam` are already flagged by `builtin()`. No change there.

**G3 — command log.**
- `wb_mic` and `wb_cam` join the trace exclusion in `core.js:332`. Go never records them.
- Two blob arguments are logged as an element count: `wb_gfx.polygon` argument 0 and `wb_gfx.set_image_pixels`
  argument 1. This uses one map, `LOG_COUNT` in core.js and `logCount` in `interp/media.go`.

**G4 — blobs in Go.** `argStr` (`interp/media.go:225`) is lossy. Blob arguments use `args[i].(*strObj).u`.
Results are built from `[]uint16` the way `stmtStr` does it (`interp/storage.go:57`).

**G5 — error position.** An error raised inside a `media.bas` routine is reported at the `media.bas` statement, as
collections does (`lower/intrinsics_test.go:54-85`). Conformance therefore checks error numbers with Try/Catch,
not with `expect-error` lines.

**G6 — PCM decision.** The runner knows only module names (`core.js` importModules). So 16 kHz PCM is computed for
every RIFF/WAVE sound up to 120 s, not only when `sound_samples` is imported.
- Cost: at most 7.7 MB of Float32 per 120 s sound.
- Go keeps `soundPaths` and parses on demand.

**G7 — builtins.** All new builtins are Phase 7, with DocDE, in a new `builtins/media.go`.
- `mediaBuiltins()` is appended in `collect()` after the service builtins and before the qb builtins.
- Phase 7 keeps TestCorpusCoverage out (it is Phase 1 only).
- The `DrawImage` overload goes in `gfx.go`.

**G8 — rows.** The rows go in a new `host/registry_media.go` with `FirstMedia = 315`. `registry.go:~314` appends
`mediaImports...` after `parImports...`.

**G9 — inclusion rule (§5.1).** Deferred to plan 2. No stage-1 prelude name (ImagePixels, SetImagePixels, Polygon,
FillPolygon, MicSamples, SoundSamples) is declared by a gallery demo, a conformance program or a handbook example
(checked).

**G10 — Go dispatch.** A new `deviceCall` in `interp/devices.go` handles rows 315–335. In `interp/hostcall.go:131-141`
it is called before `mediaCall`.

**G11 — conformance has no assets.**
- Add a `NAME.wav` sidecar, served at `assets/NAME.wav`.
- Thread the bytes through `Case.Assets`, `run_test.go`, `cmd/wasbas-dev/suite.go` (manifest field `assets`,
  base64) and `scripts/test-wasbas.mjs` runSuite.
- Add the prefix `media_`.

**G12 — manual coverage.** `manual/coverage_test.go` TestCoverage is red from T05 until T16 adds the reference
entries. This is known and accepted. Nobody "fixes" it in between.

**G13 — unit test files.** `scripts/wasbas/test-runtime-unit.mjs` (1093 lines) and `test-runner-unit.mjs`
(1098 lines) are at the line budget. New unit files: `scripts/wasbas/test-media-unit.mjs` and
`scripts/wasbas/test-devices-unit.mjs`.

**G14 — blob test.** `host/blob_test.go` uses hand vectors in `internal/wasbas/testdata/media/vectors.json`, which
Node shares. That the blobs agree with the compiled codec is proven end to end by the conformance round trips on
every level and in Node.

**G15 — demo assets.** Hall of Mirrors uses a procedural fallback subject and needs no assets. The gallery change
for png/jpg and 2 MiB waits for plan 3.

**G16 — `mic_off` text.** The text changes in all 16 locales, because the microphone now shares sound, not only
levels.

**G17 — point limit.** Polygons take at most 4096 points (error 5 above that), because ear clipping is O(n²).

**G18 — live image handle.** The first `wb_cam.request`, `wb_cam.image` or `wb_cam.snapshot` creates the live
image. It takes the next image handle, in JS and in Go alike, and is error 7 at the image limit. Its pixels start
opaque black (0). `FreeImage` on it is error 5.

**G19 — the parent is the security boundary.** When the user turns a device off from the toolbar, later
`…Request` calls in that run answer `denied` without a bar, exactly like Deny (§2.1, no nagging). The toolbar
button can still turn the device on.

**G20 — standalone path.** `standalone.js` lives at `ui/js/wasbas/standalone.js`, not under `apps/wasbas` as the
spec's §4.4 table implies.

**G21 — locale keys.** The spec's §9 list includes stage-2 `models.*` and `export.models*` keys. Only the keys in
C9 land now.

## 2 Shared contracts (binding)

### C1 Host rows (`host/registry_media.go`, Phase 7)

`const FirstMedia = 315`. The table below gives each index, its Idx constant and its row. Valid range: 315..335,
21 rows, `len(Registry) == 336`.

Flag shorthand:
- E: `ErrCode` (returns one VI32 code; `imp.Stmt` stays false).
- S: `Stmt` (a trailing VI32 statement id).
- U: `Suspends` + `Fetch: "res_i32"`.

JS sig letters cover the params only: `i` = VI32, `d` = VF64, `s` = VStr, `t` = trailing stmt.

| Idx | Const | Module.name | Params → Results | Flags | JSFile | sig |
|---|---|---|---|---|---|---|
| 315 | IdxGfxPolygon | wb_gfx.polygon | VStr, VI32, VI32 → VI32 | E | gfx2d.js | `sii` |
| 316 | IdxGfxImagePixels | wb_gfx.image_pixels | VI32, VI32 → VStr | S | gfx2d.js | `it` |
| 317 | IdxGfxSetImagePixels | wb_gfx.set_image_pixels | VI32, VStr → VI32 | E | gfx2d.js | `is` |
| 318 | IdxGfxDrawImageRect | wb_gfx.draw_image_rect | VI32, VF64, VF64, VF64, VF64 → VI32 | E | gfx2d.js | `idddd` |
| 319 | IdxSndSoundSamples | wb_snd.sound_samples | VI32, VI32 → VStr | S | audio.js | `it` |
| 320 | IdxMicRequest | wb_mic.request | — → VI32 | U | mic.js | `` |
| 321 | IdxMicState | wb_mic.state | — → VI32 | | mic.js | `` |
| 322 | IdxMicOff | wb_mic.off | — | | mic.js | `` |
| 323 | IdxMicRecord | wb_mic.record | VF64, VI32 → VI32 | U, S | mic.js | `dt` |
| 324 | IdxMicStart | wb_mic.start | — | | mic.js | `` |
| 325 | IdxMicStop | wb_mic.stop | — → VI32 | | mic.js | `` |
| 326 | IdxMicUtterance | wb_mic.utterance | — → VI32 | | mic.js | `` |
| 327 | IdxMicSamples | wb_mic.samples | VI32, VI32 → VStr | S | mic.js | `it` |
| 328 | IdxCamRequest | wb_cam.request | VI32, VI32, VI32 → VI32 | U, S | cam.js | `iit` |
| 329 | IdxCamState | wb_cam.state | — → VI32 | | cam.js | `` |
| 330 | IdxCamOff | wb_cam.off | — | | cam.js | `` |
| 331 | IdxCamImage | wb_cam.image | VI32 → VI32 | S | cam.js | `t` |
| 332 | IdxCamFrame | wb_cam.frame | — → VI32 | | cam.js | `` |
| 333 | IdxCamSnapshot | wb_cam.snapshot | VI32 → VI32 | S | cam.js | `t` |
| 334 | IdxCamWidth | wb_cam.width | — → VI32 | | cam.js | `` |
| 335 | IdxCamHeight | wb_cam.height | — → VI32 | | cam.js | `` |

Doc strings and errors per row:
- polygon: 5 when malformed or more than 4096 points; fewer than 3 points draw nothing; 0 = ok.
- image_pixels: 5 for a bad handle.
- set_image_pixels: 5 for a bad handle, a malformed blob, or bounds other than (0..h-1, 0..w-1).
- draw_image_rect: 5 for a bad handle; w ≤ 0 or h ≤ 0 draws nothing; it opens the screen as draw_image does.
- sound_samples: 5 for a bad handle or a sound without PCM.
- request (both): the boolean is -1 = on, 0 = not.
- state: -1 while on, else 0.
- record: 5 when seconds is outside 0.1..30 or not finite; result is the clip handle or 0.
- stop: clip handle or 0. utterance: clip handle or 0, never waits.
- samples: 5 when count is outside 1..16000; result is a `Single()` blob.
- cam request: 5 when width is outside 16..1280 or height outside 16..960; 7 for the live image.
- image: the live handle; 7 when the live image cannot be created.
- frame: frames received so far.
- snapshot: a new image; 7 at the limit.
- width and height: size of the live image (640/480 before any frame).

Suspending rows (320, 323, 328) always suspend: JS sets `host.pending` and returns 1, as `load_image` does
(`gfx2d.js:213-217`). The answer is stored in `host.result.i32`.

### C2 Builtins (`builtins/media.go`, Phase 7, `DocDE` set)

Categories: `sound` for Mic*, `graphics` for Cam*. Binding: `BindHost` on the C1 row.
- `suspending(...)` sets Suspends and calls p3. Wrap it so Phase becomes 7 afterwards.
- `withStmt` on S rows.

| Builtin | Overload |
|---|---|
| `MicRequest() As Boolean` | suspending, `wb_mic.request` |
| `MicOn() As Boolean` | `wb_mic.state` |
| `MicOff` (sub) | `wb_mic.off` |
| `MicRecord(seconds As Double) As Integer` | suspending, withStmt, `wb_mic.record` |
| `MicStart` (sub) | `wb_mic.start` |
| `MicStop() As Integer` | `wb_mic.stop` |
| `MicUtterance() As Integer` | `wb_mic.utterance` |
| `CamRequest(Optional width = 640, Optional height = 480) As Boolean` | suspending, withStmt, `wb_cam.request` |
| `CamOn() As Boolean` | `wb_cam.state` |
| `CamOff` (sub) | `wb_cam.off` |
| `CamImage() As Integer` | withStmt, `wb_cam.image` |
| `CamFrame() As Integer` | `wb_cam.frame` |
| `CamSnapshot() As Integer` | withStmt, `wb_cam.snapshot` |
| `CamWidth() As Integer` / `CamHeight() As Integer` | `wb_cam.width` / `wb_cam.height` |
| `DrawImage img, x, y, width, height` | new overload in `gfx.go` (C2a) |

C2a: `hostErr("wb_gfx.draw_image_rect", img, x, y, arg("width", tD), arg("height", tD))`. It is added to the
existing DrawImage builtin, which stays Phase 3.

`func IsDevice(b *Builtin) bool` in `media.go`: true when any overload targets `wb_mic.` or `wb_cam.`.

TestTableOrder: insert the following directly before `p4bOrder`, after `ChannelClose`:
`MicRequest MicOn MicOff MicRecord MicStart MicStop MicUtterance CamRequest CamOn CamOff CamImage CamFrame
CamSnapshot CamWidth CamHeight`.

Docs, EN then DE:
- MicRequest
  - EN: Asks for the microphone through the consent bar and returns True when it is on. Returns False without a
    microphone or after the user declined in this run.
  - DE: Fragt über die Zustimmungsleiste nach dem Mikrofon und gibt True zurück, wenn es an ist. Gibt False
    zurück, wenn kein Mikrofon da ist oder der Nutzer in diesem Lauf abgelehnt hat.
- MicOn
  - EN: True while the microphone delivers sound.
  - DE: True, solange das Mikrofon Ton liefert.
- MicOff
  - EN: Turns the microphone off for this run.
  - DE: Schaltet das Mikrofon für diesen Lauf aus.
- MicRecord
  - EN: Records the next 0.1 to 30 seconds and returns them as a sound. Returns 0 when the microphone is off.
  - DE: Nimmt die nächsten 0,1 bis 30 Sekunden auf und gibt sie als Sound zurück. Gibt 0 zurück, wenn das
    Mikrofon aus ist.
- MicStart
  - EN: Marks the start of a free recording that MicStop ends.
  - DE: Markiert den Anfang einer freien Aufnahme, die MicStop beendet.
- MicStop
  - EN: Returns the sound from the MicStart mark to now (at most the last 30 seconds), or 0 without a mark.
  - DE: Gibt den Sound von der MicStart-Marke bis jetzt zurück (höchstens die letzten 30 Sekunden), oder 0 ohne
    Marke.
- MicUtterance
  - EN: Returns the next finished utterance as a sound, or 0. Never waits.
  - DE: Gibt die nächste fertige Äußerung als Sound zurück, oder 0. Wartet nie.
- CamRequest
  - EN: Asks for the camera through the consent bar. Frames fit into width by height. True when it is on.
  - DE: Fragt über die Zustimmungsleiste nach der Kamera. Bilder passen in Breite mal Höhe. True, wenn sie an ist.
- CamOn
  - EN: True while camera frames arrive.
  - DE: True, solange Kamerabilder ankommen.
- CamOff
  - EN: Turns the camera off for this run.
  - DE: Schaltet die Kamera für diesen Lauf aus.
- CamImage
  - EN: The live camera image. Same handle for the whole run; black 640 by 480 until the first frame.
  - DE: Das Live-Kamerabild. Derselbe Handle für den ganzen Lauf; schwarz 640 mal 480 bis zum ersten Bild.
- CamFrame
  - EN: The number of camera frames received so far.
  - DE: Die Zahl der bisher empfangenen Kamerabilder.
- CamSnapshot
  - EN: A new image with a copy of the current camera frame.
  - DE: Ein neues Bild mit einer Kopie des aktuellen Kamerabilds.
- CamWidth
  - EN: Width of the live camera image.
  - DE: Breite des Live-Kamerabilds.
- CamHeight
  - EN: Height of the live camera image.
  - DE: Höhe des Live-Kamerabilds.
- DrawImage, new overload
  - EN: Draws a whole image scaled into the rectangle x, y, width, height.
  - DE: Zeichnet ein ganzes Bild skaliert in das Rechteck x, y, Breite, Höhe.

### C3 Intrinsics (prelude files only; folded keys in `sema/prelude.go` intrinsics)

| Key | Params | Result | Lowering |
|---|---|---|---|
| `__mediapolygon` | (blob String, color Integer, filled Integer) | Void | `rc := host(polygon)`, `raiseIfNonZero(rc)` |
| `__mediaimagepixels` | (img Integer) | String | `host(image_pixels, img, stmtVal())` |
| `__mediasetimagepixels` | (img Integer, blob String) | Void | `rc := host(set_image_pixels)`, raise |
| `__mediasoundsamples` | (snd Integer) | String | `host(sound_samples, snd, stmtVal())` |
| `__mediamicsamples` | (count Integer) | String | `host(wb_mic.samples, count, stmtVal())` |

- Sema gives each its own case in `intrinsic()` using `parArgs(args, t, want...)`. The `default` branch must not
  catch them.
- Lowering: `func (fs *fnState) mediaIntrinsic(c *sema.Call, name string) (*ir.Value, types.Type)` in
  `lower/media_intrinsics.go`. A `case` in `preludeIntrinsic` (`lower/intrinsics.go:90-117`) routes the five names
  there.

### C4 Prelude module `media` (`prelude/media.bas`)

- Registration: `{Name: "media", Path: "@prelude/media.bas", Names: ImagePixels, SetImagePixels, Polygon,
  FillPolygon, MicSamples, SoundSamples}`. It is appended after `threads` in `Modules()`.
- Mentioning `Vec2` pulls in `vec` (fixpoint in `sema/prelude.go:44-90`).

```basic
Public Function ImagePixels(img As Integer) As Integer(,)
    Dim sample(,) As Integer
    Return __ParDecode(sample, __MediaImagePixels(img), 0)
End Function
Public Sub SetImagePixels(img As Integer, pixels(,) As Integer)
    __MediaSetImagePixels(img, __ParEncode(pixels))
End Sub
Public Sub Polygon(points() As Vec2, color As Integer)      ' __MediaPolygon(__ParEncode(points), color, 0)
Public Sub FillPolygon(points() As Vec2, color As Integer)  ' same with 1
Public Function MicSamples(count As Integer) As Single()    ' decode __MediaMicSamples(count), sample Single()
Public Function SoundSamples(sound As Integer) As Single()  ' decode __MediaSoundSamples(sound)
```

If `As Integer(,)` is not accepted as a function result type, report BLOCKED. Do not change the API.

### C5 Blob layouts

Units are UTF-16. An i32 is 2 units, low first. An f64 is 4 units, low first. An f32 is its i32 bit pattern.

| Blob | Layout | Units |
|---|---|---|
| pixels `Integer(,)` | rank 2, (0, h), (0, w), then h·w i32 row-major (y slowest) | 10 + 2·h·w |
| samples `Single()` | rank 1, (0, n), then n f32 bits | 6 + 2·n |
| points `Vec2()` | rank 1, (lb, n), then per point X f64 and Y f64 (lb may be anything) | 6 + 8·n |

- Readers reject the blob (error 5 at the caller) when any of these holds:
  - the rank is wrong;
  - a len is < 0;
  - the total length differs from the header;
  - n > 2²⁴.
- Pixel values:
  - read: -1 = transparent, else `&HRRGGBB`;
  - write: v < 0 becomes -1, else `v And &HFFFFFF`.
- JS `R.blob` (core.js):
  - `pixels(w, h, Int32Array) → string`;
  - `samples(Float32Array) → string`;
  - `readPixels(str) → {w, h, data} | null` (null unless rank 2 with both lbs 0);
  - `readPoints(str) → Float64Array(2n) | null`;
  - `count(str) → n | -1`.
  - Strings are built with `String.fromCharCode` in chunks of `CHUNK`.
- Go `host/blob.go`:
  - `PixelsBlob(w, h int, pix []int32) []uint16`;
  - `SamplesBlob(s []float32) []uint16`;
  - `ReadPixels(u []uint16) (w, h int, pix []int32, ok bool)`;
  - `ReadPoints(u []uint16) (xy []float64, ok bool)`;
  - `BlobCount(u []uint16) int`.
- `LOG_COUNT` / `logCount`: `{"wb_gfx.polygon": 0, "wb_gfx.set_image_pixels": 1}`. The argument at that position
  is logged as the number `count(blob)` (-1 when malformed).

### C6 WAV to 16 kHz (JS `R.wav16k(bytes) → Float32Array|null` in core.js; Go `host.WAV16k(b []byte) ([]float32, bool)`)

```
parse RIFF/WAVE chunks (odd sizes padded); need fmt and data
tag 1 = PCM 8/16/24/32-bit, 3 = float32, 0xFFFE = extensible (use the subformat's first two bytes as the tag)
channels 1..8, rate 1000..192000, block = channels*bytes; frames = floor(len(data)/block)
mono[i] = average over channels in float64 of:
          u8: (u-128)/128; s16: s/32768; s24: s/8388608; s32: s/2147483648; f32: value
frames/rate > 120 s → not usable
rate == 16000: out[i] = float32(mono[i])
else: n_out = floor(frames*16000/rate) in integer math
      for i < n_out: pos = (i*rate)/16000 (float64); j = floor(pos); f = pos-j
                     a = mono[j]; b = mono[min(j+1, frames-1)]; out[i] = float32(a+(b-a)*f)
anything else (no RIFF, bad fmt, no data) → null / false
```

### C7 Parent ↔ runner messages (every message carries `runId`; the runner adds it on its own posts)

Parent → runner. The parent sends these only while `running`.

| type | fields |
|---|---|
| `wb:device` | `kind` 'mic' or 'cam'; `state` 'on', 'off', 'denied' or 'unavailable' |
| `wb:mic` | `samples` Float32Array, length 1..4800 (transferred) |
| `wb:cam` | `frame` ImageBitmap, ≤ 2048 per side; `width` and `height` ints equal to the frame (frame transferred) |

Runner → parent. `checkIncoming` validates them, and they are dispatched only for the current run.

| type | fields |
|---|---|
| `wb:device-request` | `kind`; for 'cam' also `width` int 16..1280 and `height` int 16..960 |
| `wb:device-release` | `kind` |
| `wb:cam-ack` | — |

Runner host hooks (C7a):
- `createHost` option `device(msg)` posts a runner → parent message.
- mic.js sets `host.micDev = {state(s), push(samples)}`. cam.js sets `host.camDev = {state(s), frame(bmp, w, h)}`.
- `host.awaiters.mic(request, done)` and `host.awaiters.cam(request, done)` serve the runner's suspend.
- `host.performers.mic` and `host.performers.cam` are the headless answers: result 0, synchronous.
- Request objects:
  - `{kind:'mic', op:'request'}`;
  - `{kind:'mic', op:'record', count, stmt}`;
  - `{kind:'cam', op:'request', width, height, stmt}`.
- When `host.camDev` is missing, the runner closes a received frame.

### C8 Object fields

**Image objects** (`gfx2d.js` addPixels) gain optional fields:
- `live` (true for the camera image);
- `bitmap` (the latest ImageBitmap; the previous one is closed);
- `stale` (pixels not yet materialised);
- `textures` (3D CanvasTextures that follow frames);
- `texCanvas`.

**gfx2d** gains:
- `g.addLiveImage(stmt) → handle`: 640×480, pixels 0, error 7 at the limit;
- `g.materialize(im)`;
- `g.liveHandle` (0 until created).

**Devices** gain:
- `uploadBitmap(token, bitmap, w, h)`;
- `readBitmap(bitmap, w, h) → Int32Array`;
- `drawImageRect(token, x, y, w, h)`;
- `polygon(xs, ys, color, filled)`.

**Sound entries** (`audio.js` `s.addSound(buffer, pcm)`) gain `pcm` (a Float32Array at 16 kHz, or null).
- New `s.clip(pcm)` returns `s.addSound(device ? device.bufferFromPCM(pcm) : null, pcm)`.
- New audio device method `bufferFromPCM(pcm)`: an AudioBuffer at 16000 Hz.
- `sound_duration` uses `pcm.length/16000` when the buffer is null and pcm is set.

**Go `host.Media`** gains:
- `soundPaths map[int32]string`;
- `liveImage int32` (0 = none).

New methods in the new file `host/media_devices.go`:
- `LiveImage() (int32, int32)`;
- `CamSnapshot() (int32, int32)`;
- `ImagePixels(h int32) ([]uint16, int32)`;
- `SetImagePixels(h int32, u []uint16) int32`;
- `Polygon(u []uint16) int32`;
- `DrawImageRect(h int32, w, hh float64) int32`;
- `SoundSamples(h int32) ([]uint16, int32)`;
- `MicSamples(count int32) ([]uint16, int32)`.

`FreeImage` returns 5 for the live handle.

### C9 Locale keys (all 16 `ui/lang/wasbas/*.json`)

| Key | EN | DE |
|---|---|---|
| `wasbas.toolbar.mic_off` (changed) | Enable the microphone for this run. Sound stays on this device. | Mikrofon für diesen Lauf einschalten. Der Ton bleibt auf diesem Gerät. |
| `wasbas.toolbar.cam` | Camera | Kamera |
| `wasbas.toolbar.cam_off` | Enable the camera for this run. Pictures stay on this device. | Kamera für diesen Lauf einschalten. Die Bilder bleiben auf diesem Gerät. |
| `wasbas.toolbar.cam_pending` | Cancel camera request | Kameraanfrage abbrechen |
| `wasbas.toolbar.cam_on` | Camera on. Click to turn off | Kamera an. Zum Ausschalten klicken |
| `wasbas.run.cam_failed` | Camera unavailable. Check your browser permissions. | Kamera nicht verfügbar. Prüfe die Berechtigungen des Browsers. |
| `wasbas.consent.mic` | This program asks for the microphone. Sound stays on this device. | Dieses Programm möchte das Mikrofon benutzen. Der Ton bleibt auf diesem Gerät. |
| `wasbas.consent.cam` | This program asks for the camera. Pictures stay on this device. | Dieses Programm möchte die Kamera benutzen. Die Bilder bleiben auf diesem Gerät. |
| `wasbas.consent.allow` | Allow | Erlauben |
| `wasbas.consent.deny` | Deny | Ablehnen |
| `wasbas.group.devices` (T18) | AI & devices | KI & Geräte |

- The other 14 locales get real translations.
- The cam keys and the consent keys join the "must differ from en" list (`ui/desktop_wasbas_i18n_test.go:111`).

### C10 Diagnostics, runtime errors, messages

- **Compiler codes:** none new. Reused:
  - WB2603 (`proc`, `builtin` = the public name);
  - WB4103 (`feature` = the name).
- **Runtime numbers:** none new. Only 5 and 7.
- **Server actions** (`internal/wbapp/actions.go` safeModule): modules `wb_mic` and `wb_cam` give the error text
  "the microphone, the camera and AI models are not available in server actions".
- **Review list** (`internal/server/wasbas_generate.go:184-194`): modules `wb_mic` and `wb_cam`.

### C11 New files

- Go:
  - `internal/wasbas/host/registry_media.go`, `blob.go`, `blob_test.go`, `wav16k.go`, `wav16k_test.go`,
    `media_devices.go`;
  - `internal/wasbas/testdata/media/vectors.json`;
  - `internal/wasbas/builtins/media.go`;
  - `internal/wasbas/prelude/media.bas`;
  - `internal/wasbas/lower/media_intrinsics.go`;
  - `internal/wasbas/sema/media.go`;
  - `internal/wasbas/interp/devices.go`, `devices_test.go`.
- Sema cases: `internal/wasbas/testdata/sema/media_rules.bas`, `media_qb.bas`.
- Conformance: `internal/wasbas/testdata/conformance/media_pixels.{bas,out}`, `media_polygon.{bas,out}`,
  `media_samples.{bas,out,wav}`.
- JS:
  - `ui/js/wasbas/runtime/mic.js`, `cam.js`;
  - `ui/js/desktop/apps/wasbas/wasbas-devices.js`;
  - `scripts/wasbas/test-media-unit.mjs`, `test-devices-unit.mjs`.
- Browser tests: `internal/server/wasbas_devices_browser_test.go`, `wasbas_mirrors_browser_test.go`.
- Demo: `internal/wasbas/examples/mirrors/` (`main.bas`, optional `fx.bas`, `meta.json`, `expect.json`,
  `expect.out`, `expect.log`).

## 3 Batches

| Batch | Tasks (parallel inside a batch) |
|---|---|
| 1 | T01 rows · T02 blob + WAV in Go · T03 conformance assets · T04 parent device shell |
| 2 | T05 builtins · T06 prelude + intrinsics · T07 Go stand-ins · T08 core/audio JS |
| 3 | T09 gfx2d/WebGL · T10 mic.js · T12 sema rules + wbapp + review |
| 4 | T11 cam.js + 3D · T13 runner + IDE wiring + locales |
| 5 | T14 conformance cases · T15 exports · T16 docs · T17 Chrome smoke |
| 6 | T18 demo 49 |
| 7 | T19 demo screenshots + measurement |
| 8 | T20 combined review · T21 security review |

Known red spans:
- `TestJSSyncImports` is red from T01 until T11.
- Manual `TestCoverage` is red from T05 until T16.

Everything else stays green after each task.

---

## S1-T01 — host rows 315–335 (maker-agent)

**Goal.** Add the 21 rows of C1.

**Files.**
- New: `internal/wasbas/host/registry_media.go`.
- Edit: `host/registry.go` (the Registry append at ~314), `host/host_test.go`, `host/js_sync_test.go`.

**Do.**
1. Write `FirstMedia`, the Idx constants (iota from `FirstMedia`) and `var mediaImports = []Import{...}`, with
   Doc strings from C1.
2. Change the Registry line to `append(append(append([]Import{...}, serviceImports()...), parImports...),
   mediaImports...)`.
3. host_test (lines 12-16): pin `len 336`, `Lookup("wb_cam.height").Index == 335`, `IdxCamHeight == 335`,
   `FirstMedia == 315`. Keep the old pins.
4. js_sync_test pairs (lines 26-44): append `{"wb_mic","mic.js"}` and `{"wb_cam","cam.js"}`.

**Tests.**
`go test ./internal/wasbas/host/... -count=1 -run '(?i)(TestRegistryTable|TestP3Rows|TestLookupAndUse)'`.
Also run `go test ./internal/wasbas/lower/... -count=1 -run '(?i)TestIRGoldens'`; it must be unchanged.
TestJSSyncImports is expected red until T11. Report it, do not fix it.

**Commit.** `Add WasBas host rows 315-335 for microphone, camera, pixels and polygons`.
**Depends.** None.

## S1-T02 — Go blobs and WAV parser (maker-agent)

**Goal.** C5 Go side and C6 Go side, with shared vectors.

**Files.**
- New: `host/blob.go`, `host/blob_test.go`, `host/wav16k.go`, `host/wav16k_test.go`,
  `internal/wasbas/testdata/media/vectors.json`.

**Do.**
1. Implement C5 and C6 exactly.
2. Write `vectors.json` as `{"blobs":[...],"wav":[...]}`.
   - Blob vectors: `{"kind":"pixels"|"samples"|"points", "w","h" | "values", "units":[...]}`, computed by hand
     from C5. Cover a 2×3 pixel array with a -1 value, samples [0, 0.5, -1.25], and points with lb 1 and two
     points.
   - At least 5 WAV vectors: `{"name","hex","pcm":[...]}` where pcm is float32 values in decimal JSON.
     1. 16 kHz mono s16 [0, 16384, -32768] gives [0, 0.5, -1].
     2. 8 kHz mono u8 [128, 255, 0] gives 6 outputs (the interpolation path).
     3. 48 kHz stereo s16 with 3 frames gives 1 output (averaging).
     4. 22050 Hz float32.
     5. Extensible 24-bit.
   - Plus 3 bad inputs: no RIFF, a missing data chunk, 9 channels.
3. Tests read the file. Writers must give the exact units. Readers must round-trip them and reject a truncated
   copy and a rank-1 blob passed as pixels. `BlobCount` is checked too.

**Tests.** `go test ./internal/wasbas/host/... -count=1 -run '(?i)(Blob|WAV16k)'`.
**Commit.** `Add WasBas media blob codec and 16 kHz WAV parser in Go`.
**Depends.** None.

## S1-T03 — conformance assets and `media_` prefix (maker-agent)

**Goal.** Conformance cases can carry a WAV sidecar (G11).

**Files.**
- Edit: `internal/wasbas/conformance/conformance.go`, `conformance/run_test.go`, `cmd/wasbas-dev/suite.go`,
  `scripts/test-wasbas.mjs`.

**Do.**
1. In `conformance.go`:
   - add `"media_"` to Prefixes (line 18);
   - allow `.wav` in Load (119-126);
   - add `Assets map[string][]byte` to Case (31-45);
   - in loadCase (151-215), read `NAME.wav` into `Assets["assets/NAME.wav"]`.
2. Find how the existing gallery/asset tests key the Go `AssetLoader` and the Node `opts.assets` object (full
   `assets/...` path or a stripped one). Use that same key in both. If they differ, report it under Deviations.
3. `run_test.go` runCaseWith (135-171): set `Assets` in `interp.Options` when the case has assets.
4. `suite.go`:
   - suiteCase (35-45) gains `Assets map[string]string` (base64) with JSON tag `assets,omitempty`;
   - buildCase passes `interp.Options.Assets` (line ~191).
5. `test-wasbas.mjs` runSuite (127-163): decode `entry.assets` into `{path: Uint8Array}` and pass it as
   `assets` in `base`.

**Tests.** `go test ./internal/wasbas/conformance/... -count=1 -run '(?i)(TestCorpusCounts|TestLoad)'` and
`npm run test:wasbas`. Both must stay green; there is no media case yet.
**Commit.** `Let WasBas conformance cases carry a WAV asset`.
**Depends.** None.

## S1-T04 — parent device shell `wasbas-devices.js` (maker-agent)

**Goal.** One parent module that owns microphone and camera capture and the consent bar (§4.4, C7, G19).

**Files.**
- New: `ui/js/desktop/apps/wasbas/wasbas-devices.js`.
- Edit: `ui/css/desktop-app-wasbas.css`, `ui/css/wasbas-standalone.css`.

**API.**
`IDE.createDevices({host, t, micButton, camButton, native, send(msg, transfer), levels(levels), onMicError,
onCamError, focus})` returns `{enable(imports), request(msg), release(kind), ack(), reset(), dispose()}`.
It is published as `window.WasBasIDE.createDevices` (same pattern as the other panel modules). Nothing calls it
yet; T13 wires it.

**Do.**
1. **Move, do not copy, the microphone session logic.** Read `microphone()` in `wasbas-run.js:162-250` (data-mic
   states, trusted click, AudioContext, Analyser every 40 ms → `levels`, stop on hidden/pagehide/ended) and
   rebuild it here. T13 deletes the old function.
2. `enable(imports)`:
   - show the mic button when any import starts with `wb_mic.` or equals `wb_snd.mic_level`;
   - show the cam button for `wb_cam.`;
   - turn on the PCM pump only when `wb_mic.` is imported.
3. Microphone PCM: one session feeds the analyser and a `ScriptProcessorNode(4096, channels, 1)` → gain 0 →
   destination.
4. Camera:
   - `getUserMedia({video:{width:{ideal:w}, height:{ideal:h}}})` into a hidden muted `<video playsinline>`
     inside `host`;
   - a pump on `requestVideoFrameCallback`, else `requestAnimationFrame`, at least 33 ms apart, one frame in
     flight;
   - `createImageBitmap(video, {resizeWidth, resizeHeight})`;
   - send `{type:'wb:cam', frame, width, height}` with `[frame]`;
   - `ack()` clears the in-flight flag.
5. Consent bar `.wb-consent`:
   - `role="alertdialog"` with the text `t('wasbas.consent.'+kind)`, Allow and Deny buttons (`data-act`);
   - at most one bar per kind; Allow gets focus; Escape means Deny;
   - after an answer, call `focus()`;
   - only `event.isTrusted` clicks act.
6. `request(msg)` decides in this order:
   1. `unavailable` when `!isSecureContext`, there is no `navigator.mediaDevices`, or (kind cam and `native`);
   2. `on` at once when the device is already on (for cam: refit to the new box, no bar);
   3. `denied` at once when denied or turned off by the user in this run (G19);
   4. otherwise show the bar. A request while that bar is open is ignored.
7. Allow → `getUserMedia`.
   - Success: `on`.
   - `NotAllowedError`: `denied`, plus onMicError or onCamError.
   - Other errors: `unavailable`, plus the error callback.
8. Toolbar click while off starts the device and sends `on`. Click while on stops it, sends `off` and marks the
   kind denied for the run.
9. `release(kind)` stops capture and sends `off`. It does not mark denied.
10. `reset()` at run end stops everything, hides the bars, clears the denied marks and sets the buttons to off,
    without sending anything. `dispose()` also removes the listeners.
11. Track `ended`, `visibilitychange` (hidden) and `pagehide` stop the device and send `off`.
12. CSS: style `.wb-consent` in both sheets.
    - Only tokens. No hex colours.
    - Transitions only inside the existing `@media (prefers-reduced-motion: no-preference)` block.
    - Absolute strip at the bottom of the runner pane.

Resampler (continuous across blocks; `prev` = last input sample, `t` in [0,1)):

```
x = mono block (average of input channels); step = ctx.sampleRate / 16000; arr = [prev, ...x]
p = t; while p < x.length: j = floor(p); f = p - j; out.push(arr[j] + (arr[j+1] - arr[j]) * f); p += step
t = p - x.length; prev = x[x.length-1]; every 1600 queued outputs: send({type:'wb:mic', samples}, [buffer])
```

**Tests.** `go test ./ui -count=1 -run '(?i)(TestWasBasStylesheetScoped|TestWasBasScriptKeysExist)'`. The file
only uses keys that T13 adds, so TestWasBasScriptKeysExist may stay red until T13. Note that in the report.
**Commit.** `Add the WasBas parent device shell with consent bar`.
**Depends.** None.

## S1-T05 — builtins (maker-agent)

**Goal.** C2.

**Files.**
- New: `internal/wasbas/builtins/media.go`.
- Edit: `builtins/builtins.go` (`collect()` order: insert `mediaBuiltins()` before the qb builtins),
  `builtins/gfx.go` (the DrawImage overload at line 64), `builtins/builtins_test.go` (TestTableOrder string).

**Do.**
1. Follow the Phase-7 wrapper pattern of `builtins/sound.go` (`live := func(b, de)`).
2. `IsDevice` as in C2.
3. Allowed categories are only sound and graphics.

**Tests.**
`go test ./internal/wasbas/builtins/... ./internal/wasbas/lower/... -count=1 -run '(?i)(TestTableOrder|TestRegistryInvariants|binding|TestIRGoldens)'`.
The reference test `TestDocumentShape` must still see Erl last:
`go test ./internal/wasbas/reference/... -count=1`.
Manual TestCoverage will be red (G12).

**Commit.** `Add WasBas Mic and Cam builtins and the scaled DrawImage overload`.
**Depends.** T01.

## S1-T06 — prelude `media`, intrinsics, lowering (maker-agent)

**Goal.** C3 and C4.

**Files.**
- New: `prelude/media.bas`, `lower/media_intrinsics.go`.
- Edit: `prelude/prelude.go` (embed + module), `prelude/prelude_test.go` (`uses["media"]`), `sema/prelude.go`
  (intrinsics table + cases), `lower/intrinsics.go` (route).

**Do.**
1. `media.bas` exactly as C4.
2. The `uses` program calls all six names. Do not run it; it only has to compile.
3. The lowering mirrors `parIntrinsic` (`lower/threads.go:376`): an `arg(i, t)` helper with `fs.convert`.
   - String results return `types.TString`.
   - For the two ErrCode intrinsics, call `fs.raiseIfNonZero(rc)`.

**Tests.**
`go test ./internal/wasbas/prelude/... ./internal/wasbas/sema/... ./internal/wasbas/lower/... -count=1 -run '(?i)(TestModulesCompile|TestInclusion|TestExpect|TestIRGoldens)'`.

**Commit.** `Add the WasBas media prelude with pixel, polygon and sample helpers`.
**Depends.** T01.

## S1-T07 — Go stand-ins (maker-agent)

**Goal.** Rows 315–335 in the Go interpreter (§6, C8 Go).

**Files.**
- New: `interp/devices.go`, `interp/devices_test.go`, `host/media_devices.go`.
- Edit: `interp/hostcall.go` (call `deviceCall` before `mediaCall` at 131-141), `interp/media.go` (logArgs uses
  logCount), `host/media.go` (soundPaths in LoadSound, the live-handle check in FreeImage).

**Do.**
1. `deviceCall` has the same shape as `mediaCall`.
   - Rows 315–319 are recorded with `md.Record(h.FullName(), logArgs(...))` and charge alloc growth like
     mediaCall.
   - Rows 320–335 are never recorded.
2. Blob arguments come from `args[i].(*strObj).u` (G4). String results are built like `stmtStr`.
3. Suspending rows complete with their result the way the interpreter completes `load_image`: find it in
   `interp/l2.go:34-80`.
4. Stand-ins:
   - mic: request 0, state 0, off no-op, record 0 (5 check first), start no-op, stop 0, utterance 0, samples
     gives `count` zeros (5 check);
   - cam: request runs the box check (5), then `LiveImage` (7), then result 0; state 0; image gives the live
     handle; frame 0; snapshot copies the live image; width and height are those of the live image, or 640/480.
5. `Polygon` and `DrawImageRect` validate and open the screen exactly as triangle and draw_image do.
6. `ImagePixels` turns nil pix into -1s.
7. `SetImagePixels` applies the C5 write rule and lazy allocation via allocBytes, like SetPixel (`media.go:323`).
8. `SoundSamples`: path from `soundPaths`, bytes from `assets`, then `WAV16k`; otherwise 5.

**Test** (`devices_test.go`, one table test running a small program at L1):
- `ImagePixels` round trip;
- `SetImagePixels` with wrong bounds gives 5;
- `CamImage` gives the same handle twice, and `FreeImage` on it gives 5;
- `CamSnapshot` has GetPixel 0;
- `MicRequest` is False and `MicSamples(3)` has length 3;
- `FillPolygon` with 2 points draws nothing and logs `wb_gfx.polygon` with count 2.

`go test ./internal/wasbas/interp/... ./internal/wasbas/host/... -count=1 -run '(?i)(Devices|TestRegistryTable)'`.

**Commit.** `Add WasBas Go stand-ins for microphone, camera, pixels and polygons`.
**Depends.** T01, T02 (and T05/T06 for the test program; run the test after they land and say so if waiting).

## S1-T08 — JS core blobs, WAV, sound PCM (maker-agent)

**Goal.** C5, C6 and C8 on the JS side. Trace exclusion and on-demand entries.

**Files.**
- Edit: `ui/js/wasbas/runtime/core.js`, `ui/js/wasbas/runtime/audio.js`, `scripts/test-wasbas.mjs` (spawn the new
  unit file; BUDGET_FILES gets the unit file).
- New: `scripts/wasbas/test-media-unit.mjs`.

**Do.**
1. core.js:
   - `R.blob`;
   - `R.wav16k`;
   - `LOG_COUNT` used in `record` (304-319);
   - `wb_mic` and `wb_cam` in the exclusion at line 332;
   - ON_DEMAND entries `wb_mic: {runtime:[{file:'mic.js', realOnly:false}]}` and `wb_cam` → `cam.js`, in the
     shape of the `wb_par` entry.
2. audio.js:
   - `s.addSound(buffer, pcm)`;
   - `s.clip(pcm)`;
   - device `bufferFromPCM`;
   - the headless performer (96-103) passes `R.wav16k(bytes)`;
   - `def('sound_samples', 'it', …)`: 5 for a bad handle or null pcm, else `host.writeStr(R.blob.samples(pcm))`;
   - the `sound_duration` fallback.
3. `test-media-unit.mjs`:
   - loads core.js and audio.js the way `test-runtime-unit.mjs` does;
   - reads `internal/wasbas/testdata/media/vectors.json`;
   - checks every blob vector (writer units and reader values) and every WAV vector
     (`Math.fround(expected) === got`, bad inputs give null).

**Tests.** `node scripts/wasbas/test-media-unit.mjs`, then `npm run test:wasbas`.
**Commit.** `Add WasBas JS media blobs, WAV parsing and sound samples`.
**Depends.** T02.

## S1-T09 — gfx2d and WebGL: pixels, polygons, scaled images, live image support (maker-agent)

**Goal.** Rows 315–318 in JS, plus the C8 image helpers.

**Files.**
- Edit: `ui/js/wasbas/runtime/gfx2d.js`, `ui/js/wasbas/runtime/gfx-webgl.js`.

**Do.**
1. `def('polygon', 'sii', …)`:
   - `R.blob.readPoints`; null or more than 4096 points → 5; fewer than 3 → 0;
   - otherwise follow the `triangle` def at line 176 for camera, alpha, blend and line width;
   - call `dev.polygon(xs, ys, color, filled)`.
2. `image_pixels`: materialize, then `host.writeStr(R.blob.pixels(...))`.
3. `set_image_pixels`: readPixels; size equal to the image; write rule; `stale = false`; `dirty`.
4. `draw_image_rect`: as `draw_image` at line 268, then `dev.drawImageRect`.
5. `g.addLiveImage`, `g.materialize(im)` (via `dev.readBitmap`; a no-op without a bitmap).
6. `sync` (87-91): `if (im.bitmap && im.stale) dev.uploadBitmap(...) else dev.upload(...)`.
7. `get_pixel` and `set_pixel` materialize first. `free_image` of the live handle → 5.
8. Canvas device:
   - polygon: a path with `fill('nonzero')`, or `stroke` with the current line width;
   - drawImageRect: `ctx.drawImage(canvas, x, y, w, h)`;
   - uploadBitmap: `drawImage(bitmap)` into the image canvas;
   - readBitmap: a scratch canvas, then `getImageData`, then `(r<<16)|(g<<8)|b`.
9. WebGL:
   - filled polygon: ear clipping into the existing tri path;
   - outline: the existing `outline(m, xs, ys, halfWidth, col)` closed;
   - uploadBitmap: `texImage2D(..., bitmap)`;
   - drawImageRect: the image quad scaled.

```
earClip(P): drop repeated and closing duplicates; n < 3 → []; if signed area < 0 reverse P
idx = [0..n-1]; out = []
while idx.length > 3: for each i in idx: a,b,c = prev,i,next
   if cross(a,b,c) > 0 and no other idx point inside tri(a,b,c): out += (a,b,c); remove i; next while
   none found → out += fan of idx; return out          ' self-crossing: renderer-dependent (documented)
out += last three; return out
```

**Tests.** `npm run test:wasbas`: no regressions, and headless polygon rows must not throw. Real-device drawing
is covered by T17.
**Commit.** `Draw WasBas polygons and scaled images and read and write all image pixels`.
**Depends.** T08.

## S1-T10 — `mic.js` (maker-agent)

**Goal.** Rows 320–327 in JS (§4.6, C7a).

**Files.**
- New: `ui/js/wasbas/runtime/mic.js`, `scripts/wasbas/test-devices-unit.mjs`.
- Edit: `scripts/test-wasbas.mjs` (spawn the new unit file; BUDGET_FILES gets `mic.js` and the unit file).

**Do.**
1. Follow the `speech.js:5-7` pattern (`R.modules.mic`).
2. State is one of off, pending, on, denied, unavailable.
3. The ring is a `Float32Array(480000)` with `total` = samples ever written.
4. `micDev.push`:
   - drops pushes unless state is on;
   - completes waiting records;
   - feeds the VAD.
5. `micDev.state(s)`:
   - sets the state and answers a pending request;
   - off ends waiting records with what was recorded so far (0 if nothing).
6. request:
   - pending → `host.pending = {kind:'mic', op:'request'}`;
   - the awaiter answers at once when the state is on (-1), denied or unavailable (0);
   - otherwise it calls `host.device({type:'wb:device-request', kind:'mic'})` and waits for `micDev.state`.
7. record:
   - 5 check;
   - when not on, the awaiter answers 0 at once;
   - otherwise it waits until `total >= start + count`, then `host.snd.clip(copy)`.
8. `off` → `host.device({type:'wb:device-release', kind:'mic'})` and state off.
9. start/stop: `mark = total`; stop copies `min(total-mark, 480000)` samples, or returns 0 without a mark.
10. utterance: shift the oldest pending clip into `host.snd.clip`, or return 0.
11. samples: 5 check; the last `count` samples, zero-padded at the front.
12. Headless performers answer 0.

```
VAD per 320-sample frame (20 ms): r = rms(frame)
first frame: floor = max(r, 0.002); r < floor → floor = r else floor += (r - floor) * 0.002; floor = max(floor, 0.002)
thr = max(3 * floor, 0.01); voiced = r > thr
idle: count voiced frames in a row; at 5 → start = frameStart - 4*320 - 3200 (pre-roll), clamp to total-480000
talking: lastVoiced = frame end when voiced; 30 unvoiced in a row → emit [start, min(lastVoiced+1600, total))
         length ≥ 15 s → emit [start, now) and start = now (keep talking)
emit: copy out of the ring; pending.push; pending.length > 4 → drop oldest
```

**Test** (`test-devices-unit.mjs`, mic part, synthetic 16 kHz input pushed in 1600-sample chunks):
- 1 s of noise at 0.001, 0.6 s of tone at 0.3, 1 s of noise gives exactly one utterance, 0.6 to 1.1 s long;
- `MicStart` then 0.5 s then `MicStop` gives 8000 samples;
- `MicSamples(10)` gives the last 10;
- after 31 s the ring keeps the last 30 s.

**Tests.** `node scripts/wasbas/test-devices-unit.mjs`, then `npm run test:wasbas`.
**Commit.** `Add the WasBas microphone runtime with clips and utterance detection`.
**Depends.** T08.

## S1-T12 — sema rules, server actions, generator review (maker-agent)

**Goal.** G2, the QB rule (§2.11) and C10.

**Files.**
- New: `internal/wasbas/sema/media.go`, `testdata/sema/media_rules.bas`, `testdata/sema/media_qb.bas`.
- Edit: `sema/threads.go` (`call`, line 497), `sema/calls.go` (`builtinCall`, line 396, and the place where a call
  resolves to `CallUser`), `internal/wbapp/actions.go` (safeModule 117-138), `internal/wbapp/app_test.go`,
  `internal/server/wasbas_generate.go` (184-194).

**Do.**
1. `sema/media.go`: `func (c *checker) mediaProc(p …) bool` is true when the procedure is declared in
   `@prelude/media.bas` (compare the span's file with the prelude path id).
2. threads `call`: a CallUser into a media procedure calls
   `w.find("WB2603", spanNode{span}, "'"+name+"' is used here", "proc", w.rootName(), "builtin", name)` and does
   not follow.
3. QB:
   - in `builtinCall`, `if c.qbAt(name.S) && builtins.IsDevice(b)` → `c.report("WB4103", name.S, "feature",
     name.Name)` and return nil;
   - same for a user call that resolves to a media procedure in a QB file.
4. wbapp: the new message for `wb_mic` and `wb_cam`.
5. generate: add the two modules to the review condition.

**Sema cases.**
- `media_rules.bas`: a Sub run by `Thread` that calls `MicOn()`, and one that calls `ImagePixels(1)`. Each line
  has `' expect: WB2603 @l:c`.
- `media_qb.bas`: `'$DIALECT: QB` with `MicOff` and `Polygon` lines.

**wbapp test.** `TestDevicesRejectedInServerActions`, copied from `TestThreadsRejectedInServerActions`
(`app_test.go:105-123`).

**Tests.**
`go test ./internal/wasbas/sema/... ./internal/wbapp/... -count=1 -run '(?i)(TestExpect|ServerActions)'`.
`go build ./internal/server/`.

**Commit.** `Keep WasBas devices out of threads, QB files and server actions`.
**Depends.** T05, T06.

## S1-T11 — `cam.js` and the live 3D texture (maker-agent)

**Goal.** Rows 328–335 in JS. Live image frames. `CreateTexture(CamImage())` is live.

**Files.**
- New: `ui/js/wasbas/runtime/cam.js`.
- Edit: `ui/js/wasbas/runtime/gfx3d.js` (create_texture 620-628), `ui/js/wasbas/runtime/gfx3d-assets.js`
  (`textureFromCanvas`), `scripts/wasbas/test-devices-unit.mjs` (cam part), `scripts/test-wasbas.mjs`
  (BUDGET_FILES gets `cam.js`).

**Do.**
1. `R.modules.cam` with state like mic.
2. request: 5 box check; `g.liveHandle || g.addLiveImage(stmt)`; `host.pending = {kind:'cam', op:'request',
   width, height, stmt}`.
3. The awaiter answers -1 when on and the box is unchanged. Otherwise it posts `wb:device-request` with the box
   and waits.
4. image and snapshot:
   - image ensures the live image;
   - snapshot ensures it, materializes it, and copies it via `addPixels` (7).
5. width and height read the live image, else 640/480.
6. `camDev.frame(bmp, w, h)`:
   - no live image → `bmp.close()`, then ack;
   - otherwise close the old bitmap, set the size (new pixels when it changed), `stale`, `dirty`, `frames++`;
   - for each texture in `im.textures`: draw into `im.texCanvas`, `needsUpdate = true`;
   - then `host.device({type:'wb:cam-ack'})`.
7. `off` sends a release and sets state off. The live image keeps its last frame.
8. 3D: when `im.live`, use `textureFromCanvas(im.texCanvas || new canvas)` and push it to `im.textures`. All
   other images keep the copy path.
9. Headless performers answer 0.

**Test** (`test-devices-unit.mjs`, cam part, fake bitmap `{width, height, close()}`):
- `CamImage` is stable;
- two frames close the first bitmap, `CamFrame` is 2, and the size follows;
- `FreeImage(live)` is 5;
- headless `CamRequest` is 0;
- `CamSnapshot` gives a new handle.

**Tests.** `node scripts/wasbas/test-devices-unit.mjs`;
`go test ./internal/wasbas/host/... -count=1 -run '(?i)TestJSSync'` (now green); `npm run test:wasbas`.
**Commit.** `Add the WasBas camera runtime with a live image and live texture`.
**Depends.** T09, T10.

## S1-T13 — runner protocol, IDE, player, export page wiring, locales (maker-agent)

**Goal.** Messages C7 end to end, buttons, C9 keys.

**Files.**
- `ui/js/wasbas/runtime/runner.js`
- `ui/js/desktop/apps/wasbas/wasbas-run.js`, `wasbas.js`, `wasbas-player.js`
- `ui/js/wasbas/standalone.js`
- `ui/js/desktop/core/module-loader.js`
- `ui/desktop_wasbas_registration_test.go`
- `ui/desktop_wasbas_i18n_test.go`
- the 16 files `ui/lang/wasbas/*.json`

**Do.**
1. runner.js:
   - checkRunnerMessage (85-113) gets the three parent → runner types (C7);
   - `handle` routes them to `host.micDev`, `host.camDev` or `frame.close()`;
   - the createHost option `device: msg => postParent({...msg, runId})`;
   - suspend (425-460): `kind` mic or cam calls `host.awaiters[kind](request, () => resume)`, mirroring the
     `par` branch;
   - decodeAsset and assetReply: for sounds, run `R.wav16k(bytes)` before `decodeSound` detaches the bytes, then
     `addSound(decoded, pcm)`;
   - stay ≤ 1100 lines.
2. wasbas-run.js:
   - delete `microphone()`;
   - in createRunner, `const devices = IDE.createDevices({host: o.host, t, micButton: o.micButton, camButton:
     o.camButton, native: !!o.native, send: post, levels: …existing wb:levels post…, onMicError, onCamError,
     focus: () => frame && frame.focus()})`;
   - `send` posts only while running and adds `runId`;
   - checkIncoming (98-134) gets the three runner → parent types;
   - onMessage dispatches them to `devices.request`, `devices.release` or `devices.ack`;
   - run: `devices.enable(resp.imports)` instead of the mic line at 821;
   - endRun and stop call `devices.reset()`, dispose calls `devices.dispose()`;
   - update the comment at 154-161.
3. wasbas.js:
   - NODE_NAMES gets `cam`, plus an inline `cam` SVG icon;
   - `toolButton('cam', t('wasbas.toolbar.cam'), t('wasbas.toolbar.cam_off'), 'cam')` after the mic button;
   - createRunner gets `camButton: nodes.cam, onCamError: () => onStdout('\n' + t('wasbas.run.cam_failed') +
     '\n')`;
   - keep the exact marker `micButton: nodes.mic, onMicError:`.
4. wasbas-player.js: button `cam` (hidden like mic), `camButton`, `onCamError`.
5. standalone.js: `camButton: byId('cam')`, `native: data.native === true`, `onCamError: () => warn('cam_failed')`.
6. module-loader.js: put `wasbas-devices.js` before `wasbas-run.js` in the wasbas app entry and in the
   `wasbas-player` entry.
7. Registration test:
   - script order list (309-326): `wasbas-devices.js` before `wasbas-run.js`;
   - add the marker `toolButton('cam', t('wasbas.toolbar.cam'), t('wasbas.toolbar.cam_off'), 'cam')`.
8. Locales: C9 without `group.devices`; add the cam and consent keys to the localize list.

**Tests.**
`go test ./ui -count=1 -run '(?i)(TestDesktopWasBasRegistration|TestWasBasTranslations|TestWasBasScriptKeysExist|TestWasBasAppRootContract|TestWasBasPanelModules)'`.
`node scripts/wasbas/test-devices-unit.mjs`. `npm run test:wasbas` (runner unit tests included).

**Commit.** `Wire WasBas microphone and camera through the runner, IDE, player and export page`.
**Depends.** T04, T10, T11 (contract only; the batch-4 partner T11 owns cam.js).

## S1-T14 — conformance cases (test-agent)

**Goal.** The §13 cases on every level and in Node.

**Files.**
- New: `testdata/conformance/media_pixels.bas` + `.out`, `media_polygon.bas` + `.out`, `media_samples.bas` +
  `.out` + `.wav`.

**Cases.**
1. `media_pixels`:
   - `CreateImage(3, 2)`; `ImagePixels` bounds and the -1 values;
   - `SetPixel` then read;
   - `SetImagePixels` with -5 and `&H1FF00FF`, then `GetPixel` gives -1 and `&HFF00FF`;
   - wrong bounds caught as 5 with Try/Catch printing `e.Number`;
   - `CamImage` gives 640×480 black, the handle is stable, `FreeImage` gives 5;
   - `CamSnapshot` pixel 0;
   - `DrawImage img, 0, 0, 30, 20` runs.
2. `media_polygon`:
   - `FillPolygon` and `Polygon` with 4 points and with 2 points;
   - an array with lb 1;
   - 4097 points gives 5 (caught).
3. `media_samples`:
   - write the `.wav` with a small Go or Node script under `work\S1-T14\`: 8 kHz mono s16, 20 frames;
   - `LoadSound("assets/media_samples.wav")`;
   - `SoundSamples` length 40 and the first 6 values printed with `Format`;
   - `NewSound`-made sound gives 5;
   - `MicRequest` False, `MicRecord(1)` 0, `MicSamples(4)` four zeros, `MicRecord(0)` gives 5.
4. Expected `.out` files come from the L0 run. Check them by hand against C5 and C6.

**Tests.** `go test ./internal/wasbas/conformance/... -count=1 -run '(?i)TestConformance/media_'`;
`npm run test:wasbas`.
**Commit.** `Add WasBas conformance cases for pixels, polygons and samples`.
**Depends.** T03, T05–T13.

## S1-T15 — exports (maker-agent)

**Goal.** Exported mic and cam programs (§7 stage-1 part).

**Files.**
- Edit: `ui/js/desktop/apps/wasbas/wasbas-export.js`, `internal/server/wasbas_export_browser_test.go`.

**Do.**
1. `runtime()` (117-183): family flags `wb_mic` → `mic.js` and `wb_cam` → `cam.js` through `script(name, …)` like
   the other on-demand families.
2. Inline `wasbas-devices.js` before the bridge (`wasbas-run.js`).
3. `application()`: a `cam` button next to `mic`, hidden.
4. Labels:
   - RUN_LABELS gets `cam_failed`;
   - TOOL_LABELS gets `cam`, `cam_off`, `cam_on`, `cam_pending`;
   - a new `CONSENT_LABELS = ['mic','cam','allow','deny']` under `wasbas.consent.`.
5. POLICY is unchanged.
6. Test: one subtest `devices` in `TestWasBasExportBrowser`, built like the existing threads export case.
   - HTML export of `Print CamRequest(): Print MicOn()`.
   - The consent bar appears; click Deny; stdout `False` and `False`.
   - The page holds a `#cam` button.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasExportBrowser'`.
**Commit.** `Export WasBas programs that use the microphone or the camera`.
**Depends.** T13.

## S1-T16 — reference, F1, handbook entries, docs (docs-agent)

**Goal.** Names documented (G12), F1 topic, documentation rows.

**Files.**
- `internal/wasbas/reference/topics_lang.go`, `reference/reference_test.go` (TestTopics list: `"devices"` after
  `"threads"`).
- `documentation/wasbas-manual/en/ref/c.md` (Cam*), `m.md` (Mic*, MicSamples), `d.md` (DrawImage overload),
  `i.md` (ImagePixels), `s.md` (SetImagePixels, SoundSamples), `p.md` (Polygon), `f.md` (FillPolygon); German
  counterparts if `documentation/wasbas-manual/de/ref/` exists.
- The generated `ui/wasbas-manual/` output (index.json, pages, PDF).
- `documentation/wasbas.md`: a new § "Microphone and camera (wb_mic, wb_cam)" after § Threads (612-629), with the
  rows table from C1, C7 and limits.
- `internal/wasbas/AGENTS.md`: the rows 315–335 line next to the threads line at 50; prelude `media.bas`.

**Do.**
1. Entries follow `ref/m.md:925-955`: `## Name {#ref-name}`, kind, `{{signatures Name}}`, text, a small example.
2. Device examples run headless and show the False path.
3. F1 topic `devices`:
   - EN and DE body ≤ 1200 chars;
   - a runnable example (`If MicRequest() Then … Else Print "no microphone"`);
   - mentions consent, clips, the live image, pixels and polygons.
4. Rebuild with `npm run build:wasbas-manual` once (it also rewrites the PDF; one commit).

**Tests.**
`go test ./internal/wasbas/reference/... ./internal/wasbas/manual/... -count=1 -run '(?i)(TestTopics|TestDocumentShape|TestCoverage|TestFresh)'`
`npm run test:wasbas-manual`

**Commit.** `Document WasBas microphone, camera, pixel and polygon functions`.
**Depends.** T05, T06.

## S1-T17 — Chrome smoke with fake devices (test-agent)

**Goal.** The §13 browser item.

**Files.** New: `internal/server/wasbas_devices_browser_test.go`.

**Do.** `TestWasBasDevicesBrowser`, gated by `AURAGO_RUN_BROWSER_SMOKE=1`, uses
`wbnbPageWith(t, s, func(l *launcher.Launcher) { l.Set("use-fake-device-for-media-stream");
l.Set("use-fake-ui-for-media-stream") })`.

Program:
- `CamRequest(320, 240)`, then wait with Flip until `CamFrame() > 0` (at most 300 frames);
- `DrawImage CamImage(), 0, 0, 640, 480`;
- `ImagePixels` dims, and the count of non-black pixels > 0;
- `MicRequest`, then `MicRecord(0.5)` <> 0 and `SoundDuration` in 0.4..0.6.

Subtests:
- **allow:** click `.wb-consent [data-act=allow]` twice (camera, then microphone). Expect stdout
  `True / 240 320 / True / True / True`.
- **deny:** a fresh run that clicks Deny. Expect `False`, and a second `CamRequest` returns False with no bar.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasDevicesBrowser'`.
**Commit.** `Add a WasBas Chrome smoke for microphone and camera consent`.
**Depends.** T13 (T09–T11 in place).

## S1-T18 — demo 49 `mirrors` "Hall of Mirrors" (maker-agent)

**Goal.** A showcase demo that is smooth with a camera and beautiful without one.

**Files.**
- New: `internal/wasbas/examples/mirrors/{main.bas, fx.bas, meta.json, expect.json, expect.out, expect.log}`.
- Edit:
  - `examples/examples_test.go` (galleryIDs + `"mirrors"`, wantDemos 49);
  - `examples/gallery.zip` (go generate);
  - `ui/js/desktop/apps/wasbas/wasbas-examples.js` (new group `devices: ['mirrors']`, label key
    `wasbas.group.devices`);
  - the 16 `ui/lang/wasbas/*.json` (`group.devices`);
  - `internal/server/wasbas_app_browser_test.go:337` (48 → 49);
  - `internal/wasbas/AGENTS.md` (lines 11 and 18: 48 → 49);
  - `documentation/wasbas.md` (gallery entry at ~600-604).

**Design.** Each .bas file is ≤ 300 lines, uses its own LCG (no Rnd) and opens a 640×480 screen.
1. Source:
   - on `C` (and at start in the IDE when wb_cam is available) `CamRequest(320, 240)`;
   - the work image is the 320×240 live frame;
   - fallback (no camera; this is what the tests run): an animated procedural "mirror ball" subject — a shaded
     sphere with a moving specular highlight over a plasma backdrop and a walking silhouette — written into a
     320×240 image with `SetImagePixels` each frame.
2. Pipeline per frame:
   - `src = ImagePixels(work)`;
   - the effect writes `dst`;
   - `SetImagePixels(out, dst)`;
   - `DrawImage out, 40, 40, 560, 420` (scaled overload).
3. Six effects:
   1. Kaleidoscope (8-fold mirror around the centre).
   2. Thermal (luma through a 256-entry iron palette).
   3. Funhouse (sine ripple displacement that breathes over time).
   4. Slit-scan time echo (rows taken from a ring of the last 24 frames).
   5. Neon edges (gradient magnitude tinted cyan or magenta on black).
   6. Hex mosaic (about 600 `FillPolygon` hexagons coloured from `src`).
4. Frame and HUD:
   - an ornate gold mirror frame of `FillPolygon` bevels and a `Polygon` filigree outline;
   - a vignette;
   - a HUD guide: `C camera · 1-6 effect · Space auto-cycle · F freeze · P photo`;
   - the effect name; `ms/frame` from Timer; a camera state chip.
5. Photo strip: `P` copies `dst` into a new 80×60 image via `CreateImage` + `SetImagePixels` (keep the last 4).
   The strip is drawn along the bottom with `DrawImage` scaled.
6. Auto-cycle starts on. An effect switch makes a 6-frame crossfade with `SetAlpha`.
7. Budget: if an effect exceeds 33 ms at 320×240 in Chrome (T19 measures it), that effect samples at 160×120 and
   the scaled DrawImage hides it.

**meta.json.**
- `{"id":"mirrors","order":49,"tags":["devices","graphics"],…}`, in the format of `raycores/meta.json`.
- title en "Hall of Mirrors" / de "Spiegelkabinett".
- description en and de: one sentence each naming camera and fallback.

**expect.json.** About 14 frames.
- key_events at frames 2, 4, 6, 8 and 10 for `2`..`6`, and at frame 12 for `p`.
- `max_steps` = 1.5 × the logged L1 steps, rounded up to a million, ≤ 120,000,000.

**Tests.** `go generate ./internal/wasbas/examples`; `go test ./internal/wasbas/examples/... -count=1`;
`npm run test:wasbas`; `go test ./ui -count=1 -run '(?i)TestWasBasTranslations'`.
**Commit.** `Add the WasBas gallery demo Hall of Mirrors`.
**Depends.** T14, T16.

## S1-T19 — Hall of Mirrors screenshots and measurement (test-agent)

**Goal.** Screenshot review material and the 320×240 measurement (§15).

**Files.** New: `internal/server/wasbas_mirrors_browser_test.go`. It is gated by `AURAGO_RUN_BROWSER_SMOKE=1` and
`WASBAS_SHOTS_DIR`, and modelled on the threads screenshot test under `C:\disposable\wasbas\threads\work\shots\`.

**Do.**
1. Fallback shots in plain headless Chrome: open the IDE, load the mirrors demo, run it, press `1`..`6`, wait 1 s
   per effect. Take `mirrors-fallback-<n>.png` at 1280×800, plus one shot of the photo strip after `p` ×3.
2. Camera shots in a second browser with the fake-device flags: press `C`, click Allow, then take shots for
   effects 1, 3, 4 and 6 (`mirrors-camera-<n>.png`).
3. Measurement: per effect, read the HUD `ms/frame` from stdout. The demo prints one line per effect switch when
   `KeyHit` of `m` is set; the test presses `m`. Run it at 320×240, and once at 640×480 by an env override in the
   test program copy. Write a table to `WASBAS_SHOTS_DIR/measure.txt`.
4. Put the table and the shot paths in the report.
5. Main session: review the screenshots (showcase standard). Send any fixes back to T18's agent.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasMirrorsShots'`.
**Commit.** `Add WasBas Hall of Mirrors screenshot and timing harness`.
**Depends.** T18.

## S1-T20 — combined review (reader-agent, read-only)

**Goal.** One review of all stage-1 commits against this plan.

**Check.**
1. **C1:** indexes, flags and sigs in `registry_media.go`, the `def` lines in gfx2d.js, audio.js, mic.js and
   cam.js, and the Go dispatch ranges.
2. **C2:** names, order and DocDE.
3. **C3/C4:** names and types.
4. **C5:** the layouts are identical in `R.blob` and `host/blob.go`, and LOG_COUNT parity holds.
5. **C6:** the formula is identical in JS and Go.
6. **C7:** field names on both sides; validation in `checkIncoming` and `checkRunnerMessage`.
7. **C8:** fields.
8. **C9:** keys in all 16 files.
9. **C10:** texts.
10. **C11:** files.
11. Every file listed in exactly one task per batch; no foreign edits.
12. TestIRGoldens unchanged; red spans closed.

**Output.** A findings list with file:line, severity and a fix suggestion. No edits.
**Depends.** T01–T19.

## S1-T21 — security review (security-agent, read-only)

**Scope.** `wasbas-devices.js`, the wasbas-run.js message paths, the runner.js message paths, mic.js, cam.js,
`standalone.js` and the export.

**Check.**
1. **Origin and source.** The runner accepts only from its parent window and origin. The parent accepts only
   `event.source === frame.contentWindow` and the current `runId`. Nothing is sent to `'*'` beyond what
   `post()` already does into the opaque sandbox.
2. **Consent.** Only trusted clicks start capture, from the toolbar or Allow. A hostile program cannot:
   - fake a click (the bar lives in the parent DOM);
   - loop requests after Deny or turn-off (G19);
   - stack bars;
   - obtain a stream, a device list, labels or the permission state;
   - learn whether a device exists beyond on, denied or unavailable.
3. **Validation.** For `wb:device-request`, kind and box ranges. For `wb:mic` and `wb:cam`, lengths, ImageBitmap
   type and size ≤ 2048. Check for memory blow-up (a frame flood is ack-gated; the mic chunk is 4800 max).
4. **Teardown.** Capture stops on run end, stop, dispose, hidden and pagehide. The camera indicator light goes
   off. A later run gets no samples.
5. **Leaks.** No samples, frames or levels in command logs, console or server requests. Exports add no
   `connect-src`. The sandbox flags are unchanged (`allow-scripts allow-pointer-lock`, `allow="autoplay;
   gamepad"`).
6. **Blob readers.** Malformed or huge blobs cannot cause out-of-range reads or giant allocations in Go or JS.
7. **Native shell.** The camera is unavailable there.

**Output.** Findings with severity and a concrete fix. No edits.
**Depends.** T01–T19.

## 4 Open points for the coordinator

1. **G19, turn-off counts as deny.** This is stricter than §2.1 (which names only declining). It is the plan's
   default. Confirm with the user, or drop it in T04.
2. **G6, PCM for every WAV.** About 7.7 MB at most per 120 s sound, instead of import-gated parsing. Accept it,
   or plan 2 adds a runner-side import list.
3. **Demo 49 fallback.** It is procedural only. Bundled photos arrive with the plan-3 gallery packaging change
   (png/jpg, 2 MiB), if the user wants a photographic fallback as well.

**Coordinator decisions (2026-12-18).** 1: accepted as planned (turning a device off counts as declining for the
run). 2: accepted (PCM for every WAV sound). 3: accepted (procedural fallback only in this plan).
