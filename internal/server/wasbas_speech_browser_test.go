package server

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/phonon"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

// wbttsProgram waits for the narrator, speaks one line while it watches the level, then makes a SpeechSound.
const wbttsProgram = `Print NarratorWait()
Print NarratorVoices() > 0
Narrate "Hello from WasBas. The narrator speaks in the browser."
Print Narrating()
Dim peak As Double = 0
Dim t0 As Double = Timer
Do While Narrating() And Timer - t0 < 60
    If NarrationLevel() > peak Then peak = NarrationLevel()
    Sleep 20
Loop
Print peak > 0
Print Narrating()
Dim s As Integer = SpeechSound("Door open.")
Print SoundDuration(s) > 0.3
`

// TestWasBasSpeechBrowser runs the narrator end to end in the installed Chrome. The IDE reads the engine, the Phonon
// model and the installed voices through the real speech routes. The runner starts the two workers, and the program
// hears its line and gets a sound. The bundle comes from WASBAS_SPEECH_DIR (a folder with model/ and voices/) and is
// copied into a temporary Phonon root. Nothing is downloaded, and no model file enters the repository. Gated:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SPEECH_DIR=<bundle> go test ./internal/server -run TestWasBasSpeechBrowser -count=1 -timeout 15m -v
func TestWasBasSpeechBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas speech browser test")
	}
	src := os.Getenv("WASBAS_SPEECH_DIR")
	if src == "" {
		t.Skip("set WASBAS_SPEECH_DIR to a Phonon bundle folder with model/ and voices/")
	}
	t.Setenv("AURAGO_PHONON_DIR", t.TempDir())
	for _, sub := range []string{"model", "voices"} {
		if err := os.CopyFS(filepath.Join(phonon.Root(), sub), os.DirFS(filepath.Join(src, sub))); err != nil {
			t.Fatalf("copy %s: %v", sub, err)
		}
	}
	if err := phonon.ModelReady(phonon.Root()); err != nil {
		t.Fatalf("the bundle in WASBAS_SPEECH_DIR is not usable: %v", err)
	}
	s := wbaiServer(t, nil)
	page := wbttsOpen(t, s, "Speech", wbttsProgram)
	out := wbaiFlat(wbaiOutput(t, page, 1))
	if want := "True / True / True / True / False / True"; !strings.Contains(out, want) {
		t.Fatalf("output %q, want it to contain %q", out, want)
	}
	if bad := page.MustEval(`()=>JSON.stringify(window.failedWasBas.concat(window.fixtureErrors))`).String(); bad != "[]" {
		t.Errorf("failed requests or page errors: %s", bad)
	}
}

// wbttsOpen writes the project, opens it in a Chrome that may play audio without a gesture and starts the run.
func wbttsOpen(t *testing.T, s *Server, name, program string) *rod.Page {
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
	page := wbnbPageWith(t, s, func(l *launcher.Launcher) { l.Set("autoplay-policy", "no-user-gesture-required") })
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	return page
}
