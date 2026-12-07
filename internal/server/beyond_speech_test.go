package server

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"aurago/internal/beyond"
	"aurago/internal/phonon"
)

func TestBeyondStuhkreisSpeech(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.TTS.Provider = "phonon"
	originalReady, originalSynthesize := beyondPhononReady, beyondPhononSynthesize
	t.Cleanup(func() {
		beyondPhononReady, beyondPhononSynthesize = originalReady, originalSynthesize
	})
	beyondPhononReady = func(string, string, string) bool { return true }
	type utterance struct{ locale, voice, text string }
	var spoken []utterance
	beyondPhononSynthesize = func(ctx context.Context, _, _, locale, voice, text string) ([]byte, error) {
		if _, ok := ctx.Deadline(); !ok {
			t.Error("speech has no deadline")
		}
		spoken = append(spoken, utterance{locale, voice, text})
		return []byte("RIFF fixture"), nil
	}
	for _, locale := range []string{"de", "ja"} {
		meta := beyondDecodeBody[beyondMeta](t, e.do(e.read, http.MethodGet, "/meta?locale="+locale, ""))
		if meta.ReadAloud != (locale == "de") {
			t.Fatalf("read aloud availability for %s = %v", locale, meta.ReadAloud)
		}
	}
	rt, err := e.s.acquireBeyond()
	if err != nil {
		t.Fatal(err)
	}
	run, err := rt.store.Create(beyond.KindStuhkreis, map[string]any{"locale": "de"}, func() {})
	if err != nil {
		t.Fatal(err)
	}
	turn := run.Append("turn", map[string]any{"persona": "servant", "text": "Ich höre zu."})
	thinking := run.Append("thinking", map[string]any{"seat": 1})
	summary := run.Append("summary", map[string]any{"persona": "punk", "text": "Das war unser Fazit."})
	run.SetStatus(beyond.StatusFinished, beyond.ReasonLimit)
	speechPath := func(event beyond.Event) string {
		return "/run/" + run.ID + "/speech/" + strconv.FormatInt(event.Seq, 10)
	}
	e.want(t, e.do(e.read, http.MethodPost, speechPath(turn), ""), http.StatusForbidden, "")
	e.want(t, e.do(e.write, http.MethodPost, speechPath(thinking), ""), http.StatusNotFound, "unknown_speech")
	e.want(t, e.do(e.write, http.MethodPost, speechPath(turn), `{"text":"injected text"}`), http.StatusBadRequest, "invalid_request")
	for _, event := range []beyond.Event{turn, summary} {
		w := e.do(e.write, http.MethodPost, speechPath(event), "")
		e.want(t, w, http.StatusOK, "")
		if w.Header().Get("Content-Type") != "audio/wav" || w.Header().Get("Cache-Control") != "no-store" || w.Body.String() != "RIFF fixture" {
			t.Fatal("speech endpoint did not return private WAV audio")
		}
	}
	if len(spoken) != 2 || spoken[0] != (utterance{"de", phonon.DefaultVoiceForGender("de", "male"), "Ich höre zu."}) ||
		spoken[1] != (utterance{"de", phonon.DefaultVoiceForGender("de", "female"), "Das war unser Fazit."}) {
		t.Fatalf("unexpected voices or speech: %+v", spoken)
	}
	e.s.Cfg.TTS.Provider = "sanotts"
	e.want(t, e.do(e.write, http.MethodPost, speechPath(turn), ""), http.StatusServiceUnavailable, "speech_unavailable")
	if len(spoken) != 2 {
		t.Fatal("speech attempted synthesis with Phonon deselected")
	}
}
