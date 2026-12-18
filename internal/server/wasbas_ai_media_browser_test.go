package server

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/wasbas/models"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// wbamExitProgram is the exit check of stage 3 (V9): whistle on en5.wav and mirage on the synthetic picture of the
// probe (256 x 256, a red box, otherwise (x, y, (x + y) >> 1)). It prints the fields that the Go side compares.
const wbamExitProgram = `Print AiWait()
Dim snd As Integer = LoadSound("assets/en5.wav")
Dim t0 As Double = Timer
Dim tr As Transcript = Transcribe(snd)
Print "TT|" & Int((Timer - t0) * 1000)
Print "T|" & tr.Text
Print "L|" & tr.Language
Print "WN|" & tr.Words.Count
Dim wd As Word = tr.Words.Item(0)
Print "W0|" & wd.Text & "|" & wd.Start & "|" & wd.Finish
wd = tr.Words.Item(tr.Words.Count - 1)
Print "WL|" & wd.Text & "|" & wd.Start & "|" & wd.Finish

Dim img As Integer = CreateImage(256, 256)
Dim px(255, 255) As Integer
Dim x, y As Integer
For y = 0 To 255
    For x = 0 To 255
        If x >= 64 And x < 192 And y >= 96 And y < 160 Then
            px(y, x) = &HFF0000
        Else
            px(y, x) = x * 65536 + y * 256 + ((x + y) \ 2)
        End If
    Next
Next
SetImagePixels img, px
t0 = Timer
Dim sc As Scene = Describe(img)
Print "TD|" & Int((Timer - t0) * 1000)
Print "ON|" & sc.Objects.Count
Dim o As SceneObject = sc.Objects.Item(0)
Print "O0|" & o.Name & "|" & o.X & "|" & o.Y & "|" & o.Width & "|" & o.Height & "|" & o.Color
Print "B|" & sc.Background
Print "S|" & sc.Style
Print "DONE"
Sleep 1500
`

// wbamAvailProgram asks for the microphone (the device bar), records half a second, understands a request with
// needle3 and then transcribes the clip while whistle is not available.
const wbamAvailProgram = `' Sets how bright the lights of a room are.
' room: the room
' brightness [0 To 100]: percent
Tool Sub SetLights(room As String, brightness As Integer)
    Print "lights " & room & " " & brightness
End Sub

Print "MIC|" & MicRequest()
Dim clip As Integer = MicRecord(0.5)
Print "CLIP|" & (clip <> 0)
Dim u As Understanding = Understand("dim the living room to 30", SetLights)
Print "CALLS|" & u.Calls.Count
If u.Calls.Count > 0 Then Print "CALL|" & u.Calls.Item(0).Name & "|" & u.Calls.Item(0).Arguments
Try
    Dim tr As Transcript = Transcribe(clip)
    Print "TRANSCRIBE|no error"
Catch e As RuntimeError
    Print "TRANSCRIBE|" & e.Number
End Try
Print "READY|" & AiReady()
Sleep 1500
`

// wbamReference holds the canonical outputs of the probe (reference.json, keys en5 and synth).
type wbamReference struct {
	En5 struct {
		Canonical string `json:"canonical"`
	} `json:"en5"`
	Synth struct {
		Canonical string `json:"canonical"`
	} `json:"synth"`
}

type wbamWord struct {
	Word  string  `json:"word"`
	Start float64 `json:"start"`
	End   float64 `json:"end"`
}

type wbamTranscript struct {
	Text     string     `json:"text"`
	Language string     `json:"language"`
	Words    []wbamWord `json:"words"`
}

type wbamScene struct {
	Scene struct {
		Background string `json:"background"`
		Style      string `json:"style"`
	} `json:"scene"`
	Objects []struct {
		Name        string    `json:"name"`
		BBox        []float64 `json:"bbox"`
		Description struct {
			Color any `json:"color"`
		} `json:"description"`
	} `json:"objects"`
}

func wbamLoadReference(t *testing.T) (wbamTranscript, wbamScene) {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "wasbas", "testdata", "ai", "reference.json"))
	if err != nil {
		t.Fatal(err)
	}
	var ref wbamReference
	if err := json.Unmarshal(data, &ref); err != nil {
		t.Fatal(err)
	}
	var tr wbamTranscript
	var sc wbamScene
	if err := json.Unmarshal([]byte(ref.En5.Canonical), &tr); err != nil {
		t.Fatalf("reference en5: %v", err)
	}
	if err := json.Unmarshal([]byte(ref.Synth.Canonical), &sc); err != nil {
		t.Fatalf("reference synth: %v", err)
	}
	return tr, sc
}

// wbamPx is __AiPx of the prelude (V7): Int(g * n / 1000 + 0.5), clamped to 0..n.
func wbamPx(g float64, n int) int {
	v := int(math.Floor(g*float64(n)/1000 + 0.5))
	if v < 0 {
		return 0
	}
	if v > n {
		return n
	}
	return v
}

// wbamFields reads the "key|a|b" lines of the console into a map; the last line of a key wins.
func wbamFields(out string) map[string][]string {
	fields := map[string][]string{}
	for _, line := range strings.Split(strings.ReplaceAll(out, "\r", ""), "\n") {
		parts := strings.Split(strings.TrimRight(line, " "), "|")
		if len(parts) >= 2 {
			fields[parts[0]] = parts[1:]
		}
	}
	return fields
}

// wbamShots saves screenshots of the whole page as aimedia-<name>.png when WASBAS_SHOTS_DIR is set.
type wbamShots struct {
	dir   string
	taken []string
}

func (s *wbamShots) take(t *testing.T, page *rod.Page, name string) {
	t.Helper()
	if s.dir == "" {
		return
	}
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		t.Fatal(err)
	}
	data, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
	if err != nil {
		t.Fatalf("screenshot %s: %v", name, err)
	}
	file := "aimedia-" + name + ".png"
	if err := os.WriteFile(filepath.Join(s.dir, file), data, 0o644); err != nil {
		t.Fatal(err)
	}
	s.taken = append(s.taken, file)
}

// wbamOpen writes the project (with binary assets), installs the model line recorder and a recorder of the raw
// wb:ai-status messages that reach the parent, opens the project and runs it.
func wbamOpen(t *testing.T, s *Server, name, program string, assets map[string][]byte, tune func(*launcher.Launcher)) *rod.Page {
	t.Helper()
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	files := map[string][]byte{"wasbas.json": []byte(wbnbManifest), "src/main.bas": []byte(program)}
	for k, v := range assets {
		files[k] = v
	}
	for file, data := range files {
		path := filepath.Join(dir, filepath.FromSlash(file))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPageWith(t, s, tune)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	page.MustEval(`(win)=>{const w=document.querySelector(win);const c=w.querySelector('.wb-model-status');const bar=w.querySelector('.wb-toolbar');window.__line=[];window.__status=[];if(!c)throw new Error('no model line');const log=()=>__line.push([c.hidden?'':(c.dataset.state||''),c.textContent,c.hidden?0:c.offsetWidth,bar.offsetHeight]);new MutationObserver(log).observe(c,{attributes:true,childList:true,characterData:true,subtree:true});addEventListener('message',e=>{const d=e.data;if(d&&d.type==='wb:ai-status')__status.push([String(d.state),d.name===undefined?'':String(d.name)]);});}`, wbnbWin)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	return page
}

// wbamNetwork records every request of the page that leaves the local test server. It returns the list getter.
func wbamNetwork(page *rod.Page) func() []string {
	var mu sync.Mutex
	var outside []string
	_ = proto.NetworkEnable{}.Call(page)
	go page.EachEvent(func(e *proto.NetworkRequestWillBeSent) {
		u := e.Request.URL
		for _, local := range []string{"data:", "blob:", "about:", "http://127.0.0.1", "http://localhost", "ws://127.0.0.1"} {
			if strings.HasPrefix(u, local) {
				return
			}
		}
		mu.Lock()
		outside = append(outside, u)
		mu.Unlock()
	})()
	return func() []string {
		mu.Lock()
		defer mu.Unlock()
		return append([]string(nil), outside...)
	}
}

// wbamBars lists the consent bars of the IDE window in document order as "kind:text".
func wbamBars(page *rod.Page) []string {
	var raw string
	_ = rod.Try(func() {
		raw = page.Timeout(10*time.Second).MustEval(`(win)=>JSON.stringify([...document.querySelectorAll(win+' .wb-consent')].map(b=>b.dataset.kind+':'+b.innerText.replace(/\s+/g,' ')))`, wbnbWin).String()
	})
	var bars []string
	_ = json.Unmarshal([]byte(raw), &bars)
	return bars
}

// wbamWaitBar waits until a bar of the kind whose text contains want is open and returns its text.
func wbamWaitBar(t *testing.T, page *rod.Page, kind, want string, limit time.Duration) string {
	t.Helper()
	deadline := time.Now().Add(limit)
	for time.Now().Before(deadline) {
		for _, b := range wbamBars(page) {
			if strings.HasPrefix(b, kind+":") && strings.Contains(b, want) {
				return b
			}
		}
		time.Sleep(40 * time.Millisecond)
	}
	t.Fatalf("no %s bar naming %q within %s (bars %q)\nstate: %s", kind, want, limit, wbamBars(page), wbnbDump(page))
	return ""
}

func wbamStatus(t *testing.T, page *rod.Page) [][]string {
	t.Helper()
	var rows [][]string
	if err := json.Unmarshal([]byte(page.MustEval(`()=>JSON.stringify(window.__status)`).String()), &rows); err != nil {
		t.Fatal(err)
	}
	return rows
}

func wbamNoOutside(t *testing.T, outside func() []string) {
	t.Helper()
	for _, u := range outside() {
		t.Errorf("the page requested %s, which is outside the local test server (no network allowed)", u)
	}
}

// TestWasBasAIMediaBrowser is exit criterion 1 (IDE part) of WasBas stage 3 and the J4 and J25 checks: speech and
// vision in the IDE with the real models as WebAssembly. Nothing is downloaded: the model store seam streams the
// local files, and the page must never request anything from another host. Gated by AURAGO_RUN_BROWSER_SMOKE=1, and
// it needs WASBAS_AI_MODELS with needle3.cact, whistle.cact, mirage.cact and en5.wav. With WASBAS_SHOTS_DIR set the
// screenshots are saved as aimedia-<name>.png and the timings as aimedia-measure.txt:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasAIMediaBrowser' -v
func TestWasBasAIMediaBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas speech and vision browser test")
	}
	folder := os.Getenv("WASBAS_AI_MODELS")
	if folder == "" {
		t.Skip("set WASBAS_AI_MODELS to a folder with needle3.cact, whistle.cact, mirage.cact and en5.wav")
	}
	for _, f := range []string{"needle3.cact", "whistle.cact", "mirage.cact", "en5.wav"} {
		if _, err := os.Stat(filepath.Join(folder, f)); err != nil {
			t.Skipf("missing %s: %v", f, err)
		}
	}
	shots := &wbamShots{dir: os.Getenv("WASBAS_SHOTS_DIR")}
	quiet := &wbaiShots{dir: "", seen: map[string]bool{}}
	var measure []string
	defer func() {
		if shots.dir == "" || len(measure) == 0 {
			return
		}
		_ = os.MkdirAll(shots.dir, 0o755)
		_ = os.WriteFile(filepath.Join(shots.dir, "aimedia-measure.txt"), []byte(strings.Join(measure, "\n")+"\n"), 0o644)
	}()

	t.Run("exit", func(t *testing.T) {
		wantT, wantS := wbamLoadReference(t)
		wav, err := os.ReadFile(filepath.Join(folder, "en5.wav"))
		if err != nil {
			t.Fatal(err)
		}
		var mu sync.Mutex
		fetched := map[string]int{}
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			for _, name := range []string{"whistle", "mirage"} {
				m, _ := models.Lookup(name)
				if url == models.URL(m) {
					mu.Lock()
					fetched[name]++
					mu.Unlock()
					f, err := os.Open(filepath.Join(folder, m.File))
					if err != nil {
						return nil, err
					}
					return &wbaiSlowFile{f: f, chunk: 4 << 20, pause: 50 * time.Millisecond}, nil
				}
			}
			t.Errorf("the model store asked for an unexpected address: %s", url)
			return nil, io.ErrUnexpectedEOF
		})
		page := wbamOpen(t, s, "aimedia", wbamExitProgram, map[string][]byte{"assets/en5.wav": wav}, nil)
		outside := wbamNetwork(page)

		// Both questions name their model, in catalogue order: whistle first, then mirage.
		bar := wbamWaitBar(t, page, "models", "whistle", 90*time.Second)
		t.Logf("first question: %s", bar)
		if strings.Contains(bar, "mirage") || strings.Contains(bar, "needle3") {
			t.Errorf("the first question names another model: %q", bar)
		}
		shots.take(t, page, "exit-ask-whistle")
		wbdevBar(t, page, "models", "allow")
		bar = wbamWaitBar(t, page, "models", "mirage", 3*time.Minute)
		t.Logf("second question: %s", bar)
		if strings.Contains(bar, "whistle") || strings.Contains(bar, "needle3") {
			t.Errorf("the second question names another model: %q", bar)
		}
		shots.take(t, page, "exit-ask-mirage")
		wbdevBar(t, page, "models", "allow")
		progress := false
		wbaiWatch(t, page, quiet, "the line shows ready", 10*time.Minute, func(state, text string) bool {
			if state == "progress" {
				if m := wbaiPercent.FindStringSubmatch(text); m != nil && m[1] != "0" {
					progress = true
				}
			}
			return state == "ready" || state == "failed"
		})
		out := wbaiOutput(t, page, 1)
		shots.take(t, page, "exit-ready")
		log := wbaiLog(t, page)
		states := wbaiStates(log)
		t.Logf("states of the model line: %s", states)
		if strings.Contains(states, "failed") || strings.Contains(states, "declined") || !strings.Contains(states, "progress") || !strings.Contains(states, "ready") {
			t.Errorf("the model line went through %q, want progress and ready without failed or declined", states)
		}
		if !progress {
			t.Errorf("the line never showed a progress percent above 0; states: %s", states)
		}
		if fetched["whistle"] != 1 || fetched["mirage"] != 1 || len(fetched) != 2 {
			t.Errorf("models fetched through the seam: %v, want whistle and mirage once each", fetched)
		}

		f := wbamFields(out)
		flat := wbaiFlat(out)
		if len(f["DONE"]) == 0 && !strings.Contains(out, "DONE") {
			t.Fatalf("the program did not reach its end: %q\nstate: %s", flat, wbnbDump(page))
		}
		check := func(key string, got []string, want ...string) {
			if len(got) < len(want) {
				t.Errorf("%s: got %q, want %q", key, got, want)
				return
			}
			for i := range want {
				if got[i] != want[i] {
					t.Errorf("%s field %d = %q, want %q", key, i, got[i], want[i])
				}
			}
		}
		num := func(key string, got []string, i int, want float64) {
			if len(got) <= i {
				t.Errorf("%s: field %d missing in %q", key, i, got)
				return
			}
			v, err := strconv.ParseFloat(got[i], 64)
			if err != nil || math.Abs(v-want) > 1e-6 {
				t.Errorf("%s field %d = %q, want %v", key, i, got[i], want)
			}
		}
		// Transcript (V9): Text, Language, Words.Count, the first and the last word with Start and Finish.
		check("T", f["T"], strings.TrimSpace(wantT.Text))
		check("L", f["L"], wantT.Language)
		check("WN", f["WN"], strconv.Itoa(len(wantT.Words)))
		first, last := wantT.Words[0], wantT.Words[len(wantT.Words)-1]
		check("W0", f["W0"], strings.TrimSpace(first.Word))
		num("W0", f["W0"], 1, first.Start)
		num("W0", f["W0"], 2, first.End)
		check("WL", f["WL"], strings.TrimSpace(last.Word))
		num("WL", f["WL"], 1, last.Start)
		num("WL", f["WL"], 2, last.End)
		// Scene: Objects.Count, the first object (Name, X, Y, Width, Height, Color), Background and Style.
		if len(wantS.Objects) == 0 {
			t.Fatal("the reference scene has no object")
		}
		o := wantS.Objects[0]
		x, y := wbamPx(o.BBox[0], 256), wbamPx(o.BBox[1], 256)
		w, h := wbamPx(o.BBox[2], 256)-x, wbamPx(o.BBox[3], 256)-y
		color, _ := o.Description.Color.(string)
		check("ON", f["ON"], strconv.Itoa(len(wantS.Objects)))
		check("O0", f["O0"], o.Name, strconv.Itoa(x), strconv.Itoa(y), strconv.Itoa(w), strconv.Itoa(h), color)
		check("B", f["B"], wantS.Scene.Background)
		check("S", f["S"], wantS.Scene.Style)
		t.Logf("transcript printed: T=%q L=%q WN=%v W0=%v WL=%v", f["T"], f["L"], f["WN"], f["W0"], f["WL"])
		t.Logf("scene printed: ON=%v O0=%v B=%v S=%v", f["ON"], f["O0"], f["B"], f["S"])
		t.Logf("expected: T=%q L=%q WN=%d W0=%v %v %v WL=%v %v %v", strings.TrimSpace(wantT.Text), wantT.Language, len(wantT.Words), first.Word, first.Start, first.End, last.Word, last.Start, last.End)
		t.Logf("expected: ON=%d O0=%s %d %d %d %d %s B=%s S=%s", len(wantS.Objects), o.Name, x, y, w, h, color, wantS.Scene.Background, wantS.Scene.Style)
		if len(f["TT"]) > 0 && len(f["TD"]) > 0 {
			measure = append(measure, "first transcript ms "+f["TT"][0], "first description ms "+f["TD"][0])
			t.Logf("timing: first transcript %s ms, first description %s ms", f["TT"][0], f["TD"][0])
		}
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}
		wbamNoOutside(t, outside)
	})

	t.Run("consent-and-availability", func(t *testing.T) {
		var mu sync.Mutex
		var fetched []string
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			mu.Lock()
			fetched = append(fetched, url)
			mu.Unlock()
			return nil, io.ErrUnexpectedEOF // no model bytes and no network: the download of whistle fails
		})
		// The test store has needle3 only.
		storeDir := filepath.Join(s.Cfg.Directories.DataDir, "wasbas-models")
		if err := os.MkdirAll(storeDir, 0o755); err != nil {
			t.Fatal(err)
		}
		data, err := os.ReadFile(filepath.Join(folder, "needle3.cact"))
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(storeDir, "needle3.cact"), data, 0o644); err != nil {
			t.Fatal(err)
		}
		page := wbamOpen(t, s, "aimediaavail", wbamAvailProgram, nil, wbdevFakeDevices)
		outside := wbamNetwork(page)

		// Both bars are open at once: the microphone bar and the question for whistle.
		wbamWaitBar(t, page, "mic", "", 90*time.Second)
		wbamWaitBar(t, page, "models", "whistle", 90*time.Second)
		bars := wbamBars(page)
		t.Logf("bars at once: %q", bars)
		if len(bars) != 2 {
			t.Fatalf("%d consent bars are open, want the microphone bar and the whistle question: %q", len(bars), bars)
		}
		shots.take(t, page, "both-bars")
		// The focus is on the declining button of the bar that appeared last (document order).
		focus := page.MustEval(`(win)=>{const bars=[...document.querySelectorAll(win+' .wb-consent')];const last=bars[bars.length-1];const a=document.activeElement;return JSON.stringify({kind:last.dataset.kind,act:a&&a.dataset?a.dataset.act||'':'',inLast:!!(a&&last.contains(a))});}`, wbnbWin).String()
		var fo struct {
			Kind   string `json:"kind"`
			Act    string `json:"act"`
			InLast bool   `json:"inLast"`
		}
		if err := json.Unmarshal([]byte(focus), &fo); err != nil {
			t.Fatal(err)
		}
		t.Logf("last bar %s, focus %+v", fo.Kind, fo)
		if fo.Act != "deny" || !fo.InLast {
			t.Errorf("the focus is %+v, want the declining button of the %s bar, which appeared last", fo, fo.Kind)
		}
		// A trusted click on the device bar answers only that bar.
		wbdevBar(t, page, "mic", "allow")
		deadline := time.Now().Add(20 * time.Second)
		for time.Now().Before(deadline) && len(wbamBars(page)) != 1 {
			time.Sleep(40 * time.Millisecond)
		}
		if bars := wbamBars(page); len(bars) != 1 || !strings.HasPrefix(bars[0], "models:") || !strings.Contains(bars[0], "whistle") {
			t.Fatalf("after the microphone answer the bars are %q, want only the whistle question", bars)
		}
		// Download: the seam fails the fetch, so whistle fails alone.
		wbdevBar(t, page, "models", "allow")
		_, text := wbaiWatch(t, page, quiet, "the line shows failed", 90*time.Second, func(state, _ string) bool { return state == "failed" })
		t.Logf("model line: %q", text)
		if !strings.Contains(text, "whistle") {
			t.Errorf("the failed line is %q, want it to name whistle", text)
		}
		shots.take(t, page, "failed-names-whistle")
		out := wbaiOutput(t, page, 1)
		shots.take(t, page, "text-answers-whistle-failed")
		f := wbamFields(out)
		flat := wbaiFlat(out)
		if got := strings.Join(f["MIC"], ""); got != "True" {
			t.Errorf("MicRequest = %q, want True: %q", got, flat)
		}
		if got := strings.Join(f["CLIP"], ""); got != "True" {
			t.Errorf("MicRecord gave no clip: %q", flat)
		}
		if !strings.Contains(flat, "CALL|SetLights|") || !strings.Contains(flat, "brightness = 30") || !strings.Contains(flat, `room = "living room"`) {
			t.Errorf("Understand (Q1) did not answer while whistle failed: %q\nstate: %s", flat, wbnbDump(page))
		}
		if got := strings.Join(f["TRANSCRIBE"], ""); got != "92" {
			t.Errorf("Transcribe = %q, want error 92: %q", got, flat)
		}
		if got := strings.Join(f["READY"], ""); got != "False" {
			t.Errorf("AiReady = %q, want False while whistle is missing", got)
		}
		// The line stays on the failed state and names whistle; the name of wb:ai-status reached the parent.
		log := wbaiLog(t, page)
		t.Logf("states of the model line: %s", wbaiStates(log))
		final := ""
		for _, e := range log {
			if e.State == "failed" {
				final = e.Text
			}
		}
		if !strings.Contains(final, "whistle") {
			t.Errorf("the failed line is %q, want it to name whistle", final)
		}
		named := false
		for _, st := range wbamStatus(t, page) {
			if st[0] == "failed" && st[1] == "whistle" {
				named = true
			}
		}
		if !named {
			t.Errorf("no wb:ai-status failed with name whistle reached the parent: %v", wbamStatus(t, page))
		}
		mu.Lock()
		urls := append([]string(nil), fetched...)
		mu.Unlock()
		whistle, _ := models.Lookup("whistle")
		if len(urls) != 1 || urls[0] != models.URL(whistle) {
			t.Errorf("model store fetches = %q, want exactly the whistle download that failed", urls)
		}
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}
		wbamNoOutside(t, outside)
		if shots.dir != "" {
			t.Logf("shots: %s", fmt.Sprint(shots.taken))
		}
	})
}
