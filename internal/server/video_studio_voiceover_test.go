package server

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/tools"
	"aurago/internal/videostudio"
	"aurago/internal/videostudio/storyplan"
)

func TestVideoStudioVoiceoverPieces(t *testing.T) {
	text := "Es war einmal ein alter Fischer am Meer. Jeden Morgen fuhr er mit seinem Boot hinaus.\r\n\r\nAm Abend kam er müde, aber glücklich zurück."
	pieces := videoStudioVoiceoverPieces(text, "openai")
	want := []time.Duration{350 * time.Millisecond, 800 * time.Millisecond, 0}
	if len(pieces) != len(want) {
		t.Fatalf("pieces = %+v", pieces)
	}
	for i, pause := range want {
		if pieces[i].Pause != pause {
			t.Errorf("piece %d pause = %v, want %v", i, pieces[i].Pause, pause)
		}
	}
	if got := videoStudioVoiceoverPieces("Erster Satz hier.\n   \t \nZweiter Satz hier.", "openai"); len(got) != 2 || got[0].Pause != videoStudioVoiceoverPauseParagraph {
		t.Errorf("a blank paragraph changed the pieces: %+v", got)
	}
	long := strings.TrimSpace(strings.Repeat("alpha beta ", 12)) + ", " + strings.TrimSpace(strings.Repeat("gamma delta ", 11)) + "."
	got := videoStudioVoiceoverPieces(long, "google")
	if len(got) != 2 || got[0].Pause != 150*time.Millisecond || got[1].Pause != 0 {
		t.Errorf("split pieces = %+v", got)
	}
	for text, want := range map[string]string{
		"Es war einmal ein alter Fischer, der jeden Morgen hinausfuhr.": "Voiceover – Es war einmal ein alter Fischer, der….m4a",
		"Hallo Welt.":           "Voiceover – Hallo Welt.m4a",
		strings.Repeat("x", 50): "Voiceover – " + strings.Repeat("x", 40) + "….m4a",
		" ... ":                 "Voiceover.m4a",
	} {
		if name := videoStudioVoiceoverAssetName(text); name != want {
			t.Errorf("asset name of %q = %q, want %q", text, name, want)
		}
	}
}

func TestVideoStudioVoiceAllowed(t *testing.T) {
	list := videoStudioVoiceList{Selectable: true, Voices: []videoStudioVoice{{ID: "nova"}}}
	if !videoStudioVoiceAllowed(list, "") || !videoStudioVoiceAllowed(list, "nova") || videoStudioVoiceAllowed(list, "robot") {
		t.Error("a selectable list must allow the configured voice and listed ids only")
	}
	list.Selectable = false
	if !videoStudioVoiceAllowed(list, "") || videoStudioVoiceAllowed(list, "nova") {
		t.Error("a list that is not selectable must allow only the configured voice")
	}

	s, _, _ := videoStudioAPIFixture(t)
	cfg := s.Cfg
	for _, provider := range []string{"phonon", "piper", "supertonic", "openai", "elevenlabs"} {
		cfg.TTS.Provider = provider
		tc := videoStudioVoiceoverTTSConfig(cfg, provider, "v1")
		if !tc.NoProviderFallback {
			t.Errorf("%s: NoProviderFallback is off", provider)
		}
		got := map[string]string{"phonon": tc.Phonon.VoiceID, "piper": tc.Piper.Voice, "supertonic": tc.Supertonic.Voice,
			"openai": tc.OpenAI.VoiceID, "elevenlabs": tc.ElevenLabs.VoiceID}
		for name, voice := range got {
			if (voice == "v1") != (name == provider && provider != "elevenlabs") {
				t.Errorf("provider %s: %s voice = %q", provider, name, voice)
			}
		}
		if provider == "supertonic" && tc.Supertonic.ResponseFormat != "wav" {
			t.Errorf("supertonic response format = %q", tc.Supertonic.ResponseFormat)
		}
	}

	ctx := context.Background()
	if _, code, _ := videoStudioJobFailure("voiceover", &videoStudioVoiceoverProviderError{provider: "openai", err: errors.New("boom")}, ctx); code != "voiceover_provider_failed" {
		t.Errorf("provider error code = %s", code)
	}
	for err, want := range map[error]string{errVideoStudioVoiceoverUnavailable: "voiceover_unavailable", errors.New("ffmpeg"): "voiceover_failed",
		errVideoStudioAssetSizeLimit: "asset_size_limit", errors.New("asset_count_limit"): "asset_count_limit"} {
		if _, code, _ := videoStudioJobFailure("voiceover", err, ctx); code != want {
			t.Errorf("%v -> %s, want %s", err, code, want)
		}
	}
}

func TestVideoStudioVoiceoverAdmission(t *testing.T) {
	s, readToken, writeToken, projectID := videoStudioPlanFixture(t)
	c15PublishConfig(t, s, func(cfg *config.Config) {
		cfg.TTS.Provider = "openai"
		cfg.TTS.OpenAI.APIKey = "fixture-key"
	})
	s.videoStudioSynthOverride = func(context.Context, tools.TTSConfig, string) ([]byte, string, error) {
		return nil, "", errors.New("fixture synth refuses")
	}
	adminToken, _, err := s.TokenManager.Create("voiceover admin fixture", []string{desktopScopeAdmin, desktopScopeRead, desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	posts := 0
	post := func(token, body string) *httptestResponse {
		posts++
		w := videoStudioAPIRequest(s, token, http.MethodPost, "/projects/"+projectID+"/jobs", strings.NewReader(body), map[string]string{"Idempotency-Key": "vo-admission-" + strconv.Itoa(posts)})
		return &httptestResponse{Code: w.Code, Body: w.Body.String()}
	}
	for _, row := range []struct {
		name, token, body string
		code              int
		errCode           string
	}{
		{"read token", readToken, `{"kind":"voiceover","text":"Hallo Welt."}`, http.StatusForbidden, ""},
		{"empty text", adminToken, `{"kind":"voiceover","text":""}`, http.StatusBadRequest, "invalid_text"},
		{"too long", adminToken, `{"kind":"voiceover","text":"` + strings.Repeat("a", 5001) + `"}`, http.StatusBadRequest, "invalid_text"},
		{"cloud needs admin", writeToken, `{"kind":"voiceover","text":"Hallo Welt.","voice":"nova"}`, http.StatusForbidden, ""},
		{"unknown voice", adminToken, `{"kind":"voiceover","text":"Hallo Welt.","voice":"robot"}`, http.StatusBadRequest, "voice_unknown"},
		{"scene without plan", adminToken, `{"kind":"voiceover","scene_id":"s9"}`, http.StatusNotFound, "plan_not_found"},
		{"admin token", adminToken, `{"kind":"voiceover","text":"Hallo Welt.","voice":"nova"}`, http.StatusAccepted, ""},
	} {
		got := post(row.token, row.body)
		if got.Code != row.code || (row.errCode != "" && !strings.Contains(got.Body, `"`+row.errCode+`"`)) {
			t.Errorf("%s: %d %s, want %d %s", row.name, got.Code, got.Body, row.code, row.errCode)
		}
	}

	// A plan default voice that is not selectable falls back to the configured voice; an explicit unknown one is refused.
	plan := videoStudioPlanFixturePlan()
	plan.Audio.Voice = "stale-voice"
	plan.Scenes[0].Narration.Text = "Der Hafen im Morgenlicht."
	videoStudioPlanSeed(t, s, projectID, plan, "")
	if got := post(adminToken, `{"kind":"voiceover","scene_id":"s1"}`); got.Code != http.StatusAccepted {
		t.Errorf("stale plan voice: %d %s", got.Code, got.Body)
	}
	if got := post(adminToken, `{"kind":"voiceover","scene_id":"s1","voice":"robot"}`); got.Code != http.StatusBadRequest || !strings.Contains(got.Body, "voice_unknown") {
		t.Errorf("explicit unknown voice: %d %s", got.Code, got.Body)
	}

	c15PublishConfig(t, s, func(cfg *config.Config) {
		cfg.TTS.Provider = "elevenlabs"
		cfg.TTS.ElevenLabs.APIKey = "fixture-key"
	})
	if got := post(adminToken, `{"kind":"voiceover","text":"Hallo Welt.","voice":"x"}`); got.Code != http.StatusBadRequest || !strings.Contains(got.Body, "voice_unknown") {
		t.Errorf("elevenlabs voice: %d %s", got.Code, got.Body)
	}
	c15PublishConfig(t, s, func(cfg *config.Config) {
		cfg.TTS.Provider = ""
		cfg.TTS.Piper.Enabled = false
	})
	if got := post(adminToken, `{"kind":"voiceover","text":"Hallo Welt."}`); got.Code != http.StatusConflict || !strings.Contains(got.Body, "voiceover_unavailable") {
		t.Errorf("no provider: %d %s", got.Code, got.Body)
	}
	c15PublishConfig(t, s, func(cfg *config.Config) {
		cfg.TTS.Provider = "openai"
		cfg.VideoStudio.ReadOnly = true
	})
	if got := post(adminToken, `{"kind":"voiceover","text":"Hallo Welt."}`); got.Code != http.StatusForbidden {
		t.Errorf("read-only: %d %s", got.Code, got.Body)
	}

	manager, err := s.videoStudioManager()
	if err != nil {
		t.Fatal(err)
	}
	if jobs := manager.jobsForProject(projectID); len(jobs) != 2 || jobs[0].Kind != "voiceover" {
		t.Errorf("enqueued jobs = %+v, want the two accepted voiceovers", jobs)
	}
}

func TestVideoStudioVoiceoverIsCloud(t *testing.T) {
	for provider, want := range map[string]bool{"openai": true, "elevenlabs": true, "xai": true, "google": true,
		"phonon": false, "piper": false, "supertonic": false, "sanotts": false, "speech_lab": false, "": false} {
		if got := videoStudioVoiceoverIsCloud(provider); got != want {
			t.Errorf("videoStudioVoiceoverIsCloud(%q) = %v, want %v", provider, got, want)
		}
	}
}

type httptestResponse struct {
	Code int
	Body string
}

func TestVideoStudioVoicesEndpoint(t *testing.T) {
	s, readToken, _, _ := videoStudioPlanFixture(t)
	get := func() (int, string) {
		w := videoStudioAPIRequest(s, readToken, http.MethodGet, "/voices", nil, nil)
		return w.Code, w.Body.String()
	}
	s.Cfg.TTS.Provider = "openai"
	s.Cfg.TTS.OpenAI.APIKey = "fixture-key"
	s.Cfg.TTS.OpenAI.VoiceID = "nova"
	code, body := get()
	var list videoStudioVoiceList
	if err := json.Unmarshal([]byte(body), &list); err != nil || code != http.StatusOK {
		t.Fatalf("voices: %d %s (%v)", code, body, err)
	}
	if list.Provider != "openai" || !list.Ready || list.ConfiguredVoice != "nova" || !list.Selectable {
		t.Fatalf("openai list = %+v", list)
	}
	var ids []string
	for _, voice := range list.Voices {
		ids = append(ids, voice.ID)
	}
	if strings.Join(ids, ",") != strings.Join(tools.OpenAITTSVoices(), ",") {
		t.Errorf("voice ids = %v", ids)
	}

	next := *s.ConfigSnapshot()
	next.TTS.Provider = "elevenlabs"
	next.TTS.ElevenLabs.APIKey = "fixture-key"
	next.TTS.ElevenLabs.VoiceID = ""
	s.replaceConfigSnapshot(&next)
	code, body = get()
	list = videoStudioVoiceList{}
	if err := json.Unmarshal([]byte(body), &list); err != nil || code != http.StatusOK {
		t.Fatalf("voices: %d %s (%v)", code, body, err)
	}
	if list.ConfiguredVoice != "21m00Tcm4TlvDq8ikWAM" || list.Selectable || !strings.Contains(body, `"voices":[]`) {
		t.Errorf("elevenlabs list = %s", body)
	}

	next.TTS.Provider = ""
	next.TTS.Piper.Enabled = false
	s.replaceConfigSnapshot(&next)
	_, body = get()
	list = videoStudioVoiceList{}
	if err := json.Unmarshal([]byte(body), &list); err != nil || list.Provider != "" || list.Ready {
		t.Errorf("no provider list = %s", body)
	}

	next.TTS.Provider = "openai"
	s.replaceConfigSnapshot(&next)
	w := videoStudioAPIRequest(s, readToken, http.MethodGet, "/status", nil, nil)
	var status struct {
		Voiceover struct {
			Available bool   `json:"available"`
			Provider  string `json:"provider"`
		} `json:"voiceover"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &status); err != nil || status.Voiceover.Available || status.Voiceover.Provider != "openai" {
		t.Errorf("status voiceover = %+v (%v) %s", status.Voiceover, err, w.Body.String())
	}
	if w := videoStudioAPIRequest(s, readToken, http.MethodPost, "/voices", nil, nil); w.Code != http.StatusMethodNotAllowed {
		t.Errorf("POST /voices: %d", w.Code)
	}
}

func TestVideoStudioVoiceoverPlanUpdateNeedsSameText(t *testing.T) {
	s, _, _, projectID := videoStudioPlanFixture(t)
	plan := videoStudioPlanFixturePlan()
	plan.Scenes[0].Narration.Text = "Die Bucht schläft noch."
	videoStudioPlanSeed(t, s, projectID, plan, "")
	svc, manager, cfg := videoStudioPlanDeps(t, s)
	ctx := context.Background()
	store := func(scene, text string) bool {
		updated, err := manager.storeVoiceoverNarration(ctx, svc, cfg, projectID, scene, text, "asset-1", 1.5)
		if err != nil {
			t.Fatal(err)
		}
		return updated
	}
	read := func() storyplan.Narration {
		stored, _, _, err := readVideoStudioPlan(ctx, svc, projectID)
		if err != nil {
			t.Fatal(err)
		}
		return stored.Scenes[0].Narration
	}
	if store("s1", "Etwas anderes.") || read().AssetID != "" {
		t.Error("a voiceover of another text was stored")
	}
	if store("s9", "Die Bucht schläft noch.") {
		t.Error("a voiceover of a missing scene was stored")
	}
	if !store("s1", "Die Bucht schläft noch.") {
		t.Fatal("the voiceover of the stored text was not stored")
	}
	if got := read(); got.AssetID != "asset-1" || got.MeasuredSeconds != 1.5 {
		t.Errorf("narration = %+v", got)
	}
}

func TestVideoStudioVoiceoverJobEndToEnd(t *testing.T) {
	s, readToken, _, projectID := videoStudioPlanFixture(t)
	s.Cfg.VideoStudio.FFmpegPath = storymakerTestFFmpeg(t)
	s.Cfg.TTS.Provider = "openai"
	s.Cfg.TTS.OpenAI.APIKey = "fixture-key"
	var mu sync.Mutex
	var configs []tools.TTSConfig
	var texts []string
	s.videoStudioSynthOverride = func(_ context.Context, cfg tools.TTSConfig, text string) ([]byte, string, error) {
		mu.Lock()
		defer mu.Unlock()
		configs, texts = append(configs, cfg), append(texts, text)
		return narratedE2EWAV(400), "wav", nil
	}
	plan := videoStudioPlanFixturePlan()
	plan.Scenes[0].Narration.Text = "Es war einmal ein alter Fischer am Meer.\n\nJeden Morgen fuhr er mit seinem Boot hinaus."
	plan.Audio.Voice = "nova"
	videoStudioPlanSeed(t, s, projectID, plan, "")

	adminToken, _, err := s.TokenManager.Create("voiceover admin fixture", []string{desktopScopeAdmin, desktopScopeRead, desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	jobID := videoStudioDeriveSubmit(t, s, adminToken, projectID, "vo-e2e", `{"kind":"voiceover","scene_id":"s1"}`)
	videoStudioDeriveWait(t, s, readToken, jobID)
	w := videoStudioAPIRequest(s, readToken, http.MethodGet, "/jobs/"+jobID, nil, nil)
	var job struct {
		Result struct {
			Asset           videostudio.Asset `json:"asset"`
			Provider        string            `json:"provider"`
			Voice           string            `json:"voice"`
			MeasuredSeconds float64           `json:"measured_seconds"`
			SceneID         string            `json:"scene_id"`
			SceneUpdated    bool              `json:"scene_updated"`
		} `json:"result"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &job); err != nil {
		t.Fatal(err)
	}
	mu.Lock()
	if len(texts) != 2 || texts[0] != "Es war einmal ein alter Fischer am Meer." || texts[1] != "Jeden Morgen fuhr er mit seinem Boot hinaus." {
		t.Errorf("synth texts = %q", texts)
	}
	for _, tc := range configs {
		if tc.Provider != "openai" || tc.OpenAI.VoiceID != "nova" || !tc.NoProviderFallback {
			t.Errorf("synth config = %+v", tc)
		}
	}
	mu.Unlock()
	result := job.Result
	if result.Asset.Kind != videostudio.AssetAudio || !strings.HasPrefix(result.Asset.Name, "Voiceover – Es war einmal") || !strings.HasSuffix(result.Asset.Name, ".m4a") {
		t.Errorf("asset = %+v", result.Asset)
	}
	if result.Provider != "openai" || result.Voice != "nova" || result.SceneID != "s1" || !result.SceneUpdated || math.Abs(result.MeasuredSeconds-1.6) > 0.1 {
		t.Errorf("result = %+v", result)
	}

	svc, _, _ := videoStudioPlanDeps(t, s)
	stored, _, _, err := readVideoStudioPlan(context.Background(), svc, projectID)
	if err != nil {
		t.Fatal(err)
	}
	if n := stored.Scenes[0].Narration; n.AssetID != result.Asset.ID || n.MeasuredSeconds != result.MeasuredSeconds {
		t.Errorf("stored narration = %+v", n)
	}
	w = videoStudioAPIRequest(s, readToken, http.MethodGet, "/projects/"+projectID, nil, nil)
	var project videoStudioProjectItem
	if err := json.Unmarshal(w.Body.Bytes(), &project); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, asset := range project.Project.Assets {
		found = found || (asset.ID == result.Asset.ID && asset.Kind == videostudio.AssetAudio)
	}
	if !found {
		t.Errorf("project assets lack the voiceover: %s", w.Body.String())
	}
}
