package server

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// wbadvCase is one sentence of the parser bench (testdata/wasbas_ai/adventure_bench.json, converted from the probe's
// p4-data.mjs). Expect holds one action id per part of the sentence ("go:north", "take:lantern", "look:room",
// "talk:innkeeper", "give:coin>innkeeper"); a sentence without a tool has no actions and is read as "none".
type wbadvCase struct {
	Set      string   `json:"set"`
	Scene    string   `json:"scene"`
	Lang     string   `json:"lang"`
	Kind     string   `json:"kind"`
	Text     string   `json:"text"`
	Expect   []string `json:"expect"`
	HeldBack bool     `json:"heldBack"`
	None     bool     `json:"none"`
}

// wbadvPart is one transcript line of the demo: "> <part> | <source> | <actions>" ("dry " in front in lens mode).
type wbadvPart struct {
	Text    string
	Src     string
	Actions string
}

var wbadvLine = regexp.MustCompile(`(?m)^(?:dry )?> (.*) \| (verb|ai|fallback|none) \| (.*?)\s*$`)

// wbadvOpen writes the Text Adventure gallery demo as a project, opens it in the IDE and runs it. The runner frame
// is pinned to 640 x 480 at the top left so a clipped screenshot is the canvas 1:1. The model question is answered
// with a real click: "allow" waits for the model line to say ready, "deny" declines it.
func wbadvOpen(t *testing.T, s *Server, name, answer string, edit func(file, text string) string) *rod.Page {
	t.Helper()
	src := filepath.Join("..", "wasbas", "examples", "aiadventure")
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
		text := string(data)
		if edit != nil {
			text = edit(e.Name(), text)
		}
		files["src/"+e.Name()] = text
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
	page.MustEval(`(sel)=>{const f=document.querySelector(sel);f.style.cssText+=';position:fixed;z-index:99999;left:0;top:60px;width:640px;height:480px;border:0;'}`, wbnbWin+` .wb-runner-frame`)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	quiet := &wbaiShots{dir: "", seen: map[string]bool{}}
	wbaiWatch(t, page, quiet, "the model question appears", 60*time.Second, func(state, _ string) bool { return state == "ask" })
	if answer == "allow" {
		wbdevBar(t, page, "models", "allow")
		wbaiWatch(t, page, quiet, "the model line shows ready", 8*time.Minute, func(state, _ string) bool { return state == "ready" || state == "failed" })
		if state, text := wbaiProbe(page); state != "ready" {
			t.Fatalf("the model did not get ready: %s %s", state, text)
		}
	} else {
		wbdevBar(t, page, "models", "deny")
		wbaiWatch(t, page, quiet, "the model line shows declined", 60*time.Second, func(state, _ string) bool { return state == "declined" })
	}
	time.Sleep(2500 * time.Millisecond)
	r := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustShape().Box()
	page.Mouse.MustMoveTo(r.X+r.Width/2, r.Y+r.Height/2).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(1200 * time.Millisecond)
	return page
}

func wbadvShot(t *testing.T, page *rod.Page, dir, name string) string {
	t.Helper()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	raw := page.MustEval(`(sel)=>{const r=document.querySelector(sel).getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')}`, wbnbWin+` .wb-runner-frame`).String()
	var x, y, w, h float64
	fmt.Sscanf(raw, "%f,%f,%f,%f", &x, &y, &w, &h)
	data, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng, Clip: &proto.PageViewport{X: x, Y: y, Width: w, Height: h, Scale: 1}})
	if err != nil {
		t.Fatalf("screenshot %s: %v", name, err)
	}
	path := filepath.Join(dir, name+".png")
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatal(err)
	}
	t.Logf("shot: %s", path)
	return path
}

// wbadvType types a line into the game and presses Enter.
func wbadvType(page *rod.Page, text string) {
	for _, r := range text {
		// The US key map has no umlauts: those are sent as a key event with its text.
		if err := rod.Try(func() { _ = page.Keyboard.Type(input.Key(r)) }); err != nil {
			s := string(r)
			_ = proto.InputDispatchKeyEvent{Type: proto.InputDispatchKeyEventTypeKeyDown, Key: s, Text: s}.Call(page)
			_ = proto.InputDispatchKeyEvent{Type: proto.InputDispatchKeyEventTypeKeyUp, Key: s}.Call(page)
		}
		time.Sleep(20 * time.Millisecond)
	}
	time.Sleep(100 * time.Millisecond)
	_ = page.Keyboard.Type(input.Enter)
}

// wbadvParts reads the transcript lines from the IDE console (it keeps 200000 characters, plenty for the bench).
func wbadvParts(page *rod.Page) []wbadvPart {
	text := page.MustEval(`(sel)=>document.querySelector(sel)?.innerText||''`, wbnbWin+` [data-wb="console-out"]`).String()
	var out []wbadvPart
	for _, m := range wbadvLine.FindAllStringSubmatch(strings.ReplaceAll(text, "\r", ""), -1) {
		out = append(out, wbadvPart{Text: m[1], Src: m[2], Actions: m[3]})
	}
	return out
}

// wbadvSend types a sentence and waits for the transcript lines of its parts. It returns the new lines and the
// seconds from Enter to the last line.
func wbadvSend(page *rod.Page, text string, want int, limit time.Duration) ([]wbadvPart, float64) {
	before := len(wbadvParts(page))
	wbadvType(page, text)
	start := time.Now()
	deadline := start.Add(limit)
	got := before
	for time.Now().Before(deadline) {
		got = len(wbadvParts(page))
		if got >= before+want {
			break
		}
		time.Sleep(120 * time.Millisecond)
	}
	secs := time.Since(start).Seconds()
	time.Sleep(350 * time.Millisecond)
	all := wbadvParts(page)
	if len(all) < before {
		return nil, secs
	}
	return all[before:], secs
}

// wbadvMeta types a meta command, which prints no transcript line.
func wbadvMeta(page *rod.Page, text string, pause time.Duration) {
	wbadvType(page, text)
	time.Sleep(pause)
}

func wbadvConsole(page *rod.Page) string {
	return page.MustEval(`(sel)=>document.querySelector(sel)?.innerText||''`, wbnbWin+` [data-wb="console-out"]`).String()
}

type wbadvResult struct {
	Case      wbadvCase
	Parts     []wbadvPart
	Secs      float64
	Want      []string
	Exact     bool // every part has the expected actions, whatever the source
	AllAI     bool // every part carries the source ai
	HasVerb   bool // at least one part was read by the strict verb table
	AIOrVerb  bool // every part is ai or verb
	AIParts   int
	AITool    int // ai parts whose first action has the expected tool
	FBParts   int
	FBRight   int
	VerbParts int
	VerbRight int
}

func wbadvTool(action string) string {
	tool, _, _ := strings.Cut(action, ":")
	return tool
}

func wbadvScore(c wbadvCase, parts []wbadvPart, secs float64) wbadvResult {
	want := c.Expect
	if len(want) == 0 {
		want = []string{"none"}
	}
	r := wbadvResult{Case: c, Parts: parts, Secs: secs, Want: want, AllAI: len(parts) > 0, AIOrVerb: len(parts) > 0}
	r.Exact = len(parts) == len(want)
	for i, p := range parts {
		right := i < len(want) && p.Actions == want[i]
		if !right {
			r.Exact = false
		}
		if p.Src != "ai" {
			r.AllAI = false
		}
		if p.Src != "ai" && p.Src != "verb" {
			r.AIOrVerb = false
		}
		switch p.Src {
		case "verb":
			r.HasVerb = true
			r.VerbParts++
			if right {
				r.VerbRight++
			}
		case "ai":
			r.AIParts++
			if i < len(want) && wbadvTool(strings.Split(p.Actions, ",")[0]) == wbadvTool(want[i]) {
				r.AITool++
			}
		case "fallback":
			r.FBParts++
			if right {
				r.FBRight++
			}
		}
	}
	return r
}

func wbadvLoadBench(t *testing.T) []wbadvCase {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", "wasbas_ai", "adventure_bench.json"))
	if err != nil {
		t.Fatal(err)
	}
	var cases []wbadvCase
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases) != 80 {
		t.Fatalf("the bench has %d sentences, want 80", len(cases))
	}
	return cases
}

// wbadvGroup is one row of adventure-measure.txt: a language and a set.
type wbadvGroup struct {
	Name  string
	Match func(c wbadvCase) bool
	Need  int // fully right needed by the plan (0 = no threshold)
}

func wbadvReport(title string, results []wbadvResult) (string, map[string]int, float64, int) {
	var b strings.Builder
	groups := []wbadvGroup{
		{"en main", func(c wbadvCase) bool { return c.Lang == "en" && !c.HeldBack }, 17},
		{"de main", func(c wbadvCase) bool { return c.Lang == "de" && !c.HeldBack }, 22},
		{"held-back (en+de)", func(c wbadvCase) bool { return c.HeldBack }, 4},
		{"  held-back en", func(c wbadvCase) bool { return c.HeldBack && c.Lang == "en" }, 0},
		{"  held-back de", func(c wbadvCase) bool { return c.HeldBack && c.Lang == "de" }, 0},
	}
	counts := map[string]int{}
	fmt.Fprintf(&b, "%s\n(sentences with a tool; no-tool sentences below)\n\n", title)
	fmt.Fprintf(&b, "%-20s %5s | %-11s %-12s | %-13s | %-13s | %-9s | %s\n", "group", "n", "model", "model+verb", "after fallback", "fallback", "verb-read", "mean s")
	fmt.Fprintf(&b, "%-20s %5s | %-11s %-12s | %-13s | %-13s | %-9s |\n", "", "", "all ai,exact", "ai/verb,exact", "exact,any src", "parts / right", "sents")
	for _, g := range groups {
		var n, model, modelVerb, after, fbParts, fbRight, verbSents int
		var secs float64
		for _, r := range results {
			if r.Case.None || !g.Match(r.Case) {
				continue
			}
			n++
			secs += r.Secs
			if r.Exact {
				after++
			}
			if r.Exact && r.AllAI {
				model++
			}
			if r.Exact && r.AIOrVerb {
				modelVerb++
			}
			if r.HasVerb {
				verbSents++
			}
			fbParts += r.FBParts
			fbRight += r.FBRight
		}
		mean := 0.0
		if n > 0 {
			mean = secs / float64(n)
		}
		need := ""
		if g.Need > 0 {
			need = fmt.Sprintf(" (needs %d)", g.Need)
		}
		fmt.Fprintf(&b, "%-20s %5d | %-11s %-12s | %-13d | %-13s | %-9d | %.1f%s\n", g.Name, n, fmt.Sprintf("%d/%d", model, n), fmt.Sprintf("%d/%d", modelVerb, n), after, fmt.Sprintf("%d / %d", fbParts, fbRight), verbSents, mean, need)
		counts[strings.TrimSpace(g.Name)+" model"] = model
		counts[strings.TrimSpace(g.Name)+" model+verb"] = modelVerb
		counts[strings.TrimSpace(g.Name)+" n"] = n
	}

	var aiParts, aiTool, verbParts, verbRight, fbParts, fbRight int
	var secsAll float64
	for _, r := range results {
		aiParts += r.AIParts
		aiTool += r.AITool
		verbParts += r.VerbParts
		verbRight += r.VerbRight
		fbParts += r.FBParts
		fbRight += r.FBRight
		secsAll += r.Secs
	}
	toolPct := 100.0
	if aiParts > 0 {
		toolPct = 100 * float64(aiTool) / float64(aiParts)
	}
	fmt.Fprintf(&b, "\nright tool on the ai parts (all 80 sentences): %d of %d = %.1f %% (needs 85 %%)\n", aiTool, aiParts, toolPct)
	fmt.Fprintf(&b, "verb-table parts: %d, exactly right %d\n", verbParts, verbRight)
	fmt.Fprintf(&b, "fallback parts: %d, ended right %d\n", fbParts, fbRight)
	fmt.Fprintf(&b, "mean seconds per sentence (all 80, Enter to last transcript line, informative only under load): %.1f\n", secsAll/float64(len(results)))

	fmt.Fprintf(&b, "\nSentences without a tool (right = no action at all):\n")
	for _, lang := range []string{"en", "de"} {
		for _, held := range []bool{false, true} {
			var n, right int
			for _, r := range results {
				if r.Case.None && r.Case.Lang == lang && r.Case.HeldBack == held {
					n++
					if r.Exact {
						right++
					}
				}
			}
			set := "main"
			if held {
				set = "held-back"
			}
			if n > 0 {
				fmt.Fprintf(&b, "  %s %s: %d of %d right\n", lang, set, right, n)
			}
		}
	}

	fmt.Fprintf(&b, "\nSentences the model got wrong (not exact with every part ai), with the transcript lines (what was answered):\n")
	for _, r := range results {
		if r.Case.None || (r.Exact && r.AllAI) {
			continue
		}
		why := "wrong"
		if r.Exact && r.HasVerb {
			why = "read by the verb table"
		} else if r.Exact {
			why = "right only after the fallback"
		}
		fmt.Fprintf(&b, "  [%s %s%s] %q want %s -> %s: %s\n", r.Case.Lang, r.Case.Scene, map[bool]string{true: " held-back"}[r.Case.HeldBack], r.Case.Text, strings.Join(r.Want, " ; "), why, wbadvPartsText(r.Parts))
	}
	fmt.Fprintf(&b, "\nNo-tool sentences that did something:\n")
	for _, r := range results {
		if r.Case.None && !r.Exact {
			fmt.Fprintf(&b, "  [%s %s] %q -> %s\n", r.Case.Lang, r.Case.Scene, r.Case.Text, wbadvPartsText(r.Parts))
		}
	}
	fmt.Fprintf(&b, "\nAll sentences (source and actions per part, seconds):\n")
	for _, r := range results {
		mark := "ok  "
		if !r.Exact {
			mark = "FAIL"
		}
		fmt.Fprintf(&b, "  %s [%s %s%s] %5.1fs %q want %s -> %s\n", mark, r.Case.Lang, r.Case.Scene, map[bool]string{true: " held-back"}[r.Case.HeldBack], r.Secs, r.Case.Text, strings.Join(r.Want, " ; "), wbadvPartsText(r.Parts))
	}
	return b.String(), counts, toolPct, aiParts
}

func wbadvPartsText(parts []wbadvPart) string {
	if len(parts) == 0 {
		return "(no transcript line)"
	}
	var seg []string
	for _, p := range parts {
		seg = append(seg, fmt.Sprintf("%q | %s | %s", p.Text, p.Src, p.Actions))
	}
	return strings.Join(seg, " ;; ")
}

// TestWasBasAIAdventureShots runs the Text Adventure with AI Parser gallery demo in the real IDE and runner in
// Chrome: screenshots of the classic parser without a model, and, with WASBAS_AI_MODELS set to a folder with
// needle3.cact, screenshots with the model and the parser bench (80 probe sentences, scored on the transcript lines
// in lens mode; adventure-measure.txt goes to WASBAS_SHOTS_DIR). Nothing is downloaded: the test seam of the model store
// streams the local file. Gated by AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SHOTS_DIR:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run TestWasBasAIAdventureShots -v
func TestWasBasAIAdventureShots(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas Text Adventure browser test")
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
		page := wbadvOpen(t, s, "advfallback", "deny", nil)
		wbadvMeta(page, "look", 2500*time.Millisecond)
		wbadvShot(t, page, dir, "adv-fallback-1")
		wbadvMeta(page, "n", 3500*time.Millisecond)
		wbadvShot(t, page, dir, "adv-fallback-2")
		wbadvMeta(page, "I would like to speak with the old woman by the fire", 6000*time.Millisecond)
		wbadvShot(t, page, dir, "adv-fallback-3")
		wbadvMeta(page, "/help", 1500*time.Millisecond)
		wbadvShot(t, page, dir, "adv-fallback-4")
		_ = page.Keyboard.Type(input.Escape) // the first key only closes the help
		time.Sleep(500 * time.Millisecond)
		wbadvMeta(page, "Ich würde gern den Händler ansprechen", 3000*time.Millisecond)
		parts := wbadvParts(page)
		for _, want := range []wbadvPart{
			{Text: "look", Src: "verb", Actions: "look:room"},
			{Text: "n", Src: "verb", Actions: "go:north"},
			{Text: "I would like to speak with the old woman by the fire", Src: "verb", Actions: "talk:woman"},
			{Text: "Ich würde gern den Händler ansprechen", Src: "verb", Actions: "talk:merchant"},
		} {
			found := false
			for _, p := range parts {
				found = found || p == want
			}
			if !found {
				t.Errorf("transcript line %+v missing; lines: %s\nconsole: %s", want, wbadvPartsText(parts), wbaiFlat(wbadvConsole(page)))
			}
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
		cases := wbadvLoadBench(t)
		fetch := func(ctx context.Context, url string) (io.ReadCloser, error) { return os.Open(weights) }
		s := wbaiServer(t, fetch)
		page := wbadvOpen(t, s, "advmodel", "allow", nil)
		limit := 150 * time.Second

		t.Run("shots", func(t *testing.T) {
			wbadvShot(t, page, dir, "adv-model-1-hall")
			// The first question wakes the engine up and can take several seconds: the shot of the thinking chip is
			// taken at once, the answer when its transcript line is there.
			wbadvType(page, "could you please grab the rusty lantern for me")
			time.Sleep(900 * time.Millisecond)
			wbadvShot(t, page, dir, "adv-model-2-thinking")
			for deadline := time.Now().Add(limit); len(wbadvParts(page)) == 0 && time.Now().Before(deadline); {
				time.Sleep(200 * time.Millisecond)
			}
			time.Sleep(2500 * time.Millisecond)
			wbadvShot(t, page, dir, "adv-model-3-ai-take")
			wbadvMeta(page, "/reset tavern", 2500*time.Millisecond)
			wbadvShot(t, page, dir, "adv-model-4-tavern")
			wbadvMeta(page, "/lens", 1000*time.Millisecond)
			parts, _ := wbadvSend(page, "I would like to give my coin to the innkeeper", 1, limit)
			t.Logf("lens, free sentence: %s", wbadvPartsText(parts))
			time.Sleep(1200 * time.Millisecond)
			wbadvShot(t, page, dir, "adv-model-5-lens-ai")
			for i, text := range []string{"hand the dragon to the innkeeper", "I want to travel to the moon", "dance with the innkeeper"} {
				parts, _ := wbadvSend(page, text, 1, limit)
				t.Logf("lens, try to be refused %q: %s", text, wbadvPartsText(parts))
				time.Sleep(1200 * time.Millisecond)
				wbadvShot(t, page, dir, fmt.Sprintf("adv-model-6-refused-%d", i+1))
			}
			wbadvMeta(page, "/lens", 800*time.Millisecond)
		})

		var report strings.Builder
		var gate map[string]int
		var gateTool float64
		var gateAI int
		t.Run("bench", func(t *testing.T) {
			results := wbadvBench(t, page, cases, limit)
			text, counts, toolPct, aiParts := wbadvReport("PASS 1: the demo as shipped (strict verb table first, then the model, then the loose table)", results)
			report.WriteString(text)
			t.Logf("pass 1\n%s", text)
			// The verb table reads most of the probe sentences at once, so the model-alone numbers of this pass cannot reach the
			// plan's thresholds by construction; the checks here are the verb table and the right tool of the model.
			for _, r := range results {
				for i, p := range r.Parts {
					if p.Src == "verb" && i < len(r.Want) && p.Actions != r.Want[i] {
						t.Errorf("verb-table command %q read as %s, want %s", p.Text, p.Actions, r.Want[i])
					}
				}
			}
			if aiParts == 0 || toolPct < 85 {
				t.Errorf("right tool on the ai parts is %.1f %% of %d parts, the plan needs 85 %%", toolPct, aiParts)
			}
			t.Logf("pass 1 model alone: en main %d/%d, de main %d/%d, held-back %d/%d", counts["en main model"], counts["en main n"], counts["de main model"], counts["de main n"], counts["held-back (en+de) model"], counts["held-back (en+de) n"])
			if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
				t.Errorf("script errors in the page: %s", got)
			}
		})

		// Pass 2 measures the model on every sentence: a copy of the demo in which the strict verb table is skipped (the
		// shipped source is not changed). This is the number the plan's thresholds (H26) apply to.
		t.Run("bench-model-only", func(t *testing.T) {
			patched := false
			// A second server: the first one remembers the answer to the model question.
			page2 := wbadvOpen(t, wbaiServer(t, fetch), "advmodelonly", "allow", func(file, text string) string {
				const from = "If Classic(p, True) Then Finish p, 1, True: Exit Sub"
				if file == "main.bas" && strings.Contains(text, from) {
					patched = true
					return strings.Replace(text, from, "If False Then Exit Sub", 1)
				}
				return text
			})
			if !patched {
				t.Fatal("the strict verb table call was not found in main.bas")
			}
			results := wbadvBench(t, page2, cases, limit)
			text, counts, toolPct, aiParts := wbadvReport("PASS 2: model only (copy of the demo without the strict verb table; every part goes to the model first)", results)
			report.WriteString("\n\n" + text)
			gate, gateTool, gateAI = counts, toolPct, aiParts
			t.Logf("pass 2\n%s", text)
			if err := os.WriteFile(filepath.Join(dir, "adventure-measure.txt"), []byte(report.String()), 0o644); err != nil {
				t.Fatal(err)
			}
			raw, _ := json.MarshalIndent(results, "", " ")
			_ = os.WriteFile(filepath.Join(dir, "adventure-measure-model-only.json"), raw, 0o644)
			for _, th := range []struct {
				group string
				need  int
			}{{"en main", 17}, {"de main", 22}, {"held-back (en+de)", 4}} {
				if got := gate[th.group+" model"]; got < th.need {
					t.Errorf("%s: the model got %d of %d sentences fully right, the plan needs %d", th.group, got, gate[th.group+" n"], th.need)
				}
			}
			if gateAI == 0 || gateTool < 85 {
				t.Errorf("model only: right tool on the ai parts is %.1f %% of %d parts, the plan needs 85 %%", gateTool, gateAI)
			}
			if got := page2.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
				t.Errorf("script errors in the page: %s", got)
			}
		})
	})
}

// wbadvBench runs the bench in lens mode: per scene a reset, then each sentence, scored on its transcript lines.
func wbadvBench(t *testing.T, page *rod.Page, cases []wbadvCase, limit time.Duration) []wbadvResult {
	t.Helper()
	wbadvMeta(page, "/lens", 1000*time.Millisecond)
	var results []wbadvResult
	for _, scene := range []string{"hall", "tavern"} {
		wbadvMeta(page, "/reset "+scene, 1500*time.Millisecond)
		for _, c := range cases {
			if c.Scene != scene {
				continue
			}
			want := len(c.Expect)
			if want == 0 {
				want = 1
			}
			parts, secs := wbadvSend(page, c.Text, want, limit)
			r := wbadvScore(c, parts, secs)
			results = append(results, r)
			t.Logf("%s %q -> %s (%.1fs)", map[bool]string{true: "ok  ", false: "FAIL"}[r.Exact], c.Text, wbadvPartsText(parts), secs)
		}
	}
	return results
}
