package server

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	_ "image/jpeg"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/models"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// wblensRef is one picture of testdata/wasbas_ai/lens_expect.json: what the probe's mirage run said about it. Objects is
// the probe's count, Shown the count the demo keeps (the best 12), Ms the faster of the probe's two runs.
type wblensRef struct {
	File     string   `json:"file"`
	Objects  int      `json:"objects"`
	Shown    int      `json:"shown"`
	Top      string   `json:"top"`
	TopScore float64  `json:"top_score"`
	Texts    []string `json:"texts"`
	Ms       float64  `json:"ms"`
}

// wblensM is one "M <file> ms=.. objects=.. strong=.. texts=.." line of the M key, joined with its DESCRIBE line.
type wblensM struct {
	File                         string
	Ms, Objects, Strong, Texts   int
	TopScore                     int
	Top, Read                    string
	Entries                      map[string]int
	HaveDescribe, HaveReadAnswer bool
}

var (
	wblensMLine       = regexp.MustCompile(`(?m)^M (\S+) ms=(\d+) objects=(\d+) strong=(\d+) texts=(\d+)\s*$`)
	wblensDescribe    = regexp.MustCompile(`(?m)^DESCRIBE (\S+) ms=(\d+) objects=(\d+) texts=(\d+) score=(\d+) top=(.*)$`)
	wblensEntryLine   = regexp.MustCompile(`(?m)^ENTRY (\S+) (\d+) (.*)$`)
	wblensReadLine    = regexp.MustCompile(`(?m)^READ (\S+) (.*)$`)
	wblensMeasureLine = regexp.MustCompile(`(?m)^MEASURE pictures=(\d+) ms_mean=(\d+)\s*$`)
)

// wblensOrder is the strip order of the demo, which is also the order of the reference file.
var wblensOrder = []string{"sign-1.png", "sign-2.png", "photo-3.jpg", "photo-6.jpg", "photo-2.jpg", "photo-4.jpg", "photo-1.jpg", "photo-5.jpg"}

// wblensOpen writes the Lens gallery demo (sources and the eight pictures) as a project, opens it in the IDE and runs it.
// With pin the runner frame is fixed at 960 x 540 at the top left, so a clipped shot is the canvas 1:1.
func wblensOpen(t *testing.T, s *Server, name string, pin bool, tune func(*launcher.Launcher)) *rod.Page {
	t.Helper()
	src := filepath.Join("..", "wasbas", "examples", "lens")
	files := map[string][]byte{"wasbas.json": []byte(wbnbManifest)}
	for _, sub := range []string{"", "assets"} {
		entries, err := os.ReadDir(filepath.Join(src, sub))
		if err != nil {
			t.Fatal(err)
		}
		for _, e := range entries {
			ext := filepath.Ext(e.Name())
			if e.IsDir() || (ext != ".bas" && ext != ".png" && ext != ".jpg") {
				continue
			}
			data, err := os.ReadFile(filepath.Join(src, sub, e.Name()))
			if err != nil {
				t.Fatal(err)
			}
			if ext == ".bas" {
				files["src/"+e.Name()] = data
			} else {
				files["assets/"+e.Name()] = data
			}
		}
	}
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	for file, data := range files {
		p := filepath.Join(dir, filepath.FromSlash(file))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPageWith(t, s, tune)
	page.MustSetViewport(1280, 800, 1, false)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	if pin {
		page.MustEval(`(sel)=>{const f=document.querySelector(sel);f.style.cssText+=';position:fixed;z-index:99999;left:0;top:60px;width:960px;height:540px;border:0;'}`, wbnbWin+` .wb-runner-frame`)
	}
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	return page
}

// wblensRefs loads the probe reference of the eight pictures.
func wblensRefs(t *testing.T) map[string]wblensRef {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", "wasbas_ai", "lens_expect.json"))
	if err != nil {
		t.Fatal(err)
	}
	var list []wblensRef
	if err := json.Unmarshal(data, &list); err != nil {
		t.Fatal(err)
	}
	if len(list) != 8 {
		t.Fatalf("the reference file has %d pictures, want 8", len(list))
	}
	refs := map[string]wblensRef{}
	for _, r := range list {
		refs[r.File] = r
	}
	return refs
}

// wblensY4M writes a Y4M video (4:2:0, 30 fps, a few identical frames) of a JPEG of the demo and returns its path.
// Chrome plays it as the fake camera and loops it.
func wblensY4M(t *testing.T, jpegPath string, frames int) string {
	t.Helper()
	raw, err := os.ReadFile(jpegPath)
	if err != nil {
		t.Fatal(err)
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	b := img.Bounds()
	w, h := b.Dx()&^1, b.Dy()&^1
	y := make([]byte, w*h)
	cb := make([]byte, (w/2)*(h/2))
	cr := make([]byte, (w/2)*(h/2))
	clamp := func(v float64) byte {
		if v < 0 {
			return 0
		}
		if v > 255 {
			return 255
		}
		return byte(v + 0.5)
	}
	for j := 0; j < h; j++ {
		for i := 0; i < w; i++ {
			r, g, bl, _ := img.At(b.Min.X+i, b.Min.Y+j).RGBA()
			rf, gf, bf := float64(r>>8), float64(g>>8), float64(bl>>8)
			y[j*w+i] = clamp(16 + 0.257*rf + 0.504*gf + 0.098*bf)
		}
	}
	for j := 0; j < h/2; j++ {
		for i := 0; i < w/2; i++ {
			var rs, gs, bs float64
			for dj := 0; dj < 2; dj++ {
				for di := 0; di < 2; di++ {
					r, g, bl, _ := img.At(b.Min.X+2*i+di, b.Min.Y+2*j+dj).RGBA()
					rs += float64(r >> 8)
					gs += float64(g >> 8)
					bs += float64(bl >> 8)
				}
			}
			rs, gs, bs = rs/4, gs/4, bs/4
			cb[j*(w/2)+i] = clamp(128 - 0.148*rs - 0.291*gs + 0.439*bs)
			cr[j*(w/2)+i] = clamp(128 + 0.439*rs - 0.368*gs - 0.071*bs)
		}
	}
	var buf bytes.Buffer
	fmt.Fprintf(&buf, "YUV4MPEG2 W%d H%d F30:1 Ip A1:1 C420jpeg\n", w, h)
	for f := 0; f < frames; f++ {
		buf.WriteString("FRAME\n")
		buf.Write(y)
		buf.Write(cb)
		buf.Write(cr)
	}
	path := filepath.Join(t.TempDir(), "photo.y4m")
	if err := os.WriteFile(path, buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func wblensModelFetch(t *testing.T, folder string) func(ctx context.Context, url string) (io.ReadCloser, error) {
	mirage, _ := models.Lookup("mirage")
	return func(ctx context.Context, url string) (io.ReadCloser, error) {
		if url != models.URL(mirage) {
			t.Errorf("the model store asked for an unexpected address: %s", url)
			return nil, io.ErrUnexpectedEOF
		}
		f, err := os.Open(filepath.Join(folder, mirage.File))
		if err != nil {
			return nil, err
		}
		return &wbaiSlowFile{f: f, chunk: 8 << 20, pause: 40 * time.Millisecond}, nil
	}
}

// wblensReady waits for the first PHOTO line of the demo.
func wblensReady(t *testing.T, page *rod.Page) {
	t.Helper()
	wbnbWait(t, page, "the demo prints its first picture", `()=>(document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="console-out"]`)+`)?.innerText||'').includes('PHOTO sign-1.png')`)
}

// wblensNoErrors fails when the page logged script errors.
func wblensNoErrors(t *testing.T, page *rod.Page) {
	t.Helper()
	if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
		t.Errorf("script errors in the page: %s", got)
	}
}

// wblensTile clicks tile i of the strip (the runner frame is pinned at 0,60) and waits for the picture to be typed and
// drawn in. A real mouse click picks the picture whatever the demo showed before.
func wblensTile(page *rod.Page, i int, wait time.Duration) {
	page.Mouse.MustMoveTo(60, float64(60+56+i*52+24)).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(wait)
}

// TestWasBasLensShots runs the Lens gallery demo in the real IDE and runner in Chrome.
//
//	fallback  the model is declined: the start of sign-1 half typed in, the read text, the second sign with its two
//	          line READ panel, each of the eight pictures with its prepared result, a selected object, the slider at
//	          0.40 and at 0.60, the help page, the banner after Not now and M without a model.
//	model     mirage is copied into the store through the test seam of the model store: the scan beam in a real job,
//	          the M key (all eight pictures against the probe), each picture with its live result, the layers, a
//	          selected object, the slider, the camera with Chrome's fake video file (photo-4) and one IDE shot.
//
// measure.txt goes to WASBAS_SHOTS_DIR. Gated by AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SHOTS_DIR; the model part also
// needs WASBAS_AI_MODELS with mirage.cact:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=<shots-dir> WASBAS_AI_MODELS=<models-dir> go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasLensShots'
func TestWasBasLensShots(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas Lens browser test")
	}
	dir := os.Getenv("WASBAS_SHOTS_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SHOTS_DIR to a folder for the screenshots")
	}
	quiet := &wbaiShots{dir: "", seen: map[string]bool{}}

	t.Run("fallback", func(t *testing.T) {
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			t.Errorf("the model was fetched after Not now: %s", url)
			return nil, io.ErrUnexpectedEOF
		})
		page := wblensOpen(t, s, "lensfallback", true, nil)
		wblensReady(t, page)
		time.Sleep(900 * time.Millisecond)
		wbadvShot(t, page, dir, "lens-fallback-1-start")
		time.Sleep(1400 * time.Millisecond)
		wbadvShot(t, page, dir, "lens-fallback-2-sign1-reading")
		wbsubFocus(page)
		time.Sleep(2500 * time.Millisecond)
		wbadvShot(t, page, dir, "lens-fallback-3-sign1-read")

		// Each picture with its prepared result, in strip order. The tour is over after the first key.
		for i, file := range wblensOrder {
			if i > 0 {
				wblensTile(page, i, 5200*time.Millisecond)
			}
			name := strings.TrimSuffix(file, filepath.Ext(file))
			wbadvShot(t, page, dir, fmt.Sprintf("lens-pic-%d-%s", i+1, name))
			switch name {
			case "sign-2":
				wbngKey(page, input.Key('1'), 1500*time.Millisecond)
				wbadvShot(t, page, dir, "lens-fallback-4-sign2-objects-on")
				wbngKey(page, input.Key('1'), 300*time.Millisecond)
			case "photo-3":
				wbngKey(page, input.ArrowDown, 1200*time.Millisecond)
				wbadvShot(t, page, dir, "lens-fallback-5-selected-cat")
				wbngKey(page, input.Escape, 300*time.Millisecond)
			case "photo-6":
				wbngKey(page, input.ArrowDown, 600*time.Millisecond)
				wbngKey(page, input.ArrowDown, 1200*time.Millisecond)
				wbadvShot(t, page, dir, "lens-fallback-6-selected-second")
				wbngKey(page, input.Escape, 300*time.Millisecond)
			case "photo-5":
				wbadvShot(t, page, dir, "lens-slider-040-market")
				for k := 0; k < 4; k++ {
					wbngKey(page, input.Key('s'), 250*time.Millisecond)
				}
				time.Sleep(1800 * time.Millisecond)
				wbadvShot(t, page, dir, "lens-slider-060-market")
				for k := 0; k < 9; k++ {
					wbngKey(page, input.Key('s'), 150*time.Millisecond)
				}
				time.Sleep(600 * time.Millisecond)
			}
		}
		wbngKey(page, input.Key('h'), 900*time.Millisecond)
		wbadvShot(t, page, dir, "lens-help")
		wbngKey(page, input.Key('h'), 500*time.Millisecond)

		// Enter asks for the model; Not now keeps the prepared results and says so.
		wbngKey(page, input.Enter, 0)
		wbdevBar(t, page, "models", "deny")
		wbaiWatch(t, page, quiet, "the model line shows declined", 60*time.Second, func(state, _ string) bool { return state == "declined" })
		time.Sleep(1500 * time.Millisecond)
		wbadvShot(t, page, dir, "lens-fallback-7-banner")
		wbngKey(page, input.Key('m'), 800*time.Millisecond)
		if !strings.Contains(wbsubText(page), "MEASURE unavailable") {
			t.Errorf("the M key without a model did not print MEASURE unavailable: %s", wbaiFlat(wbsubText(page)))
		}
		wblensNoErrors(t, page)
	})

	t.Run("model", func(t *testing.T) {
		folder := os.Getenv("WASBAS_AI_MODELS")
		if folder == "" {
			t.Skip("set WASBAS_AI_MODELS to a folder with mirage.cact to run the real model")
		}
		if _, err := os.Stat(filepath.Join(folder, "mirage.cact")); err != nil {
			t.Fatalf("WASBAS_AI_MODELS is set but mirage.cact is missing: %v", err)
		}
		refs := wblensRefs(t)
		photo4, err := filepath.Abs(filepath.Join("..", "wasbas", "examples", "lens", "assets", "photo-4.jpg"))
		if err != nil {
			t.Fatal(err)
		}
		video := wblensY4M(t, photo4, 6)
		s := wbaiServer(t, wblensModelFetch(t, folder))
		page := wblensOpen(t, s, "lensmodel", true, func(l *launcher.Launcher) {
			wbdevFakeDevices(l)
			l.Set("use-file-for-fake-video-capture", video)
		})
		wblensReady(t, page)
		wbsubFocus(page)

		// Enter on sign-1: the first call raises the question for mirage, then the scan beam runs in a real job.
		wbngKey(page, input.Enter, 0)
		wbdevBar(t, page, "models", "allow")
		wbaiWatch(t, page, quiet, "the model line shows ready or working", 8*time.Minute, func(state, _ string) bool {
			return state == "ready" || state == "working" || state == "failed"
		})
		if state, text := wbaiProbe(page); state != "ready" && state != "working" {
			t.Fatalf("the model did not get ready: %s %s", state, text)
		}
		time.Sleep(1700 * time.Millisecond)
		wbadvShot(t, page, dir, "lens-model-1-scan")
		first := wbsubWait(t, page, wblensDescribe, 0, 1, "sign-1 is described", 3*time.Minute)
		t.Logf("first DESCRIBE: %q", first[0][0])
		time.Sleep(2800 * time.Millisecond)
		wbadvShot(t, page, dir, "lens-model-2-sign1-live")

		// M: all eight pictures again, compared with the probe.
		from := len(wbsubText(page))
		wbngKey(page, input.Key('m'), 1800*time.Millisecond)
		wbadvShot(t, page, dir, "lens-model-3-measuring")
		wbsubWait(t, page, wblensMeasureLine, from, 1, "the M key prints MEASURE", 6*time.Minute)
		text := wbsubText(page)[from:]
		got := map[string]*wblensM{}
		for _, m := range wblensMLine.FindAllStringSubmatch(text, -1) {
			e := &wblensM{File: m[1]}
			e.Ms, _ = strconv.Atoi(m[2])
			e.Objects, _ = strconv.Atoi(m[3])
			e.Strong, _ = strconv.Atoi(m[4])
			e.Texts, _ = strconv.Atoi(m[5])
			got[m[1]] = e
		}
		for _, m := range wblensDescribe.FindAllStringSubmatch(text, -1) {
			if e := got[m[1]]; e != nil {
				e.TopScore, _ = strconv.Atoi(m[5])
				e.Top = strings.TrimSpace(m[6])
				e.HaveDescribe = true
			}
		}
		for _, m := range wblensEntryLine.FindAllStringSubmatch(text, -1) {
			if e := got[m[1]]; e != nil {
				if e.Entries == nil {
					e.Entries = map[string]int{}
				}
				sc, _ := strconv.Atoi(m[2])
				if sc > e.Entries[strings.TrimSpace(m[3])] {
					e.Entries[strings.TrimSpace(m[3])] = sc
				}
			}
		}
		for _, m := range wblensReadLine.FindAllStringSubmatch(text, -1) {
			if e := got[m[1]]; e != nil {
				e.Read = strings.TrimSpace(m[2])
				e.HaveReadAnswer = true
			}
		}

		var b strings.Builder
		fmt.Fprintf(&b, "Lens, real mirage (measured %s)\n\n", time.Now().Format("2006-01-02 15:04:05"))
		fmt.Fprintf(&b, "%-11s %-9s %-9s %-26s %-24s %-14s %s\n", "picture", "objects", "probe", "top name (probe)", "score (probe)", "ms (limit)", "result")
		photoOK, scoreOK, signOK, timeOK := 0, 0, 0, 0
		for _, file := range wblensOrder {
			id := strings.TrimSuffix(file, filepath.Ext(file))
			ref := refs[id]
			m := got[file]
			if m == nil {
				t.Errorf("the M key printed no line for %s", file)
				fmt.Fprintf(&b, "%-11s missing\n", id)
				continue
			}
			limit := 2*ref.Ms + 2000
			okTime := float64(m.Ms) <= limit
			if okTime {
				timeOK++
			}
			if strings.HasPrefix(id, "sign") {
				want := strings.Join(ref.Texts, " | ")
				same := m.Read == want
				if same {
					signOK++
				} else {
					t.Errorf("%s: read text differs from the probe\n got  %q\n want %q", id, m.Read, want)
				}
				if !okTime {
					t.Errorf("%s: %d ms, limit %.0f ms", id, m.Ms, limit)
				}
				fmt.Fprintf(&b, "%-11s %-9d %-9d %-26s %-24s %-14s %s\n", id, m.Objects, ref.Shown, m.Top+" ("+ref.Top+")", fmt.Sprintf("%d (%.0f)", m.TopScore, 100*ref.TopScore), fmt.Sprintf("%d (%.0f)", m.Ms, limit), map[bool]string{true: "ok", false: "FAIL"}[same && okTime])
				fmt.Fprintf(&b, "            read: %s\n", m.Read)
				continue
			}
			lo, hi := 0.7*float64(ref.Shown), 1.3*float64(ref.Shown)
			diff := m.Objects - ref.Shown
			if diff < 0 {
				diff = -diff
			}
			okCount := (float64(m.Objects) >= lo && float64(m.Objects) <= hi) || diff <= 2
			scoreDiff := float64(m.TopScore) - 100*ref.TopScore
			okScore := scoreDiff >= -5 && scoreDiff <= 5
			sameName := m.Top == ref.Top
			extra := ""
			if id == "photo-3" {
				if m.Entries["cat"] < 60 {
					t.Errorf("photo-3: want an entry cat with score >= 60, got %d (entries %v)", m.Entries["cat"], m.Entries)
					extra = " cat<0.6"
				}
			}
			if id == "photo-6" {
				if m.Entries["lighthouse"] < 50 {
					t.Errorf("photo-6: want an entry lighthouse with score >= 50, got %d (entries %v)", m.Entries["lighthouse"], m.Entries)
					extra = " lighthouse<0.5"
				}
			}
			if okScore {
				scoreOK++
			}
			if okCount {
				photoOK++
			}
			if !okScore {
				t.Errorf("%s: top score %d, probe %.0f (more than 5 points apart)", id, m.TopScore, 100*ref.TopScore)
			}
			if !okTime {
				t.Errorf("%s: %d ms, limit %.0f ms", id, m.Ms, limit)
			}
			fmt.Fprintf(&b, "%-11s %-9d %-9s %-26s %-24s %-14s %s\n", id, m.Objects, fmt.Sprintf("%d/%d", ref.Shown, ref.Objects), m.Top+" ("+ref.Top+")", fmt.Sprintf("%d (%.0f)", m.TopScore, 100*ref.TopScore), fmt.Sprintf("%d (%.0f)", m.Ms, limit), map[bool]string{true: "ok", false: "FAIL"}[okCount && okScore && okTime]+extra+map[bool]string{true: "", false: " (top name differs, information only)"}[sameName])
		}
		fmt.Fprintf(&b, "\nsigns read like the probe: %d/2 (need 2)\nphotos with the top score within 5 points of the probe: %d/6 (need 6)\nphotos with the object count within 30%% or 2 of the probe: %d/6 (need 5)\ntime within 2 x probe + 2 s: %d/8\n(objects: the demo keeps the best 12, so the probe column is min(count, 12)/count; the top name is shown for information)\n", signOK, scoreOK, photoOK, timeOK)
		if signOK != 2 {
			t.Errorf("signs read like the probe: %d/2", signOK)
		}
		if photoOK < 5 {
			t.Errorf("photos with the object count near the probe: %d/6, need 5", photoOK)
		}

		// Each picture with its live result. After M the demo stands on the last picture.
		wbsubFocus(page)
		time.Sleep(1200 * time.Millisecond)
		wblensTile(page, 0, 5200*time.Millisecond)
		for i, file := range wblensOrder {
			if i > 0 {
				wblensTile(page, i, 5200*time.Millisecond)
			}
			name := strings.TrimSuffix(file, filepath.Ext(file))
			wbadvShot(t, page, dir, fmt.Sprintf("lens-live-%d-%s", i+1, name))
			switch name {
			case "sign-2":
				wbngKey(page, input.Key('1'), 1600*time.Millisecond)
				wbadvShot(t, page, dir, "lens-live-sign2-objects-and-text")
				wbngKey(page, input.Key('1'), 300*time.Millisecond)
			case "photo-3":
				wbngKey(page, input.ArrowDown, 1200*time.Millisecond)
				wbadvShot(t, page, dir, "lens-live-selected-cat")
				wbngKey(page, input.Escape, 300*time.Millisecond)
			case "photo-4":
				wbngKey(page, input.Key('2'), 200*time.Millisecond)
				wbngKey(page, input.Key('3'), 1400*time.Millisecond)
				wbadvShot(t, page, dir, "lens-live-objects-only")
				wbngKey(page, input.Key('2'), 200*time.Millisecond)
				wbngKey(page, input.Key('3'), 300*time.Millisecond)
			case "photo-5":
				for k := 0; k < 4; k++ {
					wbngKey(page, input.Key('s'), 250*time.Millisecond)
				}
				time.Sleep(1800 * time.Millisecond)
				wbadvShot(t, page, dir, "lens-live-slider-060-market")
				for k := 0; k < 9; k++ {
					wbngKey(page, input.Key('s'), 150*time.Millisecond)
				}
				time.Sleep(600 * time.Millisecond)
			}
		}

		// Camera: Chrome plays photo-4 as the fake video. C, the trusted Allow click, then Space.
		cameraObjects := -1
		wbngKey(page, input.Key('c'), 0)
		wbdevBar(t, page, "cam", "allow")
		time.Sleep(2500 * time.Millisecond)
		wbadvShot(t, page, dir, "lens-camera-1-live")
		fromCam := len(wbsubText(page))
		wbngKey(page, input.Space, 1200*time.Millisecond)
		wbadvShot(t, page, dir, "lens-camera-2-scan")
		cam := wbsubWait(t, page, regexp.MustCompile(`(?m)^DESCRIBE camera ms=(\d+) objects=(\d+) texts=(\d+) score=(\d+) top=(.*)$`), fromCam, 1, "the camera snapshot is described", 3*time.Minute)
		cameraObjects, _ = strconv.Atoi(cam[0][2])
		time.Sleep(3500 * time.Millisecond)
		wbadvShot(t, page, dir, "lens-camera-3-result")
		fmt.Fprintf(&b, "\ncamera (photo-4 as fake video): %s objects, top %q, %s ms (need at least 1 object)\n", cam[0][2], strings.TrimSpace(cam[0][5]), cam[0][1])
		if cameraObjects < 1 {
			t.Errorf("the camera run gave %d objects, want at least 1", cameraObjects)
		}
		if err := os.WriteFile(filepath.Join(dir, "measure.txt"), []byte(b.String()), 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("measure.txt\n%s", b.String())
		wblensNoErrors(t, page)

		// One shot of the IDE as the user first sees it, with the editor beside the runner.
		ide := wbaiServer(t, wblensModelFetch(t, folder))
		ipage := wblensOpen(t, ide, "lenside", false, nil)
		wblensReady(t, ipage)
		time.Sleep(3500 * time.Millisecond)
		data, err := ipage.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "lens-ide-split.png"), data, 0o644); err != nil {
			t.Fatal(err)
		}
	})
}
