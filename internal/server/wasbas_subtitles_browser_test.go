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
	"unicode"

	"aurago/internal/wasbas/models"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// wbsubRef is one clip of testdata/wasbas_ai/subtitles_whistle.json: what the probe's whistle run said about the clip.
type wbsubRef struct {
	Lang     string  `json:"lang"`
	Text     string  `json:"text"`
	Detected string  `json:"detected"`
	WER      float64 `json:"wer"`
	WarmMs   float64 `json:"warm_ms"`
}

// wbsubM is one "M <lang> detected=.. words=.. wer=.. ms=.. text=.." line of the M key.
type wbsubM struct {
	Lang, Detected, Text string
	Words                int
	WER, Ms              float64
}

var (
	wbsubMLine       = regexp.MustCompile(`(?m)^M (\w+) detected=(\w+) words=(\d+) wer=([\d.]+) ms=(\d+) text=(.*)$`)
	wbsubMeasureLine = regexp.MustCompile(`(?m)^MEASURE wer_median=([\d.]+) detect=(\d+)/(\d+)\s*$`)
	wbsubTransLine   = regexp.MustCompile(`(?m)^TRANSCRIBE (\w+) ms=(\d+) detected=(\w+) words=(\d+)(?: match=\d+)?(?: text=(.*))?$`)
)

// wbsubOpen writes the Subtitle Studio gallery demo (sources and the seven clips) as a project, opens it in the IDE
// and runs it. With pin the runner frame is fixed at 960 x 540 at the top left, so a clipped shot is the canvas 1:1.
func wbsubOpen(t *testing.T, s *Server, name string, pin bool, tune func(*launcher.Launcher)) *rod.Page {
	t.Helper()
	src := filepath.Join("..", "wasbas", "examples", "subtitles")
	files := map[string][]byte{"wasbas.json": []byte(wbnbManifest)}
	for _, sub := range []string{"", "assets"} {
		entries, err := os.ReadDir(filepath.Join(src, sub))
		if err != nil {
			t.Fatal(err)
		}
		for _, e := range entries {
			ext := filepath.Ext(e.Name())
			if e.IsDir() || (ext != ".bas" && ext != ".wav") {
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

// wbsubClip loads the probe reference of the seven clips.
func wbsubClip(t *testing.T) []wbsubRef {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", "wasbas_ai", "subtitles_whistle.json"))
	if err != nil {
		t.Fatal(err)
	}
	var refs []wbsubRef
	if err := json.Unmarshal(data, &refs); err != nil {
		t.Fatal(err)
	}
	if len(refs) != 7 {
		t.Fatalf("the reference file has %d clips, want 7", len(refs))
	}
	return refs
}

// wbsubFold lower-cases a text and keeps its letters and digits as words, the way the demo folds before it compares.
func wbsubFold(s string) []string {
	return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

// wbsubText reads the console text with the carriage returns taken out.
func wbsubText(page *rod.Page) string {
	return strings.ReplaceAll(wbadvConsole(page), "\r", "")
}

// wbsubWait polls the console from offset on until the pattern matches at least n times.
func wbsubWait(t *testing.T, page *rod.Page, re *regexp.Regexp, from, n int, step string, limit time.Duration) [][]string {
	t.Helper()
	deadline := time.Now().Add(limit)
	for time.Now().Before(deadline) {
		text := wbsubText(page)
		if from > len(text) {
			from = len(text)
		}
		if all := re.FindAllStringSubmatch(text[from:], -1); len(all) >= n {
			return all
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("%s: not seen within %s\nconsole: %s", step, limit, wbaiFlat(wbsubText(page)))
	return nil
}

// wbsubFocus clicks the corner of the canvas so the keys reach the program.
func wbsubFocus(page *rod.Page) {
	r := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustShape().Box()
	page.Mouse.MustMoveTo(r.X+r.Width-6, r.Y+r.Height-6).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(400 * time.Millisecond)
}

func wbsubModelFetch(t *testing.T, folder string) func(ctx context.Context, url string) (io.ReadCloser, error) {
	whistle, _ := models.Lookup("whistle")
	return func(ctx context.Context, url string) (io.ReadCloser, error) {
		if url != models.URL(whistle) {
			t.Errorf("the model store asked for an unexpected address: %s", url)
			return nil, io.ErrUnexpectedEOF
		}
		f, err := os.Open(filepath.Join(folder, whistle.File))
		if err != nil {
			return nil, err
		}
		return &wbaiSlowFile{f: f, chunk: 8 << 20, pause: 40 * time.Millisecond}, nil
	}
}

// TestWasBasSubtitlesShots runs the Subtitle Studio gallery demo in the real IDE and runner in Chrome.
//
//	fallback  the model is declined: shots at the start, mid-word, on the Compare panel and on the help screen.
//	model     whistle is copied into the store through the test seam of the model store: the transcribing shimmer, the
//	          AI track, one shot per colour world, Compare for de and pl, the M key (parity with the probe, language,
//	          wer, time per clip), the microphone step with Chrome's fake capture fed with clip-en.wav, and one IDE shot.
//
// measure.txt goes to WASBAS_SHOTS_DIR. Gated by AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SHOTS_DIR; the model part also
// needs WASBAS_AI_MODELS with whistle.cact:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=<shots-dir> WASBAS_AI_MODELS=<models-dir> go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasSubtitlesShots'
func TestWasBasSubtitlesShots(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas Subtitle Studio browser test")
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
		page := wbsubOpen(t, s, "subfallback", true, nil)
		wbnbWait(t, page, "the demo prints its first clip", `()=>(document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="console-out"]`)+`)?.innerText||'').includes('CLIP en')`)
		time.Sleep(700 * time.Millisecond)
		wbadvShot(t, page, dir, "sub-fallback-1-start")
		time.Sleep(4800 * time.Millisecond)
		wbadvShot(t, page, dir, "sub-fallback-2-playing")
		wbsubFocus(page)
		wbngKey(page, input.Key('t'), 0)
		wbdevBar(t, page, "models", "deny")
		wbaiWatch(t, page, quiet, "the model line shows declined", 60*time.Second, func(state, _ string) bool { return state == "declined" })
		time.Sleep(1500 * time.Millisecond)
		wbadvShot(t, page, dir, "sub-fallback-3-compare")
		wbngKey(page, input.Key('h'), 900*time.Millisecond)
		wbadvShot(t, page, dir, "sub-fallback-4-help")
		wbngKey(page, input.Key('h'), 500*time.Millisecond)
		wbngKey(page, input.Key('m'), 800*time.Millisecond)
		if !strings.Contains(wbsubText(page), "MEASURE unavailable") {
			t.Errorf("the M key without a model did not print MEASURE unavailable: %s", wbaiFlat(wbsubText(page)))
		}
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}
	})

	t.Run("model", func(t *testing.T) {
		folder := os.Getenv("WASBAS_AI_MODELS")
		if folder == "" {
			t.Skip("set WASBAS_AI_MODELS to a folder with whistle.cact to run the real model")
		}
		if _, err := os.Stat(filepath.Join(folder, "whistle.cact")); err != nil {
			t.Fatalf("WASBAS_AI_MODELS is set but whistle.cact is missing: %v", err)
		}
		refs := wbsubClip(t)
		clipEn, err := filepath.Abs(filepath.Join("..", "wasbas", "examples", "subtitles", "assets", "clip-en.wav"))
		if err != nil {
			t.Fatal(err)
		}
		s := wbaiServer(t, wbsubModelFetch(t, folder))
		page := wbsubOpen(t, s, "submodel", true, func(l *launcher.Launcher) {
			wbdevFakeDevices(l)
			l.Set("use-file-for-fake-audio-capture", clipEn)
		})
		wbnbWait(t, page, "the demo prints its first clip", `()=>(document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="console-out"]`)+`)?.innerText||'').includes('CLIP en')`)
		wbsubFocus(page)

		// A asks for all seven clips; the first call raises the question for whistle.
		wbngKey(page, input.Key('a'), 0)
		wbdevBar(t, page, "models", "allow")
		wbaiWatch(t, page, quiet, "the model line shows ready or working", 8*time.Minute, func(state, _ string) bool {
			return state == "ready" || state == "working" || state == "failed"
		})
		if state, text := wbaiProbe(page); state != "ready" && state != "working" {
			t.Fatalf("the model did not get ready: %s %s", state, text)
		}
		wbadvShot(t, page, dir, "sub-model-1-transcribing")
		first := wbsubWait(t, page, wbsubTransLine, 0, 1, "the first clip is transcribed", 3*time.Minute)
		t.Logf("first TRANSCRIBE: %q", first[0][0])
		time.Sleep(700 * time.Millisecond)
		wbadvShot(t, page, dir, "sub-model-2-ai-track")
		all := wbsubWait(t, page, wbsubTransLine, 0, 7, "all seven clips are transcribed", 5*time.Minute)
		var perClip []string
		for _, m := range all {
			perClip = append(perClip, fmt.Sprintf("%s ms=%s detected=%s words=%s", m[1], m[2], m[3], m[4]))
		}
		t.Logf("A key: %s", strings.Join(perClip, " | "))

		// Colour worlds: clip by clip, a word glowing while the clip plays. The tour is over after the first key.
		wbsubFocus(page)
		for i, ref := range refs {
			if i > 0 {
				wbngKey(page, input.ArrowDown, 700*time.Millisecond)
			}
			wbngKey(page, input.Space, 1700*time.Millisecond)
			wbadvShot(t, page, dir, fmt.Sprintf("sub-world-%d-%s", i+1, ref.Lang))
			if ref.Lang == "de" || ref.Lang == "pl" {
				wbngKey(page, input.Space, 600*time.Millisecond)
				wbadvShot(t, page, dir, "sub-compare-"+ref.Lang)
			} else {
				wbngKey(page, input.Space, 400*time.Millisecond)
			}
		}

		// The M key: every clip again, the lines are compared with the probe.
		from := len(wbsubText(page))
		wbngKey(page, input.Key('m'), 1500*time.Millisecond)
		wbadvShot(t, page, dir, "sub-model-3-measuring")
		mm := wbsubWait(t, page, wbsubMeasureLine, from, 1, "the M key prints MEASURE", 5*time.Minute)[0]
		text := wbsubText(page)[from:]
		got := map[string]wbsubM{}
		for _, m := range wbsubMLine.FindAllStringSubmatch(text, -1) {
			w, _ := strconv.Atoi(m[3])
			wer, _ := strconv.ParseFloat(m[4], 64)
			ms, _ := strconv.ParseFloat(m[5], 64)
			got[m[1]] = wbsubM{Lang: m[1], Detected: m[2], Words: w, WER: wer, Ms: ms, Text: strings.TrimSpace(m[6])}
		}
		median, _ := strconv.ParseFloat(mm[1], 64)

		var b strings.Builder
		fmt.Fprintf(&b, "Subtitle Studio, real whistle (measured %s)\n\n", time.Now().Format("2006-01-02 15:04:05"))
		fmt.Fprintf(&b, "%-4s %-8s %-10s %-9s %-9s %-14s %-9s %s\n", "clip", "text", "language", "wer", "probe wer", "ms (limit)", "result", "words")
		parity, langs, maxWER, timeOK, werOK := 0, 0, 0.0, 0, 0
		for _, ref := range refs {
			m, ok := got[ref.Lang]
			if !ok {
				t.Errorf("the M key printed no line for %s", ref.Lang)
				continue
			}
			same := m.Text == ref.Text
			if same {
				parity++
			} else {
				t.Errorf("%s: AI text differs from the probe\n got  %q\n want %q", ref.Lang, m.Text, ref.Text)
			}
			if m.Detected == ref.Detected && m.Detected == ref.Lang {
				langs++
			} else {
				t.Errorf("%s: detected %q, probe %q", ref.Lang, m.Detected, ref.Detected)
			}
			limit := 2*ref.WarmMs + 2000
			if m.Ms <= limit {
				timeOK++
			} else {
				t.Errorf("%s: %.0f ms, limit %.0f ms", ref.Lang, m.Ms, limit)
			}
			if d := m.WER - ref.WER; d >= -1 && d <= 1 {
				werOK++
			} else {
				t.Errorf("%s: wer %.1f, probe %.2f (more than 1 point apart)", ref.Lang, m.WER, ref.WER)
			}
			if m.WER > maxWER {
				maxWER = m.WER
			}
			fmt.Fprintf(&b, "%-4s %-8v %-10s %-9.1f %-9.2f %-14s %-9s %d\n", ref.Lang, same, m.Detected, m.WER, ref.WER, fmt.Sprintf("%.0f (%.0f)", m.Ms, limit), map[bool]string{true: "ok", false: "FAIL"}[same && m.Ms <= limit], m.Words)
		}
		fmt.Fprintf(&b, "\ntext parity with the probe: %d/7\ndetected language right: %d/7\nwer within 1 point of the probe: %d/7\ntime within 2 x warm + 2 s: %d/7\nmedian wer: %.1f (limit 21), highest wer: %.1f (limit 35)\n", parity, langs, werOK, timeOK, median, maxWER)
		if median > 21 {
			t.Errorf("median wer %.1f, limit 21", median)
		}
		if maxWER > 35 {
			t.Errorf("highest wer %.1f, limit 35", maxWER)
		}
		if mm[2] != "7" || mm[3] != "7" {
			t.Errorf("the MEASURE line says detect=%s/%s, want 7/7", mm[2], mm[3])
		}
		langsSorted := make([]string, 0, len(got))
		for l := range got {
			langsSorted = append(langsSorted, l)
		}
		sort.Strings(langsSorted)
		fmt.Fprintf(&b, "\nM key text per clip (from the console):\n")
		for _, l := range langsSorted {
			fmt.Fprintf(&b, "  %s: %s\n", l, got[l].Text)
		}

		// Microphone: Chrome's fake capture plays clip-en.wav on a loop.
		micWords := -1
		wbsubFocus(page)
		fromMic := len(wbsubText(page))
		wbngKey(page, input.Key('r'), 0)
		wbdevBar(t, page, "mic", "allow")
		time.Sleep(2500 * time.Millisecond)
		wbadvShot(t, page, dir, "sub-mic-1-recording")
		time.Sleep(1500 * time.Millisecond)
		wbadvShot(t, page, dir, "sub-mic-2-recording-later")
		tr := wbsubWait(t, page, wbsubTransLine, fromMic, 1, "the recording is transcribed", 90*time.Second)
		for _, m := range tr {
			if m[1] != "you" {
				continue
			}
			heard := map[string]bool{}
			for _, w := range wbsubFold(m[5]) {
				heard[w] = true
			}
			found, want := 0, wbsubFold(refs[0].Text)
			for _, w := range want {
				if heard[w] {
					found++
				}
			}
			micWords = 100 * found / len(want)
			fmt.Fprintf(&b, "\nmicrophone: %d of %d words of clip-en found = %d %% (limit 50 %%), detected %s, %s ms\n  heard: %s\n", found, len(want), micWords, m[3], m[2], m[5])
			if micWords < 50 {
				t.Errorf("microphone step found %d %% of the words, the plan needs 50 %%: %q", micWords, m[5])
			}
		}
		time.Sleep(1200 * time.Millisecond)
		wbadvShot(t, page, dir, "sub-mic-3-you")
		if micWords < 0 {
			fmt.Fprintf(&b, "\nmicrophone: no TRANSCRIBE you line\n")
			t.Errorf("the microphone recording produced no TRANSCRIBE line for you")
		}
		if err := os.WriteFile(filepath.Join(dir, "measure.txt"), []byte(b.String()), 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("measure.txt\n%s", b.String())
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}

		// One shot of the IDE as the user first sees it, with the editor beside the runner (text readable at half size).
		ide := wbaiServer(t, wbsubModelFetch(t, folder))
		ipage := wbsubOpen(t, ide, "subide", false, nil)
		wbnbWait(t, ipage, "the demo prints its first clip", `()=>(document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="console-out"]`)+`)?.innerText||'').includes('CLIP en')`)
		time.Sleep(2500 * time.Millisecond)
		data, err := ipage.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "sub-ide-split.png"), data, 0o644); err != nil {
			t.Fatal(err)
		}
	})
}
