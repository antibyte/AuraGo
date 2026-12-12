package interp

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestStudioSoundHandlesAndPrivacy(t *testing.T) {
	src := joinLines(
		`Dim fx As Integer = Bfxr("Coin")`,
		`Dim score As Integer = LoadMidi("assets/score.mid")`,
		`Dim song As Integer = LoadMod("assets/tide.mod")`,
		`Dim pad As Integer = LoadBfxr("assets/pad.bfxr")`,
		`PlaySound fx`, `LoopSound score`, `StopSound score`, `FreeSound pad`,
		`Print fx = 1 AndAlso score = 2 AndAlso song = 3 AndAlso pad = 4`,
		`Print Not SoundPlaying(score) AndAlso SoundDuration(score) = 0 AndAlso SoundPosition(score) = 0`,
		`Print ModOrder(song) = -1 AndAlso ModRow(song) = -1`,
		`SynthPatch 16, "epiano"`, `SynthEnvelope 16, 2, 200, 0.6, 90`,
		`SynthFilter 16, "lowpass", 1700`, `SynthEffect 0, "chorus", 0.3`,
		`SynthNote 16, 65.5, 0`, `SynthStop`, `MidiMessage &H90, 60, 110`,
		`Speak "private line", "private voice"`,
		`Print Not Speaking() AndAlso SpeechVoice(0) = ""`, `StopSpeech`)
	options := Options{Assets: func(string) ([]byte, bool) { return []byte{1}, true }}
	for i, r := range mediaRuns(t, src, options) {
		if r.Stop != StopDone || r.Stdout != "True\nTrue\nTrue\nTrue\n" {
			t.Fatalf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
		log, err := json.Marshal(r.Log)
		if err != nil || strings.Contains(string(log), "private") || strings.Contains(string(log), "wb_speech") {
			t.Errorf("run %d: speech commands must stay out of the media log", i)
		}
	}
}

func TestStudioArgumentErrors(t *testing.T) {
	for _, tc := range []struct {
		src  string
		code int
	}{
		{`SynthPatch 0, "sine"`, 5},
		{`SynthEnvelope 1, 0, 20, 1.1, 0`, 5},
		{`SynthFilter 1, "wrong", 20`, 5},
		{`SynthEffect 17, "reverb", 0.5`, 5},
		{`SynthNote 2, 128`, 5},
		{`SynthStop 2, -2`, 5},
		{`MidiMessage 240, 1, 1`, 5},
		{`Print Bfxr("missing")`, 5},
		{`Speak "hello", "", 0`, 5},
		{`Print LoadMod("../bad.mod")`, 52},
		{`Print LoadMidi("assets/missing.mid")`, 53},
		{`Print LoadBfxr("assets/missing.bfxr")`, 53},
		{"Dim h As Integer = Bfxr(\"jump\")\nFreeSound h\nPlaySound h", 5},
	} {
		for i, r := range mediaRuns(t, tc.src+"\n", Options{}) {
			if r.Stop != StopError || r.Error == nil || int(r.Error.Number) != tc.code {
				t.Errorf("%s run %d: expected %d, got %s error %+v internal %q", tc.src, i, tc.code, r.Stop, r.Error, r.Internal)
			}
		}
	}
}
