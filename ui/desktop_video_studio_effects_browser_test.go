package ui

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"

	"aurago/internal/videostudio"
)

// effectsPagePrelude finds the editor of the effects browser test ('kf', the keyframe fixture's window id) and adds a
// one-pixel capture of the settled preview at (canvas/8, canvas/8): inside clip c1, a quarter into its picture.
const effectsPagePrelude = `const s=window.VideoStudioApp.instances.get('kf'),P=window.VideoStudioParts,T=window.VideoStudioTimeline;
const capture=async()=>{s.preview.pause();s.preview.seek(s.frame);if(!await s.preview.settle(15000))throw new Error('the preview did not settle');const canvas=document.querySelector('[data-preview]');const shot=window.VideoStudioApp.capturePreview('kf',{x:Math.floor(canvas.width/8),y:Math.floor(canvas.height/8),width:1,height:1});return shot?Array.from(shot.data):[];};
`

// videoStudioBuiltinLUTRoute serves /api/desktop/video-studio/luts/builtin/<id>.cube from videostudio.BuiltinLookCube, like
// the server's route (index §4.20), so the fixture's preview can load the built-in looks.
func videoStudioBuiltinLUTRoute(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api/desktop/video-studio/luts/builtin/"), ".cube")
	cube, ok := videostudio.BuiltinLookCube(name)
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = w.Write(cube)
}

// effectsCapture is the preview's RGBA pixel at (canvas/8, canvas/8) once the preview has settled.
func effectsCapture(t *testing.T, page *rod.Page) [4]int {
	t.Helper()
	values := page.MustEval(`async () => {` + effectsPagePrelude + `return await capture(); }`).Arr()
	var out [4]int
	if len(values) != 4 {
		t.Fatalf("the capture returned %d values", len(values))
	}
	for i, value := range values {
		out[i] = value.Int()
	}
	return out
}

// effectsDiff is the summed absolute RGB difference of two captures.
func effectsDiff(a, b [4]int) int {
	sum := 0
	for i := 0; i < 3; i++ {
		sum += int(math.Abs(float64(a[i] - b[i])))
	}
	return sum
}

// effectsEntry is one effect entry of clip c1 as the app holds it.
type effectsEntry struct {
	ID        string                           `json:"id"`
	On        bool                             `json:"on"`
	Params    map[string]any                   `json:"params"`
	Keyframes map[string][]videoStudioKeyframe `json:"keyframes"`
}

// effectsClip is clip c1 of the open fixture.
func effectsClip(t *testing.T, page *rod.Page) map[string]any {
	t.Helper()
	raw := page.MustEval(`() => { const found = window.VideoStudioTimeline.clipFor(window.VideoStudioApp.instances.get('kf').project, 'c1'); return JSON.stringify(found ? found.clip : null); }`).Str()
	var clip map[string]any
	if err := json.Unmarshal([]byte(raw), &clip); err != nil || clip == nil {
		t.Fatalf("clip c1: %v (%s)", err, raw)
	}
	return clip
}

// effectsStack is c1's effect stack.
func effectsStack(t *testing.T, page *rod.Page) []effectsEntry {
	t.Helper()
	raw, _ := json.Marshal(effectsClip(t, page)["effects"])
	var stack []effectsEntry
	if err := json.Unmarshal(raw, &stack); err != nil {
		t.Fatalf("effects of c1: %v (%s)", err, raw)
	}
	return stack
}

// effectsIDs lists the stack's effect ids, comma-separated.
func effectsIDs(stack []effectsEntry) string {
	ids := make([]string, len(stack))
	for i, entry := range stack {
		ids[i] = entry.ID
	}
	return strings.Join(ids, ",")
}

// effectsFocused reports whether the focused element is the one selector names.
func effectsFocused(page *rod.Page, selector string) bool {
	return page.MustEval(`sel => document.activeElement === document.querySelector(sel)`, selector).Bool()
}

// videoStudioInspectorTab shows one tab of the inspector for every kind of clip, also for clips selected later.
func videoStudioInspectorTab(t *testing.T, page *rod.Page, tab string) {
	t.Helper()
	page.MustEval(`tab => { const s = window.VideoStudioApp.instances.get('kf'); ['video', 'image', 'title'].forEach(kind => { s.view.itab[kind] = tab; }); window.VideoStudioParts.renderInspector(s); }`, tab)
}

// effectsOpen unfolds an entry of the stack: a stored effect starts folded.
func effectsOpen(t *testing.T, page *rod.Page, index int) {
	t.Helper()
	page.MustEval(`sel => { const head = document.querySelector(sel); if (head.getAttribute('aria-expanded') !== 'true') head.click(); }`, fmt.Sprintf(`[data-inspector] [data-fx-entry="%d"] [data-fx-head]`, index))
	waitForJSBool(t, page, fmt.Sprintf(`() => document.querySelector('[data-inspector] [data-fx-entry="%d"] [data-fx-head]').getAttribute('aria-expanded') === 'true'`, index))
}

// effectsAdd adds an effect to the selected clip through "+ Effect" and its menu, with real clicks.
func effectsAdd(t *testing.T, page *rod.Page, id string) {
	t.Helper()
	count := len(effectsStack(t, page))
	page.MustElement(`[data-inspector] [data-fx-action="add"]`).MustClick()
	page.MustElement(`.vs-context-menu [data-fx-add="` + id + `"]`).MustClick()
	waitForJSBool(t, page, fmt.Sprintf(`() => document.querySelectorAll('.vs-fx-stack [data-fx-entry]').length === %d`, count+1))
}

// TestDesktopVideoStudioEffectsBrowser drives the 2c effect stack in the real app under the SwiftShader launcher, so the
// GL painter draws the effects. Part 1 (Task 14) is effectsStackBrowserPart, part 2 (Task 15) colorWheelBrowserPart, part 3 (Task 16) videoStudioCropBrowserPart, part 4 (Task 17) videoStudioEffectsLibraryBrowserPart.
func TestDesktopVideoStudioEffectsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	shots := videoStudioKeyframesShotDir(t)
	if !t.Run("effect-stack-and-color-wheels", func(t *testing.T) {
		server := newVideoStudioKeyframesServerWith(t, videoStudioKeyframesProject(), map[string]http.HandlerFunc{"/api/desktop/video-studio/luts/builtin/": videoStudioBuiltinLUTRoute})
		page := openVideoStudioKeyframes(t, newWebGLSmokeBrowser(t), server)
		effectsStackBrowserPart(t, page, shots)
		if errs := page.MustEval(`() => JSON.stringify(window.kfErrors)`).Str(); errs != "[]" {
			t.Fatalf("script errors after the effect stack: %s", errs)
		}
		colorWheelBrowserPart(t, page, shots)
		if errs := page.MustEval(`() => JSON.stringify(window.kfErrors)`).Str(); errs != "[]" {
			t.Fatalf("script errors after the colour wheels: %s", errs)
		}
	}) {
		return
	}
	if !t.Run("crop", videoStudioCropBrowserPart) {
		return
	}
	t.Run("effects-library", videoStudioEffectsLibraryBrowserPart)
}

// Part 1 of TestDesktopVideoStudioEffectsBrowser (Task 14), with real clicks and keys:
//   - "+ Effect" adds Color and its header takes focus; exposure +1 EV brightens the GL capture; the switch turns it off.
//   - A vignette moves up and back with Alt+ArrowUp / Alt+ArrowDown on its header (focus follows it, the playhead stays),
//     then is removed.
//   - Flip horizontally mirrors the picture in the capture, a crop field sets crop.l, and a built-in look recolours it.
//   - The save carries crop, flip and the stack; the timeline stays valid.
func effectsStackBrowserPart(t *testing.T, page *rod.Page, shots string) {
	t.Helper()
	const app = `window.VideoStudioApp.instances.get('kf')`
	entry := func(index int, selector string) string {
		return fmt.Sprintf(`[data-inspector] [data-fx-entry="%d"] %s`, index, selector)
	}
	attr := func(selector, name string) string {
		t.Helper()
		return page.MustEval(`(sel, name) => { const el = document.querySelector(sel); return el ? String(el.getAttribute(name)) : 'missing'; }`, selector, name).Str()
	}
	page.MustEval(`() => { const s = ` + app + `; s.timelineOptions.onSelect('c1'); s.preview.pause(); s.preview.seek(0); }`)
	waitForJSBool(t, page, `() => !!document.querySelector('[data-inspector] [data-fx-section] [data-fx-action="add"]')`)
	if painter := page.MustEval(`() => ` + app + `.preview.painterKind()`).Str(); painter != "gl" {
		t.Fatalf("the SwiftShader launcher must draw with GL, got %q", painter)
	}
	history := func() int { t.Helper(); return page.MustEval(`() => ` + app + `.history.length`).Int() }
	base := effectsCapture(t, page)

	// Add Color through the menu; the new entry's header takes focus.
	effectsAdd(t, page, "color")
	if got := effectsIDs(effectsStack(t, page)); got != "color" {
		t.Fatalf("stack after adding Color: %q", got)
	}
	if !effectsFocused(page, entry(0, "[data-fx-head]")) {
		t.Error("the new entry's header did not take focus")
	}

	// Exposure +1 EV: one undo step, the output text and a brighter GL capture.
	steps := history()
	page.MustEval(`sel => { const input = document.querySelector(sel); input.value = '1'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); }`, entry(0, `input[data-fx-param="exposure"]`))
	if got := effectsStack(t, page)[0].Params["exposure"]; got != 1.0 {
		t.Fatalf("exposure = %v, want 1", got)
	}
	if got := history() - steps; got != 1 {
		t.Errorf("the slider gesture made %d undo steps, want 1", got)
	}
	if got := page.MustEval(`sel => document.querySelector(sel).parentElement.querySelector('output').textContent`, entry(0, `input[data-fx-param="exposure"]`)).Str(); got != "+1.00 EV" {
		t.Errorf("exposure output %q, want +1.00 EV", got)
	}
	bright := effectsCapture(t, page)
	if (bright[0]+bright[1]+bright[2])-(base[0]+base[1]+base[2]) < 120 {
		t.Fatalf("exposure +1 EV did not brighten the GL capture: %v -> %v", base, bright)
	}

	// The switch turns the entry off: the capture is the plain picture again.
	page.MustElement(entry(0, `[data-fx-action="on"]`)).MustClick()
	if effectsStack(t, page)[0].On {
		t.Fatal("the switch did not turn Color off")
	}
	if got := attr(entry(0, `[data-fx-action="on"]`), "aria-checked"); got != "false" {
		t.Errorf("switch aria-checked = %q", got)
	}
	if off := effectsCapture(t, page); effectsDiff(off, base) > 12 {
		t.Fatalf("Color switched off still changes the picture: %v vs %v", off, base)
	}

	// Alt+ArrowUp / Alt+ArrowDown on an entry header move it; focus follows; the playhead stays.
	effectsAdd(t, page, "vignette")
	page.MustElement(entry(1, "[data-fx-head]")).MustFocus()
	page.KeyActions().Press(input.AltLeft).Type(input.ArrowUp).MustDo()
	if got := effectsIDs(effectsStack(t, page)); got != "vignette,color" {
		t.Fatalf("Alt+ArrowUp on the vignette header: %q", got)
	}
	if !effectsFocused(page, entry(0, "[data-fx-head]")) {
		t.Error("focus did not follow the moved entry up")
	}
	page.KeyActions().Press(input.AltLeft).Type(input.ArrowDown).MustDo()
	if got := effectsIDs(effectsStack(t, page)); got != "color,vignette" {
		t.Fatalf("Alt+ArrowDown on the vignette header: %q", got)
	}
	if !effectsFocused(page, entry(1, "[data-fx-head]")) {
		t.Error("focus did not follow the moved entry down")
	}
	if f := page.MustEval(`() => ` + app + `.frame`).Int(); f != 0 {
		t.Errorf("Alt+arrows on an entry header moved the playhead to %d", f)
	}

	// Remove the vignette; focus moves to the entry before it.
	page.MustElement(entry(1, `[data-fx-action="remove"]`)).MustClick()
	if got := effectsIDs(effectsStack(t, page)); got != "color" {
		t.Fatalf("stack after removing the vignette: %q", got)
	}
	if !effectsFocused(page, entry(0, "[data-fx-head]")) {
		t.Error("focus did not move to the remaining entry")
	}

	// Flip horizontally: the capture shows the other side of the picture (red grows with x in the fixture PNG).
	before := effectsCapture(t, page)
	page.MustElement(`[data-inspector] [data-flip="h"]`).MustClick()
	if effectsClip(t, page)["flip_h"] != true {
		t.Fatal("the flip toggle did not set flip_h")
	}
	if got := attr(`[data-inspector] [data-flip="h"]`, "aria-pressed"); got != "true" {
		t.Errorf("flip aria-pressed = %q", got)
	}
	if flipped := effectsCapture(t, page); math.Abs(float64(flipped[0]-before[0])) < 30 {
		t.Fatalf("flip_h did not mirror the picture: %v -> %v", before, flipped)
	}

	// The crop field takes percent of the source picture.
	page.MustEval(`() => { const input = document.querySelector('[data-inspector] [data-crop="l"]'); input.value = '10'; input.dispatchEvent(new Event('change', { bubbles: true })); }`)
	crop, _ := effectsClip(t, page)["crop"].(map[string]any)
	if crop == nil || math.Abs(crop["l"].(float64)-0.1) > 1e-9 || crop["t"] != 0.0 || crop["r"] != 0.0 || crop["b"] != 0.0 {
		t.Fatalf("crop after the left field: %v", crop)
	}

	// A built-in look recolours the picture (the preview loads its .cube from the fixture's route).
	effectsAdd(t, page, "lut")
	plain := effectsCapture(t, page)
	page.MustEval(`sel => { const select = document.querySelector(sel); select.value = 'builtin:teal_orange'; select.dispatchEvent(new Event('change', { bubbles: true })); }`, entry(1, `select[data-fx-param="lut"]`))
	if got := effectsStack(t, page)[1].Params["lut"]; got != "builtin:teal_orange" {
		t.Fatalf("lut = %v", got)
	}
	if look := effectsCapture(t, page); effectsDiff(look, plain) < 12 {
		t.Fatalf("the teal and orange look did not recolour the GL capture: %v -> %v", plain, look)
	}

	// The save carries crop, flip and the stack with complete params; the timeline stays valid.
	saved := page.MustEval(`async () => { const s = ` + app + `; await window.VideoStudioParts.saveUntilClean(s); const body = window.kfSaves[window.kfSaves.length - 1]; return JSON.stringify(body.tracks.flatMap(track => track.clips).find(clip => clip.id === 'c1')); }`).Str()
	var savedClip struct {
		Crop    map[string]float64 `json:"crop"`
		FlipH   bool               `json:"flip_h"`
		Effects []effectsEntry     `json:"effects"`
	}
	if err := json.Unmarshal([]byte(saved), &savedClip); err != nil {
		t.Fatalf("saved c1: %v (%s)", err, saved)
	}
	if !savedClip.FlipH || math.Abs(savedClip.Crop["l"]-0.1) > 1e-9 || effectsIDs(savedClip.Effects) != "color,lut" || len(savedClip.Effects[0].Params) != 14 || savedClip.Effects[0].On {
		t.Fatalf("the save does not carry the picture fields: %s", saved)
	}
	if !page.MustEval(`() => window.VideoStudioTimeline.validTimeline(` + app + `.project)`).Bool() {
		t.Error("the effect edits left an invalid timeline")
	}
	page.MustEval(`() => document.querySelector('[data-inspector] [data-fx-section]').scrollIntoView({ block: 'start' })`)
	page.MustScreenshot(filepath.Join(shots, "effects-inspector-1280x900.png"))
}

// Part 2 of TestDesktopVideoStudioEffectsBrowser (Task 15): the colour wheels of a fresh Color entry on c1.
//   - A real pointer drag moves the gain wheel's point toward orange (30°, 80 % of the disc). gain_x and gain_y follow,
//     the screen-reader text says so, and the GL capture warms (red up against blue).
//   - On the focused lift wheel, ArrowRight three times and Shift+ArrowUp give (0.03, 0.1), one undo step each.
//   - Delete resets the wheel and leaves the clip in place; a double-click resets the gain wheel.
func colorWheelBrowserPart(t *testing.T, page *rod.Page, shots string) {
	t.Helper()
	const app = `window.VideoStudioApp.instances.get('kf')`
	wheel := func(name string) string { return `[data-inspector] [data-fx-entry="0"] [data-wheel="` + name + `"]` }
	page.MustEval(`() => {` + effectsPagePrelude + `
		if (!P.mutate(s, 'wheel fixture', project => { const clip = T.clipFor(project, 'c1').clip; clip.effects = [{id: 'color', on: true, params: window.VideoStudioEffects.defaults('color')}]; delete clip.crop; delete clip.flip_h; })) throw new Error('the wheel fixture was refused');
		P.setSelection(s, ['c1'], 'c1'); s.preview.pause(); s.preview.seek(0); }`)
	waitForJSBool(t, page, `() => !!document.querySelector('`+wheel("gain")+`')`)
	effectsOpen(t, page, 0)
	params := func() map[string]any {
		t.Helper()
		stack := effectsStack(t, page)
		if len(stack) != 1 || stack[0].ID != "color" {
			t.Fatalf("the wheel fixture's stack changed: %q", effectsIDs(stack))
		}
		return stack[0].Params
	}
	near := func(step string, got any, want, tolerance float64) {
		t.Helper()
		value, ok := got.(float64)
		if !ok || math.Abs(value-want) > tolerance {
			t.Fatalf("%s: %v, want %v ± %v", step, got, want, tolerance)
		}
	}
	valueText := func(name string) string {
		t.Helper()
		return page.MustEval(`sel => document.querySelector(sel).getAttribute('aria-valuetext')`, wheel(name)).Str()
	}
	history := func() int { t.Helper(); return page.MustEval(`() => ` + app + `.history.length`).Int() }
	before := effectsCapture(t, page)

	// Drag the gain wheel toward orange.
	page.MustElement(wheel("gain")).MustScrollIntoView()
	box := page.MustEval(`sel => { const r = document.querySelector(sel).getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2, r: Math.min(r.width, r.height) / 2 / 1.2}; }`, wheel("gain"))
	cx, cy, radius := box.Get("x").Num(), box.Get("y").Num(), box.Get("r").Num()
	tx, ty := cx+0.8*radius*math.Cos(math.Pi/6), cy-0.8*radius*math.Sin(math.Pi/6)
	page.Mouse.MustMoveTo(cx, cy).MustDown(proto.InputMouseButtonLeft).MustMoveTo((cx+tx)/2, (cy+ty)/2).MustMoveTo(tx, ty).MustUp(proto.InputMouseButtonLeft)
	got := params()
	near("gain_x after the drag", got["gain_x"], 0.8*math.Cos(math.Pi/6), 0.05)
	near("gain_y after the drag", got["gain_y"], 0.4, 0.05)
	if text := valueText("gain"); !regexp.MustCompile(`^Hue (2[6-9]|3[0-4])°, strength (7[5-9]|8[0-5]) %$`).MatchString(text) {
		t.Errorf("gain wheel aria-valuetext %q", text)
	}
	warm := effectsCapture(t, page)
	if (warm[0]-warm[2])-(before[0]-before[2]) < 12 {
		t.Fatalf("the gain wheel toward orange did not warm the GL capture: %v -> %v", before, warm)
	}

	// Keys on the lift wheel: one undo step each; focus stays on the wheel.
	steps := history()
	page.MustElement(wheel("lift")).MustFocus()
	for i := 0; i < 3; i++ {
		page.KeyActions().Type(input.ArrowRight).MustDo()
	}
	page.KeyActions().Press(input.ShiftLeft).Type(input.ArrowUp).MustDo()
	got = params()
	near("lift_x after three arrows", got["lift_x"], 0.03, 1e-9)
	near("lift_y after Shift+ArrowUp", got["lift_y"], 0.1, 1e-9)
	if n := history() - steps; n != 4 {
		t.Errorf("four wheel keys made %d undo steps", n)
	}
	if !effectsFocused(page, wheel("lift")) {
		t.Error("the lift wheel lost focus after its keys")
	}
	if text := valueText("lift"); text != "Hue 73°, strength 10 %" {
		t.Errorf("lift wheel aria-valuetext %q", text)
	}
	page.KeyActions().Type(input.Delete).MustDo()
	got = params()
	near("lift_x after Delete", got["lift_x"], 0, 1e-9)
	near("lift_y after Delete", got["lift_y"], 0, 1e-9)
	effectsClip(t, page) // fails when Delete removed the clip

	// A double-click resets the gain wheel.
	page.MustEval(`sel => document.querySelector(sel).dispatchEvent(new MouseEvent('dblclick', {bubbles: true}))`, wheel("gain"))
	got = params()
	near("gain_x after the double-click", got["gain_x"], 0, 1e-9)
	near("gain_y after the double-click", got["gain_y"], 0, 1e-9)
	if !page.MustEval(`() => window.VideoStudioTimeline.validTimeline(` + app + `.project)`).Bool() {
		t.Error("the wheel edits left an invalid timeline")
	}
	page.MustEval(`sel => document.querySelector(sel).scrollIntoView({ block: 'center' })`, wheel("gain"))
	page.MustScreenshot(filepath.Join(shots, "effects-color-wheels-1280x900.png"))
	page.MustEval(`sel => document.querySelector(sel).scrollIntoView({ block: 'center' })`, `[data-inspector] [data-fx-entry="0"] [data-fx-param="tint"]`)
	page.MustScreenshot(filepath.Join(shots, "effects-color-sliders-1280x900.png"))
}

// videoStudioCropBrowserPart is part 3 of TestDesktopVideoStudioEffectsBrowser (Task 16): the on-canvas crop handles in the
// real app, on the 2b keyframe fixture (c1 is a 512x288 picture at half size in the top left corner of overlay o1).
//   - Crop in the preview swaps the transform box for the crop overlay and focuses the crop.
//   - A drag of the left handle by a quarter of the source's width crops l = 0.25 in one undo step.
//   - Arrow keys move a focused edge by 0.01 (Shift 0.1), or the whole crop; Escape leaves and focuses the button.
//   - With crop.l animated, a nudge at another frame keys crop.l there and nothing else; Enter leaves.
func videoStudioCropBrowserPart(t *testing.T) {
	t.Helper()
	page := openVideoStudioKeyframes(t, newSmokeBrowser(t), newVideoStudioKeyframesServer(t, videoStudioKeyframesProject()))
	shots := videoStudioKeyframesShotDir(t)
	const app = `window.VideoStudioApp.instances.get('kf')`
	const button = `[data-inspector] [data-action="crop-mode"]`
	const cropping = `() => { const box = document.querySelector('[data-crop-box]'); return !!box && !box.hidden && document.querySelector('[data-transform]').hidden; }`
	crop := func() map[string]float64 {
		t.Helper()
		raw := page.MustEval(`() => JSON.stringify(window.VideoStudioTimeline.clipFor(` + app + `.project, 'c1').clip.crop || {})`).Str()
		out := map[string]float64{}
		if err := json.Unmarshal([]byte(raw), &out); err != nil {
			t.Fatalf("crop of c1: %v (%s)", err, raw)
		}
		return out
	}
	requireCrop := func(step string, got map[string]float64, l, top, r, b, tolerance float64) {
		t.Helper()
		if math.Abs(got["l"]-l) > tolerance || math.Abs(got["t"]-top) > tolerance || math.Abs(got["r"]-r) > tolerance || math.Abs(got["b"]-b) > tolerance {
			t.Fatalf("%s: crop %v, want l %.3f t %.3f r %.3f b %.3f", step, got, l, top, r, b)
		}
	}
	history := func() int { t.Helper(); return page.MustEval(`() => ` + app + `.history.length`).Int() }
	seek := func(f int) {
		t.Helper()
		page.MustEval(`f => { const s = `+app+`; s.preview.pause(); s.preview.seek(f); }`, f)
	}
	focused := func(selector string) bool {
		t.Helper()
		return page.MustEval(`sel => document.activeElement === document.querySelector(sel)`, selector).Bool()
	}
	press := func(key input.Key, shift bool) {
		t.Helper()
		if shift {
			page.KeyActions().Press(input.ShiftLeft).Type(key).MustDo()
			return
		}
		page.KeyActions().Type(key).MustDo()
	}

	page.MustEval(`() => { const s = ` + app + `; s.timelineOptions.onSelect('c1'); s.preview.pause(); s.preview.seek(30); }`)
	waitForJSBool(t, page, `() => !!document.querySelector('`+button+`')`)
	page.MustElement(button).MustClick()
	waitForJSBool(t, page, cropping)
	if !focused(`[data-crop-rect]`) {
		t.Error("the crop did not take keyboard focus")
	}
	if got := page.MustEval(`sel => document.querySelector(sel).getAttribute('aria-pressed')`, button).Str(); got != "true" {
		t.Errorf("crop-mode aria-pressed = %q", got)
	}

	// Drag the left handle a quarter of the whole source to the right: crop.l 0.25 in one undo step, c1 stays selected.
	at := page.MustEval(`() => { const h = document.querySelector('[data-crop-handle="w"]').getBoundingClientRect(), f = document.querySelector('[data-crop-source]').getBoundingClientRect(); return {x: h.left + h.width / 2, y: h.top + h.height / 2, w: f.width}; }`)
	x0, y0, width := at.Get("x").Num(), at.Get("y").Num(), at.Get("w").Num()
	if width < 100 {
		t.Fatalf("the source outline is %.1f px wide", width)
	}
	steps := history()
	page.Mouse.MustMoveTo(x0, y0).MustDown(proto.InputMouseButtonLeft).MustMoveTo(x0+width/8, y0).MustMoveTo(x0+width/4, y0).MustUp(proto.InputMouseButtonLeft)
	dragged := crop()
	requireCrop("left handle drag", dragged, 0.25, 0, 0, 0, 0.006)
	if got := history(); got != steps+1 {
		t.Fatalf("the drag left %d undo steps, want 1", got-steps)
	}
	if selected := page.MustEval(`() => ` + app + `.selectedClipId`).Str(); selected != "c1" {
		t.Fatalf("the drag changed the selection to %q", selected)
	}
	waitForJSBool(t, page, cropping)

	// Keyboard: the focused right edge moves by 0.01 and, with Shift, by 0.1; on the crop the arrows move the crop.
	l0 := dragged["l"]
	page.MustElement(`[data-crop-handle="e"]`).MustFocus()
	press(input.ArrowLeft, false)
	requireCrop("ArrowLeft on the right edge", crop(), l0, 0, 0.01, 0, 1e-9)
	press(input.ArrowLeft, true)
	requireCrop("Shift+ArrowLeft on the right edge", crop(), l0, 0, 0.11, 0, 1e-9)
	if !focused(`[data-crop-handle="e"]`) {
		t.Error("the handle lost focus after a nudge")
	}
	page.MustElement(`[data-crop-rect]`).MustFocus()
	press(input.ArrowRight, false)
	requireCrop("ArrowRight on the crop", crop(), l0+0.01, 0, 0.10, 0, 1e-9)
	page.MustScreenshot(filepath.Join(shots, "crop-handles-1280x900.png"))

	// Escape leaves the mode: the transform box is back and focus returns to the inspector button.
	press(input.Escape, false)
	waitForJSBool(t, page, `() => document.querySelector('[data-crop-box]').hidden && !document.querySelector('[data-transform]').hidden`)
	if !focused(button) {
		t.Error("Escape did not return focus to Crop in the preview")
	}

	// Animated crop: with crop.l keyed at frame 30, a nudge at frame 90 keys crop.l there (auto-key) and nothing else.
	if !page.MustEval(`() => window.VideoStudioParts.applyEdit(` + app + `, 'animate crop', project => window.VideoStudioKeyframeEdit.setAnimated(project, 'c1', 'crop.l', true, 30))`).Bool() {
		t.Fatal("setAnimated(crop.l) was refused")
	}
	l1 := crop()["l"]
	requireVideoStudioKeys(t, "crop.l stopwatch", videoStudioClipKeys(t, page, "c1", "crop.l"), videoStudioKeyframe{30, l1, "linear"})
	seek(90)
	page.MustElement(button).MustClick()
	waitForJSBool(t, page, cropping)
	page.MustElement(`[data-crop-handle="w"]`).MustFocus()
	press(input.ArrowRight, false)
	requireVideoStudioKeys(t, "auto-key at frame 90", videoStudioClipKeys(t, page, "c1", "crop.l"), videoStudioKeyframe{30, l1, "linear"}, videoStudioKeyframe{90, l1 + 0.01, "linear"})
	if keys := videoStudioClipKeys(t, page, "c1", "crop.r"); keys != nil {
		t.Errorf("the nudge keyed crop.r: %+v", keys)
	}

	// A drag of the left handle at frame 90, between the keys of an animated crop.r (frames 30 and 120: 0.27 at frame 90,
	// off the 0.001 step), keys crop.l only; crop.r keeps its two keys.
	if !page.MustEval(`() => window.VideoStudioParts.applyEdit(` + app + `, 'animate crop.r', project => window.VideoStudioKeyframeEdit.setAnimated(project, 'c1', 'crop.r', true, 30) === true && window.VideoStudioKeyframeEdit.setValues(project, 'c1', {'crop.r': 0.35}, 120) === true)`).Bool() {
		t.Fatal("animating crop.r was refused")
	}
	rKeys := videoStudioClipKeys(t, page, "c1", "crop.r")
	if len(rKeys) != 2 {
		t.Fatalf("crop.r keys %+v, want two", rKeys)
	}
	lKeys := videoStudioClipKeys(t, page, "c1", "crop.l")
	waitForJSBool(t, page, cropping)
	grip := page.MustEval(`() => { const h = document.querySelector('[data-crop-handle="w"]').getBoundingClientRect(), f = document.querySelector('[data-crop-source]').getBoundingClientRect(); return {x: h.left + h.width / 2, y: h.top + h.height / 2, w: f.width}; }`)
	gx, gy, gw := grip.Get("x").Num(), grip.Get("y").Num(), grip.Get("w").Num()
	page.Mouse.MustMoveTo(gx, gy).MustDown(proto.InputMouseButtonLeft).MustMoveTo(gx+gw/32, gy).MustMoveTo(gx+gw/16, gy).MustUp(proto.InputMouseButtonLeft)
	requireVideoStudioKeys(t, "a drag between the keys of crop.r", videoStudioClipKeys(t, page, "c1", "crop.r"), rKeys...)
	if got := videoStudioClipKeys(t, page, "c1", "crop.l"); len(got) != 2 || got[1].F != 90 || got[1].V <= lKeys[1].V+0.03 {
		t.Errorf("the drag did not move the key of crop.l at frame 90: keys %+v, before %+v", got, lKeys)
	}
	press(input.Enter, false)
	waitForJSBool(t, page, `() => document.querySelector('[data-crop-box]').hidden`)
	if errs := page.MustEval(`() => JSON.stringify(window.kfErrors)`).Str(); errs != "[]" {
		t.Fatalf("script errors in the crop part: %s", errs)
	}
}

// videoStudioEffectsLibraryBrowserPart is part 4 of TestDesktopVideoStudioEffectsBrowser (Task 17): the effects library
// tab and LUT media in the real app, on the 2b keyframe fixture behind a small media endpoint.
//   - A colour item dragged onto c1 adds a colour effect with complete params and selects c1.
//   - A double-clicked look and an Enter on another look add built-in LUTs to the selected clip.
//   - A .cube picked in the library's file input becomes a LUT card with the LUT filter chip.
//   - The uploaded LUT can be chosen in the LUT picker and dropped onto c1, which then counts as usage.
//   - An invalid .cube shows a notice with its line, and the LUT filter shows only LUTs.
func videoStudioEffectsLibraryBrowserPart(t *testing.T) {
	t.Helper()
	base := newVideoStudioKeyframesServerWith(t, videoStudioKeyframesProject(), map[string]http.HandlerFunc{"/api/desktop/video-studio/luts/builtin/": videoStudioBuiltinLUTRoute})
	target, err := url.Parse(base.URL)
	if err != nil {
		t.Fatal(err)
	}
	var mu sync.Mutex
	var uploaded []map[string]any
	mux := http.NewServeMux()
	// POST media: a .cube is parsed as the server does (videostudio.ParseCube); a valid one becomes a LUT asset.
	mux.HandleFunc("/api/desktop/video-studio/projects/p1/media", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		file, header, err := r.FormFile("file")
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]any{"code": "invalid_upload", "error": "invalid_upload"})
			return
		}
		defer file.Close()
		data, err := io.ReadAll(io.LimitReader(file, int64(videostudio.MaxLUTBytes)+1))
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		lut, err := videostudio.ParseCube(bytes.NewReader(data))
		if err != nil {
			line := 0
			var lutErr *videostudio.LUTError
			if errors.As(err, &lutErr) {
				line = lutErr.Line
			}
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]any{"code": "invalid_lut", "error": "invalid_lut", "message": err.Error(), "line": line})
			return
		}
		mu.Lock()
		asset := map[string]any{"id": fmt.Sprintf("lut%d", len(uploaded)+1), "name": header.Filename, "path": "media/" + header.Filename, "kind": "lut", "duration_frames": 0, "has_audio": false, "lut_size": lut.Size, "size_bytes": len(data)}
		uploaded = append(uploaded, asset)
		mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]any{"asset": asset})
	})
	mux.HandleFunc("/test/lut-assets", func(w http.ResponseWriter, _ *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(append([]map[string]any{}, uploaded...))
	})
	mux.Handle("/", httputil.NewSingleHostReverseProxy(target))
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	page := openVideoStudioKeyframes(t, newSmokeBrowser(t), server)
	shots := videoStudioKeyframesShotDir(t)
	const app = `window.VideoStudioApp.instances.get('kf')`
	// Project reads return the latest save plus the media uploaded so far, like the server's GET after an import.
	page.MustEval(`() => {
const inner = window.fetch;
window.fetch = async (url, options = {}) => {
  const path = String(url), method = String(options.method || 'GET').toUpperCase();
  if (path !== '/api/desktop/video-studio/projects/p1' || method !== 'GET') return inner(url, options);
  const extra = await (await inner('/test/lut-assets')).json();
  const project = JSON.parse(JSON.stringify(window.kfSaves.length ? window.kfSaves[window.kfSaves.length - 1] : window.kfProject));
  extra.forEach(asset => { if (!project.assets.some(item => item.id === asset.id)) project.assets.push(asset); });
  return new Response(JSON.stringify({id: 'p1', project, desktop_path: 'Documents/Video Studio/p1/project.json'}), {status: 200, headers: {'Content-Type': 'application/json', ETag: '"lut' + extra.length + '"'}});
};
}`)
	effects := func() []map[string]any {
		t.Helper()
		raw := page.MustEval(`() => JSON.stringify(window.VideoStudioTimeline.clipFor(` + app + `.project, 'c1').clip.effects || [])`).Str()
		var list []map[string]any
		if err := json.Unmarshal([]byte(raw), &list); err != nil {
			t.Fatalf("effects of c1: %v (%s)", err, raw)
		}
		return list
	}
	param := func(entry map[string]any, name string) any {
		params, _ := entry["params"].(map[string]any)
		return params[name]
	}
	type dropResult struct {
		Types    []string `json:"types"`
		Accepted bool     `json:"accepted"`
		Marked   bool     `json:"marked"`
	}
	// Drops onto c1 with synthetic drag events: an effect item (its own dragstart fills the data) or a library asset.
	drop := func(key, asset string) dropResult {
		t.Helper()
		raw := page.MustEval(`(key, asset) => {
const clip = document.querySelector('.vs-clip[data-clip-id="c1"]'), r = clip.getBoundingClientRect(), dt = new DataTransfer();
if (asset) dt.setData('application/x-video-studio-asset', asset);
else document.querySelector('[data-effects-library] [data-effect-item="' + key + '"]').dispatchEvent(new DragEvent('dragstart', {dataTransfer: dt, bubbles: true, cancelable: true}));
const at = {dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true};
const over = new DragEvent('dragover', at);
clip.dispatchEvent(over);
const marked = clip.classList.contains('is-effect-drop');
clip.dispatchEvent(new DragEvent('drop', at));
return JSON.stringify({types: Array.from(dt.types), accepted: over.defaultPrevented, marked});
}`, key, asset).Str()
		var out dropResult
		if err := json.Unmarshal([]byte(raw), &out); err != nil {
			t.Fatalf("drop result: %v (%s)", err, raw)
		}
		return out
	}

	// The tab: nothing selected, no LUT chip yet.
	page.MustEval(`() => { const s = ` + app + `; s.timelineOptions.onSelect(''); s.preview.pause(); s.preview.seek(30); }`)
	page.MustElement(`[data-tab="effects"]`).MustClick()
	waitForJSBool(t, page, `() => { const panel = document.querySelector('[data-panel="effects"]'); return !!panel && !panel.hidden && !!panel.querySelector('[data-effect-item="look:teal_orange"][aria-disabled="false"]'); }`)
	const offersLUTs = `window.VideoStudioParts.mediaKinds(` + app + `).some(([kind]) => kind === 'lut')`
	if page.MustEval(`() => ` + offersLUTs).Bool() {
		t.Fatal("the filter menu offers LUTs before the project has one")
	}
	// filter chooses a kind of media in the filter menu, with real clicks.
	filter := func(kind string) {
		t.Helper()
		page.MustElement(`[data-action="media-filter"]`).MustClick()
		page.MustElement(`.vs-context-menu [data-filter="` + kind + `"]`).MustClick()
	}

	// Drag the colour effect onto c1: copied onto the clip under the pointer, with complete params; c1 gets selected.
	result := drop("color", "")
	if !slices.Contains(result.Types, "application/x-aurago-vs-effect") || !result.Accepted || !result.Marked {
		t.Fatalf("effect drag over c1: %+v", result)
	}
	list := effects()
	if len(list) != 1 || list[0]["id"] != "color" || list[0]["on"] != true || param(list[0], "exposure") != 0.0 || param(list[0], "saturation") != 1.0 {
		t.Fatalf("after the colour drop: %+v", list)
	}
	if selected := page.MustEval(`() => ` + app + `.selectedClipId`).Str(); selected != "c1" {
		t.Fatalf("the drop selected %q, want c1", selected)
	}

	// A double-click on a look adds it to the selected clip once: its first click counts. So does Enter on a focused look.
	page.MustElement(`[data-effect-item="look:teal_orange"]`).MustScrollIntoView()
	rect := page.MustEval(`() => { const r = document.querySelector('[data-effect-item="look:teal_orange"]').getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; }`)
	page.Mouse.MustMoveTo(rect.Get("x").Num(), rect.Get("y").Num())
	for _, click := range []int{1, 2} {
		if err := page.Mouse.Click(proto.InputMouseButtonLeft, click); err != nil {
			t.Fatal(err)
		}
	}
	page.MustElement(`[data-effect-item="look:mono"]`).MustFocus()
	page.KeyActions().Type(input.Enter).MustDo()
	list = effects()
	if len(list) != 3 || list[1]["id"] != "lut" || param(list[1], "lut") != "builtin:teal_orange" || param(list[1], "intensity") != 1.0 || param(list[2], "lut") != "builtin:mono" {
		t.Fatalf("after the double-click and Enter: %+v", list)
	}

	// Upload a .cube through the library's file input: a LUT card with its kind label and LUTs in the filter menu.
	dir := t.TempDir()
	good, bad := filepath.Join(dir, "Teal test.cube"), filepath.Join(dir, "Broken.cube")
	if err := os.WriteFile(good, []byte("TITLE \"Library test\"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(bad, []byte("LUT_3D_SIZE 2\n0 0 0\n1 0\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	page.MustElement(`[data-file-input]`).MustSetFiles(good)
	waitForJSBool(t, page, `() => !!document.querySelector('[data-assets] [data-asset-id="lut1"]') && `+offersLUTs)
	if kind := page.MustEval(`() => document.querySelector('[data-assets] [data-asset-id="lut1"] .vs-asset-meta').textContent.trim()`).Str(); kind != "LUT" {
		t.Fatalf("LUT card kind label %q", kind)
	}

	// Choose the uploaded LUT in the picker of the teal_orange entry (Task 14: a <select> whose options are the refs).
	if !page.MustEval(`() => { const select = Array.from(document.querySelectorAll('[data-inspector] select')).find(el => Array.from(el.options).some(option => option.value === 'lut1')); if (!select) return false; select.value = 'lut1'; select.dispatchEvent(new Event('change', {bubbles: true})); return true; }`).Bool() {
		t.Fatal("no LUT picker in the inspector offers the uploaded LUT")
	}
	waitForJSBool(t, page, `() => (window.VideoStudioTimeline.clipFor(`+app+`.project, 'c1').clip.effects[1].params || {}).lut === 'lut1'`)

	// Drop the LUT card onto c1: a fourth entry uses it, and the card shows as used.
	if result = drop("", "lut1"); !slices.Contains(result.Types, "application/x-video-studio-asset") {
		t.Fatalf("asset drag: %+v", result)
	}
	list = effects()
	if len(list) != 4 || list[3]["id"] != "lut" || param(list[3], "lut") != "lut1" {
		t.Fatalf("after the LUT card drop: %+v", list)
	}
	waitForJSBool(t, page, `() => !!document.querySelector('[data-assets] [data-asset-id="lut1"] .vs-asset-used')`)

	// An invalid .cube: a notice with the line, no new asset.
	page.MustElement(`[data-file-input]`).MustSetFiles(bad)
	waitForJSBool(t, page, `() => (document.querySelector('[data-notice-text]') || {}).textContent === 'This .cube file cannot be used: line 3 is not valid.'`)
	mu.Lock()
	count := len(uploaded)
	mu.Unlock()
	if count != 1 {
		t.Fatalf("%d LUTs were recorded, want 1", count)
	}

	// The LUT filter shows only LUTs.
	filter("lut")
	waitForJSBool(t, page, `() => { const cards = Array.from(document.querySelectorAll('[data-assets] [data-asset-id]')); return cards.length === 1 && cards[0].dataset.assetId === 'lut1'; }`)
	filter("all")
	page.MustElement(`[data-tab="effects"]`).MustClick()
	page.MustScreenshot(filepath.Join(shots, "effects-library-1280x900.png"))
	if errs := page.MustEval(`() => JSON.stringify(window.kfErrors)`).Str(); errs != "[]" {
		t.Fatalf("script errors in the effects library part: %s", errs)
	}
}
