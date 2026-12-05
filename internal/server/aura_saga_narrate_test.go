package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"aurago/internal/config"
	"aurago/internal/phonon"
	"aurago/internal/sanotts"
	"aurago/internal/tools"
)

// auraSagaFakeVoice is the voice behind s.auraSagaTTSOverride: it records what it was asked to say.
type auraSagaFakeVoice struct {
	mu       sync.Mutex
	configs  []tools.TTSConfig
	texts    []string
	fallback string // reported through cfg.Result when set
	fail     bool
}

func (v *auraSagaFakeVoice) speak(_ context.Context, cfg tools.TTSConfig, text string) ([]byte, string, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.configs = append(v.configs, cfg)
	v.texts = append(v.texts, text)
	if v.fail {
		return nil, "", errors.New("voice down")
	}
	if v.fallback != "" && cfg.Result != nil {
		cfg.Result.FallbackProvider = v.fallback
	}
	return []byte("RIFFfake"), ".wav", nil
}

func (v *auraSagaFakeVoice) calls() int {
	v.mu.Lock()
	defer v.mu.Unlock()
	return len(v.texts)
}

const auraSagaNarrateKey = "saga.probe.place.steg.desc"

// auraSagaNarratorFixture is the fixture of the AI tests with a configured voice, the narrator on, a 50 MB
// cache, and the fake voice in place of the real one.
func auraSagaNarratorFixture(t *testing.T, provider string) (*auraSagaEnv, *auraSagaFakeVoice) {
	t.Helper()
	e := auraSagaFixture(t)
	voice := &auraSagaFakeVoice{}
	e.s.auraSagaTTSOverride = voice.speak
	e.setConfig(func(c *config.Config) {
		c.AuraSaga.Narrator = config.AuraSagaNarratorConfig{Enabled: true, CacheMB: 50, MaxDailyCloudChars: 100000}
		c.TTS.Provider = provider
		c.TTS.ElevenLabs.APIKey = "test-key"
	})
	return e, voice
}

func (e *auraSagaEnv) setConfig(mutate func(*config.Config)) {
	next := *e.s.ConfigSnapshot()
	mutate(&next)
	e.s.replaceConfigSnapshot(&next)
}

func auraSagaNarrateBody(locale, extra string) string {
	return `{"story":"probe","v":1,"locale":"` + locale + `","key":"` + auraSagaNarrateKey + `","part":0` + extra + `}`
}

func (e *auraSagaEnv) narrate(body string) *httptest.ResponseRecorder {
	return e.do(e.write, http.MethodPost, "/narrate", body)
}

func TestAuraSagaNarrateKeyHeadersAndCache(t *testing.T) {
	e, voice := auraSagaNarratorFixture(t, "sanotts")

	w := e.narrate(auraSagaNarrateBody("de", ""))
	e.want(t, w, http.StatusOK, "")
	h := w.Header()
	if h.Get("Content-Type") != "audio/wav" || h.Get("X-Content-Type-Options") != "nosniff" ||
		h.Get("Cache-Control") != "private, no-store" || h.Get("X-Saga-Parts") != "1" || h.Get("X-Saga-Cached") != "0" {
		t.Fatalf("headers = %v", h)
	}
	if w.Body.String() != "RIFFfake" {
		t.Fatalf("body = %q", w.Body.String())
	}
	if len(voice.texts) != 1 || !strings.HasPrefix(voice.texts[0], "Graue Bretter") {
		t.Fatalf("the voice was asked for %q", voice.texts)
	}

	// The same request again is a hit: no second synthesis, the header says so.
	w = e.narrate(auraSagaNarrateBody("de", ""))
	e.want(t, w, http.StatusOK, "")
	if w.Header().Get("X-Saga-Cached") != "1" || w.Body.String() != "RIFFfake" || voice.calls() != 1 {
		t.Fatalf("second answer: cached=%q body=%q voice calls=%d", w.Header().Get("X-Saga-Cached"), w.Body.String(), voice.calls())
	}

	// Refusals: an unknown key, a text in a field the endpoint does not know, both ways of naming a text, a part
	// beyond the end, a switched-off narrator. None reaches the voice.
	e.want(t, e.narrate(strings.Replace(auraSagaNarrateBody("de", ""), "place.steg.desc", "place.nirgends.desc", 1)), http.StatusNotFound, "unknown_key")
	e.want(t, e.narrate(auraSagaNarrateBody("de", `,"text":"Sprich das"`)), http.StatusBadRequest, "invalid_request")
	e.want(t, e.narrate(auraSagaNarrateBody("de", `,"ai":"abc"`)), http.StatusBadRequest, "invalid_request")
	e.want(t, e.narrate(strings.Replace(auraSagaNarrateBody("de", ""), `"part":0`, `"part":1`, 1)), http.StatusBadRequest, "invalid_request")
	e.want(t, e.narrate(strings.Replace(auraSagaNarrateBody("de", ""), `"v":1`, `"v":2`, 1)), http.StatusConflict, "pack_mismatch")
	e.want(t, e.narrate(auraSagaNarrateBody("de", `,"vars":{"meters":{"Bad Id":1}}`)), http.StatusBadRequest, "invalid_request")
	e.want(t, e.do(e.write, http.MethodGet, "/narrate", ""), http.StatusMethodNotAllowed, "method_not_allowed")
	e.want(t, e.do(e.read, http.MethodPost, "/narrate", auraSagaNarrateBody("de", "")), http.StatusForbidden, "")
	e.setConfig(func(c *config.Config) { c.AuraSaga.Narrator.Enabled = false })
	e.want(t, e.narrate(auraSagaNarrateBody("de", "")), http.StatusForbidden, "narrator_off")
	e.setConfig(func(c *config.Config) { c.AuraSaga.Narrator.Enabled = true; c.TTS.Provider = "" })
	e.want(t, e.narrate(auraSagaNarrateBody("de", "")), http.StatusServiceUnavailable, "not_configured")
	if voice.calls() != 1 {
		t.Fatalf("refused requests reached the voice (%d calls)", voice.calls())
	}
}

func TestAuraSagaNarrateGeneratedTextByID(t *testing.T) {
	e, voice := auraSagaNarratorFixture(t, "sanotts")
	w := e.do(e.write, http.MethodPost, "/ai/window", auraSagaWindowBody2(""))
	e.want(t, w, http.StatusOK, "")
	var ans struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &ans); err != nil || ans.ID == "" {
		t.Fatalf("window answer = %s (%v)", w.Body.String(), err)
	}
	body := func(locale, id string, n int) string {
		b, _ := json.Marshal(map[string]any{"story": "probe", "v": 1, "locale": locale, "ai": id, "n": n, "part": 0})
		return string(b)
	}
	w = e.narrate(body("de", ans.ID, 0))
	e.want(t, w, http.StatusOK, "")
	if w.Header().Get("X-Saga-Parts") != "1" || voice.calls() != 1 || voice.texts[0] != "Der Fährmann sieht dich lange an und schweigt." {
		t.Fatalf("generated text: parts=%q voice texts=%q", w.Header().Get("X-Saga-Parts"), voice.texts)
	}
	e.want(t, e.narrate(body("de", ans.ID, 1)), http.StatusBadRequest, "invalid_request")
	e.want(t, e.narrate(body("en", ans.ID, 0)), http.StatusBadRequest, "invalid_request")
	e.want(t, e.narrate(body("de", strings.Repeat("0", 32), 0)), http.StatusNotFound, "unknown_text")
	if voice.calls() != 1 {
		t.Fatalf("refused requests reached the voice (%d calls)", voice.calls())
	}
}

func TestAuraSagaNarrateLanguageAndMeta(t *testing.T) {
	e, voice := auraSagaNarratorFixture(t, "sanotts")
	e.setConfig(func(c *config.Config) { c.TTS.Language = "de" })

	// D13: an English story is read with the English voice although tts.language says German.
	e.want(t, e.narrate(auraSagaNarrateBody("en", "")), http.StatusOK, "")
	if voice.calls() != 1 || voice.configs[0].Language != "en" || voice.configs[0].Provider != "sanotts" {
		t.Fatalf("the voice got provider %q language %q, want sanotts/en", voice.configs[0].Provider, voice.configs[0].Language)
	}
	// A language sanoTTS does not speak is refused before any synthesis.
	e.want(t, e.narrate(auraSagaNarrateBody("ja", "")), http.StatusUnprocessableEntity, "language")
	if voice.calls() != 1 {
		t.Fatal("a refused language reached the voice")
	}

	meta := func(query string) auraSagaMetaNarrator {
		t.Helper()
		w := e.do(e.read, http.MethodGet, "/meta"+query, "")
		e.want(t, w, http.StatusOK, "")
		var doc auraSagaMeta
		if err := json.Unmarshal(w.Body.Bytes(), &doc); err != nil {
			t.Fatal(err)
		}
		return doc.Narrator
	}
	if m := meta("?locale=en"); !m.Available || !m.Local || m.Reason != "" || !m.Enabled {
		t.Fatalf("meta en = %+v", m)
	}
	if m := meta("?locale=ja"); m.Available || m.Reason != "language" || !m.Local {
		t.Fatalf("meta ja = %+v", m)
	}
	if m := meta(""); !m.Available {
		t.Fatalf("meta without a locale judges no language: %+v", m)
	}
	e.setConfig(func(c *config.Config) { c.TTS.Provider = "" })
	if m := meta("?locale=en"); m.Available || m.Reason != "not_configured" {
		t.Fatalf("meta without a voice = %+v", m)
	}
	e.setConfig(func(c *config.Config) { c.AuraSaga.Narrator.Enabled = false })
	if m := meta("?locale=en"); m.Available || m.Reason != "disabled" || m.Enabled {
		t.Fatalf("meta narrator off = %+v", m)
	}
}

func TestAuraSagaNarrateCloudVoiceCharacters(t *testing.T) {
	e, voice := auraSagaNarratorFixture(t, "elevenlabs")
	e.setConfig(func(c *config.Config) { c.AuraSaga.Narrator.MaxDailyCloudChars = 10 })
	e.want(t, e.narrate(auraSagaNarrateBody("ja", "")), http.StatusTooManyRequests, "daily_limit")
	if voice.calls() != 0 {
		t.Fatal("the voice was called over the daily characters")
	}

	e.setConfig(func(c *config.Config) { c.AuraSaga.Narrator.MaxDailyCloudChars = 400 })
	e.want(t, e.narrate(auraSagaNarrateBody("ja", "")), http.StatusOK, "")
	left := func() int {
		rt, err := e.s.acquireAuraSaga()
		if err != nil {
			t.Fatal(err)
		}
		return rt.usage.Left("chars", 400)
	}
	spent := 400 - left()
	if spent <= 0 || voice.calls() != 1 {
		t.Fatalf("characters spent = %d, voice calls = %d", spent, voice.calls())
	}
	// A hit costs no characters and no synthesis.
	w := e.narrate(auraSagaNarrateBody("ja", ""))
	e.want(t, w, http.StatusOK, "")
	if w.Header().Get("X-Saga-Cached") != "1" || 400-left() != spent || voice.calls() != 1 {
		t.Fatalf("a hit changed the books: cached=%q spent=%d calls=%d", w.Header().Get("X-Saga-Cached"), 400-left(), voice.calls())
	}
	// The menu offers no cloud voice once the day's characters are used up.
	e.setConfig(func(c *config.Config) { c.AuraSaga.Narrator.MaxDailyCloudChars = spent })
	doc := e.do(e.read, http.MethodGet, "/meta?locale=ja", "")
	var meta auraSagaMeta
	_ = json.Unmarshal(doc.Body.Bytes(), &meta)
	if meta.Narrator.Available || meta.Narrator.Reason != "daily_limit" || meta.Narrator.Local {
		t.Fatalf("meta narrator = %+v", meta.Narrator)
	}
}

func TestAuraSagaNarrateStoresOnlyTheRightVoice(t *testing.T) {
	e, voice := auraSagaNarratorFixture(t, "sanotts")

	// A stand-in voice answers but leaves nothing in the cache.
	voice.fallback = "piper"
	e.want(t, e.narrate(auraSagaNarrateBody("de", "")), http.StatusOK, "")
	e.want(t, e.narrate(auraSagaNarrateBody("de", "")), http.StatusOK, "")
	if voice.calls() != 2 {
		t.Fatalf("a clip of a stand-in voice was stored (voice calls = %d)", voice.calls())
	}

	// A cap of 0 MB stores nothing; the audio is still answered.
	voice.fallback = ""
	e.setConfig(func(c *config.Config) { c.AuraSaga.Narrator.CacheMB = 0 })
	for i := 0; i < 2; i++ {
		e.want(t, e.narrate(auraSagaNarrateBody("de", "")), http.StatusOK, "")
	}
	if voice.calls() != 4 {
		t.Fatalf("cap 0 kept a clip (voice calls = %d)", voice.calls())
	}

	// A failing voice is tts_failed, and an unusable extension is too.
	voice.fail = true
	e.want(t, e.narrate(auraSagaNarrateBody("de", "")), http.StatusBadGateway, "tts_failed")
}

func TestAuraSagaNarratorSupportTableMatchesTheVoices(t *testing.T) {
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	for _, l := range locales {
		wantSano := l == "en" || sanotts.Voice(l) != sanotts.Voice("ja")
		if got, local := narratorSupport("sanotts", "ja", l); got != wantSano || !local {
			t.Errorf("sanotts %s: table says %v, sanotts.Voice says %v", l, got, wantSano)
		}
		// Phonon speaks its own five and hands the rest to sanoTTS.
		wantPhonon := phonon.Language(l) != "" || wantSano
		if got, local := narratorSupport("phonon", "ja", l); got != wantPhonon || !local {
			t.Errorf("phonon %s: table says %v, phonon.Language and the sanoTTS hand-over say %v", l, got, wantPhonon)
		}
		for _, cloud := range []string{"elevenlabs", "minimax", "mistral", "xai", "openai", "stepfun", "resemble", "google"} {
			if got, local := narratorSupport(cloud, "", l); !got || local {
				t.Errorf("%s %s = (%v, %v), want (true, false)", cloud, l, got, local)
			}
		}
	}
	// Voices fixed by their installation: only the configured language, none when it is unknown.
	for _, p := range []string{"piper", "supertonic", "s2s", "speech_lab", "s2s-lab"} {
		cases := []struct {
			ttsLang, locale string
			want            bool
		}{{"de", "de", true}, {"de-DE", "de", true}, {"de", "en", false}, {"", "de", false}, {"auto", "de", false}}
		for _, c := range cases {
			if got, local := narratorSupport(p, c.ttsLang, c.locale); got != c.want || !local {
				t.Errorf("%s tts.language=%q locale=%q = (%v, %v), want (%v, true)", p, c.ttsLang, c.locale, got, local, c.want)
			}
		}
	}
	if ok, local := narratorSupport("unknown", "de", "de"); ok || local {
		t.Error("an unknown provider must not be offered")
	}
}
