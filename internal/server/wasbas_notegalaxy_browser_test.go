package server

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// The first build is measured against the plan's target of 15 s, which is reported, not enforced: the model runs as
// WebAssembly at about 0.3 to 0.4 s per text and a loaded machine is slower. Only a time above wbngBuildFailMs fails.
const (
	wbngBuildTargetMs = 15000
	wbngBuildFailMs   = 45000
)

// wbngQuery is one fresh search query of testdata/wasbas_ai/galaxy_queries.json with the theme it is about.
type wbngQuery struct {
	Theme string `json:"theme"`
	Text  string `json:"text"`
}

// wbngNote is one "NOTE <i> <meant> <assigned>" line of the M key.
type wbngNote struct {
	Meant    string
	Assigned string
}

var (
	wbngBuildLine   = regexp.MustCompile(`(?m)^BUILD (\d+)\s*$`)
	wbngNoteLine    = regexp.MustCompile(`(?m)^NOTE (\d+) (\S+) (\S+)\s*$`)
	wbngMeasureLine = regexp.MustCompile(`(?m)^MEASURE anchor=(\d+)/(\d+) k1=(\d+)/(\d+)\s*$`)
	wbngSearchLine  = regexp.MustCompile(`(?m)^SEARCH (.*) \| (\d+)(?: (\d+))?(?: (\d+))? \| theme (\S+)\s*$`)
)

// wbngOpen writes the Note Galaxy gallery demo as a project, opens it in the IDE and runs it. The runner frame is
// pinned to 800 x 600 at the top left so a clipped screenshot is the canvas 1:1. The model question is answered with
// a real click: "allow" is returned at once (the caller waits for the model), "deny" waits for the declined line.
func wbngOpen(t *testing.T, s *Server, name, answer string) *rod.Page {
	t.Helper()
	src := filepath.Join("..", "wasbas", "examples", "notegalaxy")
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	files := map[string]string{"wasbas.json": wbnbManifest}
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
		files["src/"+e.Name()] = string(data)
	}
	for file, data := range files {
		p := filepath.Join(dir, filepath.FromSlash(file))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPageWith(t, s, nil)
	page.MustSetViewport(1280, 800, 1, false)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	page.MustEval(`(sel)=>{const f=document.querySelector(sel);f.style.cssText+=';position:fixed;z-index:99999;left:0;top:60px;width:800px;height:600px;border:0;'}`, wbnbWin+` .wb-runner-frame`)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	quiet := &wbaiShots{dir: "", seen: map[string]bool{}}
	wbaiWatch(t, page, quiet, "the model question appears", 60*time.Second, func(state, _ string) bool { return state == "ask" })
	if answer == "deny" {
		wbdevBar(t, page, "models", "deny")
		wbaiWatch(t, page, quiet, "the model line shows declined", 60*time.Second, func(state, _ string) bool { return state == "declined" })
	}
	return page
}

// wbngFocus clicks the corner of the canvas (a click on a star would select it only once the map is built).
func wbngFocus(page *rod.Page) {
	r := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustShape().Box()
	page.Mouse.MustMoveTo(r.X+r.Width-6, r.Y+r.Height-6).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(500 * time.Millisecond)
}

// wbngWait polls the console until it matches, and returns the match and the seconds waited.
func wbngWait(t *testing.T, page *rod.Page, re *regexp.Regexp, step string, limit time.Duration) ([]string, float64) {
	t.Helper()
	start := time.Now()
	for time.Since(start) < limit {
		if m := re.FindStringSubmatch(strings.ReplaceAll(wbadvConsole(page), "\r", "")); m != nil {
			return m, time.Since(start).Seconds()
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("%s: no output within %s\nconsole: %s", step, limit, wbaiFlat(wbadvConsole(page)))
	return nil, 0
}

// wbngKey presses one key and waits.
func wbngKey(page *rod.Page, k input.Key, wait time.Duration) {
	_ = page.Keyboard.Type(k)
	time.Sleep(wait)
}

// wbngMeasure presses M and returns the NOTE lines and the MEASURE line of that press.
func wbngMeasure(t *testing.T, page *rod.Page) ([]wbngNote, int, int) {
	t.Helper()
	wbngKey(page, input.Key('m'), 0)
	m, _ := wbngWait(t, page, wbngMeasureLine, "the M key prints MEASURE", 30*time.Second)
	text := strings.ReplaceAll(wbadvConsole(page), "\r", "")
	notes := make([]wbngNote, 48)
	seen := 0
	for _, n := range wbngNoteLine.FindAllStringSubmatch(text, -1) {
		i, _ := strconv.Atoi(n[1])
		if i >= 0 && i < len(notes) {
			notes[i] = wbngNote{Meant: n[2], Assigned: n[3]}
			seen++
		}
	}
	if seen != 48 {
		t.Errorf("the M key printed %d NOTE lines, want 48", seen)
	}
	a, _ := strconv.Atoi(m[1])
	k, _ := strconv.Atoi(m[3])
	return notes, a, k
}

// wbngSearch types a search (the slash opens it) and returns the SEARCH line it printed.
func wbngSearch(t *testing.T, page *rod.Page, text string, limit time.Duration) (hits [3]int, theme string) {
	t.Helper()
	before := len(wbngSearchLine.FindAllString(wbadvConsole(page), -1))
	wbngKey(page, input.Escape, 400*time.Millisecond)
	wbngKey(page, input.Slash, 150*time.Millisecond)
	wbadvType(page, text)
	start := time.Now()
	for time.Since(start) < limit {
		all := wbngSearchLine.FindAllStringSubmatch(strings.ReplaceAll(wbadvConsole(page), "\r", ""), -1)
		if len(all) > before {
			m := all[len(all)-1]
			if m[1] != text {
				t.Errorf("the SEARCH line is for %q, want %q", m[1], text)
			}
			// A search with fewer than three hits prints only the hits that exist; the others stay -1.
			for i := 0; i < 3; i++ {
				hits[i] = -1
				if m[2+i] != "" {
					hits[i], _ = strconv.Atoi(m[2+i])
				}
			}
			return hits, m[5]
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("no SEARCH line for %q within %s\nconsole: %s", text, limit, wbaiFlat(wbadvConsole(page)))
	return
}

func wbngLoadQueries(t *testing.T) []wbngQuery {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", "wasbas_ai", "galaxy_queries.json"))
	if err != nil {
		t.Fatal(err)
	}
	var qs []wbngQuery
	if err := json.Unmarshal(data, &qs); err != nil {
		t.Fatal(err)
	}
	if len(qs) != 12 {
		t.Fatalf("the query file has %d queries, want 12", len(qs))
	}
	return qs
}

func wbngWriteNotes(t *testing.T, dir, name string, notes []wbngNote) {
	t.Helper()
	var b strings.Builder
	for i, n := range notes {
		fmt.Fprintf(&b, "NOTE %d %s %s\n", i, n.Meant, n.Assigned)
	}
	if err := os.WriteFile(filepath.Join(dir, name), []byte(b.String()), 0o644); err != nil {
		t.Fatal(err)
	}
}

// TestWasBasNoteGalaxyShots runs the Note Galaxy gallery demo in the real IDE and runner in Chrome: screenshots of the
// keyword fallback after "Not now", and, with WASBAS_AI_MODELS set to a folder with needle3.cact, screenshots with
// the model, the demo's own measurement (M key: anchor accuracy and k1), 12 fresh English queries (P3 and the detected
// theme), the first build time and the time of one added note. galaxy-measure.txt and galaxy-notes.txt go to
// WASBAS_SHOTS_DIR. Nothing is downloaded: the test seam of the model store streams the local file. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SHOTS_DIR:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run TestWasBasNoteGalaxyShots -v
func TestWasBasNoteGalaxyShots(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas Note Galaxy browser test")
	}
	dir := os.Getenv("WASBAS_SHOTS_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SHOTS_DIR to a folder for the screenshots")
	}

	t.Run("fallback", func(t *testing.T) {
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) {
			t.Errorf("the model was fetched after Not now: %s", url)
			return nil, io.ErrUnexpectedEOF
		})
		page := wbngOpen(t, s, "galaxyfallback", "deny")
		wbngFocus(page)
		wbadvShot(t, page, dir, "galaxy-fallback-1-declined")
		wbngWait(t, page, wbngBuildLine, "the keyword placement finishes", 90*time.Second)
		time.Sleep(6 * time.Second)
		wbadvShot(t, page, dir, "galaxy-fallback-2-banner")
		wbngKey(page, input.Tab, 800*time.Millisecond)
		wbngKey(page, input.Tab, 3000*time.Millisecond)
		wbadvShot(t, page, dir, "galaxy-fallback-3-selected")
		hits, theme := wbngSearch(t, page, "tomato soup and garlic bread", 30*time.Second)
		t.Logf("fallback search: %v theme %s", hits, theme)
		time.Sleep(3500 * time.Millisecond)
		wbadvShot(t, page, dir, "galaxy-fallback-4-search")
		if theme != "cooking" {
			t.Errorf("the keyword search detected the theme %q for a cooking query", theme)
		}
		wbngKey(page, input.Escape, 600*time.Millisecond)
		wbngKey(page, input.Key('n'), 150*time.Millisecond)
		wbadvType(page, "My cat chases laser pointers every evening")
		time.Sleep(3500 * time.Millisecond)
		wbadvShot(t, page, dir, "galaxy-fallback-5-newnote")
		wbngKey(page, input.Key('h'), 900*time.Millisecond)
		wbadvShot(t, page, dir, "galaxy-fallback-6-help")
		wbngKey(page, input.Escape, 600*time.Millisecond)
		notes, a, k := wbngMeasure(t, page)
		t.Logf("fallback M key: anchor %d/48 k1 %d/48", a, k)
		if len(notes) == 48 && notes[0].Assigned == "" {
			t.Errorf("the M key did not label the first note")
		}
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}
	})

	t.Run("model", func(t *testing.T) {
		folder := os.Getenv("WASBAS_AI_MODELS")
		if folder == "" {
			t.Skip("set WASBAS_AI_MODELS to a folder with needle3.cact to run the real model")
		}
		weights := filepath.Join(folder, "needle3.cact")
		if _, err := os.Stat(weights); err != nil {
			t.Skipf("no weights: %v", err)
		}
		queries := wbngLoadQueries(t)
		s := wbaiServer(t, func(ctx context.Context, url string) (io.ReadCloser, error) { return os.Open(weights) })
		page := wbngOpen(t, s, "galaxymodel", "allow")
		wbadvShot(t, page, dir, "galaxy-m00-ask")
		wbdevBar(t, page, "models", "allow")
		quiet := &wbaiShots{dir: "", seen: map[string]bool{}}
		// The embedding jobs keep the engine busy, so the line says "working" (not "ready") until the 54 jobs are done.
		wbaiWatch(t, page, quiet, "the model line shows ready or working", 8*time.Minute, func(state, _ string) bool { return state == "ready" || state == "working" || state == "failed" })
		if state, text := wbaiProbe(page); state != "ready" && state != "working" {
			t.Fatalf("the model did not get ready: %s %s", state, text)
		}
		readyAt := time.Now()
		wbngFocus(page)
		// Two shots while the 54 embeddings run: the BUILD clock starts at the first finished embedding.
		time.Sleep(2 * time.Second)
		wbadvShot(t, page, dir, "galaxy-m01-embedding-a")
		time.Sleep(7 * time.Second)
		if !wbngBuildLine.MatchString(wbadvConsole(page)) {
			wbadvShot(t, page, dir, "galaxy-m02-embedding-b")
		}
		build, _ := wbngWait(t, page, wbngBuildLine, "the map is built", 4*time.Minute)
		buildMs, _ := strconv.Atoi(build[1])
		t.Logf("BUILD %d ms (the line was read %.1f s after the model line first said ready or working)", buildMs, time.Since(readyAt).Seconds())
		time.Sleep(900 * time.Millisecond)
		wbadvShot(t, page, dir, "galaxy-m03-flying")
		time.Sleep(5 * time.Second)
		wbadvShot(t, page, dir, "galaxy-m04-galaxy")

		notes, anchor, k1 := wbngMeasure(t, page)
		wbngWriteNotes(t, dir, "galaxy-notes.txt", notes)
		own := 0
		for _, n := range notes {
			if n.Meant == n.Assigned {
				own++
			}
		}
		if own != anchor {
			t.Errorf("MEASURE says anchor=%d but the NOTE lines have %d right", anchor, own)
		}

		wbngKey(page, input.Tab, 800*time.Millisecond)
		wbngKey(page, input.Tab, 3200*time.Millisecond)
		wbadvShot(t, page, dir, "galaxy-m05-selected")
		wbngKey(page, input.Escape, 1500*time.Millisecond)

		type queryResult struct {
			Q     wbngQuery
			Hits  [3]int
			Theme string
			Right int
		}
		var results []queryResult
		shotAt := map[int]string{0: "galaxy-m06-search-cooking", 2: "galaxy-m07-search-space", 7: "galaxy-m08-search-music"}
		right, detected := 0, 0
		for i, q := range queries {
			hits, theme := wbngSearch(t, page, q.Text, 90*time.Second)
			r := queryResult{Q: q, Hits: hits, Theme: theme}
			for _, h := range hits {
				if h >= 0 && h < len(notes) && notes[h].Meant == q.Theme {
					r.Right++
				}
			}
			right += r.Right
			if theme == q.Theme {
				detected++
			}
			results = append(results, r)
			t.Logf("search %q (%s): hits %v, %d of 3 right, theme %s", q.Text, q.Theme, hits, r.Right, theme)
			if name, ok := shotAt[i]; ok {
				time.Sleep(2800 * time.Millisecond)
				wbadvShot(t, page, dir, name)
			}
		}
		p3 := 100 * float64(right) / float64(3*len(queries))
		wbngKey(page, input.Escape, 1200*time.Millisecond)

		// One added note: from Enter until the model line stops saying "working" (the embedding job is done; the star
		// is placed by the program at its next frame, 33 ms at 30 fps).
		wbngKey(page, input.Key('n'), 150*time.Millisecond)
		noteText := "My cat chases laser pointers every evening"
		wbadvType(page, noteText)
		enter := time.Now()
		sawWorking := false
		var noteSecs float64
		for time.Since(enter) < 30*time.Second {
			state, _ := wbaiProbe(page)
			if state == "working" {
				sawWorking = true
			} else if sawWorking && state == "ready" {
				noteSecs = time.Since(enter).Seconds()
				break
			}
			time.Sleep(15 * time.Millisecond)
		}
		if !sawWorking {
			t.Errorf("the model line never showed working after the new note")
		}
		time.Sleep(3500 * time.Millisecond)
		wbadvShot(t, page, dir, "galaxy-m09-newnote")
		wbngKey(page, input.Key('h'), 900*time.Millisecond)
		wbadvShot(t, page, dir, "galaxy-m10-help")

		anchorPct := 100 * float64(anchor) / 48
		k1Pct := 100 * float64(k1) / 48
		var b strings.Builder
		verdict := func(ok bool) string {
			if ok {
				return "PASS"
			}
			return "FAIL"
		}
		fmt.Fprintf(&b, "Note Galaxy, real needle3 (measured %s)\n\n", time.Now().Format("2006-01-02 15:04:05"))
		fmt.Fprintf(&b, "%-34s %-18s %-12s %s\n", "number", "value", "threshold", "result")
		fmt.Fprintf(&b, "%-34s %-18s %-12s %s\n", "anchor accuracy (M key)", fmt.Sprintf("%d/48 = %.1f %%", anchor, anchorPct), ">= 55 %", verdict(anchorPct >= 55))
		fmt.Fprintf(&b, "%-34s %-18s %-12s %s\n", "P3, 12 fresh queries", fmt.Sprintf("%d/36 = %.1f %%", right, p3), ">= 60 %", verdict(p3 >= 60))
		fmt.Fprintf(&b, "%-34s %-18s %-12s %s\n", "k1 (M key)", fmt.Sprintf("%d/48 = %.1f %%", k1, k1Pct), ">= 35 %", verdict(k1Pct >= 35))
		targetResult := "target met"
		if buildMs > wbngBuildTargetMs {
			targetResult = "target missed"
		}
		fmt.Fprintf(&b, "%-34s %-18s %-12s %s\n", "first build (BUILD line)", fmt.Sprintf("%d ms", buildMs), fmt.Sprintf("target %d ms", wbngBuildTargetMs), targetResult)
		fmt.Fprintf(&b, "%-34s %-18s %-12s %s\n", "first build, regression limit", fmt.Sprintf("%d ms", buildMs), fmt.Sprintf("<= %d ms", wbngBuildFailMs), verdict(buildMs <= wbngBuildFailMs))
		fmt.Fprintf(&b, "%-34s %-18s %-12s %s\n", "one added note", fmt.Sprintf("%.0f ms", noteSecs*1000), "<= 500 ms", verdict(sawWorking && noteSecs > 0 && noteSecs <= 0.5))
		fmt.Fprintf(&b, "\nBUILD clock: starts at the first finished embedding, stops when the map is placed (the demo's own Millisecs).\n")
		fmt.Fprintf(&b, "Added note %q: time from the Enter key until the model line leaves \"working\" (the embedding job is done; polled every 15 ms, so +-30 ms), the star is placed one frame (33 ms) later.\n", noteText)
		fmt.Fprintf(&b, "Two screenshots are taken while the 54 embeddings run (about 100 ms each).\n")
		fmt.Fprintf(&b, "Parity against the probe pipeline: scratch script C:/disposable/wasbas/cactus/work/S2-T22/parity.mjs on galaxy-notes.txt (not part of this test).\n")
		fmt.Fprintf(&b, "\nSearch queries (P3 counts hits whose intended theme is the query's theme; detected = the theme in the SEARCH line):\n")
		for _, r := range results {
			var hitText []string
			for _, h := range r.Hits {
				meant := "?"
				if h >= 0 && h < len(notes) {
					meant = notes[h].Meant
				}
				hitText = append(hitText, fmt.Sprintf("%d(%s)", h, meant))
			}
			fmt.Fprintf(&b, "  [%-11s] %-46q hits %s  %d/3  detected %-11s %s\n", r.Q.Theme, r.Q.Text, strings.Join(hitText, " "), r.Right, r.Theme, map[bool]string{true: "right", false: "WRONG"}[r.Theme == r.Q.Theme])
		}
		fmt.Fprintf(&b, "detected theme right: %d of %d\n", detected, len(queries))
		fmt.Fprintf(&b, "\nNOTE lines (meant -> assigned):\n")
		for i, n := range notes {
			fmt.Fprintf(&b, "  %2d %-11s -> %-11s %s\n", i, n.Meant, n.Assigned, map[bool]string{true: "", false: "wrong"}[n.Meant == n.Assigned])
		}
		if err := os.WriteFile(filepath.Join(dir, "galaxy-measure.txt"), []byte(b.String()), 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("galaxy-measure.txt\n%s", b.String())

		if anchorPct < 55 {
			t.Errorf("anchor accuracy %.1f %%, the plan needs 55 %%", anchorPct)
		}
		if p3 < 60 {
			t.Errorf("P3 %.1f %%, the plan needs 60 %%", p3)
		}
		if k1Pct < 35 {
			t.Errorf("k1 %.1f %%, the plan needs 35 %%", k1Pct)
		}
		if buildMs > wbngBuildTargetMs {
			t.Logf("first build %d ms misses the plan's target of %d ms (the test fails only above %d ms)", buildMs, wbngBuildTargetMs, wbngBuildFailMs)
		}
		if buildMs > wbngBuildFailMs {
			t.Errorf("first build %d ms, more than %d ms: a clear regression (jobs waiting for each other?)", buildMs, wbngBuildFailMs)
		}
		if sawWorking && noteSecs > 0.5 {
			t.Errorf("an added note took %.0f ms, the plan needs <= 500 ms", noteSecs*1000)
		}
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Errorf("script errors in the page: %s", got)
		}
	})
}
