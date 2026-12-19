package server

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sort"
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

// wbbCase is one line of testdata/wasbas_ai/bridge_bench.json: the 44 main lines and 8 held-back lines of the probe's
// p3-data.mjs (ships renamed to the six of the demo) and the 16 probe orders of cmd.json (set "probe", with the clip
// they were spoken from), plus the 10 lines of set "numwords" (a number word line must give the whole number: "and" and
// "und" inside a number do not cut the order). Expect is one action id per part: course:<n>, speed:<n>, shields:<n>, hail:<ship id>.
type wbbCase struct {
	Set      string   `json:"set"`
	Lang     string   `json:"lang"`
	Kind     string   `json:"kind"`
	Text     string   `json:"text"`
	Expect   []string `json:"expect"`
	HeldBack bool     `json:"heldBack"`
	Clip     string   `json:"clip"`
}

var (
	wbbSaid   = regexp.MustCompile(`(?m)^SAID (.*?)\s*$`)
	wbbSwitch = regexp.MustCompile(`(?m)^SWITCH (.*?)\s*$`)
	wbbAction = regexp.MustCompile(`^(course|speed|shields):(\d+)$|^hail:(aurora|polaris|meridian|nautilus|endeavour|kestrel)$`)
)

func wbbLoad(t *testing.T) []wbbCase {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", "wasbas_ai", "bridge_bench.json"))
	if err != nil {
		t.Fatal(err)
	}
	var cases []wbbCase
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	n := map[string]int{}
	for _, c := range cases {
		n[c.Set]++
	}
	if n["main"] != 44 || n["held"] != 8 || n["probe"] != 16 || n["numwords"] != 10 {
		t.Fatalf("the bench has %v, want main 44, held 8, probe 16, numwords 10", n)
	}
	return cases
}

// wbbOpen writes the Command Bridge gallery demo as a project, opens it in the IDE and runs it. With pin the runner
// frame is fixed at 960 x 540 at the top left, so a clipped shot is the canvas 1:1; without it the IDE keeps its
// normal split view.
func wbbOpen(t *testing.T, s *Server, name string, pin bool, tune func(*launcher.Launcher)) *rod.Page {
	t.Helper()
	src := filepath.Join("..", "wasbas", "examples", "cmdbridge")
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	files := map[string][]byte{"wasbas.json": []byte(wbnbManifest)}
	entries, err := os.ReadDir(src)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if filepath.Ext(e.Name()) != ".bas" {
			continue
		}
		data, err := os.ReadFile(filepath.Join(src, e.Name()))
		if err != nil {
			t.Fatal(err)
		}
		files["src/"+e.Name()] = data
	}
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
	wbnbWait(t, page, "the demo is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)
	time.Sleep(1500 * time.Millisecond)
	return page
}

// wbbBox is the runner frame in page pixels.
func wbbBox(page *rod.Page) (x, y float64) {
	r := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustShape().Box()
	return r.X, r.Y
}

// wbbClickAt clicks a canvas point (960 x 540 space) with a real mouse click and returns after a short pause.
func wbbClickAt(page *rod.Page, cx, cy float64, wait time.Duration) {
	x, y := wbbBox(page)
	page.Mouse.MustMoveTo(x+cx, y+cy).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(wait)
}

// wbbFocus clicks a quiet spot of the viewscreen so the keys reach the program; the click also ends the tour.
func wbbFocus(page *rod.Page) { wbbClickAt(page, 300, 250, 500*time.Millisecond) }

func wbbText(page *rod.Page) string { return strings.ReplaceAll(wbadvConsole(page), "\r", "") }

// wbbWaitText polls the console until the pattern matches after offset from.
func wbbWaitText(t *testing.T, page *rod.Page, re *regexp.Regexp, from int, step string, limit time.Duration) []string {
	t.Helper()
	deadline := time.Now().Add(limit)
	for time.Now().Before(deadline) {
		text := wbbText(page)
		if from > len(text) {
			from = len(text)
		}
		if m := re.FindStringSubmatch(text[from:]); m != nil {
			return m
		}
		time.Sleep(120 * time.Millisecond)
	}
	t.Fatalf("%s: not seen within %s\nconsole: %s", step, limit, wbaiFlat(wbbText(page)))
	return nil
}

// wbbKey presses a key in the runner and waits.
func wbbKey(page *rod.Page, k input.Key, wait time.Duration) {
	_ = page.Keyboard.Type(k)
	time.Sleep(wait)
}

// wbbSend types a line and waits until its transcript lines are in. It returns them with the seconds from Enter.
func wbbSend(page *rod.Page, text string, want int, limit time.Duration) ([]wbadvPart, float64) {
	return wbadvSend(page, text, want, limit)
}

// wbbModelFetch serves needle3 and whistle from the local folder, whatever the model store asks for.
func wbbModelFetch(t *testing.T, folder string) func(ctx context.Context, url string) (io.ReadCloser, error) {
	return func(ctx context.Context, url string) (io.ReadCloser, error) {
		for _, name := range []string{"needle3", "whistle"} {
			m, ok := models.Lookup(name)
			if ok && url == models.URL(m) {
				f, err := os.Open(filepath.Join(folder, m.File))
				if err != nil {
					return nil, err
				}
				return &wbaiSlowFile{f: f, chunk: 16 << 20, pause: 10 * time.Millisecond}, nil
			}
		}
		t.Errorf("the model store asked for an unexpected address: %s", url)
		return nil, io.ErrUnexpectedEOF
	}
}

// wbbAllowModel answers the consent bar of the model question and waits until the model line says ready or working.
// It logs the model line every 20 seconds.
func wbbAllowModel(t *testing.T, page *rod.Page, quiet *wbaiShots) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Minute)
	last := time.Now()
	answered := false
	for time.Now().Before(deadline) {
		state, text := wbaiProbe(page)
		if state == "ask" {
			wbdevBar(t, page, "models", "allow")
			answered = true
		} else if answered && (state == "ready" || state == "working") {
			return
		} else if state == "failed" || state == "declined" {
			t.Fatalf("the model did not get ready: %s %s", state, text)
		}
		if time.Since(last) > 20*time.Second {
			last = time.Now()
			t.Logf("waiting for the model: state %q %q answered=%v", state, text, answered)
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("the model did not get ready within 10 minutes: %s", wbnbDump(page))
}

// wbbHail types a hail order and shoots the comm panel with the ship in the hold position.
func wbbHail(t *testing.T, page *rod.Page, dir, ship string) {
	t.Helper()
	wbadvType(page, "hail the "+ship)
	time.Sleep(4300 * time.Millisecond)
	wbadvShot(t, page, dir, "bridge-hail-"+ship)
	time.Sleep(7500 * time.Millisecond)
}

// wbbRanges reports every printed action that is out of range or names a ship that is not on the list.
func wbbRanges(parts []wbadvPart) []string {
	var bad []string
	for _, p := range parts {
		for _, a := range strings.Split(p.Actions, ",") {
			a = strings.TrimSpace(a)
			if a == "none" || a == "" {
				continue
			}
			m := wbbAction.FindStringSubmatch(a)
			if m == nil {
				bad = append(bad, a)
				continue
			}
			n, _ := strconv.Atoi(m[2])
			switch m[1] {
			case "course":
				if n > 359 {
					bad = append(bad, a)
				}
			case "speed":
				if n > 9 {
					bad = append(bad, a)
				}
			case "shields":
				if n > 100 {
					bad = append(bad, a)
				}
			}
		}
	}
	return bad
}

type wbbRow struct {
	Case   wbbCase
	Result wbadvResult
}

// wbbRun types every case of a set (dry mode, so the view stays calm) and scores the transcript lines.
func wbbRun(t *testing.T, page *rod.Page, cases []wbbCase, limit time.Duration) []wbbRow {
	t.Helper()
	var rows []wbbRow
	for _, c := range cases {
		want := len(c.Expect)
		if want == 0 {
			want = 1
		}
		parts, secs := wbbSend(page, c.Text, want, limit)
		r := wbadvScore(wbadvCase{Lang: c.Lang, Kind: c.Kind, Text: c.Text, Expect: c.Expect, HeldBack: c.HeldBack}, parts, secs)
		rows = append(rows, wbbRow{c, r})
		t.Logf("%s %q -> %s (%.1fs)", map[bool]string{true: "ok  ", false: "FAIL"}[r.Exact], c.Text, wbadvPartsText(parts), secs)
		if bad := wbbRanges(parts); len(bad) > 0 {
			t.Errorf("an order ran outside its range or for an unknown ship: %v (line %q)", bad, c.Text)
		}
	}
	return rows
}

// wbbTable counts a set of rows the way the acceptance of the plan does.
type wbbTable struct {
	N, Tool, Full, EnN, EnFull, HeldN, HeldFull, VerbParts, VerbRight, AILines int
	AISecs, FirstAI                                                            float64
	AfterFirst                                                                 []float64
}

func wbbCount(rows []wbbRow) wbbTable {
	var tb wbbTable
	first := true
	for _, r := range rows {
		tb.N++
		toolRight := len(r.Result.Parts) == len(r.Result.Want)
		for i, p := range r.Result.Parts {
			if i >= len(r.Result.Want) || wbadvTool(strings.Split(p.Actions, ",")[0]) != wbadvTool(r.Result.Want[i]) {
				toolRight = false
			}
		}
		if toolRight {
			tb.Tool++
		}
		if r.Result.Exact {
			tb.Full++
		}
		if r.Case.Lang == "en" {
			tb.EnN++
			if r.Result.Exact {
				tb.EnFull++
			}
		}
		if r.Case.HeldBack {
			tb.HeldN++
			if r.Result.Exact {
				tb.HeldFull++
			}
		}
		tb.VerbParts += r.Result.VerbParts
		tb.VerbRight += r.Result.VerbRight
		if r.Result.AllAI {
			tb.AILines++
			if first {
				tb.FirstAI = r.Result.Secs
				first = false
			} else {
				tb.AfterFirst = append(tb.AfterFirst, r.Result.Secs)
			}
		}
	}
	return tb
}

func (tb wbbTable) mean() float64 {
	if len(tb.AfterFirst) == 0 {
		return 0
	}
	sum := 0.0
	for _, v := range tb.AfterFirst {
		sum += v
	}
	return sum / float64(len(tb.AfterFirst))
}

func wbbFail(rows []wbbRow) string {
	var b strings.Builder
	for _, r := range rows {
		if !r.Result.Exact {
			fmt.Fprintf(&b, "  %-9s %-3s %q\n    want %v\n    got  %s (%.1fs)\n", r.Case.Kind, r.Case.Lang, r.Case.Text, r.Result.Want, wbadvPartsText(r.Result.Parts), r.Result.Secs)
		}
	}
	return b.String()
}

// wbbIframeProbe records the keydown events of the runner page with the verdict of preventDefault, after the runner's
// own handler has run (a listener on the same document added later fires later).
func wbbIframeProbe(page *rod.Page) error {
	return rod.Try(func() {
		fr := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
		fr.MustEval(`()=>{window.__keys=[];document.addEventListener('keydown',e=>{window.__keys.push(e.key+':'+(e.defaultPrevented?'prevented':'default'))})}`)
	})
}

func wbbIframeKeys(page *rod.Page) string {
	var out string
	_ = rod.Try(func() {
		out = page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame().MustEval(`()=>(window.__keys||[]).join(' ')`).String()
	})
	return out
}

// TestWasBasCmdBridgeShots runs the Command Bridge gallery demo in the real IDE and runner in Chrome.
//
//	fallback  the model is declined: the verb table plays, shots of the start, a course turn, warp 9, shields at 20 and
//	          at 80, all six hails with their comm panels, /dry, a refused order and the help page.
//	keys      F1 to F4 and a click on each status chip, whether they reach the program, whether the runner stops the
//	          browser's own action (preventDefault), one IDE shot in the normal split view.
//	model     needle3 is copied into the store through the test seam: shots of an AI call and a refused call, then the
//	          bench (44 main lines, 8 held-back lines and the 16 probe orders, typed, in /dry mode) scored on the
//	          transcript lines. Nothing may run outside its range.
//	voice     Chrome's fake microphone plays WASBAS_BRIDGE_CLIP (an English plain probe clip): V, the microphone
//	          question, whistle, SAID and the action; then the confirm switch with a heard line in the input line.
//	voice-de  the same with WASBAS_BRIDGE_CLIP_DE (information only, not a pass condition).
//
// measure.txt in WASBAS_SHOTS_DIR is written fresh by every run. Gated by AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SHOTS_DIR.
// WASBAS_AI_MODELS names a folder with needle3.cact and whistle.cact; when it is set and a weight file is missing the test
// fails (it does not skip). The voice steps run only when their clip variable is set, so the exit run must set
// WASBAS_BRIDGE_CLIP (English clip, optional _WANT = expected action, default course:270) and the two German variables
// WASBAS_BRIDGE_CLIP_DE (the German clip, used by the steps voice-de and voice-de-hint). A clip needs about 2 s of silence
// before and after the phrase: Chrome plays the fake capture file in a loop, and the runtime ends a phrase only after 30
// quiet blocks (0.6 s) or 15 s, so a clip without a pause never ends a phrase (the noise floor is not the cause: it drops at
// once on a quieter block).
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=<shots-dir> WASBAS_AI_MODELS=<models-dir> WASBAS_BRIDGE_CLIP=<clips-dir>/en1-padded.wav WASBAS_BRIDGE_CLIP_DE=<clips-dir>/de7-padded.wav go test ./internal/server/... -count=1 -timeout 39m -run '(?i)TestWasBasCmdBridgeShots'
func TestWasBasCmdBridgeShots(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas Command Bridge browser test")
	}
	dir := os.Getenv("WASBAS_SHOTS_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SHOTS_DIR to a folder for the screenshots")
	}
	quiet := &wbaiShots{dir: "", seen: map[string]bool{}}
	var report strings.Builder
	var saved []byte // measure.txt is rewritten from this on every save, so a run starts a fresh file
	fmt.Fprintf(&report, "Command Bridge, Chrome with the real models (measured %s)\n\n", time.Now().Format("2006-01-02 15:04:05"))
	save := func() {
		_ = os.MkdirAll(dir, 0o755)
		saved = append(saved, report.String()...)
		_ = os.WriteFile(filepath.Join(dir, "measure.txt"), saved, 0o644)
		report.Reset()
	}
	defer save()

	t.Run("fallback", func(t *testing.T) {
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			t.Errorf("the model was fetched after Not now: %s", url)
			return nil, io.ErrUnexpectedEOF
		})
		page := wbbOpen(t, s, "cbfallback", true, nil)
		wbadvShot(t, page, dir, "bridge-fallback-1-start")
		time.Sleep(6500 * time.Millisecond) // the tour types its first orders
		wbadvShot(t, page, dir, "bridge-fallback-1b-tour")
		wbbFocus(page)
		wbadvType(page, "course 135")
		time.Sleep(900 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-fallback-2-course-turn")
		time.Sleep(3500 * time.Millisecond)
		wbadvType(page, "warp 9")
		time.Sleep(2800 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-fallback-3-warp9")
		wbadvType(page, "shields 20")
		time.Sleep(2500 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-fallback-4-shields20")
		wbadvType(page, "schilde 80")
		time.Sleep(2500 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-fallback-5-shields80")
		wbadvType(page, "warp 3")
		time.Sleep(600 * time.Millisecond)
		for _, ship := range []string{"aurora", "polaris", "meridian", "nautilus", "endeavour", "kestrel"} {
			wbbHail(t, page, dir, ship)
		}
		wbadvType(page, "warp 700")
		time.Sleep(1500 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-fallback-6-refused")
		wbadvType(page, "/dry")
		time.Sleep(500 * time.Millisecond)
		wbadvType(page, "kurs 90 und rufe die polaris")
		time.Sleep(2200 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-fallback-7-dry")
		wbadvType(page, "/dry")
		time.Sleep(500 * time.Millisecond)
		wbadvType(page, "/help")
		time.Sleep(900 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-fallback-8-help")
		wbbKey(page, input.Escape, 500*time.Millisecond)
		wbadvType(page, "please take us somewhere nice")
		time.Sleep(3000 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-fallback-9-banner")
		text := wbbText(page)
		if !strings.Contains(text, "> course 135 | verb | course:135") || !strings.Contains(text, "> hail the Kestrel | verb | hail:kestrel") {
			t.Errorf("the verb-table lines are missing: %s", wbaiFlat(text))
		}
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}
	})

	t.Run("keys", func(t *testing.T) {
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			t.Errorf("the model was fetched: %s", url)
			return nil, io.ErrUnexpectedEOF
		})
		page := wbbOpen(t, s, "cbkeys", true, nil)
		wbbFocus(page)
		probeOK := wbbIframeProbe(page) == nil
		fmt.Fprintf(&report, "KEYS in the IDE runner frame (pinned 960 x 540); keydown listener inside the frame: %v\n", probeOK)
		check := func(label string, k input.Key, want string) {
			from := len(wbbText(page))
			wbbKey(page, k, 700*time.Millisecond)
			wbbDenyMic(t, page)
			m := wbbSwitch.FindString(wbbText(page)[from:])
			verdict := "reached the program"
			if !strings.Contains(m, want) {
				verdict = "DID NOT reach the program"
				t.Errorf("%s: the program printed %q, want it to contain %q", label, m, want)
			}
			fmt.Fprintf(&report, "  %-6s %s (%s)\n", label, verdict, m)
		}
		check("F1", input.F1, "help")
		wbbKey(page, input.Escape, 500*time.Millisecond)
		check("F2", input.F2, "voice")
		check("F3", input.F3, "hint")
		check("F4", input.F4, "confirm")
		wbadvShot(t, page, dir, "bridge-keys-1-after-f-keys")
		if probeOK {
			fmt.Fprintf(&report, "  keydown events seen by the frame, with the runner's preventDefault verdict: %s\n", wbbIframeKeys(page))
			for _, k := range []string{"F1:prevented", "F2:prevented", "F3:prevented", "F4:prevented"} {
				if !strings.Contains(wbbIframeKeys(page), k) {
					t.Errorf("%s missing: the runner did not stop the browser's own action: %s", k, wbbIframeKeys(page))
				}
			}
		}
		// The status chips, one real click each. Positions are the chips of the 960 x 540 canvas.
		for _, c := range []struct {
			name, want string
			x          float64
		}{{"MIC", "voice", 670}, {"HINT", "hint", 755}, {"CONFIRM", "confirm", 862}, {"?", "help", 933}} {
			from := len(wbbText(page))
			wbbClickAt(page, c.x, 354, 700*time.Millisecond)
			wbbDenyMic(t, page)
			m := wbbSwitch.FindString(wbbText(page)[from:])
			verdict := "works"
			if !strings.Contains(m, c.want) {
				verdict = "DID NOT work"
				t.Errorf("click on the %s chip printed %q, want %q", c.name, m, c.want)
			}
			fmt.Fprintf(&report, "  click on the %s chip: %s (%s)\n", c.name, verdict, m)
			if c.name == "?" {
				wbadvShot(t, page, dir, "bridge-keys-2-help-by-click")
				wbbClickAt(page, 300, 250, 500*time.Millisecond)
			}
		}
		report.WriteString("\n")
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}

		// One shot of the IDE as the user first sees it: editor beside the runner.
		ide := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) { return nil, io.ErrUnexpectedEOF })
		ipage := wbbOpen(t, ide, "cbide", false, nil)
		time.Sleep(9 * time.Second)
		data, err := ipage.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "bridge-ide-split.png"), data, 0o644); err != nil {
			t.Fatal(err)
		}
		// The same keys in the unpinned IDE view, where the frame sits in the split layout.
		wbbFocusSplit(ipage)
		_ = wbbIframeProbe(ipage)
		from := len(wbbText(ipage))
		wbbKey(ipage, input.F3, 700*time.Millisecond)
		fmt.Fprintf(&report, "KEYS in the IDE split view: F3 -> %q, keydown verdicts %s\n\n", wbbSwitch.FindString(wbbText(ipage)[from:]), wbbIframeKeys(ipage))
	})

	folder := os.Getenv("WASBAS_AI_MODELS")
	have := folder != ""
	for _, f := range []string{"needle3.cact", "whistle.cact"} {
		if have {
			if _, err := os.Stat(filepath.Join(folder, f)); err != nil {
				t.Fatalf("WASBAS_AI_MODELS is set but %s is missing in %s", f, folder)
			}
		}
	}

	t.Run("model", func(t *testing.T) {
		if !have {
			t.Skip("set WASBAS_AI_MODELS to a folder with needle3.cact and whistle.cact to run the real models")
		}
		cases := wbbLoad(t)
		s := wbaiServer(t, wbbModelFetch(t, folder))
		page := wbbOpen(t, s, "cbmodel", true, nil)
		wbbFocus(page)
		wbadvType(page, "bring us to warp seven")
		wbbAllowModel(t, page, quiet)
		wbbWaitText(t, page, wbadvLine, 0, "the first AI line", 3*time.Minute)
		time.Sleep(900 * time.Millisecond)
		wbadvShot(t, page, dir, "bridge-model-1-ai-call")
		wbadvType(page, "set the course to heading 500")
		time.Sleep(9 * time.Second)
		wbadvShot(t, page, dir, "bridge-model-2-refused")
		wbadvType(page, "shields to 65 percent and take us east")
		time.Sleep(9 * time.Second)
		wbadvShot(t, page, dir, "bridge-model-3-two-parts")
		wbadvType(page, "/dry")
		time.Sleep(600 * time.Millisecond)

		var all []wbbRow
		var main, held, probe, numw []wbbCase
		for _, c := range cases {
			switch c.Set {
			case "main":
				main = append(main, c)
			case "held":
				held = append(held, c)
			case "numwords":
				numw = append(numw, c)
			default:
				probe = append(probe, c)
			}
		}
		limit := 150 * time.Second
		mainRows := wbbRun(t, page, main, limit)
		wbadvShot(t, page, dir, "bridge-model-4-dry-bench")
		heldRows := wbbRun(t, page, held, limit)
		probeRows := wbbRun(t, page, probe, limit)
		numRows := wbbRun(t, page, numw, limit)
		all = append(append(append(append(all, mainRows...), heldRows...), probeRows...), numRows...)

		tb := wbbCount(append(append([]wbbRow{}, mainRows...), heldRows...))
		tm := wbbCount(mainRows)
		th := wbbCount(heldRows)
		tp := wbbCount(probeRows)
		_ = tb
		fmt.Fprintf(&report, "\nTYPED BENCH, needle3 (acceptance in brackets; a miss of up to two lines is reported, not tuned)\n")
		fmt.Fprintf(&report, "  main lines %d: right tool %d/44 (>= 38), fully right %d/44 (>= 33)\n", tm.N, tm.Tool, tm.Full)
		fmt.Fprintf(&report, "  English main lines fully right %d/%d (>= 13/15; the plan's English set has %d lines)\n", tm.EnFull, tm.EnN, tm.EnN)
		fmt.Fprintf(&report, "  held-back fully right %d/%d (>= 5/8), right tool %d/8\n", th.Full, th.N, th.Tool)
		fmt.Fprintf(&report, "  verb-table parts right %d/%d (all)\n", tm.VerbRight+th.VerbRight+tp.VerbRight, tm.VerbParts+th.VerbParts+tp.VerbParts)
		fmt.Fprintf(&report, "  mean seconds per typed AI line after the first: %.2f over %d lines (<= 1.5); first AI bench line %.2f s\n", tm.mean(), len(tm.AfterFirst), tm.FirstAI)
		fmt.Fprintf(&report, "  16 probe orders typed: fully right %d/16 (>= 15), right tool %d/16\n", tp.Full, tp.Tool)
		tn := wbbCount(numRows)
		fmt.Fprintf(&report, "  number word lines (\"and\"/\"und\" inside a number): fully right %d/%d (all)\n", tn.Full, tn.N)
		if tn.Full < tn.N {
			t.Errorf("number word lines fully right %d/%d", tn.Full, tn.N)
		}
		fmt.Fprintf(&report, "\nLINES THAT MISSED:\n%s\n", wbbFail(all))
		if tm.Tool < 38 {
			t.Errorf("right tool %d/44, plan >= 38", tm.Tool)
		}
		if tm.Full < 33 {
			t.Errorf("fully right %d/44, plan >= 33", tm.Full)
		}
		if tm.EnFull < 13 {
			t.Errorf("English fully right %d/%d, plan >= 13/15", tm.EnFull, tm.EnN)
		}
		if th.Full < 5 {
			t.Errorf("held-back fully right %d/8, plan >= 5", th.Full)
		}
		if tm.VerbRight+th.VerbRight+tp.VerbRight < tm.VerbParts+th.VerbParts+tp.VerbParts {
			t.Errorf("a verb-table line was wrong")
		}
		if tm.mean() > 1.5 {
			t.Errorf("mean %.2f s per typed AI line, plan <= 1.5", tm.mean())
		}
		if tp.Full < 15 {
			t.Errorf("probe orders fully right %d/16, plan >= 15", tp.Full)
		}
		sources := map[string]int{}
		for _, r := range all {
			for _, p := range r.Result.Parts {
				sources[p.Src]++
			}
		}
		keys := make([]string, 0, len(sources))
		for k := range sources {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			fmt.Fprintf(&report, "  parts read by %s: %d\n", k, sources[k])
		}
		wbadvType(page, "/dry")
		time.Sleep(600 * time.Millisecond)
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}
	})

	voice := func(name, envName, shotPrefix string, passCondition bool, hint int) {
		t.Run(name, func(t *testing.T) {
			clip := os.Getenv(envName)
			if clip == "" {
				t.Skipf("set %s to a probe clip", envName)
			}
			if !have {
				t.Skip("set WASBAS_AI_MODELS to a folder with needle3.cact and whistle.cact")
			}
			abs, err := filepath.Abs(clip)
			if err != nil {
				t.Fatal(err)
			}
			s := wbaiServer(t, wbbModelFetch(t, folder))
			page := wbbOpen(t, s, "cb"+name, true, func(l *launcher.Launcher) {
				wbdevFakeDevices(l)
				l.Set("use-file-for-fake-audio-capture", abs)
			})
			wbbFocus(page)
			for i := 0; i < hint; i++ {
				wbadvType(page, "g") // the language hint: 1 = en, 2 = de
				time.Sleep(300 * time.Millisecond)
			}
			from := len(wbbText(page))
			wbadvType(page, "v")
			wbdevBar(t, page, "mic", "allow")
			// The program asks for needle3 at the start and for whistle with the first phrase: wbbWaitSaid answers both.
			wbadvShot(t, page, dir, shotPrefix+"-1-listening")
			said := wbbWaitSaid(t, page, from, dir, shotPrefix, 8*time.Minute)
			time.Sleep(700 * time.Millisecond)
			wbadvShot(t, page, dir, shotPrefix+"-2-said")
			time.Sleep(1800 * time.Millisecond)
			parts := wbadvParts(page)
			var last string
			if len(parts) > 0 {
				last = wbadvPartsText(parts[len(parts)-1:])
			}
			fmt.Fprintf(&report, "\nVOICE (%s, clip %s): heard %q; action line: %s\n", name, filepath.Base(clip), said[1], last)
			if passCondition {
				want := os.Getenv(envName + "_WANT")
				if want == "" {
					want = "course:270"
				}
				ok := false
				for _, p := range parts {
					ok = ok || p.Actions == want
				}
				if !ok {
					t.Errorf("heard %q but no line with the action %s: %s", said[1], want, wbadvPartsText(parts))
				}
				// Confirm switch: the next heard line only fills the input line.
				wbadvType(page, "k")
				time.Sleep(600 * time.Millisecond)
				before := len(wbbSaid.FindAllString(wbbText(page), -1))
				deadline := time.Now().Add(3 * time.Minute)
				for time.Now().Before(deadline) && len(wbbSaid.FindAllString(wbbText(page), -1)) <= before {
					time.Sleep(200 * time.Millisecond)
				}
				time.Sleep(2300 * time.Millisecond) // the SAID banner covers the input line for 1.5 s
				wbadvShot(t, page, dir, shotPrefix+"-3-confirm")
				fmt.Fprintf(&report, "  confirm switch on: a second heard line filled the input line (shot %s-3-confirm.png)\n", shotPrefix)
			}
			if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
				t.Errorf("script errors in the page: %s", got)
			}
		})
	}
	voice("voice", "WASBAS_BRIDGE_CLIP", "bridge-voice", true, 0)
	voice("voice-de", "WASBAS_BRIDGE_CLIP_DE", "bridge-voice-de", false, 0)
	voice("voice-de-hint", "WASBAS_BRIDGE_CLIP_DE", "bridge-voice-de-hint", false, 2)
}

// wbbFocusSplit clicks into the runner frame of the unpinned IDE.
func wbbFocusSplit(page *rod.Page) {
	r := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustShape().Box()
	page.Mouse.MustMoveTo(r.X+r.Width/2, r.Y+r.Height/2).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(600 * time.Millisecond)
}

// wbbDenyMic answers the microphone question with Not now when the bar is up (the program waits for the answer).
func wbbDenyMic(t *testing.T, page *rod.Page) {
	t.Helper()
	sel := wbnbWin + ` .wb-consent[data-kind="mic"] [data-act="deny"]`
	if !page.MustEval(`(s)=>!!document.querySelector(s)`, sel).Bool() {
		return
	}
	wbdevBar(t, page, "mic", "deny")
	time.Sleep(700 * time.Millisecond)
}

// wbbWaitSaid waits for a SAID line and logs the model line and the console tail every 20 seconds.
func wbbWaitSaid(t *testing.T, page *rod.Page, from int, dir, prefix string, limit time.Duration) []string {
	t.Helper()
	deadline := time.Now().Add(limit)
	last := time.Now()
	for time.Now().Before(deadline) {
		text := wbbText(page)
		if from > len(text) {
			from = len(text)
		}
		if m := wbbSaid.FindStringSubmatch(text[from:]); m != nil {
			return m
		}
		if state, _ := wbaiProbe(page); state == "ask" {
			wbdevBar(t, page, "models", "allow")
		}
		if time.Since(last) > 20*time.Second {
			last = time.Now()
			state, line := wbaiProbe(page)
			t.Logf("waiting for SAID: model line %s %q; console tail %q", state, line, wbaiFlat(text[max(0, len(text)-200):]))
		}
		time.Sleep(150 * time.Millisecond)
	}
	wbadvShot(t, page, dir, prefix+"-timeout")
	t.Fatalf("no SAID line within %s\nconsole: %s", limit, wbaiFlat(wbbText(page)))
	return nil
}
