package server

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"aurago/internal/beyond"
	"aurago/internal/config"
	"aurago/internal/phonon"
)

var beyondPhononReady = func(root, dataDir, locale string) bool {
	if phonon.Ready(root) != nil {
		return false
	}
	for _, gender := range []string{"male", "female"} {
		if _, err := phonon.VoicePath(root, dataDir, phonon.DefaultVoiceForGender(locale, gender)); err != nil {
			return false
		}
	}
	return true
}

var beyondPhononSynthesize = phonon.Synthesize

func beyondSpeechAvailable(cfg *config.Config, root, locale string) bool {
	return cfg.Beyond.Enabled && strings.EqualFold(strings.TrimSpace(cfg.TTS.Provider), "phonon") &&
		phonon.Language(locale) != "" && beyondPhononReady(root, cfg.Directories.DataDir, locale)
}

// handleBeyondSpeech reads an accepted contribution, summary or episode line from the run's event buffer.
func handleBeyondSpeech(s *Server, w http.ResponseWriter, r *http.Request, id, sequence string) {
	if !beyondMethod(w, r, http.MethodPost) {
		return
	}
	cfg, ok := beyondAuthorize(s, w, r, desktopScopeWrite, desktopWrite)
	if !ok {
		return
	}
	seq, err := strconv.ParseInt(sequence, 10, 64)
	if err != nil || seq < 1 {
		writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The speech event sequence is not valid.")
		return
	}
	var body struct{}
	if !beyondDecodeOptional(w, r, &body, beyondCastBody) {
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	run, found := rt.store.Get(id)
	if !found || (run.Kind != beyond.KindStuhkreis && run.Kind != beyond.KindIncognito && run.Kind != beyond.KindOracle) {
		writeBeyondError(w, http.StatusNotFound, "unknown_run", "This run is not known.")
		return
	}
	events, _ := run.Events(seq - 1)
	if len(events) == 0 || events[0].Seq != seq ||
		(run.Kind == beyond.KindStuhkreis && events[0].Type != "turn" && events[0].Type != "summary") ||
		(run.Kind != beyond.KindStuhkreis && events[0].Type != "dialogue") {
		writeBeyondError(w, http.StatusNotFound, "unknown_speech", "This contribution is not available.")
		return
	}
	locale, _ := run.Snapshot()["locale"].(string)
	persona, _ := events[0].Data["persona"].(string)
	message, _ := events[0].Data["text"].(string)
	root := phonon.Root()
	voice := phonon.DefaultVoice(locale, persona)
	if voice == "" || !beyondSpeechAvailable(cfg, root, locale) {
		writeBeyondError(w, http.StatusServiceUnavailable, "speech_unavailable", "Phonon is unavailable for this run.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	wav, err := beyondPhononSynthesize(ctx, root, cfg.Directories.DataDir, locale, voice, message)
	if err != nil {
		writeBeyondError(w, http.StatusServiceUnavailable, "speech_unavailable", "Phonon could not generate this contribution.")
		return
	}
	w.Header().Set("Content-Type", "audio/wav")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(wav)
}
