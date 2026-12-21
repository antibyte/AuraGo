package speech

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

type gateRun struct {
	Speed   float64 `json:"speed"`
	Seconds float64 `json:"seconds"`
	Sha     string  `json:"sha"`
	MemA    int64   `json:"memA"`
	MemB    int64   `json:"memB"`
}

type gateVariant struct {
	One  gateRun `json:"one"`
	Pipe gateRun `json:"pipe"`
}

type gateResult struct {
	Error        string      `json:"error,omitempty"`
	Date         string      `json:"date"`
	UserAgent    string      `json:"userAgent"`
	Cores        int         `json:"cores"`
	Text         string      `json:"text"`
	ReferenceSha string      `json:"referenceSha"`
	Plain        gateVariant `json:"plain"`
	Relaxed      gateVariant `json:"relaxed"`
}

// gatePass is the rule of spec 4.2: the pipeline is at least 25 % faster, needs at most 40 % more linear memory than
// one worker, and its audio is bit-identical.
func gatePass(v gateVariant) bool {
	return v.Pipe.Speed >= 1.25*v.One.Speed && float64(v.Pipe.MemA+v.Pipe.MemB) <= 1.4*float64(v.One.MemA) && v.Pipe.Sha == v.One.Sha
}

func mib(n int64) float64 { return float64(n) / (1 << 20) }

// TestSpeechPipelineGate is the stage-1 gate (tools/wasbas-speech/README.md). It runs
// ui/js/wasbas/runtime/tts-worker.js in headless Chrome, as one worker and as the two-worker pipeline, for the plain
// and the relaxed module, and logs speed, linear memory and the decision. It is a maintainer tool:
// AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SPEECH_DIR switch it on. It fails only when the pipeline audio differs from
// the one-worker audio, or the plain audio differs from the Node and wazero reference.
func TestSpeechPipelineGate(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the speech pipeline gate")
	}
	dir := os.Getenv("WASBAS_SPEECH_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SPEECH_DIR to a Phonon bundle folder")
	}
	chrome, ok := launcher.LookPath()
	if !ok {
		t.Skip("Chrome not found")
	}
	repo := filepath.Join("..", "..", "..")
	files := map[string]string{
		"/gate.html":                  filepath.Join("testdata", "gate.html"),
		"/gate.js":                    filepath.Join("testdata", "gate.js"),
		"/tts-worker.js":              filepath.Join(repo, "ui", "js", "wasbas", "runtime", "tts-worker.js"),
		"/wasbas-speech.wasm":         filepath.Join(vendorDir, "wasbas-speech.wasm"),
		"/wasbas-speech-relaxed.wasm": filepath.Join(vendorDir, "wasbas-speech-relaxed.wasm"),
		"/reference.json":             filepath.Join("..", "testdata", "speech", "reference.json"),
		"/model/model.q8.gguf":        filepath.Join(dir, "model", "model.q8.gguf"),
		"/model/tokenizer.json":       filepath.Join(dir, "model", "tokenizer.json"),
		"/model/config.json":          filepath.Join(dir, "model", "config.json"),
	}
	mux := http.NewServeMux()
	for route, file := range files {
		mux.HandleFunc(route, func(w http.ResponseWriter, r *http.Request) { http.ServeFile(w, r, file) })
	}
	mux.Handle("/voices/", http.StripPrefix("/voices/", http.FileServer(http.Dir(filepath.Join(dir, "voices")))))
	srv := httptest.NewServer(mux)
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Minute)
	defer cancel()
	l := launcher.New().Context(ctx).Bin(chrome).Headless(true).NoSandbox(true).Set("disable-gpu").Set("disable-dev-shm-usage")
	defer l.Kill()
	browser := rod.New().Context(ctx).ControlURL(l.MustLaunch()).MustConnect()
	defer browser.MustClose()
	version := browser.MustVersion().Product
	page := browser.MustPage(srv.URL + "/gate.html")
	page.MustWait(`() => window.gateDone === true`)
	var res gateResult
	if err := json.Unmarshal([]byte(page.MustEval(`() => JSON.stringify(window.gateResult)`).String()), &res); err != nil {
		t.Fatal(err)
	}
	if res.Error != "" {
		t.Fatalf("gate page: %s", res.Error)
	}
	decision := "one worker"
	if gatePass(res.Plain) && gatePass(res.Relaxed) {
		decision = "pipeline kept"
	}
	t.Logf("| Variant | One worker | Pipeline | Gain | Memory one | Memory pipeline (A+B) | Ratio | Audio identical |")
	t.Logf("|---|---|---|---|---|---|---|---|")
	for _, v := range []struct {
		name string
		g    gateVariant
	}{{"plain", res.Plain}, {"relaxed", res.Relaxed}} {
		same := v.g.Pipe.Sha == v.g.One.Sha
		if !same {
			t.Errorf("%s: pipeline audio %s differs from one-worker audio %s", v.name, v.g.Pipe.Sha, v.g.One.Sha)
		}
		total := v.g.Pipe.MemA + v.g.Pipe.MemB
		t.Logf("| %s | %.2f | %.2f | %+.0f %% | %.1f MiB | %.1f MiB | %.2f | %v |", v.name, v.g.One.Speed, v.g.Pipe.Speed,
			(v.g.Pipe.Speed/v.g.One.Speed-1)*100, mib(v.g.One.MemA), mib(total), float64(total)/float64(v.g.One.MemA), same)
	}
	if res.Plain.One.Sha != res.ReferenceSha {
		t.Errorf("plain one-worker audio %s differs from the Node and wazero reference %s", res.Plain.One.Sha, res.ReferenceSha)
	}
	line, _ := json.Marshal(struct {
		gateResult
		Chrome   string `json:"chrome"`
		Decision string `json:"decision"`
	}{res, version, decision})
	t.Logf("GATE %s", line)
	t.Logf("decision: %s (Chrome %s, %d cores, %.1f s of audio, %s)", decision, version, res.Cores, res.Plain.One.Seconds, res.Date)
}
