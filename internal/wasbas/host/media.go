package host

import "math"

// Media limits and defaults (P3 Part 0 section 7).
const (
	defaultScreenW = 640
	defaultScreenH = 360
	minScreenSide  = 16
	maxScreenSide  = 2048
	maxImageSide   = 2048
	maxLiveImages  = 1024
	frameDt        = 1.0 / 60
	maxAcc         = 0.25
	stepEpsilon    = 1e-9
)

// KeyEvent scripts one key press for headless runs (section 7.6).
type KeyEvent struct {
	Frame int    `json:"frame"`
	Key   string `json:"key"`
	Hold  int    `json:"hold"` // 0 means 1
}

// scriptEvent is a KeyEvent with its key resolved to a scancode and hold >= 1.
type scriptEvent struct {
	code, frame, hold int
}

// mediaImage is one image: its size, its frame size and its pixels row by row
// (-1 = transparent). A created image has no pixel slice until its first SetPixel.
type mediaImage struct {
	w, h   int
	fw, fh int
	pix    []int32
}

// Media is the headless graphics, input and sound state of one run (section 7).
type Media struct {
	clock     *int64
	startMs   int64
	maxFrames int
	frames    int
	dt        float64
	acc       float64

	width, height int32
	open          bool
	effectStamps  int
	lineWidth     float64
	alpha         float64
	blend         int32
	textSize      int32
	camOn         bool
	cam           [4]float64
	fps           int32

	images     map[int32]*mediaImage
	lastImage  int32
	sounds     map[int32]bool
	soundPaths map[int32]string
	pcmSounds  map[int32][]float32 // 16 kHz samples of a synthesized sound (AddPCMSound)
	liveImg    int32
	lastSound  int32
	allocBytes int64

	down   [256]int32
	hit    [256]int32
	script []scriptEvent

	assets  AssetLoader
	missing []string
	seen    map[string]bool

	log cmdLog
	qb  qbState
	g3d *G3d
}

// NewMedia returns the start state of section 7: a 640x360 screen that is not
// open yet, no images or sounds, DeltaTime 1/60 and the key script applied at
// frame 0. maxFrames 0 means no frame limit. An event with an unknown key, a
// negative frame or a negative hold is ignored (service.Run rejects it before
// the run); hold 0 counts as 1. A nil assets loader makes every asset missing.
// The clock starts at 0; NewMachine points it at Machine.ClockMs.
func NewMedia(maxFrames int, events []KeyEvent, assets AssetLoader) *Media {
	md := &Media{clock: new(int64), maxFrames: max(maxFrames, 0), dt: frameDt, width: defaultScreenW, height: defaultScreenH, lineWidth: 1, alpha: 1, textSize: 16}
	md.images, md.sounds, md.seen = map[int32]*mediaImage{}, map[int32]bool{}, map[string]bool{}
	md.assets, md.missing = assets, []string{}
	for _, e := range events {
		code, ok := KeyCode(e.Key)
		if !ok || e.Frame < 0 || e.Hold < 0 {
			continue
		}
		md.script = append(md.script, scriptEvent{code: code, frame: e.Frame, hold: max(e.Hold, 1)})
	}
	md.applyScript()
	return md
}

// applyScript applies the key script for the current frame count, events in list
// order (section 7.6).
func (md *Media) applyScript() {
	for _, e := range md.script {
		if e.frame == md.frames {
			md.down[e.code]++
			md.hit[e.code]++
		}
		if e.frame+e.hold == md.frames {
			md.down[e.code]--
		}
	}
}

// Flip completes one frame advance (section 7.5): frame limit, count, clock,
// delta, accumulator, key script. It reports true when the frame limit stops the
// run; then nothing changes.
func (md *Media) Flip() bool {
	if md.maxFrames > 0 && md.frames == md.maxFrames {
		return true
	}
	md.frames++
	f := int64(md.frames)
	*md.clock += f*1000/60 - (f-1)*1000/60
	md.dt = frameDt
	md.acc = math.Min(md.acc+md.dt, maxAcc)
	md.applyScript()
	return false
}

// Frames returns the number of completed Flips.
func (md *Media) Frames() int { return md.frames }

// Screen opens the graphics screen, then resizes and clears it. Both sides must
// be 16..2048, else 5; the screen is open even then.
func (md *Media) Screen(w, h int32) int32 {
	md.open = true
	if w < minScreenSide || w > maxScreenSide || h < minScreenSide || h > maxScreenSide {
		return 5
	}
	md.width, md.height = w, h
	return 0
}

// ScreenWidth returns the screen width in pixels.
func (md *Media) ScreenWidth() int32 { return md.width }

// ScreenHeight returns the screen height in pixels.
func (md *Media) ScreenHeight() int32 { return md.height }

// Clear clears the graphics screen with rgb (Cls colour). Headless it only opens the screen.
func (md *Media) Clear(rgb int32) { md.open = true }

// PSet fills the pixel floor(x), floor(y). Headless it only opens the screen.
func (md *Media) PSet(x, y float64, rgb int32) { md.open = true }

// Line draws a line in the current line width. Headless it only opens the screen.
func (md *Media) Line(x1, y1, x2, y2 float64, rgb int32) { md.open = true }

// Rect draws the box x, y, w, h; filled 0 strokes it. Headless it only opens the screen.
func (md *Media) Rect(x, y, w, h float64, rgb, filled int32) { md.open = true }

// Circle draws a circle of radius r around x, y. Headless it only opens the screen.
func (md *Media) Circle(x, y, r float64, rgb, filled int32) { md.open = true }

// Ellipse draws an ellipse with radii rx and ry around x, y. Headless it only opens the screen.
func (md *Media) Ellipse(x, y, rx, ry float64, rgb, filled int32) { md.open = true }

// Triangle draws the triangle of three points. Headless it only opens the screen.
func (md *Media) Triangle(x1, y1, x2, y2, x3, y3 float64, rgb, filled int32) { md.open = true }

// DrawText draws text with its top left at x, y. Headless it only opens the screen.
func (md *Media) DrawText(x, y float64, text string, rgb int32) { md.open = true }

// LineWidth sets the line width, clamped to 0.1..64; NaN gives 1.
func (md *Media) LineWidth(w float64) { md.lineWidth = clampOr(w, 0.1, 64, 1) }

// SetAlpha sets the opacity of later drawing, clamped to 0..1; NaN gives 1.
func (md *Media) SetAlpha(a float64) { md.alpha = clampOr(a, 0, 1, 1) }

// SetBlend takes 0 (normal), 1 (add) or 2 (multiply), else 5.
func (md *Media) SetBlend(mode int32) int32 {
	if mode < 0 || mode > 2 {
		return 5
	}
	md.blend = mode
	return 0
}

// TextSize takes 6..128 pixels, else 5.
func (md *Media) TextSize(px int32) int32 {
	if px < 6 || px > 128 {
		return 5
	}
	md.textSize = px
	return 0
}

// Camera turns the camera on; zoom must be finite and > 0, else 5.
func (md *Media) Camera(x, y, zoom, angle float64) int32 {
	if !finite(zoom) || zoom <= 0 {
		return 5
	}
	md.camOn, md.cam = true, [4]float64{x, y, zoom, angle}
	return 0
}

// CameraOff restores the identity camera.
func (md *Media) CameraOff() { md.camOn = false }

// CreateImage creates a transparent w x h image: both 1..2048, else 5; with 1024
// live images, 7. The size is checked first (section 7.2).
func (md *Media) CreateImage(w, h int32) (int32, int32) {
	if w < 1 || w > maxImageSide || h < 1 || h > maxImageSide {
		return 0, 5
	}
	return md.addImage(&mediaImage{w: int(w), h: int(h), fw: int(w), fh: int(h)})
}

// LoadImage loads an asset image (section 7.2): an invalid path gives 52; a
// missing, undecodable or too large file 53 (a missing one joins AssetsMissing);
// the live-image limit, 7, is checked last.
func (md *Media) LoadImage(path string) (int32, int32) {
	if !ValidAssetPath(path) {
		return 0, 52
	}
	data, ok := md.asset(path)
	if !ok {
		return 0, 53
	}
	img, ok := decodeImage(data)
	if !ok {
		return 0, 53
	}
	id, rc := md.addImage(img)
	if rc == 0 {
		md.allocBytes += 4 * int64(len(img.pix))
	}
	return id, rc
}

// addImage issues the next image handle unless 1024 images are live (7). A
// handle number is consumed only here, on success.
func (md *Media) addImage(img *mediaImage) (int32, int32) {
	if len(md.images) >= maxLiveImages {
		return 0, 7
	}
	md.lastImage++
	md.images[md.lastImage] = img
	return md.lastImage, 0
}

// liveImage returns a live image, or nil for 0, a handle never issued or a freed one.
func (md *Media) liveImage(id int32) *mediaImage { return md.images[id] }

// FreeImage invalidates an image handle; an invalid one gives 5.
func (md *Media) FreeImage(id int32) int32 {
	if md.liveImage(id) == nil {
		return 5
	}
	if id == md.liveImg {
		return 5
	}
	delete(md.images, id)
	return 0
}

// ImageWidth returns the width of an image; an invalid handle gives 5.
func (md *Media) ImageWidth(id int32) (int32, int32) {
	img := md.liveImage(id)
	if img == nil {
		return 0, 5
	}
	return int32(img.w), 0
}

// ImageHeight returns the height of an image; an invalid handle gives 5.
func (md *Media) ImageHeight(id int32) (int32, int32) {
	img := md.liveImage(id)
	if img == nil {
		return 0, 5
	}
	return int32(img.h), 0
}

// FrameSize reads the active sheet layout, ignoring incomplete edge cells.
func (md *Media) FrameSize(id int32) (width, height, count, rc int32) {
	img := md.liveImage(id)
	if img == nil {
		return 0, 0, 0, 5
	}
	return int32(img.fw), int32(img.fh), int32((img.w / img.fw) * (img.h / img.fh)), 0
}

// SetFrames splits an image into fw x fh frames: 1 <= fw <= width and
// 1 <= fh <= height, else 5.
func (md *Media) SetFrames(id, fw, fh int32) int32 {
	img := md.liveImage(id)
	if img == nil || fw < 1 || int(fw) > img.w || fh < 1 || int(fh) > img.h {
		return 5
	}
	img.fw, img.fh = int(fw), int(fh)
	return 0
}

// DrawImage draws a whole image with its top left at x, y. It opens the screen,
// even when the handle is invalid (5).
func (md *Media) DrawImage(id int32, x, y float64) int32 {
	md.open = true
	if md.liveImage(id) == nil {
		return 5
	}
	return 0
}

// DrawSprite draws one frame centred on x, y, rotated and scaled. It opens the
// screen, even when the handle or the frame (outside 0..count-1) is invalid (5).
func (md *Media) DrawSprite(id int32, x, y, angle, scale float64, frame int32) int32 {
	md.open = true
	img := md.liveImage(id)
	if img == nil || frame < 0 || int(frame) >= (img.w/img.fw)*(img.h/img.fh) {
		return 5
	}
	return 0
}

// EffectStamp mirrors the per-view batch limit. Headless runs record
// the geometry, but never allocate browser resources.
func (md *Media) EffectStamp(plane int32) int32 {
	if plane == 0 {
		md.open = true
	} else {
		if md.effectStamps >= 8192 {
			return 7
		}
		md.effectStamps++
	}
	return 0
}

func (md *Media) ClearEffects() { md.effectStamps = 0 }

// DrawParticle draws one particle (particles Part 0 contract D): image 0 is the soft dot, -1 the streak and any
// other value a live image. It opens the screen, even when the blend (0-2), the image or the frame (0 for the
// built-in images, else 0..count-1) is invalid (5).
func (md *Media) DrawParticle(image int32, x, y, angle, size float64, frame, rgb int32, alpha float64, blend int32) int32 {
	md.open = true
	if blend < 0 || blend > 2 {
		return 5
	}
	if image == 0 || image == -1 {
		if frame != 0 {
			return 5
		}
		return 0
	}
	img := md.liveImage(image)
	if img == nil || frame < 0 || int(frame) >= (img.w/img.fw)*(img.h/img.fh) {
		return 5
	}
	return 0
}

// SetPixel sets one pixel of an image: a negative rgb makes it transparent, any
// other is opaque rgb And &HFFFFFF. Out-of-range x or y is ignored; an invalid
// handle gives 5.
func (md *Media) SetPixel(id, x, y, rgb int32) int32 {
	img := md.liveImage(id)
	if img == nil {
		return 5
	}
	if x < 0 || int(x) >= img.w || y < 0 || int(y) >= img.h {
		return 0
	}
	if img.pix == nil {
		img.pix = make([]int32, img.w*img.h)
		for i := range img.pix {
			img.pix[i] = -1
		}
		md.allocBytes += 4 * int64(len(img.pix))
	}
	p := int32(-1)
	if rgb >= 0 {
		p = rgb & 0xFFFFFF
	}
	img.pix[int(y)*img.w+int(x)] = p
	return 0
}

// GetPixel returns -1 for a transparent pixel or an out-of-range x or y, else its
// RGB colour; an invalid handle gives 5.
func (md *Media) GetPixel(id, x, y int32) (int32, int32) {
	img := md.liveImage(id)
	if img == nil {
		return 0, 5
	}
	if x < 0 || int(x) >= img.w || y < 0 || int(y) >= img.h || img.pix == nil {
		return -1, 0
	}
	return img.pix[int(y)*img.w+int(x)], 0
}

// SetFPS takes 0..1000 frames per second (0 = the display rate), else 5.
// Headless it changes nothing else.
func (md *Media) SetFPS(n int32) int32 {
	if n < 0 || n > 1000 {
		return 5
	}
	md.fps = n
	return 0
}

// DeltaTime returns the dt of the last completed Flip, 1/60 before the first.
func (md *Media) DeltaTime() float64 { return md.dt }

// FixedStep returns -1 (True) and uses up step seconds of the accumulator when
// acc + 1e-9 >= step, else 0. step must be finite and > 0, else 5.
func (md *Media) FixedStep(step float64) (int32, int32) {
	if !finite(step) || step <= 0 {
		return 0, 5
	}
	if md.acc+stepEpsilon >= step {
		md.acc -= step
		return -1, 0
	}
	return 0, 0
}

// Millisecs returns the clock minus the start time, wrapped to Int32.
func (md *Media) Millisecs() int32 { return int32(*md.clock - md.startMs) }

// KeyDown returns -1 (True) while the key's down counter is > 0; codes outside
// the key table give 0.
func (md *Media) KeyDown(code int32) int32 {
	if i, ok := keyIndex(code); ok && md.down[i] > 0 {
		return -1
	}
	return 0
}

// KeyHit returns -1 (True) and resets the key's hit counter when it is > 0 (P3-15).
func (md *Media) KeyHit(code int32) int32 {
	if i, ok := keyIndex(code); ok && md.hit[i] > 0 {
		md.hit[i] = 0
		return -1
	}
	return 0
}

// MouseX returns the pointer x; headless runs have no pointer (0).
func (md *Media) MouseX() int32 { return 0 }

// MouseY returns the pointer y; headless runs have no pointer (0).
func (md *Media) MouseY() int32 { return 0 }

// MouseZ returns the sum of wheel steps; headless 0.
func (md *Media) MouseZ() int32 { return 0 }

// MouseDown reports a held mouse button; headless False (0).
func (md *Media) MouseDown(button int32) int32 { return 0 }

// MouseHit reports a mouse button press; headless False (0).
func (md *Media) MouseHit(button int32) int32 { return 0 }

// JoyCount returns the number of connected gamepads; headless 0.
func (md *Media) JoyCount() int32 { return 0 }

// JoyDown reports a held gamepad button; headless False (0).
func (md *Media) JoyDown(button, pad int32) int32 { return 0 }

// JoyAxis returns a gamepad axis; headless 0.
func (md *Media) JoyAxis(axis, pad int32) float64 { return 0 }

// TouchCount returns the number of touches; headless 0.
func (md *Media) TouchCount() int32 { return 0 }

// TouchX returns the x of touch i; headless 0.
func (md *Media) TouchX(i int32) int32 { return 0 }

// TouchY returns the y of touch i; headless 0.
func (md *Media) TouchY(i int32) int32 { return 0 }

// LoadSound checks an asset sound (section 7.3): an invalid path gives 52, a
// missing file 53 (it joins AssetsMissing). Headless runs only check that it exists.
func (md *Media) LoadSound(path string) (int32, int32) {
	if !ValidAssetPath(path) {
		return 0, 52
	}
	if _, ok := md.asset(path); !ok {
		return 0, 53
	}
	id := md.NewSound()
	if md.soundPaths == nil {
		md.soundPaths = map[int32]string{}
	}
	md.soundPaths[id] = path
	return id, 0
}

// NewSound reserves a silent handle for a file or a generated effect.
func (md *Media) NewSound() int32 {
	md.lastSound++
	md.sounds[md.lastSound] = true
	return md.lastSound
}

// PlaySound plays a sound; an invalid handle gives 5. Volume, pan and pitch are
// clamped, never errors, so headless runs only check the handle.
func (md *Media) PlaySound(id int32, volume, pan, pitch float64) int32 { return md.soundRC(id) }

// StopSound stops every voice of a sound; an invalid handle gives 5.
func (md *Media) StopSound(id int32) int32 { return md.soundRC(id) }

// FreeSound stops a sound and invalidates its handle; an invalid one gives 5.
func (md *Media) FreeSound(id int32) int32 {
	if !md.sounds[id] {
		return 5
	}
	delete(md.sounds, id)
	delete(md.soundPaths, id)
	delete(md.pcmSounds, id)
	return 0
}

// Tone queues a tone: freq 0 or 20..20000, ms 1..10000, wave 0..3, else 5.
func (md *Media) Tone(freq float64, ms, wave int32) int32 {
	if !(freq == 0 || (freq >= 20 && freq <= 20000)) || ms < 1 || ms > 10000 || wave < 0 || wave > 3 {
		return 5
	}
	return 0
}

// Beep queues Sound 800, 250; headless runs keep no tone queue.
func (md *Media) Beep() {}

// soundRC returns 0 for a live sound handle, else 5.
func (md *Media) soundRC(id int32) int32 {
	if !md.sounds[id] {
		return 5
	}
	return 0
}

// Log returns a copy of the command log (section 7.8).
func (md *Media) Log() CommandLog { return md.log.snapshot() }

// AssetsMissing returns the missing asset paths in first-seen order, never nil.
func (md *Media) AssetsMissing() []string { return append([]string{}, md.missing...) }

// Record logs one call of a wb_gfx, wb_in or wb_snd import with its BASIC-visible
// arguments (int64, float64 or string; section 7.8).
func (md *Media) Record(name string, args []any) { md.log.record(name, args) }

// G3d returns the run's 3D model (P6 Part 0 §6, contract B.9) and creates it on the first call.
func (md *Media) G3d() *G3d {
	if md.g3d == nil {
		md.g3d = &G3d{md: md, ents: map[int32]*g3dEntity{}, textures: map[int32]bool{}, memo: map[string]int32{}, bodies: map[int32]*g3dBody{}}
	}
	return md.g3d
}

// AllocatedBytes returns the pixel memory the images have taken so far. Like the
// interpreter's heap count, it never shrinks.
func (md *Media) AllocatedBytes() int64 { return md.allocBytes }

// noteMissing adds path to AssetsMissing once.
func (md *Media) noteMissing(path string) {
	if !md.seen[path] {
		md.seen[path] = true
		md.missing = append(md.missing, path)
	}
}

// clampOr clamps v to lo..hi; NaN gives def.
func clampOr(v, lo, hi, def float64) float64 {
	if math.IsNaN(v) {
		return def
	}
	return math.Max(lo, math.Min(v, hi))
}

// finite reports a value that is neither NaN nor infinite.
func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }
