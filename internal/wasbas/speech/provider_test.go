package speech

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/wasbas/service"
)

// TestProviderRunsSpeechSound runs a program with the real model through service.Run and the interpreter. It proves
// the bundle layout, the lazy load of the model and a voice, and the slot. WASBAS_SPEECH_DIR names a Phonon bundle
// folder (model/, voices/).
func TestProviderRunsSpeechSound(t *testing.T) {
	dir := os.Getenv("WASBAS_SPEECH_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SPEECH_DIR to a Phonon bundle folder")
	}
	if !Supported() {
		t.Skip("the wazero compiler does not run on this platform")
	}
	wasm, err := os.ReadFile(filepath.Join(vendorDir, "wasbas-speech.wasm"))
	if err != nil {
		t.Fatal(err)
	}
	p := NewProvider(wasm, dir, "")
	defer p.Close()
	if len(p.Voices()) == 0 {
		t.Fatalf("no installed voice in %s", dir)
	}
	src := "Print NarratorWait()\nDim s As Integer = SpeechSound(\"Willkommen an Bord.\", \"de\")\nPrint SoundDuration(s) > 0\n"
	proj, err := service.Project([]service.File{{Path: "main.bas", Text: src}}, "")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	r := service.Run(ctx, proj, service.RunOptions{Speech: p})
	if r.Status != "done" || r.Stdout != "True\nTrue\n" {
		t.Fatalf("status %s stdout %q error %+v", r.Status, r.Stdout, r.Error)
	}
	if !p.held || len(slot) != 1 {
		t.Fatal("the provider does not hold the speech slot after a call")
	}
	p.Close()
	if len(slot) != 0 {
		t.Fatal("Close did not free the speech slot")
	}
}
