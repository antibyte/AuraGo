package tools

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"aurago/internal/config"
	"aurago/internal/localasr"
)

func TestTranscribeAudioNanoDoesNotUseProviders(t *testing.T) {
	var calls atomic.Int32
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls.Add(1) }))
	defer remote.Close()
	cfg := &config.Config{}
	cfg.Whisper.Mode = " COHERE_NANO "
	cfg.Whisper.BaseURL = remote.URL
	cfg.LLM.BaseURL = remote.URL
	for _, provider := range []string{"mistral", "openrouter", "openai"} {
		cfg.Whisper.ProviderType = provider
		cfg.Whisper.Model = "non-whisper"
		if transcriptionMode(cfg) != config.NanoMode {
			t.Fatal("heuristic replaced Nano")
		}
		_, cost, err := TranscribeAudio(t.Context(), "a.ogg", []byte("test"), cfg)
		if !errors.Is(err, localasr.ErrDisabled) || cost != 0 || calls.Load() != 0 {
			t.Fatal(err, cost, calls.Load())
		}
	}
}
