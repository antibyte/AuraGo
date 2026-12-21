package interp

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

// fakeSpeech has two voices and answers every text with half a second of silence; it records its calls.
type fakeSpeech struct {
	calls    int
	voice    int
	language string
	deadline bool
}

func (f *fakeSpeech) Voices() []SpeechVoice {
	return []SpeechVoice{{Name: "Zoey", Language: "en"}, {Name: "Nele", Language: "de"}}
}

func (f *fakeSpeech) Synthesize(ctx context.Context, voice int, language, text string) ([]float32, []float32, error) {
	time.Sleep(2 * time.Millisecond)
	_, f.deadline = ctx.Deadline()
	f.calls++
	f.voice, f.language = voice, language
	return make([]float32, 12000), make([]float32, 8000), nil
}

func (f *fakeSpeech) Close() {}

// TestTTSWithProvider: Narrate checks its voice but makes no audio; SpeechSound gives a sound with a duration that
// PlaySound accepts; the command log never shows a wb_tts row or the text; an unknown voice gives 96; a used-up
// budget gives 95.
func TestTTSWithProvider(t *testing.T) {
	src := joinLines(
		`Print NarratorWait() & " " & NarratorVoices() & " " & NarratorVoice(1) & " " & NarratorLanguage(1)`,
		`Narrate "Hallo Welt.", "nele"`,
		`Print Narrating() & " " & NarrationLevel()`,
		`Dim s As Integer = SpeechSound("Hallo Welt.", "de")`,
		`Print SoundDuration(s) = 0.5`,
		`PlaySound s`,
		`Try`,
		`    Narrate "Hallo Welt.", "Nobody"`,
		`Catch e As RuntimeError`,
		`    Print "narrate " & e.Number`,
		`End Try`,
		`Try`,
		`    Dim t As Integer = SpeechSound("Hallo Welt.", "Nobody")`,
		`Catch e As RuntimeError`,
		`    Print "sound " & e.Number`,
		`End Try`)
	f := &fakeSpeech{}
	for i, r := range mediaRuns(t, src, Options{Speech: f}) {
		if r.Stop != StopDone || r.Stdout != "True 2 Nele de\nFalse 0\nTrue\nnarrate 96\nsound 96\n" {
			t.Fatalf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
		log, err := json.Marshal(r.Log)
		if err != nil || strings.Contains(string(log), "wb_tts") || strings.Contains(string(log), "Hallo") || r.Log.Counts["wb_snd.play_sound"] != 1 {
			t.Errorf("run %d: command log %s", i, log)
		}
	}
	if f.calls != 2 || f.voice != 1 || f.language != "de" || !f.deadline {
		t.Fatalf("provider calls %d voice %d language %q deadline %v; want 2, 1, de, true", f.calls, f.voice, f.language, f.deadline)
	}
	src = joinLines(
		`Dim a As Integer = SpeechSound("One.")`,
		`Print a > 0`,
		`Print NarratorReady()`,
		`Try`,
		`    Dim b As Integer = SpeechSound("Two.")`,
		`Catch e As RuntimeError`,
		`    Print "budget " & e.Number`,
		`End Try`)
	g := &fakeSpeech{}
	for i, r := range mediaRuns(t, src, Options{Speech: g, SpeechBudget: time.Nanosecond}) {
		if r.Stop != StopDone || r.Stdout != "True\nFalse\nbudget 95\n" {
			t.Fatalf("budget run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
	if g.calls != 2 {
		t.Fatalf("budget: provider calls %d, want 2 (one per run)", g.calls)
	}
}
