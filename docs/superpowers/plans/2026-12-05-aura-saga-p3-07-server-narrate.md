### Task 7: Server: the narrator endpoint

`POST narrate` answers the audio of one speech chunk of one text. The request names the text and never carries it: a text key of the shipped story table (with the few values its markers need), or the id of a text this server generated (Task 6 keeps those for two hours). A long text is cut into chunks at sentence ends; the client asks for `part` 0, reads the header `X-Saga-Parts` and asks for the rest.

- **The voice** is the one AuraGo is configured with (`tools.BuildTTSConfig`, route `tools.TTSRouteTool`). `narratorSupport(provider, ttsLanguage, locale)` is the table that says whether that voice speaks the language of the story text and whether it runs on this machine. For `phonon` and `sanotts` the handler sets the speech language to the request locale whatever `tts.language` says (decision D13). A voice that does not speak the locale answers 422 `language`; the game then stays silent.
- **The cache** is `aurasaga.Cache` under `<data dir>/aura-saga/narration`, capped by `aura_saga.narrator.cache_mb` (0 keeps nothing). Its key comes from `tools.TTSCacheKey`, a new exported neighbour of the speech cache's own key function: it resolves the config as the synthesis does, so the key names the voice that really speaks. A hit costs no slot and no characters. A clip that a stand-in voice spoke is answered but not stored.
- **The cost** of a cloud voice is bounded by `aura_saga.narrator.max_daily_cloud_chars`: the characters of a chunk are reserved before the synthesis and not given back, because the provider may bill what it received. A local voice is not counted. Two syntheses run at a time; a third answers 429 `busy`.
- **`meta`** asks the same functions as the endpoint, so the menu never offers a voice the endpoint would refuse: the reasons are `disabled`, `not_configured`, `language` (only when the query names a locale) and `daily_limit`.
- One info line per request with story, locale, duration, code and whether the clip came from the cache. The text is never logged.

Tests use a fake voice through `s.auraSagaTTSOverride`. Contract: sections 3.6, 5 and 11.

**Files:**
- Test: `internal/tools/tts_cache_key_test.go`
- Test: `internal/server/aura_saga_narrate_test.go`
- Test: `internal/server/aura_saga_handlers_test.go` (one assertion)
- Modify: `internal/tools/tts.go` (one new function)
- Create: `internal/server/aura_saga_narrate.go`
- Modify: `internal/server/aura_saga_service.go` (the narrator slots and the clip cache)
- Modify: `internal/server/aura_saga_handlers.go` (the route and the `narrator` part of `meta`)

- [ ] **Step 1: Write the failing test of the cache key**

One test: the key names the provider that will speak, and it changes with the text and with the language.

File: `internal/tools/tts_cache_key_test.go`

```go
package tools

import "testing"

func TestTTSCacheKeyNamesTheSpeakerAndChangesWithTextAndLanguage(t *testing.T) {
	base := TTSConfig{Provider: "SanoTTS", Language: "de"}
	key, provider := TTSCacheKey(base, "Guten Abend.")
	if provider != "sanotts" {
		t.Fatalf("provider = %q, want sanotts", provider)
	}
	if again, _ := TTSCacheKey(base, "Guten Abend."); again != key {
		t.Fatal("the key is not stable for the same config and text")
	}
	if other, _ := TTSCacheKey(base, "Guten Morgen."); other == key {
		t.Fatal("the key does not change with the text")
	}
	en := base
	en.Language = "en"
	if other, _ := TTSCacheKey(en, "Guten Abend."); other == key {
		t.Fatal("the key does not change with the language")
	}
	if key != ttsCacheKey(base, "Guten Abend.") {
		t.Fatal("a config that needs no resolving must give ttsCacheKey unchanged")
	}

	// Phonon hands a language it does not speak to sanoTTS before it caches; the key follows the speaker.
	phononCS := TTSConfig{Provider: "phonon", Language: "cs"}
	if _, speaker := TTSCacheKey(phononCS, "Dobry den."); speaker != "sanotts" {
		t.Fatalf("speaker for phonon+cs = %q, want sanotts", speaker)
	}
}
```

- [ ] **Step 2: Run it and see the package fail to compile**

`TTSCacheKey` does not exist yet.

Run: `go test ./internal/tools -run "(?i)(TTSCacheKey)" -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL	aurago/internal/tools [build failed]`

- [ ] **Step 3: Check the blast radius before you touch `tts.go`**

Result of the GitNexus impact check for the existing symbol next to this task's edit (`direction: "upstream"`; the index was 26 commits behind `HEAD`):

| Symbol | File | Risk | What this task does to it |
|---|---|---|---|
| `ttsCacheKey` | `internal/tools/tts.go` | **HIGH** | Nothing. A new exported function `TTSCacheKey` is added below it and calls it. |

**Warning (HIGH).** `ttsCacheKey` names the cache file of every sentence AuraGo speaks: chat voice, missions, Storymaker. A change of its result would orphan every cached clip of the installation. Do not edit it, and do not edit `resolvePhononTTSConfig`, which the new function also calls. If the diff of the next step does not apply, add the new function by hand below `ttsCacheKey` and change no existing line of the file.

The other functions this task changes (`auraSagaMetaNarrator` and the router in `aura_saga_handlers.go`, the runtime in `aura_saga_service.go`) were written in Task 6 and are called from those files only.

Run the check again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If a result is now higher than the table says, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search.


- [ ] **Step 4: Add `TTSCacheKey` below `ttsCacheKey`**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/internal/tools/tts.go b/internal/tools/tts.go
--- a/internal/tools/tts.go
+++ b/internal/tools/tts.go
@@ -266,6 +266,14 @@ func ttsCacheKey(cfg TTSConfig, text string) string {
 	}
 }
 
+// TTSCacheKey returns the key of the speech cache for text under cfg, and the provider that will speak it. It
+// resolves the config as the synthesis path does before it caches (Phonon hands a language it does not speak, or
+// a voice that is not installed, to sanoTTS), so the key names the voice that really speaks.
+func TTSCacheKey(cfg TTSConfig, text string) (key, provider string) {
+	resolved := resolvePhononTTSConfig(cfg)
+	return ttsCacheKey(resolved, text), strings.ToLower(strings.TrimSpace(resolved.Provider))
+}
+
 func ttsAudioExtension(cfg TTSConfig) string {
 	switch strings.ToLower(strings.TrimSpace(cfg.Provider)) {
 	case "piper", "sanotts", "phonon":
```

- [ ] **Step 5: Run the test**

Run: `go test ./internal/tools -run "(?i)(TTSCacheKey)" -count=1`

Expected: exit code 0.

- [ ] **Step 6: Write the failing tests of the endpoint**

Six tests: a text key with its headers and the cache; a generated text by its id; the language and what `meta` says; the characters of a cloud voice; a clip of a stand-in voice is not stored; the voice table against the language lists of Phonon and sanoTTS.

File: `internal/server/aura_saga_narrate_test.go`

```go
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
```

- [ ] **Step 7: Change one assertion of the handler tests**

Task 6 asserted that `POST narrate` answers "not found". The route exists from now on, and an empty body is an invalid request. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/internal/server/aura_saga_handlers_test.go b/internal/server/aura_saga_handlers_test.go
--- a/internal/server/aura_saga_handlers_test.go
+++ b/internal/server/aura_saga_handlers_test.go
@@ -170,7 +170,7 @@ func TestAuraSagaGatesMethodsAndBodyLimits(t *testing.T) {
 	}
 	e.want(t, e.do(e.write, http.MethodGet, "/ai/window", ""), http.StatusMethodNotAllowed, "method_not_allowed")
 	e.want(t, e.do(e.write, http.MethodGet, "/nowhere", ""), http.StatusNotFound, "not_found")
-	e.want(t, e.do(e.write, http.MethodPost, "/narrate", `{}`), http.StatusNotFound, "not_found")
+	e.want(t, e.do(e.write, http.MethodPost, "/narrate", `{}`), http.StatusBadRequest, "invalid_request")
 	// Body cap and strictness.
 	e.want(t, e.do(e.write, http.MethodPost, "/ai/window", auraSagaWindowBody2(`,"pad":"`+strings.Repeat("x", 70<<10)+`"`)), http.StatusRequestEntityTooLarge, "too_large")
 	e.want(t, e.do(e.write, http.MethodPost, "/ai/window", auraSagaWindowBody2(`,"extra":1`)), http.StatusBadRequest, "invalid_request")
```

- [ ] **Step 8: Run them and see the package fail to compile**

The handler, the voice table and the fields of the runtime do not exist yet.

Run: `go test ./internal/server -run "(?i)(AuraSaga)" -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL	aurago/internal/server [build failed]`

- [ ] **Step 9: Give the runtime the narrator slots and the clip cache**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/internal/server/aura_saga_service.go b/internal/server/aura_saga_service.go
--- a/internal/server/aura_saga_service.go
+++ b/internal/server/aura_saga_service.go
@@ -5,6 +5,7 @@ import (
 	"io/fs"
 	"path/filepath"
 	"strings"
+	"sync"
 
 	"aurago/internal/aurasaga"
 )
@@ -30,6 +31,27 @@ type auraSagaRuntime struct {
 
 	windowSlots chan struct{} // ai/window
 	talkSlots   chan struct{} // ai/talk and ai/intent share these
+
+	narratorSlots chan struct{} // narrate: syntheses running at the same time
+
+	narrationMu  sync.Mutex
+	narration    *aurasaga.Cache // <data dir>/aura-saga/narration, rebuilt when the cap in the config changes
+	narrationCap int64
+}
+
+// narrationCache returns the disk cache of narration clips for the cap in bytes (the config can change at run
+// time, so the cache follows it). A cap of 0 or less returns nil: nothing is kept.
+func (rt *auraSagaRuntime) narrationCache(capBytes int64) *aurasaga.Cache {
+	if capBytes <= 0 {
+		return nil
+	}
+	rt.narrationMu.Lock()
+	defer rt.narrationMu.Unlock()
+	if rt.narration == nil || rt.narrationCap != capBytes {
+		rt.narration = aurasaga.NewCache(filepath.Join(rt.dataDir, auraSagaDir, "narration"), capBytes)
+		rt.narrationCap = capBytes
+	}
+	return rt.narration
 }
 
 func newAuraSagaRuntime(dataDir string, ui fs.FS) *auraSagaRuntime {
@@ -40,6 +62,8 @@ func newAuraSagaRuntime(dataDir string, ui fs.FS) *auraSagaRuntime {
 		texts:       aurasaga.NewTextStore(nil),
 		windowSlots: make(chan struct{}, auraSagaSlots),
 		talkSlots:   make(chan struct{}, auraSagaSlots),
+
+		narratorSlots: make(chan struct{}, auraSagaSlots),
 	}
 }
 
```

- [ ] **Step 10: Write `aura_saga_narrate.go`: the voice table and the handler**

File: `internal/server/aura_saga_narrate.go`

```go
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
```

- [ ] **Step 11: Route `narrate` to the handler and finish the `narrator` part of `meta`**

The import of the Storymaker package goes: the voice table now says which voice is local. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/internal/server/aura_saga_handlers.go b/internal/server/aura_saga_handlers.go
--- a/internal/server/aura_saga_handlers.go
+++ b/internal/server/aura_saga_handlers.go
@@ -9,7 +9,6 @@ import (
 
 	"aurago/internal/aurasaga"
 	"aurago/internal/config"
-	"aurago/internal/storymaker"
 	"aurago/internal/tools"
 )
 
@@ -35,8 +34,7 @@ func handleAuraSaga(s *Server) http.HandlerFunc {
 		case len(parts) == 2 && parts[0] == "ai" && parts[1] == "intent":
 			handleAuraSagaIntent(s, w, r)
 		case len(parts) == 1 && parts[0] == "narrate":
-			// PART S5 REPLACES THIS LINE with the narrate handler.
-			auraSagaNotFound(w)
+			handleAuraSagaNarrate(s, w, r)
 		default:
 			auraSagaNotFound(w)
 		}
@@ -240,9 +238,9 @@ func (s *Server) auraSagaMetaAI(cfg *config.Config, rt *auraSagaRuntime) auraSag
 	return out
 }
 
-// auraSagaMetaNarrator judges the narrator for locale ("" when the query had none).
-// PART S5: the language check (narratorSupport) and the cloud-characters check ("language", "daily_limit")
-// belong here; this version answers disabled, not_configured and the local flag.
+// auraSagaMetaNarrator judges the narrator for locale ("" when the query had none). It asks the same functions
+// as the narrate endpoint (narratorSupport, tools.TTSReady, the daily characters), so the menu never offers a
+// voice the endpoint would refuse. Reasons: disabled, not_configured, language, daily_limit.
 func (s *Server) auraSagaMetaNarrator(cfg *config.Config, rt *auraSagaRuntime, locale string) auraSagaMetaNarrator {
 	out := auraSagaMetaNarrator{Enabled: cfg.AuraSaga.Narrator.Enabled}
 	if !out.Enabled {
@@ -254,7 +252,15 @@ func (s *Server) auraSagaMetaNarrator(cfg *config.Config, rt *auraSagaRuntime, l
 		return out
 	}
 	provider := tools.BuildTTSConfig(cfg, tools.TTSRouteTool, locale).Provider
-	out.Local = storymaker.LocalVoiceProvider(provider)
-	out.Available = true
+	ok, local := narratorSupport(provider, cfg.TTS.Language, locale)
+	out.Local = local
+	switch {
+	case locale != "" && !ok:
+		out.Reason = "language"
+	case !local && rt.usage.Left(aurasaga.UsageChars, cfg.AuraSaga.Narrator.MaxDailyCloudChars) <= 0:
+		out.Reason = "daily_limit"
+	default:
+		out.Available = true
+	}
 	return out
 }
```

- [ ] **Step 12: Format check, vet, build and tests**

Run: `test -z "$(gofmt -l internal/tools/tts.go internal/tools/tts_cache_key_test.go internal/server/aura_saga_narrate.go internal/server/aura_saga_narrate_test.go internal/server/aura_saga_service.go internal/server/aura_saga_handlers.go internal/server/aura_saga_handlers_test.go)"`

Expected: exit code 0. It prints nothing.

Run: `go vet ./internal/server ./internal/tools`

Expected: exit code 0.

Run: `go build ./...`

Expected: exit code 0.

Run: `go test ./internal/server -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0.

Run: `go test ./internal/tools -run "(?i)(TTSCacheKey)" -count=1`

Expected: exit code 0.

- [ ] **Step 13: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add internal/tools/tts.go internal/tools/tts_cache_key_test.go internal/server/aura_saga_narrate.go internal/server/aura_saga_narrate_test.go internal/server/aura_saga_service.go internal/server/aura_saga_handlers.go internal/server/aura_saga_handlers_test.go
git diff --cached --name-only
git commit -m "feat(aura-saga): narrator endpoint with clip cache and daily character limit" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- internal/tools/tts.go internal/tools/tts_cache_key_test.go internal/server/aura_saga_narrate.go internal/server/aura_saga_narrate_test.go internal/server/aura_saga_service.go internal/server/aura_saga_handlers.go internal/server/aura_saga_handlers_test.go
```
