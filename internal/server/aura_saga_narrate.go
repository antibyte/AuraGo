package server

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/aurasaga"
	"aurago/internal/tools"
)

const (
	auraSagaNarrateLimit    = 8 << 10
	auraSagaNarrateDeadline = 45 * time.Second
	auraSagaNarrateMaxParts = 64
	// auraSagaNarrateMaxAudio bounds one clip; the cache refuses more than this too.
	auraSagaNarrateMaxAudio = 8 << 20
	// auraSagaNarrateFormat is the version in front of every cache key; raise it to drop all old clips.
	auraSagaNarrateFormat = "v1"
)

// auraSagaNarrateVars are the values the markers of a story text need (contract 2.6).
type auraSagaNarrateVars struct {
	Meters  map[string]int    `json:"meters"`
	Records map[string]string `json:"records"`
	Known   []string          `json:"known"`
}

// auraSagaNarrateRequest names a text, never carries one: exactly one of Key (a story text key) and AI (the id of
// a generated answer of this server) is set.
type auraSagaNarrateRequest struct {
	Story  string               `json:"story"`
	V      int                  `json:"v"`
	Locale string               `json:"locale"`
	Key    string               `json:"key"`
	AI     string               `json:"ai"`
	N      int                  `json:"n"`
	Part   int                  `json:"part"`
	Vars   *auraSagaNarrateVars `json:"vars"`
}

// narratorSupport says whether the configured voice speaks locale and whether it runs on this machine. The
// result for a provider that is not in the table is (false, false). ttsLanguage is the configured tts.language;
// only the voices whose language is fixed by their installation use it. For phonon and sanotts the row does not
// depend on it: the handler sets the speech language to the locale itself.
func narratorSupport(provider, ttsLanguage, locale string) (ok, local bool) {
	locale = strings.ToLower(strings.TrimSpace(locale))
	switch strings.ToLower(strings.TrimSpace(provider)) {
	case "phonon":
		// Phonon hands cs and it to sanoTTS.
		return inList(locale, "de", "en", "es", "fr", "pt", "cs", "it"), true
	case "sanotts":
		return inList(locale, "cs", "de", "en", "es", "fr", "it", "pt"), true
	case "piper", "supertonic", "s2s", "speech_lab", "s2s-lab":
		lang := strings.ToLower(strings.TrimSpace(ttsLanguage))
		if lang == "" || lang == "auto" || len(lang) < 2 || len(locale) < 2 {
			return false, true
		}
		return lang[:2] == locale[:2], true
	case "elevenlabs", "minimax", "mistral", "xai", "openai", "stepfun", "resemble", "google":
		return locale != "", false
	}
	return false, false
}

func inList(s string, list ...string) bool {
	for _, v := range list {
		if s == v {
			return true
		}
	}
	return false
}

// handleAuraSagaNarrate answers POST narrate: the audio of one speech chunk of one text.
func handleAuraSagaNarrate(s *Server, w http.ResponseWriter, r *http.Request) {
	if !auraSagaMethod(w, r, http.MethodPost) {
		return
	}
	cfg, ok := auraSagaAuthorize(s, w, r, desktopScopeWrite, desktopRead)
	if !ok {
		return
	}
	start := time.Now()
	var req auraSagaNarrateRequest
	code, cached := "invalid_request", false
	defer func() {
		if s.Logger != nil {
			s.Logger.Info("[AuraSaga] narrate", "story", req.Story, "locale", req.Locale,
				"duration_ms", time.Since(start).Milliseconds(), "code", code, "cached", cached)
		}
	}()
	fail := func(status int, c, message string) {
		code = c
		writeAuraSagaError(w, status, c, message)
	}

	if !auraSagaDecode(w, r, &req, auraSagaNarrateLimit) {
		return
	}
	if (req.Key == "") == (req.AI == "") || req.Part < 0 || req.Part >= auraSagaNarrateMaxParts {
		fail(http.StatusBadRequest, "invalid_request", "Name exactly one text and a part from 0 to 63.")
		return
	}
	if !cfg.AuraSaga.Narrator.Enabled {
		fail(http.StatusForbidden, "narrator_off", "The narrator is switched off.")
		return
	}
	rt, ok := s.auraSagaRuntimeOrError(w)
	if !ok {
		code = "not_configured"
		return
	}
	story, ok := auraSagaStory(w, rt, req.Story, req.V, req.Locale)
	if !ok {
		return
	}

	// The voice. Narration reads in the language of the text whatever tts.language says (D13).
	if !tools.TTSReady(cfg, tools.TTSRouteTool) {
		fail(http.StatusServiceUnavailable, "not_configured", "No speech output is configured.")
		return
	}
	ttsCfg := tools.BuildTTSConfig(cfg, tools.TTSRouteTool, req.Locale)
	if p := strings.ToLower(strings.TrimSpace(ttsCfg.Provider)); p == "phonon" || p == "sanotts" {
		ttsCfg.Language = req.Locale
	}
	supported, local := narratorSupport(ttsCfg.Provider, cfg.TTS.Language, req.Locale)
	if !supported {
		fail(http.StatusUnprocessableEntity, "language", "The configured voice does not speak this language.")
		return
	}

	// The text.
	var text string
	if req.Key != "" {
		table, err := rt.loader.Text(story.ID, req.Locale)
		if err != nil {
			fail(http.StatusNotFound, "unknown_story", "The story text is not available.")
			return
		}
		var vars aurasaga.Vars
		if req.Vars != nil {
			vars = aurasaga.Vars{Meters: req.Vars.Meters, Records: req.Vars.Records, Known: req.Vars.Known}
		}
		text, err = aurasaga.ResolveText(story, table, req.Key, vars)
		switch {
		case errors.Is(err, aurasaga.ErrUnknownKey):
			fail(http.StatusNotFound, "unknown_key", "This text key is not known.")
			return
		case errors.Is(err, aurasaga.ErrBadVars):
			fail(http.StatusBadRequest, "invalid_request", "The values for the text are not valid.")
			return
		case err != nil:
			fail(http.StatusInternalServerError, "invalid_request", "The text could not be prepared.")
			return
		}
	} else {
		storyID, locale, paragraphs, found := rt.texts.Get(req.AI)
		if !found {
			fail(http.StatusNotFound, "unknown_text", "This generated text is gone.")
			return
		}
		if storyID != story.ID || locale != req.Locale || req.N < 0 || req.N >= len(paragraphs) {
			fail(http.StatusBadRequest, "invalid_request", "The generated text does not match the request.")
			return
		}
		text = paragraphs[req.N]
	}
	var chunks []string
	if strings.TrimSpace(text) != "" {
		chunks = aurasaga.SpeechChunks(text, tools.TTSSpeechChunkLimit(ttsCfg.Provider))
	}
	if len(chunks) == 0 {
		code = "empty"
		w.Header().Set("X-Saga-Parts", "0")
		w.Header().Set("Cache-Control", "private, no-store")
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if req.Part >= len(chunks) {
		fail(http.StatusBadRequest, "invalid_request", "The part is beyond the end of the text.")
		return
	}
	chunk := chunks[req.Part]
	parts := len(chunks)

	// The cache: a hit is answered at once and costs nothing.
	ttsKey, speaker := tools.TTSCacheKey(ttsCfg, chunk)
	cacheKey := aurasaga.CacheKey(auraSagaNarrateFormat, ttsKey)
	cache := rt.narrationCache(int64(cfg.AuraSaga.Narrator.CacheMB) << 20)
	if cache != nil {
		if data, ext, hit := cache.Get(cacheKey); hit {
			code, cached = "ok", true
			writeAuraSagaAudio(w, data, ext, parts, true)
			return
		}
	}

	// A miss: a slot, then (cloud voice) the characters, then the synthesis.
	release, ok := auraSagaTakeSlot(rt.narratorSlots)
	if !ok {
		fail(http.StatusTooManyRequests, "busy", "The narrator is busy.")
		return
	}
	defer release()
	if !local {
		chars := utf8.RuneCountInString(chunk)
		if !rt.usage.Reserve(aurasaga.UsageChars, chars, cfg.AuraSaga.Narrator.MaxDailyCloudChars) {
			fail(http.StatusTooManyRequests, "daily_limit", "The daily limit of cloud voice characters is used up.")
			return
		}
		// Not given back from here on: the provider may bill what it received.
	}
	ctx, cancel := context.WithTimeout(r.Context(), auraSagaNarrateDeadline)
	defer cancel()
	var meta tools.TTSSynthesisMeta
	ttsCfg.Result = &meta
	var (
		data []byte
		ext  string
		err  error
	)
	if s.auraSagaTTSOverride != nil {
		data, ext, err = s.auraSagaTTSOverride(ctx, ttsCfg, chunk)
	} else {
		data, ext, err = tools.TTSSynthesizeInMemoryContext(ctx, ttsCfg, chunk)
	}
	ext = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(ext), "."))
	if err != nil || len(data) == 0 || len(data) > auraSagaNarrateMaxAudio || !auraSagaAudioExt(ext) {
		fail(http.StatusBadGateway, "tts_failed", "The voice could not speak this text.")
		return
	}

	// Store the clip unless a stand-in voice spoke it; a failing Put still answers the audio.
	if cache != nil && (meta.FallbackProvider == "" || strings.EqualFold(meta.FallbackProvider, speaker)) {
		if err := cache.Put(cacheKey, ext, data); err != nil && s.Logger != nil {
			s.Logger.Warn("[AuraSaga] narration clip not stored", "story", story.ID)
		}
	}
	code = "ok"
	writeAuraSagaAudio(w, data, ext, parts, false)
}

func auraSagaAudioExt(ext string) bool {
	switch ext {
	case "mp3", "wav", "ogg", "flac":
		return true
	}
	return false
}

// writeAuraSagaAudio answers 200 with one clip. ext has no dot.
func writeAuraSagaAudio(w http.ResponseWriter, data []byte, ext string, parts int, cached bool) {
	h := w.Header()
	h.Set("Content-Type", chatVoiceAudioMIMEType("voice."+ext))
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cache-Control", "private, no-store")
	h.Set("X-Saga-Parts", strconv.Itoa(parts))
	if cached {
		h.Set("X-Saga-Cached", "1")
	} else {
		h.Set("X-Saga-Cached", "0")
	}
	h.Set("Content-Length", strconv.Itoa(len(data)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}
