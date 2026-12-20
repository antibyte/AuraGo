package server

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
)

// wbaiAskDeclineProgram asks for the model, then tries a text job without it.
const wbaiAskDeclineProgram = `Print AiWait()
Print AiReady()
Try
    Dim v() As Single = Embed("x")
    Print "no error"
Catch e As RuntimeError
    Print e.Number
End Try
Sleep 1500
`

const wbaiFailedProgram = `Try
    Dim v() As Single = Embed("x")
    Print "no error"
Catch e As RuntimeError
    Print e.Number
End Try
Print AiWait()
Sleep 1500
`

// wbaiQ1Program is Q1 of the plan (H25): one Tool Sub with a range, understood from a short English request.
const wbaiQ1Program = `' Sets how bright the lights of a room are.
' room: the room
' brightness [0 To 100]: percent
Tool Sub SetLights(room As String, brightness As Integer)
    Print "lights " & room & " " & brightness
End Sub

Print AiWait()
Sleep 1500
Dim u As Understanding = Understand("dim the living room to 30", SetLights)
Print "CALLS " & u.Calls.Count
If u.Calls.Count > 0 Then Print "CALL " & u.Calls.Item(0).Name & "|" & u.Calls.Item(0).Arguments
Print "REASON [" & u.Reason & "]"
`

// wbaiShots saves a screenshot of the IDE the first time a state of the model line is seen (WASBAS_SHOTS_DIR).
type wbaiShots struct {
	dir  string
	seen map[string]bool
}

func (s *wbaiShots) take(t *testing.T, page *rod.Page, state string) {
	t.Helper()
	if s.dir == "" || s.seen[state] {
		return
	}
	s.seen[state] = true
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		t.Fatal(err)
	}
	data, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
	if err != nil {
		t.Fatalf("screenshot %s: %v", state, err)
	}
	if err := os.WriteFile(filepath.Join(s.dir, "ai-line-"+state+".png"), data, 0o644); err != nil {
		t.Fatal(err)
	}
}

var wbaiPercent = regexp.MustCompile(`(\d+)\s*%`)

// wbaiProbe returns "state|text" of the model line; the ask is the consent bar and reads as state "ask".
func wbaiProbe(page *rod.Page) (string, string) {
	var raw string
	_ = rod.Try(func() {
		raw = page.Timeout(10*time.Second).MustEval(`(win)=>{const w=document.querySelector(win);if(!w)return '|';if(w.querySelector('.wb-consent[data-kind="models"]'))return 'ask|';const c=w.querySelector('.wb-model-status');return c&&!c.hidden?(c.dataset.state||'')+'|'+c.textContent:'|';}`, wbnbWin).String()
	})
	state, text, _ := strings.Cut(raw, "|")
	return state, text
}

// wbaiWatch polls the model line every 40 ms, takes a shot of each new state and returns when until is true.
func wbaiWatch(t *testing.T, page *rod.Page, shots *wbaiShots, step string, limit time.Duration, until func(state, text string) bool) (string, string) {
	t.Helper()
	deadline := time.Now().Add(limit)
	for time.Now().Before(deadline) {
		state, text := wbaiProbe(page)
		if state != "" {
			if state != "progress" {
				shots.take(t, page, state)
			} else if m := wbaiPercent.FindStringSubmatch(text); m != nil && m[1] != "0" {
				shots.take(t, page, state)
			}
		}
		if until(state, text) {
			return state, text
		}
		time.Sleep(40 * time.Millisecond)
	}
	t.Fatalf("step %q did not happen within %s\nstate: %s", step, limit, wbnbDump(page))
	return "", ""
}

// wbaiOpen writes the project, opens it and installs a recorder on the model line before the run starts. The
// recorder logs every change of the line with the width of the chip and the height of the toolbar.
func wbaiOpen(t *testing.T, s *Server, name, program string) *rod.Page {
	t.Helper()
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	for file, data := range map[string]string{"wasbas.json": wbnbManifest, "src/main.bas": program} {
		path := filepath.Join(dir, filepath.FromSlash(file))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPage(t, s)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	page.MustEval(`(win)=>{const w=document.querySelector(win);const c=w.querySelector('.wb-model-status');const bar=w.querySelector('.wb-toolbar');window.__line=[];if(!c)throw new Error('no model line');const log=()=>__line.push([c.hidden?'':(c.dataset.state||''),c.textContent,c.hidden?0:c.offsetWidth,bar.offsetHeight]);new MutationObserver(log).observe(c,{attributes:true,childList:true,characterData:true,subtree:true});}`, wbnbWin)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	return page
}

type wbaiEntry struct {
	State string
	Text  string
	Width int
	Bar   int
}

func wbaiLog(t *testing.T, page *rod.Page) []wbaiEntry {
	t.Helper()
	raw := page.MustEval(`()=>JSON.stringify(window.__line)`).String()
	var rows [][]any
	if err := json.Unmarshal([]byte(raw), &rows); err != nil {
		t.Fatalf("model line log %q: %v", raw, err)
	}
	out := make([]wbaiEntry, 0, len(rows))
	for _, r := range rows {
		out = append(out, wbaiEntry{State: r[0].(string), Text: r[1].(string), Width: int(r[2].(float64)), Bar: int(r[3].(float64))})
	}
	return out
}

// wbaiNoJump checks that neither the chip width nor the toolbar height changed while the line went through its states.
func wbaiNoJump(t *testing.T, log []wbaiEntry) {
	t.Helper()
	width, bar := 0, 0
	for _, e := range log {
		if e.Width != 0 {
			if width == 0 {
				width = e.Width
			} else if e.Width != width {
				t.Errorf("the chip width changed from %d to %d at state %q (%q)", width, e.Width, e.State, e.Text)
			}
		}
		if e.State == "" {
			continue
		}
		if bar == 0 {
			bar = e.Bar
		} else if e.Bar != bar {
			t.Errorf("the toolbar height changed from %d to %d at state %q (%q)", bar, e.Bar, e.State, e.Text)
		}
	}
}

func wbaiStates(log []wbaiEntry) string {
	var seq []string
	for _, e := range log {
		if e.State != "" && (len(seq) == 0 || seq[len(seq)-1] != e.State) {
			seq = append(seq, e.State)
		}
	}
	return strings.Join(seq, ",")
}

// wbaiOutput waits until the seq-th run has ended and returns the console text.
func wbaiOutput(t *testing.T, page *rod.Page, seq int) string {
	t.Helper()
	wbnbWait(t, page, "the program finishes", `()=>{const r=document.querySelector(`+wbnbJS(wbnbRoot)+`);return r?.dataset.runState==='idle'&&Number(r.dataset.exitSeq)>=`+strconv.Itoa(seq)+`;}`)
	return page.MustEval(`(sel)=>document.querySelector(sel)?.innerText||''`, wbnbWin+` [data-wb="console-out"]`).String()
}

func wbaiFlat(s string) string {
	return strings.Join(strings.Fields(strings.ReplaceAll(s, "\n", " / ")), " ")
}

// wbaiServer is a desktop server with a fresh data directory, network permission and a model fetcher.
func wbaiServer(t *testing.T, fetch func(ctx context.Context, url string) (io.ReadCloser, error)) *Server {
	t.Helper()
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	s.Cfg.Agent.AllowNetworkRequests = true
	s.wasbasModelFetch = fetch
	return s
}

// wbaiSlowFile streams a local file in chunks of 4 MiB with a pause after each chunk.
type wbaiSlowFile struct {
	f     *os.File
	chunk int64
	read  int64
	pause time.Duration
}

func (w *wbaiSlowFile) Read(p []byte) (int, error) {
	if w.read >= w.chunk {
		w.read = 0
		time.Sleep(w.pause)
	}
	if rest := w.chunk - w.read; int64(len(p)) > rest {
		p = p[:rest]
	}
	n, err := w.f.Read(p)
	w.read += int64(n)
	return n, err
}

func (w *wbaiSlowFile) Close() error { return w.f.Close() }

type wbaiReference struct {
	Anchors []struct {
		Text string `json:"text"`
		Dim  int    `json:"dim"`
		B64  string `json:"b64"`
	} `json:"anchors"`
}

func wbaiReferenceVectors(t *testing.T) ([]string, [][]float64) {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "wasbas", "testdata", "ai", "reference.json"))
	if err != nil {
		t.Fatal(err)
	}
	var ref wbaiReference
	if err := json.Unmarshal(data, &ref); err != nil {
		t.Fatal(err)
	}
	var texts []string
	var vecs [][]float64
	for _, a := range ref.Anchors {
		raw, err := base64.StdEncoding.DecodeString(a.B64)
		if err != nil || len(raw) != 4*a.Dim {
			t.Fatalf("anchor %q: %d bytes for dim %d: %v", a.Text, len(raw), a.Dim, err)
		}
		v := make([]float64, a.Dim)
		for i := range v {
			v[i] = float64(math.Float32frombits(uint32(raw[4*i]) | uint32(raw[4*i+1])<<8 | uint32(raw[4*i+2])<<16 | uint32(raw[4*i+3])<<24))
		}
		texts = append(texts, a.Text)
		vecs = append(vecs, v)
	}
	return texts, vecs
}

// wbaiAnchorProgram starts the embed jobs of texts[from:to], then prints each vector as 48 lines of 64 values. The
// console keeps 200000 characters, which is about three vectors, so the six anchors take two runs.
func wbaiAnchorProgram(texts []string, from, to int) string {
	var b strings.Builder
	b.WriteString("Print AiWait()\nSleep 1500\n")
	for i := from; i < to; i++ {
		fmt.Fprintf(&b, "Dim j%d As Job(Of Single()) = StartEmbed(%q)\n", i, texts[i])
	}
	for i := from; i < to; i++ {
		fmt.Fprintf(&b, "Print \"V%d\"\nDim v%d() As Single = j%d.Result\nPrint \"N\" & (UBound(v%d) + 1)\nPrintVec v%d\n", i, i, i, i, i)
	}
	b.WriteString("Sub PrintVec(v() As Single)\n    Dim r, c As Integer\n    For r = 0 To 47\n        Dim s As String = \"\"\n        For c = 0 To 63\n            If c > 0 Then s = s & \" \"\n            s = s & v(r * 64 + c)\n        Next\n        Print s\n    Next\nEnd Sub\n")
	return b.String()
}

func wbaiCosine(a, b []float64) float64 {
	var dot, na, nb float64
	for i := range a {
		dot += a[i] * b[i]
		na += a[i] * a[i]
		nb += b[i] * b[i]
	}
	return dot / (math.Sqrt(na) * math.Sqrt(nb))
}

// TestWasBasAIBrowser runs the real IDE and runner in Chrome against the model line: ask and decline, a failed
// download, and (with WASBAS_AI_MODELS set to a folder with needle3.cact) the real model: progress, ready, Q1 and the
// six anchor embeddings. Nothing is downloaded: the test seam of the model store streams the local file. With
// WASBAS_SHOTS_DIR set, a screenshot of each state of the line is saved as ai-line-<state>.png. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server/... -count=1 -timeout 30m -run TestWasBasAIBrowser -v
func TestWasBasAIBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas AI browser test")
	}
	shots := &wbaiShots{dir: os.Getenv("WASBAS_SHOTS_DIR"), seen: map[string]bool{}}

	t.Run("gguf", func(t *testing.T) {
		s := wbaiServer(t, func(context.Context, string) (io.ReadCloser, error) {
			t.Error("GGUF must not use the server model store")
			return nil, io.ErrUnexpectedEOF
		})
		const program = `If LlmLoad() Then
    Print LlmBackend()
    Print LlmGenerate("What is the capital of Germany?", 32, 0, "Answer briefly.")
    LlmUnload
Else
    Print LlmError()
End If`
		page := wbaiOpen(t, s, "localgguf", program)
		waitForPicker := func() *rod.Element {
			t.Helper()
			wbaiWatch(t, page, shots, "GGUF source picker", time.Minute, func(state, _ string) bool { return state == "ask" })
			bar := page.MustElement(wbnbWin + ` .wb-consent[data-kind="models"]`)
			if !strings.Contains(bar.MustText(), "LFM3-1.7B-Q4_K_M.gguf") {
				t.Fatal("expected pinned GGUF name in the download question")
			}
			return bar.MustElement(`input[accept=".gguf"]`)
		}
		waitForPicker()
		wbdevBar(t, page, "models", "deny")
		if out := wbaiOutput(t, page, 1); !strings.Contains(out, "declined") {
			t.Fatalf("declined GGUF output = %q", out)
		}
		invalid := filepath.Join(t.TempDir(), "invalid.gguf")
		if err := os.WriteFile(invalid, make([]byte, 32), 0o600); err != nil {
			t.Fatal(err)
		}
		wbnbClick(t, page, "restart after declining", wbnbWin+` [data-wb="run"]`)
		waitForPicker().MustSetFiles(invalid)
		if out := wbaiOutput(t, page, 2); !strings.Contains(out, "invalid GGUF") {
			t.Fatalf("invalid GGUF output = %q", out)
		}
		// Optional real-model acceptance. Never trigger a download in browser CI.
		if path := os.Getenv("WASBAS_GGUF_TEST_MODEL"); path != "" {
			wbnbClick(t, page, "restart with local weights", wbnbWin+` [data-wb="run"]`)
			waitForPicker().MustSetFiles(path)
			wbaiWatch(t, page, shots, "GGUF completion", 2*time.Minute, func(state, _ string) bool { return state == "" })
			out := wbaiOutput(t, page, 3)
			if (!strings.Contains(out, "WebGPU") && !strings.Contains(out, "WASM")) || !strings.Contains(out, "Berlin") {
				t.Fatalf("unexpected local GGUF output = %q", out)
			}
			t.Logf("GGUF browser result: %s", wbaiFlat(out))
		}
	})

	t.Run("ask-decline", func(t *testing.T) {
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			t.Errorf("the model was fetched after Not now: %s", url)
			return nil, io.ErrUnexpectedEOF
		})
		page := wbaiOpen(t, s, "aidecline", wbaiAskDeclineProgram)
		wbaiWatch(t, page, shots, "the ask appears", 60*time.Second, func(state, _ string) bool { return state == "ask" })
		text := page.MustEval(`(win)=>document.querySelector(win+' .wb-consent[data-kind="models"]').innerText`, wbnbWin).String()
		buttons := page.MustEval(`(win)=>document.querySelectorAll(win+' .wb-consent[data-kind="models"] button').length`, wbnbWin).Int()
		if !strings.Contains(text, "needle3") || buttons != 2 {
			t.Fatalf("ask text = %q with %d buttons, want it to name needle3 and have two buttons", text, buttons)
		}
		if act := page.MustEval(`()=>document.activeElement?.dataset?.act||''`).String(); act != "deny" {
			t.Fatalf("the focus is on %q when the question appears, want the Not now button", act)
		}
		wbdevBar(t, page, "models", "deny")
		wbaiWatch(t, page, shots, "the line shows declined", 60*time.Second, func(state, _ string) bool { return state == "declined" })
		out := wbaiFlat(wbaiOutput(t, page, 1))
		if want := "False / False / 92"; !strings.Contains(out, want) {
			t.Fatalf("console output = %q, want it to contain %q\nstate: %s", out, want, wbnbDump(page))
		}
		if states := wbaiStates(wbaiLog(t, page)); states != "declined" {
			t.Fatalf("the model line went through %q, want declined", states)
		}
		// A decline holds for the run only: run again and the question comes back; stop while it is open, run
		// again, and it comes back once more.
		wbnbWait(t, page, "the first run ended", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
		wbnbClick(t, page, "run again after the decline", wbnbWin+` [data-wb="run"]`)
		wbaiWatch(t, page, shots, "the question comes back after a decline", 60*time.Second, func(state, _ string) bool { return state == "ask" })
		wbnbClick(t, page, "stop while the question is open", wbnbWin+` [data-wb="stop"]`)
		wbnbWait(t, page, "stopped with the question open", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
		if page.MustEval(`(win)=>!!document.querySelector(win+' .wb-consent[data-kind="models"]')`, wbnbWin).Bool() {
			t.Fatalf("the question is still open after Stop\nstate: %s", wbnbDump(page))
		}
		wbnbClick(t, page, "run again after the stop", wbnbWin+` [data-wb="run"]`)
		wbaiWatch(t, page, shots, "the question comes back after a stop", 60*time.Second, func(state, _ string) bool { return state == "ask" })
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Fatalf("script errors in the page: %s", got)
		}
	})

	t.Run("failed", func(t *testing.T) {
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			return io.NopCloser(strings.NewReader(strings.Repeat("\x00", 1024))), nil
		})
		page := wbaiOpen(t, s, "aifailed", wbaiFailedProgram)
		wbaiWatch(t, page, shots, "the ask appears", 60*time.Second, func(state, _ string) bool { return state == "ask" })
		wbdevBar(t, page, "models", "allow")
		wbaiWatch(t, page, shots, "the line shows failed", 90*time.Second, func(state, _ string) bool { return state == "failed" })
		out := wbaiFlat(wbaiOutput(t, page, 1))
		if !strings.Contains(out, "False") {
			t.Fatalf("console output = %q, want it to contain False\nstate: %s", out, wbnbDump(page))
		}
		if states := wbaiStates(wbaiLog(t, page)); !strings.HasSuffix(states, "failed") {
			t.Fatalf("the model line went through %q, want it to end with failed", states)
		}
	})

	t.Run("ready", func(t *testing.T) {
		folder := os.Getenv("WASBAS_AI_MODELS")
		if folder == "" {
			t.Skip("set WASBAS_AI_MODELS to a folder with needle3.cact to run the real model")
		}
		weights := filepath.Join(folder, "needle3.cact")
		if _, err := os.Stat(weights); err != nil {
			t.Skipf("no weights: %v", err)
		}
		texts, refs := wbaiReferenceVectors(t)
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			f, err := os.Open(weights)
			if err != nil {
				return nil, err
			}
			return &wbaiSlowFile{f: f, chunk: 4 << 20, pause: 50 * time.Millisecond}, nil
		})
		page := wbaiOpen(t, s, "aiready", wbaiQ1Program)
		wbaiWatch(t, page, shots, "the ask appears", 60*time.Second, func(state, _ string) bool { return state == "ask" })
		download := time.Now()
		wbdevBar(t, page, "models", "allow")
		wbaiWatch(t, page, shots, "the line shows ready", 8*time.Minute, func(state, _ string) bool { return state == "ready" || state == "failed" })
		ready := time.Since(download)
		out1 := wbaiOutput(t, page, 1)
		q1 := time.Since(download)
		t.Logf("timing: download, verify and engine start to ready %s; Q1 run finished %s after the click", ready.Round(time.Millisecond), q1.Round(time.Millisecond))
		log := wbaiLog(t, page)
		progress := false
		for _, e := range log {
			if e.State == "progress" {
				if m := wbaiPercent.FindStringSubmatch(e.Text); m != nil && m[1] != "0" {
					progress = true
				}
			}
		}
		if !progress {
			t.Errorf("the line never showed a progress percent above 0; states: %s", wbaiStates(log))
		}
		flat := wbaiFlat(out1)
		if !strings.Contains(flat, "CALL SetLights|") {
			t.Fatalf("Q1 was not understood (no call to SetLights): %q\nstate: %s", flat, wbnbDump(page))
		}
		for _, want := range []string{"CALL SetLights|", `room = "living room"`, "brightness = 30"} {
			if !strings.Contains(flat, want) {
				t.Errorf("Q1 output = %q, want it to contain %q", flat, want)
			}
		}

		// Runs 2 and 3: the six anchors, three per run (the console keeps 200000 characters).
		vecs := make([][]float64, len(texts))
		for run, from := range []int{0, 3} {
			before := len(wbaiLog(t, page))
			wbnbSetText(t, page, "the anchor program", wbaiAnchorProgram(texts, from, from+3))
			start := time.Now()
			wbnbClick(t, page, "the run button is ready again", wbnbWin+` [data-wb="run"]`)
			wbaiWatch(t, page, shots, "the line shows working", 8*time.Minute, func(state, _ string) bool { return state == "working" })
			out := wbaiOutput(t, page, run+2)
			t.Logf("timing: anchor run %d (engine start, three embeds, print) %s", run+1, time.Since(start).Round(time.Millisecond))
			log := wbaiLog(t, page)
			if !strings.Contains(","+wbaiStates(log[before:])+",", ",working,") {
				t.Errorf("the line never showed working during anchor run %d; states: %s", run+1, wbaiStates(log[before:]))
			}
			for i, v := range wbaiParseVectors(t, out, len(texts)) {
				if len(v) > 0 {
					vecs[i] = v
				}
			}
		}
		log = wbaiLog(t, page)
		t.Logf("states over all runs: %s", wbaiStates(log))
		wbaiNoJump(t, log)
		for i, v := range vecs {
			if len(v) != len(refs[i]) {
				t.Errorf("anchor %d (%q): %d values, want %d", i, texts[i], len(v), len(refs[i]))
				continue
			}
			c := wbaiCosine(v, refs[i])
			t.Logf("anchor %d cosine against the reference: %.7f", i, c)
			if c < 0.99999 {
				t.Errorf("anchor %d (%q): cosine %.7f below 0.99999", i, texts[i], c)
			}
		}
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}
	})
}

// wbaiParseVectors reads "V<i>", "N<count>" and 48 lines of 64 numbers per anchor from the console text.
func wbaiParseVectors(t *testing.T, out string, count int) [][]float64 {
	t.Helper()
	lines := strings.Split(strings.ReplaceAll(out, "\r", ""), "\n")
	vecs := make([][]float64, count)
	cur := -1
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if m := regexp.MustCompile(`^V(\d+)$`).FindStringSubmatch(line); m != nil {
			cur, _ = strconv.Atoi(m[1])
			if cur >= count {
				t.Fatalf("anchor index %d out of range", cur)
			}
			continue
		}
		if cur < 0 || line == "" || strings.HasPrefix(line, "N") {
			continue
		}
		for _, field := range strings.Fields(line) {
			v, err := strconv.ParseFloat(field, 64)
			if err != nil {
				t.Fatalf("anchor %d: bad number %q: %v", cur, field, err)
			}
			vecs[cur] = append(vecs[cur], v)
		}
	}
	return vecs
}
